// Offline-Speicher (Service Worker) für Eisenlister Web: Beim ersten Besuch werden alle Dateien der App
// gespeichert, danach funktioniert sie auch ohne Internet.
// Die Seite selbst kommt zuerst aus dem Netz (damit Updates sofort da sind), sonst aus dem Speicher;
// alle anderen Dateien tragen eine Versionsnummer (?v=…) und kommen direkt aus dem Speicher.
// Liste und Version setzt tools/stamp-web-version.mjs bei jedem Veröffentlichen (Registrierung nur auf der Website).
// Cache-Namen beginnen mit «eisenlister-»: alle Apps teilen sich die Adresse oroxzy.github.io, aufgeräumt werden nur
// die eigenen.

// precache:start (tools/stamp-web-version.mjs)
const VERSION = '202612250919';
const FILES = [
  "./",
  "./shared/app.css?v=202612250919",
  "./css/eisenlister.css?v=202612250919",
  "./css/print.css?v=202612250919",
  "./js/app.js?v=202612250919",
  "./js/backup.js?v=202612250919",
  "./js/bvbs.js?v=202612250919",
  "./js/csv.js?v=202612250919",
  "./js/editor.js?v=202612250919",
  "./js/example.js?v=202612250919",
  "./js/figure.js?v=202612250919",
  "./js/files.js?v=202612250919",
  "./js/folder.js?v=202612250919",
  "./js/gehalt.js?v=202612250919",
  "./js/history.js?v=202612250919",
  "./js/inputs.js?v=202612250919",
  "./js/kopf.js?v=202612250919",
  "./js/library.js?v=202612250919",
  "./js/matten-schnitt.js?v=202612250919",
  "./js/matten-svg.js?v=202612250919",
  "./js/matten-ui.js?v=202612250919",
  "./js/matten.js?v=202612250919",
  "./js/merge.js?v=202612250919",
  "./js/model.js?v=202612250919",
  "./js/overview.js?v=202612250919",
  "./js/palette-icons.js?v=202612250919",
  "./js/print.js?v=202612250919",
  "./js/rebar-core.js?v=202612250919",
  "./js/revision.js?v=202612250919",
  "./js/shapes.js?v=202612250919",
  "./js/share.js?v=202612250919",
  "./js/sketch.js?v=202612250919",
  "./js/snap.js?v=202612250919",
  "./js/start.js?v=202612250919",
  "./js/storage.js?v=202612250919",
  "./js/termin.js?v=202612250919",
  "./js/xlsx-export.js?v=202612250919",
  "./js/xlsx-template.js?v=202612250919",
  "./js/zip.js?v=202612250919",
  "./shared/flash.js?v=202612250919",
  "./shared/format.js?v=202612250919",
  "./shared/i18n.js?v=202612250919",
  "./shared/ui-prefs.js?v=202612250919",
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

const PREFIX = 'eisenlister-';
const CACHE = `${PREFIX}${VERSION}`;
// Adresse der App (Ordner des Service Workers), z. B. /eisenlister/
const SCOPE = new URL(self.registration.scope).pathname;
// so lange wartet die Seite auf das Netz, danach kommt sie aus dem Speicher (LE-9, Prüfrunde 3). 2.5 s wie die anderen
// Apps der Familie, damit sie samt Start nach höchstens 3 s da ist.
const NAV_TIMEOUT = 2500;

// Speicher älterer Versionen, älteste zuerst (Name endet auf JJJJMMTThhmm)
const olderCaches = (keys) => keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).sort();

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // die vorige Version bleibt für offene alte Tabs (sie laden Module mit ihren alten Adressen nach), noch ältere gehen weg
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(olderCaches(keys).slice(0, -1).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

// zuerst im Speicher dieser Version, dann in einem älteren (alte Tabs mit ihren alten Adressen)
const fromCache = (request, options) => caches.open(CACHE)
  .then((cache) => cache.match(request, options))
  .then((hit) => hit || caches.match(request, options));

// kurze Seite, wenn offline etwas anderes als die App aufgerufen wird (Selbsttest, Galerien)
function offlinePage(url) {
  const text = url.pathname.endsWith('/tests.html') ? 'Der Selbsttest braucht eine Internetverbindung.' : 'Diese Seite ist ohne Internetverbindung nicht verfügbar.';
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Offline – Eisenlister</title><style>
body { margin: 0; padding: 32px 16px; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: #f3f5f8; color: #1f2933; }
main { max-width: 560px; margin: 0 auto; background: #fff; border: 1px solid #dde3ea; border-radius: 12px; padding: 18px 22px; }
h1 { margin: 0 0 8px; font-size: 19px; } p { margin: 6px 0; }
a { color: #2563eb; font-weight: 600; } a:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; border-radius: 4px; }
@media (prefers-color-scheme: dark) { body { background: #0f141b; color: #e5e9ef; } main { background: #171d26; border-color: #2a3442; } a { color: #7aa7ff; } }
</style></head><body><main><h1>Offline</h1><p>${text}</p>
<p><a href="${SCOPE}">← Eisenlister</a> – offline verfügbar</p></main></body></html>`;
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // fremde Adressen (Statistik) gehen direkt ins Netz
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Seite: zuerst aus dem Netz, offline die gespeicherte – nur die App selbst, nicht jede Adresse darunter
    // (sonst erschiene offline unter tests.html oder varianten/… die App)
    const isApp = url.pathname === SCOPE || url.pathname === `${SCOPE}index.html`;
    // Gespeichert wird nur eine Seite dieser Version (ihre Adressen tragen ?v=VERSION). Eine Seite einer neueren Version
    // gehört in deren eigenen Speicher; im Speicher dieser Version fehlten ihr die Module, und die App startete danach
    // offline leer (Prüfrunde 3, wie TrigoBro, Schaler und Grundbauer).
    const network = fetch(request).then((response) => {
      if (isApp && response.ok) {
        const copy = response.clone();
        return response.clone().text()
          .then((html) => (html.includes(`?v=${VERSION}`) ? caches.open(CACHE).then((cache) => cache.put('./', copy)) : null))
          .then(() => response, () => response);
      }
      return response;
    });
    const stored = () => (isApp ? fromCache('./', { ignoreSearch: true }) : Promise.resolve(null));
    // Hängt das Netz (Funkloch, Captive Portal: Verbindung ohne Antwort), kommt die App nach NAV_TIMEOUT ms aus dem
    // Speicher statt erst nach dem Abbruch der Anfrage (LE-9). Eine spätere Antwort aus dem Netz wird trotzdem
    // gespeichert (waitUntil), wenn sie zu dieser Version gehört.
    event.respondWith(new Promise((resolve) => {
      let done = false;
      const finish = (response) => {
        if (done || !response) return;
        done = true;
        resolve(response);
      };
      // Serverfehler (5xx, z. B. GitHub Pages kurz nicht erreichbar): lieber die gespeicherte App als eine Fehlerseite
      // (LA-4); ohne gespeicherte App die Antwort des Servers
      const answer = network.then((response) => (isApp && response.status >= 500 ? stored().then((hit) => hit || response, () => response) : response));
      answer.then(finish, () => stored().then((hit) => finish(hit || offlinePage(url)), () => finish(offlinePage(url))));
      if (isApp) setTimeout(() => { if (!done) stored().then(finish, () => {}); }, NAV_TIMEOUT);
    }));
    event.waitUntil(network.catch(() => null));
    return;
  }
  // Dateien: aus dem Speicher, sonst aus dem Netz (und dann merken)
  event.respondWith(fromCache(request).then((hit) => hit || fetch(request).then((response) => {
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy));
    }
    return response;
  })));
});
