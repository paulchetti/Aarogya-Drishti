import express from 'express';
import { requireRole } from './authMiddleware.js';
import { db } from './db.js';
import { matchEmployeeLabels, workPhone } from './anmAttribution.js';
import { areaName } from './collectorAnalytics.js';

const router = express.Router();
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });
function isoDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(T|$)/.test(value)) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(value.slice(0, 10)).toISOString().slice(0, 10) !== value.slice(0, 10)) return null;
  return day.format(time);
}

// Never expose an activity's source record, clinical fields, free text or patient linkage.
export function anmPerformance({ employees, screenings, followups }, now = new Date()) {
  const today = day.format(now);
  const [year, month] = today.split('-').map(Number);
  const workers = new Map();
  const doctors = [];
  const byLabel = matchEmployeeLabels(employees);
  const unattributed = { screenings: 0, followups: 0 };
  const months = new Set(Array.from({ length: 6 }, (_, i) =>
    new Date(Date.UTC(year, month - 6 + i, 1)).toISOString().slice(0, 7)));
  for (const employee of employees) {
    const { id, name, designation, facility, mandal, status } = employee;
    const phone = status === 'Active' ? workPhone(employee.phone) : null;
    if (status === 'Active' && ['phc_officer', 'specialist'].includes(designation)) {
      doctors.push({ id, name, facility: facility || 'Unassigned', mandal: areaName(mandal), status, role: designation, phone });
    }
    if (designation !== 'anm') continue;
    workers.set(id, {
      id, name, mandal: areaName(mandal), facility: facility || 'Unassigned', status, phone,
      screenings: 0, assigned: 0, completed: 0, pending: 0, overdue: 0, outreach: 0,
      activities: [], monthly: new Map(),
    });
  }
  function resolve(id, label, mandal) {
    const match = id ? { id, attribution: 'verified' } : byLabel.get(label);
    if (!match) return null;
    const worker = workers.get(match.id);
    if (!worker || (!id && (worker.mandal === 'Unassigned' || worker.mandal !== areaName(mandal)))) return null;
    return { worker, attribution: match.attribution };
  }
  function increment(worker, field, date) {
    worker[field]++;
    if (!date) return;
    const monthKey = date.slice(0, 7);
    months.add(monthKey);
    if (!worker.monthly.has(monthKey)) worker.monthly.set(monthKey, {});
    const metrics = worker.monthly.get(monthKey);
    metrics[field] = (metrics[field] || 0) + 1;
  }
  for (const row of screenings) {
    const match = resolve(row.screened_employee_id, row.screened_by, row.mandal);
    if (!match) { unattributed.screenings++; continue; }
    const date = isoDay(row.created_at);
    increment(match.worker, 'screenings', date);
    match.worker.activities.push({ type: 'screening', date, status: 'recorded', dueDate: null,
      completedDate: null, overdue: false, attribution: match.attribution });
  }
  for (const row of followups) {
    const status = ['completed', 'pending', 'cancelled'].includes(row.status) ? row.status : 'unknown';
    const date = isoDay(row.created_at);
    const dueDate = isoDay(row.due_date);
    const completedDate = status === 'completed' ? isoDay(row.updated_at) : null;
    const overdue = status === 'pending' && Boolean(dueDate && dueDate < today);
    const owner = resolve(row.assigned_employee_id, row.assigned_to, row.mandal);
    if (owner) {
      const { worker, attribution } = owner;
      increment(worker, 'assigned', date);
      if (status === 'completed') increment(worker, 'completed', completedDate);
      if (status === 'pending') worker.pending++;
      if (overdue) worker.overdue++;
      worker.activities.push({ type: 'followup', date, status, dueDate, completedDate, overdue, attribution });
    } else {
      unattributed.followups++;
    }
    // Assignment and work performed are distinct, even when both refer to the same employee.
    const performer = status === 'completed' && workers.get(row.completed_employee_id);
    if (performer) {
      increment(performer, 'outreach', completedDate);
      performer.activities.push({ type: 'outreach', date: completedDate, status, dueDate, completedDate,
        overdue: false, attribution: 'verified' });
    }
  }
  const calendar = [...months].sort();
  const result = [...workers.values()].map(({ monthly, activities, ...worker }) => ({
    ...worker,
    history: calendar.map(month => ({ month, screenings: 0, assigned: 0, completed: 0, outreach: 0, ...monthly.get(month) })),
    activities: activities.sort((a, b) => (b.date || '').localeCompare(a.date || '')),
  })).sort((a, b) => a.mandal.localeCompare(b.mandal) || a.name.localeCompare(b.name));
  doctors.sort((a, b) => a.mandal.localeCompare(b.mandal) || a.name.localeCompare(b.name));
  return { success: true, generatedAt: now.toISOString(), workers: result, doctors, unattributed };
}

router.get('/collector/performance', requireRole('collector', 'district_admin'), (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  return res.json(anmPerformance({
    employees: db.prepare('SELECT id, name, designation, mandal, facility, status, reg_id, phone FROM employees').all(),
    screenings: db.prepare('SELECT screened_employee_id, screened_by, mandal, created_at FROM anm_ncd_screenings').all(),
    followups: db.prepare(`SELECT assigned_employee_id, assigned_to, completed_employee_id, mandal,
      created_at, updated_at, due_date, status FROM followups`).all(),
  }));
});

export default router;
