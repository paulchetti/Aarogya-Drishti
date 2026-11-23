import crypto from 'node:crypto';
import express from 'express';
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
import { getClientIp, requireAuth, requireRole } from '../authMiddleware.js';

const router = express.Router();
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
  if (n.recipient_user_id && n.recipient_user_id === uid) return true;
  if (targetRole === 'citizen' && matchedPatientIds.size > 0 && n.link_target) {
    const parts = String(n.link_target).split(':');
    if (parts.some((part) => matchedPatientIds.has(part))) return true;
  }
  if (n.recipient_user_id) return false;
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
  const patientPhone = String(patientObj.contact || patientObj.phone || '').replace(/\D/g, '').slice(-10);
  const patientEmail = String(patientObj.email || '').trim().toLowerCase();
  const linkedCitizens = db.prepare('SELECT id, phone, email FROM citizens').all().filter((citizen) => {
    const citizenPhone = String(citizen.phone || '').replace(/\D/g, '').slice(-10);
    const citizenEmail = String(citizen.email || '').trim().toLowerCase();
    return (patientPhone.length === 10 && citizenPhone === patientPhone) ||
      (patientEmail && citizenEmail === patientEmail);
  });
  linkedCitizens.forEach((citizen) => {
    pushNotification({
      recipientRole: 'citizen',
      recipientUserId: citizen.id,
      ...notifPayload,
    });
  });
  if (linkedCitizens.length === 0 && patientObj.id) {
    pushNotification({
      recipientRole: 'citizen',
      recipientUserId: '',
      ...notifPayload,
    });
  }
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
    .prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 80')
    .all()
    .filter((n) => isNotificationForCaller(n, desig, uid, matchedIds));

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

router.get('/workflow/followups', requireAuth, (req, res) => {
  let rows = db.prepare('SELECT * FROM followups ORDER BY created_at DESC').all();
  if (!isStaffAuth(req.auth)) {
    const matchedIds = getCitizenMatchedIds(req.auth);
    rows = rows.filter((r) => matchedIds.has(r.patient_id));
  }
  return res.json({
    success: true,
    followups: rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      patientName: r.patient_name,
      village: r.village,
      mandal: r.mandal,
      category: r.category,
      priority: r.priority,
      dueDate: r.due_date,
      assignedTo: r.assigned_to,
      status: r.status,
      outcome: r.outcome,
      notes: r.notes,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

router.post('/workflow/followups', requireRole(...STAFF_ROLES), (req, res) => {
  const {
    patientId = '',
    patientName,
    village = 'G. Madugula',
    mandal = 'G. Madugula',
    category = 'Oral Follow-Up Visit',
    priority = 'High',
    dueDate = 'Tomorrow 10:30 AM',
    assignedTo = '',
    notes = '',
  } = req.body || {};

  if (!patientName) return res.status(400).json({ success: false, message: 'Patient name is required.' });

  const id = genShortId('FOL-2026');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO followups (id, patient_id, patient_name, village, mandal, category, priority, due_date, assigned_to, status, outcome, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', ?, ?, ?)
  `).run(id, patientId, patientName, village, mandal, category, priority, dueDate, assignedTo || actorName(req.auth), notes, now, now);

  writeAuditEvent({
    actor: actorName(req.auth),
    role: actorRole(req.auth),
    event: `Scheduled Follow-Up (${id})`,
    resource: `${patientName} (${village}) • ${dueDate}`,
    ip: getClientIp(req),
    status: 'SCHEDULED',
    statusClass: 'follow-up',
  });

  return res.status(201).json({
    success: true,
    followup: {
      id,
      patientId,
      patientName,
      village,
      mandal,
      category,
      priority,
      dueDate,
      assignedTo: assignedTo || actorName(req.auth),
      status: 'pending',
      outcome: '',
      notes,
      createdAt: now,
      updatedAt: now,
    },
  });
});

router.patch('/workflow/followups/:id', requireRole(...STAFF_ROLES), (req, res) => {
  const row = db.prepare('SELECT * FROM followups WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ success: false, message: 'Follow-up not found.' });

  const { status = 'completed', outcome = 'Follow-up home visit completed', notes } = req.body || {};
  const now = new Date().toISOString();
  db.prepare('UPDATE followups SET status = ?, outcome = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?').run(
    status,
    outcome,
    notes !== undefined ? notes : null,
    now,
    row.id
  );

  if (row.patient_id) {
    const pt = getPatientObjectById(row.patient_id);
    if (pt) {
      pt.navigation = pt.navigation || { assignedNavigator: row.assigned_to || 'ANM Worker', contactAttempts: [], remindersSent: 0 };
      pt.navigation.contactAttempts.unshift({
        date: now.replace('T', ' ').slice(0, 16),
        type: row.category || 'Follow-Up Visit',
        outcome: outcome || 'Completed',
        by: actorName(req.auth),
      });
      pt.timeline = pt.timeline || [];
      pt.timeline.unshift({
        date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        actor: actorName(req.auth),
        action: `Follow-up ${status === 'completed' ? 'Completed' : 'Updated'} (${row.id})`,
        details: outcome,
      });
      savePatientObject(pt);
    }
  }

  return res.json({ success: true, id: row.id, status, outcome, updatedAt: now });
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

router.get('/workflow/lab-orders', requireAuth, (req, res) => {
  let rows = db.prepare('SELECT * FROM lab_orders ORDER BY created_at DESC').all();
  if (isDiagnosticAuth(req.auth)) {
    const facility = String(req.auth.user?.facility || '').trim().toLowerCase();
    if (facility) {
      rows = rows.filter((row) => String(row.destination_lab || '').trim().toLowerCase() === facility);
    }
  } else if (!isStaffAuth(req.auth)) {
    const matchedIds = getCitizenMatchedIds(req.auth);
    rows = rows.filter((r) => matchedIds.has(r.patient_id));
  }
  return res.json({
    success: true,
    labOrders: rows.map(mapLabOrderRow),
  });
});

router.post('/workflow/lab-orders', requireRole(...CLINICIAN_ROLES), (req, res) => {
  const {
    patientId = '',
    patientName: rawPatientName = '',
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
  if ((!patientId && !String(rawPatientName || '').trim()) || !String(testType || '').trim() || !String(destinationLab || '').trim()) {
    return res.status(400).json({ success: false, message: 'Patient, type of test requested, and diagnostic centre are required.' });
  }
  if (String(testType).length > 180 || String(specimen).length > 180 || String(destinationLab).length > 180) {
    return res.status(400).json({ success: false, message: 'Test, specimen, and diagnostic centre details must be 180 characters or fewer.' });
  }
  const patient = patientId
    ? getPatientObjectById(patientId)
    : getAllPatientObjects().find((p) => String(p.name || '').toLowerCase() === String(rawPatientName).trim().toLowerCase()) || null;
  if (patientId && !patient) return res.status(404).json({ success: false, message: 'Patient record not found.' });

  const resolvedPatientId = patient?.id || patientId || '';
  const resolvedPatientName = patient?.name || String(rawPatientName).trim();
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

  db.prepare(`
    INSERT INTO lab_orders (
      id, patient_id, patient_name, test_type, specimen, destination_lab, urgency,
      status, result_summary, ordered_by, sample_required, sample_collected, phc_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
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
    now
  );

  let patientNotified = false;
  if (patient) {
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
      details: `${cleanTestType} → ${cleanDestinationLab}${sampleReqFlag ? ' (Sample collection required — patient notified)' : ''}`,
    });
    savePatientObject(patient);

    if (sampleReqFlag) {
      notifyPatientPortalsForLab(patient, {
        title: `Sample Collection Required: ${cleanTestType}`,
        message: `${orderedBy} requested ${cleanTestType}. Sample collection is required — please visit ${cleanDestinationLab}.`,
        category: 'diagnostic_visit',
        severity: 'high',
        linkTarget: `diagnostic_visit:${patient.id}:${id}`,
      });
      patientNotified = true;
    }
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
  if (labOrder.status === 'Report Ready') {
    return res.status(409).json({ success: false, message: 'A report has already been uploaded for this test order.' });
  }

  const facility = String(req.auth.user?.facility || '').trim().toLowerCase();
  if (String(labOrder.destination_lab || '').trim().toLowerCase() !== facility) {
    return res.status(403).json({ success: false, message: 'This test order is assigned to another diagnostic centre.' });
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

  const patient = getPatientObjectById(labOrder.patient_id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient record not found.' });

  const now = new Date().toISOString();
  const reportDocument = {
    id: genShortId('DOC-2026'),
    patientId: labOrder.patient_id,
    patientName: labOrder.patient_name,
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

  db.exec('BEGIN IMMEDIATE');
  try {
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
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  }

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

  const orderingClinician = db.prepare('SELECT id, designation FROM employees WHERE lower(name) = lower(?) LIMIT 1').get(labOrder.ordered_by);
  if (orderingClinician) {
    pushNotification({
      recipientRole: orderingClinician.designation,
      recipientUserId: orderingClinician.id,
      title: `Diagnostic report ready: ${patient.name}`,
      message: `${labOrder.test_type} report dated ${reportDate} is available in the patient record.`,
      category: 'lab_report',
      severity: 'info',
      linkTarget: `patient:${patient.id}`,
    });
  }

  writeAuditEvent({
    actor: actorName(req.auth),
    role: actorRole(req.auth),
    event: `Uploaded Diagnostic Report for ${patient.id}`,
    resource: `${labOrder.id} • ${labOrder.test_type}`,
    ip: getClientIp(req),
    status: 'REPORT READY',
    statusClass: 'normal',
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

  const {
    status,
    resultSummary,
    sampleCollected,
    sampleId,
    sampleCollectedAt,
    sampleCondition,
  } = req.body || {};

  const nextStatus = status || row.status;
  const nextResult = resultSummary !== undefined ? resultSummary : row.result_summary;
  const nextSampleCollected = sampleCollected !== undefined ? (sampleCollected ? 1 : 0) : row.sample_collected;
  const nextSampleId = sampleId !== undefined ? sampleId : row.sample_id;
  const nextSampleAt = sampleCollectedAt !== undefined ? sampleCollectedAt : row.sample_collected_at;
  const nextCondition = sampleCondition !== undefined ? sampleCondition : row.sample_condition;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE lab_orders
    SET status = ?, result_summary = ?, sample_collected = ?, sample_id = ?, sample_collected_at = ?, sample_condition = ?, updated_at = ?
    WHERE id = ?
  `).run(nextStatus, nextResult, nextSampleCollected, nextSampleId, nextSampleAt, nextCondition, now, row.id);

  if (row.patient_id) {
    const pt = getPatientObjectById(row.patient_id);
    if (pt) {
      const done = nextStatus === 'Report Ready' || nextStatus === 'Completed';
      pt.investigations = (pt.investigations || []).map((inv) =>
        inv.id === row.id
          ? {
              ...inv,
              status: done ? 'completed' : 'scheduled',
              statusLabel: nextResult ? `${nextStatus}: ${nextResult}` : nextStatus,
              reportPending: !done,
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
    }
  }

  if (nextStatus === 'Completed' || nextStatus === 'Report Ready') {
    pushNotification({
      recipientRole: 'phc_officer',
      title: `Lab Test ${nextStatus}: ${row.patient_name}`,
      message: `${row.test_type} status updated to ${nextStatus}.`,
      category: 'lab',
      severity: 'info',
      linkTarget: 'lab_orders',
    });
    pushNotification({
      recipientRole: 'specialist',
      title: `Lab Test ${nextStatus}: ${row.patient_name}`,
      message: `${row.test_type} status updated to ${nextStatus}.`,
      category: 'lab',
      severity: 'info',
      linkTarget: 'lab_orders',
    });
  }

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

router.get('/workflow/prescriptions', requireAuth, (req, res) => {
  const patientId = req.query.patientId ? String(req.query.patientId) : '';
  let rows = patientId
    ? db.prepare('SELECT * FROM prescriptions WHERE patient_id = ? ORDER BY created_at DESC').all(patientId)
    : db.prepare('SELECT * FROM prescriptions ORDER BY created_at DESC LIMIT 100').all();

  if (!isStaffAuth(req.auth)) {
    const matchedIds = getCitizenMatchedIds(req.auth);
    rows = rows.filter((r) => matchedIds.has(r.patient_id));
  }

  return res.json({
    success: true,
    prescriptions: rows.map((r) => ({
      id: r.id,
      patientId: r.patient_id,
      patientName: r.patient_name,
      medicationName: r.medication_name,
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

router.post('/workflow/prescriptions', requireRole(...CLINICIAN_ROLES), (req, res) => {
  const {
    patientId,
    patientName,
    medicationName,
    dosage = '',
    frequency = 'Twice Daily',
    duration = '14 Days',
    instructions = '',
  } = req.body || {};

  if (!patientId || !medicationName) {
    return res.status(400).json({ success: false, message: 'patientId and medicationName are required.' });
  }

  const id = genShortId('RX-2026');
  const now = new Date().toISOString();
  const prescribedBy = actorName(req.auth);
  const regId = req.auth.user?.regId || 'APMC-VERIFIED';

  db.prepare(`
    INSERT INTO prescriptions (id, patient_id, patient_name, medication_name, dosage, frequency, duration, instructions, prescribed_by, prescriber_reg_id, status, refills_remaining, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 2, ?)
  `).run(id, patientId, patientName || 'Patient', medicationName, dosage, frequency, duration, instructions, prescribedBy, regId, now);

  return res.status(201).json({
    success: true,
    prescription: {
      id,
      patientId,
      patientName: patientName || 'Patient',
      medicationName,
      dosage,
      frequency,
      duration,
      instructions,
      prescribedBy,
      prescriberRegId: regId,
      status: 'Active',
      refillsRemaining: 2,
      createdAt: now,
    },
  });
});

router.post('/workflow/prescriptions/:id/refill', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ success: false, message: 'Prescription not found.' });
  if (!isStaffAuth(req.auth) && !getCitizenMatchedIds(req.auth).has(row.patient_id)) {
    return res.status(403).json({ success: false, message: 'Access denied to this prescription.' });
  }

  const nextRemaining = Math.max(0, (row.refills_remaining || 0) - 1);
  const nextStatus = row.refills_remaining > 0 ? 'Refill Approved' : 'Refill Requested';
  db.prepare('UPDATE prescriptions SET status = ?, refills_remaining = ? WHERE id = ?').run(nextStatus, nextRemaining, row.id);

  pushNotification({
    recipientRole: 'phc_officer',
    title: `Prescription Refill: ${row.patient_name}`,
    message: `${row.medication_name} (${row.id}) updated to ${nextStatus}.`,
    category: 'pharmacy',
    severity: 'info',
  });

  return res.json({ success: true, id: row.id, status: nextStatus, refillsRemaining: nextRemaining });
});

/* ==========================================================================
   5. EHR DOCUMENTS (REAL UPLOAD & DOWNLOAD) & QUESTIONNAIRES
   ========================================================================== */

router.get('/workflow/documents', requireAuth, (req, res) => {
  const patientId = req.query.patientId ? String(req.query.patientId) : '';
  let rows = patientId
    ? db.prepare('SELECT id, patient_id, patient_name, doc_type, title, facility, doctor, file_name, mime_type, notes, uploaded_by, created_at FROM ehr_documents WHERE patient_id = ? ORDER BY created_at DESC').all(patientId)
    : db.prepare('SELECT id, patient_id, patient_name, doc_type, title, facility, doctor, file_name, mime_type, notes, uploaded_by, created_at FROM ehr_documents ORDER BY created_at DESC LIMIT 100').all();

  if (!isStaffAuth(req.auth)) {
    const matchedIds = getCitizenMatchedIds(req.auth);
    const caller = actorName(req.auth);
    rows = rows.filter((r) => matchedIds.has(r.patient_id) || r.uploaded_by === caller);
  }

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
    patientId: requestedPatientId = '',
    patientName = 'Patient Record',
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

  const staff = isStaffAuth(req.auth);
  const matchedIds = getCitizenMatchedIds(req.auth);
  const resolvedPatientId = staff
    ? String(requestedPatientId || '')
    : (requestedPatientId && matchedIds.has(requestedPatientId) ? requestedPatientId : (req.auth.user?.matchedPatientId || ''));

  if (!staff && requestedPatientId && !matchedIds.has(requestedPatientId)) {
    return res.status(403).json({ success: false, message: 'Citizens can only upload documents to their own record.' });
  }

  if (dataUrl && !/^data:(application\/pdf|text\/plain|image\/(?:jpeg|jpg|png|webp|gif));base64,/i.test(dataUrl)) {
    return res.status(400).json({ success: false, message: 'Only PDF, TXT, or safe raster image attachments are permitted.' });
  }

  const patientId = resolvedPatientId;
  const id = genShortId('DOC-2026');
  const now = new Date().toISOString();
  const uploadedBy = actorName(req.auth);

  db.prepare(`
    INSERT INTO ehr_documents (id, patient_id, patient_name, doc_type, title, facility, doctor, file_name, mime_type, data_url, notes, uploaded_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, patientId, patientName, docType, title || fileName, facility, doctor || uploadedBy, fileName, mimeType, dataUrl, notes, uploadedBy, now);

  if (patientId) {
    const pt = getPatientObjectById(patientId);
    if (pt) {
      pt.timeline = pt.timeline || [];
      pt.timeline.unshift({
        date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        actor: uploadedBy,
        action: `Uploaded EHR Document: ${title || fileName}`,
        details: `${docType}${notes ? ` — ${notes}` : ''}`,
      });
      savePatientObject(pt);
    }
  }

  if (staff && labOrderId) {
    const orderRow = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(String(labOrderId));
    if (orderRow) {
      db.prepare(`
        UPDATE lab_orders
        SET status = 'Completed', result_summary = ?, report_doc_id = ?, report_file_name = ?, updated_at = ?
        WHERE id = ?
      `).run(notes || orderRow.result_summary || 'Test report uploaded', id, fileName, now, orderRow.id);
      if (orderRow.patient_id) {
        const pt = getPatientObjectById(orderRow.patient_id);
        if (pt) {
          pt.investigations = (pt.investigations || []).map((inv) =>
            inv.id === orderRow.id
              ? { ...inv, status: 'completed', statusLabel: `Completed: ${title || fileName}`, reportPending: false }
              : inv
          );
          savePatientObject(pt);
        }
      }
      pushNotification({
        recipientRole: 'phc_officer',
        title: `Test Report Uploaded: ${orderRow.patient_name}`,
        message: `${orderRow.test_type} report (${fileName}) uploaded by ${uploadedBy}.`,
        category: 'lab',
        severity: 'info',
        linkTarget: 'lab_orders',
      });
      pushNotification({
        recipientRole: 'specialist',
        title: `Test Report Uploaded: ${orderRow.patient_name}`,
        message: `${orderRow.test_type} report (${fileName}) uploaded by ${uploadedBy}.`,
        category: 'lab',
        severity: 'info',
        linkTarget: 'lab_orders',
      });
    }
  }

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
  if (!isStaffAuth(req.auth)) {
    const matchedIds = getCitizenMatchedIds(req.auth);
    if (!matchedIds.has(row.patient_id) && row.uploaded_by !== actorName(req.auth)) {
      return res.status(403).json({ success: false, message: 'Access denied to this EHR document.' });
    }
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
  let rows = patientId
    ? db.prepare('SELECT * FROM clinical_questionnaires WHERE patient_id = ? ORDER BY created_at DESC').all(patientId)
    : db.prepare('SELECT * FROM clinical_questionnaires ORDER BY created_at DESC LIMIT 50').all();

  if (!isStaffAuth(req.auth)) {
    const matchedIds = getCitizenMatchedIds(req.auth);
    const caller = actorName(req.auth);
    rows = rows.filter((r) => matchedIds.has(r.patient_id) || r.submitted_by === caller);
  }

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
  const { patientId: reqPatientId = '', patientName = 'Citizen Patient', responses = {}, triageLevel = 'Moderate' } = req.body || {};
  const staff = isStaffAuth(req.auth);
  const matchedIds = getCitizenMatchedIds(req.auth);
  const resolvedPatientId = staff
    ? String(reqPatientId || '')
    : (reqPatientId && matchedIds.has(reqPatientId) ? reqPatientId : (req.auth.user?.matchedPatientId || ''));

  const id = genShortId('QUE-2026');
  const now = new Date().toISOString();
  const submittedBy = actorName(req.auth);

  db.prepare(`
    INSERT INTO clinical_questionnaires (id, patient_id, responses_json, triage_level, submitted_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, resolvedPatientId || submittedBy, JSON.stringify(responses), triageLevel, submittedBy, now);

  // Archive readable dossier inside ehr_documents too so it shows immediately in EHR History!
  const docId = genShortId('DOC-QUE');
  db.prepare(`
    INSERT INTO ehr_documents (id, patient_id, patient_name, doc_type, title, facility, doctor, file_name, mime_type, data_url, notes, uploaded_by, created_at)
    VALUES (?, ?, ?, 'Intake Questionnaire', ?, 'Aarogya Drishti Portal', ?, ?, 'text/plain', '', ?, ?, ?)
  `).run(
    docId,
    resolvedPatientId || '',
    patientName,
    `Clinical Intake & Risk Triage (${triageLevel})`,
    submittedBy,
    `intake_triage_${id}.txt`,
    JSON.stringify(responses, null, 2),
    submittedBy,
    now
  );

  const patientId = resolvedPatientId;

  if (patientId) {
    const pt = getPatientObjectById(patientId);
    if (pt) {
      pt.timeline = pt.timeline || [];
      pt.timeline.unshift({
        date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        actor: submittedBy,
        action: `Clinical Triage Questionnaire Completed (${triageLevel})`,
        details: `Chief complaint: ${responses.chiefComplaint || 'Oral mucosal check'} • Triage saved to EHR.`,
      });
      savePatientObject(pt);
    }
  }

  return res.status(201).json({ success: true, id, documentId: docId, triageLevel, createdAt: now });
});

/* ==========================================================================
   6. CLINICIAN SCHEDULES, APPOINTMENT BOOKINGS & SPECIALIST ON-CALL STATE
   ========================================================================== */

router.get('/workflow/schedules', requireAuth, (req, res) => {
  const slots = db.prepare('SELECT * FROM clinician_schedules ORDER BY slot_date, slot_time').all();
  const onCallState = getTelemetryState('specialist_on_call', { active: true, updatedAt: new Date().toISOString() });
  return res.json({
    success: true,
    onCall: Boolean(onCallState?.active),
    slots: slots.map((s) => ({
      id: s.id,
      clinicianId: s.clinician_id,
      clinicianName: s.clinician_name,
      specialty: s.specialty,
      facility: s.facility,
      slotDate: s.slot_date,
      slotTime: s.slot_time,
      status: s.status,
      patientId: s.patient_id,
      patientName: s.patient_name,
      updatedAt: s.updated_at,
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

router.post('/workflow/schedules/book', requireAuth, (req, res) => {
  const {
    slotId,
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
  const patientId = staff ? reqPatientId : (reqPatientId || req.auth.user?.matchedPatientId || '');
  const patient = patientId ? getPatientObjectById(patientId) : null;
  if (patientId && !patient) {
    return res.status(404).json({ success: false, message: 'Patient record not found.' });
  }
  const matchedClinician = clinicianName
    ? db.prepare('SELECT id, name FROM employees WHERE lower(name) = lower(?) LIMIT 1').get(String(clinicianName))
    : null;
  const requestedClinicianId = staff
    ? String(req.auth.user?.id || req.auth.session?.user_id || 'EMP-CLINICIAN')
    : matchedClinician?.id || 'EMP-BOOKED';
  const now = new Date().toISOString();
  const tokenNumber = `OPD-${crypto.randomInt(1000, 10000)}`;
  let appointment = null;

  db.exec('BEGIN IMMEDIATE');
  try {
    let bookedSlot = null;
    if (slotId) {
      bookedSlot = db.prepare('SELECT * FROM clinician_schedules WHERE id = ?').get(slotId);
      if (!bookedSlot || bookedSlot.status !== 'available') {
        db.exec('ROLLBACK');
        return res.status(409).json({ success: false, message: 'Selected slot is already booked or unavailable.' });
      }
    }

    const bookedDate = normalizeSlotDate(bookedSlot?.slot_date || slotDate);
    const bookedTime = bookedSlot?.slot_time || String(slotTime).trim();
    const bookedClinicianName = bookedSlot?.clinician_name || String(clinicianName || actorName(req.auth)).trim();
    const bookedClinicianId = bookedSlot?.clinician_id || requestedClinicianId;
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
    const bookedFacility = bookedSlot?.facility || facility || req.auth.user?.facility || 'Area Hospital Paderu';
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
        genShortId('SLOT'),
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
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  }

  return res.status(201).json({
    success: true,
    tokenNumber,
    bookedAt: now,
    appointment,
    patient: patientId ? getPatientObjectById(patientId) : null,
  });
});

/* ==========================================================================
   7. ANM FIELD REGISTERS & INVENTORY
   ========================================================================== */

router.get('/workflow/anm/summary', requireRole(...STAFF_ROLES), (req, res) => {
  const patients = getAllPatientObjects();
  const families = db.prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(members_count), 0) AS total_members, COALESCE(SUM(abha_linked_count), 0) AS abha_count FROM anm_families').get();
  const pendingFollowups = db.prepare("SELECT COUNT(*) AS cnt FROM followups WHERE status = 'pending'").get().cnt;
  const completedFollowups = db.prepare("SELECT COUNT(*) AS cnt FROM followups WHERE status = 'completed'").get().cnt;
  const ncdCount = db.prepare('SELECT COUNT(*) AS cnt FROM anm_ncd_screenings').get().cnt;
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
  const rows = db.prepare('SELECT * FROM anm_ncd_screenings ORDER BY created_at DESC').all();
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
    citizenName,
    age = 40,
    gender = 'Female',
    village = 'G. Madugula',
    mandal = 'G. Madugula',
    phone = '',
    abhaId = '',
    bpSystolic = 120,
    bpDiastolic = 80,
    bloodSugar = 110,
    oralLesionFlag = false,
    notes = '',
  } = req.body || {};

  if (!citizenName) return res.status(400).json({ success: false, message: 'Citizen name is required.' });

  const sys = Number(bpSystolic) || 120;
  const dia = Number(bpDiastolic) || 80;
  const rbs = Number(bloodSugar) || 110;
  const isHigh = Boolean(oralLesionFlag) || sys >= 140 || dia >= 90 || rbs >= 180;
  const riskLevel = isHigh ? 'High Risk' : sys >= 130 || rbs >= 140 ? 'Moderate Risk' : 'Low Risk';
  const id = genShortId('NCD-2026');
  const now = new Date().toISOString();
  const screenedBy = actorName(req.auth);

  db.prepare(`
    INSERT INTO anm_ncd_screenings (id, patient_id, citizen_name, age, gender, village, mandal, phone, abha_id, bp_systolic, bp_diastolic, blood_sugar, oral_lesion_flag, risk_level, notes, screened_by, created_at)
    VALUES (?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, citizenName, Number(age) || 40, gender, village, mandal, phone, abhaId, sys, dia, rbs, oralLesionFlag ? 1 : 0, riskLevel, notes, screenedBy, now);

  if (oralLesionFlag) {
    pushNotification({
      recipientRole: 'phc_officer',
      title: `Oral Lesion Flagged in Village Screening`,
      message: `${citizenName} (${village}, ${mandal}) flagged by ${screenedBy} (BP ${sys}/${dia}).`,
      category: 'screening',
      severity: 'high',
    });
  }

  return res.status(201).json({
    success: true,
    screening: {
      id,
      citizenName,
      age: Number(age) || 40,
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

router.get('/workflow/chat', requireRole(...STAFF_ROLES), (req, res) => {
  const channel = String(req.query.channel || '').trim();
  const patientId = String(req.query.patientId || '').trim();
  const viewerId = String(req.auth.user?.id || '');
  const viewerRole = callerDesignation(req.auth);
  let rows = db.prepare('SELECT * FROM clinical_chat_messages ORDER BY created_at ASC').all();
  rows = rows.filter((r) =>
    r.sender_id === viewerId ||
    r.recipient_id === viewerId ||
    (!r.recipient_id && r.recipient_role === viewerRole)
  );
  if (channel) rows = rows.filter((r) => r.channel === channel);
  if (patientId) rows = rows.filter((r) => r.patient_id === patientId);

  return res.json({
    success: true,
    messages: rows.map((r) => ({
      id: r.id,
      channel: r.channel,
      patientId: r.patient_id,
      patientName: r.patient_name,
      senderId: r.sender_id,
      senderName: r.sender_name,
      senderRole: r.sender_role,
      recipientId: r.recipient_id,
      recipientRole: r.recipient_role,
      recipientName: r.recipient_name,
      message: r.message,
      createdAt: r.created_at,
    })),
  });
});

router.post('/workflow/chat', requireRole(...STAFF_ROLES), (req, res) => {
  const {
    channel = 'phc_doctor',
    patientId = '',
    patientName = '',
    recipientId = '',
    recipientRole = 'all',
    recipientName = '',
    message = '',
  } = req.body || {};

  const cleanMessage = String(message || '').trim();
  if (!cleanMessage) {
    return res.status(400).json({ success: false, message: 'Message text is required.' });
  }
  if (cleanMessage.length > 2000) {
    return res.status(400).json({ success: false, message: 'Message must be 2,000 characters or fewer.' });
  }

  const cleanRecipientId = String(recipientId || '').trim();
  if (!cleanRecipientId) {
    return res.status(400).json({ success: false, message: 'Select one recipient before sending a direct message.' });
  }
  const recipient = db.prepare("SELECT id, name, designation FROM employees WHERE id = ? AND status = 'Active'").get(cleanRecipientId);
  if (!recipient) {
    return res.status(404).json({ success: false, message: 'The selected recipient is unavailable.' });
  }

  const id = genShortId('CHAT-2026');
  const now = new Date().toISOString();
  const senderId = String(req.auth.user?.id || '');
  const senderName = actorName(req.auth);
  const senderRole = callerDesignation(req.auth) || 'phc_officer';

  db.prepare(`
    INSERT INTO clinical_chat_messages (id, channel, patient_id, patient_name, sender_id, sender_name, sender_role, recipient_id, recipient_role, recipient_name, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    channel,
    patientId,
    patientName,
    senderId,
    senderName,
    senderRole,
    recipient.id,
    recipient.designation || recipientRole,
    recipient.name,
    cleanMessage,
    now
  );

  pushNotification({
    recipientRole: recipient.designation || recipientRole,
    recipientUserId: recipient.id,
    title: `New Chat Message from ${senderName}`,
    message: `${patientName ? `[${patientName}] ` : ''}${cleanMessage.slice(0, 120)}`,
    category: 'chat',
    severity: 'info',
    linkTarget: 'clinical_chat',
  });

  return res.status(201).json({
    success: true,
    chatMessage: {
      id,
      channel,
      patientId,
      patientName,
      senderId,
      senderName,
      senderRole,
      recipientId: recipient.id,
      recipientRole: recipient.designation || recipientRole,
      recipientName: recipient.name,
      message: cleanMessage,
      createdAt: now,
    },
  });
});

export default router;
