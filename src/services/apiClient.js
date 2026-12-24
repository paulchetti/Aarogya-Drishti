/**
 * Aarogya Drishti - Unified HTTP Client for Backend REST API + Offline Detection
 */
import { districtRouteAllowed } from '../../shared/districtAccess.js';
import { prepareHostedServer, noteServerResponse } from './serverWake.js';
const TOKEN_KEY = 'aarogya_api_token_v2';
let memoryToken = '';
let sessionVerification = { status: 'unverified', userId: '' };
// District accounts are authenticated but cannot use patient caches or flush clinical writes.
const VERIFICATION_STATUSES = new Set(['unverified', 'checking', 'verified', 'district', 'demo']);

export function setSessionVerificationStatus(status, userId = '') {
  if (!VERIFICATION_STATUSES.has(status)) {
    throw new Error(`Unknown session verification status: ${status}`);
  }
  if (sessionVerification.status === 'verified' &&
      (status !== 'verified' || sessionVerification.userId !== userId) && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('aarogya_clear_patient_cache'));
  }
  sessionVerification = { status, userId: userId || '' };
}

export function getSessionVerificationStatus() {
  return { ...sessionVerification };
}

export function canPerformClinicalWrites() {
  return sessionVerification.status === 'verified';
}

export function canAccessProtectedClinicalData() {
  return sessionVerification.status === 'verified';
}

function isProtectedClinicalPath(path) {
  const cleanPath = path.startsWith('/api') ? path : `/api${path.startsWith('/') ? '' : '/'}${path}`;
  return ['/patients', '/workflow', '/calls', '/media', '/ai', '/analytics', '/admin', '/fleet'].some(
    (prefix) => cleanPath === `/api${prefix}` || cleanPath.startsWith(`/api${prefix}/`)
  );
}

function isDemoBootstrapPath(path) {
  return path.startsWith('/api/auth/') || path.startsWith('/api/citizen/');
}

export function invalidateSessionVerification() {
  setSessionVerificationStatus('unverified');
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aarogya_auth_verification_lost'));
  }
}

const API_BASE =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/$/, '')
    : '';

export function resolveMediaUrl(url) {
  if (!url || typeof url !== 'string') return url;
  if (url.startsWith('/api/') && API_BASE) {
    return `${API_BASE}${url}`;
  }
  return url;
}

export function getAuthToken() {
  if (typeof window !== 'undefined') {
    return (
      window.sessionStorage?.getItem(TOKEN_KEY) ||
      window.localStorage?.getItem(TOKEN_KEY) ||
      memoryToken ||
      ''
    );
  }
  return memoryToken || '';
}

export function setAuthToken(token, rememberMe = false) {
  memoryToken = token || '';
  if (typeof window !== 'undefined') {
    window.sessionStorage?.removeItem(TOKEN_KEY);
    window.localStorage?.removeItem(TOKEN_KEY);
    if (token) {
      const store = rememberMe ? window.localStorage : window.sessionStorage;
      store?.setItem(TOKEN_KEY, token);
    }
  }
}

export function clearAuthToken() {
  memoryToken = '';
  setSessionVerificationStatus('unverified');
  if (typeof window !== 'undefined') {
    window.sessionStorage?.removeItem(TOKEN_KEY);
    window.localStorage?.removeItem(TOKEN_KEY);
  }
}

export async function apiRequest(path, { method = 'GET', body = null, headers = {}, timeoutMs = 0 } = {}) {
  const cleanPath = path.startsWith('/api') ? path : `/api${path.startsWith('/') ? '' : '/'}${path}`;
  if (sessionVerification.status === 'district' && !districtRouteAllowed(method.toUpperCase(), cleanPath.slice(4).split('?')[0])) {
    return { ok: false, status: 403, blocked: true, networkOffline: false,
      data: { success: false, message: 'District access is limited to summaries and ANM messages.' } };
  }
  const demoDataRequest =
    sessionVerification.status === 'demo' &&
    cleanPath.startsWith('/api/') &&
    !isDemoBootstrapPath(cleanPath);
  if (demoDataRequest || (isProtectedClinicalPath(cleanPath) && sessionVerification.status !== 'verified')) {
    return {
      ok: false,
      status: 401,
      data: {
        success: false,
        message: demoDataRequest
          ? 'Demo sessions cannot access production data.'
          : 'A server-verified session is required for clinical data access.',
      },
      networkOffline: false,
      blocked: true,
    };
  }
  const url = `${API_BASE}${cleanPath}`;
  const token = getAuthToken();

  if (cleanPath === '/api/auth/login' || cleanPath === '/api/patients') {
    const session = sessionVerification;
    await prepareHostedServer();
    if (session !== sessionVerification || token !== getAuthToken()) {
      return { ok: false, status: 401, blocked: true, networkOffline: false };
    }
  }
  const finalHeaders = { ...headers };
  if (token) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }
  if (body !== null && !finalHeaders['Content-Type']) {
    finalHeaders['Content-Type'] = 'application/json';
  }

  let controller = null;
  let timerId = null;
  let didTimeout = false;
  if (timeoutMs > 0 && typeof AbortController !== 'undefined') {
    controller = new AbortController();
    timerId = setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, timeoutMs);
  }

  try {
    const fetchOptions = {
      method,
      headers: finalHeaders,
      body: body !== null ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    };
    if (controller) {
      fetchOptions.signal = controller.signal;
    }
    const response = await fetch(url, fetchOptions);
    if (response.ok) noteServerResponse();

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : null;

    if (response.status === 401 && !cleanPath.includes('/auth/')) {
      invalidateSessionVerification();
    }

    return {
      ok: response.ok,
      status: response.status,
      data,
      networkOffline: false,
    };
  } catch (err) {
    if (didTimeout || err?.name === 'AbortError' || err?.name === 'TimeoutError') {
      return {
        ok: false,
        status: 504,
        data: {
          success: false,
          code: 'AI_TIMEOUT',
          message: 'The request timed out. Please try again.',
        },
        timedOut: true,
        networkOffline: false,
        errorMessage: 'The request timed out.',
      };
    }
    return {
      ok: false,
      status: 0,
      data: null,
      networkOffline: true,
      errorMessage: err.message,
    };
  } finally {
    if (timerId !== null) clearTimeout(timerId);
  }
}
