import React, {useState} from 'react';
import audit from './data/modelAudit.json';
import searchAudit from './data/researchAudit.json';
import FindingsPanel from './FindingsPanel';
import TermReader from './TermReader';
import TermReview from './TermReview';
import study from './data/groupedAudit.json';
import comparison from './data/developmentAudit.json';

function DevelopmentStudy(){
  const rows=Object.entries(comparison.results);
  const cohort=rows[0][1];
  return <section style={card}>
    <h2>Real-photo model comparison</h2>
    <p><a href="https://doi.org/10.6084/m9.figshare.31341790.v1">SMART-OM v1</a> · {cohort.images} original photographs from {cohort.groups} participant codes.
      Each method used the same {comparison.folds.length} development folds. All photos for a code stayed together.</p>
    <table style={{width:'100%',textAlign:'left'}}>
      <thead><tr><th>Method</th><th>Balanced accuracy</th><th>OPMD identified</th></tr></thead>
      <tbody>{rows.map(([name,row])=><tr key={name}><td>{name}</td>
        <td>{(100*row.balanced).toFixed(2)}%</td><td>{row.matrix[2][2]} / {row.classes[2]}</td></tr>)}</tbody>
    </table>
    <p>These are pooled development predictions. The annotations do not establish individual biopsy results. This comparison excludes cancer and cannot establish performance at a new hospital.</p>
  </section>
}

function VisionStudy(){
  const percent=value=>value==null?'Unavailable':(100*value).toFixed(1)+'%';
  return <section id="vision-study" style={card}>
    <h2>Participant-separated vision study</h2>
    <p>Research only. The trial uses its existing models. This {study.model} experiment cannot predict cancer.</p>
    <p>SMART-OM training used {study.train.images} images from {study.train.groups} participant codes.
      Model selection used {study.validation.groups} separate codes. We excluded {study.removed} images from groups with suspected cross-person duplicates.</p>
    {[['SMART-OM holdout',study.test],['CODE v1 exploratory check',study.code]].map(([name,row])=>row &&
      <div key={name}>
        <h3>{name}</h3>
        <p>{row.images} images from {row.groups} codes. Three-class balanced accuracy <strong>{percent(row.balanced)}</strong>. Overall three-class accuracy {percent(row.accuracy)}.</p>
        <p>Calling every image normal would score {percent(row.classes[0]/(row.images-row.classes[3]))} overall on the same three classes and miss every OPMD image. Overall accuracy alone can hide missed disease.</p>
        <table style={{width:'100%',textAlign:'left'}}>
          <thead><tr><th>Clinical label</th><th>Codes</th><th>Correct images</th></tr></thead>
          <tbody>{['Normal','Variation','Potentially malignant disorder (OPMD)'].map((label,i)=>
            <tr key={label}><td>{label}</td><td>{row.persons[i]}</td><td>{row.matrix[i][i]} / {row.classes[i]}</td></tr>)}</tbody>
        </table>
        {row.classes[3]>0 && <p>Excluded from both scores, {row.matrix[3][0]} of {row.classes[3]} cancer photos were classified as normal. Cancer photos carry a distinct source marker. The sample is too small for clinical conclusions.</p>}
      </div>)}
    <p>Balanced accuracy averages recall across the three labels. Codes can appear in several rows. The datasets share a research programme. Independent hospital validation remains outstanding.</p>
  </section>
}
import scores from './data/retrievalAudit.json';
import holdout from './data/holdoutAudit.json';
import challenge from './data/challengeAudit.json';
import {library,photos,populations,researchSearch,glossary} from '../knowledge/retrieved/index.js';
import ResearchCatalog,{Coverage} from './ResearchCatalog';
import {corpus} from '../knowledge/retrieve.js';

const pct = v => (v*100).toFixed(1)+'%';
const sum = row => row.reduce((a,b)=>a+b,0);
const card = {background:'white',padding:20,borderRadius:14,border:'1px solid #d7e4e7',marginBlock:16};
function Model({model,index}) {
  const correct = sum(model.matrix.map((row,i)=>row[i]));
  const withheld = sum(model.thresholdMatrix.map(row=>row[4]));
  const n = model.splits.test;
  return <section style={card}>
    <h2>{index ? 'Attached dataset classifier' : 'Offline classifier'}</h2>
    <strong style={{fontSize:28,color:'#9b431d'}}>{pct(model.balanced)} balanced accuracy</strong>
    <p>{correct} of {n} correct overall ({pct(correct/n)}). Balanced accuracy gives each of the four classes equal weight.</p>
    <p>The audit returned {n-withheld} labels and withheld {withheld} before camera quality checks.</p>
    <div style={{overflowX:'auto'}}><table style={{width:'100%',textAlign:'left'}}>
      <thead><tr><th>Folder label</th><th>Correct / total</th><th>Correct at cutoff</th><th>Withheld</th></tr></thead>
      <tbody>{model.matrix.map((row,i)=><tr key={i}>
        <td>{audit.labels[i].replaceAll('_',' ')}</td><td>{row[i]} / {sum(row)}</td>
        <td>{model.thresholdMatrix[i][i]}</td><td>{model.thresholdMatrix[i][4]}</td>
      </tr>)}</tbody>
    </table></div>
    <details><summary>Data mapping and model fingerprint</summary>
      <p>{model.manifest} · {model.rows} rows · {model.splits.train} training · {model.splits.valid} validation · {n} test · {model.splits.excluded || 0} excluded.</p>
      <p>{model.missing.patient} eligible rows lack a patient code. {model.missing.approval} lack recorded independent approval.</p>
      <p>Model SHA-256 · <code style={{overflowWrap:'anywhere'}}>{model.sha256}</code></p>
      {model.sources.map(([name,label,count])=><p key={name}>{name} → {label} ({count})</p>)}
    </details>
  </section>;
}
function Benchmark({data,title}) {
  return <p><b>{title}</b> · First result correct for {data.hit1}/{data.total} ({pct(data.hit1/data.total)}).
    {' '}Top five contained the expected card for {data.hit5}/{data.total}. Rejected {data.rejected}/{data.irrelevant} unrelated questions.</p>;
}
function ResearchLibrary() {
  const [semantic,setSemantic]=useState(false);
  const [query,setQuery] = useState(()=>new URLSearchParams(window.location.search).get('topic')?.slice(0,150)||'');
  const [kind,setKind] = useState('');
  const [limit,setLimit] = useState(20);
  const catalog=kind==='trial'||kind==='publication';
  const rows = catalog ? [] : researchSearch(query,kind,semantic);
  return <section style={card} id="research">
    <h2>Research library</h2>
    <TermReader/>
    <Coverage/>
    <details>
      <summary>English and Telugu source search results</summary>
      <p>Internal QA with paired translations. The same {searchAudit.records} records were searched with both methods. These counts measure whether the expected source was retrieved, not whether medical advice is correct.</p>
      <div style={{overflowX:'auto'}}><table style={{width:'100%',textAlign:'left'}}>
        <thead><tr><th>Question set</th><th>Search</th><th>Language</th><th>First</th><th>Top five</th><th>Unrelated rejected</th></tr></thead>
        <tbody>{searchAudit.results.map(r=><tr key={[r.split,r.name,r.lang].join('-')}>
          <td>{r.split==='blind'?'Held out':'Development'}</td>
          <td>{r.name==='previous'?'Standard':'Semantic'}</td><td>{r.lang==='te'?'Telugu':'English'}</td>
          <td>{r.top1}/{r.positive}</td><td>{r.top5}/{r.positive}</td><td>{r.rejected}/{r.negative}</td>
        </tr>)}</tbody>
      </table></div>
    </details>
    <p>{library.length} research records including {photos.length} teaching photos and {populations.length} population estimates. Telugu translations are drafts. Research summaries require clinical review.</p>
    <p>Research records describe their sources and access conditions. Inclusion does not verify an individual diagnosis.</p>
    <button type="button" style={{padding:10,marginRight:12}} onClick={()=>{setKind('term');setQuery('');setLimit(20);}}>Clinical glossary ({glossary.length})</button>
    {kind==='term' && <p>Look up one term or abbreviation at a time. Leave out patient information. Telugu keywords are drafts. A matching term does not establish whether a finding is present or absent.</p>}
    <label>Collection <select style={{padding:10,maxWidth:'100%'}} value={kind} onChange={e=>{setKind(e.target.value);setLimit(20);}}>
      <option value="term">Clinical glossary</option>
      {Object.entries({'':'All curated records',publication:'Research publications',trial:'Registered studies',estimates:'IARC 2024 estimates',guideline:'Guidelines',treatment:'Treatment evidence',thesis:'Theses',study:'Research summaries',burden:'Registry and burden',photo:'Teaching photographs',dataset:'Datasets',reference:'Bilingual summaries'}).map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select></label>
    <div style={{display:'flex',gap:6,flexWrap:'wrap',marginBlock:12}}>
      {['WHO','Philippines','China','South Korea','South Africa','India'].map(place=><button key={place} type="button" style={{background:'#e0f2fe',color:'#075985',padding:8,borderRadius:8}} onClick={()=>{setKind('');setQuery(place);setLimit(20);}}>{place}</button>)}
    </div>
    <label>Search sources, topics or datasets
      <input type="search" value={query} maxLength={150} onChange={e=>{setQuery(e.target.value);setLimit(20);}}
        style={{width:'100%',border:'1px solid #8caaaa',padding:12,borderRadius:8,margin:'8px 0'}} placeholder="Try MeMoSA, biopsy or పొగాకు"/>
    </label>
    {catalog ? <ResearchCatalog key={kind} type={kind} query={query}/> : <>
    <label style={{display:'block'}}><input type="checkbox" checked={semantic} onChange={e=>{setSemantic(e.target.checked);setLimit(20);}}/> Include related topics from publication titles (experimental)</label>
    <small aria-live="polite">{rows.length} matches</small>
    {rows.slice(0,limit).map(row=><details style={{borderBottom:'1px solid #d7e4e7',paddingBlock:10}} key={row.id}>
      <summary style={{cursor:'pointer'}}>{row.id} · {row.title}{row.country && row.kind!=='estimates' ? ' · '+row.country : ''}</summary>
      <small>{[row.kind,row.year,row.status].filter(Boolean).join(' · ')}</small>
      <p>{row.en || row.summary}</p>
      {row.kind==='term' && <p>Search terms · {row.aliases}</p>}
      {row.kind==='term' && <TermReview term={row}/>}
      {row.clinicalUse===false && <strong>Research only. Excluded from clinical use.</strong>}
      {row.te && <><p lang="te">{row.te}</p><small>{row.teStatus} · {row.relatedIds.join(', ')}</small></>}
      {row.access && <><p>{row.access}</p><p>{row.limitations}</p></>}
      {row.kind==='photo' && row.path && <p><a href={'/api/library/photo/'+row.id} target="_blank" rel="noopener noreferrer">View local clinical photograph</a> · {row.credit}</p>}
      <p><a href={row.url} target="_blank" rel="noopener noreferrer">Open {row.source || row.kind} source ↗</a></p>
    </details>)}
    {rows.length>limit && <button onClick={()=>setLimit(limit+30)}>Show more records</button>}
    </>}
  </section>;
}
export default function ModelAudit() {
  return <main style={{maxWidth:930,margin:'auto',padding:'24px 14px',lineHeight:1.6,color:'#16354b',overflowWrap:'anywhere'}}>
    <a href="/">← Trial home</a>
    <h1>Model and knowledge audit</h1>
    <p>Research only · Dictionary v{audit.version} · {corpus.length} dictionary entries · <a href="#research">Browse research</a></p>
    <FindingsPanel/>
    <DevelopmentStudy/>
    <VisionStudy/>
    <p>The existing classifiers use folder labels. Independent patient-level performance and Gemini accuracy remain unknown.</p>
    <section style={card}>
      <h2>English and Telugu retrieval</h2>
      <Benchmark data={challenge} title="Fresh internal QA questions"/>
      <Benchmark data={scores} title="Development questions"/>
      <Benchmark data={holdout} title="Reused tuning questions"/>
      <p>This checks whether search found the intended dictionary card. It does not measure the correctness of answers or diagnoses.</p>
    </section>
    <ResearchLibrary/>
    {audit.models.map((m,i)=><Model key={i} index={i} model={m}/>)}
    <p>The app also supports low-risk OPMD and indeterminate reports. Neither is a trained output of these four-class models. Withheld results need review.</p>
  </main>;
}
