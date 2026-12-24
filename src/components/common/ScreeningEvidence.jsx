import React from 'react';

export default function ScreeningEvidence({offline = false, te = false, agreement, sample}) {
  const signed = agreement?.signedAt && agreement?.clinicianName;
  const review = signed && agreement.status === 'agreed' ? 'Referral agreed'
    : signed && agreement.status === 'deferred' ? 'Referral deferred' : null;
  return <aside aria-label={te ? 'నివేదిక వివరాలు' : 'How to read this report'}
    style={{marginBlock:10, padding:12, borderLeft:'4px solid #036b75', background:'#f0fdfa', lineHeight:1.5}}>
    <strong>{offline
      ? (te ? 'ఫోటో నాణ్యత మరియు నమోదు చేసిన వివరాలు' : 'Photo checks and intake details')
      : 'AI screening draft'}</strong>
    {offline
      ? (te ? 'ఫోటో నాణ్యత కొలతలు వ్యాధి సంభావ్యతను లేదా మోడల్ కచ్చితత్వాన్ని సూచించవు.'
        : 'Photo quality measurements describe the image. They cannot tell you the likelihood of disease or how accurate the model is.')
      : 'The colours and referral priority reflect a model prediction. This report provides no validated probability of disease or accuracy estimate for the online model.'}
    <div style={{marginTop:6}}>
      {sample ? (te ? 'నమూనా చిత్రం మాత్రమే' : 'Sample image only')
        : review ? `Clinician review · ${review} · ${agreement.clinicianName} · ${agreement.signedAt}`
          : (te ? 'వైద్య సమీక్ష అవసరం' : 'Clinician review required')}
    </div>
    {import.meta.env.VITE_SYNTHETIC_TRIAL === '1' && <div data-no-print="true" style={{marginTop:6}}>
      <a href="/model-audit" target="_blank" rel="noopener noreferrer">{te ? 'మోడల్ ఆడిట్ చూడండి' : 'View model audit'}</a>
      {' · '}{te ? 'ఆఫ్‌లైన్ మోడల్ పరీక్ష ఫలితాలు మాత్రమే' : 'Offline model test results only. These results do not apply to the online model or an individual photo.'}
    </div>}
  </aside>;
}
