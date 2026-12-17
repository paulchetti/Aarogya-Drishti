import React, { useState } from 'react';
import ResearchTools from './ResearchTools';
import { dictionary, classes } from '../../../aarogya-drishti-ai/src/dictionary.ts';
import { evaluateScreening } from '../../../aarogya-drishti-ai/src/triageEngine.ts';
import { OncologyKnowledgeRetriever } from '../../../aarogya-drishti-ai/src/offlineSearch.ts';

const search = new OncologyKnowledgeRetriever();
const exposures = { reverse_smoking: 'chutta', gutkha: 'gutka', areca_nut: 'areca', smoking: 'smoking' };

function initialFields({ symptoms = [], weeks, opening, habits = [] }) {
  const red = symptoms.includes('red_patch');
  const white = symptoms.includes('white_patch');
  return {
    site: '',
    lesion: red && white ? 'erythroleukoplakia' : red ? 'erythroplakia' : white ? 'leukoplakia' : '',
    habits: habits.map(h => exposures[h]).filter(Boolean),
    ulcerDays: symptoms.includes('ulcer') && weeks?.trim() ? String(Number(weeks) * 7) : '',
    openingMm: symptoms.includes('trismus') ? opening ?? '' : '',
    neckLump: '',
    swallowingDifficulty: '',
  };
}

export default function ClinicalCorePreview({ history, report, sample, language }) {
  const [fields, setFields] = useState(() => initialFields(history));
  const [confirmed, setConfirmed] = useState(false);
  const [query, setQuery] = useState('');
  const lang = language === 'te' ? 'te' : 'en';
  const vision = report?.isOralCavityImage && report.imageQuality === 'ADEQUATE' &&
    classes.includes(report.classification) ? { classification: report.classification } : undefined;
  const update = (key, value) => {
    setConfirmed(false);
    setFields(prev => ({ ...prev, [key]: value }));
  };
  const complete = Object.values(fields).every(v => v !== '') &&
    /^\d+$/.test(fields.ulcerDays) && /^\d+(\.\d+)?$/.test(fields.openingMm);
  let result;
  let intake;
  if (confirmed && complete && !sample && (!report || vision)) {
    try {
      intake = {
        ...fields,
        ulcerDays: Number(fields.ulcerDays),
        openingMm: Number(fields.openingMm),
        neckLump: fields.neckLump === 'yes',
        swallowingDifficulty: fields.swallowingDifficulty === 'yes',
      };
      result = evaluateScreening(intake, vision);
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
    }
  }
  const matches = query.trim() ? search.search(query) : [];
  const yesNo = [{id:'yes', en:'Yes', te:'అవును'}, {id:'no', en:'No', te:'లేదు'}];
  const select = (key, label, options) => (
    <label>{label}
      <select value={fields[key]} onChange={e => update(key, e.target.value)}>
        <option value="">—</option>
        {options.map(o => <option key={o.id} value={o.id}>{o[lang]}</option>)}
      </select>
    </label>
  );
  return (
    <details style={{marginTop:16, padding:12, background:'white', borderRadius:10, color:'#164e48'}}
      onKeyDown={e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); }}>
      <summary style={{cursor:'pointer',fontWeight:700}}>Clinical AI preview · Research only</summary>
      <p>Use synthetic cases only. Unvalidated rules and translations. Optional research submissions stay separate from patient records and referrals.</p>
      {sample ? <p>Sample photo excluded. Clear it to preview intake.</p> : <>
        <p>Registration history · {[...(history.habits || []), ...(history.symptoms || []), history.tobacco].filter(Boolean).join(', ') || 'Unspecified'}</p>
        <p>Check prefilled defaults and specify any chewing tobacco product below. Review one finding at a time.</p>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,210px),1fr))',gap:10}}>
          {select('site','Oral site ',dictionary.sub_sites)}
          {select('lesion','Finding ',dictionary.lesion_types)}
          <label>Ulcer days (0 if absent)
            <input inputMode="numeric" value={fields.ulcerDays} onChange={e => update('ulcerDays',e.target.value)}/>
          </label>
          <label>Mouth opening (mm)
            <input inputMode="decimal" value={fields.openingMm} onChange={e => update('openingMm',e.target.value)}/>
          </label>
          {select('neckLump','Neck lump ',yesNo)}
          {select('swallowingDifficulty','Difficulty swallowing ',yesNo)}
        </div>
        <div style={{display:'flex',flexWrap:'wrap',gap:10,margin:'14px 0'}}>
          {dictionary.risk_factors.map(f => <label key={f.id}>
            <input type="checkbox" checked={fields.habits.includes(f.id)}
              onChange={e => update('habits', e.target.checked ? [...fields.habits,f.id] : fields.habits.filter(h => h !== f.id))}/>
            {f[lang]}
          </label>)}
        </div>
        <p aria-live="polite">{vision ? 'Photo report · '+vision.classification : report ? 'Photo unsuitable for preview. Review the original report.' : 'Intake only · No eligible photo report'}</p>
        <label><input type="checkbox" disabled={!complete} checked={confirmed}
          onChange={e => setConfirmed(e.target.checked)}/> I checked all findings and exposures</label>
        <div aria-live="polite">
          {result ? <p><strong>Draft tier · {result.tier}</strong> · v{result.version}
            {result.flags.map(f => <span key={f.id}><br/>{f.id} · {f[lang]}</span>)}
          </p> : confirmed && (!report || vision) ? 'Check the measurements.' : null}
        </div>
      </>}
      <ResearchTools intake={result && !vision ? intake : null}/>
      <label style={{display:'block',marginTop:12}}>Search local cards
        <input type="search" value={query} maxLength={300} placeholder="biopsy / బయాప్సీ" onChange={e => setQuery(e.target.value)}/>
      </label>
      {query.trim() && !matches.length && <p>No related cards found.</p>}
      {matches.map(card => <p key={card.id}><strong>{card.question[lang]}</strong> {card.answer[lang]} · {card.id} / {card.source}</p>)}
    </details>
  );
}
