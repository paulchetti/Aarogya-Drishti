import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PatientRecordsDirectory from '../components/Dashboard/PatientRecordsDirectory.jsx';

const patients = [
  {
    id: 'PAT-001',
    name: 'Ravi Kumar',
    ageSex: '46 / M',
    village: 'G. Madugula',
    registeredDate: '11 Nov 2026',
  },
  {
    id: 'PAT-002',
    name: 'Lakshmi Devi',
    ageSex: '39 / F',
    village: 'Paderu',
    registeredDate: '10 Nov 2026',
  },
];

describe('PatientRecordsDirectory', () => {
  it('lists saved patients and opens the selected patient record', () => {
    const onSelectPatient = vi.fn();
    render(<PatientRecordsDirectory patients={patients} onSelectPatient={onSelectPatient} />);

    fireEvent.click(screen.getByRole('button', { name: 'Open medical record for Ravi Kumar' }));
    expect(onSelectPatient).toHaveBeenCalledWith(patients[0]);
  });

  it.each([
    ['patient name', 'Lakshmi'],
    ['patient ID', 'PAT-001'],
    ['village', 'Paderu'],
  ])('searches saved patients by %s', (_field, query) => {
    render(<PatientRecordsDirectory patients={patients} />);

    fireEvent.change(screen.getByRole('searchbox', { name: /search by patient name/i }), {
      target: { value: query },
    });

    expect(screen.getByText('1 patient')).toBeInTheDocument();
  });

  it('shows an explicit empty state instead of a dummy patient when there are no saved records', () => {
    render(<PatientRecordsDirectory patients={[]} />);

    expect(screen.getByRole('status')).toHaveTextContent(
      'No saved patient records are available yet. Register a patient to see their record here.'
    );
    expect(screen.queryByText('Appa Rao')).not.toBeInTheDocument();
  });

  it('returns to the dashboard from the patient list', () => {
    const onBack = vi.fn();
    render(<PatientRecordsDirectory patients={patients} onBack={onBack} />);

    fireEvent.click(screen.getByRole('button', { name: /back to dashboard/i }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
