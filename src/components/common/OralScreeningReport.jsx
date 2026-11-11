import React from 'react';

const SCORE_ITEMS = [
  ['lesionAppearance', 'Lesion appearance'],
  ['colourAbnormality', 'Colour abnormality'],
  ['surfaceTexture', 'Surface and texture'],
  ['anatomicalLocation', 'Anatomical location'],
  ['ulcerationOrGrowth', 'Ulceration or abnormal growth'],
  ['visibleWarningSigns', 'Visible warning signs'],
];

const RISK_LABELS = {
  LOW_VISUAL_CONCERN: 'Low visual concern (0–2)',
  MODERATE_VISUAL_CONCERN: 'Moderate visual concern (3–5)',
  HIGH_VISUAL_CONCERN: 'High visual concern (6–8)',
  VERY_HIGH_VISUAL_CONCERN: 'Very high visual concern (9–10)',
  UNAVAILABLE: 'Unavailable — one or more parameters could not be assessed',
};

function ReportList({ items }) {
  if (!Array.isArray(items) || items.length === 0) return <p>Unavailable.</p>;
  return (
    <ul style={{ margin: '5px 0 0', paddingLeft: '20px' }}>
      {items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
    </ul>
  );
}

function ReportSection({ number, title, children }) {
  return (
    <section style={{ borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
      <h3 style={{ margin: '0 0 6px', color: '#0f172a', fontSize: '14px' }}>
        {number}. {title}
      </h3>
      <div style={{ color: '#334155', fontSize: '12px', lineHeight: 1.55 }}>
        {children || 'Unavailable.'}
      </div>
    </section>
  );
}

export default function OralScreeningReport({ report, isDemo = false }) {
  if (!report) return null;
  const score = report.screeningScore;

  return (
    <div
      aria-label="Complete oral screening report"
      style={{
        display: 'grid',
        gap: '12px',
        marginTop: '12px',
        padding: '14px',
        border: '1px solid #cbd5e1',
        borderRadius: '10px',
        background: '#fff',
      }}
    >
      {isDemo && (
        <div role="note" style={{ padding: '9px 11px', borderRadius: '8px', background: '#eff6ff', color: '#1e40af', fontSize: '12px', lineHeight: 1.5 }}>
          <strong>Demo image — not a patient analysis.</strong> The report below describes only the sample image and must not be used as a patient record or clinical finding.
        </div>
      )}
      <div role="note" style={{ padding: '9px 11px', borderRadius: '8px', background: '#fff7ed', color: '#9a3412', fontSize: '12px', lineHeight: 1.5 }}>
        <strong>Image-based screening only—not a diagnosis.</strong> This report cannot confirm or rule out cancer. A low visual score also does not rule out cancer; clinical assessment is required.
      </div>

      <ReportSection number="1" title="Clinical observation">
        <p style={{ margin: 0 }}>{report.clinicalObservation || report.clinicalCaseDescription || 'Unavailable from this image.'}</p>
        {report.imageQuality !== 'ADEQUATE' && (
          <p style={{ margin: '7px 0 0', color: '#9a3412' }}>
            Image quality: {report.imageQuality || 'Not reported'}. {report.imageRejectionReason}
          </p>
        )}
      </ReportSection>

      <ReportSection number="2" title="Possible conditions (differentials, not diagnoses)">
        <ReportList items={report.possibleConditions || report.differentialConsiderations} />
      </ReportSection>

      <ReportSection number="3" title="Clinical significance">
        <p style={{ margin: 0 }}>{report.clinicalSignificance || report.anatomicalSignificance || 'Unavailable.'}</p>
      </ReportSection>

      <ReportSection number="4" title="Oral cancer risk factors">
        <ReportList items={report.riskFactors} />
        {report.riskFactorCorrelation && <p style={{ margin: '7px 0 0' }}><strong>Reported patient history:</strong> {report.riskFactorCorrelation}</p>}
      </ReportSection>

      <ReportSection number="5" title="Warning signs">
        <ReportList items={report.warningSigns} />
      </ReportSection>

      <ReportSection number="6" title="Recommended examination and next steps">
        <ReportList items={report.clinicalActionPlan} />
      </ReportSection>

      <ReportSection number="7" title="Illustrative image-assessment score">
        {score ? (
          <>
            <div style={{ marginBottom: '8px', fontWeight: 800 }}>
              {score.riskClassification === 'UNAVAILABLE' && score.totalScore !== null ? 'Partial total' : 'Total'}: {score.totalScore === null ? 'Unavailable' : `${score.totalScore}/10`} — {RISK_LABELS[score.riskClassification] || 'Unavailable'}
            </div>
            <div style={{ display: 'grid', gap: '6px' }}>
              {SCORE_ITEMS.map(([key, label]) => {
                const item = score[key];
                return (
                  <div key={key} style={{ padding: '7px 9px', borderRadius: '6px', background: '#f8fafc' }}>
                    <strong>{label}: {item?.score === null || item?.score === undefined ? 'Unavailable' : item.score}</strong>
                    <div>{item?.rationale || 'Unavailable from this image.'}</div>
                  </div>
                );
              })}
            </div>
            <p style={{ margin: '8px 0 0' }}>{score.explanation || report.scoreExplanation}</p>
          </>
        ) : (
          <p style={{ margin: 0 }}>{report.scoreExplanation || 'Score unavailable.'}</p>
        )}
        <p style={{ margin: '7px 0 0', fontWeight: 700 }}>
          This illustrative score is not a validated risk prediction or diagnostic test. Missing information is not scored as normal, and a low score cannot rule out cancer.
        </p>
      </ReportSection>

      <ReportSection number="8" title="Final clinical summary">
        <p style={{ margin: 0 }}>{report.summaryNarrative || 'Unavailable.'}</p>
      </ReportSection>
    </div>
  );
}
