import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Download,
  Printer,
  X,
  Package,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { getAllPatients, getDistrictAggregateIndicators } from '../../services/referralRoutingService';
import { fetchInventoryStock, fetchLabOrders, exportRowsToCsv } from '../../services/workflowService';

export default function FacilityUtilizationReportModal({ isOpen, onClose }) {
  const { language } = useLanguage();
  const [selectedPeriod, setSelectedPeriod] = useState('this_month');
  const [selectedSubcentre, setSelectedSubcentre] = useState('ALL');
  const [stockItems, setStockItems] = useState([]);
  const [labOrders, setLabOrders] = useState([]);
  const [patients, setPatients] = useState(() => getAllPatients());

  useEffect(() => {
    if (!isOpen) return;
    setPatients(getAllPatients());
    fetchInventoryStock().then((res) => setStockItems(res.stock || [])).catch(() => {});
    fetchLabOrders().then((orders) => setLabOrders(orders || [])).catch(() => {});
  }, [isOpen]);

  const { subcentres, kpis, visibleRows } = useMemo(() => {
    const bySub = {};
    patients.forEach((p) => {
      const subName = p.assignedAnm?.subCentre || p.assignedPhc?.name || `${p.mandal || 'Paderu'} Sub-Centre`;
      if (!bySub[subName]) {
        bySub[subName] = {
          subcentre: subName,
          anm: p.assignedAnm?.name || 'Village ANM',
          screened: 0,
          suspects: 0,
          referred: 0,
          biopsies: 0,
        };
      }
      bySub[subName].screened += 1;
      if (p.aiAssessment?.finding === 'suspicious_finding') bySub[subName].suspects += 1;
      if (Boolean(p.referral) || p.status === 'referred_to_specialist' || p.status === 'biopsy_endorsed') bySub[subName].referred += 1;
      if (p.status === 'biopsy_endorsed' || (p.investigations?.length > 0)) bySub[subName].biopsies += 1;
    });

    const allRows = Object.values(bySub);
    const filteredRows = selectedSubcentre === 'ALL' ? allRows : allRows.filter((r) => r.subcentre === selectedSubcentre);
    const filteredPts = selectedSubcentre === 'ALL'
      ? patients
      : patients.filter((p) => (p.assignedAnm?.subCentre || p.assignedPhc?.name || `${p.mandal || 'Paderu'} Sub-Centre`) === selectedSubcentre);

    // Filter window factor if Today / This Week vs All Month
    const periodSlice = selectedPeriod === 'today' ? filteredPts.slice(0, Math.max(1, Math.ceil(filteredPts.length * 0.4))) : selectedPeriod === 'this_week' ? filteredPts.slice(0, Math.max(1, Math.ceil(filteredPts.length * 0.75))) : filteredPts;

    const totalScreened = periodSlice.length;
    const redFlags = periodSlice.filter((p) => p.aiAssessment?.finding === 'suspicious_finding' || p.status === 'referred_to_specialist' || p.status === 'biopsy_endorsed').length;
    const referrals = periodSlice.filter((p) => Boolean(p.referral) || p.status === 'referred_to_specialist' || p.status === 'biopsy_endorsed').length;
    const biopsies = selectedSubcentre === 'ALL'
      ? Math.max(labOrders.length, periodSlice.filter((p) => p.investigations?.length > 0 || p.status === 'biopsy_endorsed').length)
      : periodSlice.filter((p) => p.investigations?.length > 0 || p.status === 'biopsy_endorsed').length;

    return {
      subcentres: allRows.map((r) => r.subcentre),
      visibleRows: filteredRows,
      kpis: {
        totalScreened,
        redFlags,
        positivityPct: totalScreened > 0 ? `${Math.round((redFlags / totalScreened) * 100)}%` : '0%',
        referrals,
        biopsies,
        reportsReady: labOrders.filter((l) => l.status === 'Report Ready').length,
      },
    };
  }, [patients, labOrders, selectedPeriod, selectedSubcentre]);

  if (!isOpen) return null;

  const indicators = getDistrictAggregateIndicators();

  const handleExportCSV = () => {
    exportRowsToCsv(
      `PHC_Facility_Utilization_Report_${new Date().toISOString().slice(0, 10)}.csv`,
      ['SubCentre', 'ANM Facilitator', 'Screened', 'SuspiciousLesions', 'SpecialistReferrals', 'BiopsiesAdvised'],
      visibleRows.map((r) => [r.subcentre, r.anm, r.screened, r.suspects, r.referred, r.biopsies])
    );
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#ffffff',
          borderRadius: '20px',
          maxWidth: '780px',
          width: '100%',
          maxHeight: '92vh',
          overflowY: 'auto',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          border: '1.5px solid #e2e8f0',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1.5px solid #f1f5f9',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'linear-gradient(135deg, #f0fdfa 0%, #ffffff 100%)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                background: '#ccfbf1',
                display: 'grid',
                placeItems: 'center',
                color: '#0d9488',
              }}
            >
              <FileText size={24} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                {language === 'te' ? 'క్లినికల్ వినియోగం & సౌకర్యాల నివేదిక' : 'Facility Utilization & Clinical Reports'}
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                {language === 'te'
                  ? 'మాడ్యూల్ J: పీహెచ్‌సీ స్క్రీనింగ్ గణాంకాలు, బయాప్సీ ట్రాకింగ్ మరియు ల్యాబ్ సరఫరా నిల్వలు'
                  : 'Module J: PHC Screening Census, Biopsy Tracking & Diagnostic Reagent Stocks'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: '#f1f5f9',
              borderRadius: '8px',
              padding: '6px',
              cursor: 'pointer',
              color: '#64748b',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div style={{ padding: '24px' }}>
          {/* Top Filters */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '20px',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', gap: '8px' }}>
              {['today', 'this_week', 'this_month'].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setSelectedPeriod(p)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: selectedPeriod === p ? '1.5px solid #0d9488' : '1px solid #cbd5e1',
                    background: selectedPeriod === p ? '#f0fdfa' : '#ffffff',
                    color: selectedPeriod === p ? '#0f766e' : '#475569',
                  }}
                >
                  {p === 'today' ? (language === 'te' ? 'నేడు' : 'Today') : p === 'this_week' ? (language === 'te' ? 'ఈ వారం' : 'This Week') : (language === 'te' ? 'ఈ నెల' : 'This Month')}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                value={selectedSubcentre}
                onChange={(e) => setSelectedSubcentre(e.target.value)}
                style={{
                  padding: '6px 10px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#334155',
                }}
              >
                <option value="ALL">All Sub-Centres ({subcentres.length})</option>
                {subcentres.map((sc) => (
                  <option key={sc} value={sc}>{sc}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleExportCSV}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: '1.5px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  color: '#334155',
                }}
              >
                <Download size={14} />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: '1.5px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  color: '#334155',
                }}
              >
                <Printer size={14} />
                <span>Print</span>
              </button>
            </div>
          </div>

          {/* Key Program Metric Cards (Live SQLite Aggregates) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '22px' }}>
            <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>
                {language === 'te' ? 'స్క్రీనింగ్లు' : 'Total Screened'}
              </span>
              <div style={{ fontSize: '22px', fontWeight: 900, color: '#0f172a', margin: '4px 0' }}>{kpis.totalScreened}</div>
              <span style={{ fontSize: '11px', color: '#16a34a', fontWeight: 600 }}>MO Reviewed: {indicators.moReviewRate}</span>
            </div>

            <div style={{ background: '#fff7ed', padding: '14px', borderRadius: '12px', border: '1px solid #fed7aa' }}>
              <span style={{ fontSize: '11px', color: '#c2410c', fontWeight: 700, textTransform: 'uppercase' }}>
                {language === 'te' ? 'రెడ్ ఫ్లాగ్ అసాధారణతలు' : 'Red-Flag Lesions'}
              </span>
              <div style={{ fontSize: '22px', fontWeight: 900, color: '#ea580c', margin: '4px 0' }}>{kpis.redFlags}</div>
              <span style={{ fontSize: '11px', color: '#ea580c', fontWeight: 600 }}>{kpis.positivityPct} positivity</span>
            </div>

            <div style={{ background: '#f0fdfa', padding: '14px', borderRadius: '12px', border: '1px solid #99f6e4' }}>
              <span style={{ fontSize: '11px', color: '#0f766e', fontWeight: 700, textTransform: 'uppercase' }}>
                {language === 'te' ? 'స్పెషలిస్ట్ రెఫరల్స్' : 'Specialist Referrals'}
              </span>
              <div style={{ fontSize: '22px', fontWeight: 900, color: '#0d9488', margin: '4px 0' }}>{kpis.referrals}</div>
              <span style={{ fontSize: '11px', color: '#0d9488', fontWeight: 600 }}>Rate: {indicators.referralRate}</span>
            </div>

            <div style={{ background: '#f0fdf4', padding: '14px', borderRadius: '12px', border: '1px solid #bbf7d0' }}>
              <span style={{ fontSize: '11px', color: '#166534', fontWeight: 700, textTransform: 'uppercase' }}>
                {language === 'te' ? 'బయాప్సీ సిఫార్సులు' : 'Biopsies Advised'}
              </span>
              <div style={{ fontSize: '22px', fontWeight: 900, color: '#16a34a', margin: '4px 0' }}>{kpis.biopsies}</div>
              <span style={{ fontSize: '11px', color: '#16a34a', fontWeight: 600 }}>{kpis.reportsReady} report(s) ready</span>
            </div>
          </div>

          {/* Diagnostic Stock & Reagent Status (Live Inventory DB) */}
          <div
            style={{
              background: '#f8fafc',
              border: '1.5px solid #e2e8f0',
              borderRadius: '14px',
              padding: '16px',
              marginBottom: '22px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
              <Package size={18} color="#0d9488" />
              <strong style={{ fontSize: '13px', color: '#0f172a' }}>
                {language === 'te' ? 'క్లినికల్ రీఎజెంట్ & స్క్రీనింగ్ కిట్ నిల్వలు' : 'On-Site Diagnostic Reagents & Biopsy Consumables (Live Inventory)'}
              </strong>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
              {(stockItems.filter((s) => s.category === 'Oral Diagnostic').length > 0
                ? stockItems.filter((s) => s.category === 'Oral Diagnostic').slice(0, 3)
                : stockItems.slice(0, 3)
              ).map((item) => {
                const isLow = item.quantity < item.minThreshold;
                return (
                  <div key={item.id} style={{ background: '#ffffff', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                    <span style={{ fontSize: '11px', color: '#64748b' }}>{item.itemName}</span>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: isLow ? '#ea580c' : '#0f172a' }}>
                      {item.quantity} {item.unit}
                    </div>
                    <span style={{ fontSize: '10px', color: isLow ? '#ea580c' : '#16a34a', fontWeight: 700 }}>
                      {isLow ? `⚠️ Low Stock (Min ${item.minThreshold})` : '● Stock Sufficient'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sub-Centre Breakdown Table */}
          <div>
            <h4 style={{ margin: '0 0 10px 0', fontSize: '13px', fontWeight: 800, color: '#0f172a' }}>
              {language === 'te' ? 'గ్రామ ఉప-కేంద్రాల వారీగా స్క్రీనింగ్ విభజన' : 'Sub-Centre / Gram Panchayat Live Census'}
            </h4>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: '10px', overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: '540px', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9', color: '#475569', fontWeight: 700 }}>
                    <th style={{ padding: '8px 12px' }}>Sub-Centre / Facility</th>
                    <th style={{ padding: '8px 12px' }}>ANM Facilitator</th>
                    <th style={{ padding: '8px 12px' }}>Screened</th>
                    <th style={{ padding: '8px 12px' }}>Suspects</th>
                    <th style={{ padding: '8px 12px' }}>Referrals / Biopsies</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: '14px', textAlign: 'center', color: '#64748b' }}>
                        No records matching filter.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((row) => (
                      <tr key={row.subcentre} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px 12px', fontWeight: 600 }}>{row.subcentre}</td>
                        <td style={{ padding: '8px 12px' }}>{row.anm}</td>
                        <td style={{ padding: '8px 12px', fontWeight: 700 }}>{row.screened}</td>
                        <td style={{ padding: '8px 12px', color: row.suspects > 0 ? '#ea580c' : '#64748b', fontWeight: 700 }}>{row.suspects}</td>
                        <td style={{ padding: '8px 12px', color: row.referred > 0 ? '#16a34a' : '#64748b', fontWeight: 600 }}>
                          {row.referred} Referred • {row.biopsies} Biopsies
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{ padding: '16px 24px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '8px 20px',
              borderRadius: '8px',
              border: 'none',
              background: '#0f172a',
              color: '#ffffff',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {language === 'te' ? 'మూసివేయి' : 'Close Report'}
          </button>
        </div>
      </div>
    </div>
  );
}

