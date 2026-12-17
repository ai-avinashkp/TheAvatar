import { mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const base = 'https://storage.googleapis.com/mediapipe-'
const files = {
  'face.task': 'models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  'pose.task': 'models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
}
if (process.argv.includes('--tests')) {
  files['pose.jpg']='assets/pose.jpg'
  files['portrait.jpg']='assets/portrait.jpg'
}
await mkdir('assets',{recursive:true})
await Promise.all(Object.entries(files).map(async ([name,path])=>{
  const r=await fetch(base+path)
  if(!r.ok) throw Error(path+' '+r.status)
  const data=Buffer.from(await r.arrayBuffer())
  console.log(name,data.length,createHash('sha256').update(data).digest('hex'))
  await writeFile('assets/'+name,data)
}))
