import dictionary from '../aarogya-drishti-ai/oncology_dictionary.json' with { type: 'json' };
import {conceptMatches} from './concepts.js';

const filename = 'aarogya-drishti-ai/oncology_dictionary.json';

// Only the checked-in dictionary is indexed. Its source links are references,
// not fetched documents or validation of the demo's rules.
export function buildCorpus() {
  const d = dictionary;
  const rows = [];
  function add(kind, id, en, te, source = filename, aliases = '') {
    const url = d.sources[source] ?? null;
    rows.push(Object.freeze({
      kind, id, en, te, text: [en, te].filter(Boolean).join('\n'), aliases,
      source, url, origin: filename, version: d.version, status: d.status,
    }));
  }
  for (const q of d.qa_knowledge_base) {
    add('qa', q.id, q.question.en + ' ' + q.answer.en, q.question.te + ' ' + q.answer.te, q.source, q.aliases);
  }
  for (const kind of ['sub_sites', 'lesion_types', 'risk_factors']) {
    for (const row of d[kind]) {
      const weight = row.weight === undefined ? '' : ' · demo weight ' + row.weight;
      add(kind, row.id, row.en + weight, row.te, row.source);
    }
  }
  for (const rule of d.red_flag_rules) {
    const condition = [rule.field, rule.op, Array.isArray(rule.value) ? rule.value.join(', ') : rule.value].join(' ');
    add('red_flag_rules', rule.id, rule.en + ' · ' + condition + ' → ' + rule.tier, rule.te, rule.source);
  }
  for (const [tier, score] of Object.entries(d.triage_pathways)) {
    add('triage_pathways', 'tier:' + tier, tier + ' · demo threshold ' + score, tier + ' · నమూనా పరిమితి ' + score);
  }
  for (const [tier, script] of Object.entries(d.counseling_scripts_te_en)) {
    add('counseling_scripts_te_en', 'counseling:' + tier, tier + ' · ' + script.en, tier + ' · ' + script.te);
  }
  for (const [key, url] of Object.entries(d.sources)) {
    add('sources', 'source:' + key, key + ' · ' + url, '', key);
  }
  return Object.freeze(rows);
}

export const corpus = buildCorpus();
const normalize = text => text.normalize('NFC').trim().toLowerCase();
const stop = new Set('a an the is what when how why if should could can for of to about and or do does i my in at with are it me there this that have has tell please అంటే ఏమిటి ఉంటే నాకు'.split(' '));
function terms(text) {
  const words = normalize(text).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return new Set(words.filter(word => !stop.has(word)));
}

const titles = new Map(dictionary.qa_knowledge_base.map(q => [q.id, Object.values(q.question).map(normalize)]));
const index = corpus.map(row => ({
  row, id: normalize(row.id), titles: titles.get(row.id) ?? [],
  aliases: terms(row.aliases), words: terms(row.kind === 'sources' ? row.source : row.text),
}));
const frequency = new Map();
for (const { aliases, words } of index) {
  for (const term of new Set([...aliases, ...words])) frequency.set(term, (frequency.get(term) ?? 0) + 1);
}

// General words can rank a relevant card, but alone they give no oral context.
const generic = new Set('photo image picture camera phone examination test screening results report diagnosis hospital treatment opening health ఫోటో చిత్రం కెమెరా పరీక్ష ఫలితాలు ఫోన్ చికిత్స'.split(' '));
const domain = new Set(('oral mouth mouthwash lip lips tongue cheek gum gums teeth tooth dental dentist palate mucosa lesion lesions jaw neck lump ulcer ulcers sore sores tobacco smoking smoke smoker chutta gutka gutkha khaini paan supari areca betel biopsy cancer malignancy trismus osmf swallow swallowing alcohol numbness dentures leukoplakia erythroplakia screening '+
  'నోటి నోరు నోట నోటిలో నాలుక పెదవి చెంప పంటి పళ్ళు దంతాలు దవడ మెడ గడ్డ పుండు మచ్చ పొగాకు చుట్ట గుట్కా ఖైనీ వక్క పాన్ బయాప్సీ క్యాన్సర్ మింగడం మద్యం తిమ్మిరి').split(' '));
function relevant(tokens) {
  return [...tokens].some(w => domain.has(w) ||
    /^(నోటి|నోట్లో|నాలుక|పెదవ|చిగు|దంత|మెడలో|గడ్డ|పుండ|పుండు|పుళ్|మచ్చ|పొగాకు|గుట్కా|బయాప్సీ|క్యాన్స|మింగ|మద్య|తిమ్మి|స్క్రీనింగ్)/u.test(w)) ||
    (tokens.has('patch') || tokens.has('patches')) && (tokens.has('white') || tokens.has('red'));
}
// Scores rank lexical matches only. They have no clinical interpretation.
export function retrieve(query, limit = 5) {
  if (typeof query !== 'string' || query.length > 500 || !Number.isSafeInteger(limit) || limit < 1) return [];
  const phrase = normalize(query);
  if (!phrase) return [];
  const tokens = terms(phrase);
  const {found,oral} = conceptMatches(phrase);
  const ambiguous = /\b(?:neck|screening|patch|patches)\b|మెడ|మచ్చ/u.test(phrase);
  const inDomain = found.size > 0 || oral || (!ambiguous && relevant(tokens));
  const results = [];
  for (const { row, id, titles, aliases, words } of index) {
    let topical = false;
    let score = titles.includes(phrase) ? 10000 : 0;
    if (found.has(row.id)) score += 75;
    if (phrase === id && (id.includes('_') || !['risk_factors', 'sub_sites', 'lesion_types'].includes(row.kind))) score += 10000;
    for (const word of tokens) {
      const weight = aliases.has(word) ? 5 : words.has(word) ? 1 : 0;
      if (weight) {
        if (!generic.has(word) && (aliases.has(word) || frequency.get(word) <= 4)) topical = true;
        score += weight * Math.log1p(index.length / frequency.get(word));
      }
    }
    // Avoid treating a single incidental word in a longer question as evidence.
    if (score > 0 && (score >= 10000 || inDomain && (topical || score >= 10) || phrase === id))
      results.push({ ...row, score });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}
