// Tests der Bedienung, soweit ohne Browser prüfbar: Dateien und Links öffnen (js/file-check.js), Foto-Import
// (js/photo-task.js), Griff des Breitbilds (js/wide.js), Gruppen der Beispielauswahl (js/examples.js); dazu nur im
// Browser die Höhe der Skizzen-Spalte im Breitbild (wideHeightChecks)
import { parseFileText, looksLikeModel, beamSmithFile, isForeignFormat, droppedText } from './file-check.js';
import { emptyModel, EXAMPLES, EXAMPLE_GROUPS, deletionPlan } from './examples.js';
import { isPhotoTask, photoTaskModel } from './photo-task.js';
import { solve, internalForces, resolveModel } from './statik.js';
import { forceText, shownForce, shownSign } from './solution.js';
import { fixed, grouped } from '../shared/format.js';
import { computeLayout, renderFigure } from './figure.js';
import * as figureModule from './figure.js';
import { renderDiagrams, labelWidth as diagramLabelWidth, renderDeflection } from '../shared/diagrams.js';
import * as diagramsModule from '../shared/diagrams.js';
import { deflection } from './bemessung.js';
import { serviceabilityChecks } from '../shared/beam-check.js';
import { tex as texOf, texCacheRound } from '../shared/steps.js';
import * as exportModule from '../shared/export-image.js';
import { label } from '../shared/format.js';
import { setZoomStyle } from '../shared/ui-prefs.js';
import { useLang } from '../shared/i18n.js';
import sharedEn from '../shared/i18n-en.js';
import appEn from './i18n-en.js';
import { splitValue, clampSplit, splitShares, splitRatioAt, stepSplit, splitPlay, shownSplit, splitBounds, clampToBounds, SPLIT_MIN, SPLIT_MAX, SPLIT_DEFAULT, SPLIT_GRIP, SPLIT_GAP, SKETCH_MIN, RESULTS_MIN, SPLIT_PLAY_MIN } from './wide.js';

// Entf in der Skizze (wie BeamSmith Web, Prüfrunde 05.12.): welche Lasten der Auswahl gelöscht werden (examples.js)
export function deleteChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const model = EXAMPLES.find((e) => e.id === 'uebung1').model;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const plan = deletionPlan(model, ['L:0', 'L:3', 'S:1', 'L:0', 'P:1']);
  add(same(plan.loads, [3, 0]) && plan.supports.length === 0 && plan.keptSupport, `Lasten der Auswahl absteigend und ohne Doppel (${plan.loads}), Lager bleiben mit Hinweis`);
  const supports = deletionPlan(model, ['S:0', 'S:1']);
  add(supports.loads.length === 0 && supports.keptSupport, 'Nur Lager gewählt: nichts gelöscht, Hinweis „Die Lager A und B bleiben“');
  const other = deletionPlan(model, ['P:0', 'A:0', 'L:99', 'S:7', 'L:x', '']);
  add(other.loads.length === 0 && !other.keptSupport, 'Achspunkte, Abschnitte, nicht vorhandene und kaputte Verweise: nichts gelöscht, kein Hinweis');
  return checks;
}

// Biegelinie eines Beispiels wie in der Bemessung (design-ui.js renderBeamLine): Querschnitt name, E·I in kNm²,
// Bildbreite width (440 am Handy), Schriftfaktor textScale
function deflectionSvg(id, { name, EI, width = 440, textScale = 1, print }) {
  const result = solve(EXAMPLES.find((e) => e.id === id).model);
  const forces = internalForces(result);
  const line = deflection(forces, result.reactions.map((r) => r.x), EI);
  const sls = serviceabilityChecks([{ what: 'Feld', length: line.span, max: line.max, maxUp: line.maxUp }], line.cantilevers, 300);
  return renderDeflection({ line, EI, name, checks: sls.checks, gamma: 1 }, computeLayout(result.resolved, width),
    result.reactions.map((r) => [r.x, r.name]), forces.events.map((e) => e.x), 2, { textScale, ...(print === undefined ? {} : { print }) });
}
const DEFLECTION_CASES = [['la4a2', 'GL24h 160/2600', 2694987], ['la4a2', 'IPE 750x134 · S235', 316470], ['uebung1', 'GL24h 160/600', 33120]];

// Untertitel der Biegelinie (Abnahme AZ-3): „+ unten, − oben · Querschnitt, E·I = …“ lief bei 320 px und bei 375 px
// mit Schrift 120/150 % rechts aus dem Bild. Er bricht an „ · “ oder „, “ um, ohne etwas wegzulassen; die Fläche rückt
// um die weiteren Zeilen tiefer. Breit (Faktor 1, 1000 px) bleibt er eine Zeile wie bisher.
export function deflectionHeadChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const subs = (svg) => [...svg.matchAll(/<text class="dg-sub" x="[^"]*" y="([^"]*)"[^>]*font-size="([^"]*)"[^>]*>(.*?)<\/text>/g)]
    .map((m) => ({ y: Number(m[1]), size: Number(m[2]), text: m[3].replace(/<[^>]*>/g, '').replace(/&amp;/g, '&') }));
  const base = (svg) => Number((svg.match(/data-base="([^"]*)"/) || [])[1]);
  const flat = (text) => text.replace(/ · /g, ' ');
  for (const [id, name, EI] of DEFLECTION_CASES) {
    const full = `+ unten, − oben · ${name}, E·I = ${grouped(EI)} kNm²`;
    const phone = deflectionSvg(id, { name, EI, textScale: 1.7 });
    const lines = subs(phone);
    const steps = lines.slice(1).map((l, i) => l.y - lines[i].y);
    const short = deflectionSvg(id, { name: 'X', EI: 1, textScale: 1.7 });
    const extra = base(phone) - base(short);
    add(lines.length > 1 && flat(lines.map((l) => l.text).join(' ')) === flat(full) && steps.every((d) => d >= 1.3 * lines[0].size)
      && Math.abs(extra - (lines.length - 1) * steps[0]) < 0.2,
      `${id}, ${name}, Faktor 1.7 (440 px): ${lines.length} Zeile(n) ${lines.map((l) => `„${l.text}“`).join(' / ')}, Fläche ${extra.toFixed(1)} tiefer`);
    const wide = subs(deflectionSvg(id, { name, EI, width: 1000 }));
    add(wide.length === 1 && wide[0].text === full, `${id}, ${name}, breit: eine Zeile wie bisher`);
  }
  return checks;
}

// Dasselbe im Browser mit gemessener Schrift (nur im Browser): Jede Zeile des Untertitels liegt ganz im Bild und
// trifft weder eine andere Zeile noch einen Wert der Biegelinie
export function deflectionHeadBoxChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const host = document.createElement('div');
  host.style.cssText = 'position: absolute; left: -10000px; top: 0; width: 440px;';
  document.body.append(host);
  try {
    for (const [id, name, EI] of DEFLECTION_CASES) {
      for (const textScale of [1.53, 1.7]) {
        host.innerHTML = deflectionSvg(id, { name, EI, textScale });
        const svg = host.querySelector('svg');
        svg.style.width = '440px';
        const width = svg.viewBox.baseVal.width;
        const box = (el) => el.getBBox();
        const lines = [...svg.querySelectorAll('text.dg-sub')].map(box);
        const others = [...svg.querySelectorAll('text:not(.dg-sub)')].map(box);
        const hit = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5;
        const right = Math.max(...lines.map((b) => b.x + b.width));
        const clash = lines.some((a, i) => lines.some((b, j) => j > i && hit(a, b)) || others.some((o) => hit(a, o)));
        add(right <= width && lines.every((b) => b.x >= 0) && !clash,
          `${id}, ${name}, Faktor ${textScale}: ${lines.length} Zeile(n), rechter Rand ${right.toFixed(1)} von ${width}${clash ? ', überdeckt sich mit Text' : ''}`);
      }
    }
  } finally {
    host.remove();
  }
  return checks;
}

// Werte der Kragarme in der Biegelinie (Abnahme AZ-4): Bei zwei Kragarmen standen zwei gleich lautende „|w Kragarm| =
// … mm“ ohne Seite, am Handy mit Schrift 120 % dazu vertauscht (der Wert des linken Kragarms rechts). Jeder nennt jetzt
// seine Seite (Englisch „left“/„right“), und seine Mitte liegt auf der Hälfte seines Kragarms; keiner fällt weg (bei
// SS24 A3 fehlte am Handy der überschrittene Wert rechts). Ein einzelner Kragarm bleibt „w Kragarm“. Breite der Texte
// wie in diagrams.js (im Browser gemessen, sonst geschätzt); mit echten Kästen in cantileverSideBoxChecks.
const cantileverTexts = (svg) => [...svg.matchAll(/<text class="dg-val[^"]*" x="([^"]*)" y="[^"]*" text-anchor="([^"]*)" font-size="([^"]*)"[^>]*>(.*?)<\/text>/g)]
  .map((m) => ({ x: Number(m[1]), anchor: m[2], size: Number(m[3]), text: m[4].replace(/<[^>]*>/g, '').replace(/&gt;/g, '>') }))
  .filter((v) => /Kragarm|cantilever/.test(v.text));
const markXs = (svg) => [...svg.matchAll(/<circle cx="([^"]*)"[^>]*class="dg-mark/g)].map((m) => Number(m[1]));
export function cantileverSideChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  const widthOf = (v) => { if (!ctx) return v.text.length * v.size * 0.62; ctx.font = `700 ${v.size}px system-ui, -apple-system, "Segoe UI", sans-serif`; return ctx.measureText(v.text).width; };
  const middle = (v) => { const w = widthOf(v); return v.anchor === 'start' ? v.x + w / 2 : v.anchor === 'end' ? v.x - w / 2 : v.x; };
  try {
    for (const lang of ['de', 'en']) {
      if (lang === 'en') useLang('en', sharedEn, appEn);
      const [left, right] = lang === 'en' ? [/^\|?w left cantilever\|? = /, /^\|?w right cantilever\|? = /] : [/^\|?w Kragarm links\|? = /, /^\|?w Kragarm rechts\|? = /];
      for (const [id, name, EI] of [['la4a2', 'GL24h 160/2600', 2694987], ['la4a2', 'IPE 750x134 · S235', 316470], ['la2a4', 'GL24h 160/1000', 153333]]) {
        for (const [width, textScale] of [[1000, 1], [440, 1.25]]) {
          const svg = deflectionSvg(id, { name, EI, width, textScale });
          const texts = cantileverTexts(svg);
          const l = texts.find((v) => left.test(v.text));
          const r = texts.find((v) => right.test(v.text));
          const xs = markXs(svg);
          const between = (Math.min(...xs) + Math.max(...xs)) / 2;
          add(texts.length === 2 && l && r && middle(l) <= between && middle(r) >= between,
            `${lang}, ${id}, ${name}, ${width} px, Faktor ${textScale}: ${texts.map((v) => `„${v.text}“ Mitte ${middle(v).toFixed(0)}`).join(', ')} (Mitte zwischen den Kragarmen ${between.toFixed(0)})`);
        }
      }
    }
    useLang('de');
    const single = cantileverTexts(deflectionSvg('uebung1', { name: 'GL24h 160/600', EI: 33120, width: 1000 }));
    add(single.length === 1 && /^\|?w Kragarm\|? = /.test(single[0].text), `Übung 1, ein Kragarm: „${single.map((v) => v.text).join('')}“ ohne Seite wie bisher`);
  } finally {
    useLang('de');
  }
  return checks;
}

// Dasselbe im Browser mit gemessener Schrift, auch bei Faktor 1.53 (320 px) und 1.7 (375 px, Schrift 120 %): Mitte des
// Texts auf der Hälfte seines Kragarms, Text ganz im Bild und ohne Überdeckung (nur im Browser)
export function cantileverSideBoxChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const host = document.createElement('div');
  host.style.cssText = 'position: absolute; left: -10000px; top: 0; width: 440px;';
  document.body.append(host);
  try {
    for (const [id, name, EI] of [['la4a2', 'GL24h 160/2600', 2694987], ['la4a2', 'IPE 750x134 · S235', 316470], ['la2a4', 'GL24h 160/1000', 153333], ['ss24a3', 'IPE 550 · S235', 140946]]) {
      for (const textScale of [1.37, 1.53, 1.7]) {
        host.innerHTML = deflectionSvg(id, { name, EI, textScale });
        const svg = host.querySelector('svg');
        svg.style.width = '440px';
        const width = svg.viewBox.baseVal.width;
        const values = [...svg.querySelectorAll('text.dg-val')].filter((t) => /Kragarm/.test(t.textContent));
        const xs = [...svg.querySelectorAll('circle.dg-mark')].map((c) => Number(c.getAttribute('cx')));
        const between = (Math.min(...xs) + Math.max(...xs)) / 2;
        const box = (t) => t.getBBox();
        const l = values.find((t) => /Kragarm links/.test(t.textContent));
        const r = values.find((t) => /Kragarm rechts/.test(t.textContent));
        const mid = (t) => { const b = box(t); return b.x + b.width / 2; };
        const others = [...svg.querySelectorAll('text')].filter((t) => t !== l && t !== r).map(box);
        const hit = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5;
        const inImage = (t) => box(t).x >= 0 && box(t).x + box(t).width <= width;
        const clash = l && r && (hit(box(l), box(r)) || others.some((o) => hit(o, box(l)) || hit(o, box(r))));
        add(values.length === 2 && l && r && mid(l) <= between && mid(r) >= between && inImage(l) && inImage(r) && !clash,
          `${id}, ${name}, Faktor ${textScale}: ${values.map((t) => `„${t.textContent}“ Mitte ${mid(t).toFixed(0)}`).join(', ')} (Mitte zwischen den Kragarmen ${between.toFixed(0)})${clash ? ', Überdeckung' : ''}`);
      }
    }
  } finally {
    host.remove();
  }
  return checks;
}

// Platzsuche der Flächen mit vielen Lasten (G-L1): Der Linientest prüft je Kasten nur die Stücke des Linienzugs, die
// ihn in x erreichen (lineHitCounter, binäre Suche), und zählt dabei genau wie der Test gegen alle Stücke – geprüft an
// zufälligen Kästen (Vergleich: jedes Stück geprüft) über einem Zug mit Sprüngen wie die V-Fläche und über einem Zug, der nicht von links nach rechts
// läuft. Dazu V, M und Biegelinie mit 200 Lasten in drei Bildbreiten unter einer Zeitgrenze.
export function diagramSpeedChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  // (über den Modulnamen: Gegen einen älteren Stand von diagrams.js fällt die Prüfung durch, statt nicht zu laden)
  const { lineHitCounter } = diagramsModule;
  if (typeof lineHitCounter !== 'function') {
    add(false, 'shared/diagrams.js hat keinen Linientest mit Suche über den Linienzug (lineHitCounter)');
    return checks;
  }
  // gleiche Folge von Zufallszahlen bei jedem Lauf
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const curve = [];
  let x = 10;
  let y = 100;
  for (let i = 0; i < 400; i++) {
    const nx = x + random() * 4;
    const ny = 40 + random() * 120;
    curve.push([x, y, nx, ny]);
    if (i % 5 === 0) { curve.push([nx, ny, nx, ny - 30 + random() * 60]); y = curve[curve.length - 1][3]; } else y = ny;
    x = nx;
  }
  const axis = [[10, 100, x, 100]];
  const zigzag = curve.map(([a, b, c, d], i) => (i % 7 === 3 ? [c, d, a, b] : [a, b, c, d]));
  for (const [name, line] of [['Zug mit Sprüngen', curve], ['Zug nicht von links nach rechts', zigzag]]) {
    let differ = 0;
    let boxes = 0;
    let total = 0;
    const count = lineHitCounter(line, axis);
    // Vergleich: alle Stücke als „übrige Linien“, also jedes geprüft
    const all = lineHitCounter([], [...line, ...axis]);
    for (let i = 0; i < 1500; i++) {
      // jeder dritte Kasten mit dem linken bzw. rechten Rand genau auf einem Ende eines Stücks
      const edge = line[Math.floor(random() * line.length)];
      const width = random() * 60;
      const left = i % 3 === 1 ? edge[2] : i % 3 === 2 ? edge[0] - width : random() * (x + 20) - 10;
      const top = random() * 200 - 20;
      const b = { left, right: left + width, top, bottom: top + 4 + random() * 20 };
      const want = all(b);
      total += want;
      boxes++;
      if (count(b) !== want) differ++;
    }
    add(!differ && total > boxes / 4, `${name}: ${line.length} Stücke, Zahl der geschnittenen Linien (zusammen ${total}) für ${boxes} zufällige Kästen wie beim Test gegen alle${differ ? ` (${differ} abweichend)` : ''}`);
  }
  const loads = [];
  for (let i = 0; i < 200; i++) {
    if (i % 4 === 3) {
      const x1 = +((i * 0.37) % 17).toFixed(2);
      loads.push({ kind: 'q', dir: i % 13 === 0 ? 'up' : 'down', value: 2 + (i % 5), x1, x2: +(x1 + 1 + (i % 3) * 0.5).toFixed(2), name: '' });
    } else {
      loads.push({ kind: 'F', dir: i % 11 === 0 ? 'up' : 'down', value: 5 + (i % 7) * 3, x: +(0.1 + ((i * 0.097) % 19.8)).toFixed(2), z: null, name: '' });
    }
  }
  const model = { title: '200 Lasten', axis: [{ x: 0, z: 0 }, { x: 20, z: 0 }], supports: [{ name: 'A', type: 'fest', x: 1, z: null }, { name: 'B', type: 'rolle', x: 19, z: null }], loads, pivot: 'B' };
  const result = solve(model);
  const forces = internalForces(result);
  const resolved = result.resolved || resolveModel(model);
  const line = deflection(forces, result.reactions.map((r) => r.x), 17548);
  const sls = serviceabilityChecks([{ what: 'Feld', length: line.span, max: line.max, maxUp: line.maxUp }], line.cantilevers, 300);
  for (const [width, textScale] of [[375, 1.37], [1000, 1], [1400, 1]]) {
    const layout = computeLayout(resolved, width);
    const t0 = Date.now();
    const svg = renderDiagrams(forces, layout, result, 2, { textScale })
      + renderDeflection({ line, EI: 17548, name: 'IPE 300', checks: sls.checks, gamma: 1 }, layout, result.reactions.map((r) => [r.x, r.name]), forces.events.map((e) => e.x), 2, { textScale });
    const ms = Date.now() - t0;
    add(ms < 1500 && (svg.match(/<svg/g) || []).length === 3, `200 Lasten, ${width} px: V, M und Biegelinie in ${ms} ms (Grenze 1500 ms)`);
  }
  return checks;
}

// V- und M-Fläche (shared/diagrams.js, Prüfrunde 05.12., BS-11 und BS-20): Schriftfaktor am Handy und „V = 0 bei x“
// auf Papierfarbe
export function diagramChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const model = EXAMPLES.find((e) => e.id === 'trapez2').model;
  const result = solve(model);
  const forces = internalForces(result);
  const layout = computeLayout(result.resolved || resolveModel(model), 440);
  const plain = renderDiagrams(forces, layout, result, 2);
  add(plain === renderDiagrams(forces, layout, result, 2, { textScale: 1 }) && !plain.includes('dg-scaled'), 'Ohne Schriftfaktor (oder 1) wie bisher');
  const big = renderDiagrams(forces, layout, result, 2, { textScale: 1.4 });
  const sizes = (svg) => [...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
  const heights = (svg) => [...svg.matchAll(/viewBox="0 0 [\d.]+ ([\d.]+)"/g)].map((m) => Number(m[1]));
  add(Math.min(...sizes(big)) >= 14.7 - 1e-9 && Math.min(...sizes(plain)) === 10.5, `Faktor 1.4: kleinste Schrift ${Math.min(...sizes(big))} statt ${Math.min(...sizes(plain))} (bei 0.7-fach verkleinertem Bild rund 10 px)`);
  // Faktor 1.4: 1.4-fache Höhe und dazu der Kopf 18 · 1.4 = 25.2 (SC2-23), die Fläche beginnt um so viel tiefer
  const bases = (svg) => [...svg.matchAll(/data-base="([\d.]+)"/g)].map((m) => Number(m[1]));
  add(same(heights(big), heights(plain).map((h, i) => (i ? 294 + 26 : 294) + 25.2)) && big.includes('dg-scaled'), `Bild höher: ${heights(plain).join('/')} → ${heights(big).join('/')}, Klasse dg-scaled (CSS lässt den Untertitel dann in Ruhe)`);
  add(bases(big).length === 2 && bases(big).every((b, i) => Math.abs(b - (bases(plain)[i] * 1.4 + 25.2)) < 0.15), `Achse mit Faktor 1.4 tiefer: ${bases(plain).join('/')} → ${bases(big).join('/')}`);
  // Obergrenze 1.7 (früher 1.4): Mit Schrift-Zoom wird das Bild am Handy schmaler gezeigt, die Schrift wächst mit (D12)
  const most = renderDiagrams(forces, layout, result, 2, { textScale: 1.7 });
  add(renderDiagrams(forces, layout, result, 2, { textScale: 3 }) === most && most !== big && Math.min(...sizes(most)) >= 10.5 * 1.7 - 0.06 && renderDiagrams(forces, layout, result, 2, { textScale: 0.5 }) === plain, `Faktor begrenzt auf 1 bis 1.7 (D12), kleinste Schrift bei 1.7: ${Math.min(...sizes(most))}`);
  // Lagernamen A, B: 11 statt 10.5 (D5)
  const names = [...big.matchAll(/font-size="([\d.]+)"[^>]*>(?:A|B)<\/text>/g)].map((m) => Number(m[1]));
  add(names.length === 4 && names.every((n) => n * 0.73 >= 11), `Lagernamen am Handy mindestens 11 px (im Bild ${names[0]}, gezeigt mit 0.73) (D5)`);
  // D6: Kein Wert an einem Sprung fällt weg, auch am Handy und mit Schrift-Zoom (Übung 1 zeigte bei 375 px 58.65, 8.65
  // und −10.00 nicht)
  const gone = [];
  let wanted = 0;
  for (const e of EXAMPLES) {
    const r = solve(e.model);
    const f = r.ok ? internalForces(r) : null;
    if (!f || !f.ok) continue;
    const lay = computeLayout(r.resolved || resolveModel(e.model), 440);
    for (const k of [1, 1.37, 1.7]) {
      const [v, m] = renderDiagrams(f, lay, r, 2, { textScale: k }).split('</svg>');
      for (const [kind, part] of [['V', v], ['M', m]]) {
        const shown = [...part.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map((x) => x[1].replace(/<[^>]+>/g, ''));
        const want = new Set();
        for (const ev of f.events) for (const value of kind === 'V' ? [ev.vLeft, ev.vRight] : [ev.mLeft, ev.mRight]) if (Math.abs(value) > 0.005) want.add(label(value, 2));
        wanted += want.size;
        for (const w of want) if (!shown.some((x) => x === w || x.endsWith(`= ${w} kNm`))) gone.push(`${e.id} ${kind} ${w} (Faktor ${k})`);
      }
    }
  }
  add(wanted > 300 && !gone.length, `Alle Beispiele, Faktor 1, 1.37 und 1.7: jeder der ${wanted} Werte an den Ereignisstellen steht in V- bzw. M-Fläche (D6)${gone.length ? ` – fehlt: ${gone.slice(0, 5).join('; ')} (${gone.length})` : ''}`);
  // AU-1: Jeder Wert steht bei seinem Punkt – seitlich höchstens rund 20 daneben (am Handy stand er nach D6 bis zu 90
  // daneben, jenseits eines Lagers, und wurde der falschen Stelle zugelesen). Ohne Platz an der Linie steht er an
  // seiner Stelle weiter oben oder unten, mit Bezugsstrich (line.dg-lead) zum Punkt.
  const astrayValues = [];
  let leads = 0;
  let checked = 0;
  for (const e of EXAMPLES) {
    const r = solve(e.model);
    const f = r.ok ? internalForces(r) : null;
    if (!f || !f.ok) continue;
    for (const [width, factors] of [[440, [1, 1.2, 1.37, 1.7]], [520, [1]], [600, [1]], [1000, [1]]]) {
      const lay = computeLayout(r.resolved || resolveModel(e.model), width);
      for (const k of factors) {
        const svgs = renderDiagrams(f, lay, r, 2, { textScale: k }).split('</svg>');
        if (width < 1000) leads += (svgs[0] + svgs[1]).split('class="dg-lead').length - 1;
        else if ((svgs[0] + svgs[1]).includes('dg-lead')) astrayValues.push(`${e.id} ${width}: Bezugsstrich im breiten Bild`);
        for (const [kind, part] of [['V', svgs[0]], ['M', svgs[1]]]) {
          // Punkte je Wert: Ereignisstellen (links, rechts) und bei V die Extremwerte im Abschnitt
          const points = [];
          for (const ev of f.events) for (const value of kind === 'V' ? [ev.vLeft, ev.vRight] : [ev.mLeft, ev.mRight]) points.push([label(value, 2), lay.X(ev.x)]);
          if (kind === 'V') for (const c of f.vInner || []) points.push([label(c.v, 2), lay.X(c.x)]);
          for (const m of part.matchAll(/<text class="dg-val[^"]*" x="([\d.-]+)" y="[\d.-]+" text-anchor="(\w+)" font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/g)) {
            const [x, anchor, size, content] = [Number(m[1]), m[2], Number(m[3]), m[4]];
            const own = points.filter(([text]) => text === content).map(([, px]) => px);
            if (!own.length) continue;
            checked += 1;
            const half = anchor === 'middle' ? (content.length * size * 0.62) / 2 : 0;
            const d = Math.min(...own.map((px) => Math.max(0, Math.abs(x - px) - half)));
            if (d > 21) astrayValues.push(`${e.id} ${kind} ${content} (Bild ${width}, Faktor ${k}): ${d.toFixed(0)} neben dem Punkt`);
          }
        }
      }
    }
  }
  add(checked > 600 && leads > 0 && !astrayValues.length, `Alle Beispiele, Bild 440 bis 1000: jeder der ${checked} Werte steht höchstens 21 neben seinem Punkt, ${leads} mit Bezugsstrich, im breiten Bild keiner (AU-1)${astrayValues.length ? ` – ${astrayValues.slice(0, 5).join('; ')} (${astrayValues.length})` : ''}`);
  const u1 = EXAMPLES.find((e) => e.id === 'uebung1');
  const u1r = solve(u1.model);
  const u1v = renderDiagrams(internalForces(u1r), computeLayout(u1r.resolved || resolveModel(u1.model), 440), u1r, 2, { textScale: 1.37 }).split('</svg>')[0];
  add(['58.65', '8.65', '−10.00', '28.65', '−41.35'].every((w) => u1v.includes(`>${w}</text>`)), 'Übung 1 am Handy: V-Fläche zeigt an den Sprüngen 28.65 und 58.65, −41.35 und 8.65, am Anfang −10.00 (D6)');
  // D8: „Bild speichern“ aus einem schmalen Fenster – der Untertitel behält die Grösse aus dem Bild (11), nicht die
  // 14 px der Handy-Regel in app.css; andere Texte und Eigenschaften kommen weiter aus dem berechneten Stil
  const fake = (cls, size) => ({ classList: { contains: (c) => c === cls }, getAttribute: (n) => (n === 'font-size' ? size : null) });
  const computed = { getPropertyValue: (p) => (p === 'font-size' ? '14px' : p === 'fill' ? 'url("http://x/#dg-pos-V")' : 'x') };
  const styleOf = exportModule.inlineStyle || (() => '');
  add(/(^|;)font-size:11px(;|$)/.test(styleOf(fake('dg-sub', '11'), computed)) && /(^|;)font-size:14px(;|$)/.test(styleOf(fake('dg-val', '12'), computed)) && styleOf(fake('dg-sub', '11'), computed).includes('fill:url(#dg-pos-V)'),
    'Bild speichern: Untertitel der Flächen mit der Grösse aus dem Bild (11 px) statt der Handy-Regel 14 px (D8)');
  const zero = plain.match(/<rect class="dg-paper"[^>]*\/><text[^>]*>V = 0 bei x = [^<]*<\/text>/);
  add(zero, `„V = 0 bei x“ auf einer Fläche in Papierfarbe${zero ? '' : ' – fehlt'}`);
  // „V = 0 bei x“ bleibt im Feld seiner Nullstelle: zwischen Punkt und Textanfang (Anker) liegt kein Lager
  let labels = 0;
  const astray = [];
  for (const e of EXAMPLES) {
    const r = solve(e.model);
    const f = r.ok ? internalForces(r) : null;
    if (!f || !f.ok) continue;
    const lay = computeLayout(r.resolved || resolveModel(e.model), 440);
    const supportX = r.reactions.map((s) => lay.X(s.x));
    const zeros = f.zeroCrossings.filter((z) => z.inSegment);
    for (const k of [1, 1.4]) {
      const svg = renderDiagrams(f, lay, r, 2, { textScale: k });
      for (const m of svg.matchAll(/<text x="([\d.-]+)"[^>]*>V = 0 bei x = ([^<]*)<\/text>/g)) {
        const z = zeros.find((c) => Math.abs(c.x - Number(m[2])) < 0.01);
        if (!z) continue;
        labels++;
        const dot = lay.X(z.x);
        const at = Number(m[1]);
        if (supportX.some((s) => (s - dot) * (s - at) < 0 && Math.abs(s - dot) > 0.5)) astray.push(`${e.id} (${k}) x = ${m[2]}`);
      }
    }
  }
  add(labels > 10 && !astray.length, `„V = 0 bei x“ im eigenen Feld, kein Lager zwischen Punkt und Text (${labels} Texte in allen Beispielen, Faktor 1 und 1.4)${astray.length ? ' – daneben: ' + astray.join(', ') : ''}`);
  // Druck (Entscheid 21.12.): Schraffur als Linien, an der Fläche abgeschnitten, statt als Muster (im PDF ein Pixelbild);
  // gleiche Lage wie das Muster (x = 0.5 + 6·n), am Bildschirm unverändert
  const printed = renderDiagrams(forces, layout, result, 2, { print: true });
  const cuts = (printed.match(/<clipPath id="dg-cut-[VM]-\d+">/g) || []).length;
  const areas = (plain.match(/fill="url\(#dg-(?:pos|neg)-[VM]\)"/g) || []).length;
  const xs = [...printed.matchAll(/class="dg-hatch dg-(?:pos|neg)" d="([^"]+)"/g)].flatMap((m) => [...m[1].matchAll(/M([\d.]+),/g)].map((x) => Number(x[1])));
  add(!/fill="url\(#dg-(?:pos|neg)-/.test(printed) && areas > 0 && cuts > areas / 2 && cuts <= areas && xs.length > 20 && xs.every((x) => Math.abs(((x - 0.5) % 6 + 6) % 6) < 0.01) && renderDiagrams(forces, layout, result, 2, { print: false }) === plain,
    `Druck: Schraffur als ${xs.length} Linien statt Muster, im Raster des Musters (${cuts} von ${areas} Flächenstücken; schmaler als 6 px trifft keine Linie, wie beim Muster); Bildschirm unverändert`);
  // Linie auf der Grenze zweier Stücke: beide zeichnen ihre Hälfte, keine wird dünner (Gegenprüfung 22.12.)
  const cover = new Map();
  const spans = { V: [], M: [] };
  for (const m of printed.matchAll(/<clipPath id="dg-cut-([VM])-\d+"><path d="([^"]+)"\/><\/clipPath><path class="dg-hatch[^"]*" d="([^"]+)"/g)) {
    const px = [...m[2].matchAll(/[ML](-?[\d.]+),/g)].map((x) => Number(x[1]));
    const [l, rr] = [Math.min(...px), Math.max(...px)];
    spans[m[1]].push([l, rr]);
    for (const x of [...m[3].matchAll(/M([\d.]+),/g)].map((x) => Number(x[1]))) {
      const key = `${m[1]}${x}`;
      if (!cover.has(key)) cover.set(key, { kind: m[1], x, width: 0 });
      cover.get(key).width += Math.max(0, Math.min(x + 0.5, rr) - Math.max(x - 0.5, l));
    }
  }
  const inside = (kind, a, b) => spans[kind].some(([l]) => l <= a + 0.11) && spans[kind].some(([, rr]) => rr >= b - 0.11)
    && spans[kind].filter(([l, rr]) => rr > a && l < b).reduce((sum, [l, rr]) => sum + Math.min(rr, b) - Math.max(l, a), 0) >= b - a - 0.25;
  const thin = [...cover.values()].filter((c) => inside(c.kind, c.x - 0.5, c.x + 0.5) && c.width < 0.75);
  add(cover.size > 20 && !thin.length, `Druck: Schraffurlinien auf Grenzen zweier Flächenstücke ganz breit (${cover.size} Linien${thin.length ? `; dünner: ${thin.slice(0, 4).map((c) => `${c.kind} x=${c.x} (${c.width.toFixed(2)} px)`).join(', ')}` : ''})`);
  // Zwei Lager 0.2 m auseinander, beidseits Kragarme (wie BeamSmith A–D mit B/C bei 2.9/3.1 m, Prüfrunde 12.12.): Die
  // Stützzahl „−42.05“ stand noch einmal neben „M_min = −42.05 kNm“, und „V = 0 bei x = 3.00“ fand nahe keinen Platz
  // und stand weit weg (BeamSmith: unter der Nullstelle x = 4.879); jetzt über bzw. unter seiner Stelle mit Bezugsstrich
  const near = { axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], supports: [{ name: 'A', type: 'fest', x: 2.9 }, { name: 'B', type: 'rolle', x: 3.1 }], loads: [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 6, name: '' }], pivot: 'A' };
  const nearResult = solve(near);
  const nearForces = internalForces(nearResult);
  const nearBad = [];
  for (const [width, textScale] of [[440, 1], [440, 1.37], [1000, 1]]) {
    const lay = computeLayout(nearResult.resolved || resolveModel(near), width);
    const [v, m] = renderDiagrams(nearForces, lay, nearResult, 2, { textScale }).split('</svg>');
    const twice = [...m.matchAll(/<text[^>]*>(.*?)<\/text>/g)].filter((x) => x[1] === '−42.05').length;
    const lead = v.match(/class="dg-lead-zero" x1="([\d.]+)" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)"/);
    const sign = v.match(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>V = 0 bei x = 3\.00</);
    const x0 = lay.X(3);
    // nicht in der Zeile von „+ unten, − oben“ (Grundlinie 32·k; Fable 21.12.), zwischen Schrift und Strich Luft
    const k = textScale;
    const sy = sign ? Number(sign[2]) : NaN;
    const ly = lead ? Number(lead[3]) : NaN;
    const room = ly < sy ? sy - 11 * k * 0.86 - ly : ly - (sy + 11 * k * 0.32);
    const row = !!sign && sy - 11 * k * 0.86 > 32 * k;
    if (twice || !lead || !sign || Math.abs(Number(lead[1]) - x0) > 0.05 || Math.abs(Number(sign[1]) - x0) > 0.05 || !row || !(room >= 2.9 * k)) nearBad.push(`${width}/${textScale}: ${twice ? '−42.05 doppelt ' : ''}${lead ? '' : 'ohne Strich '}${sign ? 'Schild bei ' + sign[1] + '/' + sign[2] : 'ohne Schild'} statt ${x0.toFixed(1)}${row ? '' : ', in der Zeile des Untertitels'}${room >= 2.9 * k ? '' : ', Strich am Text'}`);
  }
  add(!nearBad.length, `Lager 0.2 m auseinander: „−42.05“ nur in „M_min = …“, „V = 0 bei x = 3.00“ über seiner Stelle mit Bezugsstrich, unter der Zeile „+ unten, − oben“, mit Luft zum Strich${nearBad.length ? ' – ' + nearBad.join(', ') : ''}`);
  // Ab 8 Lagern in einer schmal gezeigten Fläche (bis 640 px, Handy) ohne Lagernamen, die Dreiecke bleiben; am
  // Bildschirm, im Druck und mit weniger Lagern mit Namen (Entscheid vom 22.12.; StatiCulator rechnet zwei Lager,
  // darum hier nur die Lagerliste verlängert)
  const many = (n) => ({ ...nearResult, reactions: Array.from({ length: n }, (_, i) => ({ x: (6 * i) / (n - 1), name: String.fromCharCode(65 + i) })) });
  const manyBad = [];
  for (const [width, textScale, n, print, want] of [[440, 1.37, 12, false, false], [600, 1, 8, false, false], [440, 1.37, 7, false, true], [700, 1, 12, false, true], [1000, 1, 12, false, true], [440, 1.37, 12, true, true]]) {
    const lay = computeLayout(nearResult.resolved || resolveModel(near), width);
    for (const part of renderDiagrams(nearForces, lay, many(n), 2, { textScale, print }).split('</svg>').slice(0, 2)) {
      const names = [...part.matchAll(/<text[^>]*fill="#52606d"[^>]*>([A-L])<\/text>/g)].length;
      const marks = (part.match(/ Z" fill="#ffffff" stroke="#1f2933" stroke-width="1"\/>/g) || []).length;
      if ((want ? names === 0 : names > 0) || marks !== n) manyBad.push(`${width}/${textScale}${print ? ' Druck' : ''}, ${n} Lager: ${names} Namen, ${marks} Dreiecke`);
    }
  }
  add(!manyBad.length, `Ab 8 Lagern bis 640 px ohne Lagernamen in V und M, Dreiecke bleiben; breiter, im Druck und mit 7 Lagern mit Namen${manyBad.length ? ' – ' + manyBad.join('; ') : ''}`);
  const wPrint = deflectionSvg('uebung1', { name: 'GL24h 160/600', EI: 33120, print: true });
  add(!/fill="url\(#dg-(?:pos|neg)-W\)"/.test(wPrint) && /<clipPath id="dg-cut-W-\d+">/.test(wPrint) && /fill="url\(#dg-(?:pos|neg)-W\)"/.test(deflectionSvg('uebung1', { name: 'GL24h 160/600', EI: 33120 })), 'Druck: auch die Biegelinie mit Linien statt Muster');
  return checks;
}
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Breitbild (js/wide.js): Anteil der Skizze zwischen 25 und 75 %, gespeicherte Werte prüfen, Pfeiltasten, Zeiger
export function wideChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const near = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-9;
  add(SPLIT_MIN === 0.25 && SPLIT_MAX === 0.75 && SPLIT_DEFAULT === 0.5, 'Grenzen 25 % und 75 %, Standard halb und halb (gleich wie im Skript im Kopf von index.html)');
  add([null, undefined, '', 'abc', true, NaN, Infinity, 0, 0.2499, 0.7501, 1, -0.5].every((v) => splitValue(v) === null),
    'Ungültige gespeicherte Anteile (leer, Text, ausserhalb 25–75 %) gelten als Standard');
  add(splitValue('0.25') === 0.25 && splitValue(0.75) === 0.75 && splitValue('0.412') === 0.412, 'Gültige Anteile, auch als Text aus dem Speicher, bleiben genau');
  add(clampSplit(0.1) === SPLIT_MIN && clampSplit(0.9) === SPLIT_MAX && clampSplit(0.4) === 0.4 && clampSplit(-Infinity) === SPLIT_MIN,
    'Begrenzen auf 25–75 %');
  const shares = splitShares(0.4);
  add(shares && shares.sketch === '40.0fr' && shares.results === '60.0fr' && splitShares('x') === null && splitShares(0.8) === null,
    'Spaltenanteile 40.0fr / 60.0fr (Summe über 1fr), ungültig: keine');
  // Raster 1000 CSS-px ab x = 500: Griff mittig unter dem Zeiger, Platz für die Spalten 1000 − 20 − 2·6
  add(SPLIT_GRIP === 20 && SPLIT_GAP === 6, 'Griff 20 px, Abstände je 6 px (wie Eisenlister und css/staticulator.css)');
  add(splitRatioAt(500 + 16 + 484, { left: 500, width: 1000, cssWidth: 1000 }) === 0.5, 'Griffmitte 16 px nach dem Ende der Skizze, Platz 968 px: halb und halb');
  const avail = 1000 - SPLIT_GRIP - 2 * SPLIT_GAP;
  const at = (r, zoom = 1) => 500 + (SPLIT_GRIP / 2 + SPLIT_GAP + r * avail) * zoom;
  add(near(splitRatioAt(at(0.5), { left: 500, width: 1000, cssWidth: 1000 }), 0.5)
    && near(splitRatioAt(at(0.62), { left: 500, width: 1000, cssWidth: 1000 }), 0.62),
    'Zeiger auf dem Griff: Anteil 50 % bzw. 62 %');
  add(near(splitRatioAt(at(0.4, 1.2), { left: 500, width: 1200, cssWidth: 1000 }), 0.4), 'Mit Schrift-Zoom 120 %: Anteil aus CSS-Pixeln (40 %)');
  add(splitRatioAt(0, { left: 500, width: 1000, cssWidth: 1000 }) === SPLIT_MIN && splitRatioAt(5000, { left: 500, width: 1000, cssWidth: 1000 }) === SPLIT_MAX,
    'Zeiger weit links oder rechts: 25 % bzw. 75 %');
  add(splitRatioAt(700, { left: 500, width: 0, cssWidth: 0 }) === SPLIT_DEFAULT, 'Raster ohne Breite (ausgeblendet): Standard');
  add(stepSplit(null, 1) === 0.53 && stepSplit(null, -1) === 0.47 && stepSplit('0.6', 1) === 0.63, 'Pfeiltasten: 3 % je Schritt, ohne gespeicherten Anteil ab 50 %');
  let r = SPLIT_DEFAULT;
  for (let i = 0; i < 3; i++) r = stepSplit(r, 1);
  add(r === 0.59, `Drei Schritte nach rechts: genau 0.59 (ohne Rundungsreste, ${r})`);
  add(stepSplit(0.74, 1) === SPLIT_MAX && stepSplit(0.26, -1) === SPLIT_MIN && stepSplit(SPLIT_MAX, 1) === SPLIT_MAX, 'Pfeiltasten bleiben in 25–75 %');
  // Spielraum (Prüfrunde: bei 1400 px bewegte der Griff die Skizze nur von 480 auf 482 px)
  add(SKETCH_MIN === 480 && RESULTS_MIN === 400 && SPLIT_PLAY_MIN === 60, 'Mindestbreiten 480 und 400 px (wie css/staticulator.css), Griff erst ab 60 px Spielraum');
  add(splitPlay(480 + 402 + SPLIT_GRIP + 2 * SPLIT_GAP) === 2 && splitPlay(1014) === 102 && splitPlay(800) === 0 && splitPlay(NaN) === 0,
    'Spielraum: 1400 px Fenster (Raster 914 px) 2 px – gesperrt; 1500 px (1014 px) 102 px');
  add(shownSplit(480, 402) === 0.544 && shownSplit(582, 400) === 0.593 && shownSplit(100, 900) === SPLIT_MIN && shownSplit(0, 400) === null && shownSplit(500, undefined) === null,
    'Anteil für aria-valuenow aus den gezeigten Spaltenbreiten (480/402: 54 %), begrenzt auf 25–75 %');
  add(stepSplit(shownSplit(582, 400), -1) === 0.563, 'Pfeiltaste vom gezeigten Anteil aus: steht die Skizze an der Grenze (59 %), wirkt schon der erste Schritt zurück');
  // Grenzen für Griff und Tasten aus den Mindestbreiten (Prüfrunde 2: Ende und Pfeiltasten liefen ins Leere)
  const b1014 = splitBounds(1014);
  add(b1014.min === 0.489 && b1014.max === 0.593, `Raster 1014 px: Griff zwischen 48.9 und 59.3 % (${b1014.min}–${b1014.max}), wie die Mindestbreiten 480 und 400 px`);
  const b2000 = splitBounds(2000);
  add(b2000.min === SPLIT_MIN && b2000.max === SPLIT_MAX, `Breites Raster (2000 px): die festen Grenzen 25–75 % (${b2000.min}–${b2000.max})`);
  const b800 = splitBounds(800);
  add(b800.min === b800.max && b800.min === 0.552, `Zu schmal für beide Mindestbreiten (800 px): beide Grenzen in der Mitte (${b800.min})`);
  add(same(splitBounds(0), { min: SPLIT_MIN, max: SPLIT_MAX }) && same(splitBounds(NaN), { min: SPLIT_MIN, max: SPLIT_MAX }), 'Raster ohne Breite: feste Grenzen');
  add(clampToBounds(0.3, b1014) === 0.489 && clampToBounds(0.7, b1014) === 0.593 && clampToBounds(0.55, b1014) === 0.55, 'Pfeiltasten und Ende bleiben in den Grenzen des Rasters');
  return checks;
}

// Breitbild, nur im Browser (tests.html; Node rechnet keine Stile): Die Skizzen-Spalte ist so hoch wie die Eingabe,
// auch mit Schrift-Zoom (Nutzer 11.12.: bei A− endete sie über dem Fensterrand, bei A+ ragte sie darunter) und oben
// auf der Seite (--inputs-drop). Markup und Stile von index.html stehen dazu ohne Skripte in einem unsichtbaren Rahmen
// (die App liest und schreibt dort keinen Speicher), 1700 px breit, mit Breitbild; den Zoom setzt setZoomStyle wie in
// der App.
export async function wideHeightChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position: absolute; left: -10000px; top: 0; width: 1700px; height: 900px; border: 0;';
  try {
    const html = await (await fetch('index.html', { cache: 'no-store' })).text();
    // ohne <script> und Modul-Vorladen (srcdoc löst Adressen wie tests.html auf, liegt im selben Ordner)
    frame.srcdoc = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<link rel="modulepreload"[^>]*>/gi, '');
    await new Promise((resolve) => { frame.onload = resolve; document.body.append(frame); });
    const doc = frame.contentDocument;
    const root = doc.documentElement;
    root.classList.add('wide');
    const maxHeight = (selector) => getComputedStyle(doc.querySelector(selector)).maxHeight;
    const sketch = {};
    for (const [label, zoom, drop] of [['90 %', 0.9, ''], ['100 %', 1, ''], ['110 %', 1.1, ''], ['100 %, oben auf der Seite (--inputs-drop 30 px)', 1, '30px']]) {
      setZoomStyle(root, zoom);
      if (drop) root.style.setProperty('--inputs-drop', drop);
      else root.style.removeProperty('--inputs-drop');
      const fig = maxHeight('.wide-figures');
      const inputs = maxHeight('.inputs');
      sketch[label] = parseFloat(fig);
      add(fig === inputs && fig !== 'none', `${label}: Skizzen-Spalte ${fig}, Eingabe ${inputs}`);
    }
    add(sketch['90 %'] > sketch['100 %'] && sketch['100 %'] > sketch['110 %'] && sketch['100 %'] - sketch['100 %, oben auf der Seite (--inputs-drop 30 px)'] === 30,
      'Höhe in Pixeln der Seite folgt dem Zoom (bei A− höher, bei A+ niedriger) und ist oben auf der Seite kürzer');
  } catch (error) {
    add(false, `Rahmen mit index.html: ${error && error.message ? error.message : error}`);
  } finally {
    frame.remove();
  }
  return checks;
}

// Schwebende Skizze (#figurePeek) und Urteil von „Eigene Lösung prüfen“, nur im Browser (Prüfrunde 12.12.):
// AU-2 – die Kopie der Skizze bekommt im dunklen Schema dieselben Zeichenfarben wie die Skizze in der Karte;
// G-T6 – ihre Überschrift steht auf Englisch als „Sketch“; AU-4 – „✓ stimmt“ und „≈ knapp“ erreichen auf dem
// grauen Grund der Box im hellen und dunklen Schema mindestens 4.5 : 1 (WCAG AA). Markup und Stile von index.html
// ohne Skripte in einem unsichtbaren Rahmen wie bei wideHeightChecks.
export async function peekStyleChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position: absolute; left: -10000px; top: 0; width: 1280px; height: 900px; border: 0;';
  const rgb = (text) => (text.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  const lum = (c) => { const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  try {
    const html = await (await fetch('index.html', { cache: 'no-store' })).text();
    frame.srcdoc = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<link rel="modulepreload"[^>]*>/gi, '');
    await new Promise((resolve) => { frame.onload = resolve; document.body.append(frame); });
    const doc = frame.contentDocument;
    const root = doc.documentElement;
    const view = frame.contentWindow;
    const drawing = '<svg viewBox="0 0 100 40"><line class="t-line" x1="0" y1="20" x2="100" y2="20" stroke="#1f2933"/><text class="t-text" x="5" y="15" fill="#1f2933" stroke="#ffffff">A</text><path class="t-load" d="M50 0V20" stroke="#d0312d"/></svg>';
    const box = doc.createElement('div');
    box.className = 'figure-box';
    box.innerHTML = drawing;
    doc.body.append(box);
    const peek = doc.getElementById('figurePeek');
    peek.innerHTML = drawing;
    peek.hidden = false;
    const paint = (scope) => ['.t-line', '.t-text', '.t-load'].map((s) => { const st = view.getComputedStyle(scope.querySelector(s)); return `${st.stroke}/${st.fill}`; }).join(' ');
    root.setAttribute('data-theme', 'dark');
    const darkCard = paint(box);
    const darkPeek = paint(peek);
    add(darkPeek === darkCard, `Dunkel: schwebende Skizze wie die Skizze in der Karte (${darkPeek}${darkPeek === darkCard ? '' : ` statt ${darkCard}`})`);
    root.removeAttribute('data-theme');
    const light = paint(peek);
    add(light !== darkPeek, `Hell bleibt hell (${light})`);
    const head = () => view.getComputedStyle(peek, '::before').content;
    root.lang = 'de';
    const de = head();
    root.lang = 'en';
    const en = head();
    add(de === '"Skizze"' && en === '"Sketch"', `Überschrift Deutsch ${de}, Englisch ${en}`);
    root.lang = 'de';
    const check = doc.createElement('div');
    check.className = 'self-check';
    check.innerHTML = '<span class="self-check-verdict good">✓ stimmt</span><span class="self-check-verdict near">≈ knapp</span><span class="self-check-verdict bad">✕ daneben</span>';
    doc.body.append(check);
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') root.setAttribute('data-theme', 'dark');
      else root.removeAttribute('data-theme');
      const ground = rgb(view.getComputedStyle(check).backgroundColor);
      for (const kind of ['good', 'near', 'bad']) {
        const value = ratio(rgb(view.getComputedStyle(check.querySelector(`.${kind}`)).color), ground);
        add(value >= 4.5, `${theme === 'dark' ? 'Dunkel' : 'Hell'}, Urteil „${kind}“: ${value.toFixed(2)} : 1 (verlangt 4.5)`);
      }
    }
    // G-U1: Formelzeichen im Nenner eines Bruchs fängt den Zeiger (KaTeX legt die leere Zeile des Zählers darüber)
    const katex = window.katexForTests || window.katex;
    if (katex) {
      const formula = doc.createElement('div');
      formula.style.cssText = 'position: fixed; left: 40px; top: 400px; z-index: 1000; font-size: 24px; background: #ffffff;';
      formula.innerHTML = katex.renderToString('\\frac{N_{pl}}{f_{y}}', { throwOnError: false });
      doc.body.append(formula);
      const den = [...formula.querySelectorAll('.mfrac .mord.mathnormal')].find((e) => e.textContent === 'f').parentElement;
      den.classList.add('sym-tip');
      const r = den.getBoundingClientRect();
      const hits = [[0.5, 0.5], [0.3, 0.5], [0.7, 0.5], [0.5, 0.35], [0.5, 0.65]]
        .filter(([fx, fy]) => { const hit = doc.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy); return hit && hit.closest('.sym-tip') === den; }).length;
      add(hits === 5, `Bruch N_pl / f_y: f_y im Nenner an ${hits} von 5 Punkten treffbar (BeamSmith G-U1)`);
    } else add(false, 'KaTeX fehlt in tests.html');
    // G-U11: bis 980 px klebt die Sprungleiste oben; Fokus per Tab muss darunter frei bleiben (scroll-margin-top
    // jedes Bedienelements mindestens so gross wie die Leiste)
    frame.style.width = '768px';
    await new Promise((resolve) => setTimeout(resolve, 50));
    const bar = doc.querySelector('.jump-bar');
    const barHeight = bar ? bar.getBoundingClientRect().height : 0;
    const controls = [...doc.querySelectorAll('.inputs button, .inputs input, .inputs select, .results summary, .figure-box [tabindex]')].slice(0, 40);
    const short = controls.filter((element) => parseFloat(view.getComputedStyle(element).scrollMarginTop) < barHeight);
    add(barHeight > 0 && controls.length >= 10 && !short.length, `768 px: Sprungleiste ${Math.round(barHeight)} px hoch, ${controls.length - short.length} von ${controls.length} Bedienelementen halten beim Fokus Abstand (scroll-margin-top) – BeamSmith G-U11`);
  } catch (error) {
    add(false, `Rahmen mit index.html: ${error && error.message ? error.message : error}`);
  } finally {
    frame.remove();
  }
  return checks;
}

// Markierung der gewählten Beschriftung, nur im Browser (Abnahme AZ-5): In den Stilen „Leuchten“ und „Farbe“ erreicht
// die Schrift der Auswahl auf ihrem Grund mindestens 4.5 : 1, im hellen und dunklen Schema (vorher Leuchten dunkel 1.1
// bis 2.1 : 1, hell 3.7 bis 3.9 : 1, Farbe hell 3.6 : 1). Grund ist der Rand der Schrift (paint-order stroke: Textmarker
// beim Leuchten, sonst Papierfarbe). Beim Leuchten bekommt der Index (F₃) einen schmaleren Rand (höchstens 5 px), der breite
// schnitt das F zum Γ an. „Rahmen“ bleibt, wie er war. Markup und Stile von index.html ohne Skripte wie bei peekStyleChecks.
export async function highlightContrastChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position: absolute; left: -10000px; top: 0; width: 1280px; height: 900px; border: 0;';
  const rgb = (text) => (text.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  const lum = (c) => { const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  try {
    const html = await (await fetch('index.html', { cache: 'no-store' })).text();
    frame.srcdoc = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<link rel="modulepreload"[^>]*>/gi, '');
    await new Promise((resolve) => { frame.onload = resolve; document.body.append(frame); });
    const doc = frame.contentDocument;
    const view = frame.contentWindow;
    const root = doc.documentElement;
    const model = EXAMPLES.find((e) => e.id === 'uebung1').model;
    const result = solve(model);
    const box = doc.getElementById('figure');
    box.innerHTML = renderFigure(result, result.resolved || resolveModel(model), { width: 1000 }).svg;
    const svg = box.querySelector('svg');
    const refs = ['L:2', 'L:4', 'S:0'];
    const labels = () => [...svg.querySelectorAll(refs.map((ref) => `.lbl[data-ref="${ref}"] text`).join(', '))];
    const paint = () => labels().map((text) => {
      const st = view.getComputedStyle(text);
      const sub = text.querySelector('tspan[font-size]');
      return { text: text.textContent, fill: st.fill, stroke: st.stroke, width: parseFloat(st.strokeWidth), sub: sub ? parseFloat(view.getComputedStyle(sub).strokeWidth) : null };
    });
    const plain = {};
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') root.setAttribute('data-theme', 'dark');
      else root.removeAttribute('data-theme');
      box.removeAttribute('data-hl');
      plain[theme] = paint();
      svg.classList.add('has-sel');
      for (const ref of refs) svg.querySelectorAll(`[data-ref="${ref}"]`).forEach((el) => el.classList.add('hl-sel'));
      const card = rgb(view.getComputedStyle(box.closest('.card') || doc.body).backgroundColor);
      for (const style of ['glow', 'color', 'frame']) {
        box.setAttribute('data-hl', style);
        const now = paint();
        if (style === 'frame') {
          add(JSON.stringify(now) === JSON.stringify(plain[theme]), `${theme === 'dark' ? 'Dunkel' : 'Hell'}, Rahmen: Beschriftungen wie ohne Auswahl`);
          continue;
        }
        for (const p of now) {
          const ground = p.stroke !== 'none' && p.width >= 2 ? rgb(p.stroke) : card;
          const r = ratio(rgb(p.fill), ground);
          const subOk = style !== 'glow' || p.sub === null || p.sub <= 5;
          add(r >= 4.5 && subOk, `${theme === 'dark' ? 'Dunkel' : 'Hell'}, ${style === 'glow' ? 'Leuchten' : 'Farbe'}: „${p.text}“ ${p.fill} auf ${p.stroke} (Rand ${p.width} px) ${r.toFixed(2)} : 1${p.sub === null ? '' : `, Index mit Rand ${p.sub} px`}`);
        }
      }
      for (const ref of refs) svg.querySelectorAll(`[data-ref="${ref}"]`).forEach((el) => el.classList.remove('hl-sel'));
      svg.classList.remove('has-sel');
    }
  } catch (error) {
    add(false, `Rahmen mit index.html: ${error && error.message ? error.message : error}`);
  } finally {
    frame.remove();
  }
  return checks;
}

// Die ganze App in einem unsichtbaren Rahmen, nur im Browser: index.html mit ihren Skripten, aber mit eigenem
// Speicher nur im Rahmen (localStorage und sessionStorage im Arbeitsspeicher, Adresszeile ohne Wirkung). Der Test liest
// und schreibt so weder gespeicherte Arbeit noch Einstellungen, und andere offene Tabs der App merken nichts davon.
async function appFrame({ width = 375, height = 900, prefs = {} } = {}) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position: absolute; left: -10000px; top: 0; width: ${width}px; height: ${height}px; border: 0;`;
  const html = await (await fetch('index.html', { cache: 'no-store' })).text();
  const shim = '<script>(() => {'
    + 'const store = (init) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null), '
    + 'setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: (k) => { m.delete(String(k)); }, clear: () => m.clear(), '
    + 'key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };'
    + `Object.defineProperty(window, 'localStorage', { value: store(${JSON.stringify(prefs)}), configurable: true });`
    + "Object.defineProperty(window, 'sessionStorage', { value: store({}), configurable: true });"
    + 'history.replaceState = () => {}; history.pushState = () => {};'
    + '})();</script>';
  frame.srcdoc = html.replace('<script>', `${shim}<script>`);
  await new Promise((resolve) => { frame.onload = resolve; document.body.append(frame); });
  const win = frame.contentWindow;
  const doc = frame.contentDocument;
  const frames = (n = 2) => new Promise((resolve) => { const step = (k) => (k ? win.requestAnimationFrame(() => step(k - 1)) : resolve()); step(n); });
  for (let i = 0; i < 100 && !doc.querySelector('#figure svg'); i++) await new Promise((resolve) => { setTimeout(resolve, 50); });
  return { frame, win, doc, frames };
}

// Komma mit drei Ziffern in der ganzen App, nur im Browser (RE-5): Auf Deutsch getippt ist „1,500“ 1.5 kN und bleibt
// es nach dem Wechsel auf Englisch (Neuladen aus dem Speicher); auf Englisch getippt ist es 1500 kN und bleibt es nach
// dem Wechsel zurück. Gespeichert (und damit auch im Link und in der Datei) steht die Zahl, nicht der Text; die Skizze
// zeigt den gelesenen Wert. Jeder Rahmen ist ein Neustart mit dem Speicher des vorigen.
export async function commaInputChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const KEY = 'staticulator-web-model-v1'; // STORAGE_KEY in js/app.js
  const FIELD = '#loadTable input[data-field="value"]';
  // App in einer Sprache mit dem Stand stored öffnen; typed eintippen (null: nur öffnen). Liefert Feldtext beim Start,
  // gespeicherten Wert der ersten Last, Beschriftung in der Skizze und den neuen Stand
  const visit = async (lang, stored, typed) => {
    const app = await appFrame({ width: 1280, prefs: { 'baustatik-web-lang': lang, ...(stored ? { [KEY]: stored } : {}) } });
    try {
      const { win, doc, frames } = app;
      const valueOf = () => { const raw = win.localStorage.getItem(KEY); return raw ? JSON.parse(raw).model.loads[0].value : undefined; };
      const opened = doc.querySelector(FIELD).value;
      const before = valueOf();
      if (typed !== null) {
        const field = doc.querySelector(FIELD);
        field.focus();
        field.value = typed;
        field.dispatchEvent(new win.Event('input', { bubbles: true }));
        field.dispatchEvent(new win.Event('change', { bubbles: true }));
        field.blur();
      }
      // bis die App gespeichert hat (nach dem Tippen: den neuen Wert), höchstens rund 2 s
      for (let i = 0; i < 60 && (valueOf() === undefined || (typed !== null && valueOf() === before)); i++) await frames(2);
      return { opened, value: valueOf(), figure: doc.getElementById('figure').textContent, stored: win.localStorage.getItem(KEY) };
    } finally {
      app.frame.remove();
    }
  };
  try {
    const de = await visit('de', null, '1,500');
    const en = await visit('en', de.stored, null);
    add(de.value === 1.5 && de.figure.includes('1.50 kN') && en.value === 1.5 && en.opened === '1.5' && en.figure.includes('1.50 kN'),
      `Deutsch „1,500“ → ${de.value} kN; nach dem Wechsel auf Englisch ${en.value} kN, im Feld „${en.opened}“`);
    const typed = await visit('en', de.stored, '1,500');
    const back = await visit('de', typed.stored, null);
    add(typed.value === 1500 && typed.figure.includes('1500.00 kN') && back.value === 1500 && back.opened === '1500',
      `Englisch „1,500“ → ${typed.value} kN, in der Skizze ${typed.figure.includes('1500.00 kN') ? '„1500.00 kN“' : 'nicht zu sehen'}; nach dem Wechsel auf Deutsch ${back.value} kN, im Feld „${back.opened}“`);
  } catch (error) {
    add(false, `App im Rahmen: ${error && error.message ? error.message : error}`);
  }
  return checks;
}

// Hebelarm der gewählten Last am Handy, nur im Browser (Abnahme AZ-2): Die Plaketten „a = …“, „M = …“ und
// „Hebelarm 0: …“ decken keine Masszahl und keine voll sichtbare Beschriftung zu (bei 375 px stand „M = 50.00 · 2.50
// = 125.00 kNm“ auf dem blauen Mass „2.50“, „Hebelarm 0“ auf „F4 = 20.00 kN“). Die App läuft dazu in einem Rahmen
// von 375 px (appFrame), die Last wird wie mit der Tastatur gewählt (Tab in der Skizze).
export async function leverBadgeChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  let app = null;
  // Abnahme BU-4: Schrift der Plaketten am Handy wie die übrige Beschriftung (≥ 11 px auf dem Schirm), auch bei 320 px
  for (const width of [375, 320]) try {
    app = await appFrame({ width, prefs: { 'baustatik-web-lang': 'de', 'baustatik-web-theme': 'light', 'baustatik-web-zoom': '1' } });
    const { win, doc, frames } = app;
    for (const [id, refs] of width === 375 ? [['uebung1', ['L:2', 'L:3', 'L:4']], ['uebung4', ['L:2', 'L:3']]] : [['uebung1', ['L:3']]]) {
      const select = doc.getElementById('exampleSelect');
      select.value = id;
      select.dispatchEvent(new win.Event('change', { bubbles: true }));
      await frames(3);
      for (const ref of refs) {
        const figure = doc.getElementById('figure');
        figure.focus({ preventScroll: true });
        // Tab wählt in der Skizze nacheinander Lager, Lasten, Achspunkte
        for (let i = 0; i < 30 && !figure.querySelector(`.hl-sel[data-ref="${ref}"]`); i++) {
          figure.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
          await frames(2);
        }
        const svg = figure.querySelector('svg');
        const pills = [...svg.querySelectorAll('.lever-layer .lv-pill')];
        if (!figure.querySelector(`.hl-sel[data-ref="${ref}"]`) || !pills.length) {
          add(false, `${id} ${ref}: Last nicht gewählt oder kein Hebelarm`);
          continue;
        }
        const hits = [];
        for (const text of svg.querySelectorAll('text')) {
          if (text.closest('.lever-layer')) continue;
          const owner = text.closest('[data-ref]');
          // abgeblendet (Rest abblenden): Beschriftung eines anderen Elements
          if (owner && !owner.classList.contains('hl-sel')) continue;
          const t = text.getBBox();
          for (const pill of pills) {
            const p = pill.querySelector('rect').getBBox();
            const w = Math.min(p.x + p.width, t.x + t.width) - Math.max(p.x, t.x);
            const h = Math.min(p.y + p.height, t.y + t.height) - Math.max(p.y, t.y);
            if (w > 0.5 && h > 0.5) hits.push(`„${pill.textContent}“ auf „${text.textContent}“ (${w.toFixed(0)} × ${h.toFixed(0)})`);
          }
        }
        const shown = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
        const small = pills.map((pill) => parseFloat(win.getComputedStyle(pill.querySelector('text')).fontSize) * shown).filter((px) => px < 11);
        add(!small.length, `${id}, ${ref} gewählt, ${width} px: Schrift der Plaketten auf dem Schirm ${small.length ? `zu klein (${small.map((px) => px.toFixed(1)).join(', ')} px)` : 'mindestens 11 px'}`);
        add(!hits.length, `${id}, ${ref} gewählt, ${width} px: ${pills.map((p) => `„${p.textContent}“`).join(', ')} ${hits.length ? `überdecken ${hits.join('; ')}` : 'frei von Masszahlen und sichtbaren Beschriftungen'}`);
      }
    }
  } catch (error) {
    add(false, `App im Rahmen: ${error && error.message ? error.message : error}`);
  } finally {
    if (app) app.frame.remove();
    app = null;
  }
  // Abnahme BN-2/BN-4: «Hebelarm 0: …» ist am Handy breiter als die Skizze (umbrechen statt hinausragen); bei la3a2 mit
  // 768 px und Schrift 150 % lag «M = …» über der Drehpunkt-Zeile, weil einzeilig keine freie Lage bestand
  for (const [width, zoom, id, ref, want] of [[320, '1', 'ss24a2', 'L:3', 'Hebelarm 0'], [375, '1', 'ss24a2', 'L:3', 'Hebelarm 0'], [320, '1.5', 'ss24a2', 'L:3', 'Hebelarm 0'], [768, '1.5', 'la3a2', 'L:0', 'M =']]) try {
    app = await appFrame({ width, height: 1024, prefs: { 'baustatik-web-lang': 'de', 'baustatik-web-theme': 'light', 'baustatik-web-zoom': zoom } });
    const { win, doc, frames } = app;
    const select = doc.getElementById('exampleSelect');
    select.value = id;
    select.dispatchEvent(new win.Event('change', { bubbles: true }));
    await frames(3);
    const figure = doc.getElementById('figure');
    figure.focus({ preventScroll: true });
    for (let i = 0; i < 40 && !figure.querySelector(`.hl-sel[data-ref="${ref}"]`); i++) {
      figure.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
      await frames(2);
    }
    const svg = figure.querySelector('svg');
    const pills = [...svg.querySelectorAll('.lever-layer .lv-pill')];
    const label = `${id}, ${ref} gewählt, ${width} px, Schrift ${Math.round(zoom * 100)} %`;
    if (!pills.some((pill) => pill.textContent.startsWith(want))) {
      add(false, `${label}: keine Plakette «${want} …»`);
      continue;
    }
    const vb = svg.viewBox.baseVal;
    const out = pills.filter((pill) => { const b = pill.querySelector('rect').getBBox(); return b.x < vb.x - 0.5 || b.x + b.width > vb.x + vb.width + 0.5 || b.y < vb.y - 0.5 || b.y + b.height > vb.y + vb.height + 0.5; });
    const shown = svg.getBoundingClientRect().width / vb.width;
    const small = pills.flatMap((pill) => [...pill.querySelectorAll('text')]).map((t) => parseFloat(win.getComputedStyle(t).fontSize) * shown).filter((px) => px < 11);
    // sichtbar bleibende Texte (Drehpunkt-Zeile, Masszahlen, Auswahl): keine Überdeckung über den Rand von 3 hinaus,
    // den die App für ein knappes Anliegen zulässt
    const hits = [];
    for (const text of svg.querySelectorAll('text')) {
      if (text.closest('.lever-layer')) continue;
      const owner = text.closest('[data-ref]');
      if (owner && !owner.classList.contains('hl-sel')) continue;
      const t = text.getBBox();
      for (const pill of pills) {
        const b = pill.querySelector('rect').getBBox();
        const w = Math.min(b.x + b.width, t.x + t.width) - Math.max(b.x, t.x);
        const h = Math.min(b.y + b.height, t.y + t.height) - Math.max(b.y, t.y);
        if (w > 3 && h > 3) hits.push(`«${text.textContent}» (${w.toFixed(0)} × ${h.toFixed(0)})`);
      }
    }
    add(!out.length && !small.length && !hits.length, `${label}: Plaketten ganz im Bild${out.length ? ` – ragt hinaus: ${out.map((p) => `«${p.textContent}»`).join(', ')}` : ''}, Schrift ≥ 11 px${small.length ? ` – ${small.map((px) => px.toFixed(1)).join(', ')} px` : ''}, frei von sichtbaren Texten${hits.length ? ` – überdeckt ${hits.join('; ')}` : ''}`);
  } catch (error) {
    add(false, `App im Rahmen: ${error && error.message ? error.message : error}`);
  } finally {
    if (app) app.frame.remove();
    app = null;
  }
  return checks;
}

// Beispielauswahl in zwei Gruppen (Prüfrunde 2, X-20): jedes Beispiel in genau einer bekannten Gruppe
export function exampleGroupChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const ids = EXAMPLE_GROUPS.map((g) => g.id);
  add(same(ids, ['uebungen', 'lernaufgaben', 'pruefungen', 'trapez']) && EXAMPLE_GROUPS.every((g) => typeof g.label === 'string' && g.label), `Gruppen ${ids.join(', ')} mit Namen`);
  const stray = EXAMPLES.filter((e) => !ids.includes(e.group)).map((e) => e.id);
  add(!stray.length, stray.length ? `ohne Gruppe: ${stray.join(', ')}` : 'Jedes Beispiel hat eine Gruppe');
  for (const g of EXAMPLE_GROUPS) {
    const n = EXAMPLES.filter((e) => e.group === g.id).length;
    add(n > 0, `Gruppe ${g.id}: ${n} Beispiele`);
  }
  const groupOf = (id) => EXAMPLES.find((e) => e.id === id).group;
  add(groupOf('uebung1') === 'uebungen' && groupOf('la2a4') === 'lernaufgaben' && groupOf('ss23a2') === 'pruefungen' && groupOf('dreieck') === 'trapez' && groupOf('trapez3') === 'trapez',
    'Übung 1, Lernaufgabe 2/4, Semesterprüfung 2023/2 und die Dreieckslast je in ihrer Gruppe');
  // Reihenfolge der Liste: Gruppen hintereinander, innerhalb einer Gruppe wie in EXAMPLES
  const order = EXAMPLE_GROUPS.flatMap((g) => EXAMPLES.filter((e) => e.group === g.id).map((e) => e.id));
  add(order.length === EXAMPLES.length && order[0] === 'uebung1' && order[order.length - 1] === 'trapez3', `Liste mit ${order.length} Beispielen, von uebung1 bis trapez3`);
  return checks;
}

export function uiFileChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });

  let parsed = null;
  try { parsed = parseFileText('﻿  \n{"app":"StatiCulator Web","v":1}'); } catch (error) { parsed = null; }
  add(parsed && parsed.app === 'StatiCulator Web', 'Datei mit Byte-Order-Mark und Leerraum vorne wird gelesen');

  add(!looksLikeModel({}) && !looksLikeModel([]) && !looksLikeModel({ v: 1 }) && !looksLikeModel(null) && !looksLikeModel('x'),
    'Kein System: {}, [], {"v":1}, null und Text werden abgelehnt');
  add(looksLikeModel(emptyModel()) && EXAMPLES.every((e) => looksLikeModel(e.model)), 'Neu und alle Beispiele gelten als System');

  // eigene Dateien sind keine BeamSmith-Dateien
  add(EXAMPLES.every((e) => beamSmithFile({ app: 'StatiCulator Web', v: 1, model: e.model }) === null), 'StatiCulator-Dateien: nicht als BeamSmith erkannt');

  // BeamSmith Web: .json mit { app: 'BeamSmith Web', v: 1, model, decimals, design }
  const bsFile = (supports, beam = {}) => ({
    app: 'BeamSmith Web', v: 1, model: { title: 'Aus BeamSmith', axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], beam, supports, loads: [{ kind: 'F', dir: 'down', value: 10, x: 3, z: null, name: '' }], pivot: 'B' }, decimals: 2, design: true,
  });
  const two = beamSmithFile(bsFile([{ name: 'A', type: 'fest', x: 0 }, { name: 'B', type: 'rolle', x: 6 }], { selfWeight: true, g: 0.3, profile: 'IPE 200' }));
  add(two && two.model && two.model.supports.length === 2 && two.model.loads.length === 1 && two.model.title === 'Aus BeamSmith', 'BeamSmith-Datei mit zwei Lagern wird übernommen');
  add(two && two.notes.join(',') === 'Eigengewicht g,Profil IPE 200', 'BeamSmith-Datei: Eigengewicht und Profil als Hinweis (nicht übernommen)');
  const three = beamSmithFile(bsFile([{ type: 'fest', x: 0 }, { type: 'rolle', x: 3 }, { type: 'rolle', x: 6 }]));
  add(three && !three.model && /3 Lagern.*BeamSmith Web öffnen/.test(three.message), 'BeamSmith-Datei mit drei Lagern: Meldung statt Unsinn');
  const clamped = beamSmithFile(bsFile([{ type: 'einspannung', x: 0 }, { type: 'rolle', x: 6 }]));
  add(clamped && !clamped.model && /Einspannung/.test(clamped.message), 'BeamSmith-Datei mit Einspannung: Meldung statt Unsinn');
  add(beamSmithFile({ app: 'BeamSmith Web', v: 1 }) === null && beamSmithFile({ app: 'BeamSmith Web', v: 1, model: [] }) === null, 'BeamSmith-Datei ohne Modell: nicht als BeamSmith erkannt');
  // fremdes Format (Feld „format“, z. B. das ältere BeamSmith-Format .bmxj, auch mit dem Modell unter web.model): abgelehnt
  const oldFile = { format: 'BeamSmithXojo', version: 1, length: 6, supports: [{ kind: 1, position: 0 }, { kind: 2, position: 6 }], loads: [], web: { app: 'BeamSmith Web', v: 1, model: bsFile([{ type: 'fest', x: 0 }, { type: 'rolle', x: 6 }]).model } };
  add(isForeignFormat(oldFile) && beamSmithFile(oldFile) === null, 'Datei in fremdem Format (z. B. .bmxj): abgelehnt statt Unsinn, nicht als BeamSmith-Datei übernommen');
  add(!isForeignFormat(bsFile([{ type: 'fest', x: 0 }, { type: 'rolle', x: 6 }])) && EXAMPLES.every((e) => !isForeignFormat({ app: 'StatiCulator Web', v: 1, model: e.model }) && !isForeignFormat(e.model)) && !isForeignFormat(null) && !isForeignFormat([]),
    'Eigene Dateien, BeamSmith-Dateien und Beispiele gelten nicht als fremdes Format');
  // eigene JSON-Datei: was beim Übernehmen wegfällt, steht in der Meldung (app.js sanitizeModel zählt es)
  const lost = droppedText({ supports: 1, values: 2, dirs: 1 });
  add(droppedText({}) === '' && droppedText(null) === '' && lost === '1 Lager, 2 Werte (keine Zahlen), 1 unbekannte Richtung (↓ angenommen)',
    `Datei gekürzt: „Nicht übernommen: ${lost}“`);
  add(droppedText({ loads: 3, points: 1, types: 2 }) === '3 Lasten, 1 Achspunkt, 2 unbekannte Lagerarten (Festlager angenommen)', 'Einzahl und Mehrzahl je Art');
  return checks;
}

// Foto-Import (js/photo-task.js): Antwort des Foto-Workers ohne Netz ins System übernehmen und nachrechnen
export function photoTaskChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const close = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-6;
  add(isPhotoTask({ axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }] }) && !isPhotoTask({ axis: [{ x: 0, z: 0 }] }) && !isPhotoTask({}) && !isPhotoTask(null),
    'Trägeraufgabe nur mit einer Achse aus mindestens zwei Punkten');
  // Kragarmträger mit Gleich- und Horizontallast, wie ihn der Worker liefert (worker/src/prompt.js, TASK_SCHEMA)
  const answer = {
    erkannt: true, title: '  Aufgabe 1 – Kragarm  ',
    axis: [{ x: 0, z: 0 }, { x: 8, z: 0 }],
    supports: [{ type: 'fest', x: 0, z: null }, { type: 'rolle', x: 6, z: null }],
    loads: [{ kind: 'q', name: 'q', dir: 'down', value: 5, value2: null, x1: 0, x2: 8 }, { kind: 'F', name: 'H', dir: 'left', value: 3, x: 8, z: null }],
    hinweise: [],
  };
  const { model, lost } = photoTaskModel(answer);
  add(model.title === 'Aufgabe 1 – Kragarm' && model.pivot === 'B' && model.axis === answer.axis && model.supports === answer.supports && model.loads === answer.loads && !lost.length,
    'Titel getrimmt, Achse, Lager und Lasten unverändert, Drehpunkt B');
  add(photoTaskModel({ ...answer, title: '' }).model.title === 'Aufgabe aus Foto', 'Ohne Titel: „Aufgabe aus Foto“');
  const named = { ...model, supports: model.supports.map((s, i) => ({ ...s, name: 'AB'[i] })) };
  const result = solve(named);
  // ΣM um A: B · 6 = 40 · 4 → B = 26.67 kN, A = 40 − 26.67 = 13.33 kN, A_x = 3 kN (gegen die Horizontallast)
  const byName = (name) => (result.ok ? result.reactions.find((r) => r.name === name) : {}) || {};
  add(result.ok && close(byName('B').Rz, 80 / 3) && close(byName('A').Rz, 40 / 3) && close(Math.abs(byName('A').Rx), 3),
    `Nachgerechnet: A_z = 13.33 kN, B_z = 26.67 kN, |A_x| = 3 kN${result.ok ? '' : ` (${result.error})`}`);
  return checks;
}

// Erklärung beim Überfahren und Hebelarm-Plakette (Prüfrunde 12.12., R-A3): gegebene Lasten ohne Informationsverlust,
// „=“ nur, wenn die gezeigten Zahlen das gezeigte Ergebnis ergeben. Modell der Prüfung: F1 = 12.25 kN bei x = 2,
// q1 = 7.25 kN/m auf 0–4, Drehpunkt B bei x = 6
export function termSignChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  add(shownSign(29, '29.0') === '=' && shownSign(29.2, '29.0') === '≈' && shownSign(28, '29') === '≈' && shownSign(NaN, '1') === '≈', 'shownSign: „=“ nur, wenn es aufgeht');
  const q = { kind: 'q', q: 7.25, length: 4, force: 29, half: false };
  const F = { kind: 'v', force: 12.25 };
  const rows = [1, 0].map((d) => {
    const shown = fixed(q.force, d);
    return { d, q: shownSign(shownForce(q, d), shown), F: forceText(F, d), M: shownSign(Number(forceText(F, d)) * 4, fixed(49, d)) };
  });
  add(rows.every((r) => r.q === '=' && r.F === '12.25' && r.M === '='), `q1: 7.25 · 4 = 29 und F1 = 12.25 bleiben ungerundet, M = 12.25 · 4 = 49 geht auf (${JSON.stringify(rows)})`);
  add(shownSign(Number(fixed(12.25, 1)) * 4, fixed(49, 1)) === '≈', 'Gegenprobe: gerundet 12.3 · 4 ergäbe 49.2, nicht 49.0 → „≈“');
  return checks;
}

// Viele Lasten (Prüfrunde 12.12., Leistung): Die Platzsuche der Beschriftungen bleibt begrenzt. Mit 80 Lasten
// brauchte eine Skizze am Handy sonst 5 s, breit 10 s (jede gesuchte Stelle prüfte alle Formen, bis zu 18 Durchgänge).
// Grenze grosszügig, damit auch ein langsamer Rechner besteht; heute rund 0.1 s.
export function figureSpeedChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const loads = [];
  for (let i = 0; i < 80; i++) {
    if (i % 4 === 3) {
      const x1 = +((i * 0.37) % 17).toFixed(2);
      loads.push({ kind: 'q', dir: 'down', value: 2 + (i % 5), x1, x2: +(x1 + 1 + (i % 3) * 0.5).toFixed(2), name: '' });
    } else {
      loads.push({ kind: 'F', dir: i % 11 === 0 ? 'up' : 'down', value: 5 + (i % 7) * 3, x: +(0.1 + ((i * 0.097) % 19.8)).toFixed(2), z: null, name: '' });
    }
  }
  const model = { title: '80 Lasten', axis: [{ x: 0, z: 0 }, { x: 20, z: 0 }], supports: [{ name: 'A', type: 'fest', x: 1, z: null }, { name: 'B', type: 'rolle', x: 19, z: null }], loads, pivot: 'B' };
  const result = solve(model);
  const resolved = result.resolved || resolveModel(model);
  for (const [name, options] of [['Handy', { width: 440, textScale: 1.37 }], ['breit', { width: 1000 }]]) {
    const t0 = Date.now();
    const fig = renderFigure(result, resolved, options);
    const ms = Date.now() - t0;
    add(ms < 1500 && fig.svg.includes('<svg'), `80 Lasten, Skizze ${name}: in ${ms} ms gezeichnet (Grenze 1500 ms)`);
  }
  return checks;
}

// Skizze am Handy (Bild 440 breit, auf rund 320 px verkleinert gezeigt, Schriftfaktor 1.37): Beschriftungen
// von Lasten und Lagerkräften stehen frei und beim eigenen Pfeil (D1, D2, D3), keine Schrift unter 11 px (D5),
// die Schrift wächst mit dem Schrift-Zoom (D12).
export function figureLabelChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const PHONE = { width: 440, textScale: 1.37 };
  // (über den Modulnamen: Gegen einen älteren Stand von figure.js fällt die Prüfung durch, statt nicht zu laden)
  const { segmentHitsRect, TEXT_SCALE_MAX = 1.4 } = figureModule;
  const draw = (id, options = PHONE) => {
    const model = EXAMPLES.find((e) => e.id === id).model;
    const result = solve(model);
    return renderFigure(result, result.resolved || resolveModel(model), options);
  };
  const area = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  const list = (items) => (items.length ? ` – ${items.slice(0, 4).join('; ')}${items.length > 4 ? ` … (${items.length})` : ''}` : '');
  // Abstand einer Beschriftung zu ihrem Anker (Pfeil oder Lastblock), 0 = berührt oder überlappt in beiden Richtungen
  const gap = (l) => {
    const a = l.anchor;
    const box = { x1: a.x1 ?? a.x, x2: a.x2 ?? a.x, y1: a.ya ?? a.y1 ?? a.y, y2: a.yb ?? a.y2 ?? a.y };
    const dx = Math.max(0, box.x1 - l.rect.x2, l.rect.x1 - box.x2);
    const dy = Math.max(0, box.y1 - l.rect.y2, l.rect.y1 - box.y2);
    return Math.hypot(dx, dy);
  };
  const onShape = [];
  const noRoom = [];
  const astray = [];
  const small = [];
  let count = 0;
  let leads = 0;
  for (const e of EXAMPLES) {
    const fig = draw(e.id);
    if (!fig.labels || !fig.obstacles) noRoom.push(`${e.id}: renderFigure meldet die gesetzten Beschriftungen nicht (labels, obstacles)`);
    for (const l of fig.labels || []) {
      count += 1;
      if (l.lead) leads += 1;
      if (!l.fits) noRoom.push(`${e.id} ${l.text}`);
      // Kern der Beschriftung (ohne ihren Rand) gegen alle Formen, Linien und anderen Texte
      const core = { x1: l.rect.x1 + 1, y1: l.rect.y1 + 2, x2: l.rect.x2 - 1, y2: l.rect.y2 - 2 };
      const hit = fig.obstacles.boxes.some((b) => !(b.text && Math.abs(b.x1 - l.rect.x1) < 3.01 && Math.abs(b.y1 - l.rect.y1) < 2.01 && Math.abs(b.x2 - l.rect.x2) < 3.01) && area(core, b) > 1)
        || fig.obstacles.segments.some((g) => segmentHitsRect(g, core));
      if (hit) onShape.push(`${e.id} ${l.text}`);
      if (!l.lead && gap(l) > 20) astray.push(`${e.id} ${l.text} (${gap(l).toFixed(0)})`);
    }
    // (Schriftgrösse der Texte; tiefgestellte Indizes sind kleiner gesetzt)
    for (const m of fig.svg.matchAll(/<text[^>]*font-size="([\d.]+)"/g)) if (Number(m[1]) * 0.73 < 10.95) small.push(`${e.id} ${m[1]}`);
  }
  add(count > 60 && !noRoom.length, `Handy, alle Beispiele: ${count} Beschriftungen von Lasten und Lagerkräften haben Platz${list(noRoom)}`);
  add(!onShape.length, `Handy: keine steht auf Lager, Lastblock, Pfeil, Masskette oder anderer Schrift (D2)${list(onShape)}`);
  add(!astray.length && leads > 0, `Handy: jede steht bei ihrem Pfeil oder Block (höchstens 20 entfernt) oder hat einen Bezugsstrich dorthin (D1), ${leads} mit Bezugsstrich${list(astray)}`);
  // D3: B_z von Übung 1 stand zwischen Masskette und Gesamtmass
  const u1 = draw('uebung1');
  const bz = (u1.labels || []).find((l) => l.text.startsWith('B_z'));
  add(bz && bz.rect.y2 < u1.dimY - 14, `Übung 1 am Handy: B_z steht über der Masskette (Unterkante ${bz ? bz.rect.y2.toFixed(0) : '–'}, Masslinie ${u1.dimY.toFixed(0)}) (D3)`);
  add(!small.length, `Handy: keine Schrift in der Skizze unter 11 px (Faktor 0.73 der Anzeige) (D5)${list(small)}`);
  // D4: Massstab-Legende ganz im Bild
  const scaled = draw('uebung1', { ...PHONE, paper: { length: 0.01, force: 25 } });
  const legend = scaled.svg.match(/<text x="([\d.]+)"[^>]*class="scale-legend"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)</) || scaled.svg.match(/<text[^>]*class="scale-legend"[^>]*>/);
  const legendTag = legend ? legend[0] : '';
  const lx = Number((legendTag.match(/ x="([\d.]+)"/) || [])[1]);
  const lsize = Number((legendTag.match(/font-size="([\d.]+)"/) || [])[1]);
  const ltext = (scaled.svg.match(/class="scale-legend"[^>]*>([^<]*)</) || [])[1] || '';
  add(legend && lx + ltext.length * lsize * 0.56 <= 440 && lsize * 0.73 >= 10.95, `Handy mit Massstab: Legende „${ltext}“ ganz im Bild und mindestens 11 px gross (D4)`);
  // D12: Schrift wächst mit dem Schrift-Zoom über den Faktor 1.4 hinaus (bis TEXT_SCALE_MAX)
  const sizes = (fig) => [...fig.svg.matchAll(/<text[^>]*font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
  const zoomed = draw('uebung1', { width: 440, textScale: 1.7 });
  add(TEXT_SCALE_MAX >= 1.7 && Math.min(...sizes(zoomed)) >= 11 * 1.7 - 0.01, `Schrift-Zoom am Handy: Schriftfaktor bis ${TEXT_SCALE_MAX} (bisher 1.4), kleinste Schrift bei 1.7: ${Math.min(...sizes(zoomed)).toFixed(1)} (D12)`);
  // breite Bilder bleiben, wie sie waren: keine Bezugsstriche, kein höheres Bild
  const wide = EXAMPLES.filter((e) => draw(e.id, { width: 1000 }).svg.includes('lbl-lead')).map((e) => e.id);
  add(!wide.length, `Bild 1000 breit: kein Bezugsstrich nötig${list(wide)}`);
  return checks;
}

// Formeln (BeamSmith G-L2): tex() merkt sich die KaTeX-Ausgabe je Quelltext und Modus; ein anderes KaTeX-Objekt leert
// den Speicher. Mit einem Zähl-KaTeX statt des echten, das echte wird danach zurückgelegt.
export function texCacheChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const hadWindow = typeof globalThis.window !== 'undefined';
  const win = hadWindow ? globalThis.window : (globalThis.window = {});
  const before = win.katex;
  try {
    let calls = 0;
    const counting = { renderToString: (src) => { calls++; return `<span class="katex">${src}</span>`; } };
    win.katex = counting;
    const a = texOf('A_z = 108.65\\,\\text{kN}');
    const b = texOf('A_z = 108.65\\,\\text{kN}');
    add(a === b && calls === 1, `Gleiche Formel zweimal: ${calls}× gerechnet (soll 1×)`);
    texOf('A_z = 108.65\\,\\text{kN}', true);
    add(calls === 2, 'Abgesetzt (display) ist eine eigene Ausgabe');
    win.katex = { renderToString: (src) => { calls += 10; return src; } };
    texOf('A_z = 108.65\\,\\text{kN}');
    add(calls === 12, 'Anderes KaTeX-Objekt: neu gerechnet');
    // Abnahme BL-1: Formeln, die vier Runden (Lösungswege) lang nicht mehr vorkamen, fallen weg; was jede Runde
    // vorkommt, bleibt – der Speicher wächst beim Tippen nicht mehr
    calls = 0;
    win.katex = { renderToString: (src) => { calls++; return src; } };
    texCacheRound();
    let size = 0;
    for (let round = 0; round < 200; round++) {
      texOf('\\sum M_A = 0');
      texOf(`A_z = ${round}.25`);
      size = texCacheRound();
    }
    add(size <= 5, `200 Runden mit je einer neuen Zahl: ${size} Formeln behalten (höchstens 5)`);
    add(calls === 201, `Gleichbleibende Formel nur einmal gerechnet, jede neue einmal (${calls}× gerechnet, soll 201×)`);
    texOf('A_z = 0.25');
    add(calls === 202, 'Formel von vor 200 Runden ist nicht mehr gemerkt');
  } finally {
    if (hadWindow) win.katex = before;
    else delete globalThis.window;
  }
  return checks;
}

// Flächen (BeamSmith G-A6, G-A7): Stehen zwei Lager eng, steht jeder Lagername bei seiner eigenen Marke (vorher las
// man „B A“, weil „A“ rechts neben A schon beim Dreieck von B stand); kein Wert liegt auf einem anderen.
export function supportNameChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const model = (L, a, b, loads) => ({ title: 't', axis: [{ x: 0, z: 0 }, { x: L, z: 0 }], supports: [{ name: 'A', type: 'fest', x: a, z: null }, { name: 'B', type: 'rolle', x: b, z: null }], loads });
  const q = { kind: 'q', dir: 'down', value: 10, x1: 0, x2: 6, name: '' };
  const F = (dir, value, x) => ({ kind: 'F', dir, value, x, z: null, name: '' });
  const textsOf = (part) => [...part.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)].map((m) => {
    const g = (a) => (m[1].match(new RegExp(` ${a}="([^"]*)"`)) || [])[1];
    const size = Number(g('font-size'));
    const anchor = g('text-anchor') || 'start';
    const w = m[2].length * size * 0.58;
    const left = anchor === 'middle' ? Number(g('x')) - w / 2 : anchor === 'end' ? Number(g('x')) - w : Number(g('x'));
    return { s: m[2], cls: g('class') || '', bold: g('font-weight') === '700', left, right: left + w, top: Number(g('y')) - size * 0.75, bottom: Number(g('y')) + size * 0.15 };
  });
  const astray = [];
  const overlaps = [];
  let names = 0;
  const cases = [];
  for (const gap of [0.05, 0.1, 0.2, 0.3, 0.4]) cases.push([`A 3, B ${3 + gap}`, model(6, 3, 3 + gap, [q])], [`B 3, A ${3 + gap}`, model(6, 3 + gap, 3, [q])]);
  cases.push(['A 0, B 0.2', model(6, 0, 0.2, [q])], ['Kragarm, Lasten 3.6/3.7/3.8', model(4, 0.5, 1, [F('down', 10, 3.8), F('down', 5, 3.7), F('up', 4, 3.6), { ...q, x2: 4 }])]);
  // Abnahme BT-1: zwei Lager eng am Trägerende, grosse Werte („−4150.25“) – ganz im Bild
  const endLoads = [F('down', 10, 0), F('down', 20, 6), { ...q, value: 5 }];
  for (const gap of [0.05, 0.1, 0.2, 0.3]) cases.push([`Ende links, B bei ${gap}`, model(6, 0, gap, endLoads)], [`Ende rechts, A bei ${6 - gap}`, model(6, 6 - gap, 6, endLoads)]);
  cases.push(['8 m, A 0, B 0.3, q 10', model(8, 0, 0.3, [{ ...q, x2: 8 }])]);
  const outside = [];
  for (const e of EXAMPLES) cases.push([e.id, e.model]);
  for (const [title, m] of cases) {
    const r = solve(m);
    const f = r.ok ? internalForces(r) : null;
    if (!f || !f.ok) continue;
    for (const [width, k] of [[440, 1], [440, 1.37], [440, 1.7], [600, 1], [1000, 1]]) {
      const lay = computeLayout(r.resolved || resolveModel(m), width);
      const svgs = renderDiagrams(f, lay, r, 2, { textScale: k }).split('</svg>');
      for (const [kind, part] of [['V', svgs[0]], ['M', svgs[1]]]) {
        const texts = textsOf(part);
        const marks = r.reactions.map((s) => [s.name, lay.X(s.x)]);
        for (const t of texts.filter((x) => x.bold && !x.cls && marks.some(([n]) => n === x.s))) {
          names += 1;
          const c = (t.left + t.right) / 2;
          const nearest = marks.slice().sort((a, b) => Math.abs(a[1] - c) - Math.abs(b[1] - c))[0][0];
          if (nearest !== t.s) astray.push(`${title} ${kind} (Bild ${width}, Faktor ${k}): „${t.s}“ näher bei ${nearest}`);
        }
        const vals = texts.filter((x) => x.cls.startsWith('dg-val'));
        for (const m of part.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)) {
          const g = (a) => (m[1].match(new RegExp(` ${a}="([^"]*)"`)) || [])[1];
          if (!(g('class') || '').startsWith('dg-val')) continue;
          const w = diagramLabelWidth(m[2], Number(g('font-size')));
          const anchor = g('text-anchor') || 'start';
          const left = anchor === 'middle' ? Number(g('x')) - w / 2 : anchor === 'end' ? Number(g('x')) - w : Number(g('x'));
          if (left < -0.5 || left + w > lay.width + 0.5) outside.push(`${title} ${kind} (Bild ${width}, Faktor ${k}): „${m[2]}“ ${left < 0 ? `links ${(-left).toFixed(1)}` : `rechts ${(left + w - lay.width).toFixed(1)}`} über den Rand`);
        }
        for (let i = 0; i < vals.length; i++) for (let j = i + 1; j < vals.length; j++) {
          const [a, b] = [vals[i], vals[j]];
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push(`${title} ${kind} (Bild ${width}, Faktor ${k}): ${a.s} auf ${b.s}`);
        }
      }
    }
  }
  add(names > 400 && !astray.length, `Eng stehende Lager (5 bis 40 cm, A links oder rechts) und alle Beispiele: jeder der ${names} Lagernamen steht näher bei seiner eigenen Marke als bei der anderen (G-A6)${astray.length ? ` – ${astray.slice(0, 4).join('; ')} (${astray.length})` : ''}`);
  add(!overlaps.length, `Dieselben Flächen: kein Wert liegt auf einem anderen (G-A7)${overlaps.length ? ` – ${overlaps.slice(0, 4).join('; ')} (${overlaps.length})` : ''}`);
  add(!outside.length, `Dieselben Flächen und Lager eng am Trägerende: jeder Wert ganz im Bild (Abnahme BT-1)${outside.length ? ` – ${outside.slice(0, 4).join('; ')} (${outside.length})` : ''}`);
  return checks;
}

// Eingabetabellen (BeamSmith G-A8): Kein Zahlenfeld schneidet seinen Wert ab, auch am Handy mit Schrift-Zoom; wird die
// Tabelle zu breit, scrollt sie in ihrer Karte, die Seite bleibt in der Fensterbreite. Nur im Browser (Layout).
export async function tableFitChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position: absolute; left: -10000px; top: 0; width: 375px; height: 900px; border: 0;';
  const cell = (span, field, value, extra = '') => `<td><label class="cell"><span>${span}</span><input type="text" data-field="${field}" value="${value}" ${extra}></label></td>`;
  const rows = `<tbody>
    <tr data-index="0" class="is-q"><td class="label strong"><input type="text" class="name-input" placeholder="q1"></td><td class="dir"><select><option>↓</option></select></td>
      <td><div class="cell q-values"><span>kN/m</span><input type="text" data-field="value" value="37.5"><span class="q-to">→</span><input type="text" data-field="value2" value="12.25"></div></td>
      ${cell('von', 'x1', '14.25')}${cell('bis', 'x2', '16.75')}<td class="tools"><button type="button" class="icon">✕</button></td></tr>
    <tr data-index="1" class="is-f"><td class="label strong"><input type="text" class="name-input" placeholder="F1"></td><td class="dir"><select><option>↓</option></select></td>
      ${cell('kN', 'value', '123.5')}${cell('x', 'x', '14.25')}${cell('z', 'z', '', 'placeholder="–"')}<td class="tools"><button type="button" class="icon">✕</button></td></tr>
    <tr data-index="2" class="is-q"><td class="label strong"><input type="text" class="name-input" value="q2"></td><td class="dir"><select><option>↓</option></select></td>
      <td><div class="cell q-values"><span>kN/m</span><input type="text" data-field="value" value="1234.75"><span class="q-to">→</span><input type="text" data-field="value2" value="12345.25"></div></td>
      ${cell('von', 'x1', '123.45')}${cell('bis', 'x2', '1234.5')}<td class="tools"><button type="button" class="icon">✕</button></td></tr></tbody>`;
  // Zeile 2 mit sehr langen Werten: auch am Bildschirm (1280 px) breiter als die Karte – die Tabelle scrollt in ihr (Abnahme BT-3)
  const supportRow = `<tbody><tr data-index="0"><td class="label strong">A</td><td class="type"><select data-field="type"><option>Festlager</option><option>Loslager</option></select></td>
      ${cell('x', 'x', '14.25')}${cell('z', 'z', '', 'placeholder="–"')}<td class="pivot"><label class="pivot-pick"><input type="radio" name="pivotPick">Drehpunkt</label></td></tr></tbody>`;
  try {
    const html = await (await fetch('index.html', { cache: 'no-store' })).text();
    frame.srcdoc = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<link rel="modulepreload"[^>]*>/gi, '');
    await new Promise((resolve) => { frame.onload = resolve; document.body.append(frame); });
    const doc = frame.contentDocument;
    const table = doc.getElementById('loadTable');
    const supports = doc.getElementById('supportTable');
    if (!table || !supports) throw new Error('loadTable oder supportTable fehlt');
    table.innerHTML = rows;
    supports.innerHTML = supportRow;
    // „Eigene Lösung prüfen“ (shared/self-check.js, gleicher Aufbau) in derselben Spalte: Werte mit Vorzeichen (Abnahme BU-3)
    const own = doc.createElement('details');
    own.className = 'self-check';
    own.open = true;
    own.innerHTML = `<summary>Eigene Lösung prüfen</summary><div class="self-check-body"><div class="self-check-fields">${['A<sub>z</sub>', 'M<sub>max</sub>', 'M<sub>min</sub>'].map((name, k) => `<label class="self-check-row"><span class="self-check-name">${name} =</span><input type="text" data-field="sc${k}" value="${['108.65', '−134.62', '−1040.00'][k]}"><span class="self-check-unit">${k ? 'kNm' : 'kN'}</span><span class="self-check-verdict"></span></label>`).join('')}</div></div>`;
    table.closest('.card').append(own);
    for (const [width, zoom] of [[375, 1], [360, 1], [375, 1.2], [375, 1.5], [320, 1.5], [1280, 1]]) {
      frame.style.width = `${width}px`;
      setZoomStyle(doc.documentElement, zoom);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const cut = [...table.querySelectorAll('input[type="text"]'), ...own.querySelectorAll('input')].filter((i) => i.value && i.scrollWidth > i.clientWidth).map((i) => `${i.dataset.field}="${i.value}"`);
      // Auswahl (Lagerart): nie schmaler als ihr gewählter Text samt Innenabstand (Abnahme BU-3 Nebenfund)
      const pen = doc.createElement('canvas').getContext('2d');
      for (const s of supports.querySelectorAll('select')) {
        const cs = frame.contentWindow.getComputedStyle(s);
        pen.font = cs.font;
        const need = pen.measureText(s.options[s.selectedIndex].text).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
        if (s.clientWidth < need) cut.push(`Auswahl „${s.options[s.selectedIndex].text}“ ${s.clientWidth} statt ${Math.ceil(need)} px`);
      }
      const card = table.closest('.card').getBoundingClientRect();
      const tr = table.getBoundingClientRect();
      const pageWide = doc.documentElement.scrollWidth > frame.contentWindow.innerWidth + 1;
      add(!cut.length && tr.right <= card.right + 0.5 && !pageWide, `${width} px, Schrift ${Math.round(zoom * 100)} %: kein Wert abgeschnitten${cut.length ? ` – abgeschnitten: ${cut.join(', ')}` : ''}, Tabelle in der Karte${tr.right > card.right + 0.5 ? ` – ragt ${Math.round(tr.right - card.right)} px hinaus` : ''}, Seite nicht breiter als das Fenster${pageWide ? ' – doch' : ''}`);
    }
  } catch (error) {
    add(false, `Eingabetabellen: ${error && error.message}`);
  } finally {
    frame.remove();
  }
  return checks;
}

// Besucherstatistik (wie BeamSmith Web): nur auf der Website und nur mit Netz – offline stand sonst bei jedem Start
// ERR_INTERNET_DISCONNECTED in der Konsole. Geprüft am Text von index.html, nur im Browser.
export async function beaconChecks() {
  const checks = [];
  let html = '';
  try {
    html = await (await fetch('index.html', { cache: 'no-store' })).text();
  } catch (error) {
    checks.push({ ok: false, text: `index.html nicht lesbar: ${error && error.message}` });
    return checks;
  }
  const block = (html.match(/<script>\s*if \(([^)]*\))\s*\{[^<]*cloudflareinsights[^<]*<\/script>/) || [])[1] || '';
  checks.push({ ok: html.includes('static.cloudflareinsights.com/beacon.min.js'), text: 'Statistik ist eingebunden (Cloudflare Web Analytics)' });
  checks.push({ ok: block.includes("location.hostname === 'oroxzy.github.io'") && block.includes('navigator.onLine'), text: `Statistik nur auf der Website und nur mit Netz (Bedingung: ${block || 'nicht gefunden'})` });
  return checks;
}

// Erklärung eines Formelzeichens mit Schrift-Zoom (BeamSmith-Fund): place() rechnete die Fensterbreite als
// clientWidth · zoom, also den Zoom doppelt – am Handy mit 120–150 % Schrift reichte die Erklärung bis an den
// rechten Rand oder darüber. Echte term-tips.js in einem 375 px breiten iframe (eigene Modulinstanz), Zeichen
// links, in der Mitte und am rechten Rand angetippt. Nur im Browser (Layout).
export async function tipZoomChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position: absolute; left: -10000px; top: 0; width: 375px; height: 640px; border: 0;';
  const base = new URL('.', location.href).href;
  const note = (where, top) => `<section class="sol-step"><p class="sol-note" style="position:absolute;${where};top:${top}px;margin:0">M<sub>Rd</sub></p></section>`;
  frame.srcdoc = `<!DOCTYPE html><html lang="de" data-sol-mode="explain"><head><meta charset="utf-8"><base href="${base}"><link rel="stylesheet" href="shared/app.css"></head><body>
    ${note('left:4px', 60)}${note('left:45%', 160)}${note('right:4px', 260)}
    <script type="module">import { initTermTips } from './shared/term-tips.js'; initTermTips(); window.tipsReady = true;<\/script></body></html>`;
  try {
    await new Promise((resolve) => { frame.onload = resolve; document.body.append(frame); });
    const view = frame.contentWindow;
    const doc = frame.contentDocument;
    for (let i = 0; i < 50 && !view.tipsReady; i++) await new Promise((r) => setTimeout(r, 20));
    if (!view.tipsReady) throw new Error('term-tips.js nicht geladen');
    for (let i = 0; i < 50 && doc.querySelectorAll('.sym-tip').length < 3; i++) await new Promise((r) => setTimeout(r, 20));
    const marked = doc.querySelectorAll('.sym-tip').length;
    add(marked === 3, `Stufe „Erklärt“: M<sub>Rd</sub> links, in der Mitte und rechts als Formelzeichen markiert (${marked} von 3)`);
    for (const zoom of [1, 1.2, 1.5]) {
      setZoomStyle(doc.documentElement, zoom);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const vw = doc.documentElement.getBoundingClientRect().width;
      const bad = [];
      const where = ['links', 'Mitte', 'rechts'];
      for (const [k, target] of [...doc.querySelectorAll('.sym-tip')].entries()) {
        target.dispatchEvent(new view.MouseEvent('click', { bubbles: true }));
        const pop = doc.querySelector('.sym-tip-pop');
        if (!pop || pop.hidden) { bad.push(`${where[k]}: keine Erklärung`); continue; }
        const b = pop.getBoundingClientRect();
        if (b.left < 7 || b.right > vw - 7) bad.push(`${where[k]}: ${b.left.toFixed(0)}…${b.right.toFixed(0)} px von ${vw.toFixed(0)}`);
        target.dispatchEvent(new view.MouseEvent('click', { bubbles: true }));
      }
      add(!bad.length, `375 px, Schrift ${Math.round(zoom * 100)} %: Erklärung zu Zeichen links, Mitte und rechts ganz im Fenster, mindestens 7 px vom Rand${bad.length ? ` – ${bad.join('; ')}` : ''}`);
    }
  } catch (error) {
    add(false, `Erklärung mit Schrift-Zoom: ${error && error.message}`);
  } finally {
    frame.remove();
  }
  return checks;
}

// Schwebende Skizze (Abnahme BU-1, BU-2), nur im Browser: Die App läuft in einem Rahmen; die Skizze ist weggerollt,
// der Zeiger zeigt auf Glieder der Gleichungen knapp über, auf und unter der Fenstermitte. Das Fenster deckt das Glied
// nie zu (früher bei 1366 × 768 ganz), und auf breiten Fenstern ohne Breitbild ist seine Schrift mindestens 11 px
// (früher bei 1920 px in 760 px gepresst: 6.5 px).
export async function peekPlaceChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  // 1280 × 650 (Abnahme BN-1): niedriges Fenster, Glied oben, in der Mitte und unten – gezeigt nur mit lesbarer Schrift
  const near = [0.45, 0.52, 0.58];
  for (const [width, height, example, fracs] of [[1366, 768, 'ss24a3', near], [1920, 1080, 'uebung1', near], [1280, 650, 'uebung1', [0.2, 0.5, 0.8]]]) {
    let app = null;
    try {
      app = await appFrame({ width, height, prefs: { 'baustatik-web-lang': 'de', 'baustatik-web-theme': 'light', 'baustatik-web-zoom': '1', 'baustatik-web-solution-mode': 'exam', 'staticulator-wide': '0' } });
      const { win, doc, frames } = app;
      const select = doc.getElementById('exampleSelect');
      select.value = example;
      select.dispatchEvent(new win.Event('change', { bubbles: true }));
      await frames(3);
      const terms = [...doc.querySelectorAll('#solution [data-term]')];
      let shown = 0;
      const covered = [];
      let small = Infinity;
      for (const term of terms.filter((_, i) => i % Math.max(1, Math.floor(terms.length / 5)) === 0)) {
        for (const frac of fracs) {
          win.scrollBy(0, term.getBoundingClientRect().top - height * frac);
          await frames(2);
          const r = term.getBoundingClientRect();
          term.dispatchEvent(new win.PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', clientX: r.left + 4, clientY: r.top + r.height / 2 }));
          await frames(2);
          const peek = doc.getElementById('figurePeek');
          if (peek.hidden) continue;
          shown++;
          const p = peek.getBoundingClientRect();
          const t = term.getBoundingClientRect();
          const over = Math.min(p.bottom, t.bottom) - Math.max(p.top, t.top);
          if (over > 0.5 && Math.min(p.right, t.right) > Math.max(p.left, t.left)) covered.push(`„${term.textContent.trim().slice(0, 24)}“ ${over.toFixed(0)} px`);
          const svg = peek.querySelector('svg');
          const b = svg.getBoundingClientRect();
          const vb = svg.viewBox.baseVal;
          const k = Math.min(b.width / vb.width, b.height / vb.height);
          for (const text of svg.querySelectorAll('text')) {
            const tb = text.getBBox();
            // nur, was im gezeigten Ausschnitt liegt
            if (text.closest('.peek-faded') || !(tb.width > 0) || tb.x > vb.x + vb.width || tb.x + tb.width < vb.x || tb.y > vb.y + vb.height || tb.y + tb.height < vb.y) continue;
            small = Math.min(small, parseFloat(win.getComputedStyle(text).fontSize) * k);
          }
          term.dispatchEvent(new win.PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse' }));
        }
      }
      add(shown > 0 && !covered.length, `${width} × ${height}, ${example}: schwebende Skizze ${shown}-mal gezeigt, ${covered.length ? `deckt das Glied zu: ${covered.slice(0, 3).join('; ')}` : 'nie über dem Glied, auf das man zeigt'}`);
      add(small >= 10.95, `${width} × ${height} ohne Breitbild: kleinste Schrift im Fenster ${small.toFixed(1)} px (mindestens 11)`);
    } catch (error) {
      add(false, `App im Rahmen ${width} px: ${error && error.message ? error.message : error}`);
    } finally {
      if (app) app.frame.remove();
    }
  }
  return checks;
}
