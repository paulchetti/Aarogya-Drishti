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
  const { message, prompt, dashboardType = 'phc_dashboard', patientContext = null, language = 'en' } = req.body || {};
  const cleanMsg = String(message || prompt || '').trim();
  if (!cleanMsg) {
    return res.status(400).json({ success: false, message: 'Message cannot be empty.' });
  }

  const uid = String(req.auth.user?.id || 'anonymous');
  const ptId = String(patientContext?.id || '');
  const now = new Date().toISOString();

  db.prepare('INSERT INTO ai_chat_messages (id, user_id, patient_id, role, text, attachment_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    `MSG-U-${Date.now()}`,
    uid,
    ptId,
    'user',
    cleanMsg,
    '',
    now
  );

  const serverKey =
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    req.headers['x-gemini-key'] ||
    '';

  const ptSummary = patientContext
    ? `Active Patient Context: ${patientContext.name} (${patientContext.ageSex || ''}), Village ${patientContext.village || ''}, Status: ${patientContext.status || ''}, Finding: ${patientContext.aiAssessment?.classification || 'Pending'}.`
    : 'No specific patient open; general Aarogya Drishti tribal rural oncology & primary care guidance.';

  const systemInstruction = `You are Drishti AI, an authoritative, compassionate clinical & operational healthcare assistant for "Aarogya Drishti" helping ${req.auth.user?.name || 'Clinician/Citizen'} (${req.auth.designation || dashboardType}) across all 11 tribal mandals of Alluri Sitharama Raju (ASR) District, Andhra Pradesh (Paderu, Araku Valley, Chintapalli, Ananthagiri, Dumbriguda, Hukumpeta, G.Madugula, Pedabayalu, Munchingi Puttu, Koyyuru, G.K.Veedhi).
${ptSummary}
Language preference: ${language === 'te' ? 'Respond clearly in Telugu (తెలుగు) with concise clinical bullet points.' : 'Respond clearly with bullet points and actionable next steps in English.'}

Answer questions directly and thoroughly for:
1. Where to go for oral testing:
   - In-app AI test: Use camera icon or "Start AI Screening".
   - Village Sub-Centre: Local ANM / ASHA door-to-door screening.
   - PHC: Primary Health Centres across the 11 mandals of ASR district.
   - Mobile Screening Vans & Advanced Biopsy: Area Hospital Paderu or KGH Visakhapatnam.
2. App Workflows:
   - Patient Intake registration, Oral AI Screening, Specialist Referral, and Live Teleconsultation.
3. Medications & Clinical Protocols:
   - OSMF (Lycopene, intralesional dexamethasone + hyaluronidase, mouth-opening exercises, habit cessation), Leukoplakia & Erythroplakia (Toluidine blue + 4mm punch biopsy), Mouth ulcers (>14 days urgent biopsy), Candidiasis, Reverse smoking cessation.`;

  let replyText = '';
  let modelUsed = 'Offline Clinical Rule Engine';

  if (serverKey && String(serverKey).trim()) {
    const modelsToTry = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-1.5-flash'];
    for (const model of modelsToTry) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${String(serverKey).trim()}`;
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${systemInstruction}\n\nUser Question: ${cleanMsg}` }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 1024 },
          }),
        });
        if (!response.ok) continue;
        const data = await response.json();
        const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (candidateText) {
          replyText = candidateText.trim();
          modelUsed = model;
          break;
        }
      } catch {
        // try next model
      }
    }
  }

  if (!replyText) {
    const low = cleanMsg.toLowerCase();
    if (low.includes('osmf') || low.includes('trismus') || low.includes('opening')) {
      replyText = language === 'te'
        ? 'ఓరల్ సబ్‌మ్యూకస్ ఫైబ్రోసిస్ (OSMF) లక్షణాలు కనిపిస్తే పాన్/గుట్కా వెంటనే ఆపి, నోటి తెరుచుకునే కొలత (IID) నమోదు చేసి పాడేరు ఏరియా ఆసుపత్రికి రెఫర్ చేయండి.'
        : 'For suspected OSMF / trismus: record Inter-Incisal Distance (IID), advise immediate cessation of areca nut/gutkha, apply topical antioxidants, and initiate urgent Paderu specialist review.';
    } else if (low.includes('biopsy') || low.includes('red') || low.includes('white') || low.includes('ulcer') || low.includes('lesion')) {
      replyText = language === 'te'
        ? 'అనుమానాస్పద తెలుపు/ఎరుపు మచ్చ లేదా నయం కాని పుండు 2 వారాలకు మించి ఉంటే 4mm పంచ్ బయాప్సీ మరియు టొల్యూడిన్ బ్లూ స్టెయినింగ్ కోసం వెంటనే స్పెషలిస్ట్ రెఫరల్ జారీ చేయండి.'
        : 'Persistent >2-week leukoplakia/erythroplakia/non-healing ulcer requires Toluidine Blue in-vivo staining, 4mm punch core biopsy in 10% neutral formalin, and specialist oncology staging.';
    } else {
      replyText = language === 'te'
        ? `${patientContext ? `${patientContext.name} కోసం: ` : ''}దయచేసి పోర్టల్‌లో ఉన్న తాజా AI స్క్రీనింగ్, బయాప్సీ ల్యాబ్ ఆర్డర్‌లు మరియు అపాయింట్‌మెంట్‌లను సమీక్షించండి.`
        : `${patientContext ? `For ${patientContext.name}: ` : ''}Review recent AI screening biomarkers, issue a specialist referral/biopsy order if concordance >65%, or start a live Teleconsultation call for direct oncology review.`;
    }
  }

  const replyAt = new Date().toISOString();
  db.prepare('INSERT INTO ai_chat_messages (id, user_id, patient_id, role, text, attachment_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    `MSG-A-${Date.now()}`,
    uid,
    ptId,
    'assistant',
    replyText,
    '',
    replyAt
  );

  return res.json({
    success: true,
    reply: replyText,
    answer: replyText,
    modelUsed,
    citation: `Aarogya Drishti AI (${modelUsed})`,
    createdAt: replyAt,
  });
});
export default router;

