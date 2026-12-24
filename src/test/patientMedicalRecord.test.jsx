import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  followups: [],
  bookConsultationSlot: vi.fn(),
  createLabOrder: vi.fn(),
  savePatientClinicalNote: vi.fn(),
  requestPatientUpdate: vi.fn(),
  fetchEhrDocuments: vi.fn(),
  fetchPrescriptions: vi.fn(),
  fetchLabOrders: vi.fn(),
  cachePatientRecordFromServer: vi.fn(),
  logNavigationContact: vi.fn(),
  initiateSpecialistReferral: vi.fn(),
  resolveMediaUrl: vi.fn((url) => url),
}));

vi.mock('../services/workflowService.js', () => ({
  bookConsultationSlot: mocks.bookConsultationSlot,
  createLabOrder: mocks.createLabOrder,
  savePatientClinicalNote: mocks.savePatientClinicalNote,
  requestPatientUpdate: mocks.requestPatientUpdate,
  fetchEhrDocuments: mocks.fetchEhrDocuments,
  fetchPrescriptions: mocks.fetchPrescriptions,
  fetchLabOrders: mocks.fetchLabOrders,
  uploadEhrDocument: vi.fn(),
  downloadEhrDocument: vi.fn(),
}));

vi.mock('../services/referralRoutingService.js', () => ({
  cachePatientRecordFromServer: mocks.cachePatientRecordFromServer,
  logNavigationContact: mocks.logNavigationContact,
  initiateSpecialistReferral: mocks.initiateSpecialistReferral,
}));

vi.mock('../services/apiClient.js', () => ({
  apiRequest: async () => ({ok:true,data:{success:true,canRecord:false,visits:[],pending:[],followups:mocks.followups}}),
  resolveMediaUrl: mocks.resolveMediaUrl,
}));

vi.mock('../services/clinicalMedia.js', () => ({
  isClinicalMedia: src => src.startsWith('/api/media/'),
  loadClinicalMedia: async src => 'blob:' + src.split('/').at(-1),
}));

import { LanguageProvider } from '../context/LanguageContext.jsx';
import PatientProfileView from '../components/clinical/PatientProfileView.jsx';

const patient = {
  id: 'PAT-001',
  name: 'Ravi Kumar',
  age: 46,
  gender: 'Male',
  village: 'G. Madugula',
  mandal: 'Paderu',
  contact: '9000012345',
  oralPhotos: [{ site: 'Left buccal mucosa', url: '/uploads/oral-photo.jpg' }],
  aiAssessment: {
    classification: 'OPMD_LOW_RISK',
    clinicalImpression: 'Localized whitish mucosal change needs clinician review.',
    summaryNarrative: 'Image-based screening only; clinical examination is required.',
    clinicalObservation: 'A whitish area is visible on the left buccal mucosa; persistence is unavailable from the photograph.',
    clinicalSignificance: 'A persistent abnormality requires clinical examination.',
    possibleConditions: ['Frictional keratosis or leukoplakia are possibilities, not diagnoses.'],
    riskFactors: ['Tobacco exposure history was not reported.'],
    warningSigns: ['Pain and duration require patient history.'],
    clinicalActionPlan: ['Arrange professional oral examination and palpation.'],
    scoreExplanation: 'Illustrative score only; low score cannot rule out cancer.',
    screeningScore: {
      lesionAppearance: { score: 1, rationale: 'Localized visible colour change.' },
      colourAbnormality: { score: 1, rationale: 'Whitish appearance is visible.' },
      surfaceTexture: { score: null, rationale: 'Unavailable from this image.' },
      anatomicalLocation: { score: 0, rationale: 'Image site identified.' },
      ulcerationOrGrowth: { score: 0, rationale: 'No ulceration is visible in the image.' },
      visibleWarningSigns: { score: null, rationale: 'Symptoms are unavailable from this image.' },
      totalScore: 2,
      riskClassification: 'UNAVAILABLE',
      explanation: 'Illustrative only; low score does not rule out cancer.',
    },
  },
};

function renderRecord(record = patient) {
  localStorage.setItem('aarogya_language', 'en');
  return render(
    <LanguageProvider>
      <PatientProfileView
        patient={record}
        currentUser={{ id: 'clinician-1', name: 'Dr. Rao', role: 'phc_officer', facility: 'Paderu PHC' }}
      />
    </LanguageProvider>
  );
}

describe('patient medical record workflows', () => {
  beforeEach(() => {
    mocks.followups = [];
    vi.clearAllMocks();
    mocks.fetchEhrDocuments.mockResolvedValue([]);
    mocks.fetchPrescriptions.mockResolvedValue([]);
    mocks.fetchLabOrders.mockResolvedValue([]);
  });

  it('shows the original patient-uploaded oral photo on the record overview', () => {
    renderRecord();

    expect(screen.getByRole('img', { name: /Patient-uploaded oral photograph: Left buccal mucosa/i }))
      .toHaveAttribute('src', '/uploads/oral-photo.jpg');
    expect(screen.getByText('Patient oral photograph')).toBeInTheDocument();
  });

  it('shows patient-submitted oral photos and screening analysis in Documents', async () => {
    const user = userEvent.setup();
    renderRecord();

    await user.click(screen.getByRole('button', { name: 'Documents' }));

    expect(await screen.findByRole('button', { name: /Print screening report/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Refer to specialist/i }).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: /Oral screening analysis history \(1\)/i })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: /Visual findings for referral/i }).length).toBeGreaterThan(0);
    expect(await screen.findByRole('img', { name: /Patient-submitted oral photograph: Left buccal mucosa/i })).toHaveAttribute(
      'src',
      '/uploads/oral-photo.jpg'
    );
    expect(screen.getByText('OPMD_LOW_RISK')).toBeInTheDocument();
    expect(screen.getByText('Localized whitish mucosal change needs clinician review.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Original oral photo for screening 1: Left buccal mucosa/i }))
      .toHaveAttribute('src', '/uploads/oral-photo.jpg');
  });

  it('keeps every completed oral screening and its original photo in Documents', async () => {
    const user = userEvent.setup();
    const earlierReport = { ...patient.aiAssessment, classification: 'NORMAL' };
    renderRecord({
      ...patient,
      oralPhotos: [
        { site: 'Left buccal mucosa', url: '/api/media/latest-photo' },
        { site: 'Lateral tongue', url: '/api/media/earlier-photo' },
      ],
      screeningHistory: [
        { id: 'SCR-2', createdAt: '2026-11-25T09:00:00.000Z', report: patient.aiAssessment, photo: { site: 'Left buccal mucosa', url: '/api/media/latest-photo' } },
        { id: 'SCR-1', createdAt: '2026-10-25T09:00:00.000Z', report: earlierReport, photo: { site: 'Lateral tongue', url: '/api/media/earlier-photo' } },
      ],
    });

    await user.click(screen.getByRole('button', { name: 'Documents' }));

    expect(screen.getByRole('heading', { name: /Oral screening analysis history \(2\)/i })).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: /Original oral photo for screening 2: Left buccal mucosa/i })).toHaveAttribute('src', 'blob:latest-photo');
    fireEvent.error(screen.getByRole('img', { name: /Original oral photo for screening 2/i }));
    await user.click(screen.getByRole('button', { name: 'Retry photo' }));
    expect(await screen.findByRole('img', { name: /Original oral photo for screening 2/i })).toHaveAttribute('src', 'blob:latest-photo');
    await user.click(screen.getByText(/Screening 1 · NORMAL/i));
    expect(screen.getByRole('img', { name: /Original oral photo for screening 1: Lateral tongue/i })).toHaveAttribute('src', 'blob:earlier-photo');
    const earlier = screen.getByRole('img', {name:/Original oral photo for screening 1/i}).closest('details');
    const printEarlier = within(earlier).getByText('Print / Save as PDF');
    const printLatest = screen.getByRole('button', {name:/Print screening report/i});
    for (const [button, filename] of [[printEarlier, 'earlier-photo'], [printLatest, 'latest-photo']]) {
      fireEvent.click(button);
      const frame = document.querySelector('iframe[title="Screening print preview"]');
      try {
        const body = frame.contentDocument.body;
        expect(body.textContent).toContain(patient.name);
        expect(body.textContent).toContain(patient.contact);
        await waitFor(() => expect(body.querySelector('.print-patient img').getAttribute('src')).toBe('blob:' + filename));
      } finally { frame.remove(); }
    }
  });

  it('lets a clinician order a test and tracks the order on the patient record', async () => {
    const user = userEvent.setup();
    const labOrder = {
      id: 'LAB-001',
      patientId: patient.id,
      patientName: patient.name,
      testType: 'Complete blood count',
      specimen: 'Blood',
      destinationLab: 'Aarogya Diagnostic Centre, Paderu',
      urgency: 'Routine',
      status: 'Ordered',
      createdAt: '2026-11-11T08:00:00.000Z',
    };
    mocks.createLabOrder.mockResolvedValue({
      success: true,
      labOrder,
      patient: { ...patient, investigations: [{ id: labOrder.id, type: labOrder.testType }] },
    });
    renderRecord();

    await user.type(screen.getByLabelText('Test required'), labOrder.testType);
    await user.type(screen.getByLabelText('Specimen / sample'), labOrder.specimen);
    await user.click(screen.getByRole('button', { name: 'Send to diagnostic centre' }));

    await waitFor(() => expect(mocks.createLabOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: patient.id,
        testType: labOrder.testType,
        specimen: labOrder.specimen,
        destinationLab: labOrder.destinationLab,
      })
    ));
    expect(await screen.findByText('Complete blood count')).toBeInTheDocument();
    expect(screen.getByText('Complete blood count').parentElement).toHaveTextContent('Ordered');
  });

  it('shows the test name, report date, and findings for an uploaded laboratory report', async () => {
    const user = userEvent.setup();
    mocks.fetchLabOrders.mockResolvedValue([{
      id: 'LAB-002',
      patientId: patient.id,
      testType: 'Histopathology',
      destinationLab: 'Aarogya Diagnostic Centre, Paderu',
      status: 'Report Ready',
      createdAt: '2026-11-11T08:00:00.000Z',
      resultSummary: 'No malignancy identified.',
    }]);
    mocks.fetchEhrDocuments.mockResolvedValue([{
      id: 'DOC-001',
      title: 'Histopathology Report',
      docType: 'Laboratory Test Report',
      createdAt: '2026-11-11T08:00:00.000Z',
      notes: 'Test: Histopathology\nReport date: 2026-11-10\nDiagnostic findings: No malignancy identified.',
    }]);
    renderRecord();

    await user.click(screen.getByRole('button', { name: 'Documents' }));

    expect(await screen.findByText('Histopathology Report')).toBeInTheDocument();
    expect(screen.getByText(/Report date: 2026-11-10/)).toBeInTheDocument();
    expect(screen.getAllByText(/No malignancy identified\./).length).toBeGreaterThan(0);
  });

  it('offers only this patient’s unbooked pending tasks when scheduling', async () => {
    const user = userEvent.setup();
    const pending = { id: 'task', patientId: patient.id, category: 'Home visit', status: 'pending' };
    mocks.followups = [pending, { ...pending, id: 'other', patientId: 'other' },
      { ...pending, id: 'linked', slotId: 'slot' }, { ...pending, id: 'done', status: 'completed' }];
    mocks.bookConsultationSlot.mockResolvedValueOnce({ success: true });
    renderRecord();
    await user.click(screen.getByRole('button', { name: /Schedule a visit/i }));
    const select = await screen.findByLabelText(/Link pending follow-up/);
    expect(select.options).toHaveLength(2);
    await user.selectOptions(select, 'task');
    await user.type(screen.getByLabelText('Appointment time'), '14:30');
    await user.click(screen.getByRole('button', { name: 'Confirm visit' }));
    expect(mocks.bookConsultationSlot).toHaveBeenCalledWith(expect.objectContaining({ patientId: patient.id, followupId: 'task' }));
  });

  it('schedules a manually entered visit and caches the updated record', async () => {
    const user = userEvent.setup();
    renderRecord();
    await user.click(screen.getByRole('button', { name: /Schedule a visit/i }));
    const appointmentDate = screen.getByLabelText('Visit date').value;
    const appointment = {
      id: 'APPT-001',
      slotDate: appointmentDate,
      slotTime: '14:30',
      consultType: 'in_clinic',
      doctor: 'Dr. Rao',
      status: 'Confirmed & Scheduled',
    };
    mocks.bookConsultationSlot.mockResolvedValue({
      success: true,
      appointment,
      patient: { ...patient, appointments: [appointment] },
    });

    await user.type(screen.getByLabelText('Appointment time'), '14:30');
    await user.click(screen.getByRole('button', { name: 'Confirm visit' }));

    await waitFor(() => expect(mocks.bookConsultationSlot).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: 'PAT-001',
        slotDate: appointmentDate,
        slotTime: '14:30',
      })
    ));
    await waitFor(() => expect(mocks.cachePatientRecordFromServer).toHaveBeenCalledWith(
      expect.objectContaining({ appointments: [appointment] })
    ));
    expect(await screen.findByText(/Visit scheduled for/)).toBeInTheDocument();
  });

  it('renders persisted appointments in the Visits history', async () => {
    const user = userEvent.setup();
    renderRecord({
      ...patient,
      appointments: [{
        id: 'APPT-002',
        slotDate: '2026-10-12',
        slotTime: '14:30',
        consultType: 'in_clinic',
        status: 'Confirmed & Scheduled',
      }],
    });

    await user.click(screen.getByRole('button', { name: 'Visits' }));
    expect(await screen.findByText(/2026-10-12 at 14:30/)).toBeInTheDocument();
    expect(await screen.findByText(/No structured reviews yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:/Record visit/})).not.toBeInTheDocument();
    expect(screen.getByText(/Confirmed & Scheduled/)).toBeInTheDocument();
  });

  it('shows booking conflicts without reporting a successful appointment', async () => {
    const user = userEvent.setup();
    mocks.bookConsultationSlot.mockResolvedValue({
      success: false,
      message: 'This clinician already has an appointment at that date and time.',
    });
    renderRecord();

    await user.click(screen.getByRole('button', { name: /Schedule a visit/i }));
    await user.type(screen.getByLabelText('Appointment time'), '14:30');
    await user.click(screen.getByRole('button', { name: 'Confirm visit' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This clinician already has an appointment at that date and time.'
    );
    expect(screen.queryByText('Visit scheduled')).not.toBeInTheDocument();
  });

  it('saves clinician observations and patient information requests', async () => {
    const user = userEvent.setup();
    mocks.savePatientClinicalNote.mockResolvedValue({
      success: true,
      patient: { ...patient, clinicalNotes: [{ id: 'NOTE-1', text: 'Exam completed.' }] },
    });
    mocks.requestPatientUpdate.mockResolvedValue({
      success: true,
      request: { id: 'UPDATE-1', request: 'Please upload your medication list.', status: 'awaiting_patient' },
      patient: { ...patient, updateRequests: [] },
      message: 'The request was saved and sent to the linked patient portal.',
    });
    renderRecord();

    await user.type(screen.getByLabelText('Record your clinical observation'), 'Exam completed.');
    await user.click(screen.getByRole('button', { name: 'Save observation' }));
    await waitFor(() => expect(mocks.savePatientClinicalNote).toHaveBeenCalledWith(
      'PAT-001',
      expect.objectContaining({ note: 'Exam completed.' })
    ));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save observation' })).toBeEnabled());

    await user.type(screen.getByLabelText('Ask the patient for more information'), 'Please upload your medication list.');
    await user.click(screen.getByRole('button', { name: /patient update request/i }));
    await waitFor(() => expect(mocks.requestPatientUpdate).toHaveBeenCalledWith(
      'PAT-001',
      { request: 'Please upload your medication list.' }
    ));
    expect(await screen.findByText(/Awaiting patient:/)).toBeInTheDocument();
  });
});
