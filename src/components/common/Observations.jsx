import React from 'react';

export default function Observations({subjective,objective,assessment,plan}) {
  return <dl>
    <dt>Subjective</dt><dd>{subjective || 'History unreported'}</dd>
    <dt>Objective</dt><dd>{objective || 'Not recorded'}</dd>
    <dt>Assessment</dt><dd>{assessment || 'Pending review'}</dd>
    <dt>Plan</dt><dd>{plan || 'Pending review'}</dd>
  </dl>;
}
