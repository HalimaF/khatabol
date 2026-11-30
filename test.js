import assert from 'node:assert/strict';
import { normalizeEntries, balances, reminderText, waNumber } from './public/ledger.js';

// AI output is validated: bad rows dropped, amounts cleaned, unknown types default to credit.
assert.deepEqual(
  normalizeEntries({ entries: [
    { customer: ' Ahmed ', amount: '450', type: 'credit', note: 'cheeni' },
    { customer: 'Bilal', amount: -1000.4, type: 'payment' },
    { customer: '', amount: 50, type: 'credit' },
    { customer: 'X', amount: 'abc', type: 'credit' },
    { customer: 'Sana', amount: 200, type: 'weird' },
  ] }),
  [
    { customer: 'Ahmed', amount: 450, type: 'credit', note: 'cheeni' },
    { customer: 'Bilal', amount: 1000, type: 'payment', note: '' },
    { customer: 'Sana', amount: 200, type: 'credit', note: '' },
  ],
);
assert.deepEqual(normalizeEntries(null), []);

// Balances merge names case-insensitively and sort highest debt first.
const b = balances([
  { customer: 'Ahmed', amount: 450, type: 'credit', date: '2026-11-01' },
  { customer: 'ahmed', amount: 200, type: 'payment', date: '2026-11-02' },
  { customer: 'Bilal', amount: 1000, type: 'credit', date: '2026-11-01' },
]);
assert.deepEqual(b.map((r) => [r.customer, r.balance]), [['Bilal', 1000], ['Ahmed', 250]]);

assert.match(reminderText('Ahmed', 1250, 'Bismillah Store'), /Rs 1,250.*Bismillah Store/);
assert.doesNotMatch(reminderText('Sana', 100, ''), /bhai/);

for (const p of ['03001234567', '3001234567', '+92 300 1234567', '00923001234567', '0300-1234567', '+92 (0)300 1234567'])
  assert.equal(waNumber(p), '923001234567', p);
assert.equal(waNumber('+44 7700 900123'), '447700900123');
assert.equal(waNumber('04235123456'), '924235123456');
assert.equal(waNumber(''), '');

console.log('All tests passed');
