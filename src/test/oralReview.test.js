import {it,expect} from 'vitest';
import {measureAppearance,referenceTopics,reviewPriority} from '../services/oralReview';

it('never converts pixels or a model label into a diagnosis or reassurance',()=>{
  const observations={tone:'red',label:'BENIGN'};
  expect(referenceTopics(observations,['red_patch'])).toEqual([]);
  expect(reviewPriority([],observations).level).toBe('unassigned');
  expect(reviewPriority(['swallowingDifficulty'],observations).level).toBe('urgent');
  expect(reviewPriority([],{unexplainedUlcer:true}).level).toBe('urgent');
  expect(reviewPriority([],{persistent:true}).level).toBe('prompt');
});
it('only offers condition references for the matching explicit history and observations',()=>{
  expect(referenceTopics({white:true})).toEqual(['white']);
  expect(referenceTopics({mixed:true})).toEqual(['red']);
  expect(referenceTopics({blanching:true})).toEqual([]);
  expect(referenceTopics({blanching:true},['trismus'])).toEqual(['fibrosis']);
  expect(referenceTopics({growth:true})).toEqual(['ulcer']);
  expect(referenceTopics({growth:'false'})).toEqual([]);
});
it('measures contrast against the border and abstains on clipped images or tiny regions',()=>{
  const pixels=new Uint8Array(128*128*4);
  const mask=new Uint8Array(128*128);
  expect(measureAppearance(pixels)).toBeNull();
  for(let i=0;i<mask.length;i++){
    mask[i]=Number(i%128<32);
    pixels.set(mask[i]?[208,194,190,255]:[152,80,72,255],4*i);
  }
  expect(measureAppearance(pixels,mask)).toMatchObject({area:'outline',tone:'pale'});
  mask.fill(0);mask[1]=1;
  expect(measureAppearance(pixels,mask)).toBeNull();
});

it('routes reported oral patches and ulcers for exam without inferring a clinical finding',()=>{
  for(const symptom of ['white_patch','red_patch','ulcer']){
    expect(reviewPriority([symptom,'burning']).level).toBe('prompt');
    expect(reviewPriority([symptom,'swallowingDifficulty']).level).toBe('urgent');
    expect(referenceTopics({},[symptom])).toEqual([]);
  }
});
