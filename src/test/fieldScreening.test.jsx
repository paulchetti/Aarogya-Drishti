import React from 'react';
import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { LanguageProvider } from '../context/LanguageContext';

vi.mock('../components/common/FieldPhotoSection', () => ({
  default: ({offlineOnly, photoConsentGranted, reportedSymptoms, habitsSummary}) =>
    <output>{JSON.stringify({offlineOnly, photoConsentGranted, reportedSymptoms, habitsSummary})}</output>,
}));
vi.mock('../components/common/OfflineGuide', () => ({default: () => <input aria-label="Guide question"/>}));
vi.mock('../components/common/OfflineReady', () => ({default: () => null}));

it('links to a standalone field visit and clears context, consent and local questions between visits', async () => {
  localStorage.setItem('aarogya_language','en');
  const user = userEvent.setup();
  render(<LanguageProvider><App/></LanguageProvider>);
  const entry = screen.getByRole('link',{name:'Offline screening'});
  expect(entry).toHaveAttribute('href','#offline');
  expect(screen.queryByText(/New photo and local guide|Optional MedGemma device setup|Open offline patient summary/)).toBeNull();
  await user.click(entry);
  await screen.findByRole('heading',{name:'Offline oral screening'});
  expect(document.querySelector('output')).toBeNull();
  const consent = () => screen.getByRole('checkbox',{name:/I have consent/});
  await user.click(consent());
  await user.click(screen.getByLabelText('White patch'));
  await user.type(screen.getByLabelText(/Duration and relevant habits/),'2 weeks');
  expect(JSON.parse(document.querySelector('output').textContent)).toEqual({
    offlineOnly:true, photoConsentGranted:true, reportedSymptoms:['white_patch'], habitsSummary:'2 weeks',
  });
  await user.click(consent());
  expect(document.querySelector('output')).toBeNull();
  await user.click(consent());
  expect(screen.getByLabelText('White patch')).not.toBeChecked();
  expect(screen.getByLabelText(/Duration and relevant habits/)).toHaveValue('');
  await user.type(screen.getByLabelText('Guide question'),'Question');
  await user.click(screen.getByRole('button',{name:/Clear and start/}));
  expect(consent()).not.toBeChecked();
  expect(screen.getByLabelText('Guide question')).toHaveValue('');
  expect(document.querySelector('output')).toBeNull();
  await user.click(screen.getByRole('link',{name:/Back to sign-in/}));
  await screen.findByRole('link',{name:'Offline screening'});
});
