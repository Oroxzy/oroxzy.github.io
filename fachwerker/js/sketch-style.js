// Fachwerker Web – Zeichenstile der Skizzen wie bei Grundbauer und Schaler (Menü „Stil“ an der Skizze; die Wahl steht
// in state.view.style, gilt für Systemskizze, Krafteck und Cremonaplan, am Bildschirm, im Druck und im Bild):
//   simple  „Einfach“    (Vorgabe) wie bisher: farbige Stäbe, Wertschilder mit Rahmen
//   hatch   „Schraffur“  farbige technische Zeichnung: Druckstäbe als schraffiertes Band, Zugstäbe als Linie
//   book    „Lehrbuch“   schwarzweiss auf weissem Papier, Serifenschrift; Farbe nur gedämpft für Lagerkräfte
//   sepia   „Sepia“      wie Lehrbuch auf Elfenbein-Papier in dunkelbrauner Tinte
//   accent  „Tusche“     Tragwerk schwarz mit kräftigen Linien, Kräfte (Pfeile, Werte, Kräfteplan) in vollen Farben
// Der Stil ändert nur, wie gezeichnet wird; Lage, Grösse, Zahlen und Bedienung bleiben gleich.
//
// Zug und Druck sind in den vier technischen Stilen auch ohne Farbe unterscheidbar:
//   Lageplan/Skizze  Druckstab = Doppellinie (Band), Zugstab = eine kräftige Linie, Nullstab = fein gestrichelt mit „//“
//   Kräfteplan       Druck = breite Linie, Zug = feine Linie; dazu Vorzeichen und „(Zug)/(Druck)“ in der Beschriftung
//
// Linienstärken wie im Tuscheplan (DIN ISO 128 / SIA 400, Liniengruppe 0.5):
//   cut    breit   das Tragende: Zugstab, Bodenlinie der Lager
//   edge   mittel  Kanten: Ränder des Druckbands, Knotenkreis, Lagerdreieck, Pfeilschäfte
//   thin   fein    Mass-, Hilfs- und Bezugslinien, Nullstab
//   hatch  fein    Schraffur (Druckband, Boden)
// Farben stehen als Attribut am Element (Druck und Bild ohne CSS). Die Papierstile (Lehrbuch, Sepia, Tusche) bleiben
// im dunklen Farbschema hell auf ihrem Papier (Klasse fw-paper bzw. ff-paper schaltet die dunkle Anpassung ab);
// „Einfach“ und „Schraffur“ passen sich dem dunklen Schema an (css/figure.css).
import { COLORS as FORCE } from './colors.js';

export const SKETCH_STYLES = ['simple', 'hatch', 'book', 'sepia', 'accent'];
export const DEFAULT_SKETCH_STYLE = 'simple';

export const normalizeSketchStyle = (style) => (SKETCH_STYLES.includes(style) ? style : DEFAULT_SKETCH_STYLE);

export const SANS = "system-ui, -apple-system, 'Segoe UI', sans-serif";
// Times New Roman hat Tabellenziffern (Georgia nicht); gilt auch für den Druck
export const SERIF = "'Times New Roman', Times, 'Liberation Serif', 'Nimbus Roman', serif";
// Schrift für das gespeicherte Bild: Word und andere Programme kennen system-ui nicht
const IMAGE_SANS = "'Segoe UI', Arial, Helvetica, sans-serif";

// Grundfarben der Skizze (Stil „Einfach“ und „Schraffur“, hell) – dieselben Werte wie COLORS in js/figure.js
const BASE = {
  ink: '#1f2933', // Knoten, Lager, Beschriftung
  member: '#52606d', // Schraffur der Lager
  muted: '#64748b', // Koordinatenkreuz, Legende
  tension: FORCE.tension,
  compression: FORCE.compression,
  tensionInk: FORCE.tensionInk,
  compressionInk: FORCE.compressionInk,
  zero: FORCE.zero,
  unsolved: FORCE.unsolved,
  reaction: FORCE.reaction,
  load: FORCE.load,
  planLoad: FORCE.planLoad, // Lasten und Lagerkräfte im Modus „je Stab“
  cut: '#7c3aed', // Ritterschnitt
  mechanism: '#d0312d', // beweglicher Teil, Eingabefehler
  redundant: '#b45309', // überzählige Stäbe
  preview: FORCE.accent, // Gummiband, Masse der Auswahl
  paper: '#ffffff', // Papier: Füllung von Knoten und Symbolen, Saum der Schrift
  grid: '#eef1f5',
};

const LW = { cut: 2.2, edge: 1.2, thin: 0.7, hatch: 0.6 };

// mono: Stäbe in Tinte statt in Farbe (auch im Modus „je Stab“); forces: Werte, Zug/Druck-Dreiecke und Kräfteplan
// behalten trotzdem ihre Farben (Tusche); paper: Papierstil mit eigenem Hintergrund, bleibt im dunklen Schema hell
const DEFS = {
  simple: {
    label: ['Einfach', 'Simple'], hint: ['farbige Stäbe, Wertschilder', 'coloured bars, value tags'],
    tech: false, paper: false, mono: false, forces: true, font: SANS, italic: false, lw: LW, colors: {},
  },
  hatch: {
    label: ['Schraffur', 'Hatching'], hint: ['farbig, Druckstäbe als schraffiertes Band', 'colour, compression bars as hatched bands'],
    tech: true, paper: false, mono: false, forces: true, font: SANS, italic: true, lw: LW, colors: {},
  },
  book: {
    label: ['Lehrbuch', 'Textbook'], hint: ['schwarzweiss, Serifenschrift', 'black and white, serif'],
    tech: true, paper: true, mono: true, forces: false, font: SERIF, italic: true, lw: { ...LW, cut: 2.1, edge: 1.1 },
    colors: {
      ink: '#16191d', member: '#16191d', muted: '#5b6470', tension: '#16191d', compression: '#16191d', tensionInk: '#16191d',
      compressionInk: '#16191d', zero: '#5b6470', unsolved: '#16191d', reaction: '#2f6f4a', load: '#16191d', planLoad: '#8a4a22',
      cut: '#5d4b8c', mechanism: '#9a3a34', redundant: '#8a4a22', preview: '#285e63', paper: '#ffffff', grid: '#edf0f3',
    },
  },
  sepia: {
    label: ['Sepia', 'Sepia'], hint: ['getöntes Papier, braune Tinte', 'tinted paper, brown ink'],
    tech: true, paper: true, mono: true, forces: false, font: SERIF, italic: true, lw: { ...LW, cut: 2.1, edge: 1.1 },
    colors: {
      ink: '#3b2a1a', member: '#3b2a1a', muted: '#7a6650', tension: '#3b2a1a', compression: '#3b2a1a', tensionInk: '#3b2a1a',
      compressionInk: '#3b2a1a', zero: '#7a6650', unsolved: '#3b2a1a', reaction: '#4d6b3a', load: '#3b2a1a', planLoad: '#8a4f24',
      cut: '#6b4f7a', mechanism: '#8f3b2e', redundant: '#8a4f24', preview: '#2f5d58', paper: '#f6eedb', grid: '#e9dfc6',
    },
  },
  accent: {
    label: ['Tusche', 'Ink'], hint: ['Tragwerk schwarz, Kräfte farbig', 'structure in ink, forces in colour'],
    tech: true, paper: true, mono: true, forces: true, font: SANS, italic: true, lw: { cut: 2.6, edge: 1.35, thin: 0.8, hatch: 0.7 },
    colors: {
      ink: '#14181d', member: '#14181d', muted: '#526071', zero: '#6b7280', unsolved: '#14181d', load: '#c2410c',
      paper: '#ffffff', grid: '#edf0f3',
    },
  },
};
export const SKETCH_STYLE_DEFS = DEFS;

// Werkzeug je Stil: Farben (pal), Linienstärken (lw), Schrift und Schalter. Für „Einfach“ sind alle Werte die
// bisherigen (die Skizze bleibt Zeichen für Zeichen gleich).
export function sketchTheme(style) {
  const key = normalizeSketchStyle(style);
  const def = DEFS[key];
  return {
    key,
    tech: def.tech,
    paper: def.paper,
    mono: def.mono,
    forces: def.forces,
    italic: def.italic,
    serif: def.font === SERIF,
    font: def.font,
    imageFont: def.font === SERIF ? SERIF : IMAGE_SANS,
    lw: def.lw,
    pal: { ...BASE, ...def.colors },
  };
}

// Name und Kurzbeschreibung fürs Menü, [deutsch, englisch]
export const sketchStyleLabel = (style) => DEFS[normalizeSketchStyle(style)].label;
export const sketchStyleHint = (style) => DEFS[normalizeSketchStyle(style)].hint;

// ---------------------------------------------------------------- Gemeinsam für Systemskizze und Lageplan
// Grösse und Stäbe zeichnen Systemskizze (js/figure.js) und Lageplan im Cremonaplan (js/force-figure.js) mit denselben
// Bausteinen, damit beide in jedem Stil und bei jedem Schrift-Zoom gleich aussehen.

// Schriftfaktor (Knöpfe A−/A+, shared/ui-prefs.js): opts.fontScale, sonst im Browser der CSS-Zoom auf <html>, sonst 1
export function fontScaleOf(opts) {
  const f = opts && opts.fontScale;
  if (typeof f === 'number' && Number.isFinite(f) && f > 0) return Math.min(3, Math.max(0.5, f));
  if (typeof document !== 'undefined' && document.documentElement && document.documentElement.style) {
    const z = parseFloat(document.documentElement.style.zoom);
    if (Number.isFinite(z) && z > 0) return Math.min(3, Math.max(0.5, z));
  }
  return 1;
}
// Schrift und Pfeile wachsen mit dem Schriftfaktor f halb so stark mit wie die Seite (150 % → 125 %), sonst wären die
// Zeichnungen am Handy überfüllt
export const textGrow = (f) => 1 + (f - 1) * 0.5;
// Höhe einer Fachwerkskizze (Systemskizze und Lageplan) bei der Breite W: höchstens etwa die halbe Breite, 220 bis 480 px
// (hohe Türme und kleine Konsolen werden nicht riesig)
export const sketchMaxHeight = (W) => Math.min(480, Math.max(220, 0.45 * W));

export const NODE_R = 4.5; // Knotenkreis
export const BAND_HALF = 2.8; // halbe Breite des Druckbands (technische Stile)
export const BAR_W = 3.2; // Stab in „Einfach“: etwas kräftiger als die Trägerachse in StatiCulator

const r1 = (v) => Math.round(v * 10) / 10;
const unitOf = (a, b) => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { len, u: len > 0 ? [(b[0] - a[0]) / len, (b[1] - a[1]) / len] : [1, 0] };
};

// Linienbild eines Stabs von a nach b ([x, y] in px), state 'tension' | 'compression' | 'zero' | 'plain' (ohne
// Ergebnis): „Einfach“ farbige Linie (color, Nullstab gestrichelt); technische Stile Druckstab als Band aus zwei Kanten
// auf Papier (paper; verdeckt, was darunter kreuzt; „Schraffur“ schraffiert), Zugstab breite Linie, Nullstab fein
// gestrichelt, alles in lineColor.
export function barBodySvg(T, a, b, state, { color, lineColor = color, paper }) {
  const lw = T.lw;
  const { len, u } = unitOf(a, b);
  const nrm = [-u[1], u[0]];
  const ends = `x1="${r1(a[0])}" y1="${r1(a[1])}" x2="${r1(b[0])}" y2="${r1(b[1])}"`;
  const dash = state === 'zero' ? ' stroke-dasharray="7 4"' : '';
  if (!T.tech) return `<line class="fw-bar-line" ${ends} stroke="${color}" stroke-width="${BAR_W}" stroke-linecap="butt"${dash}/>`;
  if (state === 'zero') return `<line class="fw-bar-line" ${ends} stroke="${lineColor}" stroke-width="${r1(lw.thin + 0.4)}" stroke-linecap="butt"${dash}/>`;
  if (state !== 'compression') return `<line class="fw-bar-line" ${ends} stroke="${lineColor}" stroke-width="${lw.cut}" stroke-linecap="butt"/>`;
  const off = [nrm[0] * BAND_HALF, nrm[1] * BAND_HALF];
  const q = (p, sgn) => `${r1(p[0] + sgn * off[0])},${r1(p[1] + sgn * off[1])}`;
  let body = `<polygon class="fw-band" points="${q(a, 1)} ${q(b, 1)} ${q(b, -1)} ${q(a, -1)}" fill="${paper}"/>`;
  if (T.key === 'hatch') {
    let d = '';
    for (let t = NODE_R + 1; t + 2 * BAND_HALF <= len - NODE_R - 1; t += 4.6) {
      const p0 = [a[0] + u[0] * t - off[0], a[1] + u[1] * t - off[1]];
      const p1 = [a[0] + u[0] * (t + 2 * BAND_HALF) + off[0], a[1] + u[1] * (t + 2 * BAND_HALF) + off[1]];
      d += `M${r1(p0[0])},${r1(p0[1])}L${r1(p1[0])},${r1(p1[1])}`;
    }
    if (d) body += `<path class="fw-bar-line fw-band-hatch" d="${d}" fill="none" stroke="${lineColor}" stroke-width="${lw.hatch}" stroke-opacity="0.85"/>`;
  }
  for (const sgn of [1, -1]) {
    body += `<line class="fw-bar-line fw-band-edge" x1="${r1(a[0] + sgn * off[0])}" y1="${r1(a[1] + sgn * off[1])}" x2="${r1(b[0] + sgn * off[0])}" y2="${r1(b[1] + sgn * off[1])}" stroke="${lineColor}" stroke-width="${lw.edge}" stroke-linecap="butt"/>`;
  }
  return body;
}

// Nullstab wie im Kurs und in der Desktop-App: zwei Querstriche „//“ über der Stabmitte
export function zeroMarkSvg(T, a, b, color) {
  const { u } = unitOf(a, b);
  const nrm = [-u[1], u[0]];
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const slant = [nrm[0] * 6 + u[0] * 3, nrm[1] * 6 + u[1] * 3];
  let out = '';
  for (const k of [-2.6, 2.6]) {
    const c = [m[0] + u[0] * k, m[1] + u[1] * k];
    out += `<line class="fw-zero-mark" x1="${r1(c[0] - slant[0])}" y1="${r1(c[1] - slant[1])}" x2="${r1(c[0] + slant[0])}" y2="${r1(c[1] + slant[1])}" stroke="${color}" stroke-width="${T.tech ? r1(T.lw.edge + 0.2) : 1.6}" stroke-linecap="round"/>`;
  }
  return out;
}

// Knotenkreis wie in der Skizze (ohne Klasse und Verweis)
export const nodeStrokeWidth = (T) => (T.tech ? r1(T.lw.edge + 0.3) : 1.6);
