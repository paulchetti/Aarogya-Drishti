import React, { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../services/apiClient';
import './visitHistory.css';

export default function VisitHistory({ patientId, prescriptions, patient = {}, labs = [], documents = [], onChange }) {
  const [newCycle,setNewCycle] = useState(false);
  const [loading,setLoading] = useState(false);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [plan, setPlan] = useState('');
  const request = useRef(null);
  const path = '/patients/' + encodeURIComponent(patientId) + '/visits';
  useEffect(() => {
    let active = true;
    apiRequest(path).then(result => {
      if (!active) return;
      if (result.ok && result.data?.success) setHistory(result.data);
      else setError('Visit history unavailable. Reconnect and reopen Visits.');
    }).catch(() => { if (active) setError('Visit history unavailable.'); });
    return () => { active = false; };
  }, [path]);

  if (!history) return <p role="status">{error || 'Loading clinical reviews…'}</p>;
  const { visits, pending, canRecord } = history;
  async function acknowledge(id) {
    setLoading(true);
    try {
      const response = await apiRequest('/patients/'+encodeURIComponent(patientId)+'/handoffs/'+encodeURIComponent(id)+'/acknowledge',{method:'POST',body:{}});
      if (!response.ok || !response.data?.success) throw Error();
      setHistory(response.data);
      onChange?.();
      setError('');
    } catch { setError('Could not acknowledge referral. Reopen Visits to verify.'); }
    finally { setLoading(false); }
  }
  const choices = [
    ...labs.filter(l=>l.patientId===patientId).map(l=>['lab',l.id,l.testType]),
    ...documents.filter(d=>d.patientId===patientId).map(d=>['document',d.id,d.title]),
    ...(patient.screeningHistory || []).map(s=>['screening',s.id,s.report?.classification]),
    ...(patient.clinicalNotes || []).map(n=>['note',n.id,n.timestamp]),
    ['referral',patient.referral?.referralId,patient.referral?.status],
  ].filter(([,id])=>id);
  async function older() {
    setLoading(true);
    try {
      const result = await apiRequest(path + '?before=' + history.nextBefore);
      if (!result.ok || !result.data?.success) throw Error();
      setHistory({...history,visits:[...visits,...result.data.visits],nextBefore:result.data.nextBefore});
      setError('');
    } catch { setError('Unable to load earlier visits.'); }
    finally { setLoading(false); }
  }
  const sequence = (visits[0]?.sequence || 0) + 1;
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
  async function save(event) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const payload = {...Object.fromEntries(form), sequence, prescriptionIds:form.getAll('rx')};
    delete payload.rx;
    payload.records = form.getAll('link').map(value=>JSON.parse(value));
    delete payload.link;
    const signature = JSON.stringify(payload);
    if (request.current?.signature !== signature) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      request.current = { signature, id: Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('') };
    }
    setSaving(true);
    setError('');
    try {
      const result = await apiRequest(path, {method:'POST', body:{...payload,id:request.current.id}});
      if (!result.ok || !result.data?.success) {
        setError(result.data?.message || 'Save unconfirmed. Retry with the same details.');
        return;
      }
      setHistory(result.data);
      onChange?.();
      setNewCycle(false);
      setEditing(false);
      setPlan('');
      request.current = null;
    } catch {
      setError('Save unconfirmed. Retry with the same details.');
    } finally { setSaving(false); }
  }
  return <section className="visit-history">
    <h3>Clinical reviews</h3>
    {history.handoffs?.map(h=><div key={h.referral_id}>
      Awaiting specialist acknowledgment · {h.referral_id}
      {history.canAcknowledge && !editing && <button type="button" disabled={loading} onClick={()=>acknowledge(h.referral_id)}>Acknowledge referral</button>}
    </div>)}
    {pending.map(t => <p key={t.id}><strong>{t.due_date < today ? 'Overdue' : 'Review due'} {t.due_date}</strong> · {t.concern} · {t.assigned_to}</p>)}
    {!visits.length && <p>No structured reviews yet. Earlier records appear below.</p>}
    {canRecord && !editing && <button type="button" onClick={() => setEditing(true)}>Record visit {sequence}</button>}
    {editing && <form onSubmit={save}>
      <fieldset disabled={saving}>
        <legend>Visit {sequence} · Current assessment</legend>
        {!!pending.length && <label><input type="checkbox" checked={newCycle} onChange={e=>setNewCycle(e.target.checked)}/> Start a separate care cycle</label>}
        {!pending.length || newCycle ? <label>Reason for this care cycle<input name="concern" required maxLength={200}/></label> : <label>Review being completed<select name="sourceTaskId" required defaultValue="">
          <option value="">Select review</option>
          {pending.map(t => <option value={t.id} key={t.id}>{t.due_date} · {t.concern} · {t.assigned_to} · {t.id}</option>)}
        </select></label>}
        <label>Findings and changes since last visit<textarea required maxLength={4000} name="findings" /></label>
        {!!choices.length && <details><summary>Link reviewed records</summary>
          {choices.map(([kind,id,title])=><div key={kind+id}><label><input type="checkbox" name="link" value={JSON.stringify({kind,id})}/> {kind} · {title} · {id}</label></div>)}
        </details>}
        <label>Clinical assessment<select name="stability" required defaultValue="">
          <option value="">Select assessment</option>
          {['Unassessed','Stable','Improving','Worsening'].map(s => <option key={s}>{s}</option>)}
        </select></label>
        {prescriptions.filter(rx => rx.patientId === patientId).map(rx => <label key={rx.id}>
          <input type="checkbox" name="rx" value={rx.id}/> Reviewed {rx.medicationName} · {rx.dosage} · {rx.status} ({rx.id})
        </label>)}
        <label>Medication review, adherence and changes<textarea required maxLength={4000} name="medications"/></label>
        <label>Next step<select name="disposition" required value={plan} onChange={e => setPlan(e.target.value)}>
          <option value="">Select next step</option><option>Review</option><option>Refer</option><option>Discharge</option>
        </select></label>
        {plan === 'Refer' && <small>Select the existing referral under Link reviewed records. If none exists, create one first and reopen the patient profile.</small>}
        {plan && plan !== 'Discharge' && <>
          <label>Next review date (assigned to you)<input required type="date" min={today} name="dueDate"/></label>
          <label>Priority<select required name="priority" defaultValue=""><option value="">Select priority</option><option>High</option><option>Moderate</option><option>Low</option></select></label>
        </>}
        <label>Plan and rationale<textarea required name="plan" maxLength={4000}/></label>
        <div><button type="submit">{saving ? 'Saving…' : 'Save clinical review'}</button>
        <button type="button" onClick={() => {setEditing(false);setNewCycle(false);setPlan('');setError('');}}>Cancel</button></div>
      </fieldset>
    </form>}
    {error && <p role="alert">{error}</p>}
    {visits.map(v => <article key={v.id}>
      <strong>Visit {v.sequence} · {v.stability}</strong>
      <div>{v.concern}</div>
      {v.records?.filter(r=>r.kind!=='prescription').map(r=><small key={r.kind+r.id}>{r.kind} · {r.id} </small>)}
      <div>{new Date(v.recorded_at).toLocaleString()} · {v.author}</div>
      <p>{v.findings}</p>
      <p><b>Medication review</b> · {v.medications} {v.prescriptionIds.join(', ')}</p>
      <p><b>{v.disposition}</b> · {v.plan} {v.dueDate && (' · Review planned ' + v.dueDate)}</p>
    </article>)}
    {history.nextBefore && !editing && <button type="button" disabled={loading} onClick={older}>Earlier visits</button>}
  </section>;
}
