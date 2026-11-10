import express from 'express';
import fs from 'node:fs';
import { db, writeAuditEvent } from '../db.js';
import { getClientIp, requireAuth, persistImageIfDataUrl } from '../authMiddleware.js';

const router = express.Router();

/* ==========================================================================
   ORAL IMAGE & MEDIA FILE STORAGE (/api/media)
   ========================================================================== */

router.post('/media/upload', requireAuth, (req, res) => {
  const { dataUrl, patientId = '' } = req.body || {};
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return res.status(400).json({ success: false, message: 'Valid image dataUrl is required.' });
  }
  const uploadedBy = req.auth.user?.name || req.auth.user?.id || 'clinician';
  const url = persistImageIfDataUrl(dataUrl, { patientId, uploadedBy });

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
  if (!row || !fs.existsSync(row.file_path)) {
    return res.status(404).json({ success: false, message: 'Media file not found' });
  }
  res.setHeader('Content-Type', row.mime_type || 'image/jpeg');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.sendFile(row.file_path);
});

/* ==========================================================================
   SERVER-SIDE GEMINI ORAL ONCOLOGY AI PROXY (/api/ai)
   ========================================================================== */

router.post('/ai/analyze', requireAuth, async (req, res) => {
  const { imageBase64, mimeType = 'image/jpeg', patientContext = {} } = req.body || {};
  if (!imageBase64) {
    return res.status(400).json({ success: false, message: 'imageBase64 is required.' });
  }

  const serverKey =
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    req.headers['x-gemini-key'] ||
    '';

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
      const response = await fetch(endpoint, {
        method: 'POST',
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

export default router;

