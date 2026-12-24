import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import CallChat from '../components/clinical/CallChat';
import { apiRequest } from '../services/apiClient';

vi.mock('../services/apiClient', () => ({ apiRequest: vi.fn() }));
const saved = { id: 1, text: 'Test message', mine: true, createdAt: '2026-01-01T04:00:00Z' };
const success = { ok: true, data: { success: true, chatMessage: saved } };
const typeAndSend = () => {
  fireEvent.change(screen.getByLabelText('Call message'), { target: { value: saved.text } });
  fireEvent.click(screen.getByLabelText('Send call message'));
};

it('keeps a failed draft without pretending it was delivered and reuses its request ID', async () => {
  apiRequest.mockResolvedValueOnce({ ok: true, data: { messages: [] } })
    .mockResolvedValueOnce({ ok: false, data: { message: 'Not confirmed' } })
    .mockResolvedValueOnce(success);
  render(<CallChat callId="call-a" />);
  typeAndSend();
  expect(await screen.findByRole('alert')).toHaveTextContent('Not confirmed');
  expect(screen.getByLabelText('Call message')).toHaveValue(saved.text);
  expect(screen.getByRole('log')).toBeEmptyDOMElement();
  fireEvent.click(screen.getByLabelText('Send call message'));
  await screen.findByText(saved.text);
  expect(screen.getByLabelText('Call message')).toHaveValue('');
  const writes = apiRequest.mock.calls.filter(([, options]) => options.method === 'POST');
  expect(writes).toHaveLength(2);
  expect(writes[0][1].body.requestId).toBeTruthy();
  expect(writes[1]).toEqual(writes[0]);
});

it('preserves confirmed messages against slow earlier reads, then reads back after remount', async () => {
  let finish;
  apiRequest.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(success)
    .mockResolvedValueOnce({ ok: true, data: { messages: [saved] } });
  const view = render(<CallChat callId="call-b" />);
  typeAndSend();
  await screen.findByText(saved.text);
  await act(async () => finish({ ok: true, data: { messages: [] } }));
  expect(screen.getByRole('log')).toHaveTextContent(saved.text);
  view.unmount();
  render(<CallChat callId="call-b" />);
  await waitFor(() => expect(screen.getByRole('log')).toHaveTextContent(saved.text));
});
