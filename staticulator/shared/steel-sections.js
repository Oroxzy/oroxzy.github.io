// Querschnittswerte von Stahlprofilen aus der Geometrie (gleich in StatiCulator Web und BeamSmith Web).
// Rein, ohne DOM. Einheiten: Längen mm, A mm², W mm³, I mm⁴, Gewicht g kg/m, Spannungen N/mm².
//
// Grundlagen (frei verfügbar, keine Werte aus gekauften Tabellenwerken):
//   Abmessungen   ArcelorMittal „Sections and Merchant Bars“ (frei herunterladbar) bzw. EN 10365 (IPE, IPE A,
//                 HEA, HEB, HEM, UPE) und DIN 1026-1 (UPN, geneigte Flansche); Hohlprofile aus der Bezeichnung
//                 h × b × t mit den Eckradien der Normen EN 10210-2 (warmgefertigt, RRW) und EN 10219-2
//                 (kaltgefertigt, RRK), die dort für die Berechnung der statischen Werte festgelegt sind;
//                 Rundrohre (ROR, Hirnböck Stabau 2022) aus der Bezeichnung D × t mit dem Aussendurchmesser nach
//                 EN 10220 (der Katalog nennt nur ganze Millimeter, 168 statt 168.3: nominalRoundName).
//   Formeln      Flächenintegrale über den Umriss (Gauss/Green), dieselbe Geometrie wie in den Profiltabellen:
//                 Walzprofile mit Ausrundungen, UPN mit Flanschneigung und Abrundung der Flanschkante.
//   Schubfläche   EN 1993-1-1, 6.2.6(3) (in der Schweiz gleich gebraucht wie SIA 263, z. B. in den
//                 Rd-Tabellen): Walz-I A_v = A − 2 b t_f + (t_w + 2 r) t_f, Walz-U A_v = A − 2 b t_f + (t_w + r) t_f,
//                 Rechteck-Hohlprofil A_v = A h / (b + h), Rundrohr A_v = 2 A / π. Dazu die Stegfläche A_w = (h − t_f) t_w.
//   Klassen       Grenzwerte c/t nach EN 1993-1-1 Tab. 5.2 (Werte wie SIA 263 Tab. 5), ε = √(235 / f_y);
//                 Rundrohr d/t ≤ 50 ε², 70 ε², 90 ε². Flachstahl und Blech (Vollquerschnitt) beulen nicht: Klasse 1.
//   Flachstahl    Vollquerschnitt b × h mit freien Massen (Familie FL, Flachstahl EN 10058, Blech EN 10029):
//                 A = b h, I_y = b h³ / 12, W_el,y = b h² / 6, W_pl,y = b h² / 4 (um z b und h vertauscht);
//                 Schubfläche A_v = A (EN 1993-1-1, 6.2.6(3)h: Bleche und Vollquerschnitte).
//   Stahlsorten   f_y nach EN 1993-1-1 Tab. 3.1 (gleich SIA 263 Tab. 1): Nennwert bis zur Erzeugnisdicke t = 40 mm,
//                 darüber bis 80 mm abgemindert (yieldAtThickness); über 80 mm nennt die Tabelle keinen Wert.
//
// Koordinaten: y waagrecht, z senkrecht (Steg in z-Richtung). I_y = ∫ z² dA (starke Achse), I_z = ∫ y² dA.
import { t_ } from './i18n.js';

export const STEEL = { E: 210000, G: 81000, density: 7850 }; // N/mm², N/mm², kg/m³
// Stahlsorten mit f_y für t ≤ 40 mm und für 40 mm < t ≤ 80 mm (EN 1993-1-1 Tab. 3.1; S450 hat f_y = 440 N/mm²)
export const STEEL_GRADES = { S235: 235, S275: 275, S355: 355, S420: 420, S450: 440, S460: 460 };
export const STEEL_GRADES_40_80 = { S235: 215, S275: 255, S355: 335, S420: 390, S450: 410, S460: 430 };

// Streckgrenze bei der Erzeugnisdicke t in mm; grade 'S235' … oder f_y in N/mm² (dann ohne Abminderung). null über
// 80 mm (dort gilt der Wert der Liefervereinbarung) und bei unbekannter Sorte.
export function yieldAtThickness(grade, t = 0) {
  if (typeof grade === 'number') return grade > 0 ? grade : null;
  const fy = STEEL_GRADES[grade];
  if (!fy) return null;
  if (!(t > 40 + 1e-9)) return fy;
  return t <= 80 + 1e-9 ? STEEL_GRADES_40_80[grade] : null;
}

// Familien: Art des Querschnitts und Herkunft der Abmessungen
export const FAMILIES = {
  IPE: { kind: 'I', text: 'IPE (EN 10365)' },
  IPEA: { kind: 'I', text: 'IPE A, leichte Reihe (EN 10365)' },
  HEA: { kind: 'I', text: 'HEA (EN 10365)' },
  HEB: { kind: 'I', text: 'HEB (EN 10365)' },
  HEM: { kind: 'I', text: 'HEM (EN 10365)' },
  UPE: { kind: 'U', text: 'UPE, parallele Flansche (EN 10365)' },
  UPN: { kind: 'U', text: 'UPN, geneigte Flansche (DIN 1026-1)' },
  RRW: { kind: 'RHS', text: 'Rechteck-Hohlprofil warmgefertigt (EN 10210-2)' },
  RRK: { kind: 'RHS', text: 'Rechteck-Hohlprofil kaltgefertigt (EN 10219-2)' },
  ROR: { kind: 'CHS', text: 'Rundrohr (Hirnböck Stabau 2022, Bezeichnung D × t, D nach EN 10220)' },
  FL: { kind: 'RECT', text: 'Flachstahl / Blech, Vollquerschnitt b × h (Masse frei)' },
};

// ---------- Flachstahl und Blech ----------

// Höhen h in mm für die automatische Wahl (Lastrichtung): bis 40 mm die gängigen Dicken von Flachstahl und Blech,
// darüber in 10- bzw. 20-mm-Schritten (hochkant ist h die Breite des Flachstahls)
export const FLAT_HEIGHTS = [
  2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 35, 40, 50, 60, 70, 80, 90, 100,
  120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 350, 400, 450, 500,
];

// Name eines Flachstahls: „FL 50/10“ = Breite b 50 mm, Höhe h 10 mm (h in Lastrichtung; flach liegend die Dicke)
export const flatName = (b, h) => `FL ${trimMm(b)}/${trimMm(h)}`;
const trimMm = (v) => String(Number(Number(v).toFixed(2)));

export function parseFlatName(name) {
  const m = /^FL (\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(canonicalName(name));
  if (!m) return null;
  const b = Number(m[1]);
  const h = Number(m[2]);
  return b > 0 && h > 0 ? { family: 'FL', b, h } : null;
}

// Erzeugnisdicke für f_y: die kleinere Abmessung
export const flatThickness = (b, h) => Math.min(b, h);

// Querschnittswerte eines Flachstahls b × h (mm) wie profileRecord: unit 'mm' (BeamSmith Web) oder 'cm'
// (StatiCulator Web); Masse h, b, t in mm. Genau, ohne Rundung (geschlossene Formeln).
export function flatRecord(b, h, unit = 'mm') {
  if (!(b > 0 && h > 0)) return null;
  const k = unit === 'cm' ? { A: 1e-2, I: 1e-4, W: 1e-3, i: 1e-1 } : { A: 1, I: 1, W: 1, i: 1 };
  const A = b * h;
  const Iy = (b * h ** 3) / 12;
  const Iz = (h * b ** 3) / 12;
  return {
    n: flatName(b, h), f: 'FL', h, b, t: flatThickness(b, h),
    g: (A * STEEL.density) / 1e6,
    A: A * k.A, Iy: Iy * k.I, Iz: Iz * k.I,
    Wy: ((b * h * h) / 6) * k.W, Wz: ((h * b * b) / 6) * k.W,
    Wply: ((b * h * h) / 4) * k.W, Wplz: ((h * b * b) / 4) * k.W,
    iy: (h / Math.sqrt(12)) * k.i, iz: (b / Math.sqrt(12)) * k.i,
    Avz: A * k.A, Avy: A * k.A,
  };
}

// Abmessungen der Walzprofile in mm: [h, b, t_w, t_f, r] (UPN: r ist der Radius r₂ an der Flanschkante,
// der Ausrundungsradius am Steg ist r₁ = t_f). Quelle: ArcelorMittal Sections and Merchant Bars (EN 10365,
// DIN 1026-1). IPE 750 × 137 ist die ältere Reihe (DIN 1025-5), wie sie noch in Schweizer Tabellen steht.
const ROLLED = {
  IPE: {
    80: [80, 46, 3.8, 5.2, 5], 100: [100, 55, 4.1, 5.7, 7], 120: [120, 64, 4.4, 6.3, 7], 140: [140, 73, 4.7, 6.9, 7],
    160: [160, 82, 5, 7.4, 9], 180: [180, 91, 5.3, 8, 9], 200: [200, 100, 5.6, 8.5, 12], 220: [220, 110, 5.9, 9.2, 12],
    240: [240, 120, 6.2, 9.8, 15], 270: [270, 135, 6.6, 10.2, 15], 300: [300, 150, 7.1, 10.7, 15], 330: [330, 160, 7.5, 11.5, 18],
    360: [360, 170, 8, 12.7, 18], 400: [400, 180, 8.6, 13.5, 21], 450: [450, 190, 9.4, 14.6, 21], 500: [500, 200, 10.2, 16, 21],
    550: [550, 210, 11.1, 17.2, 24], 600: [600, 220, 12, 19, 24], '750X134': [750, 264, 12, 15.5, 17], '750X137': [753, 263, 11.5, 17, 17],
    '750X147': [753, 265, 13.2, 17, 17], '750X173': [762, 267, 14.4, 21.6, 17], '750X196': [770, 268, 15.6, 25.4, 17],
  },
  IPEA: {
    80: [78, 46, 3.3, 4.2, 5], 100: [98, 55, 3.6, 4.7, 7], 120: [117.6, 64, 3.8, 5.1, 7], 140: [137.4, 73, 3.8, 5.6, 7],
    160: [157, 82, 4, 5.9, 9], 180: [177, 91, 4.3, 6.5, 9], 200: [197, 100, 4.5, 7, 12], 220: [217, 110, 5, 7.7, 12],
    240: [237, 120, 5.2, 8.3, 15], 270: [267, 135, 5.5, 8.7, 15], 300: [297, 150, 6.1, 9.2, 15], 330: [327, 160, 6.5, 10, 18],
    360: [357.6, 170, 6.6, 11.5, 18], 400: [397, 180, 7, 12, 21], 450: [447, 190, 7.6, 13.1, 21], 500: [497, 200, 8.4, 14.5, 21],
    550: [547, 210, 9, 15.7, 24], 600: [597, 220, 9.8, 17.5, 24],
  },
  HEA: {
    100: [96, 100, 5, 8, 12], 120: [114, 120, 5, 8, 12], 140: [133, 140, 5.5, 8.5, 12], 160: [152, 160, 6, 9, 15],
    180: [171, 180, 6, 9.5, 15], 200: [190, 200, 6.5, 10, 18], 220: [210, 220, 7, 11, 18], 240: [230, 240, 7.5, 12, 21],
    260: [250, 260, 7.5, 12.5, 24], 280: [270, 280, 8, 13, 24], 300: [290, 300, 8.5, 14, 27], 320: [310, 300, 9, 15.5, 27],
    340: [330, 300, 9.5, 16.5, 27], 360: [350, 300, 10, 17.5, 27], 400: [390, 300, 11, 19, 27], 450: [440, 300, 11.5, 21, 27],
    500: [490, 300, 12, 23, 27], 550: [540, 300, 12.5, 24, 27], 600: [590, 300, 13, 25, 27], 650: [640, 300, 13.5, 26, 27],
    700: [690, 300, 14.5, 27, 27], 800: [790, 300, 15, 28, 30], 900: [890, 300, 16, 30, 30], 1000: [990, 300, 16.5, 31, 30],
  },
  HEB: {
    100: [100, 100, 6, 10, 12], 120: [120, 120, 6.5, 11, 12], 140: [140, 140, 7, 12, 12], 160: [160, 160, 8, 13, 15],
    180: [180, 180, 8.5, 14, 15], 200: [200, 200, 9, 15, 18], 220: [220, 220, 9.5, 16, 18], 240: [240, 240, 10, 17, 21],
    260: [260, 260, 10, 17.5, 24], 280: [280, 280, 10.5, 18, 24], 300: [300, 300, 11, 19, 27], 320: [320, 300, 11.5, 20.5, 27],
    340: [340, 300, 12, 21.5, 27], 360: [360, 300, 12.5, 22.5, 27], 400: [400, 300, 13.5, 24, 27], 450: [450, 300, 14, 26, 27],
    500: [500, 300, 14.5, 28, 27], 550: [550, 300, 15, 29, 27], 600: [600, 300, 15.5, 30, 27], 650: [650, 300, 16, 31, 27],
    700: [700, 300, 17, 32, 27], 800: [800, 300, 17.5, 33, 30], 900: [900, 300, 18.5, 35, 30], 1000: [1000, 300, 19, 36, 30],
  },
  HEM: {
    100: [120, 106, 12, 20, 12], 120: [140, 126, 12.5, 21, 12], 140: [160, 146, 13, 22, 12], 160: [180, 166, 14, 23, 15],
    180: [200, 186, 14.5, 24, 15], 200: [220, 206, 15, 25, 18], 220: [240, 226, 15.5, 26, 18], 240: [270, 248, 18, 32, 21],
    260: [290, 268, 18, 32.5, 24], 280: [310, 288, 18.5, 33, 24], 300: [340, 310, 21, 39, 27], 320: [359, 309, 21, 40, 27],
    340: [377, 309, 21, 40, 27], 360: [395, 308, 21, 40, 27], 400: [432, 307, 21, 40, 27], 450: [478, 307, 21, 40, 27],
    500: [524, 306, 21, 40, 27], 550: [572, 306, 21, 40, 27], 600: [620, 305, 21, 40, 27], 650: [668, 305, 21, 40, 27],
    700: [716, 304, 21, 40, 27], 800: [814, 303, 21, 40, 30], 900: [910, 302, 21, 40, 30], 1000: [1008, 302, 21, 40, 30],
  },
  UPE: {
    80: [80, 50, 4, 7, 10], 100: [100, 55, 4.5, 7.5, 10], 120: [120, 60, 5, 8, 12], 140: [140, 65, 5, 9, 12],
    160: [160, 70, 5.5, 9.5, 12], 180: [180, 75, 5.5, 10.5, 12], 200: [200, 80, 6, 11, 13], 220: [220, 85, 6.5, 12, 13],
    240: [240, 90, 7, 12.5, 15], 270: [270, 95, 7.5, 13.5, 15], 300: [300, 100, 9.5, 15, 15], 330: [330, 105, 11, 16, 18],
    360: [360, 110, 12, 17, 18], 400: [400, 115, 13.5, 18, 18],
  },
  UPN: {
    65: [65, 42, 5.5, 7.5, 4], 80: [80, 45, 6, 8, 4], 100: [100, 50, 6, 8.5, 4.5], 120: [120, 55, 7, 9, 4.5],
    140: [140, 60, 7, 10, 5], 160: [160, 65, 7.5, 10.5, 5.5], 180: [180, 70, 8, 11, 5.5], 200: [200, 75, 8.5, 11.5, 6],
    220: [220, 80, 9, 12.5, 6.5], 240: [240, 85, 9.5, 13, 6.5], 260: [260, 90, 10, 14, 7], 280: [280, 95, 10, 15, 7.5],
    300: [300, 100, 10, 16, 8], 320: [320, 100, 14, 17.5, 8.75], 350: [350, 100, 14, 16, 8], 380: [380, 102, 13.5, 16, 8],
    400: [400, 110, 14, 18, 9],
  },
};

// Profilname vereinheitlichen: gross, „IPE A“ → IPEA, „UNP“ → UPN, „750 x 134“ → 750X134, „×“ → X
export function canonicalName(name) {
  let text = String(name || '').trim().toUpperCase().replace(/ /g, ' ').replace(/×/g, 'X').replace(/\s*X\s*/g, 'X').replace(/\s+/g, ' ');
  text = text.replace(/^IPE A\b/, 'IPEA').replace(/^UNP\b/, 'UPN').replace(/^(IPEA|IPE|HEA|HEB|HEM|UPE|UPN|RRW|RRK|ROR|FL)(\d)/, '$1 $2');
  return text;
}

export function familyOf(name) {
  const family = canonicalName(name).split(' ')[0];
  return FAMILIES[family] ? family : null;
}

// Abmessungen eines Walzprofils aus der Tabelle oben (null, wenn unbekannt)
export function rolledDimensions(name) {
  const [family, size] = canonicalName(name).split(' ');
  const row = ROLLED[family] && ROLLED[family][size];
  if (!row) return null;
  const [h, b, tw, tf, r] = row;
  return { family, h, b, tw, tf, r };
}

// Alle Profilnamen der Tabelle (für Tests und Abgleich)
export function rolledNames(family = null) {
  return Object.entries(ROLLED)
    .filter(([f]) => !family || f === family)
    .flatMap(([f, rows]) => Object.keys(rows).map((size) => `${f} ${size}`));
}

// Hohlprofil aus der Bezeichnung: „RRW 200x100x8“ → h 200, b 100, t 8; quadratisch „RRK 100x5“ → h = b = 100
export function parseHollowName(name) {
  const [family, dims] = canonicalName(name).split(' ');
  if (!['RRW', 'RRK'].includes(family) || !dims) return null;
  const parts = dims.split('X').map(Number);
  if (parts.some((v) => !(v > 0))) return null;
  if (parts.length === 2) return { family, h: parts[0], b: parts[0], t: parts[1] };
  if (parts.length === 3) return { family, h: parts[0], b: parts[1], t: parts[2] };
  return null;
}

// Rundrohr aus der Bezeichnung: „ROR 168.3x4.5“ → Aussendurchmesser D 168.3 mm, Wanddicke t 4.5 mm
export function parseRoundName(name) {
  const [family, dims] = canonicalName(name).split(' ');
  if (family !== 'ROR' || !dims) return null;
  const parts = dims.split('X').map(Number);
  if (parts.length !== 2 || parts.some((v) => !(v > 0)) || 2 * parts[1] >= parts[0]) return null;
  return { family, D: parts[0], t: parts[1] };
}

// Aussendurchmesser D in mm nach EN 10220:2002, Tabelle 1 (Reihen 1, 2 und 3 zusammen, aufsteigend)
export const EN10220_DIAMETERS = [
  10.2, 12, 12.7, 13.5, 14, 16, 17.2, 18, 19, 20, 21.3, 22, 25, 25.4, 26.9, 30, 31.8, 32, 33.7, 35, 38, 40, 42.4, 44.5,
  48.3, 51, 54, 57, 60.3, 63.5, 70, 73, 76.1, 82.5, 88.9, 101.6, 108, 114.3, 127, 133, 139.7, 141.3, 152.4, 159, 168.3,
  177.8, 193.7, 219.1, 244.5, 273, 323.9, 355.6, 406.4, 457, 508, 559, 610, 660, 711, 762, 813, 864, 914, 1016, 1067,
  1118, 1168, 1219, 1321, 1422, 1524, 1626, 1727, 1829, 1930, 2032, 2134, 2235, 2337, 2438, 2540,
];

// Nenndurchmesser nach EN 10220 zu einem Katalogdurchmesser: Die Stahlrohr-Tabelle von Hirnböck (S. 35) nennt nur
// ganze Millimeter. Ein ganzzahliger Wert, der in EN 10220 fehlt, aber ein Nennmass mit abgeschnittenen
// Nachkommastellen ist, wird auf dieses gesetzt: 168 → 168.3, 177 → 177.8, 193 → 193.7, 219 → 219.1, 244 → 244.5,
// 323 → 323.9, 355 → 355.6, 406 → 406.4. Ganze Nennmasse (159, 273, 457, 508 … 1016) bleiben, ebenso 165, 1220 und
// 1420 (nicht in EN 10220; die Katalog-Gewichte passen zu diesen Durchmessern).
export function en10220Diameter(D) {
  if (!(D > 0) || !Number.isInteger(D) || EN10220_DIAMETERS.includes(D)) return D;
  return EN10220_DIAMETERS.find((E) => Math.floor(E) === D) || D;
}

// Bezeichnung eines Rundrohrs mit dem Nenndurchmesser nach EN 10220: „ROR 168x5“ → „ROR 168.3x5“; andere Namen
// bleiben (tools/profiles-to-web.mjs, privater Abgleich, gespeicherte Auswahl aus älteren Versionen)
export function nominalRoundName(name) {
  const text = String(name || '');
  const m = text.match(/^(\s*ROR\s*)(\d+(?:\.\d+)?)(\s*[x×X]\s*\d.*)$/i);
  if (!m) return text;
  const D = en10220Diameter(Number(m[2]));
  return D === Number(m[2]) ? text : `${m[1]}${D}${m[3]}`;
}

// Eckradien für die Berechnung der statischen Werte (aussen r_o, innen r_i):
//   EN 10210-2 (warmgefertigt):  r_o = 1.5 t, r_i = 1.0 t
//   EN 10219-2 (kaltgefertigt):  r_o = 2.0 t (t ≤ 6 mm), 2.5 t (6 < t ≤ 10 mm), 3.0 t (t > 10 mm); r_i = r_o − t
export function hollowCornerRadii(family, t) {
  if (family === 'RRW') return { ro: 1.5 * t, ri: t };
  const ro = (t <= 6 ? 2 : t <= 10 ? 2.5 : 3) * t;
  return { ro, ri: ro - t };
}

// UPN (DIN 1026-1): innere Flanschflächen geneigt, 8 % bis h = 300 mm, 5 % darüber; Ausrundung am Steg r₁ = t_f,
// Abrundung an der Flanschkante r₂ ≈ t_f / 2. Die Flanschdicke t_f gilt bis h = 300 mm in der Mitte der Flanschbreite
// (b/2 vom Stegrücken), bei UPN 320–400 in der Mitte des freien Flanschteils ((b + t_w)/2) – so ergeben sich die
// Katalogwerte A und I_y auf 0.1 % genau (mit b/2 lägen A und I_y dort 0.8 % bzw. 1.1 % zu tief).
export function upnSlope(h) {
  return h <= 300 ? 0.08 : 0.05;
}
export function upnThicknessAt(h, b, tw) {
  return h <= 300 ? b / 2 : (b + tw) / 2;
}

// Geometrie eines Profils aus Name oder Profil-Objekt ({ n, f, h, b, tw, tf, r, t }). Massgebend sind die
// geprüften Abmessungen der Tabelle oben bzw. die Bezeichnung des Hohlprofils; Werte des Profil-Objekts gelten
// nur für Namen, die dort fehlen (so stören Abschreibfehler der Profildaten die Rechnung nicht, z. B. t_w von
// HEM 160 oder r von HE 800–1000). options.own = true: Abmessungen des Objekts zuerst (für Vergleiche).
// Liefert null, wenn die Geometrie nicht vollständig ist.
export function profileGeometry(input, options = {}) {
  const p = typeof input === 'string' ? { n: input } : input || {};
  const family = (p.f && FAMILIES[String(p.f).toUpperCase()] ? String(p.f).toUpperCase() : null) || familyOf(p.n);
  if (!family) return null;
  const kind = FAMILIES[family].kind;
  const name = p.n ? canonicalName(p.n) : family;
  const ok = (value) => typeof value === 'number' && value > 0;
  const first = (...values) => values.find(ok);
  if (kind === 'RECT') {
    // Flachstahl: Masse aus dem Objekt (frei eingegeben), sonst aus dem Namen „FL b/h“
    const fromName = parseFlatName(name) || {};
    const b = first(p.b, fromName.b);
    const h = first(p.h, fromName.h);
    if (!(b > 0 && h > 0)) return null;
    return { name: p.n ? name : flatName(b, h), family, kind, h, b, t: flatThickness(b, h) };
  }
  if (kind === 'CHS') {
    const fromName = parseRoundName(name) || {};
    const D = options.own ? first(p.D, p.h, fromName.D) : first(fromName.D, p.D, p.h);
    const t = options.own ? first(p.t, fromName.t) : first(fromName.t, p.t);
    if (!(D > 0 && t > 0 && 2 * t < D)) return null;
    return { name, family, kind, D, t, h: D, b: D };
  }
  if (kind === 'RHS') {
    const fromName = parseHollowName(name) || {};
    const h = options.own ? first(p.h, fromName.h) : first(fromName.h, p.h);
    const b = options.own ? first(p.b, fromName.b) : first(fromName.b, p.b);
    const t = options.own ? first(p.t, p.tw, fromName.t) : first(fromName.t, p.t, p.tw);
    if (!(h > 0 && b > 0 && t > 0)) return null;
    const radii = hollowCornerRadii(family, t);
    return { name, family, kind, h, b, t, ro: first(p.ro, radii.ro), ri: ok(p.ro) && p.ri >= 0 ? p.ri : radii.ri };
  }
  const table = rolledDimensions(name) || {};
  const take = (key) => (options.own ? first(p[key], table[key]) : first(table[key], p[key]));
  const [h, b, tw, tf] = ['h', 'b', 'tw', 'tf'].map(take);
  if (!(h > 0 && b > 0 && tw > 0 && tf > 0)) return null;
  const r = take('r') || 0;
  if (kind === 'I') return { name, family, kind, h, b, tw, tf, r };
  if (family === 'UPE') return { name, family, kind, h, b, tw, tf, r, r2: 0, slope: 0, tAt: b / 2 };
  // UPN: r in der Tabelle oben ist r₂ an der Flanschkante, die Ausrundung am Steg ist r₁ = t_f. Die Profiltabellen
  // der Apps (web/data/profiles.js) führen wie die Rechnung r = r₁ (Ausrundung, für Skizze und Schubfläche) und r2.
  const r2 = options.own ? first(p.r2, table.r) : first(table.r, p.r2);
  return { name, family, kind, h, b, tw, tf, r: tf, r2: r2 || Math.ceil(tf) / 2, slope: upnSlope(h), tAt: upnThicknessAt(h, b, tw) };
}

// ---------- Umriss ----------

// Vieleck mit gerundeten Ecken: vertices [{ y, z, r }] gegen den Uhrzeigersinn. Jede Ecke mit r > 0 wird durch
// einen Kreisbogen ersetzt, der beide Kanten berührt (Ausrundung in einspringenden, Abrundung in vorspringenden
// Ecken – dieselbe Konstruktion: der Mittelpunkt liegt auf der Seite, zu der der Umriss abbiegt).
// segments: Teilung eines Viertelkreises (Fehler der Fläche ≈ 0.3 r² / segments², bei 96 vernachlässigbar).
export function roundedPolygon(vertices, segments = 96) {
  const n = vertices.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = vertices[(i + n - 1) % n];
    const cur = vertices[i];
    const next = vertices[(i + 1) % n];
    if (!(cur.r > 0)) {
      out.push([cur.y, cur.z]);
      continue;
    }
    const d1 = unit(cur.y - prev.y, cur.z - prev.z);
    const d2 = unit(next.y - cur.y, next.z - cur.z);
    const cross = d1[0] * d2[1] - d1[1] * d2[0];
    const dot = d1[0] * d2[0] + d1[1] * d2[1];
    if (Math.abs(cross) < 1e-12) {
      out.push([cur.y, cur.z]);
      continue;
    }
    const side = cross > 0 ? 1 : -1; // links (+) oder rechts (−) abbiegen
    const n1 = [-d1[1] * side, d1[0] * side];
    const n2 = [-d2[1] * side, d2[0] * side];
    // Mittelpunkt: Schnitt der beiden um r verschobenen Kanten
    const p1 = [cur.y + n1[0] * cur.r, cur.z + n1[1] * cur.r];
    const p2 = [cur.y + n2[0] * cur.r, cur.z + n2[1] * cur.r];
    const s = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / (d1[0] * d2[1] - d1[1] * d2[0]);
    const c = [p1[0] + d1[0] * s, p1[1] + d1[1] * s];
    const sweep = Math.atan2(cross, dot); // Abbiegewinkel mit Vorzeichen
    const a0 = Math.atan2(-n1[1], -n1[0]);
    const steps = Math.max(2, Math.ceil((Math.abs(sweep) / (Math.PI / 2)) * segments));
    for (let k = 0; k <= steps; k++) {
      const a = a0 + (sweep * k) / steps;
      out.push([c[0] + cur.r * Math.cos(a), c[1] + cur.r * Math.sin(a)]);
    }
  }
  return out;
}

function unit(y, z) {
  const l = Math.hypot(y, z);
  return [y / l, z / l];
}

// Umriss als Liste von Konturen [{ points: [[y, z], …], hole }]
export function sectionOutline(geom, segments = 96) {
  if (geom.kind === 'I') {
    const { h, b, tw, tf, r } = geom;
    const y = b / 2;
    const w = tw / 2;
    const z = h / 2;
    return [{ hole: false, points: roundedPolygon([
      { y: -y, z: -z }, { y, z: -z }, { y, z: -z + tf }, { y: w, z: -z + tf, r }, { y: w, z: z - tf, r }, { y, z: z - tf },
      { y, z }, { y: -y, z }, { y: -y, z: z - tf }, { y: -w, z: z - tf, r }, { y: -w, z: -z + tf, r }, { y: -y, z: -z + tf },
    ], segments) }];
  }
  if (geom.kind === 'U') {
    // Stegrücken bei y = 0, Flansche nach rechts; Flanschdicke t_f bei y = tAt, Neigung slope (UPE: 0)
    const { h, b, tw, tf, r, r2, slope } = geom;
    const tAt = geom.tAt > 0 ? geom.tAt : b / 2;
    const z = h / 2;
    const tTip = tf - slope * (b - tAt);
    const tRoot = tf + slope * (tAt - tw);
    return [{ hole: false, points: roundedPolygon([
      { y: 0, z: -z }, { y: b, z: -z }, { y: b, z: -z + tTip, r: r2 }, { y: tw, z: -z + tRoot, r },
      { y: tw, z: z - tRoot, r }, { y: b, z: z - tTip, r: r2 }, { y: b, z }, { y: 0, z },
    ], segments) }];
  }
  if (geom.kind === 'RECT') {
    const y = geom.b / 2;
    const z = geom.h / 2;
    return [{ hole: false, points: [[-y, -z], [y, -z], [y, z], [-y, z]] }];
  }
  if (geom.kind === 'CHS') {
    const n = 4 * segments;
    const ring = (R) => Array.from({ length: n }, (_, k) => [R * Math.cos((2 * Math.PI * k) / n), R * Math.sin((2 * Math.PI * k) / n)]);
    return [{ hole: false, points: ring(geom.D / 2) }, { hole: true, points: ring(geom.D / 2 - geom.t) }];
  }
  const { h, b, t, ro, ri } = geom;
  const rect = (bb, hh, rr) => roundedPolygon([
    { y: -bb / 2, z: -hh / 2, r: rr }, { y: bb / 2, z: -hh / 2, r: rr }, { y: bb / 2, z: hh / 2, r: rr }, { y: -bb / 2, z: hh / 2, r: rr },
  ], segments);
  return [{ hole: false, points: rect(b, h, ro) }, { hole: true, points: rect(b - 2 * t, h - 2 * t, ri) }];
}

// ---------- Flächenintegrale ----------

// Integrale über ein Vieleck (Gauss/Green): A, Q_y = ∫ z dA, Q_z = ∫ y dA, ∫ z² dA, ∫ y² dA (bezogen auf 0)
function contourIntegrals(points) {
  let A = 0;
  let Qy = 0;
  let Qz = 0;
  let Iy = 0;
  let Iz = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const [y0, z0] = points[i];
    const [y1, z1] = points[(i + 1) % n];
    const c = y0 * z1 - y1 * z0;
    A += c;
    Qy += (z0 + z1) * c;
    Qz += (y0 + y1) * c;
    Iy += (z0 * z0 + z0 * z1 + z1 * z1) * c;
    Iz += (y0 * y0 + y0 * y1 + y1 * y1) * c;
  }
  return { A: A / 2, Qy: Qy / 6, Qz: Qz / 6, Iy: Iy / 12, Iz: Iz / 12 };
}

// Summe über alle Konturen (Löcher abgezogen, Umlaufsinn egal)
export function outlineIntegrals(contours) {
  const sum = { A: 0, Qy: 0, Qz: 0, Iy: 0, Iz: 0 };
  for (const { points, hole } of contours) {
    const v = contourIntegrals(points);
    if (v.A === 0) continue;
    const sign = (hole ? -1 : 1) * Math.sign(v.A);
    for (const key of Object.keys(sum)) sum[key] += sign * v[key];
  }
  return sum;
}

// Teil der Kontur mit Koordinate ≥ c (axis 'z': oberhalb, 'y': rechts), Sutherland-Hodgman an einer Geraden.
// Bei nicht konvexen Konturen entstehen Stege der Breite null auf der Schnittlinie – die Integrale stimmen trotzdem.
function clip(points, axis, c) {
  const k = axis === 'z' ? 1 : 0;
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const ina = a[k] >= c;
    const inb = b[k] >= c;
    if (ina) out.push(a);
    if (ina !== inb) {
      const f = (c - a[k]) / (b[k] - a[k]);
      out.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]);
    }
  }
  return out;
}

// Plastisches Widerstandsmoment um die Achse parallel zu y (axis 'y': Biegung um y, Nulllinie z = c) bzw. z:
// flächenhalbierende Nulllinie suchen (Bisektion), dann W_pl = ∫ |Abstand| dA
export function plasticModulus(contours, axis) {
  const coord = axis === 'y' ? 'z' : 'y';
  const k = coord === 'z' ? 1 : 0;
  const total = outlineIntegrals(contours);
  const Q = coord === 'z' ? 'Qy' : 'Qz';
  const part = (c) => outlineIntegrals(contours.map(({ points, hole }) => ({ hole, points: clip(points, coord, c) })));
  let lo = Infinity;
  let hi = -Infinity;
  for (const { points } of contours) for (const p of points) {
    lo = Math.min(lo, p[k]);
    hi = Math.max(hi, p[k]);
  }
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (part(mid).A > total.A / 2) lo = mid;
    else hi = mid;
  }
  const c = (lo + hi) / 2;
  const upper = part(c);
  const above = upper[Q] - c * upper.A;
  const below = c * (total.A - upper.A) - (total[Q] - upper[Q]);
  return { W: above + below, axis: c };
}

// Doppel-T mit Ausrundungen geschlossen gerechnet (Formeln der Profiltabellen, EN 10365 / ArcelorMittal):
// Flansche + Steg + 4 Zwickel. Zwickel = Quadrat r × r ohne Viertelkreis: Fläche (1 − π/4) r², Schwerpunkt
// e = r (10 − 3π) / (12 − 3π) ≈ 0.2234 r von beiden Kanten, Eigenträgheitsmoment I_s ≈ 0.0075 r⁴.
export function iSectionFormulas({ h, b, tw, tf, r }) {
  const hw = h - 2 * tf;
  const as = (1 - Math.PI / 4) * r * r;
  const e = (r * (10 - 3 * Math.PI)) / (12 - 3 * Math.PI);
  // Viertelkreis (Mittelpunkt bei (r, r)) um die Kante z = 0: I_c + A d²
  const quarter = (Math.PI * r ** 4) / 16 - (Math.PI * r * r) / 4 * ((4 * r) / (3 * Math.PI)) ** 2 + (Math.PI * r * r) / 4 * (r - (4 * r) / (3 * Math.PI)) ** 2;
  const Is = r ** 4 / 3 - quarter - as * e * e; // Zwickel um die eigene Schwerachse
  const A = 2 * b * tf + hw * tw + 4 * as;
  const Iy = (b * h ** 3 - (b - tw) * hw ** 3) / 12 + 4 * (Is + as * (hw / 2 - e) ** 2);
  const Iz = (2 * tf * b ** 3 + hw * tw ** 3) / 12 + 4 * (Is + as * (tw / 2 + e) ** 2);
  const Wply = (tw * hw * hw) / 4 + b * tf * (h - tf) + 4 * as * (hw / 2 - e);
  const Wplz = (b * b * tf) / 2 + (hw * tw * tw) / 4 + 4 * as * (tw / 2 + e);
  return { A, Iy, Iz, Wply, Wplz };
}

// ---------- Querschnittswerte ----------

// Alle Werte eines Profils (Name, Profil-Objekt oder Geometrie). options.eta: Faktor η für die Untergrenze
// A_v ≥ η h_w t_w bei Walz-I (EN 1993-1-5: 1.2 bis S460; Standard 1.0 wie in den Schweizer Profiltabellen).
// Ergebnisse werden je Geometrie zwischengespeichert (die Umriss-Integration braucht etwa 1 ms).
const cache = new Map();
export function sectionValues(input, options = {}) {
  const geom = input && input.kind ? input : profileGeometry(input);
  if (!geom) return null;
  const key = JSON.stringify([geom, options.eta || 1, options.segments || 96]);
  if (!cache.has(key)) cache.set(key, computeSectionValues(geom, options));
  return { ...cache.get(key) };
}

// Rundrohr geschlossen: A = π (D² − d²) / 4, I = π (D⁴ − d⁴) / 64, W_el = 2 I / D, W_pl = (D³ − d³) / 6,
// A_v = 2 A / π (EN 1993-1-1, 6.2.6(3)g), d = D − 2 t
function roundTubeValues(geom) {
  const { D, t } = geom;
  const d = D - 2 * t;
  const A = (Math.PI * (D * D - d * d)) / 4;
  const I = (Math.PI * (D ** 4 - d ** 4)) / 64;
  const W = (2 * I) / D;
  const Wpl = (D ** 3 - d ** 3) / 6;
  const i = Math.sqrt(I / A);
  const Av = (2 * A) / Math.PI;
  return {
    name: geom.name, family: geom.family, kind: geom.kind, geom, A, g: (A * STEEL.density) / 1e6,
    Iy: I, Iz: I, Wy: W, Wz: W, Wply: Wpl, Wplz: Wpl, iy: i, iz: i, Avz: Av, Avy: Av,
  };
}

function computeSectionValues(geom, options) {
  if (geom.kind === 'CHS') return roundTubeValues(geom);
  if (geom.kind === 'RECT') {
    const r = flatRecord(geom.b, geom.h, 'mm');
    return {
      name: geom.name, family: geom.family, kind: geom.kind, geom, A: r.A, g: r.g, Iy: r.Iy, Iz: r.Iz, Wy: r.Wy, Wz: r.Wz,
      Wply: r.Wply, Wplz: r.Wplz, iy: r.iy, iz: r.iz, Avz: r.Avz, Avy: r.Avy,
    };
  }
  const contours = sectionOutline(geom, options.segments || 96);
  const s = outlineIntegrals(contours);
  const yc = s.Qz / s.A;
  const zc = s.Qy / s.A;
  let A = s.A;
  let Iy = s.Iy - A * zc * zc;
  let Iz = s.Iz - A * yc * yc;
  let Wply = plasticModulus(contours, 'y').W;
  let Wplz = plasticModulus(contours, 'z').W;
  if (geom.kind === 'I') {
    // geschlossene Formeln (gleiches Ergebnis wie die Umriss-Integration, siehe Tests)
    ({ A, Iy, Iz, Wply, Wplz } = iSectionFormulas(geom));
  }
  // Randabstände für die elastischen Widerstandsmomente
  let ymin = Infinity;
  let ymax = -Infinity;
  let zmin = Infinity;
  let zmax = -Infinity;
  for (const p of contours[0].points) {
    ymin = Math.min(ymin, p[0]);
    ymax = Math.max(ymax, p[0]);
    zmin = Math.min(zmin, p[1]);
    zmax = Math.max(zmax, p[1]);
  }
  const vy = Math.max(zmax - zc, zc - zmin);
  const vz = Math.max(ymax - yc, yc - ymin);
  const out = {
    name: geom.name,
    family: geom.family,
    kind: geom.kind,
    geom,
    A,
    g: (A * STEEL.density) / 1e6,
    Iy,
    Iz,
    Wy: Iy / vy,
    Wz: Iz / vz,
    Wply,
    Wplz,
    iy: Math.sqrt(Iy / A),
    iz: Math.sqrt(Iz / A),
  };
  if (geom.kind === 'U') out.e = yc; // Schwerpunktabstand vom Stegrücken
  // Schubfläche für Querkraft in z-Richtung (EN 1993-1-1, 6.2.6(3)) und Stegfläche
  if (geom.kind === 'I') {
    const hw = geom.h - 2 * geom.tf;
    const av = A - 2 * geom.b * geom.tf + (geom.tw + 2 * geom.r) * geom.tf;
    out.Avz = Math.max(av, (options.eta || 1) * hw * geom.tw);
    out.Aw = (geom.h - geom.tf) * geom.tw;
    out.Wy2 = (2 * Iy) / (geom.h - geom.tf); // W̄_y auf die Flanschmitte
  } else if (geom.kind === 'U') {
    // Normformel mit der Nenndicke t_f. Die Werksangaben für UPN 100–400 (Katalog, C5) setzen am Steg die dickere
    // Flanschwurzel ein und liegen 1.4–4 % höher; die Normformel ist die sichere Seite.
    out.Avz = A - 2 * geom.b * geom.tf + (geom.tw + geom.r) * geom.tf;
    out.Aw = (geom.h - geom.tf) * geom.tw;
    out.Wy2 = (2 * Iy) / (geom.h - geom.tf);
  } else {
    out.Avz = (A * geom.h) / (geom.b + geom.h);
    out.Avy = (A * geom.b) / (geom.b + geom.h);
  }
  return out;
}

// ---------- Datensatz für die Profiltabellen der Apps ----------

// Abmessungen und Querschnittswerte eines Profils für web/data/profiles.js (tools/profiles-to-web.mjs beider Apps),
// damit beide Apps dieselben Zahlen haben: Werte auf 10 gültige Stellen, g auf 4. (Mit 5 Stellen und der Anzeige mit
// einer Dezimale wurde doppelt gerundet: IPE 240 W_pl,y 366.65 → «366.7» statt 366.6 cm³, bei 456 Werten; mit 6 oder
// 8 Stellen blieben 98 bzw. 8, mit 10 keiner – G-A15) unit 'mm' (BeamSmith Web: A mm²,
// I mm⁴, W mm³, i mm) oder 'cm' (StatiCulator Web: A cm², I cm⁴, W cm³, i cm); Abmessungen immer in mm.
// r ist die Ausrundung am Steg (UPN: r₁ = t_f), r2 die Abrundung der Flanschkante (nur UPN). null, wenn unbekannt.
export function profileRecord(name, unit = 'mm') {
  const v = sectionValues(name);
  if (!v) return null;
  const g = v.geom;
  const sig = (x, n = 10) => Number(x.toPrecision(n));
  const k = unit === 'cm' ? { A: 1e-2, I: 1e-4, W: 1e-3, i: 1e-1 } : { A: 1, I: 1, W: 1, i: 1 };
  const dims = g.kind === 'RHS' || g.kind === 'CHS' ? { h: g.h, b: g.b, t: g.t } : { h: g.h, b: g.b, tw: g.tw, tf: g.tf, r: g.r };
  if (g.family === 'UPN') dims.r2 = g.r2;
  return {
    ...dims,
    g: sig(v.g, 4),
    A: sig(v.A * k.A),
    Iy: sig(v.Iy * k.I),
    Iz: sig(v.Iz * k.I),
    Wy: sig(v.Wy * k.W),
    Wz: sig(v.Wz * k.W),
    Wply: sig(v.Wply * k.W),
    Wplz: sig(v.Wplz * k.W),
    iy: sig(v.iy * k.i),
    iz: sig(v.iz * k.i),
    Avz: sig(v.Avz * k.A),
  };
}

// ---------- Querschnittsklasse ----------

export const epsilon = (fy) => Math.sqrt(235 / fy);

// Grenzwerte c/t in Vielfachen von ε (EN 1993-1-1 Tab. 5.2, gleich SIA 263): Klasse 1, 2, 3
const LIMITS = {
  internalCompression: [33, 38, 42],
  internalBending: [72, 83, 124],
  outstandCompression: [9, 10, 14],
};

// Teile des Querschnitts mit ihrer Breite c und Dicke t:
//   Walz-I  Steg c = h − 2 t_f − 2 r (innen), Flansch c = (b − t_w − 2 r) / 2 (aussen, 4 ×)
//   Walz-U  Steg c = h − 2 t_f − 2 r (innen), Flansch c = b − t_w − r (aussen, 2 ×)
//   RHS     c = h − 3 t bzw. b − 3 t (innen, je 2 ×; EN 1993-1-1 Tab. 5.2, Fussnote)
//   CHS     Rohrwand d/t mit dem Aussendurchmesser d = D (Grenzen 50/70/90 ε²; kein Blech nach EN 1993-1-5)
// name bleibt deutsch (Kennung: crossSectionClass gibt ihn als governing zurück, der Lösungsweg sucht das Teil daran);
// nur markiert, Anzeige mit t()
export function plateParts(geom) {
  if (geom.kind === 'RECT') return []; // Vollquerschnitt: keine dünnen Teile, die beulen
  if (geom.kind === 'CHS') return [{ name: t_('Rohrwand'), type: 'tube', along: 'ring', c: geom.D, t: geom.t, count: 1 }];
  if (geom.kind === 'I') {
    return [
      { name: t_('Steg'), type: 'internal', along: 'z', c: geom.h - 2 * geom.tf - 2 * geom.r, t: geom.tw, count: 1 },
      { name: t_('Flansch'), type: 'outstand', along: 'y', c: (geom.b - geom.tw - 2 * geom.r) / 2, t: geom.tf, count: 4 },
    ];
  }
  if (geom.kind === 'U') {
    return [
      { name: t_('Steg'), type: 'internal', along: 'z', c: geom.h - 2 * geom.tf - 2 * geom.r, t: geom.tw, count: 1 },
      { name: t_('Flansch'), type: 'outstand', along: 'y', c: geom.b - geom.tw - geom.r, t: geom.tf, count: 2 },
    ];
  }
  return [
    { name: t_('Wand h'), type: 'internal', along: 'z', c: geom.h - 3 * geom.t, t: geom.t, count: 2 },
    { name: t_('Wand b'), type: 'internal', along: 'y', c: geom.b - 3 * geom.t, t: geom.t, count: 2 },
  ];
}

// Querschnittsklasse 1–4 unter load: 'N' (Druck), 'My' (Biegung um die starke Achse y), 'Mz' (um z; bei U-Profilen
// nicht eindeutig, dort null). grade: 'S235' … oder f_y in N/mm².
export function crossSectionClass(input, grade, load = 'N') {
  const geom = input && input.kind ? input : profileGeometry(input);
  if (!geom) return null;
  const fy = typeof grade === 'number' ? grade : STEEL_GRADES[grade];
  const eps = epsilon(fy);
  if (load === 'Mz' && geom.kind === 'U') return null;
  // Flachstahl, Blech: Vollquerschnitt, kein örtliches Beulen → Klasse 1
  if (geom.kind === 'RECT') return { cls: 1, eps, fy, load, parts: [], governing: null, solid: true };
  const parts = plateParts(geom).map((part) => {
    // Beanspruchung des Teils: Druck, Biegung (Nulllinie im Teil) oder spannungslos (Steg bei M_z)
    let stress = 'compression';
    if (load === 'My' && part.type === 'internal' && part.along === 'z') stress = 'bending';
    if (load === 'Mz' && part.type === 'internal' && part.along === 'y') stress = geom.kind === 'RHS' ? 'bending' : 'none';
    if (load === 'Mz' && part.type === 'internal' && part.along === 'z' && geom.kind !== 'RHS') stress = 'none';
    let limits;
    if (part.type === 'tube') limits = [50, 70, 90].map((k) => k * eps * eps);
    else if (stress === 'none') limits = [Infinity, Infinity, Infinity];
    else if (part.type === 'internal') limits = (stress === 'bending' ? LIMITS.internalBending : LIMITS.internalCompression).map((k) => k * eps);
    else if (load === 'Mz') {
      // Flansch eines I-Profils bei Biegung um z: Rand gedrückt, Spannung zum Steg hin kleiner
      // (Klasse 1/2: 9 ε / α, 10 ε / α mit α = 1; Klasse 3: 21 ε √k_σ, k_σ = 0.57 − 0.21 ψ + 0.07 ψ²)
      const psi = (geom.tw / 2 + geom.r) / (geom.b / 2);
      const ksigma = 0.57 - 0.21 * psi + 0.07 * psi * psi;
      limits = [9 * eps, 10 * eps, 21 * eps * Math.sqrt(ksigma)];
    } else limits = LIMITS.outstandCompression.map((k) => k * eps);
    const ratio = part.c / part.t;
    const cls = ratio <= limits[0] ? 1 : ratio <= limits[1] ? 2 : ratio <= limits[2] ? 3 : 4;
    return { ...part, stress, ratio, limits, cls };
  });
  const governing = parts.reduce((a, b) => (b.cls > a.cls || (b.cls === a.cls && b.ratio / b.limits[2] > a.ratio / a.limits[2]) ? b : a));
  return { cls: governing.cls, eps, fy, load, parts, governing: governing.name };
}
