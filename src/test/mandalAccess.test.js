import { expect, it, vi } from 'vitest';
import { getPhcAnmDemoEmployees } from '../../server/phcAnmDemoAccounts.js';
import { staffCatchment, resolveGeoRouting } from '../services/referralRoutingService.js';

vi.mock('../../server/db.js', () => ({}));
import { filterPatientRecordsForAuth } from '../../server/authMiddleware.js';

const employees = getPhcAnmDemoEmployees();

it.each(['Tajangi', 'Lambasingi', 'Lothugedda', 'Korukonda'])(
  'matches both mandal spellings only for the assigned PHC at %s',
  (facility) => {
    const assignedPhc = { name: facility + ' Primary Health Centre' };
    const patients = ['Chintapalle', 'Chintapalli'].map(mandal => ({ mandal, assignedPhc }));
    for (const designation of ['phc_officer', 'anm']) {
      const user = employees.find(e => e.designation === designation && e.facility.startsWith(facility + ' '));
      expect(user).toBeDefined();
      const route = staffCatchment(user);
      expect(resolveGeoRouting(route.mandal, '', route.phcId).phc.name).toBe(assignedPhc.name);
      for (const mandal of [user.mandal, 'Chintapalle']) {
        const auth = { designation, user: { ...user, mandal } };
        expect(filterPatientRecordsForAuth(auth, [
          ...patients,
          { mandal: 'Paderu', assignedPhc },
          { mandal: 'Chintapalle', assignedPhc: { name: 'Other Primary Health Centre' } },
          { mandal: 'Chintapalle' },
          { assignedPhc },
        ])).toEqual(patients);
      }
    }
  }
);
