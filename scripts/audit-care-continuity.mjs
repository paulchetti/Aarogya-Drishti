import { DatabaseSync } from 'node:sqlite';
import { hydratePatient } from '../server/patientBlocks.js';
import { pathToFileURL } from 'node:url';

// Run against a consistent local snapshot. Never import db.js, which also seeds data.
export function scan(db) {
  const count = sql => db.prepare('SELECT count(*) AS n FROM ' + sql).get().n;
  const missing = field => "trim(coalesce(" + field + ",'')) = ''";
  const orphan = table => count(table + ' t LEFT JOIN patients p ON p.id=t.patient_id WHERE p.id IS NULL OR ' + missing('t.patient_id'));
  const tasks = "followups WHERE lower(trim(status)) = 'pending' AND ";
  const result = {
    patients: count('patients'),
    invalidPatientJson: count('patients WHERE NOT json_valid(data_json)'),
    followups: count('followups'),
    unlinkedFollowups: orphan('followups'),
    pendingWithoutOwner: count(tasks + missing('assigned_to')),
    completedWithoutOutcome: count("followups WHERE lower(trim(status))='completed' AND " + missing('outcome')),
    prescriptions: count('prescriptions'),
    unlinkedPrescriptions: orphan('prescriptions'),
    incompletePrescriptions: count('prescriptions WHERE ' + ['medication_name','dosage','frequency','duration','prescribed_by','prescriber_reg_id'].map(missing).join(' OR ')),
    pendingWithoutCanonicalDate: 0,
    invalidScreeningHistory: 0,
    repeatedScreeningIds: 0,
  };
  for (const {due_date: value} of db.prepare("SELECT due_date FROM followups WHERE lower(trim(status))='pending'").all()) {
    if (!/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?$/.test(value)
        || !Number.isFinite(Date.parse(value)) || new Date(value.slice(0,10)).toISOString().slice(0,10) !== value.slice(0,10)) {
      result.pendingWithoutCanonicalDate++;
    }
  }
  for (const row of db.prepare('SELECT id,data_json FROM patients WHERE json_valid(data_json)').all()) {
    const header = JSON.parse(row.data_json);
    const history = (header?._careBlocks ? hydratePatient(db,row) : header)?.screeningHistory;
    if (history === undefined) continue;
    if (!Array.isArray(history)) { result.invalidScreeningHistory++; continue; }
    const seen = new Set();
    for (const item of history) {
      if (!item?.id || !Number.isFinite(Date.parse(item.createdAt))) result.invalidScreeningHistory++;
      if (item?.id && seen.has(item.id)) result.repeatedScreeningIds++;
      if (item?.id) seen.add(item.id);
    }
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('Provide a SQLite snapshot path');
  const db = new DatabaseSync(process.argv[2], {readOnly:true});
  try {
    db.exec('PRAGMA query_only=ON; BEGIN');
    console.log(JSON.stringify(scan(db), null, 2));
  } finally { db.close(); }
}
