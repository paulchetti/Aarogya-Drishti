import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { tmpdir } from 'node:os';

test('consultation chat delivery on an isolated in-memory loopback API', async t => {
  Object.assign(process.env, { NODE_ENV: 'test', SYNTHETIC_TRIAL: '1', DB_PATH: ':memory:',
    UPLOADS_DIR: tmpdir(), AUTH_SECRET: randomUUID() });
  for (const key of Object.keys(process.env)) if (key.startsWith('SUPABASE_')) delete process.env[key];
  const { createApp } = await import('./index.js');
  const { issueServerSession } = await import('./authMiddleware.js');
  const { db, sqlite, DB_PATH, savePatientObject } = await import('./db.js');
  assert.equal(DB_PATH, ':memory:');
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); sqlite.close(); });
  const tokens = {};
  for (const [id, role, facility] of [['doc','phc_officer','A'],['other','phc_officer','B'],
    ['consult','specialist','A'], ['third','specialist','A'], ['lab','diagnostic_center','Lab A']]) {
    db.prepare(`INSERT INTO employees(id,name,username,password_hash,designation,role,mandal,facility,created_at)
      VALUES(?,?,?,?,?,?,?,?,?)`).run(id, 'Worker ' + id, id, 'test-only', role, role, 'M', facility, new Date().toISOString());
    tokens[id] = issueServerSession({ userType: 'employee', userId: id, designation: role, viewMode: 'staff' }).token;
  }
  savePatientObject({ id: 'test-p', name: 'Patient One', mandal: 'M', facility: 'A' });
  const api = async (who, path, body, expected = body ? 201 : 200) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + path, {
      method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tokens[who] },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, expected, who + ' ' + path + ' returned ' + response.status);
    return response.json();
  };
  await t.test('direct deliveries use canonical identities, avoid duplicate retries, and respect patient scope', async () => {
    const path = '/workflow/chat';
    const draft = { recipientId: 'consult', patientId: 'test-p', message: 'Test draft', requestId: randomUUID(),
      senderName: 'untrusted', patientName: 'untrusted', channel: 'untrusted' };
    await api('other', path, draft, 403);
    await api('doc', path, { ...draft, recipientId: 'other' }, 403);
    await api('doc', path, { ...draft, recipientId: 'doc' }, 404);
    await api('doc', path, { ...draft, recipientId: 'lab' }, 403);
    const saved = (await api('doc', path, draft)).chatMessage;
    assert.equal(saved.senderName, 'Worker doc');
    assert.equal(saved.patientName, 'Patient One');
    assert.equal(saved.channel, 'phc_doctor');
    assert.equal((await api('doc', path, draft, 200)).chatMessage.id, saved.id);
    await api('doc', path, { ...draft, message: 'different' }, 409);
    assert.deepEqual((await api('consult', path)).messages, [saved]);
    assert.deepEqual((await api('third', path)).messages, []);
    assert.deepEqual((await api('doc', path)).messages, [saved]);
    const notifications = db.prepare("SELECT * FROM notifications WHERE recipient_user_id='consult' AND category='chat'").all();
    assert.equal(notifications.length, 1);
    assert.doesNotMatch(JSON.stringify(notifications), /Test draft|Patient One/);
    db.prepare(`INSERT INTO lab_orders (id,patient_id,patient_name,test_type,destination_lab,ordered_by,created_at,updated_at)
      VALUES ('test-l','test-p','Patient One','test','Lab A','doc','now','now')`).run();
    const lab = await api('doc', path, { ...draft, recipientId: 'lab', requestId: randomUUID() });
    assert.equal(lab.chatMessage.channel, 'diagnostic_chat');
    assert.deepEqual((await api('lab', path)).messages, [lab.chatMessage]);
    db.prepare("UPDATE lab_orders SET destination_lab='Lab B' WHERE id='test-l'").run();
    assert.deepEqual((await api('lab', path)).messages, []);
  });
  await t.test('only current participants with access can read their own call history', async () => {
    db.exec(`INSERT INTO video_calls (id,room_code,host_user_id,host_name,host_role,host_peer_id,patient_id,created_at)
      VALUES ('test-call','room','doc','Worker doc','phc_officer','peer','test-p','now')`);
    const invite = db.prepare(`INSERT INTO video_call_invites
      (id,call_id,room_code,invited_user_id,invited_user_type,invited_name,invited_role,invited_by_id,invited_by_name,status,created_at)
      VALUES (?,'test-call','room',?,'employee','worker','staff','doc','Worker doc',?,'now')`);
    const path = '/calls/test-call/chat';
    const draft = { requestId: randomUUID(), sender: 'untrusted', message: 'Simulated call chat' };
    invite.run('invite1', 'consult', 'ringing');
    await api('consult', path, undefined, 403);
    await api('doc', path, draft, 409);
    db.exec("UPDATE video_call_invites SET status='accepted' WHERE id='invite1'");
    const saved = (await api('doc', path, draft)).chatMessage;
    assert.equal(saved.sender, 'Worker doc');
    assert.equal((await api('doc', path, draft, 200)).chatMessage.id, saved.id);
    assert.deepEqual((await api('consult', path)).messages, [{ ...saved, mine: false }]);
    invite.run('invite2', 'third', 'accepted');
    invite.run('invite3', 'other', 'accepted');
    await api('other', path, undefined, 403);
    assert.deepEqual((await api('third', path)).messages, []);
    db.exec("UPDATE video_call_invites SET status='left' WHERE id='invite1'");
    await api('consult', path, draft, 403);
    db.exec("UPDATE video_calls SET status='ended' WHERE id='test-call'");
    await api('doc', path, undefined, 403);
    assert.equal(db.prepare('SELECT count(*) AS n FROM call_chat').get().n, 0);
  });
});
