// Editor der Stützmauer in der Eingabekarte: die Mauer im Massstab auf einem Raster, Massketten mit Masszahlen (cm),
// Ziehgriffe an den Punkten, die ein Mass bestimmen, und die vier Punkte der Kippachse auf der Sohle.
//
// Der obere Teil läuft ohne DOM (Node-Tests in tests-wall-editor.js): Geometrie, Raster, Rasten, Grenzen, die
// Schalter „Wand gleich dick“ / „Fundament eben“ und die Zeichnung als SVG-Text. Der untere Teil (createWallEditor)
// hängt die Zeichnung in die Seite: Ziehen mit Maus, Stift und Finger, Pfeiltasten, Feld in der Zeichnung.
//
// Koordinaten wie im Rechenkern (retaining-wall.js buildGeometry), hier in cm mit y nach OBEN: x ab der Spornspitze
// nach rechts (zur Erdseite), y ab der Sohle. Der Rechenkern gibt seine Geometrie erst mit einem gültigen Modell
// heraus; der Editor muss auch halbfertige Eingaben zeichnen und rechnet die wenigen Punkte deshalb selbst
// (tests-wall-editor.js vergleicht sie mit computeWall).
//
// Die Schalter sind Oberflächenzustand ({ uniform, flat }) und stehen nicht im Modell: Datei, Link und .erdinator
// kennen weiterhin nur die neun Masse.
import { LIMITS, WALL_AXES } from './model.js';
import { L } from './i18n.js';
import { parseNumber, plain, escapeHtml } from '../shared/format.js';

const esc = escapeHtml;
const RAD = Math.PI / 180;
const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const px = (value) => (Math.round(value * 10) / 10).toString();

// ---------------------------------------------------------------- Masse, Gruppen, Schalter

// Reihenfolge wie in den Feldern: Wand, dann Fundament
export const WALL_DIMENSIONS = ['hW', 'bW', 'bWtop', 'crown', 'bL', 'bR', 'hFL', 'hFM', 'hFR'];
// Masse, die grösser als 0 sein müssen (retaining-wall.js DIMENSIONS)
export const WALL_POSITIVE = ['hW', 'bW', 'hFM'];
export const WALL_SNAP = 5; // cm beim Ziehen und mit den Pfeiltasten
export const WALL_SNAP_FINE = 1; // cm mit der Umschalttaste
export const WALL_PAGE = 50; // cm mit Bild auf / Bild ab

const SYMBOLS = {
  hW: ['h', 'W'], bW: ['b', 'W'], bWtop: ['b', 'Wo'], crown: ['ü', ''], bL: ['b', 'L'], bR: ['b', 'R'],
  hFL: ['h', 'FL'], hFM: ['h', 'FM'], hFR: ['h', 'FR'],
};

// Formelzeichen als [Zeichen, Index]; mit „Fundament eben“ heisst die eine Höhe h_F
export function wallDimSymbol(key, links = {}) {
  if (key === 'hFM' && links.flat) return ['h', 'F'];
  return SYMBOLS[key] || [key, ''];
}

export const wallDimSymbolHtml = (key, links = {}) => {
  const [base, sub] = wallDimSymbol(key, links);
  return sub ? `${esc(base)}<sub>${esc(sub)}</sub>` : esc(base);
};

export function wallDimName(key, links = {}) {
  switch (key) {
    case 'hW': return L('Wandhöhe', 'Wall height');
    case 'bW': return links.uniform ? L('Wandbreite', 'Wall width') : L('Wandbreite unten', 'Wall width at the base');
    case 'bWtop': return L('Wandbreite oben', 'Wall width at the top');
    case 'crown': return L('Kronenüberstand über dem Gelände', 'Crest projection above ground level');
    case 'bL': return L('Fundament links (Sporn)', 'Footing left (toe)');
    case 'bR': return L('Fundament rechts (Ferse)', 'Footing right (heel)');
    case 'hFL': return L('Fundamenthöhe links', 'Footing depth left');
    case 'hFM': return links.flat ? L('Fundamenthöhe', 'Footing depth') : L('Fundamenthöhe unter der Wand', 'Footing depth below the wall');
    case 'hFR': return L('Fundamenthöhe rechts', 'Footing depth right');
    default: return key;
  }
}

export function wallAxisName(key) {
  switch (key) {
    case 'toeL': return L('Sporn aussen (Kipp L)', 'toe, outer edge');
    case 'wallL': return L('Wand links', 'wall, left face');
    case 'wallR': return L('Wand rechts', 'wall, right face');
    case 'heelR': return L('Ferse aussen (Kipp R)', 'heel, outer edge');
    default: return key;
  }
}

// gleich, auch wenn beide gerade keine Zahl sind (leeres Feld beim Tippen)
const same = (a, b) => Object.is(a, b) || (a === 0 && b === 0);

// Schalter aus den Werten: an, wenn die Werte gleich sind (beim Laden und Öffnen)
export function wallLinks(wall) {
  const w = wall || {};
  return {
    uniform: finite(w.bW) && same(w.bW, w.bWtop),
    flat: finite(w.hFM) && same(w.hFL, w.hFM) && same(w.hFR, w.hFM),
  };
}

// Schalter nach einer Änderung am Modell (Rückgängig, Vorschlagswerte): bleibt nur an, solange die Werte gleich sind
export function keepWallLinks(wall, links = {}) {
  const w = wall || {};
  return {
    uniform: !!links.uniform && same(w.bW, w.bWtop),
    flat: !!links.flat && same(w.hFL, w.hFM) && same(w.hFR, w.hFM),
  };
}

// Masse, die mit key zusammen gesetzt werden
export function wallLinkedKeys(key, links = {}) {
  if (key === 'bW' && links.uniform) return ['bW', 'bWtop'];
  if (key === 'hFM' && links.flat) return ['hFM', 'hFL', 'hFR'];
  return [key];
}

// Wert setzen (samt den verknüpften Massen). Liefert die gesetzten Schlüssel.
export function applyWallValue(wall, key, value, links = {}) {
  const keys = wallLinkedKeys(key, links);
  for (const k of keys) wall[k] = value;
  return keys;
}

// Schalter einschalten: die ausgeblendeten Masse übernehmen den Wert des sichtbaren. Liefert true, wenn sich etwas änderte.
export function equalizeWall(wall, name) {
  const before = JSON.stringify(wall);
  if (name === 'uniform') wall.bWtop = wall.bW;
  if (name === 'flat') {
    wall.hFL = wall.hFM;
    wall.hFR = wall.hFM;
  }
  return JSON.stringify(wall) !== before;
}

// Felder der Karte in zwei Gruppen; mit beiden Schaltern 5 statt 9 Felder
export function wallFieldGroups(links = {}) {
  return [
    {
      id: 'wall', title: L('Wand', 'Wall'), link: 'uniform', linkText: L('Wand gleich dick', 'Wall of uniform thickness'),
      keys: links.uniform ? ['hW', 'bW', 'crown'] : ['hW', 'bW', 'bWtop', 'crown'],
    },
    {
      id: 'footing', title: L('Fundament', 'Footing'), link: 'flat', linkText: L('Fundament eben', 'Flat footing'),
      keys: links.flat ? ['bL', 'bR', 'hFM'] : ['bL', 'bR', 'hFL', 'hFM', 'hFR'],
    },
  ];
}

export const wallVisibleKeys = (links = {}) => wallFieldGroups(links).flatMap((group) => group.keys);

// ---------------------------------------------------------------- Grenzen, Rasten

// Bereich eines Masses beim Ziehen und mit den Pfeiltasten: LIMITS.cm und was die Form verlangt (b_Wo ≤ b_W,
// h_FL und h_FR ≤ h_FM, Wandhöhe, Wandbreite und Fundamenthöhe unter der Wand > 0). Die Felder nehmen weiterhin jede
// Zahl an und melden sie rot.
export function wallRange(wall, key, links = {}) {
  const [lo, hi] = LIMITS.cm;
  const w = wall || {};
  const or = (value, fallback) => (finite(value) ? value : fallback);
  let min = WALL_POSITIVE.includes(key) ? 1 : lo;
  let max = hi;
  if (key === 'bW' && !links.uniform) min = Math.max(min, or(w.bWtop, lo));
  if (key === 'bWtop') max = or(w.bW, hi);
  if (key === 'hFM' && !links.flat) min = Math.max(min, or(w.hFL, lo), or(w.hFR, lo));
  if (key === 'hFL' || key === 'hFR') max = or(w.hFM, hi);
  min = clamp(min, lo, hi);
  max = clamp(max, lo, hi);
  return min <= max ? [min, max] : [lo, hi];
}

const tidy = (value) => Math.round(value * 1e6) / 1e6;

// Rohwert (cm) aufs Raster: 5 cm, fine = 1 cm; dann in den Bereich. Ein Mass, das > 0 sein muss, endet beim kleinsten
// Rasterwert statt bei 1 cm.
export function snapWallValue(wall, key, raw, { fine = false, links = {} } = {}) {
  const step = fine ? WALL_SNAP_FINE : WALL_SNAP;
  const [min, max] = wallRange(wall, key, links);
  let value = clamp(tidy(Math.round((finite(raw) ? raw : 0) / step) * step), min, max);
  if (WALL_POSITIVE.includes(key) && value < step) value = clamp(step, min, max);
  return value;
}

// Pfeiltaste: nächster Rasterwert in der Richtung dir (+1 / −1); nie gegen die Richtung
export function stepWallValue(wall, key, dir, { fine = false, page = false, links = {} } = {}) {
  const step = page ? WALL_PAGE : fine ? WALL_SNAP_FINE : WALL_SNAP;
  const current = finite(wall && wall[key]) ? wall[key] : 0;
  const raw = dir > 0 ? Math.floor(tidy(current / step)) * step + step : Math.ceil(tidy(current / step)) * step - step;
  const [min, max] = wallRange(wall, key, links);
  let value = clamp(tidy(raw), min, max);
  const least = fine ? WALL_SNAP_FINE : WALL_SNAP;
  if (WALL_POSITIVE.includes(key) && value < least) value = clamp(least, min, max);
  if ((dir > 0 && value < current) || (dir < 0 && value > current)) return current;
  return value;
}

// ---------------------------------------------------------------- Geometrie (cm, y nach oben)

const P = (x, y) => ({ x, y });

// Punkte der Mauer wie retaining-wall.js buildGeometry. Unbrauchbare Werte (keine Zahl, negativ, über der Grenze)
// zeichnet der Editor mit 0 bzw. der Grenze – rot markiert werden sie über die Liste bad.
export function wallShape(wall, alphaDeg = 0) {
  const w = wall || {};
  const v = (value) => (finite(value) ? clamp(value, 0, LIMITS.cm[1]) : 0);
  const bL = v(w.bL);
  const bW = v(w.bW);
  const bR = v(w.bR);
  const bWtop = v(w.bWtop);
  const hFL = v(w.hFL);
  const hFM = v(w.hFM);
  const hFR = v(w.hFR);
  const hW = v(w.hW);
  const crown = v(w.crown);
  const alpha = finite(alphaDeg) && Math.abs(alphaDeg) < 80 ? alphaDeg * RAD : 0;
  const xML = bL;
  const xMR = bL + bW;
  const xR = bL + bW + bR;
  const hTotal = hW + crown;
  const lowL = P(xML, hFM);
  const lowR = P(xMR, hFM);
  const topR = P(lowR.x + Math.tan(alpha) * hTotal, hFM + hTotal);
  const topL = P(topR.x - bWtop, topR.y);
  const t = hTotal > 0 ? crown / hTotal : 0;
  const terrainR = P(topR.x + t * (lowR.x - topR.x), topR.y + t * (lowR.y - topR.y));
  const terrainL = P(topL.x + t * (lowL.x - topL.x), topL.y + t * (lowL.y - topL.y));
  return {
    bL, bW, bR, bWtop, hFL, hFM, hFR, hW, crown, xML, xMR, xR, hTotal,
    footing: [P(0, 0), P(0, hFL), P(xML, hFM), P(xMR, hFM), P(xR, hFR), P(xR, 0)],
    wall: [lowL, lowR, topR, topL],
    lowL, lowR, topL, topR, terrainL, terrainR,
    axisX: { toeL: 0, wallL: xML, wallR: xMR, heelR: xR },
  };
}

// Kippachse nur auf einer vorhandenen Kante (retaining-wall.js axisValid)
export function wallAxisValid(wall, key) {
  const w = wall || {};
  if (key === 'toeL') return w.bL > 0.0001;
  if (key === 'wallL' || key === 'wallR') return w.bW > 0.0001;
  if (key === 'heelR') return w.bR > 0.0001;
  return false;
}

// ---------------------------------------------------------------- Raster

const GRID_STEPS = [[10, 100], [20, 100], [50, 500], [100, 500], [200, 1000], [500, 5000], [1000, 5000], [2000, 10000]];
export const GRID_MIN_PX = 4;

// Raster zum Massstab scale [px je cm]: feine Linien alle 10 cm, kräftige jeden Meter; bei grossen Mauern gröber,
// damit die feinen Linien mindestens GRID_MIN_PX und die kräftigen rund 20 px auseinander liegen
export function gridSteps(scale) {
  const s = finite(scale) && scale > 0 ? scale : 1;
  const found = GRID_STEPS.find(([fine]) => fine * s >= GRID_MIN_PX) || GRID_STEPS[GRID_STEPS.length - 1];
  return { fine: found[0], coarse: found[1] };
}

const lengthText = (cm) => (cm >= 100 ? `${plain(cm / 100)} m` : `${plain(cm)} cm`);
export const gridText = (grid) => L(`Raster ${lengthText(grid.fine)} · ${lengthText(grid.coarse)}`, `Grid ${lengthText(grid.fine)} · ${lengthText(grid.coarse)}`);

// ---------------------------------------------------------------- Ansicht

const MARGIN = { left: 58, right: 62, top: 30, bottom: 46 };
export const WALL_EDITOR_WIDTH = 340; // ohne Seite (Tests) und bis die Karte gemessen ist

export const editorHeight = (width) => Math.round(clamp(width * 0.8, 230, 360));

// Massstab und Lage so, dass die Mauer samt Massketten in die Fläche passt. Der Punkt Wand links an der Sohle
// (x = b_L) liegt bei ox, die Sohle bei oy: beim Ziehen bleibt diese Ansicht stehen (view wird wieder hineingegeben),
// der Sporn wächst dann nach links und die Ferse nach rechts.
export function fitWallView(shape, width, height) {
  const xMin = Math.min(0, shape.topL.x, shape.topR.x);
  const xMax = Math.max(shape.xR, shape.topR.x, shape.topL.x);
  const spanX = Math.max(10, xMax - xMin);
  const spanY = Math.max(10, shape.topR.y);
  const availW = Math.max(40, width - MARGIN.left - MARGIN.right);
  const availH = Math.max(40, height - MARGIN.top - MARGIN.bottom);
  const s = Math.min(availW / spanX, availH / spanY);
  const ox = MARGIN.left + (availW - spanX * s) / 2 + (shape.xML - xMin) * s;
  const oy = height - MARGIN.bottom;
  return { s, ox, oy };
}

// ---------------------------------------------------------------- Zeichnung (SVG-Text)

const LABEL_FONT = 11;
const labelWidth = (key, text, links) => {
  const [base, sub] = wallDimSymbol(key, links);
  return Math.round(base.length * 6.6 + sub.length * 4.8 + 5 + String(text).length * 6.4);
};

// Beschriftungen entlang einer Achse auseinanderschieben, bis sie sich nicht mehr überdecken
function spread(items, lo, hi, gap = 4) {
  const order = items.slice().sort((a, b) => a.pos - b.pos);
  let prev = null;
  for (const item of order) {
    const min = prev ? prev.pos + (prev.size + item.size) / 2 + gap : lo + item.size / 2;
    if (item.pos < min) item.pos = min;
    prev = item;
  }
  let next = null;
  for (const item of order.reverse()) {
    const max = next ? next.pos - (next.size + item.size) / 2 - gap : hi - item.size / 2;
    if (item.pos > max) item.pos = max;
    next = item;
  }
}

// Zeichnet die Mauer. Liefert { html, width, height, view, grid, shape, handles, dims, axes }:
//   html     Inhalt des <svg> (ohne das Element selbst)
//   handles  [{ key, x, y, axis: 'x' | 'y', sign, value, min, max }]  Griffe in px; Wert = Start + sign · Weg / s
//   dims     [{ key, x, y, anchor }]  Lage der Masszahlen (für das Feld in der Zeichnung)
// options: width, links { uniform, flat }, bad [Schlüssel mit Eingabefehler], hot (hervorgehobenes Mass),
//          view (stehende Ansicht beim Ziehen), active (Mass, das gerade gezogen wird)
export function drawWallEditor(model, { width = WALL_EDITOR_WIDTH, links = {}, bad = [], hot = '', view = null, active = '' } = {}) {
  const wall = (model && model.wall) || {};
  const W = Math.max(200, Math.round(width));
  const H = editorHeight(W);
  const shape = wallShape(wall, model ? model.alpha : 0);
  const v = view || fitWallView(shape, W, H);
  const { s, ox, oy } = v;
  const sx = (x) => ox + (x - shape.xML) * s;
  const sy = (y) => oy - y * s;
  const grid = gridSteps(s);
  const visible = wallVisibleKeys(links);
  const isBad = (key) => wallLinkedKeys(key, links).some((k) => bad.includes(k));
  const out = [];

  // --- Raster (am Ursprung der Mauer ausgerichtet)
  const xa = shape.xML + (0 - ox) / s;
  const xb = shape.xML + (W - ox) / s;
  const ya = (oy - H) / s;
  const yb = oy / s;
  const lines = { fine: [], coarse: [] };
  const each = (from, to, fn) => {
    for (let k = Math.ceil(from / grid.fine); k * grid.fine <= to; k++) fn(k * grid.fine, (k * grid.fine) % grid.coarse === 0 ? 'coarse' : 'fine');
  };
  each(xa, xb, (x, kind) => lines[kind].push(`M${px(sx(x))} 0V${H}`));
  each(ya, yb, (y, kind) => lines[kind].push(`M0 ${px(sy(y))}H${W}`));
  out.push(`<g class="gb-we-grid" aria-hidden="true"><path class="gb-we-grid-fine" d="${lines.fine.join('')}"/><path class="gb-we-grid-coarse" d="${lines.coarse.join('')}"/></g>`);

  // --- Erde hinter der Mauer (Gelände mit β angedeutet), Gelände vor der Mauer
  const beta = model && finite(model.beta) ? clamp(model.beta, -45, 45) * RAD : 0;
  const yT = shape.hFM + shape.hW;
  const midLow = (shape.lowL.x + shape.lowR.x) / 2;
  const midTerrain = (shape.terrainL.x + shape.terrainR.x) / 2;
  const xEnd = xb + 10;
  const yEnd = yT + Math.tan(beta) * Math.max(0, xEnd - shape.terrainR.x);
  const pts = (list) => list.map((p) => `${px(sx(p.x))} ${px(sy(p.y))}`).join(' ');
  out.push(`<polygon class="gb-we-soil" points="${pts([P(midLow, 0), P(midLow, shape.hFM), P(midTerrain, yT), shape.terrainR, P(xEnd, yEnd), P(xEnd, 0)])}"/>`);
  out.push(`<path class="gb-we-ground" d="M${pts([shape.terrainR])}L${pts([P(xEnd, yEnd)])}"/>`);
  const yP = model && finite(model.H) ? yT - model.H * 100 : NaN;
  if (finite(yP) && yP >= 0 && yP <= shape.topL.y) {
    let xFront = 0;
    if (yP > shape.hFM) {
      const span = shape.topL.y - shape.lowL.y;
      xFront = span > 0 ? shape.lowL.x + ((yP - shape.lowL.y) / span) * (shape.topL.x - shape.lowL.x) : shape.lowL.x;
    } else if (yP > shape.hFL && shape.hFM > shape.hFL) {
      xFront = ((yP - shape.hFL) / (shape.hFM - shape.hFL)) * shape.xML;
    }
    out.push(`<path class="gb-we-ground" d="M0 ${px(sy(yP))}H${px(sx(xFront))}"/>`);
  }

  // --- Beton
  const structural = WALL_DIMENSIONS.some((key) => bad.includes(key));
  out.push(`<g class="gb-we-body${structural ? ' is-bad' : ''}"><polygon points="${pts(shape.footing)}"/><polygon points="${pts(shape.wall)}"/></g>`);

  // --- Massketten
  const shown = (key) => (finite(wall[key]) ? plain(wall[key]) : '?');
  const dims = [];
  const dim = (key, line, at) => dims.push({ key, line, ...at, text: shown(key), size: labelWidth(key, shown(key), links) });
  const hLine = (x1, x2, y) => `M${px(x1)} ${px(y)}H${px(x2)}M${px(x1)} ${px(y - 4)}v8M${px(x2)} ${px(y - 4)}v8`;
  const vLine = (x, y1, y2) => `M${px(x)} ${px(y1)}V${px(y2)}M${px(x - 4)} ${px(y1)}h8M${px(x - 4)} ${px(y2)}h8`;
  const yChain = oy + 20;
  const bottom = [];
  for (const [key, x1, x2] of [['bL', 0, shape.xML], ['bW', shape.xML, shape.xMR], ['bR', shape.xMR, shape.xR]]) {
    dim(key, hLine(sx(x1), sx(x2), yChain), { x: (sx(x1) + sx(x2)) / 2, y: yChain + 17, anchor: 'middle' });
    bottom.push(dims[dims.length - 1]);
  }
  const posX = bottom.map((item) => ({ item, pos: item.x, size: item.size }));
  spread(posX, 3, W - 3);
  for (const entry of posX) entry.item.x = entry.pos;
  const yTop = sy(shape.topR.y);
  if (visible.includes('bWtop')) {
    dim('bWtop', hLine(sx(shape.topL.x), sx(shape.topR.x), yTop - 13), { x: (sx(shape.topL.x) + sx(shape.topR.x)) / 2, y: yTop - 20, anchor: 'middle' });
  }
  // rechts: Wandhöhe (OK Fundament bis Gelände) und Fundamenthöhe rechts
  const xRight = sx(Math.max(shape.xR, shape.topR.x, shape.terrainR.x)) + 16;
  const right = [];
  dim('hW', vLine(xRight, sy(shape.hFM), sy(yT)), { x: xRight + 7, y: (sy(shape.hFM) + sy(yT)) / 2 + 4, anchor: 'start' });
  right.push(dims[dims.length - 1]);
  if (visible.includes('hFR')) {
    dim('hFR', vLine(xRight, sy(0), sy(shape.hFR)), { x: xRight + 7, y: (sy(0) + sy(shape.hFR)) / 2 + 4, anchor: 'start' });
    right.push(dims[dims.length - 1]);
  }
  const posY = right.map((item) => ({ item, pos: item.y, size: LABEL_FONT + 2 }));
  spread(posY, 12, oy + 8, 1);
  for (const entry of posY) entry.item.y = entry.pos;
  // links: Fundamenthöhe links, mit „Fundament eben“ die eine Fundamenthöhe
  const xLeft = sx(Math.min(0, shape.topL.x)) - 16;
  if (links.flat) dim('hFM', vLine(xLeft, sy(0), sy(shape.hFM)), { x: xLeft - 7, y: (sy(0) + sy(shape.hFM)) / 2 + 4, anchor: 'end' });
  else {
    dim('hFL', vLine(sx(0) - 16, sy(0), sy(shape.hFL)), { x: sx(0) - 23, y: (sy(0) + sy(shape.hFL)) / 2 + 4, anchor: 'end' });
    const xIn = sx(midLow);
    // Zahl rechts der Kette im Fundament; bei kurzer Ferse links davon (sonst läge sie unter den Massen am Fersenende)
    const tight = shape.bR * s < 64 && shape.bL > shape.bR;
    dim('hFM', vLine(xIn, sy(0), sy(shape.hFM)), { x: tight ? xIn - 7 : xIn + 7, y: (sy(0) + sy(shape.hFM)) / 2 + 4, anchor: tight ? 'end' : 'start' });
  }
  // Kronenüberstand: auf der Luftseite neben der Wandkrone, vom Gelände an der Wand bis zur Krone
  const xCrown = Math.min(sx(shape.topL.x), sx(shape.terrainL.x)) - 20;
  dim('crown', `${vLine(xCrown, sy(yT), yTop)}${shape.crown > 0 ? `M${px(xCrown + 4)} ${px(sy(yT))}H${px(sx(shape.terrainL.x))}` : ''}`,
    { x: xCrown - 7, y: (sy(yT) + yTop) / 2 + 4, anchor: 'end' });

  for (const d of dims) {
    const [base, sub] = wallDimSymbol(d.key, links);
    const cls = `gb-we-dim${isBad(d.key) ? ' is-bad' : ''}${d.key === hot || d.key === active ? ' is-hot' : ''}`;
    const left = d.anchor === 'middle' ? d.x - d.size / 2 : d.anchor === 'end' ? d.x - d.size : d.x;
    const name = `${wallDimName(d.key, links)}: ${d.text} cm`;
    const label = sub
      ? `<tspan class="gb-we-sym">${esc(base)}</tspan><tspan class="gb-we-sub" dy="2.5">${esc(sub)}</tspan><tspan class="gb-we-num" dy="-2.5" dx="4">${esc(d.text)}</tspan>`
      : `<tspan class="gb-we-sym">${esc(base)}</tspan><tspan class="gb-we-num" dx="4">${esc(d.text)}</tspan>`;
    out.push(`<g class="${cls}" data-key="${d.key}" data-edit="${d.key}"><title>${esc(`${name} – ${L('anklicken zum Ändern', 'click to change')}`)}</title>`
      + `<path d="${d.line}"/>`
      + `<rect class="gb-we-hit" x="${px(left - 3)}" y="${px(d.y - 13)}" width="${px(d.size + 6)}" height="18" rx="3"/>`
      + `<rect class="gb-we-hit gb-we-coarse" x="${px(left - 6)}" y="${px(d.y - 26)}" width="${px(d.size + 12)}" height="44" rx="3"/>`
      + `<text x="${px(d.x)}" y="${px(d.y)}" text-anchor="${d.anchor}">${label}</text></g>`);
  }

  // --- Kippachse: Punkte auf der Sohle, je Stelle einer (der gewählte geht vor)
  const chosen = WALL_AXES.includes(wall.axis) ? wall.axis : 'toeL';
  const axes = [];
  for (const key of WALL_AXES) {
    if (key !== chosen && !wallAxisValid(wall, key)) continue;
    const x = sx(shape.axisX[key]);
    const twin = axes.findIndex((item) => Math.abs(item.x - x) < 0.5);
    if (twin >= 0) {
      if (key === chosen) axes[twin] = { key, x };
      continue;
    }
    axes.push({ key, x });
  }
  out.push(`<g class="gb-we-axes" role="radiogroup" aria-label="${esc(L('Kippachse', 'Axis of overturning'))}">${axes.map(({ key, x }) => {
    const on = key === chosen;
    const name = `${L('Kippachse', 'Axis of overturning')}: ${wallAxisName(key)}`;
    return `<g class="gb-we-axis${on ? ' is-on' : ''}" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-axis="${key}" aria-label="${esc(name)}"><title>${esc(name)}</title>`
      + `<circle class="gb-we-hit" cx="${px(x)}" cy="${px(oy)}" r="10"/><circle class="gb-we-hit gb-we-coarse" cx="${px(x)}" cy="${px(oy)}" r="22"/>`
      + `<circle class="gb-we-ring" cx="${px(x)}" cy="${px(oy)}" r="9"/><circle class="gb-we-dot" cx="${px(x)}" cy="${px(oy)}" r="${on ? 5 : 4}"/></g>`;
  }).join('')}</g>`);

  // --- Griffe
  const handles = [];
  const handle = (key, x, y, axis, sign) => {
    if (!visible.includes(key)) return;
    const [min, max] = wallRange(wall, key, links);
    handles.push({ key, x, y, axis, sign, value: finite(wall[key]) ? wall[key] : 0, min, max });
  };
  const onBack = (t) => P(shape.lowR.x + t * (shape.topR.x - shape.lowR.x), shape.lowR.y + t * (shape.topR.y - shape.lowR.y));
  const wallPx = shape.hTotal * s;
  const back = onBack(links.uniform ? 0.5 : wallPx > 0 ? Math.min(0.5, 16 / wallPx) : 0);
  handle('hW', (sx(shape.topL.x) + sx(shape.topR.x)) / 2, yTop, 'y', 1);
  handle('bW', sx(back.x), sy(back.y), 'x', 1);
  handle('bWtop', sx(shape.topL.x), yTop, 'x', -1);
  handle('crown', xCrown, yTop, 'y', 1);
  handle('bL', sx(0), oy - Math.max((shape.hFL * s) / 2, 11), 'x', -1);
  handle('bR', sx(shape.xR), oy - Math.max((shape.hFR * s) / 2, 11), 'x', 1);
  handle('hFL', sx(0) + Math.min(8, (shape.bL * s) / 2), sy(shape.hFL), 'y', 1);
  handle('hFM', sx(midLow), sy(shape.hFM), 'y', 1);
  handle('hFR', sx(shape.xR) - Math.min(8, (shape.bR * s) / 2), sy(shape.hFR), 'y', 1);
  const hint = L('Ziehen rastet auf 5 cm, mit der Umschalttaste auf 1 cm. Pfeiltasten: ±5 cm, mit Umschalt ±1 cm. Enter: Zahl eingeben.',
    'Dragging snaps to 5 cm, with Shift to 1 cm. Arrow keys: ±5 cm, with Shift ±1 cm. Enter: type a number.');
  out.push(`<g class="gb-we-handles">${handles.map((h) => {
    const [base, sub] = wallDimSymbol(h.key, links);
    const name = `${wallDimName(h.key, links)} ${base}${sub ? `_${sub}` : ''}`;
    const text = finite(wall[h.key]) ? `${plain(wall[h.key])} cm` : L('keine Zahl', 'not a number');
    const cls = `gb-we-handle gb-we-${h.axis}${isBad(h.key) ? ' is-bad' : ''}${h.key === hot || h.key === active ? ' is-hot' : ''}${h.key === active ? ' is-active' : ''}`;
    return `<g class="${cls}" role="slider" tabindex="0" data-key="${h.key}" data-handle="${h.key}" aria-label="${esc(name)}" aria-orientation="${h.axis === 'x' ? 'horizontal' : 'vertical'}"`
      + ` aria-valuemin="${h.min}" aria-valuemax="${h.max}" aria-valuenow="${clamp(h.value, h.min, h.max)}" aria-valuetext="${esc(text)}"><title>${esc(`${name}: ${text}. ${hint}`)}</title>`
      + `<circle class="gb-we-hit" cx="${px(h.x)}" cy="${px(h.y)}" r="12"/><circle class="gb-we-hit gb-we-coarse" cx="${px(h.x)}" cy="${px(h.y)}" r="22"/>`
      + `<circle class="gb-we-ring" cx="${px(h.x)}" cy="${px(h.y)}" r="9"/>`
      + `<rect class="gb-we-knob" x="${px(h.x - 4.5)}" y="${px(h.y - 4.5)}" width="9" height="9" rx="2"/></g>`;
  }).join('')}</g>`);

  out.push(`<text class="gb-we-note" x="${W - 5}" y="12" text-anchor="end" aria-hidden="true">${esc(gridText(grid))}</text>`);
  return { html: out.join(''), width: W, height: H, view: v, grid, shape, handles, dims, axes };
}

export const wallEditorAria = (grid) => L(
  `Stützmauer im Massstab mit Raster (${lengthText(grid.fine)}, kräftige Linien alle ${lengthText(grid.coarse)}). Griffe ziehen oder Masszahl anklicken.`,
  `Retaining wall to scale on a grid (${lengthText(grid.fine)}, bold lines every ${lengthText(grid.coarse)}). Drag the handles or click a dimension.`);

// Wert eines Griffs aus dem Weg des Zeigers (px, y nach unten) seit dem Start
export function dragWallValue(wall, handle, dxPx, dyPx, scale, { fine = false, links = {}, start = handle.value } = {}) {
  const way = handle.axis === 'x' ? dxPx : -dyPx;
  return snapWallValue(wall, handle.key, start + (handle.sign * way) / scale, { fine, links });
}

// Richtung einer Pfeiltaste für einen Griff: +1 / −1 / 0. Entlang der Achse des Griffs bewegt die Taste den Griff
// dorthin, wohin sie zeigt (beim Sporn vergrössert ← das Mass); quer dazu gilt ↑ → mehr, ↓ ← weniger.
export function keyDirection(handle, key) {
  const along = handle.axis === 'x' ? { ArrowRight: 1, ArrowLeft: -1 } : { ArrowUp: 1, ArrowDown: -1 };
  const across = handle.axis === 'x' ? { ArrowUp: 1, ArrowDown: -1 } : { ArrowRight: 1, ArrowLeft: -1 };
  if (along[key]) return along[key] * handle.sign;
  if (across[key]) return across[key];
  if (key === 'PageUp') return 1;
  if (key === 'PageDown') return -1;
  return 0;
}

// ---------------------------------------------------------------- Seite

export const TOUCH_HOLD_MS = 280; // Finger: Ziehen erst nach kurzem Halten, damit Scrollen die Mauer nicht verstellt
const TOUCH_SLOP = 10; // px: mehr Bewegung vor Ablauf der Haltezeit gilt als Scrollen
const MOUSE_SLOP = 3; // px: ein Klick ohne Bewegung ändert nichts

// Hängt den Editor in host (div). callbacks:
//   change(key, value, { live, source })  source: 'drag' (live), 'key', 'edit'
//   dragStart(key), dragEnd(key)          ein Zug = ein Schritt im Verlauf (die Seite fasst zusammen)
//   axis(key)                             Kippachse gewählt
//   hover(key | '')                       Mass in der Zeichnung berührt oder fokussiert
// Liefert { render({ model, links, bad }), setHot(key), dragging }.
export function createWallEditor(host, callbacks = {}) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'gb-we');
  svg.setAttribute('role', 'group');
  host.textContent = '';
  host.appendChild(svg);

  let current = { model: null, links: {}, bad: [] };
  let drawn = null;
  let hot = '';
  let frozen = null;
  let drag = null;
  let edit = null;
  let width = 0;

  const call = (name, ...args) => (typeof callbacks[name] === 'function' ? callbacks[name](...args) : undefined);
  const handleOf = (key) => (drawn ? drawn.handles.find((h) => h.key === key) : null);

  function paint() {
    if (!current.model) return;
    const measured = host.clientWidth;
    if (measured > 0) width = measured;
    const focused = svg.contains(document.activeElement) ? document.activeElement : null;
    const refocus = focused ? (focused.dataset.handle ? `[data-handle="${focused.dataset.handle}"]` : focused.dataset.axis ? '[data-axis][aria-checked="true"]' : '') : '';
    drawn = drawWallEditor(current.model, { width: width || WALL_EDITOR_WIDTH, links: current.links, bad: current.bad, hot, view: frozen, active: drag && drag.active ? drag.key : '' });
    svg.setAttribute('viewBox', `0 0 ${drawn.width} ${drawn.height}`);
    svg.setAttribute('aria-label', wallEditorAria(drawn.grid));
    svg.innerHTML = drawn.html;
    if (refocus) {
      const again = svg.querySelector(refocus);
      if (again) again.focus({ preventScroll: true });
    }
    if (edit) placeEdit();
  }

  function setHot(key, { tell = false } = {}) {
    const next = key || '';
    if (next === hot) return;
    hot = next;
    svg.querySelectorAll('.is-hot').forEach((el) => { if (!el.classList.contains('is-active')) el.classList.remove('is-hot'); });
    if (hot) svg.querySelectorAll(`[data-key="${hot}"]`).forEach((el) => el.classList.add('is-hot'));
    if (tell) call('hover', hot);
  }

  // ---------- Ziehen
  const scaleOf = () => {
    const rect = svg.getBoundingClientRect();
    return rect.width > 0 && drawn ? drawn.width / rect.width : 1;
  };

  function activate() {
    if (!drag || drag.active) return;
    clearTimeout(drag.timer);
    drag.active = true;
    frozen = drawn.view;
    try { svg.setPointerCapture(drag.pointerId); } catch { /* Zeiger schon weg */ }
    svg.classList.add('is-dragging', `is-dragging-${drag.handle.axis}`);
    call('dragStart', drag.key);
    paint();
  }

  function finish(revert = false) {
    if (!drag) return;
    const was = drag;
    clearTimeout(was.timer);
    drag = null;
    try { svg.releasePointerCapture(was.pointerId); } catch { /* nicht gefangen */ }
    svg.classList.remove('is-dragging', 'is-dragging-x', 'is-dragging-y');
    if (!was.active) return;
    frozen = null;
    if (revert && was.last !== was.start) call('change', was.key, was.start, { live: true, source: 'drag' });
    call('dragEnd', was.key);
    paint();
  }

  svg.addEventListener('pointerdown', (event) => {
    if (drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const target = event.target.closest('[data-handle]');
    if (!target || !drawn) return;
    const handle = handleOf(target.dataset.handle);
    if (!handle) return;
    closeEdit(false);
    const touch = event.pointerType === 'touch';
    drag = { key: handle.key, handle, pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: handle.value, last: handle.value, active: false, touch, scale: drawn.view.s, timer: 0 };
    if (touch) drag.timer = setTimeout(activate, TOUCH_HOLD_MS);
    else {
      event.preventDefault(); // keine Textauswahl beim Ziehen
      target.focus({ preventScroll: true });
    }
  });
  svg.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const factor = scaleOf();
    const dx = (event.clientX - drag.x) * factor;
    const dy = (event.clientY - drag.y) * factor;
    if (!drag.active) {
      const moved = Math.hypot(dx, dy);
      if (drag.touch) {
        if (moved > TOUCH_SLOP) finish(); // Scrollen
        return;
      }
      if (moved < MOUSE_SLOP) return;
      activate();
    }
    event.preventDefault();
    const value = dragWallValue(current.model.wall, drag.handle, dx, dy, drag.scale, { fine: event.shiftKey, links: current.links, start: drag.start });
    if (value === drag.last) return;
    drag.last = value;
    call('change', drag.key, value, { live: true, source: 'drag' });
  });
  svg.addEventListener('pointerup', (event) => { if (drag && event.pointerId === drag.pointerId) finish(); });
  svg.addEventListener('pointercancel', (event) => { if (drag && event.pointerId === drag.pointerId) finish(); });
  svg.addEventListener('lostpointercapture', (event) => { if (drag && drag.active && event.pointerId === drag.pointerId) finish(); });
  // Finger: läuft ein Zug, rollt die Seite nicht mit
  svg.addEventListener('touchmove', (event) => { if (drag && drag.active && event.cancelable) event.preventDefault(); }, { passive: false });
  svg.addEventListener('contextmenu', (event) => { if (drag) event.preventDefault(); });

  // ---------- Zeigen und Fokus: Mass in der Zeichnung ↔ Feld
  svg.addEventListener('pointerover', (event) => {
    if (drag || edit) return;
    const target = event.target.closest('[data-key]');
    setHot(target ? target.dataset.key : '', { tell: true });
  });
  svg.addEventListener('pointerleave', () => { if (!drag && !edit) setHot(svg.contains(document.activeElement) && document.activeElement.dataset.key ? document.activeElement.dataset.key : '', { tell: true }); });
  svg.addEventListener('focusin', (event) => {
    const target = event.target.closest('[data-key]');
    if (target) setHot(target.dataset.key, { tell: true });
  });
  svg.addEventListener('focusout', (event) => {
    if (event.relatedTarget && svg.contains(event.relatedTarget)) return;
    if (!drag && !edit) setHot('', { tell: true });
  });

  // ---------- Klick: Masszahl → Feld in der Zeichnung, Punkt → Kippachse
  svg.addEventListener('click', (event) => {
    const axis = event.target.closest('[data-axis]');
    if (axis) {
      call('axis', axis.dataset.axis);
      return;
    }
    const label = event.target.closest('[data-edit]');
    if (label) openEdit(label.dataset.edit);
  });
  svg.addEventListener('dblclick', (event) => {
    const target = event.target.closest('[data-handle]');
    if (target) openEdit(target.dataset.handle);
  });

  // ---------- Tastatur
  svg.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drag && drag.active) {
      event.preventDefault();
      finish(true);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const axis = event.target.closest('[data-axis]');
    if (axis && drawn) {
      const order = drawn.axes.map((item) => item.key);
      const at = order.indexOf(axis.dataset.axis);
      const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
      if (step && at >= 0) {
        event.preventDefault();
        call('axis', order[(at + step + order.length) % order.length]);
        const now = svg.querySelector('[data-axis][aria-checked="true"]');
        if (now) now.focus({ preventScroll: true });
      } else if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        call('axis', axis.dataset.axis);
      }
      return;
    }
    const target = event.target.closest('[data-handle]');
    if (!target || !drawn || drag) return;
    const handle = handleOf(target.dataset.handle);
    if (!handle) return;
    if (event.key === 'Enter' || event.key === 'F2') {
      event.preventDefault();
      openEdit(handle.key);
      return;
    }
    const dir = keyDirection(handle, event.key);
    if (!dir) return;
    event.preventDefault();
    const wall = current.model.wall;
    const value = stepWallValue(wall, handle.key, dir, { fine: event.shiftKey, page: event.key.startsWith('Page'), links: current.links });
    if (value !== wall[handle.key]) call('change', handle.key, value, { live: false, source: 'key' });
  });

  // ---------- Feld in der Zeichnung
  function placeEdit() {
    const d = drawn && drawn.dims.find((item) => item.key === edit.key);
    if (!d) {
      closeEdit(false);
      return;
    }
    const rect = svg.getBoundingClientRect();
    const f = drawn.width > 0 ? rect.width / drawn.width : 1;
    const w = 68;
    const left = d.anchor === 'middle' ? d.x * f - w / 2 : d.anchor === 'end' ? d.x * f - w : d.x * f - 6;
    edit.input.style.left = `${clamp(left, 0, Math.max(0, rect.width - w))}px`;
    edit.input.style.top = `${clamp(d.y * f - 20, 0, Math.max(0, rect.height - 30))}px`;
  }

  function openEdit(key) {
    closeEdit(false);
    if (!drawn || !drawn.dims.some((item) => item.key === key)) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'gb-we-input';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.spellcheck = false;
    const value = current.model.wall[key];
    input.value = finite(value) ? plain(value) : '';
    input.setAttribute('aria-label', `${wallDimName(key, current.links)} (cm) – ${L('Enter übernimmt, Escape bricht ab', 'Enter applies, Escape cancels')}`);
    edit = { key, input };
    host.appendChild(input);
    placeEdit();
    setHot(key, { tell: true });
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') {
        event.preventDefault();
        closeEdit(true, true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeEdit(false, true);
      }
    });
    input.addEventListener('input', () => input.removeAttribute('aria-invalid'));
    input.addEventListener('blur', () => closeEdit(true));
    input.focus({ preventScroll: true });
    input.select();
  }

  // apply: Wert übernehmen (keine Zahl: mit Enter bleibt das Feld rot offen, sonst fällt es weg); focus: zurück zum Griff
  function closeEdit(apply, focus = false) {
    if (!edit) return;
    const { key, input } = edit;
    const value = apply ? parseNumber(input.value) : null;
    if (apply && focus && (value === null || !finite(value))) {
      input.setAttribute('aria-invalid', 'true');
      input.select();
      return;
    }
    edit = null;
    input.remove();
    if (apply && finite(value) && value !== current.model.wall[key]) call('change', key, value, { live: false, source: 'edit' });
    if (focus) {
      const back = svg.querySelector(`[data-handle="${key}"]`);
      if (back) back.focus({ preventScroll: true });
    } else setHot('', { tell: true });
  }

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      const measured = host.clientWidth;
      if (measured > 0 && measured !== width && !drag) paint();
    }).observe(host);
  }

  return {
    render(next) {
      current = { model: next.model, links: next.links || {}, bad: next.bad || [] };
      paint();
    },
    setHot: (key) => setHot(key),
    get dragging() { return !!(drag && drag.active); },
    get editing() { return edit ? edit.key : ''; },
  };
}
