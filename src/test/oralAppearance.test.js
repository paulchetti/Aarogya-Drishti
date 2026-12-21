import {it,expect,vi} from 'vitest';
import {measureAppearance} from '../services/oralReview';
import {screenOnDevice} from '../services/offlineOral';
import {webcrypto} from 'node:crypto';

function photo(side, pixel) {
  const data=new Uint8ClampedArray(side*side*4);
  for(let i=0;i<side*side;i++) data.set([...pixel(i%side,Math.floor(i/side)),255],4*i);
  return data;
}

it('reports grid contrast using usable pixels independently of tracing',()=>{
  const data=photo(30,(x,y)=>x<10 && y<10 ? [80,80,80] : x>=20 && y>=20 ? [205,205,205] : [150,55,55]);
  const mask=Uint8Array.from({length:900},(_,i)=>Number(i%30<10));
  const {frame}=measureAppearance(data,null,30);
  expect(frame.contrast).toEqual({darkest:0,brightest:8,difference:125});
  expect(frame.brightnessRange).toEqual([80,205]);
  expect(frame.colours[0]).toEqual({name:'red',percent:78});
  expect(measureAppearance(data,mask,30).frame).toEqual(frame);
});

it('discards clipped reflections and shadows from the denominator',()=>{
  const data=photo(30,x=>x<10 ? [255,255,255] : x<20 ? [10,10,10] : [220,155,155]);
  expect(measureAppearance(data,null,30).frame).toMatchObject({
    usablePercent:33,contrast:null,colours:[{name:'pink',percent:100}],
  });
});

it('returns a whole-frame description without identifying an oral image or contacting any server',async()=>{
  const fetch=vi.fn();
  vi.stubGlobal('fetch',fetch);
  vi.stubGlobal('crypto',webcrypto);
  vi.stubGlobal('Image',class {naturalWidth=400;naturalHeight=300;async decode(){}});
  const canvas={getContext:()=>({drawImage(){},getImageData:()=>({
    data:photo(canvas.width,x=>x%2 ? [185,95,95] : [124,52,52])
  })}),toDataURL:()=>'jpeg'};
  const create=vi.spyOn(document,'createElement').mockReturnValue(canvas);
  try {
    const {report,vision}=await screenOnDevice('sample');
    expect(report.appearance.area).toBe('frame');
    expect(report.appearance.frame.colours[0].name).toBe('red');
    expect(vision.oral).toBe('unverified');
    expect(fetch).not.toHaveBeenCalled();
  } finally {create.mockRestore();vi.unstubAllGlobals();}
});
