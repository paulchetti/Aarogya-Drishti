import React from 'react';
import {it, expect, vi, beforeEach, afterEach} from 'vitest';
import {render, screen, act} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {LanguageProvider} from '../context/LanguageContext';
import Inline from '../components/common/InlineOralScreeningSection';
import * as device from '../services/deviceMedGemma';
import {screenOnDevice} from '../services/offlineOral';
import {analyzeOralLesionWithGemini} from '../services/geminiOralCancerService';
import {createScreeningRunner} from '../services/screeningMedGemma';

vi.mock('@litert-lm/core',()=>({}));
vi.mock('../services/deviceMedGemma',()=>({
  deviceCheck:vi.fn(),installed:vi.fn(),loadEngine:vi.fn(),prepareRuntime:vi.fn(),describe:vi.fn(),photoPixels:vi.fn(),
}));
vi.mock('../services/geminiOralCancerService',()=>({analyzeOralLesionWithGemini:vi.fn()}));
vi.mock('../services/offlineOral',()=>({hasOfflineModel:false,screenOnDevice:vi.fn(),prepareOfflineModel:vi.fn()}));

const image = 'data:image/jpeg;base64,AAAA';
const report = {id:'draft',status:'pending_clinician_review',cards:[],symptoms:[]};
const engine = {close:vi.fn(async()=>{})};
beforeEach(()=>{
  localStorage.setItem('aarogya_language','en');
  vi.stubGlobal('__LITERT_URLS__',['/runtime/sdk.js']);
  screenOnDevice.mockResolvedValue({image,report});
  device.installed.mockResolvedValue({});
  device.loadEngine.mockResolvedValue(engine);
  device.photoPixels.mockResolvedValue(new Blob(['pixels']));
  device.describe.mockResolvedValue('Even lighting.');
});
afterEach(()=>{vi.clearAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});

async function setup(){
  const user = userEvent.setup();
  const change=vi.fn();
  render(<LanguageProvider><Inline photoConsentGranted onScreeningChange={change}/></LanguageProvider>);
  await user.upload(document.querySelector('input[type=file]'),new File(['test'],'test.jpg',{type:'image/jpeg'}));
  await user.click(await screen.findByRole('button',{name:'Run on device only'}));
  return {user,change};
}

it('requires permission and keeps the description out of the report and cloud',async()=>{
  const {user,change}=await setup();
  const button=await screen.findByRole('button',{name:'Describe with MedGemma'});
  expect(button).toBeDisabled();
  expect(device.loadEngine).not.toHaveBeenCalled();
  const permission=screen.getByRole('checkbox',{name:/permission to use/});
  await user.click(permission);
  await user.click(button);
  await screen.findByText('Even lighting.');
  expect(analyzeOralLesionWithGemini).not.toHaveBeenCalled();
  expect(change.mock.lastCall[0]).toMatchObject({offlineReport:report,aiResult:null});
  expect(JSON.stringify(change.mock.calls)).not.toContain('Even lighting.');
  await user.click(permission);
  expect(screen.queryByText('Even lighting.')).toBeNull();
});

it('aborts a retaken photo and ignores its stale result',async()=>{
  let finish;
  device.describe.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const {user}=await setup();
  await user.click(await screen.findByRole('checkbox',{name:/permission to use/}));
  await user.click(screen.getByRole('button',{name:'Describe with MedGemma'}));
  await screen.findByText(/Describing on this device/);
  const signal=device.describe.mock.lastCall[2];
  await user.click(screen.getByRole('button',{name:/Clear . Retake Photo/}));
  expect(signal.aborted).toBe(true);
  await act(async()=>finish('Stale output'));
  expect(screen.queryByText('Stale output')).toBeNull();
});

it('preserves the offline draft when model storage is empty',async()=>{
  device.installed.mockResolvedValueOnce(null);
  const {change}=await setup();
  await screen.findByText(/not installed in this browser/);
  expect(change.mock.lastCall[0].offlineReport).toEqual(report);
  expect(analyzeOralLesionWithGemini).not.toHaveBeenCalled();
});

it('never passes an image that failed the quality check to MedGemma',async()=>{
  screenOnDevice.mockRejectedValueOnce(Error('Too dark. Retake the photo.'));
  await setup();
  await screen.findByText(/Too dark/);
  expect(device.describe).not.toHaveBeenCalled();
  expect(device.deviceCheck).not.toHaveBeenCalled();
});

it('reuses the GPU engine but releases it after two idle minutes',async()=>{
  vi.useFakeTimers();
  const run=createScreeningRunner();
  const signal=new AbortController().signal;
  await run(image,signal,vi.fn());
  await vi.advanceTimersByTimeAsync(90000);
  await run(image,signal,vi.fn());
  expect(device.loadEngine).toHaveBeenCalledTimes(1);
  expect(device.describe).toHaveBeenCalledTimes(2);
  expect(device.describe.mock.lastCall[3]).toBe(24);
  expect(device.photoPixels.mock.lastCall[1]).toBe(512);
  await vi.advanceTimersByTimeAsync(119999);
  expect(engine.close).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(engine.close).toHaveBeenCalledOnce();
});

it('rechecks after setup without discarding the local draft',async()=>{
  device.deviceCheck.mockRejectedValueOnce(Error('No WebGPU adapter available.'));
  const {user,change}=await setup();
  await screen.findByText(/No WebGPU/);
  await user.click(screen.getByRole('button',{name:'Recheck device'}));
  expect(await screen.findByRole('button',{name:'Describe with MedGemma'})).toBeDisabled();
  expect(screenOnDevice).toHaveBeenCalledOnce();
  expect(change.mock.lastCall[0].offlineReport).toEqual(report);
});

it('discards late output when research permission is withdrawn',async()=>{
  let finish;
  device.describe.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const {user}=await setup();
  const permission=await screen.findByRole('checkbox',{name:/permission to use/});
  await user.click(permission);
  await user.click(screen.getByRole('button',{name:'Describe with MedGemma'}));
  await screen.findByText(/Describing on this device/);
  await user.click(permission);
  expect(device.describe.mock.lastCall[2].aborted).toBe(true);
  await act(async()=>finish('Discarded text'));
  expect(screen.queryByText('Discarded text')).toBeNull();
});
