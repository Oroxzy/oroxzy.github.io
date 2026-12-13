// Bemessungswerte von Vollholz und Brettschichtholz aus den charakteristischen Werten (gleich in StatiCulator Web
// und BeamSmith Web). Rein, ohne DOM; Spannungen in N/mm², Rohdichte in kg/m³.
//
// Grundlagen (frei zugängliche Normwerte, keine Werte aus gekauften Tabellenwerken):
//   Charakteristische Werte  EN 338:2016 Tab. 1 (Nadelholz C, Biegung hochkant) und Tab. 3 (Laubholz D);
//                            EN 14080:2013 Tab. 5 (homogenes BSH GL…h) und Tab. 4 (kombiniertes BSH GL…c).
//   Bemessungswert           f_d = η_w · η_t · f_k / γ_M (SIA 265, 265.3); γ_M = 1.7 Vollholz (auch Laubholz),
//                            1.5 Brettschichtholz (SIA 265 Ziffer 2.2.5, „Verhältniswerte γ_M / η_M“). Die Apps runden
//                            wie das Skript 2.4 auf 0.1 N/mm² (timberAppValues), z. B. C24 f_m,d = 24 / 1.7 = 14.1.
//   Schub, Querdruck         Festwerte SIA 265, wie Skript 2.4 (TIMBER_FIXED: Vollholz f_v,d = 1.5, BSH 1.8, D30 1.8 –
//                            Laubholz D30 nach der aktuellen Ausgabe SIA 265:2021 bzw. HBT 2021, früher 2.0;
//                            f_c,90,d „generell“ 1.5 … 5.3). Sie lassen sich aus EN 338:2016 / EN 14080:2013 mit γ_M
//                            nicht herleiten; die Apps rechnen wie im Unterricht damit (Standard). Wahlweise
//                            (shear: 'EN') der Weg nach EN 1995-1-1: f_v,d = k_cr · f_v,k / γ_M mit k_cr = 0.67 (6.1.7)
//                            und f_c,90,d = k_c,90 · f_c,90,k / γ_M mit k_c,90 = 1.0 … 1.75 je nach Auflagerung (6.1.5).
//   Knicken                  SIA 265 (265.30/31): k_c = 1 / (k + √(k² − λ_rel²)) ≤ 1 für λ_rel > 0.3,
//                            k = 0.5 [1 + β_c (λ_rel − 0.3) + λ_rel²], β_c = 0.2 Vollholz, 0.1 Brettschichtholz.
//                            λ_rel = λ / π · √(f_c,0,k / E_0,05) (genau) bzw. λ / λ0 mit einer Bezugsschlankheit
//                            λ0 (18 π Vollholz, 20 π BSH; Unterricht und Apps: 57 bzw. 60, aber nie mehr als der genaue
//                            Wert: C16 55.9, GL20h 58.7 – sonst läge N_K,Rd bis 4 % auf der unsicheren Seite).

// Charakteristische Werte: f (N/mm²), E und G (N/mm²), ρ (kg/m³)
const C = (fmk, ft0k, ft90k, fc0k, fc90k, fvk, E0mean, E005, E90mean, Gmean, rhok, rhomean) => ({ fmk, ft0k, ft90k, fc0k, fc90k, fvk, E0mean, E005, E90mean, Gmean, rhok, rhomean });
export const TIMBER_CHARACTERISTIC = {
  C16: { ...C(16, 8.5, 0.4, 17, 2.2, 3.2, 8000, 5400, 270, 500, 310, 370), kind: 'solid', norm: 'EN 338:2016 Tab. 1' },
  C24: { ...C(24, 14.5, 0.4, 21, 2.5, 4.0, 11000, 7400, 370, 690, 350, 420), kind: 'solid', norm: 'EN 338:2016 Tab. 1' },
  C30: { ...C(30, 19, 0.4, 24, 2.7, 4.0, 12000, 8000, 400, 750, 380, 460), kind: 'solid', norm: 'EN 338:2016 Tab. 1' },
  D30: { ...C(30, 18, 0.6, 24, 5.3, 3.9, 11000, 9200, 730, 690, 530, 640), kind: 'hardwood', norm: 'EN 338:2016 Tab. 3' },
  GL20h: { ...C(20, 16, 0.5, 20, 2.5, 3.5, 8400, 7000, 300, 650, 340, 370), kind: 'glulam', norm: 'EN 14080:2013 Tab. 5' },
  GL24h: { ...C(24, 19.2, 0.5, 24, 2.5, 3.5, 11500, 9600, 300, 650, 385, 420), kind: 'glulam', norm: 'EN 14080:2013 Tab. 5' },
  GL28h: { ...C(28, 22.3, 0.5, 28, 2.5, 3.5, 12600, 10500, 300, 650, 425, 460), kind: 'glulam', norm: 'EN 14080:2013 Tab. 5' },
  GL32h: { ...C(32, 25.6, 0.5, 32, 2.5, 3.5, 14200, 11800, 300, 650, 440, 490), kind: 'glulam', norm: 'EN 14080:2013 Tab. 5' },
  GL24c: { ...C(24, 17, 0.5, 21.5, 2.5, 3.5, 11000, 9100, 300, 650, 365, 400), kind: 'glulam', norm: 'EN 14080:2013 Tab. 4' },
  GL28c: { ...C(28, 19.5, 0.5, 24, 2.5, 3.5, 12500, 10400, 300, 650, 390, 420), kind: 'glulam', norm: 'EN 14080:2013 Tab. 4' },
  GL32c: { ...C(32, 19.5, 0.5, 24.5, 2.5, 3.5, 13500, 11200, 300, 650, 400, 440), kind: 'glulam', norm: 'EN 14080:2013 Tab. 4' },
};

// Widerstandsbeiwert γ_M (SIA 265: Verhältniswert γ_M / η_M)
export const GAMMA_M_TIMBER = { solid: 1.7, hardwood: 1.7, glulam: 1.5 };
// Beiwert für Imperfektionen beim Knicken (SIA 265, 265.31)
export const BETA_C = { solid: 0.2, hardwood: 0.2, glulam: 0.1 };
// Rissbeiwert für Schub (EN 1995-1-1, 6.1.7(2))
export const K_CR = 0.67;

// Festwerte SIA 265, wie Skript 2.4: Schub f_v,d und Querdruck f_c,90,d („generell“) in N/mm² für η_w = 1.
// Bewusst beibehalten (Entscheid für den Unterricht); nicht aus den charakteristischen Werten gerechnet.
export const TIMBER_FIXED = {
  C16: { fvd: 1.5, fc90d: 1.5 }, C24: { fvd: 1.5, fc90d: 1.8 }, C30: { fvd: 1.5, fc90d: 2.0 }, D30: { fvd: 1.8, fc90d: 5.3 },
  GL20h: { fvd: 1.8, fc90d: 1.8 }, GL24h: { fvd: 1.8, fc90d: 1.9 }, GL28h: { fvd: 1.8, fc90d: 2.0 }, GL32h: { fvd: 1.8, fc90d: 2.1 },
  GL24c: { fvd: 1.8, fc90d: 1.9 }, GL28c: { fvd: 1.8, fc90d: 2.0 }, GL32c: { fvd: 1.8, fc90d: 2.1 },
};
// Bezugsschlankheit λ0 wie im Unterricht: 57 Vollholz (auch Laubholz), 60 Brettschichtholz
export const LAMBDA0_APPS = { solid: 57, hardwood: 57, glulam: 60 };
// λ0 der Apps: der Wert aus dem Unterricht, höchstens der genaue π √(E_0,05 / f_c,0,k) auf 0.1 abgerundet. Bei C16
// (55.99) und GL20h (58.77) ist der genaue kleiner; mit 57 bzw. 60 wäre k_c zu gross (unsichere Seite).
export function lambda0App(id) {
  const k = TIMBER_CHARACTERISTIC[id];
  if (!k) return null;
  return Math.min(LAMBDA0_APPS[k.kind], Math.floor(Math.PI * Math.sqrt(k.E005 / k.fc0k) * 10) / 10);
}

export function timberCharacteristic(id) {
  return TIMBER_CHARACTERISTIC[id] || null;
}

// Bemessungswerte. options: etaW (Feuchte, SIA 265: 1.0 / 0.8 / 0.6), etaT (Einwirkungsdauer, 1.0 bzw. 1.4),
// shear: 'SIA' (Standard: f_v,d und f_c,90,d als Festwerte SIA 265, wie Skript 2.4) oder 'EN' (EN 1995-1-1 mit
// kcr, Standard 0.67, und kc90, Standard 1.0)
export function timberDesignValues(id, options = {}) {
  const k = TIMBER_CHARACTERISTIC[id];
  if (!k) return null;
  const { etaW = 1, etaT = 1, kcr = K_CR, kc90 = 1, shear = 'SIA' } = options;
  const gammaM = GAMMA_M_TIMBER[k.kind];
  const f = (fk) => (etaW * etaT * fk) / gammaM;
  const fixed = TIMBER_FIXED[id];
  const en = shear === 'EN' || !fixed;
  return {
    id,
    kind: k.kind,
    glulam: k.kind === 'glulam',
    gammaM,
    etaW,
    etaT,
    fmd: f(k.fmk),
    ft0d: f(k.ft0k),
    ft90d: f(k.ft90k),
    fc0d: f(k.fc0k),
    // Schub und Querdruck: Festwerte SIA 265 (wie Skript 2.4) bzw. EN 1995-1-1 (6.1.7) und (6.1.5)
    fvd: en ? f(kcr * k.fvk) : etaW * etaT * fixed.fvd,
    fc90d: en ? f(kc90 * k.fc90k) : etaW * etaT * fixed.fc90d,
    shear: en ? 'EN' : 'SIA',
    kcr,
    kc90,
    E0mean: k.E0mean,
    E005: k.E005,
    Gmean: k.Gmean,
    betaC: BETA_C[k.kind],
    lambda0: Math.PI * Math.sqrt(k.E005 / k.fc0k),
  };
}

// Werte, mit denen beide Apps rechnen (wie im Unterricht, η_w = 1): f_m,d, f_c,0,d, f_t,0,d = f_k / γ_M auf
// 0.1 N/mm² gerundet wie im Skript 2.4 (C24: 14.1, 12.4, 8.5), f_v,d und f_c,90,d als Festwerte SIA 265,
// E = E_0,mean, λ0 = 57 bzw. 60 (höchstens der genaue Wert, siehe lambda0App), β_c = 0.2 bzw. 0.1.
const round1 = (v) => Math.round(v * 10) / 10;
export function timberAppValues(id) {
  const d = timberDesignValues(id);
  if (!d) return null;
  return {
    id,
    kind: d.kind,
    glulam: d.glulam,
    fmd: round1(d.fmd),
    fc0d: round1(d.fc0d),
    ft0d: round1(d.ft0d),
    fvd: d.fvd,
    fc90d: d.fc90d,
    E: d.E0mean,
    lambda0: lambda0App(id),
    betaC: d.betaC,
  };
}

// Bezogene Schlankheit. mode: 'exakt' (λ / π · √(f_c,0,k / E_0,05)), 'HBT' (λ / (18 π) bzw. λ / (20 π)),
// 'Apps' (λ / 57 bzw. λ / 60) oder eine Zahl λ0.
export function timberLambdaRel(lambda, id, mode = 'exakt') {
  const k = TIMBER_CHARACTERISTIC[id];
  const glulam = k ? k.kind === 'glulam' : false;
  let lambda0;
  if (typeof mode === 'number') lambda0 = mode;
  else if (mode === 'HBT') lambda0 = (glulam ? 20 : 18) * Math.PI;
  else if (mode === 'Apps') lambda0 = k ? lambda0App(id) : glulam ? 60 : 57;
  else lambda0 = Math.PI * Math.sqrt(k.E005 / k.fc0k);
  return { lambdaRel: lambda / lambda0, lambda0 };
}

// Knickbeiwert k_c nach SIA 265 (265.30/31)
export function timberKc(lambdaRel, betaC) {
  if (!(lambdaRel > 0.3)) return { k: null, kc: 1 };
  const k = 0.5 * (1 + betaC * (lambdaRel - 0.3) + lambdaRel * lambdaRel);
  return { k, kc: Math.min(1, 1 / (k + Math.sqrt(Math.max(0, k * k - lambdaRel * lambdaRel)))) };
}

// Knickwiderstand eines Rechteckquerschnitts b × h (mm) um die Achse über h (axis 'y') bzw. b ('z'), l_K in m
export function timberBuckling(id, { b, h, Lk, axis = 'z', lambdaMode = 'exakt', etaW = 1 } = {}) {
  const d = timberDesignValues(id, { etaW });
  if (!d || !(b > 0 && h > 0)) return null;
  const i = (axis === 'y' ? h : b) / Math.sqrt(12);
  const lambda = (Lk * 1000) / i;
  const { lambdaRel, lambda0 } = timberLambdaRel(lambda, id, lambdaMode);
  const { k, kc } = timberKc(lambdaRel, d.betaC);
  const A = b * h;
  return { id, A, i, lambda, lambda0, lambdaRel, betaC: d.betaC, k, kc, fc0d: d.fc0d, NRd: (kc * d.fc0d * A) / 1000 };
}
