import { expect, it, vi } from 'vitest';
import { buildPath, readCarePaths } from '../../server/careWorkflow';
import { initializeEncounters } from '../../server/encounters';
import { initializeAppointmentFollowups } from '../../server/appointmentFollowups';
import { initPrescriptionEvents } from '../../server/prescriptionEvents';

vi.mock('../../server/db', () => ({ db: {} }));

const people = [
  { id: 'a', name: 'Patient Alpha', mandal: 'east', facility: 'clinic', status: 'referred_to_specialist', referral: { referralId: 'ref' } },
  { id: 'b', name: 'Patient Beta', mandal: 'west', facility: 'clinic' },
];
const when = '2026-03-06T12:00:00Z';
const today = '2026-03-10';

it('keeps open tasks separate from acknowledgments, booked appointments and reviewed reports', () => {
  const data = {
    visits: [{ sequence: 1, author: 'Doctor', recorded_at: when }],
    handoffs: [{ referral_id: 'ref', created_at: when, acknowledged_at: when }],
    tasks: [{ id: 'task', category: 'Clinical review', due_date: '2026-03-09', status: 'pending', created_at: when }],
    bookings: [{ followup_id: 'task', booked_at: when, slot_date: '2026-03-11', slot_time: '14:00' }],
    labs: [{ id: 'l', status: 'Report Ready', updated_at: when }],
    reviews: [{ record_id: 'l', recorded_at: when }],
  };
  const result = buildPath(people[0], data, 'phc_officer', today);
  expect(result.actions).toHaveLength(1);
  expect(result.stage).toBe('Clinical review');
  expect(result.overdue).toBe(true);
  expect(result.history.map(e => e.action)).toContain('Handoff acknowledged');
  expect(result.nextAction).toContain('2026-03-11');
  data.tasks[0].status = 'completed';
  data.reviews = [];
  expect(buildPath(people[0], data, 'phc_officer', today).stage).toBe('Report review');
});

it('limits district, assigned facility, diagnostic, specialist and citizen views', () => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE patients(id TEXT PRIMARY KEY);
    CREATE TABLE lab_orders(id TEXT, patient_id TEXT, created_at TEXT, updated_at TEXT, status TEXT,
      sample_required INTEGER, sample_collected INTEGER, sample_collected_at TEXT, report_doc_id TEXT, destination_lab TEXT);
    CREATE TABLE anm_ncd_screenings(patient_id TEXT, created_at TEXT);
    CREATE TABLE prescriptions(id TEXT PRIMARY KEY, patient_id TEXT, created_at TEXT,status TEXT);
    CREATE TABLE clinician_schedules(id TEXT PRIMARY KEY, patient_id TEXT, status TEXT, updated_at TEXT, slot_date TEXT, slot_time TEXT);
    CREATE TABLE followups(id TEXT PRIMARY KEY, patient_id TEXT, category TEXT, status TEXT, created_at TEXT, updated_at TEXT, due_date TEXT,assigned_to TEXT);
    INSERT INTO followups VALUES ('1','a','Clinical review','pending','','','2026-01-01','Private doctor');
    INSERT INTO lab_orders (id,patient_id,destination_lab,status,sample_required) VALUES ('a1','a','lab','Ordered',1), ('a2','a','other','Ordered',1), ('b1','b','other','Ordered',1);
  `);
  initializeEncounters(db);
  initializeAppointmentFollowups(db);
  initPrescriptionEvents(db);
  const load = (designation, user = {}) => readCarePaths(db, { designation, user, userType: designation === 'citizen' ? 'citizen' : 'employee' }, people, today);
  for (const role of ['district_admin', 'collector', 'system_admin']) {
    expect(load(role)).toEqual({ success: false, records: [], summary: {} });
  }
  for (const role of ['anm','phc_officer']) expect(load(role,{mandal:'east',facility:'clinic'}).records.map(r=>r.patientId)).toEqual(['a']);
  expect(load('specialist').records.map(r=>r.patientId)).toEqual(['a']);
  const lab = load('diagnostic_center', {facility:'LAB'});
  expect(lab.records.map(r=>r.patientId)).toEqual(['a']);
  expect(lab.records[0].history.map(e=>e.action)).toEqual(['Test ordered a1']);
  expect(lab.records[0].actions).toHaveLength(1);
  const citizen = load('citizen', { matchedPatientRecords:[{id:'a'}] });
  expect(citizen.records.map(r=>r.patientId)).toEqual(['a']);
  expect(JSON.stringify(citizen)).not.toContain('Private doctor');
  expect(load('citizen').records).toEqual([]);
  db.close();
});
