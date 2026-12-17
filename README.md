# BikeFit AI — PWA di bike fitting

App web installabile (PWA), in italiano e pensata prima per il telefono, per gestire ciclisti, biciclette e sessioni di bike fitting. Stima gli angoli articolari 2D dal video direttamente nel browser.

> Strumento indicativo: non sostituisce un bike fitting professionale né una valutazione clinica.

## Pubblicazione su GitHub Pages
1. Crea un repository su GitHub (anche privato, se il piano lo consente) e carica **tutto il contenuto** di questa cartella nella radice, comprese `.nojekyll` e `.github/`.
2. *Settings → Pages → Build and deployment*: Source **Deploy from a branch**, branch `main`, cartella `/ (root)`.
3. Dopo circa un minuto l’app è online su `https://<utente>.github.io/<repository>/`. Pages usa HTTPS, quindi fotocamera e installazione PWA funzionano.
4. Su telefono: apri il link → *Aggiungi a schermata Home*.

Avvio locale: `python3 -m http.server 8080`, poi apri `http://localhost:8080`.

## Struttura
| File | Contenuto |
|---|---|
| `index.html` | Interfaccia, senza JavaScript inline (CSP restrittiva) |
| `styles.css` | Stili, compresi quelli di stampa del report |
| `app.js` | Logica dell’interfaccia, archivio locale, report |
| `biomechanics.js` | Motore puro: baseline, geometria pedivella, angoli, rilevamento cicli |
| `storage.js` | Validazione campo per campo di dati salvati e backup importati |
| `pose-analysis.js` | MediaPipe Pose Landmarker nel browser, grafico, riepilogo |
| `sw.js` | Service worker: app *network-first*, libreria/modello *cache-first* |
| `tests-engine.js` | 43 test automatici (`node tests-engine.js`), eseguiti anche da GitHub Actions |

## Metodo dell’analisi video
- I landmark MediaPipe vengono riconvertiti in **pixel** prima di calcolare gli angoli. Senza questa conversione, in un video 16:9 un ginocchio a 145° risultava 152,5°.
- Il **lato** analizzato viene scelto una sola volta per tutto il video: quello rivolto alla camera, in base alla profondità stimata.
- Si analizzano fino a 30 s a 10, 15 o 30 fps, partendo dalla posizione della testina.
- Il segnale verticale della caviglia viene diviso in **cicli di pedalata**. Per ogni ciclo si calcolano massima estensione (≈ PMI) e massima flessione (≈ PMS) del ginocchio, con interpolazione parabolica del picco; poi si prende la mediana sui cicli. Se i cicli non sono affidabili si usano i percentili 95°/5° e compare un avviso.
- Stima anche cadenza, caviglia al PMI, anca, inclinazione del busto rispetto all’orizzontale, spalla e gomito.
- Convenzione: **angolo interno**, 180° = articolazione tesa; flessione = 180° − angolo interno.
- La flessione del ginocchio all’estensione viene confrontata con l’intervallo dinamico 30–40° (Ferrer-Roca et al., 2012). È un riferimento, non una prescrizione.
- Verifica su cinematica sintetica (90 rpm, 15 fps): errore inferiore a 1° su estensione e flessione, cadenza esatta.

## Sicurezza e privacy
- Content-Security-Policy: script solo dall’app e da `cdn.jsdelivr.net` (MediaPipe, versione fissa 0.10.14), connessioni solo verso jsdelivr e `storage.googleapis.com` (modello).
- Nessun handler inline: le azioni passano da `data-action`, i testi vengono sempre resi con escape.
- I backup JSON vengono ricostruiti campo per campo: chiavi sconosciute, ID non sicuri e valori fuori intervallo vengono scartati.
- I video restano nel browser. I dati restano nel `localStorage` del dispositivo: esporta regolarmente il backup.

## Limiti ancora aperti
1. Validazione degli angoli 2D contro un sistema di riferimento (marker/3D) su ciclisti reali.
2. Correzione manuale dei landmark sul fotogramma.
3. Calibrazione metrica e correzione prospettica; vista frontale per il tracking del ginocchio.
4. Backend con account e sincronizzazione, se servono più dispositivi o più operatori.
5. Test su iOS Safari e Android reali (registrazione MediaRecorder, GPU).

## Novità v7
Correzione della deformazione degli angoli, PMI/PMS per ciclo al posto delle medie, lato fisso, frequenza di analisi configurabile, cadenza, grafico, inclinazione del busto corretta, nessuna doppia inferenza durante l’analisi, CSP, import validato, report stampabile per sessione, storico delle misure video, service worker con aggiornamenti immediati, icone PNG per Android/iOS, test estesi.
