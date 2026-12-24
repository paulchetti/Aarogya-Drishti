import React,{useState,useRef} from 'react';
import {screenOnDevice} from './services/offlineOral';
import PhotoCrop from './components/common/PhotoCrop';
import OfflineOralReport from './components/common/OfflineOralReport';

const samples={buccal:'Buccal view',tongue:'Tongue view',normal:'Oral mucosa view'};
const choices={ulcer:'Ulcer',white_patch:'White patch',red_patch:'Red patch',trismus:'Limited mouth opening',neckLump:'Neck lump',swallowingDifficulty:'Difficulty swallowing'};
export default function ScanCheck(){
  const [view,setView]=useState('buccal');
  const [crop,setCrop]=useState('');
  const [symptoms,setSymptoms]=useState([]);
  const [result,setResult]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [language,setLanguage]=useState('en');
  const version=useRef(0);
  const source='/samples/sample_'+view+'.jpg';
  function invalidate(){
    version.current++;
    setResult(null);setError('');setBusy(false);
  }
  async function run(){
    invalidate();
    const id=version.current;
    setBusy(true);
    try{
      const next=await screenOnDevice(crop||source,symptoms,'',{confirmed:true});
      if(version.current===id)setResult(next);
    }catch(e){
      if(version.current===id)setError(e.message);
    }finally{
      if(version.current===id)setBusy(false);
    }
  }
  return <main style={{maxWidth:820,margin:'auto',padding:'18px 16px 50px',color:'#15364a',lineHeight:1.55}}>
    <style>{'.scan-controls button,.scan-controls select{padding:10px 14px;border-radius:9px;border:1px solid #89a7af;margin:4px;background:white;color:#143e50}.scan-controls label{display:inline-block;padding:6px}.scan-controls input{margin-right:6px}'}</style>
    <a href="/">Trial home</a> · <a href="/camera-check">Camera check</a> · <a href="/model-audit#research">Research library</a>
    <h1>Oral scan rehearsal</h1>
    <p>Test the on-device workflow using a bundled photo. This page checks image quality and retrieves references. It does not diagnose disease, upload images, create patient records or contact a cloud model.</p>
    <div className="scan-controls">
      <h2>1. Select the image area</h2>
      <label>Sample view <select value={view} onChange={e=>{invalidate();setCrop('');setSymptoms([]);setView(e.target.value);}}>
        {Object.entries(samples).map(([v,label])=><option value={v} key={v}>{label}</option>)}
      </select></label>
      <img alt={samples[view]} src={crop||source} style={{width:'100%',maxHeight:280,display:'block',objectFit:'contain',background:'#102c35',borderRadius:12}}/>
      <strong>{crop?'Selected area':'Full frame'}</strong>
      <PhotoCrop key={view} source={source} current={crop||source} onChange={next=>{invalidate();setCrop(next===source?'':next);}}/>
      <h2>2. Select reported symptoms</h2>
      <p>Optional test inputs. These are separate from the photo.</p>
      {Object.entries(choices).map(([key,label])=><label key={key}><input type="checkbox" checked={symptoms.includes(key)}
        onChange={e=>{invalidate();setSymptoms(e.target.checked?[...symptoms,key]:symptoms.filter(x=>x!==key));}}/>{label}</label>)}
      <h2>3. Check the report</h2>
      <label>Report language <select value={language} onChange={e=>setLanguage(e.target.value)}><option value="en">English</option><option value="te">తెలుగు</option></select></label>
      <button style={{background:'#07675e',color:'white'}} onClick={run} disabled={busy}>{busy?'Checking…':'Run on device only'}</button>
      <button onClick={()=>{invalidate();setCrop('');setSymptoms([]);setView('buccal');setLanguage('en');}}>Reset test</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {result && <><p role="status">Checked {crop?'selected area':'full frame'} · {result.report.quality.width} × {result.report.quality.height} px</p>
      <OfflineOralReport sample report={result.report} language={language} vision={result.vision}/></>}
  </main>;
}
