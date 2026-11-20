import React from 'react';
import { SCORE_PARAMETERS } from '../../../shared/oralScreening.js';
import './synoptic.css';

const labels = ['Lesion appearance', 'Colour abnormality', 'Surface and texture', 'Anatomical location', 'Ulceration or growth', 'Visible warning signs'];

export default function SynopticReport({ report }) {
  const limited = report.imageQuality === 'INADEQUATE' || report.classification === 'INDETERMINATE';
  const urgent = ['HIGH_PRIORITY', 'CRITICAL_URGENT'].includes(report.urgency) ||
    ['SUSPICIOUS_MALIGNANCY', 'OPMD_HIGH_RISK'].includes(report.classification);
  const tier = limited ? 'Indeterminate — clinician review' : urgent ? 'Urgent specialist review' :
    report.urgency === 'ROUTINE' ? 'Routine clinician review' : 'Moderate concern — priority clinician review';
  const score = report.screeningScore;
  const complete = !limited && SCORE_PARAMETERS.every(([key]) => Number.isInteger(score?.[key]?.score));
  const list = items => <ul>{[...new Set(items || [])].map(item => <li key={item}>{item}</li>)}</ul>;
  return <section className="oral-synoptic" aria-label="Oral screening results">
    <header data-tier={limited ? 'unknown' : urgent ? 'urgent' : report.urgency}>
      <div><small>Triage &amp; referral urgency</small><strong>{tier}</strong></div>
      <div><small>Visual feature index</small><strong>{complete ? score.totalScore + ' / 10' : 'Unavailable'}</strong><small>Illustrative visual index · not cancer probability</small></div>
      <div><small>Image quality</small><strong>{report.imageQuality}</strong></div>
    </header>
    <div className="oral-columns"><div>
      <article><h4>Synoptic lesion summary</h4><dl>
        <dt>Site</dt><dd>{report.anatomicalSite}</dd>
        <dt>Morphology</dt><dd>{report.clinicalObservation || report.clinicalCaseDescription}</dd>
        <dt>Warning signs</dt><dd>{report.warningSigns?.join(' ')}</dd>
      </dl></article>
      <article><h4>Clinical differentials</h4>{list(report.possibleConditions || report.differentialConsiderations)}</article>
      <article className="oral-action"><h4>Actionable next steps</h4>{limited && <p>{report.imageRejectionReason === 'None' ? 'Clinician review required.' : report.imageRejectionReason}</p>}{list(report.clinicalActionPlan)}</article>
    </div><article><h4>Six-point visual rubric</h4><div className="oral-grid">{SCORE_PARAMETERS.map(([key,max],i) =>
      <div key={key}><b>{labels[i]}</b><strong>{limited || score?.[key]?.score == null ? 'Unavailable' : score[key].score + '/' + max}</strong>{!limited && <small>{score?.[key]?.rationale}</small>}</div>)}</div></article></div>
    <footer>Visual screening only — cannot assess induration (palpation), lesion chronicity, or cervical lymph nodes. Not a diagnostic test; biopsy is required for confirmation.</footer>
  </section>;
}
