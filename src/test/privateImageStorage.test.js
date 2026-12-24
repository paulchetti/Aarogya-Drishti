import { beforeEach, afterEach, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('SUPABASE_URL', 'https://test.invalid');
  vi.stubEnv('SUPABASE_SECRET_KEY', 'synthetic-key');
  vi.stubEnv('SUPABASE_STORAGE_BUCKET', 'screenings');
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

const sample = {objectKey:'test 1/photo.jpg', bytes:new Uint8Array([255,216,255,217]), mimeType:'image/jpeg'};

it('refuses to write patient bytes to an existing public bucket', async () => {
  const { uploadPrivateImage } = await import('../../server/supabaseStorage.js');
  fetch.mockResolvedValueOnce(Response.json({public:true}));
  await expect(uploadPrivateImage(sample)).rejects.toThrow('Private image bucket');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][1].body).toBeUndefined();
});

it('checks private permissions after bucket creation before uploading', async () => {
  const { uploadPrivateImage } = await import('../../server/supabaseStorage.js');
  fetch.mockResolvedValueOnce(new Response(null, {status:404}))
    .mockResolvedValueOnce(Response.json({name:'screenings'}))
    .mockResolvedValueOnce(Response.json({public:false}))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(new Response(sample.bytes,{headers:{'Content-Type':'image/jpeg'}}));
  await expect(uploadPrivateImage(sample)).resolves.toEqual({bucket:'screenings', objectKey:sample.objectKey});
  expect(JSON.parse(fetch.mock.calls[1][1].body).public).toBe(false);
  expect(fetch.mock.calls[3][0]).toBe('https://test.invalid/storage/v1/object/screenings/test%201/photo.jpg');
  expect(fetch.mock.calls[3][1]).toMatchObject({redirect:'error', body:sample.bytes});
  expect(fetch.mock.calls[4][0]).toBe('https://test.invalid/storage/v1/object/authenticated/screenings/test%201/photo.jpg');
});
