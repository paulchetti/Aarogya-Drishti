import { randomUUID } from 'node:crypto';

export function initializeEncounters(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS encounters (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patients(id),
    sequence INTEGER NOT NULL,
    author_id TEXT NOT NULL,
    author TEXT NOT NULL,
    recorded_at TEXT NOT NULL,
    source_task_id TEXT UNIQUE REFERENCES followups(id),
    next_task_id TEXT UNIQUE REFERENCES followups(id),
    payload TEXT NOT NULL,
    UNIQUE(patient_id,sequence)
  )`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS care_cycles(
      id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patients(id),
      concern TEXT NOT NULL, opened_at TEXT NOT NULL, closed_at TEXT,
      owner_id TEXT NOT NULL, UNIQUE(patient_id,id)
    );
    CREATE TABLE IF NOT EXISTS cycle_visits(
      encounter_id TEXT PRIMARY KEY REFERENCES encounters(id),
      patient_id TEXT NOT NULL, cycle_id TEXT NOT NULL,
      FOREIGN KEY(patient_id,cycle_id) REFERENCES care_cycles(patient_id,id)
    );
    CREATE INDEX IF NOT EXISTS cycle_history ON cycle_visits(patient_id,cycle_id);
    CREATE TABLE IF NOT EXISTS visit_records(
      encounter_id TEXT NOT NULL REFERENCES encounters(id),
      kind TEXT NOT NULL, record_id TEXT NOT NULL, summary TEXT NOT NULL,
      PRIMARY KEY(encounter_id,kind,record_id)
    );
    CREATE INDEX IF NOT EXISTS pending_reviews ON followups(patient_id,category,status,due_date);
    CREATE TABLE IF NOT EXISTS care_handoffs(
      referral_id TEXT NOT NULL, patient_id TEXT NOT NULL, cycle_id TEXT NOT NULL,
      encounter_id TEXT NOT NULL UNIQUE REFERENCES encounters(id),
      created_at TEXT NOT NULL, acknowledged_at TEXT, acknowledged_by TEXT,
      PRIMARY KEY(patient_id,referral_id),
      FOREIGN KEY(patient_id,cycle_id) REFERENCES care_cycles(patient_id,id)
    );
  `);
}

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { careStatus: status });
}

export function readVisits(db, patientId, {before = Number.MAX_SAFE_INTEGER, limit = 20, cycle = ''} = {}) {
  const size = Math.max(1, Math.min(50, Number.parseInt(limit,10) || 20));
  const cursor = Number.isSafeInteger(Number(before)) ? Number(before) : Number.MAX_SAFE_INTEGER;
  const rows = db.prepare(`SELECT e.*, c.id AS cycleId,c.concern FROM encounters e
    LEFT JOIN cycle_visits v ON e.id=v.encounter_id AND e.patient_id=v.patient_id
    LEFT JOIN care_cycles c ON v.cycle_id=c.id AND v.patient_id=c.patient_id
    WHERE e.patient_id=? AND e.sequence < ? AND (?='' OR c.id=?) ORDER BY e.sequence DESC LIMIT ?`)
    .all(patientId,cursor,String(cycle),String(cycle),size+1);
  const records = db.prepare('SELECT kind,record_id AS id,summary FROM visit_records WHERE encounter_id=? ORDER BY kind,record_id');
  const visits = rows.slice(0,size).map(({payload, ...row}) => ({...row, ...JSON.parse(payload), records:records.all(row.id)}));
  const pending = db.prepare(`SELECT f.id,f.due_date,f.assigned_to,c.concern,c.id AS cycleId FROM followups f
    LEFT JOIN encounters e ON e.next_task_id=f.id AND e.patient_id=f.patient_id
    LEFT JOIN cycle_visits v ON v.encounter_id=e.id AND v.patient_id=f.patient_id
    LEFT JOIN care_cycles c ON c.id=v.cycle_id AND c.patient_id=f.patient_id
    WHERE f.patient_id=? AND f.category='Clinical review' AND f.status='pending' ORDER BY f.due_date`).all(patientId);
  const handoffs = db.prepare('SELECT * FROM care_handoffs WHERE patient_id=? AND acknowledged_at IS NULL').all(patientId);
  return { visits, pending, handoffs, nextBefore:rows.length>size ? visits.at(-1).sequence : null };
}

export function recordVisit(db, patient, actor, body, now = new Date()) {
  const required = key => {
    const value = body[key];
    check(typeof value === 'string' && value.trim() && value.length <= 4000, 'Enter a valid ' + key);
    return value.trim();
  };
  const id = required('id');
  check(/^[a-zA-Z0-9-]{16,80}$/.test(id), 'Invalid request ID');
  const { sequence, stability, disposition, sourceTaskId = null, prescriptionIds = [] } = body;
  check(Number.isSafeInteger(sequence) && sequence > 0, 'Invalid sequence');
  check(['Unassessed','Stable','Improving','Worsening'].includes(stability), 'Select an assessment');
  check(['Review','Refer','Discharge'].includes(disposition), 'Select a plan');
  check(Array.isArray(prescriptionIds) && prescriptionIds.every(x => typeof x === 'string')
    && new Set(prescriptionIds).size === prescriptionIds.length, 'Invalid prescription selection');
  check(sourceTaskId === null || typeof sourceTaskId === 'string' && sourceTaskId.length, 'Invalid review task');
  const dueDate = disposition === 'Discharge' ? null : required('dueDate');
  const priority = dueDate ? required('priority') : null;
  check(!dueDate || ['High','Moderate','Low'].includes(priority), 'Select priority');
  const concern = body.concern === undefined ? '' : required('concern');
  const records = body.records ?? [];
  check(Array.isArray(records) && records.length + prescriptionIds.length <= 100 &&
    records.every(r => ['lab','document','screening','referral','note'].includes(r?.kind) && typeof r.id === 'string' && r.id.length > 0)
    && new Set(records.map(r=>r.kind+':'+r.id)).size === records.length, 'Invalid records');
  const referral = records.find(r=>r.kind==='referral');
  check(disposition !== 'Refer' || referral, 'Create a referral and link it before recording this handoff.');
  const payload = JSON.stringify({ requestedConcern:concern, requestedRecords:records.map(({kind,id})=>({kind,id})), priority, findings:required('findings'), medications:required('medications'),
    plan:required('plan'), stability, disposition, dueDate, prescriptionIds });
  const stamp = now.toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const prior = db.prepare('SELECT * FROM encounters WHERE id=?').get(id);
    if (prior) {
      check(prior.patient_id === patient.id && prior.author_id === actor.id && prior.sequence === sequence &&
        prior.payload === payload && prior.source_task_id === sourceTaskId, 'Conflicting retry', 409);
      db.exec('COMMIT');
      return;
    }
    const latest = db.prepare('SELECT max(sequence) AS n FROM encounters WHERE patient_id=?').get(patient.id);
    check(sequence === (latest.n || 0) + 1, 'Visit history changed. Reload before recording.', 409);
    const open = db.prepare("SELECT id FROM followups WHERE patient_id=? AND category='Clinical review' AND status='pending'").all(patient.id);
    check(sourceTaskId ? open.some(t => t.id === sourceTaskId) : !open.length || concern,
      'Select the outstanding review for this patient.', 409);
    const parent = sourceTaskId && db.prepare(`SELECT v.cycle_id FROM encounters e JOIN cycle_visits v ON v.encounter_id=e.id
      WHERE e.patient_id=? AND v.patient_id=? AND e.next_task_id=?`).get(patient.id,patient.id,sourceTaskId);
    const cycleId = parent?.cycle_id || id;
    if (!dueDate) check(!db.prepare('SELECT 1 FROM care_handoffs WHERE cycle_id=? AND acknowledged_at IS NULL').get(cycleId),
      'Specialist acknowledgment is still pending for this care cycle.',409);
    if (parent) {
      const changed = db.prepare('UPDATE care_cycles SET closed_at=?,owner_id=? WHERE id=? AND patient_id=? AND closed_at IS NULL')
        .run(dueDate ? null : stamp,actor.id,cycleId,patient.id);
      check(changed.changes === 1, 'Care cycle already closed.',409);
    } else {
      db.prepare('INSERT INTO care_cycles(id,patient_id,concern,opened_at,closed_at,owner_id) VALUES(?,?,?,?,?,?)')
        .run(id,patient.id,concern || 'Clinical review',stamp,dueDate ? null : stamp,actor.id);
    }
    for (const rx of prescriptionIds) {
      check(db.prepare('SELECT 1 FROM prescriptions WHERE patient_id=? AND id=?').get(patient.id,rx), 'Prescription does not match patient.');
    }
    if (sourceTaskId) {
      db.prepare("UPDATE followups SET status='completed', outcome=?, updated_at=? WHERE id=? AND patient_id=?")
        .run('Clinical review recorded at visit ' + sequence, stamp, sourceTaskId, patient.id);
    }
    const next = dueDate ? randomUUID() : null;
    if (next) {
      const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(now);
      check(/^\d{4}-\d\d-\d\d$/.test(dueDate) && Number.isFinite(Date.parse(dueDate))
        && new Date(dueDate).toISOString().startsWith(dueDate) && dueDate >= today, 'Choose today or a later valid review date.');
      db.prepare(`INSERT INTO followups(id,patient_id,patient_name,village,mandal,category,priority,due_date,assigned_to,status,created_at,updated_at)
        VALUES(?,?,?,?,?,'Clinical review',?,?,?,'pending',?,?)`)
        .run(next,patient.id,patient.name,patient.village || '',patient.mandal || '',priority,dueDate,actor.name,stamp,stamp);
    }
    db.prepare(`INSERT INTO encounters(id,patient_id,sequence,author_id,author,recorded_at,source_task_id,next_task_id,payload)
      VALUES(?,?,?,?,?,?,?,?,?)`).run(id,patient.id,sequence,actor.id,actor.name,stamp,sourceTaskId,next,payload);
    db.prepare('INSERT INTO cycle_visits(encounter_id,patient_id,cycle_id) VALUES(?,?,?)').run(id,patient.id,cycleId);
    const link = db.prepare('INSERT INTO visit_records(encounter_id,kind,record_id,summary) VALUES(?,?,?,?)');
    for (const rx of prescriptionIds) link.run(id,'prescription',rx,rx);
    for (const record of records) {
      const {kind,id:ref} = record;
      let summary;
      if (kind === 'lab') summary = db.prepare('SELECT test_type,status FROM lab_orders WHERE id=? AND patient_id=?').get(ref,patient.id);
      if (kind === 'document') summary = db.prepare('SELECT title,doc_type FROM ehr_documents WHERE id=? AND patient_id=?').get(ref,patient.id);
      if (kind === 'referral' && patient.referral?.referralId === ref) summary = patient.referral;
      if (kind === 'note') summary = patient.clinicalNotes?.find(n => n.id === ref);
      if (kind === 'screening') {
        const screening = patient.screeningHistory?.find(s => s.id === ref);
        if (screening) summary = {createdAt:screening.createdAt,classification:screening.report?.classification};
      }
      check(summary,'Record unavailable for this patient.',409);
      link.run(id,kind,ref,JSON.stringify(summary));
    }
    if (disposition === 'Refer') {
      const created = db.prepare(`INSERT INTO care_handoffs(referral_id,patient_id,cycle_id,encounter_id,created_at)
        VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING`).run(referral.id,patient.id,cycleId,id,stamp);
      check(created.changes===1,'Referral already linked to a handoff.',409);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
