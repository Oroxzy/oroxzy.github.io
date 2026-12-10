// Tests der Lösungsvorschläge (suggest.js) und ihrer Abschnitte in den Ergebniskarten (app.js): Böschung flacher bzw.
// Grundwasser tiefer, Fundament breiter. Modelle frei gewählt; jeder Vorschlag wird mit dem Rechenkern nachgeprüft
// (erfüllt, ein Schritt weniger nicht).
import { suggestSlope, suggestFooting, SUGGEST } from './suggest.js';
import { computeSlope } from './slope.js';
import { computeFooting } from './footing.js';
import { sanitizeModel, clone } from './model.js';
import { EXAMPLES } from './examples.js';
import { slopeSuggestHtml, footingSuggestHtml, setPath } from './app.js';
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

export async function testGroups() {
  return [await slopeGroup(), footingGroup(), await htmlGroup()];
}
