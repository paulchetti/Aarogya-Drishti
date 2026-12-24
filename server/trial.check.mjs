// Run against the local Compose trial only. No real identities or external calls.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const base = 'http://127.0.0.1:' + Number(process.env.TRIAL_PORT || 4187);
async function post(path, body, status = 200) {
  const res = await fetch(base + '/api/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal(res.status, status, path);
  return res.json();
}
assert.equal((await (await fetch(base + '/api/health')).json()).ok, true);
assert.equal((await post('citizen/aadhaar/exchange', {}, 503)).success, false);
const email = 'trial-' + randomUUID() + '@example.invalid';
const challenge = await post('citizen/request-otp', {
  email, name: 'Trial Citizen', phone: '0000000000', mandal: 'Paderu',
});
assert.match(challenge.demoOtp, /^\d{6}$/);
const session = await post('citizen/verify-otp', { email, otp: challenge.demoOtp });
assert.ok(session.success && session.token);
const headers = { Authorization: 'Bearer ' + session.token };
if(process.env.LOCAL_FINDINGS==='1'){
  const findings=base+'/api/research/findings';
  assert.equal((await fetch(findings)).status,401);
  assert.equal((await fetch(findings,{headers})).status,403);
}
const check = await fetch(base + '/api/auth/session', { headers });
assert.equal(check.status, 200);
assert.equal(check.headers.get('cache-control'), 'no-store');
await fetch(base + '/api/auth/logout', { method: 'POST', headers });
assert.equal((await fetch(base + '/api/auth/session', { headers })).status, 401);
console.log('Local trial health, disabled Aadhaar, fictional registration, session and logout passed.');
