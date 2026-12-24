import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('PROD', true);
  vi.stubEnv('DEV', false);
  vi.stubEnv('VITE_SYNTHETIC_TRIAL', '');
  vi.stubEnv('VITE_API_URL', '');
  vi.stubGlobal('fetch', vi.fn());
  localStorage.setItem('aarogya_language', 'en');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function start() {
  const { default: LoginForm } = await import('../components/LoginForm.jsx');
  const { LanguageProvider: Provider } = await import('../context/LanguageContext.jsx');
  const onSubmit = vi.fn();
  render(<Provider><LoginForm onSubmit={onSubmit} /></Provider>);
  fireEvent.change(screen.getByLabelText('Designation'), { target: { value: 'system_admin' } });
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'sysadmin.asr.fixture' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'fictional-password' } });
  return onSubmit;
}

it('uses the staff server and goes to first-login setup without suggesting a blocked account', async () => {
  const submit = await start();
  expect(screen.queryByText(/Demo Credentials Guide|sysadmin\.asr\.root/)).toBeNull();
  expect(screen.getByLabelText('Username').placeholder).not.toContain('sysadmin.asr.root');
  let finish;
  fetch.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const login = screen.getByRole('button', { name: /Log in securely/ });
  fireEvent.click(login);
  fireEvent.click(login);
  expect(login).toBeDisabled();
  finish(Response.json({
    success: true, requirePasswordChange: true,
    user: { id: 'test-id', name: 'Test Staff', username: 'sysadmin.asr.fixture' },
  }));
  expect(await screen.findByLabelText('New Personal Password')).toHaveAttribute('type', 'password');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({method:'POST'}));
  expect(submit).not.toHaveBeenCalled();
});

it.each([
  ['offline', /could not verify your login/],
  [503, /could not verify your login/],
  [429, /temporarily limited/],
  [401, /Incorrect password/],
])('reports %s without falling back to the offline demo directory', async (status, message) => {
  const submit = await start();
  if (status === 'offline') fetch.mockRejectedValueOnce(new TypeError('Offline'));
  else fetch.mockResolvedValueOnce(Response.json({ success:false, message:'Incorrect password.' }, {status}));
  fireEvent.click(screen.getByRole('button', { name: /Log in securely/ }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(message);
  expect(alert).not.toHaveTextContent(/Required prefix/);
  expect(screen.getByRole('link', { name: /latest staff/ })).toHaveAttribute('href', '/latest.html');
  expect(submit).not.toHaveBeenCalled();
});
