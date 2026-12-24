import React,{useState} from 'react';
import {extractMentions} from '../knowledge/mentions';
import {glossary} from '../knowledge/retrieved/index';

export default function TermReader(){
  const [text,setText]=useState('');
  const rows=extractMentions(text);
  return <details onToggle={e=>{if(!e.currentTarget.open)setText('');}}>
    <summary>Check terms in a clinical description</summary>
    <p>Use de-identified text only. This draft English and Telugu tool runs in your browser. It can miss terms and misread negation. Check every phrase against the report. No diagnosis is inferred.</p>
    <textarea aria-label="De-identified clinical description" rows={4} maxLength={3000} style={{width:'100%'}}
      spellCheck={false} autoComplete="off" value={text} onChange={e=>setText(e.target.value)}/>
    <button type="button" onClick={()=>setText('')}>Clear description</button>
    {text && !rows.length && <p>No recognized terms. This does not exclude a finding.</p>}
    {rows.map(({id,phrase,clause,status},i)=>{
      const term=glossary.find(r=>r.id===id);
      return <div key={i} style={{borderBottom:'1px solid #ddd',paddingBlock:10}}>
        <strong>{phrase} · {status}</strong><div>{clause}</div>
        {term && <><a target="_blank" rel="noreferrer" href={term.url}>{term.title}</a> · {term.limitations}</>}
      </div>;
    })}
  </details>;
}
