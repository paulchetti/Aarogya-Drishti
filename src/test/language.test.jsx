import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LanguageProvider, useLanguage } from '../context/LanguageContext.jsx';
import LoginForm from '../components/LoginForm.jsx';

function LanguageToggleExample() {
  const { toggleLanguage } = useLanguage();
  return (
    <>
      <button type="button" onClick={toggleLanguage}>Switch language</button>
      <span>Logout</span>
    </>
  );
}

function LoginLanguageExample() {
  const { toggleLanguage } = useLanguage();
  return (
    <>
      <button type="button" onClick={toggleLanguage}>Switch language</button>
      <LoginForm onSubmit={() => {}} />
    </>
  );
}

describe('language toggle', () => {
  it('translates visible text and restores the original label when switching back', async () => {
    localStorage.setItem('aarogya_language', 'en');
    const user = userEvent.setup();
    render(
      <LanguageProvider>
        <LanguageToggleExample />
      </LanguageProvider>
    );

    expect(screen.getByText('Logout')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Switch language' }));
    expect(await screen.findByText('లాగౌట్')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Switch language' }));
    expect(await screen.findByText('Logout')).toBeInTheDocument();
  });

  it('updates login labels when switching languages', async () => {
    localStorage.setItem('aarogya_language', 'en');
    const user = userEvent.setup();
    render(
      <LanguageProvider>
        <LoginLanguageExample />
      </LanguageProvider>
    );

    expect(screen.getByLabelText('Designation')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Switch language' }));
    expect(await screen.findByLabelText('హోదా')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Switch language' }));
    expect(await screen.findByLabelText('Designation')).toBeInTheDocument();
  });
});
