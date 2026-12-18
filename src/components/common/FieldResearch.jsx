import React,{useState} from 'react';
import {Mask} from './Outline';
import {inspectFrame,modelInput,prepareOfflineModel} from '../../services/offlineOral';
import {inspectResearch} from '../../../shared/fieldResearch';

async function evaluate(url){
  const image=new Image();
  image.src=url;
  await image.decode();
  if(Math.min(image.naturalWidth,image.naturalHeight)<128) throw Error('Image too small');
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const pixels=size=>{
    canvas.width=canvas.height=size;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image,0,0,size,size);
    return ctx.getImageData(0,0,size,size).data;
  };
  const quality=inspectFrame(pixels(256),256,256);
  if(quality.issue) throw Error(quality.issue);
  const {ort,getSession}=await prepareOfflineModel();
  return inspectResearch(modelInput(pixels(128)),async(name,data)=>{
    const session=await getSession(name);
    return session.run({image:new ort.Tensor('float32',data,[1,3,128,128])});
  });
}

export default function FieldResearch({url}){
  const [busy,setBusy]=useState(false);
  const [result,show]=useState(null);
  async function run(){
    setBusy(true);
    show(null);
    try {show(await evaluate(url));}
    catch(error){show({error:error.message});}
    finally{setBusy(false);}
  }
  return <article style={{padding:18,background:'white',border:'1px solid #bed8d6',borderRadius:12,marginBlock:20}}>
    <h3 style={{marginTop:0}}>Camera view and region experiment</h3>
    <p>Research only. The image check was trained against hand photos. It can accept unrelated images. Verify the view and the side manually.</p>
    <button type="button" onClick={run} disabled={busy||!url} style={{padding:12,background:'#075d56',border:0,borderRadius:8,color:'white'}}>
      {busy?'Running on this device…':'Test view and mask'}</button>
    <div role="status">{result && (result.accepted ? <>
      <p>Predicted camera view · <strong>{result.view}</strong></p>
      <div style={{position:'relative',width:'fit-content',maxWidth:'100%'}}>
        <img src={url} alt="Research input" style={{display:'block',maxWidth:'100%',maxHeight:'50vh'}}/>
        {result.mask && <Mask mask={result.mask}/>}
      </div>
      <p>{result.mask?'Orange shows an experimental boundary estimate.':'No usable mask.'} This cannot establish whether a lesion is present or rule out disease.</p>
    </> : <p>{result.error || 'Image check rejected or uncertain. No view or mask shown.'}</p>)}</div>
  </article>;
}
