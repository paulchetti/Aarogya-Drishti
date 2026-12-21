// Engineering heuristics only. A passing frame may still be unrelated to the mouth.
export function inspectFrame(rgba, width, height) {
  const luminance = new Float32Array(width * height);
  let total = 0, dark = 0, clipped = 0, edges = 0;
  for (let i=0; i<luminance.length; i++) {
    const offset = i*4;
    const y = 0.299*rgba[offset]+0.587*rgba[offset+1]+0.114*rgba[offset+2];
    luminance[i] = y;
    total += y;
    if (y < 25) dark++;
    if (y >= 248) clipped++;
  }
  for (let y=1;y<height-1;y++) for (let x=1;x<width-1;x++) {
    const i=y*width+x;
    const diff=4*luminance[i]-luminance[i-1]-luminance[i+1]-luminance[i-width]-luminance[i+width];
    edges+=diff*diff;
  }
  const brightness = Math.round(total/luminance.length);
  const glare = Math.round(100*clipped/luminance.length);
  const detail = Math.round(edges/((width-2)*(height-2)));
  const issue = brightness<35 ? 'Too dark. Add diffuse light.' :
    brightness>225 || glare>12 ? 'Too much glare. Change the lighting angle.' :
    detail<25 ? 'Low detail. Hold steady and refocus.' : '';
  return {brightness, glare, detail, darkPercent:Math.round(100*dark/luminance.length), issue};
}
