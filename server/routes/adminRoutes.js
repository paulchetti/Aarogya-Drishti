import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRecoveryPoint, getAsrStatus, getSupabasePersistenceStatus } from '../supabasePersistence.js';
import express from 'express';
import {
  db,
  sqlite,
  DB_PATH,
  mapEmployeeRow,
  writeAuditEvent,
  getTelemetryState,
  saveTelemetryState,
} from '../db.js';
import { getClientIp, requireAuth, requireRole } from '../authMiddleware.js';
import { hashStaffPassword as hashPassword, reservedEmployee } from '../identityPolicy.js';
import { synthetic } from '../runtimeMode.js';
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
    employees: rows.filter(r=>!reservedEmployee(r)).map((r) => mapEmployeeRow(r, false)),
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
  if (synthetic && (!password || password.trim().length < 16)) {
    return res.status(400).json({ success: false, message: 'Temporary password must be at least 16 characters.' });
  }

  const cleanUsername = username.trim().toLowerCase();
  if (reservedEmployee({username:cleanUsername})) return res.status(400).json({success:false, message:'Choose a unique non-demo staff username.'});
  const validation = validateUsernameFormat(designation, cleanUsername);
  if (!validation.isValid) {
    return res.status(400).json({ success: false, message: validation.message });
  }

  const existing = db.prepare('SELECT * FROM employees WHERE LOWER(username) = ?').get(cleanUsername);
  if (existing?.status === 'Pending') {
    if (existing.designation !== designation || existing.facility !== facility || existing.mandal !== mandal ||
        name.trim() === existing.name || existing.password_hash !== '!') {
      return res.status(409).json({success:false, message:'Enter the assigned staff name and retain the original PHC, mandal and role.'});
    }
  } else if (existing) {
    return res.status(409).json({
      success: false,
      message: `Username "${cleanUsername}" is already assigned to ${existing.name} (${existing.role}).`,
    });
  }

  const deptCfg = DEPARTMENT_CONFIGS[designation];
  const newId = existing?.id ?? ('EMP-' + crypto.randomUUID());
  // Production never accepts a reusable password chosen by the provisioning client.
  const cleanPwd = synthetic ? password.trim() : generateStrongPassword();
  const passwordHash = hashPassword(cleanPwd);
  const finalFacility = facility?.trim() || `${mandal} ${deptCfg.defaultFacilitySuffix}`;
  const finalRegId = regId?.trim() || '';
  const finalPhone = phone?.trim() || '';
  const finalEmail = email?.trim() || '';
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

  if (existing) {
    const updated = db.prepare(`UPDATE employees SET name=?, role=?, password_hash=?, must_change_password=1,
      reg_id=?, phone=?, email=?, status='Active' WHERE id=? AND status='Pending'`)
      .run(name.trim(), deptCfg.label, passwordHash, finalRegId, finalPhone, finalEmail, newId);
    if (!updated.changes) return res.status(409).json({success:false,message:'Assignment already changed.'});
  } else db.prepare(`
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
    (!synthetic || mustChangePassword) ? 1 : 0,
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

  res.set('Cache-Control', 'no-store');
  return res.status(201).json({
    success: true,
    employee: mapEmployeeRow(createdRow, false),
    issuedTempPassword: cleanPwd,
    message: `Successfully provisioned ${name.trim()} (${cleanUsername})!`,
  });
});

router.post('/admin/employees/:id/toggle-status', requireRole('system_admin'), (req, res) => {
  const row = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.params.id);
  if (!row || reservedEmployee(row)) return res.status(404).json({ success: false, message: 'Employee not found' });

  if (row.status === 'Pending') return res.status(409).json({success:false,message:'Assign a staff member first.'});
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
  if (!row || reservedEmployee(row)) return res.status(404).json({ success: false, message: 'Employee not found' });

  if (row.status === 'Pending') return res.status(409).json({success:false,message:'Assign a staff member first.'});
  const tempPwd = (synthetic && req.body?.customPassword?.trim()) || generateStrongPassword();
  if (tempPwd.length < 16) {
    return res.status(400).json({ success: false, message: 'Temporary password must be at least 16 characters.' });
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

  res.set('Cache-Control', 'no-store');
  return res.json({
    success: true,
    employee: mapEmployeeRow(updated, false),
    issuedTempPassword: tempPwd,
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

router.get('/admin/system-state', requireRole('system_admin', 'district_admin'), async (req, res) => {
  const lastBackup = getTelemetryState('last_backup', null);
  const lastBenchmark = getTelemetryState('last_benchmark', null);
  const dbSizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
  const asr = req.auth.designation === 'system_admin' ? await getAsrStatus(sqlite).catch(() => null) : null;

  return res.json({
    success: true,
    persistence: getSupabasePersistenceStatus(),
    asr,
    lastBackup: lastBackup?.fileName?.startsWith('archive:') ? lastBackup : null,
    lastBenchmark,
    dbSizeKb: Math.round((dbSizeBytes / 1024) * 10) / 10,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    activeSessions: db.prepare('SELECT COUNT(*) AS cnt FROM sessions').get().cnt,
    auditCount: db.prepare('SELECT COUNT(*) AS cnt FROM audit_logs').get().cnt,
  });
});

router.post('/admin/backups', requireRole('system_admin'), async (req, res) => {
  let backupMeta;
  try {
    backupMeta = { ...await createRecoveryPoint(sqlite), createdBy: req.auth.user.name };
  } catch {
    return res.status(503).json({ success: false, message: 'No confirmed database recovery point.' });
  }
  saveTelemetryState('last_backup', backupMeta);

  writeAuditEvent({
    actor: `${req.auth.user.name} (${req.auth.user.regId})`,
    role: 'System Administrator',
    event: `Created database recovery point (${backupMeta.fileName})`,
    resource: `${backupMeta.counts.patients} Patients • ${backupMeta.sizeKb} KB`,
    ip: getClientIp(req),
    status: 'BACKED UP',
    statusClass: 'normal',
  });

  return res.json({ success: true, backup: backupMeta });
});

router.post('/admin/ai-benchmark', requireRole('system_admin'), (req, res) => {
  const startNs = process.hrtime.bigint();
  const ptCnt = db.prepare('SELECT COUNT(*) AS cnt FROM patients').get().cnt;
  const docCnt = db.prepare('SELECT COUNT(*) AS cnt FROM ehr_documents').get().cnt;
  const dbQueryMs = Math.max(1, Math.round(Number(process.hrtime.bigint() - startNs) / 1e5) / 10);
  const memMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
  const geminiReady = Boolean(process.env.GEMINI_API_KEY);

  const benchmark = {
    runAt: new Date().toISOString(),
    runBy: req.auth.user.name,
    sqliteLatencyMs: dbQueryMs,
    geminiProxyConfigured: geminiReady,
    primaryModel: geminiReady ? 'Online AI (configured)' : 'Not configured',
    rssMemoryMb: memMb,
    recordsIndexed: ptCnt + docCnt,
  };
  saveTelemetryState('last_benchmark', benchmark);

  writeAuditEvent({
    actor: `${req.auth.user.name} (${req.auth.user.regId})`,
    role: 'System Administrator',
    event: `Executed System Diagnostics & AI Benchmark`,
    resource: `SQLite ${dbQueryMs}ms • Memory ${memMb} MB • Online AI ${geminiReady ? 'Ready' : 'Offline'}`,
    ip: getClientIp(req),
    status: 'BENCHMARKED',
    statusClass: 'normal',
  });

  return res.json({ success: true, benchmark });
});

router.get('/admin/edge-nodes', requireRole('district_admin', 'system_admin', 'phc_officer', 'specialist', 'anm'), (req, res) => {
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

router.get('/fleet/vans', requireRole('district_admin', 'system_admin', 'phc_officer', 'specialist', 'anm'), (req, res) => {
  return res.json({ success: true, vans: getTelemetryState('van_fleet', []) });
});

router.patch('/fleet/vans/:id', requireRole('district_admin', 'system_admin'), (req, res) => {
  const vans = getTelemetryState('van_fleet', []);
  const idx = vans.findIndex((v) => v.id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'Mobile van not found' });

  const body = req.body || {};
  const allowedUpdates = {};
  ['status', 'mandal', 'driver', 'location', 'screenedToday', 'nextCamp', 'notes', 'lastDispatch'].forEach((k) => {
    if (body[k] !== undefined) allowedUpdates[k] = body[k];
  });
  vans[idx] = { ...vans[idx], ...allowedUpdates, updatedAt: new Date().toISOString() };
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
