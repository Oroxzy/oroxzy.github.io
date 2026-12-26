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
// Aufteilung: hier stehen die Bausteine, die Skizzen des Erddrucks und der Einbau in die Schritte; die Skizzen der
// Stützmauer sind in solution-sketch-wall.js, die der Spundwand in solution-sketch-sheet.js.
//
// Einbau:
//   sketchOptions(opts.sketch)               → { style } oder null (false: keine Skizzen)
//   withSketch(stepHtml, sketch, kind, data) → Schritt mit Knopf und Bild (ohne Bild unverändert)
//   sketchLast(ctx, kind, data)              → letzter Schritt in ctx.blocks (solution-sheet.js, solution-wall.js)
//   bindSketches(root)                       → Knöpfe (app.js nach enhanceSteps)
//   drawSketch(kind, data, { style, uid, room }) → nur das Bild (Tests; room: Platz im Rahmen am Handy in px)
// kind: coef · layer · total · dimensions · bodies · weight · soilLoad · surcharge · pressures · moments · tipping ·
//       sliding · base · sheetHeight · anchor · heave · embedment
import { L } from './i18n.js';
import { fixed, escapeHtml } from '../shared/format.js';
import { DIM_STYLE, dimSlash } from '../shared/dimension.js';
import { COLORS, FIGURE_STYLE_DEFS, LINE_WEIGHTS, dimLine, extLine, soilKind } from './figure.js';

export const SKETCH_KINDS = ['coef', 'layer', 'total', 'dimensions', 'bodies', 'weight', 'soilLoad', 'surcharge', 'moments', 'tipping', 'sliding', 'base', 'settlement', 'sheetHeight', 'anchor', 'heave', 'embedment',
  // Prüfung 06.12.2026: Wasserdruck, Krafteck, Nachweis Erdwiderstand; Spundwand System, Grundwasserfälle, Tabellenschema, Moment, Profil, t_erf
  'water', 'polygon', 'ratio', 'sheetSystem', 'sheetCase', 'sheetTable', 'sheetMoment', 'sheetProfile', 'heaveDepth',
  // Mehrfach verankerte Wand (solution-sketch-anchored.js): Bauzustände, Last und Kräfte, Momentenlinien, Fussauflager
  'wallStages', 'wallLoad', 'wallMoment', 'wallFoot'];
const STYLE_NAMES = ['simple', ...Object.keys(FIGURE_STYLE_DEFS)]; // wie FIGURE_STYLES in figure.js

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
export const DEG = Math.PI / 180;
export const EPS = 1e-9;
// Schichtfarben wie css/grundbauer.css (--gb-layer-N) und figure.js
const LAYER_HEX = ['#ecd9a0', '#cfa55c', '#ad7a42', '#c2bba2', '#9a9463', '#d09a78', '#85705b', '#dccbb6'];

export const fin = (v) => typeof v === 'number' && Number.isFinite(v);
export const num = (v, fallback = 0) => (fin(v) ? v : fallback);
export const r1 = (v) => Math.round(v * 10) / 10;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const esc = escapeHtml;
export const minus = (t) => String(t).replace(/^-/, '−');
export const nf = (v, d) => minus(fixed(v, d)); // Zahl mit d Stellen, echtes Minus
// Winkel und Eingaben ohne überflüssige Nullen (25, 32.5, 16.67)
export const ang = (v) => {
  const t = fixed(v, 2);
  return minus(t.includes('.') ? t.replace(/\.?0+$/, '') : t);
};

// ---------------------------------------------------------------- Zustand beim Zeichnen (drawSketch setzt und räumt auf)

export let P = COLORS; // Palette des Stils
export let S = null; // Kennwerte „Schraffur“ bzw. „Tusche“ (figure.js), null = einfach
let STYLE = 'simple';
let PATS = new Map(); // Muster dieses Bilds
let UID = 'x';
let TXT_N = 0; // laufende Nummer der Beschriftungen dieses Bilds (id für den Saum, siehe txt)
// Schild hinter der Schrift (Lehrbuch, Sepia, Tusche): Rand in x, und ob auch gedrehte Schrift eines bekommt. In den
// Schnittskizzen der Spundwand breiter und auch gedreht: Das knappe Schild schnitt die Kreise der Kiessignatur an, der
// Rest stand wie ein Zeichen vor der Schrift („c“ vor „H′ = 6.00“; Prüfung 07.12.2026, B14)
let PLATE_PAD = 1.5;
let PLATE_TURNED = false;
export const HL = () => P.result; // Hervorhebung (Masse, um die es im Schritt geht)

// ---------------------------------------------------------------- Gemeinsame Masse (für alle Arten)
// Zeichenbreite und Schriftleiter neuer Skizzen. Am Bildschirm wird die Skizze nie kleiner als gezeichnet gezeigt
// (Faktor ≥ 1, css/solution-sketch.css: --sk-w ist die gezeichnete Breite); neben den Formeln rund 1.45-fach (höchstens
// 440 px), in Schritten mit Tabelle mittig über der Tabelle bis 640 px. Die Schrift wächst mit.
// Am Handy ist der Rahmen schmaler als manche Zeichnung (333 px bei 375 px, 278 px bei 320 px Breite): Dort zeichnet
// fitSketch sie neu, so breit wie der Rahmen. Verkleinern ginge auf Kosten der Schrift, und seitlich rollen schnitt die
// äusseren Beschriftungen ab (Prüfrunde 19.12.2026).
export const SKETCH_WIDTH = 300; // viewBox-Breite neuer Arten (bestehende: 250–420)
export const SKETCH_MIN_WIDTH = 278; // schmaler zeichnet keine Art (Platz im Rahmen bei 320 px)
const HALO_WIDTH = 3; // Saum der Beschriftungen in Papierfarbe (Strichbreite, je Seite die Hälfte)
export const SKETCH_FONT = { main: 10, dim: 9.5, small: 8.5, sub: 0.76 }; // Hauptschrift, Masszahl, Nebentext; Index = sub × Grösse
// Am Handy (320 px) steht die Skizze in der gezeichneten Grösse: Jede Beschriftung sucht ihren Platz darum zuerst mit
// mindestens 11 px; nur wo das nicht geht, in der eigenen Grösse oben (Prüfrunde 26-12), aber nie unter lowFont: Eine
// Schrift von 8.5 px war am Handy nicht mehr lesbar (Prüfrunde 19.12.2026)
export const SKETCH_MIN_FONT = 11;
export const SKETCH_LOW_FONT = 10.4;
export const readable = (size) => Math.max(size, SKETCH_MIN_FONT);
let ROOM = 0; // Platz im Rahmen (px) am Handy, 0 = am Bildschirm (setzt drawSketch)
let LOW = SKETCH_LOW_FONT; // kleinste Schrift dieses Bilds
const lowFont = (size) => Math.max(size, LOW);
// Zeichenbreite einer Art: am Handy höchstens so breit wie der Rahmen. Wird das Bild dort nicht vergrössert gezeigt, ist
// auch die kleinste Schrift 11 px; nur unter 290 px (Handy mit 320 px) darf sie 10.4 px sein
export function viewWidth(natural) {
  if (!(ROOM > 0)) return natural;
  const W = clamp(Math.floor(ROOM), Math.min(SKETCH_MIN_WIDTH, natural), natural);
  LOW = ROOM < 290 ? SKETCH_LOW_FONT : clamp((SKETCH_MIN_FONT * W) / ROOM, SKETCH_LOW_FONT, SKETCH_MIN_FONT);
  return W;
}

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
      // gezeigt werden gleich breite Ziffern (css: tabular-nums), das Canvas misst ohne: halbfett ist die 1 dort schmaler,
      // „z_ah1 = 1.54“ ragte darum 2 px aus dem Bild
      return measureContext.measureText(t.replace(/\d/g, '0')).width;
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
export function richWidth(content, size, weight) {
  let w = 0;
  for (const part of String(content).split(SUB)) {
    if (!part) continue;
    if (part[0] === '_') w += plainWidth(part[1] === '{' ? part.slice(2, -1) : part.slice(1), size * 0.76, weight);
    else w += plainWidth(part, size, weight);
  }
  return w;
}

export function txt(x, y, content, { size = 10, color = P.ink, anchor = 'start', weight = 0, halo = true, rotate = 0, cls = '' } = {}) {
  const rot = rotate ? ` transform="rotate(${rotate} ${r1(x)} ${r1(y)})"` : '';
  // Saum in Papierfarbe: als Kopie des ganzen Textes (<use>) unter der Schrift. Ein Saum je <tspan>
  // (paint-order="stroke" am Text) frass den Buchstaben vor einem Index an: Der Saum des Index lag über ihm.
  // Die Farbe der Schrift sitzt dann an einer umgebenden <g>, nicht am <text>: So malt die Kopie nur Papierfarbe (fill und
  // stroke) und legt kein zweites farbiges Schriftbild unter die Schrift – das zeigte bei leichtem Versatz „181..30“
  // (Fable-Prüfung 06.12.2026)
  let saum = '';
  let id = '';
  if (halo) {
    TXT_N += 1;
    id = ` id="${UID}-t${TXT_N}"`;
    saum = `<use class="gb-halo" href="#${UID}-t${TXT_N}" fill="${P.paper}" stroke="${P.paper}" stroke-width="${HALO_WIDTH}" stroke-linejoin="round" aria-hidden="true"/>`;
  }
  let plate = '';
  // Tusche: Schild in Papierfarbe hinter der Schrift (die dunklen Signaturen liefen sonst durch den Saum)
  if (S && S.plate && halo && (!rotate || PLATE_TURNED)) {
    const w = richWidth(content, size, weight);
    const x1 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    const up = PLATE_PAD > 1.5 ? 0.9 : 0.82; // breites Schild: auch oben und unten etwas mehr
    plate = `<rect class="gb-plate" x="${r1(x1 - PLATE_PAD)}" y="${r1(y - size * up)}" width="${r1(w + 2 * PLATE_PAD)}" height="${r1(size * (up + 0.3))}" rx="1.5" fill="${P.paper}"${rot}/>`;
  }
  const text = `<text${id}${cls ? ` class="${cls}"` : ''} x="${r1(x)}" y="${r1(y)}" font-size="${size}" text-anchor="${anchor}"${halo ? '' : ` fill="${color}"`}${weight ? ` font-weight="${weight}"` : ''}${rot}>${rich(content, size)}</text>`;
  return `${plate}${saum}${halo ? `<g fill="${color}">${text}</g>` : text}`;
}

// Beschriftungen ohne Überlappung: jede Beschriftung nimmt den ersten freien Platz aus ihrer Liste; findet sie keinen,
// entfällt sie (die Zahl steht in der Beschreibung des Bilds und in der Rechnung daneben)
export class Labels {
  constructor(W) {
    this.W = W;
    this.boxes = [];
    this.svg = '';
    this.bottom = 0;
    // Zusatzangaben (detailLabels): soft = Kästchen, denen eine Beschriftung ausweicht, solange es einen Platz gibt
    // (der blasse Rest des Bilds); maxY = untere Grenze (eine Zusatzangabe macht das Bild nicht höher)
    this.soft = null;
    this.maxY = Infinity;
    this.edge = 2.5; // Abstand zum rechten Bildrand (die Breite der Schrift ist geschätzt)
    this.hairOk = false;
  }

  // hair: feine Hilfslinie einer Masskette (siehe overHair)
  block(x1, y1, x2, y2, hair = false) {
    this.boxes.push({ x1: Math.min(x1, x2), x2: Math.max(x1, x2), y1: Math.min(y1, y2), y2: Math.max(y1, y2), hair });
  }

  // Zahl ohne freien Platz: Feine Hilfslinien darf sie queren (sie hat einen hellen Hof), Masslinien und Schrift nicht.
  // Sonst stand „t_N = 0.40“ unter dem Bild statt am Mass
  overHair(fn) {
    this.hairOk = true;
    try {
      return fn();
    } finally {
      this.hairOk = false;
    }
  }

  // Linienzug sperren (schräge Kontur, Gleit- oder Stromlinie): kleine Felder alle ~6 px, damit keine Schrift auf der
  // Linie steht (Fable-Prüfung O4); waagrechte und senkrechte Linien gehen mit block() einfacher
  blockLine(pts, pad = 1.5) {
    for (let i = 1; i < pts.length; i++) {
      const [x1, y1] = pts[i - 1];
      const [x2, y2] = pts[i];
      if (![x1, y1, x2, y2].every(fin)) continue;
      const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 6));
      for (let k = 0; k <= n; k++) {
        const x = x1 + ((x2 - x1) * k) / n;
        const y = y1 + ((y2 - y1) * k) / n;
        this.block(x - pad, y - pad, x + pad, y + pad);
      }
    }
  }

  boxOf(c, w, size) {
    if (c.rotate) return { x1: c.x - size * 0.85, x2: c.x + size * 0.3, y1: c.y - w / 2 - 1, y2: c.y + w / 2 + 1 };
    const anchor = c.anchor || 'start';
    const x1 = anchor === 'middle' ? c.x - w / 2 : anchor === 'end' ? c.x - w : c.x;
    return { x1: x1 - 1.5, x2: x1 + w + 1.5, y1: c.y - size * 0.82, y2: c.y + size * 0.3 };
  }

  fits(b, soft = true) {
    if (!(b.x1 >= 0.5 && b.x2 <= this.W - this.edge && b.y1 >= 0.5 && b.y2 <= this.maxY)) return false;
    const hit = (o) => b.x1 < o.x2 && o.x1 < b.x2 && b.y1 < o.y2 && o.y1 < b.y2;
    if (this.boxes.some((o) => !(o.hair && this.hairOk) && hit(o))) return false;
    return !(soft && this.soft && this.soft.some(hit));
  }

  // cands: [{ x, y, anchor?, rotate? }] → Platz oder null. Mit soft (Zusatzangaben): zuerst ein Platz, der auch den
  // blassen Rest frei lässt; gibt es keinen, einer, der nur das Gesperrte (das zugleich Hervorgehobene) frei lässt
  put(cands, content, opts = {}) {
    const asked = opts.size || 10;
    const own = lowFont(asked);
    const size = readable(own);
    if (size > asked) {
      // die Plätze rechnen mit der gewünschten Grösse: mit der grösseren Schrift auch etwas tiefer bzw. höher
      const d = size - asked;
      const big = cands.flatMap((c) => (c ? [c, { ...c, y: c.y + d }, { ...c, y: c.y - d }] : []));
      const spot = this.place(big, content, { ...opts, size, force: false });
      if (spot) return spot;
    }
    return this.place(cands, content, { ...opts, size: own });
  }

  // Name und Zahl untereinander: alle Zeilen oder keine
  stack(cands, lines, opts) {
    const size = readable(opts.size || 10);
    for (const c of cands) {
      const was = { n: this.boxes.length, svg: this.svg, bottom: this.bottom };
      const spots = lines.map((line, i) => this.place([{ ...c, y: c.y + i * (size + 2) }], line, { ...opts, size }));
      if (spots.every(Boolean)) return spots[0];
      this.boxes.length = was.n;
      this.svg = was.svg;
      this.bottom = was.bottom;
    }
    return null;
  }

  // zuerst mit etwas Abstand zum Bildrand, sonst bis ganz hinaus
  place(cands, content, opts) {
    const spot = this.placeAt(cands, content, { ...opts, force: false });
    if (spot) return spot;
    this.edge = 0.5;
    try {
      return this.placeAt(cands, content, opts);
    } finally {
      this.edge = 2.5;
    }
  }

  placeAt(cands, content, opts) {
    const { size } = opts;
    const w = richWidth(content, size, opts.weight);
    // gap: beim Prüfen so viel Abstand zu allem Belegten verlangen (gesperrt wird nur das Kästchen selbst)
    const g = fin(opts.gap) ? opts.gap : 0;
    const take = (soft) => {
      for (const c of cands) {
        if (!c || !fin(c.x) || !fin(c.y)) continue;
        const box = this.boxOf(c, w, size);
        const test = g ? { x1: box.x1 - g, x2: box.x2 + g, y1: box.y1 - g, y2: box.y2 + g } : box;
        if (!opts.force && !this.fits(test, soft)) continue;
        box.text = true;
        this.boxes.push(box);
        this.bottom = Math.max(this.bottom, box.y2);
        this.svg += txt(c.x, c.y, content, { ...opts, anchor: c.anchor || opts.anchor || 'start', rotate: c.rotate ? -90 : 0 });
        return { ...c, box, w };
      }
      return null;
    };
    return take(true) || (this.soft && this.soft.length && !opts.force ? take(false) : null);
  }
}

// ---------------------------------------------------------------- SVG-Bausteine

export const ln = (x1, y1, x2, y2, color, { w = 1, dash = '', cls = '', cap = '', op = null } = {}) => `<line${cls ? ` class="${cls}"` : ''} x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}${cap ? ` stroke-linecap="${cap}"` : ''}${op !== null ? ` stroke-opacity="${op}"` : ''}/>`;
export const ptsText = (list) => list.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ');
export function pg(list, { fill = 'none', stroke = 'none', w = 1, op = null, dash = '', style = '', cls = '', sop = null } = {}) {
  if (!list || list.length < 3 || !list.every((p) => fin(p[0]) && fin(p[1]))) return '';
  return `<polygon${cls ? ` class="${cls}"` : ''} points="${ptsText(list)}" fill="${fill}"${op !== null ? ` fill-opacity="${op}"` : ''} stroke="${stroke}"${stroke !== 'none' ? ` stroke-width="${w}" stroke-linejoin="round"` : ''}${sop !== null ? ` stroke-opacity="${sop}"` : ''}${dash ? ` stroke-dasharray="${dash}"` : ''}${style ? ` style="${style}"` : ''}/>`;
}
export const pl = (list, color, { w = 1, dash = '', cls = '' } = {}) => `<polyline${cls ? ` class="${cls}"` : ''} points="${ptsText(list)}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
export const rectPts = (x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];

// Pfeil von (x1, y1) nach (x2, y2), Spitze am Ende
export function arrow(x1, y1, x2, y2, color, { w = 1.5, head = 6, dash = '' } = {}) {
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
export function arcSvg(cx, cy, r, v1, v2, color, { w = 1 } = {}) {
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
export function arcSpot(cx, cy, r, mid, size) {
  const c = Math.cos(mid);
  return { x: cx + r * Math.cos(mid), y: cy + r * Math.sin(mid) + size * 0.35, anchor: c > 0.35 ? 'start' : c < -0.35 ? 'end' : 'middle' };
}

// Masslinie waagrecht (ohne Zahl): Schrägstriche an beiden Enden, Hilfslinien optional
export function dimH(x1, x2, y, { color = null, ext = null } = {}) {
  const a = Math.min(x1, x2);
  const b = Math.max(x1, x2);
  let out = '';
  if (ext) ext.forEach(([x, y0]) => { if (Math.abs(y0 - y) > 2) out += extLine(x, y0, x, y + (y > y0 ? 3 : -3)); });
  if (b - a < 0.5) return out;
  return out + dimLine(a - 3, y, b + 3, y, { color }) + dimSlash(a, y, false, { k: 0.62, color }) + dimSlash(b, y, false, { k: 0.62, color });
}
// Masslinie senkrecht (ohne Zahl)
export function dimV(x, y1, y2, { color = null, ext = null } = {}) {
  const a = Math.min(y1, y2);
  const b = Math.max(y1, y2);
  let out = '';
  if (ext) ext.forEach(([x0, y]) => { if (Math.abs(x0 - x) > 2) out += extLine(x0, y, x + (x > x0 ? 3 : -3), y); });
  if (b - a < 0.5) return out;
  return out + dimLine(x, a - 3, x, b + 3, { color }) + dimSlash(x, a, true, { k: 0.62, color }) + dimSlash(x, b, true, { k: 0.62, color });
}
// Zahl an einer waagrechten Masslinie: darüber in der Mitte, sonst darunter, sonst seitlich daneben
export function dimHLabel(lab, x1, x2, y, content, { color = null, size = 9, below = false } = {}) {
  const a = Math.min(x1, x2);
  const b = Math.max(x1, x2);
  const m = (a + b) / 2;
  const at = (s) => {
    const over = { x: m, y: y - (s > 9.5 ? 6.2 : 5), anchor: 'middle' }; // der Index der grösseren Schrift stiesse sonst an die Linie
    const under = { x: m, y: y + s + 1.5, anchor: 'middle' };
    return [...(below ? [under, over] : [over, under]), { x: b + 6, y: y + s * 0.35, anchor: 'start' }, { x: a - 6, y: y + s * 0.35, anchor: 'end' }];
  };
  const style = { color: color || DIM_STYLE.text, cls: color ? '' : 'dim-text' };
  const big = readable(size);
  const low = lowFont(size);
  return lab.place(at(big), content, { ...style, size: big }) || (low < big ? lab.place(at(low), content, { ...style, size: low }) : null);
}
// Zahl an einer senkrechten Masslinie: gedreht längs der Linie, wenn sie hineinpasst, sonst aufrecht daneben
export function dimVLabel(lab, x, y1, y2, content, { color = null, size = 9, side = 'left' } = {}) {
  const a = Math.min(y1, y2);
  const b = Math.max(y1, y2);
  const m = (a + b) / 2;
  const style = { color: color || DIM_STYLE.text, cls: color ? '' : 'dim-text' };
  const place = (s) => {
  const w = richWidth(content, s);
  const cands = [];
  if (w + 6 <= b - a) {
    // gedreht in der Mitte, sonst weiter oben oder unten auf der Masslinie (eine Linie quer durch die Mitte, z. B. die
    // Sohle, verdrängte die Zahl sonst ganz von der Masslinie)
    const lo = a + w / 2 + 3;
    const hi = b - w / 2 - 3;
    [0, -10, 10, -20, 20, -32, 32].map((o) => m + o).filter((yy, i) => i === 0 || (yy >= lo && yy <= hi))
      // links: Das Kästchen der grösseren Schrift stiess mit festen 5 px an die gesperrte Masslinie, die Zahl fiel weg
      .forEach((yy) => cands.push({ x: side === 'left' ? x - 2.2 - s * 0.3 : x + s + 1, y: yy, anchor: 'middle', rotate: true }));
  }
  const up = { x: side === 'left' ? x - 4 : x + 4, y: m + s * 0.35, anchor: side === 'left' ? 'end' : 'start' };
  cands.push(up, { ...up, y: a - 4 }, { ...up, y: b + s + 2 }, { x, y: a - 5, anchor: 'middle' }, { x, y: b + s + 3, anchor: 'middle' });
  return lab.place(cands, content, { ...style, size: s });
  };
  const big = readable(size);
  const low = lowFont(size);
  return place(big) || (low < big ? place(low) : null);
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
// edge false: ohne Umriss (den zeichnet der Aufrufer mit soilEdge, wo er hingehört)
export function soilFill(points, soil, { op = 0.8, edge = true } = {}) {
  const n = clamp(Math.round(num(soil && soil.n, 1)), 1, 8);
  const hex = LAYER_HEX[n - 1];
  const style = `fill:var(--gb-layer-${n}, ${hex})`;
  if (!S) return edge ? pg(points, { fill: hex, style, op, stroke: P.layerLine, w: 0.6, sop: 0.4, cls: 'gb-layer' }) : pg(points, { fill: hex, style, op, cls: 'gb-layer-fill' });
  let out = S.paper ? pg(points, { fill: P.paper, cls: 'gb-soil-paper' }) : pg(points, { fill: hex, style, op: S.soilOp, cls: 'gb-soil-tint' });
  out += pg(points, { fill: soilPattern((soil && soil.kind) || 'sand', (soil && soil.variant) || 0), cls: 'gb-soil-sig' });
  if (edge) out += pg(points, { stroke: P.layerLine, w: 0.7, sop: 0.55, cls: 'gb-soil-edge' });
  return out;
}
// Boden ohne Angabe (grau)
export const restFill = (points) => (S
  ? pg(points, { fill: P.rest, stroke: P.guide, w: 0.6, cls: 'gb-soil-rest' })
  : pg(points, { fill: P.rest, stroke: P.guide, w: 0.6, cls: 'gb-plain' }));
// Beton: Fläche, in „Schraffur“ und „Tusche“ mit 45°-Schraffur
export const concreteFill = (points) => (S
  ? pg(points, { fill: P.concrete, stroke: P.concreteLine, w: r1(LINE_WEIGHTS.cut * 0.7), cls: 'gb-concrete' })
    + pg(points, { fill: lineHatch('beton', P.concreteLine, 5.5, 0.45, 45, 'gb-hatch-concrete'), cls: 'gb-concrete-hatch' })
  : pg(points, { fill: P.concrete, stroke: P.concreteLine, w: r1(LINE_WEIGHTS.cut * 0.6), cls: 'gb-concrete' }));
// Druckfläche: einfach als Farbfläche, sonst Umriss mit Schraffur (angle: 0 waagrecht = senkrecht zur Wand)
export function areaFill(points, color, { angle = 0, op = 0.22 } = {}) {
  if (!S) return pg(points, { fill: color, op, stroke: color, w: 1.2, cls: 'gb-area' });
  return (S.tint ? pg(points, { fill: color, op: S.tint, cls: 'gb-area gb-tint' }) : '')
    + pg(points, { fill: lineHatch(`h${angle}`, color, S.gap * 0.8, S.hatchW, angle), stroke: color, w: S.line * 0.8, cls: 'gb-hatched', style: `--gb-pf:${color}` });
}
// Wasser im Boden: in „Schraffur“ und „Tusche“ leicht getönt
export const waterTint = (points) => (S ? pg(points, { fill: P.water, op: S.waterTint, cls: 'gb-water-tint' }) : '');

// Gelände- bzw. Sohlenlinie; in „Schraffur“ und „Tusche“ mit Erdkamm darunter
export function terrain(x0, y0, x1, y1, { comb = true, w = r1(LINE_WEIGHTS.ground * 0.7) } = {}) {
  let out = ln(x0, y0, x1, y1, P.layerLine, { w, cls: 'gb-terrain' });
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (!S || !comb || !(len > 14)) return out;
  // Striche 45° gegen die Linie, ins Erdreich: sie drehen mit Böschung und geneigter Sohle (waagrecht: l-4,4)
  const [ax, ay, bx, by] = x1 < x0 ? [x1, y1, x0, y0] : [x0, y0, x1, y1];
  const ux = (bx - ax) / len;
  const uy = (by - ay) / len;
  const nx = -uy;
  const ny = ux;
  const tx = r1(4 * (nx - ux));
  const ty = r1(4 * (ny - uy));
  let d = '';
  for (let g = 6; g + 8 < len; g += 20) {
    for (const o of [0, 3.5, 7]) {
      const px = ax + ux * (g + o) + nx * 0.6;
      const py = ay + uy * (g + o) + ny * 0.6;
      d += `M${r1(px)},${r1(py)}l${tx},${ty}`;
    }
  }
  return out + `<path class="gb-terrain gb-comb" d="${d}" fill="none" stroke="${P.layerLine}" stroke-width="${S.sigW * 0.85}" stroke-linecap="round"/>`;
}

// Wasserspiegel-Zeichen ▽ mit zwei Strichen darunter
export function waterMark(x, y) {
  return pg([[x - 4.5, y - 7], [x + 4.5, y - 7], [x, y - 1]], { fill: 'none', stroke: P.water, w: 1 })
    + ln(x - 4, y + 2.5, x + 4, y + 2.5, P.water, { w: 0.9 }) + ln(x - 2.5, y + 5, x + 2.5, y + 5, P.water, { w: 0.9 });
}

// Auflast: Pfeilreihe von x1 bis x2 über y
export function loadArrows(x1, x2, y, { n = 0, len = 11 } = {}) {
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

// Bruchkante (Ausschnitt geht weiter): kleine Zickzacklinie
export const breakLine = (x1, x2, y) => pl([[x1, y], [x1 + (x2 - x1) * 0.42, y], [x1 + (x2 - x1) * 0.48, y - 3.5], [x1 + (x2 - x1) * 0.56, y + 3.5], [x1 + (x2 - x1) * 0.62, y], [x2, y]], P.muted, { w: 0.9 });

export function svgRoot(W, H, body, aria) {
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
export function soilBook(model) {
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
  const W = viewWidth(262);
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
    // Gleitlinie sperren: sie lief durch „β = …“ und „δ_p = …“ (Fable-Prüfung O4)
    lab.blockLine([a, b]);
  }
  body += concreteFill(wall.map(mir));
  const g0 = mir(Tp);
  const g1 = mir(G1);
  body += terrain(g0[0], g0[1], g1[0], g1[1]);
  // Wand und Gelände sind belegt
  const wb = wall.map(mir);
  lab.block(Math.min(...wb.map((p) => p[0])), yTop, Math.max(...wb.map((p) => p[0])), yb);
  lab.block(mir([xw, 0])[0], yb - 0.5, mir([xR, 0])[0], yb + 0.5); // Unterkante des Bodens: „δ_p = …“ stand auf ihr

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
      // weitere Plätze um den Pfeilanfang (die gesperrte Gleitlinie nahm passiv die ersten), zuletzt erzwungen
      angles.push({ text: `δ${sub} = ${ang(real.dl)}°`, must: true, cands: [arcSpot(Pm[0], Pm[1], 31, arc.mid, size), spot(tail[0] + 4, tail[1] + 16), spot(Pt[0] + 34, Pt[1] + 18),
        arcSpot(Pm[0], Pm[1], 44, arc.mid, size), spot(tail[0] + 4, tail[1] - 8), spot(tail[0] - 4, tail[1] - 8, 'end'), spot(tail[0] + 4, tail[1] + 30), spot(Pt[0] + 34, Pt[1] - 12),
        ...[5, 9, 14, 20, 28].map((up) => spot(Pt[0] + 6, Pt[1] - up))] }); // passiv: im Keil über der Wandnormale, neben der flachen Gleitlinie
    }
  }
  body += arrow(Tm[0], Tm[1], Pm[0], Pm[1], kc, { w: 1.8, head: 7 });
  // die geneigte Kraft heisst wie im Rechenweg E_a bzw. E_p (E_ah und E_ph sind ihre waagrechten Anteile)
  const eSym = atRest ? 'E_0' : passive ? 'E_p' : 'E_a';
  // α zwischen Senkrechter und Wandrückseite (oben an der Wand)
  // Ruhedruck: K₀ hängt nur von φ ab – keine Zeilen „α = 0°, β = 0°“, die nach Eingängen der Formel aussähen (Fable-Prüfung 06.12.2026)
  if (zero(real.a)) { if (!atRest) zeros.push(`α${sub} = 0°`); }
  else {
    const r = 30;
    body += ln(g0[0], g0[1], g0[0], g0[1] + r + 6, P.muted, { w: 0.8, dash: '3 2' });
    const arc = arcSvg(g0[0], g0[1], r, [0, 1], mv(dn), HL(), { w: 1.1 });
    body += arc.svg;
    angles.push({ text: `α${sub} = ${ang(real.a)}°`, must: true, cands: [arcSpot(g0[0], g0[1], r + 4, arc.mid, size), spot(Tp[0] - tw - 4, yTop + r + 4, 'end'), spot(xw - tw - 4, yTop + r + 18, 'end')] });
  }
  // β zwischen Waagrechter und Gelände
  if (zero(real.b)) { if (!atRest) zeros.push(`β${sub} = 0°`); }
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
  angles.forEach((a) => lab.put(a.cands, a.text, { size, color: HL(), weight: 600 }) || (a.must && lab.put(a.cands.slice(0, 1), a.text, { size, color: HL(), weight: 600, force: true })));
  // φ mit etwas Abstand zu den Winkeln (passiv standen „φ = …“ und „δ_p = …“ Kante an Kante, Fable-Prüfung O4)
  const phiText = `φ = ${ang(real.phi)}°`;
  const phiCands = [spot(xR - 5, yb - 8, 'end'), spot(xR - 5, yb - 24, 'end'), spot(xR - 5, yb - 40, 'end'), spot(xR - 5, yb - 56, 'end')];
  lab.put(phiCands, phiText, { size: size + 1, color: HL(), weight: 700, gap: 6 }) || lab.put(phiCands, phiText, { size: size + 1, color: HL(), weight: 700 });
  if (atRest) zeros.push(L('K_0 hängt nur von φ ab', 'K_0 depends on φ only'));
  zeros.forEach((z, i) => lab.put([spot(4, 12 + i * 12), spot(4, 12 + (i + zeros.length) * 12)], z, { size: 9, color: P.muted }));
  if (d.nr > 1) lab.put([spot(W - 4, 12, 'end'), spot(W - 4, H - 4, 'end'), spot(4, H - 4)], L(`Schicht ${d.nr}`, `layer ${d.nr}`), { size: 9, color: P.muted });

  const what = atRest
    ? L('Wand, Boden mit dem Reibungswinkel φ und die Ruhedruckkraft E₀ ohne Wandreibung', 'wall, soil with the friction angle φ and the at-rest force E₀ without wall friction')
    : passive
      ? L('Wand mit dem Erdkeil vor der Wand, Wandneigung α_p, Geländeneigung β_p, Wandreibung δ_p und Reibungswinkel φ; die Kraft E_p ist nach oben geneigt', 'wall with the soil wedge in front of it, wall inclination α_p, ground slope β_p, wall friction δ_p and friction angle φ; the force E_p is inclined upwards')
      : L('Wand mit dem Erdkeil hinter der Wand, Wandneigung α, Geländeneigung β, Wandreibung δ zwischen der Kraft E_a und der Wandnormale und Reibungswinkel φ', 'wall with the soil wedge behind it, wall inclination α, ground slope β, wall friction δ between the force E_a and the wall normal and friction angle φ');
  const values = atRest ? `φ = ${ang(real.phi)}°; ${L('K_0 hängt nur von φ ab', 'K_0 depends on φ only')}` : `φ = ${ang(real.phi)}°, α${sub} = ${ang(real.a)}°, β${sub} = ${ang(real.b)}°, δ${sub} = ${ang(real.dl)}°`;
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
  const W = viewWidth(278);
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
  const xWall = 66; // links davon die Tiefen: „z_ah2.1 = 3.04“ braucht in 11 px rund 60 px
  const s0 = xWall + 6;
  const s1 = 143;
  const ax = 151;
  const wD = 70;
  const mx = (x) => (passive ? W - x : x);
  const side = (a) => (passive ? (a === 'start' ? 'end' : a === 'end' ? 'start' : a) : a);
  const at = (x, y, anchor = 'start') => ({ x: mx(x), y, anchor: side(anchor) });
  const rect = (x1, ya, x2, yb) => rectPts(mx(x1), ya, mx(x2), yb);
  const fmt = fmtOf(d);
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
    if (used && p.pTop >= 0 && p.pBottom >= 0) {
      // Rechteck (kleinere Ordinate über die ganze Höhe) und Dreieck (Zuwachs) wie in der Rechnung
      const lo = Math.min(p.pTop, p.pBottom);
      const hi = Math.max(p.pTop, p.pBottom);
      if (lo > EPS) {
        body += skg('R', pg([[mx(axX), ya], [ex(lo), ya], [ex(lo), yb], [mx(axX), yb]], { stroke: kc, w: 1.6 }));
        if ((hi - lo) * sE > 1.5) body += ln(ex(lo), ya, ex(lo), yb, kc, { w: 0.8, dash: '2 2' });
      }
      if (hi - lo > EPS) body += skg('D', pg(p.pBottom >= p.pTop ? [[ex(lo), ya], [ex(hi), yb], [ex(lo), yb]] : [[ex(lo), ya], [ex(hi), ya], [ex(lo), yb]], { stroke: kc, w: 1.6 }));
    }
    // Zugzone (Netto-Ordinaten < 0): auf der anderen Seite der Achse, violett schraffiert
    if (gov === 'net' && fin(p.pTop) && fin(p.pBottom) && (p.pTop < 0 || p.pBottom < 0)) {
      const t = p.pTop;
      const b = p.pBottom;
      let zone;
      if (t < 0 && b < 0) zone = [[mx(axX), ya], [ex(t), ya], [ex(b), yb], [mx(axX), yb]];
      else if (t < 0) { const yc = ya + (-t / (b - t)) * (yb - ya); zone = [[mx(axX), ya], [ex(t), ya], [mx(axX), yc]]; }
      else { const yc = ya + (t / (t - b)) * (yb - ya); zone = [[mx(axX), yc], [ex(b), yb], [mx(axX), yb]]; }
      body += pg(zone, { fill: lineHatch('zug', P.cohesion, 4, 0.9, 45), stroke: P.cohesion, w: 1, cls: 'gb-area gb-area-cohesion', style: `--gb-pf:${P.cohesion}` });
      if (t < 0 && b > 0) {
        const yc = ya + (-t / (b - t)) * (yb - ya);
        // Druckbeginn: t_0 ab Oberkante, darunter h_Druck (Masskette neben der Achse, Prüfung E2)
        const xt = mx(axX - 9);
        body += skg('t0', ln(mx(s0), yc, mx(axX + 4), yc, P.cohesion, { w: 0.8, dash: '2 2' }) + dimV(xt, ya, yc, { color: P.cohesion }));
        labIn(lab, 't0', () => lab.put([at(axX - 13, (ya + yc) / 2 + 3, 'end'), at(s1 - 3, yc - 3, 'end'), at(s1 - 3, yc + size + 1, 'end')], `t_0 = ${fmt((-t / (b - t)) * (p.bottom - p.top))}`, { size: size - 0.5, color: P.cohesion }));
      }
      lab.put([at(axX - 4 + Math.min(t, b) * sE, (ya + yb) / 2 + 3, 'end'), at(axX - 4, ya - 3, 'end')], L('Zug', 'tension'), { size: size - 1, color: P.cohesion });
    }
    // Brutto als Linie, wenn nicht massgebend
    if (gov !== 'gross') body += skg('e', pl([[ex(p.eTop), ya], [ex(p.eBottom), yb]], kc, { w: 1, dash: '4 2' }));
    if (p.net && gov !== 'net') body += skg('net', pl([[ex(p.net.top), ya], [ex(p.net.bottom), yb]], P.cohesion, { w: 1.2, dash: '4 2' }));
    // Mindestlinie kräftiger als die Hilfslinien (Fable-Prüfung O2: punktiert ging sie neben der Bruttolinie unter)
    if (p.min && gov !== 'min') body += skg('min', pl([[ex(p.min.top), ya], [ex(p.min.bottom), yb]], P.muted, { w: 1.5, dash: '1.5 2' }));
    // Kohäsionsanteil e_c: Abstand zwischen Brutto- und Netto-Ordinate unten
    if (p.net && Math.abs(p.eBottom - p.net.bottom) * sE > 2) body += skg('ec', ln(ex(p.net.bottom), yb, ex(p.eBottom), yb, P.cohesion, { w: 2.6 }));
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
    const qSym = passive ? L('p_{Sohle}', 'p_{exc}') : 'q';
    lab.block(Math.min(mx(s0 + 4), mx(s1 - 4)), y0 - 14, Math.max(mx(s0 + 4), mx(s1 - 4)), y0);
    lab.put([at(xWall - 3, y0 - 12, 'end'), at(s0, y0 - 17)], `${qSym} = ${ang(d.q)}`, { size: size - 0.5, color: P.load });
  }
  // Grundwasser im Ausschnitt
  if (fin(d.gws)) {
    const yw = yAt(d.gws);
    if (yw !== null && yw > y0 + 0.5 && yw < yEnd - 0.5) {
      body += ln(mx(s0), yw, mx(s1), yw, P.water, { w: 1.1, dash: '5 3' });
      over += waterMark(mx(s1 - 6), yw);
      lab.block(mx(s1 - 11), yw - 8, mx(s1 - 1), yw + 6);
    }
  }

  // Zahlen: σ_v oben und unten im Boden, e an der Druckfläche, Tiefen links
  const sx = mx((s0 + s1) / 2 - 5);
  const svOpts = { size, color: P.ink, weight: 600 };
  body += skg('sv', ln(sx - 7, ya, sx + 7, ya, P.ink, { w: 1.4 }) + ln(sx - 7, yb, sx + 7, yb, P.ink, { w: 1.4 }));
  labIn(lab, 'sv', () => {
    const sx2 = sx + (passive ? -4 : 4);
    // dreistellig ist σ_v halbfett so breit wie der Boden: dann mager, statt zu fehlen (aus ihm entsteht e)
    const both = (ys, text) => {
      const cands = ys.flatMap((y) => [{ x: sx, y, anchor: 'middle' }, { x: sx2, y, anchor: 'middle' }]);
      return lab.put(cands, text, svOpts) || lab.put(cands, text, { ...svOpts, weight: 0 });
    };
    both([ya + size + 2, ya - 3, ya + size + 10], `σ_v = ${fmt(p.sv)}`); // zuletzt unter dem Zeichen des Wasserspiegels
    both([yb - 4, yb + size + 1, yb - 13], `σ_v = ${fmt(p.svB)}`);
  });
  if (sE) {
    const top = gov === 'gross' ? p.eTop : p.pTop;
    const bot = gov === 'gross' ? p.eBottom : p.pBottom;
    const eOpts = { size, color: kc, weight: 700 };
    // Linien, die nicht massgebend sind (brutto, netto, min), liegen schräg über der Fläche: kleine Sperrfelder entlang
    // der Linie, damit Zahlen und „E = …“ nicht auf ihr stehen (Fable-Prüfung O2/O4)
    const along = (t, b) => {
      if (!(fin(t) && fin(b))) return;
      const n = Math.max(2, Math.ceil(Math.hypot(ex(b) - ex(t), yb - ya) / 6));
      for (let k = 0; k <= n; k++) {
        const f = k / n;
        const x = ex(t + (b - t) * f);
        const y = ya + (yb - ya) * f;
        lab.block(x - 1.5, y - 1.5, x + 1.5, y + 1.5);
      }
    };
    if (gov !== 'gross') along(p.eTop, p.eBottom);
    if (p.net && gov !== 'net') along(p.net.top, p.net.bottom);
    if (p.min && gov !== 'min') along(p.min.top, p.min.bottom);
    const govId = gov === 'gross' ? 'e' : gov;
    // Resultierende der Teilschicht in ihrer Tiefe (das Ergebnis des Schritts, Prüfung E1)
    const yE = fin(p.z) && p.E > EPS ? yAt(p.z) : null;
    if (yE !== null) {
      const xa = axX + Math.max(0, Math.max(top, bot)) * sE;
      body += skg('E', arrow(mx(Math.min(xa + 22, ax + wD + 10)), yE, mx(axX + 1), yE, kc, { w: 1.8, head: 6 }));
      lab.block(Math.min(mx(axX), mx(xa + 22)), yE - 2.5, Math.max(mx(axX), mx(xa + 22)), yE + 2.5);
    }
    labIn(lab, govId, () => {
      // rechts neben dem Punkt, darüber/darunter, links davon in der Fläche, zuletzt am rechten Rand
      lab.put([at(axX + Math.max(0, top) * sE + 3, ya + size + 1), at(axX + Math.max(0, top) * sE + 3, ya - 3), at(axX + Math.max(0, top) * sE - 3, ya + size + 1, 'end'), at(ax + wD + 4, ya + size + 1)], fmt(top), eOpts);
      lab.put([at(axX + Math.max(0, bot) * sE + 3, yb - 2), at(axX + Math.max(0, bot) * sE + 3, yb + size + 1), at(axX + Math.max(0, bot) * sE - 3, yb - 2, 'end'), at(ax + wD + 4, yb - 2)], fmt(bot), eOpts);
    });
    // Marke „netto“/„min“ in der Fläche (Fable-Prüfung O2: am Rand stiess sie an die Zahlen); erst danach die Plätze am Rand
    const govTag = () => {
      if (gov === 'gross') return;
      const tag = gov === 'net' ? L('netto', 'net') : 'min';
      const tagColor = kc; // die Farbe ihrer Druckfläche; violett ist nur der Anteil der Kohäsion
      const wMid = Math.max(0, (top + bot) / 2) * sE;
      const yE2 = yE !== null ? yE : (ya + yb) / 2;
      const ys = [(ya + yE2) / 2, (yE2 + yb) / 2, (ya + yb) / 2];
      const tall = (yy) => yy + 3 - (size - 1) * 0.75 > ya && yy + 3 < yb; // sonst läge die Schrift auf den Kanten der Schicht
      const inArea = wMid > richWidth(tag, size - 1) + 8 ? ys.map((yy) => at(axX + wMid / 2, yy + 3, 'middle')) : [];
      // schmale Fläche: am linken Rand der Fläche beginnend (die Schrift darf über die schräge Kante hinaus)
      const atAxis = ys.map((yy) => at(axX + 3, yy + 3));
      // dünne Schicht: über oder unter der Schicht neben der Achse bzw. am rechten Rand
      // schmale Fläche: zuerst frei rechts neben der Kante oder über der Schicht (stand auf Kante und Schraffur)
      // („netto“ vorher am rechten Rand: Über der Schicht stünde es vor der Zahl der Nachbarschicht, „netto 16.04“)
      const aside = gov === 'net' ? [at(ax + wD + 4, (ya + yb) / 2 + 3)] : [];
      const beside = [...ys.map((yy) => at(axX + Math.max(top, bot, 0) * sE + 4, yy + 3)).filter((c) => tall(c.y - 3)), ...aside, at(axX + 3, ya - 3)];
      const inside = [...inArea, ...atAxis];
      // neben der Fläche zuerst: In ihr liefen Schraffur und Teilungslinie durch das Wort
      lab.put([...beside, ...inArea.filter((c) => tall(c.y - 3)), ...atAxis.filter((c) => tall(c.y - 3)), at(axX + Math.max(0, bot) * sE + 3, yb + size + 1), at(ax + wD + 4, (ya + yb) / 2 + 3), at(axX + 3, ya - 3), at(axX + 3, yb + size + 1),
        at(ax + wD + 4, ya - 3), at(ax + wD + 4, yb + size + 1), ...inside], tag, { size: size - 1, color: tagColor });
    };
    if (yE !== null) {
      // über dem Pfeil mit Abstand zu seinem gesperrten Streifen (yE ± 2.5): bei yE − 4 stiess die Schrift an und fiel weg
      // (Fable-Prüfung 06.12.2026: „E = …“ fehlte in dünnen Schichten); weitere Plätze hinter dem Pfeilende und eine Zeile höher
      const tail = Math.min(axX + Math.max(0, Math.max(top, bot)) * sE + 22, ax + wD + 10);
      // ganz rechts am Rand: „E_ah2.1 = …“ ist breiter als „E = …“ und stiess sonst an die schrägen Hilfslinien
      const eOut = [at(ax + wD + 14, yE - 6, 'end'), at(ax + wD + 14, yE + size + 2, 'end'), at(W - 4, yE - 6, 'end'), at(W - 4, yE + size + 2, 'end'),
        at(tail + 3, yE + size * 0.35), at(ax + wD + 14, yE - 6 - size, 'end'), at(W - 4, yE - 8 - size, 'end'), at(W - 4, yE + 2 * size + 6, 'end')];
      const eIn = [at(axX + 4, yE - 6), at(axX + 4, yE + size + 2), at(axX + 4, yE - 6 - size)]; // auf der Schraffur: erst, wenn aussen nichts frei ist
      const eCands = [...eOut, ...eIn];
      // das Ergebnis des Schritts fehlt nie: ohne freien Platz an der ersten Stelle (auch über einer Hilfslinie)
      const eText = `E_{${p.tag}} = ${fmt(p.E)}`;
      const eStyle = { size, color: kc, weight: 700 };
      labIn(lab, 'E', () => {
        // zuerst ein Platz, der auch die Kanten der Druckfigur frei lässt; am Handy steht die Zahl sonst unter dem Namen,
        // beides rechts vom Pfeil (Prüfrunde 19.12.2026: „E_ah2 = 55.36“ lag quer über Rand- und Strichlinie)
        const before = lab.boxes.length;
        along(top, bot);
        if (Math.min(top, bot) > 0) lab.block(ex(Math.min(top, bot)) - 1, ya, ex(Math.min(top, bot)) + 1, yb);
        const edges = lab.boxes.splice(before);
        lab.boxes.unshift(...edges);
        const free = lab.put(eOut, eText, eStyle) || lab.stack([at(tail + 3, yE - 2), at(W - 4, yE - 2, 'end'), at(W - 4, yE - 5, 'end')], [`E_{${p.tag}}`, `= ${fmt(p.E)}`], eStyle) || lab.put(eIn, eText, eStyle)
          || lab.stack([at(axX + 4, yE + size + 2), at(axX + 4, yE - 8 - size)], [`E_{${p.tag}}`, `= ${fmt(p.E)}`], eStyle) // zweizeilig links der Teilungslinie
          // dünne Schicht: unter der Druckfläche statt auf ihrer Teilungslinie (Abnahme 24.12.2026: „E_ah2 = 25.10“)
          || lab.put([size + 4, size + 9, 2 * size + 8].flatMap((dy) => [at(axX + 4, yb + dy), at(ax + wD + 14, yb + dy, 'end')]), eText, eStyle);
        lab.boxes.splice(0, edges.length);
        return free || lab.put(eCands, eText, eStyle) || lab.put(eCands.slice(0, 1), eText, { ...eStyle, force: true });
      });
      // Tiefe der Resultierenden: Marke an der Wand
      body += skg('z', ln(mx(xWall - 5), yE, mx(axX), yE, kc, { w: 0.8, dash: '3 2' }));
      // lange Zeiger in Serifenschrift („z_ah2.1 = 10.74“) sind halbfett breiter als die Spalte links der Wand: dann mager,
      // sonst im Boden über der eigenen Linie – die Schrift wird dafür nicht kleiner
      const zText = `z_{${p.tag}} = ${fmt(p.z)}`;
      const zLeft = [at(xWall - 3, yE + 3.5, 'end'), at(xWall - 3, yE - 5, 'end'), at(xWall - 3, yE + 13, 'end')];
      const zFont = { size: SKETCH_MIN_FONT, color: kc };
      labIn(lab, 'z', () => lab.place(zLeft, zText, { ...zFont, weight: 600 }) || lab.place(zLeft, zText, zFont)
        || lab.place([at(s0 + 3, yE - 4), at(s0 + 3, yE + 12)], zText, { ...zFont, weight: 600 }) || lab.put(zLeft, zText, { ...zFont, size: 8.5 }));
    }
    govTag();
    // an einer Schichtgrenze: der Wert der Teilschicht darüber (Sprung)
    if (cur > 0 && fin(parts[cur - 1].pBottom) && Math.abs(parts[cur - 1].pBottom - (gov === 'gross' ? p.eTop : p.pTop)) > 0.005) {
      const v = parts[cur - 1].pBottom;
      lab.put([at(axX + Math.max(0, v) * sE + 3, ya - 3), at(ax + wD + 4, ya - 3)], fmt(v), { size: size - 1, color: P.muted });
    }
    lab.put([at(axX + 3, y0 - 8), at(axX + 3, y0 - 20)], 'e [kN/m²]', { size: 8.5, color: P.muted });
    // Linien, die nicht massgebend sind (brutto, netto, min): ihre Ordinaten erst beim Darüberfahren (.sk-detail), zuletzt
    // gesetzt – sie nehmen den Ergebnissen keinen Platz (Fable-Prüfung O2)
    const ghost = [];
    if (gov !== 'gross') ghost.push(['e', p.eTop, p.eBottom, kc]);
    if (p.net && gov !== 'net') ghost.push(['net', p.net.top, p.net.bottom, P.cohesion]);
    if (p.min && gov !== 'min') ghost.push(['min', p.min.top, p.min.bottom, P.ink]);
    // je Linie nur gegen die sichtbaren Beschriftungen prüfen: es ist immer nur eine dieser Gruppen eingeblendet
    const keep = lab.boxes.length;
    for (const [id, t, b, color] of ghost) {
      lab.boxes.length = keep;
      labIn(lab, id, () => {
        const o = { size: size - 1, color, weight: 600 };
        const xt = axX + Math.max(0, t) * sE;
        const xb = axX + Math.max(0, b) * sE;
        lab.put([at(xt + 3, ya + size), at(xt + 3, ya - 3), at(xt - 3, ya - 3, 'end'), at(xt - 3, ya + size, 'end'), at(ax + wD + 4, ya + size), at(ax + wD + 4, ya - 3), at(xt + 3, ya - 5 - size), at(W - 4, ya - 5 - size, 'end')], fmt(t), o);
        lab.put([at(xb + 3, yb - 3), at(xb + 3, yb + size), at(xb - 3, yb + size, 'end'), at(xb - 3, yb - 3, 'end'), at(ax + wD + 4, yb - 3), at(ax + wD + 4, yb + size), at(xb + 3, yb + 2 * size + 2), at(W - 4, yb + 2 * size + 2, 'end')], fmt(b), o);
      }, true);
    }
    lab.boxes.length = keep;
  }
  lab.put([at(xWall - 3, ya + 3, 'end'), at(xWall - 3, ya + 13, 'end')], `z = ${fmt(p.top)}`, { size: 8.5, color: P.muted });
  lab.put([at(xWall - 3, yb + 3, 'end'), at(xWall - 3, yb - 7, 'end'), at(xWall - 3, yb + 13, 'end')], `z = ${fmt(p.bottom)}`, { size: 8.5, color: P.muted });

  const what = passive
    ? L('Erdwiderstand dieser Schicht: senkrechte Spannung σ_v oben und unten, daraus die Ordinaten e = K_ph · σ_v und die Druckfläche', 'passive resistance of this layer: vertical stress σ_v at the top and bottom, the ordinates e = K_ph · σ_v and the pressure area')
    : L('Erddruck dieser Schicht: senkrechte Spannung σ_v oben und unten, daraus die Ordinaten e = K · σ_v und die Druckfläche; an der Schichtgrenze springt e, σ_v nicht', 'earth pressure of this layer: vertical stress σ_v at the top and bottom, the ordinates e = K · σ_v and the pressure area; at the layer boundary e jumps, σ_v does not');
  const used = gov === 'net' ? (passive ? L(', massgebend mit Kohäsion (dazugezählt)', ', governing: with cohesion (added)') : L(', massgebend netto (Kohäsion abgezogen)', ', governing: net (cohesion deducted)')) : gov === 'min' ? L(', massgebend der Mindesterddruck', ', governing: minimum earth pressure') : '';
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
  const W = viewWidth(278);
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
  const fmt = fmtOf(d);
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
    if (poly) body += skg(`E${p.id}`, areaFill(poly, kc, { angle: 0, op: 0.18 }));
    // Kontur sperren (ohne die Kante an der Achse): „E = …“ stand sonst auf der schrägen Linie (Fable-Prüfung O4)
    if (poly) lab.blockLine(poly.filter((pt) => Math.abs(pt[0] - mx(ax)) > 0.5));
  });
  // Grenzen der Teilschichten in der Druckfläche
  parts.slice(1).forEach((p) => { body += ln(mx(ax), Y(p.top), ex(Math.max(num(p.pTop), 0)) , Y(p.top), P.guide, { w: 0.8 }); });
  body += ln(mx(ax), Y(zTopSoil) - 6, mx(ax), yEnd + 4, P.ink, { w: 1 });
  lab.block(mx(ax) - 1, Y(zTopSoil) - 6, mx(ax) + 1, yEnd + 4);
  // Lage der Teilkräfte: kleine Punkte auf der Achse
  parts.forEach((p) => {
    // Teilkraft in ihrer Tiefe: dünner Pfeil (Momentensatz Σ E_i · z_i, Prüfung E6)
    if (p.E > EPS && fin(p.z) && parts.length > 1) body += skg(`E${p.id}`, arrow(mx(ax + 20), Y(p.z), mx(ax + 1), Y(p.z), kc, { w: 1, head: 4 }));
  });
  // Resultierende auf Höhe z, auf die Wand
  const yz = Y(d.z);
  const xTip = mx(ax + 1);
  const xTail = mx(ax + wD + 30);
  body += ln(mx(s0), yz, mx(ax), yz, kc, { w: 0.9, dash: '3 2' });
  body += skg('E', arrow(xTail, yz, xTip, yz, kc, { w: 2, head: 7 }));
  lab.block(Math.min(xTip, xTail), yz - 3, Math.max(xTip, xTail), yz + 3);
  // Mass z ab OK Gelände (aktiv) bis zur Resultierenden
  const xd = mx(W - 10);
  body += skg('z', dimV(xd, Y(0), yz, { color: kc, ext: [[mx(xWall), Y(0)], [xTail, yz]] }));
  lab.block(xd - 2, Y(0), xd + 2, yz);
  if (cut) {
    // Bruchstriche im gestauchten Abschnitt (Mass und Wand)
    const yc = Y(zTopSoil / 2);
    [xd, mx((xWall + s0) / 2)].forEach((x) => { body += ln(x - 5, yc + 1, x + 5, yc - 3, P.muted, { w: 1 }) + ln(x - 5, yc + 4, x + 5, yc, P.muted, { w: 1 }); });
  }
  const sym = passive ? 'ph' : d.kind === 'atRest' ? '0h' : 'ah';
  const eText = `E_{${sym}} = ${nf(d.E, dd)} kN/m`;
  // rechts neben der Kontur in der Höhe der Resultierenden, sonst über/unter dem Pfeil; fehlt nie (zuletzt erzwungen)
  // zuerst ganz neben der Druckfigur: Die schräge Kante lief sonst durch „E = …“
  const widest = (y1, y2) => Math.max(0, ...parts.flatMap((p) => {
    const [ya, yb] = [Y(p.top), Y(p.bottom)];
    if (yb <= y1 || ya >= y2 || !(yb > ya)) return [];
    const press = (y) => num(p.pTop) + (num(p.pBottom) - num(p.pTop)) * clamp((y - ya) / (yb - ya), 0, 1);
    return [press(Math.max(y1, ya)), press(Math.min(y2, yb))];
  })) * sE;
  const eCands = [at(ax + widest(yz - 6 - size, yz) + 5, yz - 5), at(ax + widest(yz, yz + size + 5) + 5, yz + size + 3), at(ax + wD + 30, yz - 5, 'end'), at(ax + wD + 30, yz + size + 3, 'end'), at(ax + 6, yz - 5), at(ax + 6, yz + size + 3),
    at(W - 4, yz - 5, 'end'), at(W - 4, yz + size + 3, 'end'), at(ax + 6, yz - 5 - size - 2), at(ax + 6, yz + 2 * size + 5)];
  labIn(lab, 'E', () => lab.put(eCands, eText, { size, color: kc, weight: 700 }) || lab.put(eCands.slice(0, 1), eText, { size, color: kc, weight: 700, force: true }));
  const zText = `z_{${sym}} = ${fmt(d.z)}`;
  labIn(lab, 'z', () => {
    const zl = dimVLabel(lab, xd, Y(0), yz, zText, { color: kc, size: size - 0.5, side: passive ? 'right' : 'left' });
    if (!zl) lab.put([at(W - 14, yz + size + 3, 'end'), at(W - 14, Y(0) - 4, 'end')], zText, { size: size - 0.5, color: kc });
  });
  // nur beim Hervorheben einer Teilkraft: ihr Wert und ihre Tiefe
  if (parts.length > 1) parts.forEach((p) => {
    if (!(p.E > EPS) || !fin(p.z)) return;
    // zuerst rechts neben der Druckfläche im Freien (auf der Schraffur der eigenen, hervorgehobenen Fläche liefen die
    // Linien durch die Schrift), sonst in der Fläche beim Pfeil
    const eAt = num(p.pTop) + (num(p.pBottom) - num(p.pTop)) * clamp((p.z - p.top) / Math.max(p.bottom - p.top, EPS), 0, 1);
    const xOut = ax + Math.max(0, eAt, num(p.pBottom)) * sE + 6;
    labIn(lab, `E${p.id}`, () => lab.put([at(xOut, Y(p.z) + 3), at(xOut, Y(p.z) - 5), at(xOut, Y(p.z) + 12), at(ax + 23, Y(p.z) + 3), at(ax + 23, Y(p.z) - 5), at(ax + 23, Y(p.z) + 12)], `${fmt(p.E)}, z = ${fmt(p.z)}`, { size: 8.5, color: kc }), 'E');
  });
  lab.put([at(ax + 3, Y(zTopSoil) - 9), at(ax + 3, y0 - 12)], 'e [kN/m²]', { size: 8.5, color: P.muted });
  if (passive && zTopSoil > EPS) lab.put([at(s0 + 2, Y(zTopSoil) - 4), at(s0 + 2, Y(0) + 10)], `H = ${fmt(zTopSoil)}`, { size: 8.5, color: P.muted });

  const title = passive ? L('Erdwiderstand gesamt', 'total passive resistance') : d.kind === 'atRest' ? L('Ruhedruck gesamt', 'total at-rest pressure') : L('Erddruck gesamt', 'total earth pressure');
  const aria = `${L('Skizze', 'Sketch')}: ${title}: ${L('Druckfläche aller Schichten und die Resultierende', 'pressure area of all layers and the resultant')} E_${sym} = ${nf(d.E, dd)} kN/m ${L('in der Tiefe', 'at the depth')} z_${sym} = ${fmt(d.z)} m ${L('unter OK Gelände', 'below ground level')} (${parts.length} ${parts.length === 1 ? L('Teilschicht', 'part') : L('Teilschichten', 'parts')}).`;
  return svgRoot(W, Math.max(yEnd + 12, lab.bottom + 3), body + lab.svg, aria);
}

// Nummer einer Teilschicht wie in den Erddruck-Schritten: „1“, mit Teilung „1.2“ (piece ist schon 1-basiert). Eine
// Stelle für Lösungsweg (solution-wall.js: Erdlast-Tabelle, Zeichen der Druckanteile) und Skizzen.
export const pieceNr = (p) => (p && p.piece > 0 ? `${p.nr}.${p.piece}` : `${p ? p.nr : ''}`);

// ---------------------------------------------------------------- Verknüpfung Rechnung ↔ Skizze (Entscheid 9, 06.12.2026)

// Teil der Skizze, der zu einer Zeile der Rechnung gehört (dieselbe Id wie data-sk an der Zeile). detail: Zusatzangabe,
// die nur beim Hervorheben erscheint (CSS/Verhalten: app.js, css/solution-sketch.css)
// detail als Text: Name des Satzes gemeinsam gesetzter Zusatzangaben (siehe skD)
export const skg = (id, body, detail = false) => (body ? `<g${detail ? ' class="sk-detail"' : ''} data-sk="${id}"${typeof detail === 'string' ? ` data-sk-set="${detail}"` : ''}>${body}</g>` : '');
// Beschriftungen, die fn über lab.put setzt, in die Gruppe id legen
export function labIn(lab, id, fn, detail = false) {
  const at = lab.svg.length;
  const result = fn();
  const piece = lab.svg.slice(at);
  if (piece) lab.svg = lab.svg.slice(0, at) + skg(id, piece, detail);
  return result;
}
const fmtOf = (d, digits = 2) => (typeof d.fmt === 'function' ? (v) => minus(d.fmt(v)) : (v) => nf(v, digits));

// ---------------------------------------------------------------- Erddruck: Wasserdruck, Krafteck, Nachweis

// Wasserdruck: Dreieck vom GWS bis zur Sohle (w = γ_w · h_w), mit Einbindung darunter das Rechteck (netto)
// d: { ep, model, decimals, fmt }
function waterSketch(d) {
  const wa = d.ep && d.ep.water;
  if (!wa || !Array.isArray(wa.parts) || !wa.parts.length || !fin(wa.E) || !(wa.E > EPS) || !fin(wa.z)) return '';
  const fmt = fmtOf(d);
  const dd = fin(d.decimals) ? d.decimals : 2;
  const H = num(d.ep.H);
  const gws = num(wa.gws);
  const parts = wa.parts.filter((p) => fin(p.top) && fin(p.bottom) && p.bottom > p.top);
  if (!parts.length) return '';
  const zBot = Math.max(H, ...parts.map((p) => p.bottom));
  // Stützmauer mit geneigter Sohle: unter der Spornspitze der volle Wasserdruck von hinten (below), vorn kein Boden
  const below = parts.find((p) => p.below) || null;
  const net = parts.filter((p) => !p.below);
  const zNet = Math.max(H, ...net.map((p) => p.bottom));
  const embedded = net.some((p) => p.top >= H - EPS);
  const withTri = num(wa.hw) > EPS;
  const W = viewWidth(272);
  const y0 = 22;
  const s = 142 / Math.max(zBot, EPS);
  const Y = (z) => y0 + z * s;
  const xWall = 64;
  const s0 = xWall + 6;
  const s1 = 122; // schmaler Boden: rechts der Druckfläche bleibt Platz für „W = … kN/m“ (Fable-Prüfung O4)
  const ax = 132;
  const wD = 62;
  const size = 9.5;
  const wMax = Math.max(EPS, ...parts.map((p) => Math.max(num(p.eTop), num(p.eBottom))));
  const ex = (e) => ax + (Math.max(0, e) / wMax) * wD;
  const lab = new Labels(W);
  const book = soilBook(d.model);
  // jede Schicht mit ihrer Signatur und Grenze, wie in den Skizzen davor; ohne Schichten ein Band
  const soils = (side, x0, x1, top, bottom) => {
    const bands = [];
    for (const p of (side && Array.isArray(side.parts) ? side.parts : []).filter((q) => fin(q.top) && fin(q.bottom) && q.bottom > top + EPS && q.top < bottom - EPS)) {
      const last = bands[bands.length - 1];
      if (last && last.id === p.layerId) last.bottom = p.bottom;
      else bands.push({ id: p.layerId, bottom: p.bottom, soil: book(p.layerId, p) });
    }
    if (!bands.length) bands.push({ soil: { n: 1, kind: 'sand', variant: 0 } });
    bands[bands.length - 1].bottom = bottom;
    let z = top;
    return bands.map((b) => { const out = soilFill(rectPts(x0, Y(z), x1, Y(Math.min(b.bottom, bottom))), b.soil, { op: 0.7 }); z = Math.min(b.bottom, bottom); return out; }).join('');
  };
  const back = d.ep.atRest && Array.isArray(d.ep.atRest.parts) && d.ep.atRest.parts.length && !(d.ep.active && Array.isArray(d.ep.active.parts) && d.ep.active.parts.length) ? d.ep.atRest : d.ep.active;
  let body = soils(back, s0, s1, 0, zBot);
  body += pg(rectPts(s0, Y(gws), s1, Y(zBot)), { fill: P.water, op: 0.16 });
  if (embedded) {
    body += soils(d.ep.passive, xWall - 30, xWall, H, zNet) + pg(rectPts(xWall - 30, Y(H), xWall, Y(zNet)), { fill: P.water, op: 0.16 });
    body += terrain(xWall - 30, Y(H), xWall, Y(H), { comb: false });
  }
  body += concreteFill(rectPts(xWall, Y(0) - 4, s0, Y(zBot)));
  lab.block(xWall, Y(0) - 4, s0, Y(zBot));
  body += terrain(s0, Y(0), s1 + 4, Y(0));
  body += ln(s0, Y(gws), ax + wD + 8, Y(gws), P.water, { w: 1.1, dash: '5 3' }) + waterMark(s1 - 10, Y(gws));
  lab.block(s1 - 15, Y(gws) - 8, s1 - 5, Y(gws) + 6);
  // Druckflächen
  const single = parts.length === 1;
  parts.forEach((p, i) => {
    const id = single ? 'W' : `W${i + 1}`;
    const poly = [[ax, Y(p.top)], [ex(p.eTop), Y(p.top)], [ex(p.eBottom), Y(p.bottom)], [ax, Y(p.bottom)]];
    let piece = areaFill(poly, P.water, { angle: 0, op: 0.2 });
    if (!single && fin(p.z) && p.E > EPS) piece += arrow(ax + wD * 0.55, Y(p.z), ax + 1, Y(p.z), P.water, { w: 1.1, head: 5 });
    body += skg(id, piece);
    // schräge Kante sperren: „W = …“ stand auf ihr (Fable-Prüfung O4)
    lab.blockLine([[ex(p.eTop), Y(p.top)], [ex(p.eBottom), Y(p.bottom)]]);
  });
  body += ln(ax, Y(0) - 6, ax, Y(zBot) + 4, P.ink, { w: 1 });
  lab.block(ax - 1, Y(0) - 6, ax + 1, Y(zBot) + 4);
  // h_w links der Wand, w an der Sohle
  const xh = xWall - (embedded ? 40 : 14);
  const wVal = num(wa.gammaW, 10) * num(wa.hw);
  if (withTri) {
    body += skg('hw', dimV(xh, Y(gws), Y(H), { color: P.water, ext: [[xWall, Y(gws)], [xWall, Y(H)]] }));
    lab.block(xh - 2, Y(gws), xh + 2, Y(H));
    labIn(lab, 'hw', () => dimVLabel(lab, xh, Y(gws), Y(H), `h_w = ${fmt(wa.hw)}`, { color: P.water, size, side: 'left' })
      || lab.put([{ x: 2, y: Y(gws) - 6 }, { x: 2, y: Y(gws) - 18 }], `h_w = ${fmt(wa.hw)}`, { color: P.water, size }));
    body += skg('w', ln(ax, Y(H), ex(wVal), Y(H), P.water, { w: 2.2 }));
  }
  // Resultierende W in ihrer Tiefe
  const yz = Y(wa.z);
  const xTail = ax + wD + 34;
  body += skg('W', arrow(xTail, yz, ax + 1, yz, P.water, { w: 2, head: 7 }));
  lab.block(ax, yz - 3, xTail, yz + 3);
  const wText = `W = ${nf(wa.E, dd)} kN/m`;
  const xd = W - 10;
  lab.block(xd - 1.5, Y(0), xd + 1.5, yz);
  // zuerst rechts der Druckfläche: Mit dem Ende am Pfeil lag „W =“ auf der Schraffur
  const wCands = [{ x: xd - 4, y: yz - 5, anchor: 'end' }, { x: xTail, y: yz - 5, anchor: 'end' }, { x: xTail, y: yz + size + 3, anchor: 'end' }, { x: W - 4, y: yz + size + 3, anchor: 'end' },
    { x: ax + 4, y: yz - 5 }, { x: ax + 4, y: yz + size + 3 }];
  labIn(lab, 'W', () => lab.put(wCands, wText, { size, color: P.water, weight: 700 }) || lab.put(wCands.slice(0, 1), wText, { size, color: P.water, weight: 700, force: true }));
  if (withTri) labIn(lab, 'w', () => lab.put([{ x: ex(wVal) + 3, y: Y(H) + (embedded ? -3 : size + 1) }, { x: ex(wVal) + 3, y: Y(H) - 3 }, { x: ax + 3, y: Y(H) + size + 1 }], `w = ${fmt(wVal)}`, { size, color: P.water, weight: 600 }));
  if (below) lab.put([{ x: xWall - 3, y: Y(below.bottom) - 2, anchor: 'end' }, { x: xWall - 3, y: Y((below.top + below.bottom) / 2) + 3, anchor: 'end' }, { x: 2, y: Y(zBot) + size + 4 }, { x: 2, y: Y(zBot) + 2 * size + 8 }], L('voll von hinten', 'full from behind'), { size: 8.5, color: P.muted });
  // Tiefe z_w der Resultierenden ab OK Gelände (Ergebnis des Schritts)
  body += skg('W', dimV(xd, Y(0), yz, { color: P.water, ext: [[s1 + 4, Y(0)], [xTail, yz]] }));
  labIn(lab, 'W', () => dimVLabel(lab, xd, Y(0), yz, `z_w = ${fmt(wa.z)}`, { color: P.water, size: size - 0.5, side: 'left' }));
  lab.put([{ x: ax + 3, y: Y(0) - 9 }], 'w [kN/m²]', { size: 8.5, color: P.muted });
  lab.put([{ x: s0 + 3, y: Y(gws) - 4 }, { x: s0 + 3, y: Y(gws) + size + 1 }], `z_{${L('GWS', 'GWL')}} = ${fmt(gws)}`, { size: 8.5, color: P.water });
  if (embedded) lab.put([{ x: xWall - 3, y: Y(zBot) + size + 2, anchor: 'end' }, { x: xWall - 3, y: Y(H) - 4, anchor: 'end' }], L('Wasser beidseits: netto w', 'water on both sides: net w'), { size: 8.5, color: P.muted });
  const aria = `${L('Skizze zum Wasserdruck', 'Sketch of the water pressure')}: ${withTri ? L('Dreieck vom Grundwasserspiegel bis zur Tiefe H', 'triangle from the groundwater level down to the depth H') : L('kein Wasser über der Tiefe H', 'no water above the depth H')}`
    + `${embedded ? L(', darunter netto das Rechteck', ', below it the net rectangle') : ''}${below ? L(', unter der Spornspitze bis zur Fersenunterkante der volle Wasserdruck von hinten', ', below the toe tip down to the heel underside the full water pressure from behind') : ''}; h_w = ${fmt(wa.hw)} m, w = ${fmt(wVal)} kN/m², W = ${nf(wa.E, dd)} kN/m ${L('in der Tiefe', 'at the depth')} z_w = ${fmt(wa.z)} m.`;
  return svgRoot(W, Math.max(Y(zBot) + 12, lab.bottom + 3), body + lab.svg, aria);
}

// Krafteck: waagrechter und senkrechter Anteil, Resultierende und Neigung; mit Wasserdruck der Bodenanteil (geneigt)
// und W (waagrecht) getrennt, mit beiden Winkeln θ_Boden und θ_ges. An der geneigten Wand steht das Wasser senkrecht auf der
// Wandfläche: Seine Kraft ist dann auch im Bild geneigt, W_v ihr senkrechter Anteil (poly.EvWater)
// d: { kind, poly, model, decimals, fmt }
function polygonSketch(d) {
  const p = d.poly;
  if (!p || !fin(p.Eh) || !fin(p.Ev) || !fin(p.E) || !(Math.abs(p.Eh) > EPS)) return '';
  const passive = d.kind === 'passive';
  const sub = passive ? 'p' : d.kind === 'atRest' ? '0' : 'a';
  const kc = passive ? P.passive : P.active;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const Eh = Math.abs(p.Eh);
  const Ev = p.Ev;
  const water = !!(p.withWater && fin(p.Ehw) && fin(p.Ewater) && p.Ewater > EPS);
  const Es = water ? Math.abs(p.Ehw) : Eh;
  const W = viewWidth(272);
  const x0 = 30;
  const size = 9.5;
  const Wv = water && fin(p.EvWater) ? p.EvWater : 0;
  const tilted = Math.abs(Wv) > EPS;
  const Evs = tilted && fin(p.Evw) ? p.Evw : Ev; // senkrechter Anteil des Bodens
  const vText = `E_{${sub}v${tilted ? `,${L('ges', 'tot')}` : ''}} = ${nf(Ev, dd)}`;
  // rechts neben dem senkrechten Pfeil bleibt Platz für seine Zahl: bei kurzem Pfeil (kleines θ) gab es links keinen,
  // und E_v fehlte (Fable-Prüfung 06.12.2026)
  const s = Math.min(196 / Eh, (W - 4 - x0 - 5 - richWidth(vText, readable(size), 600) - 1) / Eh, 78 / Math.max(Math.max(0, Ev, Evs) - Math.min(0, Ev, Evs), EPS));
  const up = Ev < 0;
  const yO = Math.min(Ev, Evs) < 0 ? 34 - Math.min(Ev, Evs) * s : 36;
  // Erddruck und Ruhedruck drücken von rechts auf die Wand, der Erdwiderstand von links: Das Krafteck zeigt dieselbe
  // Richtung wie die Zeichnungen (es war für beide Seiten nach rechts gezeichnet). h: Richtung der waagrechten Kraft;
  // at(): Platz einer Beschriftung, gerechnet für „nach rechts“, sonst gespiegelt
  const h = passive ? 1 : -1;
  const mx = (x) => (h > 0 ? x : W - x);
  const at = (x, y, anchor = 'start') => ({ x: mx(x), y, anchor: h > 0 || anchor === 'middle' ? anchor : anchor === 'end' ? 'start' : 'end' });
  const O = [mx(x0), yO];
  const A = [mx(x0 + Es * s), yO];
  const B = [mx(x0 + Eh * s), yO];
  const C = [B[0], yO + Ev * s];
  const D = [A[0], yO + Evs * s];
  const [xO, xA, xB] = [x0, x0 + Es * s, x0 + Eh * s]; // dieselben Punkte für at()
  const inside = (c, room) => (h > 0 ? c.x < W - room : c.x > room); // Platz bis zum Rand auf der Seite der Pfeilspitze
  const lab = new Labels(W);
  let body = '';
  const hSym = `E_{${sub}h}`;
  const tot = L('ges', 'tot');
  const deg = (v) => `${ang(v)}°`;
  const thetaAll = (Math.atan2(Ev, Eh) * 180) / Math.PI;
  const yOver = up ? yO + size + 5 : yO - 6; // Beschriftung der waagrechten Anteile auf der freien Seite
  // Masslinie E_h,ges: über dem Krafteck, bei einer Resultierenden nach oben darunter – und unter dem Boden, wenn er nach unten drückt
  const yDim = up ? yO + 22 + (Evs > 0 ? Evs * s + size + 3 : 0) : yO - 20;
  // waagrechte Anteile
  if (water) {
    body += skg('Es', arrow(O[0], O[1], A[0], A[1], kc, { w: 1.8, head: 6 }));
    body += skg('W', arrow(A[0], A[1], B[0], B[1], P.water, { w: 1.8, head: 6 }));
    const yb = up ? yO - 9 : yO + 9;
    body += skg('Eh', dimH(O[0], B[0], yDim, { color: P.ink }));
    lab.block(O[0], Math.min(yO, yb) - 2, B[0], Math.max(yO, yb) + 2);
  } else {
    body += skg('Eh', arrow(O[0], O[1], B[0], B[1], kc, { w: 1.8, head: 6 }));
    lab.block(O[0], yO - 2, B[0], yO + 2);
  }
  // senkrechter Anteil und Resultierende
  body += skg('Ev', arrow(B[0], B[1], C[0], C[1], kc, { w: 1.8, head: 6 }));
  lab.block(B[0] - 2, Math.min(B[1], C[1]), B[0] + 2, Math.max(B[1], C[1]));
  body += skg('E', arrow(O[0], O[1], C[0], C[1], P.ink, { w: 2.2, head: 7 }));
  lab.blockLine([O, C], 2);
  // Winkel am Anfangspunkt (die Zahlen der Winkel kommen nach den Kräften: die Kräfte sind das Ergebnis des Schritts,
  // θ nahm sonst den freien Platz unter dem Krafteck, und E_ph fiel weg – Fable-Prüfung 06.12.2026)
  const rA = Math.min(46, Math.max(26, Es * s * 0.6));
  const angles = [];
  const yLow = Math.max(O[1], C[1], D[1], up && Evs > 0 ? yDim + size : 0);
  if (water) {
    // Bodenanteil: geneigt um θ_Boden; W schiebt die Spitze waagrecht weiter
    let soilPart = ln(O[0], O[1], D[0], D[1], kc, { w: 1.2, dash: '5 3' });
    const arcS = arcSvg(O[0], O[1], rA, [h, 0], [D[0] - O[0], D[1] - O[1]], kc, { w: 1.1 });
    if (Math.hypot(D[0] - O[0], D[1] - O[1]) > 1) soilPart += arcS.svg; // ohne Bodenkraft (nur Wasser) kein Winkel zu zeichnen
    body += skg('theta', soilPart);
    if (tilted) {
      // Boden: senkrechter Anteil an der Spitze seiner Kraft; Wasser: geneigte Kraft von dort zur Spitze der Resultierenden
      if (Math.abs(D[1] - A[1]) > 4) body += skg('Evs', arrow(A[0], A[1], D[0], D[1], kc, { w: 1.1, head: 4 }));
      body += skg('Wv', arrow(D[0], D[1], C[0], C[1], P.water, { w: 1.3, head: 5 }));
      lab.blockLine([D, C]);
    } else body += ln(D[0], D[1], C[0], C[1], P.water, { w: 1, dash: '3 3' });
    lab.blockLine([O, D]);
    const arcT = arcSvg(O[0], O[1], rA + 22, [h, 0], [C[0] - O[0], C[1] - O[1]], P.ink, { w: 1.1 });
    body += skg('thetaAll', arcT.svg);
    const side = up ? -1 : 1;
    const soilWedge = [1.35, 1.7, 2.1, 2.6].map((k) => arcSpot(O[0], O[1], rA * k, arcS.mid, size)).filter((c) => inside(c, 60));
    // jenseits der gestrichelten Bodenlinie gleich am Bogen (im Keil liegt meist E): θ_Boden stand sonst ganz unten
    // links, weit weg von seinem Bogen
    const beyondArc = [6, 12, 18, 24, 32, 40, 50].map((dy) => at(xO + 2, up ? O[1] - dy : O[1] + size + dy));
    const thetaText = `θ_{${L('Boden', 'soil')}} = ${deg(p.theta)}`;
    const thetaOpts = { size, color: kc, weight: 600 };
    // unter der Linie mit etwas Abstand: das Gradzeichen berührte sie sonst (kurzes „θ_soil“)
    angles.push(() => labIn(lab, 'theta', () => lab.put(soilWedge, thetaText, thetaOpts) || lab.put(beyondArc, thetaText, { ...thetaOpts, gap: 3 })
      || lab.put([at(xA + 4, D[1] + side * (size + 2)), at(xA - 4, D[1] + side * (size + 2), 'end'), at(xO + rA + 4, O[1] + side * (size + 12)), at(xO, yLow + 2 * size + 30)], thetaText, thetaOpts)));
    // mit etwas Abstand: θ_ges stand sonst direkt am Index von „E_a = …“
    const allSpots = [arcSpot(O[0], O[1], rA + 26, arcT.mid, size), ...[14, 17, 20].map((d) => at(xB - 6, C[1] + side * (size + d), 'end')), ...[26, 29].map((d) => at(xO, yLow + size + d)), ...[30, 33].map((d) => at(xB, yLow + 2 * size + d, 'end'))];
    const allOpts = { size, color: P.ink, weight: 600 };
    angles.push(() => labIn(lab, 'thetaAll', () => lab.put(allSpots, `θ_{${tot}} = ${deg(thetaAll)}`, { ...allOpts, gap: 2.5 }) || lab.put(allSpots, `θ_{${tot}} = ${deg(thetaAll)}`, allOpts)));
  } else {
    const arc = arcSvg(O[0], O[1], rA, [h, 0], [C[0] - O[0], C[1] - O[1]], HL(), { w: 1.1 });
    body += skg('theta', arc.svg);
    const side = up ? -1 : 1;
    // im Keil zwischen E_h und E entlang der Winkelhalbierenden weiter aussen (bei kleinem θ ist der Keil am Bogen zu
    // schmal), erst dann unter dem Krafteck – θ stand sonst weit weg vom Bogen (Fable-Prüfung O4)
    const inWedge = [1.35, 1.7, 2.1, 2.6, 3.2].map((k) => arcSpot(O[0], O[1], rA * k, arc.mid, size)).filter((c) => inside(c, 40));
    angles.push(() => labIn(lab, 'theta', () => lab.put([arcSpot(O[0], O[1], rA + 4, arc.mid, size), ...inWedge, at(xO + rA + 6, O[1] + side * (size + 3)), at(xO, yLow + size + 14), at(xO, yLow + 2 * size + 30)], `${passive ? 'θ_p' : 'θ'} = ${deg(p.theta)}`, { size, color: HL(), weight: 600 })));
  }
  // Zahlen
  if (water) {
    labIn(lab, 'Es', () => lab.put([at((xO + xA) / 2, yOver, 'middle'), at(xO, yOver)], `${hSym} = ${nf(p.Ehw, dd)}`, { size, color: kc, weight: 600 }));
    labIn(lab, 'W', () => lab.put([at((xA + xB) / 2, yOver, 'middle'), at(xB, yOver, 'end'), at((xA + xB) / 2, yOver + (up ? 11 : -11), 'middle')], `W = ${nf(p.Ewater, dd)}`, { size, color: P.water, weight: 600 }));
    labIn(lab, 'Eh', () => dimHLabel(lab, O[0], B[0], yDim, `E_{${sub}h,${tot}} = ${nf(Eh, dd)}`, { color: P.ink, size, below: up }));
  } else {
    labIn(lab, 'Eh', () => lab.put([at((xO + xB) / 2, yOver, 'middle'), at(xO, yOver)], `${hSym} = ${nf(Eh, dd)}`, { size, color: kc, weight: 600 }));
  }
  const yV = (B[1] + C[1]) / 2 + 3;
  labIn(lab, 'Ev', () => lab.put([at(xB + 5, yV), at(xB + 5, C[1] + (up ? -4 : size + 2)), at(xB - 5, yV, 'end'), at(xB + 5, C[1] + (up ? -4 - size - 2 : 2 * size + 4))], vText, { size, color: kc, weight: 600 }));
  const mid = [(xO + xB) / 2, (O[1] + C[1]) / 2];
  const below = up ? -1 : 1;
  // die Resultierende ist das Ergebnis des Schritts: notfalls unter dem Krafteck
  labIn(lab, 'E', () => lab.put([at(mid[0], mid[1] + below * (size + 6) + (below < 0 ? size : 0), 'middle'), at(xB - 4, C[1] + below * (size + 3), 'end'), at(mid[0], yLow + size + 14, 'middle'),
    at(xB, yLow + size + 14, 'end'), at(xO, yLow + size + 14), at(xB, yLow + 2 * size + 30, 'end'), at(xO, yLow + 2 * size + 30)],
    `E_{${sub}${water ? `,${tot}` : ''}} = ${nf(p.E, dd)} kN/m`, { size, color: P.ink, weight: 700 }));
  if (tilted) {
    const f = Ev >= Evs ? 1 : -1;
    const [xm, ym] = [(xA + xB) / 2, (D[1] + C[1]) / 2];
    labIn(lab, 'Wv', () => lab.put([at(xm, ym + f * (size + 6) + (f < 0 ? size : 0), 'middle'), at(xB + 5, C[1] + 2 * size + 6), at(xB + 5, yV - size - 3), at(xm, yLow + 2 * size + 8, 'middle'), at(xB, yLow + 3 * size + 34, 'end')], `W_v = ${nf(Wv, dd)}`, { size, color: P.water, weight: 600 }));
    labIn(lab, 'Evs', () => lab.put([at(xA - 4, (A[1] + D[1]) / 2 + 3, 'end'), at(xA + 4, (A[1] + D[1]) / 2 + 3), at(xA + 4, D[1] + size + 2), at(xA - 4, D[1] + size + 2, 'end'), at(xO, yLow + 3 * size + 34)], `E_{${sub}v} = ${nf(Evs, dd)}`, { size, color: kc, weight: 600 }));
  }
  angles.forEach((place) => place());
  if (up) lab.put([at(xB + 5, C[1] - 4), at(xB - 5, C[1] - 4, 'end'), ...[16, 28].flatMap((dy) => [at(xB + 5, C[1] - dy), at(xB, C[1] - dy, 'middle')]), at(xB + 5, yV + size + 5)], L('nach oben', 'upward'), { size: 8.5, color: P.muted });
  const name = passive ? L('Krafteck des Erdwiderstands', 'force triangle of the passive resistance') : d.kind === 'atRest' ? L('Krafteck des Ruhedrucks', 'force triangle of the earth pressure at rest') : L('Krafteck des Erddrucks', 'force triangle of the earth pressure');
  const aria = `${L('Skizze', 'Sketch')}: ${name}: ${L(`waagrechter Anteil (nach ${passive ? 'rechts' : 'links'}, zur Wand)`, `horizontal component (to the ${passive ? 'right' : 'left'}, towards the wall)`)} ${nf(Eh, dd)} kN/m${water ? ` (${L('Boden', 'soil')} ${nf(p.Ehw, dd)} + ${L('Wasser', 'water')} ${nf(p.Ewater, dd)})` : ''}, `
    + `${L('senkrechter Anteil', 'vertical component')} ${nf(Ev, dd)} kN/m${tilted ? ` (${L('Boden', 'soil')} ${nf(Evs, dd)} + ${L('Wasser', 'water')} ${nf(Wv, dd)})` : ''}${up ? ` (${L('nach oben', 'upward')})` : ''}, ${L('Resultierende', 'resultant')} ${nf(p.E, dd)} kN/m; `
    + (water ? `${L('Neigung des Bodenanteils', 'inclination of the soil part')} ${deg(p.theta)}, ${L('Neigung der Resultierenden samt Wasserdruck', 'inclination of the resultant including water pressure')} ${deg(thetaAll)}.` : `${L('Neigung', 'inclination')} θ = ${deg(p.theta)}.`);
  return svgRoot(W, Math.max(yLow + 16, lab.bottom + 4), body + lab.svg, aria);
}

// Nachweis Erdwiderstand: haltende gegen treibende Kraft als Balken, Marke bei „verlangt“
// d: { ep, decimals, shown: { value, req } }
function ratioSketch(d) {
  const r = d.ep && d.ep.ratio;
  if (!r || !fin(r.Eph) || !fin(r.Eah) || !(r.Eah > EPS) || !fin(r.required)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const W = viewWidth(272);
  const x0 = 12;
  const wMax = 196;
  const need = r.required * r.Eah;
  const s = wMax / Math.max(r.Eph, need, r.Eah, EPS);
  const size = 9.5;
  const lab = new Labels(W);
  const withWater = !!(d.ep.polygon && d.ep.polygon.active && d.ep.polygon.active.withWater);
  const aSym = `E_{ah${withWater ? `,${L('ges', 'tot')}` : ''}}`;
  const ok = !!r.ok;
  const yA = 34;
  const yP = 76;
  const hB = 13;
  let body = skg('Eah', pg(rectPts(x0, yA, x0 + r.Eah * s, yA + hB), { fill: P.active, op: 0.3, stroke: P.active, w: 1.2 }));
  body += skg('Eph', pg(rectPts(x0, yP, x0 + r.Eph * s, yP + hB), { fill: P.passive, op: 0.3, stroke: P.passive, w: 1.2 }));
  lab.block(x0, yA, x0 + r.Eah * s, yA + hB);
  lab.block(x0, yP, x0 + r.Eph * s, yP + hB);
  // verlangt: Marke bei erf · E_ah über beide Balken
  const xn = x0 + need * s;
  body += ln(xn, yA - 6, xn, yP + hB + 6, ok ? P.passive : P.active, { w: 1.4, dash: '4 3' });
  lab.block(xn - 1, yA - 6, xn + 1, yP + hB + 6);
  labIn(lab, 'Eah', () => lab.put([{ x: x0, y: yA - 5 }], `${aSym} = ${nf(r.Eah, dd)} kN/m`, { size, color: P.active, weight: 700 }));
  labIn(lab, 'Eph', () => lab.put([{ x: x0, y: yP - 5 }, { x: x0, y: yP + hB + size + 2 }], `E_{ph} = ${nf(r.Eph, dd)} kN/m`, { size, color: P.passive, weight: 700 }));
  const reqText = `${ang(r.required)} · ${aSym} = ${nf(need, dd)}`;
  lab.put([{ x: xn, y: yP + hB + size + 8, anchor: 'middle' }, { x: xn - 4, y: yP + hB + size + 8, anchor: 'end' }, { x: W - 4, y: yP + hB + size + 8, anchor: 'end' }, { x: xn + 4, y: yA - 9 }], reqText, { size: size - 0.5, color: ok ? P.passive : P.active, weight: 600 });
  const aria = `${L('Skizze zum Nachweis des Erdwiderstands', 'Sketch of the passive resistance check')}: ${L('haltend', 'resisting')} E_ph = ${nf(r.Eph, dd)} kN/m, ${L('treibend', 'driving')} ${nf(r.Eah, dd)} kN/m, `
    + `${L('verlangt', 'required')} ${ang(r.required)} · ${nf(r.Eah, dd)} = ${nf(need, dd)} kN/m: ${ok ? L('erfüllt', 'satisfied') : L('nicht erfüllt', 'not satisfied')}.`;
  return svgRoot(W, Math.max(yP + hB + 26, lab.bottom + 4), body + lab.svg, aria);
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
      soil: book(p.layerId, p), wet: !!p.wet, E: p.E, z: p.z, id: p.piece ? `${p.nr}_${p.piece}` : `${p.nr}`,
      // Zeiger wie in der Formel (E_ah2, E_ph1, E_0,1; Teilschicht 2.1) – die Skizze schrieb nur „E“ und „z“ (Fable-Prüfung O3)
      tag: kind === 'atRest' ? `0,${pieceNr(p)}` : `${kind === 'passive' ? 'ph' : 'ah'}${pieceNr(p)}`,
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

// Skizzen des Erddrucks. Die Skizzen von Stützmauer und Spundwand melden sich beim Laden an (registerSketches in
// solution-sketch-wall.js und solution-sketch-sheet.js): Der Start braucht sie nicht, sie kommen mit dem Lösungsweg
// ihrer Berechnung (js/mode-modules.js).
const DRAW = {
  coef: (data) => { const d = coefData(data); return d ? coefSketch(d) : ''; },
  layer: (data) => { const d = layerData(data); return d ? layerSketch(d) : ''; },
  total: (data) => { const d = totalData(data); return d ? totalSketch(d) : ''; },
  water: (data) => (data && data.ep ? waterSketch(data) : ''),
  polygon: (data) => (data && data.poly ? polygonSketch(data) : ''),
  ratio: (data) => (data && data.ep ? ratioSketch(data) : ''),
};
export function registerSketches(sketches) {
  Object.assign(DRAW, sketches);
}
export const hasSketch = (kind) => typeof DRAW[kind] === 'function'; // schon angemeldet? (Tests)

// Schnittskizzen der Spundwand (Boden mit Signatur hinter der Schrift): breiteres Schild, auch für gedrehte Schrift
const SHEET_SECTIONS = ['sheetHeight', 'anchor', 'heave', 'embedment', 'sheetSystem', 'sheetMoment', 'heaveDepth'];

// Stil aus der Eingabe: gültiger Name oder 'simple'
const styleName = (value) => (STYLE_NAMES.includes(value) ? value : 'simple');

// Nur das Bild: kind wie oben, opts { style, uid, room }. Ohne brauchbare Daten oder bei einem Fehler: ''
export function drawSketch(kind, data, opts = {}) {
  if (!DRAW[kind] || !data || typeof data !== 'object') return '';
  const style = styleName(opts && opts.style);
  try {
    STYLE = style;
    S = style === 'simple' ? null : FIGURE_STYLE_DEFS[style] || null;
    P = S ? { ...COLORS, ...S.colors } : COLORS;
    PATS = new Map();
    TXT_N = 0;
    UID = String((opts && opts.uid) || kind).replace(/[^A-Za-z0-9_-]/g, '') || 'x';
    PLATE_TURNED = SHEET_SECTIONS.includes(kind);
    PLATE_PAD = PLATE_TURNED ? 3 : 1.5;
    ROOM = opts && fin(opts.room) && opts.room > 0 ? opts.room : 0;
    LOW = SKETCH_LOW_FONT;
    const svg = DRAW[kind](data) || '';
    return /NaN|undefined|Infinity|\[object/.test(svg) ? '' : svg;
  } catch {
    return '';
  } finally {
    STYLE = 'simple';
    S = null;
    P = COLORS;
    PATS = new Map();
    TXT_N = 0;
    UID = 'x';
    PLATE_PAD = 1.5;
    PLATE_TURNED = false;
    ROOM = 0;
    LOW = SKETCH_LOW_FONT;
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

const ZOOM_ICON = '<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false"><path d="M8.5 1.5 H12.5 V5.5 M12.5 1.5 L8 6 M5.5 12.5 H1.5 V8.5 M1.5 12.5 L6 8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const plainText = (html) => String(html).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// Fester Schlüssel einer Skizze (bleibt beim Neuaufbau gleich): Art und, wo nötig, Seite und Schicht
function sketchKey(kind, data) {
  const part = data && data.part;
  if ((kind === 'coef' || kind === 'layer') && part) return `${kind}:${data.kind}:${part.nr}${kind === 'layer' ? `.${num(part.piece)}` : ''}`;
  if (kind === 'total') return `total:${data && data.kind}`;
  // Schubnocke mit eigenem Schlüssel: Sie teilte ihn mit dem Fundament (zugeklappt das eine → beim Neuaufbau beide)
  if (kind === 'bodies') return `bodies:${data && (data.which === 'wall' || data.which === 'key') ? data.which : 'footing'}`;
  if (kind.startsWith('wall') && data && data.id) return `${kind}:${data.id}`; // mehrere Zustände: je Bild ein eigener Schlüssel
  if (kind === 'embedment') return `embedment:${data && data.which === 'governing' ? 'governing' : 'length'}`;
  if (kind === 'polygon') return `polygon:${data && data.kind}`;
  return kind;
}

// Eingaben der zuletzt erzeugten Bilder (id der Figur → { kind, data, style, uid, svg }): Am Handy zeichnet fitSketch
// daraus das Bild in der Breite seines Rahmens neu. bindSketches übernimmt sie, sobald die Figuren auf der Seite stehen.
const drawings = new Map();

// Dasselbe Bild in einer anderen Breite (room in px); leer, wenn die Figur nicht aus dem letzten Aufbau stammt
export function sketchAtWidth(id, room) {
  const made = drawings.get(id);
  return made ? drawSketch(made.kind, made.data, { style: made.style, uid: made.uid, room }) : '';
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
  drawings.set(id, { kind, data, style: options.style, uid: `${nr}${kind}`, svg });
  const key = sketchKey(kind, data);
  const open = isSketchOpen(key);
  const head = stepHtml.slice(0, close);
  const title = plainText(head.replace(/<span class="sol-num">[^<]*<\/span>/, '').replace(/<span class="sol-hint">[\s\S]*$/, ''));
  const name = L('Skizze', 'Sketch');
  const button = `<button type="button" class="sol-sk-btn" aria-expanded="${open}" aria-controls="${id}" aria-label="${esc(`${name}: ${title}`)}" title="${esc(L('Skizze zu diesem Schritt zeigen oder ausblenden', 'Show or hide the sketch for this step'))}">${BTN_ICON}<span>${esc(name)}</span></button>`;
  // Knopf „gross zeigen“ (Tastatur, Bildschirmleser; mit der Maus bzw. dem Finger genügt ein Tipp auf das Bild,
  // js/solution-ui.js) und die Einheitenzeile unter dem Bild
  const zoomName = L('Skizze gross zeigen', 'Show the sketch enlarged');
  const zoom = `<button type="button" class="sol-sk-zoom" aria-haspopup="dialog" aria-label="${esc(`${zoomName}: ${title}`)}" title="${esc(zoomName)}">${ZOOM_ICON}</button>`;
  const units = unitsLine(sketchUnits(svg, kind));
  const line = [units, sketchNote(kind, data, svg)].filter(Boolean).join(' · ');
  const caption = line ? `<figcaption class="sol-sk-units">${esc(line).replace(/([A-Za-zΑ-ω])_([A-Za-z]+)/g, '$1<sub>$2</sub>')}</figcaption>` : '';
  const figure = `<figure class="sol-sk" id="${id}" data-sk="${kind}" data-sk-key="${esc(key)}"${open ? '' : ' hidden'}>${svg}${zoom}${caption}</figure>`;
  return `${head}${button}</h3>${figure}${stepHtml.slice(close + 5)}`;
}

// ---------------------------------------------------------------- Einheitenzeile unter dem Bild
// Die Zahlen in den Skizzen stehen ohne Einheit („G_Mauer = 171.50“, „b = 4.40“). Unter jedem Bild steht darum eine
// Zeile „Längen in m, Kräfte in kN/m, Spannungen in kN/m²“ – nur mit dem, was im Bild vorkommt. Sie entsteht aus den
// Beschriftungen selbst (neue Arten brauchen nichts dazu): „Zeichen = Zahl“ ohne Einheit dahinter zählt nach dem
// Zeichen (E, G, N, R, H_dst … Kraft; σ, q, p, e_o … Spannung; M Moment; b, h, x, z, a, t, H, T, L … Länge), eine
// blosse Dezimalzahl an einer Masslinie als Länge. Trägt die Beschriftung ihre Einheit selbst („E_ah = 181.30 kN/m“,
// „δ = 20°“), zählt sie nicht. Wo das nicht passt, legt SKETCH_UNITS die Zeile für eine Art fest:
//   SKETCH_UNITS.meineArt = ['len', 'force']   oder   [] (keine Zeile)
// BARE_UNITS: Art, in der blosse Zahlen etwas anderes als Längen sind (Druckordinaten der Teilschicht).
export const SKETCH_UNITS = {
  // Mauer: Kippen zeigt nur Momente (die Zahlen der Zerlegung sind Faktor · Moment), Setzung Längen (p, M_E, s tragen ihre Einheit)
  tipping: ['moment'],
  settlement: ['len'],
  uplift: ['len', 'force', 'stress'], // U ist eine Kraft, u_Sp/u_F Drücke, x_U eine Länge
  deepSliding: ['force'], // ψ trägt sein Grad selbst; N′ zählte sonst nicht als Kraft
  // Erddruck und Spundwand (P1): Werte mit eigener Einheit zählen nicht; Tabellenschema, Profil und Nachweis ohne Zeile
  water: ['len', 'stress'],
  polygon: ['force'],
  sheetSystem: ['len'],
  sheetCase: ['len'],
  sheetHeight: ['len'], // p trägt seine Einheit; „p = 0“ zählte sonst als Spannung (B5b)
  heaveDepth: ['len'],
  sheetMoment: ['moment'],
  wallStages: ['len'],
  wallLoad: ['force', 'stress'],
  wallMoment: ['moment'],
  wallFoot: ['len', 'force'],
  ratio: [],
  sheetTable: [],
  sheetProfile: [],
};
const BARE_UNITS = { layer: 'stress' };
const UNIT_ORDER = ['len', 'force', 'moment', 'stress'];
const UNIT_RULES = [
  ['moment', /^M/],
  ['force', /^(?:[EGNVRQ](?![′'])|A(?![a-z])|[HT]_\{?(?:dst|stb|d\b|k\b|Ed|Rd)|W_\{?[a-zA-Z])/],
  ['stress', /^(?:σ|τ|q|p(?![a-z])|G[′']|e_\{?[ou0-9]|u_)/],
  ['len', /^(?:[bhxyzatdlsuDLBHTe]|Δ[hzx])/],
];
const LABEL_VALUE = /([A-Za-zΑ-ωΔσ][A-Za-z0-9′'/]*(?:_\{[^}]*\}|_[A-Za-z0-9′,.]+)?)\s*=\s*[−-]?\d[\d.]*(\s*[A-Za-z°%‰]+[A-Za-z0-9²³/·]*)?/g;

// Welche Grössen stehen ohne Einheit im Bild? → ['len', 'force', 'moment', 'stress'] (nur die vorkommenden)
export function sketchUnits(svg, kind = '') {
  if (Array.isArray(SKETCH_UNITS[kind])) return UNIT_ORDER.filter((u) => SKETCH_UNITS[kind].includes(u));
  const found = new Set();
  let last = '';
  for (const m of String(svg).matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)) {
    const own = m[1].replace(/<tspan font-size[^>]*>/g, '_').replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, ' ').trim();
    const label = own.startsWith('= ') ? `${last} ${own}` : own; // Name und Zahl untereinander (Labels.stack)
    last = own;
    if (/^[−-]?\d+\.\d+$/.test(label)) {
      found.add(BARE_UNITS[kind] || 'len');
      continue;
    }
    for (const v of label.matchAll(LABEL_VALUE)) {
      if (v[2]) continue; // Einheit steht dabei
      const rule = UNIT_RULES.find(([, re]) => re.test(v[1]));
      if (rule) found.add(rule[0]);
    }
  }
  return UNIT_ORDER.filter((u) => found.has(u));
}

// Text der Zeile in der aktuellen Sprache; ohne Grössen ''
export function unitsLine(units) {
  const names = {
    len: L('Längen in m', 'lengths in m'),
    force: L('Kräfte in kN/m', 'forces in kN/m'),
    moment: L('Momente in kNm/m', 'moments in kNm/m'),
    stress: L('Spannungen in kN/m²', 'stresses in kN/m²'),
  };
  const text = (Array.isArray(units) ? units : []).map((u) => names[u]).filter(Boolean).join(', ');
  return text ? text[0].toUpperCase() + text.slice(1) : '';
}

// Linien ohne eigene Beschriftung: ein Satz hinter den Einheiten sagt, was sie sind. SKETCH_NOTES[Art](data, svg) → Text
// (weitere Arten melden ihre Zeile neben registerSketches an)
export const SKETCH_NOTES = {
  layer: (data, svg) => [layerLines(data, svg), upright(data.part && data.part.alpha, data.part && data.part.beta)].filter(Boolean).join('; '),
  water: (data) => (data && data.ep && data.ep.active && !(data.model && data.model.mode === 'wall') ? upright(data.ep.alpha, data.model && data.model.beta) : ''),
};
// Diese Skizzen zeigen die Wand senkrecht und das Gelände waagrecht; die Winkel stecken nur im Beiwert
function upright(alpha, beta) {
  const [wall, ground] = [Math.abs(num(alpha)) > 1e-9, Math.abs(num(beta)) > 1e-9];
  if (!wall && !ground) return '';
  const de = [wall ? 'Wand senkrecht' : '', ground ? 'Gelände waagrecht' : ''].filter(Boolean).join(', ');
  const en = [wall ? 'wall vertical' : '', ground ? 'ground level' : ''].filter(Boolean).join(', ');
  return L(`vereinfacht gezeichnet: ${de}`, `drawn simplified: ${en}`);
}
function layerLines(data, svg) {
  const d = layerData(data);
  const p = d && d.parts[d.cur];
  if (!p || p.governs === 'gross' || !p.net) return '';
  const lines = [p.governs === 'min' ? L('gestrichelt: ohne Kohäsion und netto', 'dashed: without cohesion, and net') : L('gestrichelt: ohne Kohäsion', 'dashed: without cohesion')];
  if (p.min && p.governs !== 'min') lines.push(L('gepunktet: Mindesterddruck', 'dotted: minimum earth pressure'));
  if (svg.includes('data-sk="ec"')) lines.push(L('dicker Strich unten: Anteil der Kohäsion', 'thick line at the bottom: share of the cohesion'));
  return lines.join(', ');
}
function sketchNote(kind, data, svg) {
  const text = typeof SKETCH_NOTES[kind] === 'function' ? String(SKETCH_NOTES[kind](data, svg) || '') : '';
  return text ? text[0].toUpperCase() + text.slice(1) : '';
}

// Letzten Schritt in ctx.blocks (solution-base.js addStep) mit Skizze versehen
export function sketchLast(ctx, kind, data) {
  if (!ctx || !ctx.sketch || !Array.isArray(ctx.blocks) || !ctx.blocks.length) return;
  const i = ctx.blocks.length - 1;
  ctx.blocks[i] = withSketch(ctx.blocks[i], ctx.sketch, kind, data);
}

// ---------------------------------------------------------------- Knöpfe (nur im Browser)

const boundRoots = new WeakSet();

// Knopf „Skizze“: Was zeigt er an, was tut ein Tipp? (ohne DOM, für die Tests)
//   stepOpen   Schritt aufgeklappt (in „Prüfung“ und „Erklärt“ immer, in der Übersicht nach dem Aufklappen)
//   sketchOpen gemerkter Zustand der Skizze (isSketchOpen)
// expanded: aria-expanded des Knopfs – wahr nur, wenn man das Bild wirklich sieht (Schritt und Skizze offen); im
// zugeklappten Schritt ist der Knopf darum grau. Ein Tipp im zugeklappten Schritt klappt Schritt und Skizze auf, egal
// was gemerkt war (vorher schaltete der erste Tipp die unsichtbare Skizze aus, und nichts geschah).
export const sketchButtonState = ({ stepOpen = true, sketchOpen = true } = {}) => ({ expanded: !!(stepOpen && sketchOpen) });
export function sketchButtonClick({ stepOpen = true, sketchOpen = true } = {}) {
  if (!stepOpen) return { sketchOpen: true, openStep: true };
  return { sketchOpen: !sketchOpen, openStep: false };
}

const stepIsOpen = (section) => !section || !section.classList.contains('sol-acc') || section.classList.contains('is-open');

function showSketch(button, figure, open) {
  button.setAttribute('aria-expanded', String(sketchButtonState({ stepOpen: stepIsOpen(button.closest('section.sol-step')), sketchOpen: open }).expanded));
  figure.hidden = !open;
}

// Bild in der Breite seines Rahmens zeichnen (nur am Handy und in schmalen Spalten: css/solution-sketch.css setzt dort
// --sk-fit). Die Breite der Figur hängt nie vom Bild darin ab, das Neuzeichnen löst also kein weiteres aus.
const fitted = new WeakMap(); // Figur → { kind, data, style, uid, svg, room }
// Alle Figuren zuerst messen, dann zeichnen: Abwechselnd messen und ersetzen erzwang je Skizze ein neues Layout
// (Stützmauer „Erklärt“ am Handy 28 statt 10 je Taste, rund 0.4 s; Leistungsprüfung 21.12.2026)
function fitSketches(figures) {
  figures.map(measureSketch).filter(Boolean).forEach(fitSketch);
}
// → { figure, made, room } oder null (nichts zu tun)
function measureSketch(figure) {
  const made = fitted.get(figure);
  if (!made || !figure.getClientRects().length) return null; // zugeklappt: beim Aufklappen meldet sich der ResizeObserver
  // Eingaben gerade ungültig: Das Modell passt nicht mehr zu den Ergebnissen von vorhin, das alte Bild bleibt stehen
  if (figure.closest('.gb-stale')) return null;
  const style = getComputedStyle(figure);
  const room = style.getPropertyValue('--sk-fit').trim() === '1' ? Math.floor(parseFloat(style.width)) || 0 : 0;
  return room === made.room ? null : { figure, made, room };
}
function fitSketch({ figure, made, room }) {
  const old = figure.querySelector(':scope > svg');
  const svg = room ? drawSketch(made.kind, made.data, { style: made.style, uid: made.uid, room }) : made.svg;
  if (!old || !svg) return;
  made.room = room;
  const box = document.createElement('div');
  box.innerHTML = svg;
  const drawn = box.firstElementChild;
  old.replaceWith(drawn);
  keepHeight(figure, drawn);
}
// Breite (--sk-pw) und Verhältnis Höhe : Breite (--sk-ph) des Bilds an kurze Schritte schreiben: Der Druck hält damit
// Schrittanfang und Skizze zusammen (css/solution-sketch.css). Ab neun Rechenzeilen ist die Rechnung immer höher als das
// Bild: Bricht der Schritt um, steht es auf der nächsten Seite neben dem Rest der Rechnung, ohne Lücke auf der ersten
const SHORT_STEP = 8;
const BELOW_SKETCH = '.sol-sk, .why, .d-terms, .sol-details, .gb-verdict'; // stehen unter dem Bild, zählen nicht
function keepHeight(figure, svg) {
  const [, , w, h] = String(svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  const body = figure.parentElement;
  if (!(w > 0 && h > 0) || !body || !body.style) return;
  if ([...body.children].filter((el) => !el.matches(BELOW_SKETCH)).length > SHORT_STEP) return;
  body.style.setProperty('--sk-pw', figure.style.getPropertyValue('--sk-w'));
  body.style.setProperty('--sk-ph', String(Math.ceil((h / w) * 1000) / 1000));
}
let fitObserver = null;
function watchSketches(figures) {
  if (typeof ResizeObserver === 'undefined') return;
  if (!fitObserver) fitObserver = new ResizeObserver((entries) => fitSketches(entries.map((entry) => entry.target)));
  fitObserver.disconnect(); // die Figuren des letzten Aufbaus sind ersetzt
  figures.forEach((figure) => fitObserver.observe(figure));
}

// Nach jedem Neuaufbau aufrufen (nach enhanceSteps). Der Knopf schaltet die Skizze; ist der Schritt zugeklappt, klappt
// er mit auf. Der Zustand steht schon im HTML (withSketch); hier wird er nur noch einmal abgeglichen (und die
// gezeichnete Breite als --sk-w an die Figur geschrieben, css/solution-sketch.css rechnet daraus die Grösse). Am Handy
// entsteht das Bild danach in der Breite seines Rahmens.
export function bindSketches(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const figureOf = (button) => {
    const id = button.getAttribute('aria-controls') || '';
    return id ? root.querySelector(`#${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id}`) : null;
  };
  if (!boundRoots.has(root)) {
    boundRoots.add(root);
    root.addEventListener('click', (event) => {
      const target = event.target && event.target.closest ? event.target : null;
      if (!target) return;
      // Schritt auf- oder zugeklappt (shared/step-list.js hat schon geschaltet): Knopf „Skizze“ nachführen
      const toggle = target.closest('.sol-toggle');
      if (toggle && root.contains(toggle)) {
        const head = toggle.closest('h3');
        const skButton = head && head.querySelector(':scope > .sol-sk-btn');
        const skFigure = skButton && figureOf(skButton);
        if (skFigure) showSketch(skButton, skFigure, isSketchOpen(skFigure.dataset.skKey || skFigure.id));
        return;
      }
      const button = target.closest('.sol-sk-btn');
      if (!button || !root.contains(button)) return;
      const figure = figureOf(button);
      if (!figure) return;
      const key = figure.dataset.skKey || figure.id;
      const section = button.closest('section.sol-step');
      const next = sketchButtonClick({ stepOpen: stepIsOpen(section), sketchOpen: isSketchOpen(key) });
      setSketchOpen(key, next.sketchOpen);
      if (next.openStep) {
        const stepToggle = section.querySelector(':scope > h3 > .sol-toggle');
        if (stepToggle) stepToggle.click(); // führt den Knopf über den Zweig oben nach
      }
      showSketch(button, figure, next.sketchOpen);
    });
  }
  const watched = [];
  root.querySelectorAll('.sol-sk-btn').forEach((button) => {
    const figure = figureOf(button);
    if (!figure) return;
    const svg = figure.querySelector(':scope > svg');
    if (svg && drawings.has(figure.id)) {
      fitted.set(figure, { ...drawings.get(figure.id), room: 0 });
      watched.push(figure);
    }
    const width = svg ? Number(svg.getAttribute('width')) : 0;
    if (width > 0 && figure.style && typeof figure.style.setProperty === 'function') figure.style.setProperty('--sk-w', `${width}px`);
    if (svg && figure.style) keepHeight(figure, svg);
    showSketch(button, figure, isSketchOpen(figure.dataset.skKey || figure.id));
  });
  drawings.clear();
  fitSketches(watched);
  watchSketches(watched);
}
