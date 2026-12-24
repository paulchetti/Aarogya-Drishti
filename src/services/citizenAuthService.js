// Citizen sign-in requires a server session. Local profiles are display data only.
import { getAllPatients } from './referralRoutingService.js';
import { apiRequest } from './apiClient.js';

const CITIZEN_STORAGE_KEY = 'aarogya_citizen_accounts_v1';

let memoryCitizens = null;


function getStorageItem(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch (e) {
    // ignore
  }
  return memoryCitizens;
}

function setStorageItem(key, val) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (val === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, val);
    }
  } catch (e) {
    // ignore
  }
  memoryCitizens = val;
}

export function normalizePhoneLast10(phone = '') {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function buildSeedCitizens() {
  return [
    {
      id: 'CIT-2026-0046',
      name: 'Appa Rao',
      fullName: 'Appa Rao',
      email: 'apparao.gm@gmail.com',
      phone: '+91 98480 12345',
      mandal: 'G. Madugula',
      role: 'citizen',
      abhaId: '14-9041-7821-4601',
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80',
      createdAt: '2026-02-01T08:30:00.000Z',
      lastLogin: 'Yesterday',
    },
    {
      id: 'CIT-2026-0047',
      name: 'Somulu Korra',
      fullName: 'Somulu Korra',
      email: 'somulu.korra@gmail.com',
      phone: '+91 94912 77889',
      mandal: 'G. Madugula',
      role: 'citizen',
      abhaId: '91-8842-1923-5510',
      avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
      createdAt: '2026-02-10T10:15:00.000Z',
      lastLogin: '2 days ago',
    },
  ];
}

export function getCitizens() {
  try {
    const raw = getStorageItem(CITIZEN_STORAGE_KEY);
    if (!raw) {
      const seeds = buildSeedCitizens();
      setStorageItem(CITIZEN_STORAGE_KEY, JSON.stringify(seeds));
      return seeds;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    const seeds = buildSeedCitizens();
    setStorageItem(CITIZEN_STORAGE_KEY, JSON.stringify(seeds));
    return seeds;
  } catch (err) {
    return buildSeedCitizens();
  }
}

function saveCitizens(list) {
  setStorageItem(CITIZEN_STORAGE_KEY, JSON.stringify(list));
}

/**
 * Match citizen against longitudinal patient records in referralRoutingService by normalized phone or email.
 */
export function findMatchingPatientRecords({ phone = '', email = '' } = {}) {
  const normPhone = normalizePhoneLast10(phone);
  const cleanEmail = String(email || '').trim().toLowerCase();
  const patients = getAllPatients();

  return patients.filter((p) => {
    const pPhone = normalizePhoneLast10(p.contact || p.phone || '');
    const phoneMatch = normPhone.length === 10 && pPhone.length === 10 && pPhone === normPhone;
    const emailMatch = cleanEmail && p.email && String(p.email).trim().toLowerCase() === cleanEmail;
    return phoneMatch || emailMatch;
  });
}

function hydrateCitizenWithRecords(citizen) {
  if (!citizen) return null;
  const matchedRecords = findMatchingPatientRecords({
    phone: citizen.phone,
    email: citizen.email,
  });
  const primaryRecord = matchedRecords[0] || null;

  return {
    ...citizen,
    role: 'citizen',
    matchedPatientId: primaryRecord?.id || citizen.matchedPatientId || null,
    abhaId: primaryRecord?.abhaId || citizen.abhaId || null,
    mandal: primaryRecord?.mandal || citizen.mandal || 'Paderu',
    matchedPatientRecords: matchedRecords,
    primaryPatientRecord: primaryRecord,
  };
}

export function getCitizenById(id) {
  if (!id) return null;
  const found = getCitizens().find((c) => c.id === id);
  return hydrateCitizenWithRecords(found);
}

import {requestBudget} from './serverWake';

function authUnavailable(res) {
  if (res.timedOut) {
    return {success:false, message:'The sign-in request timed out. Check your connection and try again.'};
  }
  if (res.status === 429) {
    return { success:false, message:'The sign-in server is limiting requests. Wait before requesting a new code.' };
  }
  if (res.status >= 500) {
    return {success:false, message:`The sign-in service returned an error (${res.status}). Please try again shortly.`};
  }
  if (res.networkOffline) {
    return { success:false, message:'The sign-in server is unreachable. Check your connection and request a new code when the server is available.' };
  }
  return null;
}

export async function requestCitizenOtpAsync(params) {
  const res = await apiRequest('/citizen/request-otp', { method:'POST', body:params, timeoutMs:requestBudget(30000) });
  const unavailable = authUnavailable(res);
  if (unavailable) return unavailable;
  if (!res.ok || !res.data?.success) {
    return { success:false, message:res.data?.message || 'Unable to generate verification code.' };
  }
  return res.data;
}

export async function verifyCitizenOtpAsync(email, otpInput) {
  const res = await apiRequest('/citizen/verify-otp', { method:'POST', body:{ email, otp:otpInput }, timeoutMs:requestBudget(30000) });
  const unavailable = authUnavailable(res);
  if (unavailable) return unavailable;
  if (!res.ok || !res.data?.success) {
    return { success:false, message:res.data?.message || 'Verification failed.' };
  }
  if (!res.data.citizen?.id || typeof res.data.token !== 'string' || !res.data.token.trim()) {
    return { success:false, message:'The server did not confirm your session. Request a new code.' };
  }
  // Cache citizen locally for fast hydration
  try {
    const current = getCitizens();
    const exists = current.some((c) => c.id === res.data.citizen.id);
    if (!exists) {
      saveCitizens([res.data.citizen, ...current]);
    }
  } catch {
    // ignore
  }
  return res.data;
}
