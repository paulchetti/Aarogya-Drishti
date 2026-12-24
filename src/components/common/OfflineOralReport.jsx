import { OralReview } from './OralReview';
import { summarizeDraft } from '../../services/reportLanguage';
import PipelineEvidence from './PipelineEvidence';
import React from 'react';
import { Award, CircleCheck, FileText, Info, List, MapPin } from 'lucide-react';
import './synoptic.css';
import ReportPrint from './ReportPrint';
import Observations from './Observations';
import ScreeningEvidence from './ScreeningEvidence';
import ScanReferences from './ScanReferences';
import { dictionary } from '../../../aarogya-drishti-ai/src/dictionary.ts';

export default function OfflineOralReport({report, language, experimentalLabel, sample, review, vision, visualReview}) {
  if (report?.status !== 'pending_clinician_review') return null;
  const te=language==='te';
  const cards = dictionary.version === report.dictionaryVersion && Array.isArray(report.cards)
    ? dictionary.qa_knowledge_base.filter(c=>report.cards.includes(c.id)) : [];
  const labels = te ? {
    ulcer:'నోటి పుండు', white_patch:'తెల్ల మచ్చ', red_patch:'ఎర్ర మచ్చ', trismus:'నోరు తెరవడం కష్టం',
    neckLump:'మెడలో గడ్డ', swallowingDifficulty:'మింగడంలో కష్టం', burning:'మంట', growth:'పెరుగుదల',
  } : {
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
    <p>{te ? 'పరిశోధన ముసాయిదా మాత్రమే. వైద్యుని సమీక్ష అవసరం.' : 'Research draft only. Clinical use requires independent clinician review.'}</p>
    {review && <strong>Research only · Unsigned manual entries · Evidence: {review.evidence || 'unspecified'}</strong>}
    <header data-tier="unknown">
      <div><Info/><div><small>{te?'స్థితి':'Report status'}</small>
        <strong>{te?'ఆఫ్‌లైన్ నివేదిక · వైద్య సమీక్ష అవసరం':'Offline report · Clinician review needed'}</strong></div></div>

      <div className="oral-quality" data-quality={checked?'ADEQUATE':'unknown'}>
        {checked?<CircleCheck/>:<Info/>}<div>Image quality<strong>{checked?'Basic checks passed':pending}</strong></div>
      </div>
    </header>
    <ScreeningEvidence offline te={te} sample={sample}/>
    {import.meta.env.VITE_SYNTHETIC_TRIAL==='1' && <ScanReferences report={report} offline te={te}/>}
    {visualReview}
    <article aria-label="Local report summary" style={{padding:16, background:'#f0fdfa', borderRadius:12, marginBlock:12, lineHeight:1.55}}>
      <h4>{te ? 'ఫోటో వివరాలు మరియు లక్షణాలు' : 'Photo and intake summary'}</h4>
      <p>{summarizeDraft({quality:q, region:report.region, site:site?.[te?'te':'en'], symptoms},te)}</p>
      <small>{te ? 'ఇవి ఫోటో కొలతలు మరియు నమోదు చేసిన వివరాలు మాత్రమే. వ్యాధి నిర్ధారణ కాదు.' :
        'Photo measurements and reported information only. A clear photo cannot rule out disease.'}</small>
    </article>
    <OralReview report={report} te={te}/>
    {vision && <details data-no-print="true"><summary>{te?'పరిశీలన వివరాలు':'Technical details'}</summary><PipelineEvidence vision={vision} review={review} te={te}/></details>}
    <details data-worksheet="" open={!!review}><summary>{te?'వైద్య సమీక్ష వివరాలు':'Clinical review worksheet'}</summary>
    <div className="oral-columns"><div>
      <article><h4><MapPin/>Clinical parameters</h4><dl>
        <dt>Approximate lesion dimensions</dt><dd>{/^[0-9]+([.][0-9]+)? x [0-9]+([.][0-9]+)?$/.test(review?.dimensions) ? review.dimensions+' mm (manual)' : 'Unmeasured'}</dd>
        <dt>Anatomical sub-site</dt><dd>{review?.site || (site ? site[te?'te':'en']+' (reported)' : pending)}</dd>
        <dt>OPMD mapping</dt><dd>{pending}</dd>
      </dl></article>
      <article><h4><List/>Clinical differentials (not diagnoses)</h4>
        {review?.differentials || 'Clinical assessment pending. Reference terms above are educational only.'}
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
        <section className="oral-indicator-group" data-group="context">
          <h5>Patient-reported symptoms &amp; context</h5>
          <p>{symptoms || 'No separate symptom entries recorded.'}</p>
          <p className="oral-context-exposures">{review?.history || history || 'History unreported'}</p>
        </section>
      </div>
      <h4><FileText/>Oncology triage</h4>
      <Observations subjective={review?.history || symptoms || history}
        objective={<>{review?.observations} {checked ? `Brightness ${q.brightness} / 255 · Glare ${q.glare}% · Detail ${q.detail}` : pending}.
          {' '}{modelRan?'Research model ran. Its output is excluded from clinical assessment.':'No validated lesion classification available.'}</>}
        assessment={te ? 'వ్యాధి ప్రమాద స్థాయిని అంచనా వేయలేదు.' : 'No disease risk level assigned. Clinical review pending.'}
        plan="Share the photo and intake with a clinician for review."/>
    </article></div></details>
    {!review && <p>{te?'నమోదైన వివరాలు':'Reported history'} · {history || pending}</p>}
    <footer><Info/>{te?'ఇది నిర్ధారణ కాదు. వైద్య సమీక్ష అవసరం.':'Offline draft only. Photo quality checks cannot establish a diagnosis or referral urgency.'}</footer>
    {cards.map(card=><p key={card.id}><strong>{card.question[te?'te':'en']}</strong> {card.answer[te?'te':'en']} <small>{card.id} / {card.source}</small></p>)}
    {(experimentalLabel || (review && vision?.mapperRan)) && <details><summary>Research output · Unvalidated</summary>
      {vision?.mapperRan && <p>Experimental site: {vision.site || "indeterminate"} · Feature candidates: {vision.features.join(", ") || "none above threshold"}</p>}
      {experimentalLabel && <p>Experimental ONNX label: {experimentalLabel}. This can be wrong even on a clear image. It is excluded from the patient record.</p>}
    </details>}
    <small>Dictionary {String(report.dictionaryVersion)}</small>
  </section>;
}
