import React from 'react';
import {createRoot} from 'react-dom/client';
import {prepareOfflineModel, screenOnDevice} from './services/offlineOral';
import OfflineOralReport from './components/common/OfflineOralReport';

if (import.meta.env.MODE === 'offline' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/oral-sw.js').catch(()=>console.warn('Keep this tab open for offline use.'));
}

const sample = document.querySelector('#sample');
const state = document.querySelector('#state');
const run = document.querySelector('#run');
const output = createRoot(document.querySelector('#output'));
async function prepare() {
  const response = await fetch('/samples/sample_buccal.jpg');
  if (!response.ok) throw Error('Sample unavailable');
  sample.src = URL.createObjectURL(await response.blob());
  await Promise.all([sample.decode(), prepareOfflineModel()]);
  state.textContent = 'Offline model ready. Disconnect Wi-Fi and run the sample.';
  run.disabled = false;
}
run.onclick = async () => {
  run.disabled = true;
  state.textContent = 'Analyzing on this device…';
  try {
    const result = await screenOnDevice(sample.src,[]);
    output.render(<OfflineOralReport report={result.report} experimentalLabel={result.experimentalLabel}/>);
    state.textContent = 'On-device analysis complete. No upload performed.';
  } catch (error) {
    state.textContent = 'Analysis failed. '+error.message;
  } finally { run.disabled=false; }
};
prepare().catch(error => {state.textContent='Preparation failed. '+error.message;});
