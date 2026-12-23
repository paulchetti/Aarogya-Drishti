import React, {useState, useEffect, useRef} from 'react';
import {guideAnswer, topics} from '../../services/offlineGuide';
import {guideLines} from '../../services/guideHighlight';
import {screeningModel, runGuideHighlight, desktopVision} from '../../services/screeningMedGemma';
import {cards, matchCard, relatedCard} from '../../services/guideDictionary';

function Reference({card,lang}) {
  return <div style={{marginTop:8}}>
    <b>{card.question[lang]}</b>
    <p style={{margin:'6px 0'}}>{card.answer[lang]}</p>
    <small>{card.source} · {card.id} · {lang==='te'?'సాధారణ సమాచారం':'General information'}</small>
  </div>;
}

function DictionaryAnswer({card,lang,latest}) {
  const [selected,setSelected] = useState(null);
  const [state,setState] = useState('ready');
  const job = useRef(null);
  const te = lang==='te';
  useEffect(()=>()=>job.current?.abort(),[latest]);
  async function choose() {
    if (job.current) {job.current.abort(); job.current=null; setState('ready'); return;}
    const request = new AbortController();
    job.current=request;
    setState('busy');
    try {
      const result=await relatedCard(card.id,request.signal);
      if (!request.signal.aborted) {setSelected(result); setState('done');}
    } catch {
      if (!request.signal.aborted) setState('failed');
    } finally {
      if (job.current===request) job.current=null;
    }
  }
  return <>
    <Reference card={card} lang={lang}/>
    {desktopVision && latest && !selected && <button type="button" onClick={choose} style={{marginTop:10}}>
      {state==='busy' ? (te?'రద్దు':'Cancel') : (te?'MedGemma తో సంబంధిత ప్రశ్న':'Find a related question with local MedGemma')}
    </button>}
    {state==='failed' && <p role="status">{te?'ప్రశ్నల జాబితా చూడండి.':'Selection unavailable. Browse the question list instead.'}</p>}
    {selected && <div style={{borderTop:'1px solid #99d5c9',marginTop:12,paddingTop:8}}>
      <small>{te?'MedGemma ఎంచుకున్న ప్రశ్న':'Related question selected by MedGemma'}</small>
      <Reference card={selected} lang={lang}/>
    </div>}
  </>;
}

function LatestAnswer({answer,te}) {
  const [phase,setPhase] = useState('hidden');
  const [line,setLine] = useState('');
  const job = useRef(null);
  const guide = guideLines(answer);
  useEffect(()=>{
    let active=true;
    if (!desktopVision && guideLines(answer)) screeningModel().then(()=>{
      if (active) setPhase('ready');
    }).catch(()=>{});
    return ()=>{active=false;job.current?.abort();};
  },[answer]);
  async function highlight(){
    if (job.current) {job.current.abort();job.current=null;setPhase('ready');return;}
    const controller = new AbortController();
    job.current = controller;
    setPhase('busy');
    try {
      const selected = await runGuideHighlight(answer,controller.signal);
      if (!controller.signal.aborted) {setLine(selected);setPhase('done');}
    } catch {
      if (!controller.signal.aborted) setPhase('failed');
    } finally {
      if (job.current===controller) job.current=null;
    }
  }
  return <>
    <p style={{margin:'6px 0'}}>{line ? guide.lines.map((part,i)=>
      <React.Fragment key={i}>{part===line?<mark>{part}</mark>:part}{' '}</React.Fragment>
    ) : answer}</p>
    {phase==='done' ? <small>{te?'MedGemma ఎంచుకున్న వాక్యం':'Sentence highlighted by on-device MedGemma'}</small> :
      phase!=='hidden' && <button type="button" onClick={highlight}>
        {phase==='busy' ? (te?'రద్దు':'Cancel highlight') :
          (te?'MedGemma తో ముఖ్య వాక్యం గుర్తించండి':'Highlight a key point with local MedGemma')}
      </button>}
    {phase==='failed' && <small role="status">{te?'ముఖ్య వాక్యం ఎంపిక కాలేదు.':'Highlight unavailable. The full guide answer is shown.'}</small>}
  </>;
}

export default function OfflineGuide({language='en'}) {
  const te = language === 'te';
  const [question,setQuestion] = useState('');
  const [turns,setTurns] = useState([]);
  const sequence = useRef(0);
  const lang = te?'te':'en';
  function ask(value) {
    const text = value.trim();
    if (!text) return;
    const card = topics.some(topic=>topic[lang]===text) ? null : matchCard(text);
    const entry = {id:++sequence.current,text,card,answer:card?null:guideAnswer(text,language)};
    setTurns(old => [entry, ...old.slice(0,5)]);
    setQuestion('');
  }
  const button = {background:'#fff', color:'#115e59', border:'1px solid #99d5c9',
    padding:'9px 12px', borderRadius:14, cursor:'pointer', fontSize:14};
  return <section aria-label="Offline guide" style={{padding:16,background:'#f1faf7',color:'#163a39',
    textAlign:'left',lineHeight:1.5,overflowWrap:'anywhere',borderRadius:14}}>
    <strong>{te ? 'నోటి పరీక్ష సహాయం' : 'Oral screening guide'}</strong>
    <p style={{margin:'6px 0 12px',fontSize:14}}>{te
      ? 'పరికరంలోనే సమాధానాలు. రోగి వివరాలు నమోదు చేయవద్దు. వైద్యుని సమీక్ష అవసరం.'
      : 'On-device answers about screening and report terms. Leave out patient details. A clinician must review findings.'}</p>
    <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
      {topics.map(t => {
        const label = te ? t.te : t.en;
        return <button type="button" key={t.en} style={button} onClick={()=>ask(label)}>{label}</button>;
      })}
    </div>
    <details style={{marginTop:12}}>
      <summary style={{cursor:'pointer'}}>{te?'నోటి ఆరోగ్యం గురించి ప్రశ్నలు':'Browse oral health questions'} ({cards.length})</summary>
      <div style={{maxHeight:180,overflowY:'auto',display:'grid',gap:5,marginTop:6}}>
        {cards.map(card=><button type="button" style={{...button,textAlign:'left'}} key={card.id}
          onClick={e=>{e.currentTarget.closest('details').open=false;ask(card.question[lang]);}}>
          {card.question[lang]}
        </button>)}
      </div>
    </details>
    <div style={{display:'flex',gap:6,marginTop:14}}>
      <input aria-label={te?'ప్రశ్న':'Screening question'} value={question} autoComplete="off" maxLength={400}
        placeholder={te?'ప్రశ్న అడగండి':'Ask about screening'} onChange={e=>setQuestion(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter' && !e.nativeEvent.isComposing){e.preventDefault(); ask(question);}}}
        style={{flex:1,minWidth:0,border:'1px solid #8cbab4',padding:10,borderRadius:10,fontSize:16}}/>
      <button type="button" onClick={()=>ask(question)} disabled={!question.trim()}
        style={{...button,background:'#075e56',color:'white'}}>{te?'అడగండి':'Ask'}</button>
    </div>
    {turns.length>0 && <button type="button" style={{...button,marginTop:8}}
      onClick={()=>{setTurns([]);setQuestion('');}}>{te?'తొలగించండి':'Clear conversation'}</button>}
    <div aria-live="polite" style={{fontSize:15}}>
      {turns.map(({id,text,answer,card},i)=><article key={id} style={{padding:12,background:'white',marginTop:10,borderRadius:10}}>
        {card ? <DictionaryAnswer card={card} lang={lang} latest={i===0}/> : <>
          <strong>{text}</strong>{i===0?<LatestAnswer answer={answer} te={te}/>:<p>{answer}</p>}
        </>}
      </article>)}
    </div>
  </section>;
}
