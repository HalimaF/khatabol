import { balances, normalizeEntries, oldestDue, receiptText, reminderText, similarName, statementText, waNumber } from './ledger.js';

// shortcut: ledger lives in this browser's localStorage (one shop = one phone); move to Firestore if multi-device sync is needed.
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
let entries = store.get('kb.entries', []);
let phones = store.get('kb.phones', {});
let tab = 'customers';
const $ = (id) => document.getElementById(id);
const rs = (n) => `Rs\u00a0${Math.abs(n).toLocaleString('en-PK')}`;
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria-') || k === 'list' ? n.setAttribute(k, v) : (n[k] = v);
  n.append(...kids);
  return n;
};
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const of = (name) => entries.filter((e) => same(e.customer, name));
const balanceOf = (name) => balances(of(name))[0]?.balance ?? 0;
const day = (iso) => new Date(iso).toLocaleDateString('en-CA'); // local YYYY-MM-DD
const shortDay = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const balanceText = (b) => (b > 0 ? rs(b) : b < 0 ? `${rs(b)} advance` : 'Clear');
const daysDue = (name) => {
  const since = oldestDue(of(name));
  return since ? Math.max(0, Math.round((Date.parse(day(new Date())) - Date.parse(day(since))) / 864e5)) : 0;
};
const age = (d) => (d === 0 ? 'today' : plural(d, 'day'));

function setStatus(msg, err = false, ...extra) { $('status').replaceChildren(msg, ...extra); $('status').className = err ? 'err' : ''; }
function save() { store.set('kb.entries', entries); render(); }

function whatsapp(name, text) {
  window.open(`https://wa.me/${phones[name.toLowerCase()] || ''}?text=${encodeURIComponent(text)}`, '_blank');
}
const remind = (name) => whatsapp(name, reminderText(name, balanceOf(name), store.get('kb.shop', '')));

function line({ gutter = '', who, small, amt, cls, onclick }) {
  const name = el('span', { className: 'who', textContent: who });
  if (small) name.append(el('small', { textContent: small }));
  return el('button', { className: 'line', onclick },
    el('span', { className: 'gutter', textContent: gutter }), name, el('span', { className: `amt ${cls}`, textContent: amt }));
}

const views = {
  customers(rows) {
    const q = $('search').value.trim().toLowerCase();
    return rows.filter((r) => r.customer.toLowerCase().includes(q)).map((r) => el('li', {}, line({
      gutter: r.balance > 0 ? age(daysDue(r.customer)) : '', who: r.customer, amt: balanceText(r.balance),
      cls: r.balance > 0 ? 'owe' : 'clear', onclick: () => openDetail(r.customer) })));
  },
  remind(rows) {
    return rows.filter((r) => r.balance > 0).map((r) => ({ ...r, days: daysDue(r.customer) })).sort((a, b) => b.days - a.days)
      .map((r) => el('li', {},
        line({ gutter: age(r.days), who: r.customer, amt: rs(r.balance), cls: 'owe', onclick: () => openDetail(r.customer) }),
        el('button', { className: 'wa mini', textContent: 'Remind', 'aria-label': `Remind ${r.customer} on WhatsApp`, onclick: () => remind(r.customer) })));
  },
  daybook() {
    const days = new Map();
    for (const e of [...entries].sort((a, b) => b.date.localeCompare(a.date))) days.set(day(e.date), [...(days.get(day(e.date)) ?? []), e]);
    return [...days.values()].flatMap((list) => {
      const sum = (t) => list.reduce((s, e) => s + (e.type === t ? e.amount : 0), 0);
      return [el('li', { className: 'daytotal', textContent: `${shortDay(list[0].date)}: ${rs(sum('credit'))} given, ${rs(sum('payment'))} received` }),
        ...list.map((e) => el('li', {}, line({ who: e.customer, small: e.note, amt: `${e.type === 'credit' ? '+' : '−'} ${rs(e.amount)}`,
          cls: e.type === 'credit' ? 'owe' : 'clear', onclick: () => editEntry(e) })))];
    });
  },
};
const emptyText = { customers: 'No customer with that name.', remind: 'Nobody owes you right now.', daybook: 'No entries yet.' };

function render() {
  const rows = balances(entries);
  const owing = rows.filter((r) => r.balance > 0);
  $('headline').textContent = owing.length
    ? `${plural(owing.length, 'customer')} ${owing.length === 1 ? 'owes' : 'owe'} you ${rs(owing.reduce((s, r) => s + r.balance, 0))}`
    : entries.length ? 'Everyone has paid up' : 'Your khata is ready';
  const sumToday = (t) => entries.reduce((s, e) => s + (e.type === t && day(e.date) === day(new Date()) ? e.amount : 0), 0);
  $('today').textContent = `Today: ${rs(sumToday('credit'))} given, ${rs(sumToday('payment'))} received`;
  document.querySelectorAll('[data-tab]').forEach((b) => (b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $('welcome').hidden = entries.length > 0;
  $('search').hidden = tab !== 'customers' || !entries.length;
  const items = views[tab](rows);
  $('list').replaceChildren(...items);
  $('list').hidden = !items.length;
  $('empty').hidden = items.length > 0 || !entries.length;
  $('empty').textContent = emptyText[tab];
}

// Editable cards: the AI suggests, the shopkeeper confirms. Also used for manual entry and editing.
function openSheet(list, title, editId) {
  const names = balances(entries).map((r) => r.customer);
  const today = day(new Date());
  $('names').replaceChildren(...names.map((n) => el('option', { value: n })));
  $('sheetTitle').textContent = title;
  $('cards').replaceChildren(...list.map((e) => {
    const customer = el('input', { name: 'customer', value: e.customer, placeholder: 'Customer name', required: true, pattern: '.*\\S.*', title: 'Customer name', maxLength: 60, list: 'names', 'aria-label': 'Customer' });
    const type = el('select', { name: 'type', className: 'full', 'aria-label': 'Type' },
      el('option', { value: 'credit', textContent: 'Udhaar given (owes more)' }),
      el('option', { value: 'payment', textContent: 'Payment received' }));
    type.value = e.type;
    const match = e.customer && !editId ? similarName(e.customer, names) : '';
    const card = el('div', { className: 'card' }, customer,
      el('input', { name: 'amount', type: 'number', min: 1, value: e.amount || '', placeholder: 'Rs', required: true, 'aria-label': 'Amount in rupees' }), type);
    if (match) card.append(el('button', { type: 'button', className: 'plain same', textContent: `Same person as ${match}? Use ${match}`, onclick(ev) { customer.value = match; ev.target.remove(); } }));
    card.append(
      el('input', { name: 'note', value: e.note || '', placeholder: 'Items (optional)', maxLength: 120, 'aria-label': 'Items' }),
      el('input', { name: 'date', type: 'date', value: e.date && e.date <= today ? e.date : today, max: today, required: true, 'aria-label': 'Date' }));
    if (list.length > 1) card.append(el('button', { type: 'button', className: 'plain full', textContent: 'Remove this one', onclick: () => { card.remove(); if (!$('cards').children.length) $('sheet').close(); } }));
    return card;
  }));
  $('sheetForm').onsubmit = (ev) => {
    ev.preventDefault();
    const saved = [...$('cards').children].map((card, i) => {
      const f = (n) => card.querySelector(`[name=${n}]`).value.trim();
      const date = f('date') === day(new Date()) ? new Date().toISOString() : new Date(`${f('date')}T12:00`).toISOString();
      return { id: editId ?? `${Date.now()}-${i}`, customer: f('customer'), amount: Math.round(+f('amount')), type: f('type'), note: f('note'), date };
    });
    const old = entries.find((e) => e.id === editId);
    if (old && day(old.date) === day(saved[0].date)) saved[0].date = old.date;
    entries = old ? entries.map((e) => (e.id === editId ? saved[0] : e)) : [...entries, ...saved];
    $('sheet').close(); $('note').value = ''; toggleMic(); save();
    const paid = !old && saved.length === 1 && saved[0].type === 'payment' && saved[0];
    setStatus('Saved', false, ...(paid ? [el('button', { className: 'wa', textContent: 'Send receipt', onclick: () =>
      whatsapp(paid.customer, receiptText(paid.customer, paid.amount, balanceOf(paid.customer), store.get('kb.shop', ''))) })] : []));
  };
  $('sheet').showModal();
  ([...$('cards').querySelectorAll('[required]')].find((i) => !i.value) ?? $('sheetForm').querySelector('.go')).focus();
}
const blank = (customer = '', type = 'credit') => ({ customer, amount: '', type, note: '', date: '' });
const editEntry = (e) => { $('detail').close(); openSheet([{ ...e, date: day(e.date) }], 'Edit entry', e.id); };

let busy = false;
async function ask(body, waiting) {
  if (busy) return;
  busy = true; $('bar').classList.add('busy'); setStatus(waiting);
  try {
    const res = await fetch('/api/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    if (!data.entries.length) return setStatus('No udhaar or payment found. Say a name and an amount.', true);
    setStatus(''); openSheet(data.entries, data.entries.length > 1 ? `Check ${data.entries.length} entries` : 'Check the entry');
  } catch (err) {
    setStatus(err.message || 'No internet.', true, el('button', { className: 'plain mini', textContent: 'Add by hand', onclick: () => openSheet([blank()], 'New entry') }));
  } finally { busy = false; $('bar').classList.remove('busy'); }
}
function parse() {
  const text = $('note').value.trim();
  if (!text) return setStatus('Say or type an entry first.', true);
  return ask({ text }, 'Reading your entry…');
}

// Shrink the photo on the phone so upload is fast on mobile data.
async function readPhoto(file) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = el('canvas', { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    await ask({ image: c.toDataURL('image/jpeg', 0.8).split(',')[1] }, 'Reading your khata page…');
  } catch { setStatus('Could not open that photo. Try another one.', true); }
}

function openDetail(name) {
  const mine = of(name).sort((a, b) => b.date.localeCompare(a.date));
  const bal = balanceOf(name);
  const key = name.toLowerCase();
  $('dName').textContent = name;
  $('dBal').textContent = bal > 0 ? `Owes ${rs(bal)}${daysDue(name) ? ` for ${age(daysDue(name))}` : ''}` : bal < 0 ? `${rs(bal)} advance` : 'Clear, nothing owed';
  $('dBal').className = `balance ${bal > 0 ? 'owe' : 'clear'}`;
  $('dPhone').value = phones[key] || '';
  $('dPhone').onchange = () => { phones[key] = waNumber($('dPhone').value); store.set('kb.phones', phones); };
  $('dContact').onclick = async () => {
    try {
      const [c] = await navigator.contacts.select(['tel']);
      if (c?.tel?.[0]) { $('dPhone').value = c.tel[0]; $('dPhone').onchange(); }
    } catch { /* the shopkeeper closed the picker */ }
  };
  $('dGive').onclick = () => { $('detail').close(); openSheet([blank(name)], 'Udhaar given'); };
  $('dTake').onclick = () => { $('detail').close(); openSheet([blank(name, 'payment')], 'Payment received'); };
  $('dRemind').disabled = bal <= 0;
  $('dRemind').onclick = () => remind(name);
  $('dStatement').onclick = () => whatsapp(name, statementText(name, mine, store.get('kb.shop', '')));
  $('dHistory').replaceChildren(...mine.map((e) => el('li', {},
    line({ gutter: shortDay(e.date), who: e.note || (e.type === 'credit' ? 'Udhaar' : 'Payment'), amt: `${e.type === 'credit' ? '+' : '−'} ${rs(e.amount)}`,
      cls: e.type === 'credit' ? 'owe' : 'clear', onclick: () => editEntry(e) }),
    el('button', { className: 'plain mini', textContent: 'Delete', onclick: () => {
      if (!confirm('Delete this entry?')) return;
      entries = entries.filter((x) => x.id !== e.id); save();
      of(name).length ? openDetail(name) : $('detail').close();
    } }))));
  if (!$('detail').open) $('detail').showModal();
}

// Voice input (Chrome/Android). Without speech recognition only the Add button shows.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function toggleMic() { $('mic').hidden = !SR || !!$('note').value.trim(); $('add').hidden = !$('mic').hidden; }
if (SR) {
  const rec = new SR(); rec.lang = 'ur-PK'; rec.interimResults = false;
  $('mic').onclick = () => { try { rec.start(); $('mic').classList.add('on'); setStatus('Listening. Speak now.'); } catch { rec.stop(); } };
  rec.onresult = (e) => { $('note').value = [...e.results].map((r) => r[0].transcript).join(' '); toggleMic(); parse(); };
  rec.onerror = (e) => setStatus(e.error === 'not-allowed' ? 'Microphone is blocked. Allow it in the browser, or type.' : 'Did not hear that. Try again or type.', true);
  rec.onend = () => $('mic').classList.remove('on');
}

function download(name, type, text) { el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }).click(); }

$('bar').onsubmit = (e) => { e.preventDefault(); parse(); };
$('note').oninput = toggleMic;
$('photo').onchange = (e) => { const [f] = e.target.files; e.target.value = ''; if (f) readPhoto(f); };
document.querySelectorAll('.example').forEach((b) => (b.onclick = () => { $('note').value = b.textContent; toggleMic(); parse(); }));
document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; render(); }));
$('search').oninput = render;
$('sheetCancel').onclick = () => $('sheet').close();
$('dClose').onclick = () => $('detail').close();
$('dContact').hidden = !navigator.contacts?.select;
$('settingsBtn').onclick = () => { $('shopName').value = store.get('kb.shop', ''); $('settings').showModal(); };
$('settings').onclose = () => store.set('kb.shop', $('shopName').value.trim());
$('manualBtn').onclick = () => { $('settings').close(); openSheet([blank()], 'New entry'); };
$('exportBtn').onclick = () => download('khatabol.csv', 'text/csv',
  [['date', 'customer', 'type', 'amount', 'note'], ...entries.map((e) => [e.date, e.customer, e.type, e.amount, e.note])]
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'));
$('backupBtn').onclick = () => download('khatabol-backup.json', 'application/json', JSON.stringify({ entries, phones, shop: store.get('kb.shop', '') }));
$('restore').onchange = async (ev) => {
  const [file] = ev.target.files; ev.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list = data.entries.flatMap((e, i) => normalizeEntries({ entries: [e] }).map((n) =>
      ({ ...n, id: `${Date.now()}-${i}`, date: new Date(e.date).toISOString() })));
    if (!list.length) throw new Error('empty');
    if (!confirm(`Replace your khata with ${plural(list.length, 'entry').replace('entrys', 'entries')} from this file?`)) return;
    entries = list;
    phones = Object.fromEntries(Object.entries(data.phones ?? {}).map(([k, v]) => [k, waNumber(String(v))]));
    store.set('kb.phones', phones);
    if (data.shop) { $('shopName').value = String(data.shop); }
    $('settings').close(); save(); setStatus('Backup restored');
  } catch { $('settings').close(); setStatus('That is not a KhataBol backup file.', true); }
};
$('resetBtn').onclick = () => {
  if (!confirm('Delete ALL entries from this phone? This cannot be undone.')) return;
  entries = []; phones = {}; store.set('kb.phones', phones); $('settings').close(); save(); setStatus('Khata deleted');
};
$('sampleBtn').onclick = () => {
  const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
  entries = [['Ahmed', 1450, 'credit', 'cheeni, ghee', 34], ['Ahmed', 500, 'payment', '', 20], ['Nasreen Apa', 2300, 'credit', 'mahine ka rashan', 18],
    ['Bilal', 820, 'credit', 'aata, doodh', 6], ['Usman Dhaba', 4200, 'credit', 'chawal 20 kg', 3], ['Sana Baji', 640, 'credit', 'daal, chai patti', 2],
    ['Sana Baji', 640, 'payment', '', 0], ['Bilal', 150, 'credit', 'anday', 0]]
    .map(([customer, amount, type, note, d], i) => ({ id: `sample-${i}`, customer, amount, type, note, date: ago(d) }));
  save(); setStatus('Sample khata. Delete it any time from Shop.');
};
toggleMic();
render();
