// Pixel statistics are descriptive and never enter the referral rules.
function colourName(r,g,b,light) {
  const max=Math.max(r,g,b), range=max-Math.min(r,g,b);
  if (range < 20) return light>=175 && r>=b && g>=b ? 'cream' : 'grey';
  const hue=(360+60*(max===r ? (g-b)/range : max===g ? 2+(b-r)/range : 4+(r-g)/range))%360;
  if (hue<15 || hue>=335) return light>135 && range/max<.62 ? 'pink' : 'red';
  if (hue<45) return light<125 ? 'brown' : range/max<.28 ? 'cream' : 'orange';
  return hue<70 ? 'yellow' : hue<165 ? 'green' : hue<255 ? 'blue' : 'purple';
}

function frameStats(grid, counts, n) {
  const lights=grid.flat().sort((a,b)=>a-b);
  const usable=lights.length;
  const colours=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,2)
    .map(([name,count])=>({name,percent:Math.round(100*count/usable)}))
    .filter(c=>c.percent>0);
  // Each compared cell must have at least a third of its pixels usable.
  const cells=grid.map((cell,index)=>{
    if (cell.length < n/27) return null;
    cell.sort((a,b)=>a-b);
    return {index,light:cell[Math.floor(cell.length/2)]};
  }).filter(Boolean).sort((a,b)=>a.light-b.light);
  const first=cells[0], last=cells.at(-1);
  const difference=cells.length>=2 ? Math.round(last.light-first.light) : 0;
  return {
    colours, usablePercent:Math.round(100*usable/n),
    brightnessRange:[.1,.9].map(q=>Math.round(lights[Math.floor(q*(usable-1))])),
    contrast:difference>=15 ? {brightest:last.index,darkest:first.index,difference} : null,
  };
}

// Compare an operator trace to its nearby border, or describe the whole frame.
export function measureAppearance(rgba, mask, side = 128) {
  const n = side * side;
  if (rgba?.length !== 4*n || (mask && mask.length !== n)) return null;
  const border = new Uint8Array(n);
  if (mask) {
    for (let i=0; i<n; i++) if (mask[i]) {
      const x=i%side, y=Math.floor(i/side);
      for (let dy=-4;dy<=4;dy++) for (let dx=-4;dx<=4;dx++) {
        if (x+dx>=0 && x+dx<side && y+dy>=0 && y+dy<side) border[i+dy*side+dx]=1;
      }
    }
  }
  const samples = [[],[]];
  const grid=Array.from({length:9},()=>[]);
  const counts={};
  for(let i=0;i<n;i++) {
    const group = mask && !mask[i] ? 1 : 0;
    const r=rgba[4*i], g=rgba[4*i+1], b=rgba[4*i+2];
    const light=.299*r+.587*g+.114*b;
    // Ignore deep shadow and near-clipped reflections.
    if(light<35 || light>235 || (r>250 && g>235)) continue;
    const colour=colourName(r,g,b,light);
    counts[colour]=(counts[colour]||0)+1;
    grid[3*Math.floor(3*Math.floor(i/side)/side)+Math.floor(3*(i%side)/side)].push(light);
    if (group && !border[i]) continue;
    samples[group].push([light,r-(g+b)/2,Math.max(r,g,b)-Math.min(r,g,b)]);
  }
  if (samples[0].length<64 || (mask && samples[1].length<48)) return null;
  const median = (group,k) => {
    const sorted=samples[group].map(a=>a[k]).sort((a,b)=>a-b);
    return sorted[Math.floor(sorted.length/2)];
  };
  const light=median(0,0), red=median(0,1), spread=median(0,2);
  // Engineering colour bins, not lesion classes or calibrated tissue values.
  const tone = mask
    ? light-median(1,0)>24 && spread<median(1,2)-12 ? 'pale'
      : red-median(1,1)>22 ? 'red'
      : light-median(1,0)<-25 ? 'dark' : 'unclear'
    : light>160 && spread<42 ? 'light' : red>35 ? 'warm' : 'mixed';
  return {area:mask?'outline':'frame',tone,brightness:Math.round(light),frame:frameStats(grid,counts,n)};
}

// Only explicit observations are used. Never parse arbitrary history as a
// clinical finding or infer absence from a missing value.
export function reviewPriority(symptoms, observations = {}) {
  const reported = new Set(Array.isArray(symptoms) ? symptoms : []);
  const reasons = [];
  if (reported.has('swallowingDifficulty')) reasons.push('swallowing');
  if (observations.unexplainedUlcer === true) reasons.push('ulcer');
  if (observations.neckLump === true) reasons.push('neck');
  if (observations.red === true || observations.mixed === true) reasons.push('red');
  if (observations.growth === true) reasons.push('growth');
  if (reasons.length) return {level:'urgent',reasons};
  if (reported.has('white_patch') || reported.has('red_patch') || reported.has('ulcer') ||
      observations.persistent === true || observations.white === true ||
      observations.blanching === true || reported.has('neckLump') || reported.has('growth')) {
    return {level:'prompt',reasons:['exam']};
  }
  return {level:'unassigned',reasons:[]};
}

export function referenceTopics(observations = {}, symptoms = []) {
  const topics=[];
  if (observations.white === true) topics.push('white');
  if (observations.red === true || observations.mixed === true) topics.push('red');
  if (observations.blanching === true && Array.isArray(symptoms) && symptoms.includes('trismus')) topics.push('fibrosis');
  if (observations.unexplainedUlcer === true || observations.growth === true) topics.push('ulcer');
  return topics;
}
