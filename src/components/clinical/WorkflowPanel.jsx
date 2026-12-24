import React,{useState,useEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import {Workflow,X} from 'lucide-react';
import {apiRequest} from '../../services/apiClient';
import CarePath from './CarePath';
import './workflowPanel.css';

export default function WorkflowPanel({district=false,citizen=false}) {
  const [open,setOpen]=useState(false);
  const [flags,setFlags]=useState([]);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!district) return;
    let active=true;
    const load=async()=>{
      try {const result=await apiRequest("/district-actions");
        if(!active) return;
        if(!result.ok || !result.data.success) throw Error();
        setFlags(result.data.flags); setFailed(false);
      } catch {if(active) setFailed(true);}
    };
    load(); const timer=setInterval(load,60000);
    return ()=>{active=false;clearInterval(timer);};
  },[district,open]);
  const ref=useRef(null);
  useEffect(()=>{if(open) ref.current?.showModal?.();},[open]);
  const label=citizen?'My care journey':'Care workflow';
  return <>
    <button className="work-trigger" aria-label={label} title={label} onClick={()=>setOpen(true)}><Workflow size={17}/><span>{label}</span>{district && flags.length>0 && <b title="District messages">Flags {flags.length}</b>}</button>
    {open && createPortal(<dialog className="work-dialog" ref={ref} aria-label={label} onClose={()=>setOpen(false)}>
      <div className="dw-line"><h2>{label}</h2><button aria-label="Close workflow" onClick={()=>setOpen(false)}><X size={18}/></button></div>
      {district && <section className="district-work">
        <strong>District messages ({flags.length})</strong>
        {failed && <p role="alert">Messages unavailable. Reopen to retry.</p>}
        {flags.map(f=><article key={f.id}><b>{f.senderRole==='collector'?'Collector':'DMHO'} / {new Date(f.createdAt).toLocaleString('en-IN')}</b><p>{f.message}</p></article>)}
      </section>}
      <CarePath/>
    </dialog>,document.body)}
  </>;
}

