import React from 'react';

const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;

export default function RegionPreview({image, region, te = false}) {
  if (typeof image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/i.test(image)) return null;
  const {box, framePercent, source, polygon} = region || {};
  if (!Array.isArray(box) || box.length !== 4 || !box.every(fraction) ||
      box[2] <= box[0] || box[3] <= box[1] || !Number.isFinite(framePercent) ||
      framePercent <= 0 || framePercent > 100 || !['manual','experimental'].includes(source)) return null;
  const manual = source === 'manual';
  const showPolygon = manual && Array.isArray(polygon) && polygon.length >= 3 && polygon.length <= 256 &&
    polygon.every(p => fraction(p?.x) && fraction(p?.y));
  const label = manual
    ? (te ? 'చేతితో గుర్తించిన ప్రాంతం' : 'Manually outlined region')
    : (te ? 'ప్రయోగాత్మక గుర్తింపు' : 'Experimental region');
  return <figure data-no-print style={{margin:'12px 0',breakInside:'avoid'}}>
    <div style={{position:'relative',maxWidth:540,margin:'auto'}}>
      <img src={image} alt={label} style={{display:'block',width:'100%',height:'auto'}}/>
      <svg aria-hidden="true" style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'}}
        viewBox="0 0 100 100" preserveAspectRatio="none">
        <rect x={100*box[0]} y={100*box[1]} width={100*(box[2]-box[0])} height={100*(box[3]-box[1])}
          fill="none" stroke="#ffce48" strokeDasharray="6 3" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        {showPolygon && <polygon points={polygon.map(({x,y})=>[x*100,y*100].join(',')).join(' ')}
          stroke="#48ffff" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="#12faff24" fillRule="evenodd"/>}
      </svg>
    </div>
    <figcaption style={{marginTop:6,lineHeight:1.5}}>
      <strong>{label}</strong> · {te ? `ఫోటోలో సుమారు ${framePercent}%` : `About ${framePercent}% of the photo`}.
      {' '}{te ? 'వైద్యుని సమీక్ష కోసం మాత్రమే. గీతలు ప్రాంతాన్ని సూచిస్తాయి. అసలు పరిమాణం తెలియదు.' :
        'For clinician review only. The dashed box shows location. Physical size is unknown.'}
    </figcaption>
  </figure>;
}
