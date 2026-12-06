// Tests: Skizzen im Lösungsweg (js/solution-sketch.js). Läuft ohne DOM.
// Geprüft: Einstellung (sketchOptions), jedes Beispiel und jeder Randfall in beiden Sprachen und allen drei Stilen:
// die erwarteten Skizzen sind da, jede als <svg role="img"> mit Beschreibung samt Zahlen, ohne NaN/undefined, mit
// eindeutigen IDs (auch der Muster), Beschriftungen ohne Überdeckung und im Bild; je Skizze ein Knopf mit
// aria-expanded/aria-controls; anfangs aufgeklappt, zugeklappt [hidden] (so auch im Druck); zugeklappt bleibt zugeklappt,
// wenn der Lösungsweg neu entsteht (andere Eingabe, Stufe, Sprache, Stil); unbrauchbare Daten geben kein Bild und keinen
// Absturz. Stützmauer: Nummern der Teilflächen und Erdkörper wie in der Tabelle, jeder Teil der Momententabelle im Bild.
// Beiwerte α, β, δ der Spundwand sind frei erfundene Zahlen (keine Tabellenwerte aus einer Unterlage).
import { setLanguage, lang } from './i18n.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, clone } from './model.js';
import { computeEarthPressure } from './earth-pressure.js';
import { computeSheetPile } from './sheet-pile.js';
import { computeWall, wallEarthPressureOptions } from './retaining-wall.js';
import { renderSolution } from './solution.js';
import { SKETCH_KINDS, sketchOptions, withSketch, drawSketch, setSketchOpen, isSketchOpen } from './solution-sketch.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const BAD = /NaN|undefined|\[object|Infinity/;
const STYLES = ['simple', 'hatch', 'book', 'sepia', 'accent'];
// Deutsche Wörter in den Beschriftungen und Beschreibungen einer englischen Skizze
const GERMAN = /\b(Skizze|Mauer|Erde|Kippachse|Kern|Sohle|oben|unten|netto|Schicht|Anker|Wand|Gelände|Spannung|gleitet|Erdwiderstand|Erddruck|Ferse|Sporn|Einbindetiefe|Hebel|Länge|massgebend|eingegeben)\b|[äöüÄÖÜß]/;

const decode = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const figures = (html) => [...String(html).matchAll(/<figure class="sol-sk" id="([^"]+)" data-sk="(\w+)" data-sk-key="([^"]*)"( hidden)?>([\s\S]*?)<\/figure>/g)]
  .map((m) => ({ id: m[1], kind: m[2], key: decode(m[3]), hidden: !!m[4], svg: m[5] }));
const buttons = (html) => [...String(html).matchAll(/<button type="button" class="sol-sk-btn" aria-expanded="(true|false)" aria-controls="([^"]+)" aria-label="([^"]*)"/g)]
  .map((m) => ({ open: m[1] === 'true', id: m[2], label: decode(m[3]) }));
const svgText = (svg) => decode([...svg.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, '')).join(' '));
const ariaOf = (svg) => decode((svg.match(/aria-label="([^"]*)"/) || [])[1] || '');
const attr = (text, name) => (text.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];

// Kästchen der Beschriftungen (Breite knapp geschätzt, also eher zu klein): dürfen sich nicht überdecken und nicht
// aus dem Bild ragen. Gedrehte Schrift bleibt aussen vor.
function labelTrouble(svg) {
  const W = Number((svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/) || [])[1]);
  const boxes = [];
  for (const m of svg.matchAll(/<text([^>]*)>([\s\S]*?)<\/text>/g)) {
    if (/transform=/.test(m[1])) continue;
    const x = Number(attr(m[1], 'x'));
    const y = Number(attr(m[1], 'y'));
    const size = Number(attr(m[1], 'font-size'));
    const anchor = attr(m[1], 'text-anchor') || 'start';
    let w = 0;
    for (const p of m[2].matchAll(/<tspan([^>]*)>([^<]*)<\/tspan>|([^<]+)/g)) {
      const fs = p[1] && attr(p[1], 'font-size') ? Number(attr(p[1], 'font-size')) : size;
      w += decode(p[2] ?? p[3]).length * fs * 0.48;
    }
    const x1 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    boxes.push({ x1, x2: x1 + w, y1: y - size * 0.68, y2: y + size * 0.18, text: decode(m[2].replace(/<[^>]+>/g, '')) });
  }
  const out = boxes.find((b) => b.x1 < -1 || b.x2 > W + 1);
  if (out) return `ragt aus dem Bild: „${out.text}“`;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.x1 + 0.5 < b.x2 && b.x1 + 0.5 < a.x2 && a.y1 + 0.5 < b.y2 && b.y1 + 0.5 < a.y2) return `„${a.text}“ überdeckt „${b.text}“`;
    }
  }
  return '';
}

function prepare(model) {
  const m = sanitizeModel(clone(model));
  if (m.mode === 'sheetPile') Object.assign(m.sheetPile, { coefAlpha: 1.37, coefBeta: 0.183, coefDelta: 0.29 });
  return m;
}
function solve(model, { style = 'simple', mode = 'exam', decimals = 2, sketch } = {}) {
  const ep = model.mode === 'wall' ? computeEarthPressure(model, wallEarthPressureOptions(model)) : computeEarthPressure(model);
  const sheetPile = model.mode === 'sheetPile' ? computeSheetPile(model, ep) : null;
  const wall = model.mode === 'wall' ? computeWall(model, ep) : null;
  const html = renderSolution(model, ep, { sheetPile, wall }, { mode, decimals, sketch: sketch === undefined ? { style } : sketch });
  return { html: String(html || ''), ep, sheetPile, wall };
}
const exampleModel = (id) => prepare((EXAMPLES.find((e) => e.id === id) || EXAMPLES[0]).model);
const layer = (id, side, h, phi, c = 0, gamma = 20) => ({ id, side, h, gamma, phi, c, ME: 30 });

const EARTH = ['coef', 'layer', 'total'];
const WALL_ONLY = ['dimensions', 'bodies', 'weight', 'soilLoad', 'pressures', 'moments', 'tipping', 'sliding', 'base'];
const WALL = [...EARTH, ...WALL_ONLY];
// Randfälle: Ausgangsbeispiel, Änderung, erwartete Skizzen
export const EDGE_CASES = [
  { id: 'viele-schichten', from: 'start', expect: EARTH, patch: (m) => {
    m.H = 10.45;
    m.q = 15;
    m.gws = 2.2;
    m.layers = [layer(0, 'active', 0.6, 28), layer(1, 'active', 1.2, 32.5, 0, 19), layer(2, 'active', 0.3, 25, 5),
      layer(3, 'active', 2.5, 30), layer(4, 'active', 0.8, 22, 12, 19), layer(5, 'active', 1.5, 35, 0, 21),
      layer(6, 'active', 0.05, 27.5), layer(7, 'active', 3.5, 30, 0, 20)];
  } },
  { id: 'negative-winkel', from: 'start', expect: EARTH, patch: (m) => { m.alpha = -10; m.beta = -15; m.delta = '1/3'; } },
  { id: 'steile-winkel', from: 'start', expect: EARTH, patch: (m) => { m.alpha = 20; m.beta = 20; } },
  { id: 'zugzone', from: 'start', expect: EARTH, patch: (m) => {
    m.q = 0;
    m.layers = [layer(0, 'active', 3, 20, 25, 19), layer(1, 'active', 4, 30, 0, 20)];
  } },
  { id: 'nur-zug', from: 'start', expect: [], patch: (m) => {
    m.H = 2;
    m.q = 0;
    m.layers = [layer(0, 'active', 2, 25, 40, 19)];
  } },
  { id: 'erdwiderstand-sohle', from: 'passiv', expect: EARTH, patch: (m) => { m.pSole = 20; m.alphaP = -5; m.betaP = -10; } },
  { id: 'ruhedruck-gws', from: 'ruhedruck', expect: EARTH, patch: (m) => { m.gws = 1.5; } },
  { id: 'winzig', from: 'start', expect: EARTH, patch: (m) => { m.H = 0.3; m.q = 0; m.beta = 0; m.layers = [layer(0, 'active', 0.3, 30)]; } },
  { id: 'riesig', from: 'start', expect: EARTH, patch: (m) => {
    m.H = 60;
    m.q = 500;
    m.layers = [layer(0, 'active', 20, 30), layer(1, 'active', 40, 35, 20, 22)];
  } },
  { id: 'mauer-ohne-sporn', from: 'stuetzmauer', expect: WALL, patch: (m) => { m.wall.bL = 0; m.wall.hFL = m.wall.hFM; } },
  { id: 'mauer-ohne-ferse', from: 'stuetzmauer', expect: WALL, patch: (m) => { m.wall.bR = 0; m.wall.hFR = m.wall.hFM; } },
  { id: 'mauer-ohne-erdwiderstand', from: 'stuetzmauer', expect: [...EARTH, ...WALL_ONLY], patch: (m) => {
    m.layers = m.layers.filter((l) => l.side === 'active');
  } },
  { id: 'mauer-gws-keil', from: 'stuetzmauer', expect: WALL, patch: (m) => {
    m.gws = 2.5;
    m.beta = 15;
    m.betaP = -10;
    m.wall.terrainWedge = true;
    m.wall.axis = 'wallL';
  } },
  { id: 'mauer-kohaesion', from: 'stuetzmauer', expect: WALL, patch: (m) => {
    m.layers = [layer(0, 'active', 4, 25, 10), layer(1, 'active', 3, 27.5, 8), layer(2, 'passive', 1, 27.5, 8)];
  } },
  { id: 'mauer-schief', from: 'stuetzmauer', expect: WALL, patch: (m) => { m.alpha = 10; m.wall.bWtop = 40; m.wall.crown = 30; m.q = 0; } },
  { id: 'mauer-klein', from: 'stuetzmauer', expect: WALL, patch: (m) => {
    m.H = 0.8;
    Object.assign(m.wall, { hW: 50, bWtop: 20, bW: 20, bL: 10, bR: 40, hFL: 30, hFM: 30, hFR: 30 });
    m.layers = [layer(0, 'active', 0.8, 30), layer(1, 'active', 1, 30), layer(2, 'passive', 0.3, 30)];
  } },
  { id: 'spundwand-frei-gws', from: 'spundwand-frei', expect: ['sheetHeight', 'embedment', 'heave'], patch: (m) => { m.gws = 1; } },
  { id: 'spundwand-anker-gross', from: 'spundwand-anker', expect: ['sheetHeight', 'embedment', 'anchor'], patch: (m) => {
    m.H = 15;
    m.T = 9;
    m.q = 40;
    m.gws = null;
    m.sheetPile.u = 1.5;
    m.layers = [layer(0, 'active', 30, 32.5)];
  } },
  { id: 'spundwand-klein', from: 'spundwand-frei', expect: ['sheetHeight', 'embedment'], patch: (m) => {
    m.H = 0.5;
    m.T = 0.6;
    m.q = 0;
    m.layers = [layer(0, 'active', 1.5, 30)];
  } },
];

export function edgeModel(edge) {
  const m = clone(exampleModel(edge.from));
  edge.patch(m);
  return prepare(m);
}

// Alle Prüfungen einer Lösung: Skizzen, Knöpfe, IDs, Text
function solutionChecks(checks, tag, html, { expect = null, language = 'de', style = 'simple' } = {}) {
  const figs = figures(html);
  const btns = buttons(html);
  const kinds = new Set(figs.map((f) => f.kind));
  if (expect) {
    const missing = expect.filter((k) => !kinds.has(k));
    checks.push(check(!missing.length, `${tag}: Skizzen ${expect.join(', ') || '(keine)'} da${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}`));
  }
  checks.push(check(figs.length === (html.match(/<figure class="sol-sk/g) || []).length, `${tag}: alle ${figs.length} Skizzen lesbar`));
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  checks.push(check(new Set(ids).size === ids.length, `${tag}: IDs eindeutig (auch Muster)`));
  checks.push(check(new Set(figs.map((f) => f.key)).size === figs.length, `${tag}: Schlüssel eindeutig`));
  checks.push(check(btns.length === figs.length && figs.every((f) => btns.some((b) => b.id === f.id)), `${tag}: je Skizze ein Knopf mit aria-controls`));
  const name = language === 'en' ? 'Sketch: ' : 'Skizze: ';
  checks.push(check(btns.every((b) => b.label.startsWith(name) && b.label.length > name.length + 3), `${tag}: Knopf mit Namen „${name}…“`));
  checks.push(check(figs.every((f) => btns.find((b) => b.id === f.id).open === !f.hidden), `${tag}: aria-expanded passt zum Bild`));
  const noAria = figs.find((f) => !(/^<svg[^>]* role="img"/.test(f.svg) && ariaOf(f.svg).length > 30 && /\d/.test(ariaOf(f.svg))));
  checks.push(check(!noAria, `${tag}: role="img" mit Beschreibung samt Zahlen${noAria ? ` (fehlt: ${noAria.kind})` : ''}`));
  const bad = figs.find((f) => BAD.test(f.svg));
  checks.push(check(!bad, `${tag}: keine NaN/undefined${bad ? ` (${bad.kind})` : ''}`));
  const trouble = figs.map((f) => ({ f, t: labelTrouble(f.svg) })).find((x) => x.t);
  checks.push(check(!trouble, `${tag}: Beschriftungen lesbar${trouble ? ` (${trouble.f.kind}: ${trouble.t})` : ''}`));
  const textbook = style === 'simple' ? figs.every((f) => !/gb-textbook/.test(f.svg)) : figs.every((f) => f.svg.includes(`gb-textbook gb-style-${style}`));
  checks.push(check(textbook, `${tag}: Stil ${style} an der Wurzel`));
  if (language === 'en') {
    const german = figs.map((f) => `${svgText(f.svg)} ${ariaOf(f.svg)}`).find((t) => GERMAN.test(t));
    checks.push(check(!german, `${tag}: englisch ohne deutsche Wörter${german ? ` (${(german.match(GERMAN) || [])[0]})` : ''}`));
  }
  return figs;
}

export function testGroups() {
  const before = lang();
  const groups = [];
  const opened = [];
  const closed = [];
  const shut = (key) => { setSketchOpen(key, false); closed.push(key); };
  try {
    setLanguage('de', { store: false });
    // Einstellung
    groups.push({
      title: 'Lösungsskizze: Einstellung',
      checks: [
        check(sketchOptions(undefined).style === 'simple', 'ohne Angabe: Skizzen im Stil „einfach“'),
        check(STYLES.every((s) => sketchOptions({ style: s }).style === s && sketchOptions(s).style === s), 'Stil einfach, Schraffur, Tusche'),
        check(sketchOptions({ style: 'gibtsnicht' }).style === 'simple', 'unbekannter Stil: einfach'),
        check(sketchOptions(false) === null && sketchOptions(null) === null, 'false: keine Skizzen'),
        check(!/sol-sk/.test(solve(exampleModel('stuetzmauer'), { sketch: false }).html), 'mit false: kein Knopf und kein Bild'),
        check(SKETCH_KINDS.length === 17, 'siebzehn Arten von Skizzen'),
        // die Prüfung der Beschriftungen selbst: findet Überdeckung und Überstand
        check(/überdeckt/.test(labelTrouble('<svg viewBox="0 0 200 100"><text x="10" y="20" font-size="10">E_ah = 12.5</text><text x="30" y="24" font-size="10">z = 3.1</text></svg>')), 'Prüfung findet überdeckte Beschriftungen'),
        check(/ragt/.test(labelTrouble('<svg viewBox="0 0 200 100"><text x="190" y="20" font-size="10">E_ah = 12.5</text></svg>')), 'Prüfung findet Beschriftungen ausserhalb'),
        check(labelTrouble('<svg viewBox="0 0 200 100"><text x="10" y="20" font-size="10">E<tspan font-size="7.6" dy="2.8">ah</tspan></text><text x="10" y="40" font-size="10">z = 3.1</text></svg>') === '', 'Prüfung lässt getrennte Beschriftungen gelten'),
      ],
    });

    // Robustheit
    const step = '<section class="sol-step"><h3><span class="sol-num">4</span> Titel</h3><p>x</p></section>';
    const sk = sketchOptions();
    const robust = [
      check(withSketch(step, null, 'coef', {}) === step, 'ohne Einstellung unverändert'),
      check(withSketch(step, sk, 'coef', {}) === step, 'Beiwert ohne Teilschicht: kein Bild'),
      check(withSketch(step, sk, 'gibtsnicht', { x: 1 }) === step, 'unbekannte Art: kein Bild'),
      check(withSketch(step, sk, 'tipping', { wall: { geometry: {} } }) === step, 'Mauer ohne Körper: kein Bild'),
      check(withSketch(step, sk, 'heave', { sheet: { H: 5, T: 3, hydraulic: { needed: false } } }) === step, 'Grundbruch nicht nötig: kein Bild'),
      check(drawSketch('layer', { side: { parts: [] }, part: {} }) === '', 'Teilschicht nicht im Profil: kein Bild'),
      check(withSketch(null, sk, 'coef', {}) === null, 'kein Schritt: unverändert'),
      check(withSketch('<p>ohne Überschrift</p>', sk, 'coef', {}) === '<p>ohne Überschrift</p>', 'ohne Überschrift: unverändert'),
    ];
    for (const kind of SKETCH_KINDS) {
      let ok = true;
      for (const data of [null, {}, { wall: {} }, { sheet: {} }, { side: {}, part: {} }, { wall: { geometry: { b: NaN } } }, { sheet: { H: NaN, T: 2 } }]) {
        try {
          if (drawSketch(kind, data) !== '') ok = false;
        } catch {
          ok = false;
        }
      }
      robust.push(check(ok, `${kind}: leere oder kaputte Daten geben kein Bild und keinen Absturz`));
    }
    // Ergebnisse mit kaputten Zahlen: nie NaN im Bild, nie ein Absturz
    {
      const wallRes = solve(exampleModel('stuetzmauer'));
      const sheetRes = solve(exampleModel('spundwand-anker'));
      const spoil = (obj, path) => {
        const c = clone(obj);
        let o = c;
        for (const p of path.slice(0, -1)) o = o && o[p];
        if (o) o[path[path.length - 1]] = NaN;
        return c;
      };
      const cases = [
        ['tipping', 'wall', wallRes.wall, ['bodies', 'total', 'xs']],
        ['pressures', 'wall', wallRes.wall, ['pressures', 0, 'F']],
        ['pressures', 'wall', wallRes.wall, ['pressures', 0, 'z']],
        ['base', 'wall', wallRes.wall, ['soilPressure', 'e']],
        ['sliding', 'wall', wallRes.wall, ['sliding', 'N']],
        ['dimensions', 'wall', wallRes.wall, ['geometry', 'D']],
        ['weight', 'wall', wallRes.wall, ['bodies', 'total', 'xs']],
        ['weight', 'wall', wallRes.wall, ['bodies', 'footing', 'ys']],
        ['soilLoad', 'wall', wallRes.wall, ['earthLoads', 'total', 'G']],
        ['soilLoad', 'wall', wallRes.wall, ['earthLoads', 'faces', 0, 'xs']],
        ['surcharge', 'wall', wallRes.wall, ['surcharge', 'x']],
        ['moments', 'wall', wallRes.wall, ['moments', 'rows', 0, 'lever']],
        ['moments', 'wall', wallRes.wall, ['pressures', 0, 'F']],
        ['anchor', 'sheet', sheetRes.sheetPile, ['A']],
        ['embedment', 'sheet', sheetRes.sheetPile, ['Treq']],
        ['heave', 'sheet', sheetRes.sheetPile, ['hydraulic', 'treq']],
        ['sheetHeight', 'sheet', sheetRes.sheetPile, ['Hfict']],
      ];
      for (const [kind, key, obj, path] of cases) {
        let svg = '';
        let threw = false;
        try {
          svg = drawSketch(kind, { [key]: spoil(obj, path), model: exampleModel(key === 'wall' ? 'stuetzmauer' : 'spundwand-anker'), decimals: 2 });
        } catch {
          threw = true;
        }
        robust.push(check(!threw && !BAD.test(svg), `${kind} mit ${path.join('.')} = NaN: kein NaN, kein Absturz`));
      }
    }
    groups.push({ title: 'Lösungsskizze: unbrauchbare Daten', checks: robust });

    // Beispiele: beide Sprachen, alle Stile
    for (const language of ['de', 'en']) {
      setLanguage(language, { store: false });
      const checks = [];
      for (const example of EXAMPLES) {
        for (const style of STYLES) {
          const model = exampleModel(example.id);
          const tag = `${example.id} ${style}`;
          const { html } = solve(model, { style });
          const figs = solutionChecks(checks, tag, html, { language, style });
          checks.push(check(figs.length > 0, `${tag}: mindestens eine Skizze (${figs.length})`));
          checks.push(check(figs.every((f) => !f.hidden), `${tag}: anfangs alle aufgeklappt`));
        }
      }
      groups.push({ title: `Lösungsskizze: alle Beispiele (${language.toUpperCase()})`, checks });
    }

    // Randfälle
    setLanguage('de', { store: false });
    for (const language of ['de', 'en']) {
      setLanguage(language, { store: false });
      const checks = [];
      for (const edge of EDGE_CASES) {
        for (const style of STYLES) {
          const { html } = solve(edgeModel(edge), { style });
          solutionChecks(checks, `${edge.id} ${style}`, html, { expect: style === 'simple' ? edge.expect : null, language, style });
        }
      }
      groups.push({ title: `Lösungsskizze: Randfälle (${language.toUpperCase()})`, checks });
    }

    // Werte aus den Ergebnisobjekten in der Beschreibung
    setLanguage('de', { store: false });
    {
      const checks = [];
      const earth = solve(exampleModel('start'));
      const tot = figures(earth.html).find((f) => f.kind === 'total');
      const E = earth.ep.active.E.toFixed(2);
      const z = earth.ep.active.z.toFixed(2);
      checks.push(check(tot && ariaOf(tot.svg).includes(E) && ariaOf(tot.svg).includes(z), `Erddruck gesamt: E = ${E} und z = ${z} in der Beschreibung`));
      const wallRes = solve(exampleModel('stuetzmauer'));
      const wf = figures(wallRes.html);
      const pr = wf.find((f) => f.kind === 'pressures');
      const levers = wallRes.wall.pressures.filter((p) => Math.abs(p.F) > 1e-9).map((p) => Math.abs(p.lever).toFixed(2));
      checks.push(check(pr && levers.every((t) => ariaOf(pr.svg).includes(t)), `Erddruck-Anteile: Hebel ${levers.join(', ')} in der Beschreibung`));
      const dim = wf.find((f) => f.kind === 'dimensions');
      const b = wallRes.wall.geometry.b.toFixed(2);
      checks.push(check(dim && ariaOf(dim.svg).includes(b), `Abmessungen: Sohlbreite b = ${b} in der Beschreibung`));
      const sheet = solve(exampleModel('spundwand-anker'));
      const emb = figures(sheet.html).filter((f) => f.kind === 'embedment');
      const Tgov = sheet.sheetPile.Tgov.toFixed(2);
      checks.push(check(emb.length === 2 && ariaOf(emb[1].svg).includes(Tgov), `Einbindetiefe: T_massg = ${Tgov} in der Beschreibung`));
      // Angriffsebene aus dem Ergebnis: ein anderer Hebel ändert das Bild
      const moved = clone(wallRes.wall);
      moved.pressures = moved.pressures.map((p) => ({ ...p, z: p.z * 0.5, lever: wallRes.wall.geometry.D - p.z * 0.5 }));
      const a = drawSketch('pressures', { wall: wallRes.wall, model: exampleModel('stuetzmauer'), decimals: 2 });
      const c = drawSketch('pressures', { wall: moved, model: exampleModel('stuetzmauer'), decimals: 2 });
      checks.push(check(a && c && a !== c, 'Erddruck-Anteile folgen der Lage aus dem Ergebnis'));
      // Ebene durch das Fersenende: gestrichelte Linie bei x = Fersenende in Erddruck-Anteilen, Kippen und Gleiten;
      // ohne Ferse keine Linie. Gleiten nennt R_d ohne Sohlkohäsion „nur Reibung“.
      {
        const sloped = exampleModel('stuetzmauer');
        sloped.beta = 12;
        const res = solve(sloped);
        const plane = res.wall.pressurePlane;
        const kinds = ['pressures', 'tipping', 'sliding'];
        const dashed = (svg) => (svg.match(/<line [^>]*stroke-dasharray="4 2.5"[^>]*\/>/g) || []).filter((l) => {
          const x1 = Number(attr(l, 'x1'));
          return x1 === Number(attr(l, 'x2')) && Number(attr(l, 'y1')) > Number(attr(l, 'y2'));
        });
        const figs = figures(res.html).filter((f) => kinds.includes(f.kind));
        checks.push(check(plane && plane.heel && plane.raise > 0 && figs.length === 3 && figs.every((f) => dashed(f.svg).length === 1 && /Ebene/.test(svgText(f.svg)))
          && ariaOf(figs[0].svg).includes('Ebene durch das Fersenende'), 'Stützmauer: Ebene durch das Fersenende in Erddruck-Anteilen, Kippen und Gleiten'));
        const slide = figs.find((f) => f.kind === 'sliding');
        checks.push(check(slide && !res.wall.sliding.cohesionUsed && ariaOf(slide.svg).includes('(nur Reibung)'), 'Stützmauer Gleiten: R_d ohne Sohlkohäsion'));
        const noHeel = exampleModel('stuetzmauer');
        noHeel.wall.bR = 0;
        noHeel.wall.hFR = noHeel.wall.hFM;
        const nh = figures(solve(noHeel).html).filter((f) => kinds.includes(f.kind));
        checks.push(check(nh.length === 3 && nh.every((f) => !dashed(f.svg).length), 'Stützmauer ohne Ferse: keine Ebene eingezeichnet'));
        // Wahl „Wandrücken“: keine Ebene, Erddruck-Pfeile am Wandrücken, Gelände hinter der Mauer ohne Keil
        const backModel = clone(sloped);
        backModel.wall.pressureOn = 'back';
        const backRes = solve(backModel);
        const bf = figures(backRes.html).filter((f) => kinds.includes(f.kind));
        const backPlane = backRes.wall.pressurePlane;
        checks.push(check(backPlane && backPlane.route === 'back' && !backPlane.heel && bf.length === 3 && bf.every((f) => !dashed(f.svg).length && !/Ebene/.test(svgText(f.svg)))
          && ariaOf(bf[0].svg).includes('Wandrücken') && ariaOf(bf[1].svg).includes('am Wandrücken') && ariaOf(bf[2].svg).includes('am Wandrücken'),
        'Stützmauer, Wahl „Wandrücken“: keine Ebene in den drei Skizzen, Beschreibung nennt den Wandrücken'));
        const xs = backRes.wall.pressures.filter((p) => p.side === 'active' && p.lever >= backRes.wall.geometry.hFM).map((p) => p.x);
        checks.push(check(xs.length > 0 && xs.every((x) => Math.abs(x - backRes.wall.geometry.x.wallR) < 1e-9) && backRes.wall.earthLoads.betaActive === 0
          && drawSketch('pressures', { wall: backRes.wall, model: backModel, decimals: 2 }) !== drawSketch('pressures', { wall: res.wall, model: sloped, decimals: 2 }),
        'Stützmauer, Wahl „Wandrücken“: Anteile am Wandrücken, Skizze anders als mit der Ebene'));
      }
      groups.push({ title: 'Lösungsskizze: Zahlen aus den Ergebnissen', checks });
    }

    // Anfangs aufgeklappt; zugeklappt bleibt zugeklappt
    {
      const checks = [];
      const model = exampleModel('stuetzmauer');
      const first = figures(solve(model).html);
      checks.push(check(first.length > 0 && first.every((f) => !f.hidden), 'anfangs alle aufgeklappt'));
      const keys = ['tipping', 'layer:active:1.0', 'total:passive', 'bodies:footing', 'moments'].map((k) => first.find((f) => f.key === k)).filter(Boolean).map((f) => f.key);
      checks.push(check(keys.length === 5, `Schlüssel gefunden (${keys.join(', ')})`));
      keys.forEach(shut);
      const hiddenKeys = (html) => figures(html).filter((f) => f.hidden).map((f) => f.key).sort().join(',');
      const want = [...keys].sort().join(',');
      checks.push(check(keys.every((k) => !isSketchOpen(k)), 'Zustand gemerkt'));
      checks.push(check(hiddenKeys(solve(model).html) === want, 'nach dem Neuaufbau zu, die anderen offen'));
      const changed = clone(model);
      changed.q = 25;
      changed.wall.bR = 300;
      checks.push(check(hiddenKeys(solve(changed).html) === want, 'nach einer Änderung der Eingabe zu'));
      checks.push(check(hiddenKeys(solve(model, { mode: 'overview', decimals: 3 }).html) === want, 'in der Übersicht und mit anderen Stellen zu'));
      checks.push(check(hiddenKeys(solve(model, { style: 'accent' }).html) === want, 'nach dem Wechsel des Stils zu'));
      setLanguage('en', { store: false });
      checks.push(check(hiddenKeys(solve(model).html) === want, 'auf Englisch zu'));
      setLanguage('de', { store: false });
      const html = solve(model).html;
      const btns = buttons(html);
      checks.push(check(figures(html).every((f) => btns.find((b) => b.id === f.id).open === !keys.includes(f.key)), 'aria-expanded="false" genau an den zugeklappten'));
      // Druck: zugeklappte tragen hidden (css/solution-sketch.css blendet den Knopf aus)
      checks.push(check(figures(html).filter((f) => !f.hidden).length === figures(html).length - keys.length, 'gedruckt nur die offenen (die anderen hidden)'));
      checks.push(check(JSON.stringify(model).indexOf('sketch') < 0 && JSON.stringify(model) === JSON.stringify(exampleModel('stuetzmauer')), 'Zustand nicht im Modell'));
      setSketchOpen(keys[0], true);
      checks.push(check(!hiddenKeys(solve(model).html).split(',').includes(keys[0]), 'wieder aufgeklappt bleibt offen'));
      groups.push({ title: 'Lösungsskizze: anfangs offen, zugeklappt bleibt zu', checks });
    }

    // Stützmauer: Nummern wie in der Tabelle, jeder Teil der Momententabelle im Bild
    {
      const checks = [];
      const model = exampleModel('stuetzmauer');
      const res = solve(model);
      const steps = res.html.split('<section class="sol-step').slice(1);
      const stepOf = (key) => steps.find((t) => t.includes(`data-sk-key="${key}"`)) || '';
      const badges = (svg) => (svg.match(/class="sol-sk-no"/g) || []).length;
      const rowsNo = (t) => (t.match(/class="sol-part-no"/g) || []).length;
      for (const key of ['bodies:footing', 'bodies:wall']) {
        const t = stepOf(key);
        const fig = figures(t)[0];
        const which = key.split(':')[1];
        const body = res.wall.bodies[which];
        const n = rowsNo(t);
        checks.push(check(fig && (n === 0 || badges(fig.svg) === n), `${key}: ${badges(fig ? fig.svg : '')} Nummern im Bild, ${n} in der Tabelle`));
        checks.push(check(fig && ariaOf(fig.svg).includes(body.xs.toFixed(2)) && ariaOf(fig.svg).includes(body.ys.toFixed(2)), `${key}: Schwerpunkt ${body.xs.toFixed(2)} / ${body.ys.toFixed(2)} in der Beschreibung`));
      }
      const footing = stepOf('bodies:footing');
      checks.push(check(rowsNo(footing) >= 3, `Fundament: Tabelle mit Nummern (${rowsNo(footing)} Teilflächen)`));
      const soil = stepOf('soilLoad');
      const soilFig = figures(soil)[0];
      checks.push(check(soilFig && rowsNo(soil) === res.wall.earthLoads.faces.length && badges(soilFig.svg) === rowsNo(soil), `Erdlast: ${rowsNo(soil)} Erdkörper in Tabelle und Bild`));
      const mom = figures(stepOf('moments'))[0];
      const levers = res.wall.moments.rows.filter((r) => Math.abs(r.F) > 1e-9).map((r) => Math.abs(r.lever).toFixed(2));
      checks.push(check(mom && levers.every((t) => ariaOf(mom.svg).includes(t)), `Momente: Hebel ${levers.join(', ')} in der Beschreibung`));
      const names = ['G_{Mauer}', 'G_{Erde}', 'G_q', 'E_{ah1}', 'E_{ph1}'];
      checks.push(check(mom && ['Mauer', 'Erde', 'ah1', 'ph1'].every((t) => svgText(mom.svg).includes(t)), `Momente: Namen der Teile im Bild (${names.join(', ')})`));
      const sur = figures(stepOf('surcharge'))[0];
      checks.push(check(sur && ariaOf(sur.svg).includes(res.wall.surcharge.G.toFixed(2)) && /veränderlich|ständig/.test(ariaOf(sur.svg)), 'Auflast: G_q und Kategorie in der Beschreibung'));
      const wt = figures(stepOf('weight'))[0];
      checks.push(check(wt && ariaOf(wt.svg).includes(res.wall.bodies.total.G.toFixed(2)) && ariaOf(wt.svg).includes(res.wall.bodies.total.xs.toFixed(2)), 'Eigengewicht: G und x in der Beschreibung'));
      const noQ = clone(model);
      noQ.q = 0;
      checks.push(check(!figures(solve(noQ).html).some((f) => f.kind === 'surcharge'), 'ohne Auflast keine Skizze der Auflast'));
      groups.push({ title: 'Lösungsskizze: Stützmauer, Teile wie in den Tabellen', checks });
    }
  } finally {
    closed.forEach((key) => setSketchOpen(key, true));
    setLanguage(before, { store: false });
  }
  return groups;
}
