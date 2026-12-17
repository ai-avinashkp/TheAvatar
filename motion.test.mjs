import assert from 'node:assert/strict'
import {Matrix4} from 'three'
import {drive,follow,stabilize,speechRange,detailedRange,smallMotionGain,refineMotion,flowBudget} from './motion.js'
assert.equal(flowBudget(false,60),true)
assert.equal(flowBudget(true,48),true)
assert.equal(flowBudget(false,48),false)
assert.equal(flowBudget(true,36),false)
let previous=0
for(let i=0;i<=1000;i++){
  const x=i/1000,output=x*smallMotionGain(x)
  assert.ok(output>=previous&&output<=1,'Opening must increase continuously')
  if(x<=.012||x>=.55)assert.equal(output,x)
  previous=output
}
assert.ok(smallMotionGain(.1)>2)
assert.ok(smallMotionGain(.035)>3.8)
console.log('PASS small motion curve, unchanged rest and large openings')
const rest={width:.5,gap:.01,w:{mouthSmileLeft:.1,mouthSmileRight:.08,jawOpen:.03}}
const prior={...rest,time:10,w:{eyeBlinkRight:.16}}
const current={...rest,gap:.015,width:.496,time:43,w:{eyeBlinkRight:.28}}
const flow={from:10,gap:.018,width:-.014,right:-.015,left:null}
const better=refineMotion(current,prior,flow,rest)
assert.ok(better.gap>current.gap&&better.width<current.width&&better.w.eyeBlinkRight>.28)
assert.equal(refineMotion(current,prior,{...flow,from:1},rest),current)
assert.equal(refineMotion({...current,time:110},prior,flow,rest).gap,current.gap)
assert.equal(refineMotion({...current,gap:.01},prior,flow,rest).gap,.01)
assert.equal(refineMotion({...current,gap:.25},prior,flow,rest).gap,.25)
assert.equal(refineMotion(current,prior,{...flow,gap:-.02},rest).gap,current.gap)
assert.equal(refineMotion(current,{...current,time:10},flow,rest).gap,current.gap)
assert.equal(current.w.eyeBlinkRight,.28)
console.log('PASS enhanced motion, stale and conflicting signals, rest and large openings')
const smile={width:.68,gap:.035,w:{mouthSmileLeft:.7,mouthSmileRight:.6,jawOpen:.1}}
const wide=drive(smile,rest,smile).w
assert.equal(wide.mouthSmileLeft,1)
assert.equal(wide.mouthSmileRight,1)
assert.equal(drive(rest,rest,smile).w.jawOpen,0)
const quick=(gap,last)=>drive({...rest,gap},rest,null,null,.75,last).w.jawOpen
assert.equal(quick(.014,.033),0)
assert.ok(quick(.015,.014)>0)
assert.equal(quick(.2,.28),quick(.2))
for(const gap of [.009,.01,.011,.012])assert.equal(quick(gap,.011),0)
const speaking=drive({...rest,gap:.28},rest,smile).w
const range=speechRange(Array.from({length:60},(_,i)=>({...rest,gap:i%3===0?.17:.01,width:[.5,.61,.38][i%3]})),rest)
assert.equal(speechRange([rest,rest],rest),null)
const tiny=drive({...rest,gap:.02},rest,smile,range).w.jawOpen
assert.ok(tiny>.03&&tiny<.08)
assert.equal(drive({...rest,gap:.011,w:{jawOpen:.45}},rest,smile,range).w.jawOpen,0)
assert.ok(drive({...rest,width:.61},rest,smile,range).w.lipWidth>.7)
assert.ok(drive({...rest,width:.38},rest,smile,range).w.lipWidth<.2)
assert.ok(speaking.jawOpen>.7)
const fast=follow(0,1,1/60,true)
assert.ok(fast>.95)
assert.ok(follow(1,0,1/60,true)<.05)
assert.ok(follow(0,.004,1/60)<.001)
const accept=stabilize()
const sample=(time,y)=>({time,matrix:new Matrix4().makeRotationY(y).elements})
assert.ok(accept(sample(0,0)))
assert.equal(accept(sample(33,1.2)),null)
assert.ok(accept(sample(66,.05)))
assert.equal(accept(sample(99,.84)),null)
assert.ok(accept(sample(132,.85)))
console.log('PASS calibration, speech onset and closure, small noise, spike and turn')
const frames=(gap,width=.5,pucker=0,funnel=0)=>Array.from({length:24},()=>({gap,width,pucker,funnel}))
const groups={
  U:frames(.035,.42,.48),O:frames(.069,.44,0,.39),E:frames(.04,.59),
  A:frames(.16),I:[...frames(.13),...frames(.037,.56)],
  B:[...frames(.01),...frames(.08)],Quiet:frames(.045)
}
const profile=detailedRange(groups,rest)
assert.ok(!profile.error)
assert.ok(detailedRange({...groups,B:frames(.05)},rest).error)
assert.ok(detailedRange({...groups,U:[]},rest).error)
function pose(key,boost=.75){
  const f=groups[key][0]
  return drive({...f,w:{...rest.w,mouthPucker:f.pucker,mouthFunnel:f.funnel}},rest,null,profile,boost).w
}
assert.equal(pose('B',1.5).jawOpen,0)
assert.ok(pose('U').lipOval>.75)
assert.ok(pose('O').jawOpen>pose('U').jawOpen)
assert.ok(pose('E').lipWidth>pose('O').lipWidth)
assert.ok(pose('A').jawOpen>pose('I').jawOpen)
assert.ok(pose('Quiet').jawOpen>pose('Quiet',0).jawOpen)
assert.ok(pose('A').jawOpen-pose('A',0).jawOpen<.005)
const soft=drive({...rest,gap:.018},rest,null,profile,.75).w.jawOpen
assert.ok(soft>drive({...rest,gap:.018},rest,null,profile).w.jawOpen*1.4)
console.log('PASS U/O/E/A/I motion, B closure, quiet boost, rejected incomplete samples')
function landmarks(left,right,slide=0){
  const local=Array.from({length:478},()=>({x:0,y:0}))
  local[33].x=-.5;local[263].x=.5
  local[133].x=-.2;local[362].x=.2
  for(const i of [160,159,158])local[i].y=right*.3
  for(const i of [387,386,385])local[i].y=left*.3
  for(const i of [61,291,13,14])local[i].x=slide
  return {...rest,local,w:{...rest.w,eyeBlinkLeft:.12,eyeBlinkRight:.12}}
}
const relaxed=landmarks(.26,.22)
const expression=(...args)=>drive(landmarks(...args),relaxed).w
assert.equal(expression(.26,.22).eyeBlinkLeft,0)
assert.equal(expression(.06,.22).eyeBlinkLeft,1)
assert.equal(expression(.06,.22).eyeBlinkRight,0)
assert.equal(expression(.04,.04).eyeBlinkRight,1)
assert.equal(expression(.04,.04).eyeBlinkLeft,1)
assert.equal(expression(.26,.22,.003).mouthLeft,0)
assert.equal(expression(.26,.22,.10).mouthLeft,1)
assert.equal(expression(.26,.22,-.10).mouthRight,1)
assert.equal(expression(.26,.22,-.10).jawOpen,0)
console.log('PASS low-score blink, wink, neutral drift and closed-mouth translation')
