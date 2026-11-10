/**
 * Aarogya Drishti - Unified HTTP Client for Backend REST API + Offline Detection
 */
const TOKEN_KEY = 'aarogya_api_token_v2';
let memoryToken = '';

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
  if (typeof window !== 'undefined') {
    window.sessionStorage?.removeItem(TOKEN_KEY);
    window.localStorage?.removeItem(TOKEN_KEY);
  }
}

export async function apiRequest(path, { method = 'GET', body = null, headers = {} } = {}) {
  const cleanPath = path.startsWith('/api') ? path : `/api${path.startsWith('/') ? '' : '/'}${path}`;
  const url = `${API_BASE}${cleanPath}`;
  const token = getAuthToken();

  const finalHeaders = { ...headers };
  if (token) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }
  if (body !== null && !finalHeaders['Content-Type']) {
    finalHeaders['Content-Type'] = 'application/json';
  }

  try {
    const response = await fetch(url, {
      method,
      headers: finalHeaders,
      body: body !== null ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : null;

    return {
      ok: response.ok,
      status: response.status,
      data,
      networkOffline: false,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      networkOffline: true,
      errorMessage: err.message,
    };
  }
}

