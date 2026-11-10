import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  FileCheck,
  Search,
  Filter,
  Award,
  Heart,
  Baby,
  Activity,
  Smile,
  ShieldCheck
} from 'lucide-react';
import { fetchFollowups, fetchMaternalChildRecords } from '../../services/workflowService';
import { getAllPatients, syncPatientsFromServer } from '../../services/referralRoutingService';

export default function ANMResolvedCasesView() {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCondition, setFilterCondition] = useState('ALL');
  const [resolvedCases, setResolvedCases] = useState([]);

  const loadResolved = async () => {
    try {
      const [followups, mchRecords] = await Promise.all([
        fetchFollowups().catch(() => []),
        fetchMaternalChildRecords().catch(() => []),
        syncPatientsFromServer().catch(() => null),
      ]);
      const patients = getAllPatients();

      const fromPatients = patients
        .filter((p) => p.status === 'biopsy_endorsed' || p.status === 'closed' || p.teleconsult?.status === 'completed' || p.specialistDecision)
        .map((p) => ({
          id: p.id,
          citizenName: p.name,
          age: p.age || parseInt(p.ageSex, 10) || 'Adult',
          gender: p.gender || (p.ageSex?.includes('/ F') ? 'Female' : 'Male'),
          hamlet: `${p.village || 'G. Madugula'} (${p.mandal || 'Paderu'})`,
          abhaId: p.abhaId || p.id,
          categoryTag: 'Oral',
          originalCondition: p.suspicionReason || p.oralLesionSite || 'High-Risk Oral Lesion Evaluation',
          intervention: p.specialistDecision?.recommendation || p.teleconsult?.notes || 'Specialist Teleconsultation & Triage Plan',
          outcome: p.status === 'biopsy_endorsed' ? 'Biopsy / Confirmatory Plan Endorsed' : 'Clinical Stabilization Verified',
          resolvedDate: p.specialistDecision?.decidedAt?.slice(0, 10) || p.registeredDate || 'Active',
          supervisingDoctor: p.specialistDecision?.reviewedBy || p.assignedPhc?.medicalOfficer || 'PHC Medical Officer',
        }));

      const fromFollowups = (followups || [])
        .filter((f) => f.status === 'completed')
        .map((f) => ({
          id: f.id,
          citizenName: f.patientName,
          age: 'Tracked',
          gender: 'Citizen',
          hamlet: `${f.village || 'G. Madugula'} (${f.mandal || 'Paderu'})`,
          abhaId: f.patientId || f.id,
          categoryTag: 'Followup',
          originalCondition: f.category || 'Home Outreach Follow-up',
          intervention: f.notes || 'Doorstep ANM Follow-Up Assessment',
          outcome: f.outcome || 'Visit Completed & Synced to EHR',
          resolvedDate: (f.updatedAt || f.createdAt || '').slice(0, 10),
          supervisingDoctor: f.assignedTo || 'Sub-Centre ANM',
        }));

      const fromMch = (mchRecords || [])
        .filter((r) => r.status === 'completed')
        .map((r) => ({
          id: r.id,
          citizenName: r.patientName,
          age: r.ageOrDob || 'Child/ANC',
          gender: String(r.recordType || '').toUpperCase() === 'ANC' ? 'Female' : 'Child',
          hamlet: `${r.village || 'G. Madugula'} (${r.mandal || 'Paderu'})`,
          abhaId: r.id,
          categoryTag: 'Maternal',
          originalCondition: r.trimesterOrVaccine || 'Maternal & Child Immunization',
          intervention: r.notes || 'UIP Immunization / ANC Checkup Completed',
          outcome: `Completed (${r.visitsCompleted || 1} visits logged)`,
          resolvedDate: (r.updatedAt || '').slice(0, 10),
          supervisingDoctor: 'ANM & PHC RCH Portal',
        }));

      setResolvedCases([...fromPatients, ...fromFollowups, ...fromMch]);
    } catch {
      setResolvedCases([]);
    }
  };

  useEffect(() => {
    loadResolved();
    window.addEventListener('aarogya_patients_updated', loadResolved);
    return () => window.removeEventListener('aarogya_patients_updated', loadResolved);
  }, []);

  const filtered = resolvedCases.filter((c) => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      !q ||
      c.citizenName.toLowerCase().includes(q) ||
      c.originalCondition.toLowerCase().includes(q) ||
      c.hamlet.toLowerCase().includes(q) ||
      c.abhaId.toLowerCase().includes(q);
    const matchesCondition = filterCondition === 'ALL' || c.categoryTag === filterCondition;
    return matchesSearch && matchesCondition;
  });

  const oralResolved = resolvedCases.filter((c) => c.categoryTag === 'Oral').length;
  const mchResolved = resolvedCases.filter((c) => c.categoryTag === 'Maternal').length;
  const followupResolved = resolvedCases.filter((c) => c.categoryTag === 'Followup').length;

  return (
    <div style={{ padding: '24px', background: '#f8fafc' }}>
      {/* HEADER */}
      <div style={{ marginBottom: '22px' }}>
        <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
          Resolved Cases &amp; Patient Treatment Outcomes
        </h3>
        <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
          Sub-Centre Paderu registry of stabilized chronic patients, cured infections &amp; safe deliveries
        </p>
      </div>

      {/* METRIC BANNER */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '16px', border: '1px solid #bbf7d0', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: '#16a34a', fontWeight: 700, textTransform: 'uppercase' }}>Resolved Cases Total</span>
            <CheckCircle2 size={20} color="#16a34a" />
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#16a34a', marginTop: '6px' }}>{resolvedCases.length} Cases</div>
          <span style={{ fontSize: '0.72rem', color: '#64748b' }}>Synced across ANM, PHC &amp; Specialist</span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '16px', border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Oral Oncology / Teleconsult</span>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginTop: '6px' }}>{oralResolved} Cases</div>
          <span style={{ fontSize: '0.72rem', color: '#16a34a', fontWeight: 600 }}>Specialist Reviewed &amp; Endorsed</span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '16px', border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Maternal &amp; Child Closed</span>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0052cc', marginTop: '6px' }}>{mchResolved} Records</div>
          <span style={{ fontSize: '0.72rem', color: '#0052cc', fontWeight: 600 }}>Immunization &amp; ANC Completed</span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '16px', border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Outreach Visits Completed</span>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#7c3aed', marginTop: '6px' }}>{followupResolved} Visits</div>
          <span style={{ fontSize: '0.72rem', color: '#7c3aed', fontWeight: 600 }}>Verified Home Checkups</span>
        </div>
      </div>

      {/* SEARCH & FILTER BAR */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: '240px', display: 'flex', alignItems: 'center', background: '#ffffff', padding: '8px 16px', borderRadius: '30px', border: '1px solid #cbd5e1' }}>
          <Search size={16} color="#64748b" style={{ marginRight: '8px' }} />
          <input
            type="text"
            placeholder="Search by citizen name, condition, village, or ABHA..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ border: 'none', outline: 'none', width: '100%', fontSize: '0.88rem' }}
          />
        </div>
        <select
          value={filterCondition}
          onChange={(e) => setFilterCondition(e.target.value)}
          style={{ padding: '8px 16px', borderRadius: '30px', border: '1px solid #cbd5e1', background: '#ffffff', fontWeight: 700, fontSize: '0.85rem' }}
        >
          <option value="ALL">All Categories ({resolvedCases.length})</option>
          <option value="Oral">Oral Oncology / Teleconsult ({oralResolved})</option>
          <option value="Maternal">Maternal &amp; Child ({mchResolved})</option>
          <option value="Followup">Field Follow-ups ({followupResolved})</option>
        </select>
      </div>

      {/* RESOLVED CASES CARDS */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {filtered.length === 0 ? (
          <div style={{ background: '#ffffff', borderRadius: '16px', padding: '28px', textAlign: 'center', border: '1px solid #e2e8f0', color: '#64748b', fontWeight: 600 }}>
            No resolved cases match the selected filter yet. Complete field follow-ups or endorse referrals to populate records.
          </div>
        ) : filtered.map((item) => (
          <div
            key={item.id}
            style={{
              background: '#ffffff',
              borderRadius: '18px',
              border: '1.5px solid #e2e8f0',
              padding: '20px 24px',
              boxShadow: '0 2px 10px rgba(0,0,0,0.02)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '16px'
            }}
          >
            <div style={{ flex: 1, minWidth: '280px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontWeight: 800, fontSize: '1.1rem', color: '#0f172a' }}>{item.citizenName}</span>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  {item.age} • {item.gender} • {item.hamlet}
                </span>
                <span style={{ background: '#f0fdf4', color: '#16a34a', padding: '3px 10px', borderRadius: '12px', fontSize: '0.72rem', fontWeight: 800 }}>
                  ✓ RESOLVED
                </span>
              </div>

              <div style={{ fontSize: '0.72rem', color: '#0284c7', fontFamily: 'monospace', marginTop: '2px' }}>
                {item.abhaId}
              </div>

              <div style={{ fontSize: '0.84rem', color: '#dc2626', fontWeight: 700, marginTop: '8px' }}>
                Initial Condition: <span style={{ color: '#334155', fontWeight: 600 }}>{item.originalCondition}</span>
              </div>

              <div style={{ fontSize: '0.84rem', color: '#0052cc', fontWeight: 700, marginTop: '4px' }}>
                Intervention: <span style={{ color: '#334155', fontWeight: 600 }}>{item.intervention}</span>
              </div>

              <div style={{ fontSize: '0.85rem', color: '#16a34a', fontWeight: 800, marginTop: '6px', background: '#f0fdf4', padding: '6px 12px', borderRadius: '8px', display: 'inline-block' }}>
                🎯 Outcome: {item.outcome}
              </div>
            </div>

            <div style={{ textAlign: 'right', minWidth: '180px' }}>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Date of Case Resolution:</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>
                {item.resolvedDate}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#0d9488', fontWeight: 700, marginTop: '4px' }}>
                {item.supervisingDoctor}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

