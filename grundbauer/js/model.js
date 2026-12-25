// Datenmodell von Grundbauer Web (Erddruck, Ruhedruck, Spundwand, Stützmauer, Böschung). Läuft ohne DOM (Node-Tests).
// Einheiten: Längen m (Stützmauer-Geometrie cm wie in der Desktop-App), Wichten kN/m³, Drücke kN/m², Winkel Grad,
// Kohäsion kN/m², Steifemodul M_E MN/m², Spannungen N/mm².
//
// model = {
//   v: 1, title: '',
//   mode: 'earth' | 'atRest' | 'sheetPile' | 'wall' | 'slope' | 'footing'
//         earth     Erddruck aktiv (+ passiv bei T > 0), Wasser, Kräfteparallelogramm, E_ph/E_ah
//         atRest    Ruhedruck (K0 = 1 − sin φ), nur bis H, ohne Kohäsion und ohne passive Seite
//         sheetPile Spundwand nach Kap. 8 + hydraulischer Grundbruch (Erddruck läuft mit, für Skizze und Lösungsweg)
//         wall      Stützmauer: Kippen, Gleiten, Sohldruck, Setzung (Erddruck läuft mit)
//         slope     Böschung (Kap. 9): unendliche Böschung, Starrkörper, Gleitkreis nach Bishop (js/slope.js). H ist dann
//                   die Böschungshöhe, q die Auflast auf der Krone, gws je nach slope.water die Tiefe des waagrechten
//                   GWS unter der Krone oder der Flurabstand; nur die aktiven Schichten zählen (ab der Krone, die
//                   unterste unbegrenzt). Schema: docs/web/schema-boeschung.md
//         footing   Fundament: Sohldruck, Tragfähigkeit (erweiterte Formel), Setzung (js/footing.js). q ist
//                   die Auflast neben dem Fundament, gws die Tiefe des GWS unter OK Gelände; nur die aktiven
//                   Schichten zählen (ab OK Gelände, die unterste unbegrenzt), φ darf 0 sein (dann c > 0).
//                   Schema: docs/web/schema-fundament.md
//   H: 7,              Wandhöhe [m] = Tiefe der Sohle (Baugrubensohle, Gelände der passiven Seite) unter OK Gelände
//   q: 10,             Auflast auf dem Gelände der aktiven Seite [kN/m²]
//   qCategory: 'Q1',   'G' | 'GE' | 'Q1' | 'Q2' – nur Stützmauer: G und GE (ständig) wirken auch als haltendes Gewicht
//   gws: null,         Grundwasserspiegel [m unter OK Gelände der aktiven Seite]; null = kein Grundwasser
//   alpha: 0,          Wandneigung α [°] (Vorzeichen wie Skript Kap. 6 / Desktop-Eingabe)
//   beta: 0,           Geländeneigung β [°] der aktiven Seite
//   betaAllLayers: true, β gilt in allen aktiven Schichten (wie das Skript, Kap. 10); false = nur in der obersten
//                      Schicht, darunter β = 0 (Verhalten der Desktop-App und von Web vor 2026-12). Fehlt das Feld
//                      (ältere Datei, älterer Link), gilt der Standard true.
//   delta: '2/3',      Wandreibung aktiv δ/φ: '0' | '1/3' | '2/3'  (passiv δ_p = −φ/3 wie Desktop; mit mehreren Ankern nie mehr als aktiv)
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
//          Dazu, nur wenn nötig (js/soil-classes.js): soil 'CM' (gewählte USCS-Klasse), est ['phi', 'gamma'] (Felder, in
//          denen der Schätzwert dieser Klasse steht) und pre ['phi', 'gamma'] (Felder einer neuen Schicht, die noch so
//          sind, wie die App sie vorgefüllt hat). Fehlt in älteren Ständen.
//   sheetPile: {
//     anchored: false,        verankert statt unverankert
//     method: 'kap8',         verankerte Wand: 'kap8' (ein Anker auf 0.2 H, Tabelle Kap. 8) | 'beam' (1 bis 5 Anker in freier
//                             Tiefe, Durchlaufträger mit allen Bauzuständen, js/anchored-wall.js); zählt nur mit anchored
//     anchors: [],            Ankerlagen von oben nach unten [m unter OK Gelände], höchstens 5; nur bei method 'beam'
//     overdig: 0.5,           Voraushub unter die nächste Ankerlage, bevor sie gesetzt wird [m]
//     loadFigure: 'both',     Lastfigur des umgelagerten Erddrucks: 'both' (grösserer Wert zählt) | 'rect' | 'trap'
//     loadFactor: 1.3,        Zuschlag auf den aktiven Erddruck bei der Umlagerung
//     foot: 'zero',           Fussauflager: 'zero' (im Lastnullpunkt unter der Sohle) | 'sole' (in der Aushubsohle) |
//                             'none' (keines: nur der Endzustand, die Wand endet an der Sohle, ab zwei Lagen)
//                             Die sechs Felder fehlen in älteren Ständen: dann gelten diese Werte.
//     u: 0,                   Kopfüberstand über OK Gelände [m]
//     gammaG: 1.0,            Partialfaktor (Kap. 8: 1.0, wahlweise 1.35)
//     coefAlpha: null,        Beiwert α (Länge), nur wenn φ keine Zeile der Tabelle Kap. 8 ist (sonst gilt die Tabelle)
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
//     terrainWedge: false,    Geländekeil-Gewichte (β) mitrechnen – nur noch für die Rundreise mit der Desktop-Datei:
//                             Web rechnet den Erddruck auf der lotrechten Ebene durch das Fersenende und zählt die
//                             Erde bis zu dieser Ebene immer als Gewicht (retaining-wall.js, WEB-PLAN.md §7)
//     slidingCohesion: false, Kohäsion in der Sohle beim Gleiten ansetzen (c/γ_c · b); aus: nur Reibung
//     pressureOn: 'heel',     Erddruck auf 'heel' (lotrechte Ebene durch das Fersenende, Skript Kap. 10, Erde bis zur
//                             Ebene als Gewicht) | 'back' (Wandrücken bis OK Gelände an der Wand, ohne Erdkeil über
//                             der Ferse – wie Desktop-App und Fachabschluss)
//     crownDrop: 0,           schräge Mauerkrone [cm]: die vordere obere Ecke (Luftseite) liegt um diesen Betrag tiefer
//                             als die hintere (Erdseite); negativ = vorn höher. Der Kronenüberstand gilt an der Erdseite.
//     soleAngle: 0,           geneigte Sohle α_s [°], 0 … 20: die Sohle dreht um die untere Spornecke, die Ferse liegt
//                             um b · tan α_s tiefer (Gleiten in der schiefen Fuge, Sohldruck auf b′ = b / cos α_s)
//     keyX: 0, keyB: 0, keyT: 0,  Schubnocke unter der Sohle [cm]: Abstand der Vorderseite von der Spornspitze, Breite,
//                             Tiefe unter der Sohle; keyT = 0 heisst keine Nocke
//                             Die fünf Felder fehlen in älteren Dateien und Links: dann gilt 0 (die bisherige Form).
//     gammaStab: 0.9, gammaPhi: 1.2, gammaE: 1.35, gammaC: 1.5,
//     influenceDepth: null,   Einflusstiefe [m] für die Setzung (null = keine Setzung)
//     Js: null,               Setzungsbeiwert J_s (null = keine Setzung)
//   },
//   slope: {                  Böschung (nur Modus slope)
//     angle: 33.7,            Böschungsneigung β [°] gegen die Waagrechte, 5 … 85
//     qDist: 0,               Abstand der Auflast von der Böschungskante [m]
//     qWidth: null,           Breite der Auflast [m]; null = unbegrenzt
//     water: 'level',         'level' = waagrechter GWS (gws = Tiefe unter der Krone) | 'parallel' = Hangwasser
//                             parallel zum Gelände (gws = Flurabstand, 0 = Wasser bis OK Gelände)
//     Freq: 1.3,              erforderliche Sicherheit F_erf (Vorgabe der Norm bzw. des Projekts); zählt nur bei method 'char'
//     method: 'char',         Nachweis: 'char' (Kap. 9: charakteristische Werte, F ≥ F_erf) | 'sia267' (Bemessungswerte
//                             nach SIA 267: tan φ / 1.2, c / 1.5, Auflast × 1.3, F_d ≥ 1.0). Fehlt in älteren Ständen: 'char'.
//     berms: [],              Bermen von unten nach oben, höchstens 3: { z: Höhe über dem Fuss [m] (0 < z < H,
//                             aufsteigend), b: Breite [m], angle: Neigung der Böschung über der Berme [°] (null = wie
//                             β) }. Fehlt in älteren Ständen: dann keine Berme.
//     ownCircle: null,        eigener Gleitkreis zum Nachrechnen nach Bishop: null = aus | { x, y, R } [m] – Mittelpunkt
//                             x ab der Böschungskante (nach rechts positiv), y ab dem Fuss (nach oben positiv), Radius R
//                             (Koordinaten wie Rechenkern und Lösungsweg: Fuss (−L | 0), Kante (0 | H)). Zusätzliche
//                             Prüfung neben der Suche, ohne Mindestbreite b_min; Urteil bleibt beim gesuchten Kreis.
//                             Fehlt in älteren Ständen: aus.
//     freeSurface: false,     Umschalter „Freie Gleitfläche (Spencer)“: true = zusätzlich frei geformte Gleitflächen
//                             suchen und nach Spencer bewerten; massgebend ist dann das kleinere F von Kreis und Fläche.
//                             Fehlt in älteren Ständen: false (nur Bishop wie Kap. 9).
//     heights: 'relative',    Eingabe der Höhen: 'relative' (H und z über dem Fuss, GWS unter der Krone) | 'levels' (Koten
//                             in m ü. M.: Böschungsoberkante BOK, -unterkante BUK, Bermen, waagrechter GWS). Gerechnet
//                             wird immer mit H, z und gws; Kote = toeLevel + Höhe über dem Fuss. Fehlt in älteren
//                             Ständen: 'relative'.
//     toeLevel: 0,            Kote der Böschungsunterkante BUK [m ü. M.], −500 … 9000; zählt nur mit heights 'levels'.
//                             Fehlt in älteren Ständen: 0.
//   },
//   footing: {                Fundament (nur Modus footing)
//     shape: 'rect',          'strip' (Streifen, Lasten je m) | 'rect' (Einzelfundament b × l)
//     b: 2, l: 3, t: 1,       Breite (kürzere Seite), Länge, Einbindetiefe [m]
//     VG: 1000, VQ: 0,        ständige / veränderliche Last [kN bzw. kN/m], mit Eigengewicht
//     eb: 0, el: 0,           Ausmitte in Richtung b bzw. l [m]
//     deltaR: 0, alpha: 0, beta: 0,   Lastneigung δ_R, Sohlneigung α, Geländeneigung β [°]
//     gammaG: 1.35, gammaQ: 1.5, gammaPhi: 1.2, gammaC: 1.5, gammaGamma: 1.0, gammaR: 1.0,
//     zs: null,               Einflusstiefe unter der Sohle für die Setzung [m]; null = keine Setzung
//     netPressure: false,     Setzung aus p − Σγ′·h bis zur Sohle (Aushubentlastung, unter dem GWS mit γ′)
//   },
//   view: { decimals: 2, pressure: 'normal' | 'overlay' | 'cohesion', style: 'simple' | 'hatch' | 'book' | 'sepia' | 'accent' },
//          style: Zeichenstil der Skizze (Menü „Stil“: Einfach, Schraffur, Lehrbuch, Sepia, Tusche). Ältere Stände
//          kennen nur den Haken hatch: true; sanitizeModel liest ihn als 'hatch'. Der Zoom der Skizze gehört nicht ins
//          Modell.
// }
// IDs der Schichten sind ganze Zahlen ≥ 0 und bleiben beim Löschen anderer Schichten gleich.

import { readSoil, soilClass } from './soil-classes.js';

export const MODES = ['earth', 'atRest', 'sheetPile', 'wall', 'slope', 'footing'];
export const SLOPE_WATER = ['level', 'parallel'];
// Nachweis der Böschung: Kap. 9 mit charakteristischen Werten (Standard) oder mit Bemessungswerten nach SIA 267
export const SLOPE_METHODS = ['char', 'sia267'];
// Eingabe der Höhen der Böschung: über dem Fuss (Standard) oder als Koten in m ü. M.
export const SLOPE_HEIGHTS = ['relative', 'levels'];
export const FOOTING_SHAPES = ['strip', 'rect'];
export const DELTA_RATIOS = ['0', '1/3', '2/3'];
export const Q_CATEGORIES = ['G', 'GE', 'Q1', 'Q2'];
export const WALL_AXES = ['toeL', 'wallL', 'wallR', 'heelR'];
export const WALL_PRESSURE_PLANES = ['heel', 'back'];
export const PRESSURE_VIEWS = ['normal', 'overlay', 'cohesion'];
// Zeichenstile der Skizze in der Reihenfolge des Menüs (gleich wie FIGURE_STYLES in figure.js)
export const SKETCH_STYLES = ['simple', 'hatch', 'book', 'sepia', 'accent'];
// Stil, mit dem die App beginnt und der ohne Angabe gilt (Wunsch des Nutzers vom 07.12.2026: Schraffur)
export const DEFAULT_SKETCH_STYLE = 'hatch';
export const SOIL_KINDS = ['fine', 'coarse', 'custom'];
// Verankerte Spundwand: Rechenweg, Lastfigur und Fussauflager (js/anchored-wall.js)
export const SHEET_METHODS = ['kap8', 'beam'];
export const SHEET_FIGURES = ['both', 'rect', 'trap'];
export const SHEET_FEET = ['zero', 'sole', 'none'];
export const STEELS = ['S240', 'S270', 'S355'];
export const GAMMA_W = 10; // kN/m³ wie Desktop und Skript

// Grenzen der Eingabe (wie Desktop: γ 10–30, φ 0–90 (Rechnung braucht φ > 0), c 0–200)
// Stützmauer: Masse 0 … 100 m (in cm), Teilsicherheitsbeiwerte 0.1 … 10, Setzung Einflusstiefe 0.01 … 200 m und J_s
// 0.001 … 100. Spundwand: Kopfüberstand 0 … 100 m, Beiwerte α, β, δ 0.0001 … 1000 (δ auch als Tausenderwert 111),
// zulässige Spannung 1 … 1000 N/mm², eigenes F_min 0.1 … 10. Ohne Obergrenze legten 1e9 cm die Skizze lahm.
export const LIMITS = {
  layers: 30, title: 120,
  H: [0.01, 100], depth: [0, 200], q: [0, 10000], angle: [-45, 45],
  h: [0.01, 100], gamma: [10, 30], phi: [0.1, 60], c: [0, 200], ME: [0.01, 100000],
  cm: [0, 10000], factor: [0.1, 10], decimals: [0, 4],
  // Schräge Krone ±10 m; geneigte Sohle 0 … 20°: negative Werte (Ferse höher) mindern den Gleitwiderstand und sind
  // nicht vorgesehen, über 20° (tan = 0.36) wird die Fuge steiler, als es Aushub und Reibung üblich zulassen
  crownDrop: [-1000, 1000], soleAngle: [0, 20],
  influenceDepth: [0.01, 200], Js: [0.001, 100],
  u: [0, 100], coef: [0.0001, 1000], sigma: [1, 1000], Fmin: [0.1, 10],
  // Mehrfach verankert: höchstens 5 Lagen, Voraushub 0 … 3 m, Zuschlag der Umlagerung 1 … 2
  anchors: 5, anchorZ: [0, 100], overdig: [0, 3], loadFactor: [1, 2],
  // Böschung: Neigung 5 … 85° (flacher ist keine Böschung, steiler eine Wand), F_erf 1 … 5 (unter 1 wäre die Böschung rechnerisch instabil), Auflast bis 1 km
  slopeAngle: [5, 85], Freq: [1, 5], qDist: [0, 1000], qWidth: [0.01, 1000],
  // Bermen: höchstens 3, Höhe über dem Fuss und Breite wie Schichtdicken (0.01 … 100 m)
  berms: 3, bermZ: [0.01, 100], bermB: [0.01, 100],
  // Koten der Böschung (m ü. M.): vom Toten Meer bis über die höchsten Gipfel
  level: [-500, 9000],
  // Eigener Gleitkreis: Mittelpunkt ±1 km wie die Auflast, Radius 0.01 m … 1 km
  ownXY: [-1000, 1000], ownR: [0.01, 1000],
  // Fundament (gleich wie FOOTING_LIMITS in footing.js): φ darf 0 sein (undrainiert), Neigungen 0 … 30° wie die
  // Gültigkeit der Neigungsfaktoren, Lastneigung bis 45°
  footB: [0.1, 100], footL: [0.1, 1000], footT: [0, 50], footV: [0, 1e6], footE: [0, 50], deltaR: [0, 45],
  footAngle: [0, 30], zs: [0.01, 200], phiFooting: [0, 60],
};

// Steifemodul, ab dem eine Meldung nachfragt: Wer M_E in kN/m² eintippt, liegt um den Faktor 1000 daneben (18000 statt
// 18 MN/m²) und bekam eine Setzung von 0.00 cm (Prüfrunde 19.12.2026)
export const ME_ASK = 500;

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
    axis: 'toeL', terrainWedge: false, slidingCohesion: false, pressureOn: 'heel',
    crownDrop: 0, soleAngle: 0, keyX: 0, keyB: 0, keyT: 0,
    gammaStab: 0.9, gammaPhi: 1.2, gammaE: 1.35, gammaC: 1.5,
    influenceDepth: null, Js: null,
  };
}

export function defaultSheetPile() {
  return {
    anchored: false, method: 'kap8', anchors: [], overdig: 0.5, loadFigure: 'both', loadFactor: 1.3, foot: 'zero',
    u: 0, gammaG: 1.0,
    coefAlpha: null, coefBeta: null, coefDelta: null, coefFor: '',
    sigma: { S240: 160, S270: 180, S355: 240 },
    soil: 'fine', Fmin: null,
  };
}

export function defaultSlope() {
  return { angle: 33.7, qDist: 0, qWidth: null, water: 'level', Freq: 1.3, berms: [], method: 'char', ownCircle: null, freeSurface: false, heights: 'relative', toeLevel: 0 };
}

export function defaultFooting() {
  return {
    shape: 'rect', b: 2, l: 3, t: 1, VG: 1000, VQ: 0, eb: 0, el: 0, deltaR: 0, alpha: 0, beta: 0,
    gammaG: 1.35, gammaQ: 1.5, gammaPhi: 1.2, gammaC: 1.5, gammaGamma: 1.0, gammaR: 1.0,
    zs: null, netPressure: false,
  };
}

// Felder des Fundaments → [Grenze in LIMITS, Einheit]; die Beiwerte nutzen LIMITS.factor
export const FOOTING_FIELDS = {
  b: ['footB', 'm'], l: ['footL', 'm'], t: ['footT', 'm'], VG: ['footV', ''], VQ: ['footV', ''],
  eb: ['footE', 'm'], el: ['footE', 'm'], deltaR: ['deltaR', '°'], alpha: ['footAngle', '°'], beta: ['footAngle', '°'],
};
export const SHEET_GAMMA_G = [1, 1.35]; // Auswahl des Partialfaktors der Spundwand (Kap. 8: 1.0, wahlweise 1.35)
export const FOOTING_FACTOR_FIELDS = ['gammaG', 'gammaQ', 'gammaPhi', 'gammaC', 'gammaGamma', 'gammaR'];

export function emptyModel() {
  return {
    v: 1, title: '', mode: 'earth',
    H: 5, q: 0, qCategory: 'Q1', gws: null,
    alpha: 0, beta: 0, betaAllLayers: true, delta: '2/3',
    T: 0, alphaP: 0, betaP: 0, pSole: 0,
    continueLast: true, passiveFromActive: false, minPressure: true, ratioRequired: 1.35,
    layers: [],
    sheetPile: defaultSheetPile(),
    wall: defaultWall(5),
    slope: defaultSlope(),
    footing: defaultFooting(),
    view: { decimals: 2, pressure: 'normal', style: DEFAULT_SKETCH_STYLE },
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
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

// Liefert immer ein vollständiges Modell; unbrauchbare Werte fallen auf Standardwerte zurück.
// Werte ausserhalb der Grenzen bleiben stehen (inputIssues meldet sie), damit Tippfehler sichtbar bleiben. Eine
// ungültige Zahl NaN (Zwischenspeicher und Verlauf halten getippten Unsinn so fest) bleibt NaN und damit ein
// Eingabefehler – sie wird nicht still zum Standardwert.
// report (Liste oder null): Pfade der Angaben, die vorhanden, aber unbrauchbar waren und ersetzt oder weggelassen
// wurden ('H', 'wall.bR', 'layers.2.phi', 'layers.3' für eine weggelassene Schicht), für die Meldung beim Öffnen.
export function sanitizeModel(raw, report = null) {
  const base = emptyModel();
  if (!raw || typeof raw !== 'object') return base;
  const bad = (path) => { if (Array.isArray(report)) report.push(path); };
  // Zahl lesen; nullable: null bzw. leer heisst „keine Angabe“ und ist gültig
  const read = (value, fallback, path, nullable = false) => {
    if (value === undefined) return fallback;
    if (typeof value === 'number' && Number.isNaN(value)) return NaN;
    if (value === null || value === '') {
      if (!nullable) bad(path);
      return fallback;
    }
    const n = num(value, NaN); // Vorgabe NaN, weil ein übergebenes undefined den Standardwert null auslösen würde
    if (Number.isNaN(n)) {
      bad(path);
      return fallback;
    }
    return n;
  };
  const choose = (value, list, fallback, path) => {
    if (value !== undefined && !list.includes(value)) bad(path);
    return pick(value, list, fallback);
  };
  const flag = (value, fallback, path) => {
    if (value !== undefined && typeof value !== 'boolean') bad(path);
    return bool(value, fallback);
  };
  const part = (value, path) => {
    if (value !== undefined && value !== null && !isObject(value)) bad(path);
    return isObject(value) ? value : {};
  };
  const m = base;
  if (raw.title !== undefined && typeof raw.title !== 'string') bad('title');
  m.title = typeof raw.title === 'string' ? raw.title.slice(0, LIMITS.title) : '';
  m.mode = choose(raw.mode, MODES, 'earth', 'mode');
  m.H = read(raw.H, base.H, 'H');
  m.q = read(raw.q, 0, 'q');
  m.qCategory = choose(raw.qCategory, Q_CATEGORIES, 'Q1', 'qCategory');
  m.gws = read(raw.gws, null, 'gws', true);
  m.alpha = read(raw.alpha, 0, 'alpha');
  m.beta = read(raw.beta, 0, 'beta');
  m.betaAllLayers = flag(raw.betaAllLayers, true, 'betaAllLayers');
  if (raw.delta !== undefined && !DELTA_RATIOS.includes(String(raw.delta))) bad('delta');
  m.delta = pick(String(raw.delta ?? ''), DELTA_RATIOS, '2/3');
  m.T = read(raw.T, 0, 'T');
  m.alphaP = read(raw.alphaP, 0, 'alphaP');
  m.betaP = read(raw.betaP, 0, 'betaP');
  m.pSole = read(raw.pSole, 0, 'pSole');
  m.continueLast = flag(raw.continueLast, true, 'continueLast');
  m.passiveFromActive = flag(raw.passiveFromActive, false, 'passiveFromActive');
  m.minPressure = flag(raw.minPressure, true, 'minPressure');
  // ohne eigenes Feld in der App (Datei, Link): ungültig oder ausserhalb 1 … 10 gilt 1.35, die Meldung beim Öffnen nennt
  // es (Prüfrunde 10.12.2026: 0, −1 oder NaN wurden still zu 1.35, 0.5 und 50 galten ungeprüft)
  const ratio = read(raw.ratioRequired, 1.35, 'ratioRequired');
  const ratioOk = Number.isFinite(ratio) && ratio >= 1 && ratio <= 10;
  m.ratioRequired = ratioOk ? ratio : 1.35;
  if (!ratioOk) bad('ratioRequired');

  if (raw.layers !== undefined && !Array.isArray(raw.layers)) bad('layers');
  const layers = Array.isArray(raw.layers) ? raw.layers.slice(0, LIMITS.layers) : [];
  const used = new Set();
  m.layers = [];
  layers.forEach((item, index) => {
    if (!isObject(item)) {
      bad(`layers.${index}`);
      return;
    }
    let id = Number.isInteger(item.id) && item.id >= 0 && !used.has(item.id) ? item.id : null;
    if (id === null) id = Math.max(-1, ...used) + 1;
    used.add(id);
    const at = `layers.${index}`;
    if (item.side !== undefined && item.side !== 'active' && item.side !== 'passive') bad(`${at}.side`);
    m.layers.push({
      id,
      side: item.side === 'passive' ? 'passive' : 'active',
      h: read(item.h, null, `${at}.h`),
      gamma: read(item.gamma, null, `${at}.gamma`),
      phi: read(item.phi, null, `${at}.phi`),
      c: read(item.c, 0, `${at}.c`, true) ?? 0,
      ME: read(item.ME, null, `${at}.ME`, true),
    });
    // Bodenklasse, Schätzwerte und Vorgaben: Felder nur, wenn es sie gibt
    if (item.soil !== undefined && item.soil !== null && item.soil !== '' && !soilClass(item.soil)) bad(`${at}.soil`);
    readSoil(item, m.layers[m.layers.length - 1]);
  });

  const sp = part(raw.sheetPile, 'sheetPile');
  // γ_G kennt nur die zwei Werte der Auswahl. Ein anderer Wert (Datei, Link) würde gerechnet, während das Feld „1.00“ zeigt
  // (Prüfrunde 19.12.2026: γ_G = 0.1 gab 3.50 m statt 7.21 m mit ✓). Ersetzt und mit
  // beiden Werten gemeldet (aus 1.5 wird der kleinere Wert 1.35).
  const sheetGammaG = (value) => {
    if (Number.isNaN(value) || SHEET_GAMMA_G.includes(value)) return value;
    bad('sheetPile.gammaG');
    return value > 1 ? 1.35 : 1.0;
  };
  const spBase = defaultSheetPile();
  const sigma = part(sp.sigma, 'sheetPile.sigma');
  m.sheetPile = {
    anchored: flag(sp.anchored, false, 'sheetPile.anchored'),
    method: choose(sp.method, SHEET_METHODS, 'kap8', 'sheetPile.method'),
    anchors: [],
    overdig: read(sp.overdig, spBase.overdig, 'sheetPile.overdig'),
    loadFigure: choose(sp.loadFigure, SHEET_FIGURES, 'both', 'sheetPile.loadFigure'),
    loadFactor: read(sp.loadFactor, spBase.loadFactor, 'sheetPile.loadFactor'),
    foot: choose(sp.foot, SHEET_FEET, 'zero', 'sheetPile.foot'),
    u: read(sp.u, 0, 'sheetPile.u', true) ?? 0,
    gammaG: sheetGammaG(read(sp.gammaG, 1.0, 'sheetPile.gammaG')),
    coefAlpha: read(sp.coefAlpha, null, 'sheetPile.coefAlpha', true),
    coefBeta: read(sp.coefBeta, null, 'sheetPile.coefBeta', true),
    coefDelta: read(sp.coefDelta, null, 'sheetPile.coefDelta', true),
    coefFor: typeof sp.coefFor === 'string' ? sp.coefFor.slice(0, 80) : '',
    sigma: Object.fromEntries(STEELS.map((steel) => [steel, read(sigma[steel], spBase.sigma[steel], `sheetPile.sigma.${steel}`)])),
    soil: choose(sp.soil, SOIL_KINDS, 'fine', 'sheetPile.soil'),
    Fmin: read(sp.Fmin, null, 'sheetPile.Fmin', true),
  };
  if (sp.anchors !== undefined && !Array.isArray(sp.anchors)) bad('sheetPile.anchors');
  (Array.isArray(sp.anchors) ? sp.anchors : []).forEach((z, index) => {
    if (index >= LIMITS.anchors) bad('sheetPile.anchors');
    else m.sheetPile.anchors.push(read(z, NaN, `sheetPile.anchors.${index}`));
  });
  // Rechenweg „1 bis 5 Anker“ ohne eine einzige Lage gibt es in der Eingabe nicht: Vorschlag wie beim Einschalten
  if (m.sheetPile.method === 'beam' && !m.sheetPile.anchors.length) m.sheetPile.anchors = suggestAnchors(m.H, defaultAnchorCount(m.H));

  const w = part(raw.wall, 'wall');
  const wBase = defaultWall(Math.max(0.5, Number.isFinite(m.H) && m.H > 0 ? m.H : 5));
  m.wall = { ...wBase };
  for (const key of ['hW', 'bWtop', 'bW', 'bL', 'bR', 'hFL', 'hFM', 'hFR', 'crown']) m.wall[key] = read(w[key], wBase[key], `wall.${key}`);
  for (const key of WALL_SHAPE_FIELDS) m.wall[key] = read(w[key], 0, `wall.${key}`);
  m.wall.axis = choose(w.axis, WALL_AXES, 'toeL', 'wall.axis');
  m.wall.terrainWedge = flag(w.terrainWedge, false, 'wall.terrainWedge');
  m.wall.slidingCohesion = flag(w.slidingCohesion, false, 'wall.slidingCohesion');
  m.wall.pressureOn = choose(w.pressureOn, WALL_PRESSURE_PLANES, 'heel', 'wall.pressureOn');
  for (const key of ['gammaStab', 'gammaPhi', 'gammaE', 'gammaC']) m.wall[key] = read(w[key], wBase[key], `wall.${key}`);
  m.wall.influenceDepth = read(w.influenceDepth, null, 'wall.influenceDepth', true);
  m.wall.Js = read(w.Js, null, 'wall.Js', true);

  // Böschung; fehlt in Ständen vor dem Modus Böschung: dann die Standardwerte
  const sl = part(raw.slope, 'slope');
  const slBase = defaultSlope();
  m.slope = {
    angle: read(sl.angle, slBase.angle, 'slope.angle'),
    qDist: read(sl.qDist, 0, 'slope.qDist', true) ?? 0,
    qWidth: read(sl.qWidth, null, 'slope.qWidth', true),
    water: choose(sl.water, SLOPE_WATER, 'level', 'slope.water'),
    Freq: read(sl.Freq, slBase.Freq, 'slope.Freq'),
    berms: [],
    // Nachweis; fehlt in Ständen vor dem Umschalter: Kap. 9 (charakteristisch), unbekannte Werte ebenso (gemeldet)
    method: choose(sl.method, SLOPE_METHODS, 'char', 'slope.method'),
    // Eigener Gleitkreis; fehlt in älteren Ständen: aus
    ownCircle: null,
    // Freie Gleitfläche (Spencer); fehlt in älteren Ständen: aus, kein Wahrheitswert → aus (gemeldet)
    freeSurface: flag(sl.freeSurface, false, 'slope.freeSurface'),
    // Höhen als Koten; fehlt in älteren Ständen: Höhen über dem Fuss, BUK 0
    heights: choose(sl.heights, SLOPE_HEIGHTS, 'relative', 'slope.heights'),
    toeLevel: read(sl.toeLevel, 0, 'slope.toeLevel'),
  };
  // Eigener Gleitkreis: null bzw. fehlend = aus; kein Objekt oder ein Objekt ohne x, y und R ist Unsinn → aus (gemeldet).
  // Ein Objekt mit Angaben bleibt; unlesbare Zahlen werden null (gemeldet) und meldet dann inputIssues am Feld.
  if (sl.ownCircle !== undefined && sl.ownCircle !== null) {
    const oc = sl.ownCircle;
    if (!isObject(oc) || (oc.x === undefined && oc.y === undefined && oc.R === undefined)) bad('slope.ownCircle');
    else {
      const value = (key) => {
        const path = `slope.ownCircle.${key}`;
        if (oc[key] === undefined) {
          bad(path);
          return null;
        }
        return read(oc[key], null, path);
      };
      m.slope.ownCircle = { x: value('x'), y: value('y'), R: value('R') };
    }
  }
  if (sl.berms !== undefined && !Array.isArray(sl.berms)) bad('slope.berms');
  (Array.isArray(sl.berms) ? sl.berms : []).forEach((item, index) => {
    const at = `slope.berms.${index}`;
    // Unbrauchbare Einträge und alles nach der dritten gültigen Berme fallen weg (gemeldet)
    if (!isObject(item) || m.slope.berms.length >= LIMITS.berms) {
      bad(at);
      return;
    }
    m.slope.berms.push({
      z: read(item.z, null, `${at}.z`),
      b: read(item.b, null, `${at}.b`),
      angle: read(item.angle, null, `${at}.angle`, true),
    });
  });

  // Fundament; fehlt in Ständen vor dem Modus Fundament: dann die Standardwerte
  const ft = part(raw.footing, 'footing');
  const ftBase = defaultFooting();
  m.footing = { ...ftBase, shape: choose(ft.shape, FOOTING_SHAPES, ftBase.shape, 'footing.shape') };
  for (const key of [...Object.keys(FOOTING_FIELDS), ...FOOTING_FACTOR_FIELDS]) m.footing[key] = read(ft[key], ftBase[key], `footing.${key}`);
  m.footing.zs = read(ft.zs, null, 'footing.zs', true);
  m.footing.netPressure = flag(ft.netPressure, false, 'footing.netPressure');

  const view = part(raw.view, 'view');
  const decimals = read(view.decimals, 2, 'view.decimals');
  m.view = {
    decimals: Number.isFinite(decimals) ? Math.min(4, Math.max(0, Math.round(decimals))) : 2,
    pressure: choose(view.pressure, PRESSURE_VIEWS, 'normal', 'view.pressure'),
    // Stil; ältere Stände (Datei, Link, Zwischenspeicher) haben nur den Haken hatch: ein gesetzter Haken bleibt
    // Schraffur, ein abgewählter bleibt die einfache Skizze. Ohne Angabe und bei unbekannten Stilen der Standard.
    style: view.style !== undefined ? choose(view.style, SKETCH_STYLES, DEFAULT_SKETCH_STYLE, 'view.style')
      : view.hatch === true ? 'hatch' : view.hatch === false ? 'simple' : DEFAULT_SKETCH_STYLE,
  };
  return m;
}

// ---------- Eingabeprüfung ----------
// Liefert [{ code, field, id?, params }]; die Texte stehen in messages.js (Bereich „model“).
// field: Name des Feldes im Modell ('H', 'gws', 'layer.phi', 'wall.bW' …), id: Schicht-ID bei Schichtfeldern.

const outside = (value, [lo, hi]) => !Number.isFinite(value) || value < lo || value > hi;
const blank = (value) => value === null || value === undefined;

// Masse der Stützmauer (cm) und Teilsicherheitsbeiwerte: geprüft nur im Modus Stützmauer, die Felder der Spundwand nur
// im Modus Spundwand (in den anderen Modi sind die Felder ausgeblendet und gehen nicht in die Rechnung ein)
export const WALL_CM_FIELDS = ['hW', 'bWtop', 'bW', 'bL', 'bR', 'hFL', 'hFM', 'hFR', 'crown'];
export const WALL_FACTOR_FIELDS = ['gammaStab', 'gammaPhi', 'gammaE', 'gammaC'];
// Neue Formen (schräge Krone, geneigte Sohle, Schubnocke): Standard 0 = die bisherige Form
export const WALL_SHAPE_FIELDS = ['crownDrop', 'soleAngle', 'keyX', 'keyB', 'keyT'];
// Feld → [Grenze in LIMITS, Einheit]
export const WALL_SHAPE_LIMITS = { crownDrop: ['crownDrop', 'cm'], soleAngle: ['soleAngle', '°'], keyX: ['cm', 'cm'], keyB: ['cm', 'cm'], keyT: ['cm', 'cm'] };

// Code der Meldung: „keine Zahl“ (leer, Text, NaN) oder „ausserhalb“.
// coefFromTable: Die Spundwand liest α, β, δ aus der Tabelle Kap. 8 (app.js, sheet-pile.js tableCoefficients) – dann
// sind die Felder ausgeblendet, und ein alter ungültiger Wert darin darf nichts sperren.
export function inputIssues(model, { coefFromTable = false } = {}) {
  const issues = [];
  const add = (code, field, params = {}, id) => issues.push(id === undefined ? { code, field, params } : { code, field, id, params });
  const range = (value, limits, field, unit, id) => {
    if (!outside(value, limits)) return;
    add(Number.isFinite(value) ? 'valueRange' : 'valueNotNumber', field, { value, min: limits[0], max: limits[1], unit }, id);
  };
  // Böschung mit Koten: H, z und der waagrechte GWS kommen aus den Koten (BOK, BUK, Berme, GWS) – die Meldungen dazu
  // stehen unten im Block der Böschung und nennen die Koten
  const levels = model.mode === 'slope' && !!model.slope && model.slope.heights === 'levels';
  const gwsLevel = levels && model.slope.water === 'level';
  // H zählt im Modus Fundament nicht (das Feld ist dort ausgeblendet; ein alter Wert darf nichts sperren)
  if (model.mode !== 'footing' && !levels) range(model.H, LIMITS.H, 'H', 'm');
  range(model.q, LIMITS.q, 'q', 'kN/m²');
  if (model.gws !== null && !gwsLevel) range(model.gws, LIMITS.depth, 'gws', 'm');
  // Böschung: nur Höhe, Auflast, Wasser, aktive Schichten und die eigenen Felder – Wand, passive Seite und Bauteile
  // sind ausgeblendet und zählen nicht (ein alter ungültiger Wert darin darf nichts melden)
  if (model.mode === 'slope') {
    const s = model.slope && typeof model.slope === 'object' ? model.slope : {};
    if (!activeLayers(model).length) add('noActiveLayer', 'layers', { sideless: true });
    for (const layer of activeLayers(model)) {
      range(layer.h, LIMITS.h, 'layer.h', 'm', layer.id);
      range(layer.gamma, LIMITS.gamma, 'layer.gamma', 'kN/m³', layer.id);
      range(layer.phi, LIMITS.phi, 'layer.phi', '°', layer.id);
      range(layer.c, LIMITS.c, 'layer.c', 'kN/m²', layer.id);
    }
    range(s.angle, LIMITS.slopeAngle, 'slope.angle', '°');
    if (!blank(s.qDist)) range(s.qDist, LIMITS.qDist, 'slope.qDist', 'm');
    if (!blank(s.qWidth)) range(s.qWidth, LIMITS.qWidth, 'slope.qWidth', 'm');
    // F_erf zählt nur im Nachweis nach Kap. 9; mit Bemessungswerten (SIA 267) gilt fest 1.0 und das Feld ist grau
    if (s.method !== 'sia267') range(s.Freq, LIMITS.Freq, 'slope.Freq', '');
    // Koten: BUK im Bereich; BOK über der BUK (H = BOK − BUK im Bereich von H); GWS unter der BOK. Ohne gültige BUK
    // meldet nur die BUK (die übrigen Koten hängen an ihr).
    const toe = levels ? s.toeLevel : NaN;
    const toeOk = Number.isFinite(toe);
    const kote = (h) => Math.round((toe + h) * 1e6) / 1e6;
    const levelLimits = { min: LIMITS.level[0], max: LIMITS.level[1], unit: 'm ü. M.' };
    if (levels) {
      range(toe, LIMITS.level, 'slope.toeLevel', 'm ü. M.');
      if (!Number.isFinite(model.H)) add('valueNotNumber', 'H', levelLimits);
      else if (toeOk && outside(model.H, LIMITS.H)) add('slopeCrestLevel', 'H', { H: model.H, min: LIMITS.H[0], max: LIMITS.H[1] });
      if (gwsLevel && model.gws !== null) {
        if (!Number.isFinite(model.gws)) add('valueNotNumber', 'gws', levelLimits);
        else if (toeOk && Number.isFinite(model.H) && outside(model.gws, LIMITS.depth)) add('slopeGwsLevel', 'gws', { crest: kote(model.H), gws: model.gws, max: LIMITS.depth[1] });
      }
    }
    // Bermen: Höhe innerhalb der Böschung und von unten nach oben, Breite, Neigung darüber (leer = wie β); mit Koten
    // nennen die Meldungen die Koten statt z
    let below = 0;
    (Array.isArray(s.berms) ? s.berms : []).forEach((berm, i) => {
      const at = `slope.berms.${i}`;
      const params = { berm: i + 1 };
      const named = levels && toeOk;
      if (levels && !Number.isFinite(berm.z)) add('valueNotNumber', `${at}.z`, levelLimits);
      else if (levels && !toeOk) {
        // ohne gültige BUK keine Lage der Berme: es meldet die BUK
      } else if (named && berm.z < LIMITS.bermZ[0]) add('bermBelowToe', `${at}.z`, { ...params, toe: kote(0) });
      else if (!levels && outside(berm.z, LIMITS.bermZ)) range(berm.z, LIMITS.bermZ, `${at}.z`, 'm');
      else if (Number.isFinite(model.H) && !(berm.z < model.H)) add('bermAboveCrest', `${at}.z`, { ...params, H: model.H, ...(named ? { crest: kote(model.H) } : {}) });
      else if (berm.z > LIMITS.bermZ[1]) range(berm.z, LIMITS.bermZ, `${at}.z`, 'm');
      else if (Number.isFinite(below) && !(berm.z > below)) add('bermOrder', `${at}.z`, { ...params, below, ...(named ? { belowLevel: kote(below) } : {}) });
      below = Number.isFinite(berm.z) ? berm.z : NaN;
      range(berm.b, LIMITS.bermB, `${at}.b`, 'm');
      if (!blank(berm.angle)) range(berm.angle, LIMITS.slopeAngle, `${at}.angle`, '°');
    });
    // Eigener Gleitkreis (nur wenn eingeschaltet): Mittelpunkt und Radius sind Zahlen, R > 0. Ob der Kreis einen
    // Gleitkörper bildet, prüft der Rechenkern (Meldung slOwnCircleInvalid, die übrige Rechnung läuft weiter).
    const oc = s.ownCircle;
    if (oc && typeof oc === 'object') {
      range(oc.x, LIMITS.ownXY, 'slope.ownCircle.x', 'm');
      range(oc.y, LIMITS.ownXY, 'slope.ownCircle.y', 'm');
      range(oc.R, LIMITS.ownR, 'slope.ownCircle.R', 'm');
    }
    return issues;
  }
  // Fundament: Auflast, GWS, aktive Schichten (φ ab 0, M_E) und die eigenen Felder
  if (model.mode === 'footing') {
    const f = model.footing && typeof model.footing === 'object' ? model.footing : {};
    if (!activeLayers(model).length) add('noActiveLayer', 'layers', { sideless: true });
    for (const layer of activeLayers(model)) {
      range(layer.h, LIMITS.h, 'layer.h', 'm', layer.id);
      range(layer.gamma, LIMITS.gamma, 'layer.gamma', 'kN/m³', layer.id);
      range(layer.phi, LIMITS.phiFooting, 'layer.phi', '°', layer.id);
      range(layer.c, LIMITS.c, 'layer.c', 'kN/m²', layer.id);
      if (layer.ME !== null) range(layer.ME, LIMITS.ME, 'layer.ME', 'MN/m²', layer.id);
    }
    const strip = f.shape === 'strip';
    const vUnit = strip ? 'kN/m' : 'kN';
    for (const [key, [limit, unit]] of Object.entries(FOOTING_FIELDS)) {
      if (strip && (key === 'l' || key === 'el')) continue;
      if (blank(f[key])) continue; // von Hand gebautes Modell ohne das Feld: Standardwert
      range(f[key], LIMITS[limit], `footing.${key}`, unit || vUnit);
    }
    for (const key of FOOTING_FACTOR_FIELDS) if (!blank(f[key])) range(f[key], LIMITS.factor, `footing.${key}`, '');
    if (!blank(f.zs)) range(f.zs, LIMITS.zs, 'footing.zs', 'm');
    return issues;
  }
  for (const key of ['alpha', 'beta', 'alphaP', 'betaP']) range(model[key], LIMITS.angle, key, '°');
  range(model.T, LIMITS.depth, 'T', 'm');
  range(model.pSole, LIMITS.q, 'pSole', 'kN/m²');

  const active = activeLayers(model);
  if (!active.length) add('noActiveLayer', 'layers');
  for (const layer of model.layers) {
    range(layer.h, LIMITS.h, 'layer.h', 'm', layer.id);
    range(layer.gamma, LIMITS.gamma, 'layer.gamma', 'kN/m³', layer.id);
    range(layer.phi, LIMITS.phi, 'layer.phi', '°', layer.id);
    range(layer.c, LIMITS.c, 'layer.c', 'kN/m²', layer.id);
    if (layer.ME !== null) range(layer.ME, LIMITS.ME, 'layer.ME', 'MN/m²', layer.id);
  }

  const w = model.wall && typeof model.wall === 'object' ? model.wall : null;
  if (model.mode === 'wall' && w) {
    for (const key of WALL_CM_FIELDS) {
      if (key === 'crown' && blank(w.crown)) continue;
      range(w[key], LIMITS.cm, `wall.${key}`, 'cm');
    }
    for (const key of WALL_SHAPE_FIELDS) {
      if (blank(w[key])) continue; // von Hand gebautes Modell ohne die neuen Felder: gilt als 0
      const [limit, unit] = WALL_SHAPE_LIMITS[key];
      range(w[key], LIMITS[limit], `wall.${key}`, unit);
    }
    for (const key of WALL_FACTOR_FIELDS) range(w[key], LIMITS.factor, `wall.${key}`, '');
    if (!blank(w.influenceDepth)) range(w.influenceDepth, LIMITS.influenceDepth, 'wall.influenceDepth', 'm');
    // J_s in ‰ eingegeben (über der Grenze, durch 1000 plausibel): meldet die Stützmauer (wallJsPermille)
    if (!blank(w.Js) && !jsPermille(w.Js)) range(w.Js, LIMITS.Js, 'wall.Js', '');
  }
  const sp = model.sheetPile && typeof model.sheetPile === 'object' ? model.sheetPile : null;
  if (model.mode === 'sheetPile' && sp) {
    if (!blank(sp.u)) range(sp.u, LIMITS.u, 'sheetPile.u', 'm');
    const beam = isBeamWall(model);
    if (beam) {
      (Array.isArray(sp.anchors) ? sp.anchors : []).forEach((z, i) => range(z, LIMITS.anchorZ, `sheetPile.anchors.${i}`, 'm'));
      if (!blank(sp.overdig) && sp.foot !== 'none') range(sp.overdig, LIMITS.overdig, 'sheetPile.overdig', 'm');
      if (!blank(sp.loadFactor)) range(sp.loadFactor, LIMITS.loadFactor, 'sheetPile.loadFactor', '');
    }
    for (const [key, field] of [['coefAlpha', 'sheetPile.coefAlpha'], ['coefBeta', 'sheetPile.coefBeta'], ['coefDelta', 'sheetPile.coefDelta']]) {
      if (coefFromTable || beam || (key === 'coefDelta' && !sp.anchored)) continue;
      if (!blank(sp[key])) range(sp[key], LIMITS.coef, field, '');
    }
    const sigma = sp.sigma && typeof sp.sigma === 'object' ? sp.sigma : {};
    for (const steel of STEELS) range(sigma[steel], LIMITS.sigma, `sheetPile.sigma.${steel}`, 'N/mm²');
    if (sp.soil === 'custom' && !blank(sp.Fmin)) range(sp.Fmin, LIMITS.Fmin, 'sheetPile.Fmin', '');
  }
  return issues;
}

// Vorschlag für n Ankerlagen [m unter OK Gelände]: gleiche Einflusshöhen H/n, jede Lage in der Mitte der ihren, auf
// 0.1 m gerundet
export function suggestAnchors(H, n) {
  const count = Math.max(1, Math.min(LIMITS.anchors, Math.round(n) || 1));
  const height = Number.isFinite(H) && H > 0 ? H : 6;
  return Array.from({ length: count }, (_, i) => Math.round(((height * (i + 0.5)) / count) * 10) / 10);
}
// Kleinster Abstand zweier Lagen und des untersten Ankers von der Sohle [m]
export const ANCHOR_SPACING = 0.3;
// Andere Anzahl Lagen: Wer nur den Vorschlag hatte, bekommt den neuen; eigene Tiefen bleiben, unten kommen Lagen gleich
// verteilt bis zur Sohle dazu bzw. fallen die untersten weg
export function resizeAnchors(anchors, n, H) {
  const list = Array.isArray(anchors) ? anchors.slice() : [];
  const count = Math.max(1, Math.min(LIMITS.anchors, Math.round(n) || 1));
  const own = list.length && list.every((z) => Number.isFinite(z)) && list.join() !== suggestAnchors(H, list.length).join();
  if (!own) return suggestAnchors(H, count);
  const kept = list.slice(0, count);
  const last = kept[kept.length - 1];
  const known = Number.isFinite(H) && H > 0;
  if (count <= list.length) return known && last > H - ANCHOR_SPACING ? suggestAnchors(H, count) : kept;
  if (!known || last >= H) return suggestAnchors(H, count);
  const add = count - list.length;
  const rest = H - last;
  for (let i = 1; i <= add; i++) list.push(Math.round((last + (rest * i) / (add + 0.5)) * 10) / 10);
  // kein Platz mehr unter dem letzten eigenen Anker (zu nah beisammen oder an der Sohle): neu verteilen
  const fits = list.every((z, i) => z <= H - ANCHOR_SPACING + 1e-9 && (i === 0 || z >= list[i - 1] + ANCHOR_SPACING - 1e-9));
  return fits ? list : suggestAnchors(H, count);
}
// Wie viele Lagen die App zuerst vorschlägt: rund 3 m Einflusshöhe
export const defaultAnchorCount = (H) => Math.max(1, Math.min(LIMITS.anchors, Math.round((Number.isFinite(H) && H > 0 ? H : 6) / 3)));

// Spundwand als Durchlaufträger mit 1 bis 5 Ankern (statt nach der Tabelle Kap. 8)?
export function isBeamWall(model) {
  const sp = model && model.sheetPile;
  return Boolean(model && model.mode === 'sheetPile' && sp && sp.anchored && sp.method === 'beam');
}

// J_s ist dimensionslos; Tabellen geben ihn oft in ‰. Ein Wert über der Grenze, der durch 1000 passt, ist dann
// vermutlich ‰: kein Eingabefehler, der die Mauer anhält, sondern ein Hinweis mit Vorschlag (retaining-wall.js).
export const jsPermille = (value) => Number.isFinite(value) && value > LIMITS.Js[1] && !outside(value / 1000, LIMITS.Js);

// Eingabefehler, die das Rechnen und Zeichnen der Stützmauer bzw. Spundwand anhalten (Masse, Beiwerte: sehr grosse
// Werte legten sonst die Skizze lahm). Einflusstiefe und J_s betreffen nur die Setzung: Die Mauer rechnet weiter.
const SETTLEMENT_FIELDS = ['wall.influenceDepth', 'wall.Js'];
export const blocksStructure = (issue) => {
  const field = String(issue && issue.field);
  return /^(wall|sheetPile)\./.test(field) && !SETTLEMENT_FIELDS.includes(field);
};

// Schlüssel zum Vergleichen zweier Stände (Rückgängig, „Zuletzt“)
export const modelKey = (model) => JSON.stringify(model);
