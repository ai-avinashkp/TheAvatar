import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.jpg':'image/jpeg','.png':'image/png'}
const port=Number(process.env.PORT || 5173)
const host='127.0.0.1:'+port
// Only deliver rendered frames to waiting local viewers. No disk writes or frame queue.
const viewers=new Set()
async function relay(req,res){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  if(req.headers['sec-fetch-site']!=='same-origin')return res.writeHead(403).end()
  if(req.method==='GET'){
    const timer=setTimeout(()=>res.writeHead(204).end(),1500)
    res.on('close',()=>{clearTimeout(timer);viewers.delete(res)})
    viewers.add(res)
    return
  }
  if(req.method!=='POST'||req.headers.origin!=='http://'+host||
     req.headers['content-type']!=='image/jpeg')return res.writeHead(403).end()
  const chunks=[]
  let bytes=0
  for await(const chunk of req){
    bytes+=chunk.length
    if(bytes>2_000_000)return res.writeHead(413).end()
    chunks.push(chunk)
  }
  const frame=Buffer.concat(chunks)
  const count=viewers.size
  for(const viewer of viewers)viewer.writeHead(200,{'Content-Type':'image/jpeg'}).end(frame)
  viewers.clear()
  res.end(String(count))
}
function openOrbit(){
  const url='http://'+host+(process.argv.includes('--obs')?'/?obs=1':'')
  console.log(url)
  if(process.platform==='win32' && process.argv.includes('--open')){
    if(process.argv.includes('--obs')){
      const chrome=[process.env.ProgramFiles,process.env.LOCALAPPDATA,process.env['ProgramFiles(x86)']]
        .filter(Boolean).map(dir=>join(dir,'Google','Chrome','Application','chrome.exe')).find(existsSync)
      if(chrome){
        const window=spawn(chrome,['--app='+url],{detached:true,stdio:'ignore'})
        window.on('error',()=>console.log('Open '+url+' in Chrome or Edge.'))
        window.unref()
        return
      }
    }
    spawn('explorer.exe',[url],{windowsHide:true}).on('error',()=>console.log('Open '+url+' in Chrome or Edge.'))
  }
}
createServer(async(req,res)=>{
  const file=req.url.split('?')[0].slice(1)||'index.html'
  try{
    if(req.headers.host!==host)throw Error()
    if(file==='frame')return await relay(req,res)
    if(file.includes('..') || !/^(obs.html|index.html|style.css|app.js|motion.js|portrait.js|rig.js|worker.js|(assets|node_modules)\/[\w@./-]+)$/.test(file)) throw Error()
    const data=await readFile(new URL(file,import.meta.url))
    res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream',
      'Cross-Origin-Resource-Policy':'same-origin',
      'Content-Security-Policy':"default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; frame-ancestors 'none'"+(file==='obs.html'?"; style-src 'self' 'unsafe-inline'":""),
      'Permissions-Policy':'microphone=(), camera=(self)'})
    res.end(data)
  }catch{res.writeHead(404).end()}
}).on('error',async error=>{
  if(error.code==='EADDRINUSE'&&process.argv.includes('--open')){
    const response=await fetch('http://'+host,{redirect:'error',signal:AbortSignal.timeout(3000)})
    if((await response.text()).includes('<title>Orbit • Avatar Studio</title>'))return openOrbit()
  }
  throw error
}).listen(port,'127.0.0.1',openOrbit)
