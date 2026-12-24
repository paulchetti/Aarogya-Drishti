// Disposable Docker check only. Never present these research outputs to patients.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ort from 'onnxruntime-web/wasm';
ort.env.wasm.numThreads = 1;
const session = await ort.InferenceSession.create(new Uint8Array(readFileSync('/research.onnx')), {executionProviders:['wasm']});
try {
  const input = new Float32Array(3*128*128);
  for (let i=0;i<input.length;i++) input[i]=Math.sin(i/128);
  const output = await session.run({[session.inputNames[0]]:new ort.Tensor('float32',input,[1,3,128,128])});
  const scores = output[session.outputNames[0]].data;
  assert.equal(scores.length, 4);
  assert.ok(scores.every(Number.isFinite));
  console.log('Research ONNX ran on synthetic input. No clinical validation.');
} finally { await session.release(); }
