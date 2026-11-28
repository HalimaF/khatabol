import assert from 'node:assert/strict';
import { normalizeEntries, balances, reminderText } from './public/ledger.js';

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
console.log('All tests passed');
