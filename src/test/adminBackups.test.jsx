import React from 'react';
import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import SystemAdminDashboard from '../components/Dashboard/SystemAdminDashboard';
import { createSystemBackup, fetchSystemState } from '../services/workflowService';

vi.mock('../components/Dashboard/Sidebar', () => ({
  default: ({ customItems, onNavSelect }) => customItems.map(({name}) =>
    <button key={name} onClick={() => onNavSelect(name)}>{name}</button>),
}));
vi.mock('../components/Dashboard/DashboardNavbar', () => ({default: () => null}));
vi.mock('../components/Dashboard/AIChatBot', () => ({default: () => null}));
vi.mock('../services/apiClient', () => ({apiRequest: async () => ({ok: false})}));
vi.mock('../services/workflowService', () => ({
  fetchSystemState: vi.fn(), createSystemBackup: vi.fn(), runSystemBenchmark: vi.fn(),
}));
vi.mock('../services/employeeAuthService', () => ({
  getEmployees: () => [], fetchEmployeesFromServer: async () => [], DEPARTMENT_CONFIGS: {},
}));
vi.mock('../services/referralRoutingService', () => ({
  syncPatientsFromServer: async () => [], ITDA_PADERU_MANDALS: [],
}));

it('refreshes ASR status on open and writes only on explicit creation', async () => {
  const createdAt = '2026-12-20T10:00:00Z';
  const state = {
    persistence: {enabled: true}, lastBackup: null,
    asr: {baseline: {createdAt, patients: 7, media: 0}, databasePhotos: 4, pairedPhotos: 3, legacyReferences: 2},
  };
  fetchSystemState.mockResolvedValueOnce(null).mockResolvedValue(state);
  createSystemBackup.mockResolvedValue({createdAt});
  render(<SystemAdminDashboard />);
  const open = screen.getByRole('button', {name: 'Database Backups'});
  fireEvent.click(open);
  const dialog = within(screen.getByRole('dialog', {name: 'Database sync'}));
  expect(await dialog.findByText('Baseline patients: 7')).toBeInTheDocument();
  expect(dialog.getByText('Baseline created: ' + new Date(createdAt).toLocaleString())).toBeInTheDocument();
  expect(dialog.getByText('Baseline media references: 0')).toBeInTheDocument();
  expect(dialog.getByText('Database photo references: 4')).toBeInTheDocument();
  expect(dialog.getByText('References with both rows present: 3')).toBeInTheDocument();
  expect(dialog.getByText(/Legacy references: 2/)).toBeInTheDocument();
  expect(createSystemBackup).not.toHaveBeenCalled();
  fetchSystemState.mockResolvedValue({...state, lastBackup: {createdAt}});
  fireEvent.click(dialog.getByText('Create recovery point'));
  expect(await dialog.findByText('Latest manual recovery point: ' + new Date(createdAt).toLocaleString())).toBeInTheDocument();
  fireEvent.click(dialog.getByText('Close'));
  fetchSystemState.mockResolvedValue({...state, asr: null});
  fireEvent.click(open);
  await waitFor(() => expect(screen.getByText('Create recovery point')).toBeEnabled());
  expect(screen.getByText('Baseline media references: Unknown')).toBeInTheDocument();
  expect(screen.getByText('References with both rows present: Unknown')).toBeInTheDocument();
  expect(createSystemBackup).toHaveBeenCalledTimes(1);
});
