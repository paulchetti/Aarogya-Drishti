import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  getAuthToken: vi.fn(() => 'verified-token'),
  setAuthToken: vi.fn(),
  clearAuthToken: vi.fn(),
  setSessionVerificationStatus: vi.fn(),
}));

vi.mock('../services/apiClient.js', () => apiMocks);
vi.mock('../services/employeeAuthService.js', () => ({
  authenticateEmployeeAsync: vi.fn(),
  completeFirstLoginPasswordChangeAsync: vi.fn(),
  requestEmployeePasswordResetOtpAsync: vi.fn(),
  verifyEmployeePasswordResetOtpAsync: vi.fn(),
  getEmployeeById: vi.fn(),
  DEPARTMENT_CONFIGS: {},
}));
vi.mock('../services/citizenAuthService.js', () => ({
  getCitizenById: vi.fn(),
}));

import LoginForm from '../components/LoginForm.jsx';
import { designationToViewMode, saveSession, verifySessionWithServer } from '../services/sessionService.js';
import { authenticateEmployeeAsync } from '../services/employeeAuthService.js';
import { LanguageProvider } from '../context/LanguageContext.jsx';

describe('authentication behavior', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    apiMocks.apiRequest.mockReset();
    apiMocks.apiRequest.mockResolvedValue({
      ok: false,
      status: 0,
      networkOffline: true,
    });
    apiMocks.getAuthToken.mockReturnValue('verified-token');
    authenticateEmployeeAsync.mockReset();
    localStorage.setItem('aarogya_language', 'en');
  });

  it('does not submit the login form when required credentials are empty', async () => {
    const user = userEvent.setup();
    render(
      <LanguageProvider>
        <LoginForm onSubmit={vi.fn()} />
      </LanguageProvider>
    );

    await user.click(screen.getByRole('button', { name: /Log in securely/i }));
    expect(authenticateEmployeeAsync).not.toHaveBeenCalled();
  });

  it('submits the District Collector designation through staff authentication', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    const collector = { designation: 'collector', name: 'Trial Collector' };
    authenticateEmployeeAsync.mockResolvedValueOnce({ success: true, user: collector, token: 'collector-token' });
    render(<LanguageProvider><LoginForm onSubmit={submit} /></LanguageProvider>);
    await user.selectOptions(screen.getByLabelText('Designation'), 'collector');
    await user.type(screen.getByLabelText('Username'), 'collector.asr.trial');
    await user.type(screen.getByLabelText('Password'), 'synthetic-test');
    await user.click(screen.getByRole('button', { name: /Log in securely/i }));
    expect(authenticateEmployeeAsync).toHaveBeenCalledWith('collector', 'collector.asr.trial', 'synthetic-test', expect.any(Boolean));
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ authenticatedEmployee: collector, serverToken: 'collector-token' }));
  });

  it.each([
    ['phc_officer', 'phc_dashboard'],
    ['specialist', 'specialist_dashboard'],
    ['district_admin', 'district_admin_dashboard'],
    ['collector', 'collector_dashboard'],
    ['system_admin', 'system_admin_dashboard'],
    ['anm', 'anm_portal'],
    ['citizen', 'patient'],
  ])('routes %s to %s', (designation, viewMode) => {
    expect(designationToViewMode(designation)).toBe(viewMode);
  });

  it('logs out and clears stored credentials when the server cannot verify the session', async () => {
    saveSession({
      userType: 'employee',
      userId: 'employee-1',
      designation: 'phc_officer',
      serverToken: 'verified-token',
    });
    apiMocks.apiRequest.mockResolvedValueOnce({
      ok: false,
      status: 0,
      networkOffline: true,
    });

    await expect(verifySessionWithServer()).resolves.toEqual({
      valid: false,
      reason: 'server_unreachable',
    });

    expect(apiMocks.clearAuthToken).toHaveBeenCalled();
    expect(sessionStorage.getItem('aarogya_active_session_v2')).toBeNull();
    expect(localStorage.getItem('aarogya_active_session_v2')).toBeNull();
    expect(apiMocks.setSessionVerificationStatus).toHaveBeenLastCalledWith('unverified');
  });

  it.each(['district_admin', 'collector'])('keeps %s out of clinical sync on login and reload', async designation => {
    const user = { id: 'district-test', designation };
    saveSession({ userType: 'employee', userId: user.id, designation, serverToken: 'trial' });
    expect(apiMocks.setSessionVerificationStatus).toHaveBeenLastCalledWith('district', user.id);
    apiMocks.apiRequest.mockResolvedValueOnce({ ok: true, data: { success: true, userType: 'employee', user } });
    await verifySessionWithServer();
    expect(apiMocks.setSessionVerificationStatus).toHaveBeenLastCalledWith('district', user.id);
  });

  it('does not treat an unverified login as an authenticated session', () => {
    saveSession({
      userType: 'employee',
      userId: 'employee-2',
      designation: 'anm',
    });
    expect(apiMocks.setSessionVerificationStatus).toHaveBeenLastCalledWith('unverified', 'employee-2');
  });
});
