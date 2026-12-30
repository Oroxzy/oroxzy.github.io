// Böschung: Standsicherheit einer einfachen Böschung mit drei Verfahren in einer Rechnung –
//   1. unendlich lange Böschung (Überschlag, mit c über die Schichtdicke; nur für Schichten ohne Kohäsion im Urteil),
//   2. Starrkörperverfahren (ebene Gleitfuge durch den Böschungsfuss, Neigung θ gesucht),
//   3. Lamellenverfahren nach Bishop (vereinfacht) mit Suche des massgebenden Gleitkreises (massgebend).
// Urteil: das kleinste F aus Gleitkreis, freier Gleitfläche (nur mit dem Umschalter) und F∞ der Schichten ohne
// Kohäsion, die in der Böschungsfläche austreten (sl.governs = 'circle' | 'free' | 'infinite'). Kreise ab b_min, in dünnen
// Schichten auch schmalere (searchThinLayers).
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
// Kontrolle neben der Suche: F_min, Urteil und Kopfzeile bleiben beim gesuchten Kreis. Erfüllt er alle Regeln der Suche und
// ist trotzdem ungünstiger, verfeinert die Suche auch von ihm aus (refineFromOwn). Ohne eigenen Kreis fehlt
// sl.ownCircle ganz, das Ergebnis bleibt Zeichen für Zeichen wie bisher.
//
// Freie Gleitfläche (model.slope.freeSurface = true, Entscheide vom 08.12.2026): computeSlope sucht zusätzlich eine
// frei geformte Gleitfläche (Polygonzug) und bewertet sie nach Spencer (Kräfte- und Momentengleichgewicht, parallele
// Zwischenkräfte); massgebend ist dann das kleinere F von Kreis und Fläche (sl.governs = 'free' | 'circle'). Liegt die
// massgebende freie Fläche ganz in Boden mit φ ≤ 5° (FREE_COHESIVE_PHI; mit SIA 267 φ_d), steht der Hinweis
// slFreeCohesive dabei. Ohne Umschalter fehlt sl.free ganz und die Fläche wird nicht gesucht.
import { GAMMA_W } from './model.js';
import './messages-slope.js'; // meldet die Texte zu den Codes dieses Bereichs an (messages.js)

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
// flat*: zusätzliche Startkreise dicht unter der Böschungsfläche: Schritte je Böschungsteil, ψ in Grad, höchstens so viele;
// bringen flatMoves Verbesserungen zusammen weniger als flatGain (relativ), endet die Verfeinerung eines solchen Kreises.
// seam*: steilere Startkreise an einer weichen Schicht, die dünner ist als seamThick · b_min
// seamExit: Austritt in dieser Schicht (Anteil ihrer Höhe in der Böschungsfläche), der Bogen berührt ihre Unterkante
// toe*: weiche Schicht am Fuss: Austritt toeShift · b_min vor dem Fuss, ψ im gültigen Band (toeBand: 0 = lotrechter Eintritt,
// 1 = Bogen durch den Fuss), am Fuss selbst toeFlat. polish: erster Schritt des Feinschliffs (in b_min und in 20°);
// slide: erster Schritt beim waagrechten Verschieben des besten Kreises (in D)
export const SEARCH = Object.freeze({ nx: 13, ny: 13, nr: 12, starts: 5, more: 3, arcPoints: 81, flatSteps: 4, flatPsi: Object.freeze([3, 8, 16, 30]), toePsi: Object.freeze([16, 28, 40, 52]), seamPsi: Object.freeze([40, 52, 64]), seamThick: 3, seamExit: Object.freeze([0.06, 0.14, 0.25, 0.4, 0.6, 0.8]), toeShift: Object.freeze([0.1, 0.25, 0.4, 0.55, 0.7, 0.85]), toeBand: Object.freeze([0, 0.5]), toeFlat: Object.freeze([12, 24, 40]), polish: 0.05, slide: 0.04, flatStarts: 22, flatMoves: 10, flatGain: 1e-3, loadStarts: 3, loadNear: 1.35 });
// Starrkörper: Abtastung der Fugenneigung θ in Grad
export const WEDGE_STEP = 0.25;
// Schmale Kreise in dünnen Schichten (searchThinLayers, Entscheid vom 21.12.2026, N1/N3): Mindestbreite width · Höhe der
// Schicht in der Böschungsfläche (gleich gebaut wie b_min = 0.5 · Höhe des Böschungsteils), Startkreise mit Austritt exits (Anteil dieser
// Höhe), Eintritt auf der Fläche inside bzw. behind · Höhe hinter der Oberkante, unter der Auflast load · Abstand hinter ihrem Rand, ψ in Grad; je Fenster höchstens starts
// Verfeinerungen, nur von Kreisen mit F ≤ worth · F des bisher besten; tol: Endschritt in Mindestbreiten; below: so viel (relativ)
// muss ein schmaler Kreis unter F∞ einer Schicht ohne Kohäsion liegen
export const THIN = Object.freeze({ width: 0.5, exits: Object.freeze([1e-3, 0.25, 0.5]), inside: Object.freeze([0.8, 1]), behind: Object.freeze([0.15, 0.4, 0.8]), load: Object.freeze([0.3, 0.6]), face: Object.freeze([0.5, 0.75]), psi: Object.freeze([3, 8, 16, 30, 45, 60]), starts: 3, worth: 1.5, tol: 5e-3, below: 1e-3 });
// Lamellen: höchstens maxArcStep [°] Mittelpunktswinkel je Lamelle (0 = aus); an steilen Kreisenden feiner, höchstens
// steep·(90° − |α|), aber nicht unter maxArcStep·minPart (Zusatzgrenzen, siehe refineByArc)
export const SLICE_ARC = Object.freeze({ maxArcStep: 5, steep: 0.5, minPart: 0.1 });
// Erweiterung der Suche, wenn der beste Kreis am Rand liegt: je Runde eine Böschungshöhe tiefer (bis depth·H unter
// den Fuss) bzw. ein um scaleStep grösserer Bereich der Mittelpunkte (bis scale); höchstens rounds Runden. Auch für die
// besten rim Kreise am Rand, deren F höchstens near-mal so gross ist wie das kleinste
export const SEARCH_EXTEND = Object.freeze({ rounds: 8, depth: 4, scaleStep: 0.5, scale: 4, near: 2, rim: 4, worth: 5e-3 });
// Eigener Kreis: kleiner als F der Suche heisst um mehr als lower kleiner (darunter Rundung: mit vier Nachkommastellen
// sind die beiden Zahlen dann sicher verschieden)
export const OWN_CIRCLE = Object.freeze({ lower: 1e-4 });
// Gründe, warum ein eigener Kreis keinen gültigen Gleitkörper bildet (Meldung slOwnCircleInvalid, messages-slope.js)
export const OWN_CIRCLE_REASONS = Object.freeze(['input', 'cuts', 'above', 'empty', 'drive', 'mAlpha', 'water', 'iteration', 'other']);

export const SLICES = 30;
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
// Bereich, wenn die Suche am Rand endet: Abstände s·D, y_c ab max(0, (1 − 0.5·s)·H). yMin gilt nur für das grobe Raster;
// die Verfeinerung darf bis auf die Höhe des Fusses hinunter (yLow = 0): Kleine Kreise um den Fuss haben den Mittelpunkt
// dicht über dem Gelände (Prüfrunde 19.12.2026: F = 2.22 statt 1.51).
export function searchBox(geo) {
  const D = Math.max(Math.hypot(geo.H, geo.L), 2 * (isNum(geo.minWidth) ? geo.minWidth : 0));
  const s = isNum(geo.boxScale) && geo.boxScale >= 1 ? geo.boxScale : 1;
  return { xMin: -geo.L - s * D, xMax: 0.5 * s * D, yMin: Math.max(0, (1 - 0.5 * s) * geo.H), yMax: geo.H + s * D, yLow: 0, D };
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

// Höhe des Geländes bei x (höchster Wert, auch an lotrechten Stücken; Desktop GelaendeY); NaN ausserhalb. Das Gelände
// läuft von links nach rechts: Rechts von x kommt nichts mehr dazu
export function groundY(ground, x) {
  let found = false;
  let best = 0;
  for (let i = 0; i < ground.length - 1; i++) {
    const a = ground[i];
    const b = ground[i + 1];
    if (a.x > x + 1e-9) break;
    const dx = b.x - a.x;
    if (Math.abs(dx) <= 1e-9) {
      if (Math.abs(x - a.x) <= 1e-9) {
        const y = Math.max(a.y, b.y);
        if (!found || y > best) best = y;
        found = true;
      }
      continue;
    }
    if (x > b.x + 1e-9) continue;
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
  const tanPhi = new Float64Array(n);
  layers.forEach((l, i) => {
    bottom[i] = l.yBottom === null ? -Infinity : l.yBottom;
    gamma[i] = l.gamma;
    tanPhi[i] = Math.tan(l.phi * DEG);
  });
  for (let k = 2; k < n; k++) S[k] = S[k - 1] - gamma[k - 1] * (bottom[k - 2] - bottom[k - 1]);
  t = { contiguous, n, bottom, S, gamma, tanPhi };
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
    // Ganz auf der ebenen Krone: Grundbruch unter der Auflast, kein Böschungsbruch (Entscheid vom 30.12.2026, wie bei der freien
    // Gleitfläche); das Raster traf solche Kreise nur zufällig, F sprang mit dem Abstand der Auflast (bis 9 %).
    // Der eigene Kreis (why) darf dort liegen
    if (!why && geo.crest && left.x > geo.crest.x + 1e-6) continue;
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
//      Dazu flache Startkreise dicht unter der Böschungsfläche (SEARCH.flat…): In einer dünnen schwachen Deckschicht ist
//      das Band der ungünstigen Radien nur Zentimeter breit, das Raster trifft es nicht (Prüfrunde 19.12.2026: 2.46
//      statt 1.13). Sie gehen von Endpunkten auf dem Gelände aus statt von Mittelpunkten. An einer dünnen weichen Schicht
//      kommen steilere dazu (SEARCH.seam…). Kriecht die Verfeinerung eines solchen Kreises nur noch, endet sie früher.
//   3. Verfeinerung je Startpunkt als Mustersuche in (x_A, x_B, ψ): Austritt A und Eintritt B auf dem Gelände,
//      ψ = halber Mittelpunktswinkel über der Sehne AB. In diesen Grössen liegen die Knicke der F-Landschaft
//      (Kreis durch den Fuss, durch die Kante) achsenparallel, sodass die Suche ihnen folgen kann; dazu wird A bzw. B
//      probeweise auf den nächsten Geländeknick gesetzt, ψ auf die Grenze „lotrechter Eintritt“ bzw. auf die Berührung
//      einer Schichtgrenze (specialPsi; liegt der Kreis darauf, geht die Suche entlang dieser Fläche weiter).
//      26 Nachbarn je Schritt; besser → dorthin und Schritte
//      wieder vergrössern (höchstens auf den Startwert), sonst halbieren, bis sie unter 5e−4·D bzw. 0.01° liegen.
//      Der Mittelpunkt bleibt im Suchbereich, die Kreisunterkante über geo.yMin.
//   4. Feinschliff des besten Kreises nach Nelder und Mead (nicht mit seeds), dann waagrecht verschoben.
// options: { slices, maxArcStep } wie analyseCircle, gridScale (Feinheit des Rasters), seeds: [{ xc, yc, R }]
// (nur Verfeinerung ab diesen Kreisen, ohne Raster; für die Erweiterung des Suchbereichs in computeSlope), collect:
// Liste, in die das Ende jeder Verfeinerung { xc, yc, R, F, left, right } geschrieben wird (Startflächen der freien Gleitfläche;
// ändert die Suche nicht), rim: ebenso für die Enden am Rand des Suchbereichs { xc, yc, R, F, edge } (searchExtended).
// zone (nur searchThinLayers): { bottom, top, y1 (Oberkante in der Fläche), width, spans: [[x_A, x_B]], limit } – statt des Rasters Startkreise über diesen
// Spannen; der Bogen bleibt über bottom, der Eintritt höchstens auf top; ist F am Ende nicht kleiner als limit → null.
// → Circle (mit search) oder null
export function searchCircle(geo, options = {}) {
  if (!geo || !isNum(geo.H) || !isNum(geo.L) || !isNum(geo.yMin) || !Array.isArray(geo.ground) || geo.ground.length < 2) return null;
  const cut = slicing(options);
  const scale = options && isNum(options.gridScale) && options.gridScale > 0 ? options.gridScale : 1;
  const rim = options && Array.isArray(options.rim) ? options.rim : null;
  const zone = options && options.zone && Array.isArray(options.zone.spans) ? options.zone : null;
  const load = options && isNum(options.load) ? options.load : 0; // nur Startkreise unter der Auflast mit F höchstens load (setbackSearch)
  const seeds = zone ? [] : options && Array.isArray(options.seeds) ? options.seeds.filter((p) => p && isNum(p.xc) && isNum(p.yc) && isNum(p.R)) : null;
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
    if (zone && zone.count) zone.count.tested++;
    const body = circleCore(geo, xc, yc, R, cut, false);
    if (!body || (zone && !inZone(zone, xc, yc, R, body))) return null;
    valid++;
    if (zone && zone.count) zone.count.valid++;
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
  if (!coarse.length && !zone && !load) return null;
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
  let starts = minima.length ? minima.slice(0, SEARCH.starts).filter((p) => !hopeless(p)) : [];
  if (!seeds && starts.length < SEARCH.starts) {
    const apart = (p) => starts.every((q) => Math.max(Math.abs(p.ix - q.ix), Math.abs(p.iy - q.iy), Math.abs(p.ir - q.ir)) >= 3);
    for (const p of [...coarse].sort(order)) {
      if (starts.length >= SEARCH.starts || hopeless(p)) break;
      if (apart(p)) starts.push(p);
    }
  }

  // Noch SEARCH.more Rasterpunkte (weitere lokale Minima, dann getrennte gute Punkte), verfeinert wie die flachen Startkreise:
  // Auch eine Mulde, die im Raster erst an sechster Stelle steht, kann die ungünstigste sein (Prüfrunde 20.12.2026: steil,
  // drei Bermen, 1.21 statt 1.13)
  if (!seeds) {
    const all = [...starts.filter((p) => !p.step)];
    const count = all.length + SEARCH.more;
    for (const p of [...minima.slice(SEARCH.starts), ...[...coarse].sort(order)]) {
      if (all.length >= count) break;
      if (hopeless(p) || !all.every((q) => Math.max(Math.abs(p.ix - q.ix), Math.abs(p.iy - q.iy), Math.abs(p.ir - q.ir)) >= 3)) continue;
      all.push(p);
      starts.push({ ...p, step: dx / 2 });
    }
    // Dazu der beste Rasterpunkt an der Suchtiefe und der beste am Rand der Mittelpunkte: Nur von dort aus merkt die
    // Erweiterung (searchExtended), dass F ausserhalb weiter sinkt (3.27 statt 2.66)
    for (const onEdge of [(p) => p.ir === nr - 1, (p) => p.ix === 0 || p.ix === nx - 1 || p.iy === ny - 1]) {
      let top = null;
      for (const p of coarse) if (onEdge(p) && better(p, top)) top = p;
      if (top && !hopeless(top) && !all.includes(top)) {
        all.push(top);
        starts.push({ ...top, step: dx / 2 });
      }
    }
  }

  // 3. Verfeinerung in (x_A, x_B, ψ)
  const tol = zone ? THIN.tol * zone.width : 5e-4 * box.D;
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
      const ok = xc >= box.xMin - 1e-9 && xc <= box.xMax + 1e-9 && yc >= box.yLow - 1e-9 && yc <= box.yMax + 1e-9 && yc - R >= geo.yMin - 1e-9;
      if (ok) {
        const c = evaluate(xc, yc, R);
        if (c) cand = { ...c, xa, xb, psi };
      }
    }
    seen.set(key, cand);
    return cand;
  };
  const lift = 1e-6 * box.D;
  // ψ des Kreises durch A und B mit lotrechtem Eintritt in B (grösstes gültiges ψ)
  const verticalPsi = (xa, xb) => {
    const ya = groundY(geo.ground, xa);
    const yb = groundY(geo.ground, xb);
    if (!(xb > xa) || Number.isNaN(ya + yb)) return NaN;
    const half = Math.hypot(xb - xa, yb - ya) / 2;
    return Math.atan2(half, ((yb - ya) / 2 + lift) / ((xb - xa) / (2 * half))) / DEG;
  };
  // Besondere ψ für A und B, an denen die F-Landschaft knickt oder endet (wie die Geländeknicke für A und B):
  //   'v'  lotrechter Eintritt (Mittelpunkt knapp über B: y_c = y_B + 1e−6·D); grössere ψ ergeben keinen Gleitkörper
  //        von A bis B mehr, bei steilen Böschungen liegt das Minimum oft genau hier;
  //   'k±' Kreisunterkante berührt die Schichtgrenze k (tiefster Punkt zwischen A und B), z. B. über fester Schicht.
  // Mittelpunkt (m_x + n_x·d, m_y + n_y·d) auf der Mittelsenkrechten von AB, n = (−c_y, c_x)/|AB|, R = √(h² + d²).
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
  // Flache Startkreise in Gruppen, aus jeder Gruppe der beste (die besten insgesamt lägen alle in derselben Mulde):
  //   je Böschungsteil: am Fuss, um den Fuss herum, in der Fläche, über die Oberkante; je Schichtgrenze in der Böschungsfläche: knapp darüber,
//   an einer dünnen weichen Schicht dazu steiler.
  // Breiten b_min, 2·b_min und 4·b_min sowie bis zu den Geländeknicken dahinter, ψ klein.
  if ((!seeds || load) && Array.isArray(geo.parts)) {
    const bm = isNum(geo.minWidth) && geo.minWidth > 0 ? geo.minWidth : 0.1 * box.D;
    const groups = [];
    const group = (spans, angles = SEARCH.flatPsi) => {
      let top = null;
      for (const [xa, xb] of spans) {
        for (const psi of typeof angles === 'function' ? angles(xa, xb) : angles) {
          const cand = viaEnds(xa, xb, psi);
          if (cand && better(cand, top)) top = cand;
        }
      }
      if (top) groups.push({ ...top, step: bm / 2 });
    };
    const widths = [1.02 * bm, 2 * bm, 4 * bm];
    const strength = (l, h) => l.c + l.gamma * h * Math.tan(l.phi * DEG); // Scherfestigkeit in der Tiefe h, zum Vergleich zweier Schichten
    // weiche Schicht zwischen b_min über und unter der Höhe y, mit einer festeren darüber
    const parts = load ? [] : geo.parts;
    const weakNear = (y) => geo.layers.some((l, i) => i > 0 && l.yTop > y - bm && (!isNum(l.yBottom) || l.yBottom < y + bm) && strength(l, bm) < strength(geo.layers[i - 1], bm));
    const from = (xa) => [...widths.map((w) => [xa, xa + w]), ...geo.ground.filter((g) => g.x > xa + 1.02 * bm && g.x < gx1).map((g) => [xa, g.x])];
    for (const p of parts) {
      group(from(p.x0));
      group([0.2, 0.5, 0.8].flatMap((s) => widths.slice(0, 2).map((w) => [p.x0 - s * bm, p.x0 - s * bm + w])), SEARCH.toePsi);
      if (weakNear(p.y0)) {
        // Kreise, die vor dem Fuss austreten: Der Bogen muss unter dem Fuss durch (ψ > β) und darf oben höchstens lotrecht
        // eintreten. In steilen Böschungen ist dieses Band wenige Grad breit, feste ψ und Raster treffen es nicht (Prüfrunde
        // 20.12.2026: F bis dreimal so hoch wie richtig)
        const band = (xa, xb) => {
          const v = verticalPsi(xa, xb);
          return v > p.beta ? SEARCH.toeBand.map((t) => v + (p.beta - v) * t) : [];
        };
        for (const w of widths.slice(0, 2)) group([[p.x0, p.x0 + w]], SEARCH.toeFlat);
        for (const w of widths) group(SEARCH.toeShift.map((q) => [p.x0 - q * bm, p.x0 - q * bm + w]), band);
      }
      const inner = [];
      for (let k = 1; k < SEARCH.flatSteps; k++) inner.push(...from(p.x0 + (k / SEARCH.flatSteps) * (p.x1 - p.x0)));
      group(inner);
      group([0.1, 0.5, 0.9].flatMap((s) => widths.slice(0, 2).map((w) => [p.x1 + s * bm - w, p.x1 + s * bm])));
      geo.layers.forEach((l, i) => {
        if (!i || !(isNum(l.yTop) && l.yTop > p.y0 && l.yTop < p.y1)) return;
        const xs = p.x0 + (l.yTop - p.y0) * p.n + 1e-3 * bm;
        group(from(xs));
        // dünne weiche Schicht an dieser Grenze: Kreise, die hier austreten und steiler stehen als die flachen, je Breite
        // eine eigene Gruppe. Sonst fand auch ein dreimal so feines Raster das Minimum nicht (Prüfrunde 20.12.2026: F in
        // dünnen weichen Zwischenschichten bis doppelt so hoch wie richtig, vor dem 19.12. bis neunmal)
        const up = geo.layers[i - 1];
        const weak = strength(up, bm) < strength(l, bm) ? i - 1 : i;
        const below = geo.layers[weak + 1];
        const thick = Math.min(isNum(geo.layers[weak].yTop) ? geo.layers[weak].yTop : geo.H, geo.H) - (below ? below.yTop : -Infinity);
        if (!(thick < SEARCH.seamThick * bm)) return;
        const ends = (xa) => [...widths.map((w) => [xa, xa + w]), ...geo.ground.filter((g) => g.x > xa + 1.02 * bm && g.x < xa + 8 * bm && g.x < gx1).map((g) => [xa, g.x])];
        for (const span of ends(xs)) {
          group([span], SEARCH.seamPsi);
          group([span], (xa, xb) => [verticalPsi(xa, xb)]); // eigene Gruppe: Der beste Start führt nicht immer zum besten Kreis
        }
        if (below) {
          // Austritt in der weichen Schicht, der Bogen berührt ihre Unterkante oder tritt oben lotrecht ein: Dazwischen liegt
          // das Minimum meistens, und die Mulde ist so schmal, dass ein fester Winkel sie verfehlt
          const y0 = Math.max(p.y0, below.yTop);
          const y1 = Math.min(p.y1, isNum(geo.layers[weak].yTop) ? geo.layers[weak].yTop : p.y1);
          const touching = (xa, xb) => {
            const psi = specialPsi(xa, xb);
            const v = psi.get('v');
            return [...['+', '-'].map((sign) => psi.get(`${weak}${sign}`)).filter((x) => x <= v + 1e-9), v];
          };
          for (const w of y1 > y0 ? widths : []) group(SEARCH.seamExit.map((q) => p.x0 + (y0 + q * (y1 - y0) - p.y0) * p.n).map((xa) => [xa, xa + w]), touching);
        }
        const top = Math.min(p.y1, isNum(up.yTop) ? up.yTop : p.y1);
        if (top - l.yTop < 2 * bm) group(ends(p.x0 + ((l.yTop + top) / 2 - p.y0) * p.n), SEARCH.seamPsi);
      });
    }
    groups.sort(order);
    const limit = 2 * Math.min(groups.length ? groups[0].F : Infinity, minima.length ? minima[0].F : Infinity) + 1e-9;
    for (const p of groups.slice(0, SEARCH.flatStarts)) if (p.F <= limit) starts.push(p);
    // Auflast mit Abstand: Kreise von der Kante bis unter die Last, bei einer schmalen Last bis an ihren hinteren Rand. Sie sind steil,
    // die flachen Startkreise und das Raster verfehlen sie (Gegenprüfung vom 30.12.2026: 1.40 statt 1.30)
    // Mit options.load (setbackSearch) stattdessen vom Fuss, von den Bermen und den Schichtgrenzen in der Fläche aus, je Austritt einer
    if (geo.load && geo.load.x1 > 1e-9 && geo.crest) {
      const { x1, x2 } = geo.load;
      const top = geo.crest.x;
      const entries = [...new Set([...THIN.load.map((s) => Math.min(x2, (1 + s) * x1)), ...(x2 < 3 * x1 ? [x2] : [])])].map((xb) => top + Math.max(xb, 1.02 * bm));
      const exits = [top];
      if (load) {
        exits.push(...geo.ground.filter((p) => p.x > gx0 && p.x < top - 1e-6).map((p) => p.x));
        for (const p of geo.parts) for (const y of levels) if (y > p.y0 && y < p.y1) for (const s of [1e-3, 0.1]) exits.push(p.x0 + (y + s * (p.y1 - y) - p.y0) * p.n);
      }
      groups.length = 0;
      for (const xa of exits) group(entries.map((xb) => [xa, xb]), (a, b) => [...THIN.psi, ...specialPsi(a, b).values()]);
      starts.push(...groups.sort(order).slice(0, SEARCH.loadStarts).filter((p) => p.F <= (load || limit)));
    }
  }
  if (!starts.length && !zone) return null;

  // Schmale Kreise in dünnen Schichten: je Spanne der beste Startkreis, davon die besten verfeinern
  if (zone) {
    for (const [xa, xb] of zone.spans) {
      let top = null;
      for (const psi of [...THIN.psi, ...specialPsi(xa, xb).values()]) {
        const cand = viaEnds(xa, xb, psi);
        if (cand && better(cand, top)) top = cand;
      }
      if (top && top.F <= THIN.worth * zone.limit) starts.push({ ...top, step: zone.width });
    }
    // dazu der beste mit Eintritt hinter der Kante: Ohne Kohäsion verdrängen ihn sonst flache Splitter auf der Fläche, mit Auflast
    // liegt die Mulde aber dort
    const sorted = starts.sort(order);
    starts = sorted.slice(0, THIN.starts);
    const back = sorted.find((p) => p.right.y >= zone.y1 - 1e-6);
    if (back && !starts.includes(back)) starts.push(back);
    if (!starts.length) return null;
  }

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
  // schon gefundene Enden: Läuft ein flacher Startkreis in dieselbe Mulde, lohnt der Rest seiner Verfeinerung nicht
  const done = [];
  const known = (p, sa, sb, sp) => done.some((q) => q.F <= p.F + 1e-9 && Math.abs(p.xa - q.xa) <= sa && Math.abs(p.xb - q.xb) <= sb && Math.abs(p.psi - q.psi) <= sp);
  let best = null;
  for (const start of starts) {
    let cur = ends(start);
    const s0 = start.step ? [Math.min(dx / 2, start.step), Math.min(dx / 2, start.step), 4] : [dx / 2, dx / 2, 4];
    let [sa, sb, sp] = s0;
    let moves = 0;
    let from = cur.F; // F vor den letzten flatMoves Schritten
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
        // flacher Startkreis kriecht nur noch: Rest lohnt nicht (einzelne Böschungen rechneten sonst fünfmal so lange)
        if (start.step && ++moves >= SEARCH.flatMoves) {
          if (from - cur.F < SEARCH.flatGain * cur.F) break;
          from = cur.F;
          moves = 0;
        }
        sa = Math.min(2 * sa, s0[0]);
        sb = Math.min(2 * sb, s0[1]);
        sp = Math.min(2 * sp, s0[2]);
      } else {
        sa /= 2;
        sb /= 2;
        sp /= 2;
        if (sa < tol && sb < tol && sp < tolPsi) break;
        if (start.step && known(cur, sa, sb, sp)) break;
      }
    }
    done.push(cur);
    if (better(cur, best)) best = cur;
    if (rim) {
      const edge = searchEdge(geo, { center: { x: cur.xc, y: cur.yc }, R: cur.R });
      if (edge.bottom || edge.side) rim.push({ xc: cur.xc, yc: cur.yc, R: cur.R, F: cur.F, edge });
    }
    // Kreise am Ende jeder Verfeinerung (lokale Minima) als Startflächen der freien Gleitfläche; nur mit options.collect. Die
    // flachen Startkreise zählen nicht: Der beste Kreis ist ohnehin dabei, weitere verdrängen nur bessere Startflächen
    if (collect && !start.step) collect.push({ xc: cur.xc, yc: cur.yc, R: cur.R, F: cur.F, left: cur.left, right: cur.right });
  }

  // 4. Feinschliff des besten Kreises nach Nelder und Mead: In schmalen schrägen Tälern (Bogen knapp über oder unter einer
  // Schichtgrenze) bleibt die Verfeinerung mit festen Richtungen 1 bis 2 % über dem Minimum stehen
  if (zone && !(best.F < 1.05 * zone.limit)) return null;
  if (!seeds || zone || load) {
    const b = isNum(geo.minWidth) && geo.minWidth > 0 ? geo.minWidth : 0.1 * box.D;
    const unit = [b, b, 20];
    const point = (v) => {
      const cand = viaEnds(v[0] * unit[0], v[1] * unit[1], v[2] * unit[2]);
      return { v, cand, F: cand ? cand.F : Infinity };
    };
    const v0 = [best.xa / unit[0], best.xb / unit[1], best.psi / unit[2]];
    let sim = [v0, ...[-1, 1, 1].map((sign, k) => v0.map((x, j) => (j === k ? x + sign * SEARCH.polish : x)))].map(point);
    for (let it = 0; it < 40; it++) {
      sim.sort((p, q) => p.F - q.F);
      const [p0, p1, p2, p3] = sim;
      if (p3.F - p0.F < 1e-5 * p0.F) break;
      const along = (t) => point(p3.v.map((x, j) => {
        const mid = (p0.v[j] + p1.v[j] + p2.v[j]) / 3;
        return mid + t * (x - mid);
      }));
      const r = along(-1);
      if (r.F < p0.F) {
        const far = along(-2);
        sim[3] = far.F < r.F ? far : r;
      } else if (r.F < p2.F) {
        sim[3] = r;
      } else {
        const near = along(r.F < p3.F ? -0.5 : 0.5);
        if (near.F < Math.min(r.F, p3.F)) sim[3] = near;
        else sim = [p0, ...[p1, p2, p3].map((p) => point(p.v.map((x, j) => (x + p0.v[j]) / 2)))];
      }
    }
    for (const p of sim) if (p.cand && better(p.cand, best)) best = p.cand;
  }
  // Berührt der Kreis eine Schichtgrenze und tritt er zugleich lotrecht ein, so liegt er auf einer Kante, die keiner der
  // Schritte oben entlangführt: waagrecht verschieben (gleiche Höhe, gleicher Radius) hält beides ein
  for (let step = zone ? SEARCH.slide * 5 * zone.width : SEARCH.slide * box.D; step >= tol;) {
    let next = null;
    for (const xc of [best.xc - step, best.xc + step]) {
      if (xc < box.xMin - 1e-9 || xc > box.xMax + 1e-9) continue;
      const cand = evaluate(xc, best.yc, best.R);
      if (cand && better(cand, next)) next = cand;
    }
    if (next && better(next, best)) best = next;
    else step /= 2;
  }
  if (zone && !(best.F < zone.limit)) return null;

  const circle = circleCore(geo, best.xc, best.yc, best.R, cut, true);
  if (!circle) return null;
  circle.search = {
    tested, valid,
    grid: { xMin: box.xMin, xMax: box.xMax, yMin: box.yMin, yMax: box.yMax, rMin, rMax },
    starts: starts.length,
  };
  return circle;
}

// Gleicher Boden (γ, φ, c) in mehreren aufeinanderliegenden Schichten zählt als eine: sonst dürfte ein schmaler Kreis schmaler sein
// und F∞ mit Kohäsion wäre grösser, nur weil die Schicht geteilt ist. → [{ yTop, yBottom, gamma, phi, c, from, to }] (Nummern)
function soilBands(layers) {
  const bands = [];
  for (const l of layers) {
    const last = bands[bands.length - 1];
    if (last && last.gamma === l.gamma && last.phi === l.phi && last.c === l.c) Object.assign(last, { yBottom: l.yBottom, to: l.nr });
    else bands.push({ yTop: l.yTop, yBottom: l.yBottom, gamma: l.gamma, phi: l.phi, c: l.c, from: l.nr, to: l.nr });
  }
  return bands;
}

// Bleibt der Gleitkörper body in der Zone? Bogen nicht unter bottom, Eintritt nicht über top, schmaler als maxWidth (b_min:
// breitere Kreise deckt die Suche ab b_min ab – sonst gälte ihr Kreis, im Rauschen wiedergefunden, als schmal; searchThinLayers).
// Austritt im Böschungsteil, aus dem die Mindestbreite kommt (nicht unter foot, nicht hinter xTop, seinem oberen Rand): Sonst lief die Suche
// einer Schicht, die unter einer Berme nur wenig ansteht, bis an die Krone, und dort galt ein halb so breiter Körper wie nach der Schicht
// dort. An der Krone ist xTop die Kante (Entscheid vom 30.12.2026): Ein Bruch, der erst auf der Krone vor der Auflast austritt, ist ein
// Grundbruch auf ebenem Boden und kein Böschungsbruch; sein F hängt nicht vom Abstand der Auflast ab
function inZone(zone, xc, yc, R, body) {
  if (body.left.y < zone.foot - 1e-6 || body.left.x > zone.xTop + 1e-6) return false;
  const low = xc > body.left.x && xc < body.right.x ? yc - R : Math.min(body.left.y, body.right.y);
  return low >= zone.bottom - 1e-6 && body.right.y <= zone.top + 1e-6 && !(body.right.x - body.left.x >= zone.maxWidth - 1e-9);
}

// Schmale Kreise ganz in einer dünnen Schicht (Entscheid vom 21.12.2026, N1/N3): Die Suche beginnt bei b_min, das aus der
// Höhe des Böschungsteils folgt. In einer dünnen Schicht mit wenig Kohäsion rutscht aber ein viel kleinerer Körper zuerst (0.5 m
// Sand an der Krone, c = 0.01 kN/m²: 2.37 statt 1.07), und F sprang zwischen c = 0 (F∞ zählt) und c knapp über 0. Eine Schicht,
// die in der Böschungsfläche austritt, ist wie eine eigene kleine Böschung: Kreise, die ganz in ihr bleiben, werden ab der halben
// Höhe gesucht, die sie in der Fläche einnimmt. Dasselbe gilt für jedes Paket aufeinanderliegender Schichten; gleicher
// Boden in mehreren Schichten zählt als eine – sonst hinge F davon ab, wie derselbe Boden geteilt ist. Pakete, deren halbe
// Höhe b_min erreicht, deckt die Suche oben ab.
// main: Kreis der Suche ab b_min; Finf: massgebendes F∞ der Schichten ohne Kohäsion (null = keine). Ein schmaler Kreis zählt nur,
// wenn er auch darunter liegt: Ohne Kohäsion strebt er sonst von oben gegen F∞ und wäre ein Splitter an der Oberfläche.
// → { circle: ungünstigerer schmaler Kreis (search.thin = { from, to, minWidth }) | null, tested, valid,
// zones: Zahl der dünnen Schichten und Pakete }
export function searchThinLayers(geo, main, Finf = null, options = {}) {
  const out = { circle: null, tested: 0, valid: 0, zones: 0 };
  if (!geo || !main || !isNum(main.F) || !Array.isArray(geo.parts) || !isNum(geo.minWidth)) return out;
  const layers = soilBands(geo.layers);
  const n = layers.length;
  if (n < 2) return out;
  const zones = [];
  for (const p of geo.parts) {
    for (let i = 0; i < n; i++) {
      const top = i === 0 ? Infinity : layers[i].yTop;
      const y1 = Math.min(p.y1, top);
      if (y1 <= p.y0 + 1e-9) break;
      for (let k = i; k < n; k++) {
        const bottom = layers[k].yBottom === null ? -Infinity : layers[k].yBottom;
        const y0 = Math.max(p.y0, bottom);
        const h = y1 - y0;
        if (h <= 1e-6) continue;
        const width = THIN.width * h;
        if (width >= geo.minWidth - 1e-9) break;
        const at = (y) => p.x0 + (y - p.y0) * p.n;
        const spans = [];
        const add = (xa, xb) => {
          if (xb - xa >= width - 1e-9 && !spans.some(([a, b]) => Math.abs(a - xa) + Math.abs(b - xb) < 1e-6)) spans.push([xa, xb]);
        };
        // Auflast nahe der Kante: der schmalste Körper, der sie gerade noch trägt; liegt sie weiter weg, Körper von der Kante bis unter
        // die Last (ohne sie sprang F von 0.85 auf 1.43, sobald der Abstand die Mindestbreite überschritt). Je weiter weg, desto mehr
        // Last trägt der ungünstigste mit; einer, der sie nur berührt, gälte als aussichtslos (THIN.worth)
        if (geo.load && y1 >= geo.H - 1e-9 && geo.load.x1 < geo.minWidth) {
          for (const on of new Set([0.1 * width, ...THIN.load.map((s) => Math.max(0.1 * width, s * geo.load.x1))])) {
            const xb = at(y1) + geo.load.x1 + on;
            if (xb - at(y1) < geo.minWidth) add(Math.min(at(y1), xb - 1.001 * width), xb);
            // auch aus der Fläche: Von der Kante aus blieb die Verfeinerung dort stehen (weiche Schicht 0.55 m, Last ab 1.15 m: 1.012 statt 0.990)
            if (geo.load.x1 > 1e-9) for (const q of THIN.face) if (xb - at(y0 + q * h) < geo.minWidth) add(at(y0 + q * h), xb);
          }
          // schmale Last: Körper, die sie gerade ganz tragen (F hat am hinteren Rand einen Knick), Austritt an der Kante und in der Fläche
          if (isNum(geo.load.x2) && geo.load.x2 >= width && geo.load.x2 < geo.minWidth) for (const q of [1, ...THIN.exits]) add(at(y0 + q * h), at(y1) + geo.load.x2);
        }
        // wet: Höhe, bis zu der die Fläche im Wasser liegt (waagrechter Spiegel) – dort hält die Reibung am wenigsten
        const wet = geo.water && geo.water.kind === 'level' ? Math.min(y1, geo.H - geo.water.depth) - y0 : 0;
        for (const q of THIN.exits) {
          const xa = at(y0 + q * h);
          for (const s of THIN.inside) add(xa, at(y0 + s * h));
          if (y1 >= p.y1 - 1e-9) for (const s of THIN.behind) add(xa, at(y1) + s * h);
          if (wet > 1e-6) {
            const xw = at(y0 + q * wet);
            add(xw, xw + 1.001 * width);
            if (wet < h - 1e-6) for (const s of THIN.inside) add(xw, at(y0 + s * wet));
          }
        }
        // Schranke: F∞ mit c in der Tiefe h, u mit der lotrechten Wasserhöhe wie in den Lamellen – ein Kreis in der Zone hat dazu
        // Halt an den Enden. Sie gilt nicht (0 = immer suchen), wenn er Auflast tragen kann oder über eine Berme in den Böschungsteil
        // darüber reicht (der wirkt wie eine Auflast)
        const sb = Math.sin(p.beta * DEG);
        const cb = Math.cos(p.beta * DEG);
        const above = top > p.y1 + 1e-9 && y1 >= p.y1 - 1e-9 ? geo.parts.find((o) => Math.abs(o.y0 - p.y1) < 1e-9) : null;
        const loaded = (geo.load && y1 >= geo.H - 1e-9 && geo.load.x1 < 4 * h) || (above && above.x0 - at(y1) < 4 * h);
        const bound = loaded ? 0 : Math.min(...layers.slice(i, k + 1).map((l) => {
          const ru = geo.water ? (isNum(geo.gammaW) ? geo.gammaW : GAMMA_W) / l.gamma : 0;
          return Math.max(0, 1 - ru / (cb * cb)) * Math.tan(l.phi * DEG) * cb / sb + l.c / (l.gamma * h * sb * cb);
        }));
        // Pakete mit demselben Aufschluss (reichen nur unter die Fläche oder über ihren oberen Rand) sind dieselbe Suche: Es gilt das
        // grösste; i, k bleiben die Schichten im Aufschluss
        const same = zones.find((z) => z.part === p && Math.abs(z.y0 - y0) + Math.abs(z.zone.y1 - y1) < 1e-9);
        if (same) {
          same.zone.bottom = Math.min(same.zone.bottom, bottom);
          same.zone.top = Math.max(same.zone.top, top);
          same.bound = Math.min(same.bound, bound);
          same.i = Math.max(same.i, i);
          same.k = Math.min(same.k, k);
        } else zones.push({ part: p, y0, i, k, bound, zone: { bottom, top, y1, foot: p.y0, xTop: at(y1), width, maxWidth: geo.minWidth, spans, count: out } });
        if (bottom <= p.y0 - h) break; // tiefer reicht ein so schmaler Kreis kaum
      }
    }
  }
  out.zones = zones.length;
  // die Zone mit der kleinsten Schranke zuerst: Ihr Kreis erspart meist die übrigen (viele Schichten: sonst dreifache Rechenzeit)
  let limit = isNum(Finf) ? Math.min(main.F, (1 - THIN.below) * Finf) : main.F;
  for (const { bound, i, k, zone } of zones.sort((a, b) => a.bound - b.bound)) {
    if (bound >= limit) break;
    const found = searchCircle({ ...geo, minWidth: zone.width }, { slices: options.slices, maxArcStep: options.maxArcStep, zone: { ...zone, limit } });
    if (!found) continue;
    // Schichten im Aufschluss und die, in die der Bogen darüber hinaus reicht
    const low = found.center.x > found.exit.x && found.center.x < found.entry.x ? found.center.y - found.R : Math.min(found.exit.y, found.entry.y);
    const from = Math.min(i, layers.findIndex((l) => l.yBottom === null || l.yBottom < found.entry.y - 1e-6));
    const to = Math.max(k, layers.findIndex((l) => l.yBottom === null || l.yBottom <= low + 1e-6));
    found.search.thin = { from: layers[from].from, to: layers[to].to, minWidth: zone.width };
    out.circle = found;
    limit = found.F;
  }
  return out;
}

// ---------- Unendlich lange Böschung ----------

// Je Schicht, die die Böschungsfläche schneidet (0 < y < H): F = tan φ / tan β trocken, mit Wasser bis OK Gelände
// (1 − γ_w/γ)·tan φ / tan β; bei Hangwasser ('parallel') für den Boden der obersten Schicht mit dem Anteil m = (h₁ − d)/h₁
// (Gleitfläche an seiner Unterkante), wenn diese Unterkante in der Böschungsfläche liegt (über dem Fuss; Entscheid des Nutzers
// vom 21.12.2026: reichte die Schicht unter den Fuss, hing F∞ davon ab, wie derselbe Boden geteilt ist – 12 m: 1.07, 7 + 5 m:
// 1.38). Massgebend ist die kleinste Zeile. Die übrigen Böden rechnen bei Hangwasser mit F_w (Wasser bis OK Gelände),
// auch mit Flurabstand: Eine Dicke je Schicht (A32R2) machte F∞ ebenso von der Teilung abhängig (A33R, unsichere Seite).
// Waagrechter Spiegel: Wasser zählt für eine Schicht, wenn er den Teil der Böschungsfläche erreicht, den ihr Boden einnimmt
// (y_w > Unterkante des Bodens; beim untersten: y_w > 0 wie im Schema). Boden: gleicher Boden in aufeinanderliegenden Schichten (soilBands).
// Mit Bermen zählt jeder Böschungsteil für sich, mit seiner Neigung und seinem Wasser (Entscheid des Nutzers vom 26.12.2026; vorher
// zusammen die steilste Neigung und Wasser, sobald es den Boden irgendwo erreichte: unten 14° nass, oben 23.5° trocken gab 0.87 statt
// 1.51): row.parts nennt je Teil, in dem die Schicht ansteht, Neigung, Wasser und F; die Zeile selbst trägt den Teil mit dem kleinsten
// F (row.part, gleich → der unterste). governing.parts: die Teile mit diesem kleinsten F; null, wenn es in allen Teilen der Böschung gleich
// ist. Inf.beta ist der steilste Teil.
// Schichten ohne Kohäsion (c = 0) zählen zum Urteil (Entscheid vom 21.12.2026, Frage 9 der Prüfrunde 26-12): Eine
// solche Schicht kann dicht unter der Oberfläche abrutschen, die Kreissuche beginnt aber erst bei b_min. Ihre Zeilen
// tragen counts = true; massgebend (governing) ist dann die kleinste dieser Zeilen (governing.counts = true). Ohne
// solche Schicht bleibt F∞ ein Überschlag (die kleinste Zeile mit Kohäsion, counts = false, nicht im Urteil).
// Kohäsion (Entscheid vom 21.12.2026, N1): Gleitfläche parallel zur Böschung in der Tiefe z, F∞ = F(ohne c) + dFc mit
// dFc = c / (γ·z·sin β·cos β) – row.F bleibt ohne c, row.Fc ist mit c. z ist die Höhe, die der Boden im Böschungsteil einnimmt
// (Gleitfläche an ihrer Unterkante, unter dem Fuss endet sie am Fuss); mit m ist z = h₁ wie dort. Er zählt nicht zum Urteil:
// Eine waagrechte Schicht ist in der Böschung nur rund doppelt so lang wie dick, die Formel lässt den Halt an den Enden weg
// und liegt darum weit zu tief (Beispiel Lehm 0.93, Kreis 1.59). Für das Urteil sorgen die schmalen Kreise (searchThinLayers).
export function infiniteSlope(geo) {
  if (!geo || !isNum(geo.beta) || !isNum(geo.H) || !Array.isArray(geo.layers)) return null;
  const parts = Array.isArray(geo.parts) && geo.parts.length ? geo.parts : [{ y0: 0, y1: geo.H, beta: geo.beta }];
  const berms = parts.length > 1;
  const bands = soilBands(geo.layers);
  const under = (y) => (y === null ? -Infinity : y);
  const gw = isNum(geo.gammaW) && geo.gammaW > 0 ? geo.gammaW : GAMMA_W;
  const water = geo.water || null;
  const kind = water ? water.kind : null;
  const yw = kind === 'level' && isNum(water.depth) ? geo.H - water.depth : null;
  const rows = [];
  // F des Bodens band (Werte der Schicht l) in einem Böschungsteil p
  const inPart = (l, band, p) => {
    const y0 = Math.max(p.y0, under(band.yBottom));
    const y1 = Math.min(p.y1, band === bands[0] ? Infinity : band.yTop);
    const beta = p.beta;
    const base = Math.tan(l.phi * DEG) / Math.tan(beta * DEG);
    // γ < γ_w (leichter als Wasser): keine wirksame Normalspannung, F = 0 statt negativ
    const s = { beta, Fdry: base, Fwet: Math.max(0, 1 - gw / l.gamma) * base, m: null, Fm: null };
    const h1 = band === bands[0] && band.yBottom !== null && band.yBottom > 1e-9 ? band.yTop - band.yBottom : null;
    if (kind === 'parallel' && h1 !== null && isNum(water.depth)) {
      s.m = Math.max(0, Math.min(1, (h1 - water.depth) / h1));
      s.Fm = Math.max(0, 1 - (s.m * gw) / l.gamma) * base;
    }
    let use = 'dry';
    if (kind === 'parallel') use = s.m !== null ? 'm' : 'wet';
    // Spiegel genau an der Unterkante des Bodens: trocken. Die Höhen sind Summen gerundeter Zahlen: Ohne die Toleranz galt 1.1 + 2.2 m
    // Sand mit Spiegel in 3.3 m Tiefe als nass, 3.3 m Sand als trocken
    else if (kind === 'level' && yw !== null && yw > Math.max(0, y0) + 1e-9) use = 'wet';
    s.case = use;
    s.F = use === 'm' ? s.Fm : use === 'wet' ? s.Fwet : s.Fdry;
    s.counts = !(l.c > 0);
    s.z = s.m !== null ? h1 : y1 - y0 > 0 ? y1 - y0 : geo.H;
    s.dFc = l.c > 0 ? l.c / (l.gamma * s.z * Math.sin(beta * DEG) * Math.cos(beta * DEG)) : 0;
    s.Fc = s.F + s.dFc;
    return { values: s, y0, y1 };
  };
  // Gleicher Boden in mehreren aufeinanderliegenden Schichten zählt als eine (Prüfung vom 21.12.2026): Wasser, m und z gelten für den
  // ganzen Boden (band) im Böschungsteil – sonst hinge F∞ davon ab, wie derselbe Boden geteilt ist. Jede Schicht trägt die Teile, in
  // denen sie selbst ansteht; zusammen sind das alle Teile des Bodens
  geo.layers.forEach((l, i) => {
    if (!(i === 0 || l.yTop > 0)) return;
    if (l.yBottom !== null && l.yBottom >= geo.H) return;
    const band = bands.find((b) => l.nr >= b.from && l.nr <= b.to);
    const meets = (o, top) => (p) => Math.min(p.y1, top) - Math.max(p.y0, under(o.yBottom)) > 1e-9;
    let at = berms ? parts.filter(meets(l, i === 0 ? Infinity : l.yTop)) : parts;
    if (!at.length) at = parts.filter(meets(band, band === bands[0] ? Infinity : band.yTop));
    if (!at.length) at = [parts.find((p) => l.yTop > p.y0 && l.yTop <= p.y1 + 1e-9) || parts[parts.length - 1]];
    const list = at.map((p) => ({ part: isNum(p.nr) ? p.nr : parts.indexOf(p) + 1, ...inPart(l, band, p) }));
    let best = list[0];
    for (const s of list) if (s.values.Fc < best.values.Fc - 1e-12) best = s;
    const row = { id: l.id, nr: l.nr, phi: l.phi, gamma: l.gamma, c: l.c, ...best.values };
    if (berms) Object.assign(row, { part: best.part, parts: list.map((s) => ({ part: s.part, y0: s.y0, y1: s.y1, ...s.values })) });
    rows.push(row);
  });
  // massgebend: kleinste Zeile ohne Kohäsion; gibt es keine, die kleinste überhaupt, mit c (gleich → die obere Schicht)
  const pool = rows.some((r) => r.counts) ? rows.filter((r) => r.counts) : rows;
  let governing = null;
  for (const row of pool) {
    if (!governing || row.Fc < governing.F - 1e-12) governing = { id: row.id, nr: row.nr, case: row.case, F: row.Fc, counts: row.counts };
  }
  if (governing && berms) {
    const same = rows.find((row) => row.nr === governing.nr).parts.filter((s) => s.Fc <= governing.F * (1 + 1e-9) + 1e-12);
    governing.parts = same.length === parts.length ? null : same.map((s) => s.part);
  }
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
    parts.push({ id: lay.id, nr: lay.nr, l: li, c: lay.c, phi: lay.phi, W: Wi, U: Ui, N: Ni, R: Ri });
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

// Regeln der freien Fläche: steilster Abschnitt [°]; kleinste Tiefe unter dem Gelände im Verhältnis zum Abstand vom
// näheren Ende (stripOk, nur in der Suche)
export const FREE_SURFACE = Object.freeze({ maxAlpha: 85, strip: 0.02 });
// Hinweis slFreeCohesive: massgebende freie Fläche mit φ (mit SIA 267 φ_d) höchstens so gross [°] an allen
// Lamellenbasen, d. h. Boden mit fast nur Kohäsion (φ = 0 ist in der App nicht eingebbar, LIMITS.phi ab 0.1°)
export const FREE_COHESIVE_PHI = 5;
// „Knapp erfüllt“ (Vorschlag 5, Entscheid vom 21.12.2026): massgebende freie Fläche mit F_erf ≤ F < FREE_CLOSE · F_erf;
// die Suche ist auf rund 1 % genau (sl.verdict.close, Text slFreeClose)
export const FREE_CLOSE = 1.02;
// Spencer: Toleranz für F_f = F_m (relativ; in der Suche searchTolerance); höchstens maxIterations Schritte für θ;
// |θ| ≤ maxTheta [°]; Nenner m_θ grösser als minDen; scan: Schrittweite [°] beim Abtasten von θ, wenn die Sekante
// nicht zum Ziel führt. Nur Suche und analysePolyline ohne anyWidth:
//   Zug (Prüfung wie Duncan & Wright, SLOPE/W): Σ negative / Σ positive effektive Basis-Normalkräfte N′ höchstens
//   tensionN, −E_min / E_max höchstens tensionE. Bei Wasser im Zugriss ohne dessen Anteil −P_w·sin α am N′ der letzten
//   Lamelle: Der Anteil hängt an ihrer Breite, F sprang mit der Lamellenzahl (0.56 mit 20, 1.53 mit 90 Lamellen), und zieht
//   das Wasser dort an der Basis, reisst der Boden nur weiter auf. Gemessen an Spencer am Bishop-Kreis (83 Kreise, β 20–60°, c 3–30,
//   φ 0.1–30°): Lösung mit θ > 0 N ≤ 0.036, E ≤ 0.45; mit θ < 0 N ≥ 0.075, E ≥ 0.73 – die Grenzen lassen alle Kreise zu.
//   Fachlich zu bestätigende Annahme (08.12.2026).
//   Oberer Ast: F_f(θ) und F_m(θ) schneiden sich meist zweimal. Es gilt nur der Schnittpunkt, in dem F_f mit θ steigend
//   durch F_m geht (so das Bild bei Spencer 1967). Im anderen, unteren liegt θ tiefer, oft weit unter 0: Die Kräfte
//   zwischen den Lamellen treiben dann das Rutschen an, F ist viel zu klein. θ mindestens minTheta [°]; leicht negative
//   Werte kommen in fast reinem Ton vor. Kleinstes m_θ mindestens minM: Nahe am Pol einer Lamelle (m_θ → 0) wird ihre
//   Kraft Q beliebig gross. Fachlich zu bestätigende Annahme (20.12.2026).
export const SPENCER = Object.freeze({
  tolerance: 1e-9, searchTolerance: 1e-7, maxIterations: 60, maxTheta: 60, minDen: 1e-9, scan: 5,
  tensionN: 0.05, tensionE: 0.5, minTheta: -10, minM: 0.05,
});
// Zugriss: Bindiger Boden kann oben lotrecht aufreissen. Der Gleitkörper endet dann am Riss, die Kohäsion darüber fehlt. Der
// Riss reicht vom Gelände höchstens so tief wie die Zugzone nach Rankine (σ′_v·K_a − 2·c·√K_a ≤ 0 bis zum Rissgrund, bei
// einer Schicht z ≤ z_0 = 2·c / (γ·tan(45° − φ/2))) und steht dort, wo F am kleinsten ist. Es gilt das kleinere F, mit oder
// ohne Riss, je mit denselben Prüfungen. Orte je Fläche: Zugzone vom Eintritt aus in steps Schritten abgetastet, je Bereich
// places Orte, der beste auf tol des Bereichs genau. Ein Riss flacher als minDepth [m] zählt nicht. Wasser im Riss bis zum
// Wasserspiegel: waagrechte Kraft P_w = ½·γ_w·h_w² auf die letzte Lamelle, Angriff h_w / 3 über dem Rissgrund. Fachlich zu
// bestätigende Annahme (09.12.2026). Bis 20.12.2026 gab es den Riss nur bei zu viel Zug und nur am Nulldurchgang der
// Zwischenkraft E bzw. am Ende der Zugzone: F lag bei steilen bindigen Böschungen bis 43 % zu hoch.
export const CRACK = Object.freeze({ minDepth: 0.01, steps: 24, places: 6, tol: 1e-3 });
// Suche: Abschnitte der Startflächen (segments) und nach der Verfeinerung (refine); Startflächen aus Kreisen (circles:
// die besten so vielen); Grobsuche mit Janbu ab step·D bis unter roughTol·D. Dann mit Spencer, je ab spencerStep·D:
// zuerst ohne gemeinsame Bewegungen von den spencer besten Enden der Grobsuche und den Startflächen (ausser weiteren
// Kreisen des Rasters) aus bis unter spencerTol·D, mit Zugriss zuerst nur bis unter spencerCut·D und die singleKeep besten
// weiter; danach mit gemeinsamen Bewegungen von den spencer besten Enden der Grobsuche und den jointFrom besten Flächen aus
// bis unter spencerCut·D, die spencerKeep besten bis unter spencerTol·D. Feiner geht es nur mit F höchstens
// (1 + spencerMargin)-mal so gross wie das kleinste; die übrigen laufen unverfeinert zusätzlich mit (extra). Mit Zugriss beginnt die Suche je Fläche an zwei Orten des Risses, im
// zweiten Teil nur, wenn F am zweiten höchstens (1 + startMargin)-mal so gross ist. Im ersten Teil zählen die Enden aus
// Startpunkten mit noch grösserem F nicht auf singleKeep, jointFrom, spencerKeep und refineJoint: Sie kommen dazu, wenn
// sie selbst unter den besten sind (pick). Die refineJoint besten werden verfeinert (refine Abschnitte) und ab
// refineStep·D bis unter tol·D weiter gesucht; höchstens maxSweeps Durchgänge je Mustersuche, mit gemeinsamen Bewegungen
// und beim Verfeinern halber Schritt auch dann, wenn ein Durchgang F um weniger als minGain (bezogen) senkt; zuletzt von
// der besten Fläche aus höchstens again-mal nochmals ab againStep·D, dazu von höchstens zwei weiteren mit F höchstens
// (1 + againMargin)-mal so gross, zuerst nur bis unter againRough·D. Danach getrennt dasselbe von den planes besten ebenen
// Flächen aus, in drei Gruppen je für sich (planeStarts, Neigung in Schritten von planeStep [°]), mit den Enden, deren F höchstens (1 + planeMargin)-mal so
// gross ist wie das bisher kleinste. Zuletzt mit einer Auflast von Flächen mit einem Knick unter ihrem Rand aus (edgeStarts, mit
// Zugriss nur bei F höchstens (1 + edgeCrack)-mal so gross wie die beste der Gruppe), deren F höchstens (1 + edgeMargin)-mal so
// gross ist: zuerst von den edges besten mit zwei Abschnitten, den edgesBent besten mit vier, den edgesCrest besten mit einem
// Knick unter der Böschungskante und den edgesToe besten je Art vom Fuss des obersten Teils aus, dann je Form die edgeKeep besten
// mit F höchstens (1 + edgeNear)-mal so gross halbiert, bis es edgeSegments Abschnitte sind. Schritte dabei bezogen auf edgeSize-mal
// die Breite des Gleitkörpers statt auf D (wenn das kleiner ist), bis unter edgeTol, nach dem letzten Halbieren tol. Danach einmal
// zwei Knoten umsetzen (remesh) und mit dem Schritt edgeStep weiter
export const FREE_SEARCH = Object.freeze({
  segments: 6, refine: 12, circles: 2, step: 0.1, roughTol: 0.01, spencer: 3, spencerStep: 0.05, startMargin: 0.2,
  spencerCut: 0.02, singleKeep: 2, spencerKeep: 4, spencerMargin: 0.3, spencerTol: 0.004, jointFrom: 4, refineJoint: 1,
  minGain: 3e-5, refineStep: 0.005, tol: 1e-3, maxSweeps: 300, again: 2, againMargin: 0.02, againRough: 0.02, againStep: 0.1,
  planes: 6, planeStep: 2.5, planeMargin: 0.3,
  edges: 6, edgesBent: 8, edgesCrest: 4, edgesToe: 3, edgeMargin: 0.3, edgeKeep: 3, edgeNear: 0.3, edgeSegments: 8, edgeSize: 2, edgeTol: 0.008,
  edgeStep: 0.01, edgeCrack: 0.1,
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
  const extra = [];
  const inner = (x) => {
    if (isNum(x) && x > x0 + 1e-9 && x < x1 - 1e-9) extra.push(x);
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
  // die gleich breiten Grenzen sind schon geordnet: die wenigen übrigen einmischen (die Suche ruft das sehr oft auf)
  extra.sort((a, b) => a - b);
  const out = [];
  const push = (x) => {
    if (!out.length || Math.abs(x - out[out.length - 1]) > 1e-9) out.push(x);
  };
  let e = 0;
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    while (e < extra.length && extra[e] <= x) push(extra[e++]);
    push(x);
  }
  while (e < extra.length) push(extra[e++]);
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

// Regeln der Suche für die freie Fläche: b_min, t_min, die Grenzwinkel nach Rankine und kein Streifen entlang des Geländes
const searchRules = (geo) => ({ minWidth: geo.minWidth, minThickness: freeMinThickness(geo), rankine: true, strip: FREE_SURFACE.strip, exitMax: geo.crest ? geo.crest.x : null });

// Ist der Polygonzug zulässig (ohne die Lamellen)? Immer: Enden auf dem Gelände, x streng steigend, |α| ≤ 85°, α nimmt
// nach rechts nie ab, im Bild. rules (null = nur diese): minWidth (b_min), minThickness (t_min), rankine (jeder
// Abschnitt zwischen −(45° − φ/2) und 45° + φ/2, φ der Schicht in seiner Mitte: nicht steiler als der passive bzw.
// aktive Bruchkeil nach Rankine), strip (stripOk), exitMax (Austritt höchstens an der Böschungskante: Ganz auf der Krone wäre es ein
// Grundbruch unter der Last; Entscheid des Nutzers vom 30.12.2026, „Ja, auch freie“)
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
  if (isNum(rules.exitMax) && nodes[0].x > rules.exitMax + 1e-6) return false;
  if (isNum(rules.minWidth) && nodes[k - 1].x - nodes[0].x < rules.minWidth - 1e-9) return false;
  if (isNum(rules.minThickness) && rules.minThickness > 0 && polyThickness(geo, nodes) < rules.minThickness - 1e-9) return false;
  if (rules.rankine && !rankineOk(geo, nodes)) return false;
  if (isNum(rules.strip) && !stripOk(geo, nodes, rules.strip)) return false;
  return true;
}

// Kein Streifen entlang des Geländes: An jedem inneren Knoten und jedem Geländeknick liegt die Fläche mindestens ratio-mal
// so tief unter dem Gelände, wie das nähere Ende waagrecht entfernt ist. Ohne Kohäsion trägt ein Streifen ohne Dicke nichts
// bei; die Suche zog ihn sonst bis 40 m vor den Fuss (Prüfrunde 20.12.2026), und für den Gleitkörper blieben wenige Lamellen
function stripOk(geo, nodes, ratio) {
  const x0 = nodes[0].x;
  const x1 = nodes[nodes.length - 1].x;
  // über dem Gelände: kein Streifen, sondern ungültig (polySlices, Grund „above“)
  const deep = (x, y) => {
    const t = groundY(geo.ground, x) - y;
    return t < 0 || t >= ratio * Math.min(x - x0, x1 - x) - 1e-9;
  };
  for (let i = 1; i < nodes.length - 1; i++) if (!deep(nodes[i].x, nodes[i].y)) return false;
  let i = 1;
  for (const p of geo.ground) {
    if (p.x <= x0 || p.x >= x1) continue;
    while (nodes[i].x < p.x) i++;
    const a = nodes[i - 1];
    const b = nodes[i];
    if (!deep(p.x, a.y + ((p.x - a.x) / (b.x - a.x)) * (b.y - a.y))) return false;
  }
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

// Zahlenfelder für m Lamellen. sharedFields: immer dieselben, für Flächen, von denen nur F bleibt. Die Suche rechnet über
// zehntausend Flächen, und neue Felder für jede kosteten ein Zehntel der Rechenzeit
const sliceFields = (m) => ({
  b: new Float64Array(m), V: new Float64Array(m), u: new Float64Array(m), num: new Float64Array(m),
  sinA: new Float64Array(m), cosA: new Float64Array(m), tanP: new Float64Array(m), c: new Float64Array(m),
  x: new Float64Array(m), y: new Float64Array(m),
});
let shared = null;
const sharedFields = (m) => {
  if (!shared || shared.b.length < m) shared = sliceFields(Math.max(64, 2 * m));
  return shared;
};

// Lamellen unter dem Polygonzug (gleiche Regeln wie Bishop). → Daten für Janbu und Spencer oder null (why.reason wie
// OWN_CIRCLE_REASONS). detail: zusätzlich die Zeilen für das Ergebnis. reuse: Die Daten gelten nur bis zum nächsten Aufruf
// mit reuse (sharedFields).
function polySlices(geo, nodes, n, detail, why = null, reuse = false) {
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
    ...(reuse ? sharedFields(m) : sliceFields(m)),
    sumDrive: 0, sumW: 0, sumP: 0, sumU: 0, shear: false, hasC: false, hasPhi: false,
    rows: detail ? [] : null,
  };
  // Gelände bei x wie groundY; x nimmt zu, darum genügt der laufende Abschnitt (die Suche ruft das am häufigsten auf)
  let seg = 0;
  const top = (x) => {
    while (seg < ground.length - 2 && ground[seg + 1].x < x - 1e-9) seg++;
    const a = ground[seg];
    const b = ground[seg + 1];
    return x > a.x + 1e-9 && x < b.x - 1e-9 ? a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y) : groundY(ground, x);
  };
  // Abschnitt j des Polygonzugs (mit sin α und cos α), je Abschnitt nur einmal gerechnet
  let j = -1;
  let A = null;
  let dx = 0;
  let dy = 0;
  let s = 0;
  let c = 0;
  const baseY = (x) => A.y + ((x - A.x) * dy) / dx;
  const segment = (k) => {
    j = k;
    A = nodes[j];
    const B = nodes[j + 1];
    dx = B.x - A.x;
    dy = B.y - A.y;
    const len = Math.hypot(dx, dy);
    s = dy / len;
    c = dx / len;
  };
  segment(0);
  for (let i = 0; i < m; i++) {
    const xL = xs[i];
    const xR = xs[i + 1];
    const b = xR - xL;
    if (b <= 1e-9) continue;
    const xM = (xL + xR) / 2;
    while (j < nodes.length - 2 && nodes[j + 1].x <= xM) segment(j + 1);
    if (b / c <= sliver) continue;
    const e = Math.min(1e-7, b * 1e-6);
    const xa = xL + e;
    const xb = xR - e;
    const gL = top(xa);
    const gM = top(xM);
    const gR = top(xb);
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
    const tp = tab.tanPhi[k];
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

// Zahlenfelder von spencerSolve. scratchFor: immer dieselben, wie sharedFields. Nicht für polyBody: Es rechnet mit A, D, C, T
// und arm der Lösung weiter und löst dazwischen noch Flächen mit Zugriss
const solveFields = (n) => Array.from({ length: 6 }, () => new Float64Array(n));
let scratch = null;
const scratchFor = (n) => {
  if (!scratch || scratch[0].length < n) scratch = solveFields(Math.max(64, 2 * n));
  return scratch;
};

// Spencer für die Lamellen d: Lösung (F, θ) mit F_f(θ) = F_m(θ) bis auf tolerance (relativ). guess: { F, theta [rad] }
// als Start (Suche).
// → { F, theta [rad], Ff, Fm, point, iterations: [{ theta [rad], Ff, Fm }] (in Rechenreihenfolge, die letzte Zeile ist
// die Lösung), tension: { N, E, ok } } oder null (why.reason 'mAlpha' | 'iteration' | 'tension'). Gibt es mehrere
// Lösungen, gilt die mit θ am nächsten beim Start (θ0 = 0 bzw. guess.theta). bounded: nur Lösungen auf dem oberen Ast mit
// θ ≥ SPENCER.minTheta. check (Zug und m_θ, tensionAt): Verletzt die Lösung die Grenzen, gilt unter den übrigen die
// zulässige mit dem kleinsten Zug, sonst keine ('tension'). reuse: Die Felder der Lösung (A, D, C, T, arm) gelten nur bis zum
// nächsten Aufruf mit reuse.
function spencerSolve(d, nodes, guess = null, why = null, tolerance = SPENCER.tolerance, check = false, bounded = check, reuse = false) {
  const n = d.count;
  const { sinA, cosA, tanP, b, V, u, c } = d;
  // Zähler ohne 1/F und Antrieb: A_i = c·l + (V·cos α − u·l)·tan φ, D_i = V·sin α (l = b / cos α)
  const [A, D, C, T, G, arm] = reuse ? scratchFor(n) : solveFields(n);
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
  const { x: px, y: py } = point;
  const { x: dX, y: dY } = d;
  const eps = SPENCER.minDen;
  let theta = NaN;
  // Werte für θ: C = cos(α − θ), T = sin(α − θ)·tan φ, G = A·C + D·T (für die Ableitung nach r), arm = (x − x_0)·sin θ −
  // (y − y_0)·cos θ; zulässiger Bereich von r = 1/F, in dem alle m_θ = C + T·r > eps
  let rLo = 0;
  let rHi = Infinity;
  const setTheta = (th) => {
    theta = th;
    const ct = Math.cos(th);
    const st = Math.sin(th);
    rLo = 1e-4;
    rHi = 1e4;
    for (let i = 0; i < n; i++) {
      const ca = cosA[i];
      const sa = sinA[i];
      const ci = ca * ct + sa * st;
      const ti = (sa * ct - ca * st) * tanP[i];
      C[i] = ci;
      T[i] = ti;
      G[i] = A[i] * ci + D[i] * ti;
      arm[i] = (dX[i] - px) * st - (dY[i] - py) * ct;
      if (ti === 0) {
        if (!(ci > eps)) return false;
      } else if (ti > 0) {
        if (!(ci > eps)) rLo = Math.max(rLo, (eps - ci) / ti);
      } else if (ci > eps) {
        rHi = Math.min(rHi, (ci - eps) / -ti);
      } else {
        return false;
      }
    }
    return rLo < rHi;
  };
  // Σ w_i·Q_i und Ableitung nach r = 1/F; Q_i = (A_i·r − D_i) / (C_i + T_i·r)
  // (Ableitung in slopeAt; valueAt ohne sie, weil das Einschachteln nur das Vorzeichen braucht: zwei Drittel der Aufrufe)
  let slopeAt = 0;
  const sumAt = (r, moment) => {
    let s = 0;
    let ds = 0;
    if (moment) {
      for (let i = 0; i < n; i++) {
        const den = C[i] + T[i] * r;
        const w = arm[i];
        s += (w * (A[i] * r - D[i])) / den;
        ds += (w * G[i]) / (den * den);
      }
      s += M0;
    } else {
      for (let i = 0; i < n; i++) {
        const den = C[i] + T[i] * r;
        s += (A[i] * r - D[i]) / den;
        ds += G[i] / (den * den);
      }
    }
    slopeAt = ds;
    return s;
  };
  const valueAt = (r, moment) => {
    let s = 0;
    if (moment) {
      for (let i = 0; i < n; i++) s += (arm[i] * (A[i] * r - D[i])) / (C[i] + T[i] * r);
      return s + M0;
    }
    for (let i = 0; i < n; i++) s += (A[i] * r - D[i]) / (C[i] + T[i] * r);
    return s;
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
    const f0 = sumAt(start, moment);
    const df0 = slopeAt;
    if (!Number.isFinite(f0)) return null;
    if (f0 === 0) return start;
    let up = start;
    let dn = start;
    let fUp = f0;
    let fDn = f0;
    if (moment) {
      // vom Start aus nach beiden Seiten in Faktoren 1.5 gehen, bis das Vorzeichen wechselt
      for (let k = 0; k < 60 && a === null; k++) {
        if (up < hi) {
          const nx = Math.min(hi, up * 1.5);
          const fn = valueAt(nx, moment);
          if (Number.isFinite(fn) && fn * fUp <= 0) [a, bb] = [up, nx];
          up = nx;
          fUp = fn;
        }
        if (a === null && dn > lo) {
          const nx = Math.max(lo, dn / 1.5);
          const fn = valueAt(nx, moment);
          if (Number.isFinite(fn) && fn * fDn <= 0) [a, bb] = [nx, dn];
          dn = nx;
          fDn = fn;
        }
        if (up >= hi && dn <= lo) break;
      }
    } else {
      // ΣQ steigt mit r vom Antrieb (negativ) zum Widerstand (positiv). Nahe am Pol einer Lamelle (m_θ → 0, r → rHi) fällt
      // es oft wieder; diese zweite Nullstelle bedeutet nichts. Darum bei ΣQ < 0 zuerst nach oben, sonst nach unten
      for (let k = 0; k < 60 && a === null && f0 < 0 && up < hi; k++) {
        const nx = Math.min(hi, up * 1.5);
        const fn = valueAt(nx, moment);
        if (Number.isFinite(fn) && fn >= 0) [a, bb] = [up, nx];
        up = nx;
        fUp = fn;
      }
      for (let k = 0; k < 60 && a === null && dn > lo; k++) {
        const nx = Math.max(lo, dn / 1.5);
        const fn = valueAt(nx, moment);
        if (fDn > 0 && Number.isFinite(fn) && fn <= 0) [a, bb] = [nx, dn];
        dn = nx;
        fDn = fn;
      }
    }
    if (a === null) return null;
    let fa = a === start ? f0 : valueAt(a, moment);
    // Grenzt der Bereich an den Start, beginnt Newton dort (spart in der Suche ein paar Schritte), sonst in der Mitte
    let r = a === start || bb === start ? start - f0 / df0 : NaN;
    if (!(r > a && r < bb)) r = (a + bb) / 2;
    for (let it = 0; it < 100; it++) {
      const f = sumAt(r, moment);
      const df = slopeAt;
      if (!Number.isFinite(f)) return null;
      if (f === 0) return r;
      if (f * fa < 0) bb = r;
      else {
        a = r;
        fa = f;
      }
      let next = r - f / df;
      const newton = next > Math.min(a, bb) && next < Math.max(a, bb) && Number.isFinite(next);
      if (!newton) next = (a + bb) / 2;
      // Newton verdoppelt die gültigen Stellen je Schritt: nach einem Schritt von 1e−8 ist next auf Rundungsfehler genau
      if (Math.abs(next - r) <= (newton ? 1e-8 : 1e-14) * Math.max(1, r)) return next;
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
  // Grenzen. N = Σ (negative N′) / Σ (positive N′), beide ohne den Anteil des Wassers im Zugriss (siehe SPENCER),
  // E = −E_min / E_max (0 ohne negative E); ok: N ≤ SPENCER.tensionN,
  // E ≤ SPENCER.tensionE und alle m_θ ≥ SPENCER.minM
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
    let m = Infinity;
    for (let i = 0; i < n; i++) {
      m = Math.min(m, C[i] + T[i] * r);
      const Q = (A[i] * r - D[i]) / (C[i] + T[i] * r);
      const Ne = V[i] * cosA[i] - Q * (sinA[i] * ct - cosA[i] * st) - hExt(i) * sinA[i] - (u[i] * b[i]) / cosA[i];
      const Nt = Ne + hExt(i) * sinA[i];
      if (Nt < 0) neg -= Nt;
      else pos += Nt;
      Z += Q;
      if (i < n - 1) {
        Emin = Math.min(Emin, Z * ct);
        Emax = Math.max(Emax, Z * ct);
      }
    }
    const N = pos > 0 ? neg / pos : neg > 0 ? Infinity : 0;
    const E = !(Emin < 0) ? 0 : Emax > 0 ? -Emin / Emax : Infinity;
    // Schlussrechnung (engere Toleranz als in der Suche): Die Suche endet oft genau an einer Grenze, die Fläche läge sonst
    // knapp darüber
    const slack = tolerance < SPENCER.searchTolerance ? 1.001 : 1;
    return { N, E, ok: N <= slack * SPENCER.tensionN && E <= slack * SPENCER.tensionE && m >= SPENCER.minM / slack };
  };
  const tMax = SPENCER.maxTheta * DEG;
  const tMin = bounded ? SPENCER.minTheta * DEG : -tMax;
  const done = (p) => Math.abs(p.g) <= tolerance * Math.abs(p.Ff);
  // θ lässt sich nicht mehr feiner teilen: Lösung, wenn F_f und F_m bis auf Rundungsfehler gleich sind
  const level = (p) => Math.abs(p.g) <= 1e-6 * Math.max(1, Math.abs(p.Ff));
  const F0 = guess && isNum(guess.F) && guess.F > 0 ? guess.F : 1.5;
  const th0 = guess && isNum(guess.theta) ? Math.max(tMin, Math.min(tMax, guess.theta)) : Math.max(tMin, 0);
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
    if (!Number.isFinite(th) || th > tMax || th < tMin) break;
    if (Math.abs(th - q.theta) <= 1e-12) {
      if (level(q)) found = q; // sonst ein Sprung: F_f und F_m treffen sich dort nicht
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
  // θ abtasten (Schritt SPENCER.scan): alle Vorzeichenwechsel von F_m − F_f (bounded: nur die des oberen Asts), nach dem
  // Abstand zu θ0 geordnet
  const scanPairs = () => {
    const pts = [];
    for (let th = tMin / DEG; th <= SPENCER.maxTheta + 1e-9; th += SPENCER.scan) {
      const r = at(th * DEG, F0);
      if (r) pts.push(r);
    }
    const pairs = [];
    for (let k = 1; k < pts.length; k++) {
      const x = pts[k - 1];
      const y = pts[k];
      if (bounded && !(x.g > 0)) continue;
      if (x.g * y.g <= 0 && Math.abs(y.theta - x.theta) <= SPENCER.scan * DEG * 1.01) {
        pairs.push({ x, y, dist: Math.min(Math.abs(x.theta - th0), Math.abs(y.theta - th0)) });
      }
    }
    return pairs.sort((u1, u2) => u1.dist - u2.dist || u1.x.theta - u2.x.theta);
  };
  // Lösung im Intervall eines Vorzeichenwechsels nach Illinois: Sekante; bleibt ein Ende zweimal stehen, zählt sein g nur
  // halb (ohne das rückte die Sekante nur von einer Seite und gab nach 60 Schritten oft auf). Springt F_f oder F_m,
  // statt sich zu treffen, ist das keine Lösung (null)
  const refine = (pair) => {
    let a1 = pair.x;
    let b1 = pair.y;
    if (done(a1)) return a1;
    if (done(b1)) return b1;
    let ga = a1.g;
    let gb = b1.g;
    let last = 0;
    for (let it = 0; it < SPENCER.maxIterations; it++) {
      const width = b1.theta - a1.theta;
      if (width <= 1e-6 && Math.min(Math.abs(a1.g), Math.abs(b1.g)) > 1e-3) return null;
      let th = a1.theta - (ga * width) / (gb - ga);
      if (!(th > a1.theta && th < b1.theta)) th = (a1.theta + b1.theta) / 2;
      const r = at(th, (a1.Ff + b1.Ff) / 2);
      if (!r) return null;
      if (done(r)) return r;
      if (width <= 1e-12) return level(r) ? r : null;
      if (r.g * a1.g < 0) {
        b1 = r;
        gb = r.g;
        if (last === 1) ga /= 2;
        last = 1;
      } else {
        a1 = r;
        ga = r.g;
        if (last === -1) gb /= 2;
        last = -1;
      }
    }
    return null;
  };
  const usable = (q0) => q0 && q0.Ff > 0 && Number.isFinite(q0.Ff);
  // Oberer Ast (siehe SPENCER): g = F_m − F_f wechselt in der Lösung r mit θ von + nach −. x: Nachbarpunkt von r aus der
  // Sekante; liegt er zu nahe, einer 0.1° daneben
  const upper = (r, x) => {
    let y = x;
    if (!y || Math.abs(y.theta - r.theta) < 1e-7 || Math.abs(y.g) < 10 * Math.abs(r.g) || Math.abs(y.g) < 1e-9) {
      const rows = iterations.length;
      y = at(r.theta + 0.1 * DEG, r.Ff) || at(r.theta - 0.1 * DEG, r.Ff);
      iterations.length = rows;
    }
    return !y || (y.g - r.g) * (y.theta - r.theta) < 0;
  };
  if (found && bounded && !upper(found, found === p ? null : p)) found = null;
  // 2. sonst die Vorzeichenwechsel einschachteln, beginnend nächst θ0
  let pairs = null;
  if (!found) {
    pairs = scanPairs();
    for (let k = 0; k < pairs.length && !found; k++) {
      const r = refine(pairs[k]);
      if (usable(r)) found = r;
    }
  }
  if (!usable(found)) return fail(why, iterations.length ? 'iteration' : 'mAlpha');
  // 3. mit Zugprüfung (check): verletzt die Lösung die Grenzen, gilt unter allen Lösungen (Abtasten) die zulässige mit dem
  // kleinsten Zug (Mass: max(N / tensionN, E / tensionE)), sonst keine
  let tension = tensionAt(found);
  if (check && !tension.ok) {
    const measure = (t) => Math.max(t.N / SPENCER.tensionN, t.E / SPENCER.tensionE);
    let best = null;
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
  return tensionReserve(geo, x, yTop, yBottom) >= -1e-9;
}
// Kleinster Wert von 2·c − σ′_v·tan(45° − φ/2) in der Tiefe des Risses (≥ 0: Zugzone), −∞ ausserhalb des Bodens
function tensionReserve(geo, x, yTop, yBottom) {
  const tab = layerTable(geo.layers);
  const load = geo.load && isNum(geo.load.q) && geo.load.q > 0 && x >= geo.load.x1 - 1e-9 && x <= geo.load.x2 + 1e-9 ? geo.load.q : 0;
  const line = geo.water && Array.isArray(geo.water.line) && geo.water.line.length >= 2 ? geo.water.line : null;
  const yw = line ? lineY(line, x) : NaN;
  const gw = isNum(geo.gammaW) && geo.gammaW > 0 ? geo.gammaW : GAMMA_W;
  const at = (y) => {
    const k = layerAt(geo.layers, y + 1e-7, tab);
    if (k < 0) return -Infinity;
    const lay = geo.layers[k];
    const sv = soilColumn(geo.layers, y, yTop, tab) + load - (isNum(yw) ? gw * Math.max(0, Math.min(yw, yTop) - y) : 0);
    return Number.isFinite(sv) ? 2 * lay.c - sv * Math.tan((45 - lay.phi / 2) * DEG) : -Infinity;
  };
  let least = at(yBottom);
  for (const y of layerLevels(geo.layers)) if (least >= -1e-9 && y > yBottom + 1e-9 && y < yTop - 1e-9) least = Math.min(least, at(y));
  return least;
}

// Zugzone entlang einer Fläche (Polygonzug nodes bis zum Gelände): inZone(x) – reicht ein Riss bei x vom Gelände bis zur
// Fläche höchstens so tief wie die Zugzone nach Rankine? edge(out, at, tol) – Grenze zwischen out (ausserhalb) und at (innerhalb)
function tensionZone(geo, nodes) {
  const surfaceY = (x) => {
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1];
      const b = nodes[i];
      if (x <= b.x + 1e-12) return a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x);
    }
    return nodes[nodes.length - 1].y;
  };
  const reserve = (x) => tensionReserve(geo, x, groundY(geo.ground, x), surfaceY(x));
  const inZone = (x) => reserve(x) >= -1e-9;
  // Sekante, abwechselnd mit Halbierung: Die Reserve ist stetig bis auf Sprünge an Schichtgrenzen und am Rand der Auflast
  const edge = (out, at, tol = 1e-6) => {
    let lo = out;
    let hi = at;
    let rLo = reserve(lo);
    let rHi = reserve(hi);
    for (let it = 0; it < 60 && hi - lo > tol; it++) {
      const cut = it % 2 === 0 && Number.isFinite(rLo) && rHi > rLo ? hi - ((hi - lo) * rHi) / (rHi - rLo) + tol / 4 : NaN;
      const mid = cut > lo && cut < hi ? cut : (lo + hi) / 2;
      const r = reserve(mid);
      if (r >= -1e-9) {
        hi = mid;
        rHi = r;
        if (rHi <= 1e-6) break;
      } else {
        lo = mid;
        rLo = r;
      }
    }
    return hi;
  };
  return { inZone, edge };
}

// Gleitkörper mit einem lotrechten Zugriss bei x (nodes: ganze Fläche bis zum Gelände), nach Spencer mit Prüfung.
// → { d, nodes, sol, crack } oder null. reuse: d und die Felder von sol gelten nur bis zum nächsten Aufruf mit reuse
function crackAt(geo, nodes, x, n, detail, guess, tolerance, reuse = false) {
  const cut = cutNodes(nodes, x);
  if (!cut || !polyAdmissible(geo, cut, { ...searchRules(geo), crack: true })) return null;
  const bottom = cut[cut.length - 1].y;
  const top = groundY(geo.ground, x);
  if (!(top - bottom > CRACK.minDepth) || !crackInTension(geo, x, top, bottom)) return null;
  const d = polySlices(geo, cut, n, detail, null, reuse);
  if (!d || !d.shear) return null;
  const line = geo.water && Array.isArray(geo.water.line) && geo.water.line.length >= 2 ? geo.water.line : null;
  const yw = line ? lineY(line, x) : NaN;
  const hw = isNum(yw) ? Math.max(0, Math.min(yw, top) - bottom) : 0;
  const Pw = 0.5 * (isNum(geo.gammaW) && geo.gammaW > 0 ? geo.gammaW : GAMMA_W) * hw * hw;
  if (Pw > 0) d.ext = { i: d.count - 1, H: Pw, yH: bottom + hw / 3 };
  const sol = spencerSolve(d, cut, guess, null, tolerance, true, true, reuse);
  return sol ? { d, nodes: cut, sol, crack: { x, yTop: top, yBottom: bottom, depth: top - bottom, water: hw, Pw, yH: bottom + hw / 3 } } : null;
}

// Ungünstigster Ort des Zugrisses auf einer Fläche: In jedem Bereich der Zugzone (mit einer Auflast auf einem Teil der
// Krone, weichen Schichten oder Bermen gibt es mehrere) CRACK.places gleichmässig verteilte Orte bis zu seinem Ende. Es
// gilt der mit dem kleinsten F, mit fine auf CRACK.tol des Bereichs genau. → crackAt mit zone { at, out }, ohne fine auch deep
// (der erste Ort mit Lösung vom Ende der Zugzone her, wenn er nicht der ungünstigste ist), oder null
function placeCrack(geo, nodes, n, detail, guess, tolerance, fine) {
  const { inZone, edge } = tensionZone(geo, nodes);
  const entryX = nodes[nodes.length - 1].x - 1e-6;
  const step = (entryX - nodes[0].x) / CRACK.steps;
  let best = null;
  let deep = null;
  // Start wie bei der Fläche ohne Riss (θ0 = 0 bzw. guess.theta): die Iteration im Lösungsweg beginnt dort
  const g = { F: guess && isNum(guess.F) ? guess.F : 1.5, theta: guess && isNum(guess.theta) ? guess.theta : 0 };
  const attempt = (x, zone) => {
    const r = crackAt(geo, nodes, x, n, detail, g, tolerance);
    if (!r) return false;
    g.F = r.sol.F;
    if (best && !(r.sol.F < best.sol.F - 1e-12)) return false;
    best = { ...r, zone };
    return true;
  };
  let at = null; // rechtes Ende des laufenden Bereichs
  for (let k = 0; k <= CRACK.steps; k++) {
    const x = entryX - k * step;
    const now = k < CRACK.steps && inZone(x);
    if (now && at === null) at = x;
    if (now || at === null) continue;
    const zone = { at, out: edge(x, x + step) };
    at = null;
    for (let i = CRACK.places; i > 0; i--) {
      attempt(zone.at - ((zone.at - zone.out) * i) / CRACK.places, zone);
      if (!deep) deep = best;
    }
  }
  if (!best) return null;
  if (!fine) return deep && deep !== best ? { ...best, deep } : best;
  const { zone } = best;
  for (let w = (zone.at - zone.out) / CRACK.places / 2; w > CRACK.tol * (zone.at - zone.out); w /= 2) {
    const { x } = best.crack;
    if (!attempt(Math.max(zone.out, x - w), zone)) attempt(Math.min(zone.at, x + w), zone);
  }
  return best;
}

// Gleitkörper über dem Polygonzug nach Spencer: Schema Free (ohne start, search und design). null = ungültig
// (why.reason wie OWN_CIRCLE_REASONS). guess wie spencerSolve. crackPlace: x des Zugrisses, null = ohne Riss, sonst der
// ungünstigste Ort, wenn F damit kleiner ist als ohne Riss (nur mit Prüfung)
function polyBody(geo, nodes0, n, guess = null, why = null, check = false, tolerance = SPENCER.tolerance, crackPlace = undefined) {
  const whySol = { reason: null };
  let body = null; // { d, nodes, sol, crack }
  // mit festem Zugriss zählt nur der Körper bis zum Riss; die ganze Fläche muss dann nicht rechenbar sein
  if (!isNum(crackPlace)) {
    const d = polySlices(geo, nodes0, n, true, whySol);
    if (d && !d.shear) whySol.reason = 'drive';
    const sol = d && d.shear ? spencerSolve(d, nodes0, guess, whySol, tolerance, check) : null;
    if (sol) body = { d, nodes: nodes0, sol, crack: null };
  }
  if (check && crackPlace !== null) {
    const cracked = isNum(crackPlace) ? crackAt(geo, nodes0, crackPlace, n, true, guess, tolerance) : placeCrack(geo, nodes0, n, true, guess, tolerance, true);
    if (cracked && (!body || cracked.sol.F < body.sol.F)) body = cracked;
  }
  if (!body) return fail(why, whySol.reason);
  const { d, nodes, sol, crack } = body;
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
    const Nt = Neff + H * row.sinA;
    if (Nt < 0) neg -= Nt;
    else pos += Nt;
    return {
      i: i + 1, xL: row.xL, xR: row.xR, xM: row.xM, b: row.b, yG: row.yG, yB: row.yB, h: row.h,
      xB: row.xM,
      alpha: row.alpha, sinA: row.sinA, cosA: row.cosA, tanA: row.tanA,
      W: row.W, P: row.P, u: row.u, U: row.U,
      id: row.id, nr: row.nr, phi: row.phi, c: row.c,
      l, resist: sol.A[i], drive: sol.D[i], den, Q, N, S, Neff,
    };
  });
  // Zug: Σ negative und positive N′ der Basen (ohne den Anteil des Wassers im Zugriss), kleinstes und grösstes E an den inneren Grenzen (wie tensionAt)
  const inner = interslice.slice(1, -1).map((z) => z.E);
  const Emin = inner.length ? Math.min(...inner) : 0;
  const Emax = inner.length ? Math.max(...inner) : 0;
  const tN = pos > 0 ? neg / pos : neg > 0 ? Infinity : 0;
  const tE = !(Emin < 0) ? 0 : Emax > 0 ? -Emin / Emax : Infinity;
  const tension = {
    negN: neg, posN: pos, N: tN, Emin, Emax, E: tE, limitN: SPENCER.tensionN, limitE: SPENCER.tensionE,
    ok: sol.tension.ok,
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
// t_min, Streifenregel, Grenzwinkel nach Rankine, Zug), why ({ reason }) }
export function analysePolyline(geo, nodes, options = {}) {
  const o = options && typeof options === 'object' ? options : {};
  if (!geo || !Array.isArray(geo.ground) || !Array.isArray(geo.layers) || !geo.layers.length || !Array.isArray(nodes)) return null;
  const pts = nodes.map((p) => ({ x: p && p.x, y: p && p.y }));
  const why = o.why && typeof o.why === 'object' ? o.why : null;
  if (why) why.reason = null;
  if (!polyAdmissible(geo, pts, o.anyWidth ? null : searchRules(geo))) return fail(why, 'input');
  return polyBody(geo, pts, slicing(o).n, null, why, !o.anyWidth, SPENCER.tolerance, o.crack);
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

// Ebene Flächen als Startflächen der Feinsuche (kind 'plane'): vom Fuss, vom unteren und vom mittleren Viertelspunkt der
// Böschung, von jedem Geländeknick und jeder Schichtgrenze auf ihr aus, Neigung ab planeStep bis 80° in Schritten. Je Austritt zählt
// die beste, gleich mit Spencer und dem Zugriss bewertet (startsOn); davon die keep besten. Drei Gruppen, je für sich weiter
// gesucht: alle zusammen, nur die geraden ab 10° bis zum Gelände und nur die übrigen (flacher als 10° oder geknickt). Zusammen
// verdrängte eine neue die gerade, von der aus die Suche vorher tiefer kam (1.62 statt 1.592), nur die beiden getrennt fanden
// in anderen Fällen eine höhere (0.882 statt 0.485; Änderungsprüfung 20.12.2026). Gleiche Gruppen kommen nur einmal. Steht Wasser im Riss, gilt ein
// ebener Keil oft nur in einem schmalen Bereich der Neigung, und ohne Riss hat er keine brauchbare Lösung: Die Grobsuche nach
// Janbu kennt den Riss nicht und führte daran vorbei (0.964 statt 0.846, Änderungsprüfung 20.12.2026). Eine flache Ebene, die das
// Gelände im Bild nicht mehr erreicht, steigt ab dort, wo der Riss bis zu ihr reicht, unter dem aktiven Winkel 45° + φ/2 an
// (weiche Schicht am Fuss einer steilen Wand)
function planeStarts(geo, startsOn, shape, step, keep) {
  const crest = geo.ground.find((p) => p.y >= geo.H - 1e-9);
  if (!crest || !(crest.x > geo.toe.x)) return [];
  const onFace = (x) => ({ x, y: groundY(geo.ground, x) });
  const exits = [onFace(geo.toe.x), ...[0.25, 0.5].map((q) => onFace(geo.toe.x + q * (crest.x - geo.toe.x)))];
  for (const p of geo.ground) if (p.x > geo.toe.x + 1e-6 && p.x < crest.x - 1e-6) exits.push({ x: p.x, y: p.y });
  for (const y of layerLevels(geo.layers)) {
    if (!(y > geo.toe.y + 1e-6 && y < geo.H - 1e-6)) continue;
    const k = geo.ground.findIndex((a, i) => i < geo.ground.length - 1 && a.x >= geo.toe.x - 1e-6 && a.y <= y && geo.ground[i + 1].y > y);
    if (k < 0) continue;
    const [a, b] = [geo.ground[k], geo.ground[k + 1]];
    exits.push({ x: a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x), y });
  }
  const bent = (p, t) => {
    const end = { x: geo.xMax, y: p.y + (geo.xMax - p.x) * t };
    const { inZone, edge } = tensionZone(geo, [p, end]);
    const dx = (end.x - p.x) / 40;
    for (let k = 1; k < 40; k++) {
      const x = p.x + k * dx;
      if (!inZone(x)) continue;
      const knee = k > 1 ? edge(x - dx, x) : x;
      const y = p.y + (knee - p.x) * t;
      const top = rayToGround(geo, knee, y, Math.tan(Math.min(80, 45 + phiRange(geo.layers, y, geo.H)[0] / 2) * DEG), 1);
      return top && [p, { x: knee, y }, top];
    }
    return null;
  };
  const mixed = [];
  const straight = [];
  const other = [];
  exits.forEach((p, order) => {
    let best = null;
    let more = null;
    let all = null;
    for (let a = step; a <= 80; a += step) {
      // knapp neben dem Austritt beginnen: rayToGround braucht einen Punkt im Boden
      const t = Math.tan(a * DEG);
      const top = rayToGround(geo, p.x + 1e-6, p.y + 1e-6 * t, t, 1);
      const nodes = top ? [p, top] : bent(p, t);
      const c = nodes && startsOn(shape(nodes))[0];
      if (!c) continue;
      if (!all || c.F < all.F) all = { ...c, kind: 'plane', order };
      if (top && a >= 10 - 1e-9) {
        if (!best || c.F < best.F) best = { ...c, kind: 'plane', order };
      } else if (!more || c.F < more.F) more = { ...c, kind: 'plane', order, bent: !top };
    }
    if (best) straight.push(best);
    if (more) other.push(more);
    if (all) mixed.push(all);
  });
  const pick = (list) => list.sort((a, b) => a.F - b.F || a.order - b.order).slice(0, keep);
  const seen = new Set();
  return [pick(mixed), pick(straight), pick(other)].filter((group) => {
    const key = group.map((c) => `${c.order}:${c.F}`).join(' ');
    if (!group.length || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Untere konvexe Hülle von Punkten von links nach rechts: Die Neigung nimmt nach rechts nie ab
function lowerHull(points) {
  const out = [];
  for (const p of points) {
    while (out.length > 1) {
      const [a, b] = out.slice(-2);
      if ((b.y - a.y) * (p.x - b.x) <= (p.y - b.y) * (b.x - a.x)) break;
      out.pop();
    }
    out.push(p);
  }
  return out;
}

// Aktiver Winkel 45° + φ/2 (°) für eine Gerade von der Tiefe y unter x bis zum Gelände, mit dem kleinsten φ dazwischen
const activeAngle = (geo, x, y) => Math.min(80, 45 + phiRange(geo.layers, y, groundY(geo.ground, x))[0] / 2);

// Flächen mit einem Knick genau unter dem vorderen Rand der Auflast (kind 'edge', pin = x des Rands): vom Austritt gerade bis
// unter den Rand, von dort steil hinter ihm hinauf zum Gelände. Unter der Last wächst das Gewicht sprunghaft, und in Sand geht
// die ungünstigste Fläche davor flach und dahinter etwa unter dem aktiven Winkel. Die übrige Suche verschiebt ihre Knoten in
// festen Schritten und trifft den Rand nie genau (1.38 statt 1.28, Prüfrunde 24.12.2026). Tiefe unter dem Rand in Schritten von
// Faktor 1.6 von 0.15·t_min bis H, dabei auch t_min selbst: Tritt die Fläche an der Böschungskante aus, ist sie unter dem Rand
// am dicksten, sonst oft weiter vorne unter der Kante. Die Reihe richtet sich nur nach t_min, nicht nach H: Mit einer Berme kommt
// t_min vom niedrigsten Teil, und an einer hohen Böschung begann sie sonst zu tief (1.32 statt 1.02, Prüfrunde 25.12.2026). Fünf
// Formen (form 0 bis 4):
// - ein Abschnitt vorne (−15° bis 20°, dazu bis zur Böschungskante, durch den Punkt t_min unter ihr und so, dass die Breite
//   b_min ist), hinten 45° + φ/2 und 0.8-mal so viel; je Tiefe die beste mit steigendem und die beste mit waagrechtem oder
//   fallendem Teil
// - vorne flach und schon vor dem Rand steiler (mid), hinten 45° + φ/2, bis Tiefe 2.6·t_min und mit 1-, 1.4- und 2-mal b_min
//   Breite; je Tiefe und mid die beste. Sie fehlte bei schmalen Lasten nahe der Kante (1.30 statt 1.28, Prüfrunde 25.12.2026)
// - Knick genau unter der Böschungskante in der Tiefe t_min, von dort in sechs Neigungen bis unter den Rand, hinten 45° + φ/2,
//   gleiche Breiten; je Neigung die beste. Bei sehr schmalen Lasten kurz hinter der Kante fand die Suche von den anderen aus nicht
//   dorthin (1.307 statt 1.293, Prüfrunde 25.12.2026). Nicht aus der Tiefenreihe: Nahe der Kante träfe sie die Neigung nur grob.
//   Der Knick unter der Kante fällt weg, wo die Fläche davor schon steiler käme (lowerHull).
//   Reicht sie bis vor den Fuss des obersten Teils (niedrig über einer Berme oder steil), geht sie so knapp unter ihm durch,
//   wie es die Streifenregel erlaubt (0.76 statt 0.70, vierte Prüfrunde 25.12.2026). Dort fünf Breiten von 1- bis 2-mal b_min, der
//   Austritt knapp vor jedem Geländeknick und die schmalste zulässige Breite, durch Halbieren gesucht: Das Minimum ist schmal und
//   liegt oft genau an dieser Grenze (0.580 statt 0.569, fünfte Prüfrunde 25.12.2026). Mit der Last direkt an der Kante zählt nur
//   dieser Fall, Knick dann t_min und 1.35·t_min tief, und jeder Austritt ist eine eigene Startfläche
// - vom Fuss des obersten Teils mit 20°, 32° oder 44° bis unter den Rand (Formen 3 und 4), nur wo der Körper bis zu ihm reicht.
//   Ist dieser Teil steiler als 45° + φ/2, sind die Knicke in der Tiefe t_min unzulässig, und in Boden mit etwas Kohäsion liegt die
//   ungünstigste Fläche viel tiefer (1.32 statt 1.18, sechste Prüfrunde 26.12.2026). Form 3: hinten 45° + φ/2, Austritt vor dem
//   Fuss wie oben. Form 4: Austritt genau am Fuss und 0.005- bis 0.55-mal b_min davor, hinten flacher, wenn der Körper sonst
//   schmaler als b_min wäre. Je Form und Neigung die beste
// Austritt höchstens an der Böschungskante: Eine Fläche, die auf der ebenen Krone austritt, ist ein Grundbruch unter der Last
// und kein Böschungsbruch. Ein Zugriss vor dem Rand schneidet den Knick ab, solche Flächen zählen hier nicht
// whole rechnet eine Fläche ohne Zugriss, startsOn auch mit (rund dreimal so lang): nur wenn F ohne Riss höchstens
// (1 + margin)-mal so gross ist wie das bisher kleinste der Gruppe und wie limit, die Grenze für die Auswahl danach
function edgeStarts(geo, whole, startsOn, pin, limit, margin) {
  const g = groundY(geo.ground, pin);
  const tab = layerTable(geo.layers);
  const tMin = freeMinThickness(geo);
  const { crest } = geo;
  const face = Math.atan2(geo.H, geo.L) / DEG;
  const out = [];
  let order = 0;
  const start = (nodes, than, form = 0) => {
    const w = whole(nodes, null);
    if (w && w.F > Math.min(than ? than.F : Infinity, limit) * (1 + margin)) return null;
    const c = startsOn(nodes).find((q) => !q.crack || q.crack.x > pin);
    return c ? { ...c, kind: 'edge', order: order++, pin, form } : null;
  };
  const better = (c, d) => (c && (!d || c.F < d.F) ? c : d);
  // Faktor 1.0001 hier und unten: knapp zulässig trotz Rundung
  for (let depth = (1.0001 * tMin) / 1.6 ** 4; depth <= geo.H; depth *= 1.6) {
    const y = g - depth;
    if (y < geo.yMin) break;
    const k = layerAt(geo.layers, y + 1e-7, tab);
    const passive = 45 - (k >= 0 ? geo.layers[k].phi : 0) / 2;
    const active = activeAngle(geo, pin, y);
    let rising = null;
    let falling = null;
    for (const back of [active, 0.8 * active]) {
      const top = rayToGround(geo, pin, y, Math.tan(back * DEG), 1);
      if (!top) continue;
      const fronts = [-15, -5, 0, 5, 10, 20];
      if (pin > crest.x + 1e-6) for (const t of [0, 1.0001 * tMin]) fronts.push(Math.atan((y - crest.y + t) / (pin - crest.x)) / DEG);
      const x = top.x - 1.0001 * geo.minWidth;
      if (x < pin - 1e-6) fronts.push(Math.atan((y - groundY(geo.ground, x)) / (pin - x)) / DEG);
      for (const front of fronts) {
        if (front < -passive || front >= back) continue;
        const foot = rayToGround(geo, pin, y, -Math.tan(front * DEG), -1);
        if (!foot || foot.x > crest.x + 1e-9) continue;
        const c = start([foot, { x: pin, y }, top], front > 0 ? rising : falling);
        if (front > 0) rising = better(c, rising);
        else falling = better(c, falling);
      }
    }
    const bent = [];
    const top = depth <= 2.6 * tMin ? rayToGround(geo, pin, y, Math.tan(active * DEG), 1) : null;
    for (const mid of top ? [10, 18, 25, 32, 40] : []) {
      let best = null;
      for (const wide of [1, 1.4, 2]) {
        const x0 = Math.min(crest.x, top.x - 1.0001 * wide * geo.minWidth);
        const foot = { x: x0, y: groundY(geo.ground, x0) };
        for (const front of [-5, 0, 5, 0.4 * face, 0.85 * face]) {
          if (!(front < mid && mid < active)) continue;
          // Schnitt der Geraden vom Austritt (front) und vom Knick unter dem Rand (mid)
          const [u, v] = [Math.tan(front * DEG), Math.tan(mid * DEG)];
          const x = (y - v * pin - foot.y + u * x0) / (u - v);
          if (!(x > x0 + 1e-6 && x < pin - 1e-6)) continue;
          const h = foot.y + u * (x - x0);
          best = better(start([foot, { x: (x0 + x) / 2, y: (foot.y + h) / 2 }, { x, y: h }, { x: pin, y }, top], best, 1), best);
        }
      }
      if (best) bent.push(best);
    }
    for (const c of [rising, falling, ...bent]) if (c) out.push(c);
  }
  // Knick genau unter der Böschungskante; steepest: bis zum Gelände über dem Rand oder bis zum aktiven Winkel
  const knee = { x: crest.x, y: crest.y - 1.0001 * tMin };
  const run = pin - crest.x;
  const behind = run > 1e-6;
  const steepest = behind ? Math.min(activeAngle(geo, pin, knee.y), Math.atan((g - knee.y) / run) / DEG) : 0;
  const corners = geo.ground.filter((p) => p.x < crest.x - 1e-6);
  const levels = (behind ? [0, 0.15, 0.3, 0.45, 0.6, 0.8].map((part) => run * Math.tan(part * steepest * DEG)) : [0, -0.35 * tMin])
    .map((dy) => ({ y: knee.y + dy, form: 2 }));
  // Vom Fuss des obersten Teils in drei Neigungen bis unter den Rand, je mit beiden Arten von Austritten
  const toe = corners[corners.length - 1];
  for (const rise of toe ? [20, 32, 44] : []) {
    const y = toe.y + (pin - toe.x) * Math.tan(rise * DEG);
    if (y < g - 1.0001 * tMin) levels.push({ y, form: 3 }, { y, form: 4 });
  }
  for (const { y, form } of levels) {
    const steep = rayToGround(geo, pin, y, Math.tan(activeAngle(geo, pin, y) * DEG), 1);
    if (!steep) continue;
    // Mit der Last an der Kante ist in Form 2 jeder Austritt eine eigene Startfläche, sonst zählt je Höhe die beste
    const single = behind || form > 2;
    const at = (wide) => steep.x - 1.0001 * wide * geo.minWidth;
    // Formen 3 und 4 nur, wo der Körper bis zum Fuss des obersten Teils reicht (höchstens 2.5-mal b_min breit)
    if (form > 2 && toe.x < at(2.5)) continue;
    // Nur wo der Körper über einen Geländeknick reicht: weitere Breiten und der Austritt knapp vor jedem Knick
    const more = [1.2, 1.7].map(at).concat(corners.map((p) => p.x - 0.005 * geo.minWidth).filter((x) => x > at(2.5) && x < at(1)));
    const shape = (x0) => {
      if (!(x0 < crest.x - 1e-6)) return null;
      // Form 4: hinten flacher, wenn der Körper sonst schmaler als b_min würde
      const far = x0 + 1.0001 * geo.minWidth;
      const top = form === 4 && far > steep.x ? { x: far, y: groundY(geo.ground, far) } : steep;
      // Geländeknicke vor der Kante: so knapp darunter, wie es die Streifenregel erlaubt (stripOk)
      const passed = corners
        .filter((p) => p.x > x0 + 1e-6)
        .map((p) => ({ x: p.x, y: p.y - 1.01 * FREE_SURFACE.strip * Math.min(p.x - x0, top.x - p.x) }));
      // Ohne Geländeknick darüber genügen drei Breiten, und der Knick unter der Kante ist schon in den Tiefen oben
      if (!passed.length && (form === 3 || (form === 2 && (!behind || more.includes(x0))))) return null;
      const nodes = lowerHull([{ x: x0, y: groundY(geo.ground, x0) }, ...passed, ...(behind ? [knee] : []), { x: pin, y }, top]);
      if (nodes[nodes.length - 2].x !== pin) return null;
      if (nodes.length < 5) {
        // Zwischenknoten vor der Kante; vor dem Fuss des obersten Teils läge er für die Streifenregel zu flach.
        // Tritt die Fläche knapp vor einem Geländeknick aus, gleich dahinter und 1 mm (b_min = 1 m) unter der Geraden
        const k = nodes.findIndex((p) => p.x >= crest.x);
        const [p, q] = [nodes[k - 1], nodes[k]];
        const rim = p.x === x0 && passed.find((r) => r.x - x0 < 0.1 * geo.minWidth);
        const x = rim ? Math.min(rim.x + 0.03 * geo.minWidth, (rim.x + q.x) / 2) : (p.x + q.x) / 2;
        nodes.splice(k, 0, { x, y: p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x) - (rim ? 0.001 * geo.minWidth : 0) });
      }
      return { nodes, over: passed.length > 0 };
    };
    const found = [];
    const take = (nodes) => {
      const c = start(nodes, single ? found[0] : null, form);
      if (!c) return;
      if (single) found[0] = better(c, found[0]);
      else found.push(c);
    };
    // Über einem Geländeknick liegt das kleinste F oft genau dort, wo die Fläche gerade noch zulässig ist (Zug). Austritte von
    // schmal nach breit: fits der erste zulässige, fails der letzte unzulässige davor; dazwischen siebenmal halbieren
    let fits = null;
    let fails = null;
    const exits = form === 4 ? [0, 0.005, 0.1, 0.2, 0.35, 0.55].map((e) => toe.x - e * geo.minWidth)
      : [1, 1.4, 2].map(at).concat(more).sort((p, q) => q - p);
    for (const x0 of exits) {
      const s = shape(x0);
      if (!s) continue;
      if (s.over && fits === null) {
        if (whole(s.nodes, null)) fits = x0;
        else fails = x0;
      }
      take(s.nodes);
    }
    if (fits !== null && fails !== null) {
      for (let n = 0; n < 7; n++) {
        const x0 = (fits + fails) / 2;
        const s = shape(x0);
        if (s && whole(s.nodes, null)) fits = x0;
        else fails = x0;
      }
      take(shape(fits).nodes);
    }
    out.push(...found);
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
//      Schichtgrenze), alle inneren Knoten zusammen lotrecht, dann die gemeinsamen Bewegungen (ein Ende samt den inneren
//      Knoten, Bauch, seitliches Neigen); je Schritt ± s (Start step·D), besser → übernehmen, sonst s halbieren bis
//      unter roughTol·D. Das Ganze einmal mit und einmal ohne die gemeinsamen Bewegungen.
//   3. Feinsuche mit Spencer (Toleranz SPENCER.searchTolerance), Mustersuche wie oben ab spencerStep·D: zuerst ohne
//      gemeinsame Bewegungen von den FREE_SEARCH.spencer besten Enden der Grobsuche ohne sie, dem gesuchten Kreis, den
//      Flächen entlang der Schichtgrenzen (layer), unter den Rankine-Grenzwinkeln (rankine) und der ebenen Gleitfuge
//      (wedge; alle als Startflächen) aus bis unter spencerTol·D; danach mit gemeinsamen
//      Bewegungen von den spencer besten Enden der Grobsuche mit ihnen und den jointFrom besten Flächen von vorher aus bis
//      unter spencerCut·D, die besten spencerKeep weiter bis unter spencerTol·D. Es zählen nur Lösungen auf dem oberen Ast
//      mit wenig Zug (siehe SPENCER). Der Ort des Zugrisses (siehe CRACK) gehört zur Fläche: Die Suche beginnt ohne Riss, am
//      ungünstigsten und am tiefsten Ort (startsOn), setzt ihn bei jeder Bewegung neu (places) und verschiebt ihn auch allein.
//   4. Die besten refineJoint Flächen mit gemeinsamen Bewegungen, dazu die beste mit Zugriss, verfeinern (jeden Abschnitt
//      halbieren, bis es mindestens refine Abschnitte sind) und ab refineStep·D bis unter tol·D weiter suchen.
//   5. Von der besten Fläche aus nochmals ab againStep·D, höchstens again-mal, solange F sinkt; ist sie eine zusätzlich
//      mitlaufende (extra), ebenso von der besten anderen. Dazu grob (bis unter
//      againRough·D) von der besten nicht verfeinerten Fläche und der besten anderer Herkunft aus, wenn ihr F höchstens
//      againMargin über dem kleinsten liegt; fein nur, wenn F dabei darunter sinkt.
//   6. Getrennt davon die Schritte 3 (zweiter Teil) bis 5 von den planes besten ebenen Flächen mit Zugriss aus, je Gruppe für sich (plane,
//      planeStarts), mit den Enden, deren F höchstens planeMargin über dem bisher kleinsten liegt; es gilt das kleinere F.
//   7. Mit einer Auflast getrennt davon von Flächen mit einem Knick unter ihrem vorderen Rand aus (edge, edgeStarts). Der Knick
//      bleibt unter dem Rand und geht nur lotrecht; die übrigen Knoten gehen anteilig mit. Es gilt das kleinere F.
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
  // Bewertung nach Spencer ohne Riss: → { F, theta, nodes, guess, crack: null } oder null
  const wholes = new Map();
  const solved = (r) => {
    if (r) count.spencerValid++;
    return r;
  };
  const whole = (nodes, guess) => {
    const key = keyOf(nodes);
    if (wholes.has(key)) return wholes.get(key);
    count.spencerTested++;
    const d = polyAdmissible(geo, nodes, rules) ? polySlices(geo, nodes, n, false, null, true) : null;
    const sol = d && d.shear ? spencerSolve(d, nodes, guess, null, SPENCER.searchTolerance, true, true, true) : null;
    const r = sol ? { F: sol.F, theta: sol.theta, nodes, guess, crack: null } : null;
    wholes.set(key, r);
    return solved(r);
  };
  // Orte für den Riss auf einer Fläche, ausgehend von dem auf der vorigen (at: { w, far }, waagrechte Abstände vom Eintritt
  // zum Riss und zum Ende seiner Zugzone): das Ende der Zugzone und, wenn es dazwischen liegt, gleich weit vom Eintritt. F
  // ist meist am einen oder am anderen Ende des Bereichs am kleinsten, in dem es brauchbare Lösungen gibt
  const places = (nodes, at) => {
    const { inZone, edge } = tensionZone(geo, nodes);
    const entryX = nodes[nodes.length - 1].x;
    const room = entryX - nodes[0].x;
    const inside = (w) => w < room && inZone(entryX - w);
    let a = at.far; // in der Zugzone
    let b = at.far; // ausserhalb
    if (inside(a)) for (let k = 0; k < 6 && b < room && inside(b); k++) b = Math.min(room, 1.15 * b + quantum);
    else for (let k = 0; k < 4 && !inside(a); k++) a *= 0.8;
    if (!inside(a)) return [];
    const far = entryX - (b < room ? edge(entryX - b, entryX - a, 1e-5 * D) : entryX - a);
    const out = [{ w: far, far }];
    if (at.w < far - 1e-4 * D && inside(at.w)) out.push({ w: at.w, far });
    return out;
  };
  // guess: F und θ der Fläche, von der aus gesucht wird; at: ihr Zugriss { w, far } oder null (ohne Riss)
  const fine = new Map();
  const cracked = (r, guess, w, far, nodes) => (r ? { F: r.sol.F, theta: r.sol.theta, nodes, guess, crack: { x: r.crack.x, w, far } } : null);
  const evaluateSpencer = (nodes, guess = null, at = null) => {
    if (!at) return whole(nodes, guess);
    // der Körper bis zum Riss muss zulässig sein (crackAt), die ganze Fläche nicht
    const key = keyOf(nodes);
    const entryX = nodes[nodes.length - 1].x;
    let c = null;
    for (const p of places(nodes, at)) {
      const id = `${key}|${Math.round(p.w / quantum)}`;
      if (!fine.has(id)) {
        count.spencerTested++;
        fine.set(id, solved(cracked(crackAt(geo, nodes, entryX - p.w, n, false, guess, SPENCER.searchTolerance, true), guess, p.w, p.far, nodes)));
      }
      const r = fine.get(id);
      if (r && (!c || r.F < c.F)) c = r;
      if (c && guess && c.F < guess.F - 1e-12) break;
    }
    return c;
  };
  // Startpunkte der Feinsuche auf einer Fläche: ohne Riss, mit dem ungünstigsten und mit dem tiefsten; höchstens zwei, der
  // zweite nur mit F höchstens (1 + margin)-mal so gross
  const startsOn = (nodes, guess = null, margin = cfg.startMargin) => {
    if (!polyAdmissible(geo, nodes, rules)) return [];
    const entryX = nodes[nodes.length - 1].x;
    const b = placeCrack(geo, nodes, n, false, guess, SPENCER.searchTolerance, false);
    const of = (z) => cracked(z, guess, entryX - z.crack.x, entryX - z.zone.out, nodes);
    const list = [whole(nodes, guess), b && of(b)].filter(Boolean).sort((p, q) => p.F - q.F);
    if (b && b.deep && list[0].crack) list[1] = of(b.deep);
    return list.slice(0, 2).filter((c) => c.F <= list[0].F * (1 + margin));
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
  // Gemeinsame Bewegungen um s: ein Ende entlang des Geländes, die inneren Knoten anteilig mit; die inneren Knoten als Bauch
  // (m Halbwellen) lotrecht oder waagrecht. Weil die Neigung zum Eintritt hin nie abnehmen darf, kann ein einzelner Knoten
  // oft nicht ausweichen, und die Suche blieb in einer Nebenmulde stehen (Prüfrunde 20.12.2026; wie genau die Suche heute
  // ist, steht in docs/web/schema-boeschung.md)
  const along = (nodes) => nodes.map((q) => (q.x - nodes[0].x) / (nodes[nodes.length - 1].x - nodes[0].x));
  const pullEnd = (nodes, s, first) => {
    const t = along(nodes);
    const fixed = first ? nodes.length - 1 : 0;
    const end = nodes[nodes.length - 1 - fixed];
    const g = onGround(end.x + s);
    return nodes.map((q, k) => {
      if (q === end) return g;
      const w = first ? 1 - t[k] : t[k];
      return k === fixed ? q : { x: q.x + s * w, y: q.y + (g.y - end.y) * w };
    });
  };
  const inner = (nodes, move) => {
    const t = along(nodes);
    return nodes.map((q, k) => (k === 0 || k === nodes.length - 1 ? q : move(q, t[k])));
  };
  const bow = (nodes, s, m) => inner(nodes, (q, t) => ({ x: q.x, y: q.y + s * Math.sin(m * Math.PI * t) }));
  const lean = (nodes, s) => inner(nodes, (q, t) => ({ x: q.x + s * Math.sin(Math.PI * t), y: q.y }));
  // Flächen mit festem Knick (pin, Schritt 7): ein Ende entlang des Geländes, die Knoten bis zum Knick anteilig mit; der Knick
  // lotrecht, die übrigen inneren Knoten anteilig mit
  const pullPart = (nodes, s, first, pin) => {
    const end = nodes[first ? 0 : nodes.length - 1];
    const g = onGround(end.x + s);
    return nodes.map((q) => {
      if (q === end) return g;
      const w = (q.x - pin) / (end.x - pin);
      return w <= 1e-9 ? q : { x: q.x + s * w, y: q.y + (g.y - end.y) * w };
    });
  };
  const sink = (nodes, s, pin) => {
    const [a, b] = [nodes[0].x, nodes[nodes.length - 1].x];
    return inner(nodes, (q) => ({ x: q.x, y: q.y + s * (q.x <= pin ? (q.x - a) / (pin - a) : (b - q.x) / (b - pin)) }));
  };
  // Fläche genau auf ihre Grenzen bringen: Dicke t_min (thin, die Neigung hinten bleibt), hinten der Grenzwinkel (steep), Breite
  // b_min (narrow). Die Schritte halten kurz davor an, und bei schmalen Lasten machen wenige Millimeter 1 % aus
  const toLimits = (nodes, pin, [thin, steep, narrow]) => {
    let q = nodes;
    const kinkOf = () => q.find((p) => Math.abs(p.x - pin) <= 1e-9);
    // mehrmals, weil die dickste Stelle beim Heben wechseln kann
    for (let k = 0; thin && k < 3; k++) {
      const [a, b] = [q[0].x, q[q.length - 1].x];
      let thick = { t: 0, x: pin };
      const see = (x, y) => {
        const d = groundY(geo.ground, x) - y;
        if (d > thick.t) thick = { t: d, x };
      };
      for (let i = 1; i < q.length; i++) {
        const [u, v] = [q[i - 1], q[i]];
        see(v.x, v.y);
        for (const p of geo.ground) if (p.x > u.x && p.x < v.x) see(p.x, u.y + ((p.x - u.x) * (v.y - u.y)) / (v.x - u.x));
      }
      const part = thick.x <= pin ? (thick.x - a) / (pin - a) : (b - thick.x) / (b - pin);
      const h = (thick.t - tMin * (1 + 1e-9)) / part;
      if (!(Math.abs(h) >= 1e-9)) break;
      const kink = kinkOf();
      const end = q[q.length - 1];
      q = pullPart(sink(q, h, pin), (-h * (end.x - kink.x)) / (end.y - kink.y), false, pin);
      if (!(q[q.length - 1].x > pin + 1e-9)) return null;
    }
    if (steep) {
      const { y } = kinkOf();
      const top = rayToGround(geo, pin, y, Math.tan(activeAngle(geo, pin, y) * DEG), 1);
      if (!top) return null;
      q = pullPart(q, top.x - q[q.length - 1].x, false, pin);
    }
    return narrow ? pullPart(q, q[q.length - 1].x - geo.minWidth * (1 + 1e-9) - q[0].x, true, pin) : q;
  };
  // joint: false → ohne die gemeinsamen Bewegungen. minGain: senkt ein Durchgang F um weniger (bezogen), Schritt halbieren.
  // start.pin: x des festen Knicks (Schritt 7), dazu Austritt höchstens an der Böschungskante
  const descend = (start, s0, stop, value, joint = true, minGain = joint ? cfg.minGain : 0) => {
    let cur = start;
    let s = s0;
    let improved = false;
    const { pin } = start;
    const held = isNum(pin);
    const attempt = (nodes, at) => {
      let moved = nodes;
      if (held) {
        // wird der Körper dabei schmaler als b_min, geht der Austritt um das Fehlende mit
        const lack = geo.minWidth - (nodes[nodes.length - 1].x - nodes[0].x);
        if (lack > 1e-9 && lack < 4 * s) moved = pullPart(nodes, -lack - 1e-9, true, pin);
        if (moved[0].x > geo.crest.x + 1e-9 || !(moved[moved.length - 1].x > pin + 1e-9)) return false;
      }
      const c = value(moved, cur, at);
      if (c && c.F < cur.F - 1e-12 && !(held && c.crack && !(c.crack.x > pin))) {
        cur = { ...cur, ...c };
        improved = true;
        return true;
      }
      return false;
    };
    const replace = (i, p) => cur.nodes.map((q, k) => (k === i ? p : q));
    for (let sweep = 0; sweep < cfg.maxSweeps; sweep++) {
      improved = false;
      const before = cur.F;
      const last = cur.nodes.length - 1;
      for (let i = 0; i <= last; i++) {
        const p = cur.nodes[i];
        // mit Zugriss: Die Knoten rechts davon ändern den Gleitkörper nicht
        if (cur.crack && i > 1 && i < last && cur.nodes[i - 1].x >= cur.crack.x) continue;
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
        if (!(held && Math.abs(q.x - pin) <= 1e-9) && !attempt(replace(i, { x: q.x + s, y: q.y }))) attempt(replace(i, { x: q.x - s, y: q.y }));
        const r = cur.nodes[i];
        for (const y of levels) if (Math.abs(y - r.y) <= s && Math.abs(y - r.y) > 1e-12) attempt(replace(i, { x: r.x, y }));
      }
      const shift = (dy) => cur.nodes.map((q, k) => (k === 0 || k === cur.nodes.length - 1 ? q : { x: q.x, y: q.y + dy }));
      if (!attempt(shift(-s))) attempt(shift(s));
      if (held) {
        // Austritt (a), Knick (d) und Eintritt (b) paarweise zusammen: An der Mindestbreite b_min und an der Mindestdicke t_min kann
        // keines allein weg
        for (const [a, d, b] of [[1, 0, 1], [1, 1, 0], [1, -1, 0], [0, 1, 1], [0, 1, -1]]) {
          const move = (h) => {
            const p = d ? sink(cur.nodes, h * d, pin) : cur.nodes;
            const q = a ? pullPart(p, h * a, true, pin) : p;
            return b ? pullPart(q, h * b, false, pin) : q;
          };
          if (!attempt(move(-s))) attempt(move(s));
        }
        // Knick und Eintritt so zusammen, dass die Neigung hinten bleibt (sie liegt oft am Grenzwinkel), die Knoten vorne anteilig
        // mit oder fest
        for (const all of [true, false]) {
          const slide = (h) => {
            const i = cur.nodes.findIndex((q) => Math.abs(q.x - pin) <= 1e-9);
            const kink = cur.nodes[i];
            const end = cur.nodes[last];
            const p = sink(cur.nodes, h, pin).map((q, k) => (all || k >= i ? q : cur.nodes[k]));
            return pullPart(p, (-h * (end.x - kink.x)) / (end.y - kink.y), false, pin);
          };
          if (!attempt(slide(-s))) attempt(slide(s));
        }
      }
      if (joint) {
        for (const first of [true, false]) {
          const pull = (dx) => (held ? pullPart(cur.nodes, dx, first, pin) : pullEnd(cur.nodes, dx, first));
          if (!attempt(pull(s))) attempt(pull(-s));
        }
        for (const m of [1, 2]) if (!attempt(bow(cur.nodes, -s, m))) attempt(bow(cur.nodes, s, m));
        if (held) {
          if (!attempt(sink(cur.nodes, -s, pin))) attempt(sink(cur.nodes, s, pin));
        } else if (!attempt(lean(cur.nodes, s))) attempt(lean(cur.nodes, -s));
      }
      // Zugriss vom Eintritt weg und zu ihm hin
      if (cur.crack && !attempt(cur.nodes, { w: cur.crack.w + s, far: cur.crack.far }) && cur.crack.w > s) attempt(cur.nodes, { w: cur.crack.w - s, far: cur.crack.far });
      if (improved && before - cur.F > minGain * before) continue;
      if (held && s / 2 < stop) {
        const { F } = cur;
        for (const how of [[0, 1, 0], [1, 0, 0], [1, 1, 0], [0, 0, 1], [0, 1, 1], [1, 0, 1], [1, 1, 1]]) {
          const q = toLimits(cur.nodes, pin, how);
          if (q) attempt(q);
        }
        if (F - cur.F > minGain * F) continue;
      }
      s /= 2;
      if (s < stop) break;
    }
    return cur;
  };
  const byJanbu = (nodes) => evaluate(nodes);
  const bySpencer = (nodes, cur, at = cur.crack) => evaluateSpencer(nodes, { F: cur.F, theta: cur.theta }, at || null);

  // 2. Grobsuche mit Janbu, mit und ohne gemeinsame Bewegungen: Janbu zieht die Fläche mit ihnen manchmal in eine andere
  // Mulde als Spencer
  const roughEnds = (joint) => starts.map((start, order) => ({ ...descend(start, cfg.step * D, cfg.roughTol * D, byJanbu, joint), kind: start.kind, order }))
    .sort((a, b) => a.F - b.F || a.order - b.order);
  const ends = roughEnds(true);
  const plain = roughEnds(false);

  // 3. Feinsuche mit Spencer, zuerst ohne gemeinsame Bewegungen: beste Enden der Grobsuche und die Startflächen ausser
  // weiteren Kreisen des Rasters (gesuchter Kreis, Schichtgrenzen, Rankine-Grenzwinkel, ebene Gleitfuge). Prüfrunde
  // 10.12.2026: ohne Rankine und Keil fand die Feinsuche bei steilen bindigen Böschungen oft keine Fläche (slFreeNone) oder
  // ein bis 16 % zu hohes F. Danach mit gemeinsamen Bewegungen von den Enden der Grobsuche und den besten Flächen aus. Nur
  // mit ihnen endete die Suche in 2 % der Böschungen in einer höheren Mulde (Prüfrunde 20.12.2026)
  const byF = (a, b) => a.F - b.F || a.order - b.order;
  let order = 0;
  // Enden von Startpunkten mit anfangs viel grösserem F (far) kommen nur dazu: Die keep besten übrigen bleiben immer dabei,
  // sonst verdrängen sie eine Fläche, die am Ende tiefer liegt (1.803 statt 1.763, Änderungsprüfung 20.12.2026)
  // Ebenso Flächen mit extra (siehe deepen): Sie zählen in keiner Auswahl mit
  const pick = (list, keep) => {
    let near = 0;
    let own = 0;
    return list.filter((c, i) => {
      if (c.extra) return i < keep;
      const first = !c.far && near++ < keep;
      return own++ < keep || first;
    });
  };
  const descendAll = (list, joint) => {
    const seen = new Map();
    const out = [];
    for (const c of list) {
      const key = keyOf(c.nodes);
      const twins = seen.get(key);
      if (twins) {
        if (!c.far) for (const t of twins) t.far = t.second;
        if (!c.extra) for (const t of twins) t.extra = false;
        continue;
      }
      const own = [];
      seen.set(key, own);
      candidates++;
      // mit Zugriss auch vom tiefsten Ort aus: Beim Verschieben der Fläche wächst die Zugzone, und F sinkt oft weiter
      // Im ersten Teil ohne Grenze für das F des zweiten: Von dort führte der Weg manchmal als einziger in die tiefste Mulde
      // (bindige Schicht über Sand: 1.58 statt 0.75, Änderungsprüfung 20.12.2026)
      const from = startsOn(c.nodes, null, joint ? cfg.startMargin : Infinity);
      for (const f of from) {
        const stop = joint || f.crack ? cfg.spencerCut : cfg.spencerTol;
        const second = f.F > from[0].F * (1 + cfg.startMargin);
        own.push({ ...descend({ ...c, ...f }, cfg.spencerStep * D, stop * D, bySpencer, joint), kind: c.kind, order: order++, second, far: second || Boolean(c.far) });
      }
      out.push(...own);
    }
    return out.sort(byF);
  };
  let candidates = 0;
  // weiter bis unter spencerTol·D, wenn F höchstens spencerMargin über dem kleinsten liegt. Die übrigen bleiben, wie sie sind,
  // als extra: Mit den gemeinsamen Bewegungen führt manchmal gerade von ihnen der Weg in die tiefste Mulde (1.002 statt 0.632,
  // Änderungsprüfung 20.12.2026)
  const deepen = (list, joint) => {
    const least = list.find((c) => !c.extra) || list[0];
    return list.map((c) => (c.F <= least.F * (1 + cfg.spencerMargin)
      ? { ...c, ...descend(c, (cfg.spencerCut * D) / 2, cfg.spencerTol * D, bySpencer, joint) } : { ...c, extra: true })).sort(byF);
  };
  const alone = descendAll([...plain.slice(0, Math.round(cfg.spencer)), ...starts.filter((p) => p.kind !== 'grid')], false);
  const front = pick(alone, Math.round(cfg.singleKeep));
  const single = [...deepen(front, false), ...alone.filter((c) => !front.includes(c))].sort(byF);
  const coarse = descendAll([...ends.slice(0, Math.round(cfg.spencer)), ...pick(single, Math.round(cfg.jointFrom))], true);

  // 4. Die besten Flächen verfeinern und weiter suchen, dazu die beste mit Zugriss: Ihr F sinkt beim Verfeinern oft stärker
  const halve = (cur) => {
    const finer = [cur.nodes[0]];
    for (let k = 1; k < cur.nodes.length; k++) {
      const a = cur.nodes[k - 1];
      const b = cur.nodes[k];
      finer.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b);
    }
    const c = bySpencer(finer, cur);
    return c && { ...cur, ...c };
  };
  const refineFrom = (end) => {
    let cur = end;
    while (cur.nodes.length - 1 < cfg.refine) {
      const finer = halve(cur);
      if (!finer) break;
      cur = finer;
    }
    return descend(cur, cfg.refineStep * D, cfg.tol * D, bySpencer);
  };
  const keep = Math.max(1, Math.round(cfg.refineJoint));
  // 5. Von der besten Fläche aus nochmals mit grossem Schritt, höchstens again-mal: Die Suche bleibt sonst oft in einer
  // Nebenmulde stehen (Prüfrunde 20.12.2026). Ohne Riss zuerst prüfen, ob einer F senkt
  const again = (cur, stop) => {
    const from = cur.crack ? cur : { ...cur, ...startsOn(cur.nodes, { F: cur.F, theta: cur.theta })[0] };
    return descend(from.F < cur.F ? from : cur, cfg.againStep * D, stop * D, bySpencer);
  };
  const widen = (start) => {
    let cur = start;
    for (let k = 0; k < Math.round(cfg.again); k++) {
      const end = again(cur, cfg.tol);
      if (!(end.F < cur.F * (1 - 1e-4))) break;
      cur = end;
    }
    return cur;
  };
  // Ist die beste eine mit extra, dazu von der besten ohne aus. Und von zwei weiteren, wenn ihr F fast gleich klein ist: der
  // besten nicht verfeinerten (verfeinert sitzt die Suche manchmal fest: 1.002 statt 0.632, Änderungsprüfung 20.12.2026) und
  // der besten anderer Herkunft. Von ihnen zuerst nur grob, fein nur, wenn F dabei unter das kleinste sinkt
  const finish = (firsts, joint) => {
    const joined = deepen(pick(joint, Math.round(cfg.spencerKeep)), true);
    const found = [...firsts, ...joined];
    const refined = [...(joined.some((c) => !c.extra) ? [] : pick(firsts, keep)), ...pick(joined, keep)];
    const torn = refined.some((c) => c.crack && !c.extra) ? null : joined.find((c) => c.crack && !c.extra);
    for (const end of torn ? [...refined, torn] : refined) found.push({ ...refineFrom(end), fine: true });
    found.sort(byF);
    const lead = found[0];
    const own = found.find((c) => !c.extra);
    const close = found.filter((c) => c !== lead && c !== own && c.F <= lead.F * (1 + cfg.againMargin));
    let least = [lead, ...(own && own !== lead ? [own] : [])].map(widen).sort(byF)[0];
    for (const c of new Set([lead.fine && close.find((x) => !x.fine), close.find((x) => x.kind !== lead.kind)])) {
      const other = c && again(c, cfg.againRough);
      if (other && other.F < least.F) least = widen(other);
    }
    return least;
  };
  let best = single.length || coarse.length ? finish(single, coarse) : null;
  // 6. Getrennt davon dasselbe von den ebenen Flächen aus. Zusammen mit den übrigen verdrängten sie in einzelnen Fällen eine
  // Fläche, die am Ende tiefer liegt (1.020 statt 0.993, Änderungsprüfung 20.12.2026)
  // (je Gruppe aus planeStarts für sich, siehe dort)
  if (cfg.planes > 0) {
    const main = best;
    for (const group of planeStarts(geo, startsOn, (nodes) => thicken(resample(nodes, segs)), cfg.planeStep, Math.round(cfg.planes))) {
      const planes = descendAll(group, true).filter((c) => !main || c.F <= main.F * (1 + cfg.planeMargin));
      const other = planes.length ? finish([], planes) : null;
      if (other && (!best || other.F < best.F)) best = other;
    }
  }
  // 7. Mit einer Auflast getrennt davon die Flächen mit einem Knick unter ihrem vorderen Rand (edgeStarts)
  // Zwei Knoten dorthin, wo die Fläche vorne knickt: Hinter dem Rand liegt sie meist gerade am Grenzwinkel und braucht dort keine.
  // Weg kommt je der Knoten mit dem kleinsten Knick, halbiert wird der längere Abschnitt neben dem stärksten vor dem Rand
  const remesh = (cur, pin) => {
    let q = cur.nodes;
    for (let k = 0; k < 2; k++) {
      const turn = (i) => Math.atan2(q[i + 1].y - q[i].y, q[i + 1].x - q[i].x) - Math.atan2(q[i].y - q[i - 1].y, q[i].x - q[i - 1].x);
      const weight = (i) => turn(i) * Math.max(q[i].x - q[i - 1].x, q[i + 1].x - q[i].x);
      let least = -1;
      let most = -1;
      for (let i = 1; i < q.length - 1; i++) {
        if (Math.abs(q[i].x - pin) <= 1e-9) continue;
        if (least < 0 || turn(i) < turn(least)) least = i;
        if (q[i].x < pin && (most < 0 || weight(i) > weight(most))) most = i;
      }
      if (least < 0 || most < 0 || least === most) return null;
      const j = q[most].x - q[most - 1].x > q[most + 1].x - q[most].x ? most : most + 1;
      const mid = { x: (q[j - 1].x + q[j].x) / 2, y: (q[j - 1].y + q[j].y) / 2 };
      q = [...q.slice(0, j), mid, ...q.slice(j)].filter((p) => p !== q[least]);
    }
    const c = bySpencer(q, cur);
    return c && (!c.crack || c.crack.x > pin) ? { ...cur, ...c } : null;
  };
  const pin = geo.load && geo.load.q > 0 ? geo.load.x1 : NaN;
  if (cfg.edges > 0 && pin > geo.xMin && pin < geo.xMax) {
    const within = (margin) => (c) => !best || c.F <= best.F * (1 + margin);
    // Mass der Schritte: D ist die Länge der ganzen Böschung und bei flachen viel grösser als der Körper an der Kante
    const size = (c) => Math.min(D, cfg.edgeSize * (c.nodes[c.nodes.length - 1].x - c.nodes[0].x));
    // Jede Form hat ihre eigenen Plätze, sonst verdrängt eine die andere
    const first = (list, ...places) => list.filter((c) => places[c.form]-- > 0);
    const limit = best ? best.F * (1 + cfg.edgeMargin) : Infinity;
    const starts = edgeStarts(geo, whole, startsOn, pin, limit, cfg.edgeCrack).filter((c) => c.F <= limit);
    let list = first(starts.sort(byF), cfg.edges, cfg.edgesBent, cfg.edgesCrest, cfg.edgesToe, cfg.edgesToe);
    candidates += list.length;
    list = list.map((c) => ({ ...c, ...descend(c, cfg.spencerStep * size(c), cfg.edgeTol * size(c), bySpencer, false) })).sort(byF);
    list = first(list.filter(within(cfg.edgeNear)), ...Array(5).fill(cfg.edgeKeep));
    for (const c of list) {
      let cur = c;
      for (let s = cfg.spencerCut; cur.nodes.length - 1 < cfg.edgeSegments; s /= 2) {
        const finer = halve(cur);
        if (!finer) break;
        cur = descend(finer, s * size(cur), (cur.nodes.length > 3 ? cfg.tol : cfg.edgeTol) * size(cur), bySpencer);
      }
      const other = remesh(cur, pin);
      const after = other && descend(other, cfg.edgeStep * size(cur), cfg.tol * size(cur), bySpencer);
      if (after && after.F < cur.F) cur = after;
      if (!best || cur.F < best.F) best = cur;
    }
  }
  if (!best) return null;
  // Ergebnis mit Iteration ab θ = 0 (für den Lösungsweg); führt das zu einer anderen Lösung, ab θ der Suche
  const fits = (r) => Boolean(r) && Math.abs(r.F - best.F) <= 1e-5 * best.F;
  const body = (guess, tolerance) => polyBody(geo, best.nodes, n, guess, null, true, tolerance, best.crack ? best.crack.x : null);
  let result = body({ F: best.F, theta: 0 });
  if (!fits(result)) result = body({ F: best.F, theta: best.theta });
  // Passt beides nicht (z. B. weil ein Riss mit der engeren Toleranz anders liegt), gilt die Rechnung der Suche selbst; sonst
  // würde ein höheres F massgebend
  if (!fits(result)) result = body(best.guess, SPENCER.searchTolerance) || result;
  if (!result) return null;
  result.start = best.kind;
  result.search = {
    starts: starts.length, kinds: starts.map((p) => p.kind), tested: count.tested, valid: count.valid,
    candidates, spencerTested: count.spencerTested, spencerValid: count.spencerValid,
  };
  return result;
}

// ---------- Gesamtrechnung ----------

// Eigener Kreis ungünstiger als der gesuchte, obwohl er alle Regeln der Suche erfüllt (b_min, Suchtiefe, Suchbereich): Die
// Suche hat ihn verfehlt. Sie verfeinert dann auch von ihm aus, und das Ergebnis ist der gesuchte Kreis (search.own).
function refineFromOwn(geo, found, own, options) {
  if (!found || !(isNum(own.x) && isNum(own.y) && isNum(own.R) && own.R > 0)) return found;
  const box = searchBox(geo);
  if (own.x < box.xMin || own.x > box.xMax || own.y < box.yLow || own.y > box.yMax || own.y - own.R < geo.yMin) return found;
  const c = circleCore(geo, own.x, own.y, own.R, slicing(options), false);
  if (!c || !(c.F < found.F - OWN_CIRCLE.lower)) return found;
  const again = searchCircle(geo, { ...options, seeds: [{ xc: own.x, yc: own.y, R: own.R }] });
  if (!again || !(again.F < found.F)) return found;
  again.search = { ...found.search, tested: found.search.tested + again.search.tested, valid: found.search.valid + again.search.valid, own: true };
  return again;
}

// Liegt der Kreis am Rand der Suche? bottom: Kreisunterkante an der Suchtiefe geo.yMin; side: Mittelpunkt am Rand
// des Suchbereichs (searchBox). Toleranz 1 % von D.
export function searchEdge(geo, circle) {
  if (!geo || !circle || !circle.center || !isNum(circle.R)) return { bottom: false, side: false };
  const box = searchBox(geo);
  const tol = 0.01 * box.D;
  const { x, y } = circle.center;
  return {
    bottom: y - circle.R <= geo.yMin + tol,
    side: x <= box.xMin + tol || x >= box.xMax - tol || y <= box.yLow + tol || y >= box.yMax - tol,
  };
}

// Auflast mit Abstand: Der ungünstigste Kreis reicht von der Fläche bis unter die Last und ist flach; sein Mittelpunkt liegt dann oft über
// dem Suchbereich, der nur mit H und L wächst (Gegenprüfung vom 30.12.2026: Last 1.5·H hinter der Kante, 1.57 statt 1.50). Darum
// werden seine Startkreise im grössten Suchbereich gesucht und verfeinert, wenn ihr F höchstens SEARCH.loadNear-mal so gross ist wie das
// gefundene. → { geo, circle, boxScale } mit dem kleinsten Suchbereich, in dem der bessere Kreis liegt, oder null
function setbackSearch(input, geo0, circle, { deeper, boxScale }, options) {
  if (!geo0.load || !(geo0.load.x1 > 1e-9)) return null;
  const wide = geometryFromInput(input, { deeper, boxScale: SEARCH_EXTEND.scale });
  const found = searchCircle(wide, { slices: options.slices, maxArcStep: options.maxArcStep, seeds: [], load: SEARCH.loadNear * circle.F });
  if (!found || !(found.F < circle.F * (1 - 1e-6))) return null;
  for (let s = boxScale; ; s += SEARCH_EXTEND.scaleStep) {
    const geo = s < SEARCH_EXTEND.scale - 1e-9 ? geometryFromInput(input, { deeper, boxScale: s }) : wide;
    if (geo === wide || !searchEdge(geo, found).side) return { geo, circle: found, boxScale: Math.min(s, SEARCH_EXTEND.scale) };
  }
}

// Suche mit Erweiterung: Liegt der beste Kreis am Rand, wird die Geometrie tiefer (eine Böschungshöhe je Runde, bis
// SEARCH_EXTEND.depth·H unter den Fuss) bzw. mit grösserem Suchbereich neu aufgebaut und ab diesem Kreis weiter
// verfeinert (searchCircle mit seeds, ohne neues Raster). Rein reibende Kreise (c = 0 an allen Lamellen) streben zu
// flachen Kreisen mit grossem Radius (Hinweis slShallowC0): für sie wird der Bereich nur einmal vergrössert.
// geo: Geometrie ohne Erweiterung. → { geo, circle, edge } (edge: liegt der Kreis danach noch an einem Rand, der eine
// Warnung verdient?)
function searchExtended(input, geo0, options) {
  let geo = geo0;
  let rim = [];
  let circle = searchCircle(geo, { ...options, rim });
  if (!circle) return { geo, circle: null, edge: null, ext: {} };
  const first = circle.search;
  let tested = first.tested;
  let valid = first.valid;
  let rounds = 1;
  let deeper = 0;
  let boxScale = 1;
  // Rein reibend ist ein Kreis nur, wenn er auch keine bindige Schicht berührt: Ob er sie mit der letzten Lamelle streift oder
  // knapp darüber austritt, darf nicht entscheiden, wie weit gesucht wird
  const frictional = (c) => {
    if (c.slices.some((sl) => sl.c > 0)) return false;
    const low = c.center.x > c.exit.x && c.center.x < c.entry.x ? c.center.y - c.R : Math.min(c.exit.y, c.entry.y);
    const tol = 0.01 * searchBox(geo0).D;
    return !geo0.layers.some((l) => l.c > 0 && isNum(l.yTop) && Math.abs(l.yTop - low) <= tol);
  };
  // Auch ein fast gleich ungünstiger Kreis am Rand zählt: Sonst genügte es, dass der Feinschliff oder ein anderer Startkreis
  // den besten um Zentimeter vom Rand wegrückt, und der kleinere Wert jenseits des Rands blieb unentdeckt (Prüfrunde
  // 20.12.2026: F = 1.306 statt 1.287). Bringt ein solcher Kreis nichts, gilt der Stand vor seiner Erweiterung (kept).
  let kept = { geo, circle, rounds, deeper, boxScale };
  let gain = 0; // Abnahme von F in der letzten Runde
  let last = null; // kleinstes F der anderen Kreise am Rand in der Runde davor
  for (let r = 0; r < SEARCH_EXTEND.rounds; r++) {
    const own = searchEdge(geo, circle);
    // Fast gleiche Kreise zählen einmal, sonst belegten Startkreise derselben Mulde alle Plätze (1.46 statt 1.43)
    const apart = 0.02 * searchBox(geo0).D;
    const near = rim.filter((p) => p.F <= SEARCH_EXTEND.near * circle.F).sort((p, q) => p.F - q.F)
      .filter((p, i, all) => !all.slice(0, i).some((q) => Math.hypot(p.xc - q.xc, p.yc - q.yc, p.R - q.R) < apart)).slice(0, SEARCH_EXTEND.rim);
    // Rein reibend: weiter als eine Runde nur, solange F noch spürbar sinkt (steile Böschungen)
    const limit = frictional(circle) && !(gain > SEARCH_EXTEND.worth) ? 1 + SEARCH_EXTEND.scaleStep : SEARCH_EXTEND.scale;
    const canDeep = geo.yMin > -SEARCH_EXTEND.depth * geo.H + 1e-9;
    const canWide = boxScale < limit - 1e-9;
    const deep = canDeep && (own.bottom || near.some((p) => p.edge.bottom));
    const wide = canWide && (own.side || near.some((p) => p.edge.side));
    if (!deep && !wide) break;
    const atEdge = (canDeep && own.bottom) || (canWide && own.side);
    // Nur noch ein anderer Kreis liegt am Rand: Sinkt sein F zu langsam, um den besten in den übrigen Runden zu erreichen, ist Schluss
    const low = near.length ? near[0].F : Infinity;
    if (!atEdge && isNum(last) && low - (last - low) * (SEARCH_EXTEND.rounds - r) > circle.F) break;
    last = low;
    const next = geometryFromInput(input, { deeper: deeper + (deep ? 1 : 0), boxScale: boxScale + (wide ? SEARCH_EXTEND.scaleStep : 0) });
    rim = [];
    const found = searchCircle(next, { ...options, rim, seeds: [{ xc: circle.center.x, yc: circle.center.y, R: circle.R }, ...near] });
    if (!found) break;
    if (deep) deeper += 1;
    if (wide) boxScale += SEARCH_EXTEND.scaleStep;
    tested += found.search.tested;
    valid += found.search.valid;
    rounds++;
    geo = next;
    gain = 1 - found.F / circle.F;
    circle = found;
    if (atEdge || circle.F < kept.circle.F * (1 - 1e-6)) kept = { geo, circle, rounds, deeper, boxScale };
  }
  ({ geo, circle, rounds, deeper, boxScale } = kept);
  const back = setbackSearch(input, geo0, circle, { deeper, boxScale }, options);
  if (back) {
    ({ geo, circle, boxScale } = back);
    tested += circle.search.tested;
    valid += circle.search.valid;
  }
  const edge = searchEdge(geo, circle);
  const box = searchBox(geo);
  circle.search = {
    tested, valid,
    grid: { xMin: box.xMin, xMax: box.xMax, yMin: Math.min(box.yMin, circle.center.y), yMax: box.yMax, rMin: first.grid.rMin, rMax: Math.max(first.grid.rMax, circle.R) },
    starts: first.starts,
    rounds,
    ...(back ? { setback: true } : {}),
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
    // Gründe, warum die Suche diesen Kreis nicht sieht: schmaler als b_min, ganz auf der Krone, Kreisunterkante unter der
    // Suchtiefe, Mittelpunkt ausserhalb des Suchbereichs (sonst hat die Suche ihn verfehlt)
    const box = searchBox(geo);
    compare = {
      F: Fmin, dF: c.F - Fmin,
      lower: c.F < Fmin - OWN_CIRCLE.lower,
      narrow: width < minWidth - 1e-9,
      deep: own.y - own.R < geo.yMin - 1e-9,
      crown: c.exit.x > geo.crest.x + 1e-6,
      outside: own.x < box.xMin - 1e-9 || own.x > box.xMax + 1e-9 || own.y < box.yLow - 1e-9 || own.y > box.yMax + 1e-9,
    };
    // mit freier Fläche: womit verglichen wird ('circle' | 'free' | 'infinite'); ohne Umschalter fehlt das Feld, ausser F∞
    // einer Schicht ohne Kohäsion ist massgebend ('infinite')
    if (governs) compare.governs = governs;
  }
  return Object.assign({ valid: true, input: entered, reason: null }, c, { width, minWidth, compare });
}

// Böschung nach Schema SL (massgebend das kleinste F aus Kreis, freier Fläche und F∞ der Schichten ohne Kohäsion,
// sl.governs). options: { slices: 30, maxArcStep: 5, gridScale: 1 } (Lamellenzahl, grösster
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
    const ownIn = ownCircleInput(model);
    if (ownIn) found.circle = refineFromOwn(geo, found.circle, ownIn, searchOptions);
    result.infinite = infiniteSlope(geo);
    result.wedge = planarWedge(geo);
    // Schmale Kreise ganz in einer dünnen Schicht: ist einer ungünstiger, ist er der gesuchte Kreis (circle.search.thin). Die
    // freie Gleitfläche geht weiter vom Kreis ab b_min aus, für sie gelten b_min und t_min
    const mainCircle = found.circle;
    if (mainCircle) {
      const gov = result.infinite && result.infinite.governing;
      const thin = searchThinLayers(geo, mainCircle, gov && gov.counts ? gov.F : null, searchOptions);
      // Der Rand des Suchbereichs gilt für den Kreis ab b_min, nicht für den schmalen (er bleibt in seiner Schicht)
      if (thin.circle) {
        thin.circle.search = { ...mainCircle.search, edge: null, thin: thin.circle.search.thin };
        found.circle = thin.circle;
        found.edge = null;
      }
      // thinTested: so viele schmale Kreise wurden untersucht (Text zur Mindestbreite); 0 = keine Schicht kann unter F liegen
      if (thin.zones) found.circle.search = { ...found.circle.search, thinTested: thin.tested, tested: mainCircle.search.tested + thin.tested, valid: mainCircle.search.valid + thin.valid };
    }
    result.circle = found.circle;

    if (geo.water && geo.water.kind === 'level' && geo.H - geo.water.depth > 0) warn('slWaterAboveToe', { depth: geo.water.depth, H: geo.H });
    const rows = result.infinite ? result.infinite.rows : [];
    if (rows.some((r) => r.c > 0)) warn('slInfiniteNoCohesion');
    // Hangwasser: die Lamellen setzen u mit der lotrechten Wasserhöhe an (sichere Seite), flache Kreise gehen darum unter
    // den Überschlag F∞ mit γ′/γ (Prüfrunde 10.12.2026) – der Hinweis sagt das
    if (rows.some((r) => r.c === 0 && r.phi > 0)) warn('slShallowC0', { minWidth: geo.minWidth, parallel: Boolean(geo.water && geo.water.kind === 'parallel'), depth: geo.water && geo.water.kind === 'parallel' ? geo.water.depth : null, wet: rows.some((r) => r.c === 0 && r.phi > 0 && (r.parts || [r]).some((s) => s.case === 'wet')), thin: Boolean(found.circle && isNum(found.circle.search.thinTested)) });
    if (found.edge) warn('slSearchEdge', { bottom: found.edge.bottom, yMin: geo.yMin });

    // Freie Gleitfläche nach Spencer (nur eingeschaltet, nur mit gesuchtem Kreis): massgebend ist das kleinere F von
    // Kreis und Fläche (gleich → der Kreis). Ohne Umschalter fehlt sl.free ganz und nichts ändert sich.
    let Fgov = found.circle ? found.circle.F : null;
    let governs = 'circle';
    if (freeOn) {
      result.free = mainCircle ? searchFreeSurface(geo, { slices: opts.slices, circle: mainCircle, circles: collect, wedge: result.wedge }) : null;
      if (result.free) result.free.design = design;
      if (result.free && found.circle && result.free.F < found.circle.F) {
        Fgov = result.free.F;
        governs = 'free';
      }
    }
    // Unendlich lange Böschung (Entscheid vom 21.12.2026, Frage 9 der Prüfrunde 26-12): F∞ einer Schicht ohne Kohäsion,
    // die in der Böschungsfläche austritt, zählt zum Urteil (infinite.governing.counts). Massgebend ist das kleinste F aus
    // Kreis, freier Fläche und diesen F∞; gleich → Kreis bzw. freie Fläche. Nur mit gesuchtem Kreis (sonst kein Urteil).
    const infGov = result.infinite && result.infinite.governing;
    if (found.circle && infGov && infGov.counts && isNum(infGov.F) && infGov.F < Fgov) {
      Fgov = infGov.F;
      governs = 'infinite';
    }
    // keine zulässige freie Fläche: massgebend bleibt der Kreis bzw. F∞ (dann mit der Schicht)
    if (freeOn && found.circle && !result.free) warn('slFreeNone', governs === 'infinite' ? { layer: infGov.nr } : {});
    // Hinweis: massgebende freie Fläche ganz in Boden mit φ ≤ FREE_COHESIVE_PHI (mit SIA 267 φ_d) – freie Flächen geben
    // dort oft ein zu kleines F (fachlich zu bestätigende Annahme, Entscheid vom 08.12.2026: massgebend bleibt die freie Fläche)
    if (governs === 'free' && result.free.slices.every((x) => !(x.phi > FREE_COHESIVE_PHI + 1e-9))) {
      warn('slFreeCohesive', { F: result.free.F, Fcircle: found.circle.F, design, phiMax: FREE_COHESIVE_PHI });
    }

    // Eigener Kreis: zusätzlich, unabhängig von der Suche (auch ohne gesuchten Kreis); seine Meldungen stehen am Schluss.
    // Verglichen wird mit dem massgebenden F (mit dem Umschalter auch mit der freien Fläche, dann mit compare.governs;
    // ist F∞ massgebend, steht compare.governs = 'infinite' auch ohne Umschalter)
    const cmpGoverns = freeOn || governs === 'infinite' ? governs : null;
    if (ownIn) result.ownCircle = ownCircleResult(input, geo, found.ext, ownIn, opts, Fgov, cmpGoverns);
    const ownWarnings = () => {
      const oc = result.ownCircle;
      if (!oc) return;
      if (!oc.valid) {
        warn('slOwnCircleInvalid', { reason: oc.reason, x: shown(oc.input.x), y: shown(oc.input.y), R: shown(oc.input.R), field: 'slope.ownCircle.x' });
      } else if (oc.compare && oc.compare.lower) {
        const cmp = oc.compare;
        const params = { F: oc.F, Fmin: cmp.F, narrow: cmp.narrow, crown: cmp.crown, deep: cmp.deep, outside: cmp.outside, minWidth: oc.minWidth, design };
        if (cmpGoverns) params.governs = governs;
        // F∞ massgebend: Nummer der Schicht für den Text
        if (governs === 'infinite') params.layer = infGov.nr;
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
    // Vorschlag 5 (Entscheid vom 21.12.2026): freie Gleitfläche massgebend und F_erf ≤ F < 1.02 · F_erf – „knapp
    // erfüllt“, die Suche ist auf rund 1 % genau (Karte und Lösungsweg, Text slFreeClose). Nur mit dem Umschalter.
    if (freeOn) result.verdict.close = governs === 'free' && F >= input.Freq && F < FREE_CLOSE * input.Freq;
    if (design) {
      // F_d < 1 heisst: Nachweis nicht erfüllt (nicht „instabil“ – mit charakteristischen Werten wäre F grösser)
      if (F < input.Freq) warn('slFdBelowOne', { F });
    } else {
      if (F < 1) warn('slFBelowOne', { F });
      if (F < input.Freq) warn('slFBelowReq', { F, Freq: input.Freq });
    }
    // Ebene Gleitfuge unter der Grenze, F ≥ F_erf (Entscheide des Nutzers vom 26.12.2026: Warnung, und das Urteil trägt kein ✓ – verdict.open;
    // F, ok und governs bleiben): Gemeint sind sehr
    // niedrige, steile Böschungen, deren Keil schmaler ist als b_min (H 0.5 m, 80°: Kreis 1.69, Fuge 0.97). Schwelle F_Keil < F_erf ≤ F: Erst
    // dann gäbe die Fuge ein anderes Urteil. Liegt das Minimum am Rand θ → β, ist es eine dünne Scheibe an der Oberfläche; die deckt F∞ ab
    const w = result.wedge;
    if (result.verdict.ok && w && !w.atLimit && isNum(w.F) && w.F < input.Freq) {
      const width = w.exit.x + geo.L;
      warn('slWedgeLower', { F, Fwedge: w.F, Freq: input.Freq, governs, design, width, minWidth: geo.minWidth, narrow: width < geo.minWidth - 1e-9 });
      result.verdict.open = true;
      if (result.verdict.close) result.verdict.close = false; // „knapp erfüllt“ passt nicht daneben
    }
    // Urteil, F_min und Kopfzeile bleiben beim massgebenden F (Kreis, mit Umschalter auch die freie Fläche, oder F∞ einer
    // Schicht ohne Kohäsion); der eigene Kreis ist eine Kontrolle daneben
    ownWarnings();
    result.ok = true;
  } catch (error) {
    result.errors.push({ code: 'slComputeFailed', params: { message: String(error && error.message ? error.message : error) } });
    result.ok = false;
  }
  return result;
}
