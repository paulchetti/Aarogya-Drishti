import {inspectFrame} from './photoQuality';
import { researchTools as research } from './clinicalAiPolicy';
import {measureAppearance} from './oralReview';
export {inspectFrame};
import {runVision, regionPreview} from '../../shared/oralVision.js';
import { dictionary } from '../../aarogya-drishti-ai/src/dictionary.ts';

// Keep photo quality checks and manual drafts separate from the research classifier.
const assets = !research || typeof __ORAL_ASSETS__ === 'undefined' ? null : __ORAL_ASSETS__;
export const hasOfflineModel = Boolean(assets);
let ready;
export function prepareOfflineModel() {
  if (!assets) return Promise.reject(Error('Offline model not packaged.'));
  if (!ready) {
    ready = (async () => {
      const load = async url => {
        const response = await fetch(url, {cache:'force-cache'});
        if (!response.ok) throw Error('Missing offline resource');
        return new Uint8Array(await response.arrayBuffer());
      };
      const [ort, wasm, model] = await Promise.all([
        import('onnxruntime-web/wasm'), assets.wasm ? load(assets.wasm) : null, load(assets.model),
      ]);
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      if (wasm) ort.env.wasm.wasmBinary = wasm;
      const session = await ort.InferenceSession.create(model, {executionProviders:['wasm']});
      const sessions = {classifier:Promise.resolve(session)};
      const getSession = name => {
        if (!sessions[name]) {
          sessions[name] = load(assets[name]).then(bytes=>ort.InferenceSession.create(bytes,{executionProviders:['wasm']}))
            .catch(err=>{delete sessions[name];throw err;});
        }
        return sessions[name];
      };
      return { ort, session, getSession };
    })().catch(error => { ready = null; throw error; });
  }
  return ready;
}

export function modelInput(rgba) {
  const n=128*128;
  const data=new Float32Array(3*n);
  const mean=[.485,.456,.406], std=[.229,.224,.225];
  for(let i=0;i<n;i++) for(let c=0;c<3;c++) {
    data[c*n+i]=(rgba[4*i+c]/255-mean[c])/std[c];
  }
  return data;
}

export function relatedCards(symptoms=[]) {
  const ids = new Set(['QA14']);
  const mapping = {ulcer:'QA04',white_patch:'QA05',red_patch:'QA05',trismus:'QA06',neckLump:'QA09',swallowingDifficulty:'QA10'};
  for(const symptom of symptoms) if(Object.hasOwn(mapping,symptom)) ids.add(mapping[symptom]);
  return dictionary.qa_knowledge_base.filter(card=>ids.has(card.id));
}

export async function screenOnDevice(source, symptoms = [], history = '', {confirmed=false,outline=[],reportedSite}={}) {
  if (!research) throw Error('On-device research is disabled.');
  const photo = new Image();
  photo.src = source;
  await photo.decode();
  if (Math.min(photo.naturalWidth,photo.naturalHeight)<128) throw Error('Image too small. Retake a closer photo.');
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const pixels = size => {
    canvas.width=canvas.height=size;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(photo,0,0,size,size);
    return ctx.getImageData(0,0,size,size).data;
  };
  const quality={...inspectFrame(pixels(256),256,256),width:photo.naturalWidth,height:photo.naturalHeight};
  if (quality.issue) throw Error(quality.issue+' Retake the photo.');
  const rgba=pixels(128);
  let tensor;
  const vision=await runVision({
    rgba,confirmed,outline,hasGate:Boolean(assets?.gate),hasMapper:Boolean(assets?.mapper),
    labels:assets?.labels || [],
    async run(name){
      const {ort,getSession}=await prepareOfflineModel();
      tensor ??= new ort.Tensor('float32',modelInput(rgba),[1,3,128,128]);
      return (await getSession(name)).run({image:tensor});
    }
  });
  const experimentalLabel=vision.label;
  vision.previewRegion = regionPreview(vision, outline);
  // Descriptive pixel values need no assertion about the subject of the photo.
  const traced = vision.maskSource==='manual' && vision.mask;
  const appearance = (traced && measureAppearance(rgba,traced)) || measureAppearance(rgba);
  // Keep unvalidated output out of the record and any automated routing.
  const report={
    id:crypto.randomUUID(), status:'pending_clinician_review', createdAt:new Date().toISOString(),
    model:experimentalLabel ? assets.model.split('/').pop() : 'unavailable',
    dictionaryVersion:dictionary.version, history, symptoms,
    ...(appearance ? {appearance} : {}),
    ...(vision.previewRegion?.source==='manual' ? {region:vision.previewRegion} : {}),
    ...(confirmed && ['manual','model accepted'].includes(vision.oral) &&
      dictionary.sub_sites.some(s=>s.id===reportedSite) ? {reportedSite} : {}),
    cards:relatedCards(symptoms).map(card=>card.id), quality,
  };
  const ratio=Math.min(1,1280/Math.max(photo.naturalWidth,photo.naturalHeight));
  canvas.width=Math.round(photo.naturalWidth*ratio);
  canvas.height=Math.round(photo.naturalHeight*ratio);
  ctx.drawImage(photo,0,0,canvas.width,canvas.height);
  return { report, vision, experimentalLabel, image:canvas.toDataURL('image/jpeg',0.9) };
}
