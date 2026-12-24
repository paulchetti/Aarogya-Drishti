// Real app routes, simulated sync status and a disposable local database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { verifyStorage } from './registration-rehearsal.mjs';

test('operator test checks sync, denies unmarked patients, retries once without duplicating, verifies bytes and logs out', async t => {
  const uploads = mkdtempSync(join(tmpdir(),'ad-verify-'));
  for (const k of Object.keys(process.env)) if (/^(SUPABASE_|BOOTSTRAP_|GEMINI_|OTP_|SYNTHETIC_TRIAL)/.test(k)) delete process.env[k];
  Object.assign(process.env, { NODE_ENV:'test', MEDIA_STORAGE_MODE:'local', DB_PATH:':memory:', UPLOADS_DIR:uploads, AUTH_SECRET:randomUUID() });
  const http = fetch;
  let origin, synced = false, corrupt = false;
  t.mock.method(globalThis,'fetch',async (url,options) => {
    assert.ok(origin && url.startsWith(origin));
    assert.equal(options.redirect,'error');
    const path = url.slice(origin.length);
    const response = await http(url, options);
    if (path === 'admin/system-state' && synced && response.ok) {
      const state = await response.json();
      state.persistence = {enabled:true,lastSyncedAt:new Date().toISOString(),pending:false,lastError:null};
      return Response.json(state);
    }
    if (path.startsWith('media/') && response.ok && corrupt)
      return new Response('wrong bytes',{headers:response.headers});
    return response;
  });
  const {createApp} = await import('../server/index.js');
  const {db,sqlite,savePatientObject} = await import('../server/db.js');
  const {hashStaffPassword} = await import('../server/identityPolicy.js');
  const credentials = {username:'sysadmin.asr.qaonly',password:randomUUID()};
  db.prepare("INSERT INTO employees(id,designation,role,name,username,password_hash,must_change_password,created_at) VALUES (?, 'system_admin','System Administrator','QA',?,?,0,?)")
    .run(randomUUID(),credentials.username,hashStaffPassword(credentials.password),new Date().toISOString());
  const server = createApp().listen(0,'127.0.0.1');
  t.after(() => {
    server.close();
    sqlite.close();
    for (const name of readdirSync(uploads)) unlinkSync(join(uploads,name));
    rmdirSync(uploads);
  });
  await once(server,'listening');
  origin = 'http://127.0.0.1:' + server.address().port + '/api/';
  const run = mode => verifyStorage(mode,credentials,()=>{},server.address().port);
  await assert.rejects(verifyStorage('REGISTER',credentials,()=>{},'external'),/Local test port/);
  await assert.rejects(run('REGISTER'),/sync unconfirmed/);
  synced = true;
  const seed = {id:'ADP-12345',name:'Synthetic Test',status:'phc_triage',mandal:'Chintapalle',village:'Tajangi',
    assignedPhc:{id:'PHC-TAJANGI',name:'Tajangi Primary Health Centre'},oralPhotos:[]};
  savePatientObject(seed);
  await assert.rejects(run('FOLLOWUP'),/clearly marked/);
  assert.equal(readdirSync(uploads).length,0);
  savePatientObject({...seed,status:'synthetic_test'});
  await run('FOLLOWUP');
  await run('FOLLOWUP');
  assert.equal(readdirSync(uploads).length,1);
  await run('REGISTER');
  await run('REGISTER');
  await run('FOLLOWUP');
  corrupt = true;
  await assert.rejects(run('REGISTER'),/readback failed/);
  assert.equal(readdirSync(uploads).length,2);
  assert.equal(db.prepare("SELECT count(*) n FROM patients WHERE status='synthetic_test'").get().n,2);
  assert.equal(db.prepare("SELECT count(*) n FROM sessions WHERE designation='system_admin'").get().n,0);
});
