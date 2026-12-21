import {it,expect,vi} from 'vitest';
import {runVision,outlineMask,describeRegion} from '../../shared/oralVision';
import {intakeDecision} from '../components/common/PipelineEvidence';

const rgba=new Uint8Array(128*128*4).fill(72);
const outline=[{x:0,y:0},{x:.5,y:0},{x:.5,y:.5},{x:0,y:.5}];
const labels=['NORMAL','BENIGN','OPMD_HIGH_RISK','SUSPICIOUS_MALIGNANCY'];
const vector=(...data)=>({dims:[1,data.length],data:Float32Array.from(data)});
const base={rgba,labels,hasGate:true,hasMapper:true};
it('measures manual outlines without loading private weights or implying a prediction',async()=>{
  const run=vi.fn();
  const result=await runVision({run,rgba,labels:[],confirmed:true,outline});
  expect(result).toMatchObject({oral:'manual',maskSource:'manual',region:{framePercent:25,meanRGB:[72,72,72]},label:null});
  expect(run).not.toHaveBeenCalled();
});
it('abstains on unknown, rejected or malformed oral inputs without running downstream models',async()=>{
  for(const logits of [vector(9,0),vector(0,0),vector(NaN,5),vector(1)]){
    const run=vi.fn(async()=>({logits}));
    const result=await runVision({...base,run,confirmed:true});
    expect(run.mock.calls).toEqual([['gate']]);
    expect(result.label).toBeNull();
  }
  expect((await runVision({rgba,labels})).oral).toBe('unverified');
});
it('extracts measured region statistics from an outline and abstains on close scores',async()=>{
  const run=async()=>({logits:vector(.33,.01,.38,.382)});
  const result=await runVision({run,rgba,labels,confirmed:true,outline});
  expect(result.region).toEqual({framePercent:25,meanRGB:[72,72,72]});
  expect(result.label).toBe('INDETERMINATE');
  expect(outlineMask(outline.slice(0,2))).toBeNull();
  expect(describeRegion(new Uint8Array(128*128),rgba)).toBeNull();
});
it('runs verification, mapping and classification in order',async()=>{
  const run=vi.fn(async name=>({
    gate:{logits:vector(0,5)},
    mapper:{mask:{dims:[1,1,128,128],data:Float32Array.from(outlineMask(outline),x=>x?5:-5)},
      site:vector(0,8,0,0,0,0,0,0),features:vector(0,5,0,0,0,0)},
    classifier:{logits:vector(0,0,0,9)}
  })[name]);
  const result=await runVision({...base,run});
  expect(run.mock.calls.flat()).toEqual(['gate','mapper','classifier']);
  expect(result).toMatchObject({site:'cheek',features:['Red area'],label:labels[3],region:{framePercent:25}});
});
it('requires complete confirmed intake and does not use the unvalidated label',()=>{
  const form={checked:true,site:'Lip',lesion:'normal_mucosa',neckLump:'yes',swallowingDifficulty:'no',
    openingMm:'40',ulcerDays:'0',label:'BENIGN'};
  expect(intakeDecision({...form,openingMm:''})).toBeNull();
  expect(intakeDecision(form)?.tier).toBe('URGENT');
});
