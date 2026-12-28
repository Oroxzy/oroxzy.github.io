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
import { KAP8 } from './kap8-table.js';
import { computeWall, wallEarthPressureOptions } from './retaining-wall.js';
import { renderSolution } from './solution.js';
import { SKETCH_KINDS, sketchOptions, withSketch, drawSketch, setSketchOpen, isSketchOpen } from './solution-sketch.js';
import { calmDetails } from './solution-ui.js';
import { fixed } from '../shared/format.js';
// Lösungswege und Skizzen von Spundwand und Stützmauer melden sich beim Laden an
import './solution-sheet.js';
import './solution-wall.js';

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
// Zusatzangaben der Verknüpfung Rechnung ↔ Skizze (<g class="sk-detail">, im Ruhezustand unsichtbar) herausnehmen
function withoutDetails(svg) {
  let out = '';
  let rest = String(svg);
  for (;;) {
    const at = rest.indexOf('<g class="sk-detail"');
    if (at < 0) return out + rest;
    out += rest.slice(0, at);
    let depth = 0;
    let i = at;
    for (;;) {
      const open = rest.indexOf('<g', i + 1);
      const close = rest.indexOf('</g>', i + 1);
      if (close < 0) return out;
      if (open >= 0 && open < close && /[\s>]/.test(rest[open + 2])) { depth += 1; i = open; } else if (depth === 0) { rest = rest.slice(close + 4); break; } else { depth -= 1; i = close; }
    }
  }
}
const skIds = (text) => [...new Set([...String(text).matchAll(/\sdata-sk="([^"]+)"/g)].flatMap((m) => decode(m[1]).split(' ')))];

// Kästchen der (nicht gedrehten) Schrift eines Stücks SVG; k: geschätzte Zeichenbreite je Schriftgrösse
// Im Browser gilt die gemessene Breite, wenn sie kleiner ist als die geschätzte (schmale Buchstaben: l, i, t)
let ruler = null;
function realWidth(text, size, weight, font) {
  if (typeof document === 'undefined') return Infinity;
  if (!ruler) ruler = document.createElement('canvas').getContext('2d');
  ruler.font = `${weight || 400} ${size}px ${font || "system-ui, -apple-system, 'Segoe UI', sans-serif"}`;
  return ruler.measureText(text.replace(/\d/g, '0')).width;
}
function textBoxes(svg, k = 0.48) {
  const font = decode(attr((String(svg).match(/<svg([^>]*)>/) || [])[1] || '', 'font-family') || '');
  const boxes = [];
  for (const m of String(svg).matchAll(/<text([^>]*)>([\s\S]*?)<\/text>/g)) {
    if (/transform=/.test(m[1])) continue;
    const x = Number(attr(m[1], 'x'));
    const y = Number(attr(m[1], 'y'));
    const size = Number(attr(m[1], 'font-size'));
    const anchor = attr(m[1], 'text-anchor') || 'start';
    let w = 0;
    for (const p of m[2].matchAll(/<tspan([^>]*)>([^<]*)<\/tspan>|([^<]+)/g)) {
      const fs = p[1] && attr(p[1], 'font-size') ? Number(attr(p[1], 'font-size')) : size;
      const text = decode(p[2] ?? p[3]);
      w += Math.min(text.length * fs * k, realWidth(text, fs, attr(m[1], 'font-weight'), font));
    }
    const x1 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    boxes.push({ x1, x2: x1 + w, y1: y - size * 0.68, y2: y + size * 0.18, text: decode(m[2].replace(/<[^>]+>/g, '')) });
  }
  return boxes;
}
const boxesHit = (a, b) => a.x1 + 0.5 < b.x2 && b.x1 + 0.5 < a.x2 && a.y1 + 0.5 < b.y2 && b.y1 + 0.5 < a.y2;

// Verknüpfte Teile einer Skizze: [{ ids, detail, svg }] (nicht geschachtelt, siehe Prüfung „nicht geschachtelt“)
function skGroups(svg) {
  const out = [];
  let depth = 0;
  let open = null;
  for (const t of String(svg).matchAll(/<g\b([^>]*)>|<\/g>/g)) {
    if (t[0] === '</g>') {
      if (open && depth === open.depth) {
        out.push({ ids: open.ids, detail: open.detail, svg: svg.slice(open.at, t.index) });
        open = null;
      }
      depth -= 1;
      continue;
    }
    depth += 1;
    const ids = attr(t[1], 'data-sk');
    if (!open && ids) open = { ids: decode(ids).split(' '), detail: /class="sk-detail"/.test(t[1]) ? attr(t[1], 'data-sk-set') || true : false, depth, at: t.index + t[0].length };
  }
  return out;
}

// Zusatzangaben (<g class="sk-detail">) erscheinen nur zusammen mit dem, was die Zeile der Rechnung hervorhebt – voll
// deckend über dem Schleier. Für jede Zeile eines Schritts (ihre Ids): Die Schrift der eingeblendeten Zusatzangaben
// überdeckt keine Schrift und keine Nummer (Kreis) der zugleich hervorgehobenen Teile und bleibt im Bild
// (Fehler 07.12.2026: „x = 0.267, y = 0.933“ lag auf dem Kreis „2“). step: HTML eines Schritts mit Skizze.
function detailTrouble(step) {
  const fig = figures(step)[0];
  if (!fig) return '';
  const size = fig.svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/) || [];
  const W = Number(size[1]);
  const H = Number(size[2]);
  const groups = skGroups(fig.svg);
  if (!groups.some((g) => g.detail)) return '';
  const rows = [...new Set([...step.replace(fig.svg, '').matchAll(/<(?!figure)[a-z0-9]+\b[^>]*\sdata-sk="([^"]+)"/g)].map((m) => decode(m[1])))];
  for (const row of rows) {
    const ids = row.split(' ');
    const hit = groups.map((g, i) => (g.ids.some((id) => ids.includes(id)) ? i : -1)).filter((i) => i >= 0);
    const on = calmDetails(hit, groups.map((g) => g.detail)).map((i) => groups[i]);
    const marks = on.flatMap((g) => [
      ...textBoxes(g.svg).map((b) => ({ ...b, g })),
      ...[...g.svg.matchAll(/<circle class="sol-sk-no"([^>]*)\/>/g)].map((m) => {
        const [cx, cy, r] = ['cx', 'cy', 'r'].map((k) => Number(attr(m[1], k)));
        return { x1: cx - r, x2: cx + r, y1: cy - r, y2: cy + r, text: 'Nummer im Kreis', g, circle: true };
      }),
    ]);
    // im Bild: mit schmal geschätzter Schrift (im Browser misst die Skizze die echte Schrift – Serifen laufen enger als
    // die Schätzung 0.48, eine Beschriftung am Rand gälte sonst als draussen)
    const outside = on.filter((g) => g.detail).flatMap((g) => textBoxes(g.svg, 0.4)).find((a) => a.x1 < -1 || a.x2 > W + 1 || a.y1 < -1 || a.y2 > H + 1);
    if (outside) return `Zeile ${row}: „${outside.text}“ ragt aus dem Bild`;
    for (const a of marks) {
      if (!a.g.detail) continue;
      const b = marks.find((o) => o !== a && boxesHit(a, o));
      if (b) return `Zeile ${row}: „${a.text}“ überdeckt „${b.text}“`;
    }
  }
  return '';
}
const stepsOf = (html) => String(html).split('<section class="sol-step').slice(1);
const detailsTrouble = (html) => stepsOf(html).map(detailTrouble).find(Boolean) || '';

function labelTrouble(full) {
  const svg = withoutDetails(full);
  const W = Number((svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/) || [])[1]);
  const boxes = textBoxes(svg);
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

const NEW_SHAPES = { crownDrop: 20, soleAngle: 8, keyX: 40, keyB: 80, keyT: 50 };
const EARTH = ['coef', 'layer', 'total'];
const WALL_ONLY = ['dimensions', 'bodies', 'weight', 'soilLoad', 'moments', 'tipping', 'sliding', 'base'];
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
  { id: 'spundwand-frei-gws', from: 'spundwand-frei', expect: ['sheetSystem', 'sheetCase', 'sheetHeight', 'sheetTable', 'embedment', 'sheetMoment', 'sheetProfile', 'heave', 'heaveDepth'], patch: (m) => { m.gws = 1; } },
  { id: 'spundwand-zwei-boeden', from: 'spundwand-anker', expect: ['sheetSystem', 'heave', 'heaveDepth'], patch: (m) => {
    m.T = 2;
    m.gws = 3;
    m.layers = [layer(0, 'active', 7, 30, 0, 18), layer(1, 'active', 8, 30, 0, 21)];
  } },
  { id: 'wasser-einbindung', from: 'passiv', expect: [...EARTH, 'water', 'polygon', 'ratio'], patch: (m) => { m.gws = 1.5; } },
  { id: 'krafteck-flach', from: 'start', expect: [...EARTH, 'polygon'], patch: (m) => { m.delta = '1/3'; m.gws = 0.2; m.layers = [layer(0, 'active', m.H, 22)]; } },
  { id: 'spundwand-anker-gross', from: 'spundwand-anker', expect: ['sheetSystem', 'sheetCase', 'sheetHeight', 'sheetTable', 'embedment', 'sheetMoment', 'anchor', 'sheetProfile'], patch: (m) => {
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
    m.q = 10;
    m.layers = [layer(0, 'active', 1.5, 30)];
  } },
  // H′ = 0 (kleine Höhe ohne Auflast): keine Bemessung, also auch keine Skizze der Einbindetiefe (Prüfrunde 19.12.2026)
  { id: 'spundwand-null', from: 'spundwand-frei', expect: ['sheetHeight'], never: ['embedment', 'sheetMoment', 'sheetProfile'], patch: (m) => {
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
  const covered = detailsTrouble(html);
  checks.push(check(!covered, `${tag}: Zusatzangaben beim Hervorheben frei (überdecken nichts Hervorgehobenes, im Bild)${covered ? ` – ${covered}` : ''}`));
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
    // Abnahme 24.12.2026: In einer dünnen Schicht lief die Teilungslinie Rechteck/Dreieck durch „E_ah2 = 25.10“
    {
      const checks = [];
      for (const id of ['stuetzmauer', 'stuetzmauer-sohle-nocke', 'stuetzmauer-boeschung']) for (const style of STYLES) {
        const { html } = solve(exampleModel(id), { style });
        const step = (html.split('<section ').find((s) => /Erddruck, Schicht 2/.test(s)) || '');
        const svg = (step.match(/<svg class="gb-sketch[\s\S]*?<\/svg>/) || [''])[0];
        const texts = [...svg.matchAll(/<text([^>]*)>([\s\S]*?)<\/text>/g)].map((t) => ({ y: Number(attr(t[1], 'y')), text: decode(t[2].replace(/<[^>]+>/g, '')) }));
        const force = texts.find((t) => /^Eah2 = /.test(t.text));
        const bottom = Math.max(...texts.filter((t) => /^z = /.test(t.text)).map((t) => t.y));
        checks.push(check(force && force.y > bottom + 4, `${id}, ${style}: E_ah2 steht unter der Druckfläche der dünnen Schicht`));
      }
      groups.push({ title: 'Lösungsskizze: Kraft in dünner Schicht', checks });
    }
    // Einstellung
    groups.push({
      title: 'Lösungsskizze: Einstellung',
      checks: [
        check(sketchOptions(undefined).style === 'simple', 'ohne Angabe: Skizzen im Stil „einfach“'),
        check(STYLES.every((s) => sketchOptions({ style: s }).style === s && sketchOptions(s).style === s), 'Stil einfach, Schraffur, Tusche'),
        check(sketchOptions({ style: 'gibtsnicht' }).style === 'simple', 'unbekannter Stil: einfach'),
        check(sketchOptions(false) === null && sketchOptions(null) === null, 'false: keine Skizzen'),
        check(!/sol-sk/.test(solve(exampleModel('stuetzmauer'), { sketch: false }).html), 'mit false: kein Knopf und kein Bild'),
        check(SKETCH_KINDS.length >= 26 && ['water', 'polygon', 'ratio', 'sheetSystem', 'sheetCase', 'sheetTable', 'sheetMoment', 'sheetProfile', 'heaveDepth'].every((k) => SKETCH_KINDS.includes(k)) && new Set(SKETCH_KINDS).size === SKETCH_KINDS.length,
          'Arten von Skizzen: die siebzehn alten und die neuen (Wasserdruck, Krafteck, Nachweis, Spundwand System/Fälle/Tabelle/Moment/Profil/t_hyd)'),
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
        ['moments', 'wall', wallRes.wall, ['pressures', 0, 'z']],
        ['moments', 'wall', wallRes.wall, ['pressures', 0, 'hPressure']],
        ['tipping', 'wall', wallRes.wall, ['tipping', 'MstabDesign']],
        ['settlement', 'wall', wallRes.wall, ['settlement', 'p']],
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
        ['sheetSystem', 'sheet', sheetRes.sheetPile, ['gws']],
        ['sheetSystem', 'sheet', sheetRes.sheetPile, ['phi']],
        ['sheetCase', 'sheet', sheetRes.sheetPile, ['gws']],
        ['sheetCase', 'sheet', sheetRes.sheetPile, ['case']],
        ['sheetTable', 'sheet', sheetRes.sheetPile, ['phi']],
        ['sheetTable', 'sheet', sheetRes.sheetPile, ['coef', 'alpha']],
        ['sheetMoment', 'sheet', sheetRes.sheetPile, ['M']],
        ['sheetMoment', 'sheet', sheetRes.sheetPile, ['anchorDepth']],
        ['sheetProfile', 'sheet', sheetRes.sheetPile, ['W', 'S240']],
        ['heaveDepth', 'sheet', sheetRes.sheetPile, ['hydraulic', 'Greq']],
        ['heaveDepth', 'sheet', sheetRes.sheetPile, ['hydraulic', 'treq']],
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
    // Erddruck: Wasserdruck, Krafteck, Nachweis mit kaputten Zahlen
    {
      const wet = solve(exampleModel('kohaesion-gws'));
      const pas = solve(exampleModel('passiv'));
      const spoilEp = (ep, path) => {
        const c = clone(ep);
        let o = c;
        for (const p of path.slice(0, -1)) o = o && o[p];
        if (o) o[path[path.length - 1]] = NaN;
        return c;
      };
      const tries = [
        ['water', { ep: spoilEp(wet.ep, ['water', 'E']), decimals: 2 }],
        ['water', { ep: spoilEp(wet.ep, ['water', 'parts', 0, 'eBottom']), decimals: 2 }],
        ['water', { ep: spoilEp(wet.ep, ['water', 'hw']), decimals: 2 }],
        ['polygon', { kind: 'active', poly: spoilEp(wet.ep, ['polygon', 'active', 'Ev']).polygon.active, decimals: 2 }],
        ['polygon', { kind: 'active', poly: spoilEp(wet.ep, ['polygon', 'active', 'Ehw']).polygon.active, decimals: 2 }],
        ['polygon', { kind: 'active', poly: spoilEp(wet.ep, ['polygon', 'active', 'theta']).polygon.active, decimals: 2 }],
        ['ratio', { ep: spoilEp(pas.ep, ['ratio', 'Eph']), decimals: 2 }],
        ['ratio', { ep: spoilEp(pas.ep, ['ratio', 'required']), decimals: 2 }],
      ];
      for (const [kind, data] of tries) {
        let svg = '';
        let threw = false;
        try { svg = drawSketch(kind, data); } catch { threw = true; }
        robust.push(check(!threw && !BAD.test(svg), `${kind} mit einer kaputten Zahl: kein NaN, kein Absturz`));
      }
      robust.push(check(drawSketch('water', { ep: wet.ep, decimals: 2 }).length > 500 && drawSketch('ratio', { ep: pas.ep, decimals: 2 }).length > 300 && drawSketch('polygon', { kind: 'active', poly: wet.ep.polygon.active, decimals: 2 }).length > 500,
        'Wasserdruck, Krafteck und Nachweis zeichnen mit gültigen Daten'));
    }
    groups.push({ title: 'Lösungsskizze: unbrauchbare Daten', checks: robust });

    // Beispiele: beide Sprachen, alle Stile
    for (const language of ['de', 'en']) {
      setLanguage(language, { store: false });
      const checks = [];
      for (const example of EXAMPLES.filter((e) => !['slope', 'footing'].includes(e.model.mode))) {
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
          if (edge.never && style === 'simple') {
            const extra = figures(html).map((f) => f.kind).filter((kind) => edge.never.includes(kind));
            checks.push(check(!extra.length, `${edge.id}: keine Skizze ${edge.never.join(', ')}${extra.length ? ` – da: ${extra.join(', ')}` : ''}`));
          }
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
      const pr = wf.find((f) => f.kind === 'moments');
      const levers = wallRes.wall.pressures.filter((p) => Math.abs(p.F) > 1e-9).map((p) => Math.abs(p.lever).toFixed(3));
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
      const a = drawSketch('moments', { wall: wallRes.wall, model: exampleModel('stuetzmauer'), decimals: 2 });
      const c = drawSketch('moments', { wall: moved, model: exampleModel('stuetzmauer'), decimals: 2 });
      checks.push(check(a && c && a !== c, 'Erddruck-Anteile folgen der Lage aus dem Ergebnis'));
      // Ebene durch das Fersenende: gestrichelte Linie bei x = Fersenende in Erddruck-Anteilen, Kippen und Gleiten;
      // ohne Ferse keine Linie. Gleiten nennt R_d ohne Sohlkohäsion „nur Reibung“.
      {
        const sloped = exampleModel('stuetzmauer');
        sloped.beta = 12;
        const res = solve(sloped);
        const plane = res.wall.pressurePlane;
        const kinds = ['moments', 'tipping', 'sliding'];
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
          && drawSketch('moments', { wall: backRes.wall, model: backModel, decimals: 2 }) !== drawSketch('moments', { wall: res.wall, model: sloped, decimals: 2 }),
        'Stützmauer, Wahl „Wandrücken“: Anteile am Wandrücken, Skizze anders als mit der Ebene'));
      }
      groups.push({ title: 'Lösungsskizze: Zahlen aus den Ergebnissen', checks });
    }

    // Stützmauer: Verknüpfung Rechnung ↔ Skizze (data-sk) und die neuen Bilder
    {
      const checks = [];
      const LEAN = { pressureOn: 'back', bL: 90, bW: 150, bWtop: 60, bR: 40 };
      const OVERHANG = { hW: 400, hFL: 50, hFM: 50, hFR: 50, bL: 60, bW: 140, bWtop: 40, bR: 60 };
      const OVER = [[1.4, 19, 32], [1.6, 20, 30], [9, 21, 34]].map(([h, gamma, phi], id) => ({ id, side: 'active', h, gamma, phi, c: 0, ME: 30 }));
      const variants = [
        ['Beispiel', () => {}],
        ['Grundwasser, Kohäsion, Gelände 10°', (m) => { m.gws = 3; m.beta = 10; m.layers[0].c = 5; m.wall.crown = 30; }],
        ['klaffende Fuge mit Setzung', (m) => { m.wall.bR = 120; m.wall.bL = 20; m.wall.influenceDepth = 4; m.wall.Js = 0.8; }],
        ['Setzung', (m) => { m.wall.influenceDepth = 3; m.wall.Js = 0.8; }],
        ['Kippachse Ferse aussen', (m) => { m.wall.axis = 'heelR'; }],
        ['Wandrücken', (m) => { m.beta = 12; m.wall.pressureOn = 'back'; }],
        ['ohne Ferse', (m) => { m.wall.bR = 0; m.wall.bL = 200; }],
        ['ständige Auflast', (m) => { m.qCategory = 'G'; }],
        ['schräge Krone', (m) => { m.wall.crownDrop = 20; }],
        ['geneigte Sohle', (m) => { Object.assign(m.wall, { soleAngle: 8, influenceDepth: 3, Js: 0.8 }); }],
        ['Schubnocke', (m) => { Object.assign(m.wall, { keyX: 0, keyB: 60, keyT: 40 }); }],
        ['alle neuen Formen', (m) => { Object.assign(m.wall, NEW_SHAPES); }],
        ['alle neuen Formen, Wandneigung und Grundwasser', (m) => { Object.assign(m.wall, NEW_SHAPES); m.alpha = 10; m.gws = 2; }],
        ['alle neuen Formen, Kippachse Ferse', (m) => { Object.assign(m.wall, NEW_SHAPES, { axis: 'heelR' }); }],
        // Entscheide vom 08.12.2026: Sohlwasserdruck (auch Wasser vorn über der Sohle), tiefere Fuge (massgebend in einer
        // weichen Schicht knapp unter der Sohle), Nocke mit geneigter Sohle und Wasser
        ['Grundwasser vorn über der Sohle', (m) => { m.gws = 4.5; }],
        ['Schubnocke, tiefere Fuge massgebend', (m) => {
          Object.assign(m.wall, { keyX: 300, keyB: 40, keyT: 30 });
          m.layers.splice(0, 2, { id: 0, side: 'active', h: 5, gamma: 20, phi: 30, c: 0, ME: 30 }, { id: 1, side: 'active', h: 0.05, gamma: 20, phi: 32.5, c: 0, ME: 40 },
            { id: 3, side: 'active', h: 10, gamma: 20, phi: 10, c: 0, ME: 40 });
        }],
        ['Schubnocke, geneigte Sohle und Grundwasser', (m) => { Object.assign(m.wall, { soleAngle: 6, keyX: 200, keyB: 60, keyT: 40 }); m.gws = 2.5; }],
        // Entscheide 28.12.2026: E_av hebt die Mauer an (eigener Schritt mit Skizze)
        ['anhebender Erddruck', (m) => { Object.assign(m, { alpha: 14, delta: '0' }); Object.assign(m.wall, LEAN); }],
        ['anhebender Erddruck, Grundwasser, Kippachse Wand links', (m) => { Object.assign(m, { alpha: 14, delta: '1/3', gws: 2 }); Object.assign(m.wall, LEAN, { axis: 'wallL' }); }],
        ['anhebender Erddruck, ohne Ferse', (m) => { Object.assign(m, { alpha: 20, delta: '0' }); Object.assign(m.wall, LEAN, { bR: 0 }); }],
        ['Überhang mit Ferse', (m) => { m.layers.splice(0, m.layers.length, ...OVER); Object.assign(m, { H: 4, alpha: 16, delta: '0', gws: 2.4 }); Object.assign(m.wall, LEAN, OVERHANG); }],
        ['Überhang ohne Ferse, Gelände 8°', (m) => { m.layers.splice(0, m.layers.length, ...OVER); Object.assign(m, { H: 4, alpha: 16, beta: 8, delta: '0', gws: 2.4 }); Object.assign(m.wall, LEAN, OVERHANG, { bR: 0, pressureOn: 'heel' }); }],
      ];
      const runs = {};
      for (const [name, change] of variants) {
        const model = exampleModel('stuetzmauer');
        change(model);
        const res = solve(prepare(model), { mode: 'explain' });
        runs[name] = res;
        const steps = res.html.split(/(?=<section class="sol-step)/).slice(1);
        const missing = [];
        const nested = [];
        const noPartner = [];
        let linked = 0;
        for (const st of steps) {
          const title = decode((st.match(/<span class="sol-num">\d+<\/span>([^<]*)/) || ['', ''])[1]);
          const fig = figures(st)[0];
          const calc = st.replace(/<figure[\s\S]*?<\/figure>/g, '');
          const ids = skIds(calc);
          if (!ids.length) continue;
          linked += 1;
          const inSvg = fig ? skIds(fig.svg) : [];
          const lost = ids.filter((id) => !inSvg.includes(id));
          if (lost.length) missing.push(title + ': ' + lost.join(' '));
          // in der SVG nie ein [data-sk] in einem anderen
          const nestedIn = (text, tag) => {
            let hits = 0;
            const open = [];
            for (const t of text.matchAll(new RegExp('<' + tag + '(\\s[^>]*)?>|</' + tag + '>', 'g'))) {
              if (t[0][1] === '/') { open.pop(); continue; }
              const own = /\sdata-sk="/.test(t[1] || '');
              if (own && open.some(Boolean)) hits += 1;
              open.push(own);
            }
            return hits;
          };
          if (fig && nestedIn(fig.svg, 'g')) nested.push(title);
          if (nestedIn(calc, 'div') || /<tr[^>]* data-sk=[^>]*>(?:(?!<\/tr>)[\s\S])*? data-sk=/.test(calc)) nested.push(title + ' (Rechnung)');
          // jede Zeile einer Tabelle (ohne Summenzeile) hat einen Partner in der Skizze
          for (const row of calc.matchAll(/<tr(\s[^>]*)?>\s*<td/g)) {
            const attrs = row[1] || '';
            if (/class="[^"]*\bsum\b/.test(attrs)) continue;
            const id = (attrs.match(/\sdata-sk="([^"]+)"/) || [])[1];
            if (!id || !id.split(' ').every((x) => inSvg.includes(x))) noPartner.push(title + ': ' + (id || 'Zeile ohne data-sk'));
          }
        }
        checks.push(check(linked >= 9 && !missing.length, name + ': jede Id der Rechnung steht auch in der Skizze des Schritts (' + linked + ' Schritte)' + (missing.length ? ' – fehlt: ' + missing.slice(0, 3).join('; ') : '')));
        checks.push(check(!noPartner.length, name + ': jede Tabellenzeile hat einen Partner in der Skizze' + (noPartner.length ? ' – ' + noPartner.slice(0, 3).join('; ') : '')));
        checks.push(check(!nested.length, name + ': data-sk nicht ineinander geschachtelt' + (nested.length ? ' – ' + nested.join('; ') : '')));
      }
      const figOf = (name, kind) => figures(runs[name].html).find((f) => f.kind === kind);
      // Zusatzangaben nur in <g class="sk-detail">: Hebel der Druckanteile dreistellig
      const mom = figOf('Beispiel', 'moments');
      const details = mom ? [...mom.svg.matchAll(/<g class="sk-detail" data-sk="(E_[^"]+)">/g)].map((m) => m[1]) : [];
      const visible = mom ? withoutDetails(mom.svg) : '';
      const pressureCount = runs.Beispiel.wall.pressures.filter((p) => Math.abs(p.F) > 1e-9).length;
      checks.push(check(mom && details.length === pressureCount && !/h = \d/.test(svgText(visible)) && /h = \d+\.\d{3}/.test(svgText(mom.svg)),
        'Momente: je Druckanteil eine Zusatzgruppe mit dem Hebel h (drei Stellen), im Ruhezustand nicht im Bild (' + details.length + ')'));
      checks.push(check(mom && svgText(visible).includes('↻ haltend') && svgText(visible).includes('↺ kippend') && /aMauer = \d+\.\d{3}/.test(svgText(visible)),
        'Momente: Legende ↻ haltend / ↺ kippend, Hebel der Gewichte dreistellig'));
      // Drehpfeile um die Kippachse: zwei Bögen (einer je Drehsinn)
      checks.push(check(mom && (mom.svg.match(/<path d="M[\d.,-]+A[\d.]+,[\d.]+ 0 0 1 /g) || []).length >= 1 && (mom.svg.match(/<path d="M[\d.,-]+A[\d.]+,[\d.]+ 0 0 0 /g) || []).length >= 1,
        'Momente: Drehpfeile in beiden Richtungen um die Kippachse'));
      // Kippen als Momentenwaage: Bemessungsmomente, Urteil; bei Achse hinten liegen die Gewichte auf der kippenden Seite
      const tip = figOf('Beispiel', 'tipping');
      const t = runs.Beispiel.wall.tipping;
      checks.push(check(tip && svgText(tip.svg).includes('hält ↻') && svgText(tip.svg).includes('kippt ↺') && svgText(tip.svg).includes(t.MstabDesign.toFixed(2)) && svgText(tip.svg).includes(t.MdriveDesign.toFixed(2)) && svgText(tip.svg).includes('✓'),
        'Kippen: Momentenwaage mit M_stb,d, M_dst,d und Urteil'));
      // Zusatzangabe eines Teils (alle Zeilen), bis zur nächsten Gruppe mit data-sk
      const detailOf = (svg, id) => (svg.split(/(?=<g (?:class="sk-detail" )?data-sk=)/).find((g) => g.startsWith(`<g class="sk-detail" data-sk="${id}"`)) || '');
      // Faktoren mit 3 und 4 Stellen (A36R): so gezeigt, wie sie eingegeben sind, und „=“/„≈“ mit den gezeigten Zahlen gerechnet
      for (const [wallPatch, decimals, stab, drive] of [[{ gammaStab: 0.955 }, 2, '0.955 · ', '1.35 · '], [{ gammaStab: 0.955 }, 0, '0.955 · ', '1.35 · '], [{ gammaStab: 0.9333, gammaE: 1.355 }, 2, '0.9333 · ', '1.355 · '], [{}, 2, '0.9 · ', '1.35 · ']]) {
        const model = exampleModel('stuetzmauer');
        Object.assign(model.wall, wallPatch);
        const wall = solve(model, { mode: 'explain' }).wall;
        const svg = drawSketch('tipping', { wall, model, decimals });
        // Zusatz „= 0.955 · 991.40“ neben „M_stb,d = 946.79“: dieselben Zahlen nachgerechnet
        const parts = [['M_stb', 'MstabDesign', stab], ['M_dst', 'MdriveDesign', drive]].map(([id, key, first]) => {
          const text = svgText(detailOf(svg, id));
          const sum = text.slice(1).split('+').reduce((s2, p) => s2 + p.split('·').reduce((q, x) => q * Number(x.replace('−', '-').replace(/[()\s]/g, '')), 1), 0);
          return { text, ok: text.slice(2).startsWith(first) && text[0] === (fixed(sum, decimals) === fixed(wall.tipping[key], decimals) ? '=' : '≈') };
        });
        checks.push(check(parts.every((p) => p.ok) && ariaOf(svg).includes(`(${stab}`) && ariaOf(svg).includes(`(${drive}`), `Kippen, Faktoren ${JSON.stringify(wallPatch)}, ${decimals} Stellen: ${parts.map((p) => p.text).join(' | ')}`));
      }
      // Erdwiderstand höchstens der Schub von hinten (Entscheid 26.12.2026): f_ph statt 0.7, mit den Stellen des Lösungswegs
      for (const decimals of [0, 2, 3]) {
        const model = exampleModel('stuetzmauer');
        const layer = (side, h, phi) => ({ ...model.layers[0], side, h, gamma: 19, phi, c: 0 });
        Object.assign(model, { H: 1.5, q: 5, qCategory: 'Q1', gws: null, layers: [layer('active', 5, 30), layer('passive', 3, 34)] });
        Object.assign(model.wall, { hW: 200, bW: 40, bWtop: 40, bL: 40, bR: 120, hFL: 50, hFM: 50, hFR: 50 });
        const wall = solve(model, { mode: 'explain' }).wall;
        const svg = drawSketch('tipping', { wall, model, decimals });
        const f = (wall.sliding.passiveK || { factor: 0 }).factor.toFixed(Math.max(3, decimals + 2));
        const text = svgText(detailOf(svg, 'M_stb'));
        checks.push(check(Number(f) < 0.7 && text.includes(`+ ${f} · `) && !text.includes('0.7 ·') && svgText(svg).includes('Eph × fph') && ariaOf(svg).includes(`${f} · `), `Kippen, Erdwiderstand begrenzt, ${decimals} Stellen: ${text}`));
      }
      // tiefe Nocke, ΣM_p < 0: f_ph aus dem Schub mit Lastfaktoren, dieselbe Zahl wie im Lösungsweg (dritter Entscheid 26.12.2026)
      {
        const model = exampleModel('stuetzmauer');
        const layer = (side, h, phi) => ({ ...model.layers[0], side, h, gamma: 20, phi, c: 0 });
        Object.assign(model, { H: 3, q: 0, gws: null, layers: [layer('active', 8, 30), layer('passive', 6, 34)] });
        Object.assign(model.wall, { hW: 300, bW: 50, bWtop: 50, bL: 60, bR: 140, hFL: 50, hFM: 50, hFR: 50, keyX: 60, keyB: 40, keyT: 150 });
        const wall = solve(model, { mode: 'explain' }).wall;
        const [t, soft] = [wall.tipping, wall.sliding.passiveK.factor];
        const text = svgText(detailOf(drawSketch('tipping', { wall, model, decimals: 2 }), 'M_stb'));
        checks.push(check(t.passiveRaw < 0 && Math.abs(t.gammaPassive / soft - 1.35) < 1e-9 && text.includes(`+ ${t.gammaPassive.toFixed(4)} · (`), `Kippen, tiefe Nocke: f_ph mit Lastfaktoren: ${text}`));
        // schwacher Boden vorn, hohe Mauer: Er zählt ganz, Faktor 1.0 wie im Lösungsweg statt 0.7 (vierter Entscheid)
        Object.assign(model, { H: 4.5, layers: [layer('active', 9, 30), layer('passive', 7, 15)] });
        model.wall.hW = 450;
        const high = solve(model, { mode: 'explain' }).wall;
        const svg = drawSketch('tipping', { wall: high, model, decimals: 2 });
        const whole = svgText(detailOf(svg, 'M_stb'));
        checks.push(check(high.tipping.passiveRaw < 0 && high.tipping.gammaPassive === 1 && whole.includes('+ 1.0 · (') && svgText(svg).includes('Eph × 1.0'), `Kippen, tiefe Nocke, hohe Mauer: Erdwiderstand ganz: ${whole}`));
      }
      // schmales Handy und langer Faktor: Die Reihe steht ganz da, nötigenfalls auf zwei Zeilen, im Bild und frei vom Urteil
      for (const [gammaE, room, lines] of [[1.355, 278, 2], [1.355, 0, 1], [1.355555, 278, 2], [1.355555, 300, 2]]) {
        const model = exampleModel('stuetzmauer');
        Object.assign(model, { H: 6, gws: 3, q: 40 });
        model.wall.gammaE = gammaE;
        const wall = solve(model, { mode: 'explain' }).wall;
        const svg = drawSketch('tipping', { wall, model, decimals: 2 }, { room });
        const part = detailOf(svg, 'M_dst');
        const ys = [...part.matchAll(/<text[^>]*? y="([\d.]+)"/g)].map((m) => Number(m[1]));
        const verdict = svg.slice(svg.indexOf('<g data-sk="F_K"'));
        const top = Number((verdict.match(/<rect[^>]*? y="([\d.]+)"/) || [])[1]);
        const bottom = top + Number((verdict.match(/<rect[^>]*? height="([\d.]+)"/) || [])[1]);
        const high = Number((svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/) || [])[1]);
        const w = wall.tipping;
        const want = `${gammaE} · ${fixed(w.earthNetRaw, 2)} + 1.5 · ${fixed(w.surchargeNetRaw, 2)} + 1.05 · ${fixed(w.waterNetRaw, 2)}`;
        // lines: mit den geschätzten Schriftbreiten ohne DOM; im Browser misst das Bild die Schrift und braucht oft weniger Zeilen
        const fits = typeof document === 'undefined' ? ys.length === lines : ys.length >= 1 && ys.length <= lines;
        checks.push(check(svgText(part).slice(2) === want && fits && Math.max(...ys) + 3 <= top && bottom <= high,
          `Kippen, γ_E = ${gammaE}, Rahmen ${room || 'Bildschirm'}: Reihe ganz da auf ${ys.length} Zeile(n) (${svgText(part)}), über dem Urteil`));
      }
      const group = (svg, id) => {
        const at = svg.indexOf('<g data-sk="' + id + '">');
        return at < 0 ? '' : svg.slice(at, svg.indexOf('<g data-sk=', at + 5) < 0 ? undefined : svg.indexOf('<g data-sk=', at + 5));
      };
      const tipHeel = figOf('Kippachse Ferse aussen', 'tipping');
      checks.push(check(tip && tipHeel && svgText(group(tip.svg, 'M_stb')).includes('GMauer') && !svgText(group(tip.svg, 'M_dst')).includes('GMauer')
        && svgText(group(tipHeel.svg, 'M_dst')).includes('GMauer') && svgText(tipHeel.svg).includes('✗'), 'Kippen, Achse hinten: Gewichte auf der kippenden Seite, Urteil ✗'));
      // Gleiten: Paar des Nachweises
      const slide = figOf('Beispiel', 'sliding');
      const s = runs.Beispiel.wall.sliding;
      checks.push(check(slide && svgText(slide.svg).includes('Hd = ' + s.denominator.toFixed(2)) && svgText(slide.svg).includes('Rd = ' + s.numerator.toFixed(2)) && svgText(slide.svg).includes('Eph × 0.7') && svgText(slide.svg).includes('FG = Rd / Hd'),
        'Gleiten: R_d gegen H_d, E_ph × 0.7, F_G = R_d / H_d'));
      // Sohldruck: im Kern x_R, σ_m, b/6; klaffend a_R, b_Druck = 3·a_R dreistellig, N_S beschriftet
      const base = figOf('Beispiel', 'base');
      const sp = runs.Beispiel.wall.soilPressure;
      checks.push(check(base && svgText(withoutDetails(base.svg)).includes('xR = ' + sp.xR.toFixed(3)) && svgText(base.svg).includes('σm = NS / b = ' + sp.sigmaMean.toFixed(2)) && svgText(base.svg).includes('b/2'),
        'Sohldruck: x_R, b/2 und σ_m im Bild'));
      const gapFig = figOf('klaffende Fuge mit Setzung', 'base');
      const gp = runs['klaffende Fuge mit Setzung'].wall.soilPressure;
      const gapText = gapFig ? svgText(withoutDetails(gapFig.svg)) : '';
      checks.push(check(gp.gaping && gapText.includes('NS = ' + gp.N.toFixed(2)) && gapText.includes('aR = ' + gp.a.toFixed(3)) && gapText.includes('bDruck = 3·aR = ' + gp.bContact.toFixed(3)) && gapText.includes('Fuge klafft'),
        'Sohldruck, klaffende Fuge: N_S, a_R und b_Druck = 3·a_R (drei Stellen), „Fuge klafft“'));
      // Setzung: neues Bild mit Einflusstiefe, Schichten und s
      const setFig = figOf('Setzung', 'settlement');
      const set = runs.Setzung.wall.settlement;
      checks.push(check(setFig && svgText(setFig.svg).includes('ts = ' + set.influenceDepth.toFixed(2)) && svgText(setFig.svg).includes('s = ' + set.sCm.toFixed(2) + ' cm') && svgText(setFig.svg).includes('p = ' + set.p.toFixed(2))
        && set.layers.every((l) => skIds(setFig.svg).includes('layer' + l.nr)), 'Setzung: Skizze mit Einflusstiefe, Sohldruck, Schichten und s'));
      checks.push(check(!figOf('Beispiel', 'settlement'), 'Setzung: ohne Setzungsangaben kein Bild'));
      // Abmessungen: Ebene ausgeschrieben, Δh bei geneigtem Gelände; Wandrücken ohne Ebene
      const dimB = figOf('Grundwasser, Kohäsion, Gelände 10°', 'dimensions');
      const raise = runs['Grundwasser, Kohäsion, Gelände 10°'].wall.pressurePlane.raise;
      checks.push(check(dimB && svgText(dimB.svg).includes('Ebene durch das Fersenende') && svgText(dimB.svg).includes('Δh = ' + raise.toFixed(2)) && svgText(dimB.svg).includes('bβ = ') && !svgText(dimB.svg).includes('b′'),
        'Abmessungen, Gelände geneigt: Ebene durch das Fersenende, Δh und b_β (b′ ist nur die Sohlenlänge)'));
      checks.push(check(dimB && /stroke-dasharray="6 2"/.test(dimB.svg), 'Abmessungen: Grundwasserspiegel als Linie'));
      const dimBack = figOf('Wandrücken', 'dimensions');
      checks.push(check(dimBack && svgText(dimBack.svg).includes('Wandrücken') && !svgText(dimBack.svg).includes('Ebene'), 'Abmessungen, Wahl „Wandrücken“: Wandrücken statt Ebene'));
      // ohne Ferse: Boden hinter der Wand (beide aktiven Schichten bis unter die Sohle sichtbar)
      // Entscheide 28.12.2026: eigene Skizze zum anhebenden Erddruck, Pfeil E_av auch beim Kippen; bei üblichen Mauern nichts davon
      {
        const text = (f) => (f ? f.svg.replace(/<tspan[^>]*>|<\/tspan>/g, '').replace(/<[^>]+>/g, '|') : '');
        const [up, tip, wet, wetTip] = [['anhebender Erddruck', 'upliftEav'], ['anhebender Erddruck', 'tipping'], ['anhebender Erddruck, Grundwasser, Kippachse Wand links', 'upliftEav'], ['anhebender Erddruck, Grundwasser, Kippachse Wand links', 'tipping']].map(([n, k]) => figOf(n, k));
        checks.push(check(up && /E_?av = [−-]\d/.test(text(up)) && /x_?av = \d/.test(text(up)) && !/x_?av − x_?K/.test(text(up)), 'Anhebender Erddruck: Skizze mit E_av und x_av ab der Kippachse'));
        checks.push(check(wet && /E_?av,ges = [−-]\d/.test(text(wet)) && /x_?av − x_?K = /.test(text(wet)), 'Anhebender Erddruck mit Wasser: E_av,ges, Kippachse an der Wand mit x_av − x_K'));
        const share = (name) => runs[name].wall.tipping.lift.design.toFixed(2);
        checks.push(check(tip && wetTip && skIds(tip.svg).includes('E_av') && /\|E_?av\|/.test(text(tip)) && text(tip).includes(` + ${share('anhebender Erddruck')}`)
          && /\|E_?av,ges\|/.test(text(wetTip)) && text(wetTip).includes(share('anhebender Erddruck, Grundwasser, Kippachse Wand links')), `Kippen mit anhebendem Erddruck: Pfeil E_av und Summand M_av,d = ${share('anhebender Erddruck')}`));
        // Boden hinter der überhängenden Wand: rechts der schrägen Rückseite, bis über die Krone hinaus sichtbar (er lag unter der Wand)
        const behind = (f) => {
          const polys = (cls) => [...f.svg.matchAll(/<polygon class="([^"]*)" points="([^"]+)"/g)].filter((m) => new RegExp(`(^| )(${cls})( |$)`).test(m[1])).map((m) => m[2].trim().split(/\s+/).map((p) => p.split(',').map(Number)));
          const top = (list) => Math.min(...list.map((p) => p[1]));
          const back = polys('gb-concrete').sort((a, b) => top(a) - top(b))[0]; // Wand: das höchste Vieleck
          const [yTop, yLow] = [top(back), Math.max(...back.map((p) => p[1]))];
          const right = (y) => Math.max(...back.filter((p) => Math.abs(p[1] - y) < 0.2).map((p) => p[0]));
          const line = (y) => right(yLow) + ((right(yTop) - right(yLow)) * (yLow - y)) / (yLow - yTop);
          const soil = polys('gb-layer|gb-soil-tint').filter((list) => Math.max(...list.map((p) => p[0])) > right(yLow) + 1);
          return { n: soil.length, ok: soil.every((list) => list.every(([x, y]) => y > yLow - 0.2 || x >= line(y) - 1)), far: Math.max(...soil.flat().map((p) => p[0])) > right(yTop) + 10 };
        };
        const sides = [up, tip, wet, wetTip, ...['dimensions', 'upliftEav', 'tipping', 'sliding'].map((k) => figOf('anhebender Erddruck, ohne Ferse', k))].map(behind);
        checks.push(check(sides.every((s) => s.n > 0 && s.ok && s.far), `Überhängende Wand: Boden liegt hinter der schrägen Rückseite (${sides.map((s) => `${s.n}${s.ok ? '' : ' falsch'}${s.far ? '' : ' verdeckt'}`).join(', ')})`));
        // Überall rechts der Rückseite liegt die richtige Schicht (keine Lücke), bis an das geneigte Gelände; die Wasserlinie beginnt am Wandrücken
        const covered = (name, beta) => {
          const f = figOf(name, 'dimensions');
          const polys = [...f.svg.matchAll(/<polygon class="([^"]*)" points="([^"]+)"([^>]*)/g)].map((m) => ({ cls: m[1], list: m[2].trim().split(/\s+/).map((p) => p.split(',').map(Number)), nr: Number((m[3].match(/--gb-layer-(\d)/) || [])[1]) }));
          const inside = (list, x, y) => list.reduce((hit, [x1, y1], i) => { const [x2, y2] = list[(i + 1) % list.length]; return (y1 > y) !== (y2 > y) && x < x1 + ((x2 - x1) * (y - y1)) / (y2 - y1) ? !hit : hit; }, false);
          const ys = (list) => list.map((p) => p[1]);
          const wallPoly = polys.filter((p) => /gb-concrete( |$)/.test(p.cls)).sort((a, b) => Math.min(...ys(a.list)) - Math.min(...ys(b.list)))[0].list;
          const [yTop, yLow] = [Math.min(...ys(wallPoly)), Math.max(...ys(wallPoly))];
          const right = (y) => Math.max(...wallPoly.filter((p) => Math.abs(p[1] - y) < 0.2).map((p) => p[0]));
          const back = (y) => right(yLow) + ((right(yTop) - right(yLow)) * (yLow - y)) / (yLow - yTop);
          const soil = polys.filter((p) => /gb-layer( |$)|gb-soil-tint/.test(p.cls) && p.nr);
          const xMax = Math.max(...soil.flatMap((p) => p.list.map((q) => q[0])));
          const bounds = OVER.reduce((list, l) => [...list, (list.length ? list[list.length - 1] : 0) + l.h], []);
          const wrong = [];
          let probes = 0;
          for (let y = yTop + 3; y < yLow - 1; y += 4) {
            const depth = ((y - yTop) / (yLow - yTop)) * (OVERHANG.hW / 100);
            if (bounds.some((z) => Math.abs(z - depth) < 0.08)) continue;
            for (const x of [back(y) + 2, (back(y) + xMax) / 2, xMax - 2]) {
              probes += 1;
              const hit = soil.filter((p) => inside(p.list, x, y)).pop();
              if (!hit || hit.nr !== bounds.findIndex((z) => depth < z) + 1) wrong.push(`${depth.toFixed(2)} m: ${hit ? `Schicht ${hit.nr}` : 'leer'}`);
            }
          }
          const rise = (xMax - right(yTop)) * Math.tan((beta * Math.PI) / 180);
          const top = Math.min(...soil.flatMap((p) => ys(p.list)));
          if (Math.abs(yTop - rise - top) > 1.5) wrong.push(`Gelände am Rand ${(yTop - top).toFixed(1)} statt ${rise.toFixed(1)}`);
          const water = [...f.svg.matchAll(/<line[^>]*stroke-dasharray="6 2"[^>]*>/g)].map((m) => ['x1', 'y1', 'x2', 'y2'].map((k) => Number(m[0].match(new RegExp(` ${k}="([-\\d.]+)"`))[1]))).filter(([x1, y1, x2, y2]) => y1 === y2 && x2 > right(yTop) && x1 > right(yLow) - 5);
          if (!water.length || !water.every(([x1, y1]) => Math.abs(x1 - back(y1)) < 1)) wrong.push(`Wasserlinie ab ${water.map(([x1, y1]) => `${x1} statt ${back(y1).toFixed(1)}`).join(', ') || 'fehlt'}`);
          return { probes, wrong };
        };
        for (const [name, beta] of [['Überhang mit Ferse', 0], ['Überhang ohne Ferse, Gelände 8°', 8]]) {
          const { probes, wrong } = covered(name, beta);
          checks.push(check(probes > 50 && !wrong.length, `${name}: richtige Schicht bis an die Rückseite und ans Gelände, Wasserlinie ab der Rückseite (${probes} Punkte)${wrong.length ? ` – ${wrong.slice(0, 4).join(' | ')}` : ''}`));
        }
        // Pfeil E_av zeigt nach oben: Die Spitze (erste Ecke des Pfeilkopfs) liegt über dem Schaft
        const upward = (f) => { const part = f.svg.slice(f.svg.indexOf('<g data-sk="M_dst E_av">')); const [y1, tipY] = [part.match(/<line[^>]*? y1="([\d.]+)"/), part.match(/<(?:path d="M|polygon points=")[\d.]+[ ,]([\d.]+)/)]; return Boolean(y1 && tipY) && Number(tipY[1]) < Number(y1[1]); };
        checks.push(check(upward(tip) && upward(wetTip), 'Kippen mit anhebendem Erddruck: Pfeil E_av zeigt nach oben'));
        checks.push(check([up, tip, wet, wetTip].every((f) => !/aria-label="[^"]*[{}\\]/.test(f.svg)), 'Anhebender Erddruck: Bildbeschreibung ohne TeX-Klammern'));
        checks.push(check(!figOf('Wandrücken', 'upliftEav') && !skIds(figOf('Wandrücken', 'tipping').svg).includes('E_av') && !figOf('Beispiel', 'upliftEav'), 'Übliche Mauer: keine Skizze zum anhebenden Erddruck, kein Pfeil E_av'));
      }
      const noHeel = ['dimensions', 'moments', 'tipping', 'sliding'].map((k) => figOf('ohne Ferse', k));
      checks.push(check(noHeel.every((f) => f && /--gb-layer-1,/.test(f.svg) && /--gb-layer-2,/.test(f.svg)), 'ohne Ferse: Hinterfüllung in Abmessungen, Momente, Kippen und Gleiten gezeichnet'));
      // Erdlast: Nummern der Teilschichten wie in den Erddruck-Schritten (1.1, 1.2, …), keine anderen
      const soilGw = figOf('Grundwasser, Kohäsion, Gelände 10°', 'soilLoad');
      const pieces = runs['Grundwasser, Kohäsion, Gelände 10°'].wall.earthLoads.faces.filter((f) => f.piece > 0).map((f) => f.nr + '.' + f.piece);
      const earthPieces = runs['Grundwasser, Kohäsion, Gelände 10°'].ep.active.parts.map((p) => p.nr + (p.piece ? '.' + p.piece : ''));
      const named = soilGw ? [...ariaOf(soilGw.svg).matchAll(/(?<!passive )Schicht (\d+(?:\.\d+)?)/g)].map((m) => m[1]) : [];
      checks.push(check(soilGw && pieces.length >= 2 && pieces.every((p) => ariaOf(soilGw.svg).includes('Schicht ' + p)) && named.every((p) => earthPieces.includes(p)), 'Erdlast: Teilschichten ' + pieces.join(', ') + ' in der Beschreibung'));
      // ---- neue Formen: schräge Krone, geneigte Sohle, Schubnocke ----
      const textOf = (name, kind) => { const fg = figOf(name, kind); return fg ? svgText(fg.svg) : ''; };
      // h_FL und h_FR stehen in der Skizze „Abmessungen“ (fielen früher still weg, wenn neben der Kante kein Platz war)
      const dimNames = ['Beispiel', 'schräge Krone', 'geneigte Sohle', 'Schubnocke', 'alle neuen Formen', 'alle neuen Formen, Kippachse Ferse'];
      const noH = dimNames.filter((n) => !(textOf(n, 'dimensions').includes('hFL = ') && textOf(n, 'dimensions').includes('hFR = ') && textOf(n, 'dimensions').includes('hFM = ')));
      checks.push(check(!noH.length, 'Abmessungen: h_FL, h_FM und h_FR sind beschriftet' + (noH.length ? ' – fehlt bei: ' + noH.join(', ') : '')));
      const gAll = runs['alle neuen Formen'].wall.geometry;
      const dimAll = textOf('alle neuen Formen', 'dimensions');
      checks.push(check(gAll.special && ['ΔhK = ', 'αs = 8°', 'Δhs = ' + gAll.drop.toFixed(2), 'DR = ', 'aN = ', 'bN = ', 'tN = ', 'TN = '].every((s) => dimAll.includes(s)),
        'Abmessungen, alle neuen Formen: Δh_K, α_s, Δh_s, D_R, a_N, b_N, t_N und T_N im Bild'));
      checks.push(check(['crown', 'drop', 'D_R', 'T_N', 'key'].every((id) => skIds(figOf('alle neuen Formen', 'dimensions').svg).includes(id)), 'Abmessungen, alle neuen Formen: Gruppen crown, drop, D_R, T_N, key für die Verknüpfung'));
      checks.push(check(textOf('alle neuen Formen, Kippachse Ferse', 'dimensions').includes('Kippachse'), 'Abmessungen, Achse hinten: „Kippachse“ beschriftet'));
      // Teilflächen: eigene Skizze für die Schubnocke, Nummern wie in der Tabelle
      const bodyFigs = (name) => figures(runs[name].html).filter((fg) => fg.kind === 'bodies');
      checks.push(check(bodyFigs('Beispiel').length === 2 && bodyFigs('Schubnocke').length === 3 && bodyFigs('alle neuen Formen').length === 3 && bodyFigs('schräge Krone').length === 2,
        'Teilflächen: mit Schubnocke eine dritte Skizze (Fundament, Wand, Nocke)'));
      const keyFig = bodyFigs('alle neuen Formen')[2];
      const kb = runs['alle neuen Formen'].wall.bodies.key;
      checks.push(check(keyFig && ariaOf(keyFig.svg).includes('A = ' + kb.A.toFixed(2)) && svgText(keyFig.svg).includes('xN = ' + kb.xs.toFixed(3)), 'Teilflächen, Schubnocke: A_N in der Beschreibung, x_N im Bild'));
      // Eigengewicht: dritter Teilschwerpunkt S_N
      checks.push(check(textOf('Schubnocke', 'weight').includes('SN') && !textOf('Beispiel', 'weight').includes('SN'), 'Eigengewicht: Teilschwerpunkt S_N nur mit Schubnocke'));
      // Abnahme 20.12.2026: Auf Englisch fehlten die Koordinaten von S_N („overturning axis“ nimmt mehr Platz als „Kippachse“)
      for (const code of ['de', 'en']) {
        setLanguage(code, { store: false });
        const weight = figures(solve(exampleModel('stuetzmauer-sohle-nocke')).html).find((fg) => fg.kind === 'weight');
        const spots = weight ? [...weight.svg.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => decode(m[1].replace(/<[^>]+>/g, ''))).filter((t) => /x = .+, y = /.test(t)) : [];
        checks.push(check(spots.length === 3, `Eigengewicht mit Schubnocke (${code}): Koordinaten von S_F, S_W und S_N im Bild (${spots.length} von 3)`));
        // Änderungsprüfung 20.12.2026: am rechten Rand neben S_F galten sie scheinbar für S_F – jetzt mit dem Namen
        checks.push(check(spots.filter((t) => /^SN: x = /.test(t)).length === 1, `Eigengewicht mit Schubnocke (${code}): Koordinaten von S_N tragen den Namen`));
      }
      setLanguage('de', { store: false });
      // Momente: Drehbögen an der Kippachse als Viertelbögen, wenn eine Druckfläche an der Achse liegt (sonst überdecken sie diese)
      const arcs = (svg) => [...svg.matchAll(/<path d="M([\d.-]+),([\d.-]+)A([\d.]+),[\d.]+ 0 0 [01] ([\d.-]+),([\d.-]+)"/g)].map((m) => Math.hypot(m[4] - m[1], m[5] - m[2]) / (2 * m[3]));
      const momEx = figOf('Beispiel', 'moments');
      const momFree = figOf('ohne Ferse', 'moments');
      checks.push(check(momEx && arcs(momEx.svg).length >= 2 && arcs(momEx.svg).every((q) => q < 0.72), 'Momente, Erdwiderstand an der Kippachse: Drehpfeile als Viertelbögen (decken die Fläche nicht zu)'));
      // Kippen: die Resultierende des Erddrucks greift auf der Höhe y_K + Hebel an
      const tipAll = figOf('alle neuen Formen', 'tipping');
      checks.push(check(tipAll && svgText(tipAll.svg).includes('GMauer') && svgText(tipAll.svg).includes('GErde'), 'Kippen, alle neuen Formen: G_Mauer und G_Erde beschriftet (Schwerpunkt im Beton)'));
      // Gleiten in der geneigten Fuge: V_d = 0.8·V (zerlegt wird der Bemessungswert, Prüfrunde 26-12, A32R1; vorher stand V),
      // H_d, N′ (mit dem charakteristischen H), T_d, R_d und das Urteil R_d / T_d
      const slAll = figOf('geneigte Sohle', 'sliding');
      const sAll = runs['geneigte Sohle'].wall.sliding;
      const slText = slAll ? svgText(slAll.svg) : '';
      checks.push(check(sAll.inclined && ['Vd = ' + sAll.Nd.toFixed(2), 'Hd = ' + sAll.Hd.toFixed(2), 'N′ = ' + sAll.Nnormal.toFixed(2), 'Rd = ' + sAll.numerator.toFixed(2), 'αs = 8°'].every((s) => slText.includes(s))
        && /Td = [−-]?\d/.test(slText) && ['V', 'H_d', 'N', 'T_d', 'R_d', 'F_G'].every((id) => skIds(slAll.svg).includes(id)),
      'Gleiten, geneigte Sohle: V_d, H_d, N′, T_d, R_d und α_s im Bild, Gruppen für die Verknüpfung'));
      checks.push(check(!svgText(figOf('Beispiel', 'sliding').svg).includes('N′ =') && !svgText(figOf('Schubnocke', 'sliding').svg).includes('N′ =') && !svgText(figOf('Beispiel', 'sliding').svg).includes('Td ='),
        'Gleiten, waagrechte Sohle: keine Zerlegung N′ / T_d'));
      // Sohldruck und Setzung entlang der geneigten Sohle: N′_S, b′, x′_R; Lot als Hinweis auf die Drehung
      const spI = runs['geneigte Sohle'].wall.soilPressure;
      const baseI = figOf('geneigte Sohle', 'base');
      const baseText = baseI ? svgText(withoutDetails(baseI.svg)) : '';
      checks.push(check(spI.inclined && baseText.includes('N′S = ' + spI.N.toFixed(2)) && baseText.includes('b′ = ' + spI.b.toFixed(3)) && baseText.includes('x′R = ' + spI.xR.toFixed(3)) && baseText.includes('lotrecht')
        && ariaOf(baseI.svg).includes('gedreht'), 'Sohldruck, geneigte Sohle: N′_S, b′, x′_R, Lot; Beschreibung nennt die Drehung'));
      const setI = figOf('geneigte Sohle', 'settlement');
      checks.push(check(setI && svgText(setI.svg).includes('B = b′ = ' + runs['geneigte Sohle'].wall.settlement.B.toFixed(3)) && svgText(setI.svg).includes('lotrecht'), 'Setzung, geneigte Sohle: B = b′, Lot'));
      checks.push(check(!svgText(figOf('Beispiel', 'base').svg).includes('lotrecht') && !svgText(figOf('Beispiel', 'base').svg).includes('′'), 'Sohldruck, waagrechte Sohle: unverändert (N, b, x_R)'));
      // Sohlwasserdruck: eigenes Bild mit u_Sp, u_F, U und x_U (Gruppe U); ohne Wasser an der Sohle kein Bild
      for (const name of ['Grundwasser, Kohäsion, Gelände 10°', 'Grundwasser vorn über der Sohle', 'Schubnocke, geneigte Sohle und Grundwasser']) {
        const u = runs[name].wall.uplift;
        const fg = figOf(name, 'uplift');
        const text = fg ? svgText(fg.svg) : '';
        checks.push(check(u && fg && ['U = ' + u.U.toFixed(2), 'uSp = ' + u.uToe.toFixed(2), 'uF = ' + u.uHeel.toFixed(2), (name.includes('geneigte') ? 'x′U = ' : 'xU = ') + u.s.toFixed(3)].every((s) => text.includes(s)) && skIds(fg.svg).includes('U'),
          name + ': Bild „Wasserdruck auf die Sohle“ mit u_Sp, u_F, U und x_U'));
      }
      checks.push(check(!figOf('Beispiel', 'uplift') && !figOf('Beispiel', 'deepSliding'), 'ohne Grundwasser und ohne Nocke: kein Bild zu U und zur tieferen Fuge'));
      // Momente: U als Kraft von unten auf die Sohle, mit Hebel a_U
      checks.push(check(skIds(figOf('Grundwasser, Kohäsion, Gelände 10°', 'moments').svg).includes('U'), 'Momente mit Grundwasser: U im Bild (Gruppe U)'));
      // tiefere Fuge: Fuge S–K gestrichelt, ψ, N′, T_d, R_d und das Urteil F_G,N
      for (const name of ['Schubnocke, tiefere Fuge massgebend', 'Schubnocke, geneigte Sohle und Grundwasser']) {
        const k = runs[name].wall.sliding.deep;
        const fg = figOf(name, 'deepSliding');
        const text = fg ? svgText(fg.svg) : '';
        checks.push(check(k && !k.skipped && fg && /ψ = \d+(\.\d+)?°/.test(text) && text.includes('N′ = ' + k.N.toFixed(2)) && text.includes('Rd = ' + k.Rd.toFixed(2))
          && /FG,N = /.test(text) && (k.trivial || text.includes(k.F.toFixed(2))) && /stroke-dasharray="5 2.5"/.test(fg.svg) && skIds(fg.svg).includes('F_G') && skIds(fg.svg).includes('deep'),
        name + ': Bild der tieferen Fuge mit ψ, N′, R_d, F_G,N und gestrichelter Fuge'));
      }
      {
        const weak = runs['Schubnocke, tiefere Fuge massgebend'].wall.sliding;
        checks.push(check(weak.deep.F < weak.F && svgText(figOf('Schubnocke, tiefere Fuge massgebend', 'deepSliding').svg).includes(weak.deep.F.toFixed(2) + ' ≥ 1.0 ✓'),
          `tiefere Fuge ungünstiger als die Sohle (F_G,N = ${weak.deep.F.toFixed(2)} < Sohle ${weak.F.toFixed(2)}): Urteil im Bild`));
      }
      checks.push(check(!figOf('Schubnocke', 'deepSliding'), 'Nocke an der Spornspitze: kein Bild zur tieferen Fuge'));
      // waagrechte Fuge auf der Höhe der Nockenunterkante (Entscheid 26.12.2026), auch mit der Nocke an der Spornspitze
      for (const name of ['Schubnocke', 'Schubnocke, tiefere Fuge massgebend', 'Schubnocke, geneigte Sohle und Grundwasser']) {
        const k = runs[name].wall.sliding.level;
        const fg = figOf(name, 'levelSliding');
        const text = fg ? svgText(fg.svg) : '';
        checks.push(check(k && fg && text.includes((k.U > 0 ? 'N′ = ' : 'Vd = ') + k.N.toFixed(2)) && text.includes('Hd = ' + k.Td.toFixed(2)) && text.includes('Rd = ' + k.Rd.toFixed(2)) && text.includes('zUK = ' + k.depth.toFixed(3))
          && /FG,UK = /.test(text) && (k.trivial || text.includes(k.F.toFixed(2))) && ['level', 'F_G'].every((id) => skIds(fg.svg).includes(id)),
        name + ': Bild der waagrechten Fuge mit z_UK, V_d bzw. N′, H_d, R_d und F_G,UK'));
      }
      checks.push(check(!figOf('Beispiel', 'levelSliding'), 'ebene Sohle ohne Nocke: kein Bild zur waagrechten Fuge'));
      // alle Skizzen der neuen Formen: ohne NaN, Beschriftungen im Bild und ohne Überdeckung, in allen Stilen und auf Englisch ohne deutsche Wörter
      {
        const bad = [];
        const mk = (change) => { const m = exampleModel('stuetzmauer'); change(m); return prepare(m); };
        for (const [name, change] of variants.filter((v) => /Krone|Sohle|Schubnocke|neuen Formen/.test(v[0]))) {
          for (const style of STYLES) {
            for (const fg of figures(solve(mk(change), { mode: 'explain', style }).html)) {
              if (BAD.test(fg.svg.replace(/∞/g, ''))) bad.push(name + '/' + style + '/' + fg.kind + ': NaN');
              const tr = style === 'simple' ? labelTrouble(fg.svg) : '';
              if (tr) bad.push(name + '/' + fg.kind + ': ' + tr);
            }
            const covered = detailsTrouble(solve(mk(change), { mode: 'explain', style }).html);
            if (covered) bad.push(name + '/' + style + ': Zusatzangabe – ' + covered);
          }
          setLanguage('en', { store: false });
          for (const fg of figures(solve(mk(change), { mode: 'explain' }).html)) {
            const words = svgText(fg.svg) + ' ' + ariaOf(fg.svg);
            const hit = words.match(GERMAN);
            if (hit) bad.push(name + '/' + fg.kind + ' (EN): „' + hit[0] + '“');
          }
          setLanguage('de', { store: false });
        }
        checks.push(check(!bad.length, 'neue Formen: alle Skizzen ohne NaN, Beschriftungen frei und im Bild, Englisch ohne deutsche Wörter' + (bad.length ? ' – ' + bad.slice(0, 6).join('; ') : '')));
      }
      void momFree;
      groups.push({ title: 'Lösungsskizze: Stützmauer – Verknüpfung Rechnung ↔ Skizze und neue Bilder', checks });
    }

    // Verknüpfung Rechnung ↔ Skizze (Entscheid 9): jede Zeile mit data-sk findet ihren Teil in der Skizze desselben
    // Schritts; in der SVG sind die Teile nicht geschachtelt; Zusatzangaben (sk-detail) stehen nicht in der Beschreibung
    {
      const checks = [];
      const idsOf = (text) => [...text.matchAll(/ data-sk="([^"]+)"/g)].flatMap((x) => x[1].split(' '));
      const nested = (svg) => {
        let depth = 0;
        const stack = [];
        for (const t of svg.matchAll(/<g\b([^>]*)>|<\/g>/g)) {
          if (t[0] === '</g>') { if (stack.pop()) depth--; continue; }
          const marked = / data-sk=/.test(t[1]);
          if (marked && depth > 0) return true;
          stack.push(marked);
          if (marked) depth++;
        }
        return false;
      };
      const models = [...EXAMPLES.filter((e) => !['wall', 'slope', 'footing'].includes(e.model.mode)).map((e) => [e.id, exampleModel(e.id)]), ...EDGE_CASES.filter((e) => !e.id.startsWith('mauer')).map((e) => [e.id, edgeModel(e)])];
      let linked = 0;
      for (const [id, model] of models) {
        for (const mode of ['overview', 'explain']) {
          const steps = solve(model, { mode }).html.split('<section class="sol-step').slice(1);
          const trouble = [];
          for (const st of steps) {
            const fig = st.match(/<figure class="sol-sk"[^>]*>([\s\S]*?)<\/figure>/);
            if (!fig) continue;
            const rows = new Set(idsOf(st.replace(fig[0], '')));
            const inSvg = new Set(idsOf(fig[1]));
            const missing = [...rows].filter((r) => !inSvg.has(r));
            if (missing.length) trouble.push(`${(fig[0].match(/data-sk="(\w+)"/) || [])[1]}: ${missing.join(',')} fehlt im Bild`);
            if (nested(fig[1])) trouble.push('geschachtelte data-sk im Bild');
            if (rows.size && inSvg.size) linked++;
          }
          checks.push(check(!trouble.length, `${id} (${mode}): jede Zeile mit data-sk hat ihren Teil in der Skizze${trouble.length ? ` – ${trouble.slice(0, 3).join('; ')}` : ''}`));
        }
      }
      checks.push(check(linked > 40, `verknüpfte Schritte: ${linked}`));
      const wet = solve(exampleModel('kohaesion-gws'));
      const wf = figures(wet.html).find((f) => f.kind === 'water');
      checks.push(check(wf && ['hw', 'w', 'W'].every((k) => idsOf(wf.svg).includes(k)), 'Wasserdruck: Teile hw, w, W'));
      const pf = figures(wet.html).find((f) => f.kind === 'polygon');
      const poly = wet.ep.polygon.active;
      const all = ((Math.atan2(poly.Ev, poly.Eh) * 180) / Math.PI).toFixed(2);
      checks.push(check(pf && ['theta', 'thetaAll', 'W', 'Ev', 'E'].every((k) => idsOf(pf.svg).includes(k)) && svgText(pf.svg).includes(`${poly.theta.toFixed(2).replace(/\.?0+$/, '')}°`) && ariaOf(pf.svg).includes(`${all.replace(/\.?0+$/, '')}°`),
        `Krafteck mit Wasser: beide Winkel im Bild (θ_Boden = ${poly.theta.toFixed(2)}°, θ_ges = ${all}°)`));
      const sheet = solve(exampleModel('spundwand-anker'));
      const sf = figures(sheet.html);
      const table = sf.find((f) => f.kind === 'sheetTable');
      // Tabellenausschnitt (φ = 32.5° ist eine Zeile): drei Zeilen φ um die gültige, Zahlen nur aus der Tabelle Kap. 8,
      // markiert Fall 3 mit α, β und δ; die eingegebenen (erfundenen) Beiwerte erscheinen nicht
      const i = KAP8.phi.indexOf(32.5);
      const rowsShown = [i - 1, i, i + 1];
      // mit Endnullen: α 2 Stellen, β 3 Stellen, δ als ganze ‰-Zahl und mit 3 Stellen (Entscheid 07.12.2026)
      const allowed = new Set([...rowsShown.flatMap((r) => [String(KAP8.phi[r]), ...KAP8.anchored.alpha[r].map((v) => v.toFixed(2)), ...KAP8.anchored.beta[r].map((v) => v.toFixed(3))]), (KAP8.deltaPerMille[i][2] / 1000).toFixed(3)]);
      const tt = table ? svgText(table.svg) : '';
      const numbers = tt.match(/\d+\.\d+/g) || ['?'];
      checks.push(check(table && numbers.every((n) => allowed.has(n)) && rowsShown.every((r) => tt.includes(`φ = ${KAP8.phi[r]}°`)) && /Case 3|Fall 3/.test(tt)
        && tt.includes(`α = ${KAP8.anchored.alpha[i][2].toFixed(2)}, β = ${KAP8.anchored.beta[i][2].toFixed(3)}, δ = ${KAP8.deltaPerMille[i][2]} ‰ = ${(KAP8.deltaPerMille[i][2] / 1000).toFixed(3)}`) && !tt.includes('1.37'),
      `Tabellenausschnitt: Zeilen um φ = 32.5°, nur Werte aus der Tabelle Kap. 8 (${numbers.join(', ')})`));
      // φ zwischen den Zeilen: Schema mit leeren Zellen, nur die eingegebenen Beiwerte und φ
      const offModel = exampleModel('spundwand-anker');
      offModel.layers.forEach((layer) => { layer.phi = 33; });
      const off = figures(solve(offModel).html).find((f) => f.kind === 'sheetTable');
      const offText = off ? svgText(off.svg) : '';
      const offNumbers = offText.match(/\d+\.\d+/g) || [];
      checks.push(check(off && offNumbers.every((n) => ['1.37', '0.183', '0.290'].includes(n)) && offText.includes('290 ‰ = 0.290') && /Fall 3|Case 3/.test(offText) && offText.includes('φ = 33°'),
        `Tabellenschema bei φ zwischen den Zeilen: leere Zellen, nur die eingegebenen Beiwerte (${offNumbers.join(', ')})`));
      const mom = sf.find((f) => f.kind === 'sheetMoment');
      checks.push(check(mom && /qualitativ/.test(svgText(mom.svg)) && /qualitativ/.test(ariaOf(mom.svg)) && ariaOf(mom.svg).includes(sheet.sheetPile.M.toFixed(2)), 'Momentenskizze: Vermerk „qualitativ“ im Bild und in der Beschreibung'));
      const hs = sf.find((f) => f.kind === 'sheetHeight');
      checks.push(check(hs && /p = 10 kN\/m²/.test(svgText(hs.svg)), 'Fiktive Höhe: Auflast p im Bild beschriftet (nicht nur in der Beschreibung)'));
      const q25 = exampleModel('spundwand-frei');
      q25.q = 25;
      const hq = figures(solve(q25).html).find((f) => f.kind === 'sheetHeight');
      checks.push(check(hq && /p = 25 kN\/m²/.test(svgText(hq.svg)) && /p\/γ = 1\.316 m/.test(svgText(hq.svg)), 'Fiktive Höhe, q = 25: p und p/γ = 1.316 m im Bild (Stellen wie im Rechenweg)'));
      const emb = sf.filter((f) => f.kind === 'embedment');
      checks.push(check(emb.length === 2 && /Lerf = /.test(svgText(emb[0].svg)) && /LProfil = /.test(svgText(emb[1].svg)) && /Tmassg = /.test(svgText(emb[1].svg)), 'Einbindetiefe: L_erf, T_massg und L_Profil wie im Lösungsweg'));
      const hv = sf.find((f) => f.kind === 'heave');
      checks.push(check(hv && /G′ = [\d.]+ kN\/m²/.test(svgText(hv.svg)) && /γw · hw = [\d.]+ kN\/m²/.test(svgText(hv.svg)), 'Grundbruch: G′ mit Einheit gegen γ_w · h_w'));
      const prof = sf.find((f) => f.kind === 'sheetProfile');
      checks.push(check(prof && (svgText(prof.svg).match(/(?<!\d)\d{1,2} %/g) || []).length === 3, 'Profilvorschlag: Ausnutzung je Stahlsorte als Balken mit Prozentzahl'));
      // Urteil der Nachweise an der Zeile (für die Leiste der Skizze): data-verdict = ok | fail
      const verdicts = (html) => [...html.matchAll(/data-sk="([^"]+)" data-verdict="(ok|fail)"/g)].map((x) => `${x[1]}:${x[2]}`);
      const pasV = verdicts(solve(exampleModel('passiv')).html);
      checks.push(check(pasV.length === 1 && /^Eph Eah:(ok|fail)$/.test(pasV[0]), `Nachweis Erdwiderstand: Urteil an der Zeile (${pasV.join(', ')})`));
      const shV = verdicts(sheet.html);
      checks.push(check(shV.some((v) => v === `G W:${sheet.sheetPile.hydraulic.ok ? 'ok' : 'fail'}`) && shV.some((v) => v.startsWith('Tin:')), `Spundwand: Urteil bei F ≥ F_min und bei T ≥ T_erf (${shV.join(', ')})`));
      const shallow = exampleModel('spundwand-anker');
      shallow.T = 0.5;
      const lowV = verdicts(solve(shallow).html);
      checks.push(check(lowV.includes('Tin:fail'), `Spundwand mit zu kleinem T: Urteil „fail“ (${lowV.join(', ')})`));
      groups.push({ title: 'Lösungsskizze: Verknüpfung mit der Rechnung, neue Skizzen', checks });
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
      const levers = res.wall.moments.rows.filter((r) => Math.abs(r.F) > 1e-9).map((r) => Math.abs(r.lever).toFixed(3));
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
    // Das Ergebnis des Schritts steht im Bild, auch wenn es eng wird (Fable-Prüfung 06.12.2026: „E = …“ fehlte in dünnen
    // Schichten, E_v bei kurzem Pfeil, E_v und E mit Wasser, E_ph neben θ)
    {
      const checks = [];
      const runs = [['start'], ['kohaesion-gws'], ['passiv'], ['ruhedruck'], ['start', { alpha: 10, beta: 15, q: 20 }], ['passiv', { alpha: 10, beta: 15, alphaP: -10, betaP: -10 }]];
      for (const [id, patch] of runs) {
        const model = exampleModel(id);
        Object.assign(model, patch || {});
        const figs = figures(solve(model, { mode: 'explain' }).html);
        const name = `${id}${patch ? ` ${JSON.stringify(patch)}` : ''}`;
        const layers = figs.filter((f) => f.kind === 'layer' && f.svg.includes('<g data-sk="E">'));
        const noE = layers.filter((f) => !/E(?:ah|ph|0,)[\d.]+ = \d/.test(svgText(withoutDetails(f.svg))));
        checks.push(check(layers.length && !noE.length, `${name}: jede Schichtskizze mit Resultierender nennt „E_ah1 = …“ mit Zeiger wie in der Formel (${layers.length - noE.length}/${layers.length})`));
        const polys = figs.filter((f) => f.kind === 'polygon');
        const short = polys.filter((f) => {
          const t = svgText(withoutDetails(f.svg));
          return !(/E[ap0]h(,\S+)? = /.test(t) && /E[ap0]v = /.test(t) && /E[ap0](?:,(?:ges|tot))? = [\d−-]/.test(t) && /θ/.test(t));
        });
        checks.push(check(!short.length, `${name}: jedes Krafteck nennt E_h, E_v, E und θ (${polys.length - short.length}/${polys.length})`));
      }
      // Ruhedruck: K₀ hängt nur von φ ab – keine Nullwinkel α, β im Bild
      const rest = figures(solve(exampleModel('ruhedruck'), { mode: 'explain' }).html).filter((f) => f.kind === 'coef');
      checks.push(check(rest.length && rest.every((f) => !/[αβ] = 0°/.test(svgText(f.svg)) && /K0 hängt nur von φ ab/.test(svgText(f.svg))),
        'Ruhedruck: Beiwertskizze ohne „α = 0°, β = 0°“, dafür „K₀ hängt nur von φ ab“'));
      // Kohäsion (Fable-Prüfung O2): nicht massgebende Linien (brutto, min) tragen ihre Ordinaten nur beim Hervorheben,
      // „netto“ steht in der Fläche, die Ergebniszahlen bleiben sichtbar
      for (const id of ['start', 'kohaesion-gws']) {
        const nets = figures(solve(exampleModel(id), { mode: 'explain' }).html).filter((f) => f.kind === 'layer' && /<g data-sk="net">/.test(f.svg));
        const ok = nets.length && nets.every((f) => {
          const shown = svgText(withoutDetails(f.svg));
          const ghostE = /<g class="sk-detail" data-sk="e">/.test(f.svg);
          // zählt der Mindesterddruck („min“), gehört das Hervorheben der Netto-Linie, sonst der min-Linie
          const least = /(^| )min( |$)/.test(shown);
          const other = least ? 'net' : 'min';
          const ghostMin = !new RegExp(`<g data-sk="${other}">`).test(f.svg) || new RegExp(`<g class="sk-detail" data-sk="${other}">`).test(f.svg);
          return ghostE && ghostMin && (least || /netto/.test(shown)) && /E(?:ah|ph|0,)[\d.]+ = \d/.test(shown) && (shown.match(/\d+\.\d\d/g) || []).length >= 4;
        });
        checks.push(check(ok, `${id}: Schichtskizze mit Kohäsion – Ordinaten von brutto/min nur beim Hervorheben, „netto“ bzw. „min“ und E sichtbar (${nets.length} Skizzen)`));
        // Startbeispiel: Schicht 2 ist an der Kreuzung geteilt – oben zählt der Mindesterddruck, darunter der Druck mit Kohäsion
        if (id === 'start') {
          const tags = nets.map((f) => (svgText(withoutDetails(f.svg)).match(/netto|(?:^| )min(?= |$)/) || [''])[0].trim()).join(', ');
          checks.push(check(tags === 'min, netto', `start: Teilschicht 2.1 mit „min“, 2.2 mit „netto“ (${tags})`));
        }
      }
      groups.push({ title: 'Lösungsskizze: Ergebnis des Schritts steht im Bild', checks });
    }

    // Spundwand-Skizzen (Prüfung 07.12.2026): Boden endet am Bildrand, Wandkopf im Bild, keine Schrift auf dem
    // Bodenrand oder auf waagrechten Linien, beide Marken der Einbindetiefe, keine toten Verknüpfungen, Wertezeilen
    // mit Komma und Endnullen. Alle Werte frei gewählt oder aus den Beispielen der App.
    {
      const checks = [];
      const SECTIONS = ['sheetSystem', 'sheetHeight', 'embedment', 'sheetMoment', 'anchor', 'heave', 'heaveDepth'];
      const sheetModel = (from, patch) => { const m = clone(exampleModel(from)); patch(m); return prepare(m); };
      const oneSoil = (m, h, phi = 30, gamma = 19) => { m.layers = [layer(0, 'active', h, phi, 0, gamma)]; };
      const bare = (svg) => String(svg).replace(/<defs>[\s\S]*?<\/defs>/g, '');
      const viewOf = (svg) => (svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/) || [0, 0, 0]).slice(1).map(Number);
      const shapes = (svg, cls = null) => [...bare(svg).matchAll(/<(?:polygon|polyline)([^>]*)>/g)].filter((x) => !cls || cls.test(attr(x[1], 'class') || ''))
        .map((x) => (attr(x[1], 'points') || '').trim().split(/\s+/).map((p) => p.split(',').map(Number)));
      const lines = (svg) => [...bare(svg).matchAll(/<line([^>]*)>/g)].map((x) => ({ x1: Number(attr(x[1], 'x1')), y1: Number(attr(x[1], 'y1')), x2: Number(attr(x[1], 'x2')), y2: Number(attr(x[1], 'y2')) }));
      // alles Gezeichnete (Flächen, Linienzüge, Linien, ungedrehte Schrift) liegt im Bild
      const outside = (svg) => {
        const [W, H] = viewOf(svg);
        const pts = [...shapes(svg).flat(), ...lines(svg).flatMap((l) => [[l.x1, l.y1], [l.x2, l.y2]]), ...textBoxes(withoutDetails(svg)).flatMap((b) => [[b.x1, b.y1], [b.x2, b.y2]])];
        return pts.filter(([x, y]) => !(x >= -0.5 && x <= W + 0.5 && y >= -0.5 && y <= H + 0.5)).length;
      };
      const soilBottom = (svg) => Math.max(...shapes(svg, /gb-(soil|layer)/).flat().map((p) => p[1]));
      // Schrift, durch die der untere Bodenrand läuft
      const onSoilEdge = (svg) => {
        const yB = soilBottom(svg);
        return textBoxes(withoutDetails(svg)).filter((b) => b.y1 < yB - 0.5 && b.y2 > yB + 0.5).map((b) => b.text);
      };
      // Schrift, durch die eine waagrechte Linie läuft (Sohle, Gelände, Wasserspiegel, Hilfslinie)
      const onLine = (svg) => {
        const hs = lines(withoutDetails(svg)).filter((l) => Math.abs(l.y1 - l.y2) < 0.05);
        return textBoxes(withoutDetails(svg)).filter((b) => hs.some((l) => l.y1 > b.y1 + 1.5 && l.y1 < b.y2 - 1 && Math.min(b.x2, Math.max(l.x1, l.x2)) - Math.max(b.x1, Math.min(l.x1, l.x2)) > 3)).map((b) => b.text);
      };
      const overlaps = (svg) => {
        const bs = textBoxes(withoutDetails(svg));
        return bs.flatMap((a, i) => bs.slice(i + 1).filter((b) => boxesHit(a, b)).map((b) => `${a.text}/${b.text}`));
      };
      const sheetFigs = (model, style = 'simple') => figures(solve(model, { style }).html).filter((f) => SECTIONS.includes(f.kind));

      // A1: Boden hart am unteren Bildrand gekappt, nichts ausserhalb, keine Schrift auf dem Bodenrand
      const frames = [
        ['H 3.6, T 4, Schicht 20', sheetModel('spundwand-frei', (m) => { m.H = 3.6; m.T = 4; oneSoil(m, 20); })],
        ['H 0.5, T 0.3, Schicht 6.5', sheetModel('spundwand-frei', (m) => { m.H = 0.5; m.T = 0.3; oneSoil(m, 6.5); })],
        ['Beispiel verankert, T = 0', sheetModel('spundwand-anker', (m) => { m.T = 0; })],
        ['verankert, u = 3, GWS 1', sheetModel('spundwand-anker', (m) => { m.sheetPile.u = 3; m.gws = 1; })],
        ['zwei Schichten', sheetModel('spundwand-anker', (m) => { m.layers = [layer(0, 'active', 3, 30, 0, 19), layer(1, 'active', 12, 35, 0, 20)]; })],
      ];
      for (const [name, model] of frames) {
        for (const style of ['simple', 'hatch', 'book']) {
          const figs = sheetFigs(model, style);
          const bad = figs.filter((f) => outside(f.svg) || soilBottom(f.svg) > viewOf(f.svg)[1] + 0.5).map((f) => f.kind);
          checks.push(check(figs.length >= 3 && !bad.length, `${name} (${style}): Boden und alle Teile im Bild (${figs.length} Skizzen${bad.length ? `; ausserhalb: ${bad.join(', ')}` : ''})`));
          const edge = figs.flatMap((f) => onSoilEdge(f.svg).map((t) => `${f.kind}: ${t}`));
          checks.push(check(!edge.length, `${name} (${style}): keine Schrift auf dem unteren Bodenrand${edge.length ? ` – ${edge.slice(0, 3).join('; ')}` : ''}`));
        }
      }

      // A2: Wandkopf mit Überstand u im Bild (Grundbruch, erforderliche Einbindung, fiktive Höhe)
      for (const u of [0.5, 1.5, 3]) {
        const figs = sheetFigs(sheetModel('spundwand-anker', (m) => { m.sheetPile.u = u; m.gws = 1; }), 'hatch').filter((f) => ['heave', 'heaveDepth', 'sheetHeight'].includes(f.kind));
        const tops = figs.map((f) => Math.min(...shapes(f.svg, /gb-pile/).flat().map((p) => p[1])));
        checks.push(check(figs.length === 3 && tops.every((y) => y >= 0) && figs.every((f) => !outside(f.svg)), `u = ${u}: Wandkopf im Bild (oben bei y = ${tops.map((y) => y.toFixed(1)).join(', ')})`));
      }

      // B3: M_max steht nicht auf der Sohle; B8: t_hyd und T nicht auf Sohle, Wasserspiegel oder Hilfslinien
      for (const [name, model] of [['Beispiel verankert', exampleModel('spundwand-anker')], ['Beispiel frei', exampleModel('spundwand-frei')], ['H 3.6, T 4', frames[0][1]], ['T = 0', frames[2][1]]]) {
        const figs = sheetFigs(model, 'hatch').filter((f) => ['sheetMoment', 'heaveDepth', 'sheetHeight'].includes(f.kind));
        const hit = figs.flatMap((f) => onLine(f.svg).map((t) => `${f.kind}: ${t}`));
        checks.push(check(figs.length >= 2 && !hit.length, `${name}: keine Schrift auf waagrechten Linien (Moment, t_hyd, fiktive Höhe)${hit.length ? ` – ${hit.slice(0, 3).join('; ')}` : ''}`));
      }

      // B5/B5a: p/γ mit den Stellen des Rechenwegs; die Lücke 0.50 − p/γ lesbar (kleine Auflasten)
      const g21 = sheetModel('spundwand-frei', (m) => { m.q = 30; m.layers.forEach((l) => { l.gamma = 21; }); });
      const s21 = solve(g21);
      const h21 = figures(s21.html).find((f) => f.kind === 'sheetHeight');
      checks.push(check(h21 && svgText(h21.svg).includes('p/γ = 1.429 m') && s21.html.includes('1.429'), 'γ = 21, q = 30: p/γ = 1.429 m im Bild wie im Rechenweg'));
      for (const q of [5, 9, 12]) {
        const hq = figures(solve(sheetModel('spundwand-frei', (m) => { m.q = q; }), { style: 'hatch' }).html).find((f) => f.kind === 'sheetHeight');
        const t = hq ? svgText(hq.svg) : '';
        const lap = hq ? overlaps(hq.svg) : ['?'];
        const hit = hq ? onLine(hq.svg) : ['?'];
        checks.push(check(hq && /p\/γ = [\d.]+ m/.test(t) && /H′ = /.test(t) && !lap.length && !hit.length && !outside(hq.svg),
          `q = ${q}: fiktive Höhe mit p/γ, H′ und Rest lesbar (${t})${lap.length ? ` – überdeckt: ${lap.join('; ')}` : ''}${hit.length ? ` – auf Linie: ${hit.join('; ')}` : ''}`));
      }
      // B5b: H′ auf 0 begrenzt – kein Mass «Rest bis zur Sohle», die Zeile der Rechnung zeigt auf H′
      const low = sheetModel('spundwand-frei', (m) => { m.H = 0.3; m.T = 1; m.q = 0; oneSoil(m, 6); });
      const lowFig = figures(solve(low).html).find((f) => f.kind === 'sheetHeight');
      checks.push(check(lowFig && skIds(lowFig.svg).includes('cut') && skIds(lowFig.svg).includes('Hf') && !/Abzug/.test(svgText(lowFig.svg)), 'H = 0.3: H′ = 0, kein Mass für den Abzug, Verknüpfung der Zeile bleibt'));

      // B6/B7: Fallskizze – Randbeschriftungen überdecken sich nicht (T = 0, kleines und grosses T), Wertezeile mit Komma
      for (const T of [0, 0.2, 18]) {
        const cs = figures(solve(sheetModel('spundwand-anker', (m) => { m.T = T; oneSoil(m, 30, 32.5, 20); })).html).find((f) => f.kind === 'sheetCase');
        const t = cs ? svgText(cs.svg) : '';
        const lap = cs ? overlaps(cs.svg) : ['?'];
        checks.push(check(cs && !lap.length && !outside(cs.svg) && /zGWS = [\d.]+, H = [\d.]+, T = [\d.]+/.test(t) && !/\d · [A-Za-z]/.test(t.replace(/0\.2 · H/, '')),
          `Fallskizze, T = ${T}: Randbeschriftungen frei, Wertezeile mit Komma${lap.length ? ` – überdeckt: ${lap.join('; ')}` : ''}`));
      }
      const noW = sheetModel('spundwand-anker', (m) => { m.gws = null; });
      const noWCase = figures(solve(noW).html).find((f) => f.kind === 'sheetCase');
      checks.push(check(!noWCase || /H = [\d.]+, T = [\d.]+/.test(svgText(noWCase.svg)), 'Fallskizze ohne Grundwasser: Wertezeile mit Komma'));

      // B9: Einbindetiefe – beide Marken (T_erf aus Kap. 8, t_hyd aus dem Grundbruch) beschriftet, auch dicht beieinander
      for (const [name, model] of [['Beispiel verankert', exampleModel('spundwand-anker')], ['GWS 1', sheetModel('spundwand-anker', (m) => { m.gws = 1; })], ['T = 0', frames[2][1]], ['u = 3, GWS 1', frames[3][1]]]) {
        const gov = figures(solve(model, { style: 'hatch' }).html).filter((f) => f.kind === 'embedment').pop();
        const t = gov ? svgText(gov.svg) : '';
        const lap = gov ? overlaps(gov.svg) : ['?'];
        checks.push(check(gov && /Terf = [\d.]+/.test(t) && /thyd = [\d.]+/.test(t) && /Tmassg = [\d.]+/.test(t) && !lap.length, `${name}: T_erf, t_hyd und T_massg beschriftet, ohne Überdeckung${lap.length ? ` (${lap.join('; ')})` : ''}`));
      }

      // B10: Tabellenschema – die Unterzeile sagt, ob die Beiwerte eingegeben sind
      const offPhi = sheetModel('spundwand-anker', (m) => { m.layers.forEach((l) => { l.phi = 31; }); });
      const filled = figures(solve(offPhi).html).find((f) => f.kind === 'sheetTable');
      const empty = clone(offPhi);
      Object.assign(empty.sheetPile, { coefAlpha: null, coefBeta: null, coefDelta: null });
      const emptyRes = solve(empty);
      const blank = figures(emptyRes.html).find((f) => f.kind === 'sheetTable');
      checks.push(check(filled && svgText(filled.svg).includes('α = 1.37, β = 0.183, δ = 290 ‰ = 0.290') && /selbst eingegeben/.test(svgText(filled.svg)), 'Tabellenschema mit Beiwerten: Werte mit Komma und Endnullen, Unterzeile „selbst eingegeben“'));
      checks.push(check(blank && !/\d\.\d/.test(svgText(blank.svg)) && /noch nicht eingegeben/.test(svgText(blank.svg)) && /fehlen noch/.test(svgText(blank.svg)), 'Tabellenschema ohne Beiwerte: keine Zahl, Unterzeile sagt, dass die Beiwerte fehlen'));

      // B13: keine toten Verknüpfungen – jede Zeile hat ihren Teil im Bild und jeder Teil seine Zeile
      for (const [name, res] of [['T = 0', solve(frames[2][1])], ['ohne Grundwasser', solve(noW)], ['φ = 31 ohne Beiwerte', emptyRes], ['H = 0.3', solve(low)], ['u = 3, GWS 1', solve(frames[3][1])]]) {
        const trouble = [];
        for (const st of res.html.split('<section class="sol-step').slice(1)) {
          const fig = st.match(/<figure class="sol-sk"[^>]*>([\s\S]*?)<\/figure>/);
          if (!fig) continue;
          const kind = (fig[0].match(/data-sk="(\w+)"/) || [])[1];
          const rows = skIds(st.replace(fig[0], ''));
          const inSvg = skIds(fig[1]);
          const dead = rows.filter((r) => !inSvg.includes(r));
          const lone = inSvg.filter((r) => !rows.includes(r));
          if (dead.length) trouble.push(`${kind}: Zeile ${dead.join(',')} ohne Teil`);
          if (lone.length) trouble.push(`${kind}: Teil ${lone.join(',')} ohne Zeile`);
        }
        checks.push(check(!trouble.length, `${name}: Zeilen und Teile der Skizzen gehören paarweise zusammen${trouble.length ? ` – ${trouble.slice(0, 4).join('; ')}` : ''}`));
      }

      // Trennzeichen: Wertezeilen mit Komma (Malpunkte nur in Formeln wie „0.2 · H“ und „γ_w · h_w“)
      const sys = figures(solve(exampleModel('spundwand-anker')).html).find((f) => f.kind === 'sheetSystem');
      checks.push(check(sys && /φ = 32\.5°, γ = 20, c = 0/.test(svgText(sys.svg)), 'Systemskizze: Bodenzeile „φ = …°, γ = …, c = …“ mit Komma'));
      const tot = figures(solve(exampleModel('start'), { mode: 'explain' }).html).filter((f) => f.kind === 'total');
      checks.push(check(tot.length && tot.every((f) => !/\d · z = /.test(svgText(f.svg))), 'Summenskizze: Zusatzangabe „E, z = …“ mit Komma'));
      groups.push({ title: 'Lösungsskizze: Spundwand – Rahmen, Beschriftung, Verknüpfung, Wertezeilen', checks });
    }
  } finally {
    closed.forEach((key) => setSketchOpen(key, true));
    setLanguage(before, { store: false });
  }
  return groups;
}
