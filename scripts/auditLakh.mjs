// Offline QA. Mount the catalog read-only at /export and a private snapshot at /qa.
// Capture once (node /audit.mjs capture) before import. Re-run without arguments.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const lines = file => fs.readFileSync(file,'utf8').trimEnd().split(/\r?\n/);
const digest = ids => createHash('sha256').update(ids.join('\n')+'\n').digest('hex');
const snapshot='/qa/baseline.json';
const capture = process.argv[2]==='capture';
if(capture){
  const ids=lines('/qa/original.jsonl').map(line=>JSON.parse(line).id).sort();
  assert.equal(new Set(ids).size,ids.length);
  assert.ok(ids.every(id=>/^PMID[1-9]\d*$/.test(id)));
  const record={count:ids.length,sha256:digest(ids)};
  fs.writeFileSync(snapshot,JSON.stringify({...record,ids}),{flag:'wx',mode:0o600});
  console.log(JSON.stringify(record));
  process.exit(0);
}

const previous=JSON.parse(fs.readFileSync(snapshot,'utf8'));
assert.equal(previous.ids.length,previous.count);
assert.equal(digest(previous.ids),previous.sha256);
const metadata=JSON.parse(fs.readFileSync('/export/literature.meta.json','utf8'));
const input=lines('/export/literature.jsonl');
const pmids=new Set(),doiCounts=new Map(),years={};
const stats={rows:input.length,metadata:metadata.records,invalidIds:0,invalidURLs:0,
  invalidKinds:0,missingTitles:0,missingYears:0,futureYears:0,missingDOI:0,
  oralTitle:0,otherHeadNeckTitle:0,otherTitles:0,retractionTitleSignals:0};
// Mutually exclusive, approximate title cues. They do not establish study scope.
const oral=/\b(?:oral|intraoral|mouth|tongue|buccal|gingiv\w*|palat\w*|lip|lips|dental|tooth|teeth|periodont\w*|glossectom\w*|OSCC|OPMDs?|OSMF|leukoplakia|erythroplakia|stomatitis|xerostomia|salivar\w*|mandib\w*|maxill\w*)\b/i;
const neck=/\b(?:head(?:\s*(?:and|&)\s*|[- /]+)neck|HNSCC|SCCHN|oropharyn\w*|laryn\w*|pharyn\w*|tonsil\w*|neck|dysphagia|mucositis)\b/i;
const retraction=/\b(?:retract(?:ion|ed|ing|s)?|withdrawn|expression of concern)\b/i;
for(const line of input){
  const r=JSON.parse(line);
  const id=typeof r.id==='string' ? r.id : '';
  if(!/^PMID[1-9]\d*$/.test(id))stats.invalidIds++;
  if(r.url!=='https://pubmed.ncbi.nlm.nih.gov/'+id.slice(4)+'/')stats.invalidURLs++;
  if(r.kind!=='publication')stats.invalidKinds++;
  const title=typeof r.title==='string'?r.title.trim():'';
  if(!title)stats.missingTitles++;
  stats[oral.test(title)?'oralTitle':neck.test(title)?'otherHeadNeckTitle':'otherTitles']++;
  if(retraction.test(title))stats.retractionTitleSignals++;
  const year=String(r.year??'');
  if(!/^\d{4}$/.test(year))stats.missingYears++;
  else{
    years[year]=(years[year]||0)+1;
    if(Number(year)>new Date().getUTCFullYear())stats.futureYears++;
  }
  pmids.add(id);
  const doi=String(r.doi??'').trim().toLowerCase().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/,'');
  if(!doi)stats.missingDOI++;
  else doiCounts.set(doi,(doiCounts.get(doi)||0)+1);
}
const shared=[...doiCounts.values()].filter(n=>n>1);
const missing=previous.ids.filter(id=>!pmids.has(id));
Object.assign(stats,{uniquePMIDs:pmids.size,duplicatePMIDs:input.length-pmids.size,previous:previous.count,
  missingPrior:missing.length,added:pmids.size-previous.count+missing.length,
  distinctDOIs:doiCounts.size,sharedDOIs:shared.length,rowsWithSharedDOIs:shared.reduce((a,b)=>a+b,0),
  sortedPMIDSha256:digest([...pmids].sort())});
console.log(JSON.stringify(stats));
console.log(JSON.stringify({years}));
assert.equal(input.length,metadata.records);
for(const field of ['invalidIds','invalidURLs','invalidKinds','missingTitles','duplicatePMIDs','missingPrior']){
  assert.equal(stats[field],0,field);
}
