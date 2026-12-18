import FieldResearch from './components/common/FieldResearch';
import SampleRules from './components/common/SampleRules';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {prepareOfflineModel, screenOnDevice} from './services/offlineOral';
import OfflineOralReport from './components/common/OfflineOralReport';

import {verifyDevice} from './services/verifyDevice';
import Review from './components/common/ResearchAnnotation';

const storage = document.querySelector('#storage');
async function verify() {
  if (import.meta.env.MODE !== 'offline') throw Error('Use the offline build for installation.');
  await verifyDevice(import.meta.url);
  storage.textContent = 'Offline files verified on this browser. Checking the sample…';
  await sampleReady;
  const result = await screenOnDevice(sample.src,[],'',{confirmed:true});
  if (!result.experimentalLabel) throw Error('Model self-test failed.');
  storage.textContent = 'Offline files and local inference verified. You can disconnect and reopen this page.';
}
const sample = document.querySelector('#sample');
const state = document.querySelector('#state');
const run = document.querySelector('#run');
const outputNode = document.querySelector('#output');
const output = createRoot(outputNode);
async function prepare() {
  const response = await fetch('/samples/sample_buccal.jpg');
  if (!response.ok) throw Error('Sample unavailable');
  sample.src = URL.createObjectURL(await response.blob());
  await Promise.all([sample.decode(), prepareOfflineModel()]);
  state.textContent = 'Model loaded in this tab. Check the offline status above before disconnecting.';
  if (typeof __ORAL_ASSETS__ !== 'undefined' && __ORAL_ASSETS__.field) {
    const container=document.createElement('div');
    const note=document.createElement('p');
    note.textContent='The bundled example is outside the camera model’s training distribution and may be rejected. To try another photo, use Local research review below.';
    outputNode.before(note,container);
    createRoot(container).render(<FieldResearch url={sample.src}/>);
  }
  run.disabled = false;
}
run.onclick = async () => {
  run.disabled = true;
  state.textContent = 'Analyzing on this device…';
  try {
    const result = await screenOnDevice(sample.src,[],'',{confirmed:true});
    output.render(<><OfflineOralReport vision={result.vision} sample report={result.report} experimentalLabel={result.experimentalLabel}/><div className="oral-synoptic"><SampleRules/></div></>);
    state.textContent = result.experimentalLabel ? 'On-device analysis complete. No upload performed.' : 'Photo checks only. Model inference failed.';
  } catch (error) {
    state.textContent = 'Analysis failed. '+error.message;
  } finally { run.disabled=false; }
};
const sampleReady = prepare();
sampleReady.catch(error => {state.textContent='Preparation failed. '+error.message;});
verify().catch(error => {storage.textContent='Offline readiness unconfirmed. '+error.message;});
createRoot(document.querySelector('#review')).render(<Review/>);
