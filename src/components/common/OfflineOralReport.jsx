import PipelineEvidence from './PipelineEvidence';
import React from 'react';
import { Award, CircleCheck, FileText, Info, List, MapPin } from 'lucide-react';
import './synoptic.css';
import ReportPrint from './ReportPrint';
import Observations from './Observations';
import { dictionary } from '../../../aarogya-drishti-ai/src/dictionary.ts';

export default function OfflineOralReport({report, language, experimentalLabel, sample, review, vision}) {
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
  const site = dictionary.sub_sites.find(s=>s.id===report.reportedSite);
  const q = report.quality;
  const checked = q && !q.issue && [q.brightness,q.glare,q.detail].every(Number.isFinite);
  return <section className="oral-synoptic oral-offline" aria-label="Offline screening report">
    <ReportPrint offline sample={sample} createdAt={report.createdAt}/>
    {review && <strong>Research only · Unsigned manual entries · Evidence: {review.evidence || 'unspecified'}</strong>}
    <header data-tier="unknown">
      <div><Info/><div><small>Triage &amp; referral urgency</small>
        <strong>{te?'ఆఫ్‌లైన్ నివేదిక · వైద్య సమీక్ష అవసరం':'Offline report · Clinician review needed'}</strong></div></div>
      <div className="oral-criticality" data-severity="unknown"><span className="oral-severity-dot"/>
        <div>Visual criticality<strong>{pending}</strong></div></div>
      <div className="oral-quality" data-quality={checked?'ADEQUATE':'unknown'}>
        {checked?<CircleCheck/>:<Info/>}<div>Image quality<strong>{checked?'Basic checks passed':pending}</strong></div>
      </div>
    </header>
    {vision && <PipelineEvidence vision={vision} review={review} te={te}/> }
    <div className="oral-columns"><div>
      <article><h4><MapPin/>Clinical parameters</h4><dl>
        <dt>Approximate lesion dimensions</dt><dd>{/^[0-9]+([.][0-9]+)? x [0-9]+([.][0-9]+)?$/.test(review?.dimensions) ? review.dimensions+' mm (manual)' : 'Unmeasured'}</dd>
        <dt>Anatomical sub-site</dt><dd>{review?.site || (site ? site[te?'te':'en']+' (reported)' : pending)}</dd>
        <dt>OPMD mapping</dt><dd>{pending}</dd>
      </dl></article>
      <article><h4><List/>Clinical differentials (not diagnoses)</h4>
        {review?.differentials || 'No differential generated offline. Clinician assessment pending.'}
      </article>
      <article><h4><FileText/>Biopsy recommendation</h4><dl>
        <dt>Diagnostic step</dt><dd>{review?.['biopsy plan'] || 'For clinician assessment'}</dd>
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
          <p className="oral-context-exposures">{review?.history || history || 'History unreported'}</p>
        </section>
      </div>
      <h4><FileText/>Oncology triage</h4>
      <Observations subjective={review?.history || symptoms || history}
        objective={<>{review?.observations} {checked ? `Brightness ${q.brightness} / 255 · Glare ${q.glare}% · Detail ${q.detail}` : pending}.
          {' '}{modelRan?'Research model ran. Its output is excluded from clinical assessment.':'Image model unavailable. No lesion analysis performed.'}</>}
        assessment="Oral image content unverified. No risk level assigned."
        plan="Share the photo and intake with a clinician for review."/>
    </article></div>
    <section className="oral-severity-legend"><strong>Visual criticality legend</strong>
      <span><i/>Grey means unassessed. Risk remains unknown.</span>
    </section>
    <footer><Info/>{te?'ఇది నిర్ధారణ కాదు. వైద్య సమీక్ష అవసరం.':'Offline draft only. Photo quality checks cannot establish a diagnosis or referral urgency.'}</footer>
    {cards.map(card=><p key={card.id}><strong>{card.question[te?'te':'en']}</strong> {card.answer[te?'te':'en']} <small>{card.id} / {card.source}</small></p>)}
    {(experimentalLabel || (review && vision?.mapperRan)) && <details><summary>Research output · Unvalidated</summary>
      {vision?.mapperRan && <p>Experimental site: {vision.site || "indeterminate"} · Feature candidates: {vision.features.join(", ") || "none above threshold"}</p>}
      {experimentalLabel && <p>Experimental ONNX label: {experimentalLabel}. This can be wrong even on a clear image. It is excluded from the patient record.</p>}
    </details>}
    <small>Dictionary {String(report.dictionaryVersion)}</small>
  </section>;
}
