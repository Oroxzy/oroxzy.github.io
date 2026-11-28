// Bemessung wie in der Desktop-App BeamSmith:
//   – Trägernachweis der Profilbibliothek (ProfileLibraryWindow): M_d bzw. M_Ed gegen M_R bzw. M_Rd,
//   – Stützennachweis des Stützenfinders (ColumnFinderWindow): Knicken um y und z, Stahl mit SZS C4, Holz nach SIA 265.
// Profilwerte, Holzquerschnitte und C4-Abfrage wie SteelProfile und SteelProfileLibrary.
// Einheiten wie in der Desktop-App: mm, mm², mm⁴, mm³, N/mm², kN, kNm, kg/m.

export const E_STEEL = 210000; // N/mm², ElasticModulusNMM2 eines Stahlprofils
export const GAMMA_M = 1.05; // MomentSafetyFactor Stahl (γ_M1)
export const LOAD_FACTOR = 1.5; // BeamModel.DefaultProfileDemandFactor (γ_F, „Lastfaktor“)
export const MOMENT_FACTOR = 1.05; // ExamMomentFactor: M_d = |M_max| · γ_F · 1.05 im MR/Md-Nachweis
export const GRAVITY = 9.80665;
export const STEEL_DENSITY = 7850; // kg/m³, EffectiveAreaMM2 ohne Fläche
export const RESULT_LIMIT = 200; // ProfileResultLimit
export const EPS = 1e-6; // BeamAnalysisResult.Epsilon

// ---------- Werkstoffe ----------

const normal = (grade) => String(grade || '').trim().toUpperCase().replace(/ /g, '');

export const STEEL_GRADES = { S235: 235, S275: 275, S355: 355, S420: 420, S460: 460 };

// Holz: Festigkeitsklassen wie SteelProfile und SteelProfileLibrary.TimberMaterialProperties
// fmk Biegefestigkeit (charakteristisch), fmd Bemessungswert Biegung, fc0d Bemessungswert Druck (Stützenfinder),
// E E_0,mean, gamma Raumlast γ_g in kN/m³ (SIA 261), alle N/mm²
export const TIMBER_CLASSES = {
  C16: { fmk: 16, fmd: 9.4, fc0d: 10.0, E: 8000, gamma: 5 },
  C24: { fmk: 24, fmd: 14.1, fc0d: 12.4, E: 11000, gamma: 5 },
  C30: { fmk: 30, fmd: 17.6, fc0d: 14.1, E: 12000, gamma: 5 },
  D30: { fmk: 30, fmd: 17.6, fc0d: 14.1, E: 11000, gamma: 7.5 },
  GL20h: { fmk: 20, fmd: 13.3, fc0d: 13.3, E: 8400, gamma: 5 },
  GL24c: { fmk: 24, fmd: 16.0, fc0d: 14.3, E: 11000, gamma: 5 },
  GL24h: { fmk: 24, fmd: 16.0, fc0d: 16.0, E: 11500, gamma: 5 },
  GL28c: { fmk: 28, fmd: 18.7, fc0d: 16.0, E: 12500, gamma: 5 },
  GL28h: { fmk: 28, fmd: 18.7, fc0d: 18.7, E: 12600, gamma: 5 },
  GL32c: { fmk: 32, fmd: 21.3, fc0d: 16.3, E: 13500, gamma: 5 },
  GL32h: { fmk: 32, fmd: 21.3, fc0d: 21.3, E: 14200, gamma: 5 },
};
const TIMBER_BY_KEY = Object.fromEntries(Object.entries(TIMBER_CLASSES).map(([id, t]) => [normal(id), t]));
export const timberClass = (grade) => TIMBER_BY_KEY[normal(grade)] || null;

export const isSteelGrade = (grade) => /^S(235|275|355|420|460)/.test(normal(grade));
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
    const fmd = t.fmd;
    p.MRdyEl = (p.Wy * fmd * timberBendingFactor(p, 'y')) / 1e6;
    p.MRdzEl = (p.Wz * fmd * timberBendingFactor(p, 'z')) / 1e6;
    list.push(p);
  };
  for (const grade of ['C16', 'C24', 'C30', 'D30']) {
    for (const b of [60, 80, 100, 120, 140, 160, 180, 200, 220, 240]) {
      for (let h = 100; h <= 300; h += 20) if (h >= b) add('Vollholz Rechteck', grade, b, h);
    }
  }
  for (const grade of ['GL20h', 'GL24c', 'GL24h', 'GL28c', 'GL28h', 'GL32c', 'GL32h']) {
    for (const b of [100, 120, 140, 160, 180, 200, 220, 240]) {
      for (let h = 120; h <= 1200; h += 40) add('Brettschichtholz Rechteck', grade, b, h);
    }
  }
  return list;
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
      h: raw.h || 0, b: raw.b || 0, tw: raw.tw || 0, tf: raw.tf || 0, t: raw.t || 0, r: raw.r || 0,
      E: 0, fmk: 0, doc: source.doc || '', table: source.table || '', pages: raw.p || '',
    };
    for (const grade of raw.s && raw.s.length ? raw.s : ['']) list.push({ ...base, grade });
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

export const effectiveProfileCount = (p, requested) => (p.timber || requested < 1 ? 1 : requested);
export const selfWeight = (p) => (p.g > 0 ? (p.g * GRAVITY) / 1000 : 0); // kN/m
export const effectiveArea = (p) => (p.A > 0 ? p.A : p.g > 0 ? (p.g / STEEL_DENSITY) * 1e6 : 0);
export const elasticModulus = (p) => (p.E > 0 ? p.E : p.timber ? (timberClass(p.grade) || { E: 11000 }).E : E_STEEL);
export const momentSafetyFactor = (p) => (p.timber ? 1 : GAMMA_M);
export const materialBendingStrength = (p) => (p.fmk > 0 ? p.fmk : yieldStrength(p.grade));
export const timberUnitWeight = (p) => (p.timber && p.A > 0 ? (selfWeight(p) * 1e6) / p.A : 0); // kN/m³

export function inertia(p, axis) {
  if (axis === 'z') return p.Iz > 0 ? p.Iz : 0;
  return p.Iy > 0 ? p.Iy : p.I > 0 ? p.I : 0;
}

export function elasticSectionModulus(p, axis) {
  if (axis === 'z') return p.Wz > 0 ? p.Wz : 0;
  return p.Wy > 0 ? p.Wy : p.W > 0 ? p.W : 0;
}

// SectionModulusMM3ForAxis: elastisch, nur falls keins vorhanden plastisch; kind 'el' | 'pl' | ''
export function sectionModulus(p, axis) {
  if (axis === 'z') {
    if (p.Wz > 0) return { W: p.Wz, kind: 'el' };
    if (p.Wplz > 0) return { W: p.Wplz, kind: 'pl' };
    return { W: 0, kind: '' };
  }
  if (p.Wy > 0) return { W: p.Wy, kind: 'el' };
  if (p.Wply > 0) return { W: p.Wply, kind: 'pl' };
  if (p.W > 0) return { W: p.W, kind: 'el' };
  if (p.Wpl > 0) return { W: p.Wpl, kind: 'pl' };
  return { W: 0, kind: '' };
}

// Tabellenwert M_Rd der Profildaten (Holz: aus W · f_m,d · k beim Erzeugen)
export function tableMoment(p, axis) {
  if (axis === 'z') {
    if (p.MRdzEl > 0) return { value: p.MRdzEl, kind: 'el' };
    if (p.MRdzPl > 0) return { value: p.MRdzPl, kind: 'pl' };
  } else {
    if (p.MRdyEl > 0) return { value: p.MRdyEl, kind: 'el' };
    if (p.MRdyPl > 0) return { value: p.MRdyPl, kind: 'pl' };
  }
  return { value: 0, kind: '' };
}

// Brettschichtholz: k_h (Biegung um y, h < 600 mm) bzw. k_sys (Biegung um z, Lamellen zu 40 mm)
export function timberBendingFactor(p, axis) {
  if (!p.timber || !String(p.family).trim().toLowerCase().startsWith('brett')) return 1;
  if (axis === 'z') {
    const lamellae = p.h / 40;
    if (lamellae <= 1) return 1;
    return Math.min(1.2, 1 + (0.2 * (lamellae - 1)) / 3);
  }
  if (p.h <= 0 || p.h >= 600) return 1;
  return Math.min(1.1, (600 / p.h) ** 0.1);
}

export function timberBendingFactorKind(p, axis) {
  if (!p.timber || !String(p.family).trim().toLowerCase().startsWith('brett')) return '';
  if (axis === 'z') return 'ksys';
  return p.h > 0 && p.h < 600 ? 'kh' : '';
}

export function timberBaseDesignBendingStrength(p, fallbackGrade = '') {
  if (!p.timber) return 0;
  const t = timberClass(String(p.grade).trim() || fallbackGrade);
  return t ? t.fmd : 0;
}

// DesignBendingStrengthNMM2ForAxis: Holz f_m,d,eff = k · f_m,d, Stahl f_y / γ_M
export function designBendingStrength(p, axis, fallbackGrade = '') {
  const W = sectionModulus(p, axis).W;
  const table = tableMoment(p, axis).value;
  if (table > 0 && W > 0) return (table * 1e6) / W;
  if (p.timber) {
    const fmd = timberBaseDesignBendingStrength(p, fallbackGrade);
    return fmd > 0 ? fmd * timberBendingFactor(p, axis) : 0;
  }
  const fy = yieldStrength(String(p.grade).trim() || fallbackGrade);
  return fy > 0 ? fy / momentSafetyFactor(p) : 0;
}

// MomentResistanceKNMForAxis: M_R = W · f_y / 10⁶ (MRd/MEd-Nachweis: / γ_M), Holz M_Rd aus dem Tabellenwert
export function momentResistance(p, axis, fallbackGrade = '', useDesign = false) {
  const table = tableMoment(p, axis).value;
  if (table > 0) return useDesign ? table : table * momentSafetyFactor(p);
  if (p.timber) {
    const W = sectionModulus(p, axis).W;
    const f = designBendingStrength(p, axis, fallbackGrade);
    return W > 0 && f > 0 ? (W * f) / 1e6 : 0;
  }
  const fy = yieldStrength(String(p.grade).trim() || fallbackGrade);
  const W = sectionModulus(p, axis).W;
  if (!(fy > 0 && W > 0)) return 0;
  const resistance = (W * fy) / 1e6;
  return useDesign ? resistance / momentSafetyFactor(p) : resistance;
}

export function requiredSectionModulusCM3(p, designMoment, fallbackGrade = '') {
  const fy = yieldStrength(String(p.grade).trim() || fallbackGrade);
  if (designMoment <= 0 || fy <= 0) return 0;
  return (Math.abs(designMoment) * 1e6) / fy / 1000;
}

// ---------- Filter (LoadProfiles, Anwendungen, Kategorien) ----------

export const BEAM_PRESETS = [
  { id: 'beam', text: 'Unterzug' },
  { id: 'hollow', text: 'Rohre/Hohlprofile' },
  { id: 'all', text: 'Alle Profile' },
];

// ProfileAllowedForApplicationPreset (ohne „Spundwand“: diese Profile sind in der Web-App nicht enthalten)
export function presetAllows(p, preset) {
  if (preset === 'all') return true;
  const category = String(p.category).trim().toLowerCase();
  if (preset === 'hollow') {
    const family = String(p.family).trim().toUpperCase();
    return category === 'rohr' || category.includes('hohl') || ['ROR', 'RRK', 'RRW'].includes(family) || family.includes('CHS') || family.includes('RHS');
  }
  if (p.timber) return true;
  return category === 'i/h-profil' || category === 'u-profil';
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

// SteelProfileLibrary.LoadProfiles: Kategorie, Familie, Güte (Profile ohne Güte passen zu jeder Stahlgüte), Suchtext
export function matchesFilter(p, { search = '', category = '', family = '', grade = '' } = {}) {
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
export function beamFilterOptions(library, { preset, category, family }) {
  const allowed = library.filter((p) => presetAllows(p, preset));
  const categories = unique(allowed.map((p) => p.category)).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  const families = unique(allowed.filter((p) => !category || p.category === category).map((p) => p.family));
  const grades = unique(allowed.filter((p) => (!category || p.category === category) && (!family || p.family === family) && p.grade).map((p) => p.grade));
  if (!beamFilterContext({ preset, category, family, grade: '' }).onlyTimber) for (const g of ['S235', 'S355', 'S460']) if (!grades.includes(g)) grades.push(g);
  return { categories, families, grades };
}

// Auswahllisten des Stützenfinders
export function columnFilterOptions(library, { category, family }) {
  const allowed = library.filter((p) => columnCategoryAllowed(p.category));
  const categories = unique(allowed.map((p) => p.category)).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  const families = unique(allowed.filter((p) => !category || p.category === category).map((p) => p.family)).sort();
  const grades = unique(allowed.filter((p) => (!category || p.category === category) && (!family || p.family === family) && p.grade).map((p) => p.grade)).sort();
  if (String(category).trim().toLowerCase() !== 'holz') for (const g of ['S235', 'S355', 'S460']) if (!grades.includes(g)) grades.push(g);
  return { categories, families, grades };
}

// ProfileFiltersMayIncludeTimber / ProfileFiltersOnlyTimber / ProfileFiltersMayIncludePerMetreWall
export function beamFilterContext({ preset = 'beam', category = '', family = '', grade = '' }) {
  const steel = isSteelGrade(grade);
  const timber = isTimberGrade(grade);
  const cat = String(category).trim().toLowerCase();
  const fam = String(family).trim().toLowerCase();
  const famTimber = fam.includes('holz') || fam.includes('brettschicht');
  let mayIncludeTimber;
  if (steel || preset === 'hollow') mayIncludeTimber = false;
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
export function columnFilterContext({ category = '', family = '', grade = '' }) {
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

// CompareProfilesForFitting: ohne Masse zuletzt, dann leichteste zuerst, Familie, Name, Güte
function compareForFitting(a, b) {
  const ma = a.g <= 0 ? 1 : 0;
  const mb = b.g <= 0 ? 1 : 0;
  if (ma !== mb) return ma - mb;
  if (a.g !== b.g) return a.g < b.g ? -1 : 1;
  const text = (x, y) => {
    const l = String(x).trim().toLowerCase();
    const r = String(y).trim().toLowerCase();
    return l < r ? -1 : l > r ? 1 : 0;
  };
  return text(a.family, b.family) || text(a.name, b.name) || text(a.grade, b.grade);
}

const stableSort = (items, compare) => items.map((item, i) => [item, i]).sort((x, y) => compare(x[0], y[0]) || x[1] - y[1]).map((x) => x[0]);

// ---------- Trägernachweis ----------

// DesignMomentKNMForProfile: MRd/MEd: M_Ed = |M| · γ_F, MR/Md: M_d = |M| · γ_F · 1.05
export function designMoment(maxMoment, useDesignResistance, loadFactor = LOAD_FACTOR) {
  return useDesignResistance ? Math.abs(maxMoment) * loadFactor : Math.abs(maxMoment) * loadFactor * MOMENT_FACTOR;
}

// Nachweis eines Profils wie ProfileDetailHTML. maxMoment: |M_max| bzw. M_max,p (mit dem Eigengewicht des Profils).
// designMode: Haken „MRd/MEd“ (Holz rechnet immer mit Bemessungswerten), count: 1 oder 2 („2x Profil“).
export function beamCheck({ profile: p, axis = 'y', count = 1, gradeFilter = '', designMode = false, maxMoment = 0, loadFactor = LOAD_FACTOR, reanalyzed = false }) {
  const resistanceGrade = gradeFilter || 'S355';
  const grade = String(p.grade).trim() || resistanceGrade;
  const n = effectiveProfileCount(p, count);
  const useMRd = p.timber || designMode;
  const resistance = momentResistance(p, axis, resistanceGrade, useMRd);
  const checkResistance = resistance * n;
  const requiredMoment = designMoment(maxMoment, useMRd, loadFactor);
  const hasCheck = maxMoment > EPS && requiredMoment > EPS && checkResistance > EPS;
  const eta = hasCheck ? requiredMoment / checkResistance : 0;
  const { W, kind } = sectionModulus(p, axis);
  let fy = materialBendingStrength(p);
  if (fy <= 0) fy = yieldStrength(grade);
  const strength = designBendingStrength(p, axis, resistanceGrade);
  // RequiredSectionMomentKNMFor: im MRd/MEd-Nachweis M_Ed · γ_M, dann durch f_y
  let wReq = requiredSectionModulusCM3(p, designMode ? requiredMoment * MOMENT_FACTOR : requiredMoment, resistanceGrade);
  if (p.timber && requiredMoment > 0 && fy > 0) wReq = (requiredMoment * 1e6) / Math.max(strength, 1e-6) / 1000;
  const table = tableMoment(p, axis);
  return {
    profile: p, axis, n, useMRd, grade, gradeText: String(p.grade).trim() ? p.grade : `${grade}*`,
    resistance, checkResistance, maxMoment, reanalyzed, requiredMoment, hasCheck, eta, ok: hasCheck && eta <= 1,
    W, wKind: kind, fy, designStrength: strength, safety: momentSafetyFactor(p), tableResistance: p.timber ? 0 : table.value,
    timberBase: p.timber ? timberBaseDesignBendingStrength(p, resistanceGrade) : 0,
    kFactor: timberBendingFactor(p, axis), kKind: timberBendingFactorKind(p, axis),
    unitWeight: timberUnitWeight(p), gk: selfWeight(p) * n, wReq, wReq1: wReq / n,
    I: inertia(p, axis) * n, A: effectiveArea(p) * n, E: elasticModulus(p),
  };
}

// Profilliste der Profilbibliothek (RefreshProfileList, WriteProfileListRow, Sortierung):
// filter { preset, category, family, grade, search }, baseMoment |M_max| ohne Profil-Eigengewicht,
// momentFor(profile, n) → { moment, reanalyzed } mit dem Eigengewicht des Profils (nur mit Haken „Eigengewicht“).
// Liefert alle Zeilen in der Reihenfolge der Liste und ob die Liste auf 200 Profile begrenzt ist.
export function beamCandidates({ library, filter, axis = 'y', double = false, selfWeight: withSelfWeight = false, designMode = false, onlyFit = true, baseMoment = 0, momentFor = null, loadFactor = LOAD_FACTOR }) {
  const context = beamFilterContext(filter);
  const multiplier = context.onlyTimber ? 1 : double ? 2 : 1;
  const resistanceGrade = filter.grade || 'S355';
  const requiredMoment = designMoment(baseMoment, designMode, loadFactor); // RequiredMomentKNM
  const useSelfWeight = withSelfWeight && typeof momentFor === 'function';
  let libraryRequired = multiplier > 1 ? requiredMoment / multiplier : requiredMoment;
  let libraryDesign = designMode;
  let libraryFitting = onlyFit && !useSelfWeight && !context.mayIncludeTimber;
  if (onlyFit && !useSelfWeight && context.onlyTimber) {
    libraryFitting = true;
    libraryDesign = true;
    libraryRequired = (Math.abs(baseMoment) * loadFactor) / multiplier;
  }
  if (multiplier > 1 && context.mayIncludeWall) libraryFitting = false;

  let scan = library.filter((p) => matchesFilter(p, filter));
  const matched = scan.filter((p) => presetAllows(p, filter.preset)).length; // Profile der Filter, ob passend oder nicht
  if (libraryFitting && libraryRequired > 0) {
    scan = scan.filter((p) => {
      const r = momentResistance(p, axis, resistanceGrade, libraryDesign);
      return r > 0 && libraryRequired / r <= 1;
    });
    scan = stableSort(scan, compareForFitting);
  }
  scan = scan.filter((p) => presetAllows(p, filter.preset));
  const total = scan.length;
  const limited = libraryFitting && scan.length > RESULT_LIMIT;
  if (limited) scan = scan.slice(0, RESULT_LIMIT);

  const rows = scan.map((p, index) => {
    const n = effectiveProfileCount(p, multiplier);
    let maxMoment = baseMoment;
    let reanalyzed = false;
    if (useSelfWeight) {
      const m = momentFor(p, n);
      if (m && Number.isFinite(m.moment)) {
        maxMoment = m.moment;
        reanalyzed = !!m.reanalyzed;
      }
    }
    const check = beamCheck({ profile: p, axis, count: multiplier, gradeFilter: filter.grade, designMode, maxMoment, loadFactor, reanalyzed });
    // WriteProfileListRow: geforderte Grösse der Zeile (Holz immer als M_Ed)
    let required = requiredMoment;
    if (p.timber) required = designMoment(baseMoment, true, loadFactor);
    if (useSelfWeight) required = check.requiredMoment;
    const utilization = required > 0 && check.checkResistance > 0 ? required / check.checkResistance : 0;
    const fits = required > 0 ? check.checkResistance > 0 && utilization <= 1 : null;
    const label = `${n > 1 ? `${n}x ` : ''}${p.name}`;
    return { ...check, index, required, utilization, fits, label };
  });
  // Sortierung wie DefaultProfileListSortColumn: mit Moment und „nur passende“ absteigend nach η, sonst nach Name
  const sortByEta = requiredMoment > 0 && onlyFit;
  const visible = onlyFit ? rows.filter((r) => r.fits !== false) : rows.slice();
  const sorted = sortByEta
    ? stableSort(visible, (a, b) => b.utilization - a.utilization)
    : stableSort(visible, (a, b) => naturalCompare(a.label, b.label));
  return { rows: sorted, all: rows, matched, total, limited, multiplier, requiredMoment, context, resistanceGrade, sortByEta };
}

// ---------- Stützennachweis ----------

// Eulerfälle des Stützenfinders: Knicklänge L_cr = k · L
export const EULER_CASES = [
  { id: 1, k: 2, name: 'Fall 1: eingespannt-frei', text: 'Fall 1: eingespannt-frei. Die Stütze ist unten eingespannt und oben frei; deshalb wird mit k = 2 gerechnet.' },
  { id: 2, k: 1, name: 'Fall 2: gelenk-gelenk', text: 'Fall 2: gelenk-gelenk. Beide Enden sind gelenkig gehalten; deshalb wird mit k = 1 gerechnet.' },
  { id: 3, k: 0.7, name: 'Fall 3: eingespannt-gelenk', text: 'Fall 3: eingespannt-gelenkig. Ein Ende ist eingespannt, das andere ist seitlich gehalten und gelenkig gelagert; deshalb wird mit k = 0.7 gerechnet.' },
  { id: 4, k: 0.5, name: 'Fall 4: eingespannt-eingespannt', text: 'Fall 4: eingespannt-eingespannt. Beide Enden sind gegen Verdrehung und seitliche Verschiebung gehalten; deshalb wird mit k = 0.5 gerechnet.' },
];

// Witterung (η_w) für Holzstützen
export const EXPOSURES = [
  { id: 0, factor: 1.0, label: 'geschützt (1.00)', text: 'geschützt / Feuchteklasse 1' },
  { id: 1, factor: 0.8, label: 'teilw. geschützt (0.80)', text: 'teilweise geschützt / Feuchteklasse 2' },
  { id: 2, factor: 0.6, label: 'direkt/feucht (0.60)', text: 'direkt bewittert oder feucht / Feuchteklasse 3' },
];

export const CURVE_ALPHA = { a0: 0.13, a: 0.21, b: 0.34, c: 0.49, d: 0.76 };

function rolledICurve(p, axis, deepByDefault) {
  let deep = deepByDefault;
  if (p.h > 0 && p.b > 0) deep = p.h / p.b > 1.2;
  const tf = p.tf || 0;
  if (tf > 100) return 'd';
  if (deep && tf <= 40) return axis === 'z' ? 'b' : 'a';
  return axis === 'z' ? 'c' : 'b';
}

// SteelBucklingCurveName: Knicklinie nach Familie (SIA 263 Tabelle 12, wie die C4-Tabellen)
export function bucklingCurve(p, axis) {
  const family = String(p.family).trim().toUpperCase();
  if (family === 'RRW' || family === 'ROR' || family.includes('CHS')) return 'a';
  if (family === 'RRK' || family.includes('RHS')) return 'c';
  if (family === 'IPE' || family === 'IPEA') return rolledICurve(p, axis, true);
  if (family === 'HEA' || family === 'HEB' || family === 'HEM') return rolledICurve(p, axis, false);
  if (family === 'UPE' || family === 'UPN' || family === 'UNP') return 'c';
  if (family.indexOf('L') === 0) return 'c';
  return 'b';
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

// TimberCompressionDesignStrength ohne η_w (unbekannte Klasse: 12.4 N/mm² wie C24)
export function timberCompressionStrength(grade) {
  const t = timberClass(grade);
  return t ? t.fc0d : 12.4;
}
export const timberReferenceSlenderness = (p) => (normal(p.grade).startsWith('GL') ? 60 : 57);
export const timberBetaC = (p) => (String(p.family).trim().toUpperCase().includes('BRETTSCHICHT') ? 0.1 : 0.2);

// SteelYieldStrength des Stützenfinders: Güte des Profils, sonst der Filter, sonst S355
export function columnYieldStrength(p, gradeFilter = '') {
  let grade = normal(gradeFilter);
  if (String(p.grade).trim()) grade = normal(p.grade);
  if (!grade) grade = 'S355';
  for (const [name, fy] of Object.entries(STEEL_GRADES)) if (grade.startsWith(name)) return fy;
  return 355;
}

// CanonicalProfileName (Schlüssel der C4-Tabelle)
export function canonicalName(p) {
  let name = String(p.name).trim().toUpperCase().replace(/ /g, ' ').replace(/ {2,}/g, ' ');
  if (String(p.category).trim() === 'U-Profil' && name.startsWith('UNP ')) name = `UPN ${name.slice(4).trim()}`;
  return name;
}

export function c4Grade(p, fallbackGrade = '') {
  let grade = normal(p.grade);
  if (!grade) grade = normal(fallbackGrade);
  if (!grade) grade = 'S355';
  return grade;
}

// LookupC4BucklingResistanceKN: status 'found' | 'notCovered' | 'outOfRange' | 'invalid' | 'notApplicable' | 'unavailable'.
// Längen in mm (Raster m · 1000, gerundet), lineare Interpolation zwischen den benachbarten Tabellenlängen.
export function c4Lookup(c4, p, axis, lcrMM, fallbackGrade = '') {
  const out = { status: 'invalid', resistance: 0, tableLength: 0, lower: null, upper: null, interpolated: false };
  if (!p || !Number.isFinite(lcrMM) || lcrMM <= 0) return out;
  if (p.timber) return { ...out, status: 'notApplicable' };
  if (axis !== 'y' && axis !== 'z') return out;
  if (!c4 || !c4.TABLE || !c4.GRIDS) return { ...out, status: 'unavailable' };
  const entry = c4.TABLE[`${canonicalName(p)}|${c4Grade(p, fallbackGrade)}|${axis}`];
  if (!entry) return { ...out, status: 'notCovered' };
  const lengths = c4.GRIDS[entry[0]].map((m) => Math.round(m * 1000));
  const values = entry.slice(1);
  let chosen = -1;
  for (let k = 0; k < lengths.length; k++) {
    if (lcrMM <= lengths[k] + 0.001) { chosen = k; break; }
  }
  if (chosen < 0) return { ...out, status: 'outOfRange' };
  let resistance = values[chosen];
  if (!(resistance > 0)) return { ...out, status: 'unavailable' };
  const result = { status: 'found', resistance, tableLength: lengths[chosen], lower: null, upper: { L: lengths[chosen], N: values[chosen] }, interpolated: false };
  if (chosen > 0 && lcrMM < lengths[chosen] - 0.001) {
    const L0 = lengths[chosen - 1];
    const N0 = values[chosen - 1];
    if (N0 > 0 && lengths[chosen] > L0 && lcrMM >= L0) {
      const fraction = Math.max(0, Math.min(1, (lcrMM - L0) / (lengths[chosen] - L0)));
      resistance = N0 + (resistance - N0) * fraction;
      Object.assign(result, { resistance, tableLength: lcrMM, lower: { L: L0, N: N0 }, interpolated: true });
    }
  }
  return result;
}

// TryAxisBuckling: Knickwiderstand um eine Achse. gradeFilter: Güte des Filters (C4 und f_y), exposure: η_w
export function axisBuckling(p, axis, lcrMM, { gradeFilter = '', exposureFactor = 1, c4 = null } = {}) {
  const out = { axis, ok: false, c4Status: 'notApplicable' };
  if (!p || !Number.isFinite(lcrMM)) return out;
  const A = effectiveArea(p);
  const I = inertia(p, axis);
  if (!(A > 0) || !(I > 0) || !(lcrMM > 0)) return out;
  const E = elasticModulus(p);
  if (!(E > 0)) return out;
  const ncr = (Math.PI * Math.PI * E * I) / (lcrMM * lcrMM) / 1000;
  if (!(ncr > 0) || !Number.isFinite(ncr)) return out;
  const radius = Math.sqrt(I / A);
  const slenderness = lcrMM / radius;
  Object.assign(out, { A, I, E, ncr, radius, slenderness });
  if (p.timber) {
    const lambda0 = timberReferenceSlenderness(p);
    const lambdaRel = slenderness / lambda0;
    const betaC = timberBetaC(p);
    const reduction = timberReduction(lambdaRel, betaC);
    const fc0dBase = timberCompressionStrength(p.grade);
    const fc0d = fc0dBase * exposureFactor;
    const k = 0.5 * (1 + betaC * (lambdaRel - 0.3) + lambdaRel * lambdaRel);
    const nrd = (reduction * fc0d * A) / 1000;
    Object.assign(out, { lambda0, lambdaRel, betaC, k, reduction, fc0dBase, fc0d, exposureFactor, nrd, strength: fc0d });
  } else {
    const fy = columnYieldStrength(p, gradeFilter);
    const lambdaRel = Math.sqrt((A * fy) / (ncr * 1000));
    if (!Number.isFinite(lambdaRel)) return out;
    const curve = bucklingCurve(p, axis);
    const alpha = CURVE_ALPHA[curve];
    const phi = 0.5 * (1 + alpha * (lambdaRel - 0.2) + lambdaRel * lambdaRel);
    const reduction = steelReduction(lambdaRel, alpha);
    const gammaM = momentSafetyFactor(p);
    const formulaNrd = (reduction * A * fy) / gammaM / 1000;
    if (!Number.isFinite(formulaNrd)) return out;
    const table = c4Lookup(c4, p, axis, lcrMM, gradeFilter);
    out.c4Status = table.status;
    Object.assign(out, { fy, strength: fy, curve, alpha, phi, lambdaRel, reduction, gammaM, formulaNrd, c4: table, nrd: formulaNrd, fromTable: false });
    if (table.status === 'found') {
      if (table.resistance < formulaNrd) {
        out.nrd = table.resistance;
        out.fromTable = true;
      }
    } else if (table.status !== 'notCovered') {
      return out; // ausserhalb der Tabelle oder nicht verfügbar: Profil fällt aus der Liste
    }
  }
  out.ok = Number.isFinite(out.nrd) && Number.isFinite(out.reduction) && out.nrd > 0 && out.reduction > 0;
  return out;
}

const DROPPING = ['unavailable', 'outOfRange', 'invalid'];

// TryCalculateProfile: beide Achsen, massgebend die kleinere (bei Gleichstand y). null = Profil fällt aus der Liste.
export function columnCheck(p, NEd, lcrMM, options = {}) {
  if (!p || !(NEd > 0) || !(lcrMM > 0)) return null;
  const y = axisBuckling(p, 'y', lcrMM, options);
  if (DROPPING.includes(y.c4Status)) return { dropped: y.c4Status, y };
  const z = axisBuckling(p, 'z', lcrMM, options);
  if (DROPPING.includes(z.c4Status)) return { dropped: z.c4Status, y, z };
  if (!y.ok && !z.ok) return null;
  const gov = z.ok && (!y.ok || z.nrd < y.nrd) ? z : y;
  if (!(gov.nrd > 0)) return null;
  const eta = NEd / gov.nrd;
  return { profile: p, NEd, lcrMM, y, z, gov, axis: gov.axis, nrd: gov.nrd, ncr: gov.ncr, lambdaRel: gov.lambdaRel, reduction: gov.reduction, eta, ok: eta <= 1 };
}

// CandidateSortsBefore: passende zuerst (absteigend nach η), dann nicht passende (aufsteigend), Gleichstand: kleineres A
export function candidateSortsBefore(candidateArea, candidateEta, listedArea, listedEta) {
  const candidateAllowed = candidateEta <= 1;
  const listedAllowed = listedEta <= 1;
  if (candidateAllowed && !listedAllowed) return true;
  if (listedAllowed && !candidateAllowed) return false;
  if (candidateAllowed) {
    if (candidateEta > listedEta + 1e-6) return true;
  } else if (candidateEta < listedEta - 1e-6) return true;
  if (Math.abs(candidateEta - listedEta) < 1e-6) {
    if (candidateArea > 0 && (listedArea <= 0 || candidateArea < listedArea)) return true;
  }
  return false;
}

// Kandidatenliste des Stützenfinders (RefreshCandidates, AppendCandidateScan, AddCandidate)
export function columnCandidates({ library, filter, NEd, lcrMM, exposureFactor = 1, c4 = null, onlyFit = true }) {
  const options = { gradeFilter: filter.grade || '', exposureFactor, c4 };
  const rows = [];
  let outOfRange = 0;
  let scanned = 0;
  for (const p of library) {
    if (!matchesFilter(p, filter) || !columnCategoryAllowed(p.category)) continue;
    scanned++;
    const result = columnCheck(p, NEd, lcrMM, options);
    if (!result || result.dropped) {
      if (result && result.dropped === 'outOfRange') outOfRange++;
      continue;
    }
    if (onlyFit && result.eta > 1) continue;
    const area = effectiveArea(p);
    let at = rows.length;
    for (let i = 0; i < rows.length; i++) {
      if (candidateSortsBefore(area, result.eta, effectiveArea(rows[i].profile), rows[i].eta)) { at = i; break; }
    }
    rows.splice(at, 0, result);
  }
  return { rows, outOfRange, scanned };
}
