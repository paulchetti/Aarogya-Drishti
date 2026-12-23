import DictionaryResearch from './DictionaryResearch';
import React from 'react';
import RegionPreview from './RegionPreview';
import {reviewPriority} from '../../services/oralReview';
import {dictionary} from '../../../aarogya-drishti-ai/src/dictionary.ts';

const sites = {tongue:/tongue/, cheek:/inner cheek/, lip:/lip/, floor:/floor of mouth/,
  gingiva:/^gums?$/, palate:/hard palate/};

export default function VisionChecklist({report,fields:f,image,expectedSite,te}) {
  const t=(en,tel)=>te?tel:en;
  const q=report.quality || {};
  const site=dictionary.sub_sites.find(s=>s.id===expectedSite);
  const pilot=f?.pilot;
  const modelSite=pilot?.site_candidate;
  const crossCheck={...sites,dental_arch:/teeth|gum/};
  const mismatch=(f && expectedSite && !sites[expectedSite]?.test(f.Location)) ||
    (modelSite && !crossCheck[modelSite]?.test(f.Location));
  const visible=f?.Finding==='visible';
  const uncertain=!f || f.View!=='oral' || f.gate!=='accepted' || f.Framing!=='complete'
    || mismatch || !visible || q.issue || q.darkPercent>=40;
  const region=report.region?.source==='manual' ? report.region : !uncertain && f.previewRegion;
  const details=visible && [
    [t('Colour','రంగు'),f.Color],[t('Surface','ఉపరితలం'),f.Surface],
    [t('Shape','ఆకారం'),f.Form],[t('Edge','అంచు'),f.Edge],[t('Count','సంఖ్య'),f.Count]
  ].filter(([,value])=>value).map(([name,value])=>name+' — '+value).join(' · ');
  const flags=visible && [f.Warning,f.Color==='red and white' && f.Color,
    ['rolled','irregular','raised'].includes(f.Edge) && f.Edge+' edge',
    ['ulcer like depression','swelling','lump','outward growth'].includes(f.Form) && f.Form
  ].filter(Boolean).join(' · ');
  const {level}=reviewPriority(report.symptoms,report.observations);
  const unknown=t('Unassessed','అంచనా వేయలేదు');
  const rows=[
    [t('Quality and view','ఫోటో నాణ్యత'),[
      Number.isFinite(q.brightness) && t('Brightness ','కాంతి ')+q.brightness+'/255',
      Number.isFinite(q.detail) && t('Detail ','స్పష్టత ')+q.detail,
      Number.isFinite(q.glare) && t('Glare ','మెరుపు ')+q.glare+'%',
      Number.isFinite(q.darkPercent) && t('Dark pixels ','చీకటి భాగం ')+q.darkPercent+'%',
      f && t('Framing — ','ఫ్రేమ్ — ')+f.Framing,
      f?.gate==='accepted' ? t('Oral check passed','నోటి తనిఖీ పూర్తి') : t('Oral view unverified','నోటి చిత్రం ధృవీకరించలేదు')
    ].filter(Boolean).join(' · ')],
    [t('Anatomy','నోటి భాగం'),[site && t('Selected — ','ఎంపిక — ')+site[te?'te':'en'],
      f && t('Model estimate — ','మోడల్ అంచనా — ')+f.Location,
      mismatch && t('Sites disagree. Confirm manually.','వివరాలు సరిపోలలేదు. తనిఖీ చేయండి.')].filter(Boolean).join(' · ')],
    [t('Distinct area','ప్రత్యేక భాగం'),f && [f.Finding,visible && f.Position,
      !region && t('No reliable outline','నమ్మదగిన హద్దు లేదు')].filter(Boolean).join(' · ')],
    [t('Provisional appearance','ప్రాథమిక పరిశీలన'),details],
    [t('Area and size','పరిమాణం'),(region ? region.framePercent+t('% of frame · ','% ఫోటోలో · ') : '')+
      t('Millimetres unavailable without a verified scale.','కొలమానం లేకుండా మిల్లీమీటర్లలో తెలియదు.')],
    [t('Features to verify','తనిఖీ చేయాల్సిన లక్షణాలు'),(flags ? flags+'. ' : '')+
      t('Check for other warning signs and ask about duration.','ఇతర లక్షణాలు, వ్యవధి అడగండి.')],
    [t('Visual pattern','దృశ్య నమూనా'),(!uncertain && f.Color && f.Form ? f.Color+' · '+f.Form+'. ' : '')+
      t('Clinical risk class withheld.','వైద్య ప్రమాద వర్గం నిర్ణయించలేదు.')],
    [t('Confidence','విశ్వసనీయత'),(uncertain ? t('Uncertain. Verify the view or retake the photo. ','అనిశ్చితం. మళ్లీ ఫోటో తీయండి. ') : '')+
      t('No calibrated probability.','ధృవీకరించిన సంభావ్యత లేదు.')],
    [t('Referral from reported findings','నమోదైన లక్షణాల ఆధారంగా'),{
      urgent:t('Urgent in-person assessment','తక్షణ వైద్య పరీక్ష అవసరం'),
      prompt:t('Arrange prompt clinical review','త్వరగా వైద్య పరీక్ష చేయించండి'),
      unassigned:t('Clinician review needed. Priority undetermined.','వైద్య సమీక్ష అవసరం. ప్రాధాన్యం తెలియదు.')
    }[level]]
  ];
  return <div>
    {f && <p className="vision-narrative">
      <strong>{t('Photo review','ఫోటో సమీక్ష')}</strong>{' · '}
      {visible ? [f.Position, f.Color, f.Surface, f.Form, f.Edge && f.Edge+t(' edge',' అంచు')].filter(Boolean).join(' · ') : unknown}
      {uncertain && <strong> — {t('Unverified view. Check the original photo.','ఫోటోను మళ్లీ తనిఖీ చేయండి.')}</strong>}
    </p>}
    {pilot && <DictionaryResearch image={image} te={te} pilot={{...pilot,
      dataset_folder_prediction:uncertain ? null : pilot.dataset_folder_prediction,
      showGrid:!uncertain && !report.region}}/>}
    {pilot && uncertain && <p>{t('Automatic highlights and folder match withheld because the view or finding is uncertain.',
      'చిత్రం లేదా లక్షణం స్పష్టంగా లేనందున ఆటోమేటిక్ గుర్తులు చూపడం లేదు.')}</p>}
    {f && Object.hasOwn(f,'pilot') && !pilot && <p>{t('Local research weights unavailable.','పరిశోధన మోడల్ అందుబాటులో లేదు.')}</p>}
    <RegionPreview image={image} region={region} te={te}/>
    <dl className="vision-checklist">{rows.map(([name,value],i)=><div key={name}>
      <dt>{i+1}. {name}</dt><dd>{value || unknown}</dd>
    </div>)}</dl>
  </div>;
}
