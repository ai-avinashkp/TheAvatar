import {mkdir,writeFile,readFile,rename} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'

const name='Orbit Avatar'
const url='http://127.0.0.1:5173/obs.html'
const running=()=>process.platform==='win32'&&/obs64\.exe/i.test(
  execFileSync('tasklist.exe',['/fi','IMAGENAME eq obs64.exe','/nh'],{encoding:'utf8',windowsHide:true}))

export async function waitForOrbit(address=url){
  const deadline=Date.now()+90000
  while(Date.now()<deadline){
    let html
    try{
      const response=await fetch(address,{redirect:'error',signal:AbortSignal.timeout(2000)})
      if(response.ok)html=await response.text()
    }catch{
      await delay(1000)
      continue
    }
    if(!html?.includes('<title>Orbit output</title>')||!html.includes("fetch('/frame')"))
      throw Error('Port 5173 is serving a different page. Close that server and restart Orbit.')
    return
  }
  throw Error('Orbit did not start. Check the studio terminal and try again.')
}

export async function setup(directory,isRunning=running){
  const source={
    id:'browser_source',versioned_id:'browser_source',name:'Orbit output',
    uuid:randomUUID(),enabled:true,muted:true,
    settings:{url,is_local_file:false,
      width:1280,height:720,fps:30,fps_custom:true,shutdown:false,reroute_audio:false}
  }
  const item={name:source.name,source_uuid:source.uuid,id:1,visible:true,locked:true,
    align:5,pos:{x:0,y:0},scale:{x:1.5,y:1.5},scale_ref:{x:1920,y:1080},
    pos_rel:{x:-16/9,y:-1},scale_rel:{x:1.5,y:1.5},rot:0,bounds_type:0}
  const scene={id:'scene',versioned_id:'scene',name,uuid:randomUUID(),
    settings:{id_counter:1,custom_size:false,items:[item]}}
  const collection={name,current_scene:name,current_program_scene:name,scene_order:[{name}],
    sources:[scene,source],groups:[],transitions:[],current_transition:'Fade',
    transition_duration:300,version:2,'virtual-camera':{type2:3}}
  await mkdir(directory,{recursive:true})
  const file=join(directory,'Orbit_Avatar.json')
  try{
    await writeFile(file,JSON.stringify(collection,null,2),{flag:'wx'})
    console.log('Created the Orbit Avatar collection.')
  }catch(error){
    if(error.code!=='EEXIST')throw error
    const original=await readFile(file,'utf8')
    const saved=JSON.parse(original)
    const target=saved.sources?.find(s=>s.id==='scene'&&s.name===name)
    const settings=target?.settings
    if(saved.name!==name||!Array.isArray(settings?.items))throw Error('Unexpected OBS collection. No changes made.')
    const existing=saved.sources.find(s=>s.id===source.id&&s.settings?.url===source.settings.url)
    const installed=existing&&settings.items.find(i=>i.source_uuid?i.source_uuid===existing.uuid:i.name===existing.name)
    if(saved.current_program_scene!==name||settings.items.some(i=>i!==installed&&i.visible!==false))
      throw Error('Custom scene or sources found. Preview Orbit Avatar in OBS before starting the virtual camera. No changes made.')
    if(existing&&(existing.enabled===false||existing.settings.is_local_file))
      throw Error('Enable the Orbit browser source and turn off Local file in its properties.')
    if(installed){
      if(installed.visible===false)throw Error('In OBS, click the eye next to Orbit output to make it visible.')
      console.log('Orbit output already installed.')
    }else{
      if(isRunning())throw Error('Close OBS and run Start Orbit OBS.cmd again to repair the missing browser source.')
      if(settings.items.length||saved.sources.some(s=>s!==existing&&s.name===source.name))
        throw Error('Custom sources found. Add Orbit output as a Browser Source manually. No changes made.')
      const output=existing||source
      if(!existing)saved.sources.push(output)
      settings.id_counter=(settings.id_counter||0)+1
      settings.items.push({...item,id:settings.id_counter,name:output.name,source_uuid:output.uuid})
      const backup=file+'.before-repair-'+Date.now()+'.bak'
      await writeFile(backup,original,{flag:'wx'})
      const tmp=file+'.'+randomUUID()+'.tmp'
      await writeFile(tmp,JSON.stringify(saved,null,2),{flag:'wx'})
      if(isRunning()||await readFile(file,'utf8')!==original)throw Error('OBS scene changed during repair. Retry with OBS closed.')
      await rename(tmp,file)
      console.log('Restored the Orbit output browser source. Backup:',backup)
    }
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.includes('--wait'))await waitForOrbit()
  else await setup(join(process.env.APPDATA,'obs-studio','basic','scenes'))
}
