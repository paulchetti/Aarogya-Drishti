import React, { useState } from 'react';
import { apiRequest } from '../../services/apiClient';

export default function ResearchTools({ intake }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [rows, setRows] = useState([]);
  const [output, setOutput] = useState(null);
  async function request(path, body) {
    const response = await apiRequest('/research/' + path, body ? {method:'POST', body} : {});
    if (!response.ok) throw Error(response.data?.message || 'Research access unavailable. Check server settings and employee sign-in.');
    return response.data;
  }
  async function run(action) {
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function refresh() {
    const data = await request('reviews');
    setRows(data.reviews);
    setMessage(data.reviews.length ? 'Queue refreshed.' : 'No research submissions.');
  }
  async function sample() {
    setOutput(null);
    const response = await fetch('/samples/sample_buccal.jpg');
    if (!response.ok) throw Error('Demo image unavailable.');
    const blob = await response.blob();
    const imageDataUrl = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error('Could not read sample.'));
      reader.readAsDataURL(blob);
    });
    setOutput(await request('oral-model/analyze', {imageDataUrl}));
  }
  return <fieldset disabled={busy} style={{minWidth:0,margin:'12px 0',border:'1px solid #accac3'}}>
    <legend>Research tools</legend>
    <button type="button" onClick={() => run(sample)}>Run ONNX on bundled sample</button>
    {output && <div>
      <p>{output.modelVersion} · Raw logits only. These are not clinical probabilities.</p>
      {output.predictions.map(p => <div key={p.label}>{p.label} · {p.score.toFixed(3)}</div>)}
    </div>}
    <p>Only confirmed synthetic intake without an image report can be submitted. Reviewers see the fields and draft rules.</p>
    {intake && <button type="button" onClick={() => run(async () => {
      const saved = await request('reviews',{synthetic:true, intake});
      setMessage('Saved research case '+saved.id.slice(0,8)+' for independent review.');
    })}>Submit synthetic intake for review</button>}
    <button type="button" onClick={() => run(refresh)}>Load review queue</button>
    <div role="status">{busy ? 'Working…' : message}</div>
    {rows.map(row => <details key={row.id}>
      <summary>{row.id.slice(0,8)} · {row.decision || 'pending'} · {row.result.tier} · v{row.result.version}</summary>
      <pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(row.fields,null,2)}</pre>
      <p>{row.result.flags.map(f => f.id+' '+f.en).join(' · ')}</p>
      {row.canReview && ['approved','rejected'].map(decision =>
        <button key={decision} type="button" onClick={() => run(async () => {
          await request('reviews/'+row.id,{decision});
          await refresh();
        })}>{decision === 'approved' ? 'Approve research case' : 'Reject research case'}</button>)}
    </details>)}
  </fieldset>;
}
