import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import AadhaarAccess from '../components/AadhaarAccess';
import {apiRequest} from '../services/apiClient';

const provider = vi.hoisted(() => ({}));
vi.mock('../services/aadhaarProvider',async original => ({...await original(),aadhaarProvider:provider}));
vi.mock('../services/apiClient',()=>({apiRequest:vi.fn()}));
vi.mock('../services/referralRoutingService',()=>({ITDA_PADERU_MANDALS:[]}));

afterEach(()=>{
  delete provider.authenticate;
  delete provider.scan;
  apiRequest.mockReset();
});

function open(mode) {
  const submit=vi.fn();
  render(<AadhaarAccess mode={mode} onApply={submit} onSubmit={submit}/>);
  fireEvent.click(screen.getByText(mode==='login' ? /Sign in with Aadhaar/ : /Scan Aadhaar QR/));
  return submit;
}

function consentAndStart() {
  const button=screen.getByRole('button',{name:/Start scan|Continue with Aadhaar/});
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox',{name:/I agree/}));
  fireEvent.click(button);
}

it.each(['register','enroll','login'])('leaves %s unavailable without a provider',mode=>{
  open(mode);
  expect(screen.getByText(/Aadhaar service unavailable/)).toBeVisible();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(apiRequest).not.toHaveBeenCalled();
});

const scan={signatureVerified:true,sharingAuthorized:true,fields:{name:'Test Citizen',uid:'discard'}};
it('requires permission to share and user review before applying verified fields',async()=>{
  provider.scan=vi.fn().mockResolvedValueOnce({...scan,sharingAuthorized:false}).mockResolvedValueOnce(scan);
  const apply=open('register');
  consentAndStart();
  await screen.findByRole('alert');
  expect(screen.queryByText('Test Citizen')).toBeNull();
  fireEvent.click(screen.getByText('Start scan'));
  const use=await screen.findByText('Use these details');
  expect(apply).not.toHaveBeenCalled();
  expect(screen.queryByText(/discard/)).toBeNull();
  fireEvent.click(use);
  expect(apply).toHaveBeenCalledWith({name:'Test Citizen'});
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  expect(apiRequest).not.toHaveBeenCalled();
});

it('ignores a late provider response after consent withdrawal',async()=>{
  let finish;
  provider.scan=vi.fn(()=>new Promise(resolve=>{finish=resolve;}));
  const apply=open('enroll');
  consentAndStart();
  fireEvent.click(screen.getByText('Cancel'));
  expect(provider.scan.mock.calls[0][0].signal.aborted).toBe(true);
  await act(async()=>finish(scan));
  expect(screen.queryByText('Use these details')).toBeNull();
  expect(apply).not.toHaveBeenCalled();
});

it('rejects a login response without a server session',async()=>{
  provider.authenticate=vi.fn().mockResolvedValue({assertion:'test'});
  apiRequest.mockResolvedValue({ok:true,data:{success:true,citizen:{id:'test',role:'citizen'}}});
  const submit=open('login');
  consentAndStart();
  await screen.findByRole('alert');
  expect(apiRequest).toHaveBeenCalledWith('/citizen/aadhaar/exchange',expect.objectContaining({
    method:'POST',body:{assertion:'test',consent:true},
  }));
  expect(submit).not.toHaveBeenCalled();
});
