import React, {useState} from 'react';
import {evaluateScreening} from '../../../aarogya-drishti-ai/src/triageEngine.ts';

const baseline = {site:'cheek', lesion:'normal_mucosa', habits:[], ulcerDays:0,
  openingMm:40, neckLump:false, swallowingDifficulty:false};
const examples = [
  ['No reported concerns', {}],
  ['Gutka use', {habits:['gutka']}],
  ['Mouth opening of 30 mm', {openingMm:30}],
  ['Ulcer for 16 days', {lesion:'chronic_non_healing_ulcer', ulcerDays:16}],
  ['Neck lump', {neckLump:true}],
];

export default function SampleRules() {
  const [index,setIndex] = useState(2);
  const [lang,setLang] = useState('en');
  const result = evaluateScreening({...baseline,...examples[index][1]});
  return <article style={{marginTop:20}}>
    <h4>Practice case · Intake rules only</h4>
    <p>These fictional findings are independent of the sample photo. The rules are unvalidated and for testing only.</p>
    <label>Scenario <select value={index} onChange={e=>setIndex(Number(e.target.value))}>
      {examples.map(([title],i)=><option key={title} value={i}>{title}</option>)}
    </select></label>{' '}
    <label>Guidance <select value={lang} onChange={e=>setLang(e.target.value)}>
      <option value="en">English</option><option value="te">తెలుగు</option>
    </select></label>
    <div aria-live="polite">
      <strong>Demo tier · {result.tier}</strong>
      {result.flags.map(flag=><p key={flag.id}>{flag.id} · {flag[lang]}</p>)}
      <p>{result.counseling[lang]}</p>
    </div>
  </article>;
}
