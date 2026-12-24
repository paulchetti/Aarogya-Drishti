import assert from 'node:assert/strict';
import { ITDA_PADERU_MANDALS, staffCatchment } from '../src/services/referralRoutingService.js';
import { DEPARTMENT_CONFIGS, validateUsernameFormat } from '../src/services/employeeAuthService.js';

export function getPendingPhcRoster() {
  const rows = [];
  const facilities = new Set();
  const usernames = new Set();
  const slug = text => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const {mandal, phcs} of ITDA_PADERU_MANDALS) {
    for (const phc of phcs) {
      assert.ok(phc.id && !facilities.has(phc.id), 'Missing or duplicate PHC ID');
      facilities.add(phc.id);
      const location = phc.name.replace(/ Primary Health Centre$/, '');
      for (const designation of ['phc_officer', 'anm']) {
        const facility = designation === 'anm' ? location + ' Sub-Centre' : phc.name;
        const username = DEPARTMENT_CONFIGS[designation].prefix + slug(mandal) + '.' + slug(location) + '.01';
        assert.ok(validateUsernameFormat(designation, username).isValid);
        assert.ok(!usernames.has(username));
        assert.equal(staffCatchment({mandal,facility})?.phcId, phc.id);
        usernames.add(username);
        rows.push({designation,username,facility,mandal});
      }
    }
  }
  assert.ok(facilities.size > 0 && usernames.size === 2 * facilities.size);
  return rows;
}
