import crypto from 'node:crypto';
import { synthetic } from './runtimeMode.js';

export function relayConfigured() {
  try {
    const url = new URL(process.env.OTP_DELIVERY_URL);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search &&
      !url.hash && process.env.OTP_DELIVERY_TOKEN?.trim().length >= 24;
  } catch {
    return false;
  }
}

function digest(key, otp) {
  return crypto.createHmac('sha256', process.env.AUTH_SECRET || 'synthetic-otp')
    .update(JSON.stringify([synthetic, key, otp])).digest('hex');
}

export async function sendChallenge(db, {key, email, kind, payload}) {
  const otp = String(crypto.randomInt(100000, 1000000));
  const expiresAt = Date.now() + 300000;
  const hash = digest(key, otp);
  db.prepare(`INSERT INTO otp_challenges (key, kind, email, otp_hash, payload_json, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET email = excluded.email, otp_hash = excluded.otp_hash,
    payload_json = excluded.payload_json, expires_at = excluded.expires_at`)
    .run(key, kind, email, hash, JSON.stringify(payload), expiresAt);
  if (synthetic) return {demoOtp: otp, expiresAt};
  try {
    if (!relayConfigured()) throw Error();
    const response = await fetch(process.env.OTP_DELIVERY_URL, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: {Authorization: 'Bearer ' + process.env.OTP_DELIVERY_TOKEN, 'Content-Type':'application/json'},
      body: JSON.stringify({email, code:otp, purpose:kind, expiresAt}),
    });
    if (!response.ok) throw Error();
    return {expiresAt};
  } catch {
    db.prepare('DELETE FROM otp_challenges WHERE key = ? AND otp_hash = ?').run(key, hash);
    return null;
  }
}

export function validChallenge(db, challenge, code) {
  const payload = JSON.parse(challenge.payload_json || '{}');
  const expected = digest(challenge.key, code);
  if (/^[a-f0-9]{64}$/.test(challenge.otp_hash) && crypto.timingSafeEqual(
    Buffer.from(expected), Buffer.from(challenge.otp_hash))) return true;
  payload.attempts = (payload.attempts || 0) + 1;
  if (payload.attempts >= 5) db.prepare('DELETE FROM otp_challenges WHERE key = ?').run(challenge.key);
  else db.prepare('UPDATE otp_challenges SET payload_json = ? WHERE key = ?').run(JSON.stringify(payload), challenge.key);
  return false;
}
