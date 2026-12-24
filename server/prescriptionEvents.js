import { randomUUID } from 'node:crypto';
import { canPrescribe } from './prescriptions.js';

export function initPrescriptionEvents(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS prescription_events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      prescription_id TEXT NOT NULL REFERENCES prescriptions(id),
      request_id TEXT,
      action TEXT NOT NULL CHECK(action IN ('request','approve','reject','dispense','stop','supersede')),
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      reason TEXT NOT NULL,
      replacement_id TEXT REFERENCES prescriptions(id),
      created_at TEXT NOT NULL,
      UNIQUE(request_id, action)
    );
    CREATE INDEX IF NOT EXISTS rx_history ON prescription_events(prescription_id, seq);
    CREATE UNIQUE INDEX IF NOT EXISTS rx_decision ON prescription_events(request_id)
      WHERE action IN ('approve','reject');
  `);
}

export function prescriptionHistory(db, ids) {
  const result = new Map();
  const rows = db.prepare(`SELECT seq, prescription_id AS prescriptionId, request_id AS requestId,
    action, actor_name AS actorName, actor_role AS actorRole, reason, replacement_id AS replacementId,
    created_at AS createdAt FROM prescription_events
    WHERE prescription_id IN (SELECT value FROM json_each(?)) ORDER BY seq DESC`).all(JSON.stringify(ids));
  for (const row of rows) {
    if (!result.has(row.prescriptionId)) result.set(row.prescriptionId, []);
    result.get(row.prescriptionId).push(row);
  }
  return result;
}

const statuses = {
  request: 'Refill Requested', approve: 'Refill Approved', reject: 'Active',
  dispense: 'Active', stop: 'Stopped', supersede: 'Superseded',
};

export function availableActions(auth, order, latest) {
  const clinical = auth.userType === 'employee' && canPrescribe(auth);
  if (!clinical && auth.userType !== 'citizen') return [];
  if (!['Active', 'Refill Requested', 'Refill Approved'].includes(order.status)) return [];
  const actions = clinical ? ['stop', 'supersede'] : [];
  // Legacy automatic approvals lack a traceable request and clinician decision.
  const complete = ['medication_name','strength','route','dosage','frequency','duration','start_date',
    'instructions','prescribed_by','prescriber_reg_id'].every(key => order[key]?.trim()) &&
    !/^(APMC-)?VERIFIED$/i.test(order.prescriber_reg_id.trim());
  if (!complete || order.refills_remaining <= 0) return actions;
  if (order.status === 'Active') actions.push('request');
  if (clinical && order.status === 'Refill Requested' && latest?.action === 'request') actions.push('approve', 'reject');
  if (clinical && order.status === 'Refill Approved' && latest?.action === 'approve') actions.push('dispense');
  return actions;
}

export class MedicationError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function recordMedicationEvent(db, auth, id, input, canAccess) {
  const { action, expectedSeq } = input;
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (!Object.hasOwn(statuses, action) || typeof action !== 'string' ||
      !Number.isSafeInteger(expectedSeq) || expectedSeq < 0 ||
      (action !== 'request' && !reason) || reason.length > 1000) {
    throw new MedicationError(400, 'Specify the current order revision, action and a note of up to 1000 characters.');
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    const order = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(id);
    if (!order || !canAccess(order.patient_id)) throw new MedicationError(404, 'Prescription unavailable.');
    const latest = db.prepare('SELECT * FROM prescription_events WHERE prescription_id = ? ORDER BY seq DESC LIMIT 1').get(id);
    if ((latest?.seq ?? 0) !== expectedSeq || !availableActions(auth, order, latest).includes(action)) {
      throw new MedicationError(409, 'Action unavailable. Refresh the current order before continuing.');
    }
    let replacementId = null;
    if (action === 'supersede') {
      const replacement = typeof input.replacementId === 'string' &&
        db.prepare("SELECT * FROM prescriptions WHERE id = ? AND patient_id = ? AND status = 'Active'")
          .get(input.replacementId, order.patient_id);
      if (!replacement || replacement.id === id || replacement.created_at < order.created_at) {
        throw new MedicationError(400, 'Select a newer active prescription for this patient.');
      }
      replacementId = replacement.id;
    }
    const requestId = action === 'request' ? randomUUID() :
      order.status === 'Active' ? null : latest?.request_id ?? null;
    const decrement = action === 'dispense' ? 1 : 0;
    const changed = db.prepare(`UPDATE prescriptions SET status = ?, refills_remaining = refills_remaining - ?
      WHERE id = ? AND status = ? AND refills_remaining >= ?`)
      .run(statuses[action], decrement, id, order.status, decrement);
    if (!changed.changes) throw new MedicationError(409, 'Prescription status changed. Refresh and review.');
    const { lastInsertRowid } = db.prepare(`INSERT INTO prescription_events
      (prescription_id, request_id, action, actor_id, actor_name, actor_role, reason, replacement_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, requestId, action, auth.user.id, auth.user.name,
      auth.userType === 'citizen' ? 'citizen' : auth.user.designation, reason, replacementId, new Date().toISOString());
    db.exec('COMMIT');
    return { id, status: statuses[action], refillsRemaining: order.refills_remaining - decrement,
      requestId, seq: lastInsertRowid };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
