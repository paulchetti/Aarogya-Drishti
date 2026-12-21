import React, {useState} from 'react';
import {evaluatePrivatePhoto} from '../../services/privatePhotoPilot';

export default function PrivatePhotoPilot({image}) {
  const [allowed, setAllowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  async function run(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !allowed || busy) return;
    setBusy(true);
    setResult('');
    try {
      setResult('Experimental pattern match · ' + await evaluatePrivatePhoto(file,image));
    } catch {
      setResult('Could not run the pilot. Check the private model file and device setup.');
    } finally {
      setBusy(false);
    }
  }
  return <details data-no-print="true" style={{marginBlock:16, padding:14, background:'#fffbeb', borderRadius:10}}>
    <summary>Private photo model · Research only</summary>
    <p>This pilot missed 12 of 126 flagged-category images in internal testing. It cannot diagnose or exclude cancer. Results are kept out of reports and patient records.</p>
    <label><input type="checkbox" checked={allowed} disabled={busy}
      onChange={event=>{setResult('');setAllowed(event.target.checked);}}/> I have permission to test this de-identified oral photo for research.</label>
    {allowed && <label style={{display:'block',marginBlock:12}}>Select the local Aarogya-photo-pilot.onnx file
      <input style={{maxWidth:'100%',display:'block'}} type="file" accept=".onnx" disabled={busy} onChange={run}/>
    </label>}
    <p role="status">{busy ? 'Running locally…' : result}</p>
  </details>;
}
