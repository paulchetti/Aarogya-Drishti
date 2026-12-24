import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { scan } from './audit-care-continuity.mjs';
const db = new DatabaseSync(':memory:');
db.exec(`
CREATE TABLE patients(id,data_json);
CREATE TABLE followups(patient_id,status,due_date,assigned_to,outcome);
CREATE TABLE prescriptions(patient_id,medication_name,dosage,frequency,duration,prescribed_by,prescriber_reg_id);
INSERT INTO patients VALUES ('a','{"screeningHistory":[{"id":"s","createdAt":"2026-01-01"},{"id":"s"}]}'),('b','{');
INSERT INTO followups VALUES ('a','pending','2026-02-28','x',''),('a','pending','2026-02-30','x',''),('','pending','Tomorrow','',''),('a','completed','','x',' ');
INSERT INTO prescriptions VALUES ('c','private','','','','','');
PRAGMA query_only=ON;
`);
assert.deepEqual(scan(db), {
  patients:2, invalidPatientJson:1, followups:4, unlinkedFollowups:1,
  pendingWithoutOwner:1, completedWithoutOutcome:1, prescriptions:1,
  unlinkedPrescriptions:1, incompletePrescriptions:1, pendingWithoutCanonicalDate:2,
  invalidScreeningHistory:1, repeatedScreeningIds:1,
});
db.close();
