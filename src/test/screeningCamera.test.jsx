import React from 'react';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {LanguageProvider} from '../context/LanguageContext';
import Inline from '../components/common/InlineOralScreeningSection';
import Field from '../components/common/FieldPhotoSection';
import CameraCheck from '../CameraCheck';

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
it('checks a rear camera locally and releases it after capture', async ()=>{
  const rear=stream('Rear');
  media.getUserMedia.mockResolvedValue(rear);
  const drawImage=vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage});
  vi.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockReturnValue('data:image/jpeg;base64,AAAA');
  render(<CameraCheck/>);
  fireEvent.click(screen.getByText('Open rear camera'));
  await screen.findByText('Capture');
  expect(media.getUserMedia.mock.calls[0][0].video.facingMode.ideal).toBe('environment');
  const video=document.querySelector('video');
  Object.defineProperties(video,{readyState:{value:4},videoWidth:{value:1920},videoHeight:{value:1080}});
  fireEvent.playing(video);
  fireEvent.click(screen.getByText('Capture'));
  expect(drawImage).toHaveBeenCalledWith(video,0,0);
  expect(rear.track.stop).toHaveBeenCalled();
  expect(screen.getByText('Zoom and select area')).toBeTruthy();
  fireEvent.click(screen.getByText('Discard photo'));
  expect(screen.queryByRole('img')).toBeNull();
});
async function readyVideo() {
  await screen.findByText(/Capture Oral Photo/i);
  const video=document.querySelector('video');
  Object.defineProperties(video,{readyState:{value:4},videoWidth:{value:1280},videoHeight:{value:720}});
  fireEvent.loadedData(video);
}

it.each([Inline, Field])('opens automatically and detects a webcam connected during preview #%#',async Form=>{
  const first=stream('Built in'), second=stream('USB webcam');
  media.enumerateDevices.mockResolvedValue(devices.slice(0,1));
  media.getUserMedia.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  render(<LanguageProvider><Form photoConsentGranted /></LanguageProvider>);
  expect(screen.queryByText(/Refresh cameras|Allow camera access|Camera \/ webcam/i)).toBeNull();
  expect(media.getUserMedia).not.toHaveBeenCalled();
  open();
  await readyVideo();
  expect(media.getUserMedia).toHaveBeenCalledOnce();
  expect(media.getUserMedia.mock.calls[0][0].video.deviceId).toBeUndefined();
  media.enumerateDevices.mockResolvedValue(devices);
  await act(async()=>{media.dispatchEvent(new Event('devicechange'));});
  fireEvent.click(screen.getByText(/Switch Camera/i));
  expect(media.getUserMedia).toHaveBeenNthCalledWith(2,{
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

it.each([Inline, Field])('reviews a zoomed area and restores the full camera frame #%#',async Form=>{
  const webcam=stream('Built in');
  media.getUserMedia.mockResolvedValue(webcam);
  const onChange=vi.fn();
  const full='data:image/jpeg;base64,AAAA', crop='data:image/jpeg;base64,BBBB';
  const drawImage=vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({
    drawImage,getImageData:()=>({data:[90,90,90,255]}),
  });
  vi.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockReturnValueOnce(full).mockReturnValue(crop);
  render(<LanguageProvider><Form photoConsentGranted onScreeningChange={onChange}/></LanguageProvider>);
  open();
  await readyVideo();
  fireEvent.click(screen.getByText(/Capture Oral Photo/i));
  expect(webcam.track.stop).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button',{name:/Zoom and select area/i}));
  const image=screen.getByAltText('Full photo for cropping');
  Object.defineProperties(image,{naturalWidth:{value:1280},naturalHeight:{value:720}});
  fireEvent.load(image);
  const zoom=screen.getByRole('slider',{name:/Zoom/i});
  fireEvent.change(zoom,{target:{value:'6'}});
  expect(screen.getByRole('button',{name:/Use selected area/i})).toBeDisabled();
  fireEvent.change(zoom,{target:{value:'2'}});
  fireEvent.change(screen.getByRole('slider',{name:/Left \/ right/i}),{target:{value:'1'}});
  fireEvent.change(screen.getByRole('slider',{name:/Up \/ down/i}),{target:{value:'0'}});
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({image:full}));
  fireEvent.click(screen.getByRole('button',{name:/Use selected area/i}));
  await waitFor(()=>expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({image:crop,aiResult:null})));
  expect(drawImage).toHaveBeenLastCalledWith(image,640,0,640,360,0,0,640,360);
  fireEvent.click(screen.getByRole('button',{name:/Restore full photo/i}));
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({image:full,aiResult:null}));
  expect(media.getUserMedia).toHaveBeenCalledOnce();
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
