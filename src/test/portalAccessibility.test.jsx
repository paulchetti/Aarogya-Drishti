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
  fetchNotifications: vi.fn().mockResolvedValue({ unreadCount: 0, notifications: [] }),
  markNotificationsRead: vi.fn().mockResolvedValue(true),
  respondToPatientUpdate: vi.fn(),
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
  fetchNotifications: portalMocks.fetchNotifications,
  markNotificationsRead: portalMocks.markNotificationsRead,
  respondToPatientUpdate: portalMocks.respondToPatientUpdate,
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
    portalMocks.fetchNotifications.mockClear();
    portalMocks.fetchNotifications.mockResolvedValue({ unreadCount: 0, notifications: [] });
    portalMocks.markNotificationsRead.mockClear();
    portalMocks.markNotificationsRead.mockResolvedValue(true);
    portalMocks.respondToPatientUpdate.mockClear();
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

  it('does not render a separate AI oral screening tile on ANM or Citizen dashboards', () => {
    const { unmount } = renderPortal(<ANMPortalLayout user={{ name: 'ANM Test' }} />);
    expect(screen.queryByRole('button', { name: /AI Oral/i })).not.toBeInTheDocument();
    unmount();

    renderPortal(<CitizenPortalLayout user={{ name: 'Citizen Test' }} />);
    expect(screen.queryByRole('button', { name: /AI Oral/i })).not.toBeInTheDocument();
  });

  it('opens the Citizen intake view when its tile is clicked', async () => {
    const user = userEvent.setup();
    renderPortal(<CitizenPortalLayout user={{ name: 'Citizen Test' }} />);

    await user.click(screen.getByRole('button', { name: /My Details.*Registration/i }));
    expect(await screen.findByText('Citizen intake view opened')).toBeInTheDocument();
  });

  it('replaces registration with oral screening and symptom updates for a registered citizen', () => {
    renderPortal(<CitizenPortalLayout user={{
      name: 'Citizen Test',
      primaryPatientRecord: { id: 'ADP-001', name: 'Citizen Test' },
    }} />);

    expect(screen.getByRole('button', { name: /Oral Screening.*Symptom Update/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /My Details.*Registration/i })).not.toBeInTheDocument();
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
