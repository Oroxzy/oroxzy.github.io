// Lösungsvorschläge, wenn ein Nachweis nicht erfüllt ist (Wunsch vom 10.12.2026: „die Software nennt automatisch
// Lösungen, wenn etwas nicht stimmt“). Je Vorschlag wird genau eine Grösse verändert und mit dem Rechenkern geprüft,
// bis der Nachweis knapp erfüllt ist; Werte auf 5 cm bzw. 1 : n auf 0.05 gerundet (zur sicheren Seite) und mit dem
// gerundeten Wert nachgerechnet. Ohne DOM; die Rechenkerne kommen als Argument (computeSlope, computeFooting).
//
//   suggestSlope(model, computeSlope, { pause, progress }) → Promise<SlopeSuggest | null>
//     null: kein Ergebnis oder der Nachweis ist erfüllt. Sonst { F, Freq, design, options: [Option], evaluations }:
//     Option = { kind: 'flatter' | 'water', ok, F, patch, … }
//       flatter: alle Böschungsteile flacher, je Teil n → k·n (Bermen bleiben), parts: [{ nr, angle, n, angle0, n0 }];
//                ok = false: auch mit der flachsten erlaubten Neigung (5°) nicht erfüllt (F bei 5°)
//       water:   Grundwasser tiefer (gws grösser; bei slope.water 'parallel' der Flurabstand), gws, gws0;
//                gws = null: erst ganz ohne Grundwasser erfüllt; ok = false: auch ohne Grundwasser nicht (F ohne)
//       patch:   { 'slope.angle': …, 'slope.berms.0.angle': …, gws: … } – nur bei ok, zum Übernehmen
//     pause: async-Funktion zwischen zwei Rechnungen (die Oberfläche bleibt bedienbar), progress(k): k-te Rechnung
//   suggestFooting(model, computeFooting) → FootingSuggest | null
//     null: kein Ergebnis, ohne Last oder der Grundbruch ist erfüllt. Sonst { ok, b, l, strip, b0, l0, eta, E, R,
//     patch }: kleinste Breite (Einzelfundament: b und l im selben Verhältnis), mit der E_N,d ≤ R_N,d und die klaffende
//     Fuge höchstens bis zur Hälfte reicht; ok = false: auch mit b = 100 m nicht.
import { clone, LIMITS } from './model.js';

const DEG = Math.PI / 180;
export const SUGGEST = Object.freeze({
  step: 0.05, // Rundung: Breite und Grundwasser auf 5 cm, 1 : n auf 0.05
  slopeK: [1.15, 1.35, 1.6, 2, 2.6, 3.4, 4.5, 6, 8, 11], // Faktoren auf n beim Abtasten (flacher)
  waterK: [0.25, 0.5, 1, 1.5, 2, 3], // Absenkung in Vielfachen von H beim Abtasten
  bisect: 6, // Halbierungen der Böschung (je eine Rechnung des Kerns)
  bumps: 6, // gerundeter Wert reicht nicht: so oft um einen Schritt weiter
  footK: [1.1, 1.25, 1.5, 2, 3, 5, 8, 13, 20, 40],
});

const fin = Number.isFinite;
const round6 = (v) => Math.round(v * 1e6) / 1e6;
// auf den Schritt aufrunden (kleine Rechenfehler unter dem Schritt zählen nicht)
const ceilStep = (v, step = SUGGEST.step) => round6(Math.ceil(v / step - 1e-9) * step);
// Neigung aus 1 : n wie die Eingabe (app.js slopeAngleOf, auf 0.001° gerundet)
const angleOf = (n) => Math.round((Math.atan(1 / n) / DEG) * 1000) / 1000;
const nOf = (deg) => 1 / Math.tan(deg * DEG);
const limitAngle = LIMITS.slopeAngle[0];

// ---------------------------------------------------------------- Böschung

function slopeCheck(computeSlope, model) {
  let sl;
  try {
    sl = computeSlope(model);
  } catch (error) {
    return null;
  }
  const v = sl && sl.ok ? sl.verdict : null;
  return v && fin(v.F) && fin(v.Freq) ? { F: v.F, Freq: v.Freq, ok: !!v.ok } : null;
}

// Neigungen der Böschungsteile von unten nach oben (Teil 1 = slope.angle, Teil k+1 über Berme k; null = wie β)
function partAngles(model) {
  const s = model.slope;
  return [s.angle, ...(Array.isArray(s.berms) ? s.berms : []).map((b) => (b && fin(b.angle) ? b.angle : null))];
}

// Modell mit allen Teilen flacher: n → k·n, auf 0.05 aufgerundet, plus extra Schritte; Teile mit null bleiben null
function flatterModel(model, k, extra = 0) {
  const m = clone(model);
  const angles = partAngles(model);
  const parts = [];
  angles.forEach((a, i) => {
    if (i > 0 && a === null) return;
    const n0 = nOf(a);
    const n = round6(ceilStep(n0 * k) + extra * SUGGEST.step);
    const angle = Math.max(limitAngle, angleOf(n));
    if (i === 0) m.slope.angle = angle;
    else m.slope.berms[i - 1].angle = angle;
    parts.push({ nr: i + 1, angle, n: nOf(angle), angle0: a, n0 });
  });
  return { model: m, parts };
}

// grösster Faktor k, bis eine Neigung die untere Grenze 5° erreicht
function maxFlatter(model) {
  const tanMin = Math.tan(limitAngle * DEG);
  return Math.min(...partAngles(model).filter((a) => a !== null).map((a) => Math.tan(a * DEG) / tanMin));
}

export async function suggestSlope(model, computeSlope, { pause = null, progress = null } = {}) {
  if (!model || model.mode !== 'slope' || !model.slope || typeof computeSlope !== 'function') return null;
  let evaluations = 0;
  const check = async (m) => {
    if (pause && evaluations > 0) await pause();
    evaluations += 1;
    if (progress) progress(evaluations);
    return slopeCheck(computeSlope, m);
  };
  const base = await check(model);
  if (!base || base.ok) return null;
  const options = [];

  // 1. flacher: Faktor k auf n abtasten, dann halbieren; danach gerundet nachrechnen
  {
    const kMax = maxFlatter(model);
    let lo = 1;
    let hi = null;
    let atLimit = null;
    for (const k of [...SUGGEST.slopeK.filter((x) => x < kMax), kMax]) {
      const r = await check(flatterModel(model, k).model);
      if (!r) break;
      if (r.ok) {
        hi = k;
        break;
      }
      lo = k;
      if (k === kMax) atLimit = r;
    }
    if (hi !== null) {
      for (let it = 0; it < SUGGEST.bisect && hi / lo > 1.01; it++) {
        const mid = Math.sqrt(lo * hi);
        const r = await check(flatterModel(model, mid).model);
        if (!r) break;
        if (r.ok) hi = mid;
        else lo = mid;
      }
      let found = null;
      let extraOk = 0;
      for (let extra = 0; extra <= SUGGEST.bumps && !found; extra++) {
        const cand = flatterModel(model, hi, extra);
        if (cand.parts.some((p) => p.angle <= limitAngle + 1e-9) && extra > 0) break;
        const r = await check(cand.model);
        if (r && r.ok) {
          found = { ...cand, F: r.F };
          extraOk = extra;
        }
      }
      // ein Schritt steiler reicht auch? (Halbieren auf 1 % plus Aufrunden kann einen Schritt zu viel geben)
      for (let down = extraOk - 1; found && down >= extraOk - SUGGEST.bumps; down--) {
        const cand = flatterModel(model, hi, down);
        if (cand.parts.some((p, i) => !(p.n > found.parts[i].n0 + 1e-9))) break;
        const r = await check(cand.model);
        if (!r || !r.ok) break;
        found = { ...cand, F: r.F };
      }
      if (found) {
        const patch = {};
        found.parts.forEach((p) => {
          patch[p.nr === 1 ? 'slope.angle' : `slope.berms.${p.nr - 2}.angle`] = p.angle;
        });
        options.push({ kind: 'flatter', ok: true, F: found.F, parts: found.parts, patch });
      }
    } else if (atLimit) {
      options.push({ kind: 'flatter', ok: false, F: atLimit.F, parts: flatterModel(model, kMax).parts.map((p) => ({ ...p, angle: limitAngle, n: nOf(limitAngle) })), patch: null });
    }
  }

  // 2. Grundwasser tiefer (nur mit Grundwasser): erst ohne Wasser prüfen, dann abtasten und halbieren
  if (fin(model.gws)) {
    const g0 = model.gws;
    const H = fin(model.H) ? model.H : 1;
    const withGws = (g) => {
      const m = clone(model);
      m.gws = g;
      return m;
    };
    const dry = await check(withGws(null));
    if (dry && !dry.ok) options.push({ kind: 'water', ok: false, F: dry.F, gws: null, gws0: g0, patch: null });
    else if (dry) {
      const gMax = LIMITS.depth[1];
      let lo = g0;
      let hi = null;
      for (const f of SUGGEST.waterK) {
        const g = Math.min(gMax, g0 + f * H);
        const r = await check(withGws(g));
        if (!r) break;
        if (r.ok) {
          hi = g;
          break;
        }
        lo = g;
        if (g >= gMax) break;
      }
      if (hi === null) options.push({ kind: 'water', ok: true, F: dry.F, gws: null, gws0: g0, patch: { gws: null } });
      else {
        for (let it = 0; it < SUGGEST.bisect && hi - lo > SUGGEST.step; it++) {
          const mid = (lo + hi) / 2;
          const r = await check(withGws(mid));
          if (!r) break;
          if (r.ok) hi = mid;
          else lo = mid;
        }
        let found = null;
        for (let extra = 0; extra <= SUGGEST.bumps && !found; extra++) {
          const g = Math.min(gMax, round6(ceilStep(hi) + extra * SUGGEST.step));
          const r = await check(withGws(g));
          if (r && r.ok) found = { g, F: r.F };
        }
        // ein Schritt höher reicht auch?
        for (let k = 0; found && k < SUGGEST.bumps; k++) {
          const g = round6(found.g - SUGGEST.step);
          if (!(g > g0 + 1e-9)) break;
          const r = await check(withGws(g));
          if (!r || !r.ok) break;
          found = { g, F: r.F };
        }
        if (found) options.push({ kind: 'water', ok: true, F: found.F, gws: found.g, gws0: g0, patch: { gws: found.g } });
      }
    }
  }
  return { F: base.F, Freq: base.Freq, design: model.slope.method === 'sia267', options, evaluations };
}

// ---------------------------------------------------------------- Fundament

function footingCheck(computeFooting, model) {
  let ft;
  try {
    ft = computeFooting(model);
  } catch (error) {
    return null;
  }
  if (!ft) return null;
  const v = ft.verdict;
  const ok = !!(ft.ok && v && v.ok && (!ft.pressure || ft.pressure.halfOk));
  return { ok, ft };
}

export function suggestFooting(model, computeFooting) {
  if (!model || model.mode !== 'footing' || !model.footing || typeof computeFooting !== 'function') return null;
  const f = model.footing;
  if (!fin(f.b) || !(f.b > 0)) return null;
  const base = footingCheck(computeFooting, model);
  if (!base) return null;
  const outside = (base.ft.errors || []).some((e) => e && e.code === 'ftResultantOutside');
  // nicht erfüllt: Grundbruch oder klaffende Fuge über die Hälfte, oder die Resultierende liegt ausserhalb der Sohle
  if (base.ok || !(base.ft.verdict || outside)) return null;
  const strip = f.shape === 'strip';
  const b0 = f.b;
  const l0 = strip ? f.l : fin(f.l) ? f.l : f.b;
  const bMax = LIMITS.footB[1];
  const lMax = LIMITS.footL[1];
  const kMax = strip ? bMax / b0 : Math.min(bMax / b0, lMax / l0);
  const sized = (k, extra = 0) => {
    const m = clone(model);
    const b = Math.min(bMax, round6(ceilStep(b0 * k) + extra * SUGGEST.step));
    m.footing.b = b;
    let l = l0;
    if (!strip) {
      l = Math.min(lMax, round6(ceilStep(l0 * k) + extra * SUGGEST.step));
      m.footing.l = l;
    }
    return { model: m, b, l };
  };
  // auf die grösste Breite begrenzt: 0.71·(100/0.71) ergibt 100.00000000000001 und damit einen Eingabefehler
  // (Prüfrunde 10.12.2026: „auch mit 100 m nicht erfüllt“, obwohl 66.15 m reichten)
  const exact = (k) => {
    const m = clone(model);
    m.footing.b = Math.min(bMax, b0 * k);
    if (!strip) m.footing.l = Math.min(lMax, l0 * k);
    return footingCheck(computeFooting, m);
  };
  let lo = 1;
  let hi = null;
  for (const k of [...SUGGEST.footK.filter((x) => x < kMax), kMax]) {
    const r = exact(k);
    if (r && r.ok) {
      hi = k;
      break;
    }
    lo = k;
  }
  if (hi === null) return { ok: false, strip, b0, l0, b: null, l: null, patch: null };
  for (let it = 0; it < 50 && hi - lo > 1e-6; it++) {
    const mid = (lo + hi) / 2;
    const r = exact(mid);
    if (r && r.ok) hi = mid;
    else lo = mid;
  }
  // ab einer Stufe unter dem aufgerundeten Wert: liegt die Grenze genau auf dem Raster (e = b/3 bei b = 2.40), endet
  // die Halbierung knapp darüber und das Aufrunden gäbe eine Stufe zu viel (Prüfrunde 10.12.2026)
  for (let extra = -1; extra <= SUGGEST.bumps; extra++) {
    const cand = sized(hi, extra);
    if (extra < 0 && !(cand.b > b0 + 1e-9)) continue;
    const r = footingCheck(computeFooting, cand.model);
    if (r && r.ok) {
      const v = r.ft.verdict;
      const patch = strip ? { 'footing.b': cand.b } : { 'footing.b': cand.b, 'footing.l': cand.l };
      return { ok: true, strip, b0, l0, b: cand.b, l: strip ? null : cand.l, eta: v.eta, E: v.E, R: v.R, patch };
    }
  }
  return { ok: false, strip, b0, l0, b: null, l: null, patch: null };
}
