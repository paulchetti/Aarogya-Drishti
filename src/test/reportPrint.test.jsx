import React from 'react';
import {it,expect,vi} from 'vitest';
import {render,screen,fireEvent} from '@testing-library/react';
import SampleRules from '../components/common/SampleRules';
import OfflineOralReport from '../components/common/OfflineOralReport';


it('recomputes five intake scenarios independently of the image',()=>{
  render(<SampleRules/>);
  for(const [i,tier] of ['LOW','MODERATE','HIGH','URGENT','URGENT'].entries()){
    fireEvent.change(screen.getByLabelText('Scenario'),{target:{value:String(i)}});
    expect(screen.getByText('Demo tier · '+tier)).toBeInTheDocument();
  }
  fireEvent.change(screen.getByLabelText('Guidance'),{target:{value:'te'}});
  expect(document.body.textContent).toMatch(/[అ-హ]/);
});

it('prints only the selected draft and removes the temporary frame',()=>{
  render(<><p>Unrelated record</p><OfflineOralReport sample experimentalLabel="BENIGN"
    report={{status:'pending_clinician_review',history:'Example history'}}/></>);
  const append = document.body.append.bind(document.body);
  const spy = vi.spyOn(document.body,'append').mockImplementation(frame=>{
    append(frame);
    frame.contentWindow.print=vi.fn();
  });
  try {
    fireEvent.click(screen.getByText('Print / Save as PDF'));
    const frame=document.querySelector('iframe');
    expect(frame.contentWindow.print).toHaveBeenCalled();
    const content=frame.contentDocument.body.textContent;
    expect(content).toContain('Example history');
    expect(content).toContain('Demonstration sample');
    expect(content).not.toMatch(/BENIGN|Unrelated record|Save as PDF/);
    frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('afterprint'));
    expect(frame.isConnected).toBe(false);
  } finally {spy.mockRestore();}
});
