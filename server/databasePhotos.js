import { createHash } from 'node:crypto';
import { validateImage } from './supabaseStorage.js';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const keys = id => ['media:' + id, 'archive:ASR/media/' + id];

// Keep the immutable bytes outside the frequently rewritten patient snapshot.
// Both copies live in the same RLS-protected database as the primary snapshot.
export async function preparePhoto({id, patientId, filename, mimeType, base64}) {
  const bytes = Buffer.from(base64,'base64');
  if (!patientId || bytes.toString('base64') !== base64) throw Error('Invalid photo payload');
  validateImage(filename,mimeType,bytes);
  // Decode a bounded preview to detect broken uploads. Preserve the input bytes.
  const { default: sharp } = await import('sharp');
  const decoder = sharp(bytes, {limitInputPixels:40000000, failOn:'warning'});
  const info = await decoder.metadata();
  if ('image/' + info.format !== mimeType || (info.pages || 1) !== 1) throw Error('Invalid still image');
  await decoder.resize(16,16,{fit:'inside',withoutEnlargement:true}).raw().toBuffer();
  const sha = digest(bytes);
  return { id, patientId, mimeType, base64, sha };
}

export async function insertPhotos(client, photos) {
  for (const photo of photos) {
    const [primary, archive] = keys(photo.id);
    await client.query(
      'INSERT INTO public.app_state_snapshots(snapshot_key,state) VALUES ($1,$3::jsonb),($2,$3::jsonb)',
      [primary,archive,JSON.stringify(photo)]);
    const {rows} = await client.query(`
      SELECT count(*)::int AS verified FROM public.app_state_snapshots
      WHERE snapshot_key IN ($1,$2) AND state->>'id'=$3 AND state->>'patientId'=$4
        AND state->>'mimeType'=$5 AND state->>'sha'=$6
        AND encode(sha256(decode(state->>'base64','base64')),'hex')=$6`,
      [primary,archive,photo.id,photo.patientId,photo.mimeType,photo.sha]);
    if (rows[0].verified !== 2) throw Error('Photo save verification failed');
  }
}

// Only called after the normal authenticated patient ownership check.
export async function readPhoto(pool, row) {
  for (const key of keys(row.id)) {
    const {rows} = await pool.query('SELECT state FROM public.app_state_snapshots WHERE snapshot_key=$1',[key]);
    const photo = rows[0]?.state;
    if (photo?.id !== row.id || photo.patientId !== row.patient_id || photo.mimeType !== row.mime_type ||
        typeof photo.base64 !== 'string' || row.file_path !== 'database://' + row.id + '/' + photo.sha) continue;
    const bytes = Buffer.from(photo.base64,'base64');
    if (digest(bytes) !== photo.sha) continue;
    try { validateImage(row.filename,row.mime_type,bytes); } catch { continue; }
    if (key.startsWith('archive:')) console.warn('[Media] Serving verified ASR copy. Primary photo needs review.');
    return bytes;
  }
  return null;
}
