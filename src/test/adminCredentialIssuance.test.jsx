import React from 'react';
import { expect, it, vi, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('../components/Dashboard/Sidebar', () => ({ default: () => null }));
vi.mock('../components/Dashboard/DashboardNavbar', () => ({default: () => null}));
vi.mock('../components/Dashboard/AIChatBot', () => ({default: () => null}));
vi.mock('../services/workflowService', () => ({ fetchSystemState: async () => null }));
vi.mock('../services/referralRoutingService', () => ({
  syncPatientsFromServer: async () => [], ITDA_PADERU_MANDALS: [],
}));
const request = vi.hoisted(() => vi.fn());
vi.mock('../services/apiClient', () => ({ apiRequest: request }));

afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.clear();
});

it('issues unique credentials, displays only the server response and clears it on dismissal or close', async () => {
  vi.stubEnv('PROD', true);
  vi.stubEnv('VITE_SYNTHETIC_TRIAL', '0');
  const { default: Dashboard } = await import('../components/Dashboard/SystemAdminDashboard');
  const { createEmployeeAsync } = await import('../services/employeeAuthService');
  const emp = {id:'qa',username:'phc.qa',name:'QA',designation:'phc_officer',role:'Doctor',facility:'QA',mandal:'QA',status:'Pending'};
  const sent = [];
  const toast = vi.fn();
  request.mockImplementation(async (path, options) => {
    if (path === '/admin/employees' && options?.method === 'POST') {
      sent.push(options.body);
      emp.status = 'Active';
      return {ok:true,data:{success:true, employee:emp, issuedTempPassword:'issued-once-qa'}};
    }
    if (path === '/admin/employees') return {ok:true,data:{success:true,employees:[{...emp, temporaryPassword:'private-qa'}]}};
    if (path.endsWith('/reset-password')) {
      expect(options.body).toEqual({forceChange:true});
      return {ok:true,data:{success:true,employee:emp,issuedTempPassword:'reset-once-qa',temporaryPassword:'legacy-qa'}};
    }
    return {ok:false};
  });
  render(<Dashboard onToast={toast}/>);
  fireEvent.click(await screen.findByText('Assign'));
  expect(screen.queryByPlaceholderText('Enter temporary password')).toBeNull();
  expect(screen.queryByText(/Require employee to set/)).toBeNull();
  const name = screen.getByPlaceholderText(/Dr. K. Rajesh/);
  fireEvent.change(name, {target:{value:'QA Doctor'}});
  fireEvent.submit(name.form);
  expect(await screen.findByText('issued-once-qa')).toBeInTheDocument();
  fireEvent.click(screen.getByTitle('Copy Temporary Password'));
  fireEvent.click(screen.getByText(/Dismiss/));
  expect(screen.queryByText('issued-once-qa')).toBeNull();
  fireEvent.click(document.querySelector('.dash-modal .close-modal-btn'));
  fireEvent.click(screen.getByText('Reset Pass'));
  expect(await screen.findByText('reset-once-qa')).toBeInTheDocument();
  fireEvent.click(document.querySelector('.dash-modal .close-modal-btn'));
  fireEvent.click(screen.getByText('+ Provision New Employee Login'));
  expect(screen.queryByText('reset-once-qa')).toBeNull();
  await createEmployeeAsync({...emp, password:'shared',mustChangePassword:false});
  expect(sent).toHaveLength(2);
  expect(sent[0].password).not.toBe(sent[1].password);
  for (const data of sent) {
    expect(data.password.length).toBeGreaterThanOrEqual(16);
    expect(data.mustChangePassword).toBe(true);
    expect(JSON.stringify(localStorage)).not.toContain(data.password);
  }
  expect(JSON.stringify([toast.mock.calls,localStorage])).not.toMatch(/issued-once-qa|reset-once-qa|legacy-qa|private-qa/);
}, 20000);
