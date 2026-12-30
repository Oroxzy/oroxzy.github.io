// Spundwand nach Kap. 8 (unverankert und einfach verankert) und Nachweis gegen hydraulischen Grundbruch. Mit
// sheetPile.method 'beam' rechnet statt der Tabelle ein Durchlaufträger mit 1 bis 5 Ankern (anchored-wall.js); W_erf,
// Profilvorschlag, Grundbruch und massgebende Tiefe sind dieselben.
// Läuft ohne DOM. Genaues Ergebnis-Schema: docs/web/schema-spundwand.md.
//
// Portiert aus der Desktop-App: ErddruckBerechnung (Falltyp, H', L, T, M, W), SpundwandBemessung (Zulässigkeit,
// Profilvorschlag), SpundwandWorkflow/SpundwandAusgabe (massgebende Tiefe, fail-closed), HydraulischerGrundbruch,
// ErdinatorEingabeSchichten.SpundwandBodenprofil (Bodenprofil bis zum Spundwandfuss).
//
// Unterschiede zur Desktop-App (bewusst):
// - Die Beiwerte α, β (Länge, Moment) und δ (Ankerkraft) kommen wie im Desktop aus der Tabelle Kap. 8
//   (js/kap8-table.js, seit 07.12.2026 im Web), nur für genaue Tabellenzeilen φ. Liegt φ zwischen zwei Zeilen, gibt
//   der Nutzer sie selbst ein (Desktop: keine Bemessung). δ als Tausenderwert (111) oder Zahl (0.111): Werte > 1 sind
//   Tausenderwerte wie im Desktop-Lader.
// - σ_zul je Stahlsorte ist eine Eingabe (Standard 160 / 180 / 240 N/mm²).
// - F_min des hydraulischen Grundbruchs auch als eigener Wert.
// - Kap. 8 gilt für senkrechte Wand und waagrechtes Gelände; die Desktop-App setzt α = β = α_p = β_p = 0 im
//   Spundwandmodus fest, das Web meldet einen Fehler, wenn sie nicht 0 sind.
// - W ≥ W_erf mit einer relativen Toleranz von 1e-9 (Rundung der Gleitkommazahlen); bei gleichem W gilt das zuerst
//   aufgeführte Profil der Serie (Desktop: zufällige Reihenfolge des Dictionary).
// - Die Einbindetiefe wird nicht still überschrieben: computeSheetPile rechnet mit model.T und meldet T_gov;
//   solveSheetPileDepth macht die automatische Übernahme der Desktop-App nach (höchstens 3 Schritte).
// - Einbindetiefe T_erf = L − min(H, H′) (Entscheid des Nutzers, Prüfrunde 26-12, Frage 10; Desktop: L − H): Bei
//   q < 10 kN/m² ist H′ < H, und L = γ_G·α·H′ gilt für eine Wand der Höhe H′ – mit L − H fehlten 0.5 m − q/γ. Bei
//   q ≥ 10 kN/m² bleibt T_erf = L − H (H′ ≥ H, sichere Seite).

import { GAMMA_W, STEELS, LIMITS, activeLayers, passiveLayers, isBeamWall, resizeAnchors } from './model.js';
import { computeAnchoredWall, soilDepth } from './anchored-wall.js';
import { PROFILES, PROFILE_UNIT } from './profiles.js';
import { KAP8 } from './kap8-table.js';
import './messages-sheet.js'; // meldet die Texte zu den Codes dieses Bereichs an (messages.js)

const EPS = 1e-9;
const ANGLE_FIELDS = ['alpha', 'beta', 'alphaP', 'betaP'];

export const FMIN = { fine: 1.78, coarse: 1.56 }; // hydraulischer Grundbruch: feinkörnig (siltig) / grobkörnig (kiesig)
export const ANCHOR_RATIO = 0.2; // einfach verankert: Anker auf 0.2·H unter OK Gelände
export const SIGMA_DEFAULT = { S240: 160, S270: 180, S355: 240 }; // N/mm²
// kleinste fiktive Höhe H′ (bei H′ < H), mit der die Tabellen nach Kap. 8 noch bemessen (A32R1): die 0.5 m Boden der Auflast
export const SHEET_HFICT_MIN = 0.5;
// Kleinere Wände [m] mit Auflast unter 10 kN/m²: Länge und Moment können zu klein sein (Hinweis, Entscheid 26.12.2026)
const SMALL_WALL = 3;
export const SHEET_Q_STANDARD = 10; // kN/m²: Auflast, für die die Beiwerte aus Kap. 8 gelten (dann H′ = H)
export const CASE_NEAR = 0.1; // m: GWS so nah an einer Fallgrenze → Hinweis spCaseNearBoundary

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const isEmpty = (value) => value === null || value === undefined || value === '';

// ---------- Grundwasserfall ----------

// Desktop ErddruckBerechnung.SpundwandFalltyp: 1 kein GWS oder GWS unter dem Spundwandfuss (> H + T);
// 2 H ≤ GWS ≤ H + T; 3 H/2 ≤ GWS < H; 4 GWS < H/2. 0 bei ungültiger Wandhöhe.
// Grenzen mit Toleranz EPS: 3.3 + 2.4 ergibt 5.699…, GWS 5.7 liegt dann trotzdem auf dem Fuss (Fall 2, nicht 1).
export function sheetPileCase(H, T, gws) {
  if (!(finite(H) && H > 0)) return 0;
  if (!finite(gws) || gws < 0) return 1;
  const toe = H + (finite(T) ? T : 0);
  if (gws > toe + EPS) return 1;
  if (gws >= H - EPS) return 2;
  if (gws >= H / 2 - EPS) return 3;
  return 4;
}

// GWS knapp an einer Fallgrenze (höchstens CASE_NEAR): { gws, boundary: 'H/2' | 'H' | 'H+T', depth, case, caseOther }
// oder null. Grenzen wie sheetPileCase: GWS < H/2 → 4, H/2 ≤ GWS < H → 3, H ≤ GWS ≤ H + T → 2, GWS > H + T → 1.
export function sheetPileCaseNear(H, T, gws) {
  if (!(finite(H) && H > 0) || !finite(gws) || gws < 0) return null;
  const toe = H + (finite(T) ? T : 0);
  const bounds = [
    { boundary: 'H/2', depth: H / 2, above: 4, below: 3 },
    { boundary: 'H', depth: H, above: 3, below: 2 },
    { boundary: 'H+T', depth: toe, above: 2, below: 1 },
  ];
  // nur Grenzen des gewählten Falls: Bei T = 0 fallen H und H + T zusammen, GWS knapp unter dem Fuss ist dann Fall 1
  // und gehört an die Grenze H + T (sonst bliebe der Hinweis aus)
  const kase = sheetPileCase(H, T, gws);
  let best = null;
  for (const b of bounds) {
    if (kase !== b.above && kase !== b.below) continue;
    const dist = Math.abs(gws - b.depth);
    if (dist <= CASE_NEAR + 1e-9 && (!best || dist < best.dist)) best = { ...b, dist };
  }
  if (!best) return null;
  return { gws, boundary: best.boundary, depth: best.depth, case: kase, caseOther: kase === best.above ? best.below : best.above };
}

// ---------- Bodenprofil bis zum Spundwandfuss ----------

// Wie Desktop SpundwandBodenprofil: Aktive Schichten ab OK Gelände übereinander. Gibt es eigene passive Schichten,
// enden die aktiven an der Sohle H und die passiven folgen ab H; sonst gilt das aktive Profil auch unter der Sohle.
// Eigene passive Schichten gehen auch mit „Passivprofil aus Aktivprofil“ vor, wie im Erddruck und in der Skizze
// (Prüfrunde 10.12.2026: die Desktop-Regel liess Bemessung und Grundbruch mit anderem Boden rechnen als gezeichnet). Mit continueLast reicht die unterste Schicht bis zur verlangten Tiefe.
// Liefert { layers: [ProfileLayer], ok, covered, depth }.
export function soilProfile(model, depth) {
  const H = model.H;
  const active = activeLayers(model);
  const passive = passiveLayers(model).filter((layer) => finite(layer.h) && layer.h > 0);
  const explicitPassive = passive.length > 0;
  const layers = [];
  const item = (layer, side, nr, top, bottom, enteredBottom) => ({
    layerId: layer.id, side, nr, top, bottom, h: bottom - top, enteredBottom, continued: false,
    gamma: layer.gamma, phi: layer.phi, c: finite(layer.c) ? layer.c : 0,
  });
  let z = 0;
  active.forEach((layer, index) => {
    if (!(finite(layer.h) && layer.h > 0)) return;
    const top = z;
    const bottom = z + layer.h;
    z = bottom;
    const end = explicitPassive ? Math.min(bottom, H) : bottom;
    if (end <= top + EPS) return;
    layers.push(item(layer, 'active', index + 1, top, end, bottom));
  });
  const extendTo = (target) => {
    const last = layers[layers.length - 1];
    if (!last || last.bottom >= target - EPS) return;
    last.bottom = target;
    last.h = last.bottom - last.top;
    last.continued = last.bottom > last.enteredBottom + EPS;
  };
  if (explicitPassive) {
    if (model.continueLast) extendTo(H);
    let top = H;
    passive.forEach((layer, index) => {
      layers.push(item(layer, 'passive', index + 1, top, top + layer.h, top + layer.h));
      top += layer.h;
    });
  }
  if (model.continueLast) extendTo(depth);
  let covered = 0;
  for (const layer of layers) {
    if (layer.bottom <= covered + EPS) continue;
    if (layer.top > covered + EPS) break;
    covered = Math.max(covered, layer.bottom);
  }
  return { layers, ok: covered >= depth - EPS, covered, depth };
}

// Zulässigkeit nach Kap. 8 (Desktop PruefeKapitel8Bodenkennwerte): bis zur Tiefe depth ein einheitlicher,
// kohäsionsloser Boden (gleiches φ und gleiche Gesamtwichte γ in allen Schichten, auch unter Wasser und auf der
// passiven Seite). Liefert { ok, phi, gamma, profile, error: { code, params } | null }.
export function kap8Soil(model, depth) {
  const profile = soilProfile(model, depth);
  const fail = (code, params = {}) => ({ ok: false, phi: null, gamma: null, profile, error: { code, params } });
  if (!profile.ok) return fail('spProfileGap', { depth, covered: profile.covered });
  let ref = null;
  let covered = 0;
  for (const layer of profile.layers) {
    if (layer.top >= depth - EPS) continue;
    const h = Math.min(layer.bottom, depth) - layer.top;
    if (h <= 0) continue;
    if (Math.abs(layer.c) > 1e-9) return fail('spCohesion', { side: layer.side, layer: layer.nr, c: layer.c });
    if (!ref) ref = layer;
    else if (Math.abs(layer.phi - ref.phi) > 1e-6 || Math.abs(layer.gamma - ref.gamma) > 1e-6) {
      return fail('spLayered', { side: layer.side, layer: layer.nr, phi: layer.phi, gamma: layer.gamma, phiRef: ref.phi, gammaRef: ref.gamma });
    }
    covered += h;
  }
  if (!ref || Math.abs(covered - depth) > 1e-9) return fail('spProfileGap', { depth, covered });
  return { ok: true, phi: ref.phi, gamma: ref.gamma, profile, error: null };
}

// ---------- Beiwerte (Nutzereingabe) ----------

const keyNumber = (value) => String(Number(value.toFixed(4)));

// Situation, für die die Beiwerte gelten: verankert?, Grundwasserfall, φ des Kap.-8-Bodens.
export function coefSituation(model) {
  const sp = model.sheetPile || {};
  const anchored = Boolean(sp.anchored);
  const kase = sheetPileCase(model.H, model.T, model.gws);
  const depth = (finite(model.H) ? model.H : 0) + (finite(model.T) ? model.T : 0);
  const soil = finite(model.H) && model.H > 0 && Array.isArray(model.layers) ? kap8Soil(model, depth) : { ok: false };
  const phi = soil.ok ? soil.phi : null;
  const need = anchored ? ['alpha', 'beta', 'delta'] : ['alpha', 'beta'];
  const key = `${anchored ? 'verankert' : 'unverankert'}|Fall ${kase}|phi ${phi === null ? '?' : keyNumber(phi)}`;
  return { anchored, case: kase, phi, need, key };
}

// Text-Schlüssel der Situation, z. B. 'unverankert|Fall 3|phi 30'. Die Oberfläche speichert ihn in
// model.sheetPile.coefFor, sobald der Nutzer Beiwerte eingibt oder bestätigt.
export const coefSituationKey = (model) => coefSituation(model).key;

// Beiwerte aus der Tabelle Kap. 8 für die Situation { anchored, case, phi }: nur genaue Zeilen φ (keine Interpolation,
// wie Skript und Desktop). Liefert { found, phi, row, case, anchored, alpha, beta, delta, deltaPerMille, rows };
// found = false, wenn Fall oder φ fehlen oder φ keine Tabellenzeile ist.
export const KAP8_PHI = KAP8.phi;
export function tableCoefficients(situation) {
  const s = situation || {};
  const kase = s.case;
  const phi = s.phi;
  const out = { found: false, phi: finite(phi) ? phi : null, row: -1, case: kase, anchored: Boolean(s.anchored), alpha: null, beta: null, delta: null, deltaPerMille: null, rows: KAP8.phi };
  if (!(kase >= 1 && kase <= 4) || !finite(phi)) return out;
  const row = KAP8.phi.findIndex((value) => Math.abs(value - phi) < 1e-6);
  if (row < 0) return out;
  const table = out.anchored ? KAP8.anchored : KAP8.cantilever;
  Object.assign(out, { found: true, row, alpha: table.alpha[row][kase - 1], beta: table.beta[row][kase - 1] });
  if (out.anchored) {
    out.deltaPerMille = KAP8.deltaPerMille[row][kase - 1];
    out.delta = out.deltaPerMille / 1000;
  }
  return out;
}

// Eingegebene Beiwerte lesen; δ > 1 gilt als Tausenderwert (111 → 0.111).
export function readCoefficients(sheetPile, need) {
  const sp = sheetPile || {};
  const input = { alpha: sp.coefAlpha, beta: sp.coefBeta, delta: sp.coefDelta };
  const coef = { alpha: null, beta: null, delta: null, deltaInput: isEmpty(sp.coefDelta) ? null : sp.coefDelta, deltaPerMille: false };
  const missing = [];
  const invalid = [];
  for (const name of need) {
    const raw = input[name];
    if (isEmpty(raw)) {
      missing.push(name);
      continue;
    }
    let value = typeof raw === 'number' ? raw : NaN;
    if (name === 'delta' && finite(value) && Math.abs(value) > 1) {
      value /= 1000;
      coef.deltaPerMille = true;
    }
    if (!finite(value) || value <= 0 || (name === 'delta' && value > 10)) {
      invalid.push(name);
      continue;
    }
    coef[name] = value;
  }
  return { coef, missing, invalid };
}

// ---------- Profilvorschlag ----------

const fits = (W, Wreq) => W >= Wreq - 1e-9 * Math.max(1, Math.abs(Wreq));

// Je Serie und Stahlsorte das kleinste Profil mit W ≥ W_erf (Desktop BerechneProfilvorschlaege).
// Wreq = { S240, S270, S355 } [cm³/m]. Liefert für jede Kombination einen Eintrag; name null = kein Profil reicht.
export function suggestProfiles(Wreq, list = PROFILES) {
  const series = [...new Set(list.map((profile) => profile.series))];
  const out = [];
  for (const name of series) {
    const members = list.filter((profile) => profile.series === name);
    for (const steel of STEELS) {
      const need = Wreq ? Wreq[steel] : null;
      let best = null;
      if (finite(need)) {
        for (const profile of members) if (fits(profile.W, need) && (!best || profile.W < best.W)) best = profile;
      }
      out.push({
        series: name, steel, Wreq: finite(need) ? need : null,
        name: best ? best.name : null, W: best ? best.W : null, unit: PROFILE_UNIT, source: best ? best.source : null,
        equal: best ? members.filter((profile) => profile !== best && profile.W === best.W).map((profile) => profile.name) : [],
      });
    }
  }
  return out;
}

// ---------- Hydraulischer Grundbruch ----------

// Kann sich Wasser unter der oberen Schicht stauen? Nicht unter sauberem Kies, nicht unter sauberem Sand über einer Schicht mit
// Feinanteil und nicht, wenn beide Zeilen derselbe Boden sind. Ohne Klasse bleibt es offen: Dann gilt der Hinweis
const CLEAN = { GW: 2, GP: 2, SW: 1, SP: 1 };
function mayConfine(upper, lower) {
  const clean = CLEAN[upper.soil] || 0;
  if (clean === 2 || (clean === 1 && lower.soil && !CLEAN[lower.soil])) return false;
  return !(upper.gamma === lower.gamma && upper.phi === lower.phi && (upper.c || 0) === (lower.c || 0) && (upper.soil || '') === (lower.soil || ''));
}

// Desktop HydraulischerGrundbruch.Berechne: nur bei 0 ≤ GWS < H. h_w = H − GWS, G' = Σ (γ − γ_w)·Δz über H … H + T,
// F = G' / (γ_w·h_w) ≥ F_min. Erforderliche Tiefe schichtweise aus Σ G' = F_min·γ_w·h_w; die unterste Schicht gilt
// darunter weiter; ohne γ' > 0 ist sie unendlich. ep (Erddruck) wird nicht gebraucht.
export function hydraulicFailure(model, ep = null) { // eslint-disable-line no-unused-vars
  const sp = model.sheetPile || {};
  const H = model.H;
  const T = model.T;
  const gws = model.gws;
  const soil = sp.soil === 'coarse' || sp.soil === 'custom' ? sp.soil : 'fine';
  const u = finite(sp.u) && sp.u > 0 ? sp.u : 0;
  const res = {
    needed: false, reason: null, valid: true, ok: true, errors: [], warnings: [],
    H, T, gws, gammaW: GAMMA_W, hw: 0, soil, Fmin: soil === 'custom' ? (finite(sp.Fmin) ? sp.Fmin : null) : FMIN[soil],
    layers: [], hSum: 0, gammaMean: null, phiMean: null, gammaEffMean: null, Gp: null, F: null,
    Greq: null, treq: null, treqInfinite: false, steps: [], length: null,
  };
  const fail = (code, params = {}) => {
    res.valid = false;
    res.ok = false;
    res.errors.push({ code, params });
    return res;
  };
  if (gws === null || gws === undefined) {
    res.reason = 'noGroundwater';
    return res;
  }
  if (!finite(H) || H <= 0) return fail('spValueInvalid', { name: 'H' });
  if (!finite(T) || T < 0) return fail('spValueInvalid', { name: 'T' });
  if (!finite(gws) || gws < 0) return fail('spValueInvalid', { name: 'gws' });
  if (gws >= H) {
    res.reason = 'belowSole';
    return res;
  }
  res.needed = true;
  res.hw = H - gws;
  if (!finite(res.Fmin) || res.Fmin <= 0) return fail('spHydFminInvalid', { value: sp.Fmin });
  const profile = soilProfile(model, H + T);
  if (!profile.ok) return fail('spProfileGap', { depth: H + T, covered: profile.covered });

  const toe = H + T;
  let gammaSum = 0;
  let phiSum = 0;
  let G = 0;
  for (const layer of profile.layers) {
    const top = Math.max(layer.top, H);
    const bottom = Math.min(layer.bottom, toe);
    const h = bottom - top;
    if (h <= EPS) continue;
    const gammaEff = layer.gamma - GAMMA_W;
    res.layers.push({ layerId: layer.layerId, side: layer.side, nr: layer.nr, top, bottom, h, gamma: layer.gamma, phi: layer.phi, gammaEff, G: gammaEff * h });
    res.hSum += h;
    gammaSum += layer.gamma * h;
    phiSum += layer.phi * h;
    G += gammaEff * h;
  }
  if (res.hSum < T - 1e-9) return fail('spProfileGap', { depth: toe, covered: H + res.hSum });
  if (res.hSum > 0) {
    res.gammaMean = gammaSum / res.hSum;
    res.phiMean = phiSum / res.hSum;
    res.gammaEffMean = G / res.hSum;
  }
  res.Gp = G;
  res.F = G / (GAMMA_W * res.hw);
  res.ok = res.F >= res.Fmin - 1e-12;
  if (res.hSum > 0 && G <= 0) res.warnings.push({ code: 'spHydWeightNonPositive', params: { Gp: G } });

  // Schichtgrenze über dem Wandfuss: Ist die obere Schicht dichter, wirkt an ihrer Unterseite der volle Wasserdruck
  // (Prüfung 30.12.2026). Tiefere Grenzen als der Wandfuss sind mit F ≥ F_min gesichert (F_min ≥ 1)
  let weight = 0;
  const entered = (layer) => ({ ...layer, ...(model.layers || []).find((item) => item.id === layer.layerId) });
  for (const [i, layer] of res.layers.slice(0, -1).entries()) {
    weight += layer.gamma * layer.h;
    if (!mayConfine(entered(layer), entered(res.layers[i + 1]))) continue;
    const u = GAMMA_W * (layer.bottom - gws);
    if (weight < u - 1e-9) { res.warnings.push({ code: 'spHydLayer', params: { z: layer.bottom, G: weight, u } }); break; }
  }

  // erforderliche Einbindetiefe schichtweise (Desktop BerechneErforderlicheEinbindtiefe)
  res.Greq = res.Fmin * GAMMA_W * res.hw;
  let sum = 0;
  let lastBottom = H;
  let lastGammaEff = 0;
  let lastLayer = null;
  for (const layer of profile.layers) {
    const from = Math.max(layer.top, H);
    const h = Math.max(0, layer.bottom - from);
    const gammaEff = layer.gamma - GAMMA_W;
    if (layer.bottom >= H - EPS && layer.bottom >= lastBottom - EPS) {
      lastBottom = Math.max(H, layer.bottom);
      lastGammaEff = gammaEff;
      lastLayer = layer;
    }
    if (h <= 0) continue;
    const base = { layerId: layer.layerId, side: layer.side, nr: layer.nr, top: from, gammaEff, continued: false };
    if (gammaEff > 0) {
      const rest = res.Greq - sum;
      if (rest <= gammaEff * h + EPS) {
        const part = Math.max(0, rest / gammaEff);
        res.steps.push({ ...base, bottom: from + part, h: part, G: gammaEff * part, Gsum: sum + gammaEff * part, reached: true });
        res.treq = from - H + part;
        break;
      }
    }
    sum += gammaEff * h;
    res.steps.push({ ...base, bottom: from + h, h, G: gammaEff * h, Gsum: sum, reached: false });
  }
  if (res.treq === null) {
    if (lastLayer && lastGammaEff > 0) {
      const part = Math.max(0, res.Greq - sum) / lastGammaEff;
      res.steps.push({
        layerId: lastLayer.layerId, side: lastLayer.side, nr: lastLayer.nr, top: lastBottom, bottom: lastBottom + part,
        h: part, gammaEff: lastGammaEff, G: lastGammaEff * part, Gsum: sum + lastGammaEff * part, reached: true, continued: true,
      });
      res.treq = lastBottom - H + part;
    } else {
      res.treq = Infinity;
      res.treqInfinite = true;
      res.warnings.push({ code: 'spHydTreqInfinite', params: {} });
    }
  }
  res.length = res.treqInfinite ? Infinity : u + H + res.treq;
  // Ohne Boden mit γ′ > 0 unter der Sohle sagt spHydTreqInfinite alles: kein „mindestens ∞ m“ und kein zweiter Hinweis
  // zur selben Ursache (Prüfrunde 10.12.2026)
  if (res.treqInfinite) res.warnings = res.warnings.filter((w) => w.code !== 'spHydWeightNonPositive');
  else if (!res.ok) res.warnings.push({ code: 'spHydInsufficient', params: { F: res.F, Fmin: res.Fmin, T, treq: res.treq } });
  return res;
}

// ---------- Spundwand Kap. 8 ----------

function emptyResult(model) {
  const sp = model.sheetPile || {};
  return {
    ok: false, errors: [], warnings: [],
    method: isBeamWall(model) ? 'beam' : 'kap8', beam: null, // beam: Ergebnis von computeAnchoredWall
    mode: model.mode, anchored: Boolean(sp.anchored), H: model.H, T: model.T, gws: model.gws, q: model.q,
    u: sp.u, gammaG: sp.gammaG, sigma: { ...SIGMA_DEFAULT, ...(sp.sigma || {}) },
    profile: null, soil: null, phi: null, gamma: null,
    case: null, situation: null, need: Boolean(sp.anchored) ? ['alpha', 'beta', 'delta'] : ['alpha', 'beta'],
    coef: { alpha: null, beta: null, delta: null, deltaInput: null, deltaPerMille: false, missing: [], invalid: [], ready: false, forKey: '', stale: false, source: null, table: null },
    Hfict: null, qStandard: false, surcharge: false, Hmin: null, L: null, Treq: null, Lexisting: null, reserve: null, M: null, A: null,
    anchorDepth: Boolean(sp.anchored) && !isBeamWall(model) && finite(model.H) ? ANCHOR_RATIO * model.H : null,
    W: null, profiles: [],
    hydraulic: null,
    Tgov: null, TgovBy: null, length: null, caseAtTgov: null, Tdelta: null, Tadopt: null,
    caseOutdated: false, adopted: null, // T reicht nicht und mit T_gov gilt ein anderer Fall; Ergebnis nach dem Übernehmen
    depthBlocked: null, // tiefer gibt es keine gültige Bemessung: { reason, depth } (Boden zu wenig tief eingegeben, …)
  };
}

// Anwendungsbereich der Tabelle Kap. 8: unverankerte Wände nur für kleine Höhen (etwa 3 … 5 m), Beiwerte für γ etwa
// 19 … 21 kN/m³. Ausserhalb rechnet die App weiter und gibt einen Hinweis.
export const CANTILEVER_MAX_H = 5;
export const KAP8_GAMMA = [19, 21];

// Eingegebene Beiwerte (φ ohne Tabellenzeile) plausibel? Liegt φ zwischen zwei Zeilen, soll jeder Wert zwischen den
// Tabellenwerten der beiden Nachbarzeilen liegen (keine Interpolation, nur eine Prüfung); ausserhalb der Tabelle
// zwischen dem kleinsten und grössten Wert der Spalte. α < 1 hiesse L < H′. Liefert [{ name, value, lo, hi, phiLo,
// phiHi, perMille }] für jeden auffälligen Wert.
export function coefPlausibility(situation, coef) {
  const out = [];
  if (!situation || !coef || !(situation.case >= 1 && situation.case <= 4) || !finite(situation.phi)) return out;
  const k = situation.case - 1;
  const rows = KAP8.phi;
  const kind = situation.anchored ? KAP8.anchored : KAP8.cantilever;
  const column = (name) => (name === 'delta' ? KAP8.deltaPerMille.map((row) => row[k] / 1000) : kind[name].map((row) => row[k]));
  let iLo = -1;
  let iHi = -1;
  for (let i = 0; i < rows.length - 1; i++) {
    if (situation.phi > rows[i] && situation.phi < rows[i + 1]) { iLo = i; iHi = i + 1; }
  }
  for (const name of situation.need || []) {
    const value = coef[name];
    if (!finite(value)) continue;
    const col = column(name);
    const pair = iLo >= 0 ? [col[iLo], col[iHi]] : col;
    const lo = Math.min(...pair);
    const hi = Math.max(...pair);
    const tol = 0.005 * hi;
    if (value < lo - tol || value > hi + tol || (name === 'alpha' && value < 1)) {
      out.push({ name, value, lo, hi, phiLo: iLo >= 0 ? rows[iLo] : rows[0], phiHi: iLo >= 0 ? rows[iHi] : rows[rows.length - 1], between: iLo >= 0, perMille: name === 'delta' });
    }
  }
  return out;
}

// W_erf je Stahlsorte aus r.M und der Profilvorschlag dazu
function requiredModulus(r) {
  r.W = {};
  for (const steel of STEELS) {
    const sigma = r.sigma[steel];
    if (!finite(sigma) || sigma <= 0) {
      r.errors.push({ code: 'spSigmaInvalid', params: { steel, value: sigma } });
      r.W[steel] = null;
    } else {
      r.W[steel] = (r.M * 1000) / sigma; // M·10⁶ / σ / 1000 → cm³/m
    }
  }
  r.profiles = suggestProfiles(r.W);
}

// Hinweise, die für beide Verfahren gelten (Entscheide des Nutzers vom 26.12.2026)
const SMALL_T = 0.5; // sehr kleine Einbindetiefe: unter 0.5 m …
const SMALL_T_H = 0.1; // … oder unter 0.10 · H

// Sehr kleine Einbindetiefe: nur ein Hinweis, die App erzwingt keine Mindesttiefe. T: die Tiefe, die zählt (T_massg oder nach dem
// Übernehmen); verlangt der hydraulische Grundbruch mehr, ist sie nicht klein
function smallDepthNote(r, T, H) {
  const byH = SMALL_T_H * H > SMALL_T;
  const limit = byH ? SMALL_T_H * H : SMALL_T;
  if (finite(T) && T < limit - EPS) r.warnings.push({ code: 'spDepthSmall', params: { T, limit, byH } });
}

// Auflast auf der Sohle: counts, wenn sie in die Bemessung eingeht (Fussauflager des Durchlaufträgers); sonst erhöht sie nur das
// gezeigte E_ph
function soleLoadNote(r, model, counts) {
  if (finite(model.pSole) && model.pSole > 0 && (counts || model.T > 0)) r.warnings.push({ code: 'spSoleLoad', params: { value: model.pSole, counts } });
}

// Durchlaufträger mit 1 bis 5 Ankern statt der Tabelle Kap. 8: beliebige Schichten, Kohäsion und Ankerlagen. A und M sind
// die grössten Werte aus allen Bauzuständen, T_erf ist die Tiefe, in der der Boden das Fussauflager hält (ohne Fussauflager:
// nur der Endzustand, T_erf = 0).
// Eine Ankerlage mehr, gesetzt wie bei der Auswahl der Anzahl (resizeAnchors): Wird die Einbindetiefe um mindestens 5 % kleiner?
const ANCHOR_GAIN = 0.05;
function moreAnchorHelps(model, Tgov, tHyd) {
  const anchors = model.sheetPile.anchors;
  if (anchors.length >= LIMITS.anchors || !finite(Tgov)) return false;
  const next = computeAnchoredWall({ ...model, sheetPile: { ...model.sheetPile, anchors: resizeAnchors(anchors, anchors.length + 1, model.H) } });
  return !next.errors.length && finite(next.Treq) && Math.max(next.Treq, tHyd || 0) <= (1 - ANCHOR_GAIN) * Tgov;
}

function beamDesign(r, model) {
  const { H, T } = model;
  const err = (code, params = {}) => r.errors.push({ code, params });
  r.need = [];
  r.coef.ready = true;
  const profile = soilProfile(model, H + T);
  r.profile = profile.layers;
  if (!profile.ok) err('spProfileGap', { depth: H + T, covered: profile.covered });
  const angles = ANGLE_FIELDS.filter((key) => finite(model[key]) && Math.abs(model[key]) > 1e-9);
  if (angles.length) err('spAnchorAngles', { names: angles });
  if (!(finite(r.gammaG) && r.gammaG > 0)) err('spValueInvalid', { name: 'gammaG', value: r.gammaG });
  if (r.errors.length) return r;

  const wall = computeAnchoredWall(model);
  r.beam = wall;
  r.errors.push(...wall.errors);
  r.warnings.push(...wall.warnings);
  soleLoadNote(r, model, wall.foot !== 'none');
  if (finite(wall.M)) {
    r.M = wall.M;
    r.A = wall.A;
    requiredModulus(r);
  }
  const hyd = r.hydraulic;
  if (hyd.needed && !hyd.valid) err('spGovUndetermined', { reason: 'hydraulic' });
  else if (finite(wall.Treq) && !r.errors.length) {
    r.Treq = wall.Treq;
    r.L = H + wall.Treq;
    r.reserve = T - wall.Treq;
    const tHyd = hyd.needed ? hyd.treq : null;
    const deeper = tHyd !== null && tHyd > wall.Treq;
    r.Tgov = deeper ? tHyd : wall.Treq;
    r.TgovBy = deeper ? 'hydraulic' : wall.foot === 'none' ? 'free' : 'support';
    r.length = finite(r.Tgov) ? r.u + H + r.Tgov : Infinity;
    // zu einem weiteren Anker nur raten, wenn er die Wand auch kürzer macht: nachgerechnet (Prüfung 30.12.2026)
    const deepToe = wall.warnings.find((item) => item.code === 'spAnchorDeepToe');
    if (deepToe && deepToe.params.more) deepToe.params.more = !deeper && moreAnchorHelps(model, r.Tgov, tHyd);
    // bis zum Wandfuss muss der Boden eingegeben sein, sonst liesse sich die Tiefe nicht übernehmen (wie spTargetInvalid)
    // Mit eigenen Schichten vor der Wand zählt auch der Boden dahinter: Er muss selbst bis zum Fuss reichen (Rechenprüfung 26.12.2026)
    const covered = soilDepth(model);
    if (finite(r.Tgov) && r.Tgov > T + 1e-6 && covered < H + r.Tgov - EPS) {
      // eigene Schichten vor der Wand: sagen, auf welcher Seite der Boden fehlt
      const sum = (side) => model.layers.filter((layer) => (layer.side === 'passive') === side).reduce((total, layer) => total + layer.h, 0);
      const own = model.layers.some((layer) => layer.side === 'passive');
      err('spAnchorSoilShort', { depth: H + r.Tgov, covered, side: !own ? null : sum(false) <= H + sum(true) ? 'behind' : 'front' });
      r.Tgov = null;
      r.TgovBy = null;
      r.length = null;
    } else if (finite(r.Tgov)) {
      r.Tdelta = T - r.Tgov;
      if (T < r.Tgov - 1e-6) r.warnings.push({ code: 'spTBelowGov', params: { T, Tgov: r.Tgov } });
      // trägt die Kohäsion fast alles, sagt das schon ihr Hinweis
      if (wall.foot !== 'none' && !wall.warnings.some((item) => item.params.little)) smallDepthNote(r, r.Tgov, H);
    }
  }
  r.ok = r.errors.length === 0;
  return r;
}

// Tabelle Kap. 8 mit Grundwasser wenig unter der Sohle: Eine Tiefe über dem Grundwasser (Fall 1) und eine grössere darin (Fall 2)
// können beide stimmen. Rückgabe { T1, T2 }, wenn die eingegebene Tiefe die grössere nicht erreicht, sonst null
function twoDepths(model, r) {
  if (r.coef.source !== 'table' || !(r.case === 1 || r.case === 2) || !finite(model.gws)) return null;
  const need = (kase) => {
    const t = tableCoefficients({ ...r.situation, case: kase });
    return t.found ? model.sheetPile.gammaG * t.alpha * r.Hfict - r.Hmin : NaN;
  };
  const [T1, T2] = [need(1), need(2)];
  if (!(T1 > EPS && T2 > T1) || sheetPileCase(model.H, ceilTo(T1, 0.01), model.gws) !== 1 || sheetPileCase(model.H, T2, model.gws) !== 2) return null;
  return model.T < T2 - 1e-6 && kap8Soil(model, model.H + T2).ok ? { T1, T2 } : null;
}

// Bemessung mit der eingegebenen Einbindetiefe model.T. ep (Ergebnis von computeEarthPressure) ist optional und wird
// für die Bemessung nicht gebraucht (Kap. 8 rechnet mit H', α, β, δ, nicht mit dem schichtweisen Erddruck).
// opts.nested: Aufruf aus solveSheetPileDepth (dann keine eigene Übernahme-Rechnung beim Fallwechsel).
export function computeSheetPile(model, ep = null, opts = {}) { // eslint-disable-line no-unused-vars
  const r = emptyResult(model);
  const sp = model.sheetPile || {};
  const err = (code, params = {}) => r.errors.push({ code, params });
  const warn = (code, params = {}) => r.warnings.push({ code, params });
  const { H, T, gws, q } = model;

  // Grundeingaben
  if (!finite(H) || H <= 0) err('spValueInvalid', { name: 'H', value: H });
  if (!finite(T) || T < 0) err('spValueInvalid', { name: 'T', value: T });
  if (gws !== null && gws !== undefined && (!finite(gws) || gws < 0)) err('spValueInvalid', { name: 'gws', value: gws });
  if (!finite(q) || q < 0) err('spValueInvalid', { name: 'q', value: q });
  if (!isEmpty(sp.u) && (!finite(sp.u) || sp.u < 0)) err('spValueInvalid', { name: 'u', value: sp.u });
  const layers = Array.isArray(model.layers) ? model.layers : [];
  if (!layers.some((layer) => layer.side !== 'passive')) err('spNoLayers');
  const counters = { active: 0, passive: 0 };
  for (const layer of layers) {
    const side = layer.side === 'passive' ? 'passive' : 'active';
    counters[side] += 1;
    const bad = !(finite(layer.h) && layer.h > 0) || !(finite(layer.gamma) && layer.gamma > 0) || !(finite(layer.phi) && layer.phi > 0)
      || !(isEmpty(layer.c) || (finite(layer.c) && layer.c >= 0));
    if (bad) err('spLayerInvalid', { side, layer: counters[side] });
  }
  if (r.errors.length) return r;
  const u = finite(sp.u) ? sp.u : 0;
  r.u = u;
  r.Lexisting = H + T;

  // hydraulischer Grundbruch (unabhängig von Kap. 8)
  const hyd = hydraulicFailure(model);
  r.hydraulic = hyd;
  for (const item of hyd.errors) r.errors.push(item);
  for (const item of hyd.warnings) r.warnings.push(item);

  if (r.method === 'beam') return beamDesign(r, model);

  // Kap. 8: Voraussetzungen
  const angles = ANGLE_FIELDS.filter((key) => finite(model[key]) && Math.abs(model[key]) > 1e-9);
  if (angles.length) err('spAnglesNotZero', { names: angles });
  const gammaG = sp.gammaG;
  const gammaGok = finite(gammaG) && gammaG > 0;
  if (!gammaGok) err('spValueInvalid', { name: 'gammaG', value: gammaG });
  const depth = H + T;
  const soil = kap8Soil(model, depth);
  r.profile = soil.profile.layers;
  if (!soil.ok) err(soil.error.code, soil.error.params);
  else {
    r.soil = { phi: soil.phi, gamma: soil.gamma };
    r.phi = soil.phi;
    r.gamma = soil.gamma;
  }
  r.case = sheetPileCase(H, T, gws);
  const nearCase = sheetPileCaseNear(H, T, gws);
  if (nearCase) warn('spCaseNearBoundary', nearCase);
  const situation = coefSituation(model);
  r.situation = situation;
  r.need = situation.need;
  soleLoadNote(r, model, false);

  // Beiwerte: aus der Tabelle Kap. 8, wenn φ eine Tabellenzeile ist; sonst eingegeben (eingegebene Werte gelten dann
  // nicht, wenn die Tabelle die Situation kennt)
  const table = soil.ok ? tableCoefficients(situation) : { found: false };
  if (table.found) {
    Object.assign(r.coef, {
      alpha: table.alpha, beta: table.beta, delta: table.delta, deltaInput: table.deltaPerMille, deltaPerMille: table.anchored,
      missing: [], invalid: [], ready: true, forKey: situation.key, stale: false, source: 'table', table,
    });
  } else {
    const { coef, missing, invalid } = readCoefficients(sp, situation.need);
    Object.assign(r.coef, coef, { missing, invalid, ready: !missing.length && !invalid.length, forKey: typeof sp.coefFor === 'string' ? sp.coefFor : '', source: 'input', table: null });
    for (const name of invalid) err('spCoefInvalid', { name });
    const situationParams = { anchored: situation.anchored, case: situation.case, phi: situation.phi, names: situation.need };
    // Erfüllt der Boden Kap. 8 nicht (Schichten, Kohäsion), nützen eingegebene Beiwerte nichts: kein Aufruf zum Eingeben
    if (soil.ok && finite(situation.phi) && situation.case >= 1) warn('spCoefNotInTable', { phi: situation.phi, rows: KAP8.phi, entered: !missing.length && !invalid.length });
    if (missing.length && soil.ok) warn('spCoefMissing', { ...situationParams, missing });
    if (soil.ok && !invalid.length) {
      // tooShort: Wäre die Wand mit diesem α wirklich kürzer als H? Mit γ_G > 1 oder H′ > H nicht immer (Rechenprüfung 26.12.2026)
      const Hf = Math.abs(q - SHEET_Q_STANDARD) < 1e-9 ? H : Math.max(0, H - 0.5 + q / soil.gamma);
      for (const item of coefPlausibility(situation, r.coef)) warn('spCoefImplausible', item.name === 'alpha' && gammaGok ? { ...item, tooShort: gammaG * item.value * Hf < H } : item);
    }
    if (missing.length < situation.need.length && soil.ok) {
      if (!r.coef.forKey) {
        r.coef.stale = true;
        warn('spCoefUnconfirmed', { expected: situation.key });
      } else if (r.coef.forKey !== situation.key) {
        r.coef.stale = true;
        warn('spCoefStale', { expected: situation.key, given: r.coef.forKey });
      }
    }
  }

  // Bemessung: H', L, T, M, A, W, Profile
  const kap8ok = soil.ok && !angles.length && gammaGok;
  let noEmbedment = false;
  if (kap8ok) {
    const gamma = soil.gamma;
    // Die Beiwerte aus Kap. 8 gelten für die Auflast 10 kN/m²: dann H′ = H. Sonst rechnet die App die Auflast in eine
    // fiktive Höhe um, H′ = H − 0.5 + q/γ (Web; die Desktop-App rechnet immer mit dieser Formel, WEB-PLAN.md §7).
    r.qStandard = Math.abs(q - SHEET_Q_STANDARD) < 1e-9;
    r.Hfict = r.qStandard ? H : Math.max(0, H - 0.5 + q / gamma);
    r.surcharge = Math.abs(r.Hfict - H) > 1e-9;
    if (!r.qStandard) warn('spQNotStandard', { q, Hfict: r.Hfict, H, field: 'q' });
    const qNote = r.qStandard ? null : r.warnings[r.warnings.length - 1];
    // Einbindetiefe T_erf = L − min(H, H′) (Prüfrunde 26-12, Frage 10): Bei q < 10 kN/m² gilt L für die fiktive Wand der
    // Höhe H′ < H, abgezogen wird H′; bei q ≥ 10 kN/m² bleibt es bei L − H (H′ ≥ H, sichere Seite)
    r.Hmin = Math.min(H, r.Hfict);
    // H′ = 0 (kleine Höhe ohne Auflast): L_erf = 0, gleich mit welchem α
    if (finite(r.coef.alpha) || r.Hfict <= EPS) {
      r.L = r.Hfict <= EPS ? 0 : gammaG * r.coef.alpha * r.Hfict;
      // L_erf ≤ min(H, H′), also T_erf ≤ 0: Die Wand hätte keine Einbindung und damit kein Auflager am Fuss. Das tritt
      // bei H′ = 0 (kleine Höhe ohne Auflast) und bei zu kleinem eigenem α (γ_G·α ≤ 1) auf; Kap. 8 gibt dann keine
      // Bemessung (Prüfrunde 19.12.2026: vorher „T = 0.00 m übernehmen“). Abhilfe q = 10 kN/m² hilft nur bei H′ = 0.
      // Dazu (Prüfrunde 26-12, A32R1): Mit H′ < H und H′ < 0.5 m ist die fiktive Wand niedriger als die 0.5 m Boden, für
      // die die Tabellen die Auflast von 10 kN/m² ansetzen (ohne Auflast: H < 1 m). Dann tragen die Tabellen nicht mehr:
      // M und A der fiktiven Wand gingen gegen null (H = 0.6 m: M = 0.00). Vor T_erf = L − min(H, H′) gab es hier keine
      // Bemessung (L ≤ H); so bleibt es.
      const small = r.Hfict < H - 1e-9 && r.Hfict < SHEET_HFICT_MIN - 1e-9 && r.L > r.Hmin + 1e-9;
      if (r.L <= r.Hmin + 1e-9 || small) {
        noEmbedment = true;
        err('spWallTooShort', { L: r.L, H, Hfict: r.Hfict, Hmin: r.Hmin, q, small, min: SHEET_HFICT_MIN, anchored: Boolean(r.anchored), qLow: !r.qStandard && (r.Hfict <= EPS || small), input: !small && r.coef.source === 'input' && finite(r.coef.alpha) });
      } else {
        r.Treq = r.L - r.Hmin;
        r.reserve = T - r.Treq; // eingegebene minus erforderliche Einbindetiefe (bei H′ ≥ H gleich H + T − L)
      }
    }
    if (finite(r.coef.beta) && !noEmbedment) {
      r.M = gammaG * r.coef.beta * gamma * r.Hfict ** 3 / 6;
      requiredModulus(r);
    }
    if (r.anchored && finite(r.coef.delta) && !noEmbedment) r.A = gammaG * r.coef.delta * gamma * r.Hfict ** 2;
    // kleine Wand mit kleiner Auflast: Die Umrechnung nimmt ihr zu viel Höhe, die Werte können zu klein sein (Entscheid 26.12.2026)
    if (qNote && H < SMALL_WALL - EPS && r.Hfict < H - EPS && (finite(r.Treq) || finite(r.M))) qNote.params.low = r.anchored ? 'anchored' : 'cantilever';
    // Anwendungsbereich (Hinweise, keine Fehler): unverankert nur für kleine Höhen; Beiwerte für γ etwa 19 … 21 kN/m³
    if (!r.anchored && H > CANTILEVER_MAX_H + 1e-9) warn('spCantileverHigh', { H, max: CANTILEVER_MAX_H });
    if (gamma < KAP8_GAMMA[0] - 1e-9 || gamma > KAP8_GAMMA[1] + 1e-9) warn('spGammaOutside', { gamma, min: KAP8_GAMMA[0], max: KAP8_GAMMA[1] });
  }

  // massgebende Einbindetiefe (Desktop SpundwandAusgabe:614-648, SpundwandWorkflow fail-closed)
  if (hyd.needed && !hyd.valid) {
    err('spGovUndetermined', { reason: 'hydraulic' });
  } else if (finite(r.Treq) && !r.errors.length) {
    const tHyd = hyd.needed ? hyd.treq : null;
    r.Tgov = tHyd !== null && tHyd > r.Treq ? tHyd : r.Treq;
    r.TgovBy = tHyd !== null && tHyd > r.Treq ? 'hydraulic' : 'sheetPile';
    r.length = finite(r.Tgov) ? u + H + r.Tgov : Infinity;
    if (finite(r.Tgov)) {
      // Zieltiefe prüfen (Desktop PruefeKapitel8Zieltiefe): bis H + T_gov muss der Boden Kap. 8 erfüllen
      if (r.Tgov > T + 1e-6) {
        const target = kap8Soil(model, H + r.Tgov);
        if (!target.ok) {
          err('spTargetInvalid', { depth: H + r.Tgov, reason: target.error.code, layer: target.error.params.layer, side: target.error.params.side });
          r.Tgov = null;
          r.TgovBy = null;
          r.length = null;
        }
      }
      if (r.Tgov !== null) {
        // Übernommen wird die auf cm aufgerundete Tiefe: Wechselt der Fall erst durch das Aufrunden, zählt das auch (Prüfung 30.12.2026:
        // Der Knopf sagte 1.40 m, übernommen wurden 1.88 m)
        r.caseAtTgov = sheetPileCase(H, T < r.Tgov - 1e-6 ? ceilTo(r.Tgov, 0.01) : r.Tgov, gws);
        r.Tdelta = T - r.Tgov;
        if (r.caseAtTgov !== r.case) {
          // Mit T_gov gilt ein anderer Grundwasserfall, T_gov passt also nicht zu seinem eigenen Fall. Mit der Tabelle
          // rechnet die Übernahme wie die Desktop-App mit dem neuen Fall weiter: Die stimmige Tiefe steht in der Meldung
          // und auf dem Knopf (r.Tadopt). Mit eingegebenen Beiwerten muss der Nutzer die für den neuen Fall eingeben.
          const fromTable = r.coef.source === 'table';
          if (fromTable && !opts.nested) {
            const adopt = solveSheetPileDepth(model);
            if (adopt.ok && adopt.changed && finite(adopt.T)) {
              r.Tadopt = adopt.T;
              const a = adopt.result;
              if (finite(a.length) && finite(a.M)) r.adopted = { T: adopt.T, case: a.case, L: a.L, Treq: a.Treq, Tgov: a.Tgov, length: a.length, M: a.M, A: a.A, W: a.W, table: { alpha: a.coef.alpha, beta: a.coef.beta, delta: a.coef.delta } };
            } else if (!adopt.ok) {
              // der Knopf „übernehmen“ würde scheitern: sagen, warum (Prüfrunde 19.12.2026)
              const e = adopt.failed ? adopt.failed.errors.find((item) => item.code === 'spTargetInvalid') : null;
              r.depthBlocked = { reason: e ? e.params.reason : adopt.reason, depth: e ? e.params.depth : null };
            }
          }
          // Reicht die eingegebene Tiefe nicht, gilt der Fall der Rechnung gerade nicht: Länge, Moment und Profil sind dann
          // keine Bemessung (Prüfrunde 19.12.2026: 8.24 m statt 10.00 m, M 26 % zu klein). Ist T tief genug, stimmt sein Fall.
          r.caseOutdated = T < r.Tgov - 1e-6;
          const a = r.adopted;
          warn('spCaseChangesAtTgov', { case: r.case, caseNew: r.caseAtTgov, depth: r.Tgov, table: fromTable, adopt: finite(r.Tadopt) ? r.Tadopt : null, ...(a ? { length: a.length, M: a.M, caseAdopted: a.case } : {}), ...(r.depthBlocked ? { blocked: r.depthBlocked } : {}) });
        }
        const two = twoDepths(model, r);
        // mit der Tiefe nach dem Übernehmen wäre der Satz „kleiner als 4.24 m“ neben „T = 6.00 m“ ein Widerspruch, ebenso neben
        // „mit Fall 2 muss die Wand bis 13.75 m reichen“
        if (T < r.Tgov - 1e-6 && !r.adopted && !r.depthBlocked) warn('spTBelowGov', { T, Tgov: r.Tgov, ...(two ? { two } : {}) });
        else if (two) warn('spTwoDepths', two);
        if (!r.depthBlocked) smallDepthNote(r, r.adopted ? r.adopted.Tgov : r.Tgov, H);
        // Kap. 8 prüft mit eigenen Schichten vor der Wand nur den Boden davor; der Erddruck braucht nach dem Übernehmen auch den dahinter
        const goal = H + (finite(r.Tadopt) ? r.Tadopt : r.Tgov);
        const behind = passiveLayers(model).length && model.continueLast === false ? activeLayers(model).reduce((sum, layer) => sum + layer.h, 0) : Infinity;
        if (goal > H + T + 1e-6 && !r.depthBlocked && behind < goal - EPS && behind >= H + T - EPS) {
          r.behindShort = { depth: goal, covered: behind };
          warn('spSoilBehindShort', r.behindShort);
        }
      }
    }
  }
  r.ok = r.errors.length === 0;
  return r;
}

// ---------- Einbindetiefe übernehmen (Desktop: automatische Aktualisierung, höchstens 3 Schritte) ----------

const ceilTo = (value, step) => Math.round(Math.ceil(value / step - 1e-9) * step * 1e9) / 1e9;

// Rechnet wie die Desktop-App mit der massgebenden Einbindetiefe weiter, bis sie sich nicht mehr ändert (T_gov auf
// step aufgerundet, Desktop: auf die Dezimalstellen gerundet). Bricht nach maxSteps Übernahmen oder bei einem Kreis
// ab und lässt dann T wie eingegeben (reason 'convergence'); ergibt eine übernommene Tiefe keine gültige Bemessung,
// ebenso (reason 'validation'). Wechselt mit der neuen Tiefe der Grundwasserfall, liest die Rechnung die Beiwerte für
// den neuen Fall aus der Tabelle Kap. 8 (wie die Desktop-App) und rechnet weiter; mit eingegebenen Beiwerten passen
// sie nicht mehr: T bleibt, reason 'caseChanged'.
// Liefert { ok, T, changed, reason, case, caseNew, steps: [{ T, Tgov, case }], result }.
export function solveSheetPileDepth(model, { step = 0.01, maxSteps = 3 } = {}) {
  const start = model.T;
  const keyOf = (value) => value.toFixed(6);
  const visited = new Set([finite(start) ? keyOf(start) : 'x']);
  const steps = [];
  const startCase = sheetPileCase(model.H, start, model.gws);
  const stop = (reason, result, extra = {}) => ({ ok: false, T: start, changed: false, reason, case: startCase, caseNew: null, steps, result, ...extra });
  let T = start;
  for (let i = 0; ; i += 1) {
    const result = computeSheetPile({ ...model, T }, null, { nested: true });
    steps.push({ T, Tgov: result.Tgov, case: result.case });
    if (i > 0 && result.method !== 'beam' && result.case !== startCase && result.coef.source !== 'table') return stop('caseChanged', computeSheetPile(model, null, { nested: true }), { caseNew: result.case });
    if (!result.ok || !finite(result.Tgov)) {
      if (i === 0) return stop(result.ok ? 'undetermined' : 'invalid', result);
      return stop('validation', computeSheetPile(model, null, { nested: true }), { failed: result });
    }
    const next = ceilTo(result.Tgov, step);
    if (Math.abs(next - T) <= 1e-9) {
      return { ok: true, T, changed: Math.abs(T - start) > 1e-9, reason: 'converged', case: startCase, caseNew: result.case, steps, result };
    }
    if (i >= maxSteps || visited.has(keyOf(next))) return stop('convergence', computeSheetPile(model, null, { nested: true }));
    visited.add(keyOf(next));
    T = next;
  }
}
