/* Test del motore e della validazione dati: `node tests-engine.js` */
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const context = { Date, Math, Number, console }; context.window = context; context.globalThis = context; vm.createContext(context);
for (const f of ["biomechanics.js", "storage.js"]) vm.runInContext(fs.readFileSync(__dirname + "/" + f, "utf8"), context);
const E = context.BikeFitEngine, D = context.BikeFitData, P = E.pose;
let count = 0; const ok = (fn, label) => { fn(); count++; if (process.env.VERBOSE) console.log("✓", label); };

/* ---- Motore statico (test originali) ---- */
const rider = { id: "r1", height: 178, inseam: 830, feet: { right: { length: 270, mtp1: 195, mtp5: 190, width: 102 }, left: { length: 268, mtp1: 194, mtp5: 189, width: 101 } } };
const bike = { id: "b1", stack: 560, reach: 390, crankLength: 172.5, stem: 100, stemAngle: -6, seatAngle: 73, headAngle: 72 };
const result = E.compute(rider, bike, { saddle: 730, setback: 55, drop: 70, reach: 510 });
ok(() => assert.strictEqual(result.saddleHeight.value, 733), "baseline sella");
ok(() => assert.strictEqual(result.crank.length, 172.5), "pedivella");
ok(() => assert.strictEqual(result.crank.deltaVsReference, 2.5), "delta 170");
ok(() => assert.strictEqual(result.crank.pedalPath.diameter, 345), "diametro");
ok(() => assert.strictEqual(result.crank.pedalPath.radius, 172.5), "raggio");
ok(() => assert.strictEqual(result.crank.pedalPath.verticalStroke, 345), "corsa");
ok(() => assert.strictEqual(result.crank.pedalPath.topDeadCenterOffset, 172.5), "PMS");
ok(() => assert.strictEqual(result.crank.pedalPath.bottomDeadCenterOffset, -172.5), "PMI");
ok(() => assert.strictEqual(result.completeness, 100), "completezza");
ok(() => assert.strictEqual(result.saddleHeight.deltaFromCurrent, 3), "delta attuale");
ok(() => assert.strictEqual(E.cleatReference(rider.feet.right).firstMTPFromToe, 75), "MTP");
ok(() => assert.strictEqual(E.angle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }), 90), "angolo");
ok(() => assert.strictEqual(E.compute({ inseam: 0 }, {}, {}).saddleHeight.value, null), "input nullo");
ok(() => assert.strictEqual(E.compute(rider, { ...bike, crankLength: null }, {}).saddleHeight.value, null), "pedivella mancante");
ok(() => assert.ok(E.compute(rider, { ...bike, crankLength: null }, {}).issues.some(x => x.includes("pedivella"))), "issue pedivella");
ok(() => assert.strictEqual(E.videoQuality({ fps: 60, sideView: true, fullBody: true, cameraStable: true, scaleVisible: true }).ready, true), "qualità video");

/* ---- Inclinazione busto e soglie ginocchio ---- */
ok(() => assert.strictEqual(E.inclination({ x: 0, y: 100 }, { x: 100, y: 0 }), 45), "busto 45°");
ok(() => assert.strictEqual(E.inclination({ x: 0, y: 100 }, { x: -100, y: 100 }), 0), "busto orizzontale");
ok(() => assert.strictEqual(E.kneeStatus(35).status, "in range"), "ginocchio in range");
ok(() => assert.strictEqual(E.kneeStatus(25).status, "sotto"), "ginocchio sotto");
ok(() => assert.strictEqual(E.kneeStatus(45).status, "sopra"), "ginocchio sopra");

/* ---- Riconversione in pixel: un ginocchio di 145° in un video 16:9 ---- */
{
  const W = 1920, H = 1080, k = { x: 900, y: 600 }, a0 = 0.6;
  const hip = { x: k.x - 300 * Math.cos(a0), y: k.y - 300 * Math.sin(a0) };
  const t = a0 + Math.PI - 145 * Math.PI / 180, ank = { x: k.x + 300 * Math.cos(t), y: k.y + 300 * Math.sin(t) };
  const norm = p => ({ x: p.x / W, y: p.y / H, z: 0, visibility: 0.99 });
  const distorted = E.angle(norm(hip), norm(k), norm(ank));
  const px = P.toPixels([norm(hip), norm(k), norm(ank)], W, H);
  ok(() => assert.ok(Math.abs(distorted - 145) > 5), "coordinate normalizzate deformano l'angolo");
  ok(() => assert.strictEqual(E.angle(px[0], px[1], px[2]), 145), "coordinate in pixel corrette");
}

/* ---- Pedalata sintetica: cinematica nota, 90 rpm, 15 fps, 16 s ---- */
function synthetic({ rpm = 90, fps = 15, seconds = 16, W = 1920, H = 1080, noise = 0 } = {}) {
  const crank = 172.5, thigh = 430, shank = 425, hip = { x: -180, y: 720 }; // mm, origine movimento centrale, y verso l'alto
  const toPx = p => ({ x: 900 + p.x, y: 760 - p.y });
  let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noise;
  const frameAt = time => {
    const th = 2 * Math.PI * rpm / 60 * time;
    const pedal = { x: crank * Math.sin(th), y: crank * Math.cos(th) }; // th=0 → PMS
    const ankle = { x: pedal.x - 20, y: pedal.y + 95 }, toe = { x: ankle.x + 150, y: ankle.y - 70 };
    const dx = ankle.x - hip.x, dy = ankle.y - hip.y, d = Math.hypot(dx, dy);
    const aa = (thigh * thigh - shank * shank + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, thigh * thigh - aa * aa));
    const mx = hip.x + aa * dx / d, my = hip.y + aa * dy / d;
    const knee = { x: mx - hh * dy / d, y: my + hh * dx / d }; // ginocchio in avanti
    const kneeAlt = { x: mx + hh * dy / d, y: my - hh * dx / d };
    const kn = knee.x > kneeAlt.x ? knee : kneeAlt;
    const sh = { x: 260, y: 1250 }, el = { x: 420, y: 1060 }, wr = { x: 560, y: 1010 };
    return { hip, knee: kn, ankle, toe, sh, el, wr };
  };
  const trueInterior = f => E.angle(f.hip, f.knee, f.ankle);
  // verità: estrema estensione/flessione su campionamento fine
  const fine = []; for (let t = 0; t < 60 / rpm; t += 0.0005) fine.push(trueInterior(frameAt(t)));
  const truth = { ext: Math.max(...fine), flex: Math.min(...fine) };
  const lmFrames = [];
  for (let i = 0; i < seconds * fps; i++) {
    const t = i / fps, f = frameAt(t), lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0.2, visibility: 0.9 }));
    const put = (idx, p, z) => { const q = toPx(p); lm[idx] = { x: (q.x + rand()) / W, y: (q.y + rand()) / H, z, visibility: 0.95 }; };
    // lato destro vicino alla camera (z negativa), sinistro lontano
    put(24, f.hip, -0.1); put(26, f.knee, -0.1); put(28, f.ankle, -0.1); put(32, f.toe, -0.1); put(30, f.ankle, -0.1);
    put(12, f.sh, -0.1); put(14, f.el, -0.1); put(16, f.wr, -0.1);
    for (const [r, l] of [[24, 23], [26, 25], [28, 27], [32, 31], [12, 11], [14, 13], [16, 15], [30, 29]]) lm[l] = { ...lm[r], x: lm[r].x + 0.01, z: 0.1, visibility: 0.9 };
    lmFrames.push({ t, px: P.toPixels(lm, W, H) });
  }
  return { truth, lmFrames, fps };
}
{
  const { truth, lmFrames, fps } = synthetic();
  const side = P.chooseSide(lmFrames.map(f => f.px));
  ok(() => assert.strictEqual(side, "destra"), "lato verso la camera");
  const samples = lmFrames.map(f => ({ t: f.t, ...P.frameMeasures(f.px, side) }));
  const s = P.summarize(samples, { fps });
  if (process.env.VERBOSE) console.log("verità", truth, "stima", s.kneeExtension, s.kneeAtTop, "cadenza", s.cadence, "cicli", s.cycles);
  ok(() => assert.ok(s.cycles >= 20, "cicli " + s.cycles), "cicli rilevati");
  ok(() => assert.ok(Math.abs(s.cadence - 90) <= 2, "cadenza " + s.cadence), "cadenza stimata");
  ok(() => assert.ok(Math.abs(s.kneeExtension - truth.ext) <= 1, `estensione ${s.kneeExtension} vs ${truth.ext}`), "estensione al PMI");
  ok(() => assert.ok(Math.abs(s.kneeAtTop - truth.flex) <= 1, `flessione ${s.kneeAtTop} vs ${truth.flex}`), "flessione al PMS");
  ok(() => assert.ok(s.method.startsWith("mediana")), "metodo per ciclo");
  const mean = samples.reduce((a, b) => a + b.knee, 0) / samples.length;
  ok(() => assert.ok(truth.ext - mean > 15), "la media non rappresenta il PMI");
}
{
  const { truth, lmFrames, fps } = synthetic({ noise: 4, rpm: 75 });
  const samples = lmFrames.map(f => ({ t: f.t, ...P.frameMeasures(f.px, P.chooseSide(lmFrames.map(x => x.px))) }));
  const s = P.summarize(samples, { fps });
  ok(() => assert.ok(Math.abs(s.cadence - 75) <= 2), "cadenza con rumore");
  ok(() => assert.ok(Math.abs(s.kneeExtension - truth.ext) <= 3, `rumore: ${s.kneeExtension} vs ${truth.ext}`), "estensione con rumore ±4 px");
}
{
  const s = P.summarize([{ t: 0, knee: 150 }, { t: 0.1, knee: 120 }], { fps: 10 });
  ok(() => assert.ok(s.warnings.length > 0 && s.method.includes("percentili")), "dati insufficienti segnalati");
}

/* ---- Validazione backup ---- */
{
  const evil = { riders: [{ id: "x');alert(1)//", name: "<img src=x onerror=alert(1)>", height: "999", inseam: 830, extra: "drop", feet: { right: { length: 270 } } }],
    bikes: [{ id: "b1", name: "Bici", crankLength: 172.5, type: "<script>" }], fits: [{ id: "f1", riderId: "bad id!", date: "not a date", saddleBaseline: 733 }], videoNotes: [{ knee: 500, source: "hack" }] };
  const d = D.sanitizeDb(evil);
  ok(() => assert.ok(/^[A-Za-z0-9_-]+$/.test(d.riders[0].id) && d.riders[0].id !== evil.riders[0].id), "id non sicuro sostituito");
  ok(() => assert.strictEqual(d.riders[0].height, null), "valore fuori range scartato");
  ok(() => assert.strictEqual(d.riders[0].inseam, 830), "valore valido mantenuto");
  ok(() => assert.strictEqual(d.riders[0].extra, undefined), "chiavi sconosciute rimosse");
  ok(() => assert.strictEqual(d.bikes[0].type, "Strada"), "enum non valido normalizzato");
  ok(() => assert.strictEqual(d.fits[0].riderId, null), "riferimento non valido rimosso");
  ok(() => assert.strictEqual(d.videoNotes[0].knee, null), "angolo impossibile scartato");
  ok(() => assert.strictEqual(d.videoNotes[0].source, "manuale"), "fonte normalizzata");
  ok(() => assert.throws(() => D.sanitizeDb({ riders: "x" })), "struttura errata rifiutata");
  ok(() => assert.strictEqual(D.sanitizeDb({ riders: [{ id: "a" }, { id: "a" }], bikes: [], fits: [] }).riders.length, 1), "duplicati rimossi");
}

console.log(`BikeFit AI engine tests: PASS (${count} assertions)`);
