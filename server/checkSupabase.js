import { existsSync } from 'node:fs';
import { Pool } from 'pg';
import { databaseOptions } from './supabaseConnection.js';

if (existsSync('.env')) process.loadEnvFile('.env');
let pool;
let client;
try {
  pool = new Pool(databaseOptions());
  client = await pool.connect();
  await client.query('BEGIN READ ONLY');
  const { rows } = await client.query("SELECT to_regclass('public.app_state_snapshots') IS NOT NULL AS present");
  const exists = rows[0].present && (await client.query(
    "SELECT EXISTS(SELECT 1 FROM public.app_state_snapshots WHERE snapshot_key='primary') AS present"
  )).rows[0].present;
  await client.query('ROLLBACK');
  console.log('Verified TLS connection. Primary snapshot:', exists ? 'present' : 'absent');
} catch (error) {
  console.error(pool ? 'Connection check failed: ' + (error.code || 'database error') : error.message);
  process.exitCode = 1;
} finally {
  client?.release(true);
  await pool?.end();
}
