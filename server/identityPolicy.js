import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { verifyPassword as verifyLegacy } from '../src/services/cryptoHash.js';
import { getSeedCitizens, getSeedEmployees } from './seedData.js';
import { getPhcAnmDemoEmployees } from './phcAnmDemoAccounts.js';
import { synthetic } from './runtimeMode.js';

const employees = [...getSeedEmployees(), ...getPhcAnmDemoEmployees()];
const employeeIds = new Set([...employees.map(e => e.id), 'EMP-PATH-001']);
const usernames = new Set(employees.map(e => e.username.toLowerCase()));
const citizens = getSeedCitizens();

export function reservedEmployee(row) {
  return !synthetic && (employeeIds.has(row?.id) || usernames.has(row?.username?.trim().toLowerCase()));
}

export function reservedCitizen(row) {
  return !synthetic && citizens.some(c => c.id === row?.id || c.email === row?.email?.trim().toLowerCase());
}

export function hashStaffPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return ['scrypt', salt, scryptSync(password, salt, 64).toString('hex')].join('$');
}

export function verifyStaffPassword(password, hash) {
  if (hash?.startsWith('sha256$')) return verifyLegacy(password, hash);
  if (!/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(hash)) return false;
  const [, salt, encoded] = hash.split('$');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(encoded, 'hex'));
}

// Run only after the saved database has been restored. Never reset a persisted account.
export function bootstrapAdministrator(db, env = process.env) {
  if (synthetic) return false;
  const username = env.BOOTSTRAP_ADMIN_USERNAME?.trim().toLowerCase();
  const name = env.BOOTSTRAP_ADMIN_NAME?.trim();
  const password = env.BOOTSTRAP_ADMIN_PASSWORD?.trim();
  if (!username && !name && !password) return false;
  if (!name || !/^sysadmin\.asr\.[a-z0-9][a-z0-9._-]*$/.test(username || '') ||
      reservedEmployee({username}) || !password || password.length < 16) {
    throw new Error('Invalid bootstrap administrator configuration. See docs/production-identity.md.');
  }
  const existing = db.prepare('SELECT id, username, designation FROM employees WHERE lower(username) = ?').get(username);
  if (existing && (existing.designation !== 'system_admin' || reservedEmployee(existing))) {
    throw new Error('Bootstrap username is already assigned. Existing account unchanged.');
  }
  if (existing || db.prepare("SELECT id, username FROM employees WHERE designation = 'system_admin'").all()
    .some(row => !reservedEmployee(row))) return false;
  db.prepare(`INSERT INTO employees
    (id, designation, role, name, username, password_hash, must_change_password, created_at)
    VALUES (?, 'system_admin', 'System Administrator', ?, ?, ?, 1, ?)`)
    .run('EMP-' + randomUUID(), name, username, hashStaffPassword(password), new Date().toISOString());
  return true;
}
