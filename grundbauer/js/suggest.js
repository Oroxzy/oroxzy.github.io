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
//   suggestWall(model, evaluate) → WallSuggest | null (Wunsch vom 10.12.2026: Vorschläge in der ganzen App)
//     evaluate(model) → { ok, failed: ['tipping' | 'sliding' | …], concrete, S, F } | null (app.js: compute und
//     wallChecks). null: kein Ergebnis oder alle Nachweise erfüllt. Sonst { failed, options: [Option] } mit
//       heel: Ferse länger (wall.bR), toe: Sporn länger (wall.bL, eine Nocke bleibt an ihrer Stelle), key: Schubnocke
//       (wall.keyT tiefer; ohne Nocke eine neue unter der Wand, Breite 0.6 · b_W) – nur wenn Gleiten nicht erfüllt ist.
//       Option = { kind, ok, value, value0, patch, concrete (zusätzlicher Beton in m²/m), cost, check }; Masse in cm auf 5 cm
//   suggestFootingDepth(model, computeFooting) → { ok, t, t0, eta, patch } | null: kleinste Einbindetiefe auf 5 cm
//   suggestEmbedment(model, evaluate) → { ok, T, T0, value, required, patch } | null: Erddruck mit passiver Seite,
//     kleinste Einbindetiefe T auf 5 cm mit E_ph / E_ah ≥ erforderlich; evaluate(model) → { ok, value, required } | null
//   gridSearch(v0, step, max, test) → { value, result } | null: kleinster Wert auf dem Raster über v0 (siehe unten)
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
  return v && fin(v.F) && fin(v.Freq) ? { F: v.F, Freq: v.Freq, ok: !!v.ok && !v.open } : null; // open: ebene Fuge unter der Grenze, kein ✓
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
  const ok = !!(ft.ok && v && v.ok && (!ft.pressure || ft.pressure.halfOk) && !(ft.sliding && ft.sliding.ok === false) && ft.slopeValid !== false);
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
  // grösste geprüfte Breite (beim Rechteck kann l = 1000 m vor b = 100 m die Grenze sein – Prüfrunde 10.12.2026)
  const bTried = Math.min(bMax, b0 * kMax);
  const lTried = strip ? null : Math.min(lMax, l0 * kMax);
  if (hi === null) return { ok: false, strip, b0, l0, b: null, l: null, bMax: bTried, lMax: lTried, patch: null };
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
  return { ok: false, strip, b0, l0, b: null, l: null, bMax: bTried, lMax: lTried, patch: null };
}

// ---------------------------------------------------------------- Raster-Suche (Stützmauer, Fundament, Erddruck)

// Kleinster Wert v auf dem Raster step mit v0 < v ≤ max, für den test(v).ok gilt; angenommen wird, dass ein erfüllter
// Nachweis mit grösserem v erfüllt bleibt. Abtasten mit wachsenden Sprüngen (1, 2, 4, … Schritte), dann halbieren auf
// dem Raster. Das Ergebnis ist mit test geprüft: { value, result } (result = Rückgabe von test), null = auch mit max nicht.
// Wo die Annahme nicht gilt (Prüfrunde 10.12.2026):
// - breaks: Werte, an denen sie bricht (Fundament: Schichtgrenzen und GWS – unter einer festen Schicht kann eine
//   weichere folgen). Gesucht wird dann Abschnitt für Abschnitt, im ersten mit einem Treffer der kleinste.
// - linear: nach dem Treffer alle kleineren Rasterwerte der Reihe nach prüfen (Stützmauer: eine tiefere Nocke oder ein
//   längerer Sporn kann Kippen bzw. Gleiten auch verschlechtern). Kostet höchstens so viele Rechnungen wie der Treffer weit weg ist.
// full: jeden Rasterwert von unten prüfen, ohne Sprünge. Für Grössen, bei denen nur ein schmales Fenster erfüllt
// (Schubnocke: tiefer hilft dem Gleiten, schadet aber dem Kippen, weil der Erdwiderstand unter der Kippachse die Mauer
// nach vorn dreht – Entscheid 21.12.2026); die Sprünge 0, 1, 3, 7, … übersprangen das Fenster.
export function gridSearch(v0, step, max, test, { breaks = [], linear = false, full = false } = {}) {
  if (!fin(v0) || !(step > 0) || !fin(max) || typeof test !== 'function') return null;
  const first = round6(Math.floor(v0 / step + 1e-9) * step + step);
  if (first > max + 1e-9) return null;
  const iMax = Math.max(0, Math.ceil((max - first) / step - 1e-9));
  const at = (i) => Math.min(max, round6(first + i * step));
  // Abschnitte: ab einem Bruch b beginnt ein neuer mit dem ersten Rasterwert ≥ b
  const cuts = [...new Set((Array.isArray(breaks) ? breaks : []).filter(fin)
    .map((b) => Math.ceil(round6((b - first) / step) - 1e-9))
    .filter((i) => i > 0 && i <= iMax))].sort((a, b) => a - b);
  if (cuts.length) {
    const bounds = [0, ...cuts, iMax + 1];
    for (let k = 0; k + 1 < bounds.length; k++) {
      const lo = bounds[k];
      const hi = bounds[k + 1] - 1;
      const hit = gridSearch(at(lo) - step, step, at(hi), test, { linear, full });
      if (hit) return hit;
    }
    return null;
  }
  const run = (i) => {
    let r = null;
    try {
      r = test(at(i));
    } catch (error) {
      r = null;
    }
    return r && r.ok ? r : null;
  };
  if (full) {
    for (let i = 0; i <= iMax; i++) {
      const r = run(i);
      if (r) return { value: at(i), result: r };
    }
    return null;
  }
  let bad = -1;
  let good = null;
  let goodR = null;
  const failed = new Set();
  for (let i = 0; ; i = Math.min(iMax, 2 * i + 1)) {
    const r = run(i);
    if (r) {
      good = i;
      goodR = r;
      break;
    }
    failed.add(i);
    bad = i;
    if (i >= iMax) break;
  }
  if (good === null) return null;
  if (linear) {
    for (let i = 0; i < good; i++) {
      if (failed.has(i)) continue;
      const r = run(i);
      if (r) return { value: at(i), result: r };
    }
    return { value: at(good), result: goodR };
  }
  while (good - bad > 1) {
    const mid = Math.floor((bad + good) / 2);
    const r = run(mid);
    if (r) {
      good = mid;
      goodR = r;
    } else bad = mid;
  }
  return { value: at(good), result: goodR };
}

// ---------------------------------------------------------------- Stützmauer

export const WALL_STEP = 5; // cm
export const WALL_KEY_MIN = 20; // cm, kleinste Tiefe einer neuen Schubnocke

const GAPING_PENALTY = 1e6;

export function suggestWall(model, evaluate) {
  if (!model || model.mode !== 'wall' || !model.wall || typeof evaluate !== 'function') return null;
  let base = null;
  try {
    base = evaluate(model);
  } catch (error) {
    base = null;
  }
  if (!base || base.ok || !Array.isArray(base.failed) || !base.failed.length) return null;
  const w = model.wall;
  const num = (v) => (fin(v) ? v : 0);
  const hW = num(w.hW);
  const cmMax = LIMITS.cm[1];
  const added = (r) => (r && fin(r.concrete) && fin(base.concrete) ? Math.max(0, r.concrete - base.concrete) : null);
  const options = [];
  // Klafft die Sohlfuge erst mit der Änderung (e > b/6), kommt die Option nach allen anderen erfüllten und sagt es
  // (Prüfrunde 5, O3: ein langer Sporn erfüllte Kippen und Gleiten, die Resultierende lag dann ausserhalb des Kerns)
  const push = (option) => {
    const concrete = option.ok ? added(option.check) : null;
    const gaping = Boolean(option.ok && option.check && option.check.gaping === true && base.gaping !== true);
    const cost = option.ok ? (gaping ? GAPING_PENALTY : 0) + (concrete ?? Math.abs(option.value - option.value0) / 100) : Infinity;
    options.push({ ...option, concrete, gaping, cost });
  };
  // Ferse bzw. Sporn länger: bis 3 · h_W (mindestens 1 m mehr)
  const longer = (kind, field, shift) => {
    const v0 = num(w[field]);
    const make = (v) => {
      const m = clone(model);
      m.wall[field] = v;
      if (shift && num(m.wall.keyT) > 0) m.wall.keyX = round6(num(m.wall.keyX) + (v - v0));
      return m;
    };
    const max = Math.min(cmMax, Math.max(v0 + 100, 3 * hW));
    const hit = gridSearch(v0, WALL_STEP, max, (v) => evaluate(make(v)), { linear: true });
    if (!hit) {
      push({ kind, ok: false, field, value: max, value0: v0, patch: null, check: null });
      return;
    }
    const m = make(hit.value);
    const patch = { [`wall.${field}`]: hit.value };
    if (m.wall.keyX !== w.keyX) patch['wall.keyX'] = m.wall.keyX;
    push({ kind, ok: true, field, value: hit.value, value0: v0, patch, check: hit.result });
  };
  longer('heel', 'bR', false);
  longer('toe', 'bL', true);
  // Schubnocke gegen Gleiten: vorhandene tiefer, sonst eine neue unter der Wand (vorn bündig mit der Wand)
  if (base.failed.includes('sliding')) {
    const has = num(w.keyT) > 0 && num(w.keyB) > 0;
    const keyB = has ? num(w.keyB) : Math.max(30, Math.round((0.6 * num(w.bW)) / WALL_STEP) * WALL_STEP);
    const keyX = has ? num(w.keyX) : num(w.bL);
    const t0 = has ? num(w.keyT) : 0;
    // eine neue Nocke mindestens WALL_KEY_MIN tief (5 cm unter der Sohle wären keine Nocke)
    const from = has ? t0 : WALL_KEY_MIN - WALL_STEP;
    const make = (t) => {
      const m = clone(model);
      Object.assign(m.wall, { keyT: t, keyB, keyX });
      return m;
    };
    const max = Math.min(cmMax, t0 + 150);
    const hit = gridSearch(from, WALL_STEP, max, (t) => evaluate(make(t)), { full: true });
    // ohne Schicht vor der Mauer gibt es keinen Erdwiderstand, über den die Nocke hält (Prüfrunde 5, O4)
    const noPassive = !(Array.isArray(model.layers) && model.layers.some((layer) => layer && layer.side === 'passive'));
    if (!hit) push({ kind: 'key', ok: false, value: max, value0: t0, keyB, keyX, noPassive, patch: null, check: null });
    else push({ kind: 'key', ok: true, value: hit.value, value0: t0, keyB, keyX, patch: { 'wall.keyT': hit.value, 'wall.keyB': keyB, 'wall.keyX': keyX }, check: hit.result });
  }
  options.sort((a, c) => a.cost - c.cost);
  return { failed: base.failed, S: base.S, F: base.F, options };
}

// ---------------------------------------------------------------- Fundament tiefer

export function suggestFootingDepth(model, computeFooting) {
  if (!model || model.mode !== 'footing' || !model.footing || typeof computeFooting !== 'function') return null;
  const f = model.footing;
  if (!fin(f.t) || !fin(f.b)) return null;
  const base = footingCheck(computeFooting, model);
  if (!base || base.ok || !base.ft.verdict) return null;
  const t0 = f.t;
  const max = Math.min(LIMITS.footT[1], t0 + Math.max(3, 2 * f.b));
  // Schichtgrenzen und GWS: dort kann die Tragfähigkeit mit grösserer Tiefe wieder sinken (feste über weicher Schicht)
  const breaks = [];
  let z = 0;
  for (const layer of Array.isArray(model.layers) ? model.layers : []) {
    if (!layer || layer.side === 'passive' || !fin(layer.h)) continue;
    z += layer.h;
    breaks.push(z);
  }
  if (fin(model.gws)) breaks.push(model.gws);
  const hit = gridSearch(t0, SUGGEST.step, max, (t) => {
    const m = clone(model);
    m.footing.t = t;
    return footingCheck(computeFooting, m);
  }, { breaks });
  if (!hit) return { ok: false, t: null, t0, max, patch: null };
  const v = hit.result.ft.verdict;
  return { ok: true, t: hit.value, t0, eta: v.eta, E: v.E, R: v.R, patch: { 'footing.t': hit.value } };
}

// ---------------------------------------------------------------- Erddruck: Einbindetiefe für E_ph / E_ah

export function suggestEmbedment(model, evaluate) {
  if (!model || model.mode !== 'earth' || !fin(model.T) || typeof evaluate !== 'function') return null;
  let base = null;
  try {
    base = evaluate(model);
  } catch (error) {
    base = null;
  }
  if (!base || base.ok) return null;
  const T0 = model.T;
  const H = fin(model.H) ? model.H : 1;
  const max = Math.min(LIMITS.depth[1], T0 + Math.max(3, 2 * H));
  const hit = gridSearch(T0, SUGGEST.step, max, (T) => {
    const m = clone(model);
    m.T = T;
    return evaluate(m);
  });
  // withWater: Verhältnis mit Wasserdruck (E_ph / E_ah,ges), wie Kopf und Karte es bezeichnen
  if (!hit) return { ok: false, T: null, T0, max, required: base.required, withWater: Boolean(base.withWater), patch: null };
  return { ok: true, T: hit.value, T0, value: hit.result.value, required: hit.result.required, withWater: Boolean(hit.result.withWater), patch: { T: hit.value } };
}
