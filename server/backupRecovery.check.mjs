// Only run in an empty, disposable local PostgreSQL database. No .env loading.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import { databaseOptions } from './supabaseConnection.js';
import { getPendingPhcRoster } from './phcRoster.js';
import { initializePatientBlocks, hydratePatient, splitPatient, storeBlocks } from './patientBlocks.js';

const config = databaseOptions();
assert.equal(config.host, '127.0.0.1');
assert.match(config.database, /^ad_(restore|chunk)_qa[0-9]*$/);
assert.equal(process.env.NODE_ENV, 'test');
const pool = new Pool(config);
const existing = await pool.query("SELECT to_regclass('public.app_state_snapshots') AS existing");
assert.equal(existing.rows[0].existing, null, 'Use a fresh test database');
function local() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE employees(id TEXT PRIMARY KEY, username TEXT UNIQUE, designation TEXT, facility TEXT,
      mandal TEXT, status TEXT, password_hash TEXT, must_change_password INTEGER);
    CREATE TABLE patients(id TEXT PRIMARY KEY, data_json TEXT);
    CREATE TABLE media_files(id TEXT PRIMARY KEY, filename TEXT, mime_type TEXT, file_path TEXT,
      patient_id TEXT REFERENCES patients(id), uploaded_by TEXT REFERENCES employees(id), created_at TEXT);
    CREATE TABLE sessions(token TEXT PRIMARY KEY);
    CREATE TABLE otp_challenges(key TEXT PRIMARY KEY);
  `);
  initializePatientBlocks(db);
  return db;
}
const roster = getPendingPhcRoster();
assert.equal(roster.length, 70);
const officer = roster.find(e => e.facility.startsWith('Tajangi ') && e.designation === 'phc_officer');
const worker = roster.find(e => e.facility.startsWith('Tajangi ') && e.designation === 'anm');
assert.ok(worker && officer);
const photo = {url:'/api/media/synthetic-photo', site:'Synthetic test'};
const fixture = {
  id:'synthetic-0', name:'పరీక్ష', assignedPhc:{name:officer.facility}, mandal:officer.mandal,
  oralPhotos:[photo], screeningHistory:[{id:'synthetic-scan',photo}],
  // Multiple patient history blocks and a payload larger than a 256 KiB snapshot chunk.
  timeline:Array.from({length:33}, (_,i)=>({i, note:'పరీక్ష '.repeat(550)})),
};
const mediaPath = 'supabase://qa-only/synthetic-0/synthetic-photo.jpg';
function verifyLinks(sqlite) {
  const row = sqlite.prepare('SELECT * FROM patients WHERE id=?').get(fixture.id);
  const patient = hydratePatient(sqlite,row);
  assert.deepEqual(JSON.parse(JSON.stringify(patient)), fixture);
  const media = sqlite.prepare(`SELECT m.*,e.username FROM media_files m
    JOIN employees e ON e.id=m.uploaded_by WHERE m.id=? AND m.patient_id=?`)
    .get(patient.screeningHistory[0].photo.url.split('/').at(-1),patient.id);
  assert.equal(media.file_path,mediaPath);
  assert.equal(media.username,worker.username);
  const staff = sqlite.prepare('SELECT * FROM employees ORDER BY username').all();
  assert.equal(staff.length,roster.length);
  assert.equal(staff.filter(e=>e.status==='Pending' && !e.password_hash).length,69);
  assert.equal(staff.find(e=>e.username===officer.username)?.facility,patient.assignedPhc.name);
  assert.equal(staff.find(e=>e.username===worker.username)?.status,'Active');
  assert.equal(sqlite.prepare('PRAGMA foreign_key_check').get(),undefined);
}
const writer = await import('./supabasePersistence.js?writer');
const source = local();
await writer.initializeSupabasePersistence(source);
const db = writer.createPersistenceAwareDb(source);
const addStaff = db.prepare('INSERT INTO employees VALUES(?,?,?,?,?,?,?,?)');
for (const e of roster) addStaff.run(e.username,e.username,e.designation,e.facility,e.mandal,
  e===worker?'Active':'Pending',e===worker?'synthetic-hash':'',e===worker?0:1);
db.prepare('INSERT INTO sessions VALUES (?)').run('synthetic-session');
db.prepare('INSERT INTO otp_challenges VALUES (?)').run('synthetic-challenge');
const insert = db.prepare('INSERT INTO patients VALUES (?,?)');
const {json,blocks} = splitPatient(fixture);
insert.run(fixture.id,json);
storeBlocks(db,fixture.id,blocks);
db.prepare('INSERT INTO media_files VALUES(?,?,?,?,?,?,?)').run('synthetic-photo',
  'synthetic-photo.jpg','image/jpeg',mediaPath,fixture.id,worker.username,new Date().toISOString());
const saves = [];
for (let i = 1; i < 12; i++) {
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
verifyLinks(restored);
assert.ok(reader.getSupabasePersistenceStatus().lastSyncedAt);
const point = await writer.createRecoveryPoint(source);
assert.equal(point.counts.patients, 12);
assert.equal(point.counts.employees, roster.length);
// A stale process cannot overwrite a confirmed update by another instance.
insert.run('synthetic-12', '{}');
await writer.flushSupabasePersistence(source);
const stale = reader.createPersistenceAwareDb(restored);
stale.prepare('INSERT INTO patients VALUES (?,?)').run('stale', '{}');
stale.prepare("UPDATE media_files SET file_path='stale'").run();
stale.prepare("UPDATE employees SET status='Suspended'").run();
await assert.rejects(reader.flushSupabasePersistence(restored), /not confirmed/);
assert.ok(reader.getSupabasePersistenceStatus().lastError);
await assert.rejects(reader.createRecoveryPoint(restored), /not confirmed|changed/);
const final = local();
const check = await import('./supabasePersistence.js?verify');
await check.initializeSupabasePersistence(final);
assert.deepEqual(rows(final), rows(source));
verifyLinks(final);
const manual = local();
const archive = await pool.query('SELECT state FROM public.app_state_snapshots WHERE snapshot_key=$1', [point.fileName]);
assert.deepEqual(archive.rows[0].state.sessions,[]);
assert.deepEqual(archive.rows[0].state.otp_challenges,[]);
check.restoreSnapshot(manual, archive.rows[0].state);
assert.equal(rows(manual).length, 12);
verifyLinks(manual);
const broken = structuredClone(archive.rows[0].state);
broken.patient_blocks.pop();
assert.throws(()=>check.restoreSnapshot(final, broken), /Incomplete patient history/);
assert.deepEqual(rows(final),rows(source));
verifyLinks(final);
manual.close();
for (const connection of [source, restored, final]) connection.close();
await pool.end();
console.log('PASS TLS, concurrent saves, restart, Unicode, 70 staff slots, linked media metadata, stale writer rejection, session-free archive, damaged history rollback and 13 restored records');
