import React from 'react';
import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import Ncd from '../components/anm/ANMNCDScreeningView';
import { createNcdScreening } from '../services/workflowService';

vi.mock('../services/apiClient', () => ({
  apiRequest: async () => ({ ok: true, data: { success: true, patients: [
    { id: 'p1', name: 'Sam' }, { id: 'p2', name: 'Sam' },
  ] } }),
}));
vi.mock('../services/workflowService', () => ({
  fetchNcdScreenings: async () => [{ citizenName: 'Unidentified', patientId: '' }],
  createNcdScreening: vi.fn(async () => null),
  createFollowup: vi.fn(),
}));

it('clears readings on switching patients and submits only the selected ID', async () => {
  render(<Ncd />);
  fireEvent.click(screen.getByText('Record New Household Screening'));
  await screen.findByRole('option', { name: /p1/ });
  expect(screen.queryByText('Unidentified')).toBeNull();
  const select = screen.getByLabelText('Registered patient');
  const [sys, dia, sugar] = screen.getAllByRole('spinbutton');
  const change = (input, value) => fireEvent.change(input, { target: { value } });
  expect(sys.disabled).toBe(true);
  change(select, 'p1');
  change(sys, '120');
  change(select, 'p2');
  expect(sys.value).toBe('');
  change(sys, '123');
  change(dia, '80');
  change(sugar, '105');
  change(screen.getByLabelText('Oral examination'), 'Normal Mucosa');
  fireEvent.click(screen.getByText(/Save & Generate Triage/));
  await screen.findByText(/Could not save/);
  expect(createNcdScreening).toHaveBeenCalledWith({
    patientId: 'p2', bpSystolic: 123, bpDiastolic: 80, bloodSugar: 105,
    oralLesionFlag: false, notes: 'Normal Mucosa',
  });
});
