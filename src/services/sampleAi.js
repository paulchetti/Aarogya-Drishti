import { inspectFrame } from './photoQuality';

// These public fixtures are the complete input space. Never accept an upload,
// URL, image element, medical history or record as an argument.
const samples = Object.freeze({
  buccal: '/samples/sample_buccal.jpg',
  tongue: '/samples/sample_tongue.jpg',
  normal: '/samples/sample_normal.jpg',
});
const conditions = ['original', 'dim', 'bright', 'blur'];
const width = 160, height = 120;

function describe(frame) {
  const {brightness, detail} = inspectFrame(frame, width, height);
  return [brightness / 255, Math.log1p(detail) / 8];
}

// Train a nearest-centroid classifier on the other two scenes. The selected
// sample's pixels are held out, and no condition label is passed to predict().
function predict(training, pixels) {
  const [light, edges] = describe(pixels);
  const distances = conditions.map(label => {
    const points = training.map(scene => describe(scene[label]));
    const mean = i => points.reduce((sum, p) => sum + p[i], 0) / points.length;
    return {label, distance: Math.hypot(light - mean(0), edges - mean(1))};
  });
  return distances.sort((a, b) => a.distance - b.distance)[0].label;
}

async function loadScene(key) {
  const image = new Image();
  image.src = samples[key];
  await image.decode();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  canvas.width = width;
  canvas.height = height;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);
  const original = ctx.getImageData(0, 0, width, height).data;
  const exposure = gain => Uint8ClampedArray.from(original, value => value * gain);
  // Downsample and interpolate for a reproducible loss of detail, including
  // browsers without CanvasRenderingContext2D.filter.
  ctx.drawImage(image, 0, 0, 20, 15);
  ctx.drawImage(canvas, 0, 0, 20, 15, 0, 0, width, height);
  const blur = ctx.getImageData(0, 0, width, height).data;
  return {
    width: image.naturalWidth, height: image.naturalHeight,
    frames: { original, dim: exposure(0.3), bright: exposure(2.2), blur },
  };
}

export async function analyzeSample(key, condition) {
  if (typeof key !== 'string' || !Object.hasOwn(samples, key) || !conditions.includes(condition)) {
    throw new Error('Choose a built-in sample and condition.');
  }
  const keys = Object.keys(samples);
  const scenes = await Promise.all(keys.map(loadScene));
  const heldOut = scenes[keys.indexOf(key)];
  const training = scenes.filter(scene => scene !== heldOut).map(scene => scene.frames);
  return {
    prediction: predict(training, heldOut.frames[condition]),
    width: heldOut.width,
    height: heldOut.height,
  };
}
