import React from 'react';
import { dictionary } from '../../../aarogya-drishti-ai/src/dictionary.ts';

export default function OfflineOralReport({report, language, experimentalLabel}) {
  if (report?.status !== 'pending_clinician_review') return null;
  const te=language==='te';
  const cards = dictionary.version === report.dictionaryVersion && Array.isArray(report.cards)
    ? dictionary.qa_knowledge_base.filter(c=>report.cards.includes(c.id)) : [];
  return <section style={{padding:14,background:'#effaf8',color:'#164e48',borderRadius:10,marginTop:10,fontSize:14}}>
    <strong>{te?'ఆఫ్‌లైన్ నివేదిక · వైద్య సమీక్ష అవసరం':'Offline report · Clinician review needed'}</strong>
    <p>{te?'ఫోటో నాణ్యత తనిఖీ పూర్తయింది. ఇది నిర్ధారణ కాదు.':'Photo quality checks passed. The model cannot verify that this is an oral image. No clinical classification or referral decision was made.'}</p>
    <div>Brightness {Number(report.quality?.brightness)} / 255 · Glare {Number(report.quality?.glare)}% · Detail {Number(report.quality?.detail)}</div>
    {cards.map(card=><p key={card.id}><strong>{card.question[te?'te':'en']}</strong> {card.answer[te?'te':'en']} <small>{card.id} / {card.source}</small></p>)}
    {experimentalLabel && <details><summary>Research output · Unvalidated</summary>
      <p>Experimental ONNX label: {experimentalLabel}. This can be wrong even on a clear image. It is excluded from the patient record.</p>
    </details>}
    <small>On-device ONNX · Dictionary {String(report.dictionaryVersion)}</small>
  </section>;
}
