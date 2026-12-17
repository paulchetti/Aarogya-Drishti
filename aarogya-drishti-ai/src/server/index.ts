import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {dictionary as d,check} from '../dictionary.ts'
import {evaluateScreening} from '../triageEngine.ts'
import {ask,analyze} from './slmAdapter.ts'

const assets=new Map<string,string>()
for(const path of ['index.html','styles.css','app.js','oncology_dictionary.json','src/dictionary.ts','src/triageEngine.ts','src/offlineSearch.ts']) {
  const data=readFileSync(new URL('../../'+path,import.meta.url),'utf8')
  assets.set('/'+path,path.endsWith('.ts')?stripTypeScriptTypes(data):data)
}
export function server() {
  return createServer(async(req,res)=>{
    const path=req.url==='/'?'/index.html':req.url!
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'")
    function send(data:unknown,status=200,type='application/json'){
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8'})
      res.end(type==='application/json'?JSON.stringify(data):data)
    }
    try {
      if(req.method==='GET'){
        if(path==='/api/health') return send({status:'ok',dictionary_version:d.version,qa_count:d.qa_knowledge_base.length,lesion_count:d.lesion_types.length})
        if(path==='/api/dictionary'||path==='/oncology_dictionary.json') return send(d)
        if(assets.has(path)) return send(assets.get(path),200,path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':path.endsWith('.json')?'text/plain':'text/javascript')
      }
      if(req.method==='POST' && ['/api/ask','/api/analyze','/api/triage'].includes(path)){
        if(req.headers['content-type']?.split(';')[0]!=='application/json') return send({error:'Expected JSON'},415)
        let raw=''
        req.setEncoding('utf8')
        for await(const chunk of req){
          raw+=chunk
          if(raw.length>16384) return send({error:'Too large'},413)
        }
        const body=JSON.parse(raw)
        check(body && typeof body==='object')
        const {intake,vision,question,lang='en'}=body
        check(lang==='en'||lang==='te')
        if(path==='/api/ask') return send(await ask(question,lang))
        if(path==='/api/triage') return send(evaluateScreening(intake,vision))
        return send(await analyze(intake,vision,lang))
      }
      send({error:'Not found'},404)
    } catch(error) {
      if(error instanceof SyntaxError || error instanceof RangeError) return send({error:'Invalid or incomplete input'},400)
      send({error:'Internal error'},500)
    }
  })
}
if(import.meta.main){
  const port=Number(process.env.PORT||8787)
  server().listen(port,'127.0.0.1',()=>console.log('Clinical demo http://127.0.0.1:'+port))
}
