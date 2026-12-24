import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Load before database initialization and token signing, including ESM imports.
const envFile = process.env.NODE_ENV === 'test' ? null : fileURLToPath(new URL('../.env', import.meta.url));
if (process.env.NODE_ENV !== 'test' && process.env.SYNTHETIC_TRIAL !== '1' && existsSync(envFile)) {
  process.loadEnvFile(envFile);
}
export const production = process.env.NODE_ENV === 'production';
export const synthetic = !production || process.env.SYNTHETIC_TRIAL === '1';
export const databasePhotosEnabled = process.env.MEDIA_STORAGE_MODE === 'database' ||
  (!synthetic && process.env.MEDIA_STORAGE_MODE !== 'bucket');
if (production && (process.env.AUTH_SECRET || '').trim().length < 32) {
  throw Error('Set AUTH_SECRET to at least 32 random characters before starting production.');
}
if (production && synthetic && (!process.env.DB_PATH || !process.env.UPLOADS_DIR ||
    Object.keys(process.env).some(key => key.startsWith('SUPABASE_') && process.env[key]))) {
  throw Error('Synthetic trial requires dedicated DB_PATH and UPLOADS_DIR and no Supabase settings.');
}
