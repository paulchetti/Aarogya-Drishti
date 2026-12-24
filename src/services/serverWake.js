const base = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');
const hosted = /^https:\/\/[\w-]+\.onrender\.com$/i.test(base);
let lastResponse = -Infinity;
let pending;
let lastProbe = -Infinity;

function mayBeAsleep() {
  return hosted && Date.now() - lastResponse >= 15 * 60_000;
}

export function noteServerResponse() {
  lastResponse = Date.now();
}

// Give the original request time to finish without replaying OTPs or writes.
export function requestBudget(ms) {
  return ms > 0 && mayBeAsleep() ? ms + 120_000 : ms;
}

export function prepareHostedServer() {
  if (pending) return pending;
  if (!mayBeAsleep() || !navigator.onLine || Date.now() - lastProbe < 60_000) return;
  lastProbe = Date.now();
  pending = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    try {
      for (const delay of [0, 5000, 15000, 30000]) {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        if (!navigator.onLine || controller.signal.aborted) break;
        const response = await fetch(base + '/api/health', {
          cache: 'no-store', credentials: 'omit', signal: controller.signal,
        });
        if (response.ok && (await response.json()).ok) noteServerResponse();
        if (response.status !== 429 || response.headers.get('retry-after')) break;
      }
    } catch {
      // A failed probe must never block normal requests or change the session.
    } finally {
      clearTimeout(timer);
    }
  })().finally(() => { pending = null; });
  return pending;
}

export function watchServerWake() {
  const wake = () => { if (!document.hidden) prepareHostedServer(); };
  if (!hosted) return;
  wake();
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('focus', wake);
  window.addEventListener('online', wake);
  return () => {
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('focus', wake);
    window.removeEventListener('online', wake);
  };
}
