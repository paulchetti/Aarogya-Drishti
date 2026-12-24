import React,{useEffect,useState} from 'react';
import topics from '../knowledge/topics.json';

const control={padding:10,borderRadius:8,border:'1px solid #8caaaa',background:'white',color:'#16354b',maxWidth:'100%'};
export function Coverage(){
  const [stats,setStats]=useState(null);
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/library/coverage',{signal:controller.signal})
      .then(r=>r.ok?r.json():null)
      .then(data=>{
        if(!controller.signal.aborted && data?.literature?.date && data?.trials?.date) setStats(data);
      }).catch(()=>{});
    return ()=>controller.abort();
  },[]);
  if(!stats)return null;
  return <p><b>{stats.literature.records.toLocaleString('en-US')}</b> publication citations indexed through {stats.literature.date}.
    {' '}<b>{stats.trials.records.toLocaleString('en-US')}</b> trial records indexed through {stats.trials.date}, including {stats.trials.posted} with posted results.
    {' '}Trial topics include dental health and head and neck research. {stats.trials.oncology.toLocaleString('en-US')} trial titles or conditions mention cancer or precancer keywords. Catalogs may overlap.
    {' '}The semantic index contains {Object.keys(topics.vectors).length.toLocaleString('en-US')} vocabulary vectors including {topics.phrases.toLocaleString('en-US')} two-word phrases from {topics.titles.toLocaleString('en-US')} publication titles.</p>;
}
const statuses=['RECRUITING','NOT_YET_RECRUITING','ACTIVE_NOT_RECRUITING','ENROLLING_BY_INVITATION','COMPLETED','TERMINATED','SUSPENDED','WITHDRAWN','AVAILABLE','UNKNOWN'];
export default function ResearchCatalog({type,query}) {
  const trials=type==='trial';
  const [status,setStatus]=useState('');
  const [collection,setCollection]=useState('');
  const [posted,setPosted]=useState(false);
  const [oncology,setOncology]=useState(false);
  const [offset,setOffset]=useState(0);
  const [data,setData]=useState(null);
  const [error,setError]=useState(false);
  useEffect(()=>{setOffset(0);},[status,posted,query,collection,oncology]);
  useEffect(()=>{
    const controller=new AbortController();
    setError(false);
    setData(null);
    const timer=setTimeout(async()=>{
      try {
        const params=new URLSearchParams({type,q:query,status,collection,oncology:oncology?'1':'0',posted:posted?'1':'0',offset:String(offset)});
        const response=await fetch('/api/library/search?'+params,{signal:controller.signal});
        if (!response.ok) throw Error();
        const result=await response.json();
        if(!controller.signal.aborted) setData(result);
      } catch {if(!controller.signal.aborted) setError(true);}
    },200);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[type,query,status,posted,offset,collection,oncology]);
  const pages=data && data.count>20 && <div style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'}}>
    <button style={control} disabled={!offset} onClick={()=>setOffset(offset-20)}>Previous</button>
    <span>{offset+1}–{offset+data.rows.length} of {data.count}</span>
    <button style={control} disabled={offset+20>=data.count} onClick={()=>setOffset(offset+20)}>Next</button>
  </div>;
  return <section>
    {!trials && <label>Import group <select style={control} value={collection} onChange={e=>setCollection(e.target.value)}>
      <option value="">All publications</option>
      <option value="original">Earlier research collection</option>
      <option value="oral">Oral neoplasm subject searches</option>
      <option value="site">Anatomical sites, oral lesions and rehabilitation</option>
      <option value="neck">Broader head and neck cancer</option>
    </select></label>}
    {trials ? <>
      <p>Source · <a href="https://clinicaltrials.gov/">ClinicalTrials.gov, US National Library of Medicine</a>. Check each live record for changes. Registration or completion does not establish benefit.</p>
      <label>Study status <select style={control} value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="">All statuses</option>
        {statuses.map(value=><option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}
      </select></label>{' '}
      <label><input type="checkbox" checked={posted} onChange={e=>setPosted(e.target.checked)}/> Results posted</label>
      <label><input type="checkbox" checked={oncology} onChange={e=>setOncology(e.target.checked)}/> Cancer or precancer keywords</label>
    </> : <p>Source · <a href="https://europepmc.org/">Europe PMC</a>. Search titles, journals, dates, PMIDs or DOIs. These are citations, not reviewed clinical findings. A location search matches words in the record.</p>}
    <p role="status">{error?'Search unavailable.':!data?'Searching…':!data.total?'Catalog not mounted.':
      data.count+' matches in '+data.total.toLocaleString('en-US')+' records · Snapshot '+data.date+' UTC'}</p>
    {pages}
    {data?.rows.map(row=><article key={row.id} style={{borderTop:'1px solid #d7e4e7',paddingBlock:12}}>
      <small>{row.id} · {row.year||'Year unspecified'} · {row.journal || row.status?.replaceAll('_',' ')}</small>
      {!trials && /\b(retract(?:ed|ion)|withdrawn|erratum|corrigendum|correction to|expression of concern)\b/i.test(row.title) &&
        <p><strong>Check the publication status.</strong> The title mentions a possible withdrawal, correction or related notice.</p>}
      <div><a href={row.url} target="_blank" rel="noopener noreferrer">{row.title}</a></div>
      {trials && <small>{row.country||'Location unspecified'} · Last update {row.updated||'unknown'} · {row.resultsPosted?'Results posted':'No results flagged in snapshot'}</small>}
    </article>)}
    {pages}
  </section>;
}
