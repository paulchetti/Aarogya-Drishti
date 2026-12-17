import React from 'react';
import { Award, CircleCheck, FileText, Info, List, MapPin } from 'lucide-react';
import './synoptic.css';
import { dictionary } from '../../../aarogya-drishti-ai/src/dictionary.ts';

export default function OfflineOralReport({report, language, experimentalLabel}) {
  if (report?.status !== 'pending_clinician_review') return null;
  const te=language==='te';
  const cards = dictionary.version === report.dictionaryVersion && Array.isArray(report.cards)
    ? dictionary.qa_knowledge_base.filter(c=>report.cards.includes(c.id)) : [];
  const labels = {
    ulcer:'Mouth ulcer', white_patch:'White patch', red_patch:'Red patch',
    trismus:'Limited mouth opening', neckLump:'Neck lump',
    swallowingDifficulty:'Difficulty swallowing', burning:'Burning sensation', growth:'Growth',
  };
  const symptoms = Array.isArray(report.symptoms)
    ? report.symptoms.filter(s=>Object.hasOwn(labels,s)).map(s=>labels[s]).join(', ') : '';
  const history = typeof report.history === 'string' && report.history.trim();
  const pending = te ? 'అంచనా వేయలేదు' : 'Not assessed';
  const modelRan = report.model && report.model !== 'unavailable';
  const q = report.quality;
  const checked = q && !q.issue && [q.brightness,q.glare,q.detail].every(Number.isFinite);
  return <section className="oral-synoptic oral-offline" aria-label="Offline screening report">
    <header data-tier="unknown">
      <div><Info/><div><small>Triage &amp; referral urgency</small>
        <strong>{te?'ఆఫ్‌లైన్ నివేదిక · వైద్య సమీక్ష అవసరం':'Offline report · Clinician review needed'}</strong></div></div>
      <div className="oral-criticality" data-severity="unknown"><span className="oral-severity-dot"/>
        <div>Visual criticality<strong>{pending}</strong></div></div>
      <div className="oral-quality" data-quality={checked?'ADEQUATE':'unknown'}>
        {checked?<CircleCheck/>:<Info/>}<div>Image quality<strong>{checked?'Basic checks passed':pending}</strong></div>
      </div>
    </header>
    <div className="oral-columns"><div>
      <article><h4><MapPin/>Clinical parameters</h4><dl>
        <dt>Approximate lesion dimensions</dt><dd>Unmeasured</dd>
        <dt>Anatomical sub-site</dt><dd>{pending}</dd>
        <dt>OPMD mapping</dt><dd>{pending}</dd>
      </dl></article>
      <article><h4><List/>Clinical differentials (not diagnoses)</h4>
        No differential generated offline. Clinician assessment pending.
      </article>
      <article><h4><FileText/>Biopsy recommendation</h4><dl>
        <dt>Diagnostic step</dt><dd>For clinician assessment</dd>
        <dt>Referral specialty</dt><dd>Undetermined</dd>
        <dt>Sampling approach</dt><dd>No recommendation generated</dd>
        <dt>Pathology status</dt><dd>Not available in this report</dd>
      </dl></article>
    </div>
    <article className="oral-rubric"><h4><Award/>Visual findings for referral</h4>
      <div className="oral-indicator-groups">
        <section className="oral-indicator-group"><h5>Critical features · {pending}</h5>
          <ul>{['Lesion appearance','Colour abnormality','Surface and texture','Ulceration or growth','Visible warning signs'].map(item=>
            <li key={item}><span className="oral-severity-dot" data-severity="unknown"/>{item}</li>)}</ul>
        </section>
        <section className="oral-indicator-group" data-group="context">
          <h5>Patient-reported symptoms &amp; context</h5>
          <p>{symptoms || 'No separate symptom entries recorded.'}</p>
          <p className="oral-context-exposures">{history || 'History unreported'}</p>
        </section>
      </div>
      <h4><FileText/>Oncology triage</h4><dl>
        <dt>Subjective</dt><dd>{symptoms || history || 'History unreported'}</dd>
        <dt>Objective</dt><dd>{checked ? `Brightness ${q.brightness} / 255 · Glare ${q.glare}% · Detail ${q.detail}` : pending}.
          {' '}{modelRan?'Research model ran. Its output is excluded from clinical assessment.':'Image model unavailable. No lesion analysis performed.'}</dd>
        <dt>Assessment</dt><dd>Oral image content unverified. No risk level assigned.</dd>
        <dt>Plan</dt><dd>Share the photo and intake with a clinician for review.</dd>
      </dl>
    </article></div>
    <section className="oral-severity-legend"><strong>Visual criticality legend</strong>
      <span><i/>Grey means unassessed. Risk remains unknown.</span>
    </section>
    <footer><Info/>{te?'ఇది నిర్ధారణ కాదు. వైద్య సమీక్ష అవసరం.':'Offline draft only. Photo quality checks cannot establish a diagnosis or referral urgency.'}</footer>
    {cards.map(card=><p key={card.id}><strong>{card.question[te?'te':'en']}</strong> {card.answer[te?'te':'en']} <small>{card.id} / {card.source}</small></p>)}
    {experimentalLabel && <details><summary>Research output · Unvalidated</summary>
      <p>Experimental ONNX label: {experimentalLabel}. This can be wrong even on a clear image. It is excluded from the patient record.</p>
    </details>}
    <small>Dictionary {String(report.dictionaryVersion)}</small>
  </section>;
}
