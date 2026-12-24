import { beforeEach, afterEach, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { issueOrders } from '../../server/prescriptions.js';
import { initPrescriptionEvents, prescriptionHistory, recordMedicationEvent } from '../../server/prescriptionEvents.js';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
const clinician = { userType: 'employee', user: { id: 'c', designation: 'specialist', name: 'Clinician', regId: 'TEST-1' } };
const citizen = { userType: 'citizen', user: { id: 'a', name: 'Patient' } };
const input = { medicationName: 'Item', strength: 'S', dosage: 'D', route: 'R', duration: 'T',
  frequency: 'F', startDate: '2026-02-28', instructions: 'I', authorizedRefills: 2 };
let db, id;
const issue = (patientId = 'p') => issueOrders(db, clinician, { id: patientId, name: 'Test' },
  [input], new Date().toISOString())[0].id;
const apply = (action, expectedSeq, auth = clinician, extra = {}) =>
  recordMedicationEvent(db, auth, id, { action, expectedSeq, reason: 'Documented', ...extra }, patient => patient === 'p');
const history = () => prescriptionHistory(db, [id]).get(id);
const read = () => db.prepare('SELECT status, refills_remaining FROM prescriptions WHERE id = ?').get(id);

beforeEach(() => {
  db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE prescriptions (id TEXT PRIMARY KEY, patient_id, patient_name, medication_name,
    strength, dosage, route, frequency, duration, start_date, instructions, prescribed_by, prescriber_reg_id,
    status, refills_remaining, created_at)`);
  initPrescriptionEvents(db);
  id = issue();
});
afterEach(() => db.close());

it('requires a scoped clinician decision and a separate single dispensing confirmation per request', () => {
  const request = apply('request', 0, citizen);
  expect(() => apply('request', 0, citizen)).toThrow();
  expect(() => apply('approve', request.seq, citizen)).toThrow();
  expect(() => apply('dispense', request.seq)).toThrow();
  const approval = apply('approve', request.seq);
  expect(approval.refillsRemaining).toBe(2);
  const receipt = apply('dispense', approval.seq);
  expect(receipt.refillsRemaining).toBe(1);
  expect(() => apply('dispense', approval.seq)).toThrow();
  expect(history().map(row => row.action)).toEqual(['dispense', 'approve', 'request']);
  expect(history().every(event => event.requestId === request.requestId)).toBe(true);
  const second = apply('request', receipt.seq, citizen);
  expect(() => apply('approve', request.seq)).toThrow();
  const last = apply('dispense', apply('approve', second.seq).seq);
  expect(last.refillsRemaining).toBe(0);
  expect(() => apply('request', last.seq, citizen)).toThrow();
});

it('preserves the balance on rejection and prevents dispensing after a stop', () => {
  const rejected = apply('reject', apply('request', 0, citizen).seq);
  expect(read()).toEqual({ status: 'Active', refills_remaining: 2 });
  const approved = apply('approve', apply('request', rejected.seq, citizen).seq);
  const stop = apply('stop', approved.seq);
  expect(() => apply('dispense', stop.seq)).toThrow();
  expect(read()).toEqual({ status: 'Stopped', refills_remaining: 2 });
});

it('rejects inaccessible orders and mismatched replacements while preserving the original', () => {
  expect(() => recordMedicationEvent(db, citizen, id, { action: 'request', expectedSeq: 0 }, () => false)).toThrow();
  expect(() => apply('supersede', 0, clinician, { replacementId: issue('other') })).toThrow();
  const replacementId = issue();
  apply('supersede', 0, clinician, { replacementId });
  expect(history()[0].replacementId).toBe(replacementId);
  expect(read().status).toBe('Superseded');
});

it('rolls back the balance and status if recording a dispensing event fails', () => {
  const approval = apply('approve', apply('request', 0, citizen).seq);
  db.exec("CREATE TRIGGER refuse_insert BEFORE INSERT ON prescription_events BEGIN SELECT RAISE(ABORT, 'test failure'); END");
  expect(() => apply('dispense', approval.seq)).toThrow('test failure');
  expect(read()).toEqual({ status: 'Refill Approved', refills_remaining: 2 });
});
