import React from 'react';
import { SCORE_PARAMETERS } from '../../../shared/oralScreening.js';
import { AlertTriangle, CircleCheck, FileText, List, Award, CircleDot, Droplet, Layers, MapPin, Sun, Info } from 'lucide-react';
import './synoptic.css';

const icons = [CircleDot, Droplet, Layers, MapPin, Sun, AlertTriangle];
const labels = ['Lesion appearance', 'Colour abnormality', 'Surface and texture', 'Anatomical location', 'Ulceration or growth', 'Visible warning signs'];
const severityLabel = { red: 'Critical', yellow: 'Needs clinician review', green: 'Routine review', unknown: 'Unable to assess' };

export default function SynopticReport({ report }) {
  const limited = report.imageQuality === 'INADEQUATE' || report.classification === 'INDETERMINATE';
  const urgent = ['HIGH_PRIORITY', 'CRITICAL_URGENT'].includes(report.urgency) || ['SUSPICIOUS_MALIGNANCY', 'OPMD_HIGH_RISK'].includes(report.classification);
  const tier = limited ? 'Indeterminate - clinician review' : urgent ? 'Urgent specialist review' : report.urgency === 'ROUTINE' ? 'Routine clinician review' : 'Moderate concern \u2014 priority clinician review';
  const score = report.screeningScore;
  const overallSeverity = limited ? 'unknown' : urgent ? 'red' : report.urgency === 'ROUTINE' ? 'green' : 'yellow';
  const rubricSeverity = (value, maximum) => !limited && Number.isInteger(value) ? (value === 0 ? 'green' : value >= maximum ? 'red' : 'yellow') : 'unknown';
  const list = (items) => <ul>{[...new Set(items || [])].map((item) => <li key={item}>{item}</li>)}</ul>;

  return <section className="oral-synoptic" aria-label="Oral screening results">
    <header data-tier={limited ? 'unknown' : urgent ? 'urgent' : report.urgency}>
      <div><AlertTriangle /><span><small>Triage &amp; referral urgency</small><strong>{tier}</strong></span></div>
      <div className="oral-criticality" data-severity={overallSeverity}><span className="oral-severity-dot" aria-hidden="true" /><span><small>Visual criticality</small><strong>{severityLabel[overallSeverity]}</strong><small>Colour-coded visual screening result</small></span></div>
      <div className="oral-quality" data-quality={report.imageQuality}>{report.imageQuality === 'ADEQUATE' ? <CircleCheck /> : <AlertTriangle />}<span><small>Image quality</small><strong>{report.imageQuality}</strong></span></div>
    </header>
    <div className="oral-columns"><div>
      <article><h4><MapPin />Clinical parameters</h4><dl>
        <dt>Approximate lesion dimensions</dt><dd>{report.measuredDimensionsMm ? `${report.measuredDimensionsMm.join(' x ')} mm (clinician measurement)` : 'Unmeasured (photo has no verified scale).'}</dd>
        <dt>Anatomical sub-site</dt><dd>{report.anatomicalSite}</dd>
        <dt>OPMD mapping</dt><dd>{limited ? 'Indeterminate on this view.' : report.opmdMapping || 'Mapping unavailable for this report.'}</dd>
      </dl></article>
      <article><h4><List />Clinical differentials (not diagnoses)</h4>{list(report.possibleConditions || report.differentialConsiderations)}</article>
    </div><article className="oral-rubric"><h4><Award />Auditable 6-point visual rubric</h4><div className="oral-grid">{SCORE_PARAMETERS.map(([key, maximum], index) => {
      const Icon = icons[index]; const severity = rubricSeverity(score?.[key]?.score, maximum);
      return <div key={key} data-severity={severity} title={limited ? undefined : score?.[key]?.rationale}><Icon /><b>{labels[index]}</b><span className="oral-severity-dot" aria-label={`${labels[index]}: ${severityLabel[severity]}`} /></div>;
    })}</div>
      <section style={{ marginTop: 14 }}><h4><FileText />Oncology Triage</h4><dl>
        <dt>Subjective</dt><dd>{report.reportedHistory || 'History unreported'}</dd>
        <dt>Objective</dt><dd>{report.clinicalObservation || report.clinicalCaseDescription} {report.imageRejectionReason !== 'None' && report.imageRejectionReason}</dd>
        <dt>Assessment</dt><dd>{report.clinicalImpression} {report.warningSigns?.join(' ')}</dd>
        <dt>Plan</dt><dd>{list(report.clinicalActionPlan)}</dd>
      </dl></section></article></div>
    <section className="oral-severity-legend" aria-label="Visual criticality colour legend"><strong>Visual criticality legend</strong><span><i data-severity="red" />Red: critical - urgent specialist review</span><span><i data-severity="yellow" />Yellow: concern - clinician review needed</span><span><i data-severity="green" />Green: no high-risk visual feature - routine review</span></section>
    <footer><Info />Visual screening only - cannot assess induration (palpation), lesion chronicity, or cervical lymph nodes. Not a diagnostic test; biopsy is required for confirmation.</footer>
  </section>;
}
