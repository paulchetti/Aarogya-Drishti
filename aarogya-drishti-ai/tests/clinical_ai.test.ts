import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluateScreening as run} from '../src/triageEngine.ts'
import {classes,dictionary as d} from '../src/dictionary.ts'
import {OncologyKnowledgeRetriever} from '../src/offlineSearch.ts'
import {server} from '../src/server/index.ts'
import {createProvider,ask} from '../src/server/slmAdapter.ts'
const intake={site:'lip',lesion:'normal_mucosa',habits:[],ulcerDays:0,openingMm:35,neckLump:false,swallowingDifficulty:false}
test('tiers and boundaries',()=>{
  assert.equal(run(intake).tier,'LOW')
  assert.equal(run({...intake,habits:['gutka']}).tier,'MODERATE')
  assert.equal(run({...intake,ulcerDays:13}).tier,'MODERATE')
  assert.equal(run({...intake,ulcerDays:14}).tier,'HIGH')
  assert.equal(run({...intake,openingMm:34}).tier,'HIGH')
  assert.equal(run({...intake,neckLump:true},{classification:'BENIGN',confidence:1}).tier,'URGENT')
  assert.equal(run(intake,{classification:'SUSPICIOUS_MALIGNANCY'}).flags[0].id,'RF08')
  assert.equal(run(intake,{classification:'OPMD_HIGH_RISK'}).tier,'HIGH')
})
test('missing or unexpected inputs are rejected',()=>{
  assert.throws(()=>run({...intake,openingMm:NaN}))
  assert.throws(()=>run({...intake,habits:['unknown']}))
  assert.throws(()=>run(intake,{classification:'NORMAL',confidence:2}))
  assert.throws(()=>run({...intake,habits:new Array(1)}),RangeError)
  const misplaced={...intake,vision:{classification:'SUSPICIOUS_MALIGNANCY'}}
  assert.throws(()=>run(misplaced),RangeError)
})
test('dictionary IDs, rule matches and tier floors agree with simulated intake',()=>{
  for(const list of [d.sub_sites,d.lesion_types,d.risk_factors,d.red_flag_rules,d.qa_knowledge_base]){
    assert.equal(new Set(list.map(x=>x.id)).size,list.length)
  }
  for(const {id:site} of d.sub_sites) assert.equal(run({...intake,site}).tier,'LOW')
  for(const {id,weight} of d.risk_factors) assert.equal(run({...intake,habits:[id]}).score,weight)
  for(const rule of d.red_flag_rules){
    const values=Array.isArray(rule.value)?rule.value:[rule.op==='lt'?Number(rule.value)-1:rule.value]
    for(const value of values){
      const result=rule.field==='vision'
        ? run(intake,{classification:value as 'SUSPICIOUS_MALIGNANCY'})
        : run({...intake,[rule.field]:value})
      assert.deepEqual(result.flags.map(f=>f.id),[rule.id])
      assert.equal(result.tier,rule.tier)
      assert.ok(result.counseling.en && result.counseling.te)
    }
  }
  const combined=run({...intake,ulcerDays:14,neckLump:true,swallowingDifficulty:true})
  assert.equal(combined.tier,'URGENT')
  assert.deepEqual(combined.flags.map(f=>f.id),['RF01','RF03','RF07'])
})
test('vision labels match main portal when both projects are present',async t=>{
  const url=new URL('../../shared/oralScreening.js',import.meta.url)
  const {existsSync}=await import('node:fs')
  if(!existsSync(url)) return t.skip('Standalone workbench')
  const {ORAL_SCREENING_CLASSIFICATIONS}=await import(url.href)
  assert.deepEqual(classes,ORAL_SCREENING_CLASSIFICATIONS)
})
const search=new OncologyKnowledgeRetriever()
test('all 36 bilingual card titles retrieve their own card first',()=>{
  for(const {card} of search.docs) for(const title of Object.values(card.question)){
    assert.equal(search.search(title)[0]?.id,card.id)
  }
})
for(const [term,id] of [['biopsy','QA07'],['చుట్ట','QA01'],['నోరు తెరవడం','QA06'],['gutka','QA02'],['బయాప్సీ','QA07']]){
  test(term,()=>assert.equal(search.search(term)[0].id,id))
}
test('offline fallback',async()=>{
  const result=await ask('biopsy','te',createProvider('ollama','http://127.0.0.1:1'))
  assert.equal(result.provider,'offline_dictionary_fallback')
  assert.match(result.answer,/కణజాలం/)
  assert.deepEqual(search.search('xyzzy'),[])
})
test('provider accepts only exact citations',async t=>{
  const mock=t.mock.method(globalThis,'fetch',async()=>Response.json({message:{content:'QA07'},choices:[{message:{content:'invented'}}]}))
  assert.equal((await ask('biopsy','en',createProvider('ollama'))).provider,'ollama')
  assert.equal((await ask('biopsy','en',createProvider('llamacpp'))).provider,'offline_dictionary_fallback')
  assert.equal(mock.mock.callCount(),2)
})
test('API and browser modules',async t=>{
  const app=server()
  await new Promise<void>(resolve=>app.listen(0,'127.0.0.1',resolve))
  t.after(()=>{app.close()})
  const address=app.address()
  assert.ok(address && typeof address==='object')
  const url='http://127.0.0.1:'+address.port
  for(const path of ['/','/app.js','/styles.css','/src/dictionary.ts','/src/triageEngine.ts','/src/offlineSearch.ts','/oncology_dictionary.json','/api/dictionary','/api/health']){
    const res=await fetch(url+path)
    assert.equal(res.status,200)
    if(path.endsWith('json')) assert.match(res.headers.get('content-type')!,/application\/json/)
    await res.text()
  }
  const post=(path:string,body:unknown)=>fetch(url+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  assert.equal((await post('triage',{})).status,400)
  assert.equal((await (await post('triage',{intake})).json()).tier,'LOW')
  assert.match((await (await post('analyze',{intake})).json()).observation,/LOW/)
  assert.equal((await (await post('ask',{question:'gutka'})).json()).citation,'QA02')
})
