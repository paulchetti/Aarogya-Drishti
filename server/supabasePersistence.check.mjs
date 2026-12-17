import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { databaseOptions } from './supabaseConnection.js';
import { restoreSnapshot } from './supabasePersistence.js';

test('server pool decodes password and enforces TLS', () => {
  const opts = databaseOptions({ SUPABASE_DB_URL:'postgresql://postgres.demo:a%40b%23c@pool.example:5432/postgres?sslmode=disable' });
  assert.equal(opts.password,'a@b#c');
  assert.equal(opts.ssl.rejectUnauthorized,true);
  assert.equal(opts.port,5432);
  assert.equal(databaseOptions({
    SUPABASE_DB_TEMPLATE:'postgresql://postgres.demo:[YOUR-PASSWORD]@pool.example:5432/postgres',
    SUPABASE_DB_PASSWORD:'a@b#c/$%',
  }).password,'a@b#c/$%');
  assert.throws(() => databaseOptions({}));
  assert.throws(() => databaseOptions({SUPABASE_DB_URL:'postgres://postgres:[YOUR-PASSWORD]@example.com/postgres'}));
});

test('restore rolls back malformed snapshots and preserves newer local tables', () => {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE employees(id INTEGER PRIMARY KEY); CREATE TABLE patients(id INTEGER PRIMARY KEY); CREATE TABLE newer(id INTEGER PRIMARY KEY); INSERT INTO employees VALUES(1); INSERT INTO newer VALUES(7)");
  assert.throws(() => restoreSnapshot(db, {}));
  assert.throws(() => restoreSnapshot(db, {employees:[{id:2}],patients:[{id:4},{id:4}]}));
  assert.equal(db.prepare('SELECT id FROM employees').get().id,1);
  assert.equal(restoreSnapshot(db,{employees:[{id:2}],patients:[{id:4}]}),true);
  assert.equal(db.prepare('SELECT id FROM patients').get().id,4);
  assert.equal(db.prepare('SELECT id FROM newer').get().id,7);
  db.close();
});
