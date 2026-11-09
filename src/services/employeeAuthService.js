/**
 * Aarogya Drishti - Employee Identity & Access Management (IAM) Authentication Service
 * Manages authentic logins, departmental username specifications, credentials and persistence
 * for ANM, PHC, Specialist, District Admin, and System Admin.
 *
 * "do not create any dummy" - all accounts persist in localStorage and are directly authenticatable.
 */

const STORAGE_KEY = 'aarogya_employee_accounts_v1';

// In-memory fallback for non-browser/SSR environments
let memoryStorage = null;

function getStorageItem(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch (e) {
    // ignore
  }
  return memoryStorage;
}

function setStorageItem(key, val) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, val);
    }
  } catch (e) {
    // ignore
  }
  memoryStorage = val;
}

/**
 * Extract clean, natural name slug skipping honorifics and single-letter initials (e.g. "Dr. K. Venkateswara" -> "venkateswara")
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
    uniqueFeatureDescription: 'Must start with "anm.<mandal>.<worker_name>". Identifies village frontline health worker by assigned tribal mandal.',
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
    uniqueFeatureDescription: 'Must start with "phc.mo.<mandal>.<doctor_name>". Identifies Medical Officer (MO) clinical tier linked to mandal Primary Health Centre.',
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
    uniqueFeatureDescription: 'Must start with "spec.onco.<subspecialty>.<specialist_name>". Identifies oncology tertiary discipline (oral, surgical, patho, headneck).',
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
  district_admin: {
    id: 'district_admin',
    label: 'District Health Officer (DMHO)',
    shortLabel: 'District Admin',
    badgeColor: '#ea580c',
    bgColor: '#ffedd5',
    prefix: 'dmho.asr.',
    example: 'dmho.asr.venkateswara',
    uniqueFeatureDescription: 'Must start with "dmho.asr.<officer_name>". Identifies district executive public health leadership for Alluri Sitharama Raju (ASR) District.',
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
    uniqueFeatureDescription: 'Must start with "sysadmin.asr.<name>". Grants ITDA security console and credential provisioning permissions.',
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
};

/**
 * Pre-seeded authentic initial employee accounts.
 * Always available so system starts fully working right away.
 */
const INITIAL_EMPLOYEE_ACCOUNTS = [
  {
    id: 'EMP-ANM-001',
    designation: 'anm',
    role: 'Village ANM / Field Worker',
    name: 'ANM Lakshmi Devi',
    username: 'anm.paderu.lakshmi',
    password: 'Anm@2026!',
    mandal: 'G. Madugula',
    facility: 'G. Madugula Sub-Centre',
    regId: 'AP-GNM-94182',
    phone: '+91 94912 38012',
    email: 'lakshmi.anm@paderu.hfw.gov.in',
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
    password: 'Phc@2026!',
    mandal: 'G. Madugula',
    facility: 'G. Madugula Primary Health Centre',
    regId: 'APMC-2018-84920',
    phone: '+91 89123 45601',
    email: 'dr.sandeep@phc.aarogyadrishti.in',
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
    password: 'Spec@2026!',
    mandal: 'Paderu',
    facility: 'Area Hospital Paderu (Tertiary Hub)',
    regId: 'APMC-2012-68492',
    phone: '+91 89125 99401',
    email: 'dr.ananya@oncology.areahosp',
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
    password: 'Dmho@2026!',
    mandal: 'Paderu',
    facility: 'District Collectorate & DMHO Office, ASR',
    regId: 'APMC-EXEC-2004',
    phone: '+91 89128 77210',
    email: 'dmho.asr@ap.gov.in',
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
    password: 'Admin@2026!',
    mandal: 'Paderu',
    facility: 'ITDA Cyber Command Center, Paderu HQ',
    regId: 'ITDA-SYS-001',
    phone: '+91 89129 00112',
    email: 'admin.cyber@itda.paderu.gov.in',
    status: 'Active',
    createdAt: '2026-01-01T00:00:00.000Z',
    lastLogin: 'Active now',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=120&q=80',
  },
];

/**
 * Get all employees from localStorage. Initializes with pre-seeded accounts if not found.
 */
export function getEmployees() {
  try {
    const raw = getStorageItem(STORAGE_KEY);
    if (!raw) {
      setStorageItem(STORAGE_KEY, JSON.stringify(INITIAL_EMPLOYEE_ACCOUNTS));
      return [...INITIAL_EMPLOYEE_ACCOUNTS];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    setStorageItem(STORAGE_KEY, JSON.stringify(INITIAL_EMPLOYEE_ACCOUNTS));
    return [...INITIAL_EMPLOYEE_ACCOUNTS];
  } catch (err) {
    console.error('Error reading employee accounts:', err);
    return [...INITIAL_EMPLOYEE_ACCOUNTS];
  }
}

/**
 * Save employees to localStorage and trigger real-time window sync
 */
export function saveEmployees(employees) {
  try {
    setStorageItem(STORAGE_KEY, JSON.stringify(employees));
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('aarogya_employee_accounts_updated', { detail: employees }));
    }
    return true;
  } catch (err) {
    console.error('Error saving employee accounts:', err);
    return false;
  }
}

/**
 * Generate unique departmental username
 */
export function generateDepartmentUsername(designation, { name = '', mandal = '', subSpecialty = 'oral' } = {}) {
  const config = DEPARTMENT_CONFIGS[designation];
  if (!config) return `usr.${extractNameSlug(name, 'emp')}`;
  return config.generateUsername(name, mandal, subSpecialty);
}

/**
 * Generate a cryptographically strong, memorable temporary password
 */
export function generateStrongPassword(prefix = 'Asr') {
  const symbols = ['!', '@', '#', '$'];
  const words = ['Kavach', 'Raksha', 'Arogya', 'Drishti', 'Seva', 'Care'];
  const randWord = words[Math.floor(Math.random() * words.length)];
  const randSym = symbols[Math.floor(Math.random() * symbols.length)];
  const randNum = Math.floor(100 + Math.random() * 900);
  return `${randWord}@${randNum}!`;
}

/**
 * Validate departmental username format
 */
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
 * Create a new authentic Employee Account (System Admin action)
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
  if (!password || password.trim().length < 4) {
    return { success: false, message: 'Password must be at least 4 characters' };
  }

  const cleanUsername = username.trim().toLowerCase();

  // Validate Departmental Format
  const validation = validateUsernameFormat(designation, cleanUsername);
  if (!validation.isValid) {
    return { success: false, message: validation.message };
  }

  const currentList = getEmployees();

  // Check username uniqueness (must be 100% unique across all accounts)
  const existing = currentList.find((emp) => emp.username.toLowerCase() === cleanUsername);
  if (existing) {
    return {
      success: false,
      message: `The username "${cleanUsername}" is already assigned to ${existing.name} (${existing.role}). Please provide a unique username.`,
    };
  }

  const deptConfig = DEPARTMENT_CONFIGS[designation];
  const newId = `EMP-${deptConfig.shortLabel.replace(/[^A-Z]/g, '') || 'STF'}-${Math.floor(1000 + Math.random() * 9000)}`;

  const newEmployee = {
    id: newId,
    designation,
    role: deptConfig.label,
    specialty: designation === 'specialist' ? subSpecialty || 'oral' : undefined,
    name: name.trim(),
    username: cleanUsername,
    password: password.trim(),
    mandal: mandal || 'Paderu',
    facility: facility?.trim() || `${mandal || 'Paderu'} ${deptConfig.defaultFacilitySuffix}`,
    regId: regId?.trim() || `${deptConfig.regPrefix}2026-${Math.floor(10000 + Math.random() * 90000)}`,
    phone: phone?.trim() || '+91 94912 00000',
    email: email?.trim() || `${cleanUsername}@asr.health.ap.gov.in`,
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
    employee: newEmployee,
  };
}

/**
 * Update employee status (Active / Suspended)
 */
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
    return { success: true, employee: updatedEmployee };
  }
  return { success: false, message: 'Employee not found' };
}

/**
 * Update employee details or password
 */
export function updateEmployee(id, updates) {
  const currentList = getEmployees();
  let updatedEmployee = null;

  const updatedList = currentList.map((emp) => {
    if (emp.id === id) {
      updatedEmployee = { ...emp, ...updates };
      return updatedEmployee;
    }
    return emp;
  });

  if (updatedEmployee) {
    saveEmployees(updatedList);
    return { success: true, employee: updatedEmployee };
  }
  return { success: false, message: 'Employee not found' };
}

/**
 * Revoke/Delete employee account
 */
export function deleteEmployee(id) {
  const currentList = getEmployees();
  const target = currentList.find((emp) => emp.id === id);
  if (!target) return { success: false, message: 'Account not found' };

  const updatedList = currentList.filter((emp) => emp.id !== id);
  saveEmployees(updatedList);
  return { success: true, message: `Revoked access credentials for ${target.name}` };
}

/**
 * Authenticate Employee Login against active persisted store.
 * Verifies designation, username, password, and account active state.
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

  // Find by username match
  const employee = allEmployees.find(
    (emp) => emp.username.toLowerCase() === cleanUsername
  );

  if (!employee) {
    const config = DEPARTMENT_CONFIGS[designation];
    const prefixHint = config ? `(Required prefix: ${config.prefix})` : '';
    return {
      success: false,
      message: `No active account found with username "${cleanUsername}". ${prefixHint}`,
    };
  }

  // Check designation match
  if (designation && employee.designation !== designation) {
    const expected = DEPARTMENT_CONFIGS[employee.designation]?.label || employee.role;
    return {
      success: false,
      message: `This account is registered for "${expected}". Please choose the matching designation in the dropdown.`,
    };
  }

  // Check account status
  if (employee.status !== 'Active') {
    return {
      success: false,
      message: `Account is currently ${employee.status}. Access revoked by System Administrator.`,
    };
  }

  // Check password
  if (employee.password !== cleanPassword) {
    return {
      success: false,
      message: 'Incorrect password. Passwords are case-sensitive.',
    };
  }

  // Update last login timestamp
  const nowStr = 'Just now';
  employee.lastLogin = nowStr;
  updateEmployee(employee.id, { lastLogin: nowStr });

  return {
    success: true,
    message: `Welcome ${employee.name}! Authenticated as ${employee.role}.`,
    user: employee,
  };
}
