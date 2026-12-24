import express from 'express';
import { db } from '../db.js';
import { requireAuth } from '../authMiddleware.js';
import { activeCallForParticipant } from './callRoutes.js';

const router = express.Router();
// Live chat survives browser reconnects, stays outside medical records and database snapshots,
// and expires when the host ends the session or the call server restarts.
if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='video_calls'").get()) {
  db.exec(`
    CREATE TEMP TABLE IF NOT EXISTS call_chat (
      seq INTEGER PRIMARY KEY, call_id TEXT NOT NULL, sender_id TEXT NOT NULL,
      sender TEXT NOT NULL, audience TEXT NOT NULL, request_id TEXT NOT NULL,
      message TEXT NOT NULL, created_at TEXT NOT NULL,
      UNIQUE(call_id, sender_id, request_id)
    );
    CREATE TEMP TRIGGER IF NOT EXISTS expire_call_chat AFTER UPDATE OF status ON main.video_calls
    WHEN NEW.status <> 'active' BEGIN DELETE FROM call_chat WHERE call_id = NEW.id; END;
  `);
}

function verifyParticipant(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  const call = activeCallForParticipant(req.auth, req.params.id);
  if (!call) return res.status(403).json({ success: false, message: 'Chat is available only to participants in an active call.' });
  req.chatCall = call;
  return next();
}

function view(row, viewer) {
  return { id: row.seq, sender: row.sender, text: row.message, createdAt: row.created_at, mine: viewer === row.sender_id };
}

router.get('/calls/:id/chat', requireAuth, verifyParticipant, (req, res) => {
  const viewer = req.auth.user.id;
  const rows = db.prepare(`SELECT * FROM call_chat WHERE call_id = ?
    AND ? IN (SELECT value FROM json_each(audience)) ORDER BY seq`).all(req.chatCall.id, viewer);
  return res.json({ success: true, messages: rows.map(row => view(row, viewer)) });
});

router.post('/calls/:id/chat', requireAuth, verifyParticipant, (req, res) => {
  const { requestId, message } = req.body || {};
  if (typeof requestId !== 'string' || !/^[a-zA-Z0-9-]{16,64}$/.test(requestId) ||
      typeof message !== 'string' || !message.trim() || message.trim().length > 2000) {
    return res.status(400).json({ success: false, message: 'Enter a message of up to 2,000 characters.' });
  }
  const call = req.chatCall;
  const user = req.auth.user;
  const existing = db.prepare('SELECT * FROM call_chat WHERE call_id = ? AND sender_id = ? AND request_id = ?')
    .get(call.id, user.id, requestId);
  if (existing) {
    if (existing.message !== message.trim()) return res.status(409).json({ success: false, message: 'Message request already used.' });
    return res.json({ success: true, chatMessage: view(existing, user.id) });
  }
  const audience = db.prepare("SELECT invited_user_id FROM video_call_invites WHERE call_id = ? AND status = 'accepted'")
    .all(call.id).map(row => row.invited_user_id);
  if (!audience.length) return res.status(409).json({ success: false, message: 'Wait for another participant to join before sending.' });
  audience.push(call.host_user_id);
  const row = db.prepare(`INSERT INTO call_chat (call_id, sender_id, sender, audience, request_id, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`).get(call.id, user.id, user.name, JSON.stringify(audience),
      requestId, message.trim(), new Date().toISOString());
  return res.status(201).json({ success: true, chatMessage: view(row, user.id) });
});

export default router;
