/** PeerJS can close an unanswered call without emitting "close". */
export function watchMediaCall(call, isCurrent, release) {
  const pc = call.peerConnection;
  let timer;
  const clear = () => {
    clearTimeout(timer);
    pc?.removeEventListener('connectionstatechange', check);
    if (isCurrent()) release();
  };
  const fail = () => {
    clear();
    call.close();
  };
  function check() {
    clearTimeout(timer);
    if (!isCurrent()) return clear();
    const state = pc?.connectionState;
    if (state === 'failed' || state === 'closed') return fail();
    if (state !== 'connected') {
      timer = setTimeout(fail, state === 'disconnected' ? 10000 : 20000);
    }
  }
  call.on('close', clear);
  call.on('error', fail);
  pc?.addEventListener('connectionstatechange', check);
  check();
}

export function microphoneMessage(error) {
  if (error?.name === 'NotAllowedError') {
    return 'Allow microphone access in site settings and phone app permissions, then retry.';
  }
  if (error?.name === 'NotReadableError') {
    return 'Close other apps using the microphone, then retry.';
  }
  return 'No microphone detected. Check your audio input and retry.';
}
