import React, { useState, useEffect } from 'react';
import {
  CalendarCheck,
  Video,
  MapPin,
  Clock,
  User,
  Star,
  Plus,
  CheckCircle,
  PhoneCall,
  Search,
  Filter
} from 'lucide-react';
import { fetchSchedules, bookConsultationSlot } from '../../services/workflowService';
import { fetchCallDirectory } from '../../services/videoCallService';

export default function ScheduledConsultationsView({ onStartTeleconsult, patient = null, currentUser = null }) {
  const [filter, setFilter] = useState('upcoming');
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState('');
  const [bookingError,setBookingError] = useState('');
  const [clinicInfo, setClinicInfo] = useState(null);
  const [consultations, setConsultations] = useState([]);
  const [availableDoctors, setAvailableDoctors] = useState([]);

  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [consultMode, setConsultMode] = useState('Video Teleconsult');
  const [consultDate, setConsultDate] = useState(new Date().toISOString().slice(0, 10));
  const [consultSlot, setConsultSlot] = useState('10:30');
  const [consultReason, setConsultReason] = useState('');

  const loadConsultData = async () => {
    try {
      const [schedRes, dirRes] = await Promise.all([
        fetchSchedules().catch(() => ({ slots: [] })),
        fetchCallDirectory('',patient?.id).catch(() => []),
      ]);

      const rawContacts = Array.isArray(dirRes) ? dirRes : (dirRes?.contacts || dirRes?.users || []);
      const clinicians = rawContacts
        .filter((u) => ['phc_officer', 'specialist'].includes(u.designation || u.role))
        .map((u) => ({
          id: u.id,
          name: u.name,
          title: u.roleLabel || u.role,
          specialty: u.roleLabel || u.role,
          facility: u.facility || '',
        }));
      setAvailableDoctors(clinicians);
      if (clinicians.length && !selectedDoctorId) {
        setSelectedDoctorId(clinicians[0].id);
      }

      const rawSlots = schedRes?.slots || [];
      const mapped = rawSlots.filter(s=>s.patientId && s.patientId===patient?.id).map((s) => ({
        id: s.id,
        doctor: s.clinicianName,
        title: s.specialty,
        specialty: s.facility,
        date: s.slotDate,
        time: s.slotTime,
        mode: s.consultType==='home_followup' ? 'Home visit' :
          s.consultType==='in_clinic' ? 'In-Clinic Physical' :
          s.consultType==='teleconsult' ? 'Video Teleconsult' : 'Appointment',
        status: s.status === 'booked' ? 'Confirmed' : s.status === 'completed' ? 'Completed' : 'Available',
        reason: s.patientName ? `Booked for ${s.patientName}` : `${s.specialty} • Open OPD Slot`,
        patientName: s.patientName || patient?.name || currentUser?.name || 'Citizen Patient',
        isLiveNow: false,
      }));
      setConsultations(mapped);
    } catch (e) {
      console.error('Failed to load consultation schedules:', e);
    }
  };

  useEffect(() => {
    loadConsultData();
  }, [patient?.id]);

  const handleBookConsultation = async (e) => {
    e.preventDefault();
    const doc = availableDoctors.find((d) => d.id === selectedDoctorId);
    if (!doc || !patient?.id) return setBookingError('Select a linked patient and clinician.');
    setBookingError('');
    const bookedRes = await bookConsultationSlot({
      patientId: patient?.id || '',
      patientName: patient?.name || currentUser?.name || 'Citizen Patient',
      clinicianId: doc.id,
      clinicianName: doc.name,
      facility: doc.facility,
      slotDate: consultDate,
      slotTime: consultSlot,
      consultType: consultMode.includes('Video') ? 'teleconsult' : 'in_clinic',
      reason: consultReason || 'General oral & primary clinical evaluation',
    });

    if (bookedRes?.success) {
      setShowBookingModal(false);
      setConsultReason('');
      setBookingSuccess(
        `Confirmed ${consultMode} (${bookedRes.tokenNumber}) with ${doc?.name || 'Attending Doctor'} on ${consultDate} at ${consultSlot}.`
      );
      setTimeout(() => setBookingSuccess(''), 5000);
      await loadConsultData();
    } else setBookingError(bookedRes?.message || 'The appointment was not saved.');
  };

  const filteredConsultations = consultations.filter((c) => {
    if (filter === 'upcoming') return c.status === 'Confirmed';
    if (filter === 'completed') return c.status === 'Completed';
    return true;
  });

  return (
    <div className="dashboard-content-area feature-view-container">
      {/* Header */}
      <div className="feature-header">
        <div className="feature-header-left">
          <h1>Scheduled Consultations</h1>
          <p>Book and attend virtual teleconsultations or in-person clinic visits with verified specialists.</p>
        </div>

        <button
          className="btn-primary"
          onClick={() => setShowBookingModal(true)}
        >
          <Plus size={18} />
          <span>+ Book New Consultation</span>
        </button>
      </div>

      {bookingSuccess && (
        <div
          style={{
            background: '#ecfdf5',
            color: '#065f46',
            border: '1px solid #a7f3d0',
            padding: '12px 20px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '0.9rem',
            fontWeight: 600
          }}
        >
          <CheckCircle size={18} color="#10b981" />
          <span>{bookingSuccess}</span>
        </div>
      )}

      {/* Filter Tabs */}
      <div style={{ display: 'flex', gap: '8px' }}>
        {[
          { id: 'upcoming', label: 'Upcoming Consultations' },
          { id: 'completed', label: 'Past / Completed' },
          { id: 'all', label: 'All History' }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`tab-pill ${filter === tab.id ? 'active' : ''}`}
            style={{ padding: '8px 20px' }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Consultations Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))', gap: '20px' }}>
        {filteredConsultations.map((c) => {
          const isVideo = c.mode.includes('Video') || c.mode.includes('Teleconsult');
          return (
            <div
              key={c.id}
              className="form-card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '24px',
                borderLeft: c.isLiveNow ? '4px solid #10b981' : '1px solid #eef2f6'
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px' }}>
                  <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                    <div
                      style={{
                        width: '48px',
                        height: '48px',
                        borderRadius: '50%',
                        background: '#e0f2fe',
                        color: '#0369a1',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: '1.1rem',
                        flexShrink: 0,
                      }}
                    >
                      {(c.doctor || 'D').charAt(0)}
                    </div>
                    <div>
                      <h3 style={{ margin: '0 0 2px', fontSize: '1.05rem', fontWeight: 700 }}>{c.doctor}</h3>
                      <div style={{ fontSize: '0.78rem', color: '#0d9488', fontWeight: 600 }}>{c.specialty}</div>
                    </div>
                  </div>

                  <span
                    style={{
                      background: c.isLiveNow ? '#d1fae5' : c.status === 'Completed' ? '#f1f5f9' : '#e0f2fe',
                      color: c.isLiveNow ? '#065f46' : c.status === 'Completed' ? '#475569' : '#0369a1',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '3px 10px',
                      borderRadius: '12px'
                    }}
                  >
                    {c.isLiveNow ? '● READY TO JOIN' : c.status}
                  </span>
                </div>

                <div
                  style={{
                    background: '#f8fafc',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    fontSize: '0.84rem',
                    marginBottom: '16px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#334155' }}>
                    <Clock size={15} color="#0d9488" />
                    <strong>{c.date}</strong> at <strong>{c.time}</strong>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#64748b' }}>
                    {isVideo ? <Video size={15} color="#0d9488" /> : <MapPin size={15} color="#0d9488" />}
                    <span>{c.mode}</span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '4px' }}>
                    <strong>Reason:</strong> {c.reason}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                {isVideo && c.status === 'Confirmed' && (
                  <button
                    className="btn-primary"
                    style={{
                      background: c.isLiveNow ? 'linear-gradient(135deg, #10b981, #059669)' : undefined,
                      width: '100%',
                      justifyContent: 'center'
                    }}
                    onClick={() =>
                      onStartTeleconsult({
                        id: patient?.id,
                        name: c.patientName,
                        doctor: c.doctor,
                        specialty: c.specialty,
                      })
                    }
                  >
                    <Video size={16} />
                    <span>Open consultation lobby</span>
                  </button>
                )}

                {!isVideo && (
                  <button
                    className="btn-secondary"
                    style={{ width: '100%', justifyContent: 'center' }}
                    onClick={() => setClinicInfo(c)}
                  >
                    <MapPin size={15} />
                    <span>View Facility Directions</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {clinicInfo && (
        <div className="modal-backdrop" onClick={() => setClinicInfo(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '440px' }}>
            <h3 style={{ margin: '0 0 8px' }}>Facility &amp; Travel Details</h3>
            <p style={{ margin: '0 0 12px', fontSize: '0.88rem', color: '#475569' }}>
              <strong>{clinicInfo.specialty}</strong> • {clinicInfo.doctor}
            </p>
            <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '10px', fontSize: '0.84rem', marginBottom: '16px' }}>
              <div>Slot: <strong>{clinicInfo.date} at {clinicInfo.time}</strong></div>
              <div>ITDA Catchment Desk: Report 15 minutes before OPD slot with ABHA / ID.</div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn-primary" onClick={() => setClinicInfo(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Book New Consultation Modal */}
      {showBookingModal && (
        <div className="modal-backdrop" onClick={() => setShowBookingModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CalendarCheck size={22} color="#0d9488" />
                <h3 style={{ margin: 0, fontSize: '1.25rem' }}>Schedule Clinical Consultation</h3>
              </div>
              <button
                onClick={() => setShowBookingModal(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleBookConsultation}>
              {/* Doctor Selection */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '0.84rem', fontWeight: 600, display: 'block', marginBottom: '8px' }}>
                  Choose Clinician *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  {availableDoctors.map((doc) => {
                    const isSelected = selectedDoctorId === doc.id;
                    return (
                      <div
                        key={doc.id}
                        onClick={() => setSelectedDoctorId(doc.id)}
                        style={{
                          border: isSelected ? '2px solid #0d9488' : '1px solid #e2e8f0',
                          background: isSelected ? '#f0fdfa' : '#ffffff',
                          borderRadius: '12px',
                          padding: '12px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          cursor: 'pointer',
                          transition: 'all 0.2s'
                        }}
                      >
                        <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#0d9488', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>
                          {doc.name.charAt(0)}
                        </div>
                        <div>
                          <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#0f172a' }}>{doc.name}</div>
                          <div style={{ fontSize: '0.72rem', color: '#0d9488' }}>{doc.title}</div>
                          <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{doc.specialty}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Consultation Mode */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '0.84rem', fontWeight: 600, display: 'block', marginBottom: '8px' }}>
                  Consultation Mode *
                </label>
                <div style={{ display: 'flex', gap: '12px' }}>
                  {['Video Teleconsult', 'In-Clinic Physical'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setConsultMode(mode)}
                      className={`tab-pill ${consultMode === mode ? 'active' : ''}`}
                      style={{ flex: 1, padding: '10px', textAlign: 'center' }}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {/* Date & Time Slot */}
              <div className="form-grid-2" style={{ marginBottom: '16px' }}>
                <div className="form-group">
                  <label>Select Date *</label>
                  <input
                    type="date"
                    required
                    className="form-control"
                    value={consultDate}
                    onChange={(e) => setConsultDate(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Appointment time *</label>
                  <input type="time" required
                    className="form-control"
                    value={consultSlot}
                    onChange={(e) => setConsultSlot(e.target.value)}
                  />
                  {bookingError && <p role="alert">{bookingError}</p>}
                </div>
              </div>

              {/* Reason for Consultation */}
              <div className="form-group" style={{ marginBottom: '24px' }}>
                <label>Reason for Visit / Primary Symptoms</label>
                <textarea
                  className="form-control"
                  rows={3}
                  placeholder="Describe your current symptoms or reason for consulting the doctor..."
                  value={consultReason}
                  onChange={(e) => setConsultReason(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowBookingModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  <CheckCircle size={17} />
                  <span>Confirm Appointment</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

