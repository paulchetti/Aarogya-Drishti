import React, { useState } from 'react';
import { submitMedicationEvent } from '../../services/workflowService';

const labels = {
  request: 'Request refill', approve: 'Approve refill', reject: 'Decline refill',
  dispense: 'Confirm dispensing', stop: 'Stop medication', supersede: 'Replace medication',
};
const historyLabels = {
  request: 'Refill requested', approve: 'Refill approved', reject: 'Refill declined',
  dispense: 'Refill dispensed', stop: 'Medication stopped', supersede: 'Medication replaced',
};

export default function PrescriptionActions({ order, orders, onRefresh }) {
  const [action, setAction] = useState('');
  const [reason, setReason] = useState('');
  const [replacementId, setReplacementId] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const events = order.events || [];
  const replacements = orders.filter(other => other.id !== order.id && other.patientId === order.patientId &&
    other.status === 'Active' && other.createdAt >= order.createdAt);
  const actions = (order.availableActions || []).filter(key => key !== 'supersede' || replacements.length);
  const reset = () => { setAction(''); setReason(''); setReplacementId(''); };
  const submit = async () => {
    if (busy || !actions.includes(action)) return;
    setBusy(true);
    setNotice('');
    try {
      await submitMedicationEvent(order.id, { action, reason, replacementId, expectedSeq: events[0]?.seq ?? 0 });
      setNotice(historyLabels[action] + '.');
      reset();
    } catch (error) {
      setNotice(error.message);
      reset();
    } finally {
      try { await onRefresh(); } catch { setNotice('Refresh the record to check the latest prescription status.'); }
      setBusy(false);
    }
  };
  return (
    <div style={{ marginTop: 8, fontSize: '0.85rem' }}>
      {events.length > 0 && (
        <details>
          <summary>Medication history ({events.length}) • {historyLabels[events[0].action]}</summary>
          <ol>{events.map(event => (
            <li key={event.seq}>
              {historyLabels[event.action]} • {new Date(event.createdAt).toLocaleString()} • {event.actorName}
              {event.reason && <div>{event.reason}</div>}
              {event.replacementId && <div>Replacement {event.replacementId}</div>}
            </li>
          ))}</ol>
        </details>
      )}
      {notice && <p role="status">{notice}</p>}
      {!action && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {actions.map(key => (
          <button key={key} type="button" className="btn-secondary" disabled={busy}
            onClick={() => { setNotice(''); setAction(key); }}>{labels[key]}</button>
        ))}
      </div>}
      {action && (
        <fieldset disabled={busy} style={{ display: 'grid', gap: 8, minWidth: 0 }}>
          <legend>{labels[action]} • {order.medicationName} {order.strength}</legend>
          <div>{order.patientName} ({order.patientId}) • {order.dosage} • {order.route} • {order.frequency} • {order.duration}</div>
          <div>{order.instructions}</div>
          {action === 'supersede' && (
            <label>Replacement order
              <select value={replacementId} onChange={event => setReplacementId(event.target.value)} style={{ maxWidth: '100%' }}>
                <option value="">Select order</option>
                {replacements.map(rx => <option value={rx.id} key={rx.id}>{rx.medicationName} {rx.strength} • {rx.id}</option>)}
              </select>
            </label>
          )}
          {action !== 'request' && (
            <label>{action === 'dispense' ? 'Record what was dispensed. Confirm only after handover.' : 'Reason visible to the patient'}
              <textarea value={reason} maxLength={1000} style={{ width: '100%' }}
                onChange={event => setReason(event.target.value)} />
            </label>
          )}
          <button className="btn-primary" type="button" onClick={submit}
            disabled={(action !== 'request' && !reason.trim()) || (action === 'supersede' && !replacementId)}>
            {busy ? 'Saving…' : labels[action]}
          </button>
          <button type="button" className="btn-secondary" onClick={reset}>Cancel</button>
        </fieldset>
      )}
    </div>
  );
}
