// Skizze von Grundbauer Web als SVG-String (ohne DOM, in Node testbar).
//
// drawFigure(model, ep, extra, view) → { svg, frame }
//   model  Datenmodell (model.js)
//   ep     Ergebnis von computeEarthPressure (darf fehlen oder Fehler tragen → nur der Geländeschnitt)
//   extra  { sheetPile, wall }: Ergebnisse von computeSheetPile / computeWall (dürfen fehlen)
//   view   { width, decimals, pressure: 'normal' | 'overlay' | 'cohesion', print, cover, lang, colorOf(layerId) → 1…8 }
//   frame  { width, height, scale (px/m), top (y von ±0.00), toY(z), wallX, sectionRight, axisX, waterX, results }
//
// Aufbau von links nach rechts (ruhig statt dicht, Regeln aus docs/ZEICHNUNGSREGELN.md):
//   Massketten | Koten-Korridor | Luft bzw. passiver Boden | Wand | Geländeschnitt mit Schichten | Druckflächen
// Die Druckflächen stehen auf einer eigenen Bezugsachse rechts vom Schnitt (Erdwiderstand links der Achse, Erddruck
// rechts, Wasser auf einer zweiten Achse). So überdeckt keine Fläche ein Bauteil, auch nicht bei der Stützmauer.
// Koten stehen im Korridor links der Wand und staffeln nur bei echter Kollision in eine zweite Spur.
//
// Druckansichten (view.pressure, Bezeichnungen wie in der Oberfläche):
//   normal    Brutto-Erddruck, die Kohäsion σ_c als schraffierter Streifen sichtbar, Wasser getrennt
//   cohesion  „Kohäsion integriert“: die verwendete Verteilung (netto bzw. Mindesterddruck), Wasser getrennt
//   overlay   überlagert: Erddruck + Wasser − Erdwiderstand auf einer Achse (Netto-Belastungsfläche)
//
// Die hellen Farben stehen als Attribut am Element (Bild-Export und Druck ohne CSS); css/figure.css bildet sie im
// dunklen Thema ab. Schichtfarben kommen aus den Variablen --gb-layer-N (gleich wie in den Tabellen).
// Zeichenstil (view.style): 'simple' = die einfache Skizze mit Farbflächen (Vorgabe), 'hatch' = „Schraffur“ wie im
// Lehrbuch: Bodensignaturen über den aufgehellten Schichtfarben, Erdkamm an Gelände und Sohle, Beton mit 45°-Schraffur,
// Spundwand als kräftige Linie, Wasserbereich mit feinen Strichen, Druckflächen mit kräftigem Umriss und Schraffur
// senkrecht zur Wand, Formelzeichen kursiv. 'book' = „Lehrbuch“: dieselben Signaturen in Tinte auf weissem Papier,
// keine Flächenfarben, Serifenschrift; Farbe nur gedämpft für Erddruck, Erdwiderstand, Kohäsion und Bemessungswerte,
// Wasser blau. 'sepia' = „Sepia“: wie „Lehrbuch“, aber auf Elfenbein-Papier (Hintergrund der ganzen Skizze) in
// dunkelbrauner Tinte. 'accent' = „Tusche“: dieselben Signaturen, aber der Schnitt schwarzweiss (Boden auf Papier,
// kräftigere Signaturen und Linien, Auflast in Tinte, Beton hellgrau schraffiert); nur die Druckfiguren tragen ihre
// vollen Farben. Der Stil ändert nur, wie Flächen und Linien gezeichnet werden: Lage, Grösse, Zahlen und Koten bleiben
// gleich (in „Lehrbuch“ und „Sepia“ misst der Browser die Serifenschrift, Beschriftungen können sich darum um wenige
// Pixel anders setzen).
// Bodensignatur aus der Bodenklasse, ohne Klasse aus φ und c (angelehnt an DIN 4023, siehe soilKind):
//   c = 0:  φ < 32.5° Sand (Punkte) · 32.5° ≤ φ < 35° kiesiger Sand (Punkte mit Kreisen) · φ ≥ 35° Kies (Kreise)
//   c > 0:  φ < 20° Ton (waagrechte Striche) · 20° ≤ φ < 30° Silt (kurze Schrägstriche) · φ ≥ 30° sandiger Silt
//           (Schrägstriche mit Punkten)
//   Gleiche Bodenart wie die Schicht darüber: weiter gesetzt und gespiegelt, damit die Schichten unterscheidbar bleiben.
// Muster stehen in <defs> mit Farben als Attribut (Bild ohne CSS); ihre IDs („gbp-a…-<Inhalt>“, Lehrbuch „gbp-b…“,
// Sepia „gbp-c…“, Tusche „gbp-d…“) tragen Stil, Druck-Kennung und view.uid und sind je Inhalt eindeutig, auch bei
// mehreren Skizzen auf einer Seite.
// view.cover („Eigene Lösung prüfen“ offen): nur die Angaben, keine Druckflächen, Kräfte, Hebel oder Bemessungswerte.
import { L } from './i18n.js';
import { fixed, escapeHtml } from '../shared/format.js';
import { DIM_STYLE, dimSlash, dimLine as sharedDimLine, extLine as sharedExtLine } from '../shared/dimension.js';
import { fixedUp, fixedShort, sigmaCaseOf, sigmaDiffers } from './verdict.js';
import { soilClass } from './soil-classes.js';

// Helle Zeichenfarben (Attribute); die dunklen Gegenstücke stehen in css/figure.css
export const COLORS = {
  ink: '#1f2933', // Linien, Beschriftung
  muted: '#64748b', // Nebentexte, Hilfslinien
  paper: '#ffffff', // Saum der Schrift
  guide: '#cbd5e1', // Schichtgrenzen in der Druckfläche
  active: '#d0312d', // Erddruck, Ruhedruck
  passive: '#15803d', // Erdwiderstand
  water: '#1d6fb8', // Wasser, GWS
  cohesion: '#7c3aed', // Kohäsionsanteil
  load: '#b45309', // Auflasten
  result: '#0f766e', // Bemessungswerte (Länge, Ankerkraft, Gewichte, Sohldruck)
  concrete: '#cfd4db', // Wand und Fundament
  concreteLine: '#4b5563',
  pile: '#55606e', // Spundbohle
  rest: '#e8eaee', // Boden ohne Angabe
  layerLine: '#5c4708', // Gelände, Sohle, Schichtgrenzen
  layerInk: '#2b2206', // Schrift auf den Schichten
};
// Ersatzwerte der Schichtfarben, wenn die Variablen fehlen (Bild ohne CSS); gleich wie css/grundbauer.css
export const LAYER_HEX = ['#ecd9a0', '#cfa55c', '#ad7a42', '#c2bba2', '#9a9463', '#d09a78', '#85705b', '#dccbb6'];
export const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
// Serifenschrift von „Lehrbuch“ und „Sepia“: Times New Roman hat Tabellenziffern (Georgia nicht, Mediävalziffern);
// sonst die Serifenschrift des Geräts. Gilt auch fürs gespeicherte Bild (Word kennt Times New Roman).
const SERIF = "'Times New Roman', Times, 'Liberation Serif', 'Nimbus Roman', serif";
// Stile „Schraffur“, „Lehrbuch“, „Sepia“ und „Tusche“ in der Reihenfolge des Menüs: abweichende Farben (Attribute,
// hell) und Kennwerte. Die dunklen Gegenstücke stehen in css/figure.css.
//   key Kennung in den Muster-IDs, paper Boden auf Papier statt aufgehellter Schichtfarbe (soilOp Deckkraft der
//   Schichtfarbe), sig Farbe der Signaturen, sigOp/sigW Deckkraft und Strichstärke, dot Punktradius, tint Tönung der
//   Druckflächen unter der Schraffur, line Umriss der Druckflächen, gap/hatchW Abstand und Stärke der Linien,
//   waterTint Tönung des Wasserbereichs im Boden, plate Schild in Papierfarbe (Deckkraft) hinter den Beschriftungen mit Saum
//   und den Schichtbeschriftungen auch am Bildschirm: Auf dem Papiergrund von Lehrbuch, Sepia und Tusche verdeckt der
//   Saum die dunklen Signaturen nicht, sie liefen sonst durch die Schrift. font Schrift (sonst FONT), bg Papier
//   (colors.paper) als Hintergrund der ganzen Skizze
//   Unabhängig von plate: Kraft und Hebel einer Resultierenden („E_ah = …“, „z = …“) stehen in jedem Stil – auch in
//   „Schraffur“ und in der einfachen Skizze – auf einem gemeinsamen Schild, ebenso Zahlen, die auf einer schraffierten Druckfläche landen (onHatch).
// Linienhierarchie wie auf einem Bauplan (Wunsch des Nutzers, 19.12.2026): Geländelinie und geschnittene Umrisse kräftig,
// Druckflächen und sichtbare Kanten mittel, Masslinien, Hilfslinien und Schraffuren fein. In px der gezeichneten Skizze;
// am Handy (schmal) etwas schlanker, in den kleinen Skizzen des Lösungswegs × 0.7.
export const LINE_WEIGHTS = { ground: 2.8, cut: 2.3, edge: 1.5, dim: 0.8, ext: 0.6, hatch: 0.55 };
export const dimLine = (x1, y1, x2, y2, opts = {}) => sharedDimLine(x1, y1, x2, y2, { width: LINE_WEIGHTS.dim, ...opts });
export const extLine = (...at) => sharedExtLine(...at).replace('stroke-width="1"', `stroke-width="${LINE_WEIGHTS.ext}"`);

const STYLES = {
  hatch: {
    key: 'a', soilOp: 0.5, sig: '#5c4708', sigOp: 0.62, sigW: 0.75, dot: 0.8, tint: 0.07, line: 1.5, gap: 5, hatchW: 0.6, waterTint: 0.1,
    colors: { concrete: '#e4e7eb', rest: '#f1f2f4', pile: '#1f2933' },
  },
  // Lehrbuch: Tinte auf weissem Papier, Beton weiss schraffiert; Druckfiguren nur schraffiert in gedämpften Farben
  // (Erddruck ziegelrot, Erdwiderstand dunkelgrün, Kohäsion violettgrau, Bemessungswerte dunkelpetrol), Wasser blau
  book: {
    key: 'b', paper: true, plate: 1, font: SERIF, sig: '#1f2933', sigOp: 0.72, sigW: 0.75, dot: 0.8, tint: 0, line: 1.5, gap: 5, hatchW: 0.6, waterTint: 0,
    colors: { active: '#9a3a34', passive: '#2f6f4a', cohesion: '#5d4b8c', load: '#1f2933', result: '#285e63', concrete: '#ffffff', concreteLine: '#1f2933', pile: '#1f2933', rest: '#ffffff', layerLine: '#1f2933', layerInk: '#1f2933' },
  },
  // Sepia: wie Lehrbuch auf Elfenbein-Papier in dunkelbrauner Tinte, Druckfiguren und Wasser gedämpft
  sepia: {
    key: 'c', paper: true, plate: 1, font: SERIF, bg: true, sig: '#3b2a1a', sigOp: 0.72, sigW: 0.75, dot: 0.8, tint: 0, line: 1.5, gap: 5, hatchW: 0.6, waterTint: 0,
    colors: { ink: '#3b2a1a', muted: '#7a6650', paper: '#f6eedb', guide: '#cdbf9f', active: '#8f3b2e', passive: '#4d6b3a', water: '#3f6f94', cohesion: '#6b4f7a', load: '#3b2a1a', result: '#2f5d58', concrete: '#f6eedb', concreteLine: '#3b2a1a', pile: '#3b2a1a', rest: '#f6eedb', layerLine: '#3b2a1a', layerInk: '#3b2a1a' },
  },
  // Tusche: Schnitt in Tinte (#1f2933 wie COLORS.ink), Druckfiguren in den Farben der einfachen Skizze
  accent: {
    key: 'd', paper: true, plate: 1, sig: '#1f2933', sigOp: 0.85, sigW: 0.95, dot: 1, tint: 0.13, line: 1.8, gap: 6, hatchW: 0.7, waterTint: 0.08,
    colors: { load: '#1f2933', concrete: '#e2e5ea', concreteLine: '#1f2933', pile: '#1f2933', rest: '#ffffff', layerLine: '#1f2933', layerInk: '#1f2933' },
  },
};
export const FIGURE_STYLES = ['simple', ...Object.keys(STYLES)];
// Kennwerte der Stile für die Skizzen im Lösungsweg (js/solution-sketch.js) und die Schrift des Bilds (app.js), nur lesen
export const FIGURE_STYLE_DEFS = STYLES;
// Zustand des laufenden Zeichnens (drawFigure setzt und räumt auf): Palette, Schrift, kursive Formelzeichen
let PAL = COLORS;
let FONT_NOW = FONT; // Schrift der Skizze, mit ihr werden die Textbreiten gemessen
let ITALIC = false;
let PLATE = false; // Bild für den Ausdruck: Schild in Papierfarbe statt Saum (der Druck entfernt den Saum der Schrift)
let PLATE_OP = 0.92; // Deckkraft dieses Schilds
const italic = (text) => (ITALIC ? `<tspan font-style="italic">${text}</tspan>` : text);
// Formelzeichen vor „ =“ kursiv (Text ist schon maskiert): „1: γ = 19 · φ = 30°“, „q = 10 kN/m²“
const ital = (text) => (ITALIC ? String(text).replace(/(^|[\s·(])([A-Za-zαβγδφσ])(?= =)/g, (m, lead, ch) => lead + italic(ch)) : text);

// Bodensignatur aus den Kennwerten, angelehnt an DIN 4023 (Kies Kreise, Sand Punkte, Schluff/Silt Schrägstriche, Ton
// waagrechte Striche). Kohäsionslos (c = 0): φ ≥ 35° Kies, φ ≥ 32.5° kiesiger Sand, sonst Sand.
// Bindig (c > 0): φ < 20° Ton, φ < 30° Silt, sonst sandiger Silt.
// Mit gewählter Bodenklasse gilt deren Signatur (CL ohne Kohäsion ist Ton, nicht Sand).
export function soilKind(layer) {
  const soil = soilClass(layer && layer.soil);
  if (soil) return soil.kind;
  const phi = fin(layer && layer.phi) ? layer.phi : 30;
  if (layer && fin(layer.c) && layer.c > 0) return phi < 20 ? 'clay' : phi < 30 ? 'silt' : 'sandsilt';
  return phi >= 35 ? 'gravel' : phi >= 32.5 ? 'gsand' : 'sand';
}
// Schichten aus einem Rechenkern (Fundament, Böschung) mit der Bodenklasse aus dem Modell, für soilKind
export function withSoil(layers, model) {
  const soil = new Map((model && Array.isArray(model.layers) ? model.layers : []).filter((l) => l && l.soil).map((l) => [l.id, l.soil]));
  return soil.size ? layers.map((l) => (soil.has(l.id) ? { ...l, soil: soil.get(l.id) } : l)) : layers;
}
const DEG = Math.PI / 180;
const EPS = 1e-9;
// Plätze eines versetzten Randwerts, von seiner Stelle aus (dx von der Figur weg, dy nach unten), die nächsten zuerst
const LEADER_SPOTS = [10, 14, 19, 25, 32, 40, 50, 62, 76, 92].flatMap((dx) => [0, 3, 7, 11, 15, 20, 26, 33, 41, 50, 60]
  .flatMap((dy) => (dy ? [-dy, dy] : [0]).map((v) => [dx, v, dx * 0.6 + dy]))).sort((a, b) => a[2] - b[2]);

const r1 = (v) => Math.round(v * 10) / 10;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, fallback = 0) => (fin(v) ? v : fallback);
const esc = escapeHtml;

// ---------------------------------------------------------------- Zahlen und Text

// Eingabewert ohne überflüssige Nullen (γ = 21, φ = 32.5)
export function plainText(value) {
  if (!fin(value)) return '–';
  return String(Math.round(value * 1000) / 1000).replace('-', '−');
}

// Kote: ±0.00, −5.00, +0.50 (Tiefe z zählt nach unten)
export function levelText(z) {
  if (!fin(z)) return '–';
  const value = Math.round(-z * 100) / 100;
  if (Math.abs(value) < 0.005) return '±0.00';
  return `${value > 0 ? '+' : '−'}${fixed(Math.abs(value), 2)}`;
}

// Textbreite: im Browser gemessen, sonst je Zeichen geschätzt. Gemessene Breiten bleiben je Schrift und Text gespeichert:
// Die Beschriftung misst dieselben Texte oft hundertfach (Erddruck mit 30 Schichten: 149 ms je Taste allein hier,
// Leistungsprüfung 21.12.2026). Die Schriften der Skizzen sind Systemschriften, ihre Breite ändert sich nicht.
let measureContext = null;
const measured = new Map();
export function textWidth(content, size, weight) {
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
      const font = `${weight || 400} ${size}px ${FONT_NOW}`;
      const key = `${font}|${text}`;
      let width = measured.get(key);
      if (width === undefined) {
        if (measured.size >= 5000) measured.clear();
        measureContext.font = font;
        width = measureContext.measureText(text.replace(/\d/g, '0')).width; // gleich breite Ziffern wie im Bild (css: tabular-nums)
        measured.set(key, width);
      }
      return width;
    }
  }
  let w = 0;
  for (const ch of text) {
    if (/[0-9]/.test(ch)) w += 0.56;
    else if (/[.,:;'°· ]/.test(ch)) w += 0.3;
    else if (/[+=−\-–±]/.test(ch)) w += 0.6;
    else if (/[A-ZÄÖÜ]/.test(ch)) w += 0.66;
    else w += 0.54;
  }
  return w * size * (weight && weight >= 600 ? 1.05 : 1);
}

// Formelzeichen mit Index: E mit ah, danach normaler Text. plain liefert die Fassung für die Breitenschätzung.
function sym(base, sub, tail = '') {
  if (!sub) return { svg: italic(esc(base)) + esc(tail), plain: base + tail };
  return {
    svg: `${italic(esc(base))}<tspan dy="2.6" font-size="78%">${esc(sub)}</tspan><tspan dy="-2.6">${esc(tail) || '​'}</tspan>`,
    plain: base + sub + tail,
  };
}

// plate: false – kein eigenes Schild (mehrere Zeilen stehen auf einem gemeinsamen, siehe Kraftbeschriftung)
function textSvg(x, y, content, { size = 11.5, anchor = 'start', color = PAL.ink, cls = '', weight = 0, halo = false, rot = 0, plate: ownPlate = true } = {}) {
  const shield = halo && PLATE && !rot;
  const plate = shield && ownPlate;
  const saum = halo && !shield ? ` stroke="${PAL.paper}" stroke-width="3" paint-order="stroke" stroke-linejoin="round"` : '';
  let back = '';
  if (plate) {
    const plain = String(content).replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, 'x').replace(/\u200b/g, '');
    back = plateSvg(textBox(x, y, textWidth(plain, size, weight), size, anchor, 2), PLATE_OP);
  }
  const turn = rot ? ` transform="rotate(${rot} ${r1(x)} ${r1(y)})"` : '';
  return `${back}<text class="gb-t${cls ? ` ${cls}` : ''}${halo ? ' gb-halo' : ''}" x="${r1(x)}" y="${r1(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}"${weight ? ` font-weight="${weight}"` : ''}${saum}${turn}>${content}</text>`;
}

// Schild in Papierfarbe hinter einer Beschriftung
function plateSvg(box, opacity) {
  return `<rect class="gb-plate" x="${r1(box.x0)}" y="${r1(box.y0)}" width="${r1(box.x1 - box.x0)}" height="${r1(box.y1 - box.y0)}" rx="2.5" fill="${PAL.paper}" fill-opacity="${opacity}"/>`;
}

export function lineSvg(cls, x1, y1, x2, y2, color, { width = 1, dash = '', cap = '' } = {}) {
  return `<line class="${cls}" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}${cap ? ` stroke-linecap="${cap}"` : ''}/>`;
}

const pointsText = (points) => points.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ');

export function polySvg(cls, points, { fill = 'none', stroke = 'none', width = 1, opacity = null, dash = '', style = '' } = {}) {
  if (points.length < 3) return '';
  return `<polygon class="${cls}" points="${pointsText(points)}" fill="${fill}"${opacity !== null ? ` fill-opacity="${opacity}"` : ''} stroke="${stroke}"${stroke !== 'none' ? ` stroke-width="${width}" stroke-linejoin="round"` : ''}${dash ? ` stroke-dasharray="${dash}"` : ''}${style ? ` style="${style}"` : ''}/>`;
}

// Pfeil von (x1, y1) nach (x2, y2), Spitze am Ende
export function arrowSvg(cls, x1, y1, x2, y2, color, { width = 1.6, head = 7 } = {}) {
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
  return `<g class="${cls}"><line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(bx)}" y2="${r1(by)}" stroke="${color}" stroke-width="${width}"/>`
    + `<path d="M${r1(x2)},${r1(y2)}L${r1(bx + wx)},${r1(by + wy)}L${r1(bx - wx)},${r1(by - wy)}Z" fill="${color}"/></g>`;
}

// Vieleck an der Halbebene a·x + b·y + c ≥ 0 beschneiden (Sutherland–Hodgman)
function clipHalf(points, a, b, c) {
  const out = [];
  const side = (p) => a * p[0] + b * p[1] + c;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    const sp = side(p);
    const sq = side(q);
    if (sp >= 0) out.push(p);
    if ((sp >= 0) !== (sq >= 0) && Math.abs(sp - sq) > EPS) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

// Belegte Rechtecke: Beschriftungen nehmen den ersten freien Platz aus ihrer Kandidatenliste (Ausweichen nur lokal)
export function createPlacer(width, height) {
  const boxes = [];
  const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const inside = (box) => box.x0 >= 0 && box.y0 >= 0 && box.x1 <= width && box.y1 <= height;
  const free = (box) => inside(box) && !boxes.some((other) => hit(box, other));
  return {
    // Versuch mit Rückweg: mark() merkt den Stand, reset(stand) gibt alles später Belegte wieder frei
    mark: () => boxes.length,
    reset(count) {
      boxes.length = count;
    },
    add(x0, y0, x1, y1) {
      boxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) });
    },
    free,
    inside,
    // Ist die Senkrechte bei x zwischen y0 und y1 frei von belegten Rechtecken?
    clearVertical(x, y0, y1) {
      return !boxes.some((b) => x > b.x0 && x < b.x1 && Math.max(y0, y1) > b.y0 && Math.min(y0, y1) < b.y1);
    },
    // Ist die Strecke [x1, y1, x2, y2] (Hinweislinie) frei von belegten Rechtecken? Deren Luft (1 px) zählt nicht mit
    clearLine(seg) {
      const [xa, xb] = seg[0] < seg[2] ? [seg[0], seg[2]] : [seg[2], seg[0]];
      const [ya, yb] = seg[1] < seg[3] ? [seg[1], seg[3]] : [seg[3], seg[1]];
      return !boxes.some((b) => b.x0 + 1 < xb && b.x1 - 1 > xa && b.y0 + 1 < yb && b.y1 - 1 > ya
        && segmentHitsBox(seg, { x0: b.x0 + 1, y0: b.y0 + 1, x1: b.x1 - 1, y1: b.y1 - 1 }));
    },
    // überdeckte Fläche mit schon belegten Rechtecken (0 = frei)
    cost(box) {
      let sum = inside(box) ? 0 : 1e6;
      for (const other of boxes) {
        if (hit(box, other)) sum += (Math.min(box.x1, other.x1) - Math.max(box.x0, other.x0)) * (Math.min(box.y1, other.y1) - Math.max(box.y0, other.y0));
      }
      return sum;
    },
    // candidates: [{ box, … }]; liefert den ersten freien (und belegt ihn) oder null
    take(candidates) {
      for (const cand of candidates) {
        if (cand && free(cand.box)) {
          boxes.push(cand.box);
          return cand;
        }
      }
      return null;
    },
  };
}

// Schneidet die Strecke (x1, y1)–(x2, y2) das Rechteck? (Liang–Barsky)
export function segmentHitsBox(seg, box) {
  const [x1, y1, x2, y2] = seg;
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  for (const [p, q] of [[-dx, x1 - box.x0], [dx, box.x1 - x1], [-dy, y1 - box.y0], [dy, box.y1 - y1]]) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

// Rechteck einer Textzeile: x nach Anker, y = Grundlinie
export function textBox(x, y, w, size, anchor = 'start', pad = 1.5) {
  const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
  return { x0: x0 - pad, y0: y - size * 0.82 - pad, x1: x0 + w + pad, y1: y + size * 0.24 + pad };
}

// ---------------------------------------------------------------- Eingaben lesen

function readSide(side) {
  if (!side || !Array.isArray(side.parts)) return null;
  const parts = side.parts.filter((p) => p && fin(p.top) && fin(p.bottom) && p.bottom - p.top > EPS && fin(p.eTop) && fin(p.eBottom));
  if (!parts.length) return null;
  return { kind: side.kind, parts, E: side.E, z: side.z };
}

function readWater(water) {
  if (!water || !Array.isArray(water.parts)) return null;
  const parts = water.parts.filter((p) => p && fin(p.top) && fin(p.bottom) && p.bottom - p.top > EPS && fin(p.eTop) && fin(p.eBottom));
  if (!parts.length) return null;
  return { parts, E: water.E, z: water.z, gws: water.gws };
}

function readGeometry(wall) {
  const geo = wall && wall.geometry;
  if (!geo || !fin(geo.b) || !(geo.b > 0) || !fin(geo.D) || !(geo.D > 0)) return null;
  const okPoly = (poly, min) => Array.isArray(poly) && poly.length >= min && poly.every((p) => p && fin(p.x) && fin(p.y));
  if (!okPoly(geo.footing, 3) || !okPoly(geo.wall, 4)) return null;
  return geo;
}

// verwendete Ordinaten einer Teilschicht (netto bzw. Mindesterddruck), sonst brutto
const usedTop = (p) => (fin(p.pTop) ? p.pTop : p.eTop);
const usedBottom = (p) => (fin(p.pBottom) ? p.pBottom : p.eBottom);

// Schichtbänder einer Seite: [{ layer, nr, z0, z1 }] ab start; die unterste gilt bei „fortsetzen“ bis to
function bandsOf(layers, start, to, continueLast) {
  const bands = [];
  let z = start;
  layers.forEach((layer, index) => {
    let end = z + layer.h;
    if (index === layers.length - 1 && continueLast) end = Math.max(end, to);
    if (end > z) bands.push({ layer, nr: index + 1, z0: z, z1: Math.min(end, to) });
    z += layer.h;
  });
  return bands.filter((band) => band.z1 - band.z0 > EPS);
}

// ---------------------------------------------------------------- überlagerte Netto-Fläche

// Wert einer stückweise linearen Verteilung im offenen Intervall (za, zb) an der Stelle z; nur positive Ordinaten
function valueIn(parts, za, zb, z, top, bottom) {
  for (const p of parts) {
    if (p.top <= za + 1e-7 && p.bottom >= zb - 1e-7) {
      const t = (z - p.top) / (p.bottom - p.top);
      return Math.max(0, top(p) + (bottom(p) - top(p)) * t);
    }
  }
  return 0;
}

// Netto-Verlauf Erddruck + Wasser − Erdwiderstand: [{ z0, z1, v0, v1 }] mit gleichem Vorzeichen je Stück
export function netSegments(active, passive, water) {
  const lists = [
    { parts: active ? active.parts : [], sign: 1, top: usedTop, bottom: usedBottom },
    { parts: water ? water.parts : [], sign: 1, top: (p) => p.eTop, bottom: (p) => p.eBottom },
    { parts: passive ? passive.parts : [], sign: -1, top: usedTop, bottom: usedBottom },
  ];
  const cuts = new Set();
  for (const list of lists) {
    for (const p of list.parts) {
      cuts.add(p.top);
      cuts.add(p.bottom);
      const a = list.top(p);
      const b = list.bottom(p);
      if ((a < 0) !== (b < 0) && Math.abs(b - a) > EPS) cuts.add(p.top + ((p.bottom - p.top) * -a) / (b - a)); // Druckbeginn t0
    }
  }
  const zs = [...cuts].filter(fin).sort((a, b) => a - b).filter((z, i, all) => i === 0 || z - all[i - 1] > 1e-7);
  const out = [];
  for (let i = 0; i + 1 < zs.length; i++) {
    const za = zs[i];
    const zb = zs[i + 1];
    let v0 = 0;
    let v1 = 0;
    let any = false;
    for (const list of lists) {
      if (!list.parts.some((p) => p.top <= za + 1e-7 && p.bottom >= zb - 1e-7)) continue;
      any = true;
      v0 += list.sign * valueIn(list.parts, za, zb, za, list.top, list.bottom);
      v1 += list.sign * valueIn(list.parts, za, zb, zb, list.top, list.bottom);
    }
    if (!any) continue;
    if ((v0 > EPS && v1 < -EPS) || (v0 < -EPS && v1 > EPS)) {
      const zc = za + ((zb - za) * v0) / (v0 - v1); // Nulldurchgang: Belastungsnullpunkt
      out.push({ z0: za, z1: zc, v0, v1: 0 }, { z0: zc, z1: zb, v0: 0, v1 });
    } else {
      out.push({ z0: za, z1: zb, v0, v1 });
    }
  }
  return out;
}

// ---------------------------------------------------------------- Zeichnen

function build(rawModel, ep, extraIn, viewIn) {
  const model = rawModel && typeof rawModel === 'object' ? rawModel : {};
  const extra = extraIn && typeof extraIn === 'object' ? extraIn : {};
  const view = viewIn && typeof viewIn === 'object' ? viewIn : {};
  const width = Math.round(clamp(num(view.width, 700), 240, 2400));
  const decimals = clamp(Math.round(num(view.decimals, 2)), 0, 4);
  const cover = !!view.cover;
  const pressure = view.pressure === 'overlay' || view.pressure === 'cohesion' ? view.pressure : 'normal';
  const colorOf = typeof view.colorOf === 'function' ? view.colorOf : () => 1;
  const narrow = width < 520;
  const fs = narrow ? 11 : 11.5; // Beschriftung
  const fsS = 11; // Nebentexte
  const lw = narrow ? 0.86 : 1; // schmale Bilder: kräftige Linien etwas schlanker
  const fx = (v) => fixed(v, decimals).replace('-', '−');
  const fxUp = (v) => fixedUp(v, decimals).replace('-', '−');
  const S = STYLES[view.style] || null; // Stil „Schraffur“ bzw. „Tusche“ oder null (einfache Skizze)
  const tb = !!S;
  const COLORS = PAL; // Palette des Stils (drawFigure)
  // Muster: je Inhalt eine ID, Farben als Attribut
  const pats = new Map();
  const patId = (key) => `gbp-${S.key}${view.print ? 'p' : ''}${typeof view.uid === 'string' || typeof view.uid === 'number' ? String(view.uid).replace(/[^A-Za-z0-9_-]/g, '') : ''}-${key}`;
  const pattern = (key, w, h, body, transform = '') => {
    const id = patId(key);
    if (!pats.has(id)) pats.set(id, `<pattern id="${id}" width="${r1(w)}" height="${r1(h)}" patternUnits="userSpaceOnUse"${transform ? ` patternTransform="${transform}"` : ''}>${body}</pattern>`);
    return `url(#${id})`;
  };
  // Schraffur aus parallelen Linien: waagrecht (0), senkrecht (90) oder schräg (45)
  const lineHatch = (key, color, gap, sw, angle = 0, cls = 'gb-hatch') => pattern(key, gap, gap,
    `<line class="${cls}" x1="-1" y1="${r1(gap / 2)}" x2="${r1(gap + 1)}" y2="${r1(gap / 2)}" stroke="${color}" stroke-width="${sw}"/>`, angle ? `rotate(${angle})` : '');
  // Bodensignatur einer Schicht; variant 1 (gleiche Bodenart wie die Nachbarschicht): weiter gesetzt, Striche gespiegelt
  const soilPattern = (kind, variant) => {
    const f = variant ? 1.4 : 1;
    const op = S.sigOp;
    const dot = (t, x, y) => `<circle class="gb-sig-f" cx="${r1(x * t)}" cy="${r1(y * t)}" r="${S.dot}" fill="${S.sig}" fill-opacity="${op}"/>`;
    const ring = (t, x, y, r) => `<circle class="gb-sig-s" cx="${r1(x * t)}" cy="${r1(y * t)}" r="${r}" fill="none" stroke="${S.sig}" stroke-width="${S.sigW}" stroke-opacity="${op}"/>`;
    const dash = (x1, y1, x2, y2) => `<line class="gb-sig-s" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${S.sig}" stroke-width="${S.sigW}" stroke-opacity="${op}" stroke-linecap="round"/>`;
    const key = `${kind}${variant}`;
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
      // kurze Schrägstriche im Verband: Kachel in gedrehten Koordinaten (u längs des Strichs, v quer dazu)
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
  };
  // Druckfläche: einfach als Farbfläche, im Schraffur-Stil kräftiger Umriss mit Schraffur senkrecht zur Wand
  const areaSvg = (cls, points, color, role, opacity = 0.2, angle = 0) => {
    if (role !== 'result') points.forEach((p, i) => { const n = points[(i + 1) % points.length]; areaEdges.push([p[0], p[1], n[0], n[1]]); });
    if (!tb) return polySvg(`gb-res gb-area ${cls}`, points, { fill: color, opacity, stroke: color, width: role === 'result' ? 1.1 : 1.2 });
    hatchPolys.push(points);
    return (role === 'result' ? polySvg(`gb-res gb-area-paper ${cls}`, points, { fill: COLORS.paper }) : '')
      + (S.tint ? polySvg(`gb-res gb-area gb-tint ${cls}`, points, { fill: color, opacity: S.tint }) : '')
      + polySvg(`gb-res gb-hatched ${cls}`, points, { fill: lineHatch(`h${angle}-${role}`, color, S.gap, S.hatchW, angle), stroke: color, width: S.line });
  };
  // Kohäsionsstreifen: violette Schrägschraffur (im Schraffur-Stil auf Papier, damit sich die Schraffuren nicht kreuzen)
  const cohesionSvg = (x, yt, w, h) => {
    hatchPolys.push([[x, yt], [x + w, yt], [x + w, yt + h], [x, yt + h]]); // schraffiert auch in der einfachen Skizze
    areaEdges.push([x, yt, x + w, yt], [x + w, yt, x + w, yt + h], [x + w, yt + h, x, yt + h], [x, yt + h, x, yt]);
    return cohesionBox(x, yt, w, h);
  };
  const cohesionBox = (x, yt, w, h) => (tb
    ? `<rect class="gb-res gb-coh-paper" x="${r1(x)}" y="${r1(yt)}" width="${r1(w)}" height="${r1(h)}" fill="${COLORS.paper}"/>`
      + `<rect class="gb-res gb-area gb-area-cohesion" x="${r1(x)}" y="${r1(yt)}" width="${r1(w)}" height="${r1(h)}" fill="${lineHatch('coh', COLORS.cohesion, 6, 1.2, 45)}" stroke="${COLORS.cohesion}" stroke-width="1"/>`
    : `<rect class="gb-res gb-area gb-area-cohesion" x="${r1(x)}" y="${r1(yt)}" width="${r1(w)}" height="${r1(h)}" fill="url(#gbHatch)" stroke="${COLORS.cohesion}" stroke-width="0.9"/>`);
  // Beton: Fläche, im Schraffur-Stil mit 45°-Schraffur (Stahlbeton im Schnitt)
  const concreteSvg = (points) => (tb
    ? polySvg('gb-concrete', points, { fill: COLORS.concrete, stroke: COLORS.concreteLine, width: r1(LINE_WEIGHTS.cut * lw) })
      + polySvg('gb-concrete-hatch', points, { fill: lineHatch('beton', COLORS.concreteLine, 6.5, LINE_WEIGHTS.hatch, 45, 'gb-hatch-concrete') })
    : polySvg('gb-concrete', points, { fill: COLORS.concrete, stroke: COLORS.concreteLine, width: r1(LINE_WEIGHTS.cut * 0.8 * lw) }));
  // „Erdkamm“: kurze Schrägstriche in Dreiergruppen unter der Gelände- bzw. Sohlenlinie. Die Striche stehen 45° gegen
  // die Linie und drehen mit ihr (Böschung β, β_p, geneigte Sohle) – waagrecht wie bisher l-5.5,5.5
  // skip: so viel vom Anfang frei lassen (Winkelbogen β an der Wand)
  const combSvg = (x0, y0, x1, y1, skip = 0) => combPath(x0, y0, x1, y1, { start: Math.max(9, skip), step: narrow ? 24 : 28, gap: 4.5, tick: 5.5 });
  const combPath = (x0, y0, x1, y1, { start, step, gap, tick }) => {
    if (x1 < x0) [x0, y0, x1, y1] = [x1, y1, x0, y0];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (!(len > 16)) return '';
    const ux = (x1 - x0) / len;
    const uy = (y1 - y0) / len;
    const nx = -uy; // Normale ins Erdreich (unter der Linie)
    const ny = ux;
    const tx = r1(tick * (nx - ux));
    const ty = r1(tick * (ny - uy));
    let d = '';
    for (let g = start; g + 10 < len; g += step) {
      for (const o of [0, gap, 2 * gap]) {
        const px = x0 + ux * (g + o) + nx * 0.6;
        const py = y0 + uy * (g + o) + ny * 0.6;
        d += `M${r1(px)},${r1(py)}l${tx},${ty}`;
      }
    }
    return `<path class="gb-terrain gb-comb" d="${d}" fill="none" stroke="${COLORS.layerLine}" stroke-width="${S.sigW}" stroke-linecap="round"/>`;
  };

  const mode = ['earth', 'atRest', 'sheetPile', 'wall'].includes(model.mode) ? model.mode : 'earth';
  const layers = (Array.isArray(model.layers) ? model.layers : []).filter((l) => l && fin(l.h) && l.h > 0);
  const actLayers = layers.filter((l) => l.side !== 'passive');
  const pasLayers = mode === 'atRest' ? [] : layers.filter((l) => l.side === 'passive');
  const sheetIn = mode === 'sheetPile' && model.sheetPile && typeof model.sheetPile === 'object' ? model.sheetPile : null;
  const sheetRaw = mode === 'sheetPile' && extra.sheetPile && typeof extra.sheetPile === 'object' ? extra.sheetPile : null;
  // gilt mit der massgebenden Tiefe ein anderer Grundwasserfall, zeigt die Skizze Tiefe, Länge und Ankerkraft nach dem
  // Übernehmen wie die Kopfzeile; ohne Tabelle (eigene Beiwerte) keine, denn die gerechneten gehören zum falschen Fall
  const sheet = sheetRaw && sheetRaw.caseOutdated
    ? { ...sheetRaw, ...(sheetRaw.adopted ? { Tgov: sheetRaw.adopted.Tgov, length: sheetRaw.adopted.length, A: sheetRaw.adopted.A } : { Tgov: null, length: null, A: null }) }
    : sheetRaw;
  const wallRes = mode === 'wall' && extra.wall && typeof extra.wall === 'object' ? extra.wall : null;
  const geo = mode === 'wall' ? readGeometry(wallRes) : null;

  // ohne gültige Höhe zeigt das Bild 1 m als Platzhalter – dann ohne Zahl und ohne Kote (Feld und Meldung sagen, was fehlt)
  const validH = fin(model.H) && model.H > 0;
  const H = validH ? model.H : 1;
  let T = 0;
  if (mode === 'wall') T = geo ? Math.max(0, geo.D - H) : Math.max(0, num(ep && ep.T, 0));
  else if (mode !== 'atRest') T = Math.max(0, num(model.T, 0));
  const u = sheetIn ? Math.max(0, num(sheetIn.u, 0)) : 0;
  const q = Math.max(0, num(model.q, 0));
  const pSole = mode === 'atRest' ? 0 : Math.max(0, num(model.pSole, 0));
  const gws = fin(model.gws) ? model.gws : null;
  // Spundwand: Die Bohle steht immer lotrecht mit gleicher Dicke – α und α_p ≠ 0 sind dort ein Eingabefehler (Meldung
  // der Bemessung) und werden nicht als Keil gezeichnet
  const alpha = mode === 'sheetPile' || mode === 'atRest' ? 0 : clamp(num(model.alpha, 0), -60, 60);
  const beta = mode === 'atRest' ? 0 : clamp(num(model.beta, 0), -60, 60);
  const alphaP = mode === 'wall' || mode === 'atRest' || mode === 'sheetPile' ? 0 : clamp(num(model.alphaP, 0), -60, 60);
  const betaP = mode === 'atRest' ? 0 : clamp(num(model.betaP, 0), -60, 60);
  const tanA = Math.tan(alpha * DEG);
  const tanB = Math.tan(beta * DEG);
  const zFoot = geo ? geo.D : H + T;

  // Ergebnisse
  // Fehlt einer Schicht der Beiwert (K nicht definiert), wäre die Gesamtkraft nur die der übrigen: kein Pfeil, keine Zahl
  const whole = (side, kind) => (side && (Array.isArray(ep.errors) ? ep.errors : []).some((e) => e && e.code === 'epKUndefined' && e.params && e.params.side === kind) ? { ...side, E: NaN } : side);
  const active = ep ? whole(readSide(mode === 'atRest' ? ep.atRest : ep.active) || readSide(ep.atRest), 'active') : null;
  const passive = ep && mode !== 'atRest' ? whole(readSide(ep.passive), 'passive') : null;
  const water = ep ? readWater(ep.water) : null;
  const showPressure = !cover && !!(active || passive || water);

  // Spundwand: massgebende Tiefe und Länge (Bemessungswerte)
  let sheetGov = null;
  if (sheet && !cover && fin(sheet.Tgov) && sheet.Tgov >= 0 && fin(sheet.length) && H + sheet.Tgov <= 3 * (H + T) + 3) {
    sheetGov = { T: sheet.Tgov, L: sheet.length, by: sheet.TgovBy };
  }
  // Stützmauer mit geneigter Sohle oder Schubnocke: der tiefste Punkt liegt unter der Spornspitze (geo.y.low < 0)
  const zLow = geo ? geo.D + Math.max(0, -num(geo.y && geo.y.low, 0)) : 0;
  const zCalc = Math.max(zFoot, zLow, sheetGov ? H + sheetGov.T : 0);

  // ------------------------------------------------------------ Massstab und Breiten
  // view.height (App: freie Fensterhöhe): auf grossen Bildschirmen darf die Skizze höher werden als 500 px
  const room = !view.print && num(view.height, 0) > 500 ? num(view.height, 0) : 500;
  const heightTarget = view.print ? 430 : Math.min(clamp(width * 0.58, 250, room), Math.max(250, num(view.heightLimit, Infinity)));
  const grow = Math.max(1, heightTarget / 500);
  // höchstens 130 px/m (mit mehr Höhe entsprechend mehr); eine sehr niedrige Wand (H = 0.5 m) bekommt trotzdem genug
  // Höhe für Fläche, Kraft und Hebelarm
  let scale = Math.min(heightTarget / zCalc, grow * Math.max(130, (showPressure ? 150 : 90) / zCalc));
  const padL = narrow ? 4 : 8;
  const padR = narrow ? 6 : 10;
  // Handy mit Bemessungswerten: nur die grüne Kette (L_Profil · T_massg) – die graue hätte dort keine Zahlen, die Koten
  // stehen daneben
  const chains = sheetGov ? (narrow ? 1 : 2) : narrow ? 0 : T > 0 || u > 0 ? 2 : 1;
  const dimW = 24 * chains + 4;

  // Koten: Tiefe und Rang (0 = immer, 1 = Schichtgrenzen)
  const levels = [{ z: 0, rank: 0 }, ...(validH ? [{ z: H, rank: 0 }] : [])];
  if (validH && zFoot - H > 1e-6) levels.push({ z: zFoot, rank: 0 });
  if (u > 1e-6) levels.push({ z: -u, rank: 0 });
  {
    let z = 0;
    for (const layer of actLayers.slice(0, -1)) {
      z += layer.h;
      if (z < zFoot - 1e-6) levels.push({ z, rank: 1 });
    }
    z = H;
    for (const layer of pasLayers.slice(0, -1)) {
      z += layer.h;
      if (z < zFoot - 1e-6) levels.push({ z, rank: 1 });
    }
  }
  const levelList = levels.filter((item, i) => levels.findIndex((other) => Math.abs(other.z - item.z) < 1e-6) === i).sort((a, b) => a.rank - b.rank || a.z - b.z);
  const levelTextW = Math.max(...levelList.map((item) => textWidth(levelText(item.z), fsS)));
  const laneW = levelTextW + 20;
  const LEVEL_GAP = fsS + 4.5; // Mindestabstand zweier Koten in einer Spur
  const assignLanes = (s, maxLanes) => {
    const used = [];
    for (const item of levelList) {
      item.lane = -1;
      for (let lane = 0; lane < maxLanes; lane++) {
        if (!used.some((other) => other.lane === lane && Math.abs(other.z - item.z) * s < LEVEL_GAP)) {
          item.lane = lane;
          break;
        }
      }
      if (item.lane >= 0) used.push(item);
    }
    return used.reduce((max, item) => Math.max(max, item.lane + 1), 1);
  };
  const lanes = assignLanes(scale, 2);
  const kotW = lanes * laneW + 4;
  // Luft bzw. passiver Boden links der Wand; mit eigenen passiven Schichten breiter (Platz für die Beschriftung, auch bei α_p)
  const pasOwn = pasLayers.length > 0 && !narrow && mode !== 'wall';
  const pasW = narrow && !(zFoot - H > 1e-6) && !(pSole > 0) ? 22
    : pasOwn ? clamp(width * 0.15, 96, 165) + Math.min(70, Math.abs(Math.tan(alphaP * DEG)) * T * scale) : clamp(width * 0.1, mode === 'wall' && !narrow ? 60 : 40, 110);
  const xLeftSoil = padL + dimW + kotW;
  const gapD = narrow ? 8 : 18; // Schnitt – Druckflächen
  const minDiagram = showPressure ? (narrow ? 150 : clamp(width * 0.32, 220, 420)) : 0;
  const tW = mode === 'sheetPile' ? 6 : narrow ? 10 : 14; // Dicke der einfachen Wand

  let xO = xLeftSoil + pasW; // Stützmauer: linke Fundamentkante; sonst Luftseite der Wand
  let xB0; // Erdseite der Wand auf Höhe ±0.00
  let xSecR; // rechter Rand des Geländeschnitts
  let stacked = false; // Druckflächen unter dem Schnitt statt daneben
  if (geo) {
    // Boden hinter dem Fersenende: breit genug für die Beschriftung der Schicht neben der Platte („φ = 32.5°“)
    const tail = narrow ? (width >= 360 ? 58 : 24) : clamp(width * 0.07, 40, 90);
    const roomAll = width - padR - xO - tail;
    const room = roomAll - (showPressure ? gapD + minDiagram : 0);
    // Die Mauer ist massstäblich und braucht Breite: Würde sie neben den Druckflächen zu klein, kommen diese darunter
    stacked = showPressure && room / geo.b < 0.5 * Math.min(scale, roomAll / geo.b);
    scale = Math.min(scale, Math.max(8, (stacked ? roomAll : room) / geo.b));
    xB0 = xO + num(geo.terrainAtWall && geo.terrainAtWall.right && geo.terrainAtWall.right.x, geo.x && geo.x.wallR) * scale;
    xSecR = showPressure && !stacked ? xO + geo.b * scale + tail : width - padR;
    if (!fin(xB0)) xB0 = xO + geo.b * 0.3 * scale;
  } else {
    if (Math.abs(tanA) > 1e-6) scale = Math.min(scale, (width * 0.2) / (Math.abs(tanA) * (zFoot + u)));
    const lean = Math.abs(tanA) * (zFoot + u) * scale;
    xB0 = xO + tW + (tanA > 0 ? tanA * zFoot * scale : -tanA * u * scale);
    const rightMost = xB0 + (tanA < 0 ? -tanA * zFoot * scale : tanA * u * scale);
    const rest = width - padR - rightMost;
    const xBeside = rightMost + clamp((rest - gapD) * 0.36, narrow ? 64 : 110, Math.max(narrow ? 64 : 110, Math.min(240, rest - gapD - minDiagram)));
    // schmal: Neben dem Schnitt blieben von den Flächen nur Striche → darunter stellen wie bei der Stützmauer. Das gilt
    // auch ohne Passivseite, wenn Koten in zwei Spuren (viele Schichten) oder die Wasserfläche den Platz aufbrauchen:
    // Mit 12 Schichten war der Erddruck bei 375 px sonst 3–8 px breit (Prüfrunde 19.12.2026)
    const valueW = textWidth(fx(88.88), fsS) + 8;
    const areaW = width - padR - xBeside - gapD - valueW - 4 - (water && active ? valueW + 6 : 0);
    stacked = showPressure && narrow && (!!passive || mode === 'sheetPile' || areaW < 40);
    xSecR = stacked ? Math.min(width - padR, rightMost + 190) : showPressure ? xBeside : width - padR;
    if (!(lean >= 0)) xO = xLeftSoil + pasW;
  }
  assignLanes(scale, lanes); // der Massstab kann kleiner geworden sein: Spuren neu verteilen, Überzählige entfallen

  // ------------------------------------------------------------ Höhen
  const secW = xSecR - xB0;
  const rise = tanB > 0 ? Math.min(tanB * secW, heightTarget * 0.3) : 0; // Geländeanstieg im Schnitt
  const qRoom = q > 0 ? 24 + fs + 6 : 0;
  const crownPx = geo ? Math.max(0, num(geo.y && geo.y.wallTop, geo.D) - geo.D) * scale : u * scale;
  const headRoom = showPressure && !stacked ? fs + 12 : 8;
  const top = Math.round(10 + Math.max(rise + qRoom, crownPx + 6, headRoom, Math.abs(beta) > 0.01 ? 16 : 0));
  const y = (z) => top + z * scale;
  const yFoot = y(zFoot);
  const yShow = y(zCalc) + 14; // Boden reicht etwas unter die Berechnungsunterkante
  // Fusszeile (Einheiten). Handy: Die Kräfte stehen dort ohne Einheit an den Pfeilen – die Fusszeile nennt sie, auf dem
  // schmalsten Bild auf zwei Zeilen (Prüfrunde 26-12: mit 11 px passte sie nicht mehr auf eine)
  const footLines = (() => {
    const room = width - padL - padR;
    const fits = (t, k) => textWidth(t, fsS) * k < room;
    const note = showPressure
      ? L('γ in kN/m³ · c und Drücke in kN/m² · Koten und Masse in m', 'γ in kN/m³ · c and pressures in kN/m² · levels and dimensions in m')
      : L('γ in kN/m³ · c in kN/m² · Koten und Masse in m', 'γ in kN/m³ · c in kN/m² · levels and dimensions in m');
    const soil = L('γ in kN/m³ · c in kN/m²', 'γ in kN/m³ · c in kN/m²');
    const metres = L('Masse in m', 'lengths in m');
    const forces = L('Kräfte in kN/m', 'forces in kN/m');
    // Anker sind immer gleich lang gezeichnet: Ihre Länge ist nicht bemessen
    const tie = sheetIn && sheetIn.anchored ? L('Anker schematisch', 'anchors schematic') : '';
    const withTie = (lines) => {
      if (!tie) return lines;
      const last = `${tie} · ${lines[lines.length - 1]}`;
      return fits(last, 1.08) ? [...lines.slice(0, -1), last] : [...lines, tie];
    };
    if (!narrow && fits(note, 1.12)) return withTie([note]);
    if (!(narrow && showPressure)) return withTie([`${soil} · ${metres}`]);
    const one = `${soil} · ${forces} · ${metres}`;
    return withTie(fits(one, 1.08) ? [one] : [soil, `${forces} · ${metres}`]);
  })();
  const footRoom = 16 + footLines.length * (fsS + 3) + 5;
  // Sohldruck: mit veränderlicher Auflast der Fall mit dem grössten Druck (wie σ_max in der Ergebniskarte)
  const spTop = wallRes && wallRes.soilPressure && wallRes.soilPressure.valid && !cover ? wallRes.soilPressure : null;
  const sp = spTop && sigmaCaseOf(spTop);
  // Masskette der Sohle: b_L | b_W | b_R, darunter die Gesamtbreite. Ein Teilmass ohne Platz für seine Zahl steht in einer
  // eigenen Reihe unter der Kette; die Gesamtbreite rückt dann um diese Reihe tiefer
  const dimXs = geo ? [0, num(geo.x && geo.x.wallL, 0), num(geo.x && geo.x.wallR, 0), geo.b].filter((v, i, all) => i === 0 || v - all[i - 1] > 1e-6) : [];
  const dimFits = (a, b) => (b - a) * scale > textWidth(fixed(b - a, 2), fsS) + 4;
  const dimTotal = dimXs.length > 2;
  const dimTotalDrop = 24 + (dimXs.some((v, i) => i > 0 && !dimFits(dimXs[i - 1], v)) ? 15 : 0);
  const sectionBottom = yShow + (geo ? (sp ? 44 : 14) + 26 + fsS + 4 + (dimTotal ? dimTotalDrop : narrow ? 0 : 24) : 0);
  // Druckflächen unter dem Schnitt: von der höchsten Ordinate (Stützmauer mit steigendem Gelände: Ebene durch das
  // Fersenende beginnt über ±0.00) bis zur tiefsten (nicht bis zur erforderlichen Einbindetiefe)
  const diagramParts = [active, passive, water].filter(Boolean).flatMap((side) => side.parts);
  const zDiagramTop = Math.min(0, ...diagramParts.map((p) => p.top));
  const zDiagram = Math.max(zFoot, ...diagramParts.map((p) => p.bottom));
  // Unter dem Schnitt haben sie eigene Tiefenangaben und dürfen höher werden als er: Vier passive Schichten auf 80 px
  // hätten sonst nur für jeden zweiten Randwert Platz (Zeile 13 px, dazu die Kraft)
  const zoom = stacked ? clamp(Math.max(1, ...[active, passive, water].filter(Boolean).map((side) => {
    const jump = (p, i) => p.eTop > 0.01 && (i === 0 || Math.abs(side.parts[i - 1].eBottom - p.eTop) > 0.01); // eigener Wert oben
    const rows = side.parts.length + side.parts.filter(jump).length;
    const all = rows < 4 ? 1 : (rows * 13 + 30) / ((side.parts[side.parts.length - 1].bottom - side.parts[0].top) * scale);
    // dünnste Schicht mit zwei Werten: ein wenig höher, wenn beide damit nebeneinander Platz finden
    const thin = Math.max(1, ...side.parts.filter(jump).map((p) => 28 / ((p.bottom - p.top) * scale)));
    return Math.max(all, thin <= 1.25 ? thin : 1);
  })), 1, 1.7) : 1;
  const yD = (z) => (stacked ? sectionBottom + fs + 22 + (z - zDiagramTop) * scale * zoom : y(z));
  const height = Math.round((stacked ? yD(zDiagram) + 16 : sectionBottom) + footRoom);
  const yTopClip = 2;

  const placer = createPlacer(width, height);
  // Fusszeile (Einheiten): belegt ihren Platz, damit keine Beschriftung darauf fällt
  const footBox = { x0: width - padR - Math.max(...footLines.map((t) => textWidth(t, fsS))) - 14, y0: height - 7 - footLines.length * (fsS + 3) };
  placer.add(footBox.x0, footBox.y0, width, height);
  const areaEdges = []; // Umrisse der Druckflächen: Beschriftungen sollen sie nicht kreuzen
  // Schraffierte Flächen (Stile mit Schraffur): Eine Beschriftung darauf bekommt ein Schild in Papierfarbe – der Saum
  // deckt nur die Buchstaben, die Schraffurlinien liefen sonst durch die Lücken („W = −100.00“)
  const hatchPolys = [];
  const onHatch = (box) => hatchPolys.some((poly) => {
    if (poly.some((p, i) => { const n = poly[(i + 1) % poly.length]; return segmentHitsBox([p[0], p[1], n[0], n[1]], box); })) return true;
    const cx = (box.x0 + box.x1) / 2;
    const cy = (box.y0 + box.y1) / 2;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if ((yi > cy) !== (yj > cy) && cx < xi + ((xj - xi) * (cy - yi)) / (yj - yi)) inside = !inside;
    }
    return inside;
  });
  const under = []; // Boden
  const mid = []; // Bauteile, Linien
  const over = []; // Beschriftung
  const res = []; // Ergebnisse (Druckflächen, Kräfte)

  // Erdseite der Wand in der Tiefe z (px) und Gelände an der Stelle x
  const xBack = (z) => xB0 - tanA * z * scale;
  const yTerrain = (x) => y(0) - tanB * (x - xB0);
  const layerStyle = (id) => {
    const n = clamp(Math.round(num(colorOf(id), 1)), 1, 8);
    return { fill: LAYER_HEX[n - 1], style: `fill:var(--gb-layer-${n}, ${LAYER_HEX[n - 1]})` };
  };
  // Signatur je Schicht: gleiche Bodenart wie die Schicht darüber → andere Variante
  const sigOf = new Map();
  if (tb) {
    for (const list of [actLayers, pasLayers]) {
      let prev = null;
      for (const layer of list) {
        const kind = soilKind(layer);
        const variant = prev && prev.kind === kind ? 1 - prev.variant : 0;
        prev = { kind, variant };
        sigOf.set(layer.id, prev);
      }
    }
  }
  const soilPolys = []; // Schraffur-Stil: Flächen für den Wasserbereich
  const soilEdges = []; // Schraffur-Stil: Schichtgrenzen als Linien
  const soilOutlines = []; // einfache Skizze: Umrisse der am Wandfuss geteilten Flächen (über allen Flächen)
  // Einfache Skizze: Die Bodenflächen sind am Wandfuss geteilt (über dem Fuss endet der Boden an der Wand, darunter läuft
  // er durch). Diese Teilungen sind keine Schichtgrenzen – ihr Umriss entfällt: die Waagrechte auf Höhe Wandfuss, wenn
  // die Schicht darüber und darunter dieselbe ist, und die Senkrechte unter dem Fuss, wenn links derselbe Boden liegt.
  const seamX = xBack(zFoot) - tW;
  const seamBelow = !geo && mode !== 'atRest' && !pasLayers.length && !!(model.passiveFromActive || passive || mode === 'sheetPile');
  const isSeam = (p, n, zRange) => !geo && !!zRange && (
    (Math.abs(p[1] - yFoot) < 0.3 && Math.abs(n[1] - yFoot) < 0.3 && zRange[0] < zFoot - 1e-6 && zRange[1] > zFoot + 1e-6)
    || (seamBelow && Math.abs(p[0] - seamX) < 0.3 && Math.abs(n[0] - seamX) < 0.3 && Math.min(p[1], n[1]) > yFoot - 0.3));
  // Umriss einer Bodenfläche ohne die Nähte (null: keine Naht, die Fläche trägt ihren Umriss selbst). Die geteilten
  // Flächen werden ohne Kantenglättung gefüllt (shape-rendering), sonst bliebe an der gemeinsamen Kante eine Haarlinie.
  const openOutline = (points, zRange) => {
    const keep = points.map((p, i) => !isSeam(p, points[(i + 1) % points.length], zRange));
    if (keep.every(Boolean)) return null;
    return points.map((p, i) => { const n = points[(i + 1) % points.length]; return keep[i] ? `M${r1(p[0])},${r1(p[1])}L${r1(n[0])},${r1(n[1])}` : ''; }).join('');
  };
  // Füllung einer Schicht (Boden im Schnitt und Farbfeld der Schichtliste): im Schraffur-Stil Tönung bzw. Papier mit Signatur
  const soilFill = (points, layer) => {
    const st = layerStyle(layer.id);
    if (!tb) return [polySvg('gb-layer-fill', points, { fill: st.fill, style: st.style })];
    const sig = sigOf.get(layer.id) || { kind: soilKind(layer), variant: 0 };
    return [
      S.paper ? polySvg('gb-soil-paper', points, { fill: COLORS.paper }) : polySvg('gb-soil-tint', points, { fill: st.fill, opacity: S.soilOp, style: st.style }),
      polySvg('gb-soil-sig', points, { fill: soilPattern(sig.kind, sig.variant) }),
    ];
  };
  const soil = (points, layer, side = 'a', zEdge = null, zRange = null) => {
    if (points.length < 3) return;
    // Fläche ohne Höhe (T = 0: über der Sohle liegt links kein Boden)
    if (Math.max(...points.map((p) => p[1])) - Math.min(...points.map((p) => p[1])) < 0.05) return;
    if (tb) {
      if (layer) under.push(...soilFill(points, layer));
      else under.push(polySvg('gb-soil-rest', points, { fill: COLORS.rest }));
      soilPolys.push({ points, side });
      if (fin(zEdge)) {
        const ye = y(zEdge);
        points.forEach((p, i) => {
          const n = points[(i + 1) % points.length];
          if (Math.abs(p[1] - ye) < 0.3 && Math.abs(n[1] - ye) < 0.3 && Math.abs(p[0] - n[0]) > 1) soilEdges.push(lineSvg('gb-soil-edge', p[0], ye, n[0], ye, COLORS.layerLine, { width: 0.8 }));
        });
      }
      return;
    }
    const open = openOutline(points, zRange);
    if (layer) {
      const st = layerStyle(layer.id);
      if (open === null) under.push(polySvg('gb-layer', points, { fill: st.fill, stroke: COLORS.layerLine, width: 0.7, style: `${st.style};stroke-opacity:0.4` }));
      else {
        under.push(polySvg('gb-layer gb-layer-open', points, { fill: st.fill, style: `${st.style};shape-rendering:crispEdges` }));
        if (open) soilOutlines.push(`<path class="gb-layer-edge" d="${open}" fill="none" stroke="${COLORS.layerLine}" stroke-width="0.7" stroke-opacity="0.4" stroke-linecap="round"/>`);
      }
    } else if (open === null) {
      under.push(polySvg('gb-plain', points, { fill: COLORS.rest, stroke: COLORS.guide, width: 0.7 }));
    } else {
      under.push(polySvg('gb-plain gb-plain-open', points, { fill: COLORS.rest, style: 'shape-rendering:crispEdges' }));
      if (open) soilOutlines.push(`<path class="gb-plain-edge" d="${open}" fill="none" stroke="${COLORS.guide}" stroke-width="0.7" stroke-linecap="round"/>`);
    }
  };

  // ------------------------------------------------------------ Boden aktiv (rechts der Wand)
  const actBands = bandsOf(actLayers, 0, (yShow - top) / scale, model.continueLast !== false);
  const actEnd = actBands.length ? actBands[actBands.length - 1].z1 : 0;
  const zShow = (yShow - top) / scale;
  const footTopZ = geo ? geo.D - num(geo.hFM, 0) : null; // OK Fundament (Mitte)
  // Bereich rechts der Wand zwischen zwei Tiefen: unter dem Gelände, rechts der Erdseite
  const activeRegion = (z0, z1, first) => {
    const out = [];
    const piece = (za, zb, left, clipFace) => {
      if (zb - za < EPS) return;
      let poly = [[left, first && za <= 0 ? yTopClip : y(za)], [xSecR, first && za <= 0 ? yTopClip : y(za)], [xSecR, y(zb)], [left, y(zb)]];
      poly = clipHalf(poly, tanB, 1, -(y(0) + tanB * xB0)); // unter der Geländelinie
      if (clipFace) poly = clipHalf(poly, 1, tanA, -(xB0 + tanA * y(0))); // rechts der Erdseite
      if (poly.length >= 3) out.push(poly);
    };
    if (geo) {
      const xHeelL = xO + num(geo.x && geo.x.wallR, 0) * scale;
      piece(z0, Math.min(z1, footTopZ), Math.min(xO, xB0 - 400), true);
      piece(Math.max(z0, footTopZ), Math.min(z1, geo.D), xHeelL, false);
      piece(Math.max(z0, geo.D), z1, xO, false);
    } else {
      piece(z0, Math.min(z1, zFoot), Math.min(xO, xB0) - 400, true);
      piece(Math.max(z0, zFoot), z1, xBack(zFoot) - tW, false); // unter dem Wandfuss durchgehend
    }
    return out;
  };
  actBands.forEach((band, index) => {
    for (const poly of activeRegion(index === 0 ? Math.min(band.z0, -1e6) : band.z0, band.z1, index === 0)) soil(poly, band.layer, 'a', band.z1 < zShow - 1e-6 ? band.z1 : null, [index === 0 ? -1e6 : band.z0, band.z1]);
  });
  if (actEnd < zShow - 1e-6) for (const poly of activeRegion(actBands.length ? actEnd : -1e6, zShow, !actBands.length)) soil(poly, null, 'a', null, [actBands.length ? actEnd : -1e6, zShow]);

  // ------------------------------------------------------------ Boden passiv (links der Wand, unter der Sohle)
  const tanBP = Math.tan(betaP * DEG);
  const tanAP = Math.tan(alphaP * DEG);
  // Luftseite der Wand: auf Sohlenhöhe und darunter
  let leftEdgeAt; // linke Bauteilkante in der Tiefe z
  let faceEdgeAt = null; // nur die Wandvorderseite (Boden über dem Sporn reicht bis zu ihr, nicht bis zur Fundamentkante)
  if (geo) {
    // Kante mit Toleranz treffen: z kommt als D − h zurück (6.0 − 4.9 = 1.0999999999999996 statt 1.1) – ohne sie fand
    // die Suche genau auf OK Fundament keine Wandkante, fiel auf x = 0 (Spornspitze) und liess einen weissen Keil
    const edgeOf = (polys) => (z) => {
      const ym = geo.D - z;
      let best = Infinity;
      for (const poly of polys) {
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          if (Math.min(a.y, b.y) > ym + 1e-7 || Math.max(a.y, b.y) < ym - 1e-7) continue;
          const x = Math.abs(b.y - a.y) < 1e-9 ? Math.min(a.x, b.x) : a.x + ((b.x - a.x) * (ym - a.y)) / (b.y - a.y);
          if (x < best) best = x;
        }
      }
      return xO + (fin(best) ? best : 0) * scale;
    };
    leftEdgeAt = edgeOf([geo.footing, geo.wall]);
    faceEdgeAt = edgeOf([geo.wall]);
  } else {
    const xFrontH = xBack(Math.min(H, zFoot)) - tW;
    leftEdgeAt = (z) => (z <= H ? xBack(z) - tW : xFrontH + tanAP * (z - H) * scale);
  }
  const xFrontSole = leftEdgeAt(H);
  const ySole = (x) => y(H) - tanBP * (xFrontSole - x); // Sohle fällt mit β_p < 0 von der Wand weg
  const hasLeftGround = mode !== 'atRest';
  let pasBands = [];
  if (hasLeftGround) {
    if (pasLayers.length) pasBands = bandsOf(pasLayers, H, zShow, model.continueLast !== false);
    else if (model.passiveFromActive || passive || mode === 'sheetPile') pasBands = actBands.filter((band) => band.z1 > H).map((band) => ({ ...band, z0: Math.max(band.z0, H) }));
    const region = (z0, z1, firstBand) => {
      const out = [];
      const piece = (za, zb, right, clipFace) => {
        if (zb - za < EPS) return;
        const yTop = firstBand && za <= H + 1e-9 ? yTopClip : y(za);
        let poly = [[xLeftSoil, yTop], [right, yTop], [right, y(zb)], [xLeftSoil, y(zb)]];
        poly = clipHalf(poly, -tanBP, 1, -(y(H) - tanBP * xFrontSole)); // unter der Sohlenlinie
        if (clipFace) {
          const zs = Math.max(za, H); // über der Sohle liegt kein passiver Boden: Kante ab der Sohle messen
          // Mauer: bis OK Fundament ist die Wandvorderseite die Kante – leftEdgeAt(zb) läge dort schon auf der
          // Spornspitze, die Schräge zu ihr liess über dem Sporn einen leeren Keil (Anzug der Wand)
          const edge = faceEdgeAt || leftEdgeAt;
          const xa = edge(zs);
          const xb = edge(zb);
          const slope = (xb - xa) / Math.max(1e-6, y(zb) - y(zs)); // linke Wandkante zwischen Sohle und zb
          poly = clipHalf(poly, -1, slope, xa - slope * y(zs));
        }
        if (poly.length >= 3) out.push(poly);
      };
      if (geo) {
        const split = Math.max(H, Math.min(footTopZ, geo.D));
        piece(z0, Math.min(z1, split), xO + geo.b * scale, true);
        piece(Math.max(z0, split), Math.min(z1, geo.D), xO + num(geo.x && geo.x.wallL, 0) * scale + 1, false);
        piece(Math.max(z0, geo.D), z1, xO, false);
      } else {
        piece(z0, Math.min(z1, zFoot), xB0 + 400, true);
        piece(Math.max(z0, zFoot), z1, xBack(zFoot) - tW, false);
      }
      return out;
    };
    pasBands.forEach((band, index) => {
      for (const poly of region(index === 0 ? H - 50 : band.z0, band.z1, index === 0)) soil(poly, band.layer, 'p', band.z1 < zShow - 1e-6 ? band.z1 : null, [index === 0 ? H - 50 : band.z0, band.z1]);
    });
    const pasEnd = pasBands.length ? pasBands[pasBands.length - 1].z1 : H;
    if (pasEnd < zShow - 1e-6) for (const poly of region(pasBands.length ? pasEnd : H - 50, zShow, !pasBands.length)) soil(poly, null, 'p', null, [pasBands.length ? pasEnd : H - 50, zShow]);
  }
  under.push(...soilOutlines);

  // ------------------------------------------------------------ Grundwasser (Linie unter den Bauteilen, Symbol später)
  const gwsVisible = gws !== null && y(gws) > 6 && gws < zShow - 1e-6;
  if (tb) {
    if (gwsVisible) {
      // Wasserbereich: feine waagrechte Striche (und eine leichte Tönung) im Boden unter dem Spiegel
      const fill = pattern('wasser', 64, 18, `<path class="gb-hatch-water" d="M4,4.5h13M38,13.5h10" fill="none" stroke="${COLORS.water}" stroke-width="0.8" stroke-opacity="0.55" stroke-linecap="round"/>`);
      for (const item of soilPolys) {
        if (item.side === 'p' && !(T > 0) && mode !== 'sheetPile') continue;
        const zl = item.side === 'p' ? Math.max(gws, H) : gws;
        const wet = clipHalf(item.points, 0, 1, -y(zl));
        if (wet.length < 3) continue;
        if (S.waterTint) under.push(polySvg('gb-wet gb-wet-tint', wet, { fill: COLORS.water, opacity: S.waterTint }));
        under.push(polySvg('gb-wet', wet, { fill }));
      }
    }
    under.push(...soilEdges);
  }
  if (gwsVisible) {
    const yg = y(gws);
    const waterLine = (x1, x2, yy) => {
      mid.push(lineSvg('gb-water-case', x1, yy, x2, yy, COLORS.paper, { width: 3.6 }).replace('/>', ' stroke-opacity="0.6"/>'));
      mid.push(lineSvg('gb-water-line', x1, yy, x2, yy, COLORS.water, { width: 1.5, dash: '7 4' }));
    };
    waterLine(Math.max(xBack(gws), geo && gws > footTopZ ? xO + geo.b * scale : -1e9) + 3, xSecR, yg);
    if (hasLeftGround && (T > 0 || mode === 'sheetPile') && Math.max(gws, H) < zShow - 1e-6) {
      const zl = Math.max(gws, H);
      if (zl > H + 1e-6) waterLine(xLeftSoil, leftEdgeAt(zl) - 3, y(zl));
    }
  }

  // ------------------------------------------------------------ Bauteile
  const anchors = []; // Anker der Spundwand: { xa, ya, ex, ey, rod, nr (0 = der eine nach Kap. 8), A }
  const loadXs = []; // Pfeile der Auflast q (x): Das GWS-Zeichen steht zwischen ihnen, nicht auf ihnen
  if (geo) {
    const P = (p) => [xO + p.x * scale, y(geo.D - p.y)];
    const footing = geo.footing.map(P);
    const stem = geo.wall.map(P);
    // Schubnocke: Zahn unter der Sohle (vor dem Fundament gezeichnet, die Fuge zur Sohle bleibt sichtbar)
    const keyPts = geo.key && Array.isArray(geo.key.points) && geo.key.points.length >= 3 && geo.key.points.every((p) => p && fin(p.x) && fin(p.y)) ? geo.key.points.map(P) : null;
    if (keyPts) mid.push(concreteSvg(keyPts));
    mid.push(concreteSvg(footing));
    mid.push(concreteSvg(stem));
    for (const poly of keyPts ? [footing, stem, keyPts] : [footing, stem]) {
      placer.add(Math.min(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[1])));
    }
  } else {
    const yTopW = y(-u);
    const wallPoly = [
      [xBack(-u), yTopW], [xBack(zFoot), yFoot],
      [leftEdgeAt(zFoot), yFoot], [leftEdgeAt(Math.min(H, zFoot)), y(Math.min(H, zFoot))], [xBack(-u) - tW, yTopW],
    ];
    const pile = mode === 'sheetPile';
    mid.push(pile ? polySvg('gb-pile', wallPoly, { fill: COLORS.pile, stroke: COLORS.ink, width: 0.8 }) : concreteSvg(wallPoly));
    placer.add(Math.min(...wallPoly.map((p) => p[0])), yTopW, Math.max(...wallPoly.map((p) => p[0])), yFoot);
    // Anker der Spundwand: einer auf 0.2·H (Tabelle Kap. 8) oder 1 bis 5 in freier Tiefe (Durchlaufträger)
    const beamWall = Boolean(sheetIn && sheetIn.anchored && sheetIn.method === 'beam');
    const rows = !sheetIn || !sheetIn.anchored ? [] : beamWall ? (Array.isArray(sheetIn.anchors) ? sheetIn.anchors : []) : [fin(sheet && sheet.anchorDepth) ? sheet.anchorDepth : 0.2 * H];
    rows.forEach((za, index) => {
      if (!fin(za) || za <= 0 || za >= H) return; // unfertige Eingabe: ohne diese Lage
      const ya = y(za);
      const xa = xBack(za);
      const len = clamp(secW * 0.55, 46, 130);
      const ex = xa + len * Math.cos(12 * DEG);
      const ey = ya + len * Math.sin(12 * DEG);
      const fx0 = xa + len * 0.62 * Math.cos(12 * DEG);
      const fy0 = ya + len * 0.62 * Math.sin(12 * DEG);
      mid.push(lineSvg('gb-anchor', xa - tW - 5, ya - (tW + 5) * Math.tan(12 * DEG), ex, ey, COLORS.ink, { width: 1.4 }));
      mid.push(lineSvg('gb-anchor gb-anchor-body', fx0, fy0, ex, ey, COLORS.ink, { width: 4.5, cap: 'round' }));
      mid.push(`<rect class="gb-anchor gb-anchor-head" x="${r1(xa - tW - 8)}" y="${r1(ya - 8)}" width="4" height="13" fill="${COLORS.ink}"/>`);
      placer.add(xa - tW - 9, ya - 9, xa - tW - 3, ya + 6);
      // Zugglied und Verpresskörper als Hindernis (Kette schmaler Kästen entlang der Schräge): GWS-Zeichen, Schichtschild
      // und die Beschriftung des Ankers selbst weichen ihnen aus
      const pieces = Math.max(2, Math.ceil(len / 8));
      const rod = [];
      for (let i = 0; i < pieces; i++) {
        const body = (i + 1) / pieces > 0.62; // Verpresskörper: 4.5 px dick, runde Enden
        const pad = body ? 3.4 : 1.2;
        const box = { x0: xa + ((ex - xa) * i) / pieces - (body ? 2.5 : 0), y0: ya + ((ey - ya) * i) / pieces - pad, x1: xa + ((ex - xa) * (i + 1)) / pieces + (body ? 2.5 : 0), y1: ya + ((ey - ya) * (i + 1)) / pieces + pad };
        placer.add(box.x0, box.y0, box.x1, box.y1);
        rod.push(box);
      }
      const own = beamWall && sheet && sheet.beam && Array.isArray(sheet.beam.maxA) ? sheet.beam.maxA[index] : null;
      anchors.push({ xa, ya, ex, ey, rod, nr: beamWall ? index + 1 : 0, A: beamWall ? (own ? own.A : NaN) : sheet ? sheet.A : NaN });
    });
  }

  // ------------------------------------------------------------ Gelände- und Sohlenlinie (mit Lücke zum Bauteil)
  {
    const pts = [[xB0 + 2, yTerrain(xB0 + 2)]];
    const xEnd = tanB > 0 && y(0) - tanB * secW < yTopClip ? xB0 + (y(0) - yTopClip) / tanB : xSecR;
    pts.push([xEnd, yTerrain(xEnd)]);
    mid.push(lineSvg('gb-terrain', pts[0][0], pts[0][1], pts[1][0], pts[1][1], COLORS.layerLine, { width: r1(LINE_WEIGHTS.ground * lw), cap: 'round' }));
    // geneigtes Gelände: Der Kamm beginnt erst hinter dem Winkelbogen und seiner Beschriftung (sie steht im Boden an der Geländelinie)
    const betaSkip = Math.abs(beta) > 0.01 ? (narrow ? 30 : 42) + 18 + textWidth(`β = ${plainText(beta)}°`, fsS) : 0;
    if (tb) mid.push(combSvg(pts[0][0], pts[0][1], pts[1][0], pts[1][1], Math.min(betaSkip, Math.max(0, xEnd - pts[0][0] - 40))));
    if (hasLeftGround) {
      if (tb) mid.push(combSvg(xLeftSoil, ySole(xLeftSoil), xFrontSole - 2, ySole(xFrontSole - 2)));
      mid.push(lineSvg('gb-terrain gb-sole', xLeftSoil, ySole(xLeftSoil), xFrontSole - 2, ySole(xFrontSole - 2), COLORS.layerLine, { width: r1(LINE_WEIGHTS.ground * lw), cap: 'round' }));
    } else {
      mid.push(lineSvg('gb-floor', xLeftSoil, y(H), xFrontSole - 2, y(H), COLORS.muted, { width: 1.2 }));
      const label = L('Raumseite', 'room side');
      // nur wenn das Wort vor der Wand Platz hat (schmale Skizze: sonst liefe es in Wand und Boden)
      if (xLeftSoil + 2 + textWidth(label, fsS) < xFrontSole - 3) {
        over.push(textSvg(xLeftSoil + 2, y(H) - 6, esc(label), { size: fsS, color: COLORS.muted, cls: 'gb-muted' }));
        placer.add(xLeftSoil, y(H) - 6 - fsS, xLeftSoil + textWidth(label, fsS) + 4, y(H));
      }
    }
  }

  // ------------------------------------------------------------ Lasten
  if (q > 0) {
    const x0 = xB0 + (narrow ? 8 : 12);
    const x1 = xSecR - 6;
    const count = Math.max(2, Math.round((x1 - x0) / (narrow ? 24 : 30)));
    const lenA = 20;
    const parts = [];
    for (let i = 0; i <= count; i++) {
      const x = x0 + ((x1 - x0) * i) / count;
      const yt = Math.max(yTopClip + lenA + 2, yTerrain(x)) - 3;
      parts.push(arrowSvg('gb-load-arrow', x, yt - lenA, x, yt, COLORS.load, { width: 1, head: 6 }));
      loadXs.push(x);
    }
    const ya = Math.max(yTopClip + lenA + 2, yTerrain(x0)) - 3 - lenA;
    const yb = Math.max(yTopClip + lenA + 2, yTerrain(x1)) - 3 - lenA;
    parts.push(lineSvg('gb-load-line', x0, ya, x1, yb, COLORS.load, { width: 1.8 }));
    mid.push(`<g class="gb-load">${parts.join('')}</g>`);
    const label = `q = ${plainText(q)} kN/m²`;
    const ty = Math.min(ya, yb) - 5;
    // kurze Last am Bildrand (Mauer ohne Ferse): Die Beschriftung rückt nach links, statt rechts hinauszulaufen
    const xq = Math.max(padL, Math.min(x0, width - padR - textWidth(label, fs, 600)));
    over.push(textSvg(xq, Math.max(fs, ty), ital(esc(label)), { size: fs, color: COLORS.load, cls: 'gb-load-text', weight: 600 }));
    placer.add(xq, Math.max(fs, ty) - fs, xq + textWidth(label, fs, 600) + 4, Math.max(ya, yb) + lenA + 3);
  }
  if (pSole > 0 && hasLeftGround) {
    const x0 = xLeftSoil + 6;
    const x1 = xFrontSole - 8;
    if (x1 - x0 > 12) {
      const count = Math.max(1, Math.round((x1 - x0) / 26));
      const parts = [];
      for (let i = 0; i <= count; i++) {
        const x = x0 + ((x1 - x0) * i) / count;
        parts.push(arrowSvg('gb-load-arrow', x, ySole(x) - 21, x, ySole(x) - 3, COLORS.load, { width: 1, head: 6 }));
      }
      parts.push(lineSvg('gb-load-line', x0, ySole(x0) - 21, x1, ySole(x1) - 21, COLORS.load, { width: 1.8 }));
      mid.push(`<g class="gb-load gb-load-sole">${parts.join('')}</g>`);
      const label = `p = ${plainText(pSole)}${narrow ? '' : ' kN/m²'}`;
      const ty = Math.min(ySole(x0), ySole(x1)) - 26;
      over.push(textSvg(x1, ty, ital(esc(label)), { size: fsS, color: COLORS.load, cls: 'gb-load-text', weight: 600, anchor: 'end', halo: true }));
      placer.add(x0 - 2, ty - fsS, x1 + 2, Math.max(ySole(x0), ySole(x1)));
    }
  }

  // ------------------------------------------------------------ Neigungen α und β
  let betaBox = null; // Platz der Beschriftung von β: α weicht ihr aus
  if (Math.abs(beta) > 0.01) {
    const rad = narrow ? 30 : 42;
    const ang = -beta * DEG; // Bildschirm: y nach unten
    const ex = xB0 + rad * Math.cos(ang);
    const ey = y(0) + rad * Math.sin(ang);
    mid.push(lineSvg('gb-angle', xB0 + 2, y(0), xB0 + rad + 10, y(0), COLORS.muted, { width: 0.9, dash: '3 3' }));
    mid.push(`<path class="gb-angle" d="M${r1(xB0 + rad)},${r1(y(0))}A${rad},${rad} 0 0 ${beta > 0 ? 0 : 1} ${r1(ex)},${r1(ey)}" fill="none" stroke="${COLORS.muted}" stroke-width="0.9"/>`);
    const label = `β = ${plainText(beta)}°`;
    // schmal: nicht über den Schnitt hinaus in die Druckflächen
    const lx = Math.max(xB0 + 4, Math.min(xB0 + rad + 14, xSecR - 3 - textWidth(label, fsS)));
    // β > 0: im Boden zwischen der Waagrechten und dem Gelände. β < 0: der Winkel liegt über dem Gelände, dort stehen die
    // Pfeile der Auflast – die Beschriftung kommt unter die Geländelinie in den Boden
    let ly = beta > 0
      ? y(0) - 2 - (rad * Math.sin(beta * DEG)) / 2 + 4
      : yTerrain(lx + textWidth(label, fsS)) + fsS + 4;
    // Stützmauer: Das GWS-Zeichen steht fest am rechten Rand – die Beschriftung geht unter die Wasserlinie
    if (geo && gwsVisible && beta < 0 && ly > y(gws) - fsS - 8 && ly - fsS < y(gws) + 9) ly = y(gws) + fsS + 11;
    over.push(textSvg(lx, ly, ital(esc(label)), { size: fsS, color: COLORS.ink, cls: 'gb-angle-text', halo: true }));
    betaBox = { x0: lx - 2, y0: ly - fsS, x1: lx + textWidth(label, fsS) + 2, y1: ly + 3 };
    placer.add(betaBox.x0, betaBox.y0, betaBox.x1, betaBox.y1);
  }
  if (Math.abs(alpha) > 0.01) {
    const rad = narrow ? 34 : 46;
    const ex = xB0 - rad * Math.sin(alpha * DEG);
    const ey = y(0) + rad * Math.cos(alpha * DEG);
    mid.push(lineSvg('gb-angle', xB0, y(0) + 2, xB0, y(0) + rad + 10, COLORS.muted, { width: 0.9, dash: '3 3' }));
    mid.push(`<path class="gb-angle" d="M${r1(xB0)},${r1(y(0) + rad)}A${rad},${rad} 0 0 ${alpha > 0 ? 1 : 0} ${r1(ex)},${r1(ey)}" fill="none" stroke="${COLORS.muted}" stroke-width="0.9"/>`);
    const label = `α = ${plainText(alpha)}°`;
    const lx = Math.max(xB0, ex) + 5;
    let ly = y(0) + rad + 14;
    const width = textWidth(label, fsS);
    if (betaBox && lx - 2 < betaBox.x1 && lx + width + 2 > betaBox.x0 && ly - fsS < betaBox.y1 && ly + 3 > betaBox.y0) ly = betaBox.y1 + fsS + 1;
    over.push(textSvg(lx, ly, ital(esc(label)), { size: fsS, color: COLORS.ink, cls: 'gb-angle-text', halo: true }));
    placer.add(lx - 2, ly - fsS, lx + textWidth(label, fsS) + 2, ly + 3);
  }
  // Passivseite gespiegelt: β_p an der Sohle (Waagrechte nach links), α_p an der Wandvorderseite unter der Sohle.
  // Die Beschriftungen kommen erst nach den Schichtschildern (pAngles) – auf der schmalen Passivseite hat die Schicht Vorrang
  const pAngles = [];
  const pAngleCand = (lx, ly, tw) => ({ lx, ly, box: { x0: lx - tw - 2, y0: ly - fsS, x1: lx + 2, y1: ly + 3 } });
  if (hasLeftGround && Math.abs(betaP) > 0.01) {
    const rad = narrow ? 26 : 38;
    const ex = xFrontSole - rad * Math.cos(betaP * DEG);
    const ey = y(H) - rad * Math.sin(betaP * DEG);
    const arcs = [lineSvg('gb-angle', xFrontSole - 2, y(H), xFrontSole - rad - 10, y(H), COLORS.muted, { width: 0.9, dash: '3 3' }),
      `<path class="gb-angle" d="M${r1(xFrontSole - rad)},${r1(y(H))}A${rad},${rad} 0 0 ${betaP > 0 ? 1 : 0} ${r1(ex)},${r1(ey)}" fill="none" stroke="${COLORS.muted}" stroke-width="0.9"/>`];
    const label = sym('β', 'p', ` = ${plainText(betaP)}°`);
    const tw = textWidth(label.plain, fsS);
    // rechtsbündig links vom Bogen, nicht über den linken Rand des Bodens hinaus
    const lx = Math.max(xLeftSoil + 3 + tw, xFrontSole - rad - 12);
    const lxFar = xLeftSoil + 3 + tw;
    const above = (x) => Math.min(ySole(x - tw), ySole(x)) - 5; // über der Sohllinie (Luft)
    const below = (x) => Math.max(ySole(x - tw), ySole(x)) + fsS + 4; // unter der Sohllinie (Boden)
    // β_p > 0: im Boden zwischen der Waagrechten und der Sohle. β_p < 0: der Winkel liegt über der Sohle – dort in der Luft,
    // sonst (Sohlauflast) unter die Sohllinie
    const cands = betaP > 0
      ? [pAngleCand(lx, y(H) - 2 - (rad * Math.sin(betaP * DEG)) / 2 + 4, tw), pAngleCand(lx, above(lx), tw), pAngleCand(lxFar, above(lxFar), tw)]
      : [...[0, 12, 24, 36].map((d) => Math.max(lxFar, lx - d)).map((x) => pAngleCand(x, y(H) - 5, tw)), pAngleCand(lx, below(lx), tw), pAngleCand(lxFar, below(lxFar), tw)];
    pAngles.push({ label, cands, arcs });
  }
  if (hasLeftGround && Math.abs(alphaP) > 0.01 && zShow > H + 0.05) {
    const rad = narrow ? 30 : 42;
    const ex = xFrontSole + rad * Math.sin(alphaP * DEG);
    const ey = y(H) + rad * Math.cos(alphaP * DEG);
    const arcs = [lineSvg('gb-angle', xFrontSole, y(H) + 2, xFrontSole, y(H) + rad + 10, COLORS.muted, { width: 0.9, dash: '3 3' }),
      `<path class="gb-angle" d="M${r1(xFrontSole)},${r1(y(H) + rad)}A${rad},${rad} 0 0 ${alphaP > 0 ? 0 : 1} ${r1(ex)},${r1(ey)}" fill="none" stroke="${COLORS.muted}" stroke-width="0.9"/>`];
    const label = sym('α', 'p', ` = ${plainText(alphaP)}°`);
    const tw = textWidth(label.plain, fsS);
    const lx = Math.max(xLeftSoil + 3 + tw, Math.min(xFrontSole, ex) - 5);
    const ly = y(H) + rad + 14;
    // im Boden bleiben: nicht auf die Unterkante der Zeichnung
    pAngles.push({ label, arcs, cands: [0, 1, 2, -1, 3].map((k) => pAngleCand(lx, ly + k * (fsS + 3), tw)).filter((c) => c.box.y1 <= yShow - 2) });
  }

  // ------------------------------------------------------------ Anker: Beschriftung (vor dem GWS-Zeichen: Sie gehört an
  // den Ankerkopf, das Zeichen kann die Wasserlinie entlang ausweichen)
  let relabel = null; // mehrere Lagen im schmalen Bild: Zahlen neu setzen, wenn das GWS-Zeichen sonst keinen freien Platz findet
  {
    const limit = stacked ? width - 3 : xSecR + 4;
    const yg = gwsVisible ? y(gws) : null;
    // nicht auf der Wasserlinie und nicht im Streifen, den GWS-Zeichen und Kote brauchen (Kote über der Linie, nahe am
    // Gelände darunter – wie unten beim Zeichen)
    const band = yg === null ? null : yg - y(0) < fsS + 12 ? [yg - 9, yg + fsS + 6] : [yg - fsS - 5, yg + 8];
    const offWater = (c) => !band || c.box.y1 < band[0] || c.box.y0 > band[1];
    const offGround = (c) => c.box.y0 > yTerrain(c.x) + (tb ? 6 : 1);
    const offLine = (c) => yg === null || c.box.y1 < yg - 1 || c.box.y0 > yg + 1; // nur die Wasserlinie selbst frei
    const place = (anchor, belowWater, only = -1, near = false) => {
      const hasA = !cover && sheet && fin(anchor.A);
      const index = anchor.nr ? String(anchor.nr) : '';
      let name = sym('A', index, hasA ? ` = ${fx(anchor.A)} kN/m` : '');
      // sehr schmaler Schnitt (320 px, Schrift 150 %): ohne Einheit, sie steht in der Fusszeile
      if (hasA && anchor.xa + 10 + textWidth(name.plain, fsS, 600) > limit) name = sym('A', index, ` = ${fx(anchor.A)}`);
      const plainName = `${L('Anker', 'anchor')}${index ? ` ${index}` : ''}`;
      const label = hasA ? name : { svg: esc(plainName), plain: plainName };
      const w = textWidth(label.plain, fsS, 600);
      const at = (x0, yy) => {
        const x = Math.max(4, Math.min(x0, limit - w));
        return { x, y: yy, box: textBox(x, yy, w, fsS) };
      };
      // über dem Zugglied am Kopf, sonst darunter (unter der Schräge), sonst hinter dem Verpresskörper
      const cand = [at(anchor.xa + 10, anchor.ya - 5)];
      for (const d of [0, 4, 8, 12]) cand.push(at(anchor.xa + 10, anchor.ya + (10 + w) * Math.tan(12 * DEG) + fsS * 0.82 + 5 + d));
      // mehrere Lagen: lieber hinter dem Verpresskörper als tief darunter (dort gehört die Zahl scheinbar zur nächsten Lage)
      if (anchor.ex + 8 + w < xSecR - 4) cand.splice(anchor.nr ? 2 : cand.length, 0, at(anchor.ex + 8, anchor.ey + 4));
      // belowWater: auch den Streifen unter der Wasserlinie frei lassen, damit die Kote dort Platz hat
      const clear = cand.filter((c) => offWater(c) && !(belowWater && c.box.y1 > band[0] && c.box.y0 < yg + fsS + 8));
      // only: nur dieser eine Platz (0 über dem Zugglied, 1 darunter, 2 hinter dem Verpresskörper)
      if (only >= 0) {
        const own = only === 0 ? cand[0] : only === 1 ? cand.find((c) => c !== cand[0] && c.x === cand[0].x) : cand.find((c) => c.x > cand[0].x + 1);
        const free = own && (near ? offLine(own) : clear.includes(own)) && offGround(own) ? placer.take([own]) : null;
        return { hasA, spot: free, svg: label.svg, good: Boolean(free) };
      }
      let spot = placer.take(anchor.nr ? clear.filter(offGround) : clear);
      const good = Boolean(spot);
      spot = spot || placer.take(cand);
      if (!spot) {
        spot = cand[0];
        placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
      }
      return { hasA, spot, svg: label.svg, good };
    };
    // Mehrere Lagen im schmalen Bild: Findet eine Zahl keinen freien Platz, stehen überall nur die Namen (die Zahlen stehen
    // in der Tabelle der Bauzustände) – sonst läge sie auf dem GWS-Zeichen oder auf der Geländelinie. Alle Namen am
    // gleichen Ort: hinter dem Verpresskörper, über dem Kopf oder je für sich
    const nameSpots = () => {
      const start = placer.mark();
      const spotsOf = (anchor) => {
        const own = sym('A', String(anchor.nr), '');
        const w = textWidth(own.plain, fsS, 600);
        return [[anchor.ex + 6, anchor.ey + 4], [anchor.xa + 10, anchor.ya - 5], [anchor.xa + 10, anchor.ya + (10 + w) * Math.tan(12 * DEG) + fsS * 0.82 + 5]]
          .map(([px, py]) => ({ x: px, y: py, box: textBox(px, py, w, fsS), svg: own.svg }));
      };
      const fine = (c) => c.box.x1 <= limit && offWater(c) && offGround(c);
      const every = (pick) => {
        const out = anchors.map((anchor) => placer.take(pick(spotsOf(anchor)).filter(fine)));
        if (out.every(Boolean)) return out;
        placer.reset(start);
        return null;
      };
      // dicht liegende Anker: die Namen als Spalte hinter den Verpresskörpern, in der Reihenfolge der Lagen
      const column = () => {
        const spots = anchors.map((anchor) => spotsOf(anchor)[0]);
        const step = spots[0].box.y1 - spots[0].box.y0 + 0.5;
        const mid = spots.reduce((sum, c) => sum + c.y, 0) / spots.length;
        if (!spots.some((c, i) => i && c.y - spots[i - 1].y < step)) return null;
        const x = Math.max(...spots.map((c) => c.x));
        const out = spots.map((c, i) => {
          const yy = mid + (i - (spots.length - 1) / 2) * step;
          return placer.take([{ x, y: yy, svg: c.svg, box: textBox(x, yy, c.box.x1 - c.box.x0 - 3, fsS) }].filter(fine));
        });
        if (out.every(Boolean)) return out;
        placer.reset(start);
        return null;
      };
      return every((c) => [c[0]]) || every((c) => [c[1]]) || column() || anchors.map((anchor) => {
        const spots = spotsOf(anchor);
        const spot = placer.take(spots.filter(fine)) || spots.reduce((a, c) => (placer.cost(c.box) < placer.cost(a.box) ? c : a));
        placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
        return spot;
      });
    };
    const start = placer.mark();
    const [resStart, overStart] = [res.length, over.length];
    // false: Mit frei gelassenem Streifen finden nicht alle Zahlen Platz
    const setLabels = (belowWater) => {
      placer.reset(start);
      // mehrere Lagen: alle Zahlen auf derselben Seite ihres Ankers. Stand eine darunter und die nächste darüber, las man
      // sie am falschen Anker
      let labels = null;
      // near: notfalls bis an die Wasserlinie, das GWS-Zeichen weicht dann zur Seite aus
      if (anchors.length > 1) for (const [only, near] of [[0, false], [2, false], [1, false], ...(belowWater ? [] : [[0, true], [2, true], [1, true]])]) {
        const same = anchors.map((anchor) => place(anchor, belowWater, only, near));
        if (same.every((l) => l.good)) { labels = same; break; }
        placer.reset(start);
      }
      labels = labels || anchors.map((anchor) => place(anchor, belowWater));
      if (labels.length > 1 && labels.some((l) => l.hasA && !l.good)) {
        if (belowWater) return false;
        placer.reset(start);
        labels = nameSpots().map((spot) => ({ hasA: true, spot, svg: spot.svg }));
      }
      res.length = resStart;
      over.length = overStart;
      for (const l of labels) (l.hasA ? res : over).push(textSvg(l.spot.x, l.spot.y, l.svg, { size: fsS, color: l.hasA ? COLORS.result : COLORS.ink, cls: l.hasA ? 'gb-res-text' : 'gb-anchor-text', weight: 600, halo: true }));
      return true;
    };
    setLabels(false);
    if (anchors.length > 1 && stacked && band && !cover && sheet) relabel = setLabels;
  }

  // ------------------------------------------------------------ Grundwasser: Symbol und Kote
  if (gwsVisible) {
    const yg = y(gws);
    const label = `${L('GWS', 'GWL')} ${levelText(gws)}`;
    const tw = textWidth(label, fsS, 600);
    let base = Math.max(xBack(gws), geo && gws > footTopZ ? xO + geo.b * scale : -1e9) + (narrow ? 14 : 22);
    // schmaler Schnitt: lieber näher an die Wand als mit der Kote auf die Achse der Druckfigur
    if (!geo && base + 13 + tw > xSecR) base = Math.max(xBack(gws) + 8, xSecR - 13 - tw);
    let spot = { xg: base, below: false };
    let lowGap = 0;
    if (geo) {
      // Stützmauer: Symbol an den rechten Rand des Schnitts, dort stört es Gewichte und Erdlast-Keil nicht
      spot.xg = Math.max(base, xSecR - 8 - tw - 9);
      // Wasser auf der Höhe des Fundaments oder kurze Ferse: rechts vom Zeichen ist kein Platz mehr, die Kote steht links davon
      if (spot.xg + 9 + tw > (stacked ? width - 2 : xSecR + 8)) spot = { xg: Math.min(spot.xg, (stacked ? width : xSecR + 8) - 8), below: false, left: true };
    } else {
      // Das Zeichen wandert die Wasserlinie entlang, bis es frei steht (Anker, Winkel, Beschriftungen); die Kote steht
      // über der Linie, nahe am Gelände darunter (dort stehen Erdkamm und die Pfeile der Auflast)
      // left: Kote links vom Dreieck, damit es ganz rechts im Schnitt hinter dem Verpresskörper stehen kann
      const gapOf = (c) => (fin(c.gap) ? c.gap : lowGap);
      const textOf = (c) => {
        const [x0, x1] = fin(c.textX) ? [c.textX - 2, c.textX + tw + 2] : c.left ? [c.xg - 11 - tw, c.xg - 7] : [c.xg + 7, c.xg + 11 + tw];
        return c.below ? { x0, y0: yg + 1.5, x1, y1: yg + fsS + 5 + gapOf(c) } : { x0, y0: yg - fsS - 5, x1, y1: yg - 1 };
      };
      const markOf = (c) => ({ x0: c.xg - 7, y0: yg - 9, x1: c.xg + 7, y1: yg + 8 });
      lowGap = tb && yg - y(0) < 7 ? 5 : 0.5; // Spiegel am Gelände: Kote unter den Erdkamm
      const ok = (c) => {
        const text = textOf(c);
        if (!placer.free(text)) return false;
        const ground = Math.max(yTerrain(text.x0), yTerrain(text.x1));
        if (!c.below && text.y0 < ground + 7) return false; // nicht auf Geländelinie und Erdkamm
        // Dreieck im Bereich der Lastpfeile: zwischen zwei Pfeilen, sonst frei von allem Belegten
        if (q > 0 && yg - 9 < yTerrain(c.xg) + 1) return loadXs.every((x) => Math.abs(x - c.xg) >= 9);
        return placer.free(markOf(c));
      };
      const xs = [];
      for (let x = base; x <= Math.max(base, xSecR - 4 - tw - 11); x += 6) xs.push(x);
      const xsLeft = [];
      for (let x = base + tw + 4; x <= xSecR - 10; x += 6) xsLeft.push(x);
      const row = (below) => [...xs.map((xg) => ({ xg, below })), ...xsLeft.map((xg) => ({ xg, below, left: true }))];
      const cands = [...row(false), ...row(true)];
      const onRod = (box) => anchors.some((anchor) => anchor.rod.some((b) => b.x0 < box.x1 && b.x1 > box.x0 && b.y0 < box.y1 && b.y1 > box.y0));
      // kein freier Platz (schmaler Schnitt, Anker kreuzt die Wasserlinie): der Platz, der am wenigsten verdeckt. Auf dem
      // Anker steht das Dreieck nur, wenn es gar keine andere Stelle gibt (Fall 4: es lag auf dem Verpresskörper)
      const least = () => {
        let best = spot;
        let bestCost = Infinity;
        for (const c of cands) {
          const text = textOf(c);
          const ground = Math.max(yTerrain(text.x0), yTerrain(text.x1));
          const cost = placer.cost(text) * 3 + placer.cost(markOf(c)) + (onRod(markOf(c)) ? 4000 : 0) + (onRod(text) ? 2000 : 0) + (!c.below && text.y0 < ground + 7 ? 5000 : 0)
            + (q > 0 && yg - 9 < yTerrain(c.xg) + 1 && loadXs.some((x) => Math.abs(x - c.xg) < 9) ? 5000 : 0);
          if (cost < bestCost - 1e-9) {
            bestCost = cost;
            best = c;
          }
        }
        return best;
      };
      let free = cands.find(ok);
      if (!free && relabel) {
        free = relabel(true) ? cands.find(ok) : null;
        if (!free) relabel(false);
      }
      // Das Dreieck läge auf einem Ankernamen: weiter nach rechts, die Kote eine Stufe tiefer unter ihm (Abnahme 24.12.2026:
      // bei fünf Ankern stand es auf „A₁“)
      if (!free) {
        const textX = xSecR - 4 - tw;
        for (let xg = xSecR - 12; !free && textX > base && xg >= base; xg -= 6) { // nahe bei der Kote zuerst
          const c = { xg, below: true, textX, gap: 6 };
          if (ok(c)) free = c;
        }
        if (free) lowGap = gapOf(free);
      }
      spot = free || least();
      // breiter als der Schnitt: Kote bündig mit dem rechten Rand, unter der Linie (das Dreieck steht darüber) oder darüber
      // (das Dreieck links davon); frei von Beschriftungen und Schichtgrenzen (Änderungsprüfung 20.12.2026: sie lag auf „α = 3°“
      // bzw. auf der Schichtgrenze)
      const limit = stacked ? width - 3 : xSecR + 4;
      if (!spot.left && !fin(spot.textX) && spot.xg + 9 + tw > limit) {
        const textX = limit - tw;
        const levels = actBands.map((band) => y(band.z1)).filter((v) => fin(v));
        const onLevel = (box) => levels.some((v) => v > box.y0 - 1 && v < box.y1 + 1);
        const fits = (c) => placer.free(textOf(c)) && placer.free(markOf(c)) && !onLevel(textOf(c)) && (c.below || textOf(c).y0 >= Math.max(yTerrain(textOf(c).x0), yTerrain(textOf(c).x1)) + 7);
        const options = [
          { xg: spot.xg, below: true, textX, gap: 6 },
          { xg: Math.max(xBack(gws) + 8, textX - 9), below: false, textX },
          { xg: spot.xg, below: true, textX, gap: 6 + fsS },
        ];
        spot = options.find(fits) || options.reduce((a, c) => (placer.cost(textOf(c)) + (onLevel(textOf(c)) ? 500 : 0) < placer.cost(textOf(a)) + (onLevel(textOf(a)) ? 500 : 0) ? c : a));
        lowGap = gapOf(spot);
      }
      const text = textOf(spot);
      const mark = markOf(spot);
      placer.add(text.x0, text.y0, text.x1, text.y1);
      placer.add(mark.x0, mark.y0, mark.x1, mark.y1);
    }
    const xg = spot.xg;
    over.push(`<g class="gb-water-mark"><path d="M${r1(xg - 5)},${r1(yg - 8)}h10l-5,8z" fill="${tb ? COLORS.paper : COLORS.water}"${tb ? ` stroke="${COLORS.water}" stroke-width="1.2" stroke-linejoin="round"` : ''}/>`
      + `<path d="M${r1(xg - 5)},${r1(yg + 3.5)}h10M${r1(xg - 3)},${r1(yg + 6.5)}h6" fill="none" stroke="${COLORS.water}" stroke-width="1.1"/></g>`);
    over.push(textSvg(fin(spot.textX) ? spot.textX : spot.left ? xg - 9 : xg + 9, spot.below ? yg + fsS + 1 + lowGap : yg - 4, esc(label), { size: fsS, color: COLORS.water, cls: 'gb-water-text', weight: 600, halo: true, anchor: spot.left ? 'end' : 'start' }));
    if (geo) placer.add(xg - 7, yg - fsS - 5, xg + 11 + tw, yg + 8);
  } else if (gws !== null) {
    const below = gws >= zShow - 1e-6;
    const long = below
      ? L(`GWS ${levelText(gws)} (unter der Skizze)`, `GWL ${levelText(gws)} (below the sketch)`)
      : L(`GWS ${levelText(gws)} (über der Skizze)`, `GWL ${levelText(gws)} (above the sketch)`);
    const ty = below ? yShow - 9 : y(0) + fsS + 4;
    // rechts der Erdseite auf dieser Höhe (geneigte Wand), nicht auf Sohle oder Raumseite
    const tx = (geo ? xB0 : Math.max(xB0, xBack(below ? zFoot : 0))) + 8;
    // schmal: Kurzform mit Pfeil nach unten bzw. oben
    const label = textWidth(long, fsS) < secW - 12 ? long : `${L('GWS', 'GWL')} ${levelText(gws)} ${below ? '↓' : '↑'}`;
    over.push(textSvg(tx, ty, esc(label), { size: fsS, color: COLORS.water, cls: 'gb-water-text', halo: true }));
    placer.add(tx - 2, ty - fsS, tx + textWidth(label, fsS) + 2, ty + 3);
  }

  // ------------------------------------------------------------ Stützmauer: Kippachse, Erdlasten, Sohldruck, Masse
  if (geo) {
    const X = (xm) => xO + xm * scale;
    const Y = (ym) => y(geo.D - ym);
    const yBase = y(geo.D);
    // tiefster Punkt der Mauer (Fersenunterkante der geneigten Sohle, Nocke): Sohldruck und Masskette stehen darunter
    const yLowest = y(zLow);
    const loads = wallRes && wallRes.earthLoads;
    const heelPlane = wallRes && wallRes.pressurePlane && wallRes.pressurePlane.heel && fin(wallRes.pressurePlane.x) ? X(wallRes.pressurePlane.x) : null;
    const region = (points, cls) => {
      if (!Array.isArray(points) || points.length < 3 || !points.every((p) => p && fin(p.x) && fin(p.y))) return;
      const px = points.map((p) => [X(p.x), Y(p.y)]);
      // Die Kante auf der Ebene des Erddrucks fällt weg: Zwei gestrichelte Linien übereinander gaben dort Schwarz und Rot
      const onPlane = (p, n) => heelPlane !== null && Math.abs(p[0] - heelPlane) < 0.5 && Math.abs(n[0] - heelPlane) < 0.5;
      const d = px.map((p, i) => {
        const n = px[(i + 1) % px.length];
        return onPlane(p, n) ? '' : `M${r1(p[0])},${r1(p[1])}L${r1(n[0])},${r1(n[1])}`;
      }).join('');
      mid.push(`<path class="${cls}" d="${d}" fill="none" stroke="${COLORS.ink}" stroke-width="0.9" stroke-dasharray="4 3"/>`);
      px.forEach((p, i) => {
        const n = px[(i + 1) % px.length];
        if (Math.abs(p[0] - n[0]) < 2 && Math.abs(p[1] - n[1]) > 8) placer.add(p[0] - 3, Math.min(p[1], n[1]), p[0] + 3, Math.max(p[1], n[1]));
      });
    };
    if (loads && loads.regions) {
      region(loads.regions.active, 'gb-earth-load');
      region(loads.regions.passive, 'gb-earth-load');
    }
    // Ebene des Erddrucks: lotrecht durch das Fersenende, von der Sohle bis zum Gelände (retaining-wall.js
    // wallPressurePlane); der Boden links davon zählt als Gewicht
    const plane = wallRes && wallRes.pressurePlane;
    if (plane && plane.heel && fin(plane.x) && fin(plane.topY) && plane.topY > 0) {
      const px = X(plane.x);
      const yTop = Y(plane.topY);
      // geneigte Sohle: die Ebene reicht bis zur Fersenunterkante
      const yPlane = Y(-Math.max(0, num(plane.drop, 0)));
      mid.push(lineSvg('gb-pressure-plane', px, yPlane, px, yTop, COLORS.active, { width: 1.3, dash: '7 3' }));
      placer.add(px - 2, yTop, px + 2, yPlane);
      if (!narrow) {
        const label = L('Ebene', 'plane');
        const w = textWidth(label, fsS);
        const cand = [0.06, 0.2, 0.35, 0.5, 0.65].flatMap((f) => {
          const yy = yTop + fsS + 2 + f * (yBase - yTop);
          return [{ x: px + 6, y: yy, anchor: 'start' }, { x: px - 6, y: yy, anchor: 'end' }];
        }).map((c) => ({ ...c, box: textBox(c.x, c.y, w, fsS, c.anchor) }));
        const spot = placer.take(cand);
        if (spot) over.push(textSvg(spot.x, spot.y, esc(label), { size: fsS, color: COLORS.active, cls: 'gb-plane-text', anchor: spot.anchor, halo: true }));
      }
    }
    // Gewichte (Ergebnis): Mauer (Beton) und Erde über Ferse und Sporn als Resultierende – Namen wie im Lösungsweg
    if (!cover && !narrow) {
      const weight = (item, base, sub) => {
        if (!item || !fin(item.xs) || !fin(item.ys) || !fin(item.G) || !(item.G > 0)) return;
        const px = X(item.xs);
        const py = Y(item.ys);
        res.push(`<circle class="gb-res gb-centroid" cx="${r1(px)}" cy="${r1(py)}" r="2.4" fill="${COLORS.result}"/>`);
        res.push(arrowSvg('gb-res gb-weight', px, py, px, py + 26, COLORS.result, { width: 1.5, head: 6 }));
        placer.add(px - 4, py - 3, px + 4, py + 28);
        const label = sym(base, sub, ` = ${fx(item.G)}`);
        const w = textWidth(label.plain, fsS, 600);
        const cand = [
          { x: px + 6, y: py + 16, anchor: 'start' }, { x: px - 6, y: py + 16, anchor: 'end' },
          { x: px + 6, y: py - 6, anchor: 'start' }, { x: px, y: py + 38, anchor: 'middle' },
        ].map((c) => ({ ...c, box: textBox(c.x, c.y, w, fsS, c.anchor) }));
        // weiter weg mit Führungslinie: Pfeil und Text bleiben zusammen
        for (const dx of [30, 52, 78, 110]) {
          for (const dy of [4, -16, 24, -36, 44]) {
            for (const dir of [1, -1]) cand.push({ x: px + dir * dx, y: py + dy, anchor: dir > 0 ? 'start' : 'end', lead: true, box: textBox(px + dir * dx, py + dy, w, fsS, dir > 0 ? 'start' : 'end') });
          }
        }
        let spot = placer.take(cand);
        if (!spot) {
          spot = cand.reduce((best, c) => (placer.cost(c.box) < placer.cost(best.box) ? c : best), cand[0]);
          placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
        }
        if (spot.lead) {
          const ex = spot.anchor === 'start' ? spot.box.x0 : spot.box.x1;
          res.push(lineSvg('gb-res gb-leader', px + (spot.anchor === 'start' ? 3 : -3), py, ex, spot.y - fsS * 0.3, COLORS.result, { width: 0.8 }));
        }
        res.push(textSvg(spot.x, spot.y, label.svg, { size: fsS, color: COLORS.result, cls: 'gb-res-text', weight: 600, anchor: spot.anchor, halo: true }));
      };
      weight(loads && (loads.total || loads.active), 'G', L('Erde', 'soil'));
      weight(wallRes && wallRes.bodies && wallRes.bodies.total, 'G', L('Mauer', 'wall'));
    }
    // Sohldruck (Ergebnis)
    let yBelow = yLowest + 8;
    if (sp && fin(sp.sigmaMax) && fin(sp.sigmaMin) && sp.sigmaMax > 0) {
      const hMax = 22;
      const y0 = yLowest + 7;
      const leftMax = sp.maxAt !== 'right';
      // geneigte Sohle: b′ und die gedrückte Breite sind entlang der Sohle gemessen, gezeichnet wird ihr Grundriss
      const flatK = sp.inclined && fin(sp.b) && sp.b > 0 ? geo.b / sp.b : 1;
      const bc = fin(sp.bContact) && sp.bContact > 0 ? Math.min(sp.bContact * flatK, geo.b) : geo.b;
      const xa = leftMax ? X(0) : X(geo.b - bc);
      const xb = leftMax ? X(bc) : X(geo.b);
      const hL = ((leftMax ? sp.sigmaMax : sp.sigmaMin) / sp.sigmaMax) * hMax;
      const hR = ((leftMax ? sp.sigmaMin : sp.sigmaMax) / sp.sigmaMax) * hMax;
      res.push(tb ? areaSvg('gb-base-pressure', [[xa, y0], [xb, y0], [xb, y0 + hR], [xa, y0 + hL]], COLORS.result, 'result', 0.18, 90) : polySvg('gb-res gb-base-pressure', [[xa, y0], [xb, y0], [xb, y0 + hR], [xa, y0 + hL]], { fill: COLORS.result, opacity: 0.18, stroke: COLORS.result, width: 1.1 }));
      const texts = (tag = '') => [sym('σ', '', ` = ${fx(leftMax ? sp.sigmaMax : sp.sigmaMin)}${leftMax ? tag : ''}`), sym('σ', '', ` = ${fx(leftMax ? sp.sigmaMin : sp.sigmaMax)}${leftMax ? '' : tag}`)];
      const both = ([a, b]) => xb - xa > textWidth(a.plain, fsS, 600) + textWidth(b.plain, fsS, 600) + 10;
      // gehört σ_max zu einem anderen Fall als die Ausmitte, steht er dabei (wenn Platz ist)
      const tagged = sigmaDiffers(spTop) ? texts(` (${spTop.sigmaCase === 'withoutQ' ? L('ohne q', 'without q') : L('mit q', 'with q')})`) : null;
      const [lText, rText] = tagged && both(tagged) ? tagged : texts();
      const ty = y0 + hMax + fsS + 2;
      res.push(textSvg(xa, ty, lText.svg, { size: fsS, color: COLORS.result, cls: 'gb-res-text', weight: 600 }));
      if (both([lText, rText])) {
        res.push(textSvg(xb, ty, rText.svg, { size: fsS, color: COLORS.result, cls: 'gb-res-text', weight: 600, anchor: 'end' }));
      }
      placer.add(xa - 2, y0, xb + 2, ty + 3);
      yBelow = ty + 6;
    }
    // Kippachse
    const axis = wallRes && wallRes.axis;
    if (axis && fin(axis.x)) {
      const px = X(axis.x);
      // auf der Sohle: bei geneigter Sohle liegt die Achse hinter der Spornspitze tiefer (axis.y < 0)
      const yAxis = Y(Math.min(0, num(axis.y, 0)));
      mid.push(`<g class="gb-axis"><circle cx="${r1(px)}" cy="${r1(yAxis)}" r="4.6" fill="${COLORS.paper}" stroke="${COLORS.active}" stroke-width="1.8"/><circle cx="${r1(px)}" cy="${r1(yAxis)}" r="1.6" fill="${COLORS.active}"/></g>`);
      const label = narrow ? 'K' : L('Kippachse', 'overturning axis');
      const w = textWidth(label, fsS, 600);
      const leftSide = axis.x < geo.b / 2;
      const cand = [
        { x: px - 8, y: yAxis + 4, anchor: 'end' }, { x: px + 8, y: yAxis + 4, anchor: 'start' },
        { x: leftSide ? px - 8 : px + 8, y: yAxis + fsS + 6, anchor: leftSide ? 'end' : 'start' },
        { x: leftSide ? px - 5 : px + 5, y: yBelow + fsS, anchor: leftSide ? 'start' : 'end' },
      ].map((c) => ({ ...c, box: textBox(c.x, c.y, w, fsS, c.anchor) }));
      // nicht in den Koten-Korridor links und nicht über den rechten Rand hinaus
      const fits = (c) => c.box.x0 >= xLeftSoil + 2 && c.box.x1 <= width - padR;
      const spot = placer.take((leftSide ? cand : [cand[1], cand[0], cand[2], cand[3]]).filter(fits)) || cand[3];
      over.push(textSvg(spot.x, spot.y, esc(label), { size: fsS, color: COLORS.active, cls: 'gb-axis-text', weight: 600, anchor: spot.anchor, halo: true }));
      if (spot === cand[3]) yBelow += fsS + 4;
    }
    // Masskette unter dem Fundament: b_L | b_W | b_R, darunter die Gesamtbreite
    const yDim = yBelow + 16;
    const chain = [];
    const hChain = (list, yy) => {
      chain.push(dimLine(X(list[0]) - DIM_STYLE.lineOver, yy, X(list[list.length - 1]) + DIM_STYLE.lineOver, yy));
      list.forEach((v) => {
        chain.push(extLine(X(v), yy - DIM_STYLE.extOver, X(v), yy + DIM_STYLE.extOver));
        chain.push(dimSlash(X(v), yy, false));
      });
      const tight = []; // Teilmasse ohne Platz für ihre Zahl (Wand 0.15 m): Zahl darunter, mit Hinweislinie zu ihrem Abschnitt
      for (let i = 0; i + 1 < list.length; i++) {
        const label = fixed(list[i + 1] - list[i], 2);
        const xm = (X(list[i]) + X(list[i + 1])) / 2;
        if (dimFits(list[i], list[i + 1]) || list.length === 2) chain.push(textSvg(xm, yy - DIM_STYLE.textGap, label, { size: fsS, color: DIM_STYLE.text, cls: 'dim-text', anchor: 'middle' }));
        else tight.push({ label, xm, x: xm, w: textWidth(label, fsS) });
      }
      // Nachbarn gleichmässig auseinanderschieben, bis jede Zahl für sich steht (höchstens drei Teilmasse)
      for (let k = 0; k < 40; k++) {
        for (let i = 0; i + 1 < tight.length; i++) {
          const miss = (tight[i].w + tight[i + 1].w) / 2 + 6 - (tight[i + 1].x - tight[i].x);
          if (miss <= 0) continue;
          tight[i].x -= miss / 2;
          tight[i + 1].x += miss / 2;
        }
      }
      for (const t of tight) {
        const x = clamp(t.x, padL + t.w / 2, width - padR - t.w / 2);
        chain.push(extLine(t.xm, yy, x, yy + 9).replace('class="', 'class="gb-dim-leader '));
        chain.push(textSvg(x, yy + fsS + 8.5, t.label, { size: fsS, color: DIM_STYLE.text, cls: 'dim-text', anchor: 'middle' }));
      }
    };
    hChain(dimXs, yDim);
    if (dimTotal) hChain([0, geo.b], yDim + dimTotalDrop);
    over.push(`<g class="gb-dims">${chain.join('')}</g>`);
  }

  // ------------------------------------------------------------ Schichtbeschriftung (γ, φ, c)
  // Was in der Skizze keinen Platz hat, steht vollständig in einer Liste über der Fusszeile, je mit einem Farbfeld:
  // Schichten mit ihren Kennwerten und Angaben zu den Druckflächen (e_c, Mindesterddruck)
  const listed = []; // { svg, plain, key(box) → SVG des Farbfelds }
  const listedMin = [];
  const listedCohesion = []; // je eigene Liste: kurze Einträge brauchen schmalere Spalten
  {
    // side 'a' (rechts der Wand) oder 'p' (links unter der Sohle); first: oberste Schicht der Seite (reicht bis ans Gelände)
    const label = (band, side, first) => {
      const act = side === 'a';
      const zTop = act ? band.z0 : Math.max(band.z0, H);
      const zBot = Math.min(band.z1, zShow);
      const yB = Math.min(y(band.z1), yShow);
      const surface = (x) => (act ? yTerrain(x) : ySole(x));
      // seitliche Grenzen der Schicht: Erdseite bzw. Luftseite der Wand über die ganze Schichthöhe
      const xMin = act ? (geo ? xB0 + 3 : Math.max(xBack(Math.max(zTop, 0)), xBack(Math.min(zBot, zFoot))) + 4) : xLeftSoil + 4;
      const xMax = act ? xSecR - 6 : Math.min(leftEdgeAt(Math.min(zTop, zFoot)), leftEdgeAt(Math.min(zBot, zFoot))) - 5;
      const l = band.layer;
      const partsText = [`γ = ${plainText(l.gamma)}`, `φ = ${plainText(l.phi)}°`];
      if (fin(l.c) && l.c > 0) partsText.push(`c = ${plainText(l.c)}`);
      const one = `${band.nr}: ${partsText.join(' · ')}`;
      const anchors = act
        ? [{ x: xMax - 1, anchor: 'end' }, ...(geo ? [{ x: xO + geo.b * scale - 9, anchor: 'end' }] : []), { x: xMin + 4, anchor: 'start' }, { x: (xMin + xMax) / 2, anchor: 'middle' }]
        : [{ x: xMin + 1, anchor: 'start' }, { x: xMax, anchor: 'end' }];
      const cands = [];
      const pushAt = (at, lines, size, frac) => {
        const w = Math.max(...lines.map((t) => textWidth(t, size)));
        const xl = at.anchor === 'end' ? at.x - w : at.anchor === 'middle' ? at.x - w / 2 : at.x;
        if (xl < xMin - 0.5 || xl + w > xMax + 0.5) return;
        // obere Grenze an dieser Stelle: geneigtes Gelände bzw. geneigte Sohle bei der obersten Schicht
        const yA = Math.max(first ? Math.max(surface(xl), surface(xl + w)) + 5 : y(zTop), yTopClip + 4);
        const room = yB - yA;
        const hBlock = lines.length * (size + 2.5);
        if (hBlock > room + 2) return;
        const y0 = clamp(yA + (room - hBlock) * frac, yA + 1, yB - hBlock - 1);
        cands.push({ lines, size, x: at.x, anchor: at.anchor, y0, box: { x0: xl - 2, y0, x1: xl + w + 2, y1: y0 + hBlock } });
      };
      const push = (lines, size, fracs) => fracs.forEach((frac) => anchors.forEach((at) => pushAt(at, lines, size, frac)));
      const stackedLines = [`${band.nr}: ${partsText[0]}`, ...partsText.slice(1)];
      push([one], fs, [0.5, 0.25, 0.75, 0.04, 0.96]);
      if (fs > fsS) push([one], fsS, [0.5, 0.25, 0.75, 0.04, 0.96]);
      push(stackedLines, fsS, [0.5, 0.25, 0.75, 0.04, 0.96]);
      // schmale Lücke zwischen Wand, Ebene und Kräften: an jeder Stelle der Schicht versuchen
      const spread = (lines, step) => {
        const w = Math.max(...lines.map((t) => textWidth(t, fsS)));
        const ats = [];
        for (let x = xMin + 1; x + w <= xMax; x += step) ats.push({ x, anchor: 'start' });
        [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9, 0, 1].forEach((frac) => ats.forEach((at) => pushAt(at, lines, fsS, frac)));
      };
      spread(stackedLines, 4);
      let spot = placer.take(cands);
      if (!spot) {
        // Kein Platz für alle Kennwerte: nie nur einen Teil davon zeigen („2: φ = 25°“ ohne γ und c las sich wie die ganze
        // Angabe). Sie stehen vollständig in der Liste unter der Skizze, in der Schicht steht die Nummer, wo sie hinpasst
        const text = `${act ? '' : `${L('passiv', 'passive')} `}${one}`;
        listed.push({ svg: ital(esc(text)), plain: text, key: (box) => [...soilFill(box, l), polySvg('gb-layer-swatch', box, { stroke: COLORS.layerLine, width: 0.7 })].join('') });
        cands.length = 0;
        push([String(band.nr)], fsS, [0.5, 0.25, 0.75, 0.04, 0.96]);
        spread([String(band.nr)], 6);
        spot = placer.take(cands);
      }
      if (!spot) return;
      // Schild in Papierfarbe: trägt die Schrift auf dunklen Schichten und über der Signatur (Kontrast)
      over.push(plateSvg({ x0: spot.box.x0 - 2, y0: spot.box.y0 - 1.5, x1: spot.box.x1 + 2, y1: spot.box.y1 + 0.5 }, tb ? S.plate || 0.86 : 0.5));
      spot.lines.forEach((t, i) => {
        over.push(textSvg(spot.x, spot.y0 + (i + 1) * (spot.size + 2.5) - 3, ital(esc(t)), { size: spot.size, color: COLORS.layerInk, cls: 'gb-in', anchor: spot.anchor }));
      });
    };
    actBands.forEach((band, index) => label(band, 'a', index === 0));
    pasBands.forEach((band, index) => {
      if (!pasLayers.length) return; // gleiche Schichten wie rechts: dort beschriftet
      label(band, 'p', index === 0);
    });
  }
  // Neigungen der Passivseite: nach den Schichtschildern, im freien Platz (sonst breit dort, wo am wenigsten verdeckt ist)
  for (const item of pAngles) {
    let spot = placer.take(item.cands);
    if (!spot && (narrow || !item.cands.length)) continue; // Handy bzw. keine Stelle im Bild (α_p bei kleiner Einbindung, Prüfrunde 10.12.2026): kein freier Platz – Winkel weglassen (steht in der Eingabe), statt Kippachse oder Koten zu verdecken
    if (!spot) {
      spot = item.cands.reduce((best, c) => (placer.cost(c.box) < placer.cost(best.box) ? c : best));
      placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
    }
    mid.push(...item.arcs);
    over.push(textSvg(spot.lx, spot.ly, item.label.svg, { size: fsS, color: COLORS.ink, cls: 'gb-angle-text gb-angle-p', anchor: 'end', halo: true }));
  }

  // ------------------------------------------------------------ Koten im Korridor links der Wand
  {
    const marks = [];
    for (const item of levelList) {
      if (item.lane < 0) continue;
      const yy = y(item.z);
      const tip = xLeftSoil - 8 - item.lane * laneW;
      const label = levelText(item.z);
      marks.push(`<g class="gb-level"><path d="M${r1(tip - 4.5)},${r1(yy - 7)}h9l-4.5,7z" fill="none" stroke="${COLORS.ink}" stroke-width="1"/>`
        + `<line x1="${r1(tip - 6)}" y1="${r1(yy)}" x2="${r1(tip + 6)}" y2="${r1(yy)}" stroke="${COLORS.ink}" stroke-width="1"/>`
        + `${textSvg(tip - 7, yy - 2, label, { size: fsS, anchor: 'end', color: COLORS.ink, cls: 'gb-level-text' })}</g>`);
      placer.add(tip - 9 - textWidth(label, fsS), yy - fsS - 1, tip + 6, yy + 2);
    }
    over.push(`<g class="gb-levels">${marks.join('')}</g>`);
  }

  // ------------------------------------------------------------ Massketten links
  {
    const out = [];
    const xD1 = padL + dimW - 9;
    const vChain = (x, zs, labels, color = null, always = false) => {
      const ys = zs.map(y);
      const opt = color ? { color } : {};
      out.push(dimLine(x, ys[0] - DIM_STYLE.lineOver, x, ys[ys.length - 1] + DIM_STYLE.lineOver, opt));
      ys.forEach((yy) => {
        out.push(color ? lineSvg('gb-res-ext', x - DIM_STYLE.extOver, yy, x + DIM_STYLE.extOver, yy, color, { width: 1 }) : extLine(x - DIM_STYLE.extOver, yy, x + DIM_STYLE.extOver, yy));
        out.push(dimSlash(x, yy, true, opt));
      });
      for (let i = 0; i + 1 < ys.length; i++) {
        const options = Array.isArray(labels[i]) ? labels[i] : [labels[i]];
        let label = options.find((item) => item && ys[i + 1] - ys[i] > textWidth(item.plain, fsS, color ? 600 : 0) + 6);
        let ym = (ys[i] + ys[i + 1]) / 2;
        if (!label && always) {
          // kürzeste Fassung, über die Kette hinaus: in der Spalte der Massketten steht sonst nichts
          const last = options[options.length - 1];
          const half = last ? textWidth(last.plain, fsS, color ? 600 : 0) / 2 + 3 : Infinity;
          if (2 * half < height - footRoom - 4) {
            label = last;
            ym = clamp(ym, half + 2, height - footRoom - half);
          }
        }
        if (!label) continue;
        out.push(textSvg(x - DIM_STYLE.textGap, ym, label.svg, { size: fsS, color: color || DIM_STYLE.text, cls: color ? 'gb-res-text' : 'dim-text', anchor: 'middle', rot: -90, weight: color ? 600 : 0 }));
      }
    };
    const plainLabel = (text) => ({ svg: ital(esc(text)), plain: text });
    const zs = [0, H];
    const labels = [validH ? [plainLabel(`H = ${fixed(H, 2)}`), plainLabel(fixed(H, 2))] : [plainLabel('H = –'), plainLabel('–')]];
    if (zFoot - H > 1e-6) {
      zs.push(zFoot);
      // Stützmauer: T folgt aus der Mauerhöhe und H, ohne gültiges H also unbekannt
      const depth = sheetGov && T < sheetGov.T - 1e-6 ? fixedShort(T, sheetGov.T, 2) : fixed(zFoot - H, 2); // zu kurz: neben T_massg sichtbar kleiner
      labels.push(validH || !geo ? [plainLabel(`T = ${depth}`), plainLabel(depth)] : [plainLabel('T = –'), plainLabel('–')]);
    }
    if (u > 1e-6) {
      zs.unshift(-u);
      labels.unshift([plainLabel(`u = ${fixed(u, 2)}`), plainLabel(fixed(u, 2))]);
    }
    if (chains > 0 && !(sheetGov && narrow)) vChain(xD1, zs, labels);
    if (sheetGov) {
      // Bemessungswerte der Spundwand mit den Zeichen des Lösungswegs: Profillänge L_Profil = u + H + T_massg und
      // massgebende Einbindetiefe T_massg (nicht „L“ und „T_erf“ – die heissen im Lösungsweg anders; Prüfung 06.12.2026, A1)
      // Mindestmasse aufgerundet wie Kopf und Karte (verdict.js fixedUp)
      const full = sym('L', L('Profil', 'section'), ` = ${fxUp(sheetGov.L)} m · `);
      const tReq = sym('T', L('massg', 'gov'), ` = ${fxUp(sheetGov.T)} m`);
      const both = { svg: full.svg + tReq.svg, plain: full.plain + tReq.plain };
      const short = sym('L', L('Profil', 'section'), ` = ${fxUp(sheetGov.L)} m`);
      const g0 = out.length;
      vChain(narrow ? xD1 : xD1 - 24, [-u, H + sheetGov.T], [[both, short]], COLORS.result, true);
      const group = out.splice(g0).join('');
      res.push(`<g class="gb-res gb-sheet-result">${group}</g>`);
      if (Math.abs(sheetGov.T - T) * scale > 1.5) {
        res.push(lineSvg('gb-res gb-foot-required', leftEdgeAt(H + sheetGov.T) - 12, y(H + sheetGov.T), xBack(H + sheetGov.T) + 12, y(H + sheetGov.T), COLORS.result, { width: 1.6, dash: '5 3' }));
      }
    } else if (chains > 1 && zs.length > 2 && (validH || geo)) {
      vChain(xD1 - 24, [zs[0], zs[zs.length - 1]], [plainLabel(fixed(zs[zs.length - 1] - zs[0], 2))]);
    }
    over.push(`<g class="gb-dims">${out.join('')}</g>`);
  }

  // ------------------------------------------------------------ Druckflächen
  let axisX = null;
  let waterX = null;
  if (showPressure) {
    const zoneL = stacked ? padL + levelTextW + 12 : xSecR + gapD;
    const zoneR = stacked ? Math.min(width - padR, zoneL + 560) : width - padR;
    const labR = Math.max(26, textWidth(fx(88.88), fsS) + 8);
    const hasPassive = !!passive;
    const labL = hasPassive ? Math.max(26, textWidth(fx(888.88), fsS) + 8) : 4;
    const avail = Math.max(40, zoneR - zoneL - labR - labL);
    const posMax = (list) => Math.max(0, ...list.filter(fin));
    const maxA = active ? posMax(active.parts.flatMap((p) => [p.eTop, p.eBottom, usedTop(p), usedBottom(p), p.sigmaC])) : 0;
    const maxP = passive ? posMax(passive.parts.flatMap((p) => [p.eTop + num(p.sigmaC), p.eBottom + num(p.sigmaC), usedTop(p), usedBottom(p)])) : 0;
    const maxW = water ? posMax(water.parts.flatMap((p) => [p.eTop, p.eBottom])) : 0;
    const zTopD = Math.min(...[active, passive, water].filter(Boolean).flatMap((s) => s.parts.map((p) => p.top)));
    const zBotD = Math.max(...[active, passive, water].filter(Boolean).flatMap((s) => s.parts.map((p) => p.bottom)));
    const labels = []; // { x, y, text, anchor, color, cls } – nach den Flächen gesetzt
    // Randwert an der Stelle (x, yy) des Flächenrands: where 'top' unter, 'bottom' über der Schichtgrenze; fig nennt die
    // Figur (Erddruck, Erdwiderstand, Wasser), zu der er gehört
    const ordinate = (x, yy, value, side, color, where, fig = side > 0 ? 'a' : 'p') => {
      if (!fin(value) || Math.abs(value) < 0.5 * Math.pow(10, -decimals)) return;
      labels.push({ x: x + (side > 0 ? 4 : -4), y: where === 'top' ? yy + fsS + 1.5 : yy - 2.5, text: fx(Math.abs(value)), anchor: side > 0 ? 'start' : 'end', color, soft: true, px: x, py: yy, side, where, fig, value: Math.abs(value) });
    };
    const headers = [];
    const header = (x, label, anchorSide, color) => headers.push({ x, label, anchorSide, color });
    const guides = new Set();
    const arrows = [];
    const minLines = []; // Mindesterddruck: Linie (x0, y0)–(x1, y1), value Endwert (null: steht schon als Randwert da), room Breite
    const minLine = (line) => {
      const last = minLines[minLines.length - 1];
      // über eine Teilung der Schicht (GWS) hinweg dieselbe Linie: einmal beschriften
      if (last && Math.abs(last.y1 - line.y0) < 0.5 && Math.abs(last.x1 - line.x0) < 0.5) Object.assign(last, { x1: line.x1, y1: line.y1, value: line.value, room: line.room });
      else minLines.push(line);
    };
    const runs = []; // Kohäsionsstreifen: { x, w, side, yt, yb, sigmaC }
    const cohesionRun = (x, w, side, yt, yb, sigmaC) => {
      const last = runs[runs.length - 1];
      if (last && last.side === side && Math.abs(last.sigmaC - sigmaC) < 1e-9 && Math.abs(last.yb - yt) < 0.5) last.yb = yb;
      else runs.push({ x, w, side, yt, yb, sigmaC });
    };

    if (pressure === 'overlay') {
      // ---- überlagert: eine Achse, Belastung nach rechts, Überschuss des Erdwiderstands nach links
      const segs = netSegments(active, passive, water);
      const maxPos = posMax(segs.flatMap((s) => [s.v0, s.v1]));
      const maxNeg = posMax(segs.flatMap((s) => [-s.v0, -s.v1]));
      const share = maxNeg > 0 ? (maxPos > 0 ? clamp(maxNeg / (maxPos + maxNeg), 0.22, 0.78) : 1) : 0;
      const total = zoneR - zoneL - labR - (maxNeg > 0 ? labL : 4);
      // Beide Kraftbeschriftungen sollen neben der Achse Platz haben: Rechts blieben mit viel Erdwiderstand nur wenige
      // Pixel, das Schild von „E_ah = …“ löschte dort ein Stück der Achse. Dann rückt sie (Fläche etwas schmaler)
      const forceW = (base, side) => (side && fin(side.E) && fin(side.z) && side.E > 0
        ? Math.max(textWidth(`${base} = ${fx(side.E)}${narrow ? '' : ' kN/m'}`, fsS, 700), narrow ? 0 : textWidth(`z = ${fx(side.z)} m`, fsS)) + 9 : 0);
      const needR = Math.max(forceW('Eah', active), forceW('W', water)) - labR - (padR - 3);
      const needL = forceW('Eph', passive) - labL;
      const shared = maxPos > 0 && maxNeg > 0 && needL + needR <= total;
      const leftW = shared ? clamp(total * share, Math.max(0, needL), total - Math.max(0, needR)) : total * share;
      const rightW = total - leftW;
      const k = Math.min(maxPos > 0 ? rightW / maxPos : Infinity, maxNeg > 0 ? leftW / maxNeg : Infinity);
      const kk = fin(k) ? k : 1;
      axisX = zoneL + (maxNeg > 0 ? labL : 4) + leftW;
      let prev = null;
      for (const s of segs) {
        const pos = s.v0 > EPS || s.v1 > EPS;
        const neg = s.v0 < -EPS || s.v1 < -EPS;
        guides.add(s.z0);
        guides.add(s.z1);
        if (!pos && !neg) {
          prev = s;
          continue;
        }
        const color = pos ? COLORS.active : COLORS.passive;
        res.push(areaSvg(`${pos ? 'gb-area-active' : 'gb-area-passive'} gb-area-net`, [[axisX, yD(s.z0)], [axisX + s.v0 * kk, yD(s.z0)], [axisX + s.v1 * kk, yD(s.z1)], [axisX, yD(s.z1)]], color, pos ? 'active' : 'passive'));
        const side = pos ? 1 : -1;
        if (!prev || Math.abs(prev.v1 - s.v0) > 0.5 * Math.pow(10, -decimals) || Math.abs(prev.z1 - s.z0) > 1e-6) ordinate(axisX + s.v0 * kk, yD(s.z0), s.v0, side, color, 'top');
        ordinate(axisX + s.v1 * kk, yD(s.z1), s.v1, side, color, 'bottom');
        prev = s;
      }
      const name = passive ? { svg: `${sym('e', 'ah').svg}${water ? ` + ${italic('w')}` : ''} − ${sym('e', 'ph').svg}`, plain: `eah${water ? ` + ${italic('w')}` : ''} − eph` }
        : { svg: `${sym('e', mode === 'atRest' ? '0' : 'ah').svg}${water ? ` + ${italic('w')}` : ''}`, plain: `eah${water ? ` + ${italic('w')}` : ''}` };
      header(axisX, name, maxNeg > 0 && leftW > 60 ? 'middle' : 'start', COLORS.ink);
      if (active && fin(active.E) && fin(active.z) && active.E > 0) arrows.push({ side: 1, z: active.z, base: 'E', sub: mode === 'atRest' ? '0h' : 'ah', E: active.E, color: COLORS.active, x: axisX, reach: rightW });
      if (passive && fin(passive.E) && fin(passive.z) && passive.E > 0) arrows.push({ side: -1, z: passive.z, base: 'E', sub: 'ph', E: passive.E, color: COLORS.passive, x: axisX, reach: leftW });
      if (water && fin(water.E) && fin(water.z) && water.E > 0) arrows.push({ side: 1, z: water.z, base: 'W', sub: '', E: water.E, color: COLORS.water, x: axisX, reach: rightW });
    } else {
      // ---- normal / Kohäsion integriert: Erdwiderstand links der Achse, Erddruck rechts, Wasser auf eigener Achse
      const integrated = pressure === 'cohesion';
      const pw = hasPassive ? avail * (active || water ? 0.3 : 0.9) : 0;
      const rest = avail - pw;
      const gapW = water && maxW > 0 && active ? labR + 6 : 0;
      let kA = maxA + maxW > 0 ? Math.max(0.01, (rest - gapW) / (maxA + maxW)) : 1;
      if (water && maxW > 0 && maxA > 0 && fin(water.E) && fin(water.z) && water.E > 0) {
        // Die Beschriftung der Wasserkraft steht rechts der Wasserachse, nicht quer über ihr: Reicht der Platz bis zum
        // Rand nicht, rückt die Achse nach links (die Flächen werden etwas schmaler, höchstens um ein Drittel)
        const need = Math.max(textWidth(`W = ${fx(water.E)}${narrow ? '' : ' kN/m'}`, fsS, 700), narrow ? 0 : textWidth(`z = ${fx(water.z)} m`, fsS)) + 9 - (padR - 3);
        if (maxW * kA + labR < need) kA = Math.max(0.01, kA * 0.67, Math.min(kA, (rest - gapW - need + labR) / maxA));
      }
      const kP = maxP > 0 ? Math.min(kA, pw / maxP) : 1;
      axisX = zoneL + labL + pw;
      waterX = water && maxW > 0 ? axisX + maxA * kA + gapW : null;
      if (hasPassive && active && maxP > 0 && kP < kA * 0.98) {
        // eigener Massstab der passiven Seite: sonst bliebe vom Erddruck nur ein Strich
        const word = L('verkleinert', 'reduced scale');
        // nie breiter nach links als die Fläche selbst: Dort stehen der Endwert und am Handy die Kote (sie lagen übereinander)
        const wordW = textWidth(`eph ${word}`, fsS);
        const xEnd = Math.max(axisX - 3, Math.min(axisX - maxP * kP + wordW, zoneR + padR - 2));
        labels.push({ x: xEnd, y: yD(zBotD) + fsS + 2, text: `eph ${word}`, svg: `${sym('e', 'ph').svg} ${esc(word)}`, anchor: 'end', color: COLORS.passive, keep: true });
      }

      if (active) {
        const col = COLORS.active;
        let prevBottom = null;
        for (const p of active.parts) {
          const yt = yD(p.top);
          const yb = yD(p.bottom);
          guides.add(p.top);
          guides.add(p.bottom);
          const sigmaC = num(p.sigmaC);
          const hasC = sigmaC > EPS && active.kind !== 'atRest';
          if (integrated) {
            const a = usedTop(p);
            const b = usedBottom(p);
            if (a > EPS || b > EPS) {
              const zc = a < 0 ? p.top + ((p.bottom - p.top) * -a) / (b - a) : p.top; // Druckbeginn
              const a0 = Math.max(0, a);
              res.push(areaSvg('gb-area-active', [[axisX, yD(zc)], [axisX + a0 * kA, yD(zc)], [axisX + Math.max(0, b) * kA, yb], [axisX, yb]], col, 'active'));
              if (prevBottom === null || Math.abs(prevBottom - a0) > 0.5 * Math.pow(10, -decimals)) ordinate(axisX + a0 * kA, yD(zc), a0, 1, col, 'top');
              ordinate(axisX + Math.max(0, b) * kA, yb, b, 1, col, 'bottom');
              prevBottom = Math.max(0, b);
              if (p.governs === 'min') minLine({ x0: axisX + a0 * kA, y0: yD(zc), x1: axisX + Math.max(0, b) * kA, y1: yb, value: null, room: Math.min(a0, Math.max(0, b)) * kA });
            } else {
              prevBottom = null;
            }
          } else {
            res.push(areaSvg('gb-area-active', [[axisX, yt], [axisX + p.eTop * kA, yt], [axisX + p.eBottom * kA, yb], [axisX, yb]], col, 'active', hasC ? 0.12 : 0.2));
            if (hasC) {
              res.push(cohesionSvg(axisX, yt, sigmaC * kA, yb - yt));
              cohesionRun(axisX, sigmaC * kA, 1, yt, yb, sigmaC);
              if (p.governs === 'min' && p.min && fin(p.min.top) && fin(p.min.bottom)) {
                res.push(lineSvg('gb-res gb-min-line', axisX + p.min.top * kA, yt, axisX + p.min.bottom * kA, yb, col, { width: 1.3, dash: '5 3' }));
                minLine({ x0: axisX + p.min.top * kA, y0: yt, x1: axisX + p.min.bottom * kA, y1: yb, value: p.min.bottom, room: sigmaC * kA });
              }
            }
            if (prevBottom === null || Math.abs(prevBottom - p.eTop) > 0.5 * Math.pow(10, -decimals)) ordinate(axisX + p.eTop * kA, yt, p.eTop, 1, col, 'top');
            ordinate(axisX + p.eBottom * kA, yb, p.eBottom, 1, col, 'bottom');
            prevBottom = p.eBottom;
          }
        }
        header(axisX + 3, sym('e', active.kind === 'atRest' ? '0' : 'ah'), 'start', col);
        if (fin(active.E) && fin(active.z) && active.E > 0) arrows.push({ side: 1, z: active.z, base: 'E', sub: active.kind === 'atRest' ? '0h' : 'ah', E: active.E, color: col, x: axisX, reach: maxA * kA });
      }
      if (passive) {
        const col = COLORS.passive;
        let prevBottom = null;
        for (const p of passive.parts) {
          const yt = yD(p.top);
          const yb = yD(p.bottom);
          guides.add(p.top);
          guides.add(p.bottom);
          const sigmaC = Math.max(0, num(p.sigmaC));
          const a = sigmaC + p.eTop;
          const b = sigmaC + p.eBottom;
          if (!integrated && sigmaC > EPS) {
            res.push(areaSvg('gb-area-passive', [[axisX - sigmaC * kP, yt], [axisX - a * kP, yt], [axisX - b * kP, yb], [axisX - sigmaC * kP, yb]], col, 'passive'));
            res.push(cohesionSvg(axisX - sigmaC * kP, yt, sigmaC * kP, yb - yt));
            cohesionRun(axisX - sigmaC * kP, sigmaC * kP, -1, yt, yb, sigmaC);
          } else {
            res.push(areaSvg('gb-area-passive', [[axisX, yt], [axisX - a * kP, yt], [axisX - b * kP, yb], [axisX, yb]], col, 'passive'));
          }
          if (prevBottom === null || Math.abs(prevBottom - a) > 0.5 * Math.pow(10, -decimals)) ordinate(axisX - a * kP, yt, a, -1, col, 'top');
          ordinate(axisX - b * kP, yb, b, -1, col, 'bottom');
          prevBottom = b;
        }
        const yHead = yD(passive.parts[0].top);
        if (maxP > 0) labels.push({ x: axisX - 4, y: yHead - 5, text: 'eph', svg: sym('e', 'ph').svg, anchor: 'end', color: col, weight: 600, keep: true });
        if (fin(passive.E) && fin(passive.z) && passive.E > 0) arrows.push({ side: -1, z: passive.z, base: 'E', sub: 'ph', E: passive.E, color: col, x: axisX, reach: maxP * kP });
      }
      if (water && waterX !== null) {
        const col = COLORS.water;
        let prevBottom = null;
        for (const p of water.parts) {
          const yt = yD(p.top);
          const yb = yD(p.bottom);
          guides.add(p.top);
          guides.add(p.bottom);
          res.push(areaSvg('gb-area-water', [[waterX, yt], [waterX + p.eTop * kA, yt], [waterX + p.eBottom * kA, yb], [waterX, yb]], col, 'water'));
          if (prevBottom === null || Math.abs(prevBottom - p.eTop) > 0.5 * Math.pow(10, -decimals)) ordinate(waterX + p.eTop * kA, yt, p.eTop, 1, col, 'top', 'w');
          ordinate(waterX + p.eBottom * kA, yb, p.eBottom, 1, col, 'bottom', 'w');
          prevBottom = p.eBottom;
        }
        res.push(lineSvg('gb-res gb-axis-line', waterX, yD(water.parts[0].top), waterX, yD(water.parts[water.parts.length - 1].bottom), COLORS.ink, { width: 2 }));
        labels.push({ x: waterX + 3, y: yD(water.parts[0].top) - 5, text: 'w', svg: italic('w'), anchor: 'start', color: col, weight: 600, keep: true });
        if (fin(water.E) && fin(water.z) && water.E > 0) arrows.push({ side: 1, z: water.z, base: 'W', sub: '', E: water.E, color: col, x: waterX, reach: maxW * kA });
      }
      if (!active && !passive && water && waterX === null) waterX = axisX;
    }

    // Bezugsachse und Schichtgrenzen als feine Hilfslinien bis zum Schnitt
    const guideSvg = [...guides].filter((z) => fin(z)).map((z) => lineSvg('gb-guide', stacked ? zoneL : xSecR + 2, yD(z), zoneR, yD(z), COLORS.guide, { width: 0.7, dash: '2 3' })).join('');
    if (stacked) {
      // eigene Tiefenangaben, weil die Flächen nicht mehr neben dem Schnitt stehen
      let last = -Infinity;
      for (const z of [...guides].filter(fin).sort((p, q) => p - q)) {
        if (yD(z) - last < fsS + 3) continue;
        last = yD(z);
        res.push(textSvg(zoneL - 4, yD(z) + fsS * 0.35, levelText(z), { size: fsS, color: COLORS.muted, cls: 'gb-muted gb-depth', anchor: 'end' }));
      }
    }
    res.unshift(`<g class="gb-res gb-guides">${guideSvg}</g>`);
    res.push(lineSvg('gb-res gb-axis-line', axisX, yD(zTopD), axisX, yD(zBotD), COLORS.ink, { width: 2 }));

    // Kopf über der Achse: Name und Einheit
    for (const h of headers) {
      const unit = ' [kN/m²]';
      const w = textWidth(h.label.plain + unit, fsS, 600);
      let x = h.x;
      let anchorSide = h.anchorSide;
      // neben dem Kopf „w“ der Wasserdruckfigur: nach links schieben, solange der Schnitt frei bleibt
      const limit = waterX !== null && waterX > x && x + w > waterX ? waterX - 3 : zoneR;
      const free = limit - w > (stacked ? 2 : xSecR + 4);
      if (anchorSide === 'start' && x + w > (free ? limit : zoneR)) {
        x = free ? limit : zoneR;
        anchorSide = 'end';
      }
      const yy = yD(zTopD) - 6;
      res.push(textSvg(x, yy, `${h.label.svg}<tspan font-weight="400" fill="${COLORS.muted}">${unit}</tspan>`, { size: fsS, color: h.color, cls: 'gb-res-text gb-head', weight: 600, anchor: anchorSide }));
      placer.add(...Object.values(textBox(x, yy, w, fsS, anchorSide)));
    }

    // Resultierende: Pfeil zur Achse auf der Höhe z, dazu Betrag und Lage
    for (const a of arrows) {
      const yy = yD(a.z);
      // Erdwiderstand mit vielen Randwerten: längerer Pfeil, damit die Hinweislinie zu „E_ph = …“ links an ihnen vorbeiführt
      const many = a.side < 0 && labels.filter((item) => item.soft && item.fig === 'p').length > 3;
      const len = clamp(a.reach + (many ? labL - 5 : 14), 34, a.side > 0 ? zoneR - a.x - 4 : a.x - zoneL - 2);
      if (!(len > 12)) continue;
      const tail = a.x + a.side * len;
      res.push(arrowSvg('gb-res gb-resultant', tail, yy, a.x + a.side * 1.5, yy, a.color, tb ? { width: 2.6, head: 10 } : { width: 2.2, head: 9 }));
      // Spitze an der Achse, Schaft schmaler: Dicht unter einer Schichtgrenze hat so noch deren Randwert Platz
      const neck = a.x + a.side * 12;
      placer.add(Math.min(neck, a.x), yy - 3, Math.max(neck, a.x), yy + 3);
      placer.add(Math.min(tail, neck), yy - 1.8, Math.max(tail, neck), yy + 1.8);
      a.tail = tail;
      a.y = yy;
    }
    // Kohäsionsstreifen beschriften: neben dem Streifen in der Fläche, sonst im Streifen, sonst ausserhalb der Achse
    for (const run of runs) {
      const cl = sym('e', 'c', ` = ${fx(run.sigmaC)}`); // e_c wie im Lösungsweg (Ordinate, nicht Spannung im Boden)
      const ym = (run.yt + run.yb) / 2 + fsS * 0.35;
      const outer = run.side > 0 ? run.x + run.w : run.x; // Rand des Streifens zur Fläche hin
      labels.push({
        x: outer + run.side * 4, y: ym, text: cl.plain, svg: cl.svg, anchor: run.side > 0 ? 'start' : 'end', color: COLORS.cohesion, weight: 600,
        alts: [{ x: run.x + run.w / 2, y: ym, anchor: 'middle' }, { x: outer + run.side * 4, y: run.yt + fsS + 3, anchor: run.side > 0 ? 'start' : 'end' }, { x: outer + run.side * 4, y: run.yb - 4, anchor: run.side > 0 ? 'start' : 'end' },
          ...[0.3, 0.7, 0.15, 0.85].map((f) => ({ x: outer + run.side * 4, y: run.yt + f * (run.yb - run.yt) + fsS * 0.35, anchor: run.side > 0 ? 'start' : 'end' }))],
        run,
      });
    }
    // Liegt ein Rechteck auf einer Druckfläche (Mitte zwischen zwei ihrer Ränder)?
    const onFigure = (box) => {
      const cx = (box.x0 + box.x1) / 2;
      const cy = (box.y0 + box.y1) / 2;
      let n = 0;
      for (const [x1, y1, x2, y2] of areaEdges) if ((y1 > cy) !== (y2 > cy) && cx < x1 + ((x2 - x1) * (cy - y1)) / (y2 - y1)) n++;
      return n % 2 === 1;
    };
    // Kreuzt ein Rechteck einen Umriss der Druckflächen?
    const crossings = (box) => {
      const inner = { x0: box.x0 + 1.5, y0: box.y0 + 1.5, x1: box.x1 - 1.5, y1: box.y1 - 1.5 };
      let n = 0;
      for (const seg of areaEdges) {
        if (Math.max(seg[1], seg[3]) < inner.y0 || Math.min(seg[1], seg[3]) > inner.y1) continue;
        if (segmentHitsBox(seg, inner)) n++;
      }
      return n;
    };
    // Flächennamen („e_ph“, „w“) stehen fest: zuerst belegen, damit Kräfte und Randwerte ihnen ausweichen
    for (const item of labels) {
      if (!item.keep) continue;
      const box = textBox(item.x, item.y, textWidth(item.text, fsS, item.weight || 0), fsS, item.anchor, 1);
      placer.add(box.x0, box.y0, box.x1, box.y1);
      item.fixed = true;
    }
    // Bezugsachsen der Druckflächen (Erddruck/Erdwiderstand, Wasser): [x, y oben, y unten]
    const axes = [[axisX, yD(zTopD), yD(zBotD)]];
    if (pressure !== 'overlay' && water && waterX !== null && waterX !== axisX) axes.push([waterX, yD(water.parts[0].top), yD(water.parts[water.parts.length - 1].bottom)]);
    const onAxis = (box) => axes.some(([x, y0, y1]) => x > box.x0 && x < box.x1 && y1 > box.y0 && y0 < box.y1);
    // Randwerte. Reihenfolge: zuerst je Figur der Endwert unten und der grösste Wert (sie stehen immer), dann die Kräfte,
    // dann die übrigen Werte an ihrem Platz, zuletzt jene ohne Platz versetzt mit einer feinen Hinweislinie.
    const ordinates = labels.filter((item) => item.soft);
    ordinates.forEach((item, i) => {
      const mine = (other) => other && other.fig === item.fig;
      const partner = item.where === 'top' ? ordinates[i + 1] : ordinates[i - 1];
      // Dünne Schicht: Der obere Wert stünde unter der oberen Grenze und damit neben der unteren (und umgekehrt) – die
      // beiden Zahlen schienen vertauscht. Dort nur mit Hinweislinie
      item.twin = ordinates.some((other) => other !== item && other.fig === item.fig && other.where !== item.where && Math.abs(other.py - item.py) < 0.5);
      item.thin = mine(partner) && partner.where !== item.where && Math.abs(partner.py - item.py) < fsS + 1;
    });
    for (const fig of ['a', 'p', 'w']) {
      const list = ordinates.filter((item) => item.fig === fig);
      if (!list.length) continue;
      const own = pressure === 'overlay' ? null : { a: active, p: passive, w: water }[fig];
      const y0 = yD(own ? own.parts[0].top : zTopD); // oberes Ende der Figur
      const y1 = Math.max(...list.map((item) => item.py));
      for (const item of list) Object.assign(item, { y0, y1 });
      list.reduce((best, item) => (item.py > best.py + 0.01 || (item.py > best.py - 0.01 && item.where === 'bottom') ? item : best)).must = true;
      list.reduce((best, item) => (item.value > best.value + EPS ? item : best)).must = true;
    }
    const settled = []; // gesetzte Randwerte ohne Hinweislinie: Sie folgen sich von oben nach unten wie ihre Stellen
    const inOrder = (item, box) => settled.every((other) => other.fig !== item.fig || (other.at < item.at ? other.box.y0 + 5 <= box.y0 : other.box.y0 >= box.y0 + 5));
    const put = (item, spot) => {
      item.done = true;
      if (spot.seg) {
        res.push(lineSvg('gb-res gb-ord-leader', item.px, item.py, spot.seg[2], spot.seg[3], item.color, { width: LINE_WEIGHTS.ext }));
        res.push(`<circle class="gb-res gb-ord-dot" cx="${r1(item.px)}" cy="${r1(item.py)}" r="1.4" fill="${item.color}"/>`);
      }
      // Schild nur, wo die Zahl auf einer schraffierten Fläche oder auf ihrem Umriss steht (die Stile mit Papiergrund und
      // der Druck setzen das Schild in textSvg selbst)
      if (!PLATE && (onHatch(spot.box) || (!tb && crossings(spot.box) > 0))) res.push(plateSvg({ x0: spot.box.x0 - 1, y0: spot.box.y0 - 0.5, x1: spot.box.x1 + 1, y1: spot.box.y1 + 0.5 }, 1));
      res.push(textSvg(spot.x, spot.y, item.content, { size: fsS, color: item.color, cls: 'gb-res-text gb-ordinate', anchor: spot.anchor, weight: item.weight || 0, halo: true }));
    };
    ordinates.forEach((item, i) => { item.at = i; item.content = esc(item.text); });
    // Platz eines Randwerts belegen: Zahl und Hinweislinie (als Kette schmaler Kästen)
    const occupy = (spot) => {
      placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
      if (!spot.seg) return spot;
      const [x1, y1, x2, y2] = spot.seg;
      const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 6));
      for (let k = 0; k < steps; k++) placer.add(x1 + ((x2 - x1) * k) / steps - 0.4, y1 + ((y2 - y1) * k) / steps - 0.4, x1 + ((x2 - x1) * (k + 1)) / steps + 0.4, y1 + ((y2 - y1) * (k + 1)) / steps + 0.4);
      return spot;
    };
    // Ein Wert des Erddrucks in der Wasserdruckfigur (oder neben ihrem Namen) läse sich als Wasserdruck
    const inWater = (item, box) => item.fig === 'a' && pressure !== 'overlay' && water && waterX !== null && waterX > axisX && box.x1 > waterX - 2 && box.y1 > yD(water.parts[0].top) - fsS - 5;
    const besideEdge = (item) => {
      if (item.thin) return null;
      const w = textWidth(item.text, fsS);
      // neben der Stelle; ein paar Pixel ausweichen, dann aber frei vom Umriss der Flächen
      const cands = [[0, 0], [0, -3], [0, 3], [4, 0], [8, 0]].map(([dx, dy]) => {
        const x = item.x + item.side * dx;
        return { x, y: item.y + dy, anchor: item.anchor, moved: !!(dx || dy), box: textBox(x, item.y + dy, w, fsS, item.anchor, 1) };
      });
      // zuletzt auf der Fläche, gleich innen an der Stelle (Schild): Rechts davon stehen die Werte der Nachbarschicht
      const xIn = item.px - item.side * 5;
      const inner = textBox(xIn, item.y, w, fsS, item.side > 0 ? 'end' : 'start', 1);
      if (!onAxis(inner) && onFigure(inner)) cands.push({ x: xIn, y: item.y, anchor: item.side > 0 ? 'end' : 'start', moved: true, box: inner });
      const spot = cands.find((c) => placer.free(c.box) && (!c.moved || crossings(c.box) === 0) && inOrder(item, c.box));
      if (!spot) return null;
      settled.push({ fig: item.fig, at: item.at, box: spot.box });
      return occupy(spot);
    };
    // Kreuzt die Hinweislinie den Umriss einer Fläche oder eine Achse? (Sie beginnt auf dem Umriss: die ersten 2 px zählen nicht)
    const crosses = ([x1, y1, x2, y2], [x3, y3, x4, y4]) => {
      if (Math.max(y1, y2) < Math.min(y3, y4) || Math.max(y3, y4) < Math.min(y1, y2) || Math.max(x1, x2) < Math.min(x3, x4) || Math.max(x3, x4) < Math.min(x1, x2)) return false;
      const side = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      return side(x1, y1, x2, y2, x3, y3) * side(x1, y1, x2, y2, x4, y4) < 0 && side(x3, y3, x4, y4, x1, y1) * side(x3, y3, x4, y4, x2, y2) < 0;
    };
    // Platz mit Hinweislinie: Zahl dx neben und dy unter der Stelle, oder null. loose: darf auf einem Umriss stehen
    const leaderSpot = (item, w, dx, dy, loose = false) => {
      const x = item.px + item.side * dx;
      const cy = item.py + dy;
      const box = textBox(x, cy + fsS * 0.29, w, fsS, item.anchor, 1);
      // neben der Figur bleiben: unter ihrem Ende läse sich die Zahl als Wert einer tieferen Stelle
      if (box.x0 < zoneL - 3 || box.x1 > zoneR + padR - 0.5 || cy < item.y0 - 6 || cy > item.y1 + 1) return null;
      if (inWater(item, box)) return null;
      if (onAxis(box) || !placer.free(box) || (!loose && crossings(box) > 0)) return null;
      const len = Math.hypot(dx - 1, dy);
      const seg = [item.px + (item.side * dx * 2) / len, item.py + (dy * 2) / len, item.side > 0 ? box.x0 : box.x1, cy];
      if (!placer.clearLine(seg) || axes.some(([ax, y0, y1]) => crosses(seg, [ax, y0, ax, y1]))) return null;
      if (!loose && areaEdges.some((edge) => crosses(seg, edge))) return null;
      return { box, seg, x, y: cy + fsS * 0.29, cy, anchor: item.anchor };
    };
    const withLeader = (item) => {
      const w = textWidth(item.text, fsS);
      let best = null;
      for (const loose of item.must ? [false, true] : [false]) {
        for (const [dx, dy, far] of LEADER_SPOTS) {
          if (best && far >= best.value) break; // nach Abstand sortiert: ab hier wird es nur weiter weg
          const spot = leaderSpot(item, w, dx, dy, loose);
          if (!spot) continue;
          // an einer Schichtgrenze steht der obere Wert der unteren Schicht unter der Grenze und umgekehrt: Vertauscht las man
          // sie falsch
          const swapped = item.twin && (item.where === 'top' ? spot.cy < item.py : spot.cy > item.py);
          const value = far + (onFigure(spot.box) ? 25 : 0) + (swapped ? 80 : 0);
          if (!best || value < best.value) best = { ...spot, value };
        }
        if (best) break;
      }
      return best && occupy(best);
    };
    // Alle Werte einer Figur in einer Spalte neben ihr, jeder mit Hinweislinie und in der Reihenfolge der Tiefe (kürzeste
    // Wege über eine Tabelle: je Wert die möglichen Höhen, der Vorgänger steht mindestens eine Zeile höher)
    const inColumn = (items, gap) => {
      const ROW = fsS + 2;
      const edge = items[0].side > 0 ? Math.max(...items.map((item) => item.px)) + gap : Math.min(...items.map((item) => item.px)) - gap;
      const columns = items.map((item) => {
        const w = textWidth(item.text, fsS);
        const out = [];
        for (let dy = -60; dy <= 60; dy += 3) {
          const spot = leaderSpot(item, w, Math.abs(edge - item.px), dy);
          if (spot) out.push({ ...spot, cost: Math.abs(dy), item });
        }
        return out;
      });
      // Beste Ketten, je letzter Platz: Eine Kette bleibt nur, wenn sie mehr Werte oder kürzere Wege hat als jede, die
      // höher endet (sonst wüchse die Tabelle mit jeder Schicht)
      const better = (p, q) => p.n > q.n || (p.n === q.n && p.total < q.total);
      let ends = [{ total: 0, n: 0, last: null }];
      for (const spots of columns) {
        const next = ends.slice();
        for (const spot of spots) {
          let best = null;
          for (const end of ends) {
            if (end.last && (end.last.cy + ROW > spot.cy || crosses(end.last.seg, spot.seg))) continue;
            if (!best || better(end, best)) best = end;
          }
          if (best) next.push({ total: best.total + spot.cost, n: best.n + 1, last: spot, before: best });
        }
        next.sort((p, q) => (p.last ? p.last.cy : -Infinity) - (q.last ? q.last.cy : -Infinity));
        ends = [];
        for (const end of next) if (!ends.length || better(end, ends[ends.length - 1])) ends.push(end);
      }
      const list = [];
      for (let end = ends[ends.length - 1]; end && end.last; end = end.before) list.unshift([end.last.item, end.last]);
      return list;
    };
    // Übrige Werte einer Figur: an ihrem Platz, sonst einzeln versetzt. Bleibt einer übrig, er und seine Nachbarn als
    // Spalte, zuletzt die ganze Figur – es gilt der Versuch, der mehr Werte unterbringt
    const placeRest = (fig) => {
      const items = ordinates.filter((item) => item.fig === fig && !item.done);
      if (!items.length) return;
      const start = placer.mark();
      const kept = settled.length;
      const others = ordinates.filter((item) => item.fig !== fig && !item.done).map((item) => textBox(item.x, item.y, textWidth(item.text, fsS), fsS, item.anchor, 1));
      const hold = () => others.forEach((box) => placer.add(box.x0, box.y0, box.x1, box.y1)); // Plätze der anderen Figuren
      hold();
      const oneByOne = (list) => list.map((item) => [item, besideEdge(item)]).map(([item, spot]) => [item, spot || withLeader(item)]).filter(([, spot]) => spot);
      let found = oneByOne(items);
      const lost = items.filter((item) => !found.some(([other]) => other === item));
      for (const reach of lost.length ? [45, Infinity] : []) {
        const near = items.filter((item) => lost.some((other) => Math.abs(other.py - item.py) < reach));
        for (const gap of [7, 16, 30]) {
          if (found.length === items.length) break;
          placer.reset(start);
          settled.length = kept;
          hold();
          const rest = oneByOne(items.filter((item) => !near.includes(item)));
          const column = [...rest, ...inColumn(near, gap)];
          if (column.length > found.length) found = column;
        }
      }
      placer.reset(start);
      settled.length = kept;
      for (const [item, spot] of found) {
        occupy(spot);
        if (!spot.seg) settled.push({ fig, at: item.at, box: spot.box });
        put(item, spot);
      }
    };
    // Endwert bzw. grösster Wert ganz ohne freien Platz: dort, wo am wenigsten verdeckt wird – fehlen darf er nicht
    const atLeast = (item) => {
      const w = textWidth(item.text, fsS);
      const spots = [[0, 0], [0, -4], [0, 4], [4, 0], [0, -8], [0, 8]].map(([dx, dy]) => {
        const x = item.x + item.side * dx;
        return { x, y: item.y + dy, anchor: item.anchor, box: textBox(x, item.y + dy, w, fsS, item.anchor, 1) };
      });
      return occupy(spots.reduce((a, b) => (placer.cost(b.box) < placer.cost(a.box) ? b : a)));
    };
    for (const item of ordinates) if (item.must) put(item, besideEdge(item) || withLeader(item) || atLeast(item));
    // Plätze der übrigen Randwerte: Die Kraftbeschriftung meidet sie, solange es einen anderen freien Platz gibt
    const softBoxes = ordinates.filter((item) => !item.done).map((item) => textBox(item.x, item.y, textWidth(item.text, fsS), fsS, item.anchor, 1));
    for (const a of arrows) {
      if (a.tail === undefined) continue;
      const first = sym(a.base, a.sub, ` = ${fx(a.E)}${narrow ? '' : ' kN/m'}`);
      const second = `z = ${fx(a.z)} m`;
      const w1 = textWidth(first.plain, fsS, 700);
      const w2 = textWidth(second, fsS);
      const w = narrow ? w1 : Math.max(w1, w2);
      const anchorSide = a.side > 0 ? 'end' : 'start';
      // rechts darf die Beschriftung bis an den Bildrand laufen (dort steht nichts), links bis an den Rand der Zone
      const xEdge = a.side > 0 ? Math.min(zoneR + padR - 3, Math.max(a.tail, a.x + w + 6)) : Math.max(zoneL, Math.min(a.tail, a.x - w - 6));
      const lines = narrow ? 1 : 2;
      // Höhe mit der Unterlänge des Index („E_ah“): Das Schild deckt beide Zeilen ganz
      const hBlock = lines > 1 ? 2 * fsS + 7 : fsS + 5;
      const away = a.side > 0 ? 'start' : 'end'; // Anker eines Textes, der von der Achse weg läuft
      const block = (x, anchor, yTop, rank) => ({ x, anchor, yTop, rank, box: { x0: (anchor === 'end' ? x - w : x) - 2, y0: yTop, x1: (anchor === 'end' ? x : x + w) + 2, y1: yTop + hBlock } });
      // Plätze: am Pfeilende über oder unter dem Pfeil, hinter dem Pfeilende ausserhalb der Fläche, an der Achse in der Fläche
      const cands = [];
      let rank = 0;
      for (const d of [5, 20, 36, 54, 74, 96]) cands.push(block(xEdge, anchorSide, a.y - d - hBlock, rank++), block(xEdge, anchorSide, a.y + d, rank++));
      cands.push(block(a.tail + a.side * 5, away, a.y - hBlock / 2, 0.5));
      for (const d of [5, 20, 36]) cands.push(block(a.x + a.side * 7, away, a.y - d - hBlock, rank++), block(a.x + a.side * 7, away, a.y + d, rank++));
      // Erddruck: links der Achse an der Pfeilspitze. Über der Sohle ist dort nichts, rechts lag das Schild auf dem Umriss
      // der eigenen Figur oder auf dem Wasserdruck
      if (a.side > 0 && a.base === 'E') for (const [d, r] of [[0, 1.5], [hBlock / 2 + 5, 2], ...[5, 11, 17, 23, 29, 36, 44, 54].map((g, i) => [-hBlock / 2 - g, 2 + i * 0.7])]) cands.push(block(a.x - 7, 'end', a.y - hBlock / 2 + d, r));
      // Erdwiderstand mit vielen Schichten: in der Luft über der Figur (dort steht nichts), statt ihre Randwerte zu verdecken
      if (a.side < 0) for (const d of [118, 140]) cands.push(block(xEdge, anchorSide, a.y - d - hBlock, rank++));
      const hitBox = (p, q) => p.x0 < q.x1 && p.x1 > q.x0 && p.y0 < q.y1 && p.y1 > q.y0;
      // Wertung: belegte Plätze zuerst meiden, dann die Bezugsachsen (kein Text quer über einer Achse), dann Randwerte,
      // dann Umrisse der Flächen; sonst der nächste Platz
      let spot = null;
      let best = Infinity;
      for (const c of cands) {
        if (c.box.x0 < zoneL - 3 || c.box.x1 > zoneR + padR - 0.5) continue;
        if (stacked && c.box.y0 < sectionBottom) continue; // gehört zur Druckfigur, nicht in den Schnitt darüber
        const covered = softBoxes.filter((soft) => hitBox(c.box, soft)).length;
        const value = placer.cost(c.box) * 100 + (onAxis(c.box) ? 400 : 0) + (covered ? 40 + 20 * covered : 0) + crossings(c.box) * 30 + c.rank * 5;
        if (value < best) {
          best = value;
          spot = c;
        }
      }
      if (!spot) spot = cands[0];
      placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
      // weit weg vom Pfeil (kleine Figur, kein Platz daneben): dünne senkrechte Hinweislinie, Pfeil und Zahl bleiben
      // zusammen. Nur, wo sie nichts Belegtes kreuzt (andere Beschriftungen, Pfeile) – sonst lieber keine Linie.
      {
        const ax0 = Math.min(a.tail, a.x) + 1.5;
        const ax1 = Math.max(a.tail, a.x) - 1.5;
        const down = spot.box.y0 > a.y;
        const dy = down ? spot.box.y0 - a.y : spot.box.y1 < a.y ? a.y - spot.box.y1 : 0;
        const lo = Math.max(ax0, spot.box.x0 + 4);
        const hi = Math.min(ax1, spot.box.x1 - 4);
        if (dy > 20 && hi >= lo) {
          const ya = a.y + (down ? 4 : -4);
          const yb = down ? spot.box.y0 - 0.5 : spot.box.y1 + 0.5;
          // zuerst am Pfeilende (weg von der Achse), dann zur Achse hin
          const xs = [0, 0.25, 0.5, 0.75, 1].map((t) => (a.side > 0 ? hi - (hi - lo) * t : lo + (hi - lo) * t));
          const clearOf = (x) => !softBoxes.some((b) => x > b.x0 && x < b.x1 && Math.max(ya, yb) > b.y0 && Math.min(ya, yb) < b.y1);
          const lx = xs.find((x) => placer.clearVertical(x, ya, yb) && clearOf(x)) ?? xs.find((x) => placer.clearVertical(x, ya, yb));
          if (lx !== undefined) {
            res.push(lineSvg('gb-res gb-leader gb-force-leader', lx, ya - (down ? 1.5 : -1.5), lx, yb, a.color, { width: 0.8 }));
            placer.add(lx - 1.5, Math.min(ya, yb), lx + 1.5, Math.max(ya, yb));
          }
        }
      }
      // Ein Schild in Papierfarbe hinter beiden Zeilen, in jedem Stil und im Druck: Die Schraffur liefe sonst durch die
      // Lücken der Schrift, in der einfachen Skizze strich der Rand der Fläche Kraft und Hebel durch. Ein gemeinsames
      // Schild statt je Zeile eines: Das Schild der zweiten Zeile schnitt den Index der ersten ab.
      res.push(plateSvg({ x0: spot.box.x0, y0: spot.box.y0 - 0.5, x1: spot.box.x1, y1: spot.box.y1 }, PLATE ? PLATE_OP : 1));
      res.push(textSvg(spot.x, spot.yTop + fsS, first.svg, { size: fsS, color: a.color, cls: 'gb-res-text gb-force', weight: 700, anchor: spot.anchor, halo: true, plate: false }));
      if (lines > 1) res.push(textSvg(spot.x, spot.yTop + 2 * fsS + 3, ital(esc(second)), { size: fsS, color: a.color, cls: 'gb-res-text gb-lever', anchor: spot.anchor, halo: true, plate: false }));
    }

    for (const fig of ['a', 'p', 'w']) placeRest(fig);
    // Nummer der Schicht auf der Höhe yy, vorangestellt wie bei ihren Kennwerten („2: “, „passiv 2: “)
    const layerAt = (yy, side) => {
      const band = (side > 0 ? actBands : pasBands).find((b) => yD(b.z0) <= yy && yD(b.z1) >= yy);
      return band ? `${side > 0 ? '' : `${L('passiv', 'passive')} `}${band.nr}: ` : '';
    };
    // Mindesterddruck: Name (und Endwert, wo er nicht schon als Randwert dasteht) an der Linie, in der Fläche oder rechts
    // daneben; über dem Kohäsionsstreifen mit Hinweislinie von aussen, zuletzt in der Liste unter der Skizze
    for (const line of minLines) {
      const value = line.value === null ? '' : ` ${fx(line.value)}`;
      const texts = [L('Mindesterddruck', 'minimum pressure') + value, `min${value}`];
      const at = (f) => [line.x0 + (line.x1 - line.x0) * f, line.y0 + (line.y1 - line.y0) * f];
      let spot = null;
      for (const text of texts) {
        const w = textWidth(text, fsS);
        const cands = [];
        const push = (x, yy, seg = null) => cands.push({ text, x, y: yy, anchor: 'start', seg, box: textBox(x, yy, w, fsS, 'start', 1) });
        if (line.value === null && w + 8 <= line.room) push(axisX + 5, (line.y0 + line.y1) / 2 + fsS * 0.35);
        for (const f of [0.85, 0.7, 0.55, 0.4, 0.95]) {
          const yy = line.y0 + (line.y1 - line.y0) * f + fsS * 0.35;
          // rechts der Linie auf der ganzen Höhe der Zeile
          const x = Math.max(at(f)[0], at(Math.min(1, f + fsS / Math.max(1, line.y1 - line.y0)))[0]) + 6;
          if (line.value === null || x + w + 3 <= axisX + line.room) push(x, yy);
        }
        if (line.value !== null) {
          for (const f of [0.8, 0.6, 0.9, 0.4]) {
            for (const [dx, dy] of [[8, 0], [8, 14], [8, -14], [8, 28], [8, -28], [24, 0], [40, 0]]) {
              const [px, py] = at(f);
              const x = axisX + line.room + dx;
              push(x, py + dy + fsS * 0.35, [px, py, x - 1, py + dy]);
            }
          }
        }
        spot = cands.find((c) => c.box.x1 <= zoneR + padR - 0.5 && placer.free(c.box) && crossings(c.box) === 0 && !onAxis(c.box) && (!c.seg || placer.clearLine(c.seg)));
        if (spot) break;
      }
      if (spot) {
        occupy(spot);
        const item = { color: COLORS.active, content: esc(spot.text), px: spot.seg ? spot.seg[0] : 0, py: spot.seg ? spot.seg[1] : 0 };
        put(item, spot);
      } else {
        const text = (minLines.length > 1 ? layerAt((line.y0 + line.y1) / 2, 1) : '') + texts[0];
        listedMin.push({ svg: esc(text), plain: text, key: ([[kx, ky]]) => lineSvg('gb-res gb-min-line', kx, ky + 7, kx + 14, ky + 2, COLORS.active, { width: 1.3, dash: '5 3' }) });
      }
    }
    // Flächennamen und Kohäsion: erster freier Platz
    for (const item of labels) {
      if (item.soft) continue;
      const weight = item.weight || 0;
      const content = item.svg || esc(item.text);
      const w = textWidth(item.text, fsS, weight);
      const cands = [{ x: item.x, y: item.y, anchor: item.anchor }];
      for (const alt of item.alts || []) cands.push(alt);
      const boxed = cands.map((c) => ({ ...c, box: textBox(c.x, c.y, w, fsS, c.anchor, 1) }));
      // σ_c: nur ein Platz, der keinen Umriss kreuzt (sonst entfällt die Zahl, sie steht in der Tabelle)
      let spot = item.fixed ? boxed[0] : placer.take(item.alts ? boxed.filter((c) => crossings(c.box) === 0) : boxed);
      if (!spot) {
        // ein paar Pixel ausweichen, ehe die Zahl entfällt; die Umrisse der Flächen bleiben frei
        const near = [];
        for (const [dx, dy] of [[0, -3], [0, 3], [0, -6], [0, 6], [4, 0], [-4, 0], [0, -10], [0, 10], [8, 0], [-8, 0], [6, -6], [-6, -6], [6, 6], [-6, 6]]) {
          for (const c of cands) near.push({ ...c, x: c.x + dx, y: c.y + dy, box: textBox(c.x + dx, c.y + dy, w, fsS, c.anchor, 1) });
        }
        spot = placer.take(near.filter((c) => crossings(c.box) === 0));
      }
      if (!spot && item.run) {
        // Streifen ohne Platz für seinen Wert (Handy): in die Liste unter der Skizze. Er darf nicht fehlen – die Randwerte
        // daneben sind brutto, die Tabelle nennt netto; ohne e_c läse sich das als Widerspruch
        const { side, yt, yb, w: wide } = item.run;
        const who = runs.length > 1 ? layerAt((yt + yb) / 2, side) : '';
        if (wide > 0) listedCohesion.push({ svg: esc(who) + content, plain: who + item.text, key: ([[kx, ky]]) => cohesionBox(kx, ky, 14, 9) });
      }
      if (!spot) continue;
      item.content = content;
      put(item, spot);
    }
    // Erddruckbeiwert nicht definiert (z. B. Gelände steiler als φ): die Schicht hat keine Fläche – ein roter Hinweis
    // an ihrer Stelle statt einer stillen Lücke (die Meldung selbst steht bei den Ergebnissen)
    const noK = (ep && Array.isArray(ep.errors) ? ep.errors : []).filter((e) => e && e.code === 'epKUndefined' && e.params);
    for (const e of noK) {
      const pas = e.params.side === 'passive';
      const band = (pas ? pasBands : actBands).find((b) => b.nr === e.params.layer);
      if (!band) continue;
      const label = sym('K', pas ? 'ph' : 'ah', ` ${L('nicht definiert', 'not defined')}`);
      const ax = fin(axisX) ? axisX : zoneL + labL;
      const tw = textWidth(label.plain, fsS, 600);
      // freie Stelle in der Nähe der Schicht suchen (Prüfrunde 5, O4: fest gesetzt überdeckte der Hinweis in
      // Fehlerfällen Kopfzeile, Kräfte und Ordinaten); bevorzugt mittig in der Schicht nahe der Achse
      const yMid = (yD(band.z0) + yD(band.z1)) / 2 + fsS / 2;
      let best = null;
      for (let k = 0; k <= 12; k++) {
        const yy = yMid + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (fsS + 2);
        for (const off of [6, 24, 48, 80]) {
          const x = pas ? Math.max(zoneL + tw, ax - off) : Math.min(zoneR - tw, ax + off);
          const box = { x0: pas ? x - tw - 2 : x - 2, y0: yy - fsS, x1: pas ? x + 2 : x + tw + 2, y1: yy + 3 };
          const score = placer.cost(box) * 10 + Math.abs(yy - yMid) + off * 0.5;
          if (!best || score < best.score) best = { x, yy, box, score };
        }
      }
      res.push(textSvg(best.x, best.yy, label.svg, { size: fsS, color: COLORS.active, cls: 'gb-res-text gb-k-missing', anchor: pas ? 'end' : 'start', weight: 600, halo: true }));
      placer.add(best.box.x0, best.box.y0, best.box.x1, best.box.y1);
    }
  }

  // ------------------------------------------------------------ Angaben ohne Platz in der Skizze: Liste mit Farbfeld
  // Links neben der Fusszeile, wenn alle auf diese Zeile passen, sonst in Spalten darüber; die Skizze wächst entsprechend
  let heightAll = height;
  const lists = [listed, listedMin, listedCohesion].filter((list) => list.length);
  if (lists.length) {
    const sw = 14; // Farbfeld wie in der Schichtliste der Böschung
    const lineH = fsS + 5;
    const gapCol = 16;
    const roomW = width - padL - padR;
    const colsW = lists.map((list) => Math.max(...list.map((item) => textWidth(item.plain, fsS))) + sw + 6 + gapCol);
    // frei von allem, was schon steht (Kraftbeschriftungen reichen bis neben die Fusszeile)? Die Fusszeile selbst rückt mit
    const clearRow = (top0, w) => {
      const box = { x0: padL, y0: Math.min(top0, height - 1), x1: padL + w - gapCol, y1: height };
      const foot = Math.max(0, box.x1 - Math.max(box.x0, footBox.x0)) * Math.max(0, box.y1 - Math.max(box.y0, footBox.y0));
      return placer.cost(box) - foot < 0.5;
    };
    const lineW = lists.reduce((sum, list, k) => sum + list.length * colsW[k], 0);
    const oneLine = lineW + width - padR - footBox.x0 <= roomW && clearRow(height - 7 - fsS, lineW);
    const cols = lists.map((list, k) => (oneLine ? list.length : clamp(Math.floor((roomW + gapCol) / colsW[k]), 1, list.length)));
    let yRow = oneLine ? height - 6 - fsS * 0.82 : footBox.y0;
    while (!oneLine && yRow < height && !clearRow(yRow, Math.max(...cols.map((n, k) => n * colsW[k])))) yRow += 2;
    const out = [];
    let x0 = padL;
    lists.forEach((list, k) => {
      list.forEach((item, i) => {
        const x = x0 + (i % cols[k]) * colsW[k];
        const yy = yRow + Math.floor(i / cols[k]) * lineH + fsS * 0.82;
        const yq = yy - fsS * 0.78;
        out.push(item.key([[x, yq], [x + sw, yq], [x + sw, yq + 9], [x, yq + 9]]));
        out.push(textSvg(x + sw + 6, yy, item.svg, { size: fsS, color: COLORS.ink, cls: 'gb-layer-row' }));
      });
      if (oneLine) x0 += list.length * colsW[k];
      else yRow += Math.ceil(list.length / cols[k]) * lineH;
    });
    over.push(`<g class="gb-layer-list">${out.join('')}</g>`);
    if (!oneLine) heightAll = Math.round(yRow + footLines.length * (fsS + 3) + 5);
  }

  // ------------------------------------------------------------ Fusszeile: Einheiten
  {
    footLines.forEach((text, i) => {
      over.push(textSvg(width - padR, heightAll - 6 - (footLines.length - 1 - i) * (fsS + 3), esc(text), { size: fsS, color: COLORS.muted, cls: 'gb-muted gb-foot', anchor: 'end' }));
    });
  }

  const defs = tb ? `<defs>${[...pats.values()].join('')}</defs>` : `<defs><pattern id="gbHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="gb-hatch" x1="0" y1="0" x2="0" y2="6" stroke="${COLORS.cohesion}" stroke-width="1.3"/></pattern></defs>`;
  const classes = ['figure', 'gb-sketch', `gb-mode-${mode}`, `gb-view-${pressure}`];
  if (view.print) classes.push('print');
  if (cover) classes.push('gb-cover');
  if (narrow) classes.push('gb-narrow');
  if (stacked) classes.push('gb-stacked');
  if (tb) classes.push('gb-textbook', `gb-style-${view.style}`);
  // Sepia: Papier als Hintergrund der ganzen Skizze (auch im Druck und im Bild)
  const paperBg = tb && S.bg ? `<rect class="gb-paper-bg" width="${width}" height="${heightAll}" fill="${COLORS.paper}"/>` : '';
  const svg = `<svg class="${classes.join(' ')}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${heightAll}" width="${width}" height="${heightAll}" font-family="${FONT_NOW}">`
    + `${defs}${paperBg}<g class="gb-soil">${under.join('')}</g><g class="gb-parts">${mid.join('')}</g>`
    + `${res.length ? `<g class="gb-results">${res.join('')}</g>` : ''}<g class="gb-labels">${over.join('')}</g></svg>`;
  return {
    svg,
    frame: {
      width, height: heightAll, scale, top, toY: y, wallX: xB0, sectionRight: xSecR, axisX, waterX,
      results: res.length > 0, stacked, lanes, levels: levelList.filter((item) => item.lane >= 0).map((item) => item.z),
    },
  };
}

// Notbild, falls beim Zeichnen doch etwas schiefgeht: Die Oberfläche bekommt immer ein gültiges SVG
function emergency(view) {
  const width = Math.round(clamp(num(view && view.width, 700), 240, 2400));
  const height = 120;
  const text = L('Die Skizze konnte nicht gezeichnet werden.', 'The sketch could not be drawn.');
  return {
    svg: `<svg class="figure gb-sketch gb-failed" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="${FONT}">`
      + `${textSvg(width / 2, 64, esc(text), { size: 12.5, anchor: 'middle', color: COLORS.muted, cls: 'gb-muted' })}</svg>`,
    frame: { width, height, failed: true },
  };
}

export function drawFigure(model, ep, extra, view) {
  const S = view && typeof view === 'object' ? STYLES[view.style] || null : null;
  try {
    PAL = S ? { ...COLORS, ...S.colors } : COLORS;
    FONT_NOW = (S && S.font) || FONT;
    ITALIC = !!S;
    PLATE = !!(view && view.print) || !!(S && S.plate);
    PLATE_OP = S && S.plate ? S.plate : 0.92;
    const out = build(model, ep, extra, view);
    if (/NaN|undefined|Infinity/.test(out.svg)) return emergency(view);
    return out;
  } catch (error) {
    const out = emergency(view);
    out.frame.error = error;
    return out;
  } finally {
    PAL = COLORS;
    FONT_NOW = FONT;
    ITALIC = false;
    PLATE = false;
    PLATE_OP = 0.92;
  }
}
