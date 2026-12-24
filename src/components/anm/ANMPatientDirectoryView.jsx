import React, { useState, useEffect } from 'react';
import {
  Search,
  Filter,
  User,
  Phone,
  FileText,
  Video,
  Calendar,
  AlertTriangle,
  CheckCircle,
  ExternalLink,
  Activity,
  Heart,
  Sparkles,
  MapPin,
  Building,
  ShieldCheck
} from 'lucide-react';
import { getAllPatients, syncPatientsFromServer } from '../../services/referralRoutingService';
import { bookConsultationSlot, createFollowup } from '../../services/workflowService';
import { formatClinicianSignature } from '../../services/sessionService';
import { useLanguage } from '../../context/LanguageContext';
import PatientProfileView from '../clinical/PatientProfileView';

export default function ANMPatientDirectoryView({ onStartTeleconsult, currentUser = null }) {
  const { language, t } = useLanguage();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedHamlet, setSelectedHamlet] = useState('ALL');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedPatientModal, setSelectedPatientModal] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const [patients, setPatients] = useState([]);

  // Helper to sync and transform live patients from SQLite + referralRoutingService
  const loadPatients = () => {
    try {
      const liveList = getAllPatients();
      const mappedLive = liveList.map((pt) => {
        let ageNum = 45;
        let genderStr = 'Male';
        if (pt.ageSex) {
          const parts = pt.ageSex.split('/');
          ageNum = parseInt(parts[0], 10) || 45;
          genderStr = parts[1]?.trim() === 'F' ? 'Female' : 'Male';
        } else if (pt.age) {
          ageNum = pt.age;
          genderStr = pt.gender || 'Male';
        }

        const isHighRisk =
          (pt.suspicionScore && parseInt(pt.suspicionScore, 10) >= 60) ||
          pt.status === 'urgent_referral' ||
          pt.status === 'referred_to_specialist' ||
          pt.referral != null;

        return {
          id: pt.id,
          name: language === 'te' && pt.nameTe ? pt.nameTe : pt.name,
          age: ageNum,
          gender: genderStr,
          hamlet: `${pt.village || pt.habitation || 'G. Madugula'} (${pt.mandal || 'ITDA Paderu'})`,
          mandal: pt.mandal,
          village: pt.village,
          phone: pt.contact || 'On File',
          abhaId: pt.abhaId || pt.id,
          category: pt.referral ? 'Oncology Referral' : 'Oral Screening',
          vitals: pt.vitals || {},
          chronic: pt.suspicionReason || (pt.symptoms && pt.symptoms[0]?.label) || 'Under Active Triage',
          oralScreening: pt.oralLesionSite ? `${pt.oralLesionSite} Lesion (${pt.suspicionScore || 'Tracked'})` : (pt.aiAssessment?.classification || 'Primary Screening'),
          lastVisit: pt.registeredDate || 'Active',
          risk: isHighRisk ? 'HIGH' : 'MODERATE',
          teleconsultDone: pt.teleconsult?.status === 'completed',
          assignedAnm: pt.assignedAnm,
          assignedPhc: pt.assignedPhc,
          exposureHistory: pt.exposureHistory,
          symptoms: pt.symptoms,
          referral: pt.referral,
          isLiveRouted: true,
          raw: pt,
        };
      });

      setPatients(mappedLive);
    } catch (e) {
      console.error('Failed to load patients for ANM directory:', e);
      setPatients([]);
    }
  };

  useEffect(() => {
    loadPatients();
    syncPatientsFromServer().then(loadPatients).catch(() => null);
    const handleUpdate = () => loadPatients();
    window.addEventListener('aarogya_patients_updated', handleUpdate);
    return () => window.removeEventListener('aarogya_patients_updated', handleUpdate);
  }, [language]);

  const showNotification = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  const filteredPatients = patients.filter((pt) => {
    const matchesSearch =
      pt.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      pt.abhaId.includes(searchTerm) ||
      pt.phone.includes(searchTerm) ||
      (pt.chronic && pt.chronic.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesHamlet = selectedHamlet === 'ALL' || pt.hamlet.includes(selectedHamlet);
    const matchesCat = selectedCategory === 'ALL' || pt.category === selectedCategory;

    return matchesSearch && matchesHamlet && matchesCat;
  });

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

      {/* HEADER & FILTER BAR */}
      <div style={{ marginBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
              {language === 'te'
                ? 'గ్రామ రోగుల డైరెక్టరీ & నిరంతర ఆరోగ్య రికార్డులు'
                : 'Village Patient Directory & Longitudinal Health Records'}
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
              {language === 'te'
                ? 'ఐటీడీఏ పాడేరు సబ్-సెంటర్ పరిధిలోని నమోదైన పౌరులు & ఆటో-రౌటింగ్ జాబితా'
                : 'Intelligent Catchment Routing • Sub-Centre ANM & PHC Inbound Registry'}
            </p>
          </div>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: '#ffedd5',
              color: '#c2410c',
              padding: '6px 14px',
              borderRadius: '20px',
              fontSize: '0.78rem',
              fontWeight: 800,
              border: '1.5px solid #fed7aa'
            }}
          >
            <Sparkles size={14} />
            <span>{patients.length} {language === 'te' ? 'నమోదైన పౌరులు' : 'Catchment Citizens Active'}</span>
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '22px' }}>
        <div style={{ flex: 1, minWidth: '280px', display: 'flex', alignItems: 'center', background: '#ffffff', padding: '8px 16px', borderRadius: '30px', border: '1px solid #cbd5e1' }}>
          <Search size={16} color="#64748b" style={{ marginRight: '8px' }} />
          <input
            type="text"
            placeholder={language === 'te' ? 'పేరు, ఆభా ఐడీ, ఫోన్ లేదా పరిస్థితి ద్వారా శోధించండి...' : 'Search by citizen name, ABHA ID, phone, symptoms...'}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ border: 'none', outline: 'none', width: '100%', fontSize: '0.88rem' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <Filter size={16} color="#64748b" />
          <select
            value={selectedHamlet}
            onChange={(e) => setSelectedHamlet(e.target.value)}
            style={{ padding: '8px 14px', borderRadius: '20px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.85rem', fontWeight: 600, outline: 'none' }}
          >
            <option value="ALL">{language === 'te' ? 'అన్ని గ్రామాలు / ఆవాసాలు' : 'All Mandals & Villages'}</option>
            <option value="G. Madugula">G. Madugula</option>
            <option value="Paderu">Paderu Catchment</option>
            <option value="Vanabhasingi">Vanabhasingi</option>
            <option value="Minumuluru">Minumuluru</option>
          </select>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            style={{ padding: '8px 14px', borderRadius: '20px', border: '1px solid #cbd5e1', background: '#ffffff', fontSize: '0.85rem', fontWeight: 600, outline: 'none' }}
          >
            <option value="ALL">{language === 'te' ? 'అన్ని విభాగాలు' : 'All Priority Categories'}</option>
            <option value="Oncology Referral">Oncology Referral</option>
            <option value="Oral Screening">Oral Screening</option>
            <option value="NCD Patient">NCD Patient</option>
            <option value="Elderly">Elderly (60+)</option>
          </select>
        </div>
      </div>

      {/* PATIENT TABLE */}
      <div style={{ background: '#ffffff', borderRadius: '20px', boxShadow: '0 4px 18px rgba(0,0,0,0.04)', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '950px' }}>
            <thead>
              <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                <th style={{ padding: '14px 18px' }}>{language === 'te' ? 'రోగి & ఆభా ఐడీ' : 'Citizen & ABHA ID'}</th>
                <th style={{ padding: '14px 16px' }}>{language === 'te' ? 'వయస్సు / లింగం' : 'Age / Sex'}</th>
                <th style={{ padding: '14px 16px' }}>{language === 'te' ? 'లొకేషన్ / కేటాయించిన పీహెచ్‌సీ' : 'Mandal & Catchment PHC'}</th>
                <th style={{ padding: '14px 16px' }}>{language === 'te' ? 'లక్షణాలు / నోటి స్క్రీనింగ్' : 'Screening / Habit Risk'}</th>
                <th style={{ padding: '14px 16px' }}>{language === 'te' ? 'రిస్క్ టైర్' : 'Acuity Risk'}</th>
                <th style={{ padding: '14px 16px', textAlign: 'center' }}>{language === 'te' ? 'టెలికన్సల్ట్' : '3-Way Video'}</th>
                <th style={{ padding: '14px 18px', textAlign: 'right' }}>{language === 'te' ? 'చర్యలు' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredPatients.map((pt) => (
                <tr
                  key={pt.id}
                  style={{
                    borderBottom: '1px solid #f1f5f9',
                    fontSize: '0.85rem',
                    background: pt.id === 'ADP-2026-0046' ? '#fffbeb' : pt.isLiveRouted ? '#f0fdfa' : '#ffffff',
                    transition: 'background 0.15s ease'
                  }}
                >
                  <td style={{ padding: '14px 18px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div
                        style={{
                          width: '38px',
                          height: '38px',
                          borderRadius: '50%',
                          background: pt.risk === 'HIGH' ? '#ffedd5' : '#e0f2fe',
                          color: pt.risk === 'HIGH' ? '#c2410c' : '#0369a1',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          fontSize: '0.9rem',
                          flexShrink: 0
                        }}
                      >
                        {pt.name.charAt(0)}
                      </div>
                      <div>
                        <div style={{ fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span>{pt.name}</span>
                          {pt.id === 'ADP-2026-0046' && (
                            <span style={{ fontSize: '0.65rem', background: '#dc2626', color: '#ffffff', padding: '2px 6px', borderRadius: '10px', fontWeight: 800 }}>
                              DEMO CASE
                            </span>
                          )}
                          {pt.isLiveRouted && pt.id !== 'ADP-2026-0046' && (
                            <span style={{ fontSize: '0.65rem', background: '#0d9488', color: '#ffffff', padding: '2px 6px', borderRadius: '10px', fontWeight: 800 }}>
                              NEW INTAKE
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: '#0284c7', fontFamily: 'monospace', fontWeight: 600 }}>
                          {pt.abhaId}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td style={{ padding: '14px 16px', color: '#334155', fontWeight: 600 }}>
                    {pt.age} yrs • {pt.gender}
                  </td>

                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ fontWeight: 700, color: '#1e293b' }}>{pt.hamlet}</div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      {pt.assignedPhc?.name || 'G. Madugula PHC'}
                    </div>
                  </td>

                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>{pt.oralScreening}</div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{pt.chronic}</div>
                  </td>

                  <td style={{ padding: '14px 16px' }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '4px 10px',
                        borderRadius: '20px',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        background: pt.risk === 'HIGH' ? '#fee2e2' : pt.risk === 'MODERATE' ? '#fef3c7' : '#dcfce7',
                        color: pt.risk === 'HIGH' ? '#b91c1c' : pt.risk === 'MODERATE' ? '#b45309' : '#15803d'
                      }}
                    >
                      {pt.risk === 'HIGH' && <AlertTriangle size={12} />}
                      <span>{pt.risk} PRIORITY</span>
                    </span>
                  </td>

                  <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                    {onStartTeleconsult && (
                      <button
                        onClick={() =>
                          onStartTeleconsult({
                            id: pt.id,
                            name: pt.name,
                            age: pt.age,
                            gender: pt.gender,
                            ageSex: `${pt.age} / ${pt.gender.charAt(0)}`,
                            abhaId: pt.abhaId,
                            complaint: pt.chronic,
                            vitals: pt.vitals,
                            assignedPhc: pt.assignedPhc,
                            assignedAnm: pt.assignedAnm,
                            referral: pt.referral,
                            raw: pt.raw || pt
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
                          gap: '6px',
                          boxShadow: '0 2px 6px rgba(13,148,136,0.25)'
                        }}
                        title={language === 'te' ? 'పీహెచ్‌సీ & నిపుణుడితో వీడియో కాల్ ప్రారంభించండి' : 'Launch 3-Way Video Gateway with PHC MO & Specialist'}
                      >
                        <Video size={13} />
                        <span>{language === 'te' ? 'వీడియో కాల్' : '3-Way Video'}</span>
                      </button>
                    )}
                  </td>

                  <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                    <button
                      onClick={() => setSelectedPatientModal(pt)}
                      style={{
                        background: '#eff6ff',
                        color: '#0052cc',
                        border: 'none',
                        padding: '6px 14px',
                        borderRadius: '14px',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      {language === 'te' ? 'వివరాలు' : 'Profile'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* PATIENT DETAIL VIEW */}
      {selectedPatientModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: '#f8fafc', overflow: 'auto' }}>
          <PatientProfileView
            patient={selectedPatientModal.raw || selectedPatientModal}
            currentUser={
              currentUser
                ? {
                    name: currentUser.name,
                    role: `${currentUser.roleLabel || currentUser.role || 'ANM'} (${currentUser.regId || 'ANM'})`,
                    avatar: currentUser.avatar,
                  }
                : { name: 'ANM Lakshmi Devi', role: 'Village Health Worker (ANM)' }
            }
            onBack={() => setSelectedPatientModal(null)}
            onUpdate={() => syncPatientsFromServer().then(loadPatients).catch(() => null)}
            onScheduleVisit={async () => {
              const targetPt = selectedPatientModal;
              const dueDate = new Date(Date.now() + 86400000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
              const task = await createFollowup({
                patientId: targetPt.id,
                category: 'Home Outreach & Oral Follow-up',
                priority: targetPt.risk === 'HIGH' ? 'High' : 'Moderate',
                dueDate,
                assignedTo: formatClinicianSignature(currentUser),
                notes: `Scheduled from ANM Directory (${targetPt.oralScreening})`,
              });
              if (!task || task.status !== 'pending') {
                showNotification('No pending follow-up was saved. Check existing tasks before booking.');
                return;
              }
              const booking = await bookConsultationSlot({
                patientId: targetPt.id,
                followupId: task.id,
                patientName: targetPt.name,
                clinicianName: targetPt.assignedPhc?.medicalOfficer || 'Dr. Sandeep Kumar',
                facility: targetPt.assignedPhc?.name || 'G. Madugula PHC',
                slotDate: dueDate,
                slotTime: '10:30 AM',
                consultType: 'home_followup',
                reason: targetPt.chronic,
              });
              setSelectedPatientModal(null);
              showNotification(booking?.success
                ? `Home visit scheduled for ${targetPt.name} on ${dueDate}.`
                : `Home visit saved for ${dueDate}. Time slot unconfirmed. Check the appointment schedule.`);
              syncPatientsFromServer().then(loadPatients).catch(() => null);
            }}
            onStartTeleconsult={onStartTeleconsult ? () => {
              const ptToCall = selectedPatientModal;
              setSelectedPatientModal(null);
              onStartTeleconsult({
                id: ptToCall.id,
                name: ptToCall.name,
                age: ptToCall.age,
                gender: ptToCall.gender,
                ageSex: ptToCall.age + ' / ' + (ptToCall.gender ? ptToCall.gender.charAt(0) : 'M'),
                abhaId: ptToCall.abhaId,
                complaint: ptToCall.chronic,
                vitals: ptToCall.vitals,
                assignedPhc: ptToCall.assignedPhc,
                assignedAnm: ptToCall.assignedAnm,
                referral: ptToCall.referral,
                raw: ptToCall.raw || ptToCall
              });
            } : undefined}
          />
        </div>
      )}
    </div>
  );
}
