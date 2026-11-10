import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import DashboardNavbar from './DashboardNavbar';
import Sidebar from './Sidebar';
import WelcomeBanner from './WelcomeBanner';
import StatCards from './StatCards';
import ScreeningChart from './ScreeningChart';
import LesionDonutChart from './LesionDonutChart';
import AIChatBot from './AIChatBot';
import TeleconsultationSuite from '../clinical/TeleconsultationSuite';
import PatientProfileView from '../clinical/PatientProfileView';
import {
  getAllPatients,
  getSpecialistReferrals,
  updateSpecialistReview,
  syncPatientsFromServer,
} from '../../services/referralRoutingService';
import {
  fetchLabOrders,
  createLabOrder,
  fetchProviderFeedback,
  sendProviderFeedback,
  fetchSchedules,
  updateSpecialistOnCall,
} from '../../services/workflowService';
import { fetchCallDirectory } from '../../services/videoCallService';
import { resolveMediaUrl } from '../../services/apiClient';
import '../../styles/dashboard.css';
import {
  AIIcon,
  CameraIcon,
  CalendarIcon,
  ReferralIcon,
  ReportsIcon,
  HistoryIcon,
  SettingsIcon,
  TargetIcon,
  WarningIcon,
  HeartPulseIcon,
} from '../Icons';
import {
  Microscope,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  Clock,
  User,
  Download,
  Printer,
  Send,
  X,
  Activity,
  Video,
  Stethoscope,
  Eye,
  ClipboardList,
  MapPin,
  Search,
  Sparkles,
  ShieldCheck,
  Check,
  FileSpreadsheet,
  Layers,
  Radio,
  FileCheck,
  ExternalLink,
  ChevronRight,
  Filter,
} from 'lucide-react';

export default function SpecialistDashboard({
  user = null,
  demoMode = false,
  onToast,
  onSwitchDashboard,
  onLogout,
  onChangePassword,
}) {
  const { language, toggleLanguage, t } = useLanguage();
  const specialistName = user?.name || 'Dr. Ananya Varma, MD';
  const specialistRole = user?.roleLabel || 'Oral Oncology Specialist';
  const specialistRegId = user?.regId || 'APMC-2012-68492';
  const specialistFacility = user?.facility || 'Area Hospital Paderu (Tertiary Hub)';
  const specialistMandal = user?.mandal || 'Paderu';
  const specialistAvatar =
    user?.avatar ||
    'https://images.unsplash.com/photo-1594824813583-36603a110a11?auto=format&fit=crop&w=120&q=80';
  const [activeNav, setActiveNav] = useState('Dashboard');
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // Modals & Views
  const [isTelehealthOpen, setIsTelehealthOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const p = new URLSearchParams(window.location.search);
    return p.get('teleconsult') === 'true' || !!p.get('room');
  });
  const [selectedReviewCase, setSelectedReviewCase] = useState(null);
  const [isDiagnosticOrdersModalOpen, setIsDiagnosticOrdersModalOpen] = useState(false);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [isEmrModalOpen, setIsEmrModalOpen] = useState(false);
  const [selectedEmrPatient, setSelectedEmrPatient] = useState(null);
  const [isProfileViewOpen, setIsProfileViewOpen] = useState(false);

  // Emergency On-Call State (Persisted to SQLite)
  const [isOnCallActive, setIsOnCallActive] = useState(true);
  const [livePatients, setLivePatients] = useState(() => getAllPatients());

  // Demo fallback patient
  const demoPatient = livePatients.find((p) => p.id === 'ADP-2026-0046') || livePatients[0];

  // Specialist Navigation Menu
  const specialistMenuItems = [
    { name: 'Referred Patients List', icon: <ReferralIcon /> },
    { name: 'Urgent Cases (Red Flag)', icon: <WarningIcon /> },
    { name: 'Patient Medical Records', icon: <HistoryIcon /> },
    { name: 'Doctor Consultation Notes', icon: <ReportsIcon /> },
    { name: 'Biopsy & Lab Tests', icon: <CameraIcon /> },
    { name: 'Advice to Village Doctor', icon: <AIIcon /> },
    { name: "Today's Appointments", icon: <CalendarIcon /> },
    { name: 'Lab Reports & Summary', icon: <ReportsIcon /> },
    { name: 'Start Video Call', icon: <HeartPulseIcon /> },
    { name: 'My Schedule & Availability', icon: <SettingsIcon /> },
  ];

  // Dynamic State Initialized From SQLite Database
  const [referralQueue, setReferralQueue] = useState([]);
  const [diagnosticOrders, setDiagnosticOrders] = useState([]);
  const [feedbackRecords, setFeedbackRecords] = useState([]);
  const [scheduleSlots, setScheduleSlots] = useState([]);
  const [specialistDirectory, setSpecialistDirectory] = useState([]);

  const refreshAllSpecialistData = async () => {
    const allPts = getAllPatients();
    setLivePatients(allPts);

    const liveReferrals = getSpecialistReferrals();
    const mapped = (liveReferrals.length > 0 ? liveReferrals : allPts).map((p) => ({
      id: p.referral?.referralId || `REF-${p.id}`,
      patientId: p.id,
      name: p.name,
      ageSex: p.ageSex || `${p.age || 46} / ${p.gender === 'Female' ? 'F' : 'M'}`,
      phc: p.assignedPhc?.name || `${p.mandal || 'Paderu'} PHC`,
      doctor: p.referral?.referringDoctor || p.assignedPhc?.medicalOfficer || 'Attending PHC Doctor',
      lesion: p.symptoms?.[0]?.label || p.aiAssessment?.classification || 'Oral Mucosal Lesion',
      risk: p.aiAssessment?.finding === 'suspicious_finding' ? 'High Suspicion' : 'Under Review',
      riskClass: p.aiAssessment?.finding === 'suspicious_finding' ? 'suspicious' : 'under-review',
      aiConfidence: p.aiAssessment?.concordanceScore != null
        ? `${p.aiAssessment.concordanceScore}%`
        : 'Not reported',
      triageDate: p.referral?.referralDate || p.registrationDate || 'Active',
      status: p.status === 'biopsy_endorsed' ? 'Biopsy Endorsed' : 'Urgent Review',
      statusClass: p.status === 'biopsy_endorsed' ? 'follow-up' : 'under-review',
      habits: p.exposureHistory?.map((h) => h.label).join(', ') || 'Habit history recorded',
      opening: p.symptoms?.find((s) => s.type === 'trismus')?.label || '30 mm',
      lesionImg:
        resolveMediaUrl(p.oralPhotos?.[0]?.url) ||
        'https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?auto=format&fit=crop&w=600&q=80',
      doctorNotes: p.referral?.clinicalRationale || p.aiAssessment?.summaryNarrative || 'Queued for tertiary oncology review.',
      biopsyEndorsed: p.status === 'biopsy_endorsed',
      tnmStage: p.referral?.tnmStage || 'cT2 N0 M0',
      biopsyType: p.referral?.biopsyType || '4mm Punch Biopsy',
      labDestination: 'Area Hospital Paderu Oral Pathology Lab',
      _rawPatient: p,
    }));
    setReferralQueue(mapped);

    const [orders, fb, sched, contacts] = await Promise.all([
      fetchLabOrders().catch(() => []),
      fetchProviderFeedback().catch(() => []),
      fetchSchedules().catch(() => ({ onCall: true, slots: [] })),
      fetchCallDirectory('').catch(() => []),
    ]);

    setDiagnosticOrders(
      (orders || []).map((o) => ({
        id: o.id,
        patient: o.patientName,
        patientId: o.patientId,
        phc: o.destinationLab,
        specimen: o.testType,
        lab: o.destinationLab,
        orderDate: new Date(o.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        priority: o.urgency,
        courierStatus: o.status,
        status: o.status,
        statusClass: o.status === 'Report Ready' ? 'normal' : o.status === 'Sample Collected' ? 'follow-up' : 'under-review',
        findings: o.resultSummary || `Specimen queued (${o.specimen || o.testType})`,
      }))
    );

    setFeedbackRecords(
      (fb || []).map((f) => ({
        id: f.id,
        date: new Date(f.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
        toPhc: f.recipientFacility,
        doctor: f.senderName,
        patient: `${f.patientName} (${f.patientId || f.referralId})`,
        subject: f.actionItems || 'Specialist Clinical Advisory',
        message: f.message,
        urgency: 'High',
        status: 'Saved to Patient EMR',
      }))
    );

    setIsOnCallActive(Boolean(sched?.onCall));
    setScheduleSlots(
      (sched?.slots || []).map((s) => ({
        id: s.id,
        time: `${s.slotDate} • ${s.slotTime}`,
        patient: s.patientName || 'Open Consultation Slot',
        phc: s.facility,
        type: s.specialty,
        status: s.status === 'booked' ? 'Scheduled' : 'Available',
        statusClass: s.status === 'booked' ? 'live' : 'pending',
      }))
    );

    setSpecialistDirectory(
      (contacts || [])
        .filter((c) => c.userType === 'employee')
        .map((c) => ({
          name: c.name,
          role: c.designation || c.role,
          facility: c.facility || 'ITDA Paderu Network',
          regId: c.id,
          status: 'Active Network Clinician',
          statusClass: 'normal',
          phone: c.email || c.username || 'In-App Directory',
        }))
    );
  };

  useEffect(() => {
    refreshAllSpecialistData();
    syncPatientsFromServer().then(refreshAllSpecialistData).catch(() => {});
    const onUpdate = () => refreshAllSpecialistData();
    window.addEventListener('aarogya_patients_updated', onUpdate);
    return () => window.removeEventListener('aarogya_patients_updated', onUpdate);
  }, []);

  const specialistStats = [
    {
      title: language === 'te' ? 'వచ్చిన కొత్త రోగులు' : 'Active Referred Cases',
      value: String(referralQueue.length),
      trend: `${referralQueue.filter((r) => !r.biopsyEndorsed).length} Pending`,
      trendColor: 'green',
      subtext: language === 'te' ? 'లైవ్ క్యూ' : 'Live SQLite Queue',
      icon: <ReferralIcon className="w-5 h-5" />,
      colorClass: 'orange',
      cardBorder: 'orange-bottom',
    },
    {
      title: language === 'te' ? 'నేటి వీడియో కాల్స్' : 'Scheduled Slots',
      value: String(scheduleSlots.filter((s) => s.status === 'Scheduled').length || scheduleSlots.length),
      trend: isOnCallActive ? 'On-Call Active' : 'Standby',
      trendColor: 'green',
      subtext: 'Paderu Oncology Board',
      icon: <AIIcon className="w-5 h-5" />,
      colorClass: 'teal',
      cardBorder: 'teal-bottom',
    },
    {
      title: language === 'te' ? 'పెండింగ్ బయాప్సీ పరీక్షలు' : 'Pending Biopsy Orders',
      value: String(diagnosticOrders.filter((d) => d.status !== 'Report Ready').length),
      trend: 'Priority',
      trendColor: 'amber',
      subtext: language === 'te' ? 'ల్యాబ్ ట్రాకింగ్' : 'Lab Workflow',
      icon: <WarningIcon className="w-5 h-5" />,
      colorClass: 'amber',
      cardBorder: 'amber-bottom',
    },
    {
      title: language === 'te' ? 'పూర్తయిన చికిత్స కేసులు' : 'Endorsed / Reports Ready',
      value: String(
        referralQueue.filter((r) => r.biopsyEndorsed).length +
          diagnosticOrders.filter((d) => d.status === 'Report Ready').length
      ),
      trend: 'Verified',
      trendColor: 'green',
      subtext: language === 'te' ? 'ఆమోదించబడినవి' : 'Histopathology',
      icon: <TargetIcon className="w-5 h-5" />,
      colorClass: 'blue',
      cardBorder: 'blue-bottom',
    },
  ];

  // Form State: New Diagnostic Order
  const [newLabOrder, setNewLabOrder] = useState({
    patient: '',
    phc: 'G. Madugula PHC',
    specimen: '4mm Punch Biopsy (Buccal Mucosa)',
    lab: 'Area Hospital Paderu Histopathology Unit',
    priority: 'Within 48 Hours',
    notes: '',
  });

  // Form State: New Inter-Provider Feedback
  const [newFeedback, setNewFeedback] = useState({
    toPhc: 'G. Madugula PHC',
    doctor: 'Dr. Sandeep Kumar, MBBS',
    patient: '',
    subject: 'Biopsy Preparation & Habit Cessation Protocol',
    message: '',
    urgency: 'High',
  });

  // Form State: Active Case Review
  const [reviewFormData, setReviewFormData] = useState({
    activeTab: 'clinical',
    showAiHeatmap: true,
    tnmStage: 'cT2 N0 M0',
    biopsyType: '4mm Punch Biopsy',
    labDestination: 'Area Hospital Paderu Histopathology Unit',
    anesthesia: 'Local Infiltration (2% Lignocaine + 1:200,000 Epinephrine)',
    prescriptions: [
      { med: 'Cap. Lycopene 10mg', dose: '1 Capsule Once Daily (Post Meal)', duration: '30 Days' },
      { med: 'Triamcinolone Acetonide 0.1% Paste', dose: 'Topical Application TDS', duration: '14 Days' },
      { med: 'Zinc & Vitamin B-Complex with L-Lysine', dose: '1 Tablet Daily', duration: '30 Days' },
    ],
    phcAdvice:
      'Advised strict cessation of reverse smoking (Adda Poga) and Gutkha. Instruct ASHA worker to supervise compliance weekly. Schedule tele-review post-biopsy.',
  });

  // Navigation Click Handler
  const handleNavSelect = (navName) => {
    setActiveNav(navName);
    setIsMenuOpen(false);
    if (navName === 'Start Video Call' || navName === 'Telehealth Video Gateway') {
      setSelectedReviewCase(referralQueue[0] || null);
      setIsTelehealthOpen(true);
    } else if (
      navName === 'Biopsy & Lab Tests' ||
      navName === 'Lab Reports & Summary' ||
      navName === 'Diagnostic Orders & Lab Workups' ||
      navName === 'Diagnostic Summary Report'
    ) {
      setIsDiagnosticOrdersModalOpen(true);
    } else if (
      navName === 'Urgent Cases (Red Flag)' ||
      navName === 'Doctor Consultation Notes' ||
      navName === 'High-Acuity Priority Cases' ||
      navName === 'Clinical Encounter Notes'
    ) {
      if (referralQueue[0]) setSelectedReviewCase(referralQueue[0]);
    } else if (navName === 'Advice to Village Doctor' || navName === 'Inter-Provider Clinical Feedback') {
      setIsFeedbackModalOpen(true);
    } else if (
      navName === "Today's Appointments" ||
      navName === 'My Schedule & Availability' ||
      navName === 'Specialist Consultation Schedule' ||
      navName === 'Specialist Directory & Availability Settings'
    ) {
      setIsScheduleModalOpen(true);
    } else if (navName === 'Patient Medical Records' || navName === 'Longitudinal EMR Records') {
      setSelectedEmrPatient(livePatients[0] || demoPatient);
      setIsProfileViewOpen(true);
    } else {
      setIsTelehealthOpen(false);
      setIsProfileViewOpen(false);
    }
  };

  // Right-Sidebar Action Button Clicks
  const handleAction = (action) => {
    switch (action) {
      case 'telehealth-gateway':
        setSelectedReviewCase(referralQueue[0] || null);
        setIsTelehealthOpen(true);
        if (onToast) onToast('Launching Multi-Party Telehealth Video Gateway...');
        break;
      case 'diagnostic-orders':
        setIsDiagnosticOrdersModalOpen(true);
        break;
      case 'clinical-feedback':
        setIsFeedbackModalOpen(true);
        break;
      case 'directory-settings':
        setIsScheduleModalOpen(true);
        break;
      default:
        break;
    }
  };

  // 1. Authorize / Endorse Biopsy Action (Full SQLite Persistence)
  const handleEndorseBiopsy = async (caseItem) => {
    const ptId = caseItem.patientId || caseItem.id;
    updateSpecialistReview(ptId, {
      tnmStage: reviewFormData.tnmStage,
      biopsyType: reviewFormData.biopsyType,
      labDestination: reviewFormData.labDestination,
      prescriptions: reviewFormData.prescriptions,
      phcAdvice: reviewFormData.phcAdvice,
      specialistName: `${specialistName} (${specialistRole})`,
      specialistRegId: specialistRegId,
    });

    await refreshAllSpecialistData();
    if (onToast) {
      onToast(`Biopsy, lab order & Rx authorized for ${caseItem.name}! Requisition sent to ${caseItem.phc}.`);
    }
    setSelectedReviewCase(null);
  };

  // 2. Submit New Diagnostic Order (Persisted to SQLite)
  const handleCreateLabOrder = async (e) => {
    e.preventDefault();
    if (!newLabOrder.patient) return;

    const matchedPt = livePatients.find((p) => p.name.toLowerCase().includes(newLabOrder.patient.toLowerCase()));
    const created = await createLabOrder({
      patientId: matchedPt?.id || '',
      patientName: newLabOrder.patient,
      testType: newLabOrder.specimen,
      specimen: newLabOrder.specimen,
      destinationLab: newLabOrder.lab,
      urgency: newLabOrder.priority,
    });

    await refreshAllSpecialistData();
    if (onToast) {
      onToast(
        created
          ? `Lab order ${created.id} saved to SQLite for ${newLabOrder.patient}!`
          : `Could not create lab order. Verify permissions or backend connection.`
      );
    }
    if (created) {
      setNewLabOrder({
        patient: '',
        phc: 'G. Madugula PHC',
        specimen: '4mm Punch Biopsy (Buccal Mucosa)',
        lab: 'Area Hospital Paderu Histopathology Unit',
        priority: 'Within 48 Hours',
        notes: '',
      });
    }
  };

  // 3. Submit Inter-Provider Feedback (Persisted to SQLite)
  const handleSendFeedback = async (e) => {
    e.preventDefault();
    if (!newFeedback.message) return;

    const ptLabel = newFeedback.patient || referralQueue[0]?.name || 'Referred Patient';
    const matchedPt = livePatients.find((p) => ptLabel.toLowerCase().includes(p.name.toLowerCase()));
    const saved = await sendProviderFeedback({
      patientId: matchedPt?.id || '',
      patientName: matchedPt?.name || ptLabel,
      recipientFacility: newFeedback.toPhc,
      message: newFeedback.message,
      actionItems: newFeedback.subject,
    });

    await refreshAllSpecialistData();
    if (onToast) {
      onToast(
        saved
          ? `Clinical Feedback saved to SQLite EMR for ${newFeedback.toPhc}!`
          : `Could not send clinical feedback. Please check session permissions.`
      );
    }
    if (saved) {
      setNewFeedback((prev) => ({ ...prev, message: '' }));
    }
  };

  // 4. Export Diagnostic Orders CSV
  const handleExportLabCSV = () => {
    const headers = ['Order ID', 'Patient Name', 'Patient ABHA/ID', 'Referring PHC', 'Specimen Type', 'Processing Lab', 'Date', 'Priority', 'Courier Status', 'Clinical Findings'];
    const rows = diagnosticOrders.map((o) => [
      o.id,
      `"${o.patient}"`,
      o.patientId,
      `"${o.phc}"`,
      `"${o.specimen}"`,
      `"${o.lab}"`,
      o.orderDate,
      o.priority,
      `"${o.courierStatus}"`,
      `"${o.findings}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `AarogyaDrishti_Diagnostic_Lab_Orders_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (onToast) onToast('Diagnostic Lab Orders exported to CSV successfully.');
  };

  return (
    <div className="dashboard-root">
      {/* Subtle Medical Caduceus Watermark in the background */}
      <div className="dashboard-watermark-bg" aria-hidden="true">
        <img
          src="/caduceus-watermark.png"
          alt="Medical Caduceus Watermark"
          className="watermark-img"
        />
      </div>

      {/* Top Navbar with clean logo in top left */}
      <DashboardNavbar
        dashboardTitle="Specialist Dashboard"
        userName={specialistName}
        userRole={specialistRole}
        userRegId={specialistRegId}
        userFacility={specialistFacility}
        userMandal={specialistMandal}
        userAvatar={specialistAvatar}
        demoMode={demoMode}
        notificationCount={0}
        onSwitchDashboard={onSwitchDashboard}
        onChangePassword={onChangePassword}
        onLogout={onLogout}
      />

      {/* Main Body Grid - 100% Full Display Width */}
      <div className="dash-main-layout full-display">
        {/* Top bar row below navbar: Menu toggle button directly BELOW the logo */}
        <div className="dash-top-menu-bar">
          <Sidebar
            activeNav={activeNav}
            onNavSelect={handleNavSelect}
            isMenuOpen={isMenuOpen}
            onToggleMenu={() => setIsMenuOpen((prev) => !prev)}
            menuTitle="Specialist Clinical Options"
            customItems={specialistMenuItems}
          />

          <div className="dash-facility-badge">
            <span className="badge-dot" style={{ backgroundColor: '#f97316' }}>●</span>
            <span>
              {specialistFacility} • {specialistMandal} Mandal
            </span>
            <span
              style={{
                marginLeft: '12px',
                padding: '2px 8px',
                borderRadius: '12px',
                fontSize: '0.72rem',
                fontWeight: 700,
                backgroundColor: isOnCallActive ? '#dcfce7' : '#fee2e2',
                color: isOnCallActive ? '#166534' : '#991b1b',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <Radio size={12} className={isOnCallActive ? 'animate-pulse' : ''} />
              {isOnCallActive ? '24x7 On-Call Active' : 'On-Call Standby'}
            </span>
          </div>
        </div>

        {/* Central Canvas Area - Fills Full Display */}
        <main className="dash-content-canvas full-display">
          <div className="dash-center-col">
            {isTelehealthOpen ? (
              <div style={{ marginBottom: '24px' }}>
                <TeleconsultationSuite
                  patientData={selectedReviewCase || demoPatient}
                  currentUser={user}
                  currentUserRole="specialist"
                  onEndCall={() => setIsTelehealthOpen(false)}
                />
              </div>
            ) : (
              <>
                {/* Welcome Banner */}
                <WelcomeBanner
                  doctorName={specialistName}
                  roleSubtitle={`${specialistRole} • Tertiary Oncology Tele-Triage`}
                  regId={specialistRegId}
                  facility={specialistFacility}
                  mandal={specialistMandal}
                  photoUrl="https://images.unsplash.com/photo-1579684385127-1ef15d508118?auto=format&fit=crop&w=640&q=85"
                />

                {/* 4 Stat Metric Cards with Colored Lines */}
                <StatCards cards={specialistStats} />

                {/* Middle 2 Charts (Live SQLite Aggregations) */}
                <div className="charts-dual-row">
                  <ScreeningChart patients={livePatients} />
                  <LesionDonutChart patients={livePatients} />
                </div>

                {/* Specialist Referral Table */}
                <div className="table-card">
                  <div className="table-header">
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                        {language === 'te'
                          ? 'వచ్చిన రిఫరల్ ట్రయాజ్ క్యూ (తీవ్రమైన అత్యవసర కేసులు)'
                          : 'Inbound Referral Triage Queue (High-Acuity Cases)'}
                      </h3>
                      <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                        Click any patient to open the Tertiary Oncological Review, Authorize Biopsy, or Launch Video Call
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        className="view-all-link"
                        onClick={() => {
                          setSelectedEmrPatient(livePatients[0] || demoPatient);
                          setIsProfileViewOpen(true);
                        }}
                        style={{
                          background: '#f1f5f9',
                          border: '1px solid #cbd5e1',
                          color: '#0f172a',
                          padding: '6px 12px',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <FileText size={14} />
                        <span>Longitudinal EMR Records</span>
                      </button>
                    </div>
                  </div>

                  <div style={{ overflowX: 'auto' }}>
                    <table className="patient-table">
                      <thead>
                        <tr>
                          <th>{language === 'te' ? 'రిఫరల్ ఐడీ' : 'Ref ID'}</th>
                          <th>{language === 'te' ? 'రోగి పేరు' : 'Patient Name'}</th>
                          <th>{language === 'te' ? 'రిఫర్ చేసిన పీహెచ్‌సీ' : 'Referring PHC'}</th>
                          <th>{language === 'te' ? 'అనుమానిత గాయం' : 'Suspected Lesion'}</th>
                          <th>{language === 'te' ? 'ఏఐ స్కోరు' : 'AI score'}</th>
                          <th>{language === 'te' ? 'ట్రయాజ్ స్థితి' : 'Triage Status'}</th>
                          <th style={{ textAlign: 'right' }}>{language === 'te' ? 'స్పెషలిస్ట్ చర్య' : 'Specialist Action'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {referralQueue.map((r) => (
                          <tr key={r.id}>
                            <td style={{ fontWeight: 700, color: '#334155' }}>
                              <div>{r.id}</div>
                              <small style={{ color: '#94a3b8', fontSize: '0.72rem' }}>{r.patientId}</small>
                            </td>
                            <td>
                              <div style={{ fontWeight: 700, color: '#0f172a' }}>{r.name}</div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{r.ageSex}</div>
                            </td>
                            <td style={{ fontWeight: 600, color: '#0d9488' }}>
                              <div>{r.phc}</div>
                              <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{r.doctor}</div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 600, color: '#1e293b' }}>{r.lesion}</div>
                              <span className={`status-pill ${r.riskClass}`} style={{ fontSize: '0.68rem', padding: '2px 8px' }}>
                                {r.risk}
                              </span>
                            </td>
                            <td style={{ fontWeight: 800, color: '#ea580c' }}>{r.aiConfidence}</td>
                            <td>
                              <span className={`status-pill ${r.statusClass}`}>{r.status}</span>
                            </td>
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedReviewCase(r);
                                  setIsTelehealthOpen(true);
                                  if (onToast) onToast(`Launching 3-Way Telehealth Gateway for ${r.name}`);
                                }}
                                style={{
                                  background: '#f97316',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '8px',
                                  padding: '6px 11px',
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  marginRight: '6px',
                                }}
                              >
                                <Video size={13} />
                                <span>{language === 'te' ? '3-వే వీడియో' : '3-Way Video'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedReviewCase(r);
                                  setReviewFormData({
                                    activeTab: 'clinical',
                                    showAiHeatmap: true,
                                    tnmStage: r.tnmStage || 'cT2 N0 M0',
                                    biopsyType: r.biopsyType || '4mm Punch Biopsy',
                                    labDestination: r.labDestination || 'Area Hospital Paderu Histopathology Unit',
                                    anesthesia: 'Local Infiltration (2% Lignocaine + 1:200,000 Epinephrine)',
                                    prescriptions: [
                                      { med: 'Cap. Lycopene 10mg', dose: '1 Capsule Once Daily (Post Meal)', duration: '30 Days' },
                                      { med: 'Triamcinolone Acetonide 0.1% Paste', dose: 'Topical Application TDS', duration: '14 Days' },
                                      { med: 'Zinc & Vitamin B-Complex with L-Lysine', dose: '1 Tablet Daily', duration: '30 Days' },
                                    ],
                                    phcAdvice: `Advised strict cessation of habits for ${r.name}. Instruct ASHA worker to supervise compliance weekly. Biopsy sample to be preserved in 10% neutral formalin.`,
                                  });
                                }}
                                style={{
                                  background: '#0d9488',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '8px',
                                  padding: '6px 11px',
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                }}
                              >
                                <Microscope size={13} />
                                <span>{language === 'te' ? 'ఆంకాలజీ సమీక్ష' : 'Tertiary Review'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const matchedPt = r._rawPatient || livePatients.find((p) => p.id === r.patientId) || demoPatient;
                                  setSelectedEmrPatient(matchedPt);
                                  setIsProfileViewOpen(true);
                                }}
                                style={{
                                  background: '#1e293b',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '8px',
                                  padding: '6px 11px',
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  marginLeft: '6px',
                                }}
                                title="Inspect Patient Profile (Source Image 1 Design)"
                              >
                                <FileText size={13} />
                                <span>EMR Profile →</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Right Action & Info Sidebar */}
          <aside className="dash-right-col">
            {/* Hero Card: Oral Oncology Care */}
            <div
              className="early-detection-hero"
              style={{ background: 'linear-gradient(135deg, #c2410c 0%, #ea580c 100%)' }}
            >
              <div className="hero-photo-layer">
                <img
                  src="https://images.unsplash.com/photo-1579684385127-1ef15d508118?auto=format&fit=crop&w=600&q=85"
                  alt="Oral Oncology Review"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src =
                      'https://images.unsplash.com/photo-1509099836639-18ba1795216d?auto=format&fit=crop&w=600&q=85';
                  }}
                />
              </div>

              <div className="hero-gradient-overlay" />

              <div className="hero-content">
                <h3>
                  {language === 'te' ? (
                    <>
                      స్పెషలిస్ట్ సమీక్ష <br />
                    </>
                  ) : (
                    <>
                      Tertiary Review <br />
                    </>
                  )}
                  <span>{language === 'te' ? 'ప్రాణాలను కాపాడుతుంది' : 'Saves Lives'}</span>
                </h3>
                <p>
                  {language === 'te'
                    ? 'గిరిజన పీహెచ్‌సీలను ఆధునిక ఆంకాలజీ సంరక్షణతో అనుసంధానించడం'
                    : 'Connecting Tribal PHCs to Advanced Oncology Care'}
                </p>
              </div>
            </div>

            {/* 4 Specialist Action Buttons */}
            <div className="action-buttons-group">
              <button
                type="button"
                className="btn-action-hero orange-grad"
                onClick={() => handleAction('telehealth-gateway')}
                title="Telehealth Video Gateway"
              >
                <div className="btn-left">
                  <Video className="w-4 h-4" />
                  <span>{language === 'te' ? 'వీడియో కాల్ ప్రారంభించండి' : 'Start Video Call'}</span>
                </div>
                <span className="btn-chevron">›</span>
              </button>

              <button
                type="button"
                className="btn-action-hero teal-grad"
                onClick={() => handleAction('diagnostic-orders')}
                title="Biopsy & Lab Tests"
              >
                <div className="btn-left">
                  <Microscope className="w-4 h-4" />
                  <span>{language === 'te' ? 'బయాప్సీ & ల్యాబ్ పరీక్షలు' : 'Biopsy & Lab Tests'}</span>
                </div>
                <span className="btn-chevron">›</span>
              </button>

              <button
                type="button"
                className="btn-action-hero"
                style={{ background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)', color: '#fff' }}
                onClick={() => handleAction('clinical-feedback')}
                title="Advice to Village Doctor"
              >
                <div className="btn-left">
                  <Send className="w-4 h-4" />
                  <span>{language === 'te' ? 'గ్రామ డాక్టర్‌కు సలహా' : 'Advice to Village Doctor'}</span>
                </div>
                <span className="btn-chevron">›</span>
              </button>

              <button
                type="button"
                className="btn-action-hero"
                style={{ background: 'linear-gradient(135deg, #7c3aed 0%, #9333ea 100%)', color: '#fff' }}
                onClick={() => handleAction('directory-settings')}
                title="My Schedule & Availability"
              >
                <div className="btn-left">
                  <Calendar className="w-4 h-4" />
                  <span>{language === 'te' ? 'నా సమయాలు & లభ్యత' : 'My Schedule & Availability'}</span>
                </div>
                <span className="btn-chevron">›</span>
              </button>
            </div>

            {/* Department Schedule Card */}
            <div
              className="schedule-card"
              style={{ cursor: 'pointer' }}
              onClick={() => setIsScheduleModalOpen(true)}
              title="Click to manage teleconsultation schedule and on-call status"
            >
              <div className="schedule-header">
                <div>
                  <h4 style={{ margin: 0 }}>{language === 'te' ? 'నేటి అపాయింట్‌మెంట్లు' : "Today's Appointments"}</h4>
                  <small style={{ color: '#0d9488', fontSize: '0.72rem', fontWeight: 700 }}>
                    Click to Open Full Availability Grid ↗
                  </small>
                </div>
                <span className="schedule-date">15 Apr 2025</span>
              </div>

              <div className="schedule-list">
                {scheduleSlots.slice(0, 3).map((slot, idx) => (
                  <div key={idx} className="schedule-item">
                    <div className="schedule-time">{slot.time.split(' - ')[0]}</div>
                    <div className="schedule-info">
                      <span className="patient-name">
                        {slot.patient} ({slot.phc})
                      </span>
                      <span className="consult-type">{slot.type}</span>
                    </div>
                    <span className={`slot-badge ${slot.statusClass}`}>{slot.status}</span>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </main>
      </div>

      {/* Footer with Bottom-Left Orange Wave and Copyright */}
      <footer className="dash-bottom-footer">
        <div className="footer-swoosh" />
        <div style={{ position: 'relative', zIndex: 2 }}>
          <strong>AAROGYA DRISHTI</strong> &nbsp;|&nbsp; Specialist Dashboard
        </div>
        <div style={{ position: 'relative', zIndex: 2 }}>
          © 2026 AAROGYA DRISHTI. All rights reserved. Area Hospital Paderu.
        </div>
      </footer>

      {/* =========================================================================
          MODAL 1: SPECIALIST TERTIARY ONCOLOGY REVIEW & BIOPSY ENDORSEMENT
         ========================================================================= */}
      {selectedReviewCase && (
        <div className="dash-modal-backdrop" onClick={() => setSelectedReviewCase(null)}>
          <div className="dash-modal" style={{ maxWidth: '900px' }} onClick={(e) => e.stopPropagation()}>
            <div className="dash-modal-header" style={{ borderBottom: '2px solid #ea580c' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    background: '#ea580c',
                    display: 'grid',
                    placeItems: 'center',
                    color: '#fff',
                  }}
                >
                  <Microscope size={20} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a' }}>
                    Tertiary Oncological Review & Biopsy Endorsement Console
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    Case: <strong>{selectedReviewCase.name}</strong> ({selectedReviewCase.ageSex}) • Ref:{' '}
                    <strong>{selectedReviewCase.id}</strong> • Origin: <strong>{selectedReviewCase.phc}</strong>
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    const matchedPt = selectedReviewCase._rawPatient || livePatients.find((p) => p.id === selectedReviewCase.patientId) || demoPatient;
                    setSelectedEmrPatient(matchedPt);
                    setSelectedReviewCase(null);
                    setIsProfileViewOpen(true);
                  }}
                  style={{
                    background: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '6px 12px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                  title="Open Source Image 1 Patient Profile"
                >
                  <FileText size={14} />
                  <span>Open Full Patient Profile EMR →</span>
                </button>
                <button type="button" className="close-modal-btn" onClick={() => setSelectedReviewCase(null)}>
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Body Tabs */}
            <div style={{ padding: '16px 20px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', gap: '8px' }}>
                {[
                  { key: 'clinical', label: '1. Clinical Presentation & AI Vision', icon: <Eye size={14} /> },
                  { key: 'staging', label: '2. TNM Staging & Biopsy Order', icon: <Microscope size={14} /> },
                  { key: 'rx', label: '3. Treatment & Pre-Op Rx', icon: <FileCheck size={14} /> },
                  { key: 'notes', label: '4. Inter-Provider PHC Advisory', icon: <Send size={14} /> },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setReviewFormData((prev) => ({ ...prev, activeTab: tab.key }))}
                    style={{
                      padding: '7px 14px',
                      borderRadius: '8px',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: 'none',
                      background: reviewFormData.activeTab === tab.key ? '#ea580c' : '#ffffff',
                      color: reviewFormData.activeTab === tab.key ? '#ffffff' : '#475569',
                      boxShadow: reviewFormData.activeTab === tab.key ? '0 2px 4px rgba(234, 88, 12, 0.2)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '18px', maxHeight: '70vh', overflowY: 'auto' }}>
              {/* TAB 1: Clinical Presentation & AI Vision */}
              {reviewFormData.activeTab === 'clinical' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: '16px' }}>
                  {/* Left: Lesion Photo & AI Segmentation */}
                  <div style={{ background: '#07191e', borderRadius: '12px', padding: '12px', color: '#fff' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#f97316' }}>
                        HIGH-RES ORAL INSPECTION
                      </span>
                      <button
                        type="button"
                        onClick={() => setReviewFormData((prev) => ({ ...prev, showAiHeatmap: !prev.showAiHeatmap }))}
                        style={{
                          background: reviewFormData.showAiHeatmap ? '#ea580c' : '#334155',
                          border: 'none',
                          color: '#fff',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Sparkles size={11} />
                        <span>AI Heatmap Overlay: {reviewFormData.showAiHeatmap ? 'ON' : 'OFF'}</span>
                      </button>
                    </div>

                    <div style={{ position: 'relative', borderRadius: '8px', overflow: 'hidden', height: '220px', background: '#000' }}>
                      <img
                        src={selectedReviewCase.lesionImg}
                        alt="Oral Lesion Inspection"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      {reviewFormData.showAiHeatmap && (
                        <div
                          style={{
                            position: 'absolute',
                            inset: '18% 28% 22% 24%',
                            border: '2px dashed #ea580c',
                            borderRadius: '8px',
                            background: 'rgba(234, 88, 12, 0.25)',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            padding: '6px',
                          }}
                        >
                          <span
                            style={{
                              background: '#dc2626',
                              color: '#fff',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              alignSelf: 'flex-start',
                            }}
                          >
                            AI score: {selectedReviewCase.aiConfidence}
                          </span>
                          <span
                            style={{
                              background: 'rgba(0,0,0,0.7)',
                              color: '#f97316',
                              padding: '2px 4px',
                              borderRadius: '4px',
                              fontSize: '0.64rem',
                              alignSelf: 'flex-end',
                            }}
                          >
                            Focal Margin Induration (8.4mm)
                          </span>
                        </div>
                      )}
                    </div>

                    <div style={{ marginTop: '10px', fontSize: '0.75rem', color: '#94a3b8', lineHeight: 1.4 }}>
                      Gemini 1.5 Flash Vision Segmentation: Localized epithelial thickening with central erythematous erosion.
                      Margins irregular, indurated. Suggestive of high-grade dysplastic leukoerythroplakia.
                    </div>
                  </div>

                  {/* Right: History & Physical Findings */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px' }}>
                      <h4 style={{ margin: '0 0 8px 0', fontSize: '0.85rem', color: '#0f172a' }}>
                        Patient Epidemiological Exposure Profile
                      </h4>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '6px', fontSize: '0.78rem' }}>
                        <div>
                          <strong style={{ color: '#475569' }}>Habit History:</strong>{' '}
                          <span style={{ color: '#dc2626', fontWeight: 700 }}>{selectedReviewCase.habits}</span>
                        </div>
                        <div>
                          <strong style={{ color: '#475569' }}>Mouth Opening (Inter-incisal):</strong>{' '}
                          <span style={{ color: '#ea580c', fontWeight: 700 }}>{selectedReviewCase.opening}</span>
                        </div>
                        <div>
                          <strong style={{ color: '#475569' }}>Suspected Diagnosis:</strong>{' '}
                          <span style={{ color: '#0f172a', fontWeight: 700 }}>{selectedReviewCase.lesion}</span>
                        </div>
                        <div>
                          <strong style={{ color: '#475569' }}>Referring Clinician:</strong>{' '}
                          <span>
                            {selectedReviewCase.doctor} ({selectedReviewCase.phc})
                          </span>
                        </div>
                      </div>
                    </div>

                    <div style={{ background: '#fff7ed', border: '1px solid #fdba74', borderRadius: '10px', padding: '12px' }}>
                      <h4 style={{ margin: '0 0 6px 0', fontSize: '0.85rem', color: '#c2410c' }}>
                        Referring Medical Officer Clinical Notes
                      </h4>
                      <p style={{ margin: 0, fontSize: '0.78rem', color: '#7c2d12', lineHeight: 1.45 }}>
                        "{selectedReviewCase.doctorNotes}"
                      </p>
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setIsTelehealthOpen(true);
                          setSelectedReviewCase(selectedReviewCase);
                        }}
                        style={{
                          flex: 1,
                          background: '#f97316',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '10px',
                          fontSize: '0.82rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                        }}
                      >
                        <Video size={16} />
                        <span>Launch 3-Way Video Consult Now</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: TNM Staging & Biopsy Order */}
              {reviewFormData.activeTab === 'staging' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px' }}>
                    <h4 style={{ margin: '0 0 10px 0', fontSize: '0.9rem', color: '#0f172a' }}>
                      Clinical TNM Staging (AJCC 8th Edition - Oral Cavity)
                    </h4>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                          Tumor Size (T)
                        </label>
                        <select
                          value={reviewFormData.tnmStage.split(' ')[0]}
                          onChange={(e) =>
                            setReviewFormData((prev) => ({
                              ...prev,
                              tnmStage: `${e.target.value} ${prev.tnmStage.split(' ')[1]} ${prev.tnmStage.split(' ')[2]}`,
                            }))
                          }
                          style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                        >
                          <option value="cT1">cT1 (Lesion ≤ 2 cm, DOI ≤ 5 mm)</option>
                          <option value="cT2">cT2 (Lesion 2-4 cm, or DOI 5-10 mm)</option>
                          <option value="cT3">cT3 (Lesion &gt; 4 cm, or DOI &gt; 10 mm)</option>
                          <option value="cT4a">cT4a (Moderately advanced local disease)</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                          Regional Lymph Nodes (N)
                        </label>
                        <select
                          value={reviewFormData.tnmStage.split(' ')[1]}
                          onChange={(e) =>
                            setReviewFormData((prev) => ({
                              ...prev,
                              tnmStage: `${prev.tnmStage.split(' ')[0]} ${e.target.value} ${prev.tnmStage.split(' ')[2]}`,
                            }))
                          }
                          style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                        >
                          <option value="N0">cN0 (No regional lymph node metastasis)</option>
                          <option value="N1">cN1 (Single ipsilateral node ≤ 3 cm, ENE-)</option>
                          <option value="N2a">cN2a (Single ipsilateral node 3-6 cm)</option>
                          <option value="N2b">cN2b (Multiple ipsilateral nodes ≤ 6 cm)</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                          Distant Metastasis (M)
                        </label>
                        <select
                          value={reviewFormData.tnmStage.split(' ')[2]}
                          onChange={(e) =>
                            setReviewFormData((prev) => ({
                              ...prev,
                              tnmStage: `${prev.tnmStage.split(' ')[0]} ${prev.tnmStage.split(' ')[1]} ${e.target.value}`,
                            }))
                          }
                          style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                        >
                          <option value="M0">cM0 (No distant metastasis detected)</option>
                          <option value="M1">cM1 (Distant metastasis present)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Biopsy Order Details */}
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px' }}>
                    <h4 style={{ margin: '0 0 10px 0', fontSize: '0.9rem', color: '#0f172a' }}>
                      Diagnostic Biopsy & Histopathology Requisition
                    </h4>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                          Biopsy Procedure Technique
                        </label>
                        <select
                          value={reviewFormData.biopsyType}
                          onChange={(e) => setReviewFormData((prev) => ({ ...prev, biopsyType: e.target.value }))}
                          style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                        >
                          <option value="4mm Punch Biopsy">4mm Punch Biopsy (Mucosal Induration)</option>
                          <option value="Incisional Wedge Biopsy">Incisional Wedge Biopsy (Deep Tumors)</option>
                          <option value="Oral CDx Brush Cytology">Oral CDx Brush Cytology (Pre-Malignant Screening)</option>
                          <option value="Fine Needle Aspiration (FNAC)">Fine Needle Aspiration (FNAC - Neck Nodes)</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                          Processing Pathology Facility
                        </label>
                        <select
                          value={reviewFormData.labDestination}
                          onChange={(e) => setReviewFormData((prev) => ({ ...prev, labDestination: e.target.value }))}
                          style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                        >
                          <option value="Area Hospital Paderu Histopathology Unit">Area Hospital Paderu Histopathology Unit (Rapid Turnaround)</option>
                          <option value="King George Hospital (KGH) Visakhapatnam">King George Hospital (KGH) Visakhapatnam (Tertiary Pathology)</option>
                        </select>
                      </div>

                      <div style={{ gridColumn: '1 / -1' }}>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                          Recommended Anesthesia Protocol
                        </label>
                        <input
                          type="text"
                          value={reviewFormData.anesthesia}
                          onChange={(e) => setReviewFormData((prev) => ({ ...prev, anesthesia: e.target.value }))}
                          style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: Treatment & Pre-Op Rx */}
              {reviewFormData.activeTab === 'rx' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <h4 style={{ margin: 0, fontSize: '0.9rem', color: '#0f172a' }}>
                        Prescribed Medical Management & Chemoprevention
                      </h4>
                      <span style={{ fontSize: '0.72rem', color: '#0d9488', fontWeight: 700 }}>
                        Official Form {specialistRegId}
                      </span>
                    </div>

                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', minWidth: '460px', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                        <thead>
                          <tr style={{ background: '#f1f5f9', textAlign: 'left' }}>
                            <th style={{ padding: '6px 8px' }}>Medication Name</th>
                            <th style={{ padding: '6px 8px' }}>Dosage & Route</th>
                            <th style={{ padding: '6px 8px' }}>Duration</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reviewFormData.prescriptions.map((rx, idx) => (
                            <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                              <td style={{ padding: '8px', fontWeight: 700, color: '#1e293b' }}>{rx.med}</td>
                              <td style={{ padding: '8px', color: '#475569' }}>{rx.dose}</td>
                              <td style={{ padding: '8px', color: '#0d9488', fontWeight: 700 }}>{rx.duration}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '12px' }}>
                    <h4 style={{ margin: '0 0 6px 0', fontSize: '0.82rem', color: '#991b1b' }}>
                      Addiction De-Addiction Counseling Directives
                    </h4>
                    <p style={{ margin: 0, fontSize: '0.76rem', color: '#7f1d1d' }}>
                      Direct instruction for patient {selectedReviewCase.name}: Complete avoidance of Adda Poga (reverse smoking),
                      commercial gutkha, and chillies. Provide nicotine replacement therapy (NRT 2mg gum) at Koyyuru PHC kiosk.
                    </p>
                  </div>
                </div>
              )}

              {/* TAB 4: Inter-Provider PHC Advisory */}
              {reviewFormData.activeTab === 'notes' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px' }}>
                    <h4 style={{ margin: '0 0 8px 0', fontSize: '0.9rem', color: '#0f172a' }}>
                      Direct Advisory to {selectedReviewCase.doctor} ({selectedReviewCase.phc})
                    </h4>
                    <textarea
                      rows={5}
                      value={reviewFormData.phcAdvice}
                      onChange={(e) => setReviewFormData((prev) => ({ ...prev, phcAdvice: e.target.value }))}
                      style={{
                        width: '100%',
                        padding: '10px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.82rem',
                        fontFamily: 'inherit',
                        lineHeight: 1.5,
                      }}
                    />
                    <small style={{ color: '#64748b', fontSize: '0.74rem', marginTop: '6px', display: 'block' }}>
                      This note will be automatically dispatched to the PHC Doctor's Dashboard and the village ANM's tablet.
                    </small>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer Actions */}
            <div
              style={{
                padding: '14px 20px',
                background: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <button
                type="button"
                onClick={() => window.print()}
                style={{
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  color: '#334155',
                  borderRadius: '8px',
                  padding: '8px 14px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Printer size={15} />
                <span>Print Clinical Encounter Document</span>
              </button>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setSelectedReviewCase(null)}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    color: '#64748b',
                    borderRadius: '8px',
                    padding: '8px 14px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleEndorseBiopsy(selectedReviewCase)}
                  style={{
                    background: '#ea580c',
                    border: 'none',
                    color: '#ffffff',
                    borderRadius: '8px',
                    padding: '8px 16px',
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 2px 6px rgba(234, 88, 12, 0.3)',
                  }}
                >
                  <ShieldCheck size={16} />
                  <span>✍️ Endorse Biopsy Order & e-Sign</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 2: DIAGNOSTIC ORDERS & LAB WORKUPS CONSOLE
         ========================================================================= */}
      {isDiagnosticOrdersModalOpen && (
        <div className="dash-modal-backdrop" onClick={() => setIsDiagnosticOrdersModalOpen(false)}>
          <div className="dash-modal" style={{ maxWidth: '920px' }} onClick={(e) => e.stopPropagation()}>
            <div className="dash-modal-header" style={{ borderBottom: '2px solid #0d9488' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    background: '#0d9488',
                    display: 'grid',
                    placeItems: 'center',
                    color: '#fff',
                  }}
                >
                  <Microscope size={20} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a' }}>
                    Diagnostic Orders & Histopathology Workups Console
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    Cold-Chain Specimen Tracking, Area Hospital Paderu Lab Status & Microscopic Findings
                  </p>
                </div>
              </div>
              <button type="button" className="close-modal-btn" onClick={() => setIsDiagnosticOrdersModalOpen(false)}>
                ✕
              </button>
            </div>

            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '18px', maxHeight: '72vh', overflowY: 'auto' }}>
              {/* Order New Lab Workup Collapsible Form */}
              <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '12px', padding: '16px' }}>
                <h4 style={{ margin: '0 0 10px 0', fontSize: '0.9rem', color: '#0f766e', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Microscope size={16} />
                  <span>Issue New Oral Pathology Lab Requisition</span>
                </h4>
                <form onSubmit={handleCreateLabOrder} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                      Patient Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ramesh Babu"
                      value={newLabOrder.patient}
                      onChange={(e) => setNewLabOrder((prev) => ({ ...prev, patient: e.target.value }))}
                      style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                      Originating PHC
                    </label>
                    <select
                      value={newLabOrder.phc}
                      onChange={(e) => setNewLabOrder((prev) => ({ ...prev, phc: e.target.value }))}
                      style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                    >
                      <option value="PHC Paderu Central">PHC Paderu Central</option>
                      <option value="PHC Koyyuru">PHC Koyyuru</option>
                      <option value="PHC Araku">PHC Araku</option>
                      <option value="PHC Chintapalli">PHC Chintapalli</option>
                      <option value="PHC Munchingiputtu">PHC Munchingiputtu</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                      Specimen & Test Requested
                    </label>
                    <select
                      value={newLabOrder.specimen}
                      onChange={(e) => setNewLabOrder((prev) => ({ ...prev, specimen: e.target.value }))}
                      style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                    >
                      <option value="4mm Punch Biopsy (Mucosal)">4mm Punch Biopsy (Mucosal)</option>
                      <option value="Incisional Wedge Biopsy">Incisional Wedge Biopsy</option>
                      <option value="Oral CDx Exfoliative Brush Cytology">Oral CDx Exfoliative Brush Cytology</option>
                      <option value="High-Risk HPV-16 DNA PCR Assay">High-Risk HPV-16 DNA PCR Assay</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                      Processing Laboratory
                    </label>
                    <select
                      value={newLabOrder.lab}
                      onChange={(e) => setNewLabOrder((prev) => ({ ...prev, lab: e.target.value }))}
                      style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                    >
                      <option value="Area Hospital Paderu Histopathology Unit">Area Hospital Paderu Histopathology Unit</option>
                      <option value="KGH Visakhapatnam Oral Pathology Dept">KGH Visakhapatnam Oral Pathology Dept</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                      Priority / Turnaround
                    </label>
                    <select
                      value={newLabOrder.priority}
                      onChange={(e) => setNewLabOrder((prev) => ({ ...prev, priority: e.target.value }))}
                      style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                    >
                      <option value="Urgent">Urgent (48-Hour TAT)</option>
                      <option value="STAT">STAT (24-Hour Emergency)</option>
                      <option value="Routine">Routine (5-Day TAT)</option>
                    </select>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <button
                      type="submit"
                      style={{
                        width: '100%',
                        background: '#0d9488',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '6px',
                        padding: '8px',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                      }}
                    >
                      <Send size={14} />
                      <span>Dispatch Requisition</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Workup Orders Table */}
              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden' }}>
                <div
                  style={{
                    padding: '12px 16px',
                    background: '#f8fafc',
                    borderBottom: '1px solid #e2e8f0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <h4 style={{ margin: 0, fontSize: '0.9rem', color: '#0f172a' }}>
                    Active District Diagnostic Pipeline ({diagnosticOrders.length} Orders)
                  </h4>
                  <button
                    type="button"
                    onClick={handleExportLabCSV}
                    style={{
                      background: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      color: '#0f172a',
                      borderRadius: '6px',
                      padding: '5px 10px',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                  >
                    <Download size={13} />
                    <span>Export CSV</span>
                  </button>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table className="patient-table" style={{ fontSize: '0.78rem' }}>
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Patient</th>
                        <th>Referring PHC</th>
                        <th>Specimen / Test</th>
                        <th>Lab Facility</th>
                        <th>Status</th>
                        <th>Findings / Courier Telemetry</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diagnosticOrders.map((ord) => (
                        <tr key={ord.id}>
                          <td style={{ fontWeight: 700, color: '#334155' }}>{ord.id}</td>
                          <td>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{ord.patient}</div>
                            <small style={{ color: '#94a3b8' }}>{ord.patientId}</small>
                          </td>
                          <td style={{ color: '#0d9488', fontWeight: 600 }}>{ord.phc}</td>
                          <td style={{ fontWeight: 600, color: '#1e293b' }}>{ord.specimen}</td>
                          <td style={{ fontSize: '0.74rem', color: '#475569' }}>{ord.lab}</td>
                          <td>
                            <span className={`status-pill ${ord.statusClass}`} style={{ fontSize: '0.7rem' }}>
                              {ord.status}
                            </span>
                          </td>
                          <td style={{ fontSize: '0.74rem', color: '#475569', maxWidth: '240px' }}>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{ord.courierStatus}</div>
                            <div>{ord.findings}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div
              style={{
                padding: '12px 20px',
                background: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                type="button"
                onClick={() => setIsDiagnosticOrdersModalOpen(false)}
                style={{
                  background: '#0d9488',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '8px 16px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Close Diagnostic Console
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 3: INTER-PROVIDER CLINICAL FEEDBACK CONSOLE
         ========================================================================= */}
      {isFeedbackModalOpen && (
        <div className="dash-modal-backdrop" onClick={() => setIsFeedbackModalOpen(false)}>
          <div className="dash-modal" style={{ maxWidth: '840px' }} onClick={(e) => e.stopPropagation()}>
            <div className="dash-modal-header" style={{ borderBottom: '2px solid #334155' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    background: '#334155',
                    display: 'grid',
                    placeItems: 'center',
                    color: '#fff',
                  }}
                >
                  <Send size={20} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a' }}>
                    Inter-Provider Clinical Feedback & Counter-Referral System
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    Direct oncological directives and guidance issued to Tribal PHC Medical Officers
                  </p>
                </div>
              </div>
              <button type="button" className="close-modal-btn" onClick={() => setIsFeedbackModalOpen(false)}>
                ✕
              </button>
            </div>

            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '18px', maxHeight: '72vh', overflowY: 'auto' }}>
              {/* Compose New Feedback Form */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px' }}>
                <h4 style={{ margin: '0 0 10px 0', fontSize: '0.9rem', color: '#0f172a' }}>
                  Transmit New Oncological Counter-Referral Note
                </h4>
                <form onSubmit={handleSendFeedback} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                        Target PHC Facility
                      </label>
                      <select
                        value={newFeedback.toPhc}
                        onChange={(e) => setNewFeedback((prev) => ({ ...prev, toPhc: e.target.value }))}
                        style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                      >
                        <option value="PHC Paderu Central">PHC Paderu Central</option>
                        <option value="PHC Koyyuru">PHC Koyyuru</option>
                        <option value="PHC Araku">PHC Araku</option>
                        <option value="PHC Chintapalli">PHC Chintapalli</option>
                        <option value="PHC Munchingiputtu">PHC Munchingiputtu</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                        Medical Officer In-Charge
                      </label>
                      <input
                        type="text"
                        value={newFeedback.doctor}
                        onChange={(e) => setNewFeedback((prev) => ({ ...prev, doctor: e.target.value }))}
                        style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                        Referral Case
                      </label>
                      <select
                        value={newFeedback.patient}
                        onChange={(e) => setNewFeedback((prev) => ({ ...prev, patient: e.target.value }))}
                        style={{ width: '100%', padding: '7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                      >
                        {referralQueue.map((r) => (
                          <option key={r.id} value={`${r.name} (${r.id})`}>
                            {r.name} ({r.id}) - {r.phc}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                      Clinical Feedback / Counter-Referral Directives
                    </label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Enter specific wound management, biopsy transport instructions, or ASHA home visit schedule..."
                      value={newFeedback.message}
                      onChange={(e) => setNewFeedback((prev) => ({ ...prev, message: e.target.value }))}
                      style={{
                        width: '100%',
                        padding: '8px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.8rem',
                        fontFamily: 'inherit',
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="submit"
                      style={{
                        background: '#334155',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '6px',
                        padding: '8px 16px',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Send size={14} />
                      <span>Transmit Official Advisory</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Feed of Transmitted Feedback */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <h4 style={{ margin: 0, fontSize: '0.9rem', color: '#0f172a' }}>
                  Recently Transmitted Directives & Counter-Referrals
                </h4>
                {feedbackRecords.map((fb) => (
                  <div key={fb.id} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: 700, color: '#334155', fontSize: '0.82rem' }}>{fb.id}</span>
                        <span style={{ color: '#0d9488', fontWeight: 700, fontSize: '0.8rem' }}>
                          To: {fb.doctor} ({fb.toPhc})
                        </span>
                        <span style={{ color: '#64748b', fontSize: '0.74rem' }}>• {fb.patient}</span>
                      </div>
                      <span
                        style={{
                          background: fb.urgency === 'Critical' ? '#fee2e2' : '#f1f5f9',
                          color: fb.urgency === 'Critical' ? '#dc2626' : '#475569',
                          padding: '2px 8px',
                          borderRadius: '12px',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                        }}
                      >
                        {fb.urgency} Priority
                      </span>
                    </div>

                    <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.8rem', marginBottom: '4px' }}>
                      {fb.subject}
                    </div>
                    <p style={{ margin: 0, fontSize: '0.78rem', color: '#475569', lineHeight: 1.45 }}>{fb.message}</p>
                    <div style={{ marginTop: '6px', display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: '#94a3b8' }}>
                      <span>{fb.date}</span>
                      <span style={{ color: '#16a34a', fontWeight: 700 }}>✓ {fb.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div
              style={{
                padding: '12px 20px',
                background: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                type="button"
                onClick={() => setIsFeedbackModalOpen(false)}
                style={{
                  background: '#334155',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '8px 16px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Close Feedback Console
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 4: SPECIALIST DIRECTORY & AVAILABILITY ROSTER
         ========================================================================= */}
      {isScheduleModalOpen && (
        <div className="dash-modal-backdrop" onClick={() => setIsScheduleModalOpen(false)}>
          <div className="dash-modal" style={{ maxWidth: '840px' }} onClick={(e) => e.stopPropagation()}>
            <div className="dash-modal-header" style={{ borderBottom: '2px solid #7c3aed' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    background: '#7c3aed',
                    display: 'grid',
                    placeItems: 'center',
                    color: '#fff',
                  }}
                >
                  <Calendar size={20} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a' }}>
                    Specialist Consultation Schedule & Availability Settings
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    Multi-PHC Tele-Triage Rosters, Emergency Pager Status & Tertiary Oncology Coverage
                  </p>
                </div>
              </div>
              <button type="button" className="close-modal-btn" onClick={() => setIsScheduleModalOpen(false)}>
                ✕
              </button>
            </div>

            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '18px', maxHeight: '72vh', overflowY: 'auto' }}>
              {/* Emergency Pager Toggle Banner */}
              <div
                style={{
                  background: isOnCallActive ? '#f0fdf4' : '#fef2f2',
                  border: `1px solid ${isOnCallActive ? '#86efac' : '#fca5a5'}`,
                  borderRadius: '12px',
                  padding: '14px 18px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Radio size={16} color={isOnCallActive ? '#16a34a' : '#dc2626'} />
                    <h4 style={{ margin: 0, fontSize: '0.9rem', color: isOnCallActive ? '#166534' : '#991b1b' }}>
                      24x7 Emergency Oncological Tele-Pager: {isOnCallActive ? 'ACTIVE (Paderu District)' : 'STANDBY'}
                    </h4>
                  </div>
                  <p style={{ margin: '4px 0 0 0', fontSize: '0.76rem', color: '#475569' }}>
                    When active, urgent bleeding lesions or acute trismus cases from all 11 Mandals route directly to Dr. Ananya's phone.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const nextVal = !isOnCallActive;
                    setIsOnCallActive(nextVal);
                    const saved = await updateSpecialistOnCall(nextVal);
                    if (saved === null) {
                      setIsOnCallActive(!nextVal);
                      if (onToast) onToast('Failed to update Emergency On-Call Pager status.');
                    } else if (onToast) {
                      onToast(`Emergency On-Call Pager saved as ${saved ? 'ACTIVE' : 'STANDBY'}`);
                    }
                  }}
                  style={{
                    background: isOnCallActive ? '#16a34a' : '#dc2626',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '8px 14px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {isOnCallActive ? 'Toggle Standby' : 'Activate On-Call'}
                </button>
              </div>

              {/* Consultation Slots for Today */}
              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <h4 style={{ margin: 0, fontSize: '0.9rem', color: '#0f172a' }}>
                    Today's Teleconsultation Appointments (15 Apr 2025)
                  </h4>
                  <span style={{ fontSize: '0.74rem', color: '#7c3aed', fontWeight: 700 }}>
                    4 Scheduled Consultations
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {scheduleSlots.map((slot, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 12px',
                        background: '#f8fafc',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', minWidth: '130px' }}>
                          <Clock size={12} style={{ display: 'inline', marginRight: '4px' }} />
                          {slot.time}
                        </div>
                        <div>
                          <strong style={{ fontSize: '0.84rem', color: '#0f172a' }}>{slot.patient}</strong>
                          <span style={{ fontSize: '0.76rem', color: '#0d9488', marginLeft: '6px' }}>({slot.phc})</span>
                          <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{slot.type}</div>
                        </div>
                      </div>
                      <span className={`slot-badge ${slot.statusClass}`}>{slot.status}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Specialist Directory */}
              <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px' }}>
                <h4 style={{ margin: '0 0 12px 0', fontSize: '0.9rem', color: '#0f172a' }}>
                  Regional Specialist & Oncology Faculty Directory (ITDA Paderu Network)
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  {specialistDirectory.map((spec, idx) => (
                    <div key={idx} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px' }}>
                      <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.82rem' }}>{spec.name}</div>
                      <div style={{ fontSize: '0.74rem', color: '#7c3aed', fontWeight: 600 }}>{spec.role}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{spec.facility} • {spec.regId}</div>
                      <div style={{ marginTop: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className={`status-pill ${spec.statusClass}`} style={{ fontSize: '0.68rem', padding: '2px 6px' }}>
                          {spec.status}
                        </span>
                        <span style={{ fontSize: '0.7rem', color: '#0d9488', fontWeight: 700 }}>{spec.phone}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div
              style={{
                padding: '12px 20px',
                background: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                style={{
                  background: '#7c3aed',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '8px 16px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Save & Close Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL 5: LONGITUDINAL PATIENT EMR & ONCOLOGY TIMELINE
         ========================================================================= */}
      {isEmrModalOpen && selectedEmrPatient && (
        <div className="dash-modal-backdrop" onClick={() => setIsEmrModalOpen(false)}>
          <div className="dash-modal" style={{ maxWidth: '840px' }} onClick={(e) => e.stopPropagation()}>
            <div className="dash-modal-header" style={{ borderBottom: '2px solid #2563eb' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    background: '#2563eb',
                    display: 'grid',
                    placeItems: 'center',
                    color: '#fff',
                  }}
                >
                  <FileText size={20} />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#0f172a' }}>
                    Longitudinal Patient EMR & Clinical Timeline
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    ABDM Interoperable Health Record (FHIR) • <strong>{selectedEmrPatient.name}</strong> ({selectedEmrPatient.id})
                  </p>
                </div>
              </div>
              <button type="button" className="close-modal-btn" onClick={() => setIsEmrModalOpen(false)}>
                ✕
              </button>
            </div>

            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '18px', maxHeight: '72vh', overflowY: 'auto' }}>
              {/* Patient Demographics Card */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '10px', fontSize: '0.8rem' }}>
                  <div>
                    <span style={{ color: '#64748b', display: 'block', fontSize: '0.72rem' }}>PATIENT NAME</span>
                    <strong style={{ color: '#0f172a' }}>{selectedEmrPatient.name}</strong> ({selectedEmrPatient.age || '--'}/{selectedEmrPatient.gender || 'Adult'})
                  </div>
                  <div>
                    <span style={{ color: '#64748b', display: 'block', fontSize: '0.72rem' }}>ABHA HEALTH ID</span>
                    <strong style={{ color: '#2563eb' }}>{selectedEmrPatient.abha || selectedEmrPatient.abhaId || 'Pending'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', display: 'block', fontSize: '0.72rem' }}>JURISDICTION</span>
                    <span>{selectedEmrPatient.mandal || 'ASR District'} • {selectedEmrPatient.village || 'Catchment'}</span>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', display: 'block', fontSize: '0.72rem' }}>CHRONIC EXPOSURE</span>
                    <span style={{ color: '#dc2626', fontWeight: 700 }}>{selectedEmrPatient.primaryRisk || selectedEmrPatient.exposureHistory?.[0]?.label || 'Oral Risk Screening'}</span>
                  </div>
                </div>
              </div>

              {/* Longitudinal Journey Timeline */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <h4 style={{ margin: 0, fontSize: '0.9rem', color: '#0f172a' }}>
                  Chronological Care Continuum (Hamlet Outreach → PHC MO → Specialist Teleconsult → Lab)
                </h4>

                <div style={{ position: 'relative', paddingLeft: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {/* Vertical Line */}
                  <div style={{ position: 'absolute', left: '7px', top: '8px', bottom: '8px', width: '2px', background: '#cbd5e1' }} />

                  {(selectedEmrPatient.timeline || []).map((event, idx) => (
                    <div key={idx} style={{ position: 'relative' }}>
                      {/* Node Bullet */}
                      <div
                        style={{
                          position: 'absolute',
                          left: '-24px',
                          top: '2px',
                          width: '16px',
                          height: '16px',
                          borderRadius: '50%',
                          background: '#2563eb',
                          border: '3px solid #eff6ff',
                        }}
                      />
                      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                          <span style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.84rem' }}>{event.action}</span>
                          <span
                            style={{
                              background: '#eff6ff',
                              color: '#2563eb',
                              padding: '2px 8px',
                              borderRadius: '12px',
                              fontSize: '0.68rem',
                              fontWeight: 700,
                            }}
                          >
                            {event.tag}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#0d9488', fontWeight: 600, marginBottom: '4px' }}>
                          {event.actor} • {event.date}
                        </div>
                        <p style={{ margin: 0, fontSize: '0.78rem', color: '#475569', lineHeight: 1.45 }}>{event.details}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div
              style={{
                padding: '12px 20px',
                background: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <button
                type="button"
                onClick={() => window.print()}
                style={{
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  color: '#334155',
                  borderRadius: '8px',
                  padding: '7px 12px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Printer size={14} />
                <span>Print Official ABDM EMR</span>
              </button>

              <button
                type="button"
                onClick={() => setIsEmrModalOpen(false)}
                style={{
                  background: '#2563eb',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '8px 16px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Close EMR Viewer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Patient Profile View (Matching Source Image 1) */}
      {isProfileViewOpen && (
        <PatientProfileView
          patient={selectedEmrPatient || selectedReviewCase || demoPatient}
          currentUser={{
            name: specialistName,
            role: `${specialistRole} (${specialistRegId})`,
            avatar: specialistAvatar,
          }}
          onBack={() => setIsProfileViewOpen(false)}
          onScheduleVisit={() => setIsScheduleModalOpen(true)}
          onStartTeleconsult={() => {
            setIsProfileViewOpen(false);
            setIsTelehealthOpen(true);
          }}
        />
      )}

      {/* AI Specialist Copilot Chatbot */}
      <AIChatBot dashboardType="specialist_dashboard" activePatient={selectedReviewCase?._rawPatient || selectedEmrPatient || demoPatient} />
    </div>
  );
}
