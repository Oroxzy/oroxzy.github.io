// Trägernachweis wie im Unterricht (Baustatik, SIA 263 / SIA 265), gleich in StatiCulator Web und BeamSmith Web.
// Reine Rechnung ohne DOM; der Lösungsweg dazu steht in beam-steps.js.
//   Stahl:  M_d = γ_F · |M|_max, V_d = γ_F · |V|_max, M_Rd = W · f_y / γ_M1, W_erf = M_d · γ_M1 / f_y,
//           V_Rd = A_v · f_y / (√3 · γ_M1). W_pl nur bei Querschnittsklasse 1 oder 2 (Biegung um die jeweilige Achse,
//           Klassen aus steel-sections.js), Klasse 3 elastisch (Doppel-T um y mit W̄_y in Flanschmitte wie SIA 263 /
//           C5, sonst W_el), Klasse 4 nicht nachgewiesen (W_eff fehlt). Flachstahl und Blech (FL, Vollquerschnitt
//           b × h): Klasse 1, A_v = A, f_y nach der Dicke t = min(b, h) (über 40 mm abgemindert, EN 1993-1-1 Tab. 3.1).
//   Holz:   σ_m,d = M_d / W ≤ f_m,d · η_w, τ_d = 1.5 · V_d / (b · h) ≤ f_v,d · η_w,
//           Querdruck σ_c,90,d = R_d / (b · l_A) ≤ f_c,90,d · η_w (ohne l_A: nötige Auflagerlänge)
//   Durchbiegung mit den Lasten des Systems (ohne γ_F): je Feld w ≤ l / Grenze, je Kragarm w ≤ 2 · c / Grenze
//           (grösster Wert über den ganzen Kragarm)
// Einheiten wie die Profiltabelle von StatiCulator Web: Masse h, b, t_w, t_f, r, t in mm, A und A_v in cm², I in cm⁴,
// W in cm³, g in kg/m; Schnittgrössen kN und kNm; Festigkeiten N/mm². BeamSmith Web (Profile in mm) rechnet seine
// Profile vorher um.
import { profileGeometry, crossSectionClass, yieldAtThickness, STEEL_GRADES } from './steel-sections.js';
import { timberAppValues } from './timber-values.js';
import { t_ } from './i18n.js';

export const GAMMA_M1 = 1.05; // Widerstandsbeiwert Stahl (SIA 263)
export const E_STEEL = 210000; // N/mm²

// Holz für Träger (für η_w = 1, N/mm²) aus timber-values.js: f_m,d = f_m,k / γ_M (EN 338:2016 / EN 14080:2013,
// γ_M 1.7 Vollholz, 1.5 BSH, auf 0.1 N/mm² wie im Skript 2.4), f_v,d und f_c,90,d („generell“) Festwerte SIA 265,
// E = E_0,mean für die Durchbiegung. Texte hier und in den Tabellen unten nur markiert (entstehen beim Laden):
// übersetzt wird bei der Anzeige mit t() (text als Untertitel von step() übersetzt steps.js selbst).
const TIMBER_TEXT = {
  C16: t_('C16 (Vollholz)'), C24: t_('C24 (Vollholz)'), C30: t_('C30 (Vollholz)'), D30: t_('D30 (Laubholz)'),
  GL20h: t_('GL20h (Brettschichtholz)'), GL24c: t_('GL24c (Brettschichtholz)'), GL24h: t_('GL24h (Brettschichtholz)'), GL28c: t_('GL28c (Brettschichtholz)'),
  GL28h: t_('GL28h (Brettschichtholz)'), GL32c: t_('GL32c (Brettschichtholz)'), GL32h: t_('GL32h (Brettschichtholz)'),
};
export const TIMBER_BEAM = Object.fromEntries(Object.entries(TIMBER_TEXT).map(([id, text]) => {
  const v = timberAppValues(id);
  return [id, { text, glulam: v.glulam, fmd: v.fmd, fvd: v.fvd, fc90d: v.fc90d, E: v.E }];
}));

// Feuchteklassen nach SIA 265: Abminderung η_w der Festigkeiten (text deutsch, Anzeige mit t(); auch übersetzt steht
// der Name der Klasse vor dem ersten Doppelpunkt)
export const TIMBER_EXPOSURE = [
  { id: 'dry', factor: 1.0, text: t_('Feuchteklasse 1: vor Witterung geschützt (ηw = 1.0)') },
  { id: 'partial', factor: 0.8, text: t_('Feuchteklasse 2: teilweise geschützt oder bewittert (ηw = 0.8)') },
  { id: 'wet', factor: 0.6, text: t_('Feuchteklasse 3: direkt bewittert oder feucht (ηw = 0.6)') },
];

// Grenzen der Durchbiegung (Auswahl „Durchbiegung“), 0 = nicht prüfen (Texte deutsch, Anzeige mit t())
export const DEFLECTION_LIMITS = [
  [400, t_('w ≤ l/400 (Haupttragelemente)')], [300, t_('w ≤ l/300 (Sekundärträger, Sparren)')], [500, t_('w ≤ l/500 (rissgefährdete Bauteile)')],
  [250, 'w ≤ l/250'], [200, 'w ≤ l/200'], [0, t_('nicht prüfen')],
];

// Name des Kragarms in den Durchbiegungsnachweisen (what): bleibt deutsch, weil diagrams.js daran den Kragarm erkennt
// („Kragarm …“); Anzeige mit t()
const CANTILEVER_TEXT = { links: t_('Kragarm links'), rechts: t_('Kragarm rechts') };

export const I_FAMILIES = ['IPE', 'HEA', 'HEB', 'HEM'];
export const U_FAMILIES = ['UPE', 'UPN'];
export const HOLLOW_FAMILIES = ['RRW', 'RRK'];
export const ROUND_FAMILIES = ['ROR'];
export const FLAT_FAMILIES = ['FL'];

// Art des Querschnitts für Schubfläche und Lösungsweg: 'I', 'U', 'RHS', 'CHS', 'RECT' (Flachstahl, Blech) oder null
// (Katalogprofil ohne Geometrie: Spundwand, Kanaldiele, Leichtprofil)
export function sectionKind(profile) {
  const f = String(profile.f || '').toUpperCase();
  if (I_FAMILIES.includes(f)) return 'I';
  if (U_FAMILIES.includes(f)) return 'U';
  if (HOLLOW_FAMILIES.includes(f)) return 'RHS';
  if (ROUND_FAMILIES.includes(f)) return 'CHS';
  if (FLAT_FAMILIES.includes(f)) return 'RECT';
  return null;
}

// Schubfläche A_v in cm² nach SIA 263 / EN 1993-1-1 6.2.6(3), aus den Profilmassen (die Profildaten beider Apps
// rechnen Avz mit derselben Formel, shared/steel-sections.js):
//   axis 'y' (Biegung um y, Querkraft in Stegrichtung): Walz-I A − 2·b·t_f + (t_w + 2r)·t_f, Walz-U mit (t_w + r),
//            Rechteck-Hohlprofil A · h / (b + h), Rundrohr 2 · A / π
//   axis 'z' (Querkraft parallel zu den Flanschen): Walz-I und -U auf der sicheren Seite nur die beiden Flansche
//            2 · b · t_f (EN 1993-1-1 gibt für Walzprofile in dieser Richtung keine eigene Formel; die Ausrundungen und
//            der Steg tragen kaum mit), Rechteck-Hohlprofil A · b / (b + h), Rundrohr 2 · A / π
//   Flachstahl, Blech (Vollquerschnitt): in beiden Richtungen A_v = A (EN 1993-1-1, 6.2.6(3)h)
// Katalogprofile ohne Geometrie (Spundwand …): null – die Querkraft wird dann nicht nachgewiesen.
export function steelShearArea(profile, axis = 'y') {
  const p = profile;
  const kind = sectionKind(p);
  if (kind === 'CHS') return p.Avz || (2 * p.A) / Math.PI;
  if (kind === 'RECT') return (axis === 'z' ? p.Avy : p.Avz) || p.A;
  if (axis === 'z') {
    if (p.Avy) return p.Avy;
    if (kind === 'RHS') return (p.A * p.b) / (p.h + p.b);
    if ((kind === 'I' || kind === 'U') && p.b > 0 && p.tf > 0) return (2 * p.b * p.tf) / 100;
    return null;
  }
  if (p.Avz) return p.Avz;
  if (kind === 'RHS') return (p.A * p.h) / (p.h + p.b);
  const rolled = shearAreaFormula(p);
  return rolled ? rolled.av : null;
}

// Formel für gewalzte I-, H- und U-Profile (Werte in mm, Ergebnis av in cm²) oder null
export function shearAreaFormula(p) {
  const radii = I_FAMILIES.includes(p.f) ? 2 : U_FAMILIES.includes(p.f) ? 1 : 0;
  if (!radii || !(p.A > 0 && p.b > 0 && p.tf > 0 && p.tw > 0) || !Number.isFinite(p.r)) return null;
  const mm2 = p.A * 100 - 2 * p.b * p.tf + (p.tw + radii * p.r) * p.tf;
  return { av: mm2 / 100, mm2, radii };
}

// Querschnittsklasse bei Biegung um axis (shared/steel-sections.js) oder null (Katalogprofil, U-Profil um z)
export function bendingClass(profile, fy, axis = 'y') {
  const geom = profileGeometry({ n: profile.n, f: profile.f, h: profile.h, b: profile.b, tw: profile.tw, tf: profile.tf, r: profile.r, t: profile.t });
  if (!geom) return null;
  return crossSectionClass(geom, fy, axis === 'z' ? 'Mz' : 'My');
}

// Teil des Querschnitts, der die Klasse bestimmt, mit seiner Grenze: Klasse 1/2 gegen die Grenze von Klasse 2,
// Klasse 3 gegen die von Klasse 2 (überschritten), Klasse 4 gegen die von Klasse 3 (überschritten).
// Liefert { name, ratio, limit, k, tube } – limit = k · ε (Rohr k · ε²).
export function classPart(info) {
  if (!info) return null;
  const parts = info.parts.filter((x) => x.cls === info.cls && Number.isFinite(x.limits[2]));
  if (!parts.length) return null;
  const index = info.cls >= 4 ? 2 : 1;
  const part = parts.reduce((a, b) => (b.ratio / b.limits[index] > a.ratio / a.limits[index] ? b : a));
  const tube = part.type === 'tube';
  const limit = part.limits[index];
  return { name: part.name, ratio: part.ratio, limit, k: limit / (tube ? info.eps * info.eps : info.eps), tube };
}

// W̄_y in cm³: Widerstandsmoment auf die Flanschmitte, I_y / ((h − t_f)/2) (I_y cm⁴, h und t_f mm), für Doppel-T
// (steel-sections.js rechnet denselben Wert als Wy2); null für andere Querschnitte
export function flangeCentreModulus(profile) {
  const p = profile;
  if (sectionKind(p) !== 'I' || !(p.Iy > 0) || !(p.h > p.tf) || !(p.tf > 0)) return null;
  return p.Iy / ((p.h - p.tf) / 20);
}

// Stahlträger: Biegewiderstand mit W_pl (Klasse 1/2, wenn plastisch gewählt) oder W_el, Querkraft über die
// Schubfläche. fy in N/mm²; axis 'y' oder 'z'; count gleiche Profile nebeneinander (W, A_v zählen count-fach).
// elastic: warum elastisch gerechnet wird, obwohl plastisch gewählt ist ('class3', 'class4', 'catalog' = Katalogprofil
// ohne Geometrie, 'unknown' = Klasse nicht bestimmt, 'noWpl' = kein W_pl). Klasse 4: class4 und ok = false.
// Klasse 3 bei Doppel-T-Profilen und Biegung um y (plastisch gewählt): wie SIA 263 und SZS C5 mit der Spannung in der
// Flanschmitte, W̄_y = I_y / ((h − t_f)/2) statt W_el,y = I_y / (h/2) (wBar); sonst und um z W_el.
// Flachstahl (RECT): f_y nach der Dicke t = min(b, h) (über 40 mm abgemindert: fyNominal, fyReduced, thickness);
// über 80 mm (tooThick) ohne Tabellenwert – nicht nachgewiesen (ok = false), gerechnet mit dem Wert für 80 mm.
export function steelBeam({ profile, grade = '', fy: fyIn, Md, Vd, plastic = true, axis = 'y', count = 1 }) {
  const n = count > 1 ? count : 1;
  const flat = sectionKind(profile) === 'RECT';
  const thickness = flat ? Math.min(profile.h, profile.b) : null;
  let fy = fyIn;
  let tooThick = false;
  if (flat && STEEL_GRADES[grade] && thickness > 40 + 1e-9) {
    const reduced = yieldAtThickness(grade, thickness);
    tooThick = reduced === null;
    fy = Math.min(fyIn, reduced === null ? yieldAtThickness(grade, 80) : reduced);
  }
  const classInfo = bendingClass(profile, fy, axis);
  const cls = classInfo ? classInfo.cls : null;
  const wPl = axis === 'z' ? profile.Wplz : profile.Wply;
  const wEl = axis === 'z' ? profile.Wz : profile.Wy;
  const plasticUsed = !!plastic && wPl > 0 && (cls === 1 || cls === 2);
  let elastic = '';
  if (plastic && !plasticUsed) elastic = cls === 3 ? 'class3' : cls === 4 ? 'class4' : sectionKind(profile) === null ? 'catalog' : cls === null ? 'unknown' : 'noWpl';
  const wBar = elastic === 'class3' && axis !== 'z' ? flangeCentreModulus(profile) : null;
  const one = plasticUsed ? wPl : wBar || wEl; // cm³
  const W = n > 1 ? n * one : one;
  const mRd = (W * fy) / GAMMA_M1 / 1000; // kNm
  const avOne = steelShearArea(profile, axis); // cm²
  const av = avOne && n > 1 ? n * avOne : avOne;
  const vRd = av ? (av * 100 * fy) / Math.sqrt(3) / GAMMA_M1 / 1000 : null; // kN
  const wErf = (Math.abs(Md) * GAMMA_M1 * 1000) / fy; // cm³
  const class4 = cls === 4;
  const part = classPart(classInfo);
  return {
    profile, grade, fy, fyNominal: fyIn, fyReduced: fy < fyIn - 1e-9, thickness, tooThick,
    plastic: plasticUsed, plasticRequested: !!plastic, elastic, wBar, cls, classInfo, classPart: part, class4,
    classEta: class4 && part ? part.ratio / part.limit : null,
    axis, count: n, W, wOne: one, wErf, mRd, Md, etaM: Math.abs(Md) / mRd,
    av, avOne, vRd, Vd, etaV: vRd ? Math.abs(Vd) / vRd : null,
    ok: !class4 && !tooThick && Math.abs(Md) <= mRd + 1e-9 && (!vRd || Math.abs(Vd) <= vRd + 1e-9),
  };
}

// Holzträger b × h (mm): W = b·h²/6, tau = 1.5·V/(b·h); material { fmd, fvd } in N/mm²
export function timberBeam({ material, b, h, Md, Vd, etaW = 1 }) {
  const fmd = material.fmd * etaW;
  const fvd = material.fvd * etaW;
  const W = (b * h * h) / 6; // mm³
  const sigma = (Math.abs(Md) * 1e6) / W;
  const tau = (1.5 * Math.abs(Vd) * 1000) / (b * h);
  const wErf = (Math.abs(Md) * 1e6) / fmd; // mm³
  const hErf = Math.sqrt((6 * wErf) / b);
  return {
    material, b, h, fmd, fvd, W, wErf, hErf, sigma, tau, Md, Vd,
    mRd: (W * fmd) / 1e6, vRd: (fvd * b * h) / 1.5 / 1000,
    etaM: sigma / fmd, etaV: tau / fvd,
    ok: sigma <= fmd + 1e-9 && tau <= fvd + 1e-9,
  };
}

// Erforderliche Höhe bei gegebener Breite b (mm): aus Biegung h_M und aus Schub h_V (fmd, fvd schon mit η_w)
export function timberHeights({ Md, Vd, fmd, fvd, b }) {
  return { hM: Math.sqrt((6 * Md * 1e6) / (fmd * b)), hV: (1.5 * Vd * 1000) / (fvd * b) };
}

// Querdruck am Lager: sigma_c,90,d = R_d / (b · l_A) ≤ f_c,90,d · eta_w (R in kN, b und l_A in mm)
export function timberBearing({ material, R, b, lA, etaW = 1 }) {
  const fc90d = material.fc90d * etaW;
  const sigma = (Math.abs(R) * 1000) / (b * lA);
  return { R, b, lA, fc90d, sigma, lAerf: (Math.abs(R) * 1000) / (b * fc90d), eta: sigma / fc90d, ok: sigma <= fc90d + 1e-9 };
}

// Querdruck an allen Lagern, die nach oben drücken. reactions: [{ name, Rk, Rd }]; lA in mm oder null (dann wird die
// nötige Auflagerlänge gerechnet). Liefert die Lager, ob alle reichen (ohne l_A immer), die grösste nötige Länge und
// die grösste Ausnutzung (ohne l_A null).
export function timberBearings({ reactions, material, b, lA, etaW = 1 }) {
  const lAGiven = lA > 0;
  const list = (reactions || []).filter((x) => x.Rd > 1e-9).map((x) => ({ ...x, ...timberBearing({ material, R: x.Rd, b, lA: lAGiven ? lA : 1, etaW }) }));
  return {
    list,
    lAGiven,
    ok: !lAGiven || list.every((x) => x.ok),
    lAerfMax: list.length ? Math.max(...list.map((x) => x.lAerf)) : 0,
    eta: lAGiven && list.length ? Math.max(...list.map((x) => x.eta)) : null,
  };
}

// Grösste Spannweite eines Einfeldträgers mit Gleichlast q_d (kN/m): aus Schub und aus Biegung
export function maxSpan(mRd, vRd, qd) {
  const lV = vRd ? (2 * vRd) / qd : Infinity;
  const lM = Math.sqrt((8 * mRd) / qd);
  return { lV, lM, l: Math.min(lV, lM), governs: lV < lM ? 'V' : 'M' };
}

// Durchbiegung: je Feld die grössere Durchbiegung nach unten oder nach oben (z. B. neben langen Kragarmen), je
// Kragarm der grösste Betrag über den ganzen Kragarm (meist am Ende; biegt sich der Kragarm innen stärker, dort).
// fields: [{ what, length, max: { w, x }, maxUp: { w, x } }] mit w in m nach unten positiv (maxUp.w ≤ 0);
// cantilevers: [{ side: 'links' | 'rechts', length, w, x }] (w mit Vorzeichen, grösster Betrag); limit z. B. 400.
// Liefert { checks: [{ what, length, w, x, up, allowed, cantilever? }], good, eta } (w und allowed in m).
export function serviceabilityChecks(fields, cantilevers, limit) {
  const checks = [];
  for (const span of fields) {
    if (!(span.length > 1e-6)) continue;
    const up = -span.maxUp.w > span.max.w;
    const field = up ? span.maxUp : span.max;
    checks.push({ what: span.what, length: span.length, w: Math.abs(field.w), x: field.x, up, allowed: span.length / limit });
  }
  for (const c of cantilevers) {
    checks.push({ what: CANTILEVER_TEXT[c.side] || `Kragarm ${c.side}`, length: c.length, w: Math.abs(c.w), x: c.x, up: c.w < 0, allowed: (2 * c.length) / limit, cantilever: true });
  }
  const good = checks.every((c) => c.w <= c.allowed + 1e-12);
  const worst = checks.reduce((m, c) => Math.max(m, c.w / c.allowed), 0);
  return { checks, good, eta: worst };
}

// Massgebende Durchbiegung (grösstes Verhältnis w / w_zul, Feld oder Kragarm)
export function governingDeflection(sls) {
  if (!sls || !sls.checks.length) return null;
  return sls.checks.reduce((a, c) => (c.w / c.allowed > a.w / a.allowed ? c : a));
}
