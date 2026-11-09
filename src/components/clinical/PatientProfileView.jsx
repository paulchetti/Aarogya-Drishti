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
  LayoutDashboard,
  Users,
  ClipboardList,
  Settings,
  LogOut,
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

  // 3D Brain / Oral Cavity Zoom & View State
  const [zoomLevel, setZoomLevel] = useState(1);
  const [activeZone, setActiveZone] = useState('Alarming areas');

  // Fallback demo patient (matches source image with Aarogya Drishti clinical depth)
  const defaultPatient = {
    id: '3260-96304953',
    altId: 'ADP-2026-0046',
    name: 'Jennifer Parkins',
    gender: 'Female',
    age: 76,
    dob: '15 May 1959 (76 y.o.)',
    location: 'Budapest, Hungary',
    phone: '+36 20 849 1920',
    avatar:
      'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=400&q=80',
    diagnoses: [
      {
        name: 'Oral Squamous Cell Carcinoma (cT2 N0)',
        time: '1 months ago',
        icon: 'rose',
        status: 'Biopsy Confirmed',
      },
      {
        name: 'Palatal Keratosis (Adda Poga)',
        time: '3 months ago',
        icon: 'amber',
        status: 'Pre-Cancerous',
      },
      {
        name: 'Oral Submucous Fibrosis (Grade II)',
        time: '3,5 months ago',
        icon: 'blue',
        status: 'Trismus Staging',
      },
    ],
    disorders: {
      category: 'Oral Oncology & Habits',
      items: [
        { cat: 'Habits', tags: ['Adda Poga (8y)', 'Gutkha (Daily)', 'Chutta'] },
        { cat: 'Lesion', tags: ['Erythroplakia', 'Lateral Tongue', '4mm Depth'] },
        { cat: 'Speech', tags: ['Dysarthria', 'Apraxia'] },
        { cat: 'Physical', tags: ['Trismus (28mm)', 'Arthritis'] },
      ],
    },
    performancePercent: 68,
    completionPercent: 73,
    milestones: [
      { name: 'Speech comprehension', current: '11.8s', pct: 75, color: 'blue' },
      { name: 'Mouth opening / Trismus', current: '28 mm', pct: 65, color: 'pink' },
      { name: 'Lesion healing index', current: '68%', pct: 68, color: 'amber' },
    ],
  };

  // Merge provided patient with default visual fidelity
  const p = patient
    ? {
        ...defaultPatient,
        id: patient.id || defaultPatient.id,
        name: patient.name || defaultPatient.name,
        gender: patient.gender || (patient.ageSex?.includes('F') ? 'Female' : 'Male'),
        age: patient.age || 46,
        dob: patient.dob || `15 Aug ${1980 - (parseInt(patient.age, 10) || 45)} (${patient.age || 46} y.o.)`,
        location: patient.village ? `${patient.village}, ${patient.mandal || 'Paderu'}` : defaultPatient.location,
        phone: patient.phone || defaultPatient.phone,
        avatar:
          patient.avatar ||
          (patient.gender === 'Female' || patient.ageSex?.includes('F')
            ? 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=400&q=80'
            : 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80'),
      }
    : defaultPatient;

  const handleCopyId = () => {
    navigator.clipboard?.writeText(p.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadRecord = () => {
    window.print();
  };

  const doctorName = currentUser?.name || 'Dr. Lopez';
  const doctorRole = currentUser?.role || 'Neurologist';
  const doctorAvatar =
    currentUser?.avatar ||
    'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=120&q=80';

  return (
    <div className="patient-profile-root">
      {/* --------------------------------------------------------------------
          1. LEFT DARK SIDEBAR RAIL (Exact match to Source Image 1)
          -------------------------------------------------------------------- */}
      <aside className="pp-sidebar-rail">
        <div>
          {/* Top Logo Badge (Soft Pink Pill) */}
          <div className="pp-rail-logo" onClick={onBack} title="Back to Dashboard">
            <Heart size={22} fill="currentColor" />
          </div>

          {/* Navigation Icons Rail */}
          <nav className="pp-rail-nav">
            <button
              type="button"
              className="pp-rail-btn"
              onClick={onBack}
              title="Dashboard"
            >
              <LayoutDashboard size={20} />
            </button>

            <button
              type="button"
              className="pp-rail-btn active"
              title="Patients (Active)"
            >
              <Users size={20} />
            </button>

            <button
              type="button"
              className="pp-rail-btn"
              onClick={onScheduleVisit}
              title="Calendar & Appointments"
            >
              <Calendar size={20} />
            </button>

            <button
              type="button"
              className="pp-rail-btn"
              title="Requests & Orders"
            >
              <ClipboardList size={20} />
            </button>

            <button
              type="button"
              className="pp-rail-btn"
              title="Messages"
            >
              <MessageSquare size={20} />
              <span className="pp-rail-badge">1</span>
            </button>
          </nav>
        </div>

        {/* Bottom Rail Icons */}
        <div className="pp-rail-bottom">
          <button type="button" className="pp-rail-btn" title="Settings">
            <Settings size={20} />
          </button>
          <button
            type="button"
            className="pp-rail-btn"
            onClick={onBack}
            title="Exit Patient View"
          >
            <LogOut size={20} />
          </button>
        </div>
      </aside>

      {/* --------------------------------------------------------------------
          2. MAIN CONTENT VIEWPORT
          -------------------------------------------------------------------- */}
      <main className="pp-main-viewport">
        {/* Top App Bar Header */}
        <header className="pp-topbar">
          <button type="button" className="pp-back-btn" onClick={onBack}>
            <ArrowLeft size={18} />
            <span>Patients</span>
          </button>

          <div className="pp-topbar-right">
            {/* Doctor Profile Pill */}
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
            3. TWO-COLUMN PATIENT CLINICAL GRID
            ------------------------------------------------------------------ */}
        <div className="pp-content-grid">
          {/* ----------------------------------------------------------------
              LEFT COLUMN: PATIENT PROFILE SUMMARY CARD
              ---------------------------------------------------------------- */}
          <div className="pp-profile-card">
            {/* Avatar */}
            <div className="pp-avatar-wrap">
              <img src={p.avatar} alt={p.name} className="pp-avatar-img" />
            </div>

            {/* Name & Gender */}
            <h2 className="pp-patient-name">{p.name}</h2>
            <div className="pp-patient-gender">{p.gender}</div>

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
                title="Send Clinical Notification / SMS"
              >
                <MessageSquare size={17} />
              </button>

              <button
                type="button"
                className="pp-download-btn"
                onClick={handleDownloadRecord}
                title="Download / Print Full Patient Record"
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
              <span className="pp-info-label">Id</span>
              <span className="pp-info-val">
                <span>{p.id}</span>
                <span onClick={handleCopyId} title="Copy ID">
                  {copied ? (
                    <Check size={13} color="#16a34a" />
                  ) : (
                    <Copy size={13} className="pp-copy-icon" />
                  )}
                </span>
              </span>
            </div>

            {/* Disorders / Conditions */}
            <div className="pp-disorders-header">
              <span className="pp-section-title" style={{ margin: 0 }}>
                Disorders
              </span>
              <span className="pp-disorders-select">Neurological ˅</span>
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
                          tag.includes('Erythroplakia') ||
                          tag.includes('Adda Poga') ||
                          tag.includes('Carcinoma')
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
              <span>View detailed record</span>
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

            {/* TAB CONTENT 1: OVERVIEW (Source Image 1 Design) */}
            {activeTab === 'Overview' && (
              <>
                {/* Dual Cards Row 1: Recent Diagnoses + Brain / Oral Cavity State */}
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
                            <div className="pp-diag-time">{diag.time}</div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <span
                      className="pp-card-view-all"
                      onClick={() => setActiveTab('Visits')}
                    >
                      <span>View all</span>
                      <span>→</span>
                    </span>
                  </div>

                  {/* Card 2: Brain State / Oral Cavity State (Interactive 3D Anatomical Map) */}
                  <div className="pp-card pp-brain-state-card">
                    <div className="pp-card-header">
                      <h3 className="pp-card-title">Brain state</h3>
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

                      {/* 3D Brain / Oral Cavity Illustration with Pins */}
                      <div className="pp-brain-visual-wrap">
                        <svg
                          viewBox="0 0 240 180"
                          style={{
                            width: '210px',
                            height: '150px',
                            transform: `scale(${zoomLevel})`,
                            transition: 'transform 0.2s ease',
                          }}
                        >
                          <defs>
                            {/* Realistic Soft 3D Brain Shading */}
                            <linearGradient
                              id="brainPink"
                              x1="0%"
                              y1="0%"
                              x2="100%"
                              y2="100%"
                            >
                              <stop offset="0%" stopColor="#fca5a5" />
                              <stop offset="40%" stopColor="#f472b6" />
                              <stop offset="85%" stopColor="#db2777" />
                              <stop offset="100%" stopColor="#9d174d" />
                            </linearGradient>
                            <filter
                              id="brainShadow"
                              x="-20%"
                              y="-20%"
                              width="140%"
                              height="140%"
                            >
                              <feDropShadow
                                dx="0"
                                dy="8"
                                stdDeviation="12"
                                floodColor="#f472b6"
                                floodOpacity="0.35"
                              />
                            </filter>
                          </defs>

                          {/* Base Shadow Oval */}
                          <ellipse
                            cx="120"
                            cy="158"
                            rx="74"
                            ry="12"
                            fill="#e2e8f0"
                            opacity="0.6"
                          />
                          <ellipse
                            cx="120"
                            cy="158"
                            rx="85"
                            ry="14"
                            fill="none"
                            stroke="#cbd5e1"
                            strokeWidth="1.2"
                            strokeDasharray="4 4"
                          />

                          {/* Realistic Anatomical Brain Lobes */}
                          <g filter="url(#brainShadow)">
                            {/* Occipital & Parietal folds */}
                            <path
                              d="M 60,110 C 45,95 48,70 65,55 C 80,40 110,38 135,42 C 160,38 185,46 195,65 C 205,85 195,115 175,128 C 155,140 135,142 115,138 C 95,145 75,135 60,110 Z"
                              fill="url(#brainPink)"
                            />

                            {/* Sulci and gyri lines (anatomical brain curves) */}
                            <path
                              d="M 75,65 C 85,75 100,70 115,80 C 130,90 145,85 160,95 C 175,105 185,95 190,85"
                              fill="none"
                              stroke="#be185d"
                              strokeWidth="3.5"
                              strokeLinecap="round"
                              opacity="0.65"
                            />
                            <path
                              d="M 65,95 C 80,100 95,115 115,110 C 135,105 155,120 170,115"
                              fill="none"
                              stroke="#be185d"
                              strokeWidth="3.5"
                              strokeLinecap="round"
                              opacity="0.65"
                            />
                            <path
                              d="M 105,45 C 115,58 130,55 140,68 C 150,75 165,70 175,60"
                              fill="none"
                              stroke="#be185d"
                              strokeWidth="3"
                              strokeLinecap="round"
                              opacity="0.65"
                            />
                            <path
                              d="M 85,85 C 95,95 105,92 120,100"
                              fill="none"
                              stroke="#fbcfe8"
                              strokeWidth="2"
                              strokeLinecap="round"
                              opacity="0.9"
                            />
                          </g>

                          {/* Interactive Pin 1 (Alarming Hotspot - Royal Blue) */}
                          <circle cx="155" cy="74" r="5.5" fill="#2563eb" />
                          <circle
                            cx="155"
                            cy="74"
                            r="8.5"
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth="2"
                          />

                          {/* Interactive Pin 2 (Parietal Hotspot - Royal Blue) */}
                          <circle cx="105" cy="115" r="5" fill="#2563eb" />
                          <circle
                            cx="105"
                            cy="115"
                            r="7.5"
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth="2"
                          />

                          {/* Interactive Pin 3 (Frontal Hotspot) */}
                          <circle cx="78" cy="98" r="4.5" fill="#2563eb" />
                          <circle
                            cx="78"
                            cy="98"
                            r="6.5"
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth="1.5"
                          />
                        </svg>

                        {/* Interactive Rotation Indicator Pill */}
                        <div className="pp-rotation-ctrl">
                          <span>◂</span>
                          <span style={{ fontSize: '10px' }}>●</span>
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
                          <option>All time</option>
                        </select>

                        <div className="pp-brain-filter-item">Visit history</div>
                        <div className="pp-brain-filter-item">Diagnoses</div>
                        <div className="pp-brain-filter-item">Scans</div>
                        <div
                          className="pp-brain-filter-item alert"
                          onClick={() => setActiveZone('Alarming areas')}
                        >
                          Alarming areas
                        </div>
                        <div
                          className="pp-brain-filter-item"
                          onClick={() => setActiveZone('Stable areas')}
                        >
                          Stable areas
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dual Cards Row 2: Monthly Progress Radial Gauge + Performance Line Chart */}
                <div className="pp-bottom-cards-row">
                  {/* Card 3: Monthly Progress Radial Gauge */}
                  <div className="pp-card pp-progress-card">
                    <div className="pp-card-header">
                      <h3 className="pp-card-title">Monthly progress</h3>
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
                          strokeDashoffset="65"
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
                        of planned tasks completed
                      </div>
                    </div>
                  </div>

                  {/* Card 4: Performance Line Chart */}
                  <div className="pp-card pp-performance-card">
                    <div className="pp-card-header">
                      <h3 className="pp-card-title">Performance</h3>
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
                              stopColor="#3b82f6"
                              stopOpacity="0.25"
                            />
                            <stop
                              offset="100%"
                              stopColor="#3b82f6"
                              stopOpacity="0.0"
                            />
                          </linearGradient>
                        </defs>

                        {/* Subtle Horizontal Grid lines */}
                        <line
                          x1="0"
                          y1="10"
                          x2="460"
                          y2="10"
                          stroke="#f1f5f9"
                          strokeWidth="1"
                        />
                        <line
                          x1="0"
                          y1="45"
                          x2="460"
                          y2="45"
                          stroke="#f1f5f9"
                          strokeWidth="1"
                        />
                        <line
                          x1="0"
                          y1="80"
                          x2="460"
                          y2="80"
                          stroke="#f1f5f9"
                          strokeWidth="1"
                        />
                        <line
                          x1="0"
                          y1="115"
                          x2="460"
                          y2="115"
                          stroke="#f1f5f9"
                          strokeWidth="1"
                        />

                        {/* Smooth Area Gradient */}
                        <path
                          d="M 20,125 C 60,125 75,100 120,95 C 160,90 200,88 240,88 C 280,88 290,45 320,45 C 345,45 370,60 400,40 C 430,25 450,20 460,18 L 460,135 L 20,135 Z"
                          fill="url(#perfAreaGrad)"
                        />

                        {/* Smooth Blue Line */}
                        <path
                          d="M 20,125 C 60,125 75,100 120,95 C 160,90 200,88 240,88 C 280,88 290,45 320,45 C 345,45 370,60 400,40 C 430,25 450,20 460,18"
                          fill="none"
                          stroke="#3b82f6"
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
                    <h3 className="pp-card-title">Progress</h3>
                    <select className="pp-card-dropdown">
                      <option>Overall</option>
                      <option>Speech</option>
                      <option>Cognitive</option>
                    </select>
                  </div>

                  <div className="pp-milestones-grid">
                    {p.milestones.map((m, idx) => (
                      <div key={idx} className="pp-milestone-item">
                        <div className="pp-milestone-label">
                          <span>{m.name}</span>
                          <span style={{ color: '#64748b', fontWeight: 600 }}>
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
                  Treatment pathway supervised by Dr. Ananya Varma and Dr. Sandeep Kumar.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginTop: '16px' }}>
                  <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#2563eb' }}>PHASE 1</span>
                    <h4 style={{ margin: '6px 0', fontSize: '14px' }}>Biopsy & Histopathology</h4>
                    <span style={{ color: '#16a34a', fontSize: '12px', fontWeight: 700 }}>● Completed</span>
                  </div>
                  <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#f59e0b' }}>PHASE 2</span>
                    <h4 style={{ margin: '6px 0', fontSize: '14px' }}>Tumor Board Workup</h4>
                    <span style={{ color: '#d97706', fontSize: '12px', fontWeight: 700 }}>● In Progress</span>
                  </div>
                  <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748b' }}>PHASE 3</span>
                    <h4 style={{ margin: '6px 0', fontSize: '14px' }}>Surgical Excision & Reconstruction</h4>
                    <span style={{ color: '#64748b', fontSize: '12px', fontWeight: 700 }}>Scheduled May 2025</span>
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
                    { date: '15 Apr 2025', doctor: 'Dr. Ananya Varma, MD', place: 'Area Hospital Paderu', note: 'Punch biopsy performed under local anesthesia. Sample sent to KGH pathology.' },
                    { date: '08 Apr 2025', doctor: 'Dr. Sandeep Kumar, MBBS', place: 'G. Madugula PHC', note: 'Urgent referral initiated following AI visual concordance of 89% for right buccal mucosa ulcer.' },
                    { date: '02 Apr 2025', doctor: 'ANM Lakshmi Devi', place: 'Kudumulu Sub-Centre', note: 'Field screening completed with Aarogya Drishti oral camera.' },
                  ].map((v, i) => (
                    <div key={i} style={{ padding: '12px 16px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <strong style={{ fontSize: '13px' }}>{v.doctor}</strong>
                        <span style={{ fontSize: '12px', color: '#64748b' }}>{v.date}</span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#0d9488', fontWeight: 600 }}>{v.place}</div>
                      <div style={{ fontSize: '12px', color: '#334155', marginTop: '4px' }}>{v.note}</div>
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
