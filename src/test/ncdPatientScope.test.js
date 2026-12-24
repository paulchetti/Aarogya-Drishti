import { expect, it, vi } from 'vitest';
import router from '../../server/routes/workflowRoutes';
import { db } from '../../server/db';

vi.mock('../../server/db', () => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE followups(id TEXT); CREATE TABLE anm_ncd_screenings (
    id TEXT, patient_id TEXT, citizen_name TEXT, age INTEGER, gender TEXT, village TEXT,
    mandal TEXT, phone TEXT, abha_id TEXT, bp_systolic INTEGER, bp_diastolic INTEGER,
    blood_sugar INTEGER, oral_lesion_flag INTEGER, risk_level TEXT, notes TEXT,
    screened_by TEXT, created_at TEXT);
    INSERT INTO anm_ncd_screenings (id, patient_id, citizen_name) VALUES
      ('legacy', '', 'Sam'), ('other', 'p2', 'Sam')`);
  const patient = { id: 'p1', name: 'Sam', facility: 'PHC A', mandal: 'M', age: 52, village: 'V' };
  const patients = [patient, { ...patient, id: 'p2', facility: 'PHC B' }];
  return { db, getAllPatientObjects: () => patients, getPatientObjectById: (id) => patients.find((p) => p.id === id) };
});

function request(method, body, query = {}) {
  const route = router.stack.find(({ route }) => route?.path === '/workflow/anm/ncd-screenings' && route.methods[method]).route;
  const auth = { designation: 'anm', user: { id: 'anm-a', facility: 'PHC A', mandal: 'M' } };
  const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
  route.stack.at(-1).handle({ auth, body, query }, res);
  return res;
}

it('requires an authorized ID, preserves unidentified rows and derives identity from the registry', () => {
  const readings = { citizenName: 'Forged', age: 30, bpSystolic: 122, bpDiastolic: 78, bloodSugar: 121, oralLesionFlag: false };
  expect(request('get', {}, {directory: '1'}).data.patients.map((p) => p.id)).toEqual(['p1']);
  expect(request('get').data.screenings).toEqual([]);
  expect(request('post', readings).code).toBe(400);
  expect(request('post', { ...readings, patientId: 'p2' }).code).toBe(403);
  expect(request('post', { ...readings, patientId: 'p1', bloodSugar: undefined }).code).toBe(400);
  const created = request('post', { ...readings, patientId: 'p1' });
  expect(created.code).toBe(201);
  expect(created.data.screening).toMatchObject({ patientId: 'p1', citizenName: 'Sam', age: 52 });
  expect(request('get').data.screenings).toEqual([created.data.screening]);
  expect(db.prepare('SELECT COUNT(*) AS n FROM anm_ncd_screenings').get().n).toBe(3);
  db.close();
});
