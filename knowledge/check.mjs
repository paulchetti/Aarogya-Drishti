import test from 'node:test';
import assert from 'node:assert/strict';
import dictionary from '../aarogya-drishti-ai/oncology_dictionary.json' with { type: 'json' };
import { buildCorpus, corpus, retrieve } from './retrieve.js';
import {datasets,evidence,linkedSources,researchSearch,library,populations} from './retrieved/index.js';
import reviewed from './retrieved/reviewedCases.json' with {type:'json'};
import {glossary} from './retrieved/index.js';
import {semanticFeatures} from './researchRank.js';
test('expanded PubMed studies and terms remain attributed, distinct and research-only',()=>{
  const cards=library.filter(r=>/^(PUB|PRV|LEX)\d+$/.test(r.id));
  assert.ok(cards.length);
  for(const r of cards){
    assert.equal(r.clinicalUse,false);
    assert.equal(r.training,false);
    assert.ok(r.access && r.limitations && r.summary);
    assert.equal(library.filter(x=>x.url===r.url).length,1,r.id);
    assert.equal(researchSearch(r.id,r.kind)[0].id,r.id);
    assert.ok(!corpus.some(x=>x.id===r.id));
  }
});
test('semantic phrases preserve word order and stop at punctuation',()=>{
  assert.ok(semanticFeatures('Oral cancer').has('oral cancer'));
  assert.ok(!semanticFeatures('Oral. Cancer').has('oral cancer'));
});
import survivorship from './retrieved/survivorship.json' with {type:'json'};
test('survivorship references are source-linked and isolated from clinical decisions',()=>{
  for(const row of survivorship){
    assert.equal(researchSearch(row.id,'treatment')[0]?.id,row.id);
    assert.ok(row.access && row.limitations && row.training===false && row.clinicalUse===false);
    assert.ok(!corpus.some(r=>r.id===row.id));
    assert.equal(library.filter(r=>r.url===row.url).length,1);
  }
});
import {extractMentions} from './mentions.js';
import newResearch from './retrieved/newResearch.json' with {type:'json'};
import aliases from './retrieved/researchAliases.json' with {type:'json'};

test('PubMed research cards are traceable, bilingual and isolated from clinical retrieval',()=>{
  assert.deepEqual(Object.keys(aliases).sort(),newResearch.map(r=>r.id).sort());
  for(const row of newResearch){
    assert.match(row.id,/^EVID\d+$/);
    assert.match(row.url,/^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/$/);
    assert.equal(library.filter(r=>r.url===row.url).length,1);
    assert.ok(row.access?.trim() && row.limitations?.trim());
    const match=researchSearch(row.id,'study')[0];
    assert.equal(match?.id,row.id);
    assert.equal(match.training,false);
    assert.equal(match.clinicalUse,false);
    assert.match(match.aliases,/\p{Script=Telugu}/u);
    assert.ok(!corpus.some(card=>card.id===row.id));
    assert.ok(!linkedSources(retrieve(row.id)).some(card=>card.id===row.id));
  }
  assert.ok(researchSearch('లాలాజల పరీక్షలు','study').some(r=>r.id==='EVID12'));
});

test('mention scope is conservative and separate from clinical decisions',()=>{
  const tags=text=>extractMentions(text).map(r=>r.status);
  assert.deepEqual(tags('No ulcer but possible induration.'),['Negated','Uncertain']);
  assert.deepEqual(tags('పుండు లేదు. డిస్ప్లాసియా అనుమానం.'),['Negated','Uncertain']);
  assert.deepEqual(tags('PNI not identified. LVI cannot be excluded.'),['Negated','Uncertain']);
  assert.deepEqual(tags('History of dysphagia. No PNI or LVI.'),['History or context','Review scope','Review scope']);
  assert.deepEqual(tags('No definite ulceration'),['Uncertain']);
  assert.deepEqual(tags('xerostomia'),['Mention only']);
  assert.deepEqual(tags('appointment'),[]);
  assert.deepEqual(extractMentions('Sentinel lymph node biopsy').map(x=>x.id),['LEX09']);
  assert.deepEqual(tags('No invasive cancer. Possible metastasis.'),['Negated','Uncertain']);
  assert.deepEqual(tags('Neoadjuvant therapy. No mucositis.'),['Mention only','Negated']);
  assert.deepEqual(tags('మందులతో చికిత్స'),[]);
  assert.deepEqual(tags('నోటి వాపు. రుచి మారడం. తిమ్మిరి'),[]);
  for(const term of glossary){
    assert.ok(extractMentions(term.title).some(x=>x.id===term.id),term.id);
  }
});

test('clinical vocabulary is searchable, sourced and research-only',()=>{
  for(const row of glossary){
    assert.equal(row.training,false);
    assert.equal(row.clinicalUse,false);
    assert.ok(row.limitations && row.access && /\p{Script=Telugu}/u.test(row.aliases));
    assert.equal(researchSearch(row.title,'term')[0]?.id,row.id);
  }
  for(const term of ['PNI','LVI','ENE','indurated','డిస్ప్లాసియా']){
    assert.ok(researchSearch(term,'term').length,term);
  }
});

test('reviewed illustrations remain traceable and outside the clinical dictionary',()=>{
  for(const row of reviewed){
    assert.equal(row.training,false);
    assert.equal(row.clinicalUse,false);
    assert.ok(row.access && row.limitations);
    assert.equal(researchSearch(row.id)[0]?.id,row.id);
    assert.ok(!corpus.some(item=>item.id===row.id));
  }
});

test('library retains unique references, country endpoints and treatment boundaries',()=>{
  assert.equal(new Set([...corpus,...library].map(row=>row.id)).size,corpus.length+library.length);
  for (const item of library) {
    assert.equal(new URL(item.url).protocol,'https:',item.id);
    assert.ok(item.title && (item.summary || item.en),item.id);
  }
  for(const country of ['China','South Korea','South Africa','Philippines']) {
    assert.ok(researchSearch(country).some(row=>row.country===country && row.kind!=='estimates'));
    const estimate=populations.find(row=>row.country===country);
    assert.ok(estimate.cases>0 && estimate.deaths>0 && estimate.year===2024);
  }
  assert.ok(researchSearch('Philippines','thesis').length>=2);
  assert.ok(linkedSources(retrieve('QA13')).some(row=>row.id==='WHO01'));
  for(const q of dictionary.qa_knowledge_base) {
    assert.ok(linkedSources(retrieve(q.id)).every(row=>/^(WEB|WHO)/.test(row.id)));
  }
});

test('all answer cards have a traceable research link, isolated from dataset catalog entries',()=>{
  const ids = new Set(dictionary.qa_knowledge_base.map(q=>q.id));
  assert.equal(new Set([...corpus,...datasets,...evidence].map(row=>row.id)).size,corpus.length+datasets.length+evidence.length);
  for (const item of [...datasets,...evidence]) assert.equal(new URL(item.url).protocol,'https:');
  for (const item of evidence) {
    assert.ok(item.en && item.te && item.teStatus.includes('Draft'));
    assert.ok(item.relatedIds.every(id=>ids.has(id)));
  }
  for (const id of ids) assert.ok(linkedSources(retrieve(id)).length);
  assert.equal(linkedSources(retrieve('xyzzy')).length,0);
  assert.ok(researchSearch('MeMoSA').some(row=>row.id==='MEMOSA'));
  assert.ok(linkedSources(retrieve('biopsy')).every(row=>row.kind==='reference'));
});

test('every dictionary record retains provenance and research status', () => {
  const expected = Object.values(dictionary).filter(value => typeof value === 'object')
    .reduce((sum, group) => sum + Object.keys(group).length, 0);
  assert.equal(corpus.length, expected);
  assert.equal(new Set(corpus.map(row => row.id)).size, expected);
  assert.deepEqual(buildCorpus(), corpus);
  for (const row of corpus) {
    assert.equal(row.status, dictionary.status);
    assert.equal(row.version, dictionary.version);
    assert.equal(row.url, dictionary.sources[row.source] ?? null);
    assert.ok(row.text && row.source);
  }
});

test('all 36 bilingual questions and all rule codes resolve exactly', () => {
  for (const q of dictionary.qa_knowledge_base) {
    for (const title of Object.values(q.question)) assert.equal(retrieve(title, 1)[0].id, q.id);
  }
  for (const rule of dictionary.red_flag_rules) assert.equal(retrieve(rule.id)[0].id, rule.id);
});

test('alias ranking is stable and unrelated or invalid input yields no results', () => {
  for (const [query,id] of [['biopsy','QA07'],['బయాప్సీ','QA07'],['చుట్ట','QA01'],['gutka','QA02']]) {
    assert.equal(retrieve(query)[0].id, id);
    assert.deepEqual(retrieve(query, 1), retrieve(query).slice(0, 1));
  }
  for (const query of [null, '', 'xyzzy', 'x'.repeat(501)]) assert.deepEqual(retrieve(query), []);
  assert.deepEqual(retrieve('biopsy', 0), []);
});
