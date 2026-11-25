const projectUrl = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const bucket = String(process.env.SUPABASE_STORAGE_BUCKET || 'oral-screening-photos').trim();
let bucketReady = false;

export function isSupabaseStorageConfigured() {
  return Boolean(projectUrl && secretKey && bucket);
}

function headers(extra = {}) {
  return { apikey: secretKey, Authorization: `Bearer ${secretKey}`, ...extra };
}

async function ensureBucket() {
  if (bucketReady) return;
  const response = await fetch(`${projectUrl}/storage/v1/bucket`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id: bucket, name: bucket, public: false }),
  });
  if (!response.ok && response.status !== 409) {
    throw new Error(`Unable to prepare Supabase Storage bucket (${response.status}).`);
  }
  bucketReady = true;
}

export async function uploadPrivateImage({ objectKey, bytes, mimeType }) {
  if (!isSupabaseStorageConfigured()) return null;
  await ensureBucket();
  const response = await fetch(`${projectUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectKey}`, {
    method: 'POST',
    headers: headers({ 'Content-Type': mimeType, 'x-upsert': 'false' }),
    body: bytes,
  });
  if (!response.ok) throw new Error(`Supabase Storage upload failed (${response.status}).`);
  return { bucket, objectKey };
}

export async function downloadPrivateImage({ bucket: objectBucket, objectKey }) {
  if (!isSupabaseStorageConfigured()) return null;
  const response = await fetch(
    `${projectUrl}/storage/v1/object/authenticated/${encodeURIComponent(objectBucket)}/${objectKey}`,
    { headers: headers() }
  );
  if (!response.ok) return null;
  return response;
}

