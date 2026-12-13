// Stützennachweis (Knicken) wie im Unterricht, gleich in StatiCulator Web und BeamSmith Web (Grundregel: gleiche
// Rechnung, gleiche Rundungen). Reine Rechnung ohne DOM; der Lösungsweg dazu steht in column-steps.js.
//   Stahl (SIA 263):  λ_K = L_K / i (cm), λ_E = π √(E / f_y), λ̄_K = λ_K / λ_E · √(A_eff / A),
//                     Knickspannungskurve nach SIA 263 Figur 7 (steel-buckling.js), Φ_K = 0.5 [1 + α_K (λ̄_K − 0.2) + λ̄_K²],
//                     χ_K = 1 / (Φ_K + √(Φ_K² − λ̄_K²)) ≤ 1 – genau gerechnet; im Lösungsweg auf drei Stellen gezeigt
//                     (unter 0.1 drei geltende Ziffern), N_K,Rd = χ_K · A_eff · f_y / γ_M1.
//                     Querschnittsklasse 4 mit der wirksamen Fläche A_eff nach EN 1993-1-5 bei f_y (sichere Seite);
//                     Rundrohre der Klasse 4 (Schalenbeulen, EN 1993-1-6) weisen die Apps nicht nach (unsupported).
//   Holz (SIA 265):   λ = L_K / i (mm), λ_rel = λ / λ_0 (57 Vollholz, 60 Brettschichtholz, wie an der Bauschule),
//                     k_c genau nach SIA 265 aus dem ungerundeten λ_rel; die Tabellenzeile HBT S. 52 (Schritt 0.02) nur
//                     zur Erklärung (table); N_K,Rd = k_c · f_c,0,d · η_w · A.
// Entscheid des Nutzers (Prüfrunde 12.12., G-A2/G-R2): Nachweis und η aus den genau gerechneten Werten; gezeigt wird
// gerundet, und wo die gezeigten Zahlen nicht aufgehen, steht „≈“ (vorher gerundet weitergerechnet: C24 140/140,
// L = 3 m, N_d = 116.8 kN mit Zeile 1.30 → ✓ 0.997, genau η = 1.0004).
// Einheiten: Stahlprofile wie beam-check.js (A cm², I cm⁴, i cm, Masse h, b, t_w, t_f, r, t mm), Holz in mm;
// Knicklängen in m; Kräfte kN; Festigkeiten N/mm². BeamSmith Web (Profile in mm) rechnet seine Profile vorher um.
import { profileGeometry, crossSectionClass } from './steel-sections.js';
import { bucklingCurve, effectiveArea, ALPHA } from './steel-buckling.js';
import { timberAppValues } from './timber-values.js';
import { t, t_, tr } from './i18n.js';

export const GAMMA_M1 = 1.05; // Widerstandsbeiwert Stahl (SIA 263)
export const E_STEEL = 210000; // N/mm²
export const CURVE_ALPHA = ALPHA;

// Eulerfälle: Knicklänge L_K = β · L; text steht so im Schritt „Knicklänge“ (nur markiert: Anzeige mit t(),
// columnLengths liefert yText/zText schon übersetzt)
export const EULER_TEXT = {
  1: t_('Fall 1: unten eingespannt, oben frei, β = 2'),
  2: t_('Fall 2: beidseitig gelenkig, β = 1'),
  3: t_('Fall 3: unten eingespannt, oben gelenkig, β = 0.7 (in manchen Lösungen 0.71)'),
  4: t_('Fall 4: beidseitig eingespannt, β = 0.5'),
};
export const EULER_BETA = { 1: 2, 2: 1, 3: 0.7, 4: 0.5 };

// Schlankheitsgrenze für Haupttragelemente: Stahl λ_K ≤ 200, Holz λ ≤ 150 (wie die Angabe im Schritt „Schlankheit“).
// result: steelColumn bzw. timberColumn (mit y und z). Die automatische Wahl stellt zu schlanke Profile hinten an.
export function tooSlender(result) {
  if (!result || !result.y || !result.z) return false;
  const steel = Number.isFinite(result.y.lambdaK);
  const value = (a) => (steel ? a.lambdaK : a.lambda);
  return Math.max(value(result.y), value(result.z)) > (steel ? 200 : 150) + 1e-9;
}

// Passende Profile: die nicht zu schlanken zuerst (jede Gruppe in ihrer Reihenfolge, das leichteste oben)
export function slenderLast(list, sharedOf = (x) => x.shared) {
  const ok = list.filter((x) => !tooSlender(sharedOf(x)));
  return ok.length === list.length ? list : [...ok, ...list.filter((x) => tooSlender(sharedOf(x)))];
}

// Knicklängen um y und z. euler/beta: Eulerfall bzw. eigenes β (ersetzt den Fall); zOwn: um z anders gehalten
// (eigene Länge Lz und eigener Fall/β). Liefert { L, beta, betaZ, Lz, LkY, LkZ, zOwn, yText, zText }; yText und
// zText schon in der Sprache der App (nicht noch einmal t()).
export function columnLengths({ L, euler = 2, beta = null, zOwn = false, Lz = null, eulerZ = 2, betaZ = null }) {
  const by = beta > 0 ? beta : EULER_BETA[euler];
  const yText = beta > 0 ? tr`β = ${beta} frei gewählt` : t(EULER_TEXT[euler]);
  const out = { L, beta: by, betaZ: by, Lz: L, LkY: by * L, LkZ: by * L, zOwn: !!zOwn, yText, zText: '' };
  if (zOwn) {
    out.betaZ = betaZ > 0 ? betaZ : EULER_BETA[eulerZ];
    out.Lz = Lz > 0 ? Lz : L;
    out.LkZ = out.betaZ * out.Lz;
    out.zText = betaZ > 0 ? tr`β<sub>z</sub> = ${betaZ} frei gewählt` : t(EULER_TEXT[eulerZ]) || '';
  }
  return out;
}

// ---------- Stahl ----------

// Geometrie für steel-sections.js (Abmessungen aus der geprüften Tabelle bzw. aus der Bezeichnung)
export const steelGeometry = (p) => profileGeometry({ n: p.n, f: p.f, h: p.h, b: p.b, tw: p.tw, tf: p.tf, r: p.r, t: p.t });

// Knickspannungskurve nach SIA 263 Figur 7 (steel-buckling.js, für alle Güten gleich); ohne Geometrie b
export function columnCurve(p, axis) {
  const geom = steelGeometry(p);
  return geom ? bucklingCurve(geom, axis, 'S235', 'SIA263') : 'b';
}

// Begründung der Kurve im Lösungsweg (wie die Zuordnung in steel-buckling.js), schon in der Sprache der App
export function curveReason(p, axis) {
  const family = String(p.f || '').toUpperCase();
  if (family === 'RRW') return t('warmgefertigtes Hohlprofil');
  if (family === 'RRK') return t('kaltgefertigtes Hohlprofil');
  if (family === 'ROR') return t('Rundrohr, im Katalog „nahtlos und geschweisst“ – nicht sicher warmgefertigt, darum vorsichtig wie kaltgefertigt');
  if (family === 'UPE' || family === 'UPN') return t('gewalztes U-Profil');
  const tf = p.tf || 0;
  const ratio = (p.h - tf) / p.b;
  if (tf > 100) return `t<sub>f</sub> = ${tf} mm > 100 mm`;
  return tr`gewalztes I-Profil, (h − t<sub>f</sub>)/b = ${Number(ratio).toFixed(2)} ${ratio > 1.2 ? '&gt;' : '≤'} 1.2, t<sub>f</sub> = ${Number(tf).toFixed(1)} mm`;
}

// Abminderungsfaktor χ_K nach SIA 263 (Φ-Formel), exakt
export function steelChi(lambdaBar, alpha) {
  if (!(lambdaBar > 0)) return { phi: 0, chi: 1 };
  const phi = 0.5 * (1 + alpha * (lambdaBar - 0.2) + lambdaBar * lambdaBar);
  const chi = Math.min(1, 1 / (phi + Math.sqrt(Math.max(0, phi * phi - lambdaBar * lambdaBar))));
  return { phi, chi };
}

// Querschnittsklasse unter Druck und wirksame Fläche (EN 1993-1-5, bei f_y); A, Aeff in cm².
// unsupported: Querschnitt, den die Apps nicht nachweisen (Rundrohr der Klasse 4)
export function steelEffective(p, fy) {
  const geom = steelGeometry(p);
  if (!geom) return { cls: null, A: p.A, Aeff: p.A };
  const classInfo = crossSectionClass(geom, fy, 'N');
  const effective = effectiveArea(geom, fy, fy, p.A * 100);
  if (effective.Aeff === null) return { geom, classInfo, effective, cls: classInfo.cls, A: p.A, Aeff: null, unsupported: effective.unsupported };
  return { geom, classInfo, effective, cls: classInfo.cls, A: p.A, Aeff: effective.Aeff / 100 };
}

// Trägheitsradius in cm: aus der Profiltabelle (iy, iz), sonst √(I/A)
const radius = (p, axis) => {
  const i = axis === 'z' ? p.iz : p.iy;
  if (i > 0) return i;
  const I = axis === 'z' ? p.Iz : p.Iy;
  return I > 0 && p.A > 0 ? Math.sqrt(I / p.A) : NaN;
};

// Knickwiderstand um eine Achse. Lk in m, fy in N/mm²; eff aus steelEffective (sonst neu gerechnet)
export function steelColumnAxis(p, fy, Lk, axis, eff = steelEffective(p, fy)) {
  const i = radius(p, axis); // cm
  const I = axis === 'z' ? p.Iz : p.Iy; // cm⁴
  const A = p.A; // cm²
  const Aeff = eff.Aeff === null ? NaN : eff.Aeff; // cm²
  const lambdaK = (Lk * 100) / i;
  const lambdaE = Math.PI * Math.sqrt(E_STEEL / fy);
  const lambdaBar = (lambdaK / lambdaE) * Math.sqrt(Aeff / A);
  const curve = columnCurve(p, axis);
  const alpha = ALPHA[curve];
  const { phi, chi: chiExact } = steelChi(lambdaBar, alpha);
  // gerechnet mit dem genauen χ (G-A2/G-R2); gezeigt auf drei Stellen, sehr schlanke Stützen (χ < 0.1, λ̄_K über
  // etwa 3) mit drei geltenden Ziffern (0.0118)
  const chiDigits = chiExact > 0 && chiExact < 0.1 ? Math.min(6, 2 - Math.floor(Math.log10(chiExact))) : 3;
  const chi = chiExact;
  const npl = (Aeff * 100 * fy) / 1000; // kN
  const nRd = (chi * npl) / GAMMA_M1;
  const ncr = (Math.PI ** 2 * E_STEEL * I * 1e4) / (Lk * 1000) ** 2 / 1000; // kN
  return { axis, Lk, i, I, A, Aeff, fy, cls: eff.cls, lambdaK, lambdaE, lambdaBar, curve, alpha, phi, chi, chiDigits, chiExact, npl, nRd, ncr };
}

// Stahlstütze: beide Achsen, massgebend der kleinere Widerstand (bei Gleichstand y). profile in cm (siehe oben),
// fy in N/mm², LkY/LkZ in m, Nd in kN. Alles aus eigener Rechnung (keine Tabelle).
export function steelColumn({ profile, fy, grade = '', LkY, LkZ, Nd }) {
  const eff = steelEffective(profile, fy);
  const y = steelColumnAxis(profile, fy, LkY, 'y', eff);
  const z = steelColumnAxis(profile, fy, LkZ, 'z', eff);
  const governing = z.nRd < y.nRd ? z : y;
  const nRd = governing.nRd;
  const ok = Number.isFinite(nRd) && Nd <= nRd + 1e-9;
  return { profile, grade, fy, eff, cls: eff.cls, unsupported: eff.unsupported || '', y, z, governing, nRd, Nd, eta: Nd / nRd, ok };
}

// ---------- Holz ----------

// Holz für Stützen (η_w = 1, N/mm²) aus timber-values.js: f_c,0,d = f_c,0,k / γ_M (EN 338 / EN 14080, auf 0.1 N/mm²
// wie im Skript 2.4), f_t,0,d für Zugstäbe, λ_0 57 Vollholz, 60 Brettschichtholz; text wie beam-check.js (nur
// markiert, Anzeige mit t())
const TIMBER_TEXT = {
  C16: t_('C16 (Vollholz)'), C24: t_('C24 (Vollholz)'), C30: t_('C30 (Vollholz)'), D30: t_('D30 (Laubholz)'),
  GL20h: t_('GL20h (Brettschichtholz)'), GL24c: t_('GL24c (Brettschichtholz)'), GL24h: t_('GL24h (Brettschichtholz)'), GL28c: t_('GL28c (Brettschichtholz)'),
  GL28h: t_('GL28h (Brettschichtholz)'), GL32c: t_('GL32c (Brettschichtholz)'), GL32h: t_('GL32h (Brettschichtholz)'),
};
export const TIMBER_COLUMN = Object.fromEntries(Object.entries(TIMBER_TEXT).map(([id, text]) => {
  const v = timberAppValues(id);
  return [id, { text, glulam: v.glulam, fc0d: v.fc0d, ft0d: v.ft0d, fmd: v.fmd, E: v.E, lambda0: v.lambda0 }];
}));

// Ablesen wie im Unterricht aus der Tabelle HBT S. 52 (Schritt 0.02): λ_rel auf zwei Stellen runden, ein Wert
// zwischen zwei Zeilen (ungerade Hundertstel) gilt mit der nächsthöheren Zeile.
// Erst wie im Lösungsweg auf drei Stellen, dann auf zwei (Abnahme BR-3: λ_rel 1.14489 steht dort als „1.145“; aus
// 1.14489 direkt gerundet wurde Zeile 1.14 statt – nach der gezeigten Regel – 1.15 → Zeile 1.16)
export function kcTableRow(lambdaRel) {
  const rounded = Math.round(Math.round(lambdaRel * 1000) / 10 + 1e-9) / 100;
  return Math.round(Math.ceil(rounded / 0.02 - 1e-9) * 2) / 100;
}

// Knickbeiwert k_c nach SIA 265 (exakt); table: mit der Tabellenzeile statt λ_rel (used), nur zur Erklärung
export function kcValue(lambdaRel, betaC, table = false) {
  const used = table ? kcTableRow(lambdaRel) : lambdaRel;
  if (used <= 0.3) return { used, k: null, kc: 1 };
  const k = 0.5 * (1 + betaC * (used - 0.3) + used * used);
  const kc = Math.min(1, 1 / (k + Math.sqrt(Math.max(0, k * k - used * used))));
  return { used, k, kc };
}

// Querschnitt: Rechteck b × h (Achse y knickt über h, z über b) oder Rundholz Ø d (mm)
export function timberSection(shape, b, h, d) {
  if (shape === 'round') return { shape, d, A: (Math.PI * d * d) / 4, iy: d / 4, iz: d / 4, Iy: (Math.PI * d ** 4) / 64 };
  return { shape: 'rect', b, h, A: b * h, iy: h / Math.sqrt(12), iz: b / Math.sqrt(12), Iy: (b * h ** 3) / 12 };
}

// Knickwiderstand um eine Achse; material { glulam, fc0d, lambda0 }, Lk in m, etaW: Feuchte
export function timberColumnAxis(material, section, Lk, axis, etaW = 1, table = false) {
  const i = axis === 'z' ? section.iz : section.iy; // mm
  const lambda = (Lk * 1000) / i;
  const lambdaRel = lambda / material.lambda0;
  const betaC = material.glulam ? 0.1 : 0.2;
  // gerechnet mit dem genauen k_c aus dem ungerundeten λ_rel (G-A2/G-R2); table: die Tabellenzeile (used) und ihr
  // k_c (kcRow, kRow) nur zur Erklärung im Lösungsweg
  const { k, kc } = kcValue(lambdaRel, betaC, false);
  const row = table ? kcValue(lambdaRel, betaC, true) : null;
  const fc0d = material.fc0d * etaW;
  const nRd = (kc * fc0d * section.A) / 1000;
  return { axis, Lk, A: section.A, i, lambda, lambdaRel, used: row ? row.used : lambdaRel, kRow: row ? row.k : null, kcRow: row ? row.kc : null, betaC, k, kc, fc0d, nRd };
}

// ---------- Zugstab (gleich in beiden Apps) ----------
// Ein gezogener Stab knickt nicht: nur der Querschnitt, im Bruttoquerschnitt (Anschluss mit Nettoquerschnitt separat).

// Stahl, SIA 263: N_t,Rd = A · f_y / γ_M1. profile in cm (A cm²), fy N/mm², Nd kN; A_erf in cm²
export function steelTension({ profile, fy, grade = '', Nd }) {
  const nRd = (profile.A * (fy / 10)) / GAMMA_M1;
  return { profile, grade, fy, nRd, aErf: (Nd * GAMMA_M1) / (fy / 10), Nd, eta: Nd / nRd, ok: Nd <= nRd + 1e-9 };
}

// Holz, SIA 265: N_t,Rd = f_t,0,d · η_w · A (A in mm², kN); material { ft0d, … } wie TIMBER_COLUMN; A_erf in mm²
export function timberTension({ material, shape = 'rect', b, h, d, Nd, etaW = 1 }) {
  const section = timberSection(shape, b, h, d);
  const ft0d = material.ft0d * etaW;
  const nRd = (ft0d * section.A) / 1000;
  return { material, section, b, h, d, ft0d, nRd, aErf: (Nd * 1000) / ft0d, Nd, eta: Nd / nRd, ok: Nd <= nRd + 1e-9 };
}

// Holzstütze: beide Achsen, massgebend der kleinere Widerstand (bei Gleichstand y)
export function timberColumn({ material, shape = 'rect', b, h, d, LkY, LkZ, Nd, etaW = 1, table = false }) {
  const section = timberSection(shape, b, h, d);
  const y = timberColumnAxis(material, section, LkY, 'y', etaW, table);
  const z = timberColumnAxis(material, section, LkZ, 'z', etaW, table);
  const governing = z.nRd < y.nRd ? z : y;
  return { material, section, b, h, d, y, z, governing, nRd: governing.nRd, Nd, eta: Nd / governing.nRd, ok: Nd <= governing.nRd + 1e-9 };
}
