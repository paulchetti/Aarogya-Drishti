import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {initializePatientBlocks,saveVersioned,hydratePatient} from './patientBlocks.js';
import {encodeSnapshot,decodeSnapshot} from './snapshotChunks.js';
import {restoreSnapshot} from './supabasePersistence.js';

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE patients(id TEXT PRIMARY KEY,data_json TEXT); CREATE TABLE employees(id TEXT PRIMARY KEY)');
  initializePatientBlocks(db);
  return db;
}
const load = db => hydratePatient(db,db.prepare('SELECT * FROM patients').get());
function save(db,p) {
  saveVersioned(db,p,json => db.prepare('INSERT INTO patients VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json').run(p.id,json));
}
test('legacy upgrade, ordered blocks, stale write protection and restore',()=>{
  const db=setup();
  const list=Array.from({length:35},(_,i)=>({id:String(i),text:'వైద్యం'}));
  db.prepare('INSERT INTO patients VALUES(?,?)').run('p',JSON.stringify({id:'p',timeline:list}));
  const p=load(db);
  save(db,p);
  const stale=load(db);
  const change=db.prepare('SELECT total_changes() AS n');
  const initial=change.get().n;
  p.timeline.unshift({id:'new'});
  save(db,p);
  assert.equal(change.get().n-initial,2);
  assert.throws(()=>save(db,stale),/changed/);
  assert.deepEqual(load(db).timeline,p.timeline);
  const snapshot=Object.fromEntries(['employees','patients','patient_blocks'].map(t=>[t,db.prepare('SELECT * FROM '+t).all()]));
  const {manifest,parts}=encodeSnapshot(snapshot,17);
  const restored=setup();
  restoreSnapshot(restored,decodeSnapshot(manifest,parts));
  assert.deepEqual(load(restored).timeline,p.timeline);
  const key=parts.keys().next().value;
  parts.set(key,'AAAA');
  assert.throws(()=>decodeSnapshot(manifest,parts),/Damaged/);
  parts.delete(key);
  assert.throws(()=>decodeSnapshot(manifest,parts),/Missing/);
  restored.exec('DELETE FROM patient_blocks WHERE position=1');
  assert.throws(()=>load(restored),/Incomplete/);
  db.close();
  restored.close();
});
test('block failure rolls back header and earlier blocks',()=>{
  const db=setup();
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON patient_blocks WHEN NEW.position=1 BEGIN SELECT RAISE(ABORT,'test failure'); END");
  assert.throws(()=>save(db,{id:'x',clinicalNotes:Array(18).fill({id:'note'})}),/test failure/);
  assert.equal(load(db),null);
  assert.equal(db.prepare('SELECT count(*) AS n FROM patient_blocks').get().n,0);
  db.close();
});
