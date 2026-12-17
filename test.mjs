import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {waitForOrbit} from './setup-obs.mjs'
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'5186'}})
let browser
try{
  await once(server.stdout,'data')
  await waitForOrbit('http://127.0.0.1:5186/obs.html')
  await assert.rejects(waitForOrbit('http://127.0.0.1:5186/'),/different page/)
  browser=await chromium.launch({channel:'chrome'})
  const context=await browser.newContext({viewport:{width:1120,height:760}})
  const page=await context.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e))
  page.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('INFO:'))console.log(m.text().slice(0,280))})
  await page.addInitScript(()=>{
    // Keep the real detector and substitute a controlled lip trajectory on its portrait fixture.
    window.Worker=class extends Worker{
      constructor(...args){
        super(...args)
        this.addEventListener('message',({data:{face}})=>{
          if(!face||!window.testLips)return
          const p=face.points
          const step=document.querySelector('#cue').innerText.split(' ')[0]
          const wave=(1+Math.sin(performance.now()/130))/2
          const detailed=window.testLips==='detailed'
          const cycle=detailed?({U:.2,O:.45,E:.23,A:1.4,I:wave,B:wave,Quiet:wave*.36}[step]??0):window.testLips==='moving'?wave:0
          const width=detailed?({U:1,O:.65,E:-1,A:0,I:-wave,B:0,Quiet:.2}[step]??0):cycle
          const span=Math.abs(p[33*3]-p[263*3])
          for(const [a,b] of [[13,14],[82,87],[312,317]]){
            for(let i=0;i<3;i++)p[b*3+i]=p[a*3+i]
            p[b*3+1]+=span*.09*cycle
          }
          p[61*3]+=span*.04*width
          p[291*3]-=span*.04*width
          face.w.mouthPucker=detailed?(step==='U'?.55:0):.35*cycle
          face.w.mouthFunnel=detailed?(step==='O'?.35:0):.15*cycle
        })
      }
    }
    navigator.mediaDevices.getUserMedia=async()=>{
      const c=document.createElement('canvas')
      c.width=640;c.height=480
      const ctx=c.getContext('2d')
      window.photo=async name=>{
        const img=new Image()
        img.src='/assets/'+name+'.jpg'
        await img.decode()
        const scale=Math.min(c.width/img.width,c.height/img.height)
        window.draw=()=>ctx.drawImage(img,(640-img.width*scale)/2,0,img.width*scale,img.height*scale)
      }
      await window.photo('portrait')
      clearInterval(window.fakeCamera)
      window.fakeCamera=setInterval(()=>{ctx.clearRect(0,0,640,480);window.draw()},33)
      return c.captureStream(30)
    }
  })
  await page.goto('http://127.0.0.1:5186')
  await page.evaluate(async()=>{
    const worker=new Worker('./worker.js',{type:'module'})
    const c=document.createElement('canvas')
    c.width=c.height=240
    const ctx=c.getContext('2d')
    const anchors=[[33,50,65],[263,190,65],[159,77,59],[145,77,73],[386,163,59],[374,163,73],
      [0,120,136],[17,120,162],[37,100,136],[84,100,162],[267,140,136],[314,140,162],[61,78,148],[291,162,148]]
    const points=new Float32Array(478*3)
    function sample(time,shift,delta,brightness){
      ctx.fillStyle='#111'
      ctx.fillRect(0,0,240,240)
      for(const [id,x,y] of anchors){
        points[3*id]=x/240
        points[3*id+1]=y/240
        const dy=y===162?delta:y===59?delta:0
        for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++){
          const v=brightness+Math.round(80+53*Math.sin(347*i+13*j*j+id))
          ctx.fillStyle='rgb('+v+','+v+','+v+')'
          ctx.fillRect(x+i+shift,y+j+dy,1,1)
        }
      }
      const frame=new VideoFrame(c,{timestamp:time*1000})
      return new Promise((resolve,reject)=>{
        worker.onerror=reject
        worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.motion)
        worker.postMessage({frame,time,kind:'flow',points},[frame])
      })
    }
    await sample(10,0,0,0)
    const move=await sample(43,1,2,24)
    if(!Number.isFinite(move?.gap)||!Number.isFinite(move.left)||Math.abs(move.gap*140-2)>.25||Math.abs(move.left*140+2)>.25||move.width!==0)
      throw Error('Flow motion mismatch '+JSON.stringify(move))
    const still=await sample(76,1,2,6)
    if(still.gap!==0||still.left!==0)throw Error('Brightness triggered false motion')
    if(await sample(210,1,2,0))throw Error('Stale image accepted')
    worker.terminate()
  })
  console.log('PASS sparse flow with 2 px motion, translation, brightness and stale frames')
  await page.waitForTimeout(750)
  await page.screenshot({path:'preview.png'})
  const viewer=await browser.newPage({viewport:{width:1280,height:720}})
  await viewer.goto('http://127.0.0.1:5186/obs.html')
  await page.click('#output')
  const hasFrame=()=>document.querySelector('canvas').getContext('2d').getImageData(640,360,1,1).data[3]===255
  await viewer.waitForFunction(hasFrame,null,{timeout:6000})
  if(await viewer.evaluate(()=>document.documentElement.scrollWidth>1280||document.documentElement.scrollHeight>720))
    throw Error('OBS output overflow')
  await page.click('#output')
  await viewer.waitForFunction(()=>document.querySelector('canvas').getContext('2d').getImageData(640,360,1,1).data[3]===0,null,{timeout:5000})
  // BroadcastChannel only coordinates studio tabs within the same browser profile.
  const studio=await context.newPage()
  await studio.goto('http://127.0.0.1:5186/?obs=1')
  await viewer.waitForFunction(hasFrame,null,{timeout:6000})
  if(await studio.evaluate(()=>!!document.querySelector('video').srcObject))throw Error('Launcher opened camera')
  await page.click('#output')
  await studio.waitForFunction(()=>document.querySelector('#outputStatus').hidden,null,{timeout:4000})
  await page.click('#output')
  await studio.close()
  await viewer.close()
  console.log('PASS clean OBS output and clear on stop')
  await page.uncheck('#emphasis')
  await page.check('#emphasis')
  await page.evaluate(async()=>{
    const T=await import('three')
    const {robot}=await import('./rig.js')
    const {drive,tissueMotion}=await import('./motion.js')
    const q=new T.Quaternion(),matrix=new T.Matrix4().elements
    const renderer=new T.WebGLRenderer({antialias:true})
    renderer.setSize(1100,660)
    const scene=new T.Scene()
    scene.background=new T.Color(0x26344b)
    scene.add(new T.HemisphereLight(0xfffaff,0xb3c3ee,1.88))
    const light=new T.DirectionalLight(0xfff5e9,2.12)
    light.position.set(3,5,4)
    scene.add(light)
    const camera=new T.OrthographicCamera(-4.75,4.75,2.85,-2.85,.01,100)
    camera.position.set(0,3.10,6)
    function measure(rig,w,mirror=false,dt=1){
      rig.apply({matrix,w},null,null,mirror,q,dt)
      const top=rig.root.getObjectByName('UpperLip').geometry.attributes.position
      const low=rig.root.getObjectByName('LowerLip').geometry.attributes.position
      const n=top.count-2,mid=n/2
      if(!w.jawOpen){
        for(let j=0;j<=n;j+=2)if(top.getY(j)!==low.getY(j+1))throw Error('Incomplete seal')
      }
      return {gap:top.getY(mid)-low.getY(mid+1),width:top.getX(n)-top.getX(0),
        arc:top.getY(mid)-(top.getY(0)+top.getY(n))/2,
        tilt:top.getY(n)-top.getY(0),x:top.getX(mid),y:top.getY(mid),z:top.getZ(mid)}
    }
    for(const [row,variant] of ['orbit','miso','pip'].entries()){
      const make=()=>robot({variant,body:false})
      const rig=make()
      const rest={width:.5,gap:.01,w:{mouthSmileLeft:0,mouthSmileRight:0}}
      let previousGap
      for(let cycle=0;cycle<16;cycle++){
        for(const gap of [.015,cycle<10?.058:.038,.033,.014]){
          const face=drive({...rest,matrix,gap},rest,null,null,.75,previousGap)
          const m=measure(rig,face.w,false,1/120)
          if(gap===.014?m.gap!==0:m.gap<.009)throw Error('Missed rapid transition')
          previousGap=gap
        }
      }
      for(const jawOpen of [.08,.72]){
        rig.setEmphasis(false)
        const base=measure(rig,{jawOpen},false,1/120)
        rig.setEmphasis(true)
        const boosted=measure(rig,{jawOpen},false,1/120)
        if(jawOpen===.08?boosted.gap<3*base.gap:boosted.gap!==base.gap)throw Error('Opening gain')
      }
      const local=Array.from({length:478},()=>({x:0,y:0,z:0}))
      const input={w:{jawOpen:.12},local,neutral:{local:structuredClone(local)}}
      local[37].y=local[267].y=.05
      tissueMotion(input)
      rig.setTissue(false)
      const base=measure(rig,input.w)
      rig.setTissue(true)
      if(measure(rig,input.w).y<=base.y)throw Error('Upper lip assist failed')
      const smirk={mouthLeft:.6,mouthSmileLeft:.66,lipCornerLeft:.44}
      for(const jawOpen of [.025,.04,.08,.14]){
        const quiet=measure(rig,{jawOpen,mouthFunnel:.32})
        if(quiet.arc<.006)throw Error('Flat quiet O '+jawOpen+' '+quiet.arc)
        measure(rig,{jawOpen:0,mouthFunnel:.32})
      }
      const poses=[{},{jawOpen:.24,mouthPucker:.91},{jawOpen:.24,mouthFunnel:.91},smirk,smirk]
      const [neutral,u,o,left,right]=poses.map((w,i)=>{
        const head=make()
        const m=measure(head,w,i===4)
        head.root.position.set((i-2)*1.9,(1-row)*1.9,0)
        scene.add(head.root)
        return m
      })
      if(!(u.width<o.width&&o.width<neutral.width&&u.gap<o.gap&&u.z>o.z&&o.y>u.y))throw Error('Vowel separation')
      if(!(left.tilt>.08&&left.x>.07&&right.tilt<-.08&&right.x<-.07))throw Error('Smirk or mirror')
      if(measure(rig,{mouthSmileLeft:.8}).tilt<.05)throw Error('Independent corner lift')
      if(measure(rig,{mouthRight:1}).x>-.1)throw Error('Lateral slide')
    }
    renderer.render(scene,camera)
    const img=new Image()
    img.id='robotPreview'
    img.src=renderer.domElement.toDataURL()
    img.style='position:fixed;top:0;left:0;z-index:10'
    document.body.append(img)
    await img.decode()
    renderer.dispose()
  })
  await page.locator('#robotPreview').screenshot({path:'robot-expressions.png'})
  await page.locator('#robotPreview').evaluate(el=>el.remove())
  console.log('PASS Orbit, Miso and Pip lip response, rapid closure, rounding and smirks')
  await page.evaluate(async()=>{
    const {robot,loadVRM}=await import('./rig.js')
    const {Quaternion,Matrix4,Vector3}=await import('three')
    const rig=robot()
    const hand=()=>rig.bones.leftHand.getWorldPosition(new Vector3()).y
    const baseline=hand()
    const pose=Array.from({length:33},()=>({visibility:0}))
    for(const [i,y] of [[11,0],[13,-.25],[15,-.5]])pose[i]={visibility:1,x:.2,y,z:0}
    const face={w:{jawOpen:.6,eyeBlinkLeft:1},matrix:new Matrix4().makeRotationY(.4).toArray()}
    const apply=(f,p,m)=>rig.apply(f,p,null,m,new Quaternion(),1)
    apply(face,pose,false)
    if(hand()<baseline+1||rig.bones.head.rotation.y<.35)throw Error('Raised arm or head failed')
    apply(face,pose,true)
    if(Math.abs(hand()-baseline)>.01||rig.bones.head.rotation.y>-.35)throw Error('Mirror failed')
    apply(null,null,false)
    if(Math.abs(rig.bones.head.rotation.y)>.01)throw Error('Reset failed')
    const pip=robot({body:true,variant:'pip'})
    const height=key=>pip.bones[key].getWorldPosition(new Vector3()).y
    const wrist=height('leftHand'),ankle=height('leftFoot')
    const full=pose.slice()
    for(const [i,x] of [[23,.1],[25,.4],[27,.7]])full[i]={visibility:1,x,y:0,z:0}
    pip.apply(face,full,null,false,new Quaternion(),1)
    if(height('leftHand')<wrist+1||height('leftFoot')<ankle+1)throw Error('Pip arm or leg failed')
    pip.apply(null,null,null,false,new Quaternion(),1)
    if(Math.abs(height('leftFoot')-ankle)>.01)throw Error('Pip leg reset failed')
    // Minimal VRM humanoid skeleton, built locally without third-party artwork.
    const nodes=[],humanBones={}
    function add(name,parent,x,y){
      const node=nodes.push({name,translation:[x,y,0],children:[]})-1
      humanBones[name]={node}
      if(parent)nodes[humanBones[parent].node].children.push(node)
    }
    add('hips',null,0,1)
    add('spine','hips',0,.2)
    add('head','spine',0,.5)
    for(const side of ['left','right']){
      const s=side==='left'?1:-1
      add(side+'UpperArm','spine',s*.2,.3)
      add(side+'LowerArm',side+'UpperArm',s*.3,0)
      add(side+'Hand',side+'LowerArm',s*.3,0)
      add(side+'UpperLeg','hips',s*.1,0)
      add(side+'LowerLeg',side+'UpperLeg',0,-.45)
      add(side+'Foot',side+'LowerLeg',0,-.45)
    }
    const vrm={specVersion:'1.0',meta:{name:'Test',authors:['Test'],licenseUrl:'https://vrm.dev/licenses/1.0/'},humanoid:{humanBones}}
    const doc={asset:{version:'2.0'},nodes,scene:0,scenes:[{nodes:[0]}],extensionsUsed:['VRMC_vrm'],extensions:{VRMC_vrm:vrm}}
    const imported=await loadVRM(new Blob([JSON.stringify(doc)]))
    imported.apply(face,pose,null,false,new Quaternion(),1)
    if(imported.bones.leftHand.getWorldPosition(new Vector3()).y<1.9)throw Error('VRM arm failed')
  })
  if(process.env.GPU)await page.selectOption('#gpu','1')
  if(await page.inputValue('#rate')!=='0'||!await page.isDisabled('#rate'))throw Error('Expected face only')
  await page.click('#start')
  const wait=async predicate=>{
    try{await page.waitForFunction(predicate,null,{timeout:20000})}
    catch(e){console.log(await page.locator('body').innerText());throw e}
  }
  await wait(()=>!document.querySelector('#center').disabled)
  await page.evaluate(()=>window.testLips='still')
  await page.click('#center')
  await wait(()=>!document.querySelector('#smile').disabled)
  await page.click('#speech')
  await wait(()=>!document.querySelector('#coach').hidden)
  await wait(()=>document.querySelector('#coach').hidden)
  if(!(await page.innerText('#note')).includes('Too little'))throw Error('Static image accepted for speech calibration')
  await page.click('#speech')
  await page.click('#speech')
  await wait(()=>document.querySelector('#coach').hidden)
  if(process.env.FULL_SPEECH){
    await page.evaluate(()=>window.testLips='detailed')
    await page.click('#detail')
    await page.waitForFunction(()=>document.querySelector('#coach').hidden,null,{timeout:30000})
    const result=await page.innerText('#note')
    if(!result.includes('Detailed calibration saved'))throw Error(result)
    console.log('PASS detailed speech calibration')
    await page.click('#detail')
    await page.click('#detail')
    await wait(()=>document.querySelector('#coach').hidden)
    await page.evaluate(()=>window.testLips='moving')
    await page.click('#speech')
    await page.waitForFunction(()=>document.querySelector('#note').innerText.includes('Speech calibrated'),null,{timeout:9000})
    console.log('PASS four-second calibration')
    await page.click('#saveFit')
    await page.click('#start')
    await page.click('#start')
    await wait(()=>!document.querySelector('#saveFit').disabled&&!document.querySelector('#center').disabled)
    await page.click('#forgetFit')
    if(await page.evaluate(()=>localStorage.getItem('orbit.fit.v1')))throw Error('Saved fit not deleted')
    console.log('PASS saved fit restored on restart and deleted')
  }
  await page.evaluate(()=>window.testLips=null)
  if(process.env.TEST_PORTRAIT){
    for(let i=0;i<2;i++){
      await page.setInputFiles('#photo',process.env.TEST_PORTRAIT)
      await wait(()=>document.querySelector('#note').innerText.includes('Portrait ready'))
      await page.click('#orbit')
    }
  }
  await wait(()=>document.querySelector('#stats').innerText.includes('fps'))
  console.log(await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  }))
  for(let i=0;i<3;i++){
    await page.waitForTimeout(1050)
    console.log(await page.locator('#stats').innerText(),await page.inputValue('#gpu'))
  }
  await page.selectOption('#tracking','enhanced')
  await wait(()=>/matched frames|Using Standard/.test(document.querySelector('#flowStats').textContent))
  let totalMatched=0,paused=0
  for(let i=0;i<3;i++){
    await page.waitForTimeout(1050)
    const stats=await page.innerText('#flowStats')
    if(stats.includes('Using Standard'))paused++
    totalMatched+=Number(stats.match(/(\d+)\//)?.[1]||0)
    console.log('Enhanced',await page.innerText('#stats'),stats)
  }
  if(!totalMatched&&!paused)throw Error('No synchronized frames')
  if(await page.inputValue('#tracking')!=='enhanced')throw Error('Enhanced worker failed')
  await page.selectOption('#tracking','standard')
  if(await page.isVisible('#flowStats'))throw Error('Parallel stats still visible')
  if(await page.isDisabled('#smile'))throw Error('Switch reset calibration')
  await page.click('#editor summary')
  await page.check('#bodyMode')
  await page.click('#miso')
  await page.click('[title="Eyes and mouth · Ocean"]')
  await page.click('[title="Shell · Copper"]')
  await page.click('[title="Accents · Marine"]')
  const look=await page.evaluate(()=>JSON.parse(localStorage.getItem('orbit.robots')))
  if(!look.body||look.variant!=='miso'||!look.light||!look.shell||!look.trim)throw Error('Appearance missing')
  if(!await page.isVisible('#tissueControl'))throw Error('Miso assist missing')
  if(await page.inputValue('#rate')!=='15')throw Error('Body tracking setting lost')
  await page.evaluate(()=>window.photo('pose'))
  await wait(()=>/body/i.test(document.querySelector('#status').textContent))
  console.log('PASS customized robot body with pose tracking')
  await page.click('#orbit')
  await page.click('#pip')
  if(!await page.isVisible('#tissueControl'))throw Error('Mouth assist missing')
  await page.selectOption('#rate','0')
  await wait(()=>!/body/i.test(document.querySelector('#status').textContent))
  await page.keyboard.press('f')
  await page.locator('aside').waitFor({state:'hidden'})
  await page.keyboard.press('Escape')
  await page.click('#start')
  await wait(()=>!document.querySelector('video').srcObject)
  if(errors.length)throw errors[0]
  console.log('PASS')
}finally{await browser?.close();server.kill()}
