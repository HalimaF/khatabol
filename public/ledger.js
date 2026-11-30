// Pure ledger logic, shared by the browser app and the server/tests.

const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

// Validate whatever the AI returned before it touches the ledger.
export function normalizeEntries(raw) {
  const list = Array.isArray(raw?.entries) ? raw.entries : [];
  return list
    .map((e) => ({
      customer: String(e?.customer ?? '').trim().slice(0, 60),
      amount: Math.round(Math.abs(Number(e?.amount))),
      type: e?.type === 'payment' ? 'payment' : 'credit',
      note: String(e?.note ?? '').trim().slice(0, 120),
      date: isDate(e?.date) ? e.date : '',
    }))
    .filter((e) => e.customer && Number.isFinite(e.amount) && e.amount > 0);
}

// credit = customer took goods on udhaar (owes more); payment = customer paid back.
export function balances(entries) {
  const map = new Map();
  for (const e of entries) {
    const key = e.customer.toLowerCase();
    const row = map.get(key) ?? { customer: e.customer, balance: 0, last: e.date };
    row.balance += e.type === 'credit' ? e.amount : -e.amount;
    if (e.date > row.last) row.last = e.date;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.balance - a.balance);
}

// Date of the oldest udhaar not yet covered, when payments settle the oldest udhaar first. '' when nothing is owed.
export function oldestDue(customerEntries) {
  let paid = customerEntries.reduce((s, e) => s + (e.type === 'payment' ? e.amount : 0), 0);
  const credits = customerEntries.filter((e) => e.type === 'credit').sort((a, b) => a.date.localeCompare(b.date));
  for (const c of credits) {
    if (paid < c.amount) return c.date;
    paid -= c.amount;
  }
  return '';
}

// Ahmad / Ahmed are usually one person: compare consonants only. The shopkeeper always confirms.
const sound = (s) => s.toLowerCase().replace(/[^a-z]/g, '').replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
export function similarName(name, names) {
  if (names.some((n) => n.toLowerCase() === name.toLowerCase())) return '';
  const key = sound(name);
  return key.length < 2 ? '' : names.find((n) => sound(n) === key) ?? '';
}

// Pakistani numbers in any common form -> wa.me format (923001234567).
export function waNumber(phone) {
  return phone.replace(/\D/g, '').replace(/^00/, '').replace(/^(92)?0?(?=3\d{9}$)/, '92').replace(/^0/, '92');
}

const money = (n) => `Rs ${Math.abs(n).toLocaleString('en-PK')}`;
const sign = (shop) => (shop ? ` - ${shop}` : '');

export function reminderText(customer, amount, shop) {
  return `Assalam o Alaikum ${customer}, aap ke khaate mein ${money(amount)} baqi hain. Jab sahulat ho ada kar dijiye. Shukriya${sign(shop)}`;
}

export function receiptText(customer, amount, balance, shop) {
  const left = balance > 0 ? `Baqi ${money(balance)}.` : balance < 0 ? `Advance ${money(balance)}.` : 'Hisaab saaf hai.';
  return `Assalam o Alaikum ${customer}, ${money(amount)} mil gaye. ${left} Shukriya${sign(shop)}`;
}

export function statementText(customer, customerEntries, shop) {
  const lines = [...customerEntries].sort((a, b) => a.date.localeCompare(b.date)).map((e) =>
    `${new Date(e.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}: ${e.type === 'credit' ? 'udhaar' : 'jama'} ${money(e.amount)}${e.note ? ` (${e.note})` : ''}`);
  const balance = balances(customerEntries)[0]?.balance ?? 0;
  const total = balance > 0 ? `Baqi: ${money(balance)}` : balance < 0 ? `Advance: ${money(balance)}` : 'Hisaab saaf hai';
  return `Assalam o Alaikum ${customer}, aap ka hisaab${sign(shop)}\n${lines.join('\n')}\n${total}`;
}
