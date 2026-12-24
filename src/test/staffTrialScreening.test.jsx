import React from 'react';
import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LanguageProvider } from '../context/LanguageContext';
import PatientModal from '../components/Dashboard/PatientModal';
import InlineOralScreeningSection, { buildInlinePatientScreeningFields } from '../components/common/InlineOralScreeningSection';
import { analyzeOralLesionWithGemini } from '../services/geminiOralCancerService';
import { screenOnDevice } from '../services/offlineOral';
import { analyzeSample } from '../services/sampleAi';

vi.mock('../services/sampleAi', () => ({ analyzeSample: vi.fn() }));
vi.mock('../services/clinicalAiPolicy', () => ({ onlineClinicalAi: false, researchTools: false }));
vi.mock('../services/geminiOralCancerService', () => ({ analyzeOralLesionWithGemini: vi.fn() }));
vi.mock('../services/offlineOral', () => ({
  hasOfflineModel: false, prepareOfflineModel: vi.fn(), screenOnDevice: vi.fn(),
}));
vi.mock('../services/serverWake', () => ({ watchServerWake: vi.fn() }));
vi.mock('../services/referralRoutingService', () => ({
  staffCatchment: () => ({ mandal: 'Chintapalle', phcId: 'PHC-TAJANGI', name: 'Tajangi PHC' }),
  ITDA_PADERU_MANDALS: [{ mandal: 'Chintapalle' }], checkDuplicatePatient: vi.fn(), registerPatient: vi.fn(),
}));

it('explains unavailable AI in PHC walk-in registration independently of photo consent', async () => {
  const user = userEvent.setup();
  localStorage.setItem('aarogya_language', 'en');
  const close = vi.fn();
  const save = vi.fn();
  const { container } = render(
    <LanguageProvider>
      <PatientModal isOpen currentUser={{ name: 'QA Officer', designation: 'phc_officer' }}
        onClose={close} onSave={save} />
    </LanguageProvider>
  );
  const sampleTest = () => screen.getByRole('button', { name: 'Test AI on samples' });
  expect(sampleTest()).toBeEnabled();
  const photo = new File(['synthetic-test-image'], 'fixture.jpg', { type: 'image/jpeg' });
  await user.upload(container.querySelector('input[type="file"][accept*="image/jpeg"]'), photo);
  const analysis = { name: /Run AI Oral Screening/i };
  const warning = /This photo won[’']t be saved/i;
  const checkDisabled = async () => {
    const button = await screen.findByRole('button', analysis);
    expect(button).toBeVisible();
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(/AI analysis is off/i);
    expect(screen.queryByText(/AI will identify|Online analysis shares the photo/i)).toBeNull();
    await user.click(button);
  };

  await checkDisabled();
  expect(screen.getByText(warning)).toBeVisible();
  const original = screen.getByAltText('Captured oral examination').src;
  analyzeSample.mockResolvedValueOnce({ prediction: 'original', width: 800, height: 600 });
  await user.click(sampleTest());
  await user.click(screen.getByRole('button', { name: 'Run sample analysis' }));
  expect(await screen.findByText('Closest to the original')).toBeVisible();
  expect(analyzeSample.mock.calls).toEqual([['buccal', 'original']]);
  expect(screen.getByText('Recorded oral research model output')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close sample test' }));
  expect(close).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByAltText('Captured oral examination').src).toBe(original);
  expect(screen.getByText(warning)).toBeVisible();
  expect(screen.getByRole('checkbox', { name: /Intraoral Photography Consent/i })).not.toBeChecked();
  await user.click(screen.getByRole('checkbox', { name: /Intraoral Photography Consent/i }));
  expect(screen.queryByText(warning)).toBeNull();
  await checkDisabled();
  await user.click(screen.getByRole('button', { name: /Clear \/ Retake Photo/i }));
  expect(screen.queryByRole('button', analysis)).toBeNull();
  expect(screen.queryByAltText('Captured oral examination')).toBeNull();
  expect(analyzeOralLesionWithGemini).not.toHaveBeenCalled();
  expect(screenOnDevice).not.toHaveBeenCalled();
});

it('shows the trial limits in Telugu and only includes a consented photo for review', async () => {
  localStorage.setItem('aarogya_language', 'te');
  const user = userEvent.setup();
  const onChange = vi.fn();
  const fields = () => buildInlinePatientScreeningFields(onChange.mock.lastCall[0]);
  const section = consent => (
    <LanguageProvider>
      <InlineOralScreeningSection compact photoConsentGranted={consent} onScreeningChange={onChange} />
    </LanguageProvider>
  );
  const { container, rerender } = render(section(false));
  const image = new File(['synthetic-test-image'], 'fixture.jpg', { type: 'image/jpeg' });
  await user.upload(container.querySelector('input[type="file"]'), image);
  const button = await screen.findByRole('button', { name: /ఏఐతో నోటి స్క్రీనింగ్/ });
  expect(button).toHaveAccessibleDescription(/ఏఐ విశ్లేషణ నిలిపివేయబడింది.*ఈ ఫోటో సేవ్ కాదు/);
  expect(fields()).toEqual({ oralPhotos: [], aiAssessment: null });
  rerender(section(true));
  expect(button).toBeDisabled();
  expect(screen.getByText(/ఈ ఫోటో కూడా సేవ్ అవుతుంది/)).toBeVisible();
  expect(fields()).toMatchObject({ oralPhotos: [{ url: expect.stringMatching(/^data:image\/jpeg;base64,/) }], aiAssessment: null });
  rerender(section(false));
  expect(fields()).toEqual({ oralPhotos: [], aiAssessment: null });
  expect(button).toBeDisabled();
  localStorage.removeItem('aarogya_language');
});
