import React from 'react';
import {dictionary} from '../../../aarogya-drishti-ai/src/dictionary.ts';
import {evaluateScreening} from '../../../aarogya-drishti-ai/src/triageEngine.ts';

export function intakeDecision(fields) {
  if (!fields?.checked || !/^\d+$/.test(fields.ulcerDays) || !/^\d+(\.\d+)?$/.test(fields.openingMm)
      || !['yes','no'].includes(fields.neckLump) || !['yes','no'].includes(fields.swallowingDifficulty)) return null;
  try {
    return evaluateScreening({
      site:dictionary.sub_sites.find(s=>s.en===fields.site)?.id,lesion:fields.lesion,
      habits:fields.habits||[],ulcerDays:Number(fields.ulcerDays),openingMm:Number(fields.openingMm),
      neckLump:fields.neckLump==='yes',swallowingDifficulty:fields.swallowingDifficulty==='yes'
    });
  } catch(error) {
    if(error instanceof RangeError) return null;
    throw error;
  }
}

export function ResearchHistory({fields,set}) {
  const edit=(name,value)=>set({...fields,[name]:value,checked:false});
  const bind=name=>({value:fields[name]||'',onChange:e=>edit(name,e.target.value)});
  return <fieldset style={{display:'grid',gap:10,minWidth:0}}>
    <legend>Optional intake simulation · Synthetic cases only</legend>
    <label>Observed finding <select {...bind('lesion')}><option value="">Unknown</option>
      {dictionary.lesion_types.map(l=><option key={l.id} value={l.id}>{l.en}</option>)}</select></label>
    <label>Ulcer days (0 if absent) <input inputMode="numeric" {...bind('ulcerDays')}/></label>
    <label>Mouth opening in mm <input inputMode="decimal" {...bind('openingMm')}/></label>
    {[['neckLump','Neck lump'],['swallowingDifficulty','Difficulty swallowing']].map(([key,name])=>
      <label key={key}>{name} <select {...bind(key)}><option value="">Unknown</option>
        <option value="yes">Yes</option><option value="no">No</option></select></label>)}
    <div>{dictionary.risk_factors.map(h=>{
      const habits=fields.habits||[];
      return <label key={h.id} style={{display:'block'}}><input type="checkbox" checked={habits.includes(h.id)}
        onChange={e=>edit('habits',e.target.checked?[...habits,h.id]:habits.filter(id=>id!==h.id))}/>{h.en}</label>;
    })}</div>
    <label><input type="checkbox" checked={!!fields.checked} onChange={e=>set({...fields,checked:e.target.checked})}/>
      I checked the simulated intake, site and exposures</label>
  </fieldset>;
}

export default function PipelineEvidence({vision,review,te}) {
  const accepted=['manual','model accepted'].includes(vision.oral);
  const decision=accepted && intakeDecision(review);
  const region=vision.region;
  return <article data-no-print="true" style={{marginTop:12}}>
    <h4>On-device analysis · Research only</h4>
    <dl>
      <dt>Oral cavity check</dt><dd>{vision.oral==='manual'?'User-confirmed or bundled sample':vision.oral}</dd>
      <dt>Region</dt><dd>{!accepted?'Skipped':region ?
        (vision.maskSource==='manual'?'Manual trace':'Experimental mask')+' · '+region.framePercent+'% of the image'
        :vision.mappingError?'Mapping failed':'No usable mask. Trace an area manually.'}</dd>
      {region && <><dt>Mean image RGB</dt><dd>{region.meanRGB.join(', ')} · Uncalibrated pixels</dd></>}
      <dt>Site and features</dt><dd>{!accepted?'Skipped':vision.mappingError?'Model failed':vision.mapperRan?'Research model ran':'Model unavailable'}</dd>
      <dt>Classification</dt><dd>{!accepted?'Skipped':!vision.label?'Unavailable':vision.label==='INDETERMINATE'?'Indeterminate':'Research model ran'}</dd>
    </dl>
    {!accepted && <p>{vision.oral==='unverified'?'Confirm the oral image and run again to measure a manually traced region.':'Review or retake the image before further analysis.'}</p>}
    {review?.checked && <div data-no-print="true">{decision ? <>
      <strong>Simulated intake only · {decision.tier} · Dictionary {decision.version}</strong>
      {decision.flags.map(f=><p key={f.id}>{f.id} · {f[te?'te':'en']}</p>)}
      <p>Unvalidated rules. Image predictions do not set this tier or trigger a referral.</p>
    </> : 'Simulation withheld. Check the oral image, site, finding and all intake fields.'}</div>}
  </article>;
}
