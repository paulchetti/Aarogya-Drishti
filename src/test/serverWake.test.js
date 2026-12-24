import { expect, it, vi } from 'vitest';

it('waits for one shared wake retry before submitting a registration once', async () => {
  vi.resetModules();
  vi.stubEnv('VITE_API_URL', 'https://example.onrender.com');
  vi.useFakeTimers();
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(Response.json({ success: true }));
  vi.stubGlobal('fetch', fetchMock);
  try {
    const { apiRequest, setSessionVerificationStatus } = await import('../services/apiClient');
    const { prepareHostedServer } = await import('../services/serverWake');
    setSessionVerificationStatus('verified', 'test');
    prepareHostedServer();
    const request = apiRequest('/patients', { method: 'POST', body: { name: 'Test' } });
    await vi.advanceTimersByTimeAsync(5000);
    expect((await request).ok).toBe(true);
    expect(fetchMock.mock.calls.map(([url]) => new URL(url).pathname))
      .toEqual(['/api/health', '/api/health', '/api/patients']);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});

it('shares a Render wake probe and extends only cold request deadlines', async () => {
  vi.stubEnv('VITE_API_URL', 'https://example.onrender.com');
  vi.useFakeTimers();
  const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) }));
  vi.stubGlobal('fetch', fetchMock);
  let stop;
  try {
    const { requestBudget, watchServerWake } = await import('../services/serverWake');
    expect(requestBudget(0)).toBe(0);
    expect(requestBudget(30000)).toBe(150000);
    stop = watchServerWake();
    window.dispatchEvent(new Event('focus'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(900000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(requestBudget(30000)).toBe(150000);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(requestBudget(30000)).toBe(30000);
  } finally {
    stop?.();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
