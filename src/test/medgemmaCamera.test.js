import { it, expect, vi } from 'vitest';
import html from '../../ml/camera.html?raw';

it('captures one local frame, requires confirmation and discards stale results', async () => {
  vi.useFakeTimers();
  document.body.innerHTML = html;
  const get = s => document.querySelector(s);
  const video = get('video'), canvas = get('canvas');
  const stop = vi.fn(), drawImage = vi.fn();
  const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(navigator, 'mediaDevices', { configurable:true, value:{
    getUserMedia: async () => ({ getTracks: () => [{stop}] })
  }});
  Object.defineProperties(video, {videoWidth:{value:1920},videoHeight:{value:1080}});
  video.play = async () => {};
  canvas.getContext = () => ({drawImage});
  canvas.toBlob = cb => cb(new Blob(['frame'], {type:'image/jpeg'}));
  let finish;
  const fetch = vi.fn(async path => path === '/status' ? {json:async()=>({ready:true})}
    : path === '/quick' ? {ok:true,json:async()=>({researchOnly:true,view:'tongue',seconds:0.02,brightness:120,glare:1})}
    : new Promise(resolve => {finish = resolve;}));
  vi.stubGlobal('fetch', fetch);
  try {
    await import('../../ml/camera.js');
    await get('#open').onclick();
    get('#capture').click();
    expect(drawImage).toHaveBeenCalledWith(video,0,0,1280,720);
    expect(stop).toHaveBeenCalledOnce();
    expect(get('#run')).toBeDisabled();
    expect(fetch).toHaveBeenCalledTimes(1);
    get('#confirm').click();
    expect(get('#run')).toBeEnabled();
    const job = get('#run').onclick();
    await Promise.resolve();
    expect(fetch).toHaveBeenLastCalledWith('/analyze', expect.objectContaining({body:expect.any(Blob)}));
    await Promise.resolve();
    await Promise.resolve();
    expect(get('#quick')).toHaveTextContent(/Quick ONNX estimate.*tongue/);
    get('#clear').click();
    finish({ok:true,json:async()=>({researchOnly:true,description:'old'})});
    await job;
    expect(get('#result')).toHaveTextContent(/^$/);
    expect(get('#quick')).toHaveTextContent(/^$/);
    expect(canvas.width).toBe(0);
    expect(get('#confirm')).not.toBeChecked();
    expect(get('#run')).toBeDisabled();
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (original) Object.defineProperty(navigator,'mediaDevices',original);
    else delete navigator.mediaDevices;
    document.body.innerHTML = '';
  }
});
