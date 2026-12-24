import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Schedule from '../components/anm/ANMVisitScheduleView';
import Pending from '../components/anm/ANMPendingFollowupsView';
import { updateFollowupStatus } from '../services/workflowService';

vi.mock('../services/referralRoutingService', () => ({
  ITDA_PADERU_MANDALS: [], getAllPatients: () => [], syncPatientsFromServer: async () => [],
}));
vi.mock('../services/workflowService', () => ({
  fetchSchedules: async () => ({ slots: [
    { id: 'a', status: 'booked', patientId: 'p', patientName: 'Pat' },
    { id: 'b', status: 'booked', patientId: 'q', patientName: 'Quin' },
    { id: 'c', status: 'available' },
  ] }),
  fetchFollowups: async () => [
    { id: '1', patientId: 'p', patientName: 'Pat', slotId: 'a', category: 'Home visit', status: 'pending' },
    { id: '2', patientId: 'q', patientName: 'Quin', slotId: 'a', category: 'Clinical review', status: 'pending' },
    { id: '3', patientName: 'Missing', category: 'Unlinked', status: 'pending' },
  ],
  updateFollowupStatus: vi.fn(async () => null),
  createClinicianSlot: vi.fn(), sendProviderFeedback: vi.fn(),
}));
afterEach(cleanup);

it('isolates bookings and shows mismatched and unlinked tasks separately', async () => {
  render(<Schedule />);
  expect(await screen.findByText(/without a verified booking \(2\)/)).toBeTruthy();
  expect(screen.getAllByText('Home visit')).toHaveLength(1);
  expect(screen.getByText(/Clinical review/).closest('details')).toBeTruthy();
  fireEvent.click(screen.getAllByText('Open Checklist')[1]);
  expect(screen.getByText('No pending tasks linked to this booking.')).toBeTruthy();
  expect(screen.getAllByText('Start Session Video')[2].disabled).toBe(true);
});

it('requires a linked field task and outcome, and retains the draft on failure', async () => {
  render(<Pending />);
  const input = await screen.findByRole('textbox');
  expect(screen.getByText(/Clinician review required/)).toBeTruthy();
  const done = screen.getByText(/Mark Visit Done/);
  fireEvent.change(input, { target: { value: '   ' } });
  expect(done.disabled).toBe(true);
  fireEvent.change(input, { target: { value: ' Observations recorded ' } });
  fireEvent.click(done);
  await screen.findByText(/Could not update/);
  expect(updateFollowupStatus).toHaveBeenCalledWith('1', { patientId: 'p', status: 'completed', outcome: 'Observations recorded' });
  expect(input.value.trim()).toBe('Observations recorded');
});
