import React from 'react';
import {it, expect, vi} from 'vitest';
import {render, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {LanguageProvider} from '../context/LanguageContext';
import Inline, {buildInlinePatientScreeningFields} from '../components/common/FieldPhotoSection';
import {screenOnDevice} from '../services/offlineOral';
import OnlineScreening from '../components/common/InlineOralScreeningSection';
import {analyzeOralLesionWithGemini} from '../services/geminiOralCancerService';

vi.mock('../services/geminiOralCancerService',()=>({analyzeOralLesionWithGemini:vi.fn()}));

it('keeps Gemini failures separate from explicitly requested device checks',async()=>{
  const user=userEvent.setup();
  localStorage.setItem('aarogya_language','en');
  render(<LanguageProvider><OnlineScreening photoConsentGranted /></LanguageProvider>);
  await user.upload(document.querySelector('input[type=file]'),new File(['test'],'test.jpg',{type:'image/jpeg'}));
  const online=await screen.findByRole('button',{name:/Run AI Oral Screening/i});
  analyzeOralLesionWithGemini.mockRejectedValueOnce({code:'AI_TIMEOUT',status:504});
  await user.click(online);
  await screen.findByText(/timed out/i);
  const connection=vi.spyOn(navigator,'onLine','get').mockReturnValue(false);
  try {
    await user.click(online);
    await screen.findByText(/You are offline/);
    expect(analyzeOralLesionWithGemini).toHaveBeenCalledOnce();
    expect(screenOnDevice).not.toHaveBeenCalled();
    screenOnDevice.mockRejectedValueOnce(Error('Too dark. Retake the photo.'));
    await user.click(screen.getByRole('button',{name:/Run on device only/i}));
    expect(screenOnDevice).toHaveBeenCalledOnce();
  } finally {
    connection.mockRestore();
    vi.clearAllMocks();
  }
});

vi.mock('../services/offlineOral',()=>({
  hasOfflineModel:false,prepareOfflineModel:async()=>{},screenOnDevice:vi.fn(),
}));

it('shows the structured offline draft even when online without packaged weights', async()=>{
  const user = userEvent.setup();
  localStorage.setItem('aarogya_language','en');
  screenOnDevice.mockResolvedValueOnce({report:{status:'pending_clinician_review',model:'unavailable',symptoms:['burning'],history:'Test history'}});
  render(<LanguageProvider><Inline photoConsentGranted habitsSummary="Test history" reportedSymptoms={['burning']}/></LanguageProvider>);
  await user.upload(document.querySelector('input[type=file]'),new File(['test'],'test.jpg',{type:'image/jpeg'}));
  await user.click(await screen.findByRole('button',{name:/Generate offline report/}));
  await user.click(await screen.findByText('Clinical review worksheet'));
  await screen.findByText(/No validated lesion classification available/);
  for(const name of [/Clinical parameters/,/Clinical differentials/,/Biopsy recommendation/,/Visual findings for referral/,/Oncology triage/]){
    expect(screen.getByRole('heading',{name})).toBeInTheDocument();
  }
  expect(screenOnDevice).toHaveBeenCalledWith(expect.any(String),['burning'],'Test history');
  expect(screen.getByText('Test history')).toBeInTheDocument();
  expect(screen.queryByText(/urgent specialist review/i)).toBeNull();
  vi.clearAllMocks();
});

it('runs offline without network access, attaches only the pending report and clears on retake',async()=>{
  const user=userEvent.setup();
  localStorage.setItem('aarogya_language','en');
  const onChange=vi.fn();
  const report={id:'test',status:'pending_clinician_review',quality:{brightness:100,glare:1,detail:116},cards:['QA14'],dictionaryVersion:'1.0.0'};
  screenOnDevice.mockResolvedValue({image:'data:image/jpeg;base64,AAAA',report,experimentalLabel:'BENIGN'});
  Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
  try {
    render(<LanguageProvider><Inline photoConsentGranted onScreeningChange={onChange}/></LanguageProvider>);
    await waitFor(()=>expect(screen.queryByText(/Preparing offline model/)).not.toBeInTheDocument());
    expect(screen.queryByText(/Offline model ready/)).not.toBeInTheDocument();
    await user.upload(document.querySelector('input[type=file]'),new File(['test'],'test.jpg',{type:'image/jpeg'}));
    await user.click(await screen.findByRole('button',{name:/Generate offline report/}));
    await screen.findByText(/Offline report · Clinician review needed/);
    const saved=buildInlinePatientScreeningFields(onChange.mock.lastCall[0]);
    expect(saved.aiAssessment).toBeNull();
    expect(saved.oralPhotos[0].offlineReport).toEqual(report);
    expect(JSON.stringify(saved)).not.toContain('BENIGN');
    await user.click(screen.getByRole('button',{name:/Clear \/ Retake Photo/}));
    await waitFor(()=>expect(onChange.mock.lastCall[0].offlineReport).toBeNull());
  } finally {
    Object.defineProperty(navigator,'onLine',{configurable:true,value:true});
  }
});
