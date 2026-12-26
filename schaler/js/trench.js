// Schaler – Grabenverbau: Erddruck nach Lehmann, Wand (Kanaldielen, Spundwand oder Rühlwandträger),
// Longarinen, Spriesse, Grundbruch nach Skempton (ohne DOM).
//
// Rechenweg wie in der Unterrichtsunterlage (Erddruck nach Lehmann, vom Autor der App freigegeben):
//   1. Erddruck    K_ah = tan²(45° − φ/2) (oder K_ah direkt), umgelagert zu einem Rechteck über die Grabentiefe h:
//                  e_ah = (0.65 · γ · h + 1.3 · p) · K_ah – beide Anteile sind das 1.3-fache der klassischen
//                  Resultierenden (0.5 · γ · h² · K_ah bzw. p · h · K_ah), gleichmässig über h verteilt.
//   2. Wand        Durchlaufträger über die Lagen der Longarinen (Lagen ab Gelände, auch darüber am Wandkopf), Last
//                  e_ah · b_w ab Gelände bis zur Sohle (b_w = 1 m bei Dielen und Spundwand, Trägerabstand bei der
//                  Rühlwand). Fuss an der Sohle frei (Kragarm), gelenkig gestützt oder
//                  eingespannt (Rühlwandträger). Lagerkräfte R je m Wand bzw. je Träger. Lagen nur auf Druck: eine
//                  Lage mit Zug fällt aus, neu gerechnet (compressionOnly, Entscheid 26.12.2026; Warnung „levelOut“).
//                  Fuss frei: Hülle aus Rechteck und nicht umgelagertem Erddruck (Opus-Prüfung 26.12., F7).
//   3. Bemessung   M_d = γ_F · M, W_erf = γ_M · M_d / f_y (elastisch), Nachweis W_erf ≤ W des gewählten Profils.
//   4. Longarine   je Lage ein Durchlaufträger über die Spriesse (n Felder à a, Kragarme c_l, c_r), Last = Lagerkraft
//                  der Wand: bei Dielen als Streckenlast q = R, bei der Rühlwand als Einzellasten F = R je Träger im
//                  Trägerabstand, in der ungünstigsten Lage der Träger zu den Spriessen (unitTrainPush). Spriesse nur
//                  auf Druck: einer mit Zug fällt aus, neu gerechnet (Warnung „strutOut“).
//   5. Spriess     N = grösste positive Lagerkraft der Longarine / cos α (α: Neigung des Spriesses), N_d = γ_F · N,
//                  Knicken nach SIA 263 (web/shared/steel-buckling.js) mit l_K (leer: Spriesslänge zwischen den Longarinen (b − 2 · h_L) / cos α).
//                  Eigengewicht als Biegung mit Druck (strutBending, EN 1993-1-1 Anhang B bzw. EN 1995-1-1, 6.3.2).
//                  Geneigt: senkrechte
//                  Komponente V = R · tan α nur ausgewiesen. Rechenrunde 24.12. (2), Punkt 1: An der Gegenwand
//                  liegen die Lagen um Δz = (b − 2 · h_Longarine) · tan α tiefer; sie wird mit diesen Lagen mitgerechnet
//                  (oppositeDrop). Wand: Grösstwert beider Wände; Longarine und Spriess je Lage mit der grösseren
//                  Lagerkraft beider Wände; Zug an einer Lage einer der beiden Wände: die Lage fällt an beiden aus. Zwei Wände mit
//                  parallelen Pendelspriessen sind verschieblich (Parallelogramm): Erddruckumlagerung und Querkraft
//                  V = H · tan α am Spriessende nicht nachgewiesen (Warnung „inclined“, Urteil höchstens „!“).
//                  Kanalstrebe nur waagrecht (Punkt 2): Schake, Aufbau- und Verwendungsanleitung 13.05.2020, Nr. 4
//                  (Auflageplatten satt anliegend), Nr. 6 (nur Druck), Nr. 9 und 10 (Spindelköpfe bzw. Gurte zentrisch).
//                  Kanalstrebe (Reihe KS, trench-struts.js): Last aus der Typprüfung statt Profilwerten, Länge von
//                  Anlagefläche zu Anlagefläche L = (b − 2 · h_Longarine) / cos α muss im Bereich der Grösse liegen,
//                  Nachweis N ≤ F_zul (Gebrauchslast, DIN 4124:1981, 9.4.4), η = N / F_zul. Deckenstütze (Reihe PROP,
//                  EN 1065): vom Hersteller nur lotrecht zugelassen – nicht gerechnet, η = ∞ mit Fundstelle.
//                  Baugrube: nur Rohre und Walzprofile (Kanalstreben sind Grabenspriesse bis 3 m).
//   Einseitige Baugrube (layout 'pit'): nur eine Wand, gleiche Rechnung 1.–4. Statt der Spriesse Schrägsteifen von
//                  jeder Lage hinunter zu einem eigenen Betonfundament (Widerlager) in der Sohle, je Steifenachse
//                  (Abstand a) ein Fundament je Lage (Variante B nach dem Realitätsabgleich vom 13.12.2026: in echt hat
//                  jede Steife ihren eigenen Sitz, ein Punkt für zwei Steifen und die Kante als Lager sind nicht baubar).
//                  Alle Steifen gleich geneigt (α eingegeben oder aus dem Abstand c des Fundaments der untersten Steife).
//                  Kopf an der Vorderseite der Longarine (x_0 = Profilhöhe der Longarine vor der Wand, Lage z), Fuss in
//                  der Mitte der Lagerfläche: Sie steht rechtwinklig zur Steife an der wandseitigen Oberkante, Länge
//                  L_s = Profilhöhe der Steife + 2 · 0.1 m (Kopfplatte mit Rand, Annahme der App). Fusspunkt
//                  y_P = h_s − L_s · cos α / 2 über der Sohle (h_s = d_F − t_F), x_P = c_i + L_s · sin α / 2 vor der Wand;
//                  x_P − x_0 = (h − z_i − y_P) / tan α, Steifenlänge l_i = (h − z_i − y_P) / sin α.
//                  N_i = R_i / cos α, Knicken mit l_K = l_i (Stahl wie beim Spriess). Erddruck wie beim Graben nach
//                  Lehmann: Die Lastfiguren der EAB sind nicht frei zugänglich, DIN 4124:1981, 9.3.3 nennt das Rechteck
//                  nur für den Grabenverbau – die App nimmt es für die einseitig gestützte Wand ebenso (gekennzeichnet).
//                  Widerlager je Steife i: H_i = R_i, V_i = R_i · tan α, G = γ_c · l_F · b_F · d_F.
//                  Gleiten (EN 1997-1, 6.5.3, drainiert, Ortbeton δ = φ): γ_F · H ≤ (G + V) · tan δ / γ_R,h; G und V
//                  günstig ohne Beiwert. Wahlweise dazu der Erdwiderstand vor dem eingebundenen Teil t_F:
//                  E_p = ½ · γ · t_F² · K_p · b_F, K_p = tan²(45° + φ/2) (Rankine), geteilt durch γ_R,e.
//                  Sohldruck: N_d = γ_F · (G + V), Moment um die Mitte der Sohlfläche aus der Kraft im Fusspunkt:
//                  M = H · y_F − V · x_F mit y_F = d_F − L_s · cos α / 2 über der Sohlfuge und x_F = l_F/2 − L_s · sin α / 2
//                  zur Wand hin, e = M / (G + V); σ_max nach Trapez (e ≤ l_F/6) bzw. Dreieck mit klaffender Fuge;
//                  σ_max ≤ σ_R,d (Eingabe aus dem Baugrundgutachten).
//   6. Grundbruch  (wahlweise, weiche bindige Böden) F = N_c · c / (γ · t + p − q) mit t = h, N_c nach Skempton
//                  für den langen Graben N_c = 5 · (1 + 0.2 · t/b) ≤ 7.5 (b = Grabenbreite) oder eingegeben.
import { solveBeam, memoKey, maxAbsMoment, governingMoment } from './beam.js';
import { profileRecord as readProfileRecord, rolledNames, STEEL_GRADES } from '../shared/steel-sections.js';
import { bucklingResistance } from '../shared/steel-buckling.js';
import { lang as sharedLang } from '../shared/i18n.js';
import { WALL_PROFILES, ROR_NAMES } from './trench-profiles.js';
import { BOXES, boxLength, boxBase, boxRk, boxStrutsFor, boxStrutRanges } from './trench-boxes.js';
import { CHANNEL_STRUTS, CHANNEL_RANGE, SLAB_PROPS, channelStrut, channelFits, channelsFor, channelRangeText, slabProp, TIMBER, TIMBER_STRUTS, timberStrut, timberResistance } from './trench-struts.js';

// Abmessungen und Querschnittswerte je Profilname gemerkt (shared/steel-sections.js baut den Datensatz bei jedem
// Aufruf neu auf; „leichtestes Profil“ fragt bei jeder Rechnung ganze Reihen ab). Zurück kommt eine eigene Kopie.
const RECORD_MAX = 2000;
const records = new Map();
function profileRecord(name) {
  if (!records.has(name)) {
    const r = readProfileRecord(name);
    if (!r) return r;
    if (records.size >= RECORD_MAX) records.clear();
    records.set(name, r);
  }
  return { ...records.get(name) };
}

export const LEHMANN = { soil: 0.65, load: 1.3 };
// Spundwandstahl (EN 10248-1): Streckgrenze = Zahl im Namen; dazu die Baustahlsorten
export const WALL_GRADES = { S235: 235, S240GP: 240, S270GP: 270, S275: 275, S320GP: 320, S355: 355, S355GP: 355, S390GP: 390, S430GP: 430 };
export const POST_FAMILIES = ['HEB', 'HEA', 'HEM', 'IPE'];
export const WALER_FAMILIES = ['HEB', 'HEA', 'HEM', 'IPE', 'UPN', 'UPE'];
export const STRUT_FAMILIES = ['ROR', 'HEB', 'HEA', 'HEM', 'HOLZ', 'KS', 'PROP'];
// Rohre und Walzprofile: Knicknachweis aus Profilwerten; nur diese auch als Schrägsteife der Baugrube
export const ROLLED_STRUT_FAMILIES = ['ROR', 'HEB', 'HEA', 'HEM'];
export const STRUT_FAMILY_NAMES = {
  ROR: ['ROR Rundrohr', 'ROR circular tube'],
  HOLZ: ['Holz C24 (Rundholz, Kantholz)', 'Timber C24 (round, square)'],
  KS: ['Kanalstrebe (Schake Perfekt)', 'Trench strut (Schake Perfekt)'],
  PROP: ['Deckenstütze (EN 1065) – nicht zugelassen', 'Slab prop (EN 1065) – not permitted'],
};
// Art des Spriesses: 'rolled' (Profilwerte), 'timber' (Holz, Knicken nach EN 1995-1-1), 'channel' (Kanalstrebe, Last
// aus der Prüfung), 'prop' (Deckenstütze)
export const strutKind = (family) => (family === 'KS' ? 'channel' : family === 'PROP' ? 'prop' : family === 'HOLZ' ? 'timber' : 'rolled');
export const WALL_FAMILY_NAMES = {
  KD: ['Kanaldielen KD', 'Trench sheets KD'],
  CR: ['Kanaldielen CR', 'Trench sheets CR'],
  FLP: ['Leichtprofile FLP', 'Lightweight sections FLP'],
  SLP: ['Leichtprofile SLP', 'Lightweight sections SLP'],
  L: ['Leichtprofil L', 'Lightweight section L'],
  ZP: ['Leichtprofile ZP', 'Lightweight sections ZP'],
  LARSSEN: ['Spundbohlen Larssen', 'Sheet piles Larssen'],
  HOESCH: ['Spundbohlen Hoesch', 'Sheet piles Hoesch'],
  VL: ['Spundbohlen VL', 'Sheet piles VL'],
  ZZ: ['Spundbohlen ZZ', 'Sheet piles ZZ'],
};
// TB2: Spundbohlen heissen nicht „Dielen“ (im Grabenverbau meint „Dielen“ allein die Kanaldielen und Leichtprofile)
export const isSheetPile = (family) => ['LARSSEN', 'HOESCH', 'VL', 'ZZ'].includes(family);
export const sheetWord = (t) => (isSheetPile(t.sheet.family) ? { de: 'Spundbohlen', en: 'sheet piles' } : { de: 'Dielen', en: 'sheets' });
const EPS = 1e-9;
const RAD = Math.PI / 180;

export function defaultTrench() {
  return {
    layout: 'trench', // 'trench' Graben mit zwei Wänden, 'pit' einseitige Baugrube mit Schrägsteifen auf Fundamenten
    wall: 'sheet', // 'sheet' Kanaldielen oder Spundwand, 'soldier' Rühlwand, 'box' Verbaubox (trench-boxes.js)
    h: 4.2, // Grabentiefe ab Gelände [m]
    top: 0.1, // Überstand der Wand über Gelände [m]
    width: 1.8, // lichte Grabenbreite [m]; Spriess = b − 2 · h_L zwischen den Longarinen
    gamma: 20,
    kMode: 'phi',
    phi: 32,
    kah: 0.3,
    p: 15,
    levels: [0.8, 2.8], // Lagen der Longarinen ab Gelände [m], negativ = über Gelände
    foot: 'free', // 'free' Kragarm bis zur Sohle, 'pinned' gelenkig an der Sohle, 'fixed' eingespannt an der Sohle
    sheet: { family: 'KD', profile: 'KD 600-6', grade: 'S355' },
    post: { family: 'HEB', profile: 'HEB 200', spacing: 2.5 },
    waler: { family: 'HEB', profile: 'HEB 120', count: 1, a: 2.0, n: 3, cL: 0, cR: 0 },
    strut: { family: 'ROR', profile: 'ROR 159x4', alpha: 0, lk: null, buckling: true },
    // Baugrube: Schrägsteifen ('alpha': Neigung aller Steifen, 'dist': Abstand c Wand – Fundament der untersten Steife)
    rake: { mode: 'alpha', alpha: 40, dist: 2.5 },
    // Widerlager (Betonblock je Steife): Länge in Steifenrichtung l, Breite längs der Wand b, Höhe d, Einbindung
    // unter die Sohle emb [m]; Wichte Beton γ_c, Sohlreibung δ (aus φ oder Eingabe), σ_R,d, Teilbeiwert Gleiten γ_R,h
    // passive: Erdwiderstand vor dem eingebundenen Teil (Rankine, ohne Wandreibung) mit Teilbeiwert γ_R,e
    abut: { l: 1.4, b: 1.0, d: 0.8, emb: 0.3, gc: 24, deltaMode: 'phi', delta: 30, sigR: 300, gRh: 1.1, passive: false, gRe: 1.4 },
    // Verbaubox: System, Plattenlänge L, Höhe der Grundplatte H, Aufsatzplatte (0 = keine) [m]
    box: { type: 'sbh-600', L: 3.5, H: 2.4, top: 1.4 },
    grade: 'S355', // Rühlwandträger, Longarinen, Spriesse
    gammaF: 1.5,
    gammaM: 1.05,
    heave: { on: false, c: 20, q: 0, ncMode: 'skempton', nc: 6, Freq: 1.3 },
  };
}

// Namen je Familie (Wände aus dem Katalog, Walzprofile und Rundrohre aus der Profiltabelle)
export const wallFamilies = () => [...new Set(WALL_PROFILES.map((p) => p.f))];
export function familyNames(kind, family) {
  if (kind === 'sheet') return WALL_PROFILES.filter((p) => p.f === family).map((p) => p.n);
  if (family === 'ROR') return ROR_NAMES;
  if (family === 'KS') return CHANNEL_STRUTS.map((x) => x.name);
  if (family === 'HOLZ') return TIMBER_STRUTS.map((x) => x.name);
  if (family === 'PROP') return SLAB_PROPS.map((x) => x.name);
  return rolledNames(family);
}

// Werte einer Wand je Meter: W, I, g je m Wand (Einzelprofile mit der Baubreite b umgerechnet)
export function wallValues(name) {
  const p = WALL_PROFILES.find((x) => x.n === name);
  if (!p) return null;
  const k = p.mb === 'single_profile' ? 1000 / p.b : 1;
  return { name: p.n, family: p.f, cat: p.c, W: p.W * k, I: p.I * k, g: p.g * k, single: p.mb === 'single_profile', Wone: p.W, gOne: p.g, b: p.b, h: p.h, t: p.t, src: p.src, page: p.p };
}

// Auswahl stimmig halten: Familie bekannt, Profil zur Familie
export function normalizeTrench(t) {
  const d = defaultTrench();
  if (!['sheet', 'soldier', 'box'].includes(t.wall)) t.wall = 'sheet';
  if (!['trench', 'pit'].includes(t.layout)) t.layout = 'trench';
  if (t.layout === 'pit' && t.wall === 'box') t.wall = 'sheet'; // Verbaubox nur im Graben
  if (!t.rake || typeof t.rake !== 'object') t.rake = { ...d.rake };
  if (!['alpha', 'dist'].includes(t.rake.mode)) t.rake.mode = 'alpha';
  if (!t.abut || typeof t.abut !== 'object') t.abut = { ...d.abut };
  for (const [k, v] of Object.entries(d.abut)) if (t.abut[k] === undefined) t.abut[k] = v;
  if (!['phi', 'input'].includes(t.abut.deltaMode)) t.abut.deltaMode = 'phi';
  // Verbaubox: Werte aus den Auswahllisten (Text) als Zahl; unbekannte auf den nächsten Katalogwert
  if (!t.box || typeof t.box !== 'object') t.box = { ...d.box };
  if (!BOXES[t.box.type]) t.box.type = d.box.type;
  const sys = BOXES[t.box.type];
  const nearest = (v, list, fallback) => (list.length ? list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) : fallback);
  const num = (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v);
  t.box.L = nearest(Number.isFinite(num(t.box.L)) ? num(t.box.L) : d.box.L, sys.lengths.map((x) => x.L), d.box.L);
  t.box.H = nearest(Number.isFinite(num(t.box.H)) ? num(t.box.H) : d.box.H, sys.base.map((x) => x.H), d.box.H);
  const top = num(t.box.top);
  t.box.top = Number.isFinite(top) && top > 0 && sys.top.length ? nearest(top, sys.top, 0) : 0;
  if (!['phi', 'k'].includes(t.kMode)) t.kMode = 'phi';
  if (!['free', 'pinned', 'fixed'].includes(t.foot)) t.foot = 'free';
  t.levels = (Array.isArray(t.levels) ? t.levels : []).filter((v) => typeof v === 'number').sort((a, b) => a - b);
  const fix = (part, families, kind, fallback) => {
    if (!families.includes(part.family)) part.family = fallback.family;
    const names = familyNames(kind, part.family);
    if (names.includes(part.profile)) return;
    const size = String(part.profile || '').replace(/^\S+\s*/, '');
    const same = names.find((x) => x.replace(/^\S+\s*/, '') === size);
    part.profile = same || (names.includes(fallback.profile) ? fallback.profile : names[0]);
  };
  fix(t.sheet, wallFamilies(), 'sheet', d.sheet);
  fix(t.post, POST_FAMILIES, 'rolled', d.post);
  fix(t.waler, WALER_FAMILIES, 'rolled', d.waler);
  // Baugrube: Schrägsteifen nur aus Rohr oder Walzprofil (wie die Verbaubox nur im Graben)
  if (t.layout === 'pit' && !ROLLED_STRUT_FAMILIES.includes(t.strut.family)) Object.assign(t.strut, { family: d.strut.family, profile: d.strut.profile });
  const strutBefore = t.strut.profile;
  fix(t.strut, STRUT_FAMILIES, 'rolled', d.strut);
  // Kanalstrebe neu gewählt: die Grösse, die zur Länge passt (die stärkste; der Lösungsweg nennt die leichteste)
  if (t.strut.family === 'KS' && t.strut.profile !== strutBefore) {
    const fit = channelsFor(strutLength(t));
    if (fit.length) t.strut.profile = fit[0].name;
  }
  if (!WALL_GRADES[t.sheet.grade]) t.sheet.grade = 'S355';
  if (!STEEL_GRADES[t.grade]) t.grade = 'S355';
  if (!['skempton', 'input'].includes(t.heave.ncMode)) t.heave.ncMode = 'skempton';
  if (typeof t.strut.lk !== 'number' || !Number.isFinite(t.strut.lk)) t.strut.lk = null;
  return t;
}

// Eingaben prüfen: need(ok, path, de, en) wie in model.js
export function validateTrench(t, needAll) {
  // je Feld nur die erste Meldung (Opus-Prüfung 26.12.2026): Die Grundprüfung des Feldes (Bereich) steht vorne;
  // Folgeprüfungen mit dem ungültigen Wert („Einbautiefe höchstens 4.00 m (h = 1000000.00 m)“) entfallen
  const seen = new Set();
  const need = (ok, path, de, en) => {
    if (ok || seen.has(path)) return;
    seen.add(path);
    // Minuszeichen statt Bindestrich vor Zahlen („Lage höchstens −0.10 m tief“), wie in den Meldungen (U7)
    const mi = (x) => String(x).replace(/(^|[\s=(>])-(?=\.?\d)/g, '$1−');
    needAll(false, path, mi(de), mi(en));
  };
  const pos = (v) => Number.isFinite(v) && v > 0;
  const nonneg = (v) => Number.isFinite(v) && v >= 0;
  const upTo = (v, max) => Number.isFinite(v) && v <= max;
  need(pos(t.h) && upTo(t.h, 30), 'trench.h', t.layout === 'pit' ? 'Tiefe der Baugrube über 0 bis 30 m eingeben' : 'Grabentiefe über 0 bis 30 m eingeben', t.layout === 'pit' ? 'Enter a pit depth above 0 up to 30 m' : 'Enter a trench depth above 0 up to 30 m');
  if (t.wall !== 'box') need(nonneg(t.top) && upTo(t.top, 5), 'trench.top', 'Wand über Gelände 0 bis 5 m eingeben', 'Enter the wall above ground from 0 to 5 m');
  // Plausibilitätsgrenzen (keine Normwerte): Breite ab 0.3 m, Wichte bis 60 kN/m³ wie beim Schalungsdruck (fängt
  // z. B. eine Eingabe in kg/m³ ab)
  if (t.layout === 'pit') need(Number.isFinite(t.width) && t.width >= 0.3 && upTo(t.width, 100), 'trench.width', 'Breite der Baugrube 0.3 bis 100 m eingeben', 'Enter a pit width from 0.3 to 100 m');
  else if (t.wall === 'box') need(Number.isFinite(t.width) && t.width >= 0.3 && upTo(t.width, 30), 'trench.width', 'Lichte Breite zwischen den Platten 0.3 bis 30 m eingeben (schmaler ist nicht plausibel)', 'Enter a clear width between the plates from 0.3 to 30 m (narrower is not plausible)');
  else need(Number.isFinite(t.width) && t.width >= 0.3 && upTo(t.width, 30), 'trench.width', 'Grabenbreite 0.3 bis 30 m eingeben (schmaler ist nicht plausibel)', 'Enter a trench width from 0.3 to 30 m (narrower is not plausible)');
  // Untergrenze 5 kN/m³ wie beim Schalungsdruck (model.js GAMMA_MIN): fängt t/m³ statt kN/m³ ab (Prüfrunde 14.12.)
  need(Number.isFinite(t.gamma) && t.gamma >= 5 && upTo(t.gamma, 60), 'trench.gamma', 'Wichte des Bodens in kN/m³ von 5 bis 60 eingeben (Dichte in t/m³ mal 10, z. B. 2.0 t/m³ ≈ 20 kN/m³)', 'Enter a soil unit weight in kN/m³ from 5 to 60 (density in t/m³ times 10, e.g. 2.0 t/m³ ≈ 20 kN/m³)');
  if (t.kMode === 'phi') need(Number.isFinite(t.phi) && t.phi > 0 && t.phi < 60, 'trench.phi', 'Reibungswinkel über 0° und unter 60° eingeben', 'Enter a friction angle above 0° and below 60°');
  // RB3: Untergrenze wie über φ < 60° (K_ah = tan²(45° − φ/2) ≥ 0.07), fängt Tippfehler wie 0.003 ab
  else need(Number.isFinite(t.kah) && t.kah >= 0.07 - 1e-9 && t.kah <= 1, 'trench.kah', 'Erddruckbeiwert 0.07 bis 1 eingeben (kleiner entspräche φ über 60°)', 'Enter an earth pressure coefficient from 0.07 to 1 (smaller would mean φ above 60°)');
  // Obergrenzen gegen Tippfehler (Opus-Prüfung 26.12.2026: p = 1500 statt 15 ging still durch): Auflast und Last auf der
  // Sohle bis 500 kN/m² (rund 25 m Boden), Teilbeiwerte 1 bis 3, geforderte Sicherheit 1 bis 5
  need(nonneg(t.p) && t.p <= 500, 'trench.p', 'Auflast 0 bis 500 kN/m² eingeben', 'Enter a surcharge from 0 to 500 kN/m²');
  if (t.wall === 'box') {
    validateBox(t, need);
    need(Number.isFinite(t.gammaF) && t.gammaF >= 1 && t.gammaF <= 3, 'trench.gammaF', 'Lastbeiwert 1 bis 3 eingeben', 'Enter a load factor from 1 to 3');
    validateHeave(t, need);
    return;
  }
  need(t.levels.length >= 1 || t.foot === 'free', 'trench.levels', 'Mindestens eine Lage eingeben', 'Enter at least one level');
  need(t.levels.length <= 20, 'trench.levels', 'Höchstens 20 Lagen eingeben', 'Enter at most 20 levels');
  if (t.foot === 'free') need(t.levels.length >= 2, 'trench.levels', 'Fuss frei: mindestens zwei Lagen eingeben (oder den Fuss an der Sohle stützen)', 'Free toe: enter at least two levels (or support the toe at the base)');
  t.levels.forEach((z, i) => {
    const path = `trench.levels.${i}`;
    if (!Number.isFinite(z)) {
      need(false, path, 'Tiefe der Lage ab Gelände eingeben', 'Enter the depth of the level below ground');
      return;
    }
    // TB8: nur mit gültiger Tiefe und gültigem Wandkopf, sonst Folgemeldungen wie „höchstens h = −5.00 m tief“
    if (nonneg(t.top) && upTo(t.top, 5) && pos(t.h) && upTo(t.h, 30)) {
      need(z >= -t.top - 1e-9, path, t.top > 0 ? `Lage über dem Wandkopf: höchstens ${t.top.toFixed(2)} m über Gelände (−${t.top.toFixed(2)} m)` : 'Lage über dem Wandkopf: Tiefe ab Gelände ≥ 0 eingeben', t.top > 0 ? `Level above the top of the wall: at most ${t.top.toFixed(2)} m above ground (−${t.top.toFixed(2)} m)` : 'Level above the top of the wall: enter a depth below ground ≥ 0');
      // Fuss gestützt oder eingespannt: Er ist ein Lager wie eine Lage, also wie zwischen zwei Lagen mindestens 0.1 m
      // Abstand (Prüfrunde 12.12.: bei 1 cm gab das Lagerkräfte über 1000 kN/m mit Zug am Fuss)
      const zMax = (t.h - 0.1).toFixed(2);
      if (t.foot === 'free') need(z <= t.h + 1e-9, path, `Lage unter der Sohle: höchstens h = ${t.h.toFixed(2)} m tief setzen`, `Level below the base: set it at most h = ${t.h.toFixed(2)} m deep`);
      else need(z <= t.h - 0.1 + 1e-9, path, `Lage an der Sohle oder weniger als 0.1 m darüber: Der Fuss ist dort schon gestützt, das ist nicht plausibel – Lage höchstens ${zMax} m tief setzen oder den Fuss frei wählen`, `Level at the base or less than 0.1 m above it: the toe is already supported there, which is not plausible – set the level at most ${zMax} m deep or choose a free toe`);
    }
    if (t.levels.some((y, j) => j !== i && Number.isFinite(y) && Math.abs(y - z) < 0.1 - 1e-9)) need(false, path, 'Zwei Lagen weniger als 0.1 m auseinander: nicht plausibel – zusammenlegen oder weiter auseinander setzen', 'Two levels less than 0.1 m apart: not plausible – merge them or move them further apart');
  });
  if (t.wall === 'sheet') need(!!wallValues(t.sheet.profile), 'trench.sheet.profile', 'Wandprofil wählen', 'Choose a wall section');
  else {
    need(!!profileRecord(t.post.profile), 'trench.post.profile', 'Träger wählen', 'Choose a soldier pile');
    need(Number.isFinite(t.post.spacing) && t.post.spacing >= 0.5 && t.post.spacing <= 10, 'trench.post.spacing', 'Trägerabstand 0.5 bis 10 m eingeben', 'Enter a soldier pile spacing from 0.5 to 10 m');
  }
  const w = t.waler;
  // ab 0.3 m (Plausibilität wie die Grabenbreite): bei a = 10⁻⁷ m fand beam.js keine Lösung, die Rechnung brach ab
  need(Number.isFinite(w.a) && w.a >= 0.3 && upTo(w.a, 10), 'trench.waler.a', t.layout === 'pit' ? 'Steifenabstand 0.3 bis 10 m eingeben (enger ist nicht plausibel)' : 'Spriessabstand 0.3 bis 10 m eingeben (enger ist nicht plausibel)', t.layout === 'pit' ? 'Enter a raker spacing from 0.3 to 10 m (closer is not plausible)' : 'Enter a strut spacing from 0.3 to 10 m (closer is not plausible)');
  need(Number.isInteger(w.n) && w.n >= 1 && w.n <= 20, 'trench.waler.n', 'Anzahl Felder 1 bis 20 eingeben', 'Enter 1 to 20 spans');
  need(nonneg(w.cL) && upTo(w.cL, 5), 'trench.waler.cL', 'Kragarm links 0 bis 5 m eingeben', 'Enter a left cantilever from 0 to 5 m');
  need(nonneg(w.cR) && upTo(w.cR, 5), 'trench.waler.cR', 'Kragarm rechts 0 bis 5 m eingeben', 'Enter a right cantilever from 0 to 5 m');
  // nur mit gültigen Massen der Longarine (Rechenrunde 24.12., L-3: n = 2000 meldete auch am Trägerabstand)
  if (t.wall === 'soldier' && t.post.spacing >= 0.5 && t.post.spacing <= 10 && w.a >= 0.3 && upTo(w.a, 10) && nonneg(w.cL) && upTo(w.cL, 5) && nonneg(w.cR) && upTo(w.cR, 5) && Number.isInteger(w.n) && w.n >= 1 && w.n <= 20) {
    const posts = (w.cL + w.n * w.a + w.cR) / t.post.spacing;
    need(posts <= 100, 'trench.post.spacing', 'Höchstens 100 Träger an einer Longarine: Trägerabstand grösser oder weniger Felder', 'At most 100 soldier piles on one waler: larger spacing or fewer spans');
  }
  need(!!profileRecord(w.profile), 'trench.waler.profile', 'Profil der Longarine wählen', 'Choose a waler section');
  need(Number.isInteger(w.count) && w.count >= 1 && w.count <= 4, 'trench.waler.count', 'Anzahl Profile 1 bis 4 eingeben', 'Enter 1 to 4 sections');
  const sKind = strutKind(t.strut.family);
  if (sKind === 'rolled') need(!!profileRecord(t.strut.profile), 'trench.strut.profile', t.layout === 'pit' ? 'Profil der Steife wählen' : 'Profil des Spriesses wählen', t.layout === 'pit' ? 'Choose a raker section' : 'Choose a strut section');
  else if (sKind === 'channel') need(!!channelStrut(t.strut.profile), 'trench.strut.profile', 'Grösse der Kanalstrebe wählen', 'Choose a trench strut size');
  else if (sKind === 'timber') need(!!timberStrut(t.strut.profile), 'trench.strut.profile', 'Holzquerschnitt wählen', 'Choose a timber section');
  else need(!!slabProp(t.strut.profile), 'trench.strut.profile', 'Deckenstütze wählen', 'Choose a slab prop');
  if (t.layout === 'pit') validatePit(t, need);
  const alphaOk = t.layout !== 'pit' && Number.isFinite(t.strut.alpha) && t.strut.alpha >= 0 && t.strut.alpha < 60;
  if (t.layout !== 'pit') need(alphaOk, 'trench.strut.alpha', 'Neigung des Spriesses 0° bis 60° eingeben', 'Enter a strut inclination from 0° to 60°');
  // Geneigter Spriess: oberes Ende an der Lage z (z ≥ Wandkopf, oben geprüft), unteres Ende an der Gegenwand um
  // b · tan α tiefer – es muss noch an der Wand liegen, also nicht unter der Sohle
  const zs = t.levels.filter(Number.isFinite);
  if (alphaOk && t.strut.alpha > 0 && zs.length && t.width >= 0.3 && upTo(t.width, 30) && pos(t.h) && upTo(t.h, 30)) {
    // Δz wie in der Rechnung (oppositeDrop): Spriesslänge · sin α = (b − 2 · h_L) · tan α; ohne gültige Longarine b · tan α
    const drop = profileRecord(t.waler.profile) ? Math.max(0, oppositeDrop(t)) : t.width * Math.tan(t.strut.alpha * RAD);
    const zLow = Math.max(...zs);
    const name = levelName([...zs].sort((a, b) => a - b).indexOf(zLow));
    const low = (zLow + drop).toFixed(2);
    const below = zLow + drop <= t.h + 1e-9;
    need(below, 'trench.strut.alpha', `Geneigter Spriess: Das untere Ende von Lage ${name} liegt unter der Sohle (z + Δz = ${low} m > h = ${t.h.toFixed(2)} m, Δz = (b − 2 · h_L) · tan α). Neigung kleiner oder Lage höher setzen`, `Inclined strut: the lower end of level ${name} lies below the base (z + Δz = ${low} m > h = ${t.h.toFixed(2)} m, Δz = (b − 2 · h_L) · tan α). Reduce the inclination or move the level up`);
    // Fuss gestützt oder eingespannt: Die Lage an der Gegenwand (oppositeDrop) braucht wie jede Lage 0.1 m Abstand zum Fuss
    const zOpp = zLow + oppositeDrop(t);
    if (below && t.foot !== 'free') need(zOpp <= t.h - 0.1 + 1e-9, 'trench.strut.alpha', `Geneigter Spriess: Lage ${name} liegt an der Gegenwand ${zOpp.toFixed(2)} m tief, weniger als 0.1 m über dem gestützten Fuss. Neigung kleiner, Lage höher setzen oder den Fuss frei wählen`, `Inclined strut: on the opposite wall level ${name} lies ${zOpp.toFixed(2)} m deep, less than 0.1 m above the supported toe. Reduce the inclination, move the level up or choose a free toe`);
  }
  // Platz für den Spriess (Opus-Prüfung 26.12., F2): Die Longarinen beider Wände dürfen die Grabenbreite nicht füllen –
  // vorher nur bei der Kanalstrebe geprüft; bei Rohr, Walzprofil und Holz rechnete die App mit Longarinen breiter als
  // der Graben, und „Alles passend machen“ wählte solche sogar. Mindestens 0.1 m Spriess zwischen den Longarinen.
  const roomOk = alphaOk && pos(t.width) && t.width >= 0.3 && !!profileRecord(t.waler.profile) && t.wall !== 'box';
  const room = roomOk ? strutLength(t) : NaN;
  if (roomOk) {
    const fxr = (v) => v.toFixed(2).replace(/^-/, '−');
    need(room >= 0.1 - 1e-9, 'trench.width', `Kein Platz für den Spriess: Die Longarinen füllen die Grabenbreite (${t.strut.alpha > 0 ? '(b − 2 · h_L) / cos α' : 'b − 2 · h_L'} = ${fxr(room)} m, mindestens 0.10 m; h_L = Profilhöhe der Longarine). Breite grösser oder Longarine kleiner wählen`, `No room for the strut: the walers fill the trench width (${t.strut.alpha > 0 ? '(b − 2 · h_L) / cos α' : 'b − 2 · h_L'} = ${fxr(room)} m, at least 0.10 m; h_L = depth of the waler section). Choose a larger width or a smaller waler`);
  }
  // Kanalstrebe nur waagrecht: Die Gebrauchslast gilt für zentrischen Druck bei satt anliegenden Auflageplatten
  if (sKind === 'channel' && alphaOk) need(t.strut.alpha === 0, 'trench.strut.alpha', 'Kanalstrebe nur waagrecht (α = 0): Die Gebrauchslast gilt für zentrischen Druck bei satt anliegenden Auflageplatten (Schake, Anleitung 13.05.2020, Nr. 4, 6, 10). Geneigt: Rohr oder Walzprofil wählen', 'Trench strut horizontal only (α = 0): the working load applies to centric compression with the bearing plates in full contact (Schake, instructions 13.05.2020, nos. 4, 6, 10). Inclined: choose a tube or a rolled section');
  // Kanalstrebe: Die Länge von Longarine zu Longarine muss im Bereich der gewählten Grösse liegen
  const cs = sKind === 'channel' ? channelStrut(t.strut.profile) : null;
  if (cs && alphaOk && pos(t.width) && profileRecord(t.waler.profile)) {
    const Ls = strutLength(t);
    const fx = (v) => v.toFixed(2).replace(/^-/, '−');
    const fit = channelsFor(Ls);
    const list = fit.map((x) => `${x.name} (${channelRangeText(x)})`).join(', ');
    const how = t.strut.alpha > 0 ? '(b − 2 · h_L) / cos α' : 'b − 2 · h_L';
    const howEn = how;
    if (!(Ls >= 0.1 - 1e-9)) { /* oben gemeldet: kein Platz */ } else if (fit.length) need(channelFits(cs, Ls), 'trench.strut.profile', `Kanalstrebe ${cs.name} passt nicht: L = ${how} = ${fx(Ls)} m liegt ausserhalb ${channelRangeText(cs)}. Passend: ${list}`, `Trench strut ${cs.name} does not fit: L = ${howEn} = ${fx(Ls)} m lies outside ${channelRangeText(cs)}. Fits: ${list}`);
    else need(false, 'trench.strut.profile', `Keine Kanalstrebe passt: L = ${how} = ${fx(Ls)} m, Schake Perfekt gibt es von ${fx(CHANNEL_RANGE[0])} bis ${fx(CHANNEL_RANGE[1])} m. Rohr oder Walzprofil wählen`, `No trench strut fits: L = ${howEn} = ${fx(Ls)} m, Schake Perfekt comes from ${fx(CHANNEL_RANGE[0])} to ${fx(CHANNEL_RANGE[1])} m. Choose a tube or a rolled section`);
  }
  // nur mit Knicknachweis: sonst ist das Feld verborgen und l_K wird nicht gebraucht
  if (((sKind === 'rolled' && t.strut.buckling) || sKind === 'timber') && t.strut.lk !== null) need(pos(t.strut.lk) && t.strut.lk >= 0.1 - 1e-9 && upTo(t.strut.lk, 50), 'trench.strut.lk', t.layout === 'pit' ? 'Knicklänge 0.1 bis 50 m eingeben (leer = Steifenlänge)' : 'Knicklänge 0.1 bis 50 m eingeben (leer = (b − 2 · h_L) / cos α)', t.layout === 'pit' ? 'Enter a buckling length from 0.1 to 50 m (empty = raker length)' : 'Enter a buckling length from 0.1 to 50 m (empty = (b − 2 · h_L) / cos α)');
  need(Number.isFinite(t.gammaF) && t.gammaF >= 1 && t.gammaF <= 3, 'trench.gammaF', 'Lastbeiwert 1 bis 3 eingeben', 'Enter a load factor from 1 to 3');
  need(Number.isFinite(t.gammaM) && t.gammaM >= 1 && t.gammaM <= 3, 'trench.gammaM', 'Widerstandsbeiwert 1 bis 3 eingeben', 'Enter a resistance factor from 1 to 3');
  validateHeave(t, need);
}

// Einseitige Baugrube: Schrägsteifen und Widerlager. Grenzen der Neigung 10° … 70° und der lichte Abstand
// Longarine – Fundament ≥ 0.3 m sind Plausibilitätsgrenzen der App (keine Normwerte): flacher drückt die Steife kaum Last
// ins Fundament, steiler trägt sie kaum waagrecht, und darunter ist zwischen Longarine und Fundament kein Platz für den
// Steifenkopf. seatEdge: Rand der Lagerfläche je Seite neben dem Profil (Kopfplatte, Annahme der App).
export const RAKE_LIMITS = { min: 10, max: 70, cMin: 0.3, seatEdge: 0.1 };
function validatePit(t, need) {
  const a = t.abut;
  const fx = (v) => Number(v).toFixed(2).replace(/^-/, '−');
  const ok = (v, lo, hi) => Number.isFinite(v) && v > lo && v <= hi;
  need(ok(a.l, 0, 10), 'trench.abut.l', 'Länge des Fundaments über 0 bis 10 m eingeben', 'Enter a footing length above 0 up to 10 m');
  need(ok(a.b, 0, 10), 'trench.abut.b', 'Breite des Fundaments über 0 bis 10 m eingeben', 'Enter a footing width above 0 up to 10 m');
  need(ok(a.d, 0, 5), 'trench.abut.d', 'Höhe des Fundaments über 0 bis 5 m eingeben', 'Enter a footing height above 0 up to 5 m');
  // Vergleich mit d_F nur, wenn d_F gültig ist (Rechenrunde 24.12., L-3: d_F = 0 meldete auch an der Einbindung)
  const dOk = ok(a.d, 0, 5);
  need(Number.isFinite(a.emb) && a.emb >= 0 && (!dOk || a.emb <= a.d + 1e-9), 'trench.abut.emb', `Einbindung unter die Sohle 0 bis zur Höhe des Fundaments eingeben${dOk ? ` (${fx(a.d)} m)` : ''}`, `Enter an embedment below the base from 0 up to the footing height${dOk ? ` (${fx(a.d)} m)` : ''}`);
  need(Number.isFinite(a.gc) && a.gc >= 10 && a.gc <= 30, 'trench.abut.gc', 'Wichte des Betons 10 bis 30 kN/m³ eingeben', 'Enter a concrete unit weight from 10 to 30 kN/m³');
  if (a.deltaMode === 'phi') need(t.kMode === 'phi', 'trench.abut.deltaMode', 'Sohlreibung aus φ: Der Erddruckbeiwert ist direkt eingegeben, φ fehlt – δ eingeben', 'Base friction from φ: the earth pressure coefficient is entered directly, φ is missing – enter δ');
  else need(Number.isFinite(a.delta) && a.delta > 0 && a.delta <= 45, 'trench.abut.delta', 'Reibungswinkel der Sohlfuge über 0° bis 45° eingeben', 'Enter a base friction angle above 0° up to 45°');
  need(Number.isFinite(a.sigR) && a.sigR >= 10 && a.sigR <= 5000, 'trench.abut.sigR', 'Sohlwiderstand 10 bis 5000 kN/m² eingeben', 'Enter a bearing resistance from 10 to 5000 kN/m²');
  need(Number.isFinite(a.gRh) && a.gRh >= 1 && a.gRh <= 3, 'trench.abut.gRh', 'Teilbeiwert Gleiten 1 bis 3 eingeben', 'Enter a sliding resistance factor from 1 to 3');
  if (a.passive) {
    need(t.kMode === 'phi', 'trench.abut.passive', 'Erdwiderstand vor dem Fundament braucht φ: Erddruckbeiwert aus dem Reibungswinkel wählen', 'Passive resistance in front of the footing needs φ: choose the earth pressure coefficient from the friction angle');
    need(Number.isFinite(a.gRe) && a.gRe >= 1 && a.gRe <= 3, 'trench.abut.gRe', 'Teilbeiwert Erdwiderstand 1 bis 3 eingeben', 'Enter a passive resistance factor from 1 to 3');
  }
  const r = t.rake;
  if (r.mode === 'alpha') need(Number.isFinite(r.alpha) && r.alpha >= RAKE_LIMITS.min && r.alpha <= RAKE_LIMITS.max, 'trench.rake.alpha', `Neigung der Steifen ${RAKE_LIMITS.min}° bis ${RAKE_LIMITS.max}° eingeben`, `Enter an inclination of the rakers from ${RAKE_LIMITS.min}° to ${RAKE_LIMITS.max}°`);
  else need(Number.isFinite(r.dist) && r.dist >= RAKE_LIMITS.cMin && r.dist <= 30, 'trench.rake.dist', `Abstand Wand – Fundament ${RAKE_LIMITS.cMin} bis 30 m eingeben`, `Enter a wall-to-footing distance from ${RAKE_LIMITS.cMin} to 30 m`);
  const zs = t.levels.filter(Number.isFinite);
  const okGeo = zs.length && Number.isFinite(t.h) && t.h > 0 && t.h <= 30 && ok(a.d, 0, 5) && ok(a.l, 0, 10) && Number.isFinite(a.emb) && a.emb >= 0 && a.emb <= a.d + 1e-9
    && (r.mode === 'alpha' ? Number.isFinite(r.alpha) && r.alpha >= RAKE_LIMITS.min && r.alpha <= RAKE_LIMITS.max : Number.isFinite(r.dist) && r.dist >= RAKE_LIMITS.cMin && r.dist <= 30);
  if (!okGeo) return;
  const hs = a.d - a.emb;
  const zLow = Math.max(...zs);
  // Oberkante des Fundaments mindestens 0.1 m unter der untersten Lage (wie der Abstand zweier Lagen)
  const room = t.h - zLow - hs >= 0.1 - 1e-9;
  need(room, 'trench.abut.d', `Das Fundament ragt bis zur untersten Lage: Oberkante ${fx(hs)} m über der Sohle, unterste Lage ${fx(t.h - zLow)} m über der Sohle. Fundament niedriger, tiefer einbinden oder die Lage höher setzen`, `The footing reaches up to the lowest level: top ${fx(hs)} m above the base, lowest level ${fx(t.h - zLow)} m above the base. Make the footing lower, embed it deeper or move the level up`);
  if (!room) return;
  const g = rakerGeometry(t, zs);
  const path = r.mode === 'alpha' ? 'trench.rake.alpha' : 'trench.rake.dist';
  const nameOf = (z) => levelName([...zs].sort((p, q) => p - q).indexOf(z));
  if (r.mode === 'dist') need(g.alpha >= RAKE_LIMITS.min - 1e-9 && g.alpha <= RAKE_LIMITS.max + 1e-9, path, `Aus c = ${fx(r.dist)} m folgt die Neigung α = ${g.alpha.toFixed(1)}°, ausserhalb ${RAKE_LIMITS.min}° … ${RAKE_LIMITS.max}°. Fundament weiter weg oder näher an die Wand setzen`, `c = ${fx(r.dist)} m gives an inclination α = ${g.alpha.toFixed(1)}°, outside ${RAKE_LIMITS.min}° … ${RAKE_LIMITS.max}°. Move the footing further away or closer to the wall`);
  const low = g.list.find((x) => x.z === zLow);
  need(low.c - g.x0 >= RAKE_LIMITS.cMin - 1e-9, path, `Fundament der Lage ${nameOf(zLow)} näher als ${RAKE_LIMITS.cMin} m an der Longarine (c = ${fx(low.c)} m, Longarine ${fx(g.x0)} m vor der Wand): kein Platz für den Steifenkopf. ${r.mode === 'alpha' ? 'Neigung kleiner wählen' : 'Abstand grösser wählen'}`, `Footing of level ${nameOf(zLow)} closer than ${RAKE_LIMITS.cMin} m to the waler (c = ${fx(low.c)} m, waler ${fx(g.x0)} m in front of the wall): no room for the raker head. ${r.mode === 'alpha' ? 'Choose a smaller inclination' : 'Choose a larger distance'}`);
  // Lagerfläche rechtwinklig zur Steife an der wandseitigen Oberkante: ganz über der Sohle und auf der Oberseite
  const ca = Math.cos(g.alpha * RAD);
  const sa = Math.sin(g.alpha * RAD);
  need(hs - g.Ls * ca >= -1e-9, 'trench.abut.emb', `Die Lagerfläche (L_s = ${fx(g.Ls)} m, rechtwinklig zur Steife) reicht unter die Sohle: Die Oberkante des Fundaments muss mindestens L_s · cos α = ${fx(g.Ls * ca)} m über der Sohle liegen, jetzt h_s = d_F − t_F = ${fx(hs)} m. Weniger tief einbinden oder das Fundament höher machen`, `The bearing face (L_s = ${fx(g.Ls)} m, perpendicular to the raker) reaches below the base: the top of the footing must be at least L_s · cos α = ${fx(g.Ls * ca)} m above the base, now h_s = d_F − t_F = ${fx(hs)} m. Embed it less deeply or make the footing higher`);
  need(a.l >= g.Ls * sa - 1e-9, 'trench.abut.l', `Fundament zu kurz für die Lagerfläche: l_F mindestens L_s · sin α = ${fx(g.Ls * sa)} m`, `Footing too short for the bearing face: l_F at least L_s · sin α = ${fx(g.Ls * sa)} m`);
  // Fundamente hintereinander: nicht überlappen, die obere Steife geht mit halber Profilhöhe über das untere Fundament
  const byC = [...g.list].sort((p, q) => q.c - p.c);
  const ta = Math.tan(g.alpha * RAD);
  // alle Paare in einer Meldung (Opus-Prüfung 26.12.2026: bei 20 Lagen standen 19 gleiche Meldungen am selben Feld)
  const close = [];
  for (let i = 0; i + 1 < byC.length; i++) {
    const up = byC[i];
    const lo = byC[i + 1];
    const gap = up.c - lo.c - a.l;
    const clear = g.yP + (up.xP - lo.c - a.l) * ta - hs - g.hp / (2 * ca);
    if (gap < -1e-9 || clear < -1e-9) close.push({ up: nameOf(up.z), lo: nameOf(lo.z), gap });
  }
  if (close.length === 1) {
    const { up, lo, gap } = close[0];
    need(false, path, `Die Fundamente der Lagen ${up} und ${lo} liegen zu nah hintereinander (${gap < -1e-9 ? `sie überlappen um ${fx(-gap)} m` : `die Steife ${up} streift das Fundament ${lo}`}). Fundamente kürzer, Steifen flacher oder die Lagen weiter auseinander`, `The footings of levels ${up} and ${lo} are too close behind each other (${gap < -1e-9 ? `they overlap by ${fx(-gap)} m` : `the raker ${up} touches footing ${lo}`}). Make the footings shorter, the rakers flatter or move the levels further apart`);
  } else if (close.length) {
    const pairs = close.map((x) => `${x.up}/${x.lo}`).join(', ');
    need(false, path, `Die Fundamente liegen zu nah hintereinander (überlappen, oder die obere Steife streift das untere Fundament) bei den Lagen ${pairs}. Fundamente kürzer, Steifen flacher oder die Lagen weiter auseinander`, `The footings are too close behind each other (they overlap, or the upper raker touches the lower footing) at levels ${pairs}. Make the footings shorter, the rakers flatter or move the levels further apart`);
  }
  if (Number.isFinite(t.width) && t.width >= 0.3) need(g.cMax + a.l <= t.width + 1e-9, 'trench.width', `Das Fundament passt nicht in die Baugrube: c + l_F = ${fx(g.cMax)} + ${fx(a.l)} = ${fx(g.cMax + a.l)} m > B = ${fx(t.width)} m`, `The footing does not fit into the pit: c + l_F = ${fx(g.cMax)} + ${fx(a.l)} = ${fx(g.cMax + a.l)} m > B = ${fx(t.width)} m`);
  if (ok(a.b, 0, 10) && Number.isFinite(t.waler.a) && t.waler.a >= 0.3) need(a.b <= t.waler.a + 1e-9, 'trench.abut.b', `Fundament breiter als der Steifenabstand (b_F = ${fx(a.b)} m > a = ${fx(t.waler.a)} m): Die Fundamente überlappen. Schmaler wählen oder die Steifen weiter auseinander setzen`, `Footing wider than the raker spacing (b_F = ${fx(a.b)} m > a = ${fx(t.waler.a)} m): the footings overlap. Choose a narrower one or space the rakers further apart`);
}

// Länge des Spriesses im Graben von Anlagefläche zu Anlagefläche: Die Longarinen (Profilhöhe h) liegen vor beiden
// Wänden, L = (b − 2 · h_Longarine) / cos α. Massgebend für die Grösse der Kanalstrebe.
export function strutLength(t) {
  const w = profileRecord(t.waler.profile);
  const hw = w && Number.isFinite(w.h) ? w.h / 1000 : 0;
  const a = Number.isFinite(t.strut.alpha) ? t.strut.alpha : 0;
  return (t.width - 2 * hw) / Math.cos(a * RAD);
}

// Geneigter Spriess: Versatz der Lagen an der Gegenwand Δz = (b − 2 · h_Longarine) · tan α (waagrechter Lauf des
// Spriesses von Anlagefläche zu Anlagefläche); 0 bei α = 0
export function oppositeDrop(t) {
  const a = Number.isFinite(t.strut.alpha) ? t.strut.alpha : 0;
  return a > 0 ? Math.max(0, strutLength(t)) * Math.sin(a * RAD) : 0;
}

// Kanalstrebe bei der Länge L: zulässige Kraft (Gebrauchslast, kleinerer Tabellenwert) und Grenzen
export function channelResistance(name, L) {
  const s = channelStrut(name);
  if (!s) return null;
  return { kind: 'channel', name, s, L, F: s.F, Fzul: s.Fzul, g: s.g, fits: channelFits(s, L), NRd: NaN, unsupported: '' };
}
// Deckenstütze: nicht zugelassen, keine Tragfähigkeit
export function propResistance(name) {
  const p = slabProp(name);
  return p && { kind: 'prop', name, p, NRd: NaN, notApproved: true, unsupported: '' };
}

// Profilhöhe [m] (Walzprofil h, Rohr D) und Länge der Lagerfläche L_s = Profilhöhe + 2 · Rand
function rakerSeat(t) {
  const rec = profileRecord(t.strut.profile);
  const hp = rec && Number.isFinite(rec.h) ? rec.h / 1000 : 0.16;
  return { hp, Ls: hp + 2 * RAKE_LIMITS.seatEdge };
}

// Neigung aus dem Abstand c des Fundaments der untersten Steife: (c + L_s/2 · sin α − x_0) · tan α = Δh + L_s/2 · cos α
// mit Δh = h − z_unten − h_s. Die linke Seite minus die rechte steigt mit α: Halbierung des Intervalls
function alphaFromDist(c, dh, Ls, x0) {
  let lo = 1e-6;
  let hi = 90 - 1e-6;
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    const s = Math.sin(m * RAD);
    const co = Math.cos(m * RAD);
    if ((c + (Ls * s) / 2 - x0) * (s / co) - (dh + (Ls * co) / 2) > 0) hi = m;
    else lo = m;
  }
  return (lo + hi) / 2;
}

// Geometrie der Schrägsteifen (siehe Kopf): x ab Wand, y ab Sohle. zs: Tiefen der Lagen ab Gelände. α in Grad.
// list: je Lage Kopf (x_0, h − z), Fusspunkt (xP, yP), Lauf dx, Höhe dy, Länge L, Vorderkante des Fundaments c
export function rakerGeometry(t, zs) {
  const hs = t.abut.d - t.abut.emb;
  const { hp, Ls } = rakerSeat(t);
  const wRec = profileRecord(t.waler.profile);
  const x0 = wRec && Number.isFinite(wRec.h) ? wRec.h / 1000 : 0;
  const zLow = Math.max(...zs);
  const alpha = t.rake.mode === 'alpha' ? t.rake.alpha : alphaFromDist(t.rake.dist, t.h - zLow - hs, Ls, x0);
  const sa = Math.sin(alpha * RAD);
  const ca = Math.cos(alpha * RAD);
  const yP = hs - (Ls * ca) / 2;
  const list = zs.map((z) => {
    const dy = t.h - z - yP;
    const dx = (dy * ca) / sa;
    const xP = x0 + dx;
    return { z, dx, dy, alpha, L: dy / sa, xP, yP, c: xP - (Ls * sa) / 2 };
  });
  const cs = list.map((x) => x.c);
  return { alpha, hs, hp, Ls, x0, yP, c: Math.min(...cs), cMax: Math.max(...cs), list };
}

// Widerlager: je Steife ein Fundament, Gleiten und Sohldruck (siehe Kopf). levels mit lv.waler.Rmax und lv.rake
// rG: ständiger Anteil der Last (Boden e₁/e_ah, die Auflast ist veränderlich) – für die Ausmitte unter ständigen Lasten
function abutOf(t, levels, gammaF, geo, rG = 1) {
  const a = t.abut;
  const tanA = Math.tan(geo.alpha * RAD);
  const G = a.gc * a.l * a.b * a.d;
  const delta = a.deltaMode === 'phi' ? t.phi : a.delta;
  const tanD = Math.tan(delta * RAD);
  const Kp = a.passive && t.kMode === 'phi' ? Math.tan((45 + t.phi / 2) * RAD) ** 2 : 0;
  const Ep = 0.5 * t.gamma * a.emb ** 2 * Kp * a.b;
  // Fusspunkt ab der Mitte der Sohlfläche: x zur Wand hin, y über der Sohlfuge
  const xF = a.l / 2 - (geo.Ls * Math.sin(geo.alpha * RAD)) / 2;
  const yF = a.d - (geo.Ls * Math.cos(geo.alpha * RAD)) / 2;
  const A = a.l * a.b;
  const blocks = levels.map((lv) => {
    const H = Math.max(0, lv.waler.Rmax);
    const V = H * tanA;
    const Hd = gammaF * H;
    const Rh = (G + V) * tanD;
    const Rhd = Rh / a.gRh + (Ep > 0 ? Ep / a.gRe : 0);
    const slide = { Hd, Rh, Kp, Ep, Rhd, eta: Rhd > 0 ? Hd / Rhd : Infinity };
    const Nk = G + V;
    const M = H * yF - V * xF;
    const e = Nk > 0 ? M / Nk : 0;
    const ea = Math.abs(e);
    const Nd = gammaF * Nk;
    let sMax;
    let sMin;
    let lc = a.l;
    if (ea <= a.l / 6 + 1e-12) {
      sMax = (Nd / A) * (1 + (6 * ea) / a.l);
      sMin = (Nd / A) * (1 - (6 * ea) / a.l);
    } else if (ea < a.l / 2) {
      lc = 3 * (a.l / 2 - ea);
      sMax = (2 * Nd) / (a.b * lc);
      sMin = 0;
    } else {
      lc = 0;
      sMax = Infinity;
      sMin = 0;
    }
    const bear = { Nk, Nd, M, e, A, lc, sMax, sMin, sigR: a.sigR, eta: sMax / a.sigR, gap: ea > a.l / 6 + 1e-12, third: ea > a.l / 3 + 1e-12, back: e >= 0 };
    // RB2: Ausmitte nach DIN EN 1997-1 mit NA (DIN 1054:2010, A 6.6.5), charakteristisch: unter ständigen Lasten keine
    // klaffende Fuge (|e_G| ≤ l_F/6), unter allen Lasten die Sohle bis zum Schwerpunkt überdrückt (|e| ≤ l_F/3); EN 1997-1,
    // 6.5.4: bei e > l_F/3 besondere Vorkehrungen. Erdwiderstand vor dem Fundament nicht angesetzt (sichere Seite)
    const HG = H * rG;
    const VG = HG * tanA;
    const NG = G + VG;
    const MG = HG * yF - VG * xF;
    const eG = NG > 0 ? MG / NG : 0;
    const ecc = { rG, HG, VG, NG, MG, eG, e, lim1: a.l / 6, lim2: a.l / 3, eta1: Math.abs(eG) / (a.l / 6), eta2: Math.abs(e) / (a.l / 3) };
    ecc.eta = Math.max(ecc.eta1, ecc.eta2);
    return { name: lv.name, z: lv.z, c: lv.rake.c, H, V, slide, bear, ecc };
  });
  const worst = (key) => blocks.reduce((m, x) => (x[key].eta > m[key].eta + 1e-12 ? x : m), blocks[0]);
  const govSlide = worst('slide');
  const govBear = worst('bear');
  const govEcc = worst('ecc');
  return { blocks, G, delta, tanD, Kp, Ep, xF, yF, hs: geo.hs, govSlide, govBear, govEcc, slide: govSlide.slide, bear: govBear.bear, ecc: govEcc.ecc };
}

function validateHeave(t, need) {
  const hv = t.heave;
  if (!hv.on) return;
  // RB3: Obergrenze 1000 kN/m² (ISO 14688-2: „äusserst fest“ ab 300 kN/m²; darüber ist es kein bindiger Boden mehr)
  need(Number.isFinite(hv.c) && hv.c > 0 && hv.c <= 1000, 'trench.heave.c', 'Scherfestigkeit c über 0 bis 1000 kN/m² eingeben', 'Enter a shear strength c above 0 up to 1000 kN/m²');
  need(Number.isFinite(hv.q) && hv.q >= 0 && hv.q <= 500, 'trench.heave.q', 'Last auf der Sohle 0 bis 500 kN/m² eingeben', 'Enter a load on the base from 0 to 500 kN/m²');
  need(Number.isFinite(hv.Freq) && hv.Freq >= 1 && hv.Freq <= 5, 'trench.heave.Freq', 'Geforderte Sicherheit 1 bis 5 eingeben (darunter nicht plausibel)', 'Enter a required safety factor from 1 to 5 (below is not plausible)');
  // RB3: N_c nach Skempton höchstens 7.5, nach Prandtl 5.14 – über 10 ist ein Tippfehler
  if (hv.ncMode === 'input') need(Number.isFinite(hv.nc) && hv.nc > 0 && hv.nc <= 10, 'trench.heave.nc', 'Tragfähigkeitsbeiwert N_c über 0 bis 10 eingeben', 'Enter a bearing capacity factor N_c above 0 up to 10');
}

// Verbaubox: Einbautiefe nach Unterlage, Platten bis zum Gelände, Strebe für die lichte Breite
function validateBox(t, need) {
  const sys = BOXES[t.box.type];
  const base = boxBase(sys, t.box.H);
  const name = sys.name[0];
  const nameEn = sys.name[1];
  const fx = (v) => Number(v).toFixed(2).replace(/^-/, '−');
  if (!(Number.isFinite(t.h) && t.h > 0)) return;
  need(t.h <= sys.maxDepth + 1e-9, 'trench.h', `${name}: Einbautiefe nach Unterlage höchstens ${fx(sys.maxDepth)} m (h = ${fx(t.h)} m): tieferes System wählen oder weniger tief ausheben`, `${nameEn}: maximum installation depth per the documentation ${fx(sys.maxDepth)} m (h = ${fx(t.h)} m): choose a deeper system or excavate less deep`);
  const maxStack = Math.max(...sys.base.map((x) => x.H)) + (sys.top.length ? Math.max(...sys.top) : 0);
  const stack = base.H + t.box.top;
  if (t.h <= sys.maxDepth + 1e-9) {
    if (t.h > maxStack + 1e-9) need(false, 'trench.h', `${name}: Grund- und Aufsatzplatte reichen höchstens ${fx(maxStack)} m hoch (h = ${fx(t.h)} m). Die App rechnet mit einer Aufsatzplatte`, `${nameEn}: base and top plate reach at most ${fx(maxStack)} m (h = ${fx(t.h)} m). The app uses one top plate`);
    else need(stack >= t.h - 1e-9, t.box.top > 0 || !sys.top.length ? 'trench.box.H' : 'trench.box.top', `Die Platten reichen nur ${fx(stack)} m hoch, der Graben ist ${fx(t.h)} m tief: höhere Grundplatte${sys.top.length ? ' oder eine Aufsatzplatte' : ''} wählen`, `The plates only reach ${fx(stack)} m, the trench is ${fx(t.h)} m deep: choose a higher base plate${sys.top.length ? ' or a top plate' : ''}`);
  }
  if (Number.isFinite(t.width) && t.width >= 0.3) need(boxStrutsFor(sys, t.width).length > 0, 'trench.width', `Lichte Breite b = ${fx(t.width)} m: keine Strebe des Systems passt. Einstellbar: ${boxStrutRanges(sys)} m`, `Clear width b = ${fx(t.width)} m: no strut of the system fits. Adjustable: ${boxStrutRanges(sys)} m`);
}

// Erddruckbeiwert und Erddruck nach Lehmann
export const kahOf = (phi) => Math.tan((45 - phi / 2) * RAD) ** 2;
export function lehmann({ gamma, h, p, Kah }) {
  const e1 = LEHMANN.soil * gamma * h * Kah;
  const e2 = LEHMANN.load * p * Kah;
  return { e1, e2, eah: e1 + e2 };
}

// N_c nach Skempton für einen langen Graben (Streifen): 5 · (1 + 0.2 · t/b), höchstens 7.5 (t/b ≥ 2.5)
export const skemptonNc = (t, b) => Math.min(7.5, 5 * (1 + 0.2 * (t / b)));

// A, B, C, D, E, G … von oben: F bleibt dem Fuss (R_F, M_F) – sonst hiess ab sechs Lagen eine Lage wie der Fuss
export const levelName = (i) => String.fromCharCode(65 + i + (i >= 5 ? 1 : 0));

// Last der Longarine in einer Lage: Lagerkraft der Wand, beim geneigten Spriess die grössere beider Wände
export const walerLoad = (lv) => (lv.Rw !== undefined ? lv.Rw : lv.R);

// Bemessung auf Biegung: { M, Md, Wreq (mm³), W (mm³), eta }
function bending(M, gammaF, gammaM, fy, W) {
  const Md = gammaF * M;
  const Wreq = (gammaM * Md * 1e6) / fy;
  return { M, Md, Wreq, W, eta: W > 0 ? Wreq / W : Infinity };
}

// leichtestes Profil einer Liste, das passt: names, value(name) → { ok, g }
function lightest(names, test) {
  let best = null;
  for (const n of names) {
    const r = test(n);
    if (r && r.ok && (!best || r.g < best.g - 1e-9)) best = { name: n, ...r };
  }
  return best;
}

// Longarine unter Einzellasten P = 1 an den Stellen ps (Rühlwandträger): Durchlaufträger über n + 1 Spriesse im
// Abstand a ab c_l, Kragarme c_l und c_r. Stützmomente aus dem Dreimomentensatz (Clapeyron), dann Lagerkräfte R und
// das grösste |M| an Spriessen und Lasten (dazwischen ist M linear). Exakt und gut konditioniert, auch wenn ein Träger
// knapp neben einem Spriess steht (in beam.js gäbe das ein winziges Element). Liefert { R: [n + 1], M }.
export function walerUnitTrain(ps, { cL, n, a }) {
  return unitTrainOn(ps, Array.from({ length: n + 1 }, (_, j) => cL + j * a));
}
// Dasselbe für beliebige Spriessstellen xs (aufsteigend, mindestens zwei; ungleiche Felder, z. B. nach dem Ausfall eines
// Spriesses): M_{j−1} · L_j + 2 · M_j · (L_j + L_{j+1}) + M_{j+1} · L_{j+1} = −Σ u · (L_j² − u²) / L_j (Feld j, u ab
// Spriess j − 1) − Σ v · (L_{j+1}² − v²) / L_{j+1} (Feld j + 1, v ab Spriess j + 1)
export function unitTrainOn(ps, xs) {
  const n = xs.length - 1;
  const x0 = xs[0];
  const xn = xs[n];
  const span = (j) => xs[j] - xs[j - 1];
  const left = ps.filter((p) => p < x0 - 1e-12);
  const right = ps.filter((p) => p > xn + 1e-12);
  const inSpan = Array.from({ length: n + 1 }, () => []); // inSpan[j]: Abstand u vom Spriess j − 1 (j = 1 … n)
  for (const p of ps) {
    if (p < x0 - 1e-12 || p > xn + 1e-12) continue;
    let j = 1;
    while (j < n && p > xs[j] + 1e-12) j++;
    inSpan[j].push(Math.min(span(j), Math.max(0, p - xs[j - 1])));
  }
  const M = new Array(n + 1).fill(0);
  M[0] = -left.reduce((s, p) => s + (x0 - p), 0);
  M[n] = -right.reduce((s, p) => s + (p - xn), 0);
  if (n > 1) {
    // Thomas-Algorithmus (tridiagonal, diagonaldominant)
    const term = (u, l) => (u * (l * l - u * u)) / l;
    const m = n - 1;
    const lo = new Array(m).fill(0);
    const di = new Array(m).fill(0);
    const up = new Array(m).fill(0);
    const rhs = new Array(m).fill(0);
    for (let i = 0; i < m; i++) {
      const j = i + 1;
      const lj = span(j);
      const lk = span(j + 1);
      lo[i] = lj;
      di[i] = 2 * (lj + lk);
      up[i] = lk;
      rhs[i] = -inSpan[j].reduce((s, u) => s + term(u, lj), 0) - inSpan[j + 1].reduce((s, u) => s + term(lk - u, lk), 0);
      if (j === 1) rhs[i] -= lj * M[0];
      if (j === n - 1) rhs[i] -= lk * M[n];
    }
    const c = new Array(m).fill(0);
    const d = new Array(m).fill(0);
    for (let i = 0; i < m; i++) {
      const den = di[i] - (i > 0 ? lo[i] * c[i - 1] : 0);
      c[i] = up[i] / den;
      d[i] = (rhs[i] - (i > 0 ? lo[i] * d[i - 1] : 0)) / den;
    }
    for (let i = m - 1; i >= 0; i--) M[i + 1] = d[i] - (i < m - 1 ? c[i] * M[i + 2] : 0);
  }
  const R = new Array(n + 1).fill(0);
  R[0] += left.length;
  R[n] += right.length;
  let Mabs = Math.max(...M.map(Math.abs));
  for (let j = 1; j <= n; j++) {
    const l = span(j);
    const us = [...inSpan[j]].sort((x, y) => x - y);
    const RL = (M[j] - M[j - 1] + us.reduce((s, u) => s + (l - u), 0)) / l; // Querkraft rechts vom Spriess j − 1
    R[j - 1] += RL;
    R[j] += us.length - RL;
    us.forEach((u) => { Mabs = Math.max(Mabs, Math.abs(M[j - 1] + RL * u - us.reduce((s, w) => s + (w < u ? u - w : 0), 0))); });
  }
  left.forEach((p) => { Mabs = Math.max(Mabs, left.reduce((s, q) => s + (q < p ? p - q : 0), 0)); });
  right.forEach((p) => { Mabs = Math.max(Mabs, right.reduce((s, q) => s + (q > p ? q - p : 0), 0)); });
  return { R, M: Mabs };
}
// Einzellasten F = 1 auf Spriessen nur auf Druck (Entscheid 26.12.2026): Der Spriess mit der grössten Zugkraft fällt aus,
// neu gerechnet, bis keiner mehr Zug bekommt (schnell, für die Suche nach der ungünstigsten Trägerlage; die endgültige
// Rechnung je Lage macht compressionOnly mit Rückkehr). Weniger als zwei tragende Spriesse: unstable.
// Liefert { R: [je Spriess, ausgefallene 0], M, out: [Index → Lagerkraft beim Ausfall], unstable }
export function unitTrainPush(ps, xs) {
  const act = xs.map(() => true);
  const out = {};
  for (let pass = 0; pass <= xs.length; pass++) {
    const idx = xs.map((_, i) => i).filter((i) => act[i]);
    if (idx.length < 2) return { R: xs.map(() => 0), M: Infinity, out, unstable: true };
    const u = unitTrainOn(ps, idx.map((i) => xs[i]));
    const eps = Math.max(PUSH_EPS, 1e-9 * Math.max(...u.R.map(Math.abs)));
    let worst = -1;
    u.R.forEach((R, k) => { if (R < -eps && (worst < 0 || R < u.R[worst])) worst = k; });
    if (worst < 0) {
      const R = xs.map(() => 0);
      idx.forEach((i, k) => { R[i] = u.R[k]; });
      return { R, M: u.M, out, unstable: false };
    }
    out[idx[worst]] = u.R[worst];
    act[idx[worst]] = false;
  }
  return { R: xs.map(() => 0), M: Infinity, out, unstable: true };
}

// Spriesse und Steifen nehmen nur Druck auf (Entscheid des Nutzers 26.12.2026, wie die Anker der Schalung nur Zug,
// formwork.js tensionOnly): Ein Lager mit Zug (R < 0: das Bauteil will dort vom Spriess weg) fällt aus, gerechnet wird
// ohne es, so lange neu, bis keines mehr Zug bekommt; ein ausgefallenes kommt zurück, wenn sich das Bauteil dort in den
// Spriess hinein biegt (w > 0 in Lastrichtung). Vorher war jeder Zug ✕ „Lager nur auf Druck“, auch R = −0.20 kN bei
// 110 kN Spriesskraft (trench-soldier mit a = 1.99 m). n Lager; beams: ein oder zwei Stäbe (geneigter Spriess: Wand und
// Gegenwand – ein Spriess ist da oder nicht, er fällt an beiden aus), je { length, pos: [s je Lager], extra: [feste
// Lager], load, points, fixedEnd }. Liefert { sols, active, drop: [R beim Ausfall oder null], unstable }.
const PUSH_EPS = 1e-6;
const pushRun = (beams, a) => beams.map((b) => {
  const probes = b.pos.filter((_, i) => !a[i]);
  return solveBeam({ length: b.length, supports: [...b.extra, ...b.pos.filter((_, i) => a[i])].sort((x, y) => x - y), load: b.load || [], points: b.points || [], fixedEnd: !!b.fixedEnd, ...(probes.length ? { probes } : {}) });
});
const pushR = (beams, sols, k, i) => sols[k].reactions.find((r) => Math.abs(r.s - beams[k].pos[i]) < 1e-6).R;
// Zwei Stäbe (geneigter Spriess): Die Iteration nimmt alle Lagen mit Zug auf einmal heraus und kann so in einen
// Mechanismus laufen, obwohl ein stabiler Satz besteht (Änderungsprüfung 26.12.: Fuss gestützt, α = 35°, Lagen 0.5 /
// 0.9 m – mit A allein tragend ist alles auf Druck). Dann alle Sätze prüfen: tragende Lagen ohne Zug an beiden Wänden,
// keine ausgefallene, in die sich beide Wände hineinbiegen (dieselbe Regel wie unten). Mehr tragende Lagen zuerst, bei
// gleich vielen die oberen. drop: Lagerkraft, wenn die Lage dazukäme (die kleinere beider Wände).
function pushSearch(n, beams) {
  const sets = [];
  for (let m = (1 << n) - 1; m > 0; m--) sets.push(Array.from({ length: n }, (_, i) => !!(m & (1 << i))));
  const count = (a) => a.filter(Boolean).length;
  sets.sort((a, b) => {
    const d = count(b) - count(a);
    if (d) return d;
    const i = a.findIndex((v, j) => v !== b[j]);
    return a[i] ? -1 : 1;
  });
  for (const act of sets) {
    const sols = pushRun(beams, act);
    if (sols.some((x) => !x.ok)) continue;
    const big = Math.max(0, ...sols.flatMap((x) => x.reactions.map((r) => Math.abs(r.R))));
    const eps = Math.max(PUSH_EPS, 1e-9 * big);
    if (act.some((a, i) => a && beams.some((_, k) => pushR(beams, sols, k, i) < -eps))) continue;
    const off = act.map((a, i) => (a ? -1 : i)).filter((i) => i >= 0);
    const pushes = off.some((i, k0) => sols.every((x) => x.probes[k0].w > 1e-9 * x.nodes.reduce((m, p) => Math.max(m, Math.abs(p.w)), 0)));
    if (pushes) continue;
    const drop = act.map((a, i) => {
      if (a) return null;
      const with1 = act.map((v, j) => v || j === i);
      const s1 = pushRun(beams, with1);
      return s1.every((x) => x.ok) ? Math.min(...beams.map((_, k) => pushR(beams, s1, k, i))) : 0;
    });
    return { sols, active: act, drop, unstable: false };
  }
  return null;
}
export function compressionOnly(n, beams) {
  const res = compressionIter(n, beams);
  if (!res.unstable || beams.length < 2 || n > 10) return res;
  return pushSearch(n, beams) || res;
}
function compressionIter(n, beams) {
  const act = new Array(n).fill(true);
  const drop = new Array(n).fill(null);
  const run = (a) => pushRun(beams, a);
  const seen = new Set();
  let single = false;
  for (let pass = 0; pass < 8 * n + 16; pass++) {
    const key = act.map(Number).join('');
    if (seen.has(key)) {
      if (single) return { sols: run(act), active: act, drop, unstable: true };
      single = true;
      seen.clear();
    }
    seen.add(key);
    const sols = run(act);
    if (sols.some((s) => !s.ok)) return { sols, active: act, drop, unstable: true };
    const Rof = (k, i) => sols[k].reactions.find((r) => Math.abs(r.s - beams[k].pos[i]) < 1e-6).R;
    const all = sols.flatMap((s) => s.reactions.map((r) => Math.abs(r.R)));
    const eps = Math.max(PUSH_EPS, 1e-9 * Math.max(0, ...all));
    const on = [];
    const off = [];
    act.forEach((a, i) => (a ? on : off).push(i));
    const neg = on.map((i) => ({ i, R: Math.min(...beams.map((_, k) => Rof(k, i))) })).filter((x) => x.R < -eps);
    // zurück nur, wenn sich jeder Stab (beide Wände beim geneigten Spriess) dort in den Spriess hinein biegt – sonst
    // pendelte ein Spriess, den die eine Wand drückt und die andere zieht, zwischen drin und draussen
    const back = neg.length && !single ? [] : off.map((i) => {
      const k0 = off.indexOf(i);
      let w = Infinity;
      sols.forEach((s) => {
        const tol = 1e-9 * s.nodes.reduce((m, p) => Math.max(m, Math.abs(p.w)), 0);
        w = s.probes[k0].w > tol ? Math.min(w, s.probes[k0].w) : -Infinity;
      });
      return { i, w };
    }).filter((x) => x.w > -Infinity && Number.isFinite(x.w));
    if (!neg.length && !back.length) return { sols, active: act, drop, unstable: false };
    if (single) {
      const first = Math.min(...neg.map((x) => x.i), ...back.map((x) => x.i));
      const ng = neg.find((x) => x.i === first);
      if (ng) { act[first] = false; drop[first] = ng.R; } else { act[first] = true; drop[first] = null; }
    } else if (neg.length) neg.forEach((x) => { act[x.i] = false; drop[x.i] = x.R; });
    else { const b = back.reduce((g, x) => (x.w > g.w ? x : g)); act[b.i] = true; drop[b.i] = null; }
  }
  return { sols: run(act), active: act, drop, unstable: true };
}

// Druckwiderstand des Spriesses (mit oder ohne Knicken). Je Eingabe gemerkt: „leichtestes Profil“ und die Suche nach
// einem passenden Spriess (fixit.js) fragen bei jeder Rechnung die ganze Reihe mit denselben Werten ab; zurück kommt
// jedes Mal eine eigene Kopie. Gemerkt bleiben dürfen nur sprachunabhängige Werte: Der Grund „nicht rechenbar“
// (unsupported, Rundrohr der Klasse 4) ist ein übersetzter Text aus shared/steel-buckling.js. Ein solcher Eintrag
// trägt darum seine Sprache (textLang) und wird nach einem Sprachwechsel neu gebildet – der Schlüssel hat keine
// Sprache (Änderungsprüfung 24.12., Fund 1: englischer Text in der deutschen Meldung).
const RESISTANCE_MAX = 2000;
const resistances = new Map();
export function strutResistance(name, { grade, Lk, gammaM, buckling }) {
  const key = memoKey([name, grade, Lk, gammaM, buckling ? 1 : 0]);
  if (!resistances.has(key)) {
    const r = computeStrutResistance(name, { grade, Lk, gammaM, buckling });
    if (!r) return r;
    if (resistances.size >= RESISTANCE_MAX) resistances.clear();
    resistances.set(key, r.unsupported ? { ...r, textLang: sharedLang() } : r);
  }
  let hit = resistances.get(key);
  // Text aus einer anderen Sprache: neu rechnen (nur Rundrohre der Klasse 4, alles andere sind Zahlen)
  if (hit.textLang && hit.textLang !== sharedLang()) {
    hit = { ...computeStrutResistance(name, { grade, Lk, gammaM, buckling }), textLang: sharedLang() };
    resistances.set(key, hit);
  }
  const { textLang, ...copy } = hit;
  return copy;
}
function computeStrutResistance(name, { grade, Lk, gammaM, buckling }) {
  const rec = profileRecord(name);
  if (!rec) return null;
  const fy = STEEL_GRADES[grade];
  const b = bucklingResistance(name, { grade, axis: 'z', Lk, gammaM1: gammaM, section: { A: rec.A, Iy: rec.Iy, Iz: rec.Iz } });
  if (!b) return null;
  // Querschnittsklasse 4: Rundrohr nicht rechenbar (NRd = NaN, Grund in unsupported), Walzprofil mit A_eff
  const unsupported = b.unsupported || '';
  if (!buckling) {
    const Aeff = b.cls === 4 ? b.Aeff : rec.A;
    const NRd = unsupported ? NaN : (Aeff * fy) / gammaM / 1000;
    return { name, A: rec.A, fy, cls: b.cls, Aeff: b.cls === 4 ? b.Aeff : null, NplRd: (rec.A * fy) / gammaM / 1000, NRd, g: rec.g, unsupported };
  }
  return { name, A: rec.A, fy: b.fy, g: rec.g, i: b.i, lambdaK: b.lambdaK, lambdaE: b.lambdaE, lambdaBar: b.lambdaBar, curve: b.curve, alpha: b.alpha, phi: b.phi, chi: b.chi, cls: b.cls, Aeff: b.Aeff, NplRd: (rec.A * b.fy) / gammaM / 1000, NRd: b.NRd, unsupported };
}

// ---- Eigengewicht des Spriesses als Biegung (Opus-Prüfung 26.12.2026, F4) ----
// Ein langer Spriess biegt sich unter seinem Eigengewicht durch; die Druckkraft verstärkt das. Vorher stand das nur unter
// „nicht nachgewiesen“ – bei 12 m breitem Graben mit ROR 219.1x5 waren das 97.9 % ✓ statt 111.7 % ✕.
//   M_Ed = γ_G · g · cos α · L² / 8 (gelenkig von Longarine zu Longarine bzw. Steife von Kopf zu Fuss), γ_G = 1.35
//   (ständige Einwirkung, EN 1990 Tab. A1.2(B)); N_Ed = N_d.
// Stahl: Druck und Biegung nach EN 1993-1-1, 6.3.3, Gl. 6.61/6.62, Beiwerte nach Anhang B (Methode 2), C_m = C_mLT = 0.95
// (Gleichstreckenlast, gelenkig, Tab. B.3 mit α_h = 0). Rundrohr: Tab. B.1 (Hohlprofil, nicht verdrehweich), eine Achse.
// Walzprofil: Die Einbaulage ist offen, darum beide und die ungünstigere –
//   Steg senkrecht: Biegung um y mit Biegedrillknicken χ_LT (6.3.2.2, allgemeiner Fall, Kurve a für h/b ≤ 2, sonst b;
//   M_cr mit C₁ = 1.13, I_t ≈ (2 · b · t_f³ + (h − 2 · t_f) · t_w³) / 3 ohne Ausrundung, I_w = I_z · (h − t_f)² / 4),
//   k_yy und k_zy nach Tab. B.2 (verdrehweich);
//   Steg waagrecht: Biegung um z, kein Biegedrillknicken, k_yz und k_zz nach Tab. B.1.
// Querschnittsklasse 1 und 2 mit W_pl, 3 mit W_el, 4 mit W_el · A_eff / A (Näherung der App für W_eff).
// Ohne Knicknachweis (abgeschaltet): Querschnitt N/N_Rd + M/M_Rd ≤ 1 (EN 1993-1-1, 6.2.1 (7), linear).
// Holz: EN 1995-1-1, 6.3.2, Gl. 6.23: σ_c,0,d / (k_c · f_c,0,d) + σ_m,d / f_m,d ≤ 1 mit f_m,k = 24 N/mm² (C24, EN 338),
// ohne Höhenbeiwert k_h (sichere Seite).
export const SELF_GAMMA_G = 1.35;
const C_M = 0.95;
const C_MLT = 0.95;
// res: Widerstand aus strutResistance bzw. timberResistance; L: Stablänge [m]; cosA: Neigung; Nd [kN]
export function strutBending(name, kind, res, { L, Lk, cosA = 1, Nd, grade, gammaM, buckling }) {
  if (!res || !(L > 0) || !(Nd >= 0)) return null;
  if (kind === 'timber') {
    const s = res.s;
    const g = (s.g * 9.81) / 1000; // kN/m
    const Md = (SELF_GAMMA_G * g * cosA * L * L) / 8;
    const W = s.shape === 'round' ? (Math.PI * s.d ** 3) / 32 : s.b ** 3 / 6; // mm³
    const fmd = (TIMBER.kmod * TIMBER.fmk) / TIMBER.gammaM;
    const sc = (Nd * 1000) / s.A;
    const sm = (Md * 1e6) / W;
    const eta = sc / (res.kc * res.fc0d) + sm / fmd;
    return { kind, g, Md, W, fmd, sc, sm, eta };
  }
  if (kind !== 'rolled' || res.unsupported || !Number.isFinite(res.NRd)) return null;
  const rec = profileRecord(name);
  if (!rec) return null;
  const fy = res.fy;
  const g = (rec.g * 9.81) / 1000;
  const Md = (SELF_GAMMA_G * g * cosA * L * L) / 8;
  const cls = res.cls;
  const aeff = cls === 4 && Number.isFinite(res.Aeff) ? res.Aeff / rec.A : 1;
  const W = (pl, el) => (cls <= 2 ? pl : el * aeff);
  const NRk = (cls === 4 && Number.isFinite(res.Aeff) ? res.Aeff : rec.A) * fy / 1000; // kN
  const hollow = !Number.isFinite(rec.tw);
  const MyRk = (W(rec.Wply, rec.Wy) * fy) / 1e6; // kNm
  const MzRk = (W(rec.Wplz, rec.Wz) * fy) / 1e6;
  if (!buckling) {
    const eta = Nd / (NRk / gammaM) + Md / (Math.min(MyRk, hollow ? MyRk : MzRk) / gammaM);
    return { kind, g, Md, cls, NRk, MRk: hollow ? MyRk : Math.min(MyRk, MzRk), axis: hollow ? 'y' : 'z', eta, cross: true };
  }
  const by = bucklingResistance(name, { grade, axis: 'y', Lk, gammaM1: gammaM, section: { A: rec.A, Iy: rec.Iy, Iz: rec.Iz } });
  const chiY = hollow ? res.chi : by.chi;
  const chiZ = res.chi;
  const lamY = hollow ? res.lambdaBar : by.lambdaBar;
  const lamZ = res.lambdaBar;
  const ny = Nd / ((chiY * NRk) / gammaM);
  const nz = Nd / ((chiZ * NRk) / gammaM);
  const c12 = cls <= 2;
  const kyy = c12 ? C_M * Math.min(1 + (lamY - 0.2) * ny, 1 + 0.8 * ny) : C_M * Math.min(1 + 0.6 * lamY * ny, 1 + 0.6 * ny);
  if (hollow) {
    // Rundrohr: χ_y = χ_z, Gl. 6.61 massgebend (k_zy = 0.6 · k_yy ≤ k_yy)
    const eta = ny + (kyy * Md) / (MyRk / gammaM);
    return { kind, g, Md, cls, NRk, chi: chiY, lam: lamY, n: ny, k: kyy, MRk: MyRk, axis: 'y', eta };
  }
  // Steg senkrecht: Biegung um y mit χ_LT
  const E = 210000;
  const G = 81000;
  const It = (2 * rec.b * rec.tf ** 3 + (rec.h - 2 * rec.tf) * rec.tw ** 3) / 3;
  const Iw = (rec.Iz * (rec.h - rec.tf) ** 2) / 4;
  const Lmm = L * 1000;
  const Mcr = (1.13 * Math.PI ** 2 * E * rec.Iz) / Lmm ** 2 * Math.sqrt(Iw / rec.Iz + (Lmm ** 2 * G * It) / (Math.PI ** 2 * E * rec.Iz)) / 1e6; // kNm
  const lamLT = Math.sqrt(MyRk / Mcr);
  const aLT = rec.h / rec.b <= 2 ? 0.21 : 0.34;
  const phiLT = 0.5 * (1 + aLT * (lamLT - 0.2) + lamLT ** 2);
  const chiLT = lamLT <= 0.2 ? 1 : Math.min(1, 1 / (phiLT + Math.sqrt(phiLT ** 2 - lamLT ** 2)));
  const kzy = c12
    ? (lamZ < 0.4 ? Math.min(0.6 + lamZ, 1 - (0.1 * lamZ * nz) / (C_MLT - 0.25)) : Math.max(1 - (0.1 * lamZ * nz) / (C_MLT - 0.25), 1 - (0.1 * nz) / (C_MLT - 0.25)))
    : Math.max(1 - (0.05 * lamZ * nz) / (C_MLT - 0.25), 1 - (0.05 * nz) / (C_MLT - 0.25));
  const up = { axis: 'y', chiLT, lamLT, Mcr, MRk: MyRk, k1: kyy, k2: kzy };
  up.e61 = ny + (kyy * Md) / ((chiLT * MyRk) / gammaM);
  up.e62 = nz + (kzy * Md) / ((chiLT * MyRk) / gammaM);
  up.eta = Math.max(up.e61, up.e62);
  // Steg waagrecht: Biegung um z
  const kzz = c12 ? C_M * Math.min(1 + (2 * lamZ - 0.6) * nz, 1 + 1.4 * nz) : C_M * Math.min(1 + 0.6 * lamZ * nz, 1 + 0.6 * nz);
  const kyz = c12 ? 0.6 * kzz : kzz;
  const flat = { axis: 'z', MRk: MzRk, k1: kyz, k2: kzz };
  flat.e61 = ny + (kyz * Md) / (MzRk / gammaM);
  flat.e62 = nz + (kzz * Md) / (MzRk / gammaM);
  flat.eta = Math.max(flat.e61, flat.e62);
  const gov = up.eta >= flat.eta ? up : flat;
  return { kind, g, Md, cls, NRk, chiY, chiZ, lamY, lamZ, ny, nz, up, flat, gov, axis: gov.axis, eta: gov.eta };
}

export function computeTrench(t) {
  if (t.wall === 'box') return computeBox(t);
  const Kah = t.kMode === 'phi' ? kahOf(t.phi) : t.kah;
  const { e1, e2, eah } = lehmann({ gamma: t.gamma, h: t.h, p: t.p, Kah });
  const soldier = t.wall === 'soldier';
  const bw = soldier ? t.post.spacing : 1;
  const q = eah * bw;
  const warnings = [];

  // ---- Wand: Durchlaufträger von oben (s = 0 am Wandkopf), Gelände bei s = top, Sohle bei s = top + h ----
  // Lagen nur auf Druck (compressionOnly, Entscheid 26.12.2026). Fuss frei (Opus-Prüfung 26.12., F7, „unsicher“, nicht
  // übernommen): Vorgeschlagen war eine Hülle aus Rechteck und nicht umgelagertem Dreieck für den Kragarm unter der
  // untersten Lage. Das freigegebene Verfahren (Lehmann, Rechteck von Gelände bis Sohle, Vorgabe „Fuss frei“) rechnet das
  // Rechteck bis zur Sohle, die Kursfälle bestätigen es; die Umlagerung entlastet gerade die nachgiebigen Teile der Wand,
  // also auch den auskragenden Fuss, und das Rechteck trägt schon 1.3-mal die klassische Resultierende. Keine freie
  // Quelle verlangt dort das Dreieck – so gelassen, mit Hinweis im Lösungsweg. caseDefs bleibt eine Liste (ein Fall).
  const L = t.top + t.h;
  const levels = [...t.levels].sort((a, b) => a - b).map((z, i) => ({ name: levelName(i), z, s: t.top + z }));
  const supports = levels.map((x) => x.s);
  if (t.foot === 'pinned') supports.push(L);
  const band = (qTop, qBot) => (t.top > EPS ? [{ s: 0, q: 0 }, { s: t.top, q: 0 }, { s: t.top, q: qTop }, { s: L, q: qBot }] : [{ s: 0, q: qTop }, { s: L, q: qBot }]);
  const caseDefs = [{ key: 'rect', load: band(q, q) }];
  // Geneigter Spriess (Graben): Gegenwand mit den um Δz tieferen Lagen, gleicher Erddruck (siehe Kopf, 5.)
  const inclined = t.layout !== 'pit' && t.strut.alpha > 0;
  const dz = inclined ? oppositeDrop(t) : 0;
  const extra = t.foot === 'pinned' ? [L] : [];
  const fixedEnd = t.foot === 'fixed';
  const cases = [];
  for (const c of caseDefs) {
    const beams = [{ length: L, pos: levels.map((x) => x.s), extra, load: c.load, fixedEnd }];
    if (inclined) beams.push({ length: L, pos: levels.map((x) => x.s + dz), extra, load: c.load, fixedEnd });
    const co = compressionOnly(levels.length, beams);
    // Ohne die Lagen mit Zug ist die Wand nicht mehr stabil gelagert (z. B. Fuss frei mit nur einer tragenden Lage)
    if (co.unstable) return { ok: false, error: 'unstable', path: inclined ? 'trench.strut.alpha' : 'trench.levels', out: levels.filter((_, i) => co.drop[i] !== null).map((x) => x.name), case: c.key };
    const [cSol, oSol] = co.sols;
    const at = (b, s) => b.reactions.find((r) => Math.abs(r.s - s) < 1e-6).R;
    const own = maxAbsMoment(cSol);
    const oM = inclined ? maxAbsMoment(oSol) : 0;
    cases.push({
      key: c.key, load: c.load, sol: cSol, oSol, active: co.active, drop: co.drop,
      R: levels.map((x, i) => (co.active[i] ? at(cSol, x.s) : 0)),
      Ro: inclined ? levels.map((x, i) => (co.active[i] ? at(oSol, x.s + dz) : 0)) : null,
      foot: t.foot === 'free' ? null : { R: at(cSol, L), M: fixedEnd ? cSol.at(L, 'left').M : 0 },
      oFoot: inclined && t.foot !== 'free' ? { R: at(oSol, L), M: fixedEnd ? oSol.at(L, 'left').M : 0 } : null,
      Mown: own, Mat: governingMoment(cSol).s, Vown: cSol.Vmax.value,
      oM, oMat: inclined ? governingMoment(oSol).s : 0, oV: inclined ? oSol.Vmax.value : 0,
      M: Math.max(own, oM),
    });
  }
  // massgebender Fall: grösstes Moment (bei gleichem das Rechteck)
  const gc = cases.reduce((a, b) => (b.M > a.M + 1e-9 ? b : a));
  const govOwn = cases.reduce((a, b) => (b.Mown > a.Mown + 1e-9 ? b : a));
  const { sol, load, foot } = gc;
  levels.forEach((x, i) => {
    x.R = Math.max(...cases.map((c) => c.R[i]));
    x.out = cases.every((c) => !c.active[i]);
    const d = cases.filter((c) => c.drop[i] !== null);
    if (d.length) x.drop = d.map((c) => ({ key: c.key, R: c.drop[i] }));
    if (cases.length > 1) x.Rcase = cases.map((c) => c.R[i]);
  });
  const Mown = govOwn.Mown;
  const MatOwn = govOwn.Mat;
  const Vown = Math.max(...cases.map((c) => c.Vown));
  let opp = null;
  if (inclined) {
    const govOpp = cases.reduce((a, b) => (b.oM > a.oM + 1e-9 ? b : a));
    opp = {
      drop: dz, sol: govOpp.oSol, supports: [...levels.map((x) => x.s + dz), ...extra], M: govOpp.oM, Mat: govOpp.oMat, Vmax: Math.max(...cases.map((c) => c.oV)),
      levels: levels.map((x, i) => ({ name: x.name, z: x.z + dz, s: x.s + dz, R: Math.max(...cases.map((c) => c.Ro[i])) })),
      foot: gc.oFoot,
    };
    opp.governs = opp.M > Mown + 1e-9;
    // Longarine und Spriess: je Lage die grössere Lagerkraft beider Wände
    levels.forEach((x, i) => { x.Ropp = opp.levels[i].R; x.Rw = Math.max(x.R, x.Ropp); });
  }
  for (const x of levels) if (x.drop) warnings.push({ kind: 'levelOut', level: x.name, z: x.z, R: Math.min(...x.drop.map((d) => d.R)), keys: x.drop.map((d) => d.key), out: x.out });
  const Mwall = opp ? Math.max(Mown, opp.M) : Mown;
  const Mat = opp && opp.governs ? opp.Mat : MatOwn;
  let wall;
  if (soldier) {
    const rec = profileRecord(t.post.profile);
    const fy = STEEL_GRADES[t.grade];
    wall = { kind: 'soldier', name: t.post.profile, fy, rec, ...bending(Mwall, t.gammaF, t.gammaM, fy, rec.Wy) };
    wall.best = lightest(familyNames('rolled', t.post.family), (n) => {
      const r = profileRecord(n);
      return r && { ok: r.Wy >= wall.Wreq - 1e-6, g: r.g, W: r.Wy };
    });
  } else {
    const v = wallValues(t.sheet.profile);
    const fy = WALL_GRADES[t.sheet.grade];
    wall = { kind: 'sheet', name: t.sheet.profile, fy, values: v, ...bending(Mwall, t.gammaF, t.gammaM, fy, v.W) };
    const test = (n) => {
      const r = wallValues(n);
      return { ok: r.W >= wall.Wreq - 1e-6, g: r.g, W: r.W };
    };
    wall.best = lightest(familyNames('sheet', t.sheet.family), test);
    wall.bestAll = lightest(WALL_PROFILES.map((p) => p.n), test);
  }
  Object.assign(wall, { L, supports, load, sol, levels, foot, Mat, Vmax: opp ? Math.max(Vown, opp.Vmax) : Vown, q, bw, gov: gc.key, cases });
  if (opp) Object.assign(wall, { opp, own: { M: Mown, Mat: MatOwn, Vmax: Vown } });

  // ---- Longarinen je Lage und Spriesse ----
  const w = t.waler;
  const Lw = w.cL + w.n * w.a + w.cR;
  const wSupports = Array.from({ length: w.n + 1 }, (_, j) => w.cL + j * w.a);
  // Rühlwand: Die Träger stehen im Abstand b_T, ihre Lage zu den Spriessen ist offen. Gerechnet wird die
  // ungünstigste: Versatz δ des ersten Trägers vom linken Ende, getrennt für M und für die grösste Druckkraft im
  // Spriess (grösste positive Lagerkraft); dazu die kleinste Lagerkraft über alle Versätze (negativ: ein Spriess
  // bekäme Zug). Gesucht wird in 48 Schritten über b_T und bei den Versätzen, bei denen ein Träger genau auf einem
  // Spriess, in einer Feldmitte oder am Ende der Longarine steht (dort hat R eine Spitze, M springt, wenn ein Träger
  // auf den Kragarm kommt); um den besten Versatz wird fein nachgesucht. Prüfrunde 12.12.: nur mit den 48 Schritten lag
  // M bis 6 % und R bis 2 % zu tief. Je Lage sind alle Lasten gleich gross, der massgebende Versatz ist darum für alle
  // Lagen derselbe.
  const postsAt = (d) => {
    const out = [];
    for (let k = 0; d + k * t.post.spacing <= Lw + 1e-9; k++) out.push(Math.min(d + k * t.post.spacing, Lw));
    return out;
  };
  // Index der grössten bzw. kleinsten Lagerkraft; bei (numerisch) gleichen die erste, damit S1 vor S3 steht
  const idxBy = (list, better) => list.reduce((b, x, j) => (better(x.R, list[b].R, 1e-7 * Math.max(1, Math.abs(list[b].R))) ? j : b), 0);
  let posts = [];
  let offsetM = 0;
  let offsetR = 0;
  let liftUnit = null; // grösste Zugkraft vor dem Ausfall je Last F = 1 über alle Versätze: { R, j, d }
  let soldierUnstable = null; // Versatz, bei dem die Longarine nur noch einen Spriess hätte
  let postsOf = postsAt;
  let edgeOf = () => false;
  if (soldier) {
    const bT = t.post.spacing;
    const steps = 48;
    // Last F = 1 je Träger, erster Träger bei d: grösstes |M| und grösste Lagerkraft r, exakt mit unitTrainPush
    // (Spriesse nur auf Druck: einer mit Zug fällt aus, neu gerechnet). lo = Lagerkraft, die ein Spriess vor seinem
    // Ausfall hätte (−R, gesucht das grösste); nur für die Anzeige „fällt aus“ in der Rechnung.
    const unit = (d) => {
      const ps = postsAt(d);
      if (!ps.length) return null;
      const u1 = unitTrainPush(ps, wSupports);
      if (u1.unstable) return { d, m: Infinity, r: Infinity, lo: Infinity, j: 0, unstable: true };
      const outs = Object.entries(u1.out);
      const jLo = outs.length ? Number(outs.reduce((a, b) => (b[1] < a[1] ? b : a))[0]) : idxBy(u1.R.map((R) => ({ R })), (a, b, tol) => a < b - tol);
      return { d, m: u1.M, r: Math.max(...u1.R), lo: outs.length ? -u1.out[jLo] : -u1.R[jLo], j: jLo, out: u1.out };
    };
    const wrap = (x) => { const v = x - bT * Math.floor(x / bT); return v < 1e-9 || v > bT - 1e-9 ? 0 : v; };
    // Opus-Prüfung 26.12., F1: An einem Spriess, einer Feldmitte oder am Ende springt M bzw. R, wenn ein Träger darüber
    // wandert; der grösste Wert liegt oft knapp daneben (trench-soldier mit a = 4.59 m: R 300.37 statt 335.37 kN, weil nur
    // genau auf der Stelle gesucht wurde). Darum je Stelle auch knapp davor und danach (ε = 10⁻⁶ · b_T), ohne Rückfall
    // auf 0 wie bei wrap.
    const near = (x) => x - bT * Math.floor(x / bT);
    const epsC = 1e-6 * bT;
    const cands = Array.from({ length: steps }, (_, k) => (k * bT) / steps);
    for (const s of [0, Lw, ...wSupports, ...wSupports.slice(1).map((x) => x - w.a / 2)]) {
      cands.push(wrap(s));
      for (const v of [near(s - epsC), near(s + epsC)]) if (v >= 0 && v < bT) cands.push(v);
    }
    const best = { m: null, r: null, lo: null };
    const better = (key, u) => u && (!best[key] || u[key] > best[key][key] + 1e-9);
    const top = { m: [], r: [], lo: [] };
    let unstableAt = null;
    for (const d of cands) {
      const u = unit(d);
      if (u && u.unstable) { unstableAt = unstableAt ?? d; continue; }
      for (const key of ['m', 'r', 'lo']) if (better(key, u)) best[key] = u;
      if (u) for (const key of ['m', 'r', 'lo']) top[key].push(u);
    }
    // fein nachsuchen: um die fünf besten Kandidaten je Grösse (nicht nur den besten – bei mehreren fast gleichen
    // Spitzen lag die wahre manchmal neben dem zweitbesten Gitterpunkt) Schritt halbieren, nur Verbesserungen übernehmen
    for (const key of ['m', 'r', 'lo']) {
      const starts = top[key].sort((a, b) => b[key] - a[key]).slice(0, 5).map((u) => u.d);
      for (const c0 of starts) {
        let c = c0;
        let cv = unit(c)[key];
        for (let hs = bT / steps / 2; hs > bT * 1e-7; hs /= 2) {
          for (const d of [c - hs, c + hs]) {
            if (d < 0 || d >= bT) continue;
            const u = unit(d);
            if (!u || u.unstable) continue;
            if (u[key] > cv + 1e-12) { c = d; cv = u[key]; }
            if (better(key, u)) best[key] = u;
          }
        }
      }
    }
    if (unstableAt !== null) soldierUnstable = unstableAt;
    // Träger knapp (unter 0.1 mm) neben einem Spriess oder einem Ende: genau darauf setzen, sonst bekäme die
    // Longarine je Lage (beam.js, auch für die Skizze) ein winziges Element und damit Rundungsfehler. Je Träger, nicht
    // die ganze Reihe verschieben: Die Zahl der Träger bleibt die des gefundenen Versatzes (F1: knapp neben dem Ende
    // fehlt der Träger dort – beim Verschieben der Reihe auf δ = 0 kam er zurück, R 300.37 statt 335.37 kN)
    postsOf = (d) => postsAt(d).map((p) => {
      for (const s of [0, Lw, ...wSupports]) if (Math.abs(s - p) < 1e-4) return s;
      return p;
    });
    if (best.m) offsetM = best.m.d;
    if (best.r) offsetR = best.r.d;
    const lo = best.lo && unit(best.lo.d);
    if (lo) liftUnit = { R: -lo.lo, j: lo.j, d: lo.d };
    posts = postsOf(offsetM);
    // Ein Träger stünde (bis 0.1 mm) genau an einem Ende der Longarine, ungünstiger ist er knapp daneben (nicht drauf)
    edgeOf = (d) => {
      const ps = postsAt(d);
      const next = ps.length ? ps[ps.length - 1] + bT : Infinity;
      return (next > Lw + 1e-12 && next - Lw < 1e-4) || d > bT - 1e-4;
    };
  }
  const wRec = profileRecord(w.profile);
  const fy = STEEL_GRADES[t.grade];
  const cosA = Math.cos(t.strut.alpha * RAD);
  const tanA = Math.tan(t.strut.alpha * RAD);
  // ohne Knicknachweis zählt eine (verborgene) eingegebene Knicklänge nicht
  const sKind = strutKind(t.strut.family);
  // Holz: Knicknachweis immer
  // leer: Knicklänge = Stablänge zwischen den Longarinen (b − 2 · h_L) / cos α (Entscheid 26.12.2026; vorher b / cos α)
  const Lstrut = strutLength(t);
  const Lk = ((sKind === 'rolled' && t.strut.buckling) || sKind === 'timber') && t.strut.lk !== null ? t.strut.lk : Lstrut;
  const strutRes = sKind === 'channel' ? channelResistance(t.strut.profile, Lstrut)
    : sKind === 'prop' ? propResistance(t.strut.profile)
    : sKind === 'timber' ? timberResistance(t.strut.profile, Lk)
    : strutResistance(t.strut.profile, { grade: t.grade, Lk, gammaM: t.gammaM, buckling: t.strut.buckling });
  // Baugrube: je Lage eine eigene Schrägsteife (Neigung, Länge, Knicklänge)
  const pit = t.layout === 'pit';
  const geo = pit ? rakerGeometry(t, levels.map((x) => x.z)) : null;
  const lkOf = (g) => (t.strut.buckling && t.strut.lk !== null ? t.strut.lk : g.L);
  if (pit) levels.forEach((lv, i) => { const g = geo.list[i]; lv.rake = { ...g, Lk: lkOf(g), res: strutResistance(t.strut.profile, { grade: t.grade, Lk: lkOf(g), gammaM: t.gammaM, buckling: t.strut.buckling }) }; });
  // Rühlwand: Bei einer Trägerlage trug die Longarine nur noch einen Spriess (die anderen bekämen Zug) – sie kippt
  if (soldier && soldierUnstable !== null) return { ok: false, error: 'unstable', path: 'trench.waler.a', waler: true, offset: soldierUnstable };
  for (const lv of levels) {
    const R = walerLoad(lv);
    // Longarine: Spriesse nur auf Druck (compressionOnly), wie die Lagen der Wand
    const walerOn = (pts) => {
      const co = compressionOnly(wSupports.length, [{ length: Lw, pos: wSupports, extra: [], load: pts ? [] : [{ s: 0, q: R }, { s: Lw, q: R }], points: pts ? pts.map((s) => ({ s, P: R })) : [] }]);
      return co;
    };
    const coM = walerOn(soldier ? posts : null);
    const coR = soldier && Math.abs(offsetR - offsetM) > 1e-9 ? walerOn(postsOf(offsetR)) : coM;
    // keine Lösung: Longarine kippt (nur noch ein Spriess auf Druck) oder winziger Spriessabstand (validateTrench)
    if (coM.unstable || coR.unstable) return { ok: false, error: 'unstable', path: 'trench.waler.a', waler: true, level: lv.name };
    const ws = coM.sols[0];
    const wsR = coR.sols[0];
    const M = maxAbsMoment(ws);
    // Spriess auf Druck: grösste Lagerkraft der Longarine
    const jMax = idxBy(wsR.reactions, (a, b, tol) => a > b + tol);
    const Rmax = wsR.reactions[jMax];
    const RmaxIdx = wSupports.findIndex((s) => Math.abs(s - Rmax.s) < 1e-6);
    lv.waler = { sol: ws, M, Rmax: Rmax.R, RmaxAt: Rmax.s, RmaxIdx, active: coM.active, ...bending(M, t.gammaF, t.gammaM, fy, w.count * wRec.Wy) };
    const cA = pit ? Math.cos(lv.rake.alpha * RAD) : cosA;
    const tA = pit ? Math.tan(lv.rake.alpha * RAD) : tanA;
    const res = pit ? lv.rake.res : strutRes;
    const N = Rmax.R / cA;
    const Nd = t.gammaF * N;
    // V: senkrechte Komponente beim geneigten Spriess (geht in Anschluss und Konsole, nicht nachgewiesen)
    // Kanalstrebe: Gebrauchslast gegen die Kraft ohne γ_F; Deckenstütze: nicht zugelassen (η = ∞)
    const eta = res.kind === 'channel' ? (N > 0 ? N / res.Fzul : 0)
      : res.kind === 'prop' ? Infinity
      : Nd > 0 ? (Number.isFinite(res.NRd) && res.NRd > 0 ? Nd / res.NRd : Infinity) : 0;
    // Eigengewicht als Biegung (F4): Ausnutzung aus Druck und Biegung, nie kleiner als die aus Druck allein
    // Art aus der Eingabe (strutResistance trägt kein kind; Schrägsteifen der Baugrube sind Walzprofile)
    const bKind = pit ? 'rolled' : sKind;
    const bend = bKind === 'rolled' || bKind === 'timber'
      ? strutBending(t.strut.profile, bKind, res, { L: pit ? lv.rake.L : Lstrut, Lk: pit ? lv.rake.Lk : Lk, cosA: cA, Nd: Math.max(0, Nd), grade: t.grade, gammaM: t.gammaM, buckling: bKind === 'timber' || t.strut.buckling })
      : null;
    lv.strut = { N, Nd, V: Rmax.R * tA, NRd: res.NRd, etaN: eta, bend, eta: bend && Number.isFinite(eta) ? Math.max(eta, bend.eta) : eta };
    // Spriess fällt aus (bekäme Zug: Die Longarine zieht dort am Spriess, Entscheid 26.12.2026): gerechnet ist ohne ihn.
    // Kanaldielen: aus der Rechnung der Longarine; Rühlwand: bei der ungünstigsten Trägerlage (grösste Zugkraft vor dem
    // Ausfall, über alle Versätze). lift heisst das Feld weiter (Skizze, Rechenweg).
    let lift = null;
    if (R > 1e-6) {
      if (soldier) {
        if (liftUnit && liftUnit.R * R < -1e-6) lift = { R: liftUnit.R * R, j: liftUnit.j, s: wSupports[liftUnit.j], offset: liftUnit.d };
      } else {
        const d = coM.drop.map((x, j) => ({ R: x, j })).filter((x) => x.R !== null);
        if (d.length) { const lo = d.reduce((a, b) => (b.R < a.R ? b : a)); lift = { R: lo.R, j: lo.j, s: wSupports[lo.j], all: d.map((x) => x.j) }; }
      }
    }
    lv.strut.lift = lift;
    if (lift) warnings.push({ kind: 'strutOut', level: lv.name, z: lv.z, strut: lift.j + 1, struts: lift.all ? lift.all.map((j) => j + 1) : [lift.j + 1], R: lift.R, soldier });
  }
  const govWaler = levels.reduce((m, x) => (x.waler.M > m.waler.M ? x : m), levels[0]);
  // Baugrube: Die Steifen sind verschieden lang, massgebend ist die grösste Ausnutzung (bei gleicher die grössere Kraft)
  const govStrut = pit
    ? levels.reduce((m, x) => (x.strut.eta > m.strut.eta + 1e-9 || (Math.abs(x.strut.eta - m.strut.eta) <= 1e-9 && x.strut.N > m.strut.N) ? x : m), levels[0])
    : levels.reduce((m, x) => (x.strut.N > m.strut.N ? x : m), levels[0]);
  const govRes = pit ? govStrut.rake.res : strutRes;
  if (foot && foot.R < -1e-6) warnings.push({ kind: 'footTension', R: foot.R });
  if (opp && opp.foot && opp.foot.R < -1e-6) warnings.push({ kind: 'footTension', R: opp.foot.R, opp: true });
  if (opp) warnings.push({ kind: 'inclined', alpha: t.strut.alpha, drop: opp.drop });
  if (govRes.unsupported) warnings.push({ kind: 'strutUnsupported', name: t.strut.profile, text: govRes.unsupported });
  const waler = {
    L: Lw, supports: wSupports, posts, offsetM, offsetR, edgeM: soldier && edgeOf(offsetM), edgeR: soldier && edgeOf(offsetR), rec: wRec, count: w.count, fy, gov: govWaler,
    best: lightest(familyNames('rolled', w.family), (n) => {
      const r = profileRecord(n);
      return r && { ok: w.count * r.Wy >= govWaler.waler.Wreq - 1e-6, g: w.count * r.g, W: w.count * r.Wy };
    }),
  };
  const strut = {
    kind: sKind, L: pit ? govStrut.rake.L : Lstrut,
    name: t.strut.profile, Lk: pit ? govStrut.rake.Lk : Lk, cosA: pit ? Math.cos(govStrut.rake.alpha * RAD) : cosA, tanA: pit ? Math.tan(govStrut.rake.alpha * RAD) : tanA, res: govRes, gov: govStrut, Nd: govStrut.strut.Nd, V: govStrut.strut.V, eta: govStrut.strut.eta, etaN: govStrut.strut.etaN, bend: govStrut.strut.bend, buckling: sKind === 'timber' || t.strut.buckling,
    // leichtestes Profil: alle Lagen (Baugrube: jede mit ihrer Knicklänge)
    // Holz: nur Querschnitte gleicher Form (Rundholz bzw. Kantholz)
    best: sKind === 'prop' ? null : sKind === 'timber' ? (govStrut.strut.Nd > 0 ? lightest(familyNames('rolled', 'HOLZ').filter((n) => timberStrut(n).shape === timberStrut(t.strut.profile).shape), (n) => {
      const x = timberResistance(n, Lk);
      const bd = strutBending(n, 'timber', x, { L: Lstrut, cosA, Nd: govStrut.strut.Nd });
      return { ok: x.NRd >= govStrut.strut.Nd - 1e-6 && (!bd || bd.eta <= 1 + 1e-9), g: x.g, NRd: x.NRd };
    }) : null) : sKind === 'channel' ? (govStrut.strut.N > 0 ? lightest(familyNames('rolled', 'KS'), (n) => {
      const x = channelStrut(n);
      return { ok: channelFits(x, Lstrut) && x.Fzul >= govStrut.strut.N - 1e-6, g: x.g, Fzul: x.Fzul, s: x };
    }) : null) : govStrut.strut.Nd > 0 ? lightest(familyNames('rolled', t.strut.family), (n) => {
      const cases = pit ? levels.map((lv) => ({ Lk: lv.rake.Lk, Nd: lv.strut.Nd, L: lv.rake.L, cosA: Math.cos(lv.rake.alpha * RAD) })) : [{ Lk, Nd: govStrut.strut.Nd, L: Lstrut, cosA }];
      let r = null;
      let ok = true;
      for (const c of cases) {
        const x = strutResistance(n, { grade: t.grade, Lk: c.Lk, gammaM: t.gammaM, buckling: t.strut.buckling });
        if (!x) return null;
        if (!(Number.isFinite(x.NRd) && x.NRd >= c.Nd - 1e-6)) ok = false;
        const bd = ok && strutBending(n, 'rolled', x, { L: c.L, Lk: c.Lk, cosA: c.cosA, Nd: Math.max(0, c.Nd), grade: t.grade, gammaM: t.gammaM, buckling: t.strut.buckling });
        if (bd && bd.eta > 1 + 1e-9) ok = false;
        if (!r || x.NRd / Math.max(c.Nd, 1e-9) < r.NRd / Math.max(r.Nd, 1e-9)) r = { ...x, Nd: c.Nd };
      }
      return { ok, g: r.g, NRd: r.NRd };
    }) : null,
  };

  const heave = heaveOf(t, t.width);
  const out = { ok: true, Kah, e1, e2, eah, Eah: eah * t.h, soldier, bw, q, wall, levels, waler, strut, heave, warnings };
  if (pit) {
    out.pit = true;
    out.rake = geo;
    out.abut = abutOf(t, levels, t.gammaF, geo, eah > 0 ? e1 / eah : 1);
    for (const b of out.abut.blocks) if (b.bear.third) warnings.push({ kind: 'abutGap', name: b.name, e: b.bear.e });
  }
  return out;
}

// ---- Grundbruch nach Skempton (b: Breite des Grabens; bei der Verbaubox die Grabenbreite aussen) ----
function heaveOf(t, b) {
  if (!t.heave.on) return null;
  const hv = t.heave;
  const ratio = t.h / b;
  const Nc = hv.ncMode === 'input' ? hv.nc : skemptonNc(t.h, b);
  const drive = t.gamma * t.h + t.p - hv.q;
  const F = drive > EPS ? (Nc * hv.c) / drive : Infinity;
  return { b, ratio, Nc, drive, F, Freq: hv.Freq, ok: F >= hv.Freq - 1e-9 };
}

// ---- Verbaubox: Platten gegen den Erddruck (e_d = γ_F · e_ah ≤ R_k), Strebe nach der lichten Breite ----
// Die Grundplatte steht auf der Sohle, die Aufsatzplatte darüber; beide bekommen das Rechteck e_ah nach Lehmann
// (die Aufsatzplatte nur, wenn sie unter das Gelände reicht). Strebenkraft: nicht gerechnet (trench-boxes.js)
export const BOX_GAMMA_F = 1.5; // Lastbeiwert in den zulässigen Erddrücken der Hersteller (R_k / 1.5)
function computeBox(t) {
  const Kah = t.kMode === 'phi' ? kahOf(t.phi) : t.kah;
  const { e1, e2, eah } = lehmann({ gamma: t.gamma, h: t.h, p: t.p, Kah });
  const sys = BOXES[t.box.type];
  const len = boxLength(sys, t.box.L);
  const base = boxBase(sys, t.box.H);
  // R_k der Herstellertabelle gehört zum zulässigen Erddruck R_k / 1.5 (SBH-Handbuch 04/2020, Leichtverbau 100er Serie,
  // S. 38: „zulässiger Erddruck“ neben R_k). Verglichen wird darum e_ah ≤ R_k / 1.5, also η = e_ah/zul · max(γ_F/1.5; 1):
  // Ein Lastbeiwert unter 1.5 hebt den zulässigen Erddruck nicht an (Rechenrunde 24.12., K1: SBH 100, e_ah = 17.55 gegen
  // zul. 15.3 kN/m² bei γ_F = 1.0 vorher 76 % ✓, jetzt 114 % ✕); über 1.5 wirkt er.
  const gF = Math.max(t.gammaF, BOX_GAMMA_F);
  const ed = gF * eah;
  const plate = (kind, H, top) => {
    const Rk = boxRk(sys, len, H, top);
    return { kind, H, Rk, zul: Rk / BOX_GAMMA_F, eta: Rk > 0 ? ed / Rk : Infinity };
  };
  const plates = [{ ...plate('base', base.H, false), hc: base.hc, loaded: true }];
  if (t.box.top > 0) plates.push({ ...plate('top', t.box.top, true), loaded: t.h > base.H + 1e-9 });
  const gov = plates.filter((p) => p.loaded).reduce((a, b) => (b.eta > a.eta ? b : a));
  const struts = boxStrutsFor(sys, t.width);
  const warnings = [];
  if (t.box.top > 0 && !plates[1].loaded) warnings.push({ kind: 'topUnused' });
  const stack = base.H + t.box.top;
  const box = { id: t.box.type, sys, len, base, plates, gov, ed, gammaF: gF, gammaFloor: gF > t.gammaF + 1e-9, eta: gov.eta, stack, over: stack - t.h, struts, strut: struts[0] || null, d: len.d || sys.d, gb: t.width + sys.gb };
  return { ok: true, box, Kah, e1, e2, eah, Eah: eah * t.h, soldier: false, heave: heaveOf(t, box.gb), warnings };
}

// Lagen hinzufügen und entfernen (Knöpfe in der Eingabe); true, wenn die Aktion zum Grabenverbau gehört
export function trenchAction(model, action, index) {
  const t = model.trench;
  if (action === 'add-level') {
    const known = t.levels.filter(Number.isFinite).sort((a, b) => a - b);
    const h = Number.isFinite(t.h) && t.h > 0 ? t.h : 3;
    const last = known.length ? known[known.length - 1] : 0;
    let next = known.length ? last + 1.0 : Math.min(0.5, h / 2);
    if (next > h - 0.2) {
      // kein Platz mehr unter der untersten Lage: Mitte der grössten Lücke zwischen Gelände, Lagen und Sohle
      const marks = [Math.min(0, ...known), ...known, h];
      let gap = { size: -1, mid: h / 2 };
      for (let i = 1; i < marks.length; i++) if (marks[i] - marks[i - 1] > gap.size) gap = { size: marks[i] - marks[i - 1], mid: (marks[i] + marks[i - 1]) / 2 };
      next = gap.mid;
    }
    t.levels.push(Math.round(next * 100) / 100);
    t.levels.sort((a, b) => a - b);
    return true;
  }
  if (action === 'del-level') {
    t.levels.splice(index, 1);
    return true;
  }
  return false;
}
