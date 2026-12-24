import assert from 'node:assert/strict';
import {retrieve} from '../knowledge/retrieve.js';
import {library,linkedSources,researchSearch} from '../knowledge/retrieved/index.js';
import development from '../knowledge/research-holdout.json' with {type:'json'};
import confirmation from '../knowledge/research-confirmation.json' with {type:'json'};
import blind from '../knowledge/research-blind.json' with {type:'json'};
import next from '../knowledge/research-audit-next.json' with {type:'json'};
import semantic from '../knowledge/research-semantic.json' with {type:'json'};
import {buildSearch} from '../knowledge/researchRank.js';
const prior=buildSearch(library,false);
const results=[];
for(const [split,examples] of Object.entries({development:[...development,...confirmation,...blind,...next],blind:semantic})){

for(const {expected} of examples)for(const id of expected)assert.ok(library.some(r=>r.id===id),id);
for(const [name,search] of Object.entries({previous:q=>prior(q,'',linkedSources(retrieve(q))),researchSearch:q=>researchSearch(q,'',true)})){
  for(const lang of ['en','te']){
    let positive=0,top1=0,top5=0,negative=0,rejected=0;
    for(const {query,expected} of examples){
      if((/\p{Script=Telugu}/u.test(query)?'te':'en')!==lang)continue;
      const ids=search(query).map(r=>r.id);
      if(expected.length){
        positive++;
        if(expected.includes(ids[0]))top1++;
        if(ids.slice(0,5).some(id=>expected.includes(id)))top5++;
      }else{
        negative++;
        if(!ids.length)rejected++;
      }
    }
    results.push({split,name,lang,positive,top1,top5,negative,rejected});
  }
}
}
console.log(JSON.stringify({records:library.length,results},null,2));

