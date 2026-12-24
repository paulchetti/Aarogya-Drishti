import {it,expect} from 'vitest';
import {scanReferences} from '../components/common/ScanReferences';
import {dictionary} from '../../aarogya-drishti-ai/src/dictionary.ts';
import {relatedCards} from '../services/offlineOral';

const draft={classification:'BENIGN',imageQuality:'ADEQUATE',isOralCavityImage:true,
  clinicalObservation:'No ulcer.',clinicalImpression:'Possible leukoplakia.'};
it('preserves the scope and uncertainty of draft wording',()=>{
  const {terms}=scanReferences(draft);
  expect(terms.map(t=>[t.field,t.status])).toEqual(expect.arrayContaining([
    ['Observation','Negated'],['Impression','Uncertain']]));
});
it('withholds references on incomplete or indeterminate drafts',()=>{
  for(const patch of [{classification:'unknown'},{classification:'INDETERMINATE'},
    {imageQuality:'INADEQUATE'},{isOralCavityImage:false}])
    expect(scanReferences({...draft,...patch}).blocked).toBe(true);
});
it('links reported patches to NIDCR only when current checks pass',()=>{
  const report={quality:{brightness:110,detail:100,glare:1,issue:''},dictionaryVersion:dictionary.version,
    cards:relatedCards(['white_patch']).map(c=>c.id)};
  expect(scanReferences(report,true).sources.map(s=>s.url)).toContain('https://www.nidcr.nih.gov/health-info/oral-cancer');
  expect(scanReferences({...report,cards:['unverified']},true).sources).toEqual([]);
  for(const patch of [{dictionaryVersion:'old'},{quality:{}},{quality:{...report.quality,issue:'retake'}}])
    expect(scanReferences({...report,...patch},true).blocked).toBe(true);
});
