import crypto from 'node:crypto';
import express from 'express';
import {
  db,
  mapEmployeeRow,
  mapCitizenRow,
  writeAuditEvent,
  getAllPatientObjects,
  savePatientObject,
} from '../db.js';
import {
  getClientIp,
  issueServerSession,
  requireAuth,
  hydrateCitizenProfile,
  normalizePhoneLast10,
} from '../authMiddleware.js';
import { hashStaffPassword as hashPassword, verifyStaffPassword as verifyPassword, reservedEmployee, reservedCitizen } from '../identityPolicy.js';
import { synthetic } from '../runtimeMode.js';
import { relayConfigured, sendChallenge, validChallenge } from '../otpDelivery.js';
import { DEPARTMENT_CONFIGS } from '../../src/services/employeeAuthService.js';

const router = express.Router();

router.use(['/auth/forgot-password', '/citizen/request-otp', '/citizen/verify-otp'], (req, res, next) => {
  if (synthetic || relayConfigured()) return next();
  return res.status(503).json({ success: false, message: 'OTP delivery is not configured.' });
});

function recoveryEnabled(row) {
  if (synthetic) return true;
  // Older accounts can contain automatically generated, unverified addresses.
  return Boolean(row.email && process.env.OTP_RECOVERY_EMPLOYEE_IDS?.split(',').map(s=>s.trim()).includes(row.id));
}

function viewModeForDesignation(designation) {
  switch (designation) {
    case 'specialist':
      return 'specialist_dashboard';
    case 'district_admin':
      return 'district_admin_dashboard';
    case 'collector':
      return 'collector_dashboard';
    case 'system_admin':
      return 'system_admin_dashboard';
    case 'diagnostic_center':
    case 'diagnostic_centre':
      return 'diagnostic_centre_dashboard';
    case 'anm':
      return 'anm_portal';
    case 'citizen':
    case 'patient':
      return 'patient';
    default:
      return 'phc_dashboard';
  }
}

/* ==========================================================================
   EMPLOYEE AUTHENTICATION & PASSWORD LIFECYCLE
   ========================================================================== */

router.post('/auth/login', (req, res) => {
  const { designation = '', username = '', password = '', rememberMe = false } = req.body || {};
  const cleanUsername = String(username).trim().toLowerCase();
  const cleanPassword = String(password).trim();
  const ip = getClientIp(req);

  if (!cleanUsername || !cleanPassword) {
    return res.status(400).json({ success: false, message: 'Username and password are required.' });
  }

  const empRow = db.prepare('SELECT * FROM employees WHERE LOWER(username) = ?').get(cleanUsername);
  if (!empRow || reservedEmployee(empRow)) {
    writeAuditEvent({
      actor: cleanUsername,
      role: designation || 'Unknown',
      event: 'Failed Login Attempt (Unknown Username)',
      resource: 'Employee Auth Portal',
      ip,
      status: 'DENIED',
      statusClass: 'suspicious',
    });
    return res.status(401).json({ success: false, message: `No active account found with username "${cleanUsername}".` });
  }

  if (designation && empRow.designation !== designation) {
    const expected = DEPARTMENT_CONFIGS[empRow.designation]?.label || empRow.role;
    return res.status(400).json({
      success: false,
      message: `This account is registered for "${expected}". Please choose the matching designation.`,
    });
  }

  if (empRow.status !== 'Active') {
    writeAuditEvent({
      actor: empRow.username,
      role: empRow.role,
      event: 'Blocked Login on Suspended Account',
      resource: 'Employee Auth Portal',
      ip,
      status: 'BLOCKED',
      statusClass: 'suspicious',
    });
    return res.status(403).json({
      success: false,
      message: `Account is currently ${empRow.status}. Contact System Administrator.`,
    });
  }

  if (!verifyPassword(cleanPassword, empRow.password_hash)) {
    writeAuditEvent({
      actor: empRow.username,
      role: empRow.role,
      event: 'Failed Login Attempt (Bad Password)',
      resource: 'Employee Auth Portal',
      ip,
      status: 'DENIED',
      statusClass: 'suspicious',
    });
    return res.status(401).json({ success: false, message: 'Incorrect password. Passwords are case-sensitive.' });
  }

  if (empRow.password_hash.startsWith('sha256$') && !empRow.must_change_password) {
    db.prepare('UPDATE employees SET password_hash = ? WHERE id = ?').run(hashPassword(cleanPassword), empRow.id);
  }
  const safeUser = mapEmployeeRow(empRow, false);

  if (empRow.must_change_password) {
    return res.json({
      success: true,
      requirePasswordChange: true,
      message: 'Temporary password verified. Please set a new personal password to continue.',
      user: safeUser,
    });
  }

  db.prepare('UPDATE employees SET last_login = ? WHERE id = ?').run('Just now', empRow.id);
  const viewMode = viewModeForDesignation(empRow.designation);
  const session = issueServerSession({
    userType: 'employee',
    userId: empRow.id,
    designation: empRow.designation,
    viewMode,
    rememberMe: Boolean(rememberMe),
  });

  writeAuditEvent({
    actor: `${empRow.name} (${empRow.reg_id})`,
    role: empRow.role,
    event: `Authenticated Sign-In (${empRow.username})`,
    resource: `${empRow.facility} • ${empRow.mandal}`,
    ip,
    status: 'AUTHORIZED',
    statusClass: 'normal',
  });

  return res.json({
    success: true,
    requirePasswordChange: false,
    token: session.token,
    expiresAt: session.expiresAt,
    viewMode,
    user: {
      ...safeUser,
      lastLogin: 'Just now',
      fullName: safeUser.name,
      roleLabel: safeUser.role,
      role: safeUser.designation === 'phc_officer' ? 'doctor' : safeUser.designation,
    },
  });
});

router.post('/auth/complete-first-login', (req, res) => {
  const { username = '', currentPassword = '', newPassword = '', rememberMe = false } = req.body || {};
  const cleanUsername = String(username).trim().toLowerCase();
  const cleanCur = String(currentPassword).trim();
  const cleanNew = String(newPassword).trim();
  const ip = getClientIp(req);

  if (cleanNew.length < 16) {
    return res.status(400).json({ success: false, message: 'New personal password must be at least 16 characters.' });
  }

  const empRow = db.prepare('SELECT * FROM employees WHERE LOWER(username) = ?').get(cleanUsername);
  if (!empRow || reservedEmployee(empRow) || !empRow.must_change_password || !verifyPassword(cleanCur, empRow.password_hash)) {
    return res.status(401).json({ success: false, message: 'Temporary password verification failed.' });
  }
  if (empRow.status !== 'Active') {
    return res.status(403).json({
      success: false,
      message: `Account is currently ${empRow.status}. Contact System Administrator.`,
    });
  }
  if (verifyPassword(cleanNew, empRow.password_hash)) {
    return res.status(400).json({ success: false, message: 'New password cannot match temporary password.' });
  }

  const nextHash = hashPassword(cleanNew);
  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE employees
    SET password_hash = ?, must_change_password = 0, last_login = ?, last_password_change_at = ?
    WHERE id = ?
  `).run(nextHash, 'Just now', nowIso, empRow.id);

  const updatedRow = db.prepare('SELECT * FROM employees WHERE id = ?').get(empRow.id);
  const safeUser = mapEmployeeRow(updatedRow, false);
  const viewMode = viewModeForDesignation(updatedRow.designation);
  const session = issueServerSession({
    userType: 'employee',
    userId: updatedRow.id,
    designation: updatedRow.designation,
    viewMode,
    rememberMe: Boolean(rememberMe),
  });

  writeAuditEvent({
    actor: `${updatedRow.name} (${updatedRow.reg_id})`,
    role: updatedRow.role,
    event: `First-Login Personal Password Configured`,
    resource: `IAM Account ${updatedRow.username}`,
    ip,
    status: 'UPDATED',
    statusClass: 'normal',
  });

  return res.json({
    success: true,
    token: session.token,
    expiresAt: session.expiresAt,
    viewMode,
    message: 'Personal password updated securely!',
    user: {
      ...safeUser,
      fullName: safeUser.name,
      roleLabel: safeUser.role,
      role: safeUser.designation === 'phc_officer' ? 'doctor' : safeUser.designation,
    },
  });
});

router.post('/auth/change-password', requireAuth, (req, res) => {
  if (req.auth.userType !== 'employee') {
    return res.status(403).json({ success: false, message: 'Employee session required.' });
  }
  const { currentPassword = '', newPassword = '' } = req.body || {};
  const cleanCur = String(currentPassword).trim();
  const cleanNew = String(newPassword).trim();

  if (cleanNew.length < 16) {
    return res.status(400).json({ success: false, message: 'New password must be at least 16 characters.' });
  }

  const empRow = db.prepare('SELECT * FROM employees WHERE id = ?').get(req.auth.user.id);
  if (!empRow || !verifyPassword(cleanCur, empRow.password_hash)) {
    return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
  }
  if (verifyPassword(cleanNew, empRow.password_hash)) {
    return res.status(400).json({ success: false, message: 'New password cannot match current password.' });
  }

  db.prepare(`
    UPDATE employees
    SET password_hash = ?, must_change_password = 0, last_password_change_at = ?
    WHERE id = ?
  `).run(hashPassword(cleanNew), new Date().toISOString(), empRow.id);

  if (req.auth?.session?.token) {
    db.prepare('DELETE FROM sessions WHERE user_type = ? AND user_id = ? AND token != ?').run(
      'employee',
      empRow.id,
      req.auth.session.token
    );
  }

  writeAuditEvent({
    actor: `${empRow.name} (${empRow.reg_id})`,
    role: empRow.role,
    event: 'Self-Service Password Updated',
    resource: `IAM Account ${empRow.username}`,
    ip: getClientIp(req),
    status: 'UPDATED',
    statusClass: 'normal',
  });

  return res.json({ success: true, message: 'Password updated.' });
});

router.put('/auth/profile/avatar', requireAuth, (req, res) => {
  const avatar = String(req.body?.avatar || '');
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(avatar) || avatar.length > 1_400_000) {
    return res.status(400).json({ success: false, message: 'Upload a JPG, PNG, or WebP profile image smaller than 1 MB.' });
  }
  const userId = String(req.auth.user?.id || '');
  if (req.auth.userType === 'citizen') {
    db.prepare('UPDATE citizens SET avatar = ? WHERE id = ?').run(avatar, userId);
    getAllPatientObjects().forEach((patient) => {
      if (patient.citizenAccountId === userId) {
        savePatientObject({ ...patient, avatar });
      }
    });
  } else {
    db.prepare('UPDATE employees SET avatar = ? WHERE id = ?').run(avatar, userId);
  }
  writeAuditEvent({ actor: req.auth.user?.name || 'User', role: req.auth.user?.role || req.auth.userType, event: 'Updated Profile Photo', resource: userId, ip: getClientIp(req) });
  return res.json({ success: true, avatar });
});

router.post('/auth/forgot-password/request', async (req, res) => {
  const { identifier = '' } = req.body || {};
  const q = String(identifier).trim().toLowerCase();
  if (!q) {
    return res.status(400).json({ success: false, message: 'Enter departmental username or email.' });
  }

  const empRow = db
    .prepare('SELECT * FROM employees WHERE LOWER(username) = ? OR LOWER(email) = ?')
    .get(q, q);
  if (!empRow || reservedEmployee(empRow)) {
    return res.status(404).json({ success: false, message: `No employee account found matching "${identifier}".` });
  }
  if (empRow.status !== 'Active') {
    return res.status(403).json({ success: false, message: `Account is currently ${empRow.status}.` });
  }

  if (!recoveryEnabled(empRow)) return res.status(403).json({success:false, message:'Contact your administrator for a password reset.'});
  const deliveryEmail = empRow.email || empRow.username + '@aarogyadrishti.in';
  const challenge = await sendChallenge(db, {key:'emp:' + empRow.username, email:deliveryEmail,
    kind:'employee_recovery', payload:{employeeId:empRow.id}});
  if (!challenge) return res.status(503).json({success:false, message:'Could not send the recovery code.'});
  return res.json({
    success: true,
    employeeId: empRow.id,
    employeeName: empRow.name,
    username: empRow.username,
    designation: empRow.designation,
    deliveryEmail,
    ...challenge,
    message: `6-digit recovery verification code generated for ${deliveryEmail}.`,
  });
});

router.post('/auth/forgot-password/verify', (req, res) => {
  const { identifier = '', otp = '', newPassword = '' } = req.body || {};
  const q = String(identifier).trim().toLowerCase();
  const cleanOtp = String(otp).trim();
  const cleanNew = String(newPassword).trim();

  if (cleanOtp.length !== 6) {
    return res.status(400).json({ success: false, message: 'Enter the 6-digit recovery code.' });
  }
  if (cleanNew.length < 16) {
    return res.status(400).json({ success: false, message: 'New password must be at least 16 characters.' });
  }

  const empRow = db
    .prepare('SELECT * FROM employees WHERE LOWER(username) = ? OR LOWER(email) = ?')
    .get(q, q);
  if (!empRow || reservedEmployee(empRow)) {
    return res.status(404).json({ success: false, message: 'Matching employee account not found.' });
  }

  if (!recoveryEnabled(empRow) || empRow.status !== 'Active') return res.status(403).json({success:false, message:'Contact your administrator for a password reset.'});
  const challengeKey = `emp:${empRow.username}`;
  const challenge = db.prepare('SELECT * FROM otp_challenges WHERE key = ?').get(challengeKey);
  if (!challenge || Date.now() > challenge.expires_at) {
    return res.status(400).json({ success: false, message: 'Recovery code expired or not found. Request a new code.' });
  }

  if (JSON.parse(challenge.payload_json).employeeId !== empRow.id || (!synthetic && challenge.email !== empRow.email) || !validChallenge(db, challenge, cleanOtp)) {
    return res.status(400).json({ success: false, message: 'Invalid 6-digit recovery code.' });
  }

  db.prepare(`
    UPDATE employees
    SET password_hash = ?, must_change_password = 0, last_password_change_at = ?
    WHERE id = ?
  `).run(hashPassword(cleanNew), new Date().toISOString(), empRow.id);

  db.prepare('DELETE FROM sessions WHERE user_type = ? AND user_id = ?').run('employee', empRow.id);

  db.prepare('DELETE FROM otp_challenges WHERE key = ?').run(challengeKey);

  writeAuditEvent({
    actor: `${empRow.name} (${empRow.reg_id})`,
    role: empRow.role,
    event: 'Completed Password Recovery Verification',
    resource: `IAM Account ${empRow.username}`,
    ip: getClientIp(req),
    status: 'RECOVERED',
    statusClass: 'normal',
  });

  return res.json({
    success: true,
    employee: mapEmployeeRow(empRow, false),
    message: `Password reset verified! You can now sign in as ${empRow.username}.`,
  });
});

router.get('/auth/session', requireAuth, (req, res) => {
  return res.json({
    success: true,
    userType: req.auth.userType,
    viewMode: req.auth.session.view_mode,
    user: req.auth.user,
  });
});

router.post('/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (token) {
    const ses = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
    if (ses) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      writeAuditEvent({
        actor: ses.user_id,
        role: ses.designation,
        event: 'User Logged Out',
        resource: 'Session Token Revoked',
        ip: getClientIp(req),
        status: 'LOGGED OUT',
        statusClass: 'normal',
      });
    }
  }
  return res.json({ success: true });
});

router.post('/auth/demo-session', (req, res) => {
  if (!synthetic) {
    return res.status(403).json({ success: false, message: 'Quick demo sessions are disabled in production.' });
  }
  if (req.headers['x-demo-mode'] !== 'true') {
    return res.status(403).json({ success: false, message: 'Demo mode header is required.' });
  }
  const { demoUser, viewMode } = req.body || {};
  if (!demoUser || !viewMode) {
    return res.status(400).json({ success: false, message: 'Invalid demo session payload.' });
  }
  const session = issueServerSession({
    userType: 'demo',
    userId: demoUser.id || 'DEMO-USER',
    designation: demoUser.designation || demoUser.role || 'doctor',
    viewMode,
    demoUser,
    rememberMe: false,
  });
  return res.json({ success: true, token: session.token, user: demoUser, viewMode });
});

/* ==========================================================================
   CITIZEN / PATIENT AUTHENTICATION & RECORD LINKING
   ========================================================================== */

router.post('/citizen/request-otp', async (req, res) => {
  const { isOtpMode = false, name = '', email = '', phone = '', mandal = 'Paderu' } = req.body || {};
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanName = String(name).trim();
  const cleanPhone = String(phone).trim();

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
  }

  const existing = db.prepare('SELECT * FROM citizens WHERE LOWER(email) = ?').get(cleanEmail);

  if (reservedCitizen(existing || {email:cleanEmail})) return res.status(403).json({success:false, message:'Demo accounts are disabled.'});
  if (isOtpMode) {
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: `No registered citizen found for "${cleanEmail}". Create an account first.`,
      });
    }
  } else {
    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Please enter your full name.' });
    }
    if (normalizePhoneLast10(cleanPhone).length < 10) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 10-digit mobile number.' });
    }
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `An account for "${cleanEmail}" already exists. Switch to "Sign in with OTP".`,
      });
    }
  }

  const challenge = await sendChallenge(db, {key:'cit:' + cleanEmail, email:cleanEmail, kind:'citizen_login',
    payload:isOtpMode ? {isOtpMode:true, citizenId:existing.id} :
      {isOtpMode:false, name:cleanName, email:cleanEmail, phone:cleanPhone, mandal}});
  if (!challenge) return res.status(503).json({success:false, message:'Could not send the verification code.'});
  return res.json({
    success: true,
    email: cleanEmail,
    ...challenge,
    message: `6-digit verification code generated for ${cleanEmail}.`,
  });
});

router.post('/citizen/verify-otp', (req, res) => {
  const { email = '', otp = '' } = req.body || {};
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanOtp = String(otp).trim();

  if (cleanOtp.length !== 6) {
    return res.status(400).json({ success: false, message: 'Please enter the 6-digit verification code.' });
  }

  const key = `cit:${cleanEmail}`;
  const challenge = db.prepare('SELECT * FROM otp_challenges WHERE key = ?').get(key);
  if (!challenge || Date.now() > challenge.expires_at) {
    return res.status(400).json({ success: false, message: 'Verification code expired or not found. Please request again.' });
  }

  if (!validChallenge(db, challenge, cleanOtp)) {
    return res.status(400).json({ success: false, message: 'Invalid 6-digit verification code.' });
  }

  const payload = JSON.parse(challenge.payload_json || '{}');
  let citizenRow = null;

  if (payload.isOtpMode) {
    citizenRow = db.prepare('SELECT * FROM citizens WHERE LOWER(email) = ?').get(cleanEmail);
    if (!citizenRow || reservedCitizen(citizenRow) || citizenRow.id !== payload.citizenId) {
      return res.status(404).json({ success: false, message: 'Citizen profile not found.' });
    }
    db.prepare('UPDATE citizens SET last_login = ? WHERE id = ?').run('Just now', citizenRow.id);
    citizenRow = db.prepare('SELECT * FROM citizens WHERE id = ?').get(citizenRow.id);
  } else {
    const citId = `CIT-${crypto.randomUUID()}`;
    const abhaId = null;
    const avatar = '';

    db.prepare(`
      INSERT INTO citizens (id, name, email, phone, mandal, abha_id, avatar, created_at, last_login)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(citId, payload.name, cleanEmail, payload.phone, payload.mandal || 'Paderu', abhaId, avatar, new Date().toISOString(), 'Just now');
    citizenRow = db.prepare('SELECT * FROM citizens WHERE id = ?').get(citId);
  }

  db.prepare('DELETE FROM otp_challenges WHERE key = ?').run(key);
  const hydratedCitizen = hydrateCitizenProfile(mapCitizenRow(citizenRow));

  const session = issueServerSession({
    userType: 'citizen',
    userId: hydratedCitizen.id,
    designation: 'citizen',
    viewMode: 'patient',
    rememberMe: true,
  });

  writeAuditEvent({
    actor: hydratedCitizen.name,
    role: 'Citizen / Patient',
    event: `Citizen Sign-In (${cleanEmail})`,
    resource: hydratedCitizen.matchedPatientId ? `Linked Patient Record ${hydratedCitizen.matchedPatientId}` : 'Citizen Portal',
    ip: getClientIp(req),
    status: 'VERIFIED',
    statusClass: 'normal',
  });

  return res.json({
    success: true,
    token: session.token,
    expiresAt: session.expiresAt,
    viewMode: 'patient',
    citizen: hydratedCitizen,
    matchedCount: hydratedCitizen.matchedPatientRecords?.length || 0,
    message: `Verified! Welcome ${hydratedCitizen.name}.`,
  });
});

export default router;