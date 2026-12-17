import {FilesetResolver,FaceLandmarker,PoseLandmarker} from '/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs'
let face,pose
self.onmessage=async({data:{frame,time,kind,gpu}})=>{
  try{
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
