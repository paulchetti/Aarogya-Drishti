import express from 'express';
import { requireRole } from './authMiddleware.js';
import { db, getAllPatientObjects } from './db.js';
import { areaName, scansFor } from './collectorAnalytics.js';
import { matchEmployeeLabels, workPhone } from './anmAttribution.js';

const router = express.Router();
const kinds = new Set(['scans', 'followups', 'labs', 'refills', 'registrations', 'patients', 'screenedPatients', 'referrals', 'ncd', 'ncdScreenings']);
const risks = new Set(['high', 'moderate', 'low', 'unclassified']);
const ist = value => new Date(value + 330 * 60000).toISOString().slice(0, 10);
const isoDay = /^\d{4}-\d{2}-\d{2}$/;
const ncdRisk = new Map([['High Risk','high'], ['Moderate Risk','moderate'], ['Low Risk','low']]);

function eventMonth(value, now) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms <= now ? ist(ms).slice(0,7) : null;
}

function parseFilters(query) {
  const { kind = 'scans', month, mandal, risk, overdue, page = '1', limit = '25' } = query;
  if (Object.keys(query).some(k => !['kind','month','mandal','risk','overdue','page','limit'].includes(k)) ||
      Object.values(query).some(v => typeof v !== 'string') ||
      !kinds.has(kind) || (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) ||
      (risk && !risks.has(risk)) || (mandal && areaName(mandal) !== mandal) ||
      (overdue && !['true','false','1','0'].includes(overdue)) ||
      !/^[1-9]\d{0,7}$/.test(page) || !/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 100) {
    return null;
  }
  return { kind, month, mandal, risk, overdue: overdue ? ['true','1'].includes(overdue) : null, page: Number(page), limit: Number(limit) };
}

function contactDirectory(database) {
  const employees = database.prepare('SELECT id,name,designation,facility,mandal,phone,reg_id,status FROM employees').all();
  const labels = matchEmployeeLabels(employees);
  const contacts = new Map();
  const prescribers = new Map();
  for (const person of employees) {
    const { id, name, designation: role, facility, mandal, phone, reg_id, status } = person;
    if (reg_id && !/^(APMC-)?VERIFIED$/i.test(reg_id)) {
      const key = JSON.stringify([name, reg_id]);
      prescribers.set(key, prescribers.has(key) ? null : id);
    }
    if (status === 'Active' && name && ['anm','phc_officer','specialist','diagnostic_center','diagnostic_centre'].includes(role)) {
      contacts.set(id, { id, name, role, facility, mandal: areaName(mandal), phone: workPhone(phone) });
    }
  }
  return (id, signature, regId) => {
    // An explicit but stale ID must never silently resolve to a different employee.
    if (id) return contacts.get(id) || null;
    if (regId) return contacts.get(prescribers.get(JSON.stringify([signature, regId]))) || null;
    const match = labels.get(signature);
    return match?.attribution === 'signature' ? contacts.get(match.id) || null : null;
  };
}

// The only identity fields permitted are contact details from the employee directory.
export function districtRecords(query, database, loadPatients, now = new Date()) {
  const filters = parseFilters(query);
  if (!filters) return null;
  const { kind, page, limit } = filters;
  const today = ist(now.getTime());
  const patients = loadPatients();
  const contactFor = contactDirectory(database);
  const areas = new Map(patients.map(p => [p.id, areaName(p.mandal)]));
  const rows = [];
  function add(mandal, month, status, risk = null, overdue = false, contact = null) {
    if ((filters.mandal && filters.mandal !== mandal) || (filters.risk && filters.risk !== risk) ||
        (filters.month && filters.month !== month) || (filters.overdue !== null && filters.overdue !== overdue)) return;
    rows.push({ mandal, month, status, risk, overdue, contact });
  }
  const monthOf = value => eventMonth(value, now.getTime());
  const areaFor = item => areas.get(item.patient_id) || areaName(item.mandal);
  if (kind === 'scans' || kind === 'screenedPatients') {
    for (const patient of patients) {
      const scans = scansFor(patient);
      if (kind === 'screenedPatients') {
        if (scans.length) {
          const contacts = scans.map(s => contactFor(s.actorId, s.actorSignature));
          add(areas.get(patient.id), null, 'Screened', null, false,
            contacts.every(c => c === contacts[0]) ? contacts[0] : null);
        }
      } else {
        for (const scan of scans) add(areas.get(patient.id), monthOf(scan.date), 'Scan recorded', scan.risk, false,
          contactFor(scan.actorId, scan.actorSignature));
      }
    }
  } else if (kind === 'followups') {
    for (const task of database.prepare(`SELECT f.patient_id,f.mandal,f.due_date,f.assigned_to,
      coalesce(f.assigned_employee_id,e.author_id) AS employee_id FROM followups f LEFT JOIN encounters e
      ON f.id=e.next_task_id AND f.patient_id=e.patient_id WHERE f.status='pending'`).all()) {
      const due = task.due_date?.slice(0,10);
      const dated = isoDay.test(due);
      add(areaFor(task), dated ? due.slice(0,7) : null, 'Pending follow-up', null, dated && due < today,
        contactFor(task.employee_id, task.assigned_to));
    }
  } else if (kind === 'labs') {
    for (const lab of database.prepare(`SELECT patient_id,created_at,ordering_employee_id,ordered_by FROM lab_orders WHERE lower(status)
      NOT IN ('report ready', 'completed', 'cancelled', 'canceled', 'rejected')`).all()) {
      add(areaFor(lab), monthOf(lab.created_at), 'Pending laboratory order', null, false, contactFor(lab.ordering_employee_id, lab.ordered_by));
    }
  } else if (kind === 'refills') {
    for (const refill of database.prepare(`SELECT p.patient_id,p.prescribed_by,p.prescriber_reg_id, max(e.created_at) AS requested_at
      FROM prescriptions p LEFT JOIN prescription_events e ON e.prescription_id=p.id AND e.action='request'
      WHERE p.status='Refill Requested' GROUP BY p.id`).all()) {
      add(areaFor(refill), monthOf(refill.requested_at), 'Refill requested', null, false,
        contactFor(null, refill.prescribed_by, refill.prescriber_reg_id));
    }
  } else if (kind === 'referrals') {
    for (const patient of patients) {
      if (!patient.referral && patient.status !== 'referred_to_specialist') continue;
      const date = patient.referral?.referralDate;
      const legacy = typeof date === 'string' && /^\d{1,2} [A-Za-z]{3,4} \d{4}$/.test(date) ? Date.parse(date + ' UTC') : NaN;
      add(areas.get(patient.id), Number.isFinite(legacy) ? monthOf(new Date(legacy).toISOString()) : monthOf(date), 'Referred',
        null, false, contactFor(patient.referral?.referringEmployeeId, patient.referral?.referringDoctor));
    }
  } else if (kind === 'registrations' || kind === 'patients') {
    const registrations = new Map(patients.map(p => [p.id, p]));
    for (const row of database.prepare('SELECT id,created_at FROM patients').all()) {
      const patient = registrations.get(row.id);
      if (patient) {
        const actor = Array.isArray(patient.timeline) && patient.timeline.find(e =>
          e?.action === 'Patient Registration & Medical History Completed')?.actor;
        add(areas.get(row.id), monthOf(row.created_at), 'Registered', null, false,
          contactFor(patient.registrationEmployeeId, Object.hasOwn(patient, 'registrationEmployeeId') ? null : actor));
      }
    }
  } else {
    for (const row of database.prepare('SELECT patient_id,mandal,created_at,risk_level,screened_employee_id,screened_by FROM anm_ncd_screenings').all()) {
      add(areaFor(row), monthOf(row.created_at), 'NCD screening', ncdRisk.get(row.risk_level) || 'unclassified',
        false, contactFor(row.screened_employee_id, row.screened_by));
    }
  }
  rows.sort((a,b) => Number(b.overdue) - Number(a.overdue) || (b.month || '').localeCompare(a.month || '') ||
    a.mandal.localeCompare(b.mandal) || (a.risk || '').localeCompare(b.risk || ''));
  return { success: true, kind, page, limit, total: rows.length, rows: rows.slice((page - 1) * limit, page * limit) };
}

router.get('/collector/records', requireRole('collector', 'district_admin'), (req,res) => {
  res.set('Cache-Control', 'private, no-store');
  const result = districtRecords(req.query, db, getAllPatientObjects);
  if (!result) return res.status(400).json({ success: false, message: 'Invalid district record filters.' });
  return res.json(result);
});

export default router;
