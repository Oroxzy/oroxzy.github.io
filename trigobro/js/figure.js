// Dreiecksskizze als SVG – Port von TriangleCanvasRenderer.xojo_code (TrigoBro 15.3.0, Xojo-Canvas) im Stil von
// StatiCulator Web: 1:1 in der Kartenbreite (1 SVG-Einheit = 1 px), Haarlinien, schlanke gefüllte Pfeilspitzen,
// Seitenbeschriftung „a = …“ direkt an der Seite wie im Desktop (keine Masslinien: bei schrägen Dreiecksseiten
// machen sie die Skizze nur unruhig), Farben über CSS-Variablen (css/figure.css,
// Hell/Dunkel; die Attribute tragen die hellen Farben für Export, Druck und Node).
//
// Ablauf wie Draw im Desktop: Wasserzeichen, Guards, Massstab und Lage (B links unten, C rechts, A oben), Spiegeln
// und Drehen um den Schwerpunkt; Hilfsrahmen, Kreise, Winkelbögen, Dreieck, Höhen; danach die Beschriftungen mit
// Kollisionsausweichung (ResolveLabelPosition) und die Ergänzungs-Badges beim Überfahren.
// Alle hervorhebbaren Elemente tragen data-key (Schlüssel wie TriangleOutputHtml.KeysForText), damit Skizze,
// Eingabefelder und Lösungsweg sich gegenseitig hervorheben.
import { formatMeasure, formatMeasureForUnit, fromRadians, shortSymbol } from './angle.js';
import { t, text } from './i18n.js';
import { escapeHtml } from '../shared/format.js';

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const DEG = Math.PI / 180;

// ---------- Schlüssel ----------

// Alle data-key, die die Skizze vergeben kann (gleiche Schreibweise wie im Lösungsweg).
export const FIGURE_KEYS = [
  'a', 'b', 'c', 'alpha', 'beta', 'gamma', 'heightA', 'heightB', 'heightC', 'area', 'perimeter', 'semiperimeter',
  'inradius', 'incircle', 'incircleDiameter', 'incircleCircumference', 'incircleArea',
  'circumradius', 'circumcircle', 'circumcircleDiameter', 'circumcircleCircumference', 'circumcircleArea',
];

// Fokus-Schlüssel des Desktop-Canvas (CanvasHoverKey); feinere Schlüssel aus Lösungsweg und Eingabe fallen darauf zurück
// wie MainWindow.SetCanvasHoverKey("incircle", …, "incircleDiameter").
const CANVAS_KEYS = new Set(['a', 'b', 'c', 'alpha', 'beta', 'gamma', 'heightA', 'heightB', 'heightC', 'area', 'perimeter', 'incircle', 'circumcircle']);
const CORE_KEYS = new Set(['a', 'b', 'c', 'alpha', 'beta', 'gamma']);
const FINE_TO_CANVAS = {
  semiperimeter: 'perimeter',
  inradius: 'incircle', incircleDiameter: 'incircle', incircleCircumference: 'incircle', incircleArea: 'incircle',
  circumradius: 'circumcircle', circumcircleDiameter: 'circumcircle', circumcircleCircumference: 'circumcircle', circumcircleArea: 'circumcircle',
};

// Name des Eingabefelds im Desktop zu einem Schlüssel (HoverSourceName); bestimmt die Farbvariante der Badges.
export const SOURCE_FOR_KEY = {
  a: 'InputSideA', b: 'InputSideB', c: 'InputSideC',
  alpha: 'InputAngleAlpha', beta: 'InputAngleBeta', gamma: 'InputAngleGamma',
  heightA: 'InputHeightA', heightB: 'InputHeightB', heightC: 'InputHeightC',
  area: 'InputArea', perimeter: 'InputPerimeter', semiperimeter: 'InputSemiperimeter',
  inradius: 'InputInradius', incircleDiameter: 'InputIncircleDiameter', incircleCircumference: 'InputIncircleCircumference', incircleArea: 'InputIncircleArea',
  circumradius: 'InputCircumradius', circumcircleDiameter: 'InputCircumcircleDiameter', circumcircleCircumference: 'InputCircumcircleCircumference', circumcircleArea: 'InputCircumcircleArea',
};
const VARIANT_FOR_SOURCE = {
  InputSemiperimeter: 'semiperimeter',
  InputIncircleDiameter: 'incircleDiameter', InputIncircleCircumference: 'incircleCircumference', InputIncircleArea: 'incircleArea',
  InputCircumcircleDiameter: 'circumcircleDiameter', InputCircumcircleCircumference: 'circumcircleCircumference', InputCircumcircleArea: 'circumcircleArea',
};
const COLOR_VARIANTS = new Set(Object.values(VARIANT_FOR_SOURCE));

// Desktop CanvasFocusIncludes: was beim Überfahren eines Schlüssels hervorgehoben bleibt.
const FOCUS_INCLUDES = {
  a: ['a'], b: ['b'], c: ['c'],
  alpha: ['alpha', 'b', 'c'], beta: ['beta', 'a', 'c'], gamma: ['gamma', 'a', 'b'],
  heightA: ['heightA', 'a'], heightB: ['heightB', 'b'], heightC: ['heightC', 'c'],
  area: ['area', 'a', 'b', 'c', 'heightA', 'heightB', 'heightC'],
  perimeter: ['perimeter', 'a', 'b', 'c'],
  incircle: ['incircle'], circumcircle: ['circumcircle'],
};

// Schlüssel aus Eingabe oder Lösungsweg → Fokus-Schlüssel der Skizze ('' = keiner).
export function canvasHoverKey(key) {
  const value = key === undefined || key === null ? '' : String(key).trim();
  if (!value) return '';
  if (CANVAS_KEYS.has(value)) return value;
  return FINE_TO_CANVAS[value] || '';
}

// ---------- Farben (hell; css/figure.css bildet sie auf Variablen ab, Dunkel nur am Bildschirm) ----------

export const COLORS = {
  line: '#1f2933', // Dreieck (StatiCulator: Achse)
  text: '#1f2933',
  muted: '#64748b',
  halo: '#ffffff',
  height: '#4472c4', // Desktop RGB(68, 114, 196)
  bounds: '#808080', // Desktop RGB(128, 128, 128)
  watermark: '#cdcdcd', // Desktop RGB(205, 205, 205)
  extension: '#94a3b8',
};

// Badge-Farben wie im Desktop (DrawSideLabels, DrawAngleLabels, DrawHeightLabels, SupplementBadgeColor) und wie die
// theme-*-Klassen im Lösungsweg; der Rand ist 80 % davon (BadgeBorderColor). Nur Web (Prüfrunde 2, TB2-23): a … γ
// gleich hell wie die Eingabefelder (dort --k-*), dieselben Farbtöne.
export const BADGE_COLORS = {
  a: '#ffdcb8', b: '#cdf7cd', c: '#ffd6d6',
  alpha: '#fff6c2', beta: '#d6f7f7', gamma: '#ecc8ec',
  heightA: '#ffe6cc', heightB: '#d9ffd9', heightC: '#ffd9d9',
  area: '#eef5ff', perimeter: '#f4f8ff', semiperimeter: '#fafcff',
  incircle: '#eaf8ef', incircleDiameter: '#f0faf4', incircleCircumference: '#f6fcf8', incircleArea: '#fbfefc',
  circumcircle: '#ffefea', circumcircleDiameter: '#fff4f0', circumcircleCircumference: '#fff8f5', circumcircleArea: '#fffcfa',
};

function borderColor(hex) {
  const value = parseInt(String(hex).slice(1), 16);
  const part = (shift) => Math.max(0, Math.min(255, Math.floor(((value >> shift) & 255) * 0.8)));
  return `#${[16, 8, 0].map((shift) => part(shift).toString(16).padStart(2, '0')).join('')}`;
}

// Deckkraft wie im Desktop (Xojo-Transparenz 60/70 → 0.765/0.725); abgeblendet als Gruppen-Deckkraft
// (Desktop: Linien 224 → 0.12, Bögen und Kreise 238 → 0.07, Text 215 → 0.16).
// Nur Web (Prüfrunde 05.12., TB-10): heller abgeblendet, damit „a = 5“ und die Winkel lesbar bleiben, solange ein
// Feld den Fokus hat (Desktop-Werte 0.12 / 0.09 / 0.16 machten sie fast unsichtbar).
const FILL_OPACITY = 0.765;
const BORDER_OPACITY = 0.725;
const DIM_LINE = 0.4;
const DIM_SHAPE = 0.35;
const DIM_LABEL = 0.45;

// Grundabstand der Eckbeschriftung (A, B, C) von der Ecke
const DIM_OFFSET = 18;

// Umkreis einpassen nur, solange das Dreieck mindestens so gross bleibt (Anteil am Massstab ohne Kreis, TB2-5)
const CIRCLE_FIT_MIN = 0.85;

// Nur Web (Prüfrunde 2, TB2-9): Höhen in der Farbe ihrer Seite (kräftiger als die Badges, damit die gestrichelte
// Linie auf Weiss sichtbar bleibt); Kreise und Radien in einer Farbe je Kreis
export const HEIGHT_COLORS = { heightA: '#d97a1f', heightB: '#2f9e44', heightC: '#d64550' };
export const CIRCLE_COLORS = { incircle: '#3f9d63', circumcircle: '#d9694b' };

// ---------- Texte ----------

// Standardtexte (Sprache aus i18n.js); die App kann jeden über state.texts ersetzen.
export function defaultTexts() {
  return {
    area: t('input.area'),
    perimeter: t('input.perimeter'),
    incircle: t('group.incircle'),
    circumcircle: t('group.circumcircle'),
    empty: text(
      'Noch kein Dreieck. Gib drei passende Werte ein, z. B. drei Seiten, zwei Seiten und einen Winkel oder eine Seite und zwei Winkel.',
      'No triangle yet. Enter three matching values, e.g. three sides, two sides and an angle, or one side and two angles.',
    ),
    controls: text(
      'Ziehen: verschieben · Mausrad: zoomen · Shift + Mausrad: Schriftgrösse · Doppelklick: spiegeln · Strg + Doppelklick: einpassen',
      'Drag: move · Wheel: zoom · Shift + wheel: font size · Double-click: mirror · Ctrl + double-click: fit',
    ),
    // Nur Web (Prüfrunde 2, TB2-24): auf Geräten ohne Maus (die App wählt den Text)
    controlsTouch: text(
      'Zwei Finger: verschieben und zoomen · Doppeltipp: spiegeln · Knöpfe oben: drehen, Schrift',
      'Two fingers: move and zoom · Double-tap: mirror · Buttons above: rotate, font size',
    ),
    // Nur Web (Prüfrunde 2, TB2-4): Text bei „Nicht lösbar“ statt des leeren Hinweises
    failure: text('Kein Dreieck möglich – siehe Meldung oben.', 'No triangle possible – see the message above.'),
    // Nur Web (Prüfrunde 2, TB2-5): Umkreis passt nicht ganz in die Fläche
    circleCut: text('Umkreis angeschnitten', 'Circumcircle cut off'),
    aria: text('Dreiecksskizze', 'Triangle sketch'),
    position: text('Lage', 'Position'),
    rotation: text('Drehung', 'Rotation'),
  };
}

// ---------- Ansicht (Werte wie MainWindow) ----------

export const ZOOM_MIN = 0.3;
export const ZOOM_MAX = 3;
export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 30;
export const DEFAULT_VIEW = Object.freeze({ zoom: 0.9, offsetX: 0, offsetY: 0, rotationDegrees: 0, mirror: false, labelFontSize: 14 });

// Zoom um einen Punkt (x, y in SVG-Pixeln): der Punkt unter dem Mauszeiger bleibt stehen. view: { zoom, offsetX,
// offsetY, width, height } → { zoom, offsetX, offsetY }, Zoom auf 0.3 … 3 begrenzt wie im Desktop.
export function zoomAt(view, factor, x, y) {
  const zoom = Number.isFinite(view && view.zoom) && view.zoom > 0 ? view.zoom : DEFAULT_VIEW.zoom;
  const width = Number(view && view.width) || 0;
  const height = Number(view && view.height) || 0;
  const offsetX = Number.isFinite(view && view.offsetX) ? view.offsetX : 0;
  const offsetY = Number.isFinite(view && view.offsetY) ? view.offsetY : 0;
  const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom * (Number.isFinite(factor) && factor > 0 ? factor : 1)));
  const f = next / zoom;
  const ax = Number.isFinite(x) ? x : width / 2;
  const ay = Number.isFinite(y) ? y : height / 2;
  return { zoom: next, offsetX: (ax - width / 2) * (1 - f) + f * offsetX, offsetY: (ay - height / 2) * (1 - f) + f * offsetY };
}

// Nur Web (Prüfrunde 2, TB2-1): Verschieben begrenzen, sodass mindestens ein Drittel des Dreiecks (bzw. der Fläche,
// wenn das Dreieck grösser ist) in der Fläche bleibt. state wie renderTriangleSvg → { offsetX, offsetY } (ohne
// gültige Lage unverändert).
export function clampOffset(state) {
  const s = state && typeof state === 'object' ? state : {};
  const offsetX = Number.isFinite(s.offsetX) ? s.offsetX : 0;
  const offsetY = Number.isFinite(s.offsetY) ? s.offsetY : 0;
  const layout = computeTriangleLayout({ ...s, offsetX: 0, offsetY: 0 });
  if (!layout.ok) return { offsetX, offsetY };
  const points = [layout.A, layout.B, layout.C];
  const range = (axis, size, value) => {
    const low = Math.min(...points.map((p) => p[axis]));
    const high = Math.max(...points.map((p) => p[axis]));
    const keep = Math.min(Math.max(high - low, 1), size) / 3;
    return Math.max(keep - high, Math.min(size - keep - low, value));
  };
  return { offsetX: range('x', layout.width, offsetX), offsetY: range('y', layout.height, offsetY) };
}

// Shift + Mausrad: Schriftgrösse der Beschriftungen 10 … 30 (MainWindow.MouseWheel).
export function stepFontSize(current, delta) {
  const value = Number.isFinite(current) ? current : DEFAULT_VIEW.labelFontSize;
  return Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, Math.round(value + delta)));
}

// ---------- Hilfen ----------

const r = (v) => Math.round(v * 10) / 10;
const finite = (...values) => values.every((v) => Number.isFinite(v));
const pt = (x, y) => ({ x, y });
const add = (p, q) => pt(p.x + q.x, p.y + q.y);
const sub = (p, q) => pt(p.x - q.x, p.y - q.y);
const mul = (p, k) => pt(p.x * k, p.y * k);
const mid = (p, q) => pt((p.x + q.x) / 2, (p.y + q.y) / 2);
const dist = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);
const unit = (p) => {
  const length = Math.hypot(p.x, p.y);
  return length > 1e-12 ? pt(p.x / length, p.y / length) : pt(0, 0);
};
const rotateVector = (p, angle) => pt(p.x * Math.cos(angle) - p.y * Math.sin(angle), p.x * Math.sin(angle) + p.y * Math.cos(angle));
const axisAligned = (p, q) => Math.abs(p.x - q.x) < 0.05 || Math.abs(p.y - q.y) < 0.05;
const crisp = (p, q) => (axisAligned(p, q) ? ' shape-rendering="crispEdges"' : '');
const xy = (p) => `${r(p.x)},${r(p.y)}`;
const lineAttrs = (p, q) => `x1="${r(p.x)}" y1="${r(p.y)}" x2="${r(q.x)}" y2="${r(q.y)}"`;
const pointFinite = (p) => !!p && finite(p.x, p.y);

function shortestAngleDelta(startAngle, endAngle) {
  const twoPi = 2 * Math.PI;
  const normalize = (value) => ((value % twoPi) + twoPi) % twoPi;
  let delta = normalize(endAngle) - normalize(startAngle);
  while (delta <= -Math.PI) delta += twoPi;
  while (delta > Math.PI) delta -= twoPi;
  return delta;
}

// Lotfusspunkt von v auf die Gerade p–q, t = Lage auf der Strecke (0 = p, 1 = q).
function projectOnLine(v, p, q) {
  const d = sub(q, p);
  const denominator = d.x * d.x + d.y * d.y;
  if (!(denominator > 0)) return null;
  const tValue = ((v.x - p.x) * d.x + (v.y - p.y) * d.y) / denominator;
  return { x: p.x + tValue * d.x, y: p.y + tValue * d.y, t: tValue };
}

// Abstand vom Rechteckmittelpunkt bis zum Rand in Richtung u (Stützfunktion).
const halfExtent = (u, w, h) => (Math.abs(u.x) * w) / 2 + (Math.abs(u.y) * h) / 2;

// Winkelhalbierende nach aussen an der Ecke v (Nachbarn p, q).
function outwardBisector(v, p, q) {
  const sum = add(unit(sub(p, v)), unit(sub(q, v)));
  if (Math.hypot(sum.x, sum.y) < 1e-9) {
    const d = unit(sub(q, p));
    return pt(d.y, -d.x);
  }
  return mul(unit(sum), -1);
}

// Liang–Barsky: schneidet die Strecke das Rechteck? (wie StatiCulator figure.js)
function segmentHitsRect(s, rect) {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const p = [-dx, dx, -dy, dy];
  const q = [s.x1 - rect.x1, rect.x2 - s.x1, s.y1 - rect.y1, rect.y2 - s.y1];
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) {
      if (q[i] < 0) return false;
    } else {
      const value = q[i] / p[i];
      if (p[i] < 0) {
        if (value > t1) return false;
        if (value > t0) t0 = value;
      } else {
        if (value < t0) return false;
        if (value < t1) t1 = value;
      }
    }
  }
  return true;
}

// ---------- Textbreite (Canvas im Browser, sonst Schätzung) ----------

let measureContext = null;
function charWidth(ch) {
  if (/[0-9]/.test(ch)) return 0.56;
  if (ch === '.' || ch === ',' || ch === ':' || ch === ';') return 0.26;
  if (ch === "'" || ch === '′') return 0.22;
  if (ch === '"' || ch === '″') return 0.38;
  if (ch === ' ') return 0.28;
  if (ch === '=' || ch === '+') return 0.62;
  if (ch === '-' || ch === '−') return 0.42;
  if (ch === '°') return 0.38;
  if (ch === '(' || ch === ')' || ch === '·') return 0.32;
  if (ch === 'α') return 0.6;
  if (ch === 'β' || ch === 'γ') return 0.54;
  if ('ijl|!'.includes(ch)) return 0.25;
  if ('ftr'.includes(ch)) return 0.35;
  if ('mw'.includes(ch)) return 0.82;
  if ('MW'.includes(ch)) return 0.88;
  if (/[A-ZÄÖÜ]/.test(ch)) return 0.64;
  if (/[a-zäöüß]/.test(ch)) return 0.53;
  return 0.6;
}

export function textWidth(content, size, weight = 400) {
  const value = String(content);
  if (measureContext === null && typeof document !== 'undefined' && document && typeof document.createElement === 'function') {
    try {
      measureContext = document.createElement('canvas').getContext('2d') || false;
    } catch {
      measureContext = false;
    }
  }
  if (measureContext) {
    measureContext.font = `${weight} ${size}px ${FONT}`;
    return measureContext.measureText(value).width;
  }
  let units = 0;
  for (const ch of value) units += charWidth(ch);
  return units * size * (weight >= 600 ? 1.05 : 1);
}

// Name mit Index tiefgestellt: „d_i = 2.5“ → d mit kleinem i (wie StatiCulator richText).
const RICH = /^([^\s_=]+)_([^\s=]+)(.*)$/;
function richWidth(content, size, weight) {
  const match = String(content).match(RICH);
  if (!match) return textWidth(content, size, weight);
  return textWidth(match[1], size, weight) + textWidth(match[2], size * 0.78, weight) + textWidth(match[3], size, weight);
}
function richSvg(content, size) {
  const match = String(content).match(RICH);
  if (!match) return escapeHtml(content);
  const shift = r(size * 0.28);
  return `${escapeHtml(match[1])}<tspan dy="${shift}" font-size="${r(size * 0.78)}">${escapeHtml(match[2])}</tspan>`
    + `<tspan dy="${-shift}">${escapeHtml(match[3])}</tspan>`;
}

function wrapText(content, size, maxWidth) {
  const words = String(content).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && textWidth(candidate, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// ---------- Zustand ----------

function given(value) {
  return value !== undefined && value !== null && value !== '';
}

function unitSymbol(name) {
  try {
    const symbol = shortSymbol(name);
    return typeof symbol === 'string' ? symbol : '';
  } catch {
    return '';
  }
}

function normalizeState(input) {
  const s = input && typeof input === 'object' ? input : {};
  const num = (value, fallback) => (given(value) ? Number(value) : fallback);
  const coreOnly = !!s.coreOnly;
  const hoverRaw = given(s.hoverKey) ? String(s.hoverKey).trim() : '';
  const units = s.angleUnits && typeof s.angleUnits === 'object' ? s.angleUnits : {};
  const unitOf = (key) => {
    const u = units[key] && typeof units[key] === 'object' ? units[key] : {};
    const name = given(u.name) ? String(u.name) : 'Grad';
    const symbol = typeof u.symbol === 'string' ? u.symbol : unitSymbol(name);
    return { name, symbol };
  };
  const decimals = num(s.decimals, 3);
  const fontSize = num(s.labelFontSize, DEFAULT_VIEW.labelFontSize);
  const flag = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
  return {
    solution: s.solution && typeof s.solution === 'object' ? s.solution : null,
    width: num(s.width, 640),
    height: num(s.height, 420),
    zoom: num(s.zoom, DEFAULT_VIEW.zoom),
    offsetX: num(s.offsetX, 0),
    offsetY: num(s.offsetY, 0),
    rotation: num(s.rotationDegrees, 0),
    mirror: !!s.mirror,
    decimals: Number.isFinite(decimals) ? Math.max(0, Math.min(12, Math.round(decimals))) : 3,
    fontSize: Number.isFinite(fontSize) && fontSize > 0 ? Math.min(60, fontSize) : DEFAULT_VIEW.labelFontSize,
    coreOnly,
    hoverRaw,
    hoverKey: canvasHoverKey(hoverRaw),
    sourceName: given(s.hoverSourceName) ? String(s.hoverSourceName).trim() : '',
    units: { alpha: unitOf('alpha'), beta: unitOf('beta'), gamma: unitOf('gamma') },
    // Nur Web (Prüfrunde 2, TB2-10): ohne Wasserzeichen, ausser es wird ausdrücklich verlangt
    watermark: s.watermarkText === undefined || s.watermarkText === null ? '' : String(s.watermarkText),
    // Nur Web (Prüfrunde 2, TB2-4): „Nicht lösbar“ – eigener Text statt „Noch kein Dreieck …“
    failure: !!s.failure,
    texts: { ...defaultTexts(), ...(s.texts && typeof s.texts === 'object' ? s.texts : {}) },
    // wie ShowCanvasHelpers, ShowCanvasHints, ShowCircleHelpers; showConstruction null = Desktop (nur die
    // überfahrene Höhe), true = alle drei Höhen, false = keine. Nur Web (Prüfrunde 2, TB2-9): der Hilfsrahmen
    // (showHelpers) ist ohne Angabe aus – ein Rechteck ohne erkennbare Bedeutung.
    showHelpers: flag(s.showHelpers, false),
    showHints: flag(s.showHints, false),
    showCircles: flag(s.showCircles, !coreOnly),
    showConstruction: typeof s.showConstruction === 'boolean' ? s.showConstruction : null,
  };
}

// Desktop CanvasFocusActive / CanvasFocusIncludes / CanvasPenSize
function focusActive(st) {
  if (!st.hoverKey) return false;
  if (st.coreOnly) return CORE_KEYS.has(st.hoverKey);
  return true;
}
function focusIncludes(st, elementKey) {
  if (!st.hoverKey) return true;
  return (FOCUS_INCLUDES[st.hoverKey] || []).includes(elementKey);
}
function penSize(st, elementKey, normalSize, focusSize) {
  if (focusActive(st) && focusIncludes(st, elementKey)) return Math.max(normalSize, Math.min(focusSize, normalSize + 0.9));
  if ((elementKey === 'incircle' || elementKey === 'circumcircle') && st.hoverKey !== elementKey) return Math.max(0.8, normalSize * 0.8);
  return normalSize;
}

// Farbvariante der Ergänzungs-Badges und Kreise nach dem Eingabefeld (SupplementBadgeColor mit HoverSourceName).
function colorVariant(st, key) {
  const variant = VARIANT_FOR_SOURCE[st.sourceName] || (COLOR_VARIANTS.has(st.hoverRaw) ? st.hoverRaw : '');
  return variant && FINE_TO_CANVAS[variant] === key ? variant : key;
}

// ---------- Lage (Desktop Draw) ----------

function positive(value) {
  return Number.isFinite(value) && value > 0;
}

// Umriss von Dreieck und Umkreis im ungedrehten Massstab 1 (B = (0, 0), C = (a, 0), A oben, y nach unten wie im SVG);
// null, wenn der Umkreis nicht bestimmbar ist (TB-9)
function circumcircleBox(a, c, beta, longest) {
  const ax = c * Math.cos(beta);
  const ay = -c * Math.sin(beta);
  if (!finite(ax, ay) || Math.abs(ay) < 1e-12 * longest) return null;
  const oy = ((ax - a / 2) ** 2 + ay ** 2 - (a * a) / 4) / (2 * ay);
  const radius = Math.hypot(a / 2, oy);
  if (!finite(oy, radius)) return null;
  return {
    minX: Math.min(0, ax, a / 2 - radius),
    maxX: Math.max(a, ax, a / 2 + radius),
    minY: Math.min(0, ay, oy - radius),
    maxY: Math.max(0, ay, oy + radius),
  };
}

// Geometrie der Skizze in Bildschirmpixeln (für Tests und die App, z. B. Zoom um den Mauszeiger).
// → { ok: false, reason } oder { ok: true, A, B, C, centroid, scale, bounds, incircle, circumcircle, … }
export function computeTriangleLayout(state) {
  const st = normalizeState(state);
  return layoutFor(st, st.width, st.height);
}

function layoutFor(st, W, H) {
  const fail = (reason) => ({ ok: false, reason });
  if (!positive(W) || !positive(H)) return fail('canvas');
  const sol = st.solution;
  if (!sol || sol.success === false) return fail('empty');
  const aOrig = Number(sol.a);
  const bOrig = Number(sol.b);
  const cOrig = Number(sol.c);
  const alpha = Number(sol.alpha);
  const beta = Number(sol.beta);
  const gamma = Number(sol.gamma);
  if (!finite(aOrig, bOrig, cOrig) || !finite(alpha, beta, gamma)) return fail('values');
  if (!Number.isFinite(st.zoom) || st.zoom <= 0) return fail('zoom');
  if (!finite(st.offsetX, st.offsetY, st.rotation)) return fail('view');
  if (aOrig <= 0 || bOrig <= 0 || cOrig <= 0) return fail('values');

  const margin = 30;
  const maxWidth = W - 2 * margin;
  const maxHeight = H - 2 * margin;
  if (maxWidth <= 0 || maxHeight <= 0) return fail('small');
  const longest = Math.max(aOrig, bOrig, cOrig);
  // Nur Web (Prüfrunde 05.12., TB-9): Mit „In- und Umkreis“ passt die Skizze auch den Umkreis ein. Das Dreieck wird
  // dafür nie grösser als nach Desktop-Massstab, nur kleiner und auf die Mitte von Dreieck und Kreis gesetzt.
  // Prüfrunde 2 (TB2-5): Das Dreieck ist die Hauptsache. Der Umkreis wird nur eingepasst, solange das Dreieck dabei
  // höchstens 15 % kleiner wird als ohne Kreis (Verhältnis ≈ sin des grössten Winkels, also bis etwa 122°);
  // stumpfere Dreiecke behalten den Desktop-Massstab, der Kreis wird angeschnitten (Vermerk unten rechts).
  let fitScale = Math.min(maxWidth / longest, maxHeight / longest);
  let fitCircle = st.showCircles ? circumcircleBox(aOrig, cOrig, beta, longest) : null;
  if (fitCircle) {
    const circleScale = Math.min(fitScale, maxWidth / (fitCircle.maxX - fitCircle.minX), maxHeight / (fitCircle.maxY - fitCircle.minY));
    if (circleScale >= CIRCLE_FIT_MIN * fitScale) fitScale = circleScale;
    else fitCircle = null;
  }
  const scale = fitScale * st.zoom;
  if (!Number.isFinite(scale) || scale <= 0) return fail('scale');
  const a = aOrig * scale;
  const b = bOrig * scale;
  const c = cOrig * scale;

  // B = (x1, y1) links unten, C = (x2, y2) rechts, A = (x3, y3) oben
  let x1 = 0;
  let y1 = 0;
  let x2 = a;
  let y2 = 0;
  let x3 = c * Math.cos(beta);
  let y3 = -c * Math.sin(beta);
  const minX = Math.min(x1, x2, x3);
  const maxX = Math.max(x1, x2, x3);
  const minY = Math.min(y1, y2, y3);
  const maxY = Math.max(y1, y2, y3);
  const adjustedX = fitCircle ? W / 2 - ((fitCircle.minX + fitCircle.maxX) / 2) * scale + st.offsetX : (W - (maxX - minX)) / 2 - minX + st.offsetX;
  const adjustedY = fitCircle ? H / 2 - ((fitCircle.minY + fitCircle.maxY) / 2) * scale + st.offsetY : (H - (maxY - minY)) / 2 - minY + st.offsetY;
  x1 += adjustedX; y1 += adjustedY;
  x2 += adjustedX; y2 += adjustedY;
  x3 += adjustedX; y3 += adjustedY;
  const cx = (x1 + x2 + x3) / 3;
  const cy = (y1 + y2 + y3) / 3;
  if (st.mirror) {
    x1 = 2 * cx - x1;
    x2 = 2 * cx - x2;
    x3 = 2 * cx - x3;
  }
  if (!finite(x1, y1, x2, y2, x3, y3, cx, cy)) return fail('values');

  const angle = st.rotation * DEG;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rot = (p) => (st.rotation === 0 ? pt(p.x, p.y) : pt(cx + (p.x - cx) * cos - (p.y - cy) * sin, cy + (p.x - cx) * sin + (p.y - cy) * cos));
  const pre = { A: pt(x3, y3), B: pt(x1, y1), C: pt(x2, y2) };
  const A = rot(pre.A);
  const B = rot(pre.B);
  const C = rot(pre.C);
  const centroid = pt(cx, cy);
  const bMinX = Math.min(x1, x2, x3);
  const bMaxX = Math.max(x1, x2, x3);
  const bMinY = Math.min(y1, y2, y3);
  const bMaxY = Math.max(y1, y2, y3);
  const bounds = [rot(pt(bMinX, bMinY)), rot(pt(bMaxX, bMinY)), rot(pt(bMaxX, bMaxY)), rot(pt(bMinX, bMaxY))];

  // Werte der Lösung (fehlt einer, aus den Seiten wie TriangleSolver)
  const s = (aOrig + bOrig + cOrig) / 2;
  const heron = Math.sqrt(Math.max(0, s * (s - aOrig) * (s - bOrig) * (s - cOrig)));
  const value = (field, fallback) => (Number.isFinite(Number(sol[field])) ? Number(sol[field]) : fallback);
  const area = value('area', heron);
  const values = {
    area,
    perimeter: value('perimeter', 2 * s),
    semiperimeter: value('semiperimeter', Number.isFinite(Number(sol.perimeter)) ? Number(sol.perimeter) / 2 : s),
    heightA: value('heightA', (2 * area) / aOrig),
    heightB: value('heightB', (2 * area) / bOrig),
    heightC: value('heightC', (2 * area) / cOrig),
    inradius: value('inradius', s > 0 ? heron / s : 0),
    circumradius: value('circumradius', heron > 0 ? (aOrig * bOrig * cOrig) / (4 * heron) : 0),
  };

  // Inkreis: Radius aus der Lösung, Mittelpunkt mit den Seiten gewichtet (Desktop)
  let incircle = null;
  const inradiusScaled = values.inradius * scale;
  if (positive(inradiusScaled)) {
    const sum = a + b + c;
    const center = pt((a * A.x + b * B.x + c * C.x) / sum, (a * A.y + b * B.y + c * C.y) / sum);
    const touch = projectOnLine(center, B, C);
    if (pointFinite(center) && pointFinite(touch)) incircle = { x: center.x, y: center.y, r: inradiusScaled, touch: pt(touch.x, touch.y) };
  }

  // Umkreis aus den Ecken (Desktop: nur bei |Nenner| > 1e-7)
  let circumcircle = null;
  {
    const ax = A.x - cx;
    const ay = A.y - cy;
    const bx = B.x - cx;
    const by = B.y - cy;
    const qx = C.x - cx;
    const qy = C.y - cy;
    const denominator = 2 * (ax * (by - qy) + bx * (qy - ay) + qx * (ay - by));
    if (Math.abs(denominator) > 0.0000001) {
      const aa = ax * ax + ay * ay;
      const bb = bx * bx + by * by;
      const cc = qx * qx + qy * qy;
      const ux = (aa * (by - qy) + bb * (qy - ay) + cc * (ay - by)) / denominator;
      const uy = (aa * (qx - bx) + bb * (ax - qx) + cc * (bx - ax)) / denominator;
      const center = pt(cx + ux, cy + uy);
      const radius = dist(center, A);
      if (pointFinite(center) && positive(radius)) circumcircle = { x: center.x, y: center.y, R: radius };
    }
  }

  return {
    ok: true, width: W, height: H, scale, aOrig, bOrig, cOrig, alpha, beta, gamma, values,
    pre, A, B, C, centroid, rot, bounds, incircle, circumcircle, circleFitted: !!fitCircle,
  };
}

// ---------- Beschriftungen: Kollisionsausweichung ----------

// Desktop ResolveLabelPosition: Rechteck in die Fläche klemmen (Rand 4), dann 13 Versuche rundum. Hier zuerst die
// eigenen Kandidaten (frei von Beschriftungen und Linien), dann die Desktop-Versuche, zuletzt eine Spiralsuche,
// damit sich keine zwei Beschriftungen überdecken. Linien kreuzen ist nur ein Nachteil, kein Ausschluss.
function createPlacer(W, H) {
  const margin = 4;
  const rects = [];
  const segments = [];
  const clampRect = (x, y, w, h) => ({
    x: Math.max(margin, Math.min(x, W - w - margin)),
    y: Math.max(margin, Math.min(y, H - h - margin)),
    w,
    h,
  });
  const rectAt = (c, w, h) => clampRect(c.x - w / 2, c.y - h / 2, w, h);
  const hitsLabel = (q) => rects.some((p) => q.x < p.x + p.w + 1 && q.x + q.w + 1 > p.x && q.y < p.y + p.h + 1 && q.y + q.h + 1 > p.y);
  const lineCost = (q) => {
    let cost = 0;
    for (const s of segments) {
      if (segmentHitsRect(s, { x1: q.x - s.pad, y1: q.y - s.pad, x2: q.x + q.w + s.pad, y2: q.y + q.h + s.pad })) cost += s.weight;
    }
    return cost;
  };
  const desktopOffsets = (w, h) => {
    const dy = h + 7;
    const dx = w + 9;
    return [[0, dy], [0, -dy], [dx, 0], [-dx, 0], [dx, dy], [-dx, dy], [dx, -dy], [-dx, -dy], [0, 2 * dy], [0, -2 * dy], [2 * dx, 0], [-2 * dx, 0]];
  };
  const commit = (rect) => {
    rects.push(rect);
    return rect;
  };
  return {
    segment(p, q, pad = 2, weight = 1) {
      if (pointFinite(p) && pointFinite(q)) segments.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, pad, weight });
    },
    // belegte Fläche ohne eigenes Badge (Lageangabe unten rechts): Beschriftungen weichen ihr aus
    reserve(x, y, w, h) {
      if ([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0) rects.push({ x, y, w, h });
    },
    // ignoreLines: nur anderen Beschriftungen ausweichen (Desktop; für die Ergänzungs-Badges am Mittelpunkt)
    place(w, h, candidates, ignoreLines = false) {
      const list = candidates.filter(pointFinite);
      if (!list.length) list.push(pt(W / 2, H / 2));
      let best = null;
      const consider = (rect) => {
        if (hitsLabel(rect)) return false;
        const cost = ignoreLines ? 0 : lineCost(rect);
        if (!best || cost < best.cost) best = { rect, cost };
        return cost === 0;
      };
      for (const c of list) {
        const rect = rectAt(c, w, h);
        if (consider(rect)) return commit(rect);
      }
      const base = rectAt(list[0], w, h);
      for (const [ox, oy] of desktopOffsets(w, h)) {
        const rect = clampRect(base.x + ox, base.y + oy, w, h);
        if (consider(rect)) return commit(rect);
      }
      if (best) return commit(best.rect);
      // Spiralsuche: erster Ring mit freier Stelle, darin die mit den wenigsten gekreuzten Linien
      const stepX = w * 0.35 + 6;
      const stepY = h * 0.6 + 4;
      for (let ring = 1; ring <= 14; ring++) {
        for (let i = -ring; i <= ring; i++) {
          for (let j = -ring; j <= ring; j++) {
            if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
            consider(clampRect(base.x + i * stepX, base.y + j * stepY, w, h));
          }
        }
        if (best) return commit(best.rect);
      }
      return commit(base);
    },
  };
}

// ---------- Zeichenteile ----------

// Lage einer Seite p–q für ihre Beschriftung: Richtung, Normale nach aussen (vom Gegenpunkt weg) und Mitte.
function sideGeometry(p, q, opposite) {
  const length = dist(p, q);
  if (!(length > 1e-6)) return null;
  const dir = pt((q.x - p.x) / length, (q.y - p.y) / length);
  let normal = pt(dir.y, -dir.x);
  if ((opposite.x - p.x) * normal.x + (opposite.y - p.y) * normal.y > 0) normal = mul(normal, -1);
  return { dir, normal, center: mid(p, q) };
}

// ---------- SVG ----------

function svgRoot(st, W, H, status, active, body) {
  const attr = (value) => (Number.isFinite(value) ? String(Math.round(value * 1000) / 1000) : '');
  return `<svg class="tri-figure${active ? ' has-focus' : ''}" xmlns="http://www.w3.org/2000/svg" width="${r(W)}" height="${r(H)}" viewBox="0 0 ${r(W)} ${r(H)}"`
    + ` role="img" aria-label="${escapeHtml(st.texts.aria || '')}" data-status="${status}" data-hover="${escapeHtml(st.hoverKey)}"`
    + ` data-zoom="${attr(st.zoom)}" data-offset-x="${attr(st.offsetX)}" data-offset-y="${attr(st.offsetY)}" data-rotation="${attr(st.rotation)}" data-mirror="${st.mirror ? 1 : 0}"`
    + ` font-family="${FONT}" shape-rendering="geometricPrecision" text-rendering="geometricPrecision" style="-webkit-user-select:none;user-select:none">`
    + `${body}</svg>`;
}

// Desktop DrawWatermark: Schriftzug schräg (45°) gekachelt, sehr hell.
function watermarkSvg(st, W, H) {
  const label = st.watermark.trim();
  if (!label) return '';
  const items = [];
  let row = 0;
  for (let y = -H; y <= H; y += 220, row++) {
    const xStart = row % 2 === 0 ? -W : -W + 240;
    for (let x = xStart; x <= W; x += 520) items.push(`<text x="${r(x)}" y="${r(y + 4)}" text-anchor="middle">${escapeHtml(label)}</text>`);
  }
  return `<g class="tri-watermark" transform="translate(${r(W / 2)} ${r(H / 2)}) rotate(45)" fill="${COLORS.watermark}" fill-opacity="0.09" font-size="12" pointer-events="none" aria-hidden="true">${items.join('')}</g>`;
}

// Hinweis ohne Lösung (in der Mitte) und die Bedienung darunter; bei „Nicht lösbar“ nur der Verweis auf die Meldung.
function emptyHintSvg(st, W, H) {
  const maxWidth = Math.max(80, W - 48);
  const lines = [];
  for (const paragraph of String((st.failure ? st.texts.failure : st.texts.empty) || '').split('\n')) lines.push(...wrapText(paragraph, 13, maxWidth));
  const controls = st.texts.controls && !st.failure ? wrapText(String(st.texts.controls), 11.5, maxWidth) : [];
  if (!lines.length && !controls.length) return '';
  const total = lines.length * 19 + (controls.length ? 10 + controls.length * 16 : 0);
  let y = H / 2 - total / 2 + 13;
  const parts = [];
  for (const line of lines) {
    parts.push(`<text x="${r(W / 2)}" y="${r(y)}" text-anchor="middle" font-size="13" fill="${COLORS.muted}">${escapeHtml(line)}</text>`);
    y += 19;
  }
  if (controls.length) y += 10;
  for (const line of controls) {
    parts.push(`<text class="tri-hint-controls" x="${r(W / 2)}" y="${r(y - 2)}" text-anchor="middle" font-size="11.5" fill="${COLORS.muted}" fill-opacity="0.85">${escapeHtml(line)}</text>`);
    y += 16;
  }
  return `<g class="tri-hint" pointer-events="none">${parts.join('')}</g>`;
}

const formatWhole = (value) => {
  const whole = Math.round(Number(value) || 0);
  return whole === 0 ? '0' : String(whole).replace('-', '−');
};

// ---------- Skizze ----------

// state siehe README (js/figure.js). Gibt immer ein vollständiges <svg> zurück (ohne DOM, auch in Node).
export function renderTriangleSvg(state) {
  const st = normalizeState(state);
  const W = positive(st.width) ? st.width : 0;
  const H = positive(st.height) ? st.height : 0;
  if (!W || !H) return svgRoot(st, Math.max(1, r(W) || 1), Math.max(1, r(H) || 1), 'invalid', false, '');

  const back = [watermarkSvg(st, W, H)];
  const layout = layoutFor(st, W, H);
  if (!layout.ok) {
    const front = layout.reason === 'empty' ? emptyHintSvg(st, W, H) : '';
    return svgRoot(st, W, H, layout.reason === 'empty' ? (st.failure ? 'failure' : 'empty') : 'invalid', false, back.join('') + front);
  }

  const { A, B, C, values } = layout;
  const active = focusActive(st);
  const includes = (key) => focusIncludes(st, key);
  const dimmed = (key) => active && !includes(key);
  const stateClass = (key) => (!active ? '' : includes(key) ? ' is-focus' : ' is-dim');
  const dimAttr = (key, opacity) => (dimmed(key) ? ` opacity="${opacity}"` : '');
  const pen = (key, normal, focus) => penSize(st, key, normal, focus);
  const fmt = (value) => (Number.isFinite(value) ? formatMeasure(value, st.decimals) : '–');
  const placer = createPlacer(W, H);
  const shapes = [];
  const hits = [];
  const labels = [];
  const front = [];

  // Hilfsrahmen (DrawBounds): achsparalleles Rechteck um das Dreieck, mitgedreht
  if (st.showHelpers && layout.bounds.every(pointFinite)) {
    const quarter = ((st.rotation % 90) + 90) % 90;
    const sharp = quarter < 1e-9 || 90 - quarter < 1e-9 ? ' shape-rendering="crispEdges"' : '';
    const d = `M${layout.bounds.map(xy).join(' L')} Z`;
    back.push(`<path class="tri-bounds${active ? ' is-dim' : ''}" d="${d}" fill="none" stroke="${COLORS.bounds}" stroke-opacity="${active ? 0.12 : 0.18}" stroke-width="1" stroke-dasharray="6 3" pointer-events="none"${sharp}/>`);
  }

  // Fläche: Trefferfläche für „area“, beim Überfahren hell gefüllt
  const areaFilled = !st.coreOnly && st.hoverKey === 'area';
  shapes.push(`<polygon class="tri-area c-area${stateClass('area')}${areaFilled ? ' is-filled' : ''}" data-key="area" points="${xy(A)} ${xy(B)} ${xy(C)}" fill="${areaFilled ? BADGE_COLORS.area : 'transparent'}"${areaFilled ? ' fill-opacity="0.8"' : ''} stroke="none"/>`);

  // Kreise (DrawCircles): gestrichelt, Radius als Strich vom Mittelpunkt, Mittelpunkt als Punkt. Nur Web (Prüfrunde 2,
  // TB2-9): eine Farbe je Kreis (hell wie dunkel), beide Radien ohne Pfeilspitze und klein mit „r“ bzw. „R“ beschriftet
  // (die Beschriftung folgt unten mit den anderen, damit sie ihnen ausweicht)
  const maxCircle = 20 * Math.max(W, H);
  const radiusLabels = [];
  let circleCut = false;
  const circleSvg = (key, radiusKey, circle, radius, radiusEnd, name) => {
    const variant = colorVariant(st, key);
    const color = CIRCLE_COLORS[key];
    const width = pen(key, 1, 2.5);
    const center = pt(circle.x, circle.y);
    const parts = [`<circle class="tri-circle-line" cx="${r(center.x)}" cy="${r(center.y)}" r="${r(radius)}" fill="none" stroke="${color}" stroke-width="${r(width * 10) / 10}" stroke-dasharray="8 4"/>`];
    const length = dist(center, radiusEnd);
    if (length > 4) {
      parts.push(`<g class="tri-radius" data-key="${radiusKey}"><line class="tri-radius-line" ${lineAttrs(center, radiusEnd)} stroke="${color}" stroke-width="${r(Math.max(0.8, width * 0.8) * 10) / 10}" stroke-linecap="butt"${crisp(center, radiusEnd)}/></g>`);
      if (length > 18) radiusLabels.push({ key, radiusKey, name, center, end: radiusEnd });
    }
    parts.push(`<circle class="tri-center" cx="${r(center.x)}" cy="${r(center.y)}" r="2" fill="${color}"/>`);
    shapes.push(`<g class="tri-circle k-${key} c-${variant}${stateClass(key)}" data-key="${key}" pointer-events="none"${dimAttr(key, DIM_SHAPE)}>${parts.join('')}</g>`);
    hits.push(`<circle class="tri-hit" data-key="${key}" cx="${r(center.x)}" cy="${r(center.y)}" r="${r(radius)}" fill="none" stroke="transparent" stroke-width="10"/>`);
    if (length > 4) hits.push(`<line class="tri-hit" data-key="${radiusKey}" ${lineAttrs(center, radiusEnd)} stroke="transparent" stroke-width="10"/>`);
    placer.segment(center, radiusEnd, 1, 0.5);
  };
  if (st.showCircles) {
    const cc = layout.circumcircle;
    if (cc && cc.R <= maxCircle) {
      circleSvg('circumcircle', 'circumradius', cc, cc.R, A, 'R');
      circleCut = cc.x - cc.R < -0.5 || cc.y - cc.R < -0.5 || cc.x + cc.R > W + 0.5 || cc.y + cc.R > H + 0.5;
    }
    const ic = layout.incircle;
    if (ic && ic.r <= maxCircle) circleSvg('incircle', 'inradius', ic, ic.r, ic.touch, 'r');
  }

  // Winkelbögen (DrawAngleArc): Sektor, rechter Winkel mit Punkt
  const arcs = {};
  const arcSvg = (key, vertex, leg1, leg2) => {
    const length1 = dist(vertex, leg1);
    const length2 = dist(vertex, leg2);
    if (!(length1 > 0) || !(length2 > 0)) return;
    const radius = Math.max(16, Math.min(34, Math.min(length1, length2) * 0.18));
    const start = Math.atan2(leg1.y - vertex.y, leg1.x - vertex.x);
    const end = Math.atan2(leg2.y - vertex.y, leg2.x - vertex.x);
    const delta = shortestAngleDelta(start, end);
    if (!(Math.abs(delta) >= 0.0001)) return;
    const polar = (angle, distance) => pt(vertex.x + Math.cos(angle) * distance, vertex.y + Math.sin(angle) * distance);
    const p1 = polar(start, radius);
    const p2 = polar(start + delta, radius);
    const fill = BADGE_COLORS[key];
    const border = borderColor(fill);
    let dot = '';
    if (Math.abs(Math.abs(delta) - Math.PI / 2) <= Math.PI / 360) {
      const q = polar(start + delta / 2, radius * 0.54);
      dot = `<circle class="tri-arc-dot" cx="${r(q.x)}" cy="${r(q.y)}" r="${r(pen(key, 2.4, 3.2))}" fill="${border}" fill-opacity="${BORDER_OPACITY}"/>`;
    }
    const d = `M${xy(vertex)} L${xy(p1)} A${r(radius)},${r(radius)} 0 0 ${delta > 0 ? 1 : 0} ${xy(p2)} Z`;
    shapes.push(`<g class="tri-angle k-${key} c-${key}${stateClass(key)}" data-key="${key}"${dimAttr(key, DIM_SHAPE)}>`
      + `<path class="tri-arc" d="${d}" fill="${fill}" fill-opacity="${FILL_OPACITY}" stroke="${border}" stroke-opacity="${BORDER_OPACITY}" stroke-width="${r(pen(key, 1.1, 1.8) * 10) / 10}" stroke-linejoin="miter"/>${dot}</g>`);
    arcs[key] = { radius };
    let previous = vertex;
    for (let i = 1; i <= 6; i++) {
      const next = polar(start + (delta * (i - 1)) / 5, radius);
      if (i > 1) placer.segment(previous, next, 0, 0.5);
      previous = next;
    }
  };
  arcSvg('alpha', A, B, C);
  arcSvg('beta', B, C, A);
  arcSvg('gamma', C, A, B);

  // Höhen (DrawHeights): gestrichelt bis zum Fusspunkt, rechter Winkel am Fusspunkt, Verlängerung der Seite
  // (Hilfslinie), wenn der Fusspunkt ausserhalb liegt (stumpfes Dreieck)
  const heightShown = (key) => {
    if (st.showConstruction === false) return false;
    if (st.showConstruction === true) return true;
    if (st.coreOnly) return false;
    return st.hoverKey === key;
  };
  const heightDefs = [
    { key: 'heightA', vertex: A, p: B, q: C, value: values.heightA },
    { key: 'heightB', vertex: B, p: C, q: A, value: values.heightB },
    { key: 'heightC', vertex: C, p: A, q: B, value: values.heightC },
  ];
  const heights = [];
  for (const h of heightDefs) {
    if (!heightShown(h.key)) continue;
    const foot = projectOnLine(h.vertex, h.p, h.q);
    if (!pointFinite(foot)) continue;
    const footPoint = pt(foot.x, foot.y);
    const length = dist(h.vertex, footPoint);
    if (!(length > 0.5)) continue;
    const parts = [];
    if (foot.t < 0 || foot.t > 1) {
      const from = foot.t < 0 ? h.p : h.q;
      parts.push(`<line class="tri-extension" ${lineAttrs(from, footPoint)} stroke="${COLORS.extension}" stroke-width="1" stroke-dasharray="2 3"${crisp(from, footPoint)}/>`);
    }
    parts.push(`<line class="tri-height-line" ${lineAttrs(h.vertex, footPoint)} stroke="${HEIGHT_COLORS[h.key]}" stroke-width="${r(pen(h.key, 1.2, 2.4) * 10) / 10}" stroke-dasharray="4 4" stroke-linecap="butt"${crisp(h.vertex, footPoint)}/>`);
    const along = unit(sub(h.q, h.p));
    const towardSide = foot.t > 0.5 ? mul(along, -1) : along;
    const up = unit(sub(h.vertex, footPoint));
    const m = Math.min(7, length * 0.45);
    if (m >= 2) {
      const c1 = add(footPoint, mul(towardSide, m));
      const c2 = add(c1, mul(up, m));
      const c3 = add(footPoint, mul(up, m));
      const sharp = axisAligned(footPoint, c1) ? ' shape-rendering="crispEdges"' : '';
      parts.push(`<path class="tri-right-angle" d="M${xy(c1)} L${xy(c2)} L${xy(c3)}" fill="none" stroke="${HEIGHT_COLORS[h.key]}" stroke-width="1"${sharp}/>`);
    }
    parts.push(`<circle class="tri-foot" cx="${r(footPoint.x)}" cy="${r(footPoint.y)}" r="2.2" fill="${HEIGHT_COLORS[h.key]}"/>`);
    shapes.push(`<g class="tri-height k-${h.key}${stateClass(h.key)}" data-key="${h.key}" pointer-events="none"${dimAttr(h.key, DIM_LINE)}>${parts.join('')}</g>`);
    hits.push(`<line class="tri-hit" data-key="${h.key}" ${lineAttrs(h.vertex, footPoint)} stroke="transparent" stroke-width="10"/>`);
    placer.segment(h.vertex, footPoint, 2, 1);
    heights.push({ ...h, foot: footPoint });
  }

  // Dreieck (DrawTriangle)
  const sideDefs = [
    { key: 'a', p: B, q: C, opposite: A, value: layout.aOrig },
    { key: 'b', p: C, q: A, opposite: B, value: layout.bOrig },
    { key: 'c', p: A, q: B, opposite: C, value: layout.cOrig },
  ];
  const sides = [];
  for (const side of sideDefs) {
    const geometry = sideGeometry(side.p, side.q, side.opposite);
    const width = r(pen(side.key, 1.5, 3.2) * 10) / 10;
    shapes.push(`<g class="tri-side k-${side.key}${stateClass(side.key)}" data-key="${side.key}" pointer-events="none"${dimAttr(side.key, DIM_LINE)}>`
      + `<line class="tri-line" ${lineAttrs(side.p, side.q)} stroke="${COLORS.line}" stroke-width="${width}" stroke-linecap="round"${crisp(side.p, side.q)}/>`
      + '</g>');
    hits.push(`<line class="tri-hit" data-key="${side.key}" ${lineAttrs(side.p, side.q)} stroke="transparent" stroke-width="12" stroke-linecap="round"/>`);
    placer.segment(side.p, side.q, 2, 2);
    sides.push({ ...side, geometry });
  }

  // ---------- Beschriftungen ----------
  const size = st.fontSize;
  const padX = 6;
  const padY = 3;
  const singleBadge = (key, colorKey, content) => {
    const w = richWidth(content, size) + 2 * padX;
    const h = size * 1.25 + 2 * padY;
    return { key, colorKey, lines: [{ text: content, key }], w, h, multi: false };
  };
  const multiBadge = (key, colorKey, lines) => {
    const lineHeight = size * 1.25 + 2;
    const w = Math.max(...lines.map((line, i) => richWidth(line.text, size, i === 0 ? 600 : 400))) + 12;
    const h = lineHeight * lines.length - 2 + 12;
    return { key, colorKey, lines, w, h, multi: true, lineHeight };
  };
  const drawBadge = (spec, rect) => {
    const fill = BADGE_COLORS[spec.colorKey] || '#f8fafc';
    const border = borderColor(fill);
    const isFocus = active && includes(spec.key);
    const parts = [`<rect class="tri-badge-bg" x="${r(rect.x)}" y="${r(rect.y)}" width="${r(rect.w)}" height="${r(rect.h)}" rx="5" fill="${fill}" fill-opacity="${spec.multi ? 0.81 : FILL_OPACITY}" stroke="${border}" stroke-opacity="${BORDER_OPACITY}" stroke-width="${isFocus ? 1.6 : 1}"/>`];
    if (spec.multi) {
      let y = rect.y + 6 + size * 0.95;
      spec.lines.forEach((line, i) => {
        parts.push(`<text class="tri-badge-text" data-key="${line.key}" x="${r(rect.x + 6)}" y="${r(y)}" font-size="${size}" fill="${COLORS.text}"${i === 0 ? ' font-weight="600"' : ''}>${richSvg(line.text, size)}</text>`);
        y += spec.lineHeight;
      });
    } else {
      parts.push(`<text class="tri-badge-text" x="${r(rect.x + rect.w / 2)}" y="${r(rect.y + rect.h / 2 + size * 0.35)}" text-anchor="middle" font-size="${size}" fill="${COLORS.text}">${richSvg(spec.lines[0].text, size)}</text>`);
    }
    labels.push(`<g class="tri-label tri-badge k-${spec.key} c-${spec.colorKey}${stateClass(spec.key)}" data-key="${spec.key}" data-bbox="${r(rect.x)},${r(rect.y)},${r(rect.w)},${r(rect.h)}"${dimAttr(spec.key, DIM_LABEL)}>${parts.join('')}</g>`);
  };
  const placeBadge = (spec, candidates, ignoreLines = false) => drawBadge(spec, placer.place(spec.w, spec.h, candidates, ignoreLines));

  // Lageangabe unten rechts (DrawHints, im Desktop aus): vor allen Beschriftungen als belegt anmelden, sonst liegt
  // sie auf schmalen Skizzen (375 px) über Badges. Nur Web (Prüfrunde 2, TB2-9): in der Sprache der Seite und
  // ganzzahlig („Lage 0 / 0 · Drehung 0°“) statt „X: 0.00, Y: 0.00, Rotation: 0.00°“.
  const hintInfo = st.showHints
    ? `${st.texts.position || 'Lage'} ${formatWhole(st.offsetX)} / ${formatWhole(st.offsetY)} · ${st.texts.rotation || 'Drehung'} ${formatWhole(st.rotation)}°`
    : '';
  let noteY = H - 10;
  if (hintInfo) {
    const hintWidth = textWidth(hintInfo, 12) + 4;
    placer.reserve(W - 10 - hintWidth, noteY - 12, hintWidth, 16);
    noteY -= 16;
  }
  // Nur Web (Prüfrunde 2, TB2-5): Umkreis nicht eingepasst und über den Rand → kleiner Vermerk unten rechts
  const cutNote = circleCut && st.texts.circleCut ? String(st.texts.circleCut) : '';
  if (cutNote) {
    const cutWidth = textWidth(cutNote, 11) + 4;
    placer.reserve(W - 10 - cutWidth, noteY - 11, cutWidth, 15);
  }

  // Nur Web (Prüfrunde 2, TB2-1): Beschriftungen nur zu Punkten in der Fläche (sonst stauen sie sich am Rand)
  const inView = (p) => pointFinite(p) && p.x >= -2 && p.y >= -2 && p.x <= W + 2 && p.y <= H + 2;

  // Eckpunkte A, B, C aussen an der Ecke (Winkelhalbierende)
  const vertexDefs = [
    { name: 'A', key: 'alpha', vertex: A, p: B, q: C },
    { name: 'B', key: 'beta', vertex: B, p: C, q: A },
    { name: 'C', key: 'gamma', vertex: C, p: A, q: B },
  ];
  for (const v of vertexDefs) {
    v.out = outwardBisector(v.vertex, v.p, v.q);
    if (!inView(v.vertex)) continue;
    const w = textWidth(v.name, size, 700) + 2;
    const h = size * 1.05;
    const candidates = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8].map((turn) => {
      const u = rotateVector(v.out, turn);
      return add(v.vertex, mul(u, 4 + halfExtent(u, w, h)));
    });
    const rect = placer.place(w, h, candidates);
    labels.push(`<g class="tri-label tri-vertex" data-key="${v.key}" data-bbox="${r(rect.x)},${r(rect.y)},${r(rect.w)},${r(rect.h)}">`
      + `<text x="${r(rect.x + rect.w / 2)}" y="${r(rect.y + rect.h / 2 + size * 0.36)}" text-anchor="middle" font-size="${size}" font-weight="700" fill="${COLORS.text}" paint-order="stroke" stroke="${COLORS.halo}" stroke-width="3" stroke-linejoin="round">${v.name}</text></g>`);
  }

  // Seiten (DrawSideLabels): „a = …“ direkt neben der Seite, zuerst aussen in der Mitte
  const desktopSide = {
    a: layout.rot(pt((layout.pre.B.x + layout.pre.C.x) / 2, layout.pre.B.y + 20)),
    b: layout.rot(mid(layout.pre.C, layout.pre.A)),
    c: layout.rot(mid(layout.pre.B, layout.pre.A)),
  };
  for (const side of sides) {
    if (!inView(mid(side.p, side.q))) continue;
    const spec = singleBadge(side.key, side.key, `${side.key} = ${fmt(side.value)}`);
    const candidates = [];
    if (side.geometry) {
      const { normal, dir, center } = side.geometry;
      const offset = 5 + halfExtent(normal, spec.w, spec.h);
      const outside = add(center, mul(normal, offset));
      const slide = spec.w / 2 + 10;
      candidates.push(outside, add(outside, mul(dir, slide)), add(outside, mul(dir, -slide)), add(center, mul(normal, offset + spec.h + 4)));
      candidates.push(add(center, mul(normal, -offset)));
    }
    candidates.push(desktopSide[side.key]);
    placeBadge(spec, candidates);
  }

  // Höhen (DrawHeightLabels). Nur Web (Prüfrunde 2, TB2-9): zuerst an der Mitte der Linie, 8 px seitlich (Desktop:
  // bei 35 % vom Eckpunkt), damit die Beschriftung sichtbar zu ihrer Linie gehört
  for (const h of heights) {
    if (!inView(mid(h.vertex, h.foot))) continue;
    const spec = singleBadge(h.key, h.key, `h_${h.key.slice(-1).toLowerCase()} = ${fmt(h.value)}`);
    const dir = unit(sub(h.foot, h.vertex));
    const normal = pt(-dir.y, dir.x);
    const offset = halfExtent(normal, spec.w, spec.h) + 8;
    const candidates = [];
    for (const f of [0.5, 0.35, 0.65, 0.22]) {
      const p = add(h.vertex, mul(sub(h.foot, h.vertex), f));
      candidates.push(add(p, mul(normal, offset)), add(p, mul(normal, -offset)));
    }
    candidates.push(add(h.vertex, mul(sub(h.foot, h.vertex), 0.5)));
    placeBadge(spec, candidates);
  }

  // Winkel (DrawAngleLabels): „α = … °“ aussen an der Ecke, hinter den Massen
  const angleText = (key, radians) => {
    const unitInfo = st.units[key];
    const valueInUnit = fromRadians(radians, unitInfo.name);
    const formatted = Number.isFinite(valueInUnit) ? formatMeasureForUnit(valueInUnit, unitInfo.name, st.decimals) : '–';
    const greek = key === 'alpha' ? 'α' : key === 'beta' ? 'β' : 'γ';
    // Gradzeichen direkt an die Zahl (wie im Lösungsweg), andere Einheiten mit Abstand („50 gon“)
    const unitSuffix = !unitInfo.symbol ? '' : unitInfo.symbol === '°' ? '°' : ` ${unitInfo.symbol}`;
    return `${greek} = ${formatted}${unitSuffix}`;
  };
  const desktopAngle = {
    alpha: layout.rot(pt(layout.pre.A.x - 30, layout.pre.A.y - 10)),
    beta: layout.rot(pt(layout.pre.B.x - 30, layout.pre.B.y + 20)),
    gamma: layout.rot(pt(layout.pre.C.x + 10, layout.pre.C.y + 20)),
  };
  const angleValues = { alpha: layout.alpha, beta: layout.beta, gamma: layout.gamma };
  // Nur Web (Prüfrunde 2, TB2-9): zuerst innen auf der Winkelhalbierenden direkt hinter dem Bogen, dann aussen an
  // der Ecke; landet die Beschriftung trotzdem weiter weg, führt eine dünne Linie in der Farbe des Winkels zum Bogen.
  for (const v of vertexDefs) {
    if (!inView(v.vertex)) continue;
    const spec = singleBadge(v.key, v.key, angleText(v.key, angleValues[v.key]));
    const arcRadius = arcs[v.key] ? arcs[v.key].radius : 16;
    const inward = mul(v.out, -1);
    const candidates = [add(v.vertex, mul(inward, arcRadius + 4 + halfExtent(inward, spec.w, spec.h)))];
    for (const turn of [0, 0.5, -0.5, 1, -1]) {
      const u = rotateVector(v.out, turn);
      candidates.push(add(v.vertex, mul(u, DIM_OFFSET + 12 + halfExtent(u, spec.w, spec.h))));
    }
    candidates.push(desktopAngle[v.key]);
    const rect = placer.place(spec.w, spec.h, candidates);
    const center = pt(rect.x + rect.w / 2, rect.y + rect.h / 2);
    const toward = unit(sub(center, v.vertex));
    const near = DIM_OFFSET + 12 + halfExtent(toward, spec.w, spec.h);
    if (dist(center, v.vertex) > Math.max(near, arcRadius + 4 + halfExtent(toward, spec.w, spec.h)) + 14) {
      const from = add(v.vertex, mul(toward, arcRadius));
      const to = add(center, mul(toward, -halfExtent(toward, spec.w, spec.h)));
      if (dist(from, to) > 6) {
        shapes.push(`<line class="tri-leader c-${v.key}${stateClass(v.key)}" data-key="${v.key}" ${lineAttrs(from, to)} stroke="${borderColor(BADGE_COLORS[v.key])}" stroke-width="1" pointer-events="none"${dimAttr(v.key, DIM_LINE)}/>`);
      }
    }
    drawBadge(spec, rect);
  }

  // Radien: klein „r“ bzw. „R“ an der Mitte des Strichs, in der Farbe des Kreises
  for (const item of radiusLabels) {
    if (!inView(mid(item.center, item.end))) continue;
    const fontSize = Math.max(11, Math.round(size * 0.8));
    const w = textWidth(item.name, fontSize, 600) + 4;
    const h = fontSize * 1.1;
    const dir = unit(sub(item.end, item.center));
    const normal = pt(-dir.y, dir.x);
    const candidates = [];
    for (const f of [0.5, 0.35, 0.65]) {
      const p = add(item.center, mul(sub(item.end, item.center), f));
      candidates.push(add(p, mul(normal, halfExtent(normal, w, h) + 3)), add(p, mul(normal, -(halfExtent(normal, w, h) + 3))));
    }
    const rect = placer.place(w, h, candidates);
    const color = CIRCLE_COLORS[item.key];
    labels.push(`<g class="tri-label tri-radius-label k-${item.key}${stateClass(item.key)}" data-key="${item.radiusKey}" data-bbox="${r(rect.x)},${r(rect.y)},${r(rect.w)},${r(rect.h)}"${dimAttr(item.key, DIM_LABEL)}>`
      + `<text x="${r(rect.x + rect.w / 2)}" y="${r(rect.y + rect.h / 2 + fontSize * 0.36)}" text-anchor="middle" font-size="${fontSize}" font-weight="600" fill="${color}" paint-order="stroke" stroke="${COLORS.halo}" stroke-width="3" stroke-linejoin="round">${item.name}</text></g>`);
  }

  // Ergänzungs-Badges beim Überfahren (DrawSupplementHoverLabels)
  if (!st.coreOnly) {
    const centroid = layout.centroid;
    const texts = st.texts;
    if (st.hoverKey === 'area' && values.area > 0) {
      placeBadge(multiBadge('area', colorVariant(st, 'area'), [
        { text: texts.area, key: 'area' },
        { text: `F = ${fmt(values.area)}`, key: 'area' },
      ]), [centroid], true);
    } else if (st.hoverKey === 'perimeter' && values.perimeter > 0) {
      placeBadge(multiBadge('perimeter', colorVariant(st, 'perimeter'), [
        { text: texts.perimeter, key: 'perimeter' },
        { text: `U = ${fmt(values.perimeter)}`, key: 'perimeter' },
        { text: `s = ${fmt(values.semiperimeter)}`, key: 'semiperimeter' },
      ]), [layout.rot(pt(centroid.x, centroid.y + 34))], true);
    } else if (st.hoverKey === 'incircle' && values.inradius > 0) {
      const anchor = layout.incircle ? pt(layout.incircle.x, layout.incircle.y) : centroid;
      const radius = values.inradius;
      placeBadge(multiBadge('incircle', colorVariant(st, 'incircle'), [
        { text: texts.incircle, key: 'incircle' },
        { text: `r = ${fmt(radius)}`, key: 'inradius' },
        { text: `d_i = ${fmt(2 * radius)}`, key: 'incircleDiameter' },
        { text: `U_i = ${fmt(2 * Math.PI * radius)}`, key: 'incircleCircumference' },
        { text: `F_i = ${fmt(Math.PI * radius * radius)}`, key: 'incircleArea' },
      ]), [anchor], true);
    } else if (st.hoverKey === 'circumcircle' && values.circumradius > 0) {
      const cc = layout.circumcircle;
      const anchor = cc ? mid(pt(cc.x, cc.y), A) : centroid;
      const radius = values.circumradius;
      placeBadge(multiBadge('circumcircle', colorVariant(st, 'circumcircle'), [
        { text: texts.circumcircle, key: 'circumcircle' },
        { text: `R = ${fmt(radius)}`, key: 'circumradius' },
        { text: `d_u = ${fmt(2 * radius)}`, key: 'circumcircleDiameter' },
        { text: `U_u = ${fmt(2 * Math.PI * radius)}`, key: 'circumcircleCircumference' },
        { text: `F_u = ${fmt(Math.PI * radius * radius)}`, key: 'circumcircleArea' },
      ]), [anchor], true);
    }
  }

  // Lageangabe unten rechts (oben vor den Beschriftungen als belegt angemeldet)
  if (hintInfo) {
    const info = hintInfo;
    front.push(`<text class="tri-hint-position" x="${r(W - 10)}" y="${r(H - 10)}" text-anchor="end" font-size="12" fill="${COLORS.bounds}"${active ? ` fill-opacity="${DIM_LINE}"` : ''} pointer-events="none">${escapeHtml(info)}</text>`);
  }
  if (cutNote) {
    front.push(`<text class="tri-circle-cut" x="${r(W - 10)}" y="${r(noteY)}" text-anchor="end" font-size="11" fill="${COLORS.muted}" pointer-events="none">${escapeHtml(cutNote)}</text>`);
  }

  const body = back.join('') + `<g class="tri-shapes">${shapes.join('')}</g>` + `<g class="tri-hits">${hits.join('')}</g>`
    + `<g class="tri-labels">${labels.join('')}</g>` + front.join('');
  // Nur Web (Prüfrunde 2, TB2-18): Bildschirmleser hören die Masse, nicht nur „Dreiecksskizze“
  const spoken = [...sideDefs.map((side) => `${side.key} = ${fmt(side.value)}`), ...vertexDefs.map((v) => angleText(v.key, angleValues[v.key]))];
  return svgRoot({ ...st, texts: { ...st.texts, aria: `${st.texts.aria}: ${spoken.join(', ')}` } }, W, H, 'ok', active, body);
}

// ---------- Bedienung im Browser ----------

// Bindet Maus, Rad und Touch an container (das Element, in das die App das SVG schreibt; es darf beim Neuzeichnen
// ersetzt werden, die Bindung bleibt am Container). handlers (alle optional):
//   onHover(key | '')            Zeiger über einem Element mit data-key bzw. ausserhalb
//   onClick(key | '')            Klick/Tippen ohne Ziehen (Touch ohne onClick: Tippen setzt bzw. löscht den Hover)
//   onPan(dx, dy)                Ziehen (linke Maustaste bzw. zwei Finger), Verschiebung in SVG-Pixeln seit dem
//                                letzten Aufruf
//   onZoom(factor, x, y)         Mausrad bzw. zwei Finger, Faktor > 1 = grösser, (x, y) Mittelpunkt in SVG-Pixeln
// Nur Web (Prüfrunde 2, TB2-1): Ein Finger verschiebt nicht, damit die Seite über der Skizze scrollt (CSS
// touch-action: pan-x pan-y); Tippen bleibt Tippen. Mit zwei Fingern wird verschoben und gezoomt, solange sie liegen
// (auch mit dem letzten, wenn einer gehoben wird); touchmove mit zwei Fingern hält die Seite dabei an.
//   onFontSize(delta)            Shift + Mausrad: +1 bzw. −1
//   onReset()                    Strg + Doppelklick (Desktop: Lage und Drehung zurücksetzen)
//   onMirror()                   Doppelklick ohne Strg (Desktop: spiegeln)
//   onRotate(degrees)            Ziehen mit der rechten Maustaste: neue Drehung in Grad (Shift rastet auf 45°)
// Gibt eine Funktion zurück, die die Bindung wieder löst.
export function bindFigureInteractions(container, handlers = {}) {
  if (!container || typeof container.addEventListener !== 'function') return () => {};
  const h = handlers && typeof handlers === 'object' ? handlers : {};
  const has = (name) => typeof h[name] === 'function';
  const call = (name, ...args) => {
    if (has(name)) h[name](...args);
  };
  const pointers = new Map();
  let drag = null;
  let lastKey = null;
  let wheelFont = 0;

  const svgElement = () => (typeof container.querySelector === 'function' ? container.querySelector('svg') : null);
  const metrics = () => {
    const svg = svgElement();
    if (!svg || typeof svg.getBoundingClientRect !== 'function') return { left: 0, top: 0, kx: 1, ky: 1, vx: 0, vy: 0, height: 0 };
    const rect = svg.getBoundingClientRect();
    const box = svg.viewBox && svg.viewBox.baseVal;
    const kx = box && box.width > 0 && rect.width > 0 ? box.width / rect.width : 1;
    const ky = box && box.height > 0 && rect.height > 0 ? box.height / rect.height : kx;
    return { left: rect.left, top: rect.top, kx, ky, vx: box ? box.x : 0, vy: box ? box.y : 0, height: rect.height };
  };
  const toSvg = (clientX, clientY, m = metrics()) => ({ x: (clientX - m.left) * m.kx + m.vx, y: (clientY - m.top) * m.ky + m.vy });
  const svgNumber = (name) => {
    const svg = svgElement();
    const value = svg && typeof svg.getAttribute === 'function' ? Number(svg.getAttribute(name)) : NaN;
    return Number.isFinite(value) ? value : 0;
  };
  const keyAt = (target) => {
    let element = target;
    if (element && element.nodeType === 3) element = element.parentNode;
    const hit = element && typeof element.closest === 'function' ? element.closest('[data-key]') : null;
    if (!hit) return '';
    if (typeof container.contains === 'function' && !container.contains(hit)) return '';
    return hit.getAttribute('data-key') || '';
  };
  const setHover = (key) => {
    if (key === lastKey) return;
    lastKey = key;
    call('onHover', key);
  };
  const setDragging = (on) => {
    if (container.classList) container.classList[on ? 'add' : 'remove']('tri-dragging');
  };
  const pinchInfo = () => {
    const [p, q] = [...pointers.values()];
    return { distance: Math.hypot(q.x - p.x, q.y - p.y), x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  };

  const onPointerDown = (event) => {
    const mouse = event.pointerType === 'mouse' || !event.pointerType;
    if (mouse && event.button !== 0 && event.button !== 2) return;
    if (mouse && event.button === 2 && !has('onRotate')) return;
    if (pointers.size >= 2) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, target: event.target, type: event.pointerType || 'mouse' });
    try {
      if (typeof container.setPointerCapture === 'function') container.setPointerCapture(event.pointerId);
    } catch {
      // Zeiger schon weg: ohne Fangen weiter
    }
    if (pointers.size === 1) {
      const mode = event.pointerType === 'touch' ? 'tap' : mouse && event.button === 2 ? 'rotate' : 'pan';
      drag = { mode, moved: false, startRotation: svgNumber('data-rotation'), total: 0, last: null };
    } else {
      drag = { mode: 'pinch', moved: true, ...pinchInfo() };
    }
    setDragging(true);
  };

  const onPointerMove = (event) => {
    const p = pointers.get(event.pointerId);
    if (!p) {
      if (!drag && event.pointerType !== 'touch') setHover(keyAt(event.target));
      return;
    }
    const m = metrics();
    const dxClient = event.clientX - p.x;
    const dyClient = event.clientY - p.y;
    p.x = event.clientX;
    p.y = event.clientY;
    if (!drag) return;
    if (Math.hypot(event.clientX - p.startX, event.clientY - p.startY) > 4) drag.moved = true;
    // ein Finger: nichts verschieben und die Seite nicht anhalten (sie scrollt)
    if (drag.mode === 'tap') return;
    if (drag.mode === 'pinch' && pointers.size >= 2) {
      const now = pinchInfo();
      if (now.x !== drag.x || now.y !== drag.y) call('onPan', (now.x - drag.x) * m.kx, (now.y - drag.y) * m.ky);
      if (drag.distance > 0 && now.distance > 0 && now.distance !== drag.distance) {
        const center = toSvg(now.x, now.y, m);
        call('onZoom', now.distance / drag.distance, center.x, center.y);
      }
      Object.assign(drag, now);
    } else if (drag.mode === 'pan') {
      if (dxClient || dyClient) call('onPan', dxClient * m.kx, dyClient * m.ky);
    } else if (drag.mode === 'rotate') {
      // Desktop MouseDrag: 1 px senkrecht = 1°, mit Shift auf 45° gerastet, Rest von 360
      drag.total += dyClient;
      const temp = Math.round(drag.startRotation + drag.total);
      const rotation = event.shiftKey ? (Math.round(temp / 45) * 45) % 360 : temp % 360;
      if (rotation !== drag.last) {
        drag.last = rotation;
        call('onRotate', rotation);
      }
    }
    if (typeof event.preventDefault === 'function' && event.cancelable !== false) event.preventDefault();
  };

  const onPointerUp = (event) => {
    const p = pointers.get(event.pointerId);
    if (!p) return;
    pointers.delete(event.pointerId);
    try {
      if (typeof container.releasePointerCapture === 'function') container.releasePointerCapture(event.pointerId);
    } catch {
      // schon freigegeben
    }
    if (pointers.size === 0) {
      const finished = drag;
      drag = null;
      setDragging(false);
      if (finished && !finished.moved && event.type === 'pointerup') {
        const key = keyAt(p.target);
        if (has('onClick')) call('onClick', key);
        else if (p.type === 'touch') setHover(key === lastKey ? '' : key);
      }
    } else if (drag && drag.mode === 'pinch') {
      drag = { mode: 'pan', moved: true };
    }
  };

  const onPointerLeave = (event) => {
    if (!drag && event.pointerType !== 'touch') setHover('');
  };

  const onWheel = (event) => {
    const unitSize = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? Math.max(200, metrics().height || 400) : 1;
    const delta = (event.deltaY || (event.shiftKey ? event.deltaX : 0) || 0) * unitSize;
    if (!delta) return;
    if (event.shiftKey) {
      if (!has('onFontSize')) return;
      event.preventDefault();
      wheelFont += delta;
      if (Math.abs(wheelFont) >= 40 || event.deltaMode !== 0) {
        const step = wheelFont > 0 ? -1 : 1;
        wheelFont = 0;
        call('onFontSize', step);
      }
      return;
    }
    if (!has('onZoom')) return;
    event.preventDefault();
    const clamped = Math.max(-120, Math.min(120, delta));
    const factor = Math.exp(-clamped * (event.ctrlKey ? 0.01 : 0.00095));
    const at = toSvg(event.clientX, event.clientY);
    call('onZoom', factor, at.x, at.y);
  };

  const onDoubleClick = (event) => {
    if (event.ctrlKey || event.metaKey) {
      if (!has('onReset')) return;
      event.preventDefault();
      call('onReset');
    } else if (has('onMirror')) {
      event.preventDefault();
      call('onMirror');
    }
  };

  const onContextMenu = (event) => {
    if (has('onRotate')) event.preventDefault();
  };
  const onDragStart = (event) => event.preventDefault();
  // zwei Finger: die Seite nicht scrollen oder zoomen lassen, solange die Skizze verschoben wird
  const onTouchMove = (event) => {
    if (event.touches && event.touches.length >= 2 && event.cancelable !== false) event.preventDefault();
  };

  const listeners = [
    ['pointerdown', onPointerDown],
    ['pointermove', onPointerMove],
    ['pointerover', onPointerMove],
    ['pointerup', onPointerUp],
    ['pointercancel', onPointerUp],
    ['pointerleave', onPointerLeave],
    ['wheel', onWheel, { passive: false }],
    ['dblclick', onDoubleClick],
    ['contextmenu', onContextMenu],
    ['dragstart', onDragStart],
    ['touchmove', onTouchMove, { passive: false }],
  ];
  for (const [type, listener, options] of listeners) container.addEventListener(type, listener, options);
  return () => {
    for (const [type, listener, options] of listeners) container.removeEventListener(type, listener, options);
    pointers.clear();
    drag = null;
    setDragging(false);
  };
}
