// Run with no argument for the combined benchmark, or pass en or te.
// This measures retrieval of the intended answer card, not clinical correctness.
import { readFileSync } from 'node:fs';
import { retrieve } from '../knowledge/retrieve.js';

const readJSON = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const holdout = process.env.EVAL_SET === 'holdout';
const challenge = process.env.EVAL_SET === 'challenge';
const cases = readJSON(challenge ? './externalCases.json' : holdout ? './holdout.json' : './retrievalCases.json');
const dictionary = readJSON('../aarogya-drishti-ai/oncology_dictionary.json');
const expected = new Set(dictionary.qa_knowledge_base.map(card => card.id));
const languages = process.argv.length === 2 ? ['en', 'te'] : process.argv.slice(2);
if (process.argv.length > 3 || languages.some(lang => !['en', 'te'].includes(lang))) {
  throw Error('Usage: node scripts/evaluateRetrieval.mjs [en|te]');
}

const counts = {total: 0, hit1: 0, hit5: 0, irrelevant: 0, rejected: 0};
const seen = new Set();
for (const item of cases) {
  if (item.id !== null && !expected.delete(item.id)) throw Error('Unknown or repeated answer ID');
  for (const lang of languages) {
    const query = item[lang]?.trim();
    if (!query || seen.has(query)) throw Error('Missing or repeated query');
    seen.add(query);
    const hits = await retrieve(query, 5);
    if (!Array.isArray(hits) || hits.some(hit => !hit?.id)) throw Error('Invalid retrieval result');
    if (item.id === null) {
      counts.irrelevant++;
      if (hits.length === 0) counts.rejected++;
    } else {
      counts.total++;
      if (hits[0]?.id === item.id) counts.hit1++;
      if (hits.slice(0, 5).some(hit => hit.id === item.id)) counts.hit5++;
    }
  }
}
if ((!challenge && !holdout && expected.size) || !counts.total || !counts.irrelevant) throw Error('Incomplete benchmark coverage');
console.log(JSON.stringify(counts));
if (process.env.VERIFY_AUDIT === '1') {
  const snapshot = readJSON('../src/data/' + (challenge ? 'challengeAudit' : holdout ? 'holdoutAudit' : 'retrievalAudit') + '.json');
  if (JSON.stringify(counts) !== JSON.stringify(snapshot)) throw Error('Rebuild the retrieval audit snapshot');
}
