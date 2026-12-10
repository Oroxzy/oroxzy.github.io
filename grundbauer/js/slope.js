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
//
// Eigener Gleitkreis (model.slope.ownCircle = { x, y, R }, Wunsch vom 08.12.2026): computeSlope rechnet zusätzlich genau
// diesen Kreis nach Bishop (sl.ownCircle, gleiche Regeln wie die Suche, aber ohne die Mindestbreite b_min). Er ist eine
// Kontrolle neben der Suche: F_min, Urteil und Kopfzeile bleiben beim gesuchten Kreis. Ohne eigenen Kreis fehlt
// sl.ownCircle ganz, das Ergebnis bleibt Zeichen für Zeichen wie bisher.
//
// Freie Gleitfläche (model.slope.freeSurface = true, Entscheide vom 08.12.2026): computeSlope sucht zusätzlich eine
// frei geformte Gleitfläche (Polygonzug) und bewertet sie nach Spencer (Kräfte- und Momentengleichgewicht, parallele
// Zwischenkräfte); massgebend ist dann das kleinere F von Kreis und Fläche (sl.governs = 'free' | 'circle'). Liegt die
// massgebende freie Fläche ganz in Boden mit φ ≤ 5° (FREE_COHESIVE_PHI; mit SIA 267 φ_d), steht der Hinweis
// slFreeCohesive dabei. Ohne Umschalter fehlt sl.free ganz und die Fläche wird nicht gesucht.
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
// Eigener Kreis: kleiner als F der Suche heisst um mehr als lower kleiner (darunter Rundung: mit vier Nachkommastellen
// sind die beiden Zahlen dann sicher verschieden)
export const OWN_CIRCLE = Object.freeze({ lower: 1e-4 });
// Gründe, warum ein eigener Kreis keinen gültigen Gleitkörper bildet (Meldung slOwnCircleInvalid, messages-slope.js)
export const OWN_CIRCLE_REASONS = Object.freeze(['input', 'cuts', 'above', 'empty', 'drive', 'mAlpha', 'water', 'iteration', 'other']);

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
// { deeper: zusätzliche Suchtiefe in Böschungshöhen, boxScale: Grösse des Suchbereichs, span: [x0, x1] – das Bild
// reicht mindestens von x0 bis x1 (eigener Kreis, der über die Bildgrenzen der Suche hinausreicht) }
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
  let xMin = Math.floor((box.xMin - Math.sqrt(a * (a + 2 * box.yMax))) / step) * step;
  let xMax = Math.ceil((box.xMax + Math.sqrt((H - yMin) * (2 * box.yMax - H - yMin))) / step) * step;
  // eigener Kreis: Bild bis über seine Enden hinaus (die Enden des Geländes und der Wasserlinie sind waagrecht, im
  // bisherigen Bild ändert sich nichts)
  if (Array.isArray(ext.span) && isNum(ext.span[0]) && isNum(ext.span[1])) {
    xMin = Math.min(xMin, (Math.floor(ext.span[0] / step) - 1) * step);
    xMax = Math.max(xMax, (Math.ceil(ext.span[1] / step) + 1) * step);
  }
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
// why (nur eigener Kreis, sonst null): { reason } – warum der Gleitkörper ungültig ist (OWN_CIRCLE_REASONS)
const fail = (why, reason) => {
  if (why) why.reason = reason;
  return null;
};
function slipBody(geo, xc, yc, R, left, right, cut, detail, why = null) {
  const xs = sliceBounds(geo, xc, yc, R, left.x, right.x, cut);
  const sliver = SLIVER * (right.x - left.x);
  const m = xs.length - 1;
  if (m < 1) return fail(why, 'empty');
  const { ground, layers } = geo;
  const line = geo.water && Array.isArray(geo.water.line) && geo.water.line.length >= 2 ? geo.water.line : null;
  const gw = isNum(geo.gammaW) && geo.gammaW > 0 ? geo.gammaW : GAMMA_W;
  const load = geo.load && isNum(geo.load.q) && geo.load.q > 0 ? geo.load : null;
  const tab = layerTable(layers);
  // Auftrieb grösser als Gewicht geht nur mit Boden leichter als Wasser. Sonst ist U > W allein die Diskretisierung
  // (W nach Simpson, u in der Mitte; unter dem Kreisbogen W − U ≈ −γ_w·b³/(24R)): kappen statt den Kreis verwerfen
  // (Prüfrunde 10.12.2026: mit γ = 10 fiel fast jeder Kreis unter Wasser weg, F zu hoch oder kein Kreis)
  const lighter = line !== null && layers.some((l) => isNum(l.gamma) && l.gamma < gw - 1e-9);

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
    if (Number.isNaN(gL + gM + gR + bL + bM + bR)) return fail(why, 'other');
    if (gL < bL - 1e-7 || gM <= bM + 1e-9 || gR < bR - 1e-7) return fail(why, 'above');

    // Bodengewicht mit Gesamtwichte, Simpson über die Lamelle (links, Mitte, rechts)
    const wL = soilColumn(layers, bL, gL, tab);
    const wM = soilColumn(layers, bM, gM, tab);
    const wR = soilColumn(layers, bR, gR, tab);
    if (Number.isNaN(wL + wM + wR)) return fail(why, 'other');
    const W = (b * (wL + 4 * wM + wR)) / 6;
    const P = load ? load.q * Math.max(0, Math.min(xR, load.x2) - Math.max(xL, load.x1)) : 0;
    const V = W + P;
    if (V <= 1e-9) continue; // ohne messbares Gewicht (Splitter am Rand des Gleitkörpers): kein Beitrag

    // Basis in genau einer Schicht (Grenzen an den Schnitten Kreis/Schichtgrenze sind eingefügt)
    const k = layerAt(layers, bM + 1e-7, tab);
    if (k < 0 || !inLayer(layers, k, bL) || !inLayer(layers, k, bR)) return fail(why, 'other');
    const s = (xM - xc) / R;
    if (Math.abs(s) >= 1) return fail(why, 'other');
    const c = Math.sqrt(Math.max(0, 1 - s * s));

    // Porenwasserdruck an der Basis, Wasserlinie am Gelände gekappt
    let u = 0;
    if (line) {
      const yw = lineY(line, xM);
      if (Number.isNaN(yw)) return fail(why, 'other');
      u = gw * Math.max(0, Math.min(yw, gM) - bM);
    }
    const U = u * b;
    let eff = V - U;
    if (lighter && eff < -1e-6) return fail(why, 'water');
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
  if (count < 2) return fail(why, 'empty');
  if (sumDrive <= 1e-9) return fail(why, 'drive');

  // Fixpunktiteration (ohne Scherwiderstand F = 0)
  let F = 0;
  const iterations = [];
  if (shear) {
    F = BISHOP.F0;
    iterations.push(F);
    let converged = false;
    for (let it = 1; it <= BISHOP.maxIterations; it++) {
      const res = bishopResist(count, num, sinA, cosA, tanP, F);
      if (res < 0) return fail(why, 'mAlpha');
      const raw = res / sumDrive;
      if (!Number.isFinite(raw) || raw <= 0) return fail(why, 'iteration');
      if (Math.abs(raw - F) <= BISHOP.tolerance * Math.max(1, raw)) {
        F = raw;
        iterations.push(F);
        converged = true;
        break;
      }
      F = 0.5 * (F + raw); // gedämpft gegen Zweipunktschwingungen
      iterations.push(F);
    }
    if (!converged) return fail(why, 'iteration');
    if (bishopResist(count, num, sinA, cosA, tanP, F) < 0) return fail(why, 'mAlpha');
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
// dem Gelände); der mit der kleinsten Sicherheit zählt (Desktop BerechneKreisIntern).
// why (nur eigener Kreis, sonst null): ohne Mindestbreite b_min; ist kein Gleitkörper gültig, steht in why.reason der
// Grund (OWN_CIRCLE_REASONS): ein Grund aus dem Gleitkörper selbst vor „Bogen nicht unter dem Gelände“, sonst der des
// breitesten Paars von Schnitten. Die Suche gibt why nicht mit und rechnet wie bisher.
function circleCore(geo, xc, yc, R, cut, detail, why = null) {
  if (!geo || !Array.isArray(geo.ground) || geo.ground.length < 2 || !Array.isArray(geo.layers) || !geo.layers.length) return fail(why, 'other');
  if (!isNum(xc) || !isNum(yc) || !isNum(R) || R <= 0) return fail(why, 'input');
  const cuts = circleGroundCuts(geo.ground, xc, yc, R);
  if (cuts.length < 2) return fail(why, 'cuts');
  const minWidth = why ? 0 : isNum(geo.minWidth) ? geo.minWidth : 0;
  let best = null;
  let failed = null; // { reason, width, body } des aussagekräftigsten ungültigen Paars (nur mit why)
  const note = (reason, width, body) => {
    if (!failed || (body && !failed.body) || (body === failed.body && width > failed.width)) failed = { reason, width, body };
  };
  for (let i = 0; i < cuts.length - 1; i++) {
    const left = cuts[i];
    const right = cuts[i + 1];
    if (right.x - left.x < minWidth) continue;
    if (!arcBelowGround(geo.ground, xc, yc, R, left.x, right.x, cut.n)) {
      if (why) note('above', right.x - left.x, false);
      continue;
    }
    const local = why ? { reason: null } : null;
    const body = slipBody(geo, xc, yc, R, left, right, cut, detail, local);
    if (!body && why) note(local.reason || 'other', right.x - left.x, true);
    if (body && (!best || body.F < best.F - 1e-9)) best = body;
  }
  if (!best && why) why.reason = failed ? failed.reason : 'above';
  return best;
}

// Einzelner Kreis mit allen Lamellen (Schema Circle, search = null); null, wenn der Kreis keinen gültigen
// Gleitkörper bildet. options.slices: Anzahl gleich breiter Lamellen (Standard 30); options.maxArcStep:
// grösster Mittelpunktswinkel je Lamelle in Grad (Standard SLICE_ARC.maxArcStep, 0 = nur Grenzen wie Desktop).
// options.anyWidth: true = ohne die Mindestbreite geo.minWidth (eigener Kreis); options.why: Objekt, in das bei einem
// ungültigen Kreis der Grund geschrieben wird ({ reason }, OWN_CIRCLE_REASONS; nur mit anyWidth).
export function analyseCircle(geo, xc, yc, R, options = {}) {
  const o = options && typeof options === 'object' ? options : {};
  if (!o.anyWidth) return circleCore(geo, xc, yc, R, slicing(o), true);
  const why = o.why && typeof o.why === 'object' ? o.why : {};
  why.reason = null;
  return circleCore(geo, xc, yc, R, slicing(o), true, why);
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
// (nur Verfeinerung ab diesen Kreisen, ohne Raster; für die Erweiterung des Suchbereichs in computeSlope), collect:
// Liste, in die das Ende jeder Verfeinerung { xc, yc, R, F, left, right } geschrieben wird (Startflächen der freien Gleitfläche;
// ändert die Suche nicht).
// → Circle (mit search) oder null
export function searchCircle(geo, options = {}) {
  if (!geo || !isNum(geo.H) || !isNum(geo.L) || !isNum(geo.yMin) || !Array.isArray(geo.ground) || geo.ground.length < 2) return null;
  const cut = slicing(options);
  const scale = options && isNum(options.gridScale) && options.gridScale > 0 ? options.gridScale : 1;
  const seeds = options && Array.isArray(options.seeds) ? options.seeds.filter((p) => p && isNum(p.xc) && isNum(p.yc) && isNum(p.R)) : null;
  const collect = options && Array.isArray(options.collect) ? options.collect : null;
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
    // Kreise am Ende jeder Verfeinerung (lokale Minima) als Startflächen der freien Gleitfläche; nur mit options.collect
    if (collect) collect.push({ xc: cur.xc, yc: cur.yc, R: cur.R, F: cur.F, left: cur.left, right: cur.right });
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

// ---------- Freie Gleitfläche nach Spencer ----------
//
// Gleitfläche als Polygonzug (Knoten von links nach rechts: Austritt → Eintritt, beide auf dem Gelände), Lamellen wie
// bei Bishop (gleiche Regeln für Gewicht, Auflast, Wasser, Schicht an der Basis, Splitter), aber gerade Basis je
// Lamelle. Bewertet nach Spencer (1967): Kräfte- und Momentengleichgewicht; die Zwischenkräfte aller Lamellen sind
// parallel und um θ gegen die Waagrechte geneigt. Je Lamelle (V = W + P, l = b / cos α, Gleitrichtung nach links):
//   Q_i = [c·l/F + (V·cos α − u·l)·tan φ/F − V·sin α] / m_θ,   m_θ = cos(α − θ)·(1 + tan(α − θ)·tan φ/F)
// Q_i ist die Resultierende der beiden Zwischenkräfte an der Lamelle, wirkt durch die Mitte der Basis (x_i, y_i) und
// zeigt in Gleitrichtung (−cos θ, −sin θ). Gleichgewicht des ganzen Körpers:
//   Kräfte:   Σ Q_i = 0                                  → F_f(θ)
//   Momente:  Σ Q_i·[(x_i − x_0)·sin θ − (y_i − y_0)·cos θ] = 0   → F_m(θ)   (um einen festen Punkt (x_0, y_0))
// Gesucht ist θ mit F_f(θ) = F_m(θ) (Sekante, sonst Abtasten und Einschachteln); dann ist F = F_f = F_m. Der Punkt
// (x_0, y_0) ändert die Lösung nicht (mit Σ Q_i = 0 ist das Moment um jeden Punkt gleich); er liegt beim Mittelpunkt des
// Kreises durch Austritt, tiefsten Punkt unter der Sehne und Eintritt (für eine gute Kondition), bei flachen Flächen
// eine halbe Sehnenlänge über der Sehnenmitte. Ungültig, wenn ein m_θ ≤ 1e−9 wird (wie m_α bei Bishop), wenn es kein
// θ mit |θ| ≤ SPENCER.maxTheta gibt oder F ≤ 0. Zwischenkraft an der Grenze rechts der Lamelle k:
// Z_k = Z_(k−1) + Q_k, Z_0 = 0 am Austritt; am Eintritt ist Z = Σ Q = 0 (Kontrolle). Z > 0: Druck.
// Quelle der Formel: Spencer, E. (1967), Géotechnique 17(1), 11–26; gleich in USACE EM 1110-2-1902 (2003), Anhang C.
// Zulässig ist ein Polygonzug, dessen Neigung α vom Austritt zum Eintritt nie abnimmt (kein Knick nach oben in den
// Gleitkörper), mit |α| ≤ 85°, ganz unter dem Gelände, im Bild (x_min … x_max, y ≥ y_min), mindestens b_min breit,
// mindestens t_min = b_min / 5 dick (grösster lotrechter Abstand Gelände − Fläche; freeMinThickness) und mit keinem
// Abschnitt steiler als die Bruchkeile nach Rankine: α ≤ 45° + φ/2 (aktiv, zum Eintritt) und α ≥ −(45° − φ/2) (passiv,
// zum Austritt), φ der Schicht in der Mitte des Abschnitts. Ohne diese Grenzwinkel fand die Suche in reinem Ton
// (φ = 0) Flächen mit fast lotrechten Enden, für die Spencer mehrere, teils unsinnige Lösungen hat (fachlich zu
// bestätigende Annahme, 08.12.2026).
// Die Suche bewertet grob mit Janbu (vereinfacht, korrigiert mit f0; schnell, nur intern) und verfeinert die besten
// Flächen mit Spencer als Zielfunktion.

// Regeln der freien Fläche: steilster Abschnitt [°]
export const FREE_SURFACE = Object.freeze({ maxAlpha: 85 });
// Hinweis slFreeCohesive: massgebende freie Fläche mit φ (mit SIA 267 φ_d) höchstens so gross [°] an allen
// Lamellenbasen, d. h. Boden mit fast nur Kohäsion (φ = 0 ist in der App nicht eingebbar, LIMITS.phi ab 0.1°)
export const FREE_COHESIVE_PHI = 5;
// Spencer: Toleranz für F_f = F_m (relativ; in der Suche searchTolerance); höchstens maxIterations Schritte für θ;
// |θ| ≤ maxTheta [°]; Nenner m_θ grösser als minDen; scan: Schrittweite [°] beim Abtasten von θ, wenn die Sekante
// nicht zum Ziel führt; Zug (nur Suche und analysePolyline ohne anyWidth; Prüfung wie Duncan & Wright, SLOPE/W):
// Σ negative / Σ positive effektive Basis-Normalkräfte N′ höchstens tensionN, −E_min / E_max höchstens tensionE; bei
// θ < 0 oder zu viel Zug gilt die zulässige Lösung mit dem kleinsten Zug (spencerSolve). Gemessen an Spencer am
// Bishop-Kreis (83 Kreise, β 20–60°, c 3–30, φ 0.1–30°): Lösung mit θ > 0 N ≤ 0.036, E ≤ 0.45; mit θ < 0 N ≥ 0.075,
// E ≥ 0.73 – die Grenzen lassen alle Kreise zu. Fachlich zu bestätigende Annahme (08.12.2026).
export const SPENCER = Object.freeze({
  tolerance: 1e-9, searchTolerance: 1e-7, maxIterations: 60, maxTheta: 60, minDen: 1e-9, scan: 5,
  tensionN: 0.05, tensionE: 0.5,
});
// Zugriss (Duncan & Wright): Hat eine freie Fläche zu viel Zug (Grenzen oben), entsteht am oberen Ende ein lotrechter
// Riss, statt dass die Fläche sofort wegfällt. Er liegt dort, wo die Zwischenkraft E der Lösung (nächst θ0, ohne
// Prüfung) zum Eintritt hin negativ wird (Nulldurchgang), höchstens aber so tief, wie die Zugzone nach Rankine reicht
// (σ′_v·K_a − 2·c·√K_a ≤ 0 bis zum Rissgrund, bei einer Schicht z ≤ z_0 = 2·c / (γ·tan(45° − φ/2))); der Gleitkörper
// endet am Riss und wird neu gerechnet, mit derselben Zugprüfung, höchstens rounds Mal (der Riss wandert dabei nur zum
// Austritt hin). Ein Riss flacher als minDepth [m] zählt nicht. Wasser im Riss bis zum Wasserspiegel: waagrechte Kraft
// P_w = ½·γ_w·h_w² auf die letzte Lamelle, Angriff h_w / 3 über dem Rissgrund. Fachlich zu bestätigende Annahme
// (09.12.2026).
export const CRACK = Object.freeze({ rounds: 3, minDepth: 0.01 });
// Suche: Abschnitte der Startflächen (segments) und nach der Verfeinerung (refine); Startflächen aus Kreisen (circles:
// die besten so vielen); Grobsuche mit Janbu ab step·D bis unter roughTol·D; dann mit Spencer: die spencer besten
// Enden der Grobsuche, dazu der gesuchte Kreis und die Flächen entlang der Schichtgrenzen (als Startflächen), ab
// spencerStep·D bis unter spencerTol·D; die besten refineBest davon verfeinert (refine Abschnitte) und ab
// refineStep·D bis unter tol·D weiter; höchstens maxSweeps Durchgänge je Mustersuche
export const FREE_SEARCH = Object.freeze({
  segments: 6, refine: 12, circles: 2, refineBest: 2, step: 0.1, roughTol: 0.01, spencer: 2, spencerStep: 0.05,
  spencerTol: 0.004, refineStep: 0.02, tol: 1e-3, maxSweeps: 300,
});
// Grobbewertung nach Janbu (nur in der Suche): Iteration wie Bishop; b1 des Korrekturfaktors f0 (Janbu 1973)
const JANBU = Object.freeze({ F0: 1.5, tolerance: 1e-6, maxIterations: 100, b1: Object.freeze({ c: 0.69, phi: 0.31, cphi: 0.5 }) });
const janbuFactor = (r, b1) => 1 + b1 * (r - 1.4 * r * r);

// Höhen aller Schichtgrenzen (zwischengespeichert)
const levelCache = new WeakMap();
function layerLevels(layers) {
  let out = levelCache.get(layers);
  if (out) return out;
  out = [];
  layers.forEach((l, i) => {
    for (const y of [i > 0 ? l.yTop : null, l.yBottom]) if (isNum(y) && !out.some((v) => Math.abs(v - y) <= 1e-12)) out.push(y);
  });
  out.sort((a, b) => a - b);
  levelCache.set(layers, out);
  return out;
}

// Lamellengrenzen der Fläche: n gleich breite, dazu Knoten, Geländeknicke, Schnitte mit den Schichtgrenzen und die
// Ränder der Auflast (wie sliceBounds; in jeder Lamelle sind Gelände und Basis dann gerade)
function polyBounds(geo, nodes, n) {
  const x0 = nodes[0].x;
  const x1 = nodes[nodes.length - 1].x;
  const xs = [];
  for (let i = 0; i <= n; i++) xs.push(x0 + ((x1 - x0) * i) / n);
  const inner = (x) => {
    if (isNum(x) && x > x0 + 1e-9 && x < x1 - 1e-9) xs.push(x);
  };
  for (const p of nodes) inner(p.x);
  for (const p of geo.ground) inner(p.x);
  for (const y of layerLevels(geo.layers)) {
    for (let j = 0; j < nodes.length - 1; j++) {
      const a = nodes[j];
      const b = nodes[j + 1];
      if ((a.y - y) * (b.y - y) < 0) inner(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
  }
  if (geo.load) {
    inner(geo.load.x1);
    inner(geo.load.x2);
  }
  xs.sort((a, b) => a - b);
  const out = [];
  for (const x of xs) if (!out.length || Math.abs(x - out[out.length - 1]) > 1e-9) out.push(x);
  return out;
}

// Mindestdicke des Gleitkörpers einer freien Fläche: t_min = b_min / 5 = max(0.2 m, 10 % der Höhe des niedrigsten
// Böschungsteils) – analog zu b_min = max(1 m, 50 %). Ohne sie findet die Suche bei c = 0 eine entartete Fläche dicht
// unter der Oberfläche (F → F_∞); das oberflächliche Abrutschen deckt schon die unendlich lange Böschung ab.
// Fachlich zu bestätigende Annahme (08.12.2026).
export const freeMinThickness = (geo) => (geo && isNum(geo.minWidth) && geo.minWidth > 0 ? geo.minWidth / 5 : 0);

// Dicke des Gleitkörpers: grösster lotrechter Abstand Gelände − Fläche (an den Knoten und den Geländeknicken
// dazwischen; beide sind stückweise gerade, das Maximum liegt an einem dieser Punkte)
function polyThickness(geo, nodes) {
  const x0 = nodes[0].x;
  const x1 = nodes[nodes.length - 1].x;
  let t = 0;
  let j = 0;
  const at = (x) => {
    while (j < nodes.length - 2 && nodes[j + 1].x < x) j++;
    const a = nodes[j];
    const b = nodes[j + 1];
    return a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x);
  };
  const xs = [...nodes.map((p) => p.x), ...geo.ground.map((p) => p.x).filter((x) => x > x0 && x < x1)].sort((a, b) => a - b);
  for (const x of xs) {
    const g = groundY(geo.ground, x);
    if (isNum(g)) t = Math.max(t, g - at(x));
  }
  return t;
}

// Regeln der Suche für die freie Fläche: b_min, t_min und die Grenzwinkel nach Rankine
const searchRules = (geo) => ({ minWidth: geo.minWidth, minThickness: freeMinThickness(geo), rankine: true });

// Ist der Polygonzug zulässig (ohne die Lamellen)? Immer: Enden auf dem Gelände, x streng steigend, |α| ≤ 85°, α nimmt
// nach rechts nie ab, im Bild. rules (null = nur diese): minWidth (b_min), minThickness (t_min), rankine (jeder
// Abschnitt zwischen −(45° − φ/2) und 45° + φ/2, φ der Schicht in seiner Mitte: nicht steiler als der passive bzw.
// aktive Bruchkeil nach Rankine)
function polyAdmissible(geo, nodes, rules = null) {
  const k = nodes.length;
  if (k < 2) return false;
  const maxT = Math.tan(FREE_SURFACE.maxAlpha * DEG);
  let prev = -Infinity;
  for (let i = 0; i < k; i++) {
    const p = nodes[i];
    if (!isNum(p.x) || !isNum(p.y) || p.x < geo.xMin - 1e-9 || p.x > geo.xMax + 1e-9 || p.y < geo.yMin - 1e-9) return false;
    if (i === 0) continue;
    const a = nodes[i - 1];
    const dx = p.x - a.x;
    if (!(dx > 1e-6)) return false;
    const t = (p.y - a.y) / dx;
    if (Math.abs(t) > maxT) return false;
    if (t < prev - 1e-9) return false; // Knick nach oben in den Gleitkörper
    prev = t;
  }
  for (const p of [nodes[0], nodes[k - 1]]) {
    const g = groundY(geo.ground, p.x);
    // mit Zugriss (rules.crack) endet der Gleitkörper am Riss: das obere Ende liegt unter dem Gelände
    if (p === nodes[k - 1] && rules && rules.crack ? !(g > p.y + 1e-6) : !(Math.abs(g - p.y) <= 1e-6)) return false;
  }
  if (!rules) return true;
  if (isNum(rules.minWidth) && nodes[k - 1].x - nodes[0].x < rules.minWidth - 1e-9) return false;
  if (isNum(rules.minThickness) && rules.minThickness > 0 && polyThickness(geo, nodes) < rules.minThickness - 1e-9) return false;
  if (rules.rankine && !rankineOk(geo, nodes)) return false;
  return true;
}

// Grenzwinkel nach Rankine: kein Abschnitt steiler als der aktive Keil (45° + φ/2, Gleitkörper steigt zum Eintritt)
// bzw. der passive Keil (45° − φ/2, Gleitkörper fällt zum Austritt); φ der Schicht in der Mitte des Abschnitts
function rankineOk(geo, nodes) {
  const tab = layerTable(geo.layers);
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1];
    const b = nodes[i];
    const alpha = Math.atan2(b.y - a.y, b.x - a.x) / DEG;
    const k = layerAt(geo.layers, (a.y + b.y) / 2 + 1e-7, tab);
    const phi = k >= 0 ? geo.layers[k].phi : 0;
    if (alpha > 45 + phi / 2 + 1e-7 || alpha < -(45 - phi / 2) - 1e-7) return false;
  }
  return true;
}

// Lamellen unter dem Polygonzug (gleiche Regeln wie Bishop). → Daten für Janbu und Spencer oder null (why.reason wie
// OWN_CIRCLE_REASONS). detail: zusätzlich die Zeilen für das Ergebnis.
function polySlices(geo, nodes, n, detail, why = null) {
  const xs = polyBounds(geo, nodes, n);
  const m = xs.length - 1;
  if (m < 1) return fail(why, 'empty');
  const exit = nodes[0];
  const entry = nodes[nodes.length - 1];
  const sliver = SLIVER * (entry.x - exit.x);
  const { ground, layers } = geo;
  const line = geo.water && Array.isArray(geo.water.line) && geo.water.line.length >= 2 ? geo.water.line : null;
  const gw = isNum(geo.gammaW) && geo.gammaW > 0 ? geo.gammaW : GAMMA_W;
  const load = geo.load && isNum(geo.load.q) && geo.load.q > 0 ? geo.load : null;
  const tab = layerTable(layers);
  // Auftrieb grösser als Gewicht geht nur mit Boden leichter als Wasser. Sonst ist U > W allein die Diskretisierung
  // (W nach Simpson, u in der Mitte; unter dem Kreisbogen W − U ≈ −γ_w·b³/(24R)): kappen statt den Kreis verwerfen
  // (Prüfrunde 10.12.2026: mit γ = 10 fiel fast jeder Kreis unter Wasser weg, F zu hoch oder kein Kreis)
  const lighter = line !== null && layers.some((l) => isNum(l.gamma) && l.gamma < gw - 1e-9);

  const d = {
    count: 0,
    b: new Float64Array(m), V: new Float64Array(m), u: new Float64Array(m), num: new Float64Array(m),
    sinA: new Float64Array(m), cosA: new Float64Array(m), tanP: new Float64Array(m), c: new Float64Array(m),
    x: new Float64Array(m), y: new Float64Array(m),
    sumDrive: 0, sumW: 0, sumP: 0, sumU: 0, shear: false, hasC: false, hasPhi: false,
    rows: detail ? [] : null,
  };
  let j = 0;
  for (let i = 0; i < m; i++) {
    const xL = xs[i];
    const xR = xs[i + 1];
    const b = xR - xL;
    if (b <= 1e-9) continue;
    const xM = (xL + xR) / 2;
    while (j < nodes.length - 2 && nodes[j + 1].x <= xM) j++;
    const A = nodes[j];
    const B = nodes[j + 1];
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const len = Math.hypot(dx, dy);
    const s = dy / len;
    const c = dx / len;
    if (b / c <= sliver) continue;
    const baseY = (x) => A.y + ((x - A.x) * dy) / dx;
    const e = Math.min(1e-7, b * 1e-6);
    const xa = xL + e;
    const xb = xR - e;
    const gL = groundY(ground, xa);
    const gM = groundY(ground, xM);
    const gR = groundY(ground, xb);
    const bL = baseY(xa);
    const bM = baseY(xM);
    const bR = baseY(xb);
    if (Number.isNaN(gL + gM + gR + bL + bM + bR)) return fail(why, 'other');
    if (gL < bL - 1e-7 || gM <= bM + 1e-9 || gR < bR - 1e-7) return fail(why, 'above');

    // Bodengewicht mit Gesamtwichte, Simpson über die Lamelle (wie Bishop)
    const wL = soilColumn(layers, bL, gL, tab);
    const wM = soilColumn(layers, bM, gM, tab);
    const wR = soilColumn(layers, bR, gR, tab);
    if (Number.isNaN(wL + wM + wR)) return fail(why, 'other');
    const W = (b * (wL + 4 * wM + wR)) / 6;
    const P = load ? load.q * Math.max(0, Math.min(xR, load.x2) - Math.max(xL, load.x1)) : 0;
    const V = W + P;
    if (V <= 1e-9) continue;

    const k = layerAt(layers, bM + 1e-7, tab);
    if (k < 0 || !inLayer(layers, k, bL) || !inLayer(layers, k, bR)) return fail(why, 'other');

    let u = 0;
    if (line) {
      const yw = lineY(line, xM);
      if (Number.isNaN(yw)) return fail(why, 'other');
      u = gw * Math.max(0, Math.min(yw, gM) - bM);
    }
    const U = u * b;
    let eff = V - U;
    if (lighter && eff < -1e-6) return fail(why, 'water');
    eff = Math.max(0, eff);

    const lay = layers[k];
    const tp = Math.tan(lay.phi * DEG);
    const q = d.count;
    d.b[q] = b;
    d.V[q] = V;
    d.u[q] = u;
    d.num[q] = lay.c * b + eff * tp;
    d.sinA[q] = s;
    d.cosA[q] = c;
    d.tanP[q] = tp;
    d.c[q] = lay.c;
    d.x[q] = xM;
    d.y[q] = bM;
    d.sumDrive += V * (s / c);
    d.sumW += W;
    d.sumP += P;
    d.sumU += U;
    if (lay.c > 0 || (lay.phi > 0 && eff > 0)) d.shear = true;
    if (lay.c > 0) d.hasC = true;
    if (lay.phi > 0) d.hasPhi = true;
    if (detail) {
      d.rows.push({
        xL, xR, xM, b, yG: gM, yB: bM, h: gM - bM,
        alpha: Math.atan2(dy, dx) / DEG, sinA: s, cosA: c, tanA: s / c,
        W, P, u, U,
        id: lay.id, nr: lay.nr, phi: lay.phi, c: lay.c,
      });
    }
    d.count++;
  }
  if (d.count < 2) return fail(why, 'empty');
  if (d.sumDrive <= 1e-9) return fail(why, 'drive');
  return d;
}

// Grobbewertung nach Janbu (vereinfacht, korrigiert mit f0 = 1 + b1·(d/L − 1.4·(d/L)²), d/L höchstens 1/2.8, wo f0
// am grössten ist) – nur als schnelle Zielfunktion der Grobsuche. → F oder null
function janbuRough(d, nodes) {
  if (!d.shear) return 0;
  const resistAt = (F) => {
    let sum = 0;
    for (let i = 0; i < d.count; i++) {
      const ma = d.cosA[i] + (d.sinA[i] * d.tanP[i]) / F;
      if (!(ma > 1e-9) || !Number.isFinite(ma)) return -1;
      sum += d.num[i] / (d.cosA[i] * ma);
    }
    return Number.isFinite(sum) && sum >= 0 ? sum : -1;
  };
  let F0 = JANBU.F0;
  let converged = false;
  for (let it = 1; it <= JANBU.maxIterations; it++) {
    const res = resistAt(F0);
    if (res < 0) return null;
    const raw = res / d.sumDrive;
    if (!Number.isFinite(raw) || raw <= 0) return null;
    if (Math.abs(raw - F0) <= JANBU.tolerance * Math.max(1, raw)) {
      F0 = raw;
      converged = true;
      break;
    }
    F0 = 0.5 * (F0 + raw);
  }
  if (!converged || resistAt(F0) < 0) return null;
  const exit = nodes[0];
  const entry = nodes[nodes.length - 1];
  const cx = entry.x - exit.x;
  const cy = entry.y - exit.y;
  const L = Math.hypot(cx, cy);
  let dist = 0;
  for (const p of nodes) dist = Math.max(dist, (cy * (p.x - exit.x) - cx * (p.y - exit.y)) / L);
  const soil = d.hasC && !d.hasPhi ? 'c' : d.hasPhi && !d.hasC ? 'phi' : 'cphi';
  return janbuFactor(Math.min(dist / L, 1 / 2.8), JANBU.b1[soil]) * F0;
}

// Bezugspunkt der Momente: Mittelpunkt des Kreises durch Austritt, tiefsten Punkt unter der Sehne und Eintritt; ist
// die Fläche fast eben (Radius über 10 Sehnenlängen), eine halbe Sehnenlänge über der Sehnenmitte
function momentPoint(nodes) {
  const a = nodes[0];
  const c = nodes[nodes.length - 1];
  const cx = c.x - a.x;
  const cy = c.y - a.y;
  const L = Math.hypot(cx, cy);
  let dist = 0;
  let b = null;
  for (const p of nodes) {
    const t = (cy * (p.x - a.x) - cx * (p.y - a.y)) / L;
    if (t > dist) {
      dist = t;
      b = p;
    }
  }
  const above = { x: (a.x + c.x) / 2 - (cy / L) * 0.5 * L, y: (a.y + c.y) / 2 + (cx / L) * 0.5 * L };
  if (!b || dist < 1e-6 * L) return above;
  const det = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(det) < 1e-12) return above;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const x = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / det;
  const y = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / det;
  return Math.hypot(x - a.x, y - a.y) > 10 * L ? above : { x, y };
}

// Spencer für die Lamellen d: Lösung (F, θ) mit F_f(θ) = F_m(θ) bis auf tolerance (relativ). guess: { F, theta [rad] }
// als Start (Suche).
// → { F, theta [rad], Ff, Fm, point, iterations: [{ theta [rad], Ff, Fm }] (in Rechenreihenfolge, die letzte Zeile ist
// die Lösung), tension: { N, E, ok } } oder null (why.reason 'mAlpha' | 'iteration' | 'tension'). Gibt es mehrere
// Lösungen, gilt die mit θ am nächsten beim Start (θ0 = 0 bzw. guess.theta); mit check (Zug, tensionAt): verletzt diese die
// Grenzen oder ist θ < 0, gilt die zulässige mit dem kleinsten Zug, sonst keine ('tension').
function spencerSolve(d, nodes, guess = null, why = null, tolerance = SPENCER.tolerance, check = false) {
  const n = d.count;
  const { sinA, cosA, tanP, b, V, u, c } = d;
  // Zähler ohne 1/F und Antrieb: A_i = c·l + (V·cos α − u·l)·tan φ, D_i = V·sin α (l = b / cos α)
  const A = new Float64Array(n);
  const D = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const l = b[i] / cosA[i];
    A[i] = c[i] * l + (V[i] * cosA[i] - u[i] * l) * tanP[i];
    D[i] = V[i] * sinA[i];
  }
  // Wasser im Zugriss (d.ext): waagrechte Kraft H zum Austritt hin auf die letzte Lamelle. In ihrem Gleichgewicht
  // N = V·cos α − Q·sin(α − θ) − H·sin α, S = V·sin α + Q·cos(α − θ) + H·cos α → A − H·sin α·tan φ, D + H·cos α. Sie greift
  // am Riss an (Höhe yH), nicht an der Basismitte: im Momentengleichgewicht Σ Q·arm + H·(yH − y_Basis) = 0.
  const ext = d.ext && isNum(d.ext.H) && d.ext.H > 0 && d.ext.i >= 0 && d.ext.i < n ? d.ext : null;
  const hExt = (i) => (ext && i === ext.i ? ext.H : 0);
  if (ext) {
    A[ext.i] -= ext.H * sinA[ext.i] * tanP[ext.i];
    D[ext.i] += ext.H * cosA[ext.i];
  }
  const M0 = ext ? ext.H * (ext.yH - d.y[ext.i]) : 0;
  const point = momentPoint(nodes);
  const eps = SPENCER.minDen;
  const C = new Float64Array(n);
  const T = new Float64Array(n);
  const arm = new Float64Array(n);
  let theta = NaN;
  // Werte für θ: C = cos(α − θ), T = sin(α − θ)·tan φ, arm = (x − x_0)·sin θ − (y − y_0)·cos θ; zulässiger Bereich von
  // r = 1/F, in dem alle m_θ = C + T·r > eps
  let rLo = 0;
  let rHi = Infinity;
  const setTheta = (th) => {
    theta = th;
    const ct = Math.cos(th);
    const st = Math.sin(th);
    rLo = 1e-4;
    rHi = 1e4;
    for (let i = 0; i < n; i++) {
      const ci = cosA[i] * ct + sinA[i] * st;
      const si = sinA[i] * ct - cosA[i] * st;
      C[i] = ci;
      T[i] = si * tanP[i];
      arm[i] = (d.x[i] - point.x) * st - (d.y[i] - point.y) * ct;
      if (T[i] === 0) {
        if (!(ci > eps)) return false;
      } else if (T[i] > 0) {
        if (!(ci > eps)) rLo = Math.max(rLo, (eps - ci) / T[i]);
      } else if (ci > eps) {
        rHi = Math.min(rHi, (ci - eps) / -T[i]);
      } else {
        return false;
      }
    }
    return rLo < rHi;
  };
  // Σ w_i·Q_i und Ableitung nach r = 1/F; Q_i = (A_i·r − D_i) / (C_i + T_i·r)
  const sumAt = (r, moment) => {
    let s = 0;
    let ds = 0;
    for (let i = 0; i < n; i++) {
      const den = C[i] + T[i] * r;
      const w = moment ? arm[i] : 1;
      s += (w * (A[i] * r - D[i])) / den;
      ds += (w * (A[i] * C[i] + D[i] * T[i])) / (den * den);
    }
    return [moment ? s + M0 : s, ds];
  };
  // Nullstelle in r im zulässigen Bereich, nahe bei r0: Vorzeichenwechsel auf einem log. Raster suchen (der nächste zu
  // r0), dann Newton mit Einschachteln
  const root = (moment, r0) => {
    const lo = rLo * (1 + 1e-9) + 1e-12;
    const hi = Number.isFinite(rHi) ? rHi * (1 - 1e-9) : 1e4;
    if (!(hi > lo)) return null;
    let a = null;
    let bb = null;
    const start = Math.min(hi, Math.max(lo, r0));
    const [f0] = sumAt(start, moment);
    if (!Number.isFinite(f0)) return null;
    if (f0 === 0) return start;
    // vom Start aus nach beiden Seiten in Faktoren 1.5 gehen, bis das Vorzeichen wechselt
    let up = start;
    let dn = start;
    let fUp = f0;
    let fDn = f0;
    for (let k = 0; k < 60 && a === null; k++) {
      if (up < hi) {
        const nx = Math.min(hi, up * 1.5);
        const [fn] = sumAt(nx, moment);
        if (Number.isFinite(fn) && fn * fUp <= 0) [a, bb] = [up, nx];
        up = nx;
        fUp = fn;
      }
      if (a === null && dn > lo) {
        const nx = Math.max(lo, dn / 1.5);
        const [fn] = sumAt(nx, moment);
        if (Number.isFinite(fn) && fn * fDn <= 0) [a, bb] = [nx, dn];
        dn = nx;
        fDn = fn;
      }
      if (up >= hi && dn <= lo) break;
    }
    if (a === null) return null;
    let [fa] = sumAt(a, moment);
    let r = (a + bb) / 2;
    for (let it = 0; it < 100; it++) {
      const [f, df] = sumAt(r, moment);
      if (!Number.isFinite(f)) return null;
      if (f === 0) return r;
      if (f * fa < 0) bb = r;
      else {
        a = r;
        fa = f;
      }
      let next = r - f / df;
      if (!(next > Math.min(a, bb) && next < Math.max(a, bb)) || !Number.isFinite(next)) next = (a + bb) / 2;
      if (Math.abs(next - r) <= 1e-14 * Math.max(1, r)) return next;
      r = next;
    }
    return r;
  };
  const iterations = [];
  // F_f und F_m für θ (null, wenn es für dieses θ keine gibt)
  const at = (th, F0) => {
    if (!setTheta(th)) return null;
    const r0 = 1 / F0;
    const rf = root(false, r0);
    if (rf === null) return null;
    const rm = root(true, rf);
    if (rm === null) return null;
    const p = { theta: th, Ff: 1 / rf, Fm: 1 / rm };
    p.g = p.Fm - p.Ff;
    iterations.push({ theta: th, Ff: p.Ff, Fm: p.Fm });
    return p;
  };
  // Zug in einer Lösung p (Duncan & Wright): N′ = V·cos α − Q·sin(α − θ) − u·l je Basis, E = Z·cos θ an den inneren
  // Grenzen. N = Σ (negative N′) / Σ (positive N′), E = −E_min / E_max (0 ohne negative E); ok: N ≤ SPENCER.tensionN und
  // E ≤ SPENCER.tensionE
  const tensionAt = (p) => {
    setTheta(p.theta);
    const r = 1 / p.Ff;
    const ct = Math.cos(p.theta);
    const st = Math.sin(p.theta);
    let Z = 0;
    let neg = 0;
    let pos = 0;
    let Emin = Infinity;
    let Emax = -Infinity;
    for (let i = 0; i < n; i++) {
      const Q = (A[i] * r - D[i]) / (C[i] + T[i] * r);
      const Ne = V[i] * cosA[i] - Q * (sinA[i] * ct - cosA[i] * st) - hExt(i) * sinA[i] - (u[i] * b[i]) / cosA[i];
      if (Ne < 0) neg -= Ne;
      else pos += Ne;
      Z += Q;
      if (i < n - 1) {
        Emin = Math.min(Emin, Z * ct);
        Emax = Math.max(Emax, Z * ct);
      }
    }
    const N = pos > 0 ? neg / pos : neg > 0 ? Infinity : 0;
    const E = !(Emin < 0) ? 0 : Emax > 0 ? -Emin / Emax : Infinity;
    return { N, E, ok: N <= SPENCER.tensionN && E <= SPENCER.tensionE };
  };
  const tMax = SPENCER.maxTheta * DEG;
  const done = (p) => Math.abs(p.g) <= tolerance * Math.max(1, Math.abs(p.Ff));
  const F0 = guess && isNum(guess.F) && guess.F > 0 ? guess.F : 1.5;
  const th0 = guess && isNum(guess.theta) ? Math.max(-tMax, Math.min(tMax, guess.theta)) : 0;
  // 1. Sekante ab θ0 und θ0 + 2°; Einschachteln, sobald das Vorzeichen von g wechselt
  let p = at(th0, F0);
  let found = p && done(p) ? p : null;
  let q = p && !found ? at(Math.min(tMax, th0 + 2 * DEG) === th0 ? th0 - 2 * DEG : Math.min(tMax, th0 + 2 * DEG), p.Ff) : null;
  let lo = null;
  let hi = null;
  const bracket = (x, y) => {
    if (x && y && x.g * y.g < 0) [lo, hi] = x.theta < y.theta ? [x, y] : [y, x];
  };
  bracket(p, q);
  for (let it = 0; !found && p && q && it < SPENCER.maxIterations; it++) {
    if (done(q)) {
      found = q;
      break;
    }
    let th = q.theta - (q.g * (q.theta - p.theta)) / (q.g - p.g);
    if (lo && !(th > lo.theta && th < hi.theta)) th = (lo.theta + hi.theta) / 2;
    if (!Number.isFinite(th) || Math.abs(th) > tMax) break;
    if (Math.abs(th - q.theta) <= 1e-12) {
      found = q;
      break;
    }
    const r = at(th, q.Ff);
    if (!r) break;
    p = q;
    q = r;
    if (lo) {
      if (r.g * lo.g < 0) hi = r;
      else lo = r;
    } else bracket(p, q);
  }
  // θ abtasten (Schritt SPENCER.scan): alle Vorzeichenwechsel von F_m − F_f, nach dem Abstand zu θ0 geordnet
  const scanPairs = () => {
    const pts = [];
    for (let th = -SPENCER.maxTheta; th <= SPENCER.maxTheta + 1e-9; th += SPENCER.scan) {
      const r = at(th * DEG, F0);
      if (r) pts.push(r);
    }
    const pairs = [];
    for (let k = 1; k < pts.length; k++) {
      const x = pts[k - 1];
      const y = pts[k];
      if (x.g * y.g <= 0 && Math.abs(y.theta - x.theta) <= SPENCER.scan * DEG * 1.01) {
        pairs.push({ x, y, dist: Math.min(Math.abs(x.theta - th0), Math.abs(y.theta - th0)) });
      }
    }
    return pairs.sort((u1, u2) => u1.dist - u2.dist || u1.x.theta - u2.x.theta);
  };
  // Lösung im Intervall eines Vorzeichenwechsels (Illinois-ähnlich: Sekante im Intervall, sonst Mitte)
  const refine = (pair) => {
    let a1 = pair.x;
    let b1 = pair.y;
    if (done(a1)) return a1;
    if (done(b1)) return b1;
    for (let it = 0; it < SPENCER.maxIterations; it++) {
      let th = a1.theta - (a1.g * (b1.theta - a1.theta)) / (b1.g - a1.g);
      if (!(th > a1.theta && th < b1.theta)) th = (a1.theta + b1.theta) / 2;
      const r = at(th, (a1.Ff + b1.Ff) / 2);
      if (!r) return null;
      if (done(r) || b1.theta - a1.theta <= 1e-12) return r;
      if (r.g * a1.g < 0) b1 = r;
      else a1 = r;
    }
    return null;
  };
  // 2. sonst den Vorzeichenwechsel nächst θ0 einschachteln
  let pairs = null;
  if (!found) {
    pairs = scanPairs();
    if (pairs.length) found = refine(pairs[0]);
  }
  const usable = (q0) => q0 && q0.Ff > 0 && Number.isFinite(q0.Ff);
  if (!usable(found)) return fail(why, iterations.length ? 'iteration' : 'mAlpha');
  // 3. mit Zugprüfung (check): verletzt die Lösung die Grenzen oder ist θ < 0, gilt unter allen Lösungen (Abtasten) die
  // zulässige mit dem kleinsten Zug (Mass: max(N / tensionN, E / tensionE)), sonst keine. Am Bishop-Kreis hat Spencer oft
  // zwei Lösungen; die mit θ < 0 hat stets viel Zug (N′ 8–14 %, E 73–134 %), die mit θ > 0 wenig (Messung 08.12.2026).
  let tension = tensionAt(found);
  if (check && (!tension.ok || found.theta < 0)) {
    const measure = (t) => Math.max(t.N / SPENCER.tensionN, t.E / SPENCER.tensionE);
    let best = tension.ok ? { r: found, t: tension } : null;
    for (const pair of pairs || scanPairs()) {
      const r = refine(pair);
      if (!usable(r) || Math.abs(r.theta - found.theta) <= 1e-6) continue;
      const t = tensionAt(r);
      if (t.ok && (!best || measure(t) < measure(best.t))) best = { r, t };
    }
    if (!best) return fail(why, 'tension');
    found = best.r;
    tension = best.t;
  }
  // die letzte Zeile der Iteration ist die Lösung (nach dem Abtasten nicht immer der zuletzt gerechnete Punkt)
  const lastRow = iterations[iterations.length - 1];
  if (lastRow.theta !== found.theta) iterations.push({ theta: found.theta, Ff: found.Ff, Fm: found.Fm });
  // Lösung: θ und F = F_f(θ) (F_m stimmt bis auf die Toleranz überein)
  setTheta(found.theta);
  return { F: found.Ff, theta: found.theta, Ff: found.Ff, Fm: found.Fm, point, iterations, A, D, C, T, arm, tension, M0 };
}

// Ort des Zugrisses aus einer Lösung sol (ohne Prüfung) auf den Lamellen d: Nulldurchgang von E an den Grenzen, ab dem E
// bis zum Eintritt nicht mehr positiv wird. null, wenn E oben nicht negativ ist oder nirgends positiv.
function crackX(d, sol) {
  const n = d.count;
  const r = 1 / sol.F;
  const ct = Math.cos(sol.theta);
  let Z = 0;
  const E = [];
  const X = [];
  for (let i = 0; i < n - 1; i++) {
    Z += (sol.A[i] * r - sol.D[i]) / (sol.C[i] + sol.T[i] * r);
    E.push(Z * ct);
    X.push(d.x[i] + d.b[i] / 2);
  }
  let k = E.length - 1;
  if (k < 0 || !(E[k] < 0)) return null;
  while (k >= 0 && !(E[k] > 0)) k--;
  if (k < 0) return null;
  return X[k] + (E[k] / (E[k] - E[k + 1])) * (X[k + 1] - X[k]);
}

// Polygonzug bis x (lotrecht darunter auf dem Zug geschnitten); null, wenn weniger als zwei Knoten bleiben
function cutNodes(nodes, x) {
  const out = [];
  for (let i = 0; i < nodes.length; i++) {
    const p = nodes[i];
    if (p.x < x - 1e-6) {
      out.push({ x: p.x, y: p.y });
      continue;
    }
    if (!out.length) return null;
    const a = nodes[i - 1];
    out.push({ x, y: a.y + ((x - a.x) * (p.y - a.y)) / (p.x - a.x) });
    return out.length >= 2 ? out : null;
  }
  return null;
}

// Liegt der Riss bei x von yTop (Gelände) bis yBottom ganz in der Zugzone nach Rankine? σ′_v·K_a − 2·c·√K_a ≤ 0 am
// Rissgrund und an jeder Schichtgrenze dazwischen (je mit der Schicht darüber; σ′_v = Bodengewicht + Auflast − u).
function crackInTension(geo, x, yTop, yBottom) {
  const tab = layerTable(geo.layers);
  const load = geo.load && isNum(geo.load.q) && geo.load.q > 0 && x >= geo.load.x1 - 1e-9 && x <= geo.load.x2 + 1e-9 ? geo.load.q : 0;
  const line = geo.water && Array.isArray(geo.water.line) && geo.water.line.length >= 2 ? geo.water.line : null;
  const yw = line ? lineY(line, x) : NaN;
  const gw = isNum(geo.gammaW) && geo.gammaW > 0 ? geo.gammaW : GAMMA_W;
  const ys = [yBottom, ...layerLevels(geo.layers).filter((y) => y > yBottom + 1e-9 && y < yTop - 1e-9)];
  for (const y of ys) {
    const k = layerAt(geo.layers, y + 1e-7, tab);
    if (k < 0) return false;
    const lay = geo.layers[k];
    const sv = soilColumn(geo.layers, y, yTop, tab) + load - (isNum(yw) ? gw * Math.max(0, Math.min(yw, yTop) - y) : 0);
    if (!Number.isFinite(sv)) return false;
    if (sv * Math.tan((45 - lay.phi / 2) * DEG) > 2 * lay.c + 1e-9) return false;
  }
  return true;
}

// Gleitkörper mit Zugriss (polyBody mit Prüfung, die Fläche hat zu viel Zug): Riss nach crackX, Körper bis zum Riss,
// neu nach Spencer mit Prüfung, höchstens CRACK.rounds Mal. → { d, nodes, sol, crack } oder null
function withCrack(geo, nodes, n, detail, d0, guess, tolerance) {
  const rules = { ...searchRules(geo), crack: true };
  const gw = isNum(geo.gammaW) && geo.gammaW > 0 ? geo.gammaW : GAMMA_W;
  const line = geo.water && Array.isArray(geo.water.line) && geo.water.line.length >= 2 ? geo.water.line : null;
  let d = d0;
  let cur = nodes;
  let g = guess;
  let last = Infinity;
  const entryX = nodes[nodes.length - 1].x;
  const surfaceY = (x) => {
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1];
      const b = nodes[i];
      if (x <= b.x + 1e-12) return a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x);
    }
    return nodes[nodes.length - 1].y;
  };
  const inZone = (x) => crackInTension(geo, x, groundY(geo.ground, x), surfaceY(x));
  for (let round = 1; round <= CRACK.rounds; round++) {
    const free = spencerSolve(d, cur, g, null, tolerance, false);
    if (!free) return null;
    let x = crackX(d, free);
    if (!isNum(x)) return null;
    // reicht der Riss bis zum Nulldurchgang tiefer als die Zugzone nach Rankine: nur so tief, wie sie reicht
    if (!inZone(x)) {
      let lo = x;
      let hi = Math.min(last, entryX) - 1e-6;
      if (!(hi > lo) || !inZone(hi)) return null;
      for (let it = 0; it < 40 && hi - lo > 1e-6; it++) {
        const mid = (lo + hi) / 2;
        if (inZone(mid)) hi = mid;
        else lo = mid;
      }
      x = hi;
    }
    if (!(x < last - 1e-6)) return null;
    const cut = cutNodes(nodes, x);
    if (!cut || !polyAdmissible(geo, cut, rules)) return null;
    const bottom = cut[cut.length - 1].y;
    const top = groundY(geo.ground, x);
    if (!(top - bottom > CRACK.minDepth) || !crackInTension(geo, x, top, bottom)) return null;
    const dc = polySlices(geo, cut, n, detail);
    if (!dc || !dc.shear) return null;
    const yw = line ? lineY(line, x) : NaN;
    const hw = isNum(yw) ? Math.max(0, Math.min(yw, top) - bottom) : 0;
    const Pw = 0.5 * gw * hw * hw;
    if (Pw > 0) dc.ext = { i: dc.count - 1, H: Pw, yH: bottom + hw / 3 };
    // Start wie bei der Fläche ohne Riss (θ0 = 0 bzw. guess.theta): die Iteration im Lösungsweg beginnt dort
    g = { F: free.F, theta: guess && isNum(guess.theta) ? guess.theta : 0 };
    const why = { reason: null };
    const sol = spencerSolve(dc, cut, g, why, tolerance, true);
    const crack = { x, yTop: top, yBottom: bottom, depth: top - bottom, water: hw, Pw, yH: bottom + hw / 3, rounds: round };
    if (sol) return { d: dc, nodes: cut, sol, crack };
    if (why.reason !== 'tension') return null;
    d = dc;
    cur = cut;
    last = x;
  }
  return null;
}

// Gleitkörper über dem Polygonzug nach Spencer: Schema Free (ohne start, search und design). null = ungültig
// (why.reason wie OWN_CIRCLE_REASONS). guess wie spencerSolve.
function polyBody(geo, nodes0, n, detail, guess = null, why = null, check = false) {
  let d = polySlices(geo, nodes0, n, detail, why);
  if (!d) return null;
  if (!d.shear) return fail(why, 'drive');
  const tolerance = detail ? SPENCER.tolerance : SPENCER.searchTolerance;
  const whySol = { reason: null };
  let sol = spencerSolve(d, nodes0, guess, whySol, tolerance, check);
  let nodes = nodes0;
  let crack = null;
  // zu viel Zug (mit Prüfung): mit Zugriss am oberen Ende statt verwerfen
  if (!sol && check && whySol.reason === 'tension') {
    const cracked = withCrack(geo, nodes0, n, detail, d, guess, tolerance);
    if (cracked) ({ d, nodes, sol, crack } = cracked);
  }
  if (!sol) return fail(why, whySol.reason);
  if (!detail) return { F: sol.F, theta: sol.theta, crack };
  const { F, theta } = sol;
  const hLast = crack && crack.Pw > 0 ? crack.Pw : 0;
  const r = 1 / F;
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  let Z = 0;
  let sumQ = 0;
  let sumM = 0;
  let neg = 0;
  let pos = 0;
  const exit = nodes[0];
  // Eintritt: oberes Ende auf dem Gelände (mit Zugriss oben am Riss; die Knoten enden dann am Rissgrund)
  const entry = crack ? { x: crack.x, y: crack.yTop } : nodes[nodes.length - 1];
  const interslice = [{ x: exit.x, Z: 0, E: 0, X: 0 }];
  const lastRow = d.rows.length - 1;
  const slices = d.rows.map((row, i) => {
    const den = sol.C[i] + sol.T[i] * r;
    const Q = (sol.A[i] * r - sol.D[i]) / den;
    sumQ += Q;
    sumM += Q * sol.arm[i];
    Z += Q;
    interslice.push({ x: row.xR, Z, E: Z * ct, X: Z * st });
    const l = row.b / row.cosA;
    // Normalkraft und Schubkraft an der Basis aus dem Gleichgewicht der Lamelle (mit Q; an der letzten Lamelle mit dem
    // Wasser im Zugriss H)
    const H = i === lastRow ? hLast : 0;
    const sinAT = row.sinA * ct - row.cosA * st;
    const N = d.V[i] * row.cosA - Q * sinAT - H * row.sinA;
    const S = d.V[i] * row.sinA + Q * sol.C[i] + H * row.cosA;
    const Neff = N - row.u * l;
    if (Neff < 0) neg -= Neff;
    else pos += Neff;
    return {
      i: i + 1, xL: row.xL, xR: row.xR, xM: row.xM, b: row.b, yG: row.yG, yB: row.yB, h: row.h,
      xB: row.xM,
      alpha: row.alpha, sinA: row.sinA, cosA: row.cosA, tanA: row.tanA,
      W: row.W, P: row.P, u: row.u, U: row.U,
      id: row.id, nr: row.nr, phi: row.phi, c: row.c,
      l, resist: sol.A[i], drive: sol.D[i], den, Q, N, S, Neff,
    };
  });
  // Zug: Σ negative und positive N′ der Basen, kleinstes und grösstes E an den inneren Grenzen (wie tensionAt)
  const inner = interslice.slice(1, -1).map((z) => z.E);
  const Emin = inner.length ? Math.min(...inner) : 0;
  const Emax = inner.length ? Math.max(...inner) : 0;
  const tN = pos > 0 ? neg / pos : neg > 0 ? Infinity : 0;
  const tE = !(Emin < 0) ? 0 : Emax > 0 ? -Emin / Emax : Infinity;
  const tension = {
    negN: neg, posN: pos, N: tN, Emin, Emax, E: tE, limitN: SPENCER.tensionN, limitE: SPENCER.tensionE,
    ok: tN <= SPENCER.tensionN && tE <= SPENCER.tensionE,
  };
  // Restsummen: Kräfte Σ Q (= Z am Eintritt bzw. am Riss) und Momente um den Bezugspunkt (mit dem Wasser im Riss)
  return {
    method: 'spencer', F, theta: theta / DEG,
    nodes: nodes.map((p) => ({ x: p.x, y: p.y })),
    entry: { x: entry.x, y: entry.y }, exit: { x: exit.x, y: exit.y }, width: entry.x - exit.x,
    thickness: polyThickness(geo, nodes), minThickness: freeMinThickness(geo),
    point: { x: sol.point.x, y: sol.point.y },
    slices, interslice,
    iterations: sol.iterations.map((it) => ({ theta: it.theta / DEG, Ff: it.Ff, Fm: it.Fm })),
    residuals: { force: sumQ, moment: sumM + sol.M0 },
    tension,
    sums: { W: d.sumW, P: d.sumP, U: d.sumU, V: d.sumW + d.sumP },
    crack: crack ? { ...crack } : null,
  };
}

// Spencer für einen gegebenen Polygonzug (Knoten von links nach rechts, Enden auf dem Gelände): Schema Free ohne start,
// search und design, null wenn unzulässig oder ungültig. options: { slices, anyWidth (ohne die Regeln der Suche: b_min,
// t_min, Grenzwinkel nach Rankine, Zug), why ({ reason }) }
export function analysePolyline(geo, nodes, options = {}) {
  const o = options && typeof options === 'object' ? options : {};
  if (!geo || !Array.isArray(geo.ground) || !Array.isArray(geo.layers) || !geo.layers.length || !Array.isArray(nodes)) return null;
  const pts = nodes.map((p) => ({ x: p && p.x, y: p && p.y }));
  const why = o.why && typeof o.why === 'object' ? o.why : null;
  if (why) why.reason = null;
  if (!polyAdmissible(geo, pts, o.anyWidth ? null : searchRules(geo))) return fail(why, 'input');
  return polyBody(geo, pts, slicing(o).n, true, null, why, !o.anyWidth);
}

// Kreisbogen (Mittelpunkt, R) zwischen den Geländepunkten left und right als Polygonzug mit segs gleichen Winkelteilen
function circleNodes(geo, xc, yc, R, left, right, segs) {
  if (!left || !right || !(right.x > left.x)) return null;
  const t0 = Math.atan2(left.x - xc, yc - left.y);
  const t1 = Math.atan2(right.x - xc, yc - right.y);
  const nodes = [{ x: left.x, y: groundY(geo.ground, left.x) }];
  for (let k = 1; k < segs; k++) {
    const t = t0 + ((t1 - t0) * k) / segs;
    nodes.push({ x: xc + R * Math.sin(t), y: yc - R * Math.cos(t) });
  }
  nodes.push({ x: right.x, y: groundY(geo.ground, right.x) });
  return nodes;
}

// Jeden Abschnitt in gleiche Teile, zusammen etwa segs Abschnitte (mindestens einer je Abschnitt)
function resample(nodes, segs) {
  const lens = [];
  for (let i = 1; i < nodes.length; i++) lens.push(Math.hypot(nodes[i].x - nodes[i - 1].x, nodes[i].y - nodes[i - 1].y));
  const total = lens.reduce((a, b) => a + b, 0);
  const out = [{ x: nodes[0].x, y: nodes[0].y }];
  lens.forEach((len, i) => {
    const a = nodes[i];
    const b = nodes[i + 1];
    const parts = Math.max(1, Math.round((len / total) * segs));
    for (let k = 1; k <= parts; k++) {
      out.push(k === parts ? { x: b.x, y: b.y } : { x: a.x + ((b.x - a.x) * k) / parts, y: a.y + ((b.y - a.y) * k) / parts });
    }
  });
  return out;
}

// Erster Punkt, an dem die Gerade ab (x0, y0) mit Steigung slope in Richtung dir (+1 nach rechts, −1 nach links)
// das Gelände erreicht (der Startpunkt liegt im Boden); null, wenn sie es im Bild nicht erreicht
function rayToGround(geo, x0, y0, slope, dir) {
  const f = (x) => groundY(geo.ground, x) - (y0 + Math.abs(x - x0) * slope);
  const xs = geo.ground.map((p) => p.x).filter((x) => (dir > 0 ? x > x0 + 1e-9 : x < x0 - 1e-9));
  xs.sort((a, b) => (dir > 0 ? a - b : b - a));
  let xa = x0;
  let fa = f(x0);
  if (!(fa > 0)) return null;
  for (const xb of xs) {
    const fb = f(xb);
    if (fb <= 0) {
      const x = xa + ((xb - xa) * fa) / (fa - fb);
      return { x, y: groundY(geo.ground, x) };
    }
    xa = xb;
    fa = fb;
  }
  return null;
}

// Kleinster bzw. grösster Reibungswinkel der Schichten zwischen den Höhen y0 und y1
function phiRange(layers, y0, y1) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const l of layers) {
    const top = isNum(l.yTop) ? l.yTop : Infinity;
    const bottom = isNum(l.yBottom) ? l.yBottom : -Infinity;
    if (top > Math.min(y0, y1) + 1e-9 && bottom < Math.max(y0, y1) - 1e-9) {
      lo = Math.min(lo, l.phi);
      hi = Math.max(hi, l.phi);
    }
  }
  return Number.isFinite(lo) ? [lo, hi] : [0, 0];
}

// Zusammengesetzte Startflächen in der Höhe y: hinten unter dem aktiven Winkel 45° + φ/2 von der Krone hinunter,
// gerade auf y, vorne unter dem passiven Winkel 45° − φ/2 zum Gelände vor dem Fuss bzw. – liegt y über dem Fuss –
// waagrecht bis zur Böschung (φ: kleinster bzw. grösster Wert der durchquerten Schichten, damit die Grenzwinkel nach
// Rankine eingehalten sind). Höhen: jede Schichtgrenze unter der Krone (kind 'layer'; Basis in der Schicht darüber,
// z. B. einer weichen Schicht) und, wo dort keine Grenze liegt, die Höhe des Fusses und die Mitte zwischen Fuss und
// y_min (kind 'rankine'). Je Höhe einige Lagen der Ecken; die beste gültige zählt.
function layerStarts(geo, evaluate, segs) {
  const out = [];
  const L = geo.L;
  const levels = [];
  geo.layers.forEach((lay) => {
    const y = lay.yBottom;
    if (isNum(y) && y < geo.H - 1e-6 && y >= geo.yMin + 1e-9) levels.push({ y, kind: 'layer', layer: lay.nr });
  });
  for (const y of [geo.toe.y, (geo.toe.y + geo.yMin) / 2]) {
    if (y >= geo.yMin + 1e-9 && !levels.some((l) => Math.abs(l.y - y) <= 0.05 * geo.H)) levels.push({ y, kind: 'rankine', layer: null });
  }
  for (const level of levels) {
    const { y } = level;
    const ta = Math.tan(Math.min(80, 45 + phiRange(geo.layers, y, geo.H)[0] / 2) * DEG);
    const tp = Math.tan(Math.max(10, 45 - phiRange(geo.layers, y, Math.max(y, geo.toe.y))[1] / 2) * DEG);
    let best = null;
    const tryNodes = (raw) => {
      if (!raw) return;
      const nodes = resample(raw, segs);
      const c = evaluate(nodes);
      if (c && (!best || c.F < best.F - 1e-12)) best = c;
    };
    const backs = [-0.25 * L, 0, 0.25 * L];
    if (y < geo.toe.y - 1e-9) {
      for (const x2 of [-L, -0.75 * L, -0.5 * L]) {
        const front = rayToGround(geo, x2, y, tp, -1);
        if (!front) continue;
        for (const x1 of backs) {
          if (!(x1 > x2 + 1e-6)) continue;
          const back = rayToGround(geo, x1, y, ta, 1);
          if (back) tryNodes([front, { x: x2, y }, { x: x1, y }, back]);
        }
      }
    } else {
      // Schnitt von y mit der Böschung: vom Fuss nach rechts der erste Geländepunkt auf dieser Höhe, hinter dem das
      // Gelände steigt (auf Höhe einer Berme deren inneres Ende)
      let xf = null;
      const g = geo.ground;
      for (let k = 0; k < g.length - 1 && xf === null; k++) {
        const a = g[k];
        const b = g[k + 1];
        if (a.x < geo.toe.x - 1e-9 || !(b.y > y + 1e-9 && a.y <= y + 1e-9)) continue;
        xf = a.y >= y - 1e-9 ? a.x : a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x);
      }
      if (xf === null) continue;
      for (const x1 of backs) {
        if (!(x1 > xf + 0.1)) continue;
        const back = rayToGround(geo, x1, y, ta, 1);
        if (back) tryNodes([{ x: xf, y: groundY(geo.ground, xf) }, { x: x1, y }, back]);
      }
    }
    if (best) out.push({ ...best, kind: level.kind, level: y, layer: level.layer });
  }
  return out;
}

// Suche der massgebenden freien Gleitfläche (deterministisch):
//   1. Startflächen: der gesuchte Bishop-Kreis als Polygonzug (circle), die Enden der übrigen Verfeinerungen der
//      Kreissuche (grid; von beiden zusammen die besten FREE_SEARCH.circles), je Schichtgrenze eine zusammengesetzte
//      Fläche (layer, layerStarts), ebenso in der Höhe des Fusses und halb so tief wie y_min, wo dort keine Grenze
//      liegt (rankine), und die ebene Gleitfuge des Starrkörpers (wedge), je mit FREE_SEARCH.segments Abschnitten;
//      eine Startfläche dünner als t_min wird mit tiefer gesetzten inneren Knoten auf t_min gebracht. Startflächen,
//      die eine Regel verletzen (z. B. ein steiler Kreis über die Grenzwinkel nach Rankine), fallen weg.
//   2. Grobsuche je Startfläche mit Janbu (schnell): Mustersuche – Aus- und Eintritt entlang des Geländes (dazu
//      probeweise auf den nächsten Geländeknick), innere Knoten lotrecht und waagrecht (dazu probeweise auf eine
//      Schichtgrenze), alle inneren Knoten zusammen lotrecht; je Schritt ± s (Start step·D), besser → übernehmen, sonst
//      s halbieren bis unter roughTol·D.
//   3. Feinsuche mit Spencer: die FREE_SEARCH.spencer besten Enden der Grobsuche, dazu der gesuchte Kreis und die
//      Flächen entlang der Schichtgrenzen (layer; als Startflächen); Mustersuche wie oben ab spencerStep·D bis unter
//      spencerTol·D mit F nach Spencer (Toleranz SPENCER.searchTolerance).
//   4. Die besten FREE_SEARCH.refineBest Flächen verfeinern (jeden Abschnitt halbieren, bis es mindestens refine
//      Abschnitte sind) und ab refineStep·D bis unter tol·D weiter suchen.
//   Massgebend ist die kleinste Sicherheit F nach Spencer; gleiche F → die frühere Fläche.
// options: { slices, circle (Circle der Suche), circles ([{ xc, yc, R, left, right }]), wedge (Wedge), search (Werte
// von FREE_SEARCH ersetzen, nur für Tests) }
// → Free mit start und search, oder null
export function searchFreeSurface(geo, options = {}) {
  if (!geo || !isNum(geo.H) || !isNum(geo.L) || !isNum(geo.yMin) || !Array.isArray(geo.ground) || geo.ground.length < 2 || !Array.isArray(geo.layers) || !geo.layers.length) return null;
  const o = options && typeof options === 'object' ? options : {};
  const cfg = { ...FREE_SEARCH };
  if (o.search && typeof o.search === 'object') {
    for (const key of Object.keys(FREE_SEARCH)) if (isNum(o.search[key]) && o.search[key] >= 0) cfg[key] = o.search[key];
  }
  const n = slicing(o).n;
  const D = searchBox(geo).D;
  const quantum = 1e-7 * D;
  const segs = Math.max(2, Math.round(cfg.segments));
  const tMin = freeMinThickness(geo);
  const rules = searchRules(geo);
  const keyOf = (nodes) => {
    let key = '';
    for (const p of nodes) key += `${Math.round(p.x / quantum)},${Math.round(p.y / quantum)};`;
    return key;
  };
  const count = { tested: 0, valid: 0, spencerTested: 0, spencerValid: 0 };
  // Grobbewertung nach Janbu
  const rough = new Map();
  const evaluate = (nodes) => {
    const key = keyOf(nodes);
    if (rough.has(key)) return rough.get(key);
    count.tested++;
    let cand = null;
    if (polyAdmissible(geo, nodes, rules)) {
      const d = polySlices(geo, nodes, n, false);
      const F = d ? janbuRough(d, nodes) : null;
      if (isNum(F)) {
        count.valid++;
        cand = { F, nodes };
      }
    }
    rough.set(key, cand);
    return cand;
  };
  // Bewertung nach Spencer (guess: F und θ der Fläche, von der aus gesucht wird)
  const fine = new Map();
  const evaluateSpencer = (nodes, guess = null) => {
    const key = keyOf(nodes);
    if (fine.has(key)) return fine.get(key);
    count.spencerTested++;
    let cand = null;
    if (polyAdmissible(geo, nodes, rules)) {
      const body = polyBody(geo, nodes, n, false, guess, null, true);
      if (body) {
        count.spencerValid++;
        cand = { F: body.F, theta: body.theta, nodes };
      }
    }
    fine.set(key, cand);
    return cand;
  };

  // 1. Startflächen; zu dünne (z. B. flache Kreise oder die Gleitfuge bei c = 0 an der Grenze θ → β): innere Knoten
  // lotrecht tiefer setzen, bis die Dicke t_min erreicht (die Neigung nimmt dabei weiter nie ab)
  const thicken = (nodes) => {
    let out = nodes;
    for (let k = 0; k < 4 && out.length > 2; k++) {
      const t = polyThickness(geo, out);
      if (!(t < tMin)) break;
      const dy = (tMin - t) * 1.001 + 1e-6;
      out = out.map((q, i) => (i === 0 || i === out.length - 1 ? q : { x: q.x, y: q.y - dy }));
    }
    return out;
  };
  const evaluateStart = (nodes) => evaluate(thicken(nodes));
  const pool = [];
  const add = (kind, nodes) => {
    if (!nodes) return;
    const c = evaluateStart(nodes);
    if (c) pool.push({ ...c, kind });
  };
  const circle = o.circle && o.circle.center && isNum(o.circle.R) ? o.circle : null;
  if (circle) add('circle', circleNodes(geo, circle.center.x, circle.center.y, circle.R, circle.exit, circle.entry, segs));
  for (const k of Array.isArray(o.circles) ? o.circles : []) {
    if (k && isNum(k.xc) && isNum(k.yc) && isNum(k.R)) add('grid', circleNodes(geo, k.xc, k.yc, k.R, k.left, k.right, segs));
  }
  const wedge = o.wedge && o.wedge.exit && isNum(o.wedge.exit.x) ? o.wedge : null;
  if (wedge) add('wedge', resample([{ x: geo.toe.x, y: geo.toe.y }, { x: wedge.exit.x, y: groundY(geo.ground, wedge.exit.x) }], segs));
  const fromCircles = pool.filter((p) => p.kind === 'circle' || p.kind === 'grid').map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.F - b.p.F || a.i - b.i).slice(0, Math.round(cfg.circles)).map((x) => x.p);
  const layered = layerStarts(geo, evaluateStart, segs);
  const starts = [...fromCircles, ...layered, ...pool.filter((p) => p.kind === 'wedge')];
  if (!starts.length) return null;

  // Mustersuche ab start mit Schritt s0 bis unter stop; value(nodes, cur) bewertet eine Fläche (null = unzulässig)
  const knick = geo.ground.map((p) => p.x);
  const levels = layerLevels(geo.layers);
  const onGround = (x) => ({ x, y: groundY(geo.ground, x) });
  const descend = (start, s0, stop, value) => {
    let cur = start;
    let s = s0;
    let improved = false;
    const attempt = (nodes) => {
      const c = value(nodes, cur);
      if (c && c.F < cur.F - 1e-12) {
        cur = { ...cur, ...c };
        improved = true;
        return true;
      }
      return false;
    };
    const replace = (i, p) => cur.nodes.map((q, k) => (k === i ? p : q));
    for (let sweep = 0; sweep < cfg.maxSweeps; sweep++) {
      improved = false;
      const last = cur.nodes.length - 1;
      for (let i = 0; i <= last; i++) {
        const p = cur.nodes[i];
        if (i === 0 || i === last) {
          if (!attempt(replace(i, onGround(p.x + s)))) attempt(replace(i, onGround(p.x - s)));
          const px = cur.nodes[i].x;
          let near = null;
          for (const kx of knick) if (Math.abs(kx - px) <= s && Math.abs(kx - px) > 1e-12 && (near === null || Math.abs(kx - px) < Math.abs(near - px))) near = kx;
          if (near !== null) attempt(replace(i, onGround(near)));
          continue;
        }
        if (!attempt(replace(i, { x: p.x, y: p.y + s }))) attempt(replace(i, { x: p.x, y: p.y - s }));
        const q = cur.nodes[i];
        if (!attempt(replace(i, { x: q.x + s, y: q.y }))) attempt(replace(i, { x: q.x - s, y: q.y }));
        const r = cur.nodes[i];
        for (const y of levels) if (Math.abs(y - r.y) <= s && Math.abs(y - r.y) > 1e-12) attempt(replace(i, { x: r.x, y }));
      }
      const shift = (dy) => cur.nodes.map((q, k) => (k === 0 || k === cur.nodes.length - 1 ? q : { x: q.x, y: q.y + dy }));
      if (!attempt(shift(-s))) attempt(shift(s));
      if (improved) continue;
      s /= 2;
      if (s < stop) break;
    }
    return cur;
  };
  const byJanbu = (nodes) => evaluate(nodes);
  const bySpencer = (nodes, cur) => evaluateSpencer(nodes, { F: cur.F, theta: cur.theta });

  // 2. Grobsuche mit Janbu
  const ends = starts.map((start, order) => ({ ...descend(start, cfg.step * D, cfg.roughTol * D, byJanbu), kind: start.kind, order }));
  ends.sort((a, b) => a.F - b.F || a.order - b.order);

  // 3. Feinsuche mit Spencer: beste Enden der Grobsuche und die Startflächen ausser weiteren Kreisen des Rasters
  // (gesuchter Kreis, Schichtgrenzen, Rankine-Grenzwinkel, ebene Gleitfuge). Prüfrunde 10.12.2026: ohne Rankine und Keil fand die Feinsuche bei steilen
  // bindigen Böschungen oft keine Fläche (slFreeNone) oder ein bis 16 % zu hohes F; kostet im Mittel etwa die Hälfte
  // mehr Rechenzeit
  const candidates = [];
  const seen = new Set();
  const take = (c) => {
    const key = keyOf(c.nodes);
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(c);
  };
  ends.slice(0, Math.round(cfg.spencer)).forEach(take);
  starts.forEach((s, order) => {
    if (s.kind !== 'grid') take({ ...s, order });
  });
  const tuned = [];
  candidates.forEach((c, k) => {
    const first = evaluateSpencer(c.nodes);
    if (!first) return;
    const end = descend({ ...c, ...first }, cfg.spencerStep * D, cfg.spencerTol * D, bySpencer);
    tuned.push({ ...end, kind: c.kind, order: k });
  });
  if (!tuned.length) return null;
  tuned.sort((a, b) => a.F - b.F || a.order - b.order);

  // 4. Die besten Flächen verfeinern und weiter suchen
  let best = tuned[0];
  for (const end of tuned.slice(0, Math.max(1, Math.round(cfg.refineBest)))) {
    let cur = end;
    while (cur.nodes.length - 1 < cfg.refine) {
      const finer = [cur.nodes[0]];
      for (let k = 1; k < cur.nodes.length; k++) {
        const a = cur.nodes[k - 1];
        const b = cur.nodes[k];
        finer.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b);
      }
      const c = bySpencer(finer, cur);
      if (!c) break;
      cur = { ...cur, ...c };
    }
    cur = descend(cur, cfg.refineStep * D, cfg.tol * D, bySpencer);
    if (cur.F < best.F - 1e-12 || (Math.abs(cur.F - best.F) <= 1e-12 && cur.order < best.order)) best = cur;
  }
  // Ergebnis mit Iteration ab θ = 0 (für den Lösungsweg); führt das zu einer anderen Lösung, ab θ der Suche
  let result = polyBody(geo, best.nodes, n, true, { F: best.F, theta: 0 }, null, true);
  if (!result || Math.abs(result.F - best.F) > 1e-6 * best.F) result = polyBody(geo, best.nodes, n, true, { F: best.F, theta: best.theta }, null, true);
  if (!result) return null;
  result.start = best.kind;
  result.search = {
    starts: starts.length, kinds: starts.map((p) => p.kind), tested: count.tested, valid: count.valid,
    candidates: candidates.length, spencerTested: count.spencerTested, spencerValid: count.spencerValid,
  };
  return result;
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
  if (!circle) return { geo, circle: null, edge: null, ext: {} };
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
  // ext: Erweiterung, mit der geo entstand (für ein breiteres Bild desselben Suchbereichs, eigener Kreis)
  return { geo, circle, edge: warnEdge ? edge : null, ext: { deeper, boxScale } };
}

// Freie Gleitfläche eingeschaltet? (model.slope.freeSurface === true; fehlt das Feld: aus)
export function freeSurfaceInput(model) {
  return !!(model && model.slope && typeof model.slope === 'object' && model.slope.freeSurface === true);
}

// Eigener Kreis aus model.slope.ownCircle: { x, y, R } (Werte wie eingegeben, ungeprüft) oder null = aus (fehlt, null
// oder kein Objekt)
export function ownCircleInput(model) {
  const s = model && model.slope && typeof model.slope === 'object' ? model.slope : null;
  const o = s && s.ownCircle && typeof s.ownCircle === 'object' && !Array.isArray(s.ownCircle) ? s.ownCircle : null;
  return o ? { x: o.x, y: o.y, R: o.R } : null;
}

// Eigener Kreis nach Bishop (Schema OwnCircle): dieselben Regeln wie die Suche (Lamellen, Schichten, Wasser, Auflast,
// Bemessungswerte; mehrere Gleitkörper: der ungünstigste), aber ohne die Mindestbreite b_min. Gerechnet im Bild der
// Suche (geo); reicht der Kreis darüber hinaus, in einem breiteren Bild aus denselben Eingaben (ext wie die Suche, dazu
// span). Fmin: F des gesuchten Kreises (null ohne Kreis) für den Vergleich.
function ownCircleResult(input, geo, ext, own, options, Fmin, governs = null) {
  const entered = { x: own.x, y: own.y, R: own.R };
  const minWidth = geo.minWidth;
  const invalid = (reason) => ({
    valid: false, input: entered, reason,
    F: null, center: { x: own.x, y: own.y }, R: own.R, entry: null, exit: null,
    slices: [], iterations: [], sums: null, arc: [], search: null,
    width: null, minWidth, compare: null,
  });
  if (!(isNum(own.x) && isNum(own.y) && isNum(own.R) && own.R > 0)) return invalid('input');
  const wide = own.x - own.R < geo.xMin || own.x + own.R > geo.xMax;
  const g = wide ? geometryFromInput(input, { ...ext, span: [own.x - own.R, own.x + own.R] }) : geo;
  const why = { reason: null };
  const c = circleCore(g, own.x, own.y, own.R, slicing(options), true, why);
  if (!c) return invalid(why.reason || 'other');
  const width = c.entry.x - c.exit.x;
  let compare = null;
  if (isNum(Fmin)) {
    // Gründe, warum die Suche diesen Kreis nicht sieht: schmaler als b_min, Kreisunterkante unter der Suchtiefe,
    // Mittelpunkt ausserhalb des Suchbereichs (sonst hat die Suche ihn verfehlt)
    const box = searchBox(geo);
    compare = {
      F: Fmin, dF: c.F - Fmin,
      lower: c.F < Fmin - OWN_CIRCLE.lower,
      narrow: width < minWidth - 1e-9,
      deep: own.y - own.R < geo.yMin - 1e-9,
      outside: own.x < box.xMin - 1e-9 || own.x > box.xMax + 1e-9 || own.y < box.yMin - 1e-9 || own.y > box.yMax + 1e-9,
    };
    // mit freier Fläche: womit verglichen wird ('circle' | 'free'); ohne Umschalter fehlt das Feld
    if (governs) compare.governs = governs;
  }
  return Object.assign({ valid: true, input: entered, reason: null }, c, { width, minWidth, compare });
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
    // Freie Gleitfläche (nur eingeschaltet): die Enden der Verfeinerungen der Kreissuche dienen als Startflächen
    const freeOn = freeSurfaceInput(model);
    const collect = freeOn ? [] : null;
    const searchOptions = { slices: opts.slices, maxArcStep: opts.maxArcStep, gridScale: opts.gridScale };
    if (collect) searchOptions.collect = collect;
    const found = searchExtended(input, result.geometry, searchOptions);
    const geo = found.geo;
    result.geometry = geo;
    result.infinite = infiniteSlope(geo);
    result.wedge = planarWedge(geo);
    result.circle = found.circle;

    if (geo.water && geo.water.kind === 'level' && geo.H - geo.water.depth > 0) warn('slWaterAboveToe', { depth: geo.water.depth, H: geo.H });
    const rows = result.infinite ? result.infinite.rows : [];
    if (rows.some((r) => r.c > 0)) warn('slInfiniteNoCohesion');
    // Hangwasser: die Lamellen setzen u mit der lotrechten Wasserhöhe an (sichere Seite), flache Kreise gehen darum unter
    // den Überschlag F∞ mit γ′/γ (Prüfrunde 10.12.2026) – der Hinweis sagt das
    if (rows.some((r) => r.c === 0 && r.phi > 0)) warn('slShallowC0', { minWidth: geo.minWidth, parallel: Boolean(geo.water && geo.water.kind === 'parallel') });
    if (found.edge) warn('slSearchEdge', { bottom: found.edge.bottom, yMin: geo.yMin });

    // Freie Gleitfläche nach Spencer (nur eingeschaltet, nur mit gesuchtem Kreis): massgebend ist das kleinere F von
    // Kreis und Fläche (gleich → der Kreis). Ohne Umschalter fehlt sl.free ganz und nichts ändert sich.
    let Fgov = found.circle ? found.circle.F : null;
    let governs = 'circle';
    if (freeOn) {
      result.free = found.circle ? searchFreeSurface(geo, { slices: opts.slices, circle: found.circle, circles: collect, wedge: result.wedge }) : null;
      if (result.free) result.free.design = design;
      if (found.circle && !result.free) warn('slFreeNone');
      if (result.free && found.circle && result.free.F < found.circle.F) {
        Fgov = result.free.F;
        governs = 'free';
        // Hinweis: ganz in Boden mit φ ≤ FREE_COHESIVE_PHI (mit SIA 267 φ_d) – freie Flächen geben dort oft ein zu kleines F
        // (fachlich zu bestätigende Annahme, Entscheid vom 08.12.2026: massgebend bleibt die freie Fläche)
        if (result.free.slices.every((x) => !(x.phi > FREE_COHESIVE_PHI + 1e-9))) {
          warn('slFreeCohesive', { F: result.free.F, Fcircle: found.circle.F, design, phiMax: FREE_COHESIVE_PHI });
        }
      }
    }

    // Eigener Kreis: zusätzlich, unabhängig von der Suche (auch ohne gesuchten Kreis); seine Meldungen stehen am Schluss.
    // Verglichen wird mit dem massgebenden F (mit dem Umschalter auch mit der freien Fläche, dann mit compare.governs)
    const ownIn = ownCircleInput(model);
    if (ownIn) result.ownCircle = ownCircleResult(input, geo, found.ext, ownIn, opts, Fgov, freeOn ? governs : null);
    const ownWarnings = () => {
      const oc = result.ownCircle;
      if (!oc) return;
      if (!oc.valid) {
        warn('slOwnCircleInvalid', { reason: oc.reason, x: shown(oc.input.x), y: shown(oc.input.y), R: shown(oc.input.R), field: 'slope.ownCircle.x' });
      } else if (oc.compare && oc.compare.lower) {
        const cmp = oc.compare;
        const params = { F: oc.F, Fmin: cmp.F, narrow: cmp.narrow, deep: cmp.deep, outside: cmp.outside, minWidth: oc.minWidth, design };
        if (freeOn) params.governs = governs;
        warn('slOwnCircleLower', params);
      }
    };

    if (!result.circle) {
      result.errors.push({ code: 'slNoCircle', params: {} });
      ownWarnings();
      return result;
    }
    const F = Fgov;
    result.F = F;
    result.governs = governs;
    result.verdict = { F, Freq: input.Freq, ok: F >= input.Freq };
    if (design) {
      // F_d < 1 heisst: Nachweis nicht erfüllt (nicht „instabil“ – mit charakteristischen Werten wäre F grösser)
      if (F < input.Freq) warn('slFdBelowOne', { F });
    } else {
      if (F < 1) warn('slFBelowOne', { F });
      if (F < input.Freq) warn('slFBelowReq', { F, Freq: input.Freq });
    }
    // Urteil, F_min und Kopfzeile bleiben bei der Suche (Kreis bzw. mit Umschalter die massgebende Fläche); der eigene Kreis
    // ist eine Kontrolle daneben
    ownWarnings();
    result.ok = true;
  } catch (error) {
    result.errors.push({ code: 'slComputeFailed', params: { message: String(error && error.message ? error.message : error) } });
    result.ok = false;
  }
  return result;
}
