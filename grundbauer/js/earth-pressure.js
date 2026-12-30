// Erddruck für Grundbauer Web: Beiwerte (Coulomb), Teilschichten, Grundwasser, Kohäsion, Mindesterddruck,
// Wasserdruck, Kräfteparallelogramm und E_ph/E_ah. Läuft ohne DOM (Node-Tests).
//
// Rechenweg wie die Desktop-App Erdinator (Datei:Zeile siehe docs/web/BESTANDSAUFNAHME.md §1):
//   - Aktive Schichten ab OK Gelände gestapelt, die unterste bis zur Berechnungsunterkante fortgesetzt
//     (ErdinatorEingabeSchichten.PasseLetzteSchichtAnZieltiefeAn), am GWS geteilt, darunter γ' = γ − 10
//     (EingabeSchichten.SplitteAnGrundwasser). Die Vertikalspannung summiert die bereits geteilten Teilschichten.
//   - Passive Schichten ab der Sohle H gestapelt, unterste bis H + T fortgesetzt, am GWS geteilt
//     (ErdinatorEingabeSchichten.PassiveBerechnungsschichten). Ohne eigene passive Schichten gilt im Spundwandmodus
//     (bzw. mit model.passiveFromActive) das fertige Aktivprofil unter der Sohle mit seinen absoluten Tiefen.
//   - Kern je Teilschicht (ErddruckTeilschicht.Berechne): e_oben = K·σ_v, e_unten = e_oben + K·γ_eff·h,
//     Rechteck + Dreieck, E_c = 2·c·√K·h.
//   - Aktive Kohäsion als Netto-Ordinate e − 2c√K, nur die positive Fläche zählt, Angriffspunkt der positiven Fläche
//     (ErddruckBerechnung.NettoAktivOhneZug); Mindesterddruck mit K(φ = 40°): In jeder Tiefe zählt der grössere Druck,
//     die Schicht wird an der Kreuzung der beiden Linien geteilt. Passive Kohäsion wird addiert. Ruhedruck ohne Kohäsion.
//   - Netto-Wasserdruck (WasserdruckWorkflow): Dreieck γ_w·(H − GWS) bis H, darunter Rechteck über T; Ruhedruck nur
//     Dreieck bis H.
//   - Kräfteparallelogramm (KraeftepolygonBerechnung, ErddruckAusgabe.Fuege…KraeftepolygonBloeckeHinzu): θ = δ − α je
//     Teilschicht; Wasser drückt rechtwinklig auf die Wandfläche, sein senkrechter Anteil ist W · tan(−α).
//
// Bewusste Abweichungen vom Desktop (docs/web/ARCHITEKTUR.md):
//   - K kommt aus der Coulomb-Formel (wie der Formelcheck BlumFormelDaten, α gespiegelt) statt aus der Tabelle,
//     gerechnet wird mit K auf 3 Stellen (roundK); φ ist frei.
//   - β gilt für die ganze oberste aktive Bodenschicht, auch für ihren Teil unter dem GWS (Desktop: nur Teil 1).
//   - Eine undefinierte Formel ist ein Fehler in errors, nie still 0.
//   - Mindesterddruck nur mit model.minPressure (Desktop: immer), punktweise über die Tiefe statt je Teilschicht mit der
//     grösseren Kraft (Entscheid des Nutzers 26.12.2026): Vorher hing E_ah davon ab, wie derselbe Boden in Schichten
//     geteilt war (H 6, γ 20, φ 25, c 10, δ 2/3: 64.4 oder 74.2 kN/m). Wo er gilt, neigt δ_min = δ/φ · 40° die Kraft.
//   - Der senkrechte Anteil des Wasserdrucks an der geneigten Wand zählt in E_v und in der Resultierenden (26.12.2026).
//   - Warnung bei passivem φ > 35° (Coulomb überschätzt K_ph bei grossen Winkeln).
//   - Kleine Rundungstoleranz (1e-9 m) beim Vergleich von Tiefen (GWS auf einer Schichtgrenze, Fortsetzung).
//   - model.passiveFromActive gilt wie im Modell beschrieben nur ohne eigene passive Schichten (Desktop-Haken
//     „Passivprofil aus Aktivprofil“ ignoriert dagegen eigene passive Zeilen); sonst Hinweis.
//   - α, β, δ werden in keinem Modus überschrieben (Desktop setzt sie beim Ruhedruck und bei der Spundwand fest);
//     beim Ruhedruck gehen α, β nicht in K0 ein (Hinweis), gerechnet wird mit senkrechter Wand (θ = 0).
//
// Rückgabe: Schema EP in docs/web/ARCHITEKTUR.md. Zusätzliche Felder:
//   EP:    q, pSole, deltaRatio (δ/φ aktiv als Zahl)
//   Side:  top, bottom (Rechenfenster), hSum (Σ h der Teilschichten), source ('own' | 'active' | 'none', nur passiv)
//   Part:  enteredBottom (eingegebene Unterkante der Bodenschicht; continued = Teil reicht darunter)
//          piece 0 ungeteilt, sonst 1, 2, 3 … von oben; cutBelow: warum die Schicht an der Unterkante des Teils geteilt ist
//          ('gws' Grundwasserspiegel | 'min' Kreuzung mit dem Mindesterddruck | null); aboveGws: trockener Teil einer
//          am GWS geteilten Schicht
//   Water: gammaW
//   Poly:  Ehw = Bodenanteil von Eh ohne Wasser (wird mit θ zerlegt), Evw sein senkrechter Anteil, Ereib = Ehw / cos θ
//          (Resultierende des Bodenanteils); EvWater = Ewater · tan(−α) senkrechter Anteil des Wasserdrucks (0 bei
//          senkrechter Wand); Ev = Evw + EvWater; ohne Wasser ist Ehw = Eh und E = Ereib, mit Wasser E = √(Eh² + Ev²).
//          items[].min: Mindesterddruck massgebend, δ und φ sind dann δ_min und 40°
// Passiv: Part.deltaRatio = −1/3 und Part.delta = −φ/3 (Vorzeichen δ_p); die Formel nutzt |δ_p|. Ausnahme: Bei der Wand mit
//   mehreren Ankern (isBeamWall) reibt der Boden vorne nie mehr als hinten (passiveRatioOf): glatte Wand δ/φ = 0 → δ_p = 0.
// Ruhedruck: Part.alpha/beta/deltaRatio/delta = null (K0 hängt von keinem Winkel ab).
import { inputIssues, activeLayers, passiveLayers, deltaRatioValue, isBeamWall, GAMMA_W, MODES } from './model.js';

const EPS = 1e-9;
const rad = (deg) => (deg * Math.PI) / 180;
const PASSIVE_RATIO = 1 / 3; // δ_p = −φ/3 fest wie Desktop (StandardPassiverAnteilRaw)
// |δ_p|/φ für ein Modell. Wand mit mehreren Ankern: höchstens so viel wie hinter der Wand (Entscheid des Nutzers 25.12.2026).
// Vorher rechnete eine glatte Wand vorne mit φ/3, und die Einbindetiefe war zu klein (5.33 statt 7.70 m)
export const passiveRatioOf = (model) => (isBeamWall(model) ? Math.min(PASSIVE_RATIO, Math.max(0, ratioNumber(model.delta))) : PASSIVE_RATIO);
export const MIN_PHI = 40; // Mindesterddruck: Ersatzreibungswinkel φ = 40°
// Gelände vor der Wand: ab β_p = φ/2 ein Hinweis mit K_ph bei ebenem Gelände (Entscheid des Nutzers vom 25.12.2026; vorher
// erst ab β_p > φ, und φ = 32.5°, β_p = 32.5° stand grün mit dem 8.4-fachen Erdwiderstand)
const passiveRises = (betaP, phi) => betaP > 1e-9 && betaP >= phi / 2 - 1e-9;
const PASSIVE_TILT_WARN = 10; // |α_p| ab hier: Hinweise zur ebenen Gleitfläche (α_p > 0) und zur Kohäsion (α_p < 0), Entscheid 26.12.2026
const MIN_PIECE = 5e-4; // m: Kreuzung näher an einer Teilgrenze teilt nicht (Fehler unter 1e-6 kN/m, „h = 0.00 m“ stünde sonst da)
const PASSIVE_PHI_WARN = 35; // ab hier überschätzt die Coulomb-Formel K_ph deutlich (ohne Wandreibung nicht: dann ist sie genau)

// ---------- Beiwerte ----------

// δ/φ als Zahl: 0, 1/3, 2/3 oder Schlüssel '0' | '1/3' | '2/3'
function ratioNumber(value) {
  if (typeof value === 'number') return value;
  if (value === undefined || value === null) return 0;
  return deltaRatioValue(String(value));
}

// K auf 3 Stellen (gerechnet wird wie mit den Tabellenwerten mit 3 Stellen)
export function roundK(k) {
  return Number.isFinite(k) ? Math.round(k * 1000) / 1000 : NaN;
}

// Ruhedruckbeiwert nach Jaky, auf 3 Stellen wie Desktop (ErddruckBerechnung.JakyK0)
export function jakyK0(phi) {
  return roundK(1 - Math.sin(rad(phi)));
}

// Horizontaler aktiver Beiwert K_ah nach Coulomb (DIN 4085), ungerundet.
// alpha: Wandneigung mit dem Vorzeichen der Eingabe (Tabellenachse); die Formel zählt den Wandwinkel umgekehrt und
// rechnet deshalb mit −α (wie ErddruckAusgabe.BlumFormelDaten). Geometrisch: α > 0 heisst, der Wandkopf liegt zur
// Erdseite hin (Wand überhängend), K_ah wird kleiner. beta: Geländeneigung (> 0 ansteigend). deltaRatio: δ/φ.
// NaN, wenn die Formel nicht definiert ist (z. B. β > φ) oder φ + α ≥ 90°: Die Wand ist dann höchstens so
// steil wie φ, es gibt keinen Erdkeil mehr; die Formel stiege wieder an (φ = 60°, α = 45°: 0.03 statt 0).
export function coulombKah({ alpha = 0, beta = 0, phi, deltaRatio = 0 } = {}) {
  const ratio = ratioNumber(deltaRatio);
  if (![alpha, beta, phi, ratio].every(Number.isFinite) || phi < 0 || phi + alpha >= 90 - 1e-9) return NaN;
  const p = rad(phi);
  const a = rad(-alpha);
  const b = rad(beta);
  const d = rad(phi * ratio);
  const below = Math.cos(d + a) * Math.cos(a - b);
  if (Math.abs(below) <= 1e-12) return NaN;
  const w = (Math.sin(p + d) * Math.sin(p - b)) / below;
  if (!(w >= 0)) return NaN;
  const n = Math.cos(a) ** 2 * (1 + Math.sqrt(w)) ** 2;
  if (!(Math.abs(n) > 1e-12)) return NaN;
  return Math.cos(p - a) ** 2 / n;
}

// Horizontaler passiver Beiwert K_ph nach Coulomb, ungerundet. Die Wandreibung geht als Betrag δ_p* = |δ_p| ein
// (deltaRatio = |δ_p|/φ, Vorzeichen egal), β mit seinem Eingabevorzeichen, α gespiegelt wie aktiv.
// NaN, wenn die Formel nicht definiert ist (Wurzelterm < 0 oder ≥ 1, z. B. β < −φ).
export function coulombKph({ alpha = 0, beta = 0, phi, deltaRatio = PASSIVE_RATIO } = {}) {
  const ratio = Math.abs(ratioNumber(deltaRatio));
  if (![alpha, beta, phi, ratio].every(Number.isFinite) || phi < 0) return NaN;
  const p = rad(phi);
  const a = rad(-alpha);
  const b = rad(beta);
  const d = rad(phi * ratio);
  const below = Math.cos(d - a) * Math.cos(b - a);
  if (Math.abs(below) <= 1e-12) return NaN;
  const w = (Math.sin(p + d) * Math.sin(p + b)) / below;
  if (!(w >= 0)) return NaN;
  const root = Math.sqrt(w);
  if (root >= 1 - 1e-9) return NaN;
  const n = Math.cos(a) ** 2 * (1 - root) ** 2;
  if (!(Math.abs(n) > 1e-12)) return NaN;
  return Math.cos(p + a) ** 2 / n;
}

// ---------- Druckflächen (ErddruckBerechnung) ----------

// Angriffstiefe einer linearen Druckfläche ab ihrer Oberkante (Trapez); bei Summe 0 die Mitte
export function linearCentroid(eTop, eBottom, h) {
  if (h <= 0) return 0;
  const sum = eTop + eBottom;
  if (Math.abs(sum) <= 1e-9) return h / 2;
  return (h * (eTop + 2 * eBottom)) / (3 * sum);
}

// Kraft der positiven Fläche einer linearen Verteilung (Zug wird nicht angesetzt)
export function positiveResultant(eTop, eBottom, h) {
  if (h <= 0) return 0;
  if (eTop <= 0 && eBottom <= 0) return 0;
  if (eTop >= 0 && eBottom >= 0) return 0.5 * (eTop + eBottom) * h;
  if (eTop < 0 && eBottom > 0) {
    const yZero = h * ((0 - eTop) / (eBottom - eTop));
    return 0.5 * eBottom * Math.max(0, h - yZero);
  }
  const hPos = h * (eTop / (eTop - eBottom));
  return 0.5 * eTop * hPos;
}

// Angriffstiefe der positiven Fläche ab Oberkante (0, wenn keine positive Fläche)
export function positiveCentroid(eTop, eBottom, h) {
  if (h <= 0) return 0;
  if (eTop <= 0 && eBottom <= 0) return 0;
  if (eTop >= 0 && eBottom >= 0) return linearCentroid(eTop, eBottom, h);
  if (eTop < 0 && eBottom > 0) {
    const yZero = h * ((0 - eTop) / (eBottom - eTop));
    return yZero + (Math.max(0, h - yZero) * 2) / 3;
  }
  const hPos = h * (eTop / (eTop - eBottom));
  return hPos / 3;
}

// Kern einer Teilschicht (ErddruckTeilschicht.Berechne): Ordinaten, Rechteck, Dreieck, Kohäsion
export function pressureKernel(K, gammaEff, h, eTop, c = 0) {
  const eBottom = eTop + K * gammaEff * h;
  const rect = eTop * h;
  const tri = Math.max(0, 0.5 * (eBottom - eTop) * h);
  const sigmaC = c > 0 && K > 0 && h > 0 ? 2 * c * Math.sqrt(K) : 0;
  return { eTop, eBottom, rect, tri, Egross: rect + tri, sigmaC, Ec: sigmaC * h };
}

// Zerlegung einer Horizontalkraft mit dem Kraftwinkel θ (KraeftepolygonBerechnung.Zerlege)
export function decompose(Eh, thetaDeg) {
  const t = rad(thetaDeg);
  const cos = Math.cos(t);
  if (!Number.isFinite(Eh) || !Number.isFinite(cos) || Math.abs(cos) <= 1e-9) return { ok: false, E: null, Ev: null };
  const E = Eh / cos;
  return { ok: true, E, Ev: E * Math.sin(t) };
}

// Verwendete Ordinate einer Seite in der Tiefe z (z. B. für die überlagerte Darstellung). An einer Grenze zweier
// Teilschichten liefert preferLower = true den Wert der unteren, sonst der oberen Teilschicht (einseitige Werte,
// der Sprung bleibt erhalten). Ausserhalb der Teilschichten 0.
export function ordinateAt(side, z, preferLower = true) {
  if (!side || !Array.isArray(side.parts)) return 0;
  const hits = side.parts.filter((item) => z >= item.top - EPS && z <= item.bottom + EPS);
  if (!hits.length) return 0;
  const part = preferLower ? hits[hits.length - 1] : hits[0];
  const ratio = part.h > 0 ? Math.min(1, Math.max(0, (z - part.top) / part.h)) : 0;
  return part.pTop + (part.pBottom - part.pTop) * ratio;
}

// ---------- Profil ----------

// Unterste Schicht bis zur Zieltiefe fortsetzen (Desktop: h der letzten Schicht = Rest bis Zieltiefe, wenn > 0)
function stackProfile(layers, start, target, continueLast) {
  const items = [];
  let top = start;
  layers.forEach((layer, index) => {
    items.push({ layer, nr: index + 1, top, h: layer.h, enteredBottom: top + layer.h });
    top += layer.h;
  });
  if (continueLast && items.length) {
    const last = items[items.length - 1];
    const rest = target - last.top;
    if (rest > 0) last.h = rest;
  }
  const covered = items.length ? items[items.length - 1].top + items[items.length - 1].h : start;
  return { items, covered };
}

// Teilung am GWS (EingabeSchichten.FuegeSchichtNachGrundwasserHinzu); piece 0 ungeteilt, 1 trocken, 2 nass (sideParts zählt
// neu, wenn auch der Mindesterddruck teilt).
// target = Ende des Rechenfensters: Liegt der GWS erst dort oder darunter, teilt er im Fenster keine Schicht
function splitAtGws(items, level, target) {
  const gws = level !== null && level < target - EPS ? level : null;
  const pieces = [];
  for (const item of items) {
    const top = item.top;
    const bottom = item.top + item.h;
    const gamma = item.layer.gamma;
    const wetGamma = Math.max(0, gamma - GAMMA_W);
    const base = { layer: item.layer, nr: item.nr, enteredBottom: item.enteredBottom };
    if (gws === null || bottom <= gws + EPS) {
      pieces.push({ ...base, top, bottom, piece: 0, wet: false, gammaEff: gamma });
    } else if (top >= gws - EPS) {
      pieces.push({ ...base, top, bottom, piece: 0, wet: true, gammaEff: wetGamma });
    } else {
      pieces.push({ ...base, top, bottom: gws, piece: 1, wet: false, gammaEff: gamma });
      pieces.push({ ...base, top: gws, bottom, piece: 2, wet: true, gammaEff: wetGamma });
    }
  }
  return pieces;
}

const overlap = (top, bottom, from, to) => Math.max(0, Math.min(bottom, to) - Math.max(top, from));

// ---------- Teilschichten rechnen ----------

// Tiefe unter der Oberkante eines Stücks, in der Erddruck mit Kohäsion und Mindesterddruck gleich gross sind:
// K·σ_v − 2·c·√K = K_min·σ_v → σ_v = 2·c·√K / (K − K_min). Darüber gilt der Mindesterddruck, darunter der Erddruck mit
// Kohäsion. null: keine Kreuzung im Stück (bei φ ≥ 40° nie, dann ist K ≤ K_min)
function minCrossing(K, Kmin, c, sv, gammaEff, h) {
  if (!(K > Kmin && c > 0 && gammaEff > 0)) return null;
  const y = ((2 * c * Math.sqrt(K)) / (K - Kmin) - sv) / gammaEff;
  return y > MIN_PIECE && y < h - MIN_PIECE ? y : null;
}

// Kohäsionsbeiwert vor der Wand (Form nach DIN 4085, am Gleitkeil geprüft), mit den Vorzeichen der Eingabe und |δ_p|; ab 90°
// kein Vergleich möglich. Nur für die Hinweise – gerechnet wird mit 2·√K_ph
export function cohesionCoefPassive({ alpha, beta, phi, delta }) {
  const [a, b, d] = [Number(alpha) || 0, Number(beta) || 0, Math.abs(Number(delta) || 0)];
  if (phi + a + d + b >= 90 - EPS) return Infinity;
  return (2 * Math.cos(rad(a + b)) * Math.cos(rad(phi)) * Math.cos(rad(a + d))) / ((1 - Math.sin(rad(phi + a + d + b))) * Math.cos(rad(a)));
}
// Hinweis bei α_p ≤ −10° und c > 0 (Entscheid 26.12.2026): nur wo 2·c·√K_ph den Erdwiderstand wirklich überschätzt – steigt das
// Gelände vor der Wand an, kann der genaue Beiwert auch grösser sein (Gleitkeil φ = 30°, α_p = −10°, β_p = 10°: 4 % grösser)
export const passiveTiltCohesion = ({ alpha, beta, phi, delta, c, K }) => Number(alpha) <= -PASSIVE_TILT_WARN + 1e-9 && Number(c) > 0 && K > 0
  && cohesionCoefPassive({ alpha, beta, phi, delta }) < 2 * Math.sqrt(K);

function finishSide(kind, parts, top, bottom) {
  let E = 0;
  let Egross = 0;
  let Ec = 0;
  let moment = 0;
  let phiH = 0;
  let hSum = 0;
  for (const part of parts) {
    E += part.E;
    Egross += part.Egross;
    Ec += part.Ec;
    moment += part.E * part.z;
    if (part.h > 0) {
      phiH += part.phi * part.h;
      hSum += part.h;
    }
  }
  return {
    kind, parts, top, bottom,
    E, Egross, Ec,
    z: E > 1e-12 ? moment / E : null,
    phiMean: hSum > 0 ? phiH / hSum : 0,
    hSum,
  };
}

// Teilschichten einer Seite: Stücke aus splitAtGws im Fenster [from, to], σ_v beginnt mit load. Aktiv mit Kohäsion und
// Mindesterddruck: an der Kreuzung der beiden Linien geteilt, in jeder Tiefe gilt so der grössere Druck.
// coefOf(piece) → Beiwerte oder null (Beiwert nicht definiert: das Stück fehlt, seine Last zählt weiter)
function sideParts(kind, pieces, from, to, load, coefOf) {
  const parts = [];
  const count = new Map(); // Teile je Bodenschicht, auch ausserhalb des Fensters
  const next = (piece) => {
    const n = (count.get(piece.nr) || 0) + 1;
    count.set(piece.nr, n);
    return n;
  };
  let sv = load;
  for (const piece of pieces) {
    const h = overlap(piece.top, piece.bottom, from, to);
    if (!(h > EPS)) {
      next(piece);
      continue;
    }
    const top = Math.max(piece.top, from);
    const coef = coefOf(piece);
    const c = Math.max(0, Number(piece.layer.c) || 0);
    const y = coef && kind === 'active' && coef.Kmin > 0 ? minCrossing(coef.K, coef.Kmin, c, sv, piece.gammaEff, h) : null;
    const cuts = y === null ? [[top, top + h]] : [[top, top + y], [top + y, top + h]];
    cuts.forEach(([a, b], i) => {
      const n = next(piece);
      if (!coef) return;
      const part = makePart(kind, piece, a, b, sv + piece.gammaEff * (a - top), coef);
      part.piece = n;
      part.cutBelow = i < cuts.length - 1 ? 'min' : piece.piece === 1 && b >= piece.bottom - EPS ? 'gws' : null;
      part.aboveGws = piece.piece === 1;
      parts.push(part);
    });
    sv += piece.gammaEff * h;
  }
  for (const part of parts) if (count.get(part.nr) === 1) part.piece = 0;
  return parts;
}

// Aktive Seite ohne die Auflast q (Stützmauer: Sohldruck ohne veränderliche Auflast): dieselben Schichten, σ_v um q
// kleiner. Die Kreuzung mit dem Mindesterddruck liegt dann tiefer, die Teile sind darum andere als mit q.
export function activeWithoutLoad(side, q) {
  if (!side.parts.length) return side;
  const pieces = [];
  let coef = null;
  const coefs = new Map();
  let joined = false; // der vorige Teil endete nur an der Kreuzung
  for (const p of side.parts) {
    if (joined) {
      pieces[pieces.length - 1].bottom = p.bottom;
    } else {
      coef = { K: p.K, Kexact: p.Kexact, Kmin: p.Kmin, alpha: p.alpha, beta: p.beta, deltaRatio: p.deltaRatio, delta: p.delta };
      const piece = {
        layer: { id: p.layerId, gamma: p.gamma, phi: p.phi, c: p.c }, nr: p.nr, enteredBottom: p.enteredBottom,
        top: p.top, bottom: p.bottom, piece: p.aboveGws ? 1 : p.wet && p.piece > 1 ? 2 : 0, wet: p.wet, gammaEff: p.gammaEff,
      };
      // Der trockene Teil liegt über der Oberkante der Ebene (Stützmauer, β < 0): Der erste Teil heisst trotzdem 2.2
      if (piece.piece === 2 && !pieces.some((o) => o.nr === p.nr)) pieces.push({ ...piece, piece: 1, top: p.top, bottom: p.top });
      pieces.push(piece);
      coefs.set(piece, coef);
    }
    joined = p.cutBelow === 'min';
  }
  const [top, bottom] = [side.parts[0].top, side.parts[side.parts.length - 1].bottom];
  const load = side.parts[0].sv - q;
  return finishSide(side.kind, sideParts('active', pieces, top, bottom, load, (piece) => coefs.get(piece)), top, bottom);
}

// Eine Teilschicht zwischen den Tiefen top und bottom: piece aus splitAtGws, σ_v an der Oberkante, Beiwerte
function makePart(kind, piece, top, bottom, sv, coef) {
  const h = bottom - top;
  const layer = piece.layer;
  const c = kind === 'atRest' ? 0 : Math.max(0, Number(layer.c) || 0);
  const K = coef.K;
  const kern = pressureKernel(K, piece.gammaEff, h, K * sv, c);
  const part = {
    layerId: layer.id, nr: piece.nr, piece: 0, cutBelow: null, aboveGws: false,
    top, bottom, h,
    continued: bottom > piece.enteredBottom + EPS,
    enteredBottom: piece.enteredBottom,
    gamma: layer.gamma, gammaEff: piece.gammaEff, wet: piece.wet,
    phi: layer.phi, c,
    alpha: coef.alpha, beta: coef.beta, deltaRatio: coef.deltaRatio, delta: coef.delta,
    K, Kexact: coef.Kexact, Kmin: null,
    sv,
    eTop: kern.eTop, eBottom: kern.eBottom, rect: kern.rect, tri: kern.tri, Egross: kern.Egross,
    sigmaC: kern.sigmaC, Ec: kern.Ec,
    net: null, min: null, governs: 'gross',
    E: kern.Egross, zRel: linearCentroid(kern.eTop, kern.eBottom, h), z: 0,
    pTop: kern.eTop, pBottom: kern.eBottom,
  };

  if (kind === 'active' && c > 0) {
    const nTop = kern.eTop - kern.sigmaC;
    const nBottom = kern.eBottom - kern.sigmaC;
    let t0 = null;
    if (piece.gammaEff > 0 && K > 0) {
      // Druckbeginn mit der Wichte der Teilschicht (ErddruckAusgabe.FuegeAktiveDruckbeginnDurchKohaesionHinzu)
      const value = (2 * c * Math.sqrt(K) - kern.eTop) / (piece.gammaEff * K);
      if (value > 1e-6 && value < h - 1e-6) t0 = value;
    }
    part.net = {
      top: nTop, bottom: nBottom,
      E: positiveResultant(nTop, nBottom, h), zRel: positiveCentroid(nTop, nBottom, h),
      tension: nTop < 0 || nBottom < 0, t0,
    };
    part.governs = 'net';
    part.E = part.net.E;
    part.zRel = part.net.zRel;
    part.pTop = nTop;
    part.pBottom = nBottom;
    // Der Mindesterddruck gilt in der ganzen Teilschicht oder gar nicht: sideParts hat an der Kreuzung geteilt
    if (Number.isFinite(coef.Kmin) && coef.Kmin > 0 && K > 0) {
      part.Kmin = coef.Kmin;
      const mTop = Math.max(0, (kern.eTop / K) * coef.Kmin);
      const mBottom = Math.max(0, (kern.eBottom / K) * coef.Kmin);
      part.min = { top: mTop, bottom: mBottom, E: positiveResultant(mTop, mBottom, h), zRel: positiveCentroid(mTop, mBottom, h) };
      if (part.min.E > 1e-9 && part.min.E > part.net.E) {
        part.governs = 'min';
        part.E = part.min.E;
        part.zRel = part.min.zRel;
        part.pTop = mTop;
        part.pBottom = mBottom;
      }
    }
  } else if (kind === 'passive' && c > 0) {
    const nTop = kern.eTop + kern.sigmaC;
    const nBottom = kern.eBottom + kern.sigmaC;
    part.net = { top: nTop, bottom: nBottom, E: positiveResultant(nTop, nBottom, h), zRel: positiveCentroid(nTop, nBottom, h) };
    part.governs = 'net';
    part.E = part.net.E;
    part.zRel = part.net.zRel;
    part.pTop = nTop;
    part.pBottom = nBottom;
  }
  part.z = part.top + part.zRel;
  return part;
}

// ---------- Hauptfunktion ----------

const fieldBlocks = (issue, model, ctx) => {
  const field = String(issue.field || '');
  if (field === 'layer.ME' || field.startsWith('wall.') || field.startsWith('sheetPile.') || field === 'qCategory') return false;
  if (field === 'T') return !ctx.tOverride && !ctx.atRest;
  if (field === 'alphaP' || field === 'betaP' || field === 'pSole') return ctx.passiveUsed;
  if (field.startsWith('layer.') && issue.id !== undefined) {
    const layer = model.layers.find((item) => item.id === issue.id);
    if (layer && layer.side === 'passive') return ctx.passiveUsed;
  }
  return true;
};

// options.T überschreibt model.T (die Stützmauer setzt T aus ihrer Geometrie).
// options.plane (nur Stützmauer, retaining-wall.js wallEarthPressureOptions): Erddruck auf der lotrechten Ebene durch das
// Fersenende. { top, alpha, ... }: top = Tiefe der Oberkante der Ebene unter OK Gelände an der Wand (negativ, wenn das
// Gelände ansteigt), alpha = Neigung der Ebene (0). Die Tiefen bleiben auf OK Gelände an der Wand bezogen: Die oberste
// Schicht beginnt bei z = top (bzw. wird oben gekürzt), GWS, H und T bleiben, wie sie sind. ep.plane gibt das Objekt zurück.
// options.activeBottom / options.passiveBottom (nur Stützmauer mit geneigter Sohle bzw. Schubnocke): Unterkante der
// aktiven bzw. passiven Druckfigur als Tiefe unter OK Gelände [m] statt H + T – aktiv bis zur Fersenunterkante, passiv
// bis zur Spornunterkante bzw. Nockenunterkante. ep.T bleibt die Einbindetiefe an der Spornspitze; ep.bottomActive und
// ep.bottomPassive nennen die verwendeten Tiefen. Der Netto-Wasserdruck reicht bis zur Spornspitze (H + T); darunter
// wirkt bis zur aktiven Unterkante der volle Wasserdruck von hinten (Teil mit below: true).
// options.passiveTop (nur Stützmauer, fallendes Gelände vor der Mauer, β_p < 0): Tiefe des Geländes an der Spornspitze
// unter OK Gelände an der Wand [m], ≥ H. Der Erdwiderstand beginnt erst dort (darüber ist Luft, ohne Vorlast aus Boden);
// die Schichten bleiben ab H gestapelt. ep.passive.top nennt den Beginn, ep.passive.pieces die Teilschichten ab H (für
// das Gewicht der Erde über dem Sporn). Prüfrunde 10.12.2026: vorher begann E_ph auf der Höhe des Geländes an der Wand.
export function computeEarthPressure(model, options = {}) {
  const errors = [];
  const warnings = [];
  const issues = inputIssues(model);
  const mode = MODES.includes(model.mode) ? model.mode : 'earth';
  const atRest = mode === 'atRest';
  const tOverride = options.T !== undefined && options.T !== null;
  const tRaw = tOverride ? Number(options.T) : model.T;
  const H = model.H;
  const T = atRest || !Number.isFinite(tRaw) ? 0 : Math.max(0, tRaw);
  const gws = Number.isFinite(model.gws) ? model.gws : null;
  const q = Number.isFinite(model.q) ? model.q : 0;
  const pSole = Number.isFinite(model.pSole) ? Math.max(0, model.pSole) : 0;
  const deltaRatio = ratioNumber(model.delta);
  const passiveRatio = passiveRatioOf(model);
  const passiveSigned = passiveRatio > 0 ? -passiveRatio : 0; // δ_p/φ mit Vorzeichen, ohne „−0“
  const depthOption = (value) => (!atRest && value !== undefined && value !== null && Number.isFinite(Number(value)) ? Math.max(H, Number(value)) : null);
  const activeLow = depthOption(options.activeBottom);
  const passiveLow = depthOption(options.passiveBottom);
  const bottomActive = atRest ? H : activeLow !== null ? activeLow : H + T;
  const bottomPassive = passiveLow !== null ? passiveLow : H + T;
  const passiveUsed = !atRest && (passiveLow !== null ? passiveLow - H > EPS : T > EPS);
  const passiveTopIn = depthOption(options.passiveTop);
  const passiveTop = passiveTopIn !== null ? Math.min(passiveTopIn, bottomPassive) : H;
  // Höhe des Netto-Wasserdrucks unter der Sohle: T (bis zur Spornspitze; darunter bei activeBottom der volle Wasserdruck)
  const waterBelow = T;
  const planeIn = !atRest && options.plane && typeof options.plane === 'object' && Number.isFinite(options.plane.top) ? options.plane : null;
  const activeTop = planeIn ? Math.min(planeIn.top, bottomActive) : 0;

  const ep = {
    ok: false, errors, warnings, issues,
    mode, H, T, gws, q, pSole, deltaRatio,
    bottomActive, bottomPassive, activeTop, alpha: null, plane: planeIn ? { ...planeIn } : null,
    active: null, passive: null, atRest: null,
    water: null,
    polygon: { active: null, passive: null, atRest: null },
    ratio: null,
  };

  const blocking = issues.filter((issue) => fieldBlocks(issue, model, { tOverride, atRest, passiveUsed }));
  if (tOverride && !Number.isFinite(tRaw)) blocking.push({ code: 'valueRange', field: 'T' });
  if (blocking.length) {
    errors.push({ code: 'epInputInvalid', params: { count: blocking.length } });
    return ep;
  }

  // Aktives Profil (Fortsetzung, GWS-Teilung)
  const act = stackProfile(activeLayers(model), 0, bottomActive, model.continueLast !== false);
  // Ebene durch das Fersenende: Bei ansteigendem Gelände reicht die oberste Schicht bis zur Oberkante der Ebene hinauf
  if (activeTop < 0 && act.items.length) {
    act.items[0].top = activeTop;
    act.items[0].h -= activeTop;
  }
  if (model.continueLast === false && act.covered < bottomActive - EPS) {
    errors.push({ code: 'epActiveProfileShort', params: { depth: bottomActive, value: act.covered } });
    return ep;
  }
  const activePieces = splitAtGws(act.items, gws, bottomActive);

  // Passives Profil: eigene Schichten ab der Sohle, sonst Aktivprofil (Spundwand bzw. passiveFromActive)
  const ownPassive = passiveLayers(model);
  let passivePieces = null;
  let passiveSource = 'none';
  if (passiveUsed) {
    if (ownPassive.length) {
      passiveSource = 'own';
      const pas = stackProfile(ownPassive, H, bottomPassive, model.continueLast !== false);
      if (model.continueLast === false && pas.covered < bottomPassive - EPS) {
        errors.push({ code: 'epPassiveProfileShort', params: { depth: bottomPassive, value: pas.covered } });
        return ep;
      }
      passivePieces = splitAtGws(pas.items, gws, bottomPassive);
      if (model.passiveFromActive) warnings.push({ code: 'epPassiveFromActiveIgnored', params: {} });
    } else if (mode === 'sheetPile' || model.passiveFromActive) {
      passiveSource = 'active';
      // Profil bis zur passiven Unterkante stapeln und dort teilen: Bei der Stützmauer reicht die passive Figur tiefer (Schubnocke)
      // oder weniger tief (geneigte Sohle) als die aktive; mit den aktiven Teilen stünde vorn eine Teilung, die es dort nicht gibt
      passivePieces = splitAtGws(stackProfile(activeLayers(model), 0, bottomPassive, model.continueLast !== false).items, gws, bottomPassive);
    } else {
      passivePieces = [];
      // Erddruck: Der Text sagt, was zu tun ist (Entscheid des Nutzers vom 25.12.2026). Die Stützmauer hat kein Feld T
      warnings.push({ code: 'epNoPassiveLayers', params: mode === 'earth' ? { T } : {} });
    }
  }
  if (atRest) {
    const ignored = model.layers.some((layer) => layer.side === 'passive') || (Number.isFinite(model.T) && model.T > 0);
    if (ignored) warnings.push({ code: 'epAtRestNoPassive', params: {} });
    if ((Number(model.alpha) || 0) !== 0 || (Number(model.beta) || 0) !== 0) warnings.push({ code: 'epAtRestAngles', params: {} });
    if (activeLayers(model).some((layer) => layer.c > 0)) warnings.push({ code: 'epAtRestCohesion', params: {} });
  }

  // Beiwerte je Bodenschicht (einmal je Schicht, Fehler einmal je Schicht)
  // Ruhedruck: senkrechte Wand. Das Feld α ist dort ausgeblendet, ein Wert aus einer anderen Berechnung zählt nicht
  const alpha = atRest ? 0 : planeIn && Number.isFinite(planeIn.alpha) ? planeIn.alpha : Number(model.alpha) || 0;
  ep.alpha = alpha;
  const beta = Number(model.beta) || 0;
  // β in allen aktiven Schichten (Standard, wie das Skript Kap. 10) oder nur in der obersten (model.betaAllLayers aus)
  const betaAll = model.betaAllLayers !== false;
  const betaOf = (piece) => (betaAll || piece.nr === 1 ? beta : 0);
  const alphaP = Number(model.alphaP) || 0;
  const betaP = Number(model.betaP) || 0;
  const coefCache = new Map();
  const coefFor = (kind, piece) => {
    const key = `${kind}|${piece.layer.id}`;
    if (coefCache.has(key)) return coefCache.get(key);
    const phi = piece.layer.phi;
    let coef;
    if (kind === 'atRest') {
      coef = { K: jakyK0(phi), Kexact: 1 - Math.sin(rad(phi)), alpha: null, beta: null, deltaRatio: null, delta: null, Kmin: null };
    } else if (kind === 'active') {
      const b = betaOf(piece); // β für alle bzw. nur die ganze oberste aktive Bodenschicht
      const Kexact = coulombKah({ alpha, beta: b, phi, deltaRatio });
      coef = { K: roundK(Kexact), Kexact, alpha, beta: b, deltaRatio, delta: deltaRatio * phi, Kmin: null };
      if ((Number(piece.layer.c) || 0) > 0 && model.minPressure) {
        const Kmin = roundK(coulombKah({ alpha, beta: b, phi: MIN_PHI, deltaRatio }));
        if (Number.isFinite(Kmin) && Kmin > 0) {
          coef.Kmin = Kmin;
          if (phi > MIN_PHI) warnings.push({ code: 'epMinPressurePhiHigh', params: { layer: piece.nr, phi } });
        } else {
          warnings.push({ code: 'epMinPressureUndefined', params: { layer: piece.nr, phi: MIN_PHI } });
        }
      }
    } else {
      const Kexact = coulombKph({ alpha: alphaP, beta: betaP, phi, deltaRatio: passiveRatio });
      coef = { K: roundK(Kexact), Kexact, alpha: alphaP, beta: betaP, deltaRatio: passiveSigned, delta: passiveSigned * phi, Kmin: null };
      // Wand vor der Baugrube nach vorn geneigt: Die ebene Gleitfläche überschätzt K_ph (φ = 30°: 5.40 statt rund 4.9 bei α_p = 10°,
      // 7.96 statt rund 6.3 bei 20°); der Text nennt den Wert der senkrechten Wand. Zurückgeneigt mit Kohäsion: 2·c·√K_ph ist zu gross
      if (alphaP >= PASSIVE_TILT_WARN - 1e-9 && coef.K > 0) {
        const upright = roundK(coulombKph({ alpha: 0, beta: betaP, phi, deltaRatio: passiveRatio }));
        warnings.push({ code: 'epPassiveTilt', params: { layer: piece.nr, phi, alpha: alphaP, value: coef.K, upright } });
      }
      if (passiveTiltCohesion({ ...coef, phi, c: piece.layer.c })) {
        warnings.push({ code: 'epPassiveTiltCohesion', params: { layer: piece.nr, alpha: alphaP, c: Number(piece.layer.c) } });
      }
      if (phi > PASSIVE_PHI_WARN && passiveRatio > 0) warnings.push({ code: 'epPassivePhiHigh', params: { layer: piece.nr, phi } });
      // Gelände vor der Wand steigt mit φ/2 oder mehr: Die ebene Gleitfläche nach Coulomb überschätzt K_ph, der Text nennt den Wert
      // bei ebenem Gelände. Steiler als φ: Die Formel bleibt rechenbar, K_ph wächst aber ins Unsinnige (φ = 32.5°, β_p = 40°: 157).
      // Bindiger Boden kann so steil stehen, aber nur bis zu einer gewissen Höhe: Hinweis mit eigenem Text und K_ph bei ebenem
      // Gelände zum Vergleich (Änderungsprüfung 20.12.2026: „nichtbindig“ war bei c > 0 falsch; ohne Hinweis stand φ = 10°,
      // c = 0.5, β_p = 15° grün mit E_ph/E_ah 1.81, eben wären es 1.32)
      if (passiveRises(betaP, phi) && coef.K > 0) {
        const c = Number(piece.layer.c) || 0;
        const flat = roundK(coulombKph({ alpha: alphaP, beta: 0, phi, deltaRatio: passiveRatio }));
        warnings.push({ code: 'epPassiveSteep', params: { layer: piece.nr, phi, beta: betaP, value: coef.K, c, flat } });
      }
    }
    if (!(coef.K > 0)) {
      coef = null;
      const params = kind === 'passive'
        ? { side: 'passive', layer: piece.nr, phi, alpha: alphaP, beta: betaP }
        : { side: 'active', layer: piece.nr, phi, alpha, beta: betaOf(piece) };
      errors.push({ code: 'epKUndefined', params });
    }
    coefCache.set(key, coef);
    return coef;
  };

  // Aktive Seite bzw. Ruhedruck
  {
    const kind = atRest ? 'atRest' : 'active';
    // Fenster ab der Oberkante (0, mit der Ebene durch das Fersenende activeTop); Boden über der Ebene belastet sie nicht
    const parts = sideParts(kind, activePieces, activeTop, bottomActive, q, (piece) => coefFor(kind, piece));
    const side = finishSide(kind, parts, activeTop, bottomActive);
    if (atRest) ep.atRest = side;
    else ep.active = side;
  }

  // Passive Seite (Vorlast ab der Sohle: p_Sohle + Σ γ·h im Fenster H … Oberkante)
  if (passiveUsed) {
    const parts = sideParts('passive', passivePieces, passiveTop, bottomPassive, pSole, (piece) => coefFor('passive', piece));
    ep.passive = finishSide('passive', parts, passiveTop, bottomPassive);
    if (mode === 'earth' && pSole > 0 && ep.passive.E > 0) warnings.push({ code: 'epSoleLoad', params: { value: pSole } });
    ep.passive.source = passiveSource;
    // Teilschichten ab H (ohne den Beginn passiveTop): Grundlage für das Erdgewicht über dem Sporn
    ep.passive.pieces = passivePieces
      .map((piece) => ({ piece, h: overlap(piece.top, piece.bottom, H, bottomPassive) }))
      .filter((item) => item.h > EPS)
      .map(({ piece, h }) => ({
        layerId: piece.layer.id, nr: piece.nr, piece: piece.piece, top: Math.max(piece.top, H), h,
        gamma: piece.layer.gamma, gammaEff: piece.gammaEff, wet: piece.wet,
      }));
  }

  // Netto-Wasserdruck (γ_w = 10)
  if (gws !== null && gws < bottomActive - EPS) {
    const hw = Math.max(0, H - gws);
    const parts = [];
    if (hw > EPS) {
      const e = GAMMA_W * hw;
      parts.push({ top: gws, bottom: H, eTop: 0, eBottom: e, E: 0.5 * e * hw, zRel: (2 * hw) / 3, z: gws + (2 * hw) / 3 });
      if (!atRest && waterBelow > EPS) parts.push({ top: H, bottom: H + waterBelow, eTop: e, eBottom: e, E: e * waterBelow, zRel: waterBelow / 2, z: H + waterBelow / 2 });
    }
    // Stützmauer mit geneigter Sohle (activeBottom): unter der Spornspitze (H + T) fehlt der Gegendruck von vorn – dort
    // wirkt der volle Wasserdruck γ_w·(z − GWS) bis zur Fersenunterkante (Teil below, auch ohne Wasser über H). Den
    // waagrechten Anteil des Wasserdrucks auf die schiefe Sohle zieht die Stützmauer mit dem Sohlwasserdruck U ab.
    const toe = H + T;
    if (!atRest && activeLow !== null && activeLow > toe + EPS) {
      const top = Math.max(toe, gws);
      const h = activeLow - top;
      if (h > EPS) {
        const eTop = GAMMA_W * (top - gws);
        const eBottom = GAMMA_W * (activeLow - gws);
        const zRel = eTop + eBottom > 0 ? (h * (eTop + 2 * eBottom)) / (3 * (eTop + eBottom)) : h / 2;
        parts.push({ top, bottom: activeLow, eTop, eBottom, E: 0.5 * (eTop + eBottom) * h, zRel, z: top + zRel, below: true });
      }
    }
    const E = parts.reduce((sum, part) => sum + part.E, 0);
    const moment = parts.reduce((sum, part) => sum + part.E * part.z, 0);
    ep.water = { gws, hw, gammaW: GAMMA_W, parts, E, z: E > 1e-12 ? moment / E : null };
  }

  // Kräfteparallelogramme: Zerlegung je Teilschicht, E_v = Σ E_h,i · tan(δ_i − α) mit δ_i = δ/φ · φ_i der Schicht
  // (Web; die Desktop-App zerlegt Σ E_h mit einem höhengewichteten φ_m). Wo der Mindesterddruck gilt, ist δ_i = δ/φ · 40° wie im
  // Beiwert. Wasser hat keine Reibung: Es drückt rechtwinklig auf die Wandfläche, sein senkrechter Anteil ist W · tan(−α).
  const waterE = ep.water ? ep.water.E : 0;
  const polygon = (sideName, side, ratio, alphaDeg, withWaterE) => {
    if (!side || !(side.Egross > 0 || side.E > 0 || withWaterE > 0)) return null;
    const Eh = side.E + withWaterE;
    const withWater = Math.abs(withWaterE) > 1e-9;
    const Ehw = side.E;
    const items = [];
    let Evw = 0;
    for (const part of side.parts) {
      if (!(part.E > EPS)) continue;
      const min = part.governs === 'min';
      const phi = min ? MIN_PHI : part.phi;
      const delta = ratio * phi;
      const theta = delta - alphaDeg;
      const split = decompose(part.E, theta);
      if (!split.ok) {
        errors.push({ code: 'epPolygonSingular', params: { side: sideName, value: theta } });
        return null;
      }
      items.push({ nr: part.nr, piece: part.piece, layerId: part.layerId, Eh: part.E, phi, min, delta, theta, Ev: split.Ev });
      Evw += split.Ev;
    }
    // ein Teil mit δ_min und ein anderer mit δ: je Teil zerlegt, auch wenn beide Winkel zufällig gleich sind
    const mixed = Math.abs(ratio) > EPS && items.some((item) => item.min) && items.some((item) => !item.min);
    const uniform = !mixed && items.every((item) => Math.abs(item.theta - (items[0] ? items[0].theta : 0)) <= 1e-9);
    let theta = ratio * side.phiMean - alphaDeg; // ohne Bodenkraft (nur Wasser): Richtung aus φ_m
    if (items.length && uniform) theta = items[0].theta;
    else if (items.length) theta = (Math.atan2(Evw, Ehw) * 180) / Math.PI; // wirksame Neigung des Bodenanteils
    if (!items.length && !decompose(1, theta).ok) {
      errors.push({ code: 'epPolygonSingular', params: { side: sideName, value: theta } });
      return null;
    }
    const delta = theta + alphaDeg;
    const EvWater = withWater && alphaDeg ? withWaterE * Math.tan(rad(-alphaDeg)) : 0;
    const Ev = Evw + EvWater;
    const Ereib = Math.sqrt(Ehw * Ehw + Evw * Evw);
    const E = Math.sqrt(Eh * Eh + Ev * Ev);
    // φ zur gemeinsamen Neigung (Tabelle): das der Teilkräfte, sonst höhengewichtet
    const phiMean = items.length && uniform && Math.abs(ratio) > EPS ? items[0].phi : side.phiMean;
    return {
      Eh, phiMean, deltaRatio: ratio, delta, alpha: alphaDeg, theta,
      Ev, E, withWater, Ehw, Evw, Ewater: withWaterE, EvWater, Ereib, items, layered: !uniform,
    };
  };
  if (ep.active) ep.polygon.active = polygon('active', ep.active, deltaRatio, alpha, waterE);
  if (ep.passive) ep.polygon.passive = polygon('passive', ep.passive, passiveSigned, alphaP, 0);
  if (ep.atRest) ep.polygon.atRest = polygon('atRest', ep.atRest, 0, alpha, waterE);

  // E_ph / E_ah (aktiv inklusive Netto-Wasser wie Desktop)
  const pa = ep.polygon.active;
  const pp = ep.polygon.passive;
  // Boden vor der Wand, aber kein Erdwiderstand (γ′ = 0): Verhältnis 0, sonst fehlte das Urteil (30.12.2026). Ohne Boden vorn bleibt es beim Hinweis
  const Eph = pp ? pp.Eh : 0;
  if (pa && pa.Eh > 0 && (Eph > 0 || (model.mode === 'earth' && ep.passive && ep.passive.parts.length > 0))) {
    const required = Number.isFinite(model.ratioRequired) && model.ratioRequired > 0 ? model.ratioRequired : 1.35;
    const value = Eph / pa.Eh;
    ep.ratio = { Eph, Eah: pa.Eh, value, required, ok: value >= required };
  }

  ep.ok = errors.length === 0;
  return ep;
}
