import { createHash } from 'node:crypto';

export const revision = Symbol('patient revision');
const fields = ['timeline','screeningHistory','oralPhotos','clinicalNotes','appointments','investigations','updateRequests'];
const hash = value => createHash('sha256').update(value).digest('hex');
const blockSize = 16;

export function initializePatientBlocks(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS patient_blocks (
    patient_id TEXT NOT NULL REFERENCES patients(id),
    field TEXT NOT NULL, position INTEGER NOT NULL,
    digest TEXT NOT NULL, items TEXT NOT NULL,
    PRIMARY KEY(patient_id,field,position)
  )`);
}

// Group from the oldest end. Prepending a visit only changes the newest block.
export function splitPatient(patient) {
  const header = {...patient};
  delete header._careBlocks;
  const blocks = [];
  for (const field of fields) {
    const list = patient[field];
    if (!Array.isArray(list) || !list.length) continue;
    delete header[field];
    header._careBlocks ??= {};
    const digests = [];
    for (let end=list.length; end>0; end-=blockSize) {
      const items = JSON.stringify(list.slice(Math.max(0,end-blockSize),end));
      const digest = hash(items);
      blocks.push({field,position:digests.length,digest,items});
      digests.push(digest);
    }
    header._careBlocks[field] = digests;
  }
  return {json:JSON.stringify(header),blocks};
}

export function storeBlocks(db,patientId,blocks) {
  const old = db.prepare('SELECT field,position,digest FROM patient_blocks WHERE patient_id=?').all(patientId);
  const remaining = new Map(old.map(b=>[b.field+':'+b.position,b]));
  const put = db.prepare(`INSERT INTO patient_blocks(patient_id,field,position,digest,items) VALUES(?,?,?,?,?)
    ON CONFLICT(patient_id,field,position) DO UPDATE SET digest=excluded.digest,items=excluded.items`);
  for (const b of blocks) {
    const key = b.field+':'+b.position;
    if (remaining.get(key)?.digest !== b.digest) put.run(patientId,b.field,b.position,b.digest,b.items);
    remaining.delete(key);
  }
  for (const b of remaining.values()) db.prepare('DELETE FROM patient_blocks WHERE patient_id=? AND field=? AND position=?').run(patientId,b.field,b.position);
}

export function hydratePatient(db,row) {
  if (!row) return null;
  let patient;
  try { patient = JSON.parse(row.data_json); } catch { return null; }
  if (!patient || patient.id !== row.id) return null;
  const manifest = patient._careBlocks;
  if (manifest) {
    const rows = db.prepare('SELECT field,position,items FROM patient_blocks WHERE patient_id=? ORDER BY position DESC').all(row.id);
    for (const [field,digests] of Object.entries(manifest)) {
      const parts = rows.filter(r=>r.field===field);
      if (!fields.includes(field) || !Array.isArray(digests) || !digests.length ||
        parts.length !== digests.length || parts.some(r=>hash(r.items)!==digests[r.position])) {
        throw Error('Incomplete patient history');
      }
      patient[field] = parts.flatMap(r=>JSON.parse(r.items));
    }
    delete patient._careBlocks;
  }
  patient[revision] = hash(row.data_json);
  return patient;
}

export function saveVersioned(db, patient, persistHeader) {
  const {json,blocks} = splitPatient(patient);
  db.exec('SAVEPOINT save_patient');
  try {
    const current = db.prepare('SELECT data_json FROM patients WHERE id=?').get(patient.id);
    if (current ? patient[revision] !== hash(current.data_json) : patient[revision] !== undefined) {
      throw Object.assign(Error('Patient record changed. Reload before saving.'), {code:'PATIENT_CONFLICT'});
    }
    persistHeader(json);
    storeBlocks(db,patient.id,blocks);
    db.exec('RELEASE save_patient');
    patient[revision] = hash(json);
    return patient;
  } catch (error) {
    db.exec('ROLLBACK TO save_patient; RELEASE save_patient');
    throw error;
  }
}
