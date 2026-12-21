import React, { useEffect, useState } from 'react';
import { getSessionVerificationStatus } from '../../services/apiClient';
import { saveSummary, openSummary, purgeExpiredSummaries, removePendingPhoto } from '../../services/offlinePhotoStore';

const panel = {padding: 14, borderRadius: 12, background: '#ecfdf5', color: '#134e4a',
  maxWidth: 'min(440px, 90vw)', overflowWrap: 'anywhere', textAlign: 'left'};

function useAutoLock(value, clear) {
  useEffect(() => {
    if (!value) return;
    const lock = () => clear(null);
    const timeout = setTimeout(lock, Math.min(120000, (value.expiresAt || Infinity) - Date.now()));
    const hide = () => { if (document.hidden) lock(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', lock);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', lock);
    };
  }, [value, clear]);
}

export function SaveOfflineSummary({patient}) {
  const [code, setCode] = useState(null);
  const [message, setMessage] = useState('');
  useAutoLock(code, setCode);
  const session = getSessionVerificationStatus();
  if (session.status !== 'verified' || !session.userId) return null;

  async function save() {
    setMessage('Saving...');
    try {
      const key = await saveSummary(patient);
      const current = getSessionVerificationStatus();
      if (!document.hidden && current.status === 'verified' && current.userId === session.userId) setCode(key);
      setMessage('');
    } catch {
      setMessage('Could not save. Check device storage and HTTPS.');
    }
  }

  return <details onToggle={event => { if (!event.currentTarget.open) setCode(null); }}>
    <summary style={{cursor:'pointer', color:'#0f766e'}}>Offline summary</summary>
    <div style={panel}>
      {code ? <>
        <p>Keep this code separately. Anyone with it on this device can read the summary through Offline screening.</p>
        <code style={{userSelect:'all'}}>{code}</code>
        <button type="button" onClick={() => setCode(null)}>Hide code</button>
      </> : <>
        <p>Save identity and up to 10 timeline entries for 24 hours, even after logout. Use only on an approved private device.</p>
        <button type="button" disabled={message === 'Saving...'} onClick={save}>Save encrypted summary</button>
        <span role="status">{message}</span>
      </>}
    </div>
  </details>;
}

export default function OfflineSummary() {
  const [data, setData] = useState(null);
  const [message, setMessage] = useState('');
  useAutoLock(data, setData);
  useEffect(() => { purgeExpiredSummaries().catch(() => {}); }, []);

  async function unlock(event) {
    event.preventDefault();
    const field = event.currentTarget.elements.accessCode;
    const code = field.value;
    field.value = '';
    setMessage('');
    try {
      const result = await openSummary(code);
      if (!document.hidden) setData(result);
    } catch {
      setMessage('Check the code, device and 24-hour expiry.');
    }
  }

  return <details style={{...panel, alignSelf:'center'}} onToggle={event => {
    if (!event.currentTarget.open) setData(null);
  }}>
    <summary style={{cursor:'pointer'}}>Open offline patient summary</summary>
    {data ? <article>
      <p>Read only &middot; Saved {new Date(data.savedAt).toLocaleString()}. Records may have changed.</p>
      <strong>{data.name} &middot; {data.patientId} &middot; {data.ageSex}</strong>
      <ul>{data.events.map((entry,i) => <li key={i}>{entry.date} &mdash; {entry.action}</li>)}</ul>
      {!data.events.length && <p>No timeline entries saved.</p>}
      <button type="button" onClick={() => setData(null)}>Lock</button>
      <button type="button" onClick={async () => {
        if (!window.confirm('Delete this offline copy from this device?')) return;
        try { await removePendingPhoto(data.id); setData(null); setMessage('Copy deleted.'); }
        catch { setMessage('Unable to delete the copy.'); }
      }}>Delete offline copy</button>
    </article> : <form onSubmit={unlock}>
      <label>Access code <input required name="accessCode" type="password" autoComplete="off" /></label>
      <button type="submit">Unlock</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </details>;
}
