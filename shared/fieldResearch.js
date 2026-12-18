const views=['Dorsal tongue','Ventral tongue','Left buccal mucosa','Right buccal mucosa','Upper lip','Lower lip','Upper arch','Lower arch'];

function scores(tensor,n){
  if(tensor?.dims.join()!=='1,'+n || tensor.data.length!==n || !tensor.data.every(Number.isFinite)) throw Error('Invalid prediction');
  const logits=[...tensor.data];
  const peak=Math.max(...logits);
  return {index:logits.indexOf(peak),weight:1/logits.reduce((s,v)=>s+Math.exp(v-peak),0)};
}

function mirror(input){
  const output=new Float32Array(input.length);
  for(let i=0;i<input.length;i++) output[i]=input[i^127];
  return output;
}

export async function inspectResearch(input,run){
  if(input.length!==3*128*128) throw Error('Unexpected frame size');
  const first=await run('field',input);
  const gate=scores(first.oral,2);
  if(gate.weight<.75 || gate.index!==1) return {accepted:false};
  const site=scores(first.site,8);
  const flipped=mirror(input);
  const frames=[first,await run('field',flipped),await run('segment',input),await run('segment',flipped)];
  const sum=new Float32Array(128*128);
  frames.forEach(({mask},k)=>{
    if(mask?.dims.join()!=='1,1,128,128'|| mask.data.length!==sum.length || !mask.data.every(Number.isFinite)) throw Error('Invalid mask');
    const data=k%2?mirror(mask.data):mask.data;
    for(let i=0;i<data.length;i++) sum[i]+=.25/(1+Math.exp(-data[i]));
  });
  const mask=Uint8Array.from(sum,v=>Number(v>.4));
  return {accepted:true,view:site.weight>=.8?views[site.index]:'Indeterminate',
    mask:mask.some(Boolean)&&mask.includes(0)?mask:null};
}
