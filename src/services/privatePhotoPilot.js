// The trained classifier is never hosted. Accept only the locally evaluated
// export, and release its inference session when the image has been scored.
const fingerprint = 'dbe00a32f465daee2632c8014cbeb3b42ec40315973c38813a95c8d8d19361c1';

export async function evaluatePrivatePhoto(file, source) {
  if (file?.size !== 3723437) throw Error('Choose Aarogya-photo-pilot.onnx.');
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const hash = Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2,'0')).join('');
  if (hash !== fingerprint) throw Error('The selected model does not match this pilot.');
  if (!source.startsWith('data:image/jpeg;base64,')) throw Error('Run the local photo check first.');
  const photo = new Image();
  photo.src = source;
  await photo.decode();
  const canvas = document.createElement('canvas');
  const size = 224;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#727272';
  ctx.fillRect(0,0,size,size);
  const ratio = size / Math.max(photo.width,photo.height);
  const w = Math.round(photo.width*ratio);
  const h = Math.round(photo.height*ratio);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo,Math.floor((size-w)/2),Math.floor((size-h)/2),w,h);
  const pixels = ctx.getImageData(0,0,size,size).data;
  const n = size*size;
  const data = new Float32Array(3*n);
  const mean = [.485,.456,.406], std = [.229,.224,.225];
  for(let c=0;c<3;c++) for(let i=0;i<n;i++) {
    data[c*n+i]=(pixels[4*i+c]/255-mean[c])/std[c];
  }
  const ort = await import('onnxruntime-web/wasm');
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  const session = await ort.InferenceSession.create(new Uint8Array(buffer),{executionProviders:['wasm']});
  try {
    const result = await session.run({photo:new ort.Tensor('float32',data,[1,3,size,size])});
    const margin = result.margin.data[0];
    if (!Number.isFinite(margin)) throw Error('No output.');
    return margin >= 0 ? 'OPMD / cancer training group' : 'Normal / variation training group';
  } finally {
    await session.release();
  }
}
