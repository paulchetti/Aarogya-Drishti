import React, { useState, useEffect } from 'react';
import './citizenPortal.css';
import {
  UserPlus,
  FileText,
  CalendarCheck,
  ClipboardList,
  Video,
  ArrowLeft,
  LogOut,
  Activity,
  ChevronRight
} from 'lucide-react';
import PatientIntakeView from '../clinical/PatientIntakeView';
import EHRHistoryView from '../clinical/EHRHistoryView';
import ScheduledConsultationsView from '../clinical/ScheduledConsultationsView';
import ClinicalQuestionnaireView from '../clinical/ClinicalQuestionnaireView';
import TeleconsultationSuite from '../clinical/TeleconsultationSuite';
import PatientProfileView from '../clinical/PatientProfileView';
import ScreeningModal from '../Dashboard/ScreeningModal';
import AIChatBot from '../Dashboard/AIChatBot';
import { useLanguage } from '../../context/LanguageContext';
import { findMatchingPatientRecords } from '../../services/citizenAuthService';
import { syncPatientsFromServer } from '../../services/referralRoutingService';
import {
  fetchIncomingCallInvites,
  respondToCallInvite,
} from '../../services/videoCallService';

export default function CitizenPortalLayout({
  user,
  onLogout
}) {
  const { language, toggleLanguage, t } = useLanguage();
  const [activeModule, setActiveModule] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      if (p.get('teleconsult') === 'true' || p.get('room')) return 'teleconsult';
    }
    return null;
  }); // null = dashboard, or 'intake' | 'ehr' | 'consultations' | 'questionnaire' | 'teleconsult' | 'profile_record'
  const [, setPatientSyncTick] = useState(0);

  useEffect(() => {
    const refresh = () => setPatientSyncTick((v) => v + 1);
    window.addEventListener('aarogya_patients_updated', refresh);
    syncPatientsFromServer();
    return () => window.removeEventListener('aarogya_patients_updated', refresh);
  }, []);

  const liveMatched = findMatchingPatientRecords({ phone: user?.phone, email: user?.email });
  const matchedRecords = liveMatched.length ? liveMatched : (user?.matchedPatientRecords || []);
  const matchedPatient = matchedRecords[0] || user?.primaryPatientRecord || null;
  const [teleconsultPatient, setTeleconsultPatient] = useState(matchedPatient);
  const [isScreeningOpen, setIsScreeningOpen] = useState(false);
  const [callInvites, setCallInvites] = useState([]);

  useEffect(() => {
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

  const patientName = user?.name || (language === 'te' ? 'పౌరుడు' : 'Citizen Patient');
  const patientMandal = matchedPatient?.mandal || user?.mandal || 'Paderu';
  const patientAbha = matchedPatient?.abhaId || user?.abhaId || 'ABHA Pending';
  const patientAvatar =
    user?.avatar ||
    'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80';

  const handleStartTeleconsult = (pt) => {
    setTeleconsultPatient(pt || matchedPatient);
    setActiveModule('teleconsult');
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
            <linearGradient id="portalTopGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#004cd4" />
              <stop offset="45%" stopColor="#006ef5" />
              <stop offset="85%" stopColor="#00aaff" />
              <stop offset="100%" stopColor="#bae6fd" stopOpacity="0.8" />
            </linearGradient>
            <linearGradient id="portalTopRim" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#93c5fd" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M 0,0 L 290,0 C 235,70 160,160 85,225 C 40,265 0,300 0,300 Z"
            fill="url(#portalTopGrad)"
          />
          <path
            d="M 0,0 L 305,0 C 248,76 170,170 90,238 C 42,280 0,315 0,315 Z"
            fill="none"
            stroke="url(#portalTopRim)"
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
            <linearGradient id="portalOrangeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ff7a00" />
              <stop offset="55%" stopColor="#ff6500" />
              <stop offset="100%" stopColor="#f97316" />
            </linearGradient>
            <linearGradient id="portalNavyGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#00266e" />
              <stop offset="50%" stopColor="#001847" />
              <stop offset="100%" stopColor="#040e22" />
            </linearGradient>
            <linearGradient id="portalCyanGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#005ce6" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.3" />
            </linearGradient>
          </defs>
          <path d="M 0,180 L 0,110 C 65,120 120,150 160,180 Z" fill="url(#portalCyanGrad)" />
          <path
            d="M 500,180 C 660,180 770,75 1040,36 C 1190,14 1310,46 1440,82 L 1440,180 Z"
            fill="url(#portalOrangeGrad)"
          />
          <path
            d="M 680,180 C 820,180 930,95 1160,68 C 1280,52 1360,82 1440,108 L 1440,180 Z"
            fill="url(#portalNavyGrad)"
          />
        </svg>
      </div>

      {/* --------------------------------------------------------------------
          PORTAL MAIN CONTENT CONTAINER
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
              title={language === 'te' ? 'ఆరోగ్య దృష్టి హోమ్' : 'Aarogya Drishti Home'}
            >
              <div
                className="patient-logo-circle"
                style={{
                  borderRadius: '50%',
                  border: '2.5px solid #f97316',
                  overflow: 'hidden',
                  background: '#ffffff',
                  boxShadow: '0 2px 8px rgba(249, 115, 22, 0.3)'
                }}
              >
                <img
                  src="/logo.png"
                  alt="Aarogya Drishti Official Logo"
                  className="patient-logo-img"
                  style={{ borderRadius: '50%', objectFit: 'contain' }}
                  onError={(e) => {
                    e.currentTarget.src = '/aarogya-logo.jpg';
                  }}
                />
              </div>
              <div className="patient-brand-box">
                <span className="patient-brand-title">
                  {language === 'te' ? 'ఆరోగ్య ' : 'Arogya '}
                  <span className="brand-orange">{language === 'te' ? 'దృష్టి' : 'Drishti'}</span>
                </span>
                <span className="patient-brand-sub">
                  {language === 'te' ? 'పౌర సంరక్షణ పోర్టల్' : 'CITIZEN CARE PORTAL'}
                </span>
              </div>
            </div>

            {/* Right: Citizen Profile + Logout Button */}
            <div className="patient-header-right">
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
                  <span>{language === 'te' ? `కాల్‌లో చేరండి (${ringingInvites.length})` : `Join Call (${ringingInvites.length})`}</span>
                </button>
              )}
              <div className="patient-profile-capsule">
                <div className="patient-capsule-pic-wrap">
                  <img
                    src={patientAvatar}
                    alt={patientName}
                    className="patient-capsule-pic"
                  />
                </div>
                <div className="patient-capsule-info">
                  <span className="patient-capsule-name">{patientName}</span>
                  <span className="patient-capsule-tag">
                    <span className="tag-dot">●</span> {matchedPatient ? `${matchedPatient.id} | ` : ''}{patientMandal} | {patientAbha}
                  </span>
                </div>
              </div>

              {/* One-touch Telugu Switcher */}
              <button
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
                }}
              >
                <span>🌐</span>
                <span>{language === 'te' ? 'తెలుగు (Active)' : 'English | తెలుగు'}</span>
              </button>

              <button
                className="patient-logout-btn"
                onClick={() => setIsScreeningOpen(true)}
                title="AI Oral Health & Cancer Screening (Gemini Multimodal)"
                style={{
                  background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
                  color: '#ffffff',
                  border: 'none',
                  fontWeight: 700,
                  padding: '6px 14px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  boxShadow: '0 2px 6px rgba(234, 88, 12, 0.25)',
                }}
              >
                <span>✨ {language === 'te' ? 'ఏఐ నోటి స్క్రీనింగ్' : 'AI Oral Screening'}</span>
              </button>
              <button
                className="patient-logout-btn"
                onClick={onLogout}
                title={language === 'te' ? 'పౌర పోర్టల్ నుండి లాగౌట్ అవ్వండి' : 'Log out of citizen portal'}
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
              {language === 'te'
                ? 'ఆరోగ్య దృష్టి పౌర ఆరోగ్య సంరక్షణ సేవను ఎంచుకోండి:'
                : 'Select an Aarogya Drishti citizen healthcare service:'}
            </span>
          </div>

          {/* Matched Longitudinal Screening Record Strip (Matched via Phone Number / Gmail) */}
          {matchedPatient && (
            <div
              style={{
                background: 'linear-gradient(135deg, #f0fdfa 0%, #ffffff 100%)',
                border: '1.5px solid #0d9488',
                borderRadius: '14px',
                padding: '12px 18px',
                marginBottom: '16px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                boxShadow: '0 4px 14px rgba(13, 148, 136, 0.1)',
              }}
            >
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0f766e', textTransform: 'uppercase' }}>
                  ✓ Verified Longitudinal Health Record Linked ({matchedPatient.id})
                </div>
                <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>
                  {matchedPatient.name} • {matchedPatient.mandal} Mandal • PHC: {matchedPatient.assignedPhc?.name}
                </div>
                <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: '2px' }}>
                  Current Care Stage: <strong>{matchedPatient.referral?.status || matchedPatient.status}</strong> • Navigator: {matchedPatient.navigation?.assignedNavigator || matchedPatient.assignedAnm?.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModule('profile_record')}
                style={{
                  background: '#0d9488',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '8px 16px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(13,148,136,0.25)',
                }}
              >
                📋 View My Longitudinal Record →
              </button>
            </div>
          )}

          {/* 3. THE 5 SERVICE ACTION CARDS GRID (3 columns x 2 rows) */}
          <div className="patient-cards-grid">
            {/* ROW 1: CARD 1 - Patient Intake & Registration */}
            <div
              className="patient-feature-card card-intake"
              onClick={() => setActiveModule('intake')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-orange">
                <UserPlus size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? (
                    <>
                      నా వివరాలు &amp;<br />నమోదు
                    </>
                  ) : (
                    <>
                      My Details &amp;<br />Registration
                    </>
                  )}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'మీ వివరాలు నమోదు చేసుకోండి' : 'Register yourself & get health card'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* ROW 1: CARD 2 - EHR History & Active Prescriptions */}
            <div
              className="patient-feature-card card-ehr"
              onClick={() => setActiveModule('ehr')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-blue">
                <FileText size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? (
                    <>
                      మెడికల్ రికార్డులు &amp;<br />మందులు
                    </>
                  ) : (
                    <>
                      Medical Records &amp;<br />Prescriptions
                    </>
                  )}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'గత పరీక్షలు, రిపోర్టులు & మందులు' : 'View past visits, tests & prescriptions'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* ROW 1: CARD 3 - Scheduled Consultations */}
            <div
              className="patient-feature-card card-consult"
              onClick={() => setActiveModule('consultations')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-green">
                <CalendarCheck size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? (
                    <>
                      డాక్టర్<br />అపాయింట్‌మెంట్లు
                    </>
                  ) : (
                    <>
                      Doctor<br />Appointments
                    </>
                  )}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'అపాయింట్‌మెంట్ బుక్ చేయండి లేదా చూడండి' : 'Book & check upcoming appointments'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* ROW 2: CARD 4 - Clinical Intake Questionnaire & Triage */}
            <div
              className="patient-feature-card card-questionnaire"
              onClick={() => setActiveModule('questionnaire')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-purple">
                <ClipboardList size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? (
                    <>
                      నోటి ఆరోగ్యం<br />స్వయం తనిఖీ
                    </>
                  ) : (
                    <>
                      Quick Oral<br />Self-Check
                    </>
                  )}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'లక్షణాలు తనిఖీ చేయండి & ఫోటో తీయండి' : 'Check symptoms & take photo scan'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* ROW 2: CARD 5 - Tele consult suite */}
            <div
              className="patient-feature-card card-teleconsult"
              onClick={() => setActiveModule('teleconsult')}
              role="button"
              tabIndex={0}
            >
              <div className="patient-card-icon-badge badge-coral">
                <Video size={24} strokeWidth={2.2} />
              </div>
              <div className="patient-card-text-group">
                <div className="patient-card-title">
                  {language === 'te' ? (
                    <>
                      డాక్టర్‌తో<br />వీడియో కాల్
                    </>
                  ) : (
                    <>
                      Video Call<br />with Doctor
                    </>
                  )}
                </div>
                <div className="patient-card-subtitle">
                  {language === 'te' ? 'ఆన్‌లైన్‌లో డాక్టర్‌తో నేరుగా మాట్లాడండి' : 'Talk directly to specialist doctor online'}
                </div>
              </div>
              <div className="patient-card-arrow-circle">
                <ChevronRight size={16} strokeWidth={2.4} />
              </div>
            </div>

            {/* ROW 2: COLUMN 3 - Source Image 2: Doctor & Patient Consultation (Replaced Stethoscope) */}
            <div
              className="patient-consult-hero-card"
              title={language === 'te' ? 'ఆరోగ్య దృష్టి క్లినికల్ సంరక్షణ' : 'Aarogya Drishti Clinical Care'}
            >
              <img
                src="/doctor-patient-consult.jpg"
                alt="Doctor examining elderly patient with stethoscope"
                className="patient-consult-hero-img"
              />
              <div className="patient-consult-hero-overlay">
                <span className="patient-consult-hero-badge">
                  <span className="consult-badge-dot">●</span>
                  <span>{language === 'te' ? 'ఆరోగ్య దృష్టి సంరక్షణ' : 'Aarogya Drishti Care'}</span>
                </span>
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
              title={language === 'te' ? 'పౌర పోర్టల్ హోమ్‌కు తిరిగి వెళ్ళండి' : 'Return to Citizen Portal Home'}
            >
              <ArrowLeft size={16} />
              <span>{language === 'te' ? '← పౌర పోర్టల్‌కు తిరిగి వెళ్ళండి' : '← Back to Citizen Portal'}</span>
            </button>

            <div className="patient-focused-title-badge">
              {activeModule === 'intake' &&
                (language === 'te'
                  ? 'రోగి నమోదు & ప్రవేశం (ఆభా ABHA)'
                  : 'Patient Intake & Registration (ABHA)')}
              {activeModule === 'ehr' &&
                (language === 'te'
                  ? 'ఈహెచ్ఆర్ చరిత్ర & క్రియాశీల మందుల చీటీలు'
                  : 'EHR History & Active Prescriptions')}
              {activeModule === 'consultations' &&
                (language === 'te'
                  ? 'షెడ్యూల్ చేసిన వైద్యుల సంప్రదింపులు'
                  : 'Scheduled Consultations')}
              {activeModule === 'questionnaire' &&
                (language === 'te'
                  ? 'క్లినికల్ ప్రశ్నాపత్రం & ట్రయాజ్ అంచనా'
                  : 'Clinical Intake Questionnaire & Triage')}
              {activeModule === 'teleconsult' &&
                (language === 'te'
                  ? 'ఎన్‌క్రిప్టెడ్ వీడియో టెలిహెల్త్ విభాగం'
                  : 'Teleconsultation Suite')}
              {activeModule === 'profile_record' &&
                (language === 'te'
                  ? 'నా పూర్తి నోటి ఆరోగ్య స్క్రీనింగ్ & రిఫరల్ రికార్డు'
                  : 'My Longitudinal Screening & Referral Record')}
            </div>

            <div className="patient-focused-actions">
              <span className="patient-status-indicator">
                ● {language === 'te' ? 'యాక్టివ్ సెషన్' : 'Active Session'}
              </span>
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
            {activeModule === 'intake' && (
              <PatientIntakeView
                onStartTeleconsult={handleStartTeleconsult}
                onOpenScreening={() => setIsScreeningOpen(true)}
                currentUser={user}
                matchedPatient={matchedPatient}
                isCitizen={true}
              />
            )}

            {activeModule === 'ehr' && (
              <EHRHistoryView patient={matchedPatient} currentUser={user} />
            )}

            {activeModule === 'consultations' && (
              <ScheduledConsultationsView
                onStartTeleconsult={handleStartTeleconsult}
                patient={matchedPatient}
                currentUser={user}
              />
            )}

            {activeModule === 'questionnaire' && (
              <ClinicalQuestionnaireView
                onStartTeleconsult={handleStartTeleconsult}
                onNavigate={(view) => setActiveModule(view)}
                patient={matchedPatient}
                currentUser={user}
              />
            )}

            {activeModule === 'teleconsult' && (
              <TeleconsultationSuite
                patientData={teleconsultPatient || matchedPatient}
                currentUser={user}
                currentUserRole="patient"
                onEndCall={() => setActiveModule(null)}
              />
            )}

            {activeModule === 'profile_record' && matchedPatient && (
              <PatientProfileView
                patient={matchedPatient}
                currentUser={{ name: patientName, role: `Citizen (${patientAbha})`, avatar: patientAvatar }}
                onBack={() => setActiveModule(null)}
                onScheduleVisit={() => setActiveModule('consultations')}
                onStartTeleconsult={() => handleStartTeleconsult(matchedPatient)}
              />
            )}
          </div>
        </div>
      )}

      {/* Oral Cancer AI Diagnostic Screening Modal */}
      <ScreeningModal
        isOpen={isScreeningOpen}
        patient={matchedPatient}
        currentUser={user}
        onClose={() => setIsScreeningOpen(false)}
        onComplete={(res) => {
          console.info('Screening completed:', res);
          setIsScreeningOpen(false);
        }}
      />

      {/* AI Copilot Floating Chatbot */}
      <AIChatBot dashboardType="citizen_portal" activePatient={matchedPatient} />
    </div>
  );
}
