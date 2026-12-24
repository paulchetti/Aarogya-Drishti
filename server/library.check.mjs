// Run in the mounted Docker trial. Never connect to a remote registry from QA.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {library,photos} from '../knowledge/retrieved/index.js';
import topics from '../knowledge/topics.json' with {type:'json'};
const research=library.filter(row=>row.kind==='study' && row.source==='PubMed');
const base='http://127.0.0.1:4000/api/library/';
const coverage=await (await fetch(base+'coverage')).json();
for (const photo of photos) {
  const res=await fetch(base+'photo/'+photo.id);
  assert.equal(res.status,200);
  assert.equal(createHash('sha256').update(new Uint8Array(await res.arrayBuffer())).digest('hex'),photo.sha256);
}
assert.equal((await fetch(base+'photo/unknown')).status,404);
for(const [name,type] of [['trials','trial'],['literature','publication']]){
  const path='knowledge/retrieved/catalog/'+name;
  const lines=readFileSync(path+'.jsonl','utf8').trim().split('\n');
  const meta=JSON.parse(readFileSync(path+'.meta.json','utf8'));
  assert.equal(meta.records,lines.length);
  if(type==='publication'){
    assert.equal(topics.titles,lines.length);
    assert.equal(topics.sourceHash,createHash('sha256').update(readFileSync(path+'.jsonl')).digest('hex'));
    const vectors=Object.values(topics.vectors);
    assert.equal(topics.phrases,Object.keys(topics.vectors).filter(word=>word.includes(' ')).length);
    assert.ok(vectors.length && vectors.every(v=>v.length===vectors[0].length && v.every(Number.isFinite) && v.some(x=>x!==0)));
    console.log('Topic vectors',vectors.length);
  }
  assert.equal(coverage[name].records,lines.length);
  assert.equal(coverage[name].date,meta.date);
  const ids=new Set(),counts={};
  for(const line of lines) {
    const row=JSON.parse(line);
    assert.ok(row.title && row.id && !ids.has(row.id));
    ids.add(row.id);
    assert.equal(row.url,type==='trial'?'https://clinicaltrials.gov/study/'+row.id:'https://pubmed.ncbi.nlm.nih.gov/'+row.id.slice(4)+'/');
    counts[row.status||type]=(counts[row.status||type]||0)+1;
  }
  const result=await (await fetch(base+'search?type='+type+'&q=oral')).json();
  if(type==='publication'){
    for(const group of meta.expansion?.sources||[]){
      const page=await (await fetch(base+'search?type=publication&collection='+group.group)).json();
      assert.equal(page.count,group.added);
      assert.ok(page.rows.every(r=>r.collection===group.group));
    }
    for(const item of research){
      const pmid=new URL(item.url).pathname.split('/')[1];
      assert.ok(ids.has('PMID'+pmid),item.id);
    }
    console.log('Curated study links matched to PubMed records',research.length);
  }
  assert.equal(result.total,lines.length);
  assert.equal(result.rows.length,20);
  const next=await (await fetch(base+'search?type='+type+'&q=oral&offset=20')).json();
  assert.ok(next.rows.length && next.rows[0].id!==result.rows[0].id);
  console.log(name,lines.length,counts);
  if(type==='trial')console.log('All posted results',coverage.trials.posted);
}
const posted=await (await fetch(base+'search?type=trial&status=COMPLETED&posted=1')).json();
const oncology=await (await fetch(base+'search?type=trial&oncology=1')).json();
assert.equal(oncology.count,coverage.trials.oncology);
assert.ok(oncology.count>0 && oncology.count<oncology.total);
console.log('Trial oncology keyword matches',oncology.count);
assert.ok(posted.rows.length && posted.rows.every(row=>row.status==='COMPLETED' && row.resultsPosted));
console.log('Completed with results',posted.count,'Local photos',photos.length,'Curated',library.length);
