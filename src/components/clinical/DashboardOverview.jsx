import React, { useState, useEffect } from 'react';
import {
  Users,
  UserCheck,
  UserPlus,
  Calendar,
  MoreHorizontal,
  FileText,
  Printer,
  ChevronLeft,
  ChevronRight,
  PhoneCall,
  ArrowUpRight,
  ArrowDownRight,
  TrendingUp,
  ExternalLink
} from 'lucide-react';
import {
  getAllPatients,
  syncPatientsFromServer,
  ITDA_PADERU_MANDALS,
} from '../../services/referralRoutingService';
import {
  fetchSchedules,
  fetchEhrDocuments,
  exportRowsToCsv,
} from '../../services/workflowService';

export default function DashboardOverview({
  onNavigate,
  onStartTeleconsult,
  onOpenReport,
  searchQuery = '',
  selectedPeriod = 'All Time',
}) {
  const [timeFilter, setTimeFilter] = useState('All');
  const [dayOffset, setDayOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState(new Date().getDate());
  const [patientsList, setPatientsList] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [ehrCount, setEhrCount] = useState(0);

  const loadOverview = async () => {
    try {
      const [schedRes, docs] = await Promise.all([
        fetchSchedules().catch(() => ({ slots: [] })),
        fetchEhrDocuments().catch(() => []),
        syncPatientsFromServer().catch(() => null),
      ]);
      const pts = getAllPatients();
      setPatientsList(
        pts.map((pt) => ({
          id: pt.id,
          name: pt.name,
          age: pt.age || parseInt(pt.ageSex, 10) || 40,
          gender: pt.gender || (pt.ageSex?.includes('/ F') ? 'Female' : 'Male'),
          abhaId: pt.abhaId || pt.id,
          dateTime: pt.registeredDate || 'Active',
          appointedFor:
            pt.oralLesionSite ||
            pt.symptoms?.[0]?.label ||
            pt.suspicionReason ||
            'Oral Screening',
          status: pt.status,
          mandal: pt.mandal || 'Paderu',
          raw: pt,
        }))
      );
      setSchedules(schedRes?.slots || []);
      setEhrCount(Array.isArray(docs) ? docs.length : 0);
    } catch {
      setPatientsList([]);
    }
  };

  useEffect(() => {
    loadOverview();
    window.addEventListener('aarogya_patients_updated', loadOverview);
    return () => window.removeEventListener('aarogya_patients_updated', loadOverview);
  }, [selectedPeriod]);

  const daysList = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset + i - 1);
    return {
      dayNum: d.getDate(),
      dayName: d.toLocaleDateString('en-US', { weekday: 'short' }),
    };
  });

  // Live SQLite Age Cohort Breakdown for Donut Chart
  const childCount = patientsList.filter((p) => Number(p.age) < 18).length;
  const youngAdultCount = patientsList.filter((p) => Number(p.age) >= 18 && Number(p.age) <= 35).length;
  const middleAdultCount = patientsList.filter((p) => Number(p.age) >= 36 && Number(p.age) <= 55).length;
  const olderCount = patientsList.filter((p) => Number(p.age) > 55).length;
  const donutTotal = Math.max(patientsList.length, 1);

  // Live Mandal Screenings vs Referrals Bar Chart
  const barChartData = ITDA_PADERU_MANDALS.slice(0, 6).map((m) => {
    const mPts = patientsList.filter((p) => (p.mandal || '').toLowerCase() === m.mandal.toLowerCase());
    const refs = mPts.filter((p) => p.status === 'referred_to_specialist' || p.status === 'urgent_referral').length;
    return {
      day: m.mandal.split(' ').pop().slice(0, 6),
      clinic: mPts.length,
      online: refs,
    };
  });
  const totalScreened = patientsList.length;
  const referredCount = patientsList.filter((p) => p.status === 'referred_to_specialist' || p.status === 'biopsy_endorsed').length;
  const bookedAppointments = schedules.filter((s) => s.status === 'booked');

  const q = searchQuery.toLowerCase().trim();
  const filteredPatients = patientsList.filter((pt) => {
    const matchesSearch =
      !q ||
      pt.name.toLowerCase().includes(q) ||
      pt.id.toLowerCase().includes(q) ||
      pt.appointedFor.toLowerCase().includes(q) ||
      (pt.mandal || '').toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (timeFilter === 'Referred') return pt.status === 'referred_to_specialist' || pt.status === 'biopsy_endorsed';
    if (timeFilter === 'Screened') return pt.status !== 'referred_to_specialist';
    return true;
  });

  const handleExportSummary = () => {
    exportRowsToCsv(
      'clinical_overview_patients.csv',
      ['Patient ID', 'Name', 'Age', 'Mandal', 'Assessment', 'Status'],
      filteredPatients.map((p) => [p.id, p.name, p.age, p.mandal, p.appointedFor, p.status])
    );
  };

  return (
    <div className="dashboard-content-area">
      {/* TOP ROW: 4 LIVE KPI STATS CARDS */}
      <div className="stats-grid">
        <div
          className="stat-card stat-card-blue"
          onClick={() => onNavigate('intake')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap">
            <Users size={24} />
          </div>
          <div className="stat-info">
            <div className="stat-title">Registered Patients</div>
            <div className="stat-value-row">
              <span className="stat-number">{totalScreened}</span>
              <span className="trend-badge trend-up">
                <ArrowUpRight size={13} /> SQLite Live
              </span>
            </div>
          </div>
        </div>

        <div
          className="stat-card stat-card-pink"
          onClick={() => onNavigate('ehr')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap">
            <UserCheck size={24} />
          </div>
          <div className="stat-info">
            <div className="stat-title">EHR Vault Documents</div>
            <div className="stat-value-row">
              <span className="stat-number">{ehrCount}</span>
              <span className="trend-badge trend-up">
                <ArrowUpRight size={13} /> Archived
              </span>
            </div>
          </div>
        </div>

        <div
          className="stat-card stat-card-green"
          onClick={() => onNavigate('intake')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap">
            <UserPlus size={24} />
          </div>
          <div className="stat-info">
            <div className="stat-title">Specialist Referrals</div>
            <div className="stat-value-row">
              <span className="stat-number">{referredCount}</span>
              <span className="trend-badge trend-up">
                <ArrowUpRight size={13} /> Active Triage
              </span>
            </div>
          </div>
        </div>

        <div
          className="stat-card stat-card-peach"
          onClick={() => onNavigate('consultations')}
          style={{ cursor: 'pointer' }}
        >
          <div className="stat-icon-wrap">
            <Calendar size={24} />
          </div>
          <div className="stat-info">
            <div className="stat-title">Booked Consultations</div>
            <div className="stat-value-row">
              <span className="stat-number">{bookedAppointments.length}</span>
              <span className="trend-badge trend-up">
                <ArrowUpRight size={13} /> {schedules.length} Slots
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* MIDDLE ROW: 3 LIVE CHARTS */}
      <div className="charts-grid">
        <div className="chart-card">
          <div className="chart-header">
            <h3 className="chart-title">Mandal Screening vs Referral</h3>
            <button className="more-btn" title="Export CSV" onClick={handleExportSummary}>
              <MoreHorizontal size={18} />
            </button>
          </div>

          <div className="bar-chart-container">
            <div className="chart-tooltip-badge">
              <span className="tooltip-item">
                <span className="dot-clinic" /> Screened: {totalScreened}
              </span>
              <span className="tooltip-item">
                <span className="dot-online" /> Referred: {referredCount}
              </span>
            </div>

            <div className="bars-group">
              {barChartData.map((b) => (
                <div key={b.day} className="bar-col">
                  <div className="stacked-bar">
                    <div
                      className="bar-segment-clinic"
                      style={{ height: `${Math.max(8, b.clinic * 14)}px` }}
                      title={`${b.day} Screened: ${b.clinic}`}
                    />
                    <div
                      className="bar-segment-online"
                      style={{ height: `${Math.max(4, b.online * 14)}px` }}
                      title={`${b.day} Referred: ${b.online}`}
                    />
                  </div>
                  <span className="bar-day-label">{b.day}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="chart-card">
          <div className="chart-header">
            <h3 className="chart-title">Schedule Activity Trend</h3>
            <button className="more-btn" title="Open Consultations" onClick={() => onNavigate('consultations')}>
              <MoreHorizontal size={18} />
            </button>
          </div>

          <div className="line-chart-container">
            <div className="visitors-pin">{totalScreened} Cases Tracked</div>

            <svg
              className="line-chart-svg"
              viewBox="0 0 320 120"
              preserveAspectRatio="none"
            >
              <polyline
                fill="none"
                stroke="#0d9488"
                strokeWidth="2.5"
                strokeLinecap="round"
                points={barChartData
                  .map((b, i) => `${15 + i * 56},${105 - Math.min(85, (b.clinic + b.online) * 14)}`)
                  .join(' ')}
              />
              {barChartData.map((b, i) => (
                <circle
                  key={b.day}
                  cx={15 + i * 56}
                  cy={105 - Math.min(85, (b.clinic + b.online) * 14)}
                  r="4"
                  fill="#ffffff"
                  stroke="#0d9488"
                  strokeWidth="2"
                />
              ))}
            </svg>

            <div className="line-days-row">
              {barChartData.map((b) => (
                <span key={b.day}>{b.day}</span>
              ))}
            </div>
          </div>
        </div>

        {/* Patient Overview Donut */}
        <div className="chart-card">
          <div className="chart-header">
            <h3 className="chart-title">Patient Age Distribution</h3>
            <button className="more-btn" title="Export Patient CSV" onClick={handleExportSummary}>
              <MoreHorizontal size={18} />
            </button>
          </div>

          <div className="donut-chart-wrap">
            {(() => {
              const circ = 402;
              const seg1 = Math.round((youngAdultCount / donutTotal) * circ);
              const seg2 = Math.round((middleAdultCount / donutTotal) * circ);
              const seg3 = Math.round((olderCount / donutTotal) * circ);
              const seg4 = Math.round((childCount / donutTotal) * circ);
              return (
                <svg width="170" height="170" viewBox="0 0 170 170">
                  <circle cx="85" cy="85" r="64" fill="transparent" stroke="#f1f5f9" strokeWidth="18" />
                  <circle cx="85" cy="85" r="64" fill="transparent" stroke="#0d9488" strokeWidth="18" strokeDasharray={`${seg1} ${circ}`} strokeDashoffset="0" />
                  <circle cx="85" cy="85" r="64" fill="transparent" stroke="#f43f5e" strokeWidth="18" strokeDasharray={`${seg2} ${circ}`} strokeDashoffset={-seg1} />
                  <circle cx="85" cy="85" r="64" fill="transparent" stroke="#10b981" strokeWidth="18" strokeDasharray={`${seg3} ${circ}`} strokeDashoffset={-(seg1 + seg2)} />
                  <circle cx="85" cy="85" r="64" fill="transparent" stroke="#f59e0b" strokeWidth="18" strokeDasharray={`${seg4} ${circ}`} strokeDashoffset={-(seg1 + seg2 + seg3)} />
                </svg>
              );
            })()}

            <div className="donut-center-text">
              <div className="donut-total-num">{patientsList.length}</div>
              <div className="donut-total-lbl">Total</div>
            </div>

            <div className="donut-tags">
              <div className="donut-tag tag-child">{childCount}<br /><small>&lt;18</small></div>
              <div className="donut-tag tag-adult">{youngAdultCount}<br /><small>18-35</small></div>
              <div className="donut-tag tag-older">{middleAdultCount}<br /><small>36-55</small></div>
              <div className="donut-tag tag-teen">{olderCount}<br /><small>56+</small></div>
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM ROW: PATIENTS TABLE + UPCOMING APPOINTMENTS */}
      <div className="bottom-grid">
        <div className="table-card">
          <div className="table-header-row">
            <h3 className="table-title">Patients ({filteredPatients.length})</h3>
            <div className="tab-filter-pill-group">
              {['All', 'Referred', 'Screened'].map((tab) => (
                <button
                  key={tab}
                  className={`tab-pill ${timeFilter === tab ? 'active' : ''}`}
                  onClick={() => setTimeFilter(tab)}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="patients-table">
              <thead>
                <tr>
                  <th>NAME</th>
                  <th>AGE</th>
                  <th>REGISTERED / MANDAL</th>
                  <th>ASSESSMENT</th>
                  <th>REPORT</th>
                  <th>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filteredPatients.map((pt) => (
                  <tr key={pt.id}>
                    <td>
                      <div className="patient-cell">
                        <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: '#e0f2fe', color: '#0369a1', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>
                          {pt.name.charAt(0)}
                        </div>
                        <span className="patient-cell-name">{pt.name}</span>
                      </div>
                    </td>
                    <td>
                      <span className="age-badge">{pt.age}</span>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                        {pt.dateTime} • {pt.mandal}
                      </span>
                    </td>
                    <td>
                      <span className="appointed-tag">{pt.appointedFor}</span>
                    </td>
                    <td>
                      <button
                        className="report-cell-btn"
                        onClick={() => onOpenReport(pt)}
                        title="View Clinical Summary"
                      >
                        <FileText size={13} />
                        <span>View</span>
                      </button>
                    </td>
                    <td>
                      <div className="action-btns-cell">
                        <button
                          className="btn-view-text"
                          onClick={() => onOpenReport(pt)}
                        >
                          View
                        </button>
                        <button
                          className="btn-icon-action"
                          title="Launch Teleconsult"
                          onClick={() => onStartTeleconsult(pt)}
                        >
                          <PhoneCall size={15} />
                        </button>
                        <button
                          className="btn-icon-action"
                          title="Open EHR Vault"
                          onClick={() => onNavigate('ehr')}
                        >
                          <MoreHorizontal size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Upcoming Appointments Widget */}
        <div className="upcoming-card">
          <h3 className="upcoming-title">Upcoming Consultations</h3>

          <div className="calendar-strip-header">
            <button className="cal-nav-btn" title="Previous week" onClick={() => setDayOffset((d) => d - 7)}>
              <ChevronLeft size={16} />
            </button>
            <span className="calendar-month-name">
              {new Date(Date.now() + dayOffset * 86400000).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </span>
            <button className="cal-nav-btn" title="Next week" onClick={() => setDayOffset((d) => d + 7)}>
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="calendar-days-strip">
            {daysList.map((d) => (
              <button
                key={d.dayNum}
                className={`day-pill ${selectedDay === d.dayNum ? 'active' : ''}`}
                onClick={() => setSelectedDay(d.dayNum)}
              >
                <span className="day-pill-number">{d.dayNum}</span>
                <span className="day-pill-name">{d.dayName}</span>
              </button>
            ))}
          </div>

          <div className="upcoming-list">
            {(schedules.length > 0 ? schedules : []).slice(0, 6).map((ua) => {
              const isOnline = ua.status === 'booked';
              const displayName = ua.patientName || ua.clinicianName;
              return (
                <div key={ua.id} className="upcoming-item">
                  <div className="upcoming-patient-left">
                    <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#f0fdfa', color: '#0d9488', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>
                      {displayName.charAt(0)}
                    </div>
                    <div>
                      <div className="upcoming-name">{displayName}</div>
                      <div className="upcoming-time">{ua.slotDate} • {ua.slotTime}</div>
                    </div>
                  </div>

                  <div className="upcoming-actions-right">
                    <span className={isOnline ? 'status-pill-online' : 'status-pill-offline'}>
                      {ua.status}
                    </span>

                    {isOnline ? (
                      <button
                        className="btn-teleconsult-call"
                        title="Start Teleconsultation Video Call"
                        onClick={() => onStartTeleconsult({ id: ua.patientId, name: displayName, doctor: ua.clinicianName })}
                      >
                        <PhoneCall size={15} />
                      </button>
                    ) : (
                      <button
                        className="btn-icon-action"
                        title="Book / Manage Consultations"
                        onClick={() => onNavigate('consultations')}
                      >
                        <MoreHorizontal size={15} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

