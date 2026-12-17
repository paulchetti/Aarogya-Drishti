import 'fake-indexeddb/auto';
import {webcrypto} from 'node:crypto';
import {it,expect,vi,afterEach} from 'vitest';
import {inspectFrame,modelInput,relatedCards,screenOnDevice} from '../services/offlineOral';
import {readPendingPhoto} from '../services/offlinePhotoStore';
import {registerPatient,flushOfflineSyncQueue,getOfflineSyncQueue} from '../services/referralRoutingService';

const mock=vi.hoisted(()=>({userId:'staff-1',api:vi.fn()}));
vi.mock('../services/apiClient.js',()=>({
  apiRequest:mock.api,canPerformClinicalWrites:()=>true,
  getSessionVerificationStatus:()=>({status:'verified',userId:mock.userId}),
}));
afterEach(()=>{vi.unstubAllGlobals();localStorage.clear();mock.userId='staff-1';});

it('builds a dictionary draft without weights only after passing the quality gate',async()=>{
  vi.stubGlobal('crypto',webcrypto);
  vi.stubGlobal('Image',class {naturalWidth=400;naturalHeight=300;async decode(){}});
  const data=new Uint8ClampedArray(256*256*4).fill(110);
  const canvas={getContext:()=>({drawImage(){},getImageData:()=>({data})}),toDataURL:()=>'jpeg'};
  const create=vi.spyOn(document,'createElement').mockReturnValue(canvas);
  try {
    await expect(screenOnDevice('sample')).rejects.toThrow(/Low detail/);
    for(let i=0;i<data.length;i+=8) data[i]=200;
    const result=await screenOnDevice('sample',['ulcer'],'Example');
    expect(result.report).toMatchObject({status:'pending_clinician_review',history:'Example',symptoms:['ulcer'],model:'unavailable'});
    expect(result.report.cards).toEqual(expect.arrayContaining(['QA04','QA14']));
    expect(result.experimentalLabel).toBeNull();
  } finally { create.mockRestore(); }
});

it('rejects dark, overexposed and featureless images before inference',()=>{
  const frame=new Uint8ClampedArray(128*128*4);
  expect(inspectFrame(frame,128,128).issue).toMatch(/dark/);
  expect(inspectFrame(frame.fill(255),128,128).issue).toMatch(/glare/);
  expect(inspectFrame(frame.fill(110),128,128).issue).toMatch(/detail/);
  for(let i=0;i<frame.length;i+=8) frame[i]=200;
  expect(inspectFrame(frame,128,128).issue).toBe('');
  const x=modelInput(frame);
  expect(x[0]).toBeCloseTo((200/255-.485)/.229);
  expect(x[128*128]).toBeCloseTo((110/255-.456)/.224);
  expect(relatedCards(['ulcer','trismus']).map(c=>c.id)).toEqual(['QA04','QA06','QA14']);
});

it('queues the photo encrypted, sends only under the original account and clears after confirmation',async()=>{
  vi.stubGlobal('crypto',webcrypto);
  const online=value=>Object.defineProperty(navigator,'onLine',{configurable:true,value});
  localStorage.clear();
  online(false);
  const report={id:webcrypto.randomUUID(),status:'pending_clinician_review'};
  const photo={url:'data:image/jpeg;base64,AAAA',offlineReport:report};
  const form={name:'Synthetic',oralPhotos:[photo],consents:{imagingConsent:true}};
  await expect(registerPatient(form)).resolves.toEqual({pendingSync:true});
  expect(mock.api).not.toHaveBeenCalled();
  const [entry]=getOfflineSyncQueue();
  expect(JSON.stringify(entry)).not.toContain('Synthetic');
  expect(entry.body).toBeUndefined();
  expect(entry.photoKey).toBeTruthy();
  await expect(readPendingPhoto(entry.photoKey,'staff-2',entry.path)).rejects.toThrow();
  online(true);
  mock.userId='staff-2';
  await flushOfflineSyncQueue();
  expect(mock.api).not.toHaveBeenCalled();
  mock.userId='staff-1';
  mock.api.mockResolvedValueOnce({ok:true,data:{patient:form}});
  expect(await flushOfflineSyncQueue()).toMatchObject({flushed:1,remaining:0});
  expect(mock.api.mock.calls[0][1].body.oralPhotos).toEqual([photo]);
  expect(mock.api.mock.calls[0][1].body.aiAssessment).toBeNull();
  await expect(readPendingPhoto(entry.photoKey,'staff-1',entry.path)).rejects.toThrow(/missing/);
});
