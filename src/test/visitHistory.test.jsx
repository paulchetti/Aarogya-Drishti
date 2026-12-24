import React from 'react';
import {it, expect, vi} from 'vitest';
import {fireEvent, render, screen} from '@testing-library/react';
import VisitHistory from '../components/clinical/VisitHistory';
import {apiRequest} from '../services/apiClient';
vi.mock('../services/apiClient', () => ({apiRequest:vi.fn()}));

it('links a return visit to its task, keeps assessment blank and retries once with the same ID', async () => {
  const prior = {id:'v',sequence:1,recorded_at:'2026-01-01',stability:'Stable',prescriptionIds:[]};
  const data = {success:true,canRecord:true,visits:[prior],pending:[{id:'task',due_date:'2026-01-02',assigned_to:'Doctor'}]};
  apiRequest.mockResolvedValueOnce({ok:true,data}).mockResolvedValueOnce({ok:false})
    .mockResolvedValueOnce({ok:true,data:{...data,pending:[],visits:[{...prior,id:'v2',sequence:2,stability:'Improving'},prior]}});
  render(<VisitHistory patientId="a" prescriptions={[{id:'rx',patientId:'a',medicationName:'Example'}]}/>);
  fireEvent.click(await screen.findByText('Record visit 2'));
  expect(screen.getByLabelText('Clinical assessment')).toHaveValue('');
  for (const [label,value] of [['Review being completed','task'],[/Findings/,'Better'],['Clinical assessment','Improving'],[/Medication review,/,'Reviewed'],['Next step','Discharge'],['Plan and rationale','Reviewed results']]) {
    fireEvent.change(screen.getByLabelText(label),{target:{value}});
  }
  fireEvent.click(screen.getByRole('checkbox',{name:/Reviewed Example/}));
  fireEvent.click(screen.getByText('Save clinical review'));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByText('Save clinical review'));
  expect(await screen.findByText(/Visit 2 .*Improving/)).toBeInTheDocument();
  expect(apiRequest.mock.calls[1][1].body).toMatchObject({sourceTaskId:'task',sequence:2,prescriptionIds:['rx']});
  expect(apiRequest.mock.calls[2]).toEqual(apiRequest.mock.calls[1]);
});
