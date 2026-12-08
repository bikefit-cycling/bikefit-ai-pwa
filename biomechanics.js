/* BikeFit AI Professional — motore biomeccanico preliminare e trasparente.
   Non sostituisce una valutazione dinamica validata da un bike fitter. */
(function (global) {
  "use strict";
  const num = v => v !== "" && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null;
  const rnd = (v, d = 1) => v == null ? null : Number(v.toFixed(d));
  function angle(a, b, c) {
    if (!a || !b || !c || ![a.x,a.y,b.x,b.y,c.x,c.y].every(v => num(v) !== null)) return null;
    const ux=+a.x-+b.x, uy=+a.y-+b.y, vx=+c.x-+b.x, vy=+c.y-+b.y;
    const den=Math.hypot(ux,uy)*Math.hypot(vx,vy);
    if (!den) return null;
    return rnd(Math.acos(Math.max(-1,Math.min(1,(ux*vx+uy*vy)/den)))*180/Math.PI,1);
  }
  function compute(r, b, current = {}) {
    r=r||{}; b=b||{};
    const inseam=num(r.inseam), height=num(r.height), stack=num(b.stack), frameReach=num(b.reach), stem=num(b.stem);
    const issues=[];
    if (inseam===null || inseam<=0) issues.push("Inserire il cavallo in millimetri per calcolare il riferimento iniziale dell'altezza sella.");
    if (height===null || height<=0) issues.push("Altezza ciclista assente o non valida.");
    if (stack===null || stack<=0 || frameReach===null || frameReach<=0) issues.push("Inserire stack e reach ufficiali del telaio in millimetri.");
    if (stem===null || stem<=0) issues.push("Lunghezza attacco mancante o non valida.");
    const saddle=inseam!==null && inseam>0 ? rnd(inseam*0.883,0) : null;
    const feet=["right","left"].map(side=>{
      const f=r.feet?.[side]||{}, L=num(f.length), m1=num(f.mtp1), m5=num(f.mtp5);
      const valid=L!==null && L>0;
      return {side,length:L,mtp1FromHeel:m1,mtp5FromHeel:m5,
        firstMTPFromToe:valid&&m1!==null?rnd(L-m1):null,
        fifthMTPFromToe:valid&&m5!==null?rnd(L-m5):null,width:num(f.width),
        validation:(!valid?"Lunghezza piede non inserita":(m1!==null&&(m1<0||m1>L)?"Controllare la misura della 1ª MTP":"ok"))};
    });
    const inputs=[inseam,height,stack,frameReach,stem];
    const completeness=Math.round(inputs.filter(v=>v!==null&&v>0).length/5*100);
    const curSaddle=num(current.saddle);
    return {
      createdAt:new Date().toISOString(),riderId:r.id||null,bikeId:b.id||null,completeness,issues,
      saddleHeight:{value:saddle,unit:"mm",method:"cavallo × 0,883",status:"baseline preliminare: non è una quota prescrittiva",deltaFromCurrent:saddle!==null&&curSaddle!==null?rnd(saddle-curSaddle,0):null},
      current:{saddle:curSaddle,setback:num(current.setback),drop:num(current.drop),reach:num(current.reach)},
      setback:{value:num(current.setback),unit:"mm",status:"misura attuale, non ottimizzata"},
      drop:{value:num(current.drop),unit:"mm",status:"misura attuale, non ottimizzata"},
      reach:{value:num(current.reach),unit:"mm",status:"misura attuale, non ottimizzata"},
      frame:{stack,reach:frameReach,stemLength:stem,stemAngle:num(b.stemAngle),seatAngle:num(b.seatAngle),headAngle:num(b.headAngle),type:b.type||null},
      feet,
      disclaimer:"La formula cavallo × 0,883 è soltanto una baseline storica. La quota effettiva dipende da pedivelle, pedali, scarpe, sella, mobilità, obiettivo, comfort e cinematica; va verificata sul ciclista."
    };
  }
  function cleatReference(f) {
    const L=num(f?.length),m1=num(f?.mtp1),m5=num(f?.mtp5);
    if(L===null||L<=0||m1===null||m1<0||m1>L) return {available:false,reason:"Inserire lunghezza piede valida e distanza tallone–1ª MTP."};
    return {available:true,heelToFirstMTP:m1,firstMTPFromToe:rnd(L-m1),fifthMTPFromToe:L!==null&&m5!==null?rnd(L-m5):null,
      note:"Riferimenti anatomici da trasferire sulla scarpa indossata e verificare palpando le teste metatarsali. Non sono una prescrizione automatica della posizione tacchetta."};
  }
  function videoAngles(p) { return {knee:angle(p.hip,p.knee,p.ankle),ankle:angle(p.knee,p.ankle,p.foot),torso:angle(p.shoulder,p.hip,p.knee),elbow:angle(p.shoulder,p.elbow,p.wrist),shoulder:angle(p.hip,p.shoulder,p.elbow)}; }
  function videoQuality(m={}) {
    const notes=[];
    if(!(Number(m.fps)>=30)) notes.push("Preferire almeno 30 fps, idealmente 60.");
    if(!m.sideView) notes.push("Ripresa laterale perpendicolare alla bici.");
    if(!m.fullBody) notes.push("Inquadrare ciclista e punti di contatto.");
    if(!m.cameraStable) notes.push("Fotocamera fissa, senza zoom digitale.");
    if(!m.scaleVisible) notes.push("Inserire un riferimento metrico sul piano della bici.");
    return {ready:notes.length===0,notes};
  }
  global.BikeFitEngine={compute,cleatReference,videoAngles,videoQuality,angle};
})(typeof window!=="undefined"?window:globalThis);
