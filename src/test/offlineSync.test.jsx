import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';
import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const syncMocks = vi.hoisted(() => ({
  session: { status: 'verified', userId: 'patient-user-1' },
  apiRequest: vi.fn(),
}));

vi.mock('../services/apiClient.js', () => ({
  apiRequest: syncMocks.apiRequest,
  canPerformClinicalWrites: () => syncMocks.session.status === 'verified',
  getSessionVerificationStatus: () => ({ ...syncMocks.session }),
}));

import OfflineSyncStatus from '../components/common/OfflineSyncStatus.jsx';
import { LanguageProvider } from '../context/LanguageContext.jsx';
import {
  getAllPatients,
  cachePatientRecordFromServer,
  getOfflineSyncStatus,
  registerPatient,
} from '../services/referralRoutingService.js';

const queueKey = 'aarogya_offline_sync_queue_v1';

function renderStatus() {
  localStorage.setItem('aarogya_language', 'en');
  return render(
    <LanguageProvider>
      <OfflineSyncStatus />
    </LanguageProvider>
  );
}

function seedQueue(overrides = {}) {
  localStorage.setItem(
    queueKey,
    JSON.stringify([{
      path: '/patients/patient-1/appointments',
      body: { appointmentType: 'test-only' },
      queuedAt: new Date().toISOString(),
      userId: 'patient-user-1',
      attempts: 0,
      nextAttemptAt: 0,
      status: 'pending',
      ...overrides,
    }])
  );
}

describe('offline clinical action synchronization', () => {
  beforeEach(() => {
    localStorage.clear();
    window.dispatchEvent(new Event('aarogya_clear_patient_cache'));
    syncMocks.session.status = 'verified';
    syncMocks.session.userId = 'patient-user-1';
    syncMocks.apiRequest.mockReset();
    syncMocks.apiRequest.mockResolvedValue({ ok: true, status: 200, data: { success: true } });
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  it('shows pending, automatically syncs on the online event, then shows synced', async () => {
    seedQueue();
    renderStatus();
    expect(screen.getByRole('status')).toHaveTextContent('Sync pending: 1');

    act(() => window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(syncMocks.apiRequest).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(getOfflineSyncStatus()).toMatchObject({ status: 'synced', pending: 0, failed: 0 }));
    expect(screen.getByRole('status')).toHaveTextContent('All changes synced');
    expect(JSON.parse(localStorage.getItem(queueKey))).toEqual([]);
  });

  it('retains a rejected action and clearly reports failed status', async () => {
    seedQueue();
    syncMocks.apiRequest.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: { message: 'Invalid appointment' },
    });
    renderStatus();

    act(() => window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(getOfflineSyncStatus()).toMatchObject({ status: 'failed', pending: 0, failed: 1 }));
    expect(screen.getByRole('status')).toHaveTextContent('Sync failed: 1');
    expect(JSON.parse(localStorage.getItem(queueKey))[0]).toMatchObject({
      status: 'failed',
      lastError: 'Invalid appointment',
    });
  });

  it('does not repeat a non-idempotent write after an unconfirmed backup', async () => {
    seedQueue();
    syncMocks.apiRequest.mockResolvedValueOnce({ok:false, status:503, data:{code:'SAVE_UNCONFIRMED'}});
    renderStatus();
    act(() => window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Backup unconfirmed'));
    act(() => window.dispatchEvent(new Event('online')));
    expect(syncMocks.apiRequest).toHaveBeenCalledTimes(1);
    expect(getOfflineSyncStatus()).toMatchObject({failed:1,pending:0});
  });

  it('backs off after transient server errors instead of retrying on every online event', async () => {
    seedQueue();
    syncMocks.apiRequest.mockImplementationOnce(async () => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      return { ok: false, status: 503, data: { message: 'Unavailable' } };
    });
    renderStatus();

    act(() => window.dispatchEvent(new Event('online')));
    await waitFor(() => {
      const [item] = JSON.parse(localStorage.getItem(queueKey));
      expect(item.nextAttemptAt).toBeGreaterThan(Date.now());
    });

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    act(() => window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(syncMocks.apiRequest).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('status')).toHaveTextContent('Sync pending: 1');
  });

  it('does not send queued actions under a different or unverified session', async () => {
    seedQueue();
    syncMocks.session.status = 'unverified';
    await expect(import('../services/referralRoutingService.js').then(({ flushOfflineSyncQueue }) => flushOfflineSyncQueue()))
      .resolves.toMatchObject({ flushed: 0, remaining: 1 });
    expect(syncMocks.apiRequest).not.toHaveBeenCalled();

    syncMocks.session.status = 'verified';
    syncMocks.session.userId = 'different-user';
    await import('../services/referralRoutingService.js').then(({ flushOfflineSyncQueue }) => flushOfflineSyncQueue());
    expect(syncMocks.apiRequest).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(queueKey))[0].status).toBe('failed');
  });

  it('blocks local patient changes without verification and isolates demo records', () => {
    syncMocks.session.status = 'unverified';
    localStorage.setItem('aarogya_patients_db', JSON.stringify([{ id: 'real-patient-record' }]));
    expect(registerPatient({ name: 'Test only' })).toBeNull();
    expect(JSON.parse(localStorage.getItem('aarogya_patients_db'))).toEqual([{ id: 'real-patient-record' }]);

    syncMocks.session.status = 'demo';
    const demoPatients = getAllPatients();
    expect(demoPatients.length).toBeGreaterThan(0);
    expect(JSON.parse(localStorage.getItem('aarogya_patients_db'))).toEqual([{ id: 'real-patient-record' }]);
    expect(localStorage.getItem('aarogya_demo_patients_db')).not.toBeNull();
  });

  it('isolates cached clinical records by verified user', () => {
    const firstUserKey = 'aarogya_patients_db_v2:patient-user-1';
    cachePatientRecordFromServer({ id: 'first-user-record' });
    expect(localStorage.getItem(firstUserKey)).toBeNull();
    expect(getAllPatients()).toEqual([{ id: 'first-user-record' }]);

    syncMocks.session.userId = 'patient-user-2';
    expect(getAllPatients()).toEqual([]);
    window.dispatchEvent(new Event('aarogya_clear_patient_cache'));
    syncMocks.session.userId = 'patient-user-1';
    expect(getAllPatients()).toEqual([]);
    expect(localStorage.getItem('aarogya_patients_db')).toBeNull();
  });

  it('does not report a rejected registration as a saved patient', async () => {
    syncMocks.apiRequest.mockResolvedValueOnce({ ok: false, status: 403, data: { message: 'Wrong PHC' } });
    await expect(registerPatient({ name: 'Rejected' })).rejects.toThrow('Wrong PHC');
    expect(getAllPatients()).toEqual([]);
  });

  it('uses the confirmed server ID and preserves the selected PHC', async () => {
    const patient = { id: 'server-id', name: 'Test' };
    syncMocks.apiRequest.mockResolvedValueOnce({ ok: true, data: { patient } });
    expect(await registerPatient({ name: 'Test', mandal: 'Chintapalle', phcId: 'PHC-TAJANGI' })).toEqual(patient);
    expect(syncMocks.apiRequest.mock.calls[0][1].body.assignedPhc.id).toBe('PHC-TAJANGI');
    expect(getAllPatients()).toEqual([patient]);
  });

  it('queues a clinical change when the server has a transient error', async () => {
    syncMocks.apiRequest.mockResolvedValueOnce({
      ok: false,
      status: 503,
      data: { message: 'Service unavailable' },
    });

    vi.stubGlobal('crypto', webcrypto);
    expect(await registerPatient({ name: 'Retry test patient' })).toEqual({ pendingSync: true });

    vi.unstubAllGlobals();
    expect(localStorage.getItem(queueKey)).not.toContain('Retry test patient');
    expect(JSON.parse(localStorage.getItem(queueKey))).toEqual([
      expect.objectContaining({
        path: '/patients',
        userId: 'patient-user-1',
        status: 'pending',
      }),
    ]);
  });
});
