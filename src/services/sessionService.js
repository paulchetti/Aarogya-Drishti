/**
 * Aarogya Drishti - Persistent Auth Session, Backend Token Sync, Demo Mode & Clinician E-Signature Context
 */
import { generateSalt } from './cryptoHash.js';
import { getEmployeeById } from './employeeAuthService.js';
import { getCitizenById } from './citizenAuthService.js';
import { isDistrictRole } from '../../shared/districtAccess.js';
import {
  apiRequest,
  getAuthToken,
  setAuthToken,
  clearAuthToken,
  setSessionVerificationStatus,
} from './apiClient.js';

const SESSION_KEY = 'aarogya_active_session_v2';
const DEMO_MODE_KEY = 'aarogya_demo_mode_v2';

let memorySession = null;
let memoryDemoMode = false;

function verifiedStatus(userType, designation) {
  if (userType === 'demo') return 'demo';
  return isDistrictRole(designation) ? 'district' : 'verified';
}

export function designationToViewMode(designation) {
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
    case 'phc_officer':
    case 'doctor':
    default:
      return 'phc_dashboard';
  }
}

export function saveSession({
  userType,
  userId,
  designation,
  viewMode,
  rememberMe = false,
  demoUserOverride = null,
  serverToken = null,
}) {
  if (serverToken) {
    setAuthToken(serverToken, rememberMe);
  } else {
    clearAuthToken();
  }
  setSessionVerificationStatus(serverToken || userType === 'demo' ? verifiedStatus(userType, designation) : 'unverified', userId);

  const ttlMs = rememberMe ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const payload = {
    token: serverToken || `AD-SES-${generateSalt(12)}`,
    userType,
    userId,
    designation,
    viewMode: viewMode || designationToViewMode(designation),
    rememberMe: Boolean(rememberMe),
    demoUserOverride,
    issuedAt: Date.now(),
    expiresAt: Date.now() + ttlMs,
  };

  memorySession = payload;

  try {
    if (typeof window !== 'undefined') {
      window.localStorage?.removeItem(SESSION_KEY);
      window.sessionStorage?.removeItem(SESSION_KEY);
      const storage = rememberMe ? window.localStorage : window.sessionStorage;
      storage?.setItem(SESSION_KEY, JSON.stringify(payload));
      window.dispatchEvent(new CustomEvent('aarogya_session_updated', { detail: payload }));
    }
  } catch (e) {
    // ignore
  }
  return payload;
}

export function getStoredSession() {
  try {
    if (typeof window !== 'undefined') {
      const raw = window.sessionStorage?.getItem(SESSION_KEY) || window.localStorage?.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.expiresAt && parsed.expiresAt > Date.now()) {
          return parsed;
        }
        clearSession(false);
        return null;
      }
    }
  } catch (e) {
    // ignore
  }
  if (memorySession && memorySession.expiresAt > Date.now()) {
    return memorySession;
  }
  return null;
}

export function clearSession(notifyServer = true) {
  if (notifyServer && getAuthToken()) {
    apiRequest('/auth/logout', { method: 'POST' }).catch(() => {});
  }
  clearAuthToken();
  setSessionVerificationStatus('unverified');
  memorySession = null;
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage?.removeItem(SESSION_KEY);
      window.localStorage?.removeItem(SESSION_KEY);
      window.dispatchEvent(new CustomEvent('aarogya_session_updated', { detail: null }));
    }
  } catch (e) {
    // ignore
  }
}

/**
 * Re-hydrate cached user immediately on mount (followed by async server verification).
 */
export function restoreActiveSession() {
  const ses = getStoredSession();
  if (!ses) return null;
  setSessionVerificationStatus(
    ses.userType === 'demo' && getDemoMode() ? 'demo' : 'checking',
    ses.userId
  );

  if (ses.userType === 'employee') {
    const emp = getEmployeeById(ses.userId);
    if (!emp || emp.status !== 'Active' || emp.mustChangePassword) {
      // Allow server check if user was provisioned on another device before clearing
      if (!getAuthToken()) {
        clearSession(false);
        return null;
      }
      return {
        user: { id: ses.userId, designation: ses.designation, role: ses.designation, name: 'Loading Clinician...' },
        viewMode: ses.viewMode || designationToViewMode(ses.designation),
        sessionToken: ses.token,
      };
    }
    return {
      user: {
        ...emp,
        fullName: emp.name,
        roleLabel: emp.role,
        role: emp.designation === 'phc_officer' ? 'doctor' : emp.designation,
      },
      viewMode: ses.viewMode || designationToViewMode(emp.designation),
      sessionToken: ses.token,
    };
  }

  if (ses.userType === 'citizen') {
    const cit = getCitizenById(ses.userId);
    if (!cit && !getAuthToken()) {
      clearSession(false);
      return null;
    }
    return {
      user: cit || { id: ses.userId, role: 'citizen', name: 'Citizen User' },
      viewMode: 'patient',
      sessionToken: ses.token,
    };
  }

  if (ses.userType === 'demo' && getDemoMode() && ses.demoUserOverride) {
    return {
      user: ses.demoUserOverride,
      viewMode: ses.viewMode,
      sessionToken: ses.token,
    };
  }

  clearSession(false);
  return null;
}

/**
 * Validate active session against the real backend SQLite session store.
 */
export async function verifySessionWithServer() {
  const token = getAuthToken();
  if (!token) {
    clearSession(false);
    return { valid: false, reason: 'no_token' };
  }

  const res = await apiRequest('/auth/session');
  if (res.networkOffline) {
    clearSession(false);
    return { valid: false, reason: 'server_unreachable' };
  }
  if (!res.ok || !res.data?.success) {
    clearSession(false);
    return { valid: false, reason: 'invalid_or_revoked' };
  }
  setSessionVerificationStatus(
    verifiedStatus(res.data.userType, res.data.user?.designation),
    res.data.user?.id || getStoredSession()?.userId || ''
  );
  return {
    valid: true,
    user: res.data.user,
    viewMode: res.data.viewMode,
    userType: res.data.userType,
  };
}

export async function createDemoServerSession(demoUser, viewMode) {
  const res = await apiRequest('/auth/demo-session', {
    method: 'POST',
    headers: { 'x-demo-mode': 'true' },
    body: { demoUser, viewMode },
  });
  if (res.ok && res.data?.token) {
    return res.data.token;
  }
  return null;
}

export function getDemoMode() {
  if (import.meta.env?.PROD && import.meta.env?.VITE_SYNTHETIC_TRIAL !== '1') return false;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(DEMO_MODE_KEY) === 'true';
    }
  } catch (e) {
    // ignore
  }
  return memoryDemoMode;
}

export function setDemoMode(enabled) {
  memoryDemoMode = Boolean(enabled);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DEMO_MODE_KEY, enabled ? 'true' : 'false');
      window.dispatchEvent(new CustomEvent('aarogya_demo_mode_updated', { detail: Boolean(enabled) }));
    }
  } catch (e) {
    // ignore
  }
  return Boolean(enabled);
}

/**
 * Resolve active clinician details for e-signatures in clinical notes, referrals, & prescriptions.
 */
export function getActiveClinicianContext(explicitUser = null) {
  if (explicitUser && explicitUser.name) {
    return {
      name: explicitUser.name,
      role: explicitUser.roleLabel || explicitUser.role || 'Clinician',
      designation: explicitUser.designation || explicitUser.role || 'phc_officer',
      regId: explicitUser.regId || 'APMC-REG-ACTIVE',
      facility: explicitUser.facility || 'ITDA Health Facility',
      mandal: explicitUser.mandal || 'Paderu',
      email: explicitUser.email || '',
      avatar: explicitUser.avatar || '',
    };
  }

  const restored = restoreActiveSession();
  if (restored?.user) {
    const u = restored.user;
    return {
      name: u.name,
      role: u.roleLabel || u.role || 'Clinician',
      designation: u.designation || u.role || 'phc_officer',
      regId: u.regId || u.abhaId || 'APMC-REG-ACTIVE',
      facility: u.facility || 'ITDA Health Facility',
      mandal: u.mandal || 'Paderu',
      email: u.email || '',
      avatar: u.avatar || '',
    };
  }

  return {
    name: 'Duty Medical Officer',
    role: 'PHC Medical Officer',
    designation: 'phc_officer',
    regId: 'APMC-VERIFIED',
    facility: 'ITDA Paderu PHC',
    mandal: 'Paderu',
    email: '',
    avatar: '',
  };
}

export function formatClinicianSignature(explicitUser = null) {
  const ctx = getActiveClinicianContext(explicitUser);
  const regPart = ctx.regId ? `${ctx.regId}` : 'VERIFIED';
  const facilityPart = ctx.facility ? ` • ${ctx.facility}` : '';
  return `${ctx.name} (${regPart}${facilityPart})`;
}
