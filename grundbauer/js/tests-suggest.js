// Tests der Lösungsvorschläge (suggest.js) und ihrer Abschnitte in den Ergebniskarten (app.js): Böschung flacher bzw.
// Grundwasser tiefer, Fundament rücken, breiter oder tiefer. Modelle frei gewählt; jeder Vorschlag wird mit dem Rechenkern nachgeprüft
// (erfüllt, ein Schritt weniger nicht).
import { suggestSlope, suggestFooting, SUGGEST, gridSearch, suggestWall, suggestWallSite, wallFillPit, WALL_SITE, WALL_FILL, suggestEmbedment, suggestFreeStanding, suggestEarthWays, suggestSheet, SHEET_LONG, WALL_KEY_MIN } from './suggest.js';
import * as earthModule from './earth-pressure.js';
import * as wallModule from './retaining-wall.js';
import { computeSlope } from './slope.js';
import { computeFooting } from './footing.js';
import { computeSheetPile, solveSheetPileDepth } from './sheet-pile.js';
import { sanitizeModel, clone, emptyModel, suggestAnchors, LIMITS } from './model.js';
import { EXAMPLES } from './examples.js';
import {
  embedmentRatio, slopeSuggestHtml, footingSuggestHtml, setPath, compute, wallChecks, suggestBarHtml, slopeSuggestItems, footingSuggestItems, footingAdoptText, wallSuggestItems,
  earthSuggestItems, sheetSuggestItems, sheetOptionItems, slopeEdgeText, slopeSearchBarHtml, earthSuggestBarHtml, earthHtml, freeStandingHtml,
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
    checks.push(check(allOk, `${ex.id}: F = ${f3(v.F)} < ${f3(v.Freq)} → ${good.map((o) => (o.kind === 'water' ? `Grundwasser ${f3(o.gws)} m` : o.kind === 'berm' ? `Berme ${o.b} m` : o.kind === 'load' ? `Auflast ${o.d} m` : `flacher 1 : ${o.parts.map((p) => p.n.toFixed(2)).join(' / ')}`)).join(', ')}, nachgerechnet erfüllt`));
  }
  // flacher reicht nicht (sehr weicher Boden): auch mit 5° nicht erfüllt
  const soft = slopeModel({ H: 10, phi: 0.1, c: 3, beta: 30 });
  const rs = await suggestSlope(soft, computeSlope);
  const sf = rs && rs.options.find((o) => o.kind === 'flatter');
  checks.push(check(sf && !sf.ok && sf.patch === null && sf.F < rs.Freq && sf.parts.every((p) => p.angle === 5),
    `H 10, c 3, φ 0.1°: auch mit 5° nur F = ${f3(sf && sf.F)} – flacher allein reicht nicht`));
  // Verschieden geneigte Teile (Fehler bis 30.12.2026): Die Suche endete, sobald der flachste Teil 5° erreichte, und meldete „auch mit
  // 5° nicht erfüllt“ mit dem F dieses Zwischenstands. Jetzt bleibt er bei 5° stehen, die steileren werden weiter flacher; hier genügt es
  // dann, nur den obersten Teil flacher zu machen
  const uneven = (phi, c, beta, upper) => slopeModel({ H: 7, q: 5, phi, c, beta, berms: [{ z: 2.5, b: 2, angle: upper }], method: 'sia267' });
  for (const beta of [6, 5]) {
    const model = uneven(26, 3, beta, 45);
    const r = await suggestSlope(model, computeSlope);
    const o = r && r.options.find((x) => x.kind === 'flatter');
    const after = o && o.ok ? verdictOf(patched(model, o.patch)) : null;
    const less = o && o.ok ? verdictOf(patched(model, { 'slope.berms.0.angle': angleOf(o.parts[0].n - SUGGEST.step) })) : null;
    checks.push(check(o && o.ok && o.only === 2 && o.parts.length === 1 && o.parts[0].nr === 2 && o.parts[0].angle > 5 && o.parts[0].angle < 45 && Object.keys(o.patch).join() === 'slope.berms.0.angle'
      && after.ok && Math.abs(after.F - o.F) < 1e-12 && less && !less.ok,
      `unten ${beta}°, oben 45°: nur oben 1 : ${o && o.ok ? o.parts[0].n.toFixed(2) : '–'} → F = ${f3(after && after.F)}, einen Schritt steiler F = ${f3(less && less.F)} nicht (vorher „auch mit 5° nicht erfüllt“)`));
  }
  const weak = uneven(1, 2, 8, 40);
  const rw = await suggestSlope(weak, computeSlope);
  const wf = rw && rw.options.find((o) => o.kind === 'flatter');
  const flat5 = verdictOf(patched(weak, { 'slope.angle': 5, 'slope.berms.0.angle': 5 }));
  checks.push(check(wf && !wf.ok && wf.parts.every((p) => p.angle === 5) && !flat5.ok && Math.abs(wf.F - flat5.F) < 1e-12,
    `unten 8°, oben 40°, φ 1°, c 2: auch mit 5° nur F = ${f3(wf && wf.F)} – wirklich mit beiden Teilen auf 5° gerechnet (${f3(flat5.F)})`));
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

// Vorschläge mit wenig Platz (Wunsch vom 30.12.2026: „warum werden nicht erst bermen eingebaut“): Berme, Auflast abrücken, nur der
// oberste Teil flacher. Jeder Vorschlag nachgerechnet, ein Schritt weniger reicht nicht; Zahlen frei gewählt
const layered = (o) => sanitizeModel({
  v: 1, mode: 'slope', H: o.H, q: o.q ?? 0, gws: o.gws ?? null,
  layers: o.layers.map(([h, gamma, phi, c], id) => ({ id, side: 'active', h, gamma, phi, c, ME: null })),
  slope: { angle: o.beta, water: 'level', berms: o.berms ?? [], qDist: o.qDist ?? 0, method: 'sia267' },
});
const lengthOf = (model) => {
  const parts = computeSlope(model).geometry.parts;
  return Math.max(...parts.flatMap((p) => [p.x0, p.x1])) - Math.min(...parts.flatMap((p) => [p.x0, p.x1]));
};
const CLAY = { H: 6, q: 10, beta: 38.66, layers: [[9, 20, 25, 6]] };
const EDGE = { H: 7, q: 35, beta: 16, layers: [[0.9, 19, 32, 0], [10, 18.5, 35, 0]] };

async function spaceGroup() {
  const checks = [];
  const keep = lang();
  const kind = (r, k) => r && r.options.find((o) => o.kind === k);
  const same = (a, b) => Math.abs(a - b) < 1e-9 * Math.abs(b);
  try {
    setLanguage('de', { store: false });
    // Berme genügt und braucht weniger Platz als flacher
    const clay = layered(CLAY);
    const rc = await suggestSlope(clay, computeSlope);
    const berm = kind(rc, 'berm');
    const flat = kind(rc, 'flatter');
    const after = berm && berm.ok ? patched(clay, berm.patch) : null;
    const narrower = berm && berm.ok ? [2, 3, 4].map((z) => verdictOf(patched(clay, { 'slope.berms': [{ z, b: berm.b - SUGGEST.bermStep, angle: null }] }))) : [];
    checks.push(check(after && after.slope.berms.length === 1 && verdictOf(after).ok && same(verdictOf(after).F, berm.F) && berm.b > SUGGEST.bermMin && narrower.every((v) => !v.ok)
      && berm.space === berm.b && berm.b < flat.space,
    `Lehm 6 m: Berme ${berm && berm.b} m auf z = ${berm && berm.z} m → F_d = ${f3(berm && berm.F)}; 25 cm schmaler auf keiner Höhe (${narrower.map((v) => f3(v.F)).join(' / ')}); flacher braucht ${flat && flat.space.toFixed(2)} m`));
    checks.push(check(same(lengthOf(patched(clay, flat.patch)) - lengthOf(clay), flat.space) || Math.abs(lengthOf(patched(clay, flat.patch)) - lengthOf(clay) - flat.space) < 1e-5,
      `Mehrbedarf an Platz = Länge der Böschung nachher − vorher: ${flat.space.toFixed(2)} m`));
    const load = kind(rc, 'load');
    const bare = verdictOf(patched(clay, { q: 0 }));
    checks.push(check(load && !load.ok && load.d === null && load.patch === null && same(load.F, bare.F) && !bare.ok, `Lehm: auch ohne Auflast nur F_d = ${f3(bare.F)} – abrücken allein reicht nicht`));
    // Auflast abrücken: kleinster Abstand, alle kleineren im Raster reichen nicht (F steigt mit dem Abstand)
    const edge = layered(EDGE);
    const re = await suggestSlope(edge, computeSlope);
    const far = kind(re, 'load');
    const dists = far && far.ok ? [0.3, 0.45, far.d - 0.05, far.d, far.d + 0.05].map((d) => verdictOf(patched(edge, { 'slope.qDist': d }))) : [];
    checks.push(check(far && far.ok && far.d0 === 0 && onGrid(far.d) && dists.length === 5 && dists.slice(0, 3).every((v) => !v.ok) && dists.slice(3).every((v) => v.ok) && dists.every((v, i) => i === 0 || v.F > dists[i - 1].F) && same(dists[3].F, far.F),
      `Auflast ${far && far.d} m von der Kante: F_d = ${dists.map((v) => f3(v.F)).join(' < ')}; 5 cm näher reicht nicht`));
    // Berme berührt den massgebenden Bruch nicht: F bleibt mit einer breiten Berme auf jeder Höhe gleich
    const none = kind(re, 'berm');
    const withBerm = [1, 2.35, 3.5, 4.65].map((z) => verdictOf(patched(edge, { 'slope.berms': [{ z, b: 3, angle: null }] })).F);
    checks.push(check(none && !none.ok && none.reason === 'body' && !none.more && withBerm.every((F) => F <= re.F * (1 + 1e-9)), `kleiner Bruch an der Kante: Berme 3 m auf 4 Höhen F_d = ${withBerm.map(f3).join(' / ')}, ohne ${f3(re.F)}`));
    const sand = layered({ H: 6, beta: 33.69, layers: [[9, 19, 33, 0]] });
    const rs = await suggestSlope(sand, computeSlope);
    const sb = kind(rs, 'berm');
    checks.push(check(sb && !sb.ok && sb.reason === 'infinite' && same(verdictOf(patched(sand, { 'slope.berms': [{ z: 3, b: 5, angle: null }] })).F, rs.F) && !kind(rs, 'load') && !kind(rs, 'water'),
      `Sand ohne Kohäsion: Berme ändert F∞ = ${f3(rs.F)} nicht; ohne Auflast und Wasser keine Zeile dazu`));
    // Nur der oberste Teil: mit zwei Bermen, Bruch ganz oben
    const stepped = layered({ ...EDGE, layers: [[0.9, 19, 32, 3], EDGE.layers[1]], berms: [{ z: 2, b: 1, angle: null }, { z: 4.5, b: 1, angle: 30 }] });
    const rt = await suggestSlope(stepped, computeSlope);
    const top = kind(rt, 'flatter');
    const topLess = top && top.ok ? verdictOf(patched(stepped, { 'slope.berms.1.angle': angleOf(top.parts[0].n - SUGGEST.step) })) : null;
    checks.push(check(top && top.ok && top.only === 3 && Object.keys(top.patch).join() === 'slope.berms.1.angle' && verdictOf(patched(stepped, top.patch)).ok && topLess && !topLess.ok && Math.abs(top.space - 2.5 * (top.parts[0].n - nOf(30))) < 1e-3,
      `nur der oberste Teil: 1 : ${top && top.ok ? `${top.parts[0].n0.toFixed(2)} → 1 : ${top.parts[0].n.toFixed(2)}` : '–'}, braucht ${top && top.ok ? top.space.toFixed(2) : '–'} m; einen Schritt steiler F_d = ${f3(topLess && topLess.F)}`));
    // Berme zwischen bestehenden: Reihenfolge, Neigungen und Breiten der anderen bleiben; mit drei Bermen kein Vorschlag
    const two = layered({ ...CLAY, H: 8, q: 0, berms: [{ z: 1.5, b: 0.5, angle: 45 }], layers: [[12, 20, 25, 7]] });
    const r2 = await suggestSlope(two, computeSlope);
    const b2 = kind(r2, 'berm');
    const list = b2 && b2.ok ? b2.patch['slope.berms'] : [];
    checks.push(check(list.length === 2 && list[0].z === 1.5 && list[0].b === 0.5 && list[0].angle === 45 && list[1].z > 1.5 && list[1].z < 8 && list[1].angle === 45 && list[1].b === b2.b && verdictOf(patched(two, b2.patch)).ok && two.slope.berms.length === 1,
      `zweite Berme über einer bestehenden: z = ${list.map((b) => b.z).join(' / ')} m, b = ${list.map((b) => b.b).join(' / ')} m, Neigung 45° bleibt`));
    // im höchsten Teil hilft keine Berme, im nächsten schon (vorher „auch 7 m breit nur 0.92“)
    const upper = layered({ H: 7, q: 29, beta: 42, berms: [{ z: 3.8, b: 1, angle: null }], layers: [[30, 18, 26, 7.5]] });
    const bu = kind(await suggestSlope(upper, computeSlope), 'berm');
    checks.push(check(bu && bu.ok && bu.z > 3.8 && bu.patch['slope.berms'].length === 2 && verdictOf(patched(upper, bu.patch)).ok, `Berme im niedrigeren oberen Teil: z = ${bu && bu.z} m, b = ${bu && bu.b} m → F_d = ${f3(bu && bu.F)}`));
    // Nur der oberste Teil, deutlich flacher als mit allen Teilen, braucht trotzdem viel weniger Platz
    const wideBerm = layered({ H: 8.75, q: 38, beta: 49.5, layers: [[0.7, 17.5, 26.5, 5.5], [1.05, 17.5, 35, 6.5], [30, 20.5, 24.5, 7]], berms: [{ z: 1.7, b: 3, angle: 34.5 }, { z: 7.1, b: 0.5, angle: null }] });
    wideBerm.slope.qDist = 0.15;
    const tw = kind(await suggestSlope(wideBerm, computeSlope), 'flatter');
    checks.push(check(tw && tw.ok && tw.only === 3 && tw.space < 3 && verdictOf(patched(wideBerm, tw.patch)).ok, `nur der oberste Teil 1 : ${tw && tw.ok ? tw.parts[0].n.toFixed(2) : '–'}: ${tw && tw.ok ? tw.space.toFixed(2) : '–'} m mehr Platz (alle Teile 8.51 m)`));
    // „Alle Teile“ braucht nur wenig mehr Platz: Auch dann wird der oberste Teil bis an diese Grenze geprüft (vorher 1 : 1.15 für beide, 2.75 m)
    const near = layered({ H: 7.75, q: 18, beta: 51.5, layers: [[30, 19, 27, 8.5]], berms: [{ z: 3, b: 1.75, angle: null }] });
    const tn = kind(await suggestSlope(near, computeSlope), 'flatter');
    checks.push(check(tn && tn.ok && tn.only === 2 && tn.space < 2.3 && verdictOf(patched(near, tn.patch)).ok, `nur der oberste Teil 1 : ${tn && tn.ok ? tn.parts[0].n.toFixed(2) : '–'}: ${tn && tn.ok ? tn.space.toFixed(2) : '–'} m mehr Platz statt 2.75 m mit allen Teilen`));
    const three = layered({ ...CLAY, berms: [1.5, 3, 4.5].map((z) => ({ z, b: 0.25, angle: null })) });
    const r3 = await suggestSlope(three, computeSlope);
    checks.push(check(r3 && !kind(r3, 'berm') && kind(r3, 'flatter'), 'mit drei Bermen (Höchstzahl) kein Vorschlag für eine weitere'));
    // Anzeige: Reihenfolge nach Platz, Satz zum kleinen Bruch, Koten, beide Sprachen
    const [slClay, slEdge, slSand, slStepped] = [clay, edge, sand, stepped].map((m) => computeSlope(m));
    const bar = (model, sl, r, crest) => { const items = slopeSuggestItems(sl, { status: 'done', result: r }, model.H, crest); return suggestBarHtml(items, { space: true, lead: slopeEdgeText(sl) }); };
    const kinds = (html) => [...html.matchAll(/data-kind="(\w+)"/g)].map((m) => m[1]).join();
    const card = (sl, r) => slopeSuggestHtml(sl, { status: 'done', result: r });
    const texts = () => [bar(clay, slClay, rc), bar(edge, slEdge, re), bar(sand, slSand, rs), bar(stepped, slStepped, rt), bar(clay, slClay, rc, 438.5), card(slClay, rc), card(slEdge, re), card(slSand, rs), card(slStepped, rt)];
    const de = texts();
    checks.push(check(kinds(de[0]) === 'berm,flatter' && de[0].includes(`Berme ${berm.b.toFixed(2)} m breit auf z = ${berm.z.toFixed(2)} m einbauen`) && de[0].includes(`braucht ${berm.b.toFixed(2)} m mehr Platz`) && de[0].includes('beste zuerst: am wenigsten Platz')
      && de[0].includes('auch ohne Auflast nur') && !de[0].includes('gb-sbar-lead') && kinds(de[5]) === 'berm,flatter' && de[4].includes(`auf Kote ${(432.5 + berm.z).toFixed(2)} einbauen`),
    'Leiste und Karte Lehm: Berme vor flacher, Mehrbedarf an Platz genannt, im Koten-Modus die Kote'));
    checks.push(check(kinds(de[1]).startsWith('load') && de[1].includes(`Auflast ${far.d.toFixed(2)} m von der Kante abrücken`) && de[1].includes('Böschung bleibt, wie sie ist') && de[1].includes('Eine Berme hilft hier nicht') && de[1].includes('ganz in Schicht 1. Bessere Schichten darunter helfen hier nicht.')
      && de[2].includes('F∞ der Schicht ohne Kohäsion hängt nur von der Neigung ab') && de[3].includes('Nur den obersten Teil flacher: 1 : ') && de[8].includes('Nur der oberste Teil flacher: β<sub>2</sub> = '),
    'Leiste: Auflast zuerst, Satz zum kleinen Bruch an der Kante, Gründe gegen eine Berme, nur der oberste Teil'));
    const far0 = slopeSuggestItems(slEdge, { status: 'done', result: { ...re, options: [{ kind: 'load', ok: false, F: 0.9, d: 14, d0: 0, patch: null }, { kind: 'berm', ok: false, reason: 'narrow', wide: 7, F: 0.9, patch: null }] } }, 7).map((i) => i.text);
    checks.push(check(far0[0].includes('auch 14.00 m von der Kante nur F<sub>d</sub> = 0.90') && far0[1].includes('Eine Berme auf ⅓, ½ oder ⅔ der Höhe reicht allein nicht: auch 7.00 m breit nur F<sub>d</sub> = 0.90'), `nicht genügend: ${far0.join(' ').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<')}`));
    setLanguage('en', { store: false });
    const en = [...texts(), slopeSearchBarHtml(slopeEdgeText(slEdge))].join(' ');
    const german = en.replace(/<[^>]+>/g, ' ').match(/[äöüÄÖÜß]|\b(Berme|Auflast|Kante|Schicht|Schichten|Platz|Kote|nur|bisher|Neigung|einbauen|Bruch|Böschung)\b/);
    checks.push(check(!german && en.includes(`Add a berm ${berm.b.toFixed(2)} m wide at z = ${berm.z.toFixed(2)} m`) && en.includes('best first: least space') && en.includes('more space') && en.includes('Move the surcharge') && en.includes('Flatten only the top part')
      && en.includes('at elevation') && en.includes('A small failure at the crest edge') && en.includes('usually takes 10 to 30 seconds') && !/NaN|undefined|null/.test(en + de.join(' ')), `Englisch vollständig${german ? ` – „${german[0]}“` : ''}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return { title: 'Lösungsvorschläge: Berme, Auflast abrücken, nur der oberste Teil (am wenigsten Platz zuerst)', checks };
}

// Fundament (Vorschläge wie auf der Baustelle, Entscheid vom 30.12.2026). Zahlen frei gewählt, von Hand bzw. mit einer eigenen Rechnung
// ohne App-Code nachgeprüft
const footPad = (o, layers, rest = {}) => sanitizeModel({
  ...exampleModel('fundament-einzel-ausmitte'), q: 0, gws: null, ...rest,
  layers: layers.map(([h, gamma, phi, c = 0, ME = null], id) => ({ id, side: 'active', h, gamma, phi, c, ME })),
  footing: { ...exampleModel('fundament-einzel-ausmitte').footing, shape: 'rect', VQ: 0, eb: 0, el: 0, deltaR: 0, alpha: 0, beta: 0, zs: null, netPressure: false, ...o },
});
const footOk = (model) => {
  const ft = computeFooting(model);
  return { ft, ok: !!(ft.ok && ft.verdict && ft.verdict.ok && ft.pressure.halfOk && !(ft.sliding && !ft.sliding.ok) && ft.slopeValid !== false) };
};
const footOption = (sug, kind) => (sug ? sug.options.find((o) => o.kind === kind) : null) || null;
const footShown = (o) => (o ? `${o.b} × ${o.l}, t ${o.t}, e ${o.eb}/${o.el}, V_G ${o.VG}` : 'keiner');

function footingGroup() {
  const checks = [];
  const suggest = (m) => suggestFooting(m, computeFooting);
  for (const ex of EXAMPLES.filter((e) => e.model.mode === 'footing')) {
    const model = sanitizeModel(clone(ex.model));
    checks.push(check(suggest(model) === null, `${ex.id}: Grundbruch erfüllt → kein Vorschlag`));
    const heavy = clone(model);
    heavy.footing.VG *= 3;
    heavy.footing.VQ *= 3;
    const m = sanitizeModel(heavy);
    const before = JSON.stringify(m);
    const s = suggest(m);
    const bad = !s || !s.options.length ? ['kein Vorschlag'] : s.options.filter((o) => {
      const after = footOk(sanitizeModel(patched(m, o.patch)));
      return !after.ok || Math.abs(after.ft.verdict.eta - o.eta) > 1e-12 || after.ft.verdict.eta > 1;
    }).map((o) => o.kind);
    checks.push(check(!bad.length && JSON.stringify(m) === before, `${ex.id}, dreifache Last: jeder Vorschlag ist nach dem Übernehmen erfüllt (${s && s.options.map((o) => `${o.kind} ${f3(o.eta)}`).join(', ')}${bad.length ? `; nicht: ${bad.join(', ')}` : ''})`));
  }
  // Feste Werte je Weg: b, l, t, e_b, e_l, V_G
  const eccentricSand = footPad({ b: 1.7, l: 2.1, t: 0.8, VG: 950, VQ: 200, eb: 0.25 }, [[6, 19.5, 30]]);
  const layered = footPad({ shape: 'strip', b: 0.9, t: 0.7, VG: 260, VQ: 60 }, [[1.1, 18, 26], [0.6, 20, 33], [0.7, 18, 18, 8], [1, 21, 37], [5, 19, 25, 5]]);
  const rows = [
    ['Last 0.25 m neben der Mitte', eccentricSand, 'side', [2.1, 2.1, 0.8, 0.07, 0, 967]],
    ['Last 0.25 m neben der Mitte', eccentricSand, 'width', [2.15, 2.7, 0.8, 0.25, 0, 995]],
    ['Last 0.25 m neben der Mitte', eccentricSand, 'depth', [1.7, 2.1, 1.65, 0.25, 0, 1026]],
    ['Kiesschicht zwischen weichem Boden', layered, 'width', [2.25, 1, 0.7, 0, 0, 284]],
    ['Kiesschicht zwischen weichem Boden', layered, 'depth', [0.9, 1, 2.4, 0, 0, 299]],
  ];
  for (const [name, m, kind, want] of rows) {
    const o = footOption(suggest(m), kind);
    checks.push(check(o && [o.b, o.l, o.t, o.eb, o.el, o.VG].every((v, i) => Math.abs(v - want[i]) < 1e-9), `${name}, ${kind}: ${footShown(o)} (soll ${want.join(' / ')})`));
  }
  // Eine Stufe weniger reicht nicht: Mehrgewicht hier unabhängig nachgerechnet (25 kN/m³, unter dem Grundwasser 15)
  const loads = (m, change) => {
    const f = m.footing;
    const q = { b: f.b, l: f.shape === 'strip' ? 1 : f.l, t: f.t, eb: f.eb, el: f.el, ...change };
    const size = (b, l, t) => b * l * (25 * Math.max(t, 0.3) - (m.gws === null ? 0 : 10 * Math.max(0, t - m.gws)));
    const extra = size(q.b, q.l, q.t) - size(f.b, f.shape === 'strip' ? 1 : f.l, f.t);
    const out = clone(m);
    Object.assign(out.footing, { b: q.b, t: q.t, eb: q.eb, VG: extra > 1e-9 ? Math.ceil(f.VG + extra - 1e-9) : f.VG }, f.shape === 'strip' ? {} : { l: q.l, el: q.el });
    return out;
  };
  const up5 = (v) => Math.round(Math.ceil(v / 0.05 - 1e-9) * 5) / 100;
  const tooMuch = [];
  let tried = 0;
  for (const phi of [24, 30, 36]) for (const [b, l] of [[1, 1], [1.1, 1.7], [0.95, 2.3], [2, 1.3]]) for (const VG of [400, 700, 1100, 1700, 2600]) for (const gws of [null, 0.4]) {
    const m = footPad({ b, l, t: 1, VG }, [[6, 20, phi]], { gws });
    const s = suggest(m);
    if (!s) continue;
    for (const o of s.options) {
      tried += 1;
      const less = o.kind === 'depth' ? { t: o.t - 0.05 } : o.kind === 'long' ? { [o.size]: o[o.size] - 0.05 } : b <= l ? { b: o.b - 0.05, l: up5(((o.b - 0.05) * l) / b) } : { l: o.l - 0.05, b: up5(((o.l - 0.05) * b) / l) };
      const same = loads(m, { b: o.b, l: o.l, t: o.t });
      if (same.footing.VG !== o.VG) tooMuch.push(`${b} × ${l}, φ ${phi}, V ${VG}, ${o.kind}: V_G ${o.VG} statt ${same.footing.VG}`);
      const smaller = loads(m, less);
      if (smaller.footing.b > b - 1e-9 && smaller.footing.l > l - 1e-9 && smaller.footing.t > 1 - 1e-9 && footOk(smaller).ok) tooMuch.push(`${b} × ${l}, φ ${phi}, V ${VG}, ${o.kind}: eine Stufe weniger reicht auch`);
    }
  }
  checks.push(check(tried > 150 && !tooMuch.length, `${tried} Vorschläge für Rechtecke: V_G mit dem Mehrgewicht richtig, eine Stufe weniger reicht nicht${tooMuch.length ? ` – ${tooMuch[0]}` : ''}`));

  // Rücken: V = 1150, Fundament 1.7 · 2.1 · 0.8 · 25 = 71.4 kN wandert mit → je Meter nur 1078.6/1150 = 0.938 m weniger Ausmitte
  const side = footOption(suggest(eccentricSand), 'side');
  checks.push(check(side && !side.centred && side.grow === 0.4 && Math.abs(side.eb - Math.ceil((0.25 - 0.2 * (1078.6 / 1150)) * 100) / 100) < 1e-9, `Nur auf der Lastseite 0.40 m breiter: e_b = 0.25 − 0.20 · 0.938 = 0.07 m (${side && side.eb})`));
  const light = footPad({ shape: 'strip', b: 1.2, t: 0.8, VG: 120, VQ: 20, eb: 0.45 }, [[6, 20, 34]]);
  const shift = footOption(suggest(light), 'shift');
  // V = 140, Fundament 24 kN/m: Rest 0.45 − 0.15 · 116/140 = 0.326 → 0.33 m
  checks.push(check(shift && shift.moveB === 0.15 && shift.eb === 0.33 && shift.volume === 0 && !('footing.VG' in shift.patch) && suggest(light).options[0].kind === 'shift', `Rücken 0.15 m: e_b = 0.33 m, V_G bleibt, kein Beton, steht zuerst (${footShown(shift)})`));
  const both = suggest(footPad({ b: 1.7, l: 2.1, t: 0.8, VG: 700, VQ: 150, eb: 0.2, el: 0.3 }, [[6, 19.5, 30]]));
  const two = footOption(both, 'shift');
  checks.push(check(two && two.moveB === 0.2 && two.moveL === 0.2 && two.eb === 0.02 && two.el === 0.12 && footOption(both, 'side').size === 'l', `Ausmitte in beiden Richtungen: beide zugleich, breiter in der Richtung mit der grösseren (${footShown(two)})`));
  // genau unter der Last: keine Rundungsreste (b 0.75, e 0.15 liess 1 cm stehen und verwarf den Vorschlag)
  const exact = footOption(suggest(footPad({ b: 0.75, l: 2.25, t: 0.95, VG: 143, VQ: 43, eb: 0.15 }, [[1.5, 18, 22]])), 'shift');
  checks.push(check(exact && exact.eb === 0 && Math.abs(exact.moveB - 0.191) < 0.001, `Ganz unter die Last: e_b = 0, Weg ${exact && exact.moveB} m`));
  // über die Mitte hinaus nicht nur auf einer Seite: dann mittig und auf beiden Seiten breiter
  const past = suggest(footPad({ b: 2, l: 1.5, t: 0.8, VG: 700, VQ: 200, eb: 0.05 }, [[6, 19, 28]]));
  const mid = footOption(past, 'side');
  checks.push(check(mid && mid.centred && mid.eb === 0 && mid.grow / 2 > 0.05, `Mehr Breite als bis zur Mitte: mittig unter der Last (${footShown(mid)})`));
  checks.push(check(past.centredEta > 1 && footOption(past, 'shift') === null, `Rücken allein reicht nicht: η mittig = ${f3(past.centredEta)}`));
  const thin = suggest(footPad({ b: 1, l: 1, t: 0.8, VG: 4000, eb: 0.1 }, [[6, 19, 28]]));
  checks.push(check(thin && !footOption(thin, 'side') && footOption(thin, 'width'), 'Einseitig höchstens 3-mal so lang wie breit: sonst nur auf allen Seiten'));

  // Gleiches Ergebnis, egal welche Seite als b eingegeben ist
  const turned = [];
  for (const [b, l] of [[1, 1.5], [1.4, 3.6], [1.27, 1.93], [0.8, 9], [1, 15]]) for (const [VG, e] of [[900, 0], [1800, 0], [900, 0.2]]) {
    const layer = [[2, 19, 30], [8, 19, 26, 3]];
    const key = (s, swap) => s && s.options.map((o) => [o.kind, ...(swap ? [o.l, o.b, o.el, o.eb] : [o.b, o.l, o.eb, o.el]), o.t, o.VG].join(' ')).join(' | ');
    const [a, c] = [key(suggest(footPad({ b, l, t: 0.8, VG, eb: e }, layer))), key(suggest(footPad({ b: l, l: b, t: 0.8, VG, el: e }, layer)), true)];
    if (a !== c) turned.push(`${b} × ${l}, V ${VG}, e ${e}: ${a} / ${c}`);
  }
  checks.push(check(!turned.length, `b und l vertauscht eingegeben: dieselben Vorschläge${turned.length ? ` – ${turned[0]}` : ''}`));

  // Weichere Schicht darunter: unabhängig nachgerechnet. Kraft auf der Schicht = Bodenspannung dort · Fläche + Last − Boden, den das
  // Fundament verdrängt; H bleibt gleich und greift d höher an
  const weakEta = (m, o) => {
    const f = m.footing;
    const isStrip = f.shape === 'strip';
    const stress = (z) => {
      let sum = m.q || 0;
      let top = 0;
      m.layers.forEach((x, k) => {
        const end = k === m.layers.length - 1 ? 1e9 : top + x.h;
        const [z1, z2] = [Math.min(z, top), Math.min(z, end)];
        sum += (z2 - z1) * x.gamma - (m.gws === null ? 0 : 10 * (Math.max(z2, m.gws) - Math.max(z1, m.gws)));
        top += x.h;
      });
      return sum;
    };
    let worst = 0;
    let nr = 0;
    let top = 0;
    m.layers.forEach((x, k) => {
      const d = top - o.t;
      if (k && d > 1e-9 && d < 3 * (isStrip ? o.b : Math.min(o.b, o.l))) {
        const [B, Lx] = [o.b + d, isStrip ? 1 : o.l + d];
        const G = stress(top) * B * Lx - stress(o.t) * o.b * (isStrip ? 1 : o.l);
        const V = f.gammaG * o.VG + f.gammaQ * f.VQ;
        const W = V + f.gammaG * G;
        const H = V * Math.tan(f.deltaR * DEG);
        const c = clone(m);
        Object.assign(c.footing, { b: B, t: top, VG: o.VG + G, alpha: 0, zs: null, eb: (o.eb * V + H * d) / W, deltaR: Math.atan(H / W) / DEG }, isStrip ? {} : { l: Lx, el: (o.el * V) / W });
        const ft = computeFooting(c);
        const eta = ft.verdict ? ft.verdict.eta : Infinity;
        if (eta > 1 && eta > worst) [worst, nr] = [eta, k + 1];
      }
      top += x.h;
    });
    return { eta: worst, nr };
  };
  const weakOf = (o) => (o ? o.cautions.find((c) => c.code === 'weak') : null) || null;
  const beside = footPad({ b: 2, l: 1.2, t: 1.8, VG: 2060 }, [[3.8, 20, 31], [6, 18, 0, 30]]);
  const soft = [
    ['Boden neben dem Fundament zählt mit', beside],
    ['weit unter der Sohle', footPad({ b: 1.4, l: 3, t: 1, VG: 1700, VQ: 200 }, [[3.8, 20, 31], [5, 17, 0, 12]])],
    ['fast 3 · b unter der Sohle', footPad({ b: 1.7, l: 3, t: 1, VG: 2300 }, [[5.7, 20, 32], [9, 17, 0, 6]])],
    ['zwei weiche Schichten', footPad({ b: 1.8, l: 2.6, t: 1, VG: 3400 }, [[2, 20, 34], [0.9, 18, 20, 5], [1, 17, 0, 25], [6, 21, 27]])],
    ['im Grundwasser, mit q', footPad({ b: 1.8, l: 2.2, t: 1, VG: 3000 }, [[2.2, 20, 33], [6, 17, 0, 35]], { gws: 1.2, q: 10 })],
    ['schiefe Last', footPad({ b: 2.5, l: 1.8, t: 1, VG: 2300, deltaR: 6 }, [[2.9, 20, 32], [6, 18, 0, 30]])],
    ['geneigte Sohle', footPad({ b: 1.8, l: 2.4, t: 1, VG: 2900, alpha: 6 }, [[2.1, 20, 34], [6, 18, 0, 38]])],
    ['Ausmitte', footPad({ b: 1.7, l: 2.3, t: 0.8, VG: 1300, eb: 0.15, el: 0.2 }, [[2, 20, 32], [6, 18, 0, 34]])],
    ['zwei Schichten tragen nicht', footPad({ shape: 'strip', b: 1.2, t: 1, VG: 450, VQ: 150, deltaR: 1 }, [[2.2, 20, 33], [0.8, 18, 0, 25], [1, 20, 36], [20, 18, 0, 30]])],
    ['Streifen', footPad({ shape: 'strip', b: 1.2, t: 1, VG: 700 }, [[1.8, 20, 34], [1, 18, 0, 40], [8, 21, 36]], { gws: 1.4 })],
  ];
  const wrongWeak = [];
  let weakCount = 0;
  for (const [name, m] of soft) for (const o of suggest(m).options) {
    const want = weakEta(m, o);
    const got = weakOf(o);
    weakCount += got ? 1 : 0;
    if (got ? got.nr !== want.nr || Math.abs(got.eta - want.eta) > 1e-9 : want.eta > 1) wrongWeak.push(`${name}, ${o.kind}: ${got ? `Schicht ${got.nr}, η ${f3(got.eta)}` : 'kein Hinweis'} statt Schicht ${want.nr}, η ${f3(want.eta)}`);
  }
  checks.push(check(weakCount >= 12 && !wrongWeak.length, `Weichere Schicht unter der Sohle: ${weakCount} Hinweise stimmen mit der eigenen Rechnung überein${wrongWeak.length ? ` – ${wrongWeak[0]}` : ''}`));
  // Trägt nirgends alles, bleibt der erste Treffer (t = 1.35 m über Schicht 2), nicht der auf Schicht 3
  const both2 = footOption(suggest(footPad({ shape: 'strip', b: 1.2, t: 1, VG: 600 }, [[2.2, 20, 33], [0.8, 18, 0, 25], [1, 20, 36], [20, 18, 0, 30]])), 'depth');
  checks.push(check(both2 && both2.t === 1.35 && weakOf(both2).nr === 2, `Tiefer trägt nirgends alles: erster Treffer mit Hinweis (t = ${both2 && both2.t} m)`));
  const long = footOption(suggest(beside), 'long');
  checks.push(check(weakOf(long) && Math.abs(weakOf(long).eta - 1.136) < 0.001, `Ohne den Boden neben dem Fundament wäre es η = 0.979 und kein Hinweis (η = ${weakOf(long) && f3(weakOf(long).eta)})`));
  const none = footOption(suggest(footPad({ b: 1.2, l: 1.5, t: 0.8, VG: 700, VQ: 200 }, [[1.2, 18, 24, 3], [0.8, 20, 36], [2, 17, 0, 0], [5, 20, 33]])), 'depth');
  checks.push(check(weakOf(none) && weakOf(none).nr === 3 && weakOf(none).eta === null, 'Schicht darunter ohne Festigkeit (φ = 0, c = 0): Hinweis ohne η'));
  // Tiefer: nicht auf dem Kies über der weichen Schicht stehen bleiben (t = 1.10 m), sondern bis auf Schicht 4
  const ls = suggest(layered);
  const deep = footOption(ls, 'depth');
  const thinTop = clone(layered);
  Object.assign(thinTop.footing, { t: 1.1, VG: 269 });
  checks.push(check(deep && deep.t === 2.4 && deep.layer === 4 && !weakOf(deep) && footOk(thinTop).ok && weakEta(thinTop, { b: 0.9, l: 1, t: 1.1, eb: 0, el: 0, VG: 269 }).eta > 1.2, `Tiefer bis auf eine Schicht, unter der alles trägt: t = ${deep && deep.t} m auf Schicht ${deep && deep.layer}`));
  // Reihenfolge: ohne „Achtung“, dann mit, zuletzt was darunter nicht trägt
  const last = suggest(soft[soft.length - 1][1]).options;
  checks.push(check(ls.options[0].kind === 'width' && last.map((o) => `${o.kind} ${o.cautions.map((c) => c.code).join('+')}`).join() === 'depth water+pit,width weak' && last[1].volume < last[0].volume, `Weiche Schicht darunter steht zuletzt, auch mit weniger Aushub (${last.map((o) => o.kind).join(', ')})`));
  const good = suggest(footPad({ b: 1.2, l: 1.5, t: 0.8, VG: 700, VQ: 200 }, [[1.2, 18, 24, 3], [8, 20, 36]]));
  checks.push(check(good.options[0].kind === 'depth' && good.options[0].t === 1.2 && good.options[0].layer === 2 && !good.options[0].cautions.length, `Lehm über Kies: tiefer bis auf den Kies zuerst (t = ${good.options[0].t} m)`));
  const wet = footOption(suggest(footPad({ b: 1.4, l: 1.8, t: 1, VG: 750, VQ: 250 }, [[6, 20, 31]], { gws: 0.5 })), 'depth');
  checks.push(check(wet && wet.cautions.map((c) => c.code).join() === 'water,pit' && Math.abs(wet.cautions[0].depth - (wet.t - 0.5)) < 1e-9, `Tiefer ins Grundwasser und unter 1.50 m: zwei Hinweise (t = ${wet && wet.t} m)`));
  const clay = suggest(footPad({ b: 1.5, l: 1.5, t: 1, VG: 1500, VQ: 500 }, [[12, 18, 0, 20]]));
  checks.push(check(clay.options.length === 1 && clay.options[0].kind === 'width' && clay.options[0].b === 6 && clay.options[0].cautions[0].code === 'wide', `Weicher Ton: ${footShown(clay.options[0])}, breiter als 4 m → Achtung; tiefer bringt mit dem Mehrgewicht nichts`));

  // Schiefe Last: Die tiefere Sohle trifft sie weiter aussen
  const slanted = footOption(suggest(footPad({ b: 2, l: 2.5, t: 0.8, VG: 1300, deltaR: 3 }, [[8, 19, 29]])), 'depth');
  checks.push(check(slanted && slanted.eb === Math.ceil((slanted.t - 0.8) * Math.tan(3 * DEG) * 100 - 1e-6) / 100 && slanted.eb > 0, `Tiefer mit δ_R = 3°: e_b = Δt · tan δ_R (${footShown(slanted)})`));
  // Resultierende ausserhalb der Sohle, feste über weicher Schicht, Setzung vorher und nachher
  const out = suggest(footPad({ b: 1, l: 1.4, t: 0.8, VG: 180, VQ: 40, eb: 0.6 }, [[6, 20, 32]]));
  checks.push(check(out && out.options.map((o) => o.kind).join() === 'shift,side,width', `Last neben der Sohle: ${out && out.options.map((o) => o.kind).join(', ')}`));
  const firm = footOption(suggest(footPad({ b: 2.5, l: 3.6, t: 0.8, VG: 4500, VQ: 600 }, [[2, 19, 33], [20, 19, 22, 10]])), 'depth');
  checks.push(check(firm && firm.t < 2, `Feste über weicher Schicht: der erste Treffer über der Schichtgrenze (t = ${firm && firm.t} m)`));
  const settling = suggest(footPad({ b: 1.4, l: 1.8, t: 1, VG: 900, VQ: 250, zs: 6 }, [[6, 19, 30, 0, 15]]));
  const wide = footOption(settling, 'width');
  checks.push(check(settling.s0 > 0 && wide && wide.s > 0 && wide.s < settling.s0 && Math.abs(computeFooting(patched(footPad({ b: 1.4, l: 1.8, t: 1, VG: 900, VQ: 250, zs: 6 }, [[6, 19, 30, 0, 15]]), wide.patch)).settlement.sCm - wide.s) < 1e-12, `Setzung vorher und nachher: ${f3(settling.s0)} → ${wide && f3(wide.s)} cm`));

  const damp = suggest(footPad({ shape: 'strip', b: 1, t: 1.4, VG: 300 }, [[9, 20, 32]], { gws: 0.5 })).options;
  checks.push(check(damp.map((o) => `${o.kind} ${o.cautions.map((c) => c.code).join('+')}`).join() === 'width ,depth water' && damp[1].volume < damp[0].volume, 'Tiefer ins Grundwasser steht hinter „breiter“, auch mit weniger Aushub'));
  // Klaffende Fuge allein: Tragfähigkeit erfüllt, Fuge über die Hälfte
  const gap = footPad({ shape: 'strip', b: 1.2, t: 0.8, VG: 60, eb: 0.45 }, [[6, 20, 36]]);
  const gapFt = computeFooting(gap);
  const gapSug = suggest(gap);
  checks.push(check(gapFt.verdict.ok && !gapFt.pressure.halfOk && gapSug.options.map((o) => `${o.kind} ${o.b} ${o.eb}`).join() === 'shift 1.2 0.39,side 1.3 0.42,width 1.35 0.45', `Nur die klaffende Fuge: e ≤ b/3 überall (${gapSug.options.map(footShown).join(' | ')})`));
  // Rücken höchstens um die halbe Seite: V = 47, davon 44 Eigengewicht – sonst weiter als b/2 = 1.10 m
  const heavy = suggest(footPad({ shape: 'strip', b: 2.2, t: 0.8, VG: 33, VQ: 14, eb: 0.8 }, [[6, 20, 18]]));
  checks.push(check(heavy && heavy.options.length && !footOption(heavy, 'shift') && !footOption(heavy, 'side'), `Fast nur Eigengewicht: kein Rücken, gleich breit einseitig entfällt (${heavy && heavy.options.map((o) => o.kind).join(', ')})`));
  const edgeMove = footOption(suggest(footPad({ b: 1, l: 1.4, t: 0.8, VG: 180, VQ: 40, eb: 0.6 }, [[6, 20, 32]])), 'shift');
  checks.push(check(edgeMove && edgeMove.moveB <= 0.5, `Rücken ${edgeMove && edgeMove.moveB} m ≤ halbe Seite`));
  // V = 80, Fundament 57.6: 0.75 m Weg würde reichen, die halbe Länge ist 0.60 m
  const across = suggest(footPad({ b: 2.4, l: 1.2, t: 0.8, VG: 80, el: 0.6 }, [[6, 20, 32]]));
  checks.push(check(across && !footOption(across, 'shift') && footOption(across, 'side').size === 'l', 'Rücken in Richtung l: höchstens l/2'));
  // Richtung: grösseres e/b, nicht grösseres e
  const ratio = suggest(footPad({ b: 1.2, l: 2.4, t: 0.8, VG: 600, eb: 0.2, el: 0.25 }, [[6, 20, 31]]));
  checks.push(check(footOption(ratio, 'side').size === 'b' && footOption(ratio, 'side').b === 1.4, `Einseitig breiter, wo e/b grösser ist: 0.2/1.2 vor 0.25/2.4 (${footShown(footOption(ratio, 'side'))})`));
  // Auflast q liegt auch auf der neuen Fläche: 1.4 × 1.8 → ΔA · (25 + 12)
  const loaded = suggest(footPad({ b: 1.4, l: 1.8, t: 1, VG: 1700 }, [[6, 20, 30]], { q: 12 }));
  const lw = footOption(loaded, 'width');
  checks.push(check(lw && loaded.surcharge && lw.VG === Math.ceil(1700 + (lw.b * lw.l - 1.4 * 1.8) * 37 - 1e-9), `q = 12 auf der neuen Fläche in V_G: ${footShown(lw)}`));
  // Geneigte Sohle: Mit dem Mehrgewicht wird die Last steiler, das Fundament darf die Sohle nicht hinunter gleiten
  const inclined = [];
  let onSlope = 0;
  for (const alpha of [8, 12, 16, 20]) for (const deltaR of [2, 5, 8]) for (const VG of [200, 500, 900]) {
    const m = footPad({ b: 1.3, l: 2, t: 0.5, VG, alpha, deltaR }, [[9, 19, 24]]);
    const sug = suggest(m);
    for (const o of sug ? sug.options : []) {
      onSlope += 1;
      const same = patched(m, o.patch);
      same.footing.deltaR = Math.atan((Math.tan(deltaR * DEG) * VG) / o.VG) / DEG; // H bleibt gleich
      if (!footOk(same).ok) inclined.push(`α ${alpha}, δ ${deltaR}, V ${VG}, ${o.kind}`);
    }
  }
  checks.push(check(onSlope > 10 && !inclined.length, `Geneigte Sohle: ${onSlope} Vorschläge halten auch mit gleich grosser waagrechter Last${inclined.length ? ` – ${inclined[0]}` : ''}`));
  const steepBase = footPad({ b: 1.3, l: 2, t: 0.5, VG: 300, alpha: 24, deltaR: 9 }, [[9, 19, 20]]);
  const down = suggest(steepBase);
  const wider = { 'footing.b': 2.8, 'footing.l': 4.35, 'footing.VG': 420 };
  checks.push(check(down && !down.options.length && footOk(patched(steepBase, wider)).ok && !footOk(patched(steepBase, { ...wider, 'footing.deltaR': Math.atan((Math.tan(9 * DEG) * 300) / 420) / DEG })).ok, 'Steile Sohle: 2.80 × 4.35 m hielte nur mit dem alten δ_R – kein Vorschlag'));
  // Grenzen der Suche und Hinweise
  const slim = footPad({ b: 1, l: 1.4, t: 1, VG: 1500 }, [[9, 20, 33]]);
  const slimSug = suggest(slim);
  checks.push(check(slimSug && !footOption(slimSug, 'long') && footOption(slimSug, 'width') && footOk(patched(slim, { 'footing.l': 4.2, 'footing.VG': 1570 })).ok, 'Nur länger: höchstens 3-mal so lang wie breit, auch wenn 4.20 m reichen würde'));
  const surface = suggest(footPad({ b: 1, l: 1, t: 0, VG: 90 }, [[6, 20, 30]]));
  checks.push(check(footOption(surface, 'width').b === 1.35 && footOption(surface, 'width').VG === 97, `Auf dem Gelände (t = 0) zählt das Mehrgewicht über 0.30 m: ${footShown(footOption(surface, 'width'))}`));
  const large = suggest(footPad({ b: 6, l: 6, t: 0.5, VG: 60000 }, [[40, 19, 27]]));
  const pits = footOption(large, 'depth');
  checks.push(check(pits && pits.t === 7.35 && Math.abs(pits.volume - 36 * 6.85) < 1e-9, `Grosses Fundament: tiefer als 3 m gesucht, Aushub 36 · 6.85 m³ (t = ${pits && pits.t} m)`));
  const endless = suggest(footPad({ b: 6, l: 6, t: 0.5, VG: 90000 }, [[60, 19, 27]]));
  checks.push(check(endless && !footOption(endless, 'depth') && footOk(patched(footPad({ b: 6, l: 6, t: 0.5, VG: 90000 }, [[60, 19, 27]]), { 'footing.t': 11, 'footing.VG': 99450 })).ok, 'Mehr als 10 m tiefer wird nicht vorgeschlagen, auch wenn es reichen würde'));
  const almost = suggest(footPad({ b: 3, l: 3, t: 1, VG: 12000 }, [[20, 20, 34]]));
  checks.push(check(footOption(almost, 'width').b === 4.1 && footOption(almost, 'width').cautions.map((c) => c.code).join() === 'wide' && footOption(almost, 'long').l === 6.3 && !footOption(almost, 'long').cautions.length, `Kürzere Seite über 4 m: Achtung (${almost.options.map(footShown).join(' | ')})`));
  const old = footPad({ b: 1.4, l: 1.8, t: 1.65, VG: 1700 }, [[9, 20, 31]], { gws: 1.2 });
  const already = suggest(old);
  checks.push(check(already && footOption(already, 'depth') && footOption(already, 'depth').cautions.map((c) => c.code).join() === 'water' && footOption(already, 'width').cautions.length === 0, 'Schon tiefer als 1.50 m: kein Hinweis zur Baugrube; Grundwasser nur beim Weg „tiefer“'));

  // Kein Weg: gleitet ohne Kohäsion, Gelände zu steil, Last zu gross; ohne Last kein Vorschlag
  const slides = suggest(footPad({ b: 1.5, l: 1.8, t: 1, VG: 520, VQ: 120, deltaR: 32 }, [[6, 20, 33]]));
  const steep = suggest(footPad({ b: 1.5, l: 1.8, t: 1, VG: 900, beta: 29 }, [[6, 20, 32]]));
  const over = suggest(footPad({ shape: 'strip', b: 1.2, t: 0.8, VG: 1e6 }, [[9, 18, 0, 20]]));
  const downhill = suggest(footPad({ shape: 'strip', b: 2.6, t: 0.8, VG: 70, alpha: 26 }, [[6, 20, 24]]));
  checks.push(check(slides && !slides.options.length && slides.slid && !slides.down && steep && !steep.options.length && steep.steep && over && !over.options.length && downhill && !downhill.options.length && downhill.down && down.tips && !down.down, 'Gleitet ohne Kohäsion, β ≥ φ_d, 10⁶ kN/m auf weichem Ton oder steile Sohle: kein Weg, Grund genannt'));
  checks.push(check(suggest(footPad({ VG: 0 }, [[6, 20, 30]])) === null && suggest({ ...eccentricSand, mode: 'wall' }) === null && suggestFooting(eccentricSand, null) === null, 'Ohne Last, andere Berechnung, kein Rechenkern: null'));
  // Rechenaufwand: auch ohne Lösung bleibt die Suche kurz (sie läuft bei jeder Eingabe)
  let runs = 0;
  suggestFooting(footPad({ b: 1.5, l: 1.8, t: 1, VG: 520, VQ: 120, deltaR: 32, eb: 0.3 }, [[6, 20, 33]]), (x) => { runs += 1; return computeFooting(x); });
  checks.push(check(runs > 20 && runs < 400, `Suche ohne Lösung: ${runs} Rechnungen`));
  return { title: 'Lösungsvorschläge: Fundament wie auf der Baustelle (suggestFooting)', checks };
}

function footingTextGroup() {
  const checks = [];
  const keep = lang();
  const suggest = (o, layers, rest) => suggestFooting(footPad(o, layers, rest), computeFooting);
  const sets = {
    side: suggest({ b: 1.7, l: 2.1, t: 0.8, VG: 950, VQ: 200, eb: 0.25, zs: 5 }, [[6, 19.5, 30, 0, 30]]),
    layered: suggest({ shape: 'strip', b: 0.9, t: 0.7, VG: 260, VQ: 60 }, [[1.1, 18, 26], [0.6, 20, 33], [0.7, 18, 18, 8], [1, 21, 37], [5, 19, 25, 5]]),
    both: suggest({ b: 1.7, l: 2.1, t: 0.8, VG: 700, VQ: 150, eb: 0.2, el: 0.3 }, [[6, 19.5, 30]]),
    shift: suggest({ shape: 'strip', b: 1.2, t: 0.8, VG: 120, VQ: 20, eb: 0.45, deltaR: 2 }, [[6, 20, 34]]),
    wet: suggest({ b: 1.4, l: 1.8, t: 1, VG: 750, VQ: 250 }, [[6, 20, 31]], { gws: 0.5 }),
    clay: suggest({ b: 1.5, l: 1.5, t: 1, VG: 1500, VQ: 500 }, [[12, 18, 0, 20]]),
    slides: suggest({ b: 1.5, l: 1.8, t: 1, VG: 520, VQ: 120, deltaR: 32 }, [[6, 20, 33]]),
    steep: suggest({ b: 1.5, l: 1.8, t: 1, VG: 900, beta: 29 }, [[6, 20, 32]]),
    down: suggest({ shape: 'strip', b: 2.6, t: 0.8, VG: 70, alpha: 26 }, [[6, 20, 24]]),
    tips: suggest({ b: 1.3, l: 2, t: 0.5, VG: 300, alpha: 24, deltaR: 9 }, [[9, 19, 20]]),
    centred: suggest({ b: 1.4, l: 1.7, t: 0.8, VG: 900, eb: 0.1 }, [[6, 19.5, 30]]),
    weak: suggest({ shape: 'strip', b: 1.2, t: 1, VG: 700 }, [[1.8, 20, 34], [1, 18, 0, 40], [8, 21, 36]], { gws: 1.4 }),
    none: suggest({ b: 1.2, l: 1.5, t: 0.8, VG: 700, VQ: 200 }, [[1.2, 18, 24, 3], [0.8, 20, 36], [2, 17, 0, 0], [5, 20, 33]]),
    other: suggest({ b: 1.7, l: 2.1, t: 0.8, VG: 1300, eb: 0.1, el: 0.12 }, [[6, 19.5, 30]], { q: 5 }),
  };
  const bar = (key) => suggestBarHtml(footingSuggestItems(sets[key]), { site: true });
  const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' ');
  try {
    setLanguage('de', { store: false });
    const side = bar('side');
    checks.push(check(/class="small primary" data-action="suggest-apply" data-kind="side">Nur auf der Lastseite 0\.40\u00a0m breiter: b = 2\.10\u00a0m<\/button> <span class="gb-tag is-accent">empfohlen/.test(side)
      && plain(side).includes('beste zuerst: möglichst ohne „Achtung“, dann am wenigsten Aushub und Beton') && plain(bar('both')).includes('beste zuerst: am wenigsten Aushub und Beton') && plain(side).includes('bisher 1.70 m, eb = 0.25 → 0.07 m → η =') && plain(side).includes('· +0.7 m³ Aushub und Beton · s = ')
      && plain(side).includes('Unter die Last rücken allein reicht nicht: auch mittig ist η = 1.13.') && plain(side).includes('nicht bei Wind') && plain(side).includes('Die Ausmitte würde') && !side.includes('nur eine Grösse'),
    'Leiste: einseitig breiter zuerst, mit Ausmitte, Aushub und Setzung'));
    const text = plain(bar('layered'));
    checks.push(check(text.indexOf('Breiter: b = 2.25 m') < text.indexOf('Tiefer: t = 2.40 m (Sohle auf Schicht 4)') && text.includes('Achtung: Baugrube 2.40 m tief') && text.includes('m³/m') && !text.includes('Wind') && !text.includes('Ausmitte'),
      'Leiste: Streifen in m³/m, neue Schicht genannt, keine Sätze zu Wind und Ausmitte'));
    const weak = plain(bar('weak'));
    const eta = sets.weak.options[1].cautions[0].eta.toFixed(2);
    checks.push(check(weak.includes(`Achtung: Schicht 2 liegt 0.80 m unter der Sohle und trägt die Last nicht (η = ${eta}, Lastausbreitung 2 : 1).`) && weak.includes('Sohle 1.40 m im Grundwasser, Wasserhaltung nötig; Baugrube 2.80 m tief') && weak.includes('beste zuerst: möglichst ohne „Achtung“, zuletzt was darunter nicht trägt') && !weak.includes('empfohlen') && !bar('weak').includes('primary')
      && plain(bar('none')).includes('trägt die Last nicht (Lastausbreitung 2 : 1)'), 'Leiste: „Achtung“ bei weicher Schicht, Grundwasser und Baugrube, nichts empfohlen'));
    const other = plain(bar('other'));
    checks.push(check(other.includes('In Richtung b mittig unter der Last und breiter: b = ') && other.includes('eb = 0.10 → 0.00 m') && other.includes('dazu q auf der neuen Fläche') && plain(bar('centred')).includes('Mittig unter der Last und breiter: b = 1.85 m') && !plain(bar('centred')).includes('dazu q'), 'Leiste: zweite Ausmitte bleibt – „In Richtung b mittig“; q genannt'));
    const fine = clone(sets.shift);
    Object.assign(fine.options[0], { eb: 0.449 });
    checks.push(check(plain(suggestBarHtml(footingSuggestItems(fine), { site: true })).includes('eb = 0.450 → 0.449 m'), 'Kleine Änderung von e mit drei Stellen, nie „0.45 → 0.45“'));
    const adopted = footingAdoptText(sets.side, 'side');
    checks.push(check(adopted.replace(/\u00a0/g, ' ') === 'Übernommen: Nur auf der Lastseite 0.40 m breiter: b = 2.10 m, VG = 967 kN' && !footingAdoptText(sets.shift, 'shift').includes('VG'), `Meldung nach dem Übernehmen: ${adopted}`));
    const shift = plain(bar('shift'));
    checks.push(check(shift.includes('zur Last rücken') && shift.includes('kein zusätzlicher Beton') && shift.includes('Ausmitte und Lastneigung würden') && plain(bar('both')).includes('Fundament zur Last rücken: 0.20 m in Richtung b, 0.20 m in Richtung l') && plain(bar('both')).includes('m länger: l = '), 'Leiste: Rücken in einer und in zwei Richtungen'));
    const clay = bar('clay');
    checks.push(check(!clay.includes('primary') && !clay.includes('empfohlen') && plain(clay).includes('Bodenplatte, Bodenersatz oder Pfähle prüfen') && plain(clay).includes('Andere Wege: Boden unter dem Fundament bis auf eine feste Schicht ersetzen') && plain(bar('wet')).includes('im Grundwasser, Wasserhaltung nötig; Baugrube'),
      'Nur Wege mit „Achtung“: nichts hervorgehoben, andere Wege genannt'));
    checks.push(check(plain(bar('slides')).includes('Das Fundament gleitet; breiter oder tiefer hilft dagegen nicht.') && !bar('slides').includes('<button') && plain(bar('steep')).includes('mindestens so steil wie φd') && !plain(bar('steep')).includes('gleitet') && plain(bar('down')).includes('gleitet die geneigte Sohle hinunter') && !plain(bar('down')).includes('Zugband') && plain(bar('tips')).includes('würde das Fundament die geneigte Sohle hinunter gleiten') && !plain(bar('tips')).includes('Andere Wege'), 'Kein Weg: Der Satz nennt den Grund'));
    // Karte: dieselben Wege in derselben Reihenfolge wie in der Leiste (vorher nur „breiter“, während die Leiste „tiefer“ empfahl)
    const kinds = (html) => [...html.matchAll(/data-kind="(\w+)"/g)].map((m) => m[1]).join();
    const differ = Object.keys(sets).filter((key) => kinds(footingSuggestHtml(sets[key])) !== kinds(bar(key)));
    const card = footingSuggestHtml(sets.side);
    checks.push(check(!differ.length && card.includes('data-suggest="footing"') && plain(card).includes('Nur auf der Lastseite 0.40 m breiter: b = 2.10 m (bisher 1.70 m, eb = 0.25 → 0.07 m) → η =') && footingSuggestHtml(null) === '' && suggestBarHtml(footingSuggestItems(null), { site: true }) === '', `Karte und Leiste nennen dieselben Wege${differ.length ? ` – ${differ.join(', ')}` : ''}`));
    // η knapp neben 1 mit genug Stellen
    const near = clone(sets.layered);
    Object.assign(near.options[0], { eta: 0.99996 });
    near.centredEta = 1.0004;
    const nearText = plain(suggestBarHtml(footingSuggestItems(near), { site: true }));
    checks.push(check(nearText.includes('= 0.99996 ≤ 1') && nearText.includes('η = 1.0004.') && !/1\.0+ ≤ 1/.test(nearText), 'η knapp neben 1: genug Stellen, nie „1.000 ≤ 1“'));
    const all = Object.keys(sets).map((key) => bar(key) + footingSuggestHtml(sets[key])).join('');
    checks.push(check(!/NaN|undefined|null|Infinity|V_G|φ_d/.test(all), 'Keine leeren Werte, Formelzeichen gesetzt'));
    setLanguage('en', { store: false });
    const en = Object.keys(sets).map((key) => bar(key) + footingSuggestHtml(sets[key])).join('');
    const german = plain(en).match(/[äöüÄÖÜß]|\b(bisher|Fundament|Last|Schicht|breiter|länger|tiefer|Beton|Aushub|Achtung|Sohle|Boden|empfohlen|Übernehmen)\b/i);
    checks.push(check(!german && plain(en).includes('Only 0.40 m wider on the load side: b = 2.10 m') && plain(en).includes('Caution: layer 2 lies 0.80 m below the base') && plain(en).includes('slides down the inclined base') && plain(en).includes('Centred below the load in direction b and wider') && plain(en).includes('The footing slides') && plain(en).includes('best first: least excavation and concrete'), `Englisch ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return { title: 'Lösungsvorschläge: Fundament, Texte in Leiste und Karte', checks };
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
    setLanguage('en', { store: false });
    // verschieden geneigte Teile, beide müssen flacher werden (beide Sprachen)
    const two = slopeModel({ H: 7, q: 5, phi: 26, c: 3, beta: 40, berms: [{ z: 3.5, b: 1, angle: 45 }], method: 'sia267' });
    const twoSl = computeSlope(two);
    const twoRun = { status: 'done', result: await suggestSlope(two, computeSlope) };
    const twoEn = slopeSuggestHtml(twoSl, twoRun) + slopeSuggestItems(twoSl, twoRun, two.H).map((i) => i.button || i.text).join(' ');
    setLanguage('de', { store: false });
    const twoDe = slopeSuggestHtml(twoSl, twoRun) + slopeSuggestItems(twoSl, twoRun, two.H).map((i) => i.button || i.text).join(' ');
    setLanguage('en', { store: false });
    checks.push(check(twoDe.includes('Neigungen übernehmen') && twoDe.includes('(bisher 1 : 1.19)') && twoDe.includes('(bisher 1 : 1.00)') && /Neigungen 1 : \d\.\d\d, 1 : \d\.\d\d übernehmen/.test(twoDe) && !twoDe.includes('auch mit 5° nur')
      && twoEn.includes('Adopt inclinations') && twoEn.includes('(was 1 : 1.19)') && !twoEn.includes('even at 5° only') && !/[äöüß]|bisher|Neigung/.test(twoEn.replace(/<[^>]+>/g, ' ')),
    'unten 40°, oben 45°: Karte und Leiste nennen beide Neigungen – DE und EN'));
    const en = slopeSuggestHtml(sl, null) + slopeSuggestHtml(sl, { status: 'running', n: 2 }) + slopeSuggestHtml(sl, { status: 'done', result });
    const german = en.replace(/<[^>]+>/g, ' ').match(/[äöüÄÖÜß]|\b(bisher|Neigung|übernehmen|Rechnet|Grundwasser|Breiter|Flacher)\b/);
    checks.push(check(!german && en.includes('Suggest a solution') && en.includes('Adopt inclination') && en.includes('below the crest'), `Englisch ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return { title: 'Lösungsvorschläge in den Ergebniskarten (Böschung)', checks };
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
  }
  // Prüfrunde 5, O4: Nocke ohne Schicht vor der Mauer – der Grund steht im Text
  {
    const m = clone(ok);
    m.layers = m.layers.filter((layer) => layer.side !== 'passive');
    Object.assign(m.wall, { bR: 60 });
    const sug = suggestWallSite(sanitizeModel(m), wallEvaluate);
    const key = sug && sug.options.find((o) => o.kind === 'key');
    const keyText = wallSuggestItems(sug).find((item) => !item.ok && /Schubnocke allein/.test(item.text));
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
  checks.push(...wallReachChecks(), ...wallSiteChecks());
  return { title: 'Lösungsvorschläge: Stützmauer (Ferse, Sporn, Schubnocke)', checks };
}

// Prüfung 30.12.2026: „reicht nicht: auch mit … nicht erfüllt“ nur für Masse, die gerechnet wurden und wirklich nicht reichen
function wallReachChecks() {
  const checks = [];
  const wall = (o) => {
    const m = exampleModel('stuetzmauer');
    const { t, ...dims } = o.wall;
    Object.assign(m, { H: o.H, q: o.q, qCategory: 'Q1', gws: null, alpha: 0, beta: 0, continueLast: o.continueLast ?? true, passiveFromActive: o.fromActive ?? false });
    m.layers = [...o.act.map((l, i) => ({ id: i, side: 'active', h: l[0], gamma: l[1], phi: l[2], c: 0, ME: 30 })), ...(o.pas ?? []).map((l, i) => ({ id: 10 + i, side: 'passive', h: l[0], gamma: l[1], phi: l[2], c: 0 }))];
    Object.assign(m.wall, { crown: 0, crownDrop: 0, soleAngle: 0, keyX: 0, keyB: 0, keyT: 0, axis: 'toeL', pressureOn: 'heel', hFL: t, hFM: t, hFR: t }, dims);
    return m;
  };
  const optionOf = (m, kind) => {
    const sug = suggestWall(m, wallEvaluate);
    const o = sug && sug.options.find((i) => i.kind === kind);
    const item = o && wallSuggestItems({ ...sug, options: [o] }).find((i) => i.kind === 'limit');
    return { o, text: item ? item.text : '' };
  };
  const smallest = (m, field, from, to) => {
    for (let v = from; v <= to; v += 5) {
      const n = clone(m);
      n.wall[field] = v;
      const r = wallEvaluate(n);
      if (r && r.ok) return v;
    }
    return null;
  };
  // geneigte Sohle über weichem Boden: Der längere Sporn genügt nur, bis die Ferse die weiche Schicht erreicht
  {
    const m = wall({ H: 5, q: 10, act: [[6.15, 20, 35], [10, 18, 18]], pas: [[5, 19, 30]], wall: { hW: 510, bWtop: 25, bW: 40, bL: 20, bR: 70, t: 55, soleAngle: 5 } });
    const { o } = optionOf(m, 'toe');
    const first = smallest(m, 'bL', 25, 700);
    checks.push(check(first !== null && first < 450 && smallest(m, 'bL', 465, 900) === null && o && o.ok && o.value === first,
      `geneigte Sohle über weicher Schicht: Sporn ${o && o.ok ? o.value : 'keiner'} cm (Stufe für Stufe ${first} cm)`));
    // Auch die mittlere Tiefe der Sohle wechselt die Schicht: schmale und breite Fenster (Beispiele des zweiten Prüfers)
    for (const [q, phi, phi2, dims] of [[15, 28, 15, { hW: 490, bL: 50, bR: 130, t: 40, soleAngle: 10 }], [10, 29, 15, { hW: 510, bL: 70, bR: 130, t: 40, soleAngle: 11 }], [10, 32, 14, { hW: 510, bL: 70, bR: 60, t: 40, soleAngle: 12 }]]) {
      const n = wall({ H: 4.5, q, act: [[6.1, 19, phi], [10, 19, phi2]], pas: [[5, 19, 32]], wall: { bWtop: 25, bW: 50, ...dims } });
      const found = optionOf(n, 'toe').o;
      const want = smallest(n, 'bL', dims.bL + 5, 3 * dims.hW);
      checks.push(check(want !== null && found && found.ok && found.value === want, `geneigte Sohle ${dims.soleAngle}°, φ ${phi}° über ${phi2}°: Sporn ${found && found.ok ? found.value : 'keiner'} cm (Stufe für Stufe ${want} cm)`));
    }
  }
  // Kippachse Wand links: Mit längerem Sporn sinkt F_K, er genügt nur in einem engen Bereich
  {
    const m = wall({ H: 4.25, q: 19, act: [[12, 19, 30.5]], pas: [[5, 17, 15.5]], wall: { hW: 385, bWtop: 50, bW: 55, bL: 25, bR: 190, t: 60, hFL: 55, hFM: 75, hFR: 60, axis: 'wallL', pressureOn: 'back' } });
    const { o } = optionOf(m, 'toe');
    const want = smallest(m, 'bL', 30, 1155);
    checks.push(check(want !== null && o && o.ok && o.value === want, `Kippachse Wand links: Sporn ${o && o.ok ? o.value : 'keiner'} cm (Stufe für Stufe ${want} cm)`));
  }
  // waagrechte Sohle, Gelände hinten fällt, Grundwasser: Mit der Ferse wächst der Auftrieb, F_G sinkt wieder
  {
    const m = wall({ H: 4.5, q: 5, act: [[6.2, 19, 32], [15, 19, 20]], pas: [[6, 19, 30]], wall: { hW: 510, bWtop: 25, bW: 50, bL: 60, bR: 40, t: 50, pressureOn: 'back' } });
    Object.assign(m, { gws: 1.5, beta: -20 });
    const { o } = optionOf(m, 'heel');
    const want = smallest(m, 'bR', 45, 1530);
    checks.push(check(want !== null && o && o.ok && o.value === want, `fallendes Gelände mit Grundwasser: Ferse ${o && o.ok ? o.value : 'keine'} cm (Stufe für Stufe ${want} cm)`));
  }
  // Wand ohne Ferse, dünner als die Mindestbreite der Nocke: Die Nocke rückt nach vorn und bleibt unter dem Fundament
  {
    const m = wall({ H: 1, q: 5, act: [[12, 19, 30]], pas: [[3, 19, 30]], wall: { hW: 110, bWtop: 25, bW: 25, bL: 80, bR: 0, t: 20 } });
    const { o } = optionOf(m, 'key');
    const r = o && o.ok ? wallEvaluate(patchedWall(m, o.patch)) : null;
    checks.push(check(o && o.ok && o.keyX === 75 && o.keyB === 30 && r && r.ok, `Nocke breiter als die Wand, ohne Ferse: hinten bündig (x = ${o && o.keyX} cm) und erfüllt`));
    const thin = clone(m);
    Object.assign(thin.wall, { bL: 0 });
    checks.push(check(!optionOf(thin, 'key').o && optionOf(thin, 'heel').o.ok, 'Fundament unter 30 cm breit: kein Satz über eine Schubnocke, die nicht darunter passt'));
  }
  // „Unterste Schicht fortsetzen“ aus: Unter den eingegebenen Schichten gibt es kein Ergebnis und kein „reicht nicht“
  {
    const dims = { hW: 420, bWtop: 30, bW: 40, bL: 60, bR: 150, t: 40 };
    const base = (depth, extra = {}) => wall({ H: 4, q: 10, continueLast: false, act: [[depth, 19, 30]], pas: [[depth - 4, 19, 30]], wall: { ...dims, ...extra } });
    const keep = lang();
    try {
      setLanguage('de', { store: false });
      const none = optionOf(base(4.6), 'key');
      checks.push(check(none.o && !none.o.ok && none.o.value === null && none.text.includes('nicht rechnen') && !none.text.includes('reicht nicht'), `Boden endet an der Sohle: „${none.text}“`));
      const part = optionOf(base(4.9), 'key');
      checks.push(check(part.o && !part.o.ok && part.o.value === 30 && part.o.short && part.text.includes('auch 30 cm tief') && part.text.includes('nicht rechnen'), `Boden endet 30 cm unter der Sohle: „${part.text}“`));
      const toe = optionOf(base(4.9, { soleAngle: 5 }), 'toe');
      const last = toe.o && toe.o.value;
      const next = clone(base(4.9, { soleAngle: 5 }));
      next.wall.bL = last + 5;
      checks.push(check(toe.o && !toe.o.ok && toe.o.short && last < 400 && wallEvaluate(next) === null && toe.text.includes('noch längerer Sporn lässt sich'), `geneigte Sohle, Boden endet: Sporn nur bis ${last} cm gerechnet`));
      setLanguage('en', { store: false });
      const en = [optionOf(base(4.6), 'key').text, optionOf(base(4.9), 'key').text, optionOf(base(4.9, { soleAngle: 5 }), 'toe').text].join(' ');
      checks.push(check(/cannot be calculated with the entered soil layers/.test(en) && !/[äöü]|nicht|Bodenschichten/.test(en), 'dieselben Sätze auf Englisch'));
      setLanguage('de', { store: false });
      // „Passivprofil aus Aktivprofil“: Es gibt Erdwiderstand, der Grund „keine Schicht vor der Mauer“ gilt dann nicht
      const open = { H: 4, q: 10, act: [[12, 19, 30]], wall: { ...dims, bR: 100 } };
      const off = optionOf(wall(open), 'key');
      const on = optionOf(wall({ ...open, fromActive: true }), 'key');
      checks.push(check(!off.o.ok && off.text.includes('keine Schicht') && !on.o.ok && !on.text.includes('keine Schicht'), `Passivprofil aus Aktivprofil: ohne falschen Grund („${on.text}“)`));
    } finally {
      setLanguage(keep, { store: false });
    }
  }
  return checks;
}

// Wunsch vom 30.12.2026: Vorschläge, die auf der Baustelle gehen – zuerst ohne Umbau der Mauer, dann übliche Masse mit Platz und Aushub
function wallSiteChecks() {
  const checks = [];
  const plain = (html) => html.replace(/<[^>]+>/g, '');
  const wall = (o = {}) => {
    const m = exampleModel('stuetzmauer');
    const { t = 40, ...dims } = o.wall ?? {};
    Object.assign(m, { H: 4, q: 10, qCategory: 'Q1', gws: null, alpha: 0, beta: 0, delta: '2/3', continueLast: true, passiveFromActive: false }, o.model);
    m.layers = [...(o.act ?? [[12, 19, 30]]).map((l, i) => ({ id: i, side: 'active', h: l[0], gamma: l[1], phi: l[2], c: l[3] ?? 0, ME: 30 })), ...(o.pas ?? [[3, 19, 30]]).map((l, i) => ({ id: 20 + i, side: 'passive', h: l[0], gamma: l[1], phi: l[2], c: l[3] ?? 0, ME: null }))];
    Object.assign(m.wall, { hW: 420, bWtop: 30, bW: 40, bL: 60, bR: 150, crown: 0, crownDrop: 0, soleAngle: 0, keyX: 0, keyB: 0, keyT: 0, axis: 'toeL', pressureOn: 'heel', hFL: t, hFM: t, hFR: t }, dims);
    return m;
  };
  const shownOf = (sug) => sug.options.filter((o) => o.ok && !o.big);
  const holds = (m, o) => {
    const r = wallEvaluate(patchedWall(m, o.patch));
    return !!(r && r.ok);
  };
  const keep = lang();
  try {
    setLanguage('de', { store: false });
    // Sand 30°: Kies zuerst, dann die Ferse; die schmale tiefe Nocke und der lange Sporn stehen grau
    {
      const m = wall();
      const sug = suggestWallSite(m, wallEvaluate);
      const shown = shownOf(sug);
      const items = wallSuggestItems(sug);
      const text = plain(suggestBarHtml(items, { concrete: true }));
      checks.push(check(shown.map((o) => o.kind).join() === 'fill,heel' && shown.every((o) => holds(m, o)) && shown[0].stays && !shown[1].stays, `Sand 30°: zuerst Kies, dann Ferse, beide erfüllt (${shown.map((o) => o.kind).join(', ')})`));
      const [gravel, rest] = shown[0].patch.layers;
      checks.push(check(gravel.h === 4.6 && gravel.phi === WALL_FILL.phi && gravel.c === 0 && Math.abs(rest.h - 7.4) < 1e-9 && rest.id === 0 && rest.phi === 30 && !m.layers.some((l) => l.id === gravel.id),
        'Kies von OK Gelände bis UK Fundament (4.60 m), darunter der bisherige Boden'));
      const heel = shown[1];
      checks.push(check(Math.abs(heel.space - (heel.value - 150) / 100) < 1e-9 && Math.abs(heel.soil - heel.space * 4.6) < 1e-9 && Math.abs(heel.concrete - heel.space * 0.4) < 1e-6, `Ferse: Platz ${heel.space} m, Aushub ${heel.soil.toFixed(2)} m³, Beton ${heel.concrete.toFixed(2)} m³ je m`));
      checks.push(check(text.includes('beste zuerst: ohne Umbau der Mauer') && text.includes('Mauer bleibt gleich') && text.includes('0.45 m mehr Platz hinter der Mauer') && text.includes('+2.1 m³ Aushub, +0.18 m³ Beton je m')
        && text.includes('Allein kaum ausführbar: Schubnocke 30 × 55 cm, Sporn bL = 335 cm.') && text.includes('höchstens 55° steil') && text.includes('Jeder Vorschlag ist nachgerechnet') && !text.includes('nur eine Grösse'), 'Texte: Platz, Aushub, kaum Ausführbares und Baugrube'));
    }
    // Wasser hinter der Mauer: Drainage und Ferse zusammen, keine Nocke im Grundwasser
    {
      const m = wall({ model: { gws: 2 } });
      const sug = suggestWallSite(m, wallEvaluate);
      const [first] = shownOf(sug);
      const less = patchedWall(m, first.patch);
      less.wall.bR -= 5;
      const heel = sug.options.find((o) => o.kind === 'heel');
      checks.push(check(first.kind === 'pack' && first.parts.join() === 'drain' && first.patch.gws === m.H && first.patch['wall.bR'] === first.value && holds(m, first) && !wallEvaluate(less).ok && heel.big && first.value < heel.value,
        `Grundwasser auf 2 m: Drainage + Ferse ${first.value} cm statt Ferse ${heel.value} cm, 5 cm weniger genügt nicht`));
      const text = plain(suggestBarHtml(wallSuggestItems(sug), { concrete: true }));
      checks.push(check(text.includes('Drainage + Ferse bR = 240 cm übernehmen') && text.includes('Allein reicht nicht: Drainage (FG = 0.69)') && text.includes('freiem Auslauf') && text.split('freiem Auslauf').length === 2 && !text.includes('ohne Umbau der Mauer'), 'Texte: Kombination, Drainage allein, Hinweis nur einmal'));
      const dry = suggestWallSite(wall({ model: { gws: 4 } }), wallEvaluate);
      checks.push(check(!dry.options.some((o) => o.kind === 'drain'), 'Wasser schon auf der Geländehöhe vorn: keine Drainage'));
    }
    // „Passivprofil aus Aktivprofil“: Der Kies steht nur hinten, vorn bleibt der bisherige Boden
    {
      const m = wall({ pas: [], act: [[4.2, 19, 30], [12, 20, 32]], model: { passiveFromActive: true } });
      const sug = suggestWallSite(m, wallEvaluate);
      const fill = sug.options.find((o) => o.kind === 'fill');
      checks.push(check(suggestBarHtml(wallSuggestItems(sug), { concrete: true }).includes('Der Boden vor der Mauer bleibt') && !suggestBarHtml(wallSuggestItems(suggestWallSite(wall(), wallEvaluate)), { concrete: true }).includes('Der Boden vor der Mauer bleibt'), 'der Hinweis zum Boden vorn steht nur mit dem Haken „Passivprofil aus Aktivprofil“'));
      const pas = fill.patch.layers.filter((l) => l.side === 'passive');
      const resist = (x) => compute(x, { earth: earthModule, wall: wallModule }).ep.passive.parts.reduce((sum, part) => sum + part.E, 0);
      const n = patchedWall(m, fill.patch);
      checks.push(check(fill.patch.passiveFromActive === false && pas.map((l) => `${l.h} ${l.phi}`).join() === '0.2 30,12 32' && Math.abs(resist(n) - resist(m)) < 1e-6 && new Set(n.layers.map((l) => l.id)).size === n.layers.length,
        `Kies bei „Passivprofil aus Aktivprofil“: Erdwiderstand unverändert (${resist(m).toFixed(2)} → ${resist(n).toFixed(2)} kN/m)`));
    }
    // Boden endet über dem Fundament: Mit „Unterste Schicht fortsetzen“ geht er unter dem Kies weiter, ohne gibt es keinen Kies
    {
      const on = suggestWallSite(wall({ act: [[4, 19, 30]] }), wallEvaluate).options.find((o) => o.kind === 'fill');
      checks.push(check(on && on.patch.layers.filter((l) => l.side === 'active').map((l) => l.phi).join() === '35,30', 'Boden endet über UK Fundament: unter dem Kies bleibt der bisherige Boden'));
      const off = suggestWallSite(wall({ act: [[4.6, 19, 30]], model: { continueLast: false } }), wallEvaluate);
      checks.push(check(off && !off.options.some((o) => o.kind === 'fill'), 'Boden endet genau an UK Fundament, nicht fortgesetzt: kein Kies'));
      const good = suggestWallSite(wall({ act: [[12, 19, 36]], pas: [[3, 19, 20]], wall: { bR: 60 } }), wallEvaluate);
      checks.push(check(good && !good.options.some((o) => o.kind === 'fill'), 'hinten schon φ = 36°: kein Kies'));
      const many = wall({ act: Array.from({ length: LIMITS.layers - 1 }, () => [0.5, 19, 30]) });
      checks.push(check(suggestWallSite(many, wallEvaluate).options.filter((o) => o.patch && o.patch.layers).every((o) => o.patch.layers.length <= LIMITS.layers), 'nie mehr Schichten, als die Tabelle fasst'));
    }
    // Übliche Masse in jedem Knopf; geordnet; erfüllt; klaffende Fuge zuletzt
    {
      const cases = [wall({ wall: { bR: 90 } }), wall({ model: { gws: 1 } }), wall({ model: { beta: 15 } }), wall({ act: [[12, 19, 25]], pas: [[3, 19, 25]] }), wall({ model: { H: 6, q: 5 }, wall: { hW: 640, bW: 60, bL: 90, bR: 220, t: 60 } }), wall({ model: { H: 2, gws: 1.5 }, wall: { hW: 230, bW: 30, bL: 30, bR: 60, t: 30 } }), wall({ wall: { pressureOn: 'back', bR: 110 } })];
      let n = 0;
      const bad = [];
      cases.forEach((m, i) => {
        const sug = suggestWallSite(m, wallEvaluate);
        const shown = sug ? shownOf(sug) : [];
        if (!shown.length) bad.push(`${i + 1} ohne`);
        shown.forEach((o, k) => {
          n += 1;
          const w = { ...m.wall, ...Object.fromEntries(Object.entries(o.patch).filter(([p]) => p.startsWith('wall.')).map(([p, v]) => [p.slice(5), v])) };
          const usual = (o.stays || o.kind === 'key' || w.bL + w.bW + w.bR <= 100 * sug.D) && (o.kind !== 'toe' || w.bL <= WALL_SITE.toe * w.hFL) && (!(w.keyT > 0) || (w.keyT <= WALL_SITE.keyRatio * w.keyB && w.keyT <= WALL_SITE.keyDepth));
          const order = k === 0 || shown[k - 1].rank < o.rank || (shown[k - 1].rank === o.rank && shown[k - 1].volume <= o.volume);
          if (!usual || !order || !holds(m, o)) bad.push(`${i + 1} ${o.kind}`);
        });
      });
      checks.push(check(n >= 12 && !bad.length, `${n} Vorschläge an ${cases.length} Mauern: üblich, geordnet, nach dem Übernehmen erfüllt${bad.length ? ` – nicht: ${bad.join(', ')}` : ''}`));
    }
    // Klafft die Sohlfuge, steht der Vorschlag zuletzt, nennt e gegen b/6 und ist nicht „empfohlen“ (Prüfrunde 5, O3)
    {
      const m = wall({ model: { H: 2.5 }, wall: { hW: 270, bW: 30, bL: 40, bR: 90, t: 30 } });
      const shown = shownOf(suggestWallSite(m, wallEvaluate));
      const cut = shown.findIndex((o) => o.gaping);
      const lis = suggestBarHtml(wallSuggestItems(suggestWallSite(m, wallEvaluate)), { concrete: true }).split('<li>').slice(1);
      checks.push(check(cut >= 1 && shown.slice(cut).every((o) => o.gaping && o.check.e > o.check.kern) && shown.slice(0, cut).every((o) => !o.check.gaping)
        && lis.every((li, k) => (k >= cut) === /Sohlfuge klafft<\/strong>: e = \d+\.\d\d m > b\/6 = \d+\.\d\d m/.test(li)) && !lis[cut].includes('is-accent'), `klaffende Sohlfuge zuletzt und genannt (${shown.map((o) => `${o.kind}${o.gaping ? '*' : ''}`).join(', ')})`));
    }
    // Funde der Gegenprüfung vom 30.12.2026
    {
      const at = (H, o) => wall({ act: [[12, o.g, o.phi, o.c ?? 0]], pas: [[3, o.g, o.phiP ?? o.phi, o.c ?? 0]], model: { H, q: o.q, beta: o.beta ?? 0, gws: o.gws ?? null }, wall: o.wall });
      const names = (sug) => shownOf(sug).map((o) => `${o.parts ? o.parts.join('+') : o.kind} ${o.value ?? ''}${o.gaping ? '*' : ''}`).join(', ');
      // Beim kleinsten Mass klafft die Fuge: Es gilt das nächste ohne Klaffen, nicht die teurere Kombination
      const m1 = at(2.5, { g: 18, phi: 32, c: 5, q: 5, beta: 15, wall: { hW: 280, bWtop: 25, bW: 25, bL: 30, bR: 50, t: 30 } });
      const s1 = suggestWallSite(m1, wallEvaluate);
      const heel = s1.options.find((o) => o.kind === 'heel');
      const less = patchedWall(m1, heel.patch);
      less.wall.bR -= 5;
      const gapOf = (r) => r.gaping && r.e > WALL_SITE.gapMargin * r.kern;
      checks.push(check(heel.ok && !heel.gaping && heel.value > suggestWall(m1, wallEvaluate).options.find((o) => o.kind === 'heel').value && holds(m1, heel) && gapOf(wallEvaluate(less)) && !s1.options.some((o) => o.kind === 'pack')
        && shownOf(s1).every((o) => holds(m1, o)) && Math.abs(heel.concrete - heel.space * 0.3) < 1e-6, `kleinste Ferse klafft: die nächste ohne Klaffen, 5 cm weniger klafft, keine Kombination nötig (${names(s1)})`));
      // Fundament schon so breit wie die Mauer hoch: Kies und Nocke ohne längere Ferse
      const m2 = at(2, { g: 19, phi: 28, q: 20, beta: 20, wall: { hW: 260, bWtop: 25, bW: 40, bL: 80, bR: 180, t: 40 } });
      const s2 = suggestWallSite(m2, wallEvaluate);
      const p2 = s2.options.find((o) => o.kind === 'pack');
      const t2 = plain(suggestBarHtml(wallSuggestItems(s2), { concrete: true }));
      checks.push(check(p2 && p2.parts.join() === 'fill,key' && p2.value === 180 && !('wall.bR' in p2.patch) && holds(m2, p2) && t2.includes('Kies-Hinterfüllung + Nocke 40 × 40 cm übernehmen') && t2.includes('kein zusätzlicher Platz') && !t2.includes('geht diese Mauer nicht'),
        `Fundament so breit wie D: Kies und Nocke, Ferse bleibt (${names(s2)})`));
      // tiefere Nocke in der Kombination erst, wenn sonst nichts genügt
      const m3 = wall({ model: { H: 3.5, q: 20, beta: 15 }, act: [[12, 19, 28, 5]], pas: [[3, 19, 30]], wall: { hW: 350, bWtop: 25, bW: 50, bL: 50, bR: 100, t: 50 } });
      const s3 = suggestWallSite(m3, wallEvaluate);
      const p3 = s3.options.find((o) => o.kind === 'pack');
      checks.push(check(p3 && p3.parts.includes('key') && p3.keyT > 40 && p3.keyT <= WALL_SITE.keyDepth && holds(m3, p3), `Nocke bis ${WALL_SITE.keyDepth} cm in der Kombination (${names(s3)}, Nocke ${p3 && p3.keyT} cm tief)`));
      // Baugrube: Das Gelände steht am Fersenende höher; ist sie oben breiter als 2 · D, steht der Kies grau
      checks.push(check(Math.abs(wallFillPit(20, 4.6, 3).width - 6.88) < 0.01 && wallFillPit(35, 4, 2).width === Infinity, 'Baugrube am Hang: Höhe am Fersenende, bei β = φ unendlich breit'));
      const m4 = wall({ model: { H: 2, q: 0, beta: 34.5 }, act: [[12, 19, 34.6]], pas: [[3, 19, 38]], wall: { hW: 260, bW: 40, bL: 200, bR: 250, t: 40 } });
      const s4 = suggestWallSite(m4, wallEvaluate);
      const f4 = s4 && s4.options.find((o) => o.kind === 'fill');
      const t4 = plain(suggestBarHtml(wallSuggestItems(s4), { concrete: true }));
      checks.push(check(f4 && f4.ok && f4.big && !shownOf(s4).some((o) => o.pit) && /kaum ausführbar: Kies-Hinterfüllung φ = 35° \(Baugrube oben rund \d+ m breit\)/.test(t4) && !t4.includes('Kies zählt nur'), 'steiler Hang: Kies braucht zu viel Platz und steht ohne Knopf'));
      // „ohne Umbau der Mauer“ nur, wenn der erste Vorschlag das ist; ohne Auflast kein Rat zur Auflast
      const m5 = at(2, { g: 19, phi: 30, q: 10, wall: { hW: 220, bWtop: 25, bW: 30, bL: 0, bR: 80, t: 40 } });
      const s5 = suggestWallSite(m5, wallEvaluate);
      const t5 = plain(suggestBarHtml(wallSuggestItems(s5), { concrete: true }));
      checks.push(check(t5.includes('ohne Umbau der Mauer') === Boolean(shownOf(s5)[0].stays) && t5.includes('klaffende Sohlfuge zuletzt') === shownOf(s5).some((o) => o.gaping) && shownOf(s5).some((o) => o.gaping), `Titel passt zur Reihenfolge (${names(s5)})`));
      // Klafft die Fuge mit Drainage oder Kies allein, kommt beides zusammen vor jedem grösseren Fundament
      const m6 = at(4, { g: 19, phi: 32, q: 0, gws: 3.4, wall: { hW: 460, bWtop: 25, bW: 25, bL: 30, bR: 170, t: 40 } });
      const s6 = suggestWallSite(m6, wallEvaluate);
      const first = shownOf(s6)[0];
      checks.push(check(first.kind === 'drainFill' && first.stays && !first.gaping && holds(m6, first) && s6.options.filter((o) => o.kind === 'drain' || o.kind === 'fill').every((o) => o.ok && o.gaping) && !s6.options.some((o) => o.kind === 'pack'),
        `einzeln klafft die Fuge: Drainage und Kies zusammen, Mauer bleibt gleich (${names(s6)})`));
      // Von den Kombinationen stehen die zwei günstigsten da, nicht die ersten zwei
      const m7 = at(2.5, { g: 19, phi: 28, q: 0, gws: 1.25, wall: { hW: 300, bWtop: 25, bW: 30, bL: 50, bR: 85, t: 30 } });
      const s7 = suggestWallSite(m7, wallEvaluate);
      const p7 = s7.options.filter((o) => o.kind === 'pack');
      const all3 = p7.find((o) => o.parts.join() === 'drain,fill');
      const less7 = all3 && patchedWall(m7, all3.patch);
      if (less7) less7.wall.bR -= 5;
      checks.push(check(p7.length === 2 && all3 && all3.value === 90 && holds(m7, all3) && !wallEvaluate(less7).ok && p7.every((o) => o === all3 || o.value > all3.value) && p7[0].volume <= p7[1].volume,
        `Drainage, Kies und 5 cm Ferse stehen neben Drainage und langer Ferse (${names(s7)})`));
      checks.push(check(Math.abs(wallFillPit(0, 4.6, 1.5).soil - (4.6 * 4.6 / Math.tan((55 * Math.PI) / 180)) / 2) < 1e-9, 'Aushub der Baugrube: halbe Höhe mal Breite oben'));
      const none = wallSuggestItems({ failed: ['sliding'], options: [], q: 0 })[0].text;
      checks.push(check(none.includes('Andere Wege: tiefer gründen') && wallSuggestItems({ failed: ['sliding'], options: [], q: 5 })[0].text.includes('Auflast weiter weg, tiefer gründen'), 'ohne Auflast steht kein Rat zur Auflast'));
    }
    // Geht nichts, sagt es die Leiste – aber nicht, wenn sich die Mauer nur nicht rechnen liess
    {
      const none = wallSuggestItems(suggestWallSite(wall({ act: [[12, 19, 20]], pas: [[3, 19, 18]], model: { beta: 12, q: 20 }, wall: { bR: 80 } }), wallEvaluate));
      checks.push(check(none.every((i) => !i.ok) && none[0].kind === 'none' && none[0].text.includes('Mit üblichen Massen geht diese Mauer nicht'), 'weicher Boden mit Hang: Mit üblichen Massen geht es nicht, mit anderen Wegen'));
      const short = suggestWallSite(wall({ act: [[4.75, 19, 26]], pas: [[0.75, 19, 26]], model: { continueLast: false }, wall: { bR: 60, soleAngle: 5 } }), wallEvaluate);
      const items = wallSuggestItems(short);
      checks.push(check(items.length >= 3 && items.every((i) => !i.ok) && !items.some((i) => i.kind === 'none') && items.some((i) => i.text.includes('nicht rechnen')), 'nicht rechenbar ist kein „geht nicht“: Der Satz fehlt, der Grund steht da'));
    }
    const pits = [0, 20, 30].map((beta) => wallFillPit(beta, 4.6));
    checks.push(check(pits.map((p) => p.slope).join() === '55,50,45' && Math.abs(pits[0].width - 3.22) < 0.01, `Baugrube für den Kies: β 0/20/30° höchstens ${pits.map((p) => p.slope).join('/')}° steil, oben ${pits[0].width.toFixed(2)} m`));
    setLanguage('en', { store: false });
    const en = [wall(), wall({ model: { gws: 2 } }), wall({ act: [[12, 19, 20]], pas: [[3, 19, 18]], model: { beta: 12, q: 20 }, wall: { bR: 80 } }), wall({ model: { H: 6 }, wall: { hW: 640, bW: 60, bL: 90, bR: 240, t: 60 } })]
      .map((m) => plain(suggestBarHtml(wallSuggestItems(suggestWallSite(m, wallEvaluate)), { concrete: true }))).join(' ');
    const german = en.match(/[äöüß]|\b(bisher|Ferse|Sporn|Nocke|Kies|Mauer|Aushub|Beton|Platz|übernehmen|Allein|und|nicht)\b/);
    checks.push(check(!german && en.includes('Adopt gravel backfill φ = 35°') && en.includes('Adopt drainage + heel bR = 240 cm') && en.includes('wall stays the same') && en.includes('does not work with usual dimensions') && en.includes('best first: without changing the wall'), `Englisch ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

function patchedWall(model, patch) {
  const m = clone(model);
  for (const [path, value] of Object.entries(patch)) setPath(m, path, value);
  return m;
}

function depthGroup() {
  const checks = [];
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
    // 30.12.2026: Zahlen frei gewählt
    const all = { earth: earthModule };
    const evApp = (m) => embedmentRatio(compute(m, all));
    const wallModel = (o) => sanitizeModel({
      v: 1, mode: 'earth', H: o.H, T: o.T, q: o.q, gws: o.gws ?? null, beta: o.beta ?? 0, delta: o.delta ?? '2/3', continueLast: o.cont !== false,
      layers: [...o.active.map((x) => ['active', ...x]), ...o.passive.map((x) => ['passive', ...x])].map(([side, h, gamma, phi, c], id) => ({ id, side, h, gamma, phi, c: c || 0, ME: null })),
    });
    const at = (m, T) => evApp({ ...clone(m), T });
    // fest über weich: Das Verhältnis steigt, sinkt unter der Schichtgrenze und steigt wieder. Ein Fenster ab 0.30 m genügt, der Hinweis
    // nennt sein Ende
    const band = wallModel({ H: 4.75, T: 0.95, q: 10, delta: '1/3', active: [[4.5, 21, 35], [20, 15, 15]], passive: [[2.4, 21, 35], [20, 15, 15]] });
    const sb = suggestEmbedment(band, evApp);
    checks.push(check(sb && sb.ok && Math.abs(sb.T - 2.4) < 1e-9 && Math.abs(sb.bandTo - 3) < 1e-9 && !at(band, 2.35).ok && at(band, 2.4).ok && at(band, 3).ok && !at(band, 3.05).ok
      && suggestBarHtml(earthSuggestItems(sb)).includes('Von T = 2.40 m bis 3.00 m ist der Nachweis erfüllt; etwas tiefer nicht mehr.'),
    `Erddruck, vorn fest über weich: Vorschlag T = ${sb && sb.T} m mit Hinweis auf das Ende bei 3.00 m (vorher ohne Hinweis)`));
    // schmaleres Fenster: die Tiefe, ab der der Nachweis erfüllt bleibt
    const slim = wallModel({ H: 1.75, T: 1.15, q: 5, gws: 0.5, delta: '1/3', active: [[1.5, 21, 35], [20, 15, 15]], passive: [[1.8, 21, 35], [20, 15, 15]] });
    const sn = suggestEmbedment(slim, evApp);
    const stays = Array.from({ length: 40 }, (_, i) => 4.05 + i * 0.05).every((T) => at(slim, T).ok);
    checks.push(check(sn && sn.ok && Math.abs(sn.T - 4.05) < 1e-9 && sn.bandTo === null && at(slim, 1.8).ok && at(slim, 1.95).ok && !at(slim, 2).ok && !at(slim, 4).ok && stays
      && !suggestBarHtml(earthSuggestItems(sn)).includes('etwas tiefer'),
    `Erddruck, Fenster von 1.80 bis 1.95 m zu schmal: Vorschlag T = ${sn && sn.T} m, ab da bleibt der Nachweis erfüllt`));
    // nirgends dauerhaft erfüllt: das Fenster, und der Hinweis nennt sein Ende
    const only = wallModel({ H: 3, T: 0.9, q: 10, gws: 0.5, delta: '1/3', active: [[2.25, 22, 38], [20, 15, 15]], passive: [[2.6, 22, 38], [20, 15, 15]] });
    const so = suggestEmbedment(only, evApp);
    checks.push(check(so && so.ok && Math.abs(so.T - 2.6) < 1e-9 && Math.abs(so.bandTo - 2.75) < 1e-9 && at(only, 2.6).ok && !at(only, 2.55).ok && at(only, 2.75).ok && !at(only, 2.8).ok
      && suggestBarHtml(earthSuggestItems(so)).includes('Von T = 2.60 m bis 2.75 m ist der Nachweis erfüllt; etwas tiefer nicht mehr.'),
    `Erddruck, vorn fest über sehr weich: T = ${so && so.T} m mit Hinweis auf das Ende bei 2.75 m (vorher „reicht nicht“)`));
    // „Unterste Schicht fortsetzen“ aus: Die Sprünge der Suche gingen unter das Ende der Schichten und das galt als „reicht nicht“
    const short = wallModel({ H: 4, T: 0.5, q: 10, cont: false, active: [[6, 19, 32.5]], passive: [[2, 19, 32.5]] });
    const ss = suggestEmbedment(short, evApp);
    checks.push(check(ss && ss.ok && Math.abs(ss.T - 1.65) < 1e-9 && at(short, 1.65).ok && !at(short, 1.65 - 0.05).ok && at(short, 2.05) === null,
      `Erddruck, Schichten enden bei T = 2.00 m: Vorschlag T = ${ss && ss.T} m (vorher „auch mit T = 8.50 m zu klein“)`));
    // Schichten enden neben dem 5-cm-Raster: Die letzten cm zählen
    const odd = wallModel({ H: 4, T: 0.5, q: 9, cont: false, active: [[6, 19, 32.5]], passive: [[1.64, 19, 32.5]] });
    const so1 = suggestEmbedment(odd, evApp);
    checks.push(check(so1 && so1.ok && Math.abs(so1.T - 1.63) < 1e-9 && !at(odd, so1.T - 0.01).ok && at(odd, 1.65) === null, `Erddruck, Schichten enden bei T = 1.64 m: Vorschlag T = ${so1 && so1.T} m`));
    const odd2 = suggestEmbedment(wallModel({ H: 4, T: 1.02, q: 10, cont: false, active: [[6, 19, 32.5]], passive: [[1.04, 19, 32.5]] }), evApp);
    checks.push(check(odd2 && !odd2.ok && odd2.limited === 'layers' && Math.abs(odd2.max - 1.04) < 1e-9, `Erddruck, Schichten enden bei T = 1.04 m: gerechnet bis T = ${odd2 && odd2.max} m`));
    // zwei Fenster: das erste genügt, und die Suche endet auf dem Raster, auch wenn T daneben liegt
    const two = wallModel({ H: 2.14, T: 0.75, q: 10, delta: '0', active: [[2.89, 20, 41], [20, 14, 11]], passive: [[0.95, 21, 34], [0.5, 13, 11], [0.4, 21, 36], [0.45, 13, 10]] });
    const st = suggestEmbedment(two, evApp);
    checks.push(check(st && st.ok && Math.abs(st.T - 0.8) < 1e-9 && Math.abs(st.bandTo - 1.1) < 1e-9 && !at(two, 1.15).ok && at(two, 2).ok, `Erddruck, zwei Fenster: T = ${st && st.T} m, erstes Fenster bis ${st && st.bandTo} m`));
    const offGrid = suggestEmbedment(wallModel({ H: 3.02, T: 1.02, q: 10, gws: 1, active: [[20, 13, 18, 2]], passive: [[20, 13, 18, 2]] }), evApp);
    checks.push(check(offGrid && !offGrid.ok && Math.abs(offGrid.max - 7.05) < 1e-9, `Erddruck, T = 1.02 m: Suche bis ${offGrid && offGrid.max} m, auf 5 cm`));
    const hintEn = (sug) => {
      const keep = lang();
      setLanguage('en', { store: false });
      try { return suggestBarHtml(earthSuggestItems(sug)); } finally { setLanguage(keep, { store: false }); }
    };
    // Grenze 0.30 m: 0.25 m sind zu schmal; ein breites Fenster geht vor einem schmalen darüber
    const quarter = wallModel({ H: 4.8, T: 0.96, q: 10, delta: '1/3', active: [[6, 20, 36], [6, 17, 17]], passive: [[2.6, 15, 17], [0.8, 21, 38], [20, 15, 11, 2]] });
    const sq = suggestEmbedment(quarter, evApp);
    const run = (m, from, to) => at(m, from).ok && at(m, to).ok && !at(m, from - 0.05).ok && !at(m, to + 0.05).ok;
    checks.push(check(sq && sq.ok && run(quarter, 3.4, 3.65) && sq.T > 3.7 && sq.bandTo === null, `Erddruck, Fenster von 0.25 m zu schmal: T = ${sq && sq.T} m`));
    const thenWide = wallModel({ H: 3.5, T: 0.75, q: 10, delta: '0', active: [[4.5, 20, 41], [20, 14, 11]], passive: [[1.4, 21, 34], [0.7, 13, 11], [0.4, 21, 36], [20, 13, 10]] });
    const sw = suggestEmbedment(thenWide, evApp);
    checks.push(check(sw && sw.ok && at(thenWide, 1.4).ok && !at(thenWide, 1.45).ok && run(thenWide, 2.35, 3.15) && Math.abs(sw.T - 2.35) < 1e-9 && Math.abs(sw.bandTo - 3.15) < 1e-9
      && hintEn(sw).includes('From T = 2.35 m to 3.15 m the check is satisfied; slightly deeper it is not.'),
    `Erddruck, zuerst schmales, dann breites Fenster: T = ${sw && sw.T} m, bis ${sw && sw.bandTo} m`));
    // reichen die Schichten nicht tief genug, sagt der Text das und nicht „Tiefer allein reicht nicht“
    const text = (sug, code) => {
      const keep = lang();
      setLanguage(code, { store: false });
      try { return earthSuggestItems(sug)[0].text; } finally { setLanguage(keep, { store: false }); }
    };
    const shorter = wallModel({ H: 4, T: 1.5, q: 10, cont: false, active: [[5.55, 19, 32.5]], passive: [[3, 19, 32.5]] });
    const se1 = suggestEmbedment(shorter, evApp);
    checks.push(check(se1 && !se1.ok && se1.limited === 'layers' && Math.abs(se1.max - 1.55) < 1e-9
      && text(se1, 'de').startsWith('Bis T = 1.55 m ist') && text(se1, 'de').includes('„Unterste Schicht fortsetzen“') && !text(se1, 'de').includes('reicht nicht')
      && text(se1, 'en').startsWith('Down to T = 1.55 m,') && text(se1, 'en').includes('“Continue the lowest layer”'),
    `Erddruck, Schichten hinten enden bei T = 1.55 m: ${text(se1, 'de')}`));
    // K_ah einer tieferen Schicht nicht definiert (β > φ)
    const steepLow = wallModel({ H: 4, T: 1, q: 10, beta: 15, active: [[5.5, 19, 30], [20, 17, 12]], passive: [[20, 18, 20]] });
    const sl1 = suggestEmbedment(steepLow, evApp);
    checks.push(check(sl1 && !sl1.ok && sl1.limited === 'coef' && Math.abs(sl1.max - 1.5) < 1e-9 && at(steepLow, 1.55) === null
      && text(sl1, 'de').includes('Erddruckbeiwert nicht definiert') && text(sl1, 'en').includes('coefficient of a layer below is not defined'),
    `Erddruck, K_ah der Schicht ab T = 1.50 m nicht definiert: ${text(sl1, 'de')}`));
    // ohne solche Grenze bleibt der bisherige Text
    const peat = wallModel({ H: 3, T: 1, q: 10, gws: 1, active: [[20, 13, 18, 2]], passive: [[20, 13, 18, 2]] });
    const sp1 = suggestEmbedment(peat, evApp);
    checks.push(check(sp1 && !sp1.ok && sp1.limited === null && sp1.max === 7 && text(sp1, 'de').startsWith('Tiefer allein reicht nicht: auch mit T = 7.00 m'), 'Erddruck, Torf unter Wasser: auch T = 7.00 m reicht nicht'));
  }
  {
    // Prüfrunde 10.12.2026: Kote beim Wasser (F7)
    const keep = lang();
    setLanguage('de', { store: false });
    try {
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
  return { title: 'Lösungsvorschläge: Einbindetiefe beim Erddruck', checks };
}

// Spundwand: Anker, Grundwasser, Auflast oder tiefer (Ja des Nutzers 30.12.2026). Eigene Wände, Beiwerte nur aus dem Modul
const sheetWall = (changes = {}, sheet = {}, soil = {}) => {
  const m = Object.assign(emptyModel(), { mode: 'sheetPile', H: 5, T: 2, q: 10, gws: null, delta: '1/3', alpha: 0, beta: 0 }, changes);
  m.layers = soil.layers || [{ id: 0, side: 'active', h: 80, gamma: 20, phi: 30, c: 0, ME: null, ...soil }];
  Object.assign(m.sheetPile, { anchored: false, gammaG: 1 }, sheet);
  return m;
};
function sheetGroup() {
  const checks = [];
  const keep = lang();
  const get = (m) => suggestSheet(m, solveSheetPileDepth);
  const kinds = (s) => s.options.map((o) => o.kind).join();
  const order = (m) => [...suggestBarHtml(sheetOptionItems(get(m), m), { sheet: true }).matchAll(/data-kind="sheet-(\w+)"/g)].map((x) => x[1]).join();
  try {
    setLanguage('de', { store: false });
    // jede Massnahme nachgerechnet: übernommen ist alles erfüllt, 1 cm weniger nicht, und die Zahlen daneben stimmen
    let n = 0;
    let bad = '';
    // das kleinste GU-Profil der schwächsten Stahlsorte, für die eines reicht
    const smallest = (r, o) => {
      const own = r.profiles.find((p) => p.steel === o.steel && p.name === o.profile);
      const fit = r.profiles.filter((p) => p.name && p.steel === o.steel && /^GU /.test(p.name) === /^GU /.test(o.profile));
      return own && fit.every((p) => p.W >= own.W) && (/^GU /.test(o.profile) || !r.profiles.some((p) => p.steel === o.steel && /^GU /.test(p.name || '')));
    };
    const walls = [];
    for (const H of [3, 4.5, 6, 7.5]) for (const wet of [null, 0.2, 0.6]) for (const phi of [25, 32.5, 40]) for (const q of [10, 25]) {
      const o = { H, q, gws: wet === null ? null : Math.round(wet * H * 10) / 10 };
      walls.push(sheetWall(o, {}, { phi }), sheetWall(o, { anchored: true }, { phi }), sheetWall(o, { anchored: true, method: 'beam', anchors: suggestAnchors(H, 2) }, { phi }));
    }
    for (const m of walls) for (const o of get(m).options) {
      n += 1;
      const r = computeSheetPile(patched(m, o.patch));
      const less = computeSheetPile(patched(m, { ...o.patch, T: o.T - 0.01 }));
      if (!(r.ok && r.T >= r.Tgov - 1e-6 && r.hydraulic.ok && Math.abs(r.length - o.L) < 1e-9 && Math.abs(r.M - o.M) < 1e-9 && less.T < less.Tgov - 1e-9
        && (r.anchored ? o.n === (r.method === 'beam' ? r.beam.anchors.length : 1) && Math.abs(r.A - o.A) < 1e-9 : o.n === 0)
        && (!o.ok || smallest(r, o)))) bad = bad || `${o.kind} H ${m.H} gws ${m.gws}`;
    }
    checks.push(check(n > 400 && !bad, `${n} Massnahmen an ${walls.length} Wänden: übernommen erfüllt, 1 cm weniger nicht; Länge, Moment und Profil stimmen${bad ? ` – ${bad}` : ''}`));
    checks.push(check(walls.every((m) => { const s = get(m); return s.options.slice(1).every((o) => o.L < 0.95 * s.options[0].L || (o.ok && !s.options[0].ok) || (o.kind === 'level' && o.T <= 0.95 * s.options[0].T + 0.01)); }), 'Jede Massnahme neben „tiefer“ macht die Wand mindestens 5 % kürzer (die Ankerlage: die Einbindung), oder erst mit ihr reicht ein Profil'));
    checks.push(check(walls.filter((m) => m.gws !== null).every((m) => get(m).options.every((o) => !['water', 'both'].includes(o.kind) || o.patch.gws === m.H + 0.5)), 'Absenken heisst 0.5 m unter die Sohle'));
    // vernünftig heisst: Profil, Wand ≤ 14 m, T ≤ 2·H, frei stehend höchstens 5 m, kein Hinweis zur Schichtgrenze
    checks.push(check(walls.every((m) => get(m).options.every((o) => o.fits === (o.ok && o.L <= 14 && o.T <= 2 * m.H && !(o.n === 0 && m.H > 5)))), 'vernünftig: Wand ≤ 14 m, T ≤ 2·H, frei stehend höchstens 5 m'));
    // Reihenfolge: vernünftige zuerst, die anderen nach Wandlänge; „empfohlen“ nur bei einer vernünftigen
    let wrong = '';
    for (const m of walls) {
      const sug = get(m);
      const list = order(m).split(',').filter(Boolean).map((k) => sug.options.find((o) => o.kind === k));
      const poor = list.filter((o) => !o.fits);
      if (list.some((o, i) => o.fits && i && !list[i - 1].fits) || poor.some((o, i) => i && o.L < poor[i - 1].L - 1e-9)
        || suggestBarHtml(sheetOptionItems(sug, m), { sheet: true }).includes('empfohlen') !== (list.length > 1 && list[0].fits)) wrong = wrong || `H ${m.H} gws ${m.gws}`;
    }
    checks.push(check(!wrong, `Reihenfolge: vernünftige zuerst, dann nach Wandlänge; „empfohlen“ nur bei einer vernünftigen${wrong ? ` – ${wrong}` : ''}`));
    checks.push(check(walls.every((m) => { const list = get(m).options; const both = list.find((o) => o.kind === 'both'); return !both || (!list.some((o) => o !== both && o.fits) && (both.fits || list.every((o) => o === both || !o.ok || both.L < o.L - 0.1))); }), 'Beides zusammen nur, wenn keine einzelne Massnahme vernünftig ist und es mehr bringt'));
    // Reihenfolge und Auswahl
    const dry = sheetWall({ H: 3.5 }, {}, { phi: 35 });
    checks.push(check(kinds(get(dry)).startsWith('depth') && !/water|both/.test(kinds(get(dry))) && order(dry).startsWith('depth'), 'Niedrige Wand ohne Wasser: „tiefer“ zuerst, kein Absenken'));
    const silt = sheetWall({ gws: 1 }, {}, { phi: 25 });
    const s = get(silt);
    const siltHtml = suggestBarHtml(sheetOptionItems(s, silt), { sheet: true });
    checks.push(check(!s.options[0].ok && s.options.find((o) => o.kind === 'both').L < 0.5 * s.options[0].L && order(silt).startsWith('both,') && /Tiefer einbinden allein reicht nicht: Wand [\d.]+ m lang, M = \d+ kNm\/m, kein Profil reicht\./.test(siltHtml) && !siltHtml.includes('data-kind="sheet-depth"'),
      'Silt mit hohem Wasser: Anker und Absenken zusammen zuerst; „tiefer“ ohne Profil nur als Satz, ohne Knopf'));
    checks.push(check(siltHtml.includes('Einverständnis des Nachbarn') && siltHtml.includes('Spriessung') && siltHtml.includes('Wasserhaltung') && siltHtml.includes('sehr lange Bohlen: Transport und Rammen prüfen') && siltHtml.includes('zuerst, was auf der Baustelle am einfachsten ist') && !/NaN|undefined|Infinity|null/.test(siltHtml), 'Sätze zu Nachbar, Spriessung und Wasserhaltung; keine leeren Werte'));
    const gravel = sheetWall({ H: 6, gws: 0.5 }, { anchored: true, method: 'beam', anchors: [1.5, 4.5] }, { phi: 40 });
    checks.push(check(get(gravel).by === 'hydraulic' && order(gravel).startsWith('water') && !/level/.test(kinds(get(gravel))) && suggestBarHtml(sheetOptionItems(get(gravel), gravel), { sheet: true }).includes('Mehr Anker machen die Wand nicht kürzer'), 'Grundbruch massgebend: Absenken zuerst, keine weitere Ankerlage'));
    const enough = sheetWall({ gws: 1, T: 60 }, {}, { phi: 25 });
    checks.push(check(suggestBarHtml(sheetOptionItems(get(enough), enough), { sheet: true }).includes('Ohne weitere Massnahme reicht es nicht: Wand') && get(enough).options.length > 1 && !order(enough).includes('depth') && order(enough).length > 0, 'T reicht, aber kein Profil: Anker und Wasser stehen trotzdem da'));
    checks.push(check(kinds(get(sheetWall({ q: 40 }))).includes('load') && !kinds(get(sheetWall({ q: 10 }))).includes('load') && get(sheetWall({ q: 40 })).options.find((o) => o.kind === 'load').patch.q === 10, 'Auflast abrücken nur über 10 kN/m²'));
    const high = sheetWall({ H: 5.5 }, {}, { phi: 35 });
    checks.push(check(suggestBarHtml(sheetOptionItems(get(high), high), { sheet: true }).includes('frei stehend über 5 m: Kopf verschiebt sich stark') && order(high).startsWith('anchor'), 'Frei stehend über 5 m: Anker zuerst, „tiefer“ mit Hinweis'));
    // reicht ein Anker nicht, rechnet die App mehr Lagen, mit den Vorgaben der App statt versteckter Einstellungen
    const hidden = { foot: 'sole', overdig: 5, loadFactor: 1, loadFigure: 'rect' };
    const tall = sheetWall({ H: 8, gws: 2 }, hidden);
    const more = get(tall).options.find((o) => o.kind === 'level');
    checks.push(check(more && more.ok && more.n >= 2 && more.patch['sheetPile.anchors'].length === more.n && more.patch['sheetPile.foot'] === 'zero' && more.patch['sheetPile.overdig'] === 0.5 && more.patch['sheetPile.loadFactor'] === 1.3 && more.patch['sheetPile.loadFigure'] === 'both'
      && !/Verankern allein|Ein Anker allein/.test(suggestBarHtml(sheetOptionItems(get(tall), tall), { sheet: true })), `Hohe Wand mit Wasser: ein Anker reicht nicht, ${more && more.n} Lagen schon (mit den Vorgaben der App)`));
    // ist nichts vernünftig, zählt die Wandlänge, und das steht da; auch Anker mit abgesenktem Wasser rechnet mehrere Lagen
    const huge = sheetWall({ H: 14, gws: 1 }, {}, { phi: 25 });
    const hugeHtml = suggestBarHtml([...sheetOptionItems(get(huge), huge), { kind: 'x', ok: true, cost: 999, caution: true, button: 'x', result: 'x' }], { sheet: true });
    const both = get(huge).options.find((o) => o.kind === 'both');
    checks.push(check(both && both.ok && both.n > 1 && !both.fits && hugeHtml.includes('kürzeste Wand zuerst') && !hugeHtml.includes('am einfachsten') && !hugeHtml.includes('empfohlen') && hugeHtml.includes('2 Ankerlagen und Grundwasser absenken'), 'Nichts vernünftig: „kürzeste Wand zuerst“ statt „am einfachsten“; Absenken auch mit mehreren Ankerlagen'));
    const deepToe = sheetWall({ gws: 5 }, { anchored: true, method: 'beam', anchors: [2.5] }, { phi: 25 });
    const extra = get(deepToe).options;
    checks.push(check(computeSheetPile({ ...deepToe, T: extra[0].T }).warnings.some((w) => w.code === 'spAnchorDeepToe' && w.params.more) && extra[1] && extra[1].kind === 'level' && extra[1].L > 0.95 * extra[0].L, 'Rät die Meldung zu einer weiteren Ankerlage, steht sie auch in der Leiste'));
    checks.push(check(suggestBarHtml(sheetOptionItems({ by: 'sheetPile', options: [{ ...extra[0], L: 11.12 }] }, deepToe), { sheet: true }).includes('Wand 11.2 m'), 'Wandlänge aufgerundet: 11.12 m wird 11.2 m'));
    const cannot = sheetWall({ H: 3, gws: 0 }, {}, { gamma: 12, phi: 25 });
    checks.push(check(!get(cannot).options.some((o) => o.kind === 'anchor' && o.ok) && !/Verankern allein|undefined|NaN/.test(suggestBarHtml(sheetOptionItems(get(cannot), cannot), { sheet: true })), 'Reicht auch ein Anker nicht, steht „Ein Anker“ da, nicht „Verankern“'));
    // eigene Ankertiefen bleiben, höchstens fünf Lagen
    const own = sheetWall({ H: 9 }, { anchored: true, method: 'beam', anchors: [1.2, 4.4] });
    const level = get(own).options.find((o) => o.kind === 'level');
    checks.push(check(level && level.n === 3 && level.patch['sheetPile.anchors'].slice(0, 2).join() === '1.2,4.4' && own.sheetPile.anchors.length === 2, 'Eine Ankerlage mehr: eigene Tiefen bleiben, das Modell bleibt unverändert'));
    checks.push(check(!kinds(get(sheetWall({ H: 12 }, { anchored: true, method: 'beam', anchors: suggestAnchors(12, 5) }))).includes('level'), 'Mit fünf Lagen keine sechste'));
    // eingegebene Beiwerte (φ zwischen den Tabellenzeilen) gelten nur für ihre Situation
    const typed = sheetWall({ gws: 1, T: 6 }, { coefAlpha: 2, coefBeta: 1, coefDelta: 20 }, { phi: 31 });
    typed.sheetPile.coefFor = computeSheetPile(typed).situation.key;
    const typedKinds = get(typed).options.map((o) => o.kind);
    // Gegenprobe: gälten sie überall, stünde das Absenken (anderer Fall) zur Wahl
    const anywhere = (m) => { const hit = solveSheetPileDepth(m); if (hit.result && hit.result.coef) hit.result.coef.stale = false; return hit; };
    checks.push(check(typedKinds[0] === 'depth' && !typedKinds.includes('water') && !typedKinds.includes('anchor') && suggestSheet(typed, anywhere).options.some((o) => o.kind === 'water'), 'Eigene Beiwerte: keine Massnahme, für die sie nicht gelten'));
    // Eingabegrenze 200 m
    const deep = sheetWall({ H: 6, gws: 0.5, T: 3 }, { anchored: true }, { gamma: 10.4, phi: 35 });
    checks.push(check(computeSheetPile(deep).Tgov > 200 && get(deep).options.length && get(deep).options.every((o) => o.T <= 200), 'T über 200 m steht nicht zur Wahl, das Absenken schon'));
    // dichte Schicht über durchlässiger: nicht zuerst „tiefer“, und der Satz sagt warum
    const cap = sheetWall({ H: 4, gws: 1, T: 2 }, { anchored: true, method: 'beam', anchors: [1, 2.5] }, { layers: [{ id: 0, side: 'active', h: 5, gamma: 20, phi: 27.5, c: 0, ME: null }, { id: 1, side: 'active', h: 40, gamma: 21, phi: 37.5, c: 0, ME: null }] });
    const capSug = get(cap);
    checks.push(check(capSug.options[0].layer && !capSug.options[0].fits && capSug.options[0].L < SHEET_LONG && order(cap).startsWith('water') && suggestBarHtml(sheetOptionItems(capSug, cap), { sheet: true }).includes('Sohle kann an der Schichtgrenze aufbrechen'), 'Schichtgrenze mit zu wenig Gewicht: Absenken vor „tiefer“, mit Hinweis'));
    checks.push(check(suggestSheet(null, solveSheetPileDepth) === null && suggestSheet({ ...dry, mode: 'wall' }, solveSheetPileDepth) === null && suggestSheet(dry, () => ({ ok: false })) === null && suggestSheet(dry, () => { throw new Error('x'); }) === null && sheetOptionItems(null, dry).length === 0, 'Ohne rechenbare Wand kein Vorschlag, kein Abbruch'));
    setLanguage('en', { store: false });
    const en = [silt, gravel, cap, own, sheetWall({ q: 40, H: 6 }), sheetWall({ H: 8, gws: 0.5 }, {}, { phi: 25 })].map((m) => suggestBarHtml(sheetOptionItems(get(m), m), { sheet: true })).join(' ').replace(/<[^>]+>/g, ' ');
    const german = en.match(/[äöüÄÖÜß]|\b(Wand|Anker|Ankerlagen|übernehmen|Grundwasser|absenken|Auflast|empfohlen|reicht|kein|Sohle|zuerst)\b/);
    checks.push(check(!german && en.includes('Anchor and lower the groundwater') && en.includes('first what is easiest on site'), `Englisch ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return { title: 'Lösungsvorschläge: Spundwand mit Anker, Grundwasser, Auflast oder tiefer', checks };
}

// Erddruck: frei stehende Wand und weitere Wege (Ja des Nutzers 30.12.2026). Zahlen frei gewählt; Sollwerte mit eigener Druckkurve gerechnet
function earthWaysGroup() {
  const checks = [];
  const keep = lang();
  const all = { earth: earthModule };
  const ev = (m) => embedmentRatio(compute(m, all), { always: true });
  const near = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;
  const wall = (o) => sanitizeModel({
    v: 1, mode: 'earth', H: o.H, T: o.T, q: o.q ?? 10, minPressure: o.min !== false, gws: o.gws ?? null, delta: o.delta ?? '2/3', continueLast: o.cont !== false, passiveFromActive: o.passive === undefined,
    layers: [...o.active.map((x) => ['active', ...x]), ...(o.passive || []).map((x) => ['passive', ...x])].map(([side, h, gamma, phi, c], id) => ({ id, side, h, gamma, phi, c: c || 0, ME: null })),
  });
  const sand = [20, 19, 32.5];
  const adopt = (m, way) => {
    const next = clone(m);
    for (const [path, value] of Object.entries(way.patch)) setPath(next, path, value);
    return next;
  };
  const fits = (m) => { const r = ev(sanitizeModel(clone(m))); return Boolean(r && r.ok); };
  const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  try {
    setLanguage('de', { store: false });
    const dry = wall({ H: 4, T: 1.5, active: [sand], passive: [sand] });
    const w = suggestEarthWays(dry, ev);
    // Momente um den Wandfuss: vorn ein Dreieck, also E_ph · T/3
    const at = ev(dry);
    const ep = earthModule.computeEarthPressure(dry);
    checks.push(check(near(at.tip, ep.active.E * (5.5 - ep.active.z), 1e-9) && near(at.hold, ep.passive.E * 1.5 / 3, 1e-6) && at.tip / at.hold > 3,
      `Erddruck, Momente um den Wandfuss: vorn ${at.hold.toFixed(1)} (= E_ph · T/3), hinten ${at.tip.toFixed(1)} kNm/m`));
    checks.push(check(w && near(w.deeper.T, 1.65) && near(w.share, 0.365, 0.006) && w.free.ok && near(w.free.T, 3.25) && near(w.free.T0, 2.7, 0.01) && near(w.free.share, 0.30, 0.01),
      `Erddruck, Sand H 4: waagrecht T = ${w && w.deeper.T} m, frei stehend T = ${w && w.free.T} m, dort nur ${w && w.share.toFixed(3)} des Moments`));
    checks.push(check(near(w.dig.d, 0.15) && near(w.strip.d, 0.4) && w.load === null && w.water === null, 'Erddruck: Aushub 0.15 m weniger, Gelände 0.40 m tiefer; Auflast 10 kN/m² bleibt'));
    for (const key of ['free', 'dig', 'strip']) checks.push(check(fits(adopt(dry, w[key])), `Erddruck, Weg „${key}“ übernommen: E_ph / E_ah erfüllt`));
    const lessDig = adopt(dry, { patch: { H: 3.9, T: 1.5 + 0.1 } });
    checks.push(check(!fits(lessDig) && adopt(dry, w.dig).H === 3.85 && near(adopt(dry, w.dig).T, 1.65) && adopt(dry, w.dig).layers.length === 2 && !fits(adopt(dry, { patch: { H: 3.65 } })),
      'Erddruck: ein Schritt weniger Aushub oder Abtrag reicht nicht; gleicher Boden gibt keine neue Schicht'));
    checks.push(check(suggestFreeStanding({ ...dry, T: 3.25 }, ev) === null && near(suggestFreeStanding({ ...dry, T: 3 }, ev).T, 3.25) && suggestFreeStanding({ ...dry, T: 3 }, ev).share > 1
      && near(suggestFreeStanding({ ...dry, T: 1.65 }, ev).T, 3.25) && suggestEarthWays({ ...dry, T: 1.65 }, ev) === null, 'Erddruck, frei stehend: ab T = 3.25 m kein Hinweis, darunter immer dieselbe Tiefe'));
    // Aushub weniger tief: vor der Wand bleibt der Boden der Rückseite stehen, nicht die erste Schicht vorn
    const mixed = wall({ H: 5, T: 1.3, active: [[5, 20, 27, 5], [20, 21, 35]], passive: [[20, 21, 35]] });
    const wm = suggestEarthWays(mixed, ev);
    const front = wm && wm.dig ? adopt(mixed, wm.dig).layers.filter((layer) => layer.side === 'passive') : [];
    checks.push(check(front.length === 2 && front[0].phi === 27 && front[0].c === 5 && near(front[0].h, wm.dig.d) && front[1].phi === 35 && new Set(adopt(mixed, wm.dig).layers.map((layer) => layer.id)).size === 4 && fits(adopt(mixed, wm.dig)),
      `Erddruck, Lehm über Kies: ${wm && wm.dig && wm.dig.d} m weniger Aushub lässt Lehm vor der Wand stehen`));
    // Profil vorn aus der Rückseite: keine eigenen Schichten
    const same = wall({ H: 4, T: 1.5, active: [sand] });
    const ws = suggestEarthWays(same, ev);
    checks.push(check(ws && near(ws.dig.d, 0.15) && adopt(same, ws.dig).layers.length === 1 && near(ws.free.T, 3.25), 'Erddruck mit „Passivprofil aus Aktivprofil“: dieselben Wege'));
    // Auflast: nur bis 10 kN/m² hinunter
    const heavy = wall({ H: 4, T: 1.65, q: 25, active: [sand], passive: [sand] });
    const wh = suggestEarthWays(heavy, ev);
    checks.push(check(wh.load && wh.load.q === 10 && wh.load.q0 === 25 && fits(adopt(heavy, wh.load)) && suggestEarthWays({ ...heavy, T: 1.5 }, ev).load === null, 'Erddruck, q 25: auf 10 kN/m² begrenzen; reicht das nicht, kein Vorschlag'));
    // Grundwasser: Hinweis mit der Tiefe nach dem Absenken
    const wet = wall({ H: 4, T: 1.5, gws: 2, active: [sand], passive: [sand] });
    const ww = suggestEarthWays(wet, ev);
    checks.push(check(near(ww.deeper.T, 3.7) && near(ww.free.T, 6.1) && ww.water && !ww.water.ok && near(ww.water.gws, 4.5) && near(ww.water.T, 2.1) && ww.dig === null && ww.strip === null, `Erddruck, GWS 2 m: T = ${ww.deeper.T} m, abgesenkt ${ww.water && ww.water.T} m, frei ${ww.free.T} m`));
    // Schichten enden, bevor die frei stehende Wand hält
    const short = wall({ H: 4, T: 1.5, cont: false, active: [[6.4, 19, 32.5]], passive: [[2.42, 19, 32.5]] });
    const wsh = suggestEarthWays(short, ev);
    checks.push(check(wsh.deeper.ok && !wsh.free.ok && wsh.free.limited === 'layers' && near(wsh.free.max, 2.4), `Erddruck, Schichten bis T = 2.40 m: frei stehend gerechnet bis ${wsh.free.max} m`));
    // Grenzen der Wege: Aushub höchstens 0.50 m, Abtrag höchstens H/4, Auflast mindestens 10 kN/m² (sonst wären es 0.60 m, 2.25 m und 9 kN/m²)
    const far = suggestEarthWays(wall({ H: 5, T: 1.2, active: [[1, 19, 32.5]] }), ev);
    const crane = suggestEarthWays(wall({ H: 2, T: 1, q: 30, active: [sand] }), ev);
    checks.push(check(far.dig === null && far.strip === null && near(far.free.T, 4) && suggestEarthWays(wall({ H: 5, T: 2, q: 20, active: [sand] }), ev).load === null && crane.load.q === 15,
      'Erddruck, Wege: Aushub bis 0.50 m, Abtrag bis H/4, Auflast von 30 auf 15 kN/m², nie unter 10'));
    // mehrere Schichten: Reihenfolge vorn, Fortsetzung der untersten Schicht, ganze Schichten abgetragen
    const bands = wall({ H: 4, T: 1.2, active: [[3.8, 20, 27, 5], [0.15, 18, 25], sand], passive: [[20, 20, 35]] });
    const pit = adopt(bands, suggestEarthWays(bands, ev).dig).layers.filter((layer) => layer.side === 'passive').map((layer) => `${layer.h}/${layer.phi}`).join(' ');
    const thin = wall({ H: 5, T: 1.8, active: [[1, 18, 25]], passive: [[20, 20, 35]] });
    const below = adopt(thin, suggestEarthWays(thin, ev).dig).layers.filter((layer) => layer.side === 'passive').map((layer) => `${layer.h}/${layer.phi}`).join(' ');
    checks.push(check(pit === '0.15/25 0.05/32.5 20/35' && below === '0.25/25 20/35', `Erddruck, Aushub weniger tief: Schichten vorn von oben ${pit}; unterste Schicht hinten läuft weiter: ${below}`));
    const top = wall({ H: 4, T: 2.5, active: [[0.5, 20, 35], [20, 18, 25]] });
    const cut = adopt(top, suggestEarthWays(top, ev).strip);
    const strips = [0.5, 1, 20].map((h) => suggestEarthWays(wall({ H: 4, T: 1.4, active: [[h, 19, 32.5]] }), ev).strip?.d).join(' ');
    checks.push(check(cut.H === 3.35 && cut.layers.length === 1 && near(cut.layers[0].h, 19.85) && strips === '0.7 0.7 0.7', `Erddruck, Gelände abtragen: oberste Schicht ganz weg, die unterste läuft weiter (${strips} m)`));
    // Grundwasser bleibt beim Abtragen auf seiner Höhe, tiefer als bis dorthin geht es nicht
    const low = wall({ H: 3, T: 1.8, q: 30, gws: 3, active: [[20, 20, 35]] });
    const high = suggestEarthWays(wall({ H: 4, T: 3.2, gws: 0.1, active: [[20, 20, 35]] }), ev);
    checks.push(check(near(suggestEarthWays(low, ev).strip.d, 0.5) && adopt(low, suggestEarthWays(low, ev).strip).gws === 2.5 && !suggestEarthWays(low, ev).heave && high.strip === null && near(high.dig.d, 0.4) && high.heave,
      'Erddruck, Gelände abtragen mit Grundwasser: es bleibt auf seiner Höhe, höchstens bis dorthin'));
    // E_ah oder E_ph ist bei kleiner Tiefe null (Kohäsion ohne Mindesterddruck; γ = 10 unter Wasser): kein Ende der Suche
    const stiff = suggestFreeStanding(wall({ H: 2.4, T: 2, min: false, active: [[20, 20, 26, 18]] }), ev);
    const crust = suggestEarthWays(wall({ H: 2.6, T: 1, min: false, active: [[2.9, 20, 26, 18], [20, 18, 27]], passive: [[20, 17, 21]] }), ev);
    const mud = suggestFreeStanding(wall({ H: 3, T: 3, gws: 2, active: [[20, 20, 30]], passive: [[0.4, 10, 16], [20, 20, 35]] }), ev);
    checks.push(check(stiff === null && near(crust.free.T, 1.15) && near(mud.T, 4.8) && near(mud.share, 0.576, 0.001) && embedmentRatio(compute(wall({ H: 2.4, T: 0.2, min: false, active: [[20, 20, 26, 18]] }), all)) === null,
      'Erddruck, frei stehend: E_ah = 0 oder E_ph = 0 bei kleiner Tiefe beendet die Suche nicht'));
    const noPush = ev(wall({ H: 2.4, T: 0.2, min: false, active: [[20, 20, 26, 18]] }));
    const noHold = ev(wall({ H: 3, T: 0.2, gws: 2, active: [[20, 20, 30]], passive: [[0.4, 10, 16], [20, 20, 35]] }));
    checks.push(check(noPush.ok && noPush.value === null && noPush.tip === 0 && !noHold.ok && noHold.value === 0 && noHold.hold === 0 && noHold.tip > 0
      && text(earthHtml(compute(wall({ H: 3, T: 0.2, gws: 2, active: [[20, 20, 30]], passive: [[0.4, 10, 16], [20, 20, 35]] }), all).ep)).includes('0.00 &lt; 1.35 ✗ – Einbindung genügt nicht'), 'Erddruck: E_ah = 0 genügt; E_ph = 0 (γ′ = 0 vor der Wand) gibt das Urteil „genügt nicht“'));
    // Boden vorn schon mit der grössten Dicke eingegeben
    const deep = wall({ H: 4, T: 1.5, active: [sand], passive: [[100, 19, 32.5]] });
    const kept = adopt(deep, suggestEarthWays(deep, ev).dig);
    checks.push(check(kept.H === 3.85 && kept.layers.length === 2 && kept.layers[1].h === 100, 'Erddruck, Aushub weniger tief: Schichtdicke vorn bleibt in den Grenzen der Eingabe'));
    // gehalten und frei gleich weit gesucht; frei muss auch E_ph / E_ah erfüllt sein
    const soft = suggestEarthWays(wall({ H: 2, T: 1, gws: 0.5, active: [[20, 19, 21]] }), ev);
    const peat = suggestEarthWays(wall({ H: 4, T: 0.8, gws: 3, active: [[20, 20, 27, 5]], passive: [[1.5, 20, 27, 15], [20, 15, 15]] }), ev);
    checks.push(check(!soft.deeper.ok && !soft.free.ok && soft.deeper.max === 5 && soft.free.max === 5 && near(peat.deeper.T, 8.95) && near(peat.free.T, 8.95) && peat.free.T0 < 5
      && text(earthSuggestBarHtml(soft)).includes('Auch T = 5.00 m reicht nicht. Wand ist oben gehalten') && !text(earthSuggestBarHtml(soft)).includes('Auch das ist')
      && text(earthSuggestBarHtml(suggestEarthWays(wall({ H: 2, T: 5, gws: 0, active: [[20, 19, 18]] }), ev))).includes('Tiefer ist hier keine Lösung mehr: T = 5.00 m ist schon mehr als das Doppelte der Wandhöhe H.'), 'Erddruck: Suche für beide Wände gleich weit, kein „frei genügt, gehalten nicht“'));
    // das Suchende hängt nicht an T: Nach dem Übernehmen darf die Karte keine Tiefe nennen, die die Leiste ausschloss
    const clay = wall({ H: 4, T: 1, gws: 0.4, active: [[20, 21, 26]] });
    const wc = suggestEarthWays(clay, ev);
    const after = suggestFreeStanding({ ...clay, T: wc.deeper.T }, ev);
    checks.push(check(wc.deeper.ok && !wc.free.ok && wc.free.max === 9 && !after.ok && after.max === 9 && text(earthSuggestBarHtml(wc)).includes('Auch T = 9.00 m reicht nicht: Die Wand oben halten.'),
      `Erddruck: Leiste und Karte sagen dasselbe, auch nach dem Übernehmen von T = ${wc.deeper.T} m`));
    // Suche der frei stehenden Wand an frei erfundenen Verläufen: Momente erst ab 1.0 m, wieder zu klein bei 1.5 m, dann ab 2.0 m; Kräfte nur kurz erfüllt
    const fake = (stands, fits2) => (m) => ({ ok: fits2(m.T), value: 2, required: 1.35, hold: stands(m.T) ? 2 : 1, tip: 1.5, withWater: false });
    const from = (a) => (T) => T >= a - 1e-9;
    const probe = (stands, fits2) => suggestFreeStanding({ mode: 'earth', H: 2, T: 0.5, layers: [] }, fake(stands, fits2));
    const again = probe((T) => (T >= 1 - 1e-9 && T < 1.5 - 1e-9) || T >= 2 - 1e-9, from(1.45));
    const narrow = probe(from(1), (T) => (T >= 1.2 - 1e-9 && T < 1.4 - 1e-9) || T >= 3 - 1e-9);
    checks.push(check(near(probe(from(1), from(0)).T, 1.2) && near(again.T0, 2, 1e-3) && near(again.T, 2.4) && near(narrow.T, 3) && near(probe(from(1.01), from(0)).T0, 1.01, 1e-3),
      `Erddruck, frei stehend: 1.2 · T0 vom letzten Beginn an (${again.T} m), ein Fenster unter 0.30 m zählt nicht (${narrow.T} m)`));
    const until = probe(from(1), (T) => T < 2.5 - 1e-9);
    checks.push(check(near(until.T, 1.2) && near(until.bandTo, 2.45) && probe(from(1), from(0)).bandTo === null && text(earthSuggestBarHtml({ ...w, free: { ...until, T: 2 } })).includes('dazu 20 % Von T = 2.00 m bis 2.45 m reicht es; etwas tiefer nicht mehr. Mit T = 1.65 m')
      && text(freeStandingHtml({ ...until, share: 0.5 })).includes('nötig wäre überschlägig T = 1.20 m (nicht tiefer als 2.45 m). Die Wand ist noch zu bemessen.'),
      'Erddruck, frei stehend über weichem Boden: der Hinweis nennt das Ende'));
    // Leiste
    const bar = earthSuggestBarHtml(w);
    const kinds = [...bar.matchAll(/data-kind="(\w+)"/g)].map((m) => m[1]).join(' ');
    checks.push(check(kinds === 'free embedment dig strip' && (bar.match(/small primary/g) || []).length === 1 && /small primary" data-action="suggest-apply" data-kind="free"/.test(bar)
      && text(bar).includes('Mit T = 1.65 m würde sie kippen: Der Boden vor der Wand liefert nur 37 % des nötigen Moments.') && text(bar).includes('Nur eine Schätzung: Die Bemessung ergibt meist eine grössere Tiefe.') && text(bar).includes('Auch das ist noch keine Bemessung') && bar.includes('Aushub 0.15 m weniger tief') && bar.includes('Gelände hinter der Wand 0.40 m abtragen')
      && !/Wasser|Grundbruch/.test(text(bar)), 'Leiste Erddruck: frei stehend und oben gehalten getrennt, ein Hauptknopf'));
    const wetText = text(earthSuggestBarHtml(ww));
    checks.push(check(wetText.includes('Wasser vor und hinter der Wand (nicht nur in der Grube) bis 0.50 m unter die Sohle abgesenkt: Dann genügt T = 2.10 m statt 3.70 m.') && wetText.includes('hydraulische Grundbruch') && earthSuggestBarHtml(ww).includes('E<sub>ah,ges</sub>') && !/NaN|undefined|null/.test(wetText + text(bar)), 'Leiste Erddruck mit Wasser: Satz zum Absenken, E_ah,ges'));
    checks.push(check(text(earthSuggestBarHtml(wsh)).includes('Bis T = 2.40 m reicht es nicht, tiefer reichen die eingegebenen Schichten nicht.') && /small primary" data-action="suggest-apply" data-kind="embedment"/.test(earthSuggestBarHtml(wsh)) && earthSuggestBarHtml(null) === '',
      'Leiste Erddruck, Schichten enden: Grund genannt, Hauptknopf bei der gehaltenen Wand; ohne Vorschlag leer'));
    // Karte
    const card = (T) => { const m = { ...dry, T }; return text(earthHtml(compute(m, all).ep, { free: suggestFreeStanding(m, ev) })); };
    checks.push(check(card(1.65).includes('– genügt für die waagrechten Kräfte') && card(1.65).includes('Frei stehend würde sie kippen: Der Boden vor der Wand liefert nur 37 % des nötigen Moments, nötig wäre überschlägig T = 3.25 m. Die Wand ist noch zu bemessen.')
      && card(3).includes('nur knapp im Gleichgewicht, mit dem üblichen Zuschlag von 20 % wären es überschlägig T = 3.25 m.') && !card(3.25).includes('rei stehend') && !card(1.5).includes('rei stehend') && card(1.5).includes('– Einbindung genügt nicht')
      && !card(1.65).includes('Grundbruch') && text(earthHtml(compute({ ...wet, T: 6.1 }, all).ep)).includes('Der hydraulische Grundbruch kann mehr Tiefe verlangen') && !text(earthHtml(compute(wet, all).ep)).includes('Grundbruch'),
    'Karte Erddruck: Hinweis zum Kippen nur, wenn E_ph / E_ah erfüllt ist und die Tiefe frei stehend nicht reicht'));
    setLanguage('en', { store: false });
    const en = [w, ww, wsh, wh].map((x) => text(earthSuggestBarHtml(x))).join(' ') + card(1.65) + card(3);
    const german = en.match(/[äöüÄÖÜß„]|\b(Wand|Aushub|Einbindetiefe|Spriesse|bisher|kippen|Gelände|Wasser|Auflast)\b/);
    checks.push(check(!german && en.includes('it would tip over') && en.includes('Limit the surcharge') && en.includes('tot') && en.includes('behind the wall (not only inside the pit)') && en.includes('hydraulic heave'), `Erddruck, neue Texte auf Englisch${german ? ` – „${german[0]}“` : ''}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return { title: 'Lösungsvorschläge: Erddruck, frei stehende und oben gehaltene Wand', checks };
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
      && suggestBarHtml([], { running: true, n: 3 }).includes('Sucht Lösungen … (3. Rechnung)') && suggestBarHtml(items, { concrete: true }).includes('beste zuerst: am wenigsten Beton und Aushub'),
    'ein Vorschlag ohne „empfohlen“; leer ohne Leiste; während der Suche „Sucht Lösungen …“; Stützmauer nach Beton und Aushub'));
    // Bausteine je Berechnung
    const wm = exampleModel('stuetzmauer-boeschung');
    wm.wall.bR = 100;
    const wallItems = wallSuggestItems(suggestWallSite(wm, wallEvaluate)).filter((item) => item.ok);
    const wallHtml = suggestBarHtml(wallItems, { concrete: true });
    checks.push(check(wallItems.length >= 3 && wallHtml.includes('Ferse b<sub>R</sub> = 150 cm übernehmen') && wallHtml.includes('Schubnocke 40 × 20 cm übernehmen') && wallHtml.includes('Sporn b<sub>L</sub>')
      && wallHtml.includes('F<sub>G</sub> = ') && wallHtml.includes('F<sub>K</sub> = ') && wallHtml.includes('m³ Aushub') && wallHtml.includes('m³ Beton je m') && !/NaN|undefined|Infinity/.test(wallHtml),
    'Stützmauer: Ferse (150 cm, mit 105 cm klafft die Sohlfuge), Schubnocke und Sporn mit F_K, F_G, Aushub und zusätzlichem Beton'));
    const sheet = sheetSuggestItems(1, 3.71);
    checks.push(check(sheet.length === 1 && sheet[0].action === 'sheet-adopt' && suggestBarHtml(sheet).includes('data-action="sheet-adopt"') && sheetSuggestItems(3.71, 3.71).length === 0 && sheetSuggestItems(4, 3.71).length === 0,
      'Spundwand: Knopf nur, wenn T unter T_massg liegt (derselbe Weg wie in der Karte)'));
    // 30.12.2026: Es fehlen nur Millimeter – Knopf trotzdem, und die Zahl daneben ist sichtbar kleiner; reicht T knapp (short = false), kein Knopf
    const mm = suggestBarHtml(sheetSuggestItems(3.707, 3.71));
    checks.push(check(mm.includes('3.707 m') && mm.includes('T = 3.71 m übernehmen') && sheetSuggestItems(3.707, 3.71, false).length === 0, 'Spundwand: Knopf auch, wenn nur 3 mm fehlen, mit „bisher 3.707 m“'));
    const model = slopeModel(SLOPE_CASES[0].o);
    const sl = computeSlope(model);
    const result = await suggestSlope(model, computeSlope);
    const sItems = slopeSuggestItems(sl, { status: 'done', result }, model.H);
    checks.push(check(sItems.filter((i) => i.ok).map((i) => i.kind).filter((k) => k !== 'berm').join() === 'flatter,water' && sItems.every((i) => (i.ok ? Number.isFinite(i.cost) : i.text)) && slopeSuggestItems(sl, { status: 'running', n: 2 }, model.H).length === 0 && slopeSuggestItems(sl, null, model.H).length === 0,
      'Böschung: flacher und Grundwasser als Knöpfe, erst wenn die Suche fertig ist'));
    setLanguage('en', { store: false });
    const en = suggestBarHtml([...wallSuggestItems(suggestWallSite(wm, wallEvaluate)), ...earthSuggestItems({ ok: false, max: 5 })], { concrete: true })
      + suggestBarHtml(slopeSuggestItems(sl, { status: 'done', result }, model.H)) + suggestBarHtml(sheetSuggestItems(1, 3.71)) + suggestBarHtml([], { running: true });
    const german = en.replace(/<[^>]+>/g, ' ').match(/[äöüÄÖÜß]|\b(bisher|Ferse|Sporn|Nocke|übernehmen|Beton|Neigung|Grundwasser|Sucht|empfohlen|Kippen|Gleiten)\b/);
    checks.push(check(!german && en.includes('Adopt heel') && en.includes('least concrete and excavation') && en.includes('Searching for solutions'), `Englisch ohne deutsche Wörter${german ? ` – „${german[0]}“` : ''}`));
  } finally {
    setLanguage(keep, { store: false });
  }
  return { title: 'Lösungsvorschläge: Leiste unter der Skizze (Reihenfolge, Knöpfe, Englisch)', checks };
}

export async function testGroups() {
  return [await slopeGroup(), await spaceGroup(), footingGroup(), footingTextGroup(), await htmlGroup(), gridGroup(), wallGroup(), depthGroup(), earthWaysGroup(), sheetGroup(), await barGroup()];
}
