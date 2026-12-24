import { getAuthToken, resolveMediaUrl } from './apiClient.js';

// Only send a bearer token to the configured API's media collection.
export function isClinicalMedia(src) {
  if (!src || typeof src !== 'string' || !/^https?:|^\//i.test(src)) return false;
  try {
    const collection = new URL(resolveMediaUrl('/api/media/'), window.location.origin);
    const target = new URL(resolveMediaUrl(src), window.location.origin);
    return target.origin === collection.origin && target.pathname.startsWith(collection.pathname)
      && /^[\w-]+$/.test(target.pathname.slice(collection.pathname.length))
      && !target.username && !target.password && !target.search && !target.hash;
  } catch {
    return false;
  }
}

export async function loadClinicalMedia(src, signal) {
  const token = getAuthToken();
  if (!token || !isClinicalMedia(src)) throw new Error('Photo unavailable.');
  const response = await fetch(resolveMediaUrl(src), {
    headers: { Authorization: 'Bearer ' + token },
    signal, credentials: 'omit', redirect: 'error', cache: 'no-store',
  });
  if (!response.ok) throw new Error('Photo unavailable.');
  const blob = await response.blob();
  if (signal?.aborted || getAuthToken() !== token || !/^image\/(?:jpeg|jpg|png|webp|gif)$/i.test(blob.type)) {
    throw new Error('Photo unavailable.');
  }
  return URL.createObjectURL(blob);
}
