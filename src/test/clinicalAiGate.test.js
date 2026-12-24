import { expect, it, vi } from 'vitest';
import express from 'express';
import { once } from 'node:events';

vi.mock('../../server/runtimeMode.js', () => ({ synthetic: false }));
vi.mock('../../server/db.js', () => ({}));
vi.mock('../../knowledge/retrieve.js', () => ({}));
vi.mock('../../knowledge/retrieved/index.js', () => ({}));
vi.mock('../../server/authMiddleware.js', () => ({
  requireAuth: (_req, _res, next) => next(),
}));

it('prevents offline research and automatic chat fallback when production AI is disabled', async () => {
  vi.stubEnv('DEV', false);
  vi.stubEnv('VITE_CLINICAL_AI_ENABLED', '0');
  vi.stubEnv('VITE_SYNTHETIC_TRIAL', '0');
  vi.stubGlobal('fetch', vi.fn());
  try {
    const {screenOnDevice} = await import('../services/offlineOral');
    const service = await import('../services/geminiOralCancerService');
    await expect(screenOnDevice('test')).rejects.toThrow('disabled');
    await expect(service.analyzeOralLesionWithGemini('test')).rejects.toMatchObject({code:'AI_REVIEW_REQUIRED'});
    expect((await service.askDrishtiClinicalAssistant('test')).mode).toBe('unavailable');
    expect(service.getOfflineClinicalChatResponse('test').mode).toBe('unavailable');
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});

it('keeps production online AI off by default and requires consent even after approval', async () => {
  const http = globalThis.fetch;
  vi.stubGlobal('fetch', vi.fn());
  vi.stubEnv('CLINICAL_AI_ENABLED', '');
  vi.stubEnv('GEMINI_API_KEY_FILE', '');
  vi.stubEnv('GEMINI_API_KEY', '');
  vi.stubEnv('LOCAL_FINDINGS', '');
  const app = express().use(express.json());
  const server = app.listen(0,'127.0.0.1');
  try {
    await once(server,'listening');
    const {default: router} = await import('../../server/routes/mediaAndAiRoutes.js');
    app.use('/api', router);
    const post = route => http('http://127.0.0.1:' + server.address().port + '/api/ai/' + route, {
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({imageBase64:'data:image/png;base64,AA==',prompt:'test'}),
    });
    for (const route of ['analyze','chat']) {
      const response = await post(route);
      expect(response.status).toBe(503);
      expect((await response.json()).code).toBe('AI_REVIEW_REQUIRED');
    }
    vi.stubEnv('CLINICAL_AI_ENABLED', '1');
    expect((await post('analyze')).status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    server.close();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
}, 30_000);
