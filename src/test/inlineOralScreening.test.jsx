import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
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
import OralScreeningReport from '../components/common/OralScreeningReport.jsx';

const screeningScore = {
  lesionAppearance: { score: 1, rationale: 'A localized visible area is present.' },
  colourAbnormality: { score: 1, rationale: 'A white colour change is visible.' },
  surfaceTexture: { score: 1, rationale: 'Surface detail is partly assessable.' },
  anatomicalLocation: { score: 0, rationale: 'Image site is identified.' },
  ulcerationOrGrowth: { score: 0, rationale: 'No ulceration is visible in the image.' },
  visibleWarningSigns: { score: 0, rationale: 'No visible warning sign is apparent.' },
  totalScore: 3,
  riskClassification: 'MODERATE_VISUAL_CONCERN',
  explanation: 'Illustrative score only; low scores cannot rule out cancer.',
};
const validReport = {
  isOralCavityImage: true,
  imageRejectionReason: 'None',
  classification: 'OPMD_LOW_RISK',
  categoryName: 'White plaque visual appearance',
  clinicalImpression: 'Localized whitish mucosal change on buccal mucosa warranting clinician check.',
  clinicalCaseDescription: 'A faint whitish plaque is visible inside the cheek mucosa.',
  clinicalObservation: 'A faint whitish plaque is visible inside the cheek; symptoms and duration are unavailable from this image.',
  anatomicalSignificance: 'Buccal mucosa is a high-frequency site for tobacco-associated lesions.',
  clinicalSignificance: 'Persistent mucosal abnormalities need clinical examination.',
  imageQuality: 'ADEQUATE',
  urgency: 'MODERATE',
  urgencyLabel: 'Timely clinician follow-up',
  anatomicalSite: 'Buccal Mucosa (Cheek)',
  visualBiomarkers: ['Localized whitish mucosal change'],
  differentialConsiderations: ['Frictional keratosis vs homogeneous leukoplakia (not a diagnosis)'],
  possibleConditions: ['Frictional keratosis or leukoplakia are possibilities only, not diagnoses.'],
  riskFactors: ['Tobacco and areca nut are general risks; this patient history was not reported.'],
  warningSigns: ['Persistence, pain, bleeding, swallowing and neck symptoms require history and examination.'],
  screeningScore,
  scoreExplanation: 'Illustrative only; low scores cannot rule out cancer.',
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

  it('delivers the selected bytes to Gemini and ignores the earlier delayed report', async () => {
    vi.doMock('../../server/db.js', () => ({ db: { prepare: () => ({ all: () => [] }) }, writeAuditEvent: vi.fn() }));
    vi.doMock('../../server/authMiddleware.js', () => ({ requireAuth: vi.fn(), getClientIp: () => '', persistImageIfDataUrl: vi.fn() }));
    const { default: router } = await import('../../server/routes/mediaAndAiRoutes.js');
    const route = router.stack.find(layer => layer.route?.path === '/ai/analyze').route.stack.at(-1).handle;
    const transport = await import('../services/apiClient.js');
    const bridge = vi.spyOn(transport, 'apiRequest').mockImplementation(async (_, {body}) => {
      const res = {statusCode:200, status(code){ this.statusCode = code; return this; }, json(data){return {ok:this.statusCode === 200,status:this.statusCode,data};}};
      return route({ body, auth:{user:{}} }, res);
    });
    const service = await vi.importActual('../services/geminiOralCancerService.js');
    mocks.analyzeOralLesionWithGemini.mockImplementation(service.analyzeOralLesionWithGemini);
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==';
    const webp = 'UklGRj4AAABXRUJQVlA4IDIAAADQAQCdASoDAAIAAUAmJaACdLoB+AADsAD+6SIf+8+fufP3Pn/Rn/+U/fI4/kcf/KBAAA==';
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const requests = [];
    vi.stubEnv('GEMINI_API_KEY', 'synthetic');
    vi.stubEnv('AI_PROVIDER', 'gemini');
    vi.stubGlobal('fetch', vi.fn(async (_, options) => {
      const parts = JSON.parse(options.body).contents[0].parts;
      requests.push(parts);
      const first = parts[1].inlineData.data === png;
      if (first) await pending;
      const report = {...validReport, anatomicalSite:first ? 'Fixture A' : 'Fixture B'};
      return {ok:true,json:async () => ({candidates:[{content:{parts:[{text:JSON.stringify(report)}]}}]})};
    }));
    try {
      await expect(bridge('/ai/analyze', {body:{}})).resolves.toMatchObject({status:400,data:{code:'MISSING_IMAGE'}});
      await expect(bridge('/ai/analyze', {body:{imageBase64:'data:image/jpeg;base64,' + png}})).resolves.toMatchObject({status:400,data:{code:'UNREADABLE_IMAGE'}});
      const user = userEvent.setup();
      renderWithLang(<PatientIntakeView currentUser={{name:'Test'}}/>);
      async function selectAndRun(data, type) {
        const input = document.querySelector('input[type=file][accept*="image/jpeg"]');
        await user.upload(input, new File([Uint8Array.from(atob(data), ch => ch.charCodeAt(0))], 'hidden-dataset-label', {type}));
        await user.click(await screen.findByRole('button',{name:/Run AI Oral Screening/i}));
      }
      await selectAndRun(png,'image/png');
      await waitFor(() => expect(requests).toHaveLength(1));
      await user.click(screen.getByRole('button',{name:/Clear .*Retake Photo/i}));
      await selectAndRun(webp,'image/webp');
      await screen.findByText('Fixture B');
      expect(requests.map(parts => parts[1].inlineData)).toEqual([{mimeType:'image/png',data:png},{mimeType:'image/webp',data:webp}]);
      expect(requests[1][0].text).toContain('"reportedHabits":"Not reported"');
      expect(JSON.stringify(requests[1])).not.toContain('hidden-dataset-label');
      await act(async () => { release(); await mocks.analyzeOralLesionWithGemini.mock.results[0].value; });
      expect(screen.queryByText('Fixture A')).toBeNull();
      expect(screen.getByText('Fixture B')).toBeInTheDocument();
      fetch.mockResolvedValue({ok:false,status:401});
      await user.click(screen.getByRole('button',{name:/Run AI Oral Screening/i}));
      await screen.findByRole('alert');
      expect(screen.queryByText('Fixture B')).toBeNull();
    } finally { release(); bridge.mockRestore(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
  });

  it('runs inline AI screening and saves real uploaded oral photo and AI assessment on registration submit', async () => {
    const user = userEvent.setup();
    renderWithLang(<PatientIntakeView currentUser={{ name: 'Dr. PHC', designation: 'Medical Officer' }} />);

    // Fill required fields using Demo Case loader button
    await user.click(screen.getByRole('button', { name: /Load 46yo Demo Case/i }));

    // Upload a real oral photo via hidden file input
    const fileInput = document.querySelector('input[type="file"][accept*="image/jpeg"]');
    expect(fileInput).toBeTruthy();
    const fakePhoto = new File(['photo-bytes'], 'oral.jpg', { type: 'image/jpeg' });
    await user.upload(fileInput, fakePhoto);

    expect(screen.queryByLabelText(/I confirm this is a close-up image/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Select Oral Cavity Anatomical Site/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Run AI Oral Screening/i }));

    expect(mocks.analyzeOralLesionWithGemini).toHaveBeenCalledTimes(1);
    expect(mocks.analyzeOralLesionWithGemini.mock.calls[0][1]).toEqual({ habits: expect.any(String) });
    expect(mocks.analyzeOralLesionWithGemini.mock.calls[0][1]).not.toHaveProperty('site');
    expect(await screen.findByRole('heading', { name: 'Synoptic lesion summary' })).toBeInTheDocument();
    expect(screen.getByText(/Moderate concern — priority clinician review/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Auditable 6-point visual rubric' })).toBeInTheDocument();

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

  it('shows the photo retry message only when analysis rejects the image, not on temporary service errors', async () => {
    const user = userEvent.setup();
    const unsuitableError = new Error('No clear oral-cavity image was detected.');
    unsuitableError.code = 'UNSUITABLE_ORAL_IMAGE';
    unsuitableError.status = 422;
    mocks.analyzeOralLesionWithGemini.mockRejectedValueOnce(unsuitableError);
    renderWithLang(<PatientIntakeView currentUser={{ name: 'Dr. PHC', designation: 'Medical Officer' }} />);

    const fileInput = document.querySelector('input[type="file"][accept*="image/jpeg"]');
    await user.upload(fileInput, new File(['photo-bytes'], 'oral.jpg', { type: 'image/jpeg' }));
    await user.click(screen.getByRole('button', { name: /Run AI Oral Screening/i }));

    const photoAlert = await screen.findByRole('alert');
    expect(photoAlert).toHaveTextContent("We couldn't generate a report for this image.");
    expect(photoAlert).toHaveTextContent('Please try again with a clear, well-lit photo of the inside of the mouth.');

    mocks.analyzeOralLesionWithGemini.mockRejectedValueOnce(new Error('No Gemini API key configured on server.'));
    await user.click(screen.getByRole('button', { name: /Run AI Oral Screening/i }));

    const serviceAlert = await screen.findByRole('alert');
    expect(serviceAlert).toHaveTextContent(/temporarily unavailable/i);
    expect(serviceAlert).not.toHaveTextContent('Please try again with a clear, well-lit photo of the inside of the mouth.');
    expect(serviceAlert).not.toHaveTextContent('Gemini API key');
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

  it('shows all report sections and clearly identifies inadequate image quality', () => {
    render(
      <OralScreeningReport
        report={{
          ...validReport,
          classification: 'INDETERMINATE',
          imageQuality: 'INADEQUATE',
          imageRejectionReason: 'The image is out of focus; retake a well-lit close-up.',
          screeningScore: {
            ...screeningScore,
            lesionAppearance: { score: null, rationale: 'Unavailable from this image.' },
            colourAbnormality: { score: null, rationale: 'Unavailable from this image.' },
            surfaceTexture: { score: null, rationale: 'Unavailable from this image.' },
            anatomicalLocation: { score: null, rationale: 'Unavailable from this image.' },
            ulcerationOrGrowth: { score: null, rationale: 'Unavailable from this image.' },
            visibleWarningSigns: { score: null, rationale: 'Unavailable from this image.' },
            totalScore: null,
            riskClassification: 'UNAVAILABLE',
          },
        }}
      />
    );
    expect(screen.getByRole('heading', { name: /1\. Clinical observation/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /8\. Final clinical summary/i })).toBeInTheDocument();
    expect(screen.getByText(/retake a well-lit close-up/i)).toBeInTheDocument();
    expect(screen.getByText(/Total: Unavailable — Unavailable/i)).toBeInTheDocument();
  });

  it('marks reports produced from sample images as demo-only', () => {
    render(<OralScreeningReport report={validReport} isDemo />);
    expect(screen.getByText(/Demo image — not a patient analysis/i)).toBeInTheDocument();
  });
});
