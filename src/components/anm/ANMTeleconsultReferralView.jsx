import React, { useState, useEffect } from 'react';
import {
  Video,
  UserCheck,
  Calendar,
  Clock,
  Phone,
  AlertTriangle,
  CheckCircle,
  FileText,
  Activity
} from 'lucide-react';
import {
  getSpecialistReferrals,
  getAllPatients,
  syncPatientsFromServer,
} from '../../services/referralRoutingService';
import { fetchCallDirectory } from '../../services/videoCallService';
import { fetchSchedules } from '../../services/workflowService';

export default function ANMTeleconsultReferralView({ onStartTeleconsult }) {
  const [toastMessage, setToastMessage] = useState('');
  const [referrals, setReferrals] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [specialistOnCall, setSpecialistOnCall] = useState(true);

  const loadReferralsAndDoctors = async () => {
    try {
      const [dirRes, schedRes] = await Promise.all([
        fetchCallDirectory().catch(() => null),
        fetchSchedules().catch(() => ({ onCall: true })),
        syncPatientsFromServer().catch(() => null),
      ]);

      setSpecialistOnCall(Boolean(schedRes?.onCall));
      const allUsers = Array.isArray(dirRes) ? dirRes : (dirRes?.contacts || dirRes?.users || []);
      setDoctors(
        allUsers.filter((u) => ['phc_officer', 'specialist'].includes(u.designation || u.role)).slice(0, 4)
      );

      const specRefs = getSpecialistReferrals();
      const allPts = getAllPatients();
      const merged = [];
      const seen = new Set();

      [...specRefs, ...allPts].forEach((p) => {
        if (seen.has(p.id)) return;
        const isHigh =
          p.status === 'referred_to_specialist' ||
          p.status === 'urgent_referral' ||
          p.aiAssessment?.finding === 'suspicious_finding' ||
          (p.suspicionScore && parseInt(p.suspicionScore, 10) >= 60) ||
          p.referral != null;
        if (!isHigh && merged.length >= 6) return;
        seen.add(p.id);

        merged.push({
          id: p.id,
          patientId: p.id,
          patientName: p.name,
          age: p.age || parseInt(p.ageSex, 10) || 45,
          gender: p.gender || (p.ageSex?.includes('/ F') ? 'Female' : 'Male'),
          hamlet: `${p.village || 'G. Madugula'} (${p.mandal || 'Paderu'})`,
          abhaId: p.abhaId || p.id,
          referredDoctor: p.referral?.specialistDoctor || p.assignedPhc?.medicalOfficer || 'Dr. Sandeep Kumar',
          doctorRole: p.referral?.specialistCenter || p.assignedPhc?.name || 'PHC Medical Officer',
          complaint: p.suspicionReason || p.referral?.findingsSummary || p.symptoms?.[0]?.label || 'Oral Lesion & Triage Review',
          priority: isHigh ? 'URGENT' : 'HIGH',
          vitals: p.vitals || {},
          status: p.status === 'biopsy_endorsed' ? 'Biopsy Plan Endorsed' : 'Queued for Video Consult',
          raw: p,
        });
      });
      setReferrals(merged);
    } catch (e) {
      console.error('Failed to load teleconsult referral queue:', e);
    }
  };

  useEffect(() => {
    loadReferralsAndDoctors();
    window.addEventListener('aarogya_patients_updated', loadReferralsAndDoctors);
    return () => window.removeEventListener('aarogya_patients_updated', loadReferralsAndDoctors);
  }, []);

  const showNotification = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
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

      {/* DOCTOR AVAILABILITY CARDS FROM SQLITE */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        {doctors.map((doc) => {
          const isSpec = doc.role === 'specialist';
          const available = isSpec ? specialistOnCall : true;
          return (
            <div key={doc.id} style={{ background: '#ffffff', borderRadius: '16px', padding: '18px', border: isSpec ? '1px solid #fed7aa' : '1px solid #ccfbf1', display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: isSpec ? '#fff7ed' : '#f0fdfa', color: isSpec ? '#c2410c' : '#0f766e', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '1.1rem', border: isSpec ? '2px solid #f97316' : '2px solid #0d9488' }}>
                {doc.name.charAt(0)}
              </div>
              <div>
                <div style={{ fontWeight: 800, color: '#0f172a' }}>{doc.name}</div>
                <div style={{ fontSize: '0.75rem', color: isSpec ? '#f97316' : '#0d9488', fontWeight: 700 }}>{doc.roleLabel} ({doc.facility || 'Paderu Hub'})</div>
                <div style={{ fontSize: '0.72rem', color: available ? '#16a34a' : '#d97706', fontWeight: 600, marginTop: '2px' }}>
                  ● {available ? 'On-Call Ready for Live Video Consult' : 'Scheduled / Asynchronous Review'}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* REFERRAL QUEUE */}
      <div style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #f1f5f9' }}>
          <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
            Village Frontline Teleconsultation Referral Queue ({referrals.length})
          </h4>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
            Live high-risk patients from SQLite awaiting PHC MO &amp; Specialist teleconsultation
          </span>
        </div>

        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {referrals.map((ref) => (
            <div
              key={ref.id}
              style={{
                border: '1.5px solid #e2e8f0',
                borderRadius: '16px',
                padding: '16px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '14px',
                background: '#ffffff'
              }}
            >
              <div style={{ flex: 1, minWidth: '260px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 800, fontSize: '1.05rem', color: '#0f172a' }}>{ref.patientName}</span>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    {ref.age} yrs • {ref.gender} • {ref.hamlet}
                  </span>
                  <span
                    style={{
                      background: ref.priority === 'URGENT' ? '#fee2e2' : '#fef3c7',
                      color: ref.priority === 'URGENT' ? '#dc2626' : '#d97706',
                      padding: '2px 8px',
                      borderRadius: '12px',
                      fontSize: '0.7rem',
                      fontWeight: 800
                    }}
                  >
                    ● {ref.priority}
                  </span>
                </div>

                <div style={{ fontSize: '0.82rem', color: '#334155', marginTop: '6px' }}>
                  <strong>Clinical Findings:</strong> {ref.complaint}
                </div>

                <div style={{ fontSize: '0.75rem', color: '#0d9488', fontWeight: 700, marginTop: '4px' }}>
                  Routed To: {ref.referredDoctor} ({ref.doctorRole}) • {ref.status}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  onClick={() =>
                    onStartTeleconsult({
                      id: ref.patientId,
                      name: ref.patientName,
                      age: ref.age,
                      gender: ref.gender,
                      abhaId: ref.abhaId,
                      complaint: ref.complaint,
                      vitals: ref.vitals,
                      raw: ref.raw,
                    })
                  }
                  style={{
                    background: 'linear-gradient(100deg, #0d9488, #0f766e)',
                    color: '#ffffff',
                    border: 'none',
                    padding: '10px 20px',
                    borderRadius: '24px',
                    fontWeight: 800,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 4px 12px rgba(13, 148, 136, 0.25)'
                  }}
                >
                  <Video size={16} />
                  <span>Start Live Video Call</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

