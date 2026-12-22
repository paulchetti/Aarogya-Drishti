import { afterEach, expect, it, vi } from 'vitest';
import { watchMediaCall, microphoneMessage } from '../services/callMedia';

function simulateCall() {
  vi.useFakeTimers();
  const pc = new EventTarget();
  const handlers = {};
  const close = vi.fn();
  const release = vi.fn();
  let current = true;
  watchMediaCall({ peerConnection: pc, close, on: (key, fn) => { handlers[key] = fn; } },
    () => current, () => { current = false; release(); });
  return {
    close, release, handlers,
    replace: () => { current = false; },
    change(state) {
      pc.connectionState = state;
      pc.dispatchEvent(new Event('connectionstatechange'));
    },
  };
}
afterEach(() => vi.useRealTimers());

it('releases unanswered calls even without a PeerJS close event', () => {
  const call = simulateCall();
  vi.advanceTimersByTime(20000);
  expect(call.close).toHaveBeenCalledOnce();
  expect(call.release).toHaveBeenCalledOnce();
});
it('allows transient disconnections and clears failed connections once', () => {
  const call = simulateCall();
  call.change('connected');
  call.change('disconnected');
  vi.advanceTimersByTime(5000);
  call.change('connected');
  vi.advanceTimersByTime(30000);
  expect(call.close).not.toHaveBeenCalled();
  call.change('failed');
  call.handlers.close();
  expect(call.release).toHaveBeenCalledOnce();
});
it('ignores late close events after rejoining', () => {
  const call = simulateCall();
  call.replace();
  call.handlers.close();
  expect(call.release).not.toHaveBeenCalled();
});
it('distinguishes blocked and busy microphones', () => {
  expect(microphoneMessage({name:'NotAllowedError'})).toMatch(/permissions/);
  expect(microphoneMessage({name:'NotReadableError'})).toMatch(/other apps/);
});
