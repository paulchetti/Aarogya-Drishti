// Local development only. Do not sync the test database with a remote database.
import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
if (process.env.NODE_ENV === 'production' || process.env.SUPABASE_URL) {
  throw Error('Research preview requires local development without Supabase configuration.');
}
Object.assign(process.env, {
  SUPABASE_DB_URL:'', SUPABASE_DB_PASSWORD:'', SUPABASE_DB_TEMPLATE:'',
  API_LOOPBACK_ONLY:'1', DB_PATH:'server/data/core-preview.db',
  UPLOADS_DIR:'server/uploads/core-preview', RESEARCH_REVIEW:'1',
  EXPERIMENTAL_MODEL_ENABLED:'true', EXPERIMENTAL_MODEL_URL:'http://127.0.0.1:8791/evaluate',
});
const { createApp } = await import('./index.js');
createApp().listen(4000, '127.0.0.1', () => console.log('Research API on http://127.0.0.1:4000'));
