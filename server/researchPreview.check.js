// Integration check with isolated, in-memory sessions and the local CPU worker.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
Object.assign(process.env, {
  DB_PATH:':memory:', RESEARCH_REVIEW:'1', NODE_ENV:'test',
  EXPERIMENTAL_MODEL_ENABLED:'true', EXPERIMENTAL_MODEL_URL:'http://127.0.0.1:8791/evaluate',
});
const { createApp } = await import('./index.js');
const { issueServerSession } = await import('./authMiddleware.js');
const { db } = await import('./db.js');
const server = createApp().listen(0,'127.0.0.1');
await new Promise(resolve => server.once('listening',resolve));
try {
  function employee(role) {
    const row = db.prepare("SELECT id FROM employees WHERE designation=? AND status='Active' AND must_change_password=0 LIMIT 1").get(role);
    assert.ok(row, role);
    return issueServerSession({userType:'employee',userId:row.id,designation:role,viewMode:role}).token;
  }
  const anm = employee('anm');
  const doctor = employee('phc_officer');
  async function call(token,path,body,status=200) {
    const res = await fetch('http://127.0.0.1:'+server.address().port+'/api/research/'+path,{
      method:body?'POST':'GET',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify(body),
    });
    assert.equal(res.status,status,path);
    if(res.ok) return res.json();
  }
  const imageDataUrl = 'data:image/jpeg;base64,'+readFileSync('public/samples/sample_buccal.jpg').toString('base64');
  const output = await call(anm,'oral-model/analyze',{imageDataUrl});
  assert.equal(output.clinicalUseAllowed,false);
  assert.equal(output.predictions.length,4);
  console.log(output.modelVersion, 'returned four research logits');
  const intake = {site:'lip',lesion:'normal_mucosa',habits:[],ulcerDays:14,openingMm:40,neckLump:false,swallowingDifficulty:false};
  const body = {synthetic:true,intake,tier:'LOW'};
  await call(anm,'reviews',{intake},400);
  const saved = await call(anm,'reviews',body,201);
  assert.equal(saved.result.tier,'HIGH');
  const path = 'reviews/'+saved.id;
  await call(anm,path,{decision:'approved'},403);
  await call(doctor,path,{decision:'approved'});
  await call(doctor,path,{decision:'rejected'},409);
  assert.equal((await call(anm,'reviews')).reviews[0].decision,'approved');
  const own = await call(doctor,'reviews',body,201);
  await call(doctor,'reviews/'+own.id,{decision:'approved'},409);
  console.log('Review checks passed');
} finally {
  server.close();
}
