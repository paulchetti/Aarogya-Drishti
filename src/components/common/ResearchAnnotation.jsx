import FieldResearch from './FieldResearch';
import {ResearchHistory} from './PipelineEvidence';
import Outline from './Outline';
import {features,outlineMask} from '../../../shared/oralVision';
import React, {useEffect, useRef, useState} from 'react';
import {dictionary,classes} from '../../../aarogya-drishti-ai/src/dictionary.ts';
import {screenOnDevice} from '../../services/offlineOral';
import OfflineOralReport from './OfflineOralReport';

export default function ResearchAnnotation() {
  const [file,setFile] = useState(null);
  const revision = useRef(0);
  return <section style={{marginTop:32,borderTop:'1px solid #a4bdbd'}}>
    <h2>Local research review</h2>
    <p>Use coded identifiers only. The image stays in this tab. Exported annotations and printed reports are sensitive. Store them securely.</p>
    <label>Choose a de-identified photo <input type="file" accept="image/jpeg,image/png,image/webp"
      onChange={e=>{revision.current++;setFile(e.target.files[0] || null);}}/></label>
    {file && <Editor key={revision.current} file={file}/>}
  </section>;
}

function Editor({file}) {
  const [url,setUrl] = useState('');
  const [fields,set] = useState({});
  const [points,mark] = useState([]);
  const [result,show] = useState(null);
  const [status,message] = useState('');
  useEffect(()=>{
    const src = URL.createObjectURL(file);
    setUrl(src);
    return ()=>URL.revokeObjectURL(src);
  },[file]);
  const bind = key=>({value:fields[key] || '',onChange:e=>set({...fields,[key]:e.target.value,checked:false})});
  const [confirmed,confirm] = useState(false);
  async function analyze() {
    message('Running locally…');
    try {
      const data = await screenOnDevice(url,[],'',{confirmed,outline:points});
      show(data);
      message(data.experimentalLabel ? 'Local inference complete. Research output is separate from reviewer findings.' : 'Classifier did not run. See the stage details below.');
    } catch(error) { message(error.message); }
  }
  async function save(event) {
    event.preventDefault();
    if (points.length && !outlineMask(points)) return message('Finish a non-empty outline or clear it.');
    try {
      const digest = await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
      const sha256 = Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
      const record = {...fields,sha256,outline:points,oralConfirmed:confirmed,version:2,source:'manual research annotation',createdAt:new Date().toISOString()};
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));
      a.download = sha256+'.json';
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    } catch(error) {message('Export failed. '+error.message);}
  }
  return <>
    {typeof __ORAL_ASSETS__ !== 'undefined' && __ORAL_ASSETS__.field && <FieldResearch url={url}/>}
    <label style={{display:'block'}}><input type="checkbox" checked={confirmed} disabled={status==='Running locally…'}
      onChange={e=>{confirm(e.target.checked);show(null);message('');}}/> I verified this is an oral cavity photograph</label>
    {url && <Outline url={url} points={points} disabled={status==='Running locally…'}
      mask={result?.vision?.maskSource==='model' ? result.vision.mask : null}
      onChange={next=>{mark(next);show(null);message('');}}/>}
    <form onSubmit={save} style={{display:'grid',gap:12,margin:'20px 0'}}>
      <strong>Reviewer-entered findings · No automated diagnosis</strong>
      <label>Coded patient ID <input required pattern="[A-Za-z0-9_]{1,48}" {...bind('patient_id')}/></label>
      <label>Reviewer code <input required pattern="[A-Za-z0-9_]{1,48}" {...bind('reviewer')}/></label>
      <label>Site <select required {...bind('site')}><option value="">Select</option>
        {dictionary.sub_sites.map(s=><option key={s.id} value={s.en}>{s.en}</option>)}</select></label>
      <fieldset><legend>Visible features for model training</legend>
        {features.map((name,i)=><label style={{display:'block'}} key={name}>{name} <select {...bind('feature'+i)}>
          <option value="">Unassessed</option><option value="1">Present</option><option value="0">Absent</option>
        </select></label>)}
      </fieldset>
      <ResearchHistory fields={fields} set={set}/>
      <label>Reference label <select required {...bind('label')}><option value="">Select</option>
        {['INDETERMINATE','NORMAL','BENIGN','OPMD_HIGH_RISK','SUSPICIOUS_MALIGNANCY'].filter(c=>classes.includes(c)).map(c=><option key={c}>{c}</option>)}</select></label>
      <label>Evidence <select required {...bind('evidence')}><option value="">Select</option>
        <option>Image review only</option><option>Clinical examination</option><option>Histopathology</option></select></label>
      {['history','observations','differentials','biopsy plan'].map(k=><label key={k}>Reviewer {k} <textarea maxLength={500} {...bind(k)}/></label>)}
      <label>Measured dimensions in mm, if known <input placeholder="length x width" pattern="[0-9]+([.][0-9]+)? x [0-9]+([.][0-9]+)?" {...bind('dimensions')}/></label>
      <label><input type="checkbox" required/> I have authorization to annotate and export this image’s coded findings.</label>
      <button>Export reviewer annotation (JSON)</button>
    </form>
    <button type="button" onClick={analyze} disabled={!url || (!confirmed && !(typeof __ORAL_ASSETS__ !== 'undefined' && __ORAL_ASSETS__.gate)) || (points.length>0 && !outlineMask(points)) || status==='Running locally…'}>Run local research model</button>
    <p role="status">{status}</p>
    {result && <OfflineOralReport vision={result.vision} report={result.report} experimentalLabel={result.experimentalLabel} review={fields}/>}
  </>;
}
