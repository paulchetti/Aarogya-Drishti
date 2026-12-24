import React from 'react';
import {it, expect, vi} from 'vitest';
import {render, screen, fireEvent, act} from '@testing-library/react';
import RegisterForm from '../components/RegisterForm';
import {LanguageProvider} from '../context/LanguageContext';
import {requestCitizenOtpAsync} from '../services/citizenAuthService';

vi.mock('../services/citizenAuthService',()=>({requestCitizenOtpAsync:vi.fn()}));
vi.mock('../services/referralRoutingService',()=>({ITDA_PADERU_MANDALS:[]}));

it('prevents duplicate requests while the sign-in server is starting',async()=>{
  localStorage.setItem('aarogya_language','en');
  let finish;
  requestCitizenOtpAsync.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));
  render(<LanguageProvider><RegisterForm /></LanguageProvider>);
  fireEvent.click(screen.getByText('Sign in with OTP code'));
  const button=screen.getByRole('button',{name:/Generate Sign-In Code/});
  fireEvent.submit(button.form);
  expect(button).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Waiting for the sign-in server');
  fireEvent.submit(button.form);
  expect(requestCitizenOtpAsync).toHaveBeenCalledOnce();
  await act(async()=>finish({success:false,message:'Please try again shortly.'}));
  expect(button).toBeEnabled();
  expect(screen.getByText(/Please try again shortly/)).toBeInTheDocument();
});
