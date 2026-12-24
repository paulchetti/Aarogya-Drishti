// Isolated production policy tests. No outbound network, local .env or existing data.
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {tmpdir} from 'node:os';

test('production identity, bootstrap and email delivery', async t => {
  t.mock.method(process, 'loadEnvFile', () => {});
  for (const key of Object.keys(process.env)) {
    if (/^(SUPABASE_|OTP_|BOOTSTRAP_|SYNTHETIC_TRIAL)/.test(key)) delete process.env[key];
  }
  // This in-memory identity fixture has no PostgreSQL. Exercise legacy inline reads/writes here.
  Object.assign(process.env, {NODE_ENV:'production', MEDIA_STORAGE_MODE:'bucket', AUTH_SECRET:randomUUID(), CLINICAL_AI_ENABLED:'0',
    DB_PATH:':memory:', UPLOADS_DIR:tmpdir(), ENABLE_DEMO_MODE:'true'});
  const {createApp} = await import('./index.js');
  const {db,sqlite,savePatientObject} = await import('./db.js');
  const {bootstrapAdministrator,hashStaffPassword} = await import('./identityPolicy.js');
  const {issueServerSession} = await import('./authMiddleware.js');
  const server = createApp().listen(0,'127.0.0.1');
  t.after(() => { server.close(); sqlite.close(); });
  await once(server,'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const http = globalThis.fetch;
  let code;
  t.mock.method(globalThis,'fetch',async (url, options) => {
    assert.equal(url,'https://relay.example.invalid/otp');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.Authorization,'Bearer '+process.env.OTP_DELIVERY_TOKEN);
    code = JSON.parse(options.body).code;
    return new Response(null,{status:202});
  });
  const api = async (path, status, body, token) => {
    const res = await http(base+path,{method:body?'POST':'GET', redirect:'error',
      headers:{'Content-Type':'application/json',...(token && {Authorization:'Bearer '+token})},
      body:JSON.stringify(body)});
    assert.equal(res.status,status,path);
    const result = await res.json();
    if (result.issuedTempPassword) assert.match(res.headers.get('cache-control'), /no-store/);
    assert.equal(result.demoOtp,undefined);
    return result;
  };
  const username='sysadmin.asr.localtest';
  const password=randomUUID();
  const env={BOOTSTRAP_ADMIN_NAME:'Local test',BOOTSTRAP_ADMIN_USERNAME:username,BOOTSTRAP_ADMIN_PASSWORD:password};
  assert.equal(bootstrapAdministrator(db,{}), false);
  assert.throws(()=>bootstrapAdministrator(db,{...env,BOOTSTRAP_ADMIN_PASSWORD:'short'}));
  db.prepare("INSERT INTO employees(id,designation,role,name,username,password_hash,created_at) VALUES('EMP-SYS-001','system_admin','Test','Test','old-test',?,?)")
    .run(hashStaffPassword(password),new Date().toISOString());
  assert.equal(bootstrapAdministrator(db,env),true);
  assert.equal(bootstrapAdministrator(db,{...env,BOOTSTRAP_ADMIN_PASSWORD:randomUUID()}),false);
  await api('/auth/demo-session',403,{});
  await api('/auth/login',401,{username:'old-test',password});
  const old = issueServerSession({userType:'employee',userId:'EMP-SYS-001',designation:'system_admin',viewMode:'system_admin_dashboard'});
  await api('/auth/session',401,undefined,old.token);
  const first=await api('/auth/login',200,{username,password});
  assert.equal(first.requirePasswordChange,true);
  assert.equal(first.token,undefined);
  const newPassword=randomUUID();
  const admin=await api('/auth/complete-first-login',200,{username,currentPassword:password,newPassword});
  await api('/auth/session',200,undefined,admin.token);
  const {provisionPhcRoster}=await import('./identityPolicy.js');
  assert.equal(provisionPhcRoster(db),70);
  assert.equal(provisionPhcRoster(db),0);
  const pending=(await api('/admin/employees',200,undefined,admin.token)).employees.filter(e=>e.status==='Pending');
  assert.equal(pending.length,70);
  const issued = new Set();
  const checkIssued = async (response, supplied) => {
    const {employee,issuedTempPassword} = response;
    assert.equal(employee.mustChangePassword,true);
    assert.ok(typeof issuedTempPassword === 'string' && issuedTempPassword.length >= 16);
    assert.ok(issuedTempPassword !== supplied && !issued.has(issuedTempPassword));
    issued.add(issuedTempPassword);
    const challenge = await api('/auth/login',200,{username:employee.username,password:issuedTempPassword});
    assert.equal(challenge.requirePasswordChange,true);
    assert.equal(challenge.token,undefined);
  };
  await api('/admin/employees/EMP-SYS-001/reset-password',404,{},admin.token);
  for(const designation of ['anm','phc_officer']){
    const slot=pending.find(e=>e.designation===designation && e.facility.includes('Tajangi'));
    assert.ok(slot);
    for (const action of ['toggle-status','reset-password']) {
      await api('/admin/employees/'+slot.id+'/'+action,409,{},admin.token);
    }
    const assignment={designation,username:slot.username,name:'Test Staff',mandal:slot.mandal,facility:slot.facility,password:randomUUID(),mustChangePassword:false};
    await api('/admin/employees',409,{...assignment,facility:'Other'},admin.token);
    const created=await api('/admin/employees',201,assignment,admin.token);
    assert.equal(created.employee.id,slot.id);
    assert.equal(created.employee.status,'Active');
    await checkIssued(created,assignment.password);
    await api('/admin/employees',409,assignment,admin.token);
    assert.equal(provisionPhcRoster(db),0);
  }
  const staff = {name:'Local test employee',username:'sysadmin.asr.isolated',designation:'system_admin',mustChangePassword:false};
  const created = await api('/admin/employees',201,staff,admin.token);
  await checkIssued(created);
  const personal = randomUUID();
  const staffLogin = await api('/auth/complete-first-login',200,{
    username:staff.username,currentPassword:created.issuedTempPassword,newPassword:personal,
  });
  await api('/auth/session',200,undefined,staffLogin.token);
  const resetPath = '/admin/employees/'+created.employee.id+'/reset-password';
  for (let i=0; i<2; i++) {
    const reset = await api(resetPath,200,{customPassword:personal},admin.token);
    await checkIssued(reset,personal);
    assert.ok(reset.temporaryPassword === reset.issuedTempPassword);
  }
  await api('/auth/session',401,undefined,staffLogin.token);
  await api('/auth/session',200,undefined,admin.token);
  await api('/auth/login',401,{username:staff.username,password:personal});
  const directory = await api('/admin/employees',200,undefined,admin.token);
  for (const secret of issued) assert.ok(!JSON.stringify(directory).includes(secret));
  await api('/auth/complete-first-login',401,{username,currentPassword:newPassword,newPassword:password});
  await api('/auth/login',401,{username,password});
  await api('/auth/login',200,{username,password:newPassword});
  await api('/citizen/request-otp',503,{});
  await api('/auth/forgot-password/request',503,{});
  process.env.OTP_DELIVERY_URL='https://relay.example.invalid/otp';
  process.env.OTP_DELIVERY_TOKEN=randomUUID();
  const email='synthetic@example.invalid', phone='0000000001';
  await api('/citizen/request-otp',200,{email,name:'Synthetic',phone});
  assert.ok(code && code.length===6);
  const citizen=await api('/citizen/verify-otp',200,{email,otp:code});
  await api('/citizen/verify-otp',400,{email,otp:code});
  savePatientObject({id:'shared',name:'Other',contact:phone,email});
  savePatientObject({id:'personal',name:'Personal',contact:phone,email,citizenAccountId:citizen.citizen.id});
  const list=await api('/patients',200,undefined,citizen.token);
  assert.deepEqual(list.patients.map(p=>p.id),['personal']);
  await api('/patients/shared',403,undefined,citizen.token);
  const disabled = async (path,body) => {
    const result = await api(path,403,body,citizen.token);
    assert.equal(result.code,'AI_REVIEW_REQUIRED');
  };
  await disabled('/patients',{aiAssessment:{classification:'NORMAL'}});
  await disabled('/patients',{oralPhotos:[{offlineReport:{}}]});
  await disabled('/patients/personal/screening',{aiResult:{classification:'NORMAL'}});
  await disabled('/patients/personal/offline-screening',{offlineReport:{}});
  // A manual photo-only follow-up remains available when automated analysis is disabled.
  const photo = { image:'data:image/jpeg;base64,/9j/2Q==', imagingConsent:true, submissionId:randomUUID() };
  delete process.env.UPLOADS_DIR;
  for (let i=0; i<2; i++) {
    const {patient} = await api('/patients/personal/screening',200,photo,citizen.token);
    assert.equal(patient.oralPhotos.length,1);
    assert.ok(!patient.aiAssessment);
  }
  await api('/citizen/request-otp',200,{email,isOtpMode:true});
  const wrong=code==='123456'?'654321':'123456';
  for(let i=0;i<5;i++) await api('/citizen/verify-otp',400,{email,otp:wrong});
  await api('/citizen/verify-otp',400,{email,otp:code});
});
