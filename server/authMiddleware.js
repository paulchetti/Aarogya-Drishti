import { reservedCitizen, reservedEmployee } from './identityPolicy.js';
import { synthetic, databasePhotosEnabled } from './runtimeMode.js';
import { stageDatabasePhoto } from './supabasePersistence.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  UPLOADS_DIR,
  mapEmployeeRow,
  mapCitizenRow,
  getAllPatientObjects,
} from './db.js';
import { isSupabaseStorageConfigured, uploadPrivateImage } from './supabaseStorage.js';

const rawSecret = process.env.AUTH_SECRET || 'aarogya-drishti-itda-paderu-dev-secret-2026';

// Invalidate sessions issued under the historical demo policy on production upgrade.
const AUTH_SECRET = synthetic ? rawSecret : crypto.createHmac('sha256', rawSecret).update('production-session-v2').digest();

export function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || '127.0.0.1';
}

function signRawToken(rawId) {
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(rawId).digest('hex').slice(0, 24);
  return `${rawId}.${sig}`;
}

export function verifySignedToken(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [rawId, providedSig] = parts;
  const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(rawId).digest('hex').slice(0, 24);
  if (!/^[a-f0-9]{24}$/.test(providedSig)) return false;
  return crypto.timingSafeEqual(Buffer.from(providedSig), Buffer.from(expectedSig));
}

export function normalizePhoneLast10(phone = '') {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function normalizedLocation(value = '') {
  return String(value || '')
    .toLowerCase()
    .replace(/primary\s+health\s+centre|primary\s+health\s+center|sub-?centre|sub-?center/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function normalizedMandal(value) {
  const name = normalizedLocation(value);
  if (name === 'gudemkothaveedhi') return 'gkveedhi';
  return name === 'chintapalle' ? 'chintapalli' : name;
}

function patientFacility(patient) {
  return patient?.assignedPhc?.name || patient?.assignedPhc?.facility || patient?.phcName || patient?.facility || '';
}

// Facility-level clinical-record policy. Legacy records without a facility are
// deliberately hidden from PHC/ANM users rather than exposing a whole mandal.
export function canAccessPatientRecord(auth, patient) {
  if (!auth || !patient) return false;
  if (auth.userType === 'citizen') {
    return new Set((auth.user?.matchedPatientRecords || []).map((record) => record.id)).has(patient.id);
  }

  const designation = String(auth.designation || auth.session?.designation || auth.user?.designation || '').toLowerCase();
  if (['specialist', 'system_admin'].includes(designation)) return true;
  if (!['phc_officer', 'anm'].includes(designation)) return false;

  const assignedFacility = normalizedLocation(patientFacility(patient));
  const workerFacility = normalizedLocation(auth.user?.facility);
  const assignedMandal = normalizedMandal(patient.mandal);
  const workerMandal = normalizedMandal(auth.user?.mandal);
  return Boolean(assignedFacility && workerFacility && assignedMandal && workerMandal &&
    assignedFacility === workerFacility && assignedMandal === workerMandal);
}

export function filterPatientRecordsForAuth(auth, patients = []) {
  return patients.filter((patient) => canAccessPatientRecord(auth, patient));
}

export function enforcePatientRecordAccess(req, res, patient) {
  if (canAccessPatientRecord(req.auth, patient)) return true;
  res.status(403).json({
    success: false,
    message: 'Access denied. PHC and ANM users may only access records assigned to their own PHC.',
  });
  return false;
}

export function matchesCitizenContact(citizenObj, patient) {
  return Boolean(citizenObj?.id && patient?.citizenAccountId === citizenObj.id);
}

export function hydrateCitizenProfile(citizenObj) {
  if (!citizenObj) return null;
  const matchedRecords = getAllPatientObjects().filter(p=>matchesCitizenContact(citizenObj,p));
  const primaryRecord = matchedRecords[0] || null;
  return {
    ...citizenObj,
    role: 'citizen',
    matchedPatientId: primaryRecord?.id || null,
    abhaId: primaryRecord?.abhaId || citizenObj.abhaId || null,
    mandal: primaryRecord?.mandal || citizenObj.mandal || 'Paderu',
    matchedPatientRecords: matchedRecords,
    primaryPatientRecord: primaryRecord,
  };
}

export function issueServerSession({
  userType,
  userId,
  designation,
  viewMode,
  demoUser = null,
  rememberMe = false,
}) {
  const rawId = `AD-TOK-${crypto.randomBytes(16).toString('hex')}`;
  const token = signRawToken(rawId);
  const ttlMs = rememberMe ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const issuedAt = Date.now();
  const expiresAt = issuedAt + ttlMs;

  db.prepare(`
    INSERT INTO sessions (token, user_type, user_id, designation, view_mode, demo_user_json, remember_me, issued_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    token,
    userType,
    userId,
    designation,
    viewMode,
    demoUser ? JSON.stringify(demoUser) : null,
    rememberMe ? 1 : 0,
    issuedAt,
    expiresAt
  );

  return { token, issuedAt, expiresAt };
}

export function resolveRequestSession(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !verifySignedToken(token)) return null;

  const session = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!session) return null;

  if (Date.now() > session.expires_at) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  if (session.user_type === 'employee') {
    const empRow = db.prepare('SELECT * FROM employees WHERE id = ?').get(session.user_id);
    if (!empRow || reservedEmployee(empRow) || empRow.status !== 'Active' || empRow.must_change_password) {
      return null;
    }
    const emp = mapEmployeeRow(empRow, false);
    return {
      session,
      userType: 'employee',
      designation: emp.designation,
      user: {
        ...emp,
        designation: emp.designation,
        fullName: emp.name,
        roleLabel: emp.role,
        role: emp.designation === 'phc_officer' ? 'doctor' : emp.designation,
      },
    };
  }

  if (session.user_type === 'citizen') {
    const citRow = db.prepare('SELECT * FROM citizens WHERE id = ?').get(session.user_id);
    if (!citRow || reservedCitizen(citRow)) return null;
    return {
      session,
      userType: 'citizen',
      user: hydrateCitizenProfile(mapCitizenRow(citRow)),
    };
  }

  if (synthetic && session.user_type === 'demo' && session.demo_user_json) {
    try {
      const demoUser = JSON.parse(session.demo_user_json);
      return { session, userType: 'demo', user: demoUser };
    } catch {
      return null;
    }
  }

  return null;
}

export function requireAuth(req, res, next) {
  const resolved = resolveRequestSession(req);
  if (!resolved) {
    return res.status(401).json({ success: false, message: 'Authentication required or session expired.' });
  }
  if (resolved.userType === 'demo') {
    return res.status(403).json({ success: false, message: 'Demo sessions cannot access production data.' });
  }
  req.auth = resolved;
  return next();
}

export function requireRole(...allowedDesignations) {
  return (req, res, next) => {
    const resolved = resolveRequestSession(req);
    if (!resolved) {
      return res.status(401).json({ success: false, message: 'Authentication required or session expired.' });
    }
    if (resolved.userType === 'demo') {
      return res.status(403).json({ success: false, message: 'Demo sessions cannot access production data.' });
    }
    req.auth = resolved;
    const d = resolved.user?.designation || resolved.session?.designation;
    if (!allowedDesignations.includes(d)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Requires one of roles: ${allowedDesignations.join(', ')}`,
      });
    }
    return next();
  };
}

/**
 * Return a private URL. The production database path never writes to an upload folder.
 * Passes through existing non-dataURL http(s) or /api/media paths unchanged.
 */
export async function persistImageIfDataUrl(imageInput, { patientId = '', uploadedBy = 'system', batch } = {}) {
  if (!imageInput || typeof imageInput !== 'string') return imageInput;
  if (!/^data:image\//i.test(imageInput)) return imageInput;

  const match = imageInput.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,(.+)$/i);
  if (!match) {
    if (databasePhotosEnabled) throw Object.assign(Error('Invalid photo'),{code:'INVALID_PHOTO'});
    return imageInput;
  }

  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Data = match[2];
  const ext = mimeType === 'image/jpeg' ? 'jpg' : mimeType.split('/')[1]?.replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'png';
  const id = `MED-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const filename = `${id}.${ext}`;
  if (databasePhotosEnabled) {
    await stageDatabasePhoto(db,{id,filename,mimeType,base64:base64Data,patientId,uploadedBy},batch);
    return '/api/media/' + id;
  }
  const filePath = path.resolve(UPLOADS_DIR, filename);

  try {
    const bytes = Buffer.from(base64Data, 'base64');
    const objectKey = `${patientId || 'unassigned'}/${filename}`;
    const storedInSupabase = isSupabaseStorageConfigured()
      ? await uploadPrivateImage({ objectKey, bytes, mimeType })
      : null;
    if (!storedInSupabase) {
      if (!synthetic && !process.env.UPLOADS_DIR) return imageInput;
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, bytes, { flag: 'wx', flush: true });
      if (!fs.readFileSync(filePath).equals(bytes)) throw new Error('Image readback failed.');
    }
    db.prepare(`
      INSERT INTO media_files (id, filename, mime_type, file_path, patient_id, uploaded_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, filename, mimeType, storedInSupabase ? `supabase://${storedInSupabase.bucket}/${storedInSupabase.objectKey}` : filePath, patientId, uploadedBy, new Date().toISOString());
    return `/api/media/${id}`;
  } catch {
    // Storage errors may contain filenames or patient identifiers.
    console.warn('[Media] Could not verify image persistence. Retaining the original inline image.');
    return imageInput;
  }
}
