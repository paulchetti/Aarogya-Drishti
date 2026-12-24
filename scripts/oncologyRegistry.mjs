// Merge public ClinicalTrials.gov registry fields only. No participant data.
import {readFileSync, writeFileSync, renameSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';

const prefix = '/export/trials';
const lines = readFileSync(prefix+'.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
const rows = new Map(lines.map(row => [row.id,row]));
const metadata = JSON.parse(readFileSync(prefix+'.meta.json','utf8'));
if (lines.length !== rows.size || rows.size !== metadata.records) throw Error('Catalog mismatch');
const date = new Date().toISOString().slice(0,10);
const queries=[
  '"oral squamous cell carcinoma" OR "oral cavity cancer" OR "oral cancer" OR "tongue cancer" OR "oral dysplasia" OR "oral precancer" OR "erythroplakia" OR "oral leukoplakia" OR "oral potentially malignant" OR "lip cancer" OR "OSCC"',
  '"head and neck cancer" OR "head and neck squamous cell" OR "HNSCC" OR "SCCHN" OR "oropharyngeal cancer" OR "oropharyngeal squamous cell" OR "OPSCC"',
  '"salivary gland cancer" OR "adenoid cystic carcinoma" OR "parotid carcinoma" OR "tonsil cancer" OR "nasopharyngeal carcinoma" OR "hypopharyngeal cancer" OR "laryngeal cancer"'
];
function oncology(s) {
  const site=/\b(?:oral (?:tongue|cavity|squamous|cancer|carcinoma|neoplasm|malignan\w*)|mouth|tongue|gingival|lip|buccal|head (?:and |& )?neck|(?:oro|naso|hypo)pharyn\w*|laryn\w*|salivary gland|parotid|tonsil\w*|palate)\b/i;
  const malignancy=/\b(?:cancers?|carcinomas?|malignan\w*|scc|neoplasms?)\b/i;
  return (site.test(s)&&malignancy.test(s))||/\b(?:OSCC|SCCHN|HNSCC|OPSCC|oral (?:epithelial dysplasia|dysplasia|precancer\w*|leukoplakia|erythroplakia|potentially malignant disorders?))\b/i.test(s);
}
async function page(query,token) {
  const params = new URLSearchParams({'query.term':query,
    fields:'NCTId,BriefTitle,Condition,OverallStatus,StartDate,LastUpdatePostDate,PrimaryCompletionDate,StudyType,LocationCountry,HasResults',
    pageSize:1000,countTotal:true,...(token?{pageToken:token}:{})});
  for(let attempt=0; ;attempt++) {
    try {
      const response=await fetch('https://clinicaltrials.gov/api/v2/studies?'+params,{signal:AbortSignal.timeout(60000)});
      if (!response.ok) throw Error('Registry returned '+response.status);
      return await response.json();
    } catch(error) {
      if(attempt>=2) throw error;
      await delay(4000*(attempt+1));
    }
  }
}
function save(suffix,content){
  const path=prefix+suffix;
  writeFileSync(path+'.tmp',content+'\n');
  renameSync(path+'.tmp',path);
}
for(const query of queries) {
  if(metadata.queries.some(q=>q.query===query && q.downloaded===q.total)) continue;
  const info={query,field:"query.term",downloaded:0,date};
  const before=rows.size;
  let token;
  do {
    const result=await page(query,token);
    info.total=result.totalCount??info.total;
    for(const item of result.studies) {
      const p=item.protocolSection,id=p.identificationModule.nctId,s=p.statusModule;
      const title=(p.identificationModule.briefTitle??'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
      const conditions=p.conditionsModule?.conditions??[];
      const normalized=[title,...conditions].map(c=>c.replace(/[-,\/]+/g,' ').replace(/\s+/g,' '));
      const matches=normalized.some(oncology);
      if(rows.has(id)||!/^NCT\d{8}$/.test(id)||!title||!matches) continue;
      const country=[...new Set((p.contactsLocationsModule?.locations||[]).map(l=>l.country).filter(Boolean))].join(', ');
      rows.set(id,{id,kind:'trial',title,country,conditions,status:s.overallStatus,year:s.startDateStruct?.date?.slice(0,4),
        updated:s.lastUpdatePostDateStruct?.date,primaryCompletion:s.primaryCompletionDateStruct?.date,
        studyType:p.designModule?.studyType,resultsPosted:item.hasResults,url:'https://clinicaltrials.gov/study/'+id});
    }
    info.downloaded+=result.studies.length;
    token=result.nextPageToken;
    console.log('Registry records',info.downloaded,'of',info.total,'unique catalog',rows.size);
    await delay(500);
  } while(token);
  if(info.downloaded!==info.total) throw Error('Incomplete registry response');
  metadata.queries.push({...info,added:rows.size-before});
  metadata.date=date;
  metadata.records=rows.size;
  save('.jsonl',[...rows.values()].map(r=>JSON.stringify(r)).join('\n'));
  save('.meta.json',JSON.stringify(metadata,null,2));
}
console.log('Verified initial IDs retained',lines.every(r=>rows.has(r.id)),lines.length,'=>',rows.size);

const persisted=readFileSync(prefix+'.jsonl','utf8').trim().split('\n').map(JSON.parse);
if(persisted.length!==rows.size||new Set(persisted.map(r=>r.id)).size!==rows.size||
   !persisted.every(r=>/^NCT\d{8}$/.test(r.id)&&r.title&&r.url==='https://clinicaltrials.gov/study/'+r.id)||
   !lines.every((r,i)=>JSON.stringify(r)===JSON.stringify(persisted[i]))) throw Error('Integrity failure');
console.log('Final counts',persisted.length,'posted',persisted.filter(r=>r.resultsPosted===true).length,
  'completed with results',persisted.filter(r=>r.resultsPosted===true&&r.status==='COMPLETED').length);
