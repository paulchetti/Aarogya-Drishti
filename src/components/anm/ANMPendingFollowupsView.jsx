import React, { useState, useEffect } from 'react';
import {
  Clock,
  AlertCircle,
  CheckCircle,
  Phone,
  Video,
  Calendar,
  User,
  Heart,
  Baby,
  Activity,
  Send,
  ArrowRight
} from 'lucide-react';
import {
  fetchFollowups,
  updateFollowupStatus,
  sendProviderFeedback,
} from '../../services/workflowService';
import { getAllPatients, syncPatientsFromServer } from '../../services/referralRoutingService';

export default function ANMPendingFollowupsView({ onStartTeleconsult }) {
  const [toastMessage, setToastMessage] = useState('');
  const [followups, setFollowups] = useState([]);
  const [activeTab, setActiveTab] = useState('pending');
  const [outcomes, setOutcomes] = useState({});
  const [busyId, setBusyId] = useState('');

  const showNotification = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  const loadFollowups = async () => {
    try {
      const [rows] = await Promise.all([
        fetchFollowups(),
        syncPatientsFromServer().catch(() => null),
      ]);
      const ptMap = new Map(getAllPatients().map((p) => [p.id, p]));
      const mapped = (rows || []).map((r) => {
        const pt = ptMap.get(r.patientId);
        return {
          id: r.id,
          patientId: r.patientId || pt?.id || '',
          citizenName: r.patientName || pt?.name || 'Citizen Record',
          age: pt?.age ?? (parseInt(pt?.ageSex, 10) || undefined),
          gender: pt?.gender || pt?.ageSex?.match(/\/\s*([MF])\b/)?.[1],
          hamlet: r.village || pt?.village || 'Location unknown',
          phone: pt?.contact || 'Unknown',
          abhaId: pt?.abhaId,
          type: r.category || 'Home Follow-Up Visit',
          reason: r.notes || r.outcome || r.category || 'Clinical follow-up due',
          dueDate: r.dueDate || 'Date unconfirmed',
          priority: String(r.priority || 'Unknown').toUpperCase(),
          status: r.status || 'unknown',
          outcome: r.outcome || '',
          lastSeen: (r.updatedAt || r.createdAt || '').slice(0, 10) || 'Unknown',
          doctorRef: r.assignedTo || 'Unassigned',
        };
      });
      setFollowups(mapped);
    } catch (e) {
      console.error('Failed to load follow-ups:', e);
    }
  };

  useEffect(() => {
    loadFollowups();
  }, []);

  const pendingItems = followups.filter((f) => f.status !== 'completed');
  const completedItems = followups.filter((f) => f.status === 'completed');
  const visibleItems = activeTab === 'pending' ? pendingItems : completedItems;

  const highRiskCount = pendingItems.filter((f) => f.priority === 'CRITICAL' || f.priority === 'HIGH').length;
  const ancCount = pendingItems.filter((f) => /anc|pregnan|maternal|hb|anemia/i.test(`${f.type} ${f.reason}`)).length;
  const oralOncologyCount = pendingItems.filter((f) => /oral|biopsy|lesion|leukoplakia|oncolog/i.test(`${f.type} ${f.reason}`)).length;

  const handleResolveFollowup = async (f) => {
    setBusyId(f.id);
    try {
      const res = await updateFollowupStatus(f.id, {
        status: 'completed', patientId: f.patientId, outcome: outcomes[f.id].trim(),
      });
      if (!res) throw new Error();
      showNotification('Field follow-up recorded.');
      await loadFollowups();
    } catch {
      showNotification('Could not update follow-up on server.');
    } finally {
      setBusyId('');
    }
  };

  const handleLogReminder = async (f) => {
    setBusyId(f.id);
    const sent = await sendProviderFeedback({
      patientId: f.patientId,
      patientName: f.citizenName,
      recipientRole: 'phc_officer',
      message: `ANM Reminder & Home Outreach logged for ${f.citizenName} (${f.type}, Due: ${f.dueDate})`,
      urgency: f.priority === 'CRITICAL' || f.priority === 'HIGH' ? 'high' : 'normal',
    }).catch(() => null);
    setBusyId('');
    if (!sent) return showNotification('Could not send outreach alert.');
    showNotification(`Outreach alert logged & sent to PHC care team for ${f.citizenName}.`);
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

      {/* HEADER & TABS */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '22px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
            Pending Patient Follow-ups &amp; Overdue Field Alerts
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            SQLite-synced tracking of field visits, high-risk pregnancies, oral lesions &amp; NCD rechecks
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={() => setActiveTab('pending')}
            style={{
              padding: '8px 16px',
              borderRadius: '20px',
              border: 'none',
              background: activeTab === 'pending' ? '#dc2626' : '#ffffff',
              color: activeTab === 'pending' ? '#ffffff' : '#475569',
              fontWeight: 800,
              fontSize: '0.8rem',
              cursor: 'pointer'
            }}
          >
            Pending ({pendingItems.length})
          </button>
          <button
            onClick={() => setActiveTab('completed')}
            style={{
              padding: '8px 16px',
              borderRadius: '20px',
              border: '1px solid #cbd5e1',
              background: activeTab === 'completed' ? '#16a34a' : '#ffffff',
              color: activeTab === 'completed' ? '#ffffff' : '#475569',
              fontWeight: 800,
              fontSize: '0.8rem',
              cursor: 'pointer'
            }}
          >
            Completed ({completedItems.length})
          </button>
        </div>
      </div>

      {/* SUMMARY BANNER */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '16px', border: '1px solid #fee2e2' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: '#dc2626', fontWeight: 700, textTransform: 'uppercase' }}>Pending Field Visits</span>
            <AlertCircle size={20} color="#dc2626" />
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#dc2626', marginTop: '6px' }}>
            {pendingItems.length} Citizens
          </div>
          <span style={{ fontSize: '0.72rem', color: '#dc2626', fontWeight: 600 }}>{highRiskCount} High / Critical Priority</span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '16px', border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>High Risk ANC Alerts</span>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#0052cc', marginTop: '6px' }}>{ancCount} Cases</div>
          <span style={{ fontSize: '0.72rem', color: '#0052cc', fontWeight: 600 }}>Maternal &amp; Anemia Tracking</span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '16px', border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Oral Oncology / Biopsy</span>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#d97706', marginTop: '6px' }}>{oralOncologyCount} Cases</div>
          <span style={{ fontSize: '0.72rem', color: '#d97706', fontWeight: 600 }}>Lesion &amp; Teleconsult Escalations</span>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '16px', padding: '16px', border: '1px solid #e2e8f0' }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Visits Completed</span>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#16a34a', marginTop: '6px' }}>{completedItems.length} Resolved</div>
          <span style={{ fontSize: '0.72rem', color: '#16a34a', fontWeight: 600 }}>Synced with PHC &amp; Citizen EHR</span>
        </div>
      </div>

      {/* FOLLOW-UP CARDS */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {visibleItems.length === 0 ? (
          <div style={{ background: '#ffffff', borderRadius: '16px', padding: '28px', textAlign: 'center', border: '1px solid #e2e8f0', color: '#64748b', fontWeight: 600 }}>
            {activeTab === 'pending'
              ? 'All pending field follow-ups are completed!'
              : 'No completed follow-ups recorded yet.'}
          </div>
        ) : (
          visibleItems.map((f) => (
            <div
              key={f.id}
              style={{
                background: '#ffffff',
                borderRadius: '18px',
                border: f.priority === 'CRITICAL' || f.priority === 'HIGH' ? '2px solid #fecaca' : '1.5px solid #e2e8f0',
                padding: '20px 24px',
                boxShadow: f.priority === 'CRITICAL' ? '0 6px 20px rgba(220, 38, 38, 0.08)' : '0 2px 8px rgba(0,0,0,0.02)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '16px'
              }}
            >
              <div style={{ flex: 1, minWidth: '280px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 800, fontSize: '1.1rem', color: '#0f172a' }}>{f.citizenName}</span>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    {f.age ?? 'Age unknown'} • {f.gender || 'Gender unknown'} • {f.hamlet}
                  </span>
                  <span
                    style={{
                      background: f.status === 'completed' ? '#dcfce7' : f.priority === 'CRITICAL' || f.priority === 'HIGH' ? '#fee2e2' : '#fef3c7',
                      color: f.status === 'completed' ? '#15803d' : f.priority === 'CRITICAL' || f.priority === 'HIGH' ? '#dc2626' : '#d97706',
                      padding: '2px 10px',
                      borderRadius: '14px',
                      fontSize: '0.7rem',
                      fontWeight: 800
                    }}
                  >
                    ● {f.status === 'completed' ? 'COMPLETED' : `${f.priority} (Due: ${f.dueDate})`}
                  </span>
                </div>

                <div style={{ fontSize: '0.72rem', color: '#0284c7', fontFamily: 'monospace', marginTop: '2px' }}>
                  Patient ID: {f.patientId || 'Missing'} &bull; ABHA: {f.abhaId || 'Unknown'} • Contact: {f.phone}
                </div>

                <div style={{ fontSize: '0.86rem', color: '#1e293b', fontWeight: 700, marginTop: '8px' }}>
                  {f.type}
                </div>

                <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '2px' }}>
                  <strong>Notes:</strong> {f.status === 'completed' && f.outcome ? f.outcome : f.reason}
                </div>

                <div style={{ fontSize: '0.75rem', color: '#0052cc', fontWeight: 600, marginTop: '4px' }}>
                  Assigned Coordinator: {f.doctorRef} • Updated: {f.lastSeen}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '185px', alignItems: 'flex-end' }}>
                {f.status !== 'completed' && (!f.patientId || !f.id || f.status !== 'pending') && (
                  <span>Verify patient ID and task status before proceeding.</span>
                )}
                {f.status === 'pending' && f.patientId && f.id && (
                  <>
                    {/clinical review/i.test(f.type) ? (
                      <span>Clinician review required in the Visits tab.</span>
                    ) : (
                      <>
                      <textarea
                        aria-label={`Visit outcome for ${f.citizenName}`}
                        placeholder="Record visit findings and next steps"
                        value={outcomes[f.id] || ''}
                        onChange={(event) => setOutcomes({ ...outcomes, [f.id]: event.target.value })}
                        style={{ width: '100%', minHeight: 62 }}
                      />
                    <button
                      disabled={Boolean(busyId) || !outcomes[f.id]?.trim()}
                      onClick={() => handleResolveFollowup(f)}
                      style={{
                        background: '#16a34a',
                        color: '#ffffff',
                        border: 'none',
                        padding: '8px 16px',
                        borderRadius: '18px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        width: '100%',
                        textAlign: 'center'
                      }}
                    >
                      {busyId === f.id ? 'Saving...' : '✓ Mark Visit Done'}
                    </button>
                      </>
                    )}
                    <button
                      disabled={Boolean(busyId)}
                      onClick={() => handleLogReminder(f)}
                      style={{
                        background: '#eff6ff',
                        color: '#0052cc',
                        border: 'none',
                        padding: '7px 16px',
                        borderRadius: '18px',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px'
                      }}
                    >
                      <Send size={13} />
                      <span>Log Outreach Reminder</span>
                    </button>
                  </>
                )}

                {onStartTeleconsult && f.patientId && (
                  <button
                    onClick={() =>
                      onStartTeleconsult({
                        id: f.patientId,
                        name: f.citizenName,
                        age: f.age,
                        gender: f.gender,
                        abhaId: f.abhaId,
                        complaint: f.reason,
                        vitals: {}
                      })
                    }
                    style={{
                      background: '#0d9488',
                      color: '#ffffff',
                      border: 'none',
                      padding: '7px 16px',
                      borderRadius: '18px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px'
                    }}
                  >
                    <Video size={13} />
                    <span>Call Doctor Live</span>
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

