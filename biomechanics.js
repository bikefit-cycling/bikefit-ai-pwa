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
    const inseam=num(r.inseam), height=num(r.height), stack=num(b.stack), frameReach=num(b.reach), stem=num(b.stem), crankLength=num(b.crankLength);
    const issues=[];
    if (inseam===null || inseam<=0) issues.push("Inserire il cavallo in millimetri per calcolare il riferimento iniziale dell'altezza sella.");
    if (height===null || height<=0) issues.push("Altezza ciclista assente o non valida.");
    if (stack===null || stack<=0 || frameReach===null || frameReach<=0) issues.push("Inserire stack e reach ufficiali del telaio in millimetri.");
    if (stem===null || stem<=0) issues.push("Lunghezza attacco mancante o non valida.");
    if (crankLength===null || crankLength<100 || crankLength>220) issues.push("Inserire una lunghezza pedivella valida (100–220 mm) nella scheda della bicicletta.");
    const rawSaddle=inseam!==null && inseam>0 ? inseam*0.883 : null;
    const crankValid=crankLength!==null && crankLength>=100 && crankLength<=220;
    // Non applichiamo una correzione automatica all'altezza sella: la pedivella cambia
    // sia l'estensione al PMI sia la flessione al PMA. La quota va verificata dinamicamente.
    const saddle=rawSaddle!==null && crankValid ? rnd(rawSaddle,0) : null;
    const pedalPath=crankValid ? {length:crankLength,radius:crankLength,diameter:rnd(crankLength*2,1),circumference:rnd(2*Math.PI*crankLength,1),deltaVs170:rnd(crankLength-170,1),verticalStroke:rnd(crankLength*2,1),topDeadCenterOffset:rnd(crankLength,1),bottomDeadCenterOffset:rnd(-crankLength,1),status:"Geometria ideale: raggio = lunghezza pedivella; diametro ed escursione verticale = 2 × lunghezza; circonferenza = 2π × lunghezza. Non include pedale, scarpa o movimento del piede."} : null;
    const feet=["right","left"].map(side=>{
      const f=r.feet?.[side]||{}, L=num(f.length), m1=num(f.mtp1), m5=num(f.mtp5);
      const valid=L!==null && L>0;
      return {side,length:L,mtp1FromHeel:m1,mtp5FromHeel:m5,
        firstMTPFromToe:valid&&m1!==null?rnd(L-m1):null,
        fifthMTPFromToe:valid&&m5!==null?rnd(L-m5):null,width:num(f.width),
        validation:(!valid?"Lunghezza piede non inserita":(m1!==null&&(m1<0||m1>L)?"Controllare la misura della 1ª MTP":"ok"))};
    });
    const inputs=[inseam,height,stack,frameReach,stem,crankLength];
    const completeness=Math.round(inputs.filter(v=>v!==null&&v>0).length/6*100);
    const curSaddle=num(current.saddle);
    return {
      createdAt:new Date().toISOString(),riderId:r.id||null,bikeId:b.id||null,completeness,issues,
      saddleHeight:{value:saddle,rawValue:rawSaddle!==null?rnd(rawSaddle,0):null,unit:"mm",method:"cavallo × 0,883; baseline preliminare, senza correzione automatica per pedivella",status:"riferimento iniziale da verificare dinamicamente",deltaFromCurrent:saddle!==null&&curSaddle!==null?rnd(saddle-curSaddle,0):null},
      crank:{length:crankValid?crankLength:null,referenceLength:170,deltaVsReference:pedalPath?.deltaVs170??null,pedalPath},
      current:{saddle:curSaddle,setback:num(current.setback),drop:num(current.drop),reach:num(current.reach)},
      setback:{value:num(current.setback),unit:"mm",status:"misura attuale, non ottimizzata"},
      drop:{value:num(current.drop),unit:"mm",status:"misura attuale, non ottimizzata"},
      reach:{value:num(current.reach),unit:"mm",status:"misura attuale, non ottimizzata"},
      frame:{stack,reach:frameReach,stemLength:stem,stemAngle:num(b.stemAngle),seatAngle:num(b.seatAngle),headAngle:num(b.headAngle),type:b.type||null},
      feet,
      disclaimer:"La formula cavallo × 0,883 è soltanto una baseline storica e non viene corretta automaticamente in base alla pedivella: una pedivella più lunga aumenta il raggio e modifica sia l’estensione al PMI sia la flessione al PMA. La quota effettiva va verificata dinamicamente con video calibrato e valutazione del ciclista. Gli angoli articolari non sono dedotti dalla sola lunghezza pedivella."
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
