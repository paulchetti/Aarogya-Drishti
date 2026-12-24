import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

test('Resend is opt-in, restricted to a configured sender and fails closed', async t => {
  t.mock.method(process, 'loadEnvFile', () => {});
  for (const key of Object.keys(process.env)) {
    if (/^(OTP_|RESEND_|SYNTHETIC_TRIAL)/.test(key)) delete process.env[key];
  }
  Object.assign(process.env, {
    NODE_ENV: 'production', AUTH_SECRET: randomUUID(),
    RESEND_API_KEY: 're_' + randomUUID(), OTP_FROM_EMAIL: 'sender@example.invalid',
  });
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE otp_challenges(key TEXT PRIMARY KEY,kind TEXT,email TEXT,otp_hash TEXT,payload_json TEXT,expires_at INTEGER)');
  const { relayConfigured, sendChallenge, validChallenge } = await import('./otpDelivery.js');
  const sender = process.env.OTP_FROM_EMAIL;
  const challenge = {key:'test', kind:'citizen_login', email:'test@example.invalid', payload:{name:'Never sent'}};
  const current = () => db.prepare('SELECT * FROM otp_challenges').get();
  let response, observed;
  const mock = t.mock.method(globalThis,'fetch', async (url, opts) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.headers.Authorization, 'Bearer ' + process.env.RESEND_API_KEY);
    assert.ok(opts.signal);
    observed = JSON.parse(opts.body);
    return response;
  });
  assert.equal(relayConfigured(), false);
  process.env.OTP_DELIVERY_PROVIDER = 'off';
  assert.equal(await sendChallenge(db,challenge),null);
  assert.equal(mock.mock.callCount(),0);
  process.env.OTP_DELIVERY_PROVIDER = 'resend';
  for (const from of ['', 'onboarding@resend.dev', 'a@example.invalid,b@example.invalid']) {
    process.env.OTP_FROM_EMAIL = from;
    assert.equal(relayConfigured(), false);
  }
  process.env.OTP_FROM_EMAIL = sender;
  assert.equal(relayConfigured(), true);
  assert.equal(await sendChallenge(db, {...challenge, email:'a@example.invalid,b@example.invalid'}),null);
  assert.equal(mock.mock.callCount(),0);
  response = Response.json({id:randomUUID()});
  const out = await sendChallenge(db,challenge);
  assert.deepEqual(Object.keys(out),['expiresAt']);
  assert.deepEqual(observed.to,[challenge.email]);
  assert.equal(observed.from,sender);
  assert.ok(!JSON.stringify(observed).includes(challenge.payload.name));
  assert.ok(validChallenge(db,current(),observed.text.match(/\d{6}/)[0]));
  for (response of [Response.json({}), new Response(null,{status:403}), new Response(null,{status:302})]) {
    assert.equal(await sendChallenge(db,challenge),null);
    assert.equal(current(),undefined);
  }
  assert.equal(mock.mock.callCount(),4);
});
