import React, { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';

export default function LoginForm({
  onSubmit,
}) {
  const { language } = useLanguage();
  const [formData, setFormData] = useState({
    designation: '',
    username: '',
    password: '',
    rememberMe: false,
  });
  const [showPassword, setShowPassword] = useState(false);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(formData);
  };

  return (
    <form className="auth-form login-form active" onSubmit={handleSubmit}>
      <div className="employee-login-header">
        <h1 className="employee-login-title">
          {language === 'te' ? (
            <>
              స్వాగతం<br />
              <span>ఆరోగ్య దృష్టి</span>
            </>
          ) : (
            <>
              WELCOME TO<br />
              <span>AAROGYA DRISHTI</span>
            </>
          )}
        </h1>
        <p className="employee-login-subtitle">
          {language === 'te'
            ? 'మీ సురక్షిత ఆరోగ్య సంరక్షణ వర్క్‌స్పేస్‌లోకి కొనసాగడానికి సైన్ ఇన్ చేయండి.'
            : 'Sign in to continue to your secure healthcare workspace.'}
        </p>
      </div>

      <div className="field">
        <label htmlFor="loginDesignation">Designation</label>
        <div className="input-wrap">
          <span className="field-icon">✉</span>
          <select
            id="loginDesignation"
            name="designation"
            value={formData.designation}
            onChange={handleChange}
            className={!formData.designation ? 'placeholder-selected' : ''}
            required
          >
            <option value="" disabled>Select your designation</option>
            <option value="phc_officer">Primary Health Centre (PHC) Medical Officer</option>
            <option value="specialist">Oral Oncology Specialist</option>
            <option value="district_admin">District Health Officer (DMHO)</option>
            <option value="anm">Village Health Worker (ANM / ASHA)</option>
            <option value="system_admin">System Administrator</option>
          </select>
          <span className="select-chevron">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </span>
        </div>
      </div>

      <div className="field">
        <label htmlFor="loginUsername">Username</label>
        <div className="input-wrap">
          <input
            id="loginUsername"
            name="username"
            type="text"
            placeholder="Enter your username"
            autoComplete="username"
            value={formData.username}
            onChange={handleChange}
            required
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="loginPassword">Password</label>
        <div className="input-wrap">
          <span className="field-icon">⌑</span>
          <input
            id="loginPassword"
            name="password"
            type={showPassword ? 'text' : 'password'}
            placeholder="Enter your password"
            autoComplete="current-password"
            value={formData.password}
            onChange={handleChange}
            required
          />
          <button
            className="show-password"
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      <label className="remember">
        <input
          type="checkbox"
          id="rememberMe"
          name="rememberMe"
          checked={formData.rememberMe}
          onChange={handleChange}
        />
        Remember me
      </label>

      <button className="primary-btn" type="submit">
        Log in securely →
      </button>
    </form>
  );
}
