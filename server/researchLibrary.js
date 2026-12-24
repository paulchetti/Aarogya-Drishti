import fs from 'node:fs';
import {createHash} from 'node:crypto';
import photos from '../knowledge/retrieved/photos.json' with {type:'json'};

const root = new URL('../knowledge/retrieved/',import.meta.url);
const cache = new Map();
function readCatalog(name) {
  const file = new URL('catalog/'+name+'.jsonl',root);
  if (!fs.existsSync(file)) return {items:[],date:null};
  const modified = fs.statSync(file).mtimeMs;
  if(cache.get(name)?.modified!==modified) {
    const meta=JSON.parse(fs.readFileSync(new URL('catalog/'+name+'.meta.json',root),'utf8'));
    const items=fs.readFileSync(file,'utf8').trim().split('\n').map(line=>{
      const row=JSON.parse(line);
      const text=[row.title,row.country,row.id,row.year,row.doi,row.journal,row.conditions?.join(' ')].join(' ').normalize('NFC').toLowerCase();
      const oncology=name==='trials' && /\b(?:cancers?|carcinomas?|malignan\w*|neoplasms?|oncolog\w*|tumou?rs?|oscc|hnscc|opscc|scchn|dysplasia|leukoplakia|erythroplakia|precancer\w*)\b/i.test([row.title,...(row.conditions||[])].join(' '));
      return {row,text,oncology};
    });
    items.sort((a,b)=>String(b.row.updated||b.row.year||'').localeCompare(String(a.row.updated||a.row.year||'')));
    cache.set(name,{items,modified,date:meta.date});
  }
  return cache.get(name);
}

export function mountResearchLibrary(app) {
  app.get('/api/library/coverage',(_req,res)=>{
    const snapshot={};
    for(const name of ['literature','trials']){
      const {items,date}=readCatalog(name);
      snapshot[name]={records:items.length,date};
      if(name==='trials') snapshot[name].posted=items.filter(x=>x.row.resultsPosted===true).length;
      if(name==='trials') snapshot[name].oncology=items.filter(x=>x.oncology).length;
    }
    res.set('Cache-Control','no-store').json(snapshot);
  });
  app.get('/api/library/photo/:id',(req,res)=>{
    const card=photos.find(row=>row.id===req.params.id);
    if (!card) return res.sendStatus(404);
    const path=new URL(card.path,root);
    if(!fs.existsSync(path)) return res.sendStatus(404);
    const bytes=fs.readFileSync(path);
    if(createHash('sha256').update(bytes).digest('hex')!==card.sha256) return res.sendStatus(409);
    return res.type('jpeg').send(bytes);
  });
  app.get('/api/library/search',(req,res)=>{
    const name=req.query.type==='trial'?'trials':'literature';
    const {items,date}=readCatalog(name);
    const words=String(req.query.q||'').slice(0,150).normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean);
    const offset=Math.max(0,parseInt(req.query.offset,10)||0);
    const matches=items.filter(({row,text,oncology})=>
      (name!=='trials'||req.query.oncology!=='1'||oncology) &&
      (name!=='literature'||!req.query.collection||(row.collection||'original')===req.query.collection) &&
      (!req.query.status || req.query.status===row.status) &&
      (req.query.posted!=='1'||row.resultsPosted===true) && words.every(word=>text.includes(word)));
    res.json({date,total:items.length,count:matches.length,rows:matches.slice(offset,offset+20).map(item=>item.row)});
  });
}
