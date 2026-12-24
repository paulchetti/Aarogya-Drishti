/** Run only via npm run qa:storage, in a disposable network namespace. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import { Pool } from 'pg';
import { databaseOptions } from './supabaseConnection.js';

const config = databaseOptions();
assert.equal(config.host,'127.0.0.1');
assert.equal(config.database,'ad_api_qa');
assert.equal(process.env.NODE_ENV,'test');
assert(!existsSync('.env'));
const pool = new Pool(config);
assert.equal((await pool.query("SELECT to_regclass('public.app_state_snapshots') AS t")).rows[0].t,null);
const objects=new Map();
const key=randomUUID();
let outage=false;
const store=createServer(async(req,res)=>{
  if(req.headers.apikey!==key) return res.writeHead(403).end();
  if(outage) return res.writeHead(503).end();
  const path=req.url.replace('/storage/v1/','');
  if(path==='bucket/qa') return res.end(JSON.stringify({id:'qa',public:false}));
  if(req.method==='POST' && path.startsWith('object/qa/')){
    const name=path.slice('object/qa/'.length);
    if(objects.has(name))return res.writeHead(409).end();
    const chunks=[];
    for await(const chunk of req)chunks.push(chunk);
    objects.set(name,Buffer.concat(chunks));
    return res.end('{}');
  }
  const photo=objects.get(path.replace('object/authenticated/qa/',''));
  if(!photo)return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':'image/png'}).end(photo);
});
store.listen(0,'127.0.0.1');
await once(store,'listening');
const origin='http://127.0.0.1:4308';
const user='sysadmin.asr.rehearsal', temp=randomUUID();
const env={NODE_ENV:'production',MEDIA_STORAGE_MODE:'bucket',PORT:'4308',API_LOOPBACK_ONLY:'1',DB_PATH:':memory:',AUTH_SECRET:randomUUID(),
  ALLOWED_ORIGINS:origin,BOOTSTRAP_ADMIN_NAME:'Synthetic account',BOOTSTRAP_ADMIN_USERNAME:user,
  BOOTSTRAP_ADMIN_PASSWORD:temp,OTP_DELIVERY_PROVIDER:'off',CLINICAL_AI_ENABLED:'0',
  SUPABASE_DB_URL:process.env.SUPABASE_DB_URL,SUPABASE_DB_CA:process.env.SUPABASE_DB_CA,
  SUPABASE_URL:'http://127.0.0.1:'+store.address().port,SUPABASE_SECRET_KEY:key,SUPABASE_STORAGE_BUCKET:'qa'};
let child;
async function start(){
  child=spawn(process.execPath,['server/index.js'],{env,stdio:'inherit'});
  for(let i=0;i<100;i++){
    if(child.exitCode!==null)throw Error('API exited during boot');
    try{if((await fetch(origin+'/api/health',{signal:AbortSignal.timeout(1000)})).ok)return;}catch{}
    await pause(100);
  }
  throw Error('API did not reach ready state');
}
async function stop(signal){
  if(!child || child.exitCode!==null || child.signalCode)return;
  const done=once(child,'exit');
  child.kill(signal);
  const [code]=await done;
  if(signal==='SIGTERM')assert.equal(code,0);
}
async function api(path,token,body,status=200){
  const r=await fetch(origin+'/api/'+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(20000),
    headers:{'Content-Type':'application/json',...(token&&{Authorization:'Bearer '+token})},
    body:JSON.stringify(body)});
  assert.equal(r.status,status,path+' returned '+r.status);
  return r.json();
}
const activate=async(username,password)=>{
  const newPassword=randomUUID();
  const login=await api('auth/login',null,{username,password});
  assert.ok(login.requirePasswordChange && !login.token);
  const result=await api('auth/complete-first-login',null,{username,currentPassword:password,newPassword});
  assert.ok(result.token);
  return {username,password:newPassword,token:result.token};
};
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const image='data:image/png;base64,'+png;
// Distinct, deterministic PNG test patterns. No real images or patient data.
function pattern(seed){
  const chunk=(name,data)=>{
    const block=Buffer.alloc(data.length+12);
    block.writeUInt32BE(data.length);
    block.write(name,4);
    data.copy(block,8);
    block.writeUInt32BE(crc32(block.subarray(4,-4)),block.length-4);
    return block;
  };
  const header=Buffer.alloc(13);
  header.writeUInt32BE(256,0);
  header.writeUInt32BE(256,4);
  header[8]=8; header[9]=2;
  const pixels=Buffer.alloc(769*256);
  for(let i=0;i<pixels.length;i++) {
    if(i%769===0)continue;
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    pixels[i]=seed>>>24;
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
const state=async()=> (await pool.query("SELECT state FROM public.app_state_snapshots WHERE snapshot_key='primary'")).rows[0].state;
try{
  await start();
  const admin=await activate(user,temp);
  const slots=(await api('admin/employees',admin.token)).employees.filter(row=>row.status==='Pending');
  assert.equal(slots.length,70);
  async function assign(role,place){
    const row=slots.find(s=>s.designation===role&&s.facility.startsWith(place+' '));
    assert.ok(row);
    const password=randomUUID();
    await api('admin/employees',admin.token,{designation:role,username:row.username,facility:row.facility,
      mandal:row.mandal,name:'QA '+role+' '+place,password},201);
    return activate(row.username,password);
  }
  const anm=await assign('anm','Tajangi'), mo=await assign('phc_officer','Tajangi'), other=await assign('phc_officer','Korukonda');
  const form={name:'Synthetic QA',age:32,gender:'Male',mandal:'Chintapalle',village:'Tajangi',phcId:'PHC-TAJANGI',
    email:'qa@example.invalid',submissionId:randomUUID(),consents:{dataProcessingConsent:true,imagingConsent:true},
    oralPhotos:[{site:'Synthetic',url:image}]};
  const {patient}=await api('patients',anm.token,form,201);
  const path='patients/'+patient.id;
  const url=patient.oralPhotos[0].url;
  assert.match(url,/^\/api\/media\/MED-/);
  assert.equal(objects.size,1);
  assert.equal((await state()).media_files.length,1);
  const read=async(token,expected)=>{
    const r=await fetch(origin+url,{headers:token?{Authorization:'Bearer '+token}:{}});
    assert.equal(r.status,expected);
    if(expected===200)assert.deepEqual(Buffer.from(await r.arrayBuffer()),Buffer.from(png,'base64'));
  };
  await read(mo.token,200);
  await read(other.token,404);
  await read(null,401);
  assert.equal((await api('patients',anm.token,form)).patient.id,patient.id);
  assert.equal(objects.size,1);
  console.log('PASS ANM to PHC, duplicate replay, authorized bytes and rejected cross-PHC/anonymous reads');
  // Refuse a primary update using an isolated QA-only trigger. A retry must
  // commit the original submission exactly once, even across object uploads.
  await pool.query(`CREATE FUNCTION reject_qa_save() RETURNS trigger LANGUAGE plpgsql AS
    $$ BEGIN RAISE EXCEPTION 'Simulated database outage'; END $$;
    CREATE TRIGGER stop_qa_save BEFORE UPDATE ON public.app_state_snapshots
    FOR EACH ROW EXECUTE FUNCTION reject_qa_save()`);
  const cases=Array.from({length:10},(_,i)=>{
    const bytes=pattern(i+1);
    const payload={...form,submissionId:randomUUID(),name:'QA '+i,email:'qa'+i+'@example.invalid',
      oralPhotos:[{site:'Synthetic',url:'data:image/png;base64,'+bytes.toString('base64')}]};
    return {payload,bytes};
  });
  try {
    const failed=await api('patients',anm.token,cases[0].payload,503);
    assert.equal(failed.code,'SAVE_UNCONFIRMED');
    assert.equal((await state()).patients.length,1);
  } finally {
    await pool.query('DROP TRIGGER stop_qa_save ON public.app_state_snapshots');
  }
  const started=performance.now();
  const batch=await Promise.all(cases.map(async ({payload,bytes},i)=>{
    const {patient:row}=await api('patients',anm.token,payload,i===0?200:201);
    return {id:row.id,bytes,url:row.oralPhotos[0].url};
  }));
  const elapsed=Math.round(performance.now()-started);
  const saved=await state();
  assert.equal(saved.patients.length,11);
  assert.equal(saved.media_files.length,11);
  assert.equal(new Set(batch.map(row=>row.id)).size,10);
  assert.equal(objects.size,11);
  const backup=new Map(Array.from(objects,([k,v])=>[k,Buffer.from(v)]));
  console.log('PASS database refusal reported 503, replay and 9 new parallel saves in ms',elapsed);
  outage=true;
  await api(path+'/screening',anm.token,{submissionId:randomUUID(),site:'Synthetic outage',image,imagingConsent:true});
  outage=false;
  assert.equal((await state()).media_files.length,11);
  await stop('SIGKILL');
  delete env.BOOTSTRAP_ADMIN_NAME;
  delete env.BOOTSTRAP_ADMIN_USERNAME;
  delete env.BOOTSTRAP_ADMIN_PASSWORD;
  await start();
  const {token}=await api('auth/login',null,{username:mo.username,password:mo.password});
  const restored=(await api(path,token)).patient;
  assert.equal(restored.oralPhotos.length,2);
  assert.equal(restored.oralPhotos[0].url,image);
  assert.equal(restored.oralPhotos[1].url,url);
  await read(token,200);
  assert.equal((await state()).patients.length,11);
  objects.clear();
  await read(token,404);
  for(const [k,v] of backup)objects.set(k,v);
  await read(token,200);
  for(const row of batch) {
    const detail=await api('patients/'+row.id,token);
    assert.equal(detail.patient.oralPhotos[0].url,row.url);
    const response=await fetch(origin+row.url,{headers:{Authorization:'Bearer '+token}});
    assert.equal(response.status,200);
    assert.ok(Buffer.from(await response.arrayBuffer()).equals(row.bytes));
  }
  assert.equal((await api('patients',token)).patients.length,11);
  assert.equal((await api('patients',anm.token,form)).patient.id,patient.id);
  assert.equal(objects.size,11);
  console.log('PASS separate synthetic object restore, 11 of 11 original byte comparisons and post-restart replay');
  console.log('PASS forced API replacement with empty SQLite, new sign-in, verified private image and database fallback');
  await stop('SIGTERM');
  // Enable the production default on a database with legacy references.
  delete env.MEDIA_STORAGE_MODE;
  await start();
  const baseline = async () => (await pool.query("SELECT state FROM public.app_state_snapshots WHERE snapshot_key='archive:ASR/baseline-v1'")).rows[0].state;
  const point = await baseline();
  assert.equal(point.patients.length,11);
  assert.equal(point.media_files.length,11);
  assert.deepEqual(point.sessions,[]);
  assert.deepEqual(point.otp_challenges,[]);
  const status = async () => (await api('admin/system-state',admin.token)).asr;
  const firstStatus = await status();
  assert.ok(Date.parse(firstStatus.baseline.createdAt));
  assert.deepEqual(firstStatus, {
    baseline:{createdAt:firstStatus.baseline.createdAt,patients:11,media:11},
    databasePhotos:0,pairedPhotos:0,legacyReferences:11
  });
  await api('admin/system-state',token,undefined,403);
  await api('admin/system-state',null,undefined,401);
  await read(token,200);
  outage=true;
  const dbForm={...form,submissionId:randomUUID(),name:'Synthetic DB only',email:'db-photo@example.invalid'};
  const photoCount=async()=>Number((await pool.query("SELECT count(*) n FROM public.app_state_snapshots WHERE snapshot_key LIKE 'media:%' OR snapshot_key LIKE 'archive:ASR/media/%'")).rows[0].n);
  for (const truncated of ['data:image/jpeg;base64,/9j/2Q==','data:image/png;base64,iVBORw0KGgo=']) {
    await api('patients',anm.token,{...dbForm,oralPhotos:[{url:image},{url:truncated}]},400);
  }
  await api('auth/logout',other.token,{});
  other.token=(await api('auth/login',null,{username:other.username,password:other.password})).token;
  assert.equal((await state()).media_files.length,11);
  assert.equal(await photoCount(),0);
  // Reject the second copy. Neither primary nor photo rows can be committed.
  await pool.query(`CREATE TRIGGER stop_photo_copy BEFORE INSERT ON public.app_state_snapshots
    FOR EACH ROW WHEN (NEW.snapshot_key LIKE 'archive:ASR/media/%') EXECUTE FUNCTION reject_qa_save()`);
  try {
    const denied=await api('patients',anm.token,dbForm,503);
    assert.equal(denied.code,'SAVE_UNCONFIRMED');
    assert.equal((await state()).patients.length,11);
    assert.equal(await photoCount(),0);
  } finally { await pool.query('DROP TRIGGER stop_photo_copy ON public.app_state_snapshots'); }
  const dbPatient=(await api('patients',anm.token,dbForm)).patient;
  const dbUrl=dbPatient.oralPhotos[0].url;
  const mediaId=dbUrl.split('/').at(-1);
  assert.match(dbUrl,/^\/api\/media\/MED-/);
  assert.equal(await photoCount(),2);
  assert.deepEqual(await status(), {...firstStatus,databasePhotos:1,pairedPhotos:1});
  assert.equal((await state()).patients.length,12);
  assert.equal(objects.size,11);
  assert.ok((await state()).media_files.find(m=>m.id===mediaId).file_path.startsWith('database://'));
  const dbRead=async(auth,status)=>{
    const r=await fetch(origin+dbUrl,{headers:auth?{Authorization:'Bearer '+auth}:{}});
    assert.equal(r.status,status);
    if(status===200)assert.deepEqual(Buffer.from(await r.arrayBuffer()),Buffer.from(png,'base64'));
  };
  await dbRead(token,200);
  await dbRead(null,401);
  await dbRead(other.token,404);
  const manual=(await api('admin/backups',admin.token,{})).backup;
  assert.ok(manual.fileName.startsWith('archive:ASR/points/'));
  assert.equal(manual.counts.patients,12);
  await stop('SIGKILL');
  await start();
  const fresh=(await api('auth/login',null,{username:mo.username,password:mo.password})).token;
  assert.deepEqual(await baseline(),point);
  assert.equal((await api('patients/'+dbPatient.id,fresh)).patient.oralPhotos[0].url,dbUrl);
  await dbRead(fresh,200);
  const damage=key=>pool.query("UPDATE public.app_state_snapshots SET state=jsonb_set(state,'{base64}','\"AA==\"') WHERE snapshot_key=$1",[key]);
  await damage('media:'+mediaId);
  await dbRead(fresh,200);
  await damage('archive:ASR/media/'+mediaId);
  await dbRead(fresh,503);
  await pool.query("DELETE FROM public.app_state_snapshots WHERE snapshot_key=$1",['media:'+mediaId]);
  assert.deepEqual(await status(), {...firstStatus,databasePhotos:1,pairedPhotos:0});
  await pool.query("UPDATE public.app_state_snapshots SET state=state-'patients' WHERE snapshot_key='archive:ASR/baseline-v1'");
  assert.equal(await status(),null);
  console.log('PASS admin-only ASR status, preserved baseline, partial pair and malformed archive reported accurately');
  console.log('PASS database-only photos, atomic failure and retry, ASR points, access checks, fresh restart, single-copy recovery and double corruption refusal');
  await stop('SIGTERM');
}finally{
  await stop('SIGKILL');
  store.closeAllConnections();
  store.close();
  await pool.end();
}
