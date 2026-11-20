import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db, writeAuditEvent } from '../db.js';
import { getClientIp, requireAuth, persistImageIfDataUrl } from '../authMiddleware.js';
import { buildOralScreeningPrompt, normalizeOralScreeningReport } from '../../shared/oralScreening.js';

const router = express.Router();
const ALLOWED_RASTER_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,/i;
const SAFE_SERVE_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);

async function requestLocalOralModel({ imageBase64, patientContext }) {
  const modelUrl = String(process.env.LOCAL_MODEL_URL || '').replace(/\/$/, '');
  if (!modelUrl) throw new Error('LOCAL_MODEL_URL is not configured.');
  const response = await fetch(`${modelUrl}/v1/oral-screening:analyze`, {
    method: 'POST',
    signal: AbortSignal.timeout(12_000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, patientContext }),
  });
  if (!response.ok) throw new Error(`Local model returned HTTP ${response.status}.`);
  const payload = await response.json();
  const result = normalizeOralScreeningReport(payload?.result);
  if (!result) throw new Error('Local model returned an invalid screening report.');
  return result;
}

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

const SCORE_PARAM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    score: { type: 'INTEGER', nullable: true },
    rationale: { type: 'STRING', description: 'For positive points identify the visible feature and its location. For zero identify what was assessable and not seen. For null describe the limitation.' },
  },
  required: ['score', 'rationale'],
};

const ORAL_SCREENING_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    isOralCavityImage: { type: 'BOOLEAN' },
    imageRejectionReason: { type: 'STRING' },
    classification: {
      type: 'STRING',
      enum: ['NORMAL', 'BENIGN', 'OPMD_LOW_RISK', 'OPMD_HIGH_RISK', 'SUSPICIOUS_MALIGNANCY', 'INDETERMINATE'],
    },
    categoryName: { type: 'STRING' },
    clinicalImpression: { type: 'STRING' },
    clinicalCaseDescription: { type: 'STRING' },
    clinicalObservation: { type: 'STRING' },
    anatomicalSignificance: { type: 'STRING' },
    clinicalSignificance: { type: 'STRING' },
    imageQuality: { type: 'STRING', enum: ['ADEQUATE', 'LIMITED', 'INADEQUATE'] },
    urgency: { type: 'STRING', enum: ['ROUTINE', 'MODERATE', 'HIGH_PRIORITY', 'CRITICAL_URGENT'] },
    urgencyLabel: { type: 'STRING' },
    anatomicalSite: { type: 'STRING' },
    visualBiomarkers: { type: 'ARRAY', items: { type: 'STRING' } },
    differentialConsiderations: { type: 'ARRAY', items: { type: 'STRING' } },
    possibleConditions: { type: 'ARRAY', items: { type: 'STRING' } },
    riskFactors: { type: 'ARRAY', items: { type: 'STRING' } },
    warningSigns: { type: 'ARRAY', items: { type: 'STRING' } },
    clinicalActionPlan: { type: 'ARRAY', items: { type: 'STRING' } },
    scoreExplanation: { type: 'STRING' },
    riskFactorCorrelation: { type: 'STRING' },
    summaryNarrative: { type: 'STRING' },
    screeningScore: {
      type: 'OBJECT',
      properties: {
        lesionAppearance: SCORE_PARAM_SCHEMA,
        colourAbnormality: SCORE_PARAM_SCHEMA,
        surfaceTexture: SCORE_PARAM_SCHEMA,
        anatomicalLocation: SCORE_PARAM_SCHEMA,
        ulcerationOrGrowth: SCORE_PARAM_SCHEMA,
        visibleWarningSigns: SCORE_PARAM_SCHEMA,
        totalScore: { type: 'INTEGER', nullable: true, description: 'Sum only when all six items are assessable; otherwise null.' },
        riskClassification: {
          type: 'STRING',
          enum: ['LOW_VISUAL_CONCERN', 'MODERATE_VISUAL_CONCERN', 'HIGH_VISUAL_CONCERN', 'VERY_HIGH_VISUAL_CONCERN', 'UNAVAILABLE'],
        },
        explanation: { type: 'STRING' },
      },
      required: [
        'lesionAppearance', 'colourAbnormality', 'surfaceTexture',
        'anatomicalLocation', 'ulcerationOrGrowth', 'visibleWarningSigns',
        'totalScore', 'riskClassification', 'explanation',
      ],
    },
  },
  required: [
    'isOralCavityImage', 'imageRejectionReason', 'classification', 'categoryName',
    'clinicalImpression', 'clinicalCaseDescription', 'clinicalObservation',
    'anatomicalSignificance', 'clinicalSignificance', 'imageQuality', 'urgency',
    'urgencyLabel', 'anatomicalSite', 'visualBiomarkers', 'differentialConsiderations',
    'possibleConditions', 'riskFactors', 'warningSigns', 'clinicalActionPlan',
    'scoreExplanation', 'riskFactorCorrelation', 'summaryNarrative', 'screeningScore',
  ],
};

function reconcileGeminiReport(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const r = structuredClone(raw);
  if (!r.isOralCavityImage) {
    r.classification = 'INDETERMINATE';
    r.imageQuality = 'INADEQUATE';
    r.urgency = 'MODERATE';
    if (!r.imageRejectionReason || !String(r.imageRejectionReason).trim()) {
      r.imageRejectionReason = 'No clear oral-cavity image was detected. Please retake a well-lit, close-up photo of the inside of the mouth.';
    }
  } else if (r.imageQuality === 'INADEQUATE') {
    r.classification = 'INDETERMINATE';
    if (r.urgency === 'ROUTINE') r.urgency = 'MODERATE';
    if (!r.imageRejectionReason || !String(r.imageRejectionReason).trim()) {
      r.imageRejectionReason = 'Image quality is inadequate for reliable visual screening; please retake with clear focus and lighting.';
    }
  } else if (r.classification === 'INDETERMINATE' && r.urgency === 'ROUTINE') {
    r.urgency = 'MODERATE';
  }
  if (r.isOralCavityImage && r.imageQuality !== 'INADEQUATE' && (!r.imageRejectionReason || !String(r.imageRejectionReason).trim())) {
    r.imageRejectionReason = 'None';
  }

  const arrayFallbacks = {
    visualBiomarkers: 'No specific visible biomarker identified from this image.',
    differentialConsiderations: 'No image-supported differential identified; clinician examination required.',
    possibleConditions: 'No image-supported differential identified; clinician examination required.',
    riskFactors: 'Patient-specific risk exposure history was not reported.',
    warningSigns: 'Symptoms and persistence are unavailable from the photograph and require clinical history.',
    clinicalActionPlan: 'Arrange an in-person clinician examination for definitive assessment.',
  };
  for (const [field, fallback] of Object.entries(arrayFallbacks)) {
    const cleanedItems = Array.isArray(r[field])
      ? r[field].filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
      : [];
    r[field] = cleanedItems.length > 0 ? cleanedItems : [fallback];
  }

  const scoreCaps = [
    ['lesionAppearance', 2],
    ['colourAbnormality', 2],
    ['surfaceTexture', 2],
    ['anatomicalLocation', 1],
    ['ulcerationOrGrowth', 2],
    ['visibleWarningSigns', 1],
  ];
  if (r.screeningScore && typeof r.screeningScore === 'object') {
    let total = 0;
    let available = 0;
    for (const [field, max] of scoreCaps) {
      const item = r.screeningScore[field];
      if (!item || typeof item !== 'object') continue;
      if (item.score == null || r.imageQuality === 'INADEQUATE') {
        item.score = null;
        if (!item.rationale || !/unavailable|cannot be assessed|not visible/i.test(String(item.rationale))) {
          item.rationale = item.rationale ? `Unavailable from this image: ${item.rationale}` : 'Unavailable from this image.';
        }
      } else {
        if (!Number.isInteger(item.score) || item.score < 0 || item.score > max ||
            !item.rationale?.trim() || /^(?:unavailable|cannot assess|not assessed)/i.test(item.rationale)) return null;
        total += item.score;
        available += 1;
      }
    }
    r.screeningScore.totalScore = available === scoreCaps.length ? total : null;
    r.screeningScore.riskClassification = available < scoreCaps.length
      ? 'UNAVAILABLE'
      : total <= 2
        ? 'LOW_VISUAL_CONCERN'
        : total <= 5
          ? 'MODERATE_VISUAL_CONCERN'
          : total <= 8
            ? 'HIGH_VISUAL_CONCERN'
            : 'VERY_HIGH_VISUAL_CONCERN';
    if (!r.screeningScore.explanation || !String(r.screeningScore.explanation).trim()) {
      r.screeningScore.explanation = r.scoreExplanation || 'Illustrative image score only; not diagnostic.';
    }
    if (!r.scoreExplanation || !String(r.scoreExplanation).trim()) {
      r.scoreExplanation = r.screeningScore.explanation;
    }
  }
  return r;
}

router.post('/ai/analyze', requireAuth, async (req, res) => {
  const { imageBase64, patientContext = {} } = req.body || {};
  const context = { habits: typeof patientContext?.habits === 'string' ? patientContext.habits : '' };
  if (!imageBase64) {
    return res.status(400).json({ success: false, code: 'MISSING_IMAGE', message: 'Select a photo to screen.' });
  }

  const serverKey = process.env.GEMINI_API_KEY || '';
  const imageMatch = typeof imageBase64 === 'string' && imageBase64.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i);
  const bytes = imageMatch && Buffer.from(imageMatch[2], 'base64');
  const mime = imageMatch && imageMatch[1].toLowerCase();
  const signatureOK = bytes && (
    (mime === 'image/jpeg' && bytes.subarray(0,3).toString('hex') === 'ffd8ff' && bytes.subarray(-2).toString('hex') === 'ffd9') ||
    (mime === 'image/png' && bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a' && bytes.subarray(12,16).toString() === 'IHDR' && bytes.subarray(-8,-4).toString() === 'IEND') ||
    (mime === 'image/webp' && bytes.length > 20 && bytes.subarray(0,4).toString() === 'RIFF' && bytes.subarray(8,12).toString() === 'WEBP')
  );
  if (!signatureOK || bytes.toString('base64') !== imageMatch[2]) {
    return res.status(400).json({ success: false, code: 'UNREADABLE_IMAGE', message: 'Choose a readable JPEG, PNG, or WebP photo.' });
  }

  const provider = String(process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
  if (!['gemini', 'local', 'hybrid'].includes(provider)) {
    return res.status(500).json({ success: false, message: 'AI_PROVIDER must be gemini, local, or hybrid.' });
  }
  if (provider === 'local' || provider === 'hybrid') {
    try {
      const result = await requestLocalOralModel({ imageBase64, patientContext: context });
      if (!result.isOralCavityImage) {
        return res.status(422).json({ success: false, code: 'UNSUITABLE_ORAL_IMAGE', message: result.imageRejectionReason });
      }
      result.modelUsed = 'Local oral-screening model';
      result.imageSha256 = crypto.createHash('sha256').update(bytes).digest('hex');
      result.timestamp = new Date().toISOString();
      return res.json({ success: true, result });
    } catch (error) {
      if (provider === 'local') {
        return res.status(502).json({ success: false, message: `Local image analysis could not be completed: ${error.message}` });
      }
      console.warn(`[AI oral screening] Local model unavailable; using Gemini fallback: ${error.message}`);
    }
  }

  if (!serverKey || !String(serverKey).trim()) {
    return res.status(503).json({
      success: false,
      code: 'AI_UNAVAILABLE',
      message: 'No Gemini API key configured on server.',
    });
  }

  const rawBase64 = imageMatch[2];
  const clinicalSystemPrompt = buildOralScreeningPrompt({
    references: db.prepare('SELECT title, source_url, guidance FROM oral_knowledge ORDER BY source_url').all(),
    site: typeof context.site === 'string' ? context.site : '',
    habits: typeof context.habits === 'string' ? context.habits : '',
  });
  // Prioritize fastest multimodal Flash-Lite with MINIMAL thinking + strict responseSchema
  // (~3.3s typical response), with generous timeout so valid reports never abort prematurely.
  const modelsToTry = [
    { name: 'gemini-3.5-flash-lite', thinkingLevel: 'MINIMAL' },
    { name: 'gemini-3.8-flash', thinkingLevel: 'LOW' },
    { name: 'gemini-3.5-flash', thinkingLevel: 'LOW' },
  ];
  const deadlineAt = Date.now() + 22_000;
  let lastError = null;
  let rateLimitedCount = 0;
  let timedOut = false;
  for (const { name: model, thinkingLevel } of modelsToTry) {
    const remainingMs = Math.min(15_000, deadlineAt - Date.now());
    if (remainingMs < 1_000) {
      timedOut = true;
      break;
    }
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${String(serverKey).trim()}`;
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), remainingMs);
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
                  { inlineData: { mimeType: mime, data: rawBase64 } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.15,
              topK: 32,
              topP: 0.9,
              maxOutputTokens: 2400,
              responseMimeType: 'application/json',
              responseSchema: ORAL_SCREENING_RESPONSE_SCHEMA,
              thinkingConfig: { thinkingLevel },
            },
          }),
        });
      } finally {
        clearTimeout(tid);
      }

      if (!response.ok) {
        if ([401,403].includes(response.status)) return res.status(502).json({ success:false, code:'AI_UNAVAILABLE', message:'Screening provider authentication failed.' });
        if (response.status === 429) rateLimitedCount += 1;
        lastError = new Error(`Gemini request failed with status ${response.status}.`);
        console.warn(`[AI oral screening] Model ${model} returned status ${response.status}.`);
        continue;
      }
      const data = await response.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const rawText =
        parts.find((p) => !p?.thought && typeof p?.text === 'string' && p.text.trim())?.text ||
        parts[0]?.text;
      if (!rawText) {
        lastError = new Error('Gemini returned an empty screening report.');
        continue;
      }

      let cleaned = rawText.trim().replace(/^```json\s*/i, '').replace(/```\s*$/i, '').replace(/^```\s*/i, '');
      const parsed = reconcileGeminiReport(JSON.parse(cleaned));
      const result = normalizeOralScreeningReport(parsed);
      if (!result) {
        throw new Error('Gemini returned an incomplete or invalid screening report.');
      }
      if (!result.isOralCavityImage) {
        return res.status(422).json({
          success: false,
          code: 'UNSUITABLE_ORAL_IMAGE',
          message: result.imageRejectionReason || 'No clear oral-cavity image was detected. Open your mouth and retake a well-lit, close-up image of the selected area.',
        });
      }
      result.modelUsed = `${model} (Server Proxy)`;
      result.imageSha256 = crypto.createHash('sha256').update(bytes).digest('hex');
      result.timestamp = new Date().toISOString();

      writeAuditEvent({
        actor: req.auth.user?.name || 'Clinician',
        role: req.auth.user?.roleLabel || 'Clinician',
        event: `AI Oral Image Screening Executed (${result.classification})`,
        resource: `${model} • ${context.site || result.anatomicalSite || 'Oral Mucosa'}`,
        ip: getClientIp(req),
        status: 'AI SCANNED',
        statusClass: 'normal',
      });

      return res.json({ success: true, result });
    } catch (error) {
      if (['AbortError', 'TimeoutError'].includes(error?.name)) timedOut = true;
      lastError = error;
      console.warn(`[AI oral screening] Model ${model} returned no usable report.`);
    }
  }

  if (rateLimitedCount === modelsToTry.length) {
    return res.status(429).json({
      success: false,
      code: 'AI_RATE_LIMITED',
      message: 'AI screening is temporarily busy due to high demand. Please wait a moment and retry.',
    });
  }

  if (timedOut) {
    return res.status(504).json({
      success: false,
      code: 'AI_TIMEOUT',
      message: 'AI screening timed out while waiting for the server. Please try again.',
    });
  }

  return res.status(502).json({
    success: false,
    code: 'AI_UNAVAILABLE',
    message: lastError
      ? 'Live image analysis could not be completed. Check the Gemini configuration and retry.'
      : 'The AI service returned no screening report. Please retry or arrange a clinician examination.',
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
Reply in ${responseLanguage}. Be brief, clear, empathetic, and directly answer the latest question in under 100 words unless brief steps are needed.`;

  const historyRows = Array.isArray(chatHistory) && chatHistory.length
    ? chatHistory.slice(-6)
    : db.prepare(
        'SELECT role, text FROM ai_chat_messages WHERE user_id = ? AND patient_id = ? ORDER BY created_at DESC LIMIT 6'
      ).all(uid, patientId).reverse();
  const safeHistory = historyRows
    .map((item) => {
      if (!item || typeof item.text !== 'string') return null;
      const role = item.role === 'model' || item.role === 'assistant' || item.sender === 'bot'
        ? 'model'
        : item.role === 'user' || item.sender === 'user'
          ? 'user'
          : '';
      const text = item.text.trim().slice(0, 600);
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
    { name: 'gemini-3.5-flash-lite', thinkingLevel: 'MINIMAL' },
    { name: 'gemini-3.8-flash', thinkingLevel: 'LOW' },
  ];
  const deadlineAt = Date.now() + 12_000;
  let lastUpstreamError = '';

  for (const { name: model, thinkingLevel } of modelsToTry) {
    const remainingMs = Math.min(8_000, deadlineAt - Date.now());
    if (remainingMs < 1_000) {
      lastUpstreamError = lastUpstreamError || 'request timed out';
      break;
    }
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${String(serverKey).trim()}`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(remainingMs),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 360,
            thinkingConfig: { thinkingLevel },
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
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const rawText =
        parts.find((p) => !p?.thought && typeof p?.text === 'string' && p.text.trim())?.text ||
        parts[0]?.text;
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
