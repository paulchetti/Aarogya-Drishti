// Merge public ClinicalTrials.gov registry fields only. No participant data.
import {readFileSync, writeFileSync, renameSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';

const prefix = '/export/trials';
const lines = readFileSync(prefix+'.jsonl', 'utf8').trim().split('\n').map(JSON.parse);
const rows = new Map(lines.map(row => [row.id,row]));
const metadata = JSON.parse(readFileSync(prefix+'.meta.json','utf8'));
if (lines.length !== rows.size || rows.size !== metadata.records) throw Error('Catalog mismatch');
const date = new Date().toISOString().slice(0,10);
const queries = [
  "\"OSCC\" OR \"SCCHN\" OR \"OPSCC\" OR \"Oral Tongue Squamous Cell Carcinoma\" OR \"Cancer of the Oral Cavity\" OR \"Buccal Cancer\" OR \"Cancer of the Mouth\" OR \"Mandibular Neoplasms\" OR \"Mouth Cancer\" OR \"Oral HPV\" OR \"Oral Papilloma\" OR \"Gingival Neoplasms\" OR \"Oropharyngeal Neoplasms\" OR \"Gum Cancer\"",
  "\"Stomatitis\" OR \"Mouth Ulcer\" OR \"Oral Candidiasis\" OR \"Oral Thrush\" OR \"Recurrent Aphthous\" OR \"Burning Mouth Syndrome\" OR \"Oral Pain\" OR \"Dry Mouth\" OR \"Salivary Gland Dysfunction\" OR \"Oral Infections\" OR \"Glossitis\" OR \"Oral Manifestations\" OR \"Oral Mucosal Diseases\" OR \"Oral Health\"",
  "\"Gingivitis\" OR \"Gingival Recession\" OR \"Dental Plaque\" OR \"Oral Hygiene\" OR \"Periodontal Diseases\" OR \"Gingival Bleeding\" OR \"Dental Prophylaxis\" OR \"Gingival Inflammation\"",
  "\"Oral and Maxillofacial\" OR \"Tooth Extraction\" OR \"Dental Extraction\" OR \"Third Molar\" OR \"Jaw Disorders\" OR \"Temporomandibular Disorders\" OR \"Mandibular Fracture\" OR \"Oral Rehabilitation\" OR \"Maxillofacial Injuries\" OR \"Jaw Osteonecrosis\" OR \"Medication Related Osteonecrosis\" OR \"Osteonecrosis of the Jaw\" OR \"Maxillofacial Fractures\"",
  "\"Pulpitis\" OR \"Dental Pulp\" OR \"Dentin Sensitivity\" OR \"Dentine Hypersensitivity\" OR \"Dental Erosion\" OR \"Tooth Loss\" OR \"Edentulism\" OR \"Peri-Implantitis\" OR \"Tooth Decay\" OR \"Dental Diseases\" OR \"Dental Trauma\" OR \"Dental Pain\" OR \"Toothache\""
];
// Require an explicit oral condition. No free-text title matches or generic cancer diagnoses.
const oral=/\b(?:OSCC|SCCHN|OPSCC|HNSCC|gingiv\w*|oral (?:tongue|cavity|HPV|papilloma|mucos\w*|candidiasis|thrush|pain|infections?|manifestations?|health|hygiene|rehabilitation|and maxillofacial|cancer|carcinoma|squamous)|stomatitis|mouth ulcers?|aphthous|burning mouth|dry mouth|salivary gland\w*|xerostomia|glossitis|periodontal|periodontitis|dental (?:plaque|prophylaxis|extraction|pulp|erosion|diseases?|trauma|pain|caries)|tooth (?:extraction|loss|decay)|third molar\w*|jaw|temporomandibular|mandibular|oropharyngeal|buccal|lip cancer|mouth cancer|mouth neoplasm\w*|maxillofacial|pulpitis|dentine? (?:hyper)?sensitivity|edentul\w*|peri ?implantitis|toothache)\b/i;
async function page(query,token) {
  const params = new URLSearchParams({'query.cond':query,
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
  const info={query,downloaded:0,date};
  const before=rows.size;
  let token;
  do {
    const result=await page(query,token);
    info.total=result.totalCount??info.total;
    for(const item of result.studies) {
      const p=item.protocolSection,id=p.identificationModule.nctId,s=p.statusModule;
      const title=(p.identificationModule.briefTitle??'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
      const conditions=p.conditionsModule?.conditions??[];
      const normalized=conditions.map(c=>c.replace(/[-,\/]+/g,' ').replace(/\s+/g,' '));
      const matches=normalized.some(c=>oral.test(c));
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
