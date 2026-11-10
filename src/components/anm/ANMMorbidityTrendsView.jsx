import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  Activity,
  AlertTriangle,
  PieChart,
  BarChart,
  Calendar,
  ShieldAlert,
  Flame,
  CheckCircle
} from 'lucide-react';
import { fetchNcdScreenings, fetchMaternalChildRecords } from '../../services/workflowService';
import { getAllPatients, syncPatientsFromServer, ITDA_PADERU_MANDALS } from '../../services/referralRoutingService';

export default function ANMMorbidityTrendsView() {
  const [selectedSeason, setSelectedSeason] = useState('ALL');
  const [patients, setPatients] = useState([]);
  const [ncdScreenings, setNcdScreenings] = useState([]);
  const [mchRecords, setMchRecords] = useState([]);

  const refreshMorbidity = async () => {
    try {
      const [ncd, mch] = await Promise.all([
        fetchNcdScreenings().catch(() => []),
        fetchMaternalChildRecords().catch(() => []),
        syncPatientsFromServer().catch(() => null),
      ]);
      setNcdScreenings(ncd || []);
      setMchRecords(mch || []);
      setPatients(getAllPatients());
    } catch {
      setPatients(getAllPatients());
    }
  };

  useEffect(() => {
    refreshMorbidity();
    window.addEventListener('aarogya_patients_updated', refreshMorbidity);
    return () => window.removeEventListener('aarogya_patients_updated', refreshMorbidity);
  }, []);

  const htnCases = ncdScreenings.filter((s) => (s.bpSystolic || 0) >= 140 || (s.bpDiastolic || 0) >= 90).length;
  const diabetesCases = ncdScreenings.filter((s) => (s.bloodSugar || 0) >= 180).length;
  const oralLesionCases =
    patients.filter((p) => p.aiAssessment?.finding === 'suspicious_finding' || p.oralLesionSite || (p.suspicionScore && parseInt(p.suspicionScore, 10) >= 60)).length +
    ncdScreenings.filter((s) => s.oralLesionFlag).length;
  const tobaccoHabitCases = patients.filter((p) => Array.isArray(p.exposureHistory) && p.exposureHistory.some((e) => e.active)).length;
  const ancHighRisk = mchRecords.filter((m) => String(m.recordType || '').toUpperCase() === 'ANC' && m.riskFlag && m.riskFlag !== 'Normal').length;
  const totalEvaluated = Math.max(1, patients.length + ncdScreenings.length);

  const monthlyTrends = ITDA_PADERU_MANDALS.slice(0, 6).map((m) => {
    const ml = m.mandal.toLowerCase();
    const mPts = patients.filter((p) => (p.mandal || '').toLowerCase() === ml);
    const mNcd = ncdScreenings.filter((s) => (s.mandal || '').toLowerCase() === ml);
    return {
      month: m.mandal.split(' ').pop().slice(0, 8),
      htn: mNcd.filter((s) => s.bpSystolic >= 140).length,
      diabetes: mNcd.filter((s) => s.bloodSugar >= 180).length,
      tobacco: mPts.filter((p) => p.exposureHistory?.some((e) => e.active)).length,
      oralLesion: mPts.filter((p) => p.aiAssessment?.finding === 'suspicious_finding' || p.status === 'referred_to_specialist').length + mNcd.filter((s) => s.oralLesionFlag).length,
    };
  });

  const allCategories = [
    { name: 'Suspicious Oral Lesions & Pre-Cancer', group: 'ORAL', cases: oralLesionCases, percent: Math.round((oralLesionCases / totalEvaluated) * 100), color: '#9333ea', riskTier: 'Urgent Teleconsult / Biopsy' },
    { name: 'Active Tobacco / Smokeless Exposure', group: 'ORAL', cases: tobaccoHabitCases, percent: Math.round((tobaccoHabitCases / totalEvaluated) * 100), color: '#d97706', riskTier: 'Cessation Counseling' },
    { name: 'Hypertension (BP >= 140/90)', group: 'NCD', cases: htnCases, percent: Math.round((htnCases / totalEvaluated) * 100), color: '#ff7a00', riskTier: 'Active NCD Screening' },
    { name: 'Elevated Blood Sugar / Diabetes', group: 'NCD', cases: diabetesCases, percent: Math.round((diabetesCases / totalEvaluated) * 100), color: '#0052cc', riskTier: 'Fasting Sugar Follow-up' },
    { name: 'High-Risk Pregnancy & Maternal Anemia', group: 'MCH', cases: ancHighRisk, percent: Math.round((ancHighRisk / totalEvaluated) * 100), color: '#dc2626', riskTier: '100% Tracked by ANM' },
  ];

  const diseaseCategories = selectedSeason === 'ALL' ? allCategories : allCategories.filter((c) => c.group === selectedSeason);

  return (
    <div style={{ padding: '24px', background: '#f8fafc' }}>
      {/* HEADER & FILTER */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '22px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
            Epidemiological Morbidity Trends &amp; Disease Surveillance
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            Live disease incidence computed from {patients.length} Oral Triage &amp; {ncdScreenings.length} Field NCD Screenings
          </p>
        </div>
        <select
          value={selectedSeason}
          onChange={(e) => setSelectedSeason(e.target.value)}
          style={{ padding: '8px 16px', borderRadius: '20px', border: '1px solid #cbd5e1', background: '#ffffff', fontWeight: 700, fontSize: '0.84rem' }}
        >
          <option value="ALL">All Cohorts ({allCategories.length} Metrics)</option>
          <option value="ORAL">Oral Lesions &amp; Tobacco Cohort</option>
          <option value="NCD">Hypertension &amp; Diabetes</option>
          <option value="MCH">Maternal High-Risk</option>
        </select>
      </div>

      {/* TOP SUMMARY STATS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '26px' }}>
        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '18px', border: '1px solid #fed7aa', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: '#ea580c', fontWeight: 700, textTransform: 'uppercase' }}>Hypertension Cases</span>
            <Activity size={18} color="#ea580c" />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginTop: '6px' }}>{htnCases} Flagged</div>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>BP &ge; 140/90 in SQLite NCD Register</span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '18px', border: '1px solid #e9d5ff', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: '#9333ea', fontWeight: 700, textTransform: 'uppercase' }}>Oral Lesion Alerts</span>
            <AlertTriangle size={18} color="#9333ea" />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#9333ea', marginTop: '6px' }}>{oralLesionCases} Cases</div>
          <span style={{ fontSize: '0.75rem', color: '#9333ea', fontWeight: 600 }}>{tobaccoHabitCases} Active Tobacco Users</span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '18px', border: '1px solid #bbf7d0', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: '#16a34a', fontWeight: 700, textTransform: 'uppercase' }}>Elevated Blood Sugar</span>
            <CheckCircle size={18} color="#16a34a" />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#16a34a', marginTop: '6px' }}>{diabetesCases} Citizens</div>
          <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600 }}>RBS &ge; 180 mg/dL Monitored</span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '18px', border: '1px solid #fee2e2', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: '#dc2626', fontWeight: 700, textTransform: 'uppercase' }}>High-Risk ANC Cohort</span>
            <ShieldAlert size={18} color="#dc2626" />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#dc2626', marginTop: '6px' }}>{ancHighRisk} Mothers</div>
          <span style={{ fontSize: '0.75rem', color: '#dc2626', fontWeight: 600 }}>Tracked under RCH Portal</span>
        </div>
      </div>

      {/* SVG EPIDEMIOLOGICAL MORBIDITY CHART */}
      <div style={{ background: '#ffffff', borderRadius: '18px', padding: '24px', border: '1px solid #e2e8f0', marginBottom: '26px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
              ITDA Paderu Mandal Disease Burden Distribution
            </h4>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
              Live SQLite breakdown across primary catchment mandals
            </span>
          </div>

          <div style={{ display: 'flex', gap: '14px', fontSize: '0.75rem', fontWeight: 700 }}>
            <span style={{ color: '#ff7a00' }}>● HTN</span>
            <span style={{ color: '#0052cc' }}>● High Sugar</span>
            <span style={{ color: '#16a34a' }}>● Tobacco</span>
            <span style={{ color: '#9333ea' }}>● Oral Lesions</span>
          </div>
        </div>

        {/* SVG BARS */}
        <div style={{ overflowX: 'auto' }}>
          <svg viewBox="0 0 700 220" style={{ width: '100%', minWidth: '550px', height: '220px' }}>
            <line x1="40" y1="20" x2="680" y2="20" stroke="#f1f5f9" strokeWidth="1" />
            <line x1="40" y1="70" x2="680" y2="70" stroke="#f1f5f9" strokeWidth="1" />
            <line x1="40" y1="120" x2="680" y2="120" stroke="#f1f5f9" strokeWidth="1" />
            <line x1="40" y1="170" x2="680" y2="170" stroke="#e2e8f0" strokeWidth="1.5" />

            {(() => {
              const peak = Math.max(4, ...monthlyTrends.flatMap((x) => [x.htn, x.diabetes, x.tobacco, x.oralLesion]));
              return (
                <>
                  <text x="15" y="25" fill="#94a3b8" fontSize="10" fontWeight="600">{peak}</text>
                  <text x="15" y="75" fill="#94a3b8" fontSize="10" fontWeight="600">{Math.round(peak * 0.66)}</text>
                  <text x="15" y="125" fill="#94a3b8" fontSize="10" fontWeight="600">{Math.round(peak * 0.33)}</text>
                  <text x="15" y="175" fill="#94a3b8" fontSize="10" fontWeight="600">0</text>
                  {monthlyTrends.map((t, i) => {
                    const xBase = 70 + i * 100;
                    const htnH = (t.htn / peak) * 145;
                    const diaH = (t.diabetes / peak) * 145;
                    const tobH = (t.tobacco / peak) * 145;
                    const oralH = (t.oralLesion / peak) * 145;

                    return (
                      <g key={t.month}>
                        <rect x={xBase} y={170 - htnH} width="14" height={Math.max(2, htnH)} rx="3" fill="#ff7a00" />
                        <rect x={xBase + 16} y={170 - diaH} width="14" height={Math.max(2, diaH)} rx="3" fill="#0052cc" />
                        <rect x={xBase + 32} y={170 - tobH} width="14" height={Math.max(2, tobH)} rx="3" fill="#16a34a" />
                        <rect x={xBase + 48} y={170 - oralH} width="14" height={Math.max(2, oralH)} rx="3" fill="#9333ea" />
                        <text x={xBase + 31} y="195" textAnchor="middle" fill="#475569" fontSize="11" fontWeight="700">
                          {t.month}
                        </text>
                      </g>
                    );
                  })}
                </>
              );
            })()}
          </svg>
        </div>
      </div>

      {/* MORBIDITY BREAKDOWN TABLE */}
      <div style={{ background: '#ffffff', borderRadius: '18px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #f1f5f9' }}>
          <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
            Current Disease Prevalence Registry
          </h4>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase' }}>
                <th style={{ padding: '12px 18px' }}>Disease Category</th>
                <th style={{ padding: '12px 18px' }}>Active Diagnosed Cases</th>
                <th style={{ padding: '12px 18px' }}>% Sub-Centre Morbidity</th>
                <th style={{ padding: '12px 18px' }}>Surveillance Progress</th>
                <th style={{ padding: '12px 18px', textAlign: 'right' }}>Action Tier</th>
              </tr>
            </thead>
            <tbody>
              {diseaseCategories.map((c) => (
                <tr key={c.name} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '12px 18px', fontWeight: 700, color: '#0f172a' }}>
                    <span style={{ color: c.color, marginRight: '8px' }}>●</span>
                    {c.name}
                  </td>
                  <td style={{ padding: '12px 18px', fontWeight: 800, color: '#1e293b' }}>
                    {c.cases} Patients
                  </td>
                  <td style={{ padding: '12px 18px', color: '#64748b' }}>
                    {c.percent}%
                  </td>
                  <td style={{ padding: '12px 18px', width: '200px' }}>
                    <div style={{ background: '#f1f5f9', borderRadius: '10px', height: '8px', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${c.percent * 2.5}%`,
                          background: c.color,
                          height: '100%',
                          borderRadius: '10px'
                        }}
                      />
                    </div>
                  </td>
                  <td style={{ padding: '12px 18px', textAlign: 'right' }}>
                    <span style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '4px 10px', borderRadius: '12px', fontSize: '0.72rem', fontWeight: 700, color: '#334155' }}>
                      {c.riskTier}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

