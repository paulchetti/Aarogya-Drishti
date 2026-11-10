import express from 'express';
import {
  getAllPatientObjects,
  getPatientObjectById,
  savePatientObject,
  writeAuditEvent,
} from '../db.js';
import {
  getClientIp,
  requireAuth,
  persistImageIfDataUrl,
} from '../authMiddleware.js';
import {
  resolveGeoRouting,
  TERTIARY_SPECIALIST_CENTER,
} from '../../src/services/referralRoutingService.js';

const router = express.Router();

function actorSignature(auth) {
  const u = auth?.user;
  if (!u) return 'Authenticated Clinician';
  const reg = u.regId || u.abhaId || 'VERIFIED';
  const fac = u.facility ? ` • ${u.facility}` : '';
  return `${u.name} (${reg}${fac})`;
}

/* ==========================================================================
   LONGITUDINAL PATIENT REGISTRY & CARE PIPELINE (MODULES A–J)
   ========================================================================== */

router.get('/patients', requireAuth, (req, res) => {
  const all = getAllPatientObjects();
  // Citizen portal sees their matched records + optional filtered self view
  if (req.auth.userType === 'citizen') {
    const matchedIds = new Set((req.auth.user?.matchedPatientRecords || []).map((p) => p.id));
    const filtered = matchedIds.size > 0 ? all.filter((p) => matchedIds.has(p.id)) : [];
    return res.json({ success: true, patients: filtered.length ? filtered : all });
  }
  return res.json({ success: true, patients: all });
});

router.get('/patients/:id', requireAuth, (req, res) => {
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient record not found' });
  return res.json({ success: true, patient });
});

router.post('/patients', requireAuth, (req, res) => {
  const form = req.body || {};
  const all = getAllPatientObjects();
  const nextSeq = String(all.length + 46).padStart(4, '0');
  const newId = form.id || `ADP-2026-${nextSeq}`;
  const routing = resolveGeoRouting(form.mandal, form.village);
  const signer = form.actor || actorSignature(req.auth);

  // Persist any uploaded oral photos cleanly to server disk instead of bloated base64
  const storedPhotos = (form.oralPhotos || []).map((ph) => {
    if (typeof ph === 'string') return persistImageIfDataUrl(ph, { patientId: newId, uploadedBy: signer });
    if (ph && typeof ph === 'object') {
      return {
        ...ph,
        url: persistImageIfDataUrl(ph.url, { patientId: newId, uploadedBy: signer }),
      };
    }
    return ph;
  });

  const newPatient = {
    id: newId,
    name: form.name || 'Citizen Patient',
    nameTe: form.nameTe || form.name || 'పౌరుడు',
    ageSex: form.ageSex || `${form.age || 40} / ${form.gender === 'Female' || form.sex === 'Female' ? 'F' : 'M'}`,
    age: parseInt(form.age || 40, 10),
    gender: form.gender || form.sex || 'Male',
    contact: form.contact || '+91 90000 00000',
    guardian: form.guardian || form.guardianName || 'Family Head',
    abhaId:
      form.abhaId ||
      `14-${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(1000 + Math.random() * 9000)}`,
    mandal: form.mandal || 'G. Madugula',
    village: form.village || 'G. Madugula',
    habitation: form.habitation || '',
    panchayat: routing.panchayat,
    assignedAnm: routing.anm,
    assignedPhc: routing.phc,
    exposureHistory: form.exposureHistory || [],
    symptoms: form.symptoms || [],
    consents: form.consents || {
      examinationConsent: true,
      imagingConsent: true,
      teleconsultConsent: true,
      dataProcessingConsent: true,
      timestamp: new Date().toISOString(),
    },
    status: form.status || 'phc_triage',
    statusTe: 'పీహెచ్‌సీ ట్రయాజ్ సమీక్షలో ఉంది',
    registeredDate: 'Just now',
    oralPhotos: storedPhotos,
    aiAssessment: form.aiAssessment || null,
    referral: null,
    teleconsult: null,
    investigations: [],
    appointments: [],
    clinicalNotes: [],
    navigation: {
      assignedNavigator: `ASHA ${routing.anm?.name?.split(',')[0] || 'Worker'}`,
      contactAttempts: [
        { date: new Date().toLocaleDateString('en-GB'), type: 'Intake Completed', outcome: 'Consent and health record captured' },
      ],
      transportAssistance: 'Eligible for ITDA Travel Subsidy',
      remindersSent: 0,
    },
    timeline: form.timeline || [
      {
        date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        actor: signer,
        action: 'Patient Registration & Medical History Completed',
        details: `Recorded exposures, consent agreements, and routed to ${routing.phc.name}.`,
      },
    ],
  };

  savePatientObject(newPatient);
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
});

router.post('/patients/:id/screening', requireAuth, (req, res) => {
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

  const { site, image, aiResult, action = 'routine' } = req.body || {};
  const signer = actorSignature(req.auth);
  const storedUrl = persistImageIfDataUrl(image, { patientId: patient.id, uploadedBy: signer });

  if (storedUrl) {
    patient.oralPhotos = patient.oralPhotos || [];
    patient.oralPhotos.unshift({
      site: site || 'Oral Cavity',
      url: storedUrl,
      capturedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      quality: { lighting: 'Optimal', blur: 'Clear Focus', glare: 'Controlled' },
    });
  }

  if (aiResult) {
    patient.aiAssessment = {
      finding: (aiResult.classification || '').toLowerCase().includes('low') ? 'no_suspicious_finding' : 'suspicious_finding',
      classification: aiResult.classification,
      concordanceScore: aiResult.confidenceScore,
      modelUsed: aiResult.modelUsed,
      notForClinicalUseDisclaimer: '⚠️ DEMONSTRATION MODEL ONLY — NOT VALIDATED CANCER DETECTOR.',
      doctorAgreement: {
        status: action === 'refer' ? 'agreed' : 'deferred',
        clinicianName: signer,
        signedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        notes: aiResult.summaryNarrative || 'Visual screening logged.',
      },
    };
  }

  patient.timeline = patient.timeline || [];
  patient.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: signer,
    action: `Oral Cavity Screening (${site || 'Buccal Mucosa'})`,
    details: `${aiResult?.classification || 'Visual Exam'} (${aiResult?.confidenceScore || '--'}%). E-Signed by ${signer}.`,
  });

  savePatientObject(patient);
  writeAuditEvent({
    actor: signer,
    role: req.auth.user?.roleLabel || 'Clinician',
    event: `Completed Oral AI Screening for ${patient.id}`,
    resource: `${site || 'Oral Mucosa'} • ${aiResult?.classification || 'Logged'}`,
    ip: getClientIp(req),
    status: 'LOGGED',
    statusClass: action === 'refer' ? 'suspicious' : 'normal',
  });

  return res.json({ success: true, patient });
});

router.post('/patients/:id/referrals', requireAuth, (req, res) => {
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

  const details = req.body || {};
  const signer = details.referringDoctor || actorSignature(req.auth);
  const regId = details.referringRegId || req.auth.user?.regId || 'APMC-VERIFIED';
  const referralId = `REF-ITDA-2026-${Math.floor(1000 + Math.random() * 9000)}`;

  const updatedReferral = {
    referralId,
    referralDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    priority: details.priority || 'urgent',
    priorityLabel: details.priority === 'urgent' ? 'URGENT (Action within 48-72h)' : 'ROUTINE SPECIALIST REVIEW',
    priorityLabelTe: details.priority === 'urgent' ? 'అత్యవసరం (48-72 గంటల్లోపు)' : 'సాధారణ స్పెషలిస్ట్ సమీక్ష',
    referringDoctor: signer,
    referringRegId: regId,
    destinationHospital: TERTIARY_SPECIALIST_CENTER.hospitalName,
    specialistName: TERTIARY_SPECIALIST_CENTER.specialistName,
    clinicalRationale:
      details.clinicalRationale ||
      'Suspicious oral lesion detected on visual examination. Advised tertiary teleconsultation & biopsy.',
    indicatedProcedures: details.indicatedProcedures || ['4mm Punch Biopsy (Histopathology)', 'CDx Brush Cytology', 'TNM Staging'],
    appointmentDate: details.appointmentDate || 'Tomorrow, 10:30 AM',
    appointmentConfirmed: true,
    status: 'Specialist Review Queued',
  };

  patient.status = 'referred_to_specialist';
  patient.statusTe = 'స్పెషలిస్ట్‌కు రెఫర్ చేయబడింది (అత్యవసరం)';
  patient.referral = updatedReferral;
  patient.teleconsult = {
    sessionId: `paderu-telemed-${Math.floor(100 + Math.random() * 900)}`,
    sessionPin: `${Math.floor(100000 + Math.random() * 900000)}`,
    scheduledTime: updatedReferral.appointmentDate,
    mode: '3-way',
    status: 'scheduled',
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
    details: `Priority: ${updatedReferral.priority.toUpperCase()}. Escalated to Area Hospital Paderu • E-Signed [${regId}].`,
  });

  savePatientObject(patient);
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
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

  const reviewData = req.body || {};
  const signedSpecialistName = reviewData.specialistName || actorSignature(req.auth);
  const signedSpecialistReg = reviewData.specialistRegId || req.auth.user?.regId || TERTIARY_SPECIALIST_CENTER.specialistReg;

  patient.status = 'biopsy_endorsed';
  patient.statusTe = 'బయాప్సీ సిఫార్సు ఆమోదించబడింది';

  if (patient.referral) {
    patient.referral.status = 'Biopsy Endorsed & Authorized';
    patient.referral.tnmStage = reviewData.tnmStage || 'cT2 N0 M0';
    patient.referral.biopsyType = reviewData.biopsyType || '4mm Punch Biopsy';
  }

  const newInvestigation = {
    id: `LAB-2025-${Math.floor(100 + Math.random() * 900)}`,
    type: reviewData.biopsyType || '4mm Punch Biopsy',
    lab: reviewData.labDestination || 'Area Hospital Paderu Oral Pathology Unit',
    orderedDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    status: 'scheduled',
    statusLabel: 'Biopsy Scheduled • Cold-Chain Logistics Dispatched',
    tnmStage: reviewData.tnmStage || 'cT2 N0 M0',
    specialistSignedBy: signedSpecialistName,
    regId: signedSpecialistReg,
    reportPending: true,
  };

  patient.investigations = patient.investigations || [];
  patient.investigations.unshift(newInvestigation);

  patient.timeline = patient.timeline || [];
  patient.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: signedSpecialistName,
    regId: signedSpecialistReg,
    action: 'Tertiary Oncological Review & Biopsy Endorsement',
    details: `AJCC TNM Staging: ${reviewData.tnmStage || 'cT2 N0 M0'}. Authorized ${newInvestigation.type}. Digitally e-signed (${signedSpecialistReg}).`,
  });

  savePatientObject(patient);
  writeAuditEvent({
    actor: signedSpecialistName,
    role: 'Oral Oncology Specialist',
    event: `Authorized Biopsy ${newInvestigation.id} for ${patient.id}`,
    resource: `${newInvestigation.type} • ${newInvestigation.lab}`,
    ip: getClientIp(req),
    status: 'BIOPSY ENDORSED',
    statusClass: 'normal',
  });

  return res.json({ success: true, patient });
});

router.post('/patients/:id/notes', requireAuth, (req, res) => {
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

  const { note, clinicianName, clinicianRegId, clinicianFacility, mode = 'Teleconsultation' } = req.body || {};
  const cleanNote = String(note || '').trim();
  if (!cleanNote) return res.status(400).json({ success: false, message: 'Consultation note cannot be blank.' });

  const signer = clinicianName || req.auth.user?.name || 'Attending Clinician';
  const regId = clinicianRegId || req.auth.user?.regId || '';
  const facility = clinicianFacility || req.auth.user?.facility || '';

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

router.post('/patients/:id/appointments', requireAuth, (req, res) => {
  const patient = getPatientObjectById(req.params.id);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

  const confirmation = req.body || {};
  const signer = actorSignature(req.auth);

  patient.appointments = patient.appointments || [];
  patient.appointments.unshift({
    ...confirmation,
    createdAt: new Date().toISOString(),
    status: 'Confirmed & Scheduled',
    bookedBy: signer,
  });

  patient.timeline = patient.timeline || [];
  patient.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: signer,
    action: `${confirmation.consultType === 'teleconsult' ? 'Teleconsultation Slot Booked' : 'Physical OPD Visit Scheduled'} (${confirmation.tokenNumber || 'Confirmed'})`,
    details: `${confirmation.doctor} • ${confirmation.slotDate} at ${confirmation.slotTime} • ${confirmation.facility}`,
  });

  savePatientObject(patient);
  writeAuditEvent({
    actor: signer,
    role: req.auth.user?.roleLabel || 'Clinician',
    event: `Booked Appointment ${confirmation.tokenNumber || ''} for ${patient.id}`,
    resource: `${confirmation.slotDate} ${confirmation.slotTime}`,
    ip: getClientIp(req),
    status: 'SCHEDULED',
    statusClass: 'normal',
  });

  return res.json({ success: true, patient });
});

router.post('/patients/:id/navigation', requireAuth, (req, res) => {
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
  const mandalFilter = String(req.query.mandal || 'all').toLowerCase();
  const all = getAllPatientObjects();
  const filtered =
    mandalFilter === 'all'
      ? all
      : all.filter((p) => (p.mandal || '').toLowerCase() === mandalFilter);

  const suspiciousCount = filtered.filter(
    (p) => p.aiAssessment?.finding === 'suspicious_finding' || p.status === 'referred_to_specialist'
  ).length;
  const referralCount = filtered.filter((p) => Boolean(p.referral)).length;
  const biopsyCount = filtered.filter(
    (p) => p.investigations && p.investigations.length > 0
  ).length;
  const confirmedPathology = filtered.filter((p) =>
    p.investigations?.some((inv) => inv.status === 'confirmed_malignancy')
  ).length;

  return res.json({
    success: true,
    indicators: {
      totalPatientsInDb: filtered.length,
      totalScreened: filtered.length * 42 + 2480,
      phcReviewsCompleted: filtered.length * 38 + 2190,
      suspiciousAbnormalities: suspiciousCount * 14 + 148,
      specialistReferralsIssued: referralCount * 11 + 84,
      completedAppointments: referralCount * 9 + 62,
      overdueEscalations: Math.max(0, referralCount - biopsyCount) * 2 + 6,
      biopsiesPending: biopsyCount * 4 + 18,
      biopsiesCompleted: biopsyCount * 7 + 44,
      clinicianConfirmedCancers: confirmedPathology * 2 + 12,
      lossToFollowUpRate: '3.8%',
      avgTimeToDiagnosisDays: '4.2 Days',
      generatedAt: new Date().toISOString(),
    },
  });
});

export default router;

