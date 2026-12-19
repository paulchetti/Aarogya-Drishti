import { SaveOfflineSummary } from '../common/OfflineSummary';
import React, { useMemo, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';

export default function PatientRecordsDirectory({ patients = [], onSelectPatient, onBack, status }) {
  const [searchTerm, setSearchTerm] = useState('');
  const filteredPatients = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return patients;
    return patients.filter((patient) =>
      [patient.name, patient.id, patient.village]
        .some((value) => String(value || '').toLowerCase().includes(query))
    );
  }, [patients, searchTerm]);

  return (
    <main style={{ width: '100%', minHeight: '70vh', padding: '28px clamp(16px, 4vw, 48px)', background: '#f4f7fb' }}>
      <div style={{ maxWidth: '1180px', margin: '0 auto' }}>
        <button
          type="button"
          onClick={onBack}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '9px 14px',
            border: '1px solid #dbe3ee',
            borderRadius: '24px',
            background: '#fff',
            color: '#334155',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <ArrowLeft size={16} /> Back to Dashboard
        </button>

        {status && <p role="status">{status}</p>}

        <section style={{ marginTop: '22px', padding: '24px', border: '1px solid #e2e8f0', borderRadius: '16px', background: '#fff', boxShadow: '0 8px 28px rgba(15, 23, 42, 0.05)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
            <div>
              <h1 style={{ margin: 0, color: '#0f172a', fontSize: '1.45rem' }}>Patient Medical Records</h1>
              <p style={{ margin: '6px 0 0', color: '#64748b', fontSize: '0.9rem' }}>
                Search saved patient records and select a patient to view their medical record.
              </p>
            </div>
            <span style={{ padding: '7px 11px', borderRadius: '20px', background: '#f1f5f9', color: '#475569', fontSize: '0.8rem', fontWeight: 700 }}>
              {filteredPatients.length} {filteredPatients.length === 1 ? 'patient' : 'patients'}
            </span>
          </div>

          <label htmlFor="patient-record-search" style={{ display: 'block', marginTop: '22px', color: '#334155', fontSize: '0.82rem', fontWeight: 700 }}>
            Search by patient name, patient ID, or village
          </label>
          <div style={{ position: 'relative', marginTop: '7px', maxWidth: '520px' }}>
            <Search size={17} aria-hidden="true" style={{ position: 'absolute', top: '50%', left: '12px', transform: 'translateY(-50%)', color: '#64748b' }} />
            <input
              id="patient-record-search"
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search name, patient ID, or village..."
              style={{ boxSizing: 'border-box', width: '100%', padding: '11px 12px 11px 38px', border: '1px solid #cbd5e1', borderRadius: '9px', color: '#0f172a', fontSize: '0.9rem' }}
            />
          </div>

          <div style={{ overflowX: 'auto', marginTop: '18px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '650px' }}>
              <thead>
                <tr style={{ background: '#f8fafc', color: '#475569', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                  {['Patient', 'Patient ID', 'Age / Sex', 'Village', 'Registration', ''].map((heading) => (
                    <th key={heading || 'action'} scope="col" style={{ padding: '12px 14px', borderBottom: '1px solid #e2e8f0' }}>{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredPatients.map((patient) => (
                  <tr key={patient.id} style={{ borderBottom: '1px solid #eef2f7', color: '#334155', fontSize: '0.88rem' }}>
                    <td style={{ padding: '13px 14px', fontWeight: 700, color: '#0f172a' }}>{patient.name || 'Name not recorded'}</td>
                    <td style={{ padding: '13px 14px' }}>{patient.id || 'ID not recorded'}</td>
                    <td style={{ padding: '13px 14px' }}>{patient.ageSex || 'Not recorded'}</td>
                    <td style={{ padding: '13px 14px' }}>{patient.village || 'Not recorded'}</td>
                    <td style={{ padding: '13px 14px' }}>{patient.registeredDate || 'Not recorded'}</td>
                    <td style={{ padding: '13px 14px', textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={() => onSelectPatient?.(patient)}
                        aria-label={`Open medical record for ${patient.name || patient.id}`}
                        style={{ padding: '8px 12px', border: 0, borderRadius: '8px', background: '#e8f7f5', color: '#0f766e', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                      >
                        View Record
                      </button>
                      <SaveOfflineSummary patient={patient} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!status && filteredPatients.length === 0 && (
              <div role="status" style={{ padding: '32px 16px', textAlign: 'center', color: '#64748b', fontSize: '0.9rem' }}>
                {patients.length === 0
                  ? 'No saved patient records are available yet. Register a patient to see their record here.'
                  : 'No saved patient records match your search.'}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
