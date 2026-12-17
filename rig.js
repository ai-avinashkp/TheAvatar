import * as T from 'three'
import {follow,smallMotionGain} from './motion.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {VRMLoaderPlugin,VRMUtils} from 'vrm'
const V=T.Vector3,Q=T.Quaternion
const clamp=(v,max=1)=>T.MathUtils.clamp(v,-max,max)
const sides=['left','right']
function group(parent,x=0,y=0,z=0){
  const g=new T.Group()
  parent.add(g)
  g.position.set(x,y,z)
  return g
}
export const robotColors={
  orbit:['ffbf66','586879','c69b65'],
  miso:['302b45','fff1d9','f48a61'],
  pip:['95fff1','70bacf','ffab70']
}

function softCompanion({head,chest,hips,bones,pearl,gold,mint,glass,part,paint,pip,eyes,brows}){
  const cream=paint(0xfff5db,0),leaf=paint(0x49b399,0)
  const glint=new T.MeshBasicMaterial({color:0xffffff})
  const blush=paint(pip?0xff9a74:0xffac99,0)
  // A rounded shell and matching surface function for the facial features.
  function cushion(mat,a,b,c,z,power){
    const geometry=new T.SphereGeometry(1,72,48)
    const pos=geometry.attributes.position
    const powerOf=x=>Math.abs(x)**power
    const v=new V()
    for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i)
      const radius=(powerOf(v.x)+powerOf(v.y)+powerOf(v.z))**(-1/power)
      pos.setXYZ(i,a*v.x*radius,b*v.y*radius,c*v.z*radius)
    }
    geometry.computeVertexNormals()
    const mesh=new T.Mesh(geometry,mat)
    mesh.position.z=z
    head.add(mesh)
    return (x,y)=>z+c*Math.max(0,1-powerOf(x/a)-powerOf(y/b))**(1/power)
  }
  let depth=cushion(pearl,.712,.545,.533,0,pip?2.95:2.5)
  if(pip){
    cushion(cream,.647,.478,.355,.229,3.1)
    depth=cushion(glass,.618,.449,.347,.261,3.1)
  }else{
    part(head,leaf,0,.578,0,.054,.169,.058)
    part(head,leaf,.118,.692,0,.362,.147,.155).rotation.z=.58
    part(head,leaf,-.092,.651,0,.263,.125,.142).rotation.z=-.47
    part(head,gold,0,.532,0,.263,.086,.217)
  }
  part(chest,pearl,0,.328,0,1.087,1.28,.879)
  part(chest,pip?cream:gold,0,.233,.353,.746,.765,.293)
  part(chest,pearl,0,.227,.388,.675,.689,.266)
  part(chest,gold,0,.881,0,.784,.19,.66)
  part(chest,pip?glass:leaf,0,.355,.51,.213,.095,.048,.023)
  for(let j=-1;j<=1;j++)part(chest,glint,j*.054,.355,.537,.026,.026,.009)
  for(const [i,side] of sides.entries()){
    const s=i?-1:1
    if(pip){
      part(head,pearl,.48*s,.448,-.05,.322,.56,.356).rotation.z=-s*.39
      part(head,gold,.491*s,.498,.07,.184,.324,.157).rotation.z=-s*.39
    }else{
      part(head,gold,s*.686,0,0,.244,.433,.39)
      part(head,cream,s*.763,0,0,.145,.27,.253)
    }
    const eye=group(head,s*.242,.045,depth(s*.242,.045))
    part(eye,mint,0,0,0,pip?.141:.125,pip?.167:.19,.071)
    part(eye,pip?glass:glint,-.014,.031,.033,.038,.046,.011)
    if(!pip)part(eye,glint,.018,-.023,.035,.017,.017,.007)
    eyes.push(eye)
    brows.push(part(head,mint,s*.245,.21,.45,.134,.028,.036))
    const cheek=part(head,blush,.382*s,-.093,depth(.382,-.093),.142,.06,.032)
    cheek.rotation.y=s*(pip?.205:.34)
    cheek.rotation.z=s*.09
    const arm=bones[side+'UpperArm']=group(chest,s*.486,.641)
    part(arm,pearl,s*.195,0,0,.76,.372,.41)
    const elbow=bones[side+'LowerArm']=group(arm,s*.472)
    part(elbow,pearl,s*.152,0,0,.646,.355,.395)
    part(elbow,gold,s*.349,0,0,.117,.32,.349)
    const hand=bones[side+'Hand']=group(elbow,s*.406)
    part(hand,pearl,s*.102,0,0,.39,.283,.34)
    part(hand,pearl,s*.076,-.065,.144,.179,.154,.139)
    const leg=bones[side+'UpperLeg']=group(hips,s*.238,-.09)
    part(leg,pearl,0,-.222,0,.452,.888,.507)
    const knee=bones[side+'LowerLeg']=group(leg,0,-.557)
    part(knee,pearl,0,-.235,0,.431,.839,.483)
    const foot=bones[side+'Foot']=group(knee,0,-.573)
    part(foot,gold,0,-.141,.09,.452,.209,.661)
    part(foot,pearl,0,-.06,.09,.461,.341,.674)
  }
  return depth
}

export function robot({variant='orbit',body=true,light,shell,trim,portrait=false}={}){
  const orbit=variant==='orbit',pip=variant==='pip'
  const [led,housing,accent]=robotColors[variant]
  const root=new T.Group(), bones={}
  const paint=(color,metalness=.15)=>new T.MeshStandardMaterial({color,metalness,roughness:.34})
  const pearl=paint(shell||'#'+housing,orbit?.58:.025), joint=paint(0x233148,.52), glass=paint(0x081728,.24)
  const mint=new T.MeshBasicMaterial({color:light||'#'+led}), gold=paint(trim||'#'+accent)
  const sphere=new T.SphereGeometry(1,32,20)
  function part(parent,mat,x,y,z,w,h,d,r){
    const mesh=new T.Mesh(r?new RoundedBoxGeometry(w,h,d,4,r):sphere,mat)
    if(!r)mesh.scale.set(w/2,h/2,d/2)
    mesh.position.set(x,y,z)
    parent.add(mesh)
    return mesh
  }
  const hips=bones.hips=group(root,0,1.51)
  const chest=bones.spine=group(hips,0,.09)
  const head=bones.head=group(chest,0,1.39)
  const eyes=[],brows=[]
  let depth
  if(!orbit){
    depth=softCompanion({head,chest,hips,bones,pearl,gold,mint,glass,part,paint,pip,eyes,brows})
  }else{
    part(hips,joint,0,0,0,.68,.4,.45,.16)
    part(chest,joint,0,.16,0,.55,.5,.38,.15)
    part(chest,pearl,0,.51,0,.94,.71,.55,.23)
    part(chest,glass,0,.54,.27,.38,.14,.04,.02)
    for(let i=-1;i<=1;i++)part(chest,i===1?gold:mint,i*.093,.54,.296,.051,.051,.012)
    part(chest,joint,0,.91,0,.31,.36,.32)
    part(head,pearl,0,0,0,1.32,1.04,.99,.16)
    part(head,joint,0,-.015,.29,1.25,.92,.61,.16*.81)
    part(head,glass,0,-.015,.32,1.21,.87,.61,.16*.78)
    part(head,joint,0,-.49,.344,.67,.126,.241,.047)
    for(let i=-2;i<=2;i++)part(head,gold,i*.081,-.49,.467,.041,.058,.009,.004)
    for(const s of [-1,1]){
      part(head,gold,s*.38,.458,.355,.399,.057,.18,.021).rotation.z=s*.092
      part(head,joint,s*.574,.01,.476,.12,.63,.192,.048)
      part(chest,pearl,s*.29,.41,.264,.235,.325,.09,.036).rotation.z=-s*.27
    }
    for(const [i,side] of sides.entries()){
      const s=i?-1:1
      const eye=group(head,.242*s,.045,.644)
      part(head,joint,.66*s,0,0,.22,.49,.46,.1)
      part(head,gold,.745*s,0,0,.13,.36,.36,.06)
      part(head,mint,.812*s,0,0,.012,.15,.15)
      part(eye,mint,0,0,0,.213,.078,.029,.019).rotation.z=s*.105
      part(eye,glass,0,0,.016,.04,.071,.008,.004)
      for(let j=0;j<3;j++)part(head,mint,s*.762,.076-j*.078,.19,.063,.025,.02,.009)
      eyes.push(eye)
      brows.push(part(head,mint,.245*s,.22,.644,.249,.044,.021,.01))
      const arm=bones[side+'UpperArm']=group(chest,s*.54,.67)
      part(arm,joint,0,0,0,.3,.3,.3)
      part(arm,pearl,s*.09,.064,0,.36,.351,.43,.072)
      part(arm,pearl,s*.292,0,0,.47,.254,.29,.105)
      const elbow=bones[side+'LowerArm']=group(arm,s*.595)
      part(elbow,joint,0,0,0,.227,.227,.227)
      part(elbow,pearl,s*.283,0,0,.442,.235,.255,.097)
      const hand=bones[side+'Hand']=group(elbow,s*.565)
      part(hand,joint,.075*s,0,0,.239,.198,.21,.087)
      for(let j=-1;j<=1;j++)part(hand,pearl,.222*s,0,j*.069,.14,.108,.065,.029)
      part(hand,gold,.084*s,.099,.056,.12,.09,.085)
      const leg=bones[side+'UpperLeg']=group(hips,.207*s,-.067)
      part(leg,pearl,0,-.303,0,.333,.546,.361,.139)
      const knee=bones[side+'LowerLeg']=group(leg,0,-.617)
      part(knee,joint,0,0,0,.28,.28,.3)
      part(knee,pearl,0,-.326,0,.308,.5,.33,.128)
      const foot=bones[side+'Foot']=group(knee,0,-.642)
      part(foot,joint,0,-.057,.06,.37,.222,.55,.102)
      part(foot,gold,0,-.126,.064,.368,.058,.508,.028)
    }
  }
  const mouth=robotMouth(head,mint,depth)
  let emphasize=true,assist=true
  function express(w){
    for(let i=0;i<2;i++){
      const side=i?'Right':'Left',s=i?-1:1
      const eye=eyes[i]
      eye.scale.y=Math.max(.105,1-1.35*(w['eyeBlink'+side]||0)-.3*(w['eyeSquint'+side]||0))
      eye.position.x=.242*s+.087*s*((w['eyeLookOut'+side]||0)-(w['eyeLookIn'+side]||0))
      eye.position.y=.045+.066*((w['eyeLookUp'+side]||0)-(w['eyeLookDown'+side]||0))
      const down=w['browDown'+side]||0
      brows[i].position.y=(orbit?.156:.229)+.08*(w.browInnerUp||0)+.045*(w['browOuterUp'+side]||0)-.047*down
      if(depth){
        eye.position.z=depth(eye.position.x,eye.position.y)
        brows[i].position.z=depth(brows[i].position.x,brows[i].position.y)+.012
      }
      brows[i].rotation.z=s*((orbit?.2:-.12)+.52*down-.38*(w.browInnerUp||0))
    }
    mouth(w,emphasize,assist)
  }
  if(orbit&&body&&!portrait)head.scale.setScalar(.91)
  if(!orbit&&body)head.scale.setScalar(.87)
  const rig=body?prepare(root,bones,express,()=>{},!portrait):headRig(head,express)
  if(!portrait){
    rig.robot=true
    rig.setEmphasis=value=>{emphasize=value}
    rig.setTissue=value=>{assist=value}
  }
  return rig
}

// Two preallocated light strips. The inner edges coincide at closure.
function robotMouth(head,material,depth){
  const n=48
  const strips=['UpperLip','LowerLip'].map(name=>{
    const geometry=new T.BufferGeometry(),indices=[]
    const position=new T.BufferAttribute(new Float32Array((n+1)*6),3)
    position.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position',position)
    for(let i=0;i<n;i++){
      const a=2*i
      indices.push(a,a+2,a+1,a+1,a+2,a+3)
    }
    geometry.setIndex(indices)
    const mesh=new T.Mesh(geometry,material)
    mesh.name=name
    mesh.frustumCulled=false
    head.add(mesh)
    return position
  })
  return (w,emphasize,assist)=>{
    const jaw=w.jawOpen||0,spread=(w.lipWidth??1/2.2)-1/2.2
    const p=w.mouthPucker||0,f=w.mouthFunnel||0,oval=w.lipOval||0
    const left=w.mouthSmileLeft||0,right=w.mouthSmileRight||0
    const slide=(w.mouthLeft||0)-(w.mouthRight||0)
    const amount=Math.max(jaw,p,f,oval,3*Math.abs(spread),left,right,Math.abs(slide))
    const gain=emphasize?smallMotionGain(amount):1
    const open=jaw*gain,shape=1+.55*(gain-1)
    const strength=Math.min(1,shape*Math.max(p*1.18,f*1.14,oval,-spread*2.3))
    const round=strength+.38*strength*(1-strength)
    // Pucker leads U. More funnel and vertical separation shift it toward O.
    const o=round*T.MathUtils.smoothstep(f-p*.65+jaw*.96,.025,.68)
    const u=round-o
    const lift=assist?(w.lipUpper||0):0,chin=assist?(w.lipChin||0):0
    const corner=side=>.068*((w['mouthSmile'+side]||0)-(w['mouthFrown'+side]||0))
      +.049*(w['lipCorner'+side]||0)+.026*(w['mouthDimple'+side]||0)
      +(assist?.019*(w['lipCheek'+side]||0):0)
    const l=corner('Left'),r=corner('Right'),smirk=clamp((l-r)*10)
    const shift=clamp(.106*slide+.044*smirk+(assist?.015*(w.lipSlide||0):0),.14)
    const width=T.MathUtils.clamp(.17*(1+1.1*spread*shape)*(1-.57*u-.35*o),.049,.269)
    const arch=1-Math.exp(-open*13)
    // Blend away the resting smile early, before a quiet O reaches full aperture.
    const curve=T.MathUtils.smoothstep(round,0,.55)*T.MathUtils.smoothstep(open,0,.035)
    const gap=open*(.162+.018*chin-.046*u)+arch*(.049*u+.096*o)+.018*curve
    const motion=.031*(w.lipLift||0)+.02*lift
    const rise=T.MathUtils.lerp(.037*open+motion,gap*.49,curve)
    const baseline=-.186+curve*(motion*.65-.015*open)
    for(let i=0;i<=n;i++){
      const t=2*i/n-1,bell=1-t*t,edge=bell**(.79-.29*round)
      const x=shift+t*width*(1+.13*t*smirk)
      const line=baseline+(.019*(1-curve)+(t>0?l:r)*(1-.8*curve))*t*t+.022*t*smirk
      const top=line+rise*edge,bottom=top-gap*edge
      const thickness=.014*(1+.42*curve)*Math.sqrt(Math.min(1,bell*6))
      const outer=x+.016*curve*t
      const offset=(.027*u+.012*o)*edge+(depth ? .011 : .638)
      const z=offset+(depth?depth(x,top):0)
      const lower=offset+(depth?depth(x,bottom):0)
      const upperRim=depth?offset+depth(outer,top+thickness):z
      const lowerRim=depth?offset+depth(outer,bottom-thickness):lower
      strips[0].setXYZ(2*i,x,top,z).setXYZ(2*i+1,outer,top+thickness,upperRim)
      strips[1].setXYZ(2*i,outer,bottom-thickness,lowerRim).setXYZ(2*i+1,x,bottom,lower)
    }
    for(const strip of strips)strip.needsUpdate=true
  }
}

export async function loadVRM(file){
  const loader=new GLTFLoader().register(parser=>new VRMLoaderPlugin(parser))
  const {userData:{vrm}}=await loader.parseAsync(await file.arrayBuffer(),'')
  if(!vrm)throw Error('Choose a self-contained humanoid VRM file.')
  VRMUtils.rotateVRM0(vrm)
  const bones=vrm.humanoid.normalizedHumanBones
  const nodes=Object.fromEntries(Object.entries(bones).map(([key,b])=>[key,b.node]))
  const manager=vrm.expressionManager
  const keys=Object.keys(manager?.expressionMap||{})
  const driven=new Set()
  function express(w){
    if(!manager)return
    const smile=((w.mouthSmileLeft||0)+(w.mouthSmileRight||0))/2
    const blink=((w.eyeBlinkLeft||0)+(w.eyeBlinkRight||0))/2
    const values={blinkLeft:w.eyeBlinkLeft,blinkRight:w.eyeBlinkRight,
      blink:keys.includes('blinkLeft')?0:blink,aa:w.jawOpen,ou:w.mouthPucker,
      oh:w.mouthFunnel,happy:smile*.75,surprised:w.browInnerUp,
      ih:Math.max(w.mouthStretchLeft||0,w.mouthStretchRight||0)*.65,
      ee:Math.max(0,(w.lipWidth||0)-.46)*1.3,
      lookUp:w.eyeLookUpLeft,lookDown:w.eyeLookDownLeft,
      lookLeft:w.eyeLookOutLeft,lookRight:w.eyeLookInLeft}
    for(const key of keys){
      const name=key[0].toLowerCase()+key.slice(1)
      if(name in values || name in w)driven.add(key)
      if(driven.has(key))manager.setValue(key,clamp(w[name]||values[name]||0))
    }
  }
  return prepare(vrm.scene,nodes,express,dt=>vrm.update(dt))
}
function prepare(root,b,express,update,directOpening=false){
  root.updateMatrixWorld(true)
  const position=node=>node.getWorldPosition(new V())
  const height=position(b.head).y
  const limbs=[]
  for(const [i,side] of sides.entries()){
    for(const [kind,next,index] of [['UpperArm','LowerArm',11],['LowerArm','Hand',13],['UpperLeg','LowerLeg',23],['LowerLeg','Foot',25]]){
      const bone=b[side+kind],child=b[side+next]
      const rest=bone.worldToLocal(position(child)).normalize()
      const neutral=new Q()
      if(index===11)neutral.setFromAxisAngle(new V(0,0,1),-Math.sign(rest.x)*1.42)
      limbs.push({bone,rest,neutral,index,i,lost:1})
    }
  }
  const initial=b.hips.position.clone()
  const smooth={}
  function apply(face,pose,screen,mirror,zero,dt){
    const alpha=1-Math.exp(-dt*27),sign=mirror?-1:1
    const e=new T.Euler()
    if(pose){
      const d=direction(pose,12,11,1)
      if(d)e.set(0,clamp(-Math.atan2(d.z,d.x),.92)*sign,clamp(Math.atan2(d.y,d.x),.55)*sign)
    }
    const torso=new Q().setFromEuler(e)
    b.spine.quaternion.slerp(torso,alpha)
    const center=initial.clone()
    if(screen && screen[11].visibility>.5 && screen[12].visibility>.5)
      center.x+=sign*height*.52*clamp(screen[11].x+screen[12].x-1,.7)
    b.hips.position.lerp(center,alpha)
    animateHead(b.head,b.spine,face,mirror,zero,dt)
    for(const limb of limbs){
      const {bone,rest,neutral,index,i}=limb
      const j=index+(mirror?1-i:i)
      const dir=pose && direction(pose,j,j+2,sign)
      limb.lost=dir?0:limb.lost+dt
      if(limb.lost<.14&&!dir)continue
      const target=dir?new Q().setFromUnitVectors(rest,dir.applyQuaternion(bone.parent.getWorldQuaternion(new Q()).invert())):neutral
      const angle=bone.quaternion.angleTo(target)
      bone.quaternion.rotateTowards(target,Math.min(dt*10,angle*(dir?alpha:1-Math.exp(-dt*10))))
    }
    animateExpression(smooth,face,mirror,dt,directOpening)
    express(smooth,face,dt,mirror)
    update(dt)
  }
  apply(null,null,null,false,new Q(),1)
  return {root,apply,height,bones:b,setExpression(fn){express=fn}}
}
function direction(points,a,b,sign){
  const p=points[a],q=points[b]
  if(Math.min(p.visibility,q.visibility)<.55)return
  const v=new V(sign*(q.x-p.x),p.y-q.y,p.z-q.z)
  if(v.lengthSq()>.001)return v.normalize()
}

function animateHead(bone,spine,face,mirror,zero,dt){
  const head=new Q()
  if(face){
    head.setFromRotationMatrix(new T.Matrix4().fromArray(face.matrix)).normalize().multiply(zero)
    if(mirror){head.y*=-1;head.z*=-1}
  }
  const aim=spine ? spine.quaternion.clone().invert().multiply(head) : head
  const speed=face?Math.min(54,18+310*bone.quaternion.angleTo(aim)):9
  bone.quaternion.slerp(aim,1-Math.exp(-dt*speed))
}
function animateExpression(smooth,face,mirror,dt,directOpening=false){
  const w=face?.w||{}
  for(const key in w){
    const name=mirror?oppositeSide(key):key
    smooth[name]??=name==='lipWidth'?1/2.2:0
  }
  for(const name in smooth){
    const key=mirror?oppositeSide(name):name
    const target=(mirror&&key==='lipSlide'?-1:1)*(w[key]??(key==='lipWidth'?1/2.2:0))
    if(!face)smooth[name]+=(target-smooth[name])*(1-Math.exp(-dt*10))
    else if(key==='jawOpen'&&(directOpening||target===0))smooth[name]=target
    else if(key.startsWith('eyeBlink')&&target>=.98)smooth[name]=1
    else smooth[name]=follow(smooth[name],target,dt,/^jaw|^mouth|^lip|^eyeBlink/.test(key))
  }
}
function oppositeSide(key){
  if(key.endsWith('Left'))return key.slice(0,-4)+'Right'
  if(key.endsWith('Right'))return key.slice(0,-5)+'Left'
  return key
}
export function headRig(head,express){
  const root=new T.Group(),smooth={}
  const height=3
  head.position.y=height
  root.add(head)
  function apply(face,pose,screen,mirror,zero,dt){
    animateHead(head,null,face,mirror,zero,dt)
    animateExpression(smooth,face,mirror,dt,true)
    express(smooth,face,dt)
  }
  express(smooth)
  return {root,apply,height,headOnly:true,bones:{head}}
}
