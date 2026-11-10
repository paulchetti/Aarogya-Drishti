import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  CheckCircle,
  Plus,
  Users,
  Baby,
  Heart,
  Video,
  AlertTriangle,
  ChevronRight,
  X
} from 'lucide-react';
import {
  fetchSchedules,
  createClinicianSlot,
  fetchFollowups,
  updateFollowupStatus,
  sendProviderFeedback
} from '../../services/workflowService';
import { ITDA_PADERU_MANDALS, syncPatientsFromServer, getAllPatients } from '../../services/referralRoutingService';

export default function ANMVisitScheduleView({ onStartTeleconsult }) {
  const [toastMessage, setToastMessage] = useState('');
  const [selectedDay, setSelectedDay] = useState('ALL');
  const [showAddVisitModal, setShowAddVisitModal] = useState(false);
  const [checklistItem, setChecklistItem] = useState(null);
  const [schedule, setSchedule] = useState([]);
  const [pendingFollowups, setPendingFollowups] = useState([]);
  const [newVisit, setNewVisit] = useState({
    slotDate: 'Tomorrow',
    slotTime: '09:30 AM - 12:30 PM',
    facility: 'G. Madugula PHC',
    specialty: 'Door-to-Door NCD & Oral Screening Outreach',
  });

  const showNotification = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  const loadScheduleData = async () => {
    try {
      const [schedRes, folRes] = await Promise.all([
        fetchSchedules(),
        fetchFollowups(),
        syncPatientsFromServer().catch(() => null),
      ]);
      const followups = Array.isArray(folRes) ? folRes : [];
      setPendingFollowups(followups.filter((f) => f.status !== 'completed'));

      const pts = getAllPatients();
      const slots = (schedRes?.slots || []).map((s) => {
        const matchingFollowups = followups
          .filter((f) => f.status !== 'completed' && (!s.facility || f.mandal?.toLowerCase().includes(s.facility.split(' ')[0].toLowerCase()) || true))
          .slice(0, 4);
        const mappedVisits = matchingFollowups.length
          ? matchingFollowups.map((f) => `${f.patientName} — ${f.category} (${f.village})`)
          : pts.slice(0, 3).map((p) => `${p.name} — ${p.village || p.mandal} Screening Review`);

        return {
          id: s.id,
          time: s.slotTime || '10:00 AM',
          day: s.slotDate === 'Today' || s.slotDate === 'Tomorrow' ? s.slotDate : 'Scheduled',
          date: s.slotDate || 'Upcoming',
          hamlet: s.facility || 'Sub-Centre Paderu',
          ashaPartner: s.clinicianName || 'Sub-Centre Team',
          type: s.specialty || 'Outreach & Teleconsult Session',
          targetHouseholds: Math.max(matchingFollowups.length, 1),
          plannedVisits: s.patientName ? [`Booked Citizen: ${s.patientName}`, ...mappedVisits] : mappedVisits,
          status: s.status === 'booked' ? 'Booked' : 'Available',
          bookedPatientName: s.patientName || '',
          rawFollowups: matchingFollowups,
        };
      });
      setSchedule(slots);
    } catch (e) {
      console.error('Failed to load ANM schedule:', e);
    }
  };

  useEffect(() => {
    loadScheduleData();
  }, []);

  const handleAddVisit = async (e) => {
    e.preventDefault();
    const created = await createClinicianSlot(newVisit);
    if (created) {
      setShowAddVisitModal(false);
      showNotification(`Field outreach slot added to SQLite schedule (${created.slotDate} • ${created.slotTime}).`);
      await loadScheduleData();
    } else {
      showNotification('Could not save outreach visit slot.');
    }
  };

  const handleCompleteChecklistFollowup = async (fol) => {
    const res = await updateFollowupStatus(fol.id, {
      status: 'completed',
      outcome: `Completed during ${checklistItem?.type || 'field schedule'} outreach`,
    });
    if (res) {
      showNotification(`Marked field follow-up complete for ${fol.patientName}.`);
      await loadScheduleData();
    }
  };

  const handleCoordinateLink = async (item) => {
    await sendProviderFeedback({
      patientName: item.bookedPatientName || item.hamlet,
      recipientRole: 'phc_officer',
      message: `ANM Field Schedule Sync: Ready for session "${item.type}" at ${item.hamlet} (${item.time})`,
      urgency: 'normal',
    });
    if (onStartTeleconsult) {
      onStartTeleconsult({
        name: item.bookedPatientName || `${item.hamlet} Session`,
        complaint: item.type,
        vitals: {},
      });
    } else {
      showNotification(`Session check-in notification sent to ${item.ashaPartner}.`);
    }
  };

  const filteredSchedule = schedule.filter((s) => selectedDay === 'ALL' || s.day === selectedDay);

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

      {/* HEADER & FILTER */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px', marginBottom: '22px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
            Frontline Visit &amp; Screening Schedule Itinerary
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            SQLite-synced village itineraries, VHND sessions &amp; teleconsult outreach slots
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {['ALL', 'Today', 'Tomorrow', 'Scheduled'].map((day) => (
            <button
              key={day}
              onClick={() => setSelectedDay(day)}
              style={{
                padding: '8px 16px',
                borderRadius: '20px',
                fontSize: '0.8rem',
                fontWeight: 700,
                border: selectedDay === day ? 'none' : '1px solid #cbd5e1',
                background: selectedDay === day ? '#0052cc' : '#ffffff',
                color: selectedDay === day ? '#ffffff' : '#64748b',
                cursor: 'pointer'
              }}
            >
              {day}
            </button>
          ))}
          <button
            onClick={() => setShowAddVisitModal(true)}
            style={{
              padding: '8px 16px',
              borderRadius: '20px',
              fontSize: '0.8rem',
              fontWeight: 800,
              border: 'none',
              background: '#16a34a',
              color: '#ffffff',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Plus size={14} />
            <span>Add Field Visit</span>
          </button>
        </div>
      </div>

      {/* SCHEDULE CARDS */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {filteredSchedule.length === 0 ? (
          <div style={{ background: '#ffffff', borderRadius: '16px', padding: '28px', textAlign: 'center', border: '1px solid #e2e8f0', color: '#64748b', fontWeight: 600 }}>
            No visit slots scheduled for "{selectedDay}". Switch to ALL or add a new outreach session.
          </div>
        ) : (
          filteredSchedule.map((item) => (
            <div
              key={item.id}
              style={{
                background: '#ffffff',
                borderRadius: '18px',
                border: item.status === 'Booked' ? '2px solid #93c5fd' : '1.5px solid #e2e8f0',
                padding: '20px 24px',
                boxShadow: item.status === 'Booked' ? '0 6px 20px rgba(0, 82, 204, 0.08)' : '0 2px 8px rgba(0,0,0,0.02)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: '16px'
              }}
            >
              <div style={{ flex: 1, minWidth: '280px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      background: item.status === 'Booked' ? '#eff6ff' : '#f8fafc',
                      color: item.status === 'Booked' ? '#0052cc' : '#475569',
                      padding: '4px 10px',
                      borderRadius: '12px',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <Clock size={13} />
                    <span>{item.time}</span>
                  </span>

                  <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>
                    {item.day} ({item.date})
                  </span>

                  <span
                    style={{
                      background: item.status === 'Booked' ? '#fef3c7' : '#f0fdf4',
                      color: item.status === 'Booked' ? '#b45309' : '#16a34a',
                      padding: '3px 8px',
                      borderRadius: '10px',
                      fontSize: '0.7rem',
                      fontWeight: 700
                    }}
                  >
                    ● {item.status}
                  </span>
                </div>

                <h4 style={{ margin: '8px 0 2px', fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>
                  {item.type}
                </h4>

                <div style={{ fontSize: '0.82rem', color: '#0284c7', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                  <MapPin size={14} />
                  <span>Facility / Catchment: {item.hamlet} • Coordinator: {item.ashaPartner}</span>
                </div>

                <div style={{ marginTop: '10px', background: '#f8fafc', padding: '10px 14px', borderRadius: '10px', border: '1px solid #f1f5f9' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase' }}>
                    Planned Outreach &amp; Follow-up Targets ({item.plannedVisits.length} Items):
                  </div>
                  <ul style={{ margin: '4px 0 0', paddingLeft: '18px', fontSize: '0.8rem', color: '#475569' }}>
                    {item.plannedVisits.map((v, idx) => (
                      <li key={idx}>{v}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '175px', alignItems: 'flex-end' }}>
                <button
                  onClick={() => setChecklistItem(item)}
                  style={{
                    background: 'linear-gradient(100deg, #ff7a00, #f97316)',
                    color: '#ffffff',
                    border: 'none',
                    padding: '9px 18px',
                    borderRadius: '20px',
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    width: '100%',
                    textAlign: 'center'
                  }}
                >
                  Open Checklist
                </button>

                <button
                  onClick={() => handleCoordinateLink(item)}
                  style={{
                    background: '#f1f5f9',
                    color: '#334155',
                    border: 'none',
                    padding: '8px 18px',
                    borderRadius: '20px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    width: '100%',
                    textAlign: 'center'
                  }}
                >
                  Start Session Video
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* ADD FIELD VISIT MODAL */}
      {showAddVisitModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <form onSubmit={handleAddVisit} style={{ background: '#ffffff', borderRadius: '18px', padding: '24px', width: '100%', maxWidth: '460px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h4 style={{ margin: 0, fontWeight: 800, color: '#0f172a' }}>Schedule Field Outreach Visit</h4>
              <button type="button" onClick={() => setShowAddVisitModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ display: 'grid', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px' }}>Date / Day</label>
                <input type="text" value={newVisit.slotDate} onChange={(e) => setNewVisit((p) => ({ ...p, slotDate: e.target.value }))} style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} required />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px' }}>Time Window</label>
                <input type="text" value={newVisit.slotTime} onChange={(e) => setNewVisit((p) => ({ ...p, slotTime: e.target.value }))} style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} required />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px' }}>Catchment / PHC Facility</label>
                <select value={newVisit.facility} onChange={(e) => setNewVisit((p) => ({ ...p, facility: e.target.value }))} style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}>
                  {ITDA_PADERU_MANDALS.map((m) => {
                    const phcLabel = m.phc?.name || (typeof m.phc === 'string' ? m.phc : `${m.mandal} PHC`);
                    return (
                      <option key={m.mandal} value={phcLabel}>{m.mandal} — {phcLabel}</option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: '4px' }}>Outreach Activity</label>
                <input type="text" value={newVisit.specialty} onChange={(e) => setNewVisit((p) => ({ ...p, specialty: e.target.value }))} style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }} required />
              </div>
            </div>
            <div style={{ marginTop: '18px', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button type="button" onClick={() => setShowAddVisitModal(false)} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer', fontWeight: 700 }}>Cancel</button>
              <button type="submit" style={{ padding: '8px 18px', borderRadius: '8px', border: 'none', background: '#16a34a', color: '#ffffff', cursor: 'pointer', fontWeight: 800 }}>Save Visit Slot</button>
            </div>
          </form>
        </div>
      )}

      {/* CHECKLIST MODAL */}
      {checklistItem && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: '#ffffff', borderRadius: '18px', padding: '24px', width: '100%', maxWidth: '520px', maxHeight: '85vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div>
                <h4 style={{ margin: 0, fontWeight: 800, color: '#0f172a' }}>{checklistItem.type}</h4>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{checklistItem.hamlet} • {checklistItem.time}</div>
              </div>
              <button type="button" onClick={() => setChecklistItem(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '10px' }}>
              Pending Household / Patient Follow-ups ({pendingFollowups.length})
            </div>
            {pendingFollowups.length === 0 ? (
              <p style={{ fontSize: '0.84rem', color: '#16a34a', fontWeight: 700 }}>All pending follow-ups are completed!</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {pendingFollowups.map((fol) => (
                  <div key={fol.id} style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>{fol.patientName}</div>
                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{fol.category} • {fol.village} ({fol.dueDate})</div>
                    </div>
                    <button
                      onClick={() => handleCompleteChecklistFollowup(fol)}
                      style={{ background: '#16a34a', color: '#ffffff', border: 'none', padding: '6px 12px', borderRadius: '14px', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      ✓ Mark Done
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

