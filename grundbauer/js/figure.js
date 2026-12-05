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
// view.cover („Eigene Lösung prüfen“ offen): nur die Angaben, keine Druckflächen, Kräfte, Hebel oder Bemessungswerte.
import { L } from './i18n.js';
import { fixed, escapeHtml } from '../shared/format.js';
import { DIM_STYLE, dimSlash, dimLine, extLine } from '../shared/dimension.js';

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
const LAYER_HEX = ['#ecd9a0', '#cfa55c', '#ad7a42', '#c2bba2', '#9a9463', '#d09a78', '#85705b', '#dccbb6'];
const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const DEG = Math.PI / 180;
const EPS = 1e-9;

const r1 = (v) => Math.round(v * 10) / 10;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, fallback = 0) => (fin(v) ? v : fallback);
const esc = escapeHtml;

// ---------------------------------------------------------------- Zahlen und Text

// Eingabewert ohne überflüssige Nullen (γ = 21, φ = 32.5)
function plainText(value) {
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

// Textbreite: im Browser gemessen, sonst je Zeichen geschätzt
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
      measureContext.font = `${weight || 400} ${size}px ${FONT}`;
      return measureContext.measureText(text).width;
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
  if (!sub) return { svg: esc(base + tail), plain: base + tail };
  return {
    svg: `${esc(base)}<tspan dy="2.6" font-size="78%">${esc(sub)}</tspan><tspan dy="-2.6">${esc(tail) || '​'}</tspan>`,
    plain: base + sub + tail,
  };
}

function textSvg(x, y, content, { size = 11.5, anchor = 'start', color = COLORS.ink, cls = '', weight = 0, halo = false, rot = 0 } = {}) {
  const saum = halo ? ` stroke="${COLORS.paper}" stroke-width="3" paint-order="stroke" stroke-linejoin="round"` : '';
  const turn = rot ? ` transform="rotate(${rot} ${r1(x)} ${r1(y)})"` : '';
  return `<text class="gb-t${cls ? ` ${cls}` : ''}${halo ? ' gb-halo' : ''}" x="${r1(x)}" y="${r1(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}"${weight ? ` font-weight="${weight}"` : ''}${saum}${turn}>${content}</text>`;
}

function lineSvg(cls, x1, y1, x2, y2, color, { width = 1, dash = '', cap = '' } = {}) {
  return `<line class="${cls}" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}${cap ? ` stroke-linecap="${cap}"` : ''}/>`;
}

const pointsText = (points) => points.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ');

function polySvg(cls, points, { fill = 'none', stroke = 'none', width = 1, opacity = null, dash = '', style = '' } = {}) {
  if (points.length < 3) return '';
  return `<polygon class="${cls}" points="${pointsText(points)}" fill="${fill}"${opacity !== null ? ` fill-opacity="${opacity}"` : ''} stroke="${stroke}"${stroke !== 'none' ? ` stroke-width="${width}" stroke-linejoin="round"` : ''}${dash ? ` stroke-dasharray="${dash}"` : ''}${style ? ` style="${style}"` : ''}/>`;
}

// Pfeil von (x1, y1) nach (x2, y2), Spitze am Ende
function arrowSvg(cls, x1, y1, x2, y2, color, { width = 1.6, head = 7 } = {}) {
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
function createPlacer(width, height) {
  const boxes = [];
  const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const inside = (box) => box.x0 >= 0 && box.y0 >= 0 && box.x1 <= width && box.y1 <= height;
  const free = (box) => inside(box) && !boxes.some((other) => hit(box, other));
  return {
    add(x0, y0, x1, y1) {
      boxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) });
    },
    free,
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

// Rechteck einer Textzeile: x nach Anker, y = Grundlinie
function textBox(x, y, w, size, anchor = 'start', pad = 1.5) {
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
  const fs = narrow ? 10 : 11.5; // Beschriftung
  const fsS = narrow ? 9.5 : 10.5; // Nebentexte
  const fx = (v) => fixed(v, decimals).replace('-', '−');

  const mode = ['earth', 'atRest', 'sheetPile', 'wall'].includes(model.mode) ? model.mode : 'earth';
  const layers = (Array.isArray(model.layers) ? model.layers : []).filter((l) => l && fin(l.h) && l.h > 0);
  const actLayers = layers.filter((l) => l.side !== 'passive');
  const pasLayers = mode === 'atRest' ? [] : layers.filter((l) => l.side === 'passive');
  const sheetIn = mode === 'sheetPile' && model.sheetPile && typeof model.sheetPile === 'object' ? model.sheetPile : null;
  const sheet = mode === 'sheetPile' && extra.sheetPile && typeof extra.sheetPile === 'object' ? extra.sheetPile : null;
  const wallRes = mode === 'wall' && extra.wall && typeof extra.wall === 'object' ? extra.wall : null;
  const geo = mode === 'wall' ? readGeometry(wallRes) : null;

  const H = fin(model.H) && model.H > 0 ? model.H : 1;
  let T = 0;
  if (mode === 'wall') T = geo ? Math.max(0, geo.D - H) : Math.max(0, num(ep && ep.T, 0));
  else if (mode !== 'atRest') T = Math.max(0, num(model.T, 0));
  const u = sheetIn ? Math.max(0, num(sheetIn.u, 0)) : 0;
  const q = Math.max(0, num(model.q, 0));
  const pSole = mode === 'atRest' ? 0 : Math.max(0, num(model.pSole, 0));
  const gws = fin(model.gws) ? model.gws : null;
  const alpha = clamp(num(model.alpha, 0), -60, 60);
  const beta = clamp(num(model.beta, 0), -60, 60);
  const alphaP = mode === 'wall' || mode === 'atRest' ? 0 : clamp(num(model.alphaP, 0), -60, 60);
  const betaP = mode === 'atRest' ? 0 : clamp(num(model.betaP, 0), -60, 60);
  const tanA = Math.tan(alpha * DEG);
  const tanB = Math.tan(beta * DEG);
  const zFoot = geo ? geo.D : H + T;

  // Ergebnisse
  const active = ep ? readSide(mode === 'atRest' ? ep.atRest : ep.active) || readSide(ep.atRest) : null;
  const passive = ep && mode !== 'atRest' ? readSide(ep.passive) : null;
  const water = ep ? readWater(ep.water) : null;
  const showPressure = !cover && !!(active || passive || water);

  // Spundwand: massgebende Tiefe und Länge (Bemessungswerte)
  let sheetGov = null;
  if (sheet && !cover && fin(sheet.Tgov) && sheet.Tgov >= 0 && fin(sheet.length) && H + sheet.Tgov <= 3 * (H + T) + 3) {
    sheetGov = { T: sheet.Tgov, L: sheet.length, by: sheet.TgovBy };
  }
  const zCalc = Math.max(zFoot, sheetGov ? H + sheetGov.T : 0);

  // ------------------------------------------------------------ Massstab und Breiten
  const heightTarget = view.print ? 430 : clamp(width * 0.58, 250, 500);
  let scale = Math.min(heightTarget / zCalc, 130);
  const padL = narrow ? 4 : 8;
  const padR = narrow ? 6 : 10;
  const chains = sheetGov ? 2 : narrow ? 0 : T > 0 || u > 0 ? 2 : 1;
  const dimW = 24 * chains + 4;

  // Koten: Tiefe und Rang (0 = immer, 1 = Schichtgrenzen)
  const levels = [{ z: 0, rank: 0 }, { z: H, rank: 0 }];
  if (zFoot - H > 1e-6) levels.push({ z: zFoot, rank: 0 });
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
  const pasW = narrow && !(zFoot - H > 1e-6) && !(pSole > 0) ? 22 : clamp(width * 0.1, 40, 110); // Luft bzw. passiver Boden links der Wand
  const xLeftSoil = padL + dimW + kotW;
  const gapD = narrow ? 8 : 18; // Schnitt – Druckflächen
  const minDiagram = showPressure ? (narrow ? 150 : clamp(width * 0.32, 220, 420)) : 0;
  const tW = mode === 'sheetPile' ? 6 : narrow ? 10 : 14; // Dicke der einfachen Wand

  let xO = xLeftSoil + pasW; // Stützmauer: linke Fundamentkante; sonst Luftseite der Wand
  let xB0; // Erdseite der Wand auf Höhe ±0.00
  let xSecR; // rechter Rand des Geländeschnitts
  let stacked = false; // Druckflächen unter dem Schnitt statt daneben
  if (geo) {
    const tail = narrow ? 24 : clamp(width * 0.07, 40, 90);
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
    xSecR = showPressure ? rightMost + clamp((rest - gapD) * 0.36, narrow ? 64 : 110, Math.max(narrow ? 64 : 110, Math.min(240, rest - gapD - minDiagram))) : width - padR;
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
  const footRoom = 16 + fsS + 8; // Fusszeile
  const sp = wallRes && wallRes.soilPressure && wallRes.soilPressure.valid && !cover ? wallRes.soilPressure : null;
  const sectionBottom = yShow + (geo ? (sp ? 44 : 14) + 26 + fsS + 4 + (narrow ? 0 : 24) : 0);
  const dOff = stacked ? sectionBottom + fs + 22 - top : 0; // Versatz der Druckflächen nach unten
  const yD = (z) => y(z) + dOff;
  const height = Math.round((stacked ? yD(zFoot) + 16 : sectionBottom) + footRoom);
  const yTopClip = 2;

  const placer = createPlacer(width, height);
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
  const soil = (points, layer) => {
    if (points.length < 3) return;
    if (layer) {
      const st = layerStyle(layer.id);
      under.push(polySvg('gb-layer', points, { fill: st.fill, stroke: COLORS.layerLine, width: 0.7, style: `${st.style};stroke-opacity:0.4` }));
    } else {
      under.push(polySvg('gb-plain', points, { fill: COLORS.rest, stroke: COLORS.guide, width: 0.7 }));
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
  const zTerrainMin = tanB < 0 ? -tanB * secW / scale : 0; // tiefster Geländepunkt im Schnitt
  actBands.forEach((band, index) => {
    for (const poly of activeRegion(index === 0 ? Math.min(band.z0, -1e6) : band.z0, band.z1, index === 0)) soil(poly, band.layer);
  });
  if (actEnd < zShow - 1e-6) for (const poly of activeRegion(actBands.length ? actEnd : -1e6, zShow, !actBands.length)) soil(poly, null);

  // ------------------------------------------------------------ Boden passiv (links der Wand, unter der Sohle)
  const tanBP = Math.tan(betaP * DEG);
  const tanAP = Math.tan(alphaP * DEG);
  // Luftseite der Wand: auf Sohlenhöhe und darunter
  let leftEdgeAt; // linke Bauteilkante in der Tiefe z
  if (geo) {
    const polys = [geo.footing, geo.wall];
    leftEdgeAt = (z) => {
      const ym = geo.D - z;
      let best = Infinity;
      for (const poly of polys) {
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          if ((a.y - ym) * (b.y - ym) > 0) continue;
          const x = Math.abs(b.y - a.y) < 1e-9 ? Math.min(a.x, b.x) : a.x + ((b.x - a.x) * (ym - a.y)) / (b.y - a.y);
          if (x < best) best = x;
        }
      }
      return xO + (fin(best) ? best : 0) * scale;
    };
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
    else if (model.passiveFromActive || passive) pasBands = actBands.filter((band) => band.z1 > H).map((band) => ({ ...band, z0: Math.max(band.z0, H) }));
    const region = (z0, z1, firstBand) => {
      const out = [];
      const piece = (za, zb, right, clipFace) => {
        if (zb - za < EPS) return;
        const yTop = firstBand && za <= H + 1e-9 ? yTopClip : y(za);
        let poly = [[xLeftSoil, yTop], [right, yTop], [right, y(zb)], [xLeftSoil, y(zb)]];
        poly = clipHalf(poly, -tanBP, 1, -(y(H) - tanBP * xFrontSole)); // unter der Sohlenlinie
        if (clipFace) {
          const zs = Math.max(za, H); // über der Sohle liegt kein passiver Boden: Kante ab der Sohle messen
          const xa = leftEdgeAt(zs);
          const xb = leftEdgeAt(zb);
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
      for (const poly of region(index === 0 ? H - 50 : band.z0, band.z1, index === 0)) soil(poly, band.layer);
    });
    const pasEnd = pasBands.length ? pasBands[pasBands.length - 1].z1 : H;
    if (pasEnd < zShow - 1e-6) for (const poly of region(pasBands.length ? pasEnd : H - 50, zShow, !pasBands.length)) soil(poly, null);
  }

  // ------------------------------------------------------------ Grundwasser (Linie unter den Bauteilen, Symbol später)
  const gwsVisible = gws !== null && y(gws) > 6 && gws < zShow - 1e-6;
  if (gwsVisible) {
    const yg = y(gws);
    mid.push(lineSvg('gb-water-line', Math.max(xBack(gws), geo && gws > footTopZ ? xO + geo.b * scale : -1e9) + 3, yg, xSecR, yg, COLORS.water, { width: 1.5, dash: '7 4' }));
    if (hasLeftGround && T > 0 && Math.max(gws, H) < zShow - 1e-6) {
      const zl = Math.max(gws, H);
      if (zl > H + 1e-6) mid.push(lineSvg('gb-water-line', xLeftSoil, y(zl), leftEdgeAt(zl) - 3, y(zl), COLORS.water, { width: 1.5, dash: '7 4' }));
    }
  }

  // ------------------------------------------------------------ Bauteile
  let anchor = null;
  if (geo) {
    const P = (p) => [xO + p.x * scale, y(geo.D - p.y)];
    const footing = geo.footing.map(P);
    const stem = geo.wall.map(P);
    mid.push(polySvg('gb-concrete', footing, { fill: COLORS.concrete, stroke: COLORS.concreteLine, width: 1.2 }));
    mid.push(polySvg('gb-concrete', stem, { fill: COLORS.concrete, stroke: COLORS.concreteLine, width: 1.2 }));
    for (const poly of [footing, stem]) {
      placer.add(Math.min(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[1])));
    }
  } else {
    const yTopW = y(-u);
    const wallPoly = [
      [xBack(-u), yTopW], [xBack(zFoot), yFoot],
      [leftEdgeAt(zFoot), yFoot], [leftEdgeAt(Math.min(H, zFoot)), y(Math.min(H, zFoot))], [xBack(-u) - tW, yTopW],
    ];
    const pile = mode === 'sheetPile';
    mid.push(polySvg(pile ? 'gb-pile' : 'gb-concrete', wallPoly, { fill: pile ? COLORS.pile : COLORS.concrete, stroke: pile ? COLORS.ink : COLORS.concreteLine, width: pile ? 0.8 : 1.2 }));
    placer.add(Math.min(...wallPoly.map((p) => p[0])), yTopW, Math.max(...wallPoly.map((p) => p[0])), yFoot);
    // Anker der Spundwand auf 0.2·H
    if (sheetIn && sheetIn.anchored) {
      const za = fin(sheet && sheet.anchorDepth) ? sheet.anchorDepth : 0.2 * H;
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
      anchor = { za, ya, xa };
    }
  }

  // ------------------------------------------------------------ Gelände- und Sohlenlinie (mit Lücke zum Bauteil)
  {
    const pts = [[xB0 + 2, yTerrain(xB0 + 2)]];
    const xEnd = tanB > 0 && y(0) - tanB * secW < yTopClip ? xB0 + (y(0) - yTopClip) / tanB : xSecR;
    pts.push([xEnd, yTerrain(xEnd)]);
    mid.push(lineSvg('gb-terrain', pts[0][0], pts[0][1], pts[1][0], pts[1][1], COLORS.layerLine, { width: 2, cap: 'round' }));
    if (hasLeftGround) {
      mid.push(lineSvg('gb-terrain gb-sole', xLeftSoil, ySole(xLeftSoil), xFrontSole - 2, ySole(xFrontSole - 2), COLORS.layerLine, { width: 2, cap: 'round' }));
    } else {
      mid.push(lineSvg('gb-floor', xLeftSoil, y(H), xFrontSole - 2, y(H), COLORS.muted, { width: 1.2 }));
      const label = L('Raumseite', 'room side');
      over.push(textSvg(xLeftSoil + 2, y(H) - 6, esc(label), { size: fsS, color: COLORS.muted, cls: 'gb-muted' }));
      placer.add(xLeftSoil, y(H) - 6 - fsS, xLeftSoil + textWidth(label, fsS) + 4, y(H));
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
      parts.push(arrowSvg('gb-load-arrow', x, yt - lenA, x, yt, COLORS.load, { width: 1.3, head: 6 }));
    }
    const ya = Math.max(yTopClip + lenA + 2, yTerrain(x0)) - 3 - lenA;
    const yb = Math.max(yTopClip + lenA + 2, yTerrain(x1)) - 3 - lenA;
    parts.push(lineSvg('gb-load-line', x0, ya, x1, yb, COLORS.load, { width: 1.3 }));
    mid.push(`<g class="gb-load">${parts.join('')}</g>`);
    const label = `q = ${plainText(q)} kN/m²`;
    const ty = Math.min(ya, yb) - 5;
    over.push(textSvg(x0, Math.max(fs, ty), esc(label), { size: fs, color: COLORS.load, cls: 'gb-load-text', weight: 600 }));
    placer.add(x0, Math.max(fs, ty) - fs, x0 + textWidth(label, fs, 600) + 4, Math.max(ya, yb) + lenA + 3);
  }
  if (pSole > 0 && hasLeftGround) {
    const x0 = xLeftSoil + 6;
    const x1 = xFrontSole - 8;
    if (x1 - x0 > 12) {
      const count = Math.max(1, Math.round((x1 - x0) / 26));
      const parts = [];
      for (let i = 0; i <= count; i++) {
        const x = x0 + ((x1 - x0) * i) / count;
        parts.push(arrowSvg('gb-load-arrow', x, ySole(x) - 21, x, ySole(x) - 3, COLORS.load, { width: 1.3, head: 6 }));
      }
      parts.push(lineSvg('gb-load-line', x0, ySole(x0) - 21, x1, ySole(x1) - 21, COLORS.load, { width: 1.3 }));
      mid.push(`<g class="gb-load gb-load-sole">${parts.join('')}</g>`);
      const label = `p = ${plainText(pSole)}${narrow ? '' : ' kN/m²'}`;
      const ty = Math.min(ySole(x0), ySole(x1)) - 26;
      over.push(textSvg(x1, ty, esc(label), { size: fsS, color: COLORS.load, cls: 'gb-load-text', weight: 600, anchor: 'end', halo: true }));
      placer.add(x0 - 2, ty - fsS, x1 + 2, Math.max(ySole(x0), ySole(x1)));
    }
  }

  // ------------------------------------------------------------ Neigungen α und β
  if (Math.abs(beta) > 0.01) {
    const rad = narrow ? 30 : 42;
    const ang = -beta * DEG; // Bildschirm: y nach unten
    const ex = xB0 + rad * Math.cos(ang);
    const ey = y(0) + rad * Math.sin(ang);
    mid.push(lineSvg('gb-angle', xB0 + 2, y(0), xB0 + rad + 10, y(0), COLORS.muted, { width: 0.9, dash: '3 3' }));
    mid.push(`<path class="gb-angle" d="M${r1(xB0 + rad)},${r1(y(0))}A${rad},${rad} 0 0 ${beta > 0 ? 0 : 1} ${r1(ex)},${r1(ey)}" fill="none" stroke="${COLORS.muted}" stroke-width="0.9"/>`);
    const label = `β = ${plainText(beta)}°`;
    const lx = xB0 + rad + 14;
    const ly = y(0) + (beta > 0 ? -2 : fsS + 1) - (rad * Math.sin(beta * DEG)) / 2 + (beta > 0 ? 4 : -4);
    over.push(textSvg(lx, ly, esc(label), { size: fsS, color: COLORS.ink, cls: 'gb-angle-text', halo: true }));
    placer.add(lx - 2, ly - fsS, lx + textWidth(label, fsS) + 2, ly + 3);
  }
  if (Math.abs(alpha) > 0.01) {
    const rad = narrow ? 34 : 46;
    const ex = xB0 - rad * Math.sin(alpha * DEG);
    const ey = y(0) + rad * Math.cos(alpha * DEG);
    mid.push(lineSvg('gb-angle', xB0, y(0) + 2, xB0, y(0) + rad + 10, COLORS.muted, { width: 0.9, dash: '3 3' }));
    mid.push(`<path class="gb-angle" d="M${r1(xB0)},${r1(y(0) + rad)}A${rad},${rad} 0 0 ${alpha > 0 ? 1 : 0} ${r1(ex)},${r1(ey)}" fill="none" stroke="${COLORS.muted}" stroke-width="0.9"/>`);
    const label = `α = ${plainText(alpha)}°`;
    const lx = Math.max(xB0, ex) + 5;
    const ly = y(0) + rad + 14;
    over.push(textSvg(lx, ly, esc(label), { size: fsS, color: COLORS.ink, cls: 'gb-angle-text', halo: true }));
    placer.add(lx - 2, ly - fsS, lx + textWidth(label, fsS) + 2, ly + 3);
  }

  // ------------------------------------------------------------ Grundwasser: Symbol und Kote
  if (gwsVisible) {
    const yg = y(gws);
    const xg = Math.max(xBack(gws), geo && gws > footTopZ ? xO + geo.b * scale : -1e9) + (narrow ? 14 : 22);
    over.push(`<g class="gb-water-mark"><path d="M${r1(xg - 5)},${r1(yg - 8)}h10l-5,8z" fill="${COLORS.water}"/>`
      + `<path d="M${r1(xg - 5)},${r1(yg + 3.5)}h10M${r1(xg - 3)},${r1(yg + 6.5)}h6" fill="none" stroke="${COLORS.water}" stroke-width="1.1"/></g>`);
    const label = `${L('GWS', 'GWL')} ${levelText(gws)}`;
    over.push(textSvg(xg + 9, yg - 4, esc(label), { size: fsS, color: COLORS.water, cls: 'gb-water-text', weight: 600, halo: true }));
    placer.add(xg - 7, yg - fsS - 5, xg + 11 + textWidth(label, fsS, 600), yg + 8);
  } else if (gws !== null) {
    const below = gws >= zShow - 1e-6;
    const long = below
      ? L(`GWS ${levelText(gws)} (unter der Skizze)`, `GWL ${levelText(gws)} (below the sketch)`)
      : L(`GWS ${levelText(gws)} (über der Skizze)`, `GWL ${levelText(gws)} (above the sketch)`);
    const ty = gws >= zShow - 1e-6 ? yShow - 5 : y(0) + fsS + 4;
    const tx = xB0 + 8;
    // schmal: Kurzform mit Pfeil nach unten bzw. oben
    const label = textWidth(long, fsS) < secW - 12 ? long : `${L('GWS', 'GWL')} ${levelText(gws)} ${below ? '↓' : '↑'}`;
    over.push(textSvg(tx, ty, esc(label), { size: fsS, color: COLORS.water, cls: 'gb-water-text', halo: true }));
    placer.add(tx - 2, ty - fsS, tx + textWidth(label, fsS) + 2, ty + 3);
  }

  // ------------------------------------------------------------ Anker: Beschriftung
  if (anchor) {
    const hasA = !cover && sheet && fin(sheet.A);
    const name = sym('A', '', hasA ? ` = ${fx(sheet.A)} kN/m` : '');
    const label = hasA ? name : { svg: esc(L('Anker', 'anchor')), plain: L('Anker', 'anchor') };
    const w = textWidth(label.plain, fsS, 600);
    const cand = [
      { x: anchor.xa + 10, y: anchor.ya - 5 },
      { x: anchor.xa + 10, y: anchor.ya + 26 },
    ].map((c) => ({ ...c, box: textBox(c.x, c.y, w, fsS) }));
    const spot = placer.take(cand) || cand[0];
    (hasA ? res : over).push(textSvg(spot.x, spot.y, label.svg, { size: fsS, color: hasA ? COLORS.result : COLORS.ink, cls: hasA ? 'gb-res-text' : 'gb-anchor-text', weight: 600, halo: true }));
  }

  // ------------------------------------------------------------ Stützmauer: Kippachse, Erdlasten, Sohldruck, Masse
  if (geo) {
    const X = (xm) => xO + xm * scale;
    const Y = (ym) => y(geo.D - ym);
    const yBase = y(geo.D);
    const loads = wallRes && wallRes.earthLoads;
    const region = (points, cls) => {
      if (!Array.isArray(points) || points.length < 3 || !points.every((p) => p && fin(p.x) && fin(p.y))) return;
      const px = points.map((p) => [X(p.x), Y(p.y)]);
      mid.push(polySvg(cls, px, { stroke: COLORS.ink, width: 0.9, dash: '4 3' }));
      px.forEach((p, i) => {
        const n = px[(i + 1) % px.length];
        if (Math.abs(p[0] - n[0]) < 2 && Math.abs(p[1] - n[1]) > 8) placer.add(p[0] - 3, Math.min(p[1], n[1]), p[0] + 3, Math.max(p[1], n[1]));
      });
    };
    if (loads && loads.regions) {
      region(loads.regions.active, 'gb-earth-load');
      region(loads.regions.passive, 'gb-earth-load');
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
        const spot = placer.take(cand);
        if (spot) res.push(textSvg(spot.x, spot.y, label.svg, { size: fsS, color: COLORS.result, cls: 'gb-res-text', weight: 600, anchor: spot.anchor, halo: true }));
      };
      weight(loads && (loads.total || loads.active), 'G', L('Erde', 'soil'));
      weight(wallRes && wallRes.bodies && wallRes.bodies.total, 'G', L('Mauer', 'wall'));
    }
    // Sohldruck (Ergebnis)
    let yBelow = yBase + 8;
    if (sp && fin(sp.sigmaMax) && fin(sp.sigmaMin) && sp.sigmaMax > 0) {
      const hMax = 22;
      const y0 = yBase + 7;
      const leftMax = sp.maxAt !== 'right';
      const bc = fin(sp.bContact) && sp.bContact > 0 ? Math.min(sp.bContact, geo.b) : geo.b;
      const xa = leftMax ? X(0) : X(geo.b - bc);
      const xb = leftMax ? X(bc) : X(geo.b);
      const hL = ((leftMax ? sp.sigmaMax : sp.sigmaMin) / sp.sigmaMax) * hMax;
      const hR = ((leftMax ? sp.sigmaMin : sp.sigmaMax) / sp.sigmaMax) * hMax;
      res.push(polySvg('gb-res gb-base-pressure', [[xa, y0], [xb, y0], [xb, y0 + hR], [xa, y0 + hL]], { fill: COLORS.result, opacity: 0.18, stroke: COLORS.result, width: 1.1 }));
      const lText = sym('σ', '', ` = ${fx(leftMax ? sp.sigmaMax : sp.sigmaMin)}`);
      const rText = sym('σ', '', ` = ${fx(leftMax ? sp.sigmaMin : sp.sigmaMax)}`);
      const ty = y0 + hMax + fsS + 2;
      res.push(textSvg(xa, ty, lText.svg, { size: fsS, color: COLORS.result, cls: 'gb-res-text', weight: 600 }));
      if (xb - xa > textWidth(lText.plain, fsS, 600) + textWidth(rText.plain, fsS, 600) + 10) {
        res.push(textSvg(xb, ty, rText.svg, { size: fsS, color: COLORS.result, cls: 'gb-res-text', weight: 600, anchor: 'end' }));
      }
      placer.add(xa - 2, y0, xb + 2, ty + 3);
      yBelow = ty + 6;
    }
    // Kippachse
    const axis = wallRes && wallRes.axis;
    if (axis && fin(axis.x)) {
      const px = X(axis.x);
      mid.push(`<g class="gb-axis"><circle cx="${r1(px)}" cy="${r1(yBase)}" r="4.6" fill="${COLORS.paper}" stroke="${COLORS.active}" stroke-width="1.8"/><circle cx="${r1(px)}" cy="${r1(yBase)}" r="1.6" fill="${COLORS.active}"/></g>`);
      const label = narrow ? 'K' : L('Kippachse', 'axis of overturning');
      const w = textWidth(label, fsS, 600);
      const leftSide = axis.x < geo.b / 2;
      const cand = [
        { x: px - 8, y: yBase + 4, anchor: 'end' }, { x: px + 8, y: yBase + 4, anchor: 'start' },
        { x: leftSide ? px - 8 : px + 8, y: yBase + fsS + 6, anchor: leftSide ? 'end' : 'start' },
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
    const xs = [0, num(geo.x && geo.x.wallL, 0), num(geo.x && geo.x.wallR, 0), geo.b].filter((v, i, all) => i === 0 || v - all[i - 1] > 1e-6);
    const chain = [];
    const hChain = (list, yy) => {
      chain.push(dimLine(X(list[0]) - DIM_STYLE.lineOver, yy, X(list[list.length - 1]) + DIM_STYLE.lineOver, yy));
      list.forEach((v) => {
        chain.push(extLine(X(v), yy - DIM_STYLE.extOver, X(v), yy + DIM_STYLE.extOver));
        chain.push(dimSlash(X(v), yy, false));
      });
      for (let i = 0; i + 1 < list.length; i++) {
        const label = fixed(list[i + 1] - list[i], 2);
        if ((list[i + 1] - list[i]) * scale > textWidth(label, fsS) + 4) {
          chain.push(textSvg((X(list[i]) + X(list[i + 1])) / 2, yy - DIM_STYLE.textGap, label, { size: fsS, color: DIM_STYLE.text, cls: 'dim-text', anchor: 'middle' }));
        }
      }
    };
    hChain(xs, yDim);
    if (!narrow && xs.length > 2) hChain([0, geo.b], yDim + 24);
    over.push(`<g class="gb-dims">${chain.join('')}</g>`);
  }

  // ------------------------------------------------------------ Schichtbeschriftung (γ, φ, c)
  {
    const label = (band, xList, anchorSide, zLo, zHi, maxW) => {
      const yA = Math.max(y(zLo), yTopClip + 4);
      const yB = Math.min(y(zHi), yShow);
      const room = yB - yA;
      if (room < fsS + 3) return;
      const l = band.layer;
      const partsText = [`γ = ${plainText(l.gamma)}`, `φ = ${plainText(l.phi)}°`];
      if (fin(l.c) && l.c > 0) partsText.push(`c = ${plainText(l.c)}`);
      const one = `${band.nr}: ${partsText.join(' · ')}`;
      const cands = [];
      const lineH = fsS + 2.5;
      const pushAt = (x, lines, size, yMid) => {
        const w = Math.max(...lines.map((t) => textWidth(t, size)));
        if (w > maxW || (anchorSide === 'end' && x - w < xB0 + 3)) return;
        const hBlock = lines.length * (size + 2.5);
        if (hBlock > room + 2) return;
        const y0 = clamp(yMid - hBlock / 2, yA + 1, yB - hBlock - 1);
        cands.push({ lines, size, x, y0, box: { x0: (anchorSide === 'end' ? x - w : x) - 2, y0, x1: (anchorSide === 'end' ? x : x + w) + 2, y1: y0 + hBlock } });
      };
      const push = (lines, size, yMid) => xList.forEach((x) => pushAt(x, lines, size, yMid));
      const yMid = (yA + yB) / 2;
      const stackedLines = [`${band.nr}: ${partsText[0]}`, ...partsText.slice(1)];
      for (const yy of [yMid, yA + room * 0.28, yA + room * 0.72, yA + lineH * 0.7, yB - lineH * 0.7]) push([one], fs, yy);
      for (const yy of [yMid, yA + room * 0.3, yA + room * 0.7]) push(stackedLines, fsS, yy);
      for (const yy of [yMid, yA + room * 0.3, yA + room * 0.7]) push([`${band.nr}: ${partsText[1]}`], fsS, yy);
      const spot = placer.take(cands);
      if (!spot) return;
      spot.lines.forEach((t, i) => {
        over.push(textSvg(spot.x, spot.y0 + (i + 1) * (spot.size + 2.5) - 3, esc(t), { size: spot.size, color: COLORS.layerInk, cls: 'gb-in', anchor: anchorSide }));
      });
    };
    const xLabels = geo ? [xSecR - 7, xO + geo.b * scale - 9] : [xSecR - 7];
    actBands.forEach((band, index) => label(band, xLabels, 'end', index === 0 ? Math.max(band.z0, zTerrainMin) : band.z0, band.z1, secW - 14));
    pasBands.forEach((band) => {
      if (!pasLayers.length) return; // gleiche Schichten wie rechts: dort beschriftet
      label(band, [xLeftSoil + 5], 'start', Math.max(band.z0, H), band.z1, leftEdgeAt(Math.min(band.z1, zFoot)) - xLeftSoil - 9);
    });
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
    const vChain = (x, zs, labels, color = null) => {
      const ys = zs.map(y);
      const opt = color ? { color } : {};
      out.push(dimLine(x, ys[0] - DIM_STYLE.lineOver, x, ys[ys.length - 1] + DIM_STYLE.lineOver, opt));
      ys.forEach((yy) => {
        out.push(color ? lineSvg('gb-res-ext', x - DIM_STYLE.extOver, yy, x + DIM_STYLE.extOver, yy, color, { width: 1 }) : extLine(x - DIM_STYLE.extOver, yy, x + DIM_STYLE.extOver, yy));
        out.push(dimSlash(x, yy, true, opt));
      });
      for (let i = 0; i + 1 < ys.length; i++) {
        const options = Array.isArray(labels[i]) ? labels[i] : [labels[i]];
        const label = options.find((item) => item && ys[i + 1] - ys[i] > textWidth(item.plain, fsS, color ? 600 : 0) + 6);
        if (!label) continue;
        const ym = (ys[i] + ys[i + 1]) / 2;
        out.push(textSvg(x - DIM_STYLE.textGap, ym, label.svg, { size: fsS, color: color || DIM_STYLE.text, cls: color ? 'gb-res-text' : 'dim-text', anchor: 'middle', rot: -90, weight: color ? 600 : 0 }));
      }
    };
    const plainLabel = (text) => ({ svg: esc(text), plain: text });
    const zs = [0, H];
    const labels = [[plainLabel(`H = ${fixed(H, 2)}`), plainLabel(fixed(H, 2))]];
    if (zFoot - H > 1e-6) {
      zs.push(zFoot);
      labels.push([plainLabel(`T = ${fixed(zFoot - H, 2)}`), plainLabel(fixed(zFoot - H, 2))]);
    }
    if (u > 1e-6) {
      zs.unshift(-u);
      labels.unshift([plainLabel(`u = ${fixed(u, 2)}`), plainLabel(fixed(u, 2))]);
    }
    if (chains > 0) vChain(sheetGov && narrow ? xD1 + 24 : xD1, zs, sheetGov && narrow ? [] : labels);
    if (sheetGov) {
      // Bemessungswerte der Spundwand: Länge und erforderliche Einbindetiefe
      const full = sym('L', '', ` = ${fx(sheetGov.L)} m · `);
      const tReq = sym('T', L('erf', 'req'), ` = ${fx(sheetGov.T)} m`);
      const both = { svg: full.svg + tReq.svg, plain: full.plain + tReq.plain };
      const short = sym('L', '', ` = ${fx(sheetGov.L)} m`);
      const g0 = out.length;
      vChain(xD1 - 24, [-u, H + sheetGov.T], [[both, short]], COLORS.result);
      const group = out.splice(g0).join('');
      res.push(`<g class="gb-res gb-sheet-result">${group}</g>`);
      if (Math.abs(sheetGov.T - T) * scale > 1.5) {
        res.push(lineSvg('gb-res gb-foot-required', leftEdgeAt(H + sheetGov.T) - 12, y(H + sheetGov.T), xBack(H + sheetGov.T) + 12, y(H + sheetGov.T), COLORS.result, { width: 1.6, dash: '5 3' }));
      }
    } else if (chains > 1 && zs.length > 2) {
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
    const ordinate = (x, yy, value, side, color, where) => {
      if (!fin(value) || Math.abs(value) < 0.5 * Math.pow(10, -decimals)) return;
      labels.push({ x: x + (side > 0 ? 4 : -4), y: where === 'top' ? yy + fsS + 1.5 : yy - 2.5, text: fx(Math.abs(value)), anchor: side > 0 ? 'start' : 'end', color, soft: true });
    };
    const headers = [];
    const header = (x, label, anchorSide, color) => headers.push({ x, label, anchorSide, color });
    const guides = new Set();
    const arrows = [];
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
      const leftW = total * share;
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
        res.push(polySvg(`gb-res gb-area ${pos ? 'gb-area-active' : 'gb-area-passive'} gb-area-net`, [[axisX, yD(s.z0)], [axisX + s.v0 * kk, yD(s.z0)], [axisX + s.v1 * kk, yD(s.z1)], [axisX, yD(s.z1)]], { fill: color, opacity: 0.2, stroke: color, width: 1.2 }));
        const side = pos ? 1 : -1;
        if (!prev || Math.abs(prev.v1 - s.v0) > 0.5 * Math.pow(10, -decimals) || Math.abs(prev.z1 - s.z0) > 1e-6) ordinate(axisX + s.v0 * kk, yD(s.z0), s.v0, side, color, 'top');
        ordinate(axisX + s.v1 * kk, yD(s.z1), s.v1, side, color, 'bottom');
        prev = s;
      }
      const name = passive ? { svg: `${sym('e', 'ah').svg}${water ? ' + w' : ''} − ${sym('e', 'ph').svg}`, plain: `eah${water ? ' + w' : ''} − eph` }
        : { svg: `${sym('e', mode === 'atRest' ? '0' : 'ah').svg}${water ? ' + w' : ''}`, plain: `eah${water ? ' + w' : ''}` };
      header(axisX, name, maxNeg > 0 && leftW > 60 ? 'middle' : 'start', COLORS.ink);
      if (active && fin(active.E) && fin(active.z) && active.E > 0) arrows.push({ side: 1, z: active.z, base: 'E', sub: mode === 'atRest' ? '0' : 'ah', E: active.E, color: COLORS.active, x: axisX, reach: rightW });
      if (passive && fin(passive.E) && fin(passive.z) && passive.E > 0) arrows.push({ side: -1, z: passive.z, base: 'E', sub: 'ph', E: passive.E, color: COLORS.passive, x: axisX, reach: leftW });
      if (water && fin(water.E) && fin(water.z) && water.E > 0) arrows.push({ side: 1, z: water.z, base: 'W', sub: '', E: water.E, color: COLORS.water, x: axisX, reach: rightW });
    } else {
      // ---- normal / Kohäsion integriert: Erdwiderstand links der Achse, Erddruck rechts, Wasser auf eigener Achse
      const integrated = pressure === 'cohesion';
      const pw = hasPassive ? avail * (active || water ? 0.3 : 0.9) : 0;
      const rest = avail - pw;
      const gapW = water && maxW > 0 && active ? labR + 6 : 0;
      const kA = maxA + maxW > 0 ? Math.max(0.01, (rest - gapW) / (maxA + maxW)) : 1;
      const kP = maxP > 0 ? Math.min(kA, pw / maxP) : 1;
      axisX = zoneL + labL + pw;
      waterX = water && maxW > 0 ? axisX + maxA * kA + gapW : null;
      if (hasPassive && active && kP < kA * 0.98) {
        // eigener Massstab der passiven Seite: sonst bliebe vom Erddruck nur ein Strich
        const word = L('verkleinert', 'reduced scale');
        labels.push({ x: axisX - 3, y: yD(zBotD) + fsS + 2, text: `eph ${word}`, svg: `${sym('e', 'ph').svg} ${esc(word)}`, anchor: 'end', color: COLORS.passive });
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
              res.push(polySvg('gb-res gb-area gb-area-active', [[axisX, yD(zc)], [axisX + a0 * kA, yD(zc)], [axisX + Math.max(0, b) * kA, yb], [axisX, yb]], { fill: col, opacity: 0.2, stroke: col, width: 1.2 }));
              if (prevBottom === null || Math.abs(prevBottom - a0) > 0.5 * Math.pow(10, -decimals)) ordinate(axisX + a0 * kA, yD(zc), a0, 1, col, 'top');
              ordinate(axisX + Math.max(0, b) * kA, yb, b, 1, col, 'bottom');
              prevBottom = Math.max(0, b);
              if (p.governs === 'min') labels.push({ x: axisX + 5, y: (yD(zc) + yb) / 2 + fsS * 0.35, text: L('Mindesterddruck', 'minimum pressure'), short: 'min', anchor: 'start', color: col, inside: Math.min(a0, Math.max(0, b)) * kA });
            } else {
              prevBottom = null;
            }
          } else {
            res.push(polySvg('gb-res gb-area gb-area-active', [[axisX, yt], [axisX + p.eTop * kA, yt], [axisX + p.eBottom * kA, yb], [axisX, yb]], { fill: col, opacity: hasC ? 0.12 : 0.2, stroke: col, width: 1.2 }));
            if (hasC) {
              res.push(`<rect class="gb-res gb-area gb-area-cohesion" x="${r1(axisX)}" y="${r1(yt)}" width="${r1(sigmaC * kA)}" height="${r1(yb - yt)}" fill="url(#gbHatch)" stroke="${COLORS.cohesion}" stroke-width="0.9"/>`);
              cohesionRun(axisX, sigmaC * kA, 1, yt, yb, sigmaC);
              if (p.governs === 'min' && p.min && fin(p.min.top) && fin(p.min.bottom)) {
                res.push(lineSvg('gb-res gb-min-line', axisX + p.min.top * kA, yt, axisX + p.min.bottom * kA, yb, col, { width: 1.3, dash: '5 3' }));
              }
            }
            if (prevBottom === null || Math.abs(prevBottom - p.eTop) > 0.5 * Math.pow(10, -decimals)) ordinate(axisX + p.eTop * kA, yt, p.eTop, 1, col, 'top');
            ordinate(axisX + p.eBottom * kA, yb, p.eBottom, 1, col, 'bottom');
            prevBottom = p.eBottom;
          }
        }
        header(axisX + 3, sym('e', active.kind === 'atRest' ? '0' : 'ah'), 'start', col);
        if (fin(active.E) && fin(active.z) && active.E > 0) arrows.push({ side: 1, z: active.z, base: 'E', sub: active.kind === 'atRest' ? '0' : 'ah', E: active.E, color: col, x: axisX, reach: maxA * kA });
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
            res.push(polySvg('gb-res gb-area gb-area-passive', [[axisX - sigmaC * kP, yt], [axisX - a * kP, yt], [axisX - b * kP, yb], [axisX - sigmaC * kP, yb]], { fill: col, opacity: 0.2, stroke: col, width: 1.2 }));
            res.push(`<rect class="gb-res gb-area gb-area-cohesion" x="${r1(axisX - sigmaC * kP)}" y="${r1(yt)}" width="${r1(sigmaC * kP)}" height="${r1(yb - yt)}" fill="url(#gbHatch)" stroke="${COLORS.cohesion}" stroke-width="0.9"/>`);
            cohesionRun(axisX - sigmaC * kP, sigmaC * kP, -1, yt, yb, sigmaC);
          } else {
            res.push(polySvg('gb-res gb-area gb-area-passive', [[axisX, yt], [axisX - a * kP, yt], [axisX - b * kP, yb], [axisX, yb]], { fill: col, opacity: 0.2, stroke: col, width: 1.2 }));
          }
          if (prevBottom === null || Math.abs(prevBottom - a) > 0.5 * Math.pow(10, -decimals)) ordinate(axisX - a * kP, yt, a, -1, col, 'top');
          ordinate(axisX - b * kP, yb, b, -1, col, 'bottom');
          prevBottom = b;
        }
        const yHead = yD(passive.parts[0].top);
        labels.push({ x: axisX - 4, y: yHead - 5, text: 'eph', svg: sym('e', 'ph').svg, anchor: 'end', color: col, weight: 600, keep: true });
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
          res.push(polySvg('gb-res gb-area gb-area-water', [[waterX, yt], [waterX + p.eTop * kA, yt], [waterX + p.eBottom * kA, yb], [waterX, yb]], { fill: col, opacity: 0.2, stroke: col, width: 1.2 }));
          if (prevBottom === null || Math.abs(prevBottom - p.eTop) > 0.5 * Math.pow(10, -decimals)) ordinate(waterX + p.eTop * kA, yt, p.eTop, 1, col, 'top');
          ordinate(waterX + p.eBottom * kA, yb, p.eBottom, 1, col, 'bottom');
          prevBottom = p.eBottom;
        }
        res.push(lineSvg('gb-res gb-axis-line', waterX, yD(water.parts[0].top), waterX, yD(water.parts[water.parts.length - 1].bottom), COLORS.ink, { width: 1.2 }));
        labels.push({ x: waterX + 3, y: yD(water.parts[0].top) - 5, text: 'w', svg: 'w', anchor: 'start', color: col, weight: 600, keep: true });
        if (fin(water.E) && fin(water.z) && water.E > 0) arrows.push({ side: 1, z: water.z, base: 'W', sub: '', E: water.E, color: col, x: waterX, reach: maxW * kA });
      }
      if (!active && !passive && water && waterX === null) waterX = axisX;
    }

    // Bezugsachse und Schichtgrenzen als feine Hilfslinien bis zum Schnitt
    const guideSvg = [...guides].filter((z) => fin(z)).map((z) => lineSvg('gb-guide', stacked ? zoneL : xSecR + 2, yD(z), zoneR, yD(z), COLORS.guide, { width: 0.8, dash: '2 3' })).join('');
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
    res.push(lineSvg('gb-res gb-axis-line', axisX, yD(zTopD), axisX, yD(zBotD), COLORS.ink, { width: 1.3 }));

    // Kopf über der Achse: Name und Einheit
    for (const h of headers) {
      const unit = ' [kN/m²]';
      const w = textWidth(h.label.plain + unit, fsS, 600);
      let x = h.x;
      let anchorSide = h.anchorSide;
      if (anchorSide === 'start' && x + w > zoneR) {
        x = zoneR;
        anchorSide = 'end';
      }
      const yy = yD(zTopD) - 6;
      res.push(textSvg(x, yy, `${h.label.svg}<tspan font-weight="400" fill="${COLORS.muted}">${unit}</tspan>`, { size: fsS, color: h.color, cls: 'gb-res-text gb-head', weight: 600, anchor: anchorSide }));
      placer.add(...Object.values(textBox(x, yy, w, fsS, anchorSide)));
    }

    // Resultierende: Pfeil zur Achse auf der Höhe z, dazu Betrag und Lage
    for (const a of arrows) {
      const yy = yD(a.z);
      const len = clamp(a.reach + 14, 34, a.side > 0 ? zoneR - a.x - 4 : a.x - zoneL - 2);
      if (!(len > 12)) continue;
      const tail = a.x + a.side * len;
      res.push(arrowSvg('gb-res gb-resultant', tail, yy, a.x + a.side * 1.5, yy, a.color, { width: 2.2, head: 9 }));
      placer.add(Math.min(tail, a.x), yy - 3, Math.max(tail, a.x), yy + 3);
      a.tail = tail;
      a.y = yy;
    }
    // Kohäsionsstreifen beschriften: neben dem Streifen in der Fläche, sonst im Streifen, sonst ausserhalb der Achse
    for (const run of runs) {
      const cl = sym('σ', 'c', ` = ${fx(run.sigmaC)}`);
      const ym = (run.yt + run.yb) / 2 + fsS * 0.35;
      const outer = run.side > 0 ? run.x + run.w : run.x; // Rand des Streifens zur Fläche hin
      labels.push({
        x: outer + run.side * 4, y: ym, text: cl.plain, svg: cl.svg, anchor: run.side > 0 ? 'start' : 'end', color: COLORS.cohesion, weight: 600,
        alts: [{ x: run.x + run.w / 2, y: ym, anchor: 'middle' }, { x: outer + run.side * 4, y: run.yt + fsS + 3, anchor: run.side > 0 ? 'start' : 'end' }, { x: outer + run.side * 4, y: run.yb - 4, anchor: run.side > 0 ? 'start' : 'end' }],
      });
    }
    // Plätze der Randwerte: Die Kraftbeschriftung meidet sie, solange es einen anderen freien Platz gibt
    const softBoxes = labels.filter((item) => item.soft).map((item) => textBox(item.x, item.y, textWidth(item.text, fsS), fsS, item.anchor, 1));
    for (const a of arrows) {
      if (a.tail === undefined) continue;
      const first = sym(a.base, a.sub, ` = ${fx(a.E)}${narrow ? '' : ' kN/m'}`);
      const second = `z = ${fx(a.z)} m`;
      const w1 = textWidth(first.plain, fsS, 700);
      const w2 = textWidth(second, fsS);
      const w = narrow ? w1 : Math.max(w1, w2);
      const anchorSide = a.side > 0 ? 'end' : 'start';
      const xEdge = a.side > 0 ? Math.min(zoneR, Math.max(a.tail, a.x + w + 6)) : Math.max(zoneL, Math.min(a.tail, a.x - w - 6));
      const lines = narrow ? 1 : 2;
      const hBlock = lines * (fsS + 2) + 1;
      const block = (yTop) => ({ yTop, box: { x0: (anchorSide === 'end' ? xEdge - w : xEdge) - 2, y0: yTop, x1: (anchorSide === 'end' ? xEdge : xEdge + w) + 2, y1: yTop + hBlock } });
      const cands = [];
      for (const d of [5, 20, 36, 54, 74, 96]) cands.push(block(a.y - d - hBlock), block(a.y + d));
      const hitBox = (p, q) => p.x0 < q.x1 && p.x1 > q.x0 && p.y0 < q.y1 && p.y1 > q.y0;
      const calm = cands.find((c) => placer.free(c.box) && !softBoxes.some((soft) => hitBox(c.box, soft)));
      const spot = calm || cands.find((c) => placer.free(c.box)) || cands[0];
      placer.add(spot.box.x0, spot.box.y0, spot.box.x1, spot.box.y1);
      res.push(textSvg(xEdge, spot.yTop + fsS, first.svg, { size: fsS, color: a.color, cls: 'gb-res-text gb-force', weight: 700, anchor: anchorSide, halo: true }));
      if (lines > 1) res.push(textSvg(xEdge, spot.yTop + 2 * fsS + 2, esc(second), { size: fsS, color: a.color, cls: 'gb-res-text gb-lever', anchor: anchorSide, halo: true }));
    }

    // Randwerte und Flächennamen: erster freier Platz, sonst entfällt die Zahl (sie steht in der Tabelle)
    for (const item of labels) {
      const weight = item.weight || 0;
      let content = item.svg || esc(item.text);
      let w = textWidth(item.text, fsS, weight);
      if (item.inside !== undefined && w + 8 > item.inside) {
        content = esc(item.short);
        w = textWidth(item.short, fsS, weight);
        if (w + 8 > item.inside) continue;
      }
      const cands = [{ x: item.x, y: item.y, anchor: item.anchor }];
      for (const alt of item.alts || []) cands.push(alt);
      const boxed = cands.map((c) => ({ ...c, box: textBox(c.x, c.y, w, fsS, c.anchor, 1) }));
      const spot = placer.take(boxed) || (item.keep ? boxed[0] : null);
      if (!spot) continue;
      res.push(textSvg(spot.x, spot.y, content, { size: fsS, color: item.color, cls: 'gb-res-text gb-ordinate', anchor: spot.anchor, weight, halo: true }));
    }
  }

  // ------------------------------------------------------------ Fusszeile: Einheiten
  {
    const note = showPressure
      ? L('γ in kN/m³ · c und Drücke in kN/m² · Koten und Masse in m', 'γ in kN/m³ · c and pressures in kN/m² · levels and dimensions in m')
      : L('γ in kN/m³ · c in kN/m² · Koten und Masse in m', 'γ in kN/m³ · c in kN/m² · levels and dimensions in m');
    const short = L('γ in kN/m³ · c in kN/m² · Masse in m', 'γ in kN/m³ · c in kN/m² · lengths in m');
    const text = !narrow && textWidth(note, fsS) * 1.12 < width - padL - padR ? note : short;
    over.push(textSvg(width - padR, height - 6, esc(text), { size: fsS, color: COLORS.muted, cls: 'gb-muted gb-foot', anchor: 'end' }));
  }

  const defs = `<defs><pattern id="gbHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="gb-hatch" x1="0" y1="0" x2="0" y2="6" stroke="${COLORS.cohesion}" stroke-width="1.3"/></pattern></defs>`;
  const classes = ['figure', 'gb-sketch', `gb-mode-${mode}`, `gb-view-${pressure}`];
  if (view.print) classes.push('print');
  if (cover) classes.push('gb-cover');
  if (narrow) classes.push('gb-narrow');
  if (stacked) classes.push('gb-stacked');
  const svg = `<svg class="${classes.join(' ')}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="${FONT}">`
    + `${defs}<g class="gb-soil">${under.join('')}</g><g class="gb-parts">${mid.join('')}</g>`
    + `${res.length ? `<g class="gb-results">${res.join('')}</g>` : ''}<g class="gb-labels">${over.join('')}</g></svg>`;
  return {
    svg,
    frame: {
      width, height, scale, top, toY: y, wallX: xB0, sectionRight: xSecR, axisX, waterX,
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
  try {
    const out = build(model, ep, extra, view);
    if (/NaN|undefined|Infinity/.test(out.svg)) return emergency(view);
    return out;
  } catch (error) {
    const out = emergency(view);
    out.frame.error = error;
    return out;
  }
}
