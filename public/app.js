import { balances, reminderText } from './ledger.js';

// shortcut: ledger lives in this browser's localStorage (one shop = one phone); move to Firestore if multi-device sync is needed.
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
let entries = store.get('kb.entries', []);
let phones = store.get('kb.phones', {});
const $ = (id) => document.getElementById(id);
const rs = (n) => `Rs ${Math.abs(n).toLocaleString('en-PK')}`;
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria-') ? n.setAttribute(k, v) : (n[k] = v);
  n.append(...kids);
  return n;
};

function setStatus(msg, err = false) { $('status').textContent = msg; $('status').className = err ? 'err' : ''; }

function render() {
  const rows = balances(entries);
  const owed = rows.reduce((s, r) => s + Math.max(r.balance, 0), 0);
  $('total').textContent = rs(owed);
  const n = rows.filter((r) => r.balance > 0).length;
  $('count').textContent = `${n} customer${n === 1 ? '' : 's'} owe${n === 1 ? 's' : ''} you`;
  const q = $('search').value.trim().toLowerCase();
  $('customers').replaceChildren(...rows.filter((r) => r.customer.toLowerCase().includes(q)).map((r) =>
    el('li', {}, el('button', { onclick: () => openDetail(r.customer) },
      el('span', { textContent: r.customer }),
      el('span', { className: r.balance > 0 ? 'owes' : 'clear', textContent: r.balance > 0 ? rs(r.balance) : r.balance < 0 ? `Advance ${rs(r.balance)}` : 'Clear ✓' })))));
  $('empty').hidden = rows.length > 0;
}

// Editable confirmation cards: the AI suggests, the shopkeeper confirms. Also used for manual entry.
function showConfirm(list) {
  const form = el('form');
  for (const e of list) {
    form.append(el('div', { className: 'entry' },
      el('input', { name: 'customer', value: e.customer, placeholder: 'Customer name', required: true, 'aria-label': 'Customer' }),
      el('input', { name: 'amount', type: 'number', min: 1, value: e.amount || '', placeholder: 'Rs', required: true, 'aria-label': 'Amount' }),
      (() => { const s = el('select', { name: 'type', className: 'full', 'aria-label': 'Type' },
        el('option', { value: 'credit', textContent: 'Udhaar diya (customer owes more)' }),
        el('option', { value: 'payment', textContent: 'Paise mile (customer paid)' })); s.value = e.type; return s; })(),
      el('input', { name: 'note', className: 'full', value: e.note || '', placeholder: 'Items / note (optional)', 'aria-label': 'Note' })));
  }
  form.append(el('div', { className: 'actions' },
    el('button', { className: 'primary', textContent: `Save ${list.length > 1 ? list.length + ' entries' : 'entry'}` }),
    el('button', { type: 'button', className: 'ghost', textContent: 'Cancel', onclick: () => $('confirm').replaceChildren() })));
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const now = new Date().toISOString();
    form.querySelectorAll('.entry').forEach((card, i) => {
      const f = (n) => card.querySelector(`[name=${n}]`).value.trim();
      entries.push({ id: `${Date.now()}-${i}`, customer: f('customer'), amount: Math.round(+f('amount')), type: f('type'), note: f('note'), date: now });
    });
    store.set('kb.entries', entries);
    $('confirm').replaceChildren(); $('note').value = '';
    setStatus('Saved ✓'); render();
  };
  $('confirm').replaceChildren(form);
  form.querySelector('input').focus();
}

async function parse() {
  const text = $('note').value.trim();
  if (!text) return setStatus('Pehle kuch likhiye ya bol kar batayein.', true);
  $('parseBtn').disabled = true; setStatus('Samajh raha hoon…');
  try {
    const res = await fetch('/api/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    if (!data.entries.length) return setStatus('Koi len-den nahi mila. Name aur amount likhiye, ya "Add manually".', true);
    setStatus('Check karein aur save karein:'); showConfirm(data.entries);
  } catch (err) {
    setStatus(`${err.message || 'Network error.'} You can add it manually.`, true);
  } finally { $('parseBtn').disabled = false; }
}

function openDetail(name) {
  const mine = entries.filter((e) => e.customer.toLowerCase() === name.toLowerCase());
  const bal = balances(mine)[0]?.balance ?? 0;
  $('dName').textContent = name;
  $('dBal').textContent = bal > 0 ? rs(bal) : bal < 0 ? `Advance ${rs(bal)}` : 'Clear ✓';
  $('dPhone').value = phones[name.toLowerCase()] || '';
  $('dRemind').disabled = bal <= 0;
  $('dRemind').onclick = () => {
    const raw = $('dPhone').value.replace(/\D/g, '');
    if (raw) { phones[name.toLowerCase()] = raw; store.set('kb.phones', phones); }
    const intl = raw.startsWith('0') ? '92' + raw.slice(1) : raw; // 0300... -> 92300...
    window.open(`https://wa.me/${intl}?text=${encodeURIComponent(reminderText(name, bal, store.get('kb.shop', '')))}`, '_blank');
  };
  $('dHistory').replaceChildren(...mine.slice().reverse().map((e) => el('li', {},
    el('span', { textContent: `${new Date(e.date).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })} · ${e.note || (e.type === 'credit' ? 'Udhaar' : 'Payment')}` }),
    el('span', { className: e.type === 'credit' ? 'owes' : 'clear', textContent: `${e.type === 'credit' ? '+' : '−'}${rs(e.amount)}` }),
    el('button', { type: 'button', className: 'ghost', textContent: '🗑', 'aria-label': 'Delete entry', onclick: () => {
      if (!confirm('Delete this entry?')) return;
      entries = entries.filter((x) => x.id !== e.id); store.set('kb.entries', entries); render();
      entries.some((x) => x.customer.toLowerCase() === name.toLowerCase()) ? openDetail(name) : $('detail').close();
    } }))));
  if (!$('detail').open) $('detail').showModal();
}

// Voice input (Chrome/Android). Hidden where the browser has no speech recognition.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  const rec = new SR(); rec.lang = 'ur-PK'; rec.interimResults = false;
  $('mic').hidden = false;
  $('mic').onclick = () => { try { rec.start(); $('mic').classList.add('on'); setStatus('Boliye…'); } catch { rec.stop(); } };
  rec.onresult = (e) => { $('note').value = [...e.results].map((r) => r[0].transcript).join(' '); parse(); };
  rec.onerror = (e) => setStatus(`Mic error: ${e.error}. Type instead.`, true);
  rec.onend = () => $('mic').classList.remove('on');
}

$('parseBtn').onclick = parse;
$('note').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); parse(); } };
$('manualBtn').onclick = () => { setStatus(''); showConfirm([{ customer: '', amount: '', type: 'credit', note: '' }]); };
document.querySelectorAll('.chip').forEach((c) => (c.onclick = () => { $('note').value = c.textContent; parse(); }));
$('search').oninput = render;
$('settingsBtn').onclick = () => { $('shopName').value = store.get('kb.shop', ''); $('settings').showModal(); };
$('settings').onclose = () => store.set('kb.shop', $('shopName').value.trim());
$('exportBtn').onclick = () => {
  const csv = [['date', 'customer', 'type', 'amount', 'note'], ...entries.map((e) => [e.date, e.customer, e.type, e.amount, e.note])]
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'khatabol-backup.csv' }).click();
};
$('resetBtn').onclick = () => {
  if (!confirm('Delete ALL entries from this phone? This cannot be undone.')) return;
  entries = []; phones = {}; store.set('kb.entries', entries); store.set('kb.phones', phones); $('settings').close(); render();
};
render();
