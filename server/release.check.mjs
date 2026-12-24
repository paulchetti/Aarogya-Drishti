// Run inside a disposable production image with --network none, without mounts.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { once } from 'node:events';
import { spawnSync } from 'node:child_process';
import { hashPassword } from '../src/services/cryptoHash.js';

assert.equal(process.env.NODE_ENV, 'production');
assert.ok(!existsSync('.env') && !process.env.SYNTHETIC_TRIAL && !process.env.AUTH_SECRET);
assert.ok(!Object.keys(process.env).some(k => /^(SUPABASE_|GEMINI_|AI_PROVIDER)/.test(k)));
assert.notEqual(process.getuid(), 0);
assert.ok(!existsSync('node_modules/vitest'));
Object.assign(process.env, { DB_PATH: ':memory:', UPLOADS_DIR: '/tmp/release-uploads' });
const missing = spawnSync(process.execPath, ['server/index.js'], { encoding: 'utf8', timeout: 5000 });
assert.match(missing.stderr, /Set AUTH_SECRET/);
process.env.AUTH_SECRET = randomBytes(40).toString('hex');
const { createApp } = await import('./index.js');
const { db } = await import('./db.js');
for (const table of ['employees', 'patients', 'citizens']) {
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n, 0);
}
const server = createApp().listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
async function api(path, status, body, token) {
  const response = await fetch(base + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, status, path + ' returned ' + response.status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.json();
}
try {
  const html = await (await fetch(base)).text();
  assert.match(html, /id="root"/);
  for (const [, url] of html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)) {
    const file = await fetch(base + url);
    assert.equal(file.status, 200);
    assert.doesNotMatch(file.headers.get('content-type'), /html/);
    assert.doesNotMatch(await file.text(), /Private trial · Use fictional/);
  }
  assert.deepEqual(await api('health', 200), { ok:true });
  await api('patients', 401);
  await api('auth/demo-session', 403, {});
  for (const path of ['citizen/request-otp','citizen/verify-otp','auth/forgot-password/request','citizen/aadhaar/exchange']) {
    assert.equal((await api(path, 503, {})).demoOtp, undefined);
  }
  console.log('PASS clean boot, required secret, frontend, privacy, disabled demo, OTP and Aadhaar');
  const password = randomBytes(18).toString('hex');
  db.prepare(`INSERT INTO employees (id,designation,role,name,username,password_hash,created_at)
    VALUES ('test','phc_officer','Doctor','Test Doctor','local-test',?,?)`).run(hashPassword(password), new Date().toISOString());
  const { token } = await api('auth/login', 200, { username: 'local-test', password });
  assert.ok(token);
  await api('auth/session', 200, undefined, token);
  const imageBase64 = 'data:image/jpeg;base64,' + readFileSync('dist/samples/sample_buccal.jpg').toString('base64');
  assert.equal(process.env.CLINICAL_AI_ENABLED, undefined);
  assert.equal((await api('ai/analyze', 503, {imageBase64, imagingConsent:true}, token)).code, 'AI_REVIEW_REQUIRED');
  assert.equal((await api('ai/chat', 503, {prompt:'Synthetic test'}, token)).code, 'AI_REVIEW_REQUIRED');
  assert.equal((await api('research/oral-model/status', 200, undefined, token)).available, false);
  process.env.CLINICAL_AI_ENABLED = '1';
  try {
    await api('ai/analyze', 403, {imageBase64}, token);
    await api('ai/analyze', 400, { imageBase64: 'invalid', imagingConsent:true }, token);
    assert.equal((await api('ai/analyze', 503, {imageBase64, imagingConsent:true}, token)).code, 'AI_UNAVAILABLE');
  } finally {
    delete process.env.CLINICAL_AI_ENABLED;
  }
  const times = [];
  await Promise.all(Array.from({length:10}, async () => {
    for (let n=0;n<20;n++) {
      const start = performance.now();
      assert.deepEqual((await api('patients', 200, undefined, token)).patients, []);
      times.push(performance.now()-start);
    }
  }));
  console.log('PASS staff login, AI unavailable, 200 empty patient reads at concurrency 10, p95 ms', Math.ceil(times.sort((a,b)=>a-b)[189]));
  await api('auth/logout', 200, {}, token);
  await api('auth/session', 401, undefined, token);
  console.log('PASS logout revocation');
} finally {
  server.close();
}
