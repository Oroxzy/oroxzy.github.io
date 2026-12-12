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
