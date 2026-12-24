import { randomUUID } from 'node:crypto';

const required = ['medicationName', 'strength', 'dosage', 'route', 'frequency', 'duration', 'startDate', 'instructions'];
const hasText = value => typeof value === 'string' && Boolean(value.trim());

export function canPrescribe(auth) {
  const user = auth?.user;
  return auth?.userType !== 'demo' && ['specialist', 'phc_officer'].includes(user?.designation) &&
    hasText(user.name) && hasText(user.regId) && !/^(APMC-)?VERIFIED$/i.test(user.regId.trim());
}

export function validateOrders(auth, orders) {
  if (!canPrescribe(auth)) {
    return 'A clinician account with a recorded registration number is required.';
  }
  if (!Array.isArray(orders) || !orders.length) return 'Provide a list of medication orders.';
  for (const order of orders) {
    const missing = required.filter(field => !hasText(order?.[field]));
    if (missing.length) return 'Complete the prescription fields including ' + missing.join(', ') + '.';
    const start = new Date(order.startDate);
    if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== order.startDate) {
      return 'Provide a valid prescription start date in YYYY-MM-DD format.';
    }
    if (!Number.isSafeInteger(order.authorizedRefills) || order.authorizedRefills < 0) {
      return 'Enter a non-negative whole number of authorized refills.';
    }
  }
  return null;
}

export function issueOrders(db, auth, patient, orders, now) {
  const error = validateOrders(auth, orders);
  if (error) throw new Error(error);
  const insert = db.prepare(`
    INSERT INTO prescriptions (id, patient_id, patient_name, medication_name, strength, dosage,
      route, frequency, duration, start_date, instructions, prescribed_by, prescriber_reg_id,
      status, refills_remaining, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?)
  `);
  return orders.map(order => {
    const id = 'RX-' + randomUUID();
    const fields = Object.fromEntries(required.map(key => [key, order[key].trim()]));
    insert.run(id, patient.id, patient.name, fields.medicationName, fields.strength, fields.dosage,
      fields.route, fields.frequency, fields.duration, fields.startDate, fields.instructions,
      auth.user.name, auth.user.regId, order.authorizedRefills, now);
    return { id, patientId: patient.id, patientName: patient.name, ...fields,
      prescribedBy: auth.user.name, prescriberRegId: auth.user.regId, status: 'Active',
      refillsRemaining: order.authorizedRefills, createdAt: now };
  });
}
