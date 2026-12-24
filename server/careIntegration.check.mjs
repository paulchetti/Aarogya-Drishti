// Run with node --test server/careIntegration.check.mjs in its own process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { hashPassword } from '../src/services/cryptoHash.js';

test('authenticated care cycle on an isolated loopback API', async (t) => {
  // Set these before importing runtimeMode or db. No .env, persistent DB or remote snapshot.
  Object.assign(process.env, {
    NODE_ENV: 'test', SYNTHETIC_TRIAL: '1', DB_PATH: ':memory:',
    UPLOADS_DIR: tmpdir(), AUTH_SECRET: randomUUID(),
  });
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('SUPABASE_')) delete process.env[key];
  }
  const { createApp } = await import('./index.js');
  const { db, sqlite, savePatientObject, getPatientObjectById, DB_PATH } = await import('./db.js');
  assert.equal(DB_PATH, ':memory:');
  const server = createApp().listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    sqlite.close();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function api(path, token, body, expected = 200, method = body ? 'POST' : 'GET') {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch(base + path, {
      method, headers, body: JSON.stringify(body), redirect: 'error',
    });
    const data = await response.json();
    assert.equal(response.status, expected, method + ' ' + path + ' ' + (data.message || ''));
    assert.match(response.headers.get('cache-control'), /\bno-store\b/);
    return data;
  }

  async function login(username, designation, facility) {
    const password = randomUUID();
    db.prepare(`INSERT INTO employees
      (id, designation, role, name, username, password_hash, mandal, facility, reg_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'Test Mandal', ?, ?, ?)`)
      .run(username, designation, designation, username, username, hashPassword(password),
        facility, 'TEST-' + username, new Date().toISOString());
    const session = await api('/auth/login', null, { username, password, designation });
    assert.ok(session.token);
    return session.token;
  }
  const email = 'visit-test@example.invalid';
  savePatientObject({ id: 'care-a', name: 'Test A', email, mandal: 'Test Mandal', facility: 'West' });
  savePatientObject({ id: 'care-b', name: 'Test B', mandal: 'Test Mandal', facility: 'East' });
  const doctor = await login('test-west', 'phc_officer', 'West');
  const other = await login('test-east', 'phc_officer', 'East');
  const anm = await login('test-anm', 'anm', 'West');
  const specialist = await login('test-specialist', 'specialist', 'Central');
  const challenge = await api('/citizen/request-otp', null, { email, name: 'Test A', phone: '0000000000', mandal: 'Test Mandal' });
  const { token: citizen } = await api('/citizen/verify-otp', null, { email, otp: challenge.demoOtp });
  assert.ok(citizen);
  // Simulate identity verification by an authorized registrar. A shared contact is insufficient.
  await api('/patients/care-a', citizen, undefined, 403);
  const linkedAccount = db.prepare('SELECT id FROM citizens WHERE email=?').get(email);
  const original = getPatientObjectById('care-a');
  savePatientObject({ ...original, citizenAccountId:linkedAccount.id });

  const visits = '/patients/care-a/visits';
  const tasks = '/workflow/followups';
  const orders = '/workflow/prescriptions';
  const dueDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const first = {
    id: randomUUID(), sequence: 1, findings: 'Initial assessment', medications: 'Reviewed',
    stability: 'Unassessed', disposition: 'Review', priority: 'Moderate', plan: 'Return', dueDate,
  };

  await t.test('DMHO and Collector can view metrics and send ANM messages without accessing individual records or approvals', async () => {
    const admin = await login('test-admin', 'system_admin', 'Central');
    const designation = 'collector';
    const username = 'collector.asr.trial';
    const password = randomUUID();
    await api('/admin/employees', admin, { designation, username, password, name: 'Trial Collector' }, 201);
    const initialLogin = await api('/auth/login', null, { designation, username, password });
    assert.equal(initialLogin.requirePasswordChange, true);
    assert.ok(!initialLogin.token);
    const changed = await api('/auth/complete-first-login', null, {
      username, currentPassword: password, newPassword: randomUUID(),
    });
    const seeded = await api('/auth/login', null, {
      designation, username: 'collector.asr.demo', password: 'Collector@2026!',
    });
    const dmho = await login('test-dmho', 'district_admin', 'Central');
    const otherAnm = await login('test-anm-away', 'anm', 'West');
    await api('/collector/overview', doctor, undefined, 403);
    await api('/collector/performance', anm, undefined, 403);
    await api('/collector/records', doctor, undefined, 403);
    for (const [token, role] of [[changed.token, designation], [seeded.token, designation], [dmho, 'district_admin']]) {
      const session = await api('/auth/session', token);
      assert.equal(session.viewMode, role + '_dashboard');
      assert.equal(session.user.designation, role);
      const overview = await api('/collector/overview', token);
      assert.ok(overview.totals.patients >= 2);
      const performance = await api('/collector/performance', token);
      const records = await api('/collector/records?kind=registrations', token);
      for (const row of records.rows) {
        assert.ok(Object.keys(row).every(key => ['mandal', 'month', 'risk', 'status', 'overdue', 'contact'].includes(key)));
        if (row.contact) assert.deepEqual(Object.keys(row.contact).sort(), ['facility', 'id', 'mandal', 'name', 'phone', 'role']);
      }
      for (const data of [overview, performance, records]) {
        for (const marker of [email, 'care-a', 'care-b']) assert.ok(!JSON.stringify(data).includes(marker));
      }
      for (const path of ['/patients', visits, tasks, orders, '/workflow/documents', '/workflow/notifications',
        '/admin/employees', '/admin/audit-logs', '/admin/system-state', '/fleet/vans', '/workflow/lab-orders']) {
        await api(path, token, undefined, 403);
      }
      await api('/district-actions', token, { actionId: 'legacy', expectedStage: 'district' }, 400);
      await api('/district-actions', token, {}, 400);
      const message = 'Please review overdue follow-ups for the district. ' + role;
      const flag = { anmId: 'test-anm', message, requestId: randomUUID() };
      await api('/district-actions', token, flag, 201);
      await api('/district-actions', token, flag, 201);
      const sent = (await api('/district-actions', token)).flags;
      assert.deepEqual(sent.map(f => f.id), [flag.requestId]);
      assert.ok((await api('/district-actions', anm)).flags.some(f => f.id === flag.requestId && f.message === message));
      assert.deepEqual((await api('/district-actions', otherAnm)).flags, []);
      await api('/patients/care-a/specialist-review', token, {}, 403);
      await api('/fleet/vans/test', token, { status: 'Approved' }, 403, 'PATCH');
      await api(visits, token, first, 403);
      await api('/auth/logout', token, {});
      await api('/collector/overview', token, undefined, 401);
    }
  });

  await t.test('authenticated reads and clinician-only writes respect facility and citizen scope', async () => {
    await api(visits, null, undefined, 401);
    await api(visits, other, undefined, 403);
    await api('/patients/care-b/visits', citizen, undefined, 403);
    for (const viewer of [anm, citizen]) {
      assert.equal((await api(visits, viewer)).canRecord, false);
      await api(visits, viewer, first, 403);
    }
    await api(visits, other, first, 403);
    assert.deepEqual((await api(visits, doctor)).visits, []);
  });

  await t.test('orders are scoped and visits reject another patient’s prescription', async () => {
    const order = {
      patientId: 'care-a', medicationName: 'Synthetic item', strength: 'test', dosage: 'test',
      route: 'test', frequency: 'test', duration: 'test', startDate: dueDate,
      instructions: 'Test fixture only', authorizedRefills: 0,
    };
    await api(orders, anm, order, 403);
    await api(orders, other, order, 403);
    const foreign = await api(orders, other, { ...order, patientId: 'care-b' }, 201);
    await api(visits, doctor, { ...first, prescriptionIds: [foreign.prescription.id] }, 400);
    order.requestId=randomUUID();
    const own = await api(orders, doctor, order, 201);
    assert.deepEqual(await api(orders,doctor,order,201),own);
    await api(orders,doctor,{...order,dosage:'changed'},409);
    first.prescriptionIds = [own.prescription.id];
    assert.deepEqual((await api(orders + '?patientId=care-a', other)).prescriptions, []);
    assert.deepEqual((await api(orders + '?patientId=care-a', citizen)).prescriptions.map(r => r.id), first.prescriptionIds);
  });

  await t.test('lab and EHR writes require a scoped ID and reports stay with the assigned centre', async () => {
    const lab = await login('test-lab', 'diagnostic_center', 'Test Lab');
    const outside = await login('test-lab-away', 'diagnostic_centre', 'Other Lab');
    const blank = await login('test-lab-empty', 'diagnostic_center', '');
    const labs = '/workflow/lab-orders';
    const docs = '/workflow/documents';
    const intake = '/workflow/questionnaires';
    const payload = { patientName: 'Test A', testType: 'Test', destinationLab: 'Test Lab', title: 'Private' };
    const linked = { ...payload, patientId: 'care-a', patientName: 'Incorrect' };
    for (const resource of [labs, docs, intake]) {
      await api(resource, doctor, payload, 400);
      await api(resource, other, linked, 403);
      await api(resource, lab, linked, 403);
    }
    await api(intake, citizen, { patientId: 'care-b' }, 403);
    await api(intake, citizen, linked, 201);
    assert.equal((await api(intake + '?patientId=care-a', doctor)).questionnaires.length, 1);
    assert.deepEqual((await api(intake + '?patientId=care-a', other)).questionnaires, []);
    const { document } = await api(docs, citizen, linked, 201);
    assert.equal(document.patientName, 'Test A');
    const { labOrder } = await api(labs, doctor, linked, 201);
    assert.equal(labOrder.patientName, 'Test A');
    const path = labs + '/' + labOrder.id;
    await api(docs, doctor, { ...linked, labOrderId: labOrder.id }, 400);
    const status = { status: 'Processing' };
    for (const viewer of [outside, blank, other]) {
      assert.deepEqual((await api(labs + '?patientId=care-a', viewer)).labOrders, []);
      await api(path, viewer, status, 403, 'PATCH');
      if (viewer !== other) await api(path + '/report', viewer, {}, 403);
    }
    assert.equal((await api(labs, lab)).labOrders[0].id, labOrder.id);
    await api(path, lab, status, 200, 'PATCH');
    const report = {
      reportDate: new Date().toISOString().slice(0, 10), findings: 'Synthetic result',
      fileName: 'test.pdf', dataUrl: 'data:application/pdf;base64,' + Buffer.from('%PDF-test').toString('base64'),
    };
    const saved = await api(path + '/report', lab, report, 201);
    assert.equal(saved.labOrder.reportDocId, saved.document.id);
    await api(path + '/report', lab, report, 409);
    await api(path, lab, status, 409, 'PATCH');
    assert.deepEqual((await api(docs, lab)).documents.map(r => r.id), [saved.document.id]);
    await api(docs + '/' + document.id + '/download', lab, undefined, 403);
    for (const viewer of [outside, blank, other]) {
      assert.deepEqual((await api(docs + '?patientId=care-a', viewer)).documents, []);
      await api(docs + '/' + saved.document.id + '/download', viewer, undefined, 403);
    }
    for (const viewer of [doctor, citizen, lab]) {
      const response = await fetch(base + docs + '/' + saved.document.id + '/download', {
        headers: { Authorization: 'Bearer ' + viewer }, redirect: 'error',
      });
      assert.equal(response.status, 200);
      assert.equal(await response.text(), '%PDF-test');
    }
  });

  await t.test('registration retains supplied identity and never invents clinical history or consent', async () => {
    const {patient}=await api('/patients',specialist,{name:'Trial registration',email:'reg@example.invalid',mandal:'Paderu',village:'Paderu',phcId:'PHC-EDULAPALEM',age:32,gender:'Other',consents:{dataProcessingConsent:true}},201);
    const read=(await api('/patients/'+patient.id,specialist)).patient;
    assert.equal(read.email,'reg@example.invalid');
    assert.equal(read.contact,'');
    assert.equal(read.abhaId,'');
    assert.equal(read.consents?.teleconsultConsent,false);
    assert.deepEqual(read.symptoms,[]);
    assert.deepEqual(read.exposureHistory,[]);
    const signup=await api('/citizen/request-otp',null,{email:read.email,name:read.name,mandal:read.mandal,phone:'0000000001'});
    const session=await api('/citizen/verify-otp',null,{email:read.email,otp:signup.demoOtp});
    await api('/patients/'+read.id,session.token,undefined,403);
    savePatientObject({...getPatientObjectById(read.id), citizenAccountId:session.citizen.id});
    assert.equal((await api('/patients/'+read.id,session.token)).patient.id,read.id);
    await api('/patients/care-a',session.token,undefined,403);
  });

  await t.test('doctor request, patient reply and consultation note survive separate reads',async()=>{
    const root='/patients/care-a';
    const result=await api(root+'/update-requests',doctor,{request:'Test information request'},201);
    assert.equal(result.notified,true);
    const item=(await api(root,citizen)).patient.updateRequests[0];
    assert.equal(item.id,result.request.id);
    const reply=root+'/update-requests/'+item.id+'/respond';
    await api(reply,citizen,{response:'Synthetic reply'});
    await api(reply,citizen,{response:'Repeat'},409);
    assert.equal((await api(root,doctor)).patient.updateRequests[0].response,'Synthetic reply');
    await api(root+'/notes',doctor,{note:'Trial consultation',mode:'Teleconsultation'});
    assert.equal((await api(root,citizen)).patient.clinicalNotes[0].text,'Trial consultation');
    assert.equal((await api(root,specialist)).patient.clinicalNotes[0].signedBy,'test-west');
  });

  await t.test('a teleconsultation booking is the same slot in doctor and citizen schedules',async()=>{
    const root='/patients/care-a';
    const booking={slotDate:dueDate,slotTime:'15:30',consultType:'teleconsult',doctor:'test-west',facility:'West'};
    await api(root+'/appointments',doctor,booking);
    const saved=(await api(root,citizen)).patient.appointments[0];
    assert.ok(saved.slotId);
    for(const token of [doctor,citizen,anm]){
      const slots=(await api('/workflow/schedules',token)).slots;
      assert.ok(slots.some(s=>s.id===saved.slotId && s.patientId==='care-a' && s.clinicianId==='test-west'));
    }
    await api('/workflow/schedules/book',doctor,{...booking,patientId:'care-a'},409);
    const book={patientId:'care-a',slotDate:dueDate,slotTime:'16:00',clinicianId:'test-west',clinicianName:'Incorrect',consultType:'in_clinic'};
    await api('/workflow/schedules/book',citizen,{...book,clinicianId:'test-east'},400);
    const confirmed=await api('/workflow/schedules/book',citizen,book,201);
    assert.equal(confirmed.appointment.doctor,'test-west');
    for(const token of [doctor,citizen]){
      const {slots}=await api('/workflow/schedules',token);
      const row=slots.find(s=>s.id===confirmed.appointment.slotId);
      assert.equal(row.consultType,'in_clinic');
      assert.equal(row.clinicianId,'test-west');
      assert.equal(row.patientId,'care-a');
    }
    const published=await api('/workflow/schedules',doctor,{slotDate:dueDate,slotTime:'17:15'},201);
    const fixed=await api('/workflow/schedules/book',citizen,{slotId:published.slot.id,patientId:'care-a',consultType:'teleconsult'},201);
    assert.equal(fixed.appointment.slotId,published.slot.id);
    assert.equal(fixed.appointment.doctor,'test-west');
  });

  await t.test('patient call uses registered identity and only linked participants',async()=>{
    const citizenId=db.prepare('SELECT id FROM citizens WHERE email=?').get(email).id;
    const directory=(await api('/calls/directory?patientId=care-a',doctor)).contacts;
    assert.ok(directory.some(u=>u.id===citizenId));
    assert.ok(!directory.some(u=>u.id==='test-east'||u.email==='reg@example.invalid'));
    const {call}=await api('/calls/host',doctor,{patientId:'care-a',patientName:'Incorrect'},201);
    assert.equal(call.patientName,'Test A');
    const path='/calls/'+call.id;
    await api(path+'/invite',doctor,{userId:'test-east'},403);
    await api(path+'/invite',doctor,{userId:citizenId});
    const incoming=(await api('/calls/invites/incoming',citizen)).incoming[0];
    assert.equal(incoming.call.patientId,'care-a');
    assert.equal((await api(path+'/respond',citizen,{action:'accept'})).call.id,call.id);
    await api(path+'/invite',doctor,{userId:'test-specialist'});
    assert.equal((await api('/calls/join',specialist,{callId:call.id})).call.patientId,'care-a');
    assert.equal((await api(path,doctor)).invites.filter(i=>i.status==='accepted').length,2);
    await api(path+'/end',doctor,{});
    assert.equal((await api('/calls/invites/incoming',citizen)).incoming.length,0);
    await api('/calls/host',other,{patientId:'care-a'},403);
  });

  await t.test('declines need a new invitation, leave permits explicit rejoin and hangup closes the room', async () => {
    const { call, myPeerId } = await api('/calls/host', doctor, {patientId: 'care-a'}, 201);
    const path = '/calls/' + call.id;
    assert.ok(!call.hostPeerId.includes(doctor) && !call.hostPeerId.includes('test-west'));
    assert.equal((await api('/calls/join', doctor, {roomCode: call.roomCode})).myPeerId, myPeerId);
    const invite = () => api(path + '/invite', doctor, {userId: 'test-anm'});
    const firstInvite = await invite();
    assert.equal((await invite()).invite.invitedPeerId, firstInvite.invite.invitedPeerId);
    await api(path, anm, undefined, 403);
    await api(path + '/respond', anm, {action: 'invalid'}, 400);
    await api(path + '/respond', anm, {action: 'decline'});
    assert.equal((await api('/calls/invites/incoming', anm)).ringingCount, 0);
    await api('/calls/join', anm, {callId: call.id}, 403);
    await api(path + '/respond', anm, {action: 'accept'}, 409);
    const secondInvite = await invite();
    assert.notEqual(firstInvite.invite.invitedPeerId, secondInvite.invite.invitedPeerId);
    const joined = await api(path + '/respond', anm, {action: 'accept'});
    assert.equal(joined.myPeerId, secondInvite.invite.invitedPeerId);
    assert.equal((await invite()).invite.status, 'accepted');
    await api(path + '/end', anm, {});
    await api(path, anm, undefined, 403);
    const rejoined = await api('/calls/join', anm, {roomCode: call.roomCode});
    assert.notEqual(rejoined.myPeerId, joined.myPeerId);
    await api(path + '/end', doctor, {});
    const ended = (await api(path, anm)).call;
    assert.equal(ended.status, 'ended');
    await api(path + '/end', doctor, {});
    assert.equal((await api(path, doctor)).call.endedAt, ended.endedAt);
    await api('/calls/join', anm, {roomCode: call.roomCode}, 404);
  });

  const initial = await api(visits, doctor, first);
  assert.equal(initial.pending.length, 1);
  const taskId = initial.pending[0].id;
  await t.test('concurrent retry is idempotent and a conflicting retry is rejected', async () => {
    const retries = await Promise.all([api(visits, doctor, first), api(visits, doctor, first)]);
    for (const retry of retries) assert.deepEqual(retry, initial);
    await api(visits, doctor, { ...first, plan: 'Changed' }, 409);
    await api(visits, specialist, first, 409);
    await api(visits, doctor, { ...first, id: randomUUID() }, 409);
  });

  await t.test('outreach can only close outreach and cannot modify the clinical assessment', async () => {
    const complete = { status: 'completed', outcome: 'Contacted' };
    await api(tasks + '/' + taskId, anm, complete, 409, 'PATCH');
    assert.ok(!(await api(tasks, other)).followups.some(row => row.id === taskId));
    const outreach = { patientId: 'care-a', category: 'Outreach', dueDate };
    await api(tasks, other, outreach, 403);
    await api(tasks, anm, { ...outreach, category: 'Clinical review' }, 400);
    await api(tasks, anm, { ...outreach, dueDate: 'Tomorrow' }, 400);
    const { followup } = await api(tasks, anm, outreach, 201);
    assert.equal((await api(tasks, anm, outreach)).followup.id, followup.id);
    const path = tasks + '/' + followup.id;
    await api(path, other, complete, 403, 'PATCH');
    await api(path, anm, { status: 'completed' }, 400, 'PATCH');
    await api(path, anm, complete, 200, 'PATCH');
    await api(path, anm, complete, 200, 'PATCH');
    assert.deepEqual(await api(visits, doctor), initial);
  });

  await t.test('invalid review rolls back task closure, then return and discharge preserve the chain', async () => {
    const follow = { ...first, id: randomUUID(), sequence: 2, stability: 'Improving', sourceTaskId: taskId };
    await api(visits, doctor, { ...follow, sourceTaskId: null }, 409);
    await api(visits, doctor, { ...follow, dueDate: '2099-02-30' }, 400);
    assert.deepEqual(await api(visits, doctor), initial);
    const second = await api(visits, specialist, follow);
    assert.equal(second.pending.length, 1);
    assert.equal(second.visits[0].source_task_id, taskId);
    const { appointment } = await api('/workflow/schedules/book', doctor, {
      patientId:'care-a', slotDate:dueDate, slotTime:'18:15', consultType:'teleconsult',
      followupId:second.pending[0].id,
    }, 201);
    const readSlot = async token => (await api('/workflow/schedules',token)).slots.find(s=>s.id===appointment.slotId);
    assert.equal((await readSlot(citizen)).status,'booked');
    const third = await api(visits, doctor, {
      ...first, id: randomUUID(), sequence: 3, sourceTaskId: second.pending[0].id,
      disposition: 'Discharge', stability: 'Stable', plan: 'Close review',
    });
    assert.deepEqual(third.pending, []);
    for (const token of [doctor,citizen,anm]) assert.equal((await readSlot(token)).status,'completed');
    assert.deepEqual(third.visits.map(v => v.sequence), [3, 2, 1]);
    assert.equal(third.visits[0].source_task_id, third.visits[1].next_task_id);
    assert.deepEqual((await api(visits, citizen)).visits, third.visits);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    const referral = await api('/patients/care-a/referrals',doctor,{clinicalRationale:'Synthetic test'});
    const ref = referral.patient.referral.referralId;
    const referred = await api(visits,doctor,{...first,id:randomUUID(),sequence:4,concern:'First concern',
      disposition:'Refer',records:[{kind:'referral',id:ref}]});
    const parallel = await api(visits,doctor,{...first,id:randomUUID(),sequence:5,concern:'Separate concern'});
    assert.equal(parallel.pending.length,2);
    const discharge = {...first,id:randomUUID(),sequence:6,sourceTaskId:referred.pending[0].id,disposition:'Discharge'};
    await api(visits,doctor,discharge,409);
    const ack = '/patients/care-a/handoffs/'+ref+'/acknowledge';
    await api(ack,doctor,{},403);
    await api(ack,specialist,{});
    const closed = await api(visits,doctor,discharge);
    assert.equal(closed.pending.length,1);
    assert.equal(closed.pending[0].concern,'Separate concern');
    const page = await api(visits+'?limit=2',doctor);
    assert.equal(page.nextBefore,5);
    const next = await api(visits+'?before='+page.nextBefore+'&limit=2',doctor);
    assert.deepEqual(next.visits.map(v=>v.sequence),[4,3]);
    const cycle = await api(visits+'?cycle='+referred.visits[0].cycleId,doctor);
    assert.deepEqual(cycle.visits.map(v=>v.sequence),[6,4]);
  });

  await t.test('specialist review reaches the correct lab, PHC and patient, then one refill is dispensed',async()=>{
    const reviewPath='/patients/care-a/specialist-review';
    const body={requestId:randomUUID(),labDestination:'Test Lab',biopsyType:'Synthetic procedure',phcAdvice:'Trial handoff',
      prescriptions:[{medicationName:'Trial item',strength:'Example',route:'Example',dosage:'Example',frequency:'Example',
        duration:'Example',instructions:'Synthetic test only',startDate:dueDate,authorizedRefills:1}]};
    await api(reviewPath,specialist,{...body,labDestination:'Missing laboratory'},400);
    const confirmed=await api(reviewPath,specialist,body);
    const replay=await api(reviewPath,specialist,body);
    assert.equal(replay.labId,confirmed.labId);
    assert.deepEqual(replay.prescriptionIds,confirmed.prescriptionIds);
    const lab=await login('test-review-lab','diagnostic_center','Test Lab');
    const labs=(await api('/workflow/lab-orders',lab)).labOrders;
    assert.equal(labs.filter(o=>o.id===confirmed.labId).length,1);
    const alerts=async token=>(await api('/workflow/notifications',token)).notifications;
    const specialistAlertsBefore=(await alerts(specialist)).filter(n=>n.category==='lab_report').length;
    await api('/workflow/lab-orders/'+confirmed.labId,lab,{status:'Processing'},200,'PATCH');
    const result=await api('/workflow/lab-orders/'+confirmed.labId+'/report',lab,{
      reportDate:new Date().toISOString().slice(0,10),findings:'Test report only',fileName:'fixture.pdf',
      dataUrl:'data:application/pdf;base64,'+Buffer.from('%PDF-test').toString('base64')
    },201);
    assert.equal(result.labOrder.reportDocId,result.document.id);
    assert.equal((await alerts(specialist)).filter(n=>n.category==='lab_report').length,specialistAlertsBefore+1);
    assert.ok((await alerts(doctor)).some(n=>n.category==='biopsy'));
    assert.ok(!(await alerts(other)).some(n=>n.category==='biopsy'));
    const [id]=confirmed.prescriptionIds;
    for(const viewer of [doctor,citizen]){
      const record=(await api('/patients/care-a',viewer)).patient;
      assert.equal(record.referral.phcAdvice,body.phcAdvice);
      assert.equal(record.investigations[0].id,confirmed.labId);
      assert.deepEqual(record.investigations[0].prescriptionIds,[id]);
      assert.ok((await api(orders+'?patientId=care-a',viewer)).prescriptions.some(p=>p.id===id));
    }
    const path=orders+'/'+id;
    const request=await api(path+'/refill',citizen,{expectedSeq:0});
    const approve=await api(path+'/events',specialist,{action:'approve',expectedSeq:request.seq,reason:'Trial approval'});
    assert.equal(approve.refillsRemaining,1);
    const dispense={action:'dispense',expectedSeq:approve.seq,reason:'Synthetic handover'};
    assert.equal((await api(path+'/events',doctor,dispense)).refillsRemaining,0);
    await api(path+'/events',doctor,dispense,409);
    const order=(await api(orders+'?patientId=care-a',citizen)).prescriptions.find(p=>p.id===id);
    assert.equal(order.refillsRemaining,0);
    assert.deepEqual(order.events.map(e=>e.action),['dispense','approve','request']);
    await api('/auth/logout', doctor, {});
    await api(visits, doctor, undefined, 401);
  });
});
