import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import test from 'node:test';

test('concurrent submissions preserve patient identity and persist each photo once', async t => {
  Object.assign(process.env, {
    NODE_ENV:'test', DB_PATH:':memory:', UPLOADS_DIR:tmpdir(),
    SUPABASE_DB_URL:'', SUPABASE_DB_TEMPLATE:'', SUPABASE_DB_PASSWORD:'',
    SUPABASE_URL:'https://mock.invalid', SUPABASE_SECRET_KEY:'sb_secret_synthetic',
    SUPABASE_STORAGE_BUCKET:'synthetic',
  });
  const http = globalThis.fetch;
  const uploads = [];
  const objects = new Map();
  // Force an actual wait inside each upload without contacting external storage.
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(url).hostname,'mock.invalid');
    if (options.method === 'POST') {
      uploads.push(new URL(url).pathname);
      objects.set(url,options.body);
      await wait(100);
    }
    if (url.includes('/object/authenticated/')) {
      return new Response(objects.get(url.replace('/object/authenticated/','/object/')),
        {headers:{'Content-Type':'image/jpeg'}});
    }
    return Response.json({public:false});
  };
  t.after(() => {globalThis.fetch = http;});
  const {createApp} = await import('./index.js');
  const {issueServerSession} = await import('./authMiddleware.js');
  const {db,getPatientObjectById} = await import('./db.js');
  const server = createApp().listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>server.close());
  const userId = db.prepare("SELECT id FROM employees WHERE designation='specialist' AND status='Active' AND must_change_password=0 LIMIT 1").get().id;
  const {token} = issueServerSession({userType:'employee',userId,designation:'specialist',viewMode:'specialist'});
  async function post(path, body) {
    const response = await http('http://127.0.0.1:'+server.address().port+'/api/patients'+path,{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify(body),redirect:'error',
    });
    return {status:response.status,patient:(await response.json()).patient};
  }
  const burst = (path,body) => Promise.all(Array.from({length:12},()=>post(path,body)));
  const image = 'data:image/jpeg;base64,/9j/2Q==';
  const registration = {name:'Synthetic one',age:34,gender:'Other',contact:'0000000000',
    phcId:'PHC-TAJANGI',mandal:'Chintapalle',village:'Tajangi',
    consents:{dataProcessingConsent:true,imagingConsent:true},
    submissionId:randomUUID(),oralPhotos:[{url:image}]};
  const results = await burst('',registration);
  assert.equal(results.filter(r=>r.status===201).length,1);
  assert.equal(results.filter(r=>r.status===200).length,11);
  const id = results[0].patient.id;
  assert.ok(results.every(r=>r.patient.id===id));
  assert.equal(uploads.length,1);
  assert.equal((await post('',{...registration,name:'Different patient'})).status,409);
  const second = await post('',{...registration,name:'Synthetic two',submissionId:randomUUID(),oralPhotos:[]});
  assert.equal(second.status,201);
  const other = second.patient.id;
  const follow = {image,imagingConsent:true,submissionId:randomUUID()};
  const manual = await burst('/'+id+'/screening',follow);
  assert.ok(manual.every(r=>r.status===200 && r.patient.id===id && r.patient.oralPhotos.length===2));
  assert.equal((await post('/'+other+'/screening',follow)).status,409);
  assert.equal((await post('/'+id+'/screening',{...follow,site:'Changed'})).status,409);
  const report = {id:randomUUID(),createdAt:new Date().toISOString(),status:'pending_clinician_review',
    quality:{brightness:117,glare:1,detail:116},cards:['QA14'],dictionaryVersion:'1.0.0',model:'synthetic'};
  const offline = {image,imagingConsent:true,offlineReport:report};
  const saved = await burst('/'+id+'/offline-screening',offline);
  assert.ok(saved.every(r=>r.status===200 && r.patient.oralPhotos.length===3));
  assert.equal((await post('/'+other+'/offline-screening',offline)).status,409);
  const shared = {...follow,submissionId:randomUUID()};
  const race = await Promise.all([id,other].map(pid=>post('/'+pid+'/screening',shared)));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  const winner = race.find(r=>r.status===200).patient.id;
  for (const pid of [id,other]) {
    const photos = getPatientObjectById(pid).oralPhotos;
    assert.equal(photos.length,(pid===id ? 3 : 0) + Number(winner===pid));
    for (const photo of photos) {
      const mediaId = photo.url.split('/').at(-1);
      assert.equal(db.prepare('SELECT patient_id FROM media_files WHERE id=?').get(mediaId).patient_id,pid);
    }
  }
  assert.equal(uploads.length,4);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM media_files').get().n,4);
});
