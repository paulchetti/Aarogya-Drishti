import React from 'react';
import {ORAL_SCREENING_CLASSIFICATIONS} from '../../../shared/oralScreening.js';
import {extractMentions} from '../../../knowledge/mentions';
import {evidence,glossary} from '../../../knowledge/retrieved/index';
import {dictionary} from '../../../aarogya-drishti-ai/src/dictionary.ts';

// Never send scan text to a search endpoint. Links carry only curated IDs.
export function scanReferences(report,offline){
  if(!report)return {blocked:true};
  const q=report.quality;
  if(offline && (report.dictionaryVersion!==dictionary.version || !q || q.issue ||
    ![q.brightness,q.glare,q.detail].every(Number.isFinite)))return {blocked:true};
  if(!offline && (report.isOralCavityImage!==true || report.imageQuality!=='ADEQUATE' ||
    !ORAL_SCREENING_CLASSIFICATIONS.includes(report.classification) || report.classification==='INDETERMINATE'))return {blocked:true};
  const ids=new Set(offline && Array.isArray(report.cards)?report.cards:[]);
  const cards=dictionary.qa_knowledge_base.filter(c=>ids.has(c.id));
  const sources=evidence.filter(r=>r.relatedIds.some(id=>cards.some(c=>c.id===id)));
  const terms=[];
  if(!offline){
    const fields=[['Observation',report.clinicalObservation||report.clinicalCaseDescription],
      ['Impression',report.clinicalImpression]];
    for(const [field,text] of fields){
      if(typeof text!=='string')continue;
      for(const {id,phrase,status} of extractMentions(text)){
        const entry=glossary.find(r=>r.id===id);
        if(entry && !terms.some(t=>t.id===id&&t.status===status&&t.field===field))
          terms.push({id,phrase,status,field,entry});
      }
    }
  }
  return {sources,terms};
}

export default function ScanReferences({report,offline=false,te=false}){
  const refs=scanReferences(report,offline);
  return <section aria-label="Scan references" data-no-print="true" style={{marginBlock:14,border:'1px solid #b8d6da',padding:16,borderRadius:12,background:'#f6fbfc',color:'#16394a',lineHeight:1.6}}>
    <h3 style={{marginTop:0}}>{te?'స్థానిక ఆధారాలు':'Scan references'}</h3>
    {refs.blocked ? <p>{te?'ఈ నివేదికకు ఆధారాలు చూపలేము. వైద్య సమీక్ష అవసరం.':'References withheld. Check image quality, report completeness and dictionary version before review.'}</p> : <>
      <p>{offline
        ? (te?'ఫోటో తనిఖీ మరియు నమోదు చేసిన లక్షణాల ఆధారంగా ఎంపిక చేసిన సమాచారం.':'Sources match the photo-check topic and selected intake symptoms. The image did not establish those symptoms.')
        : 'These terms occur in the model draft. Check the original wording, including negation, before interpreting a match.'}</p>
      {refs.sources.map(s=><details key={s.id}>
        <summary>{s.title} · {s.source}</summary>
        <p>{te&&s.te?s.te:s.en}</p>
        {te&&s.te && <small>{s.teStatus}</small>}
        <p><a href={s.url} target="_blank" rel="noreferrer">Open source · {s.id}</a></p>
      </details>)}
      {refs.terms.map(({id,phrase,status,field,entry})=><details key={id+field+status}>
        <summary>{field} · {phrase} · {status}</summary>
        <p>{entry.title} · {entry.summary}</p><p>{entry.limitations}</p>
        <a href={entry.url} target="_blank" rel="noreferrer">Definition source · {id}</a>
      </details>)}
      {!refs.sources.length&&!refs.terms.length&&<p>No matching reference. This does not exclude a finding.</p>}
      <small>{te?'ఇది నిర్ధారణ కాదు. వైద్య సమీక్ష అవసరం.':'For clinician review only. References do not confirm a diagnosis or change referral priority.'}</small>
    </>}
    <div><a href="/model-audit#research" target="_blank" rel="noreferrer">Explore the research library</a></div>
  </section>;
}
