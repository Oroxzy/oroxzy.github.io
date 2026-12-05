// Offline-Speicher (Service Worker) für Eisenlister Web: Beim ersten Besuch werden alle Dateien der App
// gespeichert, danach funktioniert sie auch ohne Internet.
// Die Seite selbst kommt zuerst aus dem Netz (damit Updates sofort da sind), sonst aus dem Speicher;
// alle anderen Dateien tragen eine Versionsnummer (?v=…) und kommen direkt aus dem Speicher.
// Liste und Version setzt tools/stamp-web-version.mjs bei jedem Veröffentlichen (Registrierung nur auf der Website).
// Cache-Namen beginnen mit «eisenlister-»: alle Apps teilen sich die Adresse oroxzy.github.io, aufgeräumt werden nur
// die eigenen.

// precache:start (tools/stamp-web-version.mjs)
const VERSION = '202612051907';
const FILES = [
  "./",
  "./shared/app.css?v=202612051907",
  "./css/eisenlister.css?v=202612051907",
  "./css/print.css?v=202612051907",
  "./js/app.js?v=202612051907",
  "./js/backup.js?v=202612051907",
  "./js/bvbs.js?v=202612051907",
  "./js/csv.js?v=202612051907",
  "./js/editor.js?v=202612051907",
  "./js/example.js?v=202612051907",
  "./js/figure.js?v=202612051907",
  "./js/files.js?v=202612051907",
  "./js/folder.js?v=202612051907",
  "./js/gehalt.js?v=202612051907",
  "./js/history.js?v=202612051907",
  "./js/inputs.js?v=202612051907",
  "./js/library.js?v=202612051907",
  "./js/matten-schnitt.js?v=202612051907",
  "./js/matten-svg.js?v=202612051907",
  "./js/matten-ui.js?v=202612051907",
  "./js/matten.js?v=202612051907",
  "./js/merge.js?v=202612051907",
  "./js/model.js?v=202612051907",
  "./js/overview.js?v=202612051907",
  "./js/palette-icons.js?v=202612051907",
  "./js/print.js?v=202612051907",
  "./js/rebar-core.js?v=202612051907",
  "./js/revision.js?v=202612051907",
  "./js/shapes.js?v=202612051907",
  "./js/share.js?v=202612051907",
  "./js/sketch.js?v=202612051907",
  "./js/snap.js?v=202612051907",
  "./js/start.js?v=202612051907",
  "./js/storage.js?v=202612051907",
  "./js/termin.js?v=202612051907",
  "./js/xlsx-export.js?v=202612051907",
  "./js/xlsx-template.js?v=202612051907",
  "./js/zip.js?v=202612051907",
  "./shared/flash.js?v=202612051907",
  "./shared/format.js?v=202612051907",
  "./shared/i18n.js?v=202612051907",
  "./shared/ui-prefs.js?v=202612051907",
  "./vorlagen/eisenliste.xlsx",
  "./vorlagen/mattenliste.xlsx",
  "./favicon.svg",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];
// precache:end

const CACHE = `eisenlister-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // alte Versionen löschen (nur die eigenen)
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('eisenlister-') && key !== CACHE).map((key) => caches.delete(key))))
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
