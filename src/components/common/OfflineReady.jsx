import React, {useEffect, useState} from 'react';
import {verifyDevice} from '../../services/verifyDevice';

// Verify the exact app release. A connection indicator cannot establish whether
// an offline reload will work, and optional model files are installed separately.
export default function OfflineReady({language}) {
  const te = language === 'te';
  const [phase, setPhase] = useState('checking');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    let active = true;
    const retry = () => setAttempt(n => n + 1);
    setPhase('checking');
    verifyDevice(import.meta.url).then(() => {
      if (active) setPhase('ready');
    }).catch(() => {
      if (active) setPhase('failed');
    });
    window.addEventListener('online',retry);
    navigator.serviceWorker?.addEventListener('controllerchange',retry);
    return () => {
      active = false;
      window.removeEventListener('online',retry);
      navigator.serviceWorker?.removeEventListener('controllerchange',retry);
    };
  }, [attempt]);
  if (!import.meta.env.PROD) return null;
  const messages = te ? {
    checking: 'ఆఫ్‌లైన్ ఫైళ్లను తనిఖీ చేస్తున్నాం. మొదటిసారి ఇంటర్నెట్ అవసరం.',
    ready: 'ఫోటో తనిఖీ, ముసాయిదా నివేదిక ఈ బ్రౌజర్‌లో ఆఫ్‌లైన్‌లో అందుబాటులో ఉన్నాయి.',
    failed: 'ఆఫ్‌లైన్ ఫైళ్లు సిద్ధంగా లేవు. ఇంటర్నెట్‌కు కనెక్ట్ చేసి మళ్లీ ప్రయత్నించండి.',
  } : {
    checking: 'Preparing offline photo checks. Stay connected during first setup.',
    ready: 'Photo checks and draft reports are ready offline in this browser.',
    failed: 'Offline files could not be verified. Reconnect, check storage and retry.',
  };
  return <div role="status" style={{fontSize:13,lineHeight:1.5,color:phase==='failed'?'#92400e':'#115e59'}}>
    {messages[phase]}{' '}
    {phase==='failed' && <button type="button" onClick={()=>setAttempt(n=>n+1)}>
      {te ? 'మళ్లీ ప్రయత్నించండి' : 'Retry setup'}
    </button>}
  </div>;
}
