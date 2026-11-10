/**
 * Aarogya Drishti - Citizen / Patient Gmail-OTP Authentication & Longitudinal Record Linker
 * Offline-first localStorage auth for Patients & Citizens with strictly Gmail/Email OTP verification
 * (Phase 1 disables SMS OTP) and automatic phone-number matching to ADP screening records.
 */
import { hashPassword, verifyPassword, generateSalt } from './cryptoHash.js';
import { getAllPatients } from './referralRoutingService.js';
import { apiRequest } from './apiClient.js';

const CITIZEN_STORAGE_KEY = 'aarogya_citizen_accounts_v1';
const CITIZEN_OTP_KEY = 'aarogya_citizen_otp_v1';

let memoryCitizens = null;
let memoryCitizenOtp = null;

function getStorageItem(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch (e) {
    // ignore
  }
  return key === CITIZEN_OTP_KEY ? memoryCitizenOtp : memoryCitizens;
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
  if (key === CITIZEN_OTP_KEY) memoryCitizenOtp = val;
  else memoryCitizens = val;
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

/**
 * Step 1: Request a 6-digit verification OTP strictly delivered via Gmail / Email.
 */
export function requestCitizenGmailOtp({ isOtpMode = false, name = '', email = '', phone = '', mandal = 'Paderu' }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(name || '').trim();
  const cleanPhone = String(phone || '').trim();

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return {
      success: false,
      message: 'Please enter a valid Gmail or email address to receive your OTP.',
    };
  }

  const allCitizens = getCitizens();

  if (isOtpMode) {
    const existing = allCitizens.find((c) => c.email.toLowerCase() === cleanEmail);
    if (!existing) {
      return {
        success: false,
        message: `No registered citizen account found for "${cleanEmail}". Please click "Create an account" below or use demo Gmail: apparao.gm@gmail.com.`,
      };
    }
  } else {
    if (!cleanName) {
      return { success: false, message: 'Please enter your full name.' };
    }
    if (normalizePhoneLast10(cleanPhone).length < 10) {
      return {
        success: false,
        message: 'Please enter a valid 10-digit mobile number (used to link your screening records).',
      };
    }
    const existing = allCitizens.find((c) => c.email.toLowerCase() === cleanEmail);
    if (existing) {
      return {
        success: false,
        message: `An account with Gmail "${cleanEmail}" is already registered. Please use "Sign in with OTP".`,
      };
    }
  }

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = Date.now() + 5 * 60 * 1000;

  const otpSession = {
    email: cleanEmail,
    isOtpMode,
    pendingProfile: isOtpMode
      ? null
      : {
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          mandal: mandal || 'Paderu',
        },
    otpHash: hashPassword(otp, generateSalt(4)),
    demoOtp: otp,
    expiresAt,
  };

  setStorageItem(CITIZEN_OTP_KEY, JSON.stringify(otpSession));

  return {
    success: true,
    email: cleanEmail,
    demoOtp: otp,
    expiresAt,
    message: `6-digit OTP sent to ${cleanEmail} via Gmail.`,
  };
}

/**
 * Step 2: Verify Gmail OTP, register or sign in citizen, and bind longitudinal records by phone.
 */
export function verifyCitizenGmailOtp(email, otpInput) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanOtp = String(otpInput || '').trim();

  if (!cleanOtp || cleanOtp.length !== 6) {
    return { success: false, message: 'Please enter the exact 6-digit code sent to your Gmail.' };
  }

  try {
    const raw = getStorageItem(CITIZEN_OTP_KEY);
    if (!raw) {
      return { success: false, message: 'No active OTP session. Please request a new code.' };
    }
    const record = JSON.parse(raw);

    if (record.email !== cleanEmail) {
      return { success: false, message: 'Email does not match the active OTP verification request.' };
    }
    if (Date.now() > record.expiresAt) {
      setStorageItem(CITIZEN_OTP_KEY, null);
      return { success: false, message: 'This verification OTP has expired. Please request a fresh code.' };
    }
    if (!verifyPassword(cleanOtp, record.otpHash)) {
      return { success: false, message: 'Invalid 6-digit Gmail verification code. Please check and retry.' };
    }

    const citizens = getCitizens();
    let targetCitizen = null;

    if (record.isOtpMode) {
      const idx = citizens.findIndex((c) => c.email.toLowerCase() === cleanEmail);
      if (idx === -1) {
        return { success: false, message: 'Registered citizen account could not be found.' };
      }
      citizens[idx] = { ...citizens[idx], lastLogin: 'Just now' };
      saveCitizens(citizens);
      targetCitizen = citizens[idx];
    } else {
      const profile = record.pendingProfile;
      const matched = findMatchingPatientRecords({ phone: profile.phone, email: profile.email });
      const newCitizen = {
        id: `CIT-2026-${Math.floor(1000 + Math.random() * 9000)}`,
        name: profile.name,
        fullName: profile.name,
        email: profile.email,
        phone: profile.phone,
        mandal: profile.mandal || 'Paderu',
        role: 'citizen',
        abhaId: matched[0]?.abhaId || null,
        avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
        createdAt: new Date().toISOString(),
        lastLogin: 'Just now',
      };
      saveCitizens([newCitizen, ...citizens]);
      targetCitizen = newCitizen;
    }

    setStorageItem(CITIZEN_OTP_KEY, null);
    const hydrated = hydrateCitizenWithRecords(targetCitizen);
    return {
      success: true,
      citizen: hydrated,
      matchedCount: hydrated.matchedPatientRecords?.length || 0,
      message: `Gmail OTP verified! Welcome ${hydrated.name}.`,
    };
  } catch (err) {
    return { success: false, message: 'Verification error. Please request a new OTP.' };
  }
}

export async function requestCitizenOtpAsync(params) {
  const res = await apiRequest('/citizen/request-otp', { method: 'POST', body: params });
  if (res.networkOffline) {
    return requestCitizenGmailOtp(params);
  }
  if (!res.ok || !res.data?.success) {
    return { success: false, message: res.data?.message || 'Unable to generate verification code.' };
  }
  return res.data;
}

export async function verifyCitizenOtpAsync(email, otpInput) {
  const res = await apiRequest('/citizen/verify-otp', { method: 'POST', body: { email, otp: otpInput } });
  if (res.networkOffline) {
    return verifyCitizenGmailOtp(email, otpInput);
  }
  if (!res.ok || !res.data?.success) {
    return { success: false, message: res.data?.message || 'Verification failed.' };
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
