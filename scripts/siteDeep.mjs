// Supplementary site-specific PubMed searches. Store bibliographic fields only.
import {writeFileSync,appendFileSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
const date=new Date().toISOString().slice(0,10);
const prefix='/export/site-deep';
const topics=[
  ['salivary', 'TITLE:"salivary gland" OR TITLE:parotid OR TITLE:submandibular OR TITLE:"adenoid cystic" OR TITLE:"mucoepidermoid carcinoma"'],
  ['jaw','TITLE:mandible OR TITLE:mandibular OR TITLE:maxillary OR TITLE:maxilla OR TITLE:gingiva OR TITLE:gingival OR TITLE:palatal OR TITLE:palate OR TITLE:odontogenic'],
  ['oropharynx','TITLE:oropharynx OR TITLE:oropharyngeal OR TITLE:tonsillar OR TITLE:tonsil'],
  ['mucosa','TITLE:tongue OR TITLE:mouth OR TITLE:buccal OR TITLE:sublingual OR TITLE:lip OR TITLE:"oral cavity" OR TITLE:"oral mucosa"'],
  ['lesions','TITLE:"oral lesions" OR TITLE:"oral mucosal" OR TITLE:"oral pathology" OR TITLE:"oral dysplasia" OR TITLE:"oral biopsy" OR TITLE:"oral medicine"'],
  ['rehabilitation','TITLE:glossectomy OR TITLE:mandibulectomy OR TITLE:osteoradionecrosis OR TITLE:"oral reconstruction" OR TITLE:"neck dissection"']
];
const cancer='(TITLE:cancer OR TITLE:carcinoma OR TITLE:malignant OR TITLE:neoplasm* OR TITLE:tumor* OR TITLE:tumour* OR TITLE:metasta* OR TITLE:lymphoma OR TITLE:melanoma OR TITLE:sarcoma)';
const output=prefix+'.ndjson';
const seen=new Set();
const queries=[];
writeFileSync(output,'');
async function request(query,cursorMark){
  for(let n=0;n<4;n++){
    try{
      const r=await fetch('https://www.ebi.ac.uk/europepmc/webservices/rest/search?'+new URLSearchParams({
        query,format:'json',pageSize:1000,cursorMark,resultType:'lite'
      }),{signal:AbortSignal.timeout(50000)});
      if(!r.ok)throw Error(String(r.status));
      return await r.json();
    }catch(e){if(n===3)throw e;await wait(3000*(n+1));}
  }
}
async function gather([group,terms]){
  const query='('+terms+')'+(['lesions','rehabilitation'].includes(group)?'':' AND '+cancer)+' AND SRC:MED AND FIRST_PDATE:[1900-01-01 TO '+date+']';
  const info={group,query,downloaded:0};
  queries.push(info);
  let cursor='*';
  for(let page=0;page<7;page++){
    const r=await request(query,cursor);
    info.total=r.hitCount;
    const batch=[];
    for(const item of r.resultList.result){
      const title=String(item.title||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
      if(!title||!/^\d+$/.test(item.id)||item.source!=='MED'||seen.has(item.id))continue;
      seen.add(item.id);
      batch.push(JSON.stringify({id:'PMID'+item.id,kind:'publication',title,year:item.pubYear,
        journal:item.journalTitle,doi:item.doi,url:'https://pubmed.ncbi.nlm.nih.gov/'+item.id+'/',group}));
    }
    if(batch.length)appendFileSync(output,batch.join('\n')+'\n');
    info.downloaded+=r.resultList.result.length;
    writeFileSync(prefix+'.meta.json',JSON.stringify({date,records:seen.size,queries},null,2));
    console.log(group,info.downloaded,info.total,seen.size);
    if(info.downloaded>=info.total||!r.nextCursorMark||r.nextCursorMark===cursor)break;
    cursor=r.nextCursorMark;
    await wait(650);
  }
}
const remaining=[...topics];
async function worker(){while(remaining.length)await gather(remaining.shift());}
await Promise.all([worker(),worker()]);
