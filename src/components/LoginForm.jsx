import React, { useState, useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';
import {
  authenticateEmployeeAsync,
  completeFirstLoginPasswordChangeAsync,
  requestEmployeePasswordResetOtpAsync,
  verifyEmployeePasswordResetOtpAsync,
  DEPARTMENT_CONFIGS,
} from '../services/employeeAuthService';

export default function LoginForm({
  onSubmit,
  initialDesignation = '',
  teleconsultNotice = '',
}) {
  const { language } = useLanguage();
  const [authView, setAuthView] = useState('login'); // 'login' | 'force_change_password' | 'forgot_password'

  const [formData, setFormData] = useState({
    designation: initialDesignation || '',
    username: '',
    password: '',
    rememberMe: false,
  });

  useEffect(() => {
    if (initialDesignation && !formData.designation) {
      setFormData((prev) => ({ ...prev, designation: initialDesignation }));
    }
  }, [initialDesignation]);

  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const demoEnabled = import.meta.env.DEV || import.meta.env.VITE_SYNTHETIC_TRIAL === '1';
  const [signingIn, setSigningIn] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  // Forced password change state (first login or admin reset)
  const [pendingUser, setPendingUser] = useState(null);
  const [newPersonalPassword, setNewPersonalPassword] = useState('');
  const [confirmPersonalPassword, setConfirmPersonalPassword] = useState('');

  // Forgot Password via Gmail OTP state
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [recoveryMeta, setRecoveryMeta] = useState(null); // { deliveryEmail, demoOtp, username, employeeName }
  const [recoveryOtpInput, setRecoveryOtpInput] = useState('');
  const [recoveryNewPassword, setRecoveryNewPassword] = useState('');
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState('');

  const selectedDeptConfig = DEPARTMENT_CONFIGS[formData.designation];

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    if (authError) setAuthError('');
    if (authSuccess) setAuthSuccess('');
  };

  const handleQuickFill = (designation, username, password) => {
    setFormData((prev) => ({
      ...prev,
      designation,
      username,
      password,
      rememberMe: true,
    }));
    setAuthError('');
    setAuthSuccess('');
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (signingIn) return;
    setAuthError('');
    setAuthSuccess('');

    setSigningIn(true);
    let authResult;
    try {
      authResult = await authenticateEmployeeAsync(
        formData.designation,
        formData.username,
        formData.password,
        formData.rememberMe
      );
    } catch {
      setAuthError('The staff server could not verify your login. Check your connection and try again.');
      return;
    } finally {
      setSigningIn(false);
    }

    if (!authResult.success) {
      setAuthError(authResult.message);
      return;
    }

    if (authResult.requirePasswordChange) {
      setShowPassword(false);
      setPendingUser(authResult.user);
      setNewPersonalPassword('');
      setConfirmPersonalPassword('');
      setAuthView('force_change_password');
      return;
    }

    onSubmit({
      ...formData,
      authenticatedEmployee: authResult.user,
      serverToken: authResult.token || null,
    });
  };

  const handleForcePasswordChangeSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');

    if (newPersonalPassword.trim().length < 16) {
      setAuthError('New personal password must be at least 16 characters.');
      return;
    }
    if (newPersonalPassword !== confirmPersonalPassword) {
      setAuthError('Passwords do not match. Please confirm carefully.');
      return;
    }

    const res = await completeFirstLoginPasswordChangeAsync({
      employeeId: pendingUser.id,
      username: pendingUser.username,
      currentPassword: formData.password,
      newPassword: newPersonalPassword,
      rememberMe: formData.rememberMe,
    });

    if (!res.success) {
      setAuthError(res.message);
      return;
    }

    onSubmit({
      ...formData,
      password: newPersonalPassword,
      authenticatedEmployee: res.user,
      serverToken: res.token || null,
      passwordJustUpdated: true,
    });
  };

  const handleRequestRecoveryOtp = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');

    const res = await requestEmployeePasswordResetOtpAsync(recoveryIdentifier);
    if (!res.success) {
      setAuthError(res.message);
      return;
    }
    setRecoveryMeta(res);
    setRecoveryOtpInput('');
    setRecoveryNewPassword('');
    setRecoveryConfirmPassword('');
    setAuthSuccess(`6-digit recovery code generated for ${res.deliveryEmail}.`);
  };

  const handleVerifyRecoverySubmit = async (e) => {
    e.preventDefault();
    setAuthError('');

    if (recoveryNewPassword.trim().length < 16) {
      setAuthError('New password must be at least 16 characters long.');
      return;
    }
    if (recoveryNewPassword !== recoveryConfirmPassword) {
      setAuthError('New password and confirmation do not match.');
      return;
    }

    const res = await verifyEmployeePasswordResetOtpAsync(
      recoveryIdentifier,
      recoveryOtpInput,
      recoveryNewPassword
    );

    if (!res.success) {
      setAuthError(res.message);
      return;
    }

    setFormData((prev) => ({
      ...prev,
      designation: res.employee.designation || prev.designation,
      username: res.employee.username,
      password: '',
    }));
    setRecoveryMeta(null);
    setRecoveryOtpInput('');
    setRecoveryNewPassword('');
    setRecoveryConfirmPassword('');
    setAuthView('login');
    setAuthSuccess(`Password reset successful for ${res.employee.username}! Enter your new password to sign in.`);
  };

  /* =========================================================================
     VIEW A: FORCE PASSWORD CHANGE ON FIRST LOGIN / ADMIN RESET
     ========================================================================= */
  if (authView === 'force_change_password' && pendingUser) {
    return (
      <form className="auth-form login-form active" onSubmit={handleForcePasswordChangeSubmit}>
        <div className="employee-login-header">
          <h1 className="employee-login-title">
            SET PERSONAL<br />
            <span>NEW PASSWORD</span>
          </h1>
          <p className="employee-login-subtitle">
            Security Policy: First-time / temporary password detected for{' '}
            <strong>{pendingUser.name}</strong> (<code>{pendingUser.username}</code>).
          </p>
        </div>

        <div
          style={{
            background: '#fffbeb',
            border: '1px solid #f59e0b',
            borderRadius: '10px',
            padding: '10px 14px',
            color: '#92400e',
            fontSize: '0.78rem',
            lineHeight: 1.4,
            marginBottom: '12px',
          }}
        >
          <strong>Temporary password verified.</strong> Choose a private password of at least 16 characters to continue.
        </div>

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
            ⚠️ <strong>Error:</strong> {authError}
          </div>
        )}

        <div className="field">
          <label htmlFor="newPersonalPwd">New Personal Password</label>
          <div className="input-wrap">
            <span className="field-icon">🔒</span>
            <input
              id="newPersonalPwd"
              autoComplete="new-password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Minimum 16 characters"
              value={newPersonalPassword}
              onChange={(e) => {
                setNewPersonalPassword(e.target.value);
                setAuthError('');
              }}
              required
            />
            <button
              className="show-password"
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="confirmPersonalPwd">Confirm Personal Password</label>
          <div className="input-wrap">
            <span className="field-icon">✓</span>
            <input
              id="confirmPersonalPwd"
              autoComplete="new-password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Re-enter your new password"
              value={confirmPersonalPassword}
              onChange={(e) => {
                setConfirmPersonalPassword(e.target.value);
                setAuthError('');
              }}
              required
            />
          </div>
        </div>

        <button className="primary-btn" type="submit">
          Save Password &amp; Enter Portal →
        </button>

        <div className="auth-bottom-row" style={{ marginTop: '12px' }}>
          <button
            type="button"
            className="auth-link-btn"
            onClick={() => {
              setPendingUser(null);
              setAuthView('login');
              setAuthError('');
            }}
          >
            ← Cancel &amp; Return to Login
          </button>
        </div>
      </form>
    );
  }

  /* =========================================================================
     VIEW B: FORGOT PASSWORD VIA GMAIL RECOVERY OTP
     ========================================================================= */
  if (authView === 'forgot_password') {
    return (
      <div className="auth-form login-form active">
        <div className="employee-login-header">
          <h1 className="employee-login-title">
            PASSWORD<br />
            <span>RECOVERY CODE</span>
          </h1>
          <p className="employee-login-subtitle">
            Enter your departmental username or registered email address to generate a recovery verification code.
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
              fontSize: '0.8rem',
              marginBottom: '12px',
            }}
            role="alert"
          >
            ⚠️ <strong>Recovery Error:</strong> {authError}
          </div>
        )}

        {authSuccess && (
          <div
            style={{
              background: '#ecfdf5',
              border: '1px solid #34d399',
              borderRadius: '10px',
              padding: '10px 14px',
              color: '#065f46',
              fontSize: '0.8rem',
              marginBottom: '12px',
            }}
          >
            ✅ {authSuccess}
          </div>
        )}

        {!recoveryMeta ? (
          <form onSubmit={handleRequestRecoveryOtp} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="field">
              <label htmlFor="recoveryIdentifier">Departmental Username or Registered Email</label>
              <div className="input-wrap">
                <span className="field-icon">✉</span>
                <input
                  id="recoveryIdentifier"
                  type="text"
                  placeholder="Enter your assigned username or work email"
                  value={recoveryIdentifier}
                  onChange={(e) => {
                    setRecoveryIdentifier(e.target.value);
                    setAuthError('');
                  }}
                  required
                />
              </div>
            </div>

            <div style={{ fontSize: '0.73rem', color: '#475569', background: '#f8fafc', padding: '8px 10px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              {demoEnabled ? 'Use the verification code preview for testing.' : 'Check your registered work email for your recovery code.'}
            </div>

            <button className="primary-btn" type="submit">
              Generate Recovery Code →
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyRecoverySubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {recoveryMeta?.demoOtp && demoEnabled && (
            <div
              style={{
                background: '#eff6ff',
                border: '1.5px solid #93c5fd',
                borderRadius: '10px',
                padding: '10px 12px',
                fontSize: '0.76rem',
                color: '#1e3a8a',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <strong>🔐 In-App Verification Code Preview</strong>
                <button
                  type="button"
                  onClick={() => setRecoveryOtpInput(recoveryMeta.demoOtp)}
                  style={{
                    background: '#2563eb',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '2px 8px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Fill Code
                </button>
              </div>
              <div>Account: <code>{recoveryMeta.deliveryEmail}</code> ({recoveryMeta.employeeName})</div>
              <div style={{ marginTop: '4px' }}>
                6-Digit Recovery Code:{' '}
                <strong style={{ fontSize: '0.95rem', letterSpacing: '2px', background: '#fff', padding: '2px 8px', borderRadius: '4px', border: '1px solid #bfdbfe' }}>
                  {recoveryMeta.demoOtp}
                </strong>
              </div>
            </div>)}

            <div className="field">
              <label htmlFor="recoveryOtp">6-Digit Recovery Code</label>
              <div className="input-wrap">
                <input
                  id="recoveryOtp"
                  type="text"
                  maxLength={6}
                  placeholder="Enter 6-digit OTP"
                  value={recoveryOtpInput}
                  onChange={(e) => setRecoveryOtpInput(e.target.value.replace(/\D/g, ''))}
                  required
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="recoveryNewPwd">New Password</label>
              <div className="input-wrap">
                <span className="field-icon">🔒</span>
                <input
                  id="recoveryNewPwd"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Minimum 16 characters"
                  value={recoveryNewPassword}
                  onChange={(e) => setRecoveryNewPassword(e.target.value)}
                  required
                />
                <button
                  className="show-password"
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor="recoveryConfirmPwd">Confirm New Password</label>
              <div className="input-wrap">
                <span className="field-icon">✓</span>
                <input
                  id="recoveryConfirmPwd"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Re-enter new password"
                  value={recoveryConfirmPassword}
                  onChange={(e) => setRecoveryConfirmPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <button className="primary-btn" type="submit">
              Verify Code &amp; Reset Password →
            </button>
          </form>
        )}

        <div className="auth-bottom-row" style={{ marginTop: '12px' }}>
          <button
            type="button"
            className="auth-link-btn"
            onClick={() => {
              setRecoveryMeta(null);
              setAuthError('');
              setAuthSuccess('');
              setAuthView('login');
            }}
          >
            ← Back to Employee Sign In
          </button>
        </div>
      </div>
    );
  }

  /* =========================================================================
     VIEW C: STANDARD EMPLOYEE LOGIN
     ========================================================================= */
  return (
    <form className="auth-form login-form active" onSubmit={handleLoginSubmit}>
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

      {teleconsultNotice && (
        <div
          style={{
            background: '#eff6ff',
            border: '1px solid #93c5fd',
            borderRadius: '10px',
            padding: '8px 12px',
            color: '#1e40af',
            fontSize: '0.78rem',
            marginBottom: '12px',
          }}
        >
          📹 {teleconsultNotice}
        </div>
      )}

      {authSuccess && (
        <div
          style={{
            background: '#ecfdf5',
            border: '1px solid #34d399',
            borderRadius: '10px',
            padding: '10px 14px',
            color: '#065f46',
            fontSize: '0.8rem',
            lineHeight: 1.4,
            marginBottom: '12px',
          }}
        >
          ✅ {authSuccess}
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
            {authError}
            {!demoEnabled && (
              <div style={{ marginTop: '4px' }}>
                <a href="/latest.html">Open the latest staff sign-in page</a>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="field">
        <label htmlFor="loginDesignation">Designation</label>
        <div className="input-wrap">
          <span className="field-icon">✉</span>
          <select
            id="loginDesignation"
            disabled={signingIn}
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
            <option value="collector">District Collector</option>
            <option value="anm">Village Health Worker (ANM / ASHA)</option>
            <option value="system_admin">System Administrator</option>
            <option value="diagnostic_center">Diagnostic Centre Staff</option>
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
            disabled={signingIn}
            name="username"
            type="text"
            placeholder={
              demoEnabled && selectedDeptConfig
                ? `e.g. ${selectedDeptConfig.example}`
                : 'Enter your assigned staff username'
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
            {demoEnabled
              ? <>ℹ Format: <code style={{ color: '#0f172a', fontWeight: 600 }}>{selectedDeptConfig.example}</code></>
              : 'Use your full assigned username. Demo accounts are disabled.'}
          </p>
        )}
      </div>

      <div className="field">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <label htmlFor="loginPassword">Password</label>
          <button
            type="button"
            disabled={signingIn}
            onClick={() => {
              setAuthError('');
              setAuthSuccess('');
              setRecoveryIdentifier(formData.username || '');
              setAuthView('forgot_password');
            }}
            style={{
              background: 'none',
              border: 'none',
              color: '#0284c7',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            Forgot password?
          </button>
        </div>
        <div className="input-wrap">
          <span className="field-icon">⌑</span>
          <input
            id="loginPassword"
            disabled={signingIn}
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

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
        <label className="remember" style={{ margin: 0 }}>
          <input
            type="checkbox"
            id="rememberMe"
            disabled={signingIn}
            name="rememberMe"
            checked={formData.rememberMe}
            onChange={handleChange}
          />
          Remember me (7d session)
        </label>

        {demoEnabled && <button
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
        </button>}
      </div>

      {demoEnabled && showGuide && (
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
            🔑 Pre-Configured Departmental Accounts (SHA-256 Protected):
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
                <strong>Collector (trial):</strong> <code>collector.asr.demo</code> / <code>Collector@2026!</code>
              </span>
              <button
                type="button"
                onClick={() => handleQuickFill('collector', 'collector.asr.demo', 'Collector@2026!')}
                style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#115e59', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>
                <strong>Diagnostic Centre (staff):</strong> <code>lab.center.paderu.lakshmi</code> / <code>Lab@2026!</code>
              </span>
              <button
                type="button"
                onClick={() => handleQuickFill('diagnostic_center', 'lab.center.paderu.lakshmi', 'Lab@2026!')}
                style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#0d9488', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
              >
                Fill
              </button>
            </div>
          </div>
          <div style={{ marginTop: '6px', fontSize: '0.7rem', color: '#9a3412', fontStyle: 'italic' }}>
            Tip: Accounts created or reset by System Admin prompt personal password setup on first login.
          </div>
        </div>
      )}

      <button className="primary-btn" type="submit" disabled={signingIn} aria-busy={signingIn}>
        {signingIn ? 'Connecting to the staff server…' : 'Log in securely →'}
      </button>
    </form>
  );
}
