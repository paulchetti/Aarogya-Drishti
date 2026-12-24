import evidence from './evidence.json' with {type:'json'};
import datasets from './datasets.json' with {type:'json'};
import {buildSearch} from '../researchRank.js';
import reviewedCases from './reviewedCases.json' with {type:'json'};
import newResearch from './newResearch.json' with {type:'json'};
import clinicalStudies from './clinicalStudies.json' with {type:'json'};
import preventionStudies from './preventionStudies.json' with {type:'json'};
import survivorship from './survivorship.json' with {type:'json'};
import aliases from './researchAliases.json' with {type:'json'};
import morphology from './morphology.json' with {type:'json'};
import pathology from './pathologyTerms.json' with {type:'json'};
import extraTerms from './extraTerms.json' with {type:'json'};
import lexicon from './clinicalLexicon.json' with {type:'json'};
import {retrieve} from '../retrieve.js';
import china from './china.json' with {type:'json'};
import korea from './korea.json' with {type:'json'};
import africa from './africa.json' with {type:'json'};
import philippines from './philippines.json' with {type:'json'};
import international from './international.json' with {type:'json'};
import who from './who.json' with {type:'json'};
import theses from './theses.json' with {type:'json'};
import photos from './photos.json' with {type:'json'};
import populations from './populations.json' with {type:'json'};

export {evidence, datasets,photos,populations};
export const glossary=[...morphology,...pathology,...extraTerms,...lexicon].map(row=>({...row,kind:'term'}));
export const resources=[
  ...glossary,
  ...survivorship.map(row=>({...row,kind:'treatment',source:new URL(row.url).hostname==='www.cancer.gov'?'NCI':'American Cancer Society'})),
  ...newResearch.map(row=>({...row,kind:'study',source:'PubMed',aliases:aliases[row.id]})),
  ...[...clinicalStudies,...preventionStudies].map(row=>({...row,kind:'study',source:'PubMed'})),
  ...reviewedCases.map(row=>({...row,kind:'study'})),
  ...who.map(row=>({...row,source:'WHO / IARC'})),...philippines,...china,...korea,...africa,
  ...international,...theses,...photos,
  ...[['6','buccalmucosa2','Buccal mucosa, second view'],['9','TongueLeftMargin','Left tongue margin'],['10','TongueRightMargin','Right tongue margin'],['11','TongueVentral','Ventral tongue']]
    .filter(([n])=>!photos.some(row=>row.id==='NIH'+n))
    .map(([n,file,title])=>({id:'NIH'+n,kind:'photo',country:'United States',title,
      url:'https://commons.wikimedia.org/wiki/File:NIH_DOC_'+n+'_'+file+'.jpg',summary:'NIH oral examination guide. Source link only.',
      access:'Check source credits before reuse.',limitations:'For teaching only. No diagnostic classification.'})),
  ...populations.map(row=>({...row,source:'IARC GLOBOCAN 2024',title:row.country+' • Lip and oral cavity cancer',
    summary:'Estimated new cases '+row.cases.toLocaleString('en-US')+' and deaths '+row.deaths.toLocaleString('en-US')+' in 2024, both sexes, all ages.',
    access:'IARC Global Cancer Observatory, Cancer Today 2024 estimates, table on page 2.',
    limitations:'Counts reflect population size. Compare age-standardized rates for population risk. These totals cannot be used to infer individual survival.'})),
];
export const library=[...evidence.map(card=>({...card,kind:'reference'})),...datasets.map(row=>({...row,kind:'dataset'})),...resources];
const guidanceLinks={QA01:['WHO01'],QA02:['WHO01'],QA03:['WHO01'],QA11:['WHO03'],QA13:['WHO01','WHO11'],QA14:['WHO02']};
// Expand only a strong leading Q&A match. A related reference does not validate
// the dictionary, photo interpretation, or a proposed course of treatment.
export function linkedSources(hits) {
  const lead = hits[0];
  if (!lead || lead.kind !== 'qa' || lead.score < 10) return [];
  const matches=evidence.filter(card => card.relatedIds.includes(lead.id)).map(card=>({
    ...card, kind:'reference', text:card.en, version:'research-1',
  }));
  const guidance=who.filter(row=>guidanceLinks[lead.id]?.includes(row.id)).map(row=>({
    id:row.id,kind:'reference',version:'research-2',source:'WHO / IARC',url:row.url,
    text:row.summary+' '+row.limitations,en:row.summary+' '+row.limitations,teStatus:'English reference',
  }));
  return [...matches,...guidance];
}
const rank=buildSearch(library,false);
const semanticRank=buildSearch(library,true);
export function researchSearch(query,kind='',semantic=false) {
  if (!query.trim()) return kind ? library.filter(r=>r.kind===kind) : library;
  return (semantic?semanticRank:rank)(query,kind,linkedSources(retrieve(query)));
}
