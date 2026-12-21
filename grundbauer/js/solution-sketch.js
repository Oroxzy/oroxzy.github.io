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
//   drawSketch(kind, data, { style, uid, room }) → nur das Bild (Tests; room: Platz im Rahmen am Handy in px)
// kind: coef · layer · total · dimensions · bodies · weight · soilLoad · surcharge · pressures · moments · tipping ·
//       sliding · base · sheetHeight · anchor · heave · embedment
import { L } from './i18n.js';
import { fixed, escapeHtml } from '../shared/format.js';
import { DIM_STYLE, dimSlash } from '../shared/dimension.js';
import { COLORS, FIGURE_STYLE_DEFS, LINE_WEIGHTS, dimLine, extLine, soilKind } from './figure.js';
import { KAP8 } from './kap8-table.js';
import { fixedUp } from './verdict.js';

export const SKETCH_KINDS = ['coef', 'layer', 'total', 'dimensions', 'bodies', 'weight', 'soilLoad', 'surcharge', 'moments', 'tipping', 'sliding', 'base', 'settlement', 'sheetHeight', 'anchor', 'heave', 'embedment',
  // Prüfung 06.12.2026: Wasserdruck, Krafteck, Nachweis Erdwiderstand; Spundwand System, Grundwasserfälle, Tabellenschema, Moment, Profil, t_erf
  'water', 'polygon', 'ratio', 'sheetSystem', 'sheetCase', 'sheetTable', 'sheetMoment', 'sheetProfile', 'heaveDepth'];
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
const nfUp = (v, d) => minus(fixedUp(v, d)); // Mindestmass (T_massg, L_Profil, t_erf) aufgerundet wie Kopf und Karte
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
let TXT_N = 0; // laufende Nummer der Beschriftungen dieses Bilds (id für den Saum, siehe txt)
// Schild hinter der Schrift (Lehrbuch, Sepia, Tusche): Rand in x, und ob auch gedrehte Schrift eines bekommt. In den
// Schnittskizzen der Spundwand breiter und auch gedreht: Das knappe Schild schnitt die Kreise der Kiessignatur an, der
// Rest stand wie ein Zeichen vor der Schrift („c“ vor „H′ = 6.00“; Prüfung 07.12.2026, B14)
let PLATE_PAD = 1.5;
let PLATE_TURNED = false;
const HL = () => P.result; // Hervorhebung (Masse, um die es im Schritt geht)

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
const readable = (size) => Math.max(size, SKETCH_MIN_FONT);
let ROOM = 0; // Platz im Rahmen (px) am Handy, 0 = am Bildschirm (setzt drawSketch)
let LOW = SKETCH_LOW_FONT; // kleinste Schrift dieses Bilds
const lowFont = (size) => Math.max(size, LOW);
// Zeichenbreite einer Art: am Handy höchstens so breit wie der Rahmen. Wird das Bild dort nicht vergrössert gezeigt, ist
// auch die kleinste Schrift 11 px; nur unter 290 px (Handy mit 320 px) darf sie 10.4 px sein
function viewWidth(natural) {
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
class Labels {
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

// Hinweis unter dem Bild: bricht am Wort um, statt in kleiner Schrift auf einer Zeile zu stehen (oder zu entfallen)
function putNote(lab, x, y, content, opts = {}) {
  const size = readable(opts.size || 10);
  const lines = [];
  for (const word of String(content).split(/ (?!(?:%|kN|MN|cm|m\b))/)) { // Zahl und Einheit bleiben beisammen
    const last = lines.length - 1;
    if (last >= 0 && x + richWidth(`${lines[last]} ${word}`, size, opts.weight) <= lab.W - 6) lines[last] += ` ${word}`;
    else lines.push(word);
  }
  lines.forEach((line, i) => lab.put([{ x, y: y + i * (size + 2.5) }], line, { ...opts, size }));
  return lines.length * (size + 2.5);
}

// Plätze rund um einen Punkt, nah zuerst: darüber, darunter, rechts, links, schräg – dann dasselbe weiter weg
// (Zusatzangabe zu einem Punkt: Sie rückt vom Punkt ab, bis sie nichts Hervorgehobenes mehr überdeckt)
function spotsAround(x, y, size, near = 9) {
  const out = [];
  const low = size * 0.72;
  for (const d of [near, near + 9, near + 19, near + 31]) {
    const k = d * 0.72;
    out.push({ x, y: y - d, anchor: 'middle' }, { x, y: y + d + low, anchor: 'middle' }, { x: x + d, y: y + 3 }, { x: x - d, y: y + 3, anchor: 'end' },
      { x: x + k, y: y - k }, { x: x - k, y: y - k, anchor: 'end' }, { x: x + k, y: y + k + low }, { x: x - k, y: y + k + low, anchor: 'end' });
  }
  return out;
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
function dimVLabel(lab, x, y1, y2, content, { color = null, size = 9, side = 'left' } = {}) {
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
function soilFill(points, soil, { op = 0.8, edge = true } = {}) {
  const n = clamp(Math.round(num(soil && soil.n, 1)), 1, 8);
  const hex = LAYER_HEX[n - 1];
  const style = `fill:var(--gb-layer-${n}, ${hex})`;
  if (!S) return edge ? pg(points, { fill: hex, style, op, stroke: P.layerLine, w: 0.6, sop: 0.4, cls: 'gb-layer' }) : pg(points, { fill: hex, style, op, cls: 'gb-layer-fill' });
  let out = S.paper ? pg(points, { fill: P.paper, cls: 'gb-soil-paper' }) : pg(points, { fill: hex, style, op: S.soilOp, cls: 'gb-soil-tint' });
  out += pg(points, { fill: soilPattern((soil && soil.kind) || 'sand', (soil && soil.variant) || 0), cls: 'gb-soil-sig' });
  if (edge) out += pg(points, { stroke: P.layerLine, w: 0.7, sop: 0.55, cls: 'gb-soil-edge' });
  return out;
}
// Umriss eines Bodenbands als offener Linienzug (Farbe und Stärke wie der Umriss in soilFill)
const soilEdge = (list) => `<polyline class="${S ? 'gb-soil-edge' : 'gb-layer'}" points="${ptsText(list)}" fill="none" stroke="${P.layerLine}" stroke-width="${S ? 0.7 : 0.6}" stroke-opacity="${S ? 0.55 : 0.4}" stroke-linejoin="round"/>`;
// Boden ohne Angabe (grau)
const restFill = (points) => (S
  ? pg(points, { fill: P.rest, stroke: P.guide, w: 0.6, cls: 'gb-soil-rest' })
  : pg(points, { fill: P.rest, stroke: P.guide, w: 0.6, cls: 'gb-plain' }));
// Beton: Fläche, in „Schraffur“ und „Tusche“ mit 45°-Schraffur
const concreteFill = (points) => (S
  ? pg(points, { fill: P.concrete, stroke: P.concreteLine, w: r1(LINE_WEIGHTS.cut * 0.7), cls: 'gb-concrete' })
    + pg(points, { fill: lineHatch('beton', P.concreteLine, 5.5, 0.45, 45, 'gb-hatch-concrete'), cls: 'gb-concrete-hatch' })
  : pg(points, { fill: P.concrete, stroke: P.concreteLine, w: r1(LINE_WEIGHTS.cut * 0.6), cls: 'gb-concrete' }));
// Druckfläche: einfach als Farbfläche, sonst Umriss mit Schraffur (angle: 0 waagrecht = senkrecht zur Wand)
function areaFill(points, color, { angle = 0, op = 0.22 } = {}) {
  if (!S) return pg(points, { fill: color, op, stroke: color, w: 1.2, cls: 'gb-area' });
  return (S.tint ? pg(points, { fill: color, op: S.tint, cls: 'gb-area gb-tint' }) : '')
    + pg(points, { fill: lineHatch(`h${angle}`, color, S.gap * 0.8, S.hatchW, angle), stroke: color, w: S.line * 0.8, cls: 'gb-hatched', style: `--gb-pf:${color}` });
}
// Wasser im Boden: in „Schraffur“ und „Tusche“ leicht getönt
const waterTint = (points) => (S ? pg(points, { fill: P.water, op: S.waterTint, cls: 'gb-water-tint' }) : '');
// Spundbohle
const pileRect = (x, y1, y2) => pg(rectPts(x - 1.6, y1, x + 1.6, y2), { fill: P.pile, stroke: P.ink, w: 0.6, cls: 'gb-pile' });

// Gelände- bzw. Sohlenlinie; in „Schraffur“ und „Tusche“ mit Erdkamm darunter
function terrain(x0, y0, x1, y1, { comb = true, w = r1(LINE_WEIGHTS.ground * 0.7) } = {}) {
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
      const tagColor = gov === 'net' ? P.cohesion : kc;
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
      lab.put([...inArea.filter((c) => tall(c.y - 3)), ...beside, ...atAxis.filter((c) => tall(c.y - 3)), at(axX + Math.max(0, bot) * sE + 3, yb + size + 1), at(ax + wD + 4, (ya + yb) / 2 + 3), at(axX + 3, ya - 3), at(axX + 3, yb + size + 1),
        at(ax + wD + 4, ya - 3), at(ax + wD + 4, yb + size + 1), ...inside], tag, { size: size - 1, color: tagColor });
    };
    if (yE !== null) {
      // über dem Pfeil mit Abstand zu seinem gesperrten Streifen (yE ± 2.5): bei yE − 4 stiess die Schrift an und fiel weg
      // (Fable-Prüfung 06.12.2026: „E = …“ fehlte in dünnen Schichten); weitere Plätze hinter dem Pfeilende und eine Zeile höher
      const tail = Math.min(axX + Math.max(0, Math.max(top, bot)) * sE + 22, ax + wD + 10);
      // ganz rechts am Rand: „E_ah2.1 = …“ ist breiter als „E = …“ und stiess sonst an die schrägen Hilfslinien
      const eCands = [at(ax + wD + 14, yE - 6, 'end'), at(ax + wD + 14, yE + size + 2, 'end'), at(W - 4, yE - 6, 'end'), at(W - 4, yE + size + 2, 'end'), at(axX + 4, yE - 6), at(axX + 4, yE + size + 2),
        at(tail + 3, yE + size * 0.35), at(ax + wD + 14, yE - 6 - size, 'end'), at(axX + 4, yE - 6 - size), at(W - 4, yE - 8 - size, 'end'), at(W - 4, yE + 2 * size + 6, 'end')];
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
        const free = lab.put(eCands, eText, eStyle) || lab.stack([at(tail + 3, yE - 2)], [`E_{${p.tag}}`, `= ${fmt(p.E)}`], eStyle);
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
  const eCands = [at(ax + wD + 30, yz - 5, 'end'), at(ax + wD + 30, yz + size + 3, 'end'), at(ax + 6, yz - 5), at(ax + 6, yz + size + 3),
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
  // Neue Formen: geneigte Sohle (die Ferse liegt um drop tiefer als die Spornspitze, y = −x · tan α_s), Schubnocke
  // (Vieleck unter der Sohle), schräge Krone (steckt im Vieleck der Wand). low: tiefster Punkt des Betons (≤ 0)
  const drop = fin(g.drop) && g.drop > 0 ? g.drop : 0;
  const tanS = drop > 0 && g.b > 0 ? drop / g.b : 0;
  const key = g.key && Array.isArray(g.key.points) && g.key.points.length >= 3 ? g.key.points.map(xy) : null;
  const low = Math.min(0, -drop, ...(key ? key.map((p) => p[1]) : [0]));
  // Ebene durch das Fersenende (retaining-wall.js wallPressurePlane): lotrecht von der Sohle bis zum Gelände
  const pp = wall.pressurePlane;
  const plane = pp && pp.heel && fin(pp.x) && fin(pp.topY) ? { x: pp.x, top: pp.topY, bottom: -drop } : null;
  // Wahl „Wandrücken“ (wall.pressureOn = 'back'): Erddruck am Wandrücken, Erde über der Ferse nur bis OK Gelände
  const back = Boolean(pp && pp.route === 'back' && pp.heelPossible);
  // Schichten hinter der Mauer aus dem Modell (Tiefe ab OK Gelände): Boden auch dort, wo keine Erdlast-Fläche liegt
  const bands = [];
  let z = 0;
  (model && Array.isArray(model.layers) ? model.layers : []).filter((l) => l && l.side !== 'passive' && fin(l.h) && l.h > 0).forEach((l) => {
    if (z < g.D - 1e-9) bands.push({ top: z, bottom: Math.min(z + l.h, g.D), soil: book(l.id, l) });
    z += l.h;
  });
  const gw = model && fin(model.gws) && model.gws >= 0 && model.gws < g.D ? g.D - model.gws : null;
  return {
    bands, gw,
    g, b: g.b, D: g.D, H: num(g.H), T: num(g.T),
    footing: g.footing.map(xy), wall: g.wall.map(xy), soilA: face('active'), soilP: face('passive'),
    // Gelände wie die Erdlasten: hinter der Mauer mit betaActive (0 bei der Wahl „Wandrücken“), vor der Mauer mit β_p
    terrain: { x0: top[0], y0: top[1], slope: el ? Math.tan(num(el.betaActive) * DEG) : 0 },
    passive: { y: fin(yy.passiveSurface) ? yy.passiveSurface : null, slope: el ? Math.tan(num(el.betaPassive) * DEG) : 0 },
    axes: { toeL: 0, wallL: num(x.wallL), wallR: num(x.wallR), heelR: num(x.heelR, g.b) },
    wallTopY, plane, back,
    drop, tanS, key, low, soleAngle: drop > 0 ? num(g.soleAngle) : 0, soleY: (x) => (tanS > 0 ? -x * tanS : 0),
    axisY: wall.axis && fin(wall.axis.y) ? wall.axis.y : 0,
    concrete: [g.footing.map(xy), g.wall.map(xy), ...(key ? [key] : [])],
  };
}

// Ebene des Erddrucks gestrichelt einzeichnen, oben beschriftet (ohne Platz entfällt nur die Beschriftung)
function planeLine(shape, F, lab, size, { full = false } = {}) {
  if (!shape.plane) return '';
  const x = F.X(shape.plane.x);
  const yTop = F.Y(shape.plane.top);
  const yBot = F.Y(num(shape.plane.bottom));
  const out = ln(x, yBot, x, yTop - 4, P.ink, { w: 1.1, dash: '4 2.5', op: 0.8 });
  const short = { size: size - 1.5, color: P.ink };
  const name = L('Ebene', 'plane');
  const fall = Math.max(0, num(shape.terrain.slope)) * (richWidth(name, readable(short.size)) + 6); // so viel tiefer liegt das Gelände am Anfang des Worts
  // schmale Ferse: Rechts neben der Linie steht der Pfeil G_q – dann rechts von ihm, nicht links auf der Wand
  const spots = [{ x: x + 3, y: yTop - 5 }, ...[7, 11, 15].map((dx) => ({ x: x + dx, y: yTop - 5 })), { x: x - 3, y: yTop - 5, anchor: 'end' }, { x, y: yTop - 6, anchor: 'middle' }, { x: x + 3, y: yTop + size }, { x: x - 3, y: yTop + fall + size + 4, anchor: 'end' },
    ...[2, 3, 4].flatMap((k) => [{ x: x + 3, y: yTop + size + 12 * (k - 1) }, { x: x - 3, y: yTop + fall + size + 4 + 12 * (k - 1), anchor: 'end' }])]; // weiter unten an der Linie
  const long = L('Ebene durch das Fersenende', 'plane through the heel end');
  const fitsLong = x + 6 - richWidth(long, readable(short.size)) > F.X(num(shape.axes && shape.axes.wallR)) + 6;
  const longSpots = [...(fitsLong ? [{ x: x + 6, y: yTop - 6, anchor: 'end' }, { x, y: yTop - 6, anchor: 'middle' }] : []), { x: lab.W - 2, y: yTop - 6, anchor: 'end' }];
  if (num(shape.terrain.slope) > 0.02) {
    // Gelände steigt nach hinten: rechts der Ebene liefe seine Linie durch die Schrift, links davon liegt es tiefer
    longSpots.unshift({ x: x - 3, y: yTop - 6, anchor: 'end' });
    spots.unshift({ x: x - 3, y: yTop - 6, anchor: 'end' });
  }
  // steht „ü = …“ in dieser Zeile, der lange Name darüber
  if (full) longSpots.push(...longSpots.map((c) => ({ ...c, y: c.y - size - 5 })));
  if (!full || !lab.put(longSpots, long, short)) lab.put(spots, name, short);
  lab.block(x - 1, yTop, x + 1, yBot);
  return out;
}
const wallUsable = (wall) => !!(wall && wall.geometry && fin(wall.geometry.b) && wall.geometry.b > 0 && fin(wall.geometry.D) && wall.geometry.D > 0
  && Array.isArray(wall.geometry.footing) && wall.geometry.footing.length >= 3 && Array.isArray(wall.geometry.wall) && wall.geometry.wall.length >= 3);

// Rahmen: Meter → px. margins { left, right, top, bottom } in px, maxH Höhe des Schnitts in px
function wallFrame(shape, W, margins, maxH) {
  const pad = Math.max(0.12 * shape.b, 0.25);
  const xMin = -pad;
  // hinter der Mauer bzw. der Ebene mindestens rund 1 m Boden
  const xMax = shape.b + Math.max(pad, Math.min(1, 0.45 * shape.b));
  const yMax = Math.max(shape.D, shape.wallTopY, shape.terrain.y0, shape.plane ? shape.plane.top : 0);
  const yMin = Math.min(0, fin(shape.passive.y) ? shape.passive.y : 0, num(shape.low));
  const s = Math.min((W - margins.left - margins.right) / (xMax - xMin), maxH / Math.max(yMax - yMin, EPS));
  const x0 = margins.left + (W - margins.left - margins.right - (xMax - xMin) * s) / 2;
  const X = (x) => x0 + (x - xMin) * s;
  const Y = (y) => margins.top + (yMax - y) * s;
  // yb: Höhe der Spornspitze (y = 0), ya: Höhe der Kippachse, yLow: tiefster Punkt (geneigte Sohle, Schubnocke)
  return { s, X, Y, yb: Y(0), ya: Y(num(shape.axisY)), yLow: Y(yMin), xMin, xMax, H: Y(yMin) + margins.bottom };
}

// Grundbild: Boden unter der Sohle, Erde hinter und vor der Mauer, Beton, Geländelinien
function wallBase(shape, F, { soilOp = 0.7, ground = 8 } = {}) {
  const Pts = (list) => list.map(([x, y]) => [F.X(x), F.Y(y)]);
  let out = restFill(rectPts(F.X(F.xMin), F.yb, F.X(F.xMax), F.yLow + ground));
  const tx0 = shape.terrain.x0;
  const ty = (x) => shape.terrain.y0 + shape.terrain.slope * (x - tx0);
  // Hinterfüllung aus den Schichten des Modells: hinter der Ebene bzw. dem Fundament, ohne Ferse hinter der Wand
  const reach = shape.soilA.length ? Math.max(...shape.soilA.map((f) => Math.max(...f.points.map((p) => p[0])))) : -Infinity;
  const xs0 = reach >= shape.b - 1e-6 ? null : Math.min(shape.b, tx0);
  if (xs0 !== null) {
    shape.bands.forEach((band, i) => {
      const yTop = (x) => (i === 0 ? ty(x) : shape.D - band.top);
      const poly = [[xs0, yTop(xs0)], [F.xMax, yTop(F.xMax)], [F.xMax, shape.D - band.bottom], [xs0, shape.D - band.bottom]];
      out += soilFill(Pts(poly), band.soil, { op: soilOp });
    });
  }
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
  out += shape.concrete.map((poly) => concreteFill(Pts(poly))).join('');
  // Gelände hinter der Mauer (mit Neigung des Geländekeils) und vor der Mauer
  out += terrain(F.X(tx0), F.Y(ty(tx0)), F.X(F.xMax), F.Y(ty(F.xMax)));
  if (fin(shape.passive.y) && shape.passive.y > -EPS) {
    const xe = shape.passive.y >= 0 ? Math.min(shape.axes.wallL, shape.b) : 0;
    const py = (x) => shape.passive.y - shape.passive.slope * (xe - x);
    out += terrain(F.X(F.xMin), F.Y(py(F.xMin)), F.X(0), F.Y(py(0)));
  }
  // Sohle
  out += soleLine(shape, F, F.xMin, F.xMax);
  // Grundwasserspiegel hinter der Mauer: Linie mit ▽ (darunter gilt γ′)
  if (shape.gw !== null && shape.gw > 1e-6) {
    const yw = F.Y(shape.gw);
    const xw = F.X(F.xMax);
    out += ln(F.X(shape.axes.wallR), yw, xw, yw, P.water, { w: 1, dash: '6 2' }) + waterMark(xw - 8, yw);
  }
  return out;
}

// Gründungssohle als Linie: waagrecht vor der Mauer, entlang der (geneigten) Sohle, waagrecht hinter der Ferse
function soleLine(shape, F, xMin, xMax) {
  const opts = { w: 0.8, cls: 'gb-terrain' };
  if (!(shape.drop > 0)) return ln(F.X(xMin), F.yb, F.X(xMax), F.yb, P.layerLine, { ...opts, op: 0.6 });
  const yh = F.Y(-shape.drop);
  return `<g opacity="0.6">${pl([[F.X(xMin), F.yb], [F.X(0), F.yb], [F.X(shape.b), yh], [F.X(xMax), yh]], P.layerLine, opts)}</g>`;
}

// Beton für Beschriftungen sperren (Wand, Fundament und Nocke je für sich; auf der Erde dürfen sie stehen, mit Saum).
// Unter einer geneigten Sohle ist der Keil in Streifen gesperrt (der Boden unter der Sohle bleibt frei).
function blockWall(lab, shape, F, pad = 0) {
  const box = (poly) => {
    const xs = poly.map((p) => F.X(p[0]));
    const ys = poly.map((p) => F.Y(p[1]));
    lab.block(Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad);
  };
  box(shape.wall);
  if (shape.key) box(shape.key);
  if (!(shape.drop > 0)) {
    box(shape.footing);
    return;
  }
  box(shape.footing.map((p) => [p[0], Math.max(p[1], 0)]));
  const n = 6;
  for (let i = 0; i < n; i++) {
    const x1 = (shape.b * i) / n;
    const x2 = (shape.b * (i + 1)) / n;
    lab.block(F.X(x1) - pad, F.yb, F.X(x2) + pad, F.Y(shape.soleY(x2)) + pad);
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
  const sum = (use, all = (r) => r.use === use) => {
    const list = rows.filter((r) => r && r.kind === 'pressure' && all(r) && fin(r.F) && fin(r.M));
    const F = list.reduce((s, r) => s + Math.abs(r.F), 0);
    // Höhe der Resultierenden über der Kippachse: Hebel mit Vorzeichen (Anteile unter der Achse zählen negativ)
    const M = list.reduce((s, r) => s + (fin(r.lever) ? Math.abs(r.F) * r.lever : Math.abs(r.M)), 0);
    return F > EPS ? { F, lever: M / F } : null;
  };
  // slide: Erdwiderstand fürs Gleiten – auch wenn er beim Kippen nicht zählt (Schubnocke: Resultierende genau auf der
  // Höhe der Achse, Hebel 0); im Gleitbild fehlte sonst der Pfeil, obwohl H_d ihn enthält
  return { drive: sum('drive'), passive: sum('passive'), cohesion: sum('cohesion'), slide: sum('', (r) => r.side === 'passive') };
}

// Nummer einer Teilschicht wie in den Erddruck-Schritten: „1“, mit Teilung „1.2“ (piece ist schon 1-basiert). Eine
// Stelle für Lösungsweg (solution-wall.js: Erdlast-Tabelle, Zeichen der Druckanteile) und Skizzen.
export const pieceNr = (p) => (p && p.piece > 0 ? `${p.nr}.${p.piece}` : `${p ? p.nr : ''}`);

// Id eines Druckanteils für die Verknüpfung Rechnung ↔ Skizze (data-sk): E_aq1, E_ah1_R (Rechteck), E_ah1_D (Dreieck),
// E_c1, E_w1, E_ph1_D; mit Teilschicht E_ah1.2_R
export function pressureId(p) {
  const idx = pieceNr(p);
  if (p.side === 'water') return `E_w${idx}`;
  if (p.side !== 'passive' && p.type === 'cohesion') return `E_c${idx}`;
  if (p.side !== 'passive' && p.type === 'surcharge') return `E_aq${idx}`;
  const form = p.type === 'rect' ? '_R' : p.type === 'tri' ? '_D' : p.type === 'cohesion' ? '_c' : p.type === 'surcharge' ? '_q' : '';
  return `E_${p.side === 'passive' ? 'ph' : 'ah'}${idx}${form}`;
}

// Name eines Druckanteils wie solution-wall.js (E_ah1, E_ah1.2, E_aq1, E_c1, E_w1, E_ph1)
function pressureName(p) {
  const idx = pieceNr(p);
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
  const ya = fin(F.ya) ? F.ya : F.yb; // geneigte Sohle: die Achse liegt auf der Sohle, tiefer als die Spornspitze
  const row = (y) => [{ x: Math.max(2, ax - 6), y, anchor: 'start' }, { x: ax + 6, y, anchor: 'end' }, { x: ax, y, anchor: 'middle' }];
  const s = readable(size);
  const placed = lab.put([0, 3, 6, s + 2, s + 6].flatMap((d) => row(yText + d)), text, { size: s, color: P.active });
  return (placed ? ln(ax, ya + 4, ax, placed.y - s + 1, P.active, { w: 0.8, dash: '2 2' }) : '') + axisMark(ax, ya);
}

// ---------------------------------------------------------------- Verknüpfung Rechnung ↔ Skizze (Mauer)

// Teil der Skizze, der zu einer Zeile der Rechnung gehört (dort data-sk mit derselben Id), und seine Zusatzangaben
// (Hebelarm, Ordinaten …): im Ruhezustand unsichtbar und nicht im Druck (Verhalten und CSS: Skizzen-Infrastruktur)
const skG = (id, svg) => (svg ? `<g data-sk="${esc(id)}">${svg}</g>` : '');
// set: Name eines Satzes von Zusatzangaben, die gemeinsam gesetzt sind und darum zusammen erscheinen dürfen (sonst zeigt
// js/solution-ui.js calmDetails bei mehreren hervorgehobenen Teilen keine Zusatzangaben: Sie lägen übereinander)
const skD = (id, svg, set = '') => (svg ? `<g class="sk-detail" data-sk="${esc(id)}"${set ? ` data-sk-set="${esc(set)}"` : ''}>${svg}</g>` : '');
// Beschriftungen, die fn über lab setzt, als eigenes Stück SVG (für eine Gruppe) statt im gemeinsamen Topf
function grab(lab, fn) {
  const keep = lab.svg;
  lab.svg = '';
  const extra = fn() || '';
  const own = lab.svg;
  lab.svg = keep;
  return extra + own;
}
// Beschriftungen der Zusatzangaben: eigener Platzhalter. Sie erscheinen nur zusammen mit ihrem Teil, voll deckend über
// dem Schleier (js/solution-ui.js), der Rest des Bilds ist dann blass. Darum:
//   own   Kästchen dessen, was mit ihnen hervorgehoben ist (Name, Nummer, Punkt des Teils) – gesperrt, eine
//         Zusatzangabe überdeckt nie ihren eigenen Teil (Fehler 07.12.2026: „x = 0.267, y = 0.933“ auf dem Kreis „2“)
//   main  die Beschriftungen des Bilds – ihnen weicht die Zusatzangabe aus, solange es einen Platz gibt (Labels.soft)
//   maxY  untere Grenze: Eine Zusatzangabe macht das Bild nicht höher
function detailLabels(W, track, main = null, own = [], maxY = Infinity) {
  const lab = new Labels(W);
  if (main) lab.soft = main.boxes;
  lab.boxes.push(...own);
  lab.maxY = maxY;
  track.push(lab);
  return lab;
}
// Kästchen, die ein Teil in lab neu gesperrt hat (seit dem Stand n0 = lab.boxes.length davor)
const boxesSince = (lab, n0) => lab.boxes.slice(n0);
const boxAt = (x, y, r) => ({ x1: x - r, x2: x + r, y1: y - r, y2: y + r });
const lowest = (track) => Math.max(0, ...track.map((l) => l.bottom));

// Drehpfeil um (cx, cy) von a1 nach a2 in Grad (Bildschirm: wachsender Winkel = im Uhrzeigersinn ↻)
function turnArc(cx, cy, r, a1, a2, color, { w = 1.4, head = 6 } = {}) {
  const cw = a2 > a1;
  const back = ((head * 0.85) / r / DEG) * (cw ? 1 : -1);
  const at = (a) => [cx + r * Math.cos(a * DEG), cy + r * Math.sin(a * DEG)];
  const [x1, y1] = at(a1);
  const [x2, y2] = at(a2 - back);
  const [tx, ty] = at(a2);
  const ux = Math.cos((a2 - back) * DEG);
  const uy = Math.sin((a2 - back) * DEG);
  const hw = head * 0.45;
  return `<path d="M${r1(x1)},${r1(y1)}A${r1(r)},${r1(r)} 0 ${Math.abs(a2 - back - a1) > 180 ? 1 : 0} ${cw ? 1 : 0} ${r1(x2)},${r1(y2)}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`
    + `<path d="M${r1(tx)},${r1(ty)}L${r1(x2 + ux * hw)},${r1(y2 + uy * hw)}L${r1(x2 - ux * hw)},${r1(y2 - uy * hw)}Z" fill="${color}"/>`;
}
// Farbe nach dem Drehsinn des Moments (Rechenkern: M ≥ 0 dreht im Uhrzeigersinn = haltend)
const turnColor = (M) => (M >= 0 ? P.passive : P.active);

// ---------------------------------------------------------------- 4 Abmessungen und Kippachse

// Wer zuerst einen Platz bekommt, hängt von der Mauer ab: Bei kurzer Ferse braucht ihn Δh vor „ü“ und h_W, bei breiter Ferse
// h_W vor Δh, sonst Δh vor β oder wenigstens der Name „Δh“ vor β. Darum bei Bedarf alle Reihenfolgen zeichnen; es gilt
// die mit den wenigsten Zahlen unter dem Bild (ein Mass ohne Namen zählt dreifach), bei Gleichstand die frühere
const RAISE_ORDERS = ['first', 'last', 'beforeBeta', 'name'];
function dimensionsSketch(d) {
  let best = null;
  for (const order of RAISE_ORDERS) {
    const draft = dimensionsDraft(d, order);
    if (!best || draft.loose < best.loose) best = draft;
    if (!best.loose || !draft.raise) break;
  }
  return best.svg;
}

function dimensionsDraft(d, raiseOrder) {
  const wall = d.wall;
  const shape = wallShape(wall, d.model);
  const g = shape.g;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const size = 9;
  const topDim = fin(g.bWtop) && Math.abs(g.bWtop - num(g.bW)) > 1e-6;
  const ps = fin(shape.passive.y) && fin(g.H) ? shape.passive.y : null;
  // neue Formen: geneigte Sohle (rechts eine Spalte mehr: D_R bis zur Fersenunterkante), Schubnocke (links T_N)
  const inclined = shape.drop > 0;
  const kg = shape.key && g.key && fin(g.key.x) && fin(g.key.b) && fin(g.key.t) ? g.key : null;
  const keyLow = kg ? Math.min(...shape.key.filter((p) => Math.abs(p[0] - kg.x) < 1e-6).map((p) => p[1])) : 0; // Unterkante vorn
  const keyCol = kg && ps !== null && ps - keyLow > 1e-6;
  const crownDrop = fin(g.crownDrop) && Math.abs(g.crownDrop) > 1e-6 ? g.crownDrop : 0;
  const natural = 320 + (inclined ? 18 : 0) + (keyCol ? 30 : 0);
  const W = viewWidth(natural);
  // Am Handy rücken die Massketten zusammen: Mit den Rändern vom Bildschirm blieben der Mauer bei 278 px nur 86 px
  const tight = W < natural;
  const colStep = tight ? 23 : 26; // Abstand der Massketten rechts
  const edgeGap = keyCol ? (tight ? 17 : 38) : 12; // Abstand der Kette links vom Bild
  const F = wallFrame(shape, W, { left: ps !== null ? (keyCol ? 62 + edgeGap : 66) : 22, right: inclined ? (tight ? 74 : 92) : (tight ? 62 : 66), top: topDim || crownDrop ? 30 : 20, bottom: 74 }, 165);
  const lab = new Labels(W);
  const track = [lab];
  let body = wallBase(shape, F, { soilOp: 0.6 });
  let top = '';
  blockWall(lab, shape, F);
  const yb = F.yb;
  const yUnder = Math.max(yb, F.yLow);
  const ySole = (x) => F.Y(shape.soleY(x));
  const v = (val) => nf(val, m);
  const pp = wall.pressurePlane;
  const axis = wall.axis && fin(wall.axis.x) ? wall.axis : { x: 0, key: 'toeL' };
  // Achsenkreuz an der Spornspitze (x nach rechts, y nach oben) und die Linie zur Kippachse: Plätze zuerst belegen
  const ox = F.X(0);
  body += arrow(ox, yb, ox + 20, yb, P.ink, { w: 1, head: 4 }) + arrow(ox, yb, ox, yb - 20, P.ink, { w: 1, head: 4 });
  // y steht links des Pfeils; steht dort die Masslinie von h_FL, rechts davon
  const hFLdim = num(g.bL) > 1e-6 && fin(g.hFL) && g.hFL > 1e-6 && Math.abs(g.hFL - num(g.hFM)) > 1e-6;
  // x steht unter der Pfeilspitze; beginnt dort die Schubnocke, über ihr (stand sonst in der Nocke)
  // – ebenso, wenn dort eine Hilfslinie der Masskette hinunterläuft (schmaler Sporn)
  const xUp = (!!kg && F.X(kg.x) < ox + 32) || [num(g.bL), num(g.bL) + num(g.bW)].some((x) => F.X(x) > ox + 19 && F.X(x) < ox + 31);
  const yx = xUp ? yb - 3 : yb + size - 1;
  // y darf auf keiner Betonkante stehen: Bei kleinem Massstab lag es auf der Vorderkante der Wand
  const yBox = (c) => ({ x1: c.anchor === 'end' ? c.x - 7 : c.x - 1, x2: c.anchor === 'end' ? c.x + 1 : c.x + 7, y1: c.y - 7, y2: c.y + 3.5 });
  const onEdge = (b) => shape.concrete.some((poly) => poly.some((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const [xa, ya, xc, yc] = [F.X(p[0]), F.Y(p[1]), F.X(q[0]), F.Y(q[1])];
    const n = Math.max(1, Math.ceil(Math.hypot(xc - xa, yc - ya)));
    for (let k = 0; k <= n; k++) {
      const x = xa + ((xc - xa) * k) / n;
      const y = ya + ((yc - ya) * k) / n;
      if (x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2) return true;
    }
    return false;
  }));
  const ySpots = [...(hFLdim ? [] : [{ x: ox - 3, y: yb - 21, anchor: 'end' }]), { x: ox + 3, y: yb - 21 }, { x: ox + 3, y: yb - 14 }, { x: ox + 3, y: yb - 9 }, { x: ox + 3, y: yb - 27 }, { x: ox - 3, y: yb - 24, anchor: 'end' }];
  const yAt = ySpots.find((c) => !onEdge(yBox(c))) || ySpots[0];
  body += txt(ox + 22, yx, 'x', { size: readable(size - 1), color: P.ink }) + txt(yAt.x, yAt.y, 'y', { size: readable(size - 1), color: P.ink, anchor: yAt.anchor || 'start' });
  lab.block(ox + 20, yx - size + 1, ox + 29, yx + 2);
  lab.block(ox - 10, yb - 30, ox - 1, yb - 19);
  const toeAxis = Math.abs(axis.x) < 1e-6;
  // Masskette unten: b_L | b_W | b_R, mit Nocke darunter a_N | b_N, zuunterst b
  const x1 = num(g.bL);
  const x2 = x1 + num(g.bW);
  const x3 = shape.b;
  const yK = yUnder + 20;
  const y1 = kg ? yK + 36 : yUnder + 27; // Platz für die Masszahlen zwischen dem „x“ des Achsenkreuzes und der Kette
  const y2 = y1 + 42;
  const yText = y2 + 22;
  if (toeAxis) lab.block(ox - 10.5, yb + 8, ox - 7.5, yText);
  else lab.block(F.X(axis.x) - 1.5, F.ya, F.X(axis.x) + 1.5, yText - size);
  // Zahl ohne freien Platz (kleine Teile, lange Zahlen am Handy): Am Mass steht nur der Name, die Zahl in einer Zeile unter
  // dem Bild. Vorher fiel sie weg oder stand quer auf den Masslinien (Prüfrunde 20.12.2026)
  const under = [];
  const dimText = { size, color: DIM_STYLE.text, cls: 'dim-text' };
  const toNote = (text, style = dimText) => { under.push([text, style]); return null; };
  let nameless = 0;
  const onMark = (place, text, sym, style) => {
    const spot = place(text) || lab.overHair(() => place(text)) || toNote(text, style) || place(sym) || lab.overHair(() => place(sym));
    if (!spot) nameless++;
    return spot;
  };
  const wt = g.wallTop && g.wallTop.left && g.wallTop.right ? g.wallTop : null;
  const tops = wt ? [num(wt.left.x), num(wt.right.x)] : shape.wall.filter((p) => Math.abs(p[1] - shape.wallTopY) < 1e-6).map((p) => p[0]);
  const topText = topDim && tops.length >= 2 ? `b_{${L('Wo', 'Wt')}} = ${v(g.bWtop)}` : '';
  // geneigtes Gelände: Δh = b_β · tan β an der Ebene (z = 0 an der Wand, z = −Δh an der Ebene). Passt seine Zahl neben die
  // Masslinie, kommt sie zuerst: Bei kurzer Ferse nahm „ü = …“ ihr den Platz, und Δh blieb ohne Zahl
  const raise = shape.plane && pp && fin(pp.raise) && Math.abs(pp.raise) > 1e-6 && fin(pp.run)
    ? { xp: F.X(shape.plane.x), xW: F.X(shape.plane.x - pp.run), yP: F.Y(shape.plane.top), yW: F.Y(shape.plane.top - pp.raise) } : null;
  const terrainEnd = [F.X(F.xMax), F.Y(shape.terrain.y0 + shape.terrain.slope * (F.xMax - shape.terrain.x0))];
  const putRaise = (cands, t) => {
    // Geländelinie und rechte Massketten sperren, solange Δh seinen Platz sucht (die Ketten kommen später ins Bild)
    const n0 = lab.boxes.length;
    lab.blockLine([[raise.xp, raise.yP], terrainEnd], 1);
    for (let k = 0; k < (inclined ? 3 : 2); k++) lab.block(F.X(F.xMax) + 8 + k * colStep, F.Y(shape.D), F.X(F.xMax) + 12 + k * colStep, yb);
    const temp = lab.boxes.slice(n0);
    const spot = lab.put(cands, t, { size, color: HL(), weight: 600 });
    lab.boxes = lab.boxes.filter((o) => !temp.includes(o));
    return spot;
  };
  const raiseMid = raise ? [3, 2, 1].map((dy) => ({ x: raise.xp + 10, y: (raise.yW + raise.yP) / 2 + dy })) : [];
  const raiseValue = raise ? `Δh = ${v(Math.abs(pp.raise))}` : '';
  // nur „Δh“: auch etwas tiefer und weiter rechts an der Masslinie
  const raiseName = raise ? [0, 2, 4, 6].flatMap((dy) => [0, 4].map((dx) => ({ x: raiseMid[0].x + dx, y: raiseMid[0].y + dy }))) : [];
  let raiseText = '';
  if (raise) {
    lab.block(raise.xp + 4, Math.min(raise.yW, raise.yP), raise.xp + 8, Math.max(raise.yW, raise.yP));
    raiseText = grab(lab, () => {
      if (raiseOrder === 'first') putRaise(raiseMid, raiseValue);
      else if (raiseOrder === 'name' && putRaise(raiseName, 'Δh')) toNote(raiseValue, { size, color: HL(), weight: 600 });
    });
  }
  // Kronenüberstand über dem Gelände, vor der Ebene: Ihr langer Name nahm „ü“ am Handy den Platz
  if (fin(g.crown) && g.crown > 1e-6 && tops.length) {
    const xc = F.X(Math.max(...tops)) + 6;
    const yT = F.Y(shape.terrain.y0);
    const yC = F.Y(wt ? wt.right.y : shape.wallTopY);
    const sym = L('ü', 'h_c');
    lab.block(xc - 2, yC - 3, xc + 2, yT + 3);
    // kleiner Überstand: über der Geländelinie (sie steigt bei β > 0 unter der Schrift an)
    const rise = Math.max(0, num(shape.terrain.slope));
    const yFree = (t) => yT - 5 - rise * (richWidth(t, readable(size - 1)) + 10);
    // „b_Wo = …“ steht mittig über der Krone: auf gleicher Höhe beginnt „ü“ erst rechts davon
    const xFree = (y) => (topText && y < yC - 2 ? Math.max(xc + 4, F.X((Math.min(...tops) + Math.max(...tops)) / 2) + richWidth(topText, readable(size)) / 2 + 5) : xc + 4);
    onMark((t) => lab.put([Math.min((yT + yC) / 2 + 3, yFree(t)), Math.min(yC - 3, yFree(t))].map((y) => ({ x: xFree(y), y })), t, { size: size - 1, color: DIM_STYLE.text, cls: 'dim-text' }), `${sym} = ${v(g.crown)}`, sym);
    body += dimV(xc, yT, yC);
  }
  // Ebene des Erddrucks vor den Massen (ihre Linie ist gesperrt, die Masse weichen aus). Über der Mauerkrone bleibt Platz für
  // b_Wo: Am Handy stand dort der lange Name der Ebene, und b_Wo blieb ohne Zahl
  const boxes0 = lab.boxes.length;
  if (topText) {
    const mid = (F.X(Math.min(...tops)) + F.X(Math.max(...tops))) / 2;
    const half = richWidth(topText, SKETCH_MIN_FONT) / 2 + 3;
    lab.block(mid - half, F.Y(shape.wallTopY) - 24, mid + half, F.Y(shape.wallTopY) - 8);
  }
  const reserved = lab.boxes.length - boxes0;
  top += skG('plane', grab(lab, () => {
    if (shape.plane) return planeLine(shape, F, lab, size, { full: true });
    // ohne Ebene wirkt der Erddruck am Wandrücken (und an der Fundamentkante darunter): diese Linie betonen
    const ys = shape.wall.map((p) => p[1]);
    const rightAt = (y) => Math.max(...shape.wall.filter((p) => Math.abs(p[1] - y) < 1e-6).map((p) => p[0]));
    const yLo = Math.min(...ys);
    const yTopR = g.wallTop && g.wallTop.right && fin(g.wallTop.right.y) ? g.wallTop.right.y : Math.max(...ys);
    const xTopR = g.wallTop && g.wallTop.right && fin(g.wallTop.right.x) ? g.wallTop.right.x : rightAt(Math.max(...ys));
    const yHi = Math.min(yTopR, shape.terrain.y0);
    const xLo = rightAt(yLo);
    const xHi = xLo + (xTopR - xLo) * ((yHi - yLo) / Math.max(yTopR - yLo, EPS));
    lab.put([{ x: F.X(xHi) + 5, y: F.Y(yHi) + size + 4 }, { x: F.X(xHi) + 5, y: F.Y((yLo + yHi) / 2) }], L('Wandrücken', 'back of the wall'), { size: size - 1.5, color: P.ink });
    return pl([[F.X(xHi) + 1.5, F.Y(yHi)], [F.X(xLo) + 1.5, F.Y(yLo)]], P.ink, { w: 1.6, dash: '4 2.5' });
  }));
  lab.boxes.splice(boxes0, reserved);
  const sideText = (x, y1p, y2p, sym, val, opts) => onMark((t) => dimVLabel(lab, x, y1p, y2p, t, opts), `${sym} = ${v(val)}`, sym,
    opts.color ? { size, color: opts.color, weight: 600 } : dimText);
  // die Zeile der Kippachse gehört ihr (sie kommt zuletzt und weicht nicht aus)
  const axisText = `${L('Kippachse', 'overturning axis')}: x_K = ${v(axis.x)}`;
  const axisRow = toeAxis ? { x1: 0, x2: Math.max(2, ox - 12) + richWidth(axisText, readable(size)) + 2, y1: yText - size - 1, y2: yText + 3 } : null;
  if (axisRow) lab.boxes.push(axisRow);
  // Hilfslinien der Ketten: erst am Schluss gezeichnet und unter jeder Zahl unterbrochen, wie auf einem Bauplan
  const hairs = [];
  const hairLines = (svg) => svg.replace(/<!--hair(\d+)-->/g, (_, k) => {
    const { x, y1: from, y2: to } = hairs[k];
    const gaps = lab.boxes.filter((o) => o.text && o.x1 < x && x < o.x2 && o.y2 > from && o.y1 < to).sort((o, p) => o.y1 - p.y1);
    let out = '';
    let y = from;
    for (const o of gaps) {
      if (o.y1 - y > 3) out += extLine(x, y, x, o.y1);
      y = Math.max(y, o.y2);
    }
    return to - y > 3 || !gaps.length ? out + extLine(x, y, x, to) : out;
  });
  // schmale Teile: Zahl abwechselnd über und unter der Kette
  const chainRow = (y, chain, yFrom) => {
    const ticks = [...new Set([chain[0][0], ...chain.map((c) => c[1])])];
    let out = dimLine(F.X(ticks[0]) - 3, y, F.X(ticks[ticks.length - 1]) + 3, y) + ticks.map((x) => dimSlash(F.X(x), y, false, { k: 0.62 })).join('');
    out += ticks.map((x) => `<!--hair${hairs.push({ x: F.X(x), y1: yFrom(x) + 3, y2: y + 3 }) - 1}-->`).join('');
    ticks.forEach((x) => lab.block(F.X(x) - 1, yFrom(x) + 3, F.X(x) + 1, y - 2, true)); // eine schmale Zahl stand auf zwei Hilfslinien
    lab.block(F.X(ticks[0]) - 3, y - 2, F.X(ticks[ticks.length - 1]) + 3, y + 2);
    // zuerst die Zahlen, die an ihrem Teil Platz haben: Sonst nahm b_L mit seiner Hinweislinie b_W den Platz weg
    let below = false;
    const rest = [];
    chain.forEach(([a, b, sym, val]) => {
      const text = `${sym} = ${v(val)}`;
      const narrow = richWidth(text, size) + 4 > F.X(b) - F.X(a);
      if (!dimHLabel(lab, F.X(a), F.X(b), y, text, { size, below: narrow && below })) rest.push([a, b, text, sym]);
      below = narrow ? !below : false;
    });
    rest.forEach(([a, b, text, sym]) => {
      // kein Platz an der Kette: darunter, mit feinem Strich zur Mitte des Teils
      const xm = (F.X(a) + F.X(b)) / 2;
      const xEnd = F.X(ticks[ticks.length - 1]) + 6;
      const xStart = F.X(ticks[0]) - 6;
      // der erste Teil links neben die Kette (auch jenseits der Linie zur Kippachse), die anderen rechts daneben
      const left = [{ x: xStart, y: y + 3, anchor: 'end', free: true }, { x: xStart - 8, y: y + 3, anchor: 'end', free: true }, { x: xStart - 8, y: y + size + 4, anchor: 'end', free: true }];
      const right = [{ x: xEnd, y: y + size + 9, free: true }, { x: xEnd, y: y - size + 1, free: true }];
      const placed = lab.put([{ x: xm + 8, y: y + 2 * size + 3 }, { x: xm - 8, y: y + 2 * size + 3, anchor: 'end' }, ...(a === ticks[0] ? [...left, ...right] : [...right, ...left])], text, { size, color: DIM_STYLE.text, cls: 'dim-text' });
      if (placed && !placed.free) out += ln(xm, y + 2, xm + (placed.anchor === 'end' ? -6 : 6), y + size + 4, DIM_STYLE.text, { w: 0.6 });
      if (!placed) onMark((t) => dimHLabel(lab, F.X(a), F.X(b), y, t, { size }), text, sym);
    });
    return out;
  };
  const chain = [[0, x1, 'b_L', g.bL], [x1, x2, 'b_W', g.bW], [x2, x3, 'b_R', g.bR]].filter((c) => c[1] - c[0] > 1e-6);
  top += skG('b', grab(lab, () => {
    let out = chainRow(y1, chain, ySole);
    out += dimH(F.X(0), F.X(x3), y2);
    lab.block(F.X(0) - 3, y2 - 2, F.X(x3) + 3, y2 + 2);
    onMark((t) => dimHLabel(lab, F.X(0), F.X(x3), y2, t, { size }), `b = ${v(x3)}`, 'b');
    return out;
  }));
  // Schubnocke: a_N | b_N unter der Kette, t_N an der Vorderkante. Vor den Höhen rechts: t_N hat nur einen
  // Platz, h_FM und Δh_s haben mehrere
  let keyPart = '';
  if (kg) {
    keyPart = skG('key', grab(lab, () => {
      const kc = [[0, kg.x, 'a_N', kg.x], [kg.x, kg.x + kg.b, 'b_N', kg.b]].filter((c) => c[1] - c[0] > 1e-6);
      const xk2 = kg.x + kg.b;
      const xt = F.X(xk2) + 5;
      const yT1 = ySole(xk2);
      const yT2 = yT1 + kg.t * F.s;
      let out = dimV(xt, yT1, yT2, { color: HL() });
      lab.block(xt - 2, yT1, xt + 2, yT2);
      const text = `t_N = ${v(kg.t)}`;
      const xl = F.X(kg.x) - 4;
      if (ps !== null) {
        // die Massketten links (T, H, T_N) kommen später: t_N stand bei einer Nocke ganz vorn quer auf ihnen
        const xT = F.X(F.xMin) - edgeGap;
        lab.block(xT - 2, F.Y(shape.D), xT + 2, Math.max(yb, F.Y(ps)));
        if (keyCol) lab.block(xT - 9, F.Y(ps), xT - 5, F.Y(keyLow));
        if (hFLdim) lab.block(ox - 6, F.Y(g.hFL) - 4, ox - 4, yb + 4); // ebenso die Masslinie von h_FL
      }
      const tStyle = { size, color: HL(), weight: 600 };
      const tSpots = [{ x: xt + 4, y: yT2 + 3 }, { x: xt + 4, y: yT2 + size + 1 }, { x: xt + 4, y: (yT1 + yT2) / 2 + 3 }, { x: xl, y: (yT1 + yT2) / 2 + 3, anchor: 'end' }, { x: xl, y: yT2 + 3, anchor: 'end' }];
      onMark((t) => lab.put(tSpots, t, tStyle), text, 't_N', tStyle);
      out += chainRow(yK, kc, (x) => (x < kg.x - 1e-6 ? ySole(x) : Math.max(...shape.key.filter((p) => Math.abs(p[0] - x) < 1e-6).map((p) => F.Y(p[1])))));
      return out;
    }));
  }
  // rechts aussen: Kette h_FM | h_W (geneigte Sohle: darunter Δh_s), daneben D; mit geneigter Sohle dazwischen D_R
  const xr1 = F.X(F.xMax) + 10;
  const xrR = xr1 + colStep;
  const xr2 = inclined ? xrR + colStep : xrR;
  const hFM = num(g.hFM);
  const yFM = F.Y(hFM);
  const yD = F.Y(shape.D);
  const yH = F.Y(-shape.drop);
  if (inclined) {
    lab.block(xrR - 2, yD, xrR + 2, yH);
    lab.block(xr1 - 2, yb, xr1 + 2, yH);
  }
  let fmName = null;
  top += skG('D', grab(lab, () => {
    let out = dimLine(xr1, yb + 3, xr1, yD - 3) + [yb, yFM, yD].map((y) => dimSlash(xr1, y, true, { k: 0.62 })).join('');
    out += extLine(F.X(x2) + 3, yFM, xr1 + 3, yFM) + extLine(F.X(F.xMax) + 2, yD, xr2 + 3, yD) + extLine(F.X(F.xMax) + 2, yb, xr2 + 3, yb);
    lab.block(xr1 - 2, yD, xr1 + 2, yb);
    out += dimV(xr2, yb, yD);
    lab.block(xr2 - 2, yD, xr2 + 2, yb);
    sideText(xr2, yb, yD, 'D', shape.D, { size, side: 'right' });
    sideText(xr1, yFM, yD, 'h_W', g.hW, { size, side: 'right' });
    if (hFM > 1e-6) {
      const below = [size + 3, 2 * size + 5, ...[3, 4, 5, 6].map((k) => k * (size + 4))].flatMap((dy) => [{ x: xr1 - 3, y: yb + dy }, { x: W - 3, y: yb + dy, anchor: 'end' }]);
      const turned = { x: xr1 + size + 1, y: (yb + yFM) / 2, anchor: 'middle', rotate: true };
      const spot = lab.put(inclined ? [turned, ...below] : [...below, turned], `h_{FM} = ${v(hFM)}`, dimText);
      if (!spot) toNote(`h_{FM} = ${v(hFM)}`);
      // steht die Zahl weiter unten, trägt auch die Masslinie den Namen (nach α_s, das keinen anderen Platz hat)
      if (!spot || spot.y > yb + 2 * size + 8) fmName = [turned, { x: xr1 + 4, y: (yb + yFM) / 2 + 3 }];
    }
    return out;
  }));
  if (inclined) {
    // Tiefe der Fersenunterkante D_R = D + Δh_s (bis dorthin reicht der aktive Erddruck)
    top += skG('D_R', grab(lab, () => {
      sideText(xrR, yH, yD, 'D_R', shape.D + shape.drop, { size, side: 'right', color: HL() });
      return dimV(xrR, yH, yD, { color: HL() }) + extLine(F.X(F.xMax) + 2, yH, xrR + 3, yH);
    }));
    top += skG('drop', grab(lab, () => {
      // Sohlneigung: Bogen an der Spornspitze zwischen der Waagrechten und der Sohle; Absenkung der Ferse rechts
      const r = clamp(shape.b * F.s * 0.42, 22, 52);
      let out = ln(ox, yb, F.X(x3), yb, P.muted, { w: 0.8, dash: '3 2' });
      const arc = arcSvg(ox, yb, r, [1, 0], [1, shape.tanS], HL(), { w: 1.1 });
      out += arc.svg;
      // Δh_s vor α_s: Nur Δh_s hat seinen festen Platz am Ende der Masslinie
      const rows = [1.2, 1.5, 2, 3, 4, 5].map((k) => k * (size + 4)); // die Zeilen darunter, rechts der Masskette
      const dStyle = { size, color: HL(), weight: 600 };
      const dText = `Δh_s = ${v(shape.drop)}`;
      const dSpot = lab.put([{ x: xr1 - 3, y: yH + size + 3 }, { x: xr1 + 5, y: (yb + yH) / 2 + 3 }, { x: xr1 - 3, y: yH + 2 * size + 5 }, ...rows.flatMap((dy) => [{ x: xr1 - 3, y: yH + size + 3 + dy }, { x: W - 3, y: yH + size + 3 + dy, anchor: 'end' }])],
        dText, dStyle);
      if (!dSpot) {
        toNote(dText, dStyle);
        lab.put([{ x: xr1 + 5, y: (yb + yH) / 2 + 3 }, { x: xr1 - 3, y: (yb + yH) / 2 + 3, anchor: 'end' }, { x: xr1 - 3, y: yH + size + 3 }, { x: xr1 + 1, y: yH + size + 3, anchor: 'end' }], 'Δh_s', dStyle);
      }
      const aText = `α_s = ${ang(shape.soleAngle)}°`;
      const aw = richWidth(aText, size, 600) + 4;
      const under = (x) => ({ x, y: ySole((x - ox + aw) / F.s + shape.b / 6) + size + 1 });
      const keyText = kg ? `t_N = ${v(kg.t)}` : ''; // steht rechts der Nocke
      const xa0 = kg ? Math.max(ox + r + 4, F.X(kg.x + kg.b) + 14 + richWidth(keyText, SKETCH_MIN_FONT, 600)) : ox + r + 4;
      lab.put([under(xa0), under(xa0 + 12), under(xa0 + 26), under(xa0 + 46), under(ox + r * 0.6)], aText, { size, color: HL(), weight: 600 })
        || lab.put([{ x: ox + r + 5, y: yb - 4 }], aText, { size, color: HL(), weight: 600, force: true }); // kein Platz unter der Sohle: neben dem Bogen im Beton
      out += dimLine(xr1, yb - 3, xr1, yH + 3, { color: HL() }) + dimSlash(xr1, yH, true, { k: 0.62, color: HL() });
      return out;
    }));
  }
  if (fmName) top += skG('D', grab(lab, () => { lab.put(fmName, 'h_{FM}', dimText); }));
  const chainFeet = []; // unterste Schrägstriche der Ketten links (T | H und T_N)
  // links: Kette T | H (Geländesprung von der Sohle der Baugrube bis OK Gelände)
  if (ps !== null) {
    const xl = F.X(F.xMin) - edgeGap;
    const yP = F.Y(ps);
    const xl2 = xl - 7;
    const yKb = F.Y(keyLow);
    if (keyCol) lab.block(xl2 - 2, yP, xl2 + 2, yKb);
    // unter der Sohle steht „h_FL = …“ neben seiner Kante: „T = …“ nahm bei niedrigen Mauern den Platz
    const s8 = readable(size - 1);
    if (ps > 1e-6) chainFeet.push({ x1: xl - 4, x2: xl + 4, y1: yb - 4, y2: yb + 5 });
    if (keyCol) chainFeet.push({ x1: xl2 - 4, x2: xl2 + 4, y1: yKb - 4, y2: yKb + 5 });
    const flBox = hFLdim ? lab.boxOf({ x: ox - 12, y: yb + size + (chainFeet.length ? 6 : 2), anchor: 'end' }, richWidth(`h_{FL} = ${v(g.hFL)}`, s8), s8) : null;
    // Einbindung bis zur Unterkante der Nocke: Plätze der Zahl unten an ihrer Linie
    const nStyle = { size, color: HL(), weight: 600 };
    const nSpots = [...[3, 5, 7, 9].map((d) => ({ x: xl2 - 4, y: yKb + d, anchor: 'end' })), { x: xl2 + 2, y: yKb + size + 4, anchor: 'end' }, { x: xl2 + 6, y: yKb + size + 4 }, { x: 2, y: yKb + size + 4 }];
    const nText = `T_N = ${v(ps - keyLow)}`;
    top += skG('T', grab(lab, () => {
      const marks = ps > 1e-6 ? [yb, yP, yD] : [yP, yD];
      let out = dimLine(xl, Math.max(...marks) + 3, xl, Math.min(...marks) - 3) + marks.map((y) => dimSlash(xl, y, true, { k: 0.62 })).join('');
      out += marks.map((y) => extLine(F.X(F.xMin) - 2, y, xl - 3, y)).join('');
      lab.block(xl - 2, Math.min(...marks), xl + 2, Math.max(...marks));
      lab.block(xl - 4, yD - 4, xl + 4, yD + 4); // Schrägstrich am oberen Ende: „Δh_K“ stiess daran
      const before = lab.boxes.length;
      sideText(xl, yP, yD, 'H', g.H, { size, side: 'left' });
      // Abstand zum gedrehten „H = …“: „T = …“ stand sonst direkt darunter, wie eine Beschriftung „H … T“
      const around = lab.boxes.slice(before).map((o) => ({ ...o, y1: o.y1 - 5, y2: o.y2 + 5 }));
      const spaced = (fn) => {
        lab.boxes.push(...around);
        const out = fn();
        lab.boxes = lab.boxes.filter((o) => !around.includes(o));
        return out;
      };
      if (ps > 1e-6) {
        const tText = `T = ${v(shape.T)}`;
        const xT = keyCol ? xl2 : xl;
        const tSpot = () => dimVLabel(lab, xT, yb, yP, tText, { size, side: 'left' });
        const withFl = (fn) => {
          if (flBox) lab.boxes.push(flBox);
          const out = fn();
          if (flBox) lab.boxes.splice(lab.boxes.indexOf(flBox), 1);
          return out;
        };
        const onLine = () => withFl(() => tSpot() || lab.overHair(tSpot));
        // kurze Kette ohne freien Platz: neben ihrer Mitte, links der Schrägstriche; dort weicht „h_FL = …“ nach unten aus
        const beside = (...ds) => (flBox && yb - yP < richWidth(tText, readable(size)) + 6 ? lab.put(ds.map((d) => ({ x: xT - d, y: (yb + yP) / 2 + readable(size) * 0.35, anchor: 'end' })), tText, dimText) : null);
        // der Reihe nach, erst mit Abstand zu „H = …“, dann ohne
        const tries = [() => spaced(onLine), () => spaced(() => beside(8, 6)), onLine, () => beside(8, 6, 4)];
        // über der Kette: In der Mitte nimmt „T = …“ bei flacher Nocke „T_N = …“ den Platz
        const above = () => withFl(() => lab.put([{ x: xT - 4, y: yP - 4, anchor: 'end' }], tText, dimText));
        const keyTries = [tries[0], () => spaced(above), ...tries.slice(1)];
        // mit Nocke zuerst nur Plätze, bei denen auch „T_N = …“ noch an seine Linie passt: neben „h_FL = …“, sonst an
        // dessen Stelle (dann weicht „h_FL = …“ aus)
        const keyFits = (beFl) => (fn) => {
          const was = { n: lab.boxes.length, svg: lab.svg, bottom: lab.bottom };
          const back = (o) => {
            lab.boxes.length = o.n;
            lab.svg = o.svg;
            lab.bottom = o.bottom;
          };
          if (!fn()) return false;
          const placed = { n: lab.boxes.length, svg: lab.svg, bottom: lab.bottom };
          const key = () => lab.put(nSpots, nText, nStyle);
          const free = beFl ? withFl(key) : key();
          back(free ? placed : was);
          return Boolean(free);
        };
        if (!(keyCol && (keyTries.some(keyFits(true)) || keyTries.some(keyFits(false)))) && !tries.some((fn) => fn())) withFl(() => sideText(xT, yb, yP, 'T', shape.T, { size, side: 'left' }));
      }
      return out;
    }));
    if (keyCol) {
      // Einbindung bis zur Unterkante der Nocke (so tief reicht der Erdwiderstand): zweite Linie dicht neben der Kette
      top += skG('T_N', grab(lab, () => {
        if (!lab.put(nSpots, nText, nStyle)) {
          toNote(nText, nStyle);
          lab.put(nSpots, 'T_N', nStyle);
        }
        lab.block(xl2 - 3, yKb - 1, F.X(kg.x) - 2, yKb + 1); // die Hilfslinie: „h_FL = …“ stand auf ihr
        return dimV(xl2, yKb, yP, { color: HL() }) + extLine(F.X(kg.x) - 2, yKb, xl2 - 3, yKb);
      }));
    }
  }
  top += keyPart;
  // obere Wandbreite, wenn sie von b_W abweicht
  if (topText) {
    const yt = F.Y(shape.wallTopY) - 8;
    const ext = wt ? [[F.X(wt.left.x), F.Y(wt.left.y) - 2], [F.X(wt.right.x), F.Y(wt.right.y) - 2]] : [[F.X(Math.min(...tops)), F.Y(shape.wallTopY) - 2], [F.X(Math.max(...tops)), F.Y(shape.wallTopY) - 2]];
    body += dimH(F.X(Math.min(...tops)), F.X(Math.max(...tops)), yt, { ext });
    lab.block(F.X(Math.min(...tops)) - 3, yt - 2, F.X(Math.max(...tops)) + 3, yt + 2);
    onMark((t) => dimHLabel(lab, F.X(Math.min(...tops)), F.X(Math.max(...tops)), yt, t, { size }), topText, `b_{${L('Wo', 'Wt')}}`);
  }
  // schräge Mauerkrone: Höhenunterschied der beiden oberen Wandecken (luftseitig gemessen)
  if (crownDrop && wt) {
    top += skG('crown', grab(lab, () => {
      const xc = F.X(wt.left.x) - 7;
      const yL = F.Y(wt.left.y);
      const yR = F.Y(wt.right.y);
      const yHi = Math.min(yL, yR);
      const yLo = Math.max(yL, yR);
      const from = yL < yR ? F.X(wt.left.x) : F.X(wt.right.x);
      // die Masslinie mit ihren Schrägstrichen und die Hilfslinie der höheren Ecke sperren: Die Zahl stand auf ihnen
      lab.block(xc - 4, yHi - 4, xc + 4, yLo + 4);
      lab.block(xc - 3, yHi - 1, from, yHi + 1);
      const text = `Δh_K = ${v(Math.abs(crownDrop))}`;
      const opts = { size, color: HL(), weight: 600 };
      const left = [{ x: xc - 6.5, y: (yL + yR) / 2 + 3, anchor: 'end' }, { x: xc - 6.5, y: yHi - 3, anchor: 'end' }, { x: xc - 6.5, y: yLo + size + 2, anchor: 'end' }];
      const above = [12, 16, 21, 26, 30].flatMap((d) => [...[1, 5, 9, 13].map((dx) => ({ x: xc - dx, y: yHi - d, anchor: 'end' })), { x: 2, y: yHi - d }]);
      const placed = lab.put(left, text, opts) || lab.put(above, text, opts) || lab.put(left.slice(0, 1), text, { ...opts, force: true });
      // steht die Zahl weiter oben: feine Hinweislinie zur Masslinie
      const lead = placed && placed.y < yHi - 8 ? ln(xc, yHi - 4, Math.min(xc, placed.box.x2 - 3), placed.y + 4, HL(), { w: 0.6 }) : '';
      // Hilfslinie von der höheren Ecke zur Masslinie
      return ln(xc - 3, yHi, from, yHi, P.muted, { w: 0.8, dash: '2 2' }) + dimV(xc, yL, yR, { color: HL() }) + lead;
    }));
  }
  // Fundamenthöhen an den Kanten, wenn sie von h_FM abweichen: Masslinie neben der Kante, Zahl daneben oder – wenn
  // dort die äusseren Massketten stehen – unter der Sohle neben der Kante
  const edge = (x, h, sym, side) => {
    if (!fin(h) || !(h > 1e-6) || Math.abs(h - hFM) < 1e-6) return;
    const xe = F.X(x) + side * 5;
    const anchor = side > 0 ? 'start' : 'end';
    const yE = F.Y(shape.soleY(x));
    const yu = Math.max(yE, yb);
    const air = side < 0 && ps !== null ? [{ x: xe - 3, y: F.Y(Math.max(h, ps)) - 4, anchor }] : [];
    // links steht die Zahl knapp unter den Ketten: ihre untersten Schrägstriche frei lassen
    const feet = side < 0 ? chainFeet : [];
    lab.boxes.push(...feet);
    const placed = lab.put([{ x: xe + side * 3, y: F.Y(h) - 3, anchor }, { x: xe + side * 3, y: (yE + F.Y(h)) / 2 + 3, anchor }, { x: xe + side * 7, y: yu + size + 2, anchor },
      ...(feet.length ? [4, 6, 8].map((d) => ({ x: xe - 7, y: yu + size + d, anchor })) : []), { x: xe + side * 7, y: yu + 2 * size + 4, anchor },
      ...(side > 0 ? [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: lab.W - 3, y: yu + size + 2 + k * (size + 2), anchor: 'end' })) : []), ...air,
      // links unter der Sohle zwischen den Zahlen der Nocke: in kleinen Stufen nach unten, bis eine Lücke passt
      ...(side < 0 ? Array.from({ length: 24 }, (_, k) => ({ x: xe - 7, y: yu + 40 + 2.5 * k, anchor })) : [])],
      `${sym} = ${v(h)}`, { size: size - 1, color: DIM_STYLE.text, cls: 'dim-text' });
    if (feet.length) lab.boxes = lab.boxes.filter((o) => !feet.includes(o));
    if (!placed) toNote(`${sym} = ${v(h)}`);
    body += dimV(xe, yb, F.Y(h));
    // steht die Zahl weiter unten oder aussen, trägt auch die Masslinie den Namen: Sonst war nicht erkennbar, welche Höhe gemeint ist
    // an einer winzigen Linie (sehr breite, niedrige Mauer) läge der Name auf den Nachbarlinien
    if ((!placed || placed.y > yu + size + (feet.length ? 8 : 4) || (side > 0 && placed.box.x1 > xe + 14)) && Math.abs(yE - F.Y(h)) >= 12) {
      const mid = (yE + F.Y(h)) / 2;
      const hair = side > 0 ? { x1: F.X(x2) + 3, x2: xr1 + 3, y1: yFM - 1, y2: yFM + 1 } : null; // Hilfslinie von h_FM
      if (hair) lab.boxes.push(hair);
      lab.put([...[mid + 4, mid - 2, mid + 10, F.Y(h) - 3, yE + size + 3].map((y) => ({ x: xe + side * 4, y, anchor })), { x: xe + side * 8, y: yE + size + 3, anchor }], sym, { size: size - 1, color: DIM_STYLE.text, cls: 'dim-text' });
      if (hair) lab.boxes.splice(lab.boxes.indexOf(hair), 1);
    }
  };
  if (num(g.bL) > 1e-6) edge(0, g.hFL, 'h_{FL}', -1);
  if (num(g.bR) > 1e-6) edge(shape.b, g.hFR, 'h_{FR}', 1);
  // Winkel aus der Liste der Angaben
  if (fin(g.alpha) && Math.abs(g.alpha) > 1e-6) {
    const xw = F.X(shape.axes.wallR);
    top += skG('alpha', grab(lab, () => {
      lab.put([{ x: xw + 5, y: F.Y(hFM + (shape.wallTopY - hFM) * 0.3) }, { x: xw + 5, y: F.Y(hFM + (shape.wallTopY - hFM) * 0.6) }], `α = ${ang(g.alpha)}°`, { size: size - 0.5, color: P.ink });
      return '';
    }));
  }
  // geneigtes Gelände: Masslinie von Δh, Bogen β
  const betaA = Math.atan(shape.terrain.slope) / DEG;
  const runSym = 'b_β'; // wie im Rechenweg; b′ ist nur die Sohlenlänge
  if (raise) {
    const { xp, xW, yP, yW } = raise;
    const yEnd = terrainEnd[1];
    top += skG('raise', grab(lab, () => {
      let out = ln(xW, yW, xp + 9, yW, P.muted, { w: 0.8, dash: '2 2' }) + dimV(xp + 6, yW, yP, { color: HL() }) + raiseText;
      const arc = arcSvg(xW, yW, 20, [1, 0], [1, -shape.terrain.slope], P.ink, { w: 0.9 });
      out += arc.svg;
      // schmale Ferse: am hinteren Ende der Geländelinie oder unter „Ebene“, sonst nur „β“ am Bogen und die Zahl unter dem Bild
      const bStyle = { size: size - 0.5, color: P.ink };
      const bSpots = [arcSpot(xW, yW, 24, arc.mid, size), { x: xW + 26, y: yW + (pp.raise > 0 ? -2 : size) }];
      const bName = [20, 13, 27, 34, 8, 4].map((dx) => ({ x: xW + dx, y: yW + size + 1 })); // nur „β“: unter dem Bogen
      const putBeta = () => onMark((t) => lab.put(t === 'β' ? [...bSpots, ...bName] : bSpots, t, bStyle)
        || lab.put(t === 'β' ? [] : [{ x: F.X(F.xMax) + 4, y: yEnd + 2 }, { x: F.X(F.xMax) + 4, y: yEnd - 3 }, ...[13, 25, 37].flatMap((dy) => [{ x: xW + 26, y: yW + size + 1 + dy }, { x: xp + 10, y: Math.max(yW, yP) + size + 1 + dy }])], t, bStyle),
      `β = ${ang(Math.abs(num(pp.beta, betaA)))}°`, 'β', bStyle);
      const hi = Math.min(yW, yP);
      const putValue = () => onMark((t) => putRaise([...raiseMid, ...(t === 'Δh' ? raiseName : []), ...[3, 8, 13, 18].map((dy) => ({ x: xp + 10, y: hi - dy })), { x: xp + 10, y: Math.max(yW, yP) + size },
        ...(t === 'Δh' ? [] : [2, 6, -3].map((dy) => ({ x: F.X(F.xMax) + 4, y: yEnd + dy })))], t), raiseValue, 'Δh', { size, color: HL(), weight: 600 });
      if (raiseOrder !== 'beforeBeta') putBeta();
      if (!raiseText) putValue();
      if (raiseOrder === 'beforeBeta') putBeta();
      return out;
    }));
    const dl = detailLabels(W, track, lab);
    top += skD('raise', grab(dl, () => {
      const yr = Math.max(yW, yP) + 9;
      dimHLabel(dl, xW, xp, yr, `${runSym} = ${v(pp.run)}`, { size, color: HL(), below: true });
      dl.put([{ x: xW - 3, y: yW - 3, anchor: 'end' }, { x: xW + 3, y: yW + size + 12 }], 'z = 0', { size: size - 0.5, color: P.ink });
      dl.put([{ x: xp - 3, y: yP - 3, anchor: 'end' }, { x: xp - 3, y: yP + size }], `z = −Δh`, { size: size - 0.5, color: P.ink });
      return dimH(xW, xp, yr, { color: HL() });
    }));
  } else if (Math.abs(betaA) > 1e-6) {
    const xT = F.X(shape.terrain.x0) + 22;
    lab.put([{ x: xT, y: F.Y(shape.terrain.y0 + shape.terrain.slope * 0.4) - 6 }], `β = ${ang(Math.abs(betaA))}°`, { size: size - 0.5, color: P.ink });
  }
  // Kippachse
  top += skG('axis', grab(lab, () => {
    if (!toeAxis) return axisWithLabel(lab, F, axis.x, yText, axisText, size);
    lab.boxes.splice(lab.boxes.indexOf(axisRow), 1);
    lab.put([{ x: Math.max(2, ox - 12), y: yText }, { x: 2, y: yText }], axisText, { size, color: P.active, force: true });
    return pl([[ox - 2.5, yb + 3], [ox - 9, yb + 10], [ox - 9, yText - size + 1]], P.active, { w: 0.8, dash: '2 2' }) + axisMark(ox, yb);
  }));
  // Zahlen ohne Platz im Bild: nebeneinander in einer Zeile darunter
  if (under.length) {
    const s1 = readable(size);
    let x = 6;
    let y = Math.max(yText, lowest(track)) + s1 + 5;
    body += under.map(([text, style]) => grab(lab, () => {
      const w = richWidth(text, s1, style.weight);
      if (x > 6 && x + w > W - 3) {
        x = 6;
        y += s1 + 4;
      }
      lab.put([{ x, y }], text, { ...style, size: s1, force: true });
      x += w + 12;
      return '';
    })).join('');
  }

  const extra = `${crownDrop ? `, Δh_K = ${v(Math.abs(crownDrop))} m` : ''}${inclined ? `, α_s = ${ang(shape.soleAngle)}°, Δh_s = ${v(shape.drop)} m, D_R = ${v(shape.D + shape.drop)} m` : ''}`
    + `${kg ? `, ${L('Schubnocke', 'shear key')}: a_N = ${v(kg.x)} m, b_N = ${v(kg.b)} m, t_N = ${v(kg.t)} m${keyCol ? `, T_N = ${v(ps - keyLow)} m` : ''}` : ''}`;
  const aria = `${L('Skizze der Abmessungen', 'Sketch of the dimensions')}: b_L = ${v(g.bL)} m, b_W = ${v(g.bW)} m, b_R = ${v(g.bR)} m, b = ${v(shape.b)} m, h_FM = ${v(hFM)} m, h_W = ${v(g.hW)} m, D = ${v(shape.D)} m`
    + `${fin(g.H) ? `, H = ${v(g.H)} m, T = ${v(shape.T)} m` : ''}${extra}`
    + `${shape.plane ? `; ${L('Erddruck auf die lotrechte Ebene durch das Fersenende bei', 'earth pressure on the vertical plane through the heel end at')} x = ${v(shape.plane.x)} m` : shape.back ? `; ${L('Erddruck auf den Wandrücken', 'earth pressure on the back of the wall')}` : ''}`
    + `${shape.plane && pp && fin(pp.raise) && Math.abs(pp.raise) > 1e-6 ? `, Δh = ${v(Math.abs(pp.raise))} m` : ''}`
    + `; ${L('Kippachse bei', 'overturning axis at')} x_K = ${v(axis.x)} m.`;
  return { svg: svgRoot(W, Math.max(yText + 6, lowest(track) + 3), hairLines(body + lab.svg + top), aria), loose: under.length + 3 * nameless, raise: Boolean(raise) };
}

// Anteil von links (Erdwiderstand und haltende Anteile auf der Luftseite)
const pressureFromLeft = (p) => p.side === 'passive' || (p.resisting && p.side !== 'active' && p.side !== 'water' && p.type !== 'cohesion');

// ---------------------------------------------------------------- 6 Kippen: Momentenwaage um die Kippachse

function tippingSketch(d) {
  const wall = d.wall;
  const t = wall.tipping;
  if (!t || !fin(t.MstabDesign) || !fin(t.MdriveDesign)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const shape = wallShape(wall, d.model);
  const W = viewWidth(340);
  const size = 9.5;
  const side0 = 96 - clamp((340 - W) / 3, 0, 18); // schmales Bild (Handy): etwas weniger Rand, sonst wird die Mauer sehr klein
  const F = wallFrame(shape, W, { left: side0, right: side0, top: 44, bottom: 0 }, 128);
  const lab = new Labels(W);
  const track = [lab];
  const xa = wall.axis && fin(wall.axis.x) ? wall.axis.x : 0;
  const rows = wall.moments && Array.isArray(wall.moments.rows) ? wall.moments.rows.filter((r) => r && fin(r.F) && fin(r.M) && Math.abs(r.F) > EPS) : [];
  let body = `<g opacity="0.75">${wallBase(shape, F, { soilOp: 0.5 })}</g>`;
  blockWall(lab, shape, F, 1);
  lab.block(0, 0, W, F.Y(shape.plane ? shape.plane.top : shape.D) - 1); // oben laufen die Drehpfeile: „Ebene“ steht im Bild
  const yb = F.yb;
  const forces = wallForces(wall);
  const yAx = num(shape.axisY); // Höhe der Kippachse (geneigte Sohle: unter der Spornspitze)
  const yDrive = forces.drive ? F.Y(yAx + forces.drive.lever) : null;
  // Waage: zwei Drehpfeile um das Bild, Strichstärke nach der Grösse des Moments. Sie sind gesperrt, bevor die erste
  // Beschriftung ihren Platz sucht: Der grüne Pfeil lief durch „Ebene“, seine Spitze durch „Erddruck“ (Prüfrunde 19.12.2026)
  const cx = (F.X(F.xMin) + F.X(F.xMax)) / 2;
  const top = F.Y(Math.max(shape.D, shape.wallTopY, shape.plane ? shape.plane.top : 0));
  const cy = (top + yb) / 2;
  const R = Math.min((F.X(F.xMax) - F.X(F.xMin)) / 2 + 30, W / 2 - 12);
  const big = Math.max(t.MstabDesign, t.MdriveDesign, EPS);
  const wOf = (M) => clamp(1.4 + 4 * (Math.max(M, 0) / big), 1.4, 5.4);
  const ry = Math.min((yb - top) / 2 + 34, cy - 5); // oben bleibt der Bogen im Bild
  // die Spitzen enden über dem Pfeil des Erddrucks und seinem Namen (er beginnt auf der Höhe des Bogens)
  const aEnd = yDrive === null ? 14 : clamp(Math.asin(clamp((yDrive - 17 - cy) / ry, -1, 1)) / DEG, -24, 14);
  const arcOn = (a1, a2, color, M) => {
    const cwDir = a2 > a1;
    const at = (a) => [cx + R * Math.cos(a * DEG), cy + ry * Math.sin(a * DEG)];
    const head = 9;
    const backA = a2 - (cwDir ? 1 : -1) * 7;
    const [x1, y1] = at(a1);
    const [x2, y2] = at(backA);
    const [tx, ty] = at(a2);
    const nx = Math.cos(backA * DEG);
    const ny = Math.sin(backA * DEG);
    lab.blockLine(Array.from({ length: 13 }, (_, i) => at(a1 + ((backA - a1) * i) / 12)), wOf(M) / 2 + 1.5);
    lab.blockLine([[x2, y2], [tx, ty]], head * 0.6 + 1);
    return `<path d="M${r1(x1)},${r1(y1)}A${r1(R)},${r1(ry)} 0 0 ${cwDir ? 1 : 0} ${r1(x2)},${r1(y2)}" fill="none" stroke="${color}" stroke-width="${r1(wOf(M))}" stroke-linecap="round"/>`
      + `<path d="M${r1(tx)},${r1(ty)}L${r1(x2 + nx * head * 0.6)},${r1(y2 + ny * head * 0.6)}L${r1(x2 - nx * head * 0.6)},${r1(y2 - ny * head * 0.6)}Z" fill="${color}"/>`;
  };
  const holdArc = arcOn(-76, aEnd, P.passive, t.MstabDesign); // ↻ über rechts
  const tipArc = arcOn(-104, -180 - aEnd, P.active, t.MdriveDesign); // ↺ über links
  body += planeLine(shape, F, lab, size);
  const hold = { svg: '', det: '' };
  const tip = { svg: '', det: '' };
  const sideOf = (M) => (M >= 0 ? hold : tip);
  // Gewichte als Pfeil im Schwerpunkt (nur der Name: die Zahlen stehen im Schritt davor)
  const weights = [];
  const bt = wall.bodies && wall.bodies.total;
  const lo = wall.earthLoads && wall.earthLoads.total;
  const sur = wall.surcharge;
  for (const r of rows) {
    if (r.use === 'none') continue;
    if (r.kind === 'concrete' && bt && fin(bt.xs) && fin(bt.ys)) weights.push({ r, x: bt.xs, y: bt.ys, name: `G_{${L('Mauer', 'wall')}}` });
    if (r.kind === 'soil' && lo && fin(lo.xs) && fin(lo.ys)) weights.push({ r, x: lo.xs, y: lo.ys, name: `G_{${L('Erde', 'soil')}}` });
    if (r.kind === 'surcharge' && sur && fin(sur.x)) weights.push({ r, x: sur.x, y: shape.terrain.y0 + shape.terrain.slope * (sur.x - shape.terrain.x0) + 26 / F.s, name: 'G_q' });
  }
  weights.forEach((w) => {
    const color = turnColor(w.r.M);
    const x = F.X(w.x);
    const y = F.Y(w.y);
    lab.block(x - 3, y - 2, x + 3, y + 26);
    sideOf(w.r.M).svg += grab(lab, () => {
      lab.put([{ x: x + 5, y: y + 12 }, { x: x - 5, y: y + 12, anchor: 'end' }, { x: x + 5, y: y + 1 }, { x: x - 5, y: y + 1, anchor: 'end' }, { x, y: y - 4, anchor: 'middle' }], w.name, { size, color, weight: 600 })
        || lab.put([{ x: x + 5, y: y + 12 }], w.name, { size, color, weight: 600, force: true }); // Schwerpunkt mitten im Beton: der Name steht trotzdem
      return arrow(x, y, x, y + 25, color, { w: 1.7, head: 6 });
    });
  });
  // Erddruck (und Wasser) als eine Resultierende, Erdwiderstand von vorn
  const px = F.X(planeX(wall));
  if (forces.drive) {
    const y = yDrive;
    const xr = Math.max(px, F.X(F.xMax));
    lab.block(px, y - 3, xr + 30, y + 3);
    tip.svg += grab(lab, () => {
      lab.put([{ x: xr + 30, y: y - 5, anchor: 'end' }, { x: xr + 30, y: y + size + 3, anchor: 'end' }, { x: xr + 32, y: y + 3 }, { x: W - 3, y: y - 5, anchor: 'end' }, { x: W - 3, y: y + size + 3, anchor: 'end' }, { x: W - 3, y: y + 2 * size + 4, anchor: 'end' }], rows.some((r) => r.kind === 'pressure' && wall.pressures && wall.pressures[r.pressure] && wall.pressures[r.pressure].side === 'water') ? L('Erd- und Wasserdruck', 'earth and water pressure') : L('Erddruck', 'earth pressure'), { size: size - 0.5, color: P.active, weight: 600 });
      return arrow(xr + 30, y, px + 1, y, P.active, { w: 1.8, head: 7 });
    });
  }
  if (forces.passive) {
    const y = F.Y(yAx + forces.passive.lever);
    const x2 = F.X(0);
    lab.block(x2 - 26, y - 3, x2, y + 3);
    hold.svg += grab(lab, () => {
      lab.put([{ x: x2 - 28, y: y + 3, anchor: 'end' }, { x: x2 - 2, y: y - 5, anchor: 'end' }, { x: x2 - 2, y: y + size + 3, anchor: 'end' }], `E_ph × ${ang(t.gammaPassive)}`, { size: size - 1, color: P.passive, weight: 600 });
      return arrow(x2 - 26, y, x2 - 1, y, P.passive, { w: 1.5, head: 6 });
    });
  }
  hold.svg = holdArc + hold.svg;
  tip.svg = tipArc + tip.svg;
  // Beträge unter den Bogenenden
  const yM = Math.max(Math.max(yb, F.yLow) + 16, cy + ry * Math.sin(14 * DEG) + 18);
  const sideText = (side, anchor, x, color, word, sym, value) => {
    side.svg += grab(lab, () => {
      lab.put([{ x, y: yM, anchor }], word, { size, color, weight: 700 });
      lab.put([{ x, y: yM + 13, anchor }], `${sym} = ${nf(value, dd)}`, { size: size + 1, color, weight: 700 });
      return '';
    });
  };
  sideText(tip, 'start', 4, P.active, L('kippt ↺', 'overturns ↺'), 'M_{dst,d}', t.MdriveDesign);
  sideText(hold, 'end', W - 4, P.passive, L('hält ↻', 'holds ↻'), 'M_{stb,d}', t.MstabDesign);
  // Zusatz: wie sich die Bemessungswerte zusammensetzen
  const term = (f, v2) => `${ang(f)} · ${nf(v2, dd)}`;
  const stabParts = [term(t.gammaStab, num(t.stabRaw))];
  // mit Schubnocke zählt ΣM_p vorzeichenrichtig, auch negativ (Entscheid vom 21.12.2026; vorher fehlte es dann, A33R)
  if (num(t.passiveRaw) > EPS || (t.passiveSigned && num(t.passiveRaw) < -EPS)) stabParts.push(num(t.passiveRaw) < 0 ? `${ang(t.gammaPassive)} · (${nf(t.passiveRaw, dd)})` : term(t.gammaPassive, t.passiveRaw));
  const driveParts = [];
  if (num(t.earthNetRaw) > EPS) driveParts.push(term(t.gammaE, t.earthNetRaw));
  if (num(t.surchargeNetRaw) > EPS) driveParts.push(term(t.gammaQ, t.surchargeNetRaw));
  if (num(t.waterNetRaw) > EPS) driveParts.push(term(t.gammaW, t.waterNetRaw));
  // gerundete Teile ergeben die gerundete Summe nicht immer genau: dann „≈“ wie im Lösungsweg (A34R)
  const relOf = (pairs, total) => (fixed(pairs.reduce((s2, [f, x]) => s2 + num(f) * Number(fixed(num(x), dd)), 0), dd) === fixed(num(total), dd) ? '=' : '≈');
  const stabRel = relOf([[t.gammaStab, t.stabRaw], ...(stabParts.length > 1 ? [[t.gammaPassive, t.passiveRaw]] : [])], t.MstabDesign);
  const driveRel = relOf([[t.gammaE, num(t.earthNetRaw) > EPS ? t.earthNetRaw : 0], [t.gammaQ, num(t.surchargeNetRaw) > EPS ? t.surchargeNetRaw : 0], [t.gammaW, num(t.waterNetRaw) > EPS ? t.waterNetRaw : 0]], t.MdriveDesign);
  const dl1 = detailLabels(W, track, lab);
  hold.det = grab(dl1, () => { dl1.put([{ x: W - 4, y: yM + 26, anchor: 'end' }], `${stabRel} ${stabParts.join(' + ')}`, { size: size - 1.5, color: P.passive }); });
  const dl2 = detailLabels(W, track, lab);
  if (driveParts.length) tip.det = grab(dl2, () => { dl2.put([{ x: 4, y: yM + 26, anchor: 'start' }], `${driveRel} ${driveParts.join(' + ')}`, { size: size - 1.5, color: P.active }); });
  // Kippachse
  const yAxis = Math.max(yb, F.yLow) + 15;
  const axisSvg = grab(lab, () => axisWithLabel(lab, F, xa, yAxis, L('Kippachse', 'overturning axis'), size - 1));
  // Urteil
  const yF = yM + 46;
  const okColor = t.ok ? P.passive : P.active;
  const sText = t.noDrive || !fin(t.S) ? `F_K = ∞ ≥ ${ang(num(t.required, 1))} ✓`
    // M_stb,d ≤ 0: kein Quotient, F_K = 0 wie im Lösungsweg (Prüfrunde 26-12, A33O)
    : t.noStab ? `M_stb,d = ${nf(t.MstabDesign, dd)} ≤ 0 ⇒ F_K = ${nf(0, 2)} < ${nf(num(t.required, 1), 1)} ✗`
    : `F_K = ${nf(t.MstabDesign, dd)} / ${nf(t.MdriveDesign, dd)} = ${nf(t.S, 2)} ${t.ok ? '≥' : '<'} ${nf(num(t.required, 1), 1)} ${t.ok ? '✓' : '✗'}`;
  const wS = richWidth(sText, readable(size), 700) + 16;
  const verdict = `<rect x="${r1(W / 2 - wS / 2)}" y="${r1(yF - 12)}" width="${r1(wS)}" height="18" rx="5" fill="${okColor}" fill-opacity="0.1" stroke="${okColor}" stroke-width="1.1"/>`
    + txt(W / 2, yF + 1, sText, { size: readable(size), color: okColor, anchor: 'middle', weight: 700, halo: false });
  const out = body + axisSvg + lab.svg + skG('M_stb', hold.svg) + skG('M_dst', tip.svg) + skD('M_stb', hold.det) + skD('M_dst', tip.det) + skG('F_K', verdict);
  const aria = `${L('Skizze zum Kippen als Momentenwaage um die Kippachse', 'Sketch for overturning as a balance of moments about the overturning axis')} (x = ${nf(xa, Math.max(2, dd))} m): `
    + `${L('haltend im Uhrzeigersinn', 'stabilising, clockwise')} M_stb,d = ${nf(t.MstabDesign, dd)} kNm/m (${stabParts.join(' + ')}); `
    + `${L('kippend gegen den Uhrzeigersinn', 'overturning, anticlockwise')} M_dst,d = ${nf(t.MdriveDesign, dd)} kNm/m${driveParts.length ? ` (${driveParts.join(' + ')})` : ''}${shape.plane ? `, ${L('Erddruck auf der Ebene durch das Fersenende', 'earth pressure on the plane through the heel end')}` : shape.back ? `, ${L('Erddruck am Wandrücken', 'earth pressure on the back of the wall')}` : ''}; ${sText.replace(/_/g, '')}.`;
  return svgRoot(W, Math.max(yF + 12, lowest(track) + 3), out, aria);
}

// ---------------------------------------------------------------- 7 Gleiten

function slidingSketch(d) {
  const wall = d.wall;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const s = wall.sliding;
  if (!s || !fin(s.N) || !fin(s.numerator) || !fin(s.EAct)) return '';
  const shape = wallShape(wall, d.model);
  // geneigte Sohle: Nachweis in der schiefen Fuge (V, H → N′; H_d → T_d); darunter die Fuge mit beiden Komponenten
  const incl = Boolean(s.inclined) && shape.drop > 0 && fin(s.Nnormal) && fin(s.Td) && fin(s.Hd);
  const cosS = incl ? Math.cos(shape.soleAngle * DEG) : 1;
  const sinS = incl ? Math.sin(shape.soleAngle * DEG) : 0;
  const W = viewWidth(SKETCH_WIDTH);
  const size = 9.5;
  const F = wallFrame(shape, W, { left: 70, right: 90, top: 18, bottom: 40 }, 150);
  const lab = new Labels(W);
  const forces = wallForces(wall);
  const sp = wall.soilPressure;
  const xRh = sp && fin(sp.xR) ? sp.xR * cosS : NaN; // x′_R zählt entlang der Sohle
  const xN = xRh > 0 && xRh < shape.b ? xRh : shape.b / 2;
  const yAx = num(shape.axisY);
  const leverH = forces.drive ? yAx + forces.drive.lever : shape.D / 3;
  const EPass = num(s.EPass);
  const design = incl || (fin(s.denominator) && !s.trivial); // Paar des Nachweises: R_d gegen H_d bzw. T_d
  let body = wallBase(shape, F, { soilOp: 0.5, ground: 16 });
  blockWall(lab, shape, F);
  body += planeLine(shape, F, lab, size);
  const yb = F.yb;
  const ySole = (x) => F.Y(shape.soleY(x));
  const yUnder = Math.max(yb, F.yLow);
  // Sohlfuge betont
  body += ln(F.X(0), yb, F.X(shape.b), ySole(shape.b), HL(), { w: 2.2 });
  const xn = F.X(xN);
  const yn = ySole(xN);
  const yr = yUnder + 8;
  const yh = F.Y(leverH);
  const px = F.X(planeX(wall));
  const x1 = Math.max(px, F.X(F.xMax)) + 44;
  const withP = EPass > EPS && forces.slide;
  const yp = withP ? F.Y(yAx + forces.slide.lever) : 0;
  lab.block(xn - 2, yn - 40, xn + 2, yn);
  if (!incl) lab.block(F.X(shape.b * 0.25), yr - 3, F.X(shape.b * 0.75), yr + 3);
  lab.block(px - 3, yh - 4.5, x1, yh + 4.5); // samt Pfeilspitze: „N = 353.06“ stiess an sie
  if (withP) lab.block(F.X(0) - 30, yp - 3, F.X(0), yp + 3);
  let top = '';
  // lotrechte Last auf die Sohle: N (ebene Sohle) bzw. V_d = γ_G·V (geneigte Sohle, vor der Zerlegung; zerlegt wird der
  // Bemessungswert, Entscheid vom 21.12.2026 – Prüfrunde 26-12, A32R1)
  const vdShown = incl && fin(s.Nd);
  const vSym = incl ? (vdShown ? 'V_d' : 'V') : 'N';
  const vColor = incl ? P.ink : P.result;
  top += skG(incl ? 'V' : 'N', grab(lab, () => { // Id wie in der Rechnung (V), auch wenn der Text V_d zeigt
    const text = `${vSym} = ${nf(vdShown ? s.Nd : s.N, dd)}`;
    lab.put([...[32, 46].flatMap((dy) => [{ x: xn + 4, y: yn - dy }, { x: xn - 4, y: yn - dy, anchor: 'end' }]), { x: xn - 2, y: yn - 56 }, { x: xn - 2, y: yn - 64 }], text, { size, color: vColor, weight: 700 })
      || lab.put([{ x: xn + 4, y: yn - 46 }], text, { size, color: vColor, weight: 700, force: true });
    return arrow(xn, yn - 40, xn, yn - 1, vColor, { w: 1.8, head: 7 });
  }));
  // treibend: Erddruck (und Wasser) auf die Angriffsebene, als Bemessungswert H_d
  top += skG('H_d', grab(lab, () => {
    const text = incl ? `H_d = ${nf(s.Hd, dd)}` : design ? `H_d = ${nf(s.denominator, dd)}` : `H_{dst} = ${nf(s.EAct, dd)}`;
    lab.put([{ x: x1, y: yh - 6, anchor: 'end' }, { x: x1, y: yh + size + 3, anchor: 'end' }, { x: px + 5, y: yh - 6 }, { x: px + 5, y: yh + size + 3 }, { x: W - 3, y: yh - 6, anchor: 'end' }, { x: W - 3, y: yh + size + 3, anchor: 'end' }], text, { size, color: P.active, weight: 700 })
      || lab.put([{ x: W - 3, y: yh + size + 3, anchor: 'end' }], text, { size, color: P.active, weight: 700, force: true }); // der Schub des Nachweises fehlt nie
    return arrow(x1, yh, px + 1, yh, P.active, { w: 1.8, head: 7 });
  }));
  if (withP) {
    top += skG('E_ph', grab(lab, () => {
      const f = fin(s.gammaEInf) ? ` × ${ang(s.gammaEInf)}` : '';
      lab.put([{ x: F.X(0) - 32, y: yp + 3, anchor: 'end' }, { x: F.X(0) - 32, y: yp - 6, anchor: 'end' }, { x: F.X(0) - 3, y: yp - 6, anchor: 'end' }, { x: F.X(0) - 3, y: yp + size + 3, anchor: 'end' }], `E_ph${f}`, { size: size - 0.5, color: P.passive, weight: 600 });
      return arrow(F.X(0) - 30, yp, F.X(0) - 1, yp, P.passive, { w: 1.6, head: 6 });
    }));
  }
  let yEnd;
  if (!incl) {
    // Widerstand in der Sohle hält (gegen das Gleiten nach links)
    top += skG('R_d', grab(lab, () => {
      lab.put([{ x: F.X(shape.b * 0.5), y: yr + size + 3, anchor: 'middle' }, { x: F.X(shape.b * 0.75) + 4, y: yr + 3 }], `R_d = ${nf(s.numerator, dd)}`, { size, color: P.passive, weight: 700 });
      return arrow(F.X(shape.b * 0.25), yr, F.X(shape.b * 0.75), yr, P.passive, { w: 2, head: 6 });
    }));
    // Gleitrichtung (grau, unter dem Boden links)
    const ys = yr + 24; // unter „R_d = …“: näher daran fiel „gleitet“ weg
    body += arrow(F.X(shape.b * 0.2), ys, F.X(0) - 12, ys, P.muted, { w: 1, head: 4.5 });
    lab.put([{ x: F.X(shape.b * 0.2) + 4, y: ys + 3 }], L('gleitet', 'slides'), { size: size - 1, color: P.muted });
    yEnd = ys;
  } else {
    // Die Fuge für sich (schematisch, mit der wahren Neigung): N′ senkrecht auf die Fuge, T_d in der Fuge hangaufwärts
    // (so würde die Mauer gleiten), R_d hält dagegen
    const Lj = 150;
    const xA = (W - Lj * cosS) / 2 + 8;
    const yJ = yUnder + 46;
    const at = (t, h = 0) => [xA + Lj * t * cosS + h * sinS, yJ + Lj * t * sinS - h * cosS];
    const [xB, yB] = at(1);
    body += ln(xA, yJ, xB, yB, HL(), { w: 2.2 }) + ln(xA, yJ, xA + 52, yJ, P.muted, { w: 0.8, dash: '3 2' });
    const arc = arcSvg(xA, yJ, 40, [1, 0], [1, shape.tanS], HL(), { w: 1.1 });
    body += arc.svg;
    lab.put([{ x: xA - 4, y: yJ + 3, anchor: 'end' }, { x: xA - 4, y: yJ + size + 4, anchor: 'end' }], `α_s = ${ang(shape.soleAngle)}°`, { size: size - 0.5, color: HL(), weight: 600 });
    lab.put([{ x: xB + 4, y: yB + 3 }, { x: xB, y: yB + size + 3, anchor: 'end' }], L('Fuge', 'joint'), { size: size - 1.5, color: P.muted });
    const n0 = at(0.56, 36);
    const n1 = at(0.56, 1.5);
    const t0 = at(0.44, 9);
    const t1 = at(0.14, 9);
    const r0 = at(0.5, -9);
    const r1p = at(0.86, -9);
    lab.block(Math.min(n0[0], n1[0]) - 3, n0[1], Math.max(n0[0], n1[0]) + 3, n1[1]);
    lab.block(t1[0], Math.min(t0[1], t1[1]) - 3, t0[0], Math.max(t0[1], t1[1]) + 3);
    lab.block(xA, yJ - 2, xB, yB + 12);
    top += skG('N', grab(lab, () => {
      lab.put([{ x: n0[0] + 5, y: n0[1] + 8 }, { x: n0[0] + 5, y: n0[1] + 20 }, { x: n0[0], y: n0[1] - 4, anchor: 'middle' }], `N′ = ${nf(s.Nnormal, dd)}`, { size, color: P.result, weight: 700 })
        || lab.put([{ x: n0[0] + 5, y: n0[1] + 8 }], `N′ = ${nf(s.Nnormal, dd)}`, { size, color: P.result, weight: 700, force: true });
      return arrow(n0[0], n0[1], n1[0], n1[1], P.result, { w: 1.8, head: 7 });
    }));
    top += skG('T_d', grab(lab, () => {
      const text = `T_d = ${nf(s.Td, dd)}`;
      lab.put([{ x: t1[0] - 4, y: t1[1] + 3, anchor: 'end' }, { x: t1[0], y: t1[1] - 6 }, { x: t1[0] - 4, y: t1[1] - 8, anchor: 'end' }], text, { size, color: P.active, weight: 700 })
        || lab.put([{ x: t1[0], y: t1[1] - 6 }], text, { size, color: P.active, weight: 700, force: true });
      // T_d ≤ 0: kein Schub hangaufwärts – der Pfeil der Zählrichtung bleibt, gestrichelt
      return arrow(t0[0], t0[1], t1[0], t1[1], P.active, { w: 1.8, head: 7, dash: s.Td > 0 ? '' : '3 2' });
    }));
    top += skG('R_d', grab(lab, () => {
      const text = `R_d = ${nf(s.numerator, dd)}`;
      lab.put([{ x: r1p[0] + 5, y: r1p[1] + size + 6, anchor: 'end' }, { x: (r0[0] + r1p[0]) / 2, y: Math.max(r0[1], r1p[1]) + size + 5, anchor: 'middle' }, { x: r0[0] - 4, y: r0[1] + size + 4, anchor: 'end' }], text, { size, color: P.passive, weight: 700 })
        || lab.put([{ x: (r0[0] + r1p[0]) / 2, y: Math.max(r0[1], r1p[1]) + size + 5, anchor: 'middle' }], text, { size, color: P.passive, weight: 700, force: true });
      return arrow(r0[0], r0[1], r1p[0], r1p[1], P.passive, { w: 2, head: 6 });
    }));
    yEnd = Math.max(yB + 12, lab.bottom);
  }
  // Urteil
  const yF = Math.max(yEnd + 20, lab.bottom + 16);
  const okSole = typeof s.soleOk === 'boolean' ? s.soleOk : s.ok; // mit Schubnocke: die Sohle allein (die tiefere Fuge hat ihr eigenes Bild)
  const okColor = okSole ? P.passive : P.active;
  const pair = incl ? 'R_d / T_d' : 'R_d / H_d';
  const sText = s.trivial || !fin(s.F) ? `F_G = ∞ ≥ ${nf(num(s.required, 1), 1)} ✓` : `F_G = ${pair} = ${nf(s.F, 2)} ${okSole ? '≥' : '<'} ${nf(num(s.required, 1), 1)} ${okSole ? '✓' : '✗'}`;
  const wS = richWidth(sText, readable(size), 700) + 16;
  top += skG('F_G', `<rect x="${r1(W / 2 - wS / 2)}" y="${r1(yF - 12)}" width="${r1(wS)}" height="18" rx="5" fill="${okColor}" fill-opacity="0.1" stroke="${okColor}" stroke-width="1.1"/>`
    + txt(W / 2, yF + 1, sText, { size: readable(size), color: okColor, anchor: 'middle', weight: 700, halo: false }));

  const where = shape.plane ? ` ${L('auf der Ebene durch das Fersenende', 'on the plane through the heel end')}` : shape.back ? ` ${L('am Wandrücken', 'on the back of the wall')}` : '';
  const aria = incl
    ? `${L('Skizze zum Gleiten in der geneigten Sohlfuge', 'Sketch for sliding in the inclined base joint')} (α_s = ${ang(shape.soleAngle)}°): ${L('lotrechte Last', 'vertical load')} ${vdShown ? `V_d = γ_G · V = ${nf(s.Nd, dd)}` : `V = ${nf(s.N, dd)}`} kN/m, ${L('Schub', 'thrust')} H_d = ${nf(s.Hd, dd)} kN/m${where}`
      + `${EPass > EPS ? `, E_ph = ${nf(EPass, dd)} kN/m` : ''}; ${L('zerlegt in der Fuge', 'resolved in the joint')}: N′ = ${nf(s.Nnormal, dd)} kN/m ${L('senkrecht zur Fuge', 'normal to the joint')}, T_d = ${nf(s.Td, dd)} kN/m ${L('in der Fuge', 'along the joint')}; R_d = ${nf(s.numerator, dd)} kN/m${s.cohesionUsed ? '' : ` ${L('(nur Reibung)', '(friction only)')}`}; ${sText.replace(/_/g, '')}.`
    : `${L('Skizze zum Gleiten', 'Sketch for sliding')}: ${L('Die Normalkraft drückt auf die Sohlfuge, der Widerstand in der Sohle hält gegen den Schub', 'the normal force presses on the base joint, the resistance in the base holds against the thrust')}; N = ${nf(s.N, dd)} kN/m, R_d = ${nf(s.numerator, dd)} kN/m${s.cohesionUsed ? '' : ` ${L('(nur Reibung)', '(friction only)')}`}, `
      + `${design ? `H_d = ${nf(s.denominator, dd)} kN/m` : `H_dst = ${nf(s.EAct, dd)} kN/m`}${where}${EPass > EPS ? `, E_ph = ${nf(EPass, dd)} kN/m` : ''}; ${sText.replace(/_/g, '')}.`;
  return svgRoot(W, Math.max(yF + 12, lab.bottom + 3), body + lab.svg + top, aria);
}

// ---------------------------------------------------------------- Wasserdruck auf die Sohle (Entscheid 08.12.2026)

// Untere Betonkante mit Sohlwasserdruck: Abschnitte entlang der Sohle (unter der Schubnocke um t_N tiefer, dort mit
// γ_w·t_N mehr Druck). u(x) wie retaining-wall.js upliftOf: linear zwischen Spornspitze und Ferse, nie negativ.
function upliftParts(u) {
  const k = (u.uHeel - u.uToe) / u.b;
  const key = u.key && fin(u.key.x1) && fin(u.key.x2) && u.key.x2 > u.key.x1 + EPS ? u.key : null;
  const parts = [];
  const add = (a, b, t) => { if (b > a + EPS) parts.push({ a, b, t, u: (x) => Math.max(0, u.uToe + k * x + num(u.gammaW, 10) * t) }); };
  if (key) {
    add(0, key.x1, 0);
    add(key.x1, key.x2, key.t);
    add(key.x2, u.b, 0);
  } else add(0, u.b, 0);
  return parts;
}

function upliftSketch(d) {
  const wall = d.wall;
  const u = wall.uplift;
  if (!u || !fin(u.U) || !(u.U > 0) || !fin(u.b) || !(u.b > 0) || !fin(u.uToe) || !fin(u.uHeel)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m3 = Math.max(3, dd);
  const shape = wallShape(wall, d.model);
  const W = viewWidth(SKETCH_WIDTH);
  const size = 9.5;
  const F = wallFrame(shape, W, { left: 44, right: 44, top: 16, bottom: 0 }, 140);
  const lab = new Labels(W);
  let body = wallBase(shape, F, { soilOp: 0.4, ground: 6 });
  blockWall(lab, shape, F);
  // Normale zur Sohle nach unten (Bildschirm: y nach unten); das Wasser drückt entgegen
  const sinS = Math.sin(num(shape.soleAngle) * DEG);
  const cosS = Math.cos(num(shape.soleAngle) * DEG);
  const parts = upliftParts(u);
  const uMax = Math.max(...parts.map((p) => Math.max(p.u(p.a), p.u(p.b))), EPS);
  const k = 34 / uMax; // px je kN/m²
  const base = (x, t) => [F.X(x), F.Y(shape.soleY(x) - t)];
  const off = (x, t, depth) => {
    const [bx, by] = base(x, t);
    return [bx - sinS * depth, by + cosS * depth];
  };
  // Wasserspiegel vorn (z_v) und hinten (GWS, zeichnet wallBase)
  const zv = fin(u.zFront) ? u.zFront : null;
  if (zv !== null && zv < shape.D - EPS) {
    const yw = F.Y(shape.D - zv);
    const x0 = F.X(F.xMin);
    const x1 = F.X(0);
    body += ln(x0, yw, x1, yw, P.water, { w: 1, dash: '6 2' }) + waterMark(x0 + 9, yw);
    lab.block(x0, yw - 8, x1, yw + 6);
  }
  let diagram = '';
  let arrows = '';
  parts.forEach((p) => {
    const n = 16;
    const xs = Array.from({ length: n + 1 }, (_, i) => p.a + ((p.b - p.a) * i) / n);
    const poly = [...xs.map((x) => base(x, p.t)), ...xs.slice().reverse().map((x) => off(x, p.t, p.u(x) * k))];
    if (Math.max(...xs.map(p.u)) > EPS) diagram += areaFill(poly, P.water, { angle: 90, op: 0.2 });
    lab.blockLine(xs.map((x) => off(x, p.t, p.u(x) * k)), 2);
    lab.block(F.X(p.a), Math.min(base(p.a, p.t)[1], base(p.b, p.t)[1]), F.X(p.b), Math.max(off(p.a, p.t, p.u(p.a) * k)[1], off(p.b, p.t, p.u(p.b) * k)[1]));
    // Pfeile zur Sohle, etwa alle 20 px
    const count = Math.max(2, Math.round((F.X(p.b) - F.X(p.a)) / 20));
    for (let i = 0; i < count; i++) {
      const x = p.a + ((p.b - p.a) * (i + 0.5)) / count;
      const depth = p.u(x) * k;
      if (depth < 4) continue;
      const [x1, y1] = off(x, p.t, depth);
      const [x2, y2] = off(x, p.t, 1);
      arrows += arrow(x1, y1, x2, y2, P.water, { w: 0.9, head: 4 });
    }
  });
  // Resultierende U in s_U unter dem Druckbild, zur Sohle
  const xU = fin(u.x) ? u.x : u.b / 2;
  const inKey = u.key && xU >= u.key.x1 - EPS && xU <= u.key.x2 + EPS;
  const tU = inKey ? u.key.t : 0;
  const depthU = 34 + 10;
  const [ua, ub] = off(xU, tU, depthU + 24);
  const [uc, ue] = off(xU, tU, depthU);
  lab.block(Math.min(ua, uc) - 3, Math.min(ub, ue), Math.max(ua, uc) + 3, Math.max(ub, ue));
  let over = skG('U', grab(lab, () => {
    const text = `U = ${nf(u.U, dd)}`;
    lab.put([{ x: ua + 5, y: ub - 2 }, { x: ua - 5, y: ub - 2, anchor: 'end' }, { x: ua, y: ub + size + 2, anchor: 'middle' }], text, { size, color: P.water, weight: 700 })
      || lab.put([{ x: ua + 5, y: ub - 2 }], text, { size, color: P.water, weight: 700, force: true });
    // Ordinaten an Spornspitze und Ferse (nur, wo Wasser drückt)
    const first = parts[0];
    const last = parts[parts.length - 1];
    if (u.uToe > EPS) {
      const [x, y] = off(0, first.t, first.u(0) * k);
      lab.put([{ x: x - 4, y: y + 3, anchor: 'end' }, { x: x - 4, y: y + size + 2, anchor: 'end' }, { x, y: y + size + 3, anchor: 'middle' }], `u_Sp = ${nf(u.uToe, dd)}`, { size: size - 0.5, color: P.water, weight: 600 });
    }
    if (u.uHeel > EPS) {
      const [x, y] = off(u.b, last.t, last.u(u.b) * k);
      lab.put([{ x: x + 4, y: y + 3 }, { x: x + 4, y: y + size + 2 }, { x, y: y + size + 3, anchor: 'middle' }], `u_F = ${nf(u.uHeel, dd)}`, { size: size - 0.5, color: P.water, weight: 600 });
    }
    // Lage s_U: Masslinie entlang der Sohle ab der Spornspitze, unter dem Pfeil
    const gap = depthU + 34;
    const [sx, sy] = off(0, 0, gap);
    const [ex, ey] = off(xU, 0, gap);
    let dim = '';
    if (Math.hypot(ex - sx, ey - sy) > 6) {
      const tick = (x, y) => ln(x - 3 * cosS - 3 * sinS, y - 3 * sinS + 3 * cosS, x + 3 * cosS + 3 * sinS, y + 3 * sinS - 3 * cosS, P.water, { w: 1 });
      dim = ln(sx, sy, ex, ey, P.water, { w: 0.8 }) + tick(sx, sy) + tick(ex, ey);
      lab.block(Math.min(sx, ex), Math.min(sy, ey) - 2, Math.max(sx, ex), Math.max(sy, ey) + 2);
      lab.put([{ x: (sx + ex) / 2, y: (sy + ey) / 2 + size + 3, anchor: 'middle' }, { x: ex + 6, y: ey + 3 }, { x: sx - 6, y: sy + 3, anchor: 'end' }], `s_U = ${nf(u.s, m3)}`, { size: size - 0.5, color: P.water, weight: 600 });
    }
    return diagram + arrows + arrow(ua, ub, uc, ue, P.water, { w: 2, head: 7 }) + dim;
  }));
  const yEnd = Math.max(lab.bottom + 4, off(xU, 0, depthU + 44)[1]);
  const aria = `${L('Skizze zum Wasserdruck auf die Sohle', 'Sketch of the water pressure on the base')}: `
    + `${L('Das Grundwasser drückt von unten senkrecht auf die Sohle, linear von der Spornspitze bis zur Ferse', 'the groundwater presses on the base from below, normal to it, linearly from the toe tip to the heel')}`
    + `${u.key ? L(', unter der Schubnocke um γ_w·t_N mehr', ', below the shear key by γ_w·t_N more') : ''}; u_Sp = ${nf(u.uToe, dd)} kN/m², u_F = ${nf(u.uHeel, dd)} kN/m²; `
    + `${L('Resultierende', 'resultant')} U = ${nf(u.U, dd)} kN/m ${L('bei', 'at')} s_U = ${nf(u.s, m3)} m.`;
  return svgRoot(W, yEnd, body + lab.svg + over, aria);
}

// ---------------------------------------------------------------- Tiefere Gleitfuge unter der Schubnocke

function deepSlidingSketch(d) {
  const wall = d.wall;
  const s = wall.sliding;
  const k = s && s.deep;
  if (!k || k.skipped || !fin(k.psi) || !fin(k.x) || !(k.x > 0) || !fin(k.depth) || !fin(k.N) || !fin(k.Td) || !fin(k.Rd)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const shape = wallShape(wall, d.model);
  const W = viewWidth(SKETCH_WIDTH);
  const size = 9.5;
  const F = wallFrame(shape, W, { left: 70, right: 90, top: 18, bottom: 40 }, 150);
  const lab = new Labels(W);
  const forces = wallForces(wall);
  let body = wallBase(shape, F, { soilOp: 0.5, ground: 14 });
  blockWall(lab, shape, F);
  body += planeLine(shape, F, lab, size);
  const pS = [F.X(0), F.yb];
  const pK = [F.X(k.x), F.Y(-k.depth)];
  // treibend: Schub auf die Ebene des Erddrucks (H_d der tieferen Fuge)
  const px = F.X(planeX(wall));
  const x1 = Math.max(px, F.X(F.xMax)) + 44;
  const yh = F.Y(num(shape.axisY) + (forces.drive ? forces.drive.lever : shape.D / 3));
  lab.block(px, yh - 3, x1, yh + 3);
  lab.blockLine([pS, pK], 2);
  // Die Fuge für sich (schematisch, mit der wahren Neigung ψ): N′ senkrecht auf die Fuge, T_d in der Fuge zur
  // Spornspitze (so würde der Körper aus Mauer und Keil gleiten), R_d hält dagegen
  const psi = k.psi * DEG;
  const Lj = 130;
  const xA = (W - Lj * Math.cos(psi)) / 2 - 10;
  const yA = Math.max(F.yb, F.yLow) + 40;
  const at = (t, h = 0) => [xA + Lj * t * Math.cos(psi) + h * Math.sin(psi), yA + Lj * t * Math.sin(psi) - h * Math.cos(psi)];
  const [xB, yB] = at(1);
  const n0 = at(0.5, 34);
  const n1 = at(0.5, 1.5);
  const t0 = at(0.62, 9);
  const t1 = at(0.3, 9);
  const r0 = at(0.42, -9);
  const r1p = at(0.78, -9);
  lab.blockLine([[xA, yA], [xB, yB]], 3);
  lab.blockLine([n0, n1], 3);
  lab.blockLine([t0, t1], 3);
  lab.blockLine([r0, r1p], 3);
  const over = skG('deep', grab(lab, () => {
    const wedge = (k.wedge && Array.isArray(k.wedge.points) ? k.wedge.points : []).filter((p) => p && fin(p.x) && fin(p.y)).map((p) => [F.X(p.x), F.Y(p.y)]);
    let out = wedge.length >= 3 ? pg(wedge, { fill: HL(), op: 0.14, stroke: HL(), w: 0.8, dash: '2 2' }) : '';
    out += ln(pS[0], pS[1], pK[0], pK[1], P.active, { w: 2.2, dash: '5 2.5' }) + dot(pS[0], pS[1], P.active, 2.2) + dot(pK[0], pK[1], P.active, 2.2);
    lab.put([{ x: pS[0] - 5, y: pS[1] - 4, anchor: 'end' }, { x: pS[0] - 5, y: pS[1] + size, anchor: 'end' }], 'S', { size, color: P.active, weight: 700 });
    lab.put([{ x: pK[0] + 5, y: pK[1] + size }, { x: pK[0] - 5, y: pK[1] + size, anchor: 'end' }, { x: pK[0], y: pK[1] + size + 4, anchor: 'middle' }], 'K', { size, color: P.active, weight: 700 });
    const text = `H_d = ${nf(k.Hd, dd)}`;
    lab.put([{ x: x1, y: yh - 6, anchor: 'end' }, { x: x1, y: yh + size + 3, anchor: 'end' }, { x: px + 5, y: yh - 6 }, { x: px + 5, y: yh + size + 3 }], text, { size, color: P.active, weight: 700 })
      || lab.put([{ x: px + 5, y: yh - 6 }], text, { size, color: P.active, weight: 700, force: true });
    out += arrow(x1, yh, px + 1, yh, P.active, { w: 1.8, head: 7 });
    // schematische Fuge mit ψ
    out += ln(xA, yA, xB, yB, P.active, { w: 2.2, dash: '5 2.5' }) + ln(xA, yA, xA + 48, yA, P.muted, { w: 0.8, dash: '3 2' });
    const arc = arcSvg(xA, yA, 34, [1, 0], [Math.cos(psi), Math.sin(psi)], P.active, { w: 1.1 });
    out += arc.svg;
    lab.put([{ x: xA - 3, y: yA - 6, anchor: 'end' }, { x: xA - 6, y: yA + 3, anchor: 'end' }], 'S', { size: size - 0.5, color: P.active, weight: 700 });
    lab.put([{ x: xB + 4, y: yB + 3 }, { x: xB, y: yB + size + 3, anchor: 'middle' }], 'K', { size: size - 0.5, color: P.active, weight: 700 });
    const nText = `N′ = ${nf(k.N, dd)}`;
    lab.put([{ x: n0[0] + 5, y: n0[1] + 3 }, { x: n0[0] + 5, y: n0[1] - 6 }, { x: n0[0], y: n0[1] - 5, anchor: 'middle' }, ...spotsAround(n0[0], n0[1], size)], nText, { size, color: P.result, weight: 700 });
    out += arrow(n0[0], n0[1], n1[0], n1[1], P.result, { w: 1.8, head: 7 });
    const tText = `T_d = ${nf(k.Td, dd)}`;
    lab.put([{ x: t1[0] - 2, y: t1[1] - 6, anchor: 'end' }, { x: t1[0] + 2, y: t1[1] - 8 }, { x: t1[0] - 6, y: t1[1] + 3, anchor: 'end' }, ...spotsAround((t0[0] + t1[0]) / 2, (t0[1] + t1[1]) / 2, size, 12)], tText, { size, color: P.active, weight: 700 });
    // T_d ≤ 0: kein Schub zur Spornspitze – der Pfeil der Zählrichtung bleibt, gestrichelt
    out += arrow(t0[0], t0[1], t1[0], t1[1], P.active, { w: 1.8, head: 7, dash: k.Td > 0 ? '' : '3 2' });
    const rText = `R_d = ${nf(k.Rd, dd)}`;
    lab.put([{ x: r1p[0] + 2, y: r1p[1] + size + 4 }, { x: r1p[0] - 6, y: r1p[1] + size + 6, anchor: 'end' }, { x: r1p[0] + 6, y: r1p[1] + 3 }, ...spotsAround((r0[0] + r1p[0]) / 2, (r0[1] + r1p[1]) / 2, size, 12)], rText, { size, color: P.passive, weight: 700 });
    out += arrow(r0[0], r0[1], r1p[0], r1p[1], P.passive, { w: 2, head: 6 });
    lab.put([{ x: xA - 6, y: yA + 4, anchor: 'end' }, { x: xA - 6, y: yA + size + 5, anchor: 'end' }, arcSpot(xA, yA, 44, arc.mid, size), { x: xA + 52, y: yA - 3 }, ...spotsAround(xA, yA, size, 14)], `ψ = ${ang(k.psi)}°`, { size: size - 0.5, color: P.active, weight: 600 });
    return out;
  }));
  // Urteil der tieferen Fuge
  const yF = Math.max(lab.bottom + 18, yB + 22);
  const okColor = k.ok ? P.passive : P.active;
  const req = nf(num(k.required, 1), 1);
  const sText = k.trivial || !fin(k.F) ? `F_G,N = ∞ ≥ ${req} ✓` : `F_G,N = R_d / T_d = ${nf(k.F, 2)} ${k.ok ? '≥' : '<'} ${req} ${k.ok ? '✓' : '✗'}`;
  const wS = richWidth(sText, readable(size), 700) + 16;
  const verdict = skG('F_G', `<rect x="${r1(W / 2 - wS / 2)}" y="${r1(yF - 12)}" width="${r1(wS)}" height="18" rx="5" fill="${okColor}" fill-opacity="0.1" stroke="${okColor}" stroke-width="1.1"/>`
    + txt(W / 2, yF + 1, sText, { size: readable(size), color: okColor, anchor: 'middle', weight: 700, halo: false }));
  const aria = `${L('Skizze zum Gleiten in der tieferen Fuge unter der Schubnocke', 'Sketch for sliding in the deeper joint below the shear key')}: `
    + `${L('Fuge von der Spornspitze S zur Unterkante der Nocke K, der Bodenkeil dazwischen geht mit der Mauer', 'joint from the toe tip S to the underside of the key K, the soil wedge in between moves with the wall')} (ψ = ${ang(k.psi)}°); `
    + `H_d = ${nf(k.Hd, dd)} kN/m; ${L('zerlegt in der Fuge', 'resolved in the joint')}: N′ = ${nf(k.N, dd)} kN/m, T_d = ${nf(k.Td, dd)} kN/m, R_d = ${nf(k.Rd, dd)} kN/m; ${sText.replace(/_/g, '')}.`;
  return svgRoot(W, Math.max(yF + 12, lab.bottom + 3), body + lab.svg + over + verdict, aria);
}

// ---------------------------------------------------------------- 8 Sohldruck

// Geneigte Sohle: Sohldruck und Setzung zeigen den Schnitt um α_s gedreht, die Sohle liegt waagrecht im Bild und ist
// b′ = b / cos α_s lang (so stehen σ, x′_R und e in ihrer wahren Richtung). Ohne Neigung: der Schnitt, wie er ist.
function soleView(shape, sp) {
  const incl = Boolean(sp && sp.inclined) && shape.drop > 0 && fin(sp.b);
  const c = incl ? Math.cos(shape.soleAngle * DEG) : 1;
  const s = incl ? Math.sin(shape.soleAngle * DEG) : 0;
  const rot = ([x, y]) => (incl ? [x * c - y * s, x * s + y * c] : [x, y]);
  return { incl, c, s, b: incl ? sp.b : shape.b, footing: shape.footing.map(rot), wall: shape.wall.map(rot), N: incl ? 'N′' : 'N', bSym: incl ? 'b′' : 'b', xSym: incl ? 'x′_R' : 'x_R' };
}
// Lot im gedrehten Bild (zeigt, wie stark der Schnitt gedreht ist)
function plumbMark(lab, view, x, y, angle, size) {
  if (!view.incl) return '';
  const len = 24;
  const x2 = x + len * view.s;
  const y2 = y + len * view.c;
  lab.block(Math.min(x, x2) - 2, y, Math.max(x, x2) + 2, y2);
  lab.put([{ x: x - 4, y: y + 9, anchor: 'end' }, { x: x2 + 4, y: y2, anchor: 'start' }], L('lotrecht', 'vertical'), { size: size - 2, color: P.muted });
  lab.put([{ x: x2 + 3, y: y2 + size, anchor: 'end' }, { x: x - 4, y: y + 19, anchor: 'end' }], `α_s = ${ang(angle)}°`, { size: size - 1.5, color: P.muted });
  return ln(x, y, x, y2, P.muted, { w: 0.7, dash: '1.5 2' }) + arrow(x, y, x2, y2, P.muted, { w: 1, head: 4.5 });
}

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
  const view = soleView(shape, wall.soilPressure);
  const b = view.b;
  const W = viewWidth(SKETCH_WIDTH);
  const size = 9.5;
  // Rahmen: Fundament (und eine Resultierende ausserhalb) in der Breite
  const lo = Math.min(0, sp.xR - 0.05 * b);
  const hi = Math.max(b, sp.xR + 0.05 * b);
  const left = 36;
  const s = (W - 2 * left) / (hi - lo);
  const X = (x) => left + (x - lo) * s;
  const hF = Math.max(...view.footing.map((p) => p[1]));
  const cut = hF + Math.min(0.6, Math.max(0.2, 0.4 * hF));
  const top = 36;
  const hCut = clamp(cut * s, 26, 70);
  const sy = hCut / cut; // senkrecht eigener Massstab (flache Fundamente bleiben sichtbar)
  const yb = top + hCut;
  const Y = (y) => yb - y * sy;
  const valid = !!sp.valid && fin(sp.sigmaMax);
  const lab = new Labels(W);
  const track = [lab];
  let body = '';
  let over = '';
  // Fundament und Wandfuss (oben abgeschnitten)
  body += concreteFill(view.footing.map(([x, y]) => [X(x), Y(y)]));
  const stub = clipBelow(view.wall, cut);
  if (stub.length >= 3) {
    body += concreteFill(stub.map(([x, y]) => [X(x), Y(y)]));
    const xs = stub.map((p) => p[0]);
    body += breakLine(X(Math.min(...xs)) - 3, X(Math.max(...xs)) + 3, Y(cut));
  }
  body += terrain(X(lo) - 6, yb, X(hi) + 6, yb, { comb: false, w: 1.2 });
  body += plumbMark(lab, view, W - 22, top - 16, shape.soleAngle, size);
  const xm = X(b / 2);
  const xn = X(sp.xR);
  const depth = 40;
  const e = num(sp.e, Math.abs(b / 2 - sp.xR));
  // N zuerst: Pfeil und Zahl haben Vorrang (über dem Fundament ist Platz gesperrt, bevor die anderen kommen)
  lab.block(xn - 2.5, top - 14, xn + 2.5, yb);
  over += skG('N', grab(lab, () => {
    const side = xn <= xm ? 'end' : 'start';
    const off = side === 'end' ? -5 : 5;
    lab.put([{ x: xn + off, y: top - 6, anchor: side }, { x: xn - off, y: top - 6, anchor: side === 'end' ? 'start' : 'end' }, { x: xn, y: top - 17, anchor: 'middle' }], `${view.N} = ${nf(sp.N, dd)}`, { size, color: P.result, weight: 700 });
    return arrow(xn, top - 14, xn, yb - 1, P.result, { w: 2, head: 7 });
  }));
  // Mitte b/2 und Ausmitte e
  body += ln(xm, top - 12, xm, yb + depth + 8, P.muted, { w: 0.8, dash: '5 2 1.5 2' });
  lab.block(xm - 1, top - 12, xm + 1, top + 14);
  lab.put([{ x: xm + (xn <= xm ? 3 : -3), y: top - 6, anchor: xn <= xm ? 'start' : 'end' }, { x: xm, y: top - 15, anchor: 'middle' }], `${view.bSym}/2`, { size: size - 1.5, color: P.muted });
  over += skG('e', grab(lab, () => {
    const ye = top + 8;
    const text = `e = ${nf(e, m3)}`;
    if (Math.abs(xn - xm) > 1) {
      lab.block(Math.min(xm, xn) - 3, ye - 2, Math.max(xm, xn) + 3, ye + 2);
      const outer = xn <= xm ? { x: xm + 6, y: ye + 3.4, anchor: 'start' } : { x: xm - 6, y: ye + 3.4, anchor: 'end' };
      lab.put([{ x: (xm + xn) / 2, y: ye - 5, anchor: 'middle' }, outer, { x: (xm + xn) / 2, y: ye + size + 3, anchor: 'middle' }], text, { size, color: P.active, weight: 700 });
      return dimH(xm, xn, ye, { color: P.active });
    }
    lab.put([{ x: xm + 6, y: ye + 3.4 }, { x: xm - 6, y: ye + 3.4, anchor: 'end' }], text, { size, color: P.active, weight: 700 });
    return '';
  }));
  // Beton sperren: Fundament und Wandstumpf je für sich
  for (const poly of [view.footing, stub]) {
    if (poly.length < 3) continue;
    const xs = poly.map((p) => X(p[0]));
    const ys = poly.map((p) => Y(p[1]));
    lab.block(Math.min(...xs), Math.min(...ys) - 4, Math.max(...xs), Math.max(...ys));
  }
  // Kern: mittleres Drittel als Band unter der Sohle
  const coreBand = `<rect x="${r1(X(b / 3))}" y="${r1(yb)}" width="${r1(X(2 * b / 3) - X(b / 3))}" height="4" fill="${HL()}" fill-opacity="0.35" stroke="${HL()}" stroke-width="0.8"/>`;
  let yLow = yb + 8;
  const maxLeft = sp.maxAt !== 'right';
  const bc = clamp(num(sp.bContact, b), 0, b);
  if (valid) {
    const sMax = sp.sigmaMax;
    const sMin = num(sp.sigmaMin);
    const k = sMax > EPS ? depth / sMax : 0;
    let poly;
    if (!sp.gaping) {
      const sL = maxLeft ? sMax : sMin;
      const sR = maxLeft ? sMin : sMax;
      poly = [[X(0), yb], [X(b), yb], [X(b), yb + Math.max(0, sR) * k], [X(0), yb + Math.max(0, sL) * k]];
    } else {
      poly = maxLeft ? [[X(0), yb], [X(bc), yb], [X(0), yb + sMax * k]] : [[X(b - bc), yb], [X(b), yb], [X(b), yb + sMax * k]];
    }
    body += areaFill(poly, P.result, { angle: 90, op: 0.18 });
    lab.block(X(0), yb, X(b), yb + 3);
    const xMaxEdge = maxLeft ? X(0) : X(b);
    const xMinEdge = maxLeft ? X(b) : X(0);
    const dir = maxLeft ? 1 : -1;
    over += skG('sigma_max', grab(lab, () => {
      const yT = yb + sMax * k + size + 2;
      lab.put([{ x: xMaxEdge + dir * 2, y: yT, anchor: maxLeft ? 'start' : 'end' }, { x: xMaxEdge - dir * 3, y: yb + sMax * k, anchor: maxLeft ? 'end' : 'start' }], `σ_max = ${nf(sMax, dd)}`, { size, color: P.result, weight: 700 });
      return ln(xMaxEdge, yb, xMaxEdge, yb + sMax * k, P.result, { w: 2.2 });
    }));
    over += skG('sigma_min', grab(lab, () => {
      if (sp.gaping) {
        // klaffende Fuge: der unbelastete Teil hebt ab
        const g1 = maxLeft ? X(bc) : X(b - bc);
        const g2 = maxLeft ? X(b) : X(0);
        lab.put([{ x: (g1 + g2) / 2, y: yb + size + 6, anchor: 'middle' }, { x: g2, y: yb + size + 6, anchor: maxLeft ? 'end' : 'start' }], L('Fuge klafft', 'joint gapes'), { size, color: P.active, weight: 700 });
        lab.put([2, 3, 4].flatMap((k) => [{ x: (g1 + g2) / 2, y: yb + k * size + 6 + 2 * (k - 1), anchor: 'middle' }, { x: g2, y: yb + k * size + 6 + 2 * (k - 1), anchor: maxLeft ? 'end' : 'start' }]), 'σ_min = 0', { size: size - 1, color: P.active });
        return pg([[g1, yb], [g2, yb], [g2, yb + 4]], { stroke: P.active, w: 1, dash: '2 2' }) + ln(g1, yb, g2, yb, P.active, { w: 1.8 });
      }
      const yT = yb + Math.max(0, sMin) * k + size + 2;
      lab.put([{ x: xMinEdge - dir * 2, y: yT, anchor: maxLeft ? 'end' : 'start' }, { x: xMinEdge + dir * 3, y: yb + Math.max(0, sMin) * k, anchor: maxLeft ? 'start' : 'end' }], `σ_min = ${nf(sMin, dd)}`, { size, color: P.result, weight: 700 });
      return ln(xMinEdge, yb, xMinEdge, yb + Math.max(0, sMin) * k, P.result, { w: 2.2 });
    }));
    if (!sp.gaping && fin(sp.sigmaMean)) {
      const ym = yb + sp.sigmaMean * k;
      // Zusatz frei von der eigenen Linie (der tiefgestellte Index deckte sie sonst zur Hälfte ab). Die Linie gehört zur
      // Zusatzangabe: Ohne Zahl lag sie als halb verdeckter Strich auf der schrägen Unterkante der Spannungsfigur, denn
      // dort, in der Mitte, hat die Figur genau die Höhe σ_m. Mit hellem Saum über die ganze Breite ist sie ganz zu sehen
      const dl = detailLabels(W, track, lab, [{ x1: X(0), x2: X(b), y1: ym - 2, y2: ym + 2 }]);
      const mean = ln(X(0), ym, X(b), ym, P.paper, { w: 3.6 }) + ln(X(0), ym, X(b), ym, P.result, { w: 1.4, dash: '5 2.5' });
      over += skD('sigma_m', mean + grab(dl, () => { dl.put([{ x: xm, y: ym - 6, anchor: 'middle' }, { x: xm, y: ym + size + 3, anchor: 'middle' }, { x: xm + 28, y: ym + 3 }, { x: xm - 28, y: ym + 3, anchor: 'end' }, { x: xm + 4, y: ym - 6 }, { x: xm - 4, y: ym - 6, anchor: 'end' }], `σ_m = ${view.N} / ${view.bSym} = ${nf(sp.sigmaMean, dd)}`, { size, color: P.result, weight: 700 }); }));
    }
    yLow = yb + depth;
  } else {
    lab.put([{ x: X(b / 2), y: yb + 16, anchor: 'middle' }], L('Resultierende ausserhalb der Sohle', 'resultant outside the base'), { size: size - 0.5, color: P.active });
  }
  // Masse unter dem Sohldruck
  let yk = yLow + 22;
  const rowDim = (id, x1, x2, text, color, ext) => {
    const y = yk;
    over += skG(id, grab(lab, () => {
      lab.block(Math.min(x1, x2) - 3, y - 2, Math.max(x1, x2) + 3, y + 2);
      dimHLabel(lab, x1, x2, y, text, { color, size: size - 0.5, below: true });
      return dimH(x1, x2, y, { color, ext });
    }));
    yk += 21;
  };
  if (valid && sp.gaping && fin(sp.a)) {
    // a – a – a: N greift im Schwerpunkt des Druckdreiecks an, die gedrückte Breite ist 3a
    const y = yk;
    const p0 = maxLeft ? 0 : b;
    const sgn = maxLeft ? 1 : -1;
    const xs = [0, 1, 2, 3].map((i) => X(clamp(p0 + sgn * i * sp.a, 0, b)));
    over += skG('a', grab(lab, () => {
      lab.block(Math.min(...xs) - 3, y - 2, Math.max(...xs) + 3, y + 2);
      dimHLabel(lab, xs[0], xs[1], y, `a = ${nf(sp.a, m3)}`, { color: P.result, size: size - 0.5, below: true });
      [[xs[1], xs[2]], [xs[2], xs[3]]].forEach(([u, w]) => { if (Math.abs(w - u) > 12) lab.put([{ x: (u + w) / 2, y: y + size + 1, anchor: 'middle' }], 'a', { size: size - 1, color: P.result }); });
      return dimLine(Math.min(...xs) - 3, y, Math.max(...xs) + 3, y, { color: P.result }) + xs.map((x) => dimSlash(x, y, false, { k: 0.62, color: P.result })).join('')
        + extLine(xn, yb + 2, xn, y + 3);
    }));
    yk += 21;
    rowDim('b_Druck', maxLeft ? X(0) : X(b - bc), maxLeft ? X(bc) : X(b), `b_{${L('Druck', 'contact')}} = 3a = ${nf(bc, m3)}`, P.result, null);
    const dl = detailLabels(W, track, lab);
    over += skG('core', coreBand) + skD('core', grab(dl, () => { dl.put([{ x: xm, y: yb + size + 6, anchor: 'middle' }], `${L('Kern', 'kern')}: ${view.bSym}/6 = ${nf(b / 6, m3)}`, { size: size - 0.5, color: HL(), weight: 600 }); }));
    const dx = detailLabels(W, track, lab);
    over += skD('x_R', grab(dx, () => {
      const yx = top + 22;
      dimHLabel(dx, X(0), xn, yx, `${view.xSym} = ${nf(sp.xR, m3)}`, { color: P.result, size: size - 0.5 });
      return dimH(X(0), xn, yx, { color: P.result });
    }));
  } else {
    rowDim('x_R', X(0), xn, `${view.xSym} = ${nf(sp.xR, m3)}`, P.result, [[xn, yb + 2]]);
    over += skG('core', grab(lab, () => {
      const y = yk;
      lab.block(X(b / 3) - 3, y - 2, X(2 * b / 3) + 3, y + 2);
      dimHLabel(lab, xm, X(2 * b / 3), y, `${view.bSym}/6 = ${nf(b / 6, m3)}`, { color: HL(), size: size - 0.5, below: true });
      lab.put([{ x: X(b / 3) + 2, y: yb + size + 4.5 }, { x: X(b / 3) - 2, y: yb + size + 4.5, anchor: 'end' }], L('Kern', 'kern'), { size: size - 1, color: HL() });
      return coreBand + dimLine(X(b / 3) - 3, y, X(2 * b / 3) + 3, y, { color: HL() }) + [X(b / 3), xm, X(2 * b / 3)].map((x) => dimSlash(x, y, false, { k: 0.62, color: HL() })).join('');
    }));
    yk += 21;
  }
  const yB = yk;
  over += skG('b', grab(lab, () => {
    lab.block(X(0) - 3, yB - 2, X(b) + 3, yB + 2);
    dimHLabel(lab, X(0), X(b), yB, `${view.bSym} = ${nf(b, view.incl ? m3 : Math.max(2, dd))}`, { size: size - 0.5, below: true });
    return dimH(X(0), X(b), yB, { ext: [[X(0), yb + 2], [X(b), yb + 2]] });
  }));

  const turned = view.incl ? ` (${L(`geneigte Sohle, Bild um α_s = ${ang(shape.soleAngle)}° gedreht: die Sohle liegt waagrecht, Länge b′ = ${nf(b, m3)} m`, `inclined base, picture rotated by α_s = ${ang(shape.soleAngle)}°: the base lies horizontal, length b′ = ${nf(b, m3)} m`)})` : '';
  const aria = valid
    ? `${L('Skizze zum Sohldruck', 'Sketch for the base pressure')}${turned}: ${view.N} = ${nf(sp.N, dd)} kN/m, ${view.xSym.replace('_', '')} = ${nf(sp.xR, m3)} m, e = ${nf(e, m3)} m, ${view.bSym}/6 = ${nf(b / 6, m3)} m, σ_max = ${nf(sp.sigmaMax, dd)} kN/m², σ_min = ${nf(num(sp.sigmaMin), dd)} kN/m²`
      + `${sp.gaping ? `${L(', klaffende Fuge', ', gaping joint')}${fin(sp.a) ? `: a = ${nf(sp.a, m3)} m, b_${L('Druck', 'contact')} = 3a = ${nf(bc, m3)} m` : ''}` : `${fin(sp.sigmaMean) ? `, σ_m = ${nf(sp.sigmaMean, dd)} kN/m²` : ''}`}.`
    : `${L('Skizze zum Sohldruck', 'Sketch for the base pressure')}: N = ${nf(sp.N, dd)} kN/m ${L('liegt ausserhalb der Sohle', 'lies outside the base')}, e = ${nf(e, m3)} m, b = ${nf(b, Math.max(2, dd))} m.`;
  return svgRoot(W, Math.max(yB + size + 8, lowest(track) + 3), body + lab.svg + over, aria);
}

// ---------------------------------------------------------------- Stützmauer: Bausteine für Teilflächen und Gewichte

// Rahmen für einen Ausschnitt (Meter → px), wie wallFrame, aber mit eigenen Grenzen
function boxFrame(xMin, xMax, yMin, yMax, W, margins, maxH, axisY = 0) {
  const s = Math.min((W - margins.left - margins.right) / Math.max(xMax - xMin, EPS), maxH / Math.max(yMax - yMin, EPS));
  const x0 = margins.left + (W - margins.left - margins.right - (xMax - xMin) * s) / 2;
  const X = (x) => x0 + (x - xMin) * s;
  const Y = (y) => margins.top + (yMax - y) * s;
  // yb: Höhe der Spornspitze (y = 0), ya: Kippachse, yLow: tiefster Punkt (geneigte Sohle, Schubnocke)
  return { s, X, Y, yb: Y(0), ya: Y(num(axisY)), yLow: Y(yMin), xMin, xMax, H: Y(yMin) + margins.bottom };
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

const BADGE_R = 7.4;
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
// lab.soft: Hilfslinien, denen sie ausweicht, solange es einen anderen Platz gibt
function badge(lab, spots, n, at, color, soft = true) {
  const r = BADGE_R;
  for (const c of spots) {
    if (!fin(c[0]) || !fin(c[1])) continue;
    const box = { x1: c[0] - r - 1, x2: c[0] + r + 1, y1: c[1] - r - 1, y2: c[1] + r + 1 };
    if (!lab.fits(box, soft)) continue;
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
    out += txt(c[0], c[1] + 3.9, String(n), { size: SKETCH_MIN_FONT, color, anchor: 'middle', weight: 600, halo: false });
    return out;
  }
  return soft && lab.soft ? badge(lab, spots, n, at, color, false) : '';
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
  const which = d.which === 'wall' ? 'wall' : d.which === 'key' ? 'key' : 'footing';
  const res = wall.bodies && wall.bodies[which];
  const parts = Array.isArray(d.parts) ? d.parts : [];
  if (!res || !fin(res.A) || !(res.A > EPS) || !fin(res.xs) || !fin(res.ys) || !parts.length) return '';
  if (!parts.every((p) => p && Array.isArray(p.pts) && p.pts.length >= 3 && p.pts.every((q) => fin(q[0]) && fin(q[1])) && fin(p.x) && fin(p.y) && fin(p.A))) return '';
  const shape = wallShape(wall, d.model);
  const g = shape.g;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const isF = which === 'footing';
  const isK = which === 'key';
  const idx = isF ? 'F' : isK ? 'N' : 'W';
  const W = viewWidth(SKETCH_WIDTH);
  const size = 9;
  const hFM = num(g.hFM);
  const pad = Math.max(0.06 * shape.b, 0.1);
  // Fundament und Nocke: Ausschnitt mit einem Stück Wand darüber; Wand: ganzer Schnitt (y zählt ab der Spornspitze,
  // geneigte Sohle und Schubnocke liegen darunter)
  const stub = Math.min(Math.max(shape.wallTopY - hFM, 0), Math.max(0.45 * hFM, 0.3));
  const yTop = isF || isK ? hFM + stub : shape.wallTopY;
  const F = boxFrame(-pad, shape.b + pad, num(shape.low), yTop, W, { left: 62, right: 14, top: 18, bottom: 0 }, isF || isK ? 120 : 175);
  const lab = new Labels(W);
  const Pts = (list) => list.map(([x, y]) => [F.X(x), F.Y(y)]);
  const footPx = Pts(shape.footing);
  const wallPx = Pts(shape.wall);
  const keyPx = shape.key ? Pts(shape.key) : null;
  const own = isF ? footPx : isK ? keyPx : wallPx;
  let body = soleLine(shape, F, -pad, shape.b + pad);
  if (isF || isK) {
    const cut = clipBelow(shape.wall, yTop);
    if (cut.length >= 3) {
      body += faintConcrete(Pts(cut));
      const xs = cut.filter((p) => Math.abs(p[1] - yTop) < 1e-6).map((p) => F.X(p[0]));
      if (xs.length >= 2) body += breakLine(Math.min(...xs) - 4, Math.max(...xs) + 4, F.Y(yTop));
    }
    body += isF ? (keyPx ? faintConcrete(keyPx) : '') + concreteFill(footPx) : faintConcrete(footPx) + (keyPx ? concreteFill(keyPx) : '');
  } else {
    body += faintConcrete(footPx) + (keyPx ? faintConcrete(keyPx) : '') + concreteFill(wallPx);
  }
  const yUnder = Math.max(F.yb, F.yLow);
  const solids = [footPx, wallPx, ...(keyPx ? [keyPx] : [])];
  // Teilflächen: Grenzen gestrichelt, Schwerpunkt als Punkt
  const partPx = parts.map((p) => Pts(p.pts));
  const dots = parts.map((p) => [F.X(p.x), F.Y(p.y)]);
  const track = [lab];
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
  const m3 = Math.max(3, dd);
  const ownBoxes = [];
  // Hilfslinien der beiden Masse (von S nach links und nach unten): Sie liefen durch die Nummer 1
  lab.soft = [{ x1: xd, x2: sx - 5, y1: sy - 1, y2: sy + 1 }, { x1: sx - 1, x2: sx + 1, y1: sy + 5, y2: yUnder + 22 }];
  parts.forEach((p, i) => {
    const id = `part${i + 1}`;
    const n0 = lab.boxes.length;
    marks += skG(id, pg(partPx[i], { fill: P.ink, op: 0.03 + 0.05 * (i % 3), stroke: P.ink, w: 0.8, dash: '3 2', sop: 0.8, cls: 'sk-area' }) + dot(dots[i][0], dots[i][1], P.ink)
      + badge(lab, badgeSpots(partPx[i], dots[i], solids), i + 1, dots[i], P.ink));
    ownBoxes.push(boxesSince(lab, n0));
  });
  lab.soft = null;
  let yd = 0;
  marks += skG('S', grab(lab, () => {
    lab.put([{ x: sx + 7, y: sy - 5 }, { x: sx - 7, y: sy - 5, anchor: 'end' }, { x: sx + 7, y: sy + 12 }, { x: sx - 7, y: sy + 12, anchor: 'end' }, { x: sx, y: sy - 9, anchor: 'middle' },
      { x: sx + 13, y: sy + 3 }, { x: sx + 20, y: sy - 5 }, { x: sx + 20, y: sy + 12 }, { x: sx - 20, y: sy - 5, anchor: 'end' }, { x: sx - 20, y: sy + 12, anchor: 'end' }],
      `S_${idx}`, { size, color: P.result, weight: 700 });
    yd = Math.max(yUnder + 22, lab.bottom + 13);
    let out = dimRow(lab, F.X(0), sx, yd, [[F.X(0), F.yb + 2], [sx, sy + 5]], `x_${idx} = ${nf(res.xs, m3)}`, P.result, size);
    out += dimV(xd, F.yb, sy, { color: P.result, ext: [[sx - 5, sy], [F.X(Math.min(0, ...shape.footing.map((q) => q[0]))) - 2, F.yb]] });
    const yText = `y_${idx} = ${nf(res.ys, m3)}`;
    if (!dimVLabel(lab, xd, F.yb, sy, yText, { color: P.result, size, side: 'left' })) lab.put([{ x: 2, y: Math.min(F.yb, sy) - 5 }, { x: 2, y: Math.max(F.yb, sy) + size + 4 }, { x: 2, y: Math.min(F.yb, sy) - 18 }], yText, { color: P.result, size });
    return out + centroidMark(sx, sy, P.result);
  }));
  // Zusatz je Teilfläche: Koordinaten ihres Schwerpunkts mit Hilfslinien zu den Achsen. Zuletzt gesetzt (alle
  // Beschriftungen des Bilds stehen schon): frei von der eigenen Nummer, dem Punkt und den Hilfslinien
  const hBody = Math.max(yd + 6, lowest(track) + 3);
  parts.forEach((p, i) => {
    const [x, y] = dots[i];
    const dl = detailLabels(W, track, lab, [...ownBoxes[i], boxAt(x, y, 3), { x1: x - 1.5, x2: x + 1.5, y1: Math.min(y, F.yb), y2: Math.max(y, F.yb) }, { x1: Math.min(F.X(0), x), x2: Math.max(F.X(0), x), y1: y - 1.5, y2: y + 1.5 }], hBody - 3);
    dl.blockLine([...partPx[i], partPx[i][0]], 1); // nicht quer über dem eigenen Umriss: ganz innen oder ganz aussen
    marks += skD(`part${i + 1}`, grab(dl, () => {
      const text = `x = ${nf(p.x, m3)}, y = ${nf(p.y, m3)}`;
      dl.put([...spotsAround(x, y, size), { x: 2, y: y - 14 }, { x: W - 2, y: y - 14, anchor: 'end' }, { x: 2, y: y + 20 }, { x: W - 2, y: y + 20, anchor: 'end' }], text, { size, color: P.ink, weight: 600 });
      return ln(x, y, x, F.yb, P.ink, { w: 0.7, dash: '1.5 2' }) + ln(F.X(0), y, x, y, P.ink, { w: 0.7, dash: '1.5 2' });
    }));
  });

  const shapeName = (p) => (p.shape === 'rect' ? L('Rechteck', 'rectangle') : p.shape === 'para' ? L('Parallelogramm', 'parallelogram') : L('Dreieck', 'triangle'));
  const list = parts.map((p, i) => {
    const name = Array.isArray(p.name) ? L(...p.name) : '';
    const label = name && name !== shapeName(p) ? `${name}, ${shapeName(p)}` : shapeName(p);
    return `${i + 1} ${label}: A = ${nf(p.A, m)} m², x = ${nf(p.x, m)} m, y = ${nf(p.y, m)} m`;
  });
  const aria = `${isF ? L('Skizze der Teilflächen des Fundaments', 'Sketch of the parts of the footing') : isK ? L('Skizze der Schubnocke unter der Sohle', 'Sketch of the shear key below the base') : L('Skizze der Teilflächen der Wand', 'Sketch of the parts of the wall stem')}`
    + ` (${L('Nummern wie in der Tabelle, x ab der linken Fundamentkante, y ab der Spornspitze nach oben', 'numbers as in the table, x from the left edge of the footing, y upwards from the toe tip')}): ${list.join('; ')}; `
    + `${L('gemeinsamer Schwerpunkt', 'common centroid')} S_${idx}: x_${idx} = ${nf(res.xs, m)} m, y_${idx} = ${nf(res.ys, m)} m.`;
  return svgRoot(W, Math.max(yd + 6, lowest(track) + 3), body + lab.svg + marks, aria);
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
  const W = viewWidth(SKETCH_WIDTH);
  const size = 9;
  const pad = Math.max(0.08 * shape.b, 0.15);
  const F = boxFrame(-pad, shape.b + pad, num(shape.low), shape.wallTopY, W, { left: 22, right: 22, top: 16, bottom: 0 }, 165, shape.axisY);
  const lab = new Labels(W);
  const Pts = (list) => list.map(([x, y]) => [F.X(x), F.Y(y)]);
  let body = soleLine(shape, F, -pad, shape.b + pad);
  body += shape.concrete.map((poly) => concreteFill(Pts(poly))).join('');
  const pF = [F.X(Fb.xs), F.Y(Fb.ys)];
  const pW = [F.X(Wb.xs), F.Y(Wb.ys)];
  const pT = [F.X(T.xs), F.Y(T.ys)];
  // Schubnocke: dritter Körper
  const Kb = bd.key && fin(bd.key.xs) && fin(bd.key.ys) && bd.key.A > EPS ? bd.key : null;
  const pK = Kb ? [F.X(Kb.xs), F.Y(Kb.ys)] : null;
  // S liegt auf der Verbindung von S_F und S_W (flächengewichtet); mit Nocke: Linien von den Teilschwerpunkten zu S
  if (pK) body += [pF, pW, pK].map((p) => ln(p[0], p[1], pT[0], pT[1], P.muted, { w: 0.9, dash: '3 2' })).join('');
  else body += ln(pF[0], pF[1], pW[0], pW[1], P.muted, { w: 0.9, dash: '3 2' });
  let marks = '';
  [pF, pW, ...(pK ? [pK] : [])].forEach(([x, y]) => lab.block(x - 4.5, y - 4.5, x + 4.5, y + 4.5));
  const len = 30;
  lab.block(pT[0] - 5.5, pT[1] - 5.5, pT[0] + 5.5, pT[1] + 5 + len);
  const xa = wall.axis && fin(wall.axis.x) ? wall.axis.x : 0;
  const name = L('Mauer', 'wall');
  const m3 = Math.max(3, dd);
  const track = [lab];
  const tipY = pT[1] + 4.5 + len;
  let y = Math.max(F.yb, F.yLow, tipY) + 16;
  const lever = fin(T.lever) ? T.lever : T.xs - xa;
  // Gewicht neben dem Pfeil im Freien (nicht quer über dem Umriss): unter der Sohle beim Pfeil, sonst seitlich
  marks += skG('G_Mauer', grab(lab, () => {
    lab.put([{ x: pT[0] + 7, y: pT[1] - 4 }, { x: pT[0] - 7, y: pT[1] - 4, anchor: 'end' }, { x: pT[0], y: pT[1] - 8, anchor: 'middle' }], 'S', { size, color: P.result, weight: 700 });
    let out = dimRow(lab, F.X(0), pT[0], y, [[F.X(0), F.yb + 2], [pT[0], tipY + 2]], `x_{${name}} = ${nf(T.xs, m3)}`, P.result, size);
    if (Math.abs(xa) > EPS) {
      y += 15;
      out += dimRow(lab, F.X(xa), pT[0], y, [[F.X(xa), F.ya + 4]], `a_{${name}} = ${nf(Math.abs(lever), m3)}`, turnColor(lever), size);
    }
    const text = `G_{${name}} = ${nf(T.G, dd)}`;
    const xr = Math.max(...shape.wall.map((p) => F.X(p[0])), pT[0]) + 8;
    const xl = Math.min(...shape.wall.map((p) => F.X(p[0])), pT[0]) - 8;
    const yF = F.Y(Math.max(...shape.footing.map((p) => p[1]))) - 6;
    lab.put([{ x: xr, y: yF }, { x: xl, y: yF, anchor: 'end' }, { x: xr, y: yF - 14 }, { x: xl, y: yF - 14, anchor: 'end' }, { x: pT[0] + 7, y: pT[1] + len - 2 }, { x: pT[0] - 7, y: pT[1] + len - 2, anchor: 'end' }], text, { size, color: P.result, weight: 700 });
    return out + arrow(pT[0], pT[1] + 4.5, pT[0], pT[1] + 4.5 + len, P.result, { w: 1.7, head: 6 }) + centroidMark(...pT, P.result, 4.4);
  }));
  const centroids = [[pF, 'S_F', Fb], [pW, 'S_W', Wb], ...(pK ? [[pK, 'S_N', Kb]] : [])];
  for (const [p, t] of centroids) {
    marks += skG(t, grab(lab, () => {
      lab.put([{ x: p[0] + 6, y: p[1] - 4 }, { x: p[0] - 6, y: p[1] - 4, anchor: 'end' }, { x: p[0] + 6, y: p[1] + 11 }, { x: p[0] - 6, y: p[1] + 11, anchor: 'end' }], t, { size: size - 0.5, color: P.muted, weight: 600, halo: true });
      return centroidMark(...p, P.muted, 3.4);
    }));
  }
  const yText = y + 22;
  body += axisWithLabel(lab, F, xa, yText, L('Kippachse', 'overturning axis'), size - 0.5);
  // Zusatz: Koordinaten der Teilschwerpunkte. Die Zeile der Rechnung hebt G, S_F und S_W zusammen hervor – alles, was
  // im Bild beschriftet ist, steht dann voll da: Die Koordinaten teilen sich einen Platzhalter und lassen Namen,
  // Gewicht, Pfeil und Masse frei (07.12.2026: „x = 2.121, y = 0.464“ lag auf „G_Mauer = 171.50“)
  // Schubnocke: Ihre Angabe findet neben S_N selten Platz. Sie steht dann mit dem Namen („S_N: x = …“) rechts der Kippachse,
  // sonst in einer Zeile darunter (Änderungsprüfung 20.12.2026: ohne Namen am rechten Rand galt sie scheinbar für S_F)
  const axisBox = lab.boxes[lab.boxes.length - 1]; // Beschriftung der Kippachse
  const coords = (b) => `x = ${nf(b.xs, m3)}, y = ${nf(b.ys, m3)}`;
  const keyText = Kb ? `S_N: ${coords(Kb)}` : '';
  const keySize = readable(size);
  const keyWidth = Kb ? richWidth(keyText, keySize, 600) : 0;
  const keyX = W - 9 - keyWidth; // so weit rechts darf sie höchstens beginnen (Ränder und Abstand in Labels.put)
  const keySpot = axisBox.x2 + 8 <= keyX ? { x: axisBox.x2 + 8, y: axisBox.y2 - 0.3 * keySize } : { x: Math.max(5, Math.min(F.X(xa) - 6, keyX)), y: axisBox.y2 + keySize + 3 };
  const bottom = Math.max(yText + 6, lowest(track) + 3, Kb ? keySpot.y + 0.3 * keySize + 6 : 0);
  const dl = detailLabels(W, track, null, [...lab.boxes, { x1: pT[0] - 3, x2: pT[0] + 3, y1: pT[1], y2: tipY + 2 }], bottom - 3);
  for (const [p, t, b] of centroids) {
    marks += skD(t, grab(dl, () => {
      const opts = { size, color: P.ink, weight: 600, gap: 2.5 };
      if (t === 'S_N') {
        dl.put([keySpot], keyText, opts);
        return;
      }
      dl.put([...spotsAround(p[0], p[1], size, 12), ...[-16, 4, 18, -32, 32, -48, 46].flatMap((d) => [{ x: 2, y: p[1] + d }, { x: W - 5, y: p[1] + d, anchor: 'end' }])], coords(b), opts);
    }), 'S');
  }
  const gamma = fin(bd.gamma) ? bd.gamma : null;
  const aria = `${L('Skizze zum Eigengewicht', 'Sketch of the self-weight')}: ${L('Schwerpunkt des Fundaments', 'centroid of the footing')} S_F (x = ${nf(Fb.xs, m)} m, y = ${nf(Fb.ys, m)} m), `
    + `${L('der Wand', 'of the wall stem')} S_W (x = ${nf(Wb.xs, m)} m, y = ${nf(Wb.ys, m)} m)${Kb ? `, ${L('der Schubnocke', 'of the shear key')} S_N (x = ${nf(Kb.xs, m)} m, y = ${nf(Kb.ys, m)} m)` : ''}; ${L('gemeinsamer Schwerpunkt', 'common centroid')} S${Kb ? '' : ` ${L('auf ihrer Verbindungslinie', 'on the line between them')}`}: `
    + `x_${name} = ${nf(T.xs, m)} m, y_${name} = ${nf(T.ys, m)} m; G_${name} = ${nf(T.G, dd)} kN/m${gamma !== null && fin(T.A) ? ` (γ = ${nf(gamma, 1)} kN/m³ · A = ${nf(T.A, m)} m²)` : ''}`
    + `${Math.abs(xa) > EPS ? `; ${L('Hebel zur Kippachse', 'lever arm to the overturning axis')} a_${name} = ${nf(Math.abs(lever), m)} m` : ''}.`;
  return svgRoot(W, Math.max(bottom, lowest(track) + 3), body + lab.svg + marks, aria);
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
  const W = viewWidth(310);
  const size = 9;
  const F = wallFrame(shape, W, { left: 28, right: 28, top: 18, bottom: 0 }, 160);
  const lab = new Labels(W);
  const Pts = (list) => list.map(([x, y]) => [F.X(x), F.Y(y)]);
  const book = soilBook(d.model);
  let body = `<g opacity="0.4">${wallBase(shape, F, { soilOp: 0.5 })}</g>`;
  const facePx = faces.map((f) => Pts(f.points.map((p) => [p.x, p.y])));
  const faceSvg = faces.map((f, i) => soilFill(facePx[i], book(f.layerId, f), { op: 0.85 }) + (f.wet ? waterTint(facePx[i]) : '') + pg(facePx[i], { stroke: P.result, w: 1.3 }));
  body += faceSvg.join('');
  const footPx = Pts(shape.footing);
  const wallPx = Pts(shape.wall);
  body += shape.concrete.map((poly) => concreteFill(Pts(poly))).join('');
  body += planeLine(shape, F, lab, size);
  const dots = faces.map((f) => [F.X(f.xs), F.Y(f.ys)]);
  dots.forEach(([x, y]) => lab.block(x - 2.5, y - 2.5, x + 2.5, y + 2.5));
  let marks = '';
  const m3 = Math.max(3, dd);
  const track = [lab];
  const pT = [F.X(tot.xs), F.Y(tot.ys)];
  const len = 30;
  // Pfeil der Summe und sein Name zuerst sperren: die Nummern der Teilkörper weichen aus
  lab.block(pT[0] - 5.5, pT[1] - 5.5, pT[0] + 5.5, pT[1] + 5 + len);
  const name = L('Erde', 'soil');
  const xa = wall.axis && fin(wall.axis.x) ? wall.axis.x : 0;
  const tipY = pT[1] + 4.5 + len;
  let y = Math.max(F.yb, F.yLow, tipY) + 16;
  const lever = fin(tot.lever) ? tot.lever : tot.xs - xa;
  const sum = skG('G_Erde', grab(lab, () => {
    lab.put([{ x: pT[0] + 7, y: pT[1] + len - 2 }, { x: pT[0] - 7, y: pT[1] + len - 2, anchor: 'end' }, { x: pT[0] + 7, y: pT[1] - 5 }, { x: pT[0] - 7, y: pT[1] - 5, anchor: 'end' }],
      `G_{${name}} = ${nf(tot.G, dd)}`, { size, color: P.result, weight: 700 });
    let out = dimRow(lab, F.X(0), pT[0], y, [[F.X(0), F.yb + 2], [pT[0], tipY + 2]], `x_{${name}} = ${nf(tot.xs, m3)}`, P.result, size);
    if (Math.abs(xa) > EPS) {
      y += 15;
      out += dimRow(lab, F.X(xa), pT[0], y, [[F.X(xa), F.ya + 4]], `a_{${name}} = ${nf(Math.abs(lever), m3)}`, turnColor(lever), size);
    }
    return out + arrow(pT[0], pT[1] + 4.5, pT[0], pT[1] + 4.5 + len, P.result, { w: 1.7, head: 6 }) + centroidMark(...pT, P.result, 4.4);
  }));
  const ownBoxes = [];
  lab.soft = [{ x1: pT[0] - 1, x2: pT[0] + 1, y1: tipY, y2: y }]; // Hilfslinie unter dem Pfeil der Summe
  faces.forEach((f, i) => {
    const n0 = lab.boxes.length;
    // Füllung unsichtbar (0), bis der Erdkörper hervorgehoben ist (.sk-area, css/solution-sketch.css)
    marks += skG(`part${i + 1}`, pg(facePx[i], { fill: P.result, op: 0, stroke: P.result, w: 1.3, cls: 'sk-area' }) + dot(dots[i][0], dots[i][1], P.ink) + badge(lab, badgeSpots(facePx[i], dots[i], [footPx, wallPx]), i + 1, dots[i], P.ink));
    ownBoxes.push(boxesSince(lab, n0));
  });
  lab.soft = null;
  const yText = y + 22;
  body += axisWithLabel(lab, F, xa, yText, L('Kippachse', 'overturning axis'), size - 0.5);
  // Zusatz je Erdkörper: Gewicht und Lage mit Lot auf die Sohle. Zuletzt gesetzt: frei von Nummer, Punkt und Lot
  const hBody = Math.max(yText + 6, lowest(track) + 3);
  faces.forEach((f, i) => {
    const [x, yy] = dots[i];
    const dl = detailLabels(W, track, lab, [...ownBoxes[i], boxAt(x, yy, 3), { x1: x - 1.5, x2: x + 1.5, y1: Math.min(yy, F.yb), y2: Math.max(yy, F.yb) }], hBody - 3);
    dl.blockLine([...facePx[i], facePx[i][0]], 1); // nicht quer über dem eigenen Umriss
    marks += skD(`part${i + 1}`, grab(dl, () => {
      dl.put([...spotsAround(x, yy, size), { x: W - 2, y: yy - 14, anchor: 'end' }, { x: 2, y: yy - 14 }], `G = ${nf(f.G, dd)}, x = ${nf(f.xs, m3)}`, { size, color: P.ink, weight: 600 });
      return ln(x, yy, x, F.yb, P.ink, { w: 0.7, dash: '1.5 2' });
    }));
  });
  marks += sum;
  const faceText = (f, i) => {
    const where = f.side === 'passive' ? L('Sporn', 'toe') : L('Ferse', 'heel');
    const nr = pieceNr(f);
    return `${i + 1} ${where}, ${f.side === 'passive' ? L('passive Schicht', 'passive layer') : L('Schicht', 'layer')} ${nr}${f.wet ? ` (γ′)` : ''}: G = ${nf(f.G, dd)} kN/m, x = ${nf(f.xs, m3)} m`;
  };
  const where = shape.plane ? L(' bis zur lotrechten Ebene durch das Fersenende', ' up to the vertical plane through the heel end') : '';
  const aria = `${L('Skizze der Erdlast', 'Sketch of the soil load')}: ${L('Erdkörper über Ferse und Sporn', 'soil bodies above heel and toe')}${where} (${L('Nummern wie in der Tabelle', 'numbers as in the table')}): `
    + `${faces.map(faceText).join('; ')}; G_${name} = ${nf(tot.G, dd)} kN/m ${L('bei', 'at')} x_${name} = ${nf(tot.xs, m)} m`
    + `${Math.abs(xa) > EPS ? `, ${L('Hebel zur Kippachse', 'lever arm to the overturning axis')} a_${name} = ${nf(Math.abs(lever), m)} m` : ''}.`;
  return svgRoot(W, Math.max(yText + 6, lowest(track) + 3), body + lab.svg + marks, aria);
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
  const W = viewWidth(SKETCH_WIDTH);
  const size = 9;
  const F = wallFrame(shape, W, { left: 24, right: 24, top: 60, bottom: 0 }, 140);
  const lab = new Labels(W);
  const base = wallBase(shape, F, { soilOp: 0.5 });
  let body = '';
  blockWall(lab, shape, F);
  // Streifen über der Ferse: bei geneigter Wand vom Wandrücken auf Geländehöhe (x_tR) bis zum Fersenende (b_q)
  const tilted = Boolean(s.tilted) && fin(s.from) && fin(s.to);
  const x1 = tilted ? s.from : num(g.bL) + num(g.bW);
  const x2 = tilted ? s.to : shape.b;
  const wName = tilted ? 'b_q' : 'b_R';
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
  const m3 = Math.max(3, dd);
  body += dimRow(lab, F.X(x1), F.X(x2), y, [[F.X(x1), F.yb + 2], [F.X(x2), F.yb + 2]], `${wName} = ${nf(x2 - x1, m)}`, P.load, size);
  y += 15;
  // Hilfslinie von x_q erst unter der Kette von b_R (lief sonst durch deren Zahl)
  body += dimRow(lab, F.X(0), xq, y, [[F.X(0), F.yb + 2]], `x_q = ${nf(s.x, m3)}`, P.load, size);
  const lever = fin(s.lever) ? s.lever : s.x - xa;
  if (Math.abs(xa) > EPS) {
    y += 15;
    body += dimRow(lab, F.X(xa), xq, y, [[F.X(xa), F.ya + 4]], `a_q = ${nf(Math.abs(lever), m3)}`, s.resisting ? turnColor(lever) : P.muted, size);
  }
  const yText = y + 22;
  const axisSvg = grab(lab, () => axisWithLabel(lab, F, xa, yText, L('Kippachse', 'overturning axis'), size - 0.5));
  const use = s.resisting
    ? L('ständig, zählt beim Kippen und Gleiten als haltendes Gewicht', 'permanent, counts as a stabilising weight for overturning and sliding')
    : L('veränderlich, zählt beim Kippen und Gleiten nicht als haltendes Gewicht', 'variable, does not count as a stabilising weight for overturning and sliding');
  const aria = `${L('Skizze der Auflast', 'Sketch of the surcharge')}: q = ${ang(s.q)} kN/m² ${L('auf der Breite', 'on the width')} ${wName} = ${nf(x2 - x1, m)} m ${L('über der Ferse', 'above the heel')}; `
    + `G_q = ${nf(s.G, dd)} kN/m ${L('in der Mitte', 'in the middle')}, x_q = ${nf(s.x, m)} m${Math.abs(xa) > EPS ? `, a_q = ${nf(Math.abs(lever), m)} m` : ''}; ${use}.`;
  const own = body + lab.svg;
  return svgRoot(W, Math.max(yText + 6, lab.bottom + 3), base + axisSvg + skG('G_q', own), aria);
}

// ---------------------------------------------------------------- 5 Erddruck-Anteile und Momente um die Kippachse

// Druckflächen einer Seite zerlegt: je Teilschicht nebeneinander Auflast-Streifen, Boden-Rechteck und Dreieck, das
// Wasser aussen daran, die Kohäsion als abgezogene Fläche gestrichelt. Breite jedes Teils = Kraft / gedrückte Höhe
// (gilt für jede Quelle des Rechenkerns). → Teile mit Fläche, Schwerpunkt und Ordinate in px
function pressureAreas(list, { x0, dir, yOf, span }) {
  const key = (p) => `${p.side === 'water' ? 'w' : 'e'}|${p.nr}|${p.piece}`;
  const hp = (p) => (fin(p.hPressure) && p.hPressure > EPS ? p.hPressure : Math.max(num(p.h), EPS));
  const zt = (p) => num(p.bottom) - hp(p);
  const width = (p) => (p.type === 'tri' ? (2 * Math.abs(p.F)) / hp(p) : p.side === 'water' ? Math.max(num(p.eStart), num(p.eEnd)) : Math.abs(p.F) / hp(p));
  // Erddruck je Teilschicht: Versatz der Teile
  const pieces = new Map();
  list.filter(({ p }) => p.side !== 'water').forEach((it) => {
    const k = key(it.p);
    if (!pieces.has(k)) pieces.set(k, { top: zt(it.p), bottom: num(it.p.bottom), q: 0, rect: 0, tri: 0 });
    const pc = pieces.get(k);
    if (it.p.type === 'surcharge') pc.q = width(it.p);
    else if (it.p.type === 'rect') pc.rect = width(it.p);
    else if (it.p.type === 'tri') pc.tri = width(it.p);
  });
  const grossAt = (z) => {
    let best = 0;
    for (const pc of pieces.values()) {
      if (z < pc.top - 1e-6 || z > pc.bottom + 1e-6) continue;
      const t = pc.bottom - pc.top > EPS ? (z - pc.top) / (pc.bottom - pc.top) : 1;
      best = Math.max(best, pc.q + pc.rect + pc.tri * t);
    }
    return best;
  };
  let eMax = EPS;
  for (const pc of pieces.values()) eMax = Math.max(eMax, pc.q + pc.rect + pc.tri);
  list.filter(({ p }) => p.side === 'water').forEach(({ p }) => {
    eMax = Math.max(eMax, grossAt(num(p.top) + 1e-4) + num(p.eStart), grossAt(num(p.bottom) - 1e-4) + num(p.eEnd));
  });
  const k = span / eMax;
  const X = (e) => x0 + dir * e * k;
  return list.map((it) => {
    const p = it.p;
    const y1 = yOf(zt(p));
    const y2 = yOf(num(p.bottom));
    const yc = yOf(num(p.z, (zt(p) + num(p.bottom)) / 2));
    const w = width(p);
    let poly;
    let xc;
    let outer;
    if (p.side === 'water') {
      const o1 = grossAt(num(p.top) + 1e-4);
      const o2 = grossAt(num(p.bottom) - 1e-4);
      const ya = yOf(num(p.top));
      poly = [[X(o1), ya], [X(o1 + num(p.eStart)), ya], [X(o2 + num(p.eEnd)), y2], [X(o2), y2]];
      const zc = num(p.z, (num(p.top) + num(p.bottom)) / 2);
      const t = num(p.bottom) - num(p.top) > EPS ? (zc - num(p.top)) / (num(p.bottom) - num(p.top)) : 0.5;
      xc = X(grossAt(zc) + (num(p.eStart) + (num(p.eEnd) - num(p.eStart)) * t) / 2);
      outer = X(o2 + num(p.eEnd));
    } else {
      const pc = pieces.get(key(p));
      if (p.type === 'cohesion') {
        poly = rectPts(X(0), y1, X(w), y2);
        xc = x0;
        outer = X(w);
      } else if (p.type === 'surcharge') {
        poly = rectPts(X(0), y1, X(w), y2);
        xc = X(w / 2);
        outer = X(w);
      } else if (p.type === 'tri') {
        const o = pc.q + pc.rect;
        poly = [[X(o), y1], [X(o + w), y2], [X(o), y2]];
        xc = X(o + w / 3);
        outer = X(o + w);
      } else {
        poly = rectPts(X(pc.q), y1, X(pc.q + w), y2);
        xc = X(pc.q + w / 2);
        outer = X(pc.q + w);
      }
    }
    return { ...it, poly, xc, yc, outer, y2, ord: w };
  });
}

function momentsSketch(d) {
  const wall = d.wall;
  const rows = (Array.isArray(wall.moments.rows) ? wall.moments.rows : []).filter((r) => r && fin(r.F) && fin(r.lever) && Math.abs(r.F) > EPS);
  if (!rows.length) return '';
  const shape = wallShape(wall, d.model);
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m3 = Math.max(3, dd);
  const W = viewWidth(420);
  // Am Handy bekommen die Druckflächen und die Spalten mit ihren Namen weniger Platz, sonst bliebe von der Mauer nichts
  const tight = W < 400;
  const size = 9.5;
  const pres = rows.filter((r) => r.kind === 'pressure' && wall.pressures && wall.pressures[r.pressure])
    .map((r) => ({ r, p: wall.pressures[r.pressure] })).filter(({ p }) => p && fin(p.F) && Math.abs(p.F) > EPS && fin(p.lever));
  const right = pres.filter(({ p }) => !pressureFromLeft(p));
  const left = pres.filter(({ p }) => pressureFromLeft(p));
  const withQ = rows.some((r) => r.kind === 'surcharge');
  const F = wallFrame(shape, W, { left: left.length ? (tight ? 76 : 96) : 30, right: right.length ? (tight ? 84 : 128) : 30, top: withQ ? 40 : 24, bottom: 0 }, 185);
  const lab = new Labels(W);
  const track = [lab];
  let body = wallBase(shape, F, { soilOp: 0.45 });
  blockWall(lab, shape, F, 1);
  const load = withQ && wall.surcharge && fin(wall.surcharge.x) ? wall.surcharge.x : null;
  if (load !== null) {
    const yq = F.Y(shape.terrain.y0 + shape.terrain.slope * (load - shape.terrain.x0));
    lab.block(F.X(load) - 4.5, yq - 31.5, F.X(load) + 4.5, yq - 1);
  }
  body += planeLine(shape, F, lab, size);
  const yb = F.yb;
  const yOf = (z) => F.Y(shape.D - z);
  // Farbe der Fläche nach der Herkunft (wie die Erddruck-Schritte), ohne Ansatz grau
  const fillOf = ({ r, p }) => (r.use === 'none' ? P.muted : p.side === 'water' ? P.water : p.side === 'passive' ? P.passive : p.type === 'cohesion' ? P.cohesion : p.type === 'surcharge' ? P.load : P.active);
  let over = '';
  const details = []; // Zusatzangaben der Druckanteile, gesetzt nach allen Beschriftungen
  const sideParts = (list, x0, dir, span, colX) => {
    if (!list.length) return;
    const parts = pressureAreas(list, { x0, dir, yOf, span });
    // Flächen: erst die Teile des Erddrucks, dann die abgezogene Kohäsion als gestrichelter Umriss
    parts.forEach((a) => {
      const color = fillOf(a);
      a.color = color;
      a.id = pressureId(a.p);
      a.area = a.p.type === 'cohesion' && a.p.side !== 'passive'
        ? pg(a.poly, { stroke: color, w: 1.1, dash: '3 2', fill: color, op: 0.06 })
        : areaFill(a.poly, color, { angle: 0, op: a.p.type === 'tri' ? 0.16 : 0.3 });
    });
    lab.block(Math.min(x0, ...parts.map((a) => a.outer)), Math.min(...parts.map((a) => a.poly[0][1])), Math.max(x0, ...parts.map((a) => a.outer)), Math.max(yb, ...parts.map((a) => a.y2)));
    // Namen in einer Spalte, in der Höhe ihrer Schwerpunkte (ohne Überdeckung auseinandergerückt)
    const order = parts.slice().sort((a, b) => a.yc - b.yc || Math.abs(a.xc - x0) - Math.abs(b.xc - x0));
    const size = SKETCH_MIN_FONT;
    const step = size + 1.5;
    let prev = -Infinity;
    order.forEach((a) => { a.ty = Math.max(a.yc + 3, prev + step); prev = a.ty; });
    const lift = Math.max(0, prev - (Math.max(yb, F.yLow) + 2));
    if (lift > 0) {
      order.forEach((a) => { a.ty -= lift; });
      prev = -Infinity;
      order.forEach((a) => { a.ty = Math.max(a.ty, prev + step, size + 2); prev = a.ty; });
    }
    order.forEach((a) => {
      const name = pressureName(a.p);
      const icon = a.p.type === 'rect' || a.p.type === 'tri' || (a.p.type === 'surcharge' && a.p.side !== 'water');
      const wName = richWidth(name, size, 600);
      const tx = dir > 0 ? colX : colX - (icon ? 8 : 0);
      let g = a.area + dot(a.xc, a.yc, a.color, 2);
      g += pl([[a.xc + dir * 3, a.yc], [colX - dir * 10, a.yc], [colX - dir * 3, a.ty - 3]], a.color, { w: 0.7, dash: '2 2' });
      g += txt(tx, a.ty, name, { size, color: a.color, weight: 600, anchor: dir > 0 ? 'start' : 'end' });
      if (icon) g += formIcon(dir > 0 ? tx + wName + 2.5 : colX - 6, a.ty, a.p.type === 'surcharge' ? 'rect' : a.p.type, a.color);
      const bx1 = dir > 0 ? colX : colX - wName - (icon ? 8 : 0);
      lab.block(bx1 - 2, a.ty - size, bx1 + wName + (icon ? 9 : 0) + 2, a.ty + 3);
      lab.bottom = Math.max(lab.bottom, a.ty + 3);
      over += skG(a.id, g);
      // Zusatz: Kraftpfeil im Schwerpunkt, Hebel h über der Kippachse (darunter negativ), Ordinate der Fläche.
      // Gesetzt wird er erst, wenn alle Beschriftungen des Bilds stehen (details): frei vom eigenen Namen und von
      // der Führungslinie dorthin, und möglichst auch frei von den Namen der anderen Anteile
      const nameBox = { x1: bx1 - 2, x2: bx1 + wName + (icon ? 9 : 0) + 2, y1: a.ty - size, y2: a.ty + 3 };
      const lead = { x1: Math.min(a.xc, colX - dir * 10), x2: Math.max(a.xc, colX - dir * 10), y1: a.yc - 1.5, y2: a.yc + 1.5 };
      details.push(() => {
        const dl = detailLabels(W, track, lab, [nameBox, lead]);
        return skD(a.id, grab(dl, () => {
          const pull = a.p.type === 'cohesion' && a.p.side !== 'passive';
          const xl = x0 - dir * 10;
          let out = pull ? arrow(x0 + dir, a.yc, x0 + dir * 24, a.yc, a.color, { w: 1.8, head: 6 }) : arrow(a.xc + dir * 22, a.yc, x0 + dir, a.yc, a.color, { w: 1.8, head: 6 });
          out += ln(xl - dir * 3, a.yc, x0, a.yc, a.color, { w: 0.7, dash: '1.5 2' }) + dimV(xl, F.ya, a.yc, { color: a.color });
          // Kraftpfeil und (nach der Hebelzahl) Masslinie des Hebels sperren: Die Ordinate steht nicht darauf
          dl.block(Math.min(x0, pull ? x0 + dir * 24 : a.xc + dir * 22), a.yc - 3, Math.max(x0, pull ? x0 + dir * 24 : a.xc + dir * 22), a.yc + 3);
          // kurzer Hebel (Anteil nahe der Achse): Zahl neben der Masslinie statt auf ihr
          if (Math.abs(F.ya - a.yc) < 34) dl.put([{ x: xl - dir * 4, y: Math.min(F.ya, a.yc) - 4, anchor: dir > 0 ? 'end' : 'start' }, { x: xl - dir * 4, y: Math.max(F.ya, a.yc) + size + 2, anchor: dir > 0 ? 'end' : 'start' }], `h = ${nf(a.p.lever, m3)}`, { color: a.color, size, weight: 600 });
          else dimVLabel(dl, xl, F.ya, a.yc, `h = ${nf(a.p.lever, m3)}`, { color: a.color, size, side: dir > 0 ? 'left' : 'right' });
          dl.block(xl - 3, Math.min(F.ya, a.yc), xl + 3, Math.max(F.ya, a.yc));
          const what = a.p.type === 'surcharge' ? 'K·q' : a.p.type === 'cohesion' ? L('Abzug', 'deduction') : a.p.side === 'water' ? 'w' : 'e';
          const side = dir > 0 ? 'start' : 'end';
          dl.put([{ x: a.outer + dir * 3, y: a.y2 - 2, anchor: side }, { x: a.outer + dir * 3, y: a.y2 + size, anchor: side }, { x: a.xc, y: a.y2 + size + 1, anchor: 'middle' },
            { x: a.outer + dir * 3, y: a.y2 - size - 3, anchor: side }, { x: a.outer + dir * 3, y: a.y2 + 2 * size + 1, anchor: side }, { x: a.xc, y: a.y2 + 2 * size + 2, anchor: 'middle' }, { x: x0 - dir * 16, y: a.y2 + size + 1, anchor: dir > 0 ? 'end' : 'start' }],
            `${what} = ${nf(a.ord, dd)} kN/m²`, { size: size - 0.5, color: a.color });
          return out;
        }));
      });
    });
  };
  const pxR = F.X(planeX(wall, right[0] && right[0].p));
  sideParts(right, pxR, 1, tight ? 46 : 58, Math.min(pxR + (tight ? 62 : 76), W - 46));
  const pxL = F.X(left[0] && fin(left[0].p.x) ? left[0].p.x : 0);
  sideParts(left, pxL, -1, tight ? 26 : 32, Math.max(pxL - (tight ? 40 : 48), 44));
  // Gewichte: Pfeil nach unten im Schwerpunkt, Hebel waagrecht ab der Kippachse
  const xa = wall.axis && fin(wall.axis.x) ? wall.axis.x : 0;
  // Zeile so hoch wie Zahl und Index: Bei 16 px sass die Zahl unter ihrer Linie auf der Linie des nächsten Hebels
  const rowY = (i) => Math.max(yb, F.yLow) + 20 + i * 20;
  const weights = [];
  for (const r of rows) {
    if (r.kind === 'concrete') {
      const t = wall.bodies && wall.bodies.total;
      if (t && fin(t.xs) && fin(t.ys)) weights.push({ r, id: 'G_Mauer', x: t.xs, y: t.ys, name: `G_{${L('Mauer', 'wall')}}`, lever: `a_{${L('Mauer', 'wall')}}` });
    } else if (r.kind === 'soil') {
      const t = wall.earthLoads && wall.earthLoads.total;
      if (t && fin(t.xs) && fin(t.ys)) weights.push({ r, id: 'G_Erde', x: t.xs, y: t.ys, name: `G_{${L('Erde', 'soil')}}`, lever: `a_{${L('Erde', 'soil')}}` });
    } else if (r.kind === 'surcharge') {
      const s = wall.surcharge;
      if (s && fin(s.x)) weights.push({ r, id: 'G_q', x: s.x, y: null, name: 'G_q', lever: 'a_q' });
    } else if (r.kind === 'uplift') {
      const u = wall.uplift;
      if (u && fin(u.x)) weights.push({ r, id: 'U', x: u.x, y: null, up: true, name: 'U', lever: 'a_U' });
    }
  }
  const tone = (r) => (r.use === 'none' ? P.muted : turnColor(r.M));
  // Hebel unter dem Bild: Ist die Masslinie kürzer als ihre Zahl (vor allem am Handy), liefen Hilfslinien durch sie.
  // Jenseits der Kippachse ist Platz
  const leverLabel = (w, ax, yd, color) => {
    const text = `${w.lever} = ${nf(Math.abs(w.r.lever), m3)}`;
    // ohne Platz jenseits der Achse (320 px): in derselben Zeile hinter allen Hilfslinien
    const beside = w.px >= ax
      ? [{ x: ax - 7, y: yd + 4, anchor: 'end' }, { x: Math.max(...weights.map((q) => q.px)) + 7, y: yd + 4 }]
      : [{ x: ax + 7, y: yd + 4 }, { x: Math.min(...weights.map((q) => q.px)) - 7, y: yd + 4, anchor: 'end' }];
    if (richWidth(text, SKETCH_MIN_FONT) + 4 > Math.abs(w.px - ax) && lab.put(beside, text, { color, size: size - 0.5 })) return;
    dimHLabel(lab, ax, w.px, yd, text, { color, size: size - 0.5 });
  };
  // erst alle Pfeile sperren, dann die Namen und Hebel setzen
  weights.forEach((w) => {
    w.px = F.X(w.x);
    if (w.up) {
      // U: von unten an die Unterkante des Betons (unter der Schubnocke an deren Unterseite)
      const key = shape.key && w.x >= Math.min(...shape.key.map((q) => q[0])) - EPS && w.x <= Math.max(...shape.key.map((q) => q[0])) + EPS;
      w.tip = key ? F.Y(Math.min(...shape.key.map((q) => q[1]))) + 1 : F.Y(shape.soleY(w.x)) + 1;
      w.py = w.tip + 15;
      lab.block(w.px - 4.5, w.tip, w.px + 4.5, w.py + 1);
      return;
    }
    w.py = w.y === null ? F.Y(shape.terrain.y0 + shape.terrain.slope * (w.x - shape.terrain.x0)) - 27 : F.Y(w.y);
    w.tip = w.y === null ? w.py + 26 : w.py + 30;
    lab.block(w.px - 4.5, w.py - 4.5, w.px + 4.5, w.tip);
  });
  // kürzester Hebel zuoberst: So laufen die Hilfslinien der anderen aussen an seiner Zahl vorbei
  weights.map((w) => w).sort((a, b) => Math.abs(a.px - F.X(xa)) - Math.abs(b.px - F.X(xa))).forEach((w, i) => { w.row = i; });
  // Namen und Zahlen kommen über alle Linien: Die Hilfslinien der späteren Hebel liefen sonst über sie
  let names = '';
  weights.forEach((w) => {
    const color = tone(w.r);
    const dash = w.r.use === 'none' ? '3 2' : '';
    const yd = rowY(w.row);
    const ax = F.X(xa);
    lab.block(Math.min(ax, w.px) - 3, yd - 2, Math.max(ax, w.px) + 3, yd + 2);
    let lines = '';
    names += skG(w.id, grab(lab, () => {
      const x = w.px;
      const y = w.py;
      if (w.up) {
        lab.put([{ x: x + 6, y: y + 1 }, { x: x - 6, y: y + 1, anchor: 'end' }, { x: x + 6, y: y - 8 }, { x: x - 6, y: y - 8, anchor: 'end' }], w.name, { size, color: P.water, weight: 600 })
          || lab.put([{ x: x + 6, y: y + 1 }], w.name, { size, color: P.water, weight: 600, force: true });
        leverLabel(w, ax, yd, color);
        lines = arrow(x, y, x, w.tip, color, { w: 1.6, head: 6, dash }) + dimH(ax, x, yd, { color, ext: [[x, y + 2], [ax, F.ya + 4]] });
        return '';
      }
      lab.put([{ x: x + 6, y: y + 14 }, { x: x - 6, y: y + 14, anchor: 'end' }, { x: x + 6, y: y + 3 }, { x: x - 6, y: y + 3, anchor: 'end' }, { x: x + 6, y: y + 25 }, { x: x - 6, y: y + 25, anchor: 'end' }, { x, y: y - 7, anchor: 'middle' },
        { x: x + 10, y: y + 38 }, { x: x + 10, y: y + 48 }, { x: x - 6, y: y + 38, anchor: 'end' }, { x, y: y - 20, anchor: 'middle' }, { x, y: y - 32, anchor: 'middle' }], w.name, { size, color, weight: 600 })
        || lab.put([{ x: x + 6, y: y + 14 }], w.name, { size, color, weight: 600, force: true });
      leverLabel(w, ax, yd, color);
      lines = (w.y === null ? '' : centroidMark(x, y, color, 3.6)) + arrow(x, y + (w.y === null ? 0 : 4), x, w.tip - (w.y === null ? 1 : 0), color, { w: 1.6, head: 6, dash })
        + dimH(ax, x, yd, { color, ext: [[x, w.tip + 2], [ax, F.ya + 4]] });
      return '';
    }));
    over += skG(w.id, lines);
  });
  over += names;
  // Kippachse mit den beiden Drehsinnen
  const yText = rowY(Math.max(weights.length, 1)) + 7;
  const axx = F.X(xa);
  body += skG('axis', grab(lab, () => axisWithLabel(lab, F, xa, yText, L('Kippachse', 'overturning axis'), size - 0.5)));
  // Liegt eine Druckfläche an der Achse (Erdwiderstand vor dem Sporn bzw. Erddruck an der Ferse), stehen die Bögen als
  // Viertelbögen im freien Quadranten über dem Fundament statt als Halbkreise über der Fläche
  const nearL = left.length > 0 && Math.abs(axx - pxL) < 24;
  const nearR = right.length > 0 && Math.abs(axx - pxR) < 24;
  const [t1, t2] = nearL && !nearR ? [-82, -4] : nearR && !nearL ? [-176, -98] : [-170, -10];
  const turns = turnArc(axx, F.ya, 11, t1, t2, P.passive, { w: 1.5, head: 5.5 }) + turnArc(axx, F.ya, 18, t2, t1, P.active, { w: 1.5, head: 5.5 });
  // Legende: Zeichen und Wort in derselben Farbe
  const yLeg = Math.max(yText + 15, lab.bottom + 10); // „Kippachse“ kann etwas tiefer stehen: dann fielen Wörter der Legende weg
  const legend = [[P.passive, L('↻ haltend', '↻ stabilising')], [P.active, L('↺ kippend', '↺ overturning')]];
  if (rows.some((r) => r.use === 'none')) legend.push([P.muted, L('nicht angesetzt', 'not counted')]);
  let lx = 4;
  legend.forEach(([color, text]) => {
    const placed = lab.put([{ x: lx, y: yLeg }, { x: 4, y: yLeg + 14 }, { x: lx, y: yLeg + 14 }], text, { size: size - 0.5, color, weight: 600 });
    if (placed) lx = placed.x + placed.w + 12;
  });
  over += details.map((draw) => draw()).join('');

  const effect = (r) => (r.use === 'none' ? L('nicht angesetzt', 'not counted') : r.M >= 0 ? L('haltend', 'stabilising') : L('kippend', 'overturning'));
  const nameOf = (r) => {
    if (r.kind === 'concrete') return `G_${L('Mauer', 'wall')}`;
    if (r.kind === 'soil') return `G_${L('Erde', 'soil')}`;
    if (r.kind === 'surcharge') return 'G_q';
    if (r.kind === 'uplift') return `U (${L('Wasserdruck auf die Sohle', 'water pressure on the base')})`;
    const p = wall.pressures && wall.pressures[r.pressure];
    const form = p && p.type === 'rect' ? L(' (Rechteck)', ' (rectangle)') : p && p.type === 'tri' ? L(' (Dreieck)', ' (triangle)') : '';
    return p ? `${pressureName(p).replace(/[{}]/g, '')}${form}` : 'E';
  };
  const parts = rows.map((r) => `${nameOf(r)} = ${nf(Math.abs(r.F), dd)} kN/m, ${L('Hebel', 'lever arm')} ${nf(Math.abs(r.lever), m3)} m, ${effect(r)}`);
  const where = shape.plane
    ? L(`; der Erddruck wirkt auf die lotrechte Ebene durch das Fersenende (x = ${nf(shape.plane.x, 2)} m)`, `; the earth pressure acts on the vertical plane through the heel end (x = ${nf(shape.plane.x, 2)} m)`)
    : shape.back ? L('; der Erddruck wirkt auf den Wandrücken', '; the earth pressure acts on the back of the wall') : '';
  const aria = `${L('Skizze der Erddruck-Anteile und Momente um die Kippachse', 'Sketch of the earth pressure components and moments about the overturning axis')} (x = ${nf(xa, 2)} m): `
    + `${L('die Druckfläche ist in ihre Teile zerlegt, jede Kraft greift im Schwerpunkt ihres Teils an; Gewichte mit waagrechtem Hebel a, Drücke mit dem Hebel h über der Sohle; ↻ haltend, ↺ kippend',
      'the pressure diagram is split into its parts, each force acts at the centroid of its part; weights with a horizontal lever arm a, pressures with the lever arm h above the base; ↻ stabilising, ↺ overturning')}${where}; ${parts.join('; ')}.`;
  return svgRoot(W, Math.max(yLeg + 5, lowest(track) + 3), body + lab.svg + over + turns, aria);
}

// ---------------------------------------------------------------- 9 Setzung

function settlementSketch(d) {
  const wall = d.wall;
  const set = wall.settlement;
  if (!set || !fin(set.influenceDepth) || !(set.influenceDepth > 0) || !fin(set.p) || !fin(set.B)) return '';
  const layers = (Array.isArray(set.layers) ? set.layers : []).filter((l) => l && fin(l.top) && fin(l.bottom) && l.bottom > l.top);
  const shape = wallShape(wall, d.model);
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const view = soleView(shape, wall.soilPressure);
  const b = view.b;
  const W = viewWidth(320);
  const size = 9;
  const left = 72;
  const rightM = 74;
  const s = (W - left - rightM) / b;
  const X = (x) => left + x * s;
  const hF = Math.max(...view.footing.map((p) => p[1]));
  const cut = hF + Math.min(0.6, Math.max(0.2, 0.4 * hF));
  const top = 34;
  const hCut = clamp(cut * s, 24, 56);
  const sy = hCut / cut;
  const yb = top + hCut;
  const Y = (y) => yb - y * sy;
  const base = num(set.base, shape.D);
  const depthPx = clamp(set.influenceDepth * s, 90, 170);
  const kz = depthPx / set.influenceDepth;
  const Z = (z) => yb + (z - base) * kz;
  const yEnd = Z(base + set.influenceDepth);
  const lab = new Labels(W);
  const track = [lab];
  const book = soilBook(d.model);
  const xL = X(0) - 58;
  const xR = X(b) + 12;
  let body = '';
  let over = '';
  // Schichten unter der Sohle bis zum Ende der Einflusstiefe
  body += restFill(rectPts(xL, yb, xR, yEnd));
  const top0 = wall.soilPressure;
  const sp = top0 && top0.cases && top0.cases.withQ ? top0.cases.withQ : top0; // Setzung rechnet mit der Auflast
  const gap = sp && sp.gaping && fin(sp.bContact) && Math.abs(set.B - sp.bContact) < 1e-6;
  const c1 = gap && sp.maxAt === 'right' ? b - set.B : 0;
  const c2 = c1 + Math.min(set.B, b);
  lab.block(X(c1), yb, X(c2), yb + 13);
  const xd1 = xR + 10;
  const xd2 = xd1 + 34;
  layers.forEach((l) => {
    const y1 = Z(Math.max(l.top, base));
    const y2 = Z(Math.min(l.bottom, base + set.influenceDepth));
    if (!(y2 - y1 > 0.5)) return;
    const id = `layer${l.nr}`;
    lab.block(xd1 - 2, y1, xd1 + 2, y2);
    over += skG(id, grab(lab, () => {
      const ym = (y1 + y2) / 2;
      const tight = y2 - y1 < 2 * size + 8;
      lab.put([{ x: xL + 5, y: tight ? ym + 3 : ym - 2 }, { x: xL + 5, y: y1 + size + 2 }], tight ? `${L('Schicht', 'Layer')} ${l.nr}: M_E = ${ang(l.ME)} MN/m²` : `${L('Schicht', 'Layer')} ${l.nr}`, { size, color: P.ink, weight: tight ? 0 : 700 });
      if (!tight) lab.put([{ x: xL + 5, y: ym + size + 1 }], `M_E = ${ang(l.ME)} MN/m²`, { size, color: P.ink });
      dimVLabel(lab, xd1, y1, y2, `h = ${nf(l.h, m)}`, { size: size - 0.5, side: 'right' });
      return soilFill(rectPts(xL, y1, xR, y2), book(l.layerId, l), { op: 0.7 }) + dimV(xd1, y1, y2, { ext: [[xR, y1], [xR, y2]] });
    }));
    const dl = detailLabels(W, track, lab);
    over += skD(id, grab(dl, () => { dl.put([{ x: xR - 4, y: (y1 + y2) / 2 + 3, anchor: 'end' }], `h / M_E = ${nf(l.ratio, 4)}`, { size: size - 0.5, color: P.ink, weight: 600 }); }));
  });
  // Fundament (Wand abgeschnitten) über der Sohle
  let concrete = concreteFill(view.footing.map(([x, y]) => [X(x), Y(y)]));
  const stub = clipBelow(view.wall, cut);
  if (stub.length >= 3) {
    concrete += concreteFill(stub.map(([x, y]) => [X(x), Y(y)]));
    const xs = stub.map((p) => p[0]);
    concrete += breakLine(X(Math.min(...xs)) - 3, X(Math.max(...xs)) + 3, Y(cut));
  }
  concrete += terrain(xL, yb, xR, yb, { comb: false, w: 1.2 });
  lab.block(X(0), Y(cut), X(b), yb);
  concrete += plumbMark(lab, view, xR + 26, top - 14, shape.soleAngle, size);
  // Sohldruck p auf der Breite B
  over += skG('p', grab(lab, () => {
    const n = Math.max(3, Math.round((X(c2) - X(c1)) / 22) + 1);
    let out = `<rect x="${r1(X(c1))}" y="${r1(yb)}" width="${r1(X(c2) - X(c1))}" height="12" fill="${P.result}" fill-opacity="0.2" stroke="${P.result}" stroke-width="1"/>`;
    for (let i = 0; i < n; i++) {
      const x = X(c1) + ((X(c2) - X(c1)) * (i + 0.5)) / n;
      out += arrow(x, yb + 1, x, yb + 11, P.result, { w: 1, head: 4 });
    }
    const yB = top - 12;
    out += dimH(X(c1), X(c2), yB, { color: P.result, ext: [[X(c1), Y(cut) - 2], [X(c2), Y(cut) - 2]] });
    lab.block(X(c1) - 3, yB - 2, X(c2) + 3, yB + 2);
    dimHLabel(lab, X(c1), X(c2), yB, `B = ${gap ? `b_{${L('Druck', 'contact')}}` : view.bSym} = ${nf(set.B, gap || view.incl ? Math.max(3, dd) : m)}`, { color: P.result, size });
    lab.put([{ x: (X(c1) + X(c2)) / 2, y: yb + 12 + size + 5, anchor: 'middle' }, { x: X(c1) + 2, y: yb + 12 + size + 5 }], `p = ${nf(set.p, dd)} kN/m²`, { size, color: P.result, weight: 700 });
    return out;
  }));
  // Einflusstiefe
  lab.block(xd2 - 2, yb, xd2 + 2, yEnd);
  over += skG('t_s', grab(lab, () => {
    dimVLabel(lab, xd2, yb, yEnd, `t_s = ${nf(set.influenceDepth, m)}`, { size, color: P.result, side: 'right' });
    lab.put([{ x: xL, y: yEnd + size + 2 }], `${L('Ende der Einflusstiefe', 'end of the influence depth')} (z = ${nf(base + set.influenceDepth, m)} m)`, { size: size - 0.5, color: P.result });
    if (fin(set.MEm)) lab.put([{ x: xL, y: yEnd + 2 * size + 6 }], `M_{E,m} = ${nf(set.MEm, dd)} MN/m²`, { size, color: P.ink, weight: 700 });
    return ln(xL, yEnd, xR, yEnd, P.result, { w: 1.2, dash: '4 2.5' }) + dimV(xd2, yb, yEnd, { color: P.result, ext: [[xR, yb], [xR, yEnd]] });
  }));
  // Setzung
  if (fin(set.sCm)) {
    over += skG('s', grab(lab, () => {
      const xs = xL + 22;
      const sText = `s = ${nf(set.sCm, 2)} cm`;
      lab.put([{ x: xL, y: yb - 22 }, { x: 2, y: yb - 22 }], sText, { size, color: P.active, weight: 700 })
        || lab.put([{ x: 2, y: yb - 22 }], sText, { size, color: P.active, weight: 700, force: true }); // das Ergebnis des Schritts fehlt nie
      return arrow(xs, yb - 17, xs, yb + 9, P.active, { w: 2, head: 7 });
    }));
  }
  const list = layers.map((l) => `${L('Schicht', 'layer')} ${l.nr}: h = ${nf(l.h, m)} m, M_E = ${ang(l.ME)} MN/m²`);
  const aria = `${L('Skizze zur Setzung', 'Sketch for the settlement')}: ${L('Sohldruck', 'base pressure')} p = ${nf(set.p, dd)} kN/m² ${L('auf der Breite', 'on the width')} B = ${nf(set.B, m)} m; `
    + `${L('Einflusstiefe', 'influence depth')} t_s = ${nf(set.influenceDepth, m)} m ${L('unter der Sohle', 'below the base')}; ${list.join('; ')}${fin(set.MEm) ? `; M_E,m = ${nf(set.MEm, dd)} MN/m²` : ''}${fin(set.sCm) ? `; s = ${nf(set.sCm, 2)} cm` : ''}.`;
  return svgRoot(W, Math.max(yEnd + 2 * size + 12, lowest(track) + 3), body + over + concrete + lab.svg, aria);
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
  // Jedes Band endet spätestens am Bildrand zBot (eine tiefere Schicht lief sonst unten aus dem Bild, über Einheitenzeile,
  // Knopf und die folgenden Schritte; Prüfung 07.12.2026, A1); das letzte reicht genau bis zBot, Schichten darunter
  // entfallen. Der Umriss lässt die Seite an der Wandachse offen: Unter dem Wandfuss wirkte die Kante zwischen dem
  // linken und dem rechten Band wie eine Verlängerung der Wand (B11).
  const band = (l, xOut, z1, z2) => {
    const a = Math.min(z1, zBot);
    const b = Math.min(z2, zBot);
    if (!(b - a > EPS)) return '';
    return soilFill(rectPts(Math.min(xOut, F.xp), F.Y(a), Math.max(xOut, F.xp), F.Y(b)), book(l.layerId, l), { op: 0.75, edge: false })
      + soilEdge([[F.xp, F.Y(a)], [xOut, F.Y(a)], [xOut, F.Y(b)], [F.xp, F.Y(b)]]);
  };
  act.forEach((l, i) => { out += band(l, W - 4, Math.max(0, l.top), i === act.length - 1 ? zBot : l.bottom); });
  left.forEach((l, i) => { out += band(l, 4, Math.max(H, l.top), i === left.length - 1 ? zBot : l.bottom); });
  if (!act.length) out += restFill(rectPts(F.xp, F.Y(0), W - 4, F.Y(zBot)));
  if (!left.length) out += restFill(rectPts(4, F.Y(H), F.xp, F.Y(zBot)));
  return out;
}
// Ränder des Bodens sperren (Unterkante, rechter und linker Rand): Eine Beschriftung steht ganz im Boden oder ganz
// darunter, nie quer über der Kante („G′ = 40.00 kN/m²“ halb im Boden, „T_massg“ auf dem rechten Rand; Prüfung
// 07.12.2026, B1/B2). H: Tiefe der Sohle (linker Rand erst ab dort)
function sheetGuard(lab, F, W, H) {
  lab.block(0, F.yBot - 1.5, W, F.yBot + 1.5);
  lab.block(W - 5, F.Y(0), W, F.yBot);
  lab.block(0, F.Y(H), 5, F.yBot);
}
// Waagrechte Linie sperren (Gelände, Sohle, Wasserspiegel, Hilfslinie); comb: Erdkamm unter der Linie mit sperren
const blockH = (lab, x1, x2, y, comb = false) => lab.block(x1, y - 1.5, x2, y + (comb && S ? 5 : 1.5));
// Zwischenwert wie im Rechenweg (solution-sheet.js midText ab 2 Stellen): eine Stelle mehr, glatte Werte ohne die Null
const midNum = (v, d) => {
  const more = fixed(v, Math.min(d + 1, 5));
  return minus(more.endsWith('0') ? fixed(v, d) : more);
};
// Beiwert aus Kap. 8 mit mindestens d Stellen (2.1 → 2.10, 0.17 → 0.170; Entscheid 07.12.2026: α 2, β 3, δ 3 Stellen);
// mehr nur, wenn ein eingegebener Wert sie hat (höchstens 6)
const coefText = (v, d) => {
  const plain = String(Math.round(v * 1e6) / 1e6);
  const have = plain.includes('.') && !plain.includes('e') ? plain.length - plain.indexOf('.') - 1 : 0;
  return minus(fixed(v, Math.max(d, Math.min(6, have))));
};
// δ in ‰ als ganze Zahl (eingegebene Werte mit mehr Stellen ungekürzt: 123.456)
const perMilleText = (delta) => minus(String(Math.round(delta * 1e6) / 1e3));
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
  const W = viewWidth(250);
  const size = 9.5;
  // der Wandkopf (Überstand u) gehört ins Bild: Er ragte oben hinaus (Prüfung 07.12.2026, A2)
  const u = Math.max(0, num(sh.u));
  const zTop = Math.min(standard || !(pgH > EPS) ? -0.02 * (H + T) : Math.min(-pgH - 0.02 * (H + T), zTopF), -u - 0.02 * (H + T));
  const zBot = Math.max(H + T, zEndF) + 0.04 * (H + T);
  const F = sheetFrame(W, { top: 40, zTop, zBot, maxH: 142, xWall: 0.4 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot);
  sheetGuard(lab, F, W, H);
  body += pileRect(F.xp, F.Y(-u) - 3, F.Y(H + T));
  lab.block(F.xp - 2, F.Y(-u) - 3, F.xp + 2, F.Y(H + T));
  const yG = F.Y(0);
  const xR = W - 4;
  const pgText = midNum(pgH, m); // wie in der Formel des Schritts (1.429, nicht 1.43; B5a)
  // Auflast und Ersatzschicht p/γ
  if (pgH > EPS) {
    const yF = F.Y(-pgH);
    body += skg('pg', pg(rectPts(F.xp + 2, yF, xR, yG), { fill: P.load, op: 0.12, stroke: P.load, w: 1, dash: '4 2' }) + ln(F.xp - 4, yF, F.xp + 2, yF, P.load, { w: 0.8 }));
    body += skg('p', loadArrows(F.xp + 10, xR - 8, yF, { n: 6, len: 11 }));
    // zuerst die Beschriftung, dann den Kasten der Pfeile sperren (sonst fiel „p = …“ immer weg)
    labIn(lab, 'p', () => lab.put([{ x: xR - 4, y: yF - 15, anchor: 'end' }, { x: F.xp + 10, y: yF - 15 }, { x: F.xp - 6, y: yF - 8, anchor: 'end' }], `p = ${ang(q)} kN/m²`, { size, color: P.load, weight: 600 }));
    lab.block(F.xp + 10, yF - 12, xR - 8, yF + 1); // nur die Pfeile: In der Ersatzschicht darunter darf „H′ = …“ stehen
    // mit Abstand zum Wandkopf (die Schrift berührte ihn; B5)
    // die Masslinie von H (links der Wand) und ihre Hilfslinie am Gelände zuerst sperren: Bei kleinem p/γ lag die Zahl darauf
    lab.block(F.xp - 28, yG, F.xp - 24, F.Y(H));
    blockH(lab, F.xp - 30, F.xp - 3, yG);
    labIn(lab, 'pg', () => lab.put([{ x: F.xp - 12, y: (yF + yG) / 2 + 3, anchor: 'end' }, { x: F.xp - 12, y: yF + 3, anchor: 'end' }, { x: F.xp - 12, y: yF - 6, anchor: 'end' }, { x: F.xp - 12, y: yG - 7, anchor: 'end' }, { x: F.xp - 12, y: yG - 12, anchor: 'end' }], `p/γ = ${pgText} m`, { size: size - 0.5, color: P.load, weight: 600 }));
  } else if (standard && q > EPS) {
    body += skg('p', loadArrows(F.xp + 10, xR - 8, yG, { n: 6, len: 11 }));
    labIn(lab, 'p', () => lab.put([{ x: xR - 4, y: yG - 15, anchor: 'end' }, { x: F.xp + 10, y: yG - 15 }], `p = ${ang(q)} kN/m²`, { size, color: P.load, weight: 600 }));
    lab.block(F.xp + 10, yG - 12, xR - 8, yG);
  } else {
    body += skg('p pg', ln(F.xp + 10, yG, xR - 8, yG, P.load, { w: 1.6 }));
    labIn(lab, 'p pg', () => lab.put([{ x: xR - 4, y: yG - 5, anchor: 'end' }, { x: F.xp + 10, y: yG - 5 }], 'p = 0', { size, color: P.load, weight: 600 }));
  }
  // Ende von H′
  const yE = F.Y(zEndF);
  body += ln(F.xp + 2, yE, xR, yE, HL(), { w: 0.9, dash: '4 2' });
  // Geländelinie, Ende von H′ und Hilfslinie der Sohle sperren: „0.50 m“ stand in der schmalen Lücke auf beiden Linien,
  // „H′ = …“ quer über der Sohlenlinie (B5)
  const xd = xR - 16;
  const gap = H - zEndF;
  // H′ auf 0 begrenzt (H − 0.5 + p/γ < 0): Der Rest bis zur Sohle ist dann nicht der Abzug und wird nicht bemasst (B5b)
  const clamped = !standard && H - 0.5 + pgH < -1e-6;
  const cut = Math.abs(gap) > 0.005 && !clamped;
  blockH(lab, F.xp, xR, yG);
  blockH(lab, F.xp + 2, xR, yE);
  if (cut) blockH(lab, F.xp + 2, xd + 3, F.Y(H));
  // H links (grau), H′ rechts (hervorgehoben)
  const xH = F.xp - 26;
  body += dimV(xH, yG, F.Y(H), { ext: [[F.xp - 3, yG]] });
  lab.block(xH - 2, yG, xH + 2, F.Y(H));
  dimVLabel(lab, xH, yG, F.Y(H), `H = ${nf(H, m)}`, { size: size - 0.5, side: 'left' });
  const yTopF = F.Y(zTopF);
  // ohne eigenes Mass für den Rest (H′ auf 0 begrenzt oder Rest 0) steht die Zeile «Hf cut» der Rechnung nur für H′
  const hfIds = !standard && !cut ? 'Hf cut' : 'Hf';
  body += skg(hfIds, dimV(xd, yTopF, yE, { color: HL() }));
  lab.block(xd - 2, yTopF, xd + 2, yE);
  const hfText = `H′ = ${nf(Hf, dd)}`;
  labIn(lab, hfIds, () => dimVLabel(lab, xd, yTopF, yE, hfText, { color: HL(), size, side: 'left' })
    || lab.put([{ x: xd - 5, y: yE + size + 4, anchor: 'end' }, { x: F.xp + 8, y: yE + size + 4 }, { x: xR - 4, y: F.yBot + size + 3, anchor: 'end' }], hfText, { size, color: HL() }));
  if (cut) {
    const x2 = xd;
    const yH = F.Y(H);
    body += skg('cut', dimV(x2, yE, yH, { color: P.muted })) + ln(F.xp + 2, yH, x2 + 3, yH, P.muted, { w: 0.6, dash: '2 2' });
    // der Rest bis zur Sohle: bei p = 0 genau der Abzug 0.50 m, sonst 0.50 − p/γ
    const gapText = !standard && !(pgH > EPS) ? `${L('Abzug', 'minus')} ${nf(Math.abs(gap), m)} m` : `${nf(Math.abs(gap), m)} m`;
    const yMid = (yE + yH) / 2;
    const lo = Math.max(yE, yH);
    const hi = Math.min(yE, yH);
    // in der Lücke, wenn sie die Schrift fasst; sonst daneben (unter der unteren bzw. über der oberen Linie) mit einer
    // kurzen Führungslinie von der Masslinie zur Schrift
    labIn(lab, 'cut', () => {
      const at = lab.put([{ x: x2 - 5, y: yMid + 3, anchor: 'end' }, { x: x2 - 9, y: lo + size + 4, anchor: 'end', lead: true }, { x: x2 - 9, y: hi - 7, anchor: 'end', lead: true },
        { x: F.xp + 8, y: lo + size + 4, lead: true }], gapText, { size: size - 1, color: P.muted });
      if (at && at.lead) lab.svg += ln(x2 - 1.5, yMid, at.anchor === 'end' ? at.x + 2 : at.x + at.w + 2, at.y - (size - 1) * 0.32, P.muted, { w: 0.6 });
    });
  }
  const aria = `${L('Skizze zur fiktiven Höhe', 'Sketch of the fictitious height')}: H = ${nf(H, m)} m${pgH > EPS ? `, p = ${ang(q)} kN/m², p/γ = ${pgText} m` : standard && q > EPS ? `, p = ${ang(q)} kN/m²` : ''}, H′ = ${nf(Hf, dd)} m${cut ? `, ${L('Abstand zur Sohle', 'distance to the excavation base')} ${nf(Math.abs(gap), m)} m` : ''}.`;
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
  const W = viewWidth(250);
  const size = 9.5;
  const u = Math.max(0, num(sh.u));
  const zBot = H + T + 0.04 * (H + T);
  const F = sheetFrame(W, { top: 16, zTop: -u - 0.06 * (H + T), zBot, maxH: 150, xWall: 0.38 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot);
  sheetGuard(lab, F, W, H);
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
  const la = 52;
  body += skg('A', arrow(F.xp + 3, ya - 7, F.xp + 3 + la * Math.cos(t), ya - 7 + la * Math.sin(t), P.result, { w: 2.2, head: 8 }));
  lab.block(F.xp + 3, ya - 11, F.xp + 3 + la * Math.cos(t), ya - 3 + la * Math.sin(t));
  lab.block(F.xp, F.Y(0) - 2, W - 4, F.Y(0) + 2); // Geländelinie: keine Schrift darauf
  labIn(lab, 'A', () => lab.put([{ x: F.xp + 8, y: ya + 26 }, { x: F.xp + 8, y: ya + 38 }, { x: F.xp + 60, y: ya - 4 }, { x: F.xp + 8, y: F.Y(0) - 6 }], `A = ${nf(sh.A, dd)} kN/m`, { size, color: P.result, weight: 700 }));
  // H an der Wand, die Ankerlage z_A weiter aussen (ihre Zahl steht links daneben)
  const x1 = F.xp - 40;
  const x2 = F.xp - 18;
  body += skg('a', dimV(x1, F.Y(0), ya, { color: HL(), ext: [[F.xp - 3, F.Y(0)], [F.xp - 3, ya]] }));
  lab.block(x1 - 2, F.Y(0), x1 + 2, ya);
  labIn(lab, 'a', () => dimVLabel(lab, x1, F.Y(0), ya, `z_A = ${nf(za, m)}`, { color: HL(), size: size - 0.5, side: 'left' }));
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
  const W = viewWidth(260);
  const size = 9.5;
  const u = Math.max(0, num(sh.u));
  const zTop = Math.min(0, gws, -u) - 0.08 * (H + T); // mit Wandkopf (A2)
  const zBot = H + T + Math.max(0.12 * (H + T), 0.3);
  const F = sheetFrame(W, { top: 14, zTop, zBot, maxH: 156, xWall: 0.5 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot, { water: true });
  sheetGuard(lab, F, W, H);
  const yH = F.Y(H);
  const yW = F.Y(gws);
  const yToe = F.Y(H + T);
  body += pileRect(F.xp, F.Y(-u) - 3, yToe);
  lab.block(F.xp - 2, F.Y(-u) - 3, F.xp + 2, yToe);
  // Gelände, Wasserspiegel und Sohle sperren: Bei kleinen Massen stand die Schrift auf den Linien (B8)
  blockH(lab, F.xp, W - 4, F.Y(0));
  blockH(lab, F.xp + 2, W - 4, yW);
  blockH(lab, 4, F.xp - 2, yH, true);
  // Bodenprisma vor dem Wandfuss (Breite T/2)
  const wP = Math.min(F.xp - 30, Math.max(8, (T / 2) * F.s));
  const hLayers = Array.isArray(d.layers) && d.layers.length > 1 ? d.layers : null;
  if (T > EPS && hLayers) {
    hLayers.forEach((l, i) => { body += skg(`g${i + 1}`, pg(rectPts(F.xp - wP, F.Y(l.top), F.xp - 1.6, F.Y(l.bottom)), { fill: P.result, op: 0.16, stroke: P.result, w: 1.2, dash: '4 2' })); });
  } else if (T > EPS) {
    body += skg('G', pg(rectPts(F.xp - wP, yH, F.xp - 1.6, yToe), { fill: P.result, op: 0.16, stroke: P.result, w: 1.2, dash: '4 2' }));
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
  // Stromlinie sperren: „G′ = …“ stand auf ihr (Fable-Prüfung O4); die beiden Bögen als Punktfolge
  const cubic = (p0, c1, c2, p3) => Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const u = 1 - t;
    return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t * t * t * p3[k]);
  });
  lab.blockLine([...cubic([xr, yW + 8], [xr, yUnder], [F.xp + 8, yUnder], [F.xp, yUnder]),
    ...cubic([F.xp, yUnder], [F.xp - 8, yUnder], [xl, yUnder], [xl, Math.min(yH + 14, yUnder - 2)])]);
  // Kräfte am Prisma: G′ nach unten (Gewicht unter Auftrieb), γ_w · h_w nach oben (Strömung)
  if (T > EPS && yToe - yH > 20) {
    const xg = F.xp - wP * 0.3;
    const xu = F.xp - wP * 0.72;
    const yc = (yH + yToe) / 2;
    const half = Math.min(13, (yToe - yH) / 2 - 3);
    body += skg('G', arrow(xg, yc - half, xg, yc + half, P.result, { w: 2, head: 6 })) + skg('W', arrow(xu, yc + half, xu, yc - half, P.water, { w: 2, head: 6 }));
  }
  // das ganze Prisma sperren, nicht nur die Pfeile: „γ_w · h_w = …“ lief hinein (B8)
  if (T > EPS) lab.block(F.xp - wP - 1, yH, F.xp, yToe + 1);
  // h_w und T
  body += skg('hw', dimV(xd, yW, yH, { color: P.water, ext: [[xd - 12, yH]] }));
  body += ln(F.xp + 2, yH, xd + 2, yH, P.water, { w: 0.75, dash: '2 2' });
  blockH(lab, F.xp + 2, xd + 2, yH);
  lab.block(xd - 2, Math.min(yW, yH), xd + 2, Math.max(yW, yH));
  const yB = F.yBot + size + 3; // erste Zeile unter dem Boden
  const hwText = `h_w = ${nf(hw, m)}`;
  labIn(lab, 'hw', () => dimVLabel(lab, xd, yW, yH, hwText, { color: P.water, size, side: 'left' })
    || lab.put([{ x: xd - 4, y: Math.max(yW, yH) + size + 4, anchor: 'end' }, { x: F.xp + 8, y: Math.max(yW, yH) + size + 4 }, { x: W - 6, y: yB, anchor: 'end' }], hwText, { size, color: P.water }));
  if (T > EPS) {
    body += dimV(10, yH, yToe);
    lab.block(8, yH, 12, yToe);
    dimVLabel(lab, 10, yH, yToe, `T = ${nf(T, m)}`, { size: size - 0.5, side: 'right' });
    if (hLayers) hLayers.forEach((l, i) => labIn(lab, `g${i + 1}`, () => lab.put([{ x: F.xp - wP - 4, y: (F.Y(l.top) + F.Y(l.bottom)) / 2 + 3, anchor: 'end' }], `γ′ = ${ang(l.gammaEff)}`, { size: 8.5, color: P.ink })));
  }
  // G′ und γ_w · h_w: links neben dem Prisma (im Boden), sonst unter dem Wandfuss, sonst ganz unter dem Boden – nie
  // quer über der Bodenunterkante (B2). Beide stehen immer da, auch ohne Einbindung (T = 0: G′ = 0; die Zeilen der
  // Rechnung hätten sonst kein Gegenstück, B13); G′ ist das Ergebnis und wird zuletzt unter dem Boden erzwungen
  {
    const xL = F.xp - wP - 4;
    const yMid = yH + (yToe - yH) * 0.62;
    const roomy = yToe - yH >= 2 * size + 12 && !hLayers;
    const gText = `G′ = ${nf(num(hyd.Gp), dd)} kN/m²`;
    const wText = `γ_w · h_w = ${nf(num(hyd.gammaW, 10) * hw, dd)} kN/m²`;
    const gCands = [roomy ? { x: xL, y: yMid - 2, anchor: 'end' } : null, { x: F.xp - 4, y: Math.max(yToe, yUnder) + size + 4, anchor: 'end' }, { x: F.xp - 4, y: yB, anchor: 'end' }, { x: F.xp + 6, y: yB }];
    const gAt = labIn(lab, 'G', () => lab.put(gCands, gText, { size, color: P.result, weight: 700 }) || lab.put([{ x: F.xp - 4, y: yB, anchor: 'end' }], gText, { size, color: P.result, weight: 700, force: true }));
    const under = gAt ? gAt.y + size + 2.5 : yB;
    labIn(lab, 'W', () => lab.put([{ x: gAt ? gAt.x : F.xp - 4, y: under, anchor: gAt ? gAt.anchor : 'end' }, { x: F.xp - 4, y: yB, anchor: 'end' }, { x: F.xp - 4, y: yB + size + 2.5, anchor: 'end' }, { x: F.xp + 6, y: yB },
      { x: F.xp + 6, y: yB + size + 2.5 }, { x: W - 6, y: yB + 2 * size + 5, anchor: 'end' }], wText, { size: size - 0.5, color: P.water, weight: 600 }));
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
  const W = viewWidth(266);
  const size = 9;
  // unter der tiefsten Marke bleibt eine Schriftzeile Boden (rund 19 von 160 Einheiten): Die Beschriftung der unteren
  // Marke steht dann im Boden und nicht quer über seiner Unterkante (B2, B9)
  const zBot = deep + Math.max(0.1 * deep, 0.3, 0.135 * (u + 1.07 * deep));
  const F = sheetFrame(W, { top: 18, zTop: -u - 0.07 * deep, zBot, maxH: 160, xWall: 0.4 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot);
  sheetGuard(lab, F, W, H);
  const yG = F.Y(0);
  const yH = F.Y(H);
  const yB = F.yBot + size + 3; // erste Zeile unter dem Boden
  blockH(lab, F.xp, W - 4, yG, true); // Geländelinie: „u = 0.2500“ und „T_erf = 0.00“ standen auf ihr (B8, B9)
  // Wand: eingegeben (voll), fehlender Teil gestrichelt
  const zNeed = which === 'governing' ? H + Tgov : H + num(Treq);
  body += pileRect(F.xp, F.Y(-u) - 2, F.Y(H + T));
  lab.block(F.xp - 2, F.Y(-u) - 2, F.xp + 2, F.Y(H + T));
  const lacking = zNeed > H + T + 0.005;
  if (lacking) {
    body += ln(F.xp, F.Y(H + T), F.xp, F.Y(zNeed), P.active, { w: 2.4, dash: '4 3' });
    lab.block(F.xp - 2, F.Y(H + T), F.xp + 2, F.Y(zNeed));
  }
  // links: H und das eingegebene T
  const xl1 = F.xp - 16;
  // L_Profil weiter links, wenn H oder T aufrecht neben ihrer Masslinie stehen: „T = 1.00“ lag sonst auf seiner Linie
  const upright = [[H, `H = ${nf(H, m)}`], [T, `T = ${nf(T, m)}`]].map(([len, t]) => [F.Y(len) - yG, richWidth(t, readable(size))]).filter(([px, w]) => px > 0.5 && w + 6 > px).map(([, w]) => w);
  const xl2 = Math.max(18, Math.min(F.xp - 56, xl1 - 8.5 - Math.max(0, ...upright)));
  // Sohllinie vor der Wand sperren: „L_Profil“ stand quer über ihr (Fable-Prüfung O4)
  lab.block(0, yH - 1, F.xp - 2, yH + 1);
  body += dimV(xl1, yG, yH, { ext: [[F.xp - 3, yG]] });
  lab.block(xl1 - 2, yG, xl1 + 2, yH);
  dimVLabel(lab, xl1, yG, yH, `H = ${nf(H, m)}`, { size, side: 'left' });
  if (T > EPS) {
    body += skg('Tin', dimV(xl1, yH, F.Y(H + T), { ext: [[F.xp - 3, F.Y(H + T)]] }));
    lab.block(xl1 - 2, yH, xl1 + 2, F.Y(H + T));
    labIn(lab, 'Tin', () => dimVLabel(lab, xl1, yH, F.Y(H + T), `T = ${nf(T, m)}`, { size, side: 'left' }));
  } else {
    // ohne Einbindung: „T = 0.00“ an der Sohle (die Zeile „T ≥ T_erf“ der Rechnung hätte sonst kein Gegenstück, B13)
    labIn(lab, 'Tin', () => lab.put([{ x: F.xp - 6, y: yH + size + 7, anchor: 'end' }, { x: xl1 - 6, y: yH + size + 7, anchor: 'end' }], `T = ${nf(T, m)}`, { size }));
  }
  // rechts: was der Schritt bestimmt. Die Masslinie T_massg steht weiter innen: Ihre Zahl (gedreht rechts daneben) lag
  // sonst auf dem rechten Bodenrand und berührte den Bildrand (B1)
  const xr = (i) => W - (which === 'governing' ? 28 : 14) - i * 26;
  body += ln(F.xp + 2, yH, xr(0) + 3, yH, P.muted, { w: 0.6, dash: '2 2' });
  blockH(lab, F.xp + 2, xr(0) + 3, yH); // Hilfslinie der Sohle: „L_erf“ kreuzte sie (B9)
  if (which === 'length') {
    // T_erf = L_erf − min(H, H′) (Prüfrunde 26-12, Frage 10): Mit H′ < H steht die fiktive Wand der Höhe H′ auf der Sohle,
    // L_erf beginnt bei H − H′ und endet wie T_erf am Fuss
    const zL = fin(sh.Hfict) && sh.Hfict < H - EPS ? H - sh.Hfict : 0;
    const cols = [
      { id: 'L', z1: zL, z2: zL + Lh, text: `L_{${L('erf', 'req')}} = ${nf(Lh, dd)}`, color: HL() },
      { id: 'T', z1: H, z2: H + Treq, text: `T_{${L('erf', 'req')}} = ${nf(Treq, dd)}`, color: P.active },
    ];
    cols.forEach((c, i) => {
      const x = xr(i);
      const y1 = F.Y(c.z1);
      const y2 = F.Y(c.z2);
      body += skg(c.id, dimV(x, y1, y2, { color: c.color, ext: [[F.xp + 3, y2]] }));
      lab.block(x - 2, Math.min(y1, y2), x + 2, Math.max(y1, y2));
    });
    // H′ blass: darauf bezieht sich L_erf = γ_G · α · H′
    if (fin(sh.Hfict) && sh.Hfict > EPS) {
      const x = xr(2);
      const yF = F.Y(zL);
      body += dimV(x, yF, F.Y(zL + sh.Hfict), { color: P.muted });
      lab.block(x - 2, yF, x + 2, F.Y(zL + sh.Hfict));
      dimVLabel(lab, x, yF, F.Y(zL + sh.Hfict), `H′ = ${nf(sh.Hfict, dd)}`, { color: P.muted, size: size - 0.5, side: 'left' });
    }
    cols.forEach((c, i) => {
      const x = xr(i);
      labIn(lab, c.id, () => {
        const placed = dimVLabel(lab, x, F.Y(c.z1), F.Y(c.z2), c.text, { color: c.color, size, side: 'left' });
        if (!placed) lab.put([{ x: x - 3, y: F.Y(c.z2) + size + 3, anchor: 'end' }, { x: W - 6, y: yB, anchor: 'end' }, { x: W - 6, y: yB + size + 3, anchor: 'end' }], c.text, { size, color: c.color });
      });
    });
  } else {
    // eine Masslinie T_massg; die beiden erforderlichen Tiefen als Marken darauf (T_erf aus Kap. 8, t_erf aus dem
    // hydraulischen Grundbruch), die Zahl links daneben
    const x = xr(0);
    const yGov = F.Y(H + Tgov);
    body += skg('Tg', dimV(x, yH, yGov, { color: HL(), ext: [[F.xp + 3, yGov]] }));
    lab.block(x - 2, Math.min(yH, yGov), x + 2, Math.max(yH, yGov));
    const marks = [];
    if (Treq !== null) marks.push({ z: H + Treq, text: `T_{${L('erf', 'req')}} = ${nf(Treq, dd)}`, color: P.active });
    if (treq !== null) marks.push({ z: H + treq, text: `t_{${L('erf', 'req')}} = ${nf(treq, dd)}`, color: P.water });
    marks.forEach((k) => {
      const y = F.Y(k.z);
      body += ln(F.xp + 3, y, x - 6, y, k.color, { w: 0.8, dash: '3 2' }) + ln(x - 6, y, x + 6, y, k.color, { w: 1.6 });
      lab.block(x - 6, y - 1.5, x + 6, y + 1.5);
      lab.block(F.xp + 3, y - 1, x - 6, y + 1);
    });
    // Marken: jede bekommt ihre Beschriftung (B9). Liegen zwei nah beieinander, steht die obere über ihrer Linie und
    // die untere unter ihrer – die Zahl der unteren stand sonst über der Linie der oberen, und diese blieb unbeschriftet.
    // Mit Abstand zur gestrichelten Linie: der Index „erf“ stand auf ihr (Fable-Prüfung O4)
    marks.sort((a, b) => a.z - b.z);
    const near = marks.length === 2 && F.Y(marks[1].z) - F.Y(marks[0].z) < 2 * size + 10;
    const markLabel = (k, i) => {
      const y = F.Y(k.z);
      const above = [{ x: x - 8, y: y - 6, anchor: 'end' }, { x: F.xp + 8, y: y - 6 }];
      const below = [{ x: x - 8, y: y + size + 3, anchor: 'end' }, { x: F.xp + 8, y: y + size + 3 }];
      const first = near ? (i === 0 ? above : below) : [above[0], below[0], above[1], below[1]];
      const rest = near ? (i === 0 ? [{ x: x - 8, y: y - 16, anchor: 'end' }] : [{ x: x - 8, y: yB, anchor: 'end' }, { x: F.xp + 8, y: yB }]) : [{ x: x - 8, y: y - 16, anchor: 'end' }, { x: x - 8, y: yB, anchor: 'end' }];
      return lab.put([...first, ...rest], k.text, { size, color: k.color }) || lab.put([first[0]], k.text, { size, color: k.color, force: true });
    };
    // zuerst die Marken (ihr Platz hängt an ihrer Linie; die tiefere zuerst), dann T_massg
    for (let i = marks.length - 1; i >= 0; i--) markLabel(marks[i], i);
    const tgText = `T_{${L('massg', 'gov')}} = ${nfUp(Tgov, dd)}`;
    // gedreht rechts der Masslinie; passt das nicht, aufrecht links daneben, sonst ganz unter dem Boden – nicht mehr quer
    // über der Bodenunterkante (B1)
    labIn(lab, 'Tg', () => dimVLabel(lab, x, yH, yGov, tgText, { color: HL(), size, side: 'right' })
      || lab.put([{ x: x - 8, y: (yH + yGov) / 2 + 3, anchor: 'end' }, { x: x - 8, y: yH + size + 4, anchor: 'end' }, { x: W - 6, y: yB, anchor: 'end' }, { x: W - 6, y: yB + size + 3, anchor: 'end' }], tgText, { size, color: HL(), weight: 700 })
      || lab.put([{ x: W - 6, y: yB, anchor: 'end' }], tgText, { size, color: HL(), weight: 700, force: true }));  }
  // Profillänge u + H + T_massg
  if (which === 'governing' && fin(sh.length)) {
    const x = xl2;
    body += skg('Lp', dimV(x, F.Y(-u), F.Y(H + Tgov), { color: HL(), ext: [[F.xp - 3, F.Y(-u)], [F.xp - 3, F.Y(H + Tgov)]] }));
    lab.block(x - 2, F.Y(-u), x + 2, F.Y(H + Tgov));
    const lpText = `L_{${L('Profil', 'section')}} = ${nfUp(sh.length, dd)}`;
    labIn(lab, 'Lp', () => dimVLabel(lab, x, F.Y(-u), F.Y(H + Tgov), lpText, { color: HL(), size, side: 'left' }) || lab.put([{ x: 3, y: F.Y(-u) - 5 }], lpText, { color: HL(), size }));
  }
  if (u > EPS) lab.put([{ x: F.xp + 5, y: F.Y(-u) + 3 }, { x: F.xp + 5, y: yG - 5 }, { x: F.xp - 5, y: F.Y(-u) + 1, anchor: 'end' }, { x: F.xp + 5, y: F.Y(-u) - 5 }], `u = ${nf(u, m)}`, { size: size - 0.5, color: P.muted });
  // Legende zur gestrichelten Wandverlängerung
  if (lacking) {
    const yL = Math.max(F.yBot + 6, lab.bottom) + 11;
    body += ln(8, yL - 3, 26, yL - 3, P.active, { w: 2.4, dash: '4 3' });
    lab.put([{ x: 31, y: yL }], L('fehlende Einbindung', 'missing embedment'), { size: 8.5, color: P.active });
  }

  const aria = which === 'length'
    ? `${L('Skizze zur Länge und Einbindetiefe', 'Sketch of the length and embedment depth')}: L_${L('erf', 'req')} = ${nf(Lh, dd)} m ${fin(sh.Hfict) && sh.Hfict < H - EPS ? L(`ab der fiktiven Oberkante ${nf(H - sh.Hfict, dd)} m unter OK Gelände`, `from the fictitious top ${nf(H - sh.Hfict, dd)} m below ground level`) : L('ab OK Gelände', 'from ground level')}, H = ${nf(H, m)} m, T_${L('erf', 'req')} = ${nf(Treq, dd)} m, ${L('eingegeben', 'entered')} T = ${nf(T, m)} m.`
    : `${L('Skizze zur massgebenden Einbindetiefe', 'Sketch of the governing embedment depth')}: T_${L('massg', 'gov')} = ${nfUp(Tgov, dd)} m${Treq !== null ? `, T_${L('erf', 'req')} = ${nf(Treq, dd)} m` : ''}${treq !== null ? `, t_${L('erf', 'req')} = ${nfUp(treq, dd)} m` : ''}, H = ${nf(H, m)} m, ${L('eingegeben', 'entered')} T = ${nf(T, m)} m${fin(sh.length) ? `, ${L('Profillänge', 'section length')} ${nfUp(sh.length, dd)} m` : ''}.`;
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}

// ---------------------------------------------------------------- Verknüpfung Rechnung ↔ Skizze (Entscheid 9, 06.12.2026)

// Teil der Skizze, der zu einer Zeile der Rechnung gehört (dieselbe Id wie data-sk an der Zeile). detail: Zusatzangabe,
// die nur beim Hervorheben erscheint (CSS/Verhalten: app.js, css/solution-sketch.css)
// detail als Text: Name des Satzes gemeinsam gesetzter Zusatzangaben (siehe skD)
const skg = (id, body, detail = false) => (body ? `<g${detail ? ' class="sk-detail"' : ''} data-sk="${id}"${typeof detail === 'string' ? ` data-sk-set="${detail}"` : ''}>${body}</g>` : '');
// Beschriftungen, die fn über lab.put setzt, in die Gruppe id legen
function labIn(lab, id, fn, detail = false) {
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
  const first = d.model && Array.isArray(d.model.layers) ? d.model.layers.find((l) => l && l.side !== 'passive') : null;
  const soil = first ? book(first.id, first) : { n: 1, kind: 'sand', variant: 0 };
  let body = soilFill(rectPts(s0, Y(0), s1, Y(zBot)), soil, { op: 0.7 });
  body += pg(rectPts(s0, Y(gws), s1, Y(zBot)), { fill: P.water, op: 0.16 });
  if (embedded) {
    body += soilFill(rectPts(xWall - 30, Y(H), xWall, Y(zNet)), soil, { op: 0.7 }) + pg(rectPts(xWall - 30, Y(H), xWall, Y(zNet)), { fill: P.water, op: 0.16 });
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
  const wCands = [{ x: xTail, y: yz - 5, anchor: 'end' }, { x: xTail, y: yz + size + 3, anchor: 'end' }, { x: W - 4, y: yz - 5, anchor: 'end' }, { x: W - 4, y: yz + size + 3, anchor: 'end' },
    { x: ax + 4, y: yz - 5 }, { x: ax + 4, y: yz + size + 3 }];
  labIn(lab, 'W', () => lab.put(wCands, wText, { size, color: P.water, weight: 700 }) || lab.put(wCands.slice(0, 1), wText, { size, color: P.water, weight: 700, force: true }));
  if (withTri) labIn(lab, 'w', () => lab.put([{ x: ex(wVal) + 3, y: Y(H) + (embedded ? -3 : size + 1) }, { x: ex(wVal) + 3, y: Y(H) - 3 }, { x: ax + 3, y: Y(H) + size + 1 }], `w = ${fmt(wVal)}`, { size, color: P.water, weight: 600 }));
  if (below) lab.put([{ x: xWall - 3, y: Y(below.bottom) - 2, anchor: 'end' }, { x: xWall - 3, y: Y((below.top + below.bottom) / 2) + 3, anchor: 'end' }, { x: 2, y: Y(zBot) + size + 4 }, { x: 2, y: Y(zBot) + 2 * size + 8 }], L('voll von hinten', 'full from behind'), { size: 8.5, color: P.muted });
  // nur beim Hervorheben: Tiefe z_w der Resultierenden ab OK Gelände
  const xd = W - 10;
  body += skg('W', dimV(xd, Y(0), yz, { color: P.water, ext: [[s1 + 4, Y(0)], [xTail, yz]] }), true);
  labIn(lab, 'W', () => dimVLabel(lab, xd, Y(0), yz, `z_w = ${fmt(wa.z)}`, { color: P.water, size: size - 0.5, side: 'left' }), true);
  lab.put([{ x: ax + 3, y: Y(0) - 9 }], 'w [kN/m²]', { size: 8.5, color: P.muted });
  lab.put([{ x: s0 + 3, y: Y(gws) - 4 }, { x: s0 + 3, y: Y(gws) + size + 1 }], `z_{${L('GWS', 'GWL')}} = ${fmt(gws)}`, { size: 8.5, color: P.water });
  if (embedded) lab.put([{ x: xWall - 3, y: Y(zBot) + size + 2, anchor: 'end' }, { x: xWall - 3, y: Y(H) - 4, anchor: 'end' }], L('Wasser beidseits: netto w', 'water on both sides: net w'), { size: 8.5, color: P.muted });
  const aria = `${L('Skizze zum Wasserdruck', 'Sketch of the water pressure')}: ${withTri ? L('Dreieck vom Grundwasserspiegel bis zur Tiefe H', 'triangle from the groundwater level down to the depth H') : L('kein Wasser über der Tiefe H', 'no water above the depth H')}`
    + `${embedded ? L(', darunter netto das Rechteck', ', below it the net rectangle') : ''}${below ? L(', unter der Spornspitze bis zur Fersenunterkante der volle Wasserdruck von hinten', ', below the toe tip down to the heel underside the full water pressure from behind') : ''}; h_w = ${fmt(wa.hw)} m, w = ${fmt(wVal)} kN/m², W = ${nf(wa.E, dd)} kN/m ${L('in der Tiefe', 'at the depth')} z_w = ${fmt(wa.z)} m.`;
  return svgRoot(W, Math.max(Y(zBot) + 12, lab.bottom + 3), body + lab.svg, aria);
}

// Krafteck: waagrechter und senkrechter Anteil, Resultierende und Neigung; mit Wasserdruck der Bodenanteil (geneigt)
// und W (waagrecht) getrennt, mit beiden Winkeln θ_Boden und θ_ges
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
  const vText = `E_{${sub}v} = ${nf(Ev, dd)}`;
  // rechts neben dem senkrechten Pfeil bleibt Platz für seine Zahl: bei kurzem Pfeil (kleines θ) gab es links keinen,
  // und E_v fehlte (Fable-Prüfung 06.12.2026)
  const s = Math.min(196 / Eh, (W - 4 - x0 - 5 - richWidth(vText, readable(size), 600) - 1) / Eh, 78 / Math.max(Math.abs(Ev), EPS));
  const up = Ev < 0;
  const yO = up ? 34 + Math.abs(Ev) * s : 36;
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
  const D = [A[0], yO + Ev * s];
  const [xO, xA, xB] = [x0, x0 + Es * s, x0 + Eh * s]; // dieselben Punkte für at()
  const inside = (c, room) => (h > 0 ? c.x < W - room : c.x > room); // Platz bis zum Rand auf der Seite der Pfeilspitze
  const lab = new Labels(W);
  let body = '';
  const hSym = `E_{${sub}h}`;
  const vSym = `E_{${sub}v}`;
  const tot = L('ges', 'tot');
  const deg = (v) => `${ang(v)}°`;
  const thetaAll = (Math.atan2(Ev, Eh) * 180) / Math.PI;
  const yOver = up ? yO + size + 5 : yO - 6; // Beschriftung der waagrechten Anteile auf der freien Seite
  // waagrechte Anteile
  if (water) {
    body += skg('Es', arrow(O[0], O[1], A[0], A[1], kc, { w: 1.8, head: 6 }));
    body += skg('W', arrow(A[0], A[1], B[0], B[1], P.water, { w: 1.8, head: 6 }));
    const yb = up ? yO - 9 : yO + 9;
    body += skg('Eh', dimH(O[0], B[0], up ? yO + 22 : yO - 20, { color: P.ink }));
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
  const yLow = Math.max(O[1], C[1]);
  if (water) {
    // Bodenanteil: geneigt um θ_Boden; W schiebt die Spitze waagrecht weiter
    let soilPart = ln(O[0], O[1], D[0], D[1], kc, { w: 1.2, dash: '5 3' });
    const arcS = arcSvg(O[0], O[1], rA, [h, 0], [D[0] - O[0], D[1] - O[1]], kc, { w: 1.1 });
    soilPart += arcS.svg;
    body += skg('theta', soilPart) + ln(D[0], D[1], C[0], C[1], P.water, { w: 1, dash: '3 3' });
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
    labIn(lab, 'Eh', () => dimHLabel(lab, O[0], B[0], up ? yO + 22 : yO - 20, `E_{${sub}h,${tot}} = ${nf(Eh, dd)}`, { color: P.ink, size, below: up }));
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
    `E_{${sub}} = ${nf(p.E, dd)} kN/m`, { size, color: P.ink, weight: 700 }));
  angles.forEach((place) => place());
  if (up) lab.put([at(xB + 5, C[1] - 4), at(xB - 5, C[1] - 4, 'end'), ...[16, 28].flatMap((dy) => [at(xB + 5, C[1] - dy), at(xB, C[1] - dy, 'middle')]), at(xB + 5, yV + size + 5)], L('nach oben', 'upward'), { size: 8.5, color: P.muted });
  const name = passive ? L('Krafteck des Erdwiderstands', 'force triangle of the passive resistance') : d.kind === 'atRest' ? L('Krafteck des Ruhedrucks', 'force triangle of the earth pressure at rest') : L('Krafteck des Erddrucks', 'force triangle of the earth pressure');
  const aria = `${L('Skizze', 'Sketch')}: ${name}: ${L(`waagrechter Anteil (nach ${passive ? 'rechts' : 'links'}, zur Wand)`, `horizontal component (to the ${passive ? 'right' : 'left'}, towards the wall)`)} ${nf(Eh, dd)} kN/m${water ? ` (${L('Boden', 'soil')} ${nf(p.Ehw, dd)} + ${L('Wasser', 'water')} ${nf(p.Ewater, dd)})` : ''}, `
    + `${L('senkrechter Anteil', 'vertical component')} ${nf(Ev, dd)} kN/m${up ? ` (${L('nach oben', 'upward')})` : ''}, ${L('Resultierende', 'resultant')} ${nf(p.E, dd)} kN/m; `
    + (water ? `${L('Neigung des Bodenanteils', 'inclination of the soil part')} ${deg(p.theta)}, ${L('Neigung der Resultierenden samt Wasserdruck', 'inclination of the resultant including water pressure')} ${deg(thetaAll)}.` : `${L('Neigung', 'inclination')} θ = ${deg(p.theta)}.`);
  return svgRoot(W, Math.max(Math.max(O[1], C[1]) + 16, lab.bottom + 4), body + lab.svg, aria);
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

// ---------------------------------------------------------------- Spundwand: System, Grundwasserfälle, Tabellenschema, Moment, Profil

// Systemskizze: Wand, H, T, Sohle, Auflast, GWS, Anker, Boden
function sheetSystemSketch(d) {
  const sh = d.sheet;
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const u = Math.max(0, num(sh.u));
  const D = H + T;
  const W = viewWidth(266);
  const size = 9.5;
  const zBot = D + Math.max(0.08 * D, 0.2);
  const F = sheetFrame(W, { top: 26, zTop: -u - 0.04 * D, zBot, maxH: 150, xWall: 0.4 });
  const lab = new Labels(W);
  const wet = fin(sh.gws) && sh.gws < zBot;
  let body = sheetBase(sh, d.model, F, W, zBot, { water: wet });
  sheetGuard(lab, F, W, H);
  if (wet && !S) body += pg(rectPts(F.xp, F.Y(Math.max(0, sh.gws)), W - 4, F.Y(zBot)), { fill: P.water, op: 0.12 });
  const yG = F.Y(0);
  const yH = F.Y(H);
  const yToe = F.Y(D);
  const yB = F.yBot + size + 3; // erste Zeile unter dem Boden
  body += pileRect(F.xp, F.Y(-u) - 2, yToe);
  lab.block(F.xp - 2, F.Y(-u) - 2, F.xp + 2, yToe);
  lab.block(F.xp, yG - 1, W - 4, yG + 1);
  blockH(lab, 4, F.xp, yH, true);
  const xR = W - 4;
  // Kap. 8 verlangt senkrechte Wand und waagrechtes Gelände: eingegebene Neigungen rot gestrichelt darüber. Die Linien
  // stehen fest, bevor die Beschriftungen ihren Platz suchen: Die Linie β kreuzte sonst „q = 10 kN/m²“ (B6)
  const tilt = (Array.isArray(sh.errors) ? sh.errors : []).find((e) => e && e.code === 'spAnglesNotZero');
  const mdl = d.model || {};
  const tilts = [];
  let tiltSvg = '';
  if (tilt) {
    const tan = (deg) => Math.tan(Math.max(-60, Math.min(60, num(deg))) * Math.PI / 180);
    const yIn = (v) => Math.max(4, Math.min(F.yBot - 2, v));
    // Linie stückweise belegen (nicht ihr ganzes Rechteck: sonst fände die Beschriftung keinen Platz)
    const lineBlock = (xa, ya, xb, yb) => {
      for (let i = 0; i < 8; i += 1) {
        const [p0, p1] = [i / 8, (i + 1) / 8].map((t) => [xa + (xb - xa) * t, ya + (yb - ya) * t]);
        lab.block(Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]) - 1.5, Math.max(p0[0], p1[0]), Math.max(p0[1], p1[1]) + 1.5);
      }
    };
    if (Math.abs(num(mdl.beta)) > EPS) {
      // Erdseite: β > 0 steigt von der Wand weg nach rechts
      const x1 = xR - 2;
      const y1 = yIn(yG - tan(mdl.beta) * (x1 - F.xp));
      tiltSvg += ln(F.xp + 2, yG, x1, y1, P.active, { w: 1.5, dash: '5 3' });
      lineBlock(F.xp + 2, yG, x1, y1);
      const xm = (F.xp + x1) / 2;
      const ym = (yG + y1) / 2;
      tilts.push({ text: `β = ${ang(mdl.beta)}°`, at: [{ x: x1 - 2, y: y1 + size + 4, anchor: 'end' }, { x: x1 - 2, y: y1 - 5, anchor: 'end' }, { x: xm, y: ym + size + 5, anchor: 'middle' }, { x: xm, y: ym - 6, anchor: 'middle' }, { x: F.xp + 4, y: yG - 14 }, { x: F.xp + 4, y: yG - 26 }, { x: F.xp - 6, y: yG - 8, anchor: 'end' }] });
    }
    if (Math.abs(num(mdl.betaP)) > EPS) {
      // Luftseite: β_p > 0 steigt von der Wand weg nach links
      const x1 = 6;
      const y1 = yIn(yH - tan(mdl.betaP) * (F.xp - x1));
      tiltSvg += ln(F.xp - 2, yH, x1, y1, P.active, { w: 1.5, dash: '5 3' });
      lineBlock(x1, y1, F.xp - 2, yH);
      tilts.push({ text: `β_{p} = ${ang(mdl.betaP)}°`, at: [{ x: x1 + 2, y: Math.max(yH, y1) + size + 5, anchor: 'start' }, { x: x1 + 2, y: Math.max(yH, y1) + 2 * size + 9, anchor: 'start' }, { x: x1 + 2, y: Math.min(yH, y1) - 6, anchor: 'start' }] });
    }
    for (const [key, sub] of [['alpha', ''], ['alphaP', '_{p}']]) {
      const ya = key === 'alpha' ? yG : yH;
      if (Math.abs(num(mdl[key])) > EPS) tilts.push({ text: `α${sub} = ${ang(mdl[key])}°`, at: [{ x: F.xp + 6, y: ya + size + 6 }, { x: F.xp + 6, y: ya + 2 * size + 10 }, { x: F.xp - 6, y: ya + size + 6, anchor: 'end' }] });
    }
  }
  // Wasserspiegel: Linie und Zeichen sperren, bevor Anker und Auflast beschriftet werden („0.2 · H“ war vom Strich des
  // Wasserspiegels durchgestrichen, B6). Das Zeichen steht zwischen zwei Lastpfeilen, nicht auf dem letzten.
  const loaded = num(sh.q) > EPS;
  const yw = wet ? F.Y(Math.max(0, sh.gws)) : 0;
  const xMark = loaded ? xR - 8 - (xR - 8 - (F.xp + 12)) / 10 : xR - 14;
  if (wet) {
    body += ln(F.xp + 2, yw, xR, yw, P.water, { w: 1.1, dash: '5 3' }) + waterMark(xMark, yw);
    blockH(lab, F.xp + 2, xR, yw);
    lab.block(xMark - 5.5, yw - 8, xMark + 5.5, yw + 6);
  }
  if (loaded) {
    body += loadArrows(F.xp + 12, xR - 8, yG, { n: 6, len: 10 });
    lab.put([{ x: xR - 4, y: yG - 14, anchor: 'end' }, { x: F.xp + 12, y: yG - 14 }, { x: F.xp + 12, y: yG - 23 }, { x: xR - 4, y: yG - 23, anchor: 'end' }, { x: F.xp - 6, y: yG - 14, anchor: 'end' }], `q = ${ang(sh.q)} kN/m²`, { size: size - 0.5, color: P.load });
    lab.block(F.xp + 12, yG - 11, xR - 8, yG);
  }
  if (sh.anchored) {
    const ya = F.Y(fin(sh.anchorDepth) ? sh.anchorDepth : 0.2 * H);
    const end = [F.xp + 78, ya + 16];
    body += ln(F.xp, ya, end[0], end[1], P.ink, { w: 1 }) + ln(F.xp + 48, ya + 9.8, end[0], end[1], P.ink, { w: 3.4, cap: 'round' });
    body += `<rect x="${r1(F.xp - 4)}" y="${r1(ya - 3)}" width="4" height="6" fill="${P.ink}"/>`;
    for (let i = 0; i < 4; i++) lab.block(F.xp + i * 19.5, ya + i * 4 - 3, F.xp + (i + 1) * 19.5, ya + (i + 1) * 4 + 3);
    lab.put([{ x: end[0] + 4, y: end[1] + 3 }, { x: end[0] + 4, y: end[1] + 11 }, { x: end[0] + 4, y: end[1] - 5 }, { x: F.xp + 6, y: ya - 5 }, { x: F.xp + 30, y: ya + 22 }, { x: F.xp + 30, y: ya - 8 }], '0.2 · H', { size: 8.5, color: P.muted });
  }
  if (wet) {
    // über der Linie mit Abstand (der Index stand auf ihr, das z war angeschnitten), sonst darunter
    const xl = xMark - 8;
    lab.put([{ x: xl, y: yw - 6, anchor: 'end' }, { x: xl, y: yw + size + 2, anchor: 'end' }, { x: F.xp + 8, y: yw - 6 }, { x: F.xp + 8, y: yw + size + 2 }, { x: xl - 40, y: yw - 6, anchor: 'end' }, { x: xl - 40, y: yw + size + 2, anchor: 'end' }],
      `z_{${L('GWS', 'GWL')}} = ${nf(sh.gws, m)}`, { size: 8.5, color: P.water });
  }
  // H und T links der Wand
  const xd = F.xp - 18;
  body += skg('H', dimV(xd, yG, yH, { color: HL(), ext: [[F.xp - 3, yG]] }));
  lab.block(xd - 2, yG, xd + 2, yToe);
  labIn(lab, 'H', () => dimVLabel(lab, xd, yG, yH, `H = ${nf(H, m)}`, { color: HL(), size, side: 'left' }));
  if (T > EPS) {
    body += skg('T', dimV(xd, yH, yToe, { color: HL(), ext: [[F.xp - 3, yToe]] }));
    labIn(lab, 'T', () => dimVLabel(lab, xd, yH, yToe, `T = ${nf(T, m)}`, { color: HL(), size, side: 'left' }));
  } else {
    // ohne Einbindung: „T = 0.00“ an der Sohle (die Zeile mit H und T hätte sonst nur ein halbes Gegenstück, B13)
    labIn(lab, 'T', () => lab.put([{ x: F.xp - 6, y: yH + size + 7, anchor: 'end' }, { x: F.xp - 6, y: yB, anchor: 'end' }], `T = ${nf(T, m)}`, { color: HL(), size }));
  }
  lab.put([{ x: 8, y: yH - 5 }, { x: 8, y: yH + size + 7 }], L('Sohle', 'base'), { size: 8.5, color: P.muted });
  // Boden: einheitlich (φ, γ) oder Hinweis, dass Kap. 8 nicht passt. Kennwerte mit Komma getrennt: „·“ liest sich als
  // Malzeichen (Entscheid 07.12.2026). Im Boden, sonst ganz darunter (B2)
  const ySoil = Math.min(yToe - 6, Math.max(yH + 16, yG + 44));
  if (sh.soil) {
    body += skg('soil', pg(rectPts(F.xp + 3, yG + 1, xR - 1, yToe), { stroke: HL(), w: 1, dash: '2 3' }));
    labIn(lab, 'soil', () => lab.put([{ x: xR - 6, y: ySoil, anchor: 'end' }, { x: xR - 6, y: ySoil + 14, anchor: 'end' }, { x: xR - 6, y: ySoil - 14, anchor: 'end' }, { x: xR - 6, y: yToe + size + 2, anchor: 'end' }, { x: xR - 6, y: yB, anchor: 'end' }],
      `φ = ${ang(sh.phi)}°, γ = ${ang(sh.gamma)}, c = 0`, { size, color: P.ink, weight: 600 }));
  } else {
    body += skg('soil', pg(rectPts(F.xp + 3, yG + 1, xR - 1, yToe), { stroke: P.active, w: 1.3, dash: '5 3' }));
    labIn(lab, 'soil', () => lab.put([{ x: xR - 6, y: ySoil, anchor: 'end' }, { x: xR - 6, y: ySoil - 14, anchor: 'end' }, { x: xR - 6, y: yToe + size + 2, anchor: 'end' }, { x: xR - 6, y: yB, anchor: 'end' }], L('Boden nicht einheitlich', 'soil not uniform'), { size, color: P.active, weight: 700 }));
  }
  if (tiltSvg) body += skg('tilt', tiltSvg);
  if (tilts.length) labIn(lab, 'tilt', () => tilts.forEach((t) => lab.put(t.at, t.text, { size, color: P.active, weight: 700 })));
  const aria = `${L('Systemskizze der Spundwand', 'System sketch of the sheet pile wall')}: H = ${nf(H, m)} m, T = ${nf(T, m)} m, ${L('Wandfuss', 'toe')} ${nf(D, m)} m ${L('unter OK Gelände', 'below ground level')}`
    + (tilts.length ? `; ${L('geneigt (Kap. 8 verlangt 0)', 'inclined (chapter 8 requires 0)')}: ${tilts.map((t) => t.text.replace(/_\{p\}/, '_p')).join(', ')}` : '')
    + `${num(sh.q) > EPS ? `, q = ${ang(sh.q)} kN/m²` : ''}${wet ? `, ${L('Grundwasserspiegel', 'groundwater level')} ${nf(sh.gws, m)} m` : ''}${sh.anchored ? `, ${L('Anker auf', 'anchor at')} 0.2 · H` : ''}; `
    + (sh.soil ? `${L('einheitlicher Boden', 'uniform soil')} φ = ${ang(sh.phi)}°, γ = ${ang(sh.gamma)} kN/m³, c = 0.` : `${L('der Boden ist nicht einheitlich: Kap. 8 gilt nicht', 'the soil is not uniform: chapter 8 does not apply')}.`);
  return svgRoot(W, Math.max(F.yBot + 6, lab.bottom + 3), body + lab.svg, aria);
}

// Grundwasserfälle 1–4 nebeneinander: je Fall der Bereich, in dem der Wasserspiegel liegt; der geltende hervorgehoben
function sheetCaseSketch(d) {
  const sh = d.sheet;
  const kase = sh.case;
  if (!(kase >= 1 && kase <= 4)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const D = H + T;
  const W = viewWidth(266);
  const x0 = 36;
  const pw = 54;
  const gap = 3.5;
  const top = 34;
  const zBot = D * 1.22;
  const s = 118 / zBot;
  const Y = (z) => top + z * s;
  const lab = new Labels(W);
  const ranges = { 1: [D, zBot], 2: [H, D], 3: [H / 2, H], 4: [0, H / 2] };
  const book = soilBook(d.model);
  const first = Array.isArray(sh.profile) && sh.profile[0] ? sh.profile[0] : null;
  const soil = first ? book(first.layerId, first) : { n: 1, kind: 'sand', variant: 0 };
  let body = '';
  // Grenzen links beschriften. Liegen sie nah beieinander (T = 0, sehr kleines oder sehr grosses T), rücken die
  // Beschriftungen auseinander und zeigen mit einem kurzen Strich auf ihre Linie – „H“ oder „H + T“ fiel sonst
  // stillschweigend weg (B7)
  let yLast = -Infinity;
  [['H/2', H / 2], ['H', H], ['H + T', D]].forEach(([text, z]) => {
    body += ln(x0 - 4, Y(z), W - 4, Y(z), P.muted, { w: 0.6, dash: '2 3' });
    const y = Math.max(Y(z) + 3, yLast + 12);
    yLast = y;
    if (y - (Y(z) + 3) > 0.5) body += ln(x0 - 5.5, y - 3, x0 - 1, Y(z), P.muted, { w: 0.6 });
    lab.put([{ x: x0 - 6, y, anchor: 'end' }], text, { size: SKETCH_MIN_FONT, color: P.muted, force: true });
  });
  // Wasser steht nie in der Luft: Unter dem Spiegel ist der Boden bis ganz unten nass. Jeder Fall zeigt einen Spiegel
  // in seinem Bereich (der gültige Fall den echten), die Baugrube ist bis zur Aushubsohle H trocken gehalten. Die
  // Klammer am rechten Rand zeigt den Bereich, in dem der Spiegel für den Fall liegen kann.
  const caseIds = fin(sh.gws) ? 'case gws' : 'case';
  const levelOf = (k) => {
    if (k === kase) return fin(sh.gws) && sh.gws >= 0 ? sh.gws : null;
    const [z1, z2] = ranges[k];
    return (z1 + z2) / 2;
  };
  for (let k = 1; k <= 4; k++) {
    const xa = x0 + (k - 1) * (pw + gap);
    const xw = xa + pw * 0.44;
    const on = k === kase;
    // Umriss ohne die Kante an der Wandachse (unter dem Fuss wirkte sie wie eine Verlängerung der Wand, B11)
    let panel = soilFill(rectPts(xw, Y(0), xa + pw, Y(zBot)), soil, { op: 0.6, edge: false }) + soilFill(rectPts(xa, Y(H), xw, Y(zBot)), soil, { op: 0.6, edge: false })
      + soilEdge([[xw, Y(0)], [xa + pw, Y(0)], [xa + pw, Y(zBot)], [xw, Y(zBot)]]) + soilEdge([[xw, Y(H)], [xa, Y(H)], [xa, Y(zBot)], [xw, Y(zBot)]]);
    const [z1, z2] = ranges[k];
    const zw = levelOf(k);
    if (zw !== null && zw < zBot - EPS) {
      const op = on ? 0.4 : 0.28;
      const zl = Math.max(zw, H);
      panel += pg(rectPts(xw + 1.3, Y(zw), xa + pw, Y(zBot)), { fill: P.water, op })
        + pg(rectPts(xa, Y(zl), xw - 1.3, Y(zBot)), { fill: P.water, op });
      if (!on) panel += ln(xw + 1.3, Y(zw), xa + pw, Y(zw), P.water, { w: 1 });
    }
    const xr = xa + pw - 2.2;
    const yr2 = Y(Math.min(z2, zBot));
    panel += ln(xr, Y(z1) + 0.6, xr, yr2 - (z2 < zBot ? 0.6 : 0), P.water, { w: 1.6 }) + ln(xr - 3, Y(z1) + 0.6, xr, Y(z1) + 0.6, P.water, { w: 1.2 })
      + (z2 < zBot ? ln(xr - 3, yr2 - 0.6, xr, yr2 - 0.6, P.water, { w: 1.2 }) : '');
    panel += ln(xw, Y(0), xa + pw, Y(0), P.layerLine, { w: 1 }) + ln(xa, Y(H), xw, Y(H), P.layerLine, { w: 1 });
    panel += pg(rectPts(xw - 1.3, Y(0) - 3, xw + 1.3, Y(D)), { fill: P.pile, stroke: P.ink, w: 0.5 });
    if (on) {
      // Rahmen und Name des Falls gehören auch zur Zeile mit dem Wasserspiegel: sie bleiben beim Darüberfahren stehen.
      // Ohne Grundwasser gibt es diese Zeile nicht: dann nur „case“ (B13). Der Name steht höher als früher: Das Zeichen
      // des Wasserspiegels berührte ihn bei Fall 4 mit Wasser auf OK Gelände (B7)
      body += skg(caseIds, panel + pg(rectPts(xa - 1, top - 21, xa + pw + 1, Y(zBot) + 2), { stroke: HL(), w: 1.6 }));
      labIn(lab, caseIds, () => lab.put([{ x: xa + pw / 2, y: top - 11, anchor: 'middle' }], `${L('Fall', 'Case')} ${k}`, { size: 10, color: HL(), weight: 700 }));
      if (fin(sh.gws) && sh.gws < zBot) {
        const yw = Y(Math.max(0, sh.gws));
        body += skg('gws', ln(xw + 1, yw, xa + pw, yw, P.water, { w: 1.6 }) + waterMark(xa + pw - 12, yw));
      }
    } else {
      body += `<g opacity="0.6">${panel}</g>`;
      lab.put([{ x: xa + pw / 2, y: top - 11, anchor: 'middle' }], String(k), { size: 9.5, color: P.muted, weight: 600 });
    }
  }
  // Wertezeile mit Komma: „·“ liest sich als Malzeichen (Entscheid 07.12.2026)
  const gText = fin(sh.gws) ? `z_{${L('GWS', 'GWL')}} = ${nf(sh.gws, m)}` : L('kein Grundwasser', 'no groundwater');
  labIn(lab, fin(sh.gws) ? 'gws' : 'case', () => lab.put([{ x: W - 4, y: Y(zBot) + 14, anchor: 'end' }], `${gText}, H = ${nf(H, m)}, T = ${nf(T, m)}`, { size: 9, color: P.water, weight: 600 }));
  const aria = `${L('Skizze der vier Grundwasserfälle', 'Sketch of the four groundwater cases')}: ${L('je Fall der Bereich, in dem der Wasserspiegel liegt (Grenzen H/2, H und H + T), darunter Wasser bis unten, die Baugrube bis zur Sohle trocken; es gilt Fall', 'for each case the range in which the water level lies (boundaries H/2, H and H + T), water below it all the way down, the excavation kept dry down to its base; case')} ${kase}${L('', ' applies')}`
    + ` (${fin(sh.gws) ? `${L('Grundwasserspiegel', 'groundwater level')} ${nf(sh.gws, m)} m, ` : ''}H = ${nf(H, m)} m, T = ${nf(T, m)} m).`;
  return svgRoot(W, Math.max(Y(zBot) + 20, lab.bottom + 4), body + lab.svg, aria);
}

// Ausschnitt der Tabelle Kap. 8 (coef.source 'table'): drei Zeilen φ um die gültige, Spalten Fall 1–4, je Zelle α und
// β (verankert auch δ in ‰); markiert ist die Zelle, aus der die Beiwerte stammen, der Pfeil führt zu den Werten
function sheetTableValuesSketch(d) {
  const sh = d.sheet;
  const kase = sh.case;
  const coef = sh.coef || {};
  const t = coef.table;
  const K = KAP8;
  if (!t || !(t.row >= 0) || !(kase >= 1 && kase <= 4)) return '';
  const anchored = Boolean(t.anchored);
  const tab = anchored ? K.anchored : K.cantilever;
  const W = viewWidth(276);
  const x0 = 69;
  const cw = (W - x0 - 4) / 4;
  const y0 = 38;
  const line = 12;
  const rh = anchored ? 3 * line + 6 : 2 * line + 6;
  const first = Math.max(0, Math.min(t.row - 1, K.phi.length - 3));
  const rows = [first, first + 1, first + 2].filter((i) => i < K.phi.length);
  const lab = new Labels(W);
  let body = '';
  const title = anchored ? L('Tabelle Kap. 8 „einfach verankert“ mit δ', 'chapter-8 table “single-anchored” with δ') : L('Tabelle Kap. 8 „unverankert“', 'chapter-8 table “cantilever”');
  lab.put([{ x: 6, y: 14 }], title, { size: 9.5, color: P.ink, weight: 600 });
  for (let k = 1; k <= 4; k++) {
    const x = x0 + (k - 1) * cw;
    lab.put([{ x: x + cw / 2, y: y0 - 6, anchor: 'middle' }], `${L('Fall', 'Case')} ${k}`, { size: 9, color: k === kase ? HL() : P.muted, weight: k === kase ? 700 : 0 });
  }
  // α mit 2, β mit 3 Stellen, δ als ganze ‰-Zahl (Entscheid 07.12.2026: „2.10“ statt „2.1“)
  const valueText = (name, i, k) => {
    if (name === 'delta') return `δ ${K.deltaPerMille[i][k - 1]} ‰`;
    return name === 'alpha' ? `α ${coefText(tab.alpha[i][k - 1], 2)}` : `β ${coefText(tab.beta[i][k - 1], 3)}`;
  };
  const names = anchored ? ['alpha', 'beta', 'delta'] : ['alpha', 'beta'];
  let cell = '';
  rows.forEach((i, r) => {
    const y = y0 + r * rh;
    const on = i === t.row;
    lab.put([{ x: x0 - 6, y: y + rh / 2 + 3, anchor: 'end' }], `φ = ${ang(K.phi[i])}°`, { size: 9, color: on ? HL() : P.muted, weight: on ? 700 : 0 });
    for (let k = 1; k <= 4; k++) {
      const x = x0 + (k - 1) * cw;
      const mark = on && k === kase;
      body += pg(rectPts(x, y, x + cw, y + rh), { stroke: P.guide, w: 0.8 });
      const texts = names.map((name, j) => txt(x + cw / 2, y + 3 + line * (j + 0.5) + 3, valueText(name, i, k), { size: SKETCH_MIN_FONT, color: mark ? HL() : P.muted, anchor: 'middle', weight: mark ? 700 : 0, halo: false })).join('');
      if (mark) cell += pg(rectPts(x, y, x + cw, y + rh), { fill: HL(), op: 0.12, stroke: HL(), w: 1.8 }) + texts;
      else body += texts;
      lab.block(x + 2, y + 2, x + cw - 2, y + rh - 2);
    }
  });
  const r = rows.indexOf(t.row);
  const xc = x0 + (kase - 1) * cw;
  const yBottom = y0 + rows.length * rh;
  const yVal = yBottom + 24;
  // Pfeil erst unter der Tabelle: durch die Zelle darunter liefe er über deren Zahlen
  cell += arrow(xc + cw / 2, yBottom + 2, xc + cw / 2, yVal - 13, HL(), { w: 1.3, head: 5 });
  body += skg('cell', cell);
  lab.block(xc + cw / 2 - 2, yBottom, xc + cw / 2 + 2, yVal - 12);
  const values = [`α = ${coefText(t.alpha, 2)}`, `β = ${coefText(t.beta, 3)}`];
  if (anchored) values.push(`δ = ${t.deltaPerMille} ‰ = ${coefText(t.delta, 3)}`);
  const vText = values.join(', '); // Komma: „·“ liest sich als Malzeichen (Entscheid 07.12.2026)
  labIn(lab, 'cell', () => lab.put([{ x: Math.min(W - 6, Math.max(xc + cw / 2, 100)), y: yVal, anchor: 'middle' }, { x: W - 6, y: yVal, anchor: 'end' }, { x: 6, y: yVal }], vText, { size: 10, color: HL(), weight: 700 }));
  putNote(lab, 6, yVal + 17, L('Ausschnitt · Tabelle φ = 25–40°, Auflast 10 kN/m²', 'excerpt · table φ = 25–40°, surcharge 10 kN/m²'), { size: 8.5, color: P.muted });
  const aria = `${L('Ausschnitt der Tabelle Kap. 8', 'Excerpt of the chapter-8 table')} (${anchored ? L('einfach verankert', 'single-anchored') : L('unverankert', 'cantilever')}): ${L('Zeilen', 'rows')} φ = ${rows.map((i) => ang(K.phi[i])).join(', ')}°, ${L('Spalten Fall 1 bis 4; markiert Zeile', 'columns case 1 to 4; marked row')} φ = ${ang(K.phi[t.row])}°, ${L('Fall', 'case')} ${kase}: ${values.join(', ')}.`;
  return svgRoot(W, lab.bottom + 5, body + lab.svg, aria);
}

// Schema der Tabelle Kap. 8, wenn φ keine Tabellenzeile ist (Beiwerte selbst eingegeben): Zeile φ, Spalte Fall, die
// Zellen bleiben leer; markiert ist die Zelle, für die die eingegebenen Beiwerte gelten
function sheetTableSketch(d) {
  const sh = d.sheet;
  const kase = sh.case;
  if (!(kase >= 1 && kase <= 4) || !fin(sh.phi)) return '';
  const coef = sh.coef || {};
  if (coef.source === 'table') return sheetTableValuesSketch(d);
  const need = Array.isArray(sh.need) ? sh.need : ['alpha', 'beta'];
  const GREEK = { alpha: 'α', beta: 'β', delta: 'δ' };
  const W = viewWidth(266);
  const x0 = 70;
  const cw = 46;
  const y0 = 34;
  const rh = 19;
  const lab = new Labels(W);
  let body = '';
  const title = sh.anchored ? L('Tabelle „einfach verankert“', 'table “single-anchored”') : L('Tabelle „unverankert“', 'table “cantilever”');
  lab.put([{ x: 6, y: 14 }], title, { size: 9.5, color: P.ink, weight: 600 });
  // Kopfzeile und Raster
  for (let k = 1; k <= 4; k++) {
    const x = x0 + (k - 1) * cw;
    lab.put([{ x: x + cw / 2, y: y0 - 6, anchor: 'middle' }], `${L('Fall', 'Case')} ${k}`, { size: 9, color: k === kase ? HL() : P.muted, weight: k === kase ? 700 : 0 });
  }
  const rows = ['…', `φ = ${ang(sh.phi)}°`, '…'];
  rows.forEach((text, i) => {
    const y = y0 + i * rh;
    lab.put([{ x: x0 - 6, y: y + rh / 2 + 3, anchor: 'end' }], text, { size: 9, color: i === 1 ? HL() : P.muted, weight: i === 1 ? 700 : 0 });
    for (let k = 1; k <= 4; k++) {
      const x = x0 + (k - 1) * cw;
      body += pg(rectPts(x, y, x + cw, y + rh), { stroke: P.guide, w: 0.8 });
      // Punkte „· · ·“ für leere Zellen; die Zelle unter der markierten nur links und rechts – dort läuft der Pfeil
      // zu den Werten durch (Fable-Prüfung O4)
      const dots = i === 2 && k === kase ? [0.24, 0.76] : [0.34, 0.5, 0.66];
      if (!(i === 1 && k === kase)) body += dots.map((t) => `<circle cx="${r1(x + cw * t)}" cy="${r1(y + rh / 2)}" r="0.9" fill="${P.muted}"/>`).join('');
    }
  });
  // frühere Situation (Beiwerte für einen anderen Fall eingegeben): graue, gestrichelte Zelle – erklärt in der Unterzeile
  const old = coef.stale && typeof coef.forKey === 'string' ? Number((coef.forKey.match(/(?:Fall|case)\s*(\d)/i) || [])[1]) : NaN;
  const stale = old >= 1 && old <= 4 && old !== kase;
  if (stale) {
    const x = x0 + (old - 1) * cw;
    body += pg(rectPts(x + 1.5, y0 + rh + 1.5, x + cw - 1.5, y0 + 2 * rh - 1.5), { stroke: P.muted, w: 1.2, dash: '3 2' });
  }
  // markierte Zelle mit den Namen der Beiwerte, Pfeil zu den eingegebenen Werten
  const xc = x0 + (kase - 1) * cw;
  const yc = y0 + rh;
  const names = need.map((n) => GREEK[n] || n).join(' ');
  let cell = pg(rectPts(xc, yc, xc + cw, yc + rh), { fill: HL(), op: 0.14, stroke: HL(), w: 1.8 });
  const yVal = y0 + 3 * rh + 30;
  cell += arrow(xc + cw / 2, yc + rh + 2, xc + cw / 2, yVal - 13, HL(), { w: 1.3, head: 5 });
  // eingegebene Werte wie im Tabellenausschnitt: α mit 2, β mit 3 Stellen, δ in ‰ und als Zahl mit 3 Stellen
  // („170 ‰ = 0.170“; Entscheid 07.12.2026, B10), mit Komma getrennt
  const have = need.filter((n) => fin(coef[n]));
  const values = have.map((n) => (n === 'delta' ? `δ = ${perMilleText(coef[n])} ‰ = ${coefText(coef[n], 3)}` : `${GREEK[n]} = ${coefText(coef[n], n === 'alpha' ? 2 : 3)}`));
  // verknüpft mit der Zeile der Rechnung nur, wenn es sie gibt (sie fehlt, solange kein Beiwert eingegeben ist; B13)
  const inCell = (fn) => (values.length ? labIn(lab, 'cell', fn) : fn());
  body += values.length ? skg('cell', cell) : cell;
  lab.block(xc + cw / 2 - 2, yc + rh, xc + cw / 2 + 2, yVal - 12);
  inCell(() => lab.put([{ x: xc + cw / 2, y: yc + rh / 2 + 3.5, anchor: 'middle' }], names, { size: 9.5, color: HL(), weight: 700 }));
  const xMid = Math.min(W - 6, Math.max(xc + cw / 2, 90));
  const spots = (y) => [{ x: xMid, y, anchor: 'middle' }, { x: W - 6, y, anchor: 'end' }, { x: 6, y }];
  const style = { size: 10, color: HL(), weight: 700 };
  inCell(() => {
    if (!values.length) return lab.put(spots(yVal), L('noch nicht eingegeben', 'not entered yet'), style);
    // lange eingegebene Werte: δ auf eine zweite Zeile, wenn eine nicht reicht
    return lab.put(spots(yVal), values.join(', '), style)
      || (lab.put(spots(yVal), values.slice(0, -1).join(', '), style), lab.put(spots(yVal + 13), values[values.length - 1], style));
  });
  // Unterzeile nach Zustand: „selbst eingegeben“ nur, wenn alle Beiwerte da sind (B10)
  const note = !values.length
    ? L('φ ist keine Tabellenzeile – Beiwerte fehlen noch', 'φ is not a table row – coefficients still missing')
    : values.length < need.length
      ? L('φ ist keine Tabellenzeile – noch nicht alle Beiwerte eingegeben', 'φ is not a table row – not all coefficients entered yet')
      : L('φ ist keine Tabellenzeile – Werte selbst eingegeben', 'φ is not a table row – user-defined values');
  const yNote = Math.max(yVal, lab.bottom - 3) + 16;
  const noteH = putNote(lab, 6, yNote, note, { size: 8.5, color: P.muted });
  // gestrichelte Zelle erklären (B10a)
  if (stale) putNote(lab, 6, yNote + noteH, L(`gestrichelt: Fall ${old}, dafür waren die Beiwerte eingegeben`, `dashed: case ${old}, the coefficients were entered for it`), { size: 8.5, color: P.muted });
  const aria = `${L('Schema der Tabelle Kap. 8', 'Layout of the chapter-8 table')} (${sh.anchored ? L('einfach verankert', 'single-anchored') : L('unverankert', 'cantilever')}): ${L('Zeile', 'row')} φ = ${ang(sh.phi)}°, ${L('Spalte Fall', 'column case')} ${kase}; `
    + `${L('die Zellen sind leer, markiert ist die Zelle für', 'the cells are empty, marked is the cell for')} ${names}${values.length ? `: ${values.join(', ')}` : ''}.`;
  return svgRoot(W, lab.bottom + 5, body + lab.svg, aria);
}

// Grösstes Biegemoment: Momentenfläche nur qualitativ (Kap. 8 liefert die Grösse, nicht Ort und Verlauf)
function sheetMomentSketch(d) {
  const sh = d.sheet;
  if (!fin(sh.M)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const H = sh.H;
  const T = Math.max(0, num(sh.T));
  const u = Math.max(0, num(sh.u));
  const D = H + T;
  const W = viewWidth(266);
  const size = 9.5;
  const zBot = D + Math.max(0.06 * D, 0.2);
  const F = sheetFrame(W, { top: 16, zTop: -u - 0.05 * D, zBot, maxH: 150, xWall: 0.52 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot);
  sheetGuard(lab, F, W, H);
  const yToe = F.Y(D);
  const yH = F.Y(H);
  body += pileRect(F.xp, F.Y(-u) - 2, yToe);
  lab.block(F.xp - 2, F.Y(-u) - 2, F.xp + 2, yToe);
  // Sohlenlinie samt Erdkamm sperren: „M_max = …“ lag unverankert auf ihr (das Maximum liegt knapp unter der Sohle; B3)
  blockH(lab, 4, F.xp, yH, true);
  const anchored = !!sh.anchored;
  const ta = anchored ? clamp((fin(sh.anchorDepth) ? sh.anchorDepth : 0.2 * H) / Math.max(D, EPS), 0.02, 0.6) : 0;
  // Form der Momentenlinie (ohne Massstab): unverankert Kragträger, verankert Feldmoment zwischen Anker und Einbindung
  const shape = (t) => {
    if (!anchored) return 6.75 * t * t * (1 - t);
    if (t <= ta) return -0.2 * (t / ta);
    const q = (t - ta) / (1 - ta);
    return -0.2 * (1 - q) ** 3 + 6.75 * q * (1 - q) ** 2;
  };
  const amp = Math.min(46, F.xp - 60);
  const pts = [];
  let best = { t: 0, v: 0 };
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const v = shape(t);
    if (v > best.v) best = { t, v };
    pts.push([F.xp - 2 - v * amp, F.Y(t * D)]);
  }
  const area = [[F.xp - 2, F.Y(0)], ...pts, [F.xp - 2, yToe]];
  const yM = F.Y(best.t * D);
  const xM = F.xp - 2 - best.v * amp;
  body += skg('M', pg(area, { fill: P.result, op: 0.16, stroke: P.result, w: 1.4, dash: '5 3' }) + ln(xM, yM, F.xp - 2, yM, P.result, { w: 1.2 }) + `<circle cx="${r1(xM)}" cy="${r1(yM)}" r="2.4" fill="${P.result}"/>`);
  lab.block(xM - 3, yM - 3, F.xp, yM + 3);
  lab.blockLine(pts, 2); // Umriss der Momentenfläche: keine Schrift darauf
  if (anchored) {
    const ya = F.Y(ta * D);
    body += ln(F.xp, ya, F.xp + 54, ya + 11, P.ink, { w: 1 }) + ln(F.xp + 34, ya + 7, F.xp + 54, ya + 11, P.ink, { w: 3.2, cap: 'round' });
    lab.block(F.xp, ya - 2, F.xp + 54, ya + 13);
  }
  // Erddruck qualitativ: Pfeile von der Erdseite
  for (let i = 1; i <= 4; i++) {
    const z = (H * i) / 4.4;
    const len = 8 + i * 5;
    body += arrow(F.xp + 6 + len, F.Y(z), F.xp + 4, F.Y(z), P.active, { w: 1, head: 4 });
  }
  labIn(lab, 'M', () => lab.put([{ x: xM - 5, y: yM + 3, anchor: 'end' }, { x: xM - 5, y: yH + size + 8, anchor: 'end' }, { x: xM - 5, y: yH - 5, anchor: 'end' }, { x: xM - 5, y: yM - 6, anchor: 'end' }, { x: 8, y: yH + size + 8 }, { x: 8, y: yH - 5 }, { x: 8, y: 14 }],
    `M_{max} = ${nf(sh.M, dd)}`, { size, color: P.result, weight: 700 }));
  lab.put([{ x: W - 6, y: 12, anchor: 'end' }], 'kNm/m', { size: 8.5, color: P.muted });
  const yNote = Math.max(F.yBot + 6, lab.bottom) + 12;
  putNote(lab, 6, yNote, L('qualitativ: Kap. 8 liefert nur die Grösse von M_max, nicht den Ort und nicht den Verlauf', 'qualitative: chapter 8 only gives the size of M_max, neither its position nor the shape of the diagram'), { size: 8.5, color: P.muted, weight: 600 });
  const aria = `${L('Skizze zum grössten Biegemoment', 'Sketch of the maximum bending moment')} (${anchored ? L('verankerte Wand', 'anchored wall') : L('unverankerte Wand', 'cantilever wall')}): M_max = ${nf(sh.M, dd)} kNm/m; `
    + `${L('die Momentenfläche ist nur qualitativ gezeichnet – Kap. 8 liefert die Grösse, nicht den Ort und nicht den Verlauf', 'the moment diagram is drawn qualitatively only – chapter 8 gives the size, neither the position nor the shape')}.`;
  return svgRoot(W, lab.bottom + 5, body + lab.svg, aria);
}

// Profilvorschlag: je Stahlsorte die Ausnutzung W_erf / W als Balken
// d: { sheet, best: { S240: Profil | null, … }, decimals }
function sheetProfileSketch(d) {
  const sh = d.sheet;
  const best = d.best && typeof d.best === 'object' ? d.best : {};
  const steels = sh.W && typeof sh.W === 'object' ? Object.keys(sh.W).filter((k) => fin(sh.W[k])) : [];
  if (!steels.length) return '';
  const W = viewWidth(266);
  const x0 = 10;
  const wB = 190;
  const row1 = 40; // Abstand der Balken: zwischen zweien stehen die Zusatzangabe und der Name des nächsten Profils
  const size = 9.5;
  const lab = new Labels(W);
  let body = '';
  const list = [];
  steels.forEach((steel, i) => {
    const p = best[steel];
    const y = 24 + i * row1;
    const ok = !!(p && fin(p.W) && p.W > 0);
    const eta = ok ? sh.W[steel] / p.W : NaN;
    let row = pg(rectPts(x0, y, x0 + wB, y + 11), { fill: P.paper, stroke: ok ? P.muted : P.active, w: 1, dash: ok ? '' : '4 3' });
    if (ok) row += pg(rectPts(x0, y, x0 + wB * clamp(eta, 0, 1), y + 11), { fill: P.result, op: 0.45, stroke: P.result, w: 1 });
    body += skg(steel, row);
    lab.block(x0, y, x0 + wB, y + 11);
    labIn(lab, steel, () => {
      lab.put([{ x: x0, y: y - 5 }], ok ? `${steel} · ${p.name}` : `${steel} · ${L('kein Profil reicht', 'no section is enough')}`, { size, color: ok ? P.ink : P.active, weight: 600 });
      if (ok) lab.put([{ x: x0 + wB + 6, y: y + 9 }], `${nf(eta * 100, 1)} %`, { size: 10, color: P.result, weight: 700 });
    });
    // nur beim Hervorheben: W_erf und W in Zahlen
    if (ok) labIn(lab, steel, () => lab.put([{ x: x0, y: y + 11 + size + 1 }], `W_{${L('erf', 'req')}} = ${nf(sh.W[steel], 0)}, W = ${ang(p.W)} cm³/m`, { size: 8.5, color: P.muted }), true);
    list.push(ok ? `${steel}: ${p.name}, ${nf(eta * 100, 1)} %` : `${steel}: ${L('kein Profil reicht', 'no section is enough')}`);
  });
  // Höhe aus der Zeilenzahl: unter dem letzten Balken nur die Zeile der Zusatzangabe, dann die Legende (B16; daneben,
  // in derselben Zeile, steht der Knopf „gross zeigen“ – css/solution-sketch.css)
  const yEnd = 24 + (steels.length - 1) * row1 + 11 + size + 4;
  putNote(lab, x0, yEnd + 13, L('Balken: Ausnutzung W_erf / W (voll = 100 %)', 'bar: utilisation W_req / W (full = 100 %)'), { size: 8.5, color: P.muted });
  const aria = `${L('Skizze zum Profilvorschlag: Ausnutzung des gewählten Profils je Stahlsorte', 'Sketch of the suggested section: utilisation of the chosen section per steel grade')} – ${list.join('; ')}.`;
  return svgRoot(W, lab.bottom + 5, body + lab.svg, aria);
}

// Erforderliche Einbindetiefe aus dem Grundbruch: Prisma bis t_erf, vorhandener Teil und fehlender Teil
// d: { sheet, pieces: [{ top, bottom, gammaEff }], decimals }
function heaveDepthSketch(d) {
  const sh = d.sheet;
  const hyd = sh.hydraulic;
  if (!(hyd && hyd.needed && hyd.valid && fin(hyd.treq) && fin(hyd.Greq))) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m = Math.max(2, dd);
  const H = num(hyd.H, sh.H);
  const T = Math.max(0, num(hyd.T, sh.T));
  const treq = Math.max(0, hyd.treq);
  const gws = num(hyd.gws, sh.gws);
  const deep = H + Math.max(T, treq);
  const W = viewWidth(266);
  const size = 9.5;
  const u = Math.max(0, num(sh.u));
  const zTop = Math.min(0, gws, -u) - 0.06 * deep; // mit Wandkopf (A2)
  // unter dem Prisma bleibt Boden für den Pfeil G′_erf und seine Zahl (rund 26 von 156 Einheiten): Die Zahl stand quer
  // über der Bodenunterkante (B2)
  const zBot = deep + Math.max(0.12 * deep, 0.3, 0.2 * (deep - zTop));
  const F = sheetFrame(W, { top: 14, zTop, zBot, maxH: 156, xWall: 0.56 });
  const lab = new Labels(W);
  let body = sheetBase(sh, d.model, F, W, zBot, { water: true });
  sheetGuard(lab, F, W, H);
  const yH = F.Y(H);
  const yW = F.Y(gws);
  const yToe = F.Y(H + T);
  const yReq = F.Y(H + treq);
  const yB = F.yBot + size + 3; // erste Zeile unter dem Boden
  body += pileRect(F.xp, F.Y(-u) - 3, yToe);
  lab.block(F.xp - 2, F.Y(-u) - 3, F.xp + 2, Math.max(yToe, yReq));
  // Gelände, Wasserspiegel und Sohle sperren: „t_erf = 0.09“ und „T = 0.50“ waren von ihnen durchgestrichen (B8)
  blockH(lab, F.xp, W - 4, F.Y(0));
  blockH(lab, F.xp + 2, W - 4, yW);
  blockH(lab, 4, F.xp - 2, yH, true);
  const missing = treq > T + 0.005;
  if (missing) body += ln(F.xp, yToe, F.xp, yReq, P.active, { w: 2.4, dash: '4 3' });
  body += ln(F.xp + 2, yW, W - 4, yW, P.water, { w: 1.2 }) + waterMark(W - 30, yW) + ln(4, yH, F.xp - 2, yH, P.water, { w: 1.2 });
  lab.block(W - 35, yW - 8, W - 25, yW + 6);
  // Prisma vor der Wand bis t_erf: vorhanden (bis T) voll, fehlend gestrichelt; Stücke mit eigenem γ′ als Teile
  const wP = Math.min(F.xp - 58, Math.max(14, (Math.max(T, treq) / 2) * F.s));
  const xP = F.xp - 1.6 - wP;
  const pieces = Array.isArray(d.pieces) && d.pieces.length ? d.pieces.filter((p) => fin(p.top) && fin(p.bottom)) : [{ top: H, bottom: H + treq, gammaEff: NaN }];
  pieces.forEach((p, i) => {
    const z1 = Math.max(H, p.top);
    const z2 = Math.min(H + treq, p.bottom);
    if (!(z2 - z1 > EPS)) return;
    let piece = '';
    const zHave = Math.min(z2, H + T);
    if (zHave - z1 > EPS) piece += pg(rectPts(xP, F.Y(z1), F.xp - 1.6, F.Y(zHave)), { fill: P.passive, op: 0.22, stroke: P.passive, w: 1.2 });
    if (z2 - Math.max(z1, H + T) > EPS) piece += pg(rectPts(xP, F.Y(Math.max(z1, H + T)), F.xp - 1.6, F.Y(z2)), { fill: P.active, op: 0.12, stroke: P.active, w: 1.2, dash: '4 3' });
    if (pieces.length > 1) {
      body += skg(`g${i + 1}`, piece);
      if (fin(p.gammaEff)) labIn(lab, `g${i + 1}`, () => lab.put([{ x: xP + wP / 2, y: (F.Y(z1) + F.Y(z2)) / 2 + 3, anchor: 'middle' }], `γ′ = ${ang(p.gammaEff)}`, { size: 8.5, color: P.ink }));
    } else body += piece;
  });
  // Auftrieb verlangt G′_erf: Pfeil nach oben unter dem Prisma
  const xA = xP + wP / 2;
  body += skg('Greq', arrow(xA, yReq + 20, xA, yReq + 2, P.water, { w: 2, head: 7 }));
  lab.block(xA - 3, yReq, xA + 3, yReq + 20);
  const gqText = `G′_{${L('erf', 'req')}} = ${nf(hyd.Greq, dd)}`;
  // Hilfslinie des eingegebenen T vorher sperren: «G′_erf = …» lag sonst auf ihr, wenn der Fuss knapp unter t_erf liegt
  if (T > EPS) blockH(lab, 32, xP, yToe);
  // dazu knapp über und unter dieser Hilfslinie, bevor die Zahl unter den Rahmen ausweicht (T = 4.90: 33 px vom Pfeil, A32O)
  const nearToe = T > EPS ? [yToe - 3, yToe + size + 3].filter((y) => y > yReq + 4 && y < yB - 2).flatMap((y) => [{ x: xA + 6, y }, { x: xA - 6, y, anchor: 'end' }]) : [];
  labIn(lab, 'Greq', () => lab.put([{ x: xA + 6, y: yReq + 15 }, { x: xA - 6, y: yReq + 15, anchor: 'end' }, { x: 8, y: yReq + 15 }, ...nearToe, { x: xA + 6, y: yB }, { x: xA - 6, y: yB, anchor: 'end' }], gqText, { size, color: P.water, weight: 700 })
    || lab.put([{ x: xA + 6, y: yB }], gqText, { size, color: P.water, weight: 700, force: true }));
  // t_erf (links aussen) und eingegebenes T (daneben)
  const x1 = 12;
  const x2 = 32;
  body += skg('t', dimV(x1, yH, yReq, { color: HL(), ext: [[xP, yReq]] }));
  lab.block(x1 - 2, yH, x1 + 2, yReq);
  // beide Masslinien und ihre Hilfslinien sperren, bevor die Zahlen gesetzt werden («t_erf = …» lag auf der Masslinie
  // von T, «T = …» auf der Hilfslinie von t_erf)
  blockH(lab, x1, xP, yReq);
  if (T > EPS) {
    lab.block(x2 - 2, yH, x2 + 2, yToe);
    blockH(lab, x2, xP, yToe);
  }
  const tText = `t_{${L('erf', 'req')}} = ${nf(treq, dd)}`;
  labIn(lab, 't', () => dimVLabel(lab, x1, yH, yReq, tText, { color: HL(), size, side: 'right' })
    || lab.put([{ x: x1 - 6, y: yReq + size + 4 }, { x: x1 - 6, y: yH - 6 }, { x: x1 - 6, y: yB }], tText, { size, color: HL(), weight: 700 })
    || lab.put([{ x: x1 - 6, y: yB }], tText, { size, color: HL(), weight: 700, force: true }));
  if (T > EPS) {
    body += skg('Tin', dimV(x2, yH, yToe, { ext: [[xP, yToe]] }));
    lab.block(x2 - 2, yH, x2 + 2, yToe);
    labIn(lab, 'Tin', () => dimVLabel(lab, x2, yH, yToe, `T = ${nf(T, m)}`, { size: size - 0.5, side: 'right' }));
  } else {
    // ohne Einbindung: „T = 0.00“ über der Sohle (die Zeile „T ≥ t_erf“ der Rechnung hätte sonst kein Gegenstück, B13)
    labIn(lab, 'Tin', () => lab.put([{ x: x2 + 4, y: yH - 6 }, { x: xP - 4, y: yH - 6, anchor: 'end' }], `T = ${nf(T, m)}`, { size: size - 0.5 }));
  }
  // h_w rechts
  const xd = W - 12;
  body += dimV(xd, yW, yH, { color: P.water }) + ln(F.xp + 2, yH, xd + 2, yH, P.water, { w: 0.75, dash: '2 2' });
  blockH(lab, F.xp + 2, xd + 2, yH);
  lab.block(xd - 2, Math.min(yW, yH), xd + 2, Math.max(yW, yH));
  const hwText = `h_w = ${nf(num(hyd.hw), m)}`;
  if (!dimVLabel(lab, xd, yW, yH, hwText, { color: P.water, size: size - 0.5, side: 'left' })) {
    lab.put([{ x: xd - 4, y: Math.max(yW, yH) + size + 4, anchor: 'end' }, { x: F.xp + 8, y: Math.max(yW, yH) + size + 4 }, { x: W - 6, y: yB, anchor: 'end' }], hwText, { size: size - 0.5, color: P.water });
  }
  if (missing) lab.put([{ x: F.xp + 6, y: (yToe + yReq) / 2 + 3 }, { x: F.xp + 6, y: yReq + 12 }], L('fehlt', 'missing'), { size: 8.5, color: P.active, weight: 600 });
  const aria = `${L('Skizze zur erforderlichen Einbindetiefe aus dem hydraulischen Grundbruch', 'Sketch of the required embedment depth from hydraulic heave')}: t_${L('erf', 'req')} = ${nf(treq, dd)} m, ${L('eingegeben', 'entered')} T = ${nf(T, m)} m`
    + `${missing ? ` (${L('der fehlende Teil ist gestrichelt', 'the missing part is dashed')})` : ''}, G′_${L('erf', 'req')} = ${nf(hyd.Greq, dd)} kN/m², h_w = ${nf(num(hyd.hw), m)} m.`;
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
  settlement: (data) => (wallData(data) && data.wall.settlement ? settlementSketch(data) : ''),
  tipping: (data) => (wallData(data) && data.wall.bodies && data.wall.axis ? tippingSketch(data) : ''),
  sliding: (data) => (wallData(data) && data.wall.sliding ? slidingSketch(data) : ''),
  deepSliding: (data) => (wallData(data) && data.wall.sliding && data.wall.sliding.deep ? deepSlidingSketch(data) : ''),
  uplift: (data) => (wallData(data) && data.wall.uplift ? upliftSketch(data) : ''),
  base: (data) => (wallData(data) && data.wall.soilPressure ? baseSketch(data) : ''),
  sheetHeight: (data) => (sheetData(data) && fin(data.sheet.Hfict) ? sheetHeightSketch(data) : ''),
  anchor: (data) => (sheetData(data) && fin(data.sheet.A) ? anchorSketch(data) : ''),
  heave: (data) => (sheetData(data) && data.sheet.hydraulic ? heaveSketch(data) : ''),
  embedment: (data) => (sheetData(data) ? embedmentSketch(data) : ''),
  water: (data) => (data && data.ep ? waterSketch(data) : ''),
  polygon: (data) => (data && data.poly ? polygonSketch(data) : ''),
  ratio: (data) => (data && data.ep ? ratioSketch(data) : ''),
  sheetSystem: (data) => (sheetData(data) ? sheetSystemSketch(data) : ''),
  sheetCase: (data) => (sheetData(data) ? sheetCaseSketch(data) : ''),
  sheetTable: (data) => (sheetData(data) ? sheetTableSketch(data) : ''),
  sheetMoment: (data) => (sheetData(data) ? sheetMomentSketch(data) : ''),
  sheetProfile: (data) => (sheetData(data) ? sheetProfileSketch(data) : ''),
  heaveDepth: (data) => (sheetData(data) && data.sheet.hydraulic ? heaveDepthSketch(data) : ''),
};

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
  const caption = units ? `<figcaption class="sol-sk-units">${esc(units)}</figcaption>` : '';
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
  uplift: ['len', 'force', 'stress'], // U ist eine Kraft, u_Sp/u_F Drücke, s_U eine Länge
  deepSliding: ['force'], // ψ trägt sein Grad selbst; N′ zählte sonst nicht als Kraft
  // Erddruck und Spundwand (P1): Werte mit eigener Einheit zählen nicht; Tabellenschema, Profil und Nachweis ohne Zeile
  water: ['len', 'stress'],
  polygon: ['force'],
  sheetSystem: ['len'],
  sheetCase: ['len'],
  sheetHeight: ['len'], // p trägt seine Einheit; „p = 0“ zählte sonst als Spannung (B5b)
  heaveDepth: ['len'],
  sheetMoment: ['moment'],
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

// Letzten Schritt in ctx.blocks (solution-sheet.js addStep) mit Skizze versehen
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
