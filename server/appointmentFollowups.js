export function initializeAppointmentFollowups(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS appointment_followups (
    followup_id TEXT PRIMARY KEY REFERENCES followups(id),
    slot_id TEXT NOT NULL UNIQUE REFERENCES clinician_schedules(id),
    patient_id TEXT NOT NULL REFERENCES patients(id),
    appointment_id TEXT NOT NULL UNIQUE,
    booked_at TEXT NOT NULL
  )`);
}

// Called inside the booking transaction. A failed link must roll back the slot too.
export function linkAppointment(db, patientId, appointment) {
  const { id, slotId, followupId, createdAt } = appointment;
  const result = db.prepare(`
    INSERT INTO appointment_followups (followup_id, slot_id, patient_id, appointment_id, booked_at)
    SELECT f.id, s.id, f.patient_id, ?, ?
    FROM followups f JOIN clinician_schedules s ON s.patient_id = f.patient_id
    WHERE f.id = ? AND f.patient_id = ? AND f.status = 'pending'
      AND s.id = ? AND s.status = 'booked'
    ON CONFLICT DO NOTHING
  `).run(id, createdAt, followupId, patientId, slotId);
  return result.changes === 1;
}

export function listFollowupsWithBookings(db, patientId = null) {
  return db.prepare(`
    SELECT f.*, s.id AS slot_id, CASE WHEN s.id IS NOT NULL THEN a.appointment_id END AS appointment_id
    FROM followups f
    LEFT JOIN appointment_followups a ON a.followup_id = f.id AND a.patient_id = f.patient_id
    LEFT JOIN clinician_schedules s ON s.id = a.slot_id AND s.patient_id = f.patient_id AND s.status = 'booked'
    WHERE (? IS NULL OR f.patient_id = ?)
    ORDER BY f.created_at DESC, f.id DESC
  `).all(patientId, patientId);
}
