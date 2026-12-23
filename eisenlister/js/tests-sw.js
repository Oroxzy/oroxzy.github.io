// Tests für den Offline-Speicher (web/sw.js): Seitenabruf mit nachgebautem Netz (Prüfrunde 3, wie TrigoBro 4690983).
// Der Service Worker wird nicht registriert, sondern mit einem Ersatz für self, caches und fetch ausgeführt.

const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
async function swSource() {
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  }
  return (await fetch('sw.js', { cache: 'no-store' })).text();
}

async function swChecks(src) {
  const checks = [];
  const check = (ok, text) => checks.push({ ok: Boolean(ok), text });
  check(/const NAV_TIMEOUT = 2500;/.test(src), 'Zeitlimit für die Seite 2.5 s (samt Start unter 3 s, LE-9)');
  const version = (src.match(/const VERSION = '(\d+)'/) || [])[1] || '';
  // url: aufgerufene Adresse; network: Promise der Netzantwort
  const run = async (network, url = 'https://x.test/eisenlister/') => {
    const handlers = {};
    const stored = new Map([['./', { from: 'speicher' }]]);
    const cache = {
      match: async (key) => stored.get(typeof key === 'string' ? key : './') || null,
      put: async (key, value) => { stored.set(`neu:${key}`, value); },
      addAll: async () => {},
    };
    const fakeSelf = {
      registration: { scope: 'https://x.test/eisenlister/' },
      location: { origin: 'https://x.test' },
      addEventListener: (type, fn) => { handlers[type] = fn; },
      clients: { claim: async () => {}, matchAll: async () => [] },
      skipWaiting: () => {},
    };
    const fakeCaches = { open: async () => cache, match: async () => null, keys: async () => [] };
    class FakeResponse { constructor(body, init) { this.body = body; this.status = init && init.status; this.from = 'offline-seite'; } }
    new Function('self', 'caches', 'fetch', 'Response', src.replace('const NAV_TIMEOUT = 2500;', 'const NAV_TIMEOUT = 30;'))(fakeSelf, fakeCaches, () => network, FakeResponse);
    let answer = null;
    const waits = [];
    handlers.fetch({ request: { method: 'GET', mode: 'navigate', url }, respondWith: (promise) => { answer = promise; }, waitUntil: (promise) => waits.push(promise) });
    const t0 = Date.now();
    const response = await Promise.race([answer, new Promise((resolve) => setTimeout(() => resolve('zu spät'), 1000))]);
    return { response, ms: Date.now() - t0, stored, waits };
  };
  const hang = await run(new Promise(() => {}));
  check(hang.response && hang.response.from === 'speicher' && hang.ms < 500, `Netz hängt → nach dem Zeitlimit die gespeicherte App (${hang.ms} ms; vorher erst nach dem Abbruch der Anfrage)`);
  const page = (v) => ({ ok: true, status: 200, from: 'netz', clone() { return { from: 'netz-kopie', text: async () => `<script type="module" src="./js/app.js?v=${v}"></script>` }; } });
  const fresh = page(version);
  const online = await run(Promise.resolve(fresh));
  check(online.response === fresh && online.stored.has('neu:./'), 'Netz antwortet → Seite aus dem Netz, im Speicher erneuert');
  const offline = await run(Promise.reject(new Error('offline')));
  check(offline.response && offline.response.from === 'speicher' && offline.ms < 100, `offline → sofort aus dem Speicher (${offline.ms} ms)`);
  let late;
  const lateRun = await run(new Promise((resolve) => { late = resolve; }));
  late(fresh);
  await Promise.all(lateRun.waits);
  check(lateRun.response.from === 'speicher' && lateRun.stored.has('neu:./'), 'späte Netzantwort wird nach dem Zeitlimit trotzdem gespeichert');
  let lateNew;
  const newerRun = await run(new Promise((resolve) => { lateNew = resolve; }));
  lateNew(page(String(Number(version) + 1)));
  await Promise.all(newerRun.waits);
  check(version.length === 12 && newerRun.response.from === 'speicher' && !newerRun.stored.has('neu:./'), 'späte Seite einer neueren Version → nicht in den Speicher dieser Version');
  const err = { ok: false, status: 503, from: 'fehler', clone() { return this; } };
  const down = await run(Promise.resolve(err));
  check(down.response && down.response.from === 'speicher' && !down.stored.has('neu:./'), 'Server antwortet 503 → gespeicherte App, nichts gespeichert (LA-4)');
  const missing = { ok: false, status: 404, from: 'fehlt', clone() { return this; } };
  const notFound = await run(Promise.resolve(missing));
  check(notFound.response === missing, 'Server antwortet 404 → Antwort des Servers');
  const testsOffline = await run(Promise.reject(new Error('offline')), 'https://x.test/eisenlister/tests.html');
  check(testsOffline.response && testsOffline.response.from === 'offline-seite' && testsOffline.response.status === 503,
    'offline unter tests.html → kurze Offline-Seite, nicht die App');
  const subDir = await run(Promise.reject(new Error('offline')), 'https://x.test/eisenlister/varianten/');
  check(subDir.response && subDir.response.from === 'offline-seite', 'offline unter einem Unterordner → Offline-Seite, nicht die App');
  return checks;
}

export async function testGroups() {
  return [{ title: 'Offline-Speicher (sw.js)', checks: await swChecks(await swSource()) }];
}
