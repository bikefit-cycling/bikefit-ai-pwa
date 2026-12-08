/* Client-side pose estimation using MediaPipe Pose Landmarker.
   Requires network access on first use to load the JS runtime and model. Video stays in the browser. */
(() => {
  'use strict';
  const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
  let landmarkerPromise;
  let previewLandmarker=null;
  let previewBusy=false;
  const $ = id => document.getElementById(id);
  const clamp = n => Math.max(-1, Math.min(1, n));
  function angle(a,b,c) {
    if (!a || !b || !c) return null;
    const u=[a.x-b.x,a.y-b.y], v=[c.x-b.x,c.y-b.y];
    const den=Math.hypot(...u)*Math.hypot(...v);
    if (!den) return null;
    return +(Math.acos(clamp((u[0]*v[0]+u[1]*v[1])/den))*180/Math.PI).toFixed(1);
  }
  async function getLandmarker(status) {
    if (!landmarkerPromise) landmarkerPromise=(async()=>{
      status('Caricamento del modello AI (prima esecuzione: serve Internet)…');
      const vision=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
      const fileset=await vision.FilesetResolver.forVisionTasks(WASM);
      const options={baseOptions:{modelAssetPath:MODEL,delegate:'GPU'},runningMode:'VIDEO',numPoses:1,minPoseDetectionConfidence:0.45,minPosePresenceConfidence:0.45,minTrackingConfidence:0.45};
      try { return await vision.PoseLandmarker.createFromOptions(fileset,options); }
      catch(gpuError) { options.baseOptions.delegate='CPU'; return vision.PoseLandmarker.createFromOptions(fileset,options); }
    })().catch(err=>{landmarkerPromise=null;throw err;});
    return landmarkerPromise;
  }
  const sides=[
    {name:'destra',shoulder:12,elbow:14,wrist:16,hip:24,knee:26,ankle:28,heel:30,foot:32},
    {name:'sinistra',shoulder:11,elbow:13,wrist:15,hip:23,knee:25,ankle:27,heel:29,foot:31}
  ];
  function analyzeLandmarks(lm) {
    const candidates=sides.map(s=>({s,visibility:[s.shoulder,s.elbow,s.wrist,s.hip,s.knee,s.ankle,s.foot].map(i=>lm[i]?.visibility||0)}));
    candidates.sort((a,b)=>b.visibility.reduce((x,y)=>x+y,0)-a.visibility.reduce((x,y)=>x+y,0));
    const {s,visibility}=candidates[0];
    const point=i=>lm[i] && (lm[i].visibility??0)>=0.35 ? lm[i] : null;
    const sh=point(s.shoulder),el=point(s.elbow),wr=point(s.wrist),hip=point(s.hip),kn=point(s.knee),an=point(s.ankle),foot=point(s.foot);
    return {side:s.name,confidence:+(visibility.reduce((a,b)=>a+b,0)/visibility.length).toFixed(2),
      knee:angle(hip,kn,an),ankle:angle(kn,an,foot),torso:angle(sh,hip,kn),elbow:angle(sh,el,wr),shoulder:angle(hip,sh,el),landmarks:lm};
  }
  function draw(canvas,video,lm) {
    const w=video.videoWidth,h=video.videoHeight;if(!w||!h)return;
    canvas.width=w;canvas.height=h;const c=canvas.getContext('2d');c.clearRect(0,0,w,h);
    const links=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[27,29],[29,31],[24,26],[26,28],[28,30],[30,32]];
    c.lineWidth=Math.max(3,w/240);c.strokeStyle='#20d68b';c.fillStyle='#ffcc45';
    for(const [a,b] of links){const p=lm[a],q=lm[b];if((p.visibility??0)<.35||(q.visibility??0)<.35)continue;c.beginPath();c.moveTo(p.x*w,p.y*h);c.lineTo(q.x*w,q.y*h);c.stroke();}
    for(const p of lm){if((p.visibility??0)<.45)continue;c.beginPath();c.arc(p.x*w,p.y*h,Math.max(3,w/180),0,Math.PI*2);c.fill();}
  }
  const fmt=(v)=>v==null?'—':`${v.toFixed(1)}°`;
  function renderSummary(samples) {
    const keys=['knee','ankle','torso','shoulder','elbow'];
    const labels={knee:'Ginocchio',ankle:'Caviglia',torso:'Busto',shoulder:'Spalla',elbow:'Gomito'};
    const html=keys.map(k=>{const a=samples.map(s=>s[k]).filter(Number.isFinite);if(!a.length)return `<div class="personrow"><span>${labels[k]}</span><b>Non rilevato</b></div>`;const min=Math.min(...a),max=Math.max(...a),mean=a.reduce((x,y)=>x+y,0)/a.length;return `<div class="personrow"><span>${labels[k]}</span><b>${fmt(mean)} <small class="muted">(${fmt(min)}–${fmt(max)})</small></b></div>`;}).join('');
    $('poseResults').innerHTML=`<div class="success notice">Analisi completata: ${samples.length} campioni · lato prevalente ${samples[Math.floor(samples.length/2)]?.side||'—'}. Angoli 2D indicativi, non diagnosi né prescrizioni.</div>${html}`;
  }
  function seekTo(video, time) {
    const target=Math.max(0,Math.min(time,Math.max(0,video.duration-0.04)));
    if(Math.abs(video.currentTime-target)<0.015 && video.readyState>=2) return Promise.resolve();
    return new Promise((resolve,reject)=>{
      let settled=false;
      const cleanup=()=>{clearTimeout(timer);video.removeEventListener('seeked',done);video.removeEventListener('error',failed);};
      const finish=(fn,value)=>{if(settled)return;settled=true;cleanup();fn(value);};
      const done=()=>finish(resolve);
      const failed=()=>finish(reject,new Error('Errore durante il posizionamento del fotogramma.'));
      const timer=setTimeout(()=>finish(reject,new Error('Timeout durante la lettura del fotogramma video.')),5000);
      video.addEventListener('seeked',done,{once:true});video.addEventListener('error',failed,{once:true});
      video.currentTime=target;
    });
  }
  async function drawPreviewPose() {
    const video=$('videoPreview'),canvas=$('poseCanvas');
    if(previewBusy||!previewLandmarker||!video||video.readyState<2||!video.videoWidth)return;
    previewBusy=true;
    try {const result=previewLandmarker.detectForVideo(video,performance.now());if(result.landmarks?.[0])draw(canvas,video,result.landmarks[0]);else canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);}
    catch(e) { /* A frame may be unavailable while the browser is seeking. */ }
    finally {previewBusy=false;}
  }

  async function runAnalysis() {
    const video=$('videoPreview'),canvas=$('poseCanvas'),status=t=>{$('poseStatus').textContent=t;};
    if(!video.src||!Number.isFinite(video.duration)){status('Carica prima un video valido.');return;}
    const button=$('analyzePose');button.disabled=true;$('poseResults').innerHTML='';
    const wasPaused=video.paused,oldTime=video.currentTime;
    try {
      const pose=await getLandmarker(status);previewLandmarker=pose;
      video.pause();
      const duration=video.duration,step=0.25,samples=[];
      status('Analisi in corso: campionamento del video a 4 fotogrammi al secondo…');
      for(let t=0;t<duration;t+=step){
        await seekTo(video,t);
        if(video.readyState<2)continue;
        const result=pose.detectForVideo(video,performance.now());
        if(result.landmarks?.[0]){const data=analyzeLandmarks(result.landmarks[0]);data.time=+t.toFixed(2);samples.push(data);draw(canvas,video,result.landmarks[0]);}
        if(samples.length%12===0)status(`Analisi in corso… ${t.toFixed(1)} / ${duration.toFixed(1)} secondi`);
      }
      if(!samples.length){status('Nessun corpo rilevato. Riprendi lateralmente, con tutto il corpo visibile e buona illuminazione.');return;}
      renderSummary(samples);status(`Completato: ${samples.length} campioni validi su circa ${Math.ceil(duration/step)} previsti.`);
      window.dispatchEvent(new CustomEvent('bikefit-pose-results',{detail:{samples,summary:keysSummary(samples)}}));
    } catch(err) {
      console.error(err);status('Analisi interrotta: '+(err.message||err)+' Verifica che il video sia leggibile e riprova.');
    } finally {
      try {await seekTo(video,oldTime);} catch(e) {}
      if(!wasPaused)video.play().catch(()=>{});
      button.disabled=false;
    }
  }
  function keysSummary(samples){const out={};for(const k of ['knee','ankle','torso','shoulder','elbow']){const a=samples.map(s=>s[k]).filter(Number.isFinite);out[k]=a.length?{min:+Math.min(...a).toFixed(1),max:+Math.max(...a).toFixed(1),mean:+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1)}:null;}return out;}
  $('analyzePose')?.addEventListener('click',runAnalysis);
  $('videoPreview')?.addEventListener('seeked',()=>{drawPreviewPose();});
  $('videoPreview')?.addEventListener('loadeddata',()=>{drawPreviewPose();});
})();
