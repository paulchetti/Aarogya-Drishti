import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db, writeAuditEvent } from '../db.js';
import { getClientIp, requireAuth, persistImageIfDataUrl } from '../authMiddleware.js';

const router = express.Router();
const ALLOWED_RASTER_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,/i;
const SAFE_SERVE_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);

/* ==========================================================================
   ORAL IMAGE & MEDIA FILE STORAGE (/api/media)
   ========================================================================== */

router.post('/media/upload', requireAuth, (req, res) => {
  const { dataUrl, patientId = '' } = req.body || {};
  if (!dataUrl || typeof dataUrl !== 'string' || !ALLOWED_RASTER_RE.test(dataUrl)) {
    return res.status(400).json({ success: false, message: 'Valid raster image dataUrl (JPEG, PNG, WebP, GIF) is required.' });
  }
  const uploadedBy = req.auth.user?.name || req.auth.user?.id || 'clinician';
  const url = persistImageIfDataUrl(dataUrl, { patientId, uploadedBy });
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

router.get('/media/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM media_files WHERE id = ?').get(req.params.id);
  const resolvedPath = row?.file_path ? path.resolve(row.file_path) : '';
  if (!row || !resolvedPath || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ success: false, message: 'Media file not found' });
  }
  const safeMime = SAFE_SERVE_MIME.has(String(row.mime_type || '').toLowerCase())
    ? row.mime_type
    : 'application/octet-stream';
  res.setHeader('Content-Type', safeMime);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.sendFile(resolvedPath);
});

/* ==========================================================================
   SERVER-SIDE GEMINI ORAL ONCOLOGY AI PROXY (/api/ai)
   ========================================================================== */

router.post('/ai/analyze', requireAuth, async (req, res) => {
  const { imageBase64, mimeType = 'image/jpeg', patientContext = {} } = req.body || {};
  if (!imageBase64) {
    return res.status(400).json({ success: false, message: 'imageBase64 is required.' });
  }

  const serverKey = process.env.GEMINI_API_KEY || '';

  if (!serverKey || !String(serverKey).trim()) {
    return res.status(503).json({
      success: false,
      fallbackRecommended: true,
      message: 'No Gemini API key configured on server.',
    });
  }

  const rawBase64 = String(imageBase64).includes('base64,')
    ? String(imageBase64).split('base64,')[1]
    : String(imageBase64);

  const clinicalSystemPrompt = `You are a specialist AI Clinical Decision Support System for Oral Oncology at Aarogya Drishti (India ITDA Rural Healthcare Initiative).
Evaluate the oral cavity photograph grounded in WHO Oral Potentially Malignant Disorders (OPMD), NOCR India Risk Factors, and American Cancer Society Guidelines.

Patient Context:
- Anatomical Site: ${patientContext.site || 'Buccal Mucosa / Oral Cavity'}
- Demographic: ${patientContext.ageSex || 'Adult Rural Tribal Patient'}
- Risk Habits / Exposure: ${patientContext.habits || 'Tobacco chewing / Reverse smoking'}

Return strictly valid JSON matching this exact structure (no markdown code fences):
{
  "classification": "NORMAL" | "BENIGN" | "OPMD_LOW_RISK" | "OPMD_HIGH_RISK" | "SUSPICIOUS_MALIGNANCY",
  "categoryName": "<Clinical Category Name>",
  "clinicalImpression": "<Concise presumptive diagnosis headline>",
  "confidenceScore": <number 0-100>,
  "urgency": "ROUTINE" | "MODERATE" | "HIGH_PRIORITY" | "CRITICAL_URGENT",
  "urgencyLabel": "<Short urgency banner text>",
  "anatomicalSite": "<Specific anatomical location>",
  "visualBiomarkers": ["Visual feature 1", "Visual feature 2", "Visual feature 3"],
  "lesionColorTexture": "<Observation of color & surface morphology>",
  "riskFactorCorrelation": "<Correlation with patient habits>",
  "cancerRiskAssessment": "<Scientific malignancy progression risk statement>",
  "clinicalActionPlan": ["Step 1", "Step 2", "Step 3", "Step 4"],
  "differentialDiagnosis": ["Condition 1", "Condition 2", "Condition 3"],
  "scientificReferences": [
    "WHO Classification of Head & Neck Tumours",
    "American Cancer Society Oral Cancer Guidelines",
    "National Oral Cancer Registry of India (NOCR)"
  ],
  "summaryNarrative": "<Concise 2-3 sentence summary>"
}`;

  const modelsToTry = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
  for (const model of modelsToTry) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${String(serverKey).trim()}`;
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 15_000);
      let response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: clinicalSystemPrompt },
                  { inline_data: { mime_type: mimeType, data: rawBase64 } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.15,
              topK: 32,
              topP: 0.9,
              maxOutputTokens: 2048,
              responseMimeType: 'application/json',
            },
          }),
        });
      } finally {
        clearTimeout(tid);
      }

      if (!response.ok) continue;
      const data = await response.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) continue;

      let cleaned = rawText.trim().replace(/^```json\s*/i, '').replace(/```\s*$/i, '').replace(/^```\s*/i, '');
      const parsed = JSON.parse(cleaned);
      parsed.modelUsed = `${model} (Server Proxy)`;
      parsed.timestamp = new Date().toISOString();

      writeAuditEvent({
        actor: req.auth.user?.name || 'Clinician',
        role: req.auth.user?.roleLabel || 'Clinician',
        event: `AI Lesion Scan Executed (${parsed.classification})`,
        resource: `${model} • ${patientContext.site || 'Oral Mucosa'}`,
        ip: getClientIp(req),
        status: 'AI SCANNED',
        statusClass: 'normal',
      });

      return res.json({ success: true, result: parsed });
    } catch {
      // try next model
    }
  }

  return res.status(502).json({
    success: false,
    fallbackRecommended: true,
    message: 'Gemini upstream unavailable; use offline clinical evaluation fallback.',
  });
});

/* ==========================================================================
   PERSISTED CONVERSATIONAL CLINICAL & OPERATIONAL ASSISTANT (/api/ai/chat)
   ========================================================================== */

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

router.post('/ai/chat', requireAuth, async (req, res) => {
  const {
    message,
    prompt,
    chatHistory = [],
    dashboardType = 'phc_dashboard',
    patientContext = null,
    language = 'en',
  } = req.body || {};
  const cleanPrompt = String(message || prompt || '').trim().slice(0, 4000);
  if (!cleanPrompt) {
    return res.status(400).json({ success: false, message: 'Message cannot be empty.' });
  }

  const uid = String(req.auth.user?.id || 'anonymous');
  const safePatientContext = patientContext && typeof patientContext === 'object' ? patientContext : null;
  const patientId = String(safePatientContext?.id || '');

  const serverKey = process.env.GEMINI_API_KEY || '';

  const roleContext = {
    anm_portal: 'The user is an ANM/frontline health worker.',
    phc_dashboard: 'The user is a PHC clinician.',
    specialist_dashboard: 'The user is an oral oncology specialist.',
    district_admin_dashboard: 'The user is a district health administrator.',
    system_admin_dashboard: 'The user is a system administrator.',
  }[dashboardType] || 'The user is a healthcare portal user.';
  const responseLanguage = language === 'te' ? 'Telugu' : 'the language used by the user';
  const patientSummary = safePatientContext
    ? `The user has opened a patient record: ${String(safePatientContext.name || 'Patient').slice(0, 100)}. Only use patient details explicitly provided in the conversation.`
    : 'No patient record is currently selected.';
  const systemInstruction = `You are Drishti, the conversational assistant for the Aarogya Drishti healthcare application in Alluri Sitharama Raju district, Andhra Pradesh. ${roleContext} ${patientSummary}
Respond to the user's specific question rather than repeating a general introduction. Use the recent conversation for follow-up questions and resolve references such as "it" or "that patient" from context. Give concise, practical, step-by-step app guidance when asked about workflows. Relevant app workflows include ANM patient enrollment/directory/follow-ups and video consultation, PHC screening and referrals, specialist consultations, and citizen registration. Do not claim to see live records, dashboards, availability, or actions unless that information is explicitly provided in this conversation. If a portal detail is unclear, say so and ask one focused question.
For health questions, provide general information only: do not diagnose from text, prescribe medicines or dosages, or present the AI as a substitute for clinical evaluation. Recommend a qualified clinician; advise prompt in-person assessment for a non-healing oral lesion lasting 2 weeks or urgent symptoms.
Reply in ${responseLanguage}. Be clear, empathetic, and directly answer the latest question.`;

  const historyRows = Array.isArray(chatHistory) && chatHistory.length
    ? chatHistory.slice(-12)
    : db.prepare(
        'SELECT role, text FROM ai_chat_messages WHERE user_id = ? AND patient_id = ? ORDER BY created_at DESC LIMIT 12'
      ).all(uid, patientId).reverse();
  const safeHistory = historyRows
    .map((item) => {
      if (!item || typeof item.text !== 'string') return null;
      const role = item.role === 'model' || item.role === 'assistant' || item.sender === 'bot'
        ? 'model'
        : item.role === 'user' || item.sender === 'user'
          ? 'user'
          : '';
      const text = item.text.trim().slice(0, 2000);
      return role && text ? { role, parts: [{ text }] } : null;
    })
    .filter(Boolean);
  const contents = [...safeHistory, { role: 'user', parts: [{ text: cleanPrompt }] }];

  if (!String(serverKey).trim()) {
    return res.status(503).json({
      success: false,
      fallbackRecommended: true,
      message: 'Gemini is not configured on the server.',
    });
  }

  const modelsToTry = [
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
  ];
  let lastUpstreamError = '';

  for (const model of modelsToTry) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${String(serverKey).trim()}`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 1200,
          },
        }),
      });

      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        const message = String(errorBody?.error?.message || '').slice(0, 180);
        lastUpstreamError = `${model} returned HTTP ${response.status}${message ? `: ${message}` : ''}`;
        continue;
      }
      const data = await response.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText?.trim()) {
        lastUpstreamError = `${model} returned an empty response`;
        continue;
      }

      const createdAt = new Date().toISOString();
      const assistantCreatedAt = new Date(Date.now() + 1).toISOString();
      const insertMessage = db.prepare(
        'INSERT INTO ai_chat_messages (id, user_id, patient_id, role, text, attachment_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      db.exec('BEGIN');
      try {
        insertMessage.run(crypto.randomUUID(), uid, patientId, 'user', cleanPrompt, '', createdAt);
        insertMessage.run(crypto.randomUUID(), uid, patientId, 'assistant', rawText.trim(), '', assistantCreatedAt);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }

      return res.json({
        success: true,
        reply: rawText.trim(),
        answer: rawText,
        citation: `Drishti AI · ${model}`,
        mode: 'gemini',
        createdAt,
      });
    } catch (error) {
      lastUpstreamError = ['AbortError', 'TimeoutError'].includes(error?.name)
        ? `${model} timed out`
        : `${model} request failed`;
    }
  }

  return res.status(502).json({
    success: false,
    fallbackRecommended: true,
    message: `Gemini could not answer (${lastUpstreamError || 'no usable response'}).`,
  });
});
export default router;
