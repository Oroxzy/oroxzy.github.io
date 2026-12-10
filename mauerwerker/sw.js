// Offline-Speicher (Service Worker) für Mauerwerker Web: Beim ersten Besuch werden alle Dateien der App
// gespeichert (auch der Rechenkern für den Worker), danach funktioniert sie auch ohne Internet.
// Die Seite selbst kommt zuerst aus dem Netz (damit Updates sofort da sind), sonst aus dem Speicher;
// alle anderen Dateien tragen eine Versionsnummer (?v=…) und kommen direkt aus dem Speicher.
// Liste und Version setzt tools/stamp-web-version.mjs bei jedem Veröffentlichen (Registrierung nur auf der Website).
// Cache-Namen beginnen mit «mauerwerker-»: alle Apps teilen sich die Adresse oroxzy.github.io, aufgeräumt werden nur
// die eigenen.

// precache:start (tools/stamp-web-version.mjs)
const VERSION = '202612101720';
const FILES = [
  "./",
  "./shared/app.css?v=202612101720",
  "./css/mauerwerker.css?v=202612101720",
  "./css/print.css?v=202612101720",
  "./js/app.js?v=202612101720",
  "./js/catalog-data.js?v=202612101720",
  "./js/catalog.js?v=202612101720",
  "./js/examples.js?v=202612101720",
  "./js/i18n-en.js?v=202612101720",
  "./js/plan-svg.js?v=202612101720",
  "./js/project-file.js?v=202612101720",
  "./js/required.js?v=202612101720",
  "./js/settings.js?v=202612101720",
  "./js/snap.js?v=202612101720",
  "./shared/flash.js?v=202612101720",
  "./shared/format.js?v=202612101720",
  "./shared/i18n-en.js?v=202612101720",
  "./shared/i18n.js?v=202612101720",
  "./shared/ui-prefs.js?v=202612101720",
  "./js/engine/api.js?v=202612101720",
  "./js/engine/calc-worker.js?v=202612101720",
  "./js/engine/engine.js?v=202612101720",
  "./js/engine/xrt.js?v=202612101720",
  "./favicon.svg",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];
// precache:end

const CACHE = `mauerwerker-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // alte Versionen löschen (nur die eigenen)
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('mauerwerker-') && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // fremde Adressen (Statistik) gehen direkt ins Netz
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Seite: zuerst aus dem Netz, offline die gespeicherte
    const isApp = url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
    event.respondWith(fetch(request)
      .then((response) => {
        if (isApp && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('./', copy));
        }
        return response;
      })
      // offline: nur die App selbst aus dem Speicher (sonst erschiene unter tests.html oder varianten/… die App)
      .catch(() => (isApp ? caches.match('./', { ignoreSearch: true }) : Response.error())));
    return;
  }
  // Dateien: aus dem Speicher, sonst aus dem Netz (und dann merken)
  event.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((response) => {
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy));
    }
    return response;
  })));
});
