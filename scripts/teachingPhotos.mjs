// Run in the local checks image with only the research output folder mounted.
import {JSDOM} from 'jsdom';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
const subjects = {
  2:['lip','Lip examination'],3:['labialmucosa','Labial mucosa'],
  5:['buccalmucosa1','Buccal mucosa, first view'],6:['buccalmucosa2','Buccal mucosa, second view'],
  7:['gingiva','Gingiva'],8:['TongueDorsum','Dorsal tongue'],9:['TongueLeftMargin','Left tongue margin'],
  10:['TongueRightMargin','Right tongue margin'],11:['TongueVentral','Ventral tongue'],
  12:['MouthFloor','Floor of mouth'],13:['HardPalate','Hard palate'],14:['Oropharynx','Oropharynx (separate subsite)'],
  16:['HomogenousLeukoplakia','Homogeneous leukoplakia'],17:['Leukoplakia','Buccal leukoplakia'],
  18:['Nodularleukoplakia','Nodular leukoplakia'],19:['Erythroleukoplakia','Erythroleukoplakia']
};
const records=existsSync('/export/photos.json') ? JSON.parse(readFileSync('/export/photos.json','utf8')) : [];
mkdirSync('/export/photos',{recursive:true});
async function get(url) {
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(18000),
    headers:{'User-Agent':'AarogyaResearch/1.0 (local educational research)'}});
  if(!r.ok) throw Error('HTTP '+r.status);
  return r;
}
for(const [n,[slug,title]] of Object.entries(subjects)){
  const file='NIH_DOC_'+n+'_'+slug+'.jpg';
  const url='https://commons.wikimedia.org/wiki/File:'+file;
  const path='photos/'+file;
  if(records.some(item=>item.path===path) && existsSync('/export/'+path)) continue;
  try {
    const doc=new JSDOM(await (await get(url)).text()).window.document;
    const original=new URL(doc.querySelector('.fullImageLink a').href);
    if(!doc.querySelector('#PD-USGov-NIH, .licensetpl .licensetpl_short') ||
      !/public domain/i.test(doc.querySelector('.licensetpl')?.textContent || '') ||
      original.origin!=='https://upload.wikimedia.org' || !original.pathname.endsWith('/'+file)) throw Error('Review license or origin');
    const data=existsSync('/export/'+path) ? readFileSync('/export/'+path) :
      Buffer.from(await (await get(original.origin+original.pathname)).arrayBuffer());
    if(data.length>5e6 || data.readUInt16BE(0)!==0xffd8) throw Error('Image check failed');
    const credit=doc.querySelector('#fileinfotpl_aut')?.nextElementSibling?.textContent.trim() || 'NIH via Wikimedia Commons';
    writeFileSync('/export/'+path,data);
    records.push({id:'NIH'+n,country:'United States',kind:'photo',title,url,path,credit,
      sha256:createHash('sha256').update(data).digest('hex'),
      summary:'NIH oral examination guide. '+(n==='17'?'The source reports early squamous cell carcinoma on biopsy despite the clinical appearance of leukoplakia.':'Educational illustration only.'),
      access:'Wikimedia Commons marks this NIH image public domain. See original credit and rights notice.',
      limitations:'Local reference only. No training, test labels or diagnostic use. Review rights before redistribution.'});
    console.log(n,data.length);
  } catch(e) {console.log(n,e.message);}
  await wait(4000);
}
if(!records.length) throw Error('No verified images');
records.sort((a,b)=>Number(a.id.slice(3))-Number(b.id.slice(3)));
writeFileSync('/export/photos.json',JSON.stringify(records,null,2)+'\n');
