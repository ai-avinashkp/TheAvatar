import {FilesetResolver,FaceLandmarker,PoseLandmarker} from '/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs'
let face,pose
self.onmessage=async({data:{frame,time,kind,gpu,points:anchors}})=>{
  try{
    if(kind==='flow'){
      const start=performance.now()
      const motion=opticalFlow(frame,time,anchors)
      postMessage({time,motion,cost:performance.now()-start})
      return
    }
    if(!frame){
      const wasm=await FilesetResolver.forVisionTasks('/node_modules/@mediapipe/tasks-vision/wasm',true)
      const options=name=>({runningMode:'VIDEO',baseOptions:{
        modelAssetPath:'/assets/'+name+'.task',delegate:gpu?'GPU':'CPU'}})
      if(kind==="face")face=await FaceLandmarker.createFromOptions(wasm,{...options('face'),
        outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true})
      else pose=await PoseLandmarker.createFromOptions(wasm,options("pose"))
      postMessage({ready:true})
      return
    }
    if(face){
      const f=face.detectForVideo(frame,time)
      const weights=f.faceBlendshapes[0]?.categories.map(c=>[c.categoryName,c.score])
      const points=new Float32Array(478*3)
      f.faceLandmarks[0]?.forEach(({x,y,z},i)=>{
        points[3*i]=x;points[3*i+1]=y;points[3*i+2]=z
      })
      postMessage({face:weights?{w:Object.fromEntries(weights),matrix:f.facialTransformationMatrixes[0].data,
        points,aspect:frame.width/frame.height,time}:null,time},[points.buffer])
    }else{
      const p=pose.detectForVideo(frame,time)
      postMessage({pose:p.worldLandmarks[0]||null,screen:p.landmarks[0]})
    }

  }catch(e){postMessage({error:String(e)})}
  finally{frame?.close()}
}

// Separate worker instance. Keep only the previous small grayscale face crop.
let prior,context
function opticalFlow(frame,time,points){
  const width=frame.displayWidth,height=frame.displayHeight
  const x=i=>points[3*i]*width,y=i=>points[3*i+1]*height
  const dx=x(263)-x(33),dy=y(263)-y(33),span=Math.hypot(dx,dy)
  if(!(span>=54)||Math.abs(dy)>span*.42){prior=null;return null}
  const pad=Math.ceil(span*.25)
  const left=Math.max(0,Math.floor(Math.min(x(33),x(263)))-pad)
  const top=Math.max(0,Math.floor(Math.min(y(33),y(263)))-pad)
  const w=Math.min(384,width-left),h=Math.min(384,height-top)
  const cw=Math.min(w,Math.ceil(span*1.5)),ch=Math.min(h,Math.ceil(y(17)-top)+pad)
  if(cw<40||ch<40){prior=null;return null}
  context??=new OffscreenCanvas(384,384).getContext('2d',{willReadFrequently:true,alpha:false})
  context.drawImage(frame,left,top,cw,ch,0,0,cw,ch)
  const pixels=context.getImageData(0,0,cw,ch).data
  const gray=new Uint8Array(cw*ch)
  for(let i=0,j=0;i<gray.length;i++,j+=4)
    gray[i]=(77*pixels[j]+150*pixels[j+1]+29*pixels[j+2])>>8
  const a=prior,b=prior={gray,left,top,w:cw,h:ch,time}
  if(!a||time<=a.time||time-a.time>85)return null
  const offset=i=>matchBlock(a,b,Math.round(x(i)),Math.round(y(i)))
  // Subtract shared translation and project onto the face's own axes.
  function change(first,second,horizontal=false){
    const u=offset(first),v=offset(second)
    if(!u||!v)return null
    const mx=v.x-u.x,my=v.y-u.y
    const delta=horizontal?(mx*dx+my*dy)/span:(my*dx-mx*dy)/span
    return Math.abs(delta)<.32?0:delta/span
  }
  const lips=[change(0,17),change(37,84),change(267,314)].filter(Number.isFinite).sort((a,b)=>a-b)
  const gap=lips.length===3?lips[1]:lips.length===2&&Math.abs(lips[0]-lips[1])<.012?(lips[0]+lips[1])/2:null
  return {from:a.time,gap,width:change(61,291,true),right:change(159,145),left:change(386,374)}
}

// Sparse block matching with local brightness and contrast normalization.
// Reject weak texture, ambiguous motion, and peaks outside the search window.
function matchBlock(a,b,x,y){
  const inside=(p,r)=>x-p.left>=r&&y-p.top>=r&&x-p.left<p.w-r&&y-p.top<p.h-r
  if(!inside(a,4)||!inside(b,8))return null
  const start=(y-a.top-3)*a.w+x-a.left-4
  const end=(y-b.top-3)*b.w+x-b.left-4
  let sum=0,sq=0
  for(let j=0;j<7;j++)for(let i=0;i<9;i++){
    const v=a.gray[start+j*a.w+i]
    sum+=v;sq+=v*v
  }
  const variance=sq-sum*sum/63
  if(variance<63*16)return null
  const scores=new Float32Array(81)
  let best=-1,index=0
  for(let k=0;k<81;k++){
    const origin=end+(Math.floor(k/9)-4)*b.w+k%9-4
    let total=0,squares=0,product=0
    for(let j=0;j<7;j++)for(let i=0;i<9;i++){
      const v=b.gray[origin+j*b.w+i]
      total+=v;squares+=v*v;product+=v*a.gray[start+j*a.w+i]
    }
    const contrast=squares-total*total/63
    const score=contrast<63*16?-1:(product-sum*total/63)/Math.sqrt(variance*contrast)
    scores[k]=score
    if(score>best){best=score;index=k}
  }
  const ix=index%9,iy=Math.floor(index/9)
  if(best<.82||ix===0||ix===8||iy===0||iy===8)return null
  if(scores[40]>.998)return {x:0,y:0}
  for(let k=0;k<81;k++){
    if(scores[k]>best-.025&&(Math.abs(k%9-ix)>1||Math.abs(Math.floor(k/9)-iy)>1))return null
  }
  function peak(step){
    const l=scores[index-step],r=scores[index+step]
    return .5*(r-l)/Math.max(.001,2*best-l-r)
  }
  return {x:ix-4+peak(1),y:iy-4+peak(9)}
}
