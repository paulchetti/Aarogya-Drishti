import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {findingKnowledge} from './findingKnowledge.js';

test('isolated daily counts never store free text, identifiers or images',()=>{
  const db=new DatabaseSync(':memory:');
  const trial=findingKnowledge(db,true);
  const now=new Date('2026-02-01T18:31:00Z');
  const report={classification:'BENIGN',imageQuality:'LIMITED',isOralCavityImage:true,
    patientId:'private',summaryNarrative:'private',imageBase64:'private'};
  assert.equal(trial.record('local',{...report,classification:'private'},now),false);
  assert.equal(trial.record('private',report,now),false);
  trial.record('local',report,now);
  trial.record('local',report,now);
  trial.record('gemini',{...report,isOralCavityImage:false},new Date(now-120000));
  const saved=findingKnowledge(db,true).read(now);
  assert.deepEqual(saved.rows.map(r=>[r.day,r.classification,r.total]),
    [['2026-02-02','BENIGN',2],['2026-02-01','UNSUITABLE_ORAL_IMAGE',1]]);
  assert.equal(findingKnowledge(db,false).read(now).rows.length,0);
  assert.equal(trial.read(new Date('2026-03-20')).rows.length,0);
  assert.equal(trial.read(new Date('2026-01-31')).rows.length,0);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM knowledge_daily_findings').all()).includes('private'));
  db.close();
});
