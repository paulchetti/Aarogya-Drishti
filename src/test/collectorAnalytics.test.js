import { describe, expect, it, vi } from 'vitest';
import { collectorOverview, scansFor } from '../../server/collectorAnalytics.js';
import { requireRole } from '../../server/authMiddleware.js';

vi.mock('../../server/db.js', () => ({ db: {}, getAllPatientObjects: vi.fn() }));
vi.mock('../../server/authMiddleware.js', () => ({ requireRole: vi.fn(() => () => {}) }));

const now = new Date('2026-01-31T19:00:00Z'); // February 1 IST
const build = (patients = [], followups = []) =>
  collectorOverview({ patients, followups, labs: 4, refills: 1, ncdScreenings: 5 }, now);
const screening = (id, createdAt, classification = 'NORMAL') => ({ id, createdAt, report: { classification } });

describe('Collector district analytics', () => {
  it('restricts the route to district leadership and does not invent activity on an empty database', () => {
    expect(requireRole).toHaveBeenCalledWith('collector', 'district_admin');
    const result = build();
    expect(result.totals.scans).toBe(0);
    expect(result.areas).toEqual([]);
    expect(result.forecast).toBeNull();
    expect(result.trends.map(row => row.month)).toEqual(['2025-08','2025-09','2025-10','2025-11','2025-12','2026-01']);
  });

  it('deduplicates reports, keeps NCD separate and returns only known geography and aggregate values', () => {
    const entry = screening('private-screening', '2025-12-31T19:20:00Z', 'SUSPICIOUS_MALIGNANCY');
    entry.actorId = 'private-employee';
    entry.report.doctorAgreement = { clinicianName: 'private-signature' };
    const offline = { actorId: 'private-offline-employee', offlineReport: { id: 'private-photo', createdAt: '2025-12-01' } };
    const scans = scansFor({ screeningHistory: [entry], oralPhotos: [offline] });
    expect(scans[0]).toMatchObject({ actorId: 'private-employee', actorSignature: 'private-signature' });
    expect(scans[1].actorId).toBe('private-offline-employee');
    const result = build([
      { id: 'private-id', name: 'private-name', mandal: 'Paderu', village: 'private-village',
        assignedPhc: { name: 'private-clinic' }, screeningHistory: [entry, entry], aiAssessment: entry.report,
        referral: { notes: 'private-note' }, oralPhotos: [offline, offline] },
      { id: 'private-id2', mandal: 'private-text', aiAssessment: { classification: 'BENIGN' } },
    ], [
      { patient_id: 'private-id', due_date: '2026-01-31' },
      { patient_id: 'private-id', due_date: '2026-02-01' },
    ]);
    expect(JSON.stringify(result)).not.toContain('private');
    expect(result.totals).toEqual({ scans: 3, patients: 2, screenedPatients: 2, mandals: 1, villages: 1,
      facilities: 1, referrals: 1, ncdScreenings: 5 });
    expect(result.risk).toEqual({ high: 1, moderate: 0, low: 1, unclassified: 1 });
    expect(result.areas[0]).toMatchObject({ mandal: 'Paderu', scans: 2, followups: 2, overdue: 1 });
    expect(result.pending).toEqual({ followups: 2, overdue: 1, labs: 4, refills: 1 });
    expect(result.undatedScans).toBe(1);
    expect(result.trends.at(-1)).toMatchObject({ scans: 1, high: 1 });
    expect(result.forecast).toBeNull();
  });

  it('uses only three populated completed local calendar months for the workload estimate', () => {
    const result = build([{ id: 'p', mandal: 'Paderu', screeningHistory: [
      screening(1, '2025-11-02'), screening(2, '2025-12-02'), screening(3, '2026-01-20'),
      screening(4, '2026-01-21'), screening(5, '2026-01-31T18:32:00Z'),
      { id: 6, createdAt: '2026-01-21', report: { screeningScore: { riskClassification: 'MODERATE_VISUAL_CONCERN' } } },
    ] }]);
    expect(result.forecast).toMatchObject({ month: '2026-02', scans: 2 });
    expect(result.forecast.evidence.map(row => row.scans)).toEqual([1, 1, 3]);
    expect(result.risk.moderate).toBe(1);
  });
});
