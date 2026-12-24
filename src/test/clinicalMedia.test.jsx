import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ScreeningPhoto from '../components/common/ScreeningPhoto';
import { loadClinicalMedia } from '../services/clinicalMedia';
import { clearAuthToken, setAuthToken } from '../services/apiClient';

afterEach(() => {
  clearAuthToken();
  vi.unstubAllGlobals();
});

it('never sends the bearer token to another origin or a non-media resource', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  setAuthToken('test');
  for (const src of ['https://example.invalid/api/media/1', '//example.invalid/api/media/1', '/api/patients', '/api/media/1?redirect=1']) {
    await expect(loadClinicalMedia(src)).rejects.toThrow();
  }
  clearAuthToken();
  await expect(loadClinicalMedia('/api/media/1')).rejects.toThrow();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('displays an authorized photo through a temporary link and releases it on unmount', async () => {
  setAuthToken('test');
  const fetchMock = vi.fn(async () => new Response('photo', {headers:{'Content-Type':'image/png'}}));
  vi.stubGlobal('fetch',fetchMock);
  class TempURL extends URL {
    static createObjectURL = vi.fn(() => 'blob:temporary');
    static revokeObjectURL = vi.fn();
  }
  vi.stubGlobal('URL', TempURL);
  const view = render(<ScreeningPhoto src="/api/media/1" linkLabel="Open" alt="Original" />);
  const link = await screen.findByRole('link', {name:'Open'});
  expect(link).toHaveAttribute('href', 'blob:temporary');
  expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:temporary');
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/media\/1$/), expect.objectContaining({
    headers:{Authorization:'Bearer test'}, redirect:'error', cache:'no-store',
  }));
  view.unmount();
  expect(TempURL.revokeObjectURL).toHaveBeenCalledWith('blob:temporary');
});
