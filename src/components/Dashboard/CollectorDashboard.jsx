import React,{useEffect,useState,useRef} from 'react';
import {LayoutDashboard,MapPin,Users,Flag,LogOut,ScanLine,ChevronRight,RefreshCw,ArrowUpRight,KeyRound,Search,X,Activity,CalendarDays,Clock3,Send,Map as MapIcon,ChartNoAxesCombined,Phone,Stethoscope} from 'lucide-react';
import {apiRequest} from '../../services/apiClient';
import './collector.css';

const fmt=n=>Number(n||0).toLocaleString('en-IN');
const month=m=>new Date(m+'-01T00:00:00Z').toLocaleDateString('en-IN',{month:'short',year:'2-digit',timeZone:'UTC'});
const when=d=>new Date(d).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const bands=[['high','High','#d95c51'],['moderate','Moderate','#edb34b'],['low','Low','#159885'],['unclassified','Unclassified','#b8c7d4']];
const pages=[['District overview',LayoutDashboard],['Mandal performance',MapIcon],['ANM performance',Users],['Sent flags',Flag],['Doctors',Stethoscope]];
const norm=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'').replace('chintapalle','chintapalli').replace('gudemkothaveedhi','gkveedhi').replace('paderucentral','paderu');
async function get(url,options){
  const res=await apiRequest(url,options);
  if(!res.ok || !res.data?.success) throw Error(res.data?.message || 'Unable to load district data. Please retry.');
  return res.data;
}

function Trend({rows,select}) {
  const max=Math.max(1,...rows.map(r=>r.scans));
  const step=Math.max(1,Math.ceil(max/4));
  const x=i=>48+i*100;
  const y=n=>176-156*n/(4*step);
  const path=k=>rows.map((d,i)=>(i?'L':'M')+x(i)+' '+y(d[k])).join(' ');
  const [focus,setFocus]=useState(null);
  return <div className="co-trend">
    <svg viewBox="0 0 584 210" role="group" aria-label="Monthly screening volumes">
      <defs><linearGradient id="co-fill" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#139887" stopOpacity=".22"/><stop offset="100%" stopColor="#139887" stopOpacity=".01"/></linearGradient></defs>
      {[0,1,2,3,4].map(i=><g key={i}><path d={'M43 '+y(i*step)+' H566'} stroke="#dae4ec" strokeDasharray="3 4"/><text x="35" textAnchor="end" y={y(i*step)+4}>{fmt(i*step)}</text></g>)}
      {rows.length>0 && <path d={path('scans')+' L'+x(rows.length-1)+' 176 H48 Z'} fill="url(#co-fill)"/>}
      {['scans','high'].map((k,i)=><path key={k} fill="none" stroke={i?'#d95c51':'#0e9180'} strokeWidth="3" d={path(k)}/>)}
      {rows.map((d,i)=><g key={d.month} role="button" aria-label={month(d.month)+' · '+d.scans+' scans · '+d.high+' high'} tabIndex={0} onFocus={()=>setFocus(i)} onBlur={()=>setFocus(null)} onMouseEnter={()=>setFocus(i)} onMouseLeave={()=>setFocus(null)} onClick={()=>select(d.month)} onKeyDown={e=>{if(e.key==='Enter')select(d.month);}}>
        <text x={x(i)} y="201" textAnchor="middle">{month(d.month)}</text>
        {['scans','high'].map((k,j)=><circle key={k} cx={x(i)} cy={y(d[k])} r={focus===i?6:4} fill="white" stroke={j?'#d95c51':'#0e9180'} strokeWidth="2.5"/>)}
        <rect x={x(i)-35} y="0" width="70" height="210" fill="transparent"/>
      </g>)}
    </svg>
    <div className="co-key"><span><i style={{background:'#159885'}}/>All scans {focus!==null && rows[focus].scans}</span><span><i style={{background:'#d95c51'}}/>High risk {focus!==null && rows[focus].high}</span>{focus!==null && month(rows[focus].month)}</div>
  </div>;
}

function Pie({risk,select}){
  const sum=bands.reduce((n,[key])=>n+risk[key],0);
  let start=0;
  return <div className="co-pie">
    <svg viewBox="0 0 180 180" role="group" aria-label="Scan risk distribution">
      <circle cx="90" cy="90" r="71" fill="none" stroke="#edf2f5" strokeWidth="25"/>
      {bands.map(([k,label,color])=>{
        const length=sum?100*risk[k]/sum:0;
        const offset=start; start+=length;
        return length>0 && <circle key={k} role="button" aria-label={label+' risk scans'} tabIndex={0} pathLength="100" cx="90" cy="90" r="71" fill="none" stroke={color} strokeWidth="25" transform="rotate(-90 90 90)" strokeDasharray={Math.max(length*.95,length-.55)+' 100'} strokeDashoffset={-offset} onClick={()=>select(k)} onKeyDown={e=>{if(e.key==='Enter')select(k);}}/>;
      })}
      <text x="90" y="90" fontSize="27" fontWeight="700" fill="#132d44" textAnchor="middle">{fmt(sum)}</text>
      <text x="90" y="109" fontSize="12" textAnchor="middle" fill="#697b89">total scans</text>
    </svg>
    <div>{bands.map(([k,label,color])=><button key={k} onClick={()=>select(k)}><i style={{background:color}}/>{label}<b>{fmt(risk[k])}</b><small>{sum?Math.round(risk[k]*100/sum)+'%':'—'}</small></button>)}</div>
  </div>;
}

function History({workers}){
  const timeline=new Map();
  for(const worker of workers) for(const row of worker.history){
    const counts=timeline.get(row.month)||[0,0,0,0];
    ['screenings','assigned','completed','outreach'].forEach((k,i)=>counts[i]+=row[k]||0);
    timeline.set(row.month,counts);
  }
  return <div className="co-scroll"><table><thead><tr>{['Month','NCD screens','Assigned','Completed','Outreach'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>
    {[...timeline].sort(([a],[b])=>b.localeCompare(a)).map(([m,values])=><tr key={m}><td>{month(m)}</td>{values.map((n,i)=><td key={i}>{fmt(n)}</td>)}</tr>)}
  </tbody></table></div>;
}

function Workers({rows,open}){
  if(!rows.length) return <p>No ANMs match this selection.</p>;
  return <div className="co-scroll"><table><thead><tr>{['ANM / facility','Mandal','NCD screens','Outreach','Completed / assigned','Overdue',''].map(t=><th key={t}>{t}</th>)}</tr></thead>
    <tbody>{rows.map(w=><tr key={w.id} onClick={()=>open(w)}><td><button>{w.name}</button><small>{w.facility} · {w.status}</small></td><td>{w.mandal}</td><td>{fmt(w.screenings)}</td><td>{fmt(w.outreach)}</td><td>{fmt(w.completed)} / {fmt(w.assigned)}</td><td>{fmt(w.overdue)}</td><td><ChevronRight size={16}/></td></tr>)}</tbody></table></div>;
}

function FlagForm({worker,onSent}){
  const [message,setMessage]=useState('');
  const [state,setState]=useState('');
  const pending=useRef(null);
  async function send(e){
    e.preventDefault();
    if(!message.trim() || state==='Sending…')return;
    if(pending.current?.message!==message){
      const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
      pending.current={anmId:worker.id,message,requestId};
    }
    setState('Sending…');
    try{
      await get('/district-actions',{method:'POST',body:pending.current});
      setState('Flag delivered to the ANM inbox.');setMessage('');pending.current=null;onSent();
    }catch(error){setState(error.message);}
  }
  return <form className="co-flag" onSubmit={send}>
    <label htmlFor="co-note">Flag a concern to {worker.name}</label>
    <p>Sent directly to this ANM. Leave out patient names and identifiers.</p>
    <textarea id="co-note" required maxLength={500} disabled={state==='Sending…'} value={message} onChange={e=>{setMessage(e.target.value);setState('');}} placeholder="Describe what needs attention in this area…"/>
    <button className="co-primary" disabled={!message.trim() || state==='Sending…'}><Send size={15}/> Send flag</button>
    <p role="status">{state}</p>
  </form>;
}

const designation=role=>({anm:'ANM',phc_officer:'PHC medical officer',specialist:'Specialist',diagnostic_center:'Diagnostic centre',diagnostic_centre:'Diagnostic centre'}[role]||'Staff');

function Contact({person}){
  const canCall=/^\+91[6-9]\d{9}$/.test(person.phone) && (!person.status || person.status==='Active');
  return <section className="co-contact">
    <div><strong>{person.name}</strong><small>{designation(person.role)} · {person.facility} · {person.mandal}</small>
      <small>Staff ID {person.id}{person.status?' · '+person.status:''}</small></div>
    {canCall?<a href={'tel:'+person.phone} aria-label={'Call '+person.name+' '+person.phone}><Phone size={16}/> {person.phone.slice(0,3)} {person.phone.slice(3,8)} {person.phone.slice(8)}</a>:<small>Phone unavailable</small>}
  </section>;
}
function Doctors({rows,open}){
  if(!rows.length)return <p>No matching doctors.</p>;
  return <div className="co-scroll"><table><thead><tr><th>Doctor</th><th>Facility</th><th>Mandal</th><th>Phone</th></tr></thead>
    <tbody>{rows.map(d=><tr key={d.id} onClick={()=>open(d)}><td><button>{d.name}</button><small>{designation(d.role)}</small></td><td>{d.facility}</td><td>{d.mandal}</td><td>{d.phone||'Unavailable'}</td></tr>)}</tbody>
  </table></div>;
}
function Records({filters,open}){
  const [page,setPage]=useState(1);
  const [data,setData]=useState();
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    setData(null);setError('');
    get('/collector/records?'+new URLSearchParams({...filters,page,limit:25}))
      .then(result=>{if(active)setData(result);}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[filters,page]);
  if(!data)return <p role="status">{error||'Loading records…'}</p>;
  return <>
    <p>{fmt(data.total)} matching records · Patient details hidden{filters.kind==='followups'?' · Month indicates due date':''}</p>
    <div className="co-scroll"><table><thead><tr><th>Mandal</th><th>Month</th><th>Status</th><th>Risk</th><th>Staff contact</th></tr></thead>
      <tbody>{data.rows.map((r,i)=><tr key={i} onClick={()=>open(r)}><td><button>{r.mandal}</button></td><td>{r.month?month(r.month):'—'}</td><td>{r.status}{r.overdue?' · Overdue':''}</td><td>{r.risk||'—'}</td><td>{r.contact?.name || 'See directory'}</td></tr>)}</tbody>
    </table></div>
    {data.total>25 && <div className="co-row"><button disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button>Page {page}<button disabled={page*25>=data.total} onClick={()=>setPage(page+1)}>Next</button></div>}
  </>;
}

function Sheet({panel,close,back,children}){
  const ref=useRef(null);
  useEffect(()=>{ref.current?.showModal?.();},[]);
  return <dialog className="co-sheet" ref={ref} onClose={close} aria-label={panel.title}>
    <div className="co-row">{back&&<button onClick={back}>← Back</button>}<h2>{panel.title}</h2><button onClick={close} aria-label="Close details"><X size={20}/></button></div>
    {children}
  </dialog>;
}

export default function CollectorDashboard({currentUser={},onLogout,onChangePassword}){
  const root=useRef(null);
  const district=currentUser.designation==='district_admin';
  const role=district?'DMHO':'District Collector';
  const [page,setPage]=useState(0);
  const [search,setSearch]=useState('');
  const [order,setOrder]=useState('high');
  const [stack,setStack]=useState([]);
  const [data,setData]=useState(null);
  const [team,setTeam]=useState(null);
  const [flags,setFlags]=useState([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  const [refresh,setRefresh]=useState(0);
  const panel=stack.at(-1);
  useEffect(()=>{
    let active=true;
    setBusy(true);setError('');
    Promise.all([get('/collector/overview'),get('/collector/performance'),get('/district-actions')])
      .then(([summary,workers,sent])=>{if(active){setData(summary);setTeam(workers);setFlags(sent.flags);}})
      .catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  },[refresh]);
  const open=p=>setStack(s=>[...s,p]);
  const records=(title,kind,extra={})=>open({title,filters:{kind,...extra}});
  const worker=w=>open({title:w.name,worker:w});
  const area=a=>open({title:a.mandal,area:a});
  const navigate=i=>{setPage(i);setSearch('');root.current.scrollTop=0;};
  const {totals:t,risk,pending,areas=[],trends,forecast}=data||{};
  const workers=team?.workers||[];
  const doctors=team?.doctors||[];
  const doctor=d=>open({title:d.name,doctor:d});
  const inArea=name=>workers.filter(w=>norm(w.mandal)===norm(name));
  const match=text=>text.toLowerCase().includes(search.toLowerCase().trim());
  const districts=areas.filter(a=>match(a.mandal)).sort((a,b)=>b[order]-a[order]);
  function areaTable(rows){
    return <div className="co-scroll"><table><thead><tr>{['Mandal','Scans','High risk','High share','Follow-ups','Overdue',''].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(a=><tr key={a.mandal} onClick={()=>area(a)}>
        <td><button>{a.mandal}</button><small>{a.villages} villages</small></td><td>{fmt(a.scans)}</td>
        <td><span className={a.high?'co-risk':''}>{fmt(a.high)}</span></td><td>{a.scans?Math.round(100*a.high/a.scans)+'%':'—'}</td>
        <td>{fmt(a.followups)}</td><td>{fmt(a.overdue)}</td><td><ChevronRight size={16}/></td>
      </tr>)}</tbody></table>{!rows.length && <p>No matching mandals.</p>}</div>;
  }
  return <div className="co-app" ref={root}>
    <aside className="co-side">
      <div className="co-brand"><span><Activity size={24}/></span><div>Aarogya Drishti<small>District health office</small></div></div>
      <nav>{pages.map(([text,Icon],i)=><button key={text} aria-label={text} aria-current={i===page?'page':undefined} onClick={()=>navigate(i)}><Icon size={18}/><span>{text}</span><span className="co-short">{["Overview","Mandals","ANMs","Flags","Doctors"][i]}</span></button>)}</nav>
      <div className="co-account">
        <div><b>{currentUser.name||role}</b><small>{role}</small></div>
        {onChangePassword&&<button onClick={onChangePassword}><KeyRound size={16}/>Change password</button>}
        <button onClick={onLogout}><LogOut size={16}/>Sign out</button>
      </div>
    </aside>
    <main className="co-main">
      <header className="co-row"><div><div className="co-eyebrow"><MapPin size={14}/>Alluri Sitharama Raju district</div><h1>{pages[page][0]}</h1></div>
        <div className="co-tools">{data&&<small>Updated {when(data.generatedAt)} IST</small>}<button aria-label="Refresh dashboard" disabled={busy} onClick={()=>setRefresh(v=>v+1)}><RefreshCw size={17}/></button></div>
      </header>
      {error&&<p role="alert">{error} {data?'Showing the last loaded figures.':''}</p>}
      {busy&&!data&&<p role="status">Loading district figures…</p>}
      {data && page===0 && <>
        <div className="co-metrics">{[
          ['Oral scans',t.scans,fmt(t.screenedPatients)+' people screened',ScanLine,()=>records('Oral scans','scans')],
          ['High-risk scans',risk.high,t.scans?(100*risk.high/t.scans).toFixed(1)+'% of all scans':'No scans recorded',Activity,()=>records('High-risk scans','scans',{risk:'high'})],
          ['Mandals served',t.mandals,fmt(t.villages)+' villages · '+fmt(t.facilities)+' facilities',MapPin,()=>navigate(1)],
          ['Open follow-ups',pending.followups,fmt(pending.overdue)+' overdue',Clock3,()=>records('Open follow-ups','followups')]
        ].map(([label,n,sub,Icon,click])=><button key={label} className="co-card co-metric" onClick={click}>
          <span><Icon size={18}/>{label}<ArrowUpRight size={16}/></span><strong>{fmt(n)}</strong><small>{sub}</small>
        </button>)}</div>
        <div className="co-grid">
          <section className="co-card"><div className="co-row"><h2>Screening volume</h2><small><CalendarDays size={14}/> 6 complete months</small></div>
            <Trend rows={trends} select={m=>records(month(m)+' scans','scans',{month:m})}/>
            {!!data.undatedScans && <small>{fmt(data.undatedScans)} undated scans excluded from trend</small>}
          </section>
          <section className="co-card"><div className="co-row"><h2>Risk distribution</h2><small>All time</small></div>
            <Pie risk={risk} select={k=>records('Scan risk · '+k,'scans',{risk:k})}/>
            <small>Screening categories only. A scan does not confirm a diagnosis.</small>
          </section>
        </div>
        <div className="co-grid">
          <section className="co-card"><div className="co-row"><h2>Mandals by high-risk scans</h2><button onClick={()=>navigate(1)}>View all <ChevronRight size={15}/></button></div>
            {areaTable(areas.slice(0,5))}
          </section>
          <div className="co-stack">
            <section className="co-card co-forecast"><h2><ChartNoAxesCombined size={19}/> Workload forecast</h2>
              {forecast?<><strong>{fmt(forecast.scans)} scans</strong><p>Estimated for {month(forecast.month)} using the previous three complete months.</p>
                <details><summary>View calculation</summary>{forecast.evidence.map(r=><button key={r.month} onClick={()=>records(month(r.month),'scans',{month:r.month})}>{month(r.month)} · {r.scans}</button>)}<p>Monthly average rounded to the nearest scan.</p></details></>:<p>Waiting for three complete months with recorded scans.</p>}
            </section>
            <section className="co-card"><h2>Needs attention</h2>
              {[['Overdue follow-ups',pending.overdue,'followups',{overdue:true}],['Open lab orders',pending.labs,'labs'],['Refill requests',pending.refills,'refills']].map(([title,n,kind,filters])=>
                <button key={title} className="co-action" onClick={()=>records(title,kind,filters)}>{title}<b>{fmt(n)}</b><ChevronRight size={16}/></button>)}
              <button className="co-primary" onClick={()=>navigate(2)}><Flag size={15}/> Review ANM performance</button>
            </section>
          </div>
        </div>
        <section className="co-card"><h2>District register · all time</h2>
          <div className="co-register">{[['Registered patients',t.patients,'registrations'],['People screened',t.screenedPatients,'screenedPatients'],['Patients referred',t.referrals,'referrals'],['NCD screenings',t.ncdScreenings,'ncd']].map(([k,n,kind])=><button key={k} onClick={()=>records(k,kind)}>{k}<b>{fmt(n)}</b><ArrowUpRight size={16}/></button>)}</div>
        </section>
      </>}
      {data && (page===1 || page===2) && <section className="co-card">
        <div className="co-row"><label className="co-search"><Search size={16}/><input type="search" placeholder={page===1?'Find a mandal':'Find ANM, facility or mandal'} value={search} onChange={e=>setSearch(e.target.value)}/></label>
          {page===1 && <select value={order} aria-label="Rank mandals by" onChange={e=>setOrder(e.target.value)}><option value="high">Most high-risk scans</option><option value="overdue">Most overdue</option><option value="scans">Most scans</option></select>}
        </div>
        {page===1?areaTable(districts):<>
          <p>Select an ANM for monthly history, activity records and direct flags. Completed counts refer to assigned tasks. Outreach counts use verified completion actors.</p>
          <Workers rows={workers.filter(w=>match([w.name,w.mandal,w.facility].join(' ')))} open={worker}/>
          <p>Unattributed · {fmt(team.unattributed.screenings)} screenings and {fmt(team.unattributed.followups)} follow-ups.</p>
        </>}
      </section>}
      {data&&page===4&&<section className="co-card">
        <label className="co-search"><Search size={16}/><input type="search" aria-label="Find doctor" placeholder="Doctor, facility or mandal" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <Doctors rows={doctors.filter(d=>match([d.name,d.mandal,d.facility,designation(d.role)].join(' ')))} open={doctor}/>
      </section>}
      {data&&page===3&&<section className="co-card"><div className="co-row"><h2>Messages to ANMs</h2><button onClick={()=>navigate(2)}>Select ANM <ChevronRight size={16}/></button></div>
        {!flags.length&&<p>No flags sent from this account.</p>}
        {flags.map(f=><article key={f.id}><b>{f.anmName} · {f.mandal}</b><small>{when(f.createdAt)}</small><p>{f.message}</p></article>)}
      </section>}
    </main>
    {panel&&<Sheet key={stack.length} panel={panel} close={()=>setStack([])} back={stack.length>1?()=>setStack(s=>s.slice(0,-1)):null}>
      {panel.filters&&<Records filters={panel.filters} open={r=>open({title:panel.title,record:r})}/>}
      {panel.doctor&&<Contact person={panel.doctor}/>}
      {panel.record&&<>
        <p>{[panel.record.mandal,panel.record.month && month(panel.record.month),panel.record.status,panel.record.risk].filter(Boolean).join(' · ')}</p>
        {panel.record.contact?<><h3>Recorded staff contact</h3><Contact person={panel.record.contact}/>
          {panel.record.contact.role==='anm' && workers.some(w=>w.id===panel.record.contact.id) &&
            <button className="co-primary" onClick={()=>worker(workers.find(w=>w.id===panel.record.contact.id))}>Performance and flags</button>}</>:
          <><p>This record has no confirmed staff contact. The directory below lists staff in this mandal.</p>
            {panel.record.mandal!=='Unassigned'&&<><Workers rows={inArea(panel.record.mandal)} open={worker}/>
            <Doctors rows={doctors.filter(d=>norm(d.mandal)===norm(panel.record.mandal))} open={doctor}/></>}</>}
      </>}
      {panel.area&&<>
        <p>{panel.area.villages} villages · {panel.area.facilities} facilities · {panel.area.patients} registered patients</p>
        <div className="co-register">{[['Scans','scans'],['High risk','high'],['Follow-ups','followups'],['Overdue','overdue']].map(([label,k])=><button key={k} onClick={()=>records(panel.area.mandal+' · '+label,['scans','high'].includes(k)?'scans':'followups',{mandal:panel.area.mandal,...(k==='high'?{risk:'high'}:k==='overdue'?{overdue:true}:{})})}>{label}<b>{fmt(panel.area[k])}</b></button>)}</div>
        <h3>ANM performance</h3><Workers rows={inArea(panel.area.mandal)} open={worker}/>
        <h3>Monthly activity of assigned ANMs</h3><History workers={inArea(panel.area.mandal)}/>
        <h3>Doctors in this mandal</h3><Doctors rows={doctors.filter(d=>norm(d.mandal)===norm(panel.area.mandal))} open={doctor}/>
      </>}
      {panel.worker&&<>
        <Contact person={{...panel.worker,role:'anm'}}/>
        {panel.worker.status==='Active'&&<FlagForm worker={panel.worker} onSent={()=>setRefresh(v=>v+1)}/>}
        <h3>Monthly performance</h3><History workers={[panel.worker]}/>
        <h3>Activity records</h3>
        <div className="co-scroll"><table><thead><tr><th>Date</th><th>Activity</th><th>Status</th><th>Due</th><th>Attribution</th></tr></thead><tbody>
          {panel.worker.activities.map((a,i)=><tr key={i}><td>{a.date||'—'}</td><td>{a.type}</td><td>{a.overdue?'Overdue':a.status}</td><td>{a.dueDate||'—'}</td><td>{a.attribution}</td></tr>)}
        </tbody></table></div>
      </>}
    </Sheet>}
  </div>;
}
