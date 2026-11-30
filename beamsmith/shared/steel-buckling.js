// Knickwiderstand von Stahlstützen N_K,Rd = χ_K · A_eff · f_y / γ_M1 nach SIA 263 (gleich in StatiCulator Web
// und BeamSmith Web). Rein, ohne DOM; Querschnittswerte aus steel-sections.js (mm), Knicklänge in m, N_K,Rd in kN.
//
//   Schlankheit      λ_K = l_K / i, λ_E = π √(E / f_y), bezogene Schlankheit λ̄_K = λ_K / λ_E · √(A_eff / A)
//                    (EN 1993-1-1, 6.3.1.2: λ̄ = √(A_eff f_y / N_cr), N_cr mit dem Bruttoquerschnitt)
//   Abminderung      χ_K = 1 / (Φ + √(Φ² − λ̄²)) ≤ 1, Φ = 0.5 [1 + α (λ̄ − 0.2) + λ̄²]
//                    α = 0.13 (a0), 0.21 (a), 0.34 (b), 0.49 (c), 0.76 (d)
//   Kurven           SIA 263 Figur 7 (so auch in C4): Walzprofile mit (h − t_f)/b > 1.2 und t_f ≤ 40 mm: y a, z b;
//                    übrige Walzprofile (t_f ≤ 100 mm): y b, z c; t_f > 100 mm: d; U-Profile c; warmgefertigte
//                    Hohlprofile a, kaltgefertigte c – für alle Stahlsorten (auch S460); Rundrohre ROR c (Herstellung
//                    im Katalog nicht sicher warm, siehe bucklingCurve).
//                    EN 1993-1-1 Tab. 6.2 (rule 'EN') nimmt h/b statt (h − t_f)/b und für S460 die günstigeren
//                    Kurven a0/a. Unterschied bei S235/S355 nur für HEM 340 und HEM 360 (t_f = 40 mm):
//                    (h − t_f)/b = 1.09 bzw. 1.15 → b/c nach SIA 263, h/b = 1.22 bzw. 1.28 → a/b nach EN.
//                    Die Apps rechnen nach SIA 263 (Standard), C4 ebenso.
//   Streckgrenze     SIA 263 Tab. 1 / EN 1993-1-1 Tab. 3.1: Nennwert bis t = 40 mm, darüber bis 80 mm abgemindert
//                    (S235 215, S355 335, S460 430 N/mm²). Massgebend ist die grösste Blechdicke (t_f bzw. t).
//                    Keines der Profile IPE … HEM, UPE, UPN, RRW, RRK ist dicker als 40 mm (HEM: t_f = 40 mm),
//                    die Abminderung greift also nie; C4 rechnet ebenfalls mit 235/355/460 (Hohlprofile 355/460).
//   Klasse 4         wirksame Fläche nach EN 1993-1-5, 4.4 (SIA 263 4.5.4): b_eff = ρ b̄ je gedrücktes Blech,
//                    λ̄_p = (b̄ / t) / (28.4 ε √k_σ); Innenteil k_σ = 4, ρ = (λ̄_p − 0.22) / λ̄_p² für λ̄_p > 0.673;
//                    aussenliegender Flansch k_σ = 0.43, ρ = (λ̄_p − 0.188) / λ̄_p² für λ̄_p > 0.748.
//                    Die Klasse gilt bei f_y; ε = √(235 / σ) mit der Spannung σ, für die A_eff bestimmt wird:
//                      method 'EN' (Standard)  σ = f_y: EN 1993-1-1 6.3.1 mit EN 1993-1-5 4.4, auf der sicheren
//                                              Seite; gegenüber C4/21 im Mittel 0.7 % (I) bis 1.9 % (RRK) tiefer.
//                      method 'C4'             σ = √χ_K · f_y (wiederholt, bis χ_K und A_eff zusammenpassen):
//                                              bildet C4/21 nach („Wandbeulen mit asymmetrisch reduziertem
//                                              Querschnitt“) – Hohlprofile auf ±0.5 %, I-Profile auf ±1 % genau.
//                                              Empirisch gefunden, keine Normformel.
//                      method 'reduziert'      σ = χ_K · f_y (Methode der reduzierten Spannung, EN 1993-1-5 4.4(4)):
//                                              liegt bis 5 % über C4.

import { STEEL, STEEL_GRADES, profileGeometry, sectionValues, crossSectionClass, plateParts } from './steel-sections.js';
import { t } from './i18n.js';

export const GAMMA_M1 = 1.05;
export const ALPHA = { a0: 0.13, a: 0.21, b: 0.34, c: 0.49, d: 0.76 };
// Exponent p in σ = χ_K^p · f_y für die wirksame Fläche
const STRESS_EXPONENT = { EN: 0, C4: 0.5, reduziert: 1 };

// Streckgrenze nach Erzeugnisdicke t (mm); null über 80 mm (dort Werte nach Liefervereinbarung)
const FY_40_80 = { S235: 215, S355: 335, S460: 430 };
export function yieldStrength(grade, t = 0) {
  const fy = STEEL_GRADES[grade];
  if (!fy) return null;
  if (!(t > 40)) return fy;
  if (t <= 80) return FY_40_80[grade];
  return null;
}

// Massgebende Blechdicke für f_y
export function governingThickness(geom) {
  return geom.kind === 'RHS' || geom.kind === 'CHS' ? geom.t : Math.max(geom.tf, geom.tw);
}

// Knickspannungskurve; rule 'SIA263' (Standard) oder 'EN' (EN 1993-1-1 Tab. 6.2 mit S460-Regel)
export function bucklingCurve(input, axis, grade = 'S235', rule = 'SIA263') {
  const geom = input && input.kind ? input : profileGeometry(input);
  if (!geom) return null;
  const en460 = rule === 'EN' && grade === 'S460';
  if (geom.kind === 'RHS') return geom.family === 'RRW' ? (en460 ? 'a0' : 'a') : 'c';
  // Rundrohre ROR (Hirnböck Stabau 2022): Der Katalog nennt als Herstellung „nahtlos und geschweisst“, ohne zu sagen,
  // welche Rohre warmgefertigt sind. Warmgefertigt wäre Kurve a, kaltgefertigt (geschweisst) c; ohne sicheren Beleg
  // gilt die vorsichtige Kurve c (SIA 263 Figur 7 bzw. EN 1993-1-1 Tab. 6.2, für alle Güten).
  if (geom.kind === 'CHS') return 'c';
  if (geom.kind === 'U') return 'c';
  const ratio = rule === 'EN' ? geom.h / geom.b : (geom.h - geom.tf) / geom.b;
  if (geom.tf > 100) return en460 ? 'c' : 'd';
  if (ratio > 1.2 && geom.tf <= 40) return en460 ? 'a0' : axis === 'y' ? 'a' : 'b';
  return en460 ? 'a' : axis === 'y' ? 'b' : 'c';
}

export function reductionFactor(lambdaBar, alpha) {
  if (!(lambdaBar > 0.2)) return { phi: null, chi: 1 };
  const phi = 0.5 * (1 + alpha * (lambdaBar - 0.2) + lambdaBar * lambdaBar);
  return { phi, chi: Math.min(1, 1 / (phi + Math.sqrt(phi * phi - lambdaBar * lambdaBar))) };
}

// Wirksame Fläche unter Druck. Nur bei Klasse 4 (bei f_y) kleiner als A; sigma: Spannung für ε (Standard f_y).
// Liefert die Abminderung je Blech für den Lösungsweg. A: Bruttofläche, falls schon bekannt (die Apps geben die
// Fläche aus ihrer Profiltabelle mit; sonst wird sie aus dem Umriss gerechnet, bei Hohlprofilen einige ms).
export function effectiveArea(input, fy, sigma = fy, A = null) {
  const geom = input && input.kind ? input : profileGeometry(input);
  if (!geom) return null;
  const section = A > 0 ? { A } : sectionValues(geom);
  if (!section) return null;
  const cls = crossSectionClass(geom, fy, 'N').cls;
  // Rundrohr der Klasse 4 (d/t > 90 ε²): Schalenbeulen nach EN 1993-1-6, hier nicht gerechnet → kein A_eff
  if (geom.kind === 'CHS' && cls === 4) {
    return { A: section.A, Aeff: null, cls, sigma, eps: Math.sqrt(235 / sigma), parts: [], unsupported: t('Rundrohr der Klasse 4 (d/t > 90 ε²): örtliches Beulen der Rohrwand nach EN 1993-1-6 rechnet die App nicht') };
  }
  const eps = Math.sqrt(235 / sigma);
  const parts = plateParts(geom).map((part) => {
    const internal = part.type === 'internal';
    const ksigma = internal ? 4 : 0.43;
    const lambdaP = part.c / part.t / (28.4 * eps * Math.sqrt(ksigma));
    let rho = 1;
    if (cls === 4) {
      if (internal && lambdaP > 0.673) rho = Math.min(1, (lambdaP - 0.22) / lambdaP ** 2);
      if (!internal && lambdaP > 0.748) rho = Math.min(1, (lambdaP - 0.188) / lambdaP ** 2);
    }
    return { ...part, ksigma, lambdaP, rho, beff: rho * part.c, lost: (1 - rho) * part.c * part.t * part.count };
  });
  const lost = parts.reduce((s, p) => s + p.lost, 0);
  return { A: section.A, Aeff: section.A - lost, cls, sigma, eps, parts };
}

// Knickwiderstand. options: grade ('S235' …), axis ('y' | 'z'), Lk (m), rule ('SIA263' | 'EN'),
// method ('EN' | 'C4' | 'reduziert', nur Klasse 4), gammaM1 (1.05), fy (eigener Wert statt nach Güte und Dicke),
// section ({ A, Iy, Iz } in mm² bzw. mm⁴, z. B. aus der Profiltabelle der App – dieselben Werte wie
// sectionValues(), nur ohne die Umriss-Integration; ohne section rechnet die Funktion sie selbst)
export function bucklingResistance(input, options = {}) {
  const geom = input && input.kind ? input : profileGeometry(input);
  if (!geom) return null;
  const { grade = 'S235', axis = 'z', Lk = 0, rule = 'SIA263', method = 'EN', gammaM1 = GAMMA_M1 } = options;
  const given = options.section;
  const section = given && given.A > 0 && given.Iy > 0 && given.Iz > 0 ? given : sectionValues(geom);
  const t = governingThickness(geom);
  const fy = options.fy || yieldStrength(grade, t);
  if (!fy) return null;
  const I = axis === 'y' ? section.Iy : section.Iz;
  const i = Math.sqrt(I / section.A);
  const lambdaK = (Lk * 1000) / i;
  const lambdaE = Math.PI * Math.sqrt(STEEL.E / fy);
  const curve = bucklingCurve(geom, axis, grade, rule);
  const alpha = ALPHA[curve];
  const solve = (sigma) => {
    const eff = effectiveArea(geom, fy, sigma, section.A);
    const lambdaBar = (lambdaK / lambdaE) * Math.sqrt(eff.Aeff / section.A);
    return { eff, lambdaBar, ...reductionFactor(lambdaBar, alpha) };
  };
  const first = effectiveArea(geom, fy, fy, section.A);
  if (first.Aeff === null) {
    // nicht rechenbar (Rundrohr Klasse 4): NRd = NaN, Grund in unsupported
    return { name: geom.name, grade, axis, Lk, fy, t, gammaM1, A: section.A, Aeff: null, cls: first.cls, effective: first, I, i, lambdaK, lambdaE, curve, alpha, NRd: NaN, NplRd: (section.A * fy) / gammaM1 / 1000, method, rule, unsupported: first.unsupported };
  }
  let step = solve(fy);
  let iterations = 0;
  const p = STRESS_EXPONENT[method] ?? 0;
  if (p > 0 && step.eff.Aeff < section.A && Lk > 0) {
    // Spannung und wirksame Fläche bedingen sich gegenseitig: Fixpunkt σ = χ_K(σ)^p · f_y (gedämpft)
    let sigma = step.chi ** p * fy;
    for (iterations = 1; iterations < 300; iterations++) {
      step = solve(sigma);
      const target = step.chi ** p * fy;
      if (Math.abs(target - sigma) < 1e-7 * fy) break;
      sigma = 0.5 * (sigma + target);
    }
  }
  const NRd = (step.chi * step.eff.Aeff * fy) / gammaM1 / 1000;
  return {
    name: geom.name,
    grade,
    axis,
    Lk,
    fy,
    t,
    gammaM1,
    A: section.A,
    Aeff: step.eff.Aeff,
    cls: step.eff.cls,
    effective: step.eff,
    I,
    i,
    lambdaK,
    lambdaE,
    lambdaBar: step.lambdaBar,
    curve,
    alpha,
    phi: step.phi,
    chi: step.chi,
    sigmaKd: (step.chi * fy) / gammaM1,
    NRd,
    NplRd: (section.A * fy) / gammaM1 / 1000,
    method,
    rule,
    iterations,
  };
}
