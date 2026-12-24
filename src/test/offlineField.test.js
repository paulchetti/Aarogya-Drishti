import 'fake-indexeddb/auto';
import {webcrypto} from 'node:crypto';
import {it, expect, vi, beforeEach, afterEach} from 'vitest';
import {saveSummary, openSummary, removePendingPhoto, purgeExpiredSummaries} from '../services/offlinePhotoStore';
import {registerPatient, saveScreeningAssessment, getOfflineSyncQueue, flushOfflineSyncQueue, findReturningPatient, getAllPatients} from '../services/referralRoutingService';

const mock = vi.hoisted(() => ({api: vi.fn(), userId:'staff'}));
vi.mock('../services/apiClient.js', () => ({
  apiRequest: mock.api, canPerformClinicalWrites: () => true,
  getSessionVerificationStatus: () => ({status:'verified', userId:mock.userId}),
}));
const online = value => Object.defineProperty(navigator,'onLine',{configurable:true,value});
const patient = {id:'case-1',name:'Example',dob:'2001-01-01',contact:'1234567890',
  timeline:[{date:'2026-01-01',action:'Registered',details:'excluded'}]};
beforeEach(() => {
  mock.api.mockReset();
  mock.userId = 'staff';
  vi.stubGlobal('crypto', webcrypto);
  online(false);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  online(true);
});

it('limits offline summaries to selected fields and requires the code after logout', async () => {
  const code = await saveSummary(patient);
  await expect(openSummary('0'.repeat(32))).rejects.toThrow();
  const result = await openSummary(code);
  expect(result.events).toEqual([{date:'2026-01-01',action:'Registered'}]);
  expect(result.contact).toBeUndefined();
  await removePendingPhoto(result.id);
  await expect(openSummary(code)).rejects.toThrow();
});

it('expires summaries and purges unopened copies', async () => {
  const a = await saveSummary(patient);
  const b = await saveSummary(patient);
  vi.spyOn(Date,'now').mockReturnValue(Date.now()+86400001);
  await expect(openSummary(a)).rejects.toThrow(/Expired/);
  await purgeExpiredSummaries();
  await expect(openSummary(b)).rejects.toThrow(/Missing/);
});

it('queues without a photo, waits for the same account, then refreshes the local directory', async () => {
  expect(await registerPatient(patient)).toEqual({pendingSync:true});
  expect(JSON.stringify(getOfflineSyncQueue())).not.toContain(patient.name);
  online(true);
  mock.userId = 'other';
  await flushOfflineSyncQueue();
  expect(mock.api).not.toHaveBeenCalled();
  mock.userId = 'staff';
  mock.api.mockResolvedValueOnce({ok:true,data:{patient}});
  expect(await flushOfflineSyncQueue()).toMatchObject({flushed:1});
  expect(getAllPatients()).toEqual([patient]);
  online(false);
  expect(await findReturningPatient(patient)).toMatchObject({found:true,offline:true});
  mock.userId = 'other';
  expect(await findReturningPatient(patient)).toMatchObject({found:false});
  expect(mock.api).toHaveBeenCalledTimes(1);
});

it('confirms a queued manual photo only on the matching upload receipt', async () => {
  await saveScreeningAssessment(patient.id, {image:'data:image/jpeg;base64,/9j/2Q==', imagingConsent:true});
  expect(getOfflineSyncQueue()).toHaveLength(1);
  online(true);
  mock.api.mockImplementationOnce(async (path,{body}) => {
    expect(path).toBe('/patients/case-1/screening');
    return {ok:true,data:{patient:{id:patient.id,oralPhotos:[{submissionId:body.submissionId}]}}};
  });
  expect(await flushOfflineSyncQueue()).toMatchObject({flushed:1, remaining:0});
});

it('does not acknowledge another manual photo on the same patient', async () => {
  await saveScreeningAssessment(patient.id, {image:'data:image/jpeg;base64,/9j/2Q==', imagingConsent:true});
  online(true);
  mock.api.mockResolvedValueOnce({ok:true,data:{patient:{id:patient.id,oralPhotos:[{submissionId:'unrelated'}]}}});
  expect(await flushOfflineSyncQueue()).toMatchObject({flushed:0});
  expect(getOfflineSyncQueue()[0]).toMatchObject({status:'failed'});
});

it('keeps an unconfirmed upload for review', async () => {
  await registerPatient(patient);
  online(true);
  mock.api.mockResolvedValueOnce({ok:true,data:{success:true}});
  await flushOfflineSyncQueue();
  expect(getOfflineSyncQueue()[0]).toMatchObject({status:'failed'});
});
