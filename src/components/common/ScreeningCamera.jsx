import {useEffect, useRef, useState} from 'react';

function message(error, te) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return te ? 'బ్రౌజర్ సెట్టింగ్స్‌లో కెమెరా అనుమతిని ఇచ్చి మళ్లీ ప్రయత్నించండి.' :
        'Allow camera access in the browser site settings and device permissions, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return te ? 'కెమెరాను కనెక్ట్ చేసి మళ్లీ ప్రయత్నించండి.' :
        'Camera unavailable. Connect a webcam, then try again.';
    default:
      return te ? 'కెమెరా ఉపయోగిస్తున్న ఇతర యాప్‌లను మూసి మళ్లీ ప్రయత్నించండి.' :
        'Close other apps using this camera, then try again or upload a photo.';
  }
}

export function useScreeningCamera(isMobile, language) {
  const te = language === 'te';
  const [devices, setDevices] = useState([]);
  const [selected, setSelected] = useState('');
  const [stream, setStream] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const videoRef = useRef(null);
  const current = useRef(null);
  const attempt = useRef(0);
  const listVersion = useRef(0);
  const facing = useRef(isMobile ? 'environment' : 'user');

  function release() {
    attempt.current++;
    const old = current.current;
    current.current = null;
    old?.getTracks().forEach(track => track.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  function stopCamera() {
    release();
    setStream(null);
    setReady(false);
    setLoading(false);
    setError('');
  }

  async function refresh() {
    const version = ++listVersion.current;
    try {
      const list = await navigator.mediaDevices?.enumerateDevices?.();
      if (!list || version !== listVersion.current) return;
      const inputs = list.filter(d => d.kind === 'videoinput' && d.deviceId);
      setDevices(inputs);
      if (!current.current) setSelected(id => inputs.some(d => d.deviceId === id) ? id : '');
    } catch {
      // Some browsers allow capture but limit device enumeration.
    }
  }

  useEffect(() => {
    const media = navigator.mediaDevices;
    refresh();
    media?.addEventListener?.('devicechange', refresh);
    window.addEventListener('pagehide', stopCamera);
    return () => {
      listVersion.current++;
      media?.removeEventListener?.('devicechange', refresh);
      window.removeEventListener('pagehide', stopCamera);
      release();
    };
  }, []);

  async function startCamera(id = '') {
    stopCamera();
    const version = attempt.current;
    setSelected(id);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(te ? 'HTTPS ద్వారా తెరవండి లేదా ఫోటో అప్‌లోడ్ చేయండి.' :
        'Open this page over HTTPS in a camera-enabled browser or upload a photo.');
      return;
    }
    setLoading(true);
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          ...(id ? {deviceId: {exact: id}} : {facingMode: {ideal: facing.current}}),
          width: {ideal: 1920}, height: {ideal: 1080},
        },
      });
      if (version !== attempt.current) {
        next.getTracks().forEach(track => track.stop());
        return;
      }
      current.current = next;
      const track = next.getVideoTracks()[0];
      const settings = track.getSettings?.() || {};
      setSelected(settings.deviceId || id);
      if (settings.facingMode) facing.current = settings.facingMode;
      track.addEventListener('ended', () => {
        if (current.current !== next) return;
        stopCamera();
        setSelected('');
        setError(message({name:'NotFoundError'}, te));
        refresh();
      }, {once:true});
      setStream(next);
      setLoading(false);
      refresh();
    } catch (err) {
      if (version !== attempt.current) return;
      stopCamera();
      setError(message(err, te));
      refresh();
    }
  }

  useEffect(() => {
    if (!stream || !videoRef.current) return;
    const video = videoRef.current;
    video.srcObject = stream;
    video.play()?.catch(err => {
      if (current.current !== stream) return;
      stopCamera();
      setError(message(err, te));
    });
  }, [stream]);

  function switchCamera() {
    if (devices.length > 1) {
      const index = devices.findIndex(d => d.deviceId === selected);
      startCamera(devices[(index + 1) % devices.length].deviceId);
    } else {
      facing.current = facing.current === 'environment' ? 'user' : 'environment';
      startCamera('');
    }
  }

  return {videoRef, startCamera, stopCamera,
    cameraActive: !!stream, cameraLoading: loading, cameraError: error, setCameraError: setError,
    videoReady: ready, setVideoReady: setReady, handleSwitchCamera: switchCamera};
}
