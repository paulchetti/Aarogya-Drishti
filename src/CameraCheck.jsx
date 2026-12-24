import React, {useState} from 'react';
import {useScreeningCamera} from './components/common/ScreeningCamera';
import PhotoCrop from './components/common/PhotoCrop';

export default function CameraCheck() {
  const camera = useScreeningCamera(true, 'en');
  const [original, setOriginal] = useState('');
  const [photo, setPhoto] = useState('');
  const [size, setSize] = useState('');
  function capture() {
    const video = camera.videoRef.current;
    if (!video?.videoWidth || !video.videoHeight || video.readyState < 2) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    const frame = canvas.toDataURL('image/jpeg', .95);
    if (!frame.startsWith('data:image/jpeg')) return camera.setCameraError('Unable to capture. Try again.');
    setOriginal(frame);
    setPhoto(frame);
    camera.stopCamera();
  }
  return <main style={{maxWidth:560,margin:'auto',padding:18,lineHeight:1.6}}>
    <h1>Camera check</h1>
    <p>Use a printed page or an object. Images stay in memory on this device. This check does not upload or analyze them.</p>
    <style>{'main button{padding:12px;margin:4px;background:#075985;color:white;border-radius:8px} main button:disabled{opacity:.5}'}</style>
    {!photo && !camera.cameraActive && !camera.cameraLoading &&
      <button onClick={() => camera.startCamera()}>Open rear camera</button>}
    {camera.cameraLoading && <p>Waiting for camera access…</p>}
    {camera.cameraError && <p role="alert">{camera.cameraError}</p>}
    {camera.cameraActive && <>
      <video muted playsInline autoPlay ref={camera.videoRef} style={{width:'100%',maxHeight:'52dvh'}}
        onPlaying={()=>camera.setVideoReady(true)}/>
      <button disabled={!camera.videoReady} onClick={capture}>Capture</button>
      <button onClick={camera.handleSwitchCamera}>Switch camera</button>
    </>}
    {(camera.cameraLoading || camera.cameraActive) && <button onClick={camera.stopCamera}>Stop</button>}
    {photo && <>
      <img alt="Camera check" src={photo} style={{width:'100%',maxHeight:'48dvh',objectFit:'contain'}}
        onLoad={({target})=>setSize(target.naturalWidth+' × '+target.naturalHeight+' px')}/>
      <p role="status">{photo === original ? 'Full frame' : 'Selected area'} · {size}</p>
      <PhotoCrop source={original} current={photo} onChange={setPhoto}/>
      <button onClick={()=>{setPhoto('');setOriginal('');setSize('');}}>Discard photo</button>
    </>}
  </main>;
}
