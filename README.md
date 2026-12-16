# BikeFit AI Professional — PWA

Prototipo mobile-first in italiano, installabile come PWA su browser compatibili.

## Avvio locale

Dalla cartella del progetto:

```bash
python3 -m http.server 8080
```

Aprire `http://localhost:8080`. Per fotocamera e installazione PWA usare HTTPS o localhost.

## Funzioni presenti
- Profili multipli con misure antropometriche.
- Misure piede destro/sinistro e riferimenti 1ª/5ª MTP.
- Schede multiple bici, geometria e componenti; lunghezza pedivella obbligatoria (mm).
- Motore `biomechanics.js` integrato nell'interfaccia.
- Baseline sella cavallo × 0,883 mantenuta come riferimento storico senza correzione automatica per pedivella; la lunghezza pedivella entra nella completezza del profilo e nel report cinematico.
- Geometria della traiettoria del pedale: raggio, diametro, circonferenza e corsa verticale.
- Calcolo geometrico degli angoli 2D da coordinate articolari.
- Controllo qualità preliminare delle condizioni di ripresa video.
- Caricamento video e anteprima fotocamera.
- Registrazione video dalla fotocamera con MediaRecorder; il filmato registrato viene caricato nell’anteprima ed è subito analizzabile localmente.
- Overlay dello scheletro articolare sul video, con dimensioni del canvas adattate al rapporto d’aspetto del filmato.
- Ricerca dei fotogrammi tramite evento `seeked` con timeout esplicito e ripristino della posizione di riproduzione anche in caso di errore.
- Pose estimation automatica client-side con MediaPipe Pose Landmarker (lato prevalente, landmark, angoli 2D di ginocchio/caviglia/busto/spalla/gomito).
- Campionamento del video a 4 fps e riepilogo media/minimo/massimo degli angoli.
- Riporto delle medie nei campi cinematici per revisione e salvataggio manuale.
- Inserimento manuale delle misure cinematiche.
- Storico, stampa/PDF, esportazione/importazione JSON.
- Service worker aggiornato per includere il motore biomeccanico e il modulo AI nella shell offline.

## Verifiche eseguite in questa build
- Sintassi JavaScript del motore, del modulo di pose estimation, del service worker e dello script applicativo.
- 11 asserzioni automatiche del motore: baseline, delta quota attuale, completezza, riferimento MTP, angolo geometrico, input non valido e qualità video.

## Limiti ancora aperti prima di un uso Professional in produzione
1. Validare con protocolli dinamici la relazione tra lunghezza pedivella, cinematica articolare e scelta dell’altezza sella.
2. Migliorare la pose estimation con tracking temporale più robusto, calibrazione prospettica e stima dell'incertezza.
3. Migliorare la gestione di codec e compatibilità MediaRecorder sui diversi dispositivi; verificare registrazione su Safari iOS e browser Android reali.
4. Validazione biomeccanica dei criteri e delle soglie con bike fitter qualificati e dati di riferimento.
5. Algoritmo multi-parametro per raccomandazioni di fitting, con vincoli dei componenti e spiegazione dei risultati.
6. Database verificato di geometrie telaio/componenti.
7. Backend sicuro, autenticazione, ruoli e sincronizzazione multi-dispositivo: i dati attuali restano nel localStorage del dispositivo.
8. Test end-to-end su dispositivi iOS/Android e browser reali.

## Requisiti della computer vision
- Al primo avvio dell’analisi è necessaria una connessione Internet per scaricare il runtime MediaPipe e il modello Pose Landmarker.
- Il video viene elaborato localmente nel browser e non viene inviato a un backend. Il provider della libreria può comunque raccogliere metriche tecniche di utilizzo secondo la propria informativa.
- Il motore campiona a circa 4 fps: è una prima analisi cinematica, non un tracking clinico o 3D. Il canvas mostra i landmark sovrapposti al video; la stima viene aggiornata anche quando si sposta manualmente la testina, dopo il caricamento del modello.
- Per risultati migliori: ripresa laterale, telecamera fissa, tutto il corpo visibile, luce uniforme, abiti aderenti e camera a livello del movimento centrale.

## Nota di sicurezza e metodo
La formula cavallo × 0,883 è una baseline storica, non una prescrizione. Le misure e gli angoli 2D non sostituiscono valutazione dinamica, feedback del ciclista o valutazione clinica.


## V5 — dettaglio geometria pedivella
- Report separa raggio/lunghezza, diametro, circonferenza per giro ed escursione verticale PMS–PMI.
- Mostra gli offset geometrici ideali dell’asse pedale rispetto al movimento centrale ai due punti morti.
- Spiega che una pedivella più lunga può modificare flessione al PMS ed estensione al PMI, ma non calcola angoli articolari senza misure dinamiche.
- Cache PWA aggiornata a `bikefit-ai-shell-v6`.
- Baseline sella cavallo × 0,883 resta invariata e indicativa: nessuna correzione automatica in base alla pedivella.
