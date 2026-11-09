import React, { useState } from 'react';
import './patientProfileView.css';
import {
  ArrowLeft,
  Phone,
  MessageSquare,
  Copy,
  Check,
  Calendar,
  ChevronDown,
  Activity,
  Heart,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Printer,
  Video,
  FileText,
  Share2,
  ShieldCheck,
  Microscope,
  MapPin,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export default function PatientProfileView({
  patient = null,
  currentUser = null,
  onBack,
  onScheduleVisit,
  onStartTeleconsult,
}) {
  const { language } = useLanguage();

  // Active Tab: 'Overview' | 'Progress & Plan' | 'Visits' | 'Documents'
  const [activeTab, setActiveTab] = useState('Overview');

  // Copy ID State
  const [copied, setCopied] = useState(false);

  // Oral Cavity Anatomical Zoom & Lesion Hotspot Filter State
  const [zoomLevel, setZoomLevel] = useState(1);
  const [selectedHotspot, setSelectedHotspot] = useState('buccal'); // 'buccal' | 'palate' | 'tongue' | 'stable'
  const [activeSiteFilter, setActiveSiteFilter] = useState('Alarming areas');

  // Fallback demo patient tailored directly to Aarogya Drishti
  const defaultPatient = {
    id: 'ADP-2026-0046',
    abhaId: '91-8842-1923-5510',
    name: 'Appa Rao (Compulsory Hackathon Demo)',
    gender: 'Male',
    age: 46,
    dob: '15 Aug 1979 (46 y.o.)',
    location: 'G. Madugula (Village), Paderu Catchment',
    phone: '+91 98480 12345',
    avatar:
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80',
    assignedAnm: 'ANM Lakshmi Devi (GM Sub-Centre)',
    catchmentPhc: 'G. Madugula PHC (Dr. Sandeep Kumar)',
    tertiaryHospital: 'Area Hospital Paderu (Oral Oncology Unit)',
    diagnoses: [
      {
        name: 'Oral Squamous Cell Carcinoma (cT2 N0 M0)',
        time: '1 month ago',
        icon: 'rose',
        status: 'High Suspicion - Biopsy Ordered',
      },
      {
        name: 'Palatal Keratosis (Adda Poga / Reverse Smoking)',
        time: '3 months ago',
        icon: 'amber',
        status: 'Verified Pre-Malignant',
      },
      {
        name: 'Oral Submucous Fibrosis (Grade II Trismus)',
        time: '3.5 months ago',
        icon: 'blue',
        status: 'Restricted Opening: 24mm',
      },
    ],
    disorders: {
      category: 'Oral Oncology & Risk Profile',
      items: [
        {
          cat: 'Habits',
          tags: ['Adda Poga (18 yrs)', 'Gutkha (Daily)', 'Chutta Smoking'],
        },
        {
          cat: 'Oral Lesion',
          tags: ['Right Buccal Plaque (2.2cm)', 'Palatal Keratosis', 'Erythroplakia (4mm)'],
        },
        {
          cat: 'Symptoms',
          tags: ['Restricted Mouth Opening (24mm)', 'Burning Sensation', 'Mild Dysphagia'],
        },
        {
          cat: 'Physical',
          tags: ['Right Submandibular Node (1.5cm)', 'Poor Dentition'],
        },
      ],
    },
    performancePercent: 68,
    completionPercent: 78,
    milestones: [
      { name: 'Mouth Opening / Inter-Incisal Distance', current: '24mm → 32mm Target', pct: 65, color: 'pink' },
      { name: 'Habit Cessation Adherence', current: '45 Days Gutkha-Free', pct: 78, color: 'blue' },
      { name: 'Lesion Regression / Biopsy Healing', current: '68% Concordant', pct: 68, color: 'amber' },
    ],
  };

  // Merge provided patient with Aarogya Drishti clinical depth
  const p = patient
    ? {
        ...defaultPatient,
        id: patient.id || defaultPatient.id,
        abhaId: patient.abhaId || defaultPatient.abhaId,
        name: patient.name || defaultPatient.name,
        gender: patient.gender || (patient.ageSex?.includes('F') ? 'Female' : 'Male'),
        age: patient.age || 46,
        dob:
          patient.dob ||
          `15 Aug ${1979 - ((parseInt(patient.age, 10) || 46) - 46)} (${patient.age || 46} y.o.)`,
        location: patient.village
          ? `${patient.village}, ${patient.mandal || 'Paderu'}`
          : patient.location || defaultPatient.location,
        phone: patient.phone || defaultPatient.phone,
        avatar:
          patient.avatar ||
          (patient.gender === 'Female' || patient.ageSex?.includes('F')
            ? 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=400&q=80'
            : 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80'),
      }
    : defaultPatient;

  const handleCopyId = () => {
    navigator.clipboard?.writeText(p.abhaId || p.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadRecord = () => {
    window.print();
  };

  const doctorName = currentUser?.name || 'Dr. Sandeep Kumar, MBBS';
  const doctorRole = currentUser?.role || 'PHC Medical Officer';
  const doctorAvatar =
    currentUser?.avatar ||
    'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80';

  // Hotspots metadata for oral oncology
  const hotspotsData = {
    buccal: {
      site: 'Right Buccal Mucosa',
      status: 'High Suspicion - Potentially Malignant (89% AI)',
      finding: 'Thickened homogeneous leukoplakic plaque with irregular margins & central erythema (2.2 x 1.4 cm). Correlated with reverse smoking.',
      badgeColor: '#dc2626',
    },
    palate: {
      site: 'Hard Palate (Reverse Smoker Palate)',
      status: 'Adda Poga Induced Keratosis',
      finding: 'Diffuse mucosal blanching with cobblestone umbilicated red dots representing inflamed salivary gland duct orifices.',
      badgeColor: '#ea580c',
    },
    tongue: {
      site: 'Right Lateral Tongue Border',
      status: 'Erythroplakic Focus (4mm Induration)',
      finding: 'Velvety red plaque with loss of normal papillae. Highly suspicious, biopsied under local anesthesia.',
      badgeColor: '#9333ea',
    },
    stable: {
      site: 'Left Buccal Mucosa & Floor of Mouth',
      status: 'Healthy Oral Mucosa (Stable)',
      finding: 'Normal pink, moist stratified squamous mucosa with intact microvasculature. No dysplastic signs.',
      badgeColor: '#16a34a',
    },
  };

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
            {/* Quick 3-Way Video Teleconsult Shortcut */}
            {onStartTeleconsult && (
              <button
                type="button"
                className="pp-teleconsult-btn"
                onClick={() =>
                  onStartTeleconsult({
                    id: p.id,
                    name: p.name,
                    age: p.age,
                    gender: p.gender,
                    ageSex: `${p.age} / ${p.gender.charAt(0)}`,
                    abhaId: p.abhaId,
                    location: p.location,
                  })
                }
                title="Launch Live 3-Way Video Teleconsultation"
              >
                <Video size={16} />
                <span>3-Way Teleconsult</span>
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
              onClick={onScheduleVisit}
            >
              <Calendar size={15} />
              <span>Schedule a visit</span>
            </button>
          </div>
        </header>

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
              <div className="pp-avatar-risk-badge" title="High Oncological Risk Alert">
                HIGH RISK
              </div>
            </div>

            {/* Name & Gender */}
            <h2 className="pp-patient-name">{p.name}</h2>
            <div className="pp-patient-gender">{p.gender} • {p.age} yrs</div>

            {/* Quick Action Button Row */}
            <div className="pp-profile-actions">
              <button
                type="button"
                className="pp-action-icon-btn"
                onClick={onStartTeleconsult}
                title="Direct Telehealth Video/Audio Call"
              >
                <Phone size={17} />
              </button>

              <button
                type="button"
                className="pp-action-icon-btn"
                title="Send WhatsApp / SMS Clinical Reminder"
                onClick={() => alert(`Sent Telugu appointment SMS reminder to ${p.phone}`)}
              >
                <MessageSquare size={17} />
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
                        <h3 className="pp-card-title">Oral cavity & lesion map</h3>
                        <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#64748b' }}>
                          Interactive 3D mucosal triage & biopsy localization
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
                        <svg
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
                        </svg>

                        {/* Interactive Rotation Indicator Pill */}
                        <div className="pp-rotation-ctrl">
                          <span>◂</span>
                          <span style={{ fontSize: '11px', fontWeight: 800 }}>ORAL CAVITY MAP</span>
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
                          style={{ marginBottom: '6px', textAlign: 'left' }}
                        >
                          <option>This month</option>
                          <option>All screening visits</option>
                        </select>

                        <div className="pp-brain-filter-item">Oral photos (5)</div>
                        <div className="pp-brain-filter-item">AI heatmap overlay</div>
                        <div className="pp-brain-filter-item">Biopsy sites (1)</div>
                        <div
                          className={`pp-brain-filter-item ${activeSiteFilter === 'Alarming areas' ? 'alert' : ''}`}
                          onClick={() => {
                            setActiveSiteFilter('Alarming areas');
                            setSelectedHotspot('buccal');
                          }}
                        >
                          Alarming areas (2)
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
                          🎯 Selected: {hotspotsData[selectedHotspot].site}
                        </span>
                        <span
                          style={{
                            background: hotspotsData[selectedHotspot].badgeColor,
                            color: '#ffffff',
                            fontSize: '10px',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '10px',
                          }}
                        >
                          {hotspotsData[selectedHotspot].status}
                        </span>
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#475569', lineHeight: 1.4 }}>
                        {hotspotsData[selectedHotspot].finding}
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
                      <select className="pp-card-dropdown">
                        <option>Last 6 months</option>
                        <option>Last 12 months</option>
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
                          d="M 20,125 C 60,125 75,100 120,95 C 160,90 200,88 240,88 C 280,88 290,45 320,45 C 345,45 370,60 400,40 C 430,25 450,20 460,18 L 460,135 L 20,135 Z"
                          fill="url(#perfAreaGrad)"
                        />

                        {/* Smooth Blue Line */}
                        <path
                          d="M 20,125 C 60,125 75,100 120,95 C 160,90 200,88 240,88 C 280,88 290,45 320,45 C 345,45 370,60 400,40 C 430,25 450,20 460,18"
                          fill="none"
                          stroke="#2563eb"
                          strokeWidth="3.2"
                          strokeLinecap="round"
                        />

                        {/* Mar 9 Marker Dashed Vertical Line */}
                        <line
                          x1="320"
                          y1="45"
                          x2="320"
                          y2="135"
                          stroke="#2563eb"
                          strokeWidth="1.5"
                          strokeDasharray="3 3"
                        />

                        {/* Dot at Mar 9 */}
                        <circle
                          cx="320"
                          cy="45"
                          r="5.5"
                          fill="#1e293b"
                          stroke="#ffffff"
                          strokeWidth="2.5"
                        />
                      </svg>

                      {/* Tooltip Badge above Mar 9 Marker */}
                      <div
                        className="pp-chart-tooltip"
                        style={{ left: '72%', top: '38%' }}
                      >
                        <span style={{ fontSize: '9px', color: '#94a3b8' }}>
                          Mar 9
                        </span>
                        <span>{p.performancePercent}%</span>
                      </div>

                      {/* X-Axis Month Labels */}
                      <div className="pp-chart-x-axis">
                        <span>Dec</span>
                        <span>Jan</span>
                        <span>Feb</span>
                        <span>Mar</span>
                        <span>Apr</span>
                        <span>May</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card 5: Progress Milestones Bottom Card */}
                <div className="pp-milestones-card">
                  <div className="pp-card-header">
                    <h3 className="pp-card-title">Progress milestones</h3>
                    <select className="pp-card-dropdown">
                      <option>Overall Care</option>
                      <option>Mouth Opening (Trismus)</option>
                      <option>Habit Cessation</option>
                    </select>
                  </div>

                  <div className="pp-milestones-grid">
                    {p.milestones.map((m, idx) => (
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
              </>
            )}

            {/* TAB CONTENT 2: PROGRESS & PLAN */}
            {activeTab === 'Progress & Plan' && (
              <div className="pp-card">
                <h3 className="pp-card-title" style={{ marginBottom: '14px' }}>
                  Care Pathway & Oncological Action Plan
                </h3>
                <p style={{ color: '#64748b', fontSize: '13px' }}>
                  Aarogya Drishti clinical triage supervised by Dr. Ananya Varma and Dr. Sandeep Kumar.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginTop: '16px' }}>
                  <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#2563eb' }}>PHASE 1</span>
                    <h4 style={{ margin: '6px 0', fontSize: '14px' }}>Frontline AI Oral Screening</h4>
                    <span style={{ color: '#16a34a', fontSize: '12px', fontWeight: 700 }}>● Completed (89% Concordance)</span>
                  </div>
                  <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#f59e0b' }}>PHASE 2</span>
                    <h4 style={{ margin: '6px 0', fontSize: '14px' }}>3-Way Specialist Teleconsult</h4>
                    <span style={{ color: '#d97706', fontSize: '12px', fontWeight: 700 }}>● Verified - Biopsy Endorsed</span>
                  </div>
                  <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748b' }}>PHASE 3</span>
                    <h4 style={{ margin: '6px 0', fontSize: '14px' }}>Histopathology & Staging</h4>
                    <span style={{ color: '#2563eb', fontSize: '12px', fontWeight: 700 }}>Scheduled at Area Hospital Paderu</span>
                  </div>
                </div>
              </div>
            )}

            {/* TAB CONTENT 3: VISITS */}
            {activeTab === 'Visits' && (
              <div className="pp-card">
                <h3 className="pp-card-title" style={{ marginBottom: '16px' }}>
                  Clinical Encounter History
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {[
                    { date: '15 Apr 2025', doctor: 'Dr. Ananya Varma, MD (Surgical Oncology)', place: 'Area Hospital Paderu', note: 'Punch biopsy performed under local anesthesia. Sample preserved in 10% neutral formalin and sent to histopathology.' },
                    { date: '08 Apr 2025', doctor: 'Dr. Sandeep Kumar, MBBS', place: 'G. Madugula PHC', note: 'Urgent teleconsultation referral initiated following Gemini AI visual concordance of 89% for right buccal mucosa ulcer.' },
                    { date: '02 Apr 2025', doctor: 'ANM Lakshmi Devi (GNM)', place: 'Kudumulu Sub-Centre', note: 'Field screening completed with Aarogya Drishti oral camera. Noted severe reverse chutta habit and trismus.' },
                  ].map((v, i) => (
                    <div key={i} style={{ padding: '14px 18px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <strong style={{ fontSize: '13px' }}>{v.doctor}</strong>
                        <span style={{ fontSize: '12px', color: '#64748b' }}>{v.date}</span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#0d9488', fontWeight: 700 }}>{v.place}</div>
                      <div style={{ fontSize: '12px', color: '#334155', marginTop: '6px', lineHeight: 1.4 }}>{v.note}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB CONTENT 4: DOCUMENTS */}
            {activeTab === 'Documents' && (
              <div className="pp-card">
                <h3 className="pp-card-title" style={{ marginBottom: '16px' }}>
                  Diagnostic Records & Histopathology Slips
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '14px' }}>
                  {[
                    { title: 'Oral Histopathology Report (H&E Stain)', size: '2.4 MB PDF', date: '15 Apr 2025' },
                    { title: 'High-Res Oral Freeze-Frame Scans (5 Views)', size: '14.8 MB DICOM', date: '08 Apr 2025' },
                    { title: 'Informed Consent Form (4 Clauses)', size: '180 KB PDF', date: '02 Apr 2025' },
                    { title: 'ITDA Paderu ₹500 Transport Voucher Pass', size: '240 KB PDF', date: '14 Apr 2025' },
                  ].map((doc, idx) => (
                    <div
                      key={idx}
                      onClick={handleDownloadRecord}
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
                          <span style={{ fontSize: '11px', color: '#64748b' }}>{doc.size} • {doc.date}</span>
                        </div>
                      </div>
                      <span style={{ color: '#2563eb', fontWeight: 800, fontSize: '13px' }}>↓</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
