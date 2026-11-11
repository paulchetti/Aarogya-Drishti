import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const portalMocks = vi.hoisted(() => ({
  syncPatientsFromServer: vi.fn().mockResolvedValue([]),
  getAllPatients: vi.fn(() => []),
  findMatchingPatientRecords: vi.fn(() => []),
  fetchIncomingCallInvites: vi.fn().mockResolvedValue({ incoming: [] }),
  respondToCallInvite: vi.fn(),
  fetchAnmSummary: vi.fn().mockResolvedValue(null),
  fetchFollowups: vi.fn().mockResolvedValue([]),
}));

vi.mock('../services/referralRoutingService.js', () => ({
  syncPatientsFromServer: portalMocks.syncPatientsFromServer,
  getAllPatients: portalMocks.getAllPatients,
}));
vi.mock('../services/citizenAuthService.js', () => ({
  findMatchingPatientRecords: portalMocks.findMatchingPatientRecords,
}));
vi.mock('../services/videoCallService.js', () => ({
  fetchIncomingCallInvites: portalMocks.fetchIncomingCallInvites,
  respondToCallInvite: portalMocks.respondToCallInvite,
}));
vi.mock('../services/workflowService.js', () => ({
  fetchAnmSummary: portalMocks.fetchAnmSummary,
  fetchFollowups: portalMocks.fetchFollowups,
}));
vi.mock('../components/anm/ANMPatientEnrollmentView.jsx', () => ({
  default: () => <div>ANM enrollment view opened</div>,
}));
vi.mock('../components/clinical/PatientIntakeView.jsx', () => ({
  default: () => <div>Citizen intake view opened</div>,
}));
vi.mock('../components/clinical/TeleconsultationSuite.jsx', () => ({
  default: () => <div>Teleconsultation view opened</div>,
}));
vi.mock('../components/Dashboard/AIChatBot.jsx', () => ({
  default: () => null,
}));
vi.mock('../components/Dashboard/ScreeningModal.jsx', () => ({
  default: ({ isOpen }) => (isOpen ? <div>Oral screening modal opened</div> : null),
}));

import ANMPortalLayout from '../components/anm/ANMPortalLayout.jsx';
import CitizenPortalLayout from '../components/citizen/CitizenPortalLayout.jsx';
import { LanguageProvider } from '../context/LanguageContext.jsx';

async function tabTo(user, target) {
  for (let count = 0; count < 80; count += 1) {
    await user.tab();
    if (document.activeElement === target) return;
  }
  throw new Error('Tile was not reachable using Tab.');
}

function renderPortal(portal) {
  localStorage.setItem('aarogya_language', 'en');
  return render(
    <LanguageProvider>
      {portal}
    </LanguageProvider>
  );
}

describe('ANM and Citizen portal tiles', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/');
    portalMocks.syncPatientsFromServer.mockClear();
    portalMocks.getAllPatients.mockClear();
    portalMocks.findMatchingPatientRecords.mockClear();
    portalMocks.fetchIncomingCallInvites.mockClear();
    portalMocks.fetchIncomingCallInvites.mockResolvedValue({ incoming: [] });
    portalMocks.fetchAnmSummary.mockClear();
    portalMocks.fetchAnmSummary.mockResolvedValue(null);
    portalMocks.fetchFollowups.mockClear();
    portalMocks.fetchFollowups.mockResolvedValue([]);
  });

  it('opens the ANM enrollment view when its tile is clicked', async () => {
    const user = userEvent.setup();
    renderPortal(<ANMPortalLayout user={{ name: 'ANM Test' }} />);

    await user.click(screen.getByRole('button', { name: /Register New Person/i }));
    expect(await screen.findByText('ANM enrollment view opened')).toBeInTheDocument();
  });

  it('activates the ANM enrollment tile from the keyboard', async () => {
    const user = userEvent.setup();
    renderPortal(<ANMPortalLayout user={{ name: 'ANM Test' }} />);
    const tile = screen.getByRole('button', { name: /Register New Person/i });

    await tabTo(user, tile);
    await user.keyboard('{Enter}');
    expect(await screen.findByText('ANM enrollment view opened')).toBeInTheDocument();
  });

  it('opens the guarded oral image screening flow from the ANM portal', async () => {
    const user = userEvent.setup();
    renderPortal(<ANMPortalLayout user={{ name: 'ANM Test' }} />);

    await user.click(screen.getByRole('button', { name: /AI Oral Image Screening/i }));
    expect(await screen.findByText('Oral screening modal opened')).toBeInTheDocument();
  });

  it('opens the Citizen intake view when its tile is clicked', async () => {
    const user = userEvent.setup();
    renderPortal(<CitizenPortalLayout user={{ name: 'Citizen Test' }} />);

    await user.click(screen.getByRole('button', { name: /My Details.*Registration/i }));
    expect(await screen.findByText('Citizen intake view opened')).toBeInTheDocument();
  });

  it('activates the Citizen intake tile with Space from the keyboard', async () => {
    const user = userEvent.setup();
    renderPortal(<CitizenPortalLayout user={{ name: 'Citizen Test' }} />);
    const tile = screen.getByRole('button', { name: /My Details.*Registration/i });

    await tabTo(user, tile);
    expect(tile).toHaveFocus();
    await user.keyboard(' ');
    expect(await screen.findByText('Citizen intake view opened')).toBeInTheDocument();
  });

  it('updates Citizen dashboard tile labels when the language is changed', async () => {
    const user = userEvent.setup();
    renderPortal(<CitizenPortalLayout user={{ name: 'Citizen Test' }} />);

    await user.click(screen.getByRole('button', { name: /English.*తెలుగు/ }));
    expect(await screen.findByRole('button', { name: /తెలుగు/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /నా వివరాలు/ })).toBeInTheDocument();
  });
});
