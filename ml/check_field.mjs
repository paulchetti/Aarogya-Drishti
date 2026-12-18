import * as ort from 'onnxruntime-web/wasm';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {inspectFrame,modelInput} from '../src/services/offlineOral.js';
import {inspectResearch} from '../shared/fieldResearch.js';
import assert from 'node:assert/strict';
ort.env.wasm.numThreads=1;
const sessions={};
for(const [name,file] of Object.entries({field:'field-multi/field-research.onnx',segment:'tri-transfer/segment.onnx'})){
  sessions[name]=await ort.InferenceSession.create(readFileSync(new URL('./artifacts/'+file,import.meta.url)),{executionProviders:['wasm']});
}
const run=async (name,data)=>{
  const output=await sessions[name].run({image:new ort.Tensor('float32',data,[1,3,128,128])});
  if(name==='field') assert.deepEqual(output.subtype.dims,[1,3]);
  return output;
};
for(const photo of ['buccal','tongue','normal']){
  const get=n=>execFileSync('python',['-c',`from PIL import Image;import sys;sys.stdout.buffer.write(Image.open("public/samples/sample_${photo}.jpg").convert("RGBA").resize((${n},${n})).tobytes())`],{maxBuffer:1000000});
  const quality=inspectFrame(get(256),256,256);
  const result=quality.issue?null:await inspectResearch(modelInput(get(128)),run);
  console.log(photo,quality.issue,result?.accepted,result?.view,Boolean(result?.mask));
}
const heldOut=execFileSync('python',['-c',`import numpy as np,sys
from PIL import Image
d=np.load('data/oral-screening/processed/field-multi.npz')
i=np.flatnonzero((d['src']=='code') & (d['split']=='test'))[0]
sys.stdout.buffer.write(Image.fromarray(d['x'][i]).convert('RGBA').tobytes())`]);
const result=await inspectResearch(modelInput(heldOut),run);
assert.ok(result.accepted);
console.log('Held out',result.view,Boolean(result.mask));
for(const session of Object.values(sessions))await session.release();
