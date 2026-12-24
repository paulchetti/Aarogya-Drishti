import express from 'express';
import { requireAuth } from '../authMiddleware.js';
import { synthetic } from '../runtimeMode.js';

// This adapter intentionally sits outside the clinical workflow.  A model trained
// from an imported dataset must be independently validated before it can inform a
// patient record, triage, referral, or the production Gemini screening report.
const router = express.Router();
const ALLOWED_IMAGE = /^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/i;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PREDICTIONS = 12;

function enabled() {
  return synthetic && String(process.env.EXPERIMENTAL_MODEL_ENABLED || '').toLowerCase() === 'true';
}

function configuredEndpoint() {
  const value = String(process.env.EXPERIMENTAL_MODEL_URL || '').trim();
  if (!value) return '';
  try {
    const url = new URL(value);
    // A local worker is useful in development; deployments should use HTTPS.
    const local = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
    return url.protocol === 'https:' || (local && url.protocol === 'http:') ? url.toString() : '';
  } catch {
    return '';
  }
}

function normalizePredictions(payload) {
  const raw = Array.isArray(payload?.predictions) ? payload.predictions : [];
  return raw.slice(0, MAX_PREDICTIONS).flatMap((item) => {
    const label = String(item?.label || '').trim().slice(0, 120);
    const score = Number(item?.score);
    // Scores may be probabilities or model logits; keep them opaque and bounded
    // so callers cannot mistake them for a clinical probability.
    if (!label || !Number.isFinite(score)) return [];
    return [{ label, score: Math.max(-1_000_000, Math.min(1_000_000, score)) }];
  });
}

router.get('/research/oral-model/status', requireAuth, (req, res) => {
  const endpoint = configuredEndpoint();
  return res.json({
    success: true,
    available: enabled() && Boolean(endpoint),
    researchOnly: true,
    clinicalUseAllowed: false,
    message: enabled() && endpoint
      ? 'Experimental model is available for offline research evaluation only.'
      : 'Experimental model is not configured.',
  });
});

router.post('/research/oral-model/analyze', requireAuth, async (req, res) => {
  if (!enabled()) {
    return res.status(403).json({ success: false, message: 'Experimental model access is disabled.' });
  }
  const endpoint = configuredEndpoint();
  if (!endpoint) {
    return res.status(503).json({ success: false, message: 'Experimental model endpoint is not configured.' });
  }

  const imageDataUrl = req.body?.imageDataUrl;
  const match = typeof imageDataUrl === 'string' ? imageDataUrl.match(ALLOWED_IMAGE) : null;
  if (!match || Buffer.from(match[1], 'base64').length > MAX_IMAGE_BYTES) {
    return res.status(400).json({ success: false, message: 'Provide a JPEG, PNG, or WebP image smaller than 8 MB.' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      // Do not include patient identifiers, history, or workflow context.
      body: JSON.stringify({ imageDataUrl, task: 'research_evaluation' }),
    });
    if (!upstream.ok) {
      return res.status(502).json({ success: false, message: 'Experimental model did not return a usable response.' });
    }
    const output = await upstream.json();
    const predictions = normalizePredictions(output);
    if (!predictions.length) {
      return res.status(502).json({ success: false, message: 'Experimental model response contained no usable research predictions.' });
    }
    return res.json({
      success: true,
      researchOnly: true,
      clinicalUseAllowed: false,
      disclaimer: 'Research evaluation only. Do not use these predictions for diagnosis, risk scoring, triage, referral, or patient-care decisions.',
      modelVersion: String(output?.modelVersion || 'unversioned-experimental').slice(0, 120),
      predictions,
    });
  } catch (error) {
    return res.status(502).json({
      success: false,
      message: error?.name === 'AbortError'
        ? 'Experimental model request timed out.'
        : 'Experimental model request failed.',
    });
  } finally {
    clearTimeout(timer);
  }
});

export default router;
