// Böschung: Standsicherheit einer einfachen Böschung mit drei Verfahren in einer Rechnung –
//   1. unendlich lange Reibungsböschung (Überschlag),
//   2. Starrkörperverfahren (ebene Gleitfuge durch den Böschungsfuss, Neigung θ gesucht),
//   3. Lamellenverfahren nach Bishop (vereinfacht) mit Suche des massgebenden Gleitkreises (massgebend).
// Ohne DOM, in Node testbar. Schema (verbindlich): docs/web/schema-boeschung.md.
//
// Vorbild für Bishop ist die Desktop-App (GesamtstabilitaetBerechnung.xojo_code): Lamellengrenzen, Simpson-Gewichte
// über die Lamelle (VertikaleGewichte/BodenWichteZwischen), BerechneGleitkoerper, BishopWiderstand, gedämpfte
// Fixpunktiteration, KreisGelaendeSchnitte, GleitbogenLiegtUnterGelaende, IstBessererKandidat.
// Abweichung von der Desktop-App: Die Schicht an der Lamellenbasis wird in der Mitte bestimmt; die Ränder der Basis
// müssen mit einer kleinen Toleranz in derselben Schicht liegen. Die Desktop-App prüft die Ränder an einem um 1e−7 m
// angehobenen Punkt und verwirft dadurch Kreise, die eine Schichtgrenze flacher als 45° schneiden.
//
// Koordinaten: x [m] nach rechts, y [m] nach oben. Böschungskante (0, H), Böschungsfuss (−L, 0), L = H / tan β;
// die Krone liegt rechts, das Vorland links. Der Gleitkörper bewegt sich nach links: sin α = (x_M − x_c) / R
// (rechts vom Mittelpunkt treibt die Lamelle). Gelände als Polygonzug von links nach rechts.
//
// Der Kern (analyseCircle, circleSafety, searchCircle) rechnet mit einem beliebigen Gelände-Polygon, waagrechten
// Schichten, einer allgemeinen Wasserlinie (geo.water.line) und einer Streifenlast (geo.load); buildGeometry
// erzeugt daraus die einfache Böschung. Bauwerke (Strukturflächen, Sperren wie in der Desktop-App) lassen sich
// später in slipBody ergänzen: dort, wo Gewichte, Lamellengrenzen und die Gültigkeit der Lamelle entstehen.
//
// Nachweis mit Bemessungswerten nach SIA 267 (model.slope.method = 'sia267'): slopeInput bildet einmal
// tan φ_d = tan φ / 1.2, c_d = c / 1.5 und q_d = 1.3 · q; alle drei Verfahren rechnen damit unverändert weiter
// (die Suche findet den Kreis neu), die Grenze ist F_d ≥ 1.0 und das Ergebnis trägt sl.design. Ohne diesen Weg
// entsteht kein neues Feld (sl.design, phiK, cK, qK fehlen), das Ergebnis bleibt wie bisher.
import { GAMMA_W } from './model.js';

// Standardwerte von model.slope (Schema); fehlende Felder fallen hierauf zurück
export const SLOPE_DEFAULTS = Object.freeze({ angle: 33.7, qDist: 0, qWidth: null, water: 'level', Freq: 1.3 });
export const SLOPE_ANGLE_LIMITS = Object.freeze([5, 85]);
// Nachweis mit Bemessungswerten nach SIA 267 (model.slope.method = 'sia267'): tan φ_d = tan φ / γ_φ, c_d = c / γ_c je
// Schicht; Einwirkungen nach SIA 260, Bemessungssituation Typ 2: Bodengewicht und Wasser × 1.0, die veränderliche Auflast
// q × γ_Q (die Böschung kennt keine Lastkategorie wie die Stützmauer: γ_Q fest). Nachweis F_d ≥ Freq = 1.0.
export const SLOPE_SIA267 = Object.freeze({ gammaPhi: 1.2, gammaC: 1.5, gammaQ: 1.3, Freq: 1.0 });
// Bermen: höchstens so viele (weitere stehen im Modell nicht; sanitizeModel kürzt die Liste)
export const SLOPE_BERMS_MAX = 3;
// Fixpunktiteration nach Bishop wie Desktop: Start 1.5, gedämpft (F + F_neu)/2, Toleranz relativ, höchstens 100 Schritte
export const BISHOP = Object.freeze({ F0: 1.5, tolerance: 1e-6, maxIterations: 100 });
// Grobes Suchraster (je gridScale = 1): Mittelpunkte nx × ny, je Mittelpunkt nr Radien; Startpunkte der Verfeinerung
export const SEARCH = Object.freeze({ nx: 13, ny: 13, nr: 12, starts: 5, arcPoints: 81 });
// Starrkörper: Abtastung der Fugenneigung θ in Grad
export const WEDGE_STEP = 0.25;
// Lamellen: höchstens maxArcStep [°] Mittelpunktswinkel je Lamelle (0 = aus); an steilen Kreisenden feiner, höchstens
// steep·(90° − |α|), aber nicht unter maxArcStep·minPart (Zusatzgrenzen, siehe refineByArc)
export const SLICE_ARC = Object.freeze({ maxArcStep: 5, steep: 0.5, minPart: 0.1 });
// Erweiterung der Suche, wenn der beste Kreis am Rand liegt: je Runde eine Böschungshöhe tiefer (bis depth·H unter
// den Fuss) bzw. ein um scaleStep grösserer Bereich der Mittelpunkte (bis scale); höchstens rounds Runden
export const SEARCH_EXTEND = Object.freeze({ rounds: 5, depth: 4, scaleStep: 0.5, scale: 2 });

const SLICES = 30;
const DEG = Math.PI / 180;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const blank = (v) => v === null || v === undefined || v === '';
const shown = (v) => (isNum(v) ? v : null);

// ---------- Eingabe ----------

// Liest die Eingaben des Modus Böschung aus dem Modell. Fehlt model.slope oder ein Feld darin, gelten die
// Standardwerte des Schemas; ungültige Werte (NaN, ausserhalb der Grenzen) sind Fehler { code, params }.
// → { input | null, errors }
export function slopeInput(model) {
  const errors = [];
  const err = (code, params = {}) => errors.push({ code, params });
  const m = model && typeof model === 'object' ? model : {};
  const s = m.slope && typeof m.slope === 'object' ? m.slope : {};

  const H = m.H;
  if (!(isNum(H) && H > 0)) err('slValueInvalid', { name: 'H', value: shown(H) });
  const q = blank(m.q) ? 0 : m.q;
  if (!(isNum(q) && q >= 0)) err('slValueInvalid', { name: 'q', value: shown(q) });
  const gws = blank(m.gws) ? null : m.gws;
  if (gws !== null && !(isNum(gws) && gws >= 0)) err('slValueInvalid', { name: 'gws', value: shown(gws) });

  const angle = blank(s.angle) ? SLOPE_DEFAULTS.angle : s.angle;
  if (!(isNum(angle) && angle >= SLOPE_ANGLE_LIMITS[0] && angle <= SLOPE_ANGLE_LIMITS[1])) {
    err('slAngleInvalid', { value: shown(angle), min: SLOPE_ANGLE_LIMITS[0], max: SLOPE_ANGLE_LIMITS[1] });
  }
  const qDist = blank(s.qDist) ? SLOPE_DEFAULTS.qDist : s.qDist;
  if (!(isNum(qDist) && qDist >= 0)) err('slValueInvalid', { name: 'qDist', value: shown(qDist) });
  const qWidth = blank(s.qWidth) ? null : s.qWidth;
  if (qWidth !== null && !(isNum(qWidth) && qWidth > 0)) err('slValueInvalid', { name: 'qWidth', value: shown(qWidth) });
  const water = s.water === 'parallel' ? 'parallel' : 'level';
  // Mit Bemessungswerten (SIA 267) gilt F_d ≥ 1.0: Das Feld F_erf zählt dann nicht (auch kein Fehler, wenn es ungültig ist)
  const design = s.method === 'sia267';
  const Freq = design ? SLOPE_SIA267.Freq : blank(s.Freq) ? SLOPE_DEFAULTS.Freq : s.Freq;
  if (!design && !(isNum(Freq) && Freq > 0)) err('slValueInvalid', { name: 'Freq', value: shown(Freq) });

  const raw = Array.isArray(m.layers) ? m.layers.filter((l) => l && typeof l === 'object' && l.side === 'active') : [];
  if (!raw.length) err('slNoLayer');
  const layers = raw.map((l, i) => {
    const nr = i + 1;
    const c = blank(l.c) ? 0 : l.c;
    if (!(isNum(l.h) && l.h > 0)) err('slLayerInvalid', { layer: nr, name: 'h', value: shown(l.h) });
    if (!(isNum(l.gamma) && l.gamma > 0)) err('slLayerInvalid', { layer: nr, name: 'gamma', value: shown(l.gamma) });
    if (!(isNum(l.phi) && l.phi >= 0 && l.phi < 90)) err('slLayerInvalid', { layer: nr, name: 'phi', value: shown(l.phi) });
    if (!(isNum(c) && c >= 0)) err('slLayerInvalid', { layer: nr, name: 'c', value: shown(c) });
    return { id: blank(l.id) ? i : l.id, nr, h: l.h, gamma: l.gamma, phi: l.phi, c };
  });

  // Bermen von unten nach oben: Höhe z über dem Fuss (0 < z < H, aufsteigend), Breite b > 0, Neigung der Böschung
  // darüber (leer = wie β)
  const rawBerms = Array.isArray(s.berms) ? s.berms.slice(0, SLOPE_BERMS_MAX) : [];
  const berms = [];
  let below = 0;
  rawBerms.forEach((item, i) => {
    const nr = i + 1;
    const o = item && typeof item === 'object' ? item : {};
    const z = o.z;
    const b = o.b;
    const a = blank(o.angle) ? null : o.angle;
    if (!(isNum(z) && z > 0)) err('slBermInvalid', { berm: nr, name: 'z', value: shown(z) });
    else if (isNum(H) && H > 0 && !(z < H)) err('slBermAboveCrest', { berm: nr, z, H });
    else if (isNum(below) && !(z > below)) err('slBermOrder', { berm: nr, z, below });
    below = isNum(z) ? z : NaN;
    if (!(isNum(b) && b > 0)) err('slBermInvalid', { berm: nr, name: 'b', value: shown(b) });
    if (a !== null && !(isNum(a) && a >= SLOPE_ANGLE_LIMITS[0] && a <= SLOPE_ANGLE_LIMITS[1])) {
      err('slBermAngleInvalid', { berm: nr, value: shown(a), min: SLOPE_ANGLE_LIMITS[0], max: SLOPE_ANGLE_LIMITS[1] });
    }
    berms.push({ nr, z, b, angle: a });
  });

  if (errors.length) return { input: null, errors };
  if (!design) return { input: { H, q, gws, angle, qDist, qWidth, water, Freq, layers, berms }, errors };
  // Bemessungswerte einmal hier bilden: Die Rechnung (Überschlag, Starrkörper, Gleitkreis) liest φ, c und q und rechnet
  // so ohne Weiteres mit φ_d, c_d und q_d; die charakteristischen Werte bleiben als phiK, cK, qK für Anzeige und Skizze
  const info = designInfo(layers, q);
  const dLayers = layers.map((l, i) => ({ ...l, phi: info.layers[i].phiD, c: info.layers[i].cD, phiK: l.phi, cK: l.c }));
  return { input: { H, q: info.qD, qK: q, gws, angle, qDist, qWidth, water, Freq, layers: dLayers, berms, design: info }, errors };
}

// Bemessungswerte nach SIA 267 (Schema sl.design): je Schicht φ_k → φ_d = arctan(tan φ_k / γ_φ), c_k → c_d = c_k / γ_c;
// Auflast q_k → q_d = γ_Q · q_k. layers: [{ id, nr, phi, c }] mit charakteristischen Werten.
export function designInfo(layers, q) {
  const { gammaPhi, gammaC, gammaQ, Freq } = SLOPE_SIA267;
  return {
    method: 'sia267', gammaPhi, gammaC, gammaQ, Freq,
    layers: (Array.isArray(layers) ? layers : []).map((l) => ({
      id: l.id, nr: l.nr,
      phiK: l.phi, phiD: Math.atan(Math.tan(l.phi * DEG) / gammaPhi) / DEG,
      cK: l.c, cD: l.c / gammaC,
    })),
    qK: q, qD: gammaQ * q,
  };
}

// ---------- Geometrie ----------

// Rasterweite für gerundete Bildgrenzen
const niceStep = (H) => (H < 4 ? 0.25 : H < 20 ? 0.5 : 1);

// Suchbereich der Kreismittelpunkte relativ zur Böschung: D = Länge der Böschungsfläche (mindestens 2·b_min).
// x_c von D vor dem Fuss bis 0.5·D hinter der Kante, y_c von 0.5·H bis H + D. Die Radien folgen je Mittelpunkt
// aus dem Abstand zum Gelände und der Suchtiefe geo.yMin (searchCircle). geo.boxScale (Standard 1) vergrössert den
// Bereich, wenn die Suche am Rand endet: Abstände s·D, y_c ab max(0, (1 − 0.5·s)·H).
export function searchBox(geo) {
  const D = Math.max(Math.hypot(geo.H, geo.L), 2 * (isNum(geo.minWidth) ? geo.minWidth : 0));
  const s = isNum(geo.boxScale) && geo.boxScale >= 1 ? geo.boxScale : 1;
  return { xMin: -geo.L - s * D, xMax: 0.5 * s * D, yMin: Math.max(0, (1 - 0.5 * s) * geo.H), yMax: geo.H + s * D, D };
}

// Geometrie der einfachen Böschung aus den (geprüften) Eingaben. ext (Erweiterung der Suche, computeSlope):
// { deeper: zusätzliche Suchtiefe in Böschungshöhen, boxScale: Grösse des Suchbereichs }
function geometryFromInput(inp, ext = {}) {
  const { H } = inp;
  const beta = inp.angle;
  // Böschungsteile von unten nach oben (ohne Bermen nur einer); von der Kante (0, H) aus nach links aufgebaut:
  // Teil j reicht von x0 (unten) bis x1 (oben), die Berme unter Teil j von x0 − b bis x0
  const inBerms = Array.isArray(inp.berms) ? inp.berms : [];
  const levels = [0, ...inBerms.map((b) => b.z), H];
  const angles = [beta, ...inBerms.map((b) => (isNum(b.angle) ? b.angle : beta))];
  const parts = new Array(angles.length);
  const berms = new Array(inBerms.length);
  let xRun = 0;
  for (let j = angles.length - 1; j >= 0; j--) {
    const y0 = levels[j];
    const y1 = levels[j + 1];
    const tb = Math.tan(angles[j] * DEG);
    const x0 = xRun - (y1 - y0) / tb;
    parts[j] = { nr: j + 1, y0, y1, h: y1 - y0, beta: angles[j], n: 1 / tb, x0, x1: xRun };
    xRun = x0;
    if (j > 0) {
      const bm = inBerms[j - 1];
      berms[j - 1] = { nr: j, y: y0, b: bm.b, xL: x0 - bm.b, xR: x0 };
      xRun = x0 - bm.b;
    }
  }
  const L = -xRun;
  const layers = [];
  let z = 0;
  inp.layers.forEach((l, i) => {
    const yTop = H - z;
    z += l.h;
    const last = i === inp.layers.length - 1;
    const layer = { id: l.id, nr: l.nr, yTop, yBottom: last ? null : H - z, gamma: l.gamma, phi: l.phi, c: l.c };
    // Bemessungswerte (SIA 267): phi, c sind φ_d, c_d; die charakteristischen Werte für Skizze und Anzeige daneben
    if (inp.design) Object.assign(layer, { phiK: l.phiK, cK: l.cK });
    layers.push(layer);
  });
  // Suchtiefe: eine Böschungshöhe unter dem Fuss; liegt eine Schichtgrenze tiefer als der Fuss, bis 0.5·H unter
  // diese Grenze (höchstens 2·H unter den Fuss), damit Kreise die tiefere Schicht erreichen
  // (Erweiterung: je Runde eine Böschungshöhe tiefer, höchstens SEARCH_EXTEND.depth·H)
  let yDeep = -H;
  for (const l of layers) {
    if (l.yBottom !== null && l.yBottom < 0) yDeep = Math.min(yDeep, Math.max(-2 * H, l.yBottom - 0.5 * H));
  }
  const deeper = isNum(ext.deeper) && ext.deeper > 0 ? ext.deeper : 0;
  yDeep = Math.max(-SEARCH_EXTEND.depth * H, yDeep - deeper * H);
  const step = niceStep(H);
  const yMin = Math.floor(yDeep / step + 1e-9) * step;
  // Mindestbreite aus dem niedrigsten Böschungsteil (ohne Bermen: H): zwischen Bermen kann ein Teil allein rutschen
  const minWidth = Math.max(1, 0.5 * Math.min(...parts.map((p) => p.h)));
  const boxScale = isNum(ext.boxScale) && ext.boxScale > 1 ? ext.boxScale : 1;
  // Bildgrenzen: jeder Kreis des Suchbereichs mit Unterkante ≥ yMin schneidet das Vorland (y = 0) und die Krone
  // (y = H) innerhalb von [xMin, xMax]
  const box = searchBox({ H, L, minWidth, boxScale });
  const a = -yMin;
  const xMin = Math.floor((box.xMin - Math.sqrt(a * (a + 2 * box.yMax))) / step) * step;
  const xMax = Math.ceil((box.xMax + Math.sqrt((H - yMin) * (2 * box.yMax - H - yMin))) / step) * step;
  const ground = [{ x: xMin, y: 0 }, { x: -L, y: 0 }];
  parts.forEach((p, j) => {
    ground.push({ x: p.x1, y: p.y1 });
    if (j < parts.length - 1) ground.push({ x: parts[j + 1].x0, y: parts[j + 1].y0 });
  });
  ground.push({ x: xMax, y: H });

  let water = null;
  if (inp.gws !== null) {
    if (inp.water === 'parallel') {
      water = { kind: 'parallel', depth: inp.gws, line: ground.map((p) => ({ x: p.x, y: p.y - inp.gws })) };
    } else {
      // waagrechter Spiegel, am tieferen Gelände gekappt (kein freies Wasser über dem Gelände)
      const yw = H - inp.gws;
      let line;
      if (yw >= H) line = ground.map((p) => ({ x: p.x, y: p.y }));
      else if (yw > 0) line = clipAtLevel(ground, yw);
      else line = [{ x: xMin, y: yw }, { x: xMax, y: yw }];
      water = { kind: 'level', depth: inp.gws, line };
    }
  }
  // Auflast ohne Breite bis zum Bildrand (liegt sie ganz dahinter, mit Breite 0)
  const load = inp.q > 0 ? { q: inp.q, x1: inp.qDist, x2: inp.qWidth === null ? Math.max(xMax, inp.qDist) : inp.qDist + inp.qWidth } : null;
  // Bemessungswerte: q ist q_d = γ_Q · q_k, der eingegebene Wert steht als qK daneben
  if (load && inp.design) load.qK = inp.qK;

  return {
    H, beta, L, n: parts[0].n,
    toe: { x: -L, y: 0 }, crest: { x: 0, y: H },
    parts, berms,
    xMin, xMax, yMin,
    ground, layers, water, load,
    gammaW: GAMMA_W,
    minWidth,
    boxScale,
  };
}

// Gelände-Polygon, oben bei der Höhe yw gekappt (waagrechter Wasserspiegel unter der Krone): Schnittpunkte mit
// y = yw einfügen, höhere Punkte auf yw senken, waagrechte Zwischenpunkte auf yw weglassen
function clipAtLevel(ground, yw) {
  const pts = [];
  const push = (x, y) => {
    const last = pts[pts.length - 1];
    if (last && Math.abs(last.x - x) <= 1e-12) {
      last.y = Math.min(last.y, y);
      return;
    }
    pts.push({ x, y });
  };
  for (let i = 0; i < ground.length; i++) {
    const p = ground[i];
    if (i > 0) {
      const a = ground[i - 1];
      if ((a.y - yw) * (p.y - yw) < 0) push(a.x + ((yw - a.y) / (p.y - a.y)) * (p.x - a.x), yw);
    }
    push(p.x, Math.min(p.y, yw));
  }
  return pts.filter((p, i) => i === 0 || i === pts.length - 1 || !(Math.abs(p.y - yw) <= 1e-12 && Math.abs(pts[i - 1].y - yw) <= 1e-12 && Math.abs(pts[i + 1].y - yw) <= 1e-12));
}

// Geometrie der Böschung aus dem Modell (Schema Geo); null bei ungültiger Eingabe (Fehler liefert computeSlope)
export function buildGeometry(model) {
  const { input } = slopeInput(model);
  return input ? geometryFromInput(input) : null;
}

// ---------- Hilfen: Gelände, Wasser, Schichten ----------

// Höhe des Geländes bei x (höchster Wert, auch an lotrechten Stücken; Desktop GelaendeY); NaN ausserhalb
export function groundY(ground, x) {
  let found = false;
  let best = 0;
  for (let i = 0; i < ground.length - 1; i++) {
    const a = ground[i];
    const b = ground[i + 1];
    const dx = b.x - a.x;
    if (Math.abs(dx) <= 1e-9) {
      if (Math.abs(x - a.x) <= 1e-9) {
        const y = Math.max(a.y, b.y);
        if (!found || y > best) best = y;
        found = true;
      }
      continue;
    }
    if (x < a.x - 1e-9 || x > b.x + 1e-9) continue;
    const y = a.y + ((x - a.x) / dx) * (b.y - a.y);
    if (!found || y > best) best = y;
    found = true;
  }
  return found ? best : NaN;
}

// Höhe einer Linie (Wasserlinie) bei x; NaN ausserhalb (Desktop LinienY)
function lineY(line, x) {
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    if (x < a.x - 1e-9 || x > b.x + 1e-9) continue;
    const dx = b.x - a.x;
    if (dx <= 0) return NaN;
    return a.y + ((x - a.x) * (b.y - a.y)) / dx;
  }
  return NaN;
}

// Unterer Kreisbogen bei x; NaN ausserhalb (Desktop KreisBasisY)
function arcY(xc, yc, R, x) {
  const d = x - xc;
  const r = R * R - d * d;
  if (r < -1e-9) return NaN;
  return yc - Math.sqrt(Math.max(0, r));
}

// Vorberechnung je Schichtliste (zwischengespeichert): Liegen die Schichten lückenlos übereinander (wie aus
// buildGeometry), gilt S(y) = ∫ γ dy als stückweise lineare Funktion; die Bodensäule ist dann S(y_G) − S(y_B) und
// die Schicht an einer Höhe folgt aus einer binären Suche. Sonst rechnen soilColumn/layerAt Schicht für Schicht.
const tables = new WeakMap();
function layerTable(layers) {
  let t = tables.get(layers);
  if (t) return t;
  const n = layers.length;
  const contiguous = n > 0 && layers.every((l, i) => {
    if (!isNum(l.gamma)) return false;
    if (i === n - 1 ? l.yBottom !== null : !isNum(l.yBottom)) return false;
    if (i === 0) return true;
    const above = layers[i - 1].yBottom;
    return isNum(l.yTop) && Math.abs(l.yTop - above) <= 1e-9 && (l.yBottom === null || l.yBottom < above);
  });
  const bottom = new Float64Array(n);
  const S = new Float64Array(n); // S an der Oberkante der Schicht k (k ≥ 1); S(Unterkante Schicht 0) = 0
  const gamma = new Float64Array(n);
  layers.forEach((l, i) => {
    bottom[i] = l.yBottom === null ? -Infinity : l.yBottom;
    gamma[i] = l.gamma;
  });
  for (let k = 2; k < n; k++) S[k] = S[k - 1] - gamma[k - 1] * (bottom[k - 2] - bottom[k - 1]);
  t = { contiguous, n, bottom, S, gamma };
  tables.set(layers, t);
  return t;
}
// Index der Schicht mit y_u < y ≤ y_o (nur lückenlos)
function tableIndex(t, y) {
  let lo = 0;
  let hi = t.n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (y > t.bottom[mid]) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
function tableS(t, y) {
  const k = tableIndex(t, y);
  if (k === 0) return t.n > 1 ? t.gamma[0] * (y - t.bottom[0]) : t.gamma[0] * y;
  return t.S[k] + t.gamma[k] * (y - t.bottom[k - 1]);
}

// Gewicht der Bodensäule zwischen yB und yG je m² Grundriss (Σ γ·h über die Schichten, Gesamtwichte);
// die oberste Schicht reicht nach oben, die unterste nach unten unbegrenzt. NaN, wenn die Schichten die Säule
// nicht lückenlos decken (Desktop BodenWichteZwischen).
function soilColumn(layers, yB, yG, t = layerTable(layers)) {
  if (!(yG > yB)) return 0;
  if (t.contiguous) return tableS(t, yG) - tableS(t, yB);
  let w = 0;
  let covered = 0;
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (i > 0 && l.yTop <= yB) break; // Schichten liegen von oben nach unten: alle weiteren liegen tiefer
    if (l.yBottom !== null && l.yBottom >= yG) continue;
    const top = i === 0 ? yG : Math.min(yG, l.yTop);
    const bottom = l.yBottom === null ? yB : Math.max(yB, l.yBottom);
    const h = top - bottom;
    if (h > 0) {
      w += h * l.gamma;
      covered += h;
    }
  }
  const need = yG - yB;
  return Math.abs(covered - need) <= Math.max(1e-6, need * 1e-6) ? w : NaN;
}

// Schicht, in der der Punkt der Höhe y liegt (Oberkante gehört zur Schicht, Unterkante nicht; Desktop BodenIndexBei)
function layerAt(layers, y, t = layerTable(layers)) {
  if (t.contiguous) return tableIndex(t, y);
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if ((i === 0 || y <= l.yTop) && (l.yBottom === null || y > l.yBottom)) return i;
  }
  return -1;
}

// Liegt die Höhe y (mit Toleranz) in Schicht i?
function inLayer(layers, i, y) {
  const l = layers[i];
  return (i === 0 || y <= l.yTop + 1e-7) && (l.yBottom === null || y >= l.yBottom - 1e-7);
}

// Abstand des Punkts vom Gelände-Polygon
function distanceToGround(ground, x, y) {
  let best = Infinity;
  for (let i = 0; i < ground.length - 1; i++) {
    const a = ground[i];
    const b = ground[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const qq = dx * dx + dy * dy;
    const t = qq > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / qq)) : 0;
    best = Math.min(best, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
  }
  return best;
}

const sliceCount = (value) => (Number.isInteger(value) && value >= 5 && value <= 500 ? value : SLICES);
// Lamellenteilung aus den Optionen: n gleich breite (options.slices) und Grenze des Mittelpunktswinkels
// (options.maxArcStep in Grad, 0 = keine Zusatzgrenzen wie Desktop; Standard SLICE_ARC.maxArcStep)
function slicing(options) {
  const o = options && typeof options === 'object' ? options : {};
  const a = o.maxArcStep;
  const arc = a === 0 ? 0 : isNum(a) && a >= 1 && a <= 45 ? a : SLICE_ARC.maxArcStep;
  return { n: sliceCount(o.slices), arc: arc * DEG };
}

// ---------- Gleitkreis nach Bishop ----------

// Schnittpunkte des unteren Kreisbogens mit dem Gelände in der Reihenfolge des Polygons (Desktop KreisGelaendeSchnitte)
function circleGroundCuts(ground, xc, yc, R) {
  const cuts = [];
  for (let i = 0; i < ground.length - 1; i++) {
    const a = ground[i];
    const b = ground[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const qa = dx * dx + dy * dy;
    if (qa <= 0) continue;
    const fx = a.x - xc;
    const fy = a.y - yc;
    const qb = 2 * (fx * dx + fy * dy);
    const qc = fx * fx + fy * fy - R * R;
    let disc = qb * qb - 4 * qa * qc;
    if (disc < -1e-9) continue;
    disc = Math.max(0, disc);
    const w = Math.sqrt(disc);
    const t1 = (-qb - w) / (2 * qa);
    const t2 = (-qb + w) / (2 * qa);
    addCut(cuts, a, dx, dy, t1, xc, yc, R);
    if (Math.abs(t2 - t1) > 1e-9) addCut(cuts, a, dx, dy, t2, xc, yc, R);
  }
  return cuts;
}

function addCut(cuts, a, dx, dy, t, xc, yc, R) {
  if (t < -1e-9 || t > 1 + 1e-9) return;
  const tt = Math.max(0, Math.min(1, t));
  const x = a.x + tt * dx;
  const y = a.y + tt * dy;
  const yb = arcY(xc, yc, R, x);
  if (Number.isNaN(yb) || Math.abs(y - yb) > Math.max(1e-6, R * 1e-6)) return; // oberer Bogen zählt nicht
  for (const p of cuts) if (Math.abs(p.x - x) <= 1e-7 && Math.abs(p.y - y) <= 1e-7) return;
  cuts.push({ x, y });
}

// Liegt der Bogen zwischen x0 und x1 überall unter dem Gelände? (Desktop GleitbogenLiegtUnterGelaende)
function arcBelowGround(ground, xc, yc, R, x0, x1, n) {
  const checks = Math.max(20, n * 2);
  for (let i = 1; i < checks; i++) {
    const x = x0 + ((x1 - x0) * i) / checks;
    const g = groundY(ground, x);
    const b = arcY(xc, yc, R, x);
    if (Number.isNaN(g) || Number.isNaN(b) || b >= g - 1e-9) return false;
  }
  const e = Math.min(1e-7, (x1 - x0) * 1e-6);
  for (const p of ground) {
    if (p.x <= x0 + 1e-9 || p.x >= x1 - 1e-9) continue;
    for (const x of [Math.max(x0 + e, p.x - e), Math.min(x1 - e, p.x + e)]) {
      const g = groundY(ground, x);
      const b = arcY(xc, yc, R, x);
      if (Number.isNaN(g) || Number.isNaN(b) || b >= g - 1e-9) return false;
    }
  }
  return true;
}

// Lamellengrenzen: n gleich breite, dazu Geländeknicke, Schnitte des Kreises mit den Schichtgrenzen und die
// Ränder der Auflast (Desktop Lamellengrenzen). Mit cut.arc > 0 zusätzlich Grenzen nach dem Mittelpunktswinkel
// (refineByArc). cut = { n, arc }.
function sliceBounds(geo, xc, yc, R, x0, x1, cut) {
  const { n } = cut;
  const xs = [];
  for (let i = 0; i <= n; i++) xs.push(x0 + ((x1 - x0) * i) / n);
  const inner = (x) => {
    if (isNum(x) && x > x0 + 1e-9 && x < x1 - 1e-9) xs.push(x);
  };
  for (const p of geo.ground) inner(p.x);
  geo.layers.forEach((l, i) => {
    for (const y of [i > 0 ? l.yTop : null, l.yBottom]) {
      if (!isNum(y)) continue;
      const r = R * R - (y - yc) * (y - yc);
      if (r < -1e-9) continue;
      const d = Math.sqrt(Math.max(0, r));
      inner(xc - d);
      inner(xc + d);
    }
  });
  if (geo.load) {
    inner(geo.load.x1);
    inner(geo.load.x2);
  }
  xs.sort((a, b) => a - b);
  const out = [];
  for (const x of xs) if (!out.length || Math.abs(x - out[out.length - 1]) > 1e-9) out.push(x);
  return cut.arc > 0 ? refineByArc(out, xc, R, cut.arc) : out;
}

// Zusatzgrenzen nach dem Mittelpunktswinkel: Gleich breite Lamellen überspannen an steilen Kreisenden (|α| → 90°,
// z. B. lotrechter Eintritt) grosse Bogenstücke; dort unterschätzt b / cos α_M (α in der Mitte) die Bogenlänge und
// damit den Widerstand. Jede Lamelle wird deshalb nach dem Winkel geteilt, bis sie höchstens maxArc überspannt und
// höchstens SLICE_ARC.steep·(90° − |α|) am steileren Rand (nicht unter SLICE_ARC.minPart·maxArc); zuerst in
// gleiche Winkelteile von höchstens maxArc, dann durch Halbieren (abgestuft zum steilen Ende hin).
function refineByArc(xs, xc, R, maxArc) {
  const angle = (x) => Math.asin(Math.max(-1, Math.min(1, (x - xc) / R)));
  const at = (t) => xc + R * Math.sin(t);
  const minArc = SLICE_ARC.minPart * maxArc;
  const out = [xs[0]];
  const split = (xa, xb, ta, tb, depth) => {
    const d = tb - ta;
    const steep = Math.PI / 2 - Math.max(Math.abs(ta), Math.abs(tb));
    const allow = Math.max(minArc, Math.min(maxArc, SLICE_ARC.steep * steep));
    if (d <= allow * (1 + 1e-9) || depth > 12) {
      out.push(xb);
      return;
    }
    const k = d > maxArc * (1 + 1e-9) ? Math.ceil(d / maxArc - 1e-9) : 2;
    let x0 = xa;
    let t0 = ta;
    for (let j = 1; j <= k; j++) {
      const t1 = j === k ? tb : ta + (d * j) / k;
      const x1 = j === k ? xb : at(t1);
      if (x1 > x0) split(x0, x1, t0, t1, depth + 1);
      x0 = x1;
      t0 = t1;
    }
  };
  for (let i = 0; i < xs.length - 1; i++) split(xs[i], xs[i + 1], angle(xs[i]), angle(xs[i + 1]), 0);
  return out;
}

// Σ resist bei Sicherheit F (Desktop BishopWiderstand); −1, wenn ein m_α ≤ 0 oder der Wert ungültig ist
function bishopResist(count, num, sinA, cosA, tanP, F) {
  if (!(F > 0) || !Number.isFinite(F)) return -1;
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const m = cosA[i] + (sinA[i] * tanP[i]) / F;
    if (!(m > 1e-9) || !Number.isFinite(m)) return -1;
    sum += num[i] / m;
  }
  return Number.isFinite(sum) && sum >= 0 ? sum : -1;
}

// Ein Gleitkörper zwischen den Geländeschnitten left und right (Desktop BerechneGleitkoerper).
// detail = false: nur { F }; detail = true: vollständiger Circle nach Schema (ohne search). null = ungültig.
// Splitterlamellen (Bogenlänge unter SLIVER·Breite des Gleitkörpers, z. B. zwischen einem Geländeschnitt knapp neben
// dem Fuss und dem Fuss) und Lamellen ohne messbares Gewicht tragen nichts bei und werden übergangen, statt den Kreis
// zu verwerfen. Massgebend ist die Bogenlänge, nicht die Breite: an einem lotrechten Kreisende ist eine Lamelle sehr
// schmal, ihr Bogen (Kohäsion) zählt aber.
const SLIVER = 1e-5;
function slipBody(geo, xc, yc, R, left, right, cut, detail) {
  const xs = sliceBounds(geo, xc, yc, R, left.x, right.x, cut);
  const sliver = SLIVER * (right.x - left.x);
  const m = xs.length - 1;
  if (m < 1) return null;
  const { ground, layers } = geo;
  const line = geo.water && Array.isArray(geo.water.line) && geo.water.line.length >= 2 ? geo.water.line : null;
  const gw = isNum(geo.gammaW) && geo.gammaW > 0 ? geo.gammaW : GAMMA_W;
  const load = geo.load && isNum(geo.load.q) && geo.load.q > 0 ? geo.load : null;
  const tab = layerTable(layers);

  const num = new Float64Array(m);
  const sinA = new Float64Array(m);
  const cosA = new Float64Array(m);
  const tanP = new Float64Array(m);
  const rows = detail ? [] : null;
  let count = 0;
  let sumDrive = 0;
  let sumW = 0;
  let sumP = 0;
  let sumU = 0;
  let shear = false;

  for (let i = 0; i < m; i++) {
    const xL = xs[i];
    const xR = xs[i + 1];
    const b = xR - xL;
    if (b <= 1e-9) continue;
    const arcLength = R * (Math.asin(Math.min(1, (xR - xc) / R)) - Math.asin(Math.max(-1, (xL - xc) / R)));
    if (arcLength <= sliver) continue;
    const xM = (xL + xR) / 2;
    const e = Math.min(1e-7, b * 1e-6);
    const xa = xL + e;
    const xb = xR - e;
    const gL = groundY(ground, xa);
    const gM = groundY(ground, xM);
    const gR = groundY(ground, xb);
    const bL = arcY(xc, yc, R, xa);
    const bM = arcY(xc, yc, R, xM);
    const bR = arcY(xc, yc, R, xb);
    if (Number.isNaN(gL + gM + gR + bL + bM + bR)) return null;
    if (gL < bL - 1e-7 || gM <= bM + 1e-9 || gR < bR - 1e-7) return null;

    // Bodengewicht mit Gesamtwichte, Simpson über die Lamelle (links, Mitte, rechts)
    const wL = soilColumn(layers, bL, gL, tab);
    const wM = soilColumn(layers, bM, gM, tab);
    const wR = soilColumn(layers, bR, gR, tab);
    if (Number.isNaN(wL + wM + wR)) return null;
    const W = (b * (wL + 4 * wM + wR)) / 6;
    const P = load ? load.q * Math.max(0, Math.min(xR, load.x2) - Math.max(xL, load.x1)) : 0;
    const V = W + P;
    if (V <= 1e-9) continue; // ohne messbares Gewicht (Splitter am Rand des Gleitkörpers): kein Beitrag

    // Basis in genau einer Schicht (Grenzen an den Schnitten Kreis/Schichtgrenze sind eingefügt)
    const k = layerAt(layers, bM + 1e-7, tab);
    if (k < 0 || !inLayer(layers, k, bL) || !inLayer(layers, k, bR)) return null;
    const s = (xM - xc) / R;
    if (Math.abs(s) >= 1) return null;
    const c = Math.sqrt(Math.max(0, 1 - s * s));

    // Porenwasserdruck an der Basis, Wasserlinie am Gelände gekappt
    let u = 0;
    if (line) {
      const yw = lineY(line, xM);
      if (Number.isNaN(yw)) return null;
      u = gw * Math.max(0, Math.min(yw, gM) - bM);
    }
    const U = u * b;
    let eff = V - U;
    if (eff < -1e-6) return null;
    eff = Math.max(0, eff);

    const lay = layers[k];
    const tp = Math.tan(lay.phi * DEG);
    num[count] = lay.c * b + eff * tp;
    sinA[count] = s;
    cosA[count] = c;
    tanP[count] = tp;
    const drive = V * s;
    sumDrive += drive;
    sumW += W;
    sumP += P;
    sumU += U;
    if (lay.c > 0 || (lay.phi > 0 && eff > 0)) shear = true;
    if (detail) {
      rows.push({
        xL, xR, xM, b, yG: gM, yB: bM, h: gM - bM,
        alpha: Math.asin(s) / DEG, sinA: s, cosA: c,
        W, P, u, U,
        id: lay.id, nr: lay.nr, phi: lay.phi, c: lay.c,
        num: num[count], drive,
      });
    }
    count++;
  }
  if (count < 2 || sumDrive <= 1e-9) return null;

  // Fixpunktiteration (ohne Scherwiderstand F = 0)
  let F = 0;
  const iterations = [];
  if (shear) {
    F = BISHOP.F0;
    iterations.push(F);
    let converged = false;
    for (let it = 1; it <= BISHOP.maxIterations; it++) {
      const res = bishopResist(count, num, sinA, cosA, tanP, F);
      if (res < 0) return null;
      const raw = res / sumDrive;
      if (!Number.isFinite(raw) || raw <= 0) return null;
      if (Math.abs(raw - F) <= BISHOP.tolerance * Math.max(1, raw)) {
        F = raw;
        iterations.push(F);
        converged = true;
        break;
      }
      F = 0.5 * (F + raw); // gedämpft gegen Zweipunktschwingungen
      iterations.push(F);
    }
    if (!converged || bishopResist(count, num, sinA, cosA, tanP, F) < 0) return null;
  }
  if (!detail) return { F, left, right };

  // Beiträge mit dem Endwert (ohne Scherwiderstand wie Desktop mit F = 1)
  const Fm = shear ? F : 1;
  let sumResist = 0;
  const slices = rows.map((r, i) => {
    const mAlpha = cosA[i] + (sinA[i] * tanP[i]) / Fm;
    const resist = r.num / mAlpha;
    sumResist += resist;
    return {
      i: i + 1, xL: r.xL, xR: r.xR, xM: r.xM, b: r.b, yG: r.yG, yB: r.yB, h: r.h,
      alpha: r.alpha, sinA: r.sinA, cosA: r.cosA,
      W: r.W, P: r.P, u: r.u, U: r.U,
      id: r.id, nr: r.nr, phi: r.phi, c: r.c,
      num: r.num, mAlpha, resist, drive: r.drive,
    };
  });
  const arc = [];
  for (let i = 0; i < SEARCH.arcPoints; i++) {
    const x = left.x + ((right.x - left.x) * i) / (SEARCH.arcPoints - 1);
    arc.push({ x, y: arcY(xc, yc, R, x) });
  }
  return {
    F,
    center: { x: xc, y: yc }, R,
    entry: { x: right.x, y: right.y }, // rechts (Krone/Böschung)
    exit: { x: left.x, y: left.y }, // links (Böschung/Vorland)
    slices, iterations,
    sums: { W: sumW, P: sumP, U: sumU, drive: sumDrive, resist: sumResist },
    arc,
    search: null,
  };
}

// Alle Gleitkörper eines Kreises (aufeinanderfolgende Geländeschnitte, mindestens minWidth breit, Bogen unter
// dem Gelände); der mit der kleinsten Sicherheit zählt (Desktop BerechneKreisIntern)
function circleCore(geo, xc, yc, R, cut, detail) {
  if (!geo || !Array.isArray(geo.ground) || geo.ground.length < 2 || !Array.isArray(geo.layers) || !geo.layers.length) return null;
  if (!isNum(xc) || !isNum(yc) || !isNum(R) || R <= 0) return null;
  const cuts = circleGroundCuts(geo.ground, xc, yc, R);
  if (cuts.length < 2) return null;
  const minWidth = isNum(geo.minWidth) ? geo.minWidth : 0;
  let best = null;
  for (let i = 0; i < cuts.length - 1; i++) {
    const left = cuts[i];
    const right = cuts[i + 1];
    if (right.x - left.x < minWidth) continue;
    if (!arcBelowGround(geo.ground, xc, yc, R, left.x, right.x, cut.n)) continue;
    const body = slipBody(geo, xc, yc, R, left, right, cut, detail);
    if (body && (!best || body.F < best.F - 1e-9)) best = body;
  }
  return best;
}

// Einzelner Kreis mit allen Lamellen (Schema Circle, search = null); null, wenn der Kreis keinen gültigen
// Gleitkörper bildet. options.slices: Anzahl gleich breiter Lamellen (Standard 30); options.maxArcStep:
// grösster Mittelpunktswinkel je Lamelle in Grad (Standard SLICE_ARC.maxArcStep, 0 = nur Grenzen wie Desktop).
export function analyseCircle(geo, xc, yc, R, options = {}) {
  return circleCore(geo, xc, yc, R, slicing(options), true);
}

// Nur die Sicherheit F eines Kreises (schnell, für die Suche); null = ungültig
export function circleSafety(geo, xc, yc, R, options = {}) {
  const body = circleCore(geo, xc, yc, R, slicing(options), false);
  return body ? body.F : null;
}

// Reihenfolge gleich guter Kreise wie Desktop IstBessererKandidat: kleineres F, dann kleinerer Radius, dann
// kleineres x_c, dann kleineres y_c
function better(a, b) {
  if (!a) return false;
  if (!b) return true;
  if (a.F < b.F - 1e-9) return true;
  if (Math.abs(a.F - b.F) > 1e-9) return false;
  if (a.R < b.R - 1e-9) return true;
  if (Math.abs(a.R - b.R) > 1e-9) return false;
  if (a.xc < b.xc - 1e-9) return true;
  if (Math.abs(a.xc - b.xc) > 1e-9) return false;
  return a.yc < b.yc;
}
const order = (a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0);

// Suche des massgebenden Gleitkreises (deterministisch):
//   1. Grobes Raster: Mittelpunkte nx × ny im Suchbereich (searchBox) über dem Gelände; je Mittelpunkt nr Radien
//      gleichmässig zwischen dem Abstand zum Gelände und der Suchtiefe (Kreisunterkante y_c − R ≥ geo.yMin).
//   2. Startpunkte: die lokalen Minima des Rasters (besser als alle gültigen Nachbarn), nach F geordnet, höchstens
//      SEARCH.starts; fehlen welche, die nächstbesten Rasterpunkte mit mindestens 3 Rasterschritten Abstand. Punkte
//      mit mehr als dem doppelten F des besten Rasterpunkts entfallen.
//   3. Verfeinerung je Startpunkt als Mustersuche in (x_A, x_B, ψ): Austritt A und Eintritt B auf dem Gelände,
//      ψ = halber Mittelpunktswinkel über der Sehne AB. In diesen Grössen liegen die Knicke der F-Landschaft
//      (Kreis durch den Fuss, durch die Kante) achsenparallel, sodass die Suche ihnen folgen kann; dazu wird A bzw. B
//      probeweise auf den nächsten Geländeknick gesetzt, ψ auf die Grenze „lotrechter Eintritt“ bzw. auf die Berührung
//      einer Schichtgrenze (specialPsi; liegt der Kreis darauf, geht die Suche entlang dieser Fläche weiter).
//      26 Nachbarn je Schritt; besser → dorthin und Schritte
//      wieder vergrössern (höchstens auf den Startwert), sonst halbieren, bis sie unter 5e−4·D bzw. 0.01° liegen.
//      Der Mittelpunkt bleibt im Suchbereich, die Kreisunterkante über geo.yMin.
// options: { slices, maxArcStep } wie analyseCircle, gridScale (Feinheit des Rasters), seeds: [{ xc, yc, R }]
// (nur Verfeinerung ab diesen Kreisen, ohne Raster; für die Erweiterung des Suchbereichs in computeSlope).
// → Circle (mit search) oder null
export function searchCircle(geo, options = {}) {
  if (!geo || !isNum(geo.H) || !isNum(geo.L) || !isNum(geo.yMin) || !Array.isArray(geo.ground) || geo.ground.length < 2) return null;
  const cut = slicing(options);
  const scale = options && isNum(options.gridScale) && options.gridScale > 0 ? options.gridScale : 1;
  const seeds = options && Array.isArray(options.seeds) ? options.seeds.filter((p) => p && isNum(p.xc) && isNum(p.yc) && isNum(p.R)) : null;
  const box = searchBox(geo);
  const nx = Math.max(4, Math.round(SEARCH.nx * scale));
  const ny = Math.max(4, Math.round(SEARCH.ny * scale));
  const nr = Math.max(4, Math.round(SEARCH.nr * scale));
  const dx = (box.xMax - box.xMin) / (nx - 1);
  const dy = (box.yMax - box.yMin) / (ny - 1);
  const gx0 = geo.ground[0].x;
  const gx1 = geo.ground[geo.ground.length - 1].x;
  let tested = 0;
  let valid = 0;
  const evaluate = (xc, yc, R) => {
    tested++;
    const body = circleCore(geo, xc, yc, R, cut, false);
    if (!body) return null;
    valid++;
    return { F: body.F, xc, yc, R, left: body.left, right: body.right };
  };

  // 1. Grobes Raster (entfällt mit seeds)
  const cells = new Array(seeds ? 0 : nx * ny * nr).fill(null);
  const at = (ix, iy, ir) => (ix * ny + iy) * nr + ir;
  let rMin = Infinity;
  let rMax = -Infinity;
  for (let ix = 0; !seeds && ix < nx; ix++) {
    const xc = box.xMin + ix * dx;
    const g = groundY(geo.ground, xc);
    for (let iy = 0; iy < ny; iy++) {
      const yc = box.yMin + iy * dy;
      if (!(yc > g + 1e-9)) continue; // Mittelpunkt im Boden: kein Gleitkörper möglich
      const lo = distanceToGround(geo.ground, xc, yc);
      const hi = yc - geo.yMin;
      if (!(hi > lo)) continue;
      const step = (hi - lo) / nr;
      for (let ir = 0; ir < nr; ir++) {
        const R = lo + step * (ir + 1);
        rMin = Math.min(rMin, R);
        rMax = Math.max(rMax, R);
        const cand = evaluate(xc, yc, R);
        if (cand) cells[at(ix, iy, ir)] = { ...cand, ix, iy, ir };
      }
    }
  }
  const coarse = seeds ? seeds.map((p) => evaluate(p.xc, p.yc, p.R)).filter(Boolean) : cells.filter(Boolean);
  if (!coarse.length) return null;
  if (seeds) {
    rMin = Math.min(...coarse.map((p) => p.R));
    rMax = Math.max(...coarse.map((p) => p.R));
  }

  // 2. Startpunkte: lokale Minima, dann getrennte gute Punkte (mit seeds: die gültigen seeds)
  const minima = seeds ? [...coarse].sort(order) : coarse.filter((p) => {
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        for (let c = -1; c <= 1; c++) {
          if (!a && !b && !c) continue;
          const ix = p.ix + a;
          const iy = p.iy + b;
          const ir = p.ir + c;
          if (ix < 0 || iy < 0 || ir < 0 || ix >= nx || iy >= ny || ir >= nr) continue;
          const q = cells[at(ix, iy, ir)];
          if (q && better(q, p)) return false;
        }
      }
    }
    return true;
  }).sort(order);
  // Startpunkte mit mehr als der doppelten Sicherheit des besten Rasterpunkts lohnen die Verfeinerung nicht
  const hopeless = (p) => p.F > 2 * minima[0].F + 1e-9;
  const starts = minima.slice(0, SEARCH.starts).filter((p) => !hopeless(p));
  if (!seeds && starts.length < SEARCH.starts) {
    const apart = (p) => starts.every((q) => Math.max(Math.abs(p.ix - q.ix), Math.abs(p.iy - q.iy), Math.abs(p.ir - q.ir)) >= 3);
    for (const p of [...coarse].sort(order)) {
      if (starts.length >= SEARCH.starts || hopeless(p)) break;
      if (apart(p)) starts.push(p);
    }
  }

  // 3. Verfeinerung in (x_A, x_B, ψ)
  const tol = 5e-4 * box.D;
  const tolPsi = 0.01;
  const seen = new Map();
  const quantum = 1e-7 * box.D;
  // Kreis durch die Geländepunkte A (links) und B (rechts) mit halbem Mittelpunktswinkel ψ [°] (0 < ψ < 180)
  const viaEnds = (xa, xb, psi) => {
    if (!(xb > xa) || xa < gx0 || xb > gx1 || !(psi > 0 && psi < 180)) return null;
    const key = `${Math.round(xa / quantum)}|${Math.round(xb / quantum)}|${Math.round(psi * 1e7)}`;
    if (seen.has(key)) return seen.get(key);
    let cand = null;
    const ya = groundY(geo.ground, xa);
    const yb = groundY(geo.ground, xb);
    if (!Number.isNaN(ya + yb)) {
      const cx = xb - xa;
      const cy = yb - ya;
      const half = Math.hypot(cx, cy) / 2;
      const d = half / Math.tan(psi * DEG);
      const R = half / Math.sin(psi * DEG);
      const xc = (xa + xb) / 2 - (cy / (2 * half)) * d;
      const yc = (ya + yb) / 2 + (cx / (2 * half)) * d;
      const ok = xc >= box.xMin - 1e-9 && xc <= box.xMax + 1e-9 && yc >= box.yMin - 1e-9 && yc <= box.yMax + 1e-9 && yc - R >= geo.yMin - 1e-9;
      if (ok) {
        const c = evaluate(xc, yc, R);
        if (c) cand = { ...c, xa, xb, psi };
      }
    }
    seen.set(key, cand);
    return cand;
  };
  // Besondere ψ für A und B, an denen die F-Landschaft knickt oder endet (wie die Geländeknicke für A und B):
  //   'v'  lotrechter Eintritt (Mittelpunkt knapp über B: y_c = y_B + 1e−6·D); grössere ψ ergeben keinen Gleitkörper
  //        von A bis B mehr, bei steilen Böschungen liegt das Minimum oft genau hier;
  //   'k±' Kreisunterkante berührt die Schichtgrenze k (tiefster Punkt zwischen A und B), z. B. über fester Schicht.
  // Mittelpunkt (m_x + n_x·d, m_y + n_y·d) auf der Mittelsenkrechten von AB, n = (−c_y, c_x)/|AB|, R = √(h² + d²).
  const lift = 1e-6 * box.D;
  const levels = geo.layers.slice(1).map((l) => l.yTop).filter(isNum);
  const specialPsi = (xa, xb) => {
    const out = new Map();
    if (!(xb > xa)) return out;
    const ya = groundY(geo.ground, xa);
    const yb = groundY(geo.ground, xb);
    if (Number.isNaN(ya + yb)) return out;
    const half = Math.hypot(xb - xa, yb - ya) / 2;
    const nx = -(yb - ya) / (2 * half);
    const ny = (xb - xa) / (2 * half);
    const mx = (xa + xb) / 2;
    const my = (ya + yb) / 2;
    out.set('v', Math.atan2(half, (yb + lift - my) / ny) / DEG);
    levels.forEach((yk, k) => {
      if (!(yk < Math.min(ya, yb))) return;
      // y_c − R = y_k:  n_x²·d² − 2·n_y·t·d − (t² − h²) = 0 mit t = m_y − y_k
      const t = my - yk;
      const roots = [];
      if (nx * nx > 1e-12) {
        const disc = t * t - nx * nx * half * half;
        if (disc < 0) return;
        roots.push([(ny * t + Math.sqrt(disc)) / (nx * nx), '+'], [(ny * t - Math.sqrt(disc)) / (nx * nx), '-']);
      } else {
        roots.push([(half * half - t * t) / (2 * t), '+']);
      }
      for (const [d, sign] of roots) {
        const R = ny * d + t;
        const xc = mx + nx * d;
        if (!(R > 0) || Math.abs(R - Math.hypot(half, d)) > 1e-9 * Math.max(1, R) || xc <= xa || xc >= xb) continue;
        out.set(`${k}${sign}`, Math.atan2(half, d) / DEG);
      }
    });
    return out;
  };
  // Lage eines Kreises in (x_A, x_B, ψ) aus seinem Gleitkörper
  const ends = (p) => {
    const half = Math.hypot(p.right.x - p.left.x, p.right.y - p.left.y) / 2;
    const ux = (p.right.x - p.left.x) / (2 * half);
    const uy = (p.right.y - p.left.y) / (2 * half);
    const d = (p.xc - (p.left.x + p.right.x) / 2) * -uy + (p.yc - (p.left.y + p.right.y) / 2) * ux;
    return { ...p, xa: p.left.x, xb: p.right.x, psi: Math.atan2(half, d) / DEG };
  };
  const knick = geo.ground.map((p) => p.x);
  const snap = (x, s) => {
    let best = null;
    for (const k of knick) if (Math.abs(k - x) <= s && Math.abs(k - x) > 1e-12 && (best === null || Math.abs(k - x) < Math.abs(best - x))) best = k;
    return best;
  };
  let best = null;
  for (const start of starts) {
    let cur = ends(start);
    const s0 = [dx / 2, dx / 2, 4];
    let [sa, sb, sp] = s0;
    for (let it = 0; it < 400; it++) {
      let next = null;
      const consider = (cand) => {
        if (cand && better(cand, next)) next = cand;
      };
      for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
          for (let c = -1; c <= 1; c++) {
            if (!a && !b && !c) continue;
            consider(viaEnds(cur.xa + a * sa, cur.xb + b * sb, cur.psi + c * sp));
          }
        }
      }
      const ka = snap(cur.xa, sa);
      const kb = snap(cur.xb, sb);
      if (ka !== null) consider(viaEnds(ka, cur.xb, cur.psi));
      if (kb !== null) consider(viaEnds(cur.xa, kb, cur.psi));
      if (ka !== null && kb !== null) consider(viaEnds(ka, kb, cur.psi));
      // besondere ψ innerhalb des Schritts: darauf setzen; liegt der Kreis schon darauf, entlang weitergehen
      for (const [kind, p] of specialPsi(cur.xa, cur.xb)) {
        const gap = Math.abs(p - cur.psi);
        if (gap > sp) continue;
        if (gap > 1e-9) {
          consider(viaEnds(cur.xa, cur.xb, p));
          continue;
        }
        for (let a = -1; a <= 1; a++) {
          for (let b = -1; b <= 1; b++) {
            if (!a && !b) continue;
            const q = specialPsi(cur.xa + a * sa, cur.xb + b * sb).get(kind);
            if (q !== undefined) consider(viaEnds(cur.xa + a * sa, cur.xb + b * sb, q));
          }
        }
      }
      if (next && better(next, cur)) {
        cur = next;
        sa = Math.min(2 * sa, s0[0]);
        sb = Math.min(2 * sb, s0[1]);
        sp = Math.min(2 * sp, s0[2]);
      } else {
        sa /= 2;
        sb /= 2;
        sp /= 2;
        if (sa < tol && sb < tol && sp < tolPsi) break;
      }
    }
    if (better(cur, best)) best = cur;
  }

  const circle = circleCore(geo, best.xc, best.yc, best.R, cut, true);
  if (!circle) return null;
  circle.search = {
    tested, valid,
    grid: { xMin: box.xMin, xMax: box.xMax, yMin: box.yMin, yMax: box.yMax, rMin, rMax },
    starts: starts.length,
  };
  return circle;
}

// ---------- Unendlich lange Böschung ----------

// Je Schicht, die die Böschungsfläche schneidet (0 < y < H): F = tan φ / tan β trocken, mit Wasser bis OK Gelände
// (1 − γ_w/γ)·tan φ / tan β; bei Hangwasser ('parallel') für die oberste Schicht über einer weiteren mit dem Anteil
// m = (h₁ − d)/h₁ (Gleitfläche an ihrer Unterkante). Massgebend ist die kleinste Zeile. Kohäsion bleibt
// unberücksichtigt (Überschlag). Waagrechter Spiegel: Wasser zählt für eine Schicht, wenn er ihren Teil der
// Böschungsfläche erreicht (y_w > Unterkante des Teils; bei einer Schicht: y_w > 0 wie im Schema).
// Mit Bermen gilt je Schicht der steilste Böschungsteil, den sie schneidet (row.beta); Inf.beta ist der steilste Teil.
export function infiniteSlope(geo) {
  if (!geo || !isNum(geo.beta) || !isNum(geo.H) || !Array.isArray(geo.layers)) return null;
  const parts = Array.isArray(geo.parts) && geo.parts.length ? geo.parts : [{ y0: 0, y1: geo.H, beta: geo.beta }];
  const steepest = (lo, hi) => {
    let b = null;
    for (const p of parts) if (p.y0 < hi - 1e-9 && p.y1 > lo + 1e-9 && (b === null || p.beta > b)) b = p.beta;
    return b === null ? geo.beta : b;
  };
  const gw = isNum(geo.gammaW) && geo.gammaW > 0 ? geo.gammaW : GAMMA_W;
  const water = geo.water || null;
  const kind = water ? water.kind : null;
  const yw = kind === 'level' && isNum(water.depth) ? geo.H - water.depth : null;
  const rows = [];
  let governing = null;
  geo.layers.forEach((l, i) => {
    if (!(i === 0 || l.yTop > 0)) return;
    if (l.yBottom !== null && l.yBottom >= geo.H) return;
    const beta = steepest(Math.max(0, l.yBottom === null ? 0 : l.yBottom), i === 0 ? geo.H : Math.min(geo.H, l.yTop));
    const base = Math.tan(l.phi * DEG) / Math.tan(beta * DEG);
    // γ < γ_w (leichter als Wasser): keine wirksame Normalspannung, F = 0 statt negativ
    const row = { id: l.id, nr: l.nr, phi: l.phi, gamma: l.gamma, c: l.c, beta, Fdry: base, Fwet: Math.max(0, 1 - gw / l.gamma) * base, m: null, Fm: null };
    if (kind === 'parallel' && i === 0 && geo.layers.length > 1 && l.yBottom !== null && isNum(water.depth)) {
      const h1 = l.yTop - l.yBottom;
      row.m = Math.max(0, Math.min(1, (h1 - water.depth) / h1));
      row.Fm = Math.max(0, 1 - (row.m * gw) / l.gamma) * base;
    }
    let use = 'dry';
    if (kind === 'parallel') use = row.m !== null ? 'm' : 'wet';
    else if (kind === 'level' && yw !== null && yw > Math.max(0, l.yBottom === null ? 0 : l.yBottom)) use = 'wet';
    row.case = use;
    row.F = use === 'm' ? row.Fm : use === 'wet' ? row.Fwet : row.Fdry;
    rows.push(row);
    if (!governing || row.F < governing.F - 1e-12) governing = { id: row.id, nr: row.nr, case: use, F: row.F };
  });
  return { rows, beta: Math.max(...parts.map((p) => p.beta)), governing };
}

// ---------- Starrkörperverfahren ----------

// Stützstellen für exakte Integrale stückweise linearer Verläufe zwischen xa und xb: Geländeknicke, Knicke der
// Wasserlinie, Schnitte des Geländes mit Schichtgrenzen, Ränder der Auflast
function wedgeBreaks(geo, xa, xb) {
  const xs = [xa, xb];
  const add = (x) => {
    if (isNum(x) && x > xa + 1e-12 && x < xb - 1e-12) xs.push(x);
  };
  for (const p of geo.ground) add(p.x);
  if (geo.water && Array.isArray(geo.water.line)) for (const p of geo.water.line) add(p.x);
  for (const l of geo.layers) {
    if (l.yBottom === null) continue;
    for (let i = 0; i < geo.ground.length - 1; i++) {
      const a = geo.ground[i];
      const b = geo.ground[i + 1];
      if (a.y === b.y) continue;
      const t = (l.yBottom - a.y) / (b.y - a.y);
      if (t > 0 && t < 1) add(a.x + t * (b.x - a.x));
    }
  }
  if (geo.load) {
    add(geo.load.x1);
    add(geo.load.x2);
  }
  xs.sort((a, b) => a - b);
  return xs;
}

// ∫ max(0, f) für lineares f zwischen p und q
function positivePart(p, q, fp, fq) {
  if (fp >= 0 && fq >= 0) return 0.5 * (q - p) * (fp + fq);
  if (fp <= 0 && fq <= 0) return 0;
  const r = p + ((q - p) * fp) / (fp - fq);
  return fp > 0 ? 0.5 * (r - p) * fp : 0.5 * (q - r) * fq;
}

// Gleitfuge durch den Fuss mit Neigung θ [°]: Abschnitte je Schicht wie Lamellen mit ebener Basis
// (N_i = W_i·cos θ − U_i, R_i = N_i·tan φ_i + c_i·l_i; W_i mit Auflast), T = (G + P)·sin θ, F = R / T
function wedgeAt(geo, thetaDeg) {
  const th = thetaDeg * DEG;
  const tt = Math.tan(th);
  const st = Math.sin(th);
  const ct = Math.cos(th);
  const { H, L, ground, layers } = geo;
  const line = geo.water && Array.isArray(geo.water.line) && geo.water.line.length >= 2 ? geo.water.line : null;
  const gw = isNum(geo.gammaW) && geo.gammaW > 0 ? geo.gammaW : GAMMA_W;
  const load = geo.load && isNum(geo.load.q) && geo.load.q > 0 ? geo.load : null;
  const plane = (x) => (x + L) * tt;
  const col = (x) => soilColumn(layers, plane(x), groundY(ground, x));
  const waterHead = (x) => Math.min(lineY(line, x), groundY(ground, x)) - plane(x);
  // Austritt: erster Schnitt der Fuge mit dem Gelände rechts vom Fuss (Krone oder Berme)
  const exit = planeExit(ground, L, tt);
  if (!exit) return { theta: thetaDeg, F: NaN, exit: null, l: NaN, G: NaN, P: NaN, U: NaN, N: NaN, T: NaN, R: NaN, parts: [] };
  const ye = Math.min(H, exit.y);
  const parts = [];
  let G = 0;
  let P = 0;
  let U = 0;
  let N = 0;
  let Rsum = 0;
  layers.forEach((lay, i) => {
    const top = Math.min(ye, i === 0 ? H : lay.yTop);
    const bottom = Math.max(0, lay.yBottom === null ? 0 : lay.yBottom);
    if (top - bottom <= 1e-12) return;
    const xa = -L + bottom / tt;
    const xb = -L + top / tt;
    const li = (top - bottom) / st;
    const xs = wedgeBreaks(geo, xa, xb);
    let Wsoil = 0;
    let Uint = 0;
    for (let k = 0; k < xs.length - 1; k++) {
      const a = xs[k];
      const b = xs[k + 1];
      if (b - a <= 0) continue;
      Wsoil += 0.5 * (b - a) * (col(a) + col(b));
      if (line) {
        // Knick von min(Wasserlinie, Gelände) einfügen, dann den positiven Teil exakt integrieren
        const pts = [a];
        const ga = lineY(line, a) - groundY(ground, a);
        const gb = lineY(line, b) - groundY(ground, b);
        if (ga * gb < 0) pts.push(a + ((b - a) * ga) / (ga - gb));
        pts.push(b);
        for (let j = 0; j < pts.length - 1; j++) Uint += positivePart(pts[j], pts[j + 1], waterHead(pts[j]), waterHead(pts[j + 1]));
      }
    }
    const Pi = load ? load.q * Math.max(0, Math.min(xb, load.x2) - Math.max(xa, load.x1)) : 0;
    const Wi = Wsoil + Pi;
    const Ui = (gw * Uint) / ct;
    const Ni = Wi * ct - Ui;
    const Ri = Math.max(0, Ni) * Math.tan(lay.phi * DEG) + lay.c * li;
    parts.push({ id: lay.id, nr: lay.nr, l: li, c: lay.c, phi: lay.phi, N: Ni, R: Ri });
    G += Wsoil;
    P += Pi;
    U += Ui;
    N += Ni;
    Rsum += Ri;
  });
  const T = (G + P) * st;
  const F = T > 0 ? Rsum / T : Infinity;
  return { theta: thetaDeg, F, exit: { x: -L + ye / tt, y: ye }, l: ye / st, G, P, U, N, T, R: Rsum, parts };
}

// Erster Schnitt der Ebene y = (x + L)·tan θ mit dem Gelände rechts vom Fuss (−L, 0); null, wenn die Ebene das
// Gelände im Bild nicht mehr erreicht oder schon am Fuss darüber liegt
function planeExit(ground, L, tt) {
  const f = (p) => p.y - (p.x + L) * tt;
  const start = ground.findIndex((p) => Math.abs(p.x + L) <= 1e-9 && Math.abs(p.y) <= 1e-9);
  if (start < 0) return null;
  for (let i = start; i < ground.length - 1; i++) {
    const a = ground[i];
    const b = ground[i + 1];
    const fa = i === start ? 0 : f(a);
    const fb = f(b);
    if (i === start) {
      if (!(fb > 1e-12)) return null; // Fuge steiler als der unterste Böschungsteil
      continue;
    }
    if (fb <= 0) {
      const t = fa > 0 ? fa / (fa - fb) : 0;
      return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
    }
  }
  return null;
}

// Ebene Gleitfuge durch den Fuss (−L, 0) mit Austritt auf der Krone oder einer Berme (erster Schnitt mit dem
// Gelände): θ von der flachsten Fuge (Austritt am Bildrand) bis β im Raster WEDGE_STEP abtasten, um das beste θ mit
// dem Goldenen Schnitt verfeinern. β ist die Neigung des untersten Böschungsteils (steilere Fugen lägen über dem
// Gelände). Liegt das Minimum am Rand θ → β (c = 0: wie unendliche Böschung), gilt der Grenzwert bei θ = β − 1e−5°
// (atLimit, theta = β). Homogen und trocken gilt genau F = ((G+P)·cos θ·tan φ + l·c) / ((G+P)·sin θ).
export function planarWedge(geo) {
  if (!geo || !isNum(geo.H) || !(geo.H > 0) || !isNum(geo.beta) || !isNum(geo.L) || !isNum(geo.xMax) || !Array.isArray(geo.layers) || !geo.layers.length) return null;
  const beta = Array.isArray(geo.parts) && geo.parts.length && isNum(geo.parts[0].beta) ? geo.parts[0].beta : geo.beta;
  const thMin = Math.atan2(geo.H, geo.xMax + geo.L) / DEG;
  const thLim = beta - 1e-5;
  if (!(thLim > thMin)) return null;
  const thetas = [];
  for (let k = Math.ceil(thMin / WEDGE_STEP - 1e-9); k * WEDGE_STEP < thLim - 1e-9; k++) {
    if (k * WEDGE_STEP >= thMin) thetas.push(k * WEDGE_STEP);
  }
  thetas.push(thLim);
  const Fs = thetas.map((t) => wedgeAt(geo, t).F);
  let kb = -1;
  for (let k = 0; k < Fs.length; k++) if (Number.isFinite(Fs[k]) && (kb < 0 || Fs[k] < Fs[kb] - 1e-12)) kb = k;
  if (kb < 0) return null;

  // Goldener Schnitt zwischen den Nachbarn des besten Rasterwerts
  let lo = thetas[Math.max(0, kb - 1)];
  let hi = thetas[Math.min(thetas.length - 1, kb + 1)];
  const g = (Math.sqrt(5) - 1) / 2;
  let x1 = hi - g * (hi - lo);
  let x2 = lo + g * (hi - lo);
  let f1 = wedgeAt(geo, x1).F;
  let f2 = wedgeAt(geo, x2).F;
  for (let it = 0; it < 60; it++) {
    if (f1 <= f2) {
      hi = x2;
      x2 = x1;
      f2 = f1;
      x1 = hi - g * (hi - lo);
      f1 = wedgeAt(geo, x1).F;
    } else {
      lo = x1;
      x1 = x2;
      f1 = f2;
      x2 = lo + g * (hi - lo);
      f2 = wedgeAt(geo, x2).F;
    }
  }
  const tg = f1 <= f2 ? x1 : x2;
  const fg = Math.min(f1, f2);
  let theta = Number.isFinite(fg) && fg < Fs[kb] ? tg : thetas[kb];
  const atLimit = thLim - theta <= 1e-3;
  if (atLimit) theta = thLim;
  const w = wedgeAt(geo, theta);
  const scan = [];
  thetas.forEach((t, k) => {
    if (Math.abs(t - Math.round(t)) < 1e-9 && Number.isFinite(Fs[k])) scan.push({ theta: t, F: Fs[k] });
  });
  return {
    theta: atLimit ? beta : w.theta, F: w.F, exit: w.exit, l: w.l,
    G: w.G, P: w.P, U: w.U, N: w.N, T: w.T, R: w.R,
    parts: w.parts, atLimit, scan,
  };
}

// ---------- Gesamtrechnung ----------

// Liegt der Kreis am Rand der Suche? bottom: Kreisunterkante an der Suchtiefe geo.yMin; side: Mittelpunkt am Rand
// des Suchbereichs (searchBox). Toleranz 1 % von D.
export function searchEdge(geo, circle) {
  if (!geo || !circle || !circle.center || !isNum(circle.R)) return { bottom: false, side: false };
  const box = searchBox(geo);
  const tol = 0.01 * box.D;
  const { x, y } = circle.center;
  return {
    bottom: y - circle.R <= geo.yMin + tol,
    side: x <= box.xMin + tol || x >= box.xMax - tol || y <= box.yMin + tol || y >= box.yMax - tol,
  };
}

// Suche mit Erweiterung: Liegt der beste Kreis am Rand, wird die Geometrie tiefer (eine Böschungshöhe je Runde, bis
// SEARCH_EXTEND.depth·H unter den Fuss) bzw. mit grösserem Suchbereich neu aufgebaut und ab diesem Kreis weiter
// verfeinert (searchCircle mit seeds, ohne neues Raster). Rein reibende Kreise (c = 0 an allen Lamellen) streben zu
// flachen Kreisen mit grossem Radius (Hinweis slShallowC0): für sie wird der Bereich nur einmal vergrössert.
// geo: Geometrie ohne Erweiterung. → { geo, circle, edge } (edge: liegt der Kreis danach noch an einem Rand, der eine
// Warnung verdient?)
function searchExtended(input, geo0, options) {
  let geo = geo0;
  let circle = searchCircle(geo, options);
  if (!circle) return { geo, circle: null, edge: null };
  const first = circle.search;
  let tested = first.tested;
  let valid = first.valid;
  let rounds = 1;
  let deeper = 0;
  let boxScale = 1;
  const frictional = (c) => c.slices.every((sl) => !(sl.c > 0));
  for (let r = 0; r < SEARCH_EXTEND.rounds; r++) {
    const edge = searchEdge(geo, circle);
    const deep = edge.bottom && geo.yMin > -SEARCH_EXTEND.depth * geo.H + 1e-9;
    const limit = frictional(circle) ? 1 + SEARCH_EXTEND.scaleStep : SEARCH_EXTEND.scale;
    const wide = edge.side && boxScale < limit - 1e-9;
    if (!deep && !wide) break;
    const next = geometryFromInput(input, { deeper: deeper + (deep ? 1 : 0), boxScale: boxScale + (wide ? SEARCH_EXTEND.scaleStep : 0) });
    const found = searchCircle(next, { ...options, seeds: [{ xc: circle.center.x, yc: circle.center.y, R: circle.R }] });
    if (!found) break;
    if (deep) deeper += 1;
    if (wide) boxScale += SEARCH_EXTEND.scaleStep;
    tested += found.search.tested;
    valid += found.search.valid;
    rounds++;
    geo = next;
    circle = found;
  }
  const edge = searchEdge(geo, circle);
  const box = searchBox(geo);
  circle.search = {
    tested, valid,
    grid: { xMin: box.xMin, xMax: box.xMax, yMin: box.yMin, yMax: box.yMax, rMin: first.grid.rMin, rMax: Math.max(first.grid.rMax, circle.R) },
    starts: first.starts,
    rounds,
    edge: edge.bottom ? 'bottom' : edge.side ? 'side' : null,
  };
  const warnEdge = edge.bottom || (edge.side && !frictional(circle));
  return { geo, circle, edge: warnEdge ? edge : null };
}

// Böschung nach Schema SL. options: { slices: 30, maxArcStep: 5, gridScale: 1 } (Lamellenzahl, grösster
// Mittelpunktswinkel je Lamelle, Feinheit der Suche; für Tests). Mit model.slope.method = 'sia267' zusätzlich
// sl.design (Bemessungswerte, Schema Design), Freq = 1.0 und die Warnung slFdBelowOne statt slFBelowOne/slFBelowReq.
export function computeSlope(model, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const result = {
    ok: false, errors: [], warnings: [],
    geometry: null, infinite: null, wedge: null, circle: null,
    Freq: null, F: null, governs: null, verdict: null,
  };
  const { input, errors } = slopeInput(model);
  result.errors.push(...errors);
  const rawFreq = model && model.slope && typeof model.slope === 'object' ? model.slope.Freq : undefined;
  // Bemessungswerte nach SIA 267: Grenze 1.0 statt F_erf; sl.design nur in diesem Weg (sonst bleibt SL wie bisher)
  const design = !!(model && model.slope && typeof model.slope === 'object' && model.slope.method === 'sia267');
  result.Freq = input ? input.Freq : design ? SLOPE_SIA267.Freq : blank(rawFreq) ? SLOPE_DEFAULTS.Freq : shown(rawFreq);
  if (design) result.design = input ? input.design : { ...designInfo([], 0), layers: [], qK: null, qD: null };
  if (!input) return result;
  const warn = (code, params = {}) => result.warnings.push({ code, params });

  try {
    // Endet die Suche am Rand, wird der Bereich erweitert (searchExtended); die Geometrie gilt dann mit diesem Bereich
    result.geometry = geometryFromInput(input);
    const found = searchExtended(input, result.geometry, { slices: opts.slices, maxArcStep: opts.maxArcStep, gridScale: opts.gridScale });
    const geo = found.geo;
    result.geometry = geo;
    result.infinite = infiniteSlope(geo);
    result.wedge = planarWedge(geo);
    result.circle = found.circle;

    if (geo.water && geo.water.kind === 'level' && geo.H - geo.water.depth > 0) warn('slWaterAboveToe', { depth: geo.water.depth, H: geo.H });
    const rows = result.infinite ? result.infinite.rows : [];
    if (rows.some((r) => r.c > 0)) warn('slInfiniteNoCohesion');
    if (rows.some((r) => r.c === 0 && r.phi > 0)) warn('slShallowC0', { minWidth: geo.minWidth });
    if (found.edge) warn('slSearchEdge', { bottom: found.edge.bottom, yMin: geo.yMin });

    if (!result.circle) {
      result.errors.push({ code: 'slNoCircle', params: {} });
      return result;
    }
    const F = result.circle.F;
    result.F = F;
    result.governs = 'circle';
    result.verdict = { F, Freq: input.Freq, ok: F >= input.Freq };
    if (design) {
      // F_d < 1 heisst: Nachweis nicht erfüllt (nicht „instabil“ – mit charakteristischen Werten wäre F grösser)
      if (F < input.Freq) warn('slFdBelowOne', { F });
    } else {
      if (F < 1) warn('slFBelowOne', { F });
      if (F < input.Freq) warn('slFBelowReq', { F, Freq: input.Freq });
    }
    result.ok = true;
  } catch (error) {
    result.errors.push({ code: 'slComputeFailed', params: { message: String(error && error.message ? error.message : error) } });
    result.ok = false;
  }
  return result;
}
