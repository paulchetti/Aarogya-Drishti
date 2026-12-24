/**
 * Aarogya Drishti - Employee Identity & Access Management (IAM) Authentication Service
 * Offline-first IAM with salted SHA-256 password hashing, temporary password rotation,
 * first-login password enforcement, and simulated Gmail OTP password recovery.
 */
import { hashPassword, verifyPassword, generateSalt } from './cryptoHash.js';
import { apiRequest } from './apiClient.js';

const STORAGE_KEY = 'aarogya_employee_accounts_v1';
const RECOVERY_OTP_KEY = 'aarogya_employee_recovery_otp_v1';

let memoryStorage = null;
let memoryOtpStorage = null;

function getStorageItem(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch (e) {
    // ignore storage access issues
  }
  return key === RECOVERY_OTP_KEY ? memoryOtpStorage : memoryStorage;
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
  if (key === RECOVERY_OTP_KEY) memoryOtpStorage = val;
  else memoryStorage = val;
}

/**
 * Extract clean natural name slug skipping honorifics & initials.
 */
function extractNameSlug(name = '', fallback = 'user') {
  const clean = name
    .toLowerCase()
    .replace(/^(dr\.?|smt\.?|sri\.?|anm\.?|dmho\.?|mr\.?|mrs\.?|ms\.?)\s*/gi, '')
    .trim();
  const tokens = clean
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length > 1);
  return tokens[0] || clean.replace(/[^a-z0-9]/g, '') || fallback;
}

export const DEPARTMENT_CONFIGS = {
  anm: {
    id: 'anm',
    label: 'Village Health Worker (ANM / ASHA)',
    shortLabel: 'ANM',
    badgeColor: '#d97706',
    bgColor: '#fef3c7',
    prefix: 'anm.',
    example: 'anm.paderu.lakshmi',
    uniqueFeatureDescription:
      'Must start with "anm.<mandal>.<worker_name>". Identifies village frontline health worker by assigned tribal mandal.',
    regPrefix: 'AP-GNM-',
    defaultFacilitySuffix: 'Sub-Centre',
    validate: (username) => {
      if (!username || typeof username !== 'string') return false;
      const lower = username.trim().toLowerCase();
      return lower.startsWith('anm.') && lower.split('.').length >= 3 && /^[a-z0-9._-]+$/.test(lower);
    },
    generateUsername: (name = '', mandal = '') => {
      const mandalSlug = mandal.toLowerCase().replace(/[^a-z0-9]/g, '') || 'paderu';
      const nameSlug = extractNameSlug(name, 'worker');
      return `anm.${mandalSlug}.${nameSlug}`;
    },
  },
  phc_officer: {
    id: 'phc_officer',
    label: 'Primary Health Centre (PHC) Medical Officer',
    shortLabel: 'PHC MO',
    badgeColor: '#0d9488',
    bgColor: '#ccfbf1',
    prefix: 'phc.mo.',
    example: 'phc.mo.paderu.sandeep',
    uniqueFeatureDescription:
      'Must start with "phc.mo.<mandal>.<doctor_name>". Identifies Medical Officer (MO) clinical tier linked to mandal Primary Health Centre.',
    regPrefix: 'APMC-',
    defaultFacilitySuffix: 'Primary Health Centre',
    validate: (username) => {
      if (!username || typeof username !== 'string') return false;
      const lower = username.trim().toLowerCase();
      return lower.startsWith('phc.mo.') && lower.split('.').length >= 4 && /^[a-z0-9._-]+$/.test(lower);
    },
    generateUsername: (name = '', mandal = '') => {
      const mandalSlug = mandal.toLowerCase().replace(/[^a-z0-9]/g, '') || 'paderu';
      const nameSlug = extractNameSlug(name, 'doctor');
      return `phc.mo.${mandalSlug}.${nameSlug}`;
    },
  },
  specialist: {
    id: 'specialist',
    label: 'Oral Oncology Specialist',
    shortLabel: 'Specialist',
    badgeColor: '#0284c7',
    bgColor: '#e0f2fe',
    prefix: 'spec.onco.',
    example: 'spec.onco.oral.ananya',
    uniqueFeatureDescription:
      'Must start with "spec.onco.<subspecialty>.<specialist_name>". Identifies oncology tertiary discipline (oral, surgical, patho, radiation, telehealth).',
    regPrefix: 'APMC-',
    specialties: [
      { id: 'oral', label: 'Oral Oncology & Triage' },
      { id: 'surgical', label: 'Head & Neck Onco-Surgery' },
      { id: 'patho', label: 'Oral Onco-Pathology & Biopsy' },
      { id: 'radiation', label: 'Radiation & Clinical Oncology' },
      { id: 'telehealth', label: 'Tertiary Teleconsult Review' },
    ],
    defaultFacilitySuffix: 'Area Hospital / Oncology Hub',
    validate: (username) => {
      if (!username || typeof username !== 'string') return false;
      const lower = username.trim().toLowerCase();
      return lower.startsWith('spec.onco.') && lower.split('.').length >= 4 && /^[a-z0-9._-]+$/.test(lower);
    },
    generateUsername: (name = '', mandal = '', subSpecialty = 'oral') => {
      const specSlug = subSpecialty.toLowerCase().replace(/[^a-z0-9]/g, '') || 'oral';
      const nameSlug = extractNameSlug(name, 'oncologist');
      return `spec.onco.${specSlug}.${nameSlug}`;
    },
  },
  collector: {
    id: 'collector',
    label: 'District Collector',
    shortLabel: 'Collector',
    badgeColor: '#115e59',
    bgColor: '#ccfbf1',
    prefix: 'collector.asr.',
    example: 'collector.asr.officer',
    uniqueFeatureDescription: 'District summaries only. No access to individual patient records.',
    regPrefix: 'ASR-COL-',
    defaultFacilitySuffix: 'District Collectorate',
    validate: username => typeof username === 'string' && /^collector\.asr\.[a-z0-9][a-z0-9._-]*$/i.test(username.trim()),
    generateUsername: (name = '') => `collector.asr.${extractNameSlug(name, 'officer')}`,
  },
  district_admin: {
    id: 'district_admin',
    label: 'District Health Officer (DMHO)',
    shortLabel: 'District Admin',
    badgeColor: '#ea580c',
    bgColor: '#ffedd5',
    prefix: 'dmho.asr.',
    example: 'dmho.asr.venkateswara',
    uniqueFeatureDescription:
      'Must start with "dmho.asr.<officer_name>". Identifies district executive public health leadership for Alluri Sitharama Raju (ASR) District.',
    regPrefix: 'AP-DMHO-',
    defaultFacilitySuffix: 'District Medical & Health Office (DMHO)',
    validate: (username) => {
      if (!username || typeof username !== 'string') return false;
      const lower = username.trim().toLowerCase();
      return lower.startsWith('dmho.asr.') && lower.split('.').length >= 3 && /^[a-z0-9._-]+$/.test(lower);
    },
    generateUsername: (name = '') => {
      const nameSlug = extractNameSlug(name, 'officer');
      return `dmho.asr.${nameSlug}`;
    },
  },
  system_admin: {
    id: 'system_admin',
    label: 'System Administrator',
    shortLabel: 'SysAdmin',
    badgeColor: '#7c3aed',
    bgColor: '#ede9fe',
    prefix: 'sysadmin.asr.',
    example: 'sysadmin.asr.root',
    uniqueFeatureDescription:
      'Must start with "sysadmin.asr.<name>". Grants ITDA security console and credential provisioning permissions.',
    regPrefix: 'ITDA-SYS-',
    defaultFacilitySuffix: 'ITDA Paderu Cyber Command Center',
    validate: (username) => {
      if (!username || typeof username !== 'string') return false;
      const lower = username.trim().toLowerCase();
      return lower.startsWith('sysadmin.asr.') && lower.split('.').length >= 3 && /^[a-z0-9._-]+$/.test(lower);
    },
    generateUsername: (name = '') => {
      const nameSlug = extractNameSlug(name, 'admin');
      return `sysadmin.asr.${nameSlug}`;
    },
  },
  diagnostic_center: {
    id: 'diagnostic_center',
    label: 'Diagnostic Centre Staff',
    shortLabel: 'Diagnostic Staff',
    badgeColor: '#0d9488',
    bgColor: '#ccfbf1',
    prefix: 'lab.center.',
    example: 'lab.center.paderu.lakshmi',
    uniqueFeatureDescription: 'Staff operations access for the assigned diagnostic centre.',
    regPrefix: 'LAB-',
    defaultFacilitySuffix: 'Diagnostic Centre',
    validate: (username) => /^lab\.center\.[a-z0-9._-]+$/i.test(username || ''),
    generateUsername: (name = '', mandal = '') =>
      `lab.center.${mandal.toLowerCase().replace(/[^a-z0-9]/g, '') || 'paderu'}.${extractNameSlug(name, 'staff')}`,
  },
};

function buildSeedAccounts() {
  return [
    {
      id: 'EMP-ANM-001',
      designation: 'anm',
      role: 'Village Health Worker (ANM / ASHA)',
      name: 'ANM Lakshmi Devi',
      username: 'anm.paderu.lakshmi',
      passwordHash: hashPassword('Anm@2026!', 'seed_anm_001_salt'),
      mustChangePassword: false,
      mandal: 'G. Madugula',
      facility: 'G. Madugula Sub-Centre',
      regId: 'AP-GNM-94182',
      phone: '+91 94912 38012',
      email: 'lakshmi.anm.paderu@gmail.com',
      status: 'Active',
      createdAt: '2026-01-15T08:30:00.000Z',
      lastLogin: '18 mins ago',
      avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=150&q=80',
    },
    {
      id: 'EMP-PHC-001',
      designation: 'phc_officer',
      role: 'PHC Medical Officer',
      name: 'Dr. Sandeep Kumar',
      username: 'phc.mo.paderu.sandeep',
      passwordHash: hashPassword('Phc@2026!', 'seed_phc_001_salt'),
      mustChangePassword: false,
      mandal: 'G. Madugula',
      facility: 'G. Madugula Primary Health Centre',
      regId: 'APMC-2018-84920',
      phone: '+91 89123 45601',
      email: 'dr.sandeep.phc@gmail.com',
      status: 'Active',
      createdAt: '2026-01-10T09:15:00.000Z',
      lastLogin: '10 mins ago',
      avatar: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80',
    },
    {
      id: 'EMP-SPEC-001',
      designation: 'specialist',
      role: 'Oral Oncology Specialist',
      specialty: 'oral',
      name: 'Dr. Ananya Varma, MD',
      username: 'spec.onco.oral.ananya',
      passwordHash: hashPassword('Spec@2026!', 'seed_spec_001_salt'),
      mustChangePassword: false,
      mandal: 'Paderu',
      facility: 'Area Hospital Paderu (Tertiary Hub)',
      regId: 'APMC-2012-68492',
      phone: '+91 89125 99401',
      email: 'dr.ananya.onco@gmail.com',
      status: 'Active',
      createdAt: '2026-01-05T10:00:00.000Z',
      lastLogin: '4 mins ago',
      avatar: 'https://images.unsplash.com/photo-1594824813576-9289139f40c7?auto=format&fit=crop&w=150&q=80',
    },
    {
      id: 'EMP-DMHO-001',
      designation: 'district_admin',
      role: 'District Health Officer (DMHO)',
      name: 'Dr. K. Venkateswara Rao',
      username: 'dmho.asr.venkateswara',
      passwordHash: hashPassword('Dmho@2026!', 'seed_dmho_001_salt'),
      mustChangePassword: false,
      mandal: 'Paderu',
      facility: 'District Collectorate & DMHO Office, ASR',
      regId: 'APMC-EXEC-2004',
      phone: '+91 89128 77210',
      email: 'dmho.asr.paderu@gmail.com',
      status: 'Active',
      createdAt: '2026-01-01T08:00:00.000Z',
      lastLogin: '25 mins ago',
      avatar: 'https://images.unsplash.com/photo-1537368910025-700350fe46c7?auto=format&fit=crop&w=150&q=80',
    },
    {
      id: 'EMP-SYS-001',
      designation: 'system_admin',
      role: 'System Administrator',
      name: 'S. Ramakrishna',
      username: 'sysadmin.asr.root',
      passwordHash: hashPassword('Admin@2026!', 'seed_sys_001_salt'),
      mustChangePassword: false,
      mandal: 'Paderu',
      facility: 'ITDA Cyber Command Center, Paderu HQ',
      regId: 'ITDA-SYS-001',
      phone: '+91 89129 00112',
      email: 'sysadmin.itda.paderu@gmail.com',
      status: 'Active',
      createdAt: '2026-01-01T00:00:00.000Z',
      lastLogin: 'Active now',
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=120&q=80',
    },
    {
      id: 'EMP-LAB-001',
      designation: 'diagnostic_center',
      role: 'Diagnostic Centre Staff',
      name: 'Lakshmi N. Rao',
      username: 'lab.center.paderu.lakshmi',
      passwordHash: hashPassword('Lab@2026!', 'seed_lab_001_salt'),
      mustChangePassword: false,
      mandal: 'Paderu',
      facility: 'Aarogya Diagnostic Centre, Paderu',
      regId: 'LAB-ASR-001',
      phone: '+91 89123 44001',
      email: 'lab.paderu@aarogyadrishti.in',
      status: 'Active',
      createdAt: '2026-03-01T08:30:00.000Z',
      lastLogin: 'Never',
      avatar: '',
    },
  ];
}

const productionAuth = import.meta.env?.PROD && import.meta.env?.VITE_SYNTHETIC_TRIAL !== '1';

function getOfflineSeedAccounts() {
  if (productionAuth) return [];
  const accounts = buildSeedAccounts();
  return import.meta.env?.PROD
    ? accounts.filter((employee) => employee.id !== 'EMP-LAB-001')
    : accounts;
}

/**
 * Migrate any legacy plaintext password account into salted SHA-256 format.
 */
function sanitizeAndMigrateEmployee(emp) {
  if (!emp || typeof emp !== 'object') return { emp, changed: false };
  let changed = false;
  const copy = { ...emp };

  if (copy.password && !copy.passwordHash) {
    copy.passwordHash = hashPassword(String(copy.password));
    delete copy.password;
    changed = true;
  } else if ('password' in copy) {
    delete copy.password;
    changed = true;
  }

  if (typeof copy.mustChangePassword !== 'boolean') {
    copy.mustChangePassword = false;
    changed = true;
  }

  return { emp: copy, changed };
}

/**
 * Strip sensitive hash fields when exposing user session profile to React UI state.
 */
export function sanitizeEmployeePublicProfile(emp) {
  if (!emp) return null;
  const { passwordHash, password_hash, password, issuedTempPassword, temporaryPassword, ...safeUser } = emp;
  return safeUser;
}

/**
 * Get all employees from localStorage, migrating any plaintext entries cleanly.
 */
export function getEmployees() {
  try {
    const raw = getStorageItem(STORAGE_KEY);
    if (!raw) {
      const seeds = getOfflineSeedAccounts();
      setStorageItem(STORAGE_KEY, JSON.stringify(seeds));
      return seeds;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      let anyMigrated = false;
      const migrated = parsed.map((item) => {
        const { emp, changed } = sanitizeAndMigrateEmployee(item);
        if (changed) anyMigrated = true;
        return emp;
      }).filter((employee) => !import.meta.env?.PROD || (employee.id !== 'EMP-LAB-001' && employee.id !== 'EMP-PATH-001'));
      const existingIds = new Set(migrated.map((employee) => employee.id));
      const newDemoAccounts = getOfflineSeedAccounts().filter(
        (employee) => employee.id === 'EMP-LAB-001' || employee.id === 'EMP-PATH-001'
      );
      const combined = [...migrated, ...newDemoAccounts.filter((employee) => !existingIds.has(employee.id))];
      if (anyMigrated || combined.length !== migrated.length) {
        setStorageItem(STORAGE_KEY, JSON.stringify(combined));
      }
      return combined;
    }
    const seeds = getOfflineSeedAccounts();
    setStorageItem(STORAGE_KEY, JSON.stringify(seeds));
    return seeds;
  } catch (err) {
    console.error('Error reading employee accounts:', err);
    return getOfflineSeedAccounts();
  }
}

export function getEmployeeById(id) {
  if (!id) return null;
  const found = getEmployees().find((e) => e.id === id);
  return sanitizeEmployeePublicProfile(found);
}

/**
 * Save employees to localStorage and notify open tabs/components.
 */
export function saveEmployees(employees) {
  try {
    const sanitizedList = employees.map((item) => sanitizeAndMigrateEmployee(item).emp);
    setStorageItem(STORAGE_KEY, JSON.stringify(sanitizedList));
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('aarogya_employee_accounts_updated', { detail: sanitizedList }));
    }
    return true;
  } catch (err) {
    console.error('Error saving employee accounts:', err);
    return false;
  }
}

export function generateDepartmentUsername(designation, { name = '', mandal = '', subSpecialty = 'oral' } = {}) {
  const config = DEPARTMENT_CONFIGS[designation];
  if (!config) return `usr.${extractNameSlug(name, 'emp')}`;
  return config.generateUsername(name, mandal, subSpecialty);
}

export function generateStrongPassword() {
  const random = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(random, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function validateUsernameFormat(designation, username) {
  const config = DEPARTMENT_CONFIGS[designation];
  if (!config) return { isValid: false, message: 'Invalid designation selected' };

  const trimmed = (username || '').trim().toLowerCase();
  if (!trimmed) {
    return { isValid: false, message: 'Username cannot be blank' };
  }

  if (!config.validate(trimmed)) {
    return {
      isValid: false,
      message: `Invalid format for ${config.shortLabel}. ${config.uniqueFeatureDescription} (e.g. ${config.example})`,
    };
  }

  return { isValid: true, message: 'Valid departmental format' };
}

/**
 * Provision a new Employee Account with hashed credentials (System Admin action).
 */
export function createEmployee(data) {
  const {
    designation,
    name,
    username,
    password,
    mandal,
    facility,
    regId,
    phone,
    email,
    subSpecialty,
    mustChangePassword = true,
  } = data;

  if (!designation || !DEPARTMENT_CONFIGS[designation]) {
    return { success: false, message: 'Please select a valid employee department' };
  }
  if (!name || !name.trim()) {
    return { success: false, message: 'Employee Full Name is required' };
  }
  if (!username || !username.trim()) {
    return { success: false, message: 'Username is required' };
  }
  if (!password || password.trim().length < 6) {
    return { success: false, message: 'Temporary password must be at least 6 characters' };
  }

  const cleanUsername = username.trim().toLowerCase();
  const validation = validateUsernameFormat(designation, cleanUsername);
  if (!validation.isValid) {
    return { success: false, message: validation.message };
  }

  const currentList = getEmployees();
  const existing = currentList.find((emp) => emp.username.toLowerCase() === cleanUsername);
  if (existing) {
    return {
      success: false,
      message: `The username "${cleanUsername}" is already assigned to ${existing.name} (${existing.role}). Please provide a unique username.`,
    };
  }

  const cleanPassword = password.trim();
  const deptConfig = DEPARTMENT_CONFIGS[designation];
  const newId = `EMP-${deptConfig.shortLabel.replace(/[^A-Z]/g, '') || 'STF'}-${Math.floor(1000 + Math.random() * 9000)}`;

  const newEmployee = {
    id: newId,
    designation,
    role: deptConfig.label,
    specialty: designation === 'specialist' ? subSpecialty || 'oral' : undefined,
    name: name.trim(),
    username: cleanUsername,
    passwordHash: hashPassword(cleanPassword),
    mustChangePassword: Boolean(mustChangePassword),
    mandal: mandal || 'Paderu',
    facility: facility?.trim() || `${mandal || 'Paderu'} ${deptConfig.defaultFacilitySuffix}`,
    regId: regId?.trim() || `${deptConfig.regPrefix}2026-${Math.floor(10000 + Math.random() * 90000)}`,
    phone: phone?.trim() || '+91 94912 00000',
    email: email?.trim() || `${cleanUsername}@gmail.com`,
    status: 'Active',
    createdAt: new Date().toISOString(),
    lastLogin: 'Never (Newly Provisioned)',
    avatar:
      designation === 'anm'
        ? 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=150&q=80'
        : designation === 'specialist'
        ? 'https://images.unsplash.com/photo-1594824813576-9289139f40c7?auto=format&fit=crop&w=150&q=80'
        : designation === 'district_admin'
        ? 'https://images.unsplash.com/photo-1537368910025-700350fe46c7?auto=format&fit=crop&w=150&q=80'
        : designation === 'system_admin'
        ? 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=120&q=80'
        : 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&auto=format&fit=crop&q=80',
  };

  const updatedList = [newEmployee, ...currentList];
  saveEmployees(updatedList);

  return {
    success: true,
    message: `Successfully provisioned ${newEmployee.name} with username "${newEmployee.username}"!`,
    employee: sanitizeEmployeePublicProfile(newEmployee),
    issuedTempPassword: cleanPassword,
  };
}

export function toggleEmployeeStatus(id) {
  const currentList = getEmployees();
  let updatedEmployee = null;
  const updatedList = currentList.map((emp) => {
    if (emp.id === id) {
      const nextStatus = emp.status === 'Active' ? 'Suspended' : 'Active';
      updatedEmployee = { ...emp, status: nextStatus };
      return updatedEmployee;
    }
    return emp;
  });

  if (updatedEmployee) {
    saveEmployees(updatedList);
    return { success: true, employee: sanitizeEmployeePublicProfile(updatedEmployee) };
  }
  return { success: false, message: 'Employee not found' };
}

export function updateEmployee(id, updates) {
  const currentList = getEmployees();
  let updatedEmployee = null;

  const updatedList = currentList.map((emp) => {
    if (emp.id === id) {
      const next = { ...emp, ...updates };
      if (next.password) {
        next.passwordHash = hashPassword(String(next.password));
        delete next.password;
      }
      updatedEmployee = next;
      return updatedEmployee;
    }
    return emp;
  });

  if (updatedEmployee) {
    saveEmployees(updatedList);
    return { success: true, employee: sanitizeEmployeePublicProfile(updatedEmployee) };
  }
  return { success: false, message: 'Employee not found' };
}

/**
 * SysAdmin-triggered password reset: sets new salted SHA-256 hash and forces rotation on next login.
 */
export function resetEmployeePassword(id, { customPassword = '', forceChange = true } = {}) {
  const currentList = getEmployees();
  const target = currentList.find((e) => e.id === id);
  if (!target) {
    return { success: false, message: 'Employee account not found' };
  }

  const tempPwd = customPassword.trim() || generateStrongPassword();
  if (tempPwd.length < 6) {
    return { success: false, message: 'Temporary password must be at least 6 characters' };
  }

  const nextHash = hashPassword(tempPwd);
  const updatedList = currentList.map((emp) =>
    emp.id === id
      ? {
          ...emp,
          passwordHash: nextHash,
          mustChangePassword: Boolean(forceChange),
          lastPasswordResetAt: new Date().toISOString(),
        }
      : emp
  );

  saveEmployees(updatedList);
  const updated = updatedList.find((e) => e.id === id);

  return {
    success: true,
    employee: sanitizeEmployeePublicProfile(updated),
    temporaryPassword: tempPwd,
    message: `Temporary password generated for ${target.username}. User must update it upon next sign-in.`,
  };
}

/**
 * Authenticated password change (first-login forced change or voluntary self-service update).
 */
export function changeEmployeePassword(id, { currentPassword = '', newPassword = '', skipCurrentCheck = false } = {}) {
  const cleanNew = newPassword.trim();
  if (cleanNew.length < 6) {
    return { success: false, message: 'New password must be at least 6 characters long' };
  }

  const currentList = getEmployees();
  const target = currentList.find((e) => e.id === id);
  if (!target) {
    return { success: false, message: 'Employee account not found' };
  }

  if (!skipCurrentCheck && !verifyPassword(currentPassword.trim(), target.passwordHash)) {
    return { success: false, message: 'Current password is incorrect' };
  }

  if (verifyPassword(cleanNew, target.passwordHash)) {
    return { success: false, message: 'New password cannot be identical to your temporary/current password' };
  }

  const nextHash = hashPassword(cleanNew);
  const updatedList = currentList.map((emp) =>
    emp.id === id
      ? {
          ...emp,
          passwordHash: nextHash,
          mustChangePassword: false,
          lastLogin: 'Just now',
          lastPasswordChangeAt: new Date().toISOString(),
        }
      : emp
  );

  saveEmployees(updatedList);
  const updated = updatedList.find((e) => e.id === id);
  return {
    success: true,
    message: 'Personal password updated securely!',
    user: sanitizeEmployeePublicProfile(updated),
  };
}

export function deleteEmployee(id) {
  const currentList = getEmployees();
  const target = currentList.find((emp) => emp.id === id);
  if (!target) return { success: false, message: 'Account not found' };

  const updatedList = currentList.filter((emp) => emp.id !== id);
  saveEmployees(updatedList);
  return { success: true, message: `Revoked access credentials for ${target.name}` };
}

/**
 * Authenticate Employee Login against persisted hashed credential store.
 */
export function authenticateEmployee(designation, username, password) {
  const cleanUsername = (username || '').trim().toLowerCase();
  const cleanPassword = (password || '').trim();

  if (!cleanUsername) {
    return { success: false, message: 'Please enter your username' };
  }
  if (!cleanPassword) {
    return { success: false, message: 'Please enter your password' };
  }

  const allEmployees = getEmployees();
  const employee = allEmployees.find((emp) => emp.username.toLowerCase() === cleanUsername);

  if (!employee) {
    const config = DEPARTMENT_CONFIGS[designation];
    const prefixHint = config ? `(Required prefix: ${config.prefix})` : '';
    return {
      success: false,
      message: `No active account found with username "${cleanUsername}". ${prefixHint}`,
    };
  }

  if (designation && employee.designation !== designation) {
    const expected = DEPARTMENT_CONFIGS[employee.designation]?.label || employee.role;
    return {
      success: false,
      message: `This account is registered for "${expected}". Please choose the matching designation in the dropdown.`,
    };
  }

  if (employee.status !== 'Active') {
    return {
      success: false,
      message: `Account is currently ${employee.status}. Access suspended by System Administrator.`,
    };
  }

  if (!verifyPassword(cleanPassword, employee.passwordHash)) {
    return {
      success: false,
      message: 'Incorrect password. Passwords are case-sensitive.',
    };
  }

  // Require personal password creation before entering portal if flagged by SysAdmin
  if (employee.mustChangePassword) {
    return {
      success: true,
      requirePasswordChange: true,
      message: 'Temporary credential verified. Please set a new personal password to continue.',
      user: sanitizeEmployeePublicProfile(employee),
    };
  }

  updateEmployee(employee.id, { lastLogin: 'Just now' });

  return {
    success: true,
    requirePasswordChange: false,
    message: `Welcome ${employee.name}! Authenticated as ${employee.role}.`,
    user: sanitizeEmployeePublicProfile({ ...employee, lastLogin: 'Just now' }),
  };
}

/**
 * Simulated Gmail OTP delivery for Employee Forgot Password flow.
 */
export function requestEmployeePasswordResetOtp(identifier) {
  const q = (identifier || '').trim().toLowerCase();
  if (!q) {
    return { success: false, message: 'Please enter your departmental username or registered Gmail/email address.' };
  }

  const employee = getEmployees().find(
    (emp) => emp.username.toLowerCase() === q || (emp.email && emp.email.toLowerCase() === q)
  );

  if (!employee) {
    return {
      success: false,
      message: `No employee account found matching "${identifier}". Contact ITDA SysAdmin if you need a username check.`,
    };
  }

  if (employee.status !== 'Active') {
    return {
      success: false,
      message: `Account "${employee.username}" is currently ${employee.status}. Contact System Administrator.`,
    };
  }

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const deliveryEmail = employee.email || `${employee.username}@gmail.com`;
  const expiresAt = Date.now() + 5 * 60 * 1000;

  const payload = {
    employeeId: employee.id,
    username: employee.username,
    email: deliveryEmail,
    otpHash: hashPassword(otp, generateSalt(4)),
    demoOtp: otp, // Displayed strictly inside offline Demo Gmail Inbox preview
    expiresAt,
  };
  setStorageItem(RECOVERY_OTP_KEY, JSON.stringify(payload));

  return {
    success: true,
    employeeId: employee.id,
    employeeName: employee.name,
    username: employee.username,
    designation: employee.designation,
    deliveryEmail,
    demoOtp: otp,
    expiresAt,
    message: `Recovery OTP sent via Gmail to ${deliveryEmail}`,
  };
}

/**
 * Verify Gmail Recovery OTP and store the newly chosen hashed password.
 */
export function verifyEmployeePasswordResetOtp(identifier, otpInput, newPassword) {
  const cleanOtp = (otpInput || '').trim();
  const cleanNew = (newPassword || '').trim();

  if (!cleanOtp || cleanOtp.length !== 6) {
    return { success: false, message: 'Please enter the 6-digit recovery OTP sent to Gmail.' };
  }
  if (cleanNew.length < 6) {
    return { success: false, message: 'New password must be at least 6 characters long.' };
  }

  try {
    const raw = getStorageItem(RECOVERY_OTP_KEY);
    if (!raw) {
      return { success: false, message: 'No active recovery OTP found. Please request a new code.' };
    }
    const record = JSON.parse(raw);
    if (Date.now() > record.expiresAt) {
      setStorageItem(RECOVERY_OTP_KEY, null);
      return { success: false, message: 'Recovery OTP has expired. Please request a new code.' };
    }

    const q = (identifier || '').trim().toLowerCase();
    const matchesTarget =
      !q || record.username.toLowerCase() === q || record.email.toLowerCase() === q;
    if (!matchesTarget) {
      return { success: false, message: 'Identifier does not match active recovery session.' };
    }

    if (!verifyPassword(cleanOtp, record.otpHash)) {
      return { success: false, message: 'Invalid 6-digit recovery OTP. Please check the code and retry.' };
    }

    const result = changeEmployeePassword(record.employeeId, {
      newPassword: cleanNew,
      skipCurrentCheck: true,
    });
    if (!result.success) return result;

    setStorageItem(RECOVERY_OTP_KEY, null);
    return {
      success: true,
      employee: result.user,
      message: `Password reset verified! You can now sign in with ${record.username}.`,
    };
  } catch (err) {
    return { success: false, message: 'Unable to verify recovery OTP. Please try again.' };
  }
}

/* ==========================================================================
 * BACKEND-CONNECTED ASYNC IAM & AUTHENTICATION CALLS (With Offline Fallback)
 * ========================================================================== */

export async function authenticateEmployeeAsync(designation, username, password, rememberMe = false) {
  const res = await apiRequest('/auth/login', {
    method: 'POST',
    body: { designation, username, password, rememberMe },
  });

  if (res.networkOffline && !productionAuth) {
    return authenticateEmployee(designation, username, password);
  }

  if (res.status === 429) {
    return { success: false, message: 'Sign-in is temporarily limited. Wait a minute and try again.' };
  }
  if (res.networkOffline || res.status >= 500 || (res.ok && !res.data)) {
    return { success: false, message: 'The staff server could not verify your login. Check your connection and try again.' };
  }

  if (!res.ok || !res.data?.success) {
    return {
      success: false,
      message: res.data?.message || 'Authentication failed.',
    };
  }

  return res.data;
}

export async function completeFirstLoginPasswordChangeAsync({
  employeeId,
  username,
  currentPassword,
  newPassword,
  rememberMe = false,
}) {
  const res = await apiRequest('/auth/complete-first-login', {
    method: 'POST',
    body: { username, currentPassword, newPassword, rememberMe },
  });

  if (res.networkOffline && productionAuth) return {success:false, message:'Connection unavailable. Please reconnect to the server.'};
  if (res.networkOffline) {
    return changeEmployeePassword(employeeId, { newPassword, skipCurrentCheck: true });
  }

  if (!res.ok || !res.data?.success) {
    return { success: false, message: res.data?.message || 'Password setup failed.' };
  }
  return res.data;
}

export async function changeEmployeePasswordAsync(id, { currentPassword, newPassword }) {
  const res = await apiRequest('/auth/change-password', {
    method: 'POST',
    body: { currentPassword, newPassword },
  });
  if (res.networkOffline && productionAuth) return {success:false, message:'Connection unavailable. Please reconnect to the server.'};
  if (res.networkOffline) {
    return changeEmployeePassword(id, { currentPassword, newPassword, skipCurrentCheck: false });
  }
  if (!res.ok || !res.data?.success) {
    return { success: false, message: res.data?.message || 'Password update failed.' };
  }
  return res.data;
}

export async function requestEmployeePasswordResetOtpAsync(identifier) {
  const res = await apiRequest('/auth/forgot-password/request', {
    method: 'POST',
    body: { identifier },
  });
  if (res.networkOffline && productionAuth) return {success:false, message:'Connection unavailable. Please reconnect to the server.'};
  if (res.networkOffline) {
    return requestEmployeePasswordResetOtp(identifier);
  }
  if (!res.ok || !res.data?.success) {
    return { success: false, message: res.data?.message || 'Recovery request failed.' };
  }
  return res.data;
}

export async function verifyEmployeePasswordResetOtpAsync(identifier, otp, newPassword) {
  const res = await apiRequest('/auth/forgot-password/verify', {
    method: 'POST',
    body: { identifier, otp, newPassword },
  });
  if (res.networkOffline && productionAuth) return {success:false, message:'Connection unavailable. Please reconnect to the server.'};
  if (res.networkOffline) {
    return verifyEmployeePasswordResetOtp(identifier, otp, newPassword);
  }
  if (!res.ok || !res.data?.success) {
    return { success: false, message: res.data?.message || 'Recovery verification failed.' };
  }
  return res.data;
}

export async function fetchEmployeesFromServer() {
  const res = await apiRequest('/admin/employees');
  if (res.ok && res.data?.success && Array.isArray(res.data.employees)) {
    const employees = res.data.employees.map(sanitizeEmployeePublicProfile);
    saveEmployees(employees);
    return employees;
  }
  return getEmployees();
}

export async function createEmployeeAsync(data) {
  // Older API versions require a password. Only display the credential the server issues.
  const body = productionAuth ? { ...data, password: generateStrongPassword(), mustChangePassword: true } : data;
  const res = await apiRequest('/admin/employees', { method: 'POST', body });
  if (res.networkOffline && productionAuth) return {success:false, message:'Connection unavailable. Please reconnect to the server.'};
  if (res.networkOffline) {
    return createEmployee(data);
  }
  if (!res.ok || !res.data?.success) {
    return { success: false, message: res.data?.message || 'Failed to provision employee.' };
  }
  if (productionAuth && !res.data.issuedTempPassword) {
    return {success:false, message:'Account saved but no temporary password returned. Refresh the directory and issue a reset.'};
  }
  await fetchEmployeesFromServer().catch(() => {});
  return res.data;
}

export async function toggleEmployeeStatusAsync(id) {
  const res = await apiRequest(`/admin/employees/${id}/toggle-status`, { method: 'POST' });
  if (res.networkOffline && productionAuth) return {success:false, message:'Connection unavailable. Please reconnect to the server.'};
  if (res.networkOffline) {
    return toggleEmployeeStatus(id);
  }
  if (!res.ok || !res.data?.success) {
    return { success: false, message: res.data?.message || 'Failed to update status.' };
  }
  await fetchEmployeesFromServer();
  return res.data;
}

export async function resetEmployeePasswordAsync(id, options = {}) {
  const res = await apiRequest(`/admin/employees/${id}/reset-password`, {
    method: 'POST',
    body: productionAuth ? {forceChange:true} : options,
  });
  if (res.networkOffline && productionAuth) return {success:false, message:'Connection unavailable. Please reconnect to the server.'};
  if (res.networkOffline) {
    return resetEmployeePassword(id, options);
  }
  if (!res.ok || !res.data?.success) {
    return { success: false, message: res.data?.message || 'Failed to reset password.' };
  }
  if (productionAuth && !res.data.issuedTempPassword && !res.data.temporaryPassword) {
    return {success:false, message:'Reset completed but no temporary password returned. Issue a new reset.'};
  }
  await fetchEmployeesFromServer().catch(() => {});
  return res.data;
}

export async function deleteEmployeeAsync(id) {
  const res = await apiRequest(`/admin/employees/${id}`, { method: 'DELETE' });
  if (res.networkOffline && productionAuth) return {success:false, message:'Connection unavailable. Please reconnect to the server.'};
  if (res.networkOffline) {
    return deleteEmployee(id);
  }
  if (!res.ok || !res.data?.success) {
    return { success: false, message: res.data?.message || 'Failed to revoke account.' };
  }
  await fetchEmployeesFromServer();
  return res.data;
}
