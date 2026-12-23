import {deviceCheck, installed, loadEngine, prepareRuntime, describe, photoPixels} from './deviceMedGemma';
import {guideLines, selectGuideLine} from './guideHighlight';
import {parseVisualFields} from './visualFields';

// Only the app served by the local desktop engine may call its API. A hosted
// web page never probes the user's loopback interface or transmits the photo.
export const desktopVision = globalThis.location?.origin === 'http://127.0.0.1:8765';

export async function screeningModel() {
  if (desktopVision) {
    const response = await fetch('/status',{cache:'no-store'});
    if (!response.ok || !(await response.json()).ready) throw Error('Local model is starting. Recheck in a moment.');
    return null;
  }
  const file = await installed(await deviceCheck());
  if (!file) throw Error('MedGemma is not installed in this browser.');
  return file;
}

// Only the weights are shared. Each image gets its own conversation.
export function createScreeningRunner() {
  let engine, timer, busy = false;
  let closing = Promise.resolve();

  function release() {
    if (!engine) return;
    closing = engine.close().catch(() => {});
    engine = null;
  }

  return async function run(image, signal, progress, guideAnswer) {
    if (busy) throw Error('Previous request still finishing.');
    clearTimeout(timer);
    busy = true;
    try {
      await closing;
      signal.throwIfAborted();
      const file = await screeningModel();
      signal.throwIfAborted();
      if (desktopVision) {
        if (guideAnswer !== undefined) throw Error('Guide highlighting requires a browser model.');
        if (!image?.startsWith('data:image/jpeg;base64,')) throw Error('Run the photo check again.');
        progress('describing');
        const response = await fetch('/review', {
          method:'POST', signal, cache:'no-store', redirect:'error', credentials:'omit',
          headers:{'Content-Type':'image/jpeg','X-Deidentified':'yes'},
          body:Uint8Array.from(atob(image.split(',')[1]),c=>c.charCodeAt(0)),
        });
        if (response.status === 409) throw Error('Previous request still finishing.');
        if (!response.ok) throw Error('Local output withheld.');
        const data = await response.json();
        const fields = parseVisualFields(data.fields);
        if (data.researchOnly !== true || !fields || !['accepted','uncertain'].includes(data.gate)) {
          throw Error('Local output withheld.');
        }
        const showRegion = data.gate==='accepted' && fields.Framing==='complete' && fields.Finding==='visible';
        return {...fields,gate:data.gate,pilot:data.pilot?.research_only===true ? data.pilot : null,previewRegion:showRegion ? data.region : null};
      }
      let photo;
      if (guideAnswer !== undefined) {
        if (!guideLines(guideAnswer)) throw Error('Unsupported guide topic.');
      } else {
        if (!image?.startsWith('data:image/jpeg;base64,')) throw Error('Run the device photo check again.');
        const bytes = Uint8Array.from(atob(image.split(',')[1]), c => c.charCodeAt(0));
        photo = await photoPixels(new Blob([bytes], {type:'image/jpeg'}),512);
      }
      signal.throwIfAborted();
      if (!engine) {
        const urls = __LITERT_URLS__;
        if (import.meta.env.PROD && guideAnswer !== undefined) {
          const cache = await caches.open('aarogya-medgemma-runtime');
          for (const url of urls) if (!await cache.match(url)) throw Error('Runtime unavailable');
        } else if (import.meta.env.PROD) await prepareRuntime(urls,signal);
        const sdk = await import('@litert-lm/core');
        signal.throwIfAborted();
        engine = await loadEngine(sdk,file,new URL('.',new URL(urls[0],location.origin)).href,signal);
      }
      signal.throwIfAborted();
      if (guideAnswer !== undefined) return await selectGuideLine(engine,guideAnswer,signal);
      progress('describing');
      return await describe(engine,photo,signal,128);
    } catch (error) {
      if (!signal.aborted && !error.message?.includes('withheld')) release();
      throw error;
    } finally {
      busy = false;
      if (engine) timer = setTimeout(release,120000);
    }
  };
}

export const runScreeningDescription = createScreeningRunner();

export function runGuideHighlight(answer, signal) {
  return runScreeningDescription(null, signal, null, answer);
}
