import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import test from 'node:test';
import { initializeAppointmentFollowups, linkAppointment, listFollowupsWithBookings } from './appointmentFollowups.js';

test('booking links require a pending task and a booked slot for the same patient', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE patients(id TEXT PRIMARY KEY);
    CREATE TABLE followups(id TEXT PRIMARY KEY, patient_id TEXT, status TEXT, created_at TEXT);
    CREATE TABLE clinician_schedules(id TEXT PRIMARY KEY, patient_id TEXT, status TEXT);
    INSERT INTO patients VALUES ('p'), ('q');
    INSERT INTO followups VALUES ('task','p','pending','1'), ('done','p','completed','0'), ('other','q','pending','2');
    INSERT INTO clinician_schedules VALUES ('s','p','booked'), ('s2','p','booked'), ('s3','p','available'), ('s4','q','booked');
  `);
  initializeAppointmentFollowups(db);
  const appointment = { id: 'a', slotId: 's', followupId: 'task', createdAt: '2026-12-24' };
  for (const invalid of [{followupId:'done'}, {followupId:'other'}, {slotId:'s3'}, {slotId:'s4'}]) {
    assert.equal(linkAppointment(db, 'p', { ...appointment, ...invalid }), false);
  }
  db.exec('BEGIN IMMEDIATE');
  assert.equal(linkAppointment(db, 'p', appointment), true);
  db.exec('ROLLBACK');
  assert.equal(listFollowupsWithBookings(db,'p')[0].slot_id, null);
  assert.equal(linkAppointment(db, 'p', appointment), true);
  assert.equal(linkAppointment(db, 'p', { ...appointment, id: 'a2', slotId: 's2' }), false);
  initializeAppointmentFollowups(db);
  const rows = listFollowupsWithBookings(db, 'p');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].appointment_id, 'a');
  assert.equal(rows[0].slot_id, 's');
  assert.equal(rows[0].status, 'pending');
  assert.equal(listFollowupsWithBookings(db,'q')[0].slot_id, null);
  db.exec("UPDATE clinician_schedules SET patient_id='q' WHERE id='s'");
  assert.equal(listFollowupsWithBookings(db,'p')[0].slot_id, null);
});
