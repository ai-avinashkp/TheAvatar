import * as T from 'three'
import {robot,robotColors,loadVRM} from './rig.js'
import {measure,average,drive,stabilize,speechRange,detailedRange,prompts,tissueMotion,refineMotion,flowBudget} from './motion.js'
import {VRMUtils} from 'vrm'

const $=id=>document.getElementById(id)
const video=document.querySelector('video'),canvas=document.querySelector('canvas')
const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
const camera=new T.OrthographicCamera(-1,1,1,-1,.01,100),scene=new T.Scene()
scene.add(new T.HemisphereLight(0xfffaff,0xb3c3ee,1.88))
for(const [x,y,z,tint,power] of [[3,5,4,0xfff5e9,2.12],[-3,2,-3,0x91ccff,3.5]]){
  const light=new T.DirectionalLight(tint,power)
  light.position.set(x,y,z)
  scene.add(light)
}
function stored(key){
  try{return JSON.parse(localStorage.getItem(key))}catch{return null}
}
let look=stored('orbit.robots')||{variant:'orbit',body:!!stored('orbit.look')?.body}
const variants=Object.keys(robotColors)
if(!variants.includes(look.variant))look.variant='orbit'
let model=robot(look),dirty=true
if(look.body)$('view').selectedIndex=2
$('emphasis').onchange=()=>{
  model.setEmphasis?.($('emphasis').checked)
  dirty=true
}
$('tissue').onchange=()=>{
  model.setTissue?.($('tissue').checked)
  dirty=true
}
scene.add(model.root)
function resize(){
  dirty=true
  const w=canvas.clientWidth,h=canvas.clientHeight,a=w/h
  const i=$('view').selectedIndex,H=model.height
  const half=model.headOnly?Math.max(.89,.97/a):H*Math.max([.37,.51,.71][i],[.31,.43,.47][i]/a)
  camera.position.set(0,model.headOnly?H+.075:H*[.92,.775,.55][i],H*3)
  Object.assign(camera,{top:half,bottom:-half,left:-half*a,right:half*a})
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(devicePixelRatio,1440/w,1080/h))
  renderer.setSize(w,h,false)
}
new ResizeObserver(resize).observe(canvas)
$('view').onchange=resize
$('bg').onchange=()=>canvas.style.background=['','#00ff00','#222937'][$('bg').selectedIndex]
function change(next){
  scene.remove(model.root)
  VRMUtils.deepDispose(model.root)
  model=next
  showVariant()
  $('emphasisControl').hidden=!model.robot
  model.setEmphasis?.($('emphasis').checked)
  $('tissueControl').hidden=!model.robot
  model.setTissue?.($('tissue').checked)
  syncPose()
  scene.add(next.root)
  resize()
}

$('import').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  photoId++
  try{change(await loadVRM(file));$('note').textContent=file.name}
  catch(err){$('note').textContent=err.message}
  e.target.value=''
}
function clean(){document.body.classList.toggle('clean')}
const output=document.createElement('canvas')
output.width=1280
output.height=720
const ctx=output.getContext('2d',{alpha:false})
const backdrop=ctx.createRadialGradient(640,260,0,640,260,750)
backdrop.addColorStop(0,'#596c8a')
backdrop.addColorStop(1,'#1a2333')
let sending=false,encoding=false,nextFrame=0,lastViewer=0,heartbeat
const senders=new BroadcastChannel('orbit-obs')
senders.onmessage=()=>{if(sending)setOutput(false)}
function setOutput(on){
  sending=on
  clearInterval(heartbeat)
  if(on){
    senders.postMessage('active')
    // Chrome can suspend animation frames when another window covers the studio.
    heartbeat=setInterval(()=>{
      const now=performance.now()
      if(now-previous>300&&!encoding){
        renderer.render(scene,camera)
        sendOutput(now)
      }
    },450)
  }
  dirty=true
  $('output').textContent=on?'Stop OBS output':'Send avatar to OBS'
  $('outputStatus').hidden=!on
  $('outputStatus').textContent='Waiting for the Orbit Avatar scene in OBS…'
}
$('output').onclick=()=>setOutput(!sending)
// The OBS launcher sends the robot preview while webcam access stays manual.
if(new URLSearchParams(location.search).get('obs')==='1'){
  history.replaceState(null,'',location.pathname)
  setOutput(true)
}
function sendOutput(now){
  if(encoding||now<nextFrame)return
  nextFrame=now+30
  encoding=true
  ctx.fillStyle=[backdrop,'#00ff00','#222937'][$('bg').selectedIndex]
  ctx.fillRect(0,0,1280,720)
  const scale=Math.min(1280/canvas.width,720/canvas.height)
  const w=canvas.width*scale,h=canvas.height*scale
  ctx.drawImage(canvas,(1280-w)/2,(720-h)/2,w,h)
  output.toBlob(async blob=>{
    try{
      if(!sending)return
      const res=await fetch('/frame',{method:'POST',body:blob,signal:AbortSignal.timeout(1500)})
      if(!res.ok)throw Error()
      if(Number(await res.text())>0)lastViewer=performance.now()
      const connected=performance.now()-lastViewer<1600&&lastViewer>0
      const status=connected?'Avatar output connected · Choose OBS Virtual Camera in Meet.':'Waiting for the Orbit Avatar scene in OBS…'
      if($('outputStatus').textContent!==status)$('outputStatus').textContent=status
      if(!connected)nextFrame=performance.now()+300
    }catch{
      $('outputStatus').textContent='Output unavailable. Restart Start Orbit.cmd.'
      nextFrame=performance.now()+1000
    }finally{encoding=false}
  },'image/jpeg',.9)
}
$('clean').onclick=clean
canvas.ondblclick=clean
window.onkeydown=e=>{
  if(e.key==='Escape')document.body.classList.remove('clean')
  if(e.key.toLowerCase()==='f'&&!e.repeat&&!e.ctrlKey&&!e.metaKey)clean()
}

const trackers=new Map()
let stream,callback,face,pose,screen,lastFace=0,lastBody=0,session=0
let cost=0,count=0,since=0
const zero=new T.Quaternion()
let neutral,smile,speech,calibration,stable=stabilize(),photoId=0
const note=message=>$('note').textContent=message
$('gain').oninput=()=>$('gainValue').value=$('gain').value+'%'
$('boost').oninput=()=>$('boostValue').value=$('boost').value+'%'
const fitKey='orbit.fit.v1'
$('forgetFit').disabled=!stored(fitKey)
$('saveFit').onclick=()=>{
  if(!neutral||!speech||calibration)return
  try{
    const fit={neutral,speech,smile:smile&&{width:smile.width,w:smile.w},
      gain:$('gain').value,boost:$('boost').value,tissue:$('tissue').checked,emphasis:$('emphasis').checked}
    localStorage.setItem(fitKey,JSON.stringify(fit))
    $('forgetFit').disabled=false
    note('Fit saved in this browser. It will load on camera start.')
  }catch{note('Could not save fit. Check browser storage settings.')}
}
$('forgetFit').onclick=()=>{
  try{
    localStorage.removeItem(fitKey)
    $('forgetFit').disabled=true
    note('Saved fit deleted. Current settings stay active until you stop.')
  }catch{note('Could not delete fit from browser storage.')}
}
function restoreFit(){
  const fit=stored(fitKey)
  if(!fit?.neutral?.local?.length||!fit.speech)return
  ;({neutral,smile,speech}=fit)
  zero.setFromRotationMatrix(new T.Matrix4().fromArray(neutral.matrix)).normalize().invert()
  for(const key of ['gain','boost']){
    $(key).value=fit[key]
    $(key).oninput()
  }
  for(const key of ['tissue','emphasis']){
    $(key).checked=fit[key]
    $(key).onchange()
  }
  note('Saved fit loaded. Recalibrate if your camera position has changed.')
}
const speechDuration=4
const detailDuration=prompts.reduce((n,[,seconds])=>n+seconds,0)
function finishCalibration(message){
  calibration=null
  $('coach').hidden=true
  $('speech').textContent='Quick · '+speechDuration+' s'
  $('detail').textContent='Detailed · '+detailDuration+' s'
  if(message)note(message)
}
function calibrate(kind){
  calibration={kind,samples:[],start:performance.now()}
  if(kind==='speech'||kind==='detail'){
    const detailed=kind==='detail'
    if(detailed)Object.assign(calibration,{groups:{},index:0,completed:0})
    $(kind).textContent='Cancel'
    $('progress').max=detailed?detailDuration:speechDuration
    $('progress').value=0
    $('coach').hidden=false
    $('cue').textContent=detailed?prompts[0][2]:'Say "ah, ee, oo" twice.'
    note(detailed?'Follow the prompts with relaxed movements. Repeat phrases until the next prompt.':'Say "ah, ee, oo" twice at your usual speaking volume.')
  }else note(kind==='neutral'?'Look ahead with eyes open and lips centered and closed.':'Hold your widest smile…')
}
$('center').onclick=()=>calibrate('neutral')
$('smile').onclick=()=>calibrate('smile')
for(const kind of ['speech','detail']){
  $(kind).onclick=()=>calibration?finishCalibration('Cancelled. Previous settings retained.'):calibrate(kind)
}
function sampleDetail(f,now){
  const c=calibration
  const [key,duration,prompt]=prompts[c.index]
  const elapsed=(now-c.start)/1000
  const remaining=Math.ceil(duration-elapsed)
  if(c.remaining!==remaining&&remaining>0){
    c.remaining=remaining
    $('cue').textContent=key+' · '+remaining+' s — '+prompt
  }
  $('progress').value=c.completed+elapsed
  // Allow time to read the next prompt. Store only four measurements per sample.
  if(elapsed>.55){
    const batch=c.groups[key]??=[]
    batch.push({gap:f.gap,width:f.width,pucker:f.w.mouthPucker||0,funnel:f.w.mouthFunnel||0})
  }
  if(elapsed<duration)return
  c.start=now
  c.completed+=duration
  c.remaining=null
  if(++c.index<prompts.length)return
  const result=detailedRange(c.groups,neutral)
  if(result.error)return finishCalibration(result.error+' Previous settings retained.')
  speech=result
  finishCalibration('Detailed calibration saved for this session. Try speaking softly and adjust Quiet speech boost.')
}
function sampleSpeech(f,now){
  const c=calibration
  const elapsed=(now-c.start)/1000
  c.samples.push({width:f.width,gap:f.gap})
  $('progress').value=elapsed
  const remaining=Math.ceil(speechDuration-elapsed)
  if(remaining!==c.remaining){
    c.remaining=remaining
    $('cue').textContent='Say "ah, ee, oo" twice - '+remaining+' s'
  }
  if(elapsed<speechDuration)return
  const result=c.samples.length>=24&&speechRange(c.samples,neutral)
  if(!result)return finishCalibration('Too little movement. Try again with a longer "ah".')
  speech=result
  finishCalibration('Speech calibrated. Try a sentence, then set your smile.')
}
function receive(raw,now){
  let f
  try{f=stable(measure(raw))}catch{return}
  if(!f)return
  if(calibration){
    const {samples,kind,start}=calibration
    if(kind==='detail')sampleDetail(f,now)
    else if(kind==='speech')sampleSpeech(f,now)
    else samples.push(f)
    if(samples.length>=8&&kind!=='speech'&&now-start>350){
      const ref=average(samples)
      finishCalibration()
      if(kind==='neutral'){
        neutral=ref
        speech=smile=null
        zero.setFromRotationMatrix(new T.Matrix4().fromArray(ref.matrix)).normalize().invert()
        note('Neutral set. Choose Detailed for six sounds and quiet speech, or Quick for “ah, ee, oo”.')
      }else if(ref.width>neutral.width*1.035){
        smile=ref
        note('Smile calibrated. Width increased '+Math.round((ref.width/neutral.width-1)*100)+'%.')
      }else note('Smile was too close to neutral. Try a wider smile.')
    }
  }
  if(detailWorker&&!detailPaused){
    const rawSample=f
    if(!calibration&&detailResult?.time===f.time&&detailResult.motion&&detailResult.motion.from===detailPrevious?.time){
      f=refineMotion(f,detailPrevious,detailResult.motion,neutral,speech)
      if(f!==rawSample)matched++
    }
    detailPrevious=rawSample
  }
  const previousGap=model.robot&&now-lastFace<85&&face?.neutral===neutral?face?.gap:undefined
  face=drive(f,neutral,smile,speech,Number($('boost').value)/100,previousGap)
  if(model.robot&&$('tissue').checked)tissueMotion(face)
  face.gain=Number($('gain').value)/100
  face.w.jawOpen=Math.min(1,face.w.jawOpen*face.gain)
  lastFace=now
}
async function usePhoto(source,id){
  try{
    const c=document.createElement('canvas')
    const w=source.videoWidth||source.width,h=source.videoHeight||source.height
    const scale=Math.min(1,1600/Math.max(w,h))
    c.width=w*scale;c.height=h*scale
    c.getContext('2d').drawImage(source,0,0,c.width,c.height)
    note('Building your face mesh…')
    const {portrait}=await import('./portrait.js')
    if(id!==photoId)return
    const next=await portrait(c)
    if(id!==photoId){VRMUtils.deepDispose(next.root);return}
    change(next)
    note(neutral?'Portrait ready. Press F for clean output.':'Portrait ready. Start tracking and set neutral with relaxed lips.')
    return true
  }catch(e){if(id===photoId)note(e.message)}
}
function applyLook(){
  photoId++
  if(look.body&&(!model.robot||model.headOnly)){
    $('view').selectedIndex=2
    if(model.headOnly)bodyRate=bodyRate==='0'?'15':bodyRate
    else if($('rate').value==='0')$('rate').value='15'
  }
  change(robot(look))
  updateEditor()
  try{localStorage.setItem('orbit.robots',JSON.stringify(look))}catch{note('Appearance is available for this tab only.')}
}
for(const variant of variants){
  $(variant).onclick=()=>{
    look.variant=variant
    applyLook()
  }
}
$('bodyMode').onchange=e=>{look.body=e.target.checked;applyLook()}
$('resetLook').onclick=()=>{look={body:look.body,variant:look.variant};applyLook()}
function showVariant(){
  for(const key of variants)$(key).setAttribute('aria-pressed',!!model.robot&&look.variant===key)
}
function updateEditor(){
  showVariant()
  const [light,shell,trim]=robotColors[look.variant]
  const palettes=[
    ['light','Eyes and mouth',{Default:light,Ice:'a6eeff',Ocean:'48acff',Lime:'c6ff65',Rose:'ff8cbb',Violet:'bf9aff'}],
    ['shell','Shell',{Default:shell,Graphite:'384052',Copper:'c76a46',Honey:'eeb44e',Silver:'bac5d4',Indigo:'605699'}],
    ['trim','Accents',{Default:trim,Teal:'28bcab',Marine:'305ab4',Plum:'a15ed7',Coral:'ef5157',Cream:'f4dfbd'}]
  ]
  $('bodyMode').checked=!!look.body
  $('palettes').replaceChildren()
  for(const [key,label,colors] of palettes){
    const title=document.createElement('span'),row=document.createElement('div')
    title.textContent=label
    row.className='palette'
    for(const [i,[name,hex]] of Object.entries(colors).entries()){
      const button=document.createElement('button')
      const value=i?'#'+hex:undefined
      button.title=label+' · '+name
      button.setAttribute('aria-label',button.title)
      button.setAttribute('aria-pressed',look[key]===value)
      button.style.setProperty('--paint','#'+hex)
      button.onclick=()=>{
        look[key]=value
        applyLook()
        $('palettes').querySelector('[title="'+button.title+'"]').focus({preventScroll:true})
      }
      row.append(button)
    }
    $('palettes').append(title,row)
  }
}
updateEditor()
$('upload').onclick=()=>$('photo').click()
$('photo').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  const id=++photoId
  try{
    const image=await createImageBitmap(file)
    try{await usePhoto(image,id)}finally{image.close()}
  }catch{note('Choose a readable JPEG, PNG or WebP photo.')}
  e.target.value=''
}
$('snap').onclick=async()=>{
  const id=++photoId
  for(let n=3;n>0;n--){
    note('Look straight ahead, lips relaxed. Capturing in '+n+'…')
    await new Promise(resolve=>setTimeout(resolve,1000))
    if(id!==photoId)return
  }
  if(!face||!stream)return note('Face lost. Please try again.')
  if(await usePhoto(video,id)&&id===photoId&&face)calibrate('neutral')
}
async function devices(){
  const inputs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&!/OBS Virtual Camera/i.test(d.label))
  const old=$('source').value
  if(inputs.length){
    $('source').replaceChildren(...inputs.map((d,i)=>new Option(d.label||'Camera '+(i+1),d.deviceId)))
    if(inputs.some(d=>d.deviceId===old))$('source').value=old
  }
}
devices().catch(()=>{})
function stop(reason){
  endDetail()
  setOutput(false)
  session++
  photoId++
  stable=stabilize()
  finishCalibration()
  neutral=smile=speech=null
  $('snap').disabled=$('center').disabled=$('smile').disabled=true
  $('saveFit').disabled=true
  note(stored(fitKey)?'Camera off. Saved fit loads on start.':'Camera off. Start again to recalibrate.')
  for(const t of trackers.values())t.worker.terminate()
  trackers.clear()
  video.cancelVideoFrameCallback(callback||0)
  stream?.getTracks().forEach(t=>t.stop())
  stream=video.srcObject=face=pose=screen=null
  zero.identity()
  $('source').disabled=$('gpu').disabled=false
  $('start').textContent='Start camera'
  $('status').textContent='Preview'
  $('stats').textContent='Camera off'
  if(reason){
    document.body.classList.remove('clean')
    $('note').textContent=reason
  }
}
let detailWorker,detailPrevious,detailResult,detailBusy=false,detailPaused=false
let matched=0,detailMs=0,detailCount=0
function endDetail(){
  detailWorker?.terminate()
  detailWorker=detailResult=detailPrevious=null
  detailBusy=false
  detailPaused=false
  matched=detailMs=detailCount=0
  $('flowStats').hidden=true
}
function fallbackDetail(){
  endDetail()
  $('tracking').value='standard'
  note('Enhanced tracking unavailable. Standard tracking is active.')
}
function configureDetail(){
  endDetail()
  count=cost=0
  since=performance.now()
  if($('tracking').value!=='enhanced')return
  $('flowStats').hidden=false
  $('flowStats').textContent='Parallel lip and eyelid tracking · camera only'
  if(!trackers.has('face'))return
  try{
    if(!window.VideoFrame||!window.OffscreenCanvas)return fallbackDetail()
    const worker=detailWorker=new Worker('./worker.js',{type:'module'})
    worker.onerror=()=>{if(detailWorker===worker)fallbackDetail()}
    worker.onmessage=({data})=>{
      if(detailWorker!==worker)return
      if(data.error)return fallbackDetail()
      detailBusy=false
      detailResult=data
      detailMs+=data.cost
      detailCount++
    }
  }catch{fallbackDetail()}
}
$('tracking').onchange=configureDetail
function sampleDetailFrame(time){
  if(detailBusy||!detailPrevious||time-detailPrevious.time>85)return
  let frame
  try{
    frame=new VideoFrame(video,{timestamp:Math.round(time*1000)})
    detailBusy=true
    detailWorker.postMessage({kind:'flow',frame,time,points:detailPrevious.points},[frame])
  }catch{
    frame?.close()
    fallbackDetail()
  }
}
function sendFrame(kind,t,now){
  t.busy=true
  t.last=now
  createImageBitmap(video).then(frame=>{
    if(trackers.get(kind)!==t){frame.close();return}
    t.worker.postMessage({frame,time:now},[frame])
  }).catch(e=>{if(trackers.get(kind)===t)stop(e.message)})
  if(kind==='face'&&detailWorker&&!detailPaused)sampleDetailFrame(now)
}
function capture(now){
  callback=video.requestVideoFrameCallback(capture)
  for(const [kind,t] of trackers){
    if(t.busy){
      if(kind==='face'&&model.robot)t.pending=now
      continue
    }
    if(kind==='pose'){
      const rate=Number($('rate').value)
      if(!rate||now-t.last<1000/rate-6)continue
    }
    sendFrame(kind,t,now)
  }
}
function track(gpu,kind){
  const worker=new Worker('./worker.js',{type:'module'})
  const t={worker,busy:true,last:-Infinity}
  trackers.set(kind,t)
  function fail(reason){
    if(trackers.get(kind)!==t)return
    if(gpu){
      for(const item of trackers.values())item.worker.terminate()
      trackers.clear()
      $('gpu').value='0'
      $('note').textContent='GPU unavailable. Switching to CPU.'
      track(false,'face')
      syncPose()
    }else stop(reason)
  }
  worker.onerror=e=>fail(e.message||'Worker failed to load.')
  worker.onmessage=({data})=>{
    if(trackers.get(kind)!==t)return
    const now=performance.now()
    if(data.error)return fail(data.error)
    t.busy=false
    // Sample only the newest live frame. Never queue bitmaps behind inference.
    const pending=t.pending
    t.pending=null
    const fresh=pending!=null&&pending>t.last&&now-pending<35
    const deferCapture=detailWorker&&!detailPaused
    if(fresh&&!deferCapture)sendFrame(kind,t,pending)
    if(data.ready&&kind==='face'){
      since=now
      count=cost=0
      $('status').textContent='Looking for face'
    }
    if('face' in data){
      if(data.face&&now-data.time<220)receive(data.face,now)
      cost+=now-data.time
      count++
      if(now-since>=1000){
        if(detailWorker){
          detailPaused=flowBudget(detailPaused,cost/count)
          if(detailPaused)detailPrevious=detailResult=null
          $('flowStats').textContent=detailPaused?'Using Standard while face tracking is slow. Enhanced will resume automatically.':detailCount?
            'Parallel processing '+(detailMs/detailCount).toFixed(2)+' ms · '+matched+'/'+count+' matched frames':
            'Enhanced · waiting for a clear face'
          matched=detailMs=detailCount=0
        }
        $('stats').textContent=Math.round(1000*count/(now-since))+' fps · '+Math.round(cost/count)+' ms to face result'
        count=cost=0
        since=now
      }
    }
    // Under load the pending frame needs the landmarks that just arrived.
    if(fresh&&deferCapture)sendFrame(kind,t,pending)
    if(data.pose){pose=data.pose;screen=data.screen;lastBody=now}

  }
  worker.postMessage({gpu,kind})
}
let bodyRate='15'
function syncPose(){
  const rate=$('rate')
  if(model.headOnly&&!rate.disabled){
    bodyRate=rate.value
    rate.value='0'
  }else if(!model.headOnly&&rate.disabled)rate.value=bodyRate
  rate.disabled=!!model.headOnly
  $('view').parentElement.hidden=!!model.headOnly

  if(!trackers.has('face'))return
  if($('rate').value==='0'){
    trackers.get('pose')?.worker.terminate()
    trackers.delete('pose')
    pose=screen=null
  }else if(!trackers.has('pose'))track($('gpu').value==='1','pose')
}
$('rate').onchange=syncPose
async function start(){
  const id=++session
  $('source').disabled=$('gpu').disabled=true
  $('status').textContent='Starting…'
  $('start').textContent='Stop camera'
  note('Set neutral with lips closed. Then calibrate speech and smile.')
  try{
    const source=$('source').value
    const input=await navigator.mediaDevices.getUserMedia({audio:false,video:{
      deviceId:source?{exact:source}:undefined,width:{ideal:640},height:{ideal:480},
      frameRate:model.robot?{ideal:60,max:60}:{ideal:30,max:30}}})
    if(id!==session){input.getTracks().forEach(t=>t.stop());return}
    stream=input
    const device=input.getVideoTracks()[0]
    await devices()
    if(id!==session)return
    if(/OBS Virtual Camera/i.test(device.label))return stop('Select a physical camera and start again.')
    device.onended=()=>{if(id===session)stop('Camera disconnected.')}
    video.srcObject=input
    await video.play()
    if(id===session){
      restoreFit()
      track($('gpu').value==='1','face')
      configureDetail()
      syncPose()
      callback=video.requestVideoFrameCallback(capture)
    }
  }catch(e){if(id===session)stop('Camera error. '+e.message)}
}
$('start').onclick=()=>$('source').disabled?stop():start()
window.onpagehide=()=>stop()
let previous=performance.now()
function render(now){
  requestAnimationFrame(render)
  if(!dirty && !trackers.size && now-Math.max(lastFace,lastBody)>1200&&(!sending||encoding||now<nextFrame))return
  if(!dirty && now-previous<15 && lastFace<=previous)return
  dirty=false
  const dt=Math.min(.08,(now-previous)/1000)
  previous=now
  if(now-lastFace>220)face=null
  if(now-lastBody>320||$('rate').value==='0')pose=null
  if(calibration&&(now-lastFace>750||now-calibration.start>(calibration.kind==='detail'?5800:calibration.kind==='speech'?4800:3000)))finishCalibration('Tracking interrupted. Try calibration again.')
  $('center').disabled=!face||!!calibration
  $('saveFit').disabled=!speech||!!calibration
  $('snap').disabled=!face||!!calibration
  $('smile').disabled=!face||!neutral||!!calibration
  $('speech').disabled=calibration?.kind!=='speech'&&$('smile').disabled
  $('detail').disabled=calibration?.kind!=='detail'&&$('smile').disabled
  if(trackers.size && $('status').textContent!=='Starting…'){
    const status=face?(pose?'Face + body':'Face'):pose?'Body':'Looking for face'
    if($('status').textContent!==status)$('status').textContent=status
  }
  model.apply(face,pose,pose?screen:null,$('mirror').checked,zero,dt)
  renderer.render(scene,camera)
  if(sending)sendOutput(now)
}
syncPose()
resize()
requestAnimationFrame(render)
