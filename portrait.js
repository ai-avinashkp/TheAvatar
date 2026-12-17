import * as T from 'three'
import {FaceLandmarker,FilesetResolver} from '/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs'
import {robot} from './rig.js'
import {measure} from './motion.js'

export async function portrait(image){
  const wasm=await FilesetResolver.forVisionTasks('/node_modules/@mediapipe/tasks-vision/wasm')
  // The module loader consumes its factory after each initialization.
  const detector=await FaceLandmarker.createFromOptions({...wasm,wasmLoaderPath:wasm.wasmLoaderPath+'?photo='+performance.now()},
    {baseOptions:{modelAssetPath:'/assets/face.task'},numFaces:2,outputFacialTransformationMatrixes:true})
  let result
  try{result=detector.detect(image)}finally{detector.close()}
  if(result.faceLandmarks.length!==1)throw Error('Use a well-lit photo showing one face.')
  const points=result.faceLandmarks[0].flatMap(({x,y,z})=>[x,y,z])
  const matrix=result.facialTransformationMatrixes[0].data
  const ref=measure({points,matrix,aspect:image.width/image.height})
  if(Math.abs(matrix[8])>.38||Math.abs(matrix[9])>.45)throw Error('Look straight ahead and try again.')
  const sample=(id)=>{
    const ctx=image.getContext('2d')
    const [r,g,b]=ctx.getImageData(points[id*3]*image.width,points[id*3+1]*image.height,1,1).data
    return new T.Color(r/255,g/255,b/255).convertSRGBToLinear()
  }
  const skin=sample(50).lerp(sample(280),.5)
  return makePortrait(ref,points,image,skin)
}
export function humanBody(skin){
  const rig=robot({portrait:true}),{head,spine}=rig.bones
  const removed=new Set()
  rig.root.traverse(o=>{if(o.isMesh)removed.add(o)})
  for(const mesh of removed){
    mesh.removeFromParent()
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
  head.clear()
  const shirt=0x26364a
  function volume(parent,color,x,y,z,w,h,d){
    const m=new T.Mesh(new T.SphereGeometry(1,40,28),new T.MeshStandardMaterial({color,roughness:.86}))
    m.position.set(x,y,z)
    m.scale.set(w,h,d)
    parent.add(m)
    return m
  }
  volume(spine,skin,0,.97,0,.17,.39,.16)
  volume(spine,shirt,0,.44,0,.57,.51,.28)
  volume(spine,shirt,0,.14,0,.46,.45,.24)
  for(const side of ['left','right']){
    const s=side==='left'?1:-1
    volume(rig.bones[side+'UpperArm'],shirt,.23*s,0,0,.43,.17,.18)
    volume(rig.bones[side+'LowerArm'],shirt,.25*s,0,0,.37,.12,.12)
    volume(rig.bones[side+'Hand'],skin,.08*s,0,0,.18,.083,.104)
    volume(rig.bones[side+'UpperLeg'],0x151c26,0,-.28,0,.2,.46,.215)
    volume(rig.bones[side+'LowerLeg'],0x151c26,0,-.29,0,.17,.44,.17)
    volume(rig.bones[side+'Foot'],0x111318,0,-.04,.05,.17,.12,.26)
  }
  const group=new T.Group()
  head.add(group)
  return {group,volume,rig}
}
function makePortrait(ref,points,image,skin){
  const {group,volume,rig}=humanBody(skin)
  const hair=0x221e20
  const base=ref.local
  const size=.83/(base[10].y-base[152].y)
  const mid=(base[10].y+base[152].y)/2
  const pos=base.map(v=>new T.Vector3(v.x*size,(v.y-mid)*size,v.z*size+.34))
  const radius=(pos[454].x-pos[234].x)/2
  volume(group,skin,0,.055,-.008,radius*.99,.424,.303)
  volume(group,hair,0,.145,-.085,radius*1.055,.407,.37)
  volume(group,hair,-.02,.414,.04,radius*.93,.154,.287).rotation.z=.09
  for(const s of [-1,1])volume(group,skin,s*radius,-.008,.01,.054,.105,.059)
  const uv=base.map((_,i)=>[points[3*i],1-points[3*i+1]])
  const tri=FaceLandmarker.FACE_LANDMARKS_TESSELATION.map(e=>e.start)
  const eyes=[[33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],
    [263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249]]
  for(const [k,ring] of eyes.entries()){
    const center=k?473:468
    ring.forEach((id,i)=>tri.push(id,ring[(i+1)%ring.length],center))
  }
  const texture=new T.CanvasTexture(image)
  texture.colorSpace=T.SRGBColorSpace
  const geom=new T.BufferGeometry().setFromPoints(pos)
  geom.setIndex(tri)
  geom.setAttribute('uv',new T.Float32BufferAttribute(uv.flat(),2))
  const faceMesh=new T.Mesh(geom,new T.MeshBasicMaterial({map:texture,side:T.DoubleSide}))
  group.add(faceMesh)
  const top=[78,191,80,81,82,13,312,311,310,415,308]
  const bottom=[78,95,88,178,87,14,317,402,318,324,308]
  function strip(color){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(new Float32Array(top.length*6),3))
    const index=[]
    for(let i=0;i<20;i+=2)index.push(i,i+1,i+2,i+1,i+2,i+3)
    g.setIndex(index)
    const mesh=new T.Mesh(g,new T.MeshBasicMaterial({color,side:T.DoubleSide}))
    mesh.frustumCulled=false
    group.add(mesh)
    return g.attributes.position
  }
  const mouth=strip(0x391921),teeth=strip(0xf2e8da)
  const lipIds=new Set(FaceLandmarker.FACE_LANDMARKS_LIPS.flatMap(e=>[e.start,e.end]))
  const eyeIds=new Set(eyes.flat().concat([468,473]))
  const fixed=new Set(FaceLandmarker.FACE_LANDMARKS_FACE_OVAL.map(e=>e.start))
  fixed.delete(152)
  const attr=geom.attributes.position
  const delta=new T.Vector3()
  function animate(w,f,dt,mirror){
    group.scale.x=mirror?-1:1
    for(let i=0;i<pos.length;i++){
      const p=pos[i],fast=lipIds.has(i)||eyeIds.has(i)
      const rest=f?.neutral?.local||base
      if(f?.local&&!fixed.has(i)){
        delta.subVectors(f.local[i],rest[i]).clampLength(0,fast?.39:.24).multiplyScalar(size)
        if(lipIds.has(i)){
          delta.y*=f.gain||1
          const side=p.x<0?'Right':'Left'
          const corner=Math.min(1,Math.abs(p.x)/(size*ref.width*.5))
          const strength=f.w['mouthSmile'+side]||0
          delta.x+=Math.sign(p.x)*corner*strength*.012
          delta.y+=corner*strength*.009
        }
        if(!fast)delta.multiplyScalar(i===152?.82:.6)
      }else delta.set(0,0,0)
      const distance=Math.hypot(p.x+delta.x-attr.getX(i),p.y+delta.y-attr.getY(i))
      const speed=f?12+Math.min(fast?175:55,distance*(fast?6500:1800)):10
      const a=1-Math.exp(-dt*speed)
      attr.setXYZ(i,T.MathUtils.lerp(attr.getX(i),p.x+delta.x,a),
        T.MathUtils.lerp(attr.getY(i),p.y+delta.y,a),T.MathUtils.lerp(attr.getZ(i),p.z+delta.z*.38,a))
    }
    attr.needsUpdate=true
    for(let i=0;i<top.length;i++){
      const a=top[i],b=bottom[i]
      const x=attr.getX(a),y=attr.getY(a),z=attr.getZ(a)
      const gap=Math.max(0,y-attr.getY(b))
      mouth.setXYZ(i*2,x,y,z-.002)
      mouth.setXYZ(i*2+1,attr.getX(b),attr.getY(b),attr.getZ(b)-.002)
      teeth.setXYZ(i*2,x,y,z)
      teeth.setXYZ(i*2+1,x,y-Math.min(.022,gap*.32),z+.001)
    }
    teeth.needsUpdate=mouth.needsUpdate=true
  }
  animate({},null,1,true)
  rig.setExpression(animate)
  return rig
}
