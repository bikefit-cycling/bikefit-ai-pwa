/* BikeFit AI — service worker.
   File dell'app: prima la rete (aggiornamenti immediati), cache come riserva offline.
   Libreria e modello MediaPipe (URL con versione fissa): prima la cache. */
const VERSION = "7.0.0";
const SHELL_CACHE = `bikefit-ai-shell-${VERSION}`;
const RUNTIME_CACHE = "bikefit-ai-runtime-v1";
const SHELL = ["./", "./index.html", "./styles.css", "./app.js", "./biomechanics.js", "./storage.js", "./pose-analysis.js", "./manifest.webmanifest", "./icon.svg", "./icons/icon-192.png", "./icons/icon-512.png"];
const CDN_HOSTS = ["cdn.jsdelivr.net", "storage.googleapis.com"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== SHELL_CACHE && k !== RUNTIME_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    e.respondWith(fetch(req).then(res => {
      if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(SHELL_CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(async () => (await caches.match(req, { ignoreSearch: true })) || (req.mode === "navigate" ? caches.match("./index.html") : Response.error())));
    return;
  }

  if (CDN_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(RUNTIME_CACHE).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
  }
});
