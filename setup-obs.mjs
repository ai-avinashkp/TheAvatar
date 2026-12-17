import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'

const directory=join(process.env.APPDATA,'obs-studio','basic','scenes')
const name='Orbit Avatar'
const source={
  id:'browser_source',versioned_id:'browser_source',name:'Orbit output',
  uuid:randomUUID(),enabled:true,muted:true,
  settings:{url:'http://127.0.0.1:5173/obs.html',is_local_file:false,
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
try{
  await writeFile(join(directory,'Orbit_Avatar.json'),JSON.stringify(collection,null,2),{flag:'wx'})
  console.log('Created the Orbit Avatar collection.')
}catch(error){
  if(error.code!=='EEXIST')throw error
  console.log('Keeping existing Orbit Avatar collection.')
}
