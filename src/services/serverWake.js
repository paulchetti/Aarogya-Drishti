const base = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const hosted = /^https:\/\/[\w-]+\.onrender\.com$/i.test(base);
let lastResponse = -Infinity;
let pending = false;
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

export function watchServerWake() {
  async function wake() {
    if (!mayBeAsleep() || pending || document.hidden || !navigator.onLine || Date.now() - lastProbe < 60_000) return;
    lastProbe = Date.now();
    pending = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    try {
      const response = await fetch(base + '/api/health', {
        cache: 'no-store', credentials: 'omit', signal: controller.signal,
      });
      if (response.ok && (await response.json()).ok) noteServerResponse();
    } catch {
      // A failed probe must never block normal requests or change the session.
    } finally {
      clearTimeout(timer);
      pending = false;
    }
  }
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
