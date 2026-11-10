import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { syncPatientsFromServer } from '../../services/referralRoutingService';
import './anmPortal.css';
import {
  UserPlus,
  Users,
  MapPin,
  CalendarClock,
  AlertCircle,
  CheckCircle2,
  TrendingUp,
  BarChart3,
  CreditCard,
  Baby,
  Package,
  Send,
  Stethoscope,
  ArrowLeft,
  LogOut,
  ChevronRight,
  Activity,
  Video,
  HeartPulse,
  Clock,
  Shield,
  FileCheck
} from 'lucide-react';
import ANMPatientEnrollmentView from './ANMPatientEnrollmentView';
import ANMPatientDirectoryView from './ANMPatientDirectoryView';
import ANMCatchmentView from './ANMCatchmentView';
import ANMResolvedCasesView from './ANMResolvedCasesView';
import ANMPendingFollowupsView from './ANMPendingFollowupsView';
import ANMMorbidityTrendsView from './ANMMorbidityTrendsView';
import ANMFieldAnalyticsView from './ANMFieldAnalyticsView';
import ANMABHAFamilyRegisterView from './ANMABHAFamilyRegisterView';
import ANMNCDScreeningView from './ANMNCDScreeningView';
import ANMMaternalChildView from './ANMMaternalChildView';
import ANMMedicineStockView from './ANMMedicineStockView';
import ANMTeleconsultReferralView from './ANMTeleconsultReferralView';
import { fetchAnmSummary, fetchFollowups } from '../../services/workflowService';
import { getAllPatients } from '../../services/referralRoutingService';
import ANMVisitScheduleView from './ANMVisitScheduleView';
import TeleconsultationSuite from '../clinical/TeleconsultationSuite';
import AIChatBot from '../Dashboard/AIChatBot';
import {
  fetchIncomingCallInvites,
  respondToCallInvite,
} from '../../services/videoCallService';

export default function ANMPortalLayout({

  user,
  onLogout
}) {
  const { language, toggleLanguage, t } = useLanguage();
  const [activeModule, setActiveModule] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      if (p.get('teleconsult') === 'true' || p.get('room')) return 'live_teleconsult';
    }
    return null;
  });
  // null = main dashboard grid, or:
  // 'enrollment' | 'directory' | 'catchment' | 'schedule' | 'followups' | 'resolved' | 'morbidity' | 'analytics' | 'live_teleconsult'

  const [teleconsultPatient, setTeleconsultPatient] = useState(null);
  const [callInvites, setCallInvites] = useState([]);

  useEffect(() => {
    syncPatientsFromServer();
    fetchIncomingCallInvites()
      .then((res) => setCallInvites(res?.incoming || []))
      .catch(() => {});
    const onInvites = (e) => {
      if (e?.detail?.incoming) setCallInvites(e.detail.incoming);
    };
    window.addEventListener('aarogya_call_invites_updated', onInvites);
    return () => window.removeEventListener('aarogya_call_invites_updated', onInvites);
  }, []);

  const ringingInvites = callInvites.filter((item) => item?.invite?.status === 'ringing');

  const handleAcceptTopbarCall = async () => {
    const first = ringingInvites[0];
    if (!first?.call?.id) return;
    const res = await respondToCallInvite(first.call.id, 'accept');
    if (res?.success && res.call) {
      window.dispatchEvent(new CustomEvent('aarogya_accept_call_session', { detail: res }));
    }
  };

  const [anmSummary, setAnmSummary] = useState(null);
  const [livePatients, setLivePatients] = useState([]);
  const [pendingFollowupsCount, setPendingFollowupsCount] = useState(0);

  const loadAnmMetrics = async () => {
    try {
      const [summaryRes, followupsRes] = await Promise.all([
        fetchAnmSummary().catch(() => null),
        fetchFollowups().catch(() => []),
        syncPatientsFromServer().catch(() => null),
      ]);
      if (summaryRes) setAnmSummary(summaryRes);
      if (Array.isArray(followupsRes)) {
        setPendingFollowupsCount(followupsRes.filter((f) => f.status !== 'completed').length);
      }
      setLivePatients(getAllPatients());
    } catch {
      setLivePatients(getAllPatients());
    }
  };

  useEffect(() => {
    loadAnmMetrics();
    window.addEventListener('aarogya_patients_updated', loadAnmMetrics);
    return () => window.removeEventListener('aarogya_patients_updated', loadAnmMetrics);
  }, []);

  const highRiskAlertCount = livePatients.filter(
    (p) =>
      p.status === 'referred_to_specialist' ||
      p.status === 'urgent_referral' ||
      p.aiAssessment?.finding === 'suspicious_finding' ||
      (p.suspicionScore && parseInt(p.suspicionScore, 10) >= 60)
  ).length;
  const citizenDirectoryCount = Math.max(anmSummary?.totalPatients || 0, livePatients.length);
  const workerName = user?.name || 'ANM Lakshmi Devi';
  const workerRegId = user?.regId || 'AP-GNM-94182';
  const workerMandal = user?.mandal || 'G. Madugula';
  const workerFacility = user?.facility || `${workerMandal} Sub-Centre`;
  const workerAvatar =
    user?.avatar ||
    'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=150&q=80';

  const handleStartTeleconsult = (pt) => {
    setTeleconsultPatient(pt);
    setActiveModule('live_teleconsult');
  };

  const handleOpenTeleconsultLobby = () => {
    setTeleconsultPatient(null);
    setActiveModule('live_teleconsult');
  };

  return (
    <div className="patient-portal-root">
      {/* --------------------------------------------------------------------
          AUTHENTIC BACKGROUND VECTOR ELEMENTS (Strictly in Background z-index: 0)
          -------------------------------------------------------------------- */}
      <div className="portal-decor-bg-layer" aria-hidden="true">
        {/* 1. Top-Left Vibrant Cyan/Blue Curved Wave Swoosh */}
        <svg
          className="portal-decor-top-left"
          viewBox="0 0 320 320"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="anmTopGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#004cd4" />
              <stop offset="45%" stopColor="#006ef5" />
              <stop offset="85%" stopColor="#00aaff" />
              <stop offset="100%" stopColor="#bae6fd" stopOpacity="0.8" />
            </linearGradient>
            <linearGradient id="anmTopRim" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#93c5fd" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M 0,0 L 290,0 C 235,70 160,160 85,225 C 40,265 0,300 0,300 Z"
            fill="url(#anmTopGrad)"
          />
          <path
            d="M 0,0 L 305,0 C 248,76 170,170 90,238 C 42,280 0,315 0,315 Z"
            fill="none"
            stroke="url(#anmTopRim)"
            strokeWidth="2.5"
          />
        </svg>

        {/* 2. Top-Right Cyan/Blue Halftone Dot Matrix Pattern */}
        <svg
          className="portal-decor-top-right"
          viewBox="0 0 240 240"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {[...Array(9)].map((_, r) =>
            [...Array(9)].map((_, c) => (
              <circle
                key={`${r}-${c}`}
                cx={40 + c * 22}
                cy={15 + r * 22}
                r={2.2}
                fill="#0284c7"
                opacity={Math.max(0.04, ((c + 1) * (9 - r)) / 95)}
              />
            ))
          )}
        </svg>

        {/* 3. Bottom Wave Swooshes (Orange Wave + Deep Navy Blue Wave) */}
        <svg
          className="portal-decor-bottom-waves"
          viewBox="0 0 1440 180"
          preserveAspectRatio="none"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="anmOrangeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ff7a00" />
              <stop offset="55%" stopColor="#ff6500" />
              <stop offset="100%" stopColor="#f97316" />
            </linearGradient>
            <linearGradient id="anmNavyGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#00266e" />
              <stop offset="50%" stopColor="#001847" />
              <stop offset="100%" stopColor="#040e22" />
            </linearGradient>
            <linearGradient id="anmCyanGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#005ce6" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.3" />
            </linearGradient>
          </defs>
          <path d="M 0,180 L 0,110 C 65,120 120,150 160,180 Z" fill="url(#anmCyanGrad)" />
          <path
            d="M 500,180 C 660,180 770,75 1040,36 C 1190,14 1310,46 1440,82 L 1440,180 Z"
            fill="url(#anmOrangeGrad)"
          />
          <path
            d="M 680,180 C 820,180 930,95 1160,68 C 1280,52 1360,82 1440,108 L 1440,180 Z"
            fill="url(#anmNavyGrad)"
          />
        </svg>
      </div>

      {/* --------------------------------------------------------------------
          MAIN CONTENT CONTAINER
          -------------------------------------------------------------------- */}
      {!activeModule ? (
        <div className="patient-content-container">
          {/* 1. TOPBAR: Floating white pill header */}
          <header className="patient-topbar">
            {/* Left: Round Logo + Brand Title */}
            <div
              className="patient-brand-group"
              onClick={() => setActiveModule(null)}
              style={{ cursor: 'pointer' }}
              title="Aarogya Drishti Home"
            >
              <div className="patient-logo-circle">
                <img
                  src="/logo.png"
                  alt="Aarogya Drishti Official Logo"
                  className="patient-logo-img"
                  onError={(e) => {
                    e.currentTarget.src = '/aarogya-logo.jpg';
                  }}
                />
              </div>
              <div className="patient-brand-box">
                <span className="patient-brand-title">
                  Arogya <span className="brand-orange">Drishti</span>
                </span>
                <span className="patient-brand-sub">{language === 'te' ? 'ఏఎన్‌ఎం & గ్రామ ఆరోగ్య కార్యకర్త పోర్టల్' : 'ANM & VILLAGE HEALTH WORKER PORTAL'}</span>
              </div>
            </div>

            {/* Right: Worker Profile + Switchers + Logout */}
            <div className="patient-header-right">
              <button
                type="button"
                className="patient-logout-btn"
                onClick={handleOpenTeleconsultLobby}
                aria-label={language === 'te' ? 'వీడియో కాల్ ప్రారంభించండి లేదా చేరండి' : 'Start or join a video call'}
                title={language === 'te' ? 'వీడియో సంప్రదింపు' : 'Video Consultation'}
                style={{
                  background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                  color: '#ffffff',
                  border: 'none',
                  boxShadow: '0 4px 12px rgba(5, 150, 105, 0.25)',
                }}
              >
                <Video size={15} />
                <span>{language === 'te' ? 'వీడియో కాల్' : 'Video Call'}</span>
              </button>
              {ringingInvites.length > 0 && (
                <button
                  type="button"
                  className="patient-logout-btn"
                  onClick={handleAcceptTopbarCall}
                  title={`Incoming video call from ${ringingInvites[0]?.call?.hostName || 'Host'}`}
                  style={{
                    background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                    color: '#ffffff',
                    border: 'none',
                    fontWeight: 800,
                    padding: '6px 14px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 4px 12px rgba(5, 150, 105, 0.35)',
                  }}
                >
                  <Video size={15} />
                  <span>Join Call ({ringingInvites.length})</span>
                </button>
              )}
              <div className="patient-profile-capsule">
                <div className="patient-capsule-pic-wrap">
                  <img
                    src={workerAvatar}
                    alt={workerName}
                    className="patient-capsule-pic"
                  />
                </div>
                <div className="patient-capsule-info">
                  <span className="patient-capsule-name">{workerName}</span>
                  <span className="patient-capsule-tag">
                    <span className="tag-dot">●</span> {workerRegId} | {workerMandal} ({workerFacility})
                  </span>
                </div>
              </div>

              {/* One-touch Telugu Switcher */}
              <button
                type="button"
                className="patient-logout-btn"
                onClick={toggleLanguage}
                title="Switch between English and Telugu (ఒకే టచ్‌తో తెలుగు మార్చండి)"
                style={{
                  background: language === 'te' ? '#ffedd5' : '#ffffff',
                  color: language === 'te' ? '#c2410c' : '#334155',
                  border: `1.5px solid ${language === 'te' ? '#f97316' : '#cbd5e1'}`,
                  fontWeight: 800,
                  padding: '6px 14px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  marginRight: '8px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.06)'
                }}
              >
                <span>🌐</span>
                <span>{language === 'te' ? 'తెలుగు (Active)' : 'English | తెలుగు'}</span>
              </button>

              <button
                className="patient-logout-btn"
                onClick={onLogout}
                title="Log out of ANM portal"
              >
                <LogOut size={15} />
                <span>{language === 'te' ? 'లాగౌట్' : 'Logout'}</span>
              </button>
            </div>
          </header>

          {/* 2. ROYAL BLUE SERVICE SELECTION BANNER */}
          <div className="patient-service-banner">
            <div className="patient-banner-pulse-badge">
              <Activity size={18} strokeWidth={2.4} />
            </div>
            <span className="patient-banner-text">
              {language === 'te' ? 'ఆరోగ్య దృష్టి గ్రామ ఆరోగ్య సంరక్షణ సేవను ఎంచుకోండి:' : 'Select an Aarogya Drishti frontline village health service:'}
            </span>
          </div>

          {/* 3. CATCHMENT & FIELD SUMMARY STRIP */}
          <div className="anm-catchment-strip">
            <div className="anm-catchment-metric">
              <div className="anm-metric-icon" style={{ background: '#eff6ff', color: '#0052cc' }}>
                <MapPin size={18} />
              </div>
              <div>
                <div className="anm-metric-val">{citizenDirectoryCount} {language === 'te' ? 'నమోదులు' : 'Registered'}</div>
                <div className="anm-metric-lbl">{language === 'te' ? 'కేటాయించిన పౌరులు (లైవ్)' : 'Catchment Citizens (Live)'}</div>
              </div>
            </div>

            <div className="anm-catchment-metric">
              <div className="anm-metric-icon" style={{ background: '#f0fdf4', color: '#16a34a' }}>
                <Users size={18} />
              </div>
              <div>
                <div className="anm-metric-val">{anmSummary?.abhaLinkedCount ?? livePatients.filter((p) => p.abhaId).length}</div>
                <div className="anm-metric-lbl">{language === 'te' ? 'నమోదైన పౌరులు (81.7%)' : 'Registered Citizens (81.7%)'}</div>
              </div>
            </div>

            <div className="anm-catchment-metric">
              <div className="anm-metric-icon" style={{ background: '#fee2e2', color: '#dc2626' }}>
                <AlertCircle size={18} />
              </div>
              <div>
                <div className="anm-metric-val">{language === 'te' ? `${highRiskAlertCount + pendingFollowupsCount} అలర్ట్‌లు` : `${highRiskAlertCount + pendingFollowupsCount} Alerts`}</div>
                <div className="anm-metric-lbl">{language === 'te' ? 'పెండింగ్ ఫాలో-అప్‌లు' : 'Pending Follow-ups'}</div>
              </div>
            </div>

            <div className="anm-catchment-metric">
              <div className="anm-metric-icon" style={{ background: '#f0fdfa', color: '#0d9488' }}>
                <CheckCircle2 size={18} />
              </div>
              <div>
                <div className="anm-metric-val">{language === 'te' ? '52 కేసులు' : '52 Cases'}</div>
                <div className="anm-metric-lbl">{language === 'te' ? 'ఈ త్రైమాసికంలో పరిష్కారం' : 'Resolved This Quarter'}</div>
              </div>
            </div>
          </div>

          {/* 4. THE FRONT-LINE SERVICE ACTION CARDS GRID */}
          <div className="anm-services-grid">
            {/* CARD 1: Patient Enrollment & Demographics Intake */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('enrollment')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-orange">
                <UserPlus size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>కొత్త రోగి నమోదు</> : <>Register New Person</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'నోటి తనిఖీ కోసం కొత్త రోగిని చేర్చండి' : 'Add village resident for oral checkup'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 2: Patient Directory & Search */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('directory')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-blue">
                <Users size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>గ్రామ రోగుల జాబితా</> : <>Village Patient List</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? `నమోదైన ${citizenDirectoryCount} మంది రోగుల జాబితా` : `View all ${citizenDirectoryCount} registered village citizens`}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 3: Assigned Catchment Population */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('catchment')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-green">
                <MapPin size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>నా గ్రామాలు &amp; వార్డులు</> : <>My Villages &amp; Wards</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? '5 వార్డులు, జనాభా & ఆశా వివరాలు' : '5 wards, population & ASHA teams'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 4: Visit & Screening Schedule */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('schedule')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-purple">
                <CalendarClock size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>ఇంటి సందర్శన సమయాలు</> : <>Home Visit Schedule</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'రోజువారీ గ్రామ పర్యటనలు & క్యాంపులు' : 'Daily village screening visits & camps'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 5: Pending Follow-ups */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('followups')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-rose">
                <AlertCircle size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>ఫాలో-అప్ రిమైండర్లు</> : <>Follow-Up Reminders</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'పునఃపరిశీలన అవసరమైన రోగుల అలర్ట్‌లు' : 'Patients needing doctor visits or medicine'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 6: Resolved Cases */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('resolved')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-teal">
                <CheckCircle2 size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>పూర్తయిన తనిఖీలు</> : <>Completed Checkups</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'చికిత్స పూర్తయి నయమైన రోగులు' : 'Patients who finished treatment'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 7: Epidemiological Morbidity Trends */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('morbidity')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-indigo">
                <TrendingUp size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>సాధారణ అనారోగ్యాలు</> : <>Common Health Issues</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'పొగాకు అలవాట్లు & వ్యాధి లక్షణాలు' : 'Tobacco habits & common symptoms'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 8: Field Analytics Reports */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('analytics')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-amber">
                <BarChart3 size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>నా పనితీరు నివేదిక</> : <>My Work Summary</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'నెలవారీ తనిఖీలు, లక్ష్యాలు & నివేదిక' : 'Monthly screenings, targets & reports'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 9: Live Video Consultation */}
            <div
              className="patient-feature-card"
              onClick={handleOpenTeleconsultLobby}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-blue">
                <Video size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>వీడియో సంప్రదింపు</> : <>Video Consultation</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'వైద్యుడితో సురక్షిత వీడియో కాల్ ప్రారంభించండి లేదా చేరండి' : 'Start or join a secure video call with a clinician'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 10: ABHA Family Register */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('abha_register')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-teal">
                <CreditCard size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>కుటుంబ ఆరోగ్య &amp; ఆభా రిజిస్టర్</> : <>ABHA &amp; Family Folders</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te'
                    ? `${anmSummary?.familiesCount ?? 0} కుటుంబ ఫోల్డర్లు & ఆభా కార్డులు`
                    : `${anmSummary?.familiesCount ?? 0} family folders & digital health IDs`}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 10: NCD & Oral Screening */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('ncd_screening')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-amber">
                <Stethoscope size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>బీపీ, షుగర్ &amp; నోటి తనిఖీలు</> : <>NCD &amp; Oral Screenings</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te'
                    ? `${anmSummary?.ncdScreenedCount ?? 0} గ్రామీణ పరీక్షలు నమోదు`
                    : `${anmSummary?.ncdScreenedCount ?? 0} doorstep BP, sugar & oral screenings`}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 11: Maternal & Child Care */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('maternal_child')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-blue">
                <Baby size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>మాతా &amp; శిశు సంరక్షణ (ANC/UIP)</> : <>Maternal &amp; Child (ANC)</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te'
                    ? `${anmSummary?.maternalChildActive ?? 0} గర్భిణీ & టీకా కేసులు`
                    : `${anmSummary?.maternalChildActive ?? 0} active ANC & immunization alerts`}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 12: Medicine Kit & Indents */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('medicine_stock')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-green">
                <Package size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>మందుల కిట్ &amp; స్టాక్ ఇండెంట్</> : <>Medicine Kit &amp; Indents</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'సబ్-సెంటర్ మందుల నిల్వ & ఆర్డర్లు' : 'Live sub-centre stock & PHC indents'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* CARD 13: Doctor Referral Queue */}
            <div
              className="patient-feature-card"
              onClick={() => setActiveModule('teleconsult_referrals')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-purple">
                <Send size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? <>డాక్టర్ రిఫరల్ క్యూ</> : <>Doctor Referral Queue</>}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te'
                    ? `${highRiskAlertCount} అత్యవసర రిఫరల్స్`
                    : `${highRiskAlertCount} high-risk patients queued for MO`}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* --------------------------------------------------------------------
            FOCUSED INTERACTIVE VIEW (When any feature is clicked)
            -------------------------------------------------------------------- */
        <div className="patient-focused-container">
          <div className="patient-focused-header">
            <button
              className="patient-back-btn"
              onClick={() => setActiveModule(null)}
              title="Return to ANM Portal Home"
            >
              <ArrowLeft size={16} />
              <span>{language === 'te' ? '← ఏఎన్‌ఎం పోర్టల్‌కు తిరిగి వెళ్ళండి' : '← Back to ANM Portal'}</span>
            </button>

            <div className="patient-focused-title-badge">
              {activeModule === 'enrollment' && (language === 'te' ? 'రోగి నమోదు & వివరాల నమోదు' : 'Patient Enrollment & Demographics Intake')}
              {activeModule === 'directory' && (language === 'te' ? 'గ్రామ రోగుల డైరెక్టరీ & శోధన' : 'Patient Directory & Longitudinal Search')}
              {activeModule === 'catchment' && (language === 'te' ? 'కేటాయించిన జనాభా & ఆవాసాల వివరాలు' : 'Assigned Catchment Population & Habitation Demographics')}
              {activeModule === 'schedule' && (language === 'te' ? 'గ్రామ పర్యటన & స్క్రీనింగ్ రోజువారీ షెడ్యూల్' : 'Frontline Visit & Screening Schedule Itinerary')}
              {activeModule === 'followups' && (language === 'te' ? 'పెండింగ్ ఫాలో-అప్‌లు & ఫీల్డ్ అలర్ట్‌లు' : 'Pending Patient Follow-ups & Overdue Field Alerts')}
              {activeModule === 'resolved' && (language === 'te' ? 'పరిష్కరించబడిన కేసులు & చికిత్స ఫలితాలు' : 'Resolved Cases & Patient Treatment Outcomes')}
              {activeModule === 'morbidity' && (language === 'te' ? 'వ్యాధి పోకడలు & సర్వైలెన్స్' : 'Epidemiological Morbidity Trends & Surveillance')}
              {activeModule === 'analytics' && (language === 'te' ? 'ఫీల్డ్ హెల్త్ అనలిటిక్స్ & పురోగతి నివేదికలు' : 'Field Health Analytics & Monthly Progress Reports (MPR)')}
              {activeModule === 'abha_register' && (language === 'te' ? 'కుటుంబ ఆరోగ్య & ఆభా రిజిస్టర్' : 'Village ABHA & Family Folder Register')}
              {activeModule === 'ncd_screening' && (language === 'te' ? 'బీపీ, షుగర్ & నోటి స్క్రీనింగ్' : 'NCD, Blood Sugar & Oral Screening Log')}
              {activeModule === 'maternal_child' && (language === 'te' ? 'మాతా & శిశు సంరక్షణ' : 'Maternal Care (ANC) & Child Immunization')}
              {activeModule === 'medicine_stock' && (language === 'te' ? 'మందుల కిట్ & స్టాక్ ఇండెంట్' : 'Field Medicine Kit & PHC Indents')}
              {activeModule === 'teleconsult_referrals' && (language === 'te' ? 'డాక్టర్ టెలికన్సల్ట్ రిఫరల్ క్యూ' : 'PHC & Specialist Teleconsult Referrals')}
              {activeModule === 'live_teleconsult' && (language === 'te' ? 'లైవ్ వీడియో టెలికన్సల్టేషన్ విభాగం' : 'Live Video Teleconsultation Suite')}
            </div>

            <div className="patient-focused-actions" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                onClick={toggleLanguage}
                title="Switch between English and Telugu"
                style={{
                  background: language === 'te' ? '#ffedd5' : '#ffffff',
                  color: language === 'te' ? '#c2410c' : '#334155',
                  border: `1.5px solid ${language === 'te' ? '#f97316' : '#cbd5e1'}`,
                  fontWeight: 800,
                  padding: '5px 12px',
                  borderRadius: '20px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '0.8rem',
                  boxShadow: '0 2px 5px rgba(0,0,0,0.05)'
                }}
              >
                <span>🌐</span>
                <span>{language === 'te' ? 'తెలుగు (Active)' : 'English | తెలుగు'}</span>
              </button>
              <span className="patient-status-indicator">● {workerName} ({workerRegId}) • {workerFacility}</span>
              <button
                type="button"
                className="patient-logout-btn"
                onClick={onLogout}
                title="Logout to Login Page"
                style={{ marginLeft: '8px' }}
              >
                <LogOut size={14} />
                <span>{language === 'te' ? 'లాగౌట్' : 'Logout'}</span>
              </button>
            </div>
          </div>

          <div className="patient-focused-body">
            {activeModule === 'enrollment' && (
              <ANMPatientEnrollmentView onStartTeleconsult={handleStartTeleconsult} currentUser={user} />
            )}

            {activeModule === 'directory' && (
              <ANMPatientDirectoryView onStartTeleconsult={handleStartTeleconsult} currentUser={user} />
            )}

            {activeModule === 'catchment' && (
              <ANMCatchmentView />
            )}

            {activeModule === 'schedule' && (
              <ANMVisitScheduleView onStartTeleconsult={handleStartTeleconsult} />
            )}

            {activeModule === 'followups' && (
              <ANMPendingFollowupsView onStartTeleconsult={handleStartTeleconsult} />
            )}

            {activeModule === 'resolved' && (
              <ANMResolvedCasesView />
            )}

            {activeModule === 'morbidity' && (
              <ANMMorbidityTrendsView />
            )}

            {activeModule === 'analytics' && (
              <ANMFieldAnalyticsView />
            )}

            {activeModule === 'abha_register' && (
              <ANMABHAFamilyRegisterView />
            )}

            {activeModule === 'ncd_screening' && (
              <ANMNCDScreeningView onStartTeleconsult={handleStartTeleconsult} />
            )}

            {activeModule === 'maternal_child' && (
              <ANMMaternalChildView onStartTeleconsult={handleStartTeleconsult} />
            )}

            {activeModule === 'medicine_stock' && (
              <ANMMedicineStockView />
            )}

            {activeModule === 'teleconsult_referrals' && (
              <ANMTeleconsultReferralView onStartTeleconsult={handleStartTeleconsult} />
            )}

            {activeModule === 'live_teleconsult' && (
              <TeleconsultationSuite
                patientData={teleconsultPatient}
                currentUser={user}
                currentUserRole="anm"
                onEndCall={() => setActiveModule(null)}
              />
            )}
          </div>
        </div>
      )}

      {/* Floating Waving AI Copilot Bot */}
      <AIChatBot
        dashboardType="anm_portal"
        activePatient={teleconsultPatient || livePatients[0] || null}
      />
    </div>
  );
}
