import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, setSessionVerificationStatus } from '../services/apiClient.js';

describe('clinical API session gate', () => {
  afterEach(() => {
    setSessionVerificationStatus('unverified');
    vi.unstubAllGlobals();
  });

  it('blocks clinical reads and writes until the server verifies the session', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/patients')).resolves.toMatchObject({ blocked: true, status: 401 });
    await expect(
      apiRequest('/patients/patient-1/appointments', {
        method: 'POST',
        body: { appointmentType: 'test-only' },
      })
    ).resolves.toMatchObject({ blocked: true, status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps demo mode isolated from production clinical endpoints', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    setSessionVerificationStatus('demo', 'demo-user');

    await expect(apiRequest('/patients')).resolves.toMatchObject({ blocked: true });
    await expect(
      apiRequest('/patients/patient-1/referrals', { method: 'POST', body: { reason: 'test-only' } })
    ).resolves.toMatchObject({ blocked: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('aborts and returns 504 AI_TIMEOUT when timeoutMs is exceeded', async () => {
    setSessionVerificationStatus('verified', 'doctor-1');
    vi.stubGlobal(
      'fetch',
      vi.fn((_url, opts) => new Promise((_resolve, reject) => {
        opts?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted.');
          err.name = 'AbortError';
          reject(err);
        });
      }))
    );

    const res = await apiRequest('/ai/chat', { method: 'POST', body: { prompt: 'hello' }, timeoutMs: 25 });
    expect(res).toMatchObject({
      ok: false,
      status: 504,
      timedOut: true,
      data: { code: 'AI_TIMEOUT' },
    });
  });
});
