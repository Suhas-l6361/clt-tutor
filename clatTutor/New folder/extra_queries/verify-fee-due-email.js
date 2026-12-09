import assert from 'node:assert/strict';
import {
  collectFeeDueReminders,
  getUnpaidInstallments,
  isInstallmentStillUnpaid,
} from './feeDueEmailLogic.js';

const receipt = {
  id: 10,
  student_id: 'STU1',
  name: 'Asha Rao',
  email: 'asha@example.com',
  batch: 'CLAT 2027',
  branch: 'Malleshwaram',
  tution_fess: 75000,
  amount_paid: 25000,
  created_at: '2026-06-02',
  installment_plan: [
    { due_date: '2026-08-24', amount: '25000' },
    { due_date: '2026-08-25', amount: '25000' },
    { due_date: '2026-09-25', amount: '25000' },
  ],
};

const unpaid = getUnpaidInstallments([receipt]);
assert.equal(unpaid.length, 2, 'first installment is covered by the 25k already paid');
assert.equal(unpaid[0].dueIso, '2026-08-25');

const students = new Map([['STU1', { student_id: 'STU1', name: 'Asha Rao', email: 'asha@example.com' }]]);

const before = collectFeeDueReminders([receipt], students, '2026-08-24');
assert.equal(before.length, 1);
assert.equal(before[0].kind, 'before');
assert.equal(before[0].dueIso, '2026-08-25');

const due = collectFeeDueReminders([receipt], students, '2026-08-25');
assert.equal(due[0].kind, 'due');

const after = collectFeeDueReminders([receipt], students, '2026-08-26');
assert.equal(after[0].kind, 'after');

const quiet = collectFeeDueReminders([receipt], students, '2026-08-20');
assert.equal(quiet.length, 0, 'no mail more than one day away');

const paidUp = {
  ...receipt,
  id: 11,
  amount_paid: 75000,
  created_at: '2026-08-26',
};
assert.equal(collectFeeDueReminders([receipt, paidUp], students, '2026-08-25').length, 0);
assert.equal(isInstallmentStillUnpaid([receipt, paidUp], '2026-08-25'), false);

console.log('fee due email logic checks passed');
