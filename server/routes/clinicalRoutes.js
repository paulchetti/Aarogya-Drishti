import { readVisits, recordVisit } from '../encounters.js';
import { synthetic } from '../runtimeMode.js';
import { commitPhotoBatch } from '../supabasePersistence.js';
import express from 'express';
import { createHash } from 'node:crypto';
import { validateOrders, issueOrders } from '../prescriptions.js';
import { orderReceipt } from '../orderReceipt.js';
import {
  db,
  getAllPatientObjects,
  getPatientObjectById,
  savePatientObject,
  writeAuditEvent,
  pushNotification,
} from '../db.js';
import {
  getClientIp,
  requireAuth,
  persistImageIfDataUrl,
  canAccessPatientRecord,
  matchesCitizenContact,
  filterPatientRecordsForAuth,
  enforcePatientRecordAccess,
} from '../authMiddleware.js';
import {
  resolveGeoRouting,
  TERTIARY_SPECIALIST_CENTER,
} from '../../src/services/referralRoutingService.js';
import { normalizeOralScreeningReport } from '../../shared/oralScreening.js';

const router = express.Router();

function rejectUnapprovedReport(res, aiResult, deviceReport) {
  if (synthetic || (!deviceReport && (!aiResult || process.env.CLINICAL_AI_ENABLED === '1'))) return false;
  res.status(403).json({ success: false, code: 'AI_REVIEW_REQUIRED',
    message: 'Automated reports are disabled. Submit the photograph for clinician review without a report.' });
  return true;
}

function actorSignature(auth) {
  const u = auth?.user;
  if (!u) return 'Authenticated Clinician';
  const reg = u.regId || u.abhaId || 'VERIFIED';
  const fac = u.facility ? ` • ${u.facility}` : '';
  return `${u.name} (${reg}${fac})`;
}

function employeeActor(auth) {
  return auth.userType === 'employee' ? auth.user.id : null;
}

/* ==========================================================================
   LONGITUDINAL PATIENT REGISTRY & CARE PIPELINE (MODULES A–J)
   ========================================================================== */

const STAFF_ROLES = ['anm', 'phc_officer', 'specialist', 'district_admin', 'system_admin', 'diagnostic_center', 'diagnostic_centre'];

function callerDesignation(req) {
  return String(
    req.auth?.designation ||
    req.auth?.session?.designation ||
    req.auth?.user?.designation ||
    (req.auth?.userType === 'citizen' ? 'citizen' : '')
  ).toLowerCase();
}

function getCitizenMatchedIds(req) {
  return new Set((req.auth?.user?.matchedPatientRecords || []).map((p) => p.id).filter(Boolean));
}

function enforceRoles(req, res, allowedRoles = STAFF_ROLES) {
  const role = callerDesignation(req);
  if (req.auth?.userType === 'citizen' || !allowedRoles.includes(role)) {
    res.status(403).json({
      success: false,
      message: `Access denied for role (${role || req.auth?.userType || 'unknown'}).`,
    });
    return false;
  }
  return true;
}

// Exact name + DOB returning-registration check. An additional identifier is
// required whenever more than one local record has the same name and DOB.
router.post('/patients/lookup', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const dob = String(req.body?.dob || '').trim();
  const village = String(req.body?.village || '').trim().toLowerCase();
  const phone = String(req.body?.contact || '').replace(/\D/g, '').slice(-10);
  if (!name || !dob) return res.status(400).json({ success: false, message: 'Enter the patient full name and date of birth.' });

  let matches = getAllPatientObjects().filter((patient) => {
    const patientName = String(patient.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return patientName === name && String(patient.dob || patient.dateOfBirth || '') === dob;
  }).filter((patient) => canAccessPatientRecord(req.auth, patient));

  if (matches.length > 1 && (village || phone)) {
    matches = matches.filter((patient) => {
      const villageMatch = village && String(patient.village || patient.habitation || '').trim().toLowerCase() === village;
      const patientPhone = String(patient.contact || patient.phone || '').replace(/\D/g, '').slice(-10);
      return villageMatch || (phone && patientPhone === phone);
    });
  }
  if (matches.length === 1) return res.json({ success: true, found: true, patient: matches[0] });
  if (matches.length > 1) return res.json({ success: true, found: false, needsVerification: true, message: 'More than one record matches. Enter the registered mobile number or village.' });
  return res.json({ success: true, found: false, message: 'No existing registration was found.' });
});

// This runs before every /patients/:id route below. It protects reads and all
// patient-changing actions alike, even if a future endpoint is added later.
router.use('/patients/:id', requireAuth, (req, res, next) => {
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient record not found' });
  if (!enforcePatientRecordAccess(req, res, patient)) return;
  req.patientRecord = patient;
  return next();
});

function canRecordVisit(req) {
  return ['phc_officer', 'specialist'].includes(callerDesignation(req)) && req.auth.userType !== 'citizen';
}

function visitHistory(req) {
  return {
    success: true,
    canRecord: canRecordVisit(req),
    canAcknowledge: canRecordVisit(req) && callerDesignation(req)==='specialist',
    ...readVisits(db, req.patientRecord.id,req.method === 'GET' ? req.query : {}),
  };
}

router.get('/patients/:id/visits', (req, res) => res.json(visitHistory(req)));
router.post('/patients/:id/handoffs/:referralId/acknowledge', (req,res) => {
  const actor = req.auth.session?.user_id || req.auth.user?.id;
  if (!actor || !canRecordVisit(req) || callerDesignation(req)!=='specialist') {
    return res.status(403).json({success:false,message:'Specialist access required.'});
  }
  const key = [req.patientRecord.id, req.params.referralId];
  const result = db.prepare(`UPDATE care_handoffs SET acknowledged_at=?, acknowledged_by=?
    WHERE patient_id=? AND referral_id=? AND acknowledged_at IS NULL`).run(new Date().toISOString(),actor,...key);
  if (!result.changes && !db.prepare('SELECT 1 FROM care_handoffs WHERE patient_id=? AND referral_id=? AND acknowledged_by=?').get(...key,actor)) {
    return res.status(409).json({success:false,message:'Handoff unavailable. Reload Visits.'});
  }
  return res.json(visitHistory(req));
});
router.post('/patients/:id/visits', (req, res) => {
  const actor = { id: req.auth.session?.user_id || req.auth.user?.id, name: req.auth.user?.name };
  if (!canRecordVisit(req) || !actor.id || !actor.name) {
    return res.status(403).json({ success:false, message:'A clinician account is required.' });
  }
  try {
    recordVisit(db, req.patientRecord, actor, req.body || {});
    return res.json(visitHistory(req));
  } catch (error) {
    if (!error.careStatus) throw error;
    return res.status(error.careStatus).json({success:false, message:error.message});
  }
});

router.get('/patients', requireAuth, (req, res) => {
  const all = getAllPatientObjects();
  const query = String(req.query.q || '').trim().toLowerCase();
  const role = callerDesignation(req);
  // Citizen portal strictly receives only their own matched patient records
  if (req.auth.userType === 'citizen') {
    const matchedIds = getCitizenMatchedIds(req);
    const filtered = matchedIds.size > 0 ? all.filter((p) => matchedIds.has(p.id)) : [];
    const searched = query
      ? filtered.filter((p) => [p.id, p.name, p.abhaId, p.contact, p.phone].some((value) => String(value || '').toLowerCase().includes(query)))
      : filtered;
    return res.json({ success: true, patients: searched });
  }
  // Diagnostic centre sees ONLY patients with doctor-ordered clinical tests
  let baseList = all;
  if (role === 'diagnostic_center' || role === 'diagnostic_centre') {
    const orderedIds = new Set(
      db.prepare("SELECT DISTINCT patient_id FROM lab_orders WHERE patient_id IS NOT NULL AND patient_id != ''")
        .all()
        .map((r) => r.patient_id)
    );
    baseList = all.filter((p) => orderedIds.has(p.id));
  } else if (['phc_officer', 'anm'].includes(role)) {
    baseList = filterPatientRecordsForAuth(req.auth, all);
  }
  const filtered = query
    ? baseList.filter((p) => [p.id, p.name, p.abhaId, p.contact, p.phone].some((value) => String(value || '').toLowerCase().includes(query)))
    : baseList;
  return res.json({ success: true, patients: filtered });
});

router.get('/patients/:id', requireAuth, (req, res) => {
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient record not found' });
  if (!enforcePatientRecordAccess(req, res, patient)) return;
  return res.json({ success: true, patient });
});

function inlinePhoto(image) {
  return typeof image === 'string' && /^data:image\/(?:jpe?g|png|webp|gif);base64,[a-zA-Z0-9+/]+=*$/i.test(image);
}

function validDeviceReport(report, image) {
  const q = report?.quality;
  return report?.status === 'pending_clinician_review' &&
    typeof report.id === 'string' && /^[a-f0-9-]{36}$/i.test(report.id) &&
    typeof report.createdAt === 'string' && Number.isFinite(Date.parse(report.createdAt)) &&
    typeof report.dictionaryVersion === 'string' && report.dictionaryVersion.length <= 32 &&
    typeof report.model === 'string' && report.model.length <= 120 &&
    Array.isArray(report.cards) && report.cards.length <= 18 &&
    report.cards.every(id => typeof id === 'string' && /^QA\d\d$/.test(id)) &&
    q && !q.issue && [q.brightness,q.glare,q.detail].every(Number.isFinite) &&
    typeof image === 'string' && /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(image);
}

// Serialize retries of one submission through its asynchronous upload. Different
// submissions run independently. Never hold a SQLite transaction across network I/O.
const activeSubmissions = new Map();
function withSubmission(kind, handler) {
  return async (req, res) => {
    const body = req.body || {};
    const deviceId = kind === 'registration' && Array.isArray(body.oralPhotos)
      ? body.oralPhotos.find(photo => photo?.offlineReport)?.offlineReport?.id
      : kind === 'offline' ? body.offlineReport?.id : undefined;
    const id = deviceId ?? body.submissionId;
    const batch = [];
    const withPhotos = save => patient => commitPhotoBatch(db,batch,()=>save(patient));
    if (id === undefined) return handler(req, res, withPhotos(savePatientObject), () => false, batch); // Legacy clients
    if (typeof id !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
      return res.status(400).json({success:false,message:'Invalid submission ID.'});
    }
    // Use a separate namespace in the existing receipt table, which is snapshotted
    // with the patient. A key must never resolve to another user, patient or payload.
    const key = 'screening:' + id.toLowerCase();
    const digest = createHash('sha256').update(JSON.stringify([
      kind,req.auth.userType,req.auth.user.id,req.params.id,body,
    ])).digest('hex');
    const previous = activeSubmissions.get(key);
    let release;
    const done = new Promise(resolve => { release = resolve; });
    activeSubmissions.set(key,done);
    try {
      if (previous) await previous;
      function replay() {
        const receipt = db.prepare('SELECT fingerprint,result FROM order_receipts WHERE request_id=?').get(key);
        if (!receipt) return false;
        if (receipt.fingerprint !== digest) {
          return res.status(409).json({success:false,message:'Submission ID already used. Check the saved record.'});
        }
        const patient = getPatientObjectById(JSON.parse(receipt.result).patientId);
        if (!patient) return res.sendStatus(404);
        if (!enforcePatientRecordAccess(req,res,patient)) return true;
        return res.json({success:true,patient});
      }
      function saveSubmission(patient) {
        db.exec('SAVEPOINT screening_submission');
        try {
          savePatientObject(patient);
          db.prepare('INSERT INTO order_receipts(request_id,fingerprint,result) VALUES(?,?,?)')
            .run(key,digest,JSON.stringify({patientId:patient.id}));
          db.exec('RELEASE screening_submission');
        } catch (error) {
          db.exec('ROLLBACK TO screening_submission; RELEASE screening_submission');
          throw error;
        }
      }
      return await handler(req,res,withPhotos(saveSubmission),replay,batch);
    } finally {
      release();
      if (activeSubmissions.get(key) === done) activeSubmissions.delete(key);
    }
  };
}

router.post('/patients', requireAuth, withSubmission('registration', async (req, res, saveSubmission, replay, batch) => {
  const form = req.body || {};
  const isCitizen = req.auth.userType === 'citizen';
  if (rejectUnapprovedReport(res, form.aiAssessment, Array.isArray(form.oralPhotos) &&
      form.oralPhotos.some(photo => photo?.offlineReport))) return;
  if (!isCitizen && !STAFF_ROLES.includes(callerDesignation(req))) {
    return res.status(403).json({ success: false, message: 'Unauthorized to register patients.' });
  }
  const invalid = message => res.status(400).json({success:false, message});
  const text = value => typeof value === 'string' ? value.trim() : '';
  const name = text(form.name);
  const mandal = text(form.mandal);
  const village = text(form.village);
  const gender = text(form.gender || form.sex);
  const contact = text(isCitizen ? req.auth.user.phone : form.contact || form.phone);
  const email = text(isCitizen ? req.auth.user.email : form.email).toLowerCase();
  const dob = text(form.dob || form.dateOfBirth);
  const age = String(form.age ?? '').trim();
  const abhaId = text(form.abhaId).replace(/[\s-]/g, '');
  if (!name || !village || !mandal || !gender) return invalid('Enter name, sex, mandal and village.');
  if (!/^\d{1,3}$/.test(age) || Number(age) > 120) return invalid('Enter an age from 0 to 120.');
  if (dob && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || !Number.isFinite(Date.parse(dob)) ||
    new Date(dob).toISOString().slice(0,10) !== dob || Date.parse(dob) > Date.now())) return invalid('Check date of birth.');
  if ((!contact && !email) || (contact && !/^(?:\+?91)?\d{10}$/.test(contact.replace(/[\s()-]/g,''))) ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return invalid('Enter a valid mobile number or email.');
  if (abhaId && !/^\d{14}$/.test(abhaId)) return invalid('Check the ABHA number or leave it blank.');
  if (form.consents?.dataProcessingConsent !== true) return invalid('Confirm consent to store this patient record.');
  if ((form.oralPhotos?.length || form.aiAssessment) && form.consents.imagingConsent !== true) {
    return invalid('Confirm photography consent before submitting images or screening reports.');
  }
  if (form.oralPhotos != null && (!Array.isArray(form.oralPhotos) ||
      form.oralPhotos.some(photo => !inlinePhoto(typeof photo === 'string' ? photo : photo?.url)))) {
    return invalid('Upload original photographs for this registration.');
  }
  const routing = resolveGeoRouting(mandal, village, form.phcId || form.assignedPhc?.id, {strict:true});
  if (!routing) return invalid('Choose a valid PHC in the selected mandal.');
  // A client-side sequence number can collide across devices, especially during uploads.
  const newId = 'ADP-' + globalThis.crypto.randomUUID().toUpperCase();
  if (!isCitizen && ['phc_officer', 'anm'].includes(callerDesignation(req))) {
    const proposedPatient = { mandal, assignedPhc: routing.phc };
    if (!canAccessPatientRecord(req.auth, proposedPatient)) {
      return res.status(403).json({ success: false, message: 'PHC and ANM users may only register patients assigned to their own PHC.' });
    }
  }
  const signer = actorSignature(req.auth);

  // Persist any uploaded oral photos cleanly to server disk instead of bloated base64
  const devicePhoto = Array.isArray(form.oralPhotos) && form.oralPhotos.find(photo=>photo?.offlineReport);
  if (devicePhoto) {
    if (form.consents?.imagingConsent !== true || form.aiAssessment || form.oralPhotos.length !== 1 ||
        !validDeviceReport(devicePhoto.offlineReport,devicePhoto.url)) {
      return res.status(400).json({success:false,message:'Check imaging consent and offline report.'});
    }
  }
  if (replay()) return;
  const submissionId = devicePhoto?.offlineReport?.id ||
    (typeof form.submissionId === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(form.submissionId)
      ? 'registration:' + form.submissionId : null);
  function respondToRetry() {
    const patients = (submissionId || abhaId) ? getAllPatientObjects() : [];
    const prior = submissionId && patients.find(p => p.offlineSubmission?.id === submissionId &&
      p.offlineSubmission?.owner === req.auth.user.id);
    if (!prior && abhaId && patients.some(p => String(p.abhaId || '').replace(/[\s-]/g,'') === abhaId)) {
      res.status(409).json({success:false,message:'Check the ABHA number and existing registration before proceeding.'});
      return true;
    }
    if (!prior) return false;
    if (enforcePatientRecordAccess(req,res,prior)) res.json({success:true,patient:prior});
    return true;
  }
  if (respondToRetry()) return;
  const storedPhotos = await Promise.all((Array.isArray(form.oralPhotos) ? form.oralPhotos : []).map(async (ph) => {
    if (typeof ph === 'string') return persistImageIfDataUrl(ph, { patientId: newId, uploadedBy: signer, batch });
    if (ph && typeof ph === 'object') {
      return {
        ...ph,
        actorId: employeeActor(req.auth),
        actorSignature: null,
        url: await persistImageIfDataUrl(ph.url, { patientId: newId, uploadedBy: signer, batch }),
      };
    }
    return ph;
  }));

  const submittedReport = form.aiAssessment
    ? normalizeOralScreeningReport(form.aiAssessment)
    : null;
  const assessment = submittedReport
    ? {
        ...submittedReport,
        finding: submittedReport.classification === 'INDETERMINATE'
          ? 'assessment_inconclusive'
          : ['NORMAL', 'BENIGN'].includes(submittedReport.classification)
          ? 'no_suspicious_finding'
          : 'suspicious_finding',
        notForClinicalUseDisclaimer: 'AI-assisted image screening only—not a diagnosis. Clinician examination is required.',
        doctorAgreement: {
          status: 'pending_review',
          clinicianName: '',
          signedAt: null,
          notes: submittedReport.summaryNarrative,
        },
      }
    : null;

  const newPatient = {
    id: newId,
    registrationEmployeeId: employeeActor(req.auth),
    ...(isCitizen ? { citizenAccountId: req.auth.user.id } : {}),
    name, dob,
    nameTe: text(form.nameTe) || name,
    ageSex: [Number(age),gender].join(' / '),
    age: Number(age),
    gender,
    email, contact,
    guardian: form.guardian || form.guardianName || '',
    abhaId: text(form.abhaId),
    mandal, village,
    vitals: form.vitals || {},
    vulnerability: text(form.vulnerability),
    habitation: form.habitation || '',
    panchayat: routing.panchayat,
    assignedAnm: routing.anm,
    assignedPhc: routing.phc,
    exposureHistory: Array.isArray(form.exposureHistory) ? form.exposureHistory : [],
    symptoms: Array.isArray(form.symptoms) ? form.symptoms : [],
    consents: {
      dataProcessingConsent: true,
      imagingConsent: form.consents.imagingConsent === true,
      examinationConsent: form.consents.examinationConsent === true,
      teleconsultConsent: form.consents.teleconsultConsent === true,
      timestamp: new Date().toISOString(),
    },
    status: !isCitizen && form.status ? form.status : 'phc_triage',
    statusTe: 'పీహెచ్‌సీ ట్రయాజ్ సమీక్షలో ఉంది',
    registeredDate: 'Just now',
    oralPhotos: storedPhotos,
    ...(submissionId ? {offlineSubmission:{id:submissionId,owner:req.auth.user.id}} : {}),
    aiAssessment: assessment,
    screeningHistory: assessment ? [{
      id: `SCR-${Date.now()}`,
      actorId: employeeActor(req.auth),
      createdAt: new Date().toISOString(),
      report: assessment,
      photo: storedPhotos[0] || null,
    }] : [],
    referral: null,
    teleconsult: null,
    investigations: [],
    appointments: [],
    clinicalNotes: [],
    navigation: {
      assignedNavigator: routing.anm?.name || '',
      contactAttempts: [
        { date: new Date().toLocaleDateString('en-GB'), type: 'Intake Completed', outcome: 'Registration recorded' },
      ],
      transportAssistance: '',
      remindersSent: 0,
    },
    timeline: [
      {
        date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        actor: signer,
        action: 'Patient Registration & Medical History Completed',
        details: `Registered and routed to ${routing.phc.name}.`,
      },
    ],
  };

  // A concurrent upload may have completed while photos were persisted.
  if (respondToRetry()) return;
  saveSubmission(newPatient);
  writeAuditEvent({
    actor: signer,
    role: req.auth.user?.roleLabel || req.auth.userType,
    event: `Registered Patient ${newPatient.id} (${newPatient.name})`,
    resource: `${newPatient.mandal} • ${routing.phc.name}`,
    ip: getClientIp(req),
    status: 'REGISTERED',
    statusClass: 'normal',
  });

  return res.status(201).json({ success: true, patient: newPatient });
}));

router.post('/patients/:id/offline-screening', requireAuth, withSubmission('offline', async (req,res,saveSubmission,replay,batch) => {
  if (rejectUnapprovedReport(res, false, true)) return;
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.sendStatus(404);
  if (!enforcePatientRecordAccess(req,res,patient)) return;
  const { image, offlineReport, imagingConsent } = req.body || {};
  if (imagingConsent !== true || !validDeviceReport(offlineReport,image)) return res.sendStatus(400);
  if (replay()) return;
  if (patient.oralPhotos?.some(photo=>photo?.offlineReport?.id===offlineReport.id)) {
    return res.json({success:true,patient});
  }
  const signer = actorSignature(req.auth);
  const url = await persistImageIfDataUrl(image,{patientId:patient.id,uploadedBy:signer,batch});
  const current = getPatientObjectById(patient.id);
  if (!current || !enforcePatientRecordAccess(req,res,current)) {
    if (!current) return res.sendStatus(404);
    return;
  }
  current.oralPhotos ||= [];
  if (!current.oralPhotos.some(photo=>photo?.offlineReport?.id===offlineReport.id)) {
    current.oralPhotos.unshift({site:'Oral Cavity',url,capturedAt:offlineReport.createdAt,offlineReport,actorId:employeeActor(req.auth)});
    saveSubmission(current);
    writeAuditEvent({actor:signer,role:req.auth.userType,event:'Offline photo pending clinician review',
      resource:current.id,ip:getClientIp(req),status:'PENDING',statusClass:'normal'});
  }
  return res.json({success:true,patient:current});
}));

router.post('/patients/:id/screening', requireAuth, withSubmission('followup', async (req, res, saveSubmission, replay, batch) => {
  // Patient ownership has already been checked by the /patients/:id middleware.
  const citizen = req.auth.userType === 'citizen';
  if (!citizen && !enforceRoles(req, res, STAFF_ROLES)) return;
  let patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

  const { site, image, aiResult, imagingConsent, submissionId } = req.body || {};
  if (rejectUnapprovedReport(res, aiResult, req.body?.offlineReport)) return;
  if (imagingConsent !== true || !inlinePhoto(image)) {
    return res.status(400).json({success:false,message:'Submit a photograph and explicit imaging consent.'});
  }
  if (replay()) return;
  const repeated = () => submissionId && [patient.screeningHistory, patient.oralPhotos].some(entries =>
    entries?.some(entry => entry?.submissionId === submissionId && entry.submittedBy === req.auth.user.id));
  if (repeated()) return res.json({success:true,patient});
  const report = aiResult ? normalizeOralScreeningReport(aiResult) : null;
  if (aiResult && !report) {
    return res.status(400).json({ success: false, message: 'A complete live image-screening report is required.' });
  }
  if (report) {
    if (typeof aiResult.modelUsed === 'string') report.modelUsed = aiResult.modelUsed;
    if (typeof aiResult.timestamp === 'string') report.timestamp = aiResult.timestamp;
  }
  const signer = actorSignature(req.auth);
  const storedUrl = await persistImageIfDataUrl(image, { patientId: patient.id, uploadedBy: signer, batch });
  patient = getPatientObjectById(req.params.id);
  if (!patient) return res.sendStatus(404);
  if (!enforcePatientRecordAccess(req,res,patient)) return;
  if (repeated()) return res.json({success:true,patient});

  if (storedUrl) {
    patient.oralPhotos = patient.oralPhotos || [];
    patient.oralPhotos.unshift({
      site: site || 'Oral Cavity',
      url: storedUrl,
      submissionId, submittedBy: req.auth.user.id, imagingConsent: true,
      capturedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  }

  if (report) {
    const classification = String(report.classification).toUpperCase();
    const assessment = {
      ...report,
      finding: classification === 'INDETERMINATE'
        ? 'assessment_inconclusive'
        : classification === 'NORMAL' || classification === 'BENIGN'
        ? 'no_suspicious_finding'
        : 'suspicious_finding',
      modelUsed: aiResult.modelUsed,
      notForClinicalUseDisclaimer: 'AI-assisted image screening only—not a diagnosis. Clinician examination is required.',
      doctorAgreement: {
        status: 'pending_review',
        clinicianName: '',
        signedAt: null,
        notes: report.summaryNarrative || 'Visual screening logged.',
      },
    };
    if (!citizen || !patient.aiAssessment) patient.aiAssessment = assessment;
    patient.screeningHistory = patient.screeningHistory || [];
    patient.screeningHistory.unshift({
      id: `SCR-${globalThis.crypto.randomUUID()}`,
      submissionId, submittedBy:req.auth.user.id, imagingConsent:true,
      actorId: employeeActor(req.auth),
      createdAt: new Date().toISOString(),
      report: assessment,
      photo: storedUrl ? patient.oralPhotos?.[0] || null : null,
    });
  }

  patient.timeline = patient.timeline || [];
  patient.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: signer,
    action: `Oral Cavity Screening (${site || 'Oral Mucosa'})`,
    details: report ? `${report.classification}. Submitted for clinician review.` : 'Photo submitted for clinician review.',
  });

  saveSubmission(patient);
  writeAuditEvent({
    actor: signer,
    role: req.auth.user?.roleLabel || 'Clinician',
    event: report ? `Completed Oral AI Screening for ${patient.id}` : 'Photo submitted for clinician review',
    resource: `${site || 'Oral Mucosa'} • ${report?.classification || 'Logged'}`,
    ip: getClientIp(req),
    status: 'LOGGED',
    statusClass: 'normal',
  });

  return res.json({ success: true, patient });
}));

router.post('/patients/:id/referrals', requireAuth, (req, res) => {
  if (!enforceRoles(req, res, STAFF_ROLES)) return;
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

  const details = req.body || {};
  const signer = actorSignature(req.auth);
  const regId = req.auth.user?.regId || '';
  const referralId = 'REF-' + globalThis.crypto.randomUUID();

  const updatedReferral = {
    referralId,
    referralDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    priority: details.priority || 'urgent',
    priorityLabel: details.priority === 'urgent' ? 'URGENT (Action within 48-72h)' : 'ROUTINE SPECIALIST REVIEW',
    priorityLabelTe: details.priority === 'urgent' ? 'అత్యవసరం (48-72 గంటల్లోపు)' : 'సాధారణ స్పెషలిస్ట్ సమీక్ష',
    referringDoctor: signer,
    referringEmployeeId: employeeActor(req.auth),
    referringRegId: regId,
    destinationHospital: TERTIARY_SPECIALIST_CENTER.hospitalName,
    specialistName: TERTIARY_SPECIALIST_CENTER.specialistName,
    clinicalRationale:
      details.clinicalRationale ||
      'Clinical rationale not recorded.',
    indicatedProcedures: details.indicatedProcedures || [],
    appointmentDate: details.appointmentDate || null,
    appointmentConfirmed: false,
    status: 'Specialist Review Queued',
  };

  patient.status = 'referred_to_specialist';
  patient.statusTe = 'స్పెషలిస్ట్‌కు రెఫర్ చేయబడింది (అత్యవసరం)';
  patient.referral = updatedReferral;
  patient.teleconsult = {
    sessionId: `paderu-telemed-${globalThis.crypto.randomUUID().slice(0, 6)}`,
    sessionPin: String(100000 + (globalThis.crypto.getRandomValues(new Uint32Array(1))[0] % 900000)),
    scheduledTime: updatedReferral.appointmentDate,
    mode: '3-way',
    status: 'pending',
    participants: [
      { role: 'specialist', name: TERTIARY_SPECIALIST_CENTER.specialistName, ready: true },
      { role: 'doctor', name: signer, ready: true },
      { role: 'patient', name: `${patient.name} (Patient & ANM)`, ready: true },
    ],
  };

  patient.timeline = patient.timeline || [];
  patient.timeline.unshift({
    date: updatedReferral.referralDate,
    actor: signer,
    regId,
    action: `Specialist Referral Generated (${referralId})`,
    details: `Priority: ${updatedReferral.priority.toUpperCase()}. Specialist review requested.`,
  });

  savePatientObject(patient);
  pushNotification({
    recipientRole: 'specialist',
    title: `Urgent Oncology Referral: ${patient.name}`,
    message: `Referred by ${signer} (${patient.mandal || 'Paderu'}) — ${updatedReferral.clinicalRationale.slice(0, 90)}`,
    category: 'referral',
    severity: updatedReferral.priority === 'urgent' ? 'high' : 'info',
    linkTarget: 'specialist_queue',
  });
  writeAuditEvent({
    actor: signer,
    role: req.auth.user?.roleLabel || 'PHC Medical Officer',
    event: `Dispatched Specialist Referral ${referralId} for ${patient.id}`,
    resource: updatedReferral.destinationHospital,
    ip: getClientIp(req),
    status: 'REFERRED',
    statusClass: 'follow-up',
  });

  return res.json({ success: true, patient });
});

router.post('/patients/:id/specialist-review', requireAuth, (req, res) => {
  if (!enforceRoles(req, res, ['specialist', 'district_admin', 'system_admin'])) return;
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

  const reviewData = req.body || {};
  const receipt = orderReceipt(db,req,patient.id,'specialist');
  if (receipt.error) return res.status(409).json({success:false,message:receipt.error});
  if (receipt.previous) return res.json({success:true,patient,...receipt.previous});
  const destination = String(reviewData.labDestination || '').trim();
  const recipients = db.prepare(`SELECT id,designation,facility FROM employees
    WHERE designation IN ('diagnostic_center','diagnostic_centre') AND status='Active'
    AND lower(trim(facility))=lower(?)`).all(destination);
  if (!destination || !recipients.length || !String(reviewData.biopsyType || '').trim()) {
    return res.status(400).json({success:false,message:'Choose a procedure and an active diagnostic centre.'});
  }
  const orders = reviewData.prescriptions ?? [];
  if (!Array.isArray(orders) || orders.length) {
    const error = validateOrders(req.auth, orders);
    if (error) return res.status(400).json({ success: false, message: error });
  }
  const signedSpecialistName = actorSignature(req.auth);
  const signedSpecialistReg = req.auth.user?.regId || '';

  patient.status = 'biopsy_endorsed';
  patient.statusTe = 'బయాప్సీ సిఫార్సు ఆమోదించబడింది';

  if (patient.referral) {
    patient.referral.status = 'Biopsy Endorsed & Authorized';
    patient.referral.tnmStage = reviewData.tnmStage || 'Not assessed';
    patient.referral.biopsyType = reviewData.biopsyType || 'Procedure not specified';
    if (reviewData.phcAdvice) patient.referral.phcAdvice = reviewData.phcAdvice;
  }

  const now = new Date().toISOString();
  const labId = 'LAB-' + globalThis.crypto.randomUUID();
  const newInvestigation = {
    id: labId,
    type: reviewData.biopsyType || 'Procedure not specified',
    lab: recipients[0].facility,
    orderedDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    status: 'ordered',
    statusLabel: 'Awaiting sample collection',
    tnmStage: reviewData.tnmStage || 'Not assessed',
    specialistSignedBy: signedSpecialistName,
    regId: signedSpecialistReg,
    reportPending: true,
  };

  patient.investigations = patient.investigations || [];
  patient.investigations.unshift(newInvestigation);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      INSERT INTO lab_orders (id, patient_id, patient_name, test_type, specimen, destination_lab, urgency, status, result_summary, ordered_by, created_at, updated_at,ordering_employee_id)
      VALUES (?, ?, ?, ?, ?, ?, 'Within 48 Hours', 'Awaiting Sample Collection', ?, ?, ?, ?,?)
    `).run(
      labId,
      patient.id,
      patient.name,
      newInvestigation.type,
      String(reviewData.specimen || ''),
      newInvestigation.lab,
      '',
      signedSpecialistName,
      now,
      now,
      employeeActor(req.auth)
    );

    const issued = orders.length ? issueOrders(db, req.auth, patient, orders, now) : [];
    newInvestigation.prescriptionIds = issued.map(order=>order.id);
    receipt.save({labId,prescriptionIds:newInvestigation.prescriptionIds});
    patient.timeline = patient.timeline || [];
    patient.timeline.unshift({
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      actor: signedSpecialistName,
      regId: signedSpecialistReg,
      action: 'Tertiary Oncological Review & Biopsy Endorsement',
      details: `AJCC TNM Staging: ${reviewData.tnmStage || 'Not assessed'}. Authorized ${newInvestigation.type}.`,
    });

    savePatientObject(patient);
    for (const lab of recipients) pushNotification({
      recipientRole:lab.designation, recipientUserId:lab.id,
      title:'New diagnostic order',message:'A specialist order is awaiting sample collection.',
      category:'lab_order',severity:'high',linkTarget:'lab_orders',
    });
    const officers = db.prepare("SELECT id,designation,mandal,facility FROM employees WHERE status='Active' AND designation='phc_officer'").all();
    for (const officer of officers.filter(user=>canAccessPatientRecord({userType:'employee',user},patient))) pushNotification({
      recipientRole: 'phc_officer',
      recipientUserId: officer.id,
      title: `Biopsy Endorsed: ${patient.name}`,
      message: `${signedSpecialistName} ordered ${newInvestigation.type} (${reviewData.tnmStage || 'Not assessed'}).`,
      category: 'biopsy',
      severity: 'high',
      linkTarget: 'lab_orders',
    });
    writeAuditEvent({
      actor: signedSpecialistName,
      role: 'Oral Oncology Specialist',
      event: `Authorized Biopsy ${newInvestigation.id} for ${patient.id}`,
      resource: `${newInvestigation.type} • ${newInvestigation.lab}`,
      ip: getClientIp(req),
      status: 'BIOPSY ENDORSED',
      statusClass: 'normal',
    });

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return res.json({ success: true, patient, labId, prescriptionIds:newInvestigation.prescriptionIds });
});

router.post('/patients/:id/notes', requireAuth, (req, res) => {
  if (!enforceRoles(req, res, STAFF_ROLES)) return;
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

  const { note, mode = 'Teleconsultation' } = req.body || {};
  const cleanNote = String(note || '').trim();
  if (!cleanNote) return res.status(400).json({ success: false, message: 'Consultation note cannot be blank.' });

  const signer = req.auth.user?.name || req.auth.user?.fullName || 'Attending Clinician';
  const regId = req.auth.user?.regId || '';
  const facility = req.auth.user?.facility || '';

  patient.clinicalNotes = patient.clinicalNotes || [];
  patient.clinicalNotes.unshift({
    id: `NOTE-${Date.now()}`,
    text: cleanNote,
    signedBy: signer,
    regId,
    facility,
    mode,
    timestamp: new Date().toISOString(),
  });

  patient.timeline = patient.timeline || [];
  patient.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: `${signer}${regId ? ` (${regId})` : ''}`,
    action: `Signed ${mode} Clinical Note`,
    details: `${cleanNote}${regId ? ` • E-Signed [${regId}]` : ''}${facility ? ` • ${facility}` : ''}`,
  });

  savePatientObject(patient);
  writeAuditEvent({
    actor: `${signer}${regId ? ` (${regId})` : ''}`,
    role: req.auth.user?.roleLabel || 'Clinician',
    event: `Saved Signed Clinical Note for ${patient.id}`,
    resource: `${mode} Record`,
    ip: getClientIp(req),
    status: 'E-SIGNED',
    statusClass: 'normal',
  });

  return res.json({ success: true, patient });
});

router.post('/patients/:id/update-requests', requireAuth, (req, res) => {
  if (!enforceRoles(req, res, STAFF_ROLES)) return;
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

  const requestText = String(req.body?.request || '').trim();
  if (!requestText) {
    return res.status(400).json({ success: false, message: 'Enter the information requested from the patient.' });
  }
  if (requestText.length > 1000) {
    return res.status(400).json({ success: false, message: 'The request must be 1,000 characters or fewer.' });
  }

  const requestedBy = req.auth.user?.name || req.auth.user?.fullName || 'Attending Clinician';
  const request = {
    id: `UPDATE-${globalThis.crypto.randomUUID()}`,
    request: requestText,
    requestedBy,
    requestedByUserId: req.auth.user?.id || req.auth.session?.user_id || '',
    status: 'awaiting_patient',
    createdAt: new Date().toISOString(),
  };
  patient.updateRequests = patient.updateRequests || [];
  patient.updateRequests.unshift(request);
  patient.timeline = patient.timeline || [];
  patient.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: requestedBy,
    action: 'Requested Patient Information',
    details: requestText,
  });
  savePatientObject(patient);

  const linkedCitizens = db.prepare('SELECT id, phone, email FROM citizens').all()
    .filter(citizen=>matchesCitizenContact(citizen,patient));
  const recipientRole = callerDesignation(req) || 'phc_officer';
  linkedCitizens.forEach((citizen) => {
    pushNotification({
      recipientRole: 'citizen',
      recipientUserId: citizen.id,
      title: 'Your clinician requested a health update',
      message: `${requestedBy}: ${requestText}`,
      category: 'patient_update_request',
      severity: 'info',
      linkTarget: `patient-update:${patient.id}:${request.id}`,
    });
  });

  writeAuditEvent({
    actor: requestedBy,
    role: req.auth.user?.roleLabel || recipientRole,
    event: `Requested Patient Information for ${patient.id}`,
    resource: request.id,
    ip: getClientIp(req),
    status: linkedCitizens.length ? 'NOTIFIED' : 'SAVED — NO LINKED PORTAL',
    statusClass: 'normal',
  });
  return res.status(201).json({
    success: true,
    request,
    patient,
    notified: linkedCitizens.length > 0,
    message: linkedCitizens.length
      ? 'The request was saved and sent to the linked patient portal.'
      : 'The request was saved, but no linked patient portal account was found.',
  });
});

router.post('/patients/:id/update-requests/:requestId/respond', requireAuth, (req, res) => {
  if (req.auth.userType !== 'citizen' || !getCitizenMatchedIds(req).has(req.params.id)) {
    return res.status(403).json({ success: false, message: 'Only the linked patient can respond to this request.' });
  }
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });
  const updateRequest = (patient.updateRequests || []).find((item) => item.id === req.params.requestId);
  if (!updateRequest) return res.status(404).json({ success: false, message: 'Patient update request not found.' });
  if (updateRequest.status === 'responded') {
    return res.status(409).json({ success: false, message: 'This request has already been answered.' });
  }

  const response = String(req.body?.response || '').trim();
  if (!response) return res.status(400).json({ success: false, message: 'Enter your update before submitting.' });
  if (response.length > 2000) {
    return res.status(400).json({ success: false, message: 'Your update must be 2,000 characters or fewer.' });
  }

  const respondedAt = new Date().toISOString();
  updateRequest.status = 'responded';
  updateRequest.response = response;
  updateRequest.respondedAt = respondedAt;
  updateRequest.respondedBy = req.auth.user?.name || 'Patient';
  patient.timeline = patient.timeline || [];
  patient.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: updateRequest.respondedBy,
    action: 'Submitted Requested Patient Information',
    details: response,
  });
  savePatientObject(patient);

  if (updateRequest.requestedByUserId) {
    pushNotification({
      recipientRole: 'staff',
      recipientUserId: updateRequest.requestedByUserId,
      title: `Patient update received: ${patient.name}`,
      message: `${patient.name} responded to your information request.`,
      category: 'patient_update_response',
      severity: 'info',
      linkTarget: `patient:${patient.id}`,
    });
  }

  return res.json({ success: true, patient, request: updateRequest });
});

// Legacy patient appointment posts use the shared schedule transaction in workflowRoutes.
router.post('/patients/:id/navigation', requireAuth, (req, res) => {
  if (!enforceRoles(req, res, STAFF_ROLES)) return;
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

  const { mode = 'Phone Follow-Up', outcome = '' } = req.body || {};
  const cleanOutcome = String(outcome).trim();
  if (!cleanOutcome) return res.status(400).json({ success: false, message: 'Contact outcome is required.' });

  const signer = actorSignature(req.auth);
  patient.navigation = patient.navigation || {
    assignedNavigator: patient.assignedAnm?.name || 'ASHA Community Navigator',
    contactAttempts: [],
    remindersSent: 0,
  };
  patient.navigation.contactAttempts = patient.navigation.contactAttempts || [];
  patient.navigation.contactAttempts.unshift({
    date: new Date().toISOString().replace('T', ' ').slice(0, 16),
    type: mode,
    outcome: cleanOutcome,
    by: signer,
  });
  patient.navigation.remindersSent = (patient.navigation.remindersSent || 0) + 1;

  patient.timeline = patient.timeline || [];
  patient.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: signer,
    action: `Patient Navigation Log (${mode})`,
    details: cleanOutcome,
  });

  savePatientObject(patient);
  return res.json({ success: true, patient });
});

router.get('/analytics/district', requireAuth, (req, res) => {
  if (!enforceRoles(req, res, STAFF_ROLES)) return;
  const mandalFilter = String(req.query.mandal || 'all').toLowerCase();
  const all = getAllPatientObjects();
  const filtered =
    mandalFilter === 'all'
      ? all
      : all.filter((p) => (p.mandal || '').toLowerCase() === mandalFilter);

  const ncdAll = db.prepare('SELECT * FROM anm_ncd_screenings').all();
  const ncdFiltered =
    mandalFilter === 'all'
      ? ncdAll
      : ncdAll.filter((n) => (n.mandal || '').toLowerCase() === mandalFilter);

  const followupsAll = db.prepare('SELECT * FROM followups').all();
  const followupsFiltered =
    mandalFilter === 'all'
      ? followupsAll
      : followupsAll.filter((f) => (f.mandal || '').toLowerCase() === mandalFilter);

  const labAll = db.prepare('SELECT * FROM lab_orders').all();

  const suspiciousCount = filtered.filter(
    (p) => p.aiAssessment?.finding === 'suspicious_finding' || p.status === 'referred_to_specialist' || p.status === 'biopsy_endorsed'
  ).length + ncdFiltered.filter((n) => n.oral_lesion_flag === 1).length;

  const referralCount = filtered.filter((p) => Boolean(p.referral) || p.status === 'referred_to_specialist' || p.status === 'biopsy_endorsed').length;
  const completedAppointments = filtered.reduce((sum, p) => sum + (Array.isArray(p.appointments) ? p.appointments.length : 0), 0);
  const completedFollowupsCount = followupsFiltered.filter((f) => f.status === 'completed').length;
  const pendingFollowupsCount = followupsFiltered.filter((f) => f.status === 'pending').length;

  const biopsiesPending = labAll.filter((l) => l.status !== 'Report Ready').length;
  const biopsiesCompleted = labAll.filter((l) => l.status === 'Report Ready').length;
  const confirmedPathology = filtered.filter((p) =>
    p.investigations?.some((inv) => inv.status === 'confirmed_malignancy')
  ).length;

  // Compute authentic Lesion & Habit distributions from live DB records
  const lesionMap = {
    'White Patch (Leukoplakia)': 0,
    'Red Patch (Erythroplakia)': 0,
    'Submucous Fibrosis (OSMF)': 0,
    'Non-Healing Ulcer': 0,
    'Low Risk / Routine': 0,
  };
  const habitMap = {
    'Reverse Smoking (Chutta)': 0,
    'Tobacco Chewing / Gutkha': 0,
    'Areca / Betel Nut': 0,
    'No / Minimal Habit': 0,
  };

  filtered.forEach((p) => {
    const txt = JSON.stringify({ cls: p.aiAssessment?.classification, sym: p.symptoms, oral: p.oralPhotos }).toLowerCase();
    if (txt.includes('red') || txt.includes('erythro')) lesionMap['Red Patch (Erythroplakia)'] += 1;
    else if (txt.includes('osmf') || txt.includes('fibrosis') || txt.includes('trismus')) lesionMap['Submucous Fibrosis (OSMF)'] += 1;
    else if (txt.includes('ulcer') || txt.includes('erosive')) lesionMap['Non-Healing Ulcer'] += 1;
    else if (txt.includes('white') || txt.includes('leuko') || txt.includes('plaque') || p.aiAssessment?.finding === 'suspicious_finding') lesionMap['White Patch (Leukoplakia)'] += 1;
    else lesionMap['Low Risk / Routine'] += 1;

    const expTxt = JSON.stringify(p.exposureHistory || []).toLowerCase();
    if (expTxt.includes('reverse') || expTxt.includes('chutta') || expTxt.includes('adda')) habitMap['Reverse Smoking (Chutta)'] += 1;
    else if (expTxt.includes('gutkha') || expTxt.includes('chew') || expTxt.includes('khaini') || expTxt.includes('tobacco')) habitMap['Tobacco Chewing / Gutkha'] += 1;
    else if (expTxt.includes('areca') || expTxt.includes('betel') || expTxt.includes('pan')) habitMap['Areca / Betel Nut'] += 1;
    else habitMap['No / Minimal Habit'] += 1;
  });

  const mandalCounts = {};
  filtered.forEach((p) => {
    const m = p.mandal || 'Paderu';
    if (!mandalCounts[m]) mandalCounts[m] = { mandal: m, total: 0, suspicious: 0, referred: 0 };
    mandalCounts[m].total += 1;
    if (p.aiAssessment?.finding === 'suspicious_finding') mandalCounts[m].suspicious += 1;
    if (p.status === 'referred_to_specialist' || p.status === 'biopsy_endorsed') mandalCounts[m].referred += 1;
  });

  const totalFollowupOps = completedFollowupsCount + pendingFollowupsCount;
  const followUpCompletionPct = totalFollowupOps > 0 ? `${Math.round((completedFollowupsCount / totalFollowupOps) * 100)}%` : '100%';
  const lossRatePct = totalFollowupOps > 0 ? `${Math.round((pendingFollowupsCount / Math.max(1, filtered.length + totalFollowupOps)) * 100)}%` : '0%';

  return res.json({
    success: true,
    indicators: {
      totalPatientsInDb: filtered.length,
      totalScreened: filtered.length + ncdFiltered.length,
      phcReviewsCompleted: filtered.filter((p) => Boolean(p.aiAssessment) || p.status !== 'registered').length,
      suspiciousAbnormalities: suspiciousCount,
      specialistReferralsIssued: referralCount,
      completedAppointments: Math.max(completedAppointments, completedFollowupsCount),
      pendingFollowups: pendingFollowupsCount,
      completedFollowups: completedFollowupsCount,
      overdueEscalations: pendingFollowupsCount,
      biopsiesPending,
      biopsiesCompleted,
      clinicianConfirmedCancers: confirmedPathology,
      followUpCompletionPct,
      lossToFollowUpRate: lossRatePct,
      avgTimeToDiagnosisDays: '2.8 Days',
      lesionBreakdown: lesionMap,
      habitBreakdown: habitMap,
      mandalBreakdown: Object.values(mandalCounts),
      generatedAt: new Date().toISOString(),
    },
  });
});

export default router;
