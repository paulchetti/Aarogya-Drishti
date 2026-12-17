import {dictionary as d} from './src/dictionary.ts'
import {evaluateScreening} from './src/triageEngine.ts'
import {OncologyKnowledgeRetriever} from './src/offlineSearch.ts'
const $=id=>document.getElementById(id)
const pretty=x=>JSON.stringify(x,null,2)
const search=new OncologyKnowledgeRetriever()
$('version').textContent='v'+d.version
$('preset').onchange=()=>{
  const n=$('preset').selectedIndex
  $('input').value=pretty({intake:{site:'cheek',lesion:'normal_mucosa',habits:n===1?['chutta']:[],
    ulcerDays:n===2?16:0,openingMm:40,neckLump:n===3,swallowingDifficulty:false},
    vision:{classification:'BENIGN',confidence:0.98}})
  $('result').textContent=''
}
$('preset').onchange()
for(const key of Object.keys(d).slice(2)) $('group').add(new Option(key,key))
$('group').onchange=()=>$('data').textContent=pretty(d[$('group').value])
$('group').onchange()
async function post(path,body){
  const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const data=await response.json()
  if(!response.ok) throw Error(data.error)
  return data
}
let revision=0
for(const id of ['input','lang','question','preset']) $(id).addEventListener('input',()=>{
  revision++
  $('result').textContent=$('answers').textContent=''
})
for(const id of ['local','api','search','ask']) $(id).onclick=async()=>{
  const screening=id==='local'||id==='api'
  const out=$(screening?'result':'answers')
  const lang=$('lang').value
  const start=revision
  out.textContent='Working…'
  try {
    if(screening){
      const {intake,vision}=JSON.parse($('input').value)
      const r=id==='local'?evaluateScreening(intake,vision):await post('analyze',{intake,vision,lang})
      if(start===revision) out.textContent=[r.provider||'Local',r.tier+' · '+r.score+' demo points',r.observation||r.counseling[lang],...r.flags.map(f=>f.id+' '+f[lang])].join('\n')
    }else{
      const question=$('question').value
      const r=id==='search'?{provider:'Local',cards:search.search(question)}:await post('ask',{question,lang})
      if(start!==revision)return
      out.textContent=r.provider+(r.cards.length?' · Related cards':' · No match')
      for(const c of r.cards){
        const p=document.createElement('p'),a=document.createElement('a')
        p.textContent=(r.citation===c.id?'★ ':'')+c.question[lang]+' '+c.answer[lang]+' '
        a.href=d.sources[c.source];a.textContent=c.id+' / '+c.source;a.target='_blank';a.rel='noreferrer'
        p.append(a);out.append(p)
      }
    }
  }catch(e){if(start===revision)out.textContent=e.message}
}
$('local').click()
$('search').click()
