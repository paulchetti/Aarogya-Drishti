import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  CheckCircle,
  TrendingUp,
  Award,
  Calendar,
  Share2,
  FileText
} from 'lucide-react';
import {
  exportRowsToCsv,
  fetchAnmSummary,
  fetchFollowups,
  fetchInventoryStock,
  fetchMaternalChildRecords,
} from '../../services/workflowService';
import { getAllPatients, syncPatientsFromServer } from '../../services/referralRoutingService';

export default function ANMFieldAnalyticsView() {
  const [toastMessage, setToastMessage] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('Current Cycle (Live SQLite)');
  const [summary, setSummary] = useState(null);
  const [patients, setPatients] = useState([]);
  const [followups, setFollowups] = useState([]);
  const [stock, setStock] = useState([]);
  const [mchRecords, setMchRecords] = useState([]);

  const showNotification = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  useEffect(() => {
    Promise.all([
      fetchAnmSummary().catch(() => null),
      fetchFollowups().catch(() => []),
      fetchInventoryStock().catch(() => ({ stock: [] })),
      fetchMaternalChildRecords().catch(() => []),
      syncPatientsFromServer().catch(() => null),
    ]).then(([sum, fols, inv, mch]) => {
      setSummary(sum);
      setFollowups(fols || []);
      setStock(inv?.stock || []);
      setMchRecords(mch || []);
      setPatients(getAllPatients());
    });
  }, [selectedMonth]);

  const totalPts = Math.max(summary?.totalPatients || 0, patients.length);
  const abhaLinked = patients.filter((p) => p.abhaId).length;
  const abhaPct = totalPts > 0 ? Math.round((abhaLinked / totalPts) * 100) : 0;
  const completedFollowups = followups.filter((f) => f.status === 'completed').length;
  const followupsPct = followups.length > 0 ? Math.round((completedFollowups / followups.length) * 100) : 100;
  const teleconsulted = patients.filter((p) => p.teleconsult?.status === 'completed' || p.status === 'biopsy_endorsed').length;
  const highRiskReferred = patients.filter((p) => p.status === 'referred_to_specialist' || p.aiAssessment?.finding === 'suspicious_finding').length;
  const adequateStock = stock.filter((s) => (s.quantity || 0) > (s.minThreshold || 0)).length;
  const stockPct = stock.length > 0 ? Math.round((adequateStock / stock.length) * 100) : 100;
  const mchDone = mchRecords.filter((m) => m.status === 'completed').length;

  const kpis = [
    { label: 'Registered Catchment Citizens', value: `${totalPts} Citizens`, target: 'ITDA Paderu', status: 'SQLITE LIVE', color: '#0052cc' },
    { label: 'ABHA Digital Health Coverage', value: `${abhaPct}%`, target: '>80%', status: abhaPct >= 80 ? 'TARGET ACHIEVED' : 'IN PROGRESS', color: '#16a34a' },
    { label: 'Field Follow-Up Completion', value: `${followupsPct}% (${completedFollowups}/${followups.length})`, target: '>85%', status: followupsPct >= 85 ? 'TARGET ACHIEVED' : 'ACTIVE QUEUE', color: '#16a34a' },
    { label: 'NCD Doorstep Screenings', value: `${summary?.ncdScreenedCount ?? 0} Screened`, target: '30+ Cohort', status: 'SYNCED', color: '#0052cc' },
    { label: 'Oral High-Risk Detections', value: `${highRiskReferred} Flagged`, target: 'Rapid Triage', status: 'ROUTED TO PHC', color: '#dc2626' },
    { label: 'Teleconsultations / Endorsed', value: `${teleconsulted} Cases`, target: 'Hub-Spoke Link', status: 'COMPLETED', color: '#7c3aed' },
    { label: 'ANC & UIP Immunizations', value: `${mchDone}/${mchRecords.length} Logged`, target: '100% Tracked', status: 'RCH ACTIVE', color: '#16a34a' },
    { label: 'Essential Medicine & Kit Stock', value: `${stockPct}% Healthy`, target: '>85%', status: stockPct >= 85 ? 'STOCKED' : 'INDENT NEEDED', color: stockPct >= 85 ? '#16a34a' : '#d97706' },
  ];

  const handleExportReport = (type) => {
    if (type.includes('CSV')) {
      exportRowsToCsv(
        `anm_field_analytics_${selectedMonth.replace(/\s+/g, '_').toLowerCase()}.csv`,
        ['Indicator', 'Measured Value', 'Benchmark', 'Status', 'Reporting Window'],
        kpis.map((k) => [k.label, k.value, k.target, k.status, selectedMonth])
      );
      showNotification(`Downloaded CSV report for ${selectedMonth}.`);
      return;
    }

    const lines = [
      '============================================================',
      `AAROGYA DRISHTI — ANM MONTHLY PROGRESS REPORT (${selectedMonth})`,
      '============================================================',
      ...kpis.map((k) => `${k.label.padEnd(36, ' ')}: ${k.value} [${k.status}]`),
      '------------------------------------------------------------',
      `Active Families Registered: ${summary?.familiesCount ?? 0}`,
      `Total Screened Citizens: ${totalPts}`,
      `Generated At: ${new Date().toISOString()}`,
    ].join('\n');
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `subcentre_mpr_report_${selectedMonth.replace(/\s+/g, '_').toLowerCase()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotification(`Generated & downloaded Sub-Centre MPR report for ${selectedMonth}.`);
  };

  return (
    <div style={{ padding: '24px', background: '#f8fafc' }}>
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            top: '24px',
            right: '24px',
            background: '#0d9488',
            color: '#ffffff',
            padding: '12px 22px',
            borderRadius: '30px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
            zIndex: 9999,
            fontWeight: 700,
            fontSize: '0.9rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <CheckCircle size={18} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* HEADER & ACTION BAR */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px', marginBottom: '22px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
            Field Health Analytics &amp; Monthly Progress Reports (MPR)
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            National Health Mission (NHM) &amp; ABDM Performance Indicators for Sub-Centre Paderu
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            style={{ padding: '9px 14px', borderRadius: '20px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.82rem', fontWeight: 700, color: '#334155' }}
          >
            <option value="Current Cycle (Live SQLite)">Current Cycle (Live SQLite)</option>
            <option value="ITDA Paderu Quarter">ITDA Paderu Quarter</option>
            <option value="Rolling 30 Days">Rolling 30 Days</option>
          </select>

          <button
            onClick={() => handleExportReport('Monthly MPR Report (PDF)')}
            style={{
              background: '#0052cc',
              color: '#ffffff',
              border: 'none',
              padding: '9px 18px',
              borderRadius: '20px',
              fontWeight: 800,
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer'
            }}
          >
            <Download size={14} />
            <span>Export MPR</span>
          </button>

          <button
            onClick={() => handleExportReport('Field Data (Excel/CSV)')}
            style={{
              background: '#16a34a',
              color: '#ffffff',
              border: 'none',
              padding: '9px 18px',
              borderRadius: '20px',
              fontWeight: 800,
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer'
            }}
          >
            <FileSpreadsheet size={14} />
            <span>Download CSV</span>
          </button>
        </div>
      </div>

      {/* KPI TILES GRID */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '16px',
          marginBottom: '26px'
        }}
      >
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              padding: '18px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
            }}
          >
            <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, minHeight: '34px' }}>
              {kpi.label}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: '10px' }}>
              <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#0f172a' }}>
                {kpi.value}
              </div>
              <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                Benchmark: {kpi.target}
              </span>
            </div>

            <div style={{ marginTop: '8px' }}>
              <span
                style={{
                  background: '#f0fdf4',
                  color: kpi.color,
                  padding: '3px 8px',
                  borderRadius: '6px',
                  fontSize: '0.7rem',
                  fontWeight: 800
                }}
              >
                ✓ {kpi.status}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* SUB-CENTRE MONTHLY PERFORMANCE AUDIT */}
      <div style={{ background: '#ffffff', borderRadius: '18px', padding: '24px', border: '1px solid #e2e8f0' }}>
        <h4 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
          National Health Mission Live Registry Audit ({selectedMonth})
        </h4>
        <p style={{ margin: '0 0 16px', fontSize: '0.84rem', color: '#475569', lineHeight: 1.5 }}>
          Real-time performance metrics computed directly from SQLite patient records, ABHA family folders, ANC/UIP immunization encounters, and sub-centre medicine stock.
        </p>

        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ background: '#f8fafc', padding: '12px 18px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
            <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700 }}>Active Family Folders:</span>
            <div style={{ fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>{summary?.familiesCount ?? 0} Families</div>
          </div>

          <div style={{ background: '#f8fafc', padding: '12px 18px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
            <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700 }}>Follow-Ups Resolved:</span>
            <div style={{ fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>{completedFollowups} of {followups.length} Visits</div>
          </div>

          <div style={{ background: '#f8fafc', padding: '12px 18px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
            <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700 }}>Drug Stock Availability:</span>
            <div style={{ fontWeight: 800, color: '#16a34a', marginTop: '2px' }}>{stockPct}% Healthy ({adequateStock}/{stock.length})</div>
          </div>
        </div>
      </div>
    </div>
  );
}

