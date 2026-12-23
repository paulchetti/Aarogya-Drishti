import React from 'react';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {LanguageProvider} from '../context/LanguageContext';
import Inline from '../components/common/InlineOralScreeningSection';
import Field from '../components/common/FieldPhotoSection';

let media;
const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
function stream(id) {
  const track = Object.assign(new EventTarget(), {stop:vi.fn(), getSettings:()=>({deviceId:id})});
  return {track, getVideoTracks:()=>[track], getTracks:()=>[track]};
}
const devices = ['Built in', 'USB webcam'].map(label=>({label,deviceId:label,kind:'videoinput'}));
beforeEach(()=>{
  localStorage.setItem('aarogya_language','en');
  media = Object.assign(new EventTarget(), {
    enumerateDevices:vi.fn().mockResolvedValue(devices),
    getUserMedia:vi.fn(),
  });
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:media});
  vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();
});
afterEach(()=>{
  vi.restoreAllMocks();
  if (original) Object.defineProperty(navigator,'mediaDevices',original);
  else delete navigator.mediaDevices;
});
const open = ()=>fireEvent.click(screen.getByRole('button',{name:/Open Camera to Capture/i}));
async function readyVideo() {
  await screen.findByText(/Capture Oral Photo/i);
  const video=document.querySelector('video');
  Object.defineProperties(video,{readyState:{value:4},videoWidth:{value:1280},videoHeight:{value:720}});
  fireEvent.loadedData(video);
}

it('requests video permission to discover USB cameras and releases the preview immediately',async()=>{
  const initial=stream('Built in');
  media.enumerateDevices.mockResolvedValueOnce([]);
  media.getUserMedia.mockResolvedValueOnce(initial);
  render(<LanguageProvider><Inline photoConsentGranted /></LanguageProvider>);
  fireEvent.click(screen.getByRole('button',{name:'Allow camera access'}));
  await screen.findByRole('option',{name:'USB webcam'});
  expect(media.getUserMedia).toHaveBeenCalledWith(expect.objectContaining({audio:false}));
  expect(initial.track.stop).toHaveBeenCalledOnce();
  expect(document.querySelector('video')).toBeNull();
});

it.each([Inline, Field])('selects a connected webcam, switches and releases disconnected tracks #%#',async Form=>{
  const first=stream('USB webcam'), second=stream('Built in');
  media.enumerateDevices.mockResolvedValueOnce(devices.slice(0,1));
  media.getUserMedia.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  render(<LanguageProvider><Form photoConsentGranted /></LanguageProvider>);
  await screen.findByRole('option',{name:'Built in'});
  act(()=>media.dispatchEvent(new Event('devicechange')));
  await screen.findByRole('option',{name:'USB webcam'});
  fireEvent.change(screen.getByRole('combobox',{name:/Camera \/ webcam/}),{target:{value:'USB webcam'}});
  expect(media.getUserMedia).not.toHaveBeenCalled();
  open();
  await readyVideo();
  fireEvent.click(await screen.findByText(/Switch Camera/i));
  expect(media.getUserMedia).toHaveBeenNthCalledWith(1,{
    audio:false,video:expect.objectContaining({deviceId:{exact:'USB webcam'}})
  });
  expect(first.track.stop).toHaveBeenCalledOnce();
  await waitFor(()=>expect(document.querySelector('video')?.srcObject).toBe(second));
  act(()=>second.track.dispatchEvent(new Event('ended')));
  await screen.findByText(/Camera unavailable/);
  expect(document.querySelector('video')).toBeNull();
});

it('captures the selected stream for review and stops it before analysis',async()=>{
  const usb=stream('USB webcam');
  media.getUserMedia.mockResolvedValue(usb);
  const onChange=vi.fn();
  const photo='data:image/jpeg;base64,AAAA';
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage:vi.fn(),getImageData:()=>({data:[90,90,90,255]})});
  vi.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockReturnValue(photo);
  render(<LanguageProvider><Inline photoConsentGranted onScreeningChange={onChange}/></LanguageProvider>);
  open();
  await readyVideo();
  fireEvent.click(screen.getByText(/Capture Oral Photo/i));
  expect(usb.track.stop).toHaveBeenCalledOnce();
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({image:photo,aiResult:null}));
  expect(screen.getByRole('button',{name:/Run AI Oral Screening/})).toBeEnabled();
});

it('does not retry with a different camera when access is denied',async()=>{
  media.getUserMedia.mockRejectedValue({name:'NotAllowedError'});
  render(<LanguageProvider><Inline photoConsentGranted /></LanguageProvider>);
  open();
  await screen.findByText(/Allow camera access in the browser/);
  expect(media.getUserMedia).toHaveBeenCalledOnce();
  expect(screen.getByText(/Upload Oral Photo/)).toBeInTheDocument();
});

it('releases a camera permission granted after cancellation',async()=>{
  const late=stream('Built in');
  let grant;
  media.getUserMedia.mockReturnValue(new Promise(resolve=>{grant=resolve;}));
  render(<LanguageProvider><Inline photoConsentGranted /></LanguageProvider>);
  open();
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
  await act(async()=>grant(late));
  expect(late.track.stop).toHaveBeenCalledOnce();
  expect(document.querySelector('video')).toBeNull();
});
