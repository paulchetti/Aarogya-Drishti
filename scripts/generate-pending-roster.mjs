// Local-only planning worksheet. Never create accounts or overwrite edited rosters.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { getPendingPhcRoster } from '../server/phcRoster.js';
import { PHC_ANM_LOGIN_DIRECTORY } from '../server/phcAnmDemoAccounts.js';

const template = new URL('../docs/staff-onboarding-template.csv', import.meta.url);
const output = new URL('../docs/pending-phc-staff.csv', import.meta.url);
const header = readFileSync(template, 'utf8').trim();
assert.equal(header, 'designation,name,username,mandal,facility,regId,phone,email,subSpecialty,mustChangePassword');
const rows = [header];
const roster = getPendingPhcRoster();
const reserved = new Set(PHC_ANM_LOGIN_DIRECTORY.flatMap(d => [d.phcUsername, d.anmUsername]));
for (const {designation,username,facility,mandal} of roster) {
  assert.ok(!reserved.has(username));
  const fields = [designation,'',username,mandal,facility,'','','','','true'];
  assert.ok(fields.every(v => !/^[=+@-]|[,"\r\n]/.test(v)), 'Unsafe CSV field');
  rows.push(fields.join(','));
}
const csv = rows.join('\n') + '\n';
try {
  writeFileSync(output, csv, {flag:'wx'});
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  if (readFileSync(output, 'utf8').replaceAll('\r\n','\n') !== csv) {
    throw Error('Existing worksheet differs. Archive it securely before regenerating.');
  }
}
console.log(new Set(roster.map(r => r.mandal)).size, 'mandals,', roster.length/2, 'PHCs,', roster.length, 'unique pending role slots.');
