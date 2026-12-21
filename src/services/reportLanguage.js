import model from './reportLanguage.json';

const {vocab, phrases, recurrent, output, scale} = model;
const dot = (weights, state) => weights.reduce((sum, weight, i) => sum + weight * state[i], 0);

// Greedy decoding. Only the approved sentence for this fact may reach the
// report. Measurements and patient information never enter the vocabulary.
export function decodeFact(field, te = false) {
  const index = Object.keys(phrases).indexOf(field);
  if (index < 0) return '';
  const context = vocab.length + index * 2 + Number(te);
  let state = Array(recurrent.length).fill(0);
  let previous = 0;
  const words = [];
  for (let step = 0; step < 20; step++) {
    state = recurrent.map((row, i) => Math.tanh(
      (model.input[i][previous] + model.input[i][context] + dot(row, state)) / scale
    ));
    const logits = output.map(row => dot(row, state));
    previous = logits.indexOf(Math.max(...logits));
    if (previous === 1) return words.join(' ');
    words.push(vocab[previous]);
  }
  return '';
}

export function summarizeDraft({quality, region, site, symptoms}, te = false) {
  const sentences = [];
  function add(field, values = {}) {
    const approved = phrases[field][Number(te)];
    const decoded = decodeFact(field, te);
    const text = decoded === approved ? decoded : approved;
    sentences.push(text.replace(/@(size|glare|site|area|symptoms)/g, (_, slot) => values[slot]));
  }
  if (quality && !quality.issue && [quality.width,quality.height].every(n => Number.isInteger(n) && n > 0)
      && Number.isFinite(quality.glare) && quality.glare >= 0 && quality.glare <= 100) {
    add('photo', {size: quality.width + ' × ' + quality.height, glare: quality.glare + '%'});
  }
  if (site) add('site', {site});
  const area = region?.framePercent;
  if (Number.isFinite(area) && area > 0 && area <= 100) add('region', {area: area + '%'});
  add(symptoms ? 'symptoms' : 'missing', {symptoms});
  add('review');
  return sentences.join(' ');
}
