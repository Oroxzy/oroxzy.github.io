// Stützmauer (Winkelstützmauer): Geometrie, Schwerpunkte, Erdlasten, Kippen, Gleiten, Sohldruck, Setzung.
// Port der Desktop-App: StuetzwandBerechnung.xojo_code (:1-2222, ohne Debug, ohne Optimierer),
// StuetzwandPolygon.xojo_code, StuetzwandEingabe.xojo_code (:110-224), StuetzwandNachweisWorkflow.xojo_code (:36-73),
// AuflastKategorien.xojo_code. Läuft ohne DOM. Schema des Ergebnisses: docs/web/schema-stuetzmauer.md.
//
// Der Erddruck kommt fertig aus computeEarthPressure (earth-pressure.js, Schema EP in docs/web/ARCHITEKTUR.md); die
// Oberfläche ruft dafür computeEarthPressure(model, wallEarthPressureOptions(model)) auf: T aus der Geometrie und die
// Ebene des Erddrucks (wallPressurePlane): mit Ferse die lotrechte Ebene durch das Fersenende (Standard) oder, nach
// Wahl wall.pressureOn = 'back', der Wandrücken.
//
// Intern wird wie in der Desktop-App in cm gerechnet, im Zeichnungssystem des Desktop-Canvas mit Massstab 1:
// x nach rechts (zur Erdseite), y nach UNTEN, Ursprung links unten am Fundament (Sporn-Ecke an der Sohle).
// Nach aussen gibt das Modul Meter mit y nach OBEN aus (siehe toM / schema-stuetzmauer.md).
//
// Nur Web – neue Formen (Standard 0 = die bisherige Form, dann sind alle Ergebnisse unverändert):
//   wall.crownDrop  schräge Mauerkrone: die vordere obere Ecke liegt um crownDrop [cm] tiefer als die hintere
//   wall.soleAngle  geneigte Sohle α_s [°]: die Sohle dreht um die untere Spornecke (Ursprung), die Ferse liegt um
//                   b·tan α_s tiefer. Erddruck aktiv bis zur Fersenunterkante, passiv bis zur Spornunterkante; Kippen um
//                   die untere Spornecke (Hebel der waagrechten Kräfte ab der Achshöhe); Gleiten in der schiefen Fuge
//                   (V_d = γ_G·V, N′ = V_d·cos α_s + H·sin α_s mit dem charakteristischen H, T_d = H_d·cos α_s −
//                   V_d·sin α_s), dazu waagrecht auf der Höhe der Fersenunterkante (sliding.level); Sohldruck auf b′ = b / cos α_s
//   wall.keyX/keyB/keyT  Schubnocke unter der Sohle (Vorderseite ab der Spornspitze, Breite, Tiefe; Unterseite parallel
//                   zur Sohle): Gewicht zählt zur Mauer, Erdwiderstand reicht bis zur Nockenunterkante (vorn), Reibung
//                   und Sohldruck in der Sohle wie ohne Nocke; zusätzlich Gleiten in zwei Fugen Boden auf Boden: von der
//                   Spornspitze zur Nockenunterkante (sliding.deep) und waagrecht auf der Höhe der Nockenunterkante
//                   (sliding.level), der kleinste F_G zählt. Beim Kippen zählt derselbe Erdwiderstand vorzeichenrichtig
//                   (über der Kippachse haltend, darunter kippend)
//
// Entscheide vom 08.12.2026: Sohlwasserdruck U als eigene Kraft (result.uplift; Kippen, Gleiten, Sohldruck, Setzung),
// Sohldruck mit und ohne veränderliche Auflast (soilPressure.cases), Sohlkohäsion nur auf der überdrückten Breite
// (sliding.cohesionWidth), Hinweis bei der Kippachse „Ferse aussen“ (wallAxisHeel).
// Entscheide der Prüfrunde 26-12: 0.8 ist der Lastfaktor γ_G auf der Eigenlast beim Gleiten (N_d = 0.8·N, auch in T_d
// und in der tieferen Fuge), kein Faktor auf der Reibung; mit Schubnocke zählt der Erdwiderstand beim Kippen mit
// seinem Vorzeichen (ΣM_p ohne max(0, …), Teil unter der Kippachse kippt).
// Entscheide vom 26.12.2026: dritte Gleitfuge auf der Höhe der Nockenunterkante (sliding.level); der Sohldruck rechnet den
// Erdwiderstand wie das Gleiten mit 0.7 · E_ph (M, e, σ, H_k, N′ und die gedrückte Breite für die Kohäsion), aber höchstens
// so viel, wie hinten schiebt: H_k wird nie negativ (passiveShare, Entscheid des Nutzers vom selben Tag). Dieselbe Grenze gilt
// beim Kippen (M_stb,d mit f_ph statt 0.7, tipping.passive). Kippt der Erdwiderstand im Ganzen (ΣM_p < 0, tiefe Nocke), zählt
// er dort ohne den Faktor 0.7, höchstens bis zum Schub mit den Lastfaktoren des Kippens. Die waagrechte Gleitfuge gilt auch bei
// geneigter Sohle ohne Nocke (auf der Höhe der Fersenunterkante); klafft die Sohle, zählt die Kohäsion auch in ihr und in der
// tieferen Fuge nur unter der gedrückten Breite; der Auftrieb des Bodens zwischen Sohle und Fuge (sliding.level und sliding.deep) ist Wasserdruck und trägt
// γ_U = 1.2 statt γ_G = 0.8 (dieser Boden zählt mit dem vollen γ).

import { activeWithoutLoad, MIN_PHI } from './earth-pressure.js';
import { activeLayers, jsPermille, LIMITS, GAMMA_W, ME_ASK } from './model.js';
import { computeEarthPressure } from './earth-pressure.js'; // Erddruck bis zur waagrechten Fuge unter der Nocke (levelSliding)
import './messages-wall.js'; // meldet die Texte zu den Codes dieses Bereichs an (messages.js)

// ---------- Feste Werte der Desktop-App ----------
export const WALL_GAMMA_CONCRETE = 25; // Beton [kN/m³] (StuetzwandBerechnung :1071-1074)
export const WALL_GAMMA_PASSIVE = 0.7; // Faktor auf passive Momente beim Kippen „γ_passiv“ (:1130)
// Lastfaktor γ_G,stb auf der Eigenlast beim Gleiten (günstig: das Gewicht weckt die Reibung), Desktop „GammaG“ (:1131,
// :1692). Er wirkt auf jede Vertikalkraft aus Eigenlast (Beton, Boden, ständige Auflast G_q): N_d = γ_G,stb·N – also auch
// auf V·sin α_s in T_d, nicht aber auf den Sohlwasserdruck U und das charakteristische H (Entscheid Prüfrunde 26-12).
export const WALL_GAMMA_G_SLIDING = 0.8;
// Faktor auf den Erdwiderstand beim Gleiten „γ_E,inf“ (:1133, :1696), seit dem Entscheid vom 26.12.2026 auch beim Sohldruck (H_k, N′, M, e, σ)
export const WALL_GAMMA_E_INF = 0.7;
export const WALL_REQUIRED = 1.0; // Kriterium F_K ≥ 1.0 und F_G ≥ 1.0 (StuetzwandNachweisAusgabe :122-123)
export const WALL_NO_DRIVE = Infinity; // Desktop zeigt 999 bzw. ∞, wenn nichts treibt (:1705, :1723)
export const WALL_AXIS_MIN_CM = 0.0001; // Kippachse nur auf einer vorhandenen Kante (LaengeVorhanden :162)
export const WALL_FAVOURABLE_CATEGORIES = ['G', 'GE']; // ständige Auflast wirkt auch haltend (AuflastKategorien)
export const WALL_AXES_ORDER = ['toeL', 'wallL', 'wallR', 'heelR']; // Fallback-Reihenfolge (:101-108)
// Partialfaktoren nach der Tabelle der Partialfaktoren (SIA 260) – Abweichung vom Desktop, der alles mit γ_E rechnet:
export const WALL_GAMMA_WATER_TIPPING = 1.05; // Wasserdruck beim Kippen (γ_sup)
export const WALL_GAMMA_WATER_SLIDING = 1.2; // Wasserdruck beim Gleiten (γ_sup)
export const WALL_GAMMA_Q = 1.5; // Erddruck aus einer veränderlichen Auflast (Kategorie Q1, Q2)
export const WALL_GAMMA_G_SURCHARGE = 1.35; // γ_G,dst: Erddruck aus einer ständigen Auflast (Kategorie G, GE)
// Sohlwasserdruck U (Entscheid 08.12.2026): beim Kippen wie der Wasserdruck × 1.05, beim Gleiten × 1.20 (mindert N′)
export const WALL_GAMMA_UPLIFT_TIPPING = WALL_GAMMA_WATER_TIPPING;
export const WALL_GAMMA_UPLIFT_SLIDING = WALL_GAMMA_WATER_SLIDING;
// Tiefere Gleitfuge unter der Schubnocke (Boden auf Boden): volle Reibung tan φ / γ_φ ohne eigenen Reibungsfaktor; die
// Eigenlast V (Mauer und Bodenkeil) trägt wie in der Sohle γ_G = WALL_GAMMA_G_SLIDING
export const WALL_DEEP_FRICTION_FACTOR = 1.0;

const POLY_TOL = 1.0e-6; // NormalisierePolygon (:733)
const AREA_MIN_M2 = 1.0e-9; // Fläche gilt als leer (:765)
const FORCE_MIN = 1.0e-9; // Beiträge darunter entfallen (FuegeDruckbeitragHinzu :342)
const LEVEL_MIN_CM = 0.05; // geneigte Sohle ohne Nocke: waagrechte Fuge erst ab 0.5 mm Höhenunterschied
const RAD = Math.PI / 180;
const T_TOLERANCE = 0.0005; // m: Abweichung ep.T ↔ wallEmbedment, ab der gewarnt wird

const clean = (value) => (Object.is(value, -0) ? 0 : value);
const P = (x, y) => ({ x, y });
// cm, y nach unten → m, y nach oben
const toM = (p) => ({ x: clean(p.x / 100), y: clean(-p.y / 100) });
const polyM = (poly) => poly.map(toM);
const finite = (value) => typeof value === 'number' && Number.isFinite(value);

// ---------- Höhenlage aus der Geometrie ----------

// Tiefe der Fundamentunterkante unter OK Gelände der aktiven Seite [m] (UnterkanteTiefeAbGelaendeCm :946):
// Gelände liegt auf Höhe h_W über OK Fundament (Mitte), die Sohle des Fundaments h_FM tiefer.
export function wallBaseDepth(model) {
  const w = model && model.wall;
  if (!w || !(w.hW > 0) || !(w.hFM >= 0)) return null;
  return Math.round(((w.hW + w.hFM) / 100) * 1e9) / 1e9;
}

// Einbindetiefe T der Stützmauer [m] = UK Fundament − H, nie negativ
// (Desktop BerechneteStuetzwandEinbindtiefeText, ErdinatorFensterWorkflow.xojo_code:708-718).
// H ist die Tiefe der Sohle bzw. des Geländes auf der passiven Seite (Hauptfenster „Wandhöhe“).
export function wallEmbedment(model) {
  const base = wallBaseDepth(model);
  if (base === null || !(model.H > 0)) return 0;
  return Math.round(Math.max(0, base - model.H) * 1e9) / 1e9;
}

// ---------- Ebene des Erddrucks (Abweichung vom Desktop) ----------

// Der Erddruck wirkt auf die lotrechte Ebene durch das Fersenende (Skript Kap. 10, Bild zum Kippnachweis); die Erde
// zwischen Wandrücken und Ebene zählt als Gewicht. Bis dorthin steigt das Gelände von der Wand um
// Δh = (x_Ferse − x_Gelände an der Wand) · tan β (fällt bei β < 0). Die Ebene ist lotrecht (α = 0) und reicht von der
// Sohle bis zum Gelände: Höhe D + Δh. Ohne Ferse (b_R = 0) oder wenn die Wand bis über das Fersenende geneigt ist,
// bleibt der Wandrücken mit seiner Neigung α die Ebene (wie bisher).
// Wahl wall.pressureOn = 'back' (Wandrücken, wie die Desktop-App): Erddruck auf den Wandrücken mit α, von OK Gelände
// an der Wand bis zur Sohle (Höhe D); die Erde über der Ferse zählt dann nur bis OK Gelände an der Wand, ohne den
// Erdkeil darüber (computeEarthLoads).
// → { route, heel, heelPossible, x, run, beta, raise, top, alpha, height } in m (route 'heel' | 'back' wie gewählt,
//   heel: Ebene durch das Fersenende in Kraft, heelPossible: mit Ferse wäre sie möglich; x ab der Spornspitze, top
//   als Tiefe unter OK Gelände an der Wand, height ab der Sohle) oder null, wenn die Masse dafür fehlen
export function wallPressurePlane(model) {
  const w = model && model.wall;
  if (!w || typeof w !== 'object') return null;
  const keys = ['bL', 'bW', 'bWtop', 'bR', 'hW', 'hFM'];
  if (!keys.every((key) => finite(w[key])) || !finite(model.alpha) || Math.abs(Math.cos(model.alpha * RAD)) <= 1e-9) return null;
  const D = wallBaseDepth(model);
  if (D === null) return null;
  const g = buildGeometry(w, model.alpha);
  const beta = finite(model.beta) ? model.beta : 0;
  const run = (g.xR - g.terrainR.x) / 100;
  const route = w.pressureOn === 'back' ? 'back' : 'heel';
  const heelPossible = w.bR > WALL_AXIS_MIN_CM && run > 1e-6;
  const heel = heelPossible && route === 'heel';
  const raise = heel ? Math.round(run * Math.tan(beta * RAD) * 1e9) / 1e9 : 0;
  // geneigte Sohle: die Ebene reicht bis zur Fersenunterkante, drop tiefer als die Spornspitze
  const drop = g.drop > 0 ? Math.round(g.drop * 1e7) / 1e9 : 0;
  return {
    route, heel, heelPossible, x: clean((heel ? g.xR : g.terrainR.x) / 100), run: heel ? run : 0, beta: heel ? beta : 0,
    raise: clean(raise), top: clean(-raise), alpha: heel ? 0 : model.alpha, height: D + raise + drop, drop,
  };
}

// Tiefen unter der Spornspitze [m]: Fersenunterkante (drop) und Nockenunterkante vorn (key), je 0 ohne die Form
export function wallLowPoints(model) {
  const w = model && model.wall;
  const none = { drop: 0, key: 0 };
  if (!w || typeof w !== 'object') return none;
  const keys = ['bL', 'bW', 'bR'];
  if (!keys.every((key) => finite(w[key]))) return none;
  const g = shapeExtras(w);
  return {
    drop: g.drop > 0 ? Math.round(g.drop * 1e7) / 1e9 : 0,
    key: g.key ? Math.round(g.key.low * 1e7) / 1e9 : 0,
  };
}

// Optionen für computeEarthPressure (earth-pressure.js) in der Betriebsart Stützmauer: T aus der Geometrie und die Ebene
// Geneigte Sohle: aktive Unterkante = Fersenunterkante; Schubnocke: passive Unterkante = Nockenunterkante (vorn).
export function wallEarthPressureOptions(model) {
  const plane = wallPressurePlane(model);
  const options = plane ? { T: wallEmbedment(model), plane } : { T: wallEmbedment(model) };
  const D = wallBaseDepth(model);
  if (D !== null && finite(model.H)) {
    const low = wallLowPoints(model);
    if (low.drop > 0) options.activeBottom = Math.max(model.H, D + low.drop);
    if (low.key > 0) options.passiveBottom = Math.max(model.H, D + low.key);
    const top = wallPassiveTop(model);
    if (top > model.H + 1e-9) options.passiveTop = top;
  }
  return options;
}

// Gelände an der Spornspitze als Tiefe unter OK Gelände an der Wand [m]: fällt das Gelände vor der Mauer (β_p < 0),
// liegt es dort um x_Wand·tan|β_p| tiefer als an der Wand (x_Wand = Wandvorderseite auf Geländehöhe ab der Spornspitze).
// Dort beginnt der Erdwiderstand, wie das Gewicht der Erde über dem Sporn (passiveClip). Steigendes Gelände (β_p > 0)
// zählt weder als Gewicht noch als Erdwiderstand (sichere Seite). Ohne gültige Masse: H.
export function wallPassiveTop(model) {
  const w = model && model.wall;
  const betaP = Number(model && model.betaP) || 0;
  if (!w || !(betaP < 0) || !finite(model.H) || !['bL', 'bW', 'bR', 'hW', 'hFL', 'hFM', 'hFR'].every((key) => finite(w[key]))) return finite(model && model.H) ? model.H : 0;
  const g = buildGeometry(w, Number(model.alpha) || 0);
  const ySurface = g.terrainR.y + model.H * 100;
  const xWall = Math.max(0, wallEdgeXAtY(g, ySurface, false));
  return Math.round((model.H + (xWall * Math.tan(-betaP * RAD)) / 100) * 1e9) / 1e9;
}

// ---------- Kippachse (:77-158) ----------

function axisValid(w, key) {
  switch (key) {
    case 'toeL': return w.bL > WALL_AXIS_MIN_CM;
    case 'wallL':
    case 'wallR': return w.bW > WALL_AXIS_MIN_CM;
    case 'heelR': return w.bR > WALL_AXIS_MIN_CM;
    default: return false;
  }
}

export function wallAxisWithFallback(w, key) {
  if (axisValid(w, key)) return key;
  for (const candidate of WALL_AXES_ORDER) if (axisValid(w, candidate)) return candidate;
  return 'toeL';
}

function axisXcm(w, key) {
  switch (key) {
    case 'wallL': return w.bL;
    case 'wallR': return w.bL + w.bW;
    case 'heelR': return w.bL + w.bW + w.bR;
    default: return 0;
  }
}

// ---------- Polygone (StuetzwandPolygon) ----------

// Shoelace wie BerechneSchwerpunkt: x_s in cm, y_s in cm als Höhe über der Sohle (Vorzeichen gedreht), A in m²
function centroid(points) {
  const none = { A: 0, xs: 0, ys: 0 };
  if (points.length < 3) return none;
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const f = p1.x * p2.y - p2.x * p1.y;
    a2 += f;
    cx += (p1.x + p2.x) * f;
    cy += (p1.y + p2.y) * f;
  }
  const A = 0.5 * a2;
  if (Math.abs(A) < 1e-9) return none;
  return { A: Math.abs(A) / 10000, xs: cx / (6 * A), ys: -(cy / (6 * A)) };
}

function signedArea(points) {
  if (points.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    s += points[i].x * points[j].y - points[j].x * points[i].y;
  }
  return 0.5 * s;
}

function epsFromBounds(minX, minY, maxX, maxY) {
  const size = Math.max(maxX - minX, maxY - minY);
  return size <= 0 ? 1e-9 : size * 1e-9;
}

function bounds(points) {
  let minX = points[0].x;
  let maxX = points[0].x;
  let minY = points[0].y;
  let maxY = points[0].y;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

function lineIntersection(a1, a2, b1, b2, eps) {
  const dxA = a2.x - a1.x;
  const dyA = a2.y - a1.y;
  const dxB = b2.x - b1.x;
  const dyB = b2.y - b1.y;
  const denom = dxA * dyB - dyA * dxB;
  if (Math.abs(denom) <= eps) return null;
  const ua = ((b1.x - a1.x) * dyB - (b1.y - a1.y) * dxB) / denom;
  return P(a1.x + ua * dxA, a1.y + ua * dyA);
}

function isInside(p, a, b, ccw, eps) {
  const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  return ccw ? cross >= -eps : cross <= eps;
}

// Sutherland-Hodgman (ClippeSutherlandHodgman)
function clipPolygon(subject, clip) {
  if (subject.length === 0 || clip.length < 3) return subject;
  const sb = bounds(subject);
  const cb = bounds(clip);
  const eps = epsFromBounds(Math.min(sb.minX, cb.minX), Math.min(sb.minY, cb.minY), Math.max(sb.maxX, cb.maxX), Math.max(sb.maxY, cb.maxY));
  let output = subject.slice();
  const ccw = signedArea(clip) > 0;
  for (let i = 0; i < clip.length; i++) {
    const input = output;
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    if (input.length === 0) break;
    output = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j];
      const q = input[(j + 1) % input.length];
      const inP = isInside(p, a, b, ccw, eps);
      const inQ = isInside(q, a, b, ccw, eps);
      if (inQ) {
        if (!inP) {
          const s = lineIntersection(a, b, p, q, eps);
          if (s) output.push(s);
        }
        output.push(q);
      } else if (inP) {
        const s = lineIntersection(a, b, p, q, eps);
        if (s) output.push(s);
      }
    }
  }
  return output;
}

const near = (a, b, tol) => Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;
const collinear = (a, b, c, tol) => Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) <= tol;

// NormalisierePolygon (:733): doppelte und kollineare Punkte weg, leere Flächen → []
function normalize(poly, tol = POLY_TOL) {
  const result = [];
  for (const p of poly) if (!result.length || !near(result[result.length - 1], p, tol)) result.push(p);
  if (result.length > 1 && near(result[0], result[result.length - 1], tol)) result.pop();
  let changed = true;
  while (changed && result.length >= 3) {
    changed = false;
    for (let i = 0; i < result.length; i++) {
      const prev = result[i === 0 ? result.length - 1 : i - 1];
      const next = result[i === result.length - 1 ? 0 : i + 1];
      if (collinear(prev, result[i], next, tol)) {
        result.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  if (result.length < 3) return [];
  if (centroid(result).A <= AREA_MIN_M2) return [];
  return result;
}

const xOnSegmentAtY = (x1, y1, x2, y2, y) => {
  if (Math.abs(y2 - y1) <= 1e-9) return x1;
  const t = Math.max(0, Math.min(1, (y - y1) / (y2 - y1)));
  return x1 + t * (x2 - x1);
};
const yOnSegmentAtX = (x1, y1, x2, y2, x) => {
  if (Math.abs(x2 - x1) <= 1e-9) return y1;
  const t = Math.max(0, Math.min(1, (x - x1) / (x2 - x1)));
  return y1 + t * (y2 - y1);
};

// ---------- Eingabeprüfung (StuetzwandEingabe :110-224) ----------

const DIMENSIONS = [
  // [Feld, > 0 verlangt] – Reihenfolge wie die Desktop-Prüfung
  ['bL', false], ['bR', false], ['bW', true], ['bWtop', false],
  ['hFL', false], ['hFM', true], ['hFR', false], ['hW', true],
];
const FACTORS = ['gammaStab', 'gammaPhi', 'gammaE', 'gammaC'];

function validate(model, errors) {
  const w = model.wall;
  const err = (code, field, params = {}) => errors.push({ code, field, params });
  let parsed = true;
  for (const [key, positive] of DIMENSIONS) {
    const value = w[key];
    if (!finite(value) || (positive ? value <= 0 : value < 0)) {
      err(positive ? 'wallValueNotPositive' : 'wallValueNegative', `wall.${key}`, { field: key });
      parsed = false;
    }
  }
  if (w.crown !== null && w.crown !== undefined && !(finite(w.crown) && w.crown >= 0)) {
    err('wallValueNegative', 'wall.crown', { field: 'crown' });
    parsed = false;
  }
  // Neue Formen (nur Web); fehlende Felder gelten als 0
  const given = (value) => value !== undefined && value !== null;
  if (given(w.crownDrop) && !finite(w.crownDrop)) {
    err('wallShapeValueInvalid', 'wall.crownDrop', { field: 'crownDrop' });
    parsed = false;
  }
  if (given(w.soleAngle) && !(finite(w.soleAngle) && w.soleAngle >= 0 && w.soleAngle <= LIMITS.soleAngle[1])) {
    err('wallSoleAngleInvalid', 'wall.soleAngle', { min: LIMITS.soleAngle[0], max: LIMITS.soleAngle[1] });
    parsed = false;
  }
  for (const key of ['keyX', 'keyB', 'keyT']) {
    if (given(w[key]) && !(finite(w[key]) && w[key] >= 0)) {
      err('wallValueNegative', `wall.${key}`, { field: key });
      parsed = false;
    }
  }
  if (parsed) {
    // ValidiereWandGeometrie (:203-224)
    if (w.bWtop > w.bW) err('wallTopWiderThanBottom', 'wall.bWtop');
    if (w.hFL > w.hFM) err('wallFootLeftTooHigh', 'wall.hFL');
    if (w.hFR > w.hFM) err('wallFootRightTooHigh', 'wall.hFR');
    if (w.bL + w.bW + w.bR <= 0) err('wallFootWidthZero', 'wall.bL');
    // schräge Krone: die vordere Wandkante braucht eine Höhe
    if (finite(w.crownDrop) && w.crownDrop >= w.hW + Math.max(0, w.crown || 0)) err('wallCrownDropTooLarge', 'wall.crownDrop');
    // Schubnocke: mit Tiefe braucht sie eine Breite und liegt ganz unter der Sohle
    if (w.keyT > 0) {
      if (!(w.keyB > 0)) err('wallKeyWidthZero', 'wall.keyB');
      else if ((w.keyX || 0) + w.keyB > w.bL + w.bW + w.bR + 1e-6) err('wallKeyOutsideBase', 'wall.keyX');
    }
  }
  if (!finite(model.alpha) || Math.abs(Math.cos(model.alpha * RAD)) <= 1e-9) err('wallAlphaInvalid', 'alpha');
  if (!(finite(model.q) && model.q >= 0)) err('wallSurchargeInvalid', 'q'); // ValidiereAuflast (:227)
  // Partialfaktoren: der Desktop fällt still auf den Standardwert zurück (:1122-1126); hier ein Fehler
  for (const key of FACTORS) if (!(finite(w[key]) && w[key] > 0)) err('wallFactorInvalid', `wall.${key}`, { field: key });
  return parsed && errors.length === 0;
}

// ---------- Geometrie (BerechneGeometriePunkte :391-517, FundamentPolygon :1597, WandPolygon :1650) ----------

// Geneigte Sohle und Schubnocke (cm, y nach unten): tanS, drop = Absenkung der Fersenunterkante, key = Nocke oder null
// { x1, x2, t, low (Unterkante vorn unter der Spornspitze), poly }. Die Sohle liegt bei y = x · tanS.
function shapeExtras(w) {
  const xR = w.bL + w.bW + w.bR;
  const soleAngle = finite(w.soleAngle) && w.soleAngle > 0 ? w.soleAngle : 0;
  const tanS = soleAngle > 0 ? Math.tan(soleAngle * RAD) : 0;
  const drop = xR * tanS;
  let key = null;
  if (finite(w.keyT) && w.keyT > 0 && finite(w.keyB) && w.keyB > 0) {
    const x1 = finite(w.keyX) && w.keyX > 0 ? w.keyX : 0;
    const x2 = x1 + w.keyB;
    const low = x1 * tanS + w.keyT;
    key = { x1, x2, t: w.keyT, low, poly: [P(x1, x1 * tanS), P(x2, x2 * tanS), P(x2, x2 * tanS + w.keyT), P(x1, low)] };
  }
  return { soleAngle, tanS, drop, key };
}

function buildGeometry(w, alphaDeg) {
  const alpha = alphaDeg * RAD;
  const crown = Math.max(0, w.crown || 0);
  const crownDrop = finite(w.crownDrop) ? w.crownDrop : 0;
  const xML = w.bL;
  const xMR = w.bL + w.bW;
  const xR = w.bL + w.bW + w.bR;
  const hTotal = w.hW + crown; // WandGesamthoeheCm
  const extras = shapeExtras(w);
  const footing = [P(0, 0), P(0, -w.hFL), P(xML, -w.hFM), P(xMR, -w.hFM), P(xR, -w.hFR), P(xR, extras.drop)];
  const lowL = P(xML, -w.hFM);
  const lowR = P(xMR, -w.hFM);
  const length = hTotal / Math.cos(alpha); // WandHoehenVektor
  const topR = P(lowR.x + Math.sin(alpha) * length, lowR.y - Math.cos(alpha) * length);
  // schräge Krone: die vordere obere Ecke liegt um crownDrop tiefer (y nach unten); der Überstand gilt an der Erdseite.
  // b_Wo gilt waagrecht ab der Wandrückseite auf der Höhe der Ecke: bei geneigter Wand verschiebt sich die Ecke um
  // crownDrop·tan α (Prüfrunde 10.12.2026: ab der oberen Ecke gemessen kreuzten sich die Kanten, das Gewicht war falsch)
  const topL = P(topR.x - crownDrop * Math.tan(alpha) - w.bWtop, topR.y + crownDrop);
  const t = hTotal > 0 ? crown / hTotal : 0; // SetzeGelaendeStartpunkt
  const terrainR = P(topR.x + t * (lowR.x - topR.x), topR.y + t * (lowR.y - topR.y));
  let terrainL = P(topL.x + t * (lowL.x - topL.x), topL.y + t * (lowL.y - topL.y));
  if (crownDrop !== 0) {
    // Wandvorderseite auf Geländehöhe; liegt die vordere Ecke tiefer als das Gelände, die Ecke selbst
    const span = lowL.y - topL.y;
    const tF = span > 1e-9 ? Math.max(0, Math.min(1, (terrainR.y - topL.y) / span)) : 0;
    terrainL = P(topL.x + tF * (lowL.x - topL.x), topL.y + tF * (lowL.y - topL.y));
  }
  // Umlauf immer Sohle → Rückseite → Krone → Vorderseite; bei Wandneigung zur Luftseite und schräger Krone kann die
  // vordere Ecke rechts der hinteren liegen, ein Tausch der Ecken würde die Wand falsch umfahren
  const wall = [lowL, lowR, topR, topL];
  return { w, alphaDeg, crown, crownDrop, xML, xMR, xR, hTotal, footing, wall, lowL, lowR, topL, topR, terrainL, terrainR, ...extras };
}

// Rechteckfall für den Lösungsweg (StuetzwandSchwerpunktAusgabe.IstZweiRechteckForm :144)
function isTwoRectangles(w, alphaDeg) {
  const tol = 0.0001;
  const b = w.bL + w.bW + w.bR;
  if (b <= tol || w.hFM <= tol || w.bW <= tol || w.hW + Math.max(0, w.crown || 0) <= tol) return false;
  if (Math.abs(w.crownDrop || 0) > tol || Math.abs(w.soleAngle || 0) > tol) return false; // schräge Krone, geneigte Sohle
  return Math.abs(alphaDeg) <= tol && Math.abs(w.hFL - w.hFM) <= tol && Math.abs(w.hFR - w.hFM) <= tol && Math.abs(w.bW - w.bWtop) <= tol;
}

// x der Wandkante auf Höhe y (WandKanteXBeiY :666), rechts = Rückseite (Erdseite)
function wallEdgeXAtY(g, y, right) {
  const top = right ? g.topR : g.topL;
  const low = right ? g.lowR : g.lowL;
  if (Math.abs(low.y - top.y) <= 1e-9) return low.x;
  const t = Math.max(0, Math.min(1, (y - top.y) / (low.y - top.y)));
  return top.x + t * (low.x - top.x);
}

// ---------- Erdlasten (BerechneErdlasten :520-940) ----------

// Erdkörper über der Ferse: zwischen Wandrückseite, Gelände (mit β nur bei Geländekeil) und Fundamentoberseite
function activeClip(g, betaDeg) {
  const p1 = g.lowR;
  let p2 = g.terrainR;
  const p3 = P(g.xR, -g.w.hFR);
  if (p2.x > p3.x) p2 = P(p3.x, yOnSegmentAtX(p1.x, p1.y, p2.x, p2.y, p3.x));
  const p4 = P(p3.x, p2.y + Math.tan(betaDeg * RAD) * (p2.x - p3.x));
  if (p4.y > p3.y && p3.x > p1.x) {
    // Das Gelände fällt bis unter das Fersenende: Der Erdkörper endet, wo es die Fersenoberseite trifft (Rechenprüfung 26.12.2026)
    const s = lineIntersection(p2, p4, p1, p3, 1e-9);
    if (s && s.x > p1.x) return normalize([p1, p2, s]);
  }
  return normalize([p1, p2, p4, p3]);
}

const passiveSurfaceY = (x, xRef, yRef, betaRad) => yRef + Math.tan(betaRad) * (xRef - x);

// Erdkörper über dem Sporn (PassiveFussErdlastClippingPolygon :582-621). ySurface: Gelände der passiven Seite.
function passiveClip(g, ySurface, betaDeg) {
  const w = g.w;
  if (w.bL < 0) return [];
  const betaRad = betaDeg * RAD;
  // ohne Sporn (b_L = 0) liegt vor einer geneigten Vorderseite trotzdem ein Erdkeil auf der Mauer (Rechenprüfung 26.12.2026)
  const toe = w.bL > 0;
  const yFootL = toe ? -w.hFL : -w.hFM;
  const yFootR = -w.hFM;
  if (Math.max(yFootL, yFootR) <= ySurface + 1e-6) return [];
  const xWallFoot = g.lowL.x;
  const xEdge = wallEdgeXAtY(g, ySurface, false);
  if (toe && xEdge <= 1e-6) {
    // Die Vorderseite hängt über die Spornspitze hinaus: Auf dem Sporn liegt nur das Dreieck unter ihr (Rechenprüfung 26.12.2026)
    const yEdge = yOnSegmentAtX(xWallFoot, g.lowL.y, g.topL.x, g.topL.y, 0);
    return yEdge < yFootL ? normalize([P(0, yEdge), P(xWallFoot, yFootR), P(0, yFootL)]) : [];
  }
  const xSurfaceR = Math.max(0, xEdge);
  const ySurfaceL = passiveSurfaceY(0, xSurfaceR, ySurface, betaRad);
  const ySurfaceFoot = passiveSurfaceY(xWallFoot, xSurfaceR, ySurface, betaRad);
  if (!toe && yFootR <= ySurfaceFoot + 1e-6) return []; // Gelände fällt steiler als die Vorderseite: kein Keil
  // Schnitt Fundamentoberseite ↔ Gelände (PassiveFussOberflaechenSchnittX :624)
  let xCut;
  {
    const eps = epsFromBounds(0, Math.min(yFootL, ySurface), Math.max(xWallFoot, xSurfaceR), Math.max(yFootR, ySurfaceL));
    const s = lineIntersection(P(0, yFootL), P(xWallFoot, yFootR), P(0, ySurfaceL), P(xSurfaceR, ySurface), eps);
    xCut = s ? Math.max(0, Math.min(xWallFoot, s.x)) : xOnSegmentAtY(0, yFootL, xWallFoot, yFootR, ySurface);
  }
  let xBottomL = 0;
  let xBottomR = xWallFoot;
  if (yFootL <= ySurfaceL + 1e-6) xBottomL = xCut;
  if (yFootR <= ySurfaceFoot + 1e-6) xBottomR = xCut;
  let xSurfaceClipped = xSurfaceR;
  if (xBottomR < xWallFoot - 1e-6) xSurfaceClipped = xBottomR;
  if (xSurfaceClipped <= xBottomL + 1e-6) return [];
  const poly = [
    P(xBottomL, passiveSurfaceY(xBottomL, xSurfaceR, ySurface, betaRad)),
    P(xSurfaceClipped, passiveSurfaceY(xSurfaceClipped, xSurfaceR, ySurface, betaRad)),
  ];
  if (xBottomR >= xWallFoot - 1e-6) poly.push(P(xWallFoot, yFootR));
  else poly.push(P(xBottomR, passiveSurfaceY(xBottomR, xSurfaceR, ySurface, betaRad)));
  if (xBottomL <= 1e-6 && yFootL > ySurfaceL + 1e-6) poly.push(P(0, yFootL));
  return normalize(poly);
}

// Schichtpolygon (ErdlastSchichtPolygon :844): oberste Schicht bei β > 0 mit Böschung
function layerPolygon(xL, xR, yTop, hCm, betaRad, slope) {
  const pB = P(xR, yTop);
  if (slope) pB.y -= Math.tan(betaRad) * (xR - xL);
  return [P(xL, yTop), pB, P(xR, yTop + hCm), P(xL, yTop + hCm)];
}

// FuegeErdlastSchichtenHinzu (:784): Schichten von yStart nach unten stapeln und auf den Erdkörper schneiden
function soilFaces(side, layers, clip, xL, xR, yStart, betaDeg) {
  const faces = [];
  const betaRad = betaDeg * RAD;
  const limitY = side === 'passive' ? yStart : clip[2].y;
  let yTop = yStart;
  layers.forEach((layer, index) => {
    const hCm = layer.h * 100;
    if (!(hCm > 0 && layer.gamma > 0)) return;
    const poly = layerPolygon(xL, xR, yTop, hCm, betaRad, index === 0 && betaDeg > 0);
    const clipped = normalize(clipPolygon(clip, poly)); // geschnitten wird mit dem Streifen: Er ist immer konvex, der Erdkörper nicht
    if (clipped.length) {
      const c = centroid(clipped);
      const G = c.A * layer.gamma;
      if (G > 0) faces.push({ side, index: index + 1, layer, poly: clipped, A: c.A, xs: c.xs, ys: c.ys, G });
    }
    yTop = Math.max(yTop + hCm, limitY);
  });
  return faces;
}

// total: mit Sohlwasserdruck U zählt der Boden auch unter dem GWS mit der Gesamtwichte γ (der Auftrieb steckt in U;
// mit γ′ würde er doppelt abgezogen). Ohne U (kein Wasser an der Sohle) gibt es keine nassen Erdkörper über der Sohle.
const partLayer = (part, total = false) => ({
  layerId: part.layerId, nr: part.nr, piece: part.piece ?? 0, top: part.top, h: part.h,
  gamma: total && part.wet && finite(part.gamma) ? part.gamma : finite(part.gammaEff) ? part.gammaEff : part.gamma, wet: Boolean(part.wet),
});

// Fällt das Gelände hinter der Mauer (β < 0), beginnt die Ebene durch das Fersenende unter OK Gelände an der Wand. Was dort
// darüber liegt, kommt in den Teilschichten des Erddrucks nicht vor, liegt aber zwischen Wand und Ebene auf der Ferse: diese
// Schichten vorne anfügen, sonst zählt ihr Keil mit der Wichte der ersten Teilschicht (Rechenprüfung 26.12.2026).
// Liegt das Gelände am Fersenende sogar unter der Sohle, gibt es keine Teilschicht: dann alle Schichten bis zur Tiefe depth.
function withPartsAbove(model, parts, depth) {
  const first = parts[0];
  if (!((first ? first.top : depth) > 1e-9)) return parts;
  const gws = finite(model.gws) ? model.gws : Infinity;
  const above = [];
  let top = 0;
  for (const [index, layer] of activeLayers(model).entries()) {
    if (first && index + 1 > first.nr) break;
    // von der Schicht des ersten Teils fehlt höchstens das trockene Stück über dem Grundwasser
    const bottom = !first ? Math.max(top, Math.min(depth, top + layer.h)) : index + 1 < first.nr ? top + layer.h : first.wet ? Math.min(gws, first.top) : top;
    const base = { layerId: layer.id, nr: index + 1, gamma: layer.gamma };
    const split = Math.max(top, Math.min(bottom, gws));
    const cut = split < bottom - 1e-9 || Boolean(first && index + 1 === first.nr);
    if (split > top + 1e-9) above.push({ ...base, piece: cut ? 1 : 0, top, bottom: split, h: split - top, gammaEff: layer.gamma, wet: false });
    if (bottom > split + 1e-9) above.push({ ...base, piece: split > top + 1e-9 ? 2 : 0, top: split, bottom, h: bottom - split, gammaEff: Math.max(0, layer.gamma - GAMMA_W), wet: true });
    top = Math.max(top, bottom);
  }
  if (!first) return above;
  return above.length ? [...above, { ...first, top, h: first.bottom - top }, ...parts.slice(1)] : parts;
}

// Erde über der Ferse aus den Teilschichten des Erddrucks (Tiefen ab OK Gelände an der Wand): je Teilschicht ein
// waagrechter Streifen, die oberste nach oben offen, zugeschnitten auf den Erdkörper unter dem Gelände. So stimmen die
// Gewichte mit der Ebene des Erddrucks überein, auch wenn sie über (β > 0) oder unter (β < 0) OK Gelände an der Wand beginnt.
function activeFaces(parts, clip, xL, xR, yTerrain, total = false) {
  const faces = [];
  const yClipTop = Math.min(...clip.map((p) => p.y));
  parts.forEach((part, index) => {
    const layer = partLayer(part, total);
    if (!(part.h > 0 && layer.gamma > 0)) return;
    const yTop = index === 0 ? Math.min(yTerrain + part.top * 100, yClipTop) - 1 : yTerrain + part.top * 100;
    const yBottom = yTerrain + part.bottom * 100;
    const clipped = normalize(clipPolygon(clip, [P(xL, yTop), P(xR, yTop), P(xR, yBottom), P(xL, yBottom)])); // Streifen konvex, siehe soilFaces
    if (!clipped.length) return;
    const c = centroid(clipped);
    const G = c.A * layer.gamma;
    if (G > 0) faces.push({ side: 'active', index: index + 1, layer, poly: clipped, A: c.A, xs: c.xs, ys: c.ys, G });
  });
  return faces;
}

// Abweichung vom Desktop: Die Erde über Ferse und Sporn folgt dem Gelände (β hinter, β_p vor der Mauer); der
// Haken „Geländekeil“ der Desktop-Datei (wall.terrainWedge) bleibt nur für die Rundreise erhalten. Hinter der Mauer
// endet der Erdkörper an der Ebene des Erddrucks (Fersenende), siehe wallPressurePlane. Mit der Wahl „Wandrücken“
// (wall.pressureOn = 'back') zählt die Erde über der Ferse nur bis OK Gelände an der Wand, ohne den Erdkeil darüber
// (wie die Desktop-App ohne Geländekeil). Fällt das Gelände (β < 0), zählt auch dort nur der Boden bis zum Gelände: Darüber
// ist Luft (Rechenprüfung 26.12.2026).
function computeEarthLoads(g, model, ep, total = false) {
  const back = model.wall.pressureOn === 'back';
  const betaActive = back ? Math.min(0, model.beta || 0) : model.beta || 0;
  // Vor der Wand gilt die passive Geländeneigung β_p (fällt bei β_p < 0 von der Wand weg); der Desktop nimmt dort das
  // aktive β gespiegelt (FuegePassiveFussErdlastenHinzu :569 mit betaGrad).
  const betaPassive = -(model.betaP || 0);
  const yTerrain = g.terrainR.y;
  const activeParts = withPartsAbove(model, ((ep && ep.active && ep.active.parts) || []).filter((part) => part.h > 0), betaActive < 0 ? (g.w.hW + g.w.hFM) / 100 : 0);
  // Erdgewicht über dem Sporn: Teilschichten ab dem Gelände an der Wand (H), auch wenn der Erdwiderstand erst am Gelände
  // an der Spornspitze beginnt (ep.passive.pieces, fallendes Gelände vor der Mauer)
  const passiveParts = ((ep && ep.passive && (ep.passive.pieces || ep.passive.parts)) || []).filter((part) => part.h > 0);

  const clipA = activeClip(g, betaActive);
  let faces = [];
  if (clipA.length >= 3) {
    const xLeft = Math.min(g.lowR.x, g.terrainR.x); // ErdlastXSchichtLinksCm
    faces = faces.concat(activeFaces(activeParts, clipA, xLeft, g.xR, yTerrain, total));
  }
  let clipP = [];
  let ySurfaceP = null;
  if (passiveParts.length) {
    ySurfaceP = yTerrain + passiveParts[0].top * 100; // PassiveFussOberflaecheCm
    clipP = passiveClip(g, ySurfaceP, betaPassive);
    if (clipP.length >= 3) {
      const xRight = Math.max(...clipP.map((p) => p.x));
      faces = faces.concat(soilFaces('passive', passiveParts.map((part) => partLayer(part, total)), clipP, 0, xRight, ySurfaceP, betaPassive));
    }
  }
  const sum = (list) => {
    const G = list.reduce((s, f) => s + f.G, 0);
    if (!(G > 0)) return null;
    return { G, xs: list.reduce((s, f) => s + f.xs * f.G, 0) / G, ys: list.reduce((s, f) => s + f.ys * f.G, 0) / G };
  };
  return {
    faces, clipA, clipP, ySurfaceP, wedge: !back, betaActive, betaPassive,
    total: sum(faces), active: sum(faces.filter((f) => f.side === 'active')), passive: sum(faces.filter((f) => f.side === 'passive')),
  };
}

// ---------- Erddruckbeiträge (:264-369, :972-1055) ----------

// Druckbeginn in der Teilschicht bei aktiver Kohäsion (AktivDruckStartTiefe :321)
function pressureStart(eTop, eBottom, sigmaC, h) {
  if (h <= 0) return 0;
  if (eTop - sigmaC >= 0) return 0;
  if (eBottom - sigmaC <= 0) return h;
  if (Math.abs(eBottom - eTop) <= 1e-9) return h;
  return Math.max(0, Math.min(h, h * ((sigmaC - eTop) / (eBottom - eTop))));
}

// Liste der horizontalen Druckanteile mit Hebel zur Sohle. Alle Kippachsen liegen in der Sohle; ohne Sohlenneigung
// (y = 0) ist der Hebel für jede Achse gleich: Höhe des Angriffspunkts über der Sohle = D − z (HebelarmZurKippachse
// :335). Mit geneigter Sohle liegt die Achse bei x_K um at.axisDrop = x_K · tan α_s tiefer: Hebel = D − z + axisDrop
// (ab der Achshöhe); y bleibt die Höhe über der Spornspitze. Anteile unter der Achse bekommen einen negativen Hebel.
// z zählt ab OK Gelände an der Wand, auch auf der Ebene durch das Fersenende (dort beginnt die oberste Schicht bei
// z = −Δh). Abweichung vom Desktop: Aus dem Rechteck jeder aktiven Teilschicht wird der Anteil der Auflast K·q·h als
// eigener Anteil (type 'surcharge') gezeigt; er bekommt im Nachweis den Faktor der Auflast statt γ_E.
// at.q: Auflast auf dem Gelände; at.x(lever): Lage der Ebene (x in m) auf der Höhe lever über der Sohle.
function pressureContributions(ep, D, options, errors, warnings, at = {}) {
  const list = [];
  let broken = false;
  const q = finite(at.q) && at.q > 0 ? at.q : 0;
  const xAt = typeof at.x === 'function' ? at.x : () => null;
  const axisDrop = finite(at.axisDrop) && at.axisDrop > 0 ? at.axisDrop : 0;
  const add = (item) => {
    if (!finite(item.F) || !finite(item.z)) {
      broken = true;
      return;
    }
    if (Math.abs(item.F) <= FORCE_MIN) return;
    item.y = D - item.z;
    item.lever = axisDrop > 0 ? item.y + axisDrop : item.y;
    item.M = (item.resisting ? 1 : -1) * item.F * item.lever; // ErzeugeDruckbeitrag :212
    item.x = item.side === 'passive' ? 0 : xAt(item.y);
    list.push(item);
  };
  const base = (part, side) => ({ side, layerId: part.layerId ?? null, nr: part.nr ?? 0, piece: part.piece ?? 0, top: part.top, bottom: part.bottom, h: part.h });
  const useMin = options.minPressure !== false;
  // Rechteck ab dem Druckbeginn: Anteil der Auflast K·q·h (oben im Rechteck) und Rest aus dem Bodengewicht
  const rectangle = (common, K, eStart, hPressure, zMid) => {
    const Fq = q > 0 && K > 0 ? Math.min(K * q, Math.max(0, eStart)) * hPressure : 0;
    if (Fq > FORCE_MIN) add({ ...common, type: 'surcharge', resisting: false, F: Fq, z: zMid, eQ: K * q });
    add({ ...common, type: 'rect', resisting: false, F: Math.max(0, eStart * hPressure - Fq), z: zMid });
  };

  for (const part of (ep.active && ep.active.parts) || []) {
    const h = part.h;
    if (!(h > 0)) continue;
    if (useMin && part.governs === 'min' && part.min) {
      // Mindesterddruck massgebend: Rechteck + Dreieck aus den Mindest-Ordinaten, ohne Kohäsionsabzug (Abweichung)
      const eT = part.min.top;
      const eB = part.min.bottom;
      const common = { ...base(part, 'active'), source: 'min', eStart: eT, eEnd: eB, tStart: 0, hPressure: h };
      rectangle(common, part.Kmin, eT, h, part.top + h / 2);
      add({ ...common, type: 'tri', resisting: false, F: 0.5 * (eB - eT) * h, z: part.top + (2 * h) / 3 });
      // je Schicht einmal; whole: gilt er in der ganzen Schicht oder nur bis zur Kreuzung mit dem Erddruck mit Kohäsion
      if (!warnings.some((item) => item.code === 'wallMinPressureGoverns' && item.params.layer === part.nr)) {
        const whole = ep.active.parts.every((other) => other.nr !== part.nr || !(other.h > 0) || other.governs === 'min');
        warnings.push({ code: 'wallMinPressureGoverns', params: { layer: part.nr, whole } });
      }
      continue;
    }
    const Ec = finite(part.Ec) ? part.Ec : 0;
    if ((part.c || 0) > 0 && !(Ec > 0)) {
      // Kein stiller Ersatz mit φ = 30° wie AktiveKohaesionskraft (:353-369)
      errors.push({ code: 'wallCohesionMissing', params: { layer: part.nr, side: 'active' } });
      continue;
    }
    if (Ec > 0) {
      // Rechteck, Dreieck und Kohäsion getrennt ab dem Druckbeginn (FuegeKlassischeAktivAnteileMitKohaesionHinzu :299)
      const sigmaC = Ec / h;
      const tStart = pressureStart(part.eTop, part.eBottom, sigmaC, h);
      const hPressure = Math.max(0, h - tStart);
      if (hPressure <= 0) continue;
      const slope = (part.eBottom - part.eTop) / h;
      const eStart = part.eTop + slope * tStart;
      const eEnd = part.eBottom;
      const common = { ...base(part, 'active'), source: 'net', eStart, eEnd, tStart, hPressure, sigmaC };
      rectangle(common, part.K, eStart, hPressure, part.top + tStart + hPressure / 2);
      add({ ...common, type: 'tri', resisting: false, F: Math.max(0, 0.5 * (eEnd - eStart) * hPressure), z: part.top + tStart + (hPressure * 2) / 3 });
      add({ ...common, type: 'cohesion', resisting: true, F: sigmaC * hPressure, z: part.top + tStart + hPressure / 2 });
    } else {
      const common = { ...base(part, 'active'), source: 'gross', eStart: part.eTop, eEnd: part.eBottom, tStart: 0, hPressure: h };
      rectangle(common, part.K, part.eTop, h, part.top + h / 2);
      add({ ...common, type: 'tri', resisting: false, F: part.tri, z: part.top + (h * 2) / 3 });
    }
  }

  // Wasser (WasserdruckBeitraege :1025): aktiv treibend, passiv haltend
  let waterIndex = 0;
  for (const wp of (ep.water && ep.water.parts) || []) {
    const h = wp.bottom - wp.top;
    if (!(wp.E > 0) || !(h > 0)) continue;
    waterIndex++;
    const eT = Math.max(0, wp.eTop);
    const eB = Math.max(0, wp.eBottom);
    const zRel = eT + eB <= 0 ? h / 2 : (h * (eT + 2 * eB)) / (3 * (eT + eB));
    const resisting = wp.side === 'passive';
    add({ side: 'water', layerId: null, nr: waterIndex, piece: 0, top: wp.top, bottom: wp.bottom, h, type: 'water', source: 'water', resisting, F: wp.E, z: wp.top + zRel, eStart: wp.eTop, eEnd: wp.eBottom, tStart: 0, hPressure: h });
  }

  // Passiv (PassiveErddruckBeitraege :972): Kohäsion, Rechteck, Dreieck – alle haltend
  for (const part of (ep.passive && ep.passive.parts) || []) {
    const h = part.h;
    if (!(h > 0)) continue;
    const Ec = finite(part.Ec) ? part.Ec : 0;
    if ((part.c || 0) > 0 && !(Ec > 0)) {
      errors.push({ code: 'wallCohesionMissing', params: { layer: part.nr, side: 'passive' } });
      continue;
    }
    const common = { ...base(part, 'passive'), source: 'gross', eStart: part.eTop, eEnd: part.eBottom, tStart: 0, hPressure: h, resisting: true };
    if (Ec > 0) add({ ...common, type: 'cohesion', F: Ec, z: part.top + h / 2, sigmaC: Ec / h });
    add({ ...common, type: 'rect', F: part.rect, z: part.top + h / 2 });
    add({ ...common, type: 'tri', F: part.tri, z: part.top + (h * 2) / 3 });
  }
  if (broken) errors.push({ code: 'wallEarthPressureInvalid', params: {} });
  return list;
}

const isActiveCohesion = (item) => item.type === 'cohesion' && item.side === 'active';

// Erdwiderstand: haltende Anteile ohne die Kohäsion hinter der Mauer
const isPassive = (item) => item.resisting && !isActiveCohesion(item);
// Angesetzter Anteil des Erdwiderstands in den charakteristischen Lasten (H_k, N′, Sohldruck) und beim Kippen: 0.7, aber höchstens so
// viel, dass H_k = Σ treibend − E_c − E_ph,k nicht unter 0 fällt. Der Erdwiderstand ist eine Reaktion: Vorn wirkt nicht mehr, als
// hinten schiebt (Entscheid 26.12.2026). Die Verteilung über die Höhe bleibt, alle Anteile zählen mit demselben Faktor.
// → { factor, limited, thrust = Σ treibend − E_c, EPass, used = E_ph,k = factor·E_ph, H = H_k }
// factors { gammaE, gammaQ, gammaW }: Grenze ist der Schub mit Lastfaktoren, thrust = H_d,dst = γ_E·(H_E − E_c) + γ_Q·E_aq + γ_W·E_w
// (Kohäsion wie beim Antrieb, drivingParts). Gebraucht, wenn der Erdwiderstand ungünstig wirkt: Unter den erhöhten Lasten ist auch
// die Reaktion grösser, und 0.7 (er baut sich erst mit der Bewegung auf) wäre nicht vorsichtig: E_ph,d = min(E_ph, H_d,dst).
// Dazu design = die Teile des Schubs für den Lösungsweg.
function passiveShare(list, factors = null) {
  const { EAct, ESurcharge, EWater, ECoh, EPass } = horizontalSums(list);
  const parts = factors ? drivingParts(EAct, ESurcharge, EWater, ECoh) : null;
  const thrust = parts ? parts.earthNet * factors.gammaE + parts.surchargeNet * factors.gammaQ + parts.water * factors.gammaW : EAct - ECoh;
  const gamma = parts ? 1 : WALL_GAMMA_E_INF;
  const full = gamma * EPass;
  const limited = EPass > 0 && full > Math.max(0, thrust) + 1e-9;
  const used = limited ? Math.max(0, thrust) : full;
  return {
    factor: limited ? used / EPass : gamma, limited, thrust, EPass, used, H: limited ? Math.min(0, thrust) : thrust - used,
    ...(parts ? { design: { total: EAct, earth: parts.earth, coh: ECoh, surcharge: ESurcharge, surchargeNet: parts.surchargeNet, water: EWater } } : {}),
  };
}

// Senkrechter Anteil des Erd- und Wasserdrucks hinter der Mauer je Druckanteil (Entscheid 28.12.2026): V_i = E_h,i · tan θ_i, nach
// unten positiv, mit θ_i = δ_i − α (Mindesterddruck: δ_i = δ/φ · 40°, Wasser: δ = 0) wie im Kräfteparallelogramm. Die Kohäsion mindert
// die Kraft ihrer Schicht und hat das andere Vorzeichen. x_i: Angriffspunkt; wirkt der Druck auf den Wandrücken, liegt die
// Rückseite unter OK Fundament am Fersenende (xAt). Jede Teilkraft wird dort geteilt, sonst hinge das Moment an der Einteilung in
// Schichten. soil, coh, q, w: Summen je Gruppe [V, V·x] (Boden, Kohäsion, Auflast, Wasser) für die Lastfaktoren.
// lift: E_av = Σ V_i < 0, der Druck hebt die Mauer an. null ohne senkrechten Anteil.
function verticalOf(ep, list, at) {
  const poly = ep && ep.polygon ? ep.polygon.active : null;
  if (!poly || !finite(poly.alpha)) return null;
  const tanA = Math.tan(poly.alpha * RAD);
  const parts = (ep.active && ep.active.parts) || [];
  const items = [];
  const groups = { soil: [0, 0], coh: [0, 0], q: [0, 0], w: [0, 0] };
  list.forEach((p, index) => {
    if (p.side !== 'active' && !(p.side === 'water' && !p.resisting)) return;
    let theta = -poly.alpha;
    if (p.side === 'active') {
      const part = parts.find((o) => (o.nr ?? 0) === p.nr && (o.piece ?? 0) === p.piece && Math.abs(o.top - p.top) < 1e-9);
      theta = (poly.deltaRatio || 0) * (p.source === 'min' ? MIN_PHI : part ? part.phi : poly.phiMean) - poly.alpha;
    }
    const V = (p.type === 'cohesion' ? -1 : 1) * Math.abs(p.F) * Math.tan(theta * RAD);
    let x = p.x;
    const h = p.hPressure;
    const z0 = p.top + (p.tStart || 0);
    if (!at.heel && z0 < at.joint - 1e-9 && z0 + h > at.joint + 1e-9) {
      // Druck a + b·t über die Höhe h (t = 0 bis 1), geteilt bei t = k: oben der Schwerpunkt am Wandrücken, unten das Fersenende
      const [a, b] = p.type === 'tri' ? [0, 1] : p.type === 'water' ? [p.eStart, p.eEnd - p.eStart] : [1, 0];
      const k = (at.joint - z0) / h;
      const all = a + b / 2;
      const upper = a * k + (b * k * k) / 2;
      const first = (a * k * k) / 2 + (b * k * k * k) / 3;
      if (all > 0) x = (upper * (at.xJoint + (at.joint - z0) * tanA) - first * h * tanA + (all - upper) * at.xHeel) / all;
    }
    const group = p.type === 'cohesion' ? 'coh' : p.type === 'surcharge' ? 'q' : p.side === 'water' ? 'w' : 'soil';
    groups[group][0] += V;
    groups[group][1] += V * x;
    items.push({ pressure: index, nr: p.nr, piece: p.piece, type: p.type, side: p.side, group, F: (p.type === 'cohesion' ? -1 : 1) * Math.abs(p.F), theta, V, x });
  });
  const V = items.reduce((s, item) => s + item.V, 0);
  const M = items.reduce((s, item) => s + item.V * item.x, 0);
  if (!items.some((item) => Math.abs(item.V) > FORCE_MIN)) return null;
  return { items, ...groups, V, M, x: Math.abs(V) > FORCE_MIN ? M / V : null, lift: V < -FORCE_MIN };
}

// Bemessungswert des anhebenden Anteils: soil, coh, q, w je Gruppe als Kraft nach oben oder als kippendes Moment. Jeder Anteil
// bekommt den Faktor seiner waagrechten Kraft – dieselbe Einwirkung, derselbe Faktor. Ist die Kohäsion grösser als der Anteil aus dem
// Bodengewicht, mindert ihr Rest den Anteil der Auflast, wie in drivingParts. Bleibt nichts Ungünstiges übrig, ist design = 0.
function liftDesign({ soil, coh, q, w }, { gammaE, gammaQ, gammaW }) {
  const rest = soil >= 0 && q >= 0 ? Math.min(0, soil + coh) : 0; // Rest der Kohäsion, der auf die Auflast übergeht (≤ 0)
  const earth = soil + coh - rest;
  const surcharge = q + rest;
  const raw = gammaE * earth + gammaQ * surcharge + gammaW * w;
  return { soil, coh, q, w, earth, surcharge, rest, sum: soil + coh + q + w, gammaE, gammaQ, gammaW, raw, design: Math.max(0, raw) };
}

// Waagrechte Kräfte einer Gleitfuge: alle treibenden Anteile, davon Auflast und Wasser, Erdwiderstand, Kohäsion
function horizontalSums(list) {
  const sum = (test) => list.reduce((s, item) => s + (test(item) ? Math.abs(item.F) : 0), 0);
  return {
    EAct: sum((item) => !item.resisting), ESurcharge: sum((item) => !item.resisting && item.type === 'surcharge'),
    EWater: sum((item) => !item.resisting && item.side === 'water'), EPass: sum(isPassive), ECoh: sum(isActiveCohesion),
  };
}

// Moment eines haltenden Druckanteils um die Kippachse, geteilt an der Höhe der Achse: above ≥ 0 (Hebel positiv, hält),
// below ≤ 0 (unter der Achse, kippt); above + below = item.M. Verlauf über die Höhe h ab z_s = top + tStart: Rechteck
// und Kohäsion gleichmässig, Dreieck linear ab 0, Wasser als Trapez. Moment des Stücks [0, s]:
// G(s) = ∫ (a + b·t)·(L_oben − t) dt mit L_oben = Hebel am oberen Rand, skaliert auf die Kraft F.
function passiveMomentSplit(item) {
  const whole = item.M >= 0 ? { above: item.M, below: 0 } : { above: 0, below: item.M };
  const h = item.hPressure > 0 ? item.hPressure : item.h;
  if (!(h > 0) || !finite(item.lever) || !finite(item.z)) return whole;
  let a = null;
  let b = null;
  if (item.type === 'rect' || item.type === 'cohesion') [a, b] = [1, 0];
  else if (item.type === 'tri') [a, b] = [0, 1];
  else if (item.type === 'water') {
    const eT = Math.max(0, item.eStart || 0);
    [a, b] = [eT, (Math.max(0, item.eEnd || 0) - eT) / h];
  }
  const Fshape = a === null ? 0 : a * h + (b * h * h) / 2;
  if (!(Fshape > 0)) return whole;
  const zs = item.top + (item.tStart || 0);
  const Ltop = item.lever + (item.z - zs);
  const G = (s) => a * Ltop * s + ((b * Ltop - a) * s * s) / 2 - (b * s * s * s) / 3;
  const sAxis = Math.min(h, Math.max(0, Ltop));
  const k = ((item.resisting ? 1 : -1) * item.F) / Fshape;
  return { above: k * G(sAxis), below: k * (G(h) - G(sAxis)) };
}

// ---------- Bodenprofil für Sohlschicht und Setzung ----------

// Aktive Schichten ab OK Gelände gestapelt; mit „unterste Schicht fortsetzen“ reicht die letzte bis `bottom`
function activeProfile(model, bottom) {
  const layers = activeLayers(model);
  const out = [];
  let top = 0;
  layers.forEach((layer, index) => {
    const h = Math.max(0, finite(layer.h) ? layer.h : 0);
    let low = top + h;
    if (index === layers.length - 1 && model.continueLast && bottom > low) low = bottom;
    out.push({ layerId: layer.id, nr: index + 1, top, bottom: low, h: low - top, phi: layer.phi, c: layer.c || 0, ME: layer.ME, gamma: layer.gamma });
    top += h;
  });
  return out;
}

// SohlSchichtIndex (:1287): Schicht an der Fundamentunterkante; an einer inneren Grenze die untere,
// auf der Unterkante der letzten Schicht noch die letzte
function soleLayerIndex(profile, depth) {
  const t = Math.max(0, depth);
  let cumulated = 0;
  for (let i = 0; i < profile.length; i++) {
    const h = Math.max(0, profile[i].h);
    const top = Math.max(cumulated, Math.max(0, profile[i].top));
    const bottom = top + h;
    const inside = t >= top - 1e-9 && t < bottom - 1e-9;
    const onLast = i === profile.length - 1 && h > 1e-9 && t >= top - 1e-9 && t <= bottom + 1e-9;
    if (inside || onLast) return i;
    cumulated = Math.max(cumulated + h, bottom);
  }
  return -1;
}

// ---------- Sohlwasserdruck U (Entscheid 08.12.2026, Variante c) ----------

// ∫ max(0, a + k·x) dx und ∫ max(0, a + k·x)·x dx über [xa, xb]
function clippedLinear(a, k, xa, xb) {
  let p = xa;
  let q = xb;
  if (Math.abs(k) <= 1e-12) {
    if (!(a > 0)) return { F: 0, Fx: 0, from: null, to: null };
  } else {
    const x0 = -a / k;
    if (k > 0) p = Math.max(xa, x0);
    else q = Math.min(xb, x0);
  }
  if (!(q > p + 1e-12)) return { F: 0, Fx: 0, from: null, to: null };
  const F = a * (q - p) + (k * (q * q - p * p)) / 2;
  const Fx = (a * (q * q - p * p)) / 2 + (k * (q * q * q - p * p * p)) / 3;
  return { F, Fx, from: p, to: q };
}

// Wasserdruck auf die Sohle: hydrostatisch, senkrecht auf die Sohle, linear zwischen der Spornspitze (Tiefe unter dem
// Wasserspiegel vorne, z_v = max(GWS, H) wie beim Netto-Wasserdruck: vor der Mauer steht das Wasser höchstens bis zum
// Gelände) und der Ferse (Tiefe unter dem GWS hinten); wo der Verlauf negativ würde, 0. Unter der Schubnocke liegt die
// Unterkante um t_N tiefer: dort u + γ_w·t_N (Auftrieb der Nocke); die Seitenflächen der Nocke heben sich auf (bei
// Strömung bleibt ein kleiner waagrechter Rest, vernachlässigt). Ergebnis in m (x ab der Spornspitze, s entlang der
// Sohle) oder null, wenn kein Wasser an die Sohle reicht.
function upliftOf(g, D, model) {
  const gws = finite(model.gws) ? model.gws : null;
  const b = g.xR / 100;
  if (gws === null || !finite(D) || !(b > 0)) return null;
  const tanS = g.tanS;
  const cosS = 1 / Math.sqrt(1 + tanS * tanS);
  const drop = g.drop / 100;
  const zFront = finite(model.H) ? Math.max(gws, model.H) : gws;
  const uToe = GAMMA_W * (D - zFront);
  const uHeel = GAMMA_W * (D + drop - gws);
  const k = (uHeel - uToe) / b;
  const sole = clippedLinear(uToe, k, 0, b);
  let key = null;
  if (g.key) {
    const x1 = g.key.x1 / 100;
    const x2 = g.key.x2 / 100;
    const t = g.key.t / 100;
    const deep = clippedLinear(uToe + GAMMA_W * t, k, x1, x2);
    const flat = clippedLinear(uToe, k, x1, x2);
    const Fv = deep.F - flat.F;
    if (Fv > FORCE_MIN) {
      const x = (deep.Fx - flat.Fx) / Fv;
      // ganz im Wasser: Zuschlag γ_w·t_N über die ganze Breite der Nocke
      const full = uToe + k * x1 >= -1e-9;
      key = { x1, x2, t, extra: GAMMA_W * t, full, Fv, U: Fv / cosS, x, s: x / cosS };
    }
  }
  const Fv = sole.F + (key ? key.Fv : 0);
  if (!(Fv > FORCE_MIN)) return null;
  const x = (sole.Fx + (key ? key.Fv * key.x : 0)) / Fv;
  const soleOut = sole.F > FORCE_MIN
    ? { U: sole.F / cosS, x: sole.Fx / sole.F, s: sole.Fx / sole.F / cosS, from: sole.from, to: sole.to, uFrom: uToe + k * sole.from, uTo: uToe + k * sole.to }
    : null;
  const point = (xx) => ({ x: clean(xx), y: clean(-xx * tanS), u: Math.max(0, uToe + k * xx) });
  const points = soleOut ? [point(soleOut.from), point(soleOut.to)] : [];
  return {
    gws, zFront, gammaW: GAMMA_W, uToe, uHeel, b, bSlope: b / cosS, soleAngle: g.soleAngle, cos: cosS,
    sole: soleOut, key, points,
    U: Fv / cosS, Uv: Fv, Uh: Fv * tanS, x, s: x / cosS, y: clean(-x * tanS),
  };
}

// Erddruck ohne die Auflast q (Sohldruck ohne veränderliche Auflast): σ_v beginnt mit 0 statt q, Kohäsion und Mindesterddruck
// wie mit q je Tiefe (earth-pressure.js); wo beide gleich gross sind, liegt ohne q tiefer. Wasser und Erdwiderstand bleiben.
function withoutSurcharge(ep) {
  const q = finite(ep.q) ? ep.q : 0;
  if (!(q > 0) || !ep.active || !Array.isArray(ep.active.parts)) return { ...ep, q: 0 };
  return { ...ep, q: 0, active: activeWithoutLoad(ep.active, q) };
}

// Erdwiderstand bis zur Tiefe depth (tiefere Gleitfuge: nur bis zur Spornspitze): je Teil Rechteck + Dreieck +
// Kohäsion wie in pressureContributions, mit den linearen Ordinaten bis depth abgeschnitten
function passiveToDepth(ep, depth) {
  let E = 0;
  for (const part of (ep.passive && ep.passive.parts) || []) {
    const h = part.h;
    if (!(h > 0)) continue;
    const d = Math.max(0, Math.min(h, depth - part.top));
    if (!(d > 0)) continue;
    const sigmaC = (part.c || 0) > 0 && finite(part.Ec) && part.Ec > 0 ? part.Ec / h : 0;
    const pTop = part.eTop + sigmaC;
    const pBottom = part.eBottom + sigmaC;
    E += pTop * d + ((pBottom - pTop) * d * d) / (2 * h);
  }
  return E;
}

// ---------- Nachweise (Kippsicherheitswerte :1711, Gleitsicherheitswerte :1686) ----------

// Treibende Anteile: Erddruck aus dem Boden (× γ_E), aus der Auflast (× γ_Q bzw. γ_G) und Wasser (× γ_W). Die
// Kohäsion mindert zuerst den Bodenanteil, ein Rest den Anteil der Auflast (beide stammen aus derselben Druckfigur);
// das Wasser mindert sie nie. Mit surcharge = water = 0 gilt wie bisher γ_E · max(0, treibend − Kohäsion). Ein negatives
// Kohäsionsmoment (Kohäsion unter der Kippachse) vergrössert den Bodenanteil; dieser behält dann sein Vorzeichen: Dreht der
// Erddruck die Mauer im Ganzen zurück, gibt erst die Differenz max(0, Boden − Kohäsion) ein kippendes Moment.
function drivingParts(total, surcharge, water, cohesion) {
  const s = Math.max(0, surcharge || 0);
  const w = Math.max(0, water || 0);
  const c = cohesion || 0;
  const raw = total - s - w;
  const earth = c < 0 ? raw : Math.max(0, raw);
  return { earth, surcharge: s, water: w, earthNet: Math.max(0, earth - c), surchargeNet: c < 0 ? s : Math.max(0, s - Math.max(0, c - earth)) };
}

export function wallTippingValues({
  stabRaw, passiveRaw, driveRaw, cohesionRaw = 0, surchargeRaw = 0, waterRaw = 0,
  gammaStab = 0.9, gammaPassive = WALL_GAMMA_PASSIVE, gammaE = 1.35, gammaQ = WALL_GAMMA_Q, gammaW = WALL_GAMMA_WATER_TIPPING, liftMoment = 0,
}) {
  const MstabDesign = stabRaw * gammaStab + passiveRaw * gammaPassive;
  const d = drivingParts(driveRaw, surchargeRaw, waterRaw, cohesionRaw);
  const driveNetRaw = d.earthNet + d.surchargeNet + d.water;
  // liftMoment: Moment des anhebenden Anteils E_av, schon mit seinen Lastfaktoren (Entscheid 28.12.2026)
  const MdriveDesign = d.earthNet * gammaE + d.surchargeNet * gammaQ + d.water * gammaW + liftMoment;
  const noDrive = MdriveDesign <= 0;
  // M_stb,d < 0 (tiefe Schubnocke, kleine Mauer: der Erdwiderstand unter der Kippachse überwiegt): F_K = 0 statt einer
  // negativen Sicherheit (Prüfrunde 26-12, A32R1); noStab für den Lösungsweg
  const noStab = !noDrive && MstabDesign <= 0;
  const S = noDrive ? WALL_NO_DRIVE : noStab ? 0 : MstabDesign / MdriveDesign;
  return {
    noStab, MstabDesign, earthRaw: d.earth, earthNetRaw: d.earthNet, surchargeNetRaw: d.surchargeNet, waterNetRaw: d.water,
    driveNetRaw, MdriveDesign, noDrive, S, numerator: MstabDesign, denominator: MdriveDesign,
  };
}

// Eigenlast mit dem Lastfaktor γ_G (Entscheid Prüfrunde 26-12): N_d = γ_G·N (N = alle Gewichte: Beton, Boden, ständige
// Auflast G_q). R_d = Σ(V_k·γ_F)·tan φ/γ_φ – jede Vertikalkraft mit ihrem eigenen Faktor; γ_G wirkt darum nicht auf U.
// soleAngle α_s > 0 (geneigte Sohle, Ferse tiefer): Die Kräfte werden normal und parallel zur Sohle zerlegt. V = N
// (lotrecht), H_d = γ_E·E + γ_Q·E_q + γ_W·E_w − γ_E,inf·E_p (waagrecht, wie der Nenner ohne Neigung), H charakteristisch
// (Entscheid 08.12.2026: der Lastfaktor erhöht nur die treibende Kraft T_d, nicht die Normalkraft):
//   N′ = N_d·cos α_s + H·sin α_s − γ_U·U,  T_d = H_d·cos α_s − N_d·sin α_s,  R_d = N′·tan φ/γ_φ (+ c/γ_c·b_c),
//   F_G = R_d / T_d.
// H: charakteristische Horizontalkraft (Σ treibend − Σ haltend wie beim Sohldruck, E_ph mit γ_E,inf = 0.7, nicht unter 0); fehlt
// sie, gilt max(0, E_netto − γ_E,inf·E_p). U: Sohlwasserdruck senkrecht zur Sohle, als ungünstige Einwirkung × γ_U (1.20); er mindert
// N′, T bleibt (U hat keinen Anteil entlang der Sohle). Ohne Neigung und ohne U ist N′ = N_d und T_d = H_d – F_G ist
// dann derselbe wie mit dem früheren Faktor 0.8 auf N·tan φ.
// buoyancy: Auftrieb des Bodens zwischen Sohle und Fuge (nur waagrechte Fuge, Entscheid 26.12.2026): N_d = γ_G·N − γ_U·Auftrieb.
// lift: Bemessungswert E_av,d eines Erddrucks, der die Mauer anhebt (Entscheid 28.12.2026); er wird von N_d bzw. V_d abgezogen
// (Nred), in der schiefen Fuge also in N′ und in T_d.
export function wallSlidingValues({
  N, EAct, EPass, phi, cDotL, ECoh = 0, ESurcharge = 0, EWater = 0, gammaG = WALL_GAMMA_G_SLIDING,
  gammaE = 1.35, gammaEInf = WALL_GAMMA_E_INF, gammaPhi = 1.2, gammaQ = WALL_GAMMA_Q, gammaW = WALL_GAMMA_WATER_SLIDING,
  soleAngle = 0, H = null, U = 0, gammaU = WALL_GAMMA_UPLIFT_SLIDING, buoyancy = 0, lift = 0,
}) {
  const tanPhi = Math.tan(phi * RAD);
  const Rcohesion = cDotL > 0 ? cDotL : 0;
  const d = drivingParts(EAct, ESurcharge, EWater, ECoh);
  const EActNet = d.earthNet + d.surchargeNet + d.water;
  const Hd = gammaE * d.earthNet + gammaQ * d.surchargeNet + gammaW * d.water - gammaEInf * EPass;
  const Hk = finite(H) ? H : Math.max(0, EActNet - gammaEInf * EPass);
  const inclined = finite(soleAngle) && soleAngle > 0;
  const cosS = inclined ? Math.cos(soleAngle * RAD) : 1;
  const sinS = inclined ? Math.sin(soleAngle * RAD) : 0;
  const Uk = finite(U) && U > 0 ? U : 0;
  const Ud = gammaU * Uk;
  const Nd = gammaG * N - gammaU * buoyancy;
  const Nred = Nd - lift;
  const Nnormal = inclined ? Math.max(0, Nred * cosS + Hk * sinS - Ud) : Uk > 0 || buoyancy > 0 || lift > 0 ? Math.max(0, Nred - Ud) : Nd;
  const Td = inclined ? Hd * cosS - Nred * sinS : Hd;
  const Rfriction = Nnormal * (tanPhi / gammaPhi);
  const numerator = Rfriction + Rcohesion;
  const denominator = Td;
  const trivial = denominator <= 0;
  return {
    tanPhi, Rfriction, Rcohesion, numerator, EEarth: d.earth, EEarthNet: d.earthNet, ESurchargeNet: d.surchargeNet, EWaterNet: d.water,
    EActNet, denominator, trivial, F: trivial ? WALL_NO_DRIVE : numerator / denominator,
    inclined, soleAngle: inclined ? soleAngle : 0, Hd, Hk, gammaG, Nd, Nnormal, Td, U: Uk, gammaU, Ud, ...(lift > 0 ? { Nred } : {}),
  };
}

// Tiefere Gleitfuge unter der Schubnocke (Entscheid 08.12.2026): Ebene von der Spornspitze S zur Unterkante der Nocke
// an ihrer Vorderseite K (x = a_N, Tiefe t_N unter der Sohle, mit geneigter Sohle + a_N·tan α_s), Boden auf Boden.
// ψ = arctan((a_N·tan α_s + t_N)/a_N); V mit dem Bodenkeil S–K–Sohle; Erdwiderstand nur bis zur Spornspitze (× 0.7);
// U wie in der Sohle (senkrecht zur Sohle), zerlegt auf die Fuge (Winkel ψ − α_s), × γ_U; V (Mauer, Boden darüber und
// Bodenkeil, alles Eigenlast mit dem vollen γ) mit γ_G wie in der Sohle (Entscheid Prüfrunde 26-12), der Auftrieb des Keils
// (buoyancy = γ_w·A_w) als Wasserdruck mit γ_U (Entscheid 26.12.2026): V_d = γ_G·V − γ_U·Auftrieb:
//   N′ = V_d·cos ψ + H·sin ψ − γ_U·U·cos(ψ − α_s),  T_d = H_d·cos ψ − V_d·sin ψ + γ_U·U·sin(ψ − α_s),
//   R_d = N′·tan φ/γ_φ (+ c·l_c/γ_c),  F = R_d / T_d (T_d ≤ 0: ∞).
// lc: Länge der Fuge unter der gedrückten Sohle (Entscheid 26.12.2026), ohne Angabe die ganze Länge l.
// lift: E_av,d wie in der Sohle; er wird von V_d abgezogen (Vred).
export function wallDeepSlidingValues({
  V, H, Hd, psi, l, phi, c = 0, cohesionUsed = false, gammaPhi = 1.2, gammaC = 1.5, U = 0, gammaU = WALL_GAMMA_UPLIFT_SLIDING, soleAngle = 0,
  gammaG = WALL_GAMMA_G_SLIDING, buoyancy = 0, lc = l, lift = 0,
}) {
  const p = psi * RAD;
  const rel = (psi - (finite(soleAngle) ? soleAngle : 0)) * RAD;
  const Uk = finite(U) && U > 0 ? U : 0;
  const Ud = gammaU * Uk;
  const Vd = gammaG * V - gammaU * buoyancy;
  const Vred = Vd - lift;
  const N = Math.max(0, Vred * Math.cos(p) + H * Math.sin(p) - Ud * Math.cos(rel));
  const Td = Hd * Math.cos(p) - Vred * Math.sin(p) + Ud * Math.sin(rel);
  const tanPhi = Math.tan(phi * RAD);
  const Rfriction = WALL_DEEP_FRICTION_FACTOR * N * (tanPhi / gammaPhi);
  const Rcohesion = cohesionUsed && c > 0 && gammaC > 0 ? (c * lc) / gammaC : 0;
  const Rd = Rfriction + Rcohesion;
  const trivial = Td <= 0;
  return { gammaG, Vd, N, Td, tanPhi, Rfriction, Rcohesion, Rd, trivial, F: trivial ? WALL_NO_DRIVE : Rd / Td, U: Uk, Ud, gammaU, buoyancy, ...(lift > 0 ? { Vred } : {}) };
}

// Boden zwischen der Sohle und der waagrechten Fuge in der Tiefe dz unter der Spornspitze, ohne die Nocke: Erdkörper vor
// ihr, unter ihr (geneigte Sohle) und hinter ihr – ohne Nocke ein Keil unter der ganzen Sohle –, je Schicht und getrennt am
// Wasserspiegel (linear zwischen z_v vorn und dem GWS hinten, wie beim Sohlwasserdruck). G mit dem vollen γ; Awet die Fläche unter
// dem Wasserspiegel, buoyancy = γ_w·Awet ihr Auftrieb: Zusammen mit U in der Sohle ist das der Wasserdruck auf die Fuge.
// cuts: Stellen x, an denen eine Schichtgrenze oder der Wasserspiegel die geneigte Sohle (under: die Unterseite der Nocke)
// schneidet, für die Teilbreiten im Lösungsweg. Der Wasserspiegel teilt den Boden nur, wenn er waagrecht ist: Liegt das Gelände
// vorn tiefer als der GWS, reicht das Wasser auch vorn bis über die Sohle.
function blockBelowSole(g, model, D, dz, profile) {
  const low = dz * 100;
  const { x1, x2, t } = g.key || { x1: 0, x2: 0, t: 0 };
  const sole = (x) => x * g.tanS;
  const piece = (place, xl, xr, extra) => ({ place, xl, xr, extra, poly: [P(xl, sole(xl) + extra), P(xr, sole(xr) + extra), P(xr, low), P(xl, low)] });
  const pieces = [piece('front', 0, x1, 0), piece('under', x1, x2, t), piece('rear', x2, g.xR, 0)].filter((p) => p.poly[1].x - p.poly[0].x > 1e-6);
  const cut = (poly, clip) => (poly.length ? normalize(clipPolygon(poly, clip)) : []);
  const [xa, xb] = [-1, g.xR + 1];
  // Wasserspiegel als Tiefe unter der Spornspitze [cm]
  const zFront = finite(model.gws) && finite(model.H) ? Math.max(model.gws, model.H) : model.gws;
  const level = (x) => (zFront + (model.gws - zFront) * (x / g.xR) - D) * 100;
  const wetHalf = finite(model.gws) ? [P(xa, level(xa)), P(xb, level(xb)), P(xb, Math.max(low, level(xb)) + 1), P(xa, Math.max(low, level(xa)) + 1)] : null;
  const dryHalf = wetHalf ? [P(xa, Math.min(0, level(xa)) - 1), P(xb, Math.min(0, level(xb)) - 1), P(xb, level(xb)), P(xa, level(xa))] : null;
  const faces = [];
  for (const { place, poly } of pieces) {
    for (const layer of profile) {
      const [top, bottom] = [Math.max(layer.top, D), Math.min(layer.bottom, D + dz)];
      if (!(bottom > top + 1e-9)) continue;
      const band = [P(xa, (top - D) * 100), P(xb, (top - D) * 100), P(xb, (bottom - D) * 100), P(xa, (bottom - D) * 100)];
      const part = cut(normalize(poly), band);
      const gamma = finite(layer.gamma) && layer.gamma > 0 ? layer.gamma : 0;
      for (const [wet, points] of wetHalf ? [[false, cut(part, dryHalf)], [true, cut(part, wetHalf)]] : [[false, part]]) {
        const { A } = points.length ? centroid(points) : { A: 0 };
        if (!(A > AREA_MIN_M2)) continue;
        faces.push({ place: g.key ? place : 'sole', layerId: layer.layerId, nr: layer.nr, wet, gamma, A, G: gamma * A, points: points.map((p) => ({ x: p.x / 100, y: -p.y / 100 })) });
      }
    }
  }
  const wetFaces = faces.filter((face) => face.wet);
  const cuts = [];
  const lines = profile.slice(0, -1).map((layer, i) => ({ kind: 'layer', nr: layer.nr, next: profile[i + 1].nr, z: layer.bottom }));
  if (finite(model.gws) && zFront - model.gws < 1e-9) lines.push({ kind: 'water', z: model.gws });
  for (const line of g.tanS > 0 ? lines : []) {
    const y = (line.z - D) * 100;
    if (!(y > 1e-4 && y < low - 1e-4)) continue;
    for (const { place, xl, xr, extra } of pieces) {
      const x = (y - extra) / g.tanS;
      if (x > xl + 1e-4 && x < xr - 1e-4 && !cuts.some((cut) => Math.abs(cut.x - x / 100) < 1e-6)) cuts.push({ ...line, x: x / 100, under: Boolean(g.key) && place === 'under' });
    }
  }
  return {
    A: faces.reduce((sum, face) => sum + face.A, 0), G: faces.reduce((sum, face) => sum + face.G, 0), faces, cuts,
    Awet: wetFaces.reduce((sum, face) => sum + face.A, 0), buoyancy: wetFaces.reduce((sum, face) => sum + Math.min(face.gamma, GAMMA_W) * face.A, 0),
  };
}

// Grenze zweier Schichten auf der Höhe der waagrechten Fuge (auf 1 mm): [obere, untere], wenn φ oder c verschieden sind, sonst null
function layersAtJoint(profile, depth) {
  const i = profile.findIndex((layer, n) => n < profile.length - 1 && layer.h > 0 && profile[n + 1].h > 0 && Math.abs(layer.bottom - depth) <= 1e-3);
  if (i < 0) return null;
  const [upper, lower] = [profile[i], profile[i + 1]];
  return upper.phi !== lower.phi || Math.max(0, upper.c || 0) !== Math.max(0, lower.c || 0) ? [upper, lower] : null;
}

// Setzung (SetzeSetzungsResultat :1202): s = p·B·J_s / (1000·M_E,m), M_E,m harmonisch über die Einflusstiefe.
// profile: [{ layerId, nr, top, bottom, ME }] ab OK Gelände; base: Tiefe der Fundamentunterkante [m].
export function wallSettlementFromProfile({ profile, base, influenceDepth, Js, pressure, width }) {
  const target = base + influenceDepth;
  const layers = [];
  const missing = [];
  let hSum = 0;
  let compliance = 0;
  for (const layer of profile) {
    const hEff = Math.max(0, Math.min(layer.bottom, target) - Math.max(layer.top, base));
    if (!(hEff > 0)) continue;
    if (!(layer.ME > 0)) {
      missing.push(layer.nr);
      continue;
    }
    hSum += hEff;
    compliance += hEff / layer.ME;
    layers.push({ layerId: layer.layerId, nr: layer.nr, top: Math.max(layer.top, base), bottom: Math.min(layer.bottom, target), h: hEff, ME: layer.ME, ratio: hEff / layer.ME });
  }
  if (missing.length) return { valid: false, reason: 'ME', missing };
  if (hSum + 0.000001 < influenceDepth || compliance <= 0) return { valid: false, reason: 'profile', depth: target };
  const MEm = hSum / compliance;
  if (!(width > 0) || !(pressure > 0) || !(MEm > 0)) return { valid: false, reason: 'pressure' };
  const s = (pressure * width * Js) / (1000 * MEm);
  return { valid: true, influenceDepth, Js, base, target, layers, hSum, compliance, MEm, B: width, p: pressure, s, sCm: s * 100 };
}

// ---------- Hauptfunktion ----------

const bodyOut = (name, poly, c, xAxisCm) => {
  const G = c.A * WALL_GAMMA_CONCRETE;
  const lever = (c.xs - xAxisCm) / 100;
  return { name, points: poly ? polyM(poly) : null, A: c.A, xs: c.xs / 100, ys: c.ys / 100, G, lever, M: G * lever };
};

// Gleiche Warnungen (z. B. je GWS-Teil derselben Schicht) nur einmal; ok = keine Fehler
function finish(result) {
  const seen = new Set();
  const unique = result.warnings.filter((item) => {
    const key = `${item.code}|${JSON.stringify(item.params || {})}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  result.warnings.splice(0, result.warnings.length, ...unique);
  result.ok = result.errors.length === 0;
  return result;
}

export function computeWall(model, ep, options = {}) {
  const errors = [];
  const warnings = [];
  const result = {
    ok: false, errors, warnings,
    input: null, geometry: null, bodies: null, earthLoads: null, surcharge: null, axis: null,
    pressures: [], moments: null, tipping: null, sliding: null, soilPressure: null, settlement: null, uplift: null, vertical: null, soilPressureEav: null,
  };
  if (!model || typeof model !== 'object' || !model.wall || typeof model.wall !== 'object') {
    errors.push({ code: 'wallNoGeometry', params: {} });
    return finish(result);
  }
  if (!validate(model, errors)) return finish(result);

  const w = model.wall;
  const g = buildGeometry(w, model.alpha);
  const b = g.xR / 100;
  const D = wallBaseDepth(model);
  const T = wallEmbedment(model);
  const plane = wallPressurePlane(model);

  result.input = {
    H: model.H, q: model.q, qCategory: model.qCategory, gws: model.gws, alpha: model.alpha, beta: model.beta, betaP: model.betaP,
    wall: { ...w }, D, T, minPressure: options.minPressure !== false,
  };
  // Ebene des Erddrucks: lotrecht durch das Fersenende (y ab der Sohle, top = Oberkante der Ebene)
  result.pressurePlane = plane ? { ...plane, base: 0, topY: D + plane.raise, matches: true } : null;

  // Kippachse
  const axisKey = wallAxisWithFallback(w, w.axis);
  if (axisKey !== w.axis) warnings.push({ code: 'wallAxisFallback', params: { from: w.axis, to: axisKey } });
  const xAxisCm = axisXcm(w, axisKey);
  // geneigte Sohle: die Achse liegt auf der Sohle, um x_K · tan α_s tiefer als die Spornspitze
  const axisDrop = g.tanS > 0 ? (xAxisCm * g.tanS) / 100 : 0;
  result.axis = { key: axisKey, requested: w.axis, fallback: axisKey !== w.axis, x: xAxisCm / 100, y: clean(-axisDrop) };
  // Kippen um die hintere Fundamentkante (Entscheid 08.12.2026: bleibt wählbar, mit Hinweis am Feld)
  if (axisKey === 'heelR') warnings.push({ code: 'wallAxisHeel', field: 'wall.axis', params: {} });

  // Geometrie in m (y nach oben, Ursprung links unten an der Sohle)
  const ySole = finite(model.H) ? D - model.H : null; // Gelände der passiven Seite als y
  result.geometry = {
    b, D, T, H: model.H,
    bL: w.bL / 100, bW: w.bW / 100, bWtop: w.bWtop / 100, bR: w.bR / 100,
    hFL: w.hFL / 100, hFM: w.hFM / 100, hFR: w.hFR / 100, hW: w.hW / 100, crown: g.crown / 100, alpha: model.alpha,
    x: { toeL: 0, wallL: g.xML / 100, wallR: g.xMR / 100, heelR: b },
    y: { base: 0, footingTop: w.hFM / 100, terrain: D, passiveSurface: ySole, wallTop: (w.hFM + g.hTotal) / 100 },
    footing: polyM(g.footing),
    wall: polyM(g.wall),
    wallTop: { left: toM(g.topL), right: toM(g.topR) },
    terrainAtWall: { left: toM(g.terrainL), right: toM(g.terrainR) },
    rectangles: isTwoRectangles(w, model.alpha),
    // neue Formen: schräge Krone, geneigte Sohle (b′ = Länge der Sohle, drop = Absenkung der Ferse), Schubnocke
    crownDrop: g.crownDrop / 100, soleAngle: g.soleAngle, drop: g.drop / 100,
    bSlope: g.soleAngle > 0 ? b / Math.cos(g.soleAngle * RAD) : b,
    sole: [toM(P(0, 0)), toM(P(g.xR, g.drop))],
    key: g.key ? { x: g.key.x1 / 100, b: (g.key.x2 - g.key.x1) / 100, t: g.key.t / 100, low: g.key.low / 100, points: polyM(g.key.poly) } : null,
    special: g.soleAngle > 0 || Boolean(g.key) || g.crownDrop !== 0,
  };
  // fallendes Gelände vor der Mauer: der Erdwiderstand beginnt am Gelände an der Spornspitze (wallPassiveTop)
  {
    const top = wallPassiveTop(model);
    const dh = finite(model.H) ? top - model.H : 0;
    result.geometry.passiveDrop = dh > 1e-9 ? { dh, x: dh / Math.tan(-(model.betaP || 0) * RAD), betaP: model.betaP, top } : null;
  }
  result.geometry.y.heelBase = clean(-g.drop / 100);
  result.geometry.y.keyBase = g.key ? clean(-g.key.low / 100) : null;
  result.geometry.y.wallTopFront = clean(-g.topL.y / 100);
  result.geometry.y.low = clean(-Math.max(g.drop, g.key ? Math.max(g.key.low, g.key.x2 * g.tanS + g.key.t) : 0) / 100);

  // Betonkörper (SchwerpunktWerte :1336, StuetzwandLastbeitrag :1071)
  const cF = centroid(g.footing);
  const cW = centroid(g.wall);
  const cK = g.key ? centroid(g.key.poly) : null; // Schubnocke: zählt zur Mauer
  const A = cK ? cF.A + cW.A + cK.A : cF.A + cW.A;
  const cT = cK
    ? { A, xs: A > 0 ? (cF.xs * cF.A + cW.xs * cW.A + cK.xs * cK.A) / A : 0, ys: A > 0 ? (cF.ys * cF.A + cW.ys * cW.A + cK.ys * cK.A) / A : 0 }
    : { A, xs: A > 0 ? (cF.xs * cF.A + cW.xs * cW.A) / A : 0, ys: A > 0 ? (cF.ys * cF.A + cW.ys * cW.A) / A : 0 };
  result.bodies = {
    gamma: WALL_GAMMA_CONCRETE,
    footing: bodyOut('footing', g.footing, cF, xAxisCm),
    wall: bodyOut('wall', g.wall, cW, xAxisCm),
    key: cK ? bodyOut('key', g.key.poly, cK, xAxisCm) : null,
    total: bodyOut('concrete', null, cT, xAxisCm),
  };

  // Mismatch T / H-Lage melden
  if (ep && finite(ep.T) && Math.abs(ep.T - T) > T_TOLERANCE) warnings.push({ code: 'wallEmbedmentMismatch', params: { value: ep.T, expected: T } });
  if (finite(model.H) && D < model.H - 1e-9) warnings.push({ code: 'wallBaseAboveSole', params: { depth: D, H: model.H } });

  if (!ep || typeof ep !== 'object' || !ep.active) {
    errors.push({ code: 'wallEarthPressureMissing', params: {} });
    return finish(result);
  }
  if (ep.ok === false) {
    errors.push({ code: 'wallEarthPressureInvalid', params: {} });
    return finish(result);
  }
  // Erddruck auf der richtigen Ebene? (computeEarthPressure(model, wallEarthPressureOptions(model)); sonst nur ein
  // Hinweis, gerechnet wird mit dem gelieferten Erddruck)
  if (plane) {
    const given = ep.plane && finite(ep.plane.top) ? { top: ep.plane.top, alpha: finite(ep.plane.alpha) ? ep.plane.alpha : model.alpha } : { top: 0, alpha: model.alpha };
    if (Math.abs(given.top - plane.top) > T_TOLERANCE || Math.abs(given.alpha - plane.alpha) > 1e-6) {
      result.pressurePlane.matches = false;
      warnings.push({ code: 'wallPlaneMismatch', params: { value: -given.top, expected: plane.raise } });
    }
  }

  // Masse in mm statt cm: Das Fundament wird zehnmal zu breit, alle Nachweise gehen auf (Prüfrunde 19.12.2026). Die
  // Vorschläge der App gehen bis rund 3.2·D, eine Ferse in mm ergibt rund 6.6·D
  if (b > 4 * D) warnings.push({ code: 'wallBaseWide', params: { b, D } });
  // nur die Wand in mm (80 → 800): Das Fundament bleibt unter 4·D, aber die Wand ist dicker als hoch
  else if (w.bW / 100 > D) warnings.push({ code: 'wallStemWide', params: { bW: w.bW / 100, D } });

  // Sohlwasserdruck U (null, wenn kein Wasser an die Sohle reicht); mit U zählt der Boden unter dem GWS mit γ
  const uplift = upliftOf(g, D, model);
  // Erdlasten über Ferse und Sporn
  const loads = computeEarthLoads(g, model, ep, Boolean(uplift));
  const soilTotal = loads.total;
  const soilOut = (sum) => (sum ? { G: sum.G, xs: sum.xs / 100, ys: sum.ys / 100, lever: (sum.xs - xAxisCm) / 100, M: sum.G * ((sum.xs - xAxisCm) / 100) } : null);
  result.earthLoads = {
    terrainWedge: loads.wedge, betaActive: loads.betaActive, betaPassive: loads.betaPassive, heelPlane: Boolean(plane && plane.heel),
    regions: { active: polyM(loads.clipA), passive: polyM(loads.clipP) },
    passiveSurface: loads.ySurfaceP === null ? null : -loads.ySurfaceP / 100,
    faces: loads.faces.map((f) => ({
      side: f.side, index: f.index, layerId: f.layer.layerId, nr: f.layer.nr, piece: f.layer.piece, wet: f.layer.wet,
      gamma: f.layer.gamma, points: polyM(f.poly), A: f.A, xs: f.xs / 100, ys: f.ys / 100, G: f.G,
      lever: (f.xs - xAxisCm) / 100, M: f.G * ((f.xs - xAxisCm) / 100),
    })),
    active: soilOut(loads.active), passive: soilOut(loads.passive), total: soilOut(soilTotal),
  };

  // Auflast (SetzeAuflastUndSohle :1140, SetzeGueltigenAuflastWiderstandsanteil :1258) auf dem Geländestreifen über der
  // Ferse: vom Wandrücken auf Geländehöhe x_tR = b_L + b_W + h_W·tan α bis zum Fersenende, wie der Erdkörper darüber.
  // Abweichung vom Desktop (q·b_R): bei geneigter Wand ist der Streifen schmaler (α > 0) bzw. breiter (α < 0) als b_R
  // (Prüfrunde 5, O1: mit q·b_R lag die Mauer bei α > 0 und ständiger Auflast auf der unsicheren Seite).
  const q = model.q;
  const bR = w.bR / 100;
  const qFrom = Math.min(g.xR, g.terrainR.x); // auch links der Spornspitze (Wand stark zur Luftseite geneigt), wie der Erdkörper
  const qWidth = Math.max(0, g.xR - qFrom) / 100;
  const Gq = q * qWidth;
  const xq = (qFrom + g.xR) / 200;
  const leverQ = xq - xAxisCm / 100;
  const Mq = Gq * leverQ;
  const category = model.qCategory;
  const favourable = WALL_FAVOURABLE_CATEGORIES.includes(model.qCategory);
  const resistingQ = favourable && Mq > 0;
  // Faktor auf den Erddruck aus der Auflast: veränderlich γ_Q, ständig γ_G (Abweichung vom Desktop: dort γ_E)
  const gammaQ = favourable ? WALL_GAMMA_G_SURCHARGE : WALL_GAMMA_Q;
  result.surcharge = {
    q, category, favourable, width: qWidth, from: qFrom / 100, to: g.xR / 100, bR, tilted: Math.abs(qWidth - bR) > 1e-9,
    G: Gq, x: xq, lever: leverQ, M: Mq,
    resisting: resistingQ, driving: Mq < 0, Gresisting: resistingQ ? Gq : 0, Mresisting: resistingQ ? Mq : 0, gammaQ,
  };

  // Druckanteile; Lage x der Ebene: Fersenende bzw. Wandrücken (unter OK Fundament die Rückseite des Fundaments)
  const xAt = (lever) => {
    if (plane && plane.heel) return g.xR / 100;
    const yCm = -lever * 100;
    return lever * 100 >= w.hFM - 1e-9 ? wallEdgeXAtY(g, yCm, true) / 100 : g.xR / 100;
  };
  const pressures = pressureContributions(ep, D, options, errors, warnings, { q: ep.q, x: xAt, axisDrop });
  result.pressures = pressures;
  // Senkrechter Anteil E_av (Entscheide 28.12.2026): Hebt er die Mauer an, zählt er in jedem Nachweis, der damit schlechter wird. Drückt er
  // nach unten, bleibt er in den Nachweisen weggelassen; nur der Sohldruck wird zusätzlich mit ihm gerechnet
  const jointAt = { heel: Boolean(plane && plane.heel), joint: D - w.hFM / 100, xJoint: g.xMR / 100, xHeel: g.xR / 100 };
  const vertical = verticalOf(ep, pressures, jointAt);
  const upward = vertical && vertical.lift ? vertical : null;
  result.vertical = vertical;
  // Geneigte Sohle, Schubnocke: Druckanteile unter der Kippachse haben einen negativen Hebel. Sie bleiben in ihrer
  // Gruppe (treibend bzw. haltend) und zählen dort mit umgekehrtem Vorzeichen – dieselbe Einwirkung, derselbe Faktor.
  const signed = g.drop > 0 || Boolean(g.key);

  // Momententabelle (StuetzwandNachweisAusgabe :280-392): Stützwand, Erdschichten, Auflast, Druckanteile
  const weights = [{ kind: 'concrete', A: result.bodies.total.A, F: result.bodies.total.G, lever: result.bodies.total.lever, M: result.bodies.total.M }];
  if (soilTotal) weights.push({ kind: 'soil', A: 0, F: soilTotal.G, lever: (soilTotal.xs - xAxisCm) / 100, M: soilTotal.G * ((soilTotal.xs - xAxisCm) / 100) });
  const rows = [];
  for (const row of weights) rows.push({ ...row, use: row.M > 0 ? 'stab' : row.M < 0 ? 'drive' : 'none', down: row.M >= 0 });
  // Auflast vor der Kippachse (M_q < 0, z. B. Achse an der Ferse): treibend in der Gruppe Auflast, also × γ_Q (1.5)
  // bzw. × γ_G (1.35) bei G/GE wie der Erddruck aus der Auflast (Entscheid 08.12.2026; vorher × γ_E)
  if (Gq > 0 && Math.abs(leverQ) > 1e-9) {
    rows.push({ kind: 'surcharge', F: Gq, lever: leverQ, M: Mq, resisting: resistingQ, use: resistingQ ? 'stab' : Mq < 0 ? 'drive' : 'none', group: 'surcharge', down: Mq >= 0 });
  }
  pressures.forEach((item, index) => {
    let use = isActiveCohesion(item) && item.M > 0 ? 'cohesion' : item.M > 0 ? 'passive' : item.M < 0 ? 'drive' : 'none';
    if (signed && item.M !== 0) use = isActiveCohesion(item) ? 'cohesion' : item.resisting ? 'passive' : 'drive';
    // group: Faktor im Nachweis – Erddruck aus dem Boden (γ_E), aus der Auflast (γ_Q/γ_G), Wasser (γ_W)
    const group = item.type === 'surcharge' ? 'surcharge' : item.side === 'water' ? 'water' : 'earth';
    rows.push({ kind: 'pressure', pressure: index, side: item.side, type: item.type, nr: item.nr, piece: item.piece, F: item.F, lever: item.lever, M: item.M, use, group, down: item.M >= 0 });
  });
  // Sohlwasserdruck U: senkrecht zur Sohle, Hebel entlang der Sohle (x_U − x_K; geneigt x′_U − x′_K mit x′_K = x_K / cos α_s). Hinter der Achse
  // hebt er die Mauer an der Ferse an und kippt (× γ_W wie der Wasserdruck); vor der Achse (Achse an der Ferse) wird
  // seine günstige Wirkung nicht angesetzt.
  if (uplift) {
    const sK = xAxisCm / 100 / uplift.cos;
    const lever = uplift.s - sK;
    const M = -uplift.U * lever;
    uplift.axisS = sK;
    uplift.lever = lever;
    uplift.M = M;
    rows.push({ kind: 'uplift', F: uplift.U, lever, M, use: M < 0 ? 'drive' : 'none', group: 'water', down: false });
  }
  result.uplift = uplift;
  // Schubnocke (Entscheid Prüfrunde 26-12): Der Erdwiderstand, der beim Gleiten bis zur Nockenunterkante zählt, zählt
  // beim Kippen vorzeichenrichtig – der Teil über der Kippachse hält, der Teil darunter dreht die Mauer nach vorn.
  // ΣM_p bleibt dann ohne max(0, …) und geht × γ_passiv in die haltenden Momente ein (negativ: mindert sie). Ohne Nocke
  // (auch mit geneigter Sohle allein) gilt wie bisher max(0, Σ).
  // Auch ΣM_c behält sein Vorzeichen: Liegt die Kohäsion vor allem unter der Kippachse, nimmt sie dem dort zurückdrehenden
  // Erddruck etwas weg; das kippende Moment wird grösser (negatives ΣM_c). Der Erddruck selbst zählt dort ja auch ganz.
  const passiveSigned = Boolean(g.key);
  const sumUse = (key, group = null, keepSign = false) => {
    const list = rows.filter((row) => row.use === key && (!group || row.group === group));
    if (!signed) return list.reduce((s, row) => s + Math.abs(row.M), 0);
    const total = list.reduce((s, row) => s + (key === 'drive' ? -row.M : row.M), 0);
    return keepSign || key === 'cohesion' || (key === 'passive' && passiveSigned) ? total : Math.max(0, total);
  };
  const cohesionRaw = sumUse('cohesion');
  // driveRaw: alle treibenden Momente (mit Vorzeichen, wenn ΣM_c negativ ist); surchargeRaw und waterRaw sind darin enthalten
  const sums = {
    stabRaw: sumUse('stab'), driveRaw: sumUse('drive', null, cohesionRaw < 0), passiveRaw: sumUse('passive'), cohesionRaw,
    surchargeRaw: sumUse('drive', 'surcharge'), waterRaw: sumUse('drive', 'water'),
  };
  sums.earthRaw = sumUse('drive', 'earth');
  // Teil des Erdwiderstands über und unter der Kippachse (nur mit Nocke, für den Lösungsweg): passiveAboveRaw ≥ 0 hält,
  // passiveBelowRaw ≤ 0 kippt; zusammen ΣM_p
  if (passiveSigned) {
    const split = rows.filter((row) => row.use === 'passive' && row.kind === 'pressure')
      .map((row) => passiveMomentSplit(pressures[row.pressure]))
      .reduce((s, part) => ({ above: s.above + part.above, below: s.below + part.below }), { above: 0, below: 0 });
    sums.passiveAboveRaw = split.above;
    sums.passiveBelowRaw = split.below;
  }
  result.moments = { rows, sums, signed, passiveSigned };

  // Schubnocke oder geneigte Sohle: Erddruck, Erdwiderstand und Wasser bis zur waagrechten Fuge auf der Höhe der Nocken- bzw.
  // Fersenunterkante (Entscheide 26.12.2026). z_UK ist der tiefste Punkt von Nocke und Ferse; gerechnet wie eine Mauer, deren Sohle dort läge. Reicht der
  // eingegebene Boden nicht so tief, gilt dieselbe Regel wie an der Sohle (Fehler, wenn die letzte Schicht nicht weitergeht).
  let level = null;
  if ((g.key || g.drop > LEVEL_MIN_CM) && !errors.length) {
    const keyLow = g.key ? g.key.x2 * g.tanS + g.key.t : 0;
    const dz = Math.round(Math.max(keyLow, g.drop) * 1e7) / 1e9;
    const depth = Math.round((D + dz) * 1e9) / 1e9;
    const front = wallPassiveTop(model);
    const epLevel = computeEarthPressure(model, {
      T: finite(model.H) ? Math.max(0, Math.round((depth - model.H) * 1e9) / 1e9) : 0,
      ...(plane ? { plane } : {}), ...(front > model.H + 1e-9 ? { passiveTop: front } : {}),
    });
    if (epLevel.ok === false) errors.push(...epLevel.errors);
    else level = { depth, dz, atHeel: g.drop > keyLow + 1e-9, ep: epLevel, pressures: pressureContributions(epLevel, depth, options, errors, [], { q: epLevel.q, x: xAt }) };
  }

  if (errors.length) return finish(result);

  // Sohlschicht (SetzeSohlParameter :1269)
  // geneigte Sohle: massgebend ist die Schicht in der mittleren Tiefe der Sohle
  const dropM = g.drop / 100;
  const Dsole = dropM > 0 ? D + dropM / 2 : D;
  const profile = activeProfile(model, Math.max(D, ep.bottomActive || 0));
  const soleIndex = soleLayerIndex(profile, Dsole);
  if (soleIndex < 0) {
    errors.push({ code: 'wallSoleOutsideLayers', params: { depth: Dsole } });
    return finish(result);
  }
  const sole = profile[soleIndex];
  if (!(sole.phi > 0 && sole.phi < 90)) {
    errors.push({ code: 'wallSolePhiInvalid', params: { layer: sole.nr } });
    return finish(result);
  }

  // Kippen
  const gammaWTip = WALL_GAMMA_WATER_TIPPING;
  // Erdwiderstand: 0.7, höchstens so viel, wie hinten schiebt (alle Druckanteile, mit der Auflast; Entscheid 26.12.2026). Sonst
  // hielte er mehr, als hinten schiebt, oder kippte die Mauer mit tiefer Nocke, obwohl er nur eine Reaktion ist
  const passiveK = passiveShare(pressures);
  // Kippt er im Ganzen (ΣM_p < 0), zählt er ohne 0.7, höchstens bis zum Schub mit denselben Lastfaktoren wie in M_dst,d
  // (Entscheide 26.12.2026)
  const passiveTip = sums.passiveRaw < -1e-9 ? passiveShare(pressures, { gammaE: w.gammaE, gammaQ, gammaW: gammaWTip }) : passiveK;
  const gammaPassive = passiveTip.limited || passiveTip.design ? passiveTip.factor : WALL_GAMMA_PASSIVE;
  // Hebt E_av die Mauer an und kippt sie um die gewählte Achse, zählt sein Moment zu den treibenden (Entscheid 28.12.2026)
  const xK = xAxisCm / 100;
  const turning = ([V, M]) => V * xK - M; // Moment um die Kippachse, kippend positiv
  const liftTip = upward ? liftDesign({ soil: turning(upward.soil), coh: turning(upward.coh), q: turning(upward.q), w: turning(upward.w) }, { gammaE: w.gammaE, gammaQ, gammaW: gammaWTip }) : null;
  const tipLift = liftTip && liftTip.design > FORCE_MIN ? liftTip : null;
  const tipping = wallTippingValues({ ...sums, gammaStab: w.gammaStab, gammaPassive, gammaE: w.gammaE, gammaQ, gammaW: gammaWTip, liftMoment: tipLift ? tipLift.design : 0 });
  result.tipping = {
    gammaStab: w.gammaStab, gammaPassive, passive: passiveTip, gammaE: w.gammaE, gammaQ, gammaW: gammaWTip, passiveSigned, ...sums, ...tipping,
    required: WALL_REQUIRED, ok: tipping.noDrive || tipping.S >= WALL_REQUIRED,
    ...(upward ? { lift: tipLift } : {}), // null: E_av hebt an, kippt aber nicht um diese Achse
    ...(liftTip && !tipLift && liftTip.sum > FORCE_MIN ? { liftNone: liftTip } : {}), // kippt ohne Faktoren, mit ihnen bleibt nichts übrig
  };

  // Gleiten
  const Nweights = weights.reduce((s, row) => s + Math.abs(row.F), 0);
  // Gleiten: G_q zählt in N bei ständiger Auflast (G/GE) unabhängig von der Kippachse (Prüfrunde 5, O6: vorher nur
  // mit M_q > 0, bei der Achse an der Ferse fiel G_q aus N heraus, obwohl Gleiten nicht von der Kippachse abhängt)
  const slideQ = favourable && Gq > 0;
  const N = Nweights + (slideQ ? Gq : 0);
  const { EAct, ESurcharge, EWater, EPass, ECoh } = horizontalSums(pressures);
  // p_Sohle vor der Mauer erhöht E_ph und hält damit; das darf nur eine ständige Last (Prüfrunde 5, O7)
  if (finite(model.pSole) && model.pSole > 0 && EPass > 0) warnings.push({ code: 'wallPSoleHolding', params: { value: model.pSole } });
  const L = result.geometry.bSlope; // Länge der Sohle (geneigt: b′ = b / cos α_s)
  // Kohäsion in der Sohle nur mit dem Haken (Standard aus: Widerstand nur aus Reibung wie im Skript)
  const cohesionUsed = Boolean(w.slidingCohesion);
  const gammaWSlide = WALL_GAMMA_WATER_SLIDING;

  // Lasten um die Spornspitze (Sohldruck und überdrückte Breite beim Gleiten): Gewichte mit ihrem x, Druckanteile mit
  // ihrer Höhe y über der Spornspitze (ohne Sohlenneigung = Hebel), U mit x_U entlang der Sohle
  const inclinedSole = g.soleAngle > 0;
  const cosS = inclinedSole ? Math.cos(g.soleAngle * RAD) : 1;
  const sinS = inclinedSole ? Math.sin(g.soleAngle * RAD) : 0;
  const bS = inclinedSole ? result.geometry.bSlope : b;
  const Uk = uplift ? uplift.U : 0;
  const MU = uplift ? uplift.U * uplift.s : 0;
  // Der Erdwiderstand zählt im Sohldruck wie beim Gleiten mit γ_E,inf = 0.7 (Entscheid 26.12.2026): Er ist erst bei grösserer
  // Verschiebung voll da; ganz angesetzt machte er die Ausmitte zu klein. Höchstens zählt er bis H_k = 0 (passiveShare).
  const momentToe = (item, factor) => (item.resisting ? 1 : -1) * (isPassive(item) ? factor : 1) * item.F * item.y;
  const Gc = Math.max(0, result.bodies.total.G);
  const Gs = soilTotal ? soilTotal.G : 0;
  const MvOf = (withQ) => {
    const out = { concrete: Gc * (cT.xs / 100), soil: Gs > 0 ? Gs * (soilTotal.xs / 100) : 0, surcharge: withQ && Gq > 0 ? Gq * xq : 0 };
    out.total = out.concrete + out.soil + out.surcharge;
    return out;
  };
  // charakteristische Horizontalkraft H = Σ treibend − Σ haltend (alle Druckanteile, mit der Auflast; Erdwiderstand × 0.7, H ≥ 0:
  // passiveK aus dem Kippen)
  const Hk = passiveK.H;

  // Sohlkohäsion nur auf der überdrückten Breite (Entscheid 08.12.2026): Ausmitte e aus den charakteristischen Lasten
  // des Gleitnachweises (V wie beim Gleiten, alle Druckanteile, U), Kern e ≤ b/6 → ganze Sohle, sonst b_c = 3·(b/2 − e);
  // mit geneigter Sohle entlang der Sohle (b′).
  // up (Entscheid 28.12.2026): E_av hebt die Mauer an – seine Kraft mindert V (charakteristisch in b_c, mit Lastfaktoren in N_d),
  // up null: ohne E_av. Gerechnet wird beides; es zählt der Fall mit dem kleineren F_G
  const liftForce = (v) => liftDesign({ soil: -v.soil[0], coh: -v.coh[0], q: -v.q[0], w: -v.w[0] }, { gammaE: w.gammaE, gammaQ, gammaW: gammaWSlide });
  const slidingCase = (up) => {
    const lift = up ? liftForce(up) : null;
    const liftD = lift ? lift.design : 0;
    let cohesionWidth = null;
    if (cohesionUsed) {
      const Mv = MvOf(slideQ);
      const Mh = pressures.reduce((s, item) => s + momentToe(item, passiveK.factor), 0);
      const Vk = up ? N + up.V : N;
      const Nk = (inclinedSole ? Vk * cosS + Hk * sinS : Vk) - Uk;
      const Mk = Mv.total + Mh - MU + (up ? up.M : 0);
      cohesionWidth = { N: Nk, M: Mk, Mv: Mv.total, Mh, MU, ...(up ? { Vav: up.V, Mav: up.M } : {}), b: bS, kern: bS / 6, xR: null, e: null, a: null, full: false, L: 0 };
      if (bS > 0 && Nk > 0) {
        cohesionWidth.xR = Mk / Nk;
        cohesionWidth.e = Math.abs(bS / 2 - cohesionWidth.xR);
        cohesionWidth.a = bS / 2 - cohesionWidth.e;
        cohesionWidth.full = cohesionWidth.e <= cohesionWidth.kern + 1e-9;
        cohesionWidth.L = cohesionWidth.full ? bS : Math.max(0, 3 * cohesionWidth.a);
      }
    }
    const Lc = cohesionWidth ? cohesionWidth.L : L;
    const cDotL = cohesionUsed ? (Math.max(0, sole.c) / w.gammaC) * Lc : 0;
    const sliding = wallSlidingValues({
      N, EAct, EPass, ECoh, ESurcharge, EWater, phi: sole.phi, cDotL, gammaE: w.gammaE, gammaPhi: w.gammaPhi, gammaQ, gammaW: gammaWSlide,
      soleAngle: g.soleAngle, H: Hk, U: Uk, lift: liftD,
    });
    const soleOk = sliding.trivial || sliding.F >= WALL_REQUIRED;
    const out = {
      sole: { layerId: sole.layerId, nr: sole.nr, phi: sole.phi, c: Math.max(0, sole.c), depth: Dsole },
      key: g.key ? { depth: D + g.key.low / 100 } : null, // Erdwiderstand reicht bis zur Nockenunterkante
      gammaPhi: w.gammaPhi, gammaC: w.gammaC, gammaE: w.gammaE, gammaEInf: WALL_GAMMA_E_INF, gammaQ, gammaW: gammaWSlide,
      cohesionUsed, Nweights, Nsurcharge: slideQ ? Gq : 0, N, L, cDotL, EAct, ESurcharge, EWater, ECoh, EPass, ...sliding, passiveK,
      required: WALL_REQUIRED, ok: soleOk, ...(lift ? { lift } : {}),
    };
    if (cohesionWidth) out.cohesionWidth = cohesionWidth;

    // Tiefere Gleitfuge unter der Schubnocke (Entscheid 08.12.2026): Spornspitze S – Unterkante der Nocke an ihrer
    // Vorderseite K; der kleinste F_G zählt. Ohne Abstand der Nocke von der Spornspitze (a_N = 0) gibt es keine eigene
    // Fuge: Sie fiele mit der Vorderseite der Nocke zusammen (ψ = 90°), der Nachweis entfällt.
    let deep = null;
    if (g.key) {
      const x1 = g.key.x1 / 100;
      const t = g.key.t / 100;
      const low = g.key.low / 100;
      if (!(x1 > 1e-6)) {
        deep = { skipped: true, reason: 'keyAtToe', x: 0, t, depth: low, psi: 90, l: low, Gwedge: 0, N: null, Td: null, Rd: null, F: null, ok: true };
      } else {
        const psi = Math.atan(low / x1) / RAD;
        const l = Math.hypot(x1, low);
        // Boden der Fuge: Schicht in der mittleren Tiefe der Fuge (D + Tiefe/2)
        const deepProfile = activeProfile(model, Math.max(D + low, ep.bottomActive || 0));
        const index = soleLayerIndex(deepProfile, D + low / 2);
        const layer = index >= 0 ? deepProfile[index] : sole;
        const gammaSoil = finite(layer.gamma) && layer.gamma > 0 ? layer.gamma : 0;
        // Schichten, durch die die Fuge läuft (für den Hinweis im Lösungsweg); gerechnet wird mit jener in der mittleren Tiefe
        const crossed = deepProfile.filter((p) => Math.min(p.bottom, D + low) - Math.max(p.top, D) > 1e-3);
        const mixed = crossed.some((p) => p.phi !== layer.phi || (p.c || 0) !== (layer.c || 0) || p.gamma !== layer.gamma) ? crossed.map((p) => p.nr) : null;
        // Bodenkeil S – Sohle bei a_N – K (cm, y nach unten ab der Spornspitze); unter dem Wasserspiegel dazu der Auftrieb. Der
        // Wasserspiegel gilt am Schwerpunkt des Keils (x = 2/3·a_N), linear zwischen vorn (z_v) und hinten (GWS).
        const x1cm = g.key.x1;
        const wedge = [P(0, 0), P(x1cm, x1cm * g.tanS + g.key.t), P(x1cm, x1cm * g.tanS)];
        const A = (x1 * t) / 2;
        let Awet = 0;
        let waterDepth = null;
        if (finite(model.gws)) {
          const zFront = finite(model.H) ? Math.max(model.gws, model.H) : model.gws;
          waterDepth = zFront + (model.gws - zFront) * ((2 * x1) / 3 / b);
          const yw = (waterDepth - D) * 100;
          const yLow = x1cm * g.tanS + g.key.t;
          if (yw <= 0) Awet = A;
          else if (yw < yLow) {
            const clip = [P(-1, yw), P(x1cm + 1, yw), P(x1cm + 1, yLow + 1), P(-1, yLow + 1)];
            const wet = normalize(clipPolygon(wedge, clip));
            Awet = wet.length ? centroid(wet).A : 0;
          }
        }
        const Gwedge = gammaSoil * A;
        const buoyancy = Math.min(gammaSoil, GAMMA_W) * Awet;
        const V = N + Gwedge;
        // Erdwiderstand nur bis zur Spornspitze; die treibenden Anteile wie in der Sohle
        const EPassToe = D > model.H ? passiveToDepth(ep, D) : 0;
        const HkDeep = Math.max(0, passiveK.thrust - WALL_GAMMA_E_INF * EPassToe);
        const HdDeep = sliding.Hd + WALL_GAMMA_E_INF * (EPass - EPassToe);
        // Kohäsion nur, wo die Sohle lotrecht über der Fuge gedrückt ist (Entscheid 26.12.2026): Klafft sie, beginnt die gedrückte
        // Breite b_c·cos α_s an der Spornspitze oder, mit der Resultierenden in der hinteren Hälfte (heelSide), am Fersenende
        const gaping = Boolean(cohesionWidth && !cohesionWidth.full);
        const heelSide = gaping && finite(cohesionWidth.xR) && cohesionWidth.xR > bS / 2;
        const pressed = gaping ? cohesionWidth.L * cosS : b;
        const xc = heelSide ? Math.max(0, x1 - (b - pressed)) : Math.min(x1, pressed);
        const lc = xc < x1 ? (l * xc) / x1 : l;
        const values = wallDeepSlidingValues({
          V, H: HkDeep, Hd: HdDeep, psi, l, phi: layer.phi, c: Math.max(0, layer.c || 0), cohesionUsed, gammaPhi: w.gammaPhi, gammaC: w.gammaC,
          U: Uk, soleAngle: g.soleAngle, buoyancy, lc, lift: liftD,
        });
        deep = {
          skipped: false, x: x1, t, depth: low, psi, l, lc, heelSide,
          layer: { layerId: layer.layerId, nr: layer.nr, phi: layer.phi, c: Math.max(0, layer.c || 0), gamma: gammaSoil }, ...(mixed ? { mixed } : {}),
          wedge: { points: polyM(wedge), A, Awet, waterDepth, xs: (2 * x1) / 3 },
          Gwedge, V, EPassToe, EPassFactor: WALL_GAMMA_E_INF, H: HkDeep, Hd: HdDeep, friction: WALL_DEEP_FRICTION_FACTOR, cohesionUsed,
          ...values, required: WALL_REQUIRED, ok: values.trivial || values.F >= WALL_REQUIRED,
        };
      }
    }
    if (level) {
      // Waagrechte Fuge auf der Höhe der Nockenunterkante, ohne Nocke der Fersenunterkante (Entscheide 26.12.2026), zwischen den
      // lotrechten Ebenen durch Spornspitze und Fersenende (Länge b): Die Mauer nimmt den Boden zwischen Sohle und Fuge mit. Vertikal
      // V = N + G_B (× γ_G), der lotrechte Anteil des Sohlwasserdrucks U·cos α_s und der Auftrieb dieses Bodens (× γ_U); waagrecht
      // Erddruck, Wasser und Erdwiderstand bis zur Fuge mit denselben Faktoren wie in der Sohle; Reibung und Kohäsion der Schicht an
      // der Fuge, Boden auf Boden. Die Kohäsion zählt wie in der Sohle nur auf der gedrückten Breite: Wo die Sohle klafft, drückt
      // die Mauer nicht auf die Fuge.
      const profileUK = activeProfile(model, Math.max(level.depth, level.ep.bottomActive || 0));
      const indexUK = soleLayerIndex(profileUK, level.depth);
      const block = blockBelowSole(g, model, D, level.dz, profileUK);
      const sumsUK = horizontalSums(level.pressures);
      const V = N + block.G;
      // E_av bis zur Fuge, passend zum Erddruck bis zur Fuge (level.ep); null, wenn dort nichts anhebt
      const upUK = up ? verticalOf(level.ep, level.pressures, jointAt) : null;
      const liftUK = upUK ? liftForce(upUK) : null;
      const bc = !cohesionWidth || cohesionWidth.full ? b : cohesionWidth.L * cosS; // gedrückte Breite, waagrecht gemessen
      const valuesWith = (layer) => wallSlidingValues({
        N: V, ...sumsUK, phi: layer.phi, cDotL: cohesionUsed ? (Math.max(0, layer.c || 0) / w.gammaC) * bc : 0, gammaE: w.gammaE, gammaPhi: w.gammaPhi, gammaQ, gammaW: gammaWSlide,
        U: uplift ? uplift.Uv : 0, buoyancy: block.buoyancy, lift: liftUK ? liftUK.design : 0,
      });
      // Fuge genau auf einer Schichtgrenze: Boden auf Boden, es gleitet in der Schicht mit dem kleineren Widerstand (Gegenprüfung
      // 26.12.2026; vorher zählte immer die untere – mit festem Boden unter der Nocke war F_G zu gross)
      const pair = layersAtJoint(profileUK, level.depth);
      const [weak, strong] = pair ? [...pair].sort((p, q) => valuesWith(p).numerator - valuesWith(q).numerator) : [];
      const layerUK = weak || (indexUK >= 0 ? profileUK[indexUK] : sole);
      const cUK = Math.max(0, layerUK.c || 0);
      const { numerator, denominator, Nnormal, ...valuesUK } = valuesWith(layerUK);
      const levelOut = {
        ...level, l: b, layer: { layerId: layerUK.layerId, nr: layerUK.nr, phi: layerUK.phi, c: cUK, gamma: layerUK.gamma },
        ...(pair ? { border: { nrs: pair.map((layer) => layer.nr), nr: strong.nr, Rd: valuesWith(strong).numerator } } : {}), // die andere Schicht an der Grenze
        block, V, ...sumsUK, EPassFactor: WALL_GAMMA_E_INF, gammaE: w.gammaE, gammaQ, gammaW: gammaWSlide, cohesionUsed, bc, buoyancy: block.buoyancy, ...valuesUK, N: Nnormal, Rd: numerator, Td: denominator,
        required: WALL_REQUIRED, ok: valuesUK.trivial || valuesUK.F >= WALL_REQUIRED, ...(liftUK ? { lift: { ...liftUK, items: upUK.items } } : {}),
      };
      let [governing, Fgoverning] = ['sole', sliding.F];
      if (deep && !deep.skipped && deep.F < Fgoverning) [governing, Fgoverning] = ['deep', deep.F];
      if (levelOut.F < Fgoverning) [governing, Fgoverning] = ['level', levelOut.F];
      Object.assign(out, { ...(deep ? { deep } : {}), level: levelOut, governing, soleOk, Fgoverning, ok: soleOk && (!deep || deep.skipped || deep.ok) && levelOut.ok });
    }
    return out;
  };
  const slidingF = (s) => (finite(s.Fgoverning) || s.Fgoverning === Infinity ? s.Fgoverning : s.F);
  const slidingBase = slidingCase(null);
  const slidingUp = upward ? slidingCase(upward) : null;
  // Fwithout: F_G ohne E_av, zum Vergleich im Lösungsweg
  result.sliding = slidingUp && slidingF(slidingUp) < slidingF(slidingBase) - 1e-12 ? { ...slidingUp, Fwithout: slidingF(slidingBase) } : upward ? { ...slidingBase, lift: null, ...(liftForce(upward).design > 0 ? {} : { liftNone: liftForce(upward) }) } : slidingBase;

  // Sohldruck (SetzeSohldruckResultat :1154): Momente um die linke Fundamentkante. Geneigte Sohle: Sohldruck auf der
  // schiefen Länge b′ = b / cos α_s mit der Normalkraft N′ = V·cos α_s + H·sin α_s (H = Σ treibend − Σ haltend,
  // charakteristisch). Das Moment um die untere Spornecke bleibt dasselbe; x_R und e zählen entlang der Sohle. sp.b und
  // sp.N sind dann b′ und N′ (V, H und bHorizontal stehen daneben). Sohlwasserdruck: N = N′ − U, M = M_v + M_h − U·x_U
  // (wirksame Sohlpressung).
  // v: senkrechter Anteil E_av (verticalOf), hier ohne Lastfaktoren; warn: Resultierende ausserhalb der Sohle melden
  const bearing = (V0, Mv, list, v = null, warn = true) => {
    const V = v ? V0 + v.V : V0;
    const passive = passiveShare(list);
    const { factor, H } = passive;
    const shares = list.map((item) => momentToe(item, factor));
    const MhResisting = shares.reduce((s, M) => s + Math.max(0, M), 0);
    const MhDriving = shares.reduce((s, M) => s + Math.max(0, -M), 0);
    const Nload = inclinedSole ? V * cosS + H * sinS : V;
    const Nn = Nload - Uk;
    const sp = {
      b: bS, N: Nn, kern: bS / 6, Mv, MhResisting, MhDriving, Mh: MhResisting - MhDriving, valid: false, inCore: false, gaping: false,
      inclined: inclinedSole, soleAngle: g.soleAngle, bHorizontal: b, V, H,
      Hdriving: list.filter((item) => !item.resisting).reduce((s, item) => s + Math.abs(item.F), 0),
      Hresisting: list.filter((item) => item.resisting).reduce((s, item) => s + (isPassive(item) ? factor : 1) * Math.abs(item.F), 0),
      passiveFactor: factor, passive,
    };
    if (uplift) Object.assign(sp, { Nload, U: Uk, sU: uplift.s, MU });
    if (v) Object.assign(sp, { Vloads: V0, Vav: v.V, Mav: v.M, eav: v });
    if (bS > 0 && Nn > 0) {
      sp.M = Mv.total + sp.Mh - MU + (v ? v.M : 0);
      sp.xR = sp.M / Nn;
      sp.e = Math.abs(bS / 2 - sp.xR);
      sp.sigmaMean = Nn / bS;
      sp.a = bS / 2 - sp.e;
      if (sp.e <= sp.kern + 1e-9) {
        sp.inCore = true;
        sp.bContact = bS;
        sp.sigmaMax = sp.sigmaMean * (1 + (6 * sp.e) / bS);
        sp.sigmaMin = Math.max(0, sp.sigmaMean * (1 - (6 * sp.e) / bS));
        sp.valid = true;
      } else {
        sp.gaping = true;
        if (sp.a > 0) {
          sp.bContact = 3 * sp.a;
          sp.sigmaMin = 0;
          sp.sigmaMax = (2 * Nn) / sp.bContact;
          sp.valid = true;
        } else if (warn && !warnings.some((item) => item.code === 'wallResultantOutsideBase')) {
          warnings.push({ code: 'wallResultantOutsideBase', params: {} }); // einmal, auch wenn beide Fälle betroffen sind
        }
      }
      // Lage der grössten Pressung: auf der Seite, zu der die Resultierende liegt
      if (sp.valid) sp.maxAt = sp.xR <= bS / 2 ? 'left' : 'right';
    }
    // Regel: Die Fuge klafft höchstens bis zur Mitte der Sohle (b_Druck ≥ b/2, e ≤ b/3); Resultierende ausserhalb oder
    // keine Druckkraft: nicht erfüllt (Prüfrunde 19.12.2026 – die Kopfzeile nannte solche Mauern „Erfüllt“)
    sp.ok = sp.valid && sp.bContact >= bS / 2 - 1e-9;
    return sp;
  };
  const spQ = bearing(Gc + Math.max(0, Gs) + Math.max(0, Gq), MvOf(true), pressures);
  // Veränderliche Auflast (Kategorie Q1, Q2, Entscheid 08.12.2026): zusätzlich ohne q – ohne ihren lotrechten Anteil auf
  // der Ferse und ohne den Erddruck aus q. Massgebend ist zuerst ein Fall ohne gültigen Sohldruck (Resultierende
  // ausserhalb der Sohle), sonst die grössere Ausmitte e (gleiche Sohlbreite, Regel e ≤ b/6 bzw. b_Druck ≥ b/2), bei
  // gleicher Ausmitte die grössere Randpressung. Oben im Ergebnis steht der massgebende Fall. σ_max zählt für sich
  // (sigmaCase, Entscheid des Nutzers 25.12.2026): Bei breiter Ferse ist e ohne q grösser, der Druck aber mit q (104.88 statt
  // 134.45 kN/m² stand oben). Ohne gültigen Sohldruck im massgebenden Fall gibt es kein σ_max (null).
  const worse = (a, c) => {
    if (a.valid !== c.valid) return !a.valid;
    if (!a.valid) return false;
    if (Math.abs(a.e - c.e) > 1e-9) return a.e > c.e;
    return a.sigmaMax > c.sigmaMax + 1e-9;
  };
  const both = (withQ, withoutQ) => {
    const governing = worse(withoutQ, withQ) ? 'withoutQ' : 'withQ';
    const sigmaCase = !withQ.valid || !withoutQ.valid ? null : withoutQ.sigmaMax > withQ.sigmaMax + 1e-9 ? 'withoutQ' : 'withQ';
    return { ...(governing === 'withoutQ' ? withoutQ : withQ), cases: { withQ, withoutQ }, governing, sigmaCase };
  };
  // σ_max eines Satzes (mit und ohne q), null ohne gültigen Sohldruck
  const peak = (s) => (s.cases ? (s.sigmaCase ? s.cases[s.sigmaCase].sigmaMax : null) : s.valid ? s.sigmaMax : null);
  let base = spQ;
  let list0 = null;
  let ep0 = null;
  const extra0 = () => ({ parts: list0, active: ep0.active });
  if (!favourable && q > 0) {
    ep0 = withoutSurcharge(ep);
    list0 = pressureContributions(ep0, D, options, [], [], { q: 0, x: xAt, axisDrop });
    // parts, active: Druckanteile und Teilschichten ohne q, für den Lösungsweg
    base = both(spQ, { ...bearing(Gc + Math.max(0, Gs), MvOf(false), list0), ...extra0() });
  }
  result.soilPressure = base;
  // Sohldruck mit E_av, ohne Lastfaktoren (Entscheide 28.12.2026). Hebt E_av die Mauer an, zählt der ungünstigere Fall: für das Urteil
  // (Ausmitte e) steht er dann in soilPressure (applied). Drückt E_av nach unten, bleibt der Hauptwert ohne E_av. In beiden Fällen
  // gilt σ_max für sich: larger – im anderen Satz ist der Druck grösser, das steht als Zusatzzeile da (sigmaMax: sein σ_max).
  // without, with: die beiden Sätze ohne und mit E_av (mit veränderlicher Auflast je mit cases)
  if (vertical) {
    const lifts = Boolean(upward);
    const full = Gc + Math.max(0, Gs) + Math.max(0, Gq);
    let withV = bearing(full, MvOf(true), pressures, vertical, false);
    if (base.cases) withV = both(withV, { ...bearing(Gc + Math.max(0, Gs), MvOf(false), list0, verticalOf(ep0, list0, jointAt), false), ...extra0() });
    const applied = lifts && worse(withV, base);
    if (applied && !withV.valid && !warnings.some((item) => item.code === 'wallResultantOutsideBase')) warnings.push({ code: 'wallResultantOutsideBase', params: {} });
    if (applied) result.soilPressure = withV;
    const [top, side] = [peak(result.soilPressure), peak(applied ? base : withV)];
    result.soilPressureEav = { lift: lifts, applied, without: base, with: withV, larger: top !== null && side !== null && side > top + 1e-9, sigmaMax: side };
  }

  // Setzung (SetzeSetzungsResultat :1202) – nur mit Einflusstiefe, J_s und M_E der betroffenen Schichten
  const t = w.influenceDepth;
  const js = w.Js;
  const given = (value) => value !== null && value !== undefined;
  if (given(t) || given(js)) {
    if (!given(t) || !given(js)) {
      warnings.push({ code: 'wallSettlementInputMissing', params: {} });
    } else if (jsPermille(js)) {
      // J_s vermutlich in ‰ eingegeben: Hinweis mit Vorschlag statt still gesperrter Mauer (model.jsPermille)
      warnings.push({ code: 'wallJsPermille', params: { value: js, suggestion: js / 1000, field: 'wall.Js' } });
    } else if (!(finite(t) && t > 0 && t <= LIMITS.influenceDepth[1]) || !(finite(js) && js > 0 && js <= LIMITS.Js[1])) {
      warnings.push({ code: 'wallSettlementValueInvalid', params: { field: !(finite(t) && t > 0) ? 'influenceDepth' : 'Js' } });
    } else if (spQ.valid) {
      // geneigte Sohle: Breite b′, Druck N′/b′, Einflusstiefe ab der mittleren Tiefe der Sohle. Immer der Fall mit der
      // Auflast (grössere Pressung). Mit Sohlwasserdruck ist N = N′ − U: die wirksame Pressung, passend zu M_E.
      const width = spQ.gaping ? spQ.bContact : bS;
      const pressure = spQ.gaping ? spQ.N / spQ.bContact : spQ.sigmaMean;
      const settlement = wallSettlementFromProfile({ profile: activeProfile(model, Dsole + t), base: Dsole, influenceDepth: t, Js: js, pressure, width });
      if (settlement.valid) {
        result.settlement = settlement;
        for (const l of settlement.layers) if (l.ME >= ME_ASK) warnings.push({ code: 'wallMELarge', params: { layer: l.nr, value: l.ME } });
      }
      else if (settlement.reason === 'ME') for (const nr of settlement.missing) warnings.push({ code: 'wallSettlementNoME', params: { layer: nr } });
      else if (settlement.reason === 'profile') warnings.push({ code: 'wallSettlementProfileShort', params: { depth: settlement.depth } });
    }
  }

  return finish(result);
}
