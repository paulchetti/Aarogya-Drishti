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
    redirect: 'error', signal: AbortSignal.timeout(15000), ...options,
  });
}

function encodeObjectKey(key) {
  const parts = key.split('/');
  if (parts.length !== 2 || parts.some(part => !part || part === '.' || part === '..')) {
    throw new Error('Invalid image storage key.');
  }
  return parts.map(encodeURIComponent).join('/');
}

async function ensurePrivateBucket() {
  const inspect = () => storageRequest(`bucket/${encodeURIComponent(bucket)}`, { headers: headers() });
  let response = await inspect();
  if (response.status === 404 || (response.status === 400 && Number((await response.json()).statusCode) === 404)) {
    await storageRequest('bucket', {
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

export async function uploadPrivateImage({ objectKey, bytes, mimeType }) {
  if (!isSupabaseStorageConfigured()) return null;
  await ensurePrivateBucket();
  const response = await storageRequest(`object/${encodeURIComponent(bucket)}/${encodeObjectKey(objectKey)}`, {
    method: 'POST',
    headers: headers({ 'Content-Type': mimeType, 'x-upsert': 'false' }),
    body: bytes,
  });
  if (!response.ok) throw new Error(`Supabase Storage upload failed (${response.status}).`);
  return { bucket, objectKey };
}

export async function downloadPrivateImage({ bucket: objectBucket, objectKey }) {
  if (!isSupabaseStorageConfigured() || objectBucket !== bucket) return null;
  const response = await storageRequest(
    `object/authenticated/${encodeURIComponent(objectBucket)}/${encodeObjectKey(objectKey)}`,
    { headers: headers() }
  );
  if (!response.ok) return null;
  return response;
}

