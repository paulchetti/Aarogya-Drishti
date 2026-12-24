import assert from 'node:assert/strict';
import test from 'node:test';
import { tmpdir } from 'node:os';

// Use the real access policy with an isolated SQLite database, without reading .env.
Object.assign(process.env, { NODE_ENV: 'test', DB_PATH: ':memory:', UPLOADS_DIR: tmpdir() });
const { canAccessPatientRecord } = await import('./authMiddleware.js');
const { getPhcAnmDemoEmployees } = await import('./phcAnmDemoAccounts.js');
const { getPendingPhcRoster } = await import('./phcRoster.js');
const { ITDA_PADERU_MANDALS, staffCatchment } = await import('../src/services/referralRoutingService.js');

const records = ITDA_PADERU_MANDALS.flatMap(({mandal,phcs}) =>
  phcs.map(assignedPhc => ({mandal,assignedPhc})));
const legacy = getPhcAnmDemoEmployees();
const legacyNames = new Map(legacy.map(user => [staffCatchment(user).phcId, user.mandal]));

for (const [label, workers] of [['legacy', legacy], ['pending', getPendingPhcRoster()]]) {
  test(label + ' staff can access only their own PHC under either mandal spelling', () => {
    const slots = new Set();
    for (const user of workers) {
      const auth = {user, designation:user.designation, userType:'employee'};
      const route = staffCatchment(user);
      assert.ok(route);
      const slot = user.designation + '/' + route.phcId;
      assert.ok(!slots.has(slot), slot);
      slots.add(slot);
      for (const record of records) {
        const expected = record.assignedPhc.id === route.phcId;
        for (const mandal of [record.mandal, legacyNames.get(record.assignedPhc.id)]) {
          assert.equal(canAccessPatientRecord(auth, {...record,mandal}), expected,
            slot + ' at ' + mandal + '/' + record.assignedPhc.id);
        }
        if (expected) {
          assert.equal(canAccessPatientRecord(auth, {...record,mandal:'Other mandal'}), false);
          assert.equal(canAccessPatientRecord(auth, {mandal:record.mandal}), false);
        }
      }
    }
    for (const {assignedPhc} of records) {
      for (const role of ['phc_officer','anm']) assert.ok(slots.has(role + '/' + assignedPhc.id));
    }
  });
}
