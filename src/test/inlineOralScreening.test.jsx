import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  registerPatient: vi.fn((form) => ({
    id: 'ADP-2026-TEST1',
    name: form.name,
    ageSex: `${form.age} / M`,
    village: form.village,
    mandal: form.mandal,
    contact: form.contact,
    abhaId: form.abhaId,
    oralPhotos: form.oralPhotos || [],
    aiAssessment: form.aiAssessment || null,
    assignedPhc: { name: 'G. Madugula PHC' },
    assignedAnm: { name: 'Lakshmi Devi, ANM', contact: '+91 90000 11111' },
  })),
  syncPatientsFromServer: vi.fn().mockResolvedValue([]),
  getAllPatients: vi.fn(() => []),
  analyzeOralLesionWithGemini: vi.fn(),
}));

vi.mock('../services/referralRoutingService.js', async () => {
  const actual = await vi.importActual('../services/referralRoutingService.js');
  return {
    ...actual,
    registerPatient: mocks.registerPatient,
    syncPatientsFromServer: mocks.syncPatientsFromServer,
    getAllPatients: mocks.getAllPatients,
  };
});

vi.mock('../services/geminiOralCancerService.js', () => ({
  analyzeOralLesionWithGemini: mocks.analyzeOralLesionWithGemini,
}));

import { LanguageProvider } from '../context/LanguageContext.jsx';
import PatientIntakeView from '../components/clinical/PatientIntakeView.jsx';
import ANMPatientEnrollmentView from '../components/anm/ANMPatientEnrollmentView.jsx';
import PatientModal from '../components/Dashboard/PatientModal.jsx';
import RightSidebar from '../components/Dashboard/RightSidebar.jsx';
import Sidebar from '../components/Dashboard/Sidebar.jsx';
import { buildInlinePatientScreeningFields } from '../components/common/InlineOralScreeningSection.jsx';

const validReport = {
  isOralCavityImage: true,
  imageRejectionReason: 'None',
  classification: 'OPMD_LOW_RISK',
  categoryName: 'White plaque visual appearance',
  clinicalImpression: 'Localized whitish mucosal change on buccal mucosa warranting clinician check.',
  clinicalCaseDescription: 'A faint whitish plaque is visible inside the cheek mucosa.',
  anatomicalSignificance: 'Buccal mucosa is a high-frequency site for tobacco-associated lesions.',
  imageQuality: 'ADEQUATE',
  urgency: 'MODERATE',
  urgencyLabel: 'Timely clinician follow-up',
  anatomicalSite: 'Buccal Mucosa (Cheek)',
  visualBiomarkers: ['Localized whitish mucosal change'],
  differentialConsiderations: ['Frictional keratosis vs homogeneous leukoplakia (not a diagnosis)'],
  riskFactorCorrelation: 'Reported tobacco exposure elevates mucosal vigilance.',
  clinicalActionPlan: [
    'Perform in-person intraoral visual examination and palpation.',
    'Review cessation counseling and clinician-determined follow-up.',
  ],
  summaryNarrative: 'Image-based screening only; clinician assessment required.',
};

function renderWithLang(ui) {
  localStorage.setItem('aarogya_language', 'en');
  return render(<LanguageProvider>{ui}</LanguageProvider>);
}

describe('Inline AI Oral Screening inside registration forms', () => {
  beforeEach(() => {
    mocks.registerPatient.mockReset();
    mocks.registerPatient.mockImplementation((form) => ({
      id: 'ADP-2026-TEST1',
      name: form.name,
      ageSex: `${form.age} / M`,
      village: form.village,
      mandal: form.mandal,
      contact: form.contact,
      abhaId: form.abhaId,
      oralPhotos: form.oralPhotos || [],
      aiAssessment: form.aiAssessment || null,
      assignedPhc: { name: 'G. Madugula PHC' },
      assignedAnm: { name: 'Lakshmi Devi, ANM', contact: '+91 90000 11111' },
    }));
    mocks.syncPatientsFromServer.mockReset();
    mocks.syncPatientsFromServer.mockResolvedValue([]);
    mocks.getAllPatients.mockReset();
    mocks.getAllPatients.mockReturnValue([]);
    mocks.analyzeOralLesionWithGemini.mockReset();
    mocks.analyzeOralLesionWithGemini.mockResolvedValue({
      ...validReport,
      modelUsed: 'gemini-3.5-flash',
      timestamp: '2026-11-11T10:00:00.000Z',
    });
  });

  it('removes separate AI Oral Screening buttons from PHC RightSidebar and Sidebar menu', () => {
    const { unmount } = renderWithLang(<RightSidebar onActionClick={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Oral Checkup & AI Scan/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Register New Patient/i })).toBeInTheDocument();
    unmount();

    renderWithLang(<Sidebar activeNav="Dashboard" isMenuOpen={true} onNavSelect={vi.fn()} onToggleMenu={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Oral Checkup & AI Scan/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Register New Patient/i })).toBeInTheDocument();
  });

  it('renders inline AI oral screening directly inside PatientIntakeView, ANMPatientEnrollmentView, and PatientModal', () => {
    const u1 = renderWithLang(<PatientIntakeView currentUser={{ name: 'Dr. Test', designation: 'Medical Officer' }} />);
    expect(screen.getByText(/4\. AI Oral Cavity Screening/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open Camera to Capture/i })).toBeInTheDocument();
    u1.unmount();

    const u2 = renderWithLang(<ANMPatientEnrollmentView currentUser={{ name: 'ANM Test', designation: 'ANM' }} />);
    expect(screen.getByText(/Step 3: AI Oral Cavity Screening/i)).toBeInTheDocument();
    u2.unmount();

    renderWithLang(<PatientModal isOpen={true} onClose={vi.fn()} onSave={vi.fn()} currentUser={{ name: 'Dr. PHC', designation: 'Medical Officer' }} />);
    expect(screen.getByText(/4\. AI Oral Cavity Screening/i)).toBeInTheDocument();
  });

  it('runs inline AI screening and saves real uploaded oral photo and AI assessment on registration submit', async () => {
    const user = userEvent.setup();
    renderWithLang(<PatientIntakeView currentUser={{ name: 'Dr. PHC', designation: 'Medical Officer' }} />);

    // Fill required fields using Demo Case loader button
    await user.click(screen.getByRole('button', { name: /Load 46yo Demo Case/i }));

    // Select anatomical site inside inline AI Oral Screening section
    await user.click(screen.getByRole('button', { name: 'Buccal Mucosa (Cheek)' }));

    // Upload a real oral photo via hidden file input
    const fileInput = document.querySelector('input[type="file"][accept*="image/jpeg"]');
    expect(fileInput).toBeTruthy();
    const fakePhoto = new File(['photo-bytes'], 'oral.jpg', { type: 'image/jpeg' });
    await user.upload(fileInput, fakePhoto);

    // Confirm close-up oral image and run AI screening
    const confirmBox = await screen.findByLabelText(/I confirm this is a close-up image of the inside of the mouth/i);
    await user.click(confirmBox);
    await user.click(screen.getByRole('button', { name: /Run AI Oral Screening/i }));

    expect(mocks.analyzeOralLesionWithGemini).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Localized whitish mucosal change on buccal mucosa/i)).toBeInTheDocument();

    // Submit the registration form
    await user.click(screen.getByRole('button', { name: /Register & Auto-Route to PHC/i }));

    expect(mocks.registerPatient).toHaveBeenCalledTimes(1);
    const payload = mocks.registerPatient.mock.calls[0][0];
    expect(payload.oralPhotos).toHaveLength(1);
    expect(payload.oralPhotos[0].site).toBe('Buccal Mucosa (Cheek)');
    expect(payload.aiAssessment).toMatchObject({
      classification: 'OPMD_LOW_RISK',
      finding: 'suspicious_finding',
    });
  });

  it('never attaches sample demo images to patient registration records', () => {
    const sampleFields = buildInlinePatientScreeningFields({
      site: 'Buccal Mucosa (Cheek)',
      image: '/samples/sample_buccal.jpg',
      isSampleImage: true,
      aiResult: validReport,
      currentUser: { name: 'Dr. PHC', designation: 'Medical Officer' },
    });
    expect(sampleFields).toEqual({ oralPhotos: [], aiAssessment: null });
  });
});
