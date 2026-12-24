// Synthetic records, isolated uploads and an in-memory database only.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';

const folder = mkdtempSync(join(tmpdir(), 'ad-media-'));
Object.assign(process.env, {
  NODE_ENV: 'test', DB_PATH: ':memory:', UPLOADS_DIR: folder,
  SUPABASE_URL: '', SUPABASE_DB_URL: '', SUPABASE_SECRET_KEY: '', SUPABASE_SERVICE_ROLE_KEY: '',
  GEMINI_API_KEY: '', GEMINI_API_KEY_FILE: '',
});
const { db, savePatientObject } = await import('./db.js');
const { issueServerSession } = await import('./authMiddleware.js');
const { default: router } = await import('./routes/mediaAndAiRoutes.js');
const server = express().use(express.json({limit:'10mb'})).use('/api', router).listen(0,'127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
try {
  const base = 'http://127.0.0.1:' + server.address().port;
  const session = (phc, designation) => {
    const employee = db.prepare('SELECT id FROM employees WHERE facility LIKE ? AND designation = ?').get(phc+'%', designation);
    return issueServerSession({ userType:'employee', userId:employee.id, designation, viewMode:designation }).token;
  };
  const mo = session('Tajangi','phc_officer');
  const anm = session('Tajangi','anm');
  const other = session('Korukonda','phc_officer');
  const patient = { id:'synthetic-test', name:'Test', mandal:'Chintapalle', assignedPhc:{name:'Tajangi Primary Health Centre'} };
  const bytes = readFileSync('public/samples/sample_buccal.jpg');
  const upload = token => fetch(base+'/api/media/upload', {
    method:'POST', headers:{ Authorization:'Bearer '+token, 'Content-Type':'application/json' },
    body:JSON.stringify({ patientId:patient.id, dataUrl:'data:image/jpeg;base64,'+bytes.toString('base64') }),
  });
  savePatientObject(patient);
  assert.equal((await upload(anm)).status, 403);
  savePatientObject({...patient, consents:{imagingConsent:true}});
  assert.equal((await upload(other)).status, 404);
  const saved = await upload(anm);
  assert.equal(saved.status, 201);
  const { url } = await saved.json();
  const read = token => fetch(base+url, {headers:token ? {Authorization:'Bearer '+token} : {}});
  assert.equal((await read()).status, 401);
  assert.equal((await read(other)).status, 404);
  const id = url.split('/').at(-1);
  db.prepare('UPDATE media_files SET file_path = ? WHERE id = ?').run(join(folder,'old','missing.jpg'), id);
  for (const token of [mo, anm]) {
    const response = await read(token);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  }
  db.prepare('UPDATE media_files SET patient_id = ? WHERE id = ?').run('', id);
  assert.equal((await read(mo)).status, 404);
  console.log('Media consent, authenticated access, PHC isolation, legacy paths and exact photo retrieval passed.');
} finally {
  server.close();
  for (const file of readdirSync(folder)) unlinkSync(join(folder,file));
  rmdirSync(folder);
}
