import test from 'node:test';
import assert from 'node:assert/strict';

test('private storage uses dedicated key, refuses other buckets and rejects public uploads', async t => {
  Object.assign(process.env, {
    SUPABASE_URL:'https://project.example.invalid',
    SUPABASE_SECRET_KEY:'sb_secret_synthetic',
    SUPABASE_STORAGE_BUCKET:'test-private',
  });
  const { uploadPrivateImage, downloadPrivateImage } = await import('./supabaseStorage.js');
  const bytes = Buffer.from('89504e470d0a1a0a0001','hex');
  let readback = () => new Response(bytes,{headers:{'Content-Type':'image/png'}});
  let uploadSignal;
  const objectKey = 'synthetic/photo.png';
  let calls = 0;
  let isPublic = false;
  t.mock.method(globalThis,'fetch',async (url,opts) => {
    calls++;
    assert.equal(opts.headers.apikey,'sb_secret_synthetic');
    assert.equal(opts.headers.Authorization,undefined);
    assert.equal(opts.redirect,'error');
    assert.ok(opts.signal instanceof AbortSignal);
    const path = new URL(url).pathname;
    if (path === '/storage/v1/bucket/test-private') return Response.json({public:isPublic});
    if (opts.method === 'POST') {
      uploadSignal = opts.signal;
      assert.equal(path,'/storage/v1/object/test-private/'+objectKey);
      assert.deepEqual(opts.body,bytes);
      assert.equal(opts.headers['x-upsert'],'false');
      return Response.json({});
    }
    assert.equal(path,'/storage/v1/object/authenticated/test-private/'+objectKey);
    return readback(opts.signal);
  });
  const upload = () => uploadPrivateImage({objectKey,bytes,mimeType:'image/png'});
  const stored = await upload();
  assert.deepEqual(Buffer.from(await (await downloadPrivateImage(stored)).arrayBuffer()),bytes);
  assert.equal(await downloadPrivateImage({...stored,bucket:'outside'}),null);
  assert.equal(calls,5);
  isPublic = true;
  await assert.rejects(upload(),/Private image bucket/);
  await assert.rejects(downloadPrivateImage(stored),/Private image bucket/);
  assert.equal(calls,7);
  isPublic = false;
  for (const body of [bytes.subarray(0,9),Buffer.from('89504e470d0a1a0a0002','hex'), Buffer.concat([bytes,bytes])]) {
    readback = () => new Response(body,{headers:{'Content-Type':'image/png'}});
    await assert.rejects(upload(),/readback|expected size/);
  }
  for (const mime of ['image/jpeg','text/html','application/octet-stream','']) {
    readback = () => new Response(bytes,{headers:{'Content-Type':mime}});
    await assert.rejects(upload(),/MIME/);
    await assert.rejects(downloadPrivateImage(stored),/MIME/);
  }
  readback = () => new Response(null,{status:404});
  await assert.rejects(upload(),/readback/);
  readback = signal => {
    assert.equal(signal,uploadSignal);
    throw new DOMException('Timed out','TimeoutError');
  };
  await assert.rejects(upload(),{name:'TimeoutError'});
  await assert.rejects(uploadPrivateImage({objectKey,bytes:Buffer.from('bad'),mimeType:'image/png'}),/MIME/);
});
