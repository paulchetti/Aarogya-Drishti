import express from 'express';
import { requireRole } from './authMiddleware.js';
import { db, getAllPatientObjects } from './db.js';
import { ASR_DISTRICT_MANDALS } from '../src/services/referralRoutingService.js';

const router = express.Router();
const clean = value => typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, ' ') : '';
const key = value => clean(value).replace(/[^a-z0-9]/g, '');
// The only geography labels allowed in responses come from the district directory.
const directory = new Map(ASR_DISTRICT_MANDALS.map(({ mandal }) => [key(mandal), mandal]));
directory.set('chintapalle', 'Chintapalli');
directory.set('gudemkothaveedhi', 'G.K. Veedhi');
directory.set('paderucentral', 'Paderu');
export const areaName = value => directory.get(key(value)) || 'Unassigned';
const localDate = ms => new Date(ms + 330 * 60000).toISOString().slice(0, 10);
const emptyRisk = () => ({ high: 0, moderate: 0, low: 0, unclassified: 0 });

function concern(report) {
  if (report.classification === 'INDETERMINATE' || report.imageQuality === 'INADEQUATE') return 'unclassified';
  const score = report.screeningScore?.riskClassification;
  if (score) {
    if (['HIGH_VISUAL_CONCERN', 'VERY_HIGH_VISUAL_CONCERN'].includes(score)) return 'high';
    if (score === 'MODERATE_VISUAL_CONCERN') return 'moderate';
    if (score === 'LOW_VISUAL_CONCERN') return 'low';
    return 'unclassified';
  }
  if (['OPMD_HIGH_RISK', 'SUSPICIOUS_MALIGNANCY'].includes(report.classification)) return 'high';
  if (['NORMAL', 'BENIGN', 'OPMD_LOW_RISK'].includes(report.classification)) return 'low';
  return 'unclassified';
}

export function scansFor(patient) {
  const history = Array.isArray(patient.screeningHistory) ? patient.screeningHistory : [];
  const photos = Array.isArray(patient.oralPhotos) ? patient.oralPhotos : [];
  const scans = new Map();
  for (const entry of history) {
    if (!entry?.report || typeof entry.report !== 'object') continue;
    const id = entry.photo?.offlineReport?.id || entry.id || Symbol();
    if (!scans.has(id)) scans.set(id, {
      risk: concern(entry.report), date: entry.createdAt || entry.report.timestamp,
      actorId: entry.actorId || null, actorSignature: entry.report.doctorAgreement?.clinicianName || null,
    });
  }
  // aiAssessment mirrors the most recent screening. Count it only on legacy records.
  const legacy = patient.aiAssessment;
  if (!scans.size && (legacy?.classification || legacy?.screeningScore || legacy?.finding)) {
    scans.set('legacy', { risk: concern(legacy), date: legacy.timestamp || legacy.createdAt,
      actorId: null, actorSignature: legacy.doctorAgreement?.clinicianName || null });
  }
  for (const photo of photos) {
    const offline = photo?.offlineReport;
    if (offline?.id && !scans.has(offline.id)) {
      scans.set(offline.id, { risk: 'unclassified', date: offline.createdAt, actorId: photo.actorId || null, actorSignature: null });
    }
  }
  return [...scans.values()];
}

export function collectorOverview({ patients, followups, labs, refills, ncdScreenings }, now = new Date()) {
  const today = localDate(now.getTime());
  const [year, month] = today.split('-').map(Number);
  const trends = Array.from({ length: 6 }, (_, i) => ({
    month: new Date(Date.UTC(year, month - 7 + i, 1)).toISOString().slice(0, 7),
    scans: 0, high: 0,
  }));
  const totals = { patients: patients.length, scans: 0, screenedPatients: 0, mandals: 0,
    villages: 0, facilities: 0, referrals: 0, ncdScreenings };
  const pending = { followups: followups.length, overdue: 0, labs, refills };
  const risk = emptyRisk();
  const groups = new Map();
  const patientAreas = new Map();
  let undatedScans = 0;
  function group(mandal) {
    if (!groups.has(mandal)) groups.set(mandal, {
      mandal, patients: 0, scans: 0, screenedPatients: 0, ...emptyRisk(),
      followups: 0, overdue: 0, villages: new Set(), facilities: new Set(),
    });
    return groups.get(mandal);
  }
  for (const patient of patients) {
    const area = group(areaName(patient.mandal));
    patientAreas.set(patient.id, area);
    area.patients++;
    const village = clean(patient.village);
    const facility = clean(patient.assignedPhc?.name || patient.assignedPhc?.facility ||
      patient.phcName || patient.facility).replace(/primary health cent(?:re|er)|\bphc\b/g, '').trim();
    if (village) area.villages.add(village);
    if (facility) area.facilities.add(facility);
    if (patient.referral || patient.status === 'referred_to_specialist') totals.referrals++;
    const scans = scansFor(patient);
    if (scans.length) {
      totals.screenedPatients++;
      area.screenedPatients++;
    }
    for (const scan of scans) {
      totals.scans++;
      area.scans++;
      risk[scan.risk]++;
      area[scan.risk]++;
      const time = typeof scan.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(scan.date)
        ? Date.parse(scan.date) : NaN;
      if (!Number.isFinite(time) || time > now.getTime()) {
        undatedScans++;
        continue;
      }
      const bucket = trends.find(t => t.month === localDate(time).slice(0, 7));
      if (bucket) {
        bucket.scans++;
        if (scan.risk === 'high') bucket.high++;
      }
    }
  }
  for (const task of followups) {
    const area = patientAreas.get(task.patient_id) || group(areaName(task.mandal));
    area.followups++;
    const due = task.due_date?.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(due) && due < today) {
      area.overdue++;
      pending.overdue++;
    }
  }
  const areas = [...groups.values()].map(area => {
    totals.villages += area.villages.size;
    totals.facilities += area.facilities.size;
    if (area.mandal !== 'Unassigned' && area.patients) totals.mandals++;
    return { ...area, villages: area.villages.size, facilities: area.facilities.size };
  }).sort((a, b) => b.high - a.high || b.scans - a.scans || a.mandal.localeCompare(b.mandal));
  const evidence = trends.slice(-3).map(({ month, scans }) => ({ month, scans }));
  const forecast = evidence.every(row => row.scans > 0) ? {
    month: today.slice(0, 7),
    scans: Math.round(evidence.reduce((sum, row) => sum + row.scans, 0) / 3),
    method: 'Mean monthly scan volume over the previous three complete months',
    evidence,
  } : null;
  return { success: true, generatedAt: now.toISOString(), totals, risk, pending, areas, trends, forecast, undatedScans };
}

router.get('/collector/overview', requireRole('collector', 'district_admin'), (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  return res.json(collectorOverview({
    patients: getAllPatientObjects(),
    followups: db.prepare("SELECT patient_id, mandal, due_date FROM followups WHERE status = 'pending'").all(),
    labs: db.prepare(`SELECT COUNT(*) AS n FROM lab_orders WHERE lower(status)
      NOT IN ('report ready', 'completed', 'cancelled', 'canceled', 'rejected')`).get().n,
    refills: db.prepare("SELECT COUNT(*) AS n FROM prescriptions WHERE status = 'Refill Requested'").get().n,
    ncdScreenings: db.prepare('SELECT COUNT(*) AS n FROM anm_ncd_screenings').get().n,
  }));
});

export default router;
