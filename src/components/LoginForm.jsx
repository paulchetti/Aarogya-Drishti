import React, { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { authenticateEmployee, DEPARTMENT_CONFIGS } from '../services/employeeAuthService';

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
  const [authError, setAuthError] = useState('');
  const [showGuide, setShowGuide] = useState(false);

  const selectedDeptConfig = DEPARTMENT_CONFIGS[formData.designation];

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    if (authError) {
      setAuthError('');
    }
  };

  const handleQuickFill = (designation, username, password) => {
    setFormData({
      designation,
      username,
      password,
      rememberMe: true,
    });
    setAuthError('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setAuthError('');

    const authResult = authenticateEmployee(
      formData.designation,
      formData.username,
      formData.password
    );

    if (!authResult.success) {
      setAuthError(authResult.message);
      return;
    }

    // Pass validated form data along with authenticated employee payload
    onSubmit({
      ...formData,
      authenticatedEmployee: authResult.user,
    });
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

      {authError && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #f87171',
            borderRadius: '10px',
            padding: '10px 14px',
            color: '#991b1b',
            fontSize: '0.82rem',
            lineHeight: 1.4,
            display: 'flex',
            alignItems: 'flex-start',
            gap: '8px',
            marginBottom: '14px',
          }}
          role="alert"
        >
          <span style={{ fontSize: '1rem', lineHeight: 1 }}>⚠️</span>
          <div>
            <strong>Authentication Failed:</strong> {authError}
          </div>
        </div>
      )}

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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <label htmlFor="loginUsername">Username</label>
          {selectedDeptConfig && (
            <span
              style={{
                fontSize: '0.72rem',
                color: selectedDeptConfig.badgeColor,
                fontWeight: 600,
                fontFamily: 'monospace',
              }}
            >
              Prefix: {selectedDeptConfig.prefix}*
            </span>
          )}
        </div>
        <div className="input-wrap">
          <input
            id="loginUsername"
            name="username"
            type="text"
            placeholder={
              selectedDeptConfig
                ? `e.g. ${selectedDeptConfig.example}`
                : 'Enter your unique departmental username'
            }
            autoComplete="username"
            value={formData.username}
            onChange={handleChange}
            required
          />
        </div>
        {selectedDeptConfig && (
          <p
            style={{
              margin: '4px 0 0 2px',
              fontSize: '0.72rem',
              color: '#64748b',
              lineHeight: 1.3,
            }}
          >
            ℹ Format: <code style={{ color: '#0f172a', fontWeight: 600 }}>{selectedDeptConfig.example}</code>
          </p>
        )}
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

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <label className="remember" style={{ margin: 0 }}>
          <input
            type="checkbox"
            id="rememberMe"
            name="rememberMe"
            checked={formData.rememberMe}
            onChange={handleChange}
          />
          Remember me
        </label>

        <button
          type="button"
          onClick={() => setShowGuide((prev) => !prev)}
          style={{
            background: 'none',
            border: 'none',
            color: '#f97316',
            fontSize: '0.75rem',
            fontWeight: 700,
            cursor: 'pointer',
            padding: 0,
            textDecoration: 'underline',
          }}
        >
          {showGuide ? 'Hide Sample Credentials ▲' : 'Demo Credentials Guide ▼'}
        </button>
      </div>

      {showGuide && (
        <div
          style={{
            background: '#fff7ed',
            border: '1px solid #fed7aa',
            borderRadius: '10px',
            padding: '10px 12px',
            fontSize: '0.75rem',
            color: '#7c2d12',
            marginTop: '8px',
          }}
        >
          <div style={{ fontWeight: 800, marginBottom: '6px' }}>
            🔑 Standard Pre-Configured Departmental Logins:
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>
                <strong>ANM:</strong> <code>anm.paderu.lakshmi</code> / <code>Anm@2026!</code>
              </span>
              <button
                type="button"
                onClick={() => handleQuickFill('anm', 'anm.paderu.lakshmi', 'Anm@2026!')}
                style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#ea580c', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                Fill
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>
                <strong>PHC:</strong> <code>phc.mo.paderu.sandeep</code> / <code>Phc@2026!</code>
              </span>
              <button
                type="button"
                onClick={() => handleQuickFill('phc_officer', 'phc.mo.paderu.sandeep', 'Phc@2026!')}
                style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#0d9488', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                Fill
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>
                <strong>Specialist:</strong> <code>spec.onco.oral.ananya</code> / <code>Spec@2026!</code>
              </span>
              <button
                type="button"
                onClick={() => handleQuickFill('specialist', 'spec.onco.oral.ananya', 'Spec@2026!')}
                style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                Fill
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>
                <strong>District Admin:</strong> <code>dmho.asr.venkateswara</code> / <code>Dmho@2026!</code>
              </span>
              <button
                type="button"
                onClick={() => handleQuickFill('district_admin', 'dmho.asr.venkateswara', 'Dmho@2026!')}
                style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#c2410c', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                Fill
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>
                <strong>SysAdmin:</strong> <code>sysadmin.asr.root</code> / <code>Admin@2026!</code>
              </span>
              <button
                type="button"
                onClick={() => handleQuickFill('system_admin', 'sysadmin.asr.root', 'Admin@2026!')}
                style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#7c3aed', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                Fill
              </button>
            </div>
          </div>
          <div style={{ marginTop: '6px', fontSize: '0.7rem', color: '#9a3412', fontStyle: 'italic' }}>
            Tip: Logins created by System Admin in the IAM Console can be used directly here!
          </div>
        </div>
      )}

      <button className="primary-btn" type="submit">
        Log in securely →
      </button>
    </form>
  );
}
