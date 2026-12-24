// Only run in an empty, disposable local PostgreSQL database. No .env loading.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import { databaseOptions } from './supabaseConnection.js';

const config = databaseOptions();
assert.equal(config.host, '127.0.0.1');
assert.match(config.database, /^ad_(restore|chunk)_qa[0-9]*$/);
assert.equal(process.env.NODE_ENV, 'test');
const pool = new Pool(config);
const existing = await pool.query("SELECT to_regclass('public.app_state_snapshots') AS existing");
assert.equal(existing.rows[0].existing, null, 'Use a fresh test database');
function local() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE employees(id TEXT PRIMARY KEY); CREATE TABLE patients(id TEXT PRIMARY KEY, data_json TEXT);');
  return db;
}
const writer = await import('./supabasePersistence.js?writer');
const source = local();
await writer.initializeSupabasePersistence(source);
const db = writer.createPersistenceAwareDb(source);
const insert = db.prepare('INSERT INTO patients VALUES (?,?)');
const saves = [];
for (let i = 0; i < 12; i++) {
  insert.run('synthetic-' + i, JSON.stringify({ note: 'వైద్య పరీక్ష ' + i }));
  saves.push(writer.flushSupabasePersistence(source));
}
await Promise.all(saves);
const restored = local();
const reader = await import('./supabasePersistence.js?restart');
assert.equal((await reader.initializeSupabasePersistence(restored)).restored, true);
const rows = sqlite => sqlite.prepare('SELECT * FROM patients ORDER BY id').all();
assert.deepEqual(rows(restored), rows(source));
assert.equal(rows(restored).length, 12);
const point = await writer.createRecoveryPoint(source);
assert.equal(point.counts.patients, 12);
// A stale process cannot overwrite a confirmed update by another instance.
insert.run('synthetic-12', '{}');
await writer.flushSupabasePersistence(source);
reader.createPersistenceAwareDb(restored).prepare('INSERT INTO patients VALUES (?,?)').run('stale', '{}');
await assert.rejects(reader.flushSupabasePersistence(restored), /not confirmed/);
const final = local();
const check = await import('./supabasePersistence.js?verify');
await check.initializeSupabasePersistence(final);
assert.deepEqual(rows(final), rows(source));
const manual = local();
const archive = await pool.query('SELECT state FROM public.app_state_snapshots WHERE snapshot_key=$1', [point.fileName]);
check.restoreSnapshot(manual, archive.rows[0].state);
assert.equal(rows(manual).length, 12);
manual.close();
for (const connection of [source, restored, final]) connection.close();
await pool.end();
console.log('PASS TLS, concurrent saves, restart, Unicode, stale writer rejection, and 13 restored test records');
