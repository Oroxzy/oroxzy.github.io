// Lösungsvorschläge, wenn ein Nachweis nicht erfüllt ist (Wunsch vom 10.12.2026: „die Software nennt automatisch
// Lösungen, wenn etwas nicht stimmt“). Je Vorschlag wird genau eine Grösse verändert (Fundament: ein Weg) und mit dem Rechenkern
// geprüft, bis der Nachweis knapp erfüllt ist; Werte auf 5 cm bzw. 1 : n auf 0.05 gerundet (zur sicheren Seite) und mit dem
// gerundeten Wert nachgerechnet. Ohne DOM; die Rechenkerne kommen als Argument (computeSlope, computeFooting).
//
//   suggestSlope(model, computeSlope, { pause, progress }) → Promise<SlopeSuggest | null>
//     null: kein Ergebnis oder der Nachweis ist erfüllt. Sonst { F, Freq, design, options: [Option], evaluations }:
//     Option = { kind: 'flatter' | 'berm' | 'load' | 'water', ok, F, patch, … } – space: so viel wird die Böschung länger [m]
//       flatter: alle Böschungsteile flacher, je Teil n → k·n (Bermen bleiben), parts: [{ nr, angle, n, angle0, n0 }], space;
//                only = Nummer des obersten Teils, wenn es genügt, nur ihn flacher zu machen (parts nennt dann nur ihn);
//                ok = false: auch mit der flachsten erlaubten Neigung (5°) nicht erfüllt (F bei 5°)
//       berm:    eine Berme mehr, z und b, space = b (Wunsch vom 30.12.2026: „warum werden nicht erst bermen eingebaut“);
//                ok = false: reason 'narrow' (auch wide breit nicht erfüllt), 'body' (der massgebende Gleitkörper berührt keine
//                der Bermen) oder 'infinite' (F∞ hängt nur an der Neigung); fehlt bei drei Bermen und in Teilen unter 2 m Höhe
//       load:    Auflast weiter von der Kante weg, d und d0; ok = false: d = null auch ohne Auflast nicht, sonst auch mit d nicht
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
//       ok = false: value = grösstes gerechnetes Mass; short: mehr lässt sich mit den eingegebenen Schichten nicht rechnen
//       (evaluate gibt null), value = null: gar nichts davon. Unter 30 cm Fundamentbreite gibt es keine neue Nocke.
//   suggestWallSite(model, evaluate) → { …WallSuggest, D, q } | null (Wunsch vom 30.12.2026: Vorschläge, die auf
//     der Baustelle gehen). Die Optionen von suggestWall, dazu drain (gws auf die Geländehöhe vorn), fill (Kies bis UK Fundament),
//     drainFill und, wenn davon keine genügt, pack (parts: 'drain' | 'fill' | 'key', dazu die Ferse, wenn value > value0).
//     Zusätzlich je Option: rank (0 Mauer bleibt gleich, 1 Mauer ändert sich, 2 Sohlfuge klafft, 9 reicht nicht), stays (Mauer
//     bleibt gleich), big (Mass unüblich, steht grau), soil und concrete (Aushub und Beton in m³/m), space (mehr Platz in m), pit (Baugrube für den Kies).
//     Texte: app.js wallSuggestItems
//   suggestEmbedment(model, evaluate) → { ok, T, T0, value, required, patch } | null: Erddruck mit passiver Seite,
//     kleinste Einbindetiefe T auf 5 cm, bei der E_ph / E_ah ≥ erforderlich ist und mindestens 0.30 m weit (oder bis zum Ende der Suche) bleibt; evaluate(model) → { ok, value, required } | null
//     bandTo: etwas tiefer als bandTo ist der Nachweis nicht mehr erfüllt (weiche Schicht unter der festen), sonst null
//     ok = false: bis T = max nicht erfüllt; limited sagt, warum es unter max nicht weitergeht: 'layers' (die Schichten
//     enden dort, „Unterste Schicht fortsetzen“ ist aus) | 'coef' (Beiwert einer Schicht darunter nicht definiert) | null
//   suggestFreeStanding(model, evaluate) → { ok, T, T0, share, value, required, bandTo, patch } | { ok: false, share, max, limited } | null: Tiefe der
//     frei stehenden Wand (Momente um den Wandfuss, dazu 20 %); evaluate liefert dafür auch hold und tip (kNm/m), auch ohne Verhältnis (value null)
//   suggestEarthWays(model, evaluate) → { deeper, free, share, dig, strip, load, water, heave } | null: alle Wege beim Erddruck
//   gridSearch(v0, step, max, test) → { value, result } | null: kleinster Wert auf dem Raster über v0 (siehe unten)
//   suggestFooting(model, computeFooting) → FootingSuggest | null (Vorschläge wie auf der Baustelle, 30.12.2026)
//     null: kein Ergebnis, ohne Last oder alles erfüllt. Sonst { options: [Option], strip, from, s0, layer0, inclined,
//     surcharge, slid, down, tips, steep, centredEta }, beste zuerst (ohne „Achtung“, weiche Schicht darunter zuletzt, sonst am wenigsten Aushub und
//     Beton). Jede Option erfüllt Grundbruch, klaffende Fuge und Gleiten mit dem Mehrgewicht des Fundaments in V_G:
//       shift: unter die Last rücken (moveB, moveL) · side: nur auf der Lastseite breiter bzw. mittig und breiter (size, grow,
//       centred) · long: Last in der Mitte, nur die längere Seite länger · width: breiter (Rechteck: b und l) · depth: tiefer
//       Option = { kind, b, l, t, eb, el, VG, weight, volume (m³, Streifen m³/m), eta, s, layer, patch, cautions, rank }
//       cautions: weak (weiche Schicht darunter trägt nicht), water, pit (Baugrube), wide
import { clone, emptyModel, LIMITS, isBeamWall, suggestAnchors, resizeAnchors, nextId } from './model.js';

const DEG = Math.PI / 180;
export const SUGGEST = Object.freeze({
  step: 0.05, // Rundung: Breite und Grundwasser auf 5 cm, 1 : n auf 0.05
  slopeK: [1.15, 1.35, 1.6, 2, 2.6, 3.4, 4.5, 6, 8, 11], // Faktoren auf n beim Abtasten (flacher)
  waterK: [0.25, 0.5, 1, 1.5, 2, 3], // Absenkung in Vielfachen von H beim Abtasten
  bisect: 6, // Halbierungen der Böschung (je eine Rechnung des Kerns)
  bumps: 6, // gerundeter Wert reicht nicht: so oft um einen Schritt weiter
  bermAt: [1 / 2, 2 / 3, 1 / 3], // Berme auf diesen Anteilen der Höhe des Böschungsteils
  bermStep: 0.25, // Raster der Bermenbreite, kleinste Breite bermMin
  bermMin: 1,
  bermPart: 2, // Teile unter dieser Höhe bekommen keine Berme
  topK: [1, 1.3, 1.7, 2.3, 3.2], // nur der oberste Teil: Faktoren auf das n des Vorschlags mit allen Teilen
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
  if (!v || !fin(v.F) || !fin(v.Freq)) return null;
  const body = sl.governs === 'free' ? sl.free : sl.governs === 'circle' ? sl.circle : null;
  return {
    F: v.F,
    Freq: v.Freq,
    ok: !!v.ok && !v.open, // open: ebene Fuge unter der Grenze, kein ✓
    governs: sl.governs,
    from: body && body.exit ? body.exit.y : null, // Höhe des massgebenden Gleitkörpers: Austritt bis Eintritt
    to: body && body.entry ? body.entry.y : null,
  };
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

// Faktor k, bei dem auch der steilste Teil die untere Grenze 5° erreicht; flachere Teile bleiben vorher bei 5° stehen
// (flatterModel). Bis 30.12.2026 endete die Suche beim flachsten Teil: unten 1 : 8, oben 1 : 1.5 gab „auch mit 5° nicht erfüllt“
function maxFlatter(model) {
  const tanMin = Math.tan(limitAngle * DEG);
  return Math.max(...partAngles(model).filter((a) => a !== null).map((a) => Math.tan(a * DEG) / tanMin));
}

const bermsOf = (model) => (Array.isArray(model.slope.berms) ? model.slope.berms : []);

// Waagrechte Länge der Böschung vom Fuss bis zur Krone, mit den Bermen
function slopeLength(model) {
  const berms = bermsOf(model);
  const levels = [0, ...berms.map((b) => b.z), model.H];
  const parts = partAngles(model).map((a, i) => (levels[i + 1] - levels[i]) * nOf(a === null ? model.slope.angle : a));
  return [...parts, ...berms.map((b) => b.b)].reduce((s, x) => s + x, 0);
}

// Nur der oberste Teil flacher (Raster 1 : n auf 0.05): liegt der Bruch ganz oben, braucht das viel weniger Platz als alles flacher.
// flat: Vorschlag mit allen Teilen; sein n genügt meist auch hier, sonst weiter (SUGGEST.topK), solange es weniger Platz braucht als flat
// und F noch steigt. → Vorschlag nur mit dem obersten Teil oder null
async function onlyTopPart(model, flat, check) {
  const last = bermsOf(model).length - 1;
  if (last < 0) return null;
  const angles = partAngles(model);
  const angle0 = angles[last + 1] === null ? model.slope.angle : angles[last + 1];
  const topAt = (i) => {
    const m = clone(model);
    m.slope.berms[last].angle = angleOf(i * SUGGEST.step);
    return m;
  };
  const like = flat.parts.find((p) => p.nr === last + 2) || flat.parts[0]; // „wie β“: der oberste Teil folgt Teil 1
  const start = Math.round(like.n / SUGGEST.step);
  let lo = Math.floor(nOf(angle0) / SUGGEST.step + 1e-6);
  let hi = null;
  let F = null;
  let below = null; // F beim letzten Versuch, der nicht reicht
  const test = async (i) => {
    const r = await check(topAt(i));
    if (r && r.ok) {
      hi = i;
      F = r.F;
    } else {
      lo = i;
      below = r ? r.F : null;
    }
  };
  for (const k of SUGGEST.topK) {
    let i = Math.ceil(k * start);
    if (hi !== null || i <= lo) continue;
    while (k > 1 && i > lo && (angleOf(i * SUGGEST.step) < limitAngle || slopeLength(topAt(i)) - slopeLength(model) > flat.space + 1e-6)) i -= 1;
    if (i <= lo || angleOf(i * SUGGEST.step) < limitAngle) break;
    const before = below;
    await test(i);
    if (hi === null && (below === null || (before !== null && below < 1.002 * before))) break; // der Bruch liegt nicht im obersten Teil
  }
  if (hi === null) return null;
  if (hi - lo > 1) await test(hi - 1); // meist reicht ein Schritt steiler nicht mehr
  while (hi - lo > 1) await test(Math.floor((lo + hi) / 2));
  const n = round6(hi * SUGGEST.step);
  const angle = angleOf(n);
  const space = round6(slopeLength(topAt(hi)) - slopeLength(model));
  return { ...flat, F, space, only: last + 2, parts: [{ nr: last + 2, angle, n, angle0, n0: nOf(angle0) }], patch: { [`slope.berms.${last}.angle`]: angle } };
}

// Eine Berme mehr: im höchsten Böschungsteil, dessen Berme den massgebenden Gleitkörper träfe, auf ½, ⅔ oder ⅓ seiner Höhe; reicht sie
// dort nicht, im nächsten. Die Neigung bleibt. Breite ab 1 m im Raster 25 cm, höchstens H. Liegt der Gleitkörper ganz unter oder über einer Berme, bleibt er mit
// ihr derselbe, F kann nicht steigen: Solche Höhen werden nicht gerechnet
async function anotherBerm(model, base, check) {
  const berms = bermsOf(model);
  if (berms.length >= LIMITS.berms || !fin(model.H)) return null;
  if (base.governs === 'infinite') return { kind: 'berm', ok: false, reason: 'infinite', F: base.F, patch: null };
  if (!fin(base.from) || !fin(base.to)) return null;
  const levels = [0, ...berms.map((b) => b.z), model.H];
  const parts = levels.slice(1).map((y1, i) => {
    const h = y1 - levels[i];
    const heights = SUGGEST.bermAt.map((t) => round6(Math.round((levels[i] + t * h) / SUGGEST.step) * SUGGEST.step));
    return { i, h, heights: heights.filter((z) => z > base.from + 1e-6 && z < base.to - 1e-6) };
  }).filter((p) => p.heights.length).sort((a, c) => c.h - a.h);
  if (!parts.length) return { kind: 'berm', ok: false, reason: 'body', more: berms.length > 0, F: base.F, patch: null };
  const tall = parts.filter((p) => p.h >= SUGGEST.bermPart - 1e-9);
  if (!tall.length) return null;
  const withBerm = (i, z, b) => {
    const m = clone(model);
    const angle = i === 0 ? null : berms[i - 1].angle ?? null; // über der neuen Berme so steil wie darunter
    m.slope.berms = [...m.slope.berms.slice(0, i), { z, b, angle }, ...m.slope.berms.slice(i)];
    return m;
  };
  const wide = Math.max(SUGGEST.bermMin, Math.ceil(model.H / SUGGEST.bermStep) * SUGGEST.bermStep);
  let best = null;
  let most = null;
  for (const { i, z } of tall.flatMap((p) => p.heights.map((y) => ({ i: p.i, z: y })))) {
    if (best && best.i !== i) break;
    // spätere Höhen nur, wenn sie mit höchstens der besten Breite auskommen
    let hi = best ? best.b : wide;
    const r = await check(withBerm(i, z, hi));
    if (r && (most === null || r.F > most)) most = r.F;
    if (!r || !r.ok) continue;
    let F = r.F;
    let lo = SUGGEST.bermMin - SUGGEST.bermStep;
    while (hi - lo > SUGGEST.bermStep + 1e-9) {
      const b = Math.round((lo + hi) / 2 / SUGGEST.bermStep) * SUGGEST.bermStep;
      const s = await check(withBerm(i, z, b));
      if (s && s.ok) {
        hi = b;
        F = s.F;
      } else lo = b;
    }
    if (!best || hi < best.b - 1e-9 || F > best.F) best = { i, z, b: hi, F };
  }
  if (best) return { kind: 'berm', ok: true, F: best.F, z: best.z, b: best.b, space: best.b, patch: { 'slope.berms': withBerm(best.i, best.z, best.b).slope.berms } };
  return most === null ? null : { kind: 'berm', ok: false, reason: 'narrow', more: berms.length > 0, F: most, wide, patch: null };
}

// Auflast weiter von der Kante weg: zuerst ganz ohne Auflast, dann der kleinste Abstand auf dem 5-cm-Raster, höchstens 2·H mehr
async function loadFurther(model, base, check) {
  if (!fin(model.q) || !(model.q > 0) || !fin(model.H)) return null;
  const d0 = fin(model.slope.qDist) ? model.slope.qDist : 0;
  const bare = clone(model);
  bare.q = 0;
  const free = await check(bare);
  if (!free) return null;
  // ohne Auflast nicht erfüllt: nur sagen, wenn sie überhaupt eine Rolle spielt
  if (!free.ok) return free.F > 1.002 * base.F ? { kind: 'load', ok: false, F: free.F, d: null, d0, patch: null } : null;
  const at = (i) => round6((Math.floor(d0 / SUGGEST.step + 1e-9) + i) * SUGGEST.step);
  const iMax = Math.min(Math.ceil((2 * model.H) / SUGGEST.step), Math.floor((LIMITS.qDist[1] - d0) / SUGGEST.step));
  const test = async (i) => {
    const m = clone(model);
    m.slope.qDist = at(i);
    return check(m);
  };
  let bad = 0;
  let good = null;
  let F = null;
  for (let i = Math.min(2, iMax); i > bad; i = Math.min(iMax, 2 * i)) {
    const r = await test(i);
    if (!r) return null;
    F = r.F;
    if (r.ok) {
      good = i;
      break;
    }
    bad = i;
  }
  if (good === null) return bad > 0 ? { kind: 'load', ok: false, F, d: at(bad), d0, patch: null } : null;
  while (good - bad > 1) {
    const mid = Math.floor((bad + good) / 2);
    const r = await test(mid);
    if (r && r.ok) {
      good = mid;
      F = r.F;
    } else bad = mid;
  }
  return { kind: 'load', ok: true, F, d: at(good), d0, patch: { 'slope.qDist': at(good) } };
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
        if (cand.parts.every((p) => p.angle <= limitAngle + 1e-9) && extra > 0) break;
        const r = await check(cand.model);
        if (r && r.ok) {
          found = { ...cand, F: r.F };
          extraOk = extra;
        }
      }
      // ein Schritt steiler reicht auch? (Halbieren auf 1 % plus Aufrunden kann einen Schritt zu viel geben)
      for (let down = extraOk - 1; found && down >= extraOk - SUGGEST.bumps; down--) {
        const cand = flatterModel(model, hi, down);
        // (ein Teil, der schon mit 5° eingegeben ist, bleibt dabei)
        if (cand.parts.some((p) => p.angle0 > limitAngle + 1e-9 && !(p.n > p.n0 + 1e-9))) break;
        const r = await check(cand.model);
        if (!r || !r.ok) break;
        found = { ...cand, F: r.F };
      }
      if (found) {
        const patch = {};
        found.parts.forEach((p) => {
          patch[p.nr === 1 ? 'slope.angle' : `slope.berms.${p.nr - 2}.angle`] = p.angle;
        });
        const flat = { kind: 'flatter', ok: true, F: found.F, parts: found.parts, space: round6(slopeLength(found.model) - slopeLength(model)), patch };
        const top = await onlyTopPart(model, flat, check);
        options.push(top && top.space < flat.space + 1e-6 ? top : flat); // gleich viel: Die unteren Teile stehen schon bei 5°
      }
    } else if (atLimit) {
      options.push({ kind: 'flatter', ok: false, F: atLimit.F, parts: flatterModel(model, kMax).parts, patch: null });
    }
  }

  // 2. eine Berme mehr, 3. Auflast weiter weg
  for (const option of [await anotherBerm(model, base, check), await loadFurther(model, base, check)]) if (option) options.push(option);

  // 4. Grundwasser tiefer (nur mit Grundwasser): erst ohne Wasser prüfen, dann abtasten und halbieren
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

// Vorschläge wie auf der Baustelle (Entscheid des Nutzers vom 30.12.2026). Annahmen:
const FOOTING_SITE = Object.freeze({
  gamma: 25, // kN/m³: Mehrgewicht wie voller Beton bis Oberkante Gelände (sichere Seite)
  slab: 0.3, // m: Dicke des Fundaments, wenn es auf dem Gelände steht (t = 0)
  wide: 4, // m: breiter ist ein einzelnes Fundament selten sinnvoll → Achtung
  pit: 1.5, // m: ab dieser Tiefe die Baugrube böschen oder spriessen → Achtung
  deep: 10, // m: weiter tiefer sucht der Vorschlag nicht
  ratio: 3, // nur in einer Richtung grösser: höchstens 3-mal so lang wie breit
  linear: 40, // so viele Stufen der Reihe nach, dann in Sprüngen
});

export function suggestFooting(model, computeFooting) {
  if (!model || model.mode !== 'footing' || !model.footing || typeof computeFooting !== 'function') return null;
  const f = model.footing;
  if (!fin(f.b) || !(f.b > 0) || !fin(f.t)) return null;
  const base = footingCheck(computeFooting, model);
  if (!base) return null;
  const outside = (base.ft.errors || []).some((e) => e && e.code === 'ftResultantOutside');
  // nicht erfüllt: Grundbruch, klaffende Fuge über die Hälfte, Gleiten oder β ≥ φ_d (footingCheck), oder die Resultierende liegt
  // ausserhalb der Sohle
  if (base.ok || !(base.ft.verdict || outside)) return null;
  const num = (v) => (fin(v) ? v : 0);
  const strip = f.shape === 'strip';
  const from = { b: f.b, l: strip ? 1 : fin(f.l) && f.l > 0 ? f.l : f.b, t: f.t, eb: num(f.eb), el: strip ? 0 : num(f.el) };
  const V = num(f.VG) + num(f.VQ);
  if (!(V > 0)) return null;
  const gws = fin(model.gws) ? model.gws : null;
  const q0 = num(model.q);
  const factor = (key, v) => (fin(f[key]) ? f[key] : v);
  const tanDelta = Math.tan(num(f.deltaR) * DEG);
  const body = (q) => q.b * q.l * Math.max(q.t, FOOTING_SITE.slab); // m³ bzw. m³/m
  const wet = (q) => (gws === null ? 0 : q.b * q.l * Math.max(0, q.t - gws));
  // Anteil der Last, der beim Verschieben stehen bleibt: Das Fundament wandert mit seinem Gewicht mit, die Stütze nicht
  const share = Math.max(0, V - FOOTING_SITE.gamma * body(from)) / V;
  const cm = (v) => (v <= 1e-9 ? 0 : round6(Math.ceil(v * 100 - 1e-6) / 100)); // Ausmitte auf cm aufgerundet
  const up = (v0, i) => round6((Math.floor(v0 / SUGGEST.step + 1e-9) + i) * SUGGEST.step);

  // Anteil der Bemessungslast, wenn das Gewicht G dazukommt: H und das Moment bleiben, tan δ und e nehmen um diesen Anteil ab
  const lighter = (VG, G) => {
    const Vd = factor('gammaG', 1.35) * VG + factor('gammaQ', 1.5) * num(f.VQ);
    return Vd / (Vd + factor('gammaG', 1.35) * G);
  };

  // Ein Kandidat mit dem Mehrgewicht in V_G (auf ganze kN aufgerundet), samt der Auflast q auf der neuen Fläche. e und δ_R bleiben,
  // obwohl sie mit dem Mehrgewicht etwas kleiner würden (sichere Seite; geneigte Sohle siehe run)
  const make = (change) => {
    const q = { ...from, ...change };
    const weight = Math.max(0, (body(q) - body(from)) * FOOTING_SITE.gamma - (wet(q) - wet(from)) * 10 + q0 * (q.b * q.l - from.b * from.l));
    const VG = weight > 1e-9 ? Math.ceil(num(f.VG) + weight - 1e-9) : num(f.VG);
    const footing = { ...f, b: q.b, t: q.t, eb: q.eb, VG };
    if (!strip) Object.assign(footing, { l: q.l, el: q.el });
    return { q, VG, weight: VG - num(f.VG), model: { ...model, footing } };
  };
  const fits = (q, VG) => q.b <= LIMITS.footB[1] && q.l <= LIMITS.footL[1] && q.t <= LIMITS.footT[1] && VG <= LIMITS.footV[1];
  // ohne Setzung (sie kostet Zeit und zählt für den Nachweis nicht); sie kommt am Schluss dazu
  const bare = (c) => ({ ...c.model, footing: { ...c.model.footing, zs: null } });
  let tips = false; // ein Weg fiel nur weg, weil das Fundament die geneigte Sohle hinunter gleiten würde
  const run = (change) => {
    const c = change ? make(change) : null;
    if (!c || !fits(c.q, c.VG)) return null;
    const m = bare(c);
    const r = footingCheck(computeFooting, m);
    if (!r || !r.ok) return null;
    // Geneigte Sohle: Mit dem Mehrgewicht wird δ_R kleiner, das Fundament kann die Sohle hinunter gleiten. Beide müssen halten
    if (tanDelta > 0 && num(f.alpha) > 0 && c.weight > 0) {
      const deltaR = Math.atan(tanDelta * lighter(num(f.VG), c.weight)) / DEG;
      const less = footingCheck(computeFooting, { ...m, footing: { ...m.footing, deltaR } });
      if (!less || !less.ok) {
        tips = true;
        return null;
      }
    }
    c.nr = r.ft.soil ? r.ft.soil.nr : null;
    return c;
  };
  // Kleinste Stufe 1 … n, die alles erfüllt: die ersten der Reihe nach, dann Sprünge und Halbieren
  const smallest = (n, at) => {
    const all = Math.min(n, FOOTING_SITE.linear);
    for (let i = 1; i <= all; i++) {
      const c = run(at(i));
      if (c) return c;
    }
    let lo = all;
    let hi = null;
    let hit = null;
    for (let i = Math.min(n, 2 * all); lo < n; i = Math.min(n, 2 * i)) {
      hit = run(at(i));
      if (hit) {
        hi = i;
        break;
      }
      lo = i;
    }
    if (!hit) return null;
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      const c = run(at(mid));
      if (c) {
        hi = mid;
        hit = c;
      } else lo = mid;
    }
    return hit;
  };
  const steps = (v0, max) => Math.max(0, Math.floor(max / SUGGEST.step + 1e-9) - Math.floor(v0 / SUGGEST.step + 1e-9));

  // Weichere Schicht unter der Sohle: Ersatzfundament auf ihrer Oberkante, waagrecht, Lastausbreitung 2 : 1 (b + d, l + d), dazu das
  // Gewicht des Bodens darauf (unter der Sohle auf der ganzen Fläche, darüber mit q neben dem Fundament). H bleibt gleich und greift d
  // höher an. Gibt die ungünstigste Schicht zurück, die das nicht trägt (eta null: ohne Festigkeit)
  const layers = (Array.isArray(model.layers) ? model.layers : []).filter((x) => x && x.side !== 'passive' && fin(x.h));
  const soil = (z1, z2) => { // kN/m² zwischen zwei Tiefen, unter dem Grundwasser mit Auftrieb
    let z = 0;
    let sum = gws === null ? 0 : -10 * Math.max(0, z2 - Math.max(z1, gws));
    layers.forEach((x, i) => {
      const end = i === layers.length - 1 ? Infinity : z + x.h;
      sum += num(x.gamma) * Math.max(0, Math.min(z2, end) - Math.max(z1, z));
      z += x.h;
    });
    return sum;
  };
  const weaker = (c) => {
    let worst = null;
    let top = 0;
    layers.forEach((layer, i) => {
      const d = top - c.q.t;
      if (d > 1e-9 && d < 3 * Math.min(c.q.b, strip ? c.q.b : c.q.l) && top <= LIMITS.footT[1]) {
        const B = c.q.b + d;
        const Lx = strip ? 1 : c.q.l + d;
        const G = soil(c.q.t, top) * B * Lx + (soil(0, c.q.t) + q0) * (B * Lx - c.q.b * c.q.l);
        const k = lighter(c.VG, G);
        const footing = {
          ...c.model.footing, b: B, t: top, VG: c.VG + G, zs: null, alpha: 0,
          deltaR: Math.atan(tanDelta * k) / DEG, eb: (c.q.eb + d * tanDelta) * k,
        };
        if (!strip) Object.assign(footing, { l: Lx, el: c.q.el * k });
        const r = footingCheck(computeFooting, { ...c.model, footing });
        const failed = r && (r.ft.errors || []).some((e) => e && (e.code === 'ftNoStrength' || e.code === 'ftResultantOutside'));
        const eta = failed ? null : r && r.ft.verdict ? r.ft.verdict.eta : NaN;
        if ((failed || eta > 1) && (!worst || (worst.eta !== null && (failed || eta > worst.eta)))) worst = { code: 'weak', nr: i + 1, depth: d, eta };
      }
      top += layer.h;
    });
    return worst;
  };

  const settlement = (ft) => (ft && ft.settlement && fin(ft.settlement.sCm) ? ft.settlement.sCm : null);
  const options = [];
  const push = (kind, c, extra = {}, weak = c && weaker(c)) => {
    if (!c) return;
    const r = footingCheck(computeFooting, c.model);
    if (!r || !r.ok) return;
    const { q } = c;
    const cautions = [];
    if (weak) cautions.push(weak);
    if (kind === 'depth' && gws !== null && q.t > gws + 1e-9) cautions.push({ code: 'water', depth: q.t - gws });
    if (kind === 'depth' && q.t > FOOTING_SITE.pit + 1e-9 && !(from.t > FOOTING_SITE.pit + 1e-9)) cautions.push({ code: 'pit', t: q.t });
    if (kind !== 'depth' && kind !== 'shift' && (strip ? q.b : Math.min(q.b, q.l)) > FOOTING_SITE.wide + 1e-9) cautions.push({ code: 'wide' });
    const patch = {};
    for (const key of strip ? ['b', 't', 'eb'] : ['b', 'l', 't', 'eb', 'el']) if (q[key] !== from[key]) patch[`footing.${key}`] = q[key];
    if (c.VG !== num(f.VG)) patch['footing.VG'] = c.VG;
    options.push({
      kind, ...q, ...extra, VG: c.VG, weight: c.weight, patch, cautions,
      volume: kind === 'depth' ? q.b * q.l * (q.t - from.t) : body(q) - body(from), // m³ Aushub und Beton, beim Streifen m³/m
      eta: r.ft.verdict.eta, s: settlement(r.ft), layer: r.ft.soil ? r.ft.soil.nr : null,
    });
  };

  // Unter die Last rücken (kein zusätzlicher Beton): beide Richtungen zugleich in Stufen von 5 cm, zuletzt genau mittig. Höchstens um die
  // halbe Seite, sonst stünde eine Stütze aus der Mitte neben dem Fundament
  const eccentric = from.eb > 0 || from.el > 0;
  if (eccentric && share > 0) {
    const most = [[from.eb, from.b], [from.el, from.l]].map(([e, side]) => Math.min(e / share, round6(Math.floor(side / 2 / SUGGEST.step + 1e-9) * SUGGEST.step)));
    push('shift', smallest(Math.ceil(Math.max(...most) / SUGGEST.step - 1e-9), (i) => {
      const [moveB, moveL] = most.map((v) => Math.min(v, i * SUGGEST.step));
      return { eb: cm(from.eb - moveB * share), el: cm(from.el - moveL * share), moveB: round6(moveB), moveL: round6(moveL) };
    }));
  }
  // Breiter in der Richtung mit der grösseren Ausmitte: zuerst nur auf der Lastseite (die Mitte rückt um die halbe Verbreiterung zur
  // Last); reicht das bis zur Mitte nicht, mittig unter der Last und breiter
  if (eccentric && share > 0) {
    const [size, ecc, limit] = strip || from.eb / from.b >= from.el / from.l ? ['b', 'eb', LIMITS.footB[1]] : ['l', 'el', LIMITS.footL[1]];
    const max = strip ? limit : Math.min(limit, FOOTING_SITE.ratio * from[size === 'b' ? 'l' : 'b']);
    const c = smallest(steps(from[size], max), (i) => {
      const v = up(from[size], i);
      return { [size]: v, [ecc]: cm(from[ecc] - ((v - from[size]) / 2) * share) };
    });
    if (c) push('side', c, { size, ecc, grow: round6(c.q[size] - from[size]), centred: ((c.q[size] - from[size]) / 2) * share >= from[ecc] - 1e-9 });
  } else if (!strip) {
    // Last in der Mitte: nur die längere Seite länger, die kürzere bleibt
    const [size, short] = from.l >= from.b ? ['l', from.b] : ['b', from.l];
    const limit = Math.min(FOOTING_SITE.ratio * short, size === 'l' ? LIMITS.footL[1] : LIMITS.footB[1]);
    const c = smallest(steps(from[size], limit), (i) => ({ [size]: up(from[size], i) }));
    if (c) push('long', c, { size, grow: round6(c.q[size] - from[size]) });
  }
  // Breiter, beim Rechteck auf allen Seiten im selben Verhältnis: die kürzere Seite auf 5 cm, die längere dazu aufgerundet (gleiches
  // Ergebnis, egal welche Seite als b eingegeben ist)
  if (strip) push('width', smallest(steps(from.b, LIMITS.footB[1]), (i) => ({ b: up(from.b, i) })));
  else {
    const [short, long] = from.b <= from.l ? ['b', 'l'] : ['l', 'b'];
    const max = Math.min(LIMITS.footB[1], (LIMITS[long === 'l' ? 'footL' : 'footB'][1] * from[short]) / from[long]);
    push('width', smallest(steps(from[short], max), (i) => {
      const v = up(from[short], i);
      return { [short]: v, [long]: ceilStep((v * from[long]) / from[short]) };
    }));
  }
  // Tiefer: Stufe um Stufe von oben, weil mehr Tiefe nicht immer hilft (feste über weicher Schicht, φ = 0 mit dem Mehrgewicht). Eine
  // schiefe Last trifft die tiefere Sohle um Δt · tan δ_R weiter aussen. Trägt eine weichere Schicht darunter nicht, weiter bis auf eine
  // Schicht, unter der alles trägt; gibt es keine, bleibt der erste Treffer mit „Achtung“
  if (base.ft.verdict) {
    const reach = Math.min(FOOTING_SITE.deep, Math.max(3, 2 * (strip ? from.b : Math.min(from.b, from.l))));
    const n = steps(from.t, Math.min(LIMITS.footT[1], ceilStep(from.t + reach)));
    let first = null;
    let nr = null;
    for (let i = 1; i <= n; i++) {
      const t = up(from.t, i);
      const c = run({ t, eb: tanDelta > 0 ? cm(from.eb + (t - from.t) * tanDelta) : from.eb });
      if (!c || (first && c.nr === nr)) continue; // in derselben Schicht kommt die weichere nur näher
      nr = c.nr;
      const weak = weaker(c);
      if (!first || !weak) first = { c, weak };
      if (!weak) break;
    }
    if (first) push('depth', first.c, {}, first.weak);
  }
  // Gleich breit wie einseitig: „auf der Lastseite“ entfällt, denn „breiter“ gilt auch, wenn die Last die Seite wechselt
  const wide = options.find((o) => o.kind === 'width');
  const side = options.findIndex((o) => o.kind === 'side' && wide && o.b === wide.b && o.l === wide.l);
  if (side >= 0) options.splice(side, 1);
  // beste zuerst: ohne „Achtung“, dann mit, zuletzt mit einer Schicht darunter, die nicht trägt; je am wenigsten Aushub und Beton
  const rank = (o) => (o.cautions.some((x) => x.code === 'weak') ? 2 : o.cautions.length ? 1 : 0);
  for (const o of options) o.rank = rank(o);
  options.sort((a, c) => a.rank - c.rank || round6(a.volume - c.volume));
  const centred = eccentric && !options.some((o) => o.kind === 'shift') ? footingCheck(computeFooting, bare(make({ eb: 0, el: 0 }))) : null;
  return {
    options, strip, from, s0: settlement(base.ft), layer0: base.ft.soil ? base.ft.soil.nr : null,
    inclined: tanDelta > 0, surcharge: q0 > 0 && options.some((o) => o.b * o.l > from.b * from.l + 1e-9), slid: Boolean(base.ft.sliding && base.ft.sliding.ok === false),
    down: Boolean(base.ft.sliding && base.ft.sliding.down), tips, steep: base.ft.slopeValid === false,
    // auch genau unter der Last nicht erfüllt: η dort (nur wenn es am Grundbruch liegt)
    centredEta: centred && centred.ft.verdict && centred.ft.verdict.eta > 1 ? centred.ft.verdict.eta : null,
  };
}

// ---------------------------------------------------------------- Raster-Suche (Stützmauer, Erddruck)

// Kleinster Wert v auf dem Raster step mit v0 < v ≤ max, für den test(v).ok gilt; angenommen wird, dass ein erfüllter
// Nachweis mit grösserem v erfüllt bleibt. Abtasten mit wachsenden Sprüngen (1, 2, 4, … Schritte), dann halbieren auf
// dem Raster. Das Ergebnis ist mit test geprüft: { value, result } (result = Rückgabe von test), null = auch mit max nicht.
// Wo die Annahme nicht gilt (Prüfrunde 10.12.2026):
// - breaks: Werte, an denen sie bricht (z. B. Schichtgrenzen und GWS – unter einer festen Schicht kann eine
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
export const WALL_KEY_WIDTH_MIN = 30; // cm, kleinste Breite einer neuen Schubnocke

// Grösster Rasterwert über v0 bis max, für den evaluate(make(v)) ein Ergebnis hat, oder null. Reicht die Mauer unter die
// eingegebenen Schichten („Unterste Schicht fortsetzen“ aus) oder in eine Schicht mit β > φ, gibt es keines: Das ist kein
// „nicht erfüllt“, und die Sprünge von gridSearch gingen dort an erfüllten Werten vorbei (Prüfung 30.12.2026).
// Angenommen ist: Was sich mit v rechnen lässt, lässt sich auch mit jedem kleineren Wert rechnen. Das gilt nicht, wenn das Gelände
// vorn steiler fällt als φ einer dünnen Schicht vor der Mauer; dort nennt der Text ein zu kleines Mass.
function reachable(v0, max, calc) {
  if (calc(max)) return max;
  const first = round6(Math.floor(v0 / WALL_STEP + 1e-9) * WALL_STEP + WALL_STEP);
  let lo = -1;
  let hi = Math.ceil((max - first) / WALL_STEP - 1e-9);
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (calc(first + mid * WALL_STEP)) lo = mid;
    else hi = mid;
  }
  return lo < 0 ? null : first + lo * WALL_STEP;
}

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
  const calc = (m) => {
    try {
      return evaluate(m);
    } catch (error) {
      return null;
    }
  };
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
  const has = num(w.keyT) > 0 && num(w.keyB) > 0;
  const width = num(w.bL) + num(w.bW) + num(w.bR);
  // Ferse bzw. Sporn länger: bis 3 · h_W (mindestens 1 m mehr)
  const longer = (kind, field, shift) => {
    const v0 = num(w[field]);
    const make = (v) => {
      const m = clone(model);
      m.wall[field] = v;
      if (shift && num(m.wall.keyT) > 0) m.wall.keyX = round6(num(m.wall.keyX) + (v - v0));
      return m;
    };
    const most = Math.min(cmMax, Math.max(v0 + 100, 3 * hW));
    const test = (v) => calc(make(v));
    // Ein Mass kann genügen und ein grösseres nicht (geneigte Sohle erreicht eine weichere Schicht, Kippachse an der Wand,
    // Auftrieb bei fallendem Gelände). Die Sprünge verkürzen darum nur den Weg: Nach ihrem Treffer zählt jeder kleinere
    // Rasterwert, ohne Treffer jeder bis zum grössten (gemeldet war „auch mit 1530 cm nicht erfüllt“, 400 cm genügten –
    // Prüfung 30.12.2026)
    const far = gridSearch(v0, WALL_STEP, reachable(v0, most, test), test) || { value: most };
    const hit = gridSearch(v0, WALL_STEP, far.value, test, { full: true });
    if (!hit) {
      const max = reachable(v0, most, test);
      push({ kind, ok: false, field, value: max, short: max !== most, value0: v0, patch: null, check: null });
      return;
    }
    const m = make(hit.value);
    const patch = { [`wall.${field}`]: hit.value };
    if (m.wall.keyX !== w.keyX) patch['wall.keyX'] = m.wall.keyX;
    push({ kind, ok: true, field, value: hit.value, value0: v0, patch, check: hit.result });
  };
  longer('heel', 'bR', false);
  longer('toe', 'bL', true);
  // Schubnocke gegen Gleiten: vorhandene tiefer, sonst eine neue unter der Wand (vorn bündig mit der Wand; ragte sie hinten
  // über das Fundament hinaus, hinten bündig mit ihm)
  if (base.failed.includes('sliding') && (has || width >= WALL_KEY_WIDTH_MIN)) {
    const keyB = has ? num(w.keyB) : Math.min(width, Math.max(WALL_KEY_WIDTH_MIN, Math.round((0.6 * num(w.bW)) / WALL_STEP) * WALL_STEP));
    const keyX = has ? num(w.keyX) : Math.max(0, Math.min(num(w.bL), round6(width - keyB)));
    const t0 = has ? num(w.keyT) : 0;
    // eine neue Nocke mindestens WALL_KEY_MIN tief (5 cm unter der Sohle wären keine Nocke)
    const from = has ? t0 : WALL_KEY_MIN - WALL_STEP;
    const make = (t) => {
      const m = clone(model);
      Object.assign(m.wall, { keyT: t, keyB, keyX });
      return m;
    };
    const most = Math.min(cmMax, t0 + 150);
    const max = reachable(from, most, (t) => calc(make(t)));
    const hit = max === null ? null : gridSearch(from, WALL_STEP, max, (t) => calc(make(t)), { full: true });
    // ohne Schicht vor der Mauer gibt es keinen Erdwiderstand, über den die Nocke hält (Prüfrunde 5, O4); mit dem Haken
    // „Passivprofil aus Aktivprofil“ gibt es ihn
    const noPassive = !model.passiveFromActive && !(Array.isArray(model.layers) && model.layers.some((layer) => layer && layer.side === 'passive'));
    if (!hit) push({ kind: 'key', ok: false, value: max, short: max !== most, value0: t0, keyB, keyX, noPassive, patch: null, check: null });
    else push({ kind: 'key', ok: true, value: hit.value, value0: t0, keyB, keyX, patch: { 'wall.keyT': hit.value, 'wall.keyB': keyB, 'wall.keyX': keyX }, check: hit.result });
  }
  options.sort((a, c) => a.cost - c.cost);
  return { failed: base.failed, S: base.S, F: base.F, options };
}

// ---------------------------------------------------------------- Stützmauer: Vorschläge für die Baustelle

// Grenzen für übliche Masse (Einschätzung vom 30.12.2026, keine Norm): Fundament höchstens so breit wie die Mauer hoch (D), Sporn
// höchstens 4 · h_F, Nocke höchstens 1.5 · Breite und 60 cm tief und nicht im Grundwasser, Baugrube für den Kies oben höchstens
// 2 · D breit. Reihenfolge nach Beton + 0.2 · Aushub (1 m³ Aushub samt Auffüllen kostet rund so viel wie 0.2 m³ Beton).
// keyNew × keyDepths: Nocke in den Kombinationen; tiefer als 40 cm nur, wenn sonst nichts genügt
export const WALL_SITE = Object.freeze({ toe: 4, keyRatio: 1.5, keyDepth: 60, keyNew: 40, keyDepths: [40, 50, 60], pit: 2, soilCost: 0.2, gapMargin: 1.02 });
export const WALL_FILL = Object.freeze({ gamma: 20, phi: 35 }); // Hinterfüllung mit Kies

// Baugrube für den Kies: steilste Böschung [°, auf 5° abgerundet], bei der der massgebende Bruchkeil (Coulomb, δ = 2/3 φ, α = 0) ganz
// im Kies liegt, ihre Breite oben hinter der Ferse b_R [m] und ihr Aushub [m³/m]; das Gelände steht dort um b_R · tan β höher als an der Wand. Steiler
// geböscht läge der Keil teils im gewachsenen Boden
export function wallFillPit(beta, D, bR = 0) {
  const phi = WALL_FILL.phi * DEG;
  const slopeTan = Math.tan((fin(beta) ? beta : 0) * DEG);
  let best = 0;
  let angle = 0;
  for (let deg = WALL_FILL.phi + 0.1; deg < 89.9; deg += 0.1) {
    const t = Math.tan(deg * DEG);
    const push = Math.sin(deg * DEG - phi) / Math.cos(deg * DEG - (5 / 3) * phi) / (t - slopeTan);
    if (t > slopeTan && push > best) {
      best = push;
      angle = deg;
    }
  }
  const slope = Math.floor(angle / 5) * 5;
  const run = Math.tan(slope * DEG) - slopeTan;
  const height = D + bR * slopeTan;
  const top = run > 1e-9 ? height / run : Infinity;
  return { slope, width: top, soil: (height * top) / 2 };
}

// Modell mit Kies hinter der Mauer von OK Gelände bis UK Fundament (D); darunter und vor der Mauer bleibt der Boden. null: hinten
// steht schon Boden mit φ ≥ 35°, oder unter dem Fundament ist keine Schicht eingegeben
function filledWall(model, D) {
  const active = model.layers.filter((l) => l.side === 'active');
  const last = active[active.length - 1];
  let id = Math.max(-1, ...model.layers.map((l) => l.id));
  // Schichten ab der Tiefe from; endet das Profil darüber, geht die unterste weiter („Unterste Schicht fortsetzen“)
  const below = (from) => {
    const out = [];
    let z = 0;
    for (const l of active) {
      const bottom = z + l.h;
      if (bottom > from + 1e-9) out.push({ ...clone(l), h: round6(bottom - Math.max(z, from)) });
      z = bottom;
    }
    return !out.length && last && model.continueLast !== false ? [clone(last)] : out;
  };
  let z = 0;
  let soft = false;
  for (const l of active) {
    if (z < D - 1e-9 && l.phi < WALL_FILL.phi - 1e-9) soft = true;
    z += l.h;
  }
  const rest = below(D);
  if (!soft || !rest.length) return null;
  const m = clone(model);
  const fill = { id: (id += 1), side: 'active', h: D, gamma: WALL_FILL.gamma, phi: WALL_FILL.phi, c: 0, ME: null };
  let front = m.layers.filter((l) => l.side === 'passive');
  // „Passivprofil aus Aktivprofil“: vorn steht weiter der bisherige Boden, darum als eigene Schichten
  if (!front.length && m.passiveFromActive) {
    front = below(model.H).map((l) => ({ ...l, id: (id += 1), side: 'passive' }));
    m.passiveFromActive = false;
  }
  m.layers = [fill, ...rest, ...front];
  return m.layers.length <= LIMITS.layers ? m : null;
}

export function suggestWallSite(model, evaluate) {
  const plain = suggestWall(model, evaluate);
  if (!plain) return null;
  const num = (v) => (fin(v) ? v : 0);
  const w = model.wall;
  const D = (num(w.hW) + num(w.hFM)) / 100;
  const width = num(w.bL) + num(w.bW) + num(w.bR);
  const calc = (m) => {
    try {
      return m && evaluate(m);
    } catch (error) {
      return null;
    }
  };
  const base = calc(model);
  const more = (r) => Math.max(0, num(r.concrete) - num(base.concrete)); // zusätzlicher Beton
  const volume = (concrete, soil) => num(concrete) + WALL_SITE.soilCost * soil;
  // Klafft die Fuge, sagt es der Vorschlag, auch wenn sie schon vorher klaffte; e = b/6 auf dem Papier zählt nicht (Spielraum 2 %)
  const gaps = (r) => Boolean(r && r.gaping && !(r.e <= WALL_SITE.gapMargin * r.kern));
  const patchOf = (m) => {
    const patch = {};
    for (const k of ['gws', 'layers', 'passiveFromActive']) if (JSON.stringify(m[k]) !== JSON.stringify(model[k])) patch[k] = m[k];
    for (const k of ['bR', 'bL', 'keyX', 'keyB', 'keyT']) if (m.wall[k] !== w[k]) patch[`wall.${k}`] = m.wall[k];
    return patch;
  };
  const drain = fin(model.gws) && model.gws < model.H - 1e-9 ? (m) => ({ ...clone(m), gws: model.H }) : null;
  const fill = filledWall(model, D) ? (m) => filledWall(m, D) : null;
  const both = drain && fill ? (m) => fill(drain(m)) : null;
  // Baugrube für den Kies hinter einer Ferse bR [cm]
  const pitOf = (bR) => wallFillPit(model.beta, D, bR / 100);
  const pitFits = (bR) => pitOf(bR).width <= WALL_SITE.pit * D;
  const options = [];

  // 1. Die Mauer bleibt gleich: Drainage, Kies, sonst beides
  const alone = (kind, change) => {
    const m = change && change(model);
    const r = calc(m);
    if (!r) return;
    const gaping = r.ok && gaps(r);
    const pit = kind === 'drain' ? null : pitOf(num(w.bR));
    options.push({ kind, ok: r.ok, check: r, stays: true, gaping, pit, big: Boolean(r.ok && pit && !pitFits(num(w.bR))), rank: !r.ok ? 9 : gaping ? 2 : 0, volume: 0, patch: patchOf(m) });
  };
  alone('drain', drain);
  alone('fill', fill);
  // beides zusammen, wenn keines allein genügt; oder wenn nur einzeln die Fuge klafft
  if (both && !options.some((o) => o.ok && !o.gaping)) {
    const single = options.some((o) => o.ok);
    alone('drainFill', both);
    if (single && options[options.length - 1].kind === 'drainFill' && (options[options.length - 1].gaping || !options[options.length - 1].ok)) options.pop();
  }

  // 2. Ferse, Sporn und Nocke einzeln. UK Nocke hinten, mit geneigter Sohle: D + (a_N + b_N) · tan α_s + t_N
  const wet = (t, x, b) => fin(model.gws) && model.gws < D + ((x + b) / 100) * Math.tan(num(w.soleAngle) * DEG) + t / 100;
  // grösstes übliches Mass [cm]
  const limit = { heel: () => 100 * D - (width - num(w.bR)), toe: () => Math.min(100 * D - (width - num(w.bL)), WALL_SITE.toe * num(w.hFL)), key: (o) => Math.min(WALL_SITE.keyRatio * o.keyB, WALL_SITE.keyDepth) };
  const change = (o, v) => {
    const m = clone(model);
    if (o.kind === 'heel') m.wall.bR = v;
    else if (o.kind === 'toe') {
      m.wall.bL = v;
      if (num(w.keyT) > 0) m.wall.keyX = round6(num(w.keyX) + v - o.value0);
    } else Object.assign(m.wall, { keyT: v, keyB: o.keyB, keyX: o.keyX });
    return m;
  };
  for (const found of plain.options) {
    if (!found.ok) {
      options.push({ ...found, rank: 9, volume: 0 });
      continue;
    }
    let o = found;
    // Beim kleinsten Mass klafft die Fuge: das kleinste übliche ohne Klaffen, wenn es eines gibt
    if (gaps(o.check)) {
      const hit = gridSearch(o.value, WALL_STEP, Math.floor(limit[o.kind](o) / WALL_STEP + 1e-9) * WALL_STEP, (v) => {
        const r = calc(change(o, v));
        return r && { ...r, ok: r.ok && !gaps(r) };
      }, { full: true });
      if (hit) o = { ...o, value: hit.value, check: hit.result, concrete: more(hit.result), patch: patchOf(change(o, hit.value)) };
    }
    const isKey = o.kind === 'key';
    const space = isKey ? 0 : (o.value - o.value0) / 100;
    const soil = isKey ? num(o.concrete) : space * (o.kind === 'heel' ? D : Math.max(0, D - model.H));
    const gaping = gaps(o.check);
    const inWater = isKey && wet(o.value, o.keyX, o.keyB);
    options.push({ ...o, gaping, big: o.value > limit[o.kind](o) + 1e-9 || inWater, wet: inWater, space, soil, rank: gaping ? 2 : 1, volume: volume(o.concrete, soil) });
  }

  // 3. Genügt davon nichts in üblichen Massen, oder steht Wasser hinter der Mauer: Drainage, Kies und Nocke zusammen, dazu die
  // kürzeste Ferse, die genügt (mit Nocke auch die bisherige). Gezeigt werden die zwei günstigsten; beim Kies zählt der Aushub der
  // Baugrube mit, sonst stünde er vor jeder längeren Ferse
  const usual = (o) => o.ok && !o.big;
  const packs = (gapsToo) => {
    for (const depth of WALL_SITE.keyDepths) {
      const x = num(w.bL);
      const keyFits = plain.failed.includes('sliding') && !(num(w.keyT) > 0) && width - x >= WALL_SITE.keyNew && !wet(depth, x, WALL_SITE.keyNew);
      const key = keyFits ? (m) => {
        const n = clone(m);
        Object.assign(n.wall, { keyX: x, keyB: WALL_SITE.keyNew, keyT: depth });
        return n;
      } : null;
      const kinds = [...(depth === WALL_SITE.keyDepths[0] ? [[['drain'], drain], [['fill'], fill], [['drain', 'fill'], both]] : []), [['key'], key], [['fill', 'key'], fill && key ? (m) => key(fill(m)) : null]];
      const found = [];
      for (const [parts, make] of kinds) {
        const start = make ? make(model) : null;
        if (!start) continue;
        const filled = parts.includes('fill');
        const at = (v) => {
          const m = clone(start);
          m.wall.bR = v;
          return m;
        };
        const test = (v) => {
          if (filled && !pitFits(v)) return null;
          const r = calc(at(v));
          return r && { ...r, ok: r.ok && (gapsToo || !gaps(r)) };
        };
        const v0 = num(w.bR);
        const same = parts.includes('key') ? test(v0) : null;
        const hit = same && same.ok ? { value: v0, result: same } : gridSearch(v0, WALL_STEP, Math.floor(limit.heel() / WALL_STEP + 1e-9) * WALL_STEP, test, { full: true });
        if (!hit) continue;
        const space = (hit.value - v0) / 100;
        const soil = space * D + (parts.includes('key') ? (WALL_SITE.keyNew * depth) / 1e4 : 0);
        const concrete = more(hit.result);
        const gaping = gaps(hit.result);
        const pit = filled ? pitOf(hit.value) : null;
        found.push({ kind: 'pack', parts, ok: true, value: hit.value, value0: v0, keyT: parts.includes('key') ? depth : 0, check: hit.result, gaping, pit, space, soil, concrete,
          rank: gaping ? 2 : 1, volume: volume(concrete, soil + (pit ? pit.soil : 0)), patch: patchOf(at(hit.value)) });
      }
      // mehr Aufwand ohne kürzere Ferse: weglassen
      const beats = (o, p) => (o.kind === 'heel' || o.kind === 'pack') && usual(o) && !(o.gaping && !p.gaping) && o.value <= p.value && (o.parts || []).length < p.parts.length;
      const best = found.filter((p) => ![...options, ...found].some((o) => beats(o, p))).sort((a, c) => a.rank - c.rank || a.volume - c.volume);
      best.slice(0, 2).forEach((p, i) => options.push({ ...p, id: `pack${i + 1}` }));
      if (options.some((o) => usual(o) && (gapsToo || !o.gaping))) return;
    }
  };
  if (!options.some((o) => usual(o) && !o.gaping) || (drain && !options.some((o) => usual(o) && o.rank === 0))) packs(false);
  // Klafft die Fuge überall, ist auch das eine Lösung (e ≤ b/3) und steht so da
  if (!options.some(usual)) packs(true);
  options.sort((a, c) => a.rank - c.rank || a.volume - c.volume);
  return { ...plain, options, D, q: num(model.q) };
}

// ---------------------------------------------------------------- Erddruck: Einbindetiefe für E_ph / E_ah

// So tief reichen die eingegebenen Schichten unter die Sohle, wenn die unterste nicht fortgesetzt wird (sonst unbegrenzt)
function enteredEmbedment(model) {
  if (model.continueLast !== false) return Infinity;
  const sum = (side) => model.layers.filter((layer) => layer.side === side).reduce((s, layer) => s + layer.h, 0);
  const passive = sum('passive');
  return Math.min(sum('active') - model.H, passive > 0 ? passive : Infinity);
}

// Ende der Suche, gehalten und frei stehend gleich: tiefer als 2H + 1 m (mindestens 4 m) ist es keine Lösung mehr. Das Ende hängt nicht an T, sonst nennt die
// Karte nach dem Übernehmen eine Tiefe, die die Leiste vorher ausschloss
function depthEnd(model) {
  const end = ceilStep(Math.max(3, 2 * (fin(model.H) ? model.H : 1)) + 1);
  return Math.min(LIMITS.depth[1], model.T <= end ? end : ceilStep(model.T + 3));
}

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
  const max = depthEnd(model);
  // Jede Stufe von oben, bis zum Ende der Suche (30.12.2026): Folgt vorn eine weiche Schicht auf eine feste, sinkt das Verhältnis
  // mit der Tiefe zuerst wieder. Vorgeschlagen wird die kleinste Tiefe, ab der es mindestens 0.30 m weit oder bis zum Ende der Suche erfüllt bleibt (bandTo nennt
  // das Ende); ein schmaleres Fenster ist auf der Baustelle nicht zu treffen und zählt nur, wenn es nichts anderes gibt.
  // Die Sprünge 0, 1, 3, 7, … trafen einmal das Fenster und einmal nicht.
  // Ohne Ergebnis (die Schichten enden, ein Beiwert fehlt) gibt es auch tiefer keines: dort hört die Suche auf, vorher hiess das
  // „reicht nicht“. Die letzten cm bis dorthin zählen noch (Schichtende bei 1.64 m)
  const step = SUGGEST.step;
  const wide = (b) => b.to - b.value >= 0.3 - 1e-9;
  let reached = T0;
  let stop = null;
  let hit = null;
  let band = null;
  const tryDepth = (T) => {
    const m = clone(model);
    m.T = T;
    let r = null;
    try {
      r = evaluate(m);
    } catch (error) {
      r = null;
    }
    if (!r) {
      stop = T;
      return false;
    }
    if (r.ok) hit = hit || { value: T, result: r };
    else if (hit) {
      const next = { ...hit, to: reached };
      if (!band || (!wide(band) && wide(next))) band = next;
      hit = null;
    }
    reached = T;
    return true;
  };
  for (let T = round6(Math.floor(T0 / step + 1e-9) * step + step); reached < max - 1e-9 && tryDepth(Math.min(max, T)); T = round6(T + step));
  for (let T = round6(Math.floor(reached * 100 + 1e-6) / 100 + 0.01), end = stop; end !== null && T < end - 1e-9 && tryDepth(T); T = round6(T + 0.01));
  if (band && (!hit || wide(band))) hit = band;
  // withWater: Verhältnis mit Wasserdruck (E_ph / E_ah,ges), wie Kopf und Karte es bezeichnen
  if (!hit) {
    const limited = stop === null ? null : stop > enteredEmbedment(model) + 1e-9 ? 'layers' : 'coef';
    return { ok: false, T: null, T0, max: limited ? reached : max, limited, required: base.required, withWater: Boolean(base.withWater), patch: null };
  }
  return { ok: true, T: hit.value, T0, value: hit.result.value, required: hit.result.required, withWater: Boolean(hit.result.withWater), bandTo: hit.to ?? null, patch: { T: hit.value } };
}

// ---------------------------------------------------------------- Spundwand: was auf der Baustelle zur Wahl steht (Ja des Nutzers 30.12.2026)

export const SHEET_LONG = 14; // m: längere Bohlen brauchen meist einen Sondertransport oder einen Stoss
export const SHEET_DRY = 0.5; // m: Wasserhaltung bis 0.5 m unter die Sohle
export const SHEET_FREE = 5; // m: frei stehend höher ist unüblich (wie spCantileverHigh)

// solve(model): sheet-pile.js solveSheetPileDepth. Je Massnahme wird die Einbindetiefe neu gerechnet. Rückgabe
// { by, options: [{ kind: 'depth' | 'load' | 'anchor' | 'level' | 'water' | 'both', ok, fits, patch, T, L, M, A, n, profile, steel }] }
// ok: ein Profil reicht; by: „hydraulic“, wenn der Grundbruch die Tiefe bestimmt; fits: auch auf der Baustelle vernünftig (Länge, Tiefe, frei stehende Höhe, kein Hinweis spHydLayer)
export function suggestSheet(model, solve) {
  if (!model || model.mode !== 'sheetPile' || !model.sheetPile || !fin(model.H) || typeof solve !== 'function') return null;
  const { H, gws, q, sheetPile: sp } = model;
  const beam = isBeamWall(model);
  const run = (patch) => {
    const m = clone(model);
    for (const [path, value] of Object.entries(patch)) {
      if (path.startsWith('sheetPile.')) m.sheetPile[path.slice(10)] = value;
      else m[path] = value;
    }
    let hit = null;
    try { hit = solve(m); } catch (error) { hit = null; }
    if (!hit || !hit.ok || !fin(hit.T) || !hit.result) return null;
    const r = hit.result;
    // Eigene Beiwerte gelten nur für ihre Situation (verankert, Fall, φ): eine andere Massnahme lässt sich damit nicht rechnen
    if (Object.keys(patch).length && r.coef && r.coef.stale) return null;
    // z. B. das kleinste GU-Profil (gängige U-Bohle), sonst das kleinste überhaupt
    const usable = (steel) => {
      const all = r.profiles.filter((p) => p.steel === steel && p.name).sort((a, b) => a.W - b.W);
      return all.find((p) => /^GU /.test(p.name)) || all[0];
    };
    const best = ['S240', 'S270', 'S355'].map(usable).find(Boolean) || null;
    const free = !m.sheetPile.anchored;
    // layer: unter einer Schichtgrenze über dem Wandfuss kann das Wasser die Sohle aufbrechen (Hinweis spHydLayer)
    const layer = r.warnings.some((w) => w.code === 'spHydLayer');
    return { ok: Boolean(best), fits: Boolean(best) && r.length <= SHEET_LONG && hit.T <= 2 * H && !(free && H > SHEET_FREE) && !layer, free, layer, by: r.TgovBy,
      more: r.warnings.some((w) => w.code === 'spAnchorDeepToe' && w.params.more), // die Meldung rät zu einer weiteren Lage
      T: hit.T, L: r.length, M: r.M, A: fin(r.A) ? r.A : null, n: m.sheetPile.anchored ? (isBeamWall(m) ? m.sheetPile.anchors.length : 1) : 0,
      profile: best && best.name, steel: best && best.steel, patch: { ...patch, T: hit.T } };
  };
  const options = [];
  const base = run({});
  if (!base) return null;
  if (base.T <= LIMITS.depth[1]) options.push({ kind: 'depth', ...base }); // tiefer nimmt die Eingabe nichts an: nur zum Vergleichen
  // nur Massnahmen, die etwas bringen: mindestens 5 % kürzere Wand, oder erst damit reicht ein Profil
  const shorter = (o) => o && o.T <= LIMITS.depth[1] && (o.L < 0.95 * base.L || (o.ok && !base.ok) || (base.more && o.kind === 'level' && o.T <= 0.95 * base.T + 0.01));
  const add = (o) => { if (shorter(o)) options.push(o); };
  const wet = fin(gws) && gws < H;
  const water = { gws: Math.round((H + SHEET_DRY) * 100) / 100 };
  // Anker: zuerst einer nach Kap. 8 bzw. eine Lage mehr. Reicht damit kein Profil, noch mehr Lagen, solange jede rund 2 m Wand
  // hält. Der Durchlaufträger beginnt mit den Vorgaben der App, nicht mit früheren Einstellungen, die gerade niemand sieht
  const n = beam ? sp.anchors.length : sp.anchored ? 1 : 0;
  const start = emptyModel().sheetPile;
  const levels = (count) => (beam ? { 'sheetPile.anchors': resizeAnchors(sp.anchors, count, H) } : {
    'sheetPile.anchored': true, 'sheetPile.method': 'beam', 'sheetPile.anchors': suggestAnchors(H, count),
    'sheetPile.foot': start.foot, 'sheetPile.overdig': start.overdig, 'sheetPile.loadFigure': start.loadFigure, 'sheetPile.loadFactor': start.loadFactor,
  });
  const held = (extra) => {
    let last = null;
    for (let count = n + 1; count <= Math.min(LIMITS.anchors, Math.max(n + 1, Math.floor(H / 2))); count++) {
      const o = run({ ...(count === 1 ? { 'sheetPile.anchored': true, 'sheetPile.method': 'kap8' } : levels(count)), ...extra });
      if (o) last = { kind: count === 1 ? 'anchor' : 'level', ...o };
      if (o && o.ok) break;
    }
    return last;
  };
  if (fin(q) && q > 10) add({ kind: 'load', ...run({ q: 10 }) });
  add(held({}));
  if (wet) {
    add({ kind: 'water', ...run(water) });
    if (!options.some((o) => o.fits)) {
      const both = held(water);
      const L = Math.min(...options.filter((o) => o.ok).map((o) => o.L));
      if (both && (both.fits || both.L < L - 0.1)) add({ ...both, kind: 'both' }); // zwei Massnahmen nur, wenn sie mehr bringen als eine
    }
  }
  return { by: base.by, options };
}

// ---------------------------------------------------------------- Erddruck: frei stehende Wand, weitere Wege (30.12.2026)

const holds = (r) => Boolean(r) && fin(r.hold) && fin(r.tip) && r.hold >= r.tip;
const quiet = (evaluate, model) => {
  try {
    return evaluate(model);
  } catch (error) {
    return null;
  }
};

// E_ph / E_ah vergleicht nur die waagrechten Kräfte. Eine frei stehende Wand (ohne Anker, Spriesse, Decke) muss auch um den Wandfuss
// im Gleichgewicht sein. Überschlägig wie Blum: T0 aus hold = tip, dazu 20 %; bemessen wird in der Spundwand.
// null: die Wand steht schon mit dem Zuschlag. T ist sonst tiefer als heute und erfüllt auch E_ph / E_ah (0.30 m weit oder bis zum Ende).
// evaluate liefert hold und tip auch ohne Verhältnis (E_ah oder E_ph ist bei kleinem T noch null): Die Suche beginnt bei T = 5 cm
export function suggestFreeStanding(model, evaluate) {
  if (!model || model.mode !== 'earth' || !fin(model.T) || typeof evaluate !== 'function') return null;
  const at = (T) => {
    const m = clone(model);
    m.T = T;
    return quiet(evaluate, m);
  };
  const now = at(model.T);
  if (!now || !fin(now.hold) || !(now.tip > 0)) return null;
  const share = now.hold / now.tip;
  const max = depthEnd(model);
  const step = SUGGEST.step;
  let reached = 0;
  let stop = null;
  let T0 = null;
  let hit = null;
  let bandTo = null;
  const wide = () => Boolean(hit) && reached - hit.T >= 0.3 - 1e-9;
  // weiter = true; Ende bei fehlendem Ergebnis (stop) oder wenn ein Vorschlag, der 0.30 m weit hält, wieder zu wenig ist (bandTo)
  const visit = (T) => {
    const r = at(T);
    if (!r) {
      stop = T;
      return false;
    }
    if (wide() && !(holds(r) && r.ok)) {
      bandTo = reached;
      return false;
    }
    if (!holds(r)) {
      T0 = null;
      hit = null;
    } else {
      if (T0 === null) {
        let lo = reached;
        T0 = T;
        for (let i = 0; i < 14; i++) { // auf rund 3 µm, darum unten 1e-5 Spiel
          const mid = (lo + T0) / 2;
          if (holds(at(mid))) T0 = mid;
          else lo = mid;
        }
      }
      if (!r.ok) hit = null;
      else if (!hit && T > model.T + 1e-9 && T >= 1.2 * T0 - 1e-5) hit = { T, T0, r };
    }
    reached = T;
    return true;
  };
  const enough = () => now.ok && share >= 1 && T0 !== null && model.T >= 1.2 * T0 - 1e-5;
  let T = step;
  for (; T <= model.T + 1e-9 && visit(T); T = round6(T + step));
  if (enough()) return null;
  if (stop === null) for (; T <= max + 1e-9 && visit(T); T = round6(T + step));
  if (stop !== null) for (let c = round6(Math.floor(reached * 100 + 1e-6) / 100 + 0.01), end = stop; c < end - 1e-9 && visit(c); c = round6(c + 0.01));
  if (!hit) return { ok: false, share, T: null, max: stop === null ? max : reached, limited: stop === null ? null : stop > enteredEmbedment(model) + 1e-9 ? 'layers' : 'coef', patch: null };
  return { ok: true, share, T: hit.T, T0: hit.T0, value: hit.r.value, required: hit.r.required, withWater: Boolean(hit.r.withWater), bandTo, patch: { T: hit.T } };
}

// Alle Wege, wenn E_ph / E_ah nicht erfüllt ist: tiefer (suggestEmbedment) und frei stehend (suggestFreeStanding), dazu
//   dig   { d, … }  Aushub um d weniger tief, höchstens 0.50 m; Wandkopf und Wandfuss bleiben
//   strip { d, … }  Gelände hinter der Wand um d abtragen, höchstens ein Viertel der Höhe
//   load  { q, … }  Auflast begrenzen, nur wenn 10 kN/m² oder mehr bleiben (übliche Annahme für Verkehr und Lager)
//   water { gws, ok, T }  Hinweis: Grundwasser vor und hinter der Wand bis 0.50 m unter die Sohle abgesenkt genügt heute (ok) oder mit T
//   heave  das Wasser steht über der Sohle: der hydraulische Grundbruch (Spundwand) kann mehr Tiefe verlangen
// share: hold / tip mit der Tiefe aus deeper. evaluate wie bei suggestFreeStanding; null, wenn der Nachweis erfüllt ist
export function suggestEarthWays(model, evaluate) {
  if (!model || typeof evaluate !== 'function') return null;
  const seen = new Map();
  const byDepth = (m) => {
    if (!seen.has(m.T)) seen.set(m.T, quiet(evaluate, m));
    return seen.get(m.T);
  };
  const deeper = suggestEmbedment(model, byDepth);
  if (!deeper) return null;
  const change = (edit) => {
    const m = clone(model);
    if (edit(m) === false) return null;
    const r = quiet(evaluate, m);
    return r && r.ok && fin(r.value) ? { m, value: r.value, required: r.required, withWater: Boolean(r.withWater) } : null;
  };
  const first = (max, edit) => {
    for (let d = SUGGEST.step; d <= max + 1e-9; d = round6(d + SUGGEST.step)) {
      const found = change((m) => edit(m, d));
      if (found) return { d, ...found };
    }
    return null;
  };
  const way = (found, keys) => {
    if (!found) return null;
    const { m, ...rest } = found;
    return { ...rest, patch: Object.fromEntries(keys.map((key) => [key, m[key]])) };
  };
  const at = deeper.ok ? byDepth({ ...clone(model), T: deeper.T }) : null;
  const ways = {
    deeper, share: at && fin(at.hold) && at.tip > 0 ? at.hold / at.tip : null, free: suggestFreeStanding(model, byDepth),
    dig: way(first(Math.min(0.5, model.H - 0.5), digLess), ['H', 'T', 'layers']),
    strip: way(first(0.25 * model.H, stripGround), fin(model.gws) ? ['H', 'gws', 'layers'] : ['H', 'layers']),
    load: null, water: null, heave: fin(model.gws) && model.gws < model.H - 1e-9,
  };
  const enough = (q) => quiet(evaluate, { ...clone(model), q })?.ok;
  if (model.q > 10 && enough(10)) {
    let lo = 10;
    let hi = Math.ceil(model.q);
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (enough(mid)) lo = mid;
      else hi = mid;
    }
    const found = change((m) => { m.q = lo; });
    if (found) ways.load = { q: lo, q0: model.q, ...way(found, ['q']) };
  }
  if (fin(model.gws) && model.gws < model.H + 0.5) {
    const m = clone(model);
    m.gws = round6(model.H + 0.5);
    const r = quiet(evaluate, m);
    const sug = r && !r.ok ? suggestEmbedment(m, evaluate) : null;
    if (r && (r.ok || (sug && sug.ok && sug.bandTo === null))) ways.water = { gws: m.gws, ok: Boolean(r.ok), T: r.ok ? model.T : sug.T };
  }
  return ways;
}

const sameSoil = (a, b) => a.gamma === b.gamma && a.phi === b.phi && a.c === b.c;

// Sohle um d höher: Vor der Wand bleibt der gewachsene Boden stehen, also der hinter der Wand auf dieser Höhe (nicht die erste Schicht vorn)
function digLess(m, d) {
  const from = round6(m.H - d);
  const own = m.layers.filter((layer) => layer.side === 'passive');
  if (own.length) {
    const active = m.layers.filter((layer) => layer.side === 'active');
    const kept = [];
    let top = 0;
    active.forEach((layer, i) => {
      const bottom = i === active.length - 1 ? Math.max(m.H, top + layer.h) : top + layer.h;
      const h = round6(Math.min(bottom, m.H) - Math.max(top, from));
      if (h > 1e-6) kept.push({ ...layer, side: 'passive', h });
      top = bottom;
    });
    const last = kept[kept.length - 1];
    if (last && sameSoil(last, own[0])) {
      own[0].h = round6(own[0].h + last.h);
      if (own[0].h > LIMITS.h[1] && m.T + d > LIMITS.h[1]) return false;
      own[0].h = Math.min(own[0].h, LIMITS.h[1]);
      kept.pop();
    }
    if (kept.some((layer) => layer.h < LIMITS.h[0]) || m.layers.length + kept.length > LIMITS.layers) return false;
    kept.forEach((layer) => { layer.id = nextId(m.layers); m.layers.splice(m.layers.indexOf(own[0]), 0, layer); });
  }
  m.H = from;
  m.T = round6(m.T + d);
  return true;
}

// Gelände hinter der Wand um d tiefer, höchstens bis zum Grundwasser: es bleibt auf seiner Höhe
function stripGround(m, d) {
  if (fin(m.gws) && d > m.gws + 1e-9) return false;
  const active = m.layers.filter((layer) => layer.side === 'active');
  let left = d;
  for (const layer of active) {
    // die unterste Schicht läuft weiter, auch wenn weniger eingegeben ist, als abgetragen wird
    if (m.continueLast !== false && layer === active[active.length - 1] && layer.h - left < LIMITS.h[0]) {
      left = 0;
      break;
    }
    const cut = Math.min(left, layer.h);
    layer.h = round6(layer.h - cut);
    left = round6(left - cut);
  }
  if (left > 1e-9) return false;
  m.layers = m.layers.filter((layer) => layer.side !== 'active' || layer.h > 1e-9);
  if (m.layers.some((layer) => layer.h < LIMITS.h[0]) || !m.layers.some((layer) => layer.side === 'active')) return false;
  m.H = round6(m.H - d);
  if (fin(m.gws)) m.gws = round6(m.gws - d);
  return m.H >= LIMITS.H[0];
}
