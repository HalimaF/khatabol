import assert from 'node:assert/strict';
import { normalizeEntries, balances, oldestDue, receiptText, reminderText, similarName, statementText, waNumber } from './public/ledger.js';

// AI output is validated: bad rows dropped, amounts cleaned, unknown types default to credit.
assert.deepEqual(
  normalizeEntries({ entries: [
    { customer: ' Ahmed ', amount: '450', type: 'credit', note: 'cheeni', date: '2026-11-01' },
    { customer: 'Bilal', amount: -1000.4, type: 'payment', date: 'kal' },
    { customer: '', amount: 50, type: 'credit' },
    { customer: 'X', amount: 'abc', type: 'credit' },
    { customer: 'Sana', amount: 200, type: 'weird' },
  ] }),
  [
    { customer: 'Ahmed', amount: 450, type: 'credit', note: 'cheeni', date: '2026-11-01' },
    { customer: 'Bilal', amount: 1000, type: 'payment', note: '', date: '' },
    { customer: 'Sana', amount: 200, type: 'credit', note: '', date: '' },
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

// Payments settle the oldest udhaar first.
const c = (amount, date) => ({ customer: 'A', amount, type: 'credit', date });
const p = (amount, date) => ({ customer: 'A', amount, type: 'payment', date });
assert.equal(oldestDue([c(300, '2026-11-05'), c(500, '2026-11-01'), p(500, '2026-11-06')]), '2026-11-05');
assert.equal(oldestDue([c(500, '2026-11-01'), p(499, '2026-11-06')]), '2026-11-01');
assert.equal(oldestDue([c(500, '2026-11-01'), p(500, '2026-11-06')]), '');

assert.equal(similarName('Ahmad', ['Bilal', 'Ahmed']), 'Ahmed');
assert.equal(similarName('ahmed', ['Ahmed', 'Ahmad']), '');
assert.equal(similarName('Ali', ['Ayla']), '');
assert.equal(similarName('Bilal', ['Ahmed']), '');

assert.match(receiptText('Sana', 200, 0, ''), /Rs 200 mil gaye. Hisaab saaf hai/);
assert.match(receiptText('Sana', 200, 1300, 'X'), /Baqi Rs 1,300.*X/);
assert.match(statementText('A', [p(200, '2026-11-06'), c(500, '2026-11-01')], ''), /1 Nov: udhaar Rs 500\n6 Nov: jama Rs 200\nBaqi: Rs 300/);

console.log('All tests passed');
