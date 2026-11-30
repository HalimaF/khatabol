// Pure ledger logic, shared by the browser app and the server/tests.

// Validate whatever the AI returned before it touches the ledger.
export function normalizeEntries(raw) {
  const list = Array.isArray(raw?.entries) ? raw.entries : [];
  return list
    .map((e) => ({
      customer: String(e?.customer ?? '').trim().slice(0, 60),
      amount: Math.round(Math.abs(Number(e?.amount))),
      type: e?.type === 'payment' ? 'payment' : 'credit',
      note: String(e?.note ?? '').trim().slice(0, 120),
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

// Pakistani numbers in any common form -> wa.me format (923001234567).
export function waNumber(phone) {
  return phone.replace(/\D/g, '').replace(/^00/, '').replace(/^(92)?0?(?=3\d{9}$)/, '92').replace(/^0/, '92');
}

export function reminderText(customer, amount, shop) {
  const from = shop ? ` - ${shop}` : '';
  return `Assalam o Alaikum ${customer}, aap ke khaate mein Rs ${amount.toLocaleString('en-PK')} baqi hain. Jab suvidha ho ada kar dijiye. Shukriya${from}`;
}
