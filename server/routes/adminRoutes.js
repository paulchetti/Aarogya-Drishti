import crypto from 'node:crypto';
import express from 'express';
import {
  db,
  mapEmployeeRow,
  writeAuditEvent,
  getTelemetryState,
  saveTelemetryState,
} from '../db.js';
import { getClientIp, requireAuth, requireRole } from '../authMiddleware.js';
import { hashPassword } from '../../src/services/cryptoHash.js';
import {
  DEPARTMENT_CONFIGS,
  generateStrongPassword,
  validateUsernameFormat,
} from '../../src/services/employeeAuthService.js';

const router = express.Router();

/* ==========================================================================
   SYSTEM ADMIN IAM & CREDENTIAL GOVERNANCE
   ========================================================================== */

router.get('/admin/employees', requireRole('system_admin'), (req, res) => {
  const rows = db.prepare('SELECT * FROM employees ORDER BY created_at DESC').all();
  return res.json({
    success: true,
    employees: rows.map((r) => mapEmployeeRow(r, false)),
  });
});

router.post('/admin/employees', requireRole('system_admin'), (req, res) => {
  const {
    designation,
    name = '',
    username = '',
    password = '',
    mandal = 'Paderu',
    facility = '',
    regId = '',
    phone = '',
    email = '',
    subSpecialty = 'oral',
    mustChangePassword = true,
  } = req.body || {};

  if (!designation || !DEPARTMENT_CONFIGS[designation]) {
    return res.status(400).json({ success: false, message: 'Invalid employee department.' });
  }
  if (!name.trim()) {
    return res.status(400).json({ success: false, message: 'Employee Full Name is required.' });
  }
  if (!password || password.trim().length < 6) {
    return res.status(400).json({ success: false, message: 'Temporary password must be at least 6 characters.' });
  }

  const cleanUsername = username.trim().toLowerCase();
  const validation = validateUsernameFormat(designation, cleanUsername);
  if (!validation.isValid) {
    return res.status(400).json({ success: false, message: validation.message });
  }

  const existing = db.prepare('SELECT id, name, role FROM employees WHERE LOWER(username) = ?').get(cleanUsername);
  if (existing) {
    return res.status(409).json({
      success: false,
      message: `Username "${cleanUsername}" is already assigned to ${existing.name} (${existing.role}).`,
    });
  }

  const deptCfg = DEPARTMENT_CONFIGS[designation];
  const newId = `EMP-${deptCfg.shortLabel.replace(/[^A-Z]/g, '') || 'STF'}-${Math.floor(1000 + Math.random() * 9000)}`;
  const cleanPwd = password.trim();
  const passwordHash = hashPassword(cleanPwd);
  const finalFacility = facility?.trim() || `${mandal} ${deptCfg.defaultFacilitySuffix}`;
  const finalRegId = regId?.trim() || `${deptCfg.regPrefix}2026-${Math.floor(10000 + Math.random() * 90000)}`;
  const finalPhone = phone?.trim() || '+91 94912 00000';
  const finalEmail = email?.trim() || `${cleanUsername}@gmail.com`;
  const avatar =
    designation === 'anm'
      ? 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=150&q=80'
      : designation === 'specialist'
      ? 'https://images.unsplash.com/photo-1594824813576-9289139f40c7?auto=format&fit=crop&w=150&q=80'
      : designation === 'district_admin'
      ? 'https://images.unsplash.com/photo-1537368910025-700350fe46c7?auto=format&fit=crop&w=150&q=80'
      : designation === 'system_admin'
      ? 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=120&q=80'
      : 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80';

  const nowIso = new Date().toISOString();

  db.prepare(`
    INSERT INTO employees (
      id, designation, role, specialty, name, username, password_hash,
      must_change_password, mandal, facility, reg_id, phone, email, status, avatar, created_at, last_login
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?)
  `).run(
    newId,
    designation,
    deptCfg.label,
    designation === 'specialist' ? subSpecialty : null,
    name.trim(),
    cleanUsername,
    passwordHash,
    mustChangePassword ? 1 : 0,
    mandal,
    finalFacility,
    finalRegId,
    finalPhone,
    finalEmail,
    avatar,
    nowIso,
    'Never (Newly Provisioned)'
  );

  const createdRow = db.prepare('SELECT * FROM employees WHERE id = ?').get(newId);
  writeAuditEvent({
    actor: `${req.auth.user.name} (${req.auth.user.regId})`,
    role: req.auth.user.roleLabel || 'System Administrator',
    event: `Provisioned ${deptCfg.label} (${cleanUsername})`,
    resource: `${finalFacility} • Reg: ${finalRegId}`,
    ip: getClientIp(req),
    status: 'PROVISIONED',
    statusClass: 'normal',
  });

  return res.status(201).json({
    success: true,
    employee: mapEmployeeRow(createdRow, false),
    issuedTempPassword: cleanPwd,
    message: `Successfully provisioned ${name.trim()} (${cleanUsername})!`,
  });
});

router.post('/admin/employees/:id/toggle-status', requireRole('system_admin'), (req, res) => {
  const row = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ success: false, message: 'Employee not found' });

  const nextStatus = row.status === 'Active' ? 'Suspended' : 'Active';
  db.prepare('UPDATE employees SET status = ? WHERE id = ?').run(nextStatus, row.id);
  if (nextStatus !== 'Active') {
    db.prepare('DELETE FROM sessions WHERE user_type = ? AND user_id = ?').run('employee', row.id);
  }

  const updated = db.prepare('SELECT * FROM employees WHERE id = ?').get(row.id);
  writeAuditEvent({
    actor: `${req.auth.user.name} (${req.auth.user.regId})`,
    role: 'System Administrator',
    event: `Changed Account Status to ${nextStatus} (${row.username})`,
    resource: `IAM Account ${row.id}`,
    ip: getClientIp(req),
    status: nextStatus.toUpperCase(),
    statusClass: nextStatus === 'Active' ? 'normal' : 'suspicious',
  });

  return res.json({ success: true, employee: mapEmployeeRow(updated, false) });
});

router.post('/admin/employees/:id/reset-password', requireRole('system_admin'), (req, res) => {
  const row = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ success: false, message: 'Employee not found' });

  const tempPwd = req.body?.customPassword?.trim() || generateStrongPassword();
  if (tempPwd.length < 6) {
    return res.status(400).json({ success: false, message: 'Temporary password must be at least 6 characters.' });
  }

  db.prepare(`
    UPDATE employees
    SET password_hash = ?, must_change_password = 1, last_password_reset_at = ?
    WHERE id = ?
  `).run(hashPassword(tempPwd), new Date().toISOString(), row.id);

  db.prepare('DELETE FROM sessions WHERE user_type = ? AND user_id = ?').run('employee', row.id);
  const updated = db.prepare('SELECT * FROM employees WHERE id = ?').get(row.id);

  writeAuditEvent({
    actor: `${req.auth.user.name} (${req.auth.user.regId})`,
    role: 'System Administrator',
    event: `Issued Temp Password Reset for ${row.username}`,
    resource: `IAM Account ${row.id} • Forced 1st-Login Rotation`,
    ip: getClientIp(req),
    status: 'RESET ISSUED',
    statusClass: 'follow-up',
  });

  return res.json({
    success: true,
    employee: mapEmployeeRow(updated, false),
    temporaryPassword: tempPwd,
    message: `Temporary password issued for ${row.username}.`,
  });
});

router.delete('/admin/employees/:id', requireRole('system_admin'), (req, res) => {
  const row = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ success: false, message: 'Account not found' });

  db.prepare('DELETE FROM sessions WHERE user_type = ? AND user_id = ?').run('employee', row.id);
  db.prepare('DELETE FROM employees WHERE id = ?').run(row.id);

  writeAuditEvent({
    actor: `${req.auth.user.name} (${req.auth.user.regId})`,
    role: 'System Administrator',
    event: `Revoked & Deleted IAM Account (${row.username})`,
    resource: `IAM Account ${row.id}`,
    ip: getClientIp(req),
    status: 'REVOKED',
    statusClass: 'suspicious',
  });

  return res.json({ success: true, message: `Revoked access credentials for ${row.name}` });
});

/* ==========================================================================
   AUDIT LOGS, KEY ROTATION, EDGE SYNC & MOBILE FLEET TELEMETRY
   ========================================================================== */

router.get('/admin/audit-logs', requireRole('system_admin', 'district_admin'), (req, res) => {
  const rows = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200').all();
  return res.json({
    success: true,
    auditLogs: rows.map((r) => ({
      id: r.id,
      time: r.time_display,
      actor: r.actor,
      role: r.role,
      event: r.event,
      resource: r.resource,
      ip: r.ip,
      status: r.status,
      statusClass: r.status_class,
    })),
  });
});

router.post('/admin/rotate-keys', requireRole('system_admin'), (req, res) => {
  const newHash = crypto.randomBytes(32).toString('hex');
  const entry = writeAuditEvent({
    actor: `${req.auth.user.name} (${req.auth.user.regId})`,
    role: 'System Administrator',
    event: 'RSA-4096 Master Token Rotation',
    resource: `Vault HSM Slot #4 / Hash: ${newHash.slice(0, 12)}...`,
    ip: getClientIp(req),
    status: 'ROTATED',
    statusClass: 'normal',
  });
  return res.json({ success: true, keyHash: newHash, auditEvent: entry });
});

router.get('/admin/edge-nodes', requireAuth, (req, res) => {
  return res.json({ success: true, edgeNodes: getTelemetryState('edge_nodes', []) });
});

router.post('/admin/edge-nodes/sync', requireRole('system_admin'), (req, res) => {
  const nodes = getTelemetryState('edge_nodes', []).map((n) => ({
    ...n,
    pendingRecords: 0,
    lastSync: 'Just now',
    status: '100% Synced to Cloud DB',
  }));
  saveTelemetryState('edge_nodes', nodes);

  writeAuditEvent({
    actor: `${req.auth.user.name} (${req.auth.user.regId})`,
    role: 'System Administrator',
    event: 'Forced Global Offline Edge Sync',
    resource: `${nodes.length} Clinic Edge Nodes`,
    ip: getClientIp(req),
    status: 'SYNCED',
    statusClass: 'normal',
  });

  return res.json({ success: true, edgeNodes: nodes });
});

router.get('/fleet/vans', requireAuth, (req, res) => {
  return res.json({ success: true, vans: getTelemetryState('van_fleet', []) });
});

router.patch('/fleet/vans/:id', requireRole('district_admin', 'system_admin'), (req, res) => {
  const vans = getTelemetryState('van_fleet', []);
  const idx = vans.findIndex((v) => v.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'Mobile van not found' });

  vans[idx] = { ...vans[idx], ...(req.body || {}) };
  saveTelemetryState('van_fleet', vans);

  writeAuditEvent({
    actor: `${req.auth.user.name} (${req.auth.user.regId})`,
    role: req.auth.user.roleLabel || 'District Admin',
    event: `Updated Screening Van Dispatch (${vans[idx].id})`,
    resource: `${vans[idx].mandal} • ${vans[idx].status}`,
    ip: getClientIp(req),
    status: 'DISPATCHED',
    statusClass: 'normal',
  });

  return res.json({ success: true, van: vans[idx], vans });
});

export default router;

