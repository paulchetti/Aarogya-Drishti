import React, {useEffect, useRef, useState} from 'react';

const clamp = value => Math.max(0, Math.min(1, value));

export function cropBounds(width, height, zoom, x, y) {
  const w = Math.round(width / zoom);
  const h = Math.round(height / zoom);
  return {left: Math.round((width - w) * clamp(x)), top: Math.round((height - h) * clamp(y)), w, h};
}

const button = {padding:'9px 12px', borderRadius:8, background:'#e0f2fe', color:'#075985', border:0, fontWeight:600};
const controls = {display:'flex', gap:8, flexWrap:'wrap', marginBlock:10, alignItems:'center'};

export default function PhotoCrop({source, current, onChange, disabled, te}) {
  const [editing, setEditing] = useState(false);
  return <div style={controls}>
    <strong style={{width:'100%',fontSize:14}} aria-live="polite">
      {source === current
        ? (te ? 'పూర్తి ఫోటో ఎంచుకున్నారు' : 'Full photo selected')
        : (te ? 'ఎంచుకున్న భాగం మాత్రమే విశ్లేషించబడుతుంది' : 'Only the selected area will be analysed')}
    </strong>
    <button type="button" disabled={disabled} style={button} onClick={() => setEditing(true)}>
      {te ? 'జూమ్ చేసి ప్రాంతాన్ని ఎంచుకోండి' : 'Zoom and select area'}
    </button>
    {source !== current && <button type="button" disabled={disabled} style={button} onClick={() => onChange(source)}>
      {te ? 'పూర్తి ఫోటోను పునరుద్ధరించండి' : 'Restore full photo'}
    </button>}
    {editing && <Editor source={source} te={te} close={() => setEditing(false)} onChange={onChange}/>}
  </div>;
}

function Editor({source, te, close, onChange}) {
  const dialog = useRef(null);
  const image = useRef(null);
  const drag = useRef(null);
  const [size, setSize] = useState(null);
  const [zoom, setZoom] = useState(1.5);
  const [position, setPosition] = useState({x:0.5, y:0.5});
  const [error, setError] = useState(false);
  const {x,y} = position;
  const area = size && cropBounds(size.width, size.height, zoom, x, y);
  const small = area && Math.min(area.w, area.h) < 128;

  useEffect(() => {
    const modal = dialog.current;
    if (modal.showModal) modal.showModal();
    else modal.open = true;
    return () => modal.close?.();
  }, []);

  function pan(event) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId || zoom <= 1) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setPosition({
      x:clamp(start.x - (event.clientX - start.left) / (rect.width * (zoom - 1))),
      y:clamp(start.y - (event.clientY - start.top) / (rect.height * (zoom - 1))),
    });
  }

  function apply() {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = area.w;
      canvas.height = area.h;
      canvas.getContext('2d').drawImage(image.current, area.left, area.top, area.w, area.h, 0, 0, area.w, area.h);
      const result = canvas.toDataURL('image/jpeg', 0.95);
      if (result === 'data:,') throw new Error('Canvas size exceeded');
      onChange(result);
      close();
    } catch {
      setError(true);
    }
  }

  return <dialog ref={dialog} aria-label={te ? 'ప్రాంతాన్ని ఎంచుకోండి' : 'Select photo area'} onCancel={close}
    style={{width:'min(92vw, 620px)', maxHeight:'92dvh', overflow:'auto', margin:'auto', padding:16, border:0, borderRadius:14, color:'#0f172a', background:'white'}}>
    <strong>{te ? 'ఫోటోను లాగి ప్రాంతాన్ని ఎంచుకోండి' : 'Drag the photo to frame the area'}</strong>
    <p style={{fontSize:14,marginBlock:8}}>{te ? 'ఎంచుకున్న భాగం మాత్రమే విశ్లేషణకు, సేవ్ చేయడానికి ఉపయోగించబడుతుంది.' :
      'Only the visible area will be used for analysis and saving. Changing the photo clears previous results and markings.'}</p>
    <div style={{width:size ? `min(100%, ${44 * size.width / size.height}dvh)` : '100%', margin:'auto', overflow:'hidden', touchAction:'none', cursor:'grab', background:'#0f172a'}}
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {x,y,id:event.pointerId,left:event.clientX,top:event.clientY};
      }}
      onLostPointerCapture={() => {drag.current = null;}} onPointerMove={pan}>
      <img ref={image} src={source} alt={te ? 'పూర్తి ఫోటో' : 'Full photo for cropping'} draggable={false}
        onLoad={({target}) => setSize({width:target.naturalWidth, height:target.naturalHeight})}
        onError={() => setError(true)}
        style={{display:'block', width:'100%', height:'auto', pointerEvents:'none', transform:`scale(${zoom})`, transformOrigin:`${x*100}% ${y*100}%`}}/>
    </div>
    <label style={{display:'block', marginTop:12}}>
      {te ? 'జూమ్' : 'Zoom'} · {zoom.toFixed(1)}×
      <input aria-label={te ? 'జూమ్' : 'Zoom'} type="range" min="1" max="6" step="0.1" value={zoom}
        style={{width:'100%',accentColor:'#0f766e'}} onChange={event => setZoom(Number(event.target.value))}/>
    </label>
    <div style={controls}>
      {['x','y'].map(axis => <label key={axis} style={{flex:1}}>
        {axis === 'x' ? (te ? 'ఎడమ / కుడి' : 'Left / right') : (te ? 'పైకి / కిందకి' : 'Up / down')}
        <input type="range" min="0" max="1" step="0.01" disabled={zoom===1} value={position[axis]}
          style={{width:'100%',accentColor:'#0f766e'}} onChange={event => setPosition({...position,[axis]:Number(event.target.value)})}/>
      </label>)}
    </div>
    {area && <small>{area.w} × {area.h} px</small>}
    {small && <p role="alert">{te ? 'జూమ్ తగ్గించండి.' : 'Zoom out to keep at least 128 pixels on each side.'}</p>}
    {error && <p role="alert">{te ? 'వేరే ఫోటోను ప్రయత్నించండి.' : 'Unable to crop this photo. Please try a different image.'}</p>}
    <div style={controls}>
      <button type="button" style={button} onClick={close}>{te ? 'రద్దు' : 'Cancel'}</button>
      <button type="button" disabled={!area || small || error} style={{...button,background:'#0f766e',color:'white'}}
        onClick={zoom === 1 ? () => {onChange(source); close();} : apply}>{te ? 'ఎంచుకున్న భాగాన్ని ఉపయోగించండి' : 'Use selected area'}</button>
    </div>
  </dialog>;
}
