const projectUrl = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const bucket = String(process.env.SUPABASE_STORAGE_BUCKET || 'oral-screening-photos').trim();

export function isSupabaseStorageConfigured() {
  return Boolean(projectUrl && secretKey && bucket);
}

function headers(extra = {}) {
  // Modern secret keys are opaque API keys. Only legacy role JWTs are bearer tokens.
  return { apikey: secretKey, ...(secretKey.startsWith('sb_secret_') ? {} :
    { Authorization: `Bearer ${secretKey}` }), ...extra };
}

function storageRequest(path, options) {
  return fetch(`${projectUrl}/storage/v1/${path}`, {
    redirect: 'error', cache: 'no-store', ...options,
  });
}

function encodeObjectKey(key) {
  const parts = key.split('/');
  if (parts.length !== 2 || parts.some(part => !part || part === '.' || part === '..')) {
    throw new Error('Invalid image storage key.');
  }
  return parts.map(encodeURIComponent).join('/');
}

async function ensurePrivateBucket(signal, allowCreate = false) {
  const inspect = () => storageRequest(`bucket/${encodeURIComponent(bucket)}`, { headers: headers(), signal });
  let response = await inspect();
  if (allowCreate && (response.status === 404 || (response.status === 400 && Number((await response.json()).statusCode) === 404))) {
    await storageRequest('bucket', {
      signal,
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ id: bucket, name: bucket, public: false }),
    });
    response = await inspect();
  }
  // Existing or concurrently provisioned buckets may have different permissions.
  if (!response.ok || (await response.json()).public !== false) {
    throw new Error('Private image bucket is not available.');
  }
}

const maxBytes = 25 * 1024 * 1024;
export function validateImage(objectKey, mimeType, bytes) {
  const extension = objectKey.split('.').pop().toLowerCase();
  const type = 'image/' + (extension === 'jpg' ? 'jpeg' : extension);
  const start = Buffer.from(bytes.subarray(0, 12));
  const valid =
    (type === 'image/jpeg' && start.subarray(0,3).toString('hex') === 'ffd8ff') ||
    (type === 'image/png' && start.subarray(0,8).toString('hex') === '89504e470d0a1a0a') ||
    (type === 'image/gif' && /^GIF8[79]a/.test(start.toString('latin1'))) ||
    (type === 'image/webp' && start.toString('latin1',0,4) === 'RIFF' && start.toString('latin1',8) === 'WEBP');
  if (!valid || type !== mimeType || bytes.length > maxBytes) throw new Error('Invalid private image content or MIME type.');
}

async function readObject(objectKey, signal, limit) {
  const response = await storageRequest(
    `object/authenticated/${encodeURIComponent(bucket)}/${encodeObjectKey(objectKey)}`,
    { headers: headers(), signal }
  );
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    return null;
  }
  const mimeType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw new Error('Private image exceeds expected size.');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, size);
  validateImage(objectKey, mimeType, bytes);
  return { bytes, mimeType };
}

export async function uploadPrivateImage({ objectKey, bytes, mimeType }) {
  if (!isSupabaseStorageConfigured()) return null;
  validateImage(objectKey, mimeType, bytes);
  const signal = AbortSignal.timeout(15000);
  await ensurePrivateBucket(signal, true);
  const response = await storageRequest(`object/${encodeURIComponent(bucket)}/${encodeObjectKey(objectKey)}`, {
    method: 'POST',
    signal,
    headers: headers({ 'Content-Type': mimeType, 'x-upsert': 'false' }),
    body: bytes,
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`Supabase Storage upload failed (${response.status}).`);
  const verified = await readObject(objectKey, signal, bytes.length);
  if (!verified || !verified.bytes.equals(bytes)) throw new Error('Private image readback failed.');
  return { bucket, objectKey };
}

export async function downloadPrivateImage({ bucket: objectBucket, objectKey }) {
  if (!isSupabaseStorageConfigured() || objectBucket !== bucket) return null;
  const signal = AbortSignal.timeout(15000);
  await ensurePrivateBucket(signal);
  const result = await readObject(objectKey, signal, maxBytes);
  return result ? new Response(result.bytes, { headers: { 'Content-Type': result.mimeType } }) : null;
}

