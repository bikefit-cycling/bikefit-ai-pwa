/* BikeFit AI — logica dell'interfaccia. Nessun handler inline: compatibile con la CSP. */
(() => {
  "use strict";
  const KEY = "bikefit-ai-v1";
  const E = window.BikeFitEngine, D = window.BikeFitData;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const show = (v, unit = "") => (v === null || v === undefined || v === "" ? "—" : esc(v) + (unit ? " " + unit : ""));
  const val = x => { const e = $(x); return e ? e.value.trim() : ""; };
  const num = x => { const n = parseFloat(val(x).replace(",", ".")); return Number.isFinite(n) ? n : null; };
  const setv = (x, v) => { const e = $(x); if (e) e.value = v ?? ""; };
  const fmtDate = d => { const x = new Date(d); return isNaN(x) ? "—" : x.toLocaleDateString("it-IT"); };

  function load() {
    try { const raw = localStorage.getItem(KEY); return raw ? D.sanitizeDb(JSON.parse(raw)) : D.emptyDb(); }
    catch (e) { console.warn("Dati locali non leggibili, avvio vuoto", e); return D.emptyDb(); }
  }
  let db = load(), lastCalc = null, latestPose = null, currentVideoUrl = null, cameraStream = null, recorder = null, recordedChunks = [];
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { alert("Impossibile salvare: spazio di archiviazione del browser esaurito o non disponibile. Esporta un backup."); }
    renderAll();
  }
  const riderName = id => db.riders.find(r => r.id === id)?.name || "Profilo eliminato";
  const bikeName = id => db.bikes.find(b => b.id === id)?.name || "Bici eliminata";

  /* ---------- Navigazione ---------- */
  function showPage(p) {
    document.querySelectorAll(".page").forEach(x => x.classList.toggle("hidden", x.id !== p));
    document.querySelectorAll(".nav button").forEach(x => x.classList.toggle("active", x.dataset.page === p));
    if (p === "fit" || p === "video") fillSelectors();
    if (p === "report") renderHistory();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll(".nav button").forEach(b => b.addEventListener("click", () => showPage(b.dataset.page)));

  /* ---------- Validazione form ---------- */
  function validForm(form) {
    for (const el of form.querySelectorAll("input[type=number]")) {
      if (el.value.trim() === "") continue;
      const v = parseFloat(el.value.replace(",", "."));
      const min = el.min !== "" ? +el.min : -Infinity, max = el.max !== "" ? +el.max : Infinity;
      if (!Number.isFinite(v) || v < min || v > max) {
        el.focus(); alert(`Valore non valido per "${form.querySelector(`label[for="${el.id}"]`)?.textContent || el.id}": ammesso ${el.min}–${el.max}.`); return false;
      }
    }
    for (const el of form.querySelectorAll("[required]")) if (!el.value.trim()) { el.focus(); alert(`Campo obbligatorio: ${form.querySelector(`label[for="${el.id}"]`)?.textContent || el.id}`); return false; }
    return true;
  }

  /* ---------- Ciclisti ---------- */
  function resetRider() { $("riderForm").reset(); setv("riderId", ""); $("riderFormTitle").textContent = "Nuovo profilo"; }
  function newRider() { showPage("riders"); resetRider(); $("rName").focus(); }
  const riderMap = { rHeight: "height", rInseam: "inseam", rTorso: "torso", rArm: "arm", rFemur: "femur", rTibia: "tibia", rShoulders: "shoulders" };
  const footMap = { len: "length", mtp1: "mtp1", mtp5: "mtp5", width: "width" };
  $("riderForm").addEventListener("submit", e => {
    e.preventDefault(); if (!validForm(e.target)) return;
    const r = { id: val("riderId") || D.newId(), name: val("rName"), dob: val("rDob"), mobility: val("rMobility"), notes: val("rNotes"), feet: { right: {}, left: {} } };
    for (const [f, k] of Object.entries(riderMap)) r[k] = num(f);
    for (const [s, side] of [["R", "right"], ["L", "left"]]) for (const [f, k] of Object.entries(footMap)) r.feet[side][k] = num(`r${s}${f}`);
    const clean = D.rider(r), i = db.riders.findIndex(x => x.id === clean.id);
    if (i < 0) db.riders.push(clean); else db.riders[i] = clean;
    resetRider(); persist();
  });
  function editRider(id) {
    const r = db.riders.find(x => x.id === id); if (!r) return; showPage("riders");
    setv("riderId", r.id); setv("rName", r.name); setv("rDob", r.dob); setv("rMobility", r.mobility); setv("rNotes", r.notes);
    for (const [f, k] of Object.entries(riderMap)) setv(f, r[k]);
    for (const [s, side] of [["R", "right"], ["L", "left"]]) for (const [f, k] of Object.entries(footMap)) setv(`r${s}${f}`, r.feet?.[side]?.[k]);
    $("riderFormTitle").textContent = "Modifica profilo";
  }
  function deleteRider(id) { if (confirm("Eliminare questo profilo? Le sessioni collegate resteranno nello storico.")) { db.riders = db.riders.filter(x => x.id !== id); persist(); } }

  /* ---------- Biciclette ---------- */
  const bikeMap = { bName: "name", bType: "type", bBrand: "brand", bModel: "model", bYear: "year", bSize: "size", bStack: "stack", bReach: "reach", bSeatAngle: "seatAngle", bHeadAngle: "headAngle", bCrankLength: "crankLength", bStem: "stem", bStemAngle: "stemAngle", bBar: "bar", bPedals: "pedals", bShoes: "shoes", bShoeSize: "shoeSize", bStackPedal: "stackPedal", bCleat: "cleat", bNotes: "notes" };
  function resetBike() { $("bikeForm").reset(); setv("bikeId", ""); $("bikeFormTitle").textContent = "Nuova bicicletta"; }
  $("bikeForm").addEventListener("submit", e => {
    e.preventDefault(); if (!validForm(e.target)) return;
    const b = { id: val("bikeId") || D.newId() };
    for (const [f, k] of Object.entries(bikeMap)) b[k] = $(f).type === "number" ? num(f) : val(f);
    const clean = D.bike(b), i = db.bikes.findIndex(x => x.id === clean.id);
    if (i < 0) db.bikes.push(clean); else db.bikes[i] = clean;
    resetBike(); persist();
  });
  function editBike(id) {
    const b = db.bikes.find(x => x.id === id); if (!b) return; showPage("bikes");
    setv("bikeId", b.id); for (const [f, k] of Object.entries(bikeMap)) setv(f, b[k]);
    $("bikeFormTitle").textContent = "Modifica bicicletta";
  }
  function deleteBike(id) { if (confirm("Eliminare questa bicicletta? Le sessioni collegate resteranno nello storico.")) { db.bikes = db.bikes.filter(x => x.id !== id); persist(); } }

  /* ---------- Rendering ---------- */
  const rowBtns = (kind, id) => `<div><button class="btn" data-action="edit${kind}" data-id="${esc(id)}">Apri</button> <button class="btn" data-action="delete${kind}" data-id="${esc(id)}" aria-label="Elimina">×</button></div>`;
  function renderAll() {
    $("countRiders").textContent = db.riders.length; $("countBikes").textContent = db.bikes.length; $("countFits").textContent = db.fits.length;
    $("riderList").innerHTML = db.riders.length ? db.riders.map(r => `<div class="personrow"><div><b>${esc(r.name)}</b><div class="tiny">${show(r.height, "cm")} · cavallo ${show(r.inseam, "mm")}</div></div>${rowBtns("Rider", r.id)}</div>`).join("") : '<div class="empty">Nessun ciclista. Crea il primo profilo.</div>';
    $("bikeList").innerHTML = db.bikes.length ? db.bikes.map(b => `<div class="personrow"><div><b>${esc(b.name)}</b><div class="tiny">${esc(b.type)} · ${esc(b.brand)} ${esc(b.model)} · ${esc(b.size)} · pedivella ${b.crankLength != null ? esc(b.crankLength) + " mm" : "da inserire"}</div></div>${rowBtns("Bike", b.id)}</div>`).join("") : '<div class="empty">Nessuna bicicletta configurata.</div>';
    fillSelectors(); renderHistory();
  }
  function fillSelectors() {
    for (const [el, arr] of [["fitRider", db.riders], ["fitBike", db.bikes], ["vRider", db.riders], ["vBike", db.bikes]]) {
      const s = $(el); if (!s) continue; const old = s.value;
      s.innerHTML = '<option value="">Seleziona…</option>' + arr.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("");
      if (arr.some(x => x.id === old)) s.value = old;
    }
  }

  /* ---------- Fitting ---------- */
  ["fitRider", "fitBike", "currentSaddle", "currentSetback", "currentDrop", "currentReach"].forEach(x => $(x).addEventListener("input", () => { lastCalc = null; }));
  function calculateFit() {
    const r = db.riders.find(x => x.id === val("fitRider")), b = db.bikes.find(x => x.id === val("fitBike"));
    if (!r || !b) { alert("Seleziona un ciclista e una bicicletta."); return; }
    const current = { saddle: num("currentSaddle"), setback: num("currentSetback"), drop: num("currentDrop"), reach: num("currentReach") };
    const a = E.compute(r, b, current);
    lastCalc = { riderId: r.id, bikeId: b.id, date: new Date().toISOString(), saddleBaseline: a.saddleHeight.value, currentSaddle: current.saddle, currentSetback: current.setback, currentDrop: current.drop, currentReach: current.reach, crankLength: a.crank.length, completeness: a.completeness, engineVersion: a.engineVersion };
    const pp = a.crank.pedalPath;
    const cards = [
      ["Altezza sella — baseline", a.saddleHeight.value, "mm", a.saddleHeight.method + " · " + a.saddleHeight.status],
      ["Differenza rispetto all’attuale", a.saddleHeight.deltaFromCurrent, "mm", "Confronto aritmetico; non indica da solo una correzione da applicare"],
      ["Arretramento sella attuale", a.setback.value, "mm", a.setback.status],
      ["Dislivello sella-manubrio attuale", a.drop.value, "mm", a.drop.status],
      ["Distanza sella-manubrio attuale", a.reach.value, "mm", a.reach.status],
      ["Stack / Reach telaio", a.frame.stack !== null && a.frame.reach !== null ? a.frame.stack + " / " + a.frame.reach : null, "mm", "Geometria dichiarata; attacco " + show(a.frame.stemLength, "mm") + " · inclinazione " + show(a.frame.stemAngle, "°")],
      ["Lunghezza pedivella / raggio", a.crank.length, "mm", "Centro movimento centrale → centro asse pedale."],
      ["Diametro traiettoria pedale", pp?.diameter ?? null, "mm", "2 × r"],
      ["Circonferenza traiettoria pedale", pp?.circumference ?? null, "mm / giro", "2π × r"],
      ["Completezza dati", a.completeness, "%", a.issues.length ? "Dati mancanti: " + a.issues.join(" ") : "Dati di base presenti; resta necessaria la verifica dinamica"]
    ];
    const lastVideo = db.videoNotes.find(v => v.riderId === r.id && (!v.bikeId || v.bikeId === b.id));
    const videoCard = lastVideo ? `<div class="card"><h3>Ultima misura dinamica (${fmtDate(lastVideo.date)})</h3><p class="muted">Ginocchio al PMI ${show(lastVideo.knee, "°")} (flessione ${lastVideo.knee != null ? esc((180 - lastVideo.knee).toFixed(1)) + "°" : "—"}) · PMS ${show(lastVideo.kneeTop, "°")} · caviglia ${show(lastVideo.ankle, "°")}</p><p class="tiny">${esc(E.kneeStatus(lastVideo.knee != null ? +(180 - lastVideo.knee).toFixed(1) : null).text)} La baseline statica va confrontata con questo dato dinamico.</p></div>` : "";
    const feet = a.feet.map(f => { const c = E.cleatReference(r.feet?.[f.side] || {}); return `<p class="muted">${f.side === "right" ? "Destro" : "Sinistro"}: piede ${show(f.length, "mm")} · 1ª MTP dal tallone ${show(f.mtp1FromHeel, "mm")} · dalla punta ${c.available ? show(c.firstMTPFromToe, "mm") : "—"} · 5ª MTP dalla punta ${show(f.fifthMTPFromToe, "mm")} · larghezza ${show(f.width, "mm")}</p>`; }).join("");
    $("fitResults").innerHTML = cards.map(x => `<div class="card"><div class="kicker">${esc(x[0])}</div><div class="metric">${x[1] ?? "Da misurare"} ${x[1] !== null && x[1] !== undefined ? esc(x[2]) : ""}</div><div class="tiny">${esc(x[3])}</div></div>`).join("") + videoCard +
      `<div class="card"><h3>Pedivella: geometria</h3><p class="muted">Al PMS l’asse pedale è idealmente a +${show(pp?.topDeadCenterOffset)} mm dal centro del movimento, al PMI a ${show(pp?.bottomDeadCenterOffset)} mm: escursione verticale ${show(pp?.verticalStroke)} mm. Una pedivella più lunga, a parità del resto, aumenta la flessione di anca/ginocchio al PMS e l’estensione richiesta al PMI.</p><div class="notice">Questi dati descrivono la geometria, non gli angoli articolari: vanno misurati sul ciclista in movimento.</div></div>` +
      `<div class="card"><h3>Riferimenti anatomici piede / tacchette</h3>${feet}<div class="tiny">La posizione finale della tacchetta richiede verifica di scarpa, libertà angolare, appoggio e tracking del ginocchio.</div></div>` +
      `<div class="card"><h3>Controlli e avvertenze</h3><p class="muted">${esc(a.disclaimer)}</p></div>`;
  }
  function saveFit() {
    if (!lastCalc) { alert("Esegui il calcolo dopo l’ultima modifica dei dati."); return; }
    db.fits.unshift(D.fit({ ...lastCalc, id: D.newId() })); persist(); alert("Sessione salvata nello storico.");
  }

  /* ---------- Video e fotocamera ---------- */
  function loadVideoFile(file) {
    if (!file) return;
    if (!/^video\//.test(file.type || "video/")) { alert("Il file selezionato non è un video."); return; }
    if (currentVideoUrl) URL.revokeObjectURL(currentVideoUrl);
    currentVideoUrl = URL.createObjectURL(file);
    const v = $("videoPreview"), stage = $("videoStage");
    v.src = currentVideoUrl; stage.classList.remove("hidden");
    v.onloadedmetadata = () => { stage.style.aspectRatio = `${v.videoWidth || 16}/${v.videoHeight || 9}`; };
    v.onerror = () => { $("poseStatus").textContent = "Formato video non leggibile da questo browser. Prova MP4 (H.264)."; };
    $("poseResults").textContent = "Video caricato. Avvia una nuova analisi.";
    $("poseStatus").textContent = "Video pronto per l’analisi.";
    window.BikeFitPose?.reset(); latestPose = null;
  }
  $("videoFile").addEventListener("change", e => loadVideoFile(e.target.files[0]));
  async function startCamera() {
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } }, audio: false });
      const v = $("cameraPreview"); v.srcObject = cameraStream; v.classList.remove("hidden"); await v.play();
      $("recordStart").disabled = !window.MediaRecorder;
      const fr = cameraStream.getVideoTracks()[0]?.getSettings?.().frameRate;
      $("cameraStatus").textContent = (window.MediaRecorder ? "Fotocamera attiva. Puoi registrare il filmato nel browser." : "Fotocamera attiva, ma la registrazione non è supportata da questo browser.") + (fr ? ` Frequenza effettiva: ${Math.round(fr)} fps.` : "");
    } catch (e) { $("cameraStatus").textContent = "Fotocamera non disponibile: verifica permessi, HTTPS e compatibilità del dispositivo. " + (e.message || ""); }
  }
  function startRecording() {
    if (!cameraStream || !window.MediaRecorder) return;
    recordedChunks = [];
    const types = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
    const mimeType = types.find(t => MediaRecorder.isTypeSupported(t));
    try {
      recorder = new MediaRecorder(cameraStream, mimeType ? { mimeType, videoBitsPerSecond: 8e6 } : undefined);
      recorder.ondataavailable = e => { if (e.data && e.data.size) recordedChunks.push(e.data); };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunks, { type: recorder.mimeType || "video/webm" });
        const ext = blob.type.includes("mp4") ? "mp4" : "webm";
        loadVideoFile(new File([blob], `bikefit-sessione-${new Date().toISOString().replace(/[:.]/g, "-")}.${ext}`, { type: blob.type }));
        $("cameraStatus").textContent = `Registrazione completata (${(blob.size / 1048576).toFixed(1)} MB). Il video è pronto per l’analisi.`;
        $("recordStart").disabled = !cameraStream; $("recordStop").disabled = true;
      };
      recorder.start(500); $("recordStart").disabled = true; $("recordStop").disabled = false; $("cameraStatus").textContent = "Registrazione in corso…";
    } catch (e) { $("cameraStatus").textContent = "Impossibile avviare la registrazione: " + (e.message || e); }
  }
  function stopRecording() { if (recorder && recorder.state !== "inactive") recorder.stop(); }
  function stopCamera() {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    if (cameraStream) cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null;
    $("cameraPreview").classList.add("hidden"); $("recordStart").disabled = true; $("recordStop").disabled = true; $("cameraStatus").textContent = "Fotocamera disattivata.";
  }
  function updateQuality() {
    const m = {}; document.querySelectorAll(".qc").forEach(c => { m[c.dataset.k] = c.checked; });
    const q = E.videoQuality({ ...m, fps: m.fps60 ? 30 : 0 });
    $("qualityStatus").textContent = q.ready ? "✓ Condizioni di ripresa complete." : "Da controllare: " + q.notes.join(" ");
  }
  document.querySelectorAll(".qc").forEach(c => c.addEventListener("change", updateQuality));

  window.addEventListener("bikefit-pose-results", e => { latestPose = e.detail.summary; });
  function applyPose() {
    if (!latestPose) { alert("Esegui prima un’analisi automatica."); return; }
    const s = latestPose;
    const map = { vKnee: s.kneeExtension, vKneeTop: s.kneeAtTop, vAnkle: s.ankleAtBottom, vHip: s.hip?.p5 ?? null, vTorso: s.torso, vShoulder: s.shoulder, vElbow: s.elbow, vCadence: s.cadence };
    for (const [k, v] of Object.entries(map)) if (v !== null && v !== undefined) setv(k, v);
    if (!val("vRider") && val("fitRider")) setv("vRider", val("fitRider"));
    if (!val("vBike") && val("fitBike")) setv("vBike", val("fitBike"));
    const note = `Stima automatica 2D (motore ${s.engineVersion}, ${s.method}, ${s.cycles} cicli): verificare i landmark sul video.`;
    setv("vNotes", [val("vNotes"), note].filter(Boolean).join("\n"));
    $("vNotes").dataset.source = "automatica";
    alert("Risultati riportati nei campi. Verificali e premi “Salva misure video”.");
  }
  function saveVideoNotes() {
    const form = $("video"); if (!validForm(form)) return;
    if (!val("vRider")) { alert("Seleziona il ciclista a cui associare le misure."); $("vRider").focus(); return; }
    const n = D.videoNote({ id: D.newId(), date: new Date().toISOString(), riderId: val("vRider"), bikeId: val("vBike") || null, knee: num("vKnee"), kneeTop: num("vKneeTop"), ankle: num("vAnkle"), hip: num("vHip"), torso: num("vTorso"), shoulder: num("vShoulder"), elbow: num("vElbow"), cadence: num("vCadence"), source: $("vNotes").dataset.source || "manuale", notes: val("vNotes") });
    db.videoNotes.unshift(n); delete $("vNotes").dataset.source; persist(); alert("Misure cinematiche salvate.");
  }

  /* ---------- Report ---------- */
  function renderHistory() {
    const el = $("fitHistory"); if (!el) return;
    el.innerHTML = db.fits.length ? '<table class="table"><thead><tr><th>Data</th><th>Ciclista</th><th>Bicicletta</th><th>Baseline sella</th><th></th></tr></thead><tbody>' + db.fits.map(f => `<tr><td>${fmtDate(f.date)}</td><td>${esc(riderName(f.riderId))}</td><td>${esc(bikeName(f.bikeId))}</td><td>${show(f.saddleBaseline, "mm")}</td><td><button class="btn" data-action="openReport" data-id="${esc(f.id)}">Report</button> <button class="btn" data-action="deleteFit" data-id="${esc(f.id)}" aria-label="Elimina">×</button></td></tr>`).join("") + "</tbody></table>" : '<div class="empty">Nessuna sessione salvata.</div>';
    $("videoHistory").innerHTML = db.videoNotes.length ? '<table class="table"><thead><tr><th>Data</th><th>Ciclista</th><th>Ginocchio PMI</th><th>PMS</th><th>Cadenza</th><th>Fonte</th><th></th></tr></thead><tbody>' + db.videoNotes.map(v => `<tr><td>${fmtDate(v.date)}</td><td>${esc(riderName(v.riderId))}</td><td>${show(v.knee, "°")}</td><td>${show(v.kneeTop, "°")}</td><td>${show(v.cadence, "rpm")}</td><td>${esc(v.source)}</td><td><button class="btn" data-action="deleteVideo" data-id="${esc(v.id)}" aria-label="Elimina">×</button></td></tr>`).join("") + "</tbody></table>" : '<div class="empty">Nessuna misura video salvata.</div>';
  }
  function openReport(id) {
    const f = db.fits.find(x => x.id === id); if (!f) return;
    const r = db.riders.find(x => x.id === f.riderId), b = db.bikes.find(x => x.id === f.bikeId);
    const v = db.videoNotes.find(x => x.riderId === f.riderId && (!x.bikeId || x.bikeId === f.bikeId));
    const tr = (k, x) => `<tr><td>${esc(k)}</td><td>${x}</td></tr>`;
    const flex = v?.knee != null ? +(180 - v.knee).toFixed(1) : null;
    $("reportDetail").innerHTML = `<h2 style="margin:0">Report bike fitting</h2><p class="tiny">Sessione del ${fmtDate(f.date)} · motore ${esc(f.engineVersion || "—")} · completezza dati ${show(f.completeness, "%")}</p>` +
      `<h3>Ciclista</h3><table class="table">${tr("Nome", esc(r?.name || "Profilo eliminato"))}${tr("Altezza", show(r?.height, "cm"))}${tr("Cavallo", show(r?.inseam, "mm"))}${tr("Mobilità", esc(r?.mobility || "—"))}</table>` +
      `<h3>Bicicletta</h3><table class="table">${tr("Nome", esc(b?.name || "Bici eliminata"))}${tr("Marca / modello / taglia", esc([b?.brand, b?.model, b?.size].filter(Boolean).join(" · ") || "—"))}${tr("Stack / reach", b ? show(b.stack) + " / " + show(b.reach, "mm") : "—")}${tr("Pedivella", show(f.crankLength ?? b?.crankLength, "mm"))}${tr("Attacco", b ? show(b.stem, "mm") + " · " + show(b.stemAngle, "°") : "—")}</table>` +
      `<h3>Posizione</h3><table class="table">${tr("Altezza sella — baseline (cavallo × 0,883)", show(f.saddleBaseline, "mm"))}${tr("Altezza sella attuale", show(f.currentSaddle, "mm"))}${tr("Arretramento attuale", show(f.currentSetback, "mm"))}${tr("Dislivello sella-manubrio", show(f.currentDrop, "mm"))}${tr("Distanza sella-manubrio", show(f.currentReach, "mm"))}</table>` +
      (v ? `<h3>Misure dinamiche (${fmtDate(v.date)}, ${esc(v.source)})</h3><table class="table">${tr("Ginocchio al PMI (angolo interno)", show(v.knee, "°") + (flex != null ? ` · flessione ${flex}°` : ""))}${tr("Ginocchio al PMS", show(v.kneeTop, "°"))}${tr("Caviglia al PMI", show(v.ankle, "°"))}${tr("Anca al PMS", show(v.hip, "°"))}${tr("Inclinazione busto", show(v.torso, "°"))}${tr("Spalla / gomito", show(v.shoulder, "°") + " / " + show(v.elbow, "°"))}${tr("Cadenza", show(v.cadence, "rpm"))}</table><p class="tiny">${esc(E.kneeStatus(flex).text)} Riferimento: ${esc(E.REFERENCES.kneeFlexionAtExtension.source)}.</p>${v.notes ? `<p class="muted">${esc(v.notes).replace(/\n/g, "<br>")}</p>` : ""}` : `<p class="tiny">Nessuna misura dinamica associata a questo ciclista.</p>`) +
      `<div class="notice" style="margin-top:12px">Valori indicativi da verificare in dinamica con il ciclista. Non sostituisce un bike fitting professionale né una valutazione clinica.</div><div class="actions"><button class="btn" data-action="closeReport">Chiudi</button></div>`;
    $("reportDetail").classList.remove("hidden"); $("reportDetail").scrollIntoView({ behavior: "smooth" });
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `bikefit-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $("importFile").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    if (f.size > 20 * 1048576) { alert("File troppo grande (max 20 MB)."); return; }
    try {
      const d = D.sanitizeDb(JSON.parse(await f.text()));
      if (confirm(`Backup valido: ${d.riders.length} ciclisti, ${d.bikes.length} bici, ${d.fits.length} sessioni, ${d.videoNotes.length} misure video. Sostituire tutti i dati locali?`)) { db = d; persist(); }
    } catch (err) { alert("File JSON non valido: " + (err.message || "")); }
  });
  function clearAll() { if (confirm("ATTENZIONE: eliminare tutti i profili, biciclette e sessioni da questo dispositivo?")) { db = D.emptyDb(); persist(); } }

  /* ---------- Azioni (delegazione eventi) ---------- */
  const actions = {
    newRider, resetRider, resetBike, calculateFit, saveFit, startCamera, startRecording, stopRecording, stopCamera, applyPose, saveVideoNotes, exportData, clearAll,
    print: () => window.print(),
    editRider, deleteRider, editBike, deleteBike, openReport,
    closeReport: () => $("reportDetail").classList.add("hidden"),
    deleteFit: id => { if (confirm("Eliminare questa sessione?")) { db.fits = db.fits.filter(x => x.id !== id); $("reportDetail").classList.add("hidden"); persist(); } },
    deleteVideo: id => { if (confirm("Eliminare questa misura video?")) { db.videoNotes = db.videoNotes.filter(x => x.id !== id); persist(); } }
  };
  document.addEventListener("click", e => {
    const el = e.target.closest("[data-action]"); if (!el) return;
    const fn = actions[el.dataset.action]; if (!fn) return;
    e.preventDefault(); fn(el.dataset.id);
  });

  renderAll(); updateQuality();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
})();
