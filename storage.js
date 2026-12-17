/* BikeFit AI — validazione dei dati salvati e dei backup importati.
   Ogni record viene ricostruito campo per campo: chiavi sconosciute, tipi errati,
   numeri fuori intervallo e identificativi non sicuri vengono scartati. */
(function (global) {
  "use strict";
  const SCHEMA_VERSION = 2;
  const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  const newId = () => (global.crypto?.randomUUID ? global.crypto.randomUUID() : "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10));
  const str = (v, max = 200) => (typeof v === "string" ? v.slice(0, max) : v == null ? "" : String(v).slice(0, max));
  const n = (v, min, max) => { if (v === "" || v === null || v === undefined || typeof v === "boolean") return null; const x = Number(v); return Number.isFinite(x) && x >= min && x <= max ? x : null; };
  const id = v => (typeof v === "string" && ID_RE.test(v) ? v : null);
  const date = v => { const d = new Date(v); return typeof v === "string" && !isNaN(d) ? d.toISOString() : null; };
  const oneOf = (v, list, def) => (list.includes(v) ? v : def);

  const foot = f => ({ length: n(f?.length, 100, 400), mtp1: n(f?.mtp1, 0, 400), mtp5: n(f?.mtp5, 0, 400), width: n(f?.width, 40, 200) });
  const rider = r => ({
    id: id(r?.id) || newId(), name: str(r?.name, 80) || "Senza nome", dob: /^\d{4}-\d{2}-\d{2}$/.test(r?.dob || "") ? r.dob : "",
    height: n(r?.height, 80, 250), inseam: n(r?.inseam, 400, 1200), torso: n(r?.torso, 200, 1000), arm: n(r?.arm, 200, 1000),
    femur: n(r?.femur, 200, 800), tibia: n(r?.tibia, 200, 800), shoulders: n(r?.shoulders, 200, 700),
    mobility: oneOf(r?.mobility, ["non valutata", "Limitata", "Media", "Buona", "Elevata"], "non valutata"),
    feet: { right: foot(r?.feet?.right), left: foot(r?.feet?.left) }, notes: str(r?.notes, 2000)
  });
  const bike = b => ({
    id: id(b?.id) || newId(), name: str(b?.name, 80) || "Senza nome", type: oneOf(b?.type, ["Strada", "Cronometro", "Triathlon", "Gravel", "MTB"], "Strada"),
    brand: str(b?.brand, 60), model: str(b?.model, 60), year: n(b?.year, 1950, 2100), size: str(b?.size, 20),
    stack: n(b?.stack, 300, 800), reach: n(b?.reach, 250, 600), seatAngle: n(b?.seatAngle, 60, 85), headAngle: n(b?.headAngle, 55, 80),
    crankLength: n(b?.crankLength, 100, 220), stem: n(b?.stem, 0, 200), stemAngle: n(b?.stemAngle, -45, 45), bar: n(b?.bar, 250, 600),
    pedals: str(b?.pedals, 60), shoes: str(b?.shoes, 60), shoeSize: str(b?.shoeSize, 20), stackPedal: n(b?.stackPedal, 0, 60), cleat: str(b?.cleat, 60), notes: str(b?.notes, 2000)
  });
  const fit = f => ({
    id: id(f?.id) || newId(), riderId: id(f?.riderId), bikeId: id(f?.bikeId), date: date(f?.date) || new Date().toISOString(),
    saddleBaseline: n(f?.saddleBaseline, 0, 1500), currentSaddle: n(f?.currentSaddle, 0, 1500), currentSetback: n(f?.currentSetback, -100, 300),
    currentDrop: n(f?.currentDrop, -300, 300), currentReach: n(f?.currentReach, 0, 1000), crankLength: n(f?.crankLength, 100, 220),
    completeness: n(f?.completeness, 0, 100), engineVersion: str(f?.engineVersion, 20)
  });
  const ang = v => n(v, 0, 180);
  const videoNote = v => ({
    id: id(v?.id) || newId(), date: date(v?.date) || new Date().toISOString(), riderId: id(v?.riderId), bikeId: id(v?.bikeId),
    knee: ang(v?.knee), kneeTop: ang(v?.kneeTop), ankle: ang(v?.ankle), hip: ang(v?.hip), torso: n(v?.torso, -90, 90), shoulder: ang(v?.shoulder), elbow: ang(v?.elbow),
    cadence: n(v?.cadence, 0, 250), source: oneOf(v?.source, ["manuale", "automatica"], "manuale"), notes: str(v?.notes, 2000)
  });

  function emptyDb() { return { schema: SCHEMA_VERSION, riders: [], bikes: [], fits: [], videoNotes: [] }; }

  function sanitizeDb(d) {
    if (!d || typeof d !== "object" || !Array.isArray(d.riders) || !Array.isArray(d.bikes) || !Array.isArray(d.fits)) throw new Error("Struttura del backup non valida.");
    const cap = (a, max) => (Array.isArray(a) ? a.slice(0, max) : []);
    const out = { schema: SCHEMA_VERSION, riders: cap(d.riders, 500).map(rider), bikes: cap(d.bikes, 500).map(bike), fits: cap(d.fits, 5000).map(fit), videoNotes: cap(d.videoNotes, 5000).map(videoNote) };
    const uniq = a => { const seen = new Set(); return a.filter(x => (seen.has(x.id) ? false : seen.add(x.id))); };
    for (const k of ["riders", "bikes", "fits", "videoNotes"]) out[k] = uniq(out[k]);
    return out;
  }

  global.BikeFitData = { SCHEMA_VERSION, emptyDb, sanitizeDb, rider, bike, fit, videoNote, newId };
})(typeof window !== "undefined" ? window : globalThis);
