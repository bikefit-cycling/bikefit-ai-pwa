/* BikeFit AI — motore biomeccanico trasparente.
   Funzioni pure (nessun accesso al DOM): testabili con `node tests-engine.js`.
   Non sostituisce una valutazione dinamica eseguita da un bike fitter qualificato. */
(function (global) {
  "use strict";

  const ENGINE_VERSION = "7.0.0";

  /* Riferimento di letteratura per la flessione del ginocchio alla massima estensione
     misurata in dinamica (Ferrer-Roca et al., J Sports Sci Med 2012: 30–40°).
     È un intervallo indicativo, non una prescrizione. */
  const REFERENCES = {
    kneeFlexionAtExtension: { min: 30, max: 40, source: "Ferrer-Roca et al., 2012 (misura dinamica)" }
  };

  const num = v => v !== "" && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null;
  const rnd = (v, d = 1) => v == null || !Number.isFinite(v) ? null : Number(v.toFixed(d));

  function angle(a, b, c) {
    if (!a || !b || !c || ![a.x, a.y, b.x, b.y, c.x, c.y].every(v => num(v) !== null)) return null;
    const ux = +a.x - +b.x, uy = +a.y - +b.y, vx = +c.x - +b.x, vy = +c.y - +b.y;
    const den = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    if (!den) return null;
    return rnd(Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / den))) * 180 / Math.PI, 1);
  }

  /* Inclinazione del segmento anca→spalla rispetto all'orizzontale (0° = busto orizzontale,
     90° = verticale). Coordinate in pixel con asse y verso il basso. */
  function inclination(lower, upper) {
    if (!lower || !upper) return null;
    const dx = Math.abs(upper.x - lower.x), dy = lower.y - upper.y;
    if (!dx && !dy) return null;
    return rnd(Math.atan2(dy, dx) * 180 / Math.PI, 1);
  }

  function percentile(arr, p) {
    const a = arr.filter(Number.isFinite).sort((x, y) => x - y);
    if (!a.length) return null;
    const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return a[lo] + (a[hi] - a[lo]) * (i - lo);
  }
  const median = arr => percentile(arr, 0.5);

  function compute(r, b, current = {}) {
    r = r || {}; b = b || {};
    const inseam = num(r.inseam), height = num(r.height), stack = num(b.stack), frameReach = num(b.reach), stem = num(b.stem), crankLength = num(b.crankLength);
    const issues = [];
    if (inseam === null || inseam <= 0) issues.push("Inserire il cavallo in millimetri per calcolare il riferimento iniziale dell'altezza sella.");
    if (height === null || height <= 0) issues.push("Altezza ciclista assente o non valida.");
    if (stack === null || stack <= 0 || frameReach === null || frameReach <= 0) issues.push("Inserire stack e reach ufficiali del telaio in millimetri.");
    if (stem === null || stem <= 0) issues.push("Lunghezza attacco mancante o non valida.");
    if (crankLength === null || crankLength < 100 || crankLength > 220) issues.push("Inserire una lunghezza pedivella valida (100–220 mm) nella scheda della bicicletta.");
    const rawSaddle = inseam !== null && inseam > 0 ? inseam * 0.883 : null;
    const crankValid = crankLength !== null && crankLength >= 100 && crankLength <= 220;
    // Nessuna correzione automatica per la pedivella: la quota va verificata dinamicamente.
    const saddle = rawSaddle !== null && crankValid ? rnd(rawSaddle, 0) : null;
    const pedalPath = crankValid ? {
      length: crankLength, radius: crankLength, diameter: rnd(crankLength * 2, 1), circumference: rnd(2 * Math.PI * crankLength, 1),
      deltaVs170: rnd(crankLength - 170, 1), verticalStroke: rnd(crankLength * 2, 1), topDeadCenterOffset: rnd(crankLength, 1), bottomDeadCenterOffset: rnd(-crankLength, 1),
      status: "Geometria ideale: raggio = lunghezza pedivella; diametro ed escursione verticale = 2 × lunghezza; circonferenza = 2π × lunghezza. Non include pedale, scarpa o movimento del piede."
    } : null;
    const feet = ["right", "left"].map(side => {
      const f = r.feet?.[side] || {}, L = num(f.length), m1 = num(f.mtp1), m5 = num(f.mtp5);
      const valid = L !== null && L > 0;
      return {
        side, length: L, mtp1FromHeel: m1, mtp5FromHeel: m5,
        firstMTPFromToe: valid && m1 !== null ? rnd(L - m1) : null,
        fifthMTPFromToe: valid && m5 !== null ? rnd(L - m5) : null, width: num(f.width),
        validation: (!valid ? "Lunghezza piede non inserita" : (m1 !== null && (m1 < 0 || m1 > L) ? "Controllare la misura della 1ª MTP" : "ok"))
      };
    });
    const inputs = [inseam, height, stack, frameReach, stem, crankLength];
    const completeness = Math.round(inputs.filter(v => v !== null && v > 0).length / 6 * 100);
    const curSaddle = num(current.saddle);
    return {
      engineVersion: ENGINE_VERSION,
      createdAt: new Date().toISOString(), riderId: r.id || null, bikeId: b.id || null, completeness, issues,
      saddleHeight: { value: saddle, rawValue: rawSaddle !== null ? rnd(rawSaddle, 0) : null, unit: "mm", method: "cavallo × 0,883; baseline preliminare, senza correzione automatica per pedivella", status: "riferimento iniziale da verificare dinamicamente", deltaFromCurrent: saddle !== null && curSaddle !== null ? rnd(saddle - curSaddle, 0) : null },
      crank: { length: crankValid ? crankLength : null, referenceLength: 170, deltaVsReference: pedalPath?.deltaVs170 ?? null, pedalPath },
      current: { saddle: curSaddle, setback: num(current.setback), drop: num(current.drop), reach: num(current.reach) },
      setback: { value: num(current.setback), unit: "mm", status: "misura attuale, non ottimizzata" },
      drop: { value: num(current.drop), unit: "mm", status: "misura attuale, non ottimizzata" },
      reach: { value: num(current.reach), unit: "mm", status: "misura attuale, non ottimizzata" },
      frame: { stack, reach: frameReach, stemLength: stem, stemAngle: num(b.stemAngle), seatAngle: num(b.seatAngle), headAngle: num(b.headAngle), type: b.type || null },
      feet,
      disclaimer: "La formula cavallo × 0,883 è soltanto una baseline storica e non viene corretta automaticamente in base alla pedivella: una pedivella più lunga aumenta il raggio e modifica sia l’estensione al PMI sia la flessione al PMS. La quota effettiva va verificata dinamicamente con video e valutazione del ciclista. Gli angoli articolari non sono dedotti dalla sola lunghezza pedivella."
    };
  }

  function cleatReference(f) {
    const L = num(f?.length), m1 = num(f?.mtp1), m5 = num(f?.mtp5);
    if (L === null || L <= 0 || m1 === null || m1 < 0 || m1 > L) return { available: false, reason: "Inserire lunghezza piede valida e distanza tallone–1ª MTP." };
    return {
      available: true, heelToFirstMTP: m1, firstMTPFromToe: rnd(L - m1), fifthMTPFromToe: m5 !== null ? rnd(L - m5) : null,
      note: "Riferimenti anatomici da trasferire sulla scarpa indossata e verificare palpando le teste metatarsali. Non sono una prescrizione automatica della posizione tacchetta."
    };
  }

  function videoAngles(p) {
    return {
      knee: angle(p.hip, p.knee, p.ankle), ankle: angle(p.knee, p.ankle, p.foot), hip: angle(p.shoulder, p.hip, p.knee),
      torso: inclination(p.hip, p.shoulder), elbow: angle(p.shoulder, p.elbow, p.wrist), shoulder: angle(p.hip, p.shoulder, p.elbow)
    };
  }

  function videoQuality(m = {}) {
    const notes = [];
    if (!(Number(m.fps) >= 30)) notes.push("Preferire almeno 30 fps, idealmente 60.");
    if (!m.sideView) notes.push("Ripresa laterale perpendicolare alla bici.");
    if (!m.fullBody) notes.push("Inquadrare ciclista e punti di contatto.");
    if (!m.cameraStable) notes.push("Fotocamera fissa, senza zoom digitale.");
    if (!m.scaleVisible) notes.push("Inserire un riferimento metrico sul piano della bici.");
    return { ready: notes.length === 0, notes };
  }

  function kneeStatus(flexion) {
    const f = num(flexion), ref = REFERENCES.kneeFlexionAtExtension;
    if (f === null) return { status: "n.d.", text: "Dato non disponibile." };
    if (f < ref.min) return { status: "sotto", text: `Flessione ${f}° inferiore al riferimento ${ref.min}–${ref.max}°: estensione elevata, da verificare (possibile sella alta o compensi della caviglia).` };
    if (f > ref.max) return { status: "sopra", text: `Flessione ${f}° superiore al riferimento ${ref.min}–${ref.max}°: ginocchio molto flesso, da verificare (possibile sella bassa o arretrata).` };
    return { status: "in range", text: `Flessione ${f}° entro il riferimento ${ref.min}–${ref.max}°.` };
  }

  /* ---------- Analisi pose (MediaPipe) — funzioni pure ---------- */
  const SIDES = {
    destra: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, foot: 32 },
    sinistra: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, foot: 31 }
  };
  const MIN_VIS = 0.5;

  /* MediaPipe normalizza x sulla larghezza e y sull'altezza: senza riconversione
     in pixel gli angoli risultano deformati in ogni video non quadrato. */
  function toPixels(lm, width, height) {
    if (!Array.isArray(lm) || !(width > 0) || !(height > 0)) return [];
    return lm.map(p => p ? { x: p.x * width, y: p.y * height, z: (p.z ?? 0) * width, v: p.visibility ?? 1 } : null);
  }

  /* Sceglie una sola volta il lato rivolto alla camera: z minore = più vicino.
     Se la profondità non è informativa usa la visibilità media. */
  function chooseSide(frames) {
    const score = { destra: { z: [], v: [] }, sinistra: { z: [], v: [] } };
    for (const lm of frames) for (const [name, s] of Object.entries(SIDES)) for (const k of ["hip", "knee", "ankle", "shoulder"]) {
      const p = lm?.[s[k]]; if (!p) continue; score[name].z.push(p.z); score[name].v.push(p.v);
    }
    const zd = median(score.destra.z), zs = median(score.sinistra.z);
    const vd = median(score.destra.v) ?? 0, vs = median(score.sinistra.v) ?? 0;
    if (zd !== null && zs !== null && Math.abs(zd - zs) > 1e-6) return zd < zs ? "destra" : "sinistra";
    return vd >= vs ? "destra" : "sinistra";
  }

  function frameMeasures(lmPx, sideName) {
    const s = SIDES[sideName], pt = k => { const p = lmPx?.[s[k]]; return p && p.v >= MIN_VIS ? p : null; };
    const p = {}; for (const k of Object.keys(s)) p[k] = pt(k);
    return { ...videoAngles(p), ankleY: p.ankle ? p.ankle.y : null };
  }

  /* Divide il segnale verticale della caviglia in cicli di pedalata (isteresi),
     poi per ogni ciclo prende massima estensione e massima flessione del ginocchio. */
  function detectCycles(samples) {
    const ys = samples.map(s => s.ankleY);
    const lo = percentile(ys, 0.05), hi = percentile(ys, 0.95);
    if (lo === null || hi === null || hi - lo < 1) return { bdc: [], tdc: [], amplitude: 0 };
    const mid = (lo + hi) / 2, band = (hi - lo) * 0.15;
    const bdc = [], tdc = []; let state = null, seg = [];
    const close = () => {
      if (!seg.length || !state) return;
      const pick = state === "low" ? seg.reduce((a, b) => (b.ankleY > a.ankleY ? b : a)) : seg.reduce((a, b) => (b.ankleY < a.ankleY ? b : a));
      (state === "low" ? bdc : tdc).push(pick);
    };
    for (const s of samples) {
      if (!Number.isFinite(s.ankleY)) continue;
      const next = s.ankleY > mid + band ? "low" : s.ankleY < mid - band ? "high" : state; // y verso il basso: "low" = piede in basso
      if (next !== state) { close(); seg = []; state = next; }
      if (state) seg.push(s);
    }
    close();
    // Il primo e l'ultimo segmento possono essere incompleti: li scartiamo se ci sono abbastanza cicli.
    const trim = a => (a.length > 3 ? a.slice(1, -1) : a);
    return { bdc: trim(bdc), tdc: trim(tdc), amplitude: hi - lo };
  }

  function summarizePose(samples, opts = {}) {
    const fps = num(opts.fps) || null;
    const valid = (samples || []).filter(s => s && Number.isFinite(s.t));
    const keys = ["knee", "ankle", "hip", "torso", "shoulder", "elbow"];
    const stats = {};
    for (const k of keys) {
      const a = valid.map(s => s[k]).filter(Number.isFinite);
      stats[k] = a.length ? { min: rnd(Math.min(...a)), max: rnd(Math.max(...a)), median: rnd(median(a)), p5: rnd(percentile(a, 0.05)), p95: rnd(percentile(a, 0.95)), n: a.length } : null;
    }
    const { bdc, tdc } = detectCycles(valid);
    const warnings = [];
    let cadence = null;
    if (bdc.length >= 2) {
      const span = bdc[bdc.length - 1].t - bdc[0].t;
      if (span > 0) cadence = rnd((bdc.length - 1) / span * 60, 0);
    }
    // Massima estensione e massima flessione per ciclo: finestra tra due PMS consecutivi.
    // Il picco campionato sottostima l'estremo reale: interpolazione parabolica sui due vicini.
    const series = valid.filter(s => Number.isFinite(s.knee));
    const extreme = (inWindow, dir) => {
      let best = -1;
      series.forEach((s, i) => { if (inWindow(s) && (best < 0 || dir * (s.knee - series[best].knee) > 0)) best = i; });
      if (best < 0) return null;
      const y0 = series[best].knee, a = series[best - 1], c = series[best + 1];
      if (!a || !c) return y0;
      const den = a.knee - 2 * y0 + c.knee;
      if (!den || dir * den > 0) return y0;
      const corr = -((a.knee - c.knee) ** 2) / (8 * den);
      return Math.abs(corr) <= 5 ? y0 + corr : y0;
    };
    const perCycleMax = [], perCycleMin = [];
    const tdcTimes = tdc.map(s => s.t);
    for (const b of bdc) {
      const prev = Math.max(-Infinity, ...tdcTimes.filter(t => t < b.t)), next = Math.min(Infinity, ...tdcTimes.filter(t => t > b.t));
      const v = extreme(s => s.t > prev && s.t < next, 1); if (v !== null) perCycleMax.push(v);
    }
    for (const t of tdc) {
      const half = cadence ? 15 / cadence : 0.2;
      const v = extreme(s => Math.abs(s.t - t.t) <= half, -1); if (v !== null) perCycleMin.push(v);
    }
    const cyclesOk = perCycleMax.length >= 3;
    let kneeExt, kneeFlex, method;
    if (cyclesOk) {
      kneeExt = rnd(median(perCycleMax)); kneeFlex = perCycleMin.length ? rnd(median(perCycleMin)) : stats.knee?.p5 ?? null; method = "mediana per ciclo di pedalata";
    } else {
      kneeExt = stats.knee?.p95 ?? null; kneeFlex = stats.knee?.p5 ?? null; method = "percentili 95°/5° (cicli non rilevati)";
      warnings.push("Cicli di pedalata non rilevati in modo affidabile: valori stimati con i percentili. Riprendi almeno 10 s a cadenza costante.");
    }
    const ankleAtBdc = rnd(median(bdc.map(s => s.ankle).filter(Number.isFinite)));
    if (cadence && fps) {
      const spc = fps * 60 / cadence;
      if (spc < 8) warnings.push(`Solo ${spc.toFixed(1)} campioni per pedalata: aumenta la frequenza di analisi per cogliere meglio PMI e PMS.`);
    }
    if (valid.length < 30) warnings.push("Pochi fotogrammi validi: risultato poco affidabile.");
    const kneeFlexionAtExt = kneeExt !== null ? rnd(180 - kneeExt) : null;
    return {
      engineVersion: ENGINE_VERSION, frames: valid.length, cycles: bdc.length, cadence, method,
      kneeExtension: kneeExt, kneeFlexionAtExtension: kneeFlexionAtExt, kneeAtTop: kneeFlex, kneeFlexionAtTop: kneeFlex !== null ? rnd(180 - kneeFlex) : null,
      ankleAtBottom: ankleAtBdc, hip: stats.hip, torso: stats.torso?.median ?? null, shoulder: stats.shoulder?.median ?? null, elbow: stats.elbow?.median ?? null,
      kneeAssessment: kneeStatus(kneeFlexionAtExt), stats, warnings,
      bdcTimes: bdc.map(s => s.t), tdcTimes
    };
  }

  global.BikeFitEngine = {
    ENGINE_VERSION, REFERENCES, compute, cleatReference, videoAngles, videoQuality, angle, inclination, kneeStatus,
    pose: { SIDES, MIN_VIS, toPixels, chooseSide, frameMeasures, detectCycles, summarize: summarizePose, percentile, median }
  };
})(typeof window !== "undefined" ? window : globalThis);
