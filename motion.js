import {Quaternion,Matrix4,Vector3} from 'three'
const unit=x=>Math.max(0,Math.min(1,x))
// Apply after smoothing so toggling the experiment never changes filter history.
// The cubic meets the original response at 55% with the same slope.
export function smallMotionGain(amount){
  if(amount<=.012||amount>=.55)return 1
  const t=unit((amount-.012)/.015)
  return 1+3.5*t*t*(3-2*t)*(1-amount/.55)**3
}
const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)]
const rotation=m=>new Quaternion().setFromRotationMatrix(new Matrix4().fromArray(m)).normalize()
export function measure(f){
  const {points:p,aspect}=f
  const q=rotation(f.matrix).invert()
  const v=i=>new Vector3(p[i*3]*aspect,-p[i*3+1],-p[i*3+2]*aspect)
  const origin=v(33).lerp(v(263),.5)
  const scale=v(33).distanceTo(v(263))
  if(!(scale>.04))throw Error('Move closer to the camera.')
  // Remove rigid motion and normalize by the outer eye span.
  const local=Array.from({length:p.length/3},(_,i)=>v(i).sub(origin).applyQuaternion(q).divideScalar(scale))
  const gap=Math.max(0,.5*(local[13].y-local[14].y)+.25*(local[82].y-local[87].y+local[312].y-local[317].y))
  const width=local[61].distanceTo(local[291])
  return {...f,local,width,gap}
}
export function average(samples){
  const mid=key=>median(samples.map(s=>s[key]))
  const w={}
  for(const key in samples[0].w)w[key]=median(samples.map(s=>s.w[key]))
  const local=samples[0].local.map((_,i)=>new Vector3(...['x','y','z'].map(k=>median(samples.map(s=>s.local[i][k])))))
  const q=rotation(samples[0].matrix)
  samples.slice(1).forEach((s,i)=>q.slerp(rotation(s.matrix),1/(i+2)))
  const gap=mid('gap')
  const jitter=median(samples.map(s=>Math.abs(s.gap-gap)))
  return {w,local,width:mid('width'),gap,jitter,matrix:new Matrix4().makeRotationFromQuaternion(q).elements}
}
export function speechRange(samples,rest){
  const percentile=(key,q)=>samples.map(f=>f[key]).sort((a,b)=>a-b)[Math.floor(q*(samples.length-1))]
  const opening=percentile('gap',.93)-rest.gap
  if(opening<.06)return null
  return {opening:Math.min(.41,Math.max(.125,opening*1.12)),
    wide:Math.max(.075,percentile('width',.93)-rest.width),
    narrow:Math.max(.08,rest.width-percentile('width',.07))}
}
export const prompts=[
  ['U',3,'Hold a soft “oo” as in you.'],
  ['O',3,'Hold “oh” as in go.'],
  ['E',3,'Hold “ee” as in see.'],
  ['A',3,'Hold “ah” as in father.'],
  ['I',3,'Repeat “eye, eye” naturally.'],
  ['B',3,'Repeat “ba, ba” with a brief closure.'],
  ['Quiet',5,'Say softly “Well, if this is the end, which one will you use?”']
]
export function detailedRange(groups,rest){
  for(const [key] of prompts){
    if((groups[key]?.length||0)<12)return {error:'Tracking interrupted during '+key+'. Please try again.'}
  }
  function q(step,key,p=.5){
    const a=groups[step].map(s=>s[key]).sort((a,b)=>a-b)
    return a[Math.floor(p*(a.length-1))]
  }
  const floor=Math.max(.0015,Math.min(.005,3*(rest.jitter||0)))
  const closed=Math.min(rest.gap+floor,q('B','gap',.1)+floor)
  const high=Math.max(q('A','gap',.8),q('I','gap',.85))
  const quiet=q('Quiet','gap',.8)-closed
  const narrow=rest.width-Math.min(q('U','width'),q('O','width'))
  const wide=Math.max(q('E','width'),q('I','width',.85))-rest.width
  const pucker=q('U','pucker')-(rest.w.mouthPucker||0)
  const funnel=q('O','funnel')-(rest.w.mouthFunnel||0)
  if(high-closed<.025||quiet<.005)return {error:'Too little opening detected. Repeat the vowels and quiet sentence.'}
  if(Math.max(narrow,pucker,funnel)<.01)return {error:'Try a clearer “oo” and “oh” for rounding.'}
  if(q('B','gap',.85)-q('B','gap',.1)<.012||q('B','gap',.1)>rest.gap+.015)
    return {error:'Close your mouth briefly between each “ba” and try again.'}
  return {closed:Math.max(rest.gap+floor*.6,closed),opening:Math.max(.08,high-closed),
    quiet:Math.max(.014,Math.min(.09,quiet)),wide:Math.max(.038,wide),
    narrow:Math.max(.045,narrow),pucker:Math.max(.16,pucker),funnel:Math.max(.16,funnel),
    roundGap:Math.max(.02,q('O','gap')-closed)}
}
// Compare three vertical lid gaps with the width of the same eye. This also
// detects held closures when the blendshape score never reaches its maximum.
const eyes=[
  ['Right',33,133,160,144,159,145,158,153],
  ['Left',263,362,387,373,386,374,385,380]
]
function eyeRatio(p,eye){
  const [,a,b,c,d,e,f,g,h]=eye
  const width=Math.abs(p[a].x-p[b].x)
  if(width<.08)return null
  return Math.max(0,(p[c].y-p[d].y+p[e].y-p[f].y+p[g].y-p[h].y)/(3*width))
}
function facialSignals(f,neutral,w){
  const p=f.local,rest=neutral?.local
  for(const eye of eyes){
    const key='eyeBlink'+eye[0]
    const ratio=eyeRatio(p,eye)
    if(ratio===null)continue
    const baseline=rest?eyeRatio(rest,eye):null
    const open=baseline>.13?baseline:.245
    const closure=unit((.84-ratio/open)/.52)
    w[key]=Math.max(w[key]||0,closure*closure*(3-2*closure))
    if(ratio<.085||((f.w[key]||0)>.55&&ratio<.6*open))w[key]=1
  }
  if(!rest)return
  const dx=i=>p[i].x-rest[i].x
  // Separate whole-mouth translation from symmetric stretching or jaw travel.
  const center=(dx(61)+dx(291)+dx(13)+dx(14))*.25-dx(2)
  const sideways=Math.sign(center)*unit((Math.abs(center)-.007)/.09)
  const score=(w.mouthLeft||0)-(w.mouthRight||0)
  const shift=Math.abs(sideways)>Math.abs(score)?sideways:score
  w.mouthLeft=Math.max(0,shift)
  w.mouthRight=Math.max(0,-shift)
}
// Use one matched pair only. Never integrate optical flow or feed it into calibration.
export function refineMotion(f,prior,flow,neutral,speech){
  if(!flow||!prior||flow.from!==prior.time||f.time-prior.time>85)return f
  const limit=(x,r)=>Math.max(-r,Math.min(r,x))
  const closed=speech?.closed??((neutral?.gap??.006)+.002)
  const range=speech?.opening??.26
  const next={...f,w:{...f.w}}
  function correction(signal,measured,bound){
    if(!Number.isFinite(signal)||Math.abs(signal)<.003||signal*measured<=0)return 0
    // Boost only the part of matching motion not yet seen by the landmarks.
    const extra=Math.max(0,Math.abs(signal)-Math.abs(measured))
    return Math.sign(signal)*Math.min(bound,.52*extra,Math.abs(measured)*1.5)
  }
  const open=f.gap-closed
  if(open>0&&open<range*.55){
    const fade=unit((.55-open/range)/.25)
    next.gap=Math.max(closed,f.gap+fade*correction(flow.gap,f.gap-prior.gap,.007))
  }
  next.width+=correction(flow.width,f.width-prior.width,.007)
  for(const [side,signal] of [['Left',flow.left],['Right',flow.right]]){
    const key='eyeBlink'+side,score=f.w[key]||0
    if(Number.isFinite(signal)&&score>.08&&score<.95&&Math.abs(signal)>.004){
      const step=score-(prior.w[key]||0)
      if(step*signal<0)next.w[key]=unit(score+limit(-signal*6,Math.min(.14,Math.abs(step))))
    }
  }
  return next
}
// Different thresholds for pause and recovery prevent repeated toggles.
export function flowBudget(paused,averageMs){
  return paused?averageMs>40:averageMs>55
}
export function drive(f,neutral,smile,speech,boost=0,previousGap){
  const w={...f.w}
  const width=neutral?.width||.49
  const stretch=(f.width-width)/Math.max(.065,(smile?.width||width*1.32)-width)
  const closed=speech?.closed??((neutral?.gap??.006)+.002)
  const range=speech?.opening??.26
  let opening=Math.max(0,f.gap-closed)
  // A fast seal can leave a tiny residual gap in the tracked landmarks.
  // Only correct the falling edge, so the very next sample can reopen.
  if(previousGap!=null && opening<range*.05){
    const fall=previousGap-f.gap
    const correction=.45*Math.max(0,fall-range*.035)
    opening=Math.max(0,opening-Math.min(correction,range*.05-opening))
  }
  const gap=unit(opening/range)
  for(const key in w){
    const rest=Math.min(.75,neutral?.w[key]||0)
    w[key]=unit((w[key]-rest)/Math.max(.18,1-rest))
  }
  w.jawOpen=gap===0?0:unit(.93*gap+.07*Math.min(gap*1.5,w.jawOpen||0))
  const diff=f.width-width
  w.lipWidth=speech?unit((.5+diff/(diff>0?speech.wide:speech.narrow)*.32)/1.1):unit((f.width/width-.5)/1.1)
  if(speech?.quiet){
    const signal=(key,scale)=>unit(((f.w[key]||0)-(neutral.w[key]||0)-.012)/scale)
    const p=signal('mouthPucker',speech.pucker),o=signal('mouthFunnel',speech.funnel)
    const narrow=unit((-diff-.004)/speech.narrow)
    w.mouthPucker=unit(.78*p+.22*narrow)
    w.mouthFunnel=unit(.82*o+.18*narrow*unit(opening/speech.roundGap))
    w.lipOval=unit(.48*narrow+.42*p+.34*o)
  }
  // Boost small movements immediately without amplifying a closed mouth or clipping large vowels.
  if(boost>0&&opening>0){
    const quiet=speech?.quiet??.045
    const small=opening/(opening+quiet)
    w.jawOpen=unit(w.jawOpen+boost*.24*small*(1-gap)**2)
    const spread=w.lipWidth-1/2.2
    w.lipWidth=unit(w.lipWidth+boost*.32*spread*Math.exp(-Math.abs(spread)*8))
  }
  if(f.local)facialSignals(f,neutral,w)
  if(f.local&&neutral?.local){
    const rise=i=>f.local[i].y-neutral.local[i].y
    w.lipLift=Math.max(-.6,Math.min(1,rise(13)*12))
    w.lipCornerLeft=Math.max(-1,Math.min(1,rise(291)*10))
    w.lipCornerRight=Math.max(-1,Math.min(1,rise(61)*10))
  }
  for(const side of ['Left','Right']){
    const key='mouthSmile'+side
    const rest=neutral?.w[key]||0
    const strength=smile?unit((f.w[key]-rest)/Math.max(.25,smile.w[key]-rest)):w[key]
    w[key]=unit(.7*strength+.3*unit(stretch)*unit(strength*4))
  }
  return {...f,w,neutral}
}
// Local offsets are relative to nearby anchors to reduce motion from head turns.
// Use the existing fast mouth response for these signals. No skin geometry is driven.
export function tissueMotion(face){
  const {local,neutral,w}=face
  if(!neutral?.local||!local)return
  const offset=(i,axis)=>local[i][axis]-neutral.local[i][axis]
  const signed=(x,range)=>Math.sign(x)*unit((Math.abs(x)-.003)/range)
  const lift=(a,b,anchor)=>signed((offset(a,'y')+offset(b,'y'))*.5-offset(anchor,'y'),.055)
  w.lipCheekLeft=lift(425,436,263)
  w.lipCheekRight=lift(205,216,33)
  w.lipChin=signed(offset(2,'y')-(offset(152,'y')+offset(175,'y'))*.5,.16)
  w.lipSlide=signed((offset(152,'x')+offset(175,'x'))*.5-offset(2,'x'),.09)
  w.lipUpper=signed((offset(37,'y')+offset(267,'y'))*.5-offset(2,'y'),.05)
}
// Ignore isolated large pose jumps. A second agreeing sample allows a genuine fast turn.
export function stabilize(){
  let last,pending
  return f=>{
    const q=rotation(f.matrix)
    if(last && f.time-last.time<160 && rotation(last.matrix).angleTo(q)>.48){
      if(!pending||pending.angleTo(q)>.22){pending=q;return null}
    }
    pending=null
    last=f
    return f
  }
}
export function follow(value,target,dt,speech=false){
  const delta=target-value
  const activity=unit((Math.abs(delta)-.008)/(speech?.085:.21))
  const rate=speech?32+165*activity:14+55*activity
  return value+delta*(1-Math.exp(-dt*rate))
}
