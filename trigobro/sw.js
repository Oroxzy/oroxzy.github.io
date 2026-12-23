// Offline-Speicher (Service Worker) für TrigoBro Web: Beim ersten Besuch werden alle Dateien der App
// gespeichert, danach funktioniert sie auch ohne Internet.
// Die Seite selbst kommt zuerst aus dem Netz (damit Updates sofort da sind), sonst aus dem Speicher (auch wenn das Netz
// nach 2.5 s noch nicht geantwortet hat oder der Server einen Fehler 5xx meldet);
// alle anderen Dateien tragen eine Versionsnummer (?v=…) und kommen direkt aus dem Speicher.
// Liste und Version setzt tools/stamp-web-version.mjs bei jedem Veröffentlichen.
//
// Prüfrunde 2 (TB2-21, wie BeamSmith Web): Der neue Service Worker übernimmt sofort, auch offene alte Tabs. Den
// Speicher der vorigen Version behält er, bis keine alte Seite mehr offen ist. Die Seite fragt nach der Version
// (shared/sw-update.js) und zeigt bei einer anderen den Toast „Neue Version da“ mit „Neu laden“. Offline gibt es die
// App nur unter ihrer eigenen Adresse; andere Seiten (Selbsttest, unbekannte Pfade) bekommen eine kurze Offline-Seite.

// precache:start (tools/stamp-web-version.mjs)
const VERSION = '202612231157';
const FILES = [
  "./",
  "./shared/app.css?v=202612231157",
  "./css/figure.css?v=202612231157",
  "./css/trigobro.css?v=202612231157",
  "./js/angle.js?v=202612231157",
  "./js/app.js?v=202612231157",
  "./js/converter.js?v=202612231157",
  "./js/examples.js?v=202612231157",
  "./js/explain.js?v=202612231157",
  "./js/figure.js?v=202612231157",
  "./js/i18n.js?v=202612231157",
  "./js/self-check.js?v=202612231157",
  "./js/shared-lang.js?v=202612231157",
  "./js/solution.js?v=202612231157",
  "./js/terms.js?v=202612231157",
  "./js/trig-core.js?v=202612231157",
  "./js/trig-math.js?v=202612231157",
  "./shared/design-terms.js?v=202612231157",
  "./shared/dimension.js?v=202612231157",
  "./shared/export-image.js?v=202612231157",
  "./shared/flash.js?v=202612231157",
  "./shared/format.js?v=202612231157",
  "./shared/header.js?v=202612231157",
  "./shared/i18n-en.js?v=202612231157",
  "./shared/i18n.js?v=202612231157",
  "./shared/self-check.js?v=202612231157",
  "./shared/sources.js?v=202612231157",
  "./shared/step-list.js?v=202612231157",
  "./shared/steps.js?v=202612231157",
  "./shared/sw-update.js?v=202612231157",
  "./shared/term-tips.js?v=202612231157",
  "./shared/ui-prefs.js?v=202612231157",
  "./vendor/katex/katex.min.css",
  "./vendor/katex/katex.min.js",
  "./vendor/katex/fonts/KaTeX_AMS-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2",
  "./vendor/katex/fonts/KaTeX_Math-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Script-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size1-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size2-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size3-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size4-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2",
  "./favicon.svg",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];
// precache:end

const PREFIX = 'trigobro-';
const CACHE = `${PREFIX}${VERSION}`;
// Adresse der App (Ordner des Service Workers), z. B. /trigobro/
const SCOPE = new URL(self.registration.scope).pathname;
// so lange wartet die Seite auf das Netz, danach kommt sie aus dem Speicher (LE-9, Prüfrunde 3). 2.5 s wie Grundbauer,
// StatiCulator und Schaler, damit sie samt Start nach höchstens 3 s da ist.
const NAV_TIMEOUT = 2500;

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
const fromCache = (request, options) => caches.open(CACHE)
  .then((cache) => cache.match(request, options))
  .then((hit) => hit || caches.match(request, options));

// kurze Seite, wenn offline etwas anderes als die App aufgerufen wird; in beiden Sprachen (die Wahl liegt im
// Speicher der Seite, den der Service Worker nicht lesen kann)
function offlinePage(url) {
  const tests = url.pathname.endsWith('/tests.html');
  const de = tests ? 'Der Selbsttest braucht eine Internetverbindung.' : 'Diese Seite ist ohne Internetverbindung nicht verfügbar.';
  const en = tests ? 'The self-test needs an internet connection.' : 'This page is not available without an internet connection.';
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offline – TrigoBro</title><style>
body { margin: 0; padding: 32px 16px; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: #f3f5f8; color: #1f2933; }
main { max-width: 560px; margin: 0 auto; background: #fff; border: 1px solid #dde3ea; border-radius: 12px; padding: 18px 22px; }
h1 { margin: 0 0 8px; font-size: 19px; } p { margin: 6px 0; } .en { color: #526071; }
a { color: #2563eb; font-weight: 600; } a:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; border-radius: 4px; }
@media (prefers-color-scheme: dark) { body { background: #0f141b; color: #e5e9ef; } main { background: #171d26; border-color: #2a3442; } .en { color: #9aa7b6; } a { color: #7aa7ff; } }
</style></head><body><main><h1>Offline</h1><p>${de}</p><p class="en" lang="en">${en}</p>
<p><a href="${SCOPE}">← TrigoBro</a> – offline verfügbar · <span lang="en">available offline</span></p></main></body></html>`;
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
    // (vorher kam offline unter …/tests.html die App statt des Selbsttests)
    const isApp = url.pathname === SCOPE || url.pathname === `${SCOPE}index.html`;
    // Prüfrunde 3 (wie Schaler fcf03be, Grundbauer c51692f, StatiCulator 5814179): Gespeichert wird nur eine Seite dieser
    // Version (ihre Adressen tragen ?v=VERSION). Eine Seite einer neueren Version gehört in deren eigenen Speicher; im
    // Speicher dieser Version fehlten ihr die Module, und die App startete danach offline leer.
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
