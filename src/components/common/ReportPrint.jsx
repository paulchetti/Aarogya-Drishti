import React from 'react';
import styles from './synoptic.css?inline';
import { isClinicalMedia, loadClinicalMedia } from '../../services/clinicalMedia';

// Add identifying details only to the selected report's temporary print frame.
export function printReport(section, patient) {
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
    .print-patient { display:flex; align-items:center; gap:6mm; padding:4mm 0;
      border-block:1px solid #94a3b8; margin:3mm 0; break-inside:avoid }
    .print-patient div { flex:1; min-width:0 }
    .print-patient img { width:72mm; height:48mm; object-fit:contain }
    header, footer, .oral-indicator-group, article:not(.oral-rubric) { break-inside:avoid }
    h4, h5 { break-after:avoid }
    .oral-synoptic dl { grid-template-columns:35% 1fr }
    * { print-color-adjust:exact; -webkit-print-color-adjust:exact }
  `;
  doc.head.append(style);
  doc.body.append(copy);
  const win = frame.contentWindow;
  win.addEventListener('afterprint', () => frame.remove(), {once:true});
  function print() {
    try {
      win.print();
    } catch (error) {
      frame.remove();
      throw error;
    }
  }
  if (!patient) return print();
  const row = doc.createElement('div');
  row.className = 'print-patient';
  const details = doc.createElement('div');
  const fields = [
    ['Patient name', patient.name],
    ['Mobile number', patient.mobile],
  ];
  if (patient.id) fields.push(['Patient ID', patient.id]);
  for (const [label, value] of fields) {
    const line = doc.createElement('p');
    const title = doc.createElement('strong');
    title.textContent = label + ': ';
    line.append(title, String(value ?? '').trim() || 'Not provided');
    details.append(line);
  }
  row.append(details);
  copy.firstElementChild.after(row);
  if (!patient.photo) {
    row.append('No photo linked to this screening.');
    return print();
  }
  const image = doc.createElement('img');
  image.alt = 'Oral photograph used for this screening';
  let objectUrl;
  function finish() {
    if (objectUrl) URL.revokeObjectURL?.(objectUrl);
    if (frame.isConnected) print();
  }
  image.onload = finish;
  image.onerror = () => {
    image.replaceWith('Screening photo unavailable.');
    finish();
  };
  row.append(image);
  if (isClinicalMedia(patient.photo)) {
    loadClinicalMedia(patient.photo).then(url => {
      if (!frame.isConnected) return URL.revokeObjectURL?.(url);
      objectUrl = url;
      image.src = url;
    }, image.onerror);
  } else {
    image.src = patient.photo;
  }
}

export default function ReportPrint({offline, sample, createdAt, printPatient}) {
  return <div style={{marginBottom:12}}>
    <strong>Aarogya Drishti · {offline ? 'On-device draft' : 'Online screening report'}</strong>
    {!sample && <p>Screening draft only. A clinician must review these findings before use.</p>}
    {sample && <strong>Demonstration sample · Not a patient record</strong>}
    {createdAt && <small>{new Date(createdAt).toLocaleString()}</small>}
    <button type="button" style={{marginTop:8,padding:'9px 14px',border:0,borderRadius:7,background:'#075d56',color:'white',cursor:'pointer'}}
      onClick={event => printReport(event.currentTarget.closest('.oral-synoptic'), offline || sample ? null : printPatient)}>
      Print / Save as PDF
    </button>
  </div>;
}
