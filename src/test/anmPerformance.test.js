import { expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { anmPerformance } from '../../server/anmPerformance.js';
import { initializeAnmAttribution, workPhone } from '../../server/anmAttribution.js';
import { requireRole } from '../../server/authMiddleware.js';

vi.mock('../../server/db.js', () => ({ db: {}, getAllPatientObjects: vi.fn() }));
vi.mock('../../server/authMiddleware.js', () => ({ requireRole: vi.fn(() => () => {}) }));

const worker = { id: 'a', name: 'Worker A', designation: 'anm', reg_id: 'private-reg', mandal: 'Paderu',
  facility: 'Clinic', status: 'Active' };
const staff = [worker, { ...worker, id: 'b', name: 'Worker B', reg_id: 'private-reg2' }];
const task = { assigned_to: 'Worker A', mandal: 'Paderu', created_at: '2026-01-30T10:00:00Z',
  due_date: '2026-02-01', updated_at: '2026-02-02', patient_id: 'private-id', notes: 'private-name' };
const run = (followups, screenings = [], employees = staff) =>
  anmPerformance({ employees, followups, screenings }, new Date('2026-02-02T18:40:00Z'));

it('limits performance reporting to district leadership', () => {
  expect(requireRole).toHaveBeenCalledWith('collector', 'district_admin');
});

it('formats Indian mobile contacts and rejects invalid, foreign and placeholder numbers', () => {
  for (const raw of ['+91 79876 54321', '91-7987654321', '07987654321', '7987654321']) {
    expect(workPhone(raw)).toBe('+917987654321');
  }
  for (const raw of [null, '', '+1 7987654321', '5999999999', '9999999999', '7987654321 ext 7', '798765432']) {
    expect(workPhone(raw)).toBeNull();
  }
});

it('includes only active employee contacts and never resolves a work number from patient records', () => {
  const result = run([], [{ screened_employee_id: 'a', phone: '8912345678' }], [
    { ...worker, phone: '7987654321' },
    { ...staff[1], status: 'Inactive', phone: '8912345678' },
    { ...worker, id: 'c', designation: 'phc_officer', phone: '7991234567' },
    { ...worker, id: 'd', designation: 'specialist', phone: 'invalid' },
    { ...worker, id: 'e', designation: 'specialist', status: 'Inactive', phone: '8912345678' },
    { ...worker, id: 'f', designation: 'system_admin', phone: '8912345678' },
  ]);
  expect(result.workers.map(row => row.phone)).toEqual(['+917987654321', null]);
  expect(result.doctors).toHaveLength(2);
  expect(result.doctors[0]).toMatchObject({ id: 'c', role: 'phc_officer', phone: '+917991234567' });
  expect(result.doctors[1]).toMatchObject({ id: 'd', role: 'specialist', phone: null });
  expect(JSON.stringify(result)).not.toContain('8912345678');
});

it('migrates legacy rows without inventing actor IDs', () => {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE followups(id); CREATE TABLE anm_ncd_screenings(id); CREATE TABLE lab_orders(id); INSERT INTO followups VALUES('old')");
  initializeAnmAttribution(db);
  initializeAnmAttribution(db);
  expect(db.prepare('SELECT * FROM followups').get()).toMatchObject({ assigned_employee_id: null, completed_employee_id: null });
  expect(db.prepare('PRAGMA table_info(lab_orders)').all().map(row => row.name)).toContain('ordering_employee_id');
  db.close();
});

it('separates assignment, completion and verified performer across local calendar months', () => {
  const result = run([
    { ...task, status: 'completed', completed_employee_id: 'b' },
    { ...task, status: 'pending', due_date: '2026-02-02' },
    { ...task, status: 'pending', due_date: '2026-02-03' },
  ], [{ screened_employee_id: 'a', screened_by: 'private-old-name', created_at: '2026-01-31T19:00:00Z' }]);
  const [a, b] = result.workers;
  expect(a).toMatchObject({ assigned: 3, completed: 1, outreach: 0, pending: 2, overdue: 1, screenings: 1 });
  expect(a.history.at(-2)).toMatchObject({ month: '2026-01', assigned: 3, completed: 0 });
  expect(a.history.at(-1)).toMatchObject({ month: '2026-02', assigned: 0, completed: 1, screenings: 1 });
  expect(b).toMatchObject({ assigned: 0, completed: 0, outreach: 1 });
  expect(b.activities[0]).toMatchObject({ type: 'outreach', date: '2026-02-02', attribution: 'verified' });
  expect(JSON.stringify(result)).not.toContain('private');
});

it('excludes ambiguous, cross-mandal and unmatched names and does not override an explicit ID', () => {
  const employees = [...staff, { ...worker, id: 'c', designation: 'specialist', reg_id: 'other' }];
  const result = run([{ ...task, status: 'pending' }, { ...task, assigned_to: 'Worker B (private-reg2 • Clinic)', status: 'pending' }],
    [{ screened_by: 'Worker B', mandal: 'Koyyuru' }, { screened_by: 'Worker A', mandal: 'Paderu' },
      { screened_by: 'Worker B', screened_employee_id: 'c', mandal: 'Paderu' }], employees);
  expect(result.unattributed).toEqual({ screenings: 3, followups: 1 });
  expect(result.workers).toHaveLength(2);
  expect(result.workers[1].activities[0].attribution).toBe('signature');
});
