// Systemskizze von Fachwerker Web als SVG-String (ohne DOM, in Node testbar).
//
// drawFigure(model, result, view) → { svg, frame }
//   model  Datenmodell (model.js), result solveTruss(model) oder null (dann ohne Ergebnis)
//   frame  Abbildung Modell (m, z nach oben) ↔ Bild (px, y nach unten) für den Editor:
//          { width, height, scale, zoom, pan, toScreen(x, z) → [px, py], toModel(px, py) → [x, z],
//            fit, visible, loads, base }
//
// Aussehen und Technik wie die Skizze von StatiCulator Web: gleiche Strichstärken, Pfeile, Lagersymbole, Schrift,
// Massketten (shared/dimension.js), Raster und Markierung über data-ref (shared/app.css). Darstellung wie im Kurs:
// Zug/Druck-Dreiecke an den Stabenden, Nullstab mit „//“, Reaktionen in tatsächlicher Richtung mit Betrag.
// Die hellen Farben stehen als Attribut am Element (Export und Druck ohne CSS; Stabfarben aus js/colors.js, gleich wie
// im Krafteck); css/figure.css bildet sie im dunklen Thema über Klassen und Variablen ab.
//
// Ablauf: Zuerst wird je Knoten geplant, was um ihn herum liegt (Lager, Reaktionen, Lastpfeile) – das hängt nicht vom
// Massstab ab. Daraus folgen die Ränder und der Massstab. Dann werden alle Formen gezeichnet und als Hindernisse
// gemerkt; zuletzt bekommt jede Beschriftung die erste Stelle aus ihrer Kandidatenliste, die nichts überdeckt.
import { L } from './i18n.js';
import { nodeLabel, barLabel, loadLabel, supportLetters, normAngle } from './model.js';
import { COLORS as FORCE_COLORS, barColor as ownBarColor, barColorDark as ownBarColorDark } from './colors.js';
import { label, fixed, grouped, length as lengthText, escapeHtml } from '../shared/format.js';
import { DIM_STYLE, dimSlash, dimLine, extLine } from '../shared/dimension.js';
import { sketchTheme, normalizeSketchStyle, fontScaleOf as pageFontScale, textGrow, sketchMaxHeight, NODE_R, BAR_W, barBodySvg, zeroMarkSvg, nodeStrokeWidth } from './sketch-style.js';

// Helle Zeichenfarben (Attribute). Kraftfarben aus js/colors.js; die dunklen Gegenstücke stehen in css/figure.css.
export const COLORS = {
  ink: '#1f2933', // Knoten, Lager, Beschriftung
  member: '#52606d', // Schraffur der Lager
  muted: '#64748b', // Koordinatenkreuz, Legende
  tension: FORCE_COLORS.tension, // Zug (Desktop-Ton)
  compression: FORCE_COLORS.compression, // Druck (Desktop-Ton)
  tensionInk: FORCE_COLORS.tensionInk, // Schrift Zug auf hellem Grund
  compressionInk: FORCE_COLORS.compressionInk, // Schrift Druck auf hellem Grund
  zero: FORCE_COLORS.zero, // Nullstab
  unsolved: FORCE_COLORS.unsolved, // Stab ohne Ergebnis
  reaction: FORCE_COLORS.reaction, // Lagerreaktionen
  load: FORCE_COLORS.load, // Lasten
  cut: '#7c3aed', // Ritterschnitt
  mechanism: '#d0312d', // beweglicher Teil (labil), Eingabefehler
  redundant: '#b45309', // überzählige Stäbe (statisch unbestimmt)
  preview: FORCE_COLORS.accent, // Akzent Blau: Gummiband beim Zeichnen, Masse der Auswahl
  paper: '#ffffff', // Hintergrund von Knoten, Symbolen und Wertschildern
};

// Zeichenstil der laufenden Zeichnung (js/sketch-style.js): drawFigure setzt TH und PAL aus view.style, die Helfer
// lesen sie. „Einfach“ hat genau die Farben von COLORS.
let TH = sketchTheme('simple');
let PAL = TH.pal;

const HIT_R = 9; // Trefferkreis zum Ziehen (Klasse vertex)
// Knotenkreis NODE_R, Druckband BAND_HALF und Stablinie BAR_W: js/sketch-style.js (gleich im Lageplan des Cremonaplans)
const HIT_W = 14; // unsichtbare Trefferlinie
const LOAD_GAP = NODE_R + 2.5; // Pfeilspitze bis Knotenmitte
const TRI_AT = NODE_R + 13; // Mitte der Zug/Druck-Dreiecke ab Knotenmitte
const TRI_HALF = 5.5; // halbe Länge der Dreiecke (Merkmal neben der Farbe, auch in Graustufen)
const TRI_WING = 4.6; // halbe Breite
// Lastpfeil 56 px, Reaktionspfeile 44/60 px (schmal 40, 34/46): fest, nicht massstäblich, siehe sizesFor
const SUPPORT_BASE = 38; // Knoten bis Ecke des Reaktionsstapels (unter dem Lagersymbol)
const TOP_BAND = 44; // oben: Koordinatenkreuz und Legende
const SIDE_MIN = 14;
const DEG = Math.PI / 180;

const r1 = (v) => Math.round(v * 10) / 10;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Zug/Druck-Dreieck für einen Stab von lenPx Bildpunkten: { half, wing, at } oder null (zu kurz für Pfeile)
export function triangleSize(lenPx) {
  if (!fin(lenPx)) return null;
  const half = Math.min(TRI_HALF, Math.max(3, 0.075 * lenPx));
  const k = half / TRI_HALF;
  const at = NODE_R + half + (TRI_AT - NODE_R - TRI_HALF) * k;
  return lenPx >= 2 * (at + half) + 6 ? { half, wing: TRI_WING * k, at } : null;
}

// ---------------------------------------------------------------- Werte

// Anzeige-Null (Desktop-Fix L5): ein Wert, der mit den eingestellten Dezimalen 0 ergibt, gilt als 0.
export function isDisplayZero(value, decimals = 2) {
  return Math.abs(value) < 0.5 * Math.pow(10, -decimals);
}

// Zustand eines Stabs für Farbe und Klasse: 'tension' | 'compression' | 'zero' | 'plain' (ohne Ergebnis). Nullstab nur
// bei echter 0 (RE-1); eine Kraft, die nur gerundet 0 ergibt, bleibt Zug bzw. Druck (Text „+0.00“ bzw. „−0.00“).
export function barState(N, decimals = 2) {
  if (!fin(N)) return 'plain';
  if (N === 0) return 'zero';
  return N > 0 ? 'tension' : 'compression';
}

// Stabkraft mit Vorzeichen: „+12.50“, „−6.40“, „0“; ab 1 000 mit Tausendertrennung wie in den Tabellen: „−1 250.00“
export function forceText(N, decimals = 2) {
  if (!fin(N)) return '–';
  if (N === 0) return '0';
  // gerundet 0, aber kein Nullstab: Vorzeichen bleibt sichtbar
  if (isDisplayZero(N, decimals)) return `${N > 0 ? '+' : '−'}${fixed(0, decimals)}`;
  return `${N > 0 ? '+' : ''}${grouped(N, decimals)}`;
}

// Masszahl wie im Kurs immer mit 2 Dezimalen (4.00, 2.50, 1.46), in einer Kette also einheitlich
export function dimText(value) {
  if (!fin(value)) return '–';
  return fixed(value, 2);
}

// Längen ab 1000 m mit schmalem Leerzeichen getrennt wie die Kräfte („1 250.00“); Text aus fixed/lengthText
export const groupLength = (text) => text.replace(/^(-?)(\d{4,})/, (m, sign, int) => `${sign ? '−' : ''}${int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')}`);

// Masskette (ZE-13): Teilmasse mit so vielen Stellen wie die Koordinaten (0.625 statt 0.63, höchstens 3); was dann
// noch gerundet werden muss (Drittel), wird nach dem grössten Rest verteilt, damit die Teilmasse das Gesamtmass ergeben
// (3.33 + 3.33 + 3.34 = 10.00 statt 3 × 3.33).
export function chainTexts(parts) {
  const exactAt = (v, d) => Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-6;
  const fine = parts.every((v) => exactAt(v, 2)) ? 2 : parts.every((v) => exactAt(v, 3)) || parts.some((v) => !exactAt(v, 2) && exactAt(v, 3)) ? 3 : 2;
  const f = 10 ** fine;
  const total = parts.reduce((a, v) => a + v, 0);
  const units = Math.round(total * f + 1e-9);
  const scaled = parts.map((v) => Math.max(0, v) * f);
  const ints = scaled.map((v) => Math.floor(v + 1e-6));
  let missing = units - ints.reduce((a, v) => a + v, 0);
  const order = scaled.map((v, i) => [v - ints[i], i]).sort((p, q) => q[0] - p[0] || p[1] - q[1]);
  for (let k = 0; missing > 0 && k < order.length; k++, missing--) ints[order[k][1]] += 1;
  const show = (u) => groupLength(lengthText(u / f, 2));
  return { parts: ints.map(show), total: show(units) };
}

// ---------------------------------------------------------------- Text

// Genaue Textbreite (Canvas), ausserhalb des Browsers eine Schätzung je Zeichen
let measureContext = null;
function textWidth(content, size, weight) {
  const text = String(content);
  if (!text) return 0;
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    if (measureContext === null) {
      try {
        measureContext = document.createElement('canvas').getContext('2d') || false;
      } catch {
        measureContext = false;
      }
    }
    if (measureContext) {
      measureContext.font = `${fontWeight(weight) || 400} ${size}px ${TH.serif ? TH.font : 'system-ui, -apple-system, "Segoe UI", sans-serif'}`;
      return measureContext.measureText(text).width;
    }
  }
  let w = 0;
  for (const ch of text) {
    if (/[0-9]/.test(ch)) w += 0.56;
    else if (ch === '\u202f') w += 0.14; // schmales Leerzeichen der Tausendertrennung (im Browser ≈ 0.14 em)
    else if (/[.,:;' ]/.test(ch)) w += 0.28;
    else if (/[+=−\-–]/.test(ch)) w += 0.58;
    else if (/[A-Z]/.test(ch)) w += 0.66;
    else w += 0.52;
  }
  return w * size * (weight && weight >= 600 ? 1.05 : 1);
}

// Schriftstärke im Stil: Serifenschrift (Lehrbuch, Sepia) nur normal oder fett (halbfett wirkt dort zu schwer)
function fontWeight(weight) {
  if (!TH.serif || !weight) return weight;
  return weight >= 700 ? 700 : undefined;
}

// Formelzeichen kursiv (Stile mit italic): Namen mit Index (O₁, F₂, A_z) und einzelne Buchstaben (A, x, z)
const italicName = (p, plain) => TH.italic && !plain && /^[A-Za-z]+$/.test(p.base) && (p.sub ? true : p.base.length === 1);

// Name mit tiefgestelltem Index: „S1“ → S₁, „D1'“ → D₁′, „A_x“ → A mit x. Reine Zahlen und römische Ziffern
// bleiben, wie sie sind.
function splitName(name) {
  // Strich am Ende als Zeichen ′ (Kurs: symmetrische Gegenstücke 1', O1', D2')
  const t = String(name ?? '').replace(/'+$/, (s) => '′'.repeat(s.length));
  let m = t.match(/^([A-Za-z]+)(\d+)(′*)$/);
  if (m) return { base: m[1], sub: m[2], rest: m[3] };
  m = t.match(/^([^\s_]+)_([^\s_]+)$/);
  if (m) return { base: m[1], sub: m[2], rest: '' };
  return { base: t, sub: '', rest: '' };
}

// Strich direkt am Buchstaben, dann der Index: D′₂ (wie im Lösungsweg)
function richSvg(name, tail, size, plain = false) {
  const p = splitName(name);
  const it = italicName(p, plain);
  const base = it ? `<tspan font-style="italic">${escapeHtml(p.base + p.rest)}</tspan>` : escapeHtml(p.base + p.rest);
  if (!p.sub) return it ? base + escapeHtml(tail) : escapeHtml(p.base + p.rest + tail);
  const shift = r1(size * 0.28);
  return `${base}<tspan dy="${shift}" font-size="${r1(size * 0.78)}">${escapeHtml(p.sub)}</tspan>`
    + `<tspan dy="${-shift}">${escapeHtml(tail)}</tspan>`;
}

function richWidth(name, tail, size, weight) {
  const p = splitName(name);
  return textWidth(p.base + p.rest + tail, size, weight) + (p.sub ? textWidth(p.sub, size * 0.78, weight) : 0);
}

// <text> mit hellem Saum (paint-order), Inhalt = Name (mit Index) + Rest
function textSvg(x, y, name, tail, { size = 12, color = PAL.ink, weight, anchor = 'middle', cls = '', attrs = '', halo = true, plain = false } = {}) {
  const fw = fontWeight(weight);
  const w = fw ? ` font-weight="${fw}"` : '';
  const c = cls ? ` class="${cls}"` : '';
  const h = halo ? ` paint-order="stroke" stroke="${PAL.paper}" stroke-width="3" stroke-linejoin="round"` : '';
  return `<text${c} x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}" font-size="${size}" fill="${color}"${w}${attrs}${h}>${richSvg(name, tail, size, plain)}</text>`;
}

// ---------------------------------------------------------------- Pfeile (wie StatiCulator)

// Schlankes, gefülltes Dreieck (Länge head, Breite ≈ 0.7 · head); der Schaft endet an dessen Fuss.
export function arrowHeadPath(x, y, angle, head = 9) {
  const half = head * 0.36;
  const bx = x - head * Math.cos(angle);
  const by = y - head * Math.sin(angle);
  const px = -Math.sin(angle) * half;
  const py = Math.cos(angle) * half;
  return `M${r1(x)},${r1(y)} L${r1(bx + px)},${r1(by + py)} L${r1(bx - px)},${r1(by - py)} Z`;
}

function arrowSvg(x1, y1, x2, y2, color, width = 1.7, head = 9, dash = '') {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const ex = x2 - (head - 0.5) * Math.cos(angle);
  const ey = y2 - (head - 0.5) * Math.sin(angle);
  const d = dash ? ` stroke-dasharray="${dash}"` : '';
  return `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(ex)}" y2="${r1(ey)}" stroke="${color}" stroke-width="${width}" stroke-linecap="butt"${d}/>`
    + `<path d="${arrowHeadPath(x2, y2, angle, head)}" fill="${color}" stroke="${color}" stroke-width="0.5" stroke-linejoin="miter"/>`;
}

// ---------------------------------------------------------------- Kollisionsfreie Beschriftung

// Alle Hindernisse und Beschriftungen sind gedrehte Rechtecke (Mitte, halbe Seiten, Winkel); Überdeckung nach dem
// Trennachsensatz. Strecken sind schmale Rechtecke, Kreise Quadrate.
function makeBox(cx, cy, hw, hh, ang = 0) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const ex = hw * Math.abs(c) + hh * Math.abs(s);
  const ey = hw * Math.abs(s) + hh * Math.abs(c);
  return { cx, cy, hw, hh, c, s, ang, x1: cx - ex, x2: cx + ex, y1: cy - ey, y2: cy + ey };
}

// Eindringtiefe zweier gedrehter Rechtecke (0 = berühren sich nicht)
function depthOf(a, b) {
  if (a.x2 <= b.x1 || b.x2 <= a.x1 || a.y2 <= b.y1 || b.y2 <= a.y1) return 0;
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  let min = Infinity;
  for (const [ax, ay] of [[a.c, a.s], [-a.s, a.c], [b.c, b.s], [-b.s, b.c]]) {
    const dist = Math.abs(dx * ax + dy * ay);
    const ra = a.hw * Math.abs(a.c * ax + a.s * ay) + a.hh * Math.abs(-a.s * ax + a.c * ay);
    const rb = b.hw * Math.abs(b.c * ax + b.s * ay) + b.hh * Math.abs(-b.s * ax + b.c * ay);
    const depth = ra + rb - dist;
    if (depth <= 0) return 0;
    if (depth < min) min = depth;
  }
  return min;
}

function createPlacer(width, height) {
  const items = [];
  const placed = [];
  // Raster für die Suche (Zellen à 64 px), damit grosse Fachwerke schnell bleiben
  const CELL = 64;
  const cells = new Map();
  const span = (b) => [Math.floor(b.x1 / CELL), Math.floor(b.x2 / CELL), Math.floor(b.y1 / CELL), Math.floor(b.y2 / CELL)];
  let stamp = 0;
  const near = (b, fn) => {
    stamp++;
    const [i1, i2, j1, j2] = span(b);
    for (let i = i1; i <= i2; i++) {
      for (let j = j1; j <= j2; j++) {
        const list = cells.get(`${i},${j}`);
        if (!list) continue;
        for (const it of list) {
          if (it.stamp === stamp) continue;
          it.stamp = stamp;
          fn(it);
        }
      }
    }
  };
  const index = (it) => {
    const [i1, i2, j1, j2] = span(it);
    // ausserhalb des Bildes nur bis zwei Zellen über den Rand (Stellen dort kosten ohnehin 100000)
    for (let i = Math.max(i1, -2); i <= Math.min(i2, Math.ceil(width / CELL) + 2); i++) {
      for (let j = Math.max(j1, -2); j <= Math.min(j2, Math.ceil(height / CELL) + 2); j++) {
        const key = `${i},${j}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(it);
      }
    }
  };
  const add = (box, weight, text, owner) => {
    const it = Object.assign(box, { weight, text, owner, stamp: 0 });
    items.push(it);
    index(it);
  };
  const outside = (b) => b.x1 < 2 || b.x2 > width - 2 || b.y1 < 2 || b.y2 > height - 2;
  let heaviest = 0;
  const cost = (b, ignore) => {
    let total = outside(b) ? 100000 : 0;
    heaviest = total ? 100 : 0;
    near(b, (it) => {
      if (ignore !== undefined && it.owner === ignore) return;
      const d = depthOf(b, it);
      if (d > 0) {
        total += it.weight * (1 + d);
        if (d > 1.5) heaviest = Math.max(heaviest, it.weight);
      }
    });
    return total;
  };
  const textHit = (b) => {
    let hit = false;
    near(b, (it) => {
      if (!hit && it.text && depthOf(b, it) > 0) hit = true;
    });
    return hit;
  };
  return {
    rect(x1, y1, x2, y2, weight = 4, owner) {
      add(makeBox((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2), weight, false, owner);
    },
    circle(cx, cy, radius, weight = 6, owner) {
      add(makeBox(cx, cy, radius, radius), weight, false, owner);
    },
    segment(x1, y1, x2, y2, pad = 2, weight = 2, owner) {
      const len = Math.hypot(x2 - x1, y2 - y1);
      add(makeBox((x1 + x2) / 2, (y1 + y2) / 2, len / 2, pad, Math.atan2(y2 - y1, x2 - x1)), weight, false, owner);
    },
    // gesetzte Beschriftungen mit Kennung (frame.labels)
    placed,
    // Stand merken und später dorthin zurück (zweiter Versuch für die Stabschilder)
    mark() {
      return { items: items.length, placed: placed.length };
    },
    reset(mark) {
      items.length = mark.items;
      placed.length = mark.placed;
      cells.clear();
      for (const it of items) index(it);
    },
    // Unterkante aller Elemente (ohne die Schnittlinie, die der Zeiger frei zieht)
    extentBottom() {
      let bottom = -Infinity;
      for (const it of items) if (!it.loose && it.y2 > bottom) bottom = it.y2;
      return bottom;
    },
    // Element ohne Einfluss auf die Bildhöhe (Schnittlinie)
    loose() {
      if (items.length) items[items.length - 1].loose = true;
    },
    // Läuft eine dünne Strecke durch eine Beschriftung? (Bezugslinien)
    segmentHitsText(x1, y1, x2, y2) {
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (!(len > 0.5)) return false;
      const box = makeBox((x1 + x2) / 2, (y1 + y2) / 2, len / 2, 0.8, Math.atan2(y2 - y1, x2 - x1));
      let hit = false;
      near(box, (it) => {
        if (!hit && it.text && depthOf(box, it) > 0.3) hit = true;
      });
      return hit;
    },
    // Rechter Rand aller Elemente in einem waagrechten Band (für das Höhenmass)
    extentRight(y1, y2) {
      let right = -Infinity;
      for (const it of items) if (it.y2 >= y1 && it.y1 <= y2 && it.x2 > right) right = it.x2;
      return right;
    },
    // Rechte Kante der Beschriftungen, die auf der Höhe y zwischen x1 und x2 liegen (Masshilfslinie beginnt danach)
    // Teile einer waagrechten bzw. senkrechten Linie ohne Beschriftung (Masshilfslinien laufen nicht durch Schrift)
    freeParts(x1, y1, x2, y2) {
      const horizontal = Math.abs(y2 - y1) < Math.abs(x2 - x1);
      const lo = horizontal ? Math.min(x1, x2) : Math.min(y1, y2);
      const hi = horizontal ? Math.max(x1, x2) : Math.max(y1, y2);
      const at = horizontal ? y1 : x1;
      const cuts = [];
      for (const it of items) {
        if (!it.text) continue;
        const [a1, a2, b1, b2] = horizontal ? [it.x1, it.x2, it.y1, it.y2] : [it.y1, it.y2, it.x1, it.x2];
        if (at < b1 - 1 || at > b2 + 1 || a2 < lo || a1 > hi) continue;
        cuts.push([a1 - 2, a2 + 2]);
      }
      cuts.sort((p, q) => p[0] - q[0]);
      const parts = [];
      let from = lo;
      for (const [c1, c2] of cuts) {
        if (c1 > from) parts.push([from, Math.min(c1, hi)]);
        from = Math.max(from, c2);
        if (from >= hi) break;
      }
      if (from < hi) parts.push([from, hi]);
      return parts.filter(([p, q]) => q - p > 3).map(([p, q]) => (horizontal ? [p, at, q, at] : [at, p, at, q]));
    },
    free(x1, y1, x2, y2) {
      return cost(makeBox((x1 + x2) / 2, (y1 + y2) / 2, (x2 - x1) / 2, (y2 - y1) / 2)) === 0;
    },
    // Beste Stelle ohne sie zu belegen: { c, box, cost, onText }
    best(candidates, w, h, ignore, extra) {
      let best = null;
      for (const c of candidates) {
        if (!c || !fin(c.cx) || !fin(c.cy)) continue;
        const box = makeBox(c.cx, c.cy, w / 2, h / 2, c.ang || 0);
        let k = cost(box, ignore);
        const hit = heaviest;
        if (extra) k += extra(c);
        if (!best || k < best.cost - 1e-9) best = { c, box, cost: k, heaviest: hit };
        if (k === 0) break;
      }
      if (best) {
        best.onText = best.cost > 0 && textHit(best.box);
        // „hart“: liegt auf einem Knoten, Lager, Nullstab-Zeichen oder einer Beschriftung (nicht nur auf einem Stab)
        best.hard = best.heaviest >= 5;
      }
      return best;
    },
    // candidates: [{ cx, cy, ang }]; w, h: Kastengrösse. Wählt die erste freie Stelle, sonst die mit den kleinsten
    // Kosten. Liegt die beste Stelle noch auf einer anderen Beschriftung, wird rundherum weiter gesucht – höchstens
    // reach px weit (Knotennamen: nah am Knoten, sonst gehört der Name scheinbar zu etwas anderem). optional: liegt
    // auch die gefundene Stelle noch auf einer Beschriftung, entfällt der Text (dichte Skizze).
    place(candidates, w, h, { ignore, search = true, tag, reach = Infinity, optional = false } = {}) {
      let best = this.best(candidates, w, h, ignore);
      if (!best) return null;
      if (search && best.cost > 0 && textHit(best.box)) {
        let found = null;
        for (const base of [best.c, ...candidates]) {
          for (const dy of [0, -14, 14, -28, 28, -42, 42, -56, 56]) {
            for (const dx of [0, 24, -24, 48, -48, 72, -72, 100, -100]) {
              if (Math.hypot(dx, dy) > reach) continue;
              const c = { ...base, cx: base.cx + dx, cy: base.cy + dy };
              const box = makeBox(c.cx, c.cy, w / 2, h / 2, c.ang || 0);
              if (outside(box) || textHit(box)) continue;
              const k = cost(box, ignore);
              if (!found || k < found.cost) found = { c, box, cost: k };
            }
          }
          if (found) break;
        }
        if (found) best = found;
      }
      // optional: entfällt auf einer Beschriftung, einem Knoten, Lager oder der Legende (Stäbe darunter sind erlaubt)
      if (optional && cost(best.box, ignore) > 0 && (heaviest >= 5 || textHit(best.box))) return null;
      add(makeBox(best.box.cx, best.box.cy, best.box.hw + 2, best.box.hh + 1, best.box.ang), 8, true);
      if (tag) placed.push({ tag, cx: best.box.cx, cy: best.box.cy, w, h, ang: best.box.ang || 0 });
      return best.c;
    },
  };
}

// Kasten der Grösse w × h ganz auf der Seite d (Einheitsvektor) von p, mit Abstand gap
function beside(p, d, w, h, gap = 4) {
  const e = gap + (Math.abs(d[0]) * w) / 2 + (Math.abs(d[1]) * h) / 2;
  return { cx: p[0] + d[0] * e, cy: p[1] + d[1] * e };
}

const unit = (x, y) => {
  const l = Math.hypot(x, y);
  return l > 0 ? [x / l, y / l] : [1, 0];
};
const angleOf = (v) => Math.atan2(v[1], v[0]);
const angDist = (a, b) => {
  let d = Math.abs(a - b) % (2 * Math.PI);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return d;
};

// ---------------------------------------------------------------- Ansicht

// Grössen je Breite: schmal (Handy, unter 520 px) kürzere Pfeile, kleinere Schrift, knappere Texte
// Schriftfaktor f (Knöpfe A−/A+ der Oberfläche): Die Skizze gilt als um f schmaler (früher knapp bzw. nur Stabnamen),
// Schrift und Pfeile wachsen halb so stark mit (150 % → 125 %), sonst wäre sie am Handy überfüllt.
function sizesFor(width, f = 1) {
  const grow = textGrow(f);
  const base = width / f < 520
    // am Handy mindestens 11 px (ZE-2; vorher Beschriftungen 10.5, Stabschilder 10 px)
    ? { compact: true, load: 40, react: 34, reactSide: 46, label: 11, value: 11, node: 11, letter: 12.5, dim: 11 }
    : { compact: false, load: 56, react: 44, reactSide: 60, label: 12, value: 11.5, node: 12.5, letter: 14, dim: DIM_STYLE.size };
  const out = { compact: base.compact, scale: grow };
  for (const [key, value] of Object.entries(base)) if (key !== 'compact') out[key] = Math.round(value * grow * 10) / 10;
  return out;
}

// Schriftfaktor: view.fontScale, sonst im Browser der CSS-Zoom auf <html> (shared/ui-prefs.js), sonst 1 – gleich wie
// im Cremonaplan (js/sketch-style.js)
const fontScaleOf = (view) => pageFontScale(view);

function refSet(value) {
  if (!value) return new Set();
  if (value instanceof Set) return new Set([...value].filter(Boolean).map(String));
  if (Array.isArray(value)) return new Set(value.filter(Boolean).map(String));
  return new Set([String(value)]);
}

function idList(value) {
  if (value instanceof Set) return [...value];
  return Array.isArray(value) ? value : [];
}

// Ansicht mit Standardwerten. Gleichbedeutende Schlüssel der Oberfläche werden ebenfalls verstanden:
// showValues = showForces, showNames = Stabnamen, grid = showGrid, marked = mechanismNodes.
function normalizeView(view, result) {
  const v = view || {};
  const num = (value, fallback) => (fin(value) ? value : fallback);
  const pick = (...values) => values.find((value) => value !== undefined);
  const labels = typeof v.labels === 'object' && v.labels !== null
    ? { nodes: v.labels.nodes !== false, bars: !!v.labels.bars }
    : v.labels === false ? { nodes: false, bars: false } : v.labels === true ? { nodes: true, bars: true }
      : { nodes: true, bars: !!v.showNames };
  const print = !!(v.print || v.export);
  const marked = pick(v.mechanismNodes, v.marked);
  const mech = marked !== undefined ? idList(marked) : (result && result.mechanism ? result.mechanism.nodes : []);
  const redundant = v.redundantBars !== undefined ? idList(v.redundantBars) : (result && result.redundant ? result.redundant.bars : []);
  const pan = Array.isArray(v.pan) && fin(v.pan[0]) && fin(v.pan[1]) ? [v.pan[0], v.pan[1]] : [0, 0];
  // ab 240 (Handy 320 px oder 375 px mit grosser Schrift: echte Kastenbreite statt verkleinerter 320, ZE-3)
  const width = Math.round(clamp(num(v.width, 800), 240, 2400));
  return {
    width,
    k: sizesFor(width, fontScaleOf(v)),
    decimals: Math.round(clamp(num(v.decimals, 2), 0, 6)),
    roman: !!v.roman,
    showForces: pick(v.showForces, v.showValues) !== false,
    showArrows: v.showArrows !== false,
    colorBy: v.colorBy === 'bar' ? 'bar' : 'sign',
    style: normalizeSketchStyle(v.style),
    showLengths: !!v.showLengths,
    showGrid: !!pick(v.showGrid, v.grid) && !print,
    gridStep: num(v.gridStep, 1) > 0 ? num(v.gridStep, 1) : 1,
    showDims: v.showDims !== false,
    showReactions: v.showReactions !== false,
    showLegend: v.showLegend !== false,
    labels,
    selection: print ? new Set() : refSet(v.selection),
    hover: print || !v.hover ? null : String(v.hover),
    hoverSource: v.hoverSource || 'figure',
    mechanismNodes: new Set(mech),
    redundantBars: new Set(redundant),
    issues: v.issues !== undefined ? (Array.isArray(v.issues) ? v.issues : []) : (result && Array.isArray(result.issues) ? result.issues : []),
    cut: v.cut && typeof v.cut === 'object' ? v.cut : null,
    preview: print ? null : v.preview || null,
    ghost: print ? null : v.ghost || null,
    print,
    zoom: clamp(num(v.zoom, 1), 0.05, 50),
    pan,
    fit: v.fit && [v.fit.x0, v.fit.x1, v.fit.z0, v.fit.z1].every(fin) ? v.fit : null,
    lock: v.frame && v.frame.base ? v.frame.base : null,
  };
}

// ---------------------------------------------------------------- Lager

// Richtung zum Boden (g) und entlang des Bodens (t) im Bild, je Lagerseite
const SUPPORT_DIRS = {
  unten: { g: [0, 1], t: [1, 0] },
  oben: { g: [0, -1], t: [1, 0] },
  links: { g: [-1, 0], t: [0, 1] },
  rechts: { g: [1, 0], t: [0, 1] },
};

// Lagersymbol in örtlichen Koordinaten (a entlang des Bodens, b vom Knoten zum Boden), wie StatiCulator:
// Dreieck 26 × 22, Festlager mit Bodenlinie und Schraffur, Loslager mit Doppelstrich (Rollen) darunter.
function supportSymbol(px, py, side, kind) {
  const { g, t } = SUPPORT_DIRS[side] || SUPPORT_DIRS.unten;
  const P = (a, b) => [px + t[0] * a + g[0] * b, py + t[1] * a + g[1] * b];
  const pt = (q) => `${r1(q[0])},${r1(q[1])}`;
  const line = (p, q, color, width, crisp) => `<line x1="${r1(p[0])}" y1="${r1(p[1])}" x2="${r1(q[0])}" y2="${r1(q[1])}" stroke="${color}" stroke-width="${width}"${crisp ? ' shape-rendering="crispEdges"' : ''}/>`;
  const los = kind === 'los';
  const ground = los ? 28 : 22;
  const parts = [];
  if (TH.tech) {
    // Normsymbol im Tuscheplan: Dreieck mittel, Bodenlinie breit, Bodenschraffur fein und dicht („///“)
    const lw = TH.lw;
    parts.push(`<path d="M${pt(P(-13, 22))} L${pt(P(0, 0))} L${pt(P(13, 22))}${los ? '' : ' Z'}" fill="${PAL.paper}" stroke="${PAL.ink}" stroke-width="${r1(lw.edge + 0.3)}" stroke-linejoin="miter" stroke-linecap="butt"/>`);
    if (los) parts.push(line(P(-15, 22), P(15, 22), PAL.ink, r1(lw.edge + 0.3), true));
    parts.push(line(P(-19, ground), P(19, ground), PAL.ink, lw.cut, true));
    for (let a = -13.5; a <= 19; a += 5.4) parts.push(line(P(a, ground + lw.cut / 2), P(a - 5.5, ground + 6.2), PAL.member, r1(lw.hatch + 0.3), false));
    const cs = [P(-20, 0), P(20, 0), P(-20, ground + 6), P(20, ground + 6)];
    const bx = cs.map((c) => c[0]);
    const by = cs.map((c) => c[1]);
    return { svg: parts.join(''), box: { x1: Math.min(...bx), y1: Math.min(...by), x2: Math.max(...bx), y2: Math.max(...by) }, depth: ground + 6 };
  }
  parts.push(`<path d="M${pt(P(-13, 22))} L${pt(P(0, 0))} L${pt(P(13, 22))}" fill="${PAL.paper}" stroke="${PAL.ink}" stroke-width="1.5" stroke-linejoin="miter" stroke-linecap="butt"/>`);
  if (los) parts.push(line(P(-15, 22), P(15, 22), PAL.ink, 1.5, true));
  parts.push(line(P(-19, ground), P(19, ground), PAL.ink, 1.5, true));
  for (let k = -3; k <= 2; k++) parts.push(line(P(k * 6.5, ground), P(k * 6.5 + 6, ground + 6), PAL.member, 1.1, false));
  const corners = [P(-20, 0), P(20, 0), P(-20, ground + 6), P(20, ground + 6)];
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const box = { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
  return { svg: parts.join(''), box, depth: ground + 6 };
}

// ---------------------------------------------------------------- Planung um jeden Knoten (massstabsfrei)

function planDecorations(model, nodes, solved, result, v) {
  // schmal und mit Legende („Kräfte [kN]“) ohne Einheit an Lasten und Reaktionen
  const unit = v.k.compact && solved && v.showLegend && model.bars.length ? '' : ' kN';
  const plans = new Map();
  for (const n of nodes.values()) plans.set(n.id, { node: n, occupied: [], bars: [], pts: [], support: null, reactions: [], loads: [] });
  // Stäbe: Richtung im Bild (z nach oben → y nach unten)
  for (const bar of model.bars) {
    const a = nodes.get(bar.a);
    const b = nodes.get(bar.b);
    if (!a || !b || a === b) continue;
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (!(L > 0)) continue;
    const angA = angleOf([b.x - a.x, -(b.z - a.z)]);
    const angB = angleOf([a.x - b.x, -(a.z - b.z)]);
    plans.get(a.id).occupied.push({ ang: angA, half: 9 * DEG });
    plans.get(b.id).occupied.push({ ang: angB, half: 9 * DEG });
    plans.get(a.id).bars.push(angA);
    plans.get(b.id).bars.push(angB);
  }
  // Schwerpunkt für die Aussenseite der Reaktionspfeile
  let cx = 0;
  let cz = 0;
  for (const n of nodes.values()) {
    cx += n.x;
    cz += n.z;
  }
  cx /= Math.max(1, nodes.size);
  cz /= Math.max(1, nodes.size);
  const letters = supportLetters(model);
  const supportSeen = new Set();
  model.supports.forEach((s, index) => {
    const plan = plans.get(s.node);
    if (!plan || supportSeen.has(s.node)) return;
    supportSeen.add(s.node);
    const dirs = SUPPORT_DIRS[s.side] || SUPPORT_DIRS.unten;
    const { g, t } = dirs;
    const depth = s.kind === 'los' ? 34 : 28;
    plan.support = { s, index, g, t, depth, letter: letters[index] };
    plan.occupied.push({ ang: angleOf(g), half: 40 * DEG });
    for (const a of [-20, 20]) for (const b of [0, depth]) plan.pts.push([t[0] * a + g[0] * b, t[1] * a + g[1] * b]);
    // Lagerreaktionen: Komponente in Lagerrichtung (normal) und quer dazu (tangential), Stapel ab der Ecke
    if (!solved || !v.showReactions) return;
    const r = result.reactions && result.reactions[index];
    if (!r) return;
    const vertical = s.side === 'unten' || s.side === 'oben';
    const comps = [
      { key: 'x', value: r.rx, vec: [1, 0] },
      { key: 'z', value: r.rz, vec: [0, -1] },
    ].filter((c) => fin(c.value) && !isDisplayZero(c.value, v.decimals));
    const corner = [g[0] * SUPPORT_BASE, g[1] * SUPPORT_BASE];
    const normalKey = vertical ? 'z' : 'x';
    const hasNormal = comps.some((c) => c.key === normalKey);
    // Aussenseite quer zum Lager: weg vom Schwerpunkt des Fachwerks
    const n = plan.node;
    const outSign = vertical ? (n.x < cx - 1e-9 ? -1 : 1) : (n.z > cz + 1e-9 ? -1 : 1);
    const tOut = [t[0] * outSign, t[1] * outSign];
    for (const c of comps) {
      const force = [c.vec[0] * c.value, c.vec[1] * c.value];
      let tail;
      let tip;
      let start;
      let far;
      let body;
      if (c.key === normalKey) {
        start = corner;
        far = [corner[0] + g[0] * v.k.react, corner[1] + g[1] * v.k.react];
        body = g;
      } else if (!vertical) {
        // Wandlager: senkrechte Komponente am Knoten selbst (über bzw. unter ihm), nicht neben der Schraffur
        start = [tOut[0] * (NODE_R + 9), tOut[1] * (NODE_R + 9)];
        far = [start[0] + tOut[0] * v.k.react, start[1] + tOut[1] * v.k.react];
        body = tOut;
      } else {
        start = hasNormal ? [corner[0] + g[0] * 6, corner[1] + g[1] * 6] : corner;
        far = [start[0] + tOut[0] * v.k.reactSide, start[1] + tOut[1] * v.k.reactSide];
        body = tOut;
      }
      const outward = force[0] * body[0] + force[1] * body[1] > 0;
      if (outward) {
        tail = start;
        tip = far;
      } else {
        tail = far;
        tip = start;
      }
      const name = `${plan.support.letter}_${c.key}`;
      const text = ` = ${grouped(Math.abs(c.value), v.decimals)}${unit}`;
      const entry = { key: c.key, normal: c.key === normalKey, wall: !vertical, withNormal: hasNormal, name, text, tail, tip, start, far, body, tOut, g, index };
      plan.reactions.push(entry);
      plan.pts.push(tail, tip);
      if (c.key !== normalKey) plan.occupied.push({ ang: angleOf([(start[0] + far[0]) / 2, (start[1] + far[1]) / 2]), half: (vertical ? 22 : 12) * DEG });
      // Platz für die Beschriftung an ihrer bevorzugten Stelle
      const w = richWidth(name, text, v.k.label, 600) + 6;
      const lh = v.k.label * 1.4;
      const p = reactionCandidates(entry, [0, 0], w, lh)[0];
      plan.pts.push([p.cx - w / 2, p.cy - lh / 2 - 1], [p.cx + w / 2, p.cy + lh / 2 + 1]);
    }
  });
  // Lasten wie im Kurs: Spitze am Knoten („zum Knoten hin“), mit load.pull Pfeilende am Knoten („vom Knoten weg“);
  // die Wirkrichtung bleibt angle. Läge der Pfeil auf einem Stab am Knoten, kommt er auf die freie Seite (er zieht
  // dann am Knoten, Richtung unverändert). Sind beide Seiten belegt oder liegt er auf einem anderen Lastpfeil, liegt
  // er parallel daneben (7 px), damit er sichtbar bleibt.
  const loadBodies = new Map();
  for (const load of model.loads) {
    const plan = plans.get(load.node);
    if (!plan || !fin(load.F) || !fin(load.angle)) continue;
    const a = normAngle(load.angle) * DEG;
    const d = [Math.cos(a), -Math.sin(a)]; // Wirkrichtung im Bild
    const onBar = (w) => plan.bars.some((b) => angDist(b, angleOf(w)) < 8 * DEG);
    let tipAtNode = load.pull !== true;
    if (onBar(tipAtNode ? [-d[0], -d[1]] : d) && !onBar(tipAtNode ? d : [-d[0], -d[1]])) tipAtNode = !tipAtNode;
    const u = tipAtNode ? [-d[0], -d[1]] : d;
    const bodies = loadBodies.get(load.node) || [...plan.bars];
    loadBodies.set(load.node, bodies);
    const same = bodies.filter((b) => angDist(b, angleOf(u)) < 7 * DEG).length;
    bodies.push(angleOf(u));
    const shift = same ? (same % 2 ? 1 : -1) * Math.ceil(same / 2) * 7 : 0;
    const off = [-u[1] * shift, u[0] * shift];
    plan.occupied.push({ ang: angleOf(u), half: 14 * DEG });
    const near = [off[0] + u[0] * LOAD_GAP, off[1] + u[1] * LOAD_GAP];
    const far = [off[0] + u[0] * (LOAD_GAP + v.k.load), off[1] + u[1] * (LOAD_GAP + v.k.load)];
    const entry = { load, u, d, tipAtNode, tail: tipAtNode ? far : near, tip: tipAtNode ? near : far, free: far };
    const name = loadLabel(model, load.id);
    entry.name = name;
    // schmal oder dicht: nur der Name, der Wert steht in der Lastentabelle (sonst verdecken die Texte die Stäbe
    // und schieben das Fachwerk vom Rand weg)
    entry.text = v.k.compact || v.dense ? '' : ` = ${grouped(load.F, v.decimals)}${unit}`;
    const w = richWidth(name, entry.text, v.k.label, 500) + 6;
    const lh = v.k.label * 1.4;
    const p = beside(far, u, w, lh);
    plan.pts.push(far, [p.cx - w / 2, p.cy - lh / 2 - 1], [p.cx + w / 2, p.cy + lh / 2 + 1]);
    plan.loads.push(entry);
  }
  // Knotenkreis und Name
  const room = v.k.node + 4;
  for (const plan of plans.values()) plan.pts.push([-room, -room], [room, room]);
  for (const plan of plans.values()) {
    const ext = { l: 0, r: 0, u: 0, d: 0 };
    for (const [dx, dy] of plan.pts) {
      ext.l = Math.max(ext.l, -dx);
      ext.r = Math.max(ext.r, dx);
      ext.u = Math.max(ext.u, -dy);
      ext.d = Math.max(ext.d, dy);
    }
    plan.ext = ext;
  }
  return plans;
}

// Unterkante bzw. rechte Kante dessen, was direkt am Knoten gezeichnet ist (Beginn der Masshilfslinien)
function drawnBelow(plan) {
  let d = NODE_R;
  if (plan.support && plan.support.g[1] > 0) d = Math.max(d, plan.support.depth);
  for (const r of plan.reactions) if ((r.normal && r.g[1] > 0) || (r.wall && !r.normal && r.tOut[1] > 0)) d = Math.max(d, r.tail[1], r.tip[1]);
  for (const l of plan.loads) if (Math.abs(l.free[0]) < 8) d = Math.max(d, l.free[1]);
  return d;
}

function drawnRight(plan) {
  let d = NODE_R;
  if (plan.support && plan.support.g[0] > 0) d = Math.max(d, plan.support.depth);
  for (const r of plan.reactions) if (r.normal && r.g[0] > 0) d = Math.max(d, r.tail[0], r.tip[0]);
  for (const l of plan.loads) if (Math.abs(l.free[1]) < 8) d = Math.max(d, l.free[0]);
  return d;
}

// ---------------------------------------------------------------- Massstab und Abbildung

// Dichte Skizze: mittlere Stablänge am Bildschirm unter DENSE_PX. Dann wie am Handy knapp beschriften (Lasten nur
// mit Namen, Stabschilder erst mit Wert, sonst nur Namen, sonst keine). Der Massstab wird hier nur geschätzt (Rand
// je Seite rund 60 px, Höhe wie computeBase); gezoomt zählt der festgehaltene Massstab mal Zoom.
export const DENSE_PX = 70;
function denseFigure(model, nodes, v) {
  const lengths = [];
  for (const bar of model.bars) {
    const a = nodes.get(bar.a);
    const b = nodes.get(bar.b);
    if (a && b && a !== b) lengths.push(Math.hypot(b.x - a.x, b.z - a.z));
  }
  if (lengths.length < 2) return { dense: false, meanPx: Infinity };
  const mean = lengths.reduce((s, l) => s + l, 0) / lengths.length;
  let s;
  if (v.lock && fin(v.lock.scale)) {
    s = v.lock.scale * v.zoom;
  } else {
    const list = [...nodes.values()];
    const fit = v.fit || { x0: Math.min(...list.map((n) => n.x)), x1: Math.max(...list.map((n) => n.x)), z0: Math.min(...list.map((n) => n.z)), z1: Math.max(...list.map((n) => n.z)) };
    const spanX = fit.x1 - fit.x0;
    const spanZ = fit.z1 - fit.z0;
    const maxH = sketchMaxHeight(v.width);
    s = Infinity;
    if (spanX > 1e-9) s = Math.max(1e-6, v.width - 120) / spanX;
    if (spanZ > 1e-9) s = Math.min(s, maxH / spanZ);
    if (!Number.isFinite(s)) return { dense: false, meanPx: Infinity };
    s *= v.zoom;
  }
  return { dense: mean * s < DENSE_PX, meanPx: mean * s };
}

function computeBase(nodesList, plans, v) {
  const W = v.width;
  let fit = v.fit;
  if (!fit) {
    if (nodesList.length) {
      const xs = nodesList.map((n) => n.x);
      const zs = nodesList.map((n) => n.z);
      fit = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    } else {
      fit = { x0: 0, x1: 10, z0: 0, z1: 4 };
    }
  }
  const spanX = fit.x1 - fit.x0;
  const spanZ = fit.z1 - fit.z0;
  const inside = nodesList.filter((n) => n.x >= fit.x0 - 1e-9 && n.x <= fit.x1 + 1e-9 && n.z >= fit.z0 - 1e-9 && n.z <= fit.z1 + 1e-9);
  const xValues = new Set(inside.map((n) => n.x)).size;
  const zValues = new Set(inside.map((n) => n.z)).size;
  const dimRight = v.showDims && zValues >= 2 ? 52 : 0;
  // Höhe der Zeichnung höchstens etwa die halbe Breite (hohe Türme und kleine Konsolen werden nicht riesig)
  const maxH = sketchMaxHeight(W);
  const margins = (s) => {
    let left = SIDE_MIN;
    let right = SIDE_MIN;
    let up = 0;
    let down = 0;
    for (const n of inside) {
      const e = plans.get(n.id).ext;
      left = Math.max(left, e.l + 6 - (n.x - fit.x0) * s);
      right = Math.max(right, e.r + 6 - (fit.x1 - n.x) * s);
      up = Math.max(up, e.u + 4 - (fit.z1 - n.z) * s);
      down = Math.max(down, e.d - (n.z - fit.z0) * s);
    }
    if (!inside.length) {
      left = 40;
      right = 40;
    }
    return { left, right: right + dimRight, up, down };
  };
  let s = 60;
  let m = margins(s);
  for (let i = 0; i < 4; i++) {
    let next = Infinity;
    if (spanX > 1e-9) next = Math.max(1e-6, (W - m.left - m.right) / spanX);
    if (spanZ > 1e-9) next = Math.min(next, maxH / spanZ);
    if (!Number.isFinite(next)) next = 60;
    s = Math.max(next, 1e-6);
    m = margins(s);
  }
  // waagrecht mittig im verfügbaren Platz, oben unter dem Band für Koordinatenkreuz und Legende
  let ox = m.left + Math.max(0, (W - m.left - m.right - spanX * s) / 2);
  let oy = TOP_BAND + m.up;
  // (fast) leeres Blatt oder fester Ausschnitt beim Zeichnen: Mindesthöhe, Platz für die Meterzahlen links und unten,
  // Ausschnitt in der Mitte der Fläche
  let minH = 0;
  if (v.roomy) {
    minH = Math.max(320, Math.round(0.55 * W));
    const left = Math.max(m.left, 38);
    const right = Math.max(m.right, 16);
    const bottom = Math.max(m.down, 34);
    if (spanX > 1e-9) s = Math.min(s, Math.max(1e-6, (W - left - right) / spanX));
    if (spanZ > 1e-9) s = Math.min(s, Math.max(1e-6, (minH - oy - bottom) / spanZ));
    ox = left + Math.max(0, (W - left - right - spanX * s) / 2);
    oy += Math.max(0, (minH - oy - bottom - spanZ * s) / 2);
  }
  const cxPx = ox + (spanX * s) / 2;
  const cyPx = oy + (spanZ * s) / 2;
  return { width: W, scale: s, cx: cxPx, cy: cyPx, xm: (fit.x0 + fit.x1) / 2, zm: (fit.z0 + fit.z1) / 2, fit, down: m.down, xValues, minH };
}

function makeFrame(base, zoom, pan, height) {
  const s = base.scale * zoom;
  const toScreen = (x, z) => [base.cx + (x - base.xm) * s + pan[0], base.cy - (z - base.zm) * s + pan[1]];
  const toModel = (px, py) => [base.xm + (px - pan[0] - base.cx) / s, base.zm - (py - pan[1] - base.cy) / s];
  const [vx0, vz1] = toModel(0, 0);
  const [vx1, vz0] = toModel(base.width, height);
  return {
    width: base.width,
    height,
    scale: s,
    zoom,
    pan: [pan[0], pan[1]],
    toScreen,
    toModel,
    fit: { ...base.fit },
    visible: { x0: vx0, x1: vx1, z0: vz0, z1: vz1 },
    loads: {},
    hitRadius: HIT_R,
    base: { ...base, height },
  };
}

// Höhe nachträglich setzen (sichtbarer Ausschnitt und festgehaltener Rahmen passen sich an)
function setHeight(frame, height) {
  const [vx0, vz1] = frame.toModel(0, 0);
  const [vx1, vz0] = frame.toModel(frame.width, height);
  frame.height = height;
  frame.visible = { x0: vx0, x1: vx1, z0: vz0, z1: vz1 };
  frame.base.height = height;
}

// Zoom um einen Bildpunkt: liefert { zoom, pan } für die nächste Zeichnung, der Modellpunkt unter (px, py) bleibt
// an seinem Platz. factor > 1 vergrössert.
export function zoomAt(frame, px, py, factor) {
  const b = frame.base;
  const zoom = clamp(frame.zoom * factor, 0.05, 50);
  const [x, z] = frame.toModel(px, py);
  const s = b.scale * zoom;
  return { zoom, pan: [px - b.cx - (x - b.xm) * s, py - b.cy + (z - b.zm) * s] };
}

// ---------------------------------------------------------------- Zeichnung

export function drawFigure(model, result, view = {}) {
  const v = normalizeView(view, result);
  TH = sketchTheme(v.style);
  PAL = TH.pal;
  const lw = TH.lw;
  const nodes = new Map();
  for (const n of model.nodes || []) if (fin(n.x) && fin(n.z) && !nodes.has(n.id)) nodes.set(n.id, n);
  const nodesList = [...nodes.values()];
  const solved = !!(result && result.ok && Array.isArray(result.N) && result.N.length === model.bars.length);
  const density = denseFigure(model, nodes, v);
  v.dense = density.dense;
  // schmal, aber hineingezoomt (FW2-3): Sind die Stäbe am Bildschirm lang genug, kommen die Werte zurück
  v.short = v.dense || (v.k.compact && !(v.zoom > 1.01 && density.meanPx >= 2 * DENSE_PX));
  const plans = planDecorations(model, nodes, solved, result, v);
  // (fast) leer: höchstens ein Stab. Dann Ursprung und Meterzahlen zeigen, damit man weiss, wo man zeichnet
  const nearlyEmpty = model.bars.length < 2;
  v.roomy = nearlyEmpty || !!v.fit;
  // Gezoomt oder verschoben: Massstab und Höhe wie im ungezoomten Bild, damit die Fläche beim Zoomen nicht springt
  if (!v.lock && (v.zoom !== 1 || v.pan[0] !== 0 || v.pan[1] !== 0)) {
    v.lock = drawFigure(model, result, { ...view, zoom: 1, pan: [0, 0], frame: null, preview: null, ghost: null }).frame.base;
  }

  // Massstab (bei view.frame der festgehaltene des letzten Bildes)
  let base;
  let height;
  if (v.lock) {
    base = { ...v.lock };
    height = v.lock.height;
  } else {
    base = computeBase(nodesList, plans, v);
    // Abnahme: Unter 320 px (Handy, grosse Schrift) belegen Lager, Lagerkräfte und Masse aussen manchmal fast die ganze
    // Breite, und das Fachwerk schrumpfte zu einem Punkt (Zweistab zwischen zwei Wänden bei 320 px). Dann wie vor ZE-3
    // mit 320 px zeichnen (das Bild wird verkleinert), reicht das nicht, zusätzlich mit normaler Schrift.
    const extent = Math.max(base.fit.x1 - base.fit.x0, base.fit.z1 - base.fit.z0);
    if (nodesList.length >= 2 && extent > 1e-9 && !v.print && extent * base.scale < 0.25 * base.width) {
      if (base.width < 320) return drawFigure(model, result, { ...view, width: 320 });
      if (fontScaleOf(view) !== 1) return drawFigure(model, result, { ...view, fontScale: 1 });
    }
    const s0 = base.scale;
    const yAt = (z) => base.cy - (z - base.zm) * s0;
    let bottom = yAt(base.fit.z0) + Math.max(14, base.down);
    for (const n of nodesList) bottom = Math.max(bottom, yAt(n.z) + plans.get(n.id).ext.d);
    if (v.showDims && base.xValues >= 2) bottom += 22 + (base.xValues > 2 ? DIM_STYLE.chainGap : 0) + 14;
    else bottom += 12;
    height = Math.round(Math.max(160, base.minH || 0, bottom));
  }
  const frame = makeFrame(base, v.zoom, v.pan, height);
  const W = frame.width;
  let H = frame.height;
  const S = frame.toScreen;
  const dec = v.decimals;
  // ungezoomt wächst die Höhe zuletzt bis unter das Gezeichnete; festgehalten (Ziehen, Zoom) bleibt sie
  const growable = !v.lock;
  const placer = createPlacer(W, growable ? H + 400 : H);
  let dimsBottom = -Infinity;

  // Auswahl: ein Stab steht auch für seine Endknoten (wie StatiCulator)
  const expand = (set) => {
    const out = new Set(set);
    for (const ref of set) {
      if (!ref.startsWith('A:')) continue;
      const bar = model.bars.find((b) => `A:${b.id}` === ref);
      if (bar) {
        out.add(`P:${bar.a}`);
        out.add(`P:${bar.b}`);
      }
    }
    return out;
  };
  const selected = expand(v.selection);
  const hovered = v.hover ? expand(new Set([v.hover])) : new Set();
  const emitted = new Set();
  const hl = (ref) => {
    emitted.add(ref);
    if (selected.has(ref)) return ' hl-sel';
    if (hovered.has(ref)) return ' hl-hover';
    return '';
  };

  const grid = [];
  const ghost = [];
  const under = [];
  const shapes = [];
  const overlay = [];
  const labels = [];
  const valueLabels = []; // Stabschilder: unter den übrigen Beschriftungen, damit sie keine Last- oder Knotenzahl verdecken
  const previews = [];
  const handles = [];

  const screen = new Map();
  for (const n of nodesList) screen.set(n.id, S(n.x, n.z));
  // Modus „je Stab“: Lasten und Lagerkräfte orange wie im Kräfteplan (Kurs)
  const loadColor = v.colorBy === 'bar' ? PAL.planLoad : PAL.load;
  const reactionColor = v.colorBy === 'bar' ? PAL.planLoad : PAL.reaction;
  // Farbe je Stab: in Lehrbuch und Sepia (schwarzweiss) entfällt sie, in Tusche gilt sie nur für Werte und Dreiecke
  const ownColors = v.colorBy === 'bar' && !(TH.mono && !TH.forces);

  // ---------- Koordinatenkreuz (beim fast leeren Blatt als Ursprung im Modell) und Legende
  const origin = S(0, 0);
  const showOrigin = nearlyEmpty && !v.print && origin[0] >= 30 && origin[0] < W - 50 && origin[1] > 50 && origin[1] < H - 30;
  // gezoomt: Achsenkreuz und Legende über der Zeichnung (sonst lägen Stäbe und Schilder darauf)
  const panelParts = v.lock ? [] : shapes;
  if (showOrigin) {
    const [ox0, oy0] = origin;
    shapes.push(`<g class="fw-axes fw-origin">${arrowSvg(ox0, oy0, ox0 + 30, oy0, PAL.muted, 1.4, 7)}${textSvg(ox0 + 34, oy0 + 4, 'x', '', { anchor: 'start', color: PAL.muted })}`
      + `${arrowSvg(ox0, oy0, ox0, oy0 - 30, PAL.muted, 1.4, 7)}${textSvg(ox0 + 6, oy0 - 26, 'z', '', { anchor: 'start', color: PAL.muted })}`
      + `<circle cx="${r1(ox0)}" cy="${r1(oy0)}" r="2.6" fill="${PAL.muted}"/></g>`);
    placer.rect(ox0 - 4, oy0 - 36, ox0 + 44, oy0 + 6, 3);
  } else {
    // gezoomt oder verschoben liegt die Zeichnung unter Achsenkreuz und Legende: mit Grund und feinem Rand (FW2-16)
    const panel = v.lock ? `<rect class="fw-panel-bg" x="6" y="2" width="68" height="42" rx="6" fill="${PAL.paper}" fill-opacity="0.9" stroke="#dde3ea"/>` : '';
    panelParts.push(`<g class="fw-axes">${panel}${arrowSvg(18, 34, 50, 34, PAL.muted, 1.4, 7)}${textSvg(56, 38, 'x', '', { anchor: 'start', color: PAL.muted })}`
      + `${arrowSvg(18, 34, 18, 6, PAL.muted, 1.4, 7)}${textSvg(26, 14, 'z', '', { anchor: 'start', color: PAL.muted })}</g>`);
    placer.rect(8, 0, 70, 44, 8);
  }
  if (solved && v.showLegend && model.bars.length) {
    // ausführlich, sonst knapp (schmal), sonst am schmalen Handy ohne „[kN]“ und Vorzeichen (tiny, ZE-2/ZE-3: die Legende
    // fiel bei 320 px oder grosser Schrift sonst weg); passt auch das nicht, entfällt sie
    const legend = (short, tiny = false) => {
      let x = short ? 78 : 84;
      // wächst mit dem Schrift-Zoom wie die übrigen Beschriftungen (ZE-3), am Handy 11 px (ZE-2)
      const fs = (short ? 11 : 11.5) * v.k.scale;
      const sw = short ? 14 : 18;
      const parts = [];
      const muted = { anchor: 'start', size: fs, color: PAL.muted };
      const head = tiny ? '' : short ? '[kN]' : L('Stabkräfte [kN]:', 'Bar forces [kN]:');
      if (head) {
        parts.push(textSvg(x, 30, head, '', muted));
        x += textWidth(head, fs) + (short ? 7 : 10);
      }
      if (v.colorBy === 'bar' && !TH.tech) {
        const text = short ? L('+ Zug, − Druck', '+ tension, − compression')
          : L('+ Zug, − Druck; Farbe je Stab wie im Cremonaplan', '+ tension, − compression; one colour per bar as in the Cremona diagram');
        parts.push(textSvg(x, 30, text, '', muted));
        x += textWidth(text, fs) + 6;
      } else {
        const items = [
          ['tension', PAL.tension, tiny ? L('Zug', 'tension') : L('Zug +', 'tension +')],
          ['compression', PAL.compression, tiny ? L('Druck', 'compr.') : short ? L('Druck −', 'compr. −') : L('Druck −', 'compression −')],
          ['zero', PAL.zero, short ? L('Null', 'zero') : L('Nullstab', 'zero-force')],
        ];
        for (const [key, own, text] of items) {
          const zero = key === 'zero';
          // technische Stile: Linienart wie in der Skizze (Zug eine Linie, Druck Doppellinie), in Tinte, wo die Stäbe
          // nicht nach Vorzeichen gefärbt sind
          const inked = TH.tech && (TH.mono || v.colorBy === 'bar');
          const color = inked ? (zero ? PAL.zero : PAL.ink) : own;
          const swatch = inked ? 'fw-swatch' : `fw-swatch fw-${key}`;
          if (TH.tech && !zero) {
            const offs = key === 'compression' ? [-2.3, 2.3] : [0];
            for (const o of offs) parts.push(`<line class="${swatch}" x1="${r1(x)}" y1="${r1(26 + o)}" x2="${r1(x + sw)}" y2="${r1(26 + o)}" stroke="${color}" stroke-width="${key === 'compression' ? lw.edge : lw.cut}"/>`);
          } else if (zero) {
            // Nullstab „— // —“: zwei kurze Stücke, dazwischen die Querstriche
            for (const [p, q] of [[x, x + sw * 0.32], [x + sw * 0.68, x + sw]]) parts.push(`<line class="fw-swatch fw-zero" x1="${r1(p)}" y1="26" x2="${r1(q)}" y2="26" stroke="${color}" stroke-width="${BAR_W}"/>`);
          } else {
            parts.push(`<line class="fw-swatch fw-${key}" x1="${r1(x)}" y1="26" x2="${r1(x + sw)}" y2="26" stroke="${color}" stroke-width="${BAR_W}"/>`);
          }
          if (zero) for (const k of [-2.2, 2.2]) parts.push(`<line class="fw-swatch fw-zero" x1="${r1(x + sw / 2 + k - 2.5)}" y1="31" x2="${r1(x + sw / 2 + k + 2.5)}" y2="21" stroke="${color}" stroke-width="1.5"/>`);
          x += sw + 5;
          parts.push(textSvg(x, 30, text, '', muted));
          x += textWidth(text, fs) + (short ? 9 : 14);
        }
      }
      return { parts, x, left: short ? 74 : 80 };
    };
    let lg = legend(v.k.compact);
    if (lg.x >= W - 8 && !v.k.compact) lg = legend(true);
    if (lg.x >= W - 4) lg = legend(true, true);
    if (lg.x < W - 4) {
      const bg = v.lock
        ? `<rect class="fw-legend-bg fw-panel-bg" x="${lg.left - 4}" y="12" width="${r1(lg.x - lg.left + 4)}" height="28" rx="6" fill="${PAL.paper}" fill-opacity="0.9" stroke="#dde3ea"/>`
        : `<rect class="fw-legend-bg" x="${lg.left}" y="16" width="${r1(lg.x - lg.left)}" height="20" rx="4" fill="${PAL.paper}" fill-opacity="0.92"/>`;
      panelParts.push(`<g class="fw-fig-legend">${bg}${lg.parts.join('')}</g>`);
      placer.rect(lg.left, 14, lg.x, 38, 8);
    }
  }

  // ---------- Schatten beim Ziehen (alte Lage, gestrichelt)
  if (v.ghost && Array.isArray(v.ghost.nodes)) {
    const gNodes = new Map();
    for (const n of v.ghost.nodes) if (fin(n.x) && fin(n.z)) gNodes.set(n.id, S(n.x, n.z));
    for (const bar of v.ghost.bars || []) {
      const a = gNodes.get(bar.a);
      const b = gNodes.get(bar.b);
      if (a && b) ghost.push(`<line x1="${r1(a[0])}" y1="${r1(a[1])}" x2="${r1(b[0])}" y2="${r1(b[1])}" stroke="${PAL.ink}" stroke-width="${BAR_W}"/>`);
    }
    for (const p of gNodes.values()) ghost.push(`<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="${NODE_R}" fill="${PAL.paper}" stroke="${PAL.ink}" stroke-width="1.6"/>`);
  }

  // ---------- Stäbe
  const barInfo = [];
  model.bars.forEach((bar, i) => {
    const a = screen.get(bar.a);
    const b = screen.get(bar.b);
    if (!a || !b || bar.a === bar.b) return;
    const lenPx = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const na = nodes.get(bar.a);
    const nb = nodes.get(bar.b);
    const lengthM = Math.hypot(nb.x - na.x, nb.z - na.z);
    const N = solved ? result.N[i] : NaN;
    const state = barState(N, dec);
    // Farbe: nach Vorzeichen (Zug blau, Druck rot) oder je Stab wie im Kräfteplan; Nullstab immer grau
    const color = state === 'zero' ? PAL.zero
      : ownColors ? ownBarColor(i)
        : { tension: PAL.tension, compression: PAL.compression, plain: PAL.unsolved }[state];
    const own = ownColors && state !== 'zero';
    // Schrift der Wertschilder: bei Zug/Druck der dunklere Ton derselben Farbe (Desktop-Töne sind als Text zu hell)
    const ink = own ? color : { tension: PAL.tensionInk, compression: PAL.compressionInk }[state] || color;
    // Linie des Stabs: in den schwarzweissen Stilen Tinte (Zug und Druck unterscheidet die Linienart), sonst die Farbe
    const lineColor = TH.mono ? (state === 'zero' ? PAL.zero : PAL.ink) : color;
    barInfo.push({ bar, i, a, b, lenPx, lengthM, N, state, color, lineColor, ink, own, ownDark: own ? ownBarColorDark(i) : null });
  });
  // beweglicher Teil: deutlich, wenn das System nicht lösbar ist; dezent (nur Ring), wenn es trotzdem Ergebnisse gibt
  const mechSoft = solved;
  // Unterlagen: Teilsystem beim Ritterschnitt, überzählige Stäbe, beweglicher Teil, Eingabefehler, Schnittstäbe
  const cut = v.cut;
  const cutBars = new Set(cut ? idList(cut.bars) : []);
  const cutSide = new Set(cut ? idList(cut.side) : []);
  const issueNodes = new Set(v.issues.filter((it) => it && it.kind === 'node').map((it) => it.id));
  const issueBars = new Set(v.issues.filter((it) => it && it.kind === 'bar').map((it) => it.id));
  const seg = (p, q, attrs) => `<line${attrs} x1="${r1(p[0])}" y1="${r1(p[1])}" x2="${r1(q[0])}" y2="${r1(q[1])}"/>`;
  for (const info of barInfo) {
    const { bar, a, b } = info;
    if (cutSide.size && cutSide.has(bar.a) && cutSide.has(bar.b)) {
      under.push(seg(a, b, ` class="fw-cut-side" stroke="${PAL.cut}" stroke-opacity="0.13" stroke-width="12" stroke-linecap="round"`));
    }
    if (v.redundantBars.has(bar.id)) {
      under.push(seg(a, b, ` class="fw-redundant" stroke="${PAL.redundant}" stroke-opacity="0.3" stroke-width="10" stroke-linecap="round"`));
    }
    if (!mechSoft && (v.mechanismNodes.has(bar.a) || v.mechanismNodes.has(bar.b))) {
      under.push(seg(a, b, ` class="fw-mech" stroke="${PAL.mechanism}" stroke-opacity="0.2" stroke-width="10" stroke-linecap="round"`));
    }
    if (issueBars.has(bar.id)) {
      under.push(seg(a, b, ` class="fw-issue" stroke="${PAL.mechanism}" stroke-opacity="0.55" stroke-width="8" stroke-dasharray="4 3"`));
    }
    if (cutBars.has(bar.id)) {
      under.push(seg(a, b, ` class="fw-cut-bar" stroke="${PAL.cut}" stroke-opacity="0.24" stroke-width="10" stroke-linecap="round"`));
    }
  }
  for (const n of nodesList) {
    const p = screen.get(n.id);
    if (cutSide.has(n.id)) under.push(`<circle class="fw-cut-side" cx="${r1(p[0])}" cy="${r1(p[1])}" r="10" fill="${PAL.cut}" fill-opacity="0.13"/>`);
    if (v.mechanismNodes.has(n.id)) {
      under.push(mechSoft
        ? `<circle class="fw-mech fw-mech-soft" cx="${r1(p[0])}" cy="${r1(p[1])}" r="10" fill="none" stroke="${PAL.mechanism}" stroke-width="1.4" stroke-dasharray="3 2.5"/>`
        : `<circle class="fw-mech" cx="${r1(p[0])}" cy="${r1(p[1])}" r="10" fill="${PAL.mechanism}" fill-opacity="0.16" stroke="${PAL.mechanism}" stroke-width="1.6"/>`);
    }
    if (issueNodes.has(n.id)) under.push(`<circle class="fw-issue" cx="${r1(p[0])}" cy="${r1(p[1])}" r="10" fill="none" stroke="${PAL.mechanism}" stroke-width="1.6" stroke-dasharray="3 2"/>`);
  }
  for (const info of barInfo) {
    const { bar, a, b, state, color, lenPx } = info;
    const ref = `A:${bar.id}`;
    const ends = `x1="${r1(a[0])}" y1="${r1(a[1])}" x2="${r1(b[0])}" y2="${r1(b[1])}"`;
    const extra = [];
    const u = lenPx > 0 ? [(b[0] - a[0]) / lenPx, (b[1] - a[1]) / lenPx] : [1, 0];
    // Zug/Druck-Pfeile wie im Kurs-Lageplan: offene Dreiecke nahe jedem Knoten, Zug vom Knoten weg zur Stabmitte,
    // Druck zum Knoten hin
    // Kurze Stäbe am Bildschirm (Handy, FW2-3): Pfeile höchstens 15 % der Stablänge (mindestens 6 px) und näher am
    // Knoten, damit Linie und Farbe sichtbar bleiben; unter rund 35 px keine Pfeile (Farbe und Tabelle genügen)
    const tri = triangleSize(lenPx);
    if (v.showArrows && (state === 'tension' || state === 'compression') && tri) {
      for (const [p, dir] of [[a, u], [b, [-u[0], -u[1]]]]) {
        const c = [p[0] + dir[0] * tri.at, p[1] + dir[1] * tri.at];
        const s = state === 'tension' ? 1 : -1;
        const apex = [c[0] + dir[0] * s * tri.half, c[1] + dir[1] * s * tri.half];
        const base = [c[0] - dir[0] * s * tri.half, c[1] - dir[1] * s * tri.half];
        const wing = [-dir[1] * tri.wing, dir[0] * tri.wing];
        extra.push(`<path class="fw-tri" d="M${r1(apex[0])},${r1(apex[1])} L${r1(base[0] + wing[0])},${r1(base[1] + wing[1])} L${r1(base[0] - wing[0])},${r1(base[1] - wing[1])} Z"`
          + ` fill="${PAL.paper}" stroke="${color}" stroke-width="${TH.tech ? r1(lw.edge + (tri.half < TRI_HALF ? 0 : 0.3)) : (tri.half < TRI_HALF ? 1.4 : 1.7)}" stroke-linejoin="round"/>`);
        placer.circle(c[0], c[1], tri.half + 1, 3);
      }
    }
    // Nullstab wie im Kurs und in der Desktop-App: zwei Querstriche „//“ über der Stabmitte (js/sketch-style.js)
    if (state === 'zero') {
      extra.push(zeroMarkSvg(TH, a, b, TH.tech ? info.lineColor : color));
      placer.circle((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 8, 5);
    }
    // je Stab: helle Farbe als Attribut, dunkle als Variable (css/figure.css)
    const own = info.own ? ' fw-own' : '';
    const style = info.own ? ` style="--fw-own: ${color}; --fw-own-dark: ${info.ownDark}"` : '';
    // Linienbild wie im Lageplan des Cremonaplans (js/sketch-style.js): technische Stile Druckstab als Band auf Papier
    // (verdeckt, was darunter kreuzt; „Schraffur“ schraffiert), Zugstab breite Linie, Nullstab fein gestrichelt
    const body = barBodySvg(TH, a, b, state, { color, lineColor: info.lineColor, paper: PAL.paper });
    shapes.push(`<g class="fw-bar fw-${state}${own}${hl(ref)}" data-ref="${ref}" data-ends="P:${bar.a},P:${bar.b}"${style}>`
      + `${body}${extra.join('')}`
      + `<line ${ends} stroke="transparent" stroke-width="${HIT_W}"/></g>`);
    placer.segment(a[0], a[1], b[0], b[1], 2, 3, ref);
  }

  // ---------- Lager
  const supportsDrawn = [];
  for (const plan of plans.values()) {
    if (!plan.support) continue;
    const { s, index } = plan.support;
    const p = screen.get(plan.node.id);
    const sym = supportSymbol(p[0], p[1], s.side, s.kind);
    const ref = `S:${index}`;
    shapes.push(`<g class="fw-support drag${hl(ref)}" data-ref="${ref}" data-drag="${ref}">${sym.svg}`
      + `<rect x="${r1(sym.box.x1)}" y="${r1(sym.box.y1)}" width="${r1(sym.box.x2 - sym.box.x1)}" height="${r1(sym.box.y2 - sym.box.y1)}" fill="transparent"/></g>`);
    placer.rect(sym.box.x1, sym.box.y1, sym.box.x2, sym.box.y2, 5);
    supportsDrawn.push({ plan, p, ref });
  }

  // ---------- Lagerreaktionen (grün, tatsächliche Wirkrichtung, Betrag ohne Vorzeichen)
  const reactionLabels = [];
  for (const plan of plans.values()) {
    const p = screen.get(plan.node.id);
    for (const r of plan.reactions) {
      const ref = `R:${r.index}`;
      const tail = [p[0] + r.tail[0], p[1] + r.tail[1]];
      const tip = [p[0] + r.tip[0], p[1] + r.tip[1]];
      shapes.push(`<g class="fw-reaction${hl(ref)}" data-ref="${ref}">${arrowSvg(tail[0], tail[1], tip[0], tip[1], reactionColor, 1.9, 10)}</g>`);
      placer.segment(tail[0], tail[1], tip[0], tip[1], 3, 5);
      reactionLabels.push({ r, p, ref });
    }
  }

  // ---------- Lasten (schwarz, Spitze am Knoten, feste Länge)
  const loadLabels = [];
  for (const plan of plans.values()) {
    const p = screen.get(plan.node.id);
    for (const l of plan.loads) {
      const ref = `L:${l.load.id}`;
      const tail = [p[0] + l.tail[0], p[1] + l.tail[1]];
      const tip = [p[0] + l.tip[0], p[1] + l.tip[1]];
      const free = [p[0] + l.free[0], p[1] + l.free[1]];
      shapes.push(`<g class="fw-load drag${hl(ref)}" data-ref="${ref}" data-drag="${ref}">${arrowSvg(tail[0], tail[1], tip[0], tip[1], loadColor, 1.6, 9.5)}`
        + `<line x1="${r1(tail[0])}" y1="${r1(tail[1])}" x2="${r1(tip[0])}" y2="${r1(tip[1])}" stroke="transparent" stroke-width="${HIT_W}"/></g>`);
      placer.segment(tail[0], tail[1], tip[0], tip[1], 3, 5);
      // freies Pfeilende: ziehbar (Richtung ändern)
      handles.push(`<g class="fw-load-end drag edge${hl(ref)}" data-ref="${ref}" data-drag="${ref}:tip" data-end="${l.tipAtNode ? 'tail' : 'tip'}">`
        + `<circle cx="${r1(free[0])}" cy="${r1(free[1])}" r="8" fill="transparent"/><circle class="grip" cx="${r1(free[0])}" cy="${r1(free[1])}" r="3.5"/></g>`);
      frame.loads[l.load.id] = { tail, tip, free: l.tipAtNode ? 'tail' : 'tip', node: plan.node.id };
      loadLabels.push({ l, p, ref, free, mid: [(tail[0] + tip[0]) / 2, (tail[1] + tip[1]) / 2] });
    }
  }

  // ---------- Knoten
  for (const n of nodesList) {
    const p = screen.get(n.id);
    const ref = `P:${n.id}`;
    shapes.push(`<circle class="fw-node${hl(ref)}" data-ref="${ref}" cx="${r1(p[0])}" cy="${r1(p[1])}" r="${NODE_R}" fill="${PAL.paper}" stroke="${PAL.ink}" stroke-width="${nodeStrokeWidth(TH)}"/>`);
    placer.circle(p[0], p[1], NODE_R + 2, 6);
    if (!v.print) handles.push(`<circle class="vertex drag${hl(ref)}" data-ref="${ref}" data-drag="${ref}" cx="${r1(p[0])}" cy="${r1(p[1])}" r="${HIT_R}" fill="transparent"/>`);
  }

  // ---------- Ritterschnitt: Schnittlinie und Schnittzeichen
  if (cut) {
    const line = Array.isArray(cut.line) && cut.line.length === 2 && cut.line.every((q) => Array.isArray(q) && fin(q[0]) && fin(q[1])) ? cut.line : null;
    const lp = line ? line.map((q) => S(q[0], q[1])) : null;
    for (const info of barInfo) {
      if (!cutBars.has(info.bar.id)) continue;
      const { a, b } = info;
      let t = 0.5;
      if (lp) {
        const d1 = [b[0] - a[0], b[1] - a[1]];
        const d2 = [lp[1][0] - lp[0][0], lp[1][1] - lp[0][1]];
        const den = d1[0] * d2[1] - d1[1] * d2[0];
        if (Math.abs(den) > 1e-9) {
          const tt = ((lp[0][0] - a[0]) * d2[1] - (lp[0][1] - a[1]) * d2[0]) / den;
          if (tt > 0.05 && tt < 0.95) t = tt;
        }
      }
      const u = unit(b[0] - a[0], b[1] - a[1]);
      const nn = [-u[1], u[0]];
      const m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      for (const k of [-2.5, 2.5]) {
        const c = [m[0] + u[0] * k, m[1] + u[1] * k];
        overlay.push(seg([c[0] - nn[0] * 7, c[1] - nn[1] * 7], [c[0] + nn[0] * 7, c[1] + nn[1] * 7], ` class="fw-cut-mark" stroke="${PAL.cut}" stroke-width="1.8"`));
      }
    }
    if (lp) {
      overlay.push(seg(lp[0], lp[1], ` class="fw-cut-line" stroke="${PAL.cut}" stroke-width="2.2" stroke-dasharray="9 5" stroke-linecap="round"`));
      placer.segment(lp[0][0], lp[0][1], lp[1][0], lp[1][1], 2, 2);
      placer.loose();
      const number = cut.number !== undefined && cut.number !== null && String(cut.number).trim() ? String(cut.number).trim().slice(0, 4) : '';
      if (number) {
        const dir = unit(lp[1][0] - lp[0][0], lp[1][1] - lp[0][1]);
        for (const [end, sgn] of [[lp[0], -1], [lp[1], 1]]) {
          const w = textWidth(number, 13, 700) + 6;
          const c = beside(end, [dir[0] * sgn, dir[1] * sgn], w, 15.6, 3);
          labels.push(`<g class="fw-cut-number">${textSvg(c.cx, c.cy + 13 * 0.34, number, '', { size: 13, weight: 700, color: PAL.cut })}</g>`);
          placer.rect(c.cx - w / 2, c.cy - 8, c.cx + w / 2, c.cy + 8, 6);
          placer.loose();
        }
      }
    }
  }

  // ---------- Massketten (Bauplan-Stil, shared/dimension.js)
  const dimParts = [];
  const extSpecs = []; // Masshilfslinien [x1, y1, x2, y2], gezeichnet am Schluss (Schrift ausgespart)
  const dimTexts = [];
  const DIM_GAP = DIM_STYLE.gap;
  const DIM_OVER = DIM_STYLE.lineOver;
  const EXT_OVER = DIM_STYLE.extOver;
  const groupBy = (key) => {
    const out = [];
    for (const n of nodesList) {
      const value = n[key];
      let g = out.find((e) => Math.abs(e.value - value) < 1e-7);
      if (!g) out.push((g = { value, nodes: [] }));
      g.nodes.push(n);
    }
    return out;
  };
  const owners = (g) => g.nodes.map((n) => `P:${n.id}`).join(',');
  // Masse der Auswahl: ein gewählter Knoten hebt die angrenzenden Abschnitte hervor, ein gewählter Stab nur den Bereich,
  // den er überspannt
  const directNodes = new Set([...v.selection].filter((r) => r.startsWith('P:')));
  const touchesSelection = (g) => g.nodes.some((n) => directNodes.has(`P:${n.id}`));
  const spans = { x: [], z: [] };
  for (const bar of model.bars) {
    if (!v.selection.has(`A:${bar.id}`)) continue;
    const na = nodes.get(bar.a);
    const nb = nodes.get(bar.b);
    if (!na || !nb) continue;
    spans.x.push([Math.min(na.x, nb.x), Math.max(na.x, nb.x)]);
    spans.z.push([Math.min(na.z, nb.z), Math.max(na.z, nb.z)]);
  }
  const inSpan = (key, va, vb) => spans[key].some(([lo, hi]) => hi - lo > 1e-9 && Math.min(va, vb) >= lo - 1e-7 && Math.max(va, vb) <= hi + 1e-7);
  const focusOf = (key, ga, gb) => touchesSelection(ga) || touchesSelection(gb) || inSpan(key, ga.value, gb.value);
  let contentRight = -Infinity;
  for (const n of nodesList) {
    const p = screen.get(n.id);
    const e = plans.get(n.id).ext;
    contentRight = Math.max(contentRight, p[0] + e.r);
  }
  // Am Handy steht das Höhenmass rechts oft am Rand (W − 22), weil Beschriftungen bis dorthin reichen; es wird zuletzt
  // gesetzt und lief dann mitten durch sie (ZE-14: „B_z = 37.00“). Darum den Streifen dort für Beschriftungen sperren.
  if (v.k.compact && v.showDims && nodesList.length >= 2) {
    const levels = groupBy('z');
    if (levels.length >= 2) {
      const ys = levels.map((g) => S(0, g.value)[1]);
      placer.rect(W - 26, Math.min(...ys) - 12, W, Math.max(...ys) + 12, 8);
    }
  }
  // ---------- Beschriftungen
  const placeText = (name, tail, candidates, { size = 12, color = PAL.ink, weight, cls = '', ref, attrs = '', reach, optional } = {}) => {
    const w = richWidth(name, tail, size, weight) + 9; // etwas Luft zu Stäben und Pfeilen
    // mit Index reicht die Schrift tiefer: Kasten höher, Grundlinie etwas höher
    const sub = !!splitName(name).sub;
    const h = size * (sub ? 1.4 : 1.2);
    const c = placer.place(candidates.map((k) => (k.cx !== undefined ? k : anchorToCenter(k, w, size))), w, h, { tag: ref, reach, optional });
    if (!c) return;
    const text = textSvg(c.cx, c.cy + size * (sub ? 0.24 : 0.34), name, tail, { size, color, weight, attrs });
    labels.push(ref ? `<g class="lbl${cls ? ` ${cls}` : ''}${hl(ref)}" data-ref="${ref}">${text}</g>` : cls ? `<g class="${cls}">${text}</g>` : text);
  };
  // Lagerbuchstaben neben dem Symbol
  for (const { plan, p, ref } of supportsDrawn) {
    const { g, t, letter, depth } = plan.support;
    if (v.labels.nodes && nodeLabel(model, plan.node.id, { roman: v.roman }) === letter) continue;
    const size = v.k.letter;
    const w = textWidth(letter, size, 700) + 10; // Lagerbuchstabe mit Abstand zu den Stäben
    const h = size * 1.2;
    const mid = [p[0] + g[0] * (depth / 2 + 2), p[1] + g[1] * (depth / 2 + 2)];
    const back = [p[0] - g[0] * 10, p[1] - g[1] * 10];
    const cands = [
      beside(mid, [-t[0], -t[1]], w, h, 22),
      beside(mid, t, w, h, 22),
      beside(back, [-t[0], -t[1]], w, h, 10),
      beside(back, t, w, h, 10),
      beside([p[0] + g[0] * (depth + 4), p[1] + g[1] * (depth + 4)], [-t[0], -t[1]], w, h, 22),
      beside([p[0] + g[0] * (depth + 4), p[1] + g[1] * (depth + 4)], t, w, h, 22),
    ];
    const c = placer.place(cands, w, h, { tag: ref });
    if (c) labels.push(`<g class="lbl fw-support-letter${hl(ref)}" data-ref="${ref}">${textSvg(c.cx, c.cy + size * 0.34, letter, '', { size, weight: 700, plain: true })}</g>`);
  }

  // Reaktionen: Komponente quer zum Lager zuerst (neben ihrem Pfeil), dann die in Lagerrichtung neben dem Schaft
  const reactionOrder = [...reactionLabels].sort((p, q) => (p.r.normal === q.r.normal ? 0 : p.r.normal ? 1 : -1));
  for (const { r, p, ref } of reactionOrder) {
    const size = v.k.label;
    const w = richWidth(r.name, r.text, size, 600) + 6;
    const h = size * 1.4; // A_x: Index reicht tiefer
    const c = placer.place(reactionCandidates(r, p, w, h), w, h, { tag: ref });
    if (c) labels.push(`<g class="lbl fw-reaction${hl(ref)}" data-ref="${ref}">${textSvg(c.cx, c.cy + size * 0.24, r.name, r.text, { size, color: reactionColor, weight: 600 })}</g>`);
  }

  // Lasten: am freien Pfeilende
  for (const { l, ref, free, mid } of loadLabels) {
    const size = v.k.label;
    const w = richWidth(l.name, l.text, size, 500) + 9;
    const h = size * (splitName(l.name).sub ? 1.4 : 1.2);
    const u = l.u;
    const nrm = [-u[1], u[0]];
    const diag = (sgn) => unit(u[0] + nrm[0] * sgn, u[1] + nrm[1] * sgn);
    const cands = [
      beside(free, u, w, h, 4),
      beside(free, diag(1), w, h, 4),
      beside(free, diag(-1), w, h, 4),
      beside(free, nrm, w, h, 6),
      beside(free, [-nrm[0], -nrm[1]], w, h, 6),
      beside(mid, nrm, w, h, 6),
      beside(mid, [-nrm[0], -nrm[1]], w, h, 6),
      beside(free, u, w, h, 20),
    ];
    // dicht: nahe am Pfeil oder gar nicht (sonst stehen Namen weit weg über anderen Pfeilen)
    placeText(l.name, l.text, cands, { size, weight: 500, ref, cls: 'fw-load-label', color: loadColor, ...(v.dense ? { reach: 30, optional: true } : {}) });
  }

  // Masskette in x unter allem, was bisher gezeichnet und beschriftet ist (Lager, Reaktionen, Lasten), mit Platz für
  // die Knotennamen unter den untersten Knoten
  if (v.showDims && nodesList.length >= 2) {
    const xs = groupBy('x').sort((p, q) => p.value - q.value);
    if (xs.length >= 2) {
      let drawnBottom = placer.extentBottom();
      for (const n of nodesList) drawnBottom = Math.max(drawnBottom, screen.get(n.id)[1] + NODE_R + 20);
      const dimY = drawnBottom + 10 + v.k.dim; // Platz für die Masszahl über der Linie
      const withTotal = xs.length > 2;
      const totalY = dimY + DIM_STYLE.chainGap;
      dimsBottom = (withTotal ? totalY : dimY) + EXT_OVER;
      const ax = S(xs[0].value, 0)[0];
      const bx = S(xs[xs.length - 1].value, 0)[0];
      dimParts.push(dimLine(ax - DIM_OVER, dimY, bx + DIM_OVER, dimY));
      placer.segment(ax, dimY, bx, dimY, 1, 1);
      xs.forEach((g, i) => {
        const px = S(g.value, 0)[0];
        let low = -Infinity;
        for (const n of g.nodes) low = Math.max(low, screen.get(n.id)[1] + drawnBelow(plans.get(n.id)));
        const outer = withTotal && (i === 0 || i === xs.length - 1);
        const from = Math.min(low + DIM_GAP, dimY - 6);
        extSpecs.push([px, from, px, (outer ? totalY : dimY) + EXT_OVER]);
        placer.segment(px, from, px, dimY, 0.5, 0.5);
        dimParts.push(dimSlash(px, dimY));
      });
      const xChain = chainTexts(xs.slice(1).map((g, i) => g.value - xs[i].value));
      for (let i = 1; i < xs.length; i++) {
        const xa = S(xs[i - 1].value, 0)[0];
        const xb = S(xs[i].value, 0)[0];
        const first = i === 1;
        const last = i === xs.length - 1;
        const narrow = xb - xa < 26;
        const focus = focusOf('x', xs[i - 1], xs[i]);
        if (narrow && !focus && !first && !last) continue;
        const candidates = narrow
          ? [
            first ? { x: xa - 8, y: dimY - 5, anchor: 'end' } : null,
            last ? { x: xb + 8, y: dimY - 5, anchor: 'start' } : null,
            { x: (xa + xb) / 2, y: dimY - 18 },
            { x: xb + 8, y: dimY - 5, anchor: 'start' },
            { x: xa - 8, y: dimY - 5, anchor: 'end' },
          ].filter(Boolean)
          : [{ x: (xa + xb) / 2, y: dimY - 5 }];
        dimTexts.push({
          candidates,
          text: xChain.parts[i - 1],
          size: xb - xa < 42 ? Math.min(11 * v.k.scale, v.k.dim) : v.k.dim,
          focus,
          chain: true,
          attrs: ` data-dim="x" data-a="${owners(xs[i - 1])}" data-b="${owners(xs[i])}" data-va="${xs[i - 1].value}" data-vb="${xs[i].value}"`,
        });
      }
      if (withTotal) {
        dimParts.push(dimLine(ax - DIM_OVER, totalY, bx + DIM_OVER, totalY));
        for (const x of [ax, bx]) dimParts.push(dimSlash(x, totalY));
        dimTexts.push({
          candidates: [{ x: (ax + bx) / 2, y: totalY - DIM_STYLE.textGap }],
          text: xChain.total,
          size: v.k.dim,
          focus: false,
          attrs: ` data-dim="x" data-a="${owners(xs[0])}" data-b="${owners(xs[xs.length - 1])}" data-va="${xs[0].value}" data-vb="${xs[xs.length - 1].value}"`,
        });
      }
    }
  }

  // Masszahlen der x-Kette
  for (const t of dimTexts) {
    const size = t.focus ? t.size + 0.5 : t.size;
    const weight = t.focus ? 700 : undefined;
    const w = textWidth(t.text, size, weight) + 6;
    // am Handy nur an den vorgesehenen Stellen: passt eine Teilmasszahl dort nicht, entfällt sie wie bei schmalen Feldern,
    // statt irgendwo neben der Kette zu stehen (ZE-3: mit grösserer Schrift bei 320 px oder 150 %)
    const c = placer.place(t.candidates.map((k) => anchorToCenter(k, w, size)), w, size * 1.2, v.k.compact && t.chain ? { search: false, optional: true } : undefined);
    if (!c) continue;
    labels.push(textSvg(c.cx, c.cy + size * 0.34, t.text, '', {
      size, color: t.focus ? PAL.preview : DIM_STYLE.text, weight, attrs: `${t.attrs}${t.focus ? '' : ' class="dim-text"'}`,
    }));
  }

  // Knotennamen: in der grössten Lücke zwischen Stäben, Lager und Lasten (als Funktion: bei „nur Namen“ werden sie nach
  // den Stabschildern noch einmal gesetzt und weichen dann diesen aus)
  const beforeNodeNames = placer.mark();
  let nodeNameLabels = [];
  const placeNodeNames = () => {
    nodeNameLabels = [];
    if (!v.labels.nodes) return;
    for (const n of nodesList) {
      const p = screen.get(n.id);
      const plan = plans.get(n.id);
      const name = nodeLabel(model, n.id, { roman: v.roman });
      const size = v.k.node;
      const w = textWidth(name, size, 600) + 4;
      const h = size * 1.15;
      const occ = plan.occupied;
      const dirs = [];
      for (let k = 0; k < 16; k++) dirs.push((k * Math.PI) / 8 - Math.PI / 4);
      const clearOf = (ang) => occ.reduce((min, o) => Math.min(min, angDist(ang, o.ang) - o.half), Math.PI);
      // Mitte der grössten Lücke zuerst, dann nach Abstand zu allem am Knoten, bei Gleichstand oben rechts zuerst
      const sorted = occ.map((o) => o.ang).sort((x, y) => x - y);
      if (sorted.length) {
        let bestGap = -1;
        let bestMid = -Math.PI / 4;
        for (let k = 0; k < sorted.length; k++) {
          const from = sorted[k];
          const to = k + 1 < sorted.length ? sorted[k + 1] : sorted[0] + 2 * Math.PI;
          if (to - from > bestGap) {
            bestGap = to - from;
            bestMid = (from + to) / 2;
          }
        }
        dirs.unshift(bestMid);
      }
      const ranked = dirs.map((ang, k) => ({ ang, k, clear: clearOf(ang) }))
        .sort((x, y) => (Math.abs(x.clear - y.clear) > 0.05 ? y.clear - x.clear : x.k - y.k));
      const cands = [];
      for (const gap of [5, 11]) for (const d of ranked) cands.push(beside(p, [Math.cos(d.ang), Math.sin(d.ang)], w, h, NODE_R + gap));
      const ref = `P:${n.id}`;
      const c = placer.place(cands, w, h, { tag: ref, reach: 30, optional: v.dense });
      if (c) nodeNameLabels.push(`<g class="lbl fw-node-name${hl(ref)}" data-ref="${ref}">${textSvg(c.cx, c.cy + size * 0.34, name, '', { size, weight: 600, plain: true })}</g>`);
    }
  };
  placeNodeNames();

  // Stabwerte und -namen: mittig auf dem Stab, parallel lesbar, mit Schild. Die engsten Stäbe zuerst; findet ein
  // Schild keinen Platz ohne andere Beschriftung, kommt die knappe Form (nur der Wert, kleiner). Versetzte Schilder
  // bekommen eine dünne Bezugslinie zum Stab. Schmal und zu dicht: nur die Stabnamen, Werte stehen in der Tabelle.
  const barPass = (namesOnly) => {
    const out = [];
    let tight = 0;
    const texts = [];
    for (const info of barInfo) {
      const { bar, lengthM, N } = info;
      const name = v.labels.bars ? barLabel(model, bar.id) : '';
      const force = !namesOnly && solved && v.showForces ? forceText(N, dec) : '';
      const len = !namesOnly && v.showLengths ? `L = ${groupLength(lengthText(lengthM, dec))} m` : '';
      if (!name && !force && !len) continue;
      // gezoomt: Stäbe mit der Mitte ausserhalb des Ausschnitts bekommen kein Schild (es wäre nicht zu sehen)
      if (v.lock) {
        const mx = (info.a[0] + info.b[0]) / 2;
        const my = (info.a[1] + info.b[1]) / 2;
        if (mx < 0 || mx > W || my < 0 || my > H) continue;
      }
      // Länge abgesetzt und gedämpft (FW2-8: „·“ ist sonst das Malzeichen): „O₄ = +111.80 | L = 3.354 m“
      const alone = !name && !force;
      const more = len && !alone ? ` | ${len}` : '';
      const tail = alone ? len : name ? (force ? ` = ${force}` : '') : force;
      const size = v.k.value;
      // nur Namen (zu dicht): mit Vorzeichen, damit Zug/Druck auch ohne Farbe lesbar bleibt (O₁ −, D₂ +, V₁ 0)
      const sign = namesOnly && solved && name ? { tension: ' +', compression: ' −', zero: ' 0' }[info.state] || '' : '';
      let variants;
      // wird es eng, entfällt zuerst die Länge, nie der Name (FW2-8, FW2-20)
      if (namesOnly) variants = [{ name, tail: sign, more: '', size }];
      else if (v.k.compact && v.short) variants = [{ name, tail: name && force ? ` ${force}` : tail, more, size }];
      else variants = [{ name, tail, more, size }];
      if (!namesOnly && more && (name || force)) variants.push({ name, tail: variants[0].tail, more: '', size });
      const last = variants[variants.length - 1];
      // Ausweichgrösse für enge Stellen: am Handy nicht unter 11 px (ZE-2), am Desktop 9.5 px (sonst überdecken sich in
      // sehr dichten Fachwerken Schilder)
      const tightSize = (v.k.compact ? 11 : 9.5) * v.k.scale;
      variants.push({ name: last.name, tail: last.tail, more: last.more, size: Math.min(size, tightSize) });
      // zuletzt ohne „ = “ wie am Handy („O₁ −2 561.25“): grosse Kräfte mit Tausendertrennung sind länger und fänden
      // sonst in dichten Fachwerken öfter nur einen Platz auf einer anderen Beschriftung
      if (name && force && last.tail === ` = ${force}`) variants.push({ name, tail: ` ${force}`, more: '', size: Math.min(size, tightSize) });
      for (const vr of variants) {
        vr.w = richWidth(vr.name, vr.tail + vr.more, vr.size, 600) + (vr.size < 11 ? 7 : 10);
        vr.h = vr.size + (vr.size < 11 ? 4 : 6);
        // nur der Name (mit Vorzeichen): aufrecht, gedreht wären 6 und 9 verwechselbar
        vr.upright = namesOnly || (!vr.tail && !vr.more);
      }
      texts.push({ info, variants, slack: info.lenPx - variants[0].w });
    }
    texts.sort((p, q) => p.slack - q.slack);
    for (const { info, variants } of texts) {
      const { bar, a, b, lenPx, state } = info;
      let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      // Leserichtung wie die Masse: senkrechte Schilder von unten nach oben (−90°)
      if (ang > Math.PI / 2 - 1e-9) ang -= Math.PI;
      if (ang < -Math.PI / 2 - 1e-9) ang += Math.PI;
      const u = [Math.cos(ang), Math.sin(ang)];
      const nrm = [-u[1], u[0]];
      const ref = `A:${bar.id}`;
      // Ausdehnung des Schilds entlang des Stabs und quer dazu (aufrecht anders als gedreht)
      const extent = (vr) => (vr.upright
        ? { along: (Math.abs(u[0]) * vr.w) / 2 + (Math.abs(u[1]) * vr.h) / 2, across: (Math.abs(nrm[0]) * vr.w) / 2 + (Math.abs(nrm[1]) * vr.h) / 2 }
        : { along: vr.w / 2, across: vr.h / 2 });
      const at = (vr, t, off) => ({ cx: a[0] + (b[0] - a[0]) * t + nrm[0] * off, cy: a[1] + (b[1] - a[1]) * t + nrm[1] * off, ang: vr.upright ? 0 : ang });
      // Stellen: auf dem Stab von der Mitte nach aussen, dann parallel daneben in drei Abständen
      const along = [0.5, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.26, 0.74, 0.2, 0.8, 0.15, 0.85];
      const stations = (vr) => {
        const e = extent(vr);
        const room = NODE_R + 3 + e.along;
        const list = along.filter((t) => t * lenPx >= room && (1 - t) * lenPx >= room).map((t) => at(vr, t, 0));
        for (const off of [e.across + 3, e.across + vr.h + 5, e.across + 2 * vr.h + 7]) {
          for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78]) for (const sgn of [-1, 1]) list.push(at(vr, t, off * sgn));
        }
        return list;
      };
      // Bezugslinie einer Stelle: vom Lot auf den Stab bis an den Rand des Schilds (null, wenn der Stab durchs Schild läuft)
      const vx = b[0] - a[0];
      const vy = b[1] - a[1];
      const leaderOf = (c, vr) => {
        // Stab der Länge 0 (Knoten aufeinander, Eingabefehler): keine Bezugslinie, sonst NaN im SVG (RE-7)
        if (!(lenPx > 0)) return null;
        const tFoot = clamp(((c.cx - a[0]) * vx + (c.cy - a[1]) * vy) / (lenPx * lenPx), (NODE_R + 4) / lenPx, 1 - (NODE_R + 4) / lenPx);
        const foot = [a[0] + vx * tFoot, a[1] + vy * tFoot];
        const rot = c.ang || 0;
        const cr = Math.cos(rot);
        const sr = Math.sin(rot);
        const lx = (foot[0] - c.cx) * cr + (foot[1] - c.cy) * sr;
        const ly = -(foot[0] - c.cx) * sr + (foot[1] - c.cy) * cr;
        if (Math.abs(lx) <= vr.w / 2 + 1 && Math.abs(ly) <= vr.h / 2 + 1) return null;
        const k = Math.min((vr.w / 2) / Math.max(Math.abs(lx), 1e-9), (vr.h / 2) / Math.max(Math.abs(ly), 1e-9));
        const edge = [c.cx + lx * k * cr - ly * k * sr, c.cy + lx * k * sr + ly * k * cr];
        return { lx, ly, k, foot, edge };
      };
      // Stellen mit Bezugslinie kosten etwas, solche, deren Linie durch eine Beschriftung liefe, viel
      const leaderCost = (vr) => (c) => {
        const l = leaderOf(c, vr);
        if (!l) return 0;
        return 0.4 + (placer.segmentHitsText(l.foot[0], l.foot[1], l.edge[0], l.edge[1]) ? 40 : 0);
      };
      let chosen = null;
      for (const vr of variants) {
        const best = placer.best(stations(vr), vr.w, vr.h, ref, leaderCost(vr));
        if (!best) continue;
        if (!chosen || best.cost < chosen.best.cost) chosen = { vr, best };
        if (!best.onText) {
          chosen = { vr, best };
          break;
        }
      }
      // noch auf einer Beschriftung: knappste Form wenig verschoben, sonst bleibt die beste Stelle; das Schild liegt
      // dann unter den übrigen Beschriftungen
      if (chosen && (chosen.best.onText || chosen.best.hard) && texts.length <= 80) {
        const vr = variants[variants.length - 1];
        const shifted = [];
        for (const base of stations(vr).slice(0, 12)) {
          for (const dy of [0, -8, 8, -16, 16, -24, 24]) for (const dx of [0, -10, 10, -20, 20]) shifted.push({ ...base, cx: base.cx + dx, cy: base.cy + dy });
        }
        const best = placer.best(shifted, vr.w, vr.h, ref, leaderCost(vr));
        if (best && best.cost < chosen.best.cost) chosen = { vr, best };
      }
      if (!chosen) continue;
      const { vr, best } = chosen;
      const c = placer.place([best.c], vr.w, vr.h, { ignore: ref, search: false, tag: `value:${ref}` });
      const lead = leaderOf(c, vr);
      // schmal oder dicht: jedes Schild, das nicht auf seinem Stab sitzt oder etwas überdeckt, spricht für „nur Namen“
      // (bzw. bei den Namen selbst für „keine Schilder“)
      if (best.hard || (v.short && (lead || (namesOnly && best.onText)))) tight++;
      const color = info.color;
      const own = info.own ? ' fw-own' : '';
      const style = info.own ? ` style="--fw-own: ${info.color}; --fw-own-dark: ${info.ownDark}"` : '';
      const rot = c.ang || 0;
      const deg = r1((rot * 180) / Math.PI);
      // Bezugslinie, wenn der Stab nicht durch das Schild läuft
      const leader = lead
        ? `<line class="fw-leader" x1="${r1(lead.lx * lead.k)}" y1="${r1(lead.ly * lead.k)}" x2="${r1(lead.lx)}" y2="${r1(lead.ly)}" stroke="${TH.mono ? info.lineColor : color}" stroke-width="0.9" stroke-opacity="0.75"/>`
        : '';
      // technische Stile: Schild ohne Rahmen, nur Papier hinter der Schrift (unterbricht den Stab wie eine Masszahl)
      const hw = r1(vr.w / 2);
      const hh = r1(vr.h / 2);
      const tag = TH.tech
        ? `<polygon class="fw-tag" points="${-hw},${-hh} ${hw},${-hh} ${hw},${hh} ${-hw},${hh}" fill="${PAL.paper}"/>`
        : `<rect x="${r1(-vr.w / 2)}" y="${r1(-vr.h / 2)}" width="${r1(vr.w)}" height="${r1(vr.h)}" rx="3.5" fill="${PAL.paper}" stroke="${color}" stroke-width="1"/>`;
      const tw = fontWeight(600);
      out.push(`<g class="lbl fw-value fw-${state}${own}${hl(ref)}" data-ref="${ref}"${style} transform="translate(${r1(c.cx)} ${r1(c.cy)})${deg ? ` rotate(${deg})` : ''}">${leader}`
        + tag
        + `<text x="0" y="${r1(vr.size * 0.36)}" text-anchor="middle" font-size="${vr.size}"${tw ? ` font-weight="${tw}"` : ''} fill="${info.ink || color}" paint-order="stroke">${richSvg(vr.name, vr.tail, vr.size)}`
        + `${vr.more ? `<tspan class="fw-len-part" fill="${PAL.muted}" font-weight="500">${escapeHtml(vr.more)}</tspan>` : ''}</text></g>`);
    }
    return { out, tight };
  };
  const short = v.short;
  let barsDone = barPass(false);
  let namesOnly = false;
  let noBarLabels = false;
  // schmal oder dicht: sobald ein Schild eine Bezugslinie bräuchte oder auf Knoten, Lagern oder Beschriftungen läge
  if (barsDone.tight >= 1 && short && v.labels.bars && solved && (v.showForces || v.showLengths)) {
    // zuerst die Stabnamen, dann die Knotennamen um sie herum
    placer.reset(beforeNodeNames);
    barsDone = barPass(true);
    namesOnly = true;
    placeNodeNames();
  }
  // auch die Namen finden keinen sauberen Platz (Prüfrunde 05.12.: „104 +“ auf Knoten und Stäben am Handy, Block aus
  // Schildern über den Stäben): gar keine Schilder – Farbe und Tabelle genügen, Antippen eines Stabs zeigt die Zeile
  if (barsDone.tight >= 1 && short && barsDone.out.length) {
    placer.reset(beforeNodeNames);
    barsDone = { out: [], tight: 0 };
    noBarLabels = true;
    placeNodeNames();
  }
  valueLabels.push(...barsDone.out);
  labels.push(...nodeNameLabels);

  // Höhenmass rechts hinter allem (deshalb zuletzt)
  if (v.showDims && nodesList.length >= 2) {
    const zs = groupBy('z').sort((p, q) => q.value - p.value);
    if (zs.length >= 2) {
      const yTop = S(0, zs[0].value)[1];
      const yBottom = S(0, zs[zs.length - 1].value)[1];
      const dx = Math.min(W - 22, Math.max(contentRight, placer.extentRight(yTop - 12, yBottom + 12)) + 26);
      dimParts.push(dimLine(dx, yTop - DIM_OVER, dx, yBottom + DIM_OVER, {}));
      placer.segment(dx, yTop, dx, yBottom, 1, 1);
      for (const g of zs) {
        const py = S(0, g.value)[1];
        let right = -Infinity;
        for (const n of g.nodes) right = Math.max(right, screen.get(n.id)[0] + drawnRight(plans.get(n.id)));
        const from = Math.min(right + DIM_GAP, dx - 6);
        extSpecs.push([from, py, dx + EXT_OVER, py]);
        dimParts.push(dimSlash(dx, py, true));
        placer.segment(from, py, dx + EXT_OVER, py, 0.5, 0.5);
      }
      const zChain = chainTexts(zs.slice(1).map((g, i) => zs[i].value - g.value));
      for (let i = 1; i < zs.length; i++) {
        const ya = S(0, zs[i - 1].value)[1];
        const yb = S(0, zs[i].value)[1];
        const focus = focusOf('z', zs[i - 1], zs[i]);
        const size = focus ? v.k.dim + 0.5 : v.k.dim;
        const weight = focus ? 700 : undefined;
        const content = zChain.parts[i - 1];
        const attrs = ` data-dim="z" data-a="${owners(zs[i])}" data-b="${owners(zs[i - 1])}" data-va="${zs[i].value}" data-vb="${zs[i - 1].value}"${focus ? '' : ' class="dim-text"'}`;
        const color = focus ? PAL.preview : DIM_STYLE.text;
        const tw = textWidth(content, size, weight) + 4;
        const ty = (ya + yb) / 2;
        // gedreht links der Masslinie, sonst rechts; zu kurz: waagrecht daneben
        const cands = [];
        if (yb - ya >= tw + 4) {
          cands.push({ cx: dx - DIM_STYLE.textGap - size * 0.45, cy: ty, ang: -Math.PI / 2 });
          cands.push({ cx: dx + DIM_STYLE.textGap + size * 0.45, cy: ty, ang: -Math.PI / 2 });
        }
        const flat = [
          { x: dx + 10, y: ty + 4, anchor: 'start' },
          { x: dx - 7, y: ty + 4, anchor: 'end' },
          { x: dx + 10, y: ya - 5, anchor: 'start' },
          { x: dx + 10, y: yb + 13, anchor: 'start' },
        ].map((k) => anchorToCenter(k, tw, size));
        const c = placer.place([...cands, ...flat], tw, size * 1.15, { reach: 40 });
        if (!c) continue;
        if (c.ang) {
          labels.push(textSvg(c.cx + size * 0.34, c.cy, content, '', { size, color, weight, attrs: `${attrs} transform="rotate(-90 ${r1(c.cx + size * 0.34)} ${r1(c.cy)})"` }));
        } else {
          labels.push(textSvg(c.cx, c.cy + size * 0.34, content, '', { size, color, weight, attrs }));
        }
      }
    }
  }

  // Nur Stabnamen oder keine Schilder (zu dicht): Hinweis unter der Skizze
  let noteText = '';
  if (namesOnly || noBarLabels) {
    const forces = solved && v.showForces;
    const note = noBarLabels && v.labels.bars
      ? (forces ? L('Stabnamen und Stabkräfte: siehe Tabelle', 'Bar names and forces: see table') : L('Stabnamen: siehe Tabelle', 'Bar names: see table'))
      : L('Stabkräfte: siehe Tabelle', 'Bar forces: see table');
    // als Zeile unter der Skizze (HTML, FW2-3), nicht im Bild: lag am Handy auf der Masskette, im gespeicherten Bild
    // fehlt die Tabelle
    noteText = note;
  }

  // ---------- Vorschau beim Zeichnen (Gummiband)
  const pv = v.preview;
  if (pv && typeof pv === 'object') {
    const pt = (q) => (Array.isArray(q) && fin(q[0]) && fin(q[1]) ? S(q[0], q[1]) : null);
    const color = PAL.preview;
    if (pv.kind === 'bar' && screen.has(pv.from) && pt(pv.to)) {
      const a = screen.get(pv.from);
      const b = pt(pv.to);
      const na = nodes.get(pv.from);
      const len = Math.hypot(pv.to[0] - na.x, pv.to[1] - na.z);
      previews.push(seg(a, b, ` stroke="${color}" stroke-width="${BAR_W}" stroke-dasharray="6 4" stroke-linecap="round"`));
      previews.push(`<circle cx="${r1(b[0])}" cy="${r1(b[1])}" r="${NODE_R}" fill="${PAL.paper}" stroke="${color}" stroke-width="1.6"/>`);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 30) {
        const text = `${groupLength(lengthText(len, dec))} m`;
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const nrm = unit(-(b[1] - a[1]), b[0] - a[0]);
        const w = textWidth(text, 11.5, 600) + 6;
        const c = beside(m, nrm[1] <= 0 ? nrm : [-nrm[0], -nrm[1]], w, 14, 4);
        previews.push(textSvg(c.cx, c.cy + 4, text, '', { size: 11.5, color, weight: 600 }));
      }
    } else if (pv.kind === 'node' && pt(pv.at)) {
      const p = pt(pv.at);
      previews.push(`<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="${NODE_R + 1}" fill="${PAL.paper}" stroke="${color}" stroke-width="1.6" stroke-dasharray="3 2"/>`);
      previews.push(`<line x1="${r1(p[0] - 9)}" y1="${r1(p[1])}" x2="${r1(p[0] + 9)}" y2="${r1(p[1])}" stroke="${color}" stroke-width="1"/>`
        + `<line x1="${r1(p[0])}" y1="${r1(p[1] - 9)}" x2="${r1(p[0])}" y2="${r1(p[1] + 9)}" stroke="${color}" stroke-width="1"/>`);
    } else if (pv.kind === 'load' && screen.has(pv.node) && pt(pv.to)) {
      const p = screen.get(pv.node);
      const q = pt(pv.to);
      const dist = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (dist > LOAD_GAP + 4) {
        const u = unit(q[0] - p[0], q[1] - p[1]);
        const tip = [p[0] + u[0] * LOAD_GAP, p[1] + u[1] * LOAD_GAP];
        previews.push(arrowSvg(q[0], q[1], tip[0], tip[1], color, 1.6, 9.5));
        // Wirkrichtung (wie die Eingabe): vom Pfeilende zum Knoten, gegen den Uhrzeigersinn ab +x
        const angle = normAngle((Math.atan2(-(p[1] - q[1]), p[0] - q[0]) * 180) / Math.PI);
        const text = `${label(angle, 1)}°`;
        const w = textWidth(text, 11.5, 600) + 6;
        const c = beside(q, u, w, 14, 6);
        previews.push(textSvg(c.cx, c.cy + 4, text, '', { size: 11.5, color, weight: 600 }));
      }
    }
  }

  // Masshilfslinien: vom Bauteil bis über die Masslinie, durch Beschriftungen hindurch unterbrochen
  for (const [x1, y1, x2, y2] of extSpecs) for (const p of placer.freeParts(x1, y1, x2, y2)) dimParts.push(extLine(...p));

  // ---------- Höhe: ungezoomt genau bis unter Masskette, Reaktionen und Beschriftungen
  if (growable) {
    H = Math.round(Math.max(160, base.minH || 0, placer.extentBottom() + 10, dimsBottom + 8));
    setHeight(frame, H);
  }

  // ---------- Raster
  if (v.showGrid) {
    let step = v.gridStep;
    while (step * frame.scale < 7) step *= 2;
    // dichter als 10 px: nur Hauptlinien (ganze Meter, nötigenfalls 2, 4 … m)
    let majorOnly = false;
    if (step * frame.scale < 10) {
      majorOnly = true;
      step = Math.max(step, 1);
      while (step * frame.scale < 10) step *= 2;
    }
    const { x0, x1, z0, z1 } = frame.visible;
    const isMajor = (value) => majorOnly || Math.abs(value - Math.round(value)) < 1e-7;
    // auf ganzen Pixeln (+0.5 für die 1-px-Linie), damit gleiche Linien gleich stark wirken
    const pix = (p) => Math.round(p - 0.5) + 0.5;
    const lines = [];
    for (let k = Math.ceil(x0 / step); k * step <= x1 && lines.length < 900; k++) {
      const px = S(k * step, 0)[0];
      lines.push(`<line x1="${pix(px)}" y1="0" x2="${pix(px)}" y2="${H}" class="${isMajor(k * step) ? 'grid-major' : 'grid-minor'}"/>`);
    }
    for (let k = Math.ceil(z0 / step); k * step <= z1 && lines.length < 1800; k++) {
      const py = S(0, k * step)[1];
      lines.push(`<line x1="0" y1="${pix(py)}" x2="${W}" y2="${pix(py)}" class="${isMajor(k * step) ? 'grid-major' : 'grid-minor'}"/>`);
    }
    grid.push(`<g class="grid" stroke="${PAL.grid}" stroke-width="1" shape-rendering="crispEdges">${lines.join('')}</g>`);
  }

  // ---------- Meterzahlen am linken und unteren Rand beim (fast) leeren Blatt
  const rulers = [];
  if (nearlyEmpty && !v.print) {
    // Schritt: Vielfaches des Rasters (falls an), so gross, dass die Zahlen nicht zusammenstossen
    let unitStep = 0.05;
    if (v.showGrid) {
      unitStep = v.gridStep;
      while (unitStep * frame.scale < 7) unitStep *= 2;
    }
    const nice = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
    const stepFor = (minPx) => nice.find((c) => c >= unitStep - 1e-9 && Math.abs(c / unitStep - Math.round(c / unitStep)) < 1e-6 && c * frame.scale >= minPx)
      || Math.max(unitStep, 1000);
    const fmt = (value) => String(Math.round(value * 1000) / 1000).replace('-', '−');
    const muted = { size: 10, color: PAL.muted };
    const { x0, x1, z0, z1 } = frame.visible;
    const sx = stepFor(30);
    // steht unten schon die Masskette (ab dem ersten Stab), entfallen die unteren Meterzahlen – sie lägen darauf (FW2-15)
    const chainBelow = dimsBottom > -Infinity;
    for (let k = Math.ceil(x0 / sx); !chainBelow && k * sx <= x1 && rulers.length < 400; k++) {
      const px = S(k * sx, 0)[0];
      if (px < 34 || px > W - 10) continue;
      rulers.push(`<line x1="${r1(px)}" y1="${H}" x2="${r1(px)}" y2="${H - 5}" stroke="${PAL.muted}" stroke-width="1"/>`);
      rulers.push(textSvg(px, H - 8, fmt(k * sx), '', { ...muted }));
    }
    const sz = stepFor(22);
    for (let k = Math.ceil(z0 / sz); k * sz <= z1 && rulers.length < 800; k++) {
      const py = S(0, k * sz)[1];
      if (py < TOP_BAND + 6 || py > H - 24) continue;
      // links ohne Strich (er sähe aus wie ein Minuszeichen), rechtsbündig vor dem Blatt
      rulers.push(textSvg(28, py + 3.5, fmt(k * sz), '', { ...muted, anchor: 'end' }));
    }
    rulers.push(textSvg(6, H - 8, '[m]', '', { ...muted, anchor: 'start' }));
  }

  // ---------- Markierung (Hover/Auswahl): Saum wie StatiCulator (#figure[data-hl="glow"])
  const halo = (id, opacity) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">`
    + '<feMorphology in="SourceAlpha" operator="dilate" radius="2.4" result="d"/><feGaussianBlur in="d" stdDeviation="1.3" result="b"/>'
    + `<feFlood flood-color="${PAL.preview}" flood-opacity="${opacity}"/><feComposite in2="b" operator="in" result="h"/>`
    + '<feMerge><feMergeNode in="h"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
  const defs = v.print ? '' : `<defs>${halo('sc-hl-hover', 0.32)}${halo('sc-hl-sel', 0.6)}</defs>`;

  const anySel = [...selected].some((ref) => emitted.has(ref));
  const anyHover = v.hoverSource === 'table' && [...hovered].some((ref) => emitted.has(ref));
  const classes = ['figure', 'fw-sketch'];
  if (v.colorBy === 'bar') classes.push('fw-by-bar');
  if (TH.tech) classes.push('fw-tech', `fw-style-${TH.key}`);
  if (TH.paper) classes.push('fw-paper');
  if (v.print) classes.push('print');
  if (anySel) classes.push('has-sel');
  if (anyHover) classes.push('has-hover');
  if (solved) classes.push('solved');
  const aria = solved
    ? L('Systemskizze des Fachwerks mit Lasten, Lagerkräften und Stabkräften', 'Truss diagram with loads, support reactions and bar forces')
    : L('Systemskizze des Fachwerks', 'Truss diagram');

  const layer = (cls, parts) => (parts.length ? `<g class="${cls}">${parts.join('')}</g>` : '');
  const svg = `<svg class="${classes.join(' ')}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(aria)}"`
    + ` shape-rendering="geometricPrecision" text-rendering="geometricPrecision" font-family="${TH.font}">`
    + `${defs}${TH.paper ? `<rect class="fw-paper-bg" x="0" y="0" width="${W}" height="${H}" fill="${PAL.paper}"/>` : ''}${grid.join('')}${layer('fw-ruler', rulers)}${ghost.length ? `<g class="drag-ghost">${ghost.join('')}</g>` : ''}${layer('fw-under', under)}`
    + `${shapes.join('')}${layer('fw-dims', dimParts)}${layer('fw-cut-layer', overlay)}${valueLabels.join('')}${labels.join('')}${panelParts === shapes ? '' : panelParts.join('')}`
    + `${previews.length ? `<g class="fw-preview">${previews.join('')}</g>` : ''}${handles.join('')}</svg>`;
  // gesetzte Beschriftungen (Mitte, Grösse, Neigung) – z. B. für Treffer und Tests; Stabschilder als value:A:id
  frame.labels = placer.placed;
  frame.style = TH.key;
  frame.note = noteText;
  return { svg, frame };
}

// Kandidat in Textschreibweise ({ x, y = Grundlinie, anchor }) → Mitte des Kastens
function anchorToCenter(k, w, size) {
  const anchor = k.anchor || 'middle';
  const cx = anchor === 'start' ? k.x + w / 2 - 3 : anchor === 'end' ? k.x - w / 2 + 3 : k.x;
  return { cx, cy: k.y - size * 0.34 };
}

// Stellen für die Beschriftung einer Lagerreaktion (p = Knoten im Bild). Senkrechter Pfeil in Lagerrichtung: neben
// dem Schaft auf der Innenseite (Stapel bleibt kompakt, wie StatiCulator). Waagrechter Pfeil in Lagerrichtung (Wand):
// unter bzw. über dem Pfeil, bündig ab der Ecke, damit die Zahl nicht in das Lagersymbol ragt. Querpfeil: auf der
// vom Lager abgewandten Seite.
function reactionCandidates(r, p, w, h) {
  const start = [p[0] + r.start[0], p[1] + r.start[1]];
  const far = [p[0] + r.far[0], p[1] + r.far[1]];
  const mid = [(start[0] + far[0]) / 2, (start[1] + far[1]) / 2];
  const inner = [-r.tOut[0], -r.tOut[1]];
  const back = [-r.g[0], -r.g[1]];
  // unter dem Pfeilende, bündig ab dem Schaft nach innen bzw. aussen (wenn mittig kein Platz ist, z. B. am Bildrand)
  const flushEnd = (dir) => {
    const e = 4 + (Math.abs(r.g[0]) * w) / 2 + (Math.abs(r.g[1]) * h) / 2;
    const s = (Math.abs(dir[0]) * w) / 2 + (Math.abs(dir[1]) * h) / 2 - 6;
    return { cx: far[0] + r.g[0] * e + dir[0] * s, cy: far[1] + r.g[1] * e + dir[1] * s };
  };
  if (r.normal && Math.abs(r.g[1]) > 0.5) {
    return [
      beside(mid, inner, w, h, 7),
      beside(mid, r.tOut, w, h, 7),
      beside(far, r.g, w, h, 4),
      flushEnd(inner),
      flushEnd(r.tOut),
      beside(far, inner, w, h, 7),
      beside(far, r.tOut, w, h, 7),
      beside([far[0] + r.g[0] * 16, far[1] + r.g[1] * 16], r.g, w, h, 4),
    ];
  }
  if (r.normal) {
    return [
      anchorBeside(start, r.g, inner, w, h),
      anchorBeside(start, r.g, r.tOut, w, h),
      beside(far, r.g, w, h, 6),
      anchorBeside(far, back, inner, w, h),
      anchorBeside(far, back, r.tOut, w, h),
      anchorBeside([start[0] + inner[0] * 16, start[1] + inner[1] * 16], r.g, inner, w, h),
    ];
  }
  if (r.wall && !r.normal) {
    return [
      beside(mid, back, w, h, 6),
      beside(far, r.tOut, w, h, 4),
      beside(mid, r.g, w, h, 6),
      beside([far[0] + back[0] * 6, far[1] + back[1] * 6], back, w, h, 4),
    ];
  }
  // Querpfeil: mit Pfeil in Lagerrichtung bündig neben dessen Schaft (sonst läge die Zahl darauf), sonst mittig
  const flush = anchorBeside(start, r.tOut, r.g, w, h);
  const centered = beside(mid, r.g, w, h, 5);
  return [
    r.withNormal ? flush : centered,
    r.withNormal ? centered : flush,
    beside(far, r.tOut, w, h, 6),
    beside(mid, back, w, h, 5),
    beside([mid[0] + r.g[0] * 16, mid[1] + r.g[1] * 16], r.g, w, h, 5),
  ];
}

// Kasten bündig an einem Pfeilanfang: entlang along vom Punkt weg, auf der Seite side
function anchorBeside(p, along, side, w, h) {
  const ea = 4 + (Math.abs(along[0]) * w) / 2 + (Math.abs(along[1]) * h) / 2;
  const es = 5 + (Math.abs(side[0]) * w) / 2 + (Math.abs(side[1]) * h) / 2;
  return { cx: p[0] + along[0] * ea + side[0] * es, cy: p[1] + along[1] * ea + side[1] * es };
}
