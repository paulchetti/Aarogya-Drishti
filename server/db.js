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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DATA_DIR = path.dirname(process.env.DB_PATH || path.join(__dirname, 'data', 'aarogya.db'));
export const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'aarogya.db');
export const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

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
`);

function seedIfEmpty() {
  const empCount = db.prepare('SELECT COUNT(*) AS cnt FROM employees').get().cnt;
  if (empCount === 0) {
    const insertEmp = db.prepare(`
      INSERT INTO employees (
        id, designation, role, specialty, name, username, password_hash,
        must_change_password, mandal, facility, reg_id, phone, email,
        status, avatar, created_at, last_login
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const e of getSeedEmployees()) {
      insertEmp.run(
        e.id, e.designation, e.role, e.specialty || null, e.name, e.username, e.passwordHash,
        e.mustChangePassword ? 1 : 0, e.mandal, e.facility, e.regId, e.phone, e.email,
        e.status, e.avatar, e.createdAt, e.lastLogin
      );
    }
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

seedIfEmpty();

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

export function getAllPatientObjects() {
  const rows = db.prepare('SELECT data_json FROM patients ORDER BY updated_at DESC').all();
  return rows.map((r) => JSON.parse(r.data_json));
}

export function getPatientObjectById(id) {
  const row = db.prepare('SELECT data_json FROM patients WHERE id = ?').get(id);
  return row ? JSON.parse(row.data_json) : null;
}

export function savePatientObject(patientObj, explicitUpdatedAt = null) {
  const now = explicitUpdatedAt || new Date().toISOString();
  const existing = db.prepare('SELECT id, created_at FROM patients WHERE id = ?').get(patientObj.id);
  const createdAt = existing?.created_at || now;
  const jsonStr = JSON.stringify(patientObj);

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
  const id = `AUD-${Math.floor(100000 + Math.random() * 899999)}`;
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

