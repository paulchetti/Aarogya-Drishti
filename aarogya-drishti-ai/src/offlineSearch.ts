import {dictionary as d, check} from './dictionary.ts'
const stop = new Set('is what a the about to of how can do for i or my does are in it why if should when with and cancer oral mouth అంటే ఏమిటి నోటి క్యాన్సర్ ఉంటే'.split(' '))
const tokens = (s:string)=>(s.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)??[]).filter(t=>!stop.has(t))

export class OncologyKnowledgeRetriever {
  docs = d.qa_knowledge_base.map(card=>{
    const aliases = tokens(card.aliases)
    const words = [...aliases,...tokens(Object.values(card.question).join(' ')),...tokens(Object.values(card.answer).join(' '))]
    return {card,words,aliases}
  })
  search(query:string, limit=3) {
    check(typeof query==='string' && query.trim() && query.length<=500)
    const terms = new Set(tokens(query))
    const weights = new Map([...terms].map(t=>[t,1]))
    const avg = this.docs.reduce((sum,x)=>sum+x.words.length,0)/this.docs.length
    for(const {aliases} of this.docs) {
      if(aliases.some(t=>terms.has(t))) for(const t of aliases) if(!terms.has(t)) weights.set(t,0.2)
    }
    const scores = this.docs.map(()=>0)
    for(const [term,weight] of weights) {
      const counts = this.docs.map(x=>x.words.filter(w=>w===term).length)
      const df = counts.filter(Boolean).length
      const idf = Math.log(1+(counts.length-df+0.5)/(df+0.5))
      counts.forEach((tf,i)=>{
        scores[i]+=weight*idf*tf*2.2/(tf+1.2*(0.25+0.75*this.docs[i].words.length/avg))
      })
    }
    return this.docs.map(({card},i)=>({...card,score:scores[i]}))
      .filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,limit)
  }
}
