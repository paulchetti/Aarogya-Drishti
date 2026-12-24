import { initializeEncounters } from './encounters.js';
import { initializePatientBlocks, hydratePatient, saveVersioned } from './patientBlocks.js';
import { synthetic } from './runtimeMode.js';
import { initializeOralKnowledge } from './oralKnowledge.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { INITIAL_DEMO_PATIENTS } from '../src/services/referralRoutingService.js';
import {
  getSeedEmployees,
  getSeedCitizens,
  INITIAL_VAN_FLEET,
  INITIAL_EDGE_NODES,
  INITIAL_AUDIT_EVENTS,
} from './seedData.js';
import { getPhcAnmDemoEmployees } from './phcAnmDemoAccounts.js';
import { createPersistenceAwareDb } from './supabasePersistence.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DATA_DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, 'data', 'aarogya.db'));
export const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'aarogya.db');
export const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const sqlite = new DatabaseSync(DB_PATH);
export const db = createPersistenceAwareDb(sqlite);
export { sqlite };
initializeOralKnowledge(db);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    designation TEXT NOT NULL,
    role TEXT NOT NULL,
    specialty TEXT,
    name TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    mandal TEXT NOT NULL DEFAULT 'Paderu',
    facility TEXT NOT NULL DEFAULT '',
    reg_id TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    avatar TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    last_login TEXT NOT NULL DEFAULT 'Never',
    last_password_reset_at TEXT,
    last_password_change_at TEXT
  );

  CREATE TABLE IF NOT EXISTS citizens (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL DEFAULT '',
    mandal TEXT NOT NULL DEFAULT 'Paderu',
    abha_id TEXT,
    avatar TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    last_login TEXT NOT NULL DEFAULT 'Just now'
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_type TEXT NOT NULL,
    user_id TEXT NOT NULL,
    designation TEXT NOT NULL,
    view_mode TEXT NOT NULL,
    demo_user_json TEXT,
    remember_me INTEGER NOT NULL DEFAULT 0,
    issued_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS otp_challenges (
    key TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    email TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    payload_json TEXT,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS patients (
    id TEXT PRIMARY KEY,
    abha_id TEXT,
    name TEXT NOT NULL,
    contact TEXT,
    mandal TEXT,
    village TEXT,
    status TEXT,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    time_display TEXT NOT NULL,
    actor TEXT NOT NULL,
    role TEXT NOT NULL,
    event TEXT NOT NULL,
    resource TEXT NOT NULL,
    ip TEXT NOT NULL DEFAULT 'Server API',
    status TEXT NOT NULL,
    status_class TEXT NOT NULL DEFAULT 'normal'
  );

  CREATE TABLE IF NOT EXISTS telemetry_state (
    key TEXT PRIMARY KEY,
    json_value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS media_files (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_path TEXT NOT NULL,
    patient_id TEXT,
    uploaded_by TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS video_calls (
    id TEXT PRIMARY KEY,
    room_code TEXT NOT NULL UNIQUE,
    host_user_id TEXT NOT NULL,
    host_name TEXT NOT NULL,
    host_role TEXT NOT NULL,
    host_avatar TEXT NOT NULL DEFAULT '',
    host_peer_id TEXT NOT NULL,
    patient_id TEXT,
    patient_name TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    ended_at TEXT
  );

  CREATE TABLE IF NOT EXISTS video_call_invites (
    id TEXT PRIMARY KEY,
    call_id TEXT NOT NULL,
    room_code TEXT NOT NULL,
    invited_user_id TEXT NOT NULL,
    invited_user_type TEXT NOT NULL,
    invited_name TEXT NOT NULL,
    invited_role TEXT NOT NULL,
    invited_avatar TEXT NOT NULL DEFAULT '',
    invited_peer_id TEXT NOT NULL DEFAULT '',
    invited_by_id TEXT NOT NULL,
    invited_by_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ringing',
    created_at TEXT NOT NULL,
    responded_at TEXT,
    UNIQUE(call_id, invited_user_id)
  );

  CREATE TABLE IF NOT EXISTS followups (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL,
    patient_name TEXT NOT NULL,
    village TEXT NOT NULL DEFAULT '',
    mandal TEXT NOT NULL DEFAULT 'Paderu',
    category TEXT NOT NULL DEFAULT 'Clinical Follow-Up',
    priority TEXT NOT NULL DEFAULT 'High',
    due_date TEXT NOT NULL,
    assigned_to TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    outcome TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lab_orders (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL,
    patient_name TEXT NOT NULL,
    test_type TEXT NOT NULL,
    specimen TEXT NOT NULL DEFAULT '',
    destination_lab TEXT NOT NULL DEFAULT 'Area Hospital Paderu Pathology Unit',
    urgency TEXT NOT NULL DEFAULT 'Urgent (48h)',
    status TEXT NOT NULL DEFAULT 'Ordered',
    result_summary TEXT NOT NULL DEFAULT '',
    ordered_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS provider_feedback (
    id TEXT PRIMARY KEY,
    referral_id TEXT NOT NULL DEFAULT '',
    patient_id TEXT NOT NULL,
    patient_name TEXT NOT NULL,
    sender_id TEXT NOT NULL DEFAULT '',
    sender_name TEXT NOT NULL,
    recipient_facility TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    action_items TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS prescriptions (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL,
    patient_name TEXT NOT NULL,
    medication_name TEXT NOT NULL,
    dosage TEXT NOT NULL DEFAULT '',
    frequency TEXT NOT NULL DEFAULT '',
    duration TEXT NOT NULL DEFAULT '',
    instructions TEXT NOT NULL DEFAULT '',
    prescribed_by TEXT NOT NULL,
    prescriber_reg_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    refills_remaining INTEGER NOT NULL DEFAULT 2,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ehr_documents (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL,
    patient_name TEXT NOT NULL,
    doc_type TEXT NOT NULL DEFAULT 'Clinical Report',
    title TEXT NOT NULL,
    facility TEXT NOT NULL DEFAULT '',
    doctor TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL DEFAULT '',
    mime_type TEXT NOT NULL DEFAULT 'text/plain',
    data_url TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    uploaded_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS clinical_questionnaires (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL,
    responses_json TEXT NOT NULL,
    triage_level TEXT NOT NULL DEFAULT 'Routine',
    submitted_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS anm_families (
    id TEXT PRIMARY KEY,
    house_no TEXT NOT NULL,
    head_name TEXT NOT NULL,
    village TEXT NOT NULL,
    mandal TEXT NOT NULL DEFAULT 'G. Madugula',
    phone TEXT NOT NULL DEFAULT '',
    members_count INTEGER NOT NULL DEFAULT 1,
    abha_linked_count INTEGER NOT NULL DEFAULT 0,
    vulnerability TEXT NOT NULL DEFAULT 'None',
    members_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS anm_ncd_screenings (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL DEFAULT '',
    citizen_name TEXT NOT NULL,
    age INTEGER NOT NULL DEFAULT 40,
    gender TEXT NOT NULL DEFAULT 'Female',
    village TEXT NOT NULL DEFAULT '',
    mandal TEXT NOT NULL DEFAULT 'G. Madugula',
    phone TEXT NOT NULL DEFAULT '',
    abha_id TEXT NOT NULL DEFAULT '',
    bp_systolic INTEGER NOT NULL DEFAULT 120,
    bp_diastolic INTEGER NOT NULL DEFAULT 80,
    blood_sugar INTEGER NOT NULL DEFAULT 110,
    oral_lesion_flag INTEGER NOT NULL DEFAULT 0,
    risk_level TEXT NOT NULL DEFAULT 'Low Risk',
    notes TEXT NOT NULL DEFAULT '',
    screened_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS anm_maternal_child (
    id TEXT PRIMARY KEY,
    record_type TEXT NOT NULL DEFAULT 'anc',
    patient_name TEXT NOT NULL,
    age_or_dob TEXT NOT NULL DEFAULT '',
    village TEXT NOT NULL DEFAULT '',
    mandal TEXT NOT NULL DEFAULT 'G. Madugula',
    trimester_or_vaccine TEXT NOT NULL DEFAULT '',
    due_date TEXT NOT NULL DEFAULT '',
    risk_flag TEXT NOT NULL DEFAULT 'Normal',
    status TEXT NOT NULL DEFAULT 'pending',
    visits_completed INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS medicine_stock (
    id TEXT PRIMARY KEY,
    facility TEXT NOT NULL DEFAULT 'G. Madugula Sub-Centre',
    item_code TEXT NOT NULL,
    item_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Diagnostic',
    quantity INTEGER NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'Units',
    min_threshold INTEGER NOT NULL DEFAULT 10,
    expiry_date TEXT NOT NULL DEFAULT '2027-06-30',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS stock_indents (
    id TEXT PRIMARY KEY,
    facility TEXT NOT NULL,
    items_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Dispatched to PHC Store',
    requested_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS mandal_supply (
    mandal TEXT PRIMARY KEY,
    facility TEXT NOT NULL,
    target_population INTEGER NOT NULL DEFAULT 1200,
    cytology_kits INTEGER NOT NULL DEFAULT 25,
    biopsy_kits INTEGER NOT NULL DEFAULT 12,
    van_status TEXT NOT NULL DEFAULT 'Active Rotation',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS kit_transfers (
    id TEXT PRIMARY KEY,
    from_mandal TEXT NOT NULL,
    to_mandal TEXT NOT NULL,
    kit_type TEXT NOT NULL,
    qty INTEGER NOT NULL,
    dispatched_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS dbt_payouts (
    id TEXT PRIMARY KEY,
    worker_id TEXT NOT NULL,
    worker_name TEXT NOT NULL,
    role TEXT NOT NULL,
    mandal TEXT NOT NULL,
    cases_verified INTEGER NOT NULL DEFAULT 0,
    amount_inr INTEGER NOT NULL DEFAULT 0,
    pfms_ref TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    disbursed_by TEXT NOT NULL DEFAULT '',
    disbursed_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS clinician_schedules (
    id TEXT PRIMARY KEY,
    clinician_id TEXT NOT NULL,
    clinician_name TEXT NOT NULL,
    specialty TEXT NOT NULL,
    facility TEXT NOT NULL,
    slot_date TEXT NOT NULL,
    slot_time TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'available',
    patient_id TEXT NOT NULL DEFAULT '',
    patient_name TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    recipient_role TEXT NOT NULL DEFAULT 'all',
    recipient_user_id TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'clinical',
    severity TEXT NOT NULL DEFAULT 'info',
    link_target TEXT NOT NULL DEFAULT '',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ai_chat_messages (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    patient_id TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL,
    text TEXT NOT NULL,
    attachment_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS clinical_chat_messages (
    id TEXT PRIMARY KEY,
    channel TEXT NOT NULL DEFAULT 'phc_doctor',
    patient_id TEXT NOT NULL DEFAULT '',
    patient_name TEXT NOT NULL DEFAULT '',
    sender_id TEXT NOT NULL DEFAULT '',
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL,
    recipient_id TEXT NOT NULL DEFAULT '',
    recipient_role TEXT NOT NULL DEFAULT 'all',
    recipient_name TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

initializeEncounters(db);
initializePatientBlocks(db);
db.exec('CREATE TABLE IF NOT EXISTS order_receipts(request_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, result TEXT NOT NULL)');
const prescriptionColumns = db.prepare('PRAGMA table_info(prescriptions)').all();
for (const column of ['strength', 'route', 'start_date']) {
  if (!prescriptionColumns.some(field => field.name === column)) {
    db.exec(`ALTER TABLE prescriptions ADD COLUMN ${column} TEXT`);
  }
}

const labOrderMigrations = [
  'ALTER TABLE lab_orders ADD COLUMN sample_required INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE lab_orders ADD COLUMN sample_collected INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE lab_orders ADD COLUMN sample_id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE lab_orders ADD COLUMN sample_collected_at TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE lab_orders ADD COLUMN sample_condition TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE lab_orders ADD COLUMN report_doc_id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE lab_orders ADD COLUMN report_file_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE lab_orders ADD COLUMN phc_name TEXT NOT NULL DEFAULT ''",
];
for (const sql of labOrderMigrations) {
  try {
    db.exec(sql);
  } catch {
    // Column already exists
  }
}

try {
  db.exec("ALTER TABLE clinical_chat_messages ADD COLUMN recipient_id TEXT NOT NULL DEFAULT ''");
} catch {
  // Existing databases already have this direct-message recipient column.
}

// Replace earlier external stock-photo defaults. Users choose their own avatar instead.
db.exec("UPDATE employees SET avatar = '' WHERE avatar LIKE 'https://images.unsplash.com/%'");
db.exec("UPDATE citizens SET avatar = '' WHERE avatar LIKE 'https://images.unsplash.com/%'");

function seedIfEmpty() {
  const diagnosticSeedAccounts = [...getSeedEmployees(), ...getPhcAnmDemoEmployees()];
  const empCount = db.prepare('SELECT COUNT(*) AS cnt FROM employees').get().cnt;
  if (empCount === 0) {
    const insertEmp = db.prepare(`
      INSERT INTO employees (
        id, designation, role, specialty, name, username, password_hash,
        must_change_password, mandal, facility, reg_id, phone, email,
        status, avatar, created_at, last_login
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const e of diagnosticSeedAccounts) {
      insertEmp.run(
        e.id, e.designation, e.role, e.specialty || null, e.name, e.username, e.passwordHash,
        e.mustChangePassword ? 1 : 0, e.mandal, e.facility, e.regId, e.phone, e.email,
        e.status, e.avatar, e.createdAt, e.lastLogin
      );
    }
  }

  // Keep only staff diagnostic account; remove legacy Pathology role if present.
  db.prepare("DELETE FROM employees WHERE id = 'EMP-PATH-001' AND designation = 'diagnostic_pathologist'").run();
  const insertDiagnosticEmployee = db.prepare(`
    INSERT OR IGNORE INTO employees (
      id, designation, role, specialty, name, username, password_hash,
      must_change_password, mandal, facility, reg_id, phone, email,
      status, avatar, created_at, last_login
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const employee of diagnosticSeedAccounts) {
    insertDiagnosticEmployee.run(
      employee.id, employee.designation, employee.role, employee.specialty || null, employee.name, employee.username, employee.passwordHash,
      employee.mustChangePassword ? 1 : 0, employee.mandal, employee.facility, employee.regId, employee.phone, employee.email,
      employee.status, employee.avatar, employee.createdAt, employee.lastLogin
    );
  }

  const citCount = db.prepare('SELECT COUNT(*) AS cnt FROM citizens').get().cnt;
  if (citCount === 0) {
    const insertCit = db.prepare(`
      INSERT INTO citizens (id, name, email, phone, mandal, abha_id, avatar, created_at, last_login)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of getSeedCitizens()) {
      insertCit.run(c.id, c.name, c.email, c.phone, c.mandal, c.abhaId, c.avatar, c.createdAt, c.lastLogin);
    }
  }

  const ptCount = db.prepare('SELECT COUNT(*) AS cnt FROM patients').get().cnt;
  if (ptCount === 0) {
    const insertPt = db.prepare(`
      INSERT INTO patients (id, abha_id, name, contact, mandal, village, status, data_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const now = new Date().toISOString();
    for (const p of INITIAL_DEMO_PATIENTS) {
      insertPt.run(
        p.id, p.abhaId || '', p.name || '', p.contact || '', p.mandal || '', p.village || '',
        p.status || 'phc_triage', JSON.stringify(p), now, now
      );
    }
  }

  const legacyDemoReports = db.prepare(
    "SELECT id, data_json FROM patients WHERE data_json LIKE '%Google Gemini 1.5 Flash Vision Oncology (Demo v2.4)%' OR data_json LIKE '%Offline Fallback%'"
  ).all();
  const updateLegacyReport = db.prepare('UPDATE patients SET data_json = ?, updated_at = ? WHERE id = ?');
  for (const row of legacyDemoReports) {
    const patient = JSON.parse(row.data_json);
    const modelUsed = typeof patient.aiAssessment?.modelUsed === 'string' ? patient.aiAssessment.modelUsed : '';
    if (modelUsed.includes('Google Gemini 1.5 Flash Vision Oncology (Demo v2.4)') || modelUsed.includes('Offline Fallback')) {
      patient.aiAssessment = null;
      updateLegacyReport.run(JSON.stringify(patient), new Date().toISOString(), row.id);
    }
  }

  const audCount = db.prepare('SELECT COUNT(*) AS cnt FROM audit_logs').get().cnt;
  if (audCount === 0) {
    const insertAud = db.prepare(`
      INSERT INTO audit_logs (id, created_at, time_display, actor, role, event, resource, ip, status, status_class)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let offset = 0;
    for (const a of INITIAL_AUDIT_EVENTS) {
      const ts = new Date(Date.now() - offset * 60000).toISOString();
      offset += 5;
      insertAud.run(a.id, ts, a.time, a.actor, a.role, a.event, a.resource, a.ip, a.status, a.status_class || a.statusClass || 'normal');
    }
  }

  const vanState = db.prepare('SELECT key FROM telemetry_state WHERE key = ?').get('van_fleet');
  if (!vanState) {
    db.prepare('INSERT INTO telemetry_state (key, json_value, updated_at) VALUES (?, ?, ?)').run(
      'van_fleet',
      JSON.stringify(INITIAL_VAN_FLEET),
      new Date().toISOString()
    );
  }

  const edgeState = db.prepare('SELECT key FROM telemetry_state WHERE key = ?').get('edge_nodes');
  if (!edgeState) {
    db.prepare('INSERT INTO telemetry_state (key, json_value, updated_at) VALUES (?, ?, ?)').run(
      'edge_nodes',
      JSON.stringify(INITIAL_EDGE_NODES),
      new Date().toISOString()
    );
  }
}

function seedWorkflowTablesIfEmpty() {
  const now = new Date().toISOString();

  if (db.prepare('SELECT COUNT(*) AS cnt FROM followups').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO followups (id, patient_id, patient_name, village, mandal, category, priority, due_date, assigned_to, status, outcome, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('FOL-2026-01', 'ADP-2026-0046', 'Appa Rao', 'Vanabhasingi', 'G. Madugula', 'Oral Biopsy & Teleconsult', 'Urgent', 'Tomorrow 10:30 AM', 'Lakshmi Devi, GNM', 'pending', '', '4mm punch biopsy referral queued at Area Hospital Paderu.', now, now);
    ins.run('FOL-2026-02', 'ADP-2026-0047', 'Savitri K.', 'Chintapalli Main', 'Chintapalli', 'OPMD Tolerance Check', 'High', 'In 2 Days', 'T. Jyothi, GNM', 'pending', '', 'Review oral erythema response after tobacco cessation counselling.', now, now);
    ins.run('FOL-2026-03', 'ADP-2026-0048', 'Govinda Raju', 'Araku Town', 'Araku Valley', 'Post-Biopsy Wound Review', 'Medium', 'Friday 02:00 PM', 'V. Ramanamma, GNM', 'pending', '', 'Confirm suture healing & pathology report arrival.', now, now);
    ins.run('FOL-2026-04', 'ADP-2026-0049', 'Mangamma K.', 'Minumuluru', 'Paderu', 'Routine Annual Screening', 'Low', 'Completed', 'S. Radhika, ANM', 'completed', 'Normal oral mucosa verified', 'Routine annual follow-up completed cleanly.', now, now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM lab_orders').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO lab_orders (id, patient_id, patient_name, test_type, specimen, destination_lab, urgency, status, result_summary, ordered_by, sample_required, sample_collected, sample_id, sample_collected_at, sample_condition, phc_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('LAB-2026-091', 'ADP-2026-0046', 'Appa Rao', 'Punch Biopsy (4mm Core Histopathology)', 'Right buccal mucosa anterior border', 'Aarogya Diagnostic Centre, Paderu', 'Within 48 Hours', 'Ordered', '', 'Dr. Ananya Varma, MD', 1, 0, '', '', '', 'G. Madugula PHC', now, now);
    ins.run('LAB-2026-092', 'ADP-2026-0047', 'Savitri K.', 'CDx Brush Cytology + Toluidine Stain', 'Ventral tongue erythroplakia', 'Aarogya Diagnostic Centre, Paderu', 'Within 48 Hours', 'Sample Collected', '', 'Dr. Ananya Varma, MD', 1, 1, 'SMP-2026-028', now.slice(0, 16), 'Received in good condition', 'Chintapalli PHC', now, now);
    ins.run('LAB-2026-093', 'ADP-2026-0048', 'Govinda Raju', 'Histopathology Slide Review (H&E)', 'Left retromolar trigone', 'Aarogya Diagnostic Centre, Paderu', 'Routine', 'Completed', 'Moderate epithelial dysplasia — no stromal invasion.', 'Dr. Ananya Varma, MD', 1, 1, 'SMP-2026-029', now.slice(0, 16), 'Slides intact', 'Araku Valley PHC', now, now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM clinical_chat_messages').get().cnt === 0) {
    const insChat = db.prepare(`INSERT INTO clinical_chat_messages (id, channel, patient_id, patient_name, sender_id, sender_name, sender_role, recipient_role, recipient_name, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insChat.run('CHAT-2026-01', 'phc_doctor', 'ADP-2026-0046', 'Appa Rao', 'EMP-SPEC-001', 'Dr. Ananya Varma, MD', 'specialist', 'phc_officer', 'Dr. Sandeep Kumar', 'Please ask Appa Rao to visit Aarogya Diagnostic Centre, Paderu for the 4mm punch biopsy sample collection.', now);
    insChat.run('CHAT-2026-02', 'phc_doctor', 'ADP-2026-0046', 'Appa Rao', 'EMP-PHC-001', 'Dr. Sandeep Kumar', 'phc_officer', 'specialist', 'Dr. Ananya Varma, MD', 'Noted Doctor. Patient has been notified on the Care Portal and via village ASHA follow-up.', now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM provider_feedback').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO provider_feedback (id, referral_id, patient_id, patient_name, sender_id, sender_name, recipient_facility, message, action_items, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('FB-2026-01', 'REF-2026-046', 'ADP-2026-0046', 'Appa Rao', 'EMP-SPEC-001', 'Dr. Ananya Varma, MD', 'G. Madugula PHC', 'Sharp indurated plaque borders warrant 4mm punch core biopsy prior to fibrotic excision.', 'Collect specimen in 10% formalin and confirm 108 transport.', now);
    ins.run('FB-2026-02', 'REF-2026-047', 'ADP-2026-0047', 'Savitri K.', 'EMP-SPEC-001', 'Dr. Ananya Varma, MD', 'Chintapalli PHC', 'Ensure topical analgesic gel before brush cytology.', 'Schedule follow-up teleconsult within 5 days.', now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM prescriptions').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO prescriptions (id, patient_id, patient_name, medication_name, dosage, frequency, duration, instructions, prescribed_by, prescriber_reg_id, status, refills_remaining, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('RX-2026-401', 'ADP-2026-0046', 'Appa Rao', 'Antioxidant + Lycopene Capsule', '10 mg + Zinc', 'Once Daily after lunch', '30 Days', 'Strict cessation of chutta/addapoga tobacco.', 'Dr. Sandeep Kumar, MBBS', 'APMC-2018-54829', 'Active', 2, now);
    ins.run('RX-2026-402', 'ADP-2026-0046', 'Appa Rao', 'Benzydamine Hydrochloride Mouthwash (0.15%)', '15 mL rinse', 'Twice daily for burning soreness', '14 Days', 'Do not swallow; rinse gently after meals.', 'Dr. Ananya Varma, MD', 'APMC-2016-89412', 'Active', 1, now);
    ins.run('RX-2026-403', 'ADP-2026-0047', 'Savitri K.', 'Topical Triamcinolone Acetonide 0.1% Orabase', 'Pea-sized gel', 'Apply on affected mucosa at bedtime', '14 Days', 'Review for reduction in mucosal erythema.', 'Dr. Ananya Varma, MD', 'APMC-2016-89412', 'Active', 1, now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM ehr_documents').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO ehr_documents (id, patient_id, patient_name, doc_type, title, facility, doctor, file_name, mime_type, data_url, notes, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('DOC-2026-01', 'ADP-2026-0046', 'Appa Rao', 'AI Screening Report', 'Oral Cavity Visual AI Triage & Concordance Report', 'G. Madugula PHC', 'Dr. Sandeep Kumar, MBBS', 'appa_rao_ai_triage_report.txt', 'text/plain', '', 'Right buccal mucosa white hyperkeratotic plaque; AI concordance 89%; urgent Paderu biopsy queued.', 'Dr. Sandeep Kumar, MBBS', now);
    ins.run('DOC-2026-02', 'ADP-2026-0047', 'Savitri K.', 'Histopathology Slip', 'Toluidine Blue & Brush Cytology Request Form', 'Area Hospital Paderu', 'Dr. Ananya Varma, MD', 'savitri_cytology_order.txt', 'text/plain', '', 'Erythroplakia lesion sample scheduled at Area Hospital Paderu lab.', 'Dr. Ananya Varma, MD', now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM anm_families').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO anm_families (id, house_no, head_name, village, mandal, phone, members_count, abha_linked_count, vulnerability, members_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('FAM-GM-01', 'H-14', 'Appa Rao Korra', 'Vanabhasingi', 'G. Madugula', '9848012345', 4, 3, 'Tobacco Exposure / Senior', JSON.stringify(['Appa Rao (46/M)', 'Suramma (41/F)', 'Srinu (19/M)', 'Laxmi (14/F)']), now);
    ins.run('FAM-GM-02', 'H-27', 'Ramaiah Gemmeli', 'G. Madugula', 'G. Madugula', '9491238011', 5, 4, 'High-Risk Pregnancy', JSON.stringify(['Ramaiah (34/M)', 'Kameswari (28/F)', 'Baby (3/F)', 'Grandmother (64/F)', 'Brother (24/M)']), now);
    ins.run('FAM-CP-01', 'H-09', 'Savitri Killo', 'Chintapalli Main', 'Chintapalli', '9440123499', 3, 3, 'Oral OPMD Follow-up', JSON.stringify(['Savitri (52/F)', 'Surya (26/M)', 'Devi (22/F)']), now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM anm_ncd_screenings').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO anm_ncd_screenings (id, patient_id, citizen_name, age, gender, village, mandal, phone, abha_id, bp_systolic, bp_diastolic, blood_sugar, oral_lesion_flag, risk_level, notes, screened_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('NCD-2026-01', 'ADP-2026-0046', 'Appa Rao', 46, 'Male', 'Vanabhasingi', 'G. Madugula', '9848012345', '91-4820-0046-1192', 138, 88, 126, 1, 'High Risk', 'White buccal plaque + addapoga smoking', 'Lakshmi Devi, GNM', now);
    ins.run('NCD-2026-02', 'ADP-2026-0047', 'Savitri K.', 52, 'Female', 'Chintapalli Main', 'Chintapalli', '9440123499', '91-4820-0047-3310', 146, 92, 168, 1, 'High Risk', 'Elevated BP & oral red patch referred to Paderu', 'T. Jyothi, GNM', now);
    ins.run('NCD-2026-03', '', 'Somulu Korra', 58, 'Male', 'Kujjeli', 'G. Madugula', '9848077881', '91-4820-5501-2209', 152, 94, 192, 0, 'Moderate Risk', 'Started HTN & glycemic monitoring at sub-centre', 'Lakshmi Devi, GNM', now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM anm_maternal_child').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO anm_maternal_child (id, record_type, patient_name, age_or_dob, village, mandal, trimester_or_vaccine, due_date, risk_flag, status, visits_completed, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('ANC-2026-01', 'anc', 'Kameswari Gemmeli', '28 yrs', 'G. Madugula', 'G. Madugula', '3rd Trimester (32 Wks)', 'Tomorrow', 'High Risk (Hb 8.9 g/dL)', 'pending', 3, 'Administer Iron-Sucrose IV dose & BP re-check', now);
    ins.run('ANC-2026-02', 'anc', 'Lakshmi Pangi', '24 yrs', 'Nurmati', 'G. Madugula', '2nd Trimester (22 Wks)', 'Next Monday', 'Normal', 'pending', 2, 'Routine IFA & Tetanus booster scheduled', now);
    ins.run('IMM-2026-01', 'immunization', 'Baby Kavya Korra', '14 Weeks', 'Vanabhasingi', 'G. Madugula', 'Pentavalent-3 + OPV-3 + IPV-2', 'This Wednesday', 'Routine', 'pending', 2, 'Sub-centre immunization outreach day', now);
    ins.run('IMM-2026-02', 'immunization', 'Baby Karthik Vanthala', '9 Months', 'Paderu Town', 'Paderu', 'MR-1 + Vitamin-A + JE-1', 'This Friday', 'Routine', 'pending', 4, 'Weight check + growth charting', now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM medicine_stock').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO medicine_stock (id, facility, item_code, item_name, category, quantity, unit, min_threshold, expiry_date, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('STK-01', 'G. Madugula Sub-Centre', 'DIAG-TB01', 'Toluidine Blue Oral Stain Solution (1%)', 'Oral Diagnostic', 24, 'Vials', 10, '2027-08-30', now);
    ins.run('STK-02', 'G. Madugula Sub-Centre', 'DIAG-BP04', '4mm Disposable Punch Biopsy Kits', 'Oral Diagnostic', 8, 'Kits', 12, '2027-11-15', now);
    ins.run('STK-03', 'G. Madugula Sub-Centre', 'DIAG-CDX1', 'CDx Cytology Brush & Formalin Fixative', 'Oral Diagnostic', 19, 'Sets', 15, '2027-05-20', now);
    ins.run('STK-04', 'G. Madugula Sub-Centre', 'MED-IFA01', 'Iron & Folic Acid Tablets (Blue/Red)', 'Essential Medicine', 420, 'Strips', 150, '2027-09-01', now);
    ins.run('STK-05', 'G. Madugula Sub-Centre', 'MED-AML05', 'Amlodipine 5mg + Metformin 500mg Combo', 'NCD Medicine', 180, 'Strips', 100, '2027-04-30', now);
    ins.run('STK-06', 'G. Madugula Sub-Centre', 'MED-ORS01', 'WHO Low-Osmolarity ORS Packets', 'Essential Medicine', 65, 'Packets', 80, '2027-12-31', now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM mandal_supply').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO mandal_supply (mandal, facility, target_population, cytology_kits, biopsy_kits, van_status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    ins.run('G. Madugula', 'G. Madugula PHC', 1850, 42, 18, 'VAN-01 Dispatched', now);
    ins.run('Paderu', 'Paderu CHC & Area Hospital', 2400, 68, 30, 'Hub Standby', now);
    ins.run('Araku Valley', 'Araku Valley PHC', 2100, 38, 16, 'VAN-02 En Route', now);
    ins.run('Chintapalli', 'Chintapalli PHC', 1900, 29, 14, 'VAN-04 Assigned', now);
    ins.run('Koyyuru', 'Koyyuru PHC', 1650, 22, 10, 'Scheduled Rotation', now);
    ins.run('Munchingiputtu', 'Munchingiputtu PHC', 1400, 18, 9, 'Scheduled Rotation', now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM dbt_payouts').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO dbt_payouts (id, worker_id, worker_name, role, mandal, cases_verified, amount_inr, pfms_ref, status, disbursed_by, disbursed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('DBT-2026-01', 'ANM-GM-01', 'Lakshmi Devi, GNM', 'Village ANM', 'G. Madugula', 18, 5400, '', 'pending', '', '');
    ins.run('DBT-2026-02', 'ASHA-CP-04', 'T. Jyothi, ANM', 'ANM / ASHA Lead', 'Chintapalli', 14, 4200, '', 'pending', '', '');
    ins.run('DBT-2026-03', 'ANM-ARK-01', 'V. Ramanamma, GNM', 'Village ANM', 'Araku Valley', 16, 4800, 'PFMS-ASR-2026-88412', 'disbursed', 'District Medical Officer', now);
    ins.run('DBT-2026-04', 'ANM-PAD-02', 'S. Radhika, ANM', 'Village ANM', 'Paderu', 11, 3300, '', 'pending', '', '');
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM clinician_schedules').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO clinician_schedules (id, clinician_id, clinician_name, specialty, facility, slot_date, slot_time, status, patient_id, patient_name, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('SLOT-01', 'EMP-SPEC-001', 'Dr. Ananya Varma, MD', 'Oral Oncology & Surgical Pathology', 'Area Hospital Paderu', 'Tomorrow', '10:30 AM', 'booked', 'ADP-2026-0046', 'Appa Rao', now);
    ins.run('SLOT-02', 'EMP-SPEC-001', 'Dr. Ananya Varma, MD', 'Oral Oncology & Surgical Pathology', 'Area Hospital Paderu', 'Tomorrow', '11:30 AM', 'available', '', '', now);
    ins.run('SLOT-03', 'EMP-SPEC-001', 'Dr. Ananya Varma, MD', 'Oral Oncology & Surgical Pathology', 'Area Hospital Paderu', 'Thursday', '02:30 PM', 'available', '', '', now);
    ins.run('SLOT-04', 'EMP-PHC-001', 'Dr. Sandeep Kumar, MBBS', 'Primary Oral Screening & Triage', 'G. Madugula PHC', 'Today', '04:00 PM', 'available', '', '', now);
    ins.run('SLOT-05', 'EMP-PHC-001', 'Dr. Sandeep Kumar, MBBS', 'Primary Oral Screening & Triage', 'G. Madugula PHC', 'Friday', '09:30 AM', 'available', '', '', now);
  }

  if (db.prepare('SELECT COUNT(*) AS cnt FROM notifications').get().cnt === 0) {
    const ins = db.prepare(`INSERT INTO notifications (id, recipient_role, recipient_user_id, title, message, category, severity, link_target, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    ins.run('NOTIF-01', 'specialist', '', 'New Urgent Oncology Referral', 'Appa Rao (Vanabhasingi) queued for 4mm punch biopsy confirmation.', 'referral', 'high', 'specialist_queue', 0, now);
    ins.run('NOTIF-02', 'phc_officer', '', 'Low Biopsy Kit Stock Alert', 'G. Madugula Sub-Centre has 8 Punch Biopsy Kits left (threshold: 12).', 'inventory', 'warning', 'utilization', 0, now);
    ins.run('NOTIF-03', 'district_admin', '', '3 ASHA/ANM DBT Payouts Awaiting Approval', 'PFMS batch release pending for G. Madugula, Chintapalli & Paderu.', 'finance', 'info', 'dbt', 0, now);
  }
}

if (synthetic) {
  seedIfEmpty();
  seedWorkflowTablesIfEmpty();
}

// Backfill patient-record avatars from the linked citizen account. This keeps
// existing profile uploads visible in clinical reports after deployment.
export function mirrorCitizenAvatarsToPatientRecords() {
  const citizens = db.prepare("SELECT phone, email, avatar FROM citizens WHERE avatar != ''").all();
  if (!citizens.length) return 0;
  const patients = db.prepare('SELECT id, data_json FROM patients').all();
  const digits = (value) => String(value || '').replace(/\D/g, '').slice(-10);
  const update = db.prepare('UPDATE patients SET data_json = ?, updated_at = ? WHERE id = ?');
  let updated = 0;
  patients.forEach((row) => {
    const patient = safeJsonParse(row.data_json, null);
    if (!patient || patient.avatar) return;
    const patientPhone = digits(patient.contact || patient.phone);
    const patientEmail = String(patient.email || '').trim().toLowerCase();
    const citizen = citizens.find((entry) =>
      (patientPhone && digits(entry.phone) === patientPhone) ||
      (patientEmail && String(entry.email || '').trim().toLowerCase() === patientEmail)
    );
    if (citizen?.avatar) {
      update.run(JSON.stringify({ ...patient, avatar: citizen.avatar }), new Date().toISOString(), row.id);
      updated += 1;
    }
  });
  return updated;
}

mirrorCitizenAvatarsToPatientRecords();

export function pushNotification({ recipientRole = 'all', recipientUserId = '', title, message, category = 'clinical', severity = 'info', linkTarget = '' }) {
  const id = `NOTIF-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO notifications (id, recipient_role, recipient_user_id, title, message, category, severity, link_target, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(id, recipientRole, recipientUserId, title, message, category, severity, linkTarget, now);
  return { id, recipientRole, recipientUserId, title, message, category, severity, linkTarget, isRead: false, createdAt: now };
}

/* --------------------------------------------------------------------------
 * Row mapping & persistence helpers
 * -------------------------------------------------------------------------- */
export function mapEmployeeRow(row, includeHash = false) {
  if (!row) return null;
  const obj = {
    id: row.id,
    designation: row.designation,
    role: row.role,
    specialty: row.specialty || undefined,
    name: row.name,
    username: row.username,
    mustChangePassword: Boolean(row.must_change_password),
    mandal: row.mandal,
    facility: row.facility,
    regId: row.reg_id,
    phone: row.phone,
    email: row.email,
    status: row.status,
    avatar: row.avatar,
    createdAt: row.created_at,
    lastLogin: row.last_login,
    lastPasswordResetAt: row.last_password_reset_at || undefined,
    lastPasswordChangeAt: row.last_password_change_at || undefined,
  };
  if (includeHash) obj.passwordHash = row.password_hash;
  return obj;
}

export function mapCitizenRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    fullName: row.name,
    email: row.email,
    phone: row.phone,
    mandal: row.mandal,
    role: 'citizen',
    abhaId: row.abha_id,
    avatar: row.avatar,
    createdAt: row.created_at,
    lastLogin: row.last_login,
  };
}

function safeJsonParse(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function getAllPatientObjects() {
  const rows = db.prepare('SELECT id,data_json FROM patients ORDER BY updated_at DESC').all();
  return rows.map(r => hydratePatient(db,r)).filter(Boolean);
}

export function getPatientObjectById(id) {
  return hydratePatient(db,db.prepare('SELECT id,data_json FROM patients WHERE id = ?').get(id));
}

export function savePatientObject(patientObj, explicitUpdatedAt = null) {
  return saveVersioned(db,patientObj,json => persistPatientHeader(patientObj,explicitUpdatedAt,json));
}

function persistPatientHeader(patientObj,explicitUpdatedAt,jsonStr) {
  const now = explicitUpdatedAt || new Date().toISOString();
  const existing = db.prepare('SELECT id, created_at FROM patients WHERE id = ?').get(patientObj.id);
  const createdAt = existing?.created_at || now;

  if (existing) {
    db.prepare(`
      UPDATE patients
      SET abha_id = ?, name = ?, contact = ?, mandal = ?, village = ?, status = ?, data_json = ?, updated_at = ?
      WHERE id = ?
    `).run(
      patientObj.abhaId || '',
      patientObj.name || '',
      patientObj.contact || '',
      patientObj.mandal || '',
      patientObj.village || '',
      patientObj.status || 'phc_triage',
      jsonStr,
      now,
      patientObj.id
    );
  } else {
    db.prepare(`
      INSERT INTO patients (id, abha_id, name, contact, mandal, village, status, data_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      patientObj.id,
      patientObj.abhaId || '',
      patientObj.name || '',
      patientObj.contact || '',
      patientObj.mandal || '',
      patientObj.village || '',
      patientObj.status || 'phc_triage',
      jsonStr,
      createdAt,
      now
    );
  }
  return patientObj;
}

export function writeAuditEvent({ actor, role, event, resource, ip = 'Web Client', status = 'SUCCESS', statusClass = 'normal' }) {
  const id = `AUD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const now = new Date();
  const timeDisplay = now.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  db.prepare(`
    INSERT INTO audit_logs (id, created_at, time_display, actor, role, event, resource, ip, status, status_class)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, now.toISOString(), timeDisplay, actor, role, event, resource, ip, status, statusClass);
  return { id, time: timeDisplay, actor, role, event, resource, ip, status, statusClass };
}

export function getTelemetryState(key, fallback = []) {
  const row = db.prepare('SELECT json_value FROM telemetry_state WHERE key = ?').get(key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.json_value);
  } catch {
    return fallback;
  }
}

export function saveTelemetryState(key, value) {
  const now = new Date().toISOString();
  const jsonStr = JSON.stringify(value);
  db.prepare(`
    INSERT INTO telemetry_state (key, json_value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET json_value = excluded.json_value, updated_at = excluded.updated_at
  `).run(key, jsonStr, now);
}
