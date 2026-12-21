import React from 'react';
import {referenceTopics, reviewPriority} from '../../services/oralReview';

const fields = {
  white:['White patch','తెల్ల మచ్చ'],
  red:['Red patch','ఎర్ర మచ్చ'],
  mixed:['Mixed red and white patch','ఎరుపు మరియు తెలుపు కలిసిన మచ్చ'],
  blanching:['Pale, stiff oral lining','పాలిపోయిన, గట్టిపడిన నోటి లోపలి పొర'],
  growth:['Lump or growth in the mouth','నోటిలో గడ్డ లేదా పెరుగుదల'],
  unexplainedUlcer:['Unexplained oral ulcer lasting over 3 weeks','కారణం తెలియని నోటి పుండు 3 వారాలకు మించి ఉంది'],
  neckLump:['Persistent unexplained neck lump','కారణం తెలియని మెడ గడ్డ తగ్గడం లేదు'],
  persistent:['Oral symptoms lasting over 2 weeks','నోటి లక్షణాలు 2 వారాలకు మించి ఉన్నాయి'],
};

export function ObservedFeatures({value,onChange,te,disabled}) {
  return <fieldset disabled={disabled} style={{border:'1px solid #b4d4cd',borderRadius:10,padding:12,marginBlock:12}}>
    <legend style={{fontWeight:700}}>{te?'పరిశీలించిన వివరాలు':'Operator observations (optional)'}</legend>
    <p style={{margin:'0 0 8px'}}>{te?'స్వయంగా పరిశీలించిన లేదా నిర్ధారించిన వివరాలను మాత్రమే ఎంచుకోండి.':
      'Select only findings you observed or confirmed. These guide review priority separately from photo measurements.'}</p>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(230px,100%),1fr))',gap:6}}>
      {Object.entries(fields).map(([key,text])=><label key={key} style={{display:'flex',alignItems:'center',gap:8,minHeight:38}}>
        <input type="checkbox" checked={!!value[key]} onChange={e=>onChange({...value,[key]:e.target.checked})}/>
        {text[Number(te)]}
      </label>)}
    </div>
  </fieldset>;
}

const tones = {
  pale:['Lighter, less saturated area than nearby pixels','చుట్టూ ఉన్న భాగంతో పోలిస్తే లేత రంగు'],
  red:['Redder area than nearby pixels','చుట్టూ ఉన్న భాగంతో పోలిస్తే ఎక్కువ ఎరుపు'],
  dark:['Darker area than nearby pixels','చుట్టూ ఉన్న భాగంతో పోలిస్తే ముదురు రంగు'],
  unclear:['No distinct colour contrast in the outline','గుర్తించిన భాగంలో రంగు తేడా స్పష్టంగా లేదు'],
  light:['Predominantly light tones','ప్రధానంగా లేత రంగులు'],
  warm:['Predominantly reddish tones','ప్రధానంగా ఎరుపు ఛాయలు'],
  mixed:['Mixed colour tones','మిశ్రమ రంగులు'],
};
const references = {
  white:['Leukoplakia','A white patch can have other causes. Clinical examination must exclude them before using this term.','తెల్ల మచ్చకు ఇతర కారణాలు ఉండవచ్చు. వైద్యుడు వాటిని పరిశీలించాలి.'],
  red:['Erythroplakia','A red or mixed patch warrants examination. Colour alone does not establish the cause.','ఎర్రటి లేదా మిశ్రమ మచ్చను వైద్యుడు పరీక్షించాలి. రంగుతోనే కారణం నిర్ధారించలేం.'],
  fibrosis:['Oral submucous fibrosis (OSMF)','Pallor with reported restricted opening warrants assessment of mouth opening and palpable bands.','నోరు తెరవడం కష్టంగా ఉన్నప్పుడు నోటి కదలిక, గట్టిపడిన కణజాలాన్ని వైద్యుడు పరీక్షించాలి.'],
  ulcer:['Oral squamous cell carcinoma (OSCC)','An unexplained persistent ulcer or lump needs examination to exclude serious causes. A photo cannot establish OSCC.','తగ్గని పుండు లేదా గడ్డకు వైద్య పరీక్ష అవసరం. ఫోటోతో OSCC నిర్ధారించలేం.'],
};

const position = [
  ['upper left','upper centre','upper right','middle left','centre','middle right','lower left','lower centre','lower right'],
  ['పైన ఎడమ','పైన మధ్య','పైన కుడి','మధ్య ఎడమ','మధ్య','మధ్య కుడి','కింద ఎడమ','కింద మధ్య','కింద కుడి'],
];
const telugu = {red:'ఎరుపు',pink:'గులాబీ',orange:'నారింజ',yellow:'పసుపు',green:'ఆకుపచ్చ',blue:'నీలం',
  purple:'ఊదా',grey:'బూడిద',brown:'గోధుమ',cream:'లేత పసుపు'};

function FrameDescription({frame,te}) {
  if (!Array.isArray(frame?.colours)) return null;
  const colours = frame.colours.filter(c=>c && Object.hasOwn(telugu,c.name) && Number.isFinite(c.percent))
    .map(c=>(te?telugu[c.name]:c.name)+' ('+c.percent+'%)').join(', ');
  const bright = position[Number(te)][frame.contrast?.brightest];
  const dark = position[Number(te)][frame.contrast?.darkest];
  return <>
    {colours && <p>{te?'ఫోటోలో ప్రధాన రంగులు':'Most common colours across usable pixels'} · {colours}</p>}
    {bright && dark && <p>{te ? 'ప్రకాశవంతమైన భాగం ' + bright + '. ముదురు భాగం ' + dark + '.' :
      'The ' + bright + ' is brighter than the ' + dark + ' of the photograph. These positions refer to the image, not the patient’s left or right.'}</p>}
  </>;
}

export function OralReview({report,te}) {
  const i=Number(te);
  const obs=report.observations || {};
  const selected=Object.keys(fields).filter(k=>obs[k]===true);
  const topics=referenceTopics(obs,report.symptoms);
  const {level,reasons}=reviewPriority(report.symptoms,obs);
  const appearance=report.appearance;
  const usable=appearance && !report.quality?.issue && Object.hasOwn(tones,appearance.tone)
    && Number.isFinite(appearance.brightness);
  const priority={
    urgent:['Urgent in-person assessment','తక్షణ వైద్య పరీక్ష అవసరం'],
    prompt:['Arrange prompt clinical review','త్వరగా వైద్య పరీక్ష చేయించండి'],
    unassigned:['Priority undetermined · clinician review needed','ప్రాధాన్యం నిర్ధారించలేదు · వైద్య సమీక్ష అవసరం'],
  }[level][i];
  return <div className="oral-review">
    <article>
      <h4>{te?'ఫోటోలో కనిపించే లక్షణాలు':'Visual feature description'}</h4>
      {usable ? <>
        <strong>{tones[appearance.tone][i]}</strong>
        <FrameDescription frame={appearance.frame} te={te}/>
        <p>{appearance.area==='outline' ? (te?'చేతితో గుర్తించిన భాగం':'Manually outlined area') : (te?'మొత్తం ఫోటో':'Whole photograph')}
          {' · '}{te?'మధ్యస్థ ప్రకాశం':'Median brightness'} {appearance.brightness}/255</p>
        <small>{te?'వెలుతురు, పళ్లు, నీడల వల్ల రంగు మారవచ్చు.':'Lighting, teeth and shadows affect colour. These are pixel measurements only.'}</small>
      </> : <p>{te?'చిత్రం ధృవీకరించి మళ్లీ ప్రయత్నించండి.':'Unable to describe this view. Verify the oral photo and retry with a clear outline.'}</p>}
    </article>
    <article style={{borderColor:level==='urgent'?'#b42318':'#bbc8d6'}}>
      <h4>{te?'వైద్య సమీక్ష ప్రాధాన్యం':'Suspicion / triage level'}</h4>
      <strong style={{color:level==='urgent'?'#a41d12':'#164e63'}}>{priority}</strong>
      {reasons.includes('swallowing') && <p>{te?'మింగడంలో ఇబ్బంది ఉన్నట్లు తెలిపారు.':'Difficulty swallowing was reported.'}</p>}
      {level==='prompt' && <p>{te?'నమోదైన లక్షణాలు లేదా పరిశీలనల ఆధారంగా.':'Based on the recorded symptoms or observations below.'}</p>}
      <p>{te?'ఫోటోతో క్యాన్సర్ ప్రమాదాన్ని అంచనా వేయలేదు.':'Cancer likelihood is unassessed. Priority uses reported findings only.'}</p>
      <small>{te?'ఆధారం':'References'} · NICE NG12 §1.8 · NIDCR Oral Cancer · NHS Dysphagia</small>
    </article>
    <article style={{gridColumn:'1 / -1'}}>
      <h4>{te?'సాధ్యమైన దృశ్య వర్గం · నిర్ధారణ కాదు':'Possible visual category (not a diagnosis)'}</h4>
      <strong>{te?'పరిశీలించినవి':'Operator observations'}</strong>
      <p>{selected.map(key=>fields[key][i]).join(' · ') || (te?'వర్గీకరించడానికి తగిన సమాచారం లేదు.':'Insufficient observations to classify. No condition inferred from colour alone.')}</p>
      {topics.length>0 && <>
        <strong>{te?'వైద్యుని పరిశీలన కోసం మాత్రమే · మోడల్ అంచనాలు కావు':'Clinician reference only · These conditions were not detected by the model'}</strong>
        {topics.map(key=><p key={key}><b>{references[key][0]}</b> — {references[key][1+i]}</p>)}
        <small>IARC · A digital manual for the early diagnosis of oral neoplasia</small>
      </>}
    </article>
  </div>;
}
