import dictionary from '../../aarogya-drishti-ai/oncology_dictionary.json';
import links from '../../shared/guideLinks.json';

export const cards = dictionary.qa_knowledge_base;
const normalize = value => value.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\d]+/gu,' ').trim();

export function matchCard(text) {
  const query = normalize(text);
  if (!query) return null;
  const exact = cards.find(card=>Object.values(card.question).some(q=>normalize(q)===query));
  if (exact) return exact;
  if (/dose|prescri|medicine|medication|treat|emergenc|bleed|breath|swallow|మందు|రక్తం|శ్వాస/i.test(query)) return null;
  const tokens = new Set(query.split(' '));
  const hits = cards.filter(card=>card.aliases.split(' ').some(word=>
    !['camera','photo','screening','prepare','jaw','weeks','teeth','red','white','opening','follow','stop','ఫోటో','పరీక్ష'].includes(word)
    && tokens.has(word)));
  return hits.length===1 ? hits[0] : null;
}

export async function relatedCard(topic,signal) {
  if (globalThis.location?.origin!=='http://127.0.0.1:8765' || !cards.some(card=>card.id===topic)) {
    throw Error('Local desktop guide unavailable');
  }
  const response = await fetch('/guide',{
    method:'POST', body:JSON.stringify({topic}), signal, cache:'no-store', redirect:'error',
    headers:{'Content-Type':'application/json'},
  });
  if (!response.ok) throw Error('Guide unavailable');
  const {index} = await response.json();
  const options = links[topic];
  if (!Number.isInteger(index) || index<0 || index>=options.length) throw Error('Unusable selection');
  return cards.find(card=>card.id===options[index]);
}
