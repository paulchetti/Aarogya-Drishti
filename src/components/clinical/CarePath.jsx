import React, { useEffect, useState } from 'react';
import { apiRequest } from '../../services/apiClient';

const button = { padding: '6px 12px', borderRadius: 8, border: '1px solid #b3c9da', background: 'white', color: '#14577b', cursor: 'pointer' };
const row = { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'space-between' };
const stamp = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

function Journey({ record, onOpenPatient, expanded }) {
  const [more, setMore] = useState(false);
  const events = record.history || [];
  return (
    <details open={expanded || undefined} style={{ padding: '10px 0', borderTop: '1px solid #dce6ef' }}>
      <summary style={{ cursor: 'pointer', lineHeight: 1.7 }}>
        <strong>{record.name} · {record.patientId}</strong> &nbsp; {record.stage}
        {record.owner && <span> · {record.owner}</span>}
        {record.dueDate && <span style={{ color: record.overdue ? '#ae271d' : '#365c76' }}> · {record.overdue ? 'Overdue' : 'Due'} {record.dueDate}</span>}
        {record.actions.length > 1 && <strong> +{record.actions.length - 1} more</strong>}
      </summary>
      <div style={{ marginTop: 10 }}>
        {record.actions.length === 0 && <p>{record.nextAction}</p>}
        {record.actions.map((action, i) => (
          <div key={i} style={{ borderLeft: '3px solid ' + (action.overdue ? '#c24130' : '#16817a'), padding: '5px 12px', marginBottom: 10 }}>
            <strong>{action.stage} · {action.owner}</strong>
            {action.assignedTo && <span> · {action.assignedTo}</span>}
            {action.dueDate && <span> · {action.overdue ? 'Overdue' : 'Due'} {action.dueDate}</span>}
            <div>{action.nextAction}</div>
          </div>
        ))}
        {onOpenPatient && <button type="button" style={button} onClick={() => onOpenPatient(record.patientId)}>Open record</button>}
        {events.length > 0 && <>
          <h4 style={{ margin: '12px 0 4px' }}>Recent activity (IST)</h4>
          <ol style={{ paddingLeft: 20, margin: 0 }}>
            {events.slice(0, more ? events.length : 5).map((event,i) => (
              <li key={i} style={{ marginBottom: 5 }}>
                {event.action} · {event.actor} · {event.at ? stamp.format(new Date(event.at)) : 'Time unconfirmed'}
              </li>
            ))}
          </ol>
          {events.length > 5 && <button type="button" style={button} onClick={() => setMore(!more)}>{more ? 'Show fewer' : 'Show all ' + events.length + ' events'}</button>}
        </>}
      </div>
    </details>
  );
}

export default function CarePath({ patientId = '', onOpenPatient, refreshKey }) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(8);
  useEffect(() => {
    let active = true;
    setState(null);
    setSearch('');
    setLimit(8);
    apiRequest('/workflow/care-path' + (patientId ? '?patientId=' + encodeURIComponent(patientId) : ''))
      .then(({ ok, data }) => {
        if (!ok || !data?.success || !Array.isArray(data.records)) throw new Error();
        if (active) setState({ ...data, patientId });
      })
      .catch(() => { if (active) setState({ patientId, error: true }); });
    return () => { active = false; };
  }, [patientId, revision, refreshKey]);
  const data = state?.patientId === patientId ? state : null;
  const personal = patientId || data?.role === 'citizen';
  const records = (data?.records || []).filter(r => [r.name, r.patientId, ...r.actions.map(a => a.stage)]
    .join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <section aria-label="Care pathway" style={{ background: '#fff', color: '#193b54', padding: '16px 18px', border: '1px solid #dce6ef', borderRadius: 14, marginBottom: 16, fontSize: 14, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
      <div style={{ ...row, marginBottom: 10 }}>
        <h3 style={{ margin: 0, fontSize: 17 }}>{personal ? 'Care history and next steps' : 'Care team worklist'}</h3>
        <button type="button" style={button} onClick={() => setRevision(n => n + 1)}>Refresh</button>
      </div>
      {!data ? <span role="status">Loading care pathway…</span> : data.error ? <span role="alert">Care pathway unavailable. Refresh to retry.</span> : <>
        {!personal && data.records.length > 0 && <div style={{ ...row, marginBottom: 10 }}>
          <span>{records.length} records · {records.filter(r => r.overdue).length} overdue</span>
          <input type="search" aria-label="Search care pathway" placeholder="Name, ID or stage" style={{ ...button, cursor: 'text', maxWidth: '100%' }}
            value={search} onChange={e => { setSearch(e.target.value); setLimit(8); }} />
        </div>}
        {records.slice(0, limit).map(r => <Journey key={r.patientId} record={r} expanded={Boolean(personal)} onOpenPatient={onOpenPatient} />)}
        {!records.length && <span>{search ? 'No matching records.' : 'No open records to show.'}</span>}
        {records.length > limit && <button type="button" style={button} onClick={() => setLimit(n => n + 8)}>Show more records</button>}
      </>}
    </section>
  );
}
