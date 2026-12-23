import React, {useState} from 'react';

const sites = {
  cheek:['Cheek','చెంప'], lip:['Lip','పెదవి'], tongue:['Tongue','నాలుక'],
  dental_arch:['Dental arch','దంతాల వరుస'],
};
const folders = {
  normal:['Normal','సాధారణం'], variation:['Variation','వైవిధ్యం'],
  opmd:['OPMD','ఓపీఎండీ'], oral_cancer:['Oral cancer','నోటి క్యాన్సర్'],
};
const annotations = {
  annotated:['Resembles marked examples','గుర్తు పెట్టిన ఉదాహరణలను పోలి ఉంది'],
  unmarked:['Resembles unmarked examples','గుర్తు పెట్టని ఉదాహరణలను పోలి ఉంది'],
};

function TileMap({image, grid, te}) {
  const [visible, setVisible] = useState(true);
  const cells = grid.flat();
  const count = cells.filter(Boolean).length;
  const description = te ? `64 గడుల్లో ${count} గడులను నమూనా గుర్తించింది` :
    `The model highlighted ${count} of 64 cells`;
  return <figure style={{margin:'8px 0'}}>
    <div style={{position:'relative',maxWidth:480,margin:'auto'}}>
      <img style={{display:'block',width:'100%',height:'auto'}} src={image}
        alt={te?'పరిశోధన కోసం నోటి ఫోటో':'Oral photo submitted for research'}/>
      {visible && <svg role="img" aria-label={description} viewBox="0 0 8 8" preserveAspectRatio="none"
        style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'}}>
        {cells.map((v,i)=><rect key={i} x={i%8} y={Math.floor(i/8)} width="1" height="1"
          stroke={v?'#ffed84':'#ffffff70'} strokeWidth={v?2:1} vectorEffect="non-scaling-stroke"
          fill={v?'#ffbf0066':'none'}/>)}
      </svg>}
    </div>
    <figcaption>{description}. {te ? 'ప్రయోగాత్మక పటం మాత్రమే. ఇది గాయం హద్దు కాదు.' :
      'The grid was trained only on marked examples. Highlights do not establish lesion boundaries.'}</figcaption>
    <button type="button" style={{minHeight:44,paddingInline:12}} onClick={()=>setVisible(v=>!v)}>
      {visible ? (te?'గడులు దాచండి':'Hide grid') : (te?'గడులు చూపండి':'Show grid')}
    </button>
  </figure>;
}

export default function DictionaryResearch({image,pilot,te=false}) {
  if (!pilot || pilot.research_only!==true || pilot.clinical_decision!==null) return null;
  const quality = pilot.quality_annotation_predictions;
  const grid = pilot.experimental_grid_8x8;
  const canShow = pilot.showGrid===true && typeof image==='string' &&
    /^data:image\/(jpeg|png|webp);base64,/i.test(image) &&
    Array.isArray(grid) && grid.length===8 && grid.every(row=>Array.isArray(row) &&
      row.length===8 && row.every(v=>v===0 || v===1));
  const label = (map,key) => typeof key==='string' && Object.hasOwn(map,key)
    ? map[key][te?1:0] : te?'అందుబాటులో లేదు':'Unavailable';
  const fields = [
    [te?'నోటి భాగం అంచనా':'Possible oral site',label(sites,pilot.site_candidate)],
    [te?'నీడ':'Shadow annotation',label(annotations,quality?.shadow)],
    [te?'అస్పష్టత':'Out-of-focus annotation',label(annotations,quality?.['out of focus'])],
    [te?'పోలిక ఉన్న డేటా ఫోల్డర్':'Training folder resemblance',label(folders,pilot.dataset_folder_prediction)],
  ];
  const heading = te?'పరిశోధన కోసం మాత్రమే':'Experimental photo analysis';
  return <section data-no-print aria-label={heading} lang={te?'te':'en'}
    style={{marginBlock:16,padding:16,border:'1px solid #b3c7dd',borderRadius:12,background:'#f5f9ff',color:'#16334e',lineHeight:1.5}}>
    <h3 style={{margin:0}}>{heading}</h3>
    <p><strong>{te?'వైద్య నిర్ణయాలకు వాడకండి.':'Research only. Do not use for clinical decisions.'}</strong>{' '}
      {te?'ఇది నోటి ఫోటో అని భావిస్తుంది. ఫోల్డర్ పోలిక వ్యాధిని నిర్ధారించదు. క్యాన్సర్ లేదని చెప్పలేదు. నమ్మక శాతం అందుబాటులో లేదు.' :
        'The model assumes an oral photo. Folder similarity cannot confirm disease or rule out cancer. No calibrated confidence is available.'}</p>
    <dl>{fields.map(([name,value])=><div key={name} style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap',paddingBlock:6,borderBottom:'1px solid #d5e2ee'}}>
      <dt style={{fontWeight:600}}>{name}</dt><dd style={{margin:0}}>{value}</dd>
    </div>)}</dl>
    {canShow && <TileMap image={image} grid={grid} te={te}/>}
  </section>;
}
