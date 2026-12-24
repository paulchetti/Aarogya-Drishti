import {displayAiLabel} from '../../services/aiDisplay';
import React from 'react';
import { SCORE_PARAMETERS } from '../../../shared/oralScreening.js';
import { AlertTriangle, CircleCheck, FileText, List, Award, MapPin, Info } from 'lucide-react';
import './synoptic.css';
import ReportPrint from './ReportPrint';
import Observations from './Observations';
import ScreeningEvidence from './ScreeningEvidence';
import ScanReferences from './ScanReferences';

const labels = ['Lesion appearance', 'Colour abnormality', 'Surface and texture', 'Anatomical location', 'Ulceration or growth', 'Visible warning signs'];
const severityLabel = { red: 'Critical', yellow: 'Needs clinician review', green: 'Routine review', unknown: 'Unable to assess' };

export default function SynopticReport({ report, sample, printPatient }) {
  const limited = report.imageQuality === 'INADEQUATE' || report.classification === 'INDETERMINATE';
  const urgent = ['HIGH_PRIORITY', 'CRITICAL_URGENT'].includes(report.urgency) || ['SUSPICIOUS_MALIGNANCY', 'OPMD_HIGH_RISK'].includes(report.classification);
  const tier = limited ? 'Indeterminate - clinician review' : urgent ? 'Urgent specialist review' : report.urgency === 'ROUTINE' ? 'Routine clinician review' : 'Moderate concern \u2014 priority clinician review';
  const score = report.screeningScore;
  const overallSeverity = limited ? 'unknown' : urgent ? 'red' : report.urgency === 'ROUTINE' ? 'green' : 'yellow';
  const biopsyRecommended = !limited && urgent;
  const rubricSeverity = (value, maximum) => !limited && Number.isInteger(value) ? (value === 0 ? 'green' : value >= maximum ? 'red' : 'yellow') : 'unknown';
  const visualIndicators = SCORE_PARAMETERS.map(([key, maximum], index) => ({
    key,
    label: labels[index],
    severity: rubricSeverity(score?.[key]?.score, maximum),
    rationale: score?.[key]?.rationale,
  }));
  const escalationIndicators = visualIndicators.filter(({ key, severity }) =>
    key !== 'anatomicalLocation' && (severity === 'red' || severity === 'yellow')
  );
  const reportedHistoryItems = String(report.reportedHistory || '')
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean);
  const reportedSymptoms = reportedHistoryItems.filter((item) => /^reported symptom:/i.test(item));
  const reportedExposures = reportedHistoryItems.filter((item) => !/^reported symptom:/i.test(item));
  const list = (items) => <ul>{[...new Set(items || [])].map((item) => <li key={item}>{item}</li>)}</ul>;

  return <section className="oral-synoptic" aria-label="Oral screening results">
    <ReportPrint sample={sample} createdAt={report.timestamp} printPatient={printPatient}/>
    <ScreeningEvidence agreement={report.doctorAgreement} sample={sample}/>
    {typeof report.modelUsed === 'string' && <p>Analysis model · {displayAiLabel(report.modelUsed)}</p>}
    {limited && <p role="alert">Unable to assess this photo reliably. {report.imageRejectionReason && report.imageRejectionReason !== 'None' ? report.imageRejectionReason : 'Request an in-person review.'}</p>}
    <header data-tier={limited ? 'unknown' : urgent ? 'urgent' : report.urgency}>
      <div><AlertTriangle /><span><small>AI-suggested referral priority</small><strong>{tier}</strong></span></div>
      <div className="oral-criticality" data-severity={overallSeverity}><span className="oral-severity-dot" aria-hidden="true" /><span><small>Visual criticality</small><strong>{severityLabel[overallSeverity]}</strong><small>Colour-coded visual screening result</small></span></div>
      <div className="oral-quality" data-quality={report.imageQuality}>{report.imageQuality === 'ADEQUATE' ? <CircleCheck /> : <AlertTriangle />}<span><small>Image quality</small><strong>{report.imageQuality}</strong></span></div>
    </header>
    {import.meta.env.VITE_SYNTHETIC_TRIAL==='1' && <ScanReferences report={report}/>}
    <div className="oral-columns"><div>
      <article><h4><MapPin />Clinical parameters</h4><dl>
        <dt>Approximate lesion dimensions</dt><dd>{report.measuredDimensionsMm ? `${report.measuredDimensionsMm.join(' x ')} mm (clinician measurement)` : 'Unmeasured (photo has no verified scale).'}</dd>
        <dt>Anatomical sub-site</dt><dd>{report.anatomicalSite}</dd>
        <dt>OPMD mapping</dt><dd>{limited ? 'Indeterminate on this view.' : report.opmdMapping || 'Mapping unavailable for this report.'}</dd>
      </dl></article>
      <article><h4><List />Clinical differentials (not diagnoses)</h4>{limited ? <p>Insufficient evidence for a differential.</p> : list(report.possibleConditions || report.differentialConsiderations)}</article>
      <article className="oral-biopsy-recommendation" data-recommended={biopsyRecommended}><h4><FileText />Biopsy recommendation</h4>
        {biopsyRecommended ? <dl>
          <dt>Diagnostic step</dt><dd>Specialist assessment to determine whether a biopsy is needed</dd>
          <dt>Referral specialty</dt><dd>Oral and maxillofacial surgery / ENT head and neck</dd>
          <dt>Sampling approach</dt><dd>To be determined during clinical examination</dd>
          <dt>Pathology status</dt><dd>Histopathology required for definitive diagnosis</dd>
        </dl> : <p>No urgent biopsy recommendation is generated from this visual screen. The treating clinician determines follow-up, referral, or biopsy after examination.</p>}
        <small>The photograph cannot determine the exact biopsy site or replace clinical examination.</small>
      </article>
    </div><article className="oral-rubric"><h4><Award />Visual findings for referral</h4><div className="oral-indicator-groups">
      <section className="oral-indicator-group" data-group="critical"><h5>Critical features present</h5>{escalationIndicators.length ? <ul>{escalationIndicators.map(({ key, label, severity, rationale }) => <li key={key} title={rationale}><span className="oral-severity-dot" data-severity={severity} aria-hidden="true" />{label}</li>)}</ul> : <p>{limited ? 'Visual features could not be assessed.' : 'No escalation-driving visual feature identified from this image.'}</p>}</section>
      <section className="oral-indicator-group" data-group="context"><h5>Patient-reported symptoms &amp; context</h5>{reportedSymptoms.length ? <ul>{reportedSymptoms.map((item) => <li key={item}><span className="oral-severity-dot" data-severity="yellow" aria-hidden="true" />{item.replace(/^reported symptom:\s*/i, '')}</li>)}</ul> : <p>No patient-reported symptoms were recorded.</p>}{reportedExposures.length > 0 && <p className="oral-context-exposures"><strong>Reported context:</strong> {reportedExposures.join('; ')}</p>}<p className="oral-context-note">These symptoms can be associated with irritation or mucosal disease, but their cause cannot be determined from a photograph and requires clinical examination.</p></section>
    </div>
      <section style={{ marginTop: 14 }}><h4><FileText />Oncology Triage</h4>
        <Observations subjective={report.reportedHistory}
          objective={<>{report.clinicalObservation || report.clinicalCaseDescription} {report.imageRejectionReason !== 'None' && report.imageRejectionReason}</>}
          assessment={limited ? 'Indeterminate. Clinician review required.' : <>{report.clinicalImpression} {report.warningSigns?.join(' ')}</>}
          plan={limited ? 'Arrange clinician review and obtain a clearer image if possible.' : list(report.clinicalActionPlan)}/>
      </section></article></div>
    <section className="oral-severity-legend" aria-label="Visual criticality colour legend"><strong>Visual criticality legend</strong><span><i data-severity="red" />Red: critical - urgent specialist review</span><span><i data-severity="yellow" />Yellow: concern - clinician review needed</span><span><i data-severity="green" />Green: no high-risk visual feature - routine review</span></section>
    <footer><Info />Visual screening only - cannot assess induration (palpation), lesion chronicity, or cervical lymph nodes. Not a diagnostic test; biopsy is required for confirmation.</footer>
  </section>;
}
