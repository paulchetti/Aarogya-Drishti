import React, { useEffect, useRef, useState } from 'react';
import { aadhaarProvider, sharedFields } from '../services/aadhaarProvider';
import { apiRequest } from '../services/apiClient';
import { ITDA_PADERU_MANDALS } from '../services/referralRoutingService';

export default function AadhaarAccess({ mode, onSubmit, onApply, catchment, language }) {
  const login = mode === 'login';
  const t = (en, te) => language === 'te' ? te : en;
  const enabled = typeof aadhaarProvider?.[login ? 'authenticate' : 'scan'] === 'function';
  const [consent, setConsent] = useState(false);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef(null);
  const video = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  function reset() {
    request.current?.abort();
    request.current = null;
    setConsent(false);
    setPreview(null);
    setBusy(false);
    setFailed(false);
  }

  async function start() {
    if (!enabled || !consent || request.current) return;
    const { signal } = request.current = new AbortController();
    setBusy(true);
    setFailed(false);
    try {
      if (!login) {
        const result = await aadhaarProvider.scan({ signal, video: video.current });
        if (signal.aborted) return;
        const fields = sharedFields(result, mode, ITDA_PADERU_MANDALS, catchment);
        if (!fields) throw new Error();
        setPreview(fields);
        return;
      }
      const { assertion } = await aadhaarProvider.authenticate({ signal });
      if (signal.aborted) return;
      if (typeof assertion !== 'string' || !assertion.trim()) throw new Error();
      const { ok, data } = await apiRequest('/citizen/aadhaar/exchange', {
        method: 'POST', body: { assertion, consent: true }, timeoutMs: 30000,
      });
      if (signal.aborted) return;
      if (!ok || data?.success !== true || !data.citizen?.id || data.citizen.role !== 'citizen' ||
          typeof data.token !== 'string' || !data.token.trim()) throw new Error();
      onSubmit({ authenticatedCitizen: data.citizen, serverToken: data.token,
        matchedCount: data.matchedCount, verificationMethod: 'aadhaar', isOtpMode: true });
    } catch {
      if (!signal.aborted) setFailed(true);
    } finally {
      if (!signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  const button = { border: 0, background: '#115e59', color: 'white', borderRadius: 8, padding: '8px 12px', marginRight: 6 };
  return (
    <details onToggle={e => { if (!e.currentTarget.open) reset(); }}
      style={{ padding: 12, background: '#effaf8', color: '#115e59', fontSize: 14, borderRadius: 10, marginBottom: 14 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
        {login ? t('Sign in with Aadhaar', 'ఆధార్‌తో సైన్ ఇన్') : t('Scan Aadhaar QR', 'ఆధార్ QR స్కాన్ చేయండి')}
        {!enabled && t(' · Unavailable', ' · అందుబాటులో లేదు')}
      </summary>
      {!login && !enabled && import.meta.env.VITE_SYNTHETIC_TRIAL === '1' && (
        <div style={{ marginTop: 10 }}>
          <p>{t('Try autofill with fictional details. No card is scanned or verified.', 'నమూనా వివరాలతో ప్రయత్నించండి. కార్డు స్కాన్ లేదా ధృవీకరణ జరగదు.')}</p>
          {preview ? <>
            {Object.entries(preview).map(([key, value]) => <p key={key}>{key} · {value}</p>)}
            <button type="button" style={button} onClick={() => { onApply(preview); reset(); }}>{t('Apply sample details', 'నమూనా వివరాలు వాడండి')}</button>
            <button type="button" style={button} onClick={reset}>{t('Cancel', 'రద్దు')}</button>
          </> : <button type="button" style={button} onClick={() => setPreview({
            name: 'Sample Citizen',
            ...(!catchment && { mandal: 'Paderu' }),
            ...(mode === 'enroll' && { age: '35', gender: 'Female', hamlet: 'Sample Village' }),
          })}>{t('Preview sample details', 'నమూనా వివరాలు చూడండి')}</button>}
        </div>
      )}
      {!enabled ? <p>{t('Aadhaar service unavailable. Continue below without Aadhaar.', 'ఆధార్ సేవ అందుబాటులో లేదు. ఆధార్ లేకుండా క్రింద కొనసాగండి.')}</p> : <>
        <label style={{ display: 'block', marginBlock: 10 }}>
          <input type="checkbox" checked={consent} onChange={e => e.target.checked ? setConsent(true) : reset()} />{' '}
          {login ? t('I agree to Aadhaar authentication to access my linked account. I can use email instead.',
            'నా ఖాతాలోకి ప్రవేశించడానికి ఆధార్ ధృవీకరణకు అంగీకరిస్తున్నాను. ఇమెయిల్ కూడా ఉపయోగించవచ్చు.')
            : t('I agree to a local QR check and optional sharing of verified details for registration. I can enter details manually. Only reviewed details will be saved on submission.',
              'స్థానిక QR తనిఖీకి, నమోదు కోసం ధృవీకరించిన వివరాలు పంచుకోవడానికి అంగీకరిస్తున్నాను. వివరాలను స్వయంగా నమోదు చేయవచ్చు. సమర్పించినప్పుడు మాత్రమే వివరాలు భద్రపరుస్తారు.')}
        </label>
        {!login && <video ref={video} playsInline muted hidden={!busy} style={{ width: '100%', maxHeight: 260 }} />}
        {failed && <p role="alert">{t('Verification or sharing failed. Continue without Aadhaar.', 'ధృవీకరణ విఫలమైంది. ఆధార్ లేకుండా కొనసాగండి.')}</p>}
        {preview ? <>
          <p>{t('Review before replacing these fields. Check all remaining details manually.', 'మార్చే ముందు వివరాలు పరిశీలించండి. ఇతర వివరాలు సరిచూడండి.')}</p>
          {Object.entries(preview).map(([key, value]) => <p key={key}><strong>{key}</strong> {value}</p>)}
          <button type="button" style={button} onClick={() => { onApply(preview); reset(); }}>{t('Use these details', 'ఈ వివరాలు వాడండి')}</button>
        </> : <button type="button" disabled={busy || !consent} style={{ ...button, opacity: consent ? 1 : .6 }} onClick={start}>
          {busy ? t('Verifying…', 'తనిఖీ చేస్తోంది…') : login ? t('Continue with Aadhaar', 'ఆధార్‌తో కొనసాగండి') : t('Start scan', 'స్కాన్ ప్రారంభించండి')}
        </button>}
        {consent && <button type="button" style={button} onClick={reset}>{t('Cancel', 'రద్దు')}</button>}
      </>}
    </details>
  );
}
