import React from 'react';
import styles from './synoptic.css?inline';

// Isolate one report from registration fields, photos and other records.
export function printReport(section) {
  const copy = section.cloneNode(true);
  copy.querySelectorAll('button, details:not([data-worksheet]), [data-no-print]').forEach(node => node.remove());
  copy.querySelectorAll('[data-worksheet]').forEach(node => { node.open = true; });
  const frame = document.createElement('iframe');
  frame.title = 'Screening print preview';
  frame.style.cssText = 'position:fixed;left:-10000px;width:800px;height:1000px;border:0';
  document.body.append(frame);
  const doc = frame.contentDocument;
  doc.title = 'Aarogya Drishti screening report';
  const style = doc.createElement('style');
  style.textContent = styles + `
    @page { margin: 12mm }
    body { font: 14px/1.45 system-ui; overflow-wrap:anywhere }
    .oral-columns { display:block }
    header, footer, .oral-indicator-group, article:not(.oral-rubric) { break-inside:avoid }
    h4, h5 { break-after:avoid }
    .oral-synoptic dl { grid-template-columns:35% 1fr }
    * { print-color-adjust:exact; -webkit-print-color-adjust:exact }
  `;
  doc.head.append(style);
  doc.body.append(copy);
  const win = frame.contentWindow;
  win.addEventListener('afterprint', () => frame.remove(), {once:true});
  try {
    win.print();
  } catch (error) {
    frame.remove();
    throw error;
  }
}

export default function ReportPrint({offline, sample, createdAt}) {
  return <div style={{marginBottom:12}}>
    <strong>Aarogya Drishti · {offline ? 'On-device draft' : 'Online screening report'}</strong>
    {sample && <strong>Demonstration sample · Not a patient record</strong>}
    {createdAt && <small>{new Date(createdAt).toLocaleString()}</small>}
    <button type="button" style={{marginTop:8,padding:'9px 14px',border:0,borderRadius:7,background:'#075d56',color:'white',cursor:'pointer'}}
      onClick={event => printReport(event.currentTarget.closest('.oral-synoptic'))}>
      Print / Save as PDF
    </button>
  </div>;
}
