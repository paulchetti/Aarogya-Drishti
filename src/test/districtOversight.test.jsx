import React from 'react';
import {it,expect,vi,beforeEach} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import {apiRequest} from '../services/apiClient';
import CollectorDashboard from '../components/Dashboard/CollectorDashboard';

vi.mock('../services/apiClient',()=>({apiRequest:vi.fn()}));
const row={mandal:'Paderu',patients:9,scans:7,villages:3,facilities:1,high:2,low:4,moderate:1,unclassified:0,followups:3,overdue:2};
const worker={name:'Example worker',id:'worker-1',mandal:'Paderu',facility:'Example PHC',status:'Active',phone:'+919876543210',history:[{month:'2026-03',screenings:4}],activities:[]};
const doctor={name:'Example doctor',id:'doctor-1',mandal:'Paderu',facility:'Example PHC',role:'phc_officer',phone:'+919876543211'};
const overview={generatedAt:'2026-05-01',areas:[row],totals:{...row,mandals:1},risk:row,pending:row,trends:['01','02','03','04','05','06'].map(month=>({month:'2026-'+month,scans:7,high:2})),forecast:null};
const flags=[];
beforeEach(()=>{
  flags.length=0;
  vi.clearAllMocks();
  apiRequest.mockImplementation(async (path,options)=>{
    if(options?.body)flags.push({...options.body,id:'flag',createdAt:overview.generatedAt,anmName:worker.name});
    const data=path.includes('records?')?{rows:[{...row,overdue:false,month:'2026-05',status:'Recorded',contact:doctor}],total:1}:path.includes('overview')?overview:path.includes('performance')?{workers:[worker],doctors:[doctor],unattributed:{}}:{flags};
    return {ok:true,data:{...data,success:true}};
  });
});
it.each(['district_admin','collector'])('supports read-only drilldowns and direct flags for %s',async designation=>{
  render(<CollectorDashboard currentUser={{designation}}/>);
  fireEvent.click(await screen.findByText('High-risk scans'));
  expect(await screen.findByText('Recorded')).toBeInTheDocument();
  expect(apiRequest).toHaveBeenCalledWith('/collector/records?kind=scans&risk=high&page=1&limit=25',undefined);
  fireEvent.click(screen.getByText('Recorded'));
  expect(screen.getByLabelText(/Call Example doctor/)).toHaveAttribute('href','tel:+919876543211');
  fireEvent.click(screen.getByLabelText('Close details'));
  fireEvent.click(screen.getByText('Paderu'));
  fireEvent.click(screen.getByText('Example worker'));
  expect(screen.getByText('Monthly performance')).toBeInTheDocument();
  expect(screen.getByLabelText(/Call Example worker/)).toHaveAttribute('href','tel:+919876543210');
  expect(screen.queryByText(/approve/i)).toBeNull();
  fireEvent.change(screen.getByLabelText(/Flag a concern/),{target:{value:'Review overdue follow-ups'}});
  fireEvent.click(screen.getByText('Send flag'));
  await screen.findByText(/Flag delivered/);
  expect(flags).toHaveLength(1);
  expect(flags[0].anmId).toEqual('worker-1');
  fireEvent.click(screen.getByLabelText('Close details'));
  fireEvent.click(screen.getByText('Sent flags'));
  expect(await screen.findByText('Review overdue follow-ups')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Doctors'));
  fireEvent.click(screen.getByText('Example doctor'));
  expect(screen.getByLabelText(/Call Example doctor/)).toHaveAttribute('href','tel:+919876543211');
});

