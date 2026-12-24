import React, { useState, useEffect } from 'react';
import AadhaarAccess from '../AadhaarAccess';
import {
  registerPatient,
  staffCatchment,
  getAllPatients,
  syncPatientsFromServer,
  ITDA_PADERU_MANDALS,
} from '../../services/referralRoutingService';
import {
  UserPlus,
  CheckCircle,
  CreditCard,
  QrCode,
  Users,
  Shield,
  Heart,
  Activity,
  FileCheck,
  Calendar,
  AlertCircle
} from 'lucide-react';

import { formatClinicianSignature } from '../../services/sessionService';
import InlineOralScreeningSection, {
  buildInlinePatientScreeningFields,
} from '../common/InlineOralScreeningSection';

export default function ANMPatientEnrollmentView({ onStartTeleconsult, currentUser = null }) {
  const catchment = staffCatchment(currentUser);
  const [toastMessage, setToastMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdEnrollment, setCreatedEnrollment] = useState(null);
  const [inlineScreening, setInlineScreening] = useState({
    site: '',
    image: null,
    isSampleImage: false,
    aiResult: null,
  });
  const [screeningResetKey, setScreeningResetKey] = useState(0);

  const [formData, setFormData] = useState({
    name: '',
    guardianName: '',
    gender: '',
    age: '',
    dob: '',
    phone: '',
    mandal: catchment?.mandal || 'Paderu',
    hamlet: '',
    vulnerability: 'General BPL',
    chronicConditions: 'None',
    tobaccoUse: 'No',
    imagingConsent: false, dataProcessingConsent: false,
    systolic: '',
    diastolic: '',
    bloodSugar: '',
    height: '',
    weight: ''
  });

  const [recentEnrolled, setRecentEnrolled] = useState([]);

  const refreshRecentEnrollments = () => {
    const list = getAllPatients();
    setRecentEnrolled(
      list.slice(0, 12).map((pt) => ({
        id: pt.id,
        name: pt.name,
        guardian: pt.guardian || pt.caregiver || 'Family Head',
        gender: pt.gender || 'Unknown',
        age: pt.age ?? 'Unknown',
        hamlet: pt.habitation || pt.village || pt.mandal || 'Paderu',
        abhaId: pt.abhaId || pt.id,
        vulnerability: pt.vulnerability || 'Catchment Resident',
        chronic:
          pt.symptoms?.[0]?.label ||
          pt.suspicionReason ||
          'Enrolled in SQLite Register',
        date: pt.registeredDate || 'Active',
      }))
    );
  };

  useEffect(() => {
    refreshRecentEnrollments();
    syncPatientsFromServer().then(refreshRecentEnrollments).catch(() => null);
    window.addEventListener('aarogya_patients_updated', refreshRecentEnrollments);
    return () => window.removeEventListener('aarogya_patients_updated', refreshRecentEnrollments);
  }, []);

  const showNotification = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormError('');
    setFormData((prev) => ({ ...prev, [name]: value, ...(name==='mandal' ? {phcId:''} : {}) }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.age || !formData.phone) {
      setFormError('Please fill Citizen Full Name, Age, and 10-digit Mobile number.');
      return;
    }

    if (Boolean(formData.systolic) !== Boolean(formData.diastolic)) {
      setFormError('Enter both blood pressure readings or leave both blank.');
      return;
    }
    setIsSubmitting(true);
    setFormError('');

    const { oralPhotos, aiAssessment } = buildInlinePatientScreeningFields({
      ...inlineScreening,
      currentUser,
    });

    try {
      // Persist into central ITDA Paderu SQLite clinical registry
      const saved = await registerPatient({
        name: formData.name,
        guardian: formData.guardianName || '',
        gender: formData.gender,
        age: parseInt(formData.age, 10),
        dob: formData.dob,
        contact: formData.phone,
        vulnerability: formData.vulnerability,
        habitation: formData.hamlet,
        village: formData.hamlet,
        mandal: formData.mandal || 'Paderu',
        phcId: catchment?.phcId || formData.phcId,
        vitals: {
          ...(formData.systolic && formData.diastolic ? {bp:formData.systolic+'/'+formData.diastolic} : {}),
          ...(formData.bloodSugar ? {sugar:Number(formData.bloodSugar)} : {}),
          ...(formData.weight ? {weight:Number(formData.weight)} : {}),
        },
        exposureHistory: [
          {
            type: formData.tobaccoUse !== 'No' ? 'tobacco_chewing' : 'none',
            label: formData.tobaccoUse !== 'No' ? 'Chewing Tobacco / Gutkha' : 'No Habit Reported',
            active: formData.tobaccoUse !== 'No',
          },
        ],
        symptoms: [
          {
            type: 'general_checkup',
            label: formData.chronicConditions !== 'None' ? formData.chronicConditions : 'Routine NCD Screening',
          },
        ],
        oralPhotos,
        aiAssessment,
        consents: {
          examinationConsent: false,
          imagingConsent: formData.imagingConsent,
          teleconsultConsent: false,
          dataProcessingConsent: formData.dataProcessingConsent,
          timestamp: new Date().toISOString(),
        },
        actor: formatClinicianSignature(currentUser),
      });

      if (!saved) throw new Error('Please sign in again to register.');
      const createdPatient = saved.patient || saved;
      const newRecord = {
        id: createdPatient.id || `ENR-${Date.now().toString().slice(-4)}`,
        name: formData.name,
        guardian: formData.guardianName || '',
        gender: formData.gender,
        age: parseInt(formData.age, 10),
        hamlet: `${formData.hamlet} (${formData.mandal})`,
        abhaId: createdPatient.abhaId || '',
        vulnerability: formData.vulnerability,
        chronic: formData.chronicConditions,
        date: 'Just Now',
      };

      setCreatedEnrollment(saved.pendingSync ? null : newRecord);
      setInlineScreening({ site: '', image: null, isSampleImage: false, aiResult: null });
      setScreeningResetKey((prev) => prev + 1);
      refreshRecentEnrollments();
      showNotification(saved.pendingSync ? 'Saved on this device. Sync pending. Do not resubmit.'
        : `Enrolled & synced ${newRecord.name} (${newRecord.id})`);

      setFormData({
        name: '',
        guardianName: '',
        gender: '',
        age: '',
        dob: '',
        phone: '',
        mandal: catchment?.mandal || 'Paderu',
        hamlet: '',
        vulnerability: 'General BPL',
        chronicConditions: 'None',
        tobaccoUse: 'No',
        imagingConsent: false, dataProcessingConsent: false,
        systolic: '',
        diastolic: '',
        bloodSugar: '',
        height: '',
        weight: '',
      });
    } catch (err) {
      setFormError(err?.message || 'Unable to save enrollment to server. Please retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="anm-entry-page" style={{ padding: '24px', background: '#f8fafc' }}>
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

      {/* HEADER SUMMARY */}
      <div style={{ marginBottom: '22px' }}>
        <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
          Frontline Citizen Enrollment &amp; Demographics Intake
        </h3>
        <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
          Door-to-door Patient Registration, Longitudinal Electronic Health Record (EHR) &amp; Demographic Intake
        </p>
      </div>

      {/* REGISTRATION CONFIRMATION */}
      {createdEnrollment && (
        <div
          style={{
            background: 'linear-gradient(135deg, #0b2545 0%, #1e3a8a 100%)',
            color: '#ffffff',
            borderRadius: '20px',
            padding: '20px 24px',
            marginBottom: '24px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '16px',
            boxShadow: '0 8px 28px rgba(11, 37, 69, 0.2)'
          }}
        >
          <div>
            <span style={{ fontSize: '0.72rem', color: '#38bdf8', fontWeight: 800, textTransform: 'uppercase' }}>
              ✓ Patient registered in Aarogya Drishti
            </span>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '4px' }}>
              {createdEnrollment.name} • {createdEnrollment.age} yrs ({createdEnrollment.gender})
            </div>
            <div style={{ fontSize: '1.1rem', fontFamily: 'monospace', color: '#5eead4', fontWeight: 800, marginTop: '2px' }}>
              Patient ID {createdEnrollment.id}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#cbd5e1', marginTop: '4px' }}>
              Hamlet: {createdEnrollment.hamlet} • Category: {createdEnrollment.vulnerability}
            </div>
          </div>
          <button
            onClick={() => setCreatedEnrollment(null)}
            style={{
              background: '#38bdf8',
              color: '#0b2545',
              border: 'none',
              padding: '8px 18px',
              borderRadius: '20px',
              fontWeight: 800,
              fontSize: '0.8rem',
              cursor: 'pointer'
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ENROLLMENT FORM */}
      <form
        className="patient-entry-form"
        onSubmit={handleSubmit}
        style={{
          background: '#ffffff',
          borderRadius: '20px',
          padding: '24px',
          border: '1.5px solid #e2e8f0',
          boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
          marginBottom: '28px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '20px', paddingBottom: '14px', borderBottom: '1px solid #f1f5f9' }}>
          <div style={{ background: '#fff7ed', color: '#ff7a00', padding: '8px', borderRadius: '50%' }}>
            <UserPlus size={20} />
          </div>
          <div>
            <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
              Step 1: Citizen Demographic &amp; Household Profile
            </h4>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
              Enter details manually or use optional verified sharing.
            </span>
          </div>
        </div>

        <AadhaarAccess mode="enroll" catchment={catchment}
          onApply={fields => setFormData(prev => ({ ...prev, ...fields }))} />

        {formError && (
          <div style={{ marginBottom: '16px', padding: '10px 14px', borderRadius: '10px', background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontSize: '0.82rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={16} />
            <span>{formError}</span>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
              Citizen Full Name *
            </label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleInputChange}
              placeholder="e.g. Kondamma Korra"
              required
              style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
              Father / Husband / Guardian Name
            </label>
            <input
              type="text"
              name="guardianName"
              value={formData.guardianName}
              onChange={handleInputChange}
              placeholder="e.g. Ramu Korra"
              style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
              Age (Years) *
            </label>
            <input
              type="number"
              name="age"
              value={formData.age}
              onChange={handleInputChange}
              placeholder="e.g. 42"
              required
              style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
              Gender
            </label>
            <select
              name="gender" required
              value={formData.gender}
              onChange={handleInputChange}
              style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
            >
              <option value="">Select sex</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
              Mobile Phone (Citizen / Head) *
            </label>
            <input
              type="tel"
              name="phone"
              maxLength={10}
              value={formData.phone}
              onChange={handleInputChange}
              placeholder="10-digit Mobile"
              required
              style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
              Mandal (Alluri Sitharama Raju District) *
            </label>
            <select
              name="mandal"
              disabled={Boolean(catchment)}
              value={formData.mandal}
              onChange={handleInputChange}
              style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1.5px solid #0d9488', background: '#f0fdfa', fontSize: '0.82rem', fontWeight: 700, boxSizing: 'border-box' }}
            >
              {ITDA_PADERU_MANDALS.map((m) => (
                <option key={m.mandal} value={m.mandal}>
                  {m.mandal} ({m.mandalTe})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
              Hamlet / Habitation Area
            </label>
            <input
              name="hamlet"
              list="enrollment-hamlets"
              placeholder="Enter village or hamlet"
              required
              value={formData.hamlet}
              onChange={handleInputChange}
              style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
            />
            <datalist id="enrollment-hamlets">
              {ITDA_PADERU_MANDALS.find(m => m.mandal === formData.mandal)?.villages.map(v =>
                <option key={v.village} value={v.village} />
              )}
            </datalist>
            {catchment && <small>{catchment.name}</small>}
            {!catchment && <label>Primary Health Centre
              <select required name="phcId" value={formData.phcId || ''} onChange={handleInputChange}>
                <option value="">Choose PHC</option>
                {ITDA_PADERU_MANDALS.find(m=>m.mandal===formData.mandal)?.phcs.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>}
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
              Socio-Economic Vulnerability
            </label>
            <select
              name="vulnerability"
              value={formData.vulnerability}
              onChange={handleInputChange}
              style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
            >
              <option value="General BPL">General BPL (White Ration Card)</option>
              <option value="PVTG (Particularly Vulnerable Tribal)">PVTG (Tribal Group)</option>
              <option value="Antenatal Mother (ANC)">Antenatal Mother (ANC)</option>
              <option value="Postnatal Mother (PNC)">Postnatal Mother (PNC)</option>
              <option value="Senior Citizen (Elderly BPL)">Senior Citizen (Elderly BPL)</option>
              <option value="Specially Abled / PwD">Specially Abled / PwD</option>
            </select>
          </div>
        </div>

        {/* VITALS SECTION */}
        <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #f1f5f9' }}>
          <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', marginBottom: '12px' }}>
            Step 2: Baseline Clinical Vitals &amp; Comorbidity Screening
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                Systolic BP (mmHg)
              </label>
              <input
                type="number"
                name="systolic"
                value={formData.systolic}
                onChange={handleInputChange}
                style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                Diastolic BP (mmHg)
              </label>
              <input
                type="number"
                name="diastolic"
                value={formData.diastolic}
                onChange={handleInputChange}
                style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                Random Blood Sugar (mg/dL)
              </label>
              <input
                type="number"
                name="bloodSugar"
                value={formData.bloodSugar}
                onChange={handleInputChange}
                style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                Weight (kg)
              </label>
              <input
                type="number"
                name="weight"
                value={formData.weight}
                onChange={handleInputChange}
                style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                Known Chronic Condition
              </label>
              <select
                name="chronicConditions"
                value={formData.chronicConditions}
                onChange={handleInputChange}
                style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              >
                <option value="None">None Reported</option>
                <option value="Hypertension">Hypertension</option>
                <option value="Type 2 Diabetes">Type 2 Diabetes</option>
                <option value="Tuberculosis (Under DOTS)">Tuberculosis (Under DOTS)</option>
                <option value="Asthma / COPD">Asthma / COPD</option>
                <option value="Sickle Cell Anemia">Sickle Cell Anemia (Tribal Screen)</option>
              </select>
            </div>
          </div>
        </div>

        {/* STEP 3: INLINE AI ORAL CAVITY SCREENING */}
        <div style={{ marginTop: '20px' }}>
          <InlineOralScreeningSection
            screeningDesignation={currentUser?.designation}
            patientName={formData.name}
            mobile={formData.phone}
            researchIntake={{ tobacco: formData.tobaccoUse }}
            photoConsentGranted={formData.imagingConsent}
            title="Step 3: AI Oral Cavity Screening (Camera / Photo Analysis)"
            habitsSummary={formData.tobaccoUse !== 'No' ? formData.tobaccoUse : ''}
            resetKey={screeningResetKey}
            onScreeningChange={setInlineScreening}
          />
          <label>
            <input type="checkbox" required checked={formData.dataProcessingConsent}
              onChange={e => setFormData({...formData, dataProcessingConsent:e.target.checked})}/>
            Patient agrees to store this patient record
          </label>
          <label>
            <input type="checkbox" checked={formData.imagingConsent}
              onChange={e => setFormData({...formData, imagingConsent:e.target.checked})}/>
            Consent for oral photography and AI review
          </label>
        </div>

        <div style={{ marginTop: '22px', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button
            type="submit"
            style={{
              background: 'linear-gradient(100deg, #ff7a00, #f97316)',
              color: '#ffffff',
              border: 'none',
              padding: '11px 26px',
              borderRadius: '24px',
              fontWeight: 800,
              fontSize: '0.88rem',
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(255, 122, 0, 0.25)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <UserPlus size={16} />
            <span>Complete Enrollment</span>
          </button>
        </div>
      </form>

      {/* RECENTLY ENROLLED CITIZENS LIST */}
      <div style={{ background: '#ffffff', borderRadius: '18px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #f1f5f9' }}>
          <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
            Recently Enrolled Citizens (Sub-Centre Paderu Register)
          </h4>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase' }}>
                <th style={{ padding: '12px 18px' }}>Citizen &amp; ABHA ID</th>
                <th style={{ padding: '12px 18px' }}>Guardian</th>
                <th style={{ padding: '12px 18px' }}>Age / Gender</th>
                <th style={{ padding: '12px 18px' }}>Hamlet</th>
                <th style={{ padding: '12px 18px' }}>Vulnerability Category</th>
                <th style={{ padding: '12px 18px' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {recentEnrolled.map((item) => (
                <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '12px 18px' }}>
                    <div style={{ fontWeight: 800, color: '#0f172a' }}>{item.name}</div>
                    <div style={{ fontSize: '0.72rem', color: '#0284c7', fontFamily: 'monospace' }}>
                      {item.abhaId}
                    </div>
                  </td>
                  <td style={{ padding: '12px 18px', color: '#475569' }}>
                    {item.guardian}
                  </td>
                  <td style={{ padding: '12px 18px', color: '#334155' }}>
                    {item.age} yrs • {item.gender}
                  </td>
                  <td style={{ padding: '12px 18px', color: '#64748b' }}>
                    {item.hamlet}
                  </td>
                  <td style={{ padding: '12px 18px' }}>
                    <span style={{ background: '#f1f5f9', color: '#334155', padding: '3px 8px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 600 }}>
                      {item.vulnerability}
                    </span>
                  </td>
                  <td style={{ padding: '12px 18px' }}>
                    <span style={{ background: '#f0fdf4', color: '#16a34a', padding: '3px 8px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 700 }}>
                      ✓ Enrolled ({item.date})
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

