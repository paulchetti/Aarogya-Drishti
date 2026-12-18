import React,{useEffect,useRef} from 'react';
import {side} from '../../../shared/oralVision';

export function Mask({mask}) {
  const canvas=useRef(null);
  useEffect(()=>{
    const ctx=canvas.current.getContext('2d');
    const data=ctx.createImageData(side,side);
    mask.forEach((v,i)=>{if(v) data.data.set([255,175,20,110],i*4);});
    ctx.putImageData(data,0,0);
  },[mask]);
  return <canvas ref={canvas} width={side} height={side} aria-label="Experimental segmentation"
    style={{width:'100%',height:'100%',position:'absolute',inset:0,pointerEvents:'none'}}/>;
}

export default function Outline({url,points,onChange,disabled,mask}) {
  return <div style={{marginBlock:12}}>
    <p>Optional manual segmentation. Tap at least three points around the boundary, in order. The last point connects to the first.</p>
    <div style={{position:'relative',width:'fit-content',maxWidth:'100%'}}>
      <img src={url} alt="Trace the area of interest" style={{display:'block',maxWidth:'100%',maxHeight:'60vh',cursor:'crosshair'}}
        onClick={e=>{
          if(disabled || points.length>=256) return;
          const r=e.currentTarget.getBoundingClientRect();
          onChange([...points,{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}]);
        }}/>
      {mask && <Mask mask={mask}/>}
      <svg style={{position:'absolute',inset:0,pointerEvents:'none',width:'100%',height:'100%'}} viewBox="0 0 100 100" preserveAspectRatio="none">
        <polygon points={points.map(p=>[p.x*100,p.y*100].join(',')).join(' ')} fill="#00ffff33" stroke="cyan" strokeWidth=".5"/>
        {points.map((p,i)=><circle key={i} cx={100*p.x} cy={100*p.y} r=".8" fill="white" stroke="#054e4e" strokeWidth=".3"/>)}
      </svg>
    </div>
    <button type="button" disabled={disabled||!points.length} onClick={()=>onChange(points.slice(0,-1))}>Undo point</button>{' '}
    <button type="button" disabled={disabled||!points.length} onClick={()=>onChange([])}>Clear outline</button> · {points.length} points
  </div>;
}
