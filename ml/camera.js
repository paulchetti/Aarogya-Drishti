const select = selector => document.querySelector(selector);
const video = select('video'), canvas = select('canvas'), file = select('input[type=file]');
const confirmFrame = select('#confirm'), run = select('#run'), result = select('#result');
const quick = select('#quick');
let revision = 0, ready = false, pending, started, replaySource;

function update() {
  run.disabled = !ready || !confirmFrame.checked || canvas.hidden || !!pending;
  select('#replay').disabled = canvas.hidden || !!pending || !canvas.captureStream;
}
function stop() {
  video.srcObject?.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  if (replaySource) {
    replaySource.width = 0;
    replaySource = null;
  }
  video.hidden = true;
  select('#capture').disabled = true;
}
function clearFrame() {
  revision++;
  pending?.abort();
  pending = null;
  stop();
  canvas.hidden = true;
  canvas.width = canvas.height = 0;
  select('#empty').hidden = false;
  confirmFrame.checked = false;
  confirmFrame.disabled = true;
  file.value = '';
  result.textContent = '';
  quick.textContent = '';
  update();
}
function capture(source, width, height) {
  if (!width || !height) return;
  const scale = Math.min(1, 1280 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  stop();
  select('#empty').hidden = true;
  canvas.hidden = false;
  confirmFrame.disabled = false;
  update();
}
async function preview(source) {
  clearFrame();
  const id = revision;
  try {
    replaySource = source;
    const stream = source ? source.captureStream(2) :
      await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}, audio:false});
    if (id !== revision) return stream.getTracks().forEach(track => track.stop());
    video.srcObject = stream;
    video.hidden = false;
    select('#empty').hidden = true;
    await video.play();
    if (id === revision) {
      select('#capture').disabled = false;
      if (source) result.textContent = 'Test camera · Replaying your selected image. Capture a frame to review it.';
    }
  } catch {
    if (id === revision) {
      clearFrame();
      result.textContent = 'Camera unavailable. Check browser permissions or choose a test image.';
    }
  }
}
select('#open').onclick = () => preview(null);
select('#replay').onclick = () => {
  const source = document.createElement('canvas');
  source.width = canvas.width;
  source.height = canvas.height;
  source.getContext('2d').drawImage(canvas, 0, 0);
  return preview(source);
};
select('#capture').onclick = () => {
  capture(video, video.videoWidth, video.videoHeight);
  result.textContent = '';
};
file.onchange = async () => {
  const image = file.files[0];
  if (!image) return;
  clearFrame();
  const id = revision;
  try {
    if (image.size > 8388608 || !['image/jpeg','image/png','image/webp'].includes(image.type)) throw Error();
    const bitmap = await createImageBitmap(image);
    if (id === revision) capture(bitmap, bitmap.width, bitmap.height);
    bitmap.close();
  } catch {
    if (id === revision) result.textContent = 'Choose a valid JPEG, PNG or WebP up to 8 MB.';
  }
};
confirmFrame.onchange = () => {
  if (!confirmFrame.checked) {
    revision++;
    pending?.abort();
    pending = null;
    quick.textContent = result.textContent = '';
  }
  update();
};
select('#clear').onclick = clearFrame;
window.addEventListener('pagehide', clearFrame);
async function check() {
  try {
    const info = await (await fetch('/status')).json();
    ready = info.ready && !info.busy;
    select('#status').textContent = ['MedGemma 2 E4B', info.backend, info.busy ? 'Processing…' : info.message].filter(Boolean).join(' · ');
  } catch {
    ready = false;
    select('#status').textContent = 'Local server offline';
  }
  update();
}
async function showQuickView(id, options) {
  try {
    const response = await fetch('/quick',options);
    const data = await response.json();
    if (id !== revision) return;
    if (!response.ok || !data.researchOnly) throw Error();
    quick.textContent = 'Quick ONNX estimate · ' + data.seconds + ' s · Camera view: ' + data.view +
      ' · Brightness: ' + data.brightness + '/255 · Clipped highlights: ' + data.glare +
      '%. Verify the view manually. No disease assessment.';
  } catch {
    if (id === revision) quick.textContent = 'Quick camera-view estimate unavailable.';
  }
}
run.onclick = async () => {
  if (run.disabled) return;
  const id = ++revision;
  pending = new AbortController();
  update();
  started = Date.now();
  quick.textContent = 'Checking camera view locally…';
  result.textContent = 'MedGemma is preparing a separate description…';
  try {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (id !== revision) return;
    if (!blob || !confirmFrame.checked) throw Error();
    const options = {method:'POST', body:blob, signal:pending.signal,
      headers:{'Content-Type':'image/jpeg','X-Deidentified':'yes'}};
    void showQuickView(id, options);
    const response = await fetch('/analyze', options);
    const data = await response.json();
    if (id === revision) result.textContent = response.ok && data.researchOnly
      ? 'MedGemma research description · ' + data.seconds + ' s\n' + data.description : data.detail || 'No result.';
  } catch {
    if (id === revision) {
      quick.textContent = '';
      result.textContent = 'Analysis interrupted. Check the frame and local server.';
    }
  } finally {
    if (id === revision) { pending = null; update(); }
  }
};
check();
setInterval(check, 5000);
setInterval(() => {
  if (pending) result.textContent = 'MedGemma description in progress · ' + Math.floor((Date.now() - started) / 1000) + ' s elapsed.';
}, 1000);
