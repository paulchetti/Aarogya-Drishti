import React, { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { ITDA_PADERU_MANDALS } from '../services/referralRoutingService';

export default function RegisterForm({ onSwitchMode, onSubmit }) {
  const { language } = useLanguage();
  const [isOtpMode, setIsOtpMode] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    mandal: 'Paderu',
    identifier: '',
    verificationMethod: 'email',
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit({
      ...formData,
      isOtpMode,
      role: 'citizen',
      name: isOtpMode ? (formData.identifier.split('@')[0] || 'Citizen User') : (formData.name || 'Citizen User'),
    });
  };

  return (
    <form className="auth-form register-form active" onSubmit={handleSubmit}>
      <div className="eyebrow">
        {language === 'te' ? 'మీ ఖాతాను సృష్టించండి' : 'CREATE YOUR ACCOUNT'}
      </div>

      <h1>
        {language === 'te' ? (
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
        {language === 'te'
          ? 'మీ పేరు, ఇమెయిల్ మరియు ఫోన్ నంబర్‌ను నమోదు చేయండి. ఇమెయిల్ లేదా SMS ద్వారా పంపిన కోడ్‌తో ఒకసారి ధృవీకరించండి.'
          : 'Enter your name, email, and phone. Verify once with a code sent by email or SMS.'}
      </p>

      {isOtpMode ? (
        /* Sign in with OTP Mode (as per source image) */
        <div className="field">
          <label htmlFor="regIdentifier">
            {language === 'te' ? 'నమోదిత ఇమెయిల్ లేదా ఫోన్' : 'Registered email or phone'}
          </label>
          <div className="input-wrap">
            <span className="field-icon">✉</span>
            <input
              id="regIdentifier"
              name="identifier"
              type="text"
              placeholder={language === 'te' ? 'ఇమెయిల్ చిరునామా లేదా ఫోన్ నంబర్' : 'Email address or phone number'}
              autoComplete="username"
              value={formData.identifier}
              onChange={handleChange}
              required
            />
          </div>
        </div>
      ) : (
        /* Full Registration Mode */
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
            <label htmlFor="regEmail">{language === 'te' ? 'ఇమెయిల్ చిరునామా' : 'Email address'}</label>
            <div className="input-wrap">
              <span className="field-icon">✉</span>
              <input
                id="regEmail"
                name="email"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                value={formData.email}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="regPhone">{language === 'te' ? 'ఫోన్ నంబర్' : 'Phone number'}</label>
            <div className="input-wrap">
              <span className="field-icon">☎</span>
              <input
                id="regPhone"
                name="phone"
                type="tel"
                placeholder="+91 98765 43210"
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

      {/* Verification channel pills */}
      <div className="field">
        <label>{language === 'te' ? 'ధృవీకరణ కోడ్‌ను దీనికి పంపండి' : 'Send verification code to'}</label>
        <div className="channel-select-grid">
          <button
            type="button"
            className={`channel-option-btn ${formData.verificationMethod === 'email' ? 'selected' : ''}`}
            onClick={() => setFormData((prev) => ({ ...prev, verificationMethod: 'email' }))}
          >
            <span className="channel-radio">{formData.verificationMethod === 'email' ? '◉' : '○'}</span>
            <span className="channel-icon">✉</span>
            <span className="channel-label">{language === 'te' ? 'ఇమెయిల్' : 'Email'}</span>
          </button>
          <button
            type="button"
            className={`channel-option-btn ${formData.verificationMethod === 'sms' ? 'selected' : ''}`}
            onClick={() => setFormData((prev) => ({ ...prev, verificationMethod: 'sms' }))}
          >
            <span className="channel-radio">{formData.verificationMethod === 'sms' ? '◉' : '○'}</span>
            <span className="channel-icon">▣</span>
            <span className="channel-label">{language === 'te' ? 'SMS' : 'SMS'}</span>
          </button>
        </div>
      </div>

      <button className="primary-btn" type="submit">
        {isOtpMode
          ? (language === 'te' ? 'సైన్ ఇన్ కోడ్ పంపండి →' : 'Send sign-in code →')
          : (language === 'te' ? 'ధృవీకరణ కోడ్ పంపండి →' : 'Send verification code →')}
      </button>

      <div className="auth-bottom-row">
        {isOtpMode ? (
          <>
            {language === 'te' ? 'ఆరోగ్య దృష్టికి కొత్తవారా? ' : 'New to Aarogya Drishti? '}
            <button
              type="button"
              className="auth-link-btn"
              onClick={() => setIsOtpMode(false)}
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
              onClick={() => setIsOtpMode(true)}
            >
              {language === 'te' ? 'OTPతో సైన్ ఇన్ చేయండి' : 'Sign in with OTP'}
            </button>
          </>
        )}
      </div>
    </form>
  );
}
