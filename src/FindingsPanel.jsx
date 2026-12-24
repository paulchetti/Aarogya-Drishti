import React, {useEffect, useState} from 'react';
import {apiRequest, getAuthToken} from './services/apiClient';
import {researchSearch} from '../knowledge/retrieved/index.js';

function validRow(row) {
  return row && /^\d{4}-\d{2}-\d{2}$/.test(row.day) &&
    ['gemini', 'local'].includes(row.provider) &&
    typeof row.classification === 'string' && typeof row.quality === 'string' &&
    Number.isSafeInteger(row.total) && row.total >= 0;
}

export default function FindingsPanel() {
  const [report, setReport] = useState(null);
  const [day, setDay] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    let stopped = false;
    let timer;
    function hide() {
      stopped = true;
      clearTimeout(timer);
      setReport(null);
    }
    async function load() {
      if (getAuthToken() !== token) return hide();
      const {ok, data, status} = await apiRequest('/research/findings', {timeoutMs: 15000}).catch(()=>({ok:false}));
      if (stopped) return;
      if(!ok && (!status || status>=500 || status===429 || status===408)){
        setReport(null);
        timer=setTimeout(load,60000);
        return;
      }
      if (!ok || getAuthToken() !== token || typeof data?.trial !== 'boolean' ||
          !Array.isArray(data.rows) || !data.rows.every(validRow)) return hide();
      setReport(data);
      setDay(previous => data.rows.some(row => row.day === previous) ? previous : '');
      timer = setTimeout(load, 60000);
    }
    load();
    window.addEventListener('aarogya_auth_verification_lost', hide);
    window.addEventListener('storage', hideOnTokenChange);
    function hideOnTokenChange() {
      if (getAuthToken() !== token) hide();
    }
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('aarogya_auth_verification_lost', hide);
      window.removeEventListener('storage', hideOnTokenChange);
    };
  }, [refresh]);

  if (!report || !getAuthToken()) return null;
  const byDay = new Map();
  for (const row of report.rows) byDay.set(row.day, (byDay.get(row.day) || 0) + row.total);
  const days = [...byDay.keys()].sort().reverse();
  const peak = Math.max(1, ...byDay.values());
  const rows = report.rows.filter(row => !day || row.day === day);
  const topics=new Map();
  for(const row of rows){
    const topic=row.quality!=='ADEQUATE'||row.classification==='UNSUITABLE_ORAL_IMAGE'
      ? 'image quality' : row.classification.startsWith('OPMD') ? 'OPMD'
      : row.classification==='SUSPICIOUS_MALIGNANCY' ? 'oral cancer'
      : row.classification==='INDETERMINATE' ? 'biopsy' : row.classification.toLowerCase();
    topics.set(topic,(topics.get(topic)||0)+row.total);
  }
  return <section aria-label="Daily test findings" style={{background:'white',padding:20,borderRadius:14,border:'1px solid #d7e4e7',marginBlock:16}}>
    <h2>Daily test findings</h2>
    <strong style={{color:report.trial ? '#92400e' : '#115e59'}}>{report.trial ? 'Trial environment' : 'Live environment'}</strong>
    <p>Last 30 days in India time. Repeat tests count separately. These are unverified model outputs. Refreshes every minute.</p>
    <button type="button" onClick={() => setRefresh(n => n + 1)}>Refresh findings</button>
    {!days.length ? <p>No recorded tests yet.</p> : <>
      <h3>Tests per day</h3>
      <div style={{maxHeight:210, overflowY:'auto'}}>
        {days.map(date => <div key={date} style={{display:'grid',gridTemplateColumns:'auto 1fr auto',gap:10,alignItems:'center'}}>
          <time dateTime={date}>{date}</time>
          <progress aria-label={'Tests on ' + date} value={byDay.get(date)} max={peak} style={{width:'100%',accentColor:'#0f766e'}}/>
          <b>{byDay.get(date)}</b>
        </div>)}
      </div>
      <label>Filter details by day{' '}
        <select value={day} onChange={event => setDay(event.target.value)}>
          <option value="">All days</option>
          {days.map(date => <option key={date}>{date}</option>)}
        </select>
      </label>
      <p aria-live="polite">Recorded tests shown · {rows.reduce((sum,row) => sum + row.total, 0)}</p>
      <h3>Reading priorities for review</h3>
      <p>Topics are ranked by frequency in the selected tests. Results do not change clinical guidance or model weights.</p>
      {[...topics].sort((a,b)=>b[1]-a[1]).map(([topic,total])=>{
        const matches=researchSearch(topic).filter(r=>r.url?.startsWith('https://'));
        return <details key={topic}><summary>{topic} · {total} tests</summary>
          {matches.length===0 ? 'No matching sources in the local library.' :
            matches.slice(0,3).map(r=><p key={r.id}><a href={r.url} target="_blank" rel="noreferrer">{r.title||r.id}</a></p>)}
        </details>;
      })}
      <div style={{overflow:'auto',maxHeight:360}}>
        <table aria-label="Model output breakdown" style={{width:'100%',textAlign:'left'}}>
          <thead><tr>{['Day','Provider','Model output','Image quality','Tests'].map(name => <th key={name}>{name}</th>)}</tr></thead>
          <tbody>{rows.map((row,i) => <tr key={i}>
            <td>{row.day}</td><td>{row.provider === 'local' ? 'Local' : 'Gemini'}</td>
            <td>{row.classification.replaceAll('_',' ')}</td><td>{row.quality}</td><td>{row.total}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </section>;
}
