import {inspectFrame} from './services/photoQuality';
import * as sdk from '@litert-lm/core';
import {checkModel,deviceCheck, installed, install, removeModel, prepareRuntime, loadEngine, describe, photoPixels} from './services/deviceMedGemma';
import {verifyDevice} from './services/verifyDevice';
const sampleUrl = '/samples/sample_buccal.jpg';

const el = id => document.getElementById(id);
const status = text => { el('status').textContent = text; };
const urls = __LITERT_URLS__;
let root, model, engine, task, preview;
function controls() {
  el('setup').hidden = Boolean(model);
  el('model').disabled = !root || !!task;
  el('install').disabled = !root || !!task || !el('model').files.length;
  el('remove').disabled = !root || !!task;
  el('load').disabled = !model || !!task || !!engine;
  el('sample').disabled = el('confirm').disabled = !!task;
  el('photo').disabled = !!task || !el('confirm').checked;
  el('stop').hidden = !task;
}
function clear() {
  if (preview) URL.revokeObjectURL(preview);
  preview = null;
  el('preview').removeAttribute('src');
  el('preview').hidden = true;
  el('photo').value = '';
  el('confirm').checked = false;
  el('quality').textContent = '';
  el('result').textContent = '';
  controls();
}
async function run(action) {
  if (task) return;
  task = new AbortController();
  controls();
  const start = performance.now();
  const timer = setInterval(() => {
    const seconds = Math.floor((performance.now()-start)/1000);
    el('elapsed').textContent = Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0');
  },1000);
  try { await action(task.signal); }
  catch (error) {
    status(task.signal.aborted ? 'Cancelled.' : error.name === 'QuotaExceededError'
      ? 'Insufficient storage. Free space and retry.' : error.message || 'Setup failed. Reload and retry.');
  } finally {
    clearInterval(timer);
    el('elapsed').textContent = '';
    task = null;
    controls();
  }
}
async function runtime(signal) {
  status('Preparing the local browser runtime...');
  if (import.meta.env.PROD) {
    await verifyDevice(import.meta.url);
    await prepareRuntime(urls,signal);
  }
}
el('model').onchange = el('confirm').onchange = controls;
el('stop').onclick = () => {
  task?.abort();
  status('Cancelling. The current GPU operation may need to finish first.');
};
el('clear').onclick = () => { task?.abort(); clear(); };
el('install').onclick = () => run(async signal => {
  const file = el('model').files[0];
  await checkModel(file);
  await runtime(signal);
  model = await install(root,file,p => status('Saving model on this device: '+p+'%'),signal);
  el('model').value = '';
  status('Model saved. Load it to check GPU compatibility.');
});
el('load').onclick = () => run(async signal => {
  await runtime(signal);
  status('Loading MedGemma into GPU memory. Keep this tab open...');
  engine = await loadEngine(sdk,model,new URL('.',new URL(urls[0],location.origin)).href,signal);
  if (signal.aborted) {
    await engine.close();
    engine = null;
    signal.throwIfAborted();
  }
  status('Model loaded. Try a sample before using research images.');
});
el('remove').onclick = () => run(async () => {
  if (!window.confirm('Remove the MedGemma model and runtime from this browser? The original download will remain.')) return;
  clear();
  await engine?.close();
  engine = model = null;
  await removeModel(root);
  status('Local browser copy removed.');
});
function analyze(file) {
  if (file && !el('confirm').checked) return;
  run(async signal => {
    clear();
    status('Checking photo quality...');
    const source = file || await (await fetch(sampleUrl,{signal})).blob();
    const image = await photoPixels(source);
    signal.throwIfAborted();
    preview = URL.createObjectURL(image);
    el('preview').src = preview;
    el('preview').hidden = false;
    const bitmap = await createImageBitmap(image);
    let quality;
    try {
      signal.throwIfAborted();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap,0,0,256,256);
      quality = inspectFrame(ctx.getImageData(0,0,256,256).data,256,256);
    } finally { bitmap.close(); }
    el('quality').textContent = 'Brightness ' + quality.brightness + '/255, glare ' + quality.glare +
      '%, detail score ' + quality.detail + '. ' + (quality.issue || 'Basic photo checks passed.');
    if (!engine || quality.issue) {
      status('Photo quality only. No medical assessment or MedGemma description.');
      return;
    }
    status('Describing this image on your device...');
    const fields = await describe(engine,image,signal);
    signal.throwIfAborted();
    el('result').textContent = Object.entries(fields)
      .filter(([,value])=>value!==null)
      .map(([key,value])=>key+' - '+value+'.').join(' ');
    status('Local description complete. Research use only.');
  });
}
el('sample').onclick = () => analyze();
el('photo').onchange = () => { if (el('photo').files[0]) analyze(el('photo').files[0]); };
window.addEventListener('pagehide', () => { task?.abort(); clear(); });
run(async () => {
  root = await deviceCheck();
  model = await installed(root);
  status(model ? 'Saved model found. Select Load model.' : 'WebGPU detected. Import your model to continue.');
  if (import.meta.env.DEV) el('info').textContent += ' Development mode requires the Vite server. Build for offline use.';
});

if (import.meta.env.PROD) {
  if (navigator.serviceWorker?.controller) navigator.serviceWorker.register('/oral-sw.js').catch(() => {});
  verifyDevice(import.meta.url).then(() => {
    el('storage').textContent = 'Offline photo check ready in this browser.';
  }).catch(error => { el('storage').textContent = error.message; });
} else el('storage').textContent = 'Development preview. Build the site for offline use.';
