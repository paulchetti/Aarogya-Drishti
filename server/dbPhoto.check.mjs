// Run with node --test server/dbPhoto.check.mjs. Uses only synthetic records and loopback.
import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test('database-only uploads fail closed without PostgreSQL and never use local or external storage', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'ad-dbphoto-'));
  t.after(() => rmSync(folder, {recursive:true, force:true}));
  for (const key of Object.keys(process.env)) {
    if (/^(SUPABASE_|BOOTSTRAP_|OTP_|SYNTHETIC_TRIAL)/.test(key)) delete process.env[key];
  }
  Object.assign(process.env, {
    NODE_ENV:'test', AUTH_SECRET:randomUUID(), DB_PATH:':memory:', UPLOADS_DIR:folder,
    MEDIA_STORAGE_MODE:'database', CLINICAL_AI_ENABLED:'0',
  });
  const http = globalThis.fetch;
  const external = t.mock.method(globalThis, 'fetch', async () => { throw Error('External calls disabled'); });
  const { createApp } = await import('./index.js');
  const { db, sqlite, savePatientObject } = await import('./db.js');
  const { issueServerSession } = await import('./authMiddleware.js');
  const server = createApp().listen(0, '127.0.0.1');
  t.after(() => { server.close(); sqlite.close(); });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, token, body) => http(base + path, {
    method:body ? 'POST' : 'GET', redirect:'error',
    headers:{...(token ? {Authorization:'Bearer ' + token} : {}),'Content-Type':'application/json'},
    body:body ? JSON.stringify(body) : undefined,
  });
  const session = (facility, designation) => {
    const user = db.prepare('SELECT id FROM employees WHERE facility LIKE ? AND designation=?')
      .get(facility + '%',designation);
    return issueServerSession({userType:'employee',userId:user.id,designation,viewMode:designation}).token;
  };
  const id = 'db-photo-synthetic';
  savePatientObject({id,name:'Synthetic photo test',mandal:'Chintapalle',
    assignedPhc:{name:'Tajangi Primary Health Centre'},consents:{imagingConsent:true}});
  const anm = session('Tajangi','anm');
  const other = session('Korukonda','phc_officer');
  const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const dataUrl = 'data:image/png;base64,' + image;
  const upload = token => request('/api/media/upload',token,{patientId:id,dataUrl});
  const initial = db.prepare('SELECT count(*) AS n FROM media_files').get().n;
  assert.equal((await upload()).status,401);
  assert.equal((await upload(other)).status,404);
  const uploaded = await upload(anm);
  assert.equal(uploaded.status,503);
  const response = await uploaded.json();
  assert.equal(response.success,false);
  assert.equal(response.url,undefined);
  assert.equal(JSON.stringify(response).includes(image),false);
  assert.equal(db.prepare('SELECT count(*) AS n FROM media_files').get().n,initial);
  assert.equal(db.prepare('SELECT data_json FROM patients WHERE id=?').get(id).data_json.includes(image),false);
  assert.deepEqual(readdirSync(folder),[]);
  assert.equal(external.mock.callCount(),0);
});
