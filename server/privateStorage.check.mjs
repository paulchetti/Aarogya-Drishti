import test from 'node:test';
import assert from 'node:assert/strict';

test('private storage uses dedicated key, refuses other buckets and rejects public uploads', async t => {
  Object.assign(process.env, {
    SUPABASE_URL:'https://project.example.invalid',
    SUPABASE_SECRET_KEY:'sb_secret_synthetic',
    SUPABASE_STORAGE_BUCKET:'test-private',
  });
  const { uploadPrivateImage, downloadPrivateImage } = await import('./supabaseStorage.js');
  const bytes = Buffer.from('synthetic');
  const objectKey = 'synthetic/photo.png';
  let calls = 0;
  let isPublic = false;
  t.mock.method(globalThis,'fetch',async (url,opts) => {
    calls++;
    assert.equal(opts.headers.apikey,'sb_secret_synthetic');
    assert.equal(opts.headers.Authorization,undefined);
    assert.equal(opts.redirect,'error');
    const path = new URL(url).pathname;
    if (path === '/storage/v1/bucket/test-private') return Response.json({public:isPublic});
    if (opts.method === 'POST') {
      assert.equal(path,'/storage/v1/object/test-private/'+objectKey);
      assert.deepEqual(opts.body,bytes);
      assert.equal(opts.headers['x-upsert'],'false');
      return Response.json({});
    }
    assert.equal(path,'/storage/v1/object/authenticated/test-private/'+objectKey);
    return new Response(bytes);
  });
  const upload = () => uploadPrivateImage({objectKey,bytes,mimeType:'image/png'});
  const stored = await upload();
  assert.deepEqual(Buffer.from(await (await downloadPrivateImage(stored)).arrayBuffer()),bytes);
  assert.equal(await downloadPrivateImage({...stored,bucket:'outside'}),null);
  assert.equal(calls,3);
  isPublic = true;
  await assert.rejects(upload(),/Private image bucket/);
  assert.equal(calls,4);
});
