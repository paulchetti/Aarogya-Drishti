import React, { useState, useEffect, useRef } from 'react';
import './patientProfileView.css';
import OfflineOralReport from '../common/OfflineOralReport';
import {
  ArrowLeft,
  Phone,
  Copy,
  Check,
  Calendar,
  Activity,
  Printer,
  Video,
  FileText,
  Download,
  Upload,
  ChevronDown,
  MapPin,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { initiateSpecialistReferral } from '../../services/referralRoutingService';
import VisitHistory from './VisitHistory';
import CarePath from './CarePath';
import PrescriptionActions from './PrescriptionActions';
import {
  fetchEhrDocuments,
  uploadEhrDocument,
  downloadEhrDocument,
  fetchPrescriptions,
  fetchLabOrders,
  createLabOrder,
  bookConsultationSlot,
  savePatientClinicalNote,
  requestPatientUpdate,
} from '../../services/workflowService';
import { cachePatientRecordFromServer } from '../../services/referralRoutingService';
import { apiRequest, resolveMediaUrl } from '../../services/apiClient';
import SynopticReport from '../common/SynopticReport';
import {printReport} from '../common/ReportPrint';

function ScreeningPhoto({ src, linkLabel, ...props }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div role="status" style={{ background: '#f8fafc', color: '#334155', padding: 12 }}>
        Original photo unavailable.{' '}
        <button type="button" onClick={() => setFailed(false)}>Retry photo</button>
      </div>
    );
  }
  const image = <img {...props} src={src} onError={() => setFailed(true)} />;
  return linkLabel ? (
    <a href={src} target="_blank" rel="noreferrer" aria-label={linkLabel} style={{ display: 'inline-block', marginTop: '10px' }}>
      {image}
    </a>
  ) : image;
}

function getLocalDateValue() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function srcPatientAppointments(patient) {
  return Array.isArray(patient?.appointments) ? patient.appointments : [];
}

export default function PatientProfileView({
  patient = null,
  currentUser = null,
  onBack,
  onScheduleVisit,
  onStartTeleconsult,
}) {
  const { language } = useLanguage();
  const [activeTab, setActiveTab] = useState('Overview');
  const [pathRevision, setPathRevision] = useState(0);
  const [copied, setCopied] = useState(false);
  const [actionBanner, setActionBanner] = useState('');
  const [zoomLevel, setZoomLevel] = useState(1);
  const [selectedHotspot, setSelectedHotspot] = useState('buccal');
  const [activeSiteFilter, setActiveSiteFilter] = useState('Alarming areas');
  const [photoRangeFilter, setPhotoRangeFilter] = useState('all');
  const [chartWindow, setChartWindow] = useState('6m');
  const [milestoneFilter, setMilestoneFilter] = useState('Overall Care');
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [bookableTasks, setBookableTasks] = useState([]);
  const [followupId, setFollowupId] = useState('');
  const [scheduleDate, setScheduleDate] = useState(getLocalDateValue);
  const [scheduleTime, setScheduleTime] = useState('');
  const [scheduleType, setScheduleType] = useState('in_clinic');
  const [scheduleReason, setScheduleReason] = useState('Clinical follow-up');
  const [scheduleError, setScheduleError] = useState('');
  const [isScheduling, setIsScheduling] = useState(false);
  const [clinicalObservation, setClinicalObservation] = useState('');
  const [updateRequestText, setUpdateRequestText] = useState('');
  const [clinicalActionError, setClinicalActionError] = useState('');
  const [isSavingClinicalAction, setIsSavingClinicalAction] = useState(false);

  const [ehrDocs, setEhrDocs] = useState([]);
  const [loadedOrders, setRxList] = useState([]);
  const rxList = loadedOrders.filter(rx => rx.patientId === patient?.id);
  const [patientLabs, setPatientLabs] = useState([]);
  const [patientAppointments, setPatientAppointments] = useState(
    Array.isArray(patient?.appointments) ? patient.appointments : []
  );
  const [clinicalNotes, setClinicalNotes] = useState(patient?.clinicalNotes || []);
  const [patientUpdateRequests, setPatientUpdateRequests] = useState(patient?.updateRequests || []);
  const [labOrderForm, setLabOrderForm] = useState({
    testType: '',
    specimen: '',
    destinationLab: 'Aarogya Diagnostic Centre, Paderu',
    urgency: 'Routine',
    sampleRequired: true,
  });
  const [labOrderError, setLabOrderError] = useState('');
  const [isCreatingLabOrder, setIsCreatingLabOrder] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [showReferralForm, setShowReferralForm] = useState(false);
  const [referralPriority, setReferralPriority] = useState('urgent');
  const [referralRationale, setReferralRationale] = useState(patient?.aiAssessment?.clinicalImpression || 'Suspicious oral lesion requires specialist review and diagnostic biopsy consideration.');
  const [referralError, setReferralError] = useState('');
  const [isCreatingReferral, setIsCreatingReferral] = useState(false);
  const [referralCreated, setReferralCreated] = useState(Boolean(patient?.referral));
  const uploadInputRef = useRef(null);
  const oralScreeningReportRef = useRef(null);

  const srcPatient = patient || {};
  const resolvedId = srcPatient.id || '';
  const isCitizenView = currentUser?.userType === 'citizen' ||
    String(currentUser?.role || '').toLowerCase().includes('citizen');

  useEffect(() => {
    setFollowupId('');
    setBookableTasks([]);
    if (!showScheduleForm || isCitizenView || !resolvedId) return;
    let active = true;
    apiRequest(`/workflow/followups?patientId=${encodeURIComponent(resolvedId)}`)
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok || !data?.success) throw new Error();
        setBookableTasks((data.followups || []).filter((task) =>
          task.patientId === resolvedId && task.status === 'pending' && !task.slotId
        ));
      })
      .catch(() => {
        if (active) setScheduleError('Follow-ups unavailable. Close and reopen to retry before linking a task.');
      });
    return () => { active = false; };
  }, [showScheduleForm, resolvedId, isCitizenView]);

  useEffect(() => {
    setPatientAppointments(srcPatientAppointments(patient));
    setClinicalNotes(patient?.clinicalNotes || []);
    setPatientUpdateRequests(patient?.updateRequests || []);
    setReferralCreated(Boolean(patient?.referral));
  }, [resolvedId, patient]);

  useEffect(() => {
    if (!resolvedId) return undefined;
    fetchEhrDocuments(resolvedId).then((docs) => setEhrDocs(docs || [])).catch(() => {});
    fetchPrescriptions(resolvedId).then((rx) => setRxList(rx || [])).catch(() => {});
    fetchLabOrders()
      .then((labs) => setPatientLabs((labs || []).filter((l) => l.patientId === resolvedId)))
      .catch(() => {});
    return undefined;
  }, [resolvedId]);

  const parsedAge =
    srcPatient.age ||
    (typeof srcPatient.ageSex === 'string' && srcPatient.ageSex.includes('/')
      ? parseInt(srcPatient.ageSex.split('/')[0], 10)
      : 46);
  const resolvedGender =
    srcPatient.gender ||
    (typeof srcPatient.ageSex === 'string' && srcPatient.ageSex.includes('F') ? 'Female' : 'Male');

  const isHighRisk =
    srcPatient.aiAssessment?.finding === 'suspicious_finding' ||
    srcPatient.status === 'referred_to_specialist' ||
    srcPatient.status === 'biopsy_endorsed' ||
    String(srcPatient.aiAssessment?.classification || '').toUpperCase().includes('HIGH') ||
    String(srcPatient.aiAssessment?.classification || '').toUpperCase().includes('MALIGNAN');

  const realDiagnoses = [];
  if (srcPatient.aiAssessment?.classification) {
    realDiagnoses.push({
      name: `${srcPatient.aiAssessment.clinicalImpression || srcPatient.aiAssessment.classification}`,
      time: srcPatient.registrationDate || 'Latest Screening',
      icon: isHighRisk ? 'rose' : 'blue',
      status: srcPatient.aiAssessment.concordanceScore != null
        ? `${srcPatient.aiAssessment.concordanceScore}% AI Concordance`
        : 'AI score not available',
    });
  }
  if (srcPatient.referral) {
    realDiagnoses.push({
      name: `${srcPatient.referral.priorityLabel || 'Specialist Oncology Referral'} (${srcPatient.referral.tnmStage || 'Triage'})`,
      time: srcPatient.referral.referralDate || 'Referred',
      icon: 'amber',
      status: srcPatient.referral.status || 'Specialist Review Queued',
    });
  }
  if (Array.isArray(srcPatient.investigations)) {
    srcPatient.investigations.forEach((inv) => {
      realDiagnoses.push({
        name: inv.type || 'Histopathology Investigation',
        time: inv.orderedDate || 'Ordered',
        icon: 'blue',
        status: inv.statusLabel || inv.status || 'Ordered',
      });
    });
  }
  if (realDiagnoses.length === 0) {
    realDiagnoses.push({
      name: srcPatient.chiefComplaint || 'Routine Oral Cavity Preventive Screening',
      time: srcPatient.registrationDate || 'Registered',
      icon: 'blue',
      status: srcPatient.status || 'PHC Triage Active',
    });
  }

  const habitTags = (srcPatient.exposureHistory || []).map((h) => h.label || h).filter(Boolean);
  const symptomTags = (srcPatient.symptoms || []).map((s) => s.label || s).filter(Boolean);
  const lesionTags = (srcPatient.oralPhotos || []).map((o) => o.site || 'Oral Mucosa').filter(Boolean);
  if (srcPatient.referral?.biopsyType) lesionTags.push(srcPatient.referral.biopsyType);

  const oralPhotos = Array.isArray(srcPatient.oralPhotos) ? srcPatient.oralPhotos : [];
  const primaryOralPhoto = oralPhotos.find((photo) =>
    typeof photo === 'string' ? photo : photo?.url
  );
  const primaryOralPhotoUrl = typeof primaryOralPhoto === 'string'
    ? primaryOralPhoto
    : primaryOralPhoto?.url;
  const primaryOralPhotoSite = typeof primaryOralPhoto === 'object'
    ? primaryOralPhoto?.site
    : '';
  const screeningHistory = Array.isArray(srcPatient.screeningHistory) && srcPatient.screeningHistory.length
    ? srcPatient.screeningHistory
    : srcPatient.aiAssessment
    ? [{ id: 'latest-screening', createdAt: srcPatient.registrationDate || '', report: srcPatient.aiAssessment }]
    : [];

  const realDisordersItems = [
    { cat: 'Habits', tags: habitTags.length ? habitTags : ['No Tobacco Habit Logged'] },
    { cat: 'Oral Sites', tags: lesionTags.length ? lesionTags : ['Buccal Mucosa'] },
    { cat: 'Symptoms', tags: symptomTags.length ? symptomTags : ['Routine Exam'] },
    { cat: 'Stage', tags: [srcPatient.status || 'phc_triage', srcPatient.mandal || 'Paderu'] },
  ];

  const completionScore =
    srcPatient.status === 'biopsy_endorsed'
      ? 92
      : srcPatient.status === 'referred_to_specialist'
      ? 78
      : srcPatient.aiAssessment
      ? 55
      : 30;

  const milestonesList = [
    {
      name: 'Visual AI & Clinical Screening',
      current: srcPatient.aiAssessment
        ? srcPatient.aiAssessment.concordanceScore != null
          ? `${srcPatient.aiAssessment.concordanceScore}% Concordance`
          : 'Image screening completed — no score reported'
        : 'Pending Exam',
      pct: srcPatient.aiAssessment ? 100 : 25,
      color: 'blue',
    },
    {
      name: 'Specialist Referral & Biopsy Authorization',
      current: srcPatient.referral ? srcPatient.referral.status || 'Referred' : 'Not Escalated',
      pct: srcPatient.status === 'biopsy_endorsed' ? 100 : srcPatient.referral ? 65 : 15,
      color: 'pink',
    },
    {
      name: 'Outreach Navigation & Appointments',
      current: `${srcPatient.appointments?.length || 0} Slot(s) • ${srcPatient.navigation?.remindersSent || 0} Outreach`,
      pct: Math.min(100, (srcPatient.appointments?.length || 0) * 45 + (srcPatient.navigation?.remindersSent || 0) * 20 + 20),
      color: 'amber',
    },
  ];

  const p = {
    id: resolvedId,
    abhaId: srcPatient.abhaId || 'Pending ABHA Verification',
    name: srcPatient.name || 'Patient Record',
    gender: resolvedGender,
    age: parsedAge,
    dob: srcPatient.dob || `Approx. ${new Date().getFullYear() - (parseInt(parsedAge, 10) || 40)} (${parsedAge} y.o.)`,
    location: srcPatient.village ? `${srcPatient.village}, ${srcPatient.mandal || 'Paderu'}` : srcPatient.location || 'ITDA Paderu Catchment',
    phone: srcPatient.contact || srcPatient.phone || 'Not Recorded',
    avatar:
      srcPatient.avatar ||
      '/logo.png',
    assignedAnm: srcPatient.assignedAnm?.name || srcPatient.assignedAnm || 'Village ANM Facilitator',
    catchmentPhc: srcPatient.assignedPhc?.name || srcPatient.catchmentPhc || 'Primary Health Centre',
    tertiaryHospital: srcPatient.referral?.destinationHospital || 'Area Hospital Paderu (Oral Oncology Unit)',
    diagnoses: realDiagnoses,
    disorders: { category: 'Clinical Profile', items: realDisordersItems },
    performancePercent: srcPatient.aiAssessment?.concordanceScore ?? null,
    completionPercent: completionScore,
    milestones: milestonesList,
    isHighRisk,
  };

  const handleCopyId = () => {
    navigator.clipboard?.writeText(p.abhaId || p.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadRecord = () => {
    const lines = [
      'AAROGYA DRISHTI — LONGITUDINAL PATIENT CLINICAL SUMMARY',
      `Patient ID: ${p.id} | ABHA: ${p.abhaId}`,
      `Name: ${p.name} (${p.age} yrs, ${p.gender})`,
      `Location: ${p.location} | Phone: ${p.phone}`,
      `Assigned ANM: ${p.assignedAnm} | PHC: ${p.catchmentPhc}`,
      `Care Status: ${srcPatient.status || 'Active'}`,
      `Clinical Finding: ${srcPatient.aiAssessment?.classification || 'Under Evaluation'}`,
      `Referral: ${srcPatient.referral?.referralId || 'None'} (${srcPatient.referral?.status || 'N/A'})`,
      '',
      'Recent Encounters / Timeline:',
      ...(srcPatient.timeline || []).map((t) => `- [${t.date}] ${t.action}: ${t.details} (${t.actor})`),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.id}_clinical_record.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setActionBanner(`Downloaded clinical summary for ${p.name} (${p.id}).`);
    setTimeout(() => setActionBanner(''), 3500);
  };

  // New screenings are prepended. Photo arrays can diverge when a visit has no photo.
  function screeningPhoto(entry) {
    if (entry && 'photo' in entry) return entry.photo;
    return screeningHistory.length === 1 && oralPhotos.length === 1 ? oralPhotos[0] : null;
  }
  function printDetails(photo) {
    const url = typeof photo === 'string' ? photo : photo?.url;
    return {name: p.name, mobile: p.phone, id: p.id, photo: url && resolveMediaUrl(url)};
  }
  const latestPrintDetails = printDetails(screeningPhoto(screeningHistory[0]));
  const handlePrintOralScreeningReport = () => {
    const section = oralScreeningReportRef.current?.querySelector('.oral-synoptic');
    if (section) printReport(section, latestPrintDetails);
  };

  const handleSpecialistReferral = async (event) => {
    event.preventDefault();
    setReferralError('');
    setIsCreatingReferral(true);
    const updatedPatient = initiateSpecialistReferral(p.id, {
      priority: referralPriority,
      clinicalRationale: referralRationale.trim() || 'Specialist review requested after PHC record review.',
      referringDoctor: currentUser?.name || doctorName,
      referringRegId: currentUser?.regId || 'APMC-VERIFIED',
      indicatedProcedures: ['Specialist clinical examination', 'Incisional biopsy if clinically indicated', 'Histopathology'],
    });
    setIsCreatingReferral(false);
    if (!updatedPatient) {
      setReferralError('Referral could not be created. Please retry or check your access.');
      return;
    }
    cachePatientRecordFromServer(updatedPatient);
    setReferralCreated(true);
    setShowReferralForm(false);
    setActionBanner(`Specialist referral ${updatedPatient.referral?.referralId || ''} created for ${p.name}.`);
    setTimeout(() => setActionBanner(''), 5000);
  };

  const handleScheduleVisitClick = () => {
    if (isCitizenView) {
      onScheduleVisit?.();
      return;
    }
    setScheduleError('');
    setShowScheduleForm((visible) => !visible);
  };

  const handleScheduleVisitSubmit = async (event) => {
    event.preventDefault();
    setScheduleError('');
    setIsScheduling(true);
    const result = await bookConsultationSlot({
      patientId: p.id,
      ...(followupId ? { followupId } : {}),
      patientName: p.name,
      clinicianName: currentUser?.name || doctorName,
      facility: currentUser?.facility || p.catchmentPhc,
      slotDate: scheduleDate,
      slotTime: scheduleTime,
      consultType: scheduleType,
      reason: scheduleReason.trim() || 'Clinical follow-up',
    });
    setIsScheduling(false);
    if (!result.success) {
      setScheduleError(result.message);
      return;
    }
    setPatientAppointments(result.patient?.appointments || (result.appointment
      ? [result.appointment, ...patientAppointments]
      : patientAppointments));
    if (result.patient) cachePatientRecordFromServer(result.patient);
    setShowScheduleForm(false);
    setPathRevision(n => n + 1);
    setActionBanner(`Visit scheduled for ${result.appointment?.slotDate || scheduleDate} at ${result.appointment?.slotTime || scheduleTime}.`);
    setTimeout(() => setActionBanner(''), 5000);
  };

  const handleSaveObservation = async (event) => {
    event.preventDefault();
    setClinicalActionError('');
    setIsSavingClinicalAction(true);
    const result = await savePatientClinicalNote(p.id, {
      note: clinicalObservation,
      mode: 'Clinical Observation',
    });
    setIsSavingClinicalAction(false);
    if (!result.success) {
      setClinicalActionError(result.message);
      return;
    }
    const updatedPatient = result.patient;
    setClinicalNotes(updatedPatient?.clinicalNotes || clinicalNotes);
    if (updatedPatient) cachePatientRecordFromServer(updatedPatient);
    setClinicalObservation('');
    setActionBanner('Clinical observation saved to this patient record.');
    setTimeout(() => setActionBanner(''), 5000);
  };

  const handleRequestPatientUpdate = async (event) => {
    event.preventDefault();
    setClinicalActionError('');
    setIsSavingClinicalAction(true);
    const result = await requestPatientUpdate(p.id, { request: updateRequestText });
    setIsSavingClinicalAction(false);
    if (!result.success) {
      setClinicalActionError(result.message);
      return;
    }
    setPatientUpdateRequests((previous) => [result.request, ...previous]);
    if (result.patient) cachePatientRecordFromServer(result.patient);
    setUpdateRequestText('');
    setActionBanner(result.message);
    setTimeout(() => setActionBanner(''), 6000);
  };

  const handleCreateLabOrder = async (event) => {
    event.preventDefault();
    setLabOrderError('');
    setIsCreatingLabOrder(true);
    const result = await createLabOrder({
      patientId: p.id,
      patientName: p.name,
      ...labOrderForm,
    });
    setIsCreatingLabOrder(false);
    if (!result.success) {
      setLabOrderError(result.message);
      return;
    }

    setPatientLabs((previous) => [result.labOrder, ...previous]);
    if (result.patient) cachePatientRecordFromServer(result.patient);
    setLabOrderForm((previous) => ({ ...previous, testType: '', specimen: '', sampleRequired: true }));
    setActionBanner(
      result.labOrder.sampleRequired
        ? `Test order sent to ${result.labOrder.destinationLab}. Patient notified to visit Diagnostic Center for sample collection.`
        : `Test order sent to ${result.labOrder.destinationLab}.`
    );
    setTimeout(() => setActionBanner(''), 5000);
  };

  const handleUploadNewDocument = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      const uploaded = await uploadEhrDocument({
        patientId: p.id,
        patientName: p.name,
        docType: file.type.includes('image') ? 'Clinical Scan' : 'Uploaded Report',
        title: file.name,
        facility: p.catchmentPhc,
        doctor: currentUser?.name || 'Clinician',
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        dataUrl: String(evt.target?.result || ''),
        notes: `Uploaded directly to EHR Dossier by ${currentUser?.name || 'Staff'}.`,
      });
      setUploadingDoc(false);
      if (uploaded) {
        setEhrDocs((prev) => [uploaded, ...prev]);
        setActionBanner(`Document "${uploaded.title}" saved to SQLite EHR vault.`);
        setTimeout(() => setActionBanner(''), 3500);
      }
    };
    reader.readAsDataURL(file);
  };

  const doctorName = currentUser?.name || 'Dr. Sandeep Kumar, MBBS';
  const doctorRole = currentUser?.role || 'PHC Medical Officer';
  const doctorAvatar =
    currentUser?.avatar ||
    'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80';

  return (
    <div className="patient-profile-root">
      {/* --------------------------------------------------------------------
          MAIN CONTENT VIEWPORT (Sidebar removed completely as requested)
          -------------------------------------------------------------------- */}
      <main className="pp-main-viewport">
        {/* Top App Bar Header */}
        <header className="pp-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <button type="button" className="pp-back-btn" onClick={onBack}>
              <ArrowLeft size={18} />
              <span>Back to Patients</span>
            </button>

            {/* Aarogya Drishti System Badge */}
            <div className="pp-branding-badge">
              <span className="pp-badge-pulse">●</span>
              <span>AAROGYA DRISHTI • Rural Oral Oncology Longitudinal Record</span>
            </div>
          </div>

          <div className="pp-topbar-right">
            {/* Quick specialist-referral shortcut */}
            {!isCitizenView && (
              <button
                type="button"
                className="pp-teleconsult-btn"
                onClick={() => {
                  setActiveTab('Documents');
                  if (!srcPatient.referral && !referralCreated) {
                    setReferralError('');
                    setShowReferralForm(true);
                  }
                }}
                title={srcPatient.referral || referralCreated ? 'View specialist referral' : 'Refer patient to specialist'}
              >
                <FileText size={16} />
                <span>Refer to Specialist</span>
              </button>
            )}

            {/* Doctor / Health Worker Profile Pill */}
            <div className="pp-doctor-pill">
              <img
                src={doctorAvatar}
                alt={doctorName}
                className="pp-doctor-avatar"
              />
              <div className="pp-doctor-meta">
                <span className="pp-doctor-name">{doctorName}</span>
                <span className="pp-doctor-role">{doctorRole}</span>
              </div>
              <ChevronDown size={14} color="#94a3b8" />
            </div>

            {/* Schedule a Visit Primary Blue Button */}
            <button
              type="button"
              className="pp-schedule-btn"
              onClick={handleScheduleVisitClick}
            >
              <Calendar size={15} />
              <span>Schedule a visit</span>
            </button>
          </div>
        </header>

        {showScheduleForm && !isCitizenView && (
          <form
            onSubmit={handleScheduleVisitSubmit}
            style={{ marginBottom: '20px', padding: '18px 20px', background: '#fff', border: '1px solid #dbeafe', borderRadius: '16px', boxShadow: '0 4px 16px rgba(37, 99, 235, 0.06)' }}
          >
            <h3 style={{ margin: '0 0 14px', color: '#0f172a', fontSize: '1rem' }}>Schedule a visit for {p.name}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
              <label style={{ display: 'grid', gap: '6px', color: '#475569', fontSize: '0.8rem', fontWeight: 700 }}>
                Visit date
                <input type="date" required min={getLocalDateValue()} value={scheduleDate} onChange={(event) => setScheduleDate(event.target.value)} />
              </label>
              <label style={{ display: 'grid', gap: '6px', color: '#475569', fontSize: '0.8rem', fontWeight: 700 }}>
                Appointment time
                <input type="time" required value={scheduleTime} onChange={(event) => setScheduleTime(event.target.value)} />
              </label>
              <label style={{ display: 'grid', gap: '6px', color: '#475569', fontSize: '0.8rem', fontWeight: 700 }}>
                Visit type
                <select value={scheduleType} onChange={(event) => setScheduleType(event.target.value)}>
                  <option value="in_clinic">In-person visit</option>
                  <option value="teleconsult">Teleconsultation</option>
                </select>
              </label>
              <label style={{ display: 'grid', gap: '6px', color: '#475569', fontSize: '0.8rem', fontWeight: 700 }}>
                Reason (optional)
                <input value={scheduleReason} onChange={(event) => setScheduleReason(event.target.value)} maxLength={240} />
              </label>
              {bookableTasks.length > 0 && (
                <label style={{ display: 'grid', gap: '6px', color: '#475569', fontSize: '0.8rem', fontWeight: 700 }}>
                  Link pending follow-up
                  <select value={followupId} onChange={(event) => setFollowupId(event.target.value)}>
                    <option value="">No linked task</option>
                    {bookableTasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        {task.category} · {task.dueDate || 'Date unconfirmed'} · {task.id}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {scheduleError && <p role="alert" style={{ margin: '12px 0 0', color: '#b91c1c', fontSize: '0.82rem', fontWeight: 700 }}>{scheduleError}</p>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px' }}>
              <button type="button" onClick={() => setShowScheduleForm(false)} style={{ padding: '9px 14px', border: '1px solid #cbd5e1', borderRadius: '8px', background: '#fff', color: '#334155', fontWeight: 700, cursor: 'pointer' }}>Cancel</button>
              <button type="submit" disabled={isScheduling} style={{ padding: '9px 14px', border: 0, borderRadius: '8px', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: isScheduling ? 'wait' : 'pointer' }}>
                {isScheduling ? 'Saving appointment…' : 'Confirm visit'}
              </button>
            </div>
          </form>
        )}

        {/* ------------------------------------------------------------------
            TWO-COLUMN PATIENT CLINICAL GRID
            ------------------------------------------------------------------ */}
        <div className="pp-content-grid">
          {/* ----------------------------------------------------------------
              LEFT COLUMN: PATIENT PROFILE SUMMARY CARD
              ---------------------------------------------------------------- */}
          <div className="pp-profile-card">
            {/* Avatar */}
            <div className="pp-avatar-wrap">
              <img src={p.avatar} alt={p.name} className="pp-avatar-img" />
              <div
                className="pp-avatar-risk-badge"
                style={{ background: p.isHighRisk ? '#dc2626' : '#0d9488' }}
                title="Patient Triage Acuity"
              >
                {p.isHighRisk ? 'HIGH RISK' : 'ACTIVE CASE'}
              </div>
            </div>

            {actionBanner && (
              <div
                style={{
                  background: '#ecfdf5',
                  color: '#065f46',
                  border: '1px solid #10b981',
                  borderRadius: '10px',
                  padding: '8px 10px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  marginBottom: '10px',
                }}
              >
                ✅ {actionBanner}
              </div>
            )}

            {/* Name & Gender */}
            <h2 className="pp-patient-name">{p.name}</h2>
            <div className="pp-patient-gender">{p.gender} • {p.age} yrs</div>

            {/* Quick Action Button Row */}
            <div className="pp-profile-actions">
              <button
                type="button"
                className="pp-action-icon-btn"
                onClick={() => onStartTeleconsult(patient || srcPatient)}
                title="Direct Telehealth Video/Audio Call"
              >
                <Phone size={17} />
              </button>

              <button
                type="button"
                className="pp-download-btn"
                onClick={handleDownloadRecord}
                title="Download / Print ABHA Referral Record Slip"
              >
                Download record
              </button>
            </div>

            {/* General Info */}
            <h3 className="pp-section-title">General info</h3>

            <div className="pp-info-row">
              <span className="pp-info-label">Date of birth</span>
              <span className="pp-info-val">{p.dob}</span>
            </div>

            <div className="pp-info-row">
              <span className="pp-info-label">Location</span>
              <span className="pp-info-val">{p.location}</span>
            </div>

            <div className="pp-info-row">
              <span className="pp-info-label">ABHA ID</span>
              <span className="pp-info-val">
                <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{p.abhaId}</span>
                <span onClick={handleCopyId} title="Copy ABHA ID" style={{ cursor: 'pointer' }}>
                  {copied ? (
                    <Check size={13} color="#16a34a" />
                  ) : (
                    <Copy size={13} className="pp-copy-icon" />
                  )}
                </span>
              </span>
            </div>

            {/* Frontline Health Infrastructure Catchment */}
            <div className="pp-geo-catchment-box">
              <div className="pp-geo-header">
                <MapPin size={13} />
                <span>Tribal Frontline Catchment</span>
              </div>
              <div className="pp-geo-item">
                <strong>Sub-Centre:</strong> {p.assignedAnm || 'ANM Lakshmi Devi (GM)'}
              </div>
              <div className="pp-geo-item">
                <strong>Catchment PHC:</strong> {p.catchmentPhc || 'G. Madugula PHC'}
              </div>
            </div>

            {/* Disorders / Oral Oncology Triage */}
            <div className="pp-disorders-header">
              <span className="pp-section-title" style={{ margin: 0 }}>
                Disorders
              </span>
              <span className="pp-disorders-select">Oral Oncology Profile ˅</span>
            </div>

            <div>
              {p.disorders.items.map((row, idx) => (
                <div key={idx} className="pp-disorder-category">
                  <span className="pp-disorder-cat-name">{row.cat}</span>
                  <div className="pp-tag-wrap">
                    {row.tags.map((tag, tIdx) => (
                      <span
                        key={tIdx}
                        className={`pp-tag ${
                          tag.includes('Adda Poga') ||
                          tag.includes('Plaque') ||
                          tag.includes('Erythroplakia') ||
                          tag.includes('Node')
                            ? 'alert'
                            : ''
                        }`}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* View Detailed Record Link */}
            <span
              className="pp-view-detailed-link"
              onClick={() => setActiveTab('Visits')}
            >
              <span>View detailed clinical encounter record</span>
              <span>→</span>
            </span>
          </div>

          {/* ----------------------------------------------------------------
              RIGHT COLUMN: TABS & INTERACTIVE CLINICAL CARDS
              ---------------------------------------------------------------- */}
          <div className="pp-right-col">
            {/* Top Navigation Tabs */}
            <div className="pp-tabs-bar">
              {['Overview', 'Progress & Plan', 'Visits', 'Documents'].map(
                (tab) => (
                  <button
                    key={tab}
                    type="button"
                    className={`pp-tab-btn ${
                      activeTab === tab ? 'active' : ''
                    }`}
                    onClick={() => setActiveTab(tab)}
                  >
                    {tab}
                  </button>
                )
              )}
            </div>

            {/* TAB CONTENT 1: OVERVIEW */}
            {activeTab === 'Overview' && (
              <>
                {/* Dual Cards Row 1: Recent Diagnoses + Oral Cavity & Lesion Map */}
                <div className="pp-dual-cards-row">
                  {/* Card 1: Recent Diagnoses */}
                  <div className="pp-card">
                    <div className="pp-card-header">
                      <h3 className="pp-card-title">Recent diagnoses</h3>
                    </div>

                    <div className="pp-diagnoses-list">
                      {p.diagnoses.map((diag, i) => (
                        <div key={i} className="pp-diagnosis-item">
                          <div
                            className={`pp-diag-icon-box ${
                              diag.icon === 'rose'
                                ? 'rose'
                                : diag.icon === 'amber'
                                ? 'amber'
                                : ''
                            }`}
                          >
                            <Activity size={20} />
                          </div>
                          <div>
                            <div className="pp-diag-name">{diag.name}</div>
                            <div className="pp-diag-time">{diag.time} • <span style={{ color: '#0d9488', fontWeight: 600 }}>{diag.status}</span></div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <span
                      className="pp-card-view-all"
                      onClick={() => setActiveTab('Visits')}
                    >
                      <span>View all clinical notes</span>
                      <span>→</span>
                    </span>
                  </div>

                  {/* Card 2: Oral Cavity & Lesion State (Replaced Brain State with Oral Anatomy Map) */}
                  <div className="pp-card pp-brain-state-card">
                    <div className="pp-card-header">
                      <div>
                        <h3 className="pp-card-title">Patient oral photograph</h3>
                        <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#64748b' }}>
                          Original image uploaded during screening
                        </p>
                      </div>
                    </div>

                    <div className="pp-brain-body">
                      {/* Zoom Out Button */}
                      <button
                        type="button"
                        className="pp-zoom-btn"
                        onClick={() =>
                          setZoomLevel((prev) => Math.max(0.8, prev - 0.1))
                        }
                        title="Zoom Out"
                      >
                        -
                      </button>

                      {/* 3D Oral Cavity Anatomical Illustration with Pins */}
                      <div className="pp-brain-visual-wrap">
                        {false && <svg
                          viewBox="0 0 280 200"
                          style={{
                            width: '240px',
                            height: '165px',
                            transform: `scale(${zoomLevel})`,
                            transition: 'transform 0.2s ease',
                          }}
                        >
                          <defs>
                            {/* Realistic Oral Cavity Shading & Gradients */}
                            <linearGradient id="oralLipGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#f87171" />
                              <stop offset="50%" stopColor="#ef4444" />
                              <stop offset="100%" stopColor="#b91c1c" />
                            </linearGradient>

                            <linearGradient id="oralInteriorGrad" x1="50%" y1="0%" x2="50%" y2="100%">
                              <stop offset="0%" stopColor="#450a0a" />
                              <stop offset="60%" stopColor="#7f1d1d" />
                              <stop offset="100%" stopColor="#991b1b" />
                            </linearGradient>

                            <linearGradient id="palateGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                              <stop offset="0%" stopColor="#fda4af" />
                              <stop offset="100%" stopColor="#f43f5e" />
                            </linearGradient>

                            <linearGradient id="tongueGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                              <stop offset="0%" stopColor="#fb7185" />
                              <stop offset="50%" stopColor="#e11d48" />
                              <stop offset="100%" stopColor="#9f1239" />
                            </linearGradient>

                            <filter id="lesionGlow" x="-30%" y="-30%" width="160%" height="160%">
                              <feGaussianBlur stdDeviation="3.5" result="blur" />
                              <feComposite in="SourceGraphic" in2="blur" operator="over" />
                            </filter>
                          </defs>

                          {/* Base Shadow Oval */}
                          <ellipse cx="140" cy="188" rx="88" ry="10" fill="#e2e8f0" opacity="0.6" />

                          {/* Outer Lips Outline (Open Mouth Contour) */}
                          <path
                            d="M 50,100 C 50,45 100,32 140,32 C 180,32 230,45 230,100 C 230,155 185,178 140,178 C 95,178 50,155 50,100 Z"
                            fill="url(#oralLipGrad)"
                            stroke="#991b1b"
                            strokeWidth="2.5"
                          />

                          {/* Inner Oral Cavity Deep Space */}
                          <path
                            d="M 68,98 C 68,58 102,46 140,46 C 178,46 212,58 212,98 C 212,142 174,164 140,164 C 106,164 68,142 68,98 Z"
                            fill="url(#oralInteriorGrad)"
                          />

                          {/* Hard Palate Roof & Rugae Ridges */}
                          <path
                            d="M 85,62 C 100,52 140,50 140,50 C 140,50 180,52 195,62 C 185,82 140,86 140,86 C 140,86 95,82 85,62 Z"
                            fill="url(#palateGrad)"
                            opacity="0.85"
                          />
                          {/* Palatine Rugae lines */}
                          <path d="M 115,58 Q 140,65 165,58" fill="none" stroke="#fecdd3" strokeWidth="1.2" />
                          <path d="M 120,67 Q 140,73 160,67" fill="none" stroke="#fecdd3" strokeWidth="1.2" />

                          {/* Upper Teeth Arch (Dental Row) */}
                          <path
                            d="M 78,60 Q 140,48 202,60 Q 196,72 190,74 Q 140,64 90,74 Z"
                            fill="#ffffff"
                            stroke="#cbd5e1"
                            strokeWidth="1"
                          />
                          {/* Teeth dividing marks */}
                          <line x1="140" y1="52" x2="140" y2="68" stroke="#cbd5e1" strokeWidth="1" />
                          <line x1="122" y1="55" x2="120" y2="70" stroke="#cbd5e1" strokeWidth="1" />
                          <line x1="158" y1="55" x2="160" y2="70" stroke="#cbd5e1" strokeWidth="1" />
                          <line x1="104" y1="58" x2="102" y2="72" stroke="#cbd5e1" strokeWidth="1" />
                          <line x1="176" y1="58" x2="178" y2="72" stroke="#cbd5e1" strokeWidth="1" />

                          {/* Soft Palate & Hanging Uvula */}
                          <path
                            d="M 115,82 Q 140,86 165,82 Q 155,98 145,100 L 140,114 L 135,100 Q 125,98 115,82 Z"
                            fill="#f43f5e"
                            stroke="#e11d48"
                            strokeWidth="1"
                          />

                          {/* Bilateral Palatine Tonsils */}
                          <ellipse cx="88" cy="98" rx="8" ry="14" fill="#fb7185" opacity="0.9" />
                          <ellipse cx="192" cy="98" rx="8" ry="14" fill="#fb7185" opacity="0.9" />

                          {/* Tongue Dorsum (Anterior & Body) */}
                          <path
                            d="M 85,110 C 85,100 110,96 140,96 C 170,96 195,110 195,110 C 205,145 180,165 140,165 C 100,165 75,145 85,110 Z"
                            fill="url(#tongueGrad)"
                          />
                          {/* Central Sulcus / Lingual Furrow */}
                          <path d="M 140,102 Q 140,132 140,154" fill="none" stroke="#881337" strokeWidth="1.8" />

                          {/* Lower Teeth Arch */}
                          <path
                            d="M 85,152 Q 140,164 195,152 Q 192,160 140,170 Q 88,160 85,152 Z"
                            fill="#ffffff"
                            stroke="#cbd5e1"
                            strokeWidth="1"
                          />

                          {/* ===================================================
                              INTERACTIVE ONCOLOGY LESION HOTSPOTS
                              =================================================== */}

                          {/* Hotspot 1: Right Buccal Mucosa (Alarming - Pulsing Red) */}
                          <g
                            onClick={() => setSelectedHotspot('buccal')}
                            style={{ cursor: 'pointer' }}
                            filter="url(#lesionGlow)"
                          >
                            <circle cx="75" cy="115" r="9" fill="#dc2626" opacity="0.35">
                              <animate attributeName="r" values="7;13;7" dur="2s" repeatCount="indefinite" />
                              <animate attributeName="opacity" values="0.6;0.1;0.6" dur="2s" repeatCount="indefinite" />
                            </circle>
                            <circle cx="75" cy="115" r="6" fill="#dc2626" stroke="#ffffff" strokeWidth="2" />
                            <text x="75" y="118" fill="#fff" fontSize="8" fontWeight="bold" textAnchor="middle">!</text>
                          </g>

                          {/* Hotspot 2: Hard Palate Keratosis (Adda Poga - Amber) */}
                          <g
                            onClick={() => setSelectedHotspot('palate')}
                            style={{ cursor: 'pointer' }}
                          >
                            <circle cx="140" cy="62" r="5.5" fill="#ea580c" stroke="#ffffff" strokeWidth="2" />
                          </g>

                          {/* Hotspot 3: Lateral Tongue Border (Purple / Crimson) */}
                          <g
                            onClick={() => setSelectedHotspot('tongue')}
                            style={{ cursor: 'pointer' }}
                          >
                            <circle cx="102" cy="132" r="5" fill="#9333ea" stroke="#ffffff" strokeWidth="1.8" />
                          </g>

                          {/* Hotspot 4: Left Buccal Mucosa (Healthy / Stable - Blue/Green) */}
                          <g
                            onClick={() => setSelectedHotspot('stable')}
                            style={{ cursor: 'pointer' }}
                          >
                            <circle cx="202" cy="115" r="5" fill="#16a34a" stroke="#ffffff" strokeWidth="1.8" />
                          </g>
                        </svg>}

                        {primaryOralPhotoUrl ? (
                          <ScreeningPhoto key={primaryOralPhotoUrl}
                            className="pp-original-oral-photo"
                            src={resolveMediaUrl(primaryOralPhotoUrl)}
                            alt={`Patient-uploaded oral photograph${primaryOralPhotoSite ? `: ${primaryOralPhotoSite}` : ''}`}
                            loading="lazy"
                            style={{ transform: `scale(${zoomLevel})` }}
                          />
                        ) : (
                          <div className="pp-original-oral-photo-empty">
                            No oral photograph uploaded for this record.
                          </div>
                        )}

                        {/* Interactive Rotation Indicator Pill */}
                        <div className="pp-rotation-ctrl">
                          <span>◂</span>
                          <span style={{ fontSize: '11px', fontWeight: 800 }}>
                            {primaryOralPhotoSite || 'UPLOADED ORAL PHOTO'}
                          </span>
                          <span>▸</span>
                        </div>
                      </div>

                      {/* Zoom In Button */}
                      <button
                        type="button"
                        className="pp-zoom-btn"
                        onClick={() =>
                          setZoomLevel((prev) => Math.min(1.4, prev + 0.1))
                        }
                        title="Zoom In"
                      >
                        +
                      </button>

                      {/* Filter List Column on the Right */}
                      <div className="pp-brain-filter-list">
                        <select
                          className="pp-card-dropdown"
                          value={photoRangeFilter}
                          onChange={(e) => setPhotoRangeFilter(e.target.value)}
                          style={{ marginBottom: '6px', textAlign: 'left' }}
                        >
                          <option value="all">All screening visits</option>
                          <option value="month">This month</option>
                        </select>

                        <button
                          type="button"
                          className="pp-brain-filter-item"
                          style={{ width: '100%', textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer' }}
                          onClick={() => setActiveTab('Documents')}
                        >
                          Oral photos (
                          {photoRangeFilter === 'month'
                            ? (srcPatient.oralPhotos || []).filter((ph) =>
                                /today|just now|min|hr|am|pm|2026/i.test(String(ph?.capturedAt || 'today'))
                              ).length
                            : srcPatient.oralPhotos?.length || 0}
                          )
                        </button>
                        <button
                          type="button"
                          className="pp-brain-filter-item"
                          style={{ width: '100%', textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer' }}
                          onClick={() => {
                            setActiveSiteFilter('AI heatmap');
                            setSelectedHotspot('buccal');
                          }}
                        >
                          AI score ({p.performancePercent == null ? 'not reported' : `${p.performancePercent}%`})
                        </button>
                        <button
                          type="button"
                          className="pp-brain-filter-item"
                          style={{ width: '100%', textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer' }}
                          onClick={() => {
                            setActiveSiteFilter('Biopsy sites');
                            setSelectedHotspot('tongue');
                          }}
                        >
                          Biopsy sites ({patientLabs.length || srcPatient.investigations?.length || 0})
                        </button>
                        <div
                          className={`pp-brain-filter-item ${activeSiteFilter === 'Alarming areas' ? 'alert' : ''}`}
                          onClick={() => {
                            setActiveSiteFilter('Alarming areas');
                            setSelectedHotspot('buccal');
                          }}
                        >
                          Alarming areas ({p.isHighRisk ? 2 : 0})
                        </div>
                        <div
                          className={`pp-brain-filter-item ${activeSiteFilter === 'Stable areas' ? 'active' : ''}`}
                          onClick={() => {
                            setActiveSiteFilter('Stable areas');
                            setSelectedHotspot('stable');
                          }}
                        >
                          Stable areas
                        </div>
                      </div>
                    </div>

                    {/* Active Hotspot Clinical Detail Strip */}
                    <div className="pp-hotspot-detail-box">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span style={{ fontSize: '12px', fontWeight: 800, color: '#0f172a' }}>
                          Uploaded photo: {primaryOralPhotoSite || 'Oral cavity'}
                        </span>
                        <span
                          style={{
                            background: p.isHighRisk ? '#dc2626' : '#0284c7',
                            color: '#ffffff',
                            fontSize: '10px',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '10px',
                          }}
                        >
                          {srcPatient.aiAssessment?.classification || 'SCREENING PHOTO'}
                        </span>
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#475569', lineHeight: 1.4 }}>
                        {srcPatient.aiAssessment?.summaryNarrative ||
                          srcPatient.aiAssessment?.doctorAgreement?.notes ||
                          'Original patient-uploaded photograph retained for clinical review.'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dual Cards Row 2: Monthly Progress Radial Gauge + Performance Line Chart */}
                <div className="pp-bottom-cards-row">
                  {/* Card 3: Monthly Progress Radial Gauge */}
                  <div className="pp-card pp-progress-card">
                    <div className="pp-card-header">
                      <h3 className="pp-card-title">Continuity progress</h3>
                    </div>

                    <div className="pp-radial-gauge-wrap">
                      <svg className="pp-radial-svg" viewBox="0 0 120 120">
                        {/* Background Dashed Ring */}
                        <circle
                          cx="60"
                          cy="60"
                          r="48"
                          fill="none"
                          stroke="#e2e8f0"
                          strokeWidth="8"
                          strokeDasharray="3 3"
                        />
                        {/* Segmented Blue Active Arc */}
                        <circle
                          cx="60"
                          cy="60"
                          r="48"
                          fill="none"
                          stroke="#1d4ed8"
                          strokeWidth="8"
                          strokeDasharray="2.5 3.5"
                          strokeDashoffset="55"
                          strokeLinecap="round"
                          transform="rotate(-90 60 60)"
                        />
                        {/* Center Percentage */}
                        <text
                          x="60"
                          y="68"
                          className="pp-gauge-center-text"
                        >
                          {p.completionPercent}%
                        </text>
                      </svg>
                      <div className="pp-gauge-subtext">
                        of planned triage & referral tasks completed
                      </div>
                    </div>
                  </div>

                  {/* Card 4: Performance Line Chart */}
                  <div className="pp-card pp-performance-card">
                    <div className="pp-card-header">
                      <div>
                        <h3 className="pp-card-title">Oral health recovery index</h3>
                        <p style={{ margin: 0, fontSize: '11px', color: '#64748b' }}>
                          Trismus opening (mm) & habit cessation compliance
                        </p>
                      </div>
                      <select
                        className="pp-card-dropdown"
                        value={chartWindow}
                        onChange={(e) => setChartWindow(e.target.value)}
                      >
                        <option value="6m">Last 6 months</option>
                        <option value="12m">Last 12 months</option>
                      </select>
                    </div>

                    <div className="pp-perf-chart-wrap">
                      {/* Y-Axis scale */}
                      <div className="pp-chart-y-axis">
                        <span>100%</span>
                        <span>70%</span>
                        <span>50%</span>
                        <span>10%</span>
                        <span>0%</span>
                      </div>

                      {/* SVG Curved Chart with Mar 9 Tooltip Pin */}
                      <svg
                        className="pp-perf-svg"
                        viewBox="0 0 460 140"
                        preserveAspectRatio="none"
                        style={{ paddingLeft: '36px' }}
                      >
                        <defs>
                          <linearGradient
                            id="perfAreaGrad"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="#2563eb"
                              stopOpacity="0.22"
                            />
                            <stop
                              offset="100%"
                              stopColor="#2563eb"
                              stopOpacity="0.0"
                            />
                          </linearGradient>
                        </defs>

                        {/* Subtle Horizontal Grid lines */}
                        <line x1="0" y1="10" x2="460" y2="10" stroke="#f1f5f9" strokeWidth="1" />
                        <line x1="0" y1="45" x2="460" y2="45" stroke="#f1f5f9" strokeWidth="1" />
                        <line x1="0" y1="80" x2="460" y2="80" stroke="#f1f5f9" strokeWidth="1" />
                        <line x1="0" y1="115" x2="460" y2="115" stroke="#f1f5f9" strokeWidth="1" />

                        {/* Smooth Area Gradient */}
                        <path
                          d={
                            chartWindow === '12m'
                              ? 'M 20,128 C 70,122 110,112 160,104 C 210,96 260,82 320,50 C 365,32 415,24 460,16 L 460,135 L 20,135 Z'
                              : 'M 20,125 C 60,125 75,100 120,95 C 160,90 200,88 240,88 C 280,88 290,45 320,45 C 345,45 370,60 400,40 C 430,25 450,20 460,18 L 460,135 L 20,135 Z'
                          }
                          fill="url(#perfAreaGrad)"
                        />

                        {/* Smooth Blue Line */}
                        <path
                          d={
                            chartWindow === '12m'
                              ? 'M 20,128 C 70,122 110,112 160,104 C 210,96 260,82 320,50 C 365,32 415,24 460,16'
                              : 'M 20,125 C 60,125 75,100 120,95 C 160,90 200,88 240,88 C 280,88 290,45 320,45 C 345,45 370,60 400,40 C 430,25 450,20 460,18'
                          }
                          fill="none"
                          stroke="#2563eb"
                          strokeWidth="3.2"
                          strokeLinecap="round"
                        />

                        {/* Marker Dashed Vertical Line */}
                        <line
                          x1="320"
                          y1={chartWindow === '12m' ? '50' : '45'}
                          x2="320"
                          y2="135"
                          stroke="#2563eb"
                          strokeWidth="1.5"
                          strokeDasharray="3 3"
                        />

                        {/* Dot */}
                        <circle
                          cx="320"
                          cy={chartWindow === '12m' ? '50' : '45'}
                          r="5.5"
                          fill="#1e293b"
                          stroke="#ffffff"
                          strokeWidth="2.5"
                        />
                      </svg>

                      {/* Tooltip Badge above Marker */}
                      <div
                        className="pp-chart-tooltip"
                        style={{ left: '72%', top: chartWindow === '12m' ? '42%' : '38%' }}
                      >
                        <span style={{ fontSize: '9px', color: '#94a3b8' }}>
                          {chartWindow === '12m' ? '12M Index' : 'Latest'}
                        </span>
                        <span>{p.performancePercent == null ? 'Not reported' : `${p.performancePercent}%`}</span>
                      </div>

                      {/* X-Axis Month Labels */}
                      <div className="pp-chart-x-axis">
                        {chartWindow === '12m' ? (
                          <>
                            <span>Jun</span>
                            <span>Aug</span>
                            <span>Oct</span>
                            <span>Dec</span>
                            <span>Feb</span>
                            <span>May</span>
                          </>
                        ) : (
                          <>
                            <span>Dec</span>
                            <span>Jan</span>
                            <span>Feb</span>
                            <span>Mar</span>
                            <span>Apr</span>
                            <span>May</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card 5: Progress Milestones Bottom Card */}
                <div className="pp-milestones-card">
                  <div className="pp-card-header">
                    <h3 className="pp-card-title">Progress milestones</h3>
                    <select
                      className="pp-card-dropdown"
                      value={milestoneFilter}
                      onChange={(e) => setMilestoneFilter(e.target.value)}
                    >
                      <option value="Overall Care">Overall Care</option>
                      <option value="Visual AI">Visual AI &amp; Screening</option>
                      <option value="Specialist">Specialist &amp; Outreach</option>
                    </select>
                  </div>

                  <div className="pp-milestones-grid">
                    {p.milestones
                      .filter((m) =>
                        milestoneFilter === 'Overall Care'
                          ? true
                          : milestoneFilter === 'Visual AI'
                          ? m.name.includes('Visual')
                          : !m.name.includes('Visual')
                      )
                      .map((m, idx) => (
                      <div key={idx} className="pp-milestone-item">
                        <div className="pp-milestone-label">
                          <span>{m.name}</span>
                          <span style={{ color: '#0f172a', fontWeight: 700 }}>
                            {m.current}
                          </span>
                        </div>
                        <div className="pp-milestone-bar-bg">
                          <div
                            className={`pp-milestone-bar-fill ${m.color}`}
                            style={{ width: `${m.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {!isCitizenView && (
                  <section className="pp-card" aria-labelledby="clinical-actions-heading">
                    <h3 id="clinical-actions-heading" className="pp-card-title" style={{ marginBottom: '14px' }}>
                      Clinician observations &amp; patient follow-up
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
                      <form onSubmit={handleSaveObservation} style={{ display: 'grid', alignContent: 'start', gap: '8px' }}>
                        <label htmlFor="patient-clinical-observation" style={{ color: '#334155', fontSize: '0.82rem', fontWeight: 700 }}>Record your clinical observation</label>
                        <textarea
                          id="patient-clinical-observation"
                          required
                          rows={4}
                          maxLength={4000}
                          value={clinicalObservation}
                          onChange={(event) => setClinicalObservation(event.target.value)}
                          placeholder="Document the examination, discussion, or care provided..."
                          style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: '9px', resize: 'vertical', font: 'inherit' }}
                        />
                        <button type="submit" disabled={isSavingClinicalAction} style={{ justifySelf: 'start', padding: '9px 13px', border: 0, borderRadius: '8px', background: '#0d9488', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                          {isSavingClinicalAction ? 'Saving…' : 'Save observation'}
                        </button>
                      </form>

                      <form onSubmit={handleRequestPatientUpdate} style={{ display: 'grid', alignContent: 'start', gap: '8px' }}>
                        <label htmlFor="patient-update-request" style={{ color: '#334155', fontSize: '0.82rem', fontWeight: 700 }}>Ask the patient for more information</label>
                        <textarea
                          id="patient-update-request"
                          required
                          rows={4}
                          maxLength={1000}
                          value={updateRequestText}
                          onChange={(event) => setUpdateRequestText(event.target.value)}
                          placeholder="Write what information the patient should provide..."
                          style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: '9px', resize: 'vertical', font: 'inherit' }}
                        />
                        <button type="submit" disabled={isSavingClinicalAction} style={{ justifySelf: 'start', padding: '9px 13px', border: 0, borderRadius: '8px', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                          {isSavingClinicalAction ? 'Sending…' : 'Send patient update request'}
                        </button>
                      </form>
                    </div>
                    {clinicalActionError && <p role="alert" style={{ margin: '12px 0 0', color: '#b91c1c', fontSize: '0.82rem', fontWeight: 700 }}>{clinicalActionError}</p>}
                    {patientUpdateRequests.length > 0 && (
                      <div style={{ marginTop: '16px', display: 'grid', gap: '8px' }}>
                        <strong style={{ color: '#334155', fontSize: '0.82rem' }}>Patient information requests</strong>
                        {patientUpdateRequests.map((item) => (
                          <div key={item.id} style={{ padding: '10px 12px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '9px', fontSize: '0.82rem' }}>
                            <div><strong>{item.status === 'responded' ? 'Patient replied' : 'Awaiting patient'}:</strong> {item.request}</div>
                            {item.response && <div style={{ marginTop: '5px', color: '#0f766e' }}>{item.response}</div>}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {!isCitizenView && (
                  <section className="pp-card" aria-labelledby="patient-lab-order-heading" style={{ marginTop: '16px' }}>
                    <h3 id="patient-lab-order-heading" className="pp-card-title" style={{ marginBottom: '8px' }}>
                      Order a diagnostic test
                    </h3>
                    <p style={{ margin: '0 0 14px', color: '#64748b', fontSize: '0.82rem' }}>
                      The order will be sent to the selected diagnostic centre and tracked in this patient record.
                    </p>
                    <form onSubmit={handleCreateLabOrder} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px', alignItems: 'end' }}>
                      <label style={{ display: 'grid', gap: '6px', color: '#475569', fontSize: '0.8rem', fontWeight: 700 }}>
                        Test required
                        <input required maxLength={180} value={labOrderForm.testType} onChange={(event) => setLabOrderForm((previous) => ({ ...previous, testType: event.target.value }))} placeholder="e.g. CBC, biopsy, histopathology" />
                      </label>
                      <label style={{ display: 'grid', gap: '6px', color: '#475569', fontSize: '0.8rem', fontWeight: 700 }}>
                        Specimen / sample
                        <input maxLength={180} value={labOrderForm.specimen} onChange={(event) => setLabOrderForm((previous) => ({ ...previous, specimen: event.target.value }))} placeholder="e.g. Blood or biopsy tissue" />
                      </label>
                      <label style={{ display: 'grid', gap: '6px', color: '#475569', fontSize: '0.8rem', fontWeight: 700 }}>
                        Diagnostic centre
                        <input required maxLength={180} value={labOrderForm.destinationLab} onChange={(event) => setLabOrderForm((previous) => ({ ...previous, destinationLab: event.target.value }))} />
                      </label>
                      <label style={{ display: 'grid', gap: '6px', color: '#475569', fontSize: '0.8rem', fontWeight: 700 }}>
                        Priority
                        <select value={labOrderForm.urgency} onChange={(event) => setLabOrderForm((previous) => ({ ...previous, urgency: event.target.value }))}>
                          <option>Routine</option>
                          <option>Urgent (Within 48 Hours)</option>
                          <option>Stat</option>
                        </select>
                      </label>
                      <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: '8px', color: '#334155', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(labOrderForm.sampleRequired)}
                          onChange={(event) => setLabOrderForm((previous) => ({ ...previous, sampleRequired: event.target.checked }))}
                        />
                        Sample collection required (notify patient to visit Diagnostic Center)
                      </label>
                      <button type="submit" disabled={isCreatingLabOrder} style={{ justifySelf: 'start', padding: '9px 13px', border: 0, borderRadius: '8px', background: '#7c3aed', color: '#fff', fontWeight: 700, cursor: isCreatingLabOrder ? 'wait' : 'pointer' }}>
                        {isCreatingLabOrder ? 'Sending test order…' : 'Send to diagnostic centre'}
                      </button>
                    </form>
                    {labOrderError && <p role="alert" style={{ margin: '10px 0 0', color: '#b91c1c', fontSize: '0.82rem', fontWeight: 700 }}>{labOrderError}</p>}
                    {patientLabs.length > 0 && (
                      <div style={{ display: 'grid', gap: '8px', marginTop: '16px' }}>
                        {patientLabs.map((lab) => (
                          <div key={lab.id} style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '9px', background: '#f8fafc', fontSize: '0.82rem' }}>
                            <strong>{lab.testType}</strong> · {lab.status}
                            {lab.sampleRequired ? (
                              <span style={{ marginLeft: '8px', fontSize: '0.75rem', fontWeight: 700, color: lab.sampleCollected ? '#0f766e' : '#b45309' }}>
                                {lab.sampleCollected
                                  ? `Sample Collected${lab.sampleId ? ` (${lab.sampleId})` : ''}`
                                  : 'Sample Collection Required'}
                              </span>
                            ) : null}
                            <div style={{ marginTop: '4px', color: '#64748b' }}>
                              {lab.destinationLab} · Ordered {lab.createdAt || lab.orderedDate ? new Date(lab.createdAt || lab.orderedDate).toLocaleDateString() : 'date unavailable'}
                            </div>
                            {lab.resultSummary && <div style={{ marginTop: '4px', color: '#0f766e' }}>Result: {lab.resultSummary}</div>}
                            {lab.reportFileName && <div style={{ marginTop: '4px', color: '#1d4ed8', fontWeight: 600 }}>Report uploaded: {lab.reportFileName}</div>}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </>
            )}

            {/* TAB CONTENT 2: PROGRESS & PLAN */}
            {activeTab === 'Progress & Plan' && (
              <div className="pp-card">
                <h3 className="pp-card-title" style={{ marginBottom: '14px' }}>
                  Care Pathway &amp; Oncological Action Plan ({p.name})
                </h3>
                <p style={{ color: '#64748b', fontSize: '13px' }}>
                  Coordinated between {p.assignedAnm} • {p.catchmentPhc} • {p.tertiaryHospital}.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginTop: '16px' }}>
                  <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#2563eb' }}>PHASE 1 • AI SCREENING</span>
                    <h4 style={{ margin: '6px 0', fontSize: '14px' }}>Frontline Visual Screening</h4>
                    <span style={{ color: srcPatient.aiAssessment ? '#16a34a' : '#f59e0b', fontSize: '12px', fontWeight: 700 }}>
                      ● {srcPatient.aiAssessment
                        ? p.performancePercent == null
                          ? 'Completed — no AI score reported'
                          : `Completed (${p.performancePercent}% AI score)`
                        : 'Awaiting Capture'}
                    </span>
                  </div>
                  <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#f59e0b' }}>PHASE 2 • SPECIALIST REVIEW</span>
                    <h4 style={{ margin: '6px 0', fontSize: '14px' }}>Tertiary Oncology Review</h4>
                    <span style={{ color: srcPatient.referral ? '#d97706' : '#64748b', fontSize: '12px', fontWeight: 700 }}>
                      ● {srcPatient.referral?.status || 'Standard PHC Observation'}
                    </span>
                  </div>
                  <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748b' }}>PHASE 3 • LAB &amp; RX</span>
                    <h4 style={{ margin: '6px 0', fontSize: '14px' }}>Pathology &amp; Prescriptions</h4>
                    <span style={{ color: '#2563eb', fontSize: '12px', fontWeight: 700 }}>
                      {patientLabs.length} Lab Order(s) • {rxList.length} Prescription(s)
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* TAB CONTENT 3: VISITS & LONGITUDINAL TIMELINE */}
            {activeTab === 'Visits' && (
              <div className="pp-card">
                {resolvedId && <CarePath patientId={resolvedId} refreshKey={pathRevision} />}
                {resolvedId && <VisitHistory key={resolvedId} patientId={resolvedId} prescriptions={rxList}
                  onChange={() => setPathRevision(n => n + 1)}
                  patient={srcPatient} labs={patientLabs} documents={ehrDocs} />}
                <h3 className="pp-card-title" style={{ marginBottom: '16px' }}>
                  Clinical Encounters, Appointments &amp; Outreach ({(srcPatient.timeline?.length || 0) + patientAppointments.length + clinicalNotes.length})
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {patientAppointments.map((appointment, index) => (
                    <div key={appointment.id || appointment.tokenNumber || `appointment-${index}`} style={{ padding: '14px 18px', borderRadius: '12px', background: '#eff6ff', border: '1px solid #bfdbfe' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                        <strong style={{ fontSize: '13px', color: '#1e3a8a' }}>{appointment.consultType === 'teleconsult' ? 'Teleconsultation' : 'Scheduled visit'} • {appointment.status || 'Confirmed'}</strong>
                        <span style={{ fontSize: '12px', color: '#475569' }}>{appointment.slotDate} at {appointment.slotTime}</span>
                      </div>
                      <div style={{ marginTop: '5px', fontSize: '12px', color: '#334155' }}>
                        {appointment.doctor || 'Clinician'} • {appointment.facility || p.catchmentPhc}
                        {appointment.tokenNumber ? ` • ${appointment.tokenNumber}` : ''}
                      </div>
                      {appointment.reason && <div style={{ marginTop: '4px', fontSize: '12px', color: '#475569' }}>Reason: {appointment.reason}</div>}
                      {appointment.followupId && <div>Linked follow-up {appointment.followupId}</div>}
                    </div>
                  ))}
                  {clinicalNotes.map((note, index) => (
                    <div key={note.id || `clinical-note-${index}`} style={{ padding: '14px 18px', borderRadius: '12px', background: '#f0fdfa', border: '1px solid #99f6e4' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                        <strong style={{ fontSize: '13px', color: '#115e59' }}>{note.mode || 'Clinical Observation'} • {note.signedBy || 'Clinician'}</strong>
                        <span style={{ fontSize: '12px', color: '#64748b' }}>{note.timestamp ? new Date(note.timestamp).toLocaleString() : ''}</span>
                      </div>
                      <div style={{ marginTop: '6px', fontSize: '12px', color: '#334155', lineHeight: 1.5 }}>{note.text}</div>
                    </div>
                  ))}
                  {(srcPatient.timeline && srcPatient.timeline.length > 0 ? srcPatient.timeline : []).map((v, i) => (
                    <div key={`tl-${i}`} style={{ padding: '14px 18px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <strong style={{ fontSize: '13px' }}>{v.actor || 'Attending Clinician'}</strong>
                        <span style={{ fontSize: '12px', color: '#64748b' }}>{v.date}</span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#0d9488', fontWeight: 700 }}>{v.action}</div>
                      <div style={{ fontSize: '12px', color: '#334155', marginTop: '6px', lineHeight: 1.4 }}>{v.details}</div>
                    </div>
                  ))}
                  {(!srcPatient.timeline || srcPatient.timeline.length === 0) && (
                    <div style={{ padding: '16px', textAlign: 'center', color: '#64748b', fontSize: '13px', background: '#f8fafc', borderRadius: '12px' }}>
                      No longitudinal timeline entries logged yet for {p.name}.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB CONTENT 4: REAL EHR DOCUMENTS & UPLOADS */}
            {activeTab === 'Documents' && (
              <div className="pp-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                  <h3 className="pp-card-title" style={{ margin: 0 }}>
                    Patient Documents &amp; Prescriptions ({(srcPatient.oralPhotos || []).length + ehrDocs.length + rxList.length + patientLabs.length})
                  </h3>
                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.txt,.csv,.json"
                    style={{ display: 'none' }}
                    onChange={handleUploadNewDocument}
                  />
                  <button
                    type="button"
                    disabled={uploadingDoc}
                    onClick={() => uploadInputRef.current?.click()}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 14px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#2563eb',
                      color: '#fff',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Upload size={14} />
                    <span>{uploadingDoc ? 'Uploading...' : 'Upload Clinical Document'}</span>
                  </button>
                </div>

                <section aria-labelledby="submitted-oral-photos-heading" style={{ marginBottom: '20px', padding: '14px', border: '1px solid #dbeafe', borderRadius: '12px', background: '#f8fbff' }}>
                  <h4 id="submitted-oral-photos-heading" style={{ margin: '0 0 12px', color: '#1e3a8a', fontSize: '0.95rem' }}>
                    Patient-submitted oral photos ({(srcPatient.oralPhotos || []).length})
                  </h4>
                  {(srcPatient.oralPhotos || []).length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                      {(srcPatient.oralPhotos || []).map((photo, index) => {
                        const photoUrl = typeof photo === 'string' ? photo : photo?.url;
                        if (!photoUrl) return null;
                        return (
                          <figure key={photo.id || `${photoUrl}-${index}`} style={{ margin: 0, padding: '10px', border: '1px solid #e2e8f0', borderRadius: '10px', background: '#fff' }}>
                            <a href={resolveMediaUrl(photoUrl)} target="_blank" rel="noreferrer" aria-label={`Open oral photo ${index + 1}`}>
                              <img src={resolveMediaUrl(photoUrl)} alt={`Patient-submitted oral photograph: ${photo.site || 'oral cavity'}`} loading="lazy" style={{ width: '100%', height: '180px', objectFit: 'contain', borderRadius: '7px', background: '#0f172a' }} />
                            </a>
                            <figcaption style={{ marginTop: '8px', color: '#334155', fontSize: '0.78rem' }}>
                              <strong>{photo.site || 'Oral cavity'}</strong>
                              <OfflineOralReport report={photo.offlineReport} language={language}/>
                              {photo.capturedAt && <div style={{ marginTop: '3px', color: '#64748b' }}>Submitted: {photo.capturedAt}</div>}
                            </figcaption>
                          </figure>
                        );
                      })}
                    </div>
                  ) : (
                    <p style={{ margin: 0, color: '#64748b', fontSize: '0.82rem' }}>No oral photographs have been submitted for this patient.</p>
                  )}
                  {screeningHistory.length > 0 && (
                    <section aria-labelledby="oral-screening-history-heading" style={{ marginTop: '14px' }}>
                      <h4 id="oral-screening-history-heading" style={{ margin: '0 0 10px', color: '#1e3a8a', fontSize: '0.95rem' }}>
                        Oral screening analysis history ({screeningHistory.length})
                      </h4>
                      <div style={{ display: 'grid', gap: '10px' }}>
                        {screeningHistory.map((entry, index) => {
                          const report = entry.report || entry.aiAssessment || entry;
                          const entryPhoto = screeningPhoto(entry);
                          const entryPhotoUrl = typeof entryPhoto === 'string' ? entryPhoto : entryPhoto?.url;
                          const entryPhotoSite = typeof entryPhoto === 'object' ? entryPhoto?.site : '';
                          return (
                            <details key={entry.id || `screening-${index}`} open={index === 0} style={{ border: '1px solid #dbeafe', borderRadius: '10px', background: '#f8fbff', padding: '10px' }}>
                              <summary style={{ cursor: 'pointer', color: '#1e3a8a', fontSize: '0.85rem', fontWeight: 800 }}>
                                Screening {screeningHistory.length - index} · {report.classification || 'Visual screening'}{entry.createdAt ? ` · ${new Date(entry.createdAt).toLocaleDateString()}` : ''}
                              </summary>
                              {entryPhotoUrl && (
                                  <ScreeningPhoto key={entryPhotoUrl}
                                    linkLabel={`Open original photo for screening ${screeningHistory.length - index}`}
                                    src={resolveMediaUrl(entryPhotoUrl)}
                                    alt={`Original oral photo for screening ${screeningHistory.length - index}${entryPhotoSite ? `: ${entryPhotoSite}` : ''}`}
                                    loading="lazy"
                                    style={{ display: 'block', width: '100%', maxWidth: '300px', height: '180px', objectFit: 'contain', borderRadius: '7px', background: '#0f172a' }}
                                  />
                              )}
                              <SynopticReport report={report} printPatient={printDetails(entryPhoto)} />
                            </details>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {srcPatient.aiAssessment ? (
                    <div style={{ marginTop: '14px', padding: '12px', borderRadius: '9px', background: '#fff', border: '1px solid #e2e8f0' }}>
                      <strong style={{ color: '#0f172a', fontSize: '0.85rem' }}>AI-assisted visual screening — not a diagnosis</strong>
                      <div style={{ marginTop: '5px', color: '#334155', fontSize: '0.82rem' }}>
                        {srcPatient.aiAssessment.classification || 'Screening report'}{srcPatient.aiAssessment.anatomicalSite ? ` • ${srcPatient.aiAssessment.anatomicalSite}` : ''}
                      </div>
                      {srcPatient.aiAssessment.clinicalImpression && <p style={{ margin: '6px 0 0', color: '#475569', fontSize: '0.82rem', lineHeight: 1.5 }}>{srcPatient.aiAssessment.clinicalImpression}</p>}
                      {srcPatient.aiAssessment.visualBiomarkers?.length > 0 && (
                        <ul style={{ margin: '7px 0 0', paddingLeft: '18px', color: '#475569', fontSize: '0.8rem' }}>
                          {srcPatient.aiAssessment.visualBiomarkers.map((marker, index) => <li key={`${marker}-${index}`}>{marker}</li>)}
                        </ul>
                      )}
                      {srcPatient.aiAssessment.summaryNarrative && <p style={{ margin: '7px 0 0', color: '#475569', fontSize: '0.8rem', lineHeight: 1.5 }}>{srcPatient.aiAssessment.summaryNarrative}</p>}
                      {!isCitizenView && srcPatient.referral && (
                        <div style={{ marginTop: '12px', padding: '10px 12px', border: '1px solid #fed7aa', borderRadius: '9px', background: '#fff7ed', color: '#9a3412', fontSize: '12px' }}>
                          <strong>Specialist referral:</strong> {srcPatient.referral.referralId || 'Created'} · {srcPatient.referral.status || 'Specialist review queued'}
                        </div>
                      )}
                      {!isCitizenView && !srcPatient.referral && !referralCreated && (
                        <div style={{ marginTop: '12px' }}>
                          <button
                            type="button"
                            className="pp-refer-specialist-btn"
                            onClick={() => { setReferralError(''); setShowReferralForm((shown) => !shown); }}
                          >
                            Refer to specialist
                          </button>
                          {showReferralForm && (
                            <form className="pp-referral-form" onSubmit={handleSpecialistReferral}>
                              <label>
                                Referral priority
                                <select value={referralPriority} onChange={(event) => setReferralPriority(event.target.value)}>
                                  <option value="urgent">Urgent (within 48–72 hours)</option>
                                  <option value="routine">Routine specialist review</option>
                                </select>
                              </label>
                              <label>
                                Clinical rationale
                                <textarea value={referralRationale} onChange={(event) => setReferralRationale(event.target.value)} rows={3} required />
                              </label>
                              {referralError && <p role="alert">{referralError}</p>}
                              <div className="pp-referral-form-actions">
                                <button type="button" onClick={() => setShowReferralForm(false)}>Cancel</button>
                                <button type="submit" disabled={isCreatingReferral}>{isCreatingReferral ? 'Creating referral...' : 'Create specialist referral'}</button>
                              </div>
                            </form>
                          )}
                        </div>
                      )}
                      <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="pp-print-screening-report-btn"
                          onClick={handlePrintOralScreeningReport}
                        >
                          <Printer size={14} />
                          Print screening report
                        </button>
                      </div>
                      <div ref={oralScreeningReportRef} className="pp-screening-report-print">
                        <div className="pp-screening-report-print-header">
                          <strong>Aarogya Drishti — Oral Screening Referral Report</strong>
                          <span>{p.name} · Patient ID: {p.id || 'Not recorded'} · {new Date().toLocaleDateString()}</span>
                        </div>
                        <SynopticReport report={srcPatient.aiAssessment} printPatient={latestPrintDetails} />
                      </div>
                      {srcPatient.aiAssessment.doctorAgreement?.status === 'pending_review' && (
                        <div style={{ marginTop: '8px', color: '#9a3412', fontSize: '0.78rem', fontWeight: 700 }}>Screening awaiting clinician review.</div>
                      )}
                    </div>
                  ) : null}
                </section>

                {patientLabs.length > 0 && (
                  <section aria-labelledby="patient-lab-results-heading" style={{ marginBottom: '18px' }}>
                    <h4 id="patient-lab-results-heading" style={{ margin: '0 0 10px', color: '#1e3a8a', fontSize: '0.95rem' }}>
                      Diagnostic tests &amp; results ({patientLabs.length})
                    </h4>
                    <div style={{ display: 'grid', gap: '10px' }}>
                      {patientLabs.map((lab) => (
                        <article key={lab.id} style={{ padding: '12px 14px', border: '1px solid #cbd5e1', borderRadius: '10px', background: '#fff' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                            <strong style={{ color: '#0f172a' }}>{lab.testType}</strong>
                            <span style={{ color: lab.status === 'Report Ready' || lab.status === 'Completed' ? '#15803d' : '#b45309', fontSize: '0.8rem', fontWeight: 700 }}>{lab.status}</span>
                          </div>
                          <div style={{ marginTop: '5px', color: '#475569', fontSize: '0.8rem' }}>
                            Ordered {lab.createdAt || lab.orderedDate ? new Date(lab.createdAt || lab.orderedDate).toLocaleDateString() : 'date unavailable'} · {lab.destinationLab}
                            {lab.sampleRequired ? (
                              <span> · {lab.sampleCollected ? `Sample Collected${lab.sampleId ? ` (${lab.sampleId})` : ''}` : 'Sample collection required'}</span>
                            ) : null}
                          </div>
                          {lab.resultSummary && <p style={{ margin: '7px 0 0', color: '#334155', fontSize: '0.82rem', lineHeight: 1.5 }}>{lab.resultSummary}</p>}
                          {lab.reportFileName && <p style={{ margin: '6px 0 0', color: '#1d4ed8', fontSize: '0.8rem', fontWeight: 600 }}>Uploaded Report: {lab.reportFileName}</p>}
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
                  {ehrDocs.map((doc) => (
                    <div
                      key={doc.id}
                      onClick={() => downloadEhrDocument(doc)}
                      style={{
                        padding: '14px',
                        borderRadius: '12px',
                        border: '1.5px solid #e2e8f0',
                        background: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <FileText size={20} color="#2563eb" />
                        <div>
                          <div style={{ fontSize: '13px', fontWeight: 700 }}>{doc.title}</div>
                          <span style={{ fontSize: '11px', color: '#64748b' }}>{doc.docType} • {new Date(doc.createdAt).toLocaleDateString()}</span>
                          {doc.notes && <div style={{ marginTop: '5px', color: '#475569', fontSize: '11px', whiteSpace: 'pre-line' }}>{doc.notes}</div>}
                        </div>
                      </div>
                      <Download size={16} color="#2563eb" />
                    </div>
                  ))}

                  {rxList.map((rx) => (
                    <div
                      key={rx.id}
                      style={{
                        padding: '14px',
                        borderRadius: '12px',
                        border: '1.5px solid #bbf7d0',
                        background: '#f0fdf4',
                      }}
                    >
                      <div style={{ fontSize: '13px', fontWeight: 800, color: '#065f46' }}>{rx.medicationName}</div>
                      <div style={{ fontSize: '11.5px', color: '#334155', marginTop: '3px' }}>
                        {rx.dosage} • {rx.frequency} ({rx.duration})
                      </div>
                      <div style={{ fontSize: '10.5px', color: '#64748b', marginTop: '4px' }}>
                        Prescriber: {rx.prescribedBy || 'Not recorded'} • Status: <strong>{rx.status}</strong>
                        {' • '}Refills remaining {rx.refillsRemaining ?? 'not recorded'}
                      </div>
                      <PrescriptionActions key={rx.events?.[0]?.seq || 0} order={rx} orders={rxList}
                        onRefresh={async () => setRxList(await fetchPrescriptions(resolvedId))} />
                    </div>
                  ))}

                  {ehrDocs.length === 0 && rxList.length === 0 && (
                    <div style={{ padding: '16px', color: '#64748b', fontSize: '13px', background: '#f8fafc', borderRadius: '12px' }}>
                      No uploaded EHR documents yet for {p.name}. Upload a report above or download the full patient clinical dossier.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
