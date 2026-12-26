// Fundament: Sohldruck, Tragfähigkeit (erweiterte Tragfähigkeitsformel) und Setzung am kennzeichnenden Punkt.
// Läuft ohne DOM (Node-Tests). Schema: docs/web/schema-fundament.md.
//
// Alle Beiwerte kommen aus veröffentlichten Formeln (Prandtl/Reissner, Brinch Hansen, De Beer/Vesić, Steinbrenner);
// Tabellen gibt es hier keine. Einheiten: m, kN, kN/m², kN/m³, Grad; M_E in MN/m².
import { GAMMA_W, ME_ASK } from './model.js';
import './messages-footing.js'; // meldet die Texte zu den Codes dieses Bereichs an (messages.js)

export const FOOTING_SHAPES = ['strip', 'rect'];
export const FOOTING_DEFAULTS = Object.freeze({
  shape: 'rect', b: 2, l: 3, t: 1, VG: 1000, VQ: 0, eb: 0, el: 0, deltaR: 0, alpha: 0, beta: 0,
  gammaG: 1.35, gammaQ: 1.5, gammaPhi: 1.2, gammaC: 1.5, gammaGamma: 1.0, gammaR: 1.0,
  zs: null, netPressure: false,
});
// Grenzen der Eingabe (gleich wie LIMITS in model.js; hier, damit der Kern auch ohne Eingabeprüfung sicher rechnet)
export const FOOTING_LIMITS = Object.freeze({
  b: [0.1, 100], l: [0.1, 1000], t: [0, 50], V: [0, 1e6], e: [0, 50], deltaR: [0, 45], angle: [0, 30],
  factor: [0.1, 10], zs: [0.01, 200], phi: [0, 60], gamma: [10, 30],
});
// Kennzeichnender Punkt K: 0.13 der Seite von den Rändern (auf der Diagonale)
export const K_POINT = 0.13;

const DEG = Math.PI / 180;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const blank = (v) => v === null || v === undefined || v === '';
const shown = (v) => (isNum(v) ? v : null);
const inRange = (v, [lo, hi]) => isNum(v) && v >= lo && v <= hi;

// ---------- Eingabe ----------

// Liest die Eingaben des Modus Fundament. Fehlende Felder in model.footing gelten mit den Standardwerten;
// ungültige Werte sind Fehler { code, params }. → { input | null, errors, warnings }
export function footingInput(model) {
  const errors = [];
  const warnings = [];
  const err = (code, params = {}) => errors.push({ code, params });
  const m = model && typeof model === 'object' ? model : {};
  const f = m.footing && typeof m.footing === 'object' ? m.footing : {};
  const val = (key) => (blank(f[key]) ? FOOTING_DEFAULTS[key] : f[key]);
  const need = (key, limits, value = val(key)) => {
    if (!inRange(value, limits)) err('ftValueInvalid', { name: key, value: shown(value), min: limits[0], max: limits[1] });
    return value;
  };

  const shape = f.shape === 'strip' ? 'strip' : 'rect';
  const strip = shape === 'strip';
  let b = need('b', FOOTING_LIMITS.b);
  let l = strip ? 1 : need('l', FOOTING_LIMITS.l);
  const t = need('t', FOOTING_LIMITS.t);
  const VG = need('VG', FOOTING_LIMITS.V);
  const VQ = need('VQ', FOOTING_LIMITS.V);
  let eb = need('eb', FOOTING_LIMITS.e);
  let el = strip ? 0 : need('el', FOOTING_LIMITS.e);
  const deltaR = need('deltaR', FOOTING_LIMITS.deltaR);
  const alpha = need('alpha', FOOTING_LIMITS.angle);
  const beta = need('beta', FOOTING_LIMITS.angle);
  const factors = {};
  for (const key of ['gammaG', 'gammaQ', 'gammaPhi', 'gammaC', 'gammaGamma', 'gammaR']) factors[key] = need(key, FOOTING_LIMITS.factor);
  const zs = blank(f.zs) ? null : need('zs', FOOTING_LIMITS.zs, f.zs);
  const netPressure = f.netPressure === true;

  const q = blank(m.q) ? 0 : m.q;
  if (!(isNum(q) && q >= 0)) err('ftValueInvalid', { name: 'q', value: shown(q), min: 0, max: null });
  const gws = blank(m.gws) ? null : m.gws;
  if (gws !== null && !(isNum(gws) && gws >= 0)) err('ftValueInvalid', { name: 'gws', value: shown(gws), min: 0, max: null });

  const raw = Array.isArray(m.layers) ? m.layers.filter((x) => x && typeof x === 'object' && x.side === 'active') : [];
  if (!raw.length) err('ftNoLayer');
  let top = 0;
  const layers = raw.map((x, i) => {
    const nr = i + 1;
    const c = blank(x.c) ? 0 : x.c;
    // M_E braucht nur die Setzung: ein ungültiger Wert zählt dort wie ein fehlender (ftSettlementNoME)
    const ME = isNum(x.ME) && x.ME > 0 ? x.ME : null;
    if (!(isNum(x.h) && x.h > 0)) err('ftLayerInvalid', { layer: nr, name: 'h', value: shown(x.h) });
    if (!inRange(x.gamma, FOOTING_LIMITS.gamma)) err('ftLayerInvalid', { layer: nr, name: 'gamma', value: shown(x.gamma) });
    if (!inRange(x.phi, FOOTING_LIMITS.phi)) err('ftLayerInvalid', { layer: nr, name: 'phi', value: shown(x.phi) });
    if (!(isNum(c) && c >= 0)) err('ftLayerInvalid', { layer: nr, name: 'c', value: shown(c) });
    const h = isNum(x.h) && x.h > 0 ? x.h : 0;
    const layer = { id: blank(x.id) ? i : x.id, nr, top, bottom: i === raw.length - 1 ? Infinity : top + h, h, gamma: x.gamma, phi: x.phi, c, ME };
    top += h;
    return layer;
  });

  if (errors.length) return { input: null, errors, warnings };
  // Rechteck: b ist die kürzere Seite
  let swapped = false;
  if (!strip && l < b) {
    [b, l] = [l, b];
    [eb, el] = [el, eb];
    swapped = true;
    warnings.push({ code: 'ftSidesSwapped', params: { b, l, inclined: deltaR > 0, alpha: alpha > 0, beta: beta > 0 } });
  }
  return {
    input: { shape, strip, b, l, t, VG, VQ, eb, el, deltaR, alpha, beta, ...factors, zs, netPressure, q, gws, layers, swapped },
    errors, warnings,
  };
}

// ---------- Boden ----------

// Schicht an der Tiefe z unter OK Gelände; an einer Grenze die untere
export function layerAt(layers, z) {
  for (const layer of layers) if (z >= layer.top - 1e-9 && z < layer.bottom - 1e-9) return layer;
  return layers[layers.length - 1] || null;
}

// Überlagerung bis zur Tiefe t: Teile je Schicht (GWS teilt); effective = Σ (γ bzw. γ − γ_w unter dem GWS)/γ_γ·h,
// effectiveRaw = dasselbe ohne Beiwert (Aushubentlastung der Setzung), total = Σ γ·h ohne Beiwert
export function overburden(layers, t, gws, gammaGamma = 1) {
  const parts = [];
  let effective = 0;
  let effectiveRaw = 0;
  let total = 0;
  for (const layer of layers) {
    const z1 = layer.top;
    const z2 = Math.min(layer.bottom, t);
    if (!(z2 > z1 + 1e-12)) continue;
    const cuts = gws !== null && gws > z1 && gws < z2 ? [z1, gws, z2] : [z1, z2];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const h = cuts[k + 1] - cuts[k];
      const wet = gws !== null && cuts[k] >= gws - 1e-12;
      const gammaEff = (wet ? layer.gamma - GAMMA_W : layer.gamma) / gammaGamma;
      parts.push({ nr: layer.nr, id: layer.id, top: cuts[k], bottom: cuts[k + 1], h, gamma: layer.gamma, gammaEff, wet });
      effective += gammaEff * h;
      effectiveRaw += (wet ? layer.gamma - GAMMA_W : layer.gamma) * h;
      total += layer.gamma * h;
    }
  }
  return { parts, effective, effectiveRaw, total };
}

// ---------- Tragfähigkeitsbeiwerte und Korrekturfaktoren ----------

// N_q = e^(π tan φ)·tan²(45° + φ/2), N_c = (N_q − 1)·cot φ (φ = 0: π + 2), N_γ = 1.8·(N_q − 1)·tan φ
export function bearingFactors(phiDeg) {
  const phi = phiDeg * DEG;
  if (!(phiDeg > 1e-9)) return { Nq: 1, Nc: Math.PI + 2, Ng: 0 };
  const tp = Math.tan(phi);
  const Nq = Math.exp(Math.PI * tp) * Math.tan(Math.PI / 4 + phi / 2) ** 2;
  return { Nq, Nc: (Nq - 1) / tp, Ng: 1.8 * (Nq - 1) * tp };
}

// Formfaktoren: Streifen 1; Rechteck s_c = s_q = 1 + (b′/l′)·N_q/N_c, s_γ = 1 − 0.4·b′/l′
export function shapeFactors(strip, bEff, lEff, N) {
  if (strip) return { c: 1, q: 1, g: 1 };
  const r = bEff / lEff;
  const sc = 1 + r * (N.Nq / N.Nc);
  return { c: sc, q: sc, g: 1 - 0.4 * r };
}

// Tiefenfaktoren: d_c = 1 + 0.4·arctan(t/b), d_q = 1 + 2·tan φ·(1 − sin φ)²·arctan(t/b), d_γ = 1
export function depthFactors(phiDeg, t, b) {
  const k = Math.atan(t / b);
  const phi = phiDeg * DEG;
  return { c: 1 + 0.4 * k, q: 1 + 2 * Math.tan(phi) * (1 - Math.sin(phi)) ** 2 * k, g: 1, k };
}

// Lastneigungsfaktoren nach Brinch Hansen mit m = H/(V + A′·c·cot φ) – ohne Kohäsion ist m = tan δ_R:
// i_q = (1 − 0.5·m)⁵, i_γ = (1 − (0.7 − α/450°)·m)⁵, i_c = i_q − (1 − i_q)/(N_q − 1); m = 0: alle 1; i_c < 0 → 0.
// undrained = { u } mit u = H/(A′·c) bei φ = 0: i_q = i_γ = 1, i_c = 0.5 + 0.5·√(1 − u); u > 1 → i_c = 0 (slides).
export function inclinationFactors(m, alphaDeg, Nq, undrained = null) {
  if (undrained) {
    const u = undrained.u;
    if (!(u > 0)) return { c: 1, q: 1, g: 1, clipped: false, raw: 1, slides: false };
    const slides = u > 1 + 1e-12;
    return { c: slides ? 0 : 0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - u)), q: 1, g: 1, clipped: false, raw: null, slides };
  }
  if (!(m > 0)) return { c: 1, q: 1, g: 1, clipped: false, raw: 1, slides: false };
  const iq = Math.max(0, 1 - 0.5 * m) ** 5;
  const ig = Math.max(0, 1 - (0.7 - alphaDeg / 450) * m) ** 5;
  const raw = Nq - 1 > 1e-9 ? iq - (1 - iq) / (Nq - 1) : -Infinity;
  return { c: Math.max(0, raw), q: iq, g: ig, clipped: raw < 0, raw: isNum(raw) ? raw : null, slides: false };
}

// Geländeneigung: g_c = 1 − β/147°, g_q = g_γ = (1 − 0.5·tan β)⁵
export function groundFactors(betaDeg) {
  const gq = Math.max(0, 1 - 0.5 * Math.tan(betaDeg * DEG)) ** 5;
  return { c: 1 - betaDeg / 147, q: gq, g: gq };
}

// Sohlneigung: b_c = 1 − α/147°, b_q = e^(−2·α·tan φ), b_γ = e^(−2.7·α·tan φ) (α im Bogenmass)
export function baseFactors(phiDeg, alphaDeg) {
  const ta = alphaDeg * DEG * Math.tan(phiDeg * DEG);
  return { c: 1 - alphaDeg / 147, q: Math.exp(-2 * ta), g: Math.exp(-2.7 * ta) };
}

// ---------- Bruchkörper nach Prandtl (Skizze, Hinweis zur Schichtgrenze) ----------

// Reduzierte Breite von x1 bis x2 auf y = 0; Ausweichen nach rechts. → { points, apex, center, p1, p2, depth, reach }
export function prandtlMechanism(x1, x2, phiDeg, n = 48) {
  const B = x2 - x1;
  const phi = phiDeg * DEG;
  const ta = Math.PI / 4 + phi / 2;
  const tp = Math.tan(phi);
  const apex = { x: x1 + B / 2, y: -(B / 2) * Math.tan(ta) };
  const r0 = B / 2 / Math.cos(ta);
  const psi0 = Math.PI + ta;
  const points = [{ x: x1, y: 0 }];
  let depth = -apex.y;
  for (let k = 0; k <= n; k++) {
    const th = (k / n) * (Math.PI / 2);
    const r = r0 * Math.exp(th * tp);
    const p = { x: x2 + r * Math.cos(psi0 + th), y: r * Math.sin(psi0 + th) };
    points.push(p);
    depth = Math.max(depth, -p.y);
  }
  const p1 = points[points.length - 1];
  const r1 = r0 * Math.exp((Math.PI / 2) * tp);
  const p2 = { x: x2 + 2 * r1 * Math.cos(Math.PI / 4 - phi / 2), y: 0 };
  points.push(p2);
  return { points, apex, center: { x: x2, y: 0 }, p1, p2, depth, reach: p2.x - x2 };
}

// ---------- Setzungsbeiwert J_s ----------

// Spannungseinfluss unter der Ecke einer Rechtecklast x × y in der Tiefe z (Steinbrenner); x = Infinity: Streifen
export function cornerInfluence(x, y, z) {
  if (!(z > 0)) return 0.25;
  if (x === Infinity) return (Math.atan(y / z) + (y * z) / (y * y + z * z)) / (2 * Math.PI);
  const R = Math.sqrt(x * x + y * y + z * z);
  return (Math.atan((x * y) / (z * R)) + ((x * y * z) / R) * (1 / (x * x + z * z) + 1 / (y * y + z * z))) / (2 * Math.PI);
}

// Einfluss I(z) am kennzeichnenden Punkt K = (0.13·a, 0.13·b) einer Fläche a × b (a = Infinity: Streifen)
export function influenceK(a, b, z, k = K_POINT) {
  const ys = [k * b, (1 - k) * b];
  if (a === Infinity) return 2 * (cornerInfluence(Infinity, ys[0], z) + cornerInfluence(Infinity, ys[1], z));
  const xs = [k * a, (1 - k) * a];
  let sum = 0;
  for (const x of xs) for (const y of ys) sum += cornerInfluence(x, y, z);
  return sum;
}

// Gauss-Legendre mit 10 Punkten
const GL_X = [0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717];
const GL_W = [0.2955242247147529, 0.2692667193099963, 0.2190863625159820, 0.1494513491505806, 0.0666713443086881];
function gauss(f, lo, hi) {
  const m = (lo + hi) / 2;
  const h = (hi - lo) / 2;
  let s = 0;
  for (let i = 0; i < 5; i++) s += GL_W[i] * (f(m - h * GL_X[i]) + f(m + h * GL_X[i]));
  return s * h;
}

// J_s(z) = (1/b)·∫₀^z I(ζ) dζ; Abschnitte ab 0.02·b, je doppelt so lang
export function settlementFactor(a, b, z, k = K_POINT) {
  if (!(z > 0)) return 0;
  const f = (zeta) => influenceK(a, b, zeta, k);
  let lo = 0;
  let step = 0.02 * b;
  let sum = 0;
  while (lo < z - 1e-15) {
    const hi = Math.min(z, lo + step);
    sum += gauss(f, lo, hi);
    lo = hi;
    step *= 2;
  }
  return sum / b;
}

// ---------- Sohldruck ----------

export function soilPressure({ V, b, l, eb, el, strip }) {
  const A = b * l;
  const sigma = V / A;
  const dirs = [];
  const one = (dir, e, side, cross) => {
    const kern = side / 6;
    const item = { dir, e, side, kern, inCore: e <= kern + 1e-12, gaping: false };
    if (item.inCore) {
      item.sigma1 = sigma * (1 + (6 * e) / side);
      item.sigma2 = Math.max(0, sigma * (1 - (6 * e) / side));
      item.contact = side;
    } else {
      item.gaping = true;
      item.a = side / 2 - e;
      item.contact = 3 * item.a;
      item.sigma1 = (2 * V) / (3 * item.a * cross);
      item.sigma2 = 0;
    }
    dirs.push(item);
  };
  if (eb > 0) one('b', eb, b, l);
  if (!strip && el > 0) one('l', el, l, b);
  const ratio = (eb / b) ** 2 + (strip ? 0 : (el / l) ** 2);
  const out = { V, sigma, sigmaEff: V / ((b - 2 * eb) * (l - 2 * el)), dirs, biaxial: null, halfOk: ratio <= 1 / 9 + 1e-12 };
  if (!strip && eb > 0 && el > 0) {
    const u = (6 * eb) / b + (6 * el) / l;
    out.biaxial = { inCore: u <= 1 + 1e-12, ok: out.halfOk };
    if (out.biaxial.inCore) out.biaxial.corners = { max: sigma * (1 + u), min: Math.max(0, sigma * (1 - u)) };
  }
  return out;
}

// ---------- Hauptfunktion ----------

export function computeFooting(model) {
  const result = {
    ok: false, errors: [], warnings: [], shape: null, strip: false,
    dims: null, soil: null, loads: null, pressure: null, N: null, factors: null, terms: null,
    sigmaF: null, R: null, verdict: null, maxLoad: null, mechanism: null, settlement: null,
  };
  const { input, errors, warnings } = footingInput(model);
  result.errors.push(...errors);
  result.warnings.push(...warnings);
  if (!input) return result;
  const warn = (code, params = {}) => result.warnings.push({ code, params });
  const fail = (code, params = {}) => result.errors.push({ code, params });

  try {
    const { strip, b, l, t, eb, el, q, gws, layers } = input;
    result.shape = input.shape;
    result.strip = strip;

    // Masse und reduzierte Fläche
    let bEff = b - 2 * eb;
    let lEff = l - 2 * el;
    const dims = { b, l, t, swapped: input.swapped, eb, el, bEff, lEff, A: b * l, AEff: bEff * lEff, effSwapped: false };
    result.dims = dims;
    if (!(bEff > 1e-9) || !(lEff > 1e-9)) {
      fail('ftResultantOutside', { eb, el, b, l });
      return result;
    }
    if (!strip && lEff < bEff) {
      [bEff, lEff] = [lEff, bEff];
      dims.effSwapped = true;
      warn('ftEffSwapped', { bEff, lEff });
    }
    dims.bForm = bEff; // Breite und Länge in der Formel (nach einem Tausch)
    dims.lForm = lEff;

    // Boden an der Sohle
    const base = layerAt(layers, t);
    const phiD = Math.atan(Math.tan(base.phi * DEG) / input.gammaPhi) / DEG;
    const cD = base.c / input.gammaC;
    if (!(phiD > 1e-9) && !(cD > 0)) {
      fail('ftNoStrength', { layer: base.nr });
      return result;
    }
    const gammaD = base.gamma / input.gammaGamma;
    const gammaWetD = (base.gamma - GAMMA_W) / input.gammaGamma;
    const ob = overburden(layers, t, gws, input.gammaGamma);
    let gamma2 = gammaD;
    let water = 'none';
    if (gws !== null && gws <= t + 1e-12) {
      gamma2 = gammaWetD;
      water = 'below';
    } else if (gws !== null && gws < t + bEff) {
      gamma2 = gammaWetD + ((gws - t) / bEff) * (gammaD - gammaWetD);
      water = 'within';
    }
    const soil = {
      layerId: base.id, nr: base.nr, gamma: base.gamma, phiK: base.phi, cK: base.c, phiD, cD, gammaD,
      sigmaT: ob.effective + q, sigmaSoil: ob.effective, sigmaTotal: ob.total, q, overburden: ob.parts,
      gamma2, water, zone: null,
    };
    result.soil = soil;
    if (gws !== null && gws < t - 1e-9) warn('ftWaterAboveBase', { gws, t, net: false }); // net: erst nach der Setzung bekannt
    if (q > 0) warn('ftSurchargeHolding', { value: q });
    if (input.VG === 0 && input.VQ > 0) warn('ftNoPermanent');

    // Lasten
    const Vk = input.VG + input.VQ;
    const Vd = input.gammaG * input.VG + input.gammaQ * input.VQ;
    const gammaF = Vk > 0 ? Vd / Vk : input.gammaG;
    result.loads = { VG: input.VG, VQ: input.VQ, Vk, Vd, gammaF, deltaR: input.deltaR, Hd: Vd * Math.tan(input.deltaR * DEG), Hk: Vk * Math.tan(input.deltaR * DEG) };

    // Sohldruck (charakteristisch)
    if (Vk > 0) {
      result.pressure = soilPressure({ V: Vk, b, l, eb, el, strip });
      if (!result.pressure.halfOk) warn('ftGapOverHalf', { eb, el, b, l, strip });
    }

    // Beiwerte und Faktoren, die nicht von der Last abhängen
    const N = bearingFactors(phiD);
    result.N = N;
    const fixedFactors = {
      s: shapeFactors(strip, bEff, lEff, N),
      d: depthFactors(phiD, t, b),
      g: groundFactors(input.beta),
      b: baseFactors(phiD, input.alpha),
    };
    // Lastneigung: m = H/(V + A′·c·cot φ) hängt mit Kohäsion vom Betrag der Last ab (ohne Kohäsion m = tan δ_R)
    const AEff = bEff * lEff;
    const tanD = Math.tan(input.deltaR * DEG);
    const undrained = !(phiD > 1e-9);
    const adhesion = !undrained && cD > 0 ? (AEff * cD) / Math.tan(phiD * DEG) : 0; // A′·c·cot φ
    const evaluate = (V) => {
      const H = V * tanD;
      const m = undrained ? 0 : adhesion > 0 ? (V > 0 ? H / (V + adhesion) : 0) : tanD;
      const inc = undrained ? inclinationFactors(0, input.alpha, N.Nq, { u: H / (AEff * cD) }) : inclinationFactors(m, input.alpha, N.Nq);
      const factors = { ...fixedFactors, i: { c: inc.c, q: inc.q, g: inc.g, m }, icClipped: inc.clipped, icRaw: inc.raw, slides: inc.slides, u: undrained ? H / (AEff * cD) : null };
      const prod = (key) => ['s', 'd', 'i', 'g', 'b'].reduce((p, name) => p * factors[name][key], 1);
      const terms = {
        c: cD * N.Nc * prod('c'),
        q: soil.sigmaT * N.Nq * prod('q'),
        g: 0.5 * bEff * gamma2 * N.Ng * prod('g'),
        prod: { c: prod('c'), q: prod('q'), g: prod('g') },
      };
      const sigmaF = terms.c + terms.q + terms.g;
      return { V, H, m, factors, terms, sigmaF, R: (AEff * sigmaF) / input.gammaR };
    };
    // Höchstlast: R(V) fällt mit V; ohne Abhängigkeit ist E_d,max = R, sonst V = R(V) durch Halbieren
    const dependsOnLoad = tanD > 0 && (undrained || adhesion > 0);
    let Vmax;
    if (!dependsOnLoad) {
      Vmax = evaluate(Vd).R;
    } else {
      let lo = 0;
      let hi = Math.max(evaluate(0).R, 1e-12);
      for (let k = 0; k < 200 && hi - lo > 1e-13 * hi; k++) {
        const mid = (lo + hi) / 2;
        if (evaluate(mid).R >= mid) lo = mid;
        else hi = mid;
      }
      Vmax = lo;
    }
    // Undrainiert springt i_c bei u = H_d/(A′·c_d) = 1 von 0.5 auf 0 (Gleiten). Liegt die Gleitgrenze
    // V1 = A′·c_d/tan δ_R zwischen den Ästen, gibt es kein E = R_N,d(E): die Höchstlast ist V1 (limit 'sliding',
    // Prüfrunde 10.12.2026). Liegt der Fixpunkt im Gleitbereich, trägt nur noch σ′_t- und γ-Glied (limit 'slides').
    let limit = dependsOnLoad ? 'fixpoint' : 'resistance';
    let slide = null;
    if (dependsOnLoad && undrained) {
      const V1 = (AEff * cD) / tanD;
      const below = evaluate(Vmax);
      if (below.R - Vmax > 1e-6 * Math.max(1, Vmax) && Math.abs(Vmax - V1) <= 1e-6 * Math.max(1, V1)) {
        limit = 'sliding';
        slide = { V1, Rbelow: below.R, Rabove: evaluate(V1 * (1 + 1e-9)).R };
      } else if (below.factors.slides) {
        limit = 'slides';
        slide = { V1, Rbelow: null, Rabove: below.R };
      }
    }
    result.maxLoad = { Ed: Vmax, Ek: Vmax / gammaF, iterated: dependsOnLoad, limit, slide, at: null, sliding: null, slideFrom: null, halfOk: soilPressure({ V: Vmax, b, l, eb, el, strip }).halfOk };
    if (dependsOnLoad && limit !== 'sliding') {
      // Werte bei der Höchstlast für die Probe im Lösungsweg (Rechenprüfung 26.12.2026)
      const e = evaluate(Vmax);
      result.maxLoad.at = { H: e.H, m: e.m, u: e.factors.u, i: { c: e.factors.i.c, q: e.factors.i.q, g: e.factors.i.g }, icClipped: e.factors.icClipped, terms: e.terms, sigmaF: e.sigmaF, R: e.R };
    }
    // Faktoren und Widerstand bei der Bemessungslast; ohne Last bei der Höchstlast
    const at = evaluate(Vk > 0 ? Vd : Vmax);
    result.factors = at.factors;
    result.terms = at.terms;
    result.sigmaF = at.sigmaF;
    result.R = at.R;
    Object.assign(result.loads, { m: at.m, adhesion, dependsOnLoad, at: at.V });
    if (at.factors.icClipped && cD > 0) warn('ftIcClipped', { phiD, deltaR: input.deltaR });
    if (at.factors.slides) warn('ftUndrainedSliding', { H: at.H, Ac: AEff * cD, atMax: Vk > 0 ? null : at.V });
    // Gleiten unter der Horizontallast: H_d gegen V_d·tan φ_d + A′·c_d (undrainiert A′·c_d). Kein eigener Nachweis, aber
    // ein Fundament, das gleitet, ist nicht erfüllt (Prüfrunde 19.12.2026: drainiert kam dazu gar keine Meldung).
    // Geneigte Sohle (quer zur Last, α > 0): Kräfte in der Sohle, T = H·cos α − V·sin α, N = V·cos α + H·sin α. Ist T
    // negativ, zieht die Vertikallast das Fundament die Sohle hinunter: Dann zählt der Betrag, auch ohne Horizontallast
    // (Prüfrunde 20.12.2026: galt als erfüllt)
    const slidingAt = (e) => {
      const a = input.alpha * DEG;
      const T = e.H * Math.cos(a) - e.V * Math.sin(a);
      const N0 = e.V * Math.cos(a) + e.H * Math.sin(a);
      const Rs = undrained ? AEff * cD : N0 * Math.tan(phiD * DEG) + AEff * cD;
      const down = -T > Rs * (1 + 1e-12);
      return { H: e.H, T, N: N0, R: Rs, down, ok: !down && (undrained ? !e.factors.slides : T <= Rs * (1 + 1e-12)) };
    };
    if (tanD > 0 || input.alpha > 0) {
      const now = slidingAt(at); // ohne Last bei der Höchstlast: Meldung ja, aber kein Nachweis (result.sliding fehlt)
      if (Vk > 0) result.sliding = now;
      if (now.down || (!undrained && !now.ok)) warn('ftSliding', { H: now.H, T: now.T, N: now.N, R: now.R, alpha: input.alpha, strip, undrained, atMax: Vk > 0 ? null : at.V });
      // Gleitet es bei der Höchstlast, gilt sie nur für den Grundbruch (Rechenprüfung 26.12.2026)
      result.maxLoad.sliding = slidingAt(evaluate(Vmax));
      if (!result.maxLoad.sliding.ok) {
        // Last, ab der es gleitet: T und N wachsen mit V, nur A′·c_d bleibt (0 = bei jeder Last)
        const a = input.alpha * DEG;
        const pull = tanD * Math.cos(a) - Math.sin(a);
        const hold = (Math.cos(a) + tanD * Math.sin(a)) * Math.tan(phiD * DEG);
        result.maxLoad.slideFrom = (AEff * cD) / (undrained ? Math.max(tanD, -pull) : Math.abs(pull) - hold);
      }
    }
    if (Vk > 0) {
      const ok = Vd <= result.R * (1 + 1e-12);
      result.verdict = { E: Vd, R: result.R, ok, eta: result.R > 0 ? Vd / result.R : Infinity };
      if (!ok) warn('ftBelowRequired', { E: Vd, R: result.R, strip });
    }

    // Gelände geneigt
    if (input.beta > 0) {
      // undrainiert (φ_d = 0) gilt g_c = 1 − β/147: kein „zu steil“ (Prüfrunde 10.12.2026)
      if (phiD > 1e-9 && input.beta >= phiD - 1e-9) {
        warn('ftSlopeSteep', { beta: input.beta, phiD });
        result.slopeValid = false; // die Geländeneigungsfaktoren gelten nicht: kein gültiger Nachweis
      }
      else warn('ftSlopeCheck', { beta: input.beta });
    }

    // Bruchkörper und Schichtgrenzen darin
    // im Schnitt (Richtung b) liegt die reduzierte Breite rechts: x von 2·e_b bis b
    result.mechanism = prandtlMechanism(2 * eb, b, phiD);
    const zoneDepth = result.mechanism.depth;
    const next = layers.find((layer) => layer.top > t + 1e-9 && layer.top < t + zoneDepth - 1e-9);
    soil.zone = { depth: zoneDepth, layerBelow: next ? next.nr : null };
    if (next) warn('ftLayerInZone', { layer: next.nr, base: base.nr, depth: next.top - t, zone: zoneDepth });

    // Setzung
    if (input.zs !== null && Vk > 0) result.settlement = settlement(input, layers, ob, Vk, warn);
    const above = result.warnings.find((w) => w.code === 'ftWaterAboveBase');
    if (above) above.params.net = Boolean(result.settlement && input.netPressure);

    result.ok = true;
  } catch (error) {
    result.errors.push({ code: 'ftComputeFailed', params: { message: String(error && error.message ? error.message : error) } });
    result.ok = false;
  }
  return result;
}

// Setzung am kennzeichnenden Punkt: s = p₀·b·Σ ΔJ_s,i / M_E,i (M_E in MN/m² → ·1000)
function settlement(input, layers, ob, Vk, warn) {
  const { strip, b, l, t, zs } = input;
  const p = Vk / (b * l);
  // Aushubentlastung mit der wirksamen Überlagerung Σγ′·h: V ist ohne Auftrieb gemeint (Hinweis ftWaterAboveBase)
  const p0 = input.netPressure ? p - ob.effectiveRaw : p;
  const a = strip ? Infinity : l;
  const out = { p, p0, net: input.netPressure, sigmaRemoved: ob.effectiveRaw, zs, a, b, kPoint: K_POINT, rows: [], Js: 0, s: 0, sCm: 0, MEeq: null };
  const missing = [];
  let compliance = 0;
  for (const layer of layers) {
    const z1 = Math.max(layer.top, t);
    const z2 = Math.min(layer.bottom, t + zs);
    if (!(z2 > z1 + 1e-12)) continue;
    if (!(layer.ME > 0)) {
      missing.push(layer.nr);
      continue;
    }
    const zTop = z1 - t;
    const zBot = z2 - t;
    const JsTop = settlementFactor(a, b, zTop);
    const JsBot = settlementFactor(a, b, zBot);
    const dJs = JsBot - JsTop;
    const row = { nr: layer.nr, id: layer.id, zTop, zBot, JsTop, JsBot, dJs, ME: layer.ME, s: 0 };
    out.rows.push(row);
    out.Js += dJs;
    compliance += dJs / layer.ME;
  }
  if (missing.length) {
    for (const nr of missing) warn('ftSettlementNoME', { layer: nr });
    return null;
  }
  for (const row of out.rows) if (row.ME >= ME_ASK) warn('ftMELarge', { layer: row.nr, value: row.ME });
  if (input.eb > 0 || input.el > 0) warn('ftSettlementEccentric', {});
  out.MEeq = compliance > 0 ? out.Js / compliance : null;
  if (!(p0 > 0)) {
    warn('ftNetZero', { p, removed: ob.effectiveRaw });
    return out;
  }
  for (const row of out.rows) {
    row.s = (p0 * b * row.dJs) / (row.ME * 1000);
    out.s += row.s;
  }
  out.sCm = out.s * 100;
  return out;
}
