import { expect, it, vi } from 'vitest';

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
