import express from 'express';
import { db, getAllPatientObjects, getPatientObjectById } from './db.js';
import { canAccessPatientRecord, requireAuth } from './authMiddleware.js';

const router = express.Router();
const labRoles = new Set(['diagnostic_center', 'diagnostic_centre']);
const operational = new Set(['anm', 'phc_officer', 'specialist', 'citizen', ...labRoles]);
const roleFor = auth => auth.userType === 'citizen' ? 'citizen' :
  normalize(auth.designation || auth.session?.designation || auth.user?.designation);
const normalize = value => String(value || '').trim().toLowerCase();
const list = value => Array.isArray(value) ? value : [];
const dateOnly = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 10) === value ? value : '';
const time = value => /^\d{4}-\d{2}-\d{2}T/.test(value) ? Date.parse(value) || 0 : 0;

// Never expose notes, report text or medication details through the worklist.
export function buildPath(patient, data, role, today) {
  const lab = labRoles.has(role);
  const citizen = role === 'citizen';
  const history = [];
  const actions = [];
  const event = (at, actor, action) => history.push({ at: time(at) ? at : '', actor, action });
  const add = (stage, owner, nextAction, due = '', assignedTo = '') => {
    const dueDate = dateOnly(due);
    actions.push({ stage, owner, nextAction, dueDate, overdue: Boolean(dueDate && dueDate < today),
      ...(!citizen && assignedTo ? { assignedTo } : {}) });
  };
  for (const order of data.labs || []) {
    const ref = order.id;
    event(order.created_at, 'Ordering clinician', 'Test ordered ' + ref);
    if (order.sample_collected) event(order.sample_collected_at, 'Diagnostic centre', 'Sample collected ' + ref);
    if (order.status === 'Report Ready' || order.report_doc_id) {
      event(order.updated_at, 'Diagnostic centre', 'Report available ' + ref);
      if (!lab && !data.reviews?.some(r => r.record_id === ref && r.recorded_at >= order.updated_at)) {
        add('Report review', 'Clinician', citizen ? 'Discuss your report with your clinician.' : 'Review and link the report in Visits. Order ' + ref);
      }
    } else if (!['Cancelled', 'Canceled'].includes(order.status)) {
      const sample = order.sample_required && !order.sample_collected;
      add(sample ? 'Sample pending' : 'Report pending', 'Diagnostic centre',
        citizen ? (sample ? 'Contact the diagnostic centre to arrange collection.' : 'Check Documents for your report.')
          : (sample ? 'Record sample collection for ' : 'Upload the report for ') + ref, '', order.destination_lab);
    }
  }
  if (!lab) {
    const visits = data.visits || [];
    const latest = visits.at(-1);
    const screenings = [...list(patient.screeningHistory).map(s => s?.createdAt), ...(data.ncd || []).map(s => s.created_at)];
    for (const at of screenings) event(at, 'Screening team', 'Screening recorded');
    for (const visit of visits) event(visit.recorded_at, citizen ? 'Clinician' : visit.author, 'Visit ' + visit.sequence + ' recorded');
    for (const handoff of data.handoffs || []) {
      event(handoff.created_at, 'Referring clinician', 'Specialist handoff sent');
      if (handoff.acknowledged_at) event(handoff.acknowledged_at, 'Specialist', 'Handoff acknowledged');
      else add('Awaiting acknowledgment', 'Specialist', citizen ? 'Check with your clinic for referral updates.' : 'Acknowledge the handoff in Visits. Referral ' + handoff.referral_id);
    }
    if (patient.status === 'referred_to_specialist' && !data.handoffs?.some(h => h.referral_id === patient.referral?.referralId)) {
      add('Specialist referral', 'Specialist', citizen ? 'Confirm your specialist appointment.' : 'Review the referral and record the next visit.');
    }
    for (const slot of data.bookings || []) {
      const when = dateOnly(slot.slot_date) ? ' for ' + slot.slot_date + ' ' + slot.slot_time : '';
      event(slot.booked_at, 'Scheduling team', 'Appointment booked' + when);
    }
    for (const f of data.tasks || []) {
      const clinical = f.category === 'Clinical review';
      const owner = clinical ? 'Clinician' : 'ANM';
      const label = clinical ? 'Clinical review' : 'Outreach';
      event(f.created_at, 'Care team', label + ' requested');
      if (f.status === 'completed') event(f.updated_at, owner, label + ' completed');
      if (f.status !== 'pending') continue;
      const slot = data.bookings?.find(b => b.followup_id === f.id);
      const booking = slot && dateOnly(slot.slot_date) ? slot.slot_date + ' ' + slot.slot_time : '';
      let action = citizen ? (clinical ? 'Contact your clinic to arrange review.' : 'Coordinate the outreach visit with your ANM.')
        : clinical ? 'Record reassessment in Visits.' : 'Record the visit outcome in Pending Follow-ups.';
      if (booking) action = (citizen ? 'Check your booking for ' : action + ' Booking ') + booking + '.';
      if (!dateOnly(f.due_date)) action += ' Confirm the due date.';
      add(label, owner, action, f.due_date, f.assigned_to);
    }
    for (const rx of data.orders || []) {
      event(rx.created_at, 'Prescriber', 'Prescription issued');
      if (rx.status === 'Refill Requested') add('Refill decision', 'Prescriber', citizen ? 'Check your refill request status.' : 'Review the refill request in Prescriptions.');
      if (rx.status === 'Refill Approved') add('Dispensing pending', 'Prescriber', citizen ? 'Confirm collection with your clinic.' : 'Verify and record dispensing in Prescriptions.');
    }
    const labels = { request: 'Refill requested', approve: 'Refill approved', reject: 'Refill declined', dispense: 'Dispensing recorded', stop: 'Prescription stopped', supersede: 'Prescription replaced' };
    for (const e of data.rxEvents || []) if (Object.hasOwn(labels,e.action)) event(e.created_at, 'Medication record', labels[e.action]);
    if (patient.updateRequests?.some?.(r => r.status === 'awaiting_patient')) {
      add('Information requested', 'Patient', citizen ? 'Respond to the update request.' : 'Check for a patient response.');
    }
    if ((!latest && !actions.length && patient.status !== 'closed') || screenings.some(at => time(at) > time(latest?.recorded_at))) {
      add('Initial review', 'PHC doctor', citizen ? 'Contact your PHC to confirm review.' : 'Review the record and document the assessment in Visits.');
    }
  }
  const owned = { anm: ['ANM'], phc_officer: ['PHC doctor','Clinician','Prescriber'], specialist: ['Specialist','Clinician','Prescriber'], citizen: ['Patient'] };
  const priority = a => Number(a.overdue) * 2 + Number(owned[role]?.includes(a.owner) || false);
  actions.sort((a,b) => priority(b) - priority(a) || (a.dueDate || '~').localeCompare(b.dueDate || '~'));
  history.sort((a,b) => time(b.at) - time(a.at));
  const primary = actions[0] || { stage: 'No pending action recorded', owner: '', nextAction: 'Check the latest record for the care plan.' };
  return { patientId: patient.id, name: patient.name, ...primary, actions, history };
}

export function readCarePaths(database, auth, patients, today, selected = false) {
  const role = roleFor(auth);
  if (!operational.has(role)) return { success: false, records: [], summary: {} };
  const diagnostic = labRoles.has(role);
  const facility = normalize(auth.user?.facility);
  const allowed = patients.filter(p => p?.id && (diagnostic ? facility : canAccessPatientRecord(auth,p)));
  const ids = JSON.stringify(allowed.map(p => p.id));
  const grouped = new Map();
  const load = (key, sql, ...args) => {
    for (const row of database.prepare(sql).all(ids, ...args)) {
      if (!grouped.has(row.patient_id)) grouped.set(row.patient_id, {});
      const data = grouped.get(row.patient_id);
      (data[key] ??= []).push(row);
    }
  };
  const scope = ' IN (SELECT value FROM json_each(?))';
  load('labs', 'SELECT id,patient_id,created_at,updated_at,status,sample_required,sample_collected,sample_collected_at,report_doc_id,destination_lab FROM lab_orders WHERE patient_id' + scope +
    (diagnostic ? ' AND lower(trim(destination_lab))=?' : ''), ...(diagnostic ? [facility] : []));
  if (!diagnostic) {
    load('visits', 'SELECT patient_id,author,author_id,recorded_at,sequence FROM encounters WHERE patient_id' + scope + ' ORDER BY sequence');
    load('reviews', "SELECT e.patient_id,e.recorded_at,r.record_id FROM encounters e JOIN visit_records r ON r.encounter_id=e.id WHERE r.kind='lab' AND e.patient_id" + scope);
    load('handoffs', 'SELECT patient_id,referral_id,created_at,acknowledged_at FROM care_handoffs WHERE patient_id' + scope);
    load('tasks', 'SELECT id,patient_id,category,status,created_at,updated_at,due_date,assigned_to FROM followups WHERE patient_id' + scope);
    load('bookings', "SELECT s.patient_id,a.followup_id,COALESCE(a.booked_at,s.updated_at) AS booked_at,s.slot_date,s.slot_time FROM clinician_schedules s LEFT JOIN appointment_followups a ON a.slot_id=s.id AND a.patient_id=s.patient_id WHERE s.status='booked' AND s.patient_id" + scope);
    load('ncd', 'SELECT patient_id,created_at FROM anm_ncd_screenings WHERE patient_id' + scope);
    load('orders', 'SELECT patient_id,created_at,status FROM prescriptions WHERE patient_id' + scope);
    load('rxEvents', 'SELECT p.patient_id,e.created_at,e.action FROM prescription_events e JOIN prescriptions p ON p.id=e.prescription_id WHERE p.patient_id' + scope + ' ORDER BY e.seq DESC');
  }
  const records = [];
  const summary = {};
  for (const p of allowed) {
    const data = grouped.get(p.id) || {};
    if (diagnostic && !data.labs?.length) continue;
    if (!selected && role === 'specialist' && !p.referral && !data.handoffs?.length &&
        !data.visits?.some(v => v.author_id === (auth.session?.user_id || auth.user?.id))) continue;
    const path = buildPath(p, data, role, today);
    for (const action of path.actions) {
      const group = summary[action.stage] ??= { owner: action.owner, count: 0, overdue: 0 };
      group.count++;
      if (action.overdue) group.overdue++;
    }
    if (selected || role === 'citizen' || path.actions.length) records.push(path);
  }
  records.sort((a,b) => Number(Boolean(b.overdue)) - Number(Boolean(a.overdue)) ||
    (a.dueDate || '~').localeCompare(b.dueDate || '~') || String(a.name).localeCompare(String(b.name)));
  return { success: true, role, records, summary };
}

router.get('/workflow/care-path', requireAuth, (req,res) => {
  res.set('Cache-Control', 'private, no-store');
  const { patientId } = req.query;
  if (!operational.has(roleFor(req.auth)) ||
      (patientId !== undefined && (typeof patientId !== 'string' || !patientId.trim()))) {
    return res.status(403).json({success:false, message:'Individual workflow unavailable.'});
  }
  const patients = patientId ? [getPatientObjectById(patientId)] : getAllPatientObjects();
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date());
  const result = readCarePaths(db, req.auth, patients, today, Boolean(patientId));
  if (patientId && !result.records.length) return res.status(404).json({success:false,message:'Workflow unavailable.'});
  return res.json(result);
});

export default router;
