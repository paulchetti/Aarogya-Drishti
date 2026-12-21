import {dictionary} from '../aarogya-drishti-ai/src/dictionary.ts';

export const features = ['White area','Red area','Ulceration','Raised tissue','Irregular surface','Visible bleeding'];
export const sites = dictionary.sub_sites.map(s=>s.id);
export const side = 128;

// Rasterize a reviewer outline at pixel centres. Never interpret a box as a mask.
export function outlineMask(points) {
  if (!Array.isArray(points) || points.length<3 || points.length>256 ||
    points.some(p=>![p?.x,p?.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))) return null;
  const mask = new Uint8Array(side*side);
  for(let y=0;y<side;y++){
    const row=(y+.5)/side;
    const cuts=[];
    points.forEach((a,i)=>{
      const b=points[(i+1)%points.length];
      if ((a.y>row)!==(b.y>row)) cuts.push(a.x+(row-a.y)*(b.x-a.x)/(b.y-a.y));
    });
    cuts.sort((a,b)=>a-b);
    for(let i=0;i<cuts.length;i+=2){
      mask.fill(1,y*side+Math.ceil(cuts[i]*side-.5),y*side+Math.ceil(cuts[i+1]*side-.5));
    }
  }
  return mask.some(Boolean) ? mask : null;
}

export function describeRegion(mask,rgba) {
  if (!mask || mask.length!==side*side || rgba.length!==4*mask.length) return null;
  let count=0;
  const sums=[0,0,0];
  for(let i=0;i<mask.length;i++) if(mask[i]){
    count++;
    for(let j=0;j<3;j++) sums[j]+=rgba[4*i+j];
  }
  if (!count || count===mask.length) return null;
  return {framePercent:Number((100*count/mask.length).toFixed(2)),meanRGB:sums.map(x=>Math.round(x/count))};
}

// Coordinates are fractions of the original frame. Keep the box separate
// from the measured area, which comes from the filled mask, not its bounds.
export function outlineBox(points) {
  if (!outlineMask(points)) return null;
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export function regionPreview(vision, outline) {
  if (!vision?.region || !vision.mask) return null;
  if (vision.maskSource === 'manual') {
    const box = outlineBox(outline);
    return box && {...vision.region, source:'manual', box, polygon:outline.map(({x,y}) => ({x,y}))};
  }
  if (vision.maskSource !== 'model' || vision.mask.length !== side*side) return null;
  let left = side, top = side, right = 0, bottom = 0;
  vision.mask.forEach((v,i) => {
    if (!v) return;
    const x = i % side, y = Math.floor(i/side);
    left = Math.min(left,x);
    top = Math.min(top,y);
    right = Math.max(right,x+1);
    bottom = Math.max(bottom,y+1);
  });
  if (right <= left || bottom <= top) return null;
  return {...vision.region, source:'experimental', box:[left,top,right,bottom].map(n=>n/side)};
}

function values(output,shape){
  if (output?.dims?.join()!==shape.join() || output.data.length!==shape.reduce((n,v)=>n*v,1)
      || !output.data.every(Number.isFinite)) throw Error('Invalid model output');
  return output.data;
}

function winner(scores,labels,threshold){
  const top=Math.max(...scores);
  const share=1/scores.reduce((sum,x)=>sum+Math.exp(x-top),0);
  return share>=threshold ? labels[scores.indexOf(top)] : null;
}

// Only research outputs leave this function. A negative or inconclusive gate stops all downstream calls.
export async function runVision({run,labels,rgba,hasGate,hasMapper,confirmed=false,outline=[]}){
  const result={oral:'unverified',label:null,region:null,site:null,features:[],mask:null};
  try {
    if(hasGate){
      const gate=values((await run('gate')).logits,[1,2]);
      result.oral=winner(gate,['non-oral','model accepted'],.9) || 'uncertain';
      if(result.oral!=='model accepted') return result;
    } else if(confirmed) result.oral='manual';
    else return result;
  } catch {return {...result,oral:'verification failed'};}
  let mask=outlineMask(outline);
  if(mask) result.maskSource='manual';
  if(hasMapper){
    try {
      const output=await run('mapper');
      const pixels=values(output.mask,[1,1,side,side]);
      const location=values(output.site,[1,sites.length]);
      const traits=values(output.features,[1,features.length]);
      if(!mask){
        mask=Uint8Array.from(pixels,v=>Number(v>0));
        result.maskSource='model';
      }
      result.mapperRan=true;
      result.site=winner(location,sites,.8);
      if(pixels.some(v=>v>0) && pixels.some(v=>v<=0)){
        result.features=features.filter((_,i)=>traits[i]>=Math.log(4));
      }
    } catch {result.mappingError=true;}
  }
  result.region=describeRegion(mask,rgba);
  if(result.region) result.mask=mask;
  if(!labels?.length) return result;
  try {
    const logits=values((await run('classifier')).logits,[1,labels.length]);
    result.label=winner(logits,labels,.7) || 'INDETERMINATE';
  } catch {result.classifierError=true;}
  return result;
}
