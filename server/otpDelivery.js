import crypto from 'node:crypto';
import { synthetic } from './runtimeMode.js';

function singleAddress(value) {
  return typeof value === 'string' && value.length <= 254 &&
    /^[^\s@,;<>"]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value);
}

export function relayConfigured() {
  const provider = process.env.OTP_DELIVERY_PROVIDER ?? 'relay';
  if (provider === 'resend') {
    const from = process.env.OTP_FROM_EMAIL;
    return singleAddress(from) && !/@(?:[^@]*\.)?resend\.dev$/i.test(from) &&
      /^re_[^\s]{20,}$/.test(process.env.RESEND_API_KEY || '');
  }
  if (provider !== 'relay') return false;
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
    if (!relayConfigured() || !singleAddress(email)) throw Error();
    const resend = process.env.OTP_DELIVERY_PROVIDER === 'resend';
    const url = resend ? 'https://api.resend.com/emails' : process.env.OTP_DELIVERY_URL;
    const token = resend ? process.env.RESEND_API_KEY : process.env.OTP_DELIVERY_TOKEN;
    const message = resend ? {
      from: process.env.OTP_FROM_EMAIL,
      to: [email],
      subject: kind === 'employee_recovery' ? 'Aarogya Drishti password reset' : 'Aarogya Drishti sign-in',
      text: `Your verification code is ${otp}. It expires in five minutes. Do not share it. If you did not request this code, ignore this email.`,
    } : {email, code:otp, purpose:kind, expiresAt};
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: {Authorization: 'Bearer ' + token, 'Content-Type':'application/json'},
      body: JSON.stringify(message),
    });
    if (!response.ok) throw Error();
    if (resend) {
      const accepted = await response.json();
      if (typeof accepted?.id !== 'string' || !accepted.id.trim()) throw Error();
    }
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
