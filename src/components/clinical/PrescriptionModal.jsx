import React from 'react';
import { FileText, Printer, HeartPulse } from 'lucide-react';

export default function PrescriptionModal({ rx, patient, onClose }) {
  if (!rx?.id || !rx.patientId || (patient?.id && patient.id !== rx.patientId)) return null;
  const currentPatient = patient?.id === rx.patientId ? patient : {};
  const medicine = rx;
  const missing = 'Not recorded';
  const registration = /^(APMC-)?VERIFIED$/i.test(rx.prescriberRegId?.trim()) ? '' : rx.prescriberRegId;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '640px' }}>
        {/* Modal Top Actions */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileText size={20} color="#0d9488" />
            <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>Digital Medical Prescription</h3>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              className="btn-secondary"
              onClick={() => window.print()}
              style={{ padding: '6px 12px', fontSize: '0.8rem' }}
            >
              <Printer size={15} />
              <span>Print Rx</span>
            </button>
            <button
              onClick={onClose}
              style={{
                background: '#f1f5f9',
                border: 'none',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                cursor: 'pointer',
                fontWeight: 700
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Prescription Paper Document */}
        <div
          style={{
            border: '2px solid #e2e8f0',
            borderRadius: '16px',
            padding: '28px',
            background: '#ffffff',
            boxShadow: 'inset 0 0 15px rgba(0,0,0,0.02)'
          }}
        >
          {/* Header of Prescription */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              borderBottom: '2px solid #0d9488',
              paddingBottom: '16px',
              marginBottom: '16px'
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <HeartPulse size={22} color="#0d9488" />
                <strong style={{ fontSize: '1.15rem', color: '#0b3d2f' }}>AAROGYA DRISHTI</strong>
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                Prescription {rx.id}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#0f172a' }}>
                {medicine.prescribedBy || missing}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                Reg. No: {registration || missing}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#0d9488', fontWeight: 600 }}>
                {rx.status || missing}
              </div>
            </div>
          </div>

          {/* Patient Details strip */}
          <div
            style={{
              background: '#f8fafc',
              padding: '12px 16px',
              borderRadius: '10px',
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '8px',
              fontSize: '0.84rem',
              marginBottom: '20px'
            }}
          >
            <div>
              <span style={{ color: '#64748b' }}>Patient Name: </span>
              <strong>{rx.patientName || currentPatient.name || missing}</strong>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>Age / Gender: </span>
              <strong>{currentPatient.age ?? missing} / {currentPatient.gender || missing}</strong>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>ABHA ID: </span>
              <strong style={{ color: '#0d9488' }}>{currentPatient.abhaId || missing}</strong>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>Date Issued: </span>
              <strong>{medicine.createdAt?.slice(0, 10) || missing}</strong>
            </div>
          </div>

          {/* Rx Symbol & Medication Body */}
          <div style={{ marginBottom: '24px' }}>
            <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#0d9488', fontFamily: 'serif', marginBottom: '8px' }}>
              ℞
            </div>

            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px',
                background: '#fafafa'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '1.05rem', color: '#0f172a' }}>
                  {medicine.medicationName || missing} • Strength {medicine.strength || missing}
                </strong>
                <span style={{ background: '#e0f2fe', color: '#0369a1', fontWeight: 700, padding: '3px 10px', borderRadius: '12px', fontSize: '0.78rem' }}>
                  {medicine.dosage || missing} • Route {medicine.route || missing}
                </span>
              </div>

              <div style={{ margin: '8px 0', fontSize: '0.86rem', color: '#334155' }}>
                <strong>Frequency:</strong> {medicine.frequency || missing} • Starts {medicine.startDate || missing}
              </div>

              <div style={{ fontSize: '0.84rem', color: '#475569', background: '#ffffff', padding: '10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <strong>Clinical Instructions:</strong> {medicine.instructions || missing}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px', fontSize: '0.8rem', color: '#64748b' }}>
                <span>Duration: <strong>{medicine.duration || missing}</strong></span>
                <span>Refills remaining: <strong>{medicine.refillsRemaining ?? missing}</strong></span>
              </div>
            </div>
          </div>

          {(!registration || !rx.prescribedBy || !rx.dosage || !rx.frequency || !rx.duration ||
            !rx.instructions || !rx.startDate || !rx.route || !rx.strength || !rx.medicationName) && (
            <p role="alert">Incomplete order. Confirm missing details with the prescriber.</p>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
          <button className="btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

