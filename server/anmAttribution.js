// Keep the original human-readable labels and bind new activity to authenticated employees.
export function initializeAnmAttribution(db) {
  for (const [table, columns] of [
    ['followups', ['assigned_employee_id', 'completed_employee_id']],
    ['anm_ncd_screenings', ['screened_employee_id']],
    ['lab_orders', ['ordering_employee_id']],
  ]) {
    const present = db.prepare('PRAGMA table_info(' + table + ')').all();
    if (!present.length) continue;
    for (const name of columns) {
      if (!present.some(column => column.name === name)) db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + name + ' TEXT');
    }
  }
}

export function employeeSignature(user) {
  if (!user.regId) return '';
  return user.name + ' (' + user.regId + (user.facility ? ' • ' + user.facility : '') + ')';
}

// Validate format only. The directory has no independent proof of telephone ownership.
export function workPhone(value) {
  if (typeof value !== 'string') return null;
  const compact = value.trim().replace(/[ -]/g, '');
  const mobile = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(compact)?.[1];
  if (!mobile || /^(\d)\1{9}$/.test(mobile)) return null;
  return '+91' + mobile;
}

export function matchEmployeeLabels(employees) {
  const byLabel = new Map();
  // Resolve before filtering roles or inactive staff to prevent collisions from matching the wrong person.
  for (const { id, name, facility, reg_id } of employees) {
    const signature = employeeSignature({ name, facility, regId: reg_id });
    for (const label of [name, signature]) {
      if (!label?.trim()) continue;
      byLabel.set(label, byLabel.has(label) ? null : { id, attribution: label === name ? 'recorded-name' : 'signature' });
    }
  }
  return byLabel;
}
