// Isolated HTTP check for offline reports. No production database or storage.
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, unlinkSync, rmdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
const folder = mkdtempSync(join(tmpdir(),'ad-screening-'));
Object.assign(process.env,{DB_PATH:':memory:',UPLOADS_DIR:folder,NODE_ENV:'test',
  SUPABASE_URL:'',SUPABASE_DB_URL:'',SUPABASE_SECRET_KEY:'',SUPABASE_SERVICE_ROLE_KEY:''});
const {createApp} = await import('./index.js');
const {issueServerSession} = await import('./authMiddleware.js');
const {db} = await import('./db.js');
const app = createApp().listen(0,'127.0.0.1');
await new Promise(resolve=>app.once('listening',resolve));
try {
  const role='specialist';
  const userId=db.prepare("SELECT id FROM employees WHERE designation=? AND status='Active' AND must_change_password=0 LIMIT 1").get(role).id;
  const {token}=issueServerSession({userType:'employee',userId,designation:role,viewMode:role});
  const post=async(path,body,status)=>{
    const response=await fetch('http://127.0.0.1:'+app.address().port+'/api/patients'+path,{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify(body),
    });
    assert.equal(response.status,status);
    if(response.ok) return (await response.json()).patient;
  };
  const plain = {name:'Synthetic registration',submissionId:randomUUID()};
  const registered = await post('',plain,201);
  assert.equal((await post('',plain,200)).id,registered.id);
  const image='data:image/jpeg;base64,'+readFileSync('public/samples/sample_buccal.jpg').toString('base64');
  const report={id:randomUUID(),createdAt:new Date().toISOString(),status:'pending_clinician_review',
    quality:{brightness:117,glare:1,detail:116},cards:['QA14'],dictionaryVersion:'1.0.0',model:'test'};
  const form={name:'Synthetic test',oralPhotos:[{url:image,offlineReport:report}]};
  await post('',form,400);
  form.consents={imagingConsent:true};
  const first=await post('',form,201);
  assert.equal(first.aiAssessment,null);
  assert.equal(first.oralPhotos[0].offlineReport.id,report.id);
  assert.match(first.oralPhotos[0].url,/^\/api\/media\//);
  assert.equal((await post('',form,200)).id,first.id);
  const follow={image,offlineReport:{...report,id:randomUUID()},imagingConsent:true};
  for(let i=0;i<2;i++){
    const updated=await post('/'+first.id+'/offline-screening',follow,200);
    assert.equal(updated.oralPhotos.length,2);
    assert.equal(updated.aiAssessment,null);
  }
  console.log('Offline registration, consent, photo persistence, follow-up and retry checks passed.');
} finally {
  app.close();
  for (const file of readdirSync(folder)) unlinkSync(join(folder,file));
  rmdirSync(folder);
}
