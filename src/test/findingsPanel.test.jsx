import React from 'react';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {beforeEach, expect, it, vi} from 'vitest';
import {apiRequest, getAuthToken} from '../services/apiClient';
import FindingsPanel from '../FindingsPanel';

vi.mock('../services/apiClient', () => ({apiRequest:vi.fn(),getAuthToken:vi.fn()}));
beforeEach(() => {
  apiRequest.mockReset();
  getAuthToken.mockReset().mockReturnValue('test-session');
});
const row = {day:'2026-11-03',provider:'local',classification:'INDETERMINATE',quality:'LIMITED',total:4};
const response = (rows, trial = true) => ({ok:true,data:{trial,rows}});

it('does not request findings for anonymous visitors', () => {
  getAuthToken.mockReturnValue('');
  const {container} = render(<FindingsPanel/>);
  expect(apiRequest).not.toHaveBeenCalled();
  expect(container).toBeEmptyDOMElement();
});

it('aggregates the daily trend and filters the detailed results', async () => {
  apiRequest.mockResolvedValue(response([row,{...row,total:2,provider:'gemini'},{...row,day:'2026-11-02'}]));
  render(<FindingsPanel/>);
  await screen.findByText('Trial environment');
  expect(apiRequest).toHaveBeenCalledWith('/research/findings',expect.any(Object));
  expect(screen.getByLabelText('Tests on 2026-11-03')).toHaveAttribute('value','6');
  expect(screen.getByText(/Recorded tests shown/)).toHaveTextContent('10');
  expect(screen.getByText(/image quality · 10 tests/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Filter details/),{target:{value:'2026-11-02'}});
  expect(screen.queryByText('Gemini')).toBeNull();
  expect(screen.getByText(/Recorded tests shown/)).toHaveTextContent('4');
  expect(screen.getAllByRole('progressbar')).toHaveLength(2);
  act(() => window.dispatchEvent(new Event('aarogya_auth_verification_lost')));
  expect(screen.queryByText('Trial environment')).toBeNull();
});

it.each([401,403])('clears previously visible results on %i', async status => {
  apiRequest.mockResolvedValueOnce(response([],false)).mockResolvedValueOnce({ok:false,status});
  const {container} = render(<FindingsPanel/>);
  await screen.findByText('No recorded tests yet.');
  expect(screen.getByText('Live environment')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Refresh findings'));
  await waitFor(() => expect(container).toBeEmptyDOMElement());
});
