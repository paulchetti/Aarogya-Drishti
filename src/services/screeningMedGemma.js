import {deviceCheck, installed, loadEngine, prepareRuntime, describe, photoPixels} from './deviceMedGemma';

export async function screeningModel() {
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

  return async function run(image, signal, progress) {
    if (busy) throw Error('Previous request still finishing.');
    clearTimeout(timer);
    busy = true;
    try {
      await closing;
      signal.throwIfAborted();
      const file = await screeningModel();
      signal.throwIfAborted();
      if (!image?.startsWith('data:image/jpeg;base64,')) throw Error('Run the device photo check again.');
      const bytes = Uint8Array.from(atob(image.split(',')[1]), c => c.charCodeAt(0));
      const photo = await photoPixels(new Blob([bytes], {type:'image/jpeg'}),512);
      signal.throwIfAborted();
      if (!engine) {
        const urls = __LITERT_URLS__;
        if (import.meta.env.PROD) await prepareRuntime(urls,signal);
        const sdk = await import('@litert-lm/core');
        signal.throwIfAborted();
        engine = await loadEngine(sdk,file,new URL('.',new URL(urls[0],location.origin)).href,signal);
      }
      signal.throwIfAborted();
      progress('describing');
      return await describe(engine,photo,signal,24);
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
