import React from 'react';
import { SCORE_PARAMETERS } from '../../../shared/oralScreening.js';
import { AlertTriangle, ChartNoAxesColumnIncreasing, CircleCheck, FileText, List, CalendarDays, Award, CircleDot, Droplet, Layers, MapPin, Sun, Info } from 'lucide-react';
import './synoptic.css';

const icons = [CircleDot, Droplet, Layers, MapPin, Sun, AlertTriangle];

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
      <div><AlertTriangle/><span><small>Triage &amp; referral urgency</small><strong>{tier}</strong></span></div>
      <div><ChartNoAxesColumnIncreasing/><span><b>Visual Feature Index </b><strong>{complete ? score.totalScore + ' / 10' : 'Unavailable'}</strong><small>Illustrative visual index · not cancer probability</small></span></div>
      <div className="oral-quality" data-quality={report.imageQuality}>{report.imageQuality === 'ADEQUATE' ? <CircleCheck/> : <AlertTriangle/>}<span><small>Image quality</small><strong>{report.imageQuality}</strong></span></div>
    </header>
    <div className="oral-columns"><div>
      <article><h4><MapPin/>Clinical parameters</h4><dl>
        <dt>Approximate lesion dimensions</dt><dd>{report.measuredDimensionsMm ? report.measuredDimensionsMm.join(' × ')+' mm (clinician measurement)' : 'Unmeasured · no calibrated scale supplied.'}</dd>
        <dt>Anatomical sub-site</dt><dd>{report.anatomicalSite}</dd>
        <dt>OPMD mapping</dt><dd>{limited ? 'Indeterminate on this view.' : report.opmdMapping || 'Mapping unavailable for this report.'}</dd>
      </dl></article>
      <article><h4><List/>Clinical differentials (not diagnoses)</h4>{list(report.possibleConditions || report.differentialConsiderations)}</article>
    </div><article className="oral-rubric"><h4><Award/>Auditable 6-point visual rubric</h4><div className="oral-grid">{SCORE_PARAMETERS.map(([key,max],i) => { const Icon = icons[i]; return (
      <div key={key} title={limited ? undefined : score?.[key]?.rationale}><Icon/><b>{labels[i]}</b><strong>{limited || score?.[key]?.score == null ? 'Unavailable' : score[key].score + '/' + max}</strong></div>); })}</div>
      <section style={{marginTop:14}}><h4><FileText/>SOAP · Oncology triage</h4><dl>
        <dt>S · Subjective</dt><dd>{report.reportedHistory || 'History unreported'}</dd>
        <dt>O · Objective</dt><dd>{report.clinicalObservation || report.clinicalCaseDescription} {report.imageRejectionReason !== 'None' && report.imageRejectionReason}</dd>
        <dt>A · Assessment</dt><dd>{report.clinicalImpression} {report.warningSigns?.join(' ')}</dd>
        <dt>P · Plan</dt><dd>{list(report.clinicalActionPlan)}</dd>
      </dl></section></article></div>
    <footer><Info/>Visual screening only — cannot assess induration (palpation), lesion chronicity, or cervical lymph nodes. Not a diagnostic test; biopsy is required for confirmation.</footer>
  </section>;
}
