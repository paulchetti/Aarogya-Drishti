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
  '"Head and Neck Cancer" OR "Head and Neck Squamous Cell Carcinoma" OR "HNSCC" OR "Head and Neck Neoplasms"',
  '"Oropharyngeal Cancer" OR "Oropharyngeal Squamous Cell Carcinoma" OR "Tonsil Cancer" OR "Base of Tongue Cancer"',
  '"Lip Cancer" OR "Gingival Cancer" OR "Floor of Mouth Cancer" OR "Buccal Mucosa Cancer" OR "Oral Cavity Carcinoma" OR "Oral Epithelial Dysplasia" OR "Oral Erythroplakia"',
  '"Salivary Gland Cancer" OR "Salivary Gland Carcinoma" OR "Osteoradionecrosis of the Jaw" OR "Radiation Induced Xerostomia"',
  '"Oral Lesion" OR "Oral Lesions" OR "Oral Mucosal Lesions" OR "Oral Lichen Planus" OR "Oral Lichenoid" OR "Oral Ulcer" OR "Oral Dysplasia" OR "Oral Precancer"',
  '"Oral Surgery" OR "Oral Surgical Procedures" OR "Oral and Maxillofacial Surgery" OR "Mandibular Reconstruction" OR "Glossectomy"',
  '"Xerostomia" OR "Radiation Mucositis" OR "Oral Mucositis" OR "Trismus" OR "Swallowing Disorders" OR "Dysphagia"'
];
const oralCondition=/\b(?:oral (?:mucosal? |cavity )?(?:lesions?|lichen(?: planus)?|lichenoid|ulcers?|ulceration|dysplasia|precancer\w*|premalignan\w*|submucous fibrosis|submucosal fibrosis|leukoplakia|stomatitis|erythroplakia)|lichen planus oral|oral (?:and maxillofacial )?(?:surgery|surgical procedures?)|mandibular reconstruction|glossectomy)\b/i;
const complication=/\b(?:xerostomia|dry mouth|hyposalivation|trismus|dysphagia|swallowing (?:disorders?|impairment|dysfunction)|(?:oral|radiation) mucositis)\b/i;
const context=/\b(?:head (?:and |& )?neck|HNSCC|SCCHN|oropharyn\w*|tongue cancer|oral (?:cancer|carcinoma|squamous|cavity)|radiotherapy|radiation induced)\b/i;
const site = /\b(?:head (?:and |& )?neck|oropharyn\w*|tonsil\w*|oral cavity|oral tongue|tongue|lip|oral|gingiv\w*|floor of (?:the )?mouth|buccal mucosa|salivary gland|palate)\b/i;
const malignancy = /\b(?:cancers?|carcinomas?|neoplasms?|malignan\w*|squamous cell tumou?rs?|scc)\b/i;
const specific = /\b(?:HNSCC|SCCHN|OPSCC|OSCC|oral (?:epithelial dysplasia|erythroplakia|leukoplakia|mucositis|potentially malignant disorders?)|osteoradionecrosis of (?:the )?jaw|radiation induced xerostomia)\b/i;
function relevant(condition) {
  const term=condition.replace(/[-,\/]+/g,' ').replace(/\s+/g,' ');
  return specific.test(term) || (site.test(term) && malignancy.test(term));
}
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
      const matches=conditions.some(relevant)||normalized.some(c=>oralCondition.test(c))||
        (normalized.some(c=>complication.test(c)) && context.test([...normalized,title.replace(/-/g,' ')].join(' ')));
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
