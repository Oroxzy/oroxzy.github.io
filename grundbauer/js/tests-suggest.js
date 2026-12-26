// Tests der Lösungsvorschläge (suggest.js) und ihrer Abschnitte in den Ergebniskarten (app.js): Böschung flacher bzw.
// Grundwasser tiefer, Fundament breiter. Modelle frei gewählt; jeder Vorschlag wird mit dem Rechenkern nachgeprüft
// (erfüllt, ein Schritt weniger nicht).
import { suggestSlope, suggestFooting, SUGGEST, gridSearch, suggestWall, suggestFootingDepth, suggestEmbedment, WALL_KEY_MIN } from './suggest.js';
import * as earthModule from './earth-pressure.js';
import * as wallModule from './retaining-wall.js';
import { computeSlope } from './slope.js';
import { computeFooting } from './footing.js';
import { sanitizeModel, clone } from './model.js';
import { EXAMPLES } from './examples.js';
import {
  embedmentRatio, slopeSuggestHtml, footingSuggestHtml, setPath, compute, wallChecks, suggestBarHtml, slopeSuggestItems, footingSuggestItems, wallSuggestItems,
  earthSuggestItems, sheetSuggestItems,
} from './app.js';
import { setLanguage, lang } from './i18n.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const f3 = (v) => (Number.isFinite(v) ? v.toFixed(3) : String(v));
const DEG = Math.PI / 180;
const nOf = (deg) => 1 / Math.tan(deg * DEG);
const angleOf = (n) => Math.round((Math.atan(1 / n) / DEG) * 1000) / 1000;
const onGrid = (v) => Math.abs(v / SUGGEST.step - Math.round(v / SUGGEST.step)) < 1e-6;

const slopeModel = (o) => sanitizeModel({
  v: 1, mode: 'slope', H: o.H ?? 5, q: o.q ?? 0, gws: o.gws ?? null,
  layers: [{ id: 0, side: 'active', h: 10, gamma: 19, phi: o.phi, c: o.c, ME: null }],
  slope: { angle: o.beta, water: o.water ?? 'level', berms: o.berms ?? [], method: o.method ?? 'char' },
});
const patched = (model, patch) => {
  const m = clone(model);
  for (const [path, value] of Object.entries(patch)) setPath(m, path, value);
  return sanitizeModel(m);
};
const verdictOf = (model) => {
  const sl = computeSlope(model);
  return sl && sl.verdict ? sl.verdict : null;
};

// frei gewählte Böschungen (H in m, c in kN/m², φ und β in °, γ = 19)
const SLOPE_CASES = [
  { name: 'β 33.7°, c 8, φ 30°, GWS 0.5 m', o: { phi: 30, c: 8, beta: 33.7, gws: 0.5 }, expect: { flatter: true, water: true } },
  { name: 'Hangwasser, Flurabstand 0.3 m, c 5, φ 32°', o: { phi: 32, c: 5, beta: 33.7, gws: 0.3, water: 'parallel' }, expect: { flatter: true, water: true } },
  { name: 'H 6, β 38°, c 5, φ 27°, q 10, GWS 1.5 m', o: { H: 6, q: 10, phi: 27, c: 5, beta: 38, gws: 1.5 }, expect: { flatter: true, water: false } },
  { name: 'H 8 mit Berme (Neigung darüber wie β)', o: { H: 8, phi: 27, c: 5, beta: 45, berms: [{ z: 4, b: 2, angle: null }] }, expect: { flatter: true, water: null } },
  { name: 'H 8 mit Berme 50°, SIA 267', o: { H: 8, phi: 27, c: 5, beta: 40, berms: [{ z: 4, b: 2, angle: 50 }], method: 'sia267' }, expect: { flatter: true, water: null } },
];

async function slopeGroup() {
  const checks = [];
  for (const c of SLOPE_CASES) {
    const model = slopeModel(c.o);
    const base = verdictOf(model);
    const r = await suggestSlope(model, computeSlope);
    if (!r) {
      checks.push(check(false, `${c.name}: kein Vorschlag (F = ${f3(base && base.F)})`));
      continue;
    }
    checks.push(check(!base.ok && Math.abs(r.F - base.F) < 1e-12 && r.Freq === base.Freq && r.design === (c.o.method === 'sia267') && r.evaluations > 1,
      `${c.name}: F = ${f3(r.F)} < ${f3(r.Freq)}, ${r.evaluations} Rechnungen`));
    const flat = r.options.find((o) => o.kind === 'flatter');
    if (c.expect.flatter) {
      const parts = flat && flat.ok ? flat.parts : [];
      const grid = parts.map((p) => Math.round(p.n / SUGGEST.step) * SUGGEST.step);
      const shapeOk = parts.length && parts.every((p, i) => Math.abs(p.n - grid[i]) < 1e-3 && p.angle === angleOf(grid[i]) && p.n > p.n0 && p.angle < p.angle0);
      const after = flat && flat.ok ? verdictOf(patched(model, flat.patch)) : null;
      // ein Schritt steiler (alle Teile n − 0.05) reicht nicht
      const steeper = clone(model);
      parts.forEach((p, i) => setPath(steeper, p.nr === 1 ? 'slope.angle' : `slope.berms.${p.nr - 2}.angle`, angleOf(grid[i] - SUGGEST.step)));
      const less = parts.length ? verdictOf(sanitizeModel(steeper)) : null;
      const nullKept = (c.o.berms || []).every((b, i) => b.angle !== null || !(flat && flat.patch && `slope.berms.${i}.angle` in flat.patch));
      checks.push(check(flat && flat.ok && shapeOk && after && after.ok && Math.abs(after.F - flat.F) < 1e-12 && less && !less.ok && nullKept,
        `${c.name}: flacher ${parts.map((p) => `Teil ${p.nr} 1 : ${p.n0.toFixed(2)} → 1 : ${grid[p.nr - 1 - (parts[0].nr - 1)].toFixed(2)} (${p.angle}°)`).join(', ')} → F = ${f3(after && after.F)} ≥ ${f3(r.Freq)}; einen Schritt steiler F = ${f3(less && less.F)} nicht${nullKept ? '' : ' – Berme mit „wie β“ überschrieben'}`));
    }
    const water = r.options.find((o) => o.kind === 'water');
    if (c.expect.water === null) checks.push(check(!water, `${c.name}: ohne Grundwasser kein Vorschlag zum Wasser`));
    else if (c.expect.water) {
      const after = water && water.ok ? verdictOf(patched(model, water.patch)) : null;
      const less = water && water.ok && water.gws !== null && water.gws - SUGGEST.step > water.gws0 ? verdictOf(patched(model, { gws: water.gws - SUGGEST.step })) : { ok: false };
      checks.push(check(water && water.ok && water.gws0 === c.o.gws && onGrid(water.gws) && water.gws > water.gws0 && after && after.ok && Math.abs(after.F - water.F) < 1e-12 && !less.ok,
        `${c.name}: Grundwasser ${f3(water && water.gws0)} → ${f3(water && water.gws)} m → F = ${f3(after && after.F)}; 5 cm höher nicht`));
    } else {
      const dry = verdictOf(patched(model, { gws: null }));
      checks.push(check(water && !water.ok && water.patch === null && dry && !dry.ok && Math.abs(dry.F - water.F) < 1e-12,
        `${c.name}: auch ohne Grundwasser nur F = ${f3(dry && dry.F)} – absenken allein reicht nicht`));
    }
  }
  // Beispiele der Böschung: erfüllt → kein Vorschlag nach einer einzigen Rechnung; nicht erfüllt (boeschung-gws-auflast,
  // F_erf = 1.5) → ein zulässiger Vorschlag, der nachgerechnet erfüllt ist
  for (const ex of EXAMPLES.filter((e) => e.model.mode === 'slope')) {
    const model = sanitizeModel(clone(ex.model));
    const v = verdictOf(model);
    let n = 0;
    const r = await suggestSlope(model, computeSlope, { progress: (k) => { n = k; } });
    if (v.ok) {
      checks.push(check(r === null && n === 1, `${ex.id}: Nachweis erfüllt → kein Vorschlag (${n} Rechnung)`));
      continue;
    }
    const good = r ? r.options.filter((o) => o.ok) : [];
    const allOk = good.length > 0 && good.every((o) => verdictOf(patched(model, o.patch)).ok);
    checks.push(check(allOk, `${ex.id}: F = ${f3(v.F)} < ${f3(v.Freq)} → ${good.map((o) => (o.kind === 'water' ? `Grundwasser ${f3(o.gws)} m` : `flacher 1 : ${o.parts.map((p) => p.n.toFixed(2)).join(' / ')}`)).join(', ')}, nachgerechnet erfüllt`));
  }
  // flacher reicht nicht (sehr weicher Boden): auch mit 5° nicht erfüllt
  const soft = slopeModel({ H: 10, phi: 0.1, c: 3, beta: 30 });
  const rs = await suggestSlope(soft, computeSlope);
  const sf = rs && rs.options.find((o) => o.kind === 'flatter');
  checks.push(check(sf && !sf.ok && sf.patch === null && sf.F < rs.Freq && sf.parts.every((p) => p.angle === 5),
    `H 10, c 3, φ 0.1°: auch mit 5° nur F = ${f3(sf && sf.F)} – flacher allein reicht nicht`));
  // Abbruch: wirft pause, bricht die Suche ab (die Oberfläche verwirft dann den Lauf)
  let thrown = false;
  try {
    await suggestSlope(slopeModel(SLOPE_CASES[0].o), computeSlope, { pause: async () => { throw new Error('stale'); } });
  } catch (error) {
    thrown = error.message === 'stale';
  }
  checks.push(check(thrown, 'Abbruch über pause: die Suche endet mit dem Fehler von pause'));
  checks.push(check(await suggestSlope(null, computeSlope) === null && await suggestSlope({ ...slopeModel(SLOPE_CASES[0].o), mode: 'footing' }, computeSlope) === null,
    'ohne Modell bzw. nicht im Modus Böschung: null'));
  return { title: 'Lösungsvorschläge: Böschung flacher oder Grundwasser tiefer (suggestSlope)', checks };
}

function footingGroup() {
  const checks = [];
  const footOk = (model) => {
    const ft = computeFooting(model);
    return { ft, ok: !!(ft.ok && ft.verdict && ft.verdict.ok && (!ft.pressure || ft.pressure.halfOk)) };
  };
  for (const ex of EXAMPLES.filter((e) => e.model.mode === 'footing')) {
    const model = sanitizeModel(clone(ex.model));
    checks.push(check(suggestFooting(model, computeFooting) === null, `${ex.id}: Grundbruch erfüllt → kein Vorschlag`));
    const heavy = clone(model);
    heavy.footing.VG *= 3;
    heavy.footing.VQ *= 3;
    const m = sanitizeModel(heavy);
    const s = suggestFooting(m, computeFooting);
    if (!s || !s.ok) {
      checks.push(check(false, `${ex.id}, dreifache Last: kein Vorschlag`));
      continue;
    }
    const after = footOk(patched(m, s.patch));
    const ratio = s.strip ? true : Math.abs(s.l / s.b - m.footing.l / m.footing.b) <= SUGGEST.step / s.b + 1e-9;
    const smaller = s.strip ? { 'footing.b': s.b - SUGGEST.step } : { 'footing.b': s.b - SUGGEST.step, 'footing.l': s.l - SUGGEST.step };
    const less = footOk(patched(m, smaller));
    checks.push(check(onGrid(s.b) && (s.strip || onGrid(s.l)) && s.b > s.b0 && ratio && after.ok && Math.abs(after.ft.verdict.eta - s.eta) < 1e-12 && s.eta <= 1 && !less.ok
      && s.strip === (m.footing.shape === 'strip') && (s.strip ? !('footing.l' in s.patch) : 'footing.l' in s.patch),
    `${ex.id}, dreifache Last: ${s.strip ? `b ${s.b0} → ${s.b} m` : `b × l ${s.b0} × ${s.l0} → ${s.b} × ${s.l} m`}, η = ${f3(s.eta)}; 5 cm schmaler nicht`));
  }
  // Resultierende ausserhalb der Sohle (e_b > b/2): breiter, bis sie wieder innen liegt und alles erfüllt ist
  const base = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'fundament-streifen-kies').model));
  const out = clone(base);
  out.footing.eb = 0.7;
  const mo = sanitizeModel(out);
  const so = suggestFooting(mo, computeFooting);
  const fo = computeFooting(mo);
  checks.push(check(fo.errors.some((e) => e.code === 'ftResultantOutside') && so && so.ok && so.b > 2 * 0.7 && footOk(patched(mo, so.patch)).ok,
    `Streifen mit e_b = 0.70 m > b/2: Vorschlag b = ${so && so.b} m (Resultierende wieder in der Sohle, Grundbruch erfüllt)`));
  // zu grosse Last: auch mit b = 100 m nicht (weicher Ton; im Kies reichen 100 m für 10⁶ kN/m, η ≈ 0.71 – der Test
  // hing bis zur Prüfrunde 10.12.2026 an 1.2·(100/1.2) > 100)
  const huge = clone(base);
  huge.footing.VG = 1e6;
  huge.layers = [{ id: 0, side: 'active', h: 9, gamma: 18, phi: 0, c: 20, ME: null }];
  const sh = suggestFooting(sanitizeModel(huge), computeFooting);
  const kies = clone(base);
  kies.footing.VG = 1e6;
  const sk = suggestFooting(sanitizeModel(kies), computeFooting);
  checks.push(check(sh && !sh.ok && sh.patch === null && sk && sk.ok && sk.b < 100, `V_G = 10⁶ kN/m: im weichen Ton auch mit b = 100 m nicht (kein Wert zum Übernehmen), im Kies b = ${sk && sk.b} m`));
  // Prüfrunde 10.12.2026: b0·(100/b0) darf nicht über 100 m rutschen; an der Grenze e = b/3 keine Stufe zu viel
  const wide = sanitizeModel({ ...clone(base), layers: [{ id: 0, side: 'active', h: 2, gamma: 19, phi: 0, c: 30, ME: null }], gws: null, footing: { ...base.footing, shape: 'strip', b: 0.71, t: 1, VG: 6000, VQ: 0, eb: 0, el: 0, deltaR: 0, alpha: 0, beta: 0 } });
  const sw = suggestFooting(wide, computeFooting);
  checks.push(check(sw && sw.ok && sw.b > 60 && sw.b < 70, `b₀ = 0.71 m, nötig mehr als das 40-Fache: Vorschlag b = ${sw && sw.b} m (nicht „auch mit 100 m nicht“)`));
  const edge = sanitizeModel({ ...clone(base), layers: [{ id: 0, side: 'active', h: 5, gamma: 20, phi: 35, c: 0, ME: 40 }], gws: null, footing: { ...base.footing, shape: 'strip', b: 2, t: 1, VG: 100, VQ: 0, eb: 0.8, el: 0, deltaR: 0, alpha: 0, beta: 0 } });
  const se = suggestFooting(edge, computeFooting);
  checks.push(check(se && se.ok && se.b === 2.4, `e_b = 0.80 m: Fuge bis zur Hälfte ab b = 3·e_b = 2.40 m (Vorschlag ${se && se.b} m)`));
  return { title: 'Lösungsvorschläge: Fundament breiter (suggestFooting)', checks };
}

async function htmlGroup() {
  const checks = [];
  const keep = lang();
  try {
    setLanguage('de', { store: false });
    const model = slopeModel(SLOPE_CASES[0].o);
    const sl = computeSlope(model);
    const result = await suggestSlope(model, computeSlope);
    const idle = slopeSuggestHtml(sl, null);
    const running = slopeSuggestHtml(sl, { status: 'running', n: 4 });
    const done = slopeSuggestHtml(sl, { status: 'done', result });
    const flat = result.options.find((o) => o.kind === 'flatter');
    const water = result.options.find((o) => o.kind === 'water');
    checks.push(check(idle.includes('data-suggest="slope"') && idle.includes('data-action="slope-suggest"') && idle.includes('Lösung vorschlagen') && !idle.includes('suggest-apply'),
      'Böschung, noch nicht gerechnet: Knopf „Lösung vorschlagen“'));
    checks.push(check(running.includes('Rechnet … (4. Rechnung)') && !running.includes('<button'), 'während der Suche: „Rechnet … (4. Rechnung)“ ohne Knopf'));
    checks.push(check(done.includes('data-kind="flatter"') && done.includes('data-kind="water"') && done.includes(`= 1 : ${flat.parts[0].n.toFixed(2)} (bisher 1 : ${flat.parts[0].n0.toFixed(2)})`)
      && done.includes(`${water.gws.toFixed(2)} m unter der Krone (bisher ${water.gws0.toFixed(2)} m)`) && done.includes('F<sub>min</sub> = ') && done.includes('Neigung übernehmen') && done.includes('Wasserspiegel übernehmen')
      && done.includes('nur eine Grösse verändert') && !/NaN|undefined/.test(done),
    `Böschung, Ergebnis: flacher (1 : ${flat.parts[0].n.toFixed(2)}) und Grundwasser (${water.gws.toFixed(2)} m) mit Knöpfen`));
    const ok = computeSlope(sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'boeschung-lehm').model)));
    checks.push(check(slopeSuggestHtml(ok, null) === '' && slopeSuggestHtml(null, null) === '', 'Nachweis erfüllt bzw. ohne Ergebnis: kein Abschnitt'));
    const none = slopeSuggestHtml(sl, { status: 'done', result: { ...result, options: [] } });
    checks.push(check(none.includes('Kein Vorschlag gefunden.') && !none.includes('<button'), 'ohne Option: „Kein Vorschlag gefunden.“'));
    const fm = clone(sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'fundament-einzel-ausmitte').model)));
    fm.footing.VG *= 3;
    const fs = suggestFooting(sanitizeModel(fm), computeFooting);
    const fh = footingSuggestHtml(fs);
    checks.push(check(fh.includes('data-suggest="footing"') && fh.includes(`b × l = ${fs.b.toFixed(2)} × ${fs.l.toFixed(2)} m übernehmen`) && fh.includes('data-kind="width"') && fh.includes('V<sub>G</sub> nachführen')
      && footingSuggestHtml(null) === '' && footingSuggestHtml({ ok: false }).includes('Auch mit der grössten Breite'),
    `Fundament: „b × l = ${fs.b.toFixed(2)} × ${fs.l.toFixed(2)} m übernehmen“, Hinweis zum Eigengewicht`));
    setLanguage('en', { store: false });
    const en = slopeSuggestHtml(sl, null) + slopeSuggestHtml(sl, { status: 'running', n: 2 }) + slopeSuggestHtml(sl, { status: 'done', result }) + footingSuggestHtml(fs) + footingSuggestHtml({ ok: false });
    const german = en.replace(/<[^>]+>/g, ' ').match(/[äöüÄÖÜß]|\b(bisher|Neigung|übernehmen|Rechnet|Grundwasser|Breiter|Flacher)\b/);
    checks.push(check(!german && en.includes('Suggest a solution') && en.includes('Adopt inclination') && en.includes('below the crest'), `Englisch ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return { title: 'Lösungsvorschläge in den Ergebniskarten (Böschung, Fundament)', checks };
}


// ---------------------------------------------------------------- Vorschläge in der ganzen App (10.12.2026)

const earthCore = { earth: earthModule, wall: wallModule };
// Stützmauer wie in der App: compute und wallChecks (app.js wallEvaluate)
function wallEvaluate(model) {
  const r = compute(model, earthCore);
  if (r.blocked || !r.wall || !r.wall.ok) return null;
  const failed = wallChecks(r.wall).filter((item) => item.ok === false).map((item) => item.key);
  const G = r.wall.bodies && r.wall.bodies.total ? r.wall.bodies.total.G : NaN;
  const sliding = r.wall.sliding || {};
  const sp = r.wall.soilPressure;
  const gap = sp && sp.N > 0 && Number.isFinite(sp.e) ? { gaping: !sp.valid || sp.gaping === true, e: sp.e, kern: sp.kern } : { gaping: false };
  return { ok: failed.length === 0, failed, concrete: G / 25, S: r.wall.tipping ? r.wall.tipping.S : NaN, F: Number.isFinite(sliding.Fgoverning) ? sliding.Fgoverning : sliding.F, ...gap };
}
const exampleModel = (id) => sanitizeModel(clone(EXAMPLES.find((e) => e.id === id).model));

function gridGroup() {
  const checks = [];
  const a = gridSearch(3.2, 0.05, 10, (v) => ({ ok: v >= 4.31 }));
  const b = gridSearch(3.23, 0.05, 10, () => ({ ok: true }));
  const c = gridSearch(0, 5, 100, (v) => ({ ok: v >= 100 }));
  const d = gridSearch(0, 5, 100, () => ({ ok: false }));
  const e = gridSearch(0, 5, 100, (v) => {
    if (v < 50) throw new Error('kaputt');
    return { ok: true, v };
  });
  checks.push(check(a && Math.abs(a.value - 4.35) < 1e-9 && b && Math.abs(b.value - 3.25) < 1e-9, `kleinster Rasterwert über v₀: 4.31 → ${a && a.value}, ab 3.23 → ${b && b.value}`));
  checks.push(check(c && c.value === 100 && d === null && gridSearch(100, 5, 100, () => ({ ok: true })) === null, 'Grenze max erreichbar; nie erfüllt bzw. kein Platz über v₀: null'));
  checks.push(check(e && e.value === 50 && e.result.v === 50, 'Absturz der Rechnung zählt als nicht erfüllt'));
  // Prüfrunde 10.12.2026: nicht monotone Nachweise. Fenster 1.75–1.95 vor einem Bruch bei 2.00 (feste über weicher
  // Schicht), danach erst wieder ab 5.80; bzw. erfüllt bei 40 und ab 80, dazwischen nicht
  const win = (v) => ({ ok: (v >= 1.75 - 1e-9 && v < 2 - 1e-9) || v >= 5.8 - 1e-9 });
  const plain = gridSearch(0.8, 0.05, 5.8, win);
  const split = gridSearch(0.8, 0.05, 5.8, win, { breaks: [2] });
  const dip = (v) => ({ ok: v === 40 || v === 45 || v === 50 || v >= 80 });
  const lin = gridSearch(15, 5, 165, dip, { linear: true });
  checks.push(check(plain && plain.value === 5.8 && split && Math.abs(split.value - 1.75) < 1e-9 && gridSearch(0.8, 0.05, 5.8, () => ({ ok: false }), { breaks: [2] }) === null,
    `Bruch an einer Schichtgrenze: Fenster vor dem Bruch gefunden (${split && split.value} statt ${plain && plain.value})`));
  checks.push(check(lin && lin.value === 40 && gridSearch(15, 5, 165, dip).value === 80, `linear: kleinster erfüllter Wert 40 statt 80 (${lin && lin.value})`));
  return { title: 'Lösungsvorschläge: Suche auf dem Raster (gridSearch)', checks };
}

function wallGroup() {
  const checks = [];
  const ok = exampleModel('stuetzmauer');
  checks.push(check(suggestWall(ok, wallEvaluate) === null, 'Stützmauer erfüllt: kein Vorschlag'));
  // Prüfrunde 5, O3: ein langer Sporn erfüllt Kippen und Gleiten, die Sohlfuge klafft dann (e > b/6) – hinten, mit Hinweis
  {
    const m = sanitizeModel(clone({ ...ok, H: 4, q: 10, qCategory: 'Q1', alpha: 8, beta: 10, gws: null, delta: '2/3',
      layers: [{ id: 0, side: 'active', h: 10, gamma: 19, phi: 30, c: 0, ME: 30 }, { id: 1, side: 'passive', h: 3, gamma: 19, phi: 30, c: 0 }],
      wall: { ...ok.wall, hW: 400, bWtop: 30, bW: 45, bL: 50, bR: 150, hFL: 50, hFM: 50, hFR: 50, crown: 20, crownDrop: 0, pressureOn: 'back', keyT: 0, keyB: 0, keyX: 0, soleAngle: 0 } }));
    const base = wallEvaluate(m);
    const sug = suggestWall(m, wallEvaluate);
    const okOpts = sug ? sug.options.filter((o) => o.ok) : [];
    const gap = okOpts.filter((o) => o.gaping);
    const firstGap = okOpts.findIndex((o) => o.gaping);
    checks.push(check(base && !base.gaping && gap.length >= 1 && gap.every((o) => o.check.e > o.check.kern)
      && firstGap >= 0 && okOpts.slice(firstGap).every((o) => o.gaping) && okOpts.some((o) => !o.gaping),
    `Vorschlag mit klaffender Sohlfuge steht hinter den anderen (${okOpts.map((o) => `${o.kind}${o.gaping ? '*' : ''}`).join(', ')})`));
    const html = suggestBarHtml(wallSuggestItems(sug), { concrete: true });
    const lis = html.split('<li>').slice(1);
    const gapLi = lis.filter((li) => li.includes('Sohlfuge klafft') || li.includes('base joint opens'));
    checks.push(check(gapLi.length === gap.length && gapLi.every((li) => /e = \d+\.\d\d m &gt; b\/6 = \d+\.\d\d m|e = \d+\.\d\d m > b\/6 = \d+\.\d\d m/.test(li)) && !gapLi.some((li) => li.includes('is-accent')),
      'Knopf nennt „Sohlfuge klafft: e > b/6“ und ist nicht „empfohlen“'));
  }
  // Prüfrunde 5, O4: Nocke ohne Schicht vor der Mauer – der Grund steht im Text
  {
    const m = clone(ok);
    m.layers = m.layers.filter((layer) => layer.side !== 'passive');
    Object.assign(m.wall, { bR: 60 });
    const sug = suggestWall(sanitizeModel(m), wallEvaluate);
    const key = sug && sug.options.find((o) => o.kind === 'key');
    const items = wallSuggestItems(sug);
    const keyText = items.find((item) => item.kind === 'key' && !item.ok);
    checks.push(check(!key || key.ok || (key.noPassive && keyText && /keine Schicht|No layer/.test(keyText.text)), `Nocke ohne passive Schicht nennt den Grund (${key ? (key.ok ? 'erfüllt' : keyText && keyText.text) : 'keine Nocke'})`));
  }
  const cases = [
    ['Gleiten', 'stuetzmauer-boeschung', { bR: 100 }, ['heel', 'toe', 'key']],
    ['Kippen und Gleiten', 'stuetzmauer', { bR: 60, bL: 0 }, ['heel', 'toe']],
    ['Kippen, mit Nocke', 'stuetzmauer-sohle-nocke', { bR: 60, bL: 0 }, ['heel', 'toe']],
  ];
  for (const [name, id, tweak, kinds] of cases) {
    const model = exampleModel(id);
    Object.assign(model.wall, tweak);
    const base = wallEvaluate(model);
    const sug = suggestWall(model, wallEvaluate);
    const good = sug ? sug.options.filter((o) => o.ok) : [];
    checks.push(check(base && !base.ok && sug && kinds.every((k) => good.some((o) => o.kind === k)), `${name} (${id}, ${JSON.stringify(tweak)}): Vorschläge ${good.map((o) => `${o.kind} ${o.value} cm`).join(', ')}`));
    checks.push(check(good.every((o, i) => i === 0 || good[i - 1].cost <= o.cost) && good.every((o) => o.concrete > 0), `${name}: nach zusätzlichem Beton geordnet (${good.map((o) => o.concrete.toFixed(3)).join(' ≤ ')} m²/m)`));
    for (const o of good) {
      const m = clone(model);
      for (const [path, value] of Object.entries(o.patch)) setPath(m, path, value);
      const r = wallEvaluate(m);
      const less = clone(m);
      const field = o.kind === 'key' ? 'keyT' : o.field;
      less.wall[field] = o.value - 5;
      const rl = wallEvaluate(less);
      const keyMin = o.kind !== 'key' || o.value0 > 0 || o.value >= WALL_KEY_MIN;
      const minimal = o.kind === 'key' && !(o.value0 > 0) && o.value === WALL_KEY_MIN ? true : !(rl && rl.ok);
      checks.push(check(r && r.ok && o.value % 5 === 0 && minimal && keyMin, `${name}, ${o.kind} = ${o.value} cm: erfüllt, auf 5 cm, 5 cm weniger nicht${o.kind === 'key' ? ' (neue Nocke mindestens 20 cm)' : ''}`));
    }
    if (good.some((o) => o.kind === 'toe') && model.wall.keyT > 0) {
      const toe = good.find((o) => o.kind === 'toe');
      checks.push(check(toe.patch['wall.keyX'] === model.wall.keyX + (toe.value - model.wall.bL), `${name}: längerer Sporn schiebt die Nocke mit (keyX ${model.wall.keyX} → ${toe.patch['wall.keyX']} cm)`));
    }
  }
  {
    // Prüfrunde 10.12.2026 (Vorschläge F3): Kippen sinkt mit tieferer Nocke – kleinste erfüllte Nocke 40 statt 80 cm
    const m = exampleModel('stuetzmauer');
    Object.assign(m, { H: 4.15, q: 40, gws: null, beta: 0, qCategory: 'Q1' });
    // fester Boden ab 20 cm unter der Sohle (z = 5.40 m): Die waagrechte Fuge unter der Nocke hält, die Sohle ist massgebend
    m.layers = [{ id: 0, side: 'active', h: 4.65, gamma: 20.2, phi: 28.15, c: 4.8, ME: 30 }, { id: 1, side: 'active', h: 0.75, gamma: 20, phi: 30.15, c: 4.8, ME: 30 },
      { id: 3, side: 'active', h: 10, gamma: 20, phi: 38, c: 0, ME: 30 }, { id: 2, side: 'passive', h: 1, gamma: 20, phi: 28.15, c: 0 }];
    Object.assign(m.wall, { hW: 415, bWtop: 60, bW: 85, bL: 0, bR: 175, hFL: 90, hFM: 105, hFR: 85, keyB: 0, keyT: 0, keyX: 0 });
    const sug = suggestWall(m, wallEvaluate);
    const key = sug && sug.options.find((o) => o.kind === 'key');
    checks.push(check(key && key.ok && key.value <= 45, `nicht monotone Nocke: kleinste erfüllte Tiefe ${key && key.value} cm (vorher 80 cm)`));
    // ohne den festen Boden gleitet die Mauer auf der Höhe der Nockenunterkante: Eine Nocke mit erfüllter Sohle genügt nicht
    // (Entscheid 26.12.2026), und tiefer kippt sie
    m.layers = m.layers.filter((l) => l.id !== 3).map((l) => (l.id === 1 ? { ...l, h: 10 } : l));
    const soft = suggestWall(m, wallEvaluate);
    const softKey = soft && soft.options.find((o) => o.kind === 'key');
    checks.push(check(softKey && !softKey.ok, 'Vorschlag Schubnocke: Auch die waagrechte Fuge unter der Nocke muss reichen'));
  }
  return { title: 'Lösungsvorschläge: Stützmauer (Ferse, Sporn, Schubnocke)', checks };
}

function depthGroup() {
  const checks = [];
  for (const id of ['fundament-streifen-kies', 'fundament-einzel-ausmitte']) {
    const model = exampleModel(id);
    model.footing.VG *= 3;
    const sug = suggestFootingDepth(model, computeFooting);
    const m = clone(model);
    m.footing.t = sug && sug.t;
    const less = clone(model);
    less.footing.t = sug && sug.t - 0.05;
    const r = computeFooting(m);
    const rl = computeFooting(less);
    const okAt = (ft) => !!(ft && ft.ok && ft.verdict && ft.verdict.ok && (!ft.pressure || ft.pressure.halfOk));
    checks.push(check(sug && sug.ok && onGrid(sug.t) && okAt(r) && !okAt(rl) && sug.patch['footing.t'] === sug.t, `${id}, V_G · 3: tiefer t = ${sug && sug.t} m (bisher ${model.footing.t} m), 5 cm weniger nicht`));
  }
  checks.push(check(suggestFootingDepth(exampleModel('fundament-streifen-kies'), computeFooting) === null, 'Fundament erfüllt: kein Vorschlag'));
  {
    // Prüfrunde 10.12.2026 (Fundament F2): feste Schicht über weicher – erfüllt nur knapp über der Schichtgrenze
    const m = exampleModel('fundament-einzel-ausmitte');
    m.gws = null;
    m.q = 0;
    m.layers = [{ id: 0, side: 'active', h: 2, gamma: 19, phi: 35, c: 0, ME: 40 }, { id: 1, side: 'active', h: 20, gamma: 19, phi: 22, c: 10, ME: 15 }];
    Object.assign(m.footing, { shape: 'rect', b: 2.5, l: 3.5, t: 0.8, VG: 4500, VQ: 600, eb: 0, el: 0, deltaR: 10, alpha: 0, beta: 0, zs: null });
    const a = suggestFootingDepth(m, computeFooting);
    const m2 = clone(m);
    m2.footing.VG = 4700;
    const b = suggestFootingDepth(m2, computeFooting);
    checks.push(check(a && a.ok && Math.abs(a.t - 1.7) < 1e-9 && b && b.ok && Math.abs(b.t - 1.75) < 1e-9,
      `Fundament über weicher Schicht: tiefer t = ${a && a.t} m bzw. ${b && b.t} m (vorher 5.70 m bzw. „reicht nicht“)`));
  }
  const ev = (m) => {
    const ep = earthModule.computeEarthPressure(m);
    return ep && ep.ratio ? { ok: ep.ratio.ok, value: ep.ratio.value, required: ep.ratio.required } : null;
  };
  const p = exampleModel('passiv');
  checks.push(check(suggestEmbedment(p, ev) === null, 'Erddruck mit E_ph / E_ah erfüllt: kein Vorschlag'));
  {
    // Prüfrunde 10.12.2026: mit Wasserdruck heisst das Verhältnis E_ph / E_ah,ges wie in Kopf und Karte
    const withLanguage = (code, fn) => {
      const keep = lang();
      setLanguage(code, { store: false });
      try { return fn(); } finally { setLanguage(keep, { store: false }); }
    };
    const wet = withLanguage('de', () => earthSuggestItems({ ok: true, T: 4, T0: 1, value: 1.363, required: 1.35, withWater: true })[0].result);
    const dry = withLanguage('de', () => earthSuggestItems({ ok: true, T: 4, T0: 1, value: 1.363, required: 1.35, withWater: false })[0].result);
    const no = withLanguage('en', () => earthSuggestItems({ ok: false, max: 5, withWater: true })[0].text);
    checks.push(check(wet.includes('E<sub>ah,ges</sub>') && !dry.includes(',ges') && no.includes('E<sub>ah,tot</sub>'), 'Vorschlag Einbindetiefe: E_ph / E_ah,ges mit Wasser, E_ph / E_ah ohne'));
  }
  {
    // Änderungsprüfung 20.12.2026: Ist K_ah einer Schicht nicht definiert (β > φ), fehlt ihr Anteil in E_ah – das Verhältnis
    // sieht zu gut aus, also kein Vorschlag (vorher „T = 2.95 m, E_ph / E_ah = 1.36 ≥ 1.35“)
    const steep = { ...exampleModel('passiv'), T: 1.25 };
    const all = { earth: earthModule };
    const before = embedmentRatio(compute(steep, all));
    steep.beta = Math.max(...steep.layers.filter((layer) => layer.side === 'active').map((layer) => layer.phi)) - 1;
    const result = compute(steep, all);
    checks.push(check(before && !before.ok && result.ep.ratio && result.ep.errors.some((e) => e.code === 'epKUndefined') && embedmentRatio(result) === null,
      'Erddruck mit nicht definiertem K_ah einer Schicht: kein Vorschlag für die Einbindetiefe'));
  }
  p.T = 1.25;
  const se = suggestEmbedment(p, ev);
  const pl = clone(p);
  pl.T = se && se.T - 0.05;
  checks.push(check(se && se.ok && onGrid(se.T) && se.value >= se.required && !ev(pl).ok && se.patch.T === se.T, `Erddruck, T = 1.25 m: Vorschlag T = ${se && se.T} m (E_ph / E_ah = ${se && se.value.toFixed(3)}), 5 cm weniger nicht`));
  {
    // Prüfrunde 10.12.2026: Hinweis zum Mehrgewicht (F1), grösste geprüfte Fläche (F5), Kote beim Wasser (F7)
    const keep = lang();
    setLanguage('de', { store: false });
    try {
      const bar = suggestBarHtml(footingSuggestItems({ ok: true, strip: true, b0: 1.2, b: 1.5, eta: 0.9 }, { ok: true, t0: 0.8, t: 1.2, eta: 0.95 }));
      checks.push(check(bar.split('Mehrgewicht').length === 2 && bar.includes('V<sub>G</sub> nachführen') && !bar.includes('V_G'), 'Fundament: Hinweis „Mehrgewicht in V_G nachführen“ einmal unter den Knöpfen'));
      const m = exampleModel('fundament-einzel-ausmitte');
      m.layers = [{ id: 0, side: 'active', h: 20, gamma: 18, phi: 0, c: 5, ME: 10 }];
      Object.assign(m.footing, { shape: 'rect', b: 1, l: 200, t: 0.5, VG: 200000, VQ: 0, eb: 0, el: 0, deltaR: 0, alpha: 0, beta: 0 });
      const wide = suggestFooting(m, computeFooting);
      const text = footingSuggestItems(wide, null)[0].text;
      checks.push(check(wide && !wide.ok && wide.bMax === 5 && wide.lMax === 1000 && text.includes('b × l = 5.00 × 1000.00 m') && !text.includes('100 m'),
        `Fundament breiter: Text nennt die grösste geprüfte Fläche (${text})`));
      const sl = { verdict: { ok: false, F: 1.2, Freq: 1.3 }, geometry: { water: { kind: 'level' } } };
      const run = { status: 'done', result: { options: [{ kind: 'water', ok: true, gws: 5.4, gws0: 1.5, F: 1.31, patch: { gws: 5.4 } }] } };
      const lv = slopeSuggestItems(sl, run, 6, 438.5)[0];
      const plain = slopeSuggestItems(sl, run, 6)[0];
      checks.push(check(lv.button.includes('Kote 433.10') && lv.button.includes('5.4 m unter der Krone') && lv.result.includes('437.00') && plain.button.includes('5.4 m unter der Krone') && !plain.button.includes('Kote'),
        `Böschung mit Koten: Wasser-Vorschlag nennt die Kote (${lv.button} · ${lv.result})`));
    } finally {
      setLanguage(keep, { store: false });
    }
  }
  return { title: 'Lösungsvorschläge: Fundament tiefer, Einbindetiefe beim Erddruck', checks };
}

async function barGroup() {
  const checks = [];
  const keep = lang();
  try {
    setLanguage('de', { store: false });
    const items = [
      { kind: 'b', ok: true, cost: 0.4, button: 'B übernehmen', result: 'rb' },
      { kind: 'a', ok: true, cost: 0.1, button: 'A übernehmen', result: 'ra' },
      { kind: 'c', ok: false, text: 'C reicht nicht.' },
    ];
    const html = suggestBarHtml(items);
    const order = [...html.matchAll(/data-kind="(\w+)"/g)].map((m) => m[1]).join('');
    checks.push(check(order === 'ab' && html.indexOf('empfohlen') > html.indexOf('data-kind="a"') && html.indexOf('empfohlen') < html.indexOf('data-kind="b"')
      && /class="small primary" data-action="suggest-apply" data-kind="a"/.test(html) && html.includes('beste zuerst: kleinste Änderung') && html.includes('C reicht nicht.'),
    'Leiste: kleinste Änderung zuerst, erster Knopf hervorgehoben und „empfohlen“, nicht reichende Wege grau darunter'));
    const one = suggestBarHtml([items[0]]);
    checks.push(check(!one.includes('empfohlen') && !one.includes('beste zuerst') && suggestBarHtml([]) === '' && suggestBarHtml(null) === ''
      && suggestBarHtml([], { running: true, n: 3 }).includes('Sucht Lösungen … (3. Rechnung)') && suggestBarHtml(items, { concrete: true }).includes('am wenigsten zusätzlicher Beton'),
    'ein Vorschlag ohne „empfohlen“; leer ohne Leiste; während der Suche „Sucht Lösungen …“; Stützmauer nach Beton'));
    // Bausteine je Berechnung
    const wm = exampleModel('stuetzmauer-boeschung');
    wm.wall.bR = 100;
    const wallItems = wallSuggestItems(suggestWall(wm, wallEvaluate));
    const wallHtml = suggestBarHtml(wallItems, { concrete: true });
    checks.push(check(wallItems.length === 3 && wallHtml.includes('Ferse b<sub>R</sub> = 105 cm übernehmen') && wallHtml.includes('Schubnocke 40 × 20 cm übernehmen') && wallHtml.includes('Sporn b<sub>L</sub>')
      && wallHtml.includes('Gleiten F<sub>G</sub> = ') && wallHtml.includes('Kippen F<sub>K</sub> = ') && wallHtml.includes('m² Beton je m') && !/NaN|undefined|Infinity/.test(wallHtml),
    'Stützmauer: Ferse, Schubnocke und Sporn mit Kippen, Gleiten und zusätzlichem Beton'));
    const fm = exampleModel('fundament-streifen-kies');
    fm.footing.VG *= 3;
    const fItems = footingSuggestItems(suggestFooting(fm, computeFooting), suggestFootingDepth(fm, computeFooting));
    const fHtml = suggestBarHtml(fItems);
    checks.push(check(fItems.length === 2 && fHtml.indexOf('data-kind="width"') < fHtml.indexOf('data-kind="depth"') && fHtml.includes('Einbindetiefe t = ') && fHtml.includes('η = E<sub>N,d</sub>'),
      'Fundament: breiter vor tiefer (kleinere Änderung), beide mit η'));
    const sheet = sheetSuggestItems(1, 3.71);
    checks.push(check(sheet.length === 1 && sheet[0].action === 'sheet-adopt' && suggestBarHtml(sheet).includes('data-action="sheet-adopt"') && sheetSuggestItems(3.71, 3.71).length === 0 && sheetSuggestItems(4, 3.71).length === 0,
      'Spundwand: Knopf nur, wenn T unter T_massg liegt (derselbe Weg wie in der Karte)'));
    const model = slopeModel(SLOPE_CASES[0].o);
    const sl = computeSlope(model);
    const result = await suggestSlope(model, computeSlope);
    const sItems = slopeSuggestItems(sl, { status: 'done', result }, model.H);
    checks.push(check(sItems.length === 2 && sItems.every((i) => i.ok && Number.isFinite(i.cost)) && slopeSuggestItems(sl, { status: 'running', n: 2 }, model.H).length === 0 && slopeSuggestItems(sl, null, model.H).length === 0,
      'Böschung: flacher und Grundwasser als Knöpfe, erst wenn die Suche fertig ist'));
    setLanguage('en', { store: false });
    const en = suggestBarHtml([...wallSuggestItems(suggestWall(wm, wallEvaluate)), ...earthSuggestItems({ ok: false, max: 5 })], { concrete: true })
      + suggestBarHtml(footingSuggestItems(suggestFooting(fm, computeFooting), suggestFootingDepth(fm, computeFooting)))
      + suggestBarHtml(slopeSuggestItems(sl, { status: 'done', result }, model.H)) + suggestBarHtml(sheetSuggestItems(1, 3.71)) + suggestBarHtml([], { running: true });
    const german = en.replace(/<[^>]+>/g, ' ').match(/[äöüÄÖÜß]|\b(bisher|Ferse|Sporn|Nocke|übernehmen|Beton|Neigung|Grundwasser|Sucht|empfohlen|Kippen|Gleiten)\b/);
    checks.push(check(!german && en.includes('Adopt heel') && en.includes('least additional concrete') && en.includes('Searching for solutions'), `Englisch ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return { title: 'Lösungsvorschläge: Leiste unter der Skizze (Reihenfolge, Knöpfe, Englisch)', checks };
}

export async function testGroups() {
  return [await slopeGroup(), footingGroup(), await htmlGroup(), gridGroup(), wallGroup(), depthGroup(), await barGroup()];
}
