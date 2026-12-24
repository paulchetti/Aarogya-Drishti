// Public bibliographic metadata only. No participant records, abstracts or full text.
import {writeFileSync,renameSync,readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const date = new Date().toISOString().slice(0,10);
async function read(base,params) {
  for(let n=0;n<3;n++) {
    try {
      const r=await fetch(base+'?'+new URLSearchParams(params),{signal:AbortSignal.timeout(45000)});
      if(!r.ok) throw Error('Reference service returned '+r.status);
      return await r.json();
    } catch(err) {
      if(n===2) throw err;
      await delay(4000*(n+1));
    }
  }
}
const clean = s=>String(s??'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
function save(name,rows,queries) {
  const path='/export/'+name+'.jsonl';
  if(!rows.size) throw Error('No records');
  writeFileSync(path+'.tmp',[...rows.values()].map(x=>JSON.stringify(x)).join('\n')+'\n');
  renameSync(path+'.tmp',path);
  writeFileSync('/export/'+name+'.meta.json',JSON.stringify({date,queries,records:rows.size},null,2)+'\n');
  console.log(name,rows.size);
}
async function trials() {
  const rows=new Map(),queries=[];
  for(const query of ['"Oral Cancer"','"Oral Cavity Cancer"','"Mouth Neoplasms"','"Oral Squamous Cell Carcinoma"','"Oral Leukoplakia"','"Oral Submucous Fibrosis"','"Oral Mucositis"','"Oral Lichen Planus"','"Oral Potentially Malignant Disorders"','"Tongue Cancer"','"Dental Caries"','"Periodontitis"']) {
    let token;
    const info={query,downloaded:0};
    do {
      const r=await read('https://clinicaltrials.gov/api/v2/studies',{
        'query.cond':query,fields:'NCTId,BriefTitle,Condition,OverallStatus,StartDate,LastUpdatePostDate,PrimaryCompletionDate,StudyType,LocationCountry,HasResults',
        pageSize:500,countTotal:true,...(token?{pageToken:token}:{})});
      info.total=r.totalCount??info.total;
      for(const item of r.studies) {
        const p=item.protocolSection,id=p.identificationModule.nctId,s=p.statusModule;
        const title=clean(p.identificationModule.briefTitle);
        if(!/^NCT\d+$/.test(id)||!title) continue;
        const country=[...new Set((p.contactsLocationsModule?.locations||[]).map(l=>l.country).filter(Boolean))].join(', ');
        const conditions=p.conditionsModule?.conditions||[];
        const topic=[title,...conditions].join(' ');
        if(!/\b(oral cavity|oral (?:cancer|squamous|lesion|mucos|submuc|lichen|leukoplakia|potentially|carcinoma|neoplasm|dysplasia)|tongue|mouth (?:cancer|neoplasm)|buccal|oscc|opmd|periodontitis|dental caries|gingival cancer)\b|oral (?:mucos|submuc)/i.test(topic)) continue;
        rows.set(id,{id,kind:'trial',title,country,conditions,status:s.overallStatus,year:s.startDateStruct?.date?.slice(0,4),
          updated:s.lastUpdatePostDateStruct?.date,primaryCompletion:s.primaryCompletionDateStruct?.date,
          studyType:p.designModule?.studyType,resultsPosted:item.hasResults,
          url:'https://clinicaltrials.gov/study/'+id});
      }
      info.downloaded+=r.studies.length;
      token=r.nextPageToken;
      await delay(400);
    } while(token);
    queries.push(info);
    console.log(info);
  }
  save('trials',rows,queries);
}
async function publications() {
  const rows=new Map(),queries=[];
  const regional=['Philippines','South Africa','Korea','China','India','Bangladesh','Sri Lanka','Papua New Guinea','Taiwan','Japan','Pakistan','Brazil'];
  const expand=process.argv[2]==='expand';
  const clinical=expand||process.argv[2]==='clinical';
  const supplement=clinical||process.argv[2]==='regional';
  if(supplement){
    for(const line of readFileSync('/export/literature.jsonl','utf8').trim().split('\n')){
      const row=JSON.parse(line);
      rows.set(row.id.slice(4),row);
    }
    queries.push(...JSON.parse(readFileSync('/export/literature.meta.json','utf8')).queries);
  }
  const topics=supplement?[]:['oral cancer','oral squamous cell carcinoma','oral potentially malignant disorders','oral submucous fibrosis','oral leukoplakia','oral mucositis'];
  const clinicalQueries=[
    '(TITLE:"oral epithelial dysplasia" OR TITLE:"oral erythroplakia" OR TITLE:"oral verrucous carcinoma" OR TITLE:"oral dysplasia" OR TITLE:"proliferative verrucous leukoplakia")',
    '(TITLE:"tongue cancer" OR TITLE:"tongue squamous cell carcinoma" OR TITLE:"buccal mucosa carcinoma" OR TITLE:"oral cavity carcinoma")',
    '(TITLE:oral OR TITLE:tongue OR TITLE:OSCC) AND (TITLE:"depth of invasion" OR TITLE:"perineural invasion" OR TITLE:"lymphovascular invasion" OR TITLE:"extranodal extension" OR TITLE:"surgical margins")',
    '(TITLE:"oral lesions" OR TITLE:"oral mucosal lesions") AND (TITLE:diagnosis OR TITLE:biopsy OR TITLE:screening OR TITLE:classification OR TITLE:photographs)'
  ];
  const extended=[
    'EXT_ID:33877855',
    '(TITLE:"head and neck squamous cell carcinoma" OR TITLE:"head and neck squamous cell carcinomas") AND FIRST_PDATE:[2020-01-01 TO '+date+']',
    '(TITLE:"head and neck cancer" OR TITLE:"head and neck cancers") AND (TITLE_ABS:oral OR TITLE_ABS:mouth OR TITLE_ABS:tongue OR TITLE_ABS:mucositis OR TITLE_ABS:xerostomia OR TITLE_ABS:dysphagia)',
    '(TITLE:"oral cavity" OR TITLE:"oral tongue" OR TITLE:"buccal mucosa") AND (TITLE_ABS:carcinoma OR TITLE_ABS:cancer OR TITLE_ABS:neoplasm)',
    '(TITLE:"oral lichen planus" OR TITLE:"oral lichenoid" OR TITLE:"oral precancer" OR TITLE:"oral premalignant")',
    '(TITLE:"oral carcinoma" OR TITLE:"mouth cancer" OR TITLE:"oral cavity cancer" OR TITLE:"cancer of the tongue" OR TITLE:"carcinoma of the tongue" OR TITLE:"lip cancer")',
    '(TITLE:"oral neoplasms" OR TITLE:"oral malignancies" OR TITLE:"gingival carcinoma" OR TITLE:"oral melanoma" OR TITLE:"oral mucosal melanoma" OR TITLE:"oral mucosal lesions")',
    ...Array.from({length:40},(_,i)=>'(TITLE_ABS:"oral squamous cell carcinoma" OR TITLE_ABS:"oral cancer" OR TITLE_ABS:"oral cavity cancer") AND PUB_YEAR:'+(Number(date.slice(0,4))-i))
  ];
  for(const topic of expand?extended:clinical?clinicalQueries:[...topics,...regional]) {
    if(expand && rows.size>=50000)break;
    const pattern=clinical?topic:regional.includes(topic) ? 'TITLE:"'+topic+'" AND (TITLE:"oral health" OR TITLE:"dental caries" OR TITLE:"periodontal disease" OR TITLE:"oral lesions" OR TITLE:"mouth cancer")' : 'TITLE:"'+topic+'"';
    const query=pattern+' AND SRC:MED AND FIRST_PDATE:[1900-01-01 TO '+date+']';
    if(queries.some(v=>v.query===query)) continue;
    let cursor='*';
    const info={query,downloaded:0};
    do {
      const r=await read('https://www.ebi.ac.uk/europepmc/webservices/rest/search',{query,format:'json',pageSize:1000,cursorMark:cursor});
      info.total=r.hitCount;
      const list=r.resultList.result;
      if(!list.length) break;
      for(const entry of list) {
        const title=clean(entry.title);
        if(!title || !/^\d+$/.test(entry.id)) continue;
        rows.set(entry.id,{id:'PMID'+entry.id,kind:'publication',title,year:entry.pubYear,journal:entry.journalTitle,
          doi:entry.doi,url:'https://pubmed.ncbi.nlm.nih.gov/'+entry.id+'/'});
      }
      info.downloaded+=list.length;
      if(!r.nextCursorMark || cursor===r.nextCursorMark) break;
      cursor=r.nextCursorMark;
      await delay(400);
    } while(info.downloaded<info.total);
    queries.push(info);
    console.log(info);
    if(rows.size) save('literature',rows,queries);
  }
}
if(process.argv[2]==='trials') await trials();
else await publications();
