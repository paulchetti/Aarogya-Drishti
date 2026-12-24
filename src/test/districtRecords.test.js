import { afterAll, expect, it, vi } from 'vitest';
import { districtRecords } from '../../server/districtRecords.js';
import { requireRole } from '../../server/authMiddleware.js';
vi.mock('../../server/db.js', () => ({ db: {}, getAllPatientObjects: vi.fn() }));
vi.mock('../../server/authMiddleware.js', () => ({ requireRole: vi.fn(() => () => {}) }));

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync(':memory:');
afterAll(() => db.close());
db.exec(`
  CREATE TABLE patients(id,created_at);
  INSERT INTO patients VALUES ('private-id','2026-01-01'),('private-2','2026-02-01');
  CREATE TABLE followups(patient_id,mandal,due_date,status);
  INSERT INTO followups VALUES ('private-id','private','2026-01-31','pending'), ('private-2','private','2026-02-01','pending'), ('private-2','','2026-01-10','completed');
  CREATE TABLE lab_orders(patient_id,created_at,status);
  INSERT INTO lab_orders VALUES ('private-id','2026-01-30','private-lab'), ('private-2','2026-02-01','Report Ready');
  CREATE TABLE prescriptions(id,patient_id,status);
  INSERT INTO prescriptions VALUES ('ref','private-id','Refill Requested'), ('ref2','private-2','Active');
  CREATE TABLE prescription_events(prescription_id,action,created_at);
  INSERT INTO prescription_events VALUES ('ref','request','2025-11-01'), ('ref','request','2026-01-31T18:59:00Z');
  CREATE TABLE anm_ncd_screenings(patient_id,mandal,created_at,risk_level);
  INSERT INTO anm_ncd_screenings VALUES ('','private','2026-01-02','private-risk');
  CREATE TABLE employees(id,name,designation,facility,mandal,phone,reg_id,status);
  INSERT INTO employees VALUES ('staff','Sam','anm','Outreach','Paderu','9876543210','REG1','Active'),
    ('old','Sam','anm','Outreach','Paderu','9876543211','REG2','Inactive'),
    ('duplicate1','Ambiguous','anm','Outreach','Paderu','9876543212','REG3','Active'),
    ('duplicate2','Ambiguous','anm','Outreach','Paderu','9876543213','REG3','Active'),
    ('doctor','Lee','phc_officer','Clinic','Paderu','invalid','REG4','Active');
  CREATE TABLE encounters(patient_id,next_task_id,author_id);
  ALTER TABLE followups ADD COLUMN assigned_employee_id;
  ALTER TABLE followups ADD COLUMN assigned_to;
  ALTER TABLE followups ADD COLUMN id;
  UPDATE followups SET assigned_employee_id='staff' WHERE patient_id='private-id';
  ALTER TABLE lab_orders ADD COLUMN ordering_employee_id;
  ALTER TABLE lab_orders ADD COLUMN ordered_by;
  UPDATE lab_orders SET ordering_employee_id='doctor';
  ALTER TABLE prescriptions ADD COLUMN prescribed_by;
  ALTER TABLE prescriptions ADD COLUMN prescriber_reg_id;
  UPDATE prescriptions SET prescribed_by='Lee',prescriber_reg_id='REG4';
  ALTER TABLE anm_ncd_screenings ADD COLUMN screened_employee_id;
  ALTER TABLE anm_ncd_screenings ADD COLUMN screened_by;
  UPDATE anm_ncd_screenings SET screened_by='Sam';
`);
const scan = { id: 'private-scan', createdAt: '2026-01-31T18:40:00Z', report: { classification: 'OPMD_HIGH_RISK' } };
const people = [
  { id:'private-id', name:'private', mandal:'Paderu', screeningHistory:[scan,scan],
    referral:{ referralDate:'15 Jan 2026', clinicalRationale:'private-data' } },
  { id:'private-2', mandal:'private-area', aiAssessment:{ classification:'BENIGN' } },
];
const load = (kind, filters = {}) => districtRecords({kind,...filters},db,()=>people,new Date('2026-01-31T19:00:00Z'));

it('uses only leadership roles, fixed labels, canonical geography and month-level dates', () => {
  expect(requireRole).toHaveBeenCalledWith('collector','district_admin');
  for (const [kind,total] of Object.entries({ scans:2,screenedPatients:2,registrations:2,followups:2,labs:1,refills:1,referrals:1,ncd:1 })) {
    const result = load(kind);
    expect(result.total).toBe(total);
    expect(JSON.stringify(result)).not.toContain('private');
    for (const row of result.rows) expect(Object.keys(row).sort()).toEqual(['contact','mandal','month','overdue','risk','status']);
  }
  expect(load('refills').rows[0].month).toBe('2026-02');
  expect(load('referrals').rows[0].month).toBe('2026-01');
  expect(load('ncd').rows[0]).toMatchObject({mandal:'Unassigned',risk:'unclassified'});
});

it('filters and paginates the same events as the overview, using Indian calendar dates', () => {
  expect(load('scans', { month:'2026-02', mandal:'Paderu', risk:'high' }).total).toBe(1);
  expect(load('scans', { month:'2026-01' }).total).toBe(0);
  expect(load('followups',{overdue:'true'}).rows).toEqual([
    { mandal:'Paderu',month:'2026-01',risk:null,status:'Pending follow-up',overdue:true,contact:expect.objectContaining({id:'staff'}) },
  ]);
  const page = load('followups',{page:'2',limit:'1'});
  expect(page.total).toBe(2);
  expect(page.rows).toHaveLength(1);
  expect(page.rows[0].overdue).toBe(false);
  for (const invalid of [{patientId:'private'}, {risk:['low']}, {month:'2026-13'}, {limit:'101'}, {page:'0'}, {mandal:'private'}]) {
    expect(load('scans', invalid)).toBeNull();
  }
});

it('resolves only active directory contacts with a verified ID or unique full signature', () => {
  const worker = { id:'staff', name:'Sam', role:'anm', facility:'Outreach', mandal:'Paderu', phone:'+919876543210' };
  const contact = (actorId, clinicianName) => districtRecords({kind:'scans'},db,()=>[{
    id:'private', name:'Sam', phone:'9000000001', mandal:'Paderu', assignedAnm:{id:'staff'},
    screeningHistory:[{ ...scan, actorId, report:{ doctorAgreement:{clinicianName} } }],
  }]).rows[0].contact;
  expect(contact('staff')).toEqual(worker);
  expect(contact(null,'Sam (REG1 • Outreach)')).toEqual(worker);
  expect(contact('old','Sam (REG1 • Outreach)')).toBeNull();
  expect(contact('missing','Sam (REG1 • Outreach)')).toBeNull();
  expect(contact(null,'Ambiguous (REG3 • Outreach)')).toBeNull();
  expect(contact(null,'Lee')).toBeNull();
  expect(contact(null,null)).toBeNull();
  expect(load('ncd').rows[0].contact).toBeNull();
  for (const kind of ['labs','refills']) expect(load(kind).rows[0].contact).toMatchObject({id:'doctor',phone:null});
});
