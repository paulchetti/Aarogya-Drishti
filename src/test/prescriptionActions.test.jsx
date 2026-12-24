import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import PrescriptionActions from '../components/clinical/PrescriptionActions';
import { submitMedicationEvent } from '../services/workflowService';

vi.mock('../services/workflowService', () => ({ submitMedicationEvent: vi.fn() }));

it('requires a dispensing note and sends the selected revision exactly once', async () => {
  const refresh = vi.fn();
  const order = {
    id: 'rx-1', patientId: 'p', medicationName: 'Test item', availableActions: ['dispense'],
    events: [{ seq: 12, action: 'approve', createdAt: '2026-03-02', actorName: 'Clinician' }],
  };
  render(<PrescriptionActions order={order} orders={[order]} onRefresh={refresh} />);
  const confirm = () => screen.getByRole('button', { name: 'Confirm dispensing' });
  expect(screen.queryByText('Approve refill')).not.toBeInTheDocument();
  fireEvent.click(confirm());
  expect(confirm()).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Handover recorded' } });
  fireEvent.click(confirm());
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(submitMedicationEvent).toHaveBeenCalledTimes(1);
  expect(submitMedicationEvent).toHaveBeenCalledWith('rx-1', {
    action: 'dispense', reason: 'Handover recorded', replacementId: '', expectedSeq: 12,
  });
});
