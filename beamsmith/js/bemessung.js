// Bemessung in BeamSmith Web:
//   – Trägernachweis wie im Unterricht und in StatiCulator Web (Rechnung in shared/beam-check.js): Stahl Biegung,
//     Querkraft und Durchbiegung, Holz Biegung, Schub, Querdruck und Durchbiegung; die Profilliste (Filter, Eigengewicht
//     je Profil, 2x Profil, Achse) wie die Profilbibliothek der Desktop-App, gewählt wird wie in StatiCulator Web das
//     leichteste passende Profil,
//   – Stützennachweis gleich wie in StatiCulator Web (Rechnung in shared/column-check.js): Knicken um y und z, Stahl
//     nach SIA 263 (Klasse 4 mit A_eff nach EN 1993-1-5), Holz nach SIA 265; Liste und Filter wie der Stützenfinder
//     der Desktop-App (ColumnFinderWindow), gewählt wird das leichteste passende Profil.
// Profilwerte und Holzquerschnitte wie SteelProfile und SteelProfileLibrary der Desktop-App; die Querschnittswerte
// der Stahlprofile sind selbst gerechnet (data/profiles.js aus shared/steel-sections.js), Holzwerte aus
// shared/timber-values.js. Keine Werte aus Tabellenwerken (C4, C5, HBT).
// Einheiten wie in der Desktop-App: mm, mm², mm⁴, mm³, N/mm², kN, kNm, kg/m (für Träger und Stütze in cm umgerechnet).
import { steelBeam, timberBeam, timberBearings, serviceabilityChecks, TIMBER_BEAM } from '../shared/beam-check.js';
import {
  steelColumn as sharedSteelColumn, timberColumn as sharedTimberColumn, columnCurve, TIMBER_COLUMN,
  steelTension as sharedSteelTension, timberTension as sharedTimberTension, slenderLast,
} from '../shared/column-check.js';
import { profileGeometry, STEEL_GRADES as SHARED_GRADES, flatRecord, FLAT_HEIGHTS } from '../shared/steel-sections.js';
import { ALPHA } from '../shared/steel-buckling.js';
import { timberAppValues, timberCharacteristic } from '../shared/timber-values.js';
// Namen, an denen Logik hängt (Holzarten, Verwendung, Bedingungen der Ausnutzung), bleiben deutsch und sind nur
// markiert; angezeigt werden sie mit t() (design-ui.js)
import { t_ } from '../shared/i18n.js';

export const E_STEEL = 210000; // N/mm², ElasticModulusNMM2 eines Stahlprofils
export const GAMMA_M = 1.05; // MomentSafetyFactor Stahl (γ_M1)
export const GRAVITY = 9.80665;
export const STEEL_DENSITY = 7850; // kg/m³, EffectiveAreaMM2 ohne Fläche
export const RESULT_LIMIT = 200; // ProfileResultLimit
export const EPS = 1e-6; // BeamAnalysisResult.Epsilon

// ---------- Werkstoffe ----------

const normal = (grade) => String(grade || '').trim().toUpperCase().replace(/ /g, '');

// Stahlsorten mit f_y für t ≤ 40 mm (EN 1993-1-1 Tab. 3.1, gemeinsam mit StatiCulator: shared/steel-sections.js)
export const STEEL_GRADES = SHARED_GRADES;
// Auswahl der Stahlsorte in den Filtern (auch für Profile ohne eigene Güte)
export const STEEL_GRADE_LIST = Object.keys(STEEL_GRADES);

// Holz: Festigkeitsklassen wie SteelProfile und SteelProfileLibrary.TimberMaterialProperties, die Werte aus
// shared/timber-values.js (EN 338:2016 / EN 14080:2013 durch γ_M, auf 0.1 N/mm² wie im Skript 2.4):
// fmk Biegefestigkeit (charakteristisch), fmd Bemessungswert Biegung, fc0d Bemessungswert Druck (Stützenfinder),
// E E_0,mean, alle N/mm²; gamma Raumlast γ_g in kN/m³ (SIA 261: Nadelholz und BSH 5, Laubholz 7.5)
const TIMBER_UNIT_WEIGHT = { solid: 5, glulam: 5, hardwood: 7.5 };
const TIMBER_IDS = ['C16', 'C24', 'C30', 'D30', 'GL20h', 'GL24c', 'GL24h', 'GL28c', 'GL28h', 'GL32c', 'GL32h'];
export const TIMBER_CLASSES = Object.fromEntries(TIMBER_IDS.map((id) => {
  const v = timberAppValues(id);
  return [id, { fmk: timberCharacteristic(id).fmk, fmd: v.fmd, fc0d: v.fc0d, E: v.E, gamma: TIMBER_UNIT_WEIGHT[v.kind] }];
}));
const TIMBER_BY_KEY = Object.fromEntries(Object.entries(TIMBER_CLASSES).map(([id, t]) => [normal(id), t]));
export const timberClass = (grade) => TIMBER_BY_KEY[normal(grade)] || null;

export const isSteelGrade = (grade) => /^S(235|275|355|420|450|460)/.test(normal(grade));
export const isTimberGrade = (grade) => normal(grade).startsWith('GL') || ['C16', 'C24', 'C30', 'D30'].includes(normal(grade));

// YieldStrengthNMM2 (SteelProfile): Stahlgüte nach dem Anfang des Namens, Holzklassen mit f_m,k
export function yieldStrength(grade) {
  const g = normal(grade);
  for (const [name, fy] of Object.entries(STEEL_GRADES)) if (g.startsWith(name)) return fy;
  const timber = TIMBER_BY_KEY[g];
  return timber ? timber.fmk : 0;
}

// ---------- Profilbibliothek ----------

const TIMBER_SOURCES = {
  'Vollholz Rechteck': { doc: 'SN EN 338 / SIA 265', pages: '18, 21-22, 34-35, 52, 64, 80' },
  'Brettschichtholz Rechteck': { doc: 'SN EN 14080 / SIA 265', pages: '18, 21, 23, 36-37, 52, 64, 80' },
};
export const TIMBER_TABLE = 'Calculated rectangular timber sections';

// Holz: Rechteckquerschnitte wie SteelProfileLibrary.AddSyntheticTimberProfiles (b ≤ h bei Vollholz)
export function timberProfiles() {
  const list = [];
  const add = (family, grade, b, h) => {
    const t = TIMBER_CLASSES[grade];
    const p = {
      name: `${b} x ${h}`, family, category: 'Holz', grade, timber: true,
      E: t.E, fmk: t.fmk, h, b, A: b * h,
      Iy: (b * h * h * h) / 12, Iz: (h * b * b * b) / 12, Wy: (b * h * h) / 6, Wz: (h * b * b) / 6,
      doc: TIMBER_SOURCES[family].doc, pages: TIMBER_SOURCES[family].pages, table: TIMBER_TABLE,
    };
    p.g = (p.A / 1e6) * t.gamma * 1000 / GRAVITY; // MassKgM aus der normativen Raumlast
    list.push(p);
  };
  for (const grade of ['C16', 'C24', 'C30', 'D30']) {
    for (const b of [60, 80, 100, 120, 140, 160, 180, 200, 220, 240]) {
      for (let h = 100; h <= 300; h += 20) if (h >= b) add(t_('Vollholz Rechteck'), grade, b, h);
    }
  }
  for (const grade of ['GL20h', 'GL24c', 'GL24h', 'GL28c', 'GL28h', 'GL32c', 'GL32h']) {
    for (const b of [100, 120, 140, 160, 180, 200, 220, 240]) {
      for (let h = 120; h <= 1200; h += 40) add(t_('Brettschichtholz Rechteck'), grade, b, h);
    }
  }
  return list;
}

// Flachstahl und Blech (Familie FL): Vollquerschnitt b × h mit freien Massen (gemeinsam mit StatiCulator Web,
// shared/steel-sections.js flatRecord), ohne eigene Güte (gerechnet mit der gewählten Stahlsorte). Für die Breite b
// die Höhen FLAT_HEIGHTS bis zur Dicke 80 mm (darüber nennt EN 1993-1-1 Tab. 3.1 kein f_y) und eine Höhe von Hand.
// In der Liste nur, wenn Kategorie oder Familie sie wählt (matchesFilter); order hinter der Bibliothek.
export const FLAT_CATEGORY = t_('Flachstahl/Blech');
export const FLAT_FAMILY = 'FL';
export const isFlat = (p) => !!p && !p.timber && String(p.family).trim().toUpperCase() === FLAT_FAMILY;
export const flatKey = (b, h) => (b > 0 && h > 0 ? `${flatRecord(b, h).n}|` : '');
export function flatProfiles(b, h = null, start = 0) {
  if (!(b > 0)) return [];
  const heights = FLAT_HEIGHTS.filter((x) => Math.min(b, x) <= 80);
  if (h > 0 && !heights.some((x) => Math.abs(x - h) < 1e-9)) heights.push(h);
  return heights.sort((x, y) => x - y).map((x, i) => {
    const r = flatRecord(b, x, 'mm');
    const p = {
      name: r.n, family: FLAT_FAMILY, category: FLAT_CATEGORY, grade: '', timber: false, flat: true,
      g: r.g, A: r.A, Iy: r.Iy, Iz: r.Iz, I: 0, Wy: r.Wy, Wz: r.Wz, W: 0, Wply: r.Wply, Wplz: r.Wplz, Wpl: 0,
      MRdyEl: 0, MRdyPl: 0, MRdzEl: 0, MRdzPl: 0,
      h: r.h, b: r.b, tw: 0, tf: 0, t: r.t, r: 0, Avz: r.Avz, Avy: r.Avy, iy: r.iy, iz: r.iz,
      E: 0, fmk: 0, doc: '', table: '', pages: '', massBasis: '', outline: null,
    };
    return { ...p, order: start + i, key: `${p.name}|`, f: p.family, n: p.name };
  });
}

// Profiltabelle (data/profiles.js) → Bibliothek in der Reihenfolge des Profil-Caches der Desktop-App:
// ein Eintrag je Profil und Güte, danach die Holzquerschnitte. key = „Name|Güte“.
export function buildLibrary(PROFILES, SOURCES = []) {
  const list = [];
  for (const raw of PROFILES) {
    const source = SOURCES[raw.q] || {};
    const base = {
      name: raw.n, family: raw.f, category: raw.c, timber: false,
      g: raw.g || 0, A: raw.A || 0, Iy: raw.Iy || 0, Iz: raw.Iz || 0, I: raw.I || 0,
      Wy: raw.Wy || 0, Wz: raw.Wz || 0, W: raw.W || 0, Wply: raw.Wply || 0, Wplz: raw.Wplz || 0, Wpl: raw.Wpl || 0,
      MRdyEl: raw.MRdyEl || 0, MRdyPl: raw.MRdyPl || 0, MRdzEl: raw.MRdzEl || 0, MRdzPl: raw.MRdzPl || 0,
      h: raw.h || 0, b: raw.b || 0, tw: raw.tw || 0, tf: raw.tf || 0, t: raw.t || 0, r: raw.r || 0, Avz: raw.Avz || 0,
      iy: raw.iy || 0, iz: raw.iz || 0,
      E: 0, fmk: 0, doc: source.doc || '', table: source.table || '', pages: raw.p || '',
      massBasis: raw.mb || '', outline: raw.gp ? { path: raw.gp, viewBox: raw.gv } : null,
    };
    // Profile mit eigener Güte (IPE, HEA, HEB, HEM: S235, S355, S460 aus dem Profil-Cache) auch in S275, S420 und
    // S450, damit jede Stahlsorte wählbar ist (wie in StatiCulator Web); gerechnet wird ohnehin mit f_y der Güte,
    // eine C4/C5-Seite gibt es für diese Sorten nicht
    const grades = raw.s && raw.s.length ? [...raw.s] : [''];
    if (grades.includes('S235') && !grades.includes('S275')) grades.splice(grades.indexOf('S235') + 1, 0, 'S275');
    if (grades.includes('S355')) {
      const extra = ['S420', 'S450'].filter((g) => !grades.includes(g));
      grades.splice(grades.indexOf('S355') + 1, 0, ...extra);
    }
    for (const grade of grades) list.push({ ...base, grade });
  }
  list.push(...timberProfiles());
  list.forEach((p, index) => {
    p.order = index;
    p.key = `${p.name}|${p.grade}`;
    p.f = p.family; // für die Querschnittsskizze (section-svg.js: Familie und Name)
    p.n = p.name;
  });
  return list;
}

// ---------- Profilwerte (SteelProfile) ----------

// SteelProfile.IsPerMetreWallBasis: Werte je Meter Wand (Spundwand, Larssen), ohne Angabe nach Kategorie und Familie
export function isPerMetreWall(p) {
  if (!p || p.timber) return false;
  const basis = String(p.massBasis || '').trim().toLowerCase();
  if (basis === 'per_m_wall') return true;
  if (basis === 'single_profile') return false;
  const category = String(p.category).trim().toLowerCase();
  if (category === 'larssen' || category === 'spundwand-z-profil') return true;
  return ['LARSSEN', 'HOESCH', 'VL', 'ZZ'].includes(String(p.family).trim().toUpperCase());
}

// EffectiveProfileCount: Holz und Wandwerte je Meter immer einzeln (kein „2x Profil“)
export const effectiveProfileCount = (p, requested) => (p.timber || isPerMetreWall(p) || requested < 1 ? 1 : requested);
export const selfWeight = (p) => (p.g > 0 ? (p.g * GRAVITY) / 1000 : 0); // kN/m
export const effectiveArea = (p) => (p.A > 0 ? p.A : p.g > 0 ? (p.g / STEEL_DENSITY) * 1e6 : 0);
export const elasticModulus = (p) => (p.E > 0 ? p.E : p.timber ? (timberClass(p.grade) || { E: 11000 }).E : E_STEEL);
export const momentSafetyFactor = (p) => (p.timber ? 1 : GAMMA_M);
export const timberUnitWeight = (p) => (p.timber && p.A > 0 ? (selfWeight(p) * 1e6) / p.A : 0); // kN/m³

export function inertia(p, axis) {
  if (axis === 'z') return p.Iz > 0 ? p.Iz : 0;
  return p.Iy > 0 ? p.Iy : p.I > 0 ? p.I : 0;
}

export function elasticSectionModulus(p, axis) {
  if (axis === 'z') return p.Wz > 0 ? p.Wz : 0;
  return p.Wy > 0 ? p.Wy : p.W > 0 ? p.W : 0;
}

// ---------- Filter (LoadProfiles, Anwendungen, Kategorien) ----------

export const BEAM_PRESETS = [
  { id: 'beam', text: t_('Unterzug') },
  { id: 'sheet', text: t_('Spundwand') },
  { id: 'hollow', text: t_('Rohre/Hohlprofile') },
  { id: 'all', text: t_('Alle Profile') },
];

// ProfileIsSheetWallProfile: Spundwände, Larssen, Kanaldielen und Leichtprofile
export function isSheetWallProfile(p) {
  const category = String(p.category).trim().toLowerCase();
  if (category.includes('spund') || ['larssen', 'kanaldiele', 'leichtprofil'].includes(category)) return true;
  return ['LARSSEN', 'HOESCH', 'VL', 'ZZ', 'KD', 'CR', 'FLP', 'SLP', 'ZP'].includes(String(p.family).trim().toUpperCase());
}

// Einzelprofil der Spundwand-Liste (Kanaldiele, Leichtprofil: Werte je Profil, mb single_profile) je Meter Wand:
// A, I, W und Gewicht durch die Breite b (I in cm⁴/m, W in cm³/m, kg/m²), damit es mit den Wandprofilen (Larssen,
// Z-Profile, je Meter Wand) vergleichbar ist. perMetreFrom hält die Werte je Profil für den Lösungsweg fest.
// Andere Profile unverändert.
export function perMetreVariant(p) {
  if (!p || p.timber || isPerMetreWall(p) || !isSheetWallProfile(p) || !(p.b > 0)) return p;
  const k = 1000 / p.b;
  const scale = (v) => (v > 0 ? v * k : v);
  return {
    ...p,
    A: scale(effectiveArea(p)), I: scale(p.I), Iy: scale(p.Iy), Iz: scale(p.Iz), W: scale(p.W), Wy: scale(p.Wy), Wz: scale(p.Wz),
    Wpl: scale(p.Wpl), Wply: scale(p.Wply), Wplz: scale(p.Wplz), g: scale(p.g),
    massBasis: 'per_m_wall',
    perMetreFrom: { b: p.b, I: inertia(p, 'y') / 1e4, W: elasticSectionModulus(p, 'y') / 1000, g: p.g },
  };
}

// ProfileUsuallyVertical: Profile, die meist stehend eingebaut werden (Hinweis zum Eigengewicht)
export function isUsuallyVertical(p) {
  if (!p) return false;
  const category = String(p.category).trim().toUpperCase();
  if (category.includes('SPUNDWAND') || category === 'LARSSEN' || category === 'KANALDIELE') return true;
  return ['LARSSEN', 'HOESCH', 'AU', 'GU', 'PU', 'KD', 'RC', 'VL', 'ZP', 'ZZ'].includes(String(p.family).trim().toUpperCase());
}

// ProfileAllowedForApplicationPreset
export function presetAllows(p, preset) {
  if (preset === 'all') return true;
  if (preset === 'sheet') return !p.timber && isSheetWallProfile(p);
  const category = String(p.category).trim().toLowerCase();
  if (preset === 'hollow') {
    const family = String(p.family).trim().toUpperCase();
    return category === 'rohr' || category.includes('hohl') || ['ROR', 'RRK', 'RRW'].includes(family) || family.includes('CHS') || family.includes('RHS');
  }
  if (p.timber) return true;
  return category === 'i/h-profil' || category === 'u-profil' || isFlat(p);
}

// ColumnCategoryAllowed des Stützenfinders
export function columnCategoryAllowed(category) {
  const c = String(category).trim().toLowerCase();
  return c === 'holz' || c === 'i/h-profil' || c === 'rohr' || c === 'u-profil' || c.includes('hohl');
}

function gradeFallbackConflicts(p, gradeFilter) {
  if (!String(gradeFilter).trim()) return false;
  if (p.timber) return !isTimberGrade(gradeFilter);
  if (isTimberGrade(gradeFilter)) return true;
  return !isSteelGrade(gradeFilter);
}

// Werkstoff wie in StatiCulator Web (Umschalter Stahl | Holz); leer = beides (ältere Zustände, Tests)
export const materialAllows = (p, material) => !material || (material === 'timber' ? !!p.timber : !p.timber);

// SteelProfileLibrary.LoadProfiles: Kategorie, Familie, Güte (Profile ohne Güte passen zu jeder Stahlgüte), Suchtext,
// dazu der Werkstoff
export function matchesFilter(p, { search = '', category = '', family = '', grade = '', material = '' } = {}) {
  if (!materialAllows(p, material)) return false;
  // Flachstahl nur, wenn die Kategorie oder die Familie ihn wählt (sonst wäre er mit „Alle“ oft das leichteste Profil)
  if (p.flat && category !== p.category && family !== p.family) return false;
  if (category && p.category !== category) return false;
  if (family && p.family !== family) return false;
  if (grade) {
    if (String(p.grade).trim()) {
      if (p.grade !== grade) return false;
    } else if (gradeFallbackConflicts(p, grade)) return false;
  }
  const s = String(search).trim().toLowerCase();
  if (s && !p.name.toLowerCase().includes(s) && !p.family.toLowerCase().includes(s) && !String(p.grade).toLowerCase().includes(s)) return false;
  return true;
}

const unique = (items) => [...new Set(items)];

// Auswahllisten wie die Popups der Profilbibliothek (Reihenfolge des Profil-Caches)
export function beamFilterOptions(library, { preset, category, family, material = '' }) {
  const allowed = library.filter((p) => presetAllows(p, preset) && materialAllows(p, material));
  const categories = unique(allowed.map((p) => p.category)).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  const families = unique(allowed.filter((p) => !category || p.category === category).map((p) => p.family));
  const grades = unique(allowed.filter((p) => (!category || p.category === category) && (!family || p.family === family) && p.grade).map((p) => p.grade));
  if (!beamFilterContext({ preset, category, family, grade: '', material }).onlyTimber) for (const g of STEEL_GRADE_LIST) if (!grades.includes(g)) grades.push(g);
  return { categories, families, grades };
}

// Auswahllisten des Stützenfinders
export function columnFilterOptions(library, { category, family, material = '' }) {
  const allowed = library.filter((p) => columnCategoryAllowed(p.category) && materialAllows(p, material));
  const categories = unique(allowed.map((p) => p.category)).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  const families = unique(allowed.filter((p) => !category || p.category === category).map((p) => p.family)).sort();
  const grades = unique(allowed.filter((p) => (!category || p.category === category) && (!family || p.family === family) && p.grade).map((p) => p.grade)).sort();
  if (String(category).trim().toLowerCase() !== 'holz' && material !== 'timber') for (const g of STEEL_GRADE_LIST) if (!grades.includes(g)) grades.push(g);
  return { categories, families, grades };
}

// ProfileFiltersMayIncludeTimber / ProfileFiltersOnlyTimber / ProfileFiltersMayIncludePerMetreWall
export function beamFilterContext({ preset = 'beam', category = '', family = '', grade = '', material = '' }) {
  if (material === 'timber') return { mayIncludeTimber: true, onlyTimber: true, mayIncludeWall: false };
  // Stahl: wie ohne Werkstoff, aber nie Holz (Spundwand je Meter Wand bleibt möglich)
  if (material === 'steel') return { ...beamFilterContext({ preset, category, family, grade }), mayIncludeTimber: false, onlyTimber: false };
  const steel = isSteelGrade(grade);
  const timber = isTimberGrade(grade);
  const cat = String(category).trim().toLowerCase();
  const fam = String(family).trim().toLowerCase();
  const famTimber = fam.includes('holz') || fam.includes('brettschicht');
  let mayIncludeTimber;
  if (steel || preset === 'sheet' || preset === 'hollow') mayIncludeTimber = false;
  else if (timber) mayIncludeTimber = true;
  else if (fam) mayIncludeTimber = famTimber;
  else mayIncludeTimber = cat === '' || cat === 'holz';
  const onlyTimber = !steel && (timber || cat === 'holz' || (cat === '' && famTimber));
  let mayIncludeWall;
  if (preset === 'beam' || preset === 'hollow' || timber) mayIncludeWall = false;
  else if (fam) mayIncludeWall = ['larssen', 'hoesch', 'vl', 'zz'].includes(fam);
  else if (cat) mayIncludeWall = cat === 'larssen' || cat === 'spundwand-z-profil';
  else mayIncludeWall = true;
  return { mayIncludeTimber, onlyTimber, mayIncludeWall };
}

// ColumnFiltersMayIncludeSteel / ColumnFiltersMayIncludeTimber
export function columnFilterContext({ category = '', family = '', grade = '', material = '' }) {
  if (material === 'timber') return { mayIncludeSteel: false, mayIncludeTimber: true };
  if (material === 'steel') return { mayIncludeSteel: true, mayIncludeTimber: false };
  const cat = String(category).trim().toLowerCase();
  const fam = String(family).trim().toLowerCase();
  const famTimber = fam.includes('holz') || fam.includes('brettschicht');
  const timberGrade = /^(C16|C24|C30|D30|GL)/.test(normal(grade));
  let mayIncludeSteel;
  let mayIncludeTimber;
  if (timberGrade) mayIncludeSteel = false;
  else if (isSteelGrade(grade)) mayIncludeSteel = true;
  else if (cat === 'holz') mayIncludeSteel = false;
  else if (cat) mayIncludeSteel = true;
  else mayIncludeSteel = !famTimber;
  if (isSteelGrade(grade)) mayIncludeTimber = false;
  else if (timberGrade) mayIncludeTimber = true;
  else if (cat === 'holz') mayIncludeTimber = true;
  else if (cat) mayIncludeTimber = false;
  else if (fam) mayIncludeTimber = famTimber;
  else mayIncludeTimber = true;
  return { mayIncludeSteel, mayIncludeTimber };
}

// NaturalTextComparison der Profilliste: Zahlen im Namen nach Wert
export function naturalCompare(leftText, rightText) {
  const a = String(leftText).trim().toLowerCase();
  const b = String(rightText).trim().toLowerCase();
  const digit = (c) => c >= '0' && c <= '9';
  const strip = (s) => s.replace(/^0+/, '') || '0';
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (digit(a[i]) && digit(b[j])) {
      const si = i;
      while (i < a.length && digit(a[i])) i++;
      const sj = j;
      while (j < b.length && digit(b[j])) j++;
      const da = a.slice(si, i);
      const db = b.slice(sj, j);
      const na = strip(da);
      const nb = strip(db);
      if (na.length !== nb.length) return na.length < nb.length ? -1 : 1;
      if (na !== nb) return na < nb ? -1 : 1;
      if (da.length !== db.length) return da.length < db.length ? -1 : 1;
    } else {
      if (a[i] !== b[j]) return a[i] < b[j] ? -1 : 1;
      i++;
      j++;
    }
  }
  if (i < a.length) return 1;
  if (j < b.length) return -1;
  return 0;
}

// Leichteste zuerst wie in StatiCulator Web (Profilreihe nach g, bei gleichem Gewicht nach A, sonst in der Reihenfolge
// der Bibliothek): Profile ohne Masse zuletzt; n gleiche Profile zählen n-fach. Für Profile oder Zeilen ({ profile, n }).
export function compareForFitting(left, right) {
  const a = left.profile || left;
  const b = right.profile || right;
  const na = left.profile ? left.n || 1 : 1;
  const nb = right.profile ? right.n || 1 : 1;
  const ma = a.g <= 0 ? 1 : 0;
  const mb = b.g <= 0 ? 1 : 0;
  if (ma !== mb) return ma - mb;
  const ga = a.g * na;
  const gb = b.g * nb;
  if (Math.abs(ga - gb) > 1e-9) return ga < gb ? -1 : 1;
  const Aa = effectiveArea(a) * na;
  const Ab = effectiveArea(b) * nb;
  if (Math.abs(Aa - Ab) > 1e-9) return Aa < Ab ? -1 : 1;
  return (a.order ?? 0) - (b.order ?? 0);
}

const stableSort = (items, compare) => items.map((item, i) => [item, i]).sort((x, y) => compare(x[0], y[0]) || x[1] - y[1]).map((x) => x[0]);

// ---------- Trägernachweis (wie im Unterricht, shared/beam-check.js) ----------

// Stahlprofil der Bibliothek (mm) in den Einheiten von shared/beam-check.js: A und A_v cm², I cm⁴, W cm³, Masse mm.
// Katalogprofile (Spundwand, Larssen, Kanaldiele, Leichtprofil) haben keine Geometrie für steel-sections.js: Sie
// rechnen elastisch mit den Katalogwerten (je Meter Wand bei Spundwand und Larssen, perMetre).
export function cmSection(p) {
  const hollow = ['RRW', 'RRK'].includes(String(p.family).toUpperCase());
  return {
    n: p.name, f: p.family, g: p.g, h: p.h, b: p.b, tw: p.tw, tf: p.tf, r: p.r, t: p.t || (hollow ? p.tw : undefined),
    A: effectiveArea(p) / 100, Iy: inertia(p, 'y') / 1e4, Iz: inertia(p, 'z') / 1e4,
    Wy: elasticSectionModulus(p, 'y') / 1000, Wz: elasticSectionModulus(p, 'z') / 1000,
    Wply: (p.Wply || p.Wpl || 0) / 1000, Wplz: (p.Wplz || 0) / 1000, Avz: (p.Avz || 0) / 100,
    ...(isFlat(p) ? { Avy: (p.Avy || 0) / 100 } : {}),
    iy: (p.iy || 0) / 10, iz: (p.iz || 0) / 10,
    perMetre: isPerMetreWall(p),
  };
}

// Güte für den Nachweis: die des Profils; Profile ohne eigene Güte (UPE, UPN, RRW, RRK) mit der gewählten, bei
// „Alle“ mit S355 (Anzeige S355*)
export function beamGrade(p, gradeFilter = '') {
  const own = String(p.grade).trim();
  const grade = own || (isSteelGrade(gradeFilter) ? normal(gradeFilter) : 'S355');
  return { grade, gradeText: own || p.timber ? p.grade : `${grade}*` };
}

// Holzquerschnitt für die Biegung um axis: b ist die Breite, h die Höhe (um z liegt der Balken flach)
export const timberDims = (p, axis) => (axis === 'z' ? { b: p.h, h: p.b } : { b: p.b, h: p.h });

// Biegesteifigkeit EI in kNm² (count gleiche Profile)
export function bendingStiffness(p, axis, count = 1) {
  return (elasticModulus(p) * inertia(p, axis) * effectiveProfileCount(p, count)) * 1e-9;
}

// Durchbiegung mit der Steifigkeit des Profils: Bei gleichem EI über die ganze Länge (ohne Lagersetzungen) ist die
// Momentenlinie unabhängig von EI, w also umgekehrt proportional zu EI. spans aus beam-line.js (deflectionSpans,
// gerechnet mit spans.EI); EI: Steifigkeit des Profils
export function profileDeflection(spans, EI, limit) {
  if (!spans || !limit || !(EI > 0)) return null;
  const k = spans.EI / EI;
  const at = (v) => ({ w: v.w * k, x: v.x });
  return serviceabilityChecks(
    spans.fields.map((s) => ({ ...s, max: at(s.max), maxUp: at(s.maxUp) })),
    spans.cantilevers.map((c) => ({ ...c, w: c.w * k })),
    limit,
  );
}

// Nachweis eines Profils wie im Unterricht. actions: Schnittgrössen für dieses Profil { Md, Vd, reactions, spans }
// (mit seinem Eigengewicht, wenn der Haken gesetzt ist); options: { axis, count, gradeFilter, plastic, limit, sls,
// etaW, lA }. eta: Ausnutzung für die Liste und die Wahl wie in StatiCulator Web (massgebend aus Biegung, Querkraft
// bzw. Schub, Querschnittsklasse 4 und – nur mit sls – Durchbiegung), etaAll: alle Bedingungen, auch der Querdruck am
// Auflager (mit l_A eine eigene Nachweiszeile, ohne l_A die nötige Länge); ok: eta ≤ 1, all: alle erfüllt.
export function beamCheck({ profile: p, actions, axis = 'y', count = 1, gradeFilter = '', plastic = true, limit = 400, sls = false, etaW = 1, lA = null }) {
  const n = effectiveProfileCount(p, count);
  const { grade, gradeText } = beamGrade(p, gradeFilter);
  const EI = bendingStiffness(p, axis, n);
  const out = { profile: p, n, axis, grade, gradeText, EI, gk: selfWeight(p) * n, timber: !!p.timber, actions };
  const deflection = profileDeflection(actions.spans, EI, limit);
  let parts;
  if (p.timber) {
    const material = TIMBER_BEAM[grade];
    if (!material) return { ...out, valid: false };
    const { b, h } = timberDims(p, axis);
    const r = timberBeam({ material, b, h, Md: actions.Md, Vd: actions.Vd, etaW });
    const bearing = timberBearings({ reactions: actions.reactions, material, b, lA, etaW });
    Object.assign(out, { material, b, h, r, bearing, W: r.W / 1000, mRd: r.mRd, vRd: r.vRd });
    parts = [[t_('Biegung'), r.etaM], [t_('Schub'), r.etaV], [t_('Querdruck'), bearing.eta]];
  } else {
    const section = cmSection(p);
    const fy = yieldStrength(grade);
    const r = steelBeam({ profile: section, grade, fy, Md: actions.Md, Vd: actions.Vd, plastic, axis, count: n });
    // Flachstahl dicker als 40 mm: f_y abgemindert (r.fy), über 80 mm nicht geregelt (r.tooThick)
    Object.assign(out, { section, fy: r.fy || fy, r, W: r.W, mRd: r.mRd, vRd: r.vRd, tooThick: !!r.tooThick });
    // Querschnittsklasse 4 (Beulen, W_eff fehlt): c/t über der Grenze von Klasse 3 zählt als nicht erfüllte Bedingung
    parts = [[t_('Biegung'), r.etaM], [t_('Querkraft'), r.etaV], [t_('Querschnittsklasse'), r.class4 ? r.classEta : null]];
  }
  out.r.sls = deflection;
  out.sls = deflection;
  const finite = (list) => list.filter(([, eta]) => Number.isFinite(eta));
  const all = finite([...parts, [t_('Durchbiegung'), deflection ? deflection.eta : null]]);
  // Wahl wie in StatiCulator Web: der Querdruck bestimmt den Querschnitt nicht (eigene Nachweiszeile)
  const listed = finite([...parts.filter(([name]) => name !== 'Querdruck'), ['Durchbiegung', sls && deflection ? deflection.eta : null]]);
  out.parts = all;
  out.etaAll = all.reduce((m, [, eta]) => Math.max(m, eta), 0);
  out.eta = listed.reduce((m, [, eta]) => Math.max(m, eta), 0);
  out.valid = Number.isFinite(out.mRd) && out.mRd > 0;
  out.hasDemand = actions.Md > EPS || actions.Vd > EPS;
  out.ok = out.valid && out.eta <= 1 + 1e-9 && !out.tooThick;
  out.all = out.valid && out.etaAll <= 1 + 1e-9 && !out.tooThick;
  return out;
}

// Profilliste wie die Profilbibliothek der Desktop-App (RefreshProfileList), gerechnet wie im Unterricht:
// filter { preset, category, family, grade, search }, actionsFor(profile, n) → Schnittgrössen für dieses Profil,
// options wie beamCheck. Mit „nur passende“ die 200 leichtesten passenden Profile, das leichteste oben (wie die
// Profilreihe in StatiCulator Web; es wird gewählt), sonst alle nach Namen. Ohne Last im System (M und V überall 0)
// ohne Ausnutzung. In der Verwendung „Spundwand“ sind Einzelprofile je Meter Wand umgerechnet (perMetreVariant).
export function beamCandidates({ library, filter, actionsFor, double = false, onlyFit = true, ...options }) {
  const context = beamFilterContext(filter);
  const count = context.onlyTimber ? 1 : double ? 2 : 1;
  const scan = library.filter((p) => matchesFilter(p, filter) && presetAllows(p, filter.preset)).map((p) => (filter.preset === 'sheet' ? perMetreVariant(p) : p));
  const rows = [];
  for (const [index, p] of scan.entries()) {
    const n = effectiveProfileCount(p, count);
    const actions = actionsFor(p, n);
    if (!actions) continue;
    const check = beamCheck({ ...options, profile: p, actions, count: n, gradeFilter: filter.grade });
    if (!check.valid) continue;
    const fits = check.hasDemand ? check.ok : null;
    rows.push({ ...check, index, fits, label: `${n > 1 ? `${n}× ` : ''}${p.name}` });
  }
  const hasDemand = rows.some((r) => r.hasDemand);
  let visible;
  let limited = false;
  let total = rows.length;
  // leichtestes passendes Profil (auch wenn die Liste ohne „nur passende“ nach Namen steht)
  const fittingAll = hasDemand ? stableSort(rows.filter((r) => r.fits), compareForFitting) : [];
  if (onlyFit && hasDemand) {
    total = fittingAll.length;
    limited = fittingAll.length > RESULT_LIMIT;
    visible = fittingAll.slice(0, RESULT_LIMIT);
  } else {
    visible = stableSort(rows, (a, b) => naturalCompare(a.label, b.label));
  }
  return { rows: visible, all: rows, lightest: fittingAll[0] || null, matched: scan.length, total, limited, multiplier: count, context, hasDemand, sortByWeight: onlyFit && hasDemand };
}

// ---------- Stützennachweis ----------

// Eulerfälle des Stützenfinders: Knicklänge L_K = β · L (k ist der Knicklängenbeiwert β der Desktop-App); der Text im
// Lösungsweg kommt aus shared/column-check.js (gleich wie in StatiCulator Web)
export const EULER_CASES = [
  { id: 1, k: 2, name: 'Fall 1: unten eingespannt, oben frei' },
  { id: 2, k: 1, name: 'Fall 2: beidseitig gelenkig' },
  { id: 3, k: 0.7, name: 'Fall 3: unten eingespannt, oben gelenkig' },
  { id: 4, k: 0.5, name: 'Fall 4: beidseitig eingespannt' },
];

// Witterung (η_w) für Holzstützen; id wie in der Desktop-App, Feuchteklasse wie shared/beam-check.js TIMBER_EXPOSURE
export const EXPOSURES = [
  { id: 0, factor: 1.0, label: t_('Feuchteklasse 1: vor Witterung geschützt (ηw = 1.0)'), text: 'Feuchteklasse 1' },
  { id: 1, factor: 0.8, label: t_('Feuchteklasse 2: teilweise geschützt oder bewittert (ηw = 0.8)'), text: 'Feuchteklasse 2' },
  { id: 2, factor: 0.6, label: t_('Feuchteklasse 3: direkt bewittert oder feucht (ηw = 0.6)'), text: 'Feuchteklasse 3' },
];

export const CURVE_ALPHA = ALPHA;

// Geometrie eines Stahlprofils der Bibliothek für shared/steel-sections.js (Abmessungen aus der geprüften Tabelle
// bzw. aus der Bezeichnung). null für Holz und für Profile ohne eigene Rechnung (Spundwände, Leichtprofile).
export function steelGeometry(p) {
  if (!p || p.timber) return null;
  return profileGeometry({ n: p.name, f: p.family, h: p.h, b: p.b, tw: p.tw, tf: p.tf, r: p.r, t: p.t });
}

// Knicklinie nach SIA 263 Figur 7 (shared/column-check.js, steel-buckling.js): Walzprofile mit (h − t_f)/b > 1.2 und
// t_f ≤ 40 mm um y a, um z b, sonst b/c, t_f > 100 mm d; U-Profile c; RRW a; RRK und ROR c. Ohne eigene Geometrie b.
export function bucklingCurve(p, axis) {
  return columnCurve({ n: p.name, f: p.family, h: p.h, b: p.b, tw: p.tw, tf: p.tf, r: p.r, t: p.t }, axis);
}

export function steelReduction(lambdaRel, alpha) {
  if (!Number.isFinite(lambdaRel) || !Number.isFinite(alpha)) return 0;
  if (lambdaRel <= 0) return 1;
  const phi = 0.5 * (1 + alpha * (lambdaRel - 0.2) + lambdaRel * lambdaRel);
  const root = Math.max(0, phi * phi - lambdaRel * lambdaRel);
  return Math.max(0, Math.min(1, 1 / (phi + Math.sqrt(root))));
}

export function timberReduction(lambdaRel, betaC) {
  if (!Number.isFinite(lambdaRel) || !Number.isFinite(betaC)) return 0;
  if (lambdaRel < 0.3) return 1;
  const k = 0.5 * (1 + betaC * (lambdaRel - 0.3) + lambdaRel * lambdaRel);
  const root = Math.max(0, k * k - lambdaRel * lambdaRel);
  return Math.max(0, Math.min(1, 1 / (k + Math.sqrt(root))));
}

// TimberCompressionDesignStrength ohne η_w (unbekannte Klasse: wie C24)
export function timberCompressionStrength(grade) {
  const t = timberClass(grade);
  return t ? t.fc0d : TIMBER_CLASSES.C24.fc0d;
}

// Holz für die Stütze (shared/column-check.js): f_c,0,d, λ_0 (57 Vollholz, 60 BSH), β_c über glulam
export function timberColumnMaterial(p) {
  const id = Object.keys(TIMBER_COLUMN).find((key) => normal(key) === normal(p.grade));
  return TIMBER_COLUMN[id] || TIMBER_COLUMN.C24;
}

// SteelYieldStrength des Stützenfinders: Güte des Profils, sonst der Filter, sonst S355
export function columnGrade(p, gradeFilter = '') {
  let grade = normal(gradeFilter);
  if (String(p.grade).trim()) grade = normal(p.grade);
  if (!grade) grade = 'S355';
  return grade;
}
export function columnYieldStrength(p, gradeFilter = '') {
  const grade = columnGrade(p, gradeFilter);
  for (const [name, fy] of Object.entries(STEEL_GRADES)) if (grade.startsWith(name)) return fy;
  return 355;
}

// Stützennachweis eines Profils der Bibliothek, gerechnet wie in StatiCulator Web (shared/column-check.js): Knicklänge
// lcrMM in mm, eine Zahl für beide Achsen oder { y, z } (um die schwache Achse z anders gehalten), massgebend der
// kleinere Widerstand (bei Gleichstand y). options: gradeFilter (f_y, wenn das Profil keine eigene Güte hat),
// exposureFactor (η_w, Holz), table (Tabellenzeile HBT zur Erklärung; gerechnet wird mit dem genauen k_c).
//   Stahl: λ_K = L_K / i, λ̄_K = λ_K / λ_E · √(A_eff / A), χ_K genau (gezeigt auf drei Stellen), N_K,Rd = χ_K · A_eff · f_y / γ_M1 (cm, kN)
//   Holz:  λ_rel = λ / λ_0, k_c genau (gezeigt auf drei Stellen), N_K,Rd = k_c · f_c,0,d · η_w · A (Entscheid G-A2/G-R2)
// Liefert null (Profil fällt aus der Liste) oder { profile, y, z, gov, axis, nrd, eta, ok, shared, … } mit den
// Achswerten von column-check.js (dazu nrd = nRd, reduction = χ_K bzw. k_c, ncr = ideale Euler-Knicklast zur
// Information); { dropped: 'unsupported', reason } bei Querschnitten, die die App nicht nachweist (Rundrohr der
// Klasse 4).
export function columnCheck(p, NEd, lcrMM, { gradeFilter = '', exposureFactor = 1, table = true } = {}) {
  const lcr = lcrMM && typeof lcrMM === 'object' ? lcrMM : { y: lcrMM, z: lcrMM };
  if (!p || !(NEd > 0) || !(lcr.y > 0) || !(lcr.z > 0)) return null;
  const LkY = lcr.y / 1000;
  const LkZ = lcr.z / 1000;
  const E = elasticModulus(p);
  const ncrOf = (I, l) => (Math.PI * Math.PI * E * I) / (l * l) / 1000; // I in mm⁴, l in mm → kN
  const axisOf = (a, extra) => ({ ...a, ...extra, nrd: a.nRd, ok: Number.isFinite(a.nRd) && a.nRd > 0 });
  let shared;
  let out;
  if (p.timber) {
    if (!(p.b > 0) || !(p.h > 0)) return null;
    const material = timberColumnMaterial(p);
    shared = sharedTimberColumn({ material, shape: 'rect', b: p.b, h: p.h, LkY, LkZ, Nd: NEd, etaW: exposureFactor, table });
    out = {
      material, table,
      y: axisOf(shared.y, { ncr: ncrOf(inertia(p, 'y'), lcr.y), reduction: shared.y.kc, lambda0: material.lambda0 }),
      z: axisOf(shared.z, { ncr: ncrOf(inertia(p, 'z'), lcr.z), reduction: shared.z.kc, lambda0: material.lambda0 }),
    };
  } else {
    const section = cmSection(p);
    if (!(section.A > 0) || !(section.Iy > 0) || !(section.Iz > 0)) return null;
    const fy = columnYieldStrength(p, gradeFilter);
    const grade = columnGrade(p, gradeFilter);
    shared = sharedSteelColumn({ profile: section, fy, grade, LkY, LkZ, Nd: NEd });
    out = {
      section, fy, grade,
      y: axisOf(shared.y, { reduction: shared.y.chi, lambdaRel: shared.y.lambdaBar }),
      z: axisOf(shared.z, { reduction: shared.z.chi, lambdaRel: shared.z.lambdaBar }),
    };
    if (shared.unsupported) return { dropped: 'unsupported', reason: shared.unsupported, y: out.y, z: out.z };
  }
  const gov = shared.governing === shared.z ? out.z : out.y;
  if (!(gov.nrd > 0)) return null;
  const eta = NEd / gov.nrd;
  return {
    ...out, profile: p, NEd, lcrMM, shared, gov, axis: gov.axis, nrd: gov.nrd, ncr: gov.ncr, cls: shared.cls ?? null,
    lambdaRel: gov.lambdaRel, reduction: gov.reduction, eta, ok: eta <= 1 + 1e-9,
  };
}

// Zugstab (Lager mit Auflagerkraft nach unten: der Stab darunter hält den Träger fest), gerechnet wie in StatiCulator
// Web (shared/column-check.js): Stahl N_t,Rd = A · f_y / γ_M1, Holz N_t,Rd = f_t,0,d · η_w · A, im Bruttoquerschnitt.
// Ein gezogener Stab knickt nicht: keine Knicklänge. Liefert null oder { profile, shared, nrd, eta, ok, … }.
export function tensionCheck(p, Nd, { gradeFilter = '', exposureFactor = 1 } = {}) {
  if (!p || !(Nd > 0)) return null;
  if (p.timber) {
    if (!(p.b > 0) || !(p.h > 0)) return null;
    const material = timberColumnMaterial(p);
    const shared = sharedTimberTension({ material, shape: 'rect', b: p.b, h: p.h, Nd, etaW: exposureFactor });
    return { profile: p, material, shared, nrd: shared.nRd, eta: shared.eta, ok: shared.ok };
  }
  const section = cmSection(p);
  if (!(section.A > 0)) return null;
  const fy = columnYieldStrength(p, gradeFilter);
  const grade = columnGrade(p, gradeFilter);
  const shared = sharedSteelTension({ profile: section, fy, grade, Nd });
  return { profile: p, section, fy, grade, shared, nrd: shared.nRd, eta: shared.eta, ok: shared.ok };
}

// Liste des Zugstabs: dieselben Profile und dieselbe Reihenfolge wie beim Stützenfinder (passende nach Gewicht, das
// leichteste oben und gewählt; danach die zu schwachen, das knappste zuerst)
export function tensionCandidates({ library, filter, Nd, exposureFactor = 1, onlyFit = true }) {
  const options = { gradeFilter: filter.grade || '', exposureFactor };
  const fitting = [];
  const failing = [];
  for (const p of library) {
    if (!matchesFilter(p, filter) || !columnCategoryAllowed(p.category)) continue;
    const result = tensionCheck(p, Nd, options);
    if (result) (result.ok ? fitting : failing).push(result);
  }
  const rows = [
    ...stableSort(fitting, compareForFitting),
    ...(onlyFit ? [] : stableSort(failing, (a, b) => a.eta - b.eta || effectiveArea(a.profile) - effectiveArea(b.profile))),
  ];
  return { rows, lightest: fitting.length ? rows[0] : null };
}

// Kandidatenliste des Stützenfinders (RefreshCandidates, AppendCandidateScan) mit der Regel von StatiCulator Web:
// passende Profile zuerst, das leichteste oben (Gewicht, bei Gleichstand die kleinere Fläche, sonst die Reihenfolge
// der Bibliothek) – es wird gewählt; danach die zu schwachen, das knappste zuerst. unsupported: Anzahl der Profile,
// die die App nicht nachweist (Rundrohre der Klasse 4)
export function columnCandidates({ library, filter, NEd, lcrMM, exposureFactor = 1, onlyFit = true, table = true }) {
  const options = { gradeFilter: filter.grade || '', exposureFactor, table };
  const fitting = [];
  const failing = [];
  let unsupported = 0;
  let scanned = 0;
  for (const p of library) {
    if (!matchesFilter(p, filter) || !columnCategoryAllowed(p.category)) continue;
    scanned++;
    const result = columnCheck(p, NEd, lcrMM, options);
    if (!result || result.dropped) {
      if (result && result.dropped === 'unsupported') unsupported++;
      continue;
    }
    (result.ok ? fitting : failing).push(result);
  }
  // passende nach Gewicht, aber zu schlanke (λ_K > 200, Holz λ > 150) erst danach: gewählt wird das leichteste, das
  // auch die Schlankheitsgrenze einhält (gleich wie StatiCulator Web, shared/column-check.js)
  const rows = [
    ...slenderLast(stableSort(fitting, compareForFitting)),
    ...(onlyFit ? [] : stableSort(failing, (a, b) => a.eta - b.eta || effectiveArea(a.profile) - effectiveArea(b.profile))),
  ];
  return { rows, lightest: fitting.length ? rows[0] : null, unsupported, scanned };
}
