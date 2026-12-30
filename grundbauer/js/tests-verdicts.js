// Urteile: Kopfzeile, Karte, Meldung und Lösungsweg müssen dasselbe sagen. Die Fälle stammen aus der Prüfrunde vom
// 19.12.2026: Dort stand „✓“ oder nur „!“ im Kopf, obwohl ein Nachweis nicht erfüllt war oder die Formel nicht galt.
import { compute, slopeHtml, sheetHtml, sheetDepthOffer, exampleModel, footingFaults, footingHtml, fileNotesOf, fileNotesLeft, hasResult, modeDescription, parseModelFile, resultMessages, statusOf, wallChecks, wallHtml, wallSuggestItems } from './app.js';
import { EXAMPLES } from './examples.js';
import { setLanguage } from './i18n.js';
import { ME_ASK, inputIssues, sanitizeModel } from './model.js';
import { message } from './messages.js';
import { MESSAGES as WALL_MESSAGES } from './messages-wall.js';
import { evaluateEntries, selfCheckTargets } from './self-check.js';
import * as earth from './earth-pressure.js';
import * as wall from './retaining-wall.js';
import * as footing from './footing.js';
import * as sheetCore from './sheet-pile.js';
import * as slopeCore from './slope.js';
import { suggestFooting, suggestWallSite } from './suggest.js';
import { NOT_CHECKED, footingMaxLoadNote, footingNotChecked, notChecked } from './verdict.js';
import { wallDimSymbol } from './wall-editor.js';
import { renderSolution } from './solution.js';
import { footingSolution } from './solution-footing.js';
import { drawFootingFigure } from './footing-figure.js';
import { drawFigure } from './figure.js';
// Lösungswege und Skizzen von Spundwand und Stützmauer melden sich beim Laden an
import './solution-sheet.js';
import './solution-wall.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const all = { earth: true, sheet: true, wall: true, slope: true, footing: true };
const example = (id) => exampleModel(EXAMPLES.find((item) => item.id === id));
const plain = (html) => String(html).replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const codesOf = (part) => (part.warnings || []).map((item) => item.code);

function wallCase(id, values, model = {}, layers = null) {
  const m = example(id);
  Object.assign(m.wall, values);
  Object.assign(m, model);
  if (layers) m.layers.forEach(layers);
  const result = compute(m, { earth, wall });
  return { m, result, r: result.wall, head: statusOf(m, result, all), card: plain(wallHtml(result.wall)) };
}

function footCase(id, values, model = {}, layers = null) {
  const m = example(id);
  Object.assign(m.footing, values);
  Object.assign(m, model);
  if (layers) m.layers.forEach(layers);
  const result = compute(m, { footing });
  return { m, result, r: result.footing, head: statusOf(m, result, all), card: plain(footingHtml(result.footing)) };
}

function wallGroup() {
  const checks = [];
  const plates = EXAMPLES.filter((item) => item.model.mode === 'wall').map((item) => wallCase(item.id, {}));
  checks.push(check(plates.length >= 3 && plates.every((c) => c.r.soilPressure.ok === true && c.head.level === 'ok' && /Sohldruck/.test(c.head.html)),
    'Beispiele der Stützmauer: Sohldruck erfüllt und in der Kopfzeile genannt'));
  // Fuge klafft über mehr als die halbe Sohle: Kippen und Gleiten gehen auf, der Sohldruck nicht. Das braucht eigene, kleinere
  // Teilsicherheitsbeiwerte: Seit das Kippen denselben Erdwiderstand ansetzt wie der Sohldruck (Entscheid 26.12.2026), ist mit
  // 0.9 und 1.35 bei F_K ≥ 1 meist auch die halbe Sohle gedrückt
  const gap = wallCase('stuetzmauer', { hW: 390, bW: 40, bWtop: 30, bL: 100, bR: 10, hFL: 40, hFM: 60, hFR: 60, gammaStab: 1, gammaE: 1.1 }, { H: 3.5, q: 0, gws: null },
    (x) => { x.gamma = 20; x.phi = x.side === 'passive' ? 30 : 34; x.c = 0; });
  const sp = gap.r.soilPressure;
  checks.push(check(gap.r.tipping.ok && gap.r.sliding.ok && sp && sp.ok === false && !(sp.valid && sp.bContact >= sp.b / 2), `klaffende Fuge: Kippen und Gleiten erfüllt, b_Druck ${sp && sp.bContact ? sp.bContact.toFixed(2) : '?'} m < b/2`));
  checks.push(check(gap.head.level === 'bad' && /Nicht erfüllt/.test(gap.head.html) && /Sohldruck/.test(gap.head.html), `klaffende Fuge: Kopfzeile ✕ (${plain(gap.head.html)})`));
  checks.push(check(!sp.valid || /klafft über mehr als die halbe Sohle/.test(gap.card), 'klaffende Fuge: Die Karte nennt die Grenze b/2'));
  // Vorschlag: nennt, was er beim Sohldruck erreicht
  const evaluate = (model) => {
    const r = compute(model, { earth, wall }).wall;
    if (!r || !r.ok) return null;
    const failed = wallChecks(r).filter((item) => item.ok === false).map((item) => item.key);
    return { ok: !failed.length, failed, S: r.tipping.S, F: r.sliding.F, e: r.soilPressure.e, kern: r.soilPressure.kern, gaping: r.soilPressure.gaping, concrete: r.bodies.total.G / 25 };
  };
  const sug = suggestWallSite(gap.m, evaluate);
  const items = wallSuggestItems(sug).filter((item) => item.ok);
  checks.push(check(sug && sug.failed.join() === 'soilPressure' && items.length >= 1 && items.every((item) => /Sohldruck e = [\d.]+ ≤ b\/3 = [\d.]+ m/.test(plain(item.result))), `Vorschlag bei klaffender Fuge: ${items.length ? plain(items[0].result) : 'keiner'}`));
  // Resultierende ausserhalb der Sohle
  const out = wallCase('stuetzmauer', { bL: 0, bR: 10 }, { H: 3, q: 0, gws: null });
  checks.push(check(out.r.soilPressure && !out.r.soilPressure.valid && out.r.soilPressure.ok === false && out.head.level === 'bad', 'Resultierende ausserhalb der Sohle: Sohldruck nicht erfüllt, Kopfzeile ✕'));
  // Einheiten: M_E in kN/m² statt MN/m², Masse in mm statt cm
  const me = wallCase('stuetzmauer', { influenceDepth: 3, Js: 0.5 }, {}, (x) => { x.ME = 18000; });
  checks.push(check(codesOf(me.r).includes('wallMELarge') && me.head.level === 'warn', 'M_E = 18000 MN/m²: Meldung und „!“ im Kopf'));
  const usual = wallCase('stuetzmauer', { influenceDepth: 3, Js: 0.5 }, {}, (x) => { x.ME = ME_ASK - 1; });
  checks.push(check(!codesOf(usual.r).includes('wallMELarge'), `M_E unter ${ME_ASK} MN/m²: keine Meldung`));
  const mm = wallCase('stuetzmauer', { bW: 2400, bWtop: 600 });
  checks.push(check(codesOf(mm.r).includes('wallBaseWide') && mm.head.level === 'warn' && plates.every((c) => !codesOf(c.r).includes('wallBaseWide')), 'Wandbreite 2400 cm: Meldung „in cm, nicht in mm“, bei den Beispielen nicht'));
  const stem = wallCase('stuetzmauer', { bW: 750, bWtop: 250 });
  checks.push(check(codesOf(stem.r).includes('wallStemWide') && !codesOf(stem.r).includes('wallBaseWide') && stem.head.level === 'warn' && /in cm einzugeben, nicht in mm/.test(plain(resultMessages(stem.result).warnings.join(' '))) && plates.every((c) => !codesOf(c.r).includes('wallStemWide')), 'nur die Wandbreite in mm (75 → 750): Meldung, bei den Beispielen nicht'));
  const heel = wallCase('stuetzmauer', { bR: 3 * example('stuetzmauer').wall.hW });
  checks.push(check(!codesOf(heel.r).includes('wallBaseWide'), 'Ferse 3 · h_W (längster Vorschlag der App): keine Meldung „mm statt cm“'));
  checks.push(check(['bL', 'bR', 'bW', 'bWtop', 'hW', 'hFL', 'hFR'].every((key) => wallDimSymbol(key)[1]) && wallDimSymbol('bL').join('_') === 'b_L' && wallDimSymbol('bR').join('_') === 'b_R', 'Formelzeichen der Mauer mit Index (b_L, b_R)'));
  // „Eigene Lösung prüfen“: ohne Ergebnis bleibt der Eingabefehler sichtbar
  const broken = example('stuetzmauer');
  broken.wall.bWtop = 10 * broken.wall.bW;
  const brokenResult = compute(broken, { earth, wall });
  checks.push(check(!hasResult(broken, brokenResult) && hasResult(mm.m, mm.result) && !hasResult({ mode: 'footing' }, { footing: { ok: false } }) && !hasResult(broken, null), 'ohne Ergebnis gibt es nichts zu verdecken (Wandbreite oben grösser als unten)'));
  for (const lang of ['de', 'en']) {
    setLanguage(lang, { store: false });
    checks.push(check(/Grundbruch unter der Sohle|Bearing capacity failure below the base/.test(modeDescription('wall')), `${lang}: Die Beschreibung sagt, dass Grundbruch und Geländebruch nicht nachgewiesen sind`));
    checks.push(check(/18/.test(WALL_MESSAGES.wallMELarge({ layer: 2, value: 18000 })), `${lang}: Die Meldung zu M_E nennt den Wert in MN/m²`));
  }
  setLanguage('de', { store: false });
  return { title: 'Urteile: Stützmauer (Prüfrunde 19.12.2026)', checks };
}

function footingGroup() {
  const checks = [];
  const good = EXAMPLES.filter((item) => item.model.mode === 'footing').map((item) => footCase(item.id, {}));
  checks.push(check(good.length >= 5 && good.every((c) => !footingFaults(c.r).length && c.head.level !== 'bad'), 'Beispiele des Fundaments: nichts entwertet den Nachweis'));
  // Ausmitte: Fuge über die halbe Fläche
  checks.push(check(footingFaults({ pressure: { halfOk: false }, sliding: { ok: false }, slopeValid: false }).length === 3 && footingFaults(null).length === 0, 'drei Befunde entwerten den Nachweis, ohne Ergebnis keiner'));
  const gap = footCase('fundament-einzel-ausmitte', { b: 3, l: 7, t: 2.5, VG: 1200, VQ: 0, eb: 1.05, el: 2, deltaR: 0 });
  checks.push(check(gap.r.verdict.ok && gap.r.pressure.halfOk === false && gap.head.level === 'bad' && /halbe Sohle/.test(gap.head.html), `Fuge über die halbe Sohle: Kopfzeile ✕ (${plain(gap.head.html)})`));
  // Gleiten drainiert
  const slide = footCase('fundament-streifen-kies', { b: 4.8, t: 1.4, VG: 0, VQ: 60, eb: 0.5, deltaR: 32 }, {}, (x) => { x.phi = 28.5; x.c = 0; });
  const phiD = Math.atan(Math.tan(28.5 * Math.PI / 180) / slide.m.footing.gammaPhi);
  const Hd = 90 * Math.tan(32 * Math.PI / 180);
  checks.push(check(Math.abs(slide.r.sliding.H - Hd) < 1e-9 && Math.abs(slide.r.sliding.R - 90 * Math.tan(phiD)) < 1e-9 && !slide.r.sliding.ok,
    `drainiert: H_d = ${Hd.toFixed(2)} > V_d·tan φ_d = ${(90 * Math.tan(phiD)).toFixed(2)} kN/m (Handrechnung)`));
  // Farbe von η in der Legende der Skizze: „grün“ nur, wenn der Nachweis gilt
  const etaColor = (c) => {
    const svg = drawFootingFigure(c.m, c.r, { width: 900, decimals: 2, style: 'hatch' }).svg;
    const at = svg.search(/<text[^>]*>(?:<[^>]*>)*η/);
    return at < 0 ? '' : (svg.slice(at, svg.indexOf('>', at)).match(/fill="([^"]+)"/) || [])[1] || '';
  };
  const okColor = etaColor(good[0]);
  checks.push(check(okColor && [slide, gap].every((c) => c.r.verdict.ok && etaColor(c) && etaColor(c) !== okColor), `Skizze: η bei gleitendem Fundament und klaffender Fuge nicht in der Farbe des erfüllten Nachweises (${okColor}; ${etaColor(slide)}, ${etaColor(gap)})`));
  checks.push(check(codesOf(slide.r).includes('ftSliding') && slide.head.level === 'bad' && /gleitet/.test(slide.head.html) && !/✓/.test(slide.card), 'drainiert, gleitet: Meldung, Kopfzeile ✕, kein ✓ in der Karte'));
  // Gleitmeldung: Last und Widerstand stehen verschieden da, auch wenn sie sich erst in der zweiten Stelle unterscheiden
  const same = [];
  for (const p of [{ T: -417.24, R: 417.21, alpha: 18 }, { T: 417.24, R: 417.21, alpha: 18 }, { T: 417.24, H: 417.24, R: 417.21, alpha: 0 }, { T: -80, R: 60, alpha: 18 }]) for (const lang of ['de', 'en']) {
    setLanguage(lang, { store: false });
    const text = message({ code: 'ftSliding', params: { strip: true, H: 0, ...p } });
    const nums = [...text.matchAll(/= (\d+(?:\.\d+)?) kN\/m/g)].map((x) => Number(x[1]));
    if (nums.length !== 2 || !(nums[0] > nums[1])) same.push(text);
  }
  setLanguage('de', { store: false });
  checks.push(check(!same.length, `Gleitmeldung zeigt Last > Widerstand${same.length ? `: ${same[0]}` : ''}`));
  // auf sechs Stellen gleich: keine lange Zahl, die doch nichts unterscheidet
  const even = message({ code: 'ftSliding', params: { strip: true, T: 12.3456789, H: 12.3456789, R: 12.3456788, alpha: 0 } });
  checks.push(check((even.match(/12\.3 kN\/m/g) || []).length === 2 && !/12\.34/.test(even), `Gleitmeldung bei praktisch gleicher Last bleibt kurz: ${even}`));
  const stay = footCase('fundament-streifen-kies', { VG: 200, VQ: 0, deltaR: 10 });
  checks.push(check(stay.r.sliding.ok && !codesOf(stay.r).includes('ftSliding') && /Gleiten unter der Horizontallast ist hier nicht nachgewiesen/.test(stay.card), 'kleine Horizontallast: kein Fehler, die Karte sagt, dass Gleiten nicht nachgewiesen ist'));
  // geneigte Sohle: verglichen wird in der Sohle. Ohne Kohäsion gleitet es genau dann, wenn δ_R − α > φ_d
  const tilted = [];
  for (const deltaR of [0, 5, 15, 24, 30, 40]) for (const alpha of [0, 5, 10, 18, 24, 29]) {
    if (!deltaR && !alpha) continue;
    const c = footCase('fundament-streifen-kies', { b: 2, t: 1, VG: 40, VQ: 0, eb: 0, deltaR, alpha }, {}, (x) => { x.phi = 25; x.c = 0; });
    const pd = Math.atan(Math.tan(25 * Math.PI / 180) / c.m.footing.gammaPhi) * 180 / Math.PI;
    if (!c.r.sliding || c.r.sliding.ok !== (Math.abs(deltaR - alpha) <= pd) || codesOf(c.r).includes('ftSliding') === c.r.sliding.ok) tilted.push(`δ_R = ${deltaR}, α = ${alpha}`);
  }
  checks.push(check(!tilted.length, `geneigte Sohle: Gleiten genau bei |δ_R − α| > φ_d, auch die Sohle hinunter (35 Fälle${tilted.length ? `, falsch: ${tilted.join('; ')}` : ''})`));
  const tiltedSlide = footCase('fundament-streifen-kies', { b: 2, t: 1, VG: 40, VQ: 0, eb: 0, deltaR: 40, alpha: 5 }, {}, (x) => { x.phi = 25; x.c = 0; });
  checks.push(check(resultMessages(tiltedSlide.result).warnings.some((text) => /In der geneigten Sohle ist T_d/.test(text)), 'geneigte Sohle: Die Meldung nennt die Kraft in der Sohle'));
  const downhill = footCase('fundament-streifen-kies', { b: 2.6, t: 0.8, VG: 70, VQ: 0, eb: 0, deltaR: 0, alpha: 26 }, {}, (x) => { x.phi = 24; x.c = 0; });
  const downText = resultMessages(downhill.result).warnings.join(' ');
  checks.push(check(downhill.r.verdict.ok && downhill.r.sliding.down && Math.abs(downhill.r.sliding.T + downhill.r.loads.Vd * Math.sin(26 * Math.PI / 180)) < 1e-9 && downhill.head.level === 'bad' && /die geneigte Sohle hinunter/.test(downText) && !/✓/.test(downhill.card),
    `geneigte Sohle ohne Horizontallast: gleitet hinunter, Kopfzeile ✕ (${downText.slice(0, 90)} …)`));
  const clay = (alpha) => footCase('fundament-streifen-kies', { b: 2.6, t: 0.8, VG: 260, VQ: 0, eb: 0, deltaR: 0, alpha }, {}, (x) => { x.phi = 0; x.c = 45; });
  const [clayDown, clayStay] = [clay(22), clay(6)];
  checks.push(check(clayDown.r.sliding.down && clayDown.head.level === 'bad' && Math.abs(clayDown.r.sliding.R - 2.6 * 45 / clayDown.m.footing.gammaC) < 1e-9 && clayStay.r.sliding.ok && !codesOf(clayStay.r).includes('ftSliding') && !/Gleiten unter der Horizontallast/.test(clayStay.card),
    'undrainiert: Die geneigte Sohle hinunter zählt A′·c_d; ohne Horizontallast kein Satz dazu'));
  // ✕ nur wegen Gleiten: Die Suche findet die Breite, ab der die Kohäsion hält
  const cohesive = footCase('fundament-streifen-kies', { b: 2.2, t: 1.6, VG: 420, VQ: 0, eb: 0, deltaR: 27 }, { q: 30 }, (x) => { x.phi = 26.5; x.c = 11; });
  const wider = suggestFooting(cohesive.m, footing.computeFooting);
  checks.push(check(cohesive.r.sliding.ok === false && wider && wider.slid && wider.options.every((o) => o.b > 2.2 || o.t > 1.6), `Gleiten allein: Vorschläge werden gesucht (${wider && wider.options.length ? wider.options.map((o) => `${o.kind}: b = ${o.b} m, t = ${o.t} m`).join(', ') : 'keiner'})`));
  // leere ständige Last: „✓“ ohne Hinweis, obwohl das Eigengewicht fehlt (Prüfrunde 24.12.2026)
  const bare = footCase('fundament-streifen-kies', { VG: 0 });
  checks.push(check(codesOf(bare.r).includes('ftNoPermanent') && bare.head.level === 'warn' && resultMessages(bare.result).warnings.some((text) => /Eigengewicht des Fundaments/.test(text)), `V_G,k = 0: Hinweis und „!“ statt „✓“ (${bare.head.level})`));
  const none = footCase('fundament-streifen-kies', { VG: 0, VQ: 0 });
  checks.push(check(!codesOf(none.r).includes('ftNoPermanent'), 'Ganz ohne Last (nur Höchstlast): kein Hinweis zum Eigengewicht'));
  checks.push(check(/Nicht nachgewiesen: Gleiten, Geländebruch/.test(bare.card), 'Karte: Was das Fundament nicht nachweist, steht da'));
  // Auflast neben dem Fundament hält
  const held = footCase('fundament-streifen-kies', {}, { q: 5 });
  checks.push(check(codesOf(held.r).includes('ftSurchargeHolding') && !codesOf(footCase('fundament-streifen-kies', {}, { q: 0 }).r).includes('ftSurchargeHolding') && held.head.level === 'ok'
    && resultMessages(held.result).warnings.some((text) => /nur für eine ständige Last/.test(text)), 'q neben dem Fundament: Hinweis „nur für eine ständige Last“'));
  // Gelände so steil wie φ_d
  const steep = footCase('fundament-einzel-ausmitte', { b: 4, l: 2, t: 0.4, VG: 150, VQ: 0, eb: 0, deltaR: 0, beta: 28 }, {}, (x) => { x.phi = 25; x.c = 20; });
  checks.push(check(steep.r.slopeValid === false && steep.r.verdict.ok && steep.head.level === 'bad' && !/✓/.test(steep.card) && /Formel gilt nicht/.test(steep.card), 'β ≥ φ_d: kein ✓ in Karte und Kopf, solange die Formel nicht gilt'));
  const large = footCase('fundament-einzel-ausmitte', {}, {}, (x) => { x.ME = x.ME ? x.ME * 1000 : null; });
  checks.push(check(codesOf(large.r).includes('ftMELarge') && large.head.level === 'warn', 'M_E in kN/m² eingetippt: Meldung und „!“'));
  return { title: 'Urteile: Fundament (Prüfrunde 19.12.2026)', checks };
}

// Lösungsweg mit einer Attrappe von KaTeX: die Formeln stehen als Quelltext da
function texOf(fn) {
  const hadWindow = typeof window !== 'undefined';
  if (!hadWindow) globalThis.window = {};
  const before = window.katex;
  window.katex = { renderToString: (source) => `${source}\n` };
  try {
    return String(fn()).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  } finally {
    if (before === undefined) delete window.katex;
    else window.katex = before;
    if (!hadWindow) delete globalThis.window;
  }
}

function stepGroup() {
  const checks = [];
  const wayF = (c) => texOf(() => footingSolution(c.m, c.r, { mode: 'exam', decimals: 2, start: 1, sketch: false }).html);
  const slide = wayF(footCase('fundament-streifen-kies', { b: 4.8, t: 1.4, VG: 0, VQ: 60, eb: 0.5, deltaR: 32 }, {}, (x) => { x.phi = 28.5; x.c = 0; }));
  checks.push(check(/Das Fundament gleitet/.test(slide) && /data-verdict="bad"/.test(slide) && !/Die Tragfähigkeit ist nachgewiesen/.test(slide), 'Lösungsweg: gleitendes Fundament ist nicht „nachgewiesen“'));
  const steep = wayF(footCase('fundament-einzel-ausmitte', { b: 4, l: 2, t: 0.4, VG: 150, VQ: 0, eb: 0, deltaR: 0, beta: 28 }, {}, (x) => { x.phi = 25; x.c = 20; }));
  checks.push(check(/Die Formel gilt nicht/.test(steep) && !/Die Tragfähigkeit ist nachgewiesen/.test(steep), 'Lösungsweg: β ≥ φ_d ist nicht „nachgewiesen“'));
  checks.push(check(/Die Tragfähigkeit ist nachgewiesen/.test(wayF(footCase('fundament-streifen-kies', {}))), 'Lösungsweg: Das Beispiel bleibt „nachgewiesen“'));
  // Zerlegung in der tieferen Fuge: „=“ nur, wenn die gezeigten Zahlen das gezeigte Ergebnis geben
  for (const decimals of [2, 3]) {
    const m = example('stuetzmauer-sohle-nocke');
    const run = compute(m, { earth, wall });
    const tex = texOf(() => renderSolution(m, run.ep, { wall: run.wall }, { mode: 'exam', decimals, sketch: false }));
    const line = tex.split('\n').map((x) => x.replace(/\\(?:allowbreak|nobreak|,)/g, '').replace(/\s+/g, ' ')).find((x) => /T_d = H_d \\cdot \\cos \\psi/.test(x)) || '';
    const num = line.match(/= \(?(-?[\d.]+)\)? \\cdot \\cos ([\d.]+)\^\{\\circ\} - ([\d.]+) \\cdot \\sin [\d.]+\^\{\\circ\} (=|\\approx) (-?[\d.]+)/);
    const value = num ? Number(num[1]) * Math.cos(Number(num[2]) * Math.PI / 180) - Number(num[3]) * Math.sin(Number(num[2]) * Math.PI / 180) : NaN;
    const same = num && value.toFixed(decimals) === Number(num[5]).toFixed(decimals);
    checks.push(check(num && same === (num[4] === '='), `tiefere Fuge, ${decimals} Stellen: ${num ? `${value.toFixed(4)} ${num[4]} ${num[5]}` : 'Zeile nicht gefunden'}`));
  }
  // Hinweise im Lösungsweg mit tiefgestellten Indizes (M_E ohne rohen Unterstrich)
  for (const lang of ['de', 'en']) {
    setLanguage(lang, { store: false });
    const x = wallCase('stuetzmauer', { influenceDepth: 3, Js: 0.5 }, {}, (layer) => { layer.ME = null; });
    const way = texOf(() => renderSolution(x.m, x.result.ep, { wall: x.r }, { mode: 'exam', decimals: 2, sketch: false }));
    checks.push(check(codesOf(x.r).includes('wallSettlementNoME') && way.includes('M<sub>E</sub>') && !/>[^<]*\bM_E\b(?! ?=)[^<]*<br>|M_E (?:in|of|for|fehlt)/.test(way), `Setzung ohne M_E (${lang}): Hinweis im Lösungsweg mit Index`));
  }
  setLanguage('de', { store: false });
  // Hinweise einer Datei bleiben stehen, solange die Aufgabe unverändert ist
  const m = example('stuetzmauer');
  const notes = fileNotesOf(m, [{ code: 'fileValuesReplaced', params: { fields: ['gws'] } }]);
  checks.push(check(notes && notes.items.length === 1 && typeof notes.key === 'string' && fileNotesOf(m, []) === null && fileNotesOf(m, undefined) === null, 'Datei mit ersetzten Angaben: Der Hinweis gehört zur geöffneten Aufgabe'));
  const shown = JSON.parse(JSON.stringify(m));
  shown.view.decimals = 3;
  const other = JSON.parse(JSON.stringify(m));
  other.q = (other.q || 0) + 1;
  const keyOf = (x) => fileNotesOf(x, notes.items).key;
  checks.push(check(keyOf(shown) === notes.key && keyOf(other) !== notes.key && fileNotesOf(m, ['x', null, { code: 5 }]) === null, 'Hinweis der Datei: bleibt bei anderen Dezimalstellen, gilt nicht für eine geänderte Aufgabe, unbrauchbare Einträge fallen weg'));
  // Ersetzte Angabe: Der Hinweis bleibt, bis das Feld selbst ausgefüllt ist (vorher „✓“ nach der nächsten Eingabe)
  const broken = JSON.parse(JSON.stringify(example('boeschung-lehm')));
  const opened = (change) => { const raw = JSON.parse(JSON.stringify(broken)); change(raw); return parseModelFile(JSON.stringify({ app: 'Grundbauer', v: 1, model: raw })); };
  const typo = opened((raw) => { raw.H = '12a'; });
  const left = fileNotesOf(typo.model, typo.warnings);
  const later = JSON.parse(JSON.stringify(typo.model));
  later.slope.Freq = 1.25;
  const fixed = JSON.parse(JSON.stringify(later));
  fixed.H = 6;
  checks.push(check(fileNotesLeft(left, typo.model).length === 1 && fileNotesLeft(left, later).length === 1 && !fileNotesLeft(left, fixed).length && !fileNotesLeft(left, later, ['H']).length, 'Datei mit H = „12a“: Hinweis bleibt nach einer Eingabe in ein anderes Feld, bis H ausgefüllt ist'));
  const missing = [['boeschung-lehm', 'H'], ['boeschung-lehm', 'slope.angle'], ['fundament-streifen-kies', 'footing.b'], ['spundwand-mehrfach', 'sheetPile.anchors'], ['spundwand-mehrfach', 'delta'], ['stuetzmauer', 'wall.hW']].map(([id, path]) => {
    const raw = JSON.parse(JSON.stringify(example(id)));
    const keys = path.split('.');
    delete (keys.length > 1 ? raw[keys[0]] : raw)[keys.at(-1)];
    const note = parseModelFile(JSON.stringify({ app: 'Grundbauer', v: 1, model: raw })).warnings.find((w) => w.code === 'fileValuesReplaced');
    return note && note.params.fields.includes(path) ? '' : `${id}: ${path}`;
  }).filter(Boolean);
  checks.push(check(!missing.length, `Hauptangabe fehlt ganz in der Datei: Hinweis statt stiller Vorgabe${missing.length ? ` – ohne: ${missing.join(', ')}` : ''}`));
  checks.push(check(EXAMPLES.every((item) => !parseModelFile(JSON.stringify({ app: 'Grundbauer', v: 1, model: exampleModel(item) })).warnings.length), 'Gespeicherte Beispiele öffnen ohne Hinweis'));
  return { title: 'Urteile: Datei und Lösungsweg', checks };
}

function sheetCase(id, values, sheetValues = {}, layers = null) {
  const m = example(id);
  Object.assign(m, values);
  Object.assign(m.sheetPile, sheetValues);
  if (layers) m.layers.forEach(layers);
  const result = compute(m, { earth, sheet: sheetCore });
  const r = result.sheet;
  const solution = plain(renderSolution(m, result.ep, { sheetPile: r }, { mode: 'exam', decimals: 2, sketch: false }));
  return { m, result, r, head: statusOf(m, result, all), card: plain(sheetHtml(r, { T: m.T })), solution };
}

function sheetGroup() {
  const checks = [];
  const pages = EXAMPLES.filter((item) => item.model.mode === 'sheetPile').map((item) => sheetCase(item.id, {}));
  checks.push(check(pages.length >= 3 && pages.every((c) => !c.r.caseOutdated && !c.r.errors.some((e) => e.code === 'spWallTooShort')), 'Beispiele der Spundwand: kein überholter Fall, keine zu kurze Wand'));
  // GWS 5 m, H = 4 m, T = 0.5 m: gerechnet wird Fall 1, mit der nötigen Tiefe steht der Fuss im Wasser (Fall 2)
  const base = { H: 4, T: 0.5, gws: 5, q: 10 };
  const soil = (x) => { x.h = 30; x.gamma = 19; x.phi = 30; x.c = 0; };
  const late = sheetCase('spundwand-frei', base, { anchored: false }, soil);
  const right = sheetCase('spundwand-frei', { ...base, T: 6 }, { anchored: false }, soil);
  checks.push(check(late.r.case === 1 && late.r.caseAtTgov === 2 && late.r.caseOutdated && right.r.case === 2 && !right.r.caseOutdated
    && Math.abs(late.r.adopted.length - right.r.length) < 1e-9 && Math.abs(late.r.adopted.M - right.r.M) < 1e-9 && late.r.M < 0.8 * right.r.M,
  `Fuss gerät ins Grundwasser: Fall 1 gibt ${late.r.length.toFixed(2)} m, richtig (Fall 2) ${right.r.length.toFixed(2)} m und M = ${right.r.M.toFixed(2)} kNm/m`));
  const wanted = [`${right.r.length.toFixed(2)} m`, `${right.r.M.toFixed(2)} kNm/m`];
  checks.push(check(late.head.level === 'bad' && wanted.every((x) => plain(late.head.html).includes(x)) && !plain(late.head.html).includes(late.r.length.toFixed(2)), `Kopfzeile ✕ mit den richtigen Werten (${plain(late.head.html)})`));
  checks.push(check(wanted.every((x) => late.card.includes(x)) && !/Profilvorschlag/.test(late.card) && /Rechnung mit Fall 1/.test(late.card) && !/Profilvorschlag/.test(late.solution) && late.solution.includes(wanted[0]), 'Karte und Lösungsweg: richtige Werte genannt, kein Profil zum falschen Fall'));
  const drawn = (c) => plain(drawFigure(c.m, c.result.ep, { sheetPile: c.r }, { width: 900, decimals: 2, style: 'hatch' }).svg);
  checks.push(check(drawn(late).includes('10.00 m') && !drawn(late).includes('8.24') && drawn(right).includes('10.00 m'), 'Skizze: Länge nach dem Übernehmen, nicht die zum falschen Fall'));
  checks.push(check(right.head.level === 'ok' && /Profilvorschlag/.test(right.card), 'nach dem Übernehmen: Kopfzeile ✓ und Profilvorschlag'));
  // Lösungsweg und „Eigene Lösung prüfen“ nennen dieselben gültigen Werte, die aus Fall 1 nicht als Resultat
  const way = texOf(() => renderSolution(late.m, late.result.ep, { sheetPile: late.r }, { mode: 'exam', decimals: 2 }));
  const last = way.slice(way.lastIndexOf('Massgebende Einbindetiefe und Profillänge'));
  checks.push(check(/T_\{\\text\{massg\}\}[^<]*6\.00/.test(last) && /L_\{\\text\{Profil\}\}[^<]*10\.00/.test(last) && !/L_\{\\text\{Profil\}\}[^<]*8\.24/.test(way) && !/L_(?:Profil)? ?= ?8\.24/.test(plain(last)) && /sind keine Bemessung/.test(way),
    'Lösungsweg beim überholten Fall: T_massg = 6.00 m und L_Profil = 10.00 m, Fall 1 ist als ungültig bezeichnet'));
  const asked = Object.fromEntries(selfCheckTargets(late.m, late.result.ep, { sheetPile: late.r }).map((x) => [x.key, x.value]));
  const valid = Object.fromEntries(selfCheckTargets(right.m, right.result.ep, { sheetPile: right.r }).map((x) => [x.key, x.value]));
  checks.push(check(Object.keys(valid).length >= 4 && Object.keys(valid).every((key) => Math.abs(asked[key] - valid[key]) < 1e-9), `„Eigene Lösung prüfen“ beim überholten Fall: gleiche Werte wie nach dem Übernehmen (${Object.keys(valid).join(', ')})`));
  const typedOld = evaluateEntries(selfCheckTargets(late.m, late.result.ep, { sheetPile: late.r }), { spL: late.r.L.toFixed(2), spM: late.r.M.toFixed(2), spW: '1', spT: right.r.Treq.toFixed(2) }, { checked: true }).verdicts;
  checks.push(check([typedOld.spL, typedOld.spM].every((v) => v.state === 'bad' && /Wert für Fall 1: T reicht nicht, tiefer gilt Fall 2/.test(v.text)) && /daneben/.test(typedOld.spW.text) && typedOld.spT.state === 'good', '„Eigene Lösung prüfen“: Wert aus Fall 1 eingetragen, die Rückmeldung nennt den Grund'));
  checks.push(check(new RegExp(`W_\\{\\\\text\\{erf\\},\\\\,\\\\text\\{S355\\}\\}[^<]*${right.r.W.S355.toFixed(2).replace('.', '\\.')}`).test(last), `Lösungsweg beim überholten Fall: W_erf(S355) = ${right.r.W.S355.toFixed(2)} cm³/m des gültigen Falls`));
  const told = plain(renderSolution(late.m, late.result.ep, { sheetPile: late.r }, { mode: 'explain', decimals: 2, sketch: false }));
  const told2 = told.slice(told.lastIndexOf('Massgebende Einbindetiefe und Profillänge'));
  checks.push(check(/Massgebend ist die Spundwandbemessung nach Kap\. 8\./.test(told2) && !/grössere Tiefe/.test(told2), 'Lösungsweg beim überholten Fall: massgebender Nachweis steht im letzten Schritt, kein Vergleich mit dem Grundbruch'));
  const own = sheetCase('spundwand-frei', base, { anchored: false, coefAlpha: 1.95, coefBeta: 0.55 }, (x) => { soil(x); x.phi = 31; });
  checks.push(check(own.r.coef.source === 'input' && own.r.caseOutdated && !own.r.adopted && /stehen erst fest, wenn die Beiwerte für Fall 2 eingegeben sind/.test(own.solution), `eigene Beiwerte, überholter Fall: Der letzte Schritt sagt, was noch fehlt (${own.r.coef.source})`));
  // L_Profil überall gleich (aufgerundet): H + T_massg mit mehr als 2 Stellen
  const odd = sheetCase('spundwand-frei', { H: 6.1, T: 1.2, gws: 8, q: 10 }, { anchored: false }, (x) => { soil(x); x.phi = 35; });
  const up = (value, d) => (Math.ceil(value * 10 ** d - 1e-9) / 10 ** d).toFixed(d);
  const sectionOf = (c, d) => { const t = texOf(() => renderSolution(c.m, c.result.ep, { sheetPile: c.r }, { mode: 'exam', decimals: d })); const x = t.slice(t.lastIndexOf('L_{\\text{Profil}}')); return (/underline\{\\underline\{([\d.]+)/.exec(x) || [])[1]; };
  const noteLength = (d) => (/L_Profil = ([\d.]+) m/.exec(resultMessages(odd.result, { decimals: d }).warnings.join(' ')) || [])[1];
  checks.push(check(odd.r.caseOutdated && odd.r.adopted && up(odd.r.adopted.length, 2) !== odd.r.adopted.length.toFixed(2) && noteLength(2) === up(odd.r.adopted.length, 2) && [0, 1, 2, 3].every((d) => sectionOf(odd, d) === up(odd.r.adopted.length, d)),
    `L_Profil = ${odd.r.adopted ? odd.r.adopted.length.toFixed(4) : '–'} m: Meldung ${noteLength(2)}, Lösungsweg ${[0, 1, 2, 3].map((d) => sectionOf(odd, d)).join(' / ')} mit 0 bis 3 Stellen`));
  // Vorschau gleich wie das Ergebnis nach dem Übernehmen, auch mit 3 Stellen
  const fine = { H: 1.05, T: 0.3, gws: 2.05, q: 10 };
  const preview = sheetCase('spundwand-frei', fine, { anchored: false }, (x) => { soil(x); x.gamma = 20; });
  const after = preview.r.adopted && sheetCase('spundwand-frei', { ...fine, T: preview.r.adopted.T }, { anchored: false }, (x) => { soil(x); x.gamma = 20; });
  checks.push(check(after && Math.abs(preview.r.adopted.length - after.r.length) < 1e-9, `Vorschau „Nach dem Übernehmen“ auf 3 Stellen gleich (${after ? after.r.length.toFixed(3) : '–'} m)`));
  // Boden zu wenig tief eingegeben: kein Knopf, der scheitert, sondern der Grund
  const shallow = sheetCase('spundwand-frei', { H: 4, T: 1, gws: 6, q: 10, continueLast: false }, { anchored: false }, (x) => { soil(x); x.gamma = 20; x.h = 8.9; });
  checks.push(check(shallow.r.caseOutdated && shallow.r.depthBlocked && shallow.r.depthBlocked.reason === 'spProfileGap' && !Number.isFinite(sheetDepthOffer(shallow.r)) && !/übernehmen/.test(shallow.card)
    && /keine gültige Bemessung/.test(plain(shallow.head.html)) && resultMessages(shallow.result).warnings.some((text) => /bis 10\.00 m unter Gelände reichen; so tief sind keine Bodenschichten eingegeben/.test(text)), `Boden zu wenig tief eingegeben: Grund statt Knopf (${plain(shallow.head.html)})`));
  const typed = sheetCase('spundwand-frei', base, { anchored: false, coefAlpha: 2, coefBeta: 0.7, coefFor: 'unverankert|Fall 1|phi 31' }, (x) => { soil(x); x.phi = 31; });
  checks.push(check(typed.r.caseOutdated && !typed.r.adopted && typed.head.level === 'bad' && /Fall 2 statt 1/.test(plain(typed.head.html)), 'eigene Beiwerte, Fallwechsel: Kopfzeile ✕, ohne erfundene Werte'));
  checks.push(check(!codesOf(shallow.r).includes('spTBelowGov') && codesOf(typed.r).includes('spTBelowGov'), 'Boden zu wenig tief eingegeben: keine zweite, kleinere „massgebende Einbindetiefe“'));
  // Einbindetiefe zu klein (Entscheid 25.12.2026): Kopfzeile, Karte und Lösungsweg sagen dasselbe. Vorher stand oben „!“ mit
  // den Bemessungswerten, während der Lösungsweg „nicht erfüllt“ sagte. Dazu der Rand: genau T_massg reicht
  for (const [id, name] of [['spundwand-frei', 'unverankert'], ['spundwand-anker', 'ein Anker'], ['spundwand-fall2', 'Fall 2'], ['spundwand-fall4', 'Fall 4']]) {
    const need = sheetCase(id).r.Tgov;
    for (const [T, enough] of [[1, false], [need - 0.02, false], [need, true], [need + 1, true]]) {
      const one = sheetCase(id, { T });
      if (one.r.caseOutdated || !Number.isFinite(one.r.Tgov) || Math.abs(one.r.Tgov - need) > 1e-9) continue;
      const head = plain(one.head.html);
      const red = /Einbindetiefe reicht nicht: T = /.test(head) && one.head.level === 'bad';
      const card = /T = [\d.]+ m < T massg ✗/.test(one.card);
      const step = /Die Wand muss tiefer einbinden als eingegeben/.test(one.solution);
      checks.push(check(red === !enough && card === !enough && step === !enough, `Spundwand nach Tabelle, ${name}, T = ${T.toFixed(2)} m bei T_massg = ${need.toFixed(2)} m: Kopfzeile, Karte und Lösungsweg ${enough ? 'ohne' : 'mit'} „nicht erfüllt“`));
    }
  }
  // T_erf = L_erf − min(H, H′) (Prüfrunde 26-12, Frage 10): Mit q = 0 ist L_erf kürzer als H, aber länger als H′ – die Wand
  // bindet ein, Kopfzeile, Karte und Lösungsweg nennen dieselbe Tiefe (vorher „keine Bemessung“)
  const low = sheetCase('spundwand-anker', { H: 2, T: 1, gws: null, q: 0 }, { anchored: true }, (x) => { x.h = 30; x.gamma = 20; x.phi = 40; x.c = 0; });
  const lowHead = plain(low.head.html);
  checks.push(check(low.r.L < 2 && low.r.L > low.r.Hfict && !low.r.errors.some((e) => e.code === 'spWallTooShort') && Math.abs(low.r.Treq - (low.r.L - low.r.Hfict)) < 1e-9
    && Math.abs(low.r.Tgov - low.r.Treq) < 1e-9 && Number.isFinite(low.r.M) && low.head.level !== 'bad' && lowHead.includes(`T massg = ${up(low.r.Tgov, 2)} m`) && lowHead.includes(`L Profil = ${up(low.r.length, 2)} m`)
    && low.card.includes(`= ${up(low.r.Tgov, 2)} m`) && /\\min\(H,\\ H'\)/.test(low.solution.replace(/&#39;/g, "'")) && !/Keine Bemessung/.test(low.card),
  `verankert, H = 2 m, q = 0: L_erf < H, aber T_erf = L_erf − H′ > 0 – Bemessung (${lowHead})`));
  // H′ = 0 (H = 0.3 m, q = 2 kN/m²): L_erf = 0, keine Bemessung
  const tiny = sheetCase('spundwand-anker', { H: 0.3, T: 1, gws: null, q: 2 }, { anchored: true }, (x) => { x.h = 30; x.gamma = 20; x.phi = 40; x.c = 0; });
  checks.push(check(tiny.r.Hfict === 0 && tiny.r.L === 0 && tiny.r.errors.some((e) => e.code === 'spWallTooShort') && tiny.r.M === null && tiny.r.Tgov === null && !Number.isFinite(sheetDepthOffer(tiny.r))
    && tiny.head.level === 'bad' && /nicht länger als die fiktive Höhe H′ = 0\.00 m/.test(plain(tiny.head.html)) && /q = 10/.test(plain(tiny.head.html)) && !/übernehmen/.test(tiny.card) && /Keine Bemessung/.test(tiny.card) && /keine Einbindung/.test(tiny.solution),
  `verankert, H = 0.3 m, q = 2: H′ = 0, keine Bemessung (${plain(tiny.head.html)})`));
  checks.push(check(hasResult(tiny.m, tiny.result) && !hasResult(tiny.m, { sheet: { ok: false, L: null } }), '„Eigene Lösung prüfen“ verdeckt auch die Meldung, die L_erf nennt'));
  const small = sheetCase('spundwand-frei', { H: 3.5, T: 3, gws: null, q: 10 }, { anchored: false, coefAlpha: 0.5, coefBeta: 0.7, coefFor: 'unverankert|Fall 1|phi 31' }, (x) => { soil(x); x.phi = 31; });
  checks.push(check(small.head.level === 'bad' && /Beiwerte prüfen/.test(plain(small.head.html)) && small.r.Tgov === null, 'eigener Beiwert α = 0.5: keine Bemessung, Beiwerte prüfen'));
  const none = sheetCase('spundwand-frei', { H: 0.4, T: 1, gws: null, q: 0 }, { anchored: false, coefAlpha: null, coefBeta: null }, (x) => { soil(x); x.phi = 31; });
  checks.push(check(none.head.level === 'bad' && /q = 10/.test(plain(none.head.html)) && !/Beiwerte prüfen/.test(plain(none.head.html)), 'H′ = 0 ohne eigene Beiwerte: Die Abhilfe nennt keine Beiwerte'));
  // γ_G aus Datei oder Link: nur die zwei Werte der Auswahl
  const read = (value) => {
    const report = [];
    const raw = JSON.parse(JSON.stringify(example('spundwand-frei')));
    raw.sheetPile.gammaG = value;
    return [sanitizeModel(raw, report).sheetPile.gammaG, report.includes('sheetPile.gammaG')].join();
  };
  checks.push(check(read(0.1) === '1,true' && read(1.2) === '1.35,true' && read(10) === '1.35,true' && read(1) === '1,false' && read(1.35) === '1.35,false', `γ_G in einer Datei: 0.1 → ${read(0.1)}, 1.2 → ${read(1.2)}, erlaubte Werte bleiben ohne Meldung`));
  const file = JSON.parse(JSON.stringify(example('spundwand-frei')));
  file.sheetPile.gammaG = 1.5;
  const opened = parseModelFile(JSON.stringify({ app: 'Grundbauer', v: 1, model: file }));
  checks.push(check(opened.model.sheetPile.gammaG === 1.35 && opened.warnings.length === 1 && /γ_G = 1\.5 .*γ_G = 1\.35/.test(message(opened.warnings[0])), `γ_G = 1.5 aus einer Datei: Die Meldung nennt beide Werte (${opened.warnings.map((item) => message(item)).join(' | ')})`));
  return { title: 'Urteile: Spundwand (Prüfrunde 19.12.2026)', checks };
}

function slopeGroup() {
  const checks = [];
  // F_erf unter 1: eine rechnerisch instabile Böschung bekam ein ✓
  const m = example('boeschung-lehm');
  m.slope.Freq = 0.6;
  checks.push(check(inputIssues(m).some((item) => item.field === 'slope.Freq') && statusOf(m, compute(m, { slope: slopeCore }), all).level === 'bad', 'F_erf = 0.6: Eingabefehler'));
  m.slope.Freq = 1;
  checks.push(check(!inputIssues(m).length, 'F_erf = 1.0 bleibt erlaubt'));
  // eigener Kreis tiefer bzw. weiter aussen als die Suche und unter F_erf: Kopfzeile nicht mehr grün
  const sand = example('boeschung-lehm');
  Object.assign(sand, { H: 6, q: 0, gws: null, layers: [{ ...sand.layers[0], h: 10, gamma: 18, phi: 32, c: 0 }] });
  Object.assign(sand.slope, { angle: 33.69, Freq: 1.3, ownCircle: { x: -59.97, y: 86.21, R: 100.15 } });
  // Seit dem Entscheid vom 21.12.2026 (Frage 9) zählt im Sand (c = 0) F∞ im Urteil: Der ferne eigene Kreis liegt über
  // F_min = F∞, kein Hinweis; die Kopfzeile urteilt mit F∞ < 1 (vorher F_eigen 0.939 < F_min = F_Kreis 0.940, Hinweis)
  const run = compute(sand, { slope: slopeCore });
  const far = run.slope;
  const own = far.ownCircle;
  checks.push(check(far.governs === 'infinite' && far.F === far.infinite.governing.F && own.F > far.F && own.F < far.circle.F && !own.compare.lower && own.compare.deep && own.compare.outside && !own.compare.narrow
    && !far.warnings.some((w) => w.code === 'slOwnCircleLower') && statusOf(sand, run, all).level === 'bad',
  `eigener Kreis ausserhalb des Suchbereichs: F_min = F∞ = ${far.F.toFixed(3)} < F_eigen = ${own.F.toFixed(3)} < F_Kreis = ${far.circle.F.toFixed(3)}, kein Hinweis, Kopfzeile ✗`));
  const alarm = (params, Freq) => statusOf(sand, { slope: { ok: true, F: 1.5, Freq, verdict: { F: 1.5, Freq, ok: true }, warnings: [{ code: 'slOwnCircleLower', params: { F: 1.2, Fmin: 1.5, minWidth: 1, ...params } }] } }, all).level;
  checks.push(check(alarm({ deep: true }, 1.3) === 'warn' && alarm({ outside: true }, 1.3) === 'warn' && alarm({ narrow: true, deep: true }, 1.3) === 'ok' && alarm({ crown: true }, 1.3) === 'ok' && alarm({ deep: true }, 1.1) === 'ok', 'eigener Kreis unter F_erf: „!“, wenn nur die Grenzen der Suche ihn auslassen; schmaler als b_min oder über F_erf bleibt ✓'));
  // ohne den Haken „frei geformte Gleitflächen“ sagt die Karte, dass sie fehlen
  const lehm = example('boeschung-lehm');
  const circleOnly = plain(slopeHtml(compute(lehm, { slope: slopeCore }).slope));
  lehm.slope.freeSurface = true;
  checks.push(check(/Nicht geprüft: frei geformte Gleitflächen und Zugrisse/.test(circleOnly) && !/Nicht geprüft/.test(plain(slopeHtml(compute(lehm, { slope: slopeCore }).slope))), 'Karte: ohne den Haken steht da, dass freie Gleitflächen und Zugrisse fehlen'));
  return { title: 'Urteile: Böschung (Prüfrunde 19.12.2026)', checks };
}

// Was nicht nachgewiesen ist: ein Text für Karte, Druck und Lösungsweg, mit und ohne Setzung (Entscheid 26.12.2026)
function notCheckedGroup() {
  const checks = [];
  for (const mode of ['slope', 'wall', 'footing']) checks.push(check(notChecked(mode) === NOT_CHECKED[mode] && notChecked(mode, { settlement: true }) === NOT_CHECKED[mode], `${mode}: mit Setzung der bisherige Text`));
  for (const mode of ['wall', 'footing']) {
    const [de, en] = notChecked(mode, { settlement: false });
    checks.push(check(!/Setzung/.test(de) && !/settlement/.test(en) && /Geländebruch und der Beton selbst\./.test(de) && /overall stability and the concrete itself\./.test(en), `${mode}: ohne Setzung kein Wort dazu`));
  }
  const [wallDe, wallEn] = notChecked('wall', { settlement: false });
  checks.push(check(/Für σ_max gibt es hier keinen Grenzwert/.test(wallDe) && /no limit for σ_max here/.test(wallEn), 'wall: der Satz zu σ_max bleibt'));
  checks.push(check(notChecked('slope', { settlement: false }) === NOT_CHECKED.slope, 'slope: unverändert'));
  for (const settlement of [true, false]) {
    const [de, en] = notChecked('footing', { settlement, slides: true });
    checks.push(check(de.startsWith('Nicht nachgewiesen: Geländebruch und der Beton selbst.') && en.startsWith('Not checked: overall stability and the concrete itself.') && /Setzung/.test(de) === settlement, `footing: gleitet es, fällt nur „Gleiten“ weg (${settlement ? 'mit' : 'ohne'} Setzung)`));
  }
  return { title: 'Urteile: Was nicht nachgewiesen ist', checks };
}

// Fundament: Karte, Kopfzeile und Lösungsweg sagen dasselbe zur klaffenden Fuge, zur Höchstlast und zur Setzung
// (Entscheid 26.12.2026)
function footingLimitGroup() {
  const checks = [];
  const flat = (html) => String(html).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');
  const both = (values, soil, model = {}) => {
    const c = footCase('fundament-streifen-kies', { shape: 'strip', b: 1.8, t: 1, VG: 40, VQ: 0, eb: 0, deltaR: 0, alpha: 0, beta: 0, zs: null, ...values }, model, (x) => Object.assign(x, soil));
    return { ...c, html: footingHtml(c.r), flatCard: flat(footingHtml(c.r)), way: flat(footingSolution(c.m, c.r, { mode: 'exam', decimals: 2 }).html) };
  };
  const GRAVEL = { phi: 32, c: 0, gamma: 19 };
  // Fuge genau über die halbe Sohle (e = b/3), knapp darunter und darüber
  const gap = [0.59, 0.6, 0.61].map((eb) => both({ eb }, GRAVEL));
  checks.push(check(gap.every((c) => c.r.verdict.ok) && gap.slice(0, 2).every((c) => c.r.pressure.halfOk && / ✓/.test(c.card) && c.head.level !== 'bad' && !/Achtung/.test(c.card)), 'e ≤ b/3: ✓ in Karte und Kopfzeile'));
  checks.push(check(!/✓/.test(gap[2].card) && /Die Fuge klafft über mehr als die halbe Sohle: kein gültiger Nachweis\./.test(gap[2].card) && gap[2].head.level === 'bad' && /nicht erfüllt/.test(gap[2].way), 'e > b/3: kein ✓ in der Karte, Kopfzeile ✕, Lösungsweg „nicht erfüllt“'));
  // Höchstlast nicht erreichbar: derselbe Hinweis in Karte und Lösungsweg, mit und ohne Last, deutsch und englisch
  const CLAY = { phi: 0, c: 12, gamma: 20 };
  const LOAM = { phi: 24, c: 6, gamma: 19 };
  const cases = [
    [{ eb: 0.61 }, GRAVEL, 'klafft die Fuge bei jeder Last'], [{ eb: 0.61, VG: 0 }, GRAVEL, 'klafft die Fuge bei jeder Last'],
    [{ deltaR: 30 }, GRAVEL, 'gleitet bei jeder Last'], [{ deltaR: 30, VG: 0 }, GRAVEL, 'gleitet bei jeder Last'],
    [{ deltaR: 30 }, LOAM, 'gleitet schon ab Ed = '], [{ deltaR: 30, VG: 0 }, LOAM, 'gleitet schon ab Ed = '],
    [{ deltaR: 38, t: 4 }, CLAY, 'gleitet schon ab Ed = '], [{ deltaR: 38, t: 4, VG: 0 }, CLAY, 'gleitet schon ab Ed = '],
    [{ beta: 28 }, GRAVEL, 'mindestens so steil wie φd'], [{ beta: 28, VG: 0 }, GRAVEL, 'mindestens so steil wie φd'],
    [{ deltaR: 30, beta: 22, eb: 0.7 }, LOAM, 'mindestens so steil wie φd'],
  ];
  const wrong = [];
  for (const lang of ['de', 'en']) {
    setLanguage(lang, { store: false });
    for (const [values, soil, part] of cases) {
      const c = both(values, soil);
      const load = `${Number(c.r.maxLoad.slideFrom).toFixed(2)} kN/m`;
      const note = flat((footingMaxLoadNote(c.r, load) || ['', ''])[lang === 'de' ? 0 : 1]).replace(/([A-Za-zφ])_/g, '$1');
      if (!note || !c.flatCard.includes(note) || !c.way.includes(note) || (lang === 'de' && !note.includes(part)) || c.flatCard.split(note).length !== 2) wrong.push(`${lang} ${JSON.stringify(values)}`);
    }
  }
  setLanguage('de', { store: false });
  checks.push(check(!wrong.length, `Höchstlast nicht erreichbar: gleicher Hinweis in Karte und Lösungsweg (${cases.length} Fälle, deutsch und englisch)${wrong.length ? ` – ${wrong.join(', ')}` : ''}`));
  // Schwelle des Gleitens ohne Kohäsion: δ_R = φ_d
  const pd = (Math.atan(Math.tan(32 * Math.PI / 180) / 1.2) * 180) / Math.PI;
  const [below, above] = [Math.floor(pd * 10) / 10, Math.ceil(pd * 10) / 10].map((deltaR) => both({ deltaR }, GRAVEL));
  checks.push(check(below.r.sliding.ok && !/Achtung/.test(below.card) && !/Achtung/.test(below.way) && !above.r.sliding.ok && /Achtung: Das Fundament gleitet bei jeder Last/.test(above.flatCard), 'Hinweis erst ab δ_R > φ_d'));
  // Kopfzeile ohne Last: ✕, was bei jeder Last so ist; sonst die Last, ab der es gleitet
  const [freeGap, freeSlide, freeFrom, freeFine] = [both({ eb: 0.61, VG: 0 }, GRAVEL), both({ deltaR: 30, VG: 0 }, GRAVEL), both({ deltaR: 30, VG: 0 }, LOAM), both({ VG: 0 }, GRAVEL)];
  checks.push(check(freeGap.head.level === 'bad' && /Fuge klafft über mehr als die halbe Sohle/.test(freeGap.head.html) && freeSlide.head.level === 'bad' && /Fundament gleitet/.test(freeSlide.head.html)
    && freeFrom.head.level === 'warn' && flat(freeFrom.head.html).includes(`, gleitet schon ab ${freeFrom.r.maxLoad.slideFrom.toFixed(2)} kN/m`) && freeFine.head.level !== 'bad' && !/gleitet/.test(freeFine.head.html), 'Kopfzeile ohne Last: ✕ oder die Last, ab der es gleitet'));
  checks.push(check([freeGap, freeSlide].every((c) => /gb-verdict is-bad/.test(c.html)) && ![freeFrom, freeFine].some((c) => /gb-verdict/.test(c.html)), 'Karte ohne Last: rot nur, was bei jeder Last so ist'));
  // undrainiert: „Gleitgrenze“ nur, wo das Gleiten dort beginnt (wie im Lösungsweg)
  const [edge, early] = [both({ b: 2, t: 1.8, VG: 60, deltaR: 10 }, { phi: 0, c: 15, gamma: 20 }), both({ b: 2, t: 1.8, VG: 60, deltaR: 10, alpha: 28 }, { phi: 0, c: 15, gamma: 20 })];
  checks.push(check(edge.r.maxLoad.limit === 'sliding' && /Die Höchstlast ist die Gleitgrenze/.test(edge.card) && early.r.maxLoad.limit === 'sliding' && /Die Höchstlast ist die Grenze u = 1/.test(early.card) && !/Gleitgrenze/.test(early.card), 'Karte undrainiert: „Gleitgrenze“ nur, wo es dort gleitet'));
  // Schlusssatz: Setzung nur mit gerechneter Setzung, „Gleiten“ nur, wenn es nicht schon gleitet
  const closing = [];
  for (const [values, settles, slides] of [[{ zs: 4 }, true, false], [{}, false, false], [{ zs: 4, VG: 0 }, false, false], [{ zs: 4, deltaR: 30 }, true, true], [{ deltaR: 30 }, false, true], [{ deltaR: 30, VG: 0 }, false, true]]) {
    const c = both(values, { ...GRAVEL, ME: 40 });
    const text = footingNotChecked(c.r)[0];
    if (!c.flatCard.includes(text) || !c.way.includes(text) || c.flatCard.includes('Für die Setzung gibt es hier keinen Grenzwert') !== settles || /Nicht nachgewiesen: Gleiten/.test(c.flatCard) === slides) closing.push(JSON.stringify(values));
  }
  checks.push(check(!closing.length, `Schlusssatz in Karte und Lösungsweg gleich, zur Setzung nur mit Setzung${closing.length ? ` – ${closing.join(', ')}` : ''}`));
  // Beispiele: kein neuer Hinweis
  const noisy = EXAMPLES.filter((item) => item.model.mode === 'footing').map((item) => [item.id, footCase(item.id, {})]).filter(([, c]) => /Achtung/.test(c.card) || !/ ✓/.test(c.card)).map(([id]) => id);
  checks.push(check(!noisy.length, `Beispiele ohne Hinweis zur Höchstlast${noisy.length ? `: ${noisy.join(', ')}` : ''}`));
  return { title: 'Urteile: Fundament, Höchstlast und Setzung (Entscheid 26.12.2026)', checks };
}

export function testGroups() {
  return [notCheckedGroup(), footingLimitGroup(), wallGroup(), footingGroup(), sheetGroup(), slopeGroup(), stepGroup()];
}
