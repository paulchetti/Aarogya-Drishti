import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db, writeAuditEvent, UPLOADS_DIR } from '../db.js';
import { getClientIp, requireAuth, persistImageIfDataUrl } from '../authMiddleware.js';
import { downloadPrivateImage } from '../supabaseStorage.js';

const router = express.Router();
const ALLOWED_RASTER_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,/i;
const SAFE_SERVE_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);

/* ==========================================================================
   ORAL IMAGE & MEDIA FILE STORAGE (/api/media)
   ========================================================================== */

router.post('/media/upload', requireAuth, async (req, res) => {
  const { dataUrl, patientId = '' } = req.body || {};
  if (!dataUrl || typeof dataUrl !== 'string' || !ALLOWED_RASTER_RE.test(dataUrl)) {
    return res.status(400).json({ success: false, message: 'Valid raster image dataUrl (JPEG, PNG, WebP, GIF) is required.' });
  }
  const uploadedBy = req.auth.user?.name || req.auth.user?.id || 'clinician';
  const url = await persistImageIfDataUrl(dataUrl, { patientId, uploadedBy });
  if (!url || url === dataUrl) {
    return res.status(500).json({ success: false, message: 'Failed to store uploaded image.' });
  }

  writeAuditEvent({
    actor: `${uploadedBy}`,
    role: req.auth.user?.roleLabel || 'Clinician',
    event: 'Uploaded Oral Screening Photograph',
    resource: `${url}${patientId ? ` (Patient: ${patientId})` : ''}`,
    ip: getClientIp(req),
    status: 'STORED',
    statusClass: 'normal',
  });

  return res.status(201).json({ success: true, url });
});

router.get('/media/:id', async (req, res) => {
  const row = db.prepare('SELECT * FROM media_files WHERE id = ?').get(req.params.id);
  if (row?.file_path?.startsWith('supabase://')) {
    const [, objectBucket, ...keyParts] = row.file_path.match(/^supabase:\/\/([^/]+)\/(.+)$/) || [];
    const stored = objectBucket && keyParts.length
      ? await downloadPrivateImage({ bucket: objectBucket, objectKey: keyParts.join('/') })
      : null;
    if (!stored) return res.status(404).json({ success: false, message: 'Media file not found' });
    res.setHeader('Content-Type', SAFE_SERVE_MIME.has(String(row.mime_type || '').toLowerCase()) ? row.mime_type : 'application/octet-stream');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    return res.send(Buffer.from(await stored.arrayBuffer()));
  }
  let resolvedPath = row?.file_path ? path.resolve(row.file_path) : '';
  // Restored databases can contain absolute paths from a previous server.
  if (row && (!resolvedPath || !fs.existsSync(resolvedPath)) &&
      /^MED-\d+-[a-f0-9]+\.(jpg|jpeg|png|webp|gif)$/i.test(row.filename) &&
      path.parse(row.filename).name === row.id) {
    resolvedPath = path.resolve(UPLOADS_DIR, row.filename);
  }
  if (!row || !resolvedPath || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ success: false, message: 'Media file not found' });
  }
  const safeMime = SAFE_SERVE_MIME.has(String(row.mime_type || '').toLowerCase())
    ? row.mime_type
    : 'application/octet-stream';
  res.setHeader('Content-Type', safeMime);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  return res.sendFile(resolvedPath);
});

// Older clients must switch to device-only processing. Never forward photo or chat content.
router.post(['/ai/analyze', '/ai/chat'], requireAuth, (_req,res) => {
  res.status(410).json({success:false,code:'AI_UNAVAILABLE',
    message:'Reopen the updated app to use offline screening and the local guide.'});
});

router.get('/ai/chat', requireAuth, (req, res) => {
  const uid = String(req.auth.user?.id || 'anonymous');
  const patientId = String(req.query.patientId || '');
  const rows = patientId
    ? db.prepare('SELECT * FROM ai_chat_messages WHERE user_id = ? AND patient_id = ? ORDER BY created_at ASC LIMIT 60').all(uid, patientId)
    : db.prepare('SELECT * FROM ai_chat_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 60').all(uid);

  return res.json({
    success: true,
    messages: rows.map((r) => ({
      id: r.id,
      role: r.role,
      text: r.text,
      attachmentUrl: r.attachment_url,
      createdAt: r.created_at,
    })),
  });
});

export default router;
