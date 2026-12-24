import React, { useState, useEffect } from 'react';
import AadhaarAccess from './AadhaarAccess';
import { useLanguage } from '../context/LanguageContext';
import { watchServerWake } from '../services/serverWake';
import { ITDA_PADERU_MANDALS } from '../services/referralRoutingService';
import {
  requestCitizenOtpAsync,
  verifyCitizenOtpAsync,
} from '../services/citizenAuthService';

export default function RegisterForm({ onSwitchMode, onSubmit, teleconsultNotice = '' }) {
  const { language } = useLanguage();
  const [isOtpMode, setIsOtpMode] = useState(false);
  const [step, setStep] = useState('details'); // 'details' | 'verify_otp'

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    mandal: 'Paderu',
  });

  const demoEnabled = import.meta.env.DEV || import.meta.env.VITE_SYNTHETIC_TRIAL === '1';
  const [otpChallenge, setOtpChallenge] = useState(null); // { email, demoOtp, expiresAt }
  const [otpInput, setOtpInput] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [authError, setAuthError] = useState('');
  const [pending, setPending] = useState(false);
  useEffect(watchServerWake, []);

  const submitOnce = (action) => async (event) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try {
      await action(event);
    } catch {
      setAuthError('Sign-in could not be completed. Please try again.');
    } finally {
      setPending(false);
    }
  };
  const progress = pending && <p role="status" style={{fontSize:13, color:'#115e59'}}>
    {language === 'te' ? 'సర్వర్ ప్రతిస్పందన కోసం వేచి ఉండండి. కొన్ని నిమిషాలు పట్టవచ్చు.'
      : 'Waiting for the sign-in server. This may take a couple of minutes. Please keep this tab open.'}
  </p>;

  useEffect(() => {
    if (step !== 'verify_otp' || !otpChallenge) return undefined;
    const timer = setInterval(() => {
      const rem = Math.max(0, Math.floor((otpChallenge.expiresAt - Date.now()) / 1000));
      setSecondsLeft(rem);
    }, 1000);
    return () => clearInterval(timer);
  }, [step, otpChallenge]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (authError) setAuthError('');
  };

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setAuthError('');

    const res = await requestCitizenOtpAsync({
      isOtpMode,
      name: formData.name,
      email: formData.email,
      phone: formData.phone,
      mandal: formData.mandal,
    });

    if (!res.success) {
      setAuthError(res.message);
      return;
    }

    setOtpChallenge(res);
    setOtpInput('');
    setSecondsLeft(300);
    setStep('verify_otp');
  };

  const handleResendOtp = async () => {
    setAuthError('');
    const res = await requestCitizenOtpAsync({
      isOtpMode,
      name: formData.name,
      email: otpChallenge?.email || formData.email,
      phone: formData.phone,
      mandal: formData.mandal,
    });
    if (!res.success) {
      setAuthError(res.message);
      return;
    }
    setOtpChallenge(res);
    setOtpInput('');
    setSecondsLeft(300);
  };

  const handleVerifyOtpSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');

    const res = await verifyCitizenOtpAsync(otpChallenge?.email || formData.email, otpInput);
    if (!res.success) {
      setAuthError(res.message);
      return;
    }

    onSubmit({
      authenticatedCitizen: res.citizen,
      matchedCount: res.matchedCount,
      serverToken: res.token || null,
      verificationMethod: 'email',
      isOtpMode,
    });
  };

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  /* =========================================================================
     STEP 2: VERIFY 6-DIGIT GMAIL OTP
     ========================================================================= */
  if (step === 'verify_otp' && otpChallenge) {
    return (
      <form className="auth-form register-form active" onSubmit={submitOnce(handleVerifyOtpSubmit)}>
        <fieldset disabled={pending} style={{border:0,padding:0,margin:0,minWidth:0}}>
        <div className="eyebrow">
          {language === 'te' ? 'OTP ధృవీకరణ • దశ 2/2' : 'STEP 2 OF 2 • CODE VERIFICATION'}
        </div>

        <h1>
          {language === 'te' ? (
            <>
              మీ ధృవీకరణ<br />
              <em>కోడ్ నమోదు చేయండి.</em>
            </>
          ) : (
            <>
              Enter your<br />
              <em>verification code.</em>
            </>
          )}
        </h1>

        <p className="form-intro">
          {language === 'te'
            ? `${otpChallenge.email} ఖాతా కోసం 6 అంకెల ధృవీకరణ కోడ్ సిద్ధమైంది.`
            : `We generated a 6-digit verification code for ${otpChallenge.email}. Enter it below to unlock your health records.`}
        </p>

        {authError && (
          <div
            style={{
              background: '#fef2f2',
              border: '1px solid #f87171',
              borderRadius: '10px',
              padding: '10px 14px',
              color: '#991b1b',
              fontSize: '0.8rem',
              marginBottom: '12px',
            }}
            role="alert"
          >
            ⚠️ {authError}
          </div>
        )}

        {demoEnabled && otpChallenge.demoOtp && (
        <div
          style={{
            background: '#eff6ff',
            border: '1.5px solid #93c5fd',
            borderRadius: '12px',
            padding: '10px 14px',
            fontSize: '0.78rem',
            color: '#1e3a8a',
            marginBottom: '14px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
            <strong>🔐 In-App Verification Code Preview</strong>
            <button
              type="button"
              onClick={() => setOtpInput(otpChallenge.demoOtp)}
              style={{
                background: '#2563eb',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                padding: '3px 9px',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Fill Code
            </button>
          </div>
          <div style={{ fontSize: '0.72rem', color: '#3b82f6' }}>
            Source: Aarogya Drishti Auth Challenge • Expires in <strong>{formatTimer(secondsLeft)}</strong>
          </div>
          <div style={{ marginTop: '4px' }}>
            Account: <code>{otpChallenge.email}</code>
          </div>
          <div style={{ marginTop: '6px' }}>
            Verification Code:{' '}
            <strong
              style={{
                fontSize: '1rem',
                letterSpacing: '3px',
                background: '#ffffff',
                padding: '2px 10px',
                borderRadius: '6px',
                border: '1px solid #bfdbfe',
                color: '#0f172a',
              }}
            >
              {otpChallenge.demoOtp}
            </strong>
          </div>
        </div>)}

        <div className="field">
          <label htmlFor="citizenOtpCode">
            {language === 'te' ? '6-అంకెల Gmail OTP కోడ్' : '6-Digit Gmail Verification Code'}
          </label>
          <div className="input-wrap">
            <span className="field-icon">🔐</span>
            <input
              id="citizenOtpCode"
              type="text"
              maxLength={6}
              inputMode="numeric"
              placeholder="Enter 6-digit OTP"
              value={otpInput}
              onChange={(e) => {
                setOtpInput(e.target.value.replace(/\D/g, ''));
                if (authError) setAuthError('');
              }}
              style={{ letterSpacing: '4px', fontWeight: 800, fontSize: '1rem' }}
              required
            />
          </div>
        </div>

        <button className="primary-btn" type="submit">
          {language === 'te' ? 'ధృవీకరించి పోర్టల్ తెరవండి →' : 'Verify Gmail OTP & Enter Portal →'}
        </button>

        <div className="auth-bottom-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px' }}>
          <button
            type="button"
            className="auth-link-btn"
            onClick={() => {
              setStep('details');
              setAuthError('');
            }}
          >
            ← Change Gmail
          </button>

          <button
            type="button"
            className="auth-link-btn"
            onClick={submitOnce(handleResendOtp)}
          >
            {language === 'te' ? 'కోడ్ మళ్ళీ పంపండి' : 'Resend Gmail OTP'}
          </button>
        </div>
        </fieldset>
        {progress}
      </form>
    );
  }

  /* =========================================================================
     STEP 1: ENTER CITIZEN DETAILS OR REGISTERED GMAIL
     ========================================================================= */
  return (
    <form className="auth-form register-form active" onSubmit={submitOnce(handleRequestOtp)}>
      <fieldset disabled={pending} style={{border:0,padding:0,margin:0,minWidth:0}}>
      <div className="eyebrow">
        {isOtpMode
          ? (language === 'te' ? 'పౌర / రోగి సైన్ ఇన్' : 'CITIZEN / PATIENT SIGN IN')
          : (language === 'te' ? 'మీ ఖాతాను సృష్టించండి' : 'CREATE YOUR CITIZEN ACCOUNT')}
      </div>

      <h1>
        {isOtpMode ? (
          language === 'te' ? (
            <>
              తిరిగి<br />
              <em>స్వాగతం.</em>
            </>
          ) : (
            <>
              Access your<br />
              <em>health records.</em>
            </>
          )
        ) : language === 'te' ? (
          <>
            మా సంరక్షణ సంఘంలో<br />
            <em>చేరండి.</em>
          </>
        ) : (
          <>
            Join our care<br />
            <em>community.</em>
          </>
        )}
      </h1>

      <p className="form-intro">
        {isOtpMode
          ? (language === 'te'
              ? 'మీ నమోదిత ఇమెయిల్ చిరునామాను నమోదు చేసి మీ స్క్రీనింగ్ రికార్డులను చూడండి.'
              : 'Enter your registered email address to generate a one-time code and view your screening records.')
          : (language === 'te'
              ? 'మీ పేరు, ఇమెయిల్ మరియు ఫోన్ నంబర్‌ను నమోదు చేసి ఇన్-యాప్ OTPతో ధృవీకరించండి.'
              : 'Enter your name, email, and phone (used to match your village screening records). Verify via 6-digit code.')}
      </p>

      <AadhaarAccess language={language} key={String(isOtpMode)} mode={isOtpMode ? 'login' : 'register'}
        onSubmit={onSubmit} onApply={fields => setFormData(prev => ({ ...prev, ...fields }))} />

      {teleconsultNotice && (
        <div
          style={{
            marginBottom: '12px',
            padding: '10px 12px',
            borderRadius: '10px',
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            color: '#1e3a8a',
            fontSize: '0.78rem',
            fontWeight: 700,
          }}
        >
          🎥 {teleconsultNotice}
        </div>
      )}

      {authError && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #f87171',
            borderRadius: '10px',
            padding: '10px 14px',
            color: '#991b1b',
            fontSize: '0.8rem',
            marginBottom: '12px',
          }}
          role="alert"
        >
          ⚠️ {authError}
        </div>
      )}

      {isOtpMode ? (
        <div className="field">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label htmlFor="regGmailSignIn">
              {language === 'te' ? 'నమోదిత ఇమెయిల్ చిరునామా' : 'Registered Email Address'}
            </label>
            {demoEnabled && <button
              type="button"
              onClick={() => {
                setFormData((prev) => ({ ...prev, email: 'apparao.gm@gmail.com' }));
                setAuthError('');
              }}
              style={{
                background: '#fff7ed',
                border: '1px solid #fdba74',
                color: '#c2410c',
                borderRadius: '6px',
                padding: '2px 7px',
                fontSize: '0.68rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
              title="Fill sample patient Appa Rao's registered email (linked to ADP-2026-0046)"
            >
              Demo Patient: Appa Rao
            </button>}
          </div>
          <div className="input-wrap">
            <span className="field-icon">✉</span>
            <input
              id="regGmailSignIn"
              name="email"
              type="email"
              placeholder={language === 'te' ? 'yourname@gmail.com' : 'yourname@gmail.com'}
              autoComplete="email"
              value={formData.email}
              onChange={handleChange}
              required
            />
          </div>
        </div>
      ) : (
        <>
          <div className="field">
            <label htmlFor="regName">{language === 'te' ? 'పూర్తి పేరు' : 'Full name'}</label>
            <div className="input-wrap">
              <span className="field-icon">◉</span>
              <input
                id="regName"
                name="name"
                type="text"
                placeholder={language === 'te' ? 'మీ పూర్తి పేరును నమోదు చేయండి' : 'Enter your full name'}
                autoComplete="name"
                value={formData.name}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="regEmail">{language === 'te' ? 'Gmail / ఇమెయిల్ చిరునామా (OTP కోసం)' : 'Gmail / Email address (OTP delivery)'}</label>
            <div className="input-wrap">
              <span className="field-icon">✉</span>
              <input
                id="regEmail"
                name="email"
                type="email"
                placeholder="yourname@gmail.com"
                autoComplete="email"
                value={formData.email}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="regPhone">
              {language === 'te' ? 'ఫోన్ నంబర్ (రికార్డుల లింక్ కోసం)' : 'Phone number (to link screening records)'}
            </label>
            <div className="input-wrap">
              <span className="field-icon">☎</span>
              <input
                id="regPhone"
                name="phone"
                type="tel"
                placeholder="+91 98480 12345"
                autoComplete="tel"
                value={formData.phone}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="regMandal">{language === 'te' ? 'మండలం (అల్లూరి సీతారామరాజు జిల్లా)' : 'Mandal (Alluri Sitharama Raju District)'}</label>
            <div className="input-wrap">
              <span className="field-icon">📍</span>
              <select
                id="regMandal"
                name="mandal"
                value={formData.mandal}
                onChange={handleChange}
                required
              >
                {ITDA_PADERU_MANDALS.map((m) => (
                  <option key={m.mandal} value={m.mandal}>
                    {m.mandal} ({m.mandalTe})
                  </option>
                ))}
              </select>
              <span className="select-chevron">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="6 9 12 15 18 9"></polyline>
                </svg>
              </span>
            </div>
          </div>
        </>
      )}

      {demoEnabled && (
      <div className="field">
        <label>{language === 'te' ? 'OTP ధృవీకరణ పద్ధతి' : 'Verification OTP mode'}</label>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#f0fdf4',
            border: '1.5px solid #16a34a',
            borderRadius: '10px',
            padding: '9px 12px',
            fontSize: '0.8rem',
            color: '#14532d',
            fontWeight: 700,
          }}
        >
          <span>◉ 🔐 {language === 'te' ? 'ఇన్-యాప్ 6-అంకెల OTP (సక్రియం)' : 'In-app verification code'}</span>
          <span style={{ fontSize: '0.68rem', color: '#64748b', fontWeight: 600 }}>
            {language === 'te' ? 'బాహ్య ఇమెయిల్ అవసరం లేదు' : 'Direct Code Preview'}
          </span>
        </div>
      </div>)}

      <button className="primary-btn" type="submit">
        {isOtpMode
          ? (language === 'te' ? 'OTP కోడ్ రూపొందించండి →' : 'Generate Sign-In Code →')
          : (language === 'te' ? 'ధృవీకరణ కోడ్ రూపొందించండి →' : 'Generate Verification Code →')}
      </button>

      <div className="auth-bottom-row">
        {isOtpMode ? (
          <>
            {language === 'te' ? 'ఆరోగ్య దృష్టికి కొత్తవారా? ' : 'New to Aarogya Drishti? '}
            <button
              type="button"
              className="auth-link-btn"
              onClick={() => {
                setIsOtpMode(false);
                setAuthError('');
              }}
            >
              {language === 'te' ? 'ఖాతాను సృష్టించండి' : 'Create an account'}
            </button>
          </>
        ) : (
          <>
            {language === 'te' ? 'ఇప్పటికే రిజిస్టర్ అయ్యారా? ' : 'Already registered? '}
            <button
              type="button"
              className="auth-link-btn"
              onClick={() => {
                setIsOtpMode(true);
                setAuthError('');
              }}
            >
              {language === 'te' ? 'OTP కోడ్‌తో సైన్ ఇన్ చేయండి' : 'Sign in with OTP code'}
            </button>
          </>
        )}
      </div>
      </fieldset>
      {progress}
    </form>
  );
}
