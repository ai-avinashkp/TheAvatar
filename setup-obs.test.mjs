import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile,readdir,unlink,rmdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setup} from './setup-obs.mjs'

const dir=await mkdtemp(join(tmpdir(),'orbit-scene-test-'))
const file=join(dir,'Orbit_Avatar.json')
const read=()=>readFile(file,'utf8')
const run=()=>setup(dir,()=>false)
try{
  await run()
  const initial=await read()
  await run()
  assert.equal(await read(),initial)
  const collection=JSON.parse(initial)
  const settings=collection.sources[0].settings
  const save=()=>writeFile(file,JSON.stringify(collection))
  const unchanged=async (pattern,action=run)=>{
    await save()
    await assert.rejects(action,pattern)
    assert.equal(await read(),JSON.stringify(collection))
  }
  settings.items[0].visible=false
  await unchanged(/make it visible/)
  settings.items=[{name:'Other camera',source_uuid:'custom',visible:true}]
  await unchanged(/Custom scene/)
  settings.items=[]
  await unchanged(/Close OBS/,()=>setup(dir,()=>true))
  await run()
  const reused=JSON.parse(await read())
  assert.equal(reused.sources.length,2)
  assert.equal(reused.sources[0].settings.items[0].source_uuid,collection.sources[1].uuid)
  collection.sources.pop()
  await save()
  const empty=await read()
  await run()
  const restored=JSON.parse(await read())
  assert.equal(restored.sources[0].settings.items[0].source_uuid,restored.sources[1].uuid)
  assert.equal(restored.sources[1].settings.url,'http://127.0.0.1:5173/obs.html')
  const backups=(await readdir(dir)).filter(f=>f.endsWith('.bak'))
  assert.equal(backups.length,2)
  assert.ok((await Promise.all(backups.map(f=>readFile(join(dir,f),'utf8')))).includes(empty))
  console.log('PASS isolated OBS setup, source recovery, backups and custom scene protection')
}finally{
  for(const file of await readdir(dir))await unlink(join(dir,file))
  await rmdir(dir)
}
