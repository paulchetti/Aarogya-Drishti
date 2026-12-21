import {expect,it} from 'vitest';
import {parseVisualFields,visualPrompt} from '../services/visualFields';
import fields from '../../shared/visualFields.json';

const base = 'View: oral\nFraming: complete\nLocation: hard palate\nFinding: visible';
it('constrains each field to the shared protocol and omits unknowns',()=>{
  for (const [key,terms] of Object.entries(fields)) expect(visualPrompt).toContain(key+': '+terms.join(' | '));
  expect(parseVisualFields(base+'\nPosition: upper left\nWarning: crusting\nCount: multiple\nColor: unclear')).toEqual({
    View:'oral',Framing:'complete',Location:'hard palate',Finding:'visible',Position:'upper left',
    Color:null,Surface:null,Form:null,Edge:null,Count:'multiple',Warning:'crusting',
  });
});
it.each(['not visible','uncertain'])('keeps %s distinct from a visible finding',finding=>{
  const text=base.replace('visible',finding);
  expect(parseVisualFields(text)?.Finding).toBe(finding);
  expect(parseVisualFields(text+'\nWarning: breakdown')).toBeNull();
});
it.each([null,{},base.replace('oral','nonoral'),base.replace('oral','unclear'),
  base.slice(11),base.replace('complete','unclear'),base.replace('hard palate','unclear'),
  base+'\nColor: red\nColor: white',base+'\nAdvice: medication',base+'\nForm: cancer',
  base+'\nPosition: patient left',base+' '.repeat(1600)])('rejects malformed or unsupported outputs',text=>{
  expect(parseVisualFields(text)).toBeNull();
});
