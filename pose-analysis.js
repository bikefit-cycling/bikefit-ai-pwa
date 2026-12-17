/* BikeFit AI — pose estimation nel browser con MediaPipe Pose Landmarker.
   Il video resta sul dispositivo; al primo uso servono Internet per runtime e modello.
   Calcoli e statistiche sono in biomechanics.js (BikeFitEngine.pose). */
(() => {
  "use strict";
  const MP_VERSION = "0.10.14";
  const BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
  const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
  const MODELS = {
    lite: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
    full: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task"
  };
  const MAX_WINDOW_S = 30;
  const E = window.BikeFitEngine, P = E.pose;
  const $ = id => document.getElementById(id);
  const landmarkers = {};
  let analyzing = false, previewBusy = false, previewModel = null, lastTs = 0, lastRun = null;
  const nextTs = () => (lastTs = Math.max(lastTs + 1, Math.round(performance.now())));
  const fmt = v => (v == null ? "—" : `${Number(v).toFixed(1)}°`);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function getLandmarker(kind, status) {
    if (!landmarkers[kind]) landmarkers[kind] = (async () => {
      status("Caricamento del modello AI (al primo utilizzo serve Internet)…");
      const vision = await import(BUNDLE);
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM);
      const options = { baseOptions: { modelAssetPath: MODELS[kind], delegate: "GPU" }, runningMode: "VIDEO", numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 };
      try { return await vision.PoseLandmarker.createFromOptions(fileset, options); }
      catch (gpuError) { options.baseOptions.delegate = "CPU"; return vision.PoseLandmarker.createFromOptions(fileset, options); }
    })().catch(err => { delete landmarkers[kind]; throw err; });
    return landmarkers[kind];
  }

  const LINKS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 29], [29, 31], [24, 26], [26, 28], [28, 30], [30, 32]];
  function draw(canvas, video, lm, side) {
    const w = video.videoWidth, h = video.videoHeight; if (!w || !h) return;
    if (canvas.width !== w) canvas.width = w; if (canvas.height !== h) canvas.height = h;
    const c = canvas.getContext("2d"); c.clearRect(0, 0, w, h);
    const hi = side ? new Set(Object.values(P.SIDES[side])) : new Set();
    c.lineWidth = Math.max(3, w / 240);
    for (const [a, b] of LINKS) {
      const p = lm[a], q = lm[b]; if (!p || !q || (p.visibility ?? 0) < P.MIN_VIS || (q.visibility ?? 0) < P.MIN_VIS) continue;
      c.strokeStyle = hi.has(a) && hi.has(b) ? "#20d68b" : "rgba(255,255,255,.35)";
      c.beginPath(); c.moveTo(p.x * w, p.y * h); c.lineTo(q.x * w, q.y * h); c.stroke();
    }
    c.fillStyle = "#ffcc45";
    for (const p of lm) { if ((p.visibility ?? 0) < P.MIN_VIS) continue; c.beginPath(); c.arc(p.x * w, p.y * h, Math.max(3, w / 180), 0, Math.PI * 2); c.fill(); }
  }
  function clearCanvas() { const c = $("poseCanvas"); c.getContext("2d").clearRect(0, 0, c.width, c.height); }

  async function drawPreviewPose() {
    const video = $("videoPreview"), canvas = $("poseCanvas");
    if (analyzing || previewBusy || !previewModel || !video || video.readyState < 2 || !video.videoWidth) return;
    previewBusy = true;
    try { const r = previewModel.detectForVideo(video, nextTs()); if (r.landmarks?.[0]) draw(canvas, video, r.landmarks[0], lastRun?.side); else clearCanvas(); }
    catch (e) { /* fotogramma non disponibile durante il seek */ }
    finally { previewBusy = false; }
  }

  function seekTo(video, time) {
    const target = Math.max(0, Math.min(time, Math.max(0, video.duration - 0.04)));
    if (Math.abs(video.currentTime - target) < 0.005 && video.readyState >= 2) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => { clearTimeout(timer); video.removeEventListener("seeked", done); video.removeEventListener("error", failed); };
      const finish = (fn, v) => { if (settled) return; settled = true; cleanup(); fn(v); };
      const done = () => finish(resolve);
      const failed = () => finish(reject, new Error("Errore durante il posizionamento del fotogramma."));
      const timer = setTimeout(() => finish(reject, new Error("Timeout durante la lettura del fotogramma video.")), 5000);
      video.addEventListener("seeked", done, { once: true }); video.addEventListener("error", failed, { once: true });
      video.currentTime = target;
    });
  }

  function renderChart(samples, summary) {
    const cv = $("poseChart"); if (!cv) return;
    const pts = samples.filter(s => Number.isFinite(s.knee));
    cv.classList.toggle("hidden", pts.length < 2); if (pts.length < 2) return;
    const W = cv.width = Math.max(320, cv.clientWidth * (window.devicePixelRatio || 1)), H = cv.height = Math.round(W * 0.32);
    const c = cv.getContext("2d"), pad = 34 * (W / 600);
    const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
    const vals = pts.map(s => s.knee), lo = Math.floor(Math.min(...vals) / 10) * 10, hiV = Math.ceil(Math.max(...vals) / 10) * 10 || lo + 10;
    const X = t => pad + (t - t0) / (t1 - t0 || 1) * (W - pad * 1.4), Y = v => H - pad - (v - lo) / (hiV - lo || 1) * (H - pad * 1.6);
    c.clearRect(0, 0, W, H); c.font = `${Math.round(11 * W / 600)}px system-ui`; c.fillStyle = "#69766f"; c.strokeStyle = "#dce4de"; c.lineWidth = 1;
    for (let v = lo; v <= hiV; v += 10) { c.beginPath(); c.moveTo(pad, Y(v)); c.lineTo(W - pad * 0.4, Y(v)); c.stroke(); c.fillText(`${v}°`, 2, Y(v) + 4); }
    c.strokeStyle = "#087653"; c.lineWidth = 2 * W / 600; c.beginPath(); pts.forEach((s, i) => (i ? c.lineTo(X(s.t), Y(s.knee)) : c.moveTo(X(s.t), Y(s.knee)))); c.stroke();
    const mark = (times, color) => { c.fillStyle = color; for (const t of times) { const s = pts.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)); c.beginPath(); c.arc(X(s.t), Y(s.knee), 4 * W / 600, 0, Math.PI * 2); c.fill(); } };
    mark(summary.bdcTimes, "#9a6512"); mark(summary.tdcTimes, "#10251f");
    c.fillStyle = "#69766f"; c.fillText("Angolo interno ginocchio nel tempo · ● PMI (marrone) · ● PMS (scuro)", pad, 14 * W / 600);
  }

  function renderSummary(sm, side, fps, win) {
    const row = (label, value, note = "") => `<div class="personrow"><span>${label}${note ? `<div class="tiny">${note}</div>` : ""}</span><b>${value}</b></div>`;
    const ka = sm.kneeAssessment, cls = ka.status === "in range" ? "success" : "";
    const warn = sm.warnings.length ? `<div class="notice">${sm.warnings.map(esc).join("<br>")}</div>` : "";
    $("poseResults").innerHTML =
      `<div class="success notice">Analisi completata · ${sm.frames} fotogrammi validi · ${win} · ${fps} fps di analisi · lato ${esc(side)} · ${sm.cycles} cicli · metodo: ${esc(sm.method)}</div>${warn}` +
      row("Ginocchio — massima estensione (≈ PMI)", `${fmt(sm.kneeExtension)} <small class="muted">flessione ${fmt(sm.kneeFlexionAtExtension)}</small>`, "Angolo interno: 180° = gamba tesa") +
      row("Ginocchio — massima flessione (≈ PMS)", `${fmt(sm.kneeAtTop)} <small class="muted">flessione ${fmt(sm.kneeFlexionAtTop)}</small>`) +
      row("Caviglia al PMI", fmt(sm.ankleAtBottom), "Angolo ginocchio–caviglia–punta del piede") +
      row("Anca (spalla–anca–ginocchio)", sm.hip ? `${fmt(sm.hip.p5)} – ${fmt(sm.hip.p95)}` : "—", "Intervallo 5°–95° percentile; il minimo è la chiusura al PMS") +
      row("Inclinazione busto", fmt(sm.torso), "Linea anca–spalla rispetto all’orizzontale (mediana)") +
      row("Spalla (anca–spalla–gomito)", fmt(sm.shoulder)) + row("Gomito", fmt(sm.elbow)) +
      row("Cadenza stimata", sm.cadence ? `${sm.cadence} rpm` : "—") +
      `<div class="notice ${cls}" style="margin-top:10px"><b>Confronto con il riferimento:</b> ${esc(ka.text)}<br><span class="tiny">${esc(E.REFERENCES.kneeFlexionAtExtension.source)}. Angoli 2D indicativi: verifica sempre i punti sul video; non sono diagnosi né prescrizioni.</span></div>`;
  }

  async function runAnalysis() {
    const video = $("videoPreview"), canvas = $("poseCanvas"), status = t => { $("poseStatus").textContent = t; };
    if (!video.src || !Number.isFinite(video.duration) || !video.videoWidth) { status("Carica prima un video valido."); return; }
    if (analyzing) return;
    const fps = Math.min(60, Math.max(5, Number($("poseFps")?.value) || 15));
    const kind = $("poseModel")?.value === "full" ? "full" : "lite";
    const button = $("analyzePose"); button.disabled = true; $("poseResults").innerHTML = ""; $("poseChart")?.classList.add("hidden");
    const wasPaused = video.paused, oldTime = video.currentTime;
    analyzing = true;
    try {
      const pose = await getLandmarker(kind, status); previewModel = pose;
      video.pause();
      const start = video.currentTime < video.duration - 2 ? video.currentTime : 0;
      const end = Math.min(video.duration, start + MAX_WINDOW_S), step = 1 / fps, W = video.videoWidth, H = video.videoHeight;
      const raw = [];
      const total = Math.ceil((end - start) / step);
      for (let i = 0; i < total; i++) {
        const t = start + i * step;
        await seekTo(video, t);
        if (video.readyState < 2) continue;
        const r = pose.detectForVideo(video, nextTs());
        const lm = r.landmarks?.[0];
        if (lm) { raw.push({ t: +(t - start).toFixed(3), px: P.toPixels(lm, W, H) }); if (i % 3 === 0) draw(canvas, video, lm, null); }
        if (i % 15 === 0) status(`Analisi in corso… ${(t - start).toFixed(1)} / ${(end - start).toFixed(1)} s`);
      }
      if (raw.length < 5) { status("Nessun corpo rilevato in modo stabile. Riprendi lateralmente, con tutto il corpo visibile e buona illuminazione."); clearCanvas(); return; }
      const side = P.chooseSide(raw.map(f => f.px));
      const samples = raw.map(f => ({ t: f.t, ...P.frameMeasures(f.px, side) }));
      const summary = P.summarize(samples, { fps });
      const win = `${start.toFixed(1)}–${end.toFixed(1)} s`;
      lastRun = { side, samples, summary };
      renderSummary(summary, side, fps, win); renderChart(samples, summary);
      status(`Completato: ${raw.length} fotogrammi con corpo rilevato su ${total} analizzati (finestra ${win}${video.duration > end ? `, max ${MAX_WINDOW_S} s: sposta la testina per analizzare un altro tratto` : ""}).`);
      window.dispatchEvent(new CustomEvent("bikefit-pose-results", { detail: { summary, side } }));
    } catch (err) {
      console.error(err);
      const msg = String(err?.message || err).split(/[\n;]/)[0].slice(0, 160);
      status(`Analisi interrotta (${msg}). Verifica la connessione (al primo uso scarica libreria e modello) e la leggibilità del video, poi riprova.`);
    } finally {
      analyzing = false;
      try { await seekTo(video, oldTime); } catch (e) { /* ignora */ }
      if (!wasPaused) video.play().catch(() => {});
      button.disabled = false;
      drawPreviewPose();
    }
  }

  window.BikeFitPose = { reset() { lastRun = null; clearCanvas(); $("poseChart")?.classList.add("hidden"); } };
  $("analyzePose")?.addEventListener("click", runAnalysis);
  $("videoPreview")?.addEventListener("seeked", drawPreviewPose);
  $("videoPreview")?.addEventListener("loadeddata", drawPreviewPose);
})();
