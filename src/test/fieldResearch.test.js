import {it,expect,vi} from 'vitest';
import {inspectResearch} from '../../shared/fieldResearch';
const input=new Float32Array(3*128*128);
const vector=(...data)=>({dims:[1,data.length],data});
it('does not show anatomy or masks for unknown and rejected inputs',async()=>{
  for(const oral of [vector(10,0),vector(0,0)]){
    const run=vi.fn(async()=>({oral}));
    expect(await inspectResearch(input,run)).toEqual({accepted:false});
    expect(run).toHaveBeenCalledTimes(1);
  }
});
it('unmirrors spatial logits without reversing the anatomical label',async()=>{
  const run=vi.fn(async(name,data)=>{
    const pixels=new Float32Array(128*128).fill(-10);
    pixels[data===input?1:126]=10;
    return {oral:vector(0,10),site:vector(0,0,10,0,0,0,0,0),mask:{dims:[1,1,128,128],data:pixels}};
  });
  const result=await inspectResearch(input,run);
  expect(result.view).toBe('Left buccal mucosa');
  expect(result.mask[1]).toBe(1);
  expect(result.mask[126]).toBe(0);
  expect(run).toHaveBeenCalledTimes(4);
});
