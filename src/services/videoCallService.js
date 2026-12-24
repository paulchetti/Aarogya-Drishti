/**
 * Aarogya Drishti - Real WhatsApp-Style Video Call Directory, Hosting, Invitations & Signaling Service
 */
import { apiRequest } from './apiClient.js';

export async function fetchCallDirectory(query = '', patientId = '') {
  const params = new URLSearchParams();
  if (query) params.set('q',query);
  if (patientId) params.set('patientId',patientId);
  const qs = params.size ? '?' + params : '';
  const res = await apiRequest(`/calls/directory${qs}`);
  if (res.ok && res.data?.success) {
    return res.data.contacts || [];
  }
  return [];
}

export async function hostVideoCall({ patientId = null, patientName = null, roomCode = '' } = {}) {
  const res = await apiRequest('/calls/host', {
    method: 'POST',
    body: { patientId, patientName, roomCode },
  });
  if (res.ok && res.data?.success) {
    return res.data;
  }
  return {
    success: false,
    message: res.data?.message || (res.networkOffline ? 'Backend server unreachable. Ensure server is running.' : 'Could not start video call.'),
  };
}

export async function inviteParticipantToCall(callId, userId) {
  const res = await apiRequest(`/calls/${encodeURIComponent(callId)}/invite`, {
    method: 'POST',
    body: { userId },
  });
  if (res.ok && res.data?.success) {
    return res.data;
  }
  return {
    success: false,
    message: res.data?.message || 'Unable to send call invitation.',
  };
}

export async function fetchIncomingCallInvites() {
  const res = await apiRequest('/calls/invites/incoming');
  if (res.ok && res.data?.success) {
    return {
      incoming: res.data.incoming || [],
      ringingCount: res.data.ringingCount || 0,
    };
  }
  return { incoming: [], ringingCount: 0 };
}

export async function joinVideoCall({ roomCode = '', callId = '' } = {}) {
  const res = await apiRequest('/calls/join', {
    method: 'POST',
    body: { roomCode, callId },
  });
  if (res.ok && res.data?.success) {
    return res.data;
  }
  return {
    success: false,
    notInvited: Boolean(res.data?.notInvited || res.status === 403),
    message:
      res.data?.message ||
      (res.status === 403
        ? 'Access denied: Only participants invited by the host can join this call.'
        : 'Unable to join room.'),
  };
}

export async function respondToCallInvite(callId, action = 'accept') {
  const res = await apiRequest(`/calls/${encodeURIComponent(callId)}/respond`, {
    method: 'POST',
    body: { action },
  });
  if (res.ok && res.data?.success) {
    return res.data;
  }
  return {
    success: false,
    message: res.data?.message || 'Could not respond to call invitation.',
  };
}

export async function fetchLiveCallState(callId) {
  const res = await apiRequest(`/calls/${encodeURIComponent(callId)}`, { timeoutMs: 6000 });
  if (res.ok && res.data?.success) {
    return res.data;
  }
  if ([401, 403, 404].includes(res.status)) return { success: false, unavailable: true };
  return null;
}

export async function endOrLeaveVideoCall(callId) {
  if (!callId) return { success: true };
  const res = await apiRequest(`/calls/${encodeURIComponent(callId)}/end`, {
    method: 'POST',
  });
  return res.data || { success: res.ok };
}

