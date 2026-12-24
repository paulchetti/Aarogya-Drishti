import crypto from 'node:crypto';
import express from 'express';
import { initializeAppointmentFollowups, linkAppointment, listFollowupsWithBookings } from '../appointmentFollowups.js';
import { initializeAnmAttribution, employeeSignature } from '../anmAttribution.js';
import {
  db,
  getAllPatientObjects,
  getPatientObjectById,
  savePatientObject,
  writeAuditEvent,
  getTelemetryState,
  saveTelemetryState,
  pushNotification,
} from '../db.js';
import { canAccessPatientRecord, enforcePatientRecordAccess, getClientIp, matchesCitizenContact, requireAuth, requireRole } from '../authMiddleware.js';
import { validateOrders, issueOrders } from '../prescriptions.js';
import callChat from './callChat.js';
import { orderReceipt } from '../orderReceipt.js';
import {
  initPrescriptionEvents, prescriptionHistory, availableActions, recordMedicationEvent, MedicationError,
} from '../prescriptionEvents.js';

const router = express.Router();
initializeAppointmentFollowups(db);
initializeAnmAttribution(db);
const STAFF_ROLES = ['anm', 'phc_officer', 'specialist', 'district_admin', 'system_admin', 'diagnostic_center', 'diagnostic_centre'];
const CLINICIAN_ROLES = ['phc_officer', 'specialist', 'district_admin', 'system_admin', 'diagnostic_center', 'diagnostic_centre'];
const DIAGNOSTIC_ROLES = ['diagnostic_center', 'diagnostic_centre'];

function actorName(auth) {
  return auth?.user?.name || auth?.user?.fullName || 'Aarogya User';
}

function actorRole(auth) {
  return auth?.user?.roleLabel || auth?.user?.role || auth?.designation || 'Staff';
}

function callerDesignation(auth) {
  return String(
    auth?.designation ||
    auth?.session?.designation ||
    auth?.user?.designation ||
    (auth?.userType === 'citizen' ? 'citizen' : '')
  ).toLowerCase();
}

function isStaffAuth(auth) {
  return auth?.userType !== 'citizen' && STAFF_ROLES.includes(callerDesignation(auth));
}

function isDiagnosticAuth(auth) {
  return auth?.userType !== 'citizen' && DIAGNOSTIC_ROLES.includes(callerDesignation(auth));
}

function getCitizenMatchedIds(auth) {
  return new Set((auth?.user?.matchedPatientRecords || []).map((p) => p.id).filter(Boolean));
}

function genShortId(prefix) {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function normalizeSlotTime(value) {
  const text = String(value || '').trim();
  const match = text.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return text.toLowerCase();
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (minutes > 59 || hours > 23) return text.toLowerCase();
  if (match[3]) {
    if (hours < 1 || hours > 12) return text.toLowerCase();
    hours = (hours % 12) + (match[3].toUpperCase() === 'PM' ? 12 : 0);
  }
  return hours * 60 + minutes;
}

function normalizeSlotDate(value) {
  const text = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const normalized = text.toLowerCase();
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  if (normalized === 'tomorrow') date.setDate(date.getDate() + 1);
  else if (normalized !== 'today') return normalized;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function safeJsonParse(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function isNotificationForCaller(n, desig, uid, matchedPatientIds = new Set()) {
  const targetRole = String(n.recipient_role || 'all').toLowerCase();
  if (n.recipient_user_id) return n.recipient_user_id === uid;
  if (targetRole === 'citizen' && matchedPatientIds.size > 0 && n.link_target) {
    const parts = String(n.link_target).split(':');
    if (parts.some((part) => matchedPatientIds.has(part))) return true;
  }
  if (targetRole === 'all') return true;
  if (desig && targetRole.includes(desig)) return true;
  if (desig === 'phc_officer' && targetRole.includes('phc')) return true;
  if (desig === 'specialist' && targetRole.includes('specialist')) return true;
  if ((desig === 'diagnostic_center' || desig === 'diagnostic_centre') && (targetRole.includes('diagnostic') || targetRole.includes('lab'))) return true;
  if (desig === 'district_admin' && targetRole.includes('district')) return true;
  if (desig === 'system_admin' && targetRole.includes('system')) return true;
  return false;
}

function notifyPatientPortalsForLab(patientObj, notifPayload) {
  if (!patientObj) return 0;
  const linkedCitizens = db.prepare('SELECT id, phone, email FROM citizens').all()
    .filter(citizen=>matchesCitizenContact(citizen,patientObj));
  linkedCitizens.forEach((citizen) => {
    pushNotification({
      recipientRole: 'citizen',
      recipientUserId: citizen.id,
      ...notifPayload,
    });
  });
  return linkedCitizens.length;
}

/* ==========================================================================
   1. NOTIFICATIONS
   ========================================================================== */

router.get('/workflow/notifications', requireAuth, (req, res) => {
  const desig = callerDesignation(req.auth);
  const uid = String(req.auth.user?.id || '');
  const matchedIds = desig === 'citizen' ? getCitizenMatchedIds(req.auth) : new Set();

  const rows = db
    .prepare("SELECT * FROM notifications WHERE recipient_user_id = ? OR recipient_user_id='' OR recipient_user_id IS NULL ORDER BY created_at DESC")
    .all(uid)
    .filter((n) => isNotificationForCaller(n, desig, uid, matchedIds)).slice(0,80);

  const notifications = rows.map((r) => ({
    id: r.id,
    recipientRole: r.recipient_role,
    recipientUserId: r.recipient_user_id,
    title: r.title,
    message: r.message,
    category: r.category,
    severity: r.severity,
    linkTarget: r.link_target,
    isRead: Boolean(r.is_read),
    createdAt: r.created_at,
  }));

  return res.json({
    success: true,
    unreadCount: notifications.filter((n) => !n.isRead).length,
    notifications,
  });
});

router.patch('/workflow/notifications/read', requireAuth, (req, res) => {
  const desig = callerDesignation(req.auth);
  const uid = String(req.auth.user?.id || '');
  const { id, all } = req.body || {};
  const upd = db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?');

  if (all) {
    const matchedIds = desig === 'citizen' ? getCitizenMatchedIds(req.auth) : new Set();
    const mine = db
      .prepare('SELECT id, recipient_role, recipient_user_id, link_target FROM notifications WHERE is_read = 0')
      .all()
      .filter((n) => isNotificationForCaller(n, desig, uid, matchedIds));
    mine.forEach((n) => upd.run(n.id));
  } else if (id) {
    const row = db.prepare('SELECT id, recipient_role, recipient_user_id, link_target FROM notifications WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ success: false, message: 'Notification not found.' });
    const matchedIds = desig === 'citizen' ? getCitizenMatchedIds(req.auth) : new Set();
    if (!isNotificationForCaller(row, desig, uid, matchedIds)) {
      return res.status(403).json({ success: false, message: 'Cannot modify another user notification.' });
    }
    upd.run(id);
  }
  return res.json({ success: true });
});

/* ==========================================================================
   2. FOLLOW-UPS
   ========================================================================== */

function followupView(r) {
  return {
    slotId: r.slot_id || null, appointmentId: r.appointment_id || null,
    id: r.id, patientId: r.patient_id, patientName: r.patient_name,
    village: r.village, mandal: r.mandal, category: r.category,
    priority: r.priority, dueDate: r.due_date, assignedTo: r.assigned_to,
    status: r.status, outcome: r.outcome, notes: r.notes,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

function followupTransaction(work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

router.get('/workflow/followups', requireAuth, (req, res) => {
  const allowed = new Set(getAllPatientObjects()
    .filter((patient) => canAccessPatientRecord(req.auth, patient))
    .map((patient) => patient.id));
  const followups = listFollowupsWithBookings(db, req.query.patientId == null ? null : String(req.query.patientId))
    .filter((row) => allowed.has(row.patient_id))
    .map(followupView);
  return res.json({ success: true, followups });
});

router.post('/workflow/followups', requireRole(...STAFF_ROLES), (req, res) => {
  const {
    patientId, category = 'Oral Follow-Up Visit', priority = 'High',
    dueDate, assignedTo = '', notes = '',
  } = req.body || {};
  if (![patientId, category, priority, dueDate, assignedTo, notes].every((v) => typeof v === 'string') ||
      !patientId.trim() || !category.trim() || !priority.trim() || category.trim().toLowerCase() === 'clinical review') {
    return res.status(400).json({ success: false, message: 'Choose a patient and an outreach category and priority.' });
  }
  const patient = getPatientObjectById(patientId);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found.' });
  if (!enforcePatientRecordAccess(req, res, patient)) return;
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || dueDate < today ||
      !Number.isFinite(Date.parse(dueDate)) || new Date(dueDate).toISOString().slice(0, 10) !== dueDate) {
    return res.status(400).json({ success: false, message: 'Provide a valid due date (YYYY-MM-DD) today or later.' });
  }

  const owner = assignedTo.trim() || actorName(req.auth);
  const assignedEmployee = !assignedTo.trim() || owner === employeeSignature(req.auth.user) ? req.auth.user.id : null;
  const result = followupTransaction(() => {
    const existing = db.prepare('SELECT * FROM followups WHERE patient_id = ? AND category = ? AND due_date = ?')
      .get(patientId, category.trim(), dueDate);
    if (existing) {
      if (existing.assigned_to !== owner || existing.notes !== notes || existing.priority !== priority) {
        return { conflict: true };
      }
      return { row: existing, replay: true };
    }
    const id = 'FOL-' + crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO followups (id, patient_id, patient_name, village, mandal, category, priority, due_date, assigned_to, assigned_employee_id, status, outcome, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', ?, ?, ?)
    `).run(id, patientId, patient.name, patient.village || '', patient.mandal || '', category.trim(), priority, dueDate, owner, assignedEmployee, notes, now, now);
    writeAuditEvent({
      actor: actorName(req.auth), role: actorRole(req.auth), event: `Scheduled Follow-Up (${id})`,
      resource: patientId, ip: getClientIp(req), status: 'SCHEDULED', statusClass: 'follow-up',
    });
    return { row: db.prepare('SELECT * FROM followups WHERE id = ?').get(id) };
  });
  if (result.conflict) return res.status(409).json({ success: false, message: 'This follow-up already exists with different details.' });
  return res.status(result.replay ? 200 : 201).json({ success: true, followup: followupView(result.row) });
});

router.patch('/workflow/followups/:id', requireRole(...STAFF_ROLES), (req, res) => {
  const row = db.prepare('SELECT * FROM followups WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ success: false, message: 'Follow-up not found.' });
  const pt = getPatientObjectById(row.patient_id);
  if (!enforcePatientRecordAccess(req, res, pt)) return;
  if (row.category.trim().toLowerCase() === 'clinical review') {
    return res.status(409).json({ success: false, message: 'Record a clinical encounter to close this review.' });
  }
  const { status, outcome, notes = row.notes } = req.body || {};
  if (status !== 'completed' || typeof outcome !== 'string' || !outcome.trim() || typeof notes !== 'string') {
    return res.status(400).json({ success: false, message: 'Outreach completion requires an explicit outcome.' });
  }
  if (row.status !== 'pending') {
    if (row.status === status && row.outcome === outcome.trim() && row.notes === notes) {
      return res.json({ success: true, ...followupView(row) });
    }
    return res.status(409).json({ success: false, message: 'Follow-up is no longer pending.' });
  }
  const now = new Date().toISOString();
  const actor = actorName(req.auth);
  const completed = followupTransaction(() => {
    const update = db.prepare("UPDATE followups SET status = ?, outcome = ?, notes = ?, updated_at = ?, completed_employee_id = ? WHERE id = ? AND status = 'pending'")
      .run(status, outcome.trim(), notes, now, req.auth.user.id, row.id);
    if (!update.changes) return false;
    const patient = getPatientObjectById(pt.id);
    if (!canAccessPatientRecord(req.auth, patient)) throw new Error('Patient assignment changed.');
    patient.navigation ||= { assignedNavigator: row.assigned_to || actor, remindersSent: 0 };
    patient.navigation.contactAttempts ||= [];
    patient.navigation.contactAttempts.unshift({
      taskId: row.id, date: now, type: row.category, outcome: outcome.trim(), by: actor,
    });
    patient.timeline ||= [];
    patient.timeline.unshift({
      taskId: row.id, type: 'outreach', recordedAt: now,
      date: new Date(now).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }),
      actor, action: `Outreach completed (${row.id})`, details: outcome.trim(),
    });
    savePatientObject(patient, now);
    writeAuditEvent({
      actor, role: actorRole(req.auth), event: `Completed outreach (${row.id})`,
      resource: patient.id, ip: getClientIp(req), status: 'COMPLETED', statusClass: 'follow-up',
    });
    return true;
  });
  if (!completed) return res.status(409).json({ success: false, message: 'Refresh this follow-up.' });
  return res.json({ success: true, id: row.id, status, outcome: outcome.trim(), updatedAt: now });
});

/* ==========================================================================
   3. DIAGNOSTIC LAB ORDERS & PROVIDER FEEDBACK
   ========================================================================== */

function mapLabOrderRow(r) {
  return {
    id: r.id,
    patientId: r.patient_id,
    patientName: r.patient_name,
    testType: r.test_type,
    specimen: r.specimen,
    destinationLab: r.destination_lab,
    phcName: r.phc_name || '',
    urgency: r.urgency,
    status: r.status,
    resultSummary: r.result_summary,
    orderedBy: r.ordered_by,
    sampleRequired: Boolean(r.sample_required ?? 1),
    sampleCollected: Boolean(r.sample_collected ?? 0),
    sampleId: r.sample_id || '',
    sampleCollectedAt: r.sample_collected_at || '',
    sampleCondition: r.sample_condition || '',
    reportDocId: r.report_doc_id || '',
    reportFileName: r.report_file_name || '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function clinicalWrite(work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    work();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function linkedPatient(req, res) {
  const id = req.body?.patientId;
  if (typeof id !== 'string' || !id.trim()) {
    res.status(400).json({ success: false, message: 'Select a patient record by ID.' });
    return null;
  }
  const patient = getPatientObjectById(id);
  if (!patient) {
    res.status(404).json({ success: false, message: 'Patient record not found.' });
    return null;
  }
  return enforcePatientRecordAccess(req, res, patient) ? patient : null;
}

function accessiblePatientIds(auth, patientId) {
  const records = patientId ? [getPatientObjectById(patientId)] : getAllPatientObjects();
  return JSON.stringify(records.filter(p => canAccessPatientRecord(auth, p)).map(p => p.id));
}

function diagnosticFacility(auth) {
  return isDiagnosticAuth(auth) ? String(auth.user?.facility || '').trim().toLowerCase() : '';
}

function canAccessOrder(auth, row, patient) {
  if (!patient || patient.id !== row.patient_id) return false;
  const lab = diagnosticFacility(auth);
  return canAccessPatientRecord(auth, patient) ||
    Boolean(lab && lab === String(row.destination_lab || '').trim().toLowerCase());
}

// Legacy orders store the clinician name. Avoid sending patient details to a
// whole role or choosing an arbitrary account when the name is ambiguous.
function notifyOrderingClinician(order, patient, message) {
  const useId = Boolean(order.ordering_employee_id);
  const recipients = db.prepare(`SELECT id, designation, facility, mandal FROM employees
    WHERE ${useId ? 'id = ?' : 'lower(name) = lower(?)'} AND status = 'Active' AND designation IN ('phc_officer','specialist')`)
    .all(useId ? order.ordering_employee_id : order.ordered_by);
  if (recipients.length !== 1) return;
  const user = recipients[0];
  if (!canAccessPatientRecord({ user }, patient)) return;
  pushNotification({
    recipientRole: user.designation, recipientUserId: user.id,
    title: `Diagnostic update: ${patient.name}`, message,
    category: 'lab_report', severity: 'info', linkTarget: `patient:${patient.id}`,
  });
}

router.get('/workflow/lab-orders', requireAuth, (req, res) => {
  const patientId = String(req.query.patientId || '');
  const patients = new Map((patientId ? [getPatientObjectById(patientId)] : getAllPatientObjects())
    .filter(Boolean).map(p => [p.id, p]));
  const rows = db.prepare('SELECT * FROM lab_orders ORDER BY created_at DESC').all()
    .filter(row => canAccessOrder(req.auth, row, patients.get(row.patient_id)));
  return res.json({ success: true, labOrders: rows.map(mapLabOrderRow) });
});

router.post('/workflow/lab-orders', requireRole(...CLINICIAN_ROLES), (req, res) => {
  const {
    patientId = '',
    testType: rawTestType,
    testName = '',
    specimen = 'Buccal Mucosa',
    destinationLab = 'Aarogya Diagnostic Centre, Paderu',
    phcName = '',
    urgency = 'Within 48 Hours',
    sampleRequired = true,
    notes = '',
  } = req.body || {};

  const testType = rawTestType || testName;
  if (!patientId || !String(testType || '').trim() || !String(destinationLab || '').trim()) {
    return res.status(400).json({ success: false, message: 'Patient, type of test requested, and diagnostic centre are required.' });
  }
  if (String(testType).length > 180 || String(specimen).length > 180 || String(destinationLab).length > 180) {
    return res.status(400).json({ success: false, message: 'Test, specimen, and diagnostic centre details must be 180 characters or fewer.' });
  }
  const patient = linkedPatient(req, res);
  if (!patient) return;
  const resolvedPatientId = patient.id;
  const resolvedPatientName = patient.name;
  const resolvedPhc = String(phcName || patient?.assignedPhc?.name || (patient?.mandal ? `${patient.mandal} PHC` : '')).trim();
  const cleanTestType = String(testType).trim();
  const cleanSpecimen = String(specimen || '').trim();
  const cleanDestinationLab = String(destinationLab).trim();
  const cleanUrgency = String(urgency || 'Routine').trim();
  const diagnosticRecipients = db.prepare(`
    SELECT id FROM employees
    WHERE designation IN (?, ?) AND lower(facility) = lower(?) AND status = 'Active'
  `).all(...DIAGNOSTIC_ROLES, cleanDestinationLab);
  if (diagnosticRecipients.length === 0) {
    return res.status(400).json({ success: false, message: 'No active diagnostic centre is registered under that name. Choose a registered centre.' });
  }
  const sampleReqFlag = sampleRequired !== false && sampleRequired !== 'false' && sampleRequired !== 0 ? 1 : 0;
  const initialStatus = sampleReqFlag ? 'Awaiting Sample Collection' : 'Ordered';
  const id = genShortId('LAB-2026');
  const now = new Date().toISOString();
  const orderedBy = actorName(req.auth);
  let patientNotified = false;

  clinicalWrite(() => {
    db.prepare(`
      INSERT INTO lab_orders (
        id, patient_id, patient_name, test_type, specimen, destination_lab, urgency,
        status, result_summary, ordered_by, sample_required, sample_collected, phc_name, created_at, updated_at, ordering_employee_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
    `).run(
      id,
      resolvedPatientId,
      resolvedPatientName,
      cleanTestType,
      cleanSpecimen,
      cleanDestinationLab,
      cleanUrgency,
      initialStatus,
      String(notes || '').trim(),
      orderedBy,
      sampleReqFlag,
      resolvedPhc,
      now,
      now,
      req.auth.user.id
    );


    patient.investigations = patient.investigations || [];
    patient.investigations.unshift({
      id,
      type: cleanTestType,
      specimen: cleanSpecimen,
      lab: cleanDestinationLab,
      orderedDate: now,
      status: 'ordered',
      sampleRequired: Boolean(sampleReqFlag),
      statusLabel: sampleReqFlag ? 'Sample Collection Required — Visit Diagnostic Center' : 'Ordered • Awaiting Processing',
      specialistSignedBy: orderedBy,
      reportPending: true,
    });
    patient.timeline = patient.timeline || [];
    patient.timeline.unshift({
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      actor: orderedBy,
      action: `Diagnostic Test Ordered (${id})`,
      details: `${cleanTestType} → ${cleanDestinationLab}${sampleReqFlag ? ' (Sample collection required)' : ''}`,
    });
    savePatientObject(patient);

    if (sampleReqFlag) {
      patientNotified = notifyPatientPortalsForLab(patient, {
        title: `Sample Collection Required: ${cleanTestType}`,
        message: `${orderedBy} requested ${cleanTestType}. Sample collection is required — please visit ${cleanDestinationLab}.`,
        category: 'diagnostic_visit',
        severity: 'high',
        linkTarget: `diagnostic_visit:${patient.id}:${id}`,
      }) > 0;
    }

    diagnosticRecipients.forEach((recipient) => {
      pushNotification({
        recipientRole: 'diagnostic_center',
        recipientUserId: recipient.id,
        title: `New Lab Order: ${resolvedPatientName}`,
        message: `${cleanTestType} ordered by ${orderedBy} → ${cleanDestinationLab}.`,
        category: 'lab',
        severity: 'high',
        linkTarget: 'lab_orders',
      });
    });

    writeAuditEvent({
      actor: orderedBy,
      role: actorRole(req.auth),
      event: `Created Lab Order ${id}`,
      resource: `${resolvedPatientName} • ${cleanTestType}`,
      ip: getClientIp(req),
      status: sampleReqFlag ? 'SAMPLE REQUIRED' : 'ORDERED',
      statusClass: 'normal',
    });
  });

  const savedOrderRow = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(id);
  return res.status(201).json({
    success: true,
    patientNotified,
    labOrder: mapLabOrderRow(savedOrderRow),
    patient,
  });
});

router.post('/workflow/lab-orders/:id/report', requireRole(...DIAGNOSTIC_ROLES), (req, res) => {
  const labOrder = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(req.params.id);
  if (!labOrder) return res.status(404).json({ success: false, message: 'Lab order not found.' });
  const patient = getPatientObjectById(labOrder.patient_id);
  if (!canAccessOrder(req.auth, labOrder, patient)) {
    return res.status(403).json({ success: false, message: 'This order is not assigned to your diagnostic centre.' });
  }
  if (labOrder.report_doc_id || labOrder.status === 'Report Ready') {
    return res.status(409).json({ success: false, message: 'A report has already been uploaded for this test order.' });
  }

  const reportDate = String(req.body?.reportDate || '').trim();
  const findings = String(req.body?.findings || '').trim();
  const fileName = String(req.body?.fileName || '').trim();
  const dataUrl = String(req.body?.dataUrl || '');
  const pdfMatch = dataUrl.match(/^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/i);
  const parsedReportDate = new Date(`${reportDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate) || Number.isNaN(parsedReportDate.getTime()) || parsedReportDate.toISOString().slice(0, 10) !== reportDate) {
    return res.status(400).json({ success: false, message: 'Enter a valid report date.' });
  }
  if (!findings || findings.length > 4000) return res.status(400).json({ success: false, message: 'Enter diagnostic findings (4,000 characters or fewer).' });
  if (!pdfMatch || !fileName.toLowerCase().endsWith('.pdf')) {
    return res.status(400).json({ success: false, message: 'Upload the diagnostic report as a PDF file.' });
  }
  const pdfBytes = Buffer.from(pdfMatch[1], 'base64');
  if (pdfBytes.length < 5 || pdfBytes.subarray(0, 5).toString('ascii') !== '%PDF-' || pdfBytes.length > 10 * 1024 * 1024) {
    return res.status(400).json({ success: false, message: 'Upload a valid PDF report under 10 MB.' });
  }


  const now = new Date().toISOString();
  const reportDocument = {
    id: genShortId('DOC-2026'),
    patientId: labOrder.patient_id,
    patientName: patient.name,
    docType: 'Laboratory Test Report',
    title: `${labOrder.test_type} Report`,
    facility: req.auth.user?.facility || labOrder.destination_lab,
    doctor: actorName(req.auth),
    fileName,
    mimeType: 'application/pdf',
    dataUrl,
    notes: `Test: ${labOrder.test_type}\nReport date: ${reportDate}\nDiagnostic findings: ${findings}\nLab order: ${labOrder.id}`,
    uploadedBy: actorName(req.auth),
    createdAt: now,
  };

  clinicalWrite(() => {
    db.prepare(`
      INSERT INTO ehr_documents (id, patient_id, patient_name, doc_type, title, facility, doctor, file_name, mime_type, data_url, notes, uploaded_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      reportDocument.id,
      reportDocument.patientId,
      reportDocument.patientName,
      reportDocument.docType,
      reportDocument.title,
      reportDocument.facility,
      reportDocument.doctor,
      reportDocument.fileName,
      reportDocument.mimeType,
      reportDocument.dataUrl,
      reportDocument.notes,
      reportDocument.uploadedBy,
      reportDocument.createdAt
    );
    db.prepare('UPDATE lab_orders SET status = ?, result_summary = ?, report_doc_id = ?, report_file_name = ?, updated_at = ? WHERE id = ?')
      .run('Report Ready', findings, reportDocument.id, fileName, now, labOrder.id);

    patient.investigations = (patient.investigations || []).map((investigation) =>
      investigation.id === labOrder.id
        ? {
            ...investigation,
            status: 'completed',
            statusLabel: 'Report Ready',
            reportPending: false,
            resultSummary: findings,
            reportDate,
            reportDocumentId: reportDocument.id,
          }
        : investigation
    );
    patient.timeline = patient.timeline || [];
    patient.timeline.unshift({
      date: new Date(reportDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }),
      actor: actorName(req.auth),
      action: `Diagnostic Report Uploaded (${labOrder.id})`,
      details: `${labOrder.test_type} report dated ${reportDate}: ${findings}`,
    });
    savePatientObject(patient);

    notifyOrderingClinician(labOrder, patient, `${labOrder.test_type} report dated ${reportDate} is available in the patient record.`);

    writeAuditEvent({
      actor: actorName(req.auth),
      role: actorRole(req.auth),
      event: `Uploaded Diagnostic Report for ${patient.id}`,
      resource: `${labOrder.id} • ${labOrder.test_type}`,
      ip: getClientIp(req),
      status: 'REPORT READY',
      statusClass: 'normal',
    });
  });

  const updatedLabRow = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(labOrder.id);

  return res.status(201).json({
    success: true,
    labOrder: {
      ...mapLabOrderRow(updatedLabRow),
      specimen: updatedLabRow.specimen,
    },
    document: {
      id: reportDocument.id,
      patientId: reportDocument.patientId,
      patientName: reportDocument.patientName,
      docType: reportDocument.docType,
      title: reportDocument.title,
      facility: reportDocument.facility,
      doctor: reportDocument.doctor,
      fileName: reportDocument.fileName,
      mimeType: reportDocument.mimeType,
      notes: reportDocument.notes,
      uploadedBy: reportDocument.uploadedBy,
      createdAt: reportDocument.createdAt,
    },
  });
});

router.patch('/workflow/lab-orders/:id', requireRole(...CLINICIAN_ROLES), (req, res) => {
  const row = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ success: false, message: 'Lab order not found.' });

  const pt = getPatientObjectById(row.patient_id);
  if (!canAccessOrder(req.auth, row, pt)) {
    return res.status(403).json({ success: false, message: 'Lab order unavailable.' });
  }
  if (row.report_doc_id || row.status === 'Report Ready') {
    return res.status(409).json({ success: false, message: 'A report is already attached.' });
  }
  const {
    status,
    resultSummary,
    sampleCollected,
    sampleId,
    sampleCollectedAt,
    sampleCondition,
  } = req.body || {};

  const nextStatus = status || row.status;
  if (nextStatus === 'Report Ready') return res.status(400).json({ success: false, message: 'Upload the report to mark it ready.' });
  const nextResult = resultSummary !== undefined ? resultSummary : row.result_summary;
  const nextSampleCollected = sampleCollected !== undefined ? (sampleCollected ? 1 : 0) : row.sample_collected;
  const nextSampleId = sampleId !== undefined ? sampleId : row.sample_id;
  const nextSampleAt = sampleCollectedAt !== undefined ? sampleCollectedAt : row.sample_collected_at;
  const nextCondition = sampleCondition !== undefined ? sampleCondition : row.sample_condition;
  const now = new Date().toISOString();

  clinicalWrite(() => {
    db.prepare(`
      UPDATE lab_orders
      SET status = ?, result_summary = ?, sample_collected = ?, sample_id = ?, sample_collected_at = ?, sample_condition = ?, updated_at = ?
      WHERE id = ?
    `).run(nextStatus, nextResult, nextSampleCollected, nextSampleId, nextSampleAt, nextCondition, now, row.id);

    const done = nextStatus === 'Completed';
    pt.investigations = (pt.investigations || []).map((inv) =>
      inv.id === row.id
        ? {
            ...inv,
            status: done ? 'completed' : 'scheduled',
            statusLabel: nextResult ? `${nextStatus}: ${nextResult}` : nextStatus,
            reportPending: true,
          }
        : inv
    );
    pt.timeline = pt.timeline || [];
    pt.timeline.unshift({
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      actor: actorName(req.auth),
      action: `Lab Order ${row.id} → ${nextStatus}`,
      details: nextResult || `Updated status to ${nextStatus}`,
    });
    savePatientObject(pt);

    if (nextStatus === 'Completed') {
      notifyOrderingClinician(row, pt, `${row.test_type} status updated to ${nextStatus}.`);
    }
  });

  const updatedRow = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(row.id);
  return res.json({ success: true, labOrder: mapLabOrderRow(updatedRow), id: row.id, status: nextStatus, resultSummary: nextResult, updatedAt: now });
});

router.get('/workflow/feedback', requireAuth, (req, res) => {
  let rows = db.prepare('SELECT * FROM provider_feedback ORDER BY created_at DESC').all();
  if (!isStaffAuth(req.auth)) {
    const matchedIds = getCitizenMatchedIds(req.auth);
    rows = rows.filter((r) => matchedIds.has(r.patient_id));
  }
  return res.json({
    success: true,
    feedback: rows.map((r) => ({
      id: r.id,
      referralId: r.referral_id,
      patientId: r.patient_id,
      patientName: r.patient_name,
      senderId: r.sender_id,
      senderName: r.sender_name,
      recipientFacility: r.recipient_facility,
      message: r.message,
      actionItems: r.action_items,
      createdAt: r.created_at,
    })),
  });
});

router.post('/workflow/feedback', requireRole(...CLINICIAN_ROLES), (req, res) => {
  const {
    referralId = '',
    patientId = '',
    patientName,
    recipientFacility = 'Referring PHC',
    message,
    actionItems = '',
  } = req.body || {};

  if (!patientName || !message) {
    return res.status(400).json({ success: false, message: 'Patient name and feedback message are required.' });
  }

  const id = genShortId('FB-2026');
  const now = new Date().toISOString();
  const senderName = actorName(req.auth);

  db.prepare(`
    INSERT INTO provider_feedback (id, referral_id, patient_id, patient_name, sender_id, sender_name, recipient_facility, message, action_items, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, referralId, patientId, patientName, req.auth.user?.id || '', senderName, recipientFacility, message, actionItems, now);

  if (patientId) {
    const pt = getPatientObjectById(patientId);
    if (pt) {
      pt.clinicalNotes = pt.clinicalNotes || [];
      pt.clinicalNotes.unshift({
        id,
        date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        clinician: senderName,
        mode: 'Specialist Advisory',
        text: `${message}${actionItems ? ` [Action: ${actionItems}]` : ''}`,
      });
      savePatientObject(pt);
    }
  }

  pushNotification({
    recipientRole: 'phc_officer',
    title: `Specialist Feedback: ${patientName}`,
    message: `${senderName}: ${message.slice(0, 100)}`,
    category: 'feedback',
    severity: 'info',
    linkTarget: 'feedback',
  });

  return res.status(201).json({
    success: true,
    feedbackItem: {
      id,
      referralId,
      patientId,
      patientName,
      senderId: req.auth.user?.id || '',
      senderName,
      recipientFacility,
      message,
      actionItems,
      createdAt: now,
    },
  });
});

/* ==========================================================================
   4. PRESCRIPTIONS & REFILL WORKFLOW
   ========================================================================== */

initPrescriptionEvents(db);

router.get('/workflow/prescriptions', requireAuth, (req, res) => {
  const patientId = req.query.patientId ? String(req.query.patientId) : '';
  const candidates = patientId
    ? [getPatientObjectById(patientId)]
    : getAllPatientObjects();
  const allowed = candidates.filter(p => canAccessPatientRecord(req.auth, p)).map(p => p.id);
  const rows = db.prepare(`SELECT * FROM prescriptions
    WHERE patient_id IN (SELECT value FROM json_each(?)) ORDER BY created_at DESC, id DESC`)
    .all(JSON.stringify(allowed));
  const history = prescriptionHistory(db, rows.map(row => row.id));
  return res.json({
    success: true,
    prescriptions: rows.map((r) => ({
      events: history.get(r.id) || [],
      availableActions: availableActions(req.auth, r, history.get(r.id)?.[0]),
      id: r.id,
      patientId: r.patient_id,
      patientName: r.patient_name,
      medicationName: r.medication_name,
      strength: r.strength,
      route: r.route,
      startDate: r.start_date,
      dosage: r.dosage,
      frequency: r.frequency,
      duration: r.duration,
      instructions: r.instructions,
      prescribedBy: r.prescribed_by,
      prescriberRegId: r.prescriber_reg_id,
      status: r.status,
      refillsRemaining: r.refills_remaining,
      createdAt: r.created_at,
    })),
  });
});

router.post('/workflow/prescriptions', requireRole('phc_officer', 'specialist'), (req, res) => {
  const order = req.body || {};
  if (typeof order.patientId !== 'string' || !order.patientId.trim()) {
    return res.status(400).json({ success: false, message: 'Patient ID is required.' });
  }
  const patient = getPatientObjectById(order.patientId);
  if (!canAccessPatientRecord(req.auth, patient)) {
    return res.status(403).json({ success: false, message: 'Patient unavailable.' });
  }
  const error = validateOrders(req.auth, [order]);
  if (error) return res.status(400).json({ success: false, message: error });
  const receipt = orderReceipt(db,req,patient.id,'prescription');
  if (receipt.error) return res.status(409).json({success:false,message:receipt.error});
  if (receipt.previous) return res.status(201).json({success:true,prescription:receipt.previous});
  db.exec('BEGIN IMMEDIATE');
  try {
    const [prescription] = issueOrders(db, req.auth, patient, [order], new Date().toISOString());
    receipt.save(prescription);
    db.exec('COMMIT');
    return res.status(201).json({ success: true, prescription });
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
});

function applyMedicationEvent(req, res, input) {
  try {
    const result = recordMedicationEvent(db, req.auth, req.params.id, input,
      patientId => canAccessPatientRecord(req.auth, getPatientObjectById(patientId)));
    if (input.action === 'request') {
      pushNotification({
        recipientRole: 'phc_officer',
        title: 'Refill request',
        message: 'Review pending refill requests in the prescription history.',
        category: 'pharmacy',
        severity: 'info',
      });
    }
    return res.json({ success: true, ...result });
  } catch (error) {
    if (!(error instanceof MedicationError)) throw error;
    return res.status(error.status).json({ success: false, message: error.message });
  }
}

router.post('/workflow/prescriptions/:id/refill', requireAuth, (req, res) =>
  applyMedicationEvent(req, res, { action: 'request', expectedSeq: req.body?.expectedSeq ?? 0 }));

router.post('/workflow/prescriptions/:id/events', requireRole('phc_officer', 'specialist'), (req, res) =>
  applyMedicationEvent(req, res, req.body || {}));

/* ==========================================================================
   5. EHR DOCUMENTS (REAL UPLOAD & DOWNLOAD) & QUESTIONNAIRES
   ========================================================================== */

router.get('/workflow/documents', requireAuth, (req, res) => {
  const patientId = req.query.patientId ? String(req.query.patientId) : '';
  const lab = diagnosticFacility(req.auth);
  const allowed = accessiblePatientIds(req.auth, patientId);
  const rows = db.prepare(`SELECT id, patient_id, patient_name, doc_type, title, facility, doctor,
      file_name, mime_type, notes, uploaded_by, created_at FROM ehr_documents AS d
    WHERE (? = '' OR d.patient_id = ?) AND (
      d.patient_id IN (SELECT value FROM json_each(?))
      OR (? <> '' AND EXISTS (
        SELECT 1 FROM lab_orders l JOIN patients p ON p.id = l.patient_id
        WHERE l.patient_id = d.patient_id AND l.report_doc_id = d.id AND lower(trim(l.destination_lab)) = ?
      )))
    ORDER BY created_at DESC LIMIT ?`).all(patientId, patientId, allowed, lab, lab, patientId ? -1 : 100);

  return res.json({
    success: true,
    documents: rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      patientName: r.patient_name,
      docType: r.doc_type,
      title: r.title,
      facility: r.facility,
      doctor: r.doctor,
      fileName: r.file_name,
      mimeType: r.mime_type,
      notes: r.notes,
      uploadedBy: r.uploaded_by,
      createdAt: r.created_at,
    })),
  });
});

router.post('/workflow/documents', requireAuth, (req, res) => {
  const {
    docType = 'Uploaded Clinical Document',
    title,
    facility = 'Aarogya Drishti Health Portal',
    doctor = '',
    fileName = 'clinical-record.txt',
    mimeType = 'text/plain',
    dataUrl = '',
    notes = '',
    labOrderId = '',
  } = req.body || {};

  if (!title && !fileName) {
    return res.status(400).json({ success: false, message: 'Document title or file is required.' });
  }

  const pt = linkedPatient(req, res);
  if (!pt) return;
  const { id: patientId, name: patientName } = pt;
  if (labOrderId) {
    return res.status(400).json({ success: false, message: 'Submit diagnostic reports through the assigned lab order.' });
  }

  if (dataUrl && !/^data:(application\/pdf|text\/plain|image\/(?:jpeg|jpg|png|webp|gif));base64,/i.test(dataUrl)) {
    return res.status(400).json({ success: false, message: 'Only PDF, TXT, or safe raster image attachments are permitted.' });
  }

  const id = genShortId('DOC-2026');
  const now = new Date().toISOString();
  const uploadedBy = actorName(req.auth);

  clinicalWrite(() => {
    db.prepare(`
      INSERT INTO ehr_documents (id, patient_id, patient_name, doc_type, title, facility, doctor, file_name, mime_type, data_url, notes, uploaded_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, patientId, patientName, docType, title || fileName, facility, doctor || uploadedBy, fileName, mimeType, dataUrl, notes, uploadedBy, now);


    pt.timeline = pt.timeline || [];
    pt.timeline.unshift({
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      actor: uploadedBy,
      action: `Uploaded EHR Document: ${title || fileName}`,
      details: `${docType}${notes ? ` — ${notes}` : ''}`,
    });
    savePatientObject(pt);
  });

  return res.status(201).json({
    success: true,
    document: {
      id,
      patientId,
      patientName,
      docType,
      title: title || fileName,
      facility,
      doctor: doctor || uploadedBy,
      fileName,
      mimeType,
      notes,
      uploadedBy,
      createdAt: now,
    },
  });
});

router.get('/workflow/documents/:id/download', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM ehr_documents WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ success: false, message: 'Document not found.' });
  const patient = getPatientObjectById(row.patient_id);
  const lab = diagnosticFacility(req.auth);
  const assignedReport = patient && lab && db.prepare(`SELECT 1 FROM lab_orders
    WHERE report_doc_id = ? AND patient_id = ? AND lower(trim(destination_lab)) = ?`).get(row.id, row.patient_id, lab);
  if (!canAccessPatientRecord(req.auth, patient) && !assignedReport) {
    return res.status(403).json({ success: false, message: 'Access denied to this EHR document.' });
  }

  const safeName = (row.file_name || `${row.id}.txt`).replace(/[^a-zA-Z0-9._-]/g, '_');

  if (row.data_url && row.data_url.includes('base64,')) {
    const [prefix, b64] = row.data_url.split('base64,');
    const detectedMime = (prefix.match(/data:([^;]+)/) || [])[1] || row.mime_type || 'application/octet-stream';
    const safeMime = /^(application\/pdf|text\/plain|image\/(?:jpeg|png|webp|gif))$/i.test(detectedMime)
      ? detectedMime
      : 'application/octet-stream';
    const buf = Buffer.from(b64, 'base64');
    res.setHeader('Content-Type', safeMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    return res.send(buf);
  }

  const content = [
    '====================================================================',
    'AAROGYA DRISHTI — OFFICIAL VERIFIED CLINICAL RECORD',
    '====================================================================',
    `Document ID : ${row.id}`,
    `Patient     : ${row.patient_name} (${row.patient_id})`,
    `Title       : ${row.title}`,
    `Category    : ${row.doc_type}`,
    `Facility    : ${row.facility}`,
    `Clinician   : ${row.doctor || row.uploaded_by}`,
    `Recorded At : ${row.created_at}`,
    '--------------------------------------------------------------------',
    'Clinical Notes / Findings:',
    row.notes || 'Verified longitudinal health dossier archived in Aarogya Drishti SQLite Vault.',
    '====================================================================',
  ].join('\n');

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName.endsWith('.txt') ? safeName : `${safeName}.txt`}"`);
  return res.send(content);
});

router.get('/workflow/questionnaires', requireAuth, (req, res) => {
  const patientId = req.query.patientId ? String(req.query.patientId) : '';
  const rows = db.prepare(`SELECT * FROM clinical_questionnaires
    WHERE patient_id IN (SELECT value FROM json_each(?)) ORDER BY created_at DESC LIMIT ?`)
    .all(accessiblePatientIds(req.auth, patientId), patientId ? -1 : 50);

  return res.json({
    success: true,
    questionnaires: rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      responses: safeJsonParse(r.responses_json, {}),
      triageLevel: r.triage_level,
      submittedBy: r.submitted_by,
      createdAt: r.created_at,
    })),
  });
});

router.post('/workflow/questionnaires', requireAuth, (req, res) => {
  const { responses = {}, triageLevel = 'Moderate' } = req.body || {};
  const pt = linkedPatient(req, res);
  if (!pt) return;
  if (!responses || typeof responses !== 'object' || Array.isArray(responses) || typeof triageLevel !== 'string') {
    return res.status(400).json({ success: false, message: 'Provide questionnaire responses and a triage level.' });
  }
  const { id: patientId, name: patientName } = pt;
  const id = genShortId('QUE-2026');
  const docId = genShortId('DOC-QUE');
  const now = new Date().toISOString();
  const submittedBy = actorName(req.auth);

  clinicalWrite(() => {
    db.prepare(`
      INSERT INTO clinical_questionnaires (id, patient_id, responses_json, triage_level, submitted_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, patientId, JSON.stringify(responses), triageLevel, submittedBy, now);

    db.prepare(`
      INSERT INTO ehr_documents (id, patient_id, patient_name, doc_type, title, facility, doctor, file_name, mime_type, data_url, notes, uploaded_by, created_at)
      VALUES (?, ?, ?, 'Intake Questionnaire', ?, 'Aarogya Drishti Portal', ?, ?, 'text/plain', '', ?, ?, ?)
    `).run(
      docId,
      patientId,
      patientName,
      `Clinical Intake & Risk Triage (${triageLevel})`,
      submittedBy,
      `intake_triage_${id}.txt`,
      JSON.stringify(responses, null, 2),
      submittedBy,
      now
    );

    pt.timeline = pt.timeline || [];
    pt.timeline.unshift({
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      actor: submittedBy,
      action: `Clinical Triage Questionnaire Completed (${triageLevel})`,
      details: `Chief complaint: ${responses.chiefComplaint || 'Oral mucosal check'} • Triage saved to EHR.`,
    });
    savePatientObject(pt);
  });

  return res.status(201).json({ success: true, id, documentId: docId, triageLevel, createdAt: now });
});

/* ==========================================================================
   6. CLINICIAN SCHEDULES, APPOINTMENT BOOKINGS & SPECIALIST ON-CALL STATE
   ========================================================================== */

router.get('/workflow/schedules', requireAuth, (req, res) => {
  const visible = getAllPatientObjects().filter(patient=>canAccessPatientRecord(req.auth,patient));
  const allowed = new Set(visible.map(patient=>patient.id));
  const modes = new Map();
  for (const patient of visible) for (const appointment of patient.appointments || []) {
    if (appointment.slotId) modes.set(appointment.slotId,appointment.consultType);
  }
  // Keep the reservation intact. Only a saved visit by the booked clinician
  // against this exact patient and task establishes consultation completion.
  const slots = db.prepare(`SELECT s.*, e.recorded_at AS completed_at
    FROM clinician_schedules s
    LEFT JOIN appointment_followups a ON a.slot_id=s.id AND a.patient_id=s.patient_id
    LEFT JOIN encounters e ON e.source_task_id=a.followup_id
      AND e.patient_id=s.patient_id AND e.author_id=s.clinician_id
    ORDER BY s.slot_date, s.slot_time`).all()
    .filter((slot) => (slot.status === 'available' && !slot.patient_id && !slot.patient_name) || allowed.has(slot.patient_id));
  const onCallState = getTelemetryState('specialist_on_call', { active: true, updatedAt: new Date().toISOString() });
  return res.json({
    success: true,
    onCall: Boolean(onCallState?.active),
    slots: slots.map((s) => ({
      id: s.id,
      clinicianId: s.clinician_id,
      consultType: modes.get(s.id) || null,
      clinicianName: s.clinician_name,
      specialty: s.specialty,
      facility: s.facility,
      slotDate: s.slot_date,
      slotTime: s.slot_time,
      status: s.status === 'booked' && s.completed_at ? 'completed' : s.status,
      patientId: s.patient_id,
      patientName: s.patient_name,
      updatedAt: s.completed_at || s.updated_at,
    })),
  });
});

router.post('/workflow/schedules', requireRole(...CLINICIAN_ROLES), (req, res) => {
  const { slotDate, slotTime, facility, specialty } = req.body || {};
  if (!slotDate || !slotTime) {
    return res.status(400).json({ success: false, message: 'Date and slot time are required.' });
  }
  const id = genShortId('SLOT');
  const now = new Date().toISOString();
  const clinicianName = actorName(req.auth);
  const fac = facility || req.auth.user?.facility || 'Area Hospital Paderu';
  const spec = specialty || req.auth.user?.specialty || 'Oral Oncology & Primary Screening';

  db.prepare(`
    INSERT INTO clinician_schedules (id, clinician_id, clinician_name, specialty, facility, slot_date, slot_time, status, patient_id, patient_name, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'available', '', '', ?)
  `).run(id, req.auth.user?.id || 'EMP-CLIN-1', clinicianName, spec, fac, slotDate, slotTime, now);

  return res.status(201).json({
    success: true,
    slot: { id, clinicianName, specialty: spec, facility: fac, slotDate, slotTime, status: 'available', patientId: '', patientName: '', updatedAt: now },
  });
});

router.patch('/workflow/schedules/on-call', requireRole(...CLINICIAN_ROLES), (req, res) => {
  const active = Boolean(req.body?.active);
  const state = { active, updatedBy: actorName(req.auth), updatedAt: new Date().toISOString() };
  saveTelemetryState('specialist_on_call', state);
  return res.json({ success: true, onCall: active, state });
});

router.post('/workflow/schedules/book', requireAuth, bookSchedule);
router.post('/patients/:id/appointments', requireAuth, bookSchedule);

function bookSchedule(req, res) {
  const fromChart = Boolean(req.params.id);
  const {
    slotId,
    followupId = '',
    patientId: reqPatientId = '',
    patientName,
    clinicianName,
    facility,
    slotDate,
    slotTime,
    consultType = 'teleconsult',
    reason = '',
  } = req.body || {};
  if (!slotId && (!String(slotDate || '').trim() || !String(slotTime || '').trim())) {
    return res.status(400).json({ success: false, message: 'Enter an appointment date and time.' });
  }
  const staff = isStaffAuth(req.auth);
  const matchedIds = getCitizenMatchedIds(req.auth);
  if (!staff && reqPatientId && !matchedIds.has(reqPatientId)) {
    return res.status(403).json({ success: false, message: 'Citizens can only book appointments for themselves.' });
  }
  if (fromChart && reqPatientId && reqPatientId !== req.params.id) {
    return res.status(400).json({success:false,message:'Appointment patient does not match the chart.'});
  }
  const patientId = req.params.id || reqPatientId || (!staff && req.auth.user?.matchedPatientId);
  if (!patientId) return res.status(400).json({success:false,message:'Select a registered patient before booking.'});
  if (typeof followupId !== 'string' || (followupId && (!patientId || !followupId.trim()))) {
    return res.status(400).json({ success: false, message: 'Choose a valid patient and follow-up.' });
  }
  if (followupId && !staff) {
    return res.status(403).json({ success: false, message: 'Only staff can link a follow-up.' });
  }
  const patient = patientId ? getPatientObjectById(patientId) : null;
  if (patient && !enforcePatientRecordAccess(req, res, patient)) return;
  if (patientId && !patient) {
    return res.status(404).json({ success: false, message: 'Patient record not found.' });
  }
  const clinicianId = staff ? req.auth.user.id : req.body.clinicianId;
  const clinician = !slotId && typeof clinicianId === 'string' && db.prepare(
    "SELECT id,name,facility,mandal,designation FROM employees WHERE id=? AND status='Active'"
  ).get(clinicianId);
  if (!slotId && (!clinician || (!staff && !['phc_officer','specialist'].includes(clinician.designation)) ||
      !canAccessPatientRecord({userType:'employee',user:clinician},patient))) {
    return res.status(400).json({success:false,message:'Choose a clinician linked to this patient.'});
  }
  const now = new Date().toISOString();
  const tokenNumber = `OPD-${crypto.randomInt(1000, 10000)}`;
  let appointment = null;

  db.exec('BEGIN IMMEDIATE');
  try {
    let bookedSlot = null;
    if (slotId) {
      bookedSlot = db.prepare('SELECT * FROM clinician_schedules WHERE id = ?').get(slotId);
      if (!bookedSlot || bookedSlot.status !== 'available' || bookedSlot.patient_id || bookedSlot.patient_name) {
        db.exec('ROLLBACK');
        return res.status(409).json({ success: false, message: 'Selected slot is already booked or unavailable.' });
      }
      const provider = db.prepare("SELECT designation,facility,mandal FROM employees WHERE id=? AND status='Active'").get(bookedSlot.clinician_id);
      if (!provider || !canAccessPatientRecord({userType:'employee',user:provider},patient)) {
        db.exec('ROLLBACK');
        return res.status(403).json({success:false,message:'The clinician cannot access this patient record.'});
      }
    }

    const bookedDate = normalizeSlotDate(bookedSlot?.slot_date || slotDate);
    const bookedTime = bookedSlot?.slot_time || String(slotTime).trim();
    const bookedClinicianName = bookedSlot?.clinician_name || clinician.name;
    const bookedClinicianId = bookedSlot?.clinician_id || clinician.id;
    const sameDaySlots = db.prepare(`
      SELECT id, clinician_id, clinician_name, slot_time
      FROM clinician_schedules
      WHERE status = 'booked' AND slot_date = ? AND id != ?
    `).all(bookedDate, slotId || '');
    const hasConflict = sameDaySlots.some((existing) => {
      const sameClinician = existing.clinician_id === bookedClinicianId ||
        String(existing.clinician_name || '').trim().toLowerCase() === bookedClinicianName.toLowerCase();
      return sameClinician && normalizeSlotTime(existing.slot_time) === normalizeSlotTime(bookedTime);
    });
    if (hasConflict) {
      db.exec('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: 'This clinician already has an appointment at that date and time. Choose a different time.',
      });
    }

    const bookedPatientName = patient?.name || patientName || actorName(req.auth);
    const bookedSlotId = slotId || genShortId('SLOT');
    const bookedFacility = bookedSlot?.facility || clinician.facility || facility || '';
    if (bookedSlot) {
      const updated = db.prepare(`
        UPDATE clinician_schedules
        SET status = 'booked', patient_id = ?, patient_name = ?, slot_date = ?, updated_at = ?
        WHERE id = ? AND status = 'available'
      `).run(patientId, bookedPatientName, bookedDate, now, slotId);
      if (updated.changes === 0) {
        db.exec('ROLLBACK');
        return res.status(409).json({ success: false, message: 'Selected slot is already booked or unavailable.' });
      }
    } else {
      db.prepare(`
        INSERT INTO clinician_schedules (id, clinician_id, clinician_name, specialty, facility, slot_date, slot_time, status, patient_id, patient_name, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'booked', ?, ?, ?)
      `).run(
        bookedSlotId,
        bookedClinicianId,
        bookedClinicianName,
        String(consultType),
        bookedFacility,
        bookedDate,
        bookedTime,
        patientId,
        bookedPatientName,
        now
      );
    }

    appointment = {
      id: `APPT-${crypto.randomUUID()}`,
      slotId: bookedSlotId,
      ...(followupId ? { followupId } : {}),
      tokenNumber,
      doctor: bookedClinicianName,
      slotDate: bookedDate,
      slotTime: bookedTime,
      facility: bookedFacility,
      consultType,
      reason,
      bookedBy: actorName(req.auth),
      status: 'Confirmed & Scheduled',
      createdAt: now,
    };

    if (followupId && !linkAppointment(db, patientId, appointment)) {
      db.exec('ROLLBACK');
      return res.status(409).json({ success: false, message: 'Choose an unbooked pending follow-up for this patient.' });
    }
    if (patient) {
      patient.appointments = patient.appointments || [];
      patient.appointments.unshift(appointment);
      patient.timeline = patient.timeline || [];
      patient.timeline.unshift({
        date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        actor: actorName(req.auth),
        action: `${consultType === 'teleconsult' ? 'Teleconsultation Slot Booked' : 'Physical Visit Scheduled'} (${tokenNumber})`,
        details: `${bookedClinicianName} • ${bookedDate} at ${bookedTime} • ${bookedFacility}`,
      });
      savePatientObject(patient);
    }
    writeAuditEvent({
      actor: actorName(req.auth), role: actorRole(req.auth), event: 'Booked appointment ' + appointment.id,
      resource: bookedSlotId, ip:getClientIp(req), status:'SCHEDULED', statusClass:'follow-up',
    });
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  }

  return res.status(fromChart ? 200 : 201).json({
    success: true,
    tokenNumber,
    bookedAt: now,
    appointment,
    patient: patientId ? getPatientObjectById(patientId) : null,
  });
}

/* ==========================================================================
   7. ANM FIELD REGISTERS & INVENTORY
   ========================================================================== */

router.get('/workflow/anm/summary', requireRole(...STAFF_ROLES), (req, res) => {
  const patients = getAllPatientObjects();
  const families = db.prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(members_count), 0) AS total_members, COALESCE(SUM(abha_linked_count), 0) AS abha_count FROM anm_families').get();
  const pendingFollowups = db.prepare("SELECT COUNT(*) AS cnt FROM followups WHERE status = 'pending'").get().cnt;
  const completedFollowups = db.prepare("SELECT COUNT(*) AS cnt FROM followups WHERE status = 'completed'").get().cnt;
  const ncdPatientIds = new Set(patients.filter((p) => p.id && canAccessPatientRecord(req.auth, p)).map((p) => p.id));
  const ncdCount = db.prepare('SELECT patient_id FROM anm_ncd_screenings').all()
    .filter((r) => ncdPatientIds.has(r.patient_id)).length;
  const highRiskAnc = db.prepare("SELECT COUNT(*) AS cnt FROM anm_maternal_child WHERE status != 'completed'").get().cnt;

  return res.json({
    success: true,
    summary: {
      totalPatients: patients.length,
      familiesCount: families.cnt,
      citizensRegistered: Math.max(patients.length, families.total_members || patients.length),
      abhaLinkedCount: families.abha_count || patients.filter((p) => p.abhaId).length,
      pendingFollowups,
      resolvedCases: completedFollowups + patients.filter((p) => p.status === 'biopsy_endorsed' || p.status === 'closed').length,
      ncdScreenedCount: ncdCount,
      maternalChildActive: highRiskAnc,
    },
  });
});

router.get('/workflow/anm/families', requireRole(...STAFF_ROLES), (req, res) => {
  const rows = db.prepare('SELECT * FROM anm_families ORDER BY updated_at DESC').all();
  return res.json({
    success: true,
    families: rows.map((r) => ({
      id: r.id,
      houseNo: r.house_no,
      headName: r.head_name,
      village: r.village,
      mandal: r.mandal,
      phone: r.phone,
      membersCount: r.members_count,
      abhaLinkedCount: r.abha_linked_count,
      vulnerability: r.vulnerability,
      members: safeJsonParse(r.members_json, []),
      updatedAt: r.updated_at,
    })),
  });
});

router.post('/workflow/anm/families', requireRole(...STAFF_ROLES), (req, res) => {
  const { houseNo = 'H-New', headName, village = 'G. Madugula', mandal = 'G. Madugula', phone, membersCount = 1, vulnerability = 'None', members = [] } = req.body || {};
  if (!headName || !phone) return res.status(400).json({ success: false, message: 'Head of household name and mobile number are required.' });

  const id = genShortId('FAM');
  const now = new Date().toISOString();
  const abhaNum = `91-${crypto.randomInt(1000, 9999)}-${crypto.randomInt(1000, 9999)}-${crypto.randomInt(1000, 9999)}`;

  db.prepare(`
    INSERT INTO anm_families (id, house_no, head_name, village, mandal, phone, members_count, abha_linked_count, vulnerability, members_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, houseNo, headName, village, mandal, phone, Number(membersCount) || 1, 1, vulnerability, JSON.stringify(Array.isArray(members) && members.length ? members : [`${headName} (Head)`]), now);

  return res.status(201).json({
    success: true,
    abhaGenerated: abhaNum,
    family: { id, houseNo, headName, village, mandal, phone, membersCount: Number(membersCount) || 1, abhaLinkedCount: 1, vulnerability, members: Array.isArray(members) && members.length ? members : [`${headName} (Head)`], updatedAt: now },
  });
});

router.get('/workflow/anm/ncd-screenings', requireRole(...STAFF_ROLES), (req, res) => {
  const patients = getAllPatientObjects().filter((p) => p.id && canAccessPatientRecord(req.auth, p));
  if (req.query.directory === '1') {
    return res.json({ success: true, patients: patients.map(({ id, name, village, dob, ageSex }) =>
      ({ id, name, village, dob, ageSex })) });
  }
  const allowed = new Set(patients.map((p) => p.id));
  const rows = db.prepare('SELECT * FROM anm_ncd_screenings ORDER BY created_at DESC').all()
    .filter((r) => allowed.has(r.patient_id));
  return res.json({
    success: true,
    screenings: rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      citizenName: r.citizen_name,
      age: r.age,
      gender: r.gender,
      village: r.village,
      mandal: r.mandal,
      phone: r.phone,
      abhaId: r.abha_id,
      bpSystolic: r.bp_systolic,
      bpDiastolic: r.bp_diastolic,
      bloodSugar: r.blood_sugar,
      oralLesionFlag: Boolean(r.oral_lesion_flag),
      riskLevel: r.risk_level,
      notes: r.notes,
      screenedBy: r.screened_by,
      createdAt: r.created_at,
    })),
  });
});

router.post('/workflow/anm/ncd-screenings', requireRole(...STAFF_ROLES), (req, res) => {
  const {
    patientId, bpSystolic: sys, bpDiastolic: dia, bloodSugar: rbs, oralLesionFlag,
    notes = '',
  } = req.body || {};

  if (typeof patientId !== 'string' || !patientId.trim()) {
    return res.status(400).json({ success: false, message: 'Select a registered patient.' });
  }
  const patient = getPatientObjectById(patientId);
  if (!enforcePatientRecordAccess(req, res, patient)) return;
  if (![sys, dia, rbs].every((value) => Number.isSafeInteger(value) && value > 0) ||
      typeof oralLesionFlag !== 'boolean' || typeof notes !== 'string') {
    return res.status(400).json({ success: false, message: 'Enter measured blood pressure, blood sugar and oral exam findings.' });
  }
  const citizenName = patient.name;
  const age = Number.parseInt(patient.age ?? patient.ageSex, 10);
  if (!citizenName || !Number.isSafeInteger(age) || age < 0) {
    return res.status(400).json({ success: false, message: 'Verify the registered patient name and age.' });
  }
  const gender = patient.gender || patient.sex || patient.ageSex?.split('/')[1]?.trim() || '';
  const village = patient.village || patient.habitation || '';
  const mandal = patient.mandal || '';
  const phone = patient.contact || patient.phone || '';
  const abhaId = patient.abhaId || '';
  const isHigh = Boolean(oralLesionFlag) || sys >= 140 || dia >= 90 || rbs >= 180;
  const riskLevel = isHigh ? 'High Risk' : sys >= 130 || rbs >= 140 ? 'Moderate Risk' : 'Low Risk';
  const id = genShortId('NCD-2026');
  const now = new Date().toISOString();
  const screenedBy = actorName(req.auth);

  db.prepare(`
    INSERT INTO anm_ncd_screenings (id, patient_id, citizen_name, age, gender, village, mandal, phone, abha_id, bp_systolic, bp_diastolic, blood_sugar, oral_lesion_flag, risk_level, notes, screened_by, created_at, screened_employee_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, patient.id, citizenName, age, gender, village, mandal, phone, abhaId, sys, dia, rbs, oralLesionFlag ? 1 : 0, riskLevel, notes, screenedBy, now, req.auth.user.id);

  if (oralLesionFlag) {
    pushNotification({
      recipientRole: 'phc_officer',
      title: `Oral Lesion Flagged in Village Screening`,
      message: 'Check the NCD screening register for flagged records in your assigned area.',
      category: 'screening',
      severity: 'high',
    });
  }

  return res.status(201).json({
    success: true,
    screening: {
      id,
      patientId: patient.id,
      citizenName,
      age,
      gender,
      village,
      mandal,
      phone,
      abhaId,
      bpSystolic: sys,
      bpDiastolic: dia,
      bloodSugar: rbs,
      oralLesionFlag: Boolean(oralLesionFlag),
      riskLevel,
      notes,
      screenedBy,
      createdAt: now,
    },
  });
});

router.get('/workflow/anm/maternal-child', requireRole(...STAFF_ROLES), (req, res) => {
  const rows = db.prepare('SELECT * FROM anm_maternal_child ORDER BY updated_at DESC').all();
  return res.json({
    success: true,
    records: rows.map((r) => ({
      id: r.id,
      recordType: r.record_type,
      patientName: r.patient_name,
      ageOrDob: r.age_or_dob,
      village: r.village,
      mandal: r.mandal,
      trimesterOrVaccine: r.trimester_or_vaccine,
      dueDate: r.due_date,
      riskFlag: r.risk_flag,
      status: r.status,
      visitsCompleted: r.visits_completed,
      notes: r.notes,
      updatedAt: r.updated_at,
    })),
  });
});

router.patch('/workflow/anm/maternal-child/:id', requireRole(...STAFF_ROLES), (req, res) => {
  const row = db.prepare('SELECT * FROM anm_maternal_child WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ success: false, message: 'Record not found.' });

  const { action = 'complete', notes } = req.body || {};
  const now = new Date().toISOString();
  const nextVisits = (row.visits_completed || 0) + 1;
  const nextStatus = action === 'visit' ? (row.status === 'completed' ? 'completed' : 'active') : 'completed';

  db.prepare('UPDATE anm_maternal_child SET status = ?, visits_completed = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?').run(
    nextStatus,
    nextVisits,
    notes || `${actorName(req.auth)} logged encounter on ${now.slice(0, 10)}`,
    now,
    row.id
  );

  return res.json({ success: true, id: row.id, status: nextStatus, visitsCompleted: nextVisits, updatedAt: now });
});

router.get('/workflow/inventory/stock', requireRole(...STAFF_ROLES), (req, res) => {
  const stock = db.prepare('SELECT * FROM medicine_stock ORDER BY category, item_name').all();
  const indents = db.prepare('SELECT * FROM stock_indents ORDER BY created_at DESC LIMIT 20').all();
  return res.json({
    success: true,
    stock: stock.map((s) => ({
      id: s.id,
      facility: s.facility,
      itemCode: s.item_code,
      itemName: s.item_name,
      category: s.category,
      quantity: s.quantity,
      unit: s.unit,
      minThreshold: s.min_threshold,
      expiryDate: s.expiry_date,
      updatedAt: s.updated_at,
    })),
    indents: indents.map((i) => ({
      id: i.id,
      facility: i.facility,
      items: safeJsonParse(i.items_json, []),
      status: i.status,
      requestedBy: i.requested_by,
      createdAt: i.created_at,
    })),
  });
});

router.post('/workflow/inventory/indents', requireRole(...STAFF_ROLES), (req, res) => {
  const { facility = 'G. Madugula Sub-Centre', items = [] } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, message: 'At least one low-stock item is required for indent.' });
  }
  const normalizedItems = items.map((it) => ({
    ...it,
    qty: Math.max(1, Math.min(10000, parseInt(it?.qty, 10) || 20)),
  }));

  const id = genShortId('IND-PHC');
  const now = new Date().toISOString();
  const requestedBy = actorName(req.auth);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT INTO stock_indents (id, facility, items_json, status, requested_by, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      facility,
      JSON.stringify(normalizedItems),
      'Approved & Dispatched by PHC Central Store',
      requestedBy,
      now
    );

    const upd = db.prepare('UPDATE medicine_stock SET quantity = quantity + ?, updated_at = ? WHERE id = ?');
    normalizedItems.forEach((it) => {
      if (it.id) upd.run(it.qty, now, it.id);
    });
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  }

  writeAuditEvent({
    actor: requestedBy,
    role: actorRole(req.auth),
    event: `Submitted & Replenished PHC Stock Indent (${id})`,
    resource: `${facility} (${normalizedItems.length} items)`,
    ip: getClientIp(req),
    status: 'RESTOCKED',
    statusClass: 'normal',
  });

  return res.status(201).json({ success: true, id, createdAt: now });
});

/* ==========================================================================
   8. DISTRICT ADMIN MANDAL SUPPLIES, KIT TRANSFERS & DBT DISBURSEMENT
   ========================================================================== */

router.get('/workflow/district/overview', requireRole(...STAFF_ROLES), (req, res) => {
  const mandals = db.prepare('SELECT * FROM mandal_supply ORDER BY mandal').all();
  const transfers = db.prepare('SELECT * FROM kit_transfers ORDER BY created_at DESC LIMIT 30').all();
  const payouts = db.prepare('SELECT * FROM dbt_payouts ORDER BY status DESC, mandal').all();
  const patients = getAllPatientObjects();

  return res.json({
    success: true,
    mandals: mandals.map((m) => {
      const mPatients = patients.filter((p) => (p.mandal || '').toLowerCase() === m.mandal.toLowerCase());
      const mSuspicious = mPatients.filter((p) => p.aiAssessment?.finding === 'suspicious_finding' || p.status === 'referred_to_specialist' || p.status === 'biopsy_endorsed').length;
      return {
        mandal: m.mandal,
        facility: m.facility,
        targetPopulation: m.target_population,
        screenedCount: mPatients.length,
        redFlagsCount: mSuspicious,
        cytologyKits: m.cytology_kits,
        biopsyKits: m.biopsy_kits,
        vanStatus: m.van_status,
        updatedAt: m.updated_at,
      };
    }),
    transfers: transfers.map((t) => ({
      id: t.id,
      fromMandal: t.from_mandal,
      toMandal: t.to_mandal,
      kitType: t.kit_type,
      qty: t.qty,
      dispatchedBy: t.dispatched_by,
      createdAt: t.created_at,
    })),
    payouts: payouts.map((p) => ({
      id: p.id,
      workerId: p.worker_id,
      workerName: p.worker_name,
      role: p.role,
      mandal: p.mandal,
      casesVerified: p.cases_verified,
      amountInr: p.amount_inr,
      pfmsRef: p.pfms_ref,
      status: p.status,
      disbursedBy: p.disbursed_by,
      disbursedAt: p.disbursed_at,
    })),
  });
});

router.post('/workflow/district/kit-transfers', requireRole('district_admin', 'system_admin'), (req, res) => {
  const { fromMandal, toMandal, kitType = 'cytology', qty = 10 } = req.body || {};
  const parsedQty = parseInt(qty, 10);
  if (!Number.isFinite(parsedQty) || parsedQty < 1 || parsedQty > 50000) {
    return res.status(400).json({ success: false, message: 'Transfer quantity must be a positive integer.' });
  }
  const amount = parsedQty;
  if (!fromMandal || !toMandal || fromMandal === toMandal) {
    return res.status(400).json({ success: false, message: 'Distinct source and destination mandals are required.' });
  }

  const col = kitType === 'biopsy' ? 'biopsy_kits' : 'cytology_kits';
  const now = new Date().toISOString();
  const id = genShortId('KIT-TX');
  const dispatchedBy = actorName(req.auth);

  db.exec('BEGIN IMMEDIATE');
  try {
    const sourceRow = db.prepare('SELECT * FROM mandal_supply WHERE mandal = ?').get(fromMandal);
    const destRow = db.prepare('SELECT * FROM mandal_supply WHERE mandal = ?').get(toMandal);
    if (!sourceRow || !destRow) {
      db.exec('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Mandal supply record not found.' });
    }
    const deduct = db.prepare(`UPDATE mandal_supply SET ${col} = ${col} - ?, updated_at = ? WHERE mandal = ? AND ${col} >= ?`).run(
      amount,
      now,
      fromMandal,
      amount
    );
    if (deduct.changes === 0) {
      db.exec('ROLLBACK');
      return res.status(400).json({ success: false, message: `Insufficient ${kitType} kits in ${fromMandal} (available: ${sourceRow[col]}).` });
    }
    db.prepare(`UPDATE mandal_supply SET ${col} = ${col} + ?, updated_at = ? WHERE mandal = ?`).run(amount, now, toMandal);
    db.prepare('INSERT INTO kit_transfers (id, from_mandal, to_mandal, kit_type, qty, dispatched_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id,
      fromMandal,
      toMandal,
      kitType,
      amount,
      dispatchedBy,
      now
    );
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  }

  writeAuditEvent({
    actor: dispatchedBy,
    role: actorRole(req.auth),
    event: `Transferred ${amount} ${kitType} kits`,
    resource: `${fromMandal} -> ${toMandal} (${id})`,
    ip: getClientIp(req),
    status: 'DISPATCHED',
    statusClass: 'normal',
  });

  return res.status(201).json({ success: true, transferId: id, fromMandal, toMandal, kitType, qty: amount, createdAt: now });
});

router.post('/workflow/district/dbt-disburse', requireRole('district_admin', 'system_admin'), (req, res) => {
  const { payoutId } = req.body || {};
  const row = db.prepare('SELECT * FROM dbt_payouts WHERE id = ?').get(payoutId);
  if (!row) return res.status(404).json({ success: false, message: 'Payout batch not found.' });
  if (row.status === 'disbursed') {
    return res.json({ success: true, pfmsRef: row.pfms_ref, disbursedAt: row.disbursed_at });
  }

  const pfmsRef = `PFMS-ASR-2026-${crypto.randomInt(10000, 99999)}`;
  const now = new Date().toISOString();
  const disbursedBy = actorName(req.auth);

  db.prepare("UPDATE dbt_payouts SET status = 'disbursed', pfms_ref = ?, disbursed_by = ?, disbursed_at = ? WHERE id = ?").run(
    pfmsRef,
    disbursedBy,
    now,
    row.id
  );

  writeAuditEvent({
    actor: disbursedBy,
    role: actorRole(req.auth),
    event: `Disbursed DBT Incentive ₹${row.amount_inr} (${pfmsRef})`,
    resource: `${row.worker_name} • ${row.mandal}`,
    ip: getClientIp(req),
    status: 'PFMS PAID',
    statusClass: 'normal',
  });

  return res.json({ success: true, id: row.id, pfmsRef, status: 'disbursed', disbursedAt: now });
});

/* ==========================================================================
   9. USER PORTAL SETTINGS PERSISTENCE
   ========================================================================== */

router.get('/workflow/settings', requireAuth, (req, res) => {
  const uid = String(req.auth.user?.id || 'default');
  const saved = getTelemetryState(`user_settings_${uid}`, {
    facilityName: req.auth.user?.facility || 'Aarogya Drishti Health Centre',
    contactPhone: req.auth.user?.phone || '+91 98480 12345',
    emailNotifications: true,
    smsAlerts: true,
    autoSyncIntervalSec: 30,
  });
  return res.json({ success: true, settings: saved });
});

router.put('/workflow/settings', requireAuth, (req, res) => {
  const uid = String(req.auth.user?.id || 'default');
  const nextSettings = {
    ...(req.body || {}),
    updatedBy: actorName(req.auth),
    updatedAt: new Date().toISOString(),
  };
  saveTelemetryState(`user_settings_${uid}`, nextSettings);
  return res.json({ success: true, settings: nextSettings });
});

/* ==========================================================================
   10. PHC & DOCTOR CHAT COMMUNICATION
   ========================================================================== */

router.use(callChat);

const CHAT_ROLES = ['phc_officer', 'specialist', ...DIAGNOSTIC_ROLES];

function chatPatientAllowed(auth, patient) {
  if (!patient) return false;
  if (canAccessPatientRecord(auth, patient)) return true;
  const facility = diagnosticFacility(auth);
  return Boolean(facility && db.prepare(
    'SELECT 1 FROM lab_orders WHERE patient_id = ? AND lower(trim(destination_lab)) = ? LIMIT 1'
  ).get(patient.id, facility));
}

function chatView(row, patientName) {
  return {
    id: row.id, channel: row.channel, patientId: row.patient_id, patientName,
    senderId: row.sender_id, senderName: row.sender_name, senderRole: row.sender_role,
    recipientId: row.recipient_id, recipientRole: row.recipient_role, recipientName: row.recipient_name,
    message: row.message, createdAt: row.created_at,
  };
}

router.get('/workflow/chat', requireRole(...CHAT_ROLES), (req, res) => {
  const channel = String(req.query.channel || '').trim();
  const patientId = String(req.query.patientId || '').trim();
  const viewerId = req.auth.user.id;
  // Legacy role-wide rows have no authenticated recipient and cannot be safely delivered.
  const rows = db.prepare(`SELECT * FROM clinical_chat_messages
    WHERE recipient_id <> '' AND (sender_id = ? OR recipient_id = ?)
    AND (? = '' OR channel = ?) AND (? = '' OR patient_id = ?)
    ORDER BY created_at ASC, rowid ASC`).all(viewerId, viewerId, channel, channel, patientId, patientId);
  const names = new Map();
  const messages = [];
  for (const row of rows) {
    if (row.patient_id && !names.has(row.patient_id)) {
      const patient = getPatientObjectById(row.patient_id);
      names.set(row.patient_id, chatPatientAllowed(req.auth, patient) ? patient.name : null);
    }
    if (row.patient_id && names.get(row.patient_id) === null) continue;
    messages.push(chatView(row, names.get(row.patient_id) || ''));
  }
  res.set('Cache-Control', 'private, no-store');
  return res.json({ success: true, messages });
});

router.post('/workflow/chat', requireRole(...CHAT_ROLES), (req, res) => {
  const { message, patientId = '', recipientId, requestId = crypto.randomUUID() } = req.body || {};
  if (typeof message !== 'string' || !message.trim() || message.trim().length > 2000 ||
      typeof patientId !== 'string' || typeof recipientId !== 'string' || !recipientId.trim() ||
      typeof requestId !== 'string' || !/^[a-zA-Z0-9-]{16,64}$/.test(requestId)) {
    return res.status(400).json({ success: false, message: 'Select one clinician and enter a message of up to 2,000 characters.' });
  }
  const senderId = req.auth.user.id;
  const recipient = db.prepare("SELECT id, name, designation, mandal, facility FROM employees WHERE id = ? AND status = 'Active'").get(recipientId);
  if (!recipient || recipient.id === senderId || !CHAT_ROLES.includes(recipient.designation)) {
    return res.status(404).json({ success: false, message: 'The selected recipient is unavailable.' });
  }
  const patient = patientId && getPatientObjectById(patientId);
  if (patientId && (!chatPatientAllowed(req.auth, patient) ||
      !chatPatientAllowed({ userType: 'employee', user: recipient }, patient))) {
    return res.status(403).json({ success: false, message: 'Both participants need access to the selected patient.' });
  }
  const patientName = patient?.name || '';
  const senderRole = callerDesignation(req.auth);
  const channel = [senderRole, recipient.designation].some(role => DIAGNOSTIC_ROLES.includes(role))
    ? 'diagnostic_chat' : 'phc_doctor';
  const id = 'CHAT-' + senderId + '-' + requestId;
  const existing = db.prepare('SELECT * FROM clinical_chat_messages WHERE id = ?').get(id);
  if (existing) {
    if (existing.sender_id !== senderId || existing.recipient_id !== recipient.id ||
        existing.patient_id !== patientId || existing.message !== message.trim()) {
      return res.status(409).json({ success: false, message: 'Message request already used. Refresh chat.' });
    }
    return res.json({ success: true, chatMessage: chatView(existing, patientName) });
  }
  const senderName = actorName(req.auth);
  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`INSERT INTO clinical_chat_messages
      (id, channel, patient_id, patient_name, sender_id, sender_name, sender_role, recipient_id, recipient_role, recipient_name, message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, channel, patientId, patientName, senderId, senderName,
        senderRole, recipient.id, recipient.designation, recipient.name, message.trim(), now);
    pushNotification({
      recipientRole: recipient.designation, recipientUserId: recipient.id,
      title: 'New clinical message', message: 'Open clinical chat to view this message.',
      category: 'chat', severity: 'info', linkTarget: 'clinical_chat',
    });
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  const saved = db.prepare('SELECT * FROM clinical_chat_messages WHERE id = ?').get(id);
  return res.status(201).json({ success: true, chatMessage: chatView(saved, patientName) });
});

export default router;
