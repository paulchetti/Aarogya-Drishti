import React, { useState } from 'react';
import { reviewEvidence } from '../../../shared/reviewEvidence.js';

function Findings({ title, items, warning }) {
  if (!items.length) return null;
  return <div style={{padding:12, borderRadius:8, background:warning ? '#fff7e6' : '#eff6f6', color:warning ? '#783609' : '#124a46'}}>
    <strong>{title}</strong>
    <ul style={{paddingInlineStart:20, margin:'6px 0 0'}}>
      {items.map((text,index) => <li key={index}>{text}</li>)}
    </ul>
  </div>;
}

export default function EvidenceReview({history = {}, report, intake, triage, language}) {
  const [query, setQuery] = useState('');
  const te = language === 'te';
  const result = reviewEvidence({query:query.trim(), report, history, intake, triage});
  return <section aria-label="Local evidence review" style={{
    marginBlock:16, padding:16, borderRadius:12, border:'1px solid #c0d7d5', background:'#fff',
    color:'#163939', lineHeight:1.5, overflowWrap:'anywhere', fontSize:14
  }}>
    <h3 style={{margin:0}}>{te ? 'స్థానిక ఆధారాల సమీక్ష' : 'Local evidence review'}</h3>
    <p>{te ? 'పరీక్ష కోసం కల్పిత వివరాలు మాత్రమే ఉపయోగించండి. వైద్య సమీక్ష అవసరం.' :
      'Use synthetic cases only. This comparison runs on this device. Do not use these unvalidated rules for care decisions. Ask a clinician to review the original findings.'}</p>
    <label style={{display:'grid',gap:6}}>
      {te ? 'స్థానిక ఆధారాలను వెతకండి' : 'Ask about the findings'}
      <input type="search" autoComplete="off" maxLength={300}
        placeholder={te ? 'ఉదా. తెల్ల మచ్చ' : 'For example, white patch and tobacco history'}
        style={{width:'100%',minWidth:0,boxSizing:'border-box',padding:10,border:'1px solid #9bbab7',borderRadius:8}}
        value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}/>
    </label>
    <p role="status">{result.summary}</p>
    {import.meta.env.VITE_SYNTHETIC_TRIAL === '1' &&
      <a href="/model-audit#research" target="_blank" rel="noopener noreferrer">Search WHO guidance, country data, theses and registered studies</a>}
    <div style={{display:'grid',gap:8}}>
      <Findings warning title={te ? 'విభేదాలు మరియు ఇతర వివరణలు' : 'Conflicts and competing interpretations'} items={result.conflicts}/>
      <Findings title={te ? 'తనిఖీ చేయవలసినవి' : 'What needs checking'} items={result.gaps}/>
      <Findings title={te ? 'ఏకీభవించే అంశాలు' : 'Where the findings agree'} items={result.agreements}/>
    </div>
    <h4 style={{marginBottom:4}}>{te ? 'స్థానిక మూలాలు' : 'Retrieved sources'}</h4>
    {result.evidence.length ? <>
      <small>{te ? 'వరుస క్రమం శోధనకు సంబంధించినది. ఇది వ్యాధి సంభావ్యత కాదు.' :
        'Rank reflects relevance to the search. It gives no estimate of disease probability or model accuracy.'}</small>
      <ol style={{paddingInlineStart:22,marginBottom:0}}>
        {result.evidence.map(({id,text,source,en,te:translated,version,url,kind,teStatus}) => <li key={id} style={{marginTop:10}}>
          {(te && translated) || en || text}
          <small style={{display:'block',color:'#435e68'}}>
            {kind === 'reference' ? (te ? teStatus+' · ' : 'Research summary · ') : <>Local dictionary v{version} · </>}{id} · {url?.startsWith('https://')
              ? <a href={url} target="_blank" rel="noopener noreferrer">{source}</a> : source}
          </small>
        </li>)}
      </ol>
    </> : <p>{te ? 'స్థానిక ఆధారాలు లభించలేదు.' : 'No local evidence matched. Missing evidence cannot exclude a finding.'}</p>}
  </section>;
}
