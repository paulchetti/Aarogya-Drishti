import VisionChecklist from './VisionChecklist';
import React, {useEffect, useRef, useState} from 'react';
import {runScreeningDescription, screeningModel, desktopVision} from '../../services/screeningMedGemma';

export default function ScreeningMedGemma({image, report, expectedSite, sample, language, auto = false}) {
  const te = language === 'te';
  const [check,setCheck] = useState(0);
  const [phase,setPhase] = useState('checking');
  const [approved,setApproved] = useState(auto);
  const started = useRef(false);
  const [text,setText] = useState('');
  const [seconds,setSeconds] = useState(0);
  const current = useRef(null);
  const busy = phase === 'loading' || phase === 'describing';

  useEffect(() => {
    if (phase === 'ready' && (auto || sample) && !started.current) {
      started.current = true;
      analyze();
    }
  }, [phase, auto, sample]);

  useEffect(() => {
    let active = true;
    screeningModel().then(() => {
      if (active) setPhase('ready');
    }).catch(error => {
      if (!active) return;
      setPhase('unavailable');
      setText(error.message);
    });
    return () => {
      active = false;
      current.current?.abort();
    };
  }, [check]);

  useEffect(() => {
    if (!busy) return;
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now()-start)/1000)),1000);
    return () => clearInterval(timer);
  }, [busy]);

  function reset() {
    current.current?.abort();
    current.current = null;
    setText('');
    setPhase('ready');
  }

  async function analyze() {
    if (current.current || (!sample && !approved)) return;
    const job = new AbortController();
    current.current = job;
    setText('');
    setSeconds(0);
    setPhase('loading');
    try {
      const result = await runScreeningDescription(image,job.signal,next => {
        if (!job.signal.aborted) setPhase(next);
      });
      if (job.signal.aborted) return;
      setText(result);
      setPhase('done');
    } catch (error) {
      if (job.signal.aborted) return;
      setText(error.message?.includes('withheld') ? 'No usable visual description. Output withheld.'
        : error.message?.includes('finishing') ? 'The previous request is finishing. Retry shortly.'
        : 'MedGemma could not complete this description. Close other GPU-heavy tabs or check device setup.');
      setPhase('error');
    } finally {
      if (current.current === job) current.current = null;
    }
  }

  return <section className="oral-medgemma" aria-label="MedGemma" data-no-print="true">
    <strong>{te ? 'ఈ పరికరంలో MedGemma · పరిశోధన' : 'Visual description · Local MedGemma'}{desktopVision && ' · CPU'}</strong>
    {phase==='done' && <p role="status" style={{fontSize:16,lineHeight:1.6,whiteSpace:'pre-line',padding:12,background:'white',borderLeft:'4px solid #0f766e'}}>{typeof text === "string" ? text : "Research observations ready for review."}</p>}
    <p>{te ? 'ఫోటో వివరణ మాత్రమే. ఇది నిర్ధారణ కాదు. ఈ వివరణ రికార్డులో నిల్వ చేయబడదు.'
      : 'Optional research description. It may be wrong. The description stays out of the patient record.'}</p>
    {report && <VisionChecklist report={report} image={image} expectedSite={expectedSite} te={te}
      fields={phase==='done' && typeof text==='object' ? text : null}/>}
    {phase === 'checking' ? <p role="status">Checking this browser…</p> :
     phase === 'unavailable' ? <div>
       <p role="status">{text} No AI interpretation of anatomy or surface features was generated.</p>
       {!desktopVision && <div style={{marginBlock:12}}>
         <p>{te ? 'ల్యాప్‌టాప్‌లో Start Offline Vision.cmd తెరవండి. కొత్త ట్యాబ్‌లో ఫోటో, లక్షణాలు మళ్లీ నమోదు చేయండి.' :
           'Using the installed laptop model? Start Offline Vision.cmd on this laptop, then open the desktop workspace. Select the photo and enter symptoms again there. This registration stays in this tab.'}</p>
         <a href="http://127.0.0.1:8765/index.html#offline" target="_blank" rel="noopener noreferrer">
           {te ? 'ల్యాప్‌టాప్‌లో ఆఫ్‌లైన్ స్క్రీనింగ్ తెరవండి ↗' : 'Open offline screening on this laptop ↗'}
         </a>
       </div>}
       {!desktopVision && <a href="/medgemma.html" target="_blank" rel="noreferrer">Set up local vision model ↗</a>}{' '}
       <button type="button" onClick={() => {
         setText('');
         setPhase('checking');
         setCheck(n => n + 1);
       }}>Recheck device</button>
     </div> :
     <>
      {!sample && <label><input type="checkbox" checked={approved} onChange={e=>{
        setApproved(e.target.checked);
        if (!e.target.checked) reset();
      }}/> {te ? 'గుర్తింపు వివరాలు లేని ఈ ఫోటోను పరిశోధనకు ఉపయోగించడానికి అనుమతి ఉంది.'
        : 'I have permission to use this de-identified photo for research.'}</label>}
      <div className="oral-photo-actions">
        {busy ? <button type="button" onClick={reset}>{te ? 'రద్దు చేయండి' : 'Cancel description'}</button> :
         <button type="button" disabled={!sample && !approved} onClick={analyze}>
          {te ? 'MedGemma తో ఫోటోను వివరించండి' : 'Describe with MedGemma'}</button>}
        {text && <button type="button" onClick={reset}>{te ? 'తొలగించండి' : 'Clear description'}</button>}
      </div>
      {busy && <p>{phase === 'loading' ? 'Preparing MedGemma' : 'Describing on this device'} · {seconds}s. This can take several minutes.</p>}
      {text && phase!=='done' && <p role="status">{text}</p>}
      {phase === 'error' && <a href="/medgemma.html" target="_blank" rel="noreferrer">Check device setup ↗</a>}
     </>}
  </section>;
}
