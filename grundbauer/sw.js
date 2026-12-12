// Offline-Speicher (Service Worker) für Grundbauer Web: Beim ersten Besuch werden alle Dateien der App
// gespeichert, danach funktioniert sie auch ohne Internet (ausser der Besucherstatistik).
// Die Seite selbst kommt zuerst aus dem Netz (damit Updates sofort da sind), sonst aus dem Speicher;
// die Module tragen eine Versionsnummer (?v=…) und kommen direkt aus dem Speicher, Dateien ohne Nummer aus dem
// Speicher dieser Version oder aus dem Netz; Skripte ohne Nummer (nur der Selbsttest lädt solche) immer aus dem Netz.
// Liste und Version setzt tools/stamp-web-version.mjs bei jedem Veröffentlichen. Angemeldet wird er nur auf der
// Website (js/app.js über shared/sw-update.js).
//
// Neue Version (wie StatiCulator und Fachwerker): Der neue Service Worker übernimmt sofort, auch offene alte Tabs. Den
// Speicher der vorigen Version behält er, bis keine alte Seite mehr offen ist – sonst bekäme ein alter Tab unter alter
// Adresse Dateien der neuen Version (z. B. ein Modul, das erst später nachgeladen wird). Die Seite fragt nach der
// Version (shared/sw-update.js) und zeigt bei einer anderen den Toast „Neue Version da“ mit „Neu laden“.
// Offline gibt es die App nur unter ihrer eigenen Adresse; andere Seiten (Selbsttest, unbekannte Pfade) bekommen
// eine kurze Offline-Seite statt der App.

// precache:start (tools/stamp-web-version.mjs)
const VERSION = '202612122100';
const FILES = [
  "./",
  "./shared/app.css?v=202612122100",
  "./css/figure.css?v=202612122100",
  "./css/grundbauer.css?v=202612122100",
  "./css/solution-sketch.css?v=202612122100",
  "./css/solution.css?v=202612122100",
  "./css/wall-editor.css?v=202612122100",
  "./js/app.js?v=202612122100",
  "./js/earth-pressure.js?v=202612122100",
  "./js/examples.js?v=202612122100",
  "./js/figure.js?v=202612122100",
  "./js/footing-figure.js?v=202612122100",
  "./js/footing.js?v=202612122100",
  "./js/i18n.js?v=202612122100",
  "./js/kap8-table.js?v=202612122100",
  "./js/messages-earth.js?v=202612122100",
  "./js/messages-footing.js?v=202612122100",
  "./js/messages-sheet.js?v=202612122100",
  "./js/messages-slope.js?v=202612122100",
  "./js/messages-wall.js?v=202612122100",
  "./js/messages.js?v=202612122100",
  "./js/model.js?v=202612122100",
  "./js/photo-task.js?v=202612122100",
  "./js/profiles.js?v=202612122100",
  "./js/retaining-wall.js?v=202612122100",
  "./js/self-check.js?v=202612122100",
  "./js/shared-lang.js?v=202612122100",
  "./js/sheet-pile.js?v=202612122100",
  "./js/slope-figure.js?v=202612122100",
  "./js/slope.js?v=202612122100",
  "./js/solution-footing.js?v=202612122100",
  "./js/solution-parts.js?v=202612122100",
  "./js/solution-sheet.js?v=202612122100",
  "./js/solution-sketch.js?v=202612122100",
  "./js/solution-slope.js?v=202612122100",
  "./js/solution-ui.js?v=202612122100",
  "./js/solution-wall.js?v=202612122100",
  "./js/solution.js?v=202612122100",
  "./js/suggest.js?v=202612122100",
  "./js/terms.js?v=202612122100",
  "./js/verdict.js?v=202612122100",
  "./js/wall-editor.js?v=202612122100",
  "./shared/design-terms.js?v=202612122100",
  "./shared/dimension.js?v=202612122100",
  "./shared/export-image.js?v=202612122100",
  "./shared/flash.js?v=202612122100",
  "./shared/format.js?v=202612122100",
  "./shared/header.js?v=202612122100",
  "./shared/i18n-en.js?v=202612122100",
  "./shared/i18n.js?v=202612122100",
  "./shared/photo-import.js?v=202612122100",
  "./shared/sources.js?v=202612122100",
  "./shared/step-list.js?v=202612122100",
  "./shared/steps.js?v=202612122100",
  "./shared/sw-update.js?v=202612122100",
  "./shared/term-tips.js?v=202612122100",
  "./shared/ui-prefs.js?v=202612122100",
  "./vendor/katex/katex.min.css",
  "./vendor/katex/katex.min.js",
  "./vendor/katex/fonts/KaTeX_AMS-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2",
  "./vendor/katex/fonts/KaTeX_Math-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_Size1-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size2-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size3-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size4-Regular.woff2",
  "./favicon.svg",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];
// precache:end

const PREFIX = 'grundbauer-';
const CACHE = `${PREFIX}${VERSION}`;
// Adresse der App (Ordner des Service Workers), z. B. /grundbauer/
const SCOPE = new URL(self.registration.scope).pathname;

// Speicher älterer Versionen, älteste zuerst (Name endet auf JJJJMMTThhmm)
const olderCaches = (keys) => keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).sort();

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // die vorige Version bleibt für offene alte Tabs, noch ältere gehen weg
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(olderCaches(keys).slice(0, -1).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

// Die Seite fragt nach der Version (shared/sw-update.js). Ist sie selbst schon auf dieser Version und die einzige
// offene Seite der App, braucht niemand mehr den alten Speicher.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'version') return;
  if (event.source) event.source.postMessage({ type: 'version', version: VERSION });
  if (data.version !== VERSION) return;
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => (list.length > 1 ? null
    : caches.keys().then((keys) => Promise.all(olderCaches(keys).map((key) => caches.delete(key)))))));
});

// zuerst im Speicher dieser Version, dann in einem älteren (alte Tabs mit ihren alten Adressen)
const fromCurrent = (request, options) => caches.open(CACHE).then((cache) => cache.match(request, options));
const fromCache = (request, options) => fromCurrent(request, options).then((hit) => hit || caches.match(request, options));
// Adressen mit Versionsnummer (?v=…) gehören zu genau einer Version: unter der alten Adresse darf ein alter Tab die
// alte Datei bekommen. Adressen ohne Nummer (Selbsttest, Schriften, Symbole) sind für jede Version dieselben: Fehlen
// sie im Speicher dieser Version, kommen sie aus dem Netz und nur offline aus einem älteren Speicher – sonst bekam
// tests.html nach einem Update die Testdateien der vorigen Version (Live-Selbsttest vom 07.12.2026).
const versioned = (url) => url.searchParams.has('v');

// kurze Seite, wenn offline etwas anderes als die App aufgerufen wird; in beiden Sprachen (die Wahl liegt im
// Speicher der Seite, den der Service Worker nicht lesen kann). Aufbau wie in StatiCulator und Fachwerker.
function offlinePage(url) {
  const tests = url.pathname.endsWith('/tests.html');
  const de = tests ? 'Der Selbsttest braucht eine Internetverbindung – seine Dateien sind nicht im Offline-Speicher.' : 'Diese Seite ist ohne Internetverbindung nicht verfügbar.';
  const en = tests ? 'The self-test needs an internet connection – its files are not stored for offline use.' : 'This page is not available without an internet connection.';
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offline – Grundbauer</title><style>
body { margin: 0; padding: 32px 16px; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: #f3f5f8; color: #1f2933; }
main { max-width: 560px; margin: 0 auto; background: #fff; border: 1px solid #dde3ea; border-radius: 12px; padding: 18px 22px; }
h1 { margin: 0 0 8px; font-size: 19px; } p { margin: 6px 0; } .en { color: #526071; }
a { color: #2563eb; font-weight: 600; } a:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; border-radius: 4px; }
@media (prefers-color-scheme: dark) { body { background: #0f141b; color: #e5e9ef; } main { background: #171d26; border-color: #2a3442; } .en { color: #9aa7b6; } a { color: #7aa7ff; } }
</style></head><body><main><h1>Offline</h1><p>${de}</p><p class="en" lang="en">${en}</p>
<p><a href="${SCOPE}">← Grundbauer</a> – offline verfügbar · <span lang="en">available offline</span></p></main></body></html>`;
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
    const isApp = url.pathname === SCOPE || url.pathname === `${SCOPE}index.html`;
    event.respondWith(fetch(request)
      .then((response) => {
        if (isApp && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('./', copy));
        }
        return response;
      })
      .catch(() => (isApp ? fromCache('./', { ignoreSearch: true }) : Promise.resolve(null))
        .then((hit) => hit || offlinePage(url))));
    return;
  }
  // Dateien: aus dem Speicher, sonst aus dem Netz (und dann merken)
  const network = () => fetch(request).then((response) => {
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy));
    }
    return response;
  });
  if (versioned(url)) {
    event.respondWith(fromCache(request).then((hit) => hit || network()));
    return;
  }
  // Skripte ohne Versionsnummer lädt nur der Selbsttest (die App holt jedes Modul mit ?v= über die Import-Map): immer
  // frisch aus dem Netz, nie gemerkt. Gemerkt lieferte sie nach einem Update der noch aktive Service Worker der
  // vorigen Version aus seinem eigenen Speicher – der Selbsttest zeigte beim ersten Laden die alten Tests (zweiter
  // Live-Selbsttest vom 07.12.2026). Offline gibt es den Selbsttest ohnehin nicht (offlinePage).
  if (url.pathname.endsWith('.js')) {
    event.respondWith(fetch(request, { cache: 'no-cache' }));
    return;
  }
  event.respondWith(fromCurrent(request).then((hit) => hit || network()
    .catch((error) => caches.match(request).then((old) => old || Promise.reject(error)))));
});
