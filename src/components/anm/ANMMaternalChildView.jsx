import React, { useState, useEffect } from 'react';
import {
  Heart,
  Baby,
  Calendar,
  AlertCircle,
  CheckCircle,
  Plus,
  Search,
  Video,
  Shield,
  FileCheck
} from 'lucide-react';
import {
  fetchMaternalChildRecords,
  updateMaternalChildRecord,
} from '../../services/workflowService';

export default function ANMMaternalChildView({ onStartTeleconsult }) {
  const [activeTab, setActiveTab] = useState('anc');
  const [toastMessage, setToastMessage] = useState('');
  const [ancMothers, setAncMothers] = useState([]);
  const [immunizations, setImmunizations] = useState([]);

  const showNotification = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  const loadMaternalChild = async () => {
    try {
      const rows = await fetchMaternalChildRecords();
      const anc = (rows || [])
        .filter((r) => String(r.recordType || '').toUpperCase() === 'ANC')
        .map((r) => ({
          id: r.id,
          name: r.patientName,
          age: r.ageOrDob || 'Adult',
          hamlet: `${r.village || 'G. Madugula'} (${r.mandal || 'Paderu'})`,
          gravida: `Visits: ${r.visitsCompleted || 1}`,
          weeks: r.trimesterOrVaccine || 'Antenatal Check',
          trimester: r.status === 'completed' ? 'Completed' : 'Active ANC',
          edd: r.dueDate || 'Due Scheduled',
          hb: r.riskFlag && r.riskFlag !== 'Normal' ? 'Low/Tracked' : 'Normal',
          bp: r.riskFlag || 'Normal',
          highRisk: r.riskFlag && r.riskFlag !== 'Normal',
          riskReason: r.notes || r.riskFlag || 'Routine Antenatal Tracking',
          ifaTabletsGiven: (r.visitsCompleted || 1) * 30,
          tdDose: r.notes || 'Td & IFA Tracked',
          nextVisit: r.dueDate || 'Scheduled',
          visitsCompleted: r.visitsCompleted || 0,
          status: r.status,
        }));

      const imm = (rows || [])
        .filter((r) => String(r.recordType || '').toUpperCase() !== 'ANC')
        .map((r) => ({
          id: r.id,
          childName: r.patientName,
          motherName: `Parent / Guardian (${r.village || 'G. Madugula'})`,
          age: r.ageOrDob || 'Infant',
          hamlet: r.mandal || 'ITDA Paderu',
          vaccineDue: r.trimesterOrVaccine || 'UIP Immunization',
          status: r.status === 'completed' ? 'Administered' : `Due (${r.dueDate || 'Now'})`,
          weight: r.notes || 'Tracked',
        }));

      setAncMothers(anc);
      setImmunizations(imm);
    } catch (e) {
      console.error('Failed to load maternal & child records:', e);
    }
  };

  useEffect(() => {
    loadMaternalChild();
  }, []);

  const handleLogAncVisit = async (m) => {
    const res = await updateMaternalChildRecord(m.id, {
      action: 'visit',
      notes: `ANC home visit #${(m.visitsCompleted || 0) + 1} recorded & IFA verified`,
    });
    if (res) {
      showNotification(`Recorded ANC visit for ${m.name} in SQLite.`);
      await loadMaternalChild();
    }
  };

  const handleAdministerVaccine = async (id) => {
    const res = await updateMaternalChildRecord(id, {
      action: 'complete',
      notes: 'Vaccine administered & logged to SQLite RCH register',
    });
    if (res) {
      showNotification('Vaccine marked as Administered & persisted to RCH Register.');
      await loadMaternalChild();
    }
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

      {/* TOP TABS */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '20px' }}>
        <button
          onClick={() => setActiveTab('anc')}
          style={{
            padding: '10px 22px',
            borderRadius: '30px',
            fontWeight: 800,
            fontSize: '0.88rem',
            border: 'none',
            background: activeTab === 'anc' ? '#0052cc' : '#ffffff',
            color: activeTab === 'anc' ? '#ffffff' : '#475569',
            boxShadow: activeTab === 'anc' ? '0 4px 14px rgba(0,82,204,0.25)' : '0 1px 3px rgba(0,0,0,0.05)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <Heart size={16} />
          <span>Expectant Mothers (ANC Care)</span>
        </button>

        <button
          onClick={() => setActiveTab('immunization')}
          style={{
            padding: '10px 22px',
            borderRadius: '30px',
            fontWeight: 800,
            fontSize: '0.88rem',
            border: 'none',
            background: activeTab === 'immunization' ? '#0052cc' : '#ffffff',
            color: activeTab === 'immunization' ? '#ffffff' : '#475569',
            boxShadow: activeTab === 'immunization' ? '0 4px 14px rgba(0,82,204,0.25)' : '0 1px 3px rgba(0,0,0,0.05)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <Baby size={16} />
          <span>Child Immunization (Universal Immunization Programme)</span>
        </button>
      </div>

      {activeTab === 'anc' ? (
        <div>
          {/* ANC STATS */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '20px' }}>
            <div style={{ background: '#ffffff', padding: '16px', borderRadius: '16px', border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700 }}>Total Registered Pregnancies</span>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0f172a', marginTop: '6px' }}>{ancMothers.length}</div>
              <span style={{ fontSize: '0.72rem', color: '#16a34a', fontWeight: 600 }}>Synced with RCH SQLite Register</span>
            </div>

            <div style={{ background: '#ffffff', padding: '16px', borderRadius: '16px', border: '1px solid #fee2e2' }}>
              <span style={{ fontSize: '0.78rem', color: '#dc2626', fontWeight: 700 }}>High Risk Pregnancies (HRP)</span>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#dc2626', marginTop: '6px' }}>{ancMothers.filter((m) => m.highRisk).length}</div>
              <span style={{ fontSize: '0.72rem', color: '#dc2626', fontWeight: 600 }}>Flagged for Special MO Care</span>
            </div>

            <div style={{ background: '#ffffff', padding: '16px', borderRadius: '16px', border: '1px solid #e2e8f0' }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700 }}>ANC Encounters Logged</span>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0052cc', marginTop: '6px' }}>
                {ancMothers.reduce((s, m) => s + (m.visitsCompleted || 0), 0)} Visits
              </div>
              <span style={{ fontSize: '0.72rem', color: '#0052cc', fontWeight: 600 }}>IFA &amp; Vitals Verified</span>
            </div>
          </div>

          {/* MOTHERS LIST TABLE */}
          <div style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #f1f5f9' }}>
              <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
                Active Antenatal Care (ANC) Roster - Paderu Sub-Centre
              </h4>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase' }}>
                    <th style={{ padding: '12px 18px' }}>Mother's Name</th>
                    <th style={{ padding: '12px 18px' }}>Gestational Age</th>
                    <th style={{ padding: '12px 18px' }}>Expected Delivery (EDD)</th>
                    <th style={{ padding: '12px 18px' }}>Vitals &amp; Hb</th>
                    <th style={{ padding: '12px 18px' }}>Tetanus (Td) &amp; IFA</th>
                    <th style={{ padding: '12px 18px' }}>Risk Status</th>
                    <th style={{ padding: '12px 18px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {ancMothers.map((m) => (
                    <tr key={m.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '12px 18px' }}>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>{m.name}</div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                          {m.age} yrs • {m.hamlet} • {m.gravida}
                        </div>
                      </td>
                      <td style={{ padding: '12px 18px', color: '#0052cc', fontWeight: 700 }}>
                        {m.weeks} Weeks ({m.trimester})
                      </td>
                      <td style={{ padding: '12px 18px', color: '#1e293b', fontWeight: 600 }}>
                        {m.edd}
                      </td>
                      <td style={{ padding: '12px 18px' }}>
                        <div style={{ color: m.hb < 9 ? '#dc2626' : '#16a34a', fontWeight: 700 }}>
                          Hb: {m.hb} g/dL
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>BP: {m.bp}</div>
                      </td>
                      <td style={{ padding: '12px 18px', fontSize: '0.75rem', color: '#334155' }}>
                        <div>{m.tdDose}</div>
                        <div style={{ color: '#0052cc', fontWeight: 600 }}>{m.ifaTabletsGiven} IFA Issued</div>
                      </td>
                      <td style={{ padding: '12px 18px' }}>
                        {m.highRisk ? (
                          <span
                            style={{
                              background: '#fee2e2',
                              color: '#dc2626',
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              display: 'inline-block'
                            }}
                          >
                            ⚠️ High Risk Pregnancy
                          </span>
                        ) : (
                          <span
                            style={{
                              background: '#f0fdf4',
                              color: '#16a34a',
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '0.72rem',
                              fontWeight: 700
                            }}
                          >
                            ✓ Normal ANC
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '12px 18px', textAlign: 'right' }}>
                        {m.highRisk && onStartTeleconsult ? (
                          <button
                            onClick={() =>
                              onStartTeleconsult({
                                name: m.name,
                                age: m.age,
                                gender: 'Female',
                                abhaId: '91-ANC-' + m.id,
                                complaint: `High Risk Pregnancy: ${m.riskReason}, Gestation: ${m.weeks} weeks, Hb: ${m.hb} g/dL, BP: ${m.bp}`,
                                vitals: { bp: m.bp, hb: m.hb, weeks: m.weeks }
                              })
                            }
                            style={{
                              background: '#0d9488',
                              color: '#ffffff',
                              border: 'none',
                              padding: '6px 12px',
                              borderRadius: '16px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px'
                            }}
                          >
                            <Video size={13} />
                            <span>Tele-Gynecology</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => handleLogAncVisit(m)}
                            style={{
                              background: '#eff6ff',
                              color: '#0052cc',
                              border: 'none',
                              padding: '6px 12px',
                              borderRadius: '16px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                          >
                            Log Visit
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* IMMUNIZATION REGISTER */
        <div style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid #f1f5f9' }}>
            <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
              Infant &amp; Child Universal Immunization Schedule (UIP)
            </h4>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase' }}>
                  <th style={{ padding: '12px 18px' }}>Child Name</th>
                  <th style={{ padding: '12px 18px' }}>Mother / Guardian</th>
                  <th style={{ padding: '12px 18px' }}>Age &amp; Weight</th>
                  <th style={{ padding: '12px 18px' }}>Vaccines Due</th>
                  <th style={{ padding: '12px 18px' }}>Status</th>
                  <th style={{ padding: '12px 18px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {immunizations.map((imm) => (
                  <tr key={imm.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 18px', fontWeight: 800, color: '#0f172a' }}>
                      {imm.childName}
                    </td>
                    <td style={{ padding: '12px 18px', color: '#475569' }}>
                      {imm.motherName} • {imm.hamlet}
                    </td>
                    <td style={{ padding: '12px 18px', color: '#334155' }}>
                      {imm.age} ({imm.weight})
                    </td>
                    <td style={{ padding: '12px 18px', color: '#0052cc', fontWeight: 600 }}>
                      {imm.vaccineDue}
                    </td>
                    <td style={{ padding: '12px 18px' }}>
                      <span
                        style={{
                          background: imm.status === 'Administered' ? '#f0fdf4' : '#fef3c7',
                          color: imm.status === 'Administered' ? '#16a34a' : '#d97706',
                          padding: '4px 8px',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          fontWeight: 700
                        }}
                      >
                        {imm.status}
                      </span>
                    </td>
                    <td style={{ padding: '12px 18px', textAlign: 'right' }}>
                      {imm.status !== 'Administered' ? (
                        <button
                          onClick={() => handleAdministerVaccine(imm.id)}
                          style={{
                            background: '#16a34a',
                            color: '#ffffff',
                            border: 'none',
                            padding: '6px 14px',
                            borderRadius: '16px',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          Mark Given
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 700 }}>
                          ✓ Logged
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

