import crypto from 'node:crypto';
import { retrieve } from '../../knowledge/retrieve.js';
import { linkedSources } from '../../knowledge/retrieved/index.js';
import { describePhotoDifferentials } from '../photoDifferentials.js';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db, sqlite, writeAuditEvent, UPLOADS_DIR, getPatientObjectById } from '../db.js';
import { synthetic } from '../runtimeMode.js';
import { findingKnowledge } from '../findingKnowledge.js';
import { getClientIp, requireAuth, persistImageIfDataUrl, canAccessPatientRecord } from '../authMiddleware.js';
import { downloadPrivateImage } from '../supabaseStorage.js';
import { readDatabasePhoto } from '../supabasePersistence.js';
import { buildOralScreeningPrompt, normalizeOralScreeningReport } from '../../shared/oralScreening.js';

const router = express.Router();
const findings=process.env.LOCAL_FINDINGS==='1' ? findingKnowledge(sqlite,synthetic) : null;
function recordFinding(provider,result,res){
  if(!findings || res.req.body?.sampleImage===true) return;
  try {
    if(findings.record(provider,result)) return;
  } catch {}
  res.set('X-Findings-Status','unavailable');
  console.warn('Local findings counter unavailable');
}
router.get('/research/findings',requireAuth,(req,res)=>{
  res.set('Cache-Control','no-store');
  if(!findings) return res.sendStatus(404);
  if(req.auth.userType!=='employee'||!['phc_officer','specialist'].includes(req.auth.designation))
    return res.sendStatus(403);
  return res.json(findings.read());
});
const geminiKey = process.env.GEMINI_API_KEY_FILE
  ? fs.readFileSync(process.env.GEMINI_API_KEY_FILE, 'utf8').trim()
  : process.env.GEMINI_API_KEY || '';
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

function accessiblePatient(auth, id) {
  if (!id || typeof id !== 'string') return null;
  const patient = getPatientObjectById(id);
  return canAccessPatientRecord(auth, patient) ? patient : null;
}

router.use('/media', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
}, requireAuth);

router.post('/media/upload', async (req, res) => {
  const { dataUrl, patientId = '' } = req.body || {};
  const patient = accessiblePatient(req.auth, patientId);
  if (!patient) return res.status(404).json({ success: false, message: 'Patient unavailable.' });
  if (patient.consents?.imagingConsent !== true) {
    return res.status(403).json({ success: false, message: 'Record imaging consent before uploading a photo.' });
  }
  if (!dataUrl || typeof dataUrl !== 'string' || !ALLOWED_RASTER_RE.test(dataUrl)) {
    return res.status(400).json({ success: false, message: 'Valid raster image dataUrl (JPEG, PNG, WebP, GIF) is required.' });
  }
  const uploadedBy = req.auth.user?.name || req.auth.user?.id || 'clinician';
  const url = await persistImageIfDataUrl(dataUrl, { patientId, uploadedBy });
  if (!url || url === dataUrl) {
    return res.status(503).json({ success: false, message: 'Private image storage unavailable. Photo was not saved.' });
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
  // A URL alone never proves ownership. Legacy photos must have a patient link.
  if (!row || !accessiblePatient(req.auth, row.patient_id)) {
    return res.status(404).json({ success: false, message: 'Media file not found' });
  }
  if (row.file_path.startsWith('database://')) {
    let bytes;
    try { bytes = await readDatabasePhoto(row); } catch { /* Report no unverified bytes. */ }
    if (!bytes) return res.status(503).json({success:false,message:'Database photo unavailable.'});
    res.setHeader('Content-Type',row.mime_type);
    res.setHeader('Content-Disposition','inline');
    res.setHeader('X-Content-Type-Options','nosniff');
    return res.send(bytes);
  }
  if (row?.file_path?.startsWith('supabase://')) {
    const [, objectBucket, ...keyParts] = row.file_path.match(/^supabase:\/\/([^/]+)\/(.+)$/) || [];
    const stored = objectBucket && keyParts.length
      ? await downloadPrivateImage({ bucket: objectBucket, objectKey: keyParts.join('/') })
      : null;
    if (!stored) return res.status(404).json({ success: false, message: 'Media file not found' });
    res.setHeader('Content-Type', SAFE_SERVE_MIME.has(String(row.mime_type || '').toLowerCase()) ? row.mime_type : 'application/octet-stream');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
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
  return res.sendFile(resolvedPath);
});

/* ==========================================================================
   SERVER-SIDE GEMINI ORAL ONCOLOGY AI PROXY (/api/ai)
   ========================================================================== */

const SCORE_PARAM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    score: { type: 'INTEGER', nullable: true },
    rationale: { type: 'STRING' },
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
    clinicalObservation: { type: 'STRING' },
    clinicalSignificance: { type: 'STRING' },
    imageQuality: { type: 'STRING', enum: ['ADEQUATE', 'LIMITED', 'INADEQUATE'] },
    urgency: { type: 'STRING', enum: ['ROUTINE', 'MODERATE', 'HIGH_PRIORITY', 'CRITICAL_URGENT'] },
    urgencyLabel: { type: 'STRING' },
    anatomicalSite: { type: 'STRING' },
    opmdMapping: { type: 'STRING' },
    visualBiomarkers: { type: 'ARRAY', items: { type: 'STRING' } },
    differentialConsiderations: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
      interpretation: { type: 'STRING' }, finding: { type: 'STRING' },
    }, required: ['interpretation', 'finding'] } },
    riskFactors: { type: 'ARRAY', items: { type: 'STRING' } },
    warningSigns: { type: 'ARRAY', items: { type: 'STRING' } },
    clinicalActionPlan: { type: 'ARRAY', items: { type: 'STRING' } },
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
        totalScore: { type: 'INTEGER', nullable: true },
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
    'clinicalImpression', 'clinicalObservation',
    'clinicalSignificance', 'imageQuality', 'urgency',
    'urgencyLabel', 'anatomicalSite', 'opmdMapping', 'visualBiomarkers', 'differentialConsiderations',
    'riskFactors', 'warningSigns', 'clinicalActionPlan',
    'riskFactorCorrelation', 'summaryNarrative', 'screeningScore',
  ],
};

function reconcileGeminiReport(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const r = structuredClone(raw);
  const differentials = describePhotoDifferentials(r.differentialConsiderations);
  if (!differentials) return null;
  r.differentialConsiderations = r.possibleConditions = differentials;
  r.clinicalCaseDescription = r.clinicalObservation;
  r.anatomicalSignificance = r.clinicalSignificance;
  r.scoreExplanation = r.screeningScore?.explanation;
  if (!r.isOralCavityImage) {
    r.classification = 'INDETERMINATE';
    r.imageQuality = 'INADEQUATE';
    r.urgency = 'MODERATE';
    if (!r.imageRejectionReason || !String(r.imageRejectionReason).trim()) {
      r.imageRejectionReason = 'No clear oral-cavity image was detected. Please retake a well-lit, close-up photo of the inside of the mouth.';
    }
  } else if (r.imageQuality === 'INADEQUATE') {
    r.classification = 'INDETERMINATE';
    r.urgency = 'MODERATE';
    if (!r.imageRejectionReason || !String(r.imageRejectionReason).trim()) {
      r.imageRejectionReason = 'Image quality is inadequate for reliable visual screening; please retake with clear focus and lighting.';
    }
  } else if (r.classification === 'INDETERMINATE') {
    r.urgency = 'MODERATE';
  }
  if (r.isOralCavityImage && r.imageQuality !== 'INADEQUATE' && (!r.imageRejectionReason || !String(r.imageRejectionReason).trim())) {
    r.imageRejectionReason = 'None';
  }

  const arrayFallbacks = {
    visualBiomarkers: 'No specific visible biomarker identified from this image.',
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
      if (item.score === null || item.score === undefined || Number.isNaN(Number(item.score))) {
        item.score = null;
        if (!item.rationale || !/unavailable|cannot be assessed|not visible/i.test(String(item.rationale))) {
          item.rationale = item.rationale ? `Unavailable from this image: ${item.rationale}` : 'Unavailable from this image.';
        }
      } else {
        item.score = Math.max(0, Math.min(max, Math.round(Number(item.score))));
        if (!item.rationale || !String(item.rationale).trim()) {
          item.rationale = 'Observed directly from the submitted oral photograph.';
        }
        total += item.score;
        available += 1;
      }
    }
    r.screeningScore.totalScore = available ? total : null;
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

function requireApprovedAI(req, res, next) {
  if (!synthetic && process.env.CLINICAL_AI_ENABLED !== '1') {
    return res.status(503).json({
      success: false, code: 'AI_REVIEW_REQUIRED',
      message: 'Online AI is disabled. Save the record for clinician review.',
    });
  }
  return next();
}

router.post('/ai/analyze', requireAuth, requireApprovedAI, async (req, res) => {
  if (!synthetic && req.body?.imagingConsent !== true) {
    return res.status(403).json({ success: false, message: 'Consent is required before sending a photo for screening.' });
  }
  const { imageBase64, patientContext = {} } = req.body || {};
  const context = patientContext && typeof patientContext === 'object' ? patientContext : {};
  if (typeof imageBase64 !== 'string') {
    return res.status(400).json({ success: false, message: 'A valid oral-cavity image is required.' });
  }

  const serverKey = geminiKey;
  const imageMatch = imageBase64.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i);
  if (!imageMatch || Buffer.from(imageMatch[2], 'base64').length === 0) {
    return res.status(400).json({ success: false, message: 'Provide a valid JPEG, PNG, or WebP image.' });
  }

  const provider = String(process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
  if (!['gemini', 'local', 'hybrid'].includes(provider)) {
    return res.status(500).json({ success: false, message: 'Invalid AI provider configuration.' });
  }
  if (provider === 'local' || provider === 'hybrid') {
    try {
      const result = await requestLocalOralModel({ imageBase64, patientContext: context });
      recordFinding('local',result,res);
      if (!result.isOralCavityImage) {
        return res.status(422).json({ success: false, code: 'UNSUITABLE_ORAL_IMAGE', message: result.imageRejectionReason });
      }
      result.modelUsed = 'Local oral-screening model';
      result.timestamp = new Date().toISOString();
      return res.json({ success: true, result: { ...result, status: 'pending_clinician_review' } });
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
      message: 'No online AI API key configured on server.',
    });
  }

  const rawBase64 = imageMatch[2];
  const clinicalSystemPrompt = buildOralScreeningPrompt({
    references: db.prepare('SELECT title, source_url, guidance FROM oral_knowledge ORDER BY source_url').all(),
    site: typeof context.site === 'string' ? context.site : '',
    habits: typeof context.habits === 'string' ? context.habits : '',
  });
  // Leave room for a second model and for the browser's upload/response overhead.
  const modelsToTry = [
    { name: 'gemini-3.1-flash-lite', thinkingLevel: 'MINIMAL' },
    { name: 'gemini-3.5-flash-lite', thinkingLevel: 'MINIMAL' },
    { name: 'gemini-3.8-flash', thinkingLevel: 'LOW' },
    { name: 'gemini-3.5-flash', thinkingLevel: 'LOW' },
  ];
  const deadlineAt = Date.now() + 45_000;
  let lastError = null;
  let rateLimitedCount = 0;
  let unavailableCount = 0;
  let timedOut = false;
  for (const { name: model, thinkingLevel } of modelsToTry) {
    const remainingMs = Math.min(25_000, deadlineAt - Date.now());
    if (remainingMs < 1_000) {
      timedOut = true;
      break;
    }
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), remainingMs);
      let response;
      let data;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(serverKey).trim() },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: clinicalSystemPrompt },
                  { inline_data: { mime_type: imageMatch[1].toLowerCase(), data: rawBase64 } },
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
        if (response.ok) data = await response.json();
      } finally {
        clearTimeout(tid);
      }

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          return res.status(502).json({ success: false, code: 'AI_UNAVAILABLE', message: 'Screening provider access was denied.' });
        }
        if (response.status === 429) rateLimitedCount += 1;
        if (response.status >= 500) unavailableCount += 1;
        lastError = new Error(`Online AI request failed with status ${response.status}.`);
        console.warn(`[AI oral screening] Model ${model} returned status ${response.status}.`);
        continue;
      }
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const rawText =
        parts.find((p) => !p?.thought && typeof p?.text === 'string' && p.text.trim())?.text ||
        parts[0]?.text;
      if (!rawText) {
        lastError = new Error('Online AI returned an empty screening report.');
        continue;
      }

      let cleaned = rawText.trim().replace(/^```json\s*/i, '').replace(/```\s*$/i, '').replace(/^```\s*/i, '');
      const parsed = reconcileGeminiReport(JSON.parse(cleaned));
      const result = normalizeOralScreeningReport(parsed);
      if (!result) {
        throw new Error('Online AI returned an incomplete or invalid screening report.');
      }
      if (!result.isOralCavityImage) {
        recordFinding('gemini',result,res);
        return res.status(422).json({
          success: false,
          code: 'UNSUITABLE_ORAL_IMAGE',
          message: result.imageRejectionReason || 'No clear oral-cavity image was detected. Open your mouth and retake a well-lit, close-up image of the selected area.',
        });
      }
      result.modelUsed = `${model} (Server Proxy)`;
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
      recordFinding('gemini',result,res);

      return res.json({ success: true, result: { ...result, status: 'pending_clinician_review' } });
    } catch (error) {
      if (['AbortError', 'TimeoutError'].includes(error?.name)) timedOut = true;
      if (error.cause?.code === 'EACCES' || error.cause?.code === 'ENETUNREACH') {
        return res.status(503).json({ success: false, code: 'AI_NETWORK_BLOCKED',
          message: 'The screening server cannot reach the image provider.' });
      }
      lastError = error;
      console.error(`[AI oral screening] Model ${model} failed:`, error.message);
    }
  }

  if (unavailableCount === modelsToTry.length) {
    return res.status(503).json({ success: false, code: 'AI_PROVIDER_BUSY',
      message: 'Image screening is unavailable at the provider. Please retry later.' });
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
      ? 'Live image analysis could not be completed. Check the online AI configuration and retry.'
      : 'The AI service returned no screening report. Please retry or arrange a clinician examination.',
  });
});

/* ==========================================================================
   PERSISTED CONVERSATIONAL CLINICAL & OPERATIONAL ASSISTANT (/api/ai/chat)
   ========================================================================== */

router.get('/ai/chat', requireAuth, (req, res) => {
  const uid = String(req.auth.user?.id || 'anonymous');
  const patientId = String(req.query.patientId || '');
  if (patientId && !accessiblePatient(req.auth, patientId)) return res.sendStatus(404);
  const rows = patientId
    ? db.prepare('SELECT * FROM ai_chat_messages WHERE user_id = ? AND patient_id = ? ORDER BY created_at ASC LIMIT 60').all(uid, patientId)
    : db.prepare('SELECT * FROM ai_chat_messages WHERE user_id = ? AND patient_id = ? ORDER BY created_at ASC LIMIT 60').all(uid, '');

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

router.post('/ai/chat', requireAuth, requireApprovedAI, async (req, res) => {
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
  if (patientId && !accessiblePatient(req.auth, patientId)) return res.sendStatus(404);

  const serverKey = geminiKey;

  const roleContext = {
    anm_portal: 'The user is an ANM/frontline health worker.',
    phc_dashboard: 'The user is a PHC clinician.',
    specialist_dashboard: 'The user is an oral oncology specialist.',
    district_admin_dashboard: 'The user is a district health administrator.',
    system_admin_dashboard: 'The user is a system administrator.',
  }[dashboardType] || 'The user is a healthcare portal user.';
  const responseLanguage = language === 'te' ? 'Telugu' : 'the language used by the user';
  const patientSummary = safePatientContext
    ? `The user has opened a patient record. Only use patient details explicitly provided in the conversation.`
    : 'No patient record is currently selected.';
  const references = process.env.SYNTHETIC_TRIAL === '1'
    ? linkedSources(retrieve(cleanPrompt.slice(0,500), 5)).slice(0,3) : [];
  const context = references.length ? [
    'Research summaries for reference only. Cite matching IDs in brackets. State uncertainty and conflicts. Do not infer patient findings or assign a diagnosis or a score.',
    ...references.map(item => '['+item.id+'] '+item.text.slice(0,1200)),
  ].join('\n') : '';
  const systemInstruction = `You are Drishti, the conversational assistant for the Aarogya Drishti healthcare application in Alluri Sitharama Raju district, Andhra Pradesh. ${roleContext} ${patientSummary}
${context}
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
      message: 'Online AI is not configured on the server.',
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
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': String(serverKey).trim() },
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
        references: references.map(({id,source,version,url}) => ({id,source,version,url})),
        answer: rawText,
        citation: 'Drishti AI · Online',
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
    message: 'Online AI could not answer. Please try again later.',
  });
});
export default router;
