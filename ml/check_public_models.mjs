import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as ort from 'onnxruntime-web/wasm';

ort.env.wasm.numThreads = 1;
for (const [file, side, shape] of [
  ['bmi-study/mobile.onnx',224,[1,2]],
  ['bmi-study/efficient.onnx',224,[1,2]],
  ['tri-transfer-pilot/segment.onnx',128,[1,1,128,128]],
  ...(process.argv.includes('--full') ? [['tri-transfer/segment.onnx',128,[1,1,128,128]]] : []),
  ['mendeley-v2-research/binary-research.onnx',224,[1,2]],
  ['oraltri-research/segment-research.onnx',128,[1,1,128,128]],
]) {
  const session = await ort.InferenceSession.create(fs.readFileSync(new URL('./artifacts/'+file,import.meta.url)),{executionProviders:['wasm']});
  const input = new ort.Tensor('float32',new Float32Array(3*side*side),[1,3,side,side]);
  const outputs = await session.run({image:input});
  const values = Object.values(outputs);
  assert.equal(values.length,1);
  assert.deepEqual(values[0].dims,shape);
  assert.ok(values[0].data.every(Number.isFinite));
  console.log(file, 'WASM tensor check passed',shape);
  await session.release();
}
