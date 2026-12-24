/**
 * Aarogya Drishti - Unified End-to-End Backend Workflow Service
 * Connects all ANM, Citizen, PHC, Specialist, District Admin, and System Admin workflows to SQLite.
 */

import {
  apiRequest,
  resolveMediaUrl,
  getAuthToken,
  canAccessProtectedClinicalData,
  invalidateSessionVerification,
} from './apiClient.js';
import { cachePatientRecordFromServer } from './referralRoutingService.js';

export function exportRowsToCsv(filename, headers, rows) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const escapeCell = (val) => {
    const s = String(val === null || val === undefined ? '' : val);
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];
  const blob = new Blob([csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

/* ==========================================================================
   NOTIFICATIONS
   ========================================================================== */

export async function fetchNotifications() {
  const res = await apiRequest('/workflow/notifications');
  if (res.ok && res.data?.success) {
    return {
      unreadCount: res.data.unreadCount || 0,
      notifications: res.data.notifications || [],
    };
  }
  return { unreadCount: 0, notifications: [] };
}

export async function markNotificationsRead({ id = null, all = false } = {}) {
  const res = await apiRequest('/workflow/notifications/read', {
    method: 'PATCH',
    body: all ? { all: true } : { id },
  });
  return res.ok && res.data?.success;
}

/* ==========================================================================
   FOLLOW-UPS
   ========================================================================== */

export async function fetchFollowups() {
  const res = await apiRequest('/workflow/followups');
  return res.ok && res.data?.success ? res.data.followups || [] : [];
}

export async function createFollowup(payload) {
  const res = await apiRequest('/workflow/followups', { method: 'POST', body: payload });
  return res.ok && res.data?.success ? res.data.followup : null;
}

export async function updateFollowupStatus(id, payload) {
  const res = await apiRequest(`/workflow/followups/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  });
  return res.ok && res.data?.success ? res.data : null;
}

/* ==========================================================================
   LAB ORDERS & PROVIDER FEEDBACK
   ========================================================================== */

export async function fetchLabOrders() {
  const res = await apiRequest('/workflow/lab-orders');
  return res.ok && res.data?.success ? res.data.labOrders || [] : [];
}

export async function fetchDiagnosticLabOrders() {
  const res = await apiRequest('/workflow/lab-orders');
  if (res.ok && res.data?.success) {
    return { success: true, labOrders: res.data.labOrders || [] };
  }
  return {
    success: false,
    message: res.data?.message || res.errorMessage || 'Diagnostic test requests could not be loaded.',
  };
}

export async function createLabOrder(payload) {
  const res = await apiRequest('/workflow/lab-orders', { method: 'POST', body: payload });
  return res.ok && res.data?.success
    ? res.data
    : {
        success: false,
        message: res.data?.message || res.errorMessage || 'The diagnostic test order could not be saved.',
      };
}

export async function uploadDiagnosticLabReport(labOrderId, payload) {
  const res = await apiRequest(`/workflow/lab-orders/${encodeURIComponent(labOrderId)}/report`, {
    method: 'POST',
    body: payload,
  });
  if (res.ok && res.data?.success) return res.data;
  return {
    success: false,
    message: res.data?.message || res.errorMessage || 'The diagnostic report could not be saved.',
  };
}

export async function updateLabOrderStatus(id, payload) {
  const res = await apiRequest(`/workflow/lab-orders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  });
  return res.ok && res.data?.success ? res.data : null;
}

export async function fetchProviderFeedback() {
  const res = await apiRequest('/workflow/feedback');
  return res.ok && res.data?.success ? res.data.feedback || [] : [];
}

export async function sendProviderFeedback(payload) {
  const res = await apiRequest('/workflow/feedback', { method: 'POST', body: payload });
  return res.ok && res.data?.success ? res.data.feedbackItem : null;
}

/* ==========================================================================
   PRESCRIPTIONS & REFILLS
   ========================================================================== */

export async function fetchPrescriptions(patientId = '') {
  const qs = patientId ? `?patientId=${encodeURIComponent(patientId)}` : '';
  const res = await apiRequest(`/workflow/prescriptions${qs}`);
  return res.ok && res.data?.success ? res.data.prescriptions || [] : [];
}

export async function createPrescription(payload) {
  const res = await apiRequest('/workflow/prescriptions', { method: 'POST', body: payload });
  return res.ok && res.data?.success ? res.data.prescription : null;
}

export async function submitMedicationEvent(id, payload) {
  const route = payload.action === 'request' ? 'refill' : 'events';
  const res = await apiRequest(`/workflow/prescriptions/${encodeURIComponent(id)}/${route}`, {
    method: 'POST', body: payload,
  });
  if (!res.ok || !res.data?.success) throw new Error(res.data?.message || 'Unable to confirm this action. Refresh the order before retrying.');
  return res.data;
}

/* ==========================================================================
   EHR DOCUMENTS & CLINICAL QUESTIONNAIRES
   ========================================================================== */

export async function fetchEhrDocuments(patientId = '') {
  const qs = patientId ? `?patientId=${encodeURIComponent(patientId)}` : '';
  const res = await apiRequest(`/workflow/documents${qs}`);
  return res.ok && res.data?.success ? res.data.documents || [] : [];
}

export async function uploadEhrDocument(payload) {
  const res = await apiRequest('/workflow/documents', { method: 'POST', body: payload });
  return res.ok && res.data?.success ? res.data.document : null;
}

export async function downloadEhrDocument(doc) {
  if (typeof window === 'undefined' || !canAccessProtectedClinicalData()) return false;
  const token = getAuthToken();
  const url = resolveMediaUrl(`/api/workflow/documents/${encodeURIComponent(doc.id)}/download`);
  const resp = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (resp.status === 401) {
    invalidateSessionVerification();
    return false;
  }
  if (!resp.ok) return false;
  const blob = await resp.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = doc.fileName || `${doc.id}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(objUrl);
  return true;
}

export async function fetchQuestionnaires(patientId = '') {
  const qs = patientId ? `?patientId=${encodeURIComponent(patientId)}` : '';
  const res = await apiRequest(`/workflow/questionnaires${qs}`);
  return res.ok && res.data?.success ? res.data.questionnaires || [] : [];
}

export async function submitClinicalQuestionnaire(payload) {
  const res = await apiRequest('/workflow/questionnaires', { method: 'POST', body: payload });
  return res.ok && res.data?.success ? res.data : null;
}

/* ==========================================================================
   CLINICIAN SCHEDULES, BOOKINGS & ON-CALL TOGGLE
   ========================================================================== */

export async function fetchSchedules() {
  const res = await apiRequest('/workflow/schedules');
  if (res.ok && res.data?.success) {
    return { onCall: Boolean(res.data.onCall), slots: res.data.slots || [] };
  }
  return { onCall: true, slots: [] };
}

export async function createClinicianSlot(payload) {
  const res = await apiRequest('/workflow/schedules', { method: 'POST', body: payload });
  return res.ok && res.data?.success ? res.data.slot : null;
}

export async function bookConsultationSlot(payload) {
  const res = await apiRequest('/workflow/schedules/book', { method: 'POST', body: payload });
  if (res.ok && res.data?.success) {
    if (res.data.patient) cachePatientRecordFromServer(res.data.patient);
    return res.data;
  }
  return {
        success: false,
        message: res.data?.message || res.errorMessage || 'The appointment could not be saved. Please try again.',
        status: res.status,
  };
}

export async function savePatientClinicalNote(patientId, payload) {
  const res = await apiRequest(`/patients/${encodeURIComponent(patientId)}/notes`, {
    method: 'POST',
    body: payload,
  });
  if (res.ok && res.data?.success) {
    if (res.data.patient) cachePatientRecordFromServer(res.data.patient);
    return res.data;
  }
  return {
    success: false,
    message: res.data?.message || res.errorMessage || 'The clinical observation could not be saved.',
  };
}

export async function requestPatientUpdate(patientId, payload) {
  const res = await apiRequest(`/patients/${encodeURIComponent(patientId)}/update-requests`, {
    method: 'POST',
    body: payload,
  });
  if (res.ok && res.data?.success) {
    if (res.data.patient) cachePatientRecordFromServer(res.data.patient);
    return res.data;
  }
  return {
    success: false,
    message: res.data?.message || res.errorMessage || 'The patient update request could not be sent.',
  };
}

export async function respondToPatientUpdate(patientId, requestId, response) {
  const res = await apiRequest(
    `/patients/${encodeURIComponent(patientId)}/update-requests/${encodeURIComponent(requestId)}/respond`,
    { method: 'POST', body: { response } }
  );
  if (res.ok && res.data?.success) {
    if (res.data.patient) cachePatientRecordFromServer(res.data.patient);
    return res.data;
  }
  return {
    success: false,
    message: res.data?.message || res.errorMessage || 'Your update could not be submitted.',
  };
}

export async function updateSpecialistOnCall(active) {
  const res = await apiRequest('/workflow/schedules/on-call', {
    method: 'PATCH',
    body: { active: Boolean(active) },
  });
  return res.ok && res.data?.success ? Boolean(res.data.onCall) : null;
}

/* ==========================================================================
   ANM FIELD REGISTERS & STOCK
   ========================================================================== */

export async function fetchAnmSummary() {
  const res = await apiRequest('/workflow/anm/summary');
  return res.ok && res.data?.success ? res.data.summary : null;
}

export async function fetchAnmFamilies() {
  const res = await apiRequest('/workflow/anm/families');
  return res.ok && res.data?.success ? res.data.families || [] : [];
}

export async function createAnmFamily(payload) {
  const res = await apiRequest('/workflow/anm/families', { method: 'POST', body: payload });
  return res.ok && res.data?.success ? res.data : null;
}

export async function fetchNcdScreenings() {
  const res = await apiRequest('/workflow/anm/ncd-screenings');
  return res.ok && res.data?.success ? res.data.screenings || [] : [];
}

export async function createNcdScreening(payload) {
  const res = await apiRequest('/workflow/anm/ncd-screenings', { method: 'POST', body: payload });
  return res.ok && res.data?.success ? res.data.screening : null;
}

export async function fetchMaternalChildRecords() {
  const res = await apiRequest('/workflow/anm/maternal-child');
  return res.ok && res.data?.success ? res.data.records || [] : [];
}

export async function updateMaternalChildRecord(id, payload) {
  const res = await apiRequest(`/workflow/anm/maternal-child/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  });
  return res.ok && res.data?.success ? res.data : null;
}

export async function fetchInventoryStock() {
  const res = await apiRequest('/workflow/inventory/stock');
  return res.ok && res.data?.success
    ? { stock: res.data.stock || [], indents: res.data.indents || [] }
    : { stock: [], indents: [] };
}

export async function submitStockIndent(payload) {
  const res = await apiRequest('/workflow/inventory/indents', { method: 'POST', body: payload });
  return res.ok && res.data?.success ? res.data : null;
}

/* ==========================================================================
   DISTRICT ADMIN SUPPLY, KIT TRANSFERS & DBT
   ========================================================================== */

export async function fetchDistrictOverview() {
  const res = await apiRequest('/workflow/district/overview');
  return res.ok && res.data?.success ? res.data : { mandals: [], transfers: [], payouts: [] };
}

export async function transferDistrictKits(payload) {
  const res = await apiRequest('/workflow/district/kit-transfers', { method: 'POST', body: payload });
  return res.ok && res.data?.success ? res.data : { success: false, message: res.data?.message || 'Transfer failed' };
}

export async function disburseWorkerDbt(payoutId) {
  const res = await apiRequest('/workflow/district/dbt-disburse', {
    method: 'POST',
    body: { payoutId },
  });
  return res.ok && res.data?.success ? res.data : null;
}

/* ==========================================================================
   PORTAL SETTINGS, SYSTEM ADMIN DIAGNOSTICS & AI CHAT
   ========================================================================== */

export async function fetchUserSettings() {
  const res = await apiRequest('/workflow/settings');
  return res.ok && res.data?.success ? res.data.settings : null;
}

export async function saveUserSettings(settings) {
  const res = await apiRequest('/workflow/settings', { method: 'PUT', body: settings });
  return res.ok && res.data?.success ? res.data.settings : null;
}

export async function fetchSystemState() {
  const res = await apiRequest('/admin/system-state');
  return res.ok && res.data?.success ? res.data : null;
}

export async function createSystemBackup() {
  const res = await apiRequest('/admin/backups', { method: 'POST' });
  return res.ok && res.data?.success ? res.data.backup : null;
}

export async function runSystemBenchmark() {
  const res = await apiRequest('/admin/ai-benchmark', { method: 'POST' });
  return res.ok && res.data?.success ? res.data.benchmark : null;
}

export async function fetchAiChatHistory(patientId = '') {
  const qs = patientId ? `?patientId=${encodeURIComponent(patientId)}` : '';
  const res = await apiRequest(`/ai/chat${qs}`);
  return res.ok && res.data?.success ? res.data.messages || [] : [];
}

export async function sendAiChatMessage({ message, patientContext = null, language = 'en' }) {
  const res = await apiRequest('/ai/chat', {
    method: 'POST',
    body: { message, patientContext, language },
  });
  return res.ok && res.data?.success ? res.data : null;
}

export async function fetchClinicalChat({ channel = '', patientId = '' } = {}) {
  const params = new URLSearchParams();
  if (channel) params.set('channel', channel);
  if (patientId) params.set('patientId', patientId);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiRequest(`/workflow/chat${qs}`, { timeoutMs: 10000 });
  if (!res.ok || !res.data?.success || !Array.isArray(res.data.messages)) {
    throw Object.assign(new Error(res.data?.message || 'Unable to refresh clinical chat.'), { status: res.status });
  }
  return res.data.messages;
}

export async function sendClinicalChatMessage({
  requestId,
  channel = 'phc_doctor',
  patientId = '',
  patientName = '',
  recipientId = '',
  recipientRole = 'all',
  recipientName = '',
  message = '',
}) {
  const res = await apiRequest('/workflow/chat', {
    method: 'POST',
    timeoutMs: 10000,
    body: { requestId, channel, patientId, patientName, recipientId, recipientRole, recipientName, message },
  });
  if (res.ok && res.data?.success) return res.data;
  return {
    success: false,
    message: res.data?.message || res.errorMessage || 'Unable to send chat message.',
  };
}
