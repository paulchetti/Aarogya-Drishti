import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { X509Certificate } from 'node:crypto';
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

test('hosted database trusts the dashboard CA with peer checks enabled', () => {
  const options = (host, extra={}) => databaseOptions({
    SUPABASE_DB_URL:'postgresql://user:example@'+host+'/postgres', ...extra
  }).ssl;
  for (const host of ['aws-1-ap-southeast-1.pooler.supabase.com','db.example.supabase.co']) {
    const ssl = options(host);
    assert.equal(ssl.rejectUnauthorized,true);
    const root = new X509Certificate(ssl.ca.at(-1));
    assert.ok(root.ca && root.verify(root.publicKey));
    assert.equal(root.fingerprint256,'80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA');
    assert.equal(options(host,{SUPABASE_DB_CA:'custom'}).ca,'custom');
  }
  assert.equal(options('db.example.supabase.co.example.org').ca,undefined);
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
