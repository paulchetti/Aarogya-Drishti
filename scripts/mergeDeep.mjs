// Append bibliographic records only. Retain the original catalog and its IDs.
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root='/export/';
const read=name=>readFileSync(root+name,'utf8');
const meta=JSON.parse(read('literature.meta.json'));
const original=read('literature.jsonl');
const ids=new Set(original.trim().split('\n').map(line=>JSON.parse(line).id));
assert.equal(ids.size,meta.records);
const target=100000;
if(ids.size>=target)process.exit(0);
const sources=[],added=[];
for(const group of ['oral','site','neck']){
  const key=group+'-deep';
  const file=read(key+'.ndjson');
  const manifest=JSON.parse(read(key+'.meta.json'));
  const rows=file.trim().split('\n').map(line=>JSON.parse(line));
  assert.equal(rows.length,manifest.records);
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  const info={group,queries:manifest.queries.map(({cursor,...q})=>q),candidates:rows.length,
    existing:0,excludedTitle:0,added:0,unused:0,sha256:createHash('sha256').update(file).digest('hex')};
  // Stable order independent of concurrent page arrival. Limit the broadest
  // search last, after the oral-specific and site-specific searches.
  for(const row of rows)row.order=createHash('sha256').update(row.id).digest('hex');
  const priority=row=>['mucosa','lesions'].includes(row.group)?0:1;
  rows.sort((a,b)=>priority(a)-priority(b)||a.order.localeCompare(b.order));
  for(const {order,...row} of rows){
    assert.ok(/^PMID\d+$/.test(row.id)&&row.kind==='publication'&&row.title.trim());
    assert.equal(row.url,'https://pubmed.ncbi.nlm.nih.gov/'+row.id.slice(4)+'/');
    if(ids.has(row.id)){info.existing++;continue;}
    if(/\b(retract(?:ed|ion)|withdrawn|erratum|corrigendum|correction to|expression of concern)\b/i.test(row.title)){
      info.excludedTitle++;continue;
    }
    if(ids.size>=target || (group==='site' && info.added>=24000)){info.unused++;continue;}
    row.collection=group;
    ids.add(row.id);added.push(JSON.stringify(row));info.added++;
  }
  sources.push(info);
  console.log(group,info.candidates,info.existing,info.excludedTitle,info.added,info.unused);
}
console.log('Unique PMIDs',ids.size);
if(ids.size<target)throw Error('Insufficient eligible records. Original preserved.');
const output=original.trimEnd()+'\n'+added.join('\n')+'\n';
meta.expansion={previous:meta.records,sources};
meta.records=ids.size;
meta.date=new Date().toISOString().slice(0,10);
writeFileSync(root+'literature.jsonl.tmp',output);
writeFileSync(root+'literature.meta.json.tmp',JSON.stringify(meta,null,2)+'\n');
for(const name of ['literature.jsonl','literature.meta.json'])renameSync(root+name+'.tmp',root+name);
