/** Manual hosted rehearsal only. Never imported by the production server. */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { databaseOptions } from './supabaseConnection.js';
import { Pool } from 'pg';

const env=process.env;
const ref='vhjxsplrspdarolucrse';
const check=(ok,reason)=>{if(!ok) throw Error(reason)};
export function checkTarget(e){
  const db=databaseOptions(e);
  check(e.NODE_ENV==='production' && e.RENDER_SERVICE_NAME==='aarogya-drishti-staging' &&
    e.RENDER_EXTERNAL_HOSTNAME?.startsWith('aarogya-drishti-staging') &&
    /^aarogya-drishti-staging(-[a-z0-9]+)?[.]onrender[.]com$/.test(e.RENDER_EXTERNAL_HOSTNAME) &&
    e.ALLOWED_ORIGINS==='https://'+e.RENDER_EXTERNAL_HOSTNAME,'Unexpected Render target');
  check(db.user==='ad_staging.'+ref && db.host==='aws-1-eu-west-1.pooler.supabase.com' &&
    db.port===5432 && db.database==='postgres' && e.SUPABASE_URL==='https://'+ref+'.supabase.co' &&
    e.SUPABASE_STORAGE_BUCKET==='oral-screening-qa' && e.SUPABASE_SECRET_KEY?.startsWith('sb_secret_'),
    'Unexpected staging data target');
  check(!e.SYNTHETIC_TRIAL && !e.GEMINI_API_KEY && !e.VITE_API_URL &&
    e.CLINICAL_AI_ENABLED==='0' && e.OTP_DELIVERY_PROVIDER==='off' &&
    e.BOOTSTRAP_ADMIN_USERNAME==='sysadmin.asr.staging' && e.BOOTSTRAP_ADMIN_PASSWORD?.length>=24 &&
    e.AUTH_SECRET?.length>=32 && e.STAGING_QA_SECRET?.length>=32,'Incomplete staging configuration');
}
async function run(){
  // Only a synthetic staging service may run this entry point. Never expose
  // its sign-in or patient routes to the public internet.
  check(env.STAGING_QA_SECRET?.length>=32 && env.SUPABASE_DB_PASSWORD &&
    !env.SUPABASE_DB_URL && !env.SUPABASE_DB_TEMPLATE && !env.SUPABASE_URL &&
    !env.SUPABASE_SERVICE_ROLE_KEY && !env.AUTH_SECRET && !env.BOOTSTRAP_ADMIN_PASSWORD,
    'Unexpected environment settings');
  const password=label=>createHmac('sha256',env.STAGING_QA_SECRET).update(label).digest('hex');
  Object.assign(env,{
    NODE_ENV:'production',AUTH_SECRET:password('signing'),BOOTSTRAP_ADMIN_NAME:'Synthetic staging administrator',
    BOOTSTRAP_ADMIN_USERNAME:'sysadmin.asr.staging',BOOTSTRAP_ADMIN_PASSWORD:password('bootstrap'),
    SUPABASE_DB_TEMPLATE:'postgresql://ad_staging.'+ref+':[YOUR-PASSWORD]@aws-1-eu-west-1.pooler.supabase.com:5432/postgres',
    SUPABASE_URL:'https://'+ref+'.supabase.co',SUPABASE_STORAGE_BUCKET:'oral-screening-qa',
    ALLOWED_ORIGINS:'https://'+env.RENDER_EXTERNAL_HOSTNAME,CLINICAL_AI_ENABLED:'0',OTP_DELIVERY_PROVIDER:'off'
  });
  checkTarget(env);
  const origin='http://127.0.0.1:4319';
  const api=async(route,token,body)=>{
    const r=await fetch(origin+'/api/'+route,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(35000),
      headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
    check(r.ok,'HTTP '+r.status+' for '+route.split('/')[0]);
    return r.json();
  };
  async function phase(first){
    const proc=spawn(process.execPath,['server/index.js'],{stdio:'inherit',env:{...env,PORT:'4319',API_LOOPBACK_ONLY:'1',DB_PATH:':memory:'}});
    try{
      let ready=false;
      for(let i=0;i<120;i++){
        check(proc.exitCode===null,'Staging API startup failed');
        try{if((await api('health')).ok){ready=true;break}}catch{}
        await pause(250);
      }
      check(ready,'Staging API not ready');
      const login=async(username,initial)=>{
        const final=password(username);
        let session=await api('auth/login',null,{username,password:initial||final});
        if(session.requirePasswordChange)session=await api('auth/complete-first-login',null,{username,currentPassword:initial,newPassword:final});
        check(session.token,'Session missing');
        return session.token;
      };
      // A restored administrator has already replaced the bootstrap password.
      const admin=await login(env.BOOTSTRAP_ADMIN_USERNAME).catch(error=>{
        if(!first || error.message!=='HTTP 401 for auth') throw error;
        return login(env.BOOTSTRAP_ADMIN_USERNAME,env.BOOTSTRAP_ADMIN_PASSWORD);
      });
      const rows=(await api('admin/employees',admin)).employees;
      async function staff(designation,place){
        const row=rows.find(r=>r.designation===designation && r.facility.startsWith(place+' '));
        check(row,'Staff assignment missing');
        const initial=password('initial-'+row.username);
        if(row.status==='Pending'){
          check(first,'Lost staff assignment');
          await api('admin/employees',admin,{designation,username:row.username,facility:row.facility,mandal:row.mandal,
            name:'Synthetic QA '+designation+' '+place,password:initial});
        }
        return login(row.username,row.status==='Pending'||row.mustChangePassword?initial:null);
      }
      const worker=await staff('anm','Tajangi'), doctor=await staff('phc_officer','Tajangi'), other=await staff('phc_officer','Korukonda');
      const data='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      const form={name:'Synthetic QA only',age:32,gender:'Male',mandal:'Chintapalle',village:'Tajangi',phcId:'PHC-TAJANGI',
        email:'qa@example.invalid',submissionId:'e214fa71-451e-43e2-b41f-f34247db60f3',
        consents:{dataProcessingConsent:true,imagingConsent:true},oralPhotos:[{site:'Test pattern',url:'data:image/png;base64,'+data}]};
      const before=(await api('patients',worker)).patients;
      check(before.length<=1 && before.every(p=>p.name===form.name),'Unexpected staging records');
      if(!first)check(before.length===1,'Registration missing after restart');
      const {patient}=await api('patients',worker,form);
      const submissionId='a9ac8f1d-c607-497b-a261-97ef0f6f1849';
      const existing = (row) => row?.oralPhotos?.filter(photo=>photo.submissionId===submissionId) || [];
      if (!first) check(existing(before[0]).length===1,'Media not restored');
      await api('patients/'+patient.id+'/screening',worker,{submissionId,image:'data:image/png;base64,'+data,
        site:'Synthetic PostgreSQL storage check',imagingConsent:true});
      const matches=(await api('patients',doctor)).patients;
      check(matches.length===1 && matches[0].id===patient.id,'Directory mismatch');
      check(existing(matches[0]).length===1,'Media duplicate or missing');
      const media=existing(matches[0])[0].url;
      check(/^\/api\/media\/MED-/.test(media),'Private storage verification failed');
      const pool=new Pool(databaseOptions(env));
      try {
        const id=media.split('/').at(-1);
        const {rows}=await pool.query(`SELECT count(*)::int AS copies,
          (SELECT count(*) FROM public.app_state_snapshots WHERE snapshot_key='archive:ASR/baseline-v1'
            AND state->'sessions'='[]'::jsonb AND state->'otp_challenges'='[]'::jsonb)::int AS baseline
          FROM public.app_state_snapshots WHERE snapshot_key IN ($1,$2)
          AND state->>'base64'=$3 AND state->>'patientId'=$4`,['media:'+id,'archive:ASR/media/'+id,data,patient.id]);
        check(rows[0].copies===2 && rows[0].baseline===1,'Media ASR check failed');
        console.log('STAGING PASS two PostgreSQL copies and ASR baseline verified');
        const {asr} = await api('admin/system-state',admin);
        check(asr?.baseline?.createdAt && asr.databasePhotos>=1 && asr.pairedPhotos===asr.databasePhotos &&
          asr.databasePhotos+asr.legacyReferences===matches[0].oralPhotos.length,'Media administrator status mismatch');
        const denied=await fetch(origin+'/api/admin/system-state',{headers:{Authorization:'Bearer '+doctor},
          redirect:'error',signal:AbortSignal.timeout(15000)});
        await denied.body?.cancel();
        check(denied.status===403,'Incorrect recovery status access');
        console.log('STAGING PASS recovery counts and administrator-only access');
      } finally { await pool.end(); }
      const read=token=>fetch(origin+media,{headers:token?{Authorization:'Bearer '+token}:{},redirect:'error',signal:AbortSignal.timeout(25000)});
      const file=await read(doctor);
      check(file.ok && Buffer.from(await file.arrayBuffer()).toString('base64')===data,'Photo byte mismatch');
      check((await read(other)).status===404 && (await read()).status===401,'Incorrect photo access');
      for(const token of [worker,doctor,other,admin])await api('auth/logout',token,{});
      console.log('STAGING PASS '+(first?'registration and object readback':'fresh restoration and duplicate replay'));
      return media;
    } finally {
      if(proc.exitCode===null && !proc.signalCode){
        const done=once(proc,'exit');
        proc.kill('SIGTERM');
        check((await done)[0]===0,'Shutdown save unconfirmed');
      }
    }
  }
  const original=await phase(true);
  check(await phase(false)===original,'Media link changed during restart');
  console.log('STAGING PASS synthetic only, same photo after restart, unrelated facility and anonymous access denied');
  createServer((req,res)=>{
    if(req.url!=='/api/health') return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify({ok:true,environment:'synthetic-staging',revision:env.RENDER_GIT_COMMIT?.slice(0,8),checkedAt}));
  }).listen(Number(env.PORT||10000),'0.0.0.0');
  const checkedAt=new Date().toISOString();
}
if(process.argv[1]?.endsWith('hostedStaging.mjs'))run().catch(e=>{
  console.error('Staging stopped',/^(Staging |Unexpected |HTTP |Lost |Session |Staff |Private |Registration |Directory |Photo |Incorrect |Incomplete |Media |Shutdown )/.test(e.message)?e.message:e.name);
  process.exitCode=1;
});
