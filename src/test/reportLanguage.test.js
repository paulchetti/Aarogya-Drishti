import {it,expect} from 'vitest';
import {decodeFact,summarizeDraft} from '../services/reportLanguage';
import model from '../services/reportLanguage.json';

it('decodes each authorized sentence in both languages from bundled neural weights',()=>{
  for(const [name,pair] of Object.entries(model.phrases)) {
    expect(decodeFact(name)).toBe(pair[0]);
    expect(decodeFact(name,true)).toBe(pair[1]);
  }
});

it('uses only supplied measurements, clearly separates reported observations and omits absent fields',()=>{
  const draft=summarizeDraft({quality:{width:640,height:480,glare:2},region:{framePercent:6},symptoms:'burning'});
  expect(draft).toContain('640 × 480');
  expect(draft).toContain('6%');
  expect(draft).toContain('Reported symptoms include burning.');
  expect(draft).not.toMatch(/@|undefined|selected/);
  expect(summarizeDraft({})).not.toMatch(/photo measures|manual outline/);
});
