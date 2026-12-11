// Schaler – Grabenspriessung: Erddruck nach Lehmann, Wand (Kanaldielen, Spundwand oder Rühlwandträger),
// Longarinen, Spriesse, Grundbruch nach Skempton (ohne DOM).
//
// Rechenweg wie in der Unterrichtsunterlage (Erddruck nach Lehmann, vom Autor der App freigegeben):
//   1. Erddruck    K_ah = tan²(45° − φ/2) (oder K_ah direkt), umgelagert zu einem Rechteck über die Grabentiefe h:
//                  e_ah = (0.65 · γ · h + 1.3 · p) · K_ah – beide Anteile sind das 1.3-fache der klassischen
//                  Resultierenden (0.5 · γ · h² · K_ah bzw. p · h · K_ah), gleichmässig über h verteilt.
//   2. Wand        Durchlaufträger über die Lagen der Longarinen (Lagen ab Gelände, auch darüber am Wandkopf), Last
//                  e_ah · b_w ab Gelände bis zur Sohle (b_w = 1 m bei Dielen und Spundwand, Trägerabstand bei der
//                  Rühlwand). Fuss an der Sohle frei (Kragarm, wie im Kurs bei den Dielen), gelenkig gestützt oder
//                  eingespannt (Rühlwandträger). Lagerkräfte R je m Wand bzw. je Träger.
//   3. Bemessung   M_d = γ_F · M, W_erf = γ_M · M_d / f_y (elastisch), Nachweis W_erf ≤ W des gewählten Profils.
//   4. Longarine   je Lage ein Durchlaufträger über die Spriesse (n Felder à a, Kragarme c_l, c_r), Last = Lagerkraft
//                  der Wand: bei Dielen als Streckenlast q = R, bei der Rühlwand als Einzellasten F = R je Träger im
//                  Trägerabstand (erster Träger am linken Ende der Longarine).
//   5. Spriess     N = grösste Lagerkraft der Longarine / cos α (α: Neigung des Spriesses), N_d = γ_F · N,
//                  Knicken nach SIA 263 (web/shared/steel-buckling.js) mit l_K (leer: lichte Grabenbreite / cos α).
//   6. Grundbruch  (wahlweise, weiche bindige Böden) F = N_c · c / (γ · t + p − q) mit t = h, N_c nach Skempton
//                  für den langen Graben N_c = 5 · (1 + 0.2 · t/b) ≤ 7.5 (b = Grabenbreite) oder eingegeben.
import { solveBeam } from './beam.js';
import { profileRecord, rolledNames, STEEL_GRADES } from '../shared/steel-sections.js';
import { bucklingResistance } from '../shared/steel-buckling.js';
import { WALL_PROFILES, ROR_NAMES } from './trench-profiles.js';

export const LEHMANN = { soil: 0.65, load: 1.3 };
// Spundwandstahl (EN 10248-1): Streckgrenze = Zahl im Namen; dazu die Baustahlsorten
export const WALL_GRADES = { S235: 235, S240GP: 240, S270GP: 270, S275: 275, S320GP: 320, S355: 355, S355GP: 355, S390GP: 390, S430GP: 430 };
export const POST_FAMILIES = ['HEB', 'HEA', 'HEM', 'IPE'];
export const WALER_FAMILIES = ['HEB', 'HEA', 'HEM', 'IPE', 'UPN', 'UPE'];
export const STRUT_FAMILIES = ['ROR', 'HEB', 'HEA', 'HEM'];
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
const EPS = 1e-9;
const RAD = Math.PI / 180;

export function defaultTrench() {
  return {
    wall: 'sheet', // 'sheet' Kanaldielen oder Spundwand, 'soldier' Rühlwand
    h: 4.2, // Grabentiefe ab Gelände [m]
    top: 0.1, // Überstand der Wand über Gelände [m]
    width: 1.8, // lichte Grabenbreite [m] = Länge der Spriesse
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
  if (!['sheet', 'soldier'].includes(t.wall)) t.wall = 'sheet';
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
  fix(t.strut, STRUT_FAMILIES, 'rolled', d.strut);
  if (!WALL_GRADES[t.sheet.grade]) t.sheet.grade = 'S355';
  if (!STEEL_GRADES[t.grade]) t.grade = 'S355';
  if (!['skempton', 'input'].includes(t.heave.ncMode)) t.heave.ncMode = 'skempton';
  if (typeof t.strut.lk !== 'number' || !Number.isFinite(t.strut.lk)) t.strut.lk = null;
  return t;
}

// Eingaben prüfen: need(ok, path, de, en) wie in model.js
export function validateTrench(t, need) {
  const pos = (v) => Number.isFinite(v) && v > 0;
  const nonneg = (v) => Number.isFinite(v) && v >= 0;
  const upTo = (v, max) => Number.isFinite(v) && v <= max;
  need(pos(t.h) && upTo(t.h, 30), 'trench.h', 'Grabentiefe über 0 bis 30 m eingeben', 'Enter a trench depth above 0 up to 30 m');
  need(nonneg(t.top) && upTo(t.top, 5), 'trench.top', 'Überstand über Gelände 0 bis 5 m eingeben', 'Enter a projection above ground from 0 to 5 m');
  need(pos(t.width) && upTo(t.width, 30), 'trench.width', 'Grabenbreite über 0 bis 30 m eingeben', 'Enter a trench width above 0 up to 30 m');
  need(pos(t.gamma), 'trench.gamma', 'Wichte des Bodens > 0 eingeben', 'Enter a soil unit weight > 0');
  if (t.kMode === 'phi') need(Number.isFinite(t.phi) && t.phi > 0 && t.phi < 60, 'trench.phi', 'Reibungswinkel zwischen 0° und 60° eingeben', 'Enter a friction angle between 0° and 60°');
  else need(Number.isFinite(t.kah) && t.kah > 0 && t.kah <= 1, 'trench.kah', 'Erddruckbeiwert zwischen 0 und 1 eingeben', 'Enter an earth pressure coefficient between 0 and 1');
  need(nonneg(t.p), 'trench.p', 'Auflast ≥ 0 eingeben', 'Enter a surcharge ≥ 0');
  need(t.levels.length >= 1, 'trench.levels', 'Mindestens eine Lage eingeben', 'Enter at least one level');
  if (t.foot === 'free') need(t.levels.length >= 2, 'trench.levels', 'Fuss frei: mindestens zwei Lagen eingeben (oder den Fuss an der Sohle stützen)', 'Free toe: enter at least two levels (or support the toe at the base)');
  t.levels.forEach((z, i) => {
    const path = `trench.levels.${i}`;
    if (!Number.isFinite(z)) {
      need(false, path, 'Höhe der Lage eingeben', 'Enter the level depth');
      return;
    }
    if (Number.isFinite(t.top) && Number.isFinite(t.h)) {
      need(z >= -t.top - 1e-9, path, t.top > 0 ? `Lage über dem Wandkopf: höchstens ${t.top} m über Gelände (−${t.top} m)` : 'Lage über dem Wandkopf: Tiefe ab Gelände ≥ 0 eingeben', t.top > 0 ? `Level above the top of the wall: at most ${t.top} m above ground (−${t.top} m)` : 'Level above the top of the wall: enter a depth below ground ≥ 0');
      need(t.foot === 'free' ? z <= t.h + 1e-9 : z < t.h - 0.01, path, t.foot === 'free' ? `Lage unter der Sohle: höchstens h = ${t.h} m` : `Lage an oder unter der Sohle: der Fuss ist dort schon gestützt (höchstens ${t.h} m)`, t.foot === 'free' ? `Level below the base: at most h = ${t.h} m` : `Level at or below the base: the toe is already supported there (less than ${t.h} m)`);
    }
    if (t.levels.some((y, j) => j !== i && Number.isFinite(y) && Math.abs(y - z) < 0.01)) need(false, path, 'Zwei Lagen auf gleicher Höhe', 'Two levels at the same depth');
  });
  if (t.wall === 'sheet') need(!!wallValues(t.sheet.profile), 'trench.sheet.profile', 'Wandprofil wählen', 'Choose a wall section');
  else {
    need(!!profileRecord(t.post.profile), 'trench.post.profile', 'Träger wählen', 'Choose a soldier pile');
    need(Number.isFinite(t.post.spacing) && t.post.spacing >= 0.5 && t.post.spacing <= 10, 'trench.post.spacing', 'Trägerabstand 0.5 bis 10 m eingeben', 'Enter a soldier pile spacing from 0.5 to 10 m');
  }
  const w = t.waler;
  need(pos(w.a) && upTo(w.a, 10), 'trench.waler.a', 'Spriessabstand über 0 bis 10 m eingeben', 'Enter a strut spacing above 0 up to 10 m');
  need(Number.isInteger(w.n) && w.n >= 1 && w.n <= 20, 'trench.waler.n', 'Anzahl Felder 1 bis 20 eingeben', 'Enter 1 to 20 spans');
  need(nonneg(w.cL) && upTo(w.cL, 5), 'trench.waler.cL', 'Kragarm 0 bis 5 m eingeben', 'Enter a cantilever from 0 to 5 m');
  need(nonneg(w.cR) && upTo(w.cR, 5), 'trench.waler.cR', 'Kragarm 0 bis 5 m eingeben', 'Enter a cantilever from 0 to 5 m');
  if (t.wall === 'soldier' && pos(t.post.spacing) && pos(w.a) && nonneg(w.cL) && nonneg(w.cR) && Number.isInteger(w.n)) {
    const posts = (w.cL + w.n * w.a + w.cR) / t.post.spacing;
    need(posts <= 100, 'trench.post.spacing', 'Höchstens 100 Träger an einer Longarine: Trägerabstand grösser oder weniger Felder', 'At most 100 soldier piles on one waler: larger spacing or fewer spans');
  }
  need(!!profileRecord(w.profile), 'trench.waler.profile', 'Profil der Longarine wählen', 'Choose a waler section');
  need(Number.isInteger(w.count) && w.count >= 1 && w.count <= 4, 'trench.waler.count', 'Anzahl Profile 1 bis 4 eingeben', 'Enter 1 to 4 sections');
  need(!!profileRecord(t.strut.profile), 'trench.strut.profile', 'Profil des Spriesses wählen', 'Choose a strut section');
  need(Number.isFinite(t.strut.alpha) && t.strut.alpha >= 0 && t.strut.alpha < 60, 'trench.strut.alpha', 'Neigung des Spriesses 0° bis 60° eingeben', 'Enter a strut inclination from 0° to 60°');
  if (t.strut.lk !== null) need(pos(t.strut.lk), 'trench.strut.lk', 'Knicklänge > 0 eingeben (leer = b / cos α)', 'Enter a buckling length > 0 (empty = b / cos α)');
  need(Number.isFinite(t.gammaF) && t.gammaF >= 1, 'trench.gammaF', 'Lastbeiwert ≥ 1 eingeben', 'Enter a load factor ≥ 1');
  need(Number.isFinite(t.gammaM) && t.gammaM >= 1, 'trench.gammaM', 'Widerstandsbeiwert ≥ 1 eingeben', 'Enter a resistance factor ≥ 1');
  const hv = t.heave;
  if (hv.on) {
    need(pos(hv.c), 'trench.heave.c', 'Scherfestigkeit c > 0 eingeben', 'Enter a shear strength c > 0');
    need(nonneg(hv.q), 'trench.heave.q', 'Last auf der Sohle ≥ 0 eingeben', 'Enter a load on the base ≥ 0');
    need(pos(hv.Freq), 'trench.heave.Freq', 'Geforderte Sicherheit > 0 eingeben', 'Enter a required safety factor > 0');
    if (hv.ncMode === 'input') need(pos(hv.nc), 'trench.heave.nc', 'Tragfähigkeitsbeiwert N_c > 0 eingeben', 'Enter a bearing capacity factor N_c > 0');
  }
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

const levelName = (i) => String.fromCharCode(65 + i); // A, B, C … von oben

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

// Druckwiderstand des Spriesses (mit oder ohne Knicken)
export function strutResistance(name, { grade, Lk, gammaM, buckling }) {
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

export function computeTrench(t) {
  const Kah = t.kMode === 'phi' ? kahOf(t.phi) : t.kah;
  const { e1, e2, eah } = lehmann({ gamma: t.gamma, h: t.h, p: t.p, Kah });
  const soldier = t.wall === 'soldier';
  const bw = soldier ? t.post.spacing : 1;
  const q = eah * bw;
  const warnings = [];

  // ---- Wand: Durchlaufträger von oben (s = 0 am Wandkopf), Gelände bei s = top, Sohle bei s = top + h ----
  const L = t.top + t.h;
  const levels = [...t.levels].sort((a, b) => a - b).map((z, i) => ({ name: levelName(i), z, s: t.top + z }));
  const supports = levels.map((x) => x.s);
  if (t.foot === 'pinned') supports.push(L);
  const load = t.top > EPS ? [{ s: 0, q: 0 }, { s: t.top, q: 0 }, { s: t.top, q }, { s: L, q }] : [{ s: 0, q }, { s: L, q }];
  const sol = solveBeam({ length: L, supports, load, fixedEnd: t.foot === 'fixed' });
  if (!sol.ok) return { ok: false, error: sol.error };
  const reactionAt = (s) => sol.reactions.find((r) => Math.abs(r.s - s) < 1e-6).R;
  levels.forEach((x) => { x.R = reactionAt(x.s); });
  const foot = t.foot === 'free' ? null : { R: reactionAt(L), M: t.foot === 'fixed' ? sol.at(L, 'left').M : 0 };
  const Mwall = Math.max(sol.Mmax.value, -sol.Mmin.value);
  const Mat = sol.Mmax.value >= -sol.Mmin.value ? sol.Mmax.s : sol.Mmin.s;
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
  Object.assign(wall, { L, supports, load, sol, levels, foot, Mat, Vmax: sol.Vmax.value, q, bw });

  // ---- Longarinen je Lage und Spriesse ----
  const w = t.waler;
  const Lw = w.cL + w.n * w.a + w.cR;
  const wSupports = Array.from({ length: w.n + 1 }, (_, j) => w.cL + j * w.a);
  // Rühlwand: Die Träger stehen im Abstand b_T, ihre Lage zu den Spriessen ist offen. Gerechnet wird die
  // ungünstigste: Versatz δ des ersten Trägers vom linken Ende in 48 Schritten über b_T, getrennt für M und für R
  // (je Lage sind alle Lasten gleich gross, der massgebende Versatz ist darum für alle Lagen derselbe)
  const postsAt = (d) => {
    const out = [];
    for (let x = d; x <= Lw + 1e-9; x += t.post.spacing) out.push(Math.min(x, Lw));
    return out;
  };
  let posts = [];
  let offsetM = 0;
  let offsetR = 0;
  if (soldier) {
    let bestM = -1;
    let bestR = -1;
    const steps = 48;
    for (let k = 0; k < steps; k++) {
      const d = (k * t.post.spacing) / steps;
      const ps = postsAt(d);
      if (!ps.length) continue;
      const u1 = solveBeam({ length: Lw, supports: wSupports, load: [], points: ps.map((s) => ({ s, P: 1 })) });
      if (!u1.ok) continue;
      const m1 = Math.max(u1.Mmax.value, -u1.Mmin.value);
      const r1 = Math.max(...u1.reactions.map((r) => Math.abs(r.R)));
      if (m1 > bestM + 1e-9) { bestM = m1; offsetM = d; }
      if (r1 > bestR + 1e-9) { bestR = r1; offsetR = d; }
    }
    posts = postsAt(offsetM);
  }
  const wRec = profileRecord(w.profile);
  const fy = STEEL_GRADES[t.grade];
  const cosA = Math.cos(t.strut.alpha * RAD);
  const Lk = t.strut.lk !== null ? t.strut.lk : t.width / cosA;
  const strutRes = strutResistance(t.strut.profile, { grade: t.grade, Lk, gammaM: t.gammaM, buckling: t.strut.buckling });
  for (const lv of levels) {
    const R = lv.R;
    const ws = soldier
      ? solveBeam({ length: Lw, supports: wSupports, load: [], points: posts.map((s) => ({ s, P: R })) })
      : solveBeam({ length: Lw, supports: wSupports, load: [{ s: 0, q: R }, { s: Lw, q: R }] });
    const M = Math.max(ws.Mmax.value, -ws.Mmin.value);
    const wsR = soldier && Math.abs(offsetR - offsetM) > 1e-9 ? solveBeam({ length: Lw, supports: wSupports, load: [], points: postsAt(offsetR).map((s) => ({ s, P: R })) }) : ws;
    const Rmax = wsR.reactions.reduce((m, r) => (Math.abs(r.R) > Math.abs(m.R) ? r : m), wsR.reactions[0]);
    lv.waler = { sol: ws, M, Rmax: Rmax.R, RmaxAt: Rmax.s, ...bending(M, t.gammaF, t.gammaM, fy, w.count * wRec.Wy) };
    const N = Rmax.R / cosA;
    const Nd = t.gammaF * N;
    lv.strut = { N, Nd, NRd: strutRes.NRd, eta: Nd > 0 ? (Number.isFinite(strutRes.NRd) && strutRes.NRd > 0 ? Nd / strutRes.NRd : Infinity) : 0 };
    if (R < -1e-6) warnings.push({ kind: 'tension', level: lv.name, z: lv.z, R });
  }
  const govWaler = levels.reduce((m, x) => (x.waler.M > m.waler.M ? x : m), levels[0]);
  const govStrut = levels.reduce((m, x) => (x.strut.N > m.strut.N ? x : m), levels[0]);
  if (foot && foot.R < -1e-6) warnings.push({ kind: 'footTension', R: foot.R });
  if (strutRes.unsupported) warnings.push({ kind: 'strutUnsupported', name: t.strut.profile, text: strutRes.unsupported });
  const waler = {
    L: Lw, supports: wSupports, posts, offsetM, offsetR, rec: wRec, count: w.count, fy, gov: govWaler,
    best: lightest(familyNames('rolled', w.family), (n) => {
      const r = profileRecord(n);
      return r && { ok: w.count * r.Wy >= govWaler.waler.Wreq - 1e-6, g: w.count * r.g, W: w.count * r.Wy };
    }),
  };
  const strut = {
    name: t.strut.profile, Lk, cosA, res: strutRes, gov: govStrut, Nd: govStrut.strut.Nd, eta: govStrut.strut.eta, buckling: t.strut.buckling,
    best: govStrut.strut.Nd > 0 ? lightest(familyNames('rolled', t.strut.family), (n) => {
      const r = strutResistance(n, { grade: t.grade, Lk, gammaM: t.gammaM, buckling: t.strut.buckling });
      return r && { ok: Number.isFinite(r.NRd) && r.NRd >= govStrut.strut.Nd - 1e-6, g: r.g, NRd: r.NRd };
    }) : null,
  };

  // ---- Grundbruch nach Skempton ----
  let heave = null;
  if (t.heave.on) {
    const hv = t.heave;
    const ratio = t.h / t.width;
    const Nc = hv.ncMode === 'input' ? hv.nc : skemptonNc(t.h, t.width);
    const drive = t.gamma * t.h + t.p - hv.q;
    const F = drive > EPS ? (Nc * hv.c) / drive : Infinity;
    heave = { ratio, Nc, drive, F, Freq: hv.Freq, ok: F >= hv.Freq - 1e-9 };
  }

  return { ok: true, Kah, e1, e2, eah, Eah: eah * t.h, soldier, bw, q, wall, levels, waler, strut, heave, warnings };
}

// Lagen hinzufügen und entfernen (Knöpfe in der Eingabe); true, wenn die Aktion zur Grabenspriessung gehört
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
