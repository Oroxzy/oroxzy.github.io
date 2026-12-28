// Skizzen im Lösungsweg der Stützmauer: Abmessungen, Gewichte, Erdlast, Auflast, Momente, Kippen, Gleiten, Wasserdruck
// auf die Sohle, tiefere Gleitfuge, Sohldruck und Setzung. Bausteine, Stile und Einbau stehen in solution-sketch.js; hier
// melden sich die Skizzen beim Laden an (unten). solution-wall.js importiert dieses Modul. Läuft ohne DOM (Node-Tests:
// tests-sketch.js).
import { L } from './i18n.js';
import { eavName, eavPlaced } from './verdict.js';
import { fixed, plain } from '../shared/format.js';
import { DIM_STYLE, dimSlash } from '../shared/dimension.js';
import { dimLine, extLine } from './figure.js';
import {
  DEG, EPS, fin, num, r1, clamp, esc, nf, ang, P, HL, SKETCH_WIDTH, SKETCH_MIN_FONT, readable, viewWidth, richWidth,
  txt, Labels, ln, pg, pl, rectPts, arrow, arcSvg, arcSpot, dimH, dimV, dimHLabel, dimVLabel, soilFill, restFill,
  concreteFill, areaFill, waterTint, terrain, waterMark, breakLine, svgRoot, soilBook, pieceNr, registerSketches,
  SKETCH_NOTES, SKETCH_UNITS,
} from './solution-sketch.js';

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

// Kippachse ⊙
const axisMark = (x, y) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="3.6" fill="${P.paper}" stroke="${P.active}" stroke-width="1.4"/><circle cx="${r1(x)}" cy="${r1(y)}" r="1.2" fill="${P.active}"/>`;

// kleines Formzeichen hinter einer Beschriftung: Rechteck oder Dreieck (Rechteck- bzw. Dreieckanteil)
function formIcon(x, y, type, color) {
  if (type === 'rect') return `<rect x="${r1(x)}" y="${r1(y - 6.5)}" width="5" height="6.5" fill="none" stroke="${color}" stroke-width="1"/>`;
  if (type === 'tri') return pg([[x, y - 6.5], [x, y], [x + 5.5, y]], { stroke: color, w: 1 });
  return '';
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
  const out = ln(x, yBot, x, yTop, P.ink, { w: 1.1, dash: '4 2.5', op: 0.8 }); // nicht über das Gelände hinaus: Neben „Ebene“ stand sonst ein loser Punkt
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
  // hinter der Mauer bzw. der Ebene mindestens rund 1 m Boden; hängt die Wand oben über das Fersenende hinaus, ab dort
  const xMax = Math.max(shape.b, shape.terrain.x0) + Math.max(pad, Math.min(1, 0.45 * shape.b));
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
  // Hängt die Wand oben über das Fersenende hinaus (α > 0), liegt der Boden rechts der schrägen Rückseite, nicht unter der Wand
  const over = tx0 > shape.b + 1e-6;
  const yJ = num(shape.footing[3] && shape.footing[3][1]); // OK Fundament an der Wandrückseite
  const rise = Math.max(shape.terrain.y0 - yJ, EPS);
  const wallBack = (y) => (y > yJ ? shape.axes.wallR + ((tx0 - shape.axes.wallR) * (y - yJ)) / rise : shape.b); // unter OK Fundament das Fersenende
  const backX = (y) => Math.max(shape.b, wallBack(y));
  if (over) {
    const yB = yJ + (rise * (shape.b - shape.axes.wallR)) / (tx0 - shape.axes.wallR); // dort verlässt die Rückseite das Fersenende
    shape.bands.forEach((band, i) => {
      const [top, bottom] = [shape.D - band.top, shape.D - band.bottom];
      out += soilFill(Pts([[backX(top), top], [F.xMax, i === 0 ? ty(F.xMax) : top], [F.xMax, bottom], [backX(bottom), bottom], ...(bottom < yB && yB < top ? [[shape.b, yB]] : [])]), band.soil, { op: soilOp });
    });
  }
  const reach = shape.soilA.length ? Math.max(...shape.soilA.map((f) => Math.max(...f.points.map((p) => p[0])))) : -Infinity;
  const xs0 = reach >= shape.b - 1e-6 ? null : Math.min(shape.b, tx0);
  if (xs0 !== null && !over) {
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
    if (right >= shape.b - 1e-6 && !over) {
      const ys = f.points.filter((p) => Math.abs(p[0] - right) < 1e-6).map((p) => p[1]);
      const top = Math.max(...ys);
      // oberste Schicht: oben dem geneigten Gelände nach, sonst blieb darunter ein weisser Keil
      const topAt = (x) => (Math.abs(top - ty(shape.b)) < 1e-6 ? ty(x) : top);
      if (ys.length >= 2) out += soilFill(Pts([[shape.b, topAt(shape.b)], [F.xMax, topAt(F.xMax)], [F.xMax, Math.min(...ys)], [shape.b, Math.min(...ys)]]), f.soil, { op: soilOp });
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
    out += ln(F.X(wallBack(shape.gw)), yw, xw, yw, P.water, { w: 1, dash: '6 2' }) + waterMark(xw - 8, yw);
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

// Pfeil des anhebenden Erddrucks E_av: nach oben, an seiner Lage x_av (wall.vertical), auf der Höhe der waagrechten Resultierenden
function eavArrow(lab, wall, shape, F, { size, name, color, len = 30 }) {
  const forces = wallForces(wall);
  const x = F.X(clamp(wall.vertical.x, F.xMin, F.xMax));
  const yM = F.Y(num(shape.axisY) + (forces.drive ? forces.drive.lever : shape.D / 3));
  const [y1, y2] = [yM + len / 2, yM - len / 2];
  lab.block(x - 3, y2, x + 3, y1);
  lab.put([{ x: x + 5, y: y2 + 5 }, { x: x - 5, y: y2 + 5, anchor: 'end' }, { x: x + 5, y: y2 - 3 }, { x, y: y2 - 5, anchor: 'middle' }, { x: x - 5, y: y2 - 3, anchor: 'end' }, { x: x + 5, y: y1 + size }, { x: x - 5, y: y1 + size, anchor: 'end' }], name, { size, color, weight: 700 })
    || lab.put([{ x: x + 5, y: y2 - 3 }], name, { size, color, weight: 700, force: true }); // die Kraft des Schritts bleibt nie ohne Namen
  return arrow(x, y1, x, y2, color, { w: 2.2, head: 7 });
}

// Anhebender Erddruck (Entscheid 28.12.2026): Schnitt mit E_av nach oben, darunter seine Lage x_av ab der Spornspitze und der
// Hebel bis zur Kippachse
function upliftEavSketch(d) {
  const wall = d.wall;
  const v = wall.vertical;
  if (!v || !fin(v.V) || !(v.V < 0) || !eavPlaced(wall)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const m3 = Math.max(3, dd);
  const shape = wallShape(wall, d.model);
  const W = viewWidth(SKETCH_WIDTH);
  const size = 9.5;
  const F = wallFrame(shape, W, { left: 60, right: 96, top: 18, bottom: 0 }, 150);
  const lab = new Labels(W);
  let body = wallBase(shape, F, { soilOp: 0.55 });
  blockWall(lab, shape, F, 1);
  body += planeLine(shape, F, lab, size);
  const name = L(...eavName(v));
  let over = skG('E_av', grab(lab, () => eavArrow(lab, wall, shape, F, { size: size + 0.5, name: `${name} = ${nf(v.V, dd)}`, color: P.active, len: 40 })));
  // waagrechter Anteil blass: Er steht im Schritt „Momente“
  const forces = wallForces(wall);
  if (forces.drive) {
    const y = F.Y(num(shape.axisY) + forces.drive.lever);
    const px = Math.max(F.X(planeX(wall)), F.X(v.x) + 4);
    lab.block(px, y - 3, px + 34, y + 3);
    lab.put([{ x: px + 36, y: y + 3 }, { x: px + 34, y: y - 5, anchor: 'end' }, { x: px + 34, y: y + size + 3, anchor: 'end' }], L('waagrecht', 'horizontal'), { size: size - 1, color: P.muted });
    over += arrow(px + 34, y, px + 1, y, P.muted, { w: 1.4, head: 6 });
  }
  const xa = wall.axis && fin(wall.axis.x) ? wall.axis.x : 0;
  const base = Math.max(F.yb, F.yLow);
  const yA = base + 15;
  const axisSvg = grab(lab, () => axisWithLabel(lab, F, xa, yA, L('Kippachse', 'overturning axis'), size - 1));
  // Masse: x_av ab der Spornspitze (Kippachse Spornspitze: zugleich der Hebel), sonst dazu x_av − x_K
  let yk = base + 40;
  const row = (id, a, b, text) => {
    over += skG(id, grab(lab, () => {
      lab.block(Math.min(a, b) - 3, yk - 2, Math.max(a, b) + 3, yk + 2);
      dimHLabel(lab, a, b, yk, text, { size: size - 0.5, below: true });
      return dimH(a, b, yk, { ext: [[a, base + 4], [b, base + 4]] });
    }));
    yk += 24;
  };
  row('x_av', F.X(0), F.X(v.x), `x_av = ${nf(v.x, m3)}`);
  if (Math.abs(xa) > EPS && Math.abs(v.x - xa) > 1e-3) row('x_av', F.X(xa), F.X(v.x), `x_av − x_K = ${nf(v.x - xa, m3)}`);
  const aria = `${L('Skizze zum anhebenden Erddruck', 'Sketch of the uplifting earth pressure')}: ${name.replace(/_/g, '')} = ${nf(v.V, dd)} kN/m ${L('wirkt nach oben', 'acts upwards')}, ${nf(v.x, m3)} m ${L('hinter der Spornspitze', 'behind the toe tip')}`
    + `${Math.abs(xa) > EPS ? `; ${L('Kippachse bei', 'overturning axis at')} x = ${nf(xa, m3)} m` : `, ${L('dort liegt die Kippachse', 'where the overturning axis lies')}`}.`;
  return svgRoot(W, Math.max(yk - 4, lab.bottom + 3), body + axisSvg + lab.svg + over, aria);
}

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
  // Erdwiderstand höchstens der Schub von hinten (Entscheid 26.12.2026): Anteil f_ph mit den Stellen des Lösungswegs statt 0.7
  const gPassive = t.passive && t.passive.limited ? fixed(t.gammaPassive, Math.max(3, dd + 2)) : '';
  const fullPassive = Number.isInteger(t.gammaPassive) ? fixed(t.gammaPassive, 1) : plain(t.gammaPassive); // „1.0“ wie dort, wenn er kippt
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
  // anhebender Erddruck (Entscheid 28.12.2026): Pfeil nach oben an seiner Lage x_av, in der Rechnung M_av,d. Er kommt vor den
  // Gewichten: „G_Mauer“ weicht ihm sonst nicht aus
  const lift = t.lift && t.lift.design > EPS ? t.lift : null;
  // Eigene Gruppe: Die Zeile „M_av,d“ hebt nur diesen Pfeil hervor, die Summe M_dst auch ihn
  const liftSvg = lift && eavPlaced(wall) ? grab(lab, () => eavArrow(lab, wall, shape, F, { size, name: L(...eavName(wall.vertical)), color: P.active })) : '';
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
  // neben dem Pfeil E_av ist rechts kein Platz: Der Name rückt nach links aus der Mauer heraus
  const besideLift = (x, y) => (lift ? [8, 13, 18, 23, 28, 33, 38, 44].map((o) => ({ x: x - o, y: y + 12, anchor: 'end' })) : []);
  weights.forEach((w) => {
    const color = turnColor(w.r.M);
    const x = F.X(w.x);
    const y = F.Y(w.y);
    lab.block(x - 3, y - 2, x + 3, y + 26);
    sideOf(w.r.M).svg += grab(lab, () => {
      lab.put([{ x: x + 5, y: y + 12 }, { x: x - 5, y: y + 12, anchor: 'end' }, { x: x + 5, y: y + 1 }, { x: x - 5, y: y + 1, anchor: 'end' }, { x, y: y - 4, anchor: 'middle' }, ...besideLift(x, y)], w.name, { size, color, weight: 600 })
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
      lab.put([{ x: x2 - 28, y: y + 3, anchor: 'end' }, { x: x2 - 2, y: y - 5, anchor: 'end' }, { x: x2 - 2, y: y + size + 3, anchor: 'end' }], `E_ph × ${gPassive ? 'f_ph' : fullPassive}`, { size: size - 1, color: P.passive, weight: 600 });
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
  // Faktoren mit ihren eigenen Stellen (0.955, nicht „0.96“; Prüfrunde 26-12, A36R)
  const term = (f, v2) => `${plain(f)} · ${nf(v2, dd)}`;
  const stabParts = [term(t.gammaStab, num(t.stabRaw))];
  const pShown = gPassive || fullPassive;
  // mit Schubnocke zählt ΣM_p vorzeichenrichtig, auch negativ (Entscheid vom 21.12.2026; vorher fehlte es dann, A33R)
  if (num(t.passiveRaw) > EPS || (t.passiveSigned && num(t.passiveRaw) < -EPS)) stabParts.push(`${pShown} · ${num(t.passiveRaw) < 0 ? `(${nf(t.passiveRaw, dd)})` : nf(t.passiveRaw, dd)}`);
  const driveParts = [];
  if (num(t.earthNetRaw) > EPS) driveParts.push(term(t.gammaE, t.earthNetRaw));
  if (num(t.surchargeNetRaw) > EPS) driveParts.push(term(t.gammaQ, t.surchargeNetRaw));
  if (num(t.waterNetRaw) > EPS) driveParts.push(term(t.gammaW, t.waterNetRaw));
  if (lift) driveParts.push(nf(lift.design, dd)); // M_av,d
  // gerundete Teile ergeben die gerundete Summe nicht immer genau: dann „≈“ wie im Lösungsweg (A34R), gerechnet mit den
  // gezeigten Zahlen, auch beim Faktor
  const relOf = (pairs, total) => (fixed(pairs.reduce((s2, [f, x]) => s2 + Number(plain(num(f))) * Number(fixed(num(x), dd)), 0), dd) === fixed(num(total), dd) ? '=' : '≈');
  const stabRel = relOf([[t.gammaStab, t.stabRaw], ...(stabParts.length > 1 ? [[Number(pShown), t.passiveRaw]] : [])], t.MstabDesign);
  const driveRel = relOf([[t.gammaE, num(t.earthNetRaw) > EPS ? t.earthNetRaw : 0], [t.gammaQ, num(t.surchargeNetRaw) > EPS ? t.surchargeNetRaw : 0], [t.gammaW, num(t.waterNetRaw) > EPS ? t.waterNetRaw : 0], [1, lift ? lift.design : 0]], t.MdriveDesign);
  // Passt die Reihe nicht ins Bild (schmales Handy, Faktor mit vielen Stellen), steht ihr letzter Teil auf einer zweiten
  // Zeile und das Urteil darunter entsprechend tiefer
  let second = 0;
  const detailRow = (side, spot, rel, parts, color) => {
    const dl = detailLabels(W, track, lab);
    const opts = { size: size - 1.5, color };
    side.det = grab(dl, () => {
      if (dl.put([spot], `${rel} ${parts.join(' + ')}`, opts) || parts.length < 2) return;
      if (dl.stack([spot], [`${rel} ${parts.slice(0, -1).join(' + ')}`, `+ ${parts[parts.length - 1]}`], opts)) second = readable(opts.size) + 2;
    });
  };
  detailRow(hold, { x: W - 4, y: yM + 26, anchor: 'end' }, stabRel, stabParts, P.passive);
  if (driveParts.length) detailRow(tip, { x: 4, y: yM + 26, anchor: 'start' }, driveRel, driveParts, P.active);
  // Kippachse
  const yAxis = Math.max(yb, F.yLow) + 15;
  const axisSvg = grab(lab, () => axisWithLabel(lab, F, xa, yAxis, L('Kippachse', 'overturning axis'), size - 1));
  // Urteil
  const yF = yM + 46 + second;
  const okColor = t.ok ? P.passive : P.active;
  const sText = t.noDrive || !fin(t.S) ? `F_K = ∞ ≥ ${ang(num(t.required, 1))} ✓`
    // M_stb,d ≤ 0: kein Quotient, F_K = 0 wie im Lösungsweg (Prüfrunde 26-12, A33O)
    : t.noStab ? `M_stb,d = ${nf(t.MstabDesign, dd)} ≤ 0 ⇒ F_K = ${nf(0, 2)} < ${nf(num(t.required, 1), 1)} ✗`
    : `F_K = ${nf(t.MstabDesign, dd)} / ${nf(t.MdriveDesign, dd)} = ${nf(t.S, 2)} ${t.ok ? '≥' : '<'} ${nf(num(t.required, 1), 1)} ${t.ok ? '✓' : '✗'}`;
  const wS = richWidth(sText, readable(size), 700) + 16;
  const verdict = `<rect x="${r1(W / 2 - wS / 2)}" y="${r1(yF - 12)}" width="${r1(wS)}" height="18" rx="5" fill="${okColor}" fill-opacity="0.1" stroke="${okColor}" stroke-width="1.1"/>`
    + txt(W / 2, yF + 1, sText, { size: readable(size), color: okColor, anchor: 'middle', weight: 700, halo: false });
  const out = body + axisSvg + lab.svg + skG('M_stb', hold.svg) + skG('M_dst', tip.svg) + skG('M_dst E_av', liftSvg) + skD('M_stb', hold.det) + skD('M_dst', tip.det) + skG('F_K', verdict);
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
  // ebene Sohle ebenso: Zum Widerstand R_d daneben gehört der Bemessungswert N_d, nicht N
  const vdShown = fin(s.Nd);
  // anhebender Erddruck: Auf die Fuge drückt, was von der Eigenlast bleibt – V′_d = V_d − E_av,d bzw. N′ (Entscheid 28.12.2026)
  const lift = s.lift && s.lift.design > EPS && fin(s.Nred) ? s.lift : null;
  const vSym = lift ? (incl ? 'V′_d' : 'N′') : `${incl ? 'V' : 'N'}${vdShown ? '_d' : ''}`;
  const vValue = lift ? (incl ? s.Nred : s.Nnormal) : vdShown ? s.Nd : s.N;
  const vColor = incl ? P.ink : P.result;
  top += skG(incl ? 'V' : 'N', grab(lab, () => { // Id wie in der Rechnung (V), auch wenn der Text V_d zeigt
    const text = `${vSym} = ${nf(vValue, dd)}`;
    lab.block(px - 0.6, yn - 72, px + 0.6, yn - 20); // die Ebene lief sonst durch die letzte Ziffer
    lab.put([...[32, 46].flatMap((dy) => [{ x: xn + 4, y: yn - dy }, { x: xn - 4, y: yn - dy, anchor: 'end' }]), { x: xn - 2, y: yn - 56 }, { x: xn - 2, y: yn - 64 }, { x: px - 4, y: yn - 44, anchor: 'end' }, { x: px - 4, y: yn - 52, anchor: 'end' }, { x: px - 4, y: yn - 60, anchor: 'end' }], text, { size, color: vColor, weight: 700 })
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
    ? `${L('Skizze zum Gleiten in der geneigten Sohlfuge', 'Sketch for sliding in the inclined base')} (α_s = ${ang(shape.soleAngle)}°): ${L('lotrechte Last', 'vertical load')} ${lift ? `V′_d = V_d − E_av,d = ${nf(s.Nred, dd)}` : vdShown ? `V_d = γ_G,stb · V = ${nf(s.Nd, dd)}` : `V = ${nf(s.N, dd)}`} kN/m, ${L('Schub', 'thrust')} H_d = ${nf(s.Hd, dd)} kN/m${where}`
      + `${EPass > EPS ? `, E_ph = ${nf(EPass, dd)} kN/m` : ''}; ${L('zerlegt in der Fuge', 'resolved in the joint')}: N′ = ${nf(s.Nnormal, dd)} kN/m ${L('senkrecht zur Fuge', 'normal to the joint')}, T_d = ${nf(s.Td, dd)} kN/m ${L('in der Fuge', 'along the joint')}; R_d = ${nf(s.numerator, dd)} kN/m${s.cohesionUsed ? '' : ` ${L('(nur Reibung)', '(friction only)')}`}; ${sText.replace(/_/g, '')}.`
    : `${L('Skizze zum Gleiten', 'Sketch for sliding')}: ${L('Die Normalkraft drückt auf die Sohlfuge, der Widerstand in der Sohle hält gegen den Schub', 'the normal force presses on the base, the resistance in the base holds against the thrust')}; ${lift ? `N′ = ${nf(s.Nnormal, dd)}` : `N = ${nf(s.N, dd)}`} kN/m, R_d = ${nf(s.numerator, dd)} kN/m${s.cohesionUsed ? '' : ` ${L('(nur Reibung)', '(friction only)')}`}, `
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
  // Resultierende U in x_U unter dem Druckbild, zur Sohle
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
    // Lage x_U (geneigte Sohle x′_U): Masslinie entlang der Sohle ab der Spornspitze, unter dem Pfeil
    const gap = depthU + 34;
    const [sx, sy] = off(0, 0, gap);
    const [ex, ey] = off(xU, 0, gap);
    let dim = '';
    if (Math.hypot(ex - sx, ey - sy) > 6) {
      const tick = (x, y) => ln(x - 3 * cosS - 3 * sinS, y - 3 * sinS + 3 * cosS, x + 3 * cosS + 3 * sinS, y + 3 * sinS - 3 * cosS, P.water, { w: 1 });
      dim = ln(sx, sy, ex, ey, P.water, { w: 0.8 }) + tick(sx, sy) + tick(ex, ey);
      lab.block(Math.min(sx, ex), Math.min(sy, ey) - 2, Math.max(sx, ex), Math.max(sy, ey) + 2);
      lab.put([{ x: (sx + ex) / 2, y: (sy + ey) / 2 + size + 3, anchor: 'middle' }, { x: ex + 6, y: ey + 3 }, { x: sx - 6, y: sy + 3, anchor: 'end' }], `${sinS ? 'x′_U' : 'x_U'} = ${nf(u.s, m3)}`, { size: size - 0.5, color: P.water, weight: 600 });
    }
    return diagram + arrows + arrow(ua, ub, uc, ue, P.water, { w: 2, head: 7 }) + dim;
  }));
  const yEnd = Math.max(lab.bottom + 4, off(xU, 0, depthU + 44)[1]);
  const aria = `${L('Skizze zum Wasserdruck auf die Sohle', 'Sketch of the water pressure on the base')}: `
    + `${L('Das Grundwasser drückt von unten senkrecht auf die Sohle, linear von der Spornspitze bis zur Ferse', 'the groundwater presses on the base from below, normal to it, linearly from the toe tip to the heel')}`
    + `${u.key ? L(', unter der Schubnocke um γ_w·t_N mehr', ', below the shear key by γ_w·t_N more') : ''}; u_Sp = ${nf(u.uToe, dd)} kN/m², u_F = ${nf(u.uHeel, dd)} kN/m²; `
    + `${L('Resultierende', 'resultant')} U = ${nf(u.U, dd)} kN/m ${L('bei', 'at')} ${sinS ? 'x′_U' : 'x_U'} = ${nf(u.s, m3)} m.`;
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
    lab.put([{ x: pS[0] - 5, y: pS[1] - 4, anchor: 'end' }, { x: pS[0] - 5, y: pS[1] + size, anchor: 'end' }], 'Sp', { size, color: P.active, weight: 700 });
    lab.put([{ x: pK[0] + 5, y: pK[1] + size }, { x: pK[0] - 5, y: pK[1] + size, anchor: 'end' }, { x: pK[0], y: pK[1] + size + 4, anchor: 'middle' }], 'K', { size, color: P.active, weight: 700 });
    const text = `H_d = ${nf(k.Hd, dd)}`;
    lab.put([{ x: x1, y: yh - 6, anchor: 'end' }, { x: x1, y: yh + size + 3, anchor: 'end' }, { x: px + 5, y: yh - 6 }, { x: px + 5, y: yh + size + 3 }], text, { size, color: P.active, weight: 700 })
      || lab.put([{ x: px + 5, y: yh - 6 }], text, { size, color: P.active, weight: 700, force: true });
    out += arrow(x1, yh, px + 1, yh, P.active, { w: 1.8, head: 7 });
    // schematische Fuge mit ψ
    out += ln(xA, yA, xB, yB, P.active, { w: 2.2, dash: '5 2.5' }) + ln(xA, yA, xA + 48, yA, P.muted, { w: 0.8, dash: '3 2' });
    const arc = arcSvg(xA, yA, 34, [1, 0], [Math.cos(psi), Math.sin(psi)], P.active, { w: 1.1 });
    out += arc.svg;
    lab.put([{ x: xA - 3, y: yA - 6, anchor: 'end' }, { x: xA - 6, y: yA + 3, anchor: 'end' }], 'Sp', { size: size - 0.5, color: P.active, weight: 700 });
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
  const aria = `${L('Skizze zum Gleiten in der tieferen Fuge unter der Schubnocke', 'Sketch for sliding along the deeper sliding surface below the shear key')}: `
    + `${L('Fuge von der Spornspitze Sp zur Unterkante der Nocke K, der Bodenkeil dazwischen geht mit der Mauer', 'joint from the toe tip Sp to the underside of the key K, the soil wedge in between moves with the wall')} (ψ = ${ang(k.psi)}°); `
    + `H_d = ${nf(k.Hd, dd)} kN/m; ${L('zerlegt in der Fuge', 'resolved in the joint')}: N′ = ${nf(k.N, dd)} kN/m, T_d = ${nf(k.Td, dd)} kN/m, R_d = ${nf(k.Rd, dd)} kN/m; ${sText.replace(/_/g, '')}.`;
  return svgRoot(W, Math.max(yF + 12, lab.bottom + 3), body + lab.svg + over + verdict, aria);
}

// ---------------------------------------------------------------- Waagrechte Gleitfuge auf der Höhe der Nocken- bzw. Fersenunterkante

// Die Fuge zwischen den lotrechten Ebenen durch Spornspitze und Fersenende, darüber der mitgenommene Boden (getönt); V_d bzw.
// N′ drückt auf die Fuge, H_d schiebt auf der Ebene des Erddrucks, 0.7 · E_ph und R_d halten (Entscheid 26.12.2026)
function levelSlidingSketch(d) {
  const wall = d.wall;
  const k = wall.sliding && wall.sliding.level;
  if (!k || !fin(k.dz) || !(k.dz > 0) || !fin(k.Rd) || !fin(k.Td) || !fin(k.N)) return '';
  const dd = fin(d.decimals) ? d.decimals : 2;
  const shape = wallShape(wall, d.model);
  const W = viewWidth(SKETCH_WIDTH);
  const size = 9.5;
  const F = wallFrame({ ...shape, low: -k.dz }, W, { left: 70, right: 90, top: 18, bottom: 40 }, 150);
  const lab = new Labels(W);
  let body = wallBase(shape, F, { soilOp: 0.5, ground: 16 });
  blockWall(lab, shape, F);
  body += planeLine(shape, F, lab, size);
  const [xa, xb, yF, yb] = [F.X(0), F.X(shape.b), F.Y(-k.dz), F.yb];
  // Höhe der Resultierenden über der Fuge aus den Anteilen bis zur Fuge
  const list = Array.isArray(k.pressures) ? k.pressures : [];
  const height = (test) => {
    const part = list.filter((p) => p && fin(p.F) && fin(p.z) && test(p));
    const sum = part.reduce((s, p) => s + p.F, 0);
    return sum > EPS ? k.depth - part.reduce((s, p) => s + p.F * p.z, 0) / sum : null;
  };
  const px = F.X(planeX(wall));
  const x1 = Math.max(px, F.X(F.xMax)) + 44;
  const hDrive = height((p) => !p.resisting);
  const yh = F.Y((hDrive === null ? k.depth / 3 : hDrive) - k.dz);
  const hPass = k.EPass > EPS ? height((p) => p.side === 'passive') : null;
  const yp = hPass === null ? 0 : F.Y(hPass - k.dz);
  const yr = yF + 9;
  const xn = F.X(shape.b * 0.62);
  lab.block(px, yh - 4, x1, yh + 4);
  if (shape.gw !== null && shape.gw > 1e-6) lab.block(F.X(F.xMax) - 14, F.Y(shape.gw) - 7, F.X(F.xMax), F.Y(shape.gw) + 5); // ▽ des Wasserspiegels (wallBase)
  if (hPass !== null) lab.block(xa - 30, yp - 3, xa, yp + 3);
  lab.block(xa, yF - 2, xb, yF + 2);
  lab.block(xa + (xb - xa) * 0.25, yr - 3, xa + (xb - xa) * 0.75, yr + 3);
  lab.block(xn - 2, yF - 40, xn + 2, yF);
  const over = skG('level', grab(lab, () => {
    let out = (k.block && Array.isArray(k.block.faces) ? k.block.faces : []).filter((f) => Array.isArray(f.points) && f.points.length >= 3)
      .map((f) => pg(f.points.map((p) => [F.X(p.x), F.Y(p.y)]), { fill: HL(), op: 0.16, stroke: HL(), w: 0.8, dash: '2 2' })).join('');
    // lotrechte Ebenen von der Sohle bis zur Fuge, dann die Fuge
    out += ln(xa, yb, xa, yF, P.muted, { w: 0.9, dash: '3 2' }) + ln(xb, F.Y(shape.soleY(shape.b)), xb, yF, P.muted, { w: 0.9, dash: '3 2' });
    out += ln(xa, yF, xb, yF, P.active, { w: 2.2, dash: '5 2.5' }) + dot(xa, yF, P.active, 2.2) + dot(xb, yF, P.active, 2.2);
    const nText = `${k.U > 0 || k.Nred < 0 ? 'N′' : k.lift && k.lift.design > EPS ? 'V′_d' : 'V_d'} = ${nf(k.N, dd)}`;
    // über dem Pfeil: So kreuzt die Beschriftung die Ebene des Erddrucks nicht
    lab.put([{ x: xn, y: yF - 44, anchor: 'middle' }, { x: xn + 4, y: yF - 32 }, { x: xn - 4, y: yF - 32, anchor: 'end' }], nText, { size, color: P.result, weight: 700 })
      || lab.put([{ x: xn, y: yF - 44, anchor: 'middle' }], nText, { size, color: P.result, weight: 700, force: true });
    out += arrow(xn, yF - 40, xn, yF - 1, P.result, { w: 1.8, head: 7 });
    const hText = `H_d = ${nf(k.Td, dd)}`;
    lab.put([{ x: x1, y: yh - 6, anchor: 'end' }, { x: x1, y: yh + size + 3, anchor: 'end' }, { x: px + 5, y: yh - 6 }, { x: px + 5, y: yh + size + 3 }], hText, { size, color: P.active, weight: 700 })
      || lab.put([{ x: px + 5, y: yh - 6 }], hText, { size, color: P.active, weight: 700, force: true });
    out += arrow(x1, yh, px + 1, yh, P.active, { w: 1.8, head: 7 });
    if (hPass !== null) {
      lab.put([{ x: xa - 32, y: yp + 3, anchor: 'end' }, { x: xa - 3, y: yp - 6, anchor: 'end' }, { x: xa - 3, y: yp + size + 3, anchor: 'end' }], `E_{ph,UK} × ${ang(k.EPassFactor)}`, { size: size - 0.5, color: P.passive, weight: 600 });
      out += arrow(xa - 30, yp, xa - 1, yp, P.passive, { w: 1.6, head: 6 });
    }
    const rText = `R_d = ${nf(k.Rd, dd)}`;
    lab.put([{ x: (xa + xb) / 2, y: yr + size + 4, anchor: 'middle' }, { x: xb + 4, y: yr + 4 }], rText, { size, color: P.passive, weight: 700 });
    out += arrow(xa + (xb - xa) * 0.25, yr, xa + (xb - xa) * 0.75, yr, P.passive, { w: 2, head: 6 });
    const zText = `z_UK = ${nf(k.depth, Math.max(3, dd))} m`;
    lab.put([{ x: xb + 5, y: yF + 3 }, { x: xb + 5, y: yF + size + 3 }, { x: xa - 5, y: yF + size + 3, anchor: 'end' }], zText, { size: size - 0.5, color: P.active, weight: 600 })
      || lab.put([{ x: xb + 5, y: yF + 3 }], zText, { size: size - 0.5, color: P.active, weight: 600, force: true });
    return out;
  }));
  // Urteil der waagrechten Fuge
  const yV = Math.max(lab.bottom + 18, yr + 32);
  const okColor = k.ok ? P.passive : P.active;
  const req = nf(num(k.required, 1), 1);
  const sText = k.trivial || !fin(k.F) ? `F_G,UK = ∞ ≥ ${req} ✓` : `F_G,UK = R_d / H_d = ${nf(k.F, 2)} ${k.ok ? '≥' : '<'} ${req} ${k.ok ? '✓' : '✗'}`;
  const wS = richWidth(sText, readable(size), 700) + 16;
  const verdict = skG('F_G', `<rect x="${r1(W / 2 - wS / 2)}" y="${r1(yV - 12)}" width="${r1(wS)}" height="18" rx="5" fill="${okColor}" fill-opacity="0.1" stroke="${okColor}" stroke-width="1.1"/>`
    + txt(W / 2, yV + 1, sText, { size: readable(size), color: okColor, anchor: 'middle', weight: 700, halo: false }));
  const aria = `${k.atHeel ? L('Skizze zum Gleiten in der waagrechten Fuge auf der Höhe der Fersenunterkante', 'Sketch for sliding along the horizontal surface at the level of the heel underside') : L('Skizze zum Gleiten in der waagrechten Fuge auf der Höhe der Nockenunterkante', 'Sketch for sliding along the horizontal surface at the level of the key underside')} (z_UK = ${nf(k.depth, Math.max(3, dd))} m): `
    + `${L('Der Boden zwischen Sohle und Fuge geht mit der Mauer', 'the soil between the base and the joint moves with the wall')}; ${k.U > 0 || k.Nred < 0 ? 'N′' : k.lift && k.lift.design > EPS ? 'V′_d' : 'V_d'} = ${nf(k.N, dd)} kN/m, H_d = ${nf(k.Td, dd)} kN/m${hPass !== null ? `, E_ph,UK = ${nf(k.EPass, dd)} kN/m` : ''}, R_d = ${nf(k.Rd, dd)} kN/m; ${sText.replace(/_/g, '')}.`;
  return svgRoot(W, Math.max(yV + 12, lab.bottom + 3), body + lab.svg + over + verdict, aria);
}

// ---------------------------------------------------------------- 8 Sohldruck

// Geneigte Sohle: Sohldruck und Setzung zeigen den Schnitt um α_s gedreht, die Sohle liegt waagrecht im Bild und ist
// b′ = b / cos α_s lang (so stehen σ, x′_R und e in ihrer wahren Richtung). Ohne Neigung: der Schnitt, wie er ist.
function soleView(shape, sp) {
  const incl = Boolean(sp && sp.inclined) && shape.drop > 0 && fin(sp.b);
  const c = incl ? Math.cos(shape.soleAngle * DEG) : 1;
  const s = incl ? Math.sin(shape.soleAngle * DEG) : 0;
  const rot = ([x, y]) => (incl ? [x * c - y * s, x * s + y * c] : [x, y]);
  return { incl, c, s, b: incl ? sp.b : shape.b, footing: shape.footing.map(rot), wall: shape.wall.map(rot), N: incl ? 'N′_S' : 'N_S', bSym: incl ? 'b′' : 'b', xSym: incl ? 'x′_R' : 'x_R' };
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
  // Welcher Fall gezeichnet ist (veränderliche Auflast), oben in der Ecke, die der Pfeil N nicht braucht
  const eavText = d.eav ? L(...eavName(d.wall && d.wall.vertical)).replace(/_(.+)$/, '_{$1}') : ''; // geklammert: Das Komma dahinter gehört nicht zum Index
  const caseText = [eavText ? `${L('mit', 'with')} ${eavText}` : '', d.caseQ === 'withQ' ? L('mit q', 'with q') : d.caseQ === 'withoutQ' ? L('ohne q', 'without q') : ''].filter(Boolean).join(', ');
  if (caseText) {
    const [near, far] = xn <= xm ? [{ x: W - 5, y: 11, anchor: 'end' }, { x: 5, y: 11 }] : [{ x: 5, y: 11 }, { x: W - 5, y: 11, anchor: 'end' }];
    lab.put([near, far], caseText, { size, color: P.muted, weight: 700 });
  }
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
      // sehr kleine Ausmitte: Pfeile von aussen, die Striche der Masslinie lagen sonst aufeinander
      const small = Math.abs(xn - xm) < 12;
      const reach = small ? 11 : 3;
      lab.block(Math.min(xm, xn) - reach, ye - 2, Math.max(xm, xn) + reach, ye + 2);
      const outer = xn <= xm ? { x: xm + reach + 3, y: ye + 3.4, anchor: 'start' } : { x: xm - reach - 3, y: ye + 3.4, anchor: 'end' };
      lab.put([...(small ? [] : [{ x: (xm + xn) / 2, y: ye - 5, anchor: 'middle' }]), outer, { x: (xm + xn) / 2, y: ye + size + 3, anchor: 'middle' }], text, { size, color: P.active, weight: 700 });
      if (small) return arrow(Math.min(xm, xn) - 11, ye, Math.min(xm, xn), ye, P.active, { w: 1, head: 4 }) + arrow(Math.max(xm, xn) + 11, ye, Math.max(xm, xn), ye, P.active, { w: 1, head: 4 });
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
        lab.put([{ x: (g1 + g2) / 2, y: yb + size + 6, anchor: 'middle' }, { x: g2, y: yb + size + 6, anchor: maxLeft ? 'end' : 'start' }], L('Fuge klafft', 'joint opens'), { size, color: P.active, weight: 700 });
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
    // a_R – a_R – a_R: N_S greift im Schwerpunkt des Druckdreiecks an, die gedrückte Breite ist 3·a_R
    const y = yk;
    const p0 = maxLeft ? 0 : b;
    const sgn = maxLeft ? 1 : -1;
    const xs = [0, 1, 2, 3].map((i) => X(clamp(p0 + sgn * i * sp.a, 0, b)));
    over += skG('a', grab(lab, () => {
      lab.block(Math.min(...xs) - 3, y - 2, Math.max(...xs) + 3, y + 2);
      dimHLabel(lab, xs[0], xs[1], y, `a_R = ${nf(sp.a, m3)}`, { color: P.result, size: size - 0.5, below: true });
      [[xs[1], xs[2]], [xs[2], xs[3]]].forEach(([u, w]) => { if (Math.abs(w - u) > 12) lab.put([{ x: (u + w) / 2, y: y + size + 1, anchor: 'middle' }], 'a_R', { size: size - 1, color: P.result }); });
      return dimLine(Math.min(...xs) - 3, y, Math.max(...xs) + 3, y, { color: P.result }) + xs.map((x) => dimSlash(x, y, false, { k: 0.62, color: P.result })).join('')
        + extLine(xn, yb + 2, xn, y + 3);
    }));
    yk += 21;
    rowDim('b_Druck', maxLeft ? X(0) : X(b - bc), maxLeft ? X(bc) : X(b), `b_{${L('Druck', 'contact')}} = 3·a_R = ${nf(bc, m3)}`, P.result, null);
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
    ? `${L('Skizze zum Sohldruck', 'Sketch for the base pressure')}${caseText ? ` ${caseText.replace(/[_{}]/g, '')}` : ''}${turned}: ${view.N} = ${nf(sp.N, dd)} kN/m, ${view.xSym.replace('_', '')} = ${nf(sp.xR, m3)} m, e = ${nf(e, m3)} m, ${view.bSym}/6 = ${nf(b / 6, m3)} m, σ_max = ${nf(sp.sigmaMax, dd)} kN/m², σ_min = ${nf(num(sp.sigmaMin), dd)} kN/m²`
      + `${sp.gaping ? `${L(', klaffende Fuge', ', open joint')}${fin(sp.a) ? `: a_R = ${nf(sp.a, m3)} m, b_${L('Druck', 'contact')} = 3·a_R = ${nf(bc, m3)} m` : ''}` : `${fin(sp.sigmaMean) ? `, σ_m = ${nf(sp.sigmaMean, dd)} kN/m²` : ''}`}.`
    : `${L('Skizze zum Sohldruck', 'Sketch for the base pressure')}${caseText ? ` ${caseText.replace(/[_{}]/g, '')}` : ''}: N = ${nf(sp.N, dd)} kN/m ${L('liegt ausserhalb der Sohle', 'lies outside the base')}, e = ${nf(e, m3)} m, b = ${nf(b, Math.max(2, dd))} m.`;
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

// Masslinie unter dem Bild von x1 nach x2 (px) mit Hilfslinie vom Punkt from und Beschriftung. axisX: Die Linie der Kippachse
// geht durch die Zeile; die Zahl weicht ihr aus, solange es einen Platz gibt. lab.rowBottom: so tief reicht die Zeile
function dimRow(lab, x1, x2, y, from, text, color, size, axisX = null) {
  let out = dimH(x1, x2, y, { color, ext: from });
  // die Hilfslinien frei halten: Ist die Zahl breiter als das Mass, steht sie unter der Masslinie statt auf ihnen
  for (const [px, py] of from || []) lab.block(px - 0.6, Math.min(py, y), px + 0.6, y);
  lab.block(Math.min(x1, x2) - 3, y - 2, Math.max(x1, x2) + 3, y + 2);
  if (Math.abs(x2 - x1) < 0.5) out = '';
  const soft = lab.soft;
  if (axisX !== null) lab.soft = [...(soft || []), { x1: axisX - 1, x2: axisX + 1, y1: y - 24, y2: y + 30 }];
  const spot = dimHLabel(lab, x1, x2, y, text, { color, size });
  lab.soft = soft;
  lab.rowBottom = spot ? Math.max(y + 2, spot.box.y2) : y + 2;
  return out;
}
// nächste Zeile (Masslinie, Name der Kippachse) unter einer Masslinie: nicht auf deren Zahl
const nextRow = (lab, y, step, room) => Math.max(y + step, lab.rowBottom + room);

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
    let out = dimRow(lab, F.X(0), pT[0], y, [[F.X(0), F.yb + 2], [pT[0], tipY + 2]], `x_{${name}} = ${nf(T.xs, m3)}`, P.result, size, F.X(xa));
    if (Math.abs(xa) > EPS) {
      y = nextRow(lab, y, 15, 5);
      out += dimRow(lab, F.X(xa), pT[0], y, [[F.X(xa), F.ya + 4]], `a_{${name}} = ${nf(Math.abs(lever), m3)}`, turnColor(lever), size, F.X(xa));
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
  const yText = nextRow(lab, y, 22, size + 2);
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
  // rechts der Kippachse nur, wenn dort auch die Zahl eines Masses nicht steht (sie rückt unter die Masslinie, wenn sie breiter ist)
  const besideY = axisBox.y2 - 0.3 * keySize;
  const besideFree = axisBox.x2 + 8 <= keyX && !lab.boxes.some((b) => b !== axisBox && b.x2 > axisBox.x2 + 4 && b.x1 < axisBox.x2 + 12 + keyWidth && b.y2 > besideY - keySize - 2 && b.y1 < besideY + 0.3 * keySize + 2);
  const keySpot = besideFree ? { x: axisBox.x2 + 8, y: besideY } : { x: Math.max(5, Math.min(F.X(xa) - 6, keyX)), y: axisBox.y2 + keySize + 3 };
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
    let out = dimRow(lab, F.X(0), pT[0], y, [[F.X(0), F.yb + 2], [pT[0], tipY + 2]], `x_{${name}} = ${nf(tot.xs, m3)}`, P.result, size, F.X(xa));
    if (Math.abs(xa) > EPS) {
      y = nextRow(lab, y, 15, 5);
      out += dimRow(lab, F.X(xa), pT[0], y, [[F.X(xa), F.ya + 4]], `a_{${name}} = ${nf(Math.abs(lever), m3)}`, turnColor(lever), size, F.X(xa));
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
  const yText = nextRow(lab, y, 22, size + 2);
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

const wallData = (data) => !!(data && wallUsable(data.wall));

// Gleiten: H_d enthält den Erdwiderstand schon (− 0.7 · E_ph). Ohne diesen Satz las man den Pfeil E_ph als zweite Kraft
// (nur, wo das Bild H_d zeigt: ohne treibende Kraft im Nachweis steht dort H_dst)
const slidingNote = (s, Td) => [
  s && num(s.EPass) > EPS && fin(s.gammaEInf) && (s.inclined || (fin(s.denominator) && !s.trivial)) ? L(`in H_d ist ${ang(s.gammaEInf)} · E_ph schon abgezogen`, `${ang(s.gammaEInf)} · E_ph is already deducted in H_d`) : '',
  fin(Td) && Td <= 0 ? L('T_d ist negativ: Die Kraft wirkt gegen den gestrichelten Pfeil, die Mauer gleitet nicht', 'T_d is negative: the force acts against the dashed arrow, the wall does not slide') : '',
].filter(Boolean).join('; ');
SKETCH_NOTES.sliding = (data) => { const s = data && data.wall ? data.wall.sliding : null; return slidingNote(s, s && s.inclined ? s.Td : NaN); };
SKETCH_UNITS.upliftEav = ['len', 'force']; // E_av ist eine Kraft, x_av eine Länge
SKETCH_UNITS.levelSliding = ['force']; // z_UK trägt sein m selbst; N′ zählte sonst nicht als Kraft
SKETCH_NOTES.levelSliding = (data) => { const k = data && data.wall && data.wall.sliding ? data.wall.sliding.level : null; return k && k.EPass > EPS ? L(`in H_d ist der Erdwiderstand (× ${ang(k.EPassFactor)}) schon abgezogen`, `the passive resistance (× ${ang(k.EPassFactor)}) is already deducted in H_d`) : ''; };
SKETCH_NOTES.deepSliding = (data) => { const s = data && data.wall ? data.wall.sliding : null; return s && s.deep ? slidingNote(null, s.deep.Td) : ''; };
registerSketches({
  dimensions: (data) => (wallData(data) ? dimensionsSketch(data) : ''),
  bodies: (data) => (wallData(data) && data.wall.bodies ? bodiesSketch(data) : ''),
  weight: (data) => (wallData(data) && data.wall.bodies ? weightSketch(data) : ''),
  soilLoad: (data) => (wallData(data) && data.wall.earthLoads ? soilLoadSketch(data) : ''),
  surcharge: (data) => (wallData(data) && data.wall.surcharge ? surchargeSketch(data) : ''),
  moments: (data) => (wallData(data) && data.wall.moments ? momentsSketch(data) : ''),
  settlement: (data) => (wallData(data) && data.wall.settlement ? settlementSketch(data) : ''),
  tipping: (data) => (wallData(data) && data.wall.bodies && data.wall.axis ? tippingSketch(data) : ''),
  upliftEav: (data) => (wallData(data) && data.wall.vertical ? upliftEavSketch(data) : ''),
  sliding: (data) => (wallData(data) && data.wall.sliding ? slidingSketch(data) : ''),
  deepSliding: (data) => (wallData(data) && data.wall.sliding && data.wall.sliding.deep ? deepSlidingSketch(data) : ''),
  levelSliding: (data) => (wallData(data) && data.wall.sliding && data.wall.sliding.level ? levelSlidingSketch(data) : ''),
  uplift: (data) => (wallData(data) && data.wall.uplift ? upliftSketch(data) : ''),
  base: (data) => (wallData(data) && data.wall.soilPressure ? baseSketch(data) : ''),
});
