import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PrescriptionModal from '../components/clinical/PrescriptionModal';
import { issueOrders, validateOrders } from '../../server/prescriptions.js';

const auth = { user: { designation: 'specialist', name: 'Test clinician', regId: 'TEST-123' } };
const patient = { id: 'p', name: 'Test patient' };
const order = {
  medicationName: 'Test item', strength: 'Test strength', dosage: 'Test dose', route: 'Test route',
  duration: 'Test duration', frequency: 'Test frequency', instructions: 'Test instructions',
  startDate: '2026-02-28', authorizedRefills: 0,
};

describe('Medication order safeguards', () => {
  it('requires each clinical field and an explicit refill count', () => {
    for (const key of Object.keys(order)) {
      expect(validateOrders(auth, [{ ...order, [key]: undefined }])).toBeTruthy();
    }
    for (const invalid of [{ startDate: '2026-02-29' }, { authorizedRefills: -1 }, { authorizedRefills: 1.2 }]) {
      expect(validateOrders(auth, [{ ...order, ...invalid }])).toBeTruthy();
    }
    expect(validateOrders({ user: { ...auth.user, designation: 'system_admin' } }, [order])).toBeTruthy();
    expect(validateOrders({ user: { ...auth.user, regId: '' } }, [order])).toBeTruthy();
  });

  it('validates the complete batch before writing and uses authenticated identity', () => {
    const run = vi.fn();
    const db = { prepare: () => ({ run }) };
    expect(() => issueOrders(db, auth, patient, [order, {}], 'now')).toThrow();
    expect(run).not.toHaveBeenCalled();
    const [saved] = issueOrders(db, auth, patient, [{ ...order, prescribedBy: 'Viewer' }], 'now');
    expect(saved).toMatchObject({ prescribedBy: auth.user.name, prescriberRegId: auth.user.regId, refillsRemaining: 0 });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('does not invent clinical directions, credentials or patient associations', () => {
    const rx = { id: 'legacy', patientId: patient.id, prescriberRegId: 'APMC-VERIFIED' };
    const html = renderToStaticMarkup(<PrescriptionModal rx={rx} patient={patient} currentUser={{ name: 'Viewer' }} />);
    expect(html).toContain('Incomplete order');
    expect(html).not.toMatch(/APMC-VERIFIED|Viewer|After meals|Daily|Cryptographically Signed/);
    expect(renderToStaticMarkup(<PrescriptionModal rx={rx} patient={{ id: 'other' }} />)).toBe('');
  });
});
