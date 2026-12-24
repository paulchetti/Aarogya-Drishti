// Public Europe PMC metadata. Isolated candidate index; no changes to the main catalog.
import {readFileSync, writeFileSync, renameSync, existsSync, appendFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
const file='/export/neck-deep.ndjson',meta='/export/neck-deep.meta.json';
const readIds=name=>new Set(existsSync(name)?readFileSync(name,'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s).id):[]);
const previous=readIds('/export/literature.jsonl'),seen=readIds(file);
const date=new Date().toISOString().slice(0,10);
const clause='(TITLE:"head and neck cancer" OR TITLE:"head and neck cancers" OR TITLE:"head and neck squamous cell carcinoma" OR TITLE:"head and neck squamous cell carcinomas" OR TITLE:HNSCC OR TITLE:"squamous cell carcinoma of the head and neck" OR TITLE:"head and neck carcinoma" OR TITLE:"head and neck neoplasms" OR TITLE:"head and neck malignancies" OR TITLE:"head and neck oncology" OR TITLE:"head and neck tumours" OR TITLE:"head and neck tumors")';
const queries=existsSync(meta)?JSON.parse(readFileSync(meta,'utf8')).queries:
  [['1900-01-01','2006-12-31'],['2007-01-01','2015-12-31'],['2016-01-01','2020-12-31'],['2021-01-01',date]].map(([a,b])=>({query:clause+' AND SRC:MED AND FIRST_PDATE:['+a+' TO '+b+']',downloaded:0,cursor:'*'}));
let calls=0;
function save(){
  const within=[...seen].filter(id=>previous.has(id)).length;
  writeFileSync(meta+'.tmp',JSON.stringify({date,queries,records:seen.size,priorOverlap:within,novel:seen.size-within},null,2));
  renameSync(meta+'.tmp',meta);
  console.log(calls,seen.size,seen.size-within);
}
async function run(info,index){
  await sleep(index*450);
  let errors=0;
  while(info.cursor && calls<30){
    calls++;
    try {
      const params=new URLSearchParams({query:info.query,format:'json',pageSize:1000,cursorMark:info.cursor});
      const res=await fetch('https://www.ebi.ac.uk/europepmc/webservices/rest/search?'+params,{signal:AbortSignal.timeout(35000)});
      if(!res.ok) throw Error('Status '+res.status);
      const data=await res.json(),results=data.resultList.result;
      const lines=[];
      for(const entry of results){
        const id='PMID'+entry.id;
        const title=String(entry.title||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
        if(entry.source!=='MED'||!title||!/^PMID\d+$/.test(id)||seen.has(id))continue;
        lines.push(JSON.stringify({id,kind:'publication',title,year:entry.pubYear,journal:entry.journalTitle,doi:entry.doi,url:'https://pubmed.ncbi.nlm.nih.gov/'+entry.id+'/'}));
        seen.add(id);
      }
      if(lines.length)appendFileSync(file,lines.join('\n')+'\n');
      info.total=data.hitCount;
      info.downloaded+=results.length;
      info.cursor=results.length && data.nextCursorMark!==info.cursor && info.downloaded<info.total?data.nextCursorMark:null;
      save();
      errors=0;
      await sleep(500);
    }catch(e){
      console.log(index,e.message);
      if(++errors>1)break;
      await sleep(2400);
    }
  }
}
await Promise.all(queries.map(run));
save();
