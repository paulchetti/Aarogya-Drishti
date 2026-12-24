import React from 'react';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import TeleconsultationSuite from '../components/clinical/TeleconsultationSuite';

vi.mock('../components/clinical/CallChat', () => ({default: () => null}));
vi.mock('../context/LanguageContext', () => ({useLanguage: () => ({language:'en', t: text => text})}));
vi.mock('../services/videoCallService', () => ({
  fetchIncomingCallInvites: async () => ({incoming:[]}),
  fetchLiveCallState: async () => null,
  joinVideoCall: async () => ({success:true,call:{id:'1'},myPeerId:'peer'}),
  endOrLeaveVideoCall: async () => ({}),
}));
vi.mock('peerjs', () => ({default: class { on() {} destroy() {} }}));

class Stream {
  constructor(tracks = []) { this.tracks = tracks; }
  getTracks() { return this.tracks.slice(); }
  getAudioTracks() { return this.tracks.filter(t => t.kind === 'audio'); }
  getVideoTracks() { return this.tracks.filter(t => t.kind === 'video'); }
  addTrack(track) { this.tracks.push(track); }
  removeTrack(track) { this.tracks = this.tracks.filter(t => t !== track); }
}
function track(kind, facingMode) {
  return {kind, readyState:'live', enabled:true, stop:vi.fn(), getSettings:() => ({facingMode})};
}
const session = {call:{id:'1'},myPeerId:'peer'};
const media = vi.fn();
const devices = Object.getOwnPropertyDescriptor(navigator,'mediaDevices');
beforeEach(() => {
  vi.stubGlobal('MediaStream', Stream);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  media.mockReset();
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:media}});
});
afterEach(() => {
  cleanup();
  if (devices) Object.defineProperty(navigator,'mediaDevices',devices);
  else delete navigator.mediaDevices;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('joins from the lobby without camera access, then requests camera only on demand', async () => {
  media.mockResolvedValueOnce(new Stream([track('audio')])).mockResolvedValueOnce(new Stream([track('video','user')]));
  render(<TeleconsultationSuite/>);
  fireEvent.click(screen.getByLabelText(/Join with audio only/));
  fireEvent.change(screen.getByPlaceholderText(/Enter Room Code/), {target:{value:'AD-7482'}});
  fireEvent.click(screen.getByText('Verify & Join'));
  await waitFor(() => expect(screen.getByText('Start Video').closest('button')).toBeEnabled());
  expect(media).toHaveBeenCalledTimes(1);
  expect(media).toHaveBeenCalledWith({audio:true, video:false});
  expect(screen.getByText('Freeze-Frame').closest('button')).toBeDisabled();
  fireEvent.click(screen.getByText('Start Video'));
  await screen.findByText('Stop Video');
  expect(media.mock.calls[1][0].audio).toBe(false);
});

it('releases the old camera before requesting rear camera and keeps the mic muted', async () => {
  const mic = track('audio'), front = track('video','user'), rear = track('video','environment');
  media.mockResolvedValueOnce(new Stream([mic])).mockResolvedValueOnce(new Stream([front]))
    .mockImplementationOnce(async () => { expect(front.stop).toHaveBeenCalled(); return new Stream([rear]); });
  const view = render(<TeleconsultationSuite prejoinedCall={session}/>);
  await screen.findByText('Stop Video');
  fireEvent.click(screen.getByText('Mute'));
  fireEvent.click(screen.getByText('Rear Cam'));
  await screen.findByText('Front Cam');
  expect(media.mock.calls[2][0]).toMatchObject({audio:false,video:{facingMode:{exact:'environment'}}});
  expect(mic.enabled).toBe(false);
  expect(mic.stop).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Stop Video'));
  expect(rear.stop).toHaveBeenCalled();
  view.unmount();
  expect(mic.stop).toHaveBeenCalled();
});

it('shows permission recovery while audio stays connected', async () => {
  const mic = track('audio');
  media.mockResolvedValueOnce(new Stream([mic])).mockRejectedValueOnce(new DOMException('denied','NotAllowedError'));
  render(<TeleconsultationSuite prejoinedCall={session}/>);
  await screen.findByText(/Allow camera access/);
  expect(screen.getByText('Retry camera')).toBeEnabled();
  expect(screen.getByText('Freeze-Frame').closest('button')).toBeDisabled();
  expect(mic.stop).not.toHaveBeenCalled();
});

it('stops the microphone and any late camera grants after leaving the call', async () => {
  const mic = track('audio'), camera = track('video','user');
  let grant;
  media.mockResolvedValueOnce(new Stream([mic])).mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }));
  const view = render(<TeleconsultationSuite prejoinedCall={session}/>);
  await waitFor(() => expect(media).toHaveBeenCalledTimes(2));
  view.unmount();
  expect(mic.stop).toHaveBeenCalled();
  await act(async () => grant(new Stream([camera])));
  expect(camera.stop).toHaveBeenCalled();
});

it('restores the front camera when the browser ignores an exact rear lens request', async () => {
  const wrongLens = track('video','user');
  media.mockResolvedValueOnce(new Stream([track('audio')]))
    .mockResolvedValueOnce(new Stream([track('video','user')]))
    .mockResolvedValueOnce(new Stream([wrongLens]))
    .mockResolvedValueOnce(new Stream([track('video','user')]));
  render(<TeleconsultationSuite prejoinedCall={session}/>);
  await screen.findByText('Stop Video');
  fireEvent.click(screen.getByText('Rear Cam'));
  await screen.findByText(/previous camera is still active/);
  expect(wrongLens.stop).toHaveBeenCalled();
  expect(media.mock.calls[3][0]).toMatchObject({video:{facingMode:{exact:'user'}}});
  expect(screen.getByText('Rear Cam').closest('button')).toBeEnabled();
});

it('releases late display grants and blocks snapshots when joining without a camera', async () => {
  let grant;
  navigator.mediaDevices.getDisplayMedia = vi.fn(() => new Promise(resolve => { grant = resolve; }));
  const display = track('video');
  media.mockResolvedValueOnce(new Stream([track('audio')]));
  const view = render(<TeleconsultationSuite prejoinedCall={{...session,audioOnly:true}}/>);
  await waitFor(() => expect(screen.getByText('Share Screen').closest('button')).toBeEnabled());
  fireEvent.click(screen.getByText('Share Screen'));
  expect(screen.getByText('Freeze-Frame').closest('button')).toBeDisabled();
  view.unmount();
  await act(async () => grant(new Stream([display])));
  expect(display.stop).toHaveBeenCalled();
});
