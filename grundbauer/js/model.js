// Datenmodell von Grundbauer Web (Erddruck, Ruhedruck, Spundwand, Stützmauer). Läuft ohne DOM (Node-Tests).
// Einheiten: Längen m (Stützmauer-Geometrie cm wie in der Desktop-App), Wichten kN/m³, Drücke kN/m², Winkel Grad,
// Kohäsion kN/m², Steifemodul M_E MN/m², Spannungen N/mm².
//
// model = {
//   v: 1, title: '',
//   mode: 'earth' | 'atRest' | 'sheetPile' | 'wall'
//         earth     Erddruck aktiv (+ passiv bei T > 0), Wasser, Kräfteparallelogramm, E_ph/E_ah
//         atRest    Ruhedruck (K0 = 1 − sin φ), nur bis H, ohne Kohäsion und ohne passive Seite
//         sheetPile Spundwand nach Kap. 8 + hydraulischer Grundbruch (Erddruck läuft mit, für Skizze und Lösungsweg)
//         wall      Stützmauer: Kippen, Gleiten, Sohldruck, Setzung (Erddruck läuft mit)
//   H: 7,              Wandhöhe [m] = Tiefe der Sohle (Baugrubensohle, Gelände der passiven Seite) unter OK Gelände
//   q: 10,             Auflast auf dem Gelände der aktiven Seite [kN/m²]
//   qCategory: 'Q1',   'G' | 'GE' | 'Q1' | 'Q2' – nur Stützmauer: G und GE (ständig) wirken auch als haltendes Gewicht
//   gws: null,         Grundwasserspiegel [m unter OK Gelände der aktiven Seite]; null = kein Grundwasser
//   alpha: 0,          Wandneigung α [°] (Vorzeichen wie Skript Kap. 6 / Desktop-Eingabe)
//   beta: 0,           Geländeneigung β [°] der aktiven Seite
//   delta: '2/3',      Wandreibung aktiv δ/φ: '0' | '1/3' | '2/3'  (passiv immer δ_p = −φ/3 wie Desktop)
//   T: 0,              Einbindetiefe [m] unter der Sohle; 0 = keine passive Seite. Bei der Stützmauer gilt nicht dieses
//                      Feld: T folgt aus der Geometrie (retaining-wall.js wallEmbedment, Unterkante Fundament − H).
//   alphaP: 0,         passive Wandneigung [°] (Desktop „Einbindneigung“, 0 / −10 / −20)
//   betaP: 0,          passive Geländeneigung [°] (Desktop „Böschungsfuss“, 0 / −10 / −20)
//   pSole: 0,          Auflast an der Sohle (passive Seite) [kN/m²]
//   continueLast: true,       unterste Schicht jeder Seite gilt bis zur Berechnungsunterkante (Desktop-Standard)
//   passiveFromActive: false, ohne eigene passive Schichten das aktive Profil unter der Sohle verwenden
//   minPressure: true,        Mindesterddruck mit φ = 40° bei bindigen Schichten (Desktop: immer an)
//   ratioRequired: 1.35,      erforderliches Verhältnis E_ph / E_ah (Desktop fest 1.35)
//   layers: [{ id, side, h, gamma, phi, c, ME }]
//          side 'active' | 'passive'; h [m] > 0; gamma [kN/m³] (Gesamtwichte, unter GWS rechnet die App γ' = γ − 10);
//          phi [°]; c [kN/m²] (0 = keine); ME [MN/m²] oder null (nur Setzung der Stützmauer).
//          Aktive Schichten liegen ab OK Gelände übereinander, passive ab der Sohle (Tiefe H).
//   sheetPile: {
//     anchored: false,        einfach verankert (Anker auf 0.2 H) statt unverankert
//     u: 0,                   Kopfüberstand über OK Gelände [m]
//     gammaG: 1.0,            Partialfaktor (Kap. 8: 1.0, wahlweise 1.35)
//     coefAlpha: null,        Beiwert α (Länge) aus der Tabelle Kap. 8 – gibt der Nutzer ein (Tabelle nicht im Web)
//     coefBeta: null,         Beiwert β (Moment)
//     coefDelta: null,        Beiwert δ (Ankerkraft, nur verankert); Eingabe 111 oder 0.111 (> 1 heisst Promille)
//     coefFor: '',            Situation, für die die Beiwerte eingegeben wurden (sheet-pile.js coefSituationKey)
//     sigma: { S240: 160, S270: 180, S355: 240 },   zulässige Spannungen [N/mm²] (Kap. 8, änderbar)
//     soil: 'fine',           hydraulischer Grundbruch: 'fine' (F_min 1.78) | 'coarse' (1.56) | 'custom'
//     Fmin: null,             eigener Wert bei soil 'custom'
//   },
//   wall: {                   Stützmauer, Masse in cm wie im Desktop-Fenster „Stützmauer“
//     hW, bWtop, bW, bL, bR, hFL, hFM, hFR, crown,
//                             Wandhöhe, Wandbreite oben/unten, Fundament links (Sporn, passive Seite) / rechts
//                             (Ferse, Erdseite), Fundamenthöhe links / Mitte / rechts, Kronenüberstand
//     axis: 'toeL',           Kippachse 'toeL' (Kipp L) | 'wallL' (Wand L) | 'wallR' (Wand R) | 'heelR' (Kipp R)
//     terrainWedge: false,    Geländekeil-Gewichte (β) mitrechnen
//     gammaStab: 0.9, gammaPhi: 1.2, gammaE: 1.35, gammaC: 1.5,
//     influenceDepth: null,   Einflusstiefe [m] für die Setzung (null = keine Setzung)
//     Js: null,               Setzungsbeiwert J_s (null = keine Setzung)
//   },
//   view: { decimals: 2, pressure: 'normal' | 'overlay' | 'cohesion' },
// }
// IDs der Schichten sind ganze Zahlen ≥ 0 und bleiben beim Löschen anderer Schichten gleich.

export const MODES = ['earth', 'atRest', 'sheetPile', 'wall'];
export const DELTA_RATIOS = ['0', '1/3', '2/3'];
export const Q_CATEGORIES = ['G', 'GE', 'Q1', 'Q2'];
export const WALL_AXES = ['toeL', 'wallL', 'wallR', 'heelR'];
export const PRESSURE_VIEWS = ['normal', 'overlay', 'cohesion'];
export const SOIL_KINDS = ['fine', 'coarse', 'custom'];
export const STEELS = ['S240', 'S270', 'S355'];
export const GAMMA_W = 10; // kN/m³ wie Desktop und Skript

// Grenzen der Eingabe (wie Desktop: γ 10–30, φ 0–90 (Rechnung braucht φ > 0), c 0–200)
export const LIMITS = {
  layers: 30, title: 120,
  H: [0.01, 100], depth: [0, 200], q: [0, 10000], angle: [-45, 45],
  h: [0.01, 100], gamma: [10, 30], phi: [0.1, 60], c: [0, 200], ME: [0.01, 100000],
  cm: [0, 10000], factor: [0.1, 10], decimals: [0, 4],
};

export const deltaRatioValue = (key) => (key === '2/3' ? 2 / 3 : key === '1/3' ? 1 / 3 : 0);

export const clone = (model) => JSON.parse(JSON.stringify(model));

export function nextId(list) {
  let max = -1;
  for (const item of list) if (Number.isInteger(item.id) && item.id > max) max = item.id;
  return max + 1;
}

export const activeLayers = (model) => model.layers.filter((layer) => layer.side === 'active');
export const passiveLayers = (model) => model.layers.filter((layer) => layer.side === 'passive');
// Nummer einer Schicht für die Anzeige: Position innerhalb ihrer Seite + 1
export function layerNumber(model, id) {
  const layer = model.layers.find((item) => item.id === id);
  if (!layer) return 0;
  return model.layers.filter((item) => item.side === layer.side).findIndex((item) => item.id === id) + 1;
}

// Vorschlagswerte der Stützmauer aus der Wandhöhe (Desktop StuetzwandBerechnung.Vorschlagswerte, auf 5 cm gerundet)
export function wallSuggestion(hWallM) {
  const cm = hWallM * 100;
  const r5 = (value) => Math.round(value / 5) * 5;
  return {
    hW: r5(cm), bWtop: r5(0.15 * cm), bW: r5(0.2 * cm), bL: r5(0.1 * cm), bR: r5(0.8 * cm),
    hFL: r5(0.22 * cm), hFM: r5(0.25 * cm), hFR: r5(0.2 * cm), crown: 0,
  };
}

export function defaultWall(hWallM = 4) {
  return {
    ...wallSuggestion(hWallM),
    axis: 'toeL', terrainWedge: false,
    gammaStab: 0.9, gammaPhi: 1.2, gammaE: 1.35, gammaC: 1.5,
    influenceDepth: null, Js: null,
  };
}

export function defaultSheetPile() {
  return {
    anchored: false, u: 0, gammaG: 1.0,
    coefAlpha: null, coefBeta: null, coefDelta: null, coefFor: '',
    sigma: { S240: 160, S270: 180, S355: 240 },
    soil: 'fine', Fmin: null,
  };
}

export function emptyModel() {
  return {
    v: 1, title: '', mode: 'earth',
    H: 5, q: 0, qCategory: 'Q1', gws: null,
    alpha: 0, beta: 0, delta: '2/3',
    T: 0, alphaP: 0, betaP: 0, pSole: 0,
    continueLast: true, passiveFromActive: false, minPressure: true, ratioRequired: 1.35,
    layers: [],
    sheetPile: defaultSheetPile(),
    wall: defaultWall(5),
    view: { decimals: 2, pressure: 'normal' },
  };
}

// Startbeispiel der Desktop-App (ErdinatorFensterWorkflow.xojo_code:3841-3897)
export function defaultModel() {
  const model = emptyModel();
  Object.assign(model, { H: 7, q: 10, beta: 10, alpha: 0, delta: '2/3' });
  model.layers = [
    { id: 0, side: 'active', h: 5, gamma: 21, phi: 25, c: 0, ME: null },
    { id: 1, side: 'active', h: 2, gamma: 20, phi: 32.5, c: 10, ME: null },
  ];
  model.wall = defaultWall(7);
  return model;
}

// ---------- Eingabe säubern (Link, Datei, gespeicherter Stand) ----------

const num = (value, fallback = null) => {
  if (value === null || value === undefined || value === '') return fallback;
  const n = typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
};
const pick = (value, list, fallback) => (list.includes(value) ? value : fallback);
const bool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);

// Liefert immer ein vollständiges Modell; unbrauchbare Werte fallen auf Standardwerte zurück.
// Werte ausserhalb der Grenzen bleiben stehen (inputIssues meldet sie), damit Tippfehler sichtbar bleiben.
export function sanitizeModel(raw) {
  const base = emptyModel();
  if (!raw || typeof raw !== 'object') return base;
  const m = base;
  m.title = typeof raw.title === 'string' ? raw.title.slice(0, LIMITS.title) : '';
  m.mode = pick(raw.mode, MODES, 'earth');
  m.H = num(raw.H, base.H);
  m.q = num(raw.q, 0);
  m.qCategory = pick(raw.qCategory, Q_CATEGORIES, 'Q1');
  m.gws = num(raw.gws, null);
  m.alpha = num(raw.alpha, 0);
  m.beta = num(raw.beta, 0);
  m.delta = pick(String(raw.delta ?? ''), DELTA_RATIOS, '2/3');
  m.T = num(raw.T, 0);
  m.alphaP = num(raw.alphaP, 0);
  m.betaP = num(raw.betaP, 0);
  m.pSole = num(raw.pSole, 0);
  m.continueLast = bool(raw.continueLast, true);
  m.passiveFromActive = bool(raw.passiveFromActive, false);
  m.minPressure = bool(raw.minPressure, true);
  m.ratioRequired = num(raw.ratioRequired, 1.35);

  const layers = Array.isArray(raw.layers) ? raw.layers.slice(0, LIMITS.layers) : [];
  const used = new Set();
  m.layers = [];
  for (const item of layers) {
    if (!item || typeof item !== 'object') continue;
    let id = Number.isInteger(item.id) && item.id >= 0 && !used.has(item.id) ? item.id : null;
    if (id === null) id = Math.max(-1, ...used) + 1;
    used.add(id);
    m.layers.push({
      id,
      side: item.side === 'passive' ? 'passive' : 'active',
      h: num(item.h, null),
      gamma: num(item.gamma, null),
      phi: num(item.phi, null),
      c: num(item.c, 0),
      ME: num(item.ME, null),
    });
  }

  const sp = raw.sheetPile && typeof raw.sheetPile === 'object' ? raw.sheetPile : {};
  const spBase = defaultSheetPile();
  const sigma = sp.sigma && typeof sp.sigma === 'object' ? sp.sigma : {};
  m.sheetPile = {
    anchored: bool(sp.anchored, false),
    u: num(sp.u, 0),
    gammaG: num(sp.gammaG, 1.0),
    coefAlpha: num(sp.coefAlpha, null),
    coefBeta: num(sp.coefBeta, null),
    coefDelta: num(sp.coefDelta, null),
    coefFor: typeof sp.coefFor === 'string' ? sp.coefFor.slice(0, 80) : '',
    sigma: Object.fromEntries(STEELS.map((steel) => [steel, num(sigma[steel], spBase.sigma[steel])])),
    soil: pick(sp.soil, SOIL_KINDS, 'fine'),
    Fmin: num(sp.Fmin, null),
  };

  const w = raw.wall && typeof raw.wall === 'object' ? raw.wall : {};
  const wBase = defaultWall(Math.max(0.5, m.H || 5));
  m.wall = { ...wBase };
  for (const key of ['hW', 'bWtop', 'bW', 'bL', 'bR', 'hFL', 'hFM', 'hFR', 'crown']) m.wall[key] = num(w[key], wBase[key]);
  m.wall.axis = pick(w.axis, WALL_AXES, 'toeL');
  m.wall.terrainWedge = bool(w.terrainWedge, false);
  for (const key of ['gammaStab', 'gammaPhi', 'gammaE', 'gammaC']) m.wall[key] = num(w[key], wBase[key]);
  m.wall.influenceDepth = num(w.influenceDepth, null);
  m.wall.Js = num(w.Js, null);

  const view = raw.view && typeof raw.view === 'object' ? raw.view : {};
  m.view = {
    decimals: Math.min(4, Math.max(0, Math.round(num(view.decimals, 2)))),
    pressure: pick(view.pressure, PRESSURE_VIEWS, 'normal'),
  };
  return m;
}

// ---------- Eingabeprüfung ----------
// Liefert [{ code, field, id?, params }]; die Texte stehen in messages.js (Bereich „model“).
// field: Name des Feldes im Modell ('H', 'gws', 'layer.phi', 'wall.bW' …), id: Schicht-ID bei Schichtfeldern.

const outside = (value, [lo, hi]) => !Number.isFinite(value) || value < lo || value > hi;

export function inputIssues(model) {
  const issues = [];
  const add = (code, field, params = {}, id) => issues.push(id === undefined ? { code, field, params } : { code, field, id, params });
  if (outside(model.H, LIMITS.H)) add('valueRange', 'H', { min: LIMITS.H[0], max: LIMITS.H[1], unit: 'm' });
  if (outside(model.q, LIMITS.q)) add('valueRange', 'q', { min: LIMITS.q[0], max: LIMITS.q[1], unit: 'kN/m²' });
  if (model.gws !== null && outside(model.gws, LIMITS.depth)) add('valueRange', 'gws', { min: LIMITS.depth[0], max: LIMITS.depth[1], unit: 'm' });
  for (const key of ['alpha', 'beta', 'alphaP', 'betaP']) {
    if (outside(model[key], LIMITS.angle)) add('valueRange', key, { min: LIMITS.angle[0], max: LIMITS.angle[1], unit: '°' });
  }
  if (outside(model.T, LIMITS.depth)) add('valueRange', 'T', { min: LIMITS.depth[0], max: LIMITS.depth[1], unit: 'm' });
  if (outside(model.pSole, LIMITS.q)) add('valueRange', 'pSole', { min: LIMITS.q[0], max: LIMITS.q[1], unit: 'kN/m²' });

  const active = activeLayers(model);
  if (!active.length) add('noActiveLayer', 'layers');
  for (const layer of model.layers) {
    if (outside(layer.h, LIMITS.h)) add('valueRange', 'layer.h', { min: LIMITS.h[0], max: LIMITS.h[1], unit: 'm' }, layer.id);
    if (outside(layer.gamma, LIMITS.gamma)) add('valueRange', 'layer.gamma', { min: LIMITS.gamma[0], max: LIMITS.gamma[1], unit: 'kN/m³' }, layer.id);
    if (outside(layer.phi, LIMITS.phi)) add('valueRange', 'layer.phi', { min: LIMITS.phi[0], max: LIMITS.phi[1], unit: '°' }, layer.id);
    if (outside(layer.c, LIMITS.c)) add('valueRange', 'layer.c', { min: LIMITS.c[0], max: LIMITS.c[1], unit: 'kN/m²' }, layer.id);
    if (layer.ME !== null && outside(layer.ME, LIMITS.ME)) add('valueRange', 'layer.ME', { min: LIMITS.ME[0], max: LIMITS.ME[1], unit: 'MN/m²' }, layer.id);
  }
  return issues;
}

// Schlüssel zum Vergleichen zweier Stände (Rückgängig, „Zuletzt“)
export const modelKey = (model) => JSON.stringify(model);
