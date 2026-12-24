// Europe PMC citation records only. Exclude pre-existing PMIDs at intake.
import {readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
const base='/export/oral-deep', output=base+'.ndjson', manifest=base+'.meta.json';
const date=new Date().toISOString().slice(0,10);
const readIDs=p=>new Set(readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l).id));
const prior=readIDs('/export/literature.jsonl');
const seen=existsSync(output)?readIDs(output):new Set();
const topic='(KW:"Mouth Neoplasms" OR KW:"Tongue Neoplasms" OR KW:"Gingival Neoplasms" OR KW:"Palatal Neoplasms" OR KW:"Lip Neoplasms") AND SRC:MED NOT (TITLE:"oral cancer" OR TITLE:"oral squamous cell carcinoma" OR TITLE:"tongue cancer" OR TITLE:"oral cavity cancer" OR TITLE:"mouth cancer" OR TITLE:"oral carcinoma" OR TITLE:"oral leukoplakia" OR TITLE:"oral lichen planus" OR TITLE:"head and neck squamous cell carcinoma")';
const queries=existsSync(manifest)?JSON.parse(readFileSync(manifest,'utf8')).queries:
  [['2019-01-01',date,7],['2010-01-01','2018-12-31',9],['1990-01-01','2009-12-31',9]].map(([start,end,limit])=>({
    query:topic+' AND FIRST_PDATE:['+start+' TO '+end+']',limit,cursor:'*',downloaded:0,pages:0,added:0}));
if(queries.length===3 && queries[0].downloaded===queries[0].total)queries[2].limit=9;
let requests=queries.reduce((n,q)=>n+q.pages,0);
function save(){writeFileSync(manifest,JSON.stringify({date,queries,records:seen.size},null,2)+'\n')}
const get=async info=>{
  while(info.cursor && info.pages<info.limit && requests<27){
    const params=new URLSearchParams({query:info.query,format:'json',pageSize:1000,cursorMark:info.cursor});
    requests++;
    let data;
    try {
      const res=await fetch('https://www.ebi.ac.uk/europepmc/webservices/rest/search?'+params,{signal:AbortSignal.timeout(33000)});
      if(!res.ok)throw Error(String(res.status));
      data=await res.json();
    }catch(e){
      info.errors=(info.errors||0)+1;
      console.error(e.message);
      if(info.errors>=2)break;
      await wait(3500);continue;
    }
    const rows=[];
    for(const rec of data.resultList.result){
      const id='PMID'+rec.id,title=String(rec.title||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
      if(rec.source!=='MED'||!/^PMID\d+$/.test(id)||!title||seen.has(id)||prior.has(id))continue;
      seen.add(id);
      rows.push(JSON.stringify({id,kind:'publication',title,year:rec.pubYear,journal:rec.journalTitle,doi:rec.doi,url:'https://pubmed.ncbi.nlm.nih.gov/'+rec.id+'/'}));
    }
    if(rows.length)appendFileSync(output,rows.join('\n')+'\n');
    info.pages++;info.added+=rows.length;info.downloaded+=data.resultList.result.length;info.total=data.hitCount;
    info.cursor=!data.resultList.result.length||data.nextCursorMark===info.cursor||info.downloaded>=info.total?null:data.nextCursorMark;
    save();console.log(queries.indexOf(info),info.total,info.pages,info.added,seen.size);
    await wait(450);
  }
};
await Promise.all(queries.map(async (info,i)=>{await wait(450*i);await get(info)}));
const lines=readFileSync(output,'utf8').trim().split('\n');
if(lines.length!==seen.size||queries.reduce((n,q)=>n+q.added,0)!==seen.size)throw Error('Count disagreement');
for(const line of lines){
  const row=JSON.parse(line);
  if(!row.title||!/^PMID\d+$/.test(row.id)||row.url!=='https://pubmed.ncbi.nlm.nih.gov/'+row.id.slice(4)+'/')throw Error('Invalid citation');
}
console.log('Verified new citations',seen.size);
