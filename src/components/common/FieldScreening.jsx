import OfflineSummary from './OfflineSummary';
import { researchTools } from '../../services/clinicalAiPolicy';
import React, { useEffect, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import Header from '../Header';
import InlineOralScreeningSection from './FieldPhotoSection';
import OfflineGuide from './OfflineGuide';
import OfflineReady from './OfflineReady';

const symptoms = [
  ['ulcer', 'Mouth ulcer', 'నోటి పుండు'],
  ['white_patch', 'White patch', 'తెల్ల మచ్చ'],
  ['red_patch', 'Red patch', 'ఎర్ర మచ్చ'],
  ['trismus', 'Limited mouth opening', 'నోరు తెరవడం కష్టం'],
  ['neckLump', 'Neck lump', 'మెడలో గడ్డ'],
  ['swallowingDifficulty', 'Difficulty swallowing', 'మింగడం కష్టం'],
  ['burning', 'Burning sensation', 'మంట'],
  ['growth', 'Growth', 'పెరుగుదల'],
];
const primary = {
  border: 0, borderRadius: 10, padding: '12px 18px', fontWeight: 700, fontSize: 16,
  color: 'white', background: '#075e53', cursor: 'pointer', textDecoration: 'none',
};

export function FieldEntry() {
  const te = useLanguage().language === 'te';
  if (!researchTools) return null;
  return <a href="#offline" style={{...primary,alignSelf:'center',display:'inline-flex',
    alignItems:'center',width:'fit-content',minHeight:36,margin:'12px auto 4px',
    padding:'7px 15px',fontSize:13,borderRadius:8}}>
    {te ? 'ఆఫ్‌లైన్ స్క్రీనింగ్' : 'Offline screening'}
  </a>;
}

export default function FieldScreening() {
  const {language} = useLanguage();
  const te = language === 'te';
  const [session, reset] = useState(0);
  useEffect(() => {
    document.title = 'Aarogya Drishti | Offline screening';
    const clear = () => reset(n => n + 1);
    window.addEventListener('pagehide', clear);
    return () => window.removeEventListener('pagehide', clear);
  }, []);
  return <main className="page-shell">
    <Header />
    <section style={{margin:'0 auto', width:'min(100%, 940px)', minWidth:0, color:'#153e39', lineHeight:1.5}}>
      <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:10, flexWrap:'wrap'}}>
        <a href="#" style={{color:'#075e53'}}>{te ? '← లాగిన్‌కు తిరిగి వెళ్ళండి' : '← Back to sign-in'}</a>
        <button type="button" style={primary} onClick={() => reset(n => n + 1)}>
          {te ? 'తొలగించి మళ్ళీ ప్రారంభించండి' : 'Clear and start over'}
        </button>
      </div>
      <h1 style={{fontSize:26, marginTop:14}}>{te ? 'ఆఫ్‌లైన్ నోటి స్క్రీనింగ్' : 'Offline oral screening'}</h1>
      <OfflineReady language={language} />
      <p>{te ? 'వైద్యుని సమీక్ష కోసం ముసాయిదా. ఇది వ్యాధి నిర్ధారణ కాదు. తదుపరి వ్యక్తికి ముందు వివరాలు తొలగించండి.' :
        'Prepare a draft for clinician review. This cannot diagnose disease. No patient record is opened or created. Clear the screen before the next person.'}</p>
      <FieldVisit key={session} language={language} />
      <OfflineSummary key={session + "-summary"} />
    </section>
  </main>;
}

function FieldVisit({language}) {
  const te = language === 'te';
  const [consent, setConsent] = useState(false);
  const [selected, setSelected] = useState([]);
  const [history, setHistory] = useState('');
  return <>
    <div style={{background:'white', border:'1px solid #c7dedb', borderRadius:14, padding:16, marginBlock:16}}>
      <label style={{display:'flex', alignItems:'center', gap:10, fontWeight:700, cursor:'pointer'}}>
        <input type="checkbox" checked={consent} style={{width:20,height:20,flexShrink:0}}
          onChange={e => {setConsent(e.target.checked); setSelected([]); setHistory('');}}/>
        {te ? 'ఈ పరికరంలో వివరాలు నమోదు చేసి నోటి ఫోటో పరిశీలించడానికి అనుమతి ఉంది.' :
          'I have consent to record symptoms and check an oral photo on this device.'}
      </label>
      {consent && <>
        <fieldset style={{border:0, padding:0, margin:'16px 0'}}>
          <legend>{te ? 'తెలిపిన లక్షణాలు' : 'Reported symptoms (optional)'}</legend>
          <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,190px),1fr))'}}>
            {symptoms.map(([code,en,tel]) => <label key={code} style={{display:'flex',alignItems:'center',gap:8,minHeight:44}}>
              <input type="checkbox" checked={selected.includes(code)}
                onChange={e => setSelected(e.target.checked ? [...selected,code] : selected.filter(item => item !== code))}/>
              {te ? tel : en}
            </label>)}
          </div>
        </fieldset>
        <label>{te ? 'లక్షణాల వ్యవధి, అలవాట్లు (పేరు, ఫోన్ నంబరు రాయవద్దు)' :
          'Duration and relevant habits (optional, omit names and contact details)'}
          <textarea value={history} onChange={e=>setHistory(e.target.value)} maxLength={400} rows={2}
            style={{display:'block',width:'100%',border:'1px solid #aac3bd',borderRadius:8,padding:10,font:'inherit'}}/>
        </label>
      </>}
    </div>
    {consent && <InlineOralScreeningSection offlineOnly photoConsentGranted
      title={te ? 'నోటి ఫోటో' : 'Oral photo'} reportedSymptoms={selected} habitsSummary={history.trim()} />}
    <OfflineGuide language={language} />
  </>;
}
