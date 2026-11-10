import React, { useState, useEffect } from 'react';
import {
  MapPin,
  Home,
  Users,
  Baby,
  Heart,
  Shield,
  Activity,
  CheckCircle,
  TrendingUp,
  AlertCircle
} from 'lucide-react';
import {
  ITDA_PADERU_MANDALS,
  getAllPatients,
  syncPatientsFromServer,
} from '../../services/referralRoutingService';
import { fetchAnmFamilies, fetchMaternalChildRecords, fetchDistrictOverview } from '../../services/workflowService';

export default function ANMCatchmentView() {
  const [selectedHamletFilter, setSelectedHamletFilter] = useState('ALL');
  const [patients, setPatients] = useState([]);
  const [families, setFamilies] = useState([]);
  const [maternalRecords, setMaternalRecords] = useState([]);
  const [districtMandals, setDistrictMandals] = useState([]);

  const refreshData = async () => {
    try {
      const [fams, mch, dist] = await Promise.all([
        fetchAnmFamilies().catch(() => []),
        fetchMaternalChildRecords().catch(() => []),
        fetchDistrictOverview().catch(() => ({ mandals: [] })),
        syncPatientsFromServer().catch(() => null),
      ]);
      setPatients(getAllPatients());
      setFamilies(fams || []);
      setMaternalRecords(mch || []);
      setDistrictMandals(dist?.mandals || []);
    } catch {
      setPatients(getAllPatients());
    }
  };

  useEffect(() => {
    refreshData();
    window.addEventListener('aarogya_patients_updated', refreshData);
    return () => window.removeEventListener('aarogya_patients_updated', refreshData);
  }, []);

  const totalTargetPop = districtMandals.reduce((s, m) => s + (m.targetPopulation || 0), 0);
  const totalAbhaEnrolled = patients.filter((p) => p.abhaId).length + families.reduce((s, f) => s + (f.abhaLinkedCount || 0), 0);
  const isAnc = (r) => String(r?.recordType || '').toUpperCase() === 'ANC';
  const ancCount = maternalRecords.filter(isAnc).length;
  const childCount = maternalRecords.filter((r) => !isAnc(r)).length;
  const highRiskCount = patients.filter((p) => p.status === 'referred_to_specialist' || p.aiAssessment?.finding === 'suspicious_finding').length;

  const catchmentSummary = {
    subCentre: 'ITDA Paderu Sub-Centre Network',
    phcParent: 'G. Madugula & Paderu PHC Hub',
    totalPopulation: totalTargetPop || patients.length,
    totalHouseholds: families.length,
    abhaEnrolled: totalAbhaEnrolled,
    coveragePercent: patients.length ? Math.min(100, Math.round((patients.filter((p) => p.abhaId).length / patients.length) * 100)) : 100,
    ancCount,
    childCount,
    highRiskCount,
  };

  const mandalMap = new Map(districtMandals.map((m) => [String(m.mandal).toLowerCase(), m]));
  const hamlets = ITDA_PADERU_MANDALS.map((m, idx) => {
    const mLower = m.mandal.toLowerCase();
    const matchedPatients = patients.filter((p) => (p.mandal || '').toLowerCase() === mLower);
    const matchedFamilies = families.filter((f) => (f.mandal || '').toLowerCase() === mLower);
    const matchedMch = maternalRecords.filter((r) => (r.mandal || '').toLowerCase() === mLower);
    const distInfo = mandalMap.get(mLower);
    const screened = matchedPatients.length;
    const redFlags = matchedPatients.filter((p) => p.status === 'referred_to_specialist' || p.aiAssessment?.finding === 'suspicious_finding').length;
    const abhaPct = screened > 0 ? Math.round((matchedPatients.filter((p) => p.abhaId).length / screened) * 100) : 0;

    return {
      id: `HAM-${idx + 1}`,
      name: `${m.mandal} (${m.mandalTe})`,
      mandalKey: m.mandal,
      ashaWorker: m.villages?.[0]?.anm?.name || m.anmName || 'Sub-Centre ANM',
      phcName: m.phc?.name || (typeof m.phc === 'string' ? m.phc : 'Catchment PHC'),
      households: matchedFamilies.length,
      population: distInfo?.targetPopulation || screened,
      screened,
      pregnant: matchedMch.filter(isAnc).length,
      underFive: matchedMch.filter((r) => !isAnc(r)).length,
      abhaCoverage: abhaPct,
      redFlags,
      kitsAvailable: (distInfo?.cytologyKits || 0) + (distInfo?.biopsyKits || 0),
      ambulanceAccess: distInfo?.vanStatus || 'Mobile Van On-Call',
      vulnerabilityTier: redFlags > 0 ? `High (${redFlags} Alerts)` : screened > 0 ? 'Active Coverage' : 'Routine Baseline',
    };
  });

  const filteredHamlets =
    selectedHamletFilter === 'ALL'
      ? hamlets
      : hamlets.filter((h) => h.mandalKey === selectedHamletFilter);

  return (
    <div style={{ padding: '24px', background: '#f8fafc' }}>
      {/* HEADER */}
      <div style={{ marginBottom: '22px' }}>
        <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
          Assigned Catchment Population &amp; Village Habitation Register
        </h3>
        <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
          Jurisdiction of {catchmentSummary.subCentre} under {catchmentSummary.phcParent}
        </p>
      </div>

      {/* CATCHMENT STATS GRID */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '16px',
          marginBottom: '26px'
        }}
      >
        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '18px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Total Catchment</span>
            <div style={{ background: '#eff6ff', color: '#0052cc', padding: '8px', borderRadius: '50%' }}>
              <Users size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginTop: '6px' }}>
            {catchmentSummary.totalPopulation.toLocaleString()}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600 }}>
            {catchmentSummary.totalHouseholds} Total Households
          </span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '18px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>ABHA Digitized</span>
            <div style={{ background: '#f0fdf4', color: '#16a34a', padding: '8px', borderRadius: '50%' }}>
              <CheckCircle size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#16a34a', marginTop: '6px' }}>
            {catchmentSummary.abhaEnrolled.toLocaleString()}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600 }}>
            {catchmentSummary.coveragePercent}% of Total Population
          </span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '18px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Maternal &amp; Child Roster</span>
            <div style={{ background: '#fff1f2', color: '#e11d48', padding: '8px', borderRadius: '50%' }}>
              <Baby size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginTop: '6px' }}>
            {catchmentSummary.ancCount + catchmentSummary.childCount}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#e11d48', fontWeight: 600 }}>
            {catchmentSummary.ancCount} ANC Mothers • {catchmentSummary.childCount} Child UIP
          </span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '18px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>High-Risk Oral Alerts</span>
            <div style={{ background: '#fffbeb', color: '#d97706', padding: '8px', borderRadius: '50%' }}>
              <Heart size={18} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginTop: '6px' }}>
            {catchmentSummary.highRiskCount}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#d97706', fontWeight: 600 }}>
            Specialist Teleconsult &amp; Biopsy Priority
          </span>
        </div>
      </div>

      {/* HAMLETS REGISTER LIST */}
      <div style={{ background: '#ffffff', borderRadius: '18px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
              ITDA Paderu Mandal &amp; Sub-Centre Habitation Coverage
            </h4>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
              {hamlets.length} Assigned Mandals synced with SQLite registry
            </span>
          </div>
          <select
            value={selectedHamletFilter}
            onChange={(e) => setSelectedHamletFilter(e.target.value)}
            style={{ padding: '7px 14px', borderRadius: '16px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.82rem', fontWeight: 700 }}
          >
            <option value="ALL">All Mandals ({hamlets.length})</option>
            {hamlets.map((h) => (
              <option key={h.id} value={h.mandalKey}>{h.mandalKey}</option>
            ))}
          </select>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase' }}>
                <th style={{ padding: '12px 18px' }}>Mandal / Sub-Centre</th>
                <th style={{ padding: '12px 18px' }}>Assigned ANM</th>
                <th style={{ padding: '12px 18px' }}>Target Pop &amp; Families</th>
                <th style={{ padding: '12px 18px' }}>MCH &amp; Screened</th>
                <th style={{ padding: '12px 18px' }}>ABHA &amp; Kit Stock</th>
                <th style={{ padding: '12px 18px' }}>Mobile Van / Transit</th>
                <th style={{ padding: '12px 18px', textAlign: 'right' }}>Status Tier</th>
              </tr>
            </thead>
            <tbody>
              {filteredHamlets.map((h) => (
                <tr key={h.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '12px 18px' }}>
                    <div style={{ fontWeight: 800, color: '#0f172a' }}>{h.name}</div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      {h.phcName}
                    </div>
                  </td>
                  <td style={{ padding: '12px 18px', fontWeight: 600, color: '#0052cc' }}>
                    {h.ashaWorker}
                  </td>
                  <td style={{ padding: '12px 18px' }}>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>{h.population.toLocaleString()} target</div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{h.households} Family Folders</div>
                  </td>
                  <td style={{ padding: '12px 18px', fontSize: '0.75rem', color: '#334155' }}>
                    <div>Screened: <strong>{h.screened}</strong> • Red Flags: <strong>{h.redFlags}</strong></div>
                    <div style={{ color: '#e11d48', fontWeight: 700 }}>{h.pregnant} ANC • {h.underFive} Child</div>
                  </td>
                  <td style={{ padding: '12px 18px', width: '180px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', fontWeight: 700 }}>
                      <span style={{ color: '#16a34a' }}>ABHA: {h.abhaCoverage}%</span>
                      <span style={{ color: '#0052cc' }}>Kits: {h.kitsAvailable}</span>
                    </div>
                    <div style={{ background: '#f1f5f9', borderRadius: '10px', height: '6px', overflow: 'hidden', marginTop: '4px' }}>
                      <div
                        style={{
                          width: `${h.abhaCoverage}%`,
                          background: '#16a34a',
                          height: '100%',
                          borderRadius: '10px'
                        }}
                      />
                    </div>
                  </td>
                  <td style={{ padding: '12px 18px', fontSize: '0.75rem', color: '#475569' }}>
                    {h.ambulanceAccess}
                  </td>
                  <td style={{ padding: '12px 18px', textAlign: 'right' }}>
                    <span
                      style={{
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        background:
                          h.vulnerabilityTier.includes('High')
                            ? '#fee2e2'
                            : h.vulnerabilityTier.includes('Medium')
                            ? '#fef3c7'
                            : '#f0fdf4',
                        color:
                          h.vulnerabilityTier.includes('High')
                            ? '#dc2626'
                            : h.vulnerabilityTier.includes('Medium')
                            ? '#d97706'
                            : '#16a34a'
                      }}
                    >
                      {h.vulnerabilityTier}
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

