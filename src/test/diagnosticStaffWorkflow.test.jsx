import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createLabOrder: vi.fn(),
  fetchDiagnosticLabOrders: vi.fn(),
  updateLabOrderStatus: vi.fn(),
  uploadDiagnosticLabReport: vi.fn(),
  fetchLabOrders: vi.fn(),
  fetchEhrDocuments: vi.fn(),
  downloadEhrDocument: vi.fn(),
  fetchPrescriptions: vi.fn(),
  fetchFollowups: vi.fn(),
  fetchSchedules: vi.fn(),
  updateSpecialistOnCall: vi.fn(),
  fetchNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
  respondToPatientUpdate: vi.fn(),
  fetchClinicalChat: vi.fn(),
  sendClinicalChatMessage: vi.fn(),
  bookConsultationSlot: vi.fn(),
  savePatientClinicalNote: vi.fn(),
  requestPatientUpdate: vi.fn(),
  syncPatientsFromServer: vi.fn(),
  getAllPatients: vi.fn(),
  getSpecialistReferrals: vi.fn(),
  updateSpecialistReview: vi.fn(),
  cachePatientRecordFromServer: vi.fn(),
  logNavigationContact: vi.fn(),
  findMatchingPatientRecords: vi.fn(),
  fetchIncomingCallInvites: vi.fn(),
  respondToCallInvite: vi.fn(),
  fetchCallDirectory: vi.fn(),
}));

vi.mock('../services/workflowService.js', () => ({
  createLabOrder: mocks.createLabOrder,
  fetchDiagnosticLabOrders: mocks.fetchDiagnosticLabOrders,
  updateLabOrderStatus: mocks.updateLabOrderStatus,
  uploadDiagnosticLabReport: mocks.uploadDiagnosticLabReport,
  fetchLabOrders: mocks.fetchLabOrders,
  fetchEhrDocuments: mocks.fetchEhrDocuments,
  uploadEhrDocument: vi.fn(),
  downloadEhrDocument: mocks.downloadEhrDocument,
  fetchPrescriptions: mocks.fetchPrescriptions,
  fetchFollowups: mocks.fetchFollowups,
  fetchSchedules: mocks.fetchSchedules,
  updateSpecialistOnCall: mocks.updateSpecialistOnCall,
  fetchNotifications: mocks.fetchNotifications,
  markNotificationsRead: mocks.markNotificationsRead,
  respondToPatientUpdate: mocks.respondToPatientUpdate,
  fetchClinicalChat: mocks.fetchClinicalChat,
  sendClinicalChatMessage: mocks.sendClinicalChatMessage,
  bookConsultationSlot: mocks.bookConsultationSlot,
  savePatientClinicalNote: mocks.savePatientClinicalNote,
  requestPatientUpdate: mocks.requestPatientUpdate,
}));

vi.mock('../services/referralRoutingService.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    INITIAL_DEMO_PATIENTS: [],
    syncPatientsFromServer: mocks.syncPatientsFromServer,
    getAllPatients: mocks.getAllPatients,
    getSpecialistReferrals: mocks.getSpecialistReferrals,
    updateSpecialistReview: mocks.updateSpecialistReview,
    cachePatientRecordFromServer: mocks.cachePatientRecordFromServer,
    logNavigationContact: mocks.logNavigationContact,
  };
});

vi.mock('../services/citizenAuthService.js', () => ({
  findMatchingPatientRecords: mocks.findMatchingPatientRecords,
}));

vi.mock('../services/videoCallService.js', () => ({
  fetchIncomingCallInvites: mocks.fetchIncomingCallInvites,
  respondToCallInvite: mocks.respondToCallInvite,
  fetchCallDirectory: mocks.fetchCallDirectory,
}));

vi.mock('../services/apiClient.js', () => ({
  getSessionVerificationStatus: () => ({status:'verified', userId:'test-staff'}),
  resolveMediaUrl: (url) => url,
}));

vi.mock('../components/Dashboard/AIChatBot.jsx', () => ({
  default: () => null,
}));

vi.mock('../components/Dashboard/ScreeningChart.jsx', () => ({
  default: () => <div>Screening Chart</div>,
}));

vi.mock('../components/Dashboard/LesionDonutChart.jsx', () => ({
  default: () => <div>Lesion Chart</div>,
}));

vi.mock('../components/clinical/TeleconsultationSuite.jsx', () => ({
  default: () => null,
}));

import { LanguageProvider } from '../context/LanguageContext.jsx';
import { DEPARTMENT_CONFIGS, getEmployees } from '../services/employeeAuthService.js';
import LoginForm from '../components/LoginForm.jsx';
import PatientProfileView from '../components/clinical/PatientProfileView.jsx';
import CitizenPortalLayout from '../components/citizen/CitizenPortalLayout.jsx';
import DiagnosticCentreDashboard from '../components/Dashboard/DiagnosticCentreDashboard.jsx';
import PHCDashboard from '../components/Dashboard/PHCDashboard.jsx';
import SpecialistDashboard from '../components/Dashboard/SpecialistDashboard.jsx';

const orderedPatient = {
  id: 'PAT-ORDER-01',
  name: 'Appa Rao',
  age: 46,
  gender: 'Male',
  phone: '+91 98480 12345',
  village: 'Vanabhasingi',
  mandal: 'G. Madugula',
  catchmentPhc: 'G. Madugula PHC',
  oralPhotos: [],
};

const nonOrderedPatient = {
  id: 'PAT-NO-ORDER-99',
  name: 'Sita Devi Unordered',
  age: 39,
  gender: 'Female',
  phone: '+91 98480 99999',
  village: 'Paderu',
  mandal: 'Paderu',
  catchmentPhc: 'Paderu PHC',
  oralPhotos: [],
};

describe('Diagnostic Centre Staff & PHC/Doctor Chat workflows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('aarogya_language', 'en');

    mocks.syncPatientsFromServer.mockResolvedValue([orderedPatient, nonOrderedPatient]);
    mocks.getAllPatients.mockReturnValue([orderedPatient, nonOrderedPatient]);
    mocks.getSpecialistReferrals.mockReturnValue([]);
    mocks.findMatchingPatientRecords.mockReturnValue([]);
    mocks.fetchIncomingCallInvites.mockResolvedValue({ incoming: [] });
    mocks.fetchCallDirectory.mockResolvedValue([]);
    mocks.fetchLabOrders.mockResolvedValue([]);
    mocks.fetchEhrDocuments.mockResolvedValue([]);
    mocks.fetchPrescriptions.mockResolvedValue([]);
    mocks.fetchFollowups.mockResolvedValue([]);
    mocks.fetchSchedules.mockResolvedValue({ onCall: true, slots: [] });
    mocks.fetchNotifications.mockResolvedValue({ unreadCount: 0, notifications: [] });
    mocks.markNotificationsRead.mockResolvedValue(true);
    mocks.fetchClinicalChat.mockResolvedValue([]);
    mocks.sendClinicalChatMessage.mockResolvedValue({
      success: true,
      chatMessage: {
        id: 'MSG-1',
        channel: 'phc_doctor',
        senderName: 'Dr. Sandeep Kumar',
        senderRole: 'phc_officer',
        recipientRole: 'specialist',
        recipientName: 'Specialist Doctor',
        message: 'Sample collected and sent.',
        createdAt: '2026-11-11T10:00:00.000Z',
      },
    });
  });

  it('removes Diagnostic Center (Pathology) role and keeps only Diagnostic Centre Staff account', () => {
    expect(DEPARTMENT_CONFIGS.diagnostic_pathologist).toBeUndefined();
    expect(DEPARTMENT_CONFIGS.diagnostic_centre).toBeUndefined();
    expect(DEPARTMENT_CONFIGS.diagnostic_center.label).toBe('Diagnostic Centre Staff');

    const employees = getEmployees();
    expect(employees.some((e) => e.designation === 'diagnostic_pathologist' || e.id === 'EMP-PATH-001')).toBe(false);
    expect(employees.some((e) => e.designation === 'diagnostic_center' && e.role === 'Diagnostic Centre Staff')).toBe(true);

    render(
      <LanguageProvider>
        <LoginForm onSubmit={vi.fn()} />
      </LanguageProvider>
    );

    const roleSelect = screen.getByLabelText(/Designation/i);
    const optionValues = Array.from(roleSelect.querySelectorAll('option')).map((opt) => opt.value);
    expect(optionValues).toContain('diagnostic_center');
    expect(optionValues).not.toContain('diagnostic_pathologist');
    expect(screen.queryByText(/Pathology/i)).not.toBeInTheDocument();
  });

  it('lets a doctor order clinical testing inside Patient Medical Records with sample collection notification flag', async () => {
    const user = userEvent.setup();
    mocks.createLabOrder.mockResolvedValue({
      success: true,
      patientNotified: true,
      labOrder: {
        id: 'LAB-101',
        patientId: orderedPatient.id,
        patientName: orderedPatient.name,
        testType: 'Punch Biopsy & CBC',
        specimen: 'Tissue & Blood',
        destinationLab: 'Aarogya Diagnostic Centre, Paderu',
        urgency: 'Urgent (Within 48 Hours)',
        sampleRequired: true,
        sampleCollected: false,
        status: 'Awaiting Sample Collection',
        createdAt: '2026-11-11T09:00:00.000Z',
      },
      patient: orderedPatient,
    });

    render(
      <LanguageProvider>
        <PatientProfileView
          patient={orderedPatient}
          currentUser={{ id: 'EMP-PHC-001', name: 'Dr. Sandeep Kumar', role: 'phc_officer' }}
        />
      </LanguageProvider>
    );

    await user.type(screen.getByLabelText('Test required'), 'Punch Biopsy & CBC');
    await user.type(screen.getByLabelText('Specimen / sample'), 'Tissue & Blood');
    const sampleCheckbox = screen.getByLabelText(/Sample collection required/i);
    expect(sampleCheckbox).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Send to diagnostic centre' }));

    await waitFor(() =>
      expect(mocks.createLabOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          patientId: orderedPatient.id,
          testType: 'Punch Biopsy & CBC',
          sampleRequired: true,
        })
      )
    );
    expect(await screen.findByText(/Patient notified to visit Diagnostic Center for sample collection/i)).toBeInTheDocument();
  });

  it('notifies the patient on Citizen Portal when sample collection is required', async () => {
    const user = userEvent.setup();
    mocks.fetchNotifications.mockResolvedValue({
      unreadCount: 1,
      notifications: [
        {
          id: 'NOTIF-DIAG-1',
          category: 'diagnostic_visit',
          title: 'Diagnostic Center Visit Required: Punch Biopsy',
          message: 'Please visit Aarogya Diagnostic Centre, Paderu for sample collection.',
          isRead: false,
        },
      ],
    });

    render(
      <LanguageProvider>
        <CitizenPortalLayout user={{ id: 'CIT-1', name: 'Appa Rao' }} onLogout={vi.fn()} />
      </LanguageProvider>
    );

    expect(await screen.findByText('Diagnostic Center Visit Notice')).toBeInTheDocument();
    expect(screen.getByText(/Please visit Aarogya Diagnostic Centre, Paderu for sample collection\./)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Acknowledge' }));
    await waitFor(() => expect(mocks.markNotificationsRead).toHaveBeenCalledWith({ id: 'NOTIF-DIAG-1' }));
  });

  it('Diagnostic Centre Staff shows only testing-required patients, removes Critical Results & Appointments, updates lab status & uploads report under Laboratory Tests, archives in Report Management, and chats via PHC & Doctor Connections', async () => {
    const user = userEvent.setup();
    const initialOrder = {
      id: 'LAB-201',
      patientId: orderedPatient.id,
      patientName: orderedPatient.name,
      testType: 'Histopathology Biopsy',
      specimen: '4mm Punch Biopsy',
      destinationLab: 'Aarogya Diagnostic Centre, Paderu',
      phcName: 'G. Madugula PHC',
      orderedBy: 'Dr. Sandeep Kumar',
      urgency: 'Urgent',
      sampleRequired: true,
      sampleCollected: false,
      sampleId: '',
      status: 'Awaiting Sample Collection',
      createdAt: '2026-11-11T08:00:00.000Z',
    };

    mocks.fetchDiagnosticLabOrders.mockResolvedValue({
      success: true,
      labOrders: [initialOrder],
    });
    mocks.fetchEhrDocuments.mockResolvedValue([
      {
        id: 'DOC-PREV-1',
        patientId: orderedPatient.id,
        patientName: orderedPatient.name,
        docType: 'Laboratory Test Report',
        title: 'Baseline CBC Report',
        fileName: 'baseline-cbc.pdf',
        notes: 'Test: Complete Blood Count\nReport date: 2026-11-10\nDiagnostic findings: Within normal limits.',
        uploadedBy: 'Lakshmi N. Rao',
        createdAt: '2026-11-10T10:00:00.000Z',
      },
    ]);
    mocks.updateLabOrderStatus.mockImplementation(async (id, payload) => ({
      success: true,
      labOrder: {
        ...initialOrder,
        ...payload,
        id,
      },
    }));
    mocks.uploadDiagnosticLabReport.mockResolvedValue({
      success: true,
      labOrder: {
        ...initialOrder,
        status: 'Report Ready',
        sampleCollected: true,
        sampleId: 'SMP-2026-001',
        resultSummary: 'Hyperkeratosis without dysplasia.',
        reportDocId: 'DOC-NEW-201',
        reportFileName: 'biopsy-report.pdf',
      },
      document: {
        id: 'DOC-NEW-201',
        patientId: orderedPatient.id,
        patientName: orderedPatient.name,
        docType: 'Laboratory Test Report',
        title: 'Histopathology Biopsy Report',
        fileName: 'biopsy-report.pdf',
        notes: 'Test: Histopathology Biopsy\nReport date: 2026-11-11\nDiagnostic findings: Hyperkeratosis without dysplasia.\nLab order: LAB-201',
        uploadedBy: 'Lakshmi N. Rao',
        createdAt: '2026-11-11T11:30:00.000Z',
      },
    });

    render(
      <LanguageProvider>
        <DiagnosticCentreDashboard
          user={{
            id: 'EMP-LAB-001',
            name: 'Lakshmi N. Rao',
            designation: 'diagnostic_center',
            role: 'diagnostic_center',
            roleLabel: 'Diagnostic Centre Staff',
            facility: 'Aarogya Diagnostic Centre, Paderu',
          }}
        />
      </LanguageProvider>
    );

    expect(await screen.findByText('Diagnostic Centre Staff Dashboard')).toBeInTheDocument();

    // Open Menu & verify removed tabs are absent
    await user.click(screen.getByRole('button', { name: /Menu/i }));
    expect(screen.queryByRole('button', { name: 'Critical Results' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Appointments' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Pathologist only/i)).not.toBeInTheDocument();

    // 1. Patient Records strictly filters out patients without ordered tests
    await user.click(screen.getByRole('button', { name: 'Patient Records' }));
    expect(await screen.findByText('Patients Requiring Clinical Testing')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Appa Rao' })).toBeInTheDocument();
    expect(screen.queryByText('Sita Devi Unordered')).not.toBeInTheDocument();

    // 2. Laboratory Tests status progression + Report upload right inside Laboratory Tests
    await user.click(screen.getByRole('button', { name: /Menu/i }));
    await user.click(screen.getByRole('button', { name: 'Laboratory Tests' }));
    expect(await screen.findByRole('button', { name: 'Mark Sample Collected' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mark Sample Collected' }));
    await waitFor(() => expect(mocks.updateLabOrderStatus).toHaveBeenCalledWith('LAB-201', expect.objectContaining({ status: 'Sample Collected', sampleCollected: true })));

    await user.click(await screen.findByRole('button', { name: 'Start Processing' }));
    await waitFor(() => expect(mocks.updateLabOrderStatus).toHaveBeenCalledWith('LAB-201', { status: 'Processing' }));

    await user.click(await screen.findByRole('button', { name: 'Mark Completed' }));
    await waitFor(() => expect(mocks.updateLabOrderStatus).toHaveBeenCalledWith('LAB-201', { status: 'Completed' }));

    await user.click(await screen.findByRole('button', { name: /Upload Test Report/i }));
    await user.type(screen.getByLabelText('Diagnostic Findings'), 'Hyperkeratosis without dysplasia.');
    const pdfFile = new File(['%PDF-1.4 test report'], 'biopsy-report.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText(/Upload PDF Test Report/i), pdfFile);
    await user.click(screen.getByRole('button', { name: /Save & Upload Test Report/i }));

    await waitFor(() =>
      expect(mocks.uploadDiagnosticLabReport).toHaveBeenCalledWith(
        'LAB-201',
        expect.objectContaining({
          findings: 'Hyperkeratosis without dysplasia.',
          fileName: 'biopsy-report.pdf',
        })
      ),
      { timeout: 5000 }
    );

    // 3. Report Management shows all uploaded reports
    await user.click(screen.getByRole('button', { name: /Menu/i }));
    await user.click(screen.getByRole('button', { name: 'Report Management' }));
    expect(await screen.findByText('baseline-cbc.pdf')).toBeInTheDocument();
    expect(screen.getByText('biopsy-report.pdf')).toBeInTheDocument();

    // 4. PHC & Doctor Connections is Chat only
    mocks.fetchCallDirectory.mockResolvedValue([
      { id: 'EMP-PHC-001', name: 'Dr. Sandeep Kumar', designation: 'phc_officer', userType: 'employee' },
    ]);
    await user.click(screen.getByRole('button', { name: /Menu/i }));
    await user.click(screen.getByRole('button', { name: 'PHC & Doctor Connections' }));
    expect(await screen.findByLabelText('Chat message')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Search recipient by name'), 'Sandeep');
    await user.click(await screen.findByRole('button', { name: /Sandeep Kumar/i }));
    await user.type(screen.getByLabelText('Chat message'), 'Biopsy report uploaded for Appa Rao.');
    await user.click(screen.getByRole('button', { name: 'Send Chat' }));
    await waitFor(() =>
      expect(mocks.sendClinicalChatMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientId: 'EMP-PHC-001',
          message: 'Biopsy report uploaded for Appa Rao.',
        })
      )
    );
  }, 20000);

  it('provides Chat option on both PHC Dashboard and Specialist Doctor Dashboard and removes Advice to Village Doctor', async () => {
    const user = userEvent.setup();
    const phcRender = render(
      <LanguageProvider>
        <PHCDashboard user={{ id: 'EMP-PHC-001', name: 'Dr. Sandeep Kumar', designation: 'phc_officer' }} />
      </LanguageProvider>
    );

    const phcChatBtn = await screen.findByRole('button', { name: 'PHC & Doctor Chat' });
    await user.click(phcChatBtn);
    expect(await screen.findByLabelText('Chat message')).toBeInTheDocument();
    phcRender.unmount();

    render(
      <LanguageProvider>
        <SpecialistDashboard user={{ id: 'EMP-SPEC-001', name: 'Dr. Ananya Varma', designation: 'specialist' }} />
      </LanguageProvider>
    );

    expect(screen.queryByText('Advice to Village Doctor')).not.toBeInTheDocument();
    const specChatBtn = await screen.findByRole('button', { name: /PHC & Doctor Chat/i });
    await user.click(specChatBtn);
    expect(await screen.findByLabelText('Chat message')).toBeInTheDocument();
  });

  it('opens the patient directory from the specialist dashboard and returns from the selected record', async () => {
    const user = userEvent.setup();
    render(
      <LanguageProvider>
        <SpecialistDashboard user={{ id: 'EMP-SPEC-001', name: 'Dr. Ananya Varma', designation: 'specialist' }} />
      </LanguageProvider>
    );

    await user.click(screen.getByRole('button', { name: /Menu/i }));
    await user.click(await screen.findByRole('button', { name: 'Patient Medical Records' }));
    expect(await screen.findByRole('heading', { name: 'Patient Medical Records' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open medical record for Appa Rao' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open medical record for Sita Devi Unordered' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open medical record for Appa Rao' }));
    expect(await screen.findByRole('button', { name: /Back to Patients/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Back to Patients/i }));
    expect(await screen.findByRole('heading', { name: 'Patient Medical Records' })).toBeInTheDocument();
  });
});
