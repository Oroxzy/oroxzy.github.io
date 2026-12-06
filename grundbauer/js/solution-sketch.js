// Skizzen im Lösungsweg von Grundbauer Web: kleine Ausschnitte mit den Zahlen des Schritts. SVG als Text, ohne DOM
// (Node-Tests: tests-sketch.js).
//
// Jeder Schritt mit Skizze bekommt in der Überschrift einen Knopf „Skizze“ (aria-expanded, aria-controls); das Bild
// steht unter der Überschrift, anfangs aufgeklappt (Wunsch des Nutzers, 06.12.2026). Zugeklappt bleibt zugeklappt, auch
// wenn der Lösungsweg neu entsteht (Eingabe, Stufe, Sprache, Stil): Der Zustand hängt an einem festen Schlüssel je
// Skizze (Art, Seite, Schicht), steht hier im Modul und nicht im Modell (Datei, Link und „unverändert“ bleiben gleich)
// und wird schon beim Erzeugen ins HTML geschrieben (zugeklappt: hidden). Gedruckt wird nur, was aufgeklappt ist
// (css/solution-sketch.css). Breit steht das Bild rechts neben der Rechnung, schmal (Handy) über die ganze Breite unter
// der Überschrift.
//
// Stil wie die grosse Skizze (model.view.style, js/figure.js): 'simple' Farbflächen, 'hatch' Schraffur (Signaturen
// über den aufgehellten Schichtfarben, Beton schraffiert, Druckflächen mit Umriss und Schraffur senkrecht zur Wand,
// Formelzeichen kursiv), 'book' Lehrbuch und 'sepia' Sepia (Tinte auf Papier, Serifenschrift; Sepia auf getöntem
// Papier), 'accent' Tusche (Schnitt schwarzweiss, Druckfiguren farbig). Die Farben stehen als Attribut
// (COLORS bzw. die Palette des Stils), dunkel über css/figure.css (.gb-sketch, .gb-textbook); der Druck bleibt hell.
//
// Gezeichnet wird aus den Ergebnisobjekten, nicht aus eigenen Annahmen über die Rechnung:
//   Erddruck   Teilschichten, Ordinaten und massgebende Verteilung (part.pTop/pBottom, governs, net, min), Winkel je
//              Teilschicht (part.alpha/beta/delta), Resultierende side.E und side.z
//   Stützmauer geometry, bodies, earthLoads, axis, surcharge, pressures[].F/z/lever, moments.rows, sliding,
//              soilPressure; Teilflächen von Fundament und Wand mit Eckpunkten aus solution-wall.js (data.parts, Nummern
//              wie in der Tabelle des Schritts).
//              Angriffsebene des Erddrucks: pressures[].x, sonst wall.pressurePlane.x, sonst das Fersenende
//              (geometry.x.heelR); trägt ein Anteil eine senkrechte Komponente (pressures[].Fv, > 0 nach unten), ist
//              sein Pfeil entsprechend geneigt. Mit Ferse (pressurePlane.heel) ist die Ebene durch das Fersenende
//              gestrichelt eingezeichnet, von der Sohle bis pressurePlane.topY; bei der Wahl „Wandrücken“
//              (pressurePlane.route 'back') greift der Erddruck am Wandrücken an und das Gelände hinter der Mauer
//              folgt earthLoads.betaActive (0, ohne Erdkeil). Anteile aus der Auflast (type 'surcharge') heissen E_aq.
//   Spundwand  H, T, u, q, gamma, Hfict, qStandard, L, Treq, Tgov, length, anchorDepth, A, hydraulic, profile
// Ändert sich die Rechnung (Lage, Grösse, Hebel), folgen die Skizzen ohne eigene Anpassung.
//
// Einbau:
//   sketchOptions(opts.sketch)               → { style } oder null (false: keine Skizzen)
//   withSketch(stepHtml, sketch, kind, data) → Schritt mit Knopf und Bild (ohne Bild unverändert)
//   sketchLast(ctx, kind, data)              → letzter Schritt in ctx.blocks (solution-sheet.js, solution-wall.js)
//   bindSketches(root)                       → Knöpfe (app.js nach enhanceSteps)
//   drawSketch(kind, data, { style, uid })   → nur das Bild (Tests)
// kind: coef · layer · total · dimensions · bodies · weight · soilLoad · surcharge · pressures · moments · tipping ·
//       sliding · base · sheetHeight · anchor · heave · embedment
import { L } from './i18n.js';
import { fixed, escapeHtml } from '../shared/format.js';
import { DIM_STYLE, dimSlash, dimLine, extLine } from '../shared/dimension.js';
import { COLORS, FIGURE_STYLE_DEFS, soilKind } from './figure.js';

export const SKETCH_KINDS = ['coef', 'layer', 'total', 'dimensions', 'bodies', 'weight', 'soilLoad', 'surcharge', 'pressures', 'moments', 'tipping', 'sliding', 'base', 'sheetHeight', 'anchor', 'heave', 'embedment'];
const STYLE_NAMES = ['simple', ...Object.keys(FIGURE_STYLE_DEFS)]; // wie FIGURE_STYLES in figure.js

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const DEG = Math.PI / 180;
const EPS = 1e-9;
// Schichtfarben wie css/grundbauer.css (--gb-layer-N) und figure.js
const LAYER_HEX = ['#ecd9a0', '#cfa55c', '#ad7a42', '#c2bba2', '#9a9463', '#d09a78', '#85705b', '#dccbb6'];

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, fallback = 0) => (fin(v) ? v : fallback);
const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const esc = escapeHtml;
const minus = (t) => String(t).replace(/^-/, '−');
const nf = (v, d) => minus(fixed(v, d)); // Zahl mit d Stellen, echtes Minus
// Winkel und Eingaben ohne überflüssige Nullen (25, 32.5, 16.67)
const ang = (v) => {
  const t = fixed(v, 2);
  return minus(t.includes('.') ? t.replace(/\.?0+$/, '') : t);
};

// ---------------------------------------------------------------- Zustand beim Zeichnen (drawSketch setzt und räumt auf)

let P = COLORS; // Palette des Stils
let S = null; // Kennwerte „Schraffur“ bzw. „Tusche“ (figure.js), null = einfach
let STYLE = 'simple';
let PATS = new Map(); // Muster dieses Bilds
let UID = 'x';
const HL = () => P.result; // Hervorhebung (Masse, um die es im Schritt geht)

// ---------------------------------------------------------------- Text

// Textbreite: im Browser gemessen, sonst geschätzt
let measureContext = null;
function plainWidth(text, size, weight) {
  const t = String(text);
  if (!t) return 0;
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    if (measureContext === null) {
      try {
        measureContext = document.createElement('canvas').getContext('2d') || false;
      } catch {
        measureContext = false;
      }
    }
    if (measureContext) {
      measureContext.font = `${weight || 400} ${size}px ${(S && S.font) || FONT}`; // Schrift des Stils (Lehrbuch, Sepia: Serifen)
      return measureContext.measureText(t).width;
    }
  }
  return t.length * size * (weight >= 600 ? 0.6 : 0.56);
}

const SUB = /(_\{[^}]*\}|_[A-Za-z0-9′,αβγδφ]+)/g;
// Beschriftung mit Index: „E_ah“, „σ_v,oben“, „G_{Mauer}“ → Index tiefgestellt (wie figure.js). In „Schraffur“ und
// „Tusche“ steht das Formelzeichen am Anfang kursiv (wie in der grossen Skizze).
function rich(content, size) {
  const parts = String(content).split(SUB);
  const dy = r1(size * 0.28);
  let out = '';
  let low = false;
  let first = true;
  for (const part of parts) {
    if (!part) continue;
    if (part[0] === '_') {
      const sub = part[1] === '{' ? part.slice(2, -1) : part.slice(1);
      out += `<tspan font-size="${r1(size * 0.76)}"${low ? '' : ` dy="${dy}"`}>${esc(sub)}</tspan>`;
      low = true;
    } else {
      let text = esc(part);
      if (first && S) text = text.replace(/^([A-Za-zαβγδεφσθ])(?=$|[\s′/=])/, '<tspan font-style="italic">$1</tspan>');
      out += low ? `<tspan dy="-${dy}">${text}</tspan>` : text;
      low = false;
    }
    first = false;
  }
  return out;
}
function richWidth(content, size, weight) {
  let w = 0;
  for (const part of String(content).split(SUB)) {
    if (!part) continue;
    if (part[0] === '_') w += plainWidth(part[1] === '{' ? part.slice(2, -1) : part.slice(1), size * 0.76, weight);
    else w += plainWidth(part, size, weight);
  }
  return w;
}

function txt(x, y, content, { size = 10, color = P.ink, anchor = 'start', weight = 0, halo = true, rotate = 0, cls = '' } = {}) {
  const rot = rotate ? ` transform="rotate(${rotate} ${r1(x)} ${r1(y)})"` : '';
  const saum = halo ? ` stroke="${P.paper}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"` : '';
  let plate = '';
  // Tusche: Schild in Papierfarbe hinter der Schrift (die dunklen Signaturen liefen sonst durch den Saum)
  if (S && S.plate && halo && !rotate) {
    const w = richWidth(content, size, weight);
    const x1 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    plate = `<rect class="gb-plate" x="${r1(x1 - 1.5)}" y="${r1(y - size * 0.82)}" width="${r1(w + 3)}" height="${r1(size * 1.12)}" rx="1.5" fill="${P.paper}"/>`;
  }
  return `${plate}<text${cls ? ` class="${cls}"` : ''} x="${r1(x)}" y="${r1(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}"${weight ? ` font-weight="${weight}"` : ''}${saum}${rot}>${rich(content, size)}</text>`;
}

// Beschriftungen ohne Überlappung: jede Beschriftung nimmt den ersten freien Platz aus ihrer Liste; findet sie keinen,
// entfällt sie (die Zahl steht in der Beschreibung des Bilds und in der Rechnung daneben)
class Labels {
  constructor(W) {
    this.W = W;
    this.boxes = [];
    this.svg = '';
    this.bottom = 0;
  }

  block(x1, y1, x2, y2) {
    this.boxes.push({ x1: Math.min(x1, x2), x2: Math.max(x1, x2), y1: Math.min(y1, y2), y2: Math.max(y1, y2) });
  }

  boxOf(c, w, size) {
    if (c.rotate) return { x1: c.x - size * 0.85, x2: c.x + size * 0.3, y1: c.y - w / 2 - 1, y2: c.y + w / 2 + 1 };
    const anchor = c.anchor || 'start';
    const x1 = anchor === 'middle' ? c.x - w / 2 : anchor === 'end' ? c.x - w : c.x;
    return { x1: x1 - 1.5, x2: x1 + w + 1.5, y1: c.y - size * 0.82, y2: c.y + size * 0.3 };
  }

  fits(b) {
    if (!(b.x1 >= 0.5 && b.x2 <= this.W - 0.5 && b.y1 >= 0.5)) return false;
    return !this.boxes.some((o) => b.x1 < o.x2 && o.x1 < b.x2 && b.y1 < o.y2 && o.y1 < b.y2);
  }

  // cands: [{ x, y, anchor?, rotate? }] → Platz oder null
  put(cands, content, opts = {}) {
    const size = opts.size || 10;
    const w = richWidth(content, size, opts.weight);
    for (const c of cands) {
      if (!c || !fin(c.x) || !fin(c.y)) continue;
      const box = this.boxOf(c, w, size);
      if (!this.fits(box)) continue;
      this.boxes.push(box);
      this.bottom = Math.max(this.bottom, box.y2);
      this.svg += txt(c.x, c.y, content, { ...opts, anchor: c.anchor || opts.anchor || 'start', rotate: c.rotate ? -90 : 0 });
      return { ...c, box, w };
    }
    return null;
  }
}

// ---------------------------------------------------------------- SVG-Bausteine

const ln = (x1, y1, x2, y2, color, { w = 1, dash = '', cls = '', cap = '', op = null } = {}) => `<line${cls ? ` class="${cls}"` : ''} x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}${cap ? ` stroke-linecap="${cap}"` : ''}${op !== null ? ` stroke-opacity="${op}"` : ''}/>`;
const ptsText = (list) => list.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ');
function pg(list, { fill = 'none', stroke = 'none', w = 1, op = null, dash = '', style = '', cls = '', sop = null } = {}) {
  if (!list || list.length < 3 || !list.every((p) => fin(p[0]) && fin(p[1]))) return '';
  return `<polygon${cls ? ` class="${cls}"` : ''} points="${ptsText(list)}" fill="${fill}"${op !== null ? ` fill-opacity="${op}"` : ''} stroke="${stroke}"${stroke !== 'none' ? ` stroke-width="${w}" stroke-linejoin="round"` : ''}${sop !== null ? ` stroke-opacity="${sop}"` : ''}${dash ? ` stroke-dasharray="${dash}"` : ''}${style ? ` style="${style}"` : ''}/>`;
}
const pl = (list, color, { w = 1, dash = '', cls = '' } = {}) => `<polyline${cls ? ` class="${cls}"` : ''} points="${ptsText(list)}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const rectPts = (x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];

// Pfeil von (x1, y1) nach (x2, y2), Spitze am Ende
function arrow(x1, y1, x2, y2, color, { w = 1.5, head = 6, dash = '' } = {}) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (!(len > 0.5)) return '';
  const ux = dx / len;
  const uy = dy / len;
  const h = Math.min(head, len * 0.6);
  const bx = x2 - ux * h;
  const by = y2 - uy * h;
  const wx = -uy * h * 0.42;
  const wy = ux * h * 0.42;
  return `<g><line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(bx)}" y2="${r1(by)}" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`
    + `<path d="M${r1(x2)},${r1(y2)}L${r1(bx + wx)},${r1(by + wy)}L${r1(bx - wx)},${r1(by - wy)}Z" fill="${color}"/></g>`;
}

// Winkelbogen um (cx, cy) vom Strahl v1 zum Strahl v2 (Bildschirmkoordinaten), der kürzere Weg → { svg, mid }
function arcSvg(cx, cy, r, v1, v2, color, { w = 1 } = {}) {
  const a1 = Math.atan2(v1[1], v1[0]);
  let d = Math.atan2(v2[1], v2[0]) - a1;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const mid = a1 + d / 2;
  if (Math.abs(d) < 0.01) return { svg: '', mid };
  const p1 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
  const p2 = [cx + r * Math.cos(a1 + d), cy + r * Math.sin(a1 + d)];
  return { svg: `<path d="M${r1(p1[0])},${r1(p1[1])}A${r1(r)},${r1(r)} 0 0 ${d > 0 ? 1 : 0} ${r1(p2[0])},${r1(p2[1])}" fill="none" stroke="${color}" stroke-width="${w}"/>`, mid };
}
// Platz für eine Beschriftung in Richtung der Winkelhalbierenden
function arcSpot(cx, cy, r, mid, size) {
  const c = Math.cos(mid);
  return { x: cx + r * Math.cos(mid), y: cy + r * Math.sin(mid) + size * 0.35, anchor: c > 0.35 ? 'start' : c < -0.35 ? 'end' : 'middle' };
}

// Masslinie waagrecht (ohne Zahl): Schrägstriche an beiden Enden, Hilfslinien optional
function dimH(x1, x2, y, { color = null, ext = null } = {}) {
  const a = Math.min(x1, x2);
  const b = Math.max(x1, x2);
  let out = '';
  if (ext) ext.forEach(([x, y0]) => { if (Math.abs(y0 - y) > 2) out += extLine(x, y0, x, y + (y > y0 ? 3 : -3)); });
  if (b - a < 0.5) return out;
  return out + dimLine(a - 3, y, b + 3, y, { color }) + dimSlash(a, y, false, { k: 0.62, color }) + dimSlash(b, y, false, { k: 0.62, color });
}
// Masslinie senkrecht (ohne Zahl)
function dimV(x, y1, y2, { color = null, ext = null } = {}) {
  const a = Math.min(y1, y2);
  const b = Math.max(y1, y2);
  let out = '';
  if (ext) ext.forEach(([x0, y]) => { if (Math.abs(x0 - x) > 2) out += extLine(x0, y, x + (x > x0 ? 3 : -3), y); });
  if (b - a < 0.5) return out;
  return out + dimLine(x, a - 3, x, b + 3, { color }) + dimSlash(x, a, true, { k: 0.62, color }) + dimSlash(x, b, true, { k: 0.62, color });
}
// Zahl an einer waagrechten Masslinie: darüber in der Mitte, sonst darunter, sonst seitlich daneben
function dimHLabel(lab, x1, x2, y, content, { color = null, size = 9, below = false } = {}) {
  const a = Math.min(x1, x2);
  const b = Math.max(x1, x2);
  const m = (a + b) / 2;
  const over = { x: m, y: y - 5, anchor: 'middle' };
  const under = { x: m, y: y + size + 1.5, anchor: 'middle' };
  const cands = below ? [under, over] : [over, under];
  cands.push({ x: b + 6, y: y + size * 0.35, anchor: 'start' }, { x: a - 6, y: y + size * 0.35, anchor: 'end' });
  return lab.put(cands, content, { size, color: color || DIM_STYLE.text, cls: color ? '' : 'dim-text' });
}
// Zahl an einer senkrechten Masslinie: gedreht längs der Linie, wenn sie hineinpasst, sonst aufrecht daneben
function dimVLabel(lab, x, y1, y2, content, { color = null, size = 9, side = 'left' } = {}) {
  const a = Math.min(y1, y2);
  const b = Math.max(y1, y2);
  const m = (a + b) / 2;
  const style = { size, color: color || DIM_STYLE.text, cls: color ? '' : 'dim-text' };
  const w = richWidth(content, size);
  const cands = [];
  if (w + 6 <= b - a) cands.push({ x: side === 'left' ? x - 5 : x + size + 1, y: m, anchor: 'middle', rotate: true });
  const up = { x: side === 'left' ? x - 4 : x + 4, y: m + size * 0.35, anchor: side === 'left' ? 'end' : 'start' };
  cands.push(up, { ...up, y: a - 4 }, { ...up, y: b + size + 2 }, { x, y: a - 5, anchor: 'middle' }, { x, y: b + size + 3, anchor: 'middle' });
  return lab.put(cands, content, style);
}

// ---------------------------------------------------------------- Flächen je Stil

function pattern(key, w, h, body, transform = '') {
  const id = `gbs-${S ? S.key : 's'}-${UID}-${key}`;
  if (!PATS.has(id)) PATS.set(id, `<pattern id="${id}" width="${r1(w)}" height="${r1(h)}" patternUnits="userSpaceOnUse"${transform ? ` patternTransform="${transform}"` : ''}>${body}</pattern>`);
  return `url(#${id})`;
}
// Schraffur aus parallelen Linien (0 waagrecht, 90 senkrecht, 45 schräg)
const lineHatch = (key, color, gap, sw, angle = 0, cls = 'gb-hatch') => pattern(`${key}-${String(color).replace('#', '')}`, gap, gap,
  `<line class="${cls}" x1="-1" y1="${r1(gap / 2)}" x2="${r1(gap + 1)}" y2="${r1(gap / 2)}" stroke="${color}" stroke-width="${sw}"/>`, angle ? `rotate(${angle})` : '');

// Bodensignatur wie figure.js (Kies Kreise, Sand Punkte, Silt Schrägstriche, Ton waagrechte Striche), etwas dichter
function soilPattern(kind, variant) {
  const f = (variant ? 1.4 : 1) * 0.8;
  const op = S.sigOp;
  const dot = (t, x, y) => `<circle class="gb-sig-f" cx="${r1(x * t)}" cy="${r1(y * t)}" r="${S.dot}" fill="${S.sig}" fill-opacity="${op}"/>`;
  const ring = (t, x, y, r) => `<circle class="gb-sig-s" cx="${r1(x * t)}" cy="${r1(y * t)}" r="${r1(r * 0.85)}" fill="none" stroke="${S.sig}" stroke-width="${S.sigW}" stroke-opacity="${op}"/>`;
  const dash = (x1, y1, x2, y2) => `<line class="gb-sig-s" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${S.sig}" stroke-width="${S.sigW}" stroke-opacity="${op}" stroke-linecap="round"/>`;
  const key = `sig-${kind}${variant}`;
  if (kind === 'gravel') {
    const t = 28 * f;
    return pattern(key, t, t, [[0.2, 0.24, 2.6], [0.68, 0.16, 2], [0.44, 0.56, 2.9], [0.84, 0.62, 2.1], [0.16, 0.8, 2.2], [0.62, 0.88, 1.8]].map((p) => ring(t, ...p)).join('')
      + [[0.42, 0.2], [0.12, 0.5], [0.66, 0.4], [0.38, 0.86], [0.88, 0.9]].map((p) => dot(t, ...p)).join(''));
  }
  if (kind === 'gsand') {
    const t = 30 * f;
    return pattern(key, t, t, [[0.3, 0.3, 2.1], [0.76, 0.74, 1.8]].map((p) => ring(t, ...p)).join('')
      + [[0.1, 0.12], [0.62, 0.1], [0.86, 0.36], [0.5, 0.48], [0.1, 0.62], [0.34, 0.8], [0.6, 0.92], [0.9, 0.9]].map((p) => dot(t, ...p)).join(''));
  }
  if (kind === 'silt' || kind === 'sandsilt') {
    const u = 20 * f;
    const v = 13 * f;
    return pattern(key, u, v, dash(1.5, v * 0.25, u * 0.5 - 2, v * 0.25) + dash(u * 0.5 + 1.5, v * 0.75, u - 2, v * 0.75)
      + (kind === 'sandsilt' ? dot(1, u * 0.75, v * 0.25) + dot(1, u * 0.25, v * 0.75) : ''), `rotate(${variant ? 45 : -45})`);
  }
  if (kind === 'clay') {
    const w = 28 * f;
    const h = 13 * f;
    return pattern(key, w, h, dash(2, h * 0.25, 13 * f, h * 0.25) + dash(16 * f, h * 0.75, w - 2, h * 0.75));
  }
  const t = 24 * f;
  return pattern(key, t, t, [[0.12, 0.18], [0.58, 0.08], [0.85, 0.36], [0.36, 0.44], [0.08, 0.7], [0.62, 0.66], [0.9, 0.88], [0.34, 0.9]].map((p) => dot(t, ...p)).join(''));
}

// Boden einer Schicht. soil: { n (Farbe 1…8), kind, variant }; op Deckkraft der Farbe (einfacher Stil)
function soilFill(points, soil, { op = 0.8 } = {}) {
  const n = clamp(Math.round(num(soil && soil.n, 1)), 1, 8);
  const hex = LAYER_HEX[n - 1];
  const style = `fill:var(--gb-layer-${n}, ${hex})`;
  if (!S) return pg(points, { fill: hex, style, op, stroke: P.layerLine, w: 0.6, sop: 0.4, cls: 'gb-layer' });
  let out = S.paper ? pg(points, { fill: P.paper, cls: 'gb-soil-paper' }) : pg(points, { fill: hex, style, op: S.soilOp, cls: 'gb-soil-tint' });
  out += pg(points, { fill: soilPattern((soil && soil.kind) || 'sand', (soil && soil.variant) || 0), cls: 'gb-soil-sig' });
  out += pg(points, { stroke: P.layerLine, w: 0.7, sop: 0.55, cls: 'gb-soil-edge' });
  return out;
}
// Boden ohne Angabe (grau)
const restFill = (points) => (S
  ? pg(points, { fill: P.rest, stroke: P.guide, w: 0.6, cls: 'gb-soil-rest' })
  : pg(points, { fill: P.rest, stroke: P.guide, w: 0.6, cls: 'gb-plain' }));
// Beton: Fläche, in „Schraffur“ und „Tusche“ mit 45°-Schraffur
const concreteFill = (points) => (S
  ? pg(points, { fill: P.concrete, stroke: P.concreteLine, w: S.line * 0.8, cls: 'gb-concrete' })
    + pg(points, { fill: lineHatch('beton', P.concreteLine, 5.5, 0.6, 45, 'gb-hatch-concrete'), cls: 'gb-concrete-hatch' })
  : pg(points, { fill: P.concrete, stroke: P.concreteLine, w: 1, cls: 'gb-concrete' }));
// Druckfläche: einfach als Farbfläche, sonst Umriss mit Schraffur (angle: 0 waagrecht = senkrecht zur Wand)
function areaFill(points, color, { angle = 0, op = 0.22 } = {}) {
  if (!S) return pg(points, { fill: color, op, stroke: color, w: 1.2, cls: 'gb-area' });
  return (S.tint ? pg(points, { fill: color, op: S.tint, cls: 'gb-area gb-tint' }) : '')
    + pg(points, { fill: lineHatch(`h${angle}`, color, S.gap * 0.8, S.hatchW, angle), stroke: color, w: S.line * 0.8, cls: 'gb-hatched' });
}
// Wasser im Boden: in „Schraffur“ und „Tusche“ leicht getönt
const waterTint = (points) => (S ? pg(points, { fill: P.water, op: S.waterTint, cls: 'gb-water-tint' }) : '');
// Spundbohle
const pileRect = (x, y1, y2) => pg(rectPts(x - 1.6, y1, x + 1.6, y2), { fill: P.pile, stroke: P.ink, w: 0.6, cls: 'gb-pile' });

// Gelände- bzw. Sohlenlinie; in „Schraffur“ und „Tusche“ mit Erdkamm darunter
function terrain(x0, y0, x1, y1, { comb = true, w = 1.3 } = {}) {
  let out = ln(x0, y0, x1, y1, P.layerLine, { w, cls: 'gb-terrain' });
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (!S || !comb || !(len > 14)) return out;
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  let d = '';
  for (let g = 6; g + 8 < len; g += 20) {
    for (const o of [0, 3.5, 7]) {
      const px = x0 + ux * (g + o);
      const py = y0 + uy * (g + o);
      d += `M${r1(px)},${r1(py + 0.6)}l-4,4`;
    }
  }
  return out + `<path class="gb-terrain gb-comb" d="${d}" fill="none" stroke="${P.layerLine}" stroke-width="${S.sigW * 0.85}" stroke-linecap="round"/>`;
}

// Wasserspiegel-Zeichen ▽ mit zwei Strichen darunter
function waterMark(x, y) {
  return pg([[x - 4.5, y - 7], [x + 4.5, y - 7], [x, y - 1]], { fill: 'none', stroke: P.water, w: 1 })
    + ln(x - 4, y + 2.5, x + 4, y + 2.5, P.water, { w: 0.9 }) + ln(x - 2.5, y + 5, x + 2.5, y + 5, P.water, { w: 0.9 });
}

// Auflast: Pfeilreihe von x1 bis x2 über y
function loadArrows(x1, x2, y, { n = 0, len = 11 } = {}) {
  const a = Math.min(x1, x2);
  const b = Math.max(x1, x2);
  if (!(b - a > 4)) return '';
  const count = n || Math.max(2, Math.round((b - a) / 14) + 1);
  let out = ln(a, y - len, b, y - len, P.load, { w: 1 });
  for (let i = 0; i < count; i++) {
    const x = a + ((b - a) * i) / (count - 1);
    out += arrow(x, y - len, x, y - 0.5, P.load, { w: 1, head: 4 });
  }
  return out;
}

// Kippachse ⊙
const axisMark = (x, y) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="3.6" fill="${P.paper}" stroke="${P.active}" stroke-width="1.4"/><circle cx="${r1(x)}" cy="${r1(y)}" r="1.2" fill="${P.active}"/>`;

// Bruchkante (Ausschnitt geht weiter): kleine Zickzacklinie
const breakLine = (x1, x2, y) => pl([[x1, y], [x1 + (x2 - x1) * 0.42, y], [x1 + (x2 - x1) * 0.48, y - 3.5], [x1 + (x2 - x1) * 0.56, y + 3.5], [x1 + (x2 - x1) * 0.62, y], [x2, y]], P.muted, { w: 0.9 });

// kleines Formzeichen hinter einer Beschriftung: Rechteck oder Dreieck (Rechteck- bzw. Dreieckanteil)
function formIcon(x, y, type, color) {
  if (type === 'rect') return `<rect x="${r1(x)}" y="${r1(y - 6.5)}" width="5" height="6.5" fill="none" stroke="${color}" stroke-width="1"/>`;
  if (type === 'tri') return pg([[x, y - 6.5], [x, y], [x + 5.5, y]], { stroke: color, w: 1 });
  return '';
}

function svgRoot(W, H, body, aria) {
  const cls = ['gb-sketch', 'sol-sk-svg'];
  if (S) cls.push('gb-textbook', `gb-style-${STYLE}`);
  const defs = PATS.size ? `<defs>${[...PATS.values()].join('')}</defs>` : '';
  const w = Math.ceil(W);
  const h = Math.ceil(H);
  // Sepia: Papier als Hintergrund des ganzen Bilds; Lehrbuch und Sepia in ihrer Serifenschrift
  const paper = S && S.bg ? `<rect class="gb-paper-bg" width="${w}" height="${h}" fill="${P.paper}"/>` : '';
  return `<svg class="${cls.join(' ')}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(aria)}" font-family="${(S && S.font) || FONT}">${defs}${paper}${body}</svg>`;
}

// ---------------------------------------------------------------- Boden: Farbe und Signatur je Schicht

// Farbe wie app.js layerColorIndex (Platz in der Reihenfolge aktiv, dann passiv), Signatur wie figure.js (gleiche
// Bodenart wie die Schicht darüber: andere Variante)
function soilBook(model) {
  const layers = model && Array.isArray(model.layers) ? model.layers.filter((l) => l && typeof l === 'object') : [];
  const order = [...layers.filter((l) => l.side === 'active'), ...layers.filter((l) => l.side === 'passive')];
  const sig = new Map();
  const shown = layers.filter((l) => fin(l.h) && l.h > 0);
  for (const list of [shown.filter((l) => l.side !== 'passive'), shown.filter((l) => l.side === 'passive')]) {
    let prev = null;
    for (const layer of list) {
      const kind = soilKind(layer);
      const variant = prev && prev.kind === kind ? 1 - prev.variant : 0;
      prev = { kind, variant };
      sig.set(layer.id, prev);
    }
  }
  return (id, fallback = null) => {
    const at = order.findIndex((l) => l.id === id);
    const s = sig.get(id) || { kind: soilKind(fallback || {}), variant: 0 };
    return { n: at < 0 ? 1 : (at % 8) + 1, kind: s.kind, variant: s.variant };
  };
}

// ---------------------------------------------------------------- 1 Beiwert: Wand, Gelände, Erdkeil, Winkel

// d: { kind: 'active' | 'passive' | 'atRest', phi, alpha, beta, delta (verwendet; passiv negativ), nr, soil }
function coefSketch(d) {
  const passive = d.kind === 'passive';
  const atRest = d.kind === 'atRest';
  const real = { a: num(d.alpha), b: num(d.beta), dl: atRest ? 0 : num(d.delta), phi: num(d.phi, 30) };
  // gezeichnete Winkel (für das Bild begrenzt, die Zahlen bleiben die echten)
  const A = clamp(real.a, -30, 30);
  const B = clamp(real.b, -30, 30);
  const D = clamp(real.dl, -40, 40);
  const W = 262;
  const xw = 86;
  const tanA = Math.tan(A * DEG);
  const tanB = Math.tan(B * DEG);
  const yTop = B > 0 ? 30 + Math.min(36, tanB * 130) : 30;
  const H = 160;
  const yb = H - 14;
  const hp = yb - yTop;
  const tw = 11;
  const size = 10;
  const kc = passive ? P.passive : P.active;
  const mir = (p) => (passive ? [W - p[0], p[1]] : p);
  const mv = (v) => (passive ? [-v[0], v[1]] : v);
  const side = (a) => (passive ? (a === 'start' ? 'end' : a === 'end' ? 'start' : a) : a);
  const spot = (x, y, anchor = 'start') => { const p = mir([x, y]); return { x: p[0], y: p[1], anchor: side(anchor) }; };

  const Bp = [xw, yb];
  const Tp = [xw + tanA * hp, yTop];
  let len = W - 10 - Tp[0];
  if (B > EPS) len = Math.min(len, (yTop - 8) / tanB);
  if (B < -EPS) len = Math.min(len, (yb - 40 - yTop) / -tanB);
  len = Math.max(len, 40);
  const G1 = [Tp[0] + len, yTop - tanB * len];
  const xR = Math.max(G1[0], Bp[0] + 40);
  const soilPoly = [Tp, G1, [xR, G1[1]], [xR, yb], Bp].filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.1);
  const wall = [[Tp[0] - tw, yTop], Tp, Bp, [xw - tw, yb]];
  const lab = new Labels(W);
  let body = soilFill(soilPoly.map(mir), d.soil, { op: 0.75 });

  // Erdkeil mit Gleitfläche (aktiv 45° + φ/2, passiv 45° − φ/2 gegen die Waagrechte), beim Ruhedruck keiner
  if (!atRest) {
    const th = (passive ? 45 - real.phi / 2 : 45 + real.phi / 2) * DEG;
    const dir = [Math.cos(th), -Math.sin(th)];
    // Schnitt der Gleitfläche Bp + t·dir mit dem Gelände Tp + s·(1, −tanB)
    const den = dir[1] + tanB * dir[0];
    const t = Math.abs(den) > EPS ? (Tp[1] - Bp[1] + tanB * (Tp[0] - Bp[0])) / den : Infinity;
    let wedge;
    let Sx = [Bp[0] + dir[0] * t, Bp[1] + dir[1] * t];
    if (!(t > 0) || !(Sx[0] <= G1[0])) {
      Sx = [G1[0], Bp[1] - (G1[0] - Bp[0]) * Math.tan(th)];
      wedge = [Bp, Tp, G1, Sx];
    } else {
      wedge = [Bp, Tp, Sx];
    }
    body += pg(wedge.map(mir), { fill: kc, op: 0.13, cls: 'gb-area' });
    const a = mir(Bp);
    const b = mir(Sx);
    body += ln(a[0], a[1], b[0], b[1], kc, { w: 1, dash: '4 3' });
  }
  body += concreteFill(wall.map(mir));
  const g0 = mir(Tp);
  const g1 = mir(G1);
  body += terrain(g0[0], g0[1], g1[0], g1[1]);
  // Wand und Gelände sind belegt
  const wb = wall.map(mir);
  lab.block(Math.min(...wb.map((p) => p[0])), yTop, Math.max(...wb.map((p) => p[0])), yb);

  // Kraft auf die Wand: Wandnormale n (in die Wand), unter δ geneigt
  const dn = [-Math.sin(A * DEG), Math.cos(A * DEG)]; // die Wand hinab
  const n = [-Math.cos(A * DEG), -Math.sin(A * DEG)];
  const f = [n[0] * Math.cos(D * DEG) + dn[0] * Math.sin(D * DEG), n[1] * Math.cos(D * DEG) + dn[1] * Math.sin(D * DEG)];
  const Pt = [Bp[0] + (Tp[0] - Bp[0]) / 3, Bp[1] + (Tp[1] - Bp[1]) / 3];
  const La = 48;
  const tail = [Pt[0] - f[0] * La, Pt[1] - f[1] * La];
  const Pm = mir(Pt);
  const Tm = mir(tail);
  const zero = (v) => Math.abs(v) < 1e-9;
  const zeros = [];
  const sub = passive ? '_p' : '';
  const angles = [];
  // δ zwischen Wandnormale und Kraft
  if (!atRest) {
    if (zero(real.dl)) zeros.push(`δ${sub} = 0°`);
    else {
      const nm = [Pm[0] - mv(n)[0] * La * 0.8, Pm[1] - mv(n)[1] * La * 0.8];
      body += ln(Pm[0], Pm[1], nm[0], nm[1], P.muted, { w: 0.8, dash: '3 2' });
      const arc = arcSvg(Pm[0], Pm[1], 27, mv([-n[0], -n[1]]), mv([-f[0], -f[1]]), HL(), { w: 1.1 });
      body += arc.svg;
      angles.push({ text: `δ${sub} = ${ang(real.dl)}°`, cands: [arcSpot(Pm[0], Pm[1], 31, arc.mid, size), spot(tail[0] + 4, tail[1] + 16), spot(Pt[0] + 34, Pt[1] + 18)] });
    }
  }
  body += arrow(Tm[0], Tm[1], Pm[0], Pm[1], kc, { w: 1.8, head: 7 });
  const eSym = atRest ? 'E_0' : passive ? 'E_ph' : 'E_ah';
  // α zwischen Senkrechter und Wandrückseite (oben an der Wand)
  if (zero(real.a)) zeros.push(`α${sub} = 0°`);
  else {
    const r = 30;
    body += ln(g0[0], g0[1], g0[0], g0[1] + r + 6, P.muted, { w: 0.8, dash: '3 2' });
    const arc = arcSvg(g0[0], g0[1], r, [0, 1], mv(dn), HL(), { w: 1.1 });
    body += arc.svg;
    angles.push({ text: `α${sub} = ${ang(real.a)}°`, cands: [arcSpot(g0[0], g0[1], r + 4, arc.mid, size), spot(Tp[0] - tw - 4, yTop + r + 4, 'end'), spot(xw - tw - 4, yTop + r + 18, 'end')] });
  }
  // β zwischen Waagrechter und Gelände
  if (zero(real.b)) zeros.push(`β${sub} = 0°`);
  else {
    const r = 40;
    const end = mir([Tp[0] + r + 8, Tp[1]]);
    body += ln(g0[0], g0[1], end[0], end[1], P.muted, { w: 0.8, dash: '3 2' });
    const arc = arcSvg(g0[0], g0[1], r, mv([1, 0]), mv([Math.cos(B * DEG), -Math.sin(B * DEG)]), HL(), { w: 1.1 });
    body += arc.svg;
    const above = Math.min(Tp[1], Tp[1] - tanB * (r + 12)) - 6;
    angles.push({ text: `β${sub} = ${ang(real.b)}°`, cands: [arcSpot(g0[0], g0[1], r + 5, arc.mid, size), spot(Tp[0] + r + 12, above), spot(Tp[0] + r + 30, above - 10)] });
  }
  // Reihenfolge: Kraft, Winkel, φ, Nullwinkel
  lab.put([spot(tail[0] + 3, tail[1] - 6), spot(tail[0] + 3, tail[1] + 14), spot(tail[0] - 6, tail[1] - 6, 'end')], eSym, { size, color: kc, weight: 600 });
  angles.forEach((a) => lab.put(a.cands, a.text, { size, color: HL(), weight: 600 }));
  lab.put([spot(xR - 5, yb - 8, 'end'), spot(xR - 5, yb - 24, 'end'), spot(xR - 5, yb - 40, 'end')], `φ = ${ang(real.phi)}°`, { size: size + 1, color: HL(), weight: 700 });
  zeros.forEach((z, i) => lab.put([spot(4, 12 + i * 12), spot(4, 12 + (i + zeros.length) * 12)], z, { size: 9, color: P.muted }));
  if (d.nr > 1) lab.put([spot(W - 4, 12, 'end'), spot(W - 4, H - 4, 'end'), spot(4, H - 4)], L(`Schicht ${d.nr}`, `layer ${d.nr}`), { size: 9, color: P.muted });

  const what = atRest
    ? L('Wand, Boden mit dem Reibungswinkel φ und die Ruhedruckkraft E₀ ohne Wandreibung', 'wall, soil with the friction angle φ and the at-rest force E₀ without wall friction')
    : passive
      ? L('Wand mit dem Erdkeil vor der Wand, Wandneigung α_p, Geländeneigung β_p, Wandreibung δ_p und Reibungswinkel φ; die Kraft E_ph ist nach oben geneigt', 'wall with the soil wedge in front of it, wall inclination α_p, ground slope β_p, wall friction δ_p and friction angle φ; the force E_ph is inclined upwards')
      : L('Wand mit dem Erdkeil hinter der Wand, Wandneigung α, Geländeneigung β, Wandreibung δ zwischen Kraft und Wandnormale und Reibungswinkel φ', 'wall with the soil wedge behind it, wall inclination α, ground slope β, wall friction δ between force and wall normal and friction angle φ');
  const values = `φ = ${ang(real.phi)}°, α${sub} = ${ang(real.a)}°, β${sub} = ${ang(real.b)}°${atRest ? '' : `, δ${sub} = ${ang(real.dl)}°`}`;
  const layerText = d.nr > 0 ? `, ${L(`Schicht ${d.nr}`, `layer ${d.nr}`)}` : '';
  return svgRoot(W, Math.max(H, lab.bottom + 3), body + lab.svg, `${L('Skizze', 'Sketch')}: ${what} (${values}${layerText}).`);
}

// ---------------------------------------------------------------- 2 Teilschicht: σ_v an den Grenzen, Druckfläche e

// Ausschnitt um die Teilschicht cur: höchstens zwei Teilschichten darüber und darunter; die betrachtete ist mindestens
// minPx hoch (sonst wären ihre Zahlen nicht lesbar), die anderen teilen sich den Rest im gemeinsamen Massstab
function bandLayout(all, cur, { total = 140, minPx = 50, keep = 2 } = {}) {
  let from = 0;
  let to = all.length;
  if (all.length > 2 * keep + 1) {
    from = Math.max(0, cur - keep);
    to = Math.min(all.length, cur + keep + 1);
  }
  const parts = all.slice(from, to);
  const c = cur - from;
  const hs = parts.map((p) => Math.max(0, p.bottom - p.top));
  const sum = hs.reduce((a, b) => a + b, 0);
  let px;
  if (sum <= EPS) px = hs.map(() => total / parts.length);
  else {
    const s = total / sum;
    if (hs[c] * s >= minPx || parts.length === 1) px = hs.map((h) => h * s);
    else {
      const rest = sum - hs[c];
      const sOther = rest > EPS ? (total - minPx) / rest : 0;
      px = hs.map((h, i) => (i === c ? (rest > EPS ? minPx : total) : h * sOther));
    }
  }
  const ys = [0];
  px.forEach((h) => ys.push(ys[ys.length - 1] + h));
  return { parts, cur: c, from, to, ys, px };
}

// d: { kind, parts: [{ top, bottom, sv, svB, eTop, eBottom, pTop, pBottom, governs, net, min, soil, wet }], cur, q, gws, fmt }
function layerSketch(d) {
  const passive = d.kind === 'passive';
  const kc = passive ? P.passive : P.active;
  const lay = bandLayout(d.parts, d.cur, { total: 140, minPx: 52 });
  const { parts, cur } = lay;
  const W = 272;
  const y0 = 34;
  const yOf = (i, edge) => y0 + lay.ys[i + edge];
  const yEnd = y0 + lay.ys[lay.ys.length - 1];
  // Tiefe → y (stückweise linear über die Teilschichten des Ausschnitts)
  const yAt = (z) => {
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (z >= p.top - EPS && z <= p.bottom + EPS) return yOf(i, 0) + (p.bottom - p.top > EPS ? ((z - p.top) / (p.bottom - p.top)) * lay.px[i] : 0);
    }
    return null;
  };
  // Spalten (ohne Spiegelung): Tiefen | Wand | Boden | Achse und Druckfläche | Zahlen
  const xWall = 56;
  const s0 = xWall + 6;
  const s1 = 136;
  const ax = 144;
  const wD = 72;
  const mx = (x) => (passive ? W - x : x);
  const side = (a) => (passive ? (a === 'start' ? 'end' : a === 'end' ? 'start' : a) : a);
  const at = (x, y, anchor = 'start') => ({ x: mx(x), y, anchor: side(anchor) });
  const rect = (x1, ya, x2, yb) => rectPts(mx(x1), ya, mx(x2), yb);
  const fmt = typeof d.fmt === 'function' ? d.fmt : (v) => nf(v, 2);
  const size = 9.5;
  const p = parts[cur];
  const ya = yOf(cur, 0);
  const yb = yOf(cur, 1);
  // Massstab der Ordinaten: alle Verteilungen des Ausschnitts
  const ords = [];
  parts.forEach((q) => {
    ords.push(q.eTop, q.eBottom, q.pTop, q.pBottom);
    if (q.net) ords.push(q.net.top, q.net.bottom);
    if (q.min) ords.push(q.min.top, q.min.bottom);
  });
  const maxE = Math.max(0, ...ords.filter(fin));
  const minE = Math.min(0, ...ords.filter(fin));
  const span = maxE - minE;
  const sE = span > EPS ? wD / span : 0;
  const axX = ax + (sE ? -minE * sE : 0); // Achse rückt nach rechts, wenn es eine Zugzone gibt
  const ex = (e) => mx(axX + e * sE);
  const lab = new Labels(W);
  let body = '';
  let over = '';

  // Boden: betrachtete Teilschicht in ihrer Farbe, die anderen grau
  parts.forEach((q, i) => {
    const pts = rect(s0, yOf(i, 0), s1, yOf(i, 1));
    body += i === cur ? soilFill(pts, q.soil, { op: 0.9 }) : restFill(pts);
    if (q.wet) body += waterTint(pts);
  });
  body += concreteFill(rect(xWall, y0 - 4, s0, yEnd));
  lab.block(mx(xWall), y0 - 4, mx(s0), yEnd);
  if (lay.from > 0) body += breakLine(mx(s0 + 6), mx(s1 - 6), y0 + 1);
  if (lay.to < d.parts.length) body += breakLine(mx(s0 + 6), mx(s1 - 6), yEnd - 1);

  // Druckflächen der anderen Teilschichten: nur Umriss der verwendeten Verteilung
  const trap = (top, bottom, y1, y2) => {
    // positive Fläche (Druck) zwischen y1 und y2; bei Vorzeichenwechsel nur der Teil mit Druck
    if (!(fin(top) && fin(bottom))) return null;
    if (top >= 0 && bottom >= 0) return [[mx(axX), y1], [ex(top), y1], [ex(bottom), y2], [mx(axX), y2]];
    if (top < 0 && bottom > 0) { const yc = y1 + (-top / (bottom - top)) * (y2 - y1); return [[mx(axX), yc], [ex(bottom), y2], [mx(axX), y2]]; }
    if (top > 0 && bottom < 0) { const yc = y1 + (top / (top - bottom)) * (y2 - y1); return [[mx(axX), y1], [ex(top), y1], [mx(axX), yc]]; }
    return null;
  };
  if (sE) {
    parts.forEach((q, i) => {
      if (i === cur) return;
      const poly = trap(q.pTop, q.pBottom, yOf(i, 0), yOf(i, 1));
      if (poly) body += pg(poly, { stroke: P.guide, w: 1 });
    });
  }

  // betrachtete Teilschicht: massgebende Verteilung als Fläche, die anderen als Linie
  const gov = p.governs === 'net' || p.governs === 'min' ? p.governs : 'gross';
  if (sE) {
    const used = trap(p.pTop, p.pBottom, ya, yb);
    if (used) body += areaFill(used, kc, { angle: 0 });
    // Zugzone (Netto-Ordinaten < 0): auf der anderen Seite der Achse, violett schraffiert
    if (gov === 'net' && fin(p.pTop) && fin(p.pBottom) && (p.pTop < 0 || p.pBottom < 0)) {
      const t = p.pTop;
      const b = p.pBottom;
      let zone;
      if (t < 0 && b < 0) zone = [[mx(axX), ya], [ex(t), ya], [ex(b), yb], [mx(axX), yb]];
      else if (t < 0) { const yc = ya + (-t / (b - t)) * (yb - ya); zone = [[mx(axX), ya], [ex(t), ya], [mx(axX), yc]]; }
      else { const yc = ya + (t / (t - b)) * (yb - ya); zone = [[mx(axX), yc], [ex(b), yb], [mx(axX), yb]]; }
      body += pg(zone, { fill: lineHatch('zug', P.cohesion, 4, 0.9, 45), stroke: P.cohesion, w: 1, cls: 'gb-area gb-area-cohesion' });
      if (t < 0 && b > 0) {
        const yc = ya + (-t / (b - t)) * (yb - ya);
        body += ln(mx(s0), yc, mx(axX + 4), yc, P.cohesion, { w: 0.8, dash: '2 2' });
        lab.put([at(s1 - 3, yc - 3, 'end'), at(s1 - 3, yc + size + 1, 'end')], `t_0`, { size: size - 0.5, color: P.cohesion });
      }
      lab.put([at(axX - 4 + Math.min(t, b) * sE, (ya + yb) / 2 + 3, 'end'), at(axX - 4, ya - 3, 'end')], L('Zug', 'tension'), { size: size - 1, color: P.cohesion });
    }
    // Brutto als Linie, wenn nicht massgebend
    if (gov !== 'gross') body += pl([[ex(p.eTop), ya], [ex(p.eBottom), yb]], kc, { w: 1, dash: '4 2' });
    if (p.net && gov !== 'net') body += pl([[ex(p.net.top), ya], [ex(p.net.bottom), yb]], P.cohesion, { w: 1.2, dash: '4 2' });
    if (p.min && gov !== 'min') body += pl([[ex(p.min.top), ya], [ex(p.min.bottom), yb]], P.muted, { w: 1, dash: '2 2' });
  }
  body += ln(mx(axX), y0 - 6, mx(axX), yEnd + 4, P.ink, { w: 1 });
  lab.block(mx(axX) - 1, y0 - 6, mx(axX) + 1, yEnd + 4);

  // Grenzen der betrachteten Teilschicht über Boden und Druckfläche
  const xEnd = mx(ax + wD + 12);
  body += ln(mx(s0), ya, xEnd, ya, P.muted, { w: 0.8, dash: '3 2' });
  body += ln(mx(s0), yb, xEnd, yb, P.muted, { w: 0.8, dash: '3 2' });

  // Auflast oben (aktiv q, passiv p an der Sohle)
  if (d.q > EPS && lay.from === 0) {
    body += loadArrows(mx(s0 + 4), mx(s1 - 4), y0 - 1, { n: 5, len: 12 });
    const qSym = passive ? L('p_{Sohle}', 'p_{base}') : 'q';
    lab.block(Math.min(mx(s0 + 4), mx(s1 - 4)), y0 - 14, Math.max(mx(s0 + 4), mx(s1 - 4)), y0);
    lab.put([at(xWall - 3, y0 - 12, 'end'), at(s0, y0 - 17)], `${qSym} = ${ang(d.q)}`, { size: size - 0.5, color: P.load });
  }
  // Grundwasser im Ausschnitt
  if (fin(d.gws)) {
    const yw = yAt(d.gws);
    if (yw !== null && yw > y0 + 0.5 && yw < yEnd - 0.5) {
      body += ln(mx(s0), yw, mx(s1), yw, P.water, { w: 1.1, dash: '5 3' });
      over += waterMark(mx(s1 - 9), yw);
      lab.block(mx(s1 - 14), yw - 8, mx(s1 - 4), yw + 6);
    }
  }

  // Zahlen: σ_v oben und unten im Boden, e an der Druckfläche, Tiefen links
  const sx = mx((s0 + s1) / 2);
  const svOpts = { size, color: P.ink, weight: 600 };
  lab.put([{ x: sx, y: ya + size + 2, anchor: 'middle' }, { x: sx, y: ya - 3, anchor: 'middle' }], `σ_v = ${fmt(p.sv)}`, svOpts);
  lab.put([{ x: sx, y: yb - 4, anchor: 'middle' }, { x: sx, y: yb + size + 1, anchor: 'middle' }], `σ_v = ${fmt(p.svB)}`, svOpts);
  if (sE) {
    const top = gov === 'gross' ? p.eTop : p.pTop;
    const bot = gov === 'gross' ? p.eBottom : p.pBottom;
    const eOpts = { size, color: kc, weight: 700 };
    lab.put([at(axX + Math.max(0, top) * sE + 3, ya + size + 1), at(axX + Math.max(0, top) * sE + 3, ya - 3), at(ax + wD + 4, ya + size + 1)], fmt(top), eOpts);
    lab.put([at(axX + Math.max(0, bot) * sE + 3, yb - 2), at(axX + Math.max(0, bot) * sE + 3, yb + size + 1), at(ax + wD + 4, yb - 2)], fmt(bot), eOpts);
    if (gov !== 'gross') {
      const tag = gov === 'net' ? L('netto', 'net') : 'min';
      const tagColor = gov === 'net' ? P.cohesion : kc;
      lab.put([at(axX + Math.max(0, bot) * sE + 3, yb + size + 1), at(axX + 3, (ya + yb) / 2 + 3), at(ax + wD + 4, (ya + yb) / 2 + 3)], tag, { size: size - 1, color: tagColor });
      lab.put([at(axX + Math.max(p.eBottom, 0) * sE + 3, yb - 2 - size), at(axX + p.eBottom * sE + 3, yb + size + 1)], fmt(p.eBottom), { size: size - 1, color: P.muted });
    }
    // an einer Schichtgrenze: der Wert der Teilschicht darüber (Sprung)
    if (cur > 0 && fin(parts[cur - 1].pBottom) && Math.abs(parts[cur - 1].pBottom - (gov === 'gross' ? p.eTop : p.pTop)) > 0.005) {
      const v = parts[cur - 1].pBottom;
      lab.put([at(axX + Math.max(0, v) * sE + 3, ya - 3), at(ax + wD + 4, ya - 3)], fmt(v), { size: size - 1, color: P.muted });
    }
    lab.put([at(axX + 3, y0 - 8), at(axX + 3, y0 - 20)], 'e [kN/m²]', { size: 8.5, color: P.muted });
  }
  lab.put([at(xWall - 3, ya + 3, 'end'), at(xWall - 3, ya + 13, 'end')], `z = ${fmt(p.top)}`, { size: 8.5, color: P.muted });
  lab.put([at(xWall - 3, yb + 3, 'end'), at(xWall - 3, yb - 7, 'end'), at(xWall - 3, yb + 13, 'end')], `z = ${fmt(p.bottom)}`, { size: 8.5, color: P.muted });

  const what = passive
    ? L('Erdwiderstand dieser Schicht: senkrechte Spannung σ_v oben und unten, daraus die Ordinaten e = K_ph · σ_v und die Druckfläche', 'passive pressure of this layer: vertical stress σ_v at the top and bottom, the ordinates e = K_ph · σ_v and the pressure area')
    : L('Erddruck dieser Schicht: senkrechte Spannung σ_v oben und unten, daraus die Ordinaten e = K · σ_v und die Druckfläche; an der Schichtgrenze springt e, σ_v nicht', 'earth pressure of this layer: vertical stress σ_v at the top and bottom, the ordinates e = K · σ_v and the pressure area; at the layer boundary e jumps, σ_v does not');
  const used = gov === 'net' ? L(', massgebend netto (Kohäsion abgezogen)', ', governing: net (cohesion deducted)') : gov === 'min' ? L(', massgebend der Mindesterddruck', ', governing: minimum earth pressure') : '';
  const nums = ` (z = ${fmt(p.top)} … ${fmt(p.bottom)} m, σ_v = ${fmt(p.sv)} … ${fmt(p.svB)} kN/m², e = ${fmt(gov === 'gross' ? p.eTop : p.pTop)} … ${fmt(gov === 'gross' ? p.eBottom : p.pBottom)} kN/m²${used})`;
  const H = Math.max(yEnd + 14, lab.bottom + 3);
  return svgRoot(W, H, body + over + lab.svg, `${L('Skizze', 'Sketch')}: ${what}${nums}.`);
}

// ---------------------------------------------------------------- 3 Summe einer Seite: Druckfläche, Resultierende, Lage z

// d: { kind, parts: [{ top, bottom, pTop, pBottom, E, z, soil, wet }], E, z, fmt, dd }
function totalSketch(d) {
  const passive = d.kind === 'passive';
  const kc = passive ? P.passive : P.active;
  const parts = d.parts;
  const zBot = Math.max(...parts.map((p) => p.bottom));
  const W = 276;
  const y0 = 24;
  const hMax = 150;
  // Erdwiderstand: Boden erst ab der Sohle (z = H). Der Abschnitt darüber (nur für das Mass z ab OK Gelände) wird
  // gestaucht und mit Bruchstrichen gezeichnet, damit die Druckfläche den Platz bekommt
  const zTopSoil = Math.min(...parts.map((p) => p.top));
  const natural = zTopSoil * (hMax / Math.max(zBot, EPS));
  const gap = Math.min(natural, 34);
  const cut = natural > gap + 1;
  const s = (hMax - gap) / Math.max(zBot - zTopSoil, EPS);
  const Y = (z) => (z <= zTopSoil ? y0 + (zTopSoil > EPS ? (z / zTopSoil) * gap : 0) : y0 + gap + (z - zTopSoil) * s);
  const yEnd = Y(zBot);
  const xWall = 30;
  const s0 = xWall + 6;
  const s1 = 86;
  const ax = 94;
  const wD = 92;
  const mx = (x) => (passive ? W - x : x);
  const side = (a) => (passive ? (a === 'start' ? 'end' : a === 'end' ? 'start' : a) : a);
  const at = (x, y, anchor = 'start') => ({ x: mx(x), y, anchor: side(anchor) });
  const fmt = typeof d.fmt === 'function' ? d.fmt : (v) => nf(v, 2);
  const dd = fin(d.dd) ? d.dd : 2;
  const size = 9.5;
  const maxE = Math.max(EPS, ...parts.map((p) => Math.max(num(p.pTop), num(p.pBottom))));
  const sE = wD / maxE;
  const ex = (e) => mx(ax + Math.max(0, e) * sE);
  const lab = new Labels(W);
  let body = '';
  // Boden je Teilschicht, Wand ab OK Gelände
  parts.forEach((p) => {
    if (!(p.bottom - p.top > EPS)) return;
    const pts = rectPts(mx(s0), Y(p.top), mx(s1), Y(p.bottom));
    body += soilFill(pts, p.soil, { op: 0.8 });
    if (p.wet) body += waterTint(pts);
  });
  body += concreteFill(rectPts(mx(xWall), Y(0) - 3, mx(s0), yEnd));
  lab.block(mx(xWall), Y(0) - 3, mx(s0), yEnd);
  body += terrain(mx(s0), Y(zTopSoil), mx(s1 + 4), Y(zTopSoil));
  // Druckfläche (verwendete Ordinaten, nur Druck)
  parts.forEach((p) => {
    if (!(p.bottom - p.top > EPS) || !fin(p.pTop) || !fin(p.pBottom)) return;
    const y1 = Y(p.top);
    const y2 = Y(p.bottom);
    const t = p.pTop;
    const b = p.pBottom;
    let poly = null;
    if (t >= 0 && b >= 0) poly = [[mx(ax), y1], [ex(t), y1], [ex(b), y2], [mx(ax), y2]];
    else if (t < 0 && b > 0) { const yc = y1 + (-t / (b - t)) * (y2 - y1); poly = [[mx(ax), yc], [ex(b), y2], [mx(ax), y2]]; }
    else if (t > 0 && b < 0) { const yc = y1 + (t / (t - b)) * (y2 - y1); poly = [[mx(ax), y1], [ex(t), y1], [mx(ax), yc]]; }
    if (poly) body += areaFill(poly, kc, { angle: 0, op: 0.18 });
  });
  // Grenzen der Teilschichten in der Druckfläche
  parts.slice(1).forEach((p) => { body += ln(mx(ax), Y(p.top), ex(Math.max(num(p.pTop), 0)) , Y(p.top), P.guide, { w: 0.8 }); });
  body += ln(mx(ax), Y(zTopSoil) - 6, mx(ax), yEnd + 4, P.ink, { w: 1 });
  lab.block(mx(ax) - 1, Y(zTopSoil) - 6, mx(ax) + 1, yEnd + 4);
  // Lage der Teilkräfte: kleine Punkte auf der Achse
  parts.forEach((p) => {
    if (p.E > EPS && fin(p.z)) body += `<circle cx="${r1(mx(ax))}" cy="${r1(Y(p.z))}" r="1.8" fill="${P.muted}"/>`;
  });
  // Resultierende auf Höhe z, auf die Wand
  const yz = Y(d.z);
  const xTip = mx(ax + 1);
  const xTail = mx(ax + wD + 30);
  body += ln(mx(s0), yz, mx(ax), yz, kc, { w: 0.9, dash: '3 2' });
  body += arrow(xTail, yz, xTip, yz, kc, { w: 2, head: 7 });
  lab.block(Math.min(xTip, xTail), yz - 3, Math.max(xTip, xTail), yz + 3);
  // Mass z ab OK Gelände (aktiv) bis zur Resultierenden
  const xd = mx(W - 10);
  body += dimV(xd, Y(0), yz, { color: kc, ext: [[mx(xWall), Y(0)], [xTail, yz]] });
  lab.block(xd - 2, Y(0), xd + 2, yz);
  if (cut) {
    // Bruchstriche im gestauchten Abschnitt (Mass und Wand)
    const yc = Y(zTopSoil / 2);
    [xd, mx((xWall + s0) / 2)].forEach((x) => { body += ln(x - 5, yc + 1, x + 5, yc - 3, P.muted, { w: 1 }) + ln(x - 5, yc + 4, x + 5, yc, P.muted, { w: 1 }); });
  }
  const sym = passive ? 'ph' : d.kind === 'atRest' ? '0h' : 'ah';
  const eText = `E_{${sym}} = ${nf(d.E, dd)} kN/m`;
  lab.put([at(ax + wD + 30, yz - 5, 'end'), at(ax + wD + 30, yz + size + 3, 'end'), at(ax + 6, yz - 5), at(ax + 6, yz + size + 3)], eText, { size, color: kc, weight: 700 });
  const zText = `z_{${sym}} = ${fmt(d.z)}`;
  const zl = dimVLabel(lab, xd, Y(0), yz, zText, { color: kc, size: size - 0.5, side: passive ? 'right' : 'left' });
  if (!zl) lab.put([at(W - 14, yz + size + 3, 'end'), at(W - 14, Y(0) - 4, 'end')], zText, { size: size - 0.5, color: kc });
  lab.put([at(ax + 3, Y(zTopSoil) - 9), at(ax + 3, y0 - 12)], 'e [kN/m²]', { size: 8.5, color: P.muted });
  if (passive && zTopSoil > EPS) lab.put([at(s0 + 2, Y(zTopSoil) - 4), at(s0 + 2, Y(0) + 10)], `H = ${fmt(zTopSoil)}`, { size: 8.5, color: P.muted });

  const title = passive ? L('Erdwiderstand gesamt', 'total passive resistance') : d.kind === 'atRest' ? L('Ruhedruck gesamt', 'total at-rest pressure') : L('Erddruck gesamt', 'total earth pressure');
  const aria = `${L('Skizze', 'Sketch')}: ${title}: ${L('Druckfläche aller Schichten und die Resultierende', 'pressure area of all layers and the resultant')} E_${sym} = ${nf(d.E, dd)} kN/m ${L('in der Tiefe', 'at the depth')} z_${sym} = ${fmt(d.z)} m ${L('unter OK Gelände', 'below ground level')} (${parts.length} ${parts.length === 1 ? L('Teilschicht', 'part') : L('Teilschichten', 'parts')}).`;
  return svgRoot(W, Math.max(yEnd + 12, lab.bottom + 3), body + lab.svg, aria);
}

// ---------------------------------------------------------------- Stützmauer: Schnitt im Massstab

// Schnitt aus dem Ergebnis (computeWall): Meter, y nach oben, Ursprung Spornecke unten
function wallShape(wall, model) {
  const g = wall.geometry;
  const xy = (p) => [num(p && p.x), num(p && p.y)];
  const book = soilBook(model);
  const el = wall.earthLoads && typeof wall.earthLoads === 'object' ? wall.earthLoads : null;
  const faces = el && Array.isArray(el.faces) ? el.faces : [];
  const face = (sideName) => faces.filter((f) => f && f.side === sideName && Array.isArray(f.points) && f.points.length >= 3)
    .map((f) => ({ points: f.points.map(xy), soil: book(f.layerId, f), wet: !!f.wet }));
  const x = g.x || {};
  const yy = g.y || {};
  const top = g.terrainAtWall && g.terrainAtWall.right ? xy(g.terrainAtWall.right) : [num(x.wallR), num(g.D)];
  const wallTopY = Math.max(...(g.wall || []).map((p) => num(p.y)), num(g.D));
  // Ebene durch das Fersenende (retaining-wall.js wallPressurePlane): lotrecht von der Sohle bis zum Gelände
  const pp = wall.pressurePlane;
  const plane = pp && pp.heel && fin(pp.x) && fin(pp.topY) ? { x: pp.x, top: pp.topY } : null;
  // Wahl „Wandrücken“ (wall.pressureOn = 'back'): Erddruck am Wandrücken, Erde über der Ferse nur bis OK Gelände
  const back = Boolean(pp && pp.route === 'back' && pp.heelPossible);
  return {
    g, b: g.b, D: g.D, H: num(g.H), T: num(g.T),
    footing: g.footing.map(xy), wall: g.wall.map(xy), soilA: face('active'), soilP: face('passive'),
    // Gelände wie die Erdlasten: hinter der Mauer mit betaActive (0 bei der Wahl „Wandrücken“), vor der Mauer mit β_p
    terrain: { x0: top[0], y0: top[1], slope: el ? Math.tan(num(el.betaActive) * DEG) : 0 },
    passive: { y: fin(yy.passiveSurface) ? yy.passiveSurface : null, slope: el ? Math.tan(num(el.betaPassive) * DEG) : 0 },
    axes: { toeL: 0, wallL: num(x.wallL), wallR: num(x.wallR), heelR: num(x.heelR, g.b) },
    wallTopY, plane, back,
  };
}

// Ebene des Erddrucks gestrichelt einzeichnen, oben beschriftet (ohne Platz entfällt nur die Beschriftung)
function planeLine(shape, F, lab, size) {
  if (!shape.plane) return '';
  const x = F.X(shape.plane.x);
  const yTop = F.Y(shape.plane.top);
  const out = ln(x, F.yb, x, yTop, P.active, { w: 1.1, dash: '4 2.5' });
  lab.put([{ x: x + 3, y: yTop - 3 }, { x: x - 3, y: yTop - 3, anchor: 'end' }, { x: x + 3, y: yTop + size }], L('Ebene', 'plane'), { size: size - 1.5, color: P.active });
  lab.block(x - 1, yTop, x + 1, F.yb);
  return out;
}
const wallUsable = (wall) => !!(wall && wall.geometry && fin(wall.geometry.b) && wall.geometry.b > 0 && fin(wall.geometry.D) && wall.geometry.D > 0
  && Array.isArray(wall.geometry.footing) && wall.geometry.footing.length >= 3 && Array.isArray(wall.geometry.wall) && wall.geometry.wall.length >= 3);

// Rahmen: Meter → px. margins { left, right, top, bottom } in px, maxH Höhe des Schnitts in px
function wallFrame(shape, W, margins, maxH) {
  const pad = Math.max(0.12 * shape.b, 0.25);
  const xMin = -pad;
  const xMax = shape.b + pad;
  const yMax = Math.max(shape.D, shape.wallTopY, shape.terrain.y0, shape.plane ? shape.plane.top : 0);
  const yMin = Math.min(0, fin(shape.passive.y) ? shape.passive.y : 0);
  const s = Math.min((W - margins.left - margins.right) / (xMax - xMin), maxH / Math.max(yMax - yMin, EPS));
  const x0 = margins.left + (W - margins.left - margins.right - (xMax - xMin) * s) / 2;
  const X = (x) => x0 + (x - xMin) * s;
  const Y = (y) => margins.top + (yMax - y) * s;
  return { s, X, Y, yb: Y(0), yLow: Y(yMin), xMin, xMax, H: Y(yMin) + margins.bottom };
}

// Grundbild: Boden unter der Sohle, Erde hinter und vor der Mauer, Beton, Geländelinien
function wallBase(shape, F, { soilOp = 0.7, ground = 8 } = {}) {
  const Pts = (list) => list.map(([x, y]) => [F.X(x), F.Y(y)]);
  let out = restFill(rectPts(F.X(F.xMin), F.yb, F.X(F.xMax), F.yLow + ground));
  // Erde rechts über die Ferse hinaus bis zum Rand (gleiche Schichten)
  shape.soilA.forEach((f) => {
    out += soilFill(Pts(f.points), f.soil, { op: soilOp });
    const xs = f.points.map((p) => p[0]);
    const right = Math.max(...xs);
    if (right >= shape.b - 1e-6) {
      const ys = f.points.filter((p) => Math.abs(p[0] - right) < 1e-6).map((p) => p[1]);
      if (ys.length >= 2) out += soilFill(rectPts(F.X(shape.b), F.Y(Math.max(...ys)), F.X(F.xMax), F.Y(Math.min(...ys))), f.soil, { op: soilOp });
    }
    if (f.wet) out += waterTint(Pts(f.points));
  });
  // unter der Ferse rechts bis zur Sohle: Boden ohne Angabe
  shape.soilP.forEach((f) => { out += soilFill(Pts(f.points), f.soil, { op: soilOp }); });
  // Erde vor der Mauer links über den Sporn hinaus
  if (fin(shape.passive.y) && shape.passive.y > 0 && shape.soilP.length) {
    const f = shape.soilP[0];
    out += soilFill(rectPts(F.X(F.xMin), F.Y(shape.passive.y), F.X(0), F.yb), f.soil, { op: soilOp });
  }
  out += concreteFill(Pts(shape.footing)) + concreteFill(Pts(shape.wall));
  // Gelände hinter der Mauer (mit Neigung des Geländekeils) und vor der Mauer
  const tx0 = shape.terrain.x0;
  const ty = (x) => shape.terrain.y0 + shape.terrain.slope * (x - tx0);
  out += terrain(F.X(tx0), F.Y(ty(tx0)), F.X(F.xMax), F.Y(ty(F.xMax)));
  if (fin(shape.passive.y) && shape.passive.y > -EPS) {
    const xe = shape.passive.y >= 0 ? Math.min(shape.axes.wallL, shape.b) : 0;
    const py = (x) => shape.passive.y - shape.passive.slope * (xe - x);
    out += terrain(F.X(F.xMin), F.Y(py(F.xMin)), F.X(0), F.Y(py(0)));
  }
  // Sohle
  out += ln(F.X(F.xMin), F.yb, F.X(F.xMax), F.yb, P.layerLine, { w: 0.8, cls: 'gb-terrain', op: 0.6 });
  return out;
}

// Beton für Beschriftungen sperren (Wand und Fundament je für sich; auf der Erde dürfen sie stehen, mit Saum)
function blockWall(lab, shape, F, pad = 0) {
  for (const poly of [shape.footing, shape.wall]) {
    const xs = poly.map((p) => F.X(p[0]));
    const ys = poly.map((p) => F.Y(p[1]));
    lab.block(Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad);
  }
}

// Angriffsebene des Erddrucks (x in m): aus dem Ergebnis, sonst das Fersenende
function planeX(wall, p) {
  if (p && fin(p.x)) return p.x;
  if (wall && wall.pressurePlane && fin(wall.pressurePlane.x)) return wall.pressurePlane.x;
  return num(wall && wall.geometry && wall.geometry.x && wall.geometry.x.heelR, num(wall && wall.geometry && wall.geometry.b));
}

// Kräfte und Hebel aus der Momententabelle (Summen wie dort)
function wallForces(wall) {
  const rows = wall.moments && Array.isArray(wall.moments.rows) ? wall.moments.rows : [];
  const sum = (use) => {
    const list = rows.filter((r) => r && r.kind === 'pressure' && r.use === use && fin(r.F) && fin(r.M));
    const F = list.reduce((s, r) => s + Math.abs(r.F), 0);
    const M = list.reduce((s, r) => s + Math.abs(r.M), 0);
    return F > EPS ? { F, lever: M / F } : null;
  };
  return { drive: sum('drive'), passive: sum('passive'), cohesion: sum('cohesion') };
}

// Name eines Druckanteils wie solution-wall.js (E_ah1, E_ah1.2, E_aq1, E_c1, E_w1, E_ph1)
function pressureName(p) {
  const idx = p.piece > 0 ? `${p.nr}.${p.piece}` : `${p.nr}`;
  let base = 'ah';
  if (p.side === 'water') base = 'w';
  else if (p.side === 'passive') base = 'ph';
  else if (p.type === 'cohesion') base = 'c';
  else if (p.type === 'surcharge') base = 'aq';
  return `E_{${base}${idx}}`;
}

// Kippachse mit Beschriftung unter dem Bild (gestrichelter Strich nach unten)
function axisWithLabel(lab, F, xa, yText, text, size) {
  const ax = F.X(xa);
  let out = ln(ax, F.yb + 4, ax, yText - size + 1, P.active, { w: 0.8, dash: '2 2' });
  const placed = lab.put([{ x: Math.max(2, ax - 6), y: yText, anchor: 'start' }, { x: ax + 6, y: yText, anchor: 'end' }, { x: ax, y: yText, anchor: 'middle' }], text, { size, color: P.active });
  if (!placed) out = '';
  return out + axisMark(ax, F.yb);
}

// ---------------------------------------------------------------- 4 Abmessungen und Kippachse

function dimensionsSketch(d) {
  const wall = d.wall;
  const shape = wallShape(wall, d.model);
  const g = shape.g;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const W = 300;
  const size = 9;
  const topDim = fin(g.bWtop) && Math.abs(g.bWtop - num(g.bW)) > 1e-6;
  const ps = fin(shape.passive.y) && fin(g.H) ? shape.passive.y : null;
  const F = wallFrame(shape, W, { left: ps !== null ? 66 : 20, right: 46, top: topDim ? 28 : 16, bottom: 60 }, 160);
  const lab = new Labels(W);
  let body = wallBase(shape, F, { soilOp: 0.6 });
  // Beton belegt: Beschriftungen nicht hinein (auf der Erde dürfen sie stehen)
  blockWall(lab, shape, F);
  const yb = F.yb;
  const v = (val) => nf(val, m);
  // Masskette unten: b_L | b_W | b_R, darunter b. Schmale Teile: Zahl abwechselnd über und unter der Kette
  const x1 = num(g.bL);
  const x2 = x1 + num(g.bW);
  const x3 = shape.b;
  const y1 = Math.max(yb, F.yLow) + 18;
  const y2 = y1 + 27;
  const chain = [[0, x1, 'b_L', g.bL], [x1, x2, 'b_W', g.bW], [x2, x3, 'b_R', g.bR]].filter((c) => c[1] - c[0] > 1e-6);
  const ticks = [...new Set([0, ...chain.map((c) => c[1])])];
  body += dimLine(F.X(0) - 3, y1, F.X(x3) + 3, y1) + ticks.map((x) => dimSlash(F.X(x), y1, false, { k: 0.62 })).join('');
  body += ticks.map((x) => extLine(F.X(x), yb + 3, F.X(x), y1 + 3)).join('');
  lab.block(F.X(0) - 3, y1 - 2, F.X(x3) + 3, y1 + 2);
  let below = false;
  chain.forEach(([a, b, sym, val]) => {
    const text = `${sym} = ${v(val)}`;
    const narrow = richWidth(text, size) + 4 > F.X(b) - F.X(a);
    dimHLabel(lab, F.X(a), F.X(b), y1, text, { size, below: narrow && below });
    below = narrow ? !below : false;
  });
  body += dimH(F.X(0), F.X(x3), y2);
  lab.block(F.X(0) - 3, y2 - 2, F.X(x3) + 3, y2 + 2);
  dimHLabel(lab, F.X(0), F.X(x3), y2, `b = ${v(x3)}`, { size });
  // rechts: Kette h_FM | h_W, daneben D
  const xr1 = F.X(F.xMax) + 10;
  const xr2 = xr1 + 16;
  const hFM = num(g.hFM);
  const yFM = F.Y(hFM);
  const yD = F.Y(shape.D);
  body += dimLine(xr1, yb + 3, xr1, yD - 3) + [yb, yFM, yD].map((y) => dimSlash(xr1, y, true, { k: 0.62 })).join('');
  body += extLine(F.X(x2) + 3, yFM, xr1 + 3, yFM) + extLine(F.X(F.xMax) + 2, yD, xr2 + 3, yD) + extLine(F.X(F.xMax) + 2, yb, xr2 + 3, yb);
  lab.block(xr1 - 2, yD, xr1 + 2, yb);
  body += dimV(xr2, yb, yD);
  lab.block(xr2 - 2, yD, xr2 + 2, yb);
  dimVLabel(lab, xr2, yb, yD, `D = ${v(shape.D)}`, { size, side: 'right' });
  dimVLabel(lab, xr1, yFM, yD, `h_W = ${v(g.hW)}`, { size, side: 'left' });
  if (hFM > 1e-6) dimVLabel(lab, xr1, yb, yFM, `h_{FM} = ${v(hFM)}`, { size, side: 'left' });
  // links: Kette T | H (Geländesprung von der Sohle der Baugrube bis OK Gelände)
  if (ps !== null) {
    const xl = F.X(F.xMin) - 12;
    const yP = F.Y(ps);
    const marks = ps > 1e-6 ? [yb, yP, yD] : [yP, yD];
    body += dimLine(xl, Math.max(...marks) + 3, xl, Math.min(...marks) - 3) + marks.map((y) => dimSlash(xl, y, true, { k: 0.62 })).join('');
    body += marks.map((y) => extLine(F.X(F.xMin) - 2, y, xl - 3, y)).join('');
    lab.block(xl - 2, Math.min(...marks), xl + 2, Math.max(...marks));
    dimVLabel(lab, xl, yP, yD, `H = ${v(g.H)}`, { size, side: 'left' });
    if (ps > 1e-6) dimVLabel(lab, xl, yb, yP, `T = ${v(shape.T)}`, { size, side: 'left' });
  }
  // obere Wandbreite, wenn sie von b_W abweicht
  if (topDim) {
    const tops = shape.wall.filter((p) => Math.abs(p[1] - shape.wallTopY) < 1e-6).map((p) => p[0]);
    if (tops.length >= 2) {
      const yt = F.Y(shape.wallTopY) - 8;
      body += dimH(F.X(Math.min(...tops)), F.X(Math.max(...tops)), yt, { ext: [[F.X(Math.min(...tops)), F.Y(shape.wallTopY) - 2], [F.X(Math.max(...tops)), F.Y(shape.wallTopY) - 2]] });
      lab.block(F.X(Math.min(...tops)) - 3, yt - 2, F.X(Math.max(...tops)) + 3, yt + 2);
      dimHLabel(lab, F.X(Math.min(...tops)), F.X(Math.max(...tops)), yt, `b_{Wo} = ${v(g.bWtop)}`, { size });
    }
  }
  // Kippachse
  const axis = wall.axis && fin(wall.axis.x) ? wall.axis : { x: 0, key: 'toeL' };
  const yText = y2 + 22;
  body += axisWithLabel(lab, F, axis.x, yText, `${L('Kippachse', 'overturning axis')}: x_K = ${v(axis.x)}`, size);

  const aria = `${L('Skizze der Abmessungen', 'Sketch of the dimensions')}: b_L = ${v(g.bL)} m, b_W = ${v(g.bW)} m, b_R = ${v(g.bR)} m, b = ${v(shape.b)} m, h_FM = ${v(hFM)} m, h_W = ${v(g.hW)} m, D = ${v(shape.D)} m`
    + `${fin(g.H) ? `, H = ${v(g.H)} m, T = ${v(shape.T)} m` : ''}; ${L('Kippachse bei', 'overturning axis at')} x_K = ${v(axis.x)} m.`;
  return svgRoot(W, Math.max(yText + 6, lab.bottom + 3), body + lab.svg, aria);
}

// ---------------------------------------------------------------- 5 Erddruck-Anteile und Hebel

// Anteil von links (Erdwiderstand und haltende Anteile auf der Luftseite)
const pressureFromLeft = (p) => p.side === 'passive' || (p.resisting && p.side !== 'active' && p.side !== 'water' && p.type !== 'cohesion');

// Druckanteile als Pfeile auf Höhe ihres Angriffspunkts, je Seite ein Massstab mit den Hebeln ab der Sohle, Namen mit
// Formzeichen (Erddruck-Anteile und Momente). colorOf(p) Farbe des Anteils
function pressureArrows(lab, F, wall, list, colorOf, { size, m }) {
  let body = '';
  const Fmax = Math.max(...list.map((p) => Math.abs(p.F)));
  const len = (p) => 12 + 32 * (Math.abs(p.F) / Fmax);
  const arrows = [];
  list.forEach((p) => {
    const y = F.Y(p.lever);
    const color = colorOf(p);
    const L0 = len(p);
    const vy = fin(p.Fv) && Math.abs(p.Fv) > EPS ? (p.Fv / Math.abs(p.F)) : 0; // Neigung aus der senkrechten Komponente
    if (pressureFromLeft(p)) {
      const x2 = F.X(fin(p.x) ? p.x : 0);
      const x1 = Math.min(F.X(F.xMin), x2) - L0;
      body += arrow(x1, y - vy * L0, x2 - 1, y, color, { w: 1.6, head: 6 });
      lab.block(x1, y - 2.5, x2, y + 2.5);
      arrows.push({ p, x: x1, y, color, left: true });
    } else if (p.type === 'cohesion') {
      // Kohäsion hält: zieht von der Wand weg
      const x1 = F.X(planeX(wall, p));
      const x2 = Math.max(x1, F.X(F.xMax)) + L0;
      body += arrow(x1 + 1, y, x2, y, color, { w: 1.4, head: 6, dash: '3 2' });
      lab.block(x1, y - 2.5, x2, y + 2.5);
      arrows.push({ p, x: x2, y, color, left: false });
    } else {
      const x2 = F.X(planeX(wall, p));
      const x1 = Math.max(x2, F.X(F.xMax)) + L0;
      body += arrow(x1, y - vy * L0, x2 + 1, y, color, { w: 1.6, head: 6 });
      lab.block(x2, y - 2.5, x1, y + 2.5);
      arrows.push({ p, x: x1, y, color, left: false });
    }
  });
  // Hebel: je Seite ein Massstab ab der Sohle (h = 0) mit einem Strich je Anteil, die Zahl daneben
  const yb = F.yb;
  const scales = [];
  const right = arrows.filter((a) => !a.left);
  const left = arrows.filter((a) => a.left);
  if (right.length) scales.push({ group: right, x: Math.max(F.X(F.xMax), ...right.map((a) => a.x)) + 9, dir: 1, edge: F.X(F.xMax) + 2 });
  if (left.length) scales.push({ group: left, x: Math.min(F.X(F.xMin), ...left.map((a) => a.x)) - 9, dir: -1, edge: F.X(F.xMin) - 2 });
  scales.forEach((sc) => {
    const top = Math.min(...sc.group.map((a) => a.y));
    body += ln(sc.x, yb, sc.x, top - 5, P.muted, { w: 1 }) + extLine(sc.edge, yb, sc.x - 3 * sc.dir, yb) + ln(sc.x - 3, yb, sc.x + 3, yb, P.muted, { w: 1.2 });
    sc.group.forEach((a) => {
      body += extLine(a.x + 2 * sc.dir, a.y, sc.x - 3 * sc.dir, a.y) + ln(sc.x - 3.5, a.y, sc.x + 3.5, a.y, a.color, { w: 1.5 });
    });
    lab.block(sc.x - 4, top - 5, sc.x + 4, yb + 1);
    sc.top = top;
  });
  // Namen an den Pfeilen (mit Formzeichen Rechteck/Dreieck), dann die Hebel am Massstab
  let icons = '';
  arrows.slice().sort((a, b) => Math.abs(b.p.F) - Math.abs(a.p.F)).forEach((a) => {
    const icon = a.p.type === 'rect' || a.p.type === 'tri' || a.p.type === 'surcharge';
    const cands = a.left
      ? [{ x: a.x + 2, y: a.y - 5.5, anchor: 'start' }, { x: a.x + 2, y: a.y + size + 2, anchor: 'start' }]
      : [{ x: a.x - (icon ? 9 : 2), y: a.y - 5.5, anchor: 'end' }, { x: a.x - (icon ? 9 : 2), y: a.y + size + 2, anchor: 'end' }];
    const placed = lab.put(cands, pressureName(a.p), { size, color: a.color, weight: 600 });
    if (placed && icon) {
      const xi = placed.anchor === 'end' ? placed.x + 2.5 : placed.x + placed.w + 2.5;
      icons += formIcon(xi, placed.y, a.p.type === 'surcharge' ? 'rect' : a.p.type, a.color);
      lab.block(xi, placed.y - 7, xi + 6, placed.y + 1);
    }
  });
  scales.forEach((sc) => {
    const anchor = sc.dir > 0 ? 'start' : 'end';
    const tx = sc.x + 6 * sc.dir;
    sc.group.slice().sort((a, b) => Math.abs(b.p.F) - Math.abs(a.p.F)).forEach((a) => {
      lab.put([{ x: tx, y: a.y + 3, anchor }, { x: tx, y: a.y - 3, anchor }, { x: tx, y: a.y + 9, anchor }, { x: tx, y: a.y - 9, anchor }], nf(a.p.lever, m), { size: size - 0.5, color: a.color });
    });
    lab.put([{ x: tx, y: yb + 3, anchor }, { x: tx, y: yb + 9, anchor }], '0', { size: size - 0.5, color: P.muted });
    if (sc.dir > 0 || scales.length === 1) lab.put([{ x: sc.x, y: sc.top - 9, anchor: 'middle' }, { x: sc.x + 4 * sc.dir, y: sc.top - 9, anchor: sc.dir > 0 ? 'end' : 'start' }], 'h [m]', { size: 8.5, color: P.muted });
  });
  return { body, icons };
}

function pressuresSketch(d) {
  const wall = d.wall;
  const list = (Array.isArray(wall.pressures) ? wall.pressures : []).filter((p) => p && fin(p.F) && Math.abs(p.F) > EPS && fin(p.lever));
  if (!list.length) return '';
  const shape = wallShape(wall, d.model);
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const W = 320;
  const size = 9;
  const colorOf = (p) => (p.side === 'water' ? P.water : p.side === 'passive' ? P.passive : p.type === 'cohesion' ? P.cohesion : p.type === 'surcharge' ? P.load : P.active);
  const anyLeft = list.some(pressureFromLeft);
  const F = wallFrame(shape, W, { left: anyLeft ? 84 : 34, right: 88, top: 22, bottom: 34 }, 160);
  const lab = new Labels(W);
  let body = wallBase(shape, F, { soilOp: 0.45 });
  blockWall(lab, shape, F);
  body += planeLine(shape, F, lab, size);
  const drawn = pressureArrows(lab, F, wall, list, colorOf, { size, m });
  body += drawn.body;
  const icons = drawn.icons;
  const yb = F.yb;
  // Kippachse
  const axis = wall.axis && fin(wall.axis.x) ? wall.axis : { x: 0 };
  const yText = Math.max(yb, F.yLow) + 24;
  body += axisWithLabel(lab, F, axis.x, yText, L('Kippachse (Hebel ab der Sohle)', 'overturning axis (lever arms from the base)'), size);

  const form = (p) => (p.type === 'rect' ? L(' (Rechteck)', ' (rectangle)') : p.type === 'tri' ? L(' (Dreieck)', ' (triangle)')
    : p.type === 'surcharge' ? L(' (Rechteck aus der Auflast)', ' (rectangle from the surcharge)') : '');
  const parts = list.map((p) => `${pressureName(p).replace(/[{}]/g, '')}${form(p)} = ${nf(Math.abs(p.F), dd)} kN/m, h = ${nf(p.lever, m)} m`);
  const where = shape.plane
    ? L(`; der Erddruck wirkt auf die lotrechte Ebene durch das Fersenende (x = ${nf(shape.plane.x, m)} m, bis ${nf(shape.plane.top, m)} m über der Sohle)`,
      `; the earth pressure acts on the vertical plane through the heel end (x = ${nf(shape.plane.x, m)} m, up to ${nf(shape.plane.top, m)} m above the base)`)
    : shape.back ? L('; der Erddruck wirkt auf den Wandrücken (Wahl „Wandrücken“)', '; the earth pressure acts on the back of the wall (option “back of the wall”)') : '';
  const aria = `${L('Skizze der Erddruck-Anteile', 'Sketch of the earth pressure components')}: ${L('jeder Anteil als Pfeil auf Höhe seines Angriffspunkts, der Hebel h zählt ab der Sohle', 'each component as an arrow at the height of its point of action, the lever arm h is measured from the base')}${where}; ${parts.join('; ')}.`;
  return svgRoot(W, Math.max(yText + 6, lab.bottom + 3), body + icons + lab.svg, aria);
}

// ---------------------------------------------------------------- 6 Kippen

function tippingSketch(d) {
  const wall = d.wall;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const shape = wallShape(wall, d.model);
  const W = 286;
  const size = 9.5;
  const F = wallFrame(shape, W, { left: 54, right: 82, top: 18, bottom: 70 }, 150);
  const lab = new Labels(W);
  const xa = wall.axis && fin(wall.axis.x) ? wall.axis.x : 0;
  const forces = wallForces(wall);
  const bt = wall.bodies && wall.bodies.total;
  const Gc = bt && fin(bt.G) && bt.G > EPS && fin(bt.xs) && fin(bt.ys) ? { xs: bt.xs, ys: bt.ys, G: bt.G, lever: fin(bt.lever) ? bt.lever : bt.xs - xa } : null;
  const lo = wall.earthLoads && wall.earthLoads.total;
  const Gs = lo && fin(lo.G) && lo.G > EPS && fin(lo.xs) && fin(lo.ys) ? { xs: lo.xs, ys: lo.ys, G: lo.G, lever: fin(lo.lever) ? lo.lever : lo.xs - xa } : null;
  const sur = wall.surcharge;
  const Gq = sur && sur.resisting && fin(sur.G) && sur.G > EPS && fin(sur.x) ? { xs: sur.x, G: sur.G, lever: fin(sur.lever) ? sur.lever : sur.x - xa } : null;
  let body = wallBase(shape, F, { soilOp: 0.6 });
  blockWall(lab, shape, F, 1);
  body += planeLine(shape, F, lab, size);
  const yb = F.yb;
  const rowY = (row) => Math.max(yb, F.yLow) + 16 + row * 15;
  const nameC = L('Mauer', 'wall');
  const nameS = L('Erde', 'soil');
  const labelsLater = [];
  let row = 0;
  // Gewichte, Hebel zur Kippachse darunter (grün haltend, rot kippend)
  const weight = (G, name, y) => {
    if (!G) return;
    const x = F.X(G.xs);
    const len = 26;
    body += `<circle cx="${r1(x)}" cy="${r1(y - len / 2)}" r="1.8" fill="${P.result}"/>`;
    body += arrow(x, y - len / 2, x, y + len / 2, P.result, { w: 1.6, head: 6 });
    lab.block(x - 3, y - len / 2 - 2, x + 3, y + len / 2);
    const col = G.lever >= 0 ? P.passive : P.active;
    const yd = rowY(row++);
    body += dimH(F.X(xa), x, yd, { color: col, ext: [[x, y + len / 2 + 2]] });
    lab.block(Math.min(F.X(xa), x) - 3, yd - 2, Math.max(F.X(xa), x) + 3, yd + 2);
    const dim = { dim: [F.X(xa), x, yd], text: `a_{${name}} = ${nf(Math.abs(G.lever), m)}`, color: col };
    // ohne Platz am Pfeil steht das Gewicht beim Hebel (die Hilfslinie führt vom Pfeil zur Masslinie)
    labelsLater.push({ cands: [{ x: x + 6, y: y - len / 2 + 4 }, { x: x - 6, y: y - len / 2 + 4, anchor: 'end' }, { x: x + 6, y: y + len / 2 }, { x: x - 6, y: y + len / 2, anchor: 'end' }, { x: x + 6, y: y - len / 2 - 6 }, { x: x - 6, y: y - len / 2 - 6, anchor: 'end' }], text: `G_{${name}} = ${nf(G.G, dd)}`, color: P.result, dim });
    labelsLater.push(dim);
  };
  weight(Gc, nameC, F.Y(Gc ? Gc.ys : 0));
  weight(Gs, nameS, F.Y(Gs ? Gs.ys : 0));
  if (Gq) {
    const yT = F.Y(shape.terrain.y0 + shape.terrain.slope * (Gq.xs - shape.terrain.x0));
    body += loadArrows(F.X(Gq.xs) - 16, F.X(Gq.xs) + 16, yT, { n: 4, len: 12 });
    labelsLater.push({ cands: [{ x: F.X(Gq.xs) + 19, y: yT - 6 }, { x: F.X(Gq.xs) - 19, y: yT - 6, anchor: 'end' }], text: `G_q = ${nf(Gq.G, dd)}`, color: P.load });
    const yd = rowY(row++);
    body += dimH(F.X(xa), F.X(Gq.xs), yd, { color: P.passive, ext: [[F.X(Gq.xs), yT + 2]] });
    labelsLater.push({ dim: [F.X(xa), F.X(Gq.xs), yd], text: `a_q = ${nf(Math.abs(Gq.lever), m)}`, color: P.passive });
  }
  // Erddruck (treibend) als Resultierende auf die Angriffsebene, Hebel h über der Sohle
  const px = F.X(planeX(wall));
  if (forces.drive) {
    const y = F.Y(forces.drive.lever);
    const x1 = Math.max(px, F.X(F.xMax)) + 34;
    body += arrow(x1, y, px + 1, y, P.active, { w: 1.8, head: 7 });
    lab.block(px, y - 3, x1, y + 3);
    labelsLater.push({ cands: [{ x: px + 3, y: y - 6 }, { x: px + 3, y: y + size + 3 }, { x: x1, y: y - 6, anchor: 'end' }], text: `H_{dst} = ${nf(forces.drive.F, dd)}`, color: P.active, weight: 700 });
    const xd = x1 + 10;
    body += dimV(xd, yb, y, { color: P.active, ext: [[x1 + 1, y], [F.X(F.xMax) + 3, yb]] });
    lab.block(xd - 2, y, xd + 2, yb);
    labelsLater.push({ dimV: [xd, yb, y], text: `h = ${nf(forces.drive.lever, m)}`, color: P.active });
  }
  if (forces.cohesion) {
    const y = F.Y(forces.cohesion.lever);
    body += arrow(px + 1, y, px + 24, y, P.cohesion, { w: 1.4, head: 6 });
    labelsLater.push({ cands: [{ x: px + 26, y: y + 3 }, { x: px + 3, y: y + size + 3 }], text: `E_c = ${nf(forces.cohesion.F, dd)}`, color: P.cohesion, weight: 600 });
  }
  if (forces.passive) {
    const y = F.Y(forces.passive.lever);
    const x2 = F.X(0);
    body += arrow(x2 - 30, y, x2 - 1, y, P.passive, { w: 1.6, head: 6 });
    lab.block(x2 - 30, y - 3, x2, y + 3);
    labelsLater.push({ cands: [{ x: x2 - 3, y: y - 6, anchor: 'end' }, { x: x2 - 3, y: y + size + 3, anchor: 'end' }, { x: x2 - 32, y: y + 3, anchor: 'end' }, { x: x2 - 3, y: y - 17, anchor: 'end' }], text: `E_ph = ${nf(forces.passive.F, dd)}`, color: P.passive, weight: 600 });
  }
  // Kippachse mit Drehsinn
  const axx = F.X(xa);
  const rr = 17;
  const turn = arcSvg(axx, yb, rr, [Math.cos(-15 * DEG), Math.sin(-15 * DEG)], [Math.cos(-100 * DEG), Math.sin(-100 * DEG)], P.active, { w: 1.1 });
  body += turn.svg;
  const tip = [axx + rr * Math.cos(-100 * DEG), yb + rr * Math.sin(-100 * DEG)];
  body += arrow(tip[0] + 3, tip[1] + 0.6, tip[0] - 0.5, tip[1], P.active, { w: 1.1, head: 5 });
  lab.block(axx - 4, yb - rr - 3, axx + rr + 1, yb + 4);
  // Beschriftungen: Hebel h, Kräfte, Gewichte (ohne Platz: beim Hebel a), dann die Hebel a
  labelsLater.filter((l) => l.dimV).forEach((l) => dimVLabel(lab, l.dimV[0], l.dimV[1], l.dimV[2], l.text, { color: l.color, size: size - 0.5, side: 'right' }));
  const cands = labelsLater.filter((l) => l.cands);
  [...cands.filter((l) => l.weight), ...cands.filter((l) => !l.weight)].forEach((l) => {
    if (!lab.put(l.cands, l.text, { size, color: l.color, weight: l.weight || 600 }) && l.dim) l.dim.text = `${l.text}, ${l.dim.text}`;
  });
  labelsLater.filter((l) => l.dim && !l.cands).forEach((l) => dimHLabel(lab, l.dim[0], l.dim[1], l.dim[2], l.text, { color: l.color, size: size - 0.5 }));
  const yText = rowY(Math.max(row, 1)) + 6;
  body += axisWithLabel(lab, F, xa, yText, L('Kippachse', 'overturning axis'), size - 0.5);

  const bits = [];
  if (Gc) bits.push(`G_${nameC} = ${nf(Gc.G, dd)} kN/m, a = ${nf(Math.abs(Gc.lever), m)} m`);
  if (Gs) bits.push(`G_${nameS} = ${nf(Gs.G, dd)} kN/m, a = ${nf(Math.abs(Gs.lever), m)} m`);
  if (Gq) bits.push(`G_q = ${nf(Gq.G, dd)} kN/m, a = ${nf(Math.abs(Gq.lever), m)} m`);
  if (forces.drive) bits.push(`H_dst = ${nf(forces.drive.F, dd)} kN/m${shape.plane ? ` ${L('auf der Ebene durch das Fersenende', 'on the plane through the heel end')}` : shape.back ? ` ${L('am Wandrücken', 'on the back of the wall')}` : ''}, h =${nf(forces.drive.lever, m)} m`);
  if (forces.passive) bits.push(`E_ph = ${nf(forces.passive.F, dd)} kN/m`);
  if (forces.cohesion) bits.push(`E_c = ${nf(forces.cohesion.F, dd)} kN/m`);
  const aria = `${L('Skizze zum Kippen', 'Sketch for overturning')}: ${L('Kippachse bei', 'overturning axis at')} x = ${nf(xa, m)} m; ${bits.join('; ')}.`;
  return svgRoot(W, Math.max(yText + 6, lab.bottom + 3), body + lab.svg, aria);
}

// ---------------------------------------------------------------- 7 Gleiten

function slidingSketch(d) {
  const wall = d.wall;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const s = wall.sliding;
  if (!s || !fin(s.N) || !fin(s.numerator) || !fin(s.EAct)) return '';
  const shape = wallShape(wall, d.model);
  const W = 286;
  const size = 9.5;
  const F = wallFrame(shape, W, { left: 62, right: 84, top: 18, bottom: 40 }, 150);
  const lab = new Labels(W);
  const forces = wallForces(wall);
  const sp = wall.soilPressure;
  const xN = sp && fin(sp.xR) && sp.xR > 0 && sp.xR < shape.b ? sp.xR : shape.b / 2;
  const leverH = forces.drive ? forces.drive.lever : shape.D / 3;
  const EPass = num(s.EPass);
  let body = wallBase(shape, F, { soilOp: 0.5, ground: 16 });
  blockWall(lab, shape, F);
  body += planeLine(shape, F, lab, size);
  const yb = F.yb;
  // Sohlfuge betont
  body += ln(F.X(0), yb, F.X(shape.b), yb, HL(), { w: 2.2 });
  // N auf die Sohle
  const xn = F.X(xN);
  body += arrow(xn, yb - 40, xn, yb - 1, P.result, { w: 1.8, head: 7 });
  lab.block(xn - 2, yb - 40, xn + 2, yb);
  // Reibung in der Sohle hält (gegen das Gleiten nach links)
  const yr = Math.max(yb, F.yLow) + 8;
  body += arrow(F.X(shape.b * 0.25), yr, F.X(shape.b * 0.75), yr, P.passive, { w: 2, head: 6 });
  lab.block(F.X(shape.b * 0.25), yr - 3, F.X(shape.b * 0.75), yr + 3);
  // treibend: Erddruck (und Wasser) auf die Angriffsebene
  const yh = F.Y(leverH);
  const px = F.X(planeX(wall));
  const x1 = Math.max(px, F.X(F.xMax)) + 44;
  body += arrow(x1, yh, px + 1, yh, P.active, { w: 1.8, head: 7 });
  lab.block(px, yh - 3, x1, yh + 3);
  if (EPass > EPS && forces.passive) {
    const y = F.Y(forces.passive.lever);
    body += arrow(F.X(0) - 34, y, F.X(0) - 1, y, P.passive, { w: 1.6, head: 6 });
    lab.block(F.X(0) - 34, y - 3, F.X(0), y + 3);
  }
  // Gleitrichtung (grau, unter dem Boden links)
  const ys = yr + 20;
  body += arrow(F.X(shape.b * 0.2), ys, F.X(0) - 12, ys, P.muted, { w: 1, head: 4.5 });
  lab.put([{ x: F.X(shape.b * 0.2) + 4, y: ys + 3 }], L('gleitet', 'slides'), { size: size - 1, color: P.muted });
  lab.put([{ x: xn + 4, y: yb - 32 }, { x: xn - 4, y: yb - 32, anchor: 'end' }, { x: xn + 4, y: yb - 46 }], `N = ${nf(s.N, dd)}`, { size, color: P.result, weight: 700 });
  lab.put([{ x: F.X(shape.b * 0.5), y: yr + size + 3, anchor: 'middle' }, { x: F.X(shape.b * 0.75) + 4, y: yr + 3 }], `R_d = ${nf(s.numerator, dd)}`, { size, color: P.passive, weight: 700 });
  lab.put([{ x: px + 3, y: yh - 6 }, { x: px + 3, y: yh + size + 3 }, { x: x1, y: yh - 6, anchor: 'end' }, { x: x1, y: yh + size + 3, anchor: 'end' }], `H_{dst} = ${nf(s.EAct, dd)}`, { size, color: P.active, weight: 600 });
  if (EPass > EPS && forces.passive) {
    const y = F.Y(forces.passive.lever);
    lab.put([{ x: F.X(0) - 3, y: y - 6, anchor: 'end' }, { x: F.X(0) - 3, y: y + size + 3, anchor: 'end' }, { x: F.X(0) - 36, y: y + 3, anchor: 'end' }], `E_ph = ${nf(EPass, dd)}`, { size: size - 0.5, color: P.passive, weight: 600 });
  }

  const aria = `${L('Skizze zum Gleiten', 'Sketch for sliding')}: ${L('Die Normalkraft drückt auf die Sohlfuge, der Widerstand in der Sohle hält gegen den Schub', 'the normal force presses on the base joint, the resistance in the base holds against the thrust')}; N = ${nf(s.N, dd)} kN/m, R_d = ${nf(s.numerator, dd)} kN/m${s.cohesionUsed ? '' : ` ${L('(nur Reibung)', '(friction only)')}`}, H_dst = ${nf(s.EAct, dd)} kN/m${shape.plane ? ` ${L('auf der Ebene durch das Fersenende', 'on the plane through the heel end')}` : shape.back ? ` ${L('am Wandrücken', 'on the back of the wall')}` : ''}${EPass > EPS ? `, E_ph = ${nf(EPass, dd)} kN/m` : ''}.`;
  return svgRoot(W, Math.max(ys + 8, lab.bottom + 3), body + lab.svg, aria);
}

// ---------------------------------------------------------------- 8 Sohldruck

// Sutherland–Hodgman an der Halbebene y ≤ yMax (Meter, y nach oben)
function clipBelow(points, yMax) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    const pin = p[1] <= yMax + EPS;
    const qin = q[1] <= yMax + EPS;
    if (pin) out.push(p);
    if (pin !== qin) {
      const t = (yMax - p[1]) / (q[1] - p[1]);
      out.push([p[0] + (q[0] - p[0]) * t, yMax]);
    }
  }
  return out;
}

function baseSketch(d) {
  const wall = d.wall;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m3 = Math.max(3, dd);
  const sp = wall.soilPressure;
  if (!sp || !fin(sp.N) || !fin(sp.xR)) return '';
  const shape = wallShape(wall, d.model);
  const b = shape.b;
  const W = 280;
  const size = 9.5;
  // Rahmen: Fundament (und eine Resultierende ausserhalb) in der Breite
  const lo = Math.min(0, sp.xR - 0.05 * b);
  const hi = Math.max(b, sp.xR + 0.05 * b);
  const left = 30;
  const s = (W - 2 * left) / (hi - lo);
  const X = (x) => left + (x - lo) * s;
  const hF = Math.max(...shape.footing.map((p) => p[1]));
  const cut = hF + Math.min(0.6, Math.max(0.2, 0.4 * hF));
  const top = 32;
  const hCut = clamp(cut * s, 26, 70);
  const sy = hCut / cut; // senkrecht eigener Massstab (flache Fundamente bleiben sichtbar)
  const yb = top + hCut;
  const Y = (y) => yb - y * sy;
  const valid = !!sp.valid && fin(sp.sigmaMax);
  const lab = new Labels(W);
  let body = '';
  // Fundament und Wandfuss (oben abgeschnitten)
  body += concreteFill(shape.footing.map(([x, y]) => [X(x), Y(y)]));
  const stub = clipBelow(shape.wall, cut);
  if (stub.length >= 3) {
    body += concreteFill(stub.map(([x, y]) => [X(x), Y(y)]));
    const xs = stub.map((p) => p[0]);
    body += breakLine(X(Math.min(...xs)) - 3, X(Math.max(...xs)) + 3, Y(cut));
  }
  // Beton sperren: Fundament und Wandstumpf je für sich (daneben haben N und e Platz)
  for (const poly of [shape.footing, stub]) {
    if (poly.length < 3) continue;
    const xs = poly.map((p) => X(p[0]));
    const ys = poly.map((p) => Y(p[1]));
    lab.block(Math.min(...xs), Math.min(...ys) - 4, Math.max(...xs), Math.max(...ys));
  }
  body += terrain(X(lo) - 6, yb, X(hi) + 6, yb, { comb: false, w: 1.2 });
  // Kern: mittleres Drittel als Band unter der Sohle, Mitte b/2
  const xm = X(b / 2);
  body += `<rect x="${r1(X(b / 3))}" y="${r1(yb)}" width="${r1(X(2 * b / 3) - X(b / 3))}" height="4" fill="${HL()}" fill-opacity="0.35" stroke="${HL()}" stroke-width="0.8"/>`;
  const depth = 40;
  body += ln(xm, top - 6, xm, yb + depth + 8, P.muted, { w: 0.8, dash: '5 2 1.5 2' });
  let yLow = yb + 8;
  if (valid) {
    const sMax = sp.sigmaMax;
    const sMin = num(sp.sigmaMin);
    const maxLeft = sp.maxAt !== 'right';
    const k = sMax > EPS ? depth / sMax : 0;
    let poly;
    if (!sp.gaping) {
      const sL = maxLeft ? sMax : sMin;
      const sR = maxLeft ? sMin : sMax;
      poly = [[X(0), yb], [X(b), yb], [X(b), yb + Math.max(0, sR) * k], [X(0), yb + Math.max(0, sL) * k]];
    } else {
      const bc = clamp(num(sp.bContact, b), 0, b);
      poly = maxLeft ? [[X(0), yb], [X(bc), yb], [X(0), yb + sMax * k]] : [[X(b - bc), yb], [X(b), yb], [X(b), yb + sMax * k]];
    }
    body += areaFill(poly, P.result, { angle: 90, op: 0.18 });
    lab.block(X(0), yb, X(b), yb + 3);
    const xMaxEdge = maxLeft ? X(0) : X(b);
    const xMinEdge = maxLeft ? X(b) : X(0);
    const yMaxText = yb + sMax * k + size + 2;
    lab.put([{ x: xMaxEdge + (maxLeft ? 2 : -2), y: yMaxText, anchor: maxLeft ? 'start' : 'end' }, { x: xMaxEdge + (maxLeft ? 2 : -2), y: yMaxText + 12, anchor: maxLeft ? 'start' : 'end' }], `σ_max = ${nf(sMax, dd)}`, { size, color: P.result, weight: 700 });
    const yMin = yb + (sp.gaping ? 0 : Math.max(0, sMin) * k) + size + 2;
    lab.put([{ x: xMinEdge + (maxLeft ? -2 : 2), y: yMin, anchor: maxLeft ? 'end' : 'start' }, { x: xMinEdge + (maxLeft ? -2 : 2), y: yMin + 12, anchor: maxLeft ? 'end' : 'start' }], sp.gaping ? 'σ_min = 0' : `σ_min = ${nf(sMin, dd)}`, { size, color: P.result, weight: 700 });
    if (sp.gaping) {
      const bc = clamp(num(sp.bContact, b), 0, b);
      const yc = yb + depth + 6;
      const a1 = maxLeft ? X(0) : X(b - bc);
      const a2 = maxLeft ? X(bc) : X(b);
      body += dimH(a1, a2, yc, { color: P.result });
      lab.block(a1 - 3, yc - 2, a2 + 3, yc + 2);
      dimHLabel(lab, a1, a2, yc, `b_{${L('Druck', 'contact')}} = ${nf(bc, Math.max(2, dd))}`, { color: P.result, size: size - 0.5, below: true });
    }
    yLow = yb + depth;
  } else {
    lab.put([{ x: X(b / 2), y: yb + 16, anchor: 'middle' }], L('Resultierende ausserhalb der Sohle', 'resultant outside the base'), { size: size - 0.5, color: P.active });
  }
  // N mit Ausmitte e
  const xn = X(sp.xR);
  body += arrow(xn, top - 10, xn, yb - 1, P.result, { w: 2, head: 7 });
  lab.block(xn - 2, top - 10, xn + 2, yb);
  lab.put([{ x: xn + 4, y: top - 2 }, { x: xn - 4, y: top - 2, anchor: 'end' }], `N = ${nf(sp.N, dd)}`, { size, color: P.result, weight: 700 });
  const e = num(sp.e, Math.abs(b / 2 - sp.xR));
  if (Math.abs(xn - xm) > 1) {
    const ye = top + 6;
    body += dimH(xm, xn, ye, { color: P.active });
    lab.block(Math.min(xm, xn) - 3, ye - 2, Math.max(xm, xn) + 3, ye + 2);
    lab.put([{ x: Math.max(xm, xn) + 6, y: ye + 3.4, anchor: 'start' }, { x: Math.min(xm, xn) - 6, y: ye + 3.4, anchor: 'end' }, { x: (xm + xn) / 2, y: ye - 5.5, anchor: 'middle' }, { x: (xm + xn) / 2, y: ye + size + 3, anchor: 'middle' }], `e = ${nf(e, m3)}`, { size, color: P.active, weight: 700 });
  } else {
    lab.put([{ x: xm + 5, y: top + 12 }], `e = ${nf(e, m3)}`, { size, color: P.active, weight: 700 });
  }
  // Masse unter dem Sohldruck: b/6 (Kern) und b
  const yk = yLow + 20;
  body += dimH(xm, X(2 * b / 3), yk, { color: HL() });
  lab.block(xm - 3, yk - 2, X(2 * b / 3) + 3, yk + 2);
  dimHLabel(lab, xm, X(2 * b / 3), yk, `b/6 = ${nf(b / 6, m3)}`, { color: HL(), size: size - 0.5, below: true });
  lab.put([{ x: X(b / 3) + 2, y: yb + size + 1 }, { x: X(b / 3) - 2, y: yb + size + 1, anchor: 'end' }], L('Kern', 'core'), { size: size - 1, color: HL() });
  const yB = yk + 22;
  body += dimH(X(0), X(b), yB, { ext: [[X(0), yb + 2], [X(b), yb + 2]] });
  lab.block(X(0) - 3, yB - 2, X(b) + 3, yB + 2);
  dimHLabel(lab, X(0), X(b), yB, `b = ${nf(b, Math.max(2, dd))}`, { size: size - 0.5, below: true });

  const aria = valid
    ? `${L('Skizze zum Sohldruck', 'Sketch for the base pressure')}: N = ${nf(sp.N, dd)} kN/m, e = ${nf(e, m3)} m, b/6 = ${nf(b / 6, m3)} m, σ_max = ${nf(sp.sigmaMax, dd)} kN/m², σ_min = ${nf(num(sp.sigmaMin), dd)} kN/m²${sp.gaping ? L(', klaffende Fuge', ', gaping joint') : ''}.`
    : `${L('Skizze zum Sohldruck', 'Sketch for the base pressure')}: N = ${nf(sp.N, dd)} kN/m ${L('liegt ausserhalb der Sohle', 'lies outside the base')}, e = ${nf(e, m3)} m, b = ${nf(b, Math.max(2, dd))} m.`;
  return svgRoot(W, Math.max(yB + size + 8, lab.bottom + 3), body + lab.svg, aria);
}

// ---------------------------------------------------------------- Stützmauer: Bausteine für Teilflächen und Gewichte

// Rahmen für einen Ausschnitt (Meter → px), wie wallFrame, aber mit eigenen Grenzen
function boxFrame(xMin, xMax, yMin, yMax, W, margins, maxH) {
  const s = Math.min((W - margins.left - margins.right) / Math.max(xMax - xMin, EPS), maxH / Math.max(yMax - yMin, EPS));
  const x0 = margins.left + (W - margins.left - margins.right - (xMax - xMin) * s) / 2;
  const X = (x) => x0 + (x - xMin) * s;
  const Y = (y) => margins.top + (yMax - y) * s;
  return { s, X, Y, yb: Y(0), yLow: Y(yMin), xMin, xMax, H: Y(yMin) + margins.bottom };
}

// Punkt im Vieleck (px)?
function insidePoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Abstand eines Punkts zum Rand eines Vielecks (px)
function edgeDistance(poly, x, y) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x1, y1] = poly[j];
    const [x2, y2] = poly[i];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? clamp(((x - x1) * dx + (y - y1) * dy) / len2, 0, 1) : 0;
    best = Math.min(best, Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)));
  }
  return best;
}

const BADGE_R = 6.3;
// Plätze für eine Nummer: zuerst im eigenen Vieleck (neben dem Schwerpunkt-Punkt), dann ringsum ausserhalb der
// gesperrten Vielecke (Beton), mit wachsendem Abstand
function badgeSpots(own, at, avoid) {
  const r = BADGE_R + 1.2;
  const spots = [];
  for (const [dx, dy] of [[0, -11], [0, 11], [11, 0], [-11, 0], [9, -9], [-9, -9], [9, 9], [-9, 9]]) {
    const c = [at[0] + dx, at[1] + dy];
    if (own && insidePoly(own, c[0], c[1]) && edgeDistance(own, c[0], c[1]) >= r) spots.push(c);
  }
  const dirs = [[0, -1], [0, 1], [1, 0], [-1, 0], [0.71, -0.71], [-0.71, -0.71], [0.71, 0.71], [-0.71, 0.71]];
  for (const dist of [14, 21, 28, 36, 46]) {
    for (const [ux, uy] of dirs) {
      const c = [at[0] + ux * dist, at[1] + uy * dist];
      if (avoid.every((poly) => !insidePoly(poly, c[0], c[1]) && edgeDistance(poly, c[0], c[1]) >= r)) spots.push(c);
    }
  }
  return spots;
}

// Nummer im Kreis wie in der Tabelle des Schritts; steht sie nicht beim Punkt at, führt ein feiner Strich zu ihm
function badge(lab, spots, n, at, color) {
  const r = BADGE_R;
  for (const c of spots) {
    if (!fin(c[0]) || !fin(c[1])) continue;
    const box = { x1: c[0] - r - 1, x2: c[0] + r + 1, y1: c[1] - r - 1, y2: c[1] + r + 1 };
    if (!lab.fits(box)) continue;
    lab.boxes.push(box);
    lab.bottom = Math.max(lab.bottom, box.y2);
    let out = '';
    const dist = Math.hypot(at[0] - c[0], at[1] - c[1]);
    if (dist > r + 5) {
      const ux = (at[0] - c[0]) / dist;
      const uy = (at[1] - c[1]) / dist;
      out += ln(c[0] + ux * r, c[1] + uy * r, at[0] - ux * 2.5, at[1] - uy * 2.5, color, { w: 0.7 });
    }
    out += `<circle class="sol-sk-no" cx="${r1(c[0])}" cy="${r1(c[1])}" r="${r}" fill="${P.paper}" stroke="${color}" stroke-width="1"/>`;
    out += txt(c[0], c[1] + 3.1, String(n), { size: 8.5, color, anchor: 'middle', weight: 600, halo: false });
    return out;
  }
  return '';
}

// Schwerpunkt: Kreis mit zwei gefüllten Vierteln
function centroidMark(x, y, color, r = 4.2) {
  const q = (a) => `M${r1(x)},${r1(y)}L${r1(x + a * r)},${r1(y)}A${r1(r)},${r1(r)} 0 0 1 ${r1(x)},${r1(y + a * r)}Z`;
  return `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="${P.paper}" stroke="${color}" stroke-width="1.1"/><path d="${q(1)}${q(-1)}" fill="${color}"/>`;
}
const dot = (x, y, color, r = 1.7) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r}" fill="${color}"/>`;
// Beton blass (der Teil, um den es im Schritt nicht geht)
const faintConcrete = (points) => `<g opacity="0.4">${concreteFill(points)}</g>`;

// Masslinie unter dem Bild von x1 nach x2 (px) mit Hilfslinie vom Punkt from und Beschriftung
function dimRow(lab, x1, x2, y, from, text, color, size) {
  let out = dimH(x1, x2, y, { color, ext: from });
  lab.block(Math.min(x1, x2) - 3, y - 2, Math.max(x1, x2) + 3, y + 2);
  if (Math.abs(x2 - x1) < 0.5) out = '';
  dimHLabel(lab, x1, x2, y, text, { color, size });
  return out;
}

// ---------------------------------------------------------------- 4a Fundament bzw. Wand: Teilflächen und Schwerpunkt

function bodiesSketch(d) {
  const wall = d.wall;
  const which = d.which === 'wall' ? 'wall' : 'footing';
  const res = wall.bodies && wall.bodies[which];
  const parts = Array.isArray(d.parts) ? d.parts : [];
  if (!res || !fin(res.A) || !(res.A > EPS) || !fin(res.xs) || !fin(res.ys) || !parts.length) return '';
  if (!parts.every((p) => p && Array.isArray(p.pts) && p.pts.length >= 3 && p.pts.every((q) => fin(q[0]) && fin(q[1])) && fin(p.x) && fin(p.y) && fin(p.A))) return '';
  const shape = wallShape(wall, d.model);
  const g = shape.g;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const isF = which === 'footing';
  const idx = isF ? 'F' : 'W';
  const W = 300;
  const size = 9;
  const hFM = num(g.hFM);
  const pad = Math.max(0.06 * shape.b, 0.1);
  // Fundament: Ausschnitt mit einem Stück Wand darüber; Wand: ganzer Schnitt (y zählt ab der Sohle)
  const stub = Math.min(Math.max(shape.wallTopY - hFM, 0), Math.max(0.45 * hFM, 0.3));
  const yTop = isF ? hFM + stub : shape.wallTopY;
  const F = boxFrame(-pad, shape.b + pad, 0, yTop, W, { left: 62, right: 14, top: 18, bottom: 0 }, isF ? 120 : 175);
  const lab = new Labels(W);
  const Pts = (list) => list.map(([x, y]) => [F.X(x), F.Y(y)]);
  const footPx = Pts(shape.footing);
  const wallPx = Pts(shape.wall);
  const own = isF ? footPx : wallPx;
  let body = ln(F.X(-pad), F.yb, F.X(shape.b + pad), F.yb, P.layerLine, { w: 0.8, cls: 'gb-terrain', op: 0.6 });
  if (isF) {
    const cut = clipBelow(shape.wall, yTop);
    if (cut.length >= 3) {
      body += faintConcrete(Pts(cut));
      const xs = cut.filter((p) => Math.abs(p[1] - yTop) < 1e-6).map((p) => F.X(p[0]));
      if (xs.length >= 2) body += breakLine(Math.min(...xs) - 4, Math.max(...xs) + 4, F.Y(yTop));
    }
    body += concreteFill(footPx);
  } else {
    body += faintConcrete(footPx) + concreteFill(wallPx);
  }
  // Teilflächen: Grenzen gestrichelt, Schwerpunkt als Punkt
  const partPx = parts.map((p) => Pts(p.pts));
  body += partPx.map((poly) => pg(poly, { stroke: P.ink, w: 0.8, dash: '3 2', sop: 0.8 })).join('');
  const dots = parts.map((p) => [F.X(p.x), F.Y(p.y)]);
  body += dots.map(([x, y]) => dot(x, y, P.ink)).join('');
  dots.forEach(([x, y]) => lab.block(x - 2.5, y - 2.5, x + 2.5, y + 2.5));
  // gemeinsamer Schwerpunkt
  const sx = F.X(res.xs);
  const sy = F.Y(res.ys);
  lab.block(sx - 5.5, sy - 5.5, sx + 5.5, sy + 5.5);
  // Masse: x ab der linken Fundamentkante, y ab der Sohle (Plätze sperren, bevor die Nummern kommen)
  const xd = F.X(-pad) - 14;
  lab.block(xd - 2, sy - 3, xd + 2, F.yb + 3);
  // Nummern wie in der Tabelle
  let marks = '';
  parts.forEach((p, i) => {
    marks += badge(lab, badgeSpots(partPx[i], dots[i], [footPx, wallPx]), i + 1, dots[i], P.ink);
  });
  marks += centroidMark(sx, sy, P.result);
  lab.put([{ x: sx + 7, y: sy - 5 }, { x: sx - 7, y: sy - 5, anchor: 'end' }, { x: sx + 7, y: sy + 12 }, { x: sx - 7, y: sy + 12, anchor: 'end' }, { x: sx, y: sy - 9, anchor: 'middle' }],
    `S_${idx}`, { size, color: P.result, weight: 700 });
  const yd = Math.max(F.yb + 22, lab.bottom + 13);
  body += dimRow(lab, F.X(0), sx, yd, [[F.X(0), F.yb + 2], [sx, sy + 5]], `x_${idx} = ${nf(res.xs, m)}`, P.result, size);
  body += dimV(xd, F.yb, sy, { color: P.result, ext: [[sx - 5, sy], [F.X(Math.min(0, ...shape.footing.map((q) => q[0]))) - 2, F.yb]] });
  dimVLabel(lab, xd, F.yb, sy, `y_${idx} = ${nf(res.ys, m)}`, { color: P.result, size, side: 'left' });

  const shapeName = (p) => (p.shape === 'rect' ? L('Rechteck', 'rectangle') : L('Dreieck', 'triangle'));
  const list = parts.map((p, i) => {
    const name = Array.isArray(p.name) ? L(...p.name) : '';
    const label = name && name !== shapeName(p) ? `${name}, ${shapeName(p)}` : shapeName(p);
    return `${i + 1} ${label}: A = ${nf(p.A, m)} m², x = ${nf(p.x, m)} m, y = ${nf(p.y, m)} m`;
  });
  const aria = `${isF ? L('Skizze der Teilflächen des Fundaments', 'Sketch of the parts of the footing') : L('Skizze der Teilflächen der Wand', 'Sketch of the parts of the wall stem')}`
    + ` (${L('Nummern wie in der Tabelle, x ab der linken Fundamentkante, y ab der Sohle', 'numbers as in the table, x from the left edge of the footing, y from the base')}): ${list.join('; ')}; `
    + `${L('gemeinsamer Schwerpunkt', 'common centroid')} S_${idx}: x_${idx} = ${nf(res.xs, m)} m, y_${idx} = ${nf(res.ys, m)} m.`;
  return svgRoot(W, Math.max(yd + 6, lab.bottom + 3), body + marks + lab.svg, aria);
}

// ---------------------------------------------------------------- 4b Eigengewicht: Schwerpunkte und Gewicht

function weightSketch(d) {
  const wall = d.wall;
  const bd = wall.bodies;
  const Fb = bd.footing;
  const Wb = bd.wall;
  const T = bd.total;
  if (![Fb, Wb, T].every((b) => b && fin(b.xs) && fin(b.ys)) || !fin(T.G) || !(T.G > EPS)) return '';
  const shape = wallShape(wall, d.model);
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const W = 300;
  const size = 9;
  const pad = Math.max(0.08 * shape.b, 0.15);
  const F = boxFrame(-pad, shape.b + pad, 0, shape.wallTopY, W, { left: 22, right: 22, top: 16, bottom: 0 }, 165);
  const lab = new Labels(W);
  const Pts = (list) => list.map(([x, y]) => [F.X(x), F.Y(y)]);
  let body = ln(F.X(-pad), F.yb, F.X(shape.b + pad), F.yb, P.layerLine, { w: 0.8, cls: 'gb-terrain', op: 0.6 });
  body += concreteFill(Pts(shape.footing)) + concreteFill(Pts(shape.wall));
  const pF = [F.X(Fb.xs), F.Y(Fb.ys)];
  const pW = [F.X(Wb.xs), F.Y(Wb.ys)];
  const pT = [F.X(T.xs), F.Y(T.ys)];
  // S liegt auf der Verbindung von S_F und S_W (flächengewichtet)
  body += ln(pF[0], pF[1], pW[0], pW[1], P.muted, { w: 0.9, dash: '3 2' });
  let marks = centroidMark(...pF, P.muted, 3.4) + centroidMark(...pW, P.muted, 3.4);
  [pF, pW].forEach(([x, y]) => lab.block(x - 4.5, y - 4.5, x + 4.5, y + 4.5));
  const len = 30;
  marks += arrow(pT[0], pT[1] + 4.5, pT[0], pT[1] + 4.5 + len, P.result, { w: 1.7, head: 6 }) + centroidMark(...pT, P.result, 4.4);
  lab.block(pT[0] - 5.5, pT[1] - 5.5, pT[0] + 5.5, pT[1] + 5 + len);
  const xa = wall.axis && fin(wall.axis.x) ? wall.axis.x : 0;
  const name = L('Mauer', 'wall');
  lab.put([{ x: pT[0] + 7, y: pT[1] + len - 2 }, { x: pT[0] - 7, y: pT[1] + len - 2, anchor: 'end' }, { x: pT[0] + 7, y: pT[1] + 14 }, { x: pT[0] - 7, y: pT[1] + 14, anchor: 'end' }],
    `G_{${name}} = ${nf(T.G, dd)}`, { size, color: P.result, weight: 700 });
  lab.put([{ x: pT[0] + 7, y: pT[1] - 4 }, { x: pT[0] - 7, y: pT[1] - 4, anchor: 'end' }, { x: pT[0], y: pT[1] - 8, anchor: 'middle' }], 'S', { size, color: P.result, weight: 700 });
  for (const [p, t] of [[pF, 'S_F'], [pW, 'S_W']]) {
    lab.put([{ x: p[0] + 6, y: p[1] - 4 }, { x: p[0] - 6, y: p[1] - 4, anchor: 'end' }, { x: p[0] + 6, y: p[1] + 11 }, { x: p[0] - 6, y: p[1] + 11, anchor: 'end' }], t, { size: size - 0.5, color: P.muted, weight: 600 });
  }
  // unter dem Bild: x_Mauer ab der linken Kante, a_Mauer ab der Kippachse
  const tipY = pT[1] + 4.5 + len;
  let y = Math.max(F.yb, tipY) + 16;
  body += dimRow(lab, F.X(0), pT[0], y, [[F.X(0), F.yb + 2], [pT[0], tipY + 2]], `x_{${name}} = ${nf(T.xs, m)}`, P.result, size);
  const lever = fin(T.lever) ? T.lever : T.xs - xa;
  if (Math.abs(xa) > EPS) {
    y += 15;
    body += dimRow(lab, F.X(xa), pT[0], y, [[F.X(xa), F.yb + 4]], `a_{${name}} = ${nf(Math.abs(lever), m)}`, lever >= 0 ? P.passive : P.active, size);
  }
  const yText = y + 22;
  body += axisWithLabel(lab, F, xa, yText, L('Kippachse', 'overturning axis'), size - 0.5);
  const gamma = fin(bd.gamma) ? bd.gamma : null;
  const aria = `${L('Skizze zum Eigengewicht', 'Sketch of the self-weight')}: ${L('Schwerpunkt des Fundaments', 'centroid of the footing')} S_F (x = ${nf(Fb.xs, m)} m, y = ${nf(Fb.ys, m)} m), `
    + `${L('der Wand', 'of the wall stem')} S_W (x = ${nf(Wb.xs, m)} m, y = ${nf(Wb.ys, m)} m); ${L('gemeinsamer Schwerpunkt', 'common centroid')} S ${L('auf ihrer Verbindungslinie', 'on the line between them')}: `
    + `x_${name} = ${nf(T.xs, m)} m, y_${name} = ${nf(T.ys, m)} m; G_${name} = ${nf(T.G, dd)} kN/m${gamma !== null && fin(T.A) ? ` (γ = ${nf(gamma, 1)} kN/m³ · A = ${nf(T.A, m)} m²)` : ''}`
    + `${Math.abs(xa) > EPS ? `; ${L('Hebel zur Kippachse', 'lever arm to the overturning axis')} a_${name} = ${nf(Math.abs(lever), m)} m` : ''}.`;
  return svgRoot(W, Math.max(yText + 6, lab.bottom + 3), body + marks + lab.svg, aria);
}

// ---------------------------------------------------------------- 4c Erdlast über Ferse und Sporn

function soilLoadSketch(d) {
  const wall = d.wall;
  const loads = wall.earthLoads;
  const faces = loads && Array.isArray(loads.faces) ? loads.faces : [];
  const tot = loads && loads.total;
  if (!faces.length || !tot || !fin(tot.G) || !(tot.G > EPS) || !fin(tot.xs) || !fin(tot.ys)) return '';
  if (!faces.every((f) => f && Array.isArray(f.points) && f.points.length >= 3 && f.points.every((p) => p && fin(p.x) && fin(p.y)) && fin(f.xs) && fin(f.ys) && fin(f.G))) return '';
  const shape = wallShape(wall, d.model);
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const W = 310;
  const size = 9;
  const F = wallFrame(shape, W, { left: 28, right: 28, top: 18, bottom: 0 }, 160);
  const lab = new Labels(W);
  const Pts = (list) => list.map(([x, y]) => [F.X(x), F.Y(y)]);
  const book = soilBook(d.model);
  let body = `<g opacity="0.4">${wallBase(shape, F, { soilOp: 0.5 })}</g>`;
  const facePx = faces.map((f) => Pts(f.points.map((p) => [p.x, p.y])));
  faces.forEach((f, i) => {
    body += soilFill(facePx[i], book(f.layerId, f), { op: 0.85 });
    if (f.wet) body += waterTint(facePx[i]);
  });
  body += facePx.map((poly) => pg(poly, { stroke: P.result, w: 1.3 })).join('');
  const footPx = Pts(shape.footing);
  const wallPx = Pts(shape.wall);
  body += concreteFill(footPx) + concreteFill(wallPx);
  body += planeLine(shape, F, lab, size);
  const dots = faces.map((f) => [F.X(f.xs), F.Y(f.ys)]);
  dots.forEach(([x, y]) => lab.block(x - 2.5, y - 2.5, x + 2.5, y + 2.5));
  let marks = dots.map(([x, y]) => dot(x, y, P.ink)).join('');
  const pT = [F.X(tot.xs), F.Y(tot.ys)];
  const len = 30;
  lab.block(pT[0] - 5.5, pT[1] - 5.5, pT[0] + 5.5, pT[1] + 5 + len);
  faces.forEach((f, i) => {
    marks += badge(lab, badgeSpots(facePx[i], dots[i], [footPx, wallPx]), i + 1, dots[i], P.ink);
  });
  marks += arrow(pT[0], pT[1] + 4.5, pT[0], pT[1] + 4.5 + len, P.result, { w: 1.7, head: 6 }) + centroidMark(...pT, P.result, 4.4);
  const name = L('Erde', 'soil');
  lab.put([{ x: pT[0] + 7, y: pT[1] + len - 2 }, { x: pT[0] - 7, y: pT[1] + len - 2, anchor: 'end' }, { x: pT[0] + 7, y: pT[1] - 5 }, { x: pT[0] - 7, y: pT[1] - 5, anchor: 'end' }],
    `G_{${name}} = ${nf(tot.G, dd)}`, { size, color: P.result, weight: 700 });
  const xa = wall.axis && fin(wall.axis.x) ? wall.axis.x : 0;
  const tipY = pT[1] + 4.5 + len;
  let y = Math.max(F.yb, F.yLow, tipY) + 16;
  body += dimRow(lab, F.X(0), pT[0], y, [[F.X(0), F.yb + 2], [pT[0], tipY + 2]], `x_{${name}} = ${nf(tot.xs, m)}`, P.result, size);
  const lever = fin(tot.lever) ? tot.lever : tot.xs - xa;
  if (Math.abs(xa) > EPS) {
    y += 15;
    body += dimRow(lab, F.X(xa), pT[0], y, [[F.X(xa), F.yb + 4]], `a_{${name}} = ${nf(Math.abs(lever), m)}`, lever >= 0 ? P.passive : P.active, size);
  }
  const yText = y + 22;
  body += axisWithLabel(lab, F, xa, yText, L('Kippachse', 'overturning axis'), size - 0.5);
  const faceText = (f, i) => {
    const where = f.side === 'passive' ? L('Sporn', 'toe') : L('Ferse', 'heel');
    const nr = f.piece > 0 ? `${f.nr}.${f.piece + 1}` : `${f.nr}`;
    return `${i + 1} ${where}, ${L('Schicht', 'layer')} ${nr}${f.wet ? ` (γ′)` : ''}: G = ${nf(f.G, dd)} kN/m, x = ${nf(f.xs, m)} m`;
  };
  const where = shape.plane ? L(' bis zur lotrechten Ebene durch das Fersenende', ' up to the vertical plane through the heel end') : '';
  const aria = `${L('Skizze der Erdlast', 'Sketch of the soil load')}: ${L('Erdkörper über Ferse und Sporn', 'soil bodies above heel and toe')}${where} (${L('Nummern wie in der Tabelle', 'numbers as in the table')}): `
    + `${faces.map(faceText).join('; ')}; G_${name} = ${nf(tot.G, dd)} kN/m ${L('bei', 'at')} x_${name} = ${nf(tot.xs, m)} m`
    + `${Math.abs(xa) > EPS ? `, ${L('Hebel zur Kippachse', 'lever arm to the overturning axis')} a_${name} = ${nf(Math.abs(lever), m)} m` : ''}.`;
  return svgRoot(W, Math.max(yText + 6, lab.bottom + 3), body + marks + lab.svg, aria);
}

// ---------------------------------------------------------------- 4d Auflast auf der Ferse

function surchargeSketch(d) {
  const wall = d.wall;
  const s = wall.surcharge;
  const g = wall.geometry;
  if (!s || !fin(s.q) || !fin(s.G) || !(s.G > EPS) || !fin(s.x)) return '';
  const shape = wallShape(wall, d.model);
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const W = 300;
  const size = 9;
  const F = wallFrame(shape, W, { left: 24, right: 24, top: 60, bottom: 0 }, 140);
  const lab = new Labels(W);
  let body = wallBase(shape, F, { soilOp: 0.5 });
  blockWall(lab, shape, F);
  const x1 = num(g.bL) + num(g.bW);
  const x2 = shape.b;
  const ty = (x) => shape.terrain.y0 + shape.terrain.slope * (x - shape.terrain.x0);
  // Flächenlast q auf dem Gelände über der Ferse
  const len = 13;
  const n = Math.max(3, Math.round((F.X(x2) - F.X(x1)) / 15) + 1);
  const tops = [];
  for (let i = 0; i < n; i++) {
    const x = x1 + ((x2 - x1) * i) / (n - 1);
    const yg = F.Y(ty(x));
    body += arrow(F.X(x), yg - len, F.X(x), yg - 0.5, P.load, { w: 1, head: 4 });
    tops.push([F.X(x), yg - len]);
  }
  body += pl(tops, P.load, { w: 1 });
  const top = Math.min(...tops.map((t) => t[1]));
  lab.block(F.X(x1) - 2, top - 2, F.X(x2) + 2, Math.max(...tops.map((t) => t[1])) + len);
  // Resultierende G_q über der Mitte der Breite b_R
  const xq = F.X(s.x);
  const yq = F.Y(ty(s.x)) - len - 3;
  body += arrow(xq, yq - 28, xq, yq, P.load, { w: 2, head: 7 });
  lab.block(xq - 3, yq - 28, xq + 3, yq);
  lab.put([{ x: xq + 6, y: yq - 18 }, { x: xq - 6, y: yq - 18, anchor: 'end' }, { x: xq, y: yq - 32, anchor: 'middle' }], `G_q = ${nf(s.G, dd)}`, { size, color: P.load, weight: 700 });
  lab.put([{ x: F.X(x2) + 4, y: top + 4 }, { x: F.X(x1) - 4, y: top + 4, anchor: 'end' }, { x: F.X(x2), y: top - 6, anchor: 'end' }, { x: F.X(x1), y: top - 6 }],
    `q = ${ang(s.q)}`, { size: size - 0.5, color: P.load, weight: 600 });
  // unter dem Bild: b_R, x_q ab der linken Kante, a_q ab der Kippachse
  const xa = wall.axis && fin(wall.axis.x) ? wall.axis.x : 0;
  let y = Math.max(F.yb, F.yLow) + 16;
  body += dimRow(lab, F.X(x1), F.X(x2), y, [[F.X(x1), F.yb + 2], [F.X(x2), F.yb + 2]], `b_R = ${nf(x2 - x1, m)}`, P.load, size);
  y += 15;
  body += dimRow(lab, F.X(0), xq, y, [[F.X(0), F.yb + 2], [xq, F.yb + 2]], `x_q = ${nf(s.x, m)}`, P.load, size);
  const lever = fin(s.lever) ? s.lever : s.x - xa;
  if (Math.abs(xa) > EPS) {
    y += 15;
    body += dimRow(lab, F.X(xa), xq, y, [[F.X(xa), F.yb + 4]], `a_q = ${nf(Math.abs(lever), m)}`, s.resisting ? P.passive : P.muted, size);
  }
  const yText = y + 22;
  body += axisWithLabel(lab, F, xa, yText, L('Kippachse', 'overturning axis'), size - 0.5);
  const use = s.resisting
    ? L('ständig, zählt beim Kippen und Gleiten als haltendes Gewicht', 'permanent, counts as a holding weight for overturning and sliding')
    : L('veränderlich, zählt beim Kippen und Gleiten nicht als haltendes Gewicht', 'variable, does not count as a holding weight for overturning and sliding');
  const aria = `${L('Skizze der Auflast', 'Sketch of the surcharge')}: q = ${ang(s.q)} kN/m² ${L('auf der Breite', 'on the width')} b_R = ${nf(x2 - x1, m)} m ${L('über der Ferse', 'above the heel')}; `
    + `G_q = ${nf(s.G, dd)} kN/m ${L('in der Mitte', 'in the middle')}, x_q = ${nf(s.x, m)} m${Math.abs(xa) > EPS ? `, a_q = ${nf(Math.abs(lever), m)} m` : ''}; ${use}.`;
  return svgRoot(W, Math.max(yText + 6, lab.bottom + 3), body + lab.svg, aria);
}

// ---------------------------------------------------------------- 5b Momente um die Kippachse: jeder Teil der Tabelle

function momentsSketch(d) {
  const wall = d.wall;
  const rows = (Array.isArray(wall.moments.rows) ? wall.moments.rows : []).filter((r) => r && fin(r.F) && fin(r.lever) && Math.abs(r.F) > EPS);
  if (!rows.length) return '';
  const shape = wallShape(wall, d.model);
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const W = 330;
  const size = 9;
  // Farbe wie die Tabelle: ↓ haltend grün, ↑ kippend rot, Kohäsion violett, nicht angesetzt grau
  const tone = (r) => (r.use === 'stab' || r.use === 'passive' ? P.passive : r.use === 'drive' ? P.active : r.use === 'cohesion' ? P.cohesion : P.muted);
  const pressureRows = rows.filter((r) => r.kind === 'pressure' && wall.pressures && wall.pressures[r.pressure]);
  const list = pressureRows.map((r) => wall.pressures[r.pressure]).filter((p) => p && fin(p.F) && Math.abs(p.F) > EPS && fin(p.lever));
  const rowOf = new Map(pressureRows.map((r) => [wall.pressures[r.pressure], r]));
  const anyLeft = list.some(pressureFromLeft);
  // Pfeil der Auflast steht über dem Gelände: oben mehr Platz
  const withQ = rows.some((r) => r.kind === 'surcharge');
  const F = wallFrame(shape, W, { left: anyLeft ? 84 : 34, right: 88, top: withQ ? 38 : 22, bottom: 0 }, 160);
  const lab = new Labels(W);
  let body = wallBase(shape, F, { soilOp: 0.45 });
  blockWall(lab, shape, F, 1);
  body += planeLine(shape, F, lab, size);
  const arrows = list.length ? pressureArrows(lab, F, wall, list, (p) => tone(rowOf.get(p) || {}), { size, m }) : { body: '', icons: '' };
  body += arrows.body;
  // Gewichte: Pfeil nach unten im Schwerpunkt, Hebel waagrecht ab der Kippachse
  const xa = wall.axis && fin(wall.axis.x) ? wall.axis.x : 0;
  const yb = F.yb;
  const rowY = (i) => Math.max(yb, F.yLow) + 16 + i * 15;
  const weights = [];
  for (const r of rows) {
    if (r.kind === 'concrete') {
      const t = wall.bodies && wall.bodies.total;
      if (t && fin(t.xs) && fin(t.ys)) weights.push({ r, x: t.xs, y: t.ys, name: `G_{${L('Mauer', 'wall')}}`, lever: `a_{${L('Mauer', 'wall')}}` });
    } else if (r.kind === 'soil') {
      const t = wall.earthLoads && wall.earthLoads.total;
      if (t && fin(t.xs) && fin(t.ys)) weights.push({ r, x: t.xs, y: t.ys, name: `G_{${L('Erde', 'soil')}}`, lever: `a_{${L('Erde', 'soil')}}` });
    } else if (r.kind === 'surcharge') {
      const s = wall.surcharge;
      if (s && fin(s.x)) weights.push({ r, x: s.x, y: null, name: 'G_q', lever: 'a_q' });
    }
  }
  let marks = '';
  const later = [];
  weights.forEach((w, i) => {
    const color = tone(w.r);
    const x = F.X(w.x);
    const dash = w.r.use === 'none' ? '3 2' : '';
    let tip;
    if (w.y === null) {
      // Auflast: Pfeile auf dem Gelände über der Ferse
      const yT = F.Y(shape.terrain.y0 + shape.terrain.slope * (w.x - shape.terrain.x0));
      marks += arrow(x, yT - 26, x, yT - 1, color, { w: 1.6, head: 6, dash });
      lab.block(x - 3, yT - 26, x + 3, yT);
      tip = yT;
      later.push({ cands: [{ x: x + 5, y: yT - 16 }, { x: x - 5, y: yT - 16, anchor: 'end' }, { x: x + 5, y: yT - 26 }, { x: x - 5, y: yT - 26, anchor: 'end' }], text: w.name, color });
    } else {
      const y = F.Y(w.y);
      marks += centroidMark(x, y, color, 3.6) + arrow(x, y + 4, x, y + 30, color, { w: 1.6, head: 6, dash });
      lab.block(x - 4.5, y - 4.5, x + 4.5, y + 30);
      tip = y + 30;
      later.push({ cands: [{ x: x + 6, y: y + 24 }, { x: x - 6, y: y + 24, anchor: 'end' }, { x: x + 6, y: y - 4 }, { x: x - 6, y: y - 4, anchor: 'end' }, { x: x + 6, y: y + 12 }, { x: x - 6, y: y + 12, anchor: 'end' }], text: w.name, color });
    }
    const yd = rowY(i);
    body += dimH(F.X(xa), x, yd, { color, ext: [[x, tip + 2], [F.X(xa), yb + 4]] });
    lab.block(Math.min(F.X(xa), x) - 3, yd - 2, Math.max(F.X(xa), x) + 3, yd + 2);
    later.push({ dim: [F.X(xa), x, yd], text: `${w.lever} = ${nf(Math.abs(w.r.lever), m)}`, color });
  });
  later.filter((l) => l.cands).forEach((l) => lab.put(l.cands, l.text, { size, color: l.color, weight: 600 }));
  later.filter((l) => l.dim).forEach((l) => dimHLabel(lab, l.dim[0], l.dim[1], l.dim[2], l.text, { color: l.color, size: size - 0.5 }));
  const yText = rowY(Math.max(weights.length, 1)) + 6;
  body += axisWithLabel(lab, F, xa, yText, L('Kippachse', 'overturning axis'), size - 0.5);
  // Legende der Farben wie in der Tabelle
  const yLeg = yText + 14;
  const legend = [[P.passive, L('↓ haltend', '↓ holding')], [P.active, L('↑ kippend', '↑ overturning')]];
  if (rows.some((r) => r.use === 'none')) legend.push([P.muted, L('nicht angesetzt', 'not counted')]);
  let lx = 4;
  legend.forEach(([color, text]) => {
    const placed = lab.put([{ x: lx, y: yLeg }], text, { size: size - 0.5, color, weight: 600 });
    if (placed) lx += placed.w + 12;
  });

  const effect = (r) => (r.use === 'stab' || r.use === 'passive' ? L('haltend', 'holding') : r.use === 'drive' ? L('kippend', 'overturning')
    : r.use === 'cohesion' ? L('Kohäsion', 'cohesion') : L('nicht angesetzt', 'not counted'));
  const nameOf = (r) => {
    if (r.kind === 'concrete') return `G_${L('Mauer', 'wall')}`;
    if (r.kind === 'soil') return `G_${L('Erde', 'soil')}`;
    if (r.kind === 'surcharge') return 'G_q';
    const p = wall.pressures && wall.pressures[r.pressure];
    return p ? pressureName(p).replace(/[{}]/g, '') : 'E';
  };
  const parts = rows.map((r) => `${nameOf(r)} = ${nf(Math.abs(r.F), dd)} kN/m, ${L('Hebel', 'lever arm')} ${nf(Math.abs(r.lever), m)} m, ${effect(r)}`);
  const aria = `${L('Skizze der Momente um die Kippachse', 'Sketch of the moments about the overturning axis')} (x = ${nf(xa, m)} m): `
    + `${L('jeder Teil der Tabelle als Pfeil, Gewichte mit waagrechtem Hebel, Drücke auf Höhe ihres Hebels über der Sohle', 'each part of the table as an arrow, weights with a horizontal lever arm, pressures at the height of their lever arm above the base')}; ${parts.join('; ')}.`;
  return svgRoot(W, Math.max(yLeg + 5, lab.bottom + 3), body + marks + arrows.icons + lab.svg, aria);
}

// ---------------------------------------------------------------- Spundwand

// Rahmen: Tiefe z (ab OK Gelände nach unten) → y
function sheetFrame(W, { top, zTop, zBot, maxH, xWall }) {
  const s = maxH / Math.max(zBot - zTop, EPS);
  const Y = (z) => top + (z - zTop) * s;
  return { s, Y, xp: W * xWall, yBot: Y(zBot) };
}
// Bodenprofil der Spundwand (sheet.profile) als Flächen: rechts aktiv ab OK Gelände, links ab der Sohle
function sheetSoil(sheet, model, F, W, zBot) {
  const book = soilBook(model);
  const prof = Array.isArray(sheet.profile) ? sheet.profile.filter((l) => l && fin(l.top) && fin(l.bottom) && l.bottom > l.top) : [];
  const H = num(sheet.H);
  const act = prof.filter((l) => l.side !== 'passive');
  const pas = prof.filter((l) => l.side === 'passive');
  const left = pas.length ? pas : act;
  let out = '';
  const band = (l, x1, x2, z1, z2) => {
    if (!(z2 - z1 > EPS)) return '';
    return soilFill(rectPts(x1, F.Y(z1), x2, F.Y(z2)), book(l.layerId, l), { op: 0.75 });
  };
  act.forEach((l, i) => { out += band(l, F.xp, W - 4, Math.max(0, l.top), i === act.length - 1 ? Math.max(l.bottom, zBot) : l.bottom); });
  left.forEach((l, i) => { out += band(l, 4, F.xp, Math.max(H, l.top), i === left.length - 1 ? Math.max(l.bottom, zBot) : l.bottom); });
  if (!act.length) out += restFill(rectPts(F.xp, F.Y(0), W - 4, F.Y(zBot)));
  if (!left.length) out += restFill(rectPts(4, F.Y(H), F.xp, F.Y(zBot)));
  return out;
}
function sheetBase(sheet, model, F, W, zBot, { water = false } = {}) {
  const H = num(sheet.H);
  let out = sheetSoil(sheet, model, F, W, zBot);
  if (water && fin(sheet.gws) && sheet.gws < zBot) {
    out += waterTint(rectPts(F.xp, F.Y(Math.max(0, sheet.gws)), W - 4, F.Y(zBot)));
    out += waterTint(rectPts(4, F.Y(H), F.xp, F.Y(zBot)));
  }
  out += terrain(F.xp, F.Y(0), W - 4, F.Y(0));
  out += terrain(4, F.Y(H), F.xp, F.Y(H));
  return out;
}

// Fiktive Höhe: H′ ab der Oberkante der Ersatzschicht p/γ (aus sheet.Hfict), der Rest bis zur Sohle als Mass
function sheetHeightSketch(d) {
  const sh = d.sheet;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const q = Math.max(0, num(sh.q));
  const gamma = num(sh.gamma);
  // p = 10 kN/m² (sheet.qStandard): H′ = H ohne Ersatzschicht, die Auflast steht nur als Pfeile auf dem Gelände
  const standard = Boolean(sh.qStandard);
  const pgH = !standard && q > EPS && gamma > EPS ? q / gamma : 0;
  const Hf = sh.Hfict;
  const zTopF = -pgH; // Oberkante der Ersatzschicht
  const zEndF = zTopF + Hf; // Ende von H′
  const W = 250;
  const size = 9.5;
  const zTop = Math.min(-Math.max(pgH, 0.08 * (H + T)) - 0.1 * (H + T), zTopF);
  const zBot = Math.max(H + T, zEndF) + 0.04 * (H + T);
  const F = sheetFrame(W, { top: 26, zTop, zBot, maxH: 150, xWall: 0.4 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot);
  body += pileRect(F.xp, F.Y(-num(sh.u)) - 3, F.Y(H + T));
  lab.block(F.xp - 2, F.Y(-num(sh.u)) - 3, F.xp + 2, F.Y(H + T));
  const yG = F.Y(0);
  const xR = W - 4;
  // Auflast und Ersatzschicht p/γ
  if (pgH > EPS) {
    const yF = F.Y(-pgH);
    body += pg(rectPts(F.xp + 2, yF, xR, yG), { fill: P.load, op: 0.12, stroke: P.load, w: 1, dash: '4 2' });
    body += loadArrows(F.xp + 10, xR - 8, yF, { n: 6, len: 11 });
    lab.block(F.xp + 10, yF - 12, xR - 8, yG);
    lab.put([{ x: xR - 4, y: yF - 14, anchor: 'end' }], `p = ${ang(q)} kN/m²`, { size, color: P.load });
    lab.put([{ x: F.xp - 6, y: yF + 3, anchor: 'end' }, { x: F.xp - 6, y: yF - 6, anchor: 'end' }], `p/γ = ${nf(pgH, m)}`, { size: size - 0.5, color: P.load, weight: 600 });
    body += ln(F.xp - 5, yF, F.xp + 2, yF, P.load, { w: 0.8 });
  } else if (standard && q > EPS) {
    body += loadArrows(F.xp + 10, xR - 8, yG, { n: 6, len: 11 });
    lab.block(F.xp + 10, yG - 12, xR - 8, yG);
    lab.put([{ x: xR - 4, y: yG - 14, anchor: 'end' }], `p = ${ang(q)} kN/m²`, { size, color: P.load });
  }
  // Ende von H′
  const yE = F.Y(zEndF);
  body += ln(F.xp + 2, yE, xR, yE, HL(), { w: 0.9, dash: '4 2' });
  // H links (grau), H′ rechts (hervorgehoben)
  const xH = F.xp - 26;
  body += dimV(xH, yG, F.Y(H), { ext: [[F.xp - 3, yG]] });
  lab.block(xH - 2, yG, xH + 2, F.Y(H));
  dimVLabel(lab, xH, yG, F.Y(H), `H = ${nf(H, m)}`, { size: size - 0.5, side: 'left' });
  const xd = xR - 16;
  const yTopF = F.Y(zTopF);
  body += dimV(xd, yTopF, yE, { color: HL() });
  lab.block(xd - 2, yTopF, xd + 2, yE);
  dimVLabel(lab, xd, yTopF, yE, `H′ = ${nf(Hf, dd)}`, { color: HL(), size, side: 'left' });
  const gap = H - zEndF;
  if (Math.abs(gap) > 0.005) {
    const x2 = xd;
    const yH = F.Y(H);
    body += dimV(x2, yE, yH, { color: HL() }) + ln(F.xp + 2, yH, x2 + 3, yH, P.muted, { w: 0.6, dash: '2 2' });
    lab.put([{ x: x2 - 4, y: (yE + yH) / 2 + 3, anchor: 'end' }, { x: x2 - 4, y: Math.max(yE, yH) + size + 2, anchor: 'end' }], nf(Math.abs(gap), m), { size: size - 1, color: HL() });
  }
  const aria = `${L('Skizze zur fiktiven Höhe', 'Sketch of the fictitious height')}: H = ${nf(H, m)} m${pgH > EPS ? `, p = ${ang(q)} kN/m², p/γ = ${nf(pgH, m)} m` : standard && q > EPS ? `, p = ${ang(q)} kN/m²` : ''}, H′ = ${nf(Hf, dd)} m${Math.abs(gap) > 0.005 ? `, ${L('Abstand zur Sohle', 'distance to the excavation base')} ${nf(Math.abs(gap), m)} m` : ''}.`;
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}

// Ankerkraft A auf der Ankerlage (sheet.anchorDepth)
function anchorSketch(d) {
  const sh = d.sheet;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const za = fin(sh.anchorDepth) ? sh.anchorDepth : 0.2 * H;
  const W = 250;
  const size = 9.5;
  const u = Math.max(0, num(sh.u));
  const zBot = H + T + 0.04 * (H + T);
  const F = sheetFrame(W, { top: 16, zTop: -u - 0.06 * (H + T), zBot, maxH: 150, xWall: 0.38 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot);
  body += pileRect(F.xp, F.Y(-u) - 3, F.Y(H + T));
  lab.block(F.xp - 2, F.Y(-u) - 3, F.xp + 2, F.Y(H + T));
  const ya = F.Y(za);
  // Zugglied mit Verpressstrecke, schräg nach unten in den Boden
  const lenA = (W - F.xp) * 0.72;
  const t = 12 * DEG;
  const end = [F.xp + lenA * Math.cos(t), ya + lenA * Math.sin(t)];
  const mid = [F.xp + lenA * 0.62 * Math.cos(t), ya + lenA * 0.62 * Math.sin(t)];
  body += ln(F.xp, ya, end[0], end[1], P.ink, { w: 1 });
  body += ln(mid[0], mid[1], end[0], end[1], P.ink, { w: 3.6, cap: 'round' });
  body += `<rect x="${r1(F.xp - 4)}" y="${r1(ya - 3)}" width="4" height="6" fill="${P.ink}"/>`;
  // Zugglied stückweise sperren (der umschreibende Kasten wäre zu gross)
  for (let i = 0; i < 6; i++) {
    const a = [F.xp + (end[0] - F.xp) * (i / 6), ya + (end[1] - ya) * (i / 6)];
    const b = [F.xp + (end[0] - F.xp) * ((i + 1) / 6), ya + (end[1] - ya) * ((i + 1) / 6)];
    lab.block(a[0], Math.min(a[1], b[1]) - 3, b[0], Math.max(a[1], b[1]) + 3);
  }
  // Kraft A an der Wand (zieht zum Anker)
  const la = 34;
  body += arrow(F.xp + 3, ya - 7, F.xp + 3 + la * Math.cos(t), ya - 7 + la * Math.sin(t), P.result, { w: 2, head: 7 });
  lab.block(F.xp + 3, ya - 11, F.xp + 3 + la * Math.cos(t), ya - 3 + la * Math.sin(t));
  lab.put([{ x: F.xp + 6, y: ya - 14.5 }, { x: F.xp + 6, y: ya + 24 }, { x: F.xp + 44, y: ya - 6 }], `A = ${nf(sh.A, dd)} kN/m`, { size, color: P.result, weight: 700 });
  // H an der Wand, die Ankerlage z_A weiter aussen (ihre Zahl steht links daneben)
  const x1 = F.xp - 40;
  const x2 = F.xp - 18;
  body += dimV(x1, F.Y(0), ya, { color: HL(), ext: [[F.xp - 3, F.Y(0)], [F.xp - 3, ya]] });
  lab.block(x1 - 2, F.Y(0), x1 + 2, ya);
  dimVLabel(lab, x1, F.Y(0), ya, `z_A = ${nf(za, m)}`, { color: HL(), size: size - 0.5, side: 'left' });
  body += dimV(x2, F.Y(0), F.Y(H));
  lab.block(x2 - 2, F.Y(0), x2 + 2, F.Y(H));
  dimVLabel(lab, x2, F.Y(0), F.Y(H), `H = ${nf(H, m)}`, { size: size - 0.5, side: 'left' });
  const aria = `${L('Skizze zur Ankerkraft', 'Sketch of the anchor force')}: ${L('Anker in der Tiefe', 'anchor at the depth')} z_A = ${nf(za, m)} m ${L('unter OK Gelände', 'below ground level')} (H = ${nf(H, m)} m), A = ${nf(sh.A, dd)} kN/m.`;
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}

// Hydraulischer Grundbruch: Wasserspiegel, Stromlinie unter dem Wandfuss, Bodenprisma G′
function heaveSketch(d) {
  const sh = d.sheet;
  const hyd = sh.hydraulic;
  if (!(hyd && hyd.needed && hyd.valid)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = num(hyd.H, sh.H);
  const T = Math.max(0, num(hyd.T, sh.T));
  const gws = num(hyd.gws, sh.gws);
  const hw = num(hyd.hw, H - gws);
  const W = 260;
  const size = 9.5;
  const zTop = Math.min(0, gws) - 0.08 * (H + T);
  const zBot = H + T + Math.max(0.12 * (H + T), 0.3);
  const F = sheetFrame(W, { top: 14, zTop, zBot, maxH: 156, xWall: 0.5 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot, { water: true });
  const yH = F.Y(H);
  const yW = F.Y(gws);
  const yToe = F.Y(H + T);
  body += pileRect(F.xp, F.Y(-num(sh.u)) - 3, yToe);
  lab.block(F.xp - 2, F.Y(-num(sh.u)) - 3, F.xp + 2, yToe);
  // Bodenprisma vor dem Wandfuss (Breite T/2)
  const wP = Math.min(F.xp - 30, Math.max(8, (T / 2) * F.s));
  if (T > EPS) {
    body += pg(rectPts(F.xp - wP, yH, F.xp - 1.6, yToe), { fill: P.result, op: 0.16, stroke: P.result, w: 1.2, dash: '4 2' });
  }
  // Wasserspiegel hinter der Wand und in der Baugrube
  const xr = F.xp + Math.min(26, (W - F.xp) * 0.3);
  const xd = W - 14;
  body += ln(F.xp + 2, yW, W - 4, yW, P.water, { w: 1.2 });
  body += waterMark((xr + xd) / 2, yW);
  lab.block((xr + xd) / 2 - 5, yW - 8, (xr + xd) / 2 + 5, yW + 6);
  body += ln(4, yH, F.xp - 2, yH, P.water, { w: 1.2 });
  body += waterMark(Math.max(12, (F.xp - wP) / 2), yH);
  // Stromlinie: hinter der Wand hinab, unter dem Fuss durch, vor der Wand hinauf
  const xl = F.xp - wP * 0.55;
  const yUnder = yToe + Math.min(10, (F.yBot - yToe) * 0.7);
  body += `<path d="M${r1(xr)},${r1(yW + 8)} C${r1(xr)},${r1(yUnder)} ${r1(F.xp + 8)},${r1(yUnder)} ${r1(F.xp)},${r1(yUnder)} S${r1(xl)},${r1(yUnder)} ${r1(xl)},${r1(Math.min(yH + 14, yUnder - 2))}" fill="none" stroke="${P.water}" stroke-width="1.3" stroke-dasharray="5 3"/>`;
  if (yToe - yH > 26) body += arrow(xl, yH + 22, xl, yH + 6, P.water, { w: 1.3, head: 6 });
  // h_w und T
  body += dimV(xd, yW, yH, { color: P.water, ext: [[xd - 12, yH]] });
  body += ln(F.xp + 2, yH, xd + 2, yH, P.water, { w: 0.75, dash: '2 2' });
  lab.block(xd - 2, Math.min(yW, yH), xd + 2, Math.max(yW, yH));
  dimVLabel(lab, xd, yW, yH, `h_w = ${nf(hw, m)}`, { color: P.water, size, side: 'left' });
  if (T > EPS) {
    body += dimV(10, yH, yToe);
    lab.block(8, yH, 12, yToe);
    dimVLabel(lab, 10, yH, yToe, `T = ${nf(T, m)}`, { size: size - 0.5, side: 'right' });
    lab.put([{ x: F.xp - wP - 4, y: yH + (yToe - yH) * 0.62, anchor: 'end' }, { x: F.xp - wP / 2, y: yToe + size + 3, anchor: 'middle' }, { x: F.xp - 6, y: yToe + size + 3, anchor: 'end' }], `G′ = ${nf(hyd.Gp, dd)}`, { size, color: P.result, weight: 700 });
  }
  const aria = `${L('Skizze zum hydraulischen Grundbruch', 'Sketch of hydraulic heave')}: ${L('Das Grundwasser fliesst unter dem Wandfuss durch und drückt den Boden vor der Wand nach oben; das Gewicht unter Auftrieb G′ hält dagegen', 'the groundwater flows below the toe and pushes the soil in front of the wall upward; the buoyant weight G′ resists')}. h_w = ${nf(hw, m)} m, T = ${nf(T, m)} m, G′ = ${nf(hyd.Gp, dd)} kN/m².`;
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}

// Einbindetiefe: which 'length' (L = γ_G·α·H′, T_erf, eingegebenes T) oder 'governing' (T_erf, t_erf, T_massg, Profillänge)
function embedmentSketch(d) {
  const sh = d.sheet;
  const which = d.which === 'governing' ? 'governing' : 'length';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const u = Math.max(0, num(sh.u));
  const Treq = fin(sh.Treq) ? Math.max(0, sh.Treq) : null;
  const hyd = sh.hydraulic;
  const treq = which === 'governing' && hyd && hyd.needed && hyd.valid && fin(hyd.treq) ? Math.max(0, hyd.treq) : null;
  const Tgov = which === 'governing' && fin(sh.Tgov) ? Math.max(0, sh.Tgov) : null;
  if (which === 'governing' && Tgov === null) return '';
  if (which === 'length' && (Treq === null || !fin(sh.L))) return '';
  const Lh = which === 'length' ? sh.L : null;
  const deep = Math.max(H + T, H + num(Treq), H + num(treq), H + num(Tgov), num(Lh));
  const W = 266;
  const size = 9;
  const zBot = deep + Math.max(0.06 * deep, 0.2);
  const F = sheetFrame(W, { top: 18, zTop: -u - 0.07 * deep, zBot, maxH: 160, xWall: 0.36 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot);
  const yG = F.Y(0);
  const yH = F.Y(H);
  // Wand: eingegeben (voll), fehlender Teil gestrichelt
  const zNeed = which === 'governing' ? H + Tgov : H + num(Treq);
  body += pileRect(F.xp, F.Y(-u) - 2, F.Y(H + T));
  lab.block(F.xp - 2, F.Y(-u) - 2, F.xp + 2, F.Y(H + T));
  if (zNeed > H + T + 0.005) {
    body += ln(F.xp, F.Y(H + T), F.xp, F.Y(zNeed), P.active, { w: 2.4, dash: '4 3' });
    lab.block(F.xp - 2, F.Y(H + T), F.xp + 2, F.Y(zNeed));
  }
  // links: H und das eingegebene T
  const xl1 = F.xp - 16;
  const xl2 = F.xp - 34;
  body += dimV(xl1, yG, yH, { ext: [[F.xp - 3, yG]] });
  lab.block(xl1 - 2, yG, xl1 + 2, yH);
  dimVLabel(lab, xl1, yG, yH, `H = ${nf(H, m)}`, { size, side: 'left' });
  if (T > EPS) {
    body += dimV(xl1, yH, F.Y(H + T), { ext: [[F.xp - 3, F.Y(H + T)]] });
    lab.block(xl1 - 2, yH, xl1 + 2, F.Y(H + T));
    dimVLabel(lab, xl1, yH, F.Y(H + T), `T = ${nf(T, m)}`, { size, side: 'left' });
  }
  // rechts: was der Schritt bestimmt
  const xr = (i) => W - 14 - i * 26;
  body += ln(F.xp + 2, yH, xr(0) + 3, yH, P.muted, { w: 0.6, dash: '2 2' });
  if (which === 'length') {
    const cols = [
      { z1: 0, z2: Lh, text: `L = ${nf(Lh, dd)}`, color: HL() },
      { z1: H, z2: H + Treq, text: `T_{${L('erf', 'req')}} = ${nf(Treq, dd)}`, color: P.active },
    ];
    cols.forEach((c, i) => {
      const x = xr(i);
      const y1 = F.Y(c.z1);
      const y2 = F.Y(c.z2);
      body += dimV(x, y1, y2, { color: c.color, ext: [[F.xp + 3, y2]] });
      lab.block(x - 2, Math.min(y1, y2), x + 2, Math.max(y1, y2));
    });
    cols.forEach((c, i) => {
      const x = xr(i);
      const placed = dimVLabel(lab, x, F.Y(c.z1), F.Y(c.z2), c.text, { color: c.color, size, side: 'left' });
      if (!placed) lab.put([{ x: x - 3, y: F.Y(c.z2) + size + 3, anchor: 'end' }], c.text, { size, color: c.color });
    });
  } else {
    // eine Masslinie T_massg; die beiden erforderlichen Tiefen als Marken darauf (T_erf aus Kap. 8, t_erf aus dem
    // hydraulischen Grundbruch), die Zahl links daneben
    const x = xr(0);
    const yGov = F.Y(H + Tgov);
    body += dimV(x, yH, yGov, { color: HL(), ext: [[F.xp + 3, yGov]] });
    lab.block(x - 2, Math.min(yH, yGov), x + 2, Math.max(yH, yGov));
    const marks = [];
    if (Treq !== null) marks.push({ z: H + Treq, text: `T_{${L('erf', 'req')}} = ${nf(Treq, dd)}`, color: P.active });
    if (treq !== null) marks.push({ z: H + treq, text: `t_{${L('erf', 'req')}} = ${nf(treq, dd)}`, color: P.water });
    marks.forEach((k) => {
      const y = F.Y(k.z);
      body += ln(F.xp + 3, y, x - 6, y, k.color, { w: 0.8, dash: '3 2' }) + ln(x - 6, y, x + 6, y, k.color, { w: 1.6 });
      lab.block(x - 6, y - 1.5, x + 6, y + 1.5);
    });
    dimVLabel(lab, x, yH, yGov, `T_{${L('massg', 'gov')}} = ${nf(Tgov, dd)}`, { color: HL(), size, side: 'right' })
      || lab.put([{ x: x + 2, y: yGov + size + 4, anchor: 'end' }], `T_{${L('massg', 'gov')}} = ${nf(Tgov, dd)}`, { size, color: HL(), weight: 700 });
    marks.sort((a, b) => b.z - a.z).forEach((k) => {
      const y = F.Y(k.z);
      lab.put([{ x: x - 8, y: y - 4, anchor: 'end' }, { x: x - 8, y: y + size + 2, anchor: 'end' }, { x: x - 8, y: y - 14, anchor: 'end' }], k.text, { size, color: k.color });
    });
  }
  // Profillänge u + H + T_massg
  if (which === 'governing' && fin(sh.length)) {
    const x = xl2;
    body += dimV(x, F.Y(-u), F.Y(H + Tgov), { color: HL(), ext: [[F.xp - 3, F.Y(-u)], [F.xp - 3, F.Y(H + Tgov)]] });
    lab.block(x - 2, F.Y(-u), x + 2, F.Y(H + Tgov));
    dimVLabel(lab, x, F.Y(-u), F.Y(H + Tgov), `L_{${L('Profil', 'section')}} = ${nf(sh.length, dd)}`, { color: HL(), size, side: 'left' });
  }
  if (u > EPS) lab.put([{ x: F.xp + 5, y: F.Y(-u) + 3 }], `u = ${nf(u, m)}`, { size: size - 0.5, color: P.muted });

  const aria = which === 'length'
    ? `${L('Skizze zur Länge und Einbindetiefe', 'Sketch of the length and embedment depth')}: L = ${nf(Lh, dd)} m ${L('ab OK Gelände', 'from ground level')}, H = ${nf(H, m)} m, T_${L('erf', 'req')} = ${nf(Treq, dd)} m, ${L('eingegeben', 'entered')} T = ${nf(T, m)} m.`
    : `${L('Skizze zur massgebenden Einbindetiefe', 'Sketch of the governing embedment depth')}: T_${L('massg', 'gov')} = ${nf(Tgov, dd)} m${Treq !== null ? `, T_${L('erf', 'req')} = ${nf(Treq, dd)} m` : ''}${treq !== null ? `, t_${L('erf', 'req')} = ${nf(treq, dd)} m` : ''}, H = ${nf(H, m)} m, ${L('eingegeben', 'entered')} T = ${nf(T, m)} m${fin(sh.length) ? `, ${L('Profillänge', 'section length')} ${nf(sh.length, dd)} m` : ''}.`;
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}

// ---------------------------------------------------------------- Daten aus den Lösungswegen

// Beiwert: { kind, part, model }
function coefData(data) {
  const { kind, part } = data;
  if (!part || !fin(part.phi)) return null;
  const ratio = fin(part.deltaRatio) ? part.deltaRatio : 0;
  const delta = kind === 'atRest' ? 0 : fin(part.delta) ? part.delta : kind === 'passive' ? -part.phi / 3 : ratio * part.phi;
  return { kind, phi: part.phi, alpha: part.alpha, beta: part.beta, delta, nr: part.nr, soil: soilBook(data.model)(part.layerId, part) };
}

// Teilschichten einer Seite für die Skizze
function sideParts(side, model, kind) {
  const book = soilBook(model);
  const list = side && Array.isArray(side.parts) ? side.parts : [];
  return list.map((p) => {
    const h = num(p.bottom) - num(p.top);
    const svB = fin(p.svBottom) ? p.svBottom : num(p.sv) + num(p.gammaEff) * h;
    const net = kind !== 'atRest' && p.net && fin(p.net.top) && fin(p.net.bottom) ? { top: p.net.top, bottom: p.net.bottom } : null;
    const min = p.min && fin(p.min.top) && fin(p.min.bottom) ? { top: p.min.top, bottom: p.min.bottom } : null;
    const governs = p.governs === 'net' && net ? 'net' : p.governs === 'min' && min ? 'min' : 'gross';
    const pTop = fin(p.pTop) ? p.pTop : governs === 'net' ? net.top : governs === 'min' ? min.top : p.eTop;
    const pBottom = fin(p.pBottom) ? p.pBottom : governs === 'net' ? net.bottom : governs === 'min' ? min.bottom : p.eBottom;
    return {
      top: p.top, bottom: p.bottom, sv: p.sv, svB, eTop: p.eTop, eBottom: p.eBottom, pTop, pBottom, governs, net, min,
      soil: book(p.layerId, p), wet: !!p.wet, E: p.E, z: p.z,
    };
  });
}
const partsOk = (parts) => parts.length > 0 && parts.every((p) => [p.top, p.bottom, p.sv, p.svB, p.eTop, p.eBottom, p.pTop, p.pBottom].every(fin) && p.bottom >= p.top);

// Teilschicht: { kind, side, part, model, ep, fmt }
function layerData(data) {
  const { kind, side, part, ep, model } = data;
  if (!side || !Array.isArray(side.parts) || !part) return null;
  const cur = side.parts.indexOf(part);
  if (cur < 0) return null;
  const parts = sideParts(side, model, kind);
  if (!partsOk(parts)) return null;
  const q = kind === 'passive' ? num(ep && ep.pSole, num(model && model.pSole)) : num(ep && ep.q, num(model && model.q));
  const gws = ep && ep.water && fin(ep.water.gws) ? ep.water.gws : ep && fin(ep.gws) ? ep.gws : model && fin(model.gws) ? model.gws : null;
  return { kind, parts, cur, q, gws, fmt: data.fmt };
}

// Summe: { kind, side, model, fmt, decimals }
function totalData(data) {
  const { kind, side, model } = data;
  if (!side || !fin(side.E) || !(side.E > EPS) || !fin(side.z)) return null;
  const parts = sideParts(side, model, kind).filter((p) => p.bottom - p.top > EPS);
  if (!partsOk(parts)) return null;
  return { kind, parts, E: side.E, z: side.z, fmt: data.fmt, dd: data.decimals };
}

const wallData = (data) => !!(data && wallUsable(data.wall));
const sheetData = (data) => !!(data && data.sheet && fin(data.sheet.H) && data.sheet.H > 0 && fin(data.sheet.T) && data.sheet.T >= 0);

const DRAW = {
  coef: (data) => { const d = coefData(data); return d ? coefSketch(d) : ''; },
  layer: (data) => { const d = layerData(data); return d ? layerSketch(d) : ''; },
  total: (data) => { const d = totalData(data); return d ? totalSketch(d) : ''; },
  dimensions: (data) => (wallData(data) ? dimensionsSketch(data) : ''),
  bodies: (data) => (wallData(data) && data.wall.bodies ? bodiesSketch(data) : ''),
  weight: (data) => (wallData(data) && data.wall.bodies ? weightSketch(data) : ''),
  soilLoad: (data) => (wallData(data) && data.wall.earthLoads ? soilLoadSketch(data) : ''),
  surcharge: (data) => (wallData(data) && data.wall.surcharge ? surchargeSketch(data) : ''),
  moments: (data) => (wallData(data) && data.wall.moments ? momentsSketch(data) : ''),
  pressures: (data) => (wallData(data) ? pressuresSketch(data) : ''),
  tipping: (data) => (wallData(data) && data.wall.bodies && data.wall.axis ? tippingSketch(data) : ''),
  sliding: (data) => (wallData(data) && data.wall.sliding ? slidingSketch(data) : ''),
  base: (data) => (wallData(data) && data.wall.soilPressure ? baseSketch(data) : ''),
  sheetHeight: (data) => (sheetData(data) && fin(data.sheet.Hfict) ? sheetHeightSketch(data) : ''),
  anchor: (data) => (sheetData(data) && fin(data.sheet.A) ? anchorSketch(data) : ''),
  heave: (data) => (sheetData(data) && data.sheet.hydraulic ? heaveSketch(data) : ''),
  embedment: (data) => (sheetData(data) ? embedmentSketch(data) : ''),
};

// Stil aus der Eingabe: gültiger Name oder 'simple'
const styleName = (value) => (STYLE_NAMES.includes(value) ? value : 'simple');

// Nur das Bild: kind wie oben, opts { style, uid }. Ohne brauchbare Daten oder bei einem Fehler: ''
export function drawSketch(kind, data, opts = {}) {
  if (!DRAW[kind] || !data || typeof data !== 'object') return '';
  const style = styleName(opts && opts.style);
  try {
    STYLE = style;
    S = style === 'simple' ? null : FIGURE_STYLE_DEFS[style] || null;
    P = S ? { ...COLORS, ...S.colors } : COLORS;
    PATS = new Map();
    UID = String((opts && opts.uid) || kind).replace(/[^A-Za-z0-9_-]/g, '') || 'x';
    const svg = DRAW[kind](data) || '';
    return /NaN|undefined|Infinity|\[object/.test(svg) ? '' : svg;
  } catch {
    return '';
  } finally {
    STYLE = 'simple';
    S = null;
    P = COLORS;
    PATS = new Map();
    UID = 'x';
  }
}

// ---------------------------------------------------------------- Einbau in einen Schritt

// Einstellung aus den Optionen des Lösungswegs: false → keine Skizzen; sonst { style }
export function sketchOptions(value) {
  if (value === false || value === null) return null;
  if (value && typeof value === 'object') return { style: styleName(value.style) };
  if (typeof value === 'string' && STYLE_NAMES.includes(value)) return { style: value };
  return { style: 'simple' };
}

const closedSketches = new Set(); // Schlüssel der zugeklappten Skizzen (nicht im Modell); alle anderen sind offen
export const isSketchOpen = (key) => !closedSketches.has(String(key));
export function setSketchOpen(key, open) {
  if (open) closedSketches.delete(String(key));
  else closedSketches.add(String(key));
}

const BTN_ICON = '<svg class="sol-sk-ico" viewBox="0 0 16 12" width="16" height="12" aria-hidden="true" focusable="false"><rect x="1" y="1.5" width="3" height="9" rx="0.6" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M4 2.5 L14.5 2.5 M4 10.5 L14.5 10.5 M7 5 L12 8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>';

const plainText = (html) => String(html).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// Fester Schlüssel einer Skizze (bleibt beim Neuaufbau gleich): Art und, wo nötig, Seite und Schicht
function sketchKey(kind, data) {
  const part = data && data.part;
  if ((kind === 'coef' || kind === 'layer') && part) return `${kind}:${data.kind}:${part.nr}${kind === 'layer' ? `.${num(part.piece)}` : ''}`;
  if (kind === 'total') return `total:${data && data.kind}`;
  if (kind === 'bodies') return `bodies:${data && data.which === 'wall' ? 'wall' : 'footing'}`;
  if (kind === 'embedment') return `embedment:${data && data.which === 'governing' ? 'governing' : 'length'}`;
  return kind;
}

// stepHtml (shared/steps.js step()) mit Knopf „Skizze“ und Bild; ohne Einstellung oder ohne Bild unverändert
export function withSketch(stepHtml, sketch, kind, data) {
  const options = sketch && typeof sketch === 'object' ? sketch : null;
  if (!options || typeof stepHtml !== 'string') return stepHtml;
  const close = stepHtml.indexOf('</h3>');
  if (close < 0) return stepHtml;
  const nr = (stepHtml.match(/<span class="sol-num">(\d+)<\/span>/) || [])[1] || '0';
  const id = `solsk-${nr}-${kind}`;
  const svg = drawSketch(kind, data, { style: options.style, uid: `${nr}${kind}` });
  if (!svg) return stepHtml;
  const key = sketchKey(kind, data);
  const open = isSketchOpen(key);
  const head = stepHtml.slice(0, close);
  const title = plainText(head.replace(/<span class="sol-num">[^<]*<\/span>/, '').replace(/<span class="sol-hint">[\s\S]*$/, ''));
  const name = L('Skizze', 'Sketch');
  const button = `<button type="button" class="sol-sk-btn" aria-expanded="${open}" aria-controls="${id}" aria-label="${esc(`${name}: ${title}`)}" title="${esc(L('Skizze zu diesem Schritt zeigen oder ausblenden', 'Show or hide the sketch for this step'))}">${BTN_ICON}<span>${esc(name)}</span></button>`;
  const figure = `<figure class="sol-sk" id="${id}" data-sk="${kind}" data-sk-key="${esc(key)}"${open ? '' : ' hidden'}>${svg}</figure>`;
  return `${head}${button}</h3>${figure}${stepHtml.slice(close + 5)}`;
}

// Letzten Schritt in ctx.blocks (solution-sheet.js addStep) mit Skizze versehen
export function sketchLast(ctx, kind, data) {
  if (!ctx || !ctx.sketch || !Array.isArray(ctx.blocks) || !ctx.blocks.length) return;
  const i = ctx.blocks.length - 1;
  ctx.blocks[i] = withSketch(ctx.blocks[i], ctx.sketch, kind, data);
}

// ---------------------------------------------------------------- Knöpfe (nur im Browser)

const boundRoots = new WeakSet();

function showSketch(button, figure, open) {
  button.setAttribute('aria-expanded', String(open));
  figure.hidden = !open;
}

// Nach jedem Neuaufbau aufrufen (nach enhanceSteps). Der Knopf schaltet die Skizze; ist der Schritt zugeklappt, klappt
// er mit auf. Der Zustand steht schon im HTML (withSketch); hier wird er nur noch einmal abgeglichen.
export function bindSketches(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const figureOf = (button) => {
    const id = button.getAttribute('aria-controls') || '';
    return id ? root.querySelector(`#${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id}`) : null;
  };
  if (!boundRoots.has(root)) {
    boundRoots.add(root);
    root.addEventListener('click', (event) => {
      const button = event.target && event.target.closest ? event.target.closest('.sol-sk-btn') : null;
      if (!button || !root.contains(button)) return;
      const figure = figureOf(button);
      if (!figure) return;
      const open = button.getAttribute('aria-expanded') !== 'true';
      showSketch(button, figure, open);
      setSketchOpen(figure.dataset.skKey || figure.id, open);
      const section = button.closest('section.sol-step');
      if (open && section && section.classList.contains('sol-acc') && !section.classList.contains('is-open')) {
        const toggle = section.querySelector(':scope > h3 > .sol-toggle');
        if (toggle) toggle.click();
      }
    });
  }
  root.querySelectorAll('.sol-sk-btn').forEach((button) => {
    const figure = figureOf(button);
    if (figure) showSketch(button, figure, isSketchOpen(figure.dataset.skKey || figure.id));
  });
}
