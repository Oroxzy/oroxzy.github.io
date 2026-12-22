// Tests zum Nachtrag im gemeinsamen Teil (Prüfrunde 3, Dezember 2026), soweit sie StatiCulator selbst betreffen:
// Offline-Speicher (sw.js); im Browser (tests.html) auch Regeln aus shared/app.css in einem Rahmen mit app.css und
// KaTeX-CSS. Laufen in tools/run-web-tests.mjs und in tests.html.

async function readText(path) {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const fs = await import('node:fs');
      return fs.readFileSync(new URL(path, import.meta.url), 'utf8');
    }
    const response = await fetch(new URL(path, import.meta.url), { cache: 'no-store' });
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}

// LE-9 und späte Seite einer neueren Version: Service Worker mit nachgestelltem Netz und Speicher
async function swChecks() {
  const checks = [];
  const src = await readText('../sw.js');
  const version = (src.match(/const VERSION = '(\d+)'/) || [])[1] || '';
  checks.push({ ok: /const NAV_TIMEOUT = 2500;/.test(src) && !!version, text: 'LE-9: Zeitlimit für die Seite 2.5 s' });
  const run = async (network) => {
    const handlers = {};
    const stored = new Map([['./', { from: 'speicher' }]]);
    const cache = { match: async (key) => stored.get(typeof key === 'string' ? key : './') || null, put: async (key, value) => { stored.set(`neu:${key}`, value); }, addAll: async () => {} };
    const fakeSelf = { registration: { scope: 'https://x.test/staticulator/' }, location: { origin: 'https://x.test' }, addEventListener: (type, fn) => { handlers[type] = fn; }, clients: { claim: async () => {}, matchAll: async () => [] }, skipWaiting: () => {} };
    const fakeCaches = { open: async () => cache, match: async () => null, keys: async () => [] };
    class FakeResponse { constructor(body, init) { this.body = body; this.status = init && init.status; } }
    const fakeFetch = () => network;
    new Function('self', 'caches', 'fetch', 'Response', src.replace('const NAV_TIMEOUT = 2500;', 'const NAV_TIMEOUT = 30;'))(fakeSelf, fakeCaches, fakeFetch, FakeResponse);
    let answer = null;
    const waits = [];
    handlers.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://x.test/staticulator/' }, respondWith: (p) => { answer = p; }, waitUntil: (p) => waits.push(p) });
    const t0 = Date.now();
    const response = await Promise.race([answer, new Promise((r) => setTimeout(() => r('zu spät'), 1000))]);
    return { response, ms: Date.now() - t0, stored, waits };
  };
  // Seite aus dem Netz: html enthält die Adressen ihrer Version
  const page = (v) => {
    const response = { ok: true, from: `netz ${v}`, clone: () => ({ from: `kopie ${v}`, text: async () => `<script src="js/app.js?v=${v}"></script>` }) };
    return response;
  };
  const hang = await run(new Promise(() => {}));
  checks.push({ ok: hang.response && hang.response.from === 'speicher' && hang.ms < 500, text: `LE-9: Netz hängt → nach dem Zeitlimit die gespeicherte App (${hang.ms} ms)` });
  const fresh = page(version);
  const online = await run(Promise.resolve(fresh));
  checks.push({ ok: online.response === fresh && online.stored.has('neu:./'), text: 'LE-9: Netz antwortet → Seite aus dem Netz, im Speicher dieser Version erneuert' });
  const offline = await run(Promise.reject(new Error('offline')));
  checks.push({ ok: offline.response && offline.response.from === 'speicher' && offline.ms < 100, text: `LE-9: offline → sofort aus dem Speicher (${offline.ms} ms)` });
  let late;
  const lateRun = await run(new Promise((r) => { late = r; }));
  late(fresh);
  await Promise.all(lateRun.waits);
  checks.push({ ok: lateRun.response.from === 'speicher' && lateRun.stored.has('neu:./'), text: 'LE-9: späte Netzantwort dieser Version wird nach dem Zeitlimit trotzdem gespeichert' });
  // eine neuere Version (anderes ?v=) gehört nicht in den Speicher dieser Version, weder sofort noch spät
  const newer = page('299912312359');
  const onlineNew = await run(Promise.resolve(newer));
  checks.push({ ok: onlineNew.response === newer && !onlineNew.stored.has('neu:./'), text: 'Seite einer neueren Version: angezeigt, aber nicht im Speicher dieser Version (ihr fehlten dort die Module)' });
  let lateNew;
  const lateNewRun = await run(new Promise((r) => { lateNew = r; }));
  lateNew(newer);
  await Promise.all(lateNewRun.waits);
  checks.push({ ok: lateNewRun.response.from === 'speicher' && !lateNewRun.stored.has('neu:./'), text: 'späte Seite einer neueren Version: nicht im Speicher dieser Version' });
  // Fehlerseite (z. B. 404 der Website) wird nicht gespeichert
  const missing = { ok: false, status: 404, from: 'netz 404', clone: () => ({ text: async () => '' }) };
  const notFound = await run(Promise.resolve(missing));
  checks.push({ ok: notFound.response === missing && !notFound.stored.has('neu:./'), text: 'Antwort 404: angezeigt, nicht gespeichert' });
  // KaTeX: index.html lädt es ohne ?v=; es steht so in der Liste und kommt aus dem Speicher (offline Formeln)
  const html = await readText('../index.html');
  const katexListed = /"\.\/vendor\/katex\/katex\.min\.js"/.test(src) && /"\.\/vendor\/katex\/katex\.min\.css"/.test(src);
  const katexPlain = /src="vendor\/katex\/katex\.min\.js"/.test(html) && /href="vendor\/katex\/katex\.min\.css"/.test(html);
  checks.push({ ok: katexListed && katexPlain && /fromCache\(request\)\.then\(\(hit\) => hit \|\| fetch/.test(src), text: 'KaTeX ohne ?v= steht in der Liste und kommt zuerst aus dem Speicher (nicht immer aus dem Netz)' });
  return checks;
}

// Seite im Rahmen mit shared/app.css und KaTeX-CSS (tests.html lädt beide nicht); fn(doc) bekommt ihr Dokument
async function inFrame(width, body, fn) {
  const frame = document.createElement('iframe');
  frame.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:400px;border:0;opacity:0;pointer-events:none`;
  frame.srcdoc = `<!DOCTYPE html><html lang="de"><head><link rel="stylesheet" href="vendor/katex/katex.min.css"><link rel="stylesheet" href="shared/app.css"></head><body>${body}</body></html>`;
  const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
  document.body.append(frame);
  try {
    await loaded;
    return await fn(frame.contentDocument);
  } finally {
    frame.remove();
  }
}

// G-10: Begriffe unter einem Wurzelzeichen (und im Nenner, BeamSmith G-U1) fangen Maus und Finger; UM-1: ein Wert,
// der allein breiter ist als die Zeile, bricht um statt aus dem Bild zu laufen
async function cssChecks() {
  const katex = typeof window !== 'undefined' ? window.katexForTests || window.katex : null;
  if (typeof document === 'undefined' || !katex) return [];
  const checks = [];
  const tex = katex.renderToString(String.raw`\sqrt{\dfrac{N_{pl}}{f_{y}}} \quad \dfrac{1}{\gamma_{M1}}`, { throwOnError: false });
  await inFrame(500, `<div class="sol-eq" style="font-size:24px">${tex}</div>`, (doc) => {
    const letters = () => [...doc.querySelectorAll('.sqrt .mord.mathnormal, .mfrac .vlist > span:first-child .mord.mathnormal')];
    const covered = () => letters().filter((el) => {
      const box = el.getBoundingClientRect();
      const top = doc.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return !top || !el.contains(top);
    }).map((el) => el.textContent);
    // Gegenprobe ohne die Regel: dann deckt das Wurzelzeichen ab
    const undo = doc.createElement('style');
    undo.textContent = '.katex .vlist > span > .hide-tail { pointer-events: auto; }';
    doc.head.append(undo);
    const before = covered();
    undo.remove();
    const after = covered();
    checks.push({ ok: before.length > 0 && !after.length && letters().length >= 4, text: `G-10: Zeichen unter √ und im Nenner erreichbar (${letters().length} Stellen; ohne die Regel abgedeckt: ${before.join(' ') || 'keine'})${after.length ? ` – abgedeckt: ${after.join(' ')}` : ''}` });
  });
  const long = katex.renderToString(String.raw`F_{4,x} = 45.00 \cdot \cos 36.87^{\circ} = 36.00\,\text{kN} \leftarrow`, { throwOnError: false });
  await inFrame(200, `<div class="sol-eq"><span class="tex-part">${long}</span><span class="tex-part">${katex.renderToString('A = 1')}</span></div>`, (doc) => {
    const eq = doc.querySelector('.sol-eq');
    const part = doc.querySelector('.tex-part');
    const undo = doc.createElement('style');
    undo.textContent = '.sol-eq .tex-part { white-space: nowrap; }';
    doc.head.append(undo);
    const before = eq.scrollWidth;
    undo.remove();
    checks.push({ ok: before > eq.clientWidth + 20 && eq.scrollWidth <= eq.clientWidth + 1 && part.getBoundingClientRect().height > 30, text: `UM-1: zu langer Wert bricht in der Zeile um (Breite ${eq.scrollWidth} von ${eq.clientWidth} px, ohne die Regel ${before} px)` });
  });
  // L-13: Schritte weit unter dem Bildschirm legt der Browser erst beim Hinscrollen aus; die Regel gilt nur am Bildschirm
  const steps = Array.from({ length: 30 }, (_, i) => `<section class="sol-step"><h3><span class="sol-num">${i + 1}</span>Schritt</h3><div class="sol-key"><p style="height:160px">Wert ${i + 1}</p></div></section>`).join('');
  await inFrame(500, `<div id="solution">${steps}</div>`, async (doc) => {
    const win = doc.defaultView;
    await new Promise((resolve) => win.requestAnimationFrame(() => win.requestAnimationFrame(resolve)));
    const all = [...doc.querySelectorAll('#solution section.sol-step')];
    const shown = (s) => s.querySelector('p').checkVisibility({ contentVisibilityAuto: true });
    const rule = [...doc.styleSheets].flatMap((sheet) => [...sheet.cssRules]).find((r) => r.media && /screen/.test(r.media.mediaText) && /#solution, #designSteps\) section\.sol-step/.test(r.cssText) && /content-visibility: auto/.test(r.cssText));
    const ok = typeof all[0].checkVisibility !== 'function' || (shown(all[0]) && !shown(all[29]));
    checks.push({ ok: ok && !!rule && win.getComputedStyle(all[0]).contentVisibility === 'auto', text: `L-13: Schritte ausserhalb des Bildschirms werden übersprungen (Schritt 1 ${shown(all[0]) ? 'gezeichnet' : 'übersprungen'}, Schritt 30 ${shown(all[29]) ? 'gezeichnet' : 'übersprungen'}), nur in @media screen` });
  });
  return checks;
}

export async function nachtragGroups() {
  const css = await cssChecks();
  return [
    { title: 'Offline-Speicher: hängendes Netz, Seite einer neueren Version, KaTeX', source: 'sw.js (LE-9, Grundbauer c51692f/be63878)', checks: await swChecks() },
    ...(css.length ? [{ title: 'Gemeinsames CSS: Wurzelzeichen, lange Werte, Schritte erst beim Hinscrollen', source: 'shared/app.css (G-10, UM-1, L-13)', checks: css }] : []),
  ];
}
