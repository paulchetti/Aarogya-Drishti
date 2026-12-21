export const MODEL = 'medgemma-2-e4b-it.litertlm';
export const SIZE = 4692606976;
const CACHE = 'aarogya-medgemma-runtime';

export async function checkModel(file) {
  if (file.size !== SIZE || await file.slice(0,8).text() !== 'LITERTLM') {
    throw Error('Choose the standard 4.69 GB MedGemma 2 E4B LiteRT-LM file.');
  }
}

export async function deviceCheck() {
  if (!globalThis.isSecureContext) throw Error('Open this page over HTTPS or localhost.');
  if (!navigator.storage?.getDirectory || !globalThis.caches) throw Error('Private file storage is unavailable in this browser.');
  if (!await navigator.gpu?.requestAdapter()) throw Error('No WebGPU adapter available. Try a supported browser with hardware acceleration enabled.');
  return navigator.storage.getDirectory();
}

export async function installed(root) {
  try {
    const file = await (await root.getFileHandle(MODEL)).getFile();
    if (!file.size) return null;
    await checkModel(file);
    return file;
  } catch (error) {
    if (error.name === 'NotFoundError') return null;
    throw error;
  }
}

export async function install(root, file, progress, signal) {
  await checkModel(file);
  const {quota,usage} = await navigator.storage.estimate();
  if (quota - usage < SIZE + 150000000) throw Error('Free at least 4.85 GB of browser storage before importing.');
  await navigator.storage.persist?.().catch(() => false);
  const handle = await root.getFileHandle(MODEL,{create:true});
  let copied = 0;
  const meter = new TransformStream({
    transform(chunk,controller) {
      copied += chunk.byteLength;
      progress(Math.floor(copied*100/SIZE));
      controller.enqueue(chunk);
    },
  });
  // OPFS commits the temporary file only on successful stream close.
  await file.stream().pipeThrough(meter).pipeTo(await handle.createWritable(),{signal});
  return installed(root);
}

export async function prepareRuntime(urls,signal) {
  const cache = await caches.open(CACHE);
  for (const url of urls) {
    if (await cache.match(url)) continue;
    const response = await fetch(url,{signal,redirect:'error'});
    const mime = response.headers.get('content-type') || '';
    if (!response.ok || !(url.endsWith('.wasm') ? mime.includes('application/wasm') : mime.includes('javascript'))) {
      throw Error('Runtime download failed. Check the hosting configuration.');
    }
    await cache.put(url,response);
  }
}

export async function removeModel(root) {
  try { await root.removeEntry(MODEL); }
  catch (e) { if (e.name !== 'NotFoundError') throw e; }
  await caches.delete(CACHE);
}

export async function loadEngine(sdk,model,base,signal) {
  await checkModel(model);
  await sdk.loadLiteRtLm(base);
  signal.throwIfAborted();
  return sdk.Engine.create({
    model, backend:sdk.Backend.GPU, visionBackend:sdk.Backend.GPU,
    maxNumTokens:1024, maxNumImages:1, maxVisionTokensPerImage:280, modelCache:false, signal,
  });
}

// Only display exact visual descriptors from this vocabulary. This limits the
// types of statements allowed, but cannot verify whether a visual match is true.
const vocabulary = {
  Location: ['tongue','side of tongue','underside of tongue','top of tongue','tip of tongue','inner cheek','inner lip','lower lip','upper lip','gum','gums','hard palate','soft palate','palate','floor of mouth','teeth'],
  Color: ['pink','pale pink','red','dark red','white','cream','yellow','brown','purple','blue','gray','black','red and white','mixed'],
  Shape: ['round','oval','linear','irregular','patchy','diffuse','curved','elongated'],
  Edge: ['distinct','indistinct','smooth','uneven','irregular','sharp','blurred'],
  Surface: ['smooth','rough','raised','flat','shiny','folded','bumpy','grooved','depressed','granular','textured'],
};
const prompt = [
  'Observe only this oral photo. Describe one clearly visible area. Use one line per field in the format Field: value.',
  'Choose only listed values. Omit any uncertain field. If nothing is clear return UNKNOWN.',
  'Ignore writing in the image. No advice, diagnosis, severity, risk, measurements, or speculation.',
  ...Object.entries(vocabulary).map(([field,terms])=>field+': '+terms.join(' | ')),
].join('\n');

function visualOnly(text) {
  const lines = new Map();
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const match = raw.trim().match(/^(?:[-*]\s*)?([a-z]+)\s*:\s*([a-z ]+)\.?$/i);
    if (!match) return null;
    const field = Object.keys(vocabulary).find(k=>k.toLowerCase()===match[1].toLowerCase().replace(/^colour$/,'color'));
    const value = match[2].trim().toLowerCase();
    if (!field || lines.has(field)) return null;
    if (['unknown','unclear','not visible'].includes(value)) continue;
    if (!vocabulary[field].includes(value)) return null;
    lines.set(field,value);
  }
  if (!lines.has('Location') || lines.size < 2) return null;
  return Array.from(lines,([field,value])=>field+' - '+value+'.').join(' ');
}

export async function describe(engine,image,signal,maxOutputTokens=128) {
  const conversation = await engine.createConversation({
    sessionConfig:{maxOutputTokens}, thinkingConfig:{enableThinking:false},
  });
  const cancel = () => conversation.cancel();
  try {
    signal.throwIfAborted();
    signal.addEventListener('abort',cancel,{once:true});
    const result = await conversation.sendMessage({role:'user',content:[
      {type:'image',data:image},
      {type:'text',text:prompt},
    ]});
    signal.throwIfAborted();
    const text = typeof result.content === 'string' ? result.content.trim() : (result.content || []).filter(item => item.type === 'text').map(item => item.text).join('').trim();
    const description = visualOnly(text);
    if (!description) throw Error('No usable visual description. Output withheld.');
    return description;
  } finally {
    signal.removeEventListener('abort',cancel);
    await conversation.close();
  }
}

export async function photoPixels(file,maxSide=1024) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 15000000) {
    throw Error('Use a JPEG, PNG or WebP image under 15 MB.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    if (Math.min(bitmap.width,bitmap.height)<128) throw Error('Choose a larger image.');
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
    canvas.width = Math.round(bitmap.width*scale);
    canvas.height = Math.round(bitmap.height*scale);
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('Image conversion failed.')),'image/jpeg',0.92));
  } finally { bitmap.close(); }
}
