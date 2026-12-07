// Tests: Bedienung des Lösungswegs (js/solution-ui.js) und die gemeinsame Infrastruktur der Skizzen
// (js/solution-sketch.js: Saum der Beschriftungen, Knopf „Skizze“, Knopf „gross zeigen“, Einheitenzeile).
// Ohne DOM (Node): die Hilfsfunktionen – Schlüssel der Schritte, was nach einem Neuaufbau umzuschalten ist, geänderte
// Ergebnisse, Urteile, Leiste der Abschnitte, Verknüpfung Rechnung ↔ Skizze, Grösse des grossen Bilds.
// Im Browser (tests.html) zusätzlich das Verhalten an kleinen Nachbauten (Fixtures): offene Schritte über einen
// Neuaufbau, Knopf „Skizze“ im zugeklappten Schritt, Leiste nur mit Titeln und nur für Stützmauer/Spundwand,
// Hervorheben in beide Richtungen, Dialog.
import { setLanguage, lang } from './i18n.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, clone } from './model.js';
import { computeEarthPressure } from './earth-pressure.js';
import { computeWall, wallEarthPressureOptions } from './retaining-wall.js';
import { renderSolution } from './solution.js';
import { partHead } from './solution-parts.js';
import {
  drawSketch, bindSketches, sketchButtonState, sketchButtonClick, sketchUnits, unitsLine, SKETCH_UNITS, SKETCH_WIDTH, SKETCH_FONT,
  setSketchOpen,
} from './solution-sketch.js';
import {
  stepKey, stepKeys, togglesNeeded, changedResults, verdictOf, partBarModel, showsPartBar, skIds, skMatch, linkTargets,
  zoomSize, cloneIds, beforeRender, afterRender, forgetSteps, buildPartBar, initSketchLink, initSketchZoom,
  visibleShare, peekSide, PEEK_SHARE, formulaBelow, formulaMore, fitFormulas,
} from './solution-ui.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function wallSolution(style = 'simple') {
  const model = sanitizeModel(clone(EXAMPLES.find((e) => e.id === 'stuetzmauer').model));
  const ep = computeEarthPressure(model, wallEarthPressureOptions(model));
  const wall = computeWall(model, ep);
  return { model, ep, wall, html: String(renderSolution(model, ep, { wall }, { mode: 'explain', decimals: 2, sketch: { style } })) };
}

function pureGroups() {
  const groups = [];

  // ---- Schlüssel und offene Schritte
  const memory = new Map([['t:B', true], ['t:C', false]]);
  groups.push({
    title: 'Lösungsweg-Bedienung: offene Schritte über den Neuaufbau',
    checks: [
      check(stepKey('  Erddruck,   Schicht 1 ') === 't:Erddruck, Schicht 1', 'Schlüssel aus dem Titel, Leerraum bereinigt'),
      check(stepKey('Erddruck, Schicht 1', 'layer:active:1.0') === 'sk:layer:active:1.0', 'mit Skizze gilt deren fester Schlüssel'),
      check(same(stepKeys(['t:A', 't:B', 't:A', 't:A']), ['t:A', 't:B', 't:A#2', 't:A#3']), 'gleiche Titel bekommen eine laufende Nummer'),
      check(same(togglesNeeded([{ key: 't:A', open: false }, { key: 't:B', open: false }, { key: 't:C', open: false }], memory, false), ['t:B']),
        'Übersicht: nur der gemerkt offene Schritt wird umgeschaltet'),
      check(same(togglesNeeded([{ key: 't:Neu', open: false }, { key: 't:A', open: false }, { key: 't:B', open: false }], memory, false), ['t:B']),
        'kommt vorn ein Schritt dazu, bleibt „offen“ beim richtigen Schritt (nicht bei der Position)'),
      check(same(togglesNeeded([{ key: 't:A', open: true }, { key: 't:B', open: true }, { key: 't:C', open: true }], memory, true), ['t:C']),
        'Erklärt: der selbst zugeklappte Schritt bleibt zu, neue sind offen'),
      check(same(togglesNeeded([{ key: 't:B', open: true }], memory, false), []), 'stimmt der Zustand schon, wird nichts umgeschaltet'),
      check(same(changedResults(new Map([['a', ['1', '2']], ['b', ['3']]]), new Map([['a', ['1', '9']], ['b', ['3']], ['c', ['5']]])), [{ key: 'a', index: 1 }]),
        'geänderte Ergebnisse: nur die Zeile mit neuem Wert, neue Schritte zählen nicht'),
    ],
  });

  // ---- Urteile und Leiste
  const okLine = '<div class="sol-res"><span class="mord" style="color:#15803d;">✓</span></div>';
  const badLine = '<div class="sol-res"><span class="mord" style="color:#b91c1c;">×</span></div>';
  const bar = partBarModel([
    { verdict: '', title: 'vor dem ersten Titel' },
    { part: 'earth', title: 'Erddruck' }, { verdict: '', title: 'Beiwert' }, { verdict: '', title: 'Schicht 1' },
    { part: 'proofs', title: ' Nachweise ' }, { verdict: 'ok', title: 'Kippen' }, { verdict: 'bad', title: 'Gleiten' }, { verdict: 'ok', title: 'Sohldruck' },
  ]);
  groups.push({
    title: 'Lösungsweg-Bedienung: Urteile und Leiste der Abschnitte',
    checks: [
      check(verdictOf(okLine) === 'ok' && verdictOf(badLine) === 'bad' && verdictOf('<div class="sol-res">x = 3</div>') === '', 'Urteil aus dem grünen ✓ bzw. roten ×, sonst keines'),
      check(verdictOf(okLine + badLine) === 'bad', 'ein ✗ macht den Schritt „nicht erfüllt“'),
      check(verdictOf('F = 2.36 \\ge 1.0\\ {\\color{#15803d}\\checkmark}') === 'ok' && verdictOf('F = 0.8 < 1.0\\ {\\color{#b91c1c}\\times}') === 'bad', 'auch aus der TeX-Quelle (ohne KaTeX)'),
      check(verdictOf('<p class="gb-verdict is-bad">x</p>') === 'bad' && verdictOf('<section data-verdict="ok">') === 'ok' && verdictOf('<div class="sol-res sol-proof ok">') === 'ok', 'auch aus .gb-verdict, data-verdict und .sol-proof'),
      check(verdictOf('<span style="color:#b91c1c;">3.2</span> a × b') === '', 'rote Zahl oder ein Malzeichen allein ist kein Urteil'),
      check(bar.length === 2 && bar[0].key === 'earth' && bar[0].steps === 2 && bar[0].marks.length === 0, 'Abschnitt ohne Nachweis: keine Marken; Schritte vor dem ersten Titel zählen nicht'),
      check(bar[1].title === 'Nachweise' && same(bar[1].marks.map((m) => m.verdict), ['ok', 'bad', 'ok']) && bar[1].marks[1].title === 'Gleiten', 'Abschnitt „Nachweise“: ✓ ✗ ✓ mit den Titeln der Schritte'),
      check(partBarModel([{ verdict: 'ok', title: 'Kippen' }]).length === 0, 'ohne Abschnittstitel: keine Einträge'),
      check(showsPartBar('wall', bar) && showsPartBar('sheetPile', bar), 'Leiste bei Stützmauer und Spundwand'),
      check(!showsPartBar('earth', bar) && !showsPartBar('atRest', bar), 'keine Leiste bei Erddruck und Ruhedruck'),
      check(!showsPartBar('wall', []) && !showsPartBar('wall', bar.slice(0, 1)), 'keine Leiste ohne Titel oder mit nur einem Abschnitt'),
    ],
  });

  // ---- Verknüpfung Rechnung ↔ Skizze, grosses Bild
  const groupsIds = [['G_Mauer'], ['G_Erde'], ['G_Mauer'], ['E_ah1_R']];
  const rowIds = [['G_Mauer'], ['G_Erde'], ['G_Mauer', 'G_Erde'], ['E_ph1_D']];
  groups.push({
    title: 'Lösungsweg-Bedienung: Rechnung ↔ Skizze, grosses Bild',
    checks: [
      check(same(skIds('  G_Mauer   G_Erde '), ['G_Mauer', 'G_Erde']) && same(skIds(''), []) && same(skIds(undefined), []), 'mehrere Ids mit Leerzeichen'),
      check(skMatch(['a', 'b'], ['b']) && !skMatch(['a'], ['b']) && !skMatch([], ['b']), 'Treffer, sobald eine Id gemeinsam ist'),
      check(same(linkTargets(['G_Mauer'], groupsIds, rowIds), { on: [0, 2], rows: [0, 2] }), 'Zeile G_Mauer: beide Gruppen der Skizze (auch die Zusatzmasse) und die Summenzeile'),
      check(same(linkTargets(['G_Mauer', 'G_Erde'], groupsIds, rowIds), { on: [0, 1, 2], rows: [0, 1, 2] }), 'Summenzeile hebt beide Teile hervor'),
      check(linkTargets(['E_ph1_D'], groupsIds, rowIds) === null && linkTargets([], groupsIds, rowIds) === null, 'ohne Treffer in der Skizze geschieht nichts'),
      check(same(zoomSize(330, 300, 1400, 900), { k: (900 - 110) / 300, width: Math.round(330 * (790 / 300)), height: 790 }), 'grosses Bild: so gross, wie das Fenster zulässt'),
      check(zoomSize(250, 160, 3000, 2000).k === 3.4, 'höchstens 3.4-fach'),
      check(zoomSize(330, 300, 375, 800, { padX: 14, padY: 96 }).k > 1 && zoomSize(330, 300, 300, 800).k === 1, 'Handy: etwas grösser; nie kleiner als gezeichnet (dann rollt das Bild)'),
      check(cloneIds('<svg><defs><pattern id="p1"/></defs><use href="#a-t1"/><text id="a-t1" fill="url(#p1)">x</text></svg>')
        === '<svg><defs><pattern id="z-p1"/></defs><use href="#z-a-t1"/><text id="z-a-t1" fill="url(#z-p1)">x</text></svg>', 'Kopie fürs grosse Bild: ids, Verweise und Muster mit Präfix (bleiben eindeutig)'),
      check(visibleShare(100, 300, 0, 800) === 1 && visibleShare(-150, 50, 0, 800) === 0.25 && visibleShare(-900, -100, 62, 800) === 0, 'sichtbarer Anteil der Skizze im Fenster (unter der Kopfzeile)'),
      check(visibleShare(5, 5, 0, 800) === 0 && visibleShare(700, 1100, 0, 800) === 0.25, 'ohne Höhe 0; unten angeschnitten'),
      check(PEEK_SHARE > 0.4 && PEEK_SHARE < 0.8 && visibleShare(-150, 50, 0, 800) < PEEK_SHARE, 'Kopie, wenn weniger als gut die Hälfte des Bildes zu sehen ist'),
      check(peekSide(700, 62, 800) === 'top' && peekSide(200, 62, 800) === 'bottom', 'Kopie auf der anderen Seite als die Zeile (Zeile unten → Kopie oben)'),
      check(formulaBelow({ overflow: true, beside: true }) && !formulaBelow({ overflow: true, beside: false }) && !formulaBelow({ overflow: false, beside: true }),
        'breite Formel: nur unter das Bild, wenn sie neben ihm nicht passt (Fable-Prüfung 06.12.2026)'),
      check(formulaBelow({ lone: true, beside: true }) && !formulaBelow({ lone: true, beside: false }) && !formulaBelow({ overflow: false, lone: false, beside: true }),
        'Formel, die neben dem Bild schon vor dem ersten „=“ umbricht (linke Seite allein): unter das Bild (Fable-Prüfung O5)'),
      check(formulaMore(0, 300, 450) && !formulaMore(150, 300, 450) && !formulaMore(0, 300, 301), 'Rollhinweis, solange rechts noch etwas kommt'),
    ],
  });

  // ---- Skizzen: Knopf, Saum, Einheitenzeile
  const { html, wall, model } = wallSolution();
  const figures = [...html.matchAll(/<figure class="sol-sk" id="([^"]+)" data-sk="(\w+)"[^>]*>([\s\S]*?)<\/figure>/g)].map((m) => ({ id: m[1], kind: m[2], inner: m[3] }));
  const unitsOf = (kind) => ((figures.find((f) => f.kind === kind) || { inner: '' }).inner.match(/<figcaption class="sol-sk-units">([^<]*)<\/figcaption>/) || [])[1] || '';
  const svg = drawSketch('weight', { wall, model }, { uid: 't' });
  const texts = [...svg.matchAll(/<text([^>]*)>/g)].map((m) => m[1]);
  const halos = [...svg.matchAll(/<use class="gb-halo" href="#([^"]+)"/g)].map((m) => m[1]);
  // Kopie in Papierfarbe (fill und stroke), die Farbe der Schrift an der <g> darum – kein farbiges zweites Schriftbild
  const label = svg.match(/<use class="gb-halo" href="#([^"]+)" fill="(#[0-9a-fA-F]+)" stroke="(#[0-9a-fA-F]+)"[^>]*\/><g fill="#[0-9a-fA-F]+"><text id="([^"]+)"(?![^>]*\sfill=)[^>]*>G<tspan/);
  SKETCH_UNITS.testKind = ['stress', 'len'];
  const forced = sketchUnits('<svg><text>G = 1.00</text></svg>', 'testKind');
  SKETCH_UNITS.testNone = [];
  const none = sketchUnits('<svg><text>G = 1.00</text></svg>', 'testNone');
  delete SKETCH_UNITS.testKind;
  delete SKETCH_UNITS.testNone;
  const t = (label2) => `<svg><text x="1">${label2}</text></svg>`;
  groups.push({
    title: 'Lösungsskizze: Knopf, Saum der Beschriftungen, Einheitenzeile',
    checks: [
      check(sketchButtonState({ stepOpen: false, sketchOpen: true }).expanded === false, 'Schritt zugeklappt: Knopf „Skizze“ nicht „offen“ (grau), auch wenn die Skizze als offen gemerkt ist'),
      check(sketchButtonState({ stepOpen: true, sketchOpen: true }).expanded === true && sketchButtonState({ stepOpen: true, sketchOpen: false }).expanded === false, 'Schritt offen: aria-expanded folgt der Skizze'),
      check(same(sketchButtonClick({ stepOpen: false, sketchOpen: true }), { sketchOpen: true, openStep: true }), 'ein Tipp im zugeklappten Schritt klappt Schritt und Skizze auf'),
      check(same(sketchButtonClick({ stepOpen: false, sketchOpen: false }), { sketchOpen: true, openStep: true }), '… auch wenn die Skizze vorher ausgeblendet war'),
      check(same(sketchButtonClick({ stepOpen: true, sketchOpen: true }), { sketchOpen: false, openStep: false }), 'im offenen Schritt schaltet der Knopf nur die Skizze'),
      check(svg.length > 500 && !/paint-order/.test(svg) && texts.every((a) => !/\sstroke=/.test(a)), 'kein Saum mehr am Text selbst (je <tspan> frass er den Buchstaben vor dem Index an)'),
      check(halos.length > 3 && halos.every((id) => svg.includes(`<text id="${id}"`)) && new Set(halos).size === halos.length, 'Saum als Kopie des ganzen Textes (<use>) mit eindeutiger id'),
      check(!!label && label[1] === label[4] && label[2] === label[3], 'Beschriftung mit Index („G_Mauer“): der Saum liegt als Ganzes unter dem Text, ganz in Papierfarbe (kein „181..30“)'),
      check(figures.length >= 15 && figures.every((f) => /^<svg[^>]* role="img"/.test(f.inner) && /<button type="button" class="sol-sk-zoom" aria-haspopup="dialog" aria-label="Skizze gross zeigen: [^"]+"/.test(f.inner)),
        'jede Skizze hat den Knopf „gross zeigen“ mit Namen'),
      check(unitsOf('weight') === 'Längen in m, Kräfte in kN/m' && unitsOf('base') === 'Längen in m, Kräfte in kN/m, Spannungen in kN/m²' && unitsOf('sliding') === 'Kräfte in kN/m' && unitsOf('dimensions') === 'Längen in m',
        `Einheitenzeile nur mit dem, was vorkommt (Gewicht: „${unitsOf('weight')}“, Sohldruck: „${unitsOf('base')}“)`),
      check(unitsOf('coef') === '' && !/sol-sk-units/.test(figures.find((f) => f.kind === 'coef').inner), 'Beiwert-Skizze (nur Winkel mit °): keine Zeile'),
      check(same(sketchUnits(t('E_ah = 181.30 kN/m') + t('z = 4.08'), 'x'), ['len']), 'Beschriftung mit eigener Einheit zählt nicht'),
      check(same(sketchUnits(t('H<tspan font-size="7.6" dy="2.8">dst</tspan><tspan dy="-2.8"> = 80.90</tspan>') + t('H = 4.00'), 'x'), ['len', 'force']), 'H_dst ist eine Kraft, H eine Länge'),
      check(same(sketchUnits(t('M<tspan font-size="7.6" dy="2.8">stb</tspan><tspan dy="-2.8"> = 922.57</tspan>'), 'x'), ['moment']) && same(sketchUnits(t('σ<tspan font-size="7.6" dy="2.8">max</tspan><tspan dy="-2.8"> = 123.78</tspan>') + t('e = 0.123'), 'x'), ['len', 'stress']),
        'neue Arten passen von selbst: M → Moment, σ → Spannung, e → Länge'),
      check(same(sketchUnits(t('4.03'), 'layer'), ['stress']) && same(sketchUnits(t('4.03'), 'moments'), ['len']) && same(sketchUnits(t('3') + t('Schicht 2'), 'x'), []), 'blosse Dezimalzahl: Länge (Teilschicht: Druckordinate); Nummern zählen nicht'),
      check(same(forced, ['len', 'stress']) && same(none, []), 'SKETCH_UNITS legt die Zeile für eine Art fest (oder schaltet sie ab)'),
      check(unitsLine(['len', 'moment']) === 'Längen in m, Momente in kNm/m' && unitsLine([]) === '', 'Text der Zeile'),
      check(SKETCH_WIDTH === 300 && SKETCH_FONT.main === 10 && SKETCH_FONT.sub === 0.76, 'gemeinsame Masse neuer Skizzen (Breite 300, Hauptschrift 10, Index 0.76)'),
    ],
  });
  const before = lang();
  try {
    setLanguage('en', { store: false });
    const en = wallSolution().html;
    groups.push({
      title: 'Lösungsskizze: Einheitenzeile und Knopf englisch',
      checks: [
        check(/<figcaption class="sol-sk-units">Lengths in m, forces in kN\/m, stresses in kN\/m²<\/figcaption>/.test(en), 'Lengths in m, forces in kN/m, stresses in kN/m²'),
        check(/class="sol-sk-zoom" aria-haspopup="dialog" aria-label="Show the sketch enlarged: /.test(en) && !/Skizze gross|Längen in|Kräfte in/.test(en), 'Knopf „Show the sketch enlarged“, keine deutschen Reste'),
      ],
    });
  } finally {
    setLanguage(before, { store: false });
  }
  return groups;
}

// ------------------------------------------------------------------ Browser: Verhalten an Nachbauten

const stepHtml = (nr, title, body, { open = false, key = '' } = {}) => `<section class="sol-step sol-acc${open ? ' is-open' : ''}"><h3><button type="button" class="sol-toggle" aria-expanded="${open}"><span class="sol-num">${nr}</span>${title}</button></h3><div class="sol-key">${key}</div><div class="sol-body">${body}</div></section>`;
// wie shared/step-list.js: der Knopf in der Überschrift klappt den Schritt auf und zu
function wireToggles(root) {
  root.querySelectorAll('.sol-toggle').forEach((button) => {
    if (button.__wired) return;
    button.__wired = true;
    button.addEventListener('click', () => {
      const section = button.closest('section');
      const open = !section.classList.contains('is-open');
      section.classList.toggle('is-open', open);
      button.setAttribute('aria-expanded', String(open));
    });
  });
}
const pointer = (type, pointerType = 'mouse') => (typeof PointerEvent === 'function'
  ? new PointerEvent(type, { bubbles: type !== 'pointerleave', pointerType })
  : new Event(type, { bubbles: type !== 'pointerleave' }));

async function domGroups() {
  const groups = [];
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-9999px;top:0;width:800px';
  document.body.append(host);
  const html = document.documentElement;
  const modeBefore = html.dataset.solMode;
  try {
    // ---- offene Schritte über den Neuaufbau
    html.dataset.solMode = 'overview';
    const box = document.createElement('div');
    box.id = 'gbTestSteps';
    host.append(box);
    forgetSteps();
    box.innerHTML = stepHtml(1, 'Beiwert', 'a') + stepHtml(2, 'Erddruck', 'b') + stepHtml(3, 'Summe', 'c');
    wireToggles(box);
    afterRender(box, beforeRender(box), {});
    box.querySelectorAll('.sol-toggle')[1].click(); // „Erddruck“ aufklappen
    const before = beforeRender(box);
    box.innerHTML = stepHtml(1, 'Neu davor', 'x') + stepHtml(2, 'Beiwert', 'a') + stepHtml(3, 'Erddruck', 'b') + stepHtml(4, 'Summe', 'c');
    wireToggles(box);
    afterRender(box, before, {});
    const open = () => [...box.querySelectorAll('section.is-open')].map((s) => s.dataset.gbKey);
    const afterRebuild = open();
    forgetSteps();
    box.innerHTML = stepHtml(1, 'Beiwert', 'a') + stepHtml(2, 'Erddruck', 'b');
    wireToggles(box);
    afterRender(box, beforeRender(box), {});
    const afterForget = open();
    html.dataset.solMode = 'explain';
    forgetSteps();
    box.innerHTML = stepHtml(1, 'Beiwert', 'a', { open: true }) + stepHtml(2, 'Erddruck', 'b', { open: true });
    wireToggles(box);
    afterRender(box, beforeRender(box), {});
    box.querySelectorAll('.sol-toggle')[0].click(); // „Beiwert“ zuklappen
    const b2 = beforeRender(box);
    box.innerHTML = stepHtml(1, 'Erddruck', 'b', { open: true }) + stepHtml(2, 'Beiwert', 'a', { open: true }) + stepHtml(3, 'Summe', 'c', { open: true });
    wireToggles(box);
    afterRender(box, b2, {});
    groups.push({
      title: 'Lösungsweg-Bedienung im Browser: offene Schritte',
      checks: [
        check(same(afterRebuild, ['t:Erddruck']), `Übersicht: nach dem Neuaufbau mit einem Schritt mehr davor ist „Erddruck“ offen, nicht die alte Position (offen: ${afterRebuild.join(', ') || '–'})`),
        check(same(afterForget, []), 'nach forgetSteps (andere Aufgabe, Beispiel, Stufe) ist alles wieder wie die Stufe vorgibt'),
        check(same(open(), ['t:Erddruck', 't:Summe']), `Erklärt: der selbst zugeklappte Schritt bleibt zu, auch an anderer Stelle (offen: ${open().join(', ')})`),
      ],
    });

    // ---- Urteile und Leiste
    html.dataset.solMode = 'overview';
    forgetSteps();
    const ok = '<div class="sol-res"><span style="color:#15803d;">✓</span></div>';
    const bad = '<div class="sol-res"><span style="color:#b91c1c;">×</span></div>';
    const steps = stepHtml(1, 'Abmessungen', 'a', { key: '<div class="sol-res">b = 4.40</div>' }) + partHead('proofs') + stepHtml(2, 'Kippen', 'k', { key: ok }) + stepHtml(3, 'Gleiten', 'g', { key: bad });
    const nav = document.createElement('nav');
    nav.hidden = true;
    host.append(nav);
    box.innerHTML = partHead('wall') + steps;
    afterRender(box, beforeRender(box), { nav, mode: 'wall' });
    const items = [...nav.querySelectorAll('.gb-pb-item')];
    const chips = [...box.querySelectorAll('.gb-step-verdict')].map((c) => c.className.replace('gb-step-verdict ', ''));
    const shown = !nav.hidden;
    const marks = items[1] ? [...items[1].querySelectorAll('.gb-pb-marks > b')].map((b) => b.textContent).join('') : '';
    const label = items[1] ? items[1].getAttribute('aria-label') : '';
    afterRender(box, beforeRender(box), { nav, mode: 'earth' });
    const hiddenEarth = nav.hidden && !nav.querySelector('.gb-pb-item');
    box.innerHTML = steps.replace(/<h3 class="sol-part[\s\S]*?<\/h3>/, '');
    afterRender(box, beforeRender(box), { nav, mode: 'wall' });
    groups.push({
      title: 'Lösungsweg-Bedienung im Browser: Urteile und Leiste',
      checks: [
        check(same(chips, ['is-ok', 'is-bad']), 'Marke ✓ erfüllt / ✗ nicht erfüllt in der Ergebnisspalte der Nachweise, sonst keine'),
        check(shown && items.length === 2 && items[0].dataset.part === 'wall' && items[1].dataset.part === 'proofs', 'Stützmauer mit zwei Abschnittstiteln: Leiste mit zwei Sprungmarken'),
        check(marks === '✓✗' && items[1].classList.contains('has-bad') && /1 erfüllt, 1 nicht erfüllt/.test(label), `Abschnitt „Nachweise“ trägt die Urteile seiner Schritte (${marks}; „${label}“)`),
        check(hiddenEarth, 'Erddruck: keine Leiste, auch mit Titeln'),
        check(nav.hidden && !nav.querySelector('.gb-pb-item'), 'ohne Abschnittstitel zeigt die Leiste nichts'),
      ],
    });

    // ---- Knopf „Skizze“
    setSketchOpen('test:knopf', true);
    const sk = document.createElement('div');
    host.append(sk);
    sk.innerHTML = '<section class="sol-step sol-acc"><h3><button type="button" class="sol-toggle" aria-expanded="false">Kippen</button>'
      + '<button type="button" class="sol-sk-btn" aria-expanded="true" aria-controls="gbTestFig">Skizze</button></h3>'
      + '<div class="sol-body"><figure class="sol-sk" id="gbTestFig" data-sk="tipping" data-sk-key="test:knopf"><svg class="gb-sketch" viewBox="0 0 320 200" width="320" height="200"><defs><pattern id="gbTestPat"/></defs>'
      + '<g data-sk="G_Mauer"><rect width="10" height="10"/></g><g data-sk="G_Erde"><rect x="20" width="10" height="10"/></g><g class="sk-detail" data-sk="G_Mauer"><text>a = 1.60</text></g></svg>'
      + '<button type="button" class="sol-sk-zoom">⤢</button></figure>'
      + '<table><tbody><tr data-sk="G_Mauer"><td>G_Mauer</td></tr><tr data-sk="G_Erde"><td>G_Erde</td></tr><tr data-sk="G_Mauer G_Erde"><td>Σ</td></tr><tr data-sk="E_x"><td>ohne Bild</td></tr></tbody></table></div></section>';
    wireToggles(sk);
    bindSketches(sk);
    const section = sk.querySelector('section');
    const skButton = sk.querySelector('.sol-sk-btn');
    const figure = sk.querySelector('.sol-sk');
    const closedState = skButton.getAttribute('aria-expanded');
    skButton.click();
    const afterOne = { step: section.classList.contains('is-open'), expanded: skButton.getAttribute('aria-expanded'), hidden: figure.hidden };
    skButton.click();
    const afterTwo = { step: section.classList.contains('is-open'), expanded: skButton.getAttribute('aria-expanded'), hidden: figure.hidden };
    sk.querySelector('.sol-toggle').click(); // Schritt zu
    const closedAgain = skButton.getAttribute('aria-expanded');
    skButton.click(); // Skizze war aus, Schritt zu → beides auf
    const afterThree = { step: section.classList.contains('is-open'), expanded: skButton.getAttribute('aria-expanded'), hidden: figure.hidden };
    groups.push({
      title: 'Lösungsskizze im Browser: Knopf „Skizze“',
      checks: [
        check(closedState === 'false', 'Schritt zugeklappt: aria-expanded="false" (Knopf grau), obwohl die Skizze als offen gemerkt ist'),
        check(same(afterOne, { step: true, expanded: 'true', hidden: false }), 'ein Tipp klappt Schritt und Skizze auf'),
        check(same(afterTwo, { step: true, expanded: 'false', hidden: true }), 'zweiter Tipp blendet nur die Skizze aus'),
        check(closedAgain === 'false' && same(afterThree, { step: true, expanded: 'true', hidden: false }), 'Schritt zu, Skizze ausgeblendet: ein Tipp zeigt wieder beides'),
        check(figure.style.getPropertyValue('--sk-w') === '320px', 'gezeichnete Breite als --sk-w an der Figur (daraus rechnet die CSS die Grösse)'),
      ],
    });

    // ---- Rechnung ↔ Skizze
    initSketchLink(sk);
    const svg = sk.querySelector('svg');
    const g = [...svg.querySelectorAll('g')];
    const rows = [...sk.querySelectorAll('tr')];
    const state = () => ({ focus: svg.classList.contains('sk-focus'), on: g.map((x) => x.classList.contains('is-on')), rows: rows.map((r) => r.classList.contains('sk-row-on')) });
    rows[0].firstChild.dispatchEvent(pointer('pointerover'));
    const overRow = state();
    rows[2].dispatchEvent(pointer('pointerover'));
    const overSum = state();
    rows[3].dispatchEvent(pointer('pointerover'));
    const overNone = state();
    g[1].firstChild.dispatchEvent(pointer('pointerover'));
    const overPart = state();
    figure.dispatchEvent(pointer('pointerover'));
    const overFigure = state();
    rows[0].dispatchEvent(pointer('pointerover'));
    sk.dispatchEvent(pointer('pointerleave'));
    const left = state();
    const nothing = { focus: false, on: [false, false, false], rows: [false, false, false, false] };
    groups.push({
      title: 'Lösungsskizze im Browser: Rechnung ↔ Skizze',
      checks: [
        check(same(overRow, { focus: true, on: [true, false, true], rows: [true, false, true, false] }), 'Zeiger über der Zeile G_Mauer: sk-focus an der SVG, is-on an Teil und Zusatzmass, Zeile (und Summenzeile) hinterlegt'),
        check(same(overSum, { focus: true, on: [true, true, true], rows: [true, true, true, false] }), 'Summenzeile (zwei Ids): beide Teile'),
        check(same(overNone, nothing), 'Zeile ohne Teil in der Skizze: nichts geschieht'),
        check(same(overPart, { focus: true, on: [false, true, false], rows: [false, true, true, false] }), 'umgekehrt: Zeiger über einem Teil der Skizze hinterlegt seine Zeilen'),
        check(same(overFigure, nothing), 'die Figur selbst (data-sk = Art der Skizze) gehört nicht zur Verknüpfung'),
        check(same(left, nothing), 'Zeiger weg: alles wie vorher'),
      ],
    });

    // ---- Skizze schwebend: Bild ausserhalb des Fensters → Kopie mit derselben Hervorhebung
    const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
    const peekBox = () => document.querySelector('.gb-sk-peek');
    const peekShown = () => !!peekBox() && !peekBox().hidden;
    host.style.top = `${-(svg.getBoundingClientRect().bottom + window.scrollY + 400)}px`; // Bild über dem Fenster
    rows[0].dispatchEvent(pointer('pointerover'));
    const copy = peekBox() && peekBox().querySelector('svg');
    const peekFacts = copy ? {
      shown: peekShown(), aria: peekBox().getAttribute('aria-hidden'), head: peekBox().querySelector('.gb-sk-peek-head').textContent,
      focus: copy.classList.contains('sk-focus'), on: [...copy.querySelectorAll('g')].map((x) => x.classList.contains('is-on')),
      pattern: !!copy.querySelector('#p-gbTestPat'),
    } : {};
    rows[1].dispatchEvent(pointer('pointerover'));
    const copyOn = copy ? [...copy.querySelectorAll('g')].map((x) => x.classList.contains('is-on')) : [];
    const sameCopy = !!copy && peekBox().querySelector('svg') === copy;
    sk.dispatchEvent(pointer('pointerleave'));
    const stillThere = peekShown();
    await wait(260);
    const goneAfter = !peekShown();
    host.style.top = `${window.scrollY + 40}px`; // Bild im Fenster: keine Kopie
    rows[0].dispatchEvent(pointer('pointerover'));
    const inView = peekShown();
    sk.dispatchEvent(pointer('pointerleave'));
    host.style.top = '0px';
    await wait(260);
    groups.push({
      title: 'Lösungsskizze im Browser: Kopie, wenn das Bild nicht im Fenster steht',
      checks: [
        check(peekFacts.shown && peekFacts.aria === 'true' && peekFacts.head === 'Kippen', 'Zeile hervorgehoben, Bild ausserhalb: Kopie mit dem Titel des Schritts (nur Anzeige, aria-hidden)'),
        check(peekFacts.focus && same(peekFacts.on, [true, false, true]) && peekFacts.pattern, 'dieselbe Hervorhebung in der Kopie (Teil und Zusatzmass), ids mit Präfix p-'),
        check(sameCopy && same(copyOn, [false, true, false]), 'nächste Zeile: dieselbe Kopie, Hervorhebung nachgeführt (kein Flackern)'),
        check(stillThere && goneAfter, 'Zeiger weg: die Kopie geht nach einem kurzen Moment'),
        check(!inView, 'Bild im Fenster: keine Kopie'),
      ],
    });

    // ---- breite Formel neben dem Bild: unter das Bild; Rollhinweis, solange rechts noch etwas kommt
    const fit = document.createElement('div');
    fit.style.cssText = 'width:700px';
    const wideBox = (cls, w, text) => `<div class="${cls}" style="overflow-x:auto"><span style="display:inline-block;width:${w}px">${text}</span></div>`;
    fit.innerHTML = '<div class="sol-body"><figure class="sol-sk" style="float:right;width:300px;height:200px;margin:0"></figure>'
      + wideBox('sol-eq', 200, 'kurz') + `<div class="gb-sk-row">${wideBox('sol-res', 520, 'breit')}</div>` + wideBox('sol-eq', 900, 'zu breit') + '</div>';
    host.append(fit);
    fitFormulas(fit);
    const fitKids = [...fit.querySelector('.sol-body').children];
    const below = () => fitKids.map((el) => el.classList.contains('sol-below-sk'));
    const fitFacts = { below: below(), more: fitKids[3].classList.contains('sol-more') };
    fitKids[3].scrollLeft = 5000;
    fitFormulas(fit);
    const atEnd = !fitKids[3].classList.contains('sol-more');
    fit.querySelector('.sol-sk').hidden = true;
    fitFormulas(fit);
    const noSketch = below();
    fit.remove();
    groups.push({
      title: 'Lösungsweg im Browser: breite Formeln neben dem Bild',
      checks: [
        check(same(fitFacts.below, [false, false, true, false]), 'eingesetzte Formel zu breit für den Platz neben dem Bild: ihr Block rückt unter das Bild; die kurze bleibt daneben'),
        check(fitFacts.more && atEnd, 'auch dort zu breit: Verlauf rechts als Rollhinweis, am Ende weg'),
        check(same(noSketch, [false, false, false, false]), 'Skizze ausgeblendet: nichts rückt'),
      ],
    });

    // ---- grosses Bild
    if (typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal === 'function') {
      initSketchZoom(sk);
      figure.querySelector('.sol-sk-zoom').click();
      const dialog = document.querySelector('dialog.gb-sk-zoom');
      const big = dialog && dialog.querySelector('svg');
      const ids = [...document.querySelectorAll('[id]')].map((el) => el.id);
      const facts = dialog ? {
        open: dialog.open, title: dialog.querySelector('#gbSkZoomTitle').textContent, bigger: Number(big.getAttribute('width')) >= 320,
        pattern: !!dialog.querySelector('#z-gbTestPat'), unique: new Set(ids).size === ids.length, close: !!dialog.querySelector('button.gb-sk-zoom-close[aria-label]'),
      } : {};
      if (dialog) dialog.close();
      await new Promise((resolve) => { setTimeout(resolve, 60); }); // „close“ kommt als eigenes Ereignis
      groups.push({
        title: 'Lösungsskizze im Browser: gross zeigen',
        checks: [
          check(facts.open && facts.title === 'Kippen', 'Knopf in der Ecke öffnet den Dialog mit dem Titel des Schritts'),
          check(facts.bigger && facts.pattern && facts.unique, 'Kopie der Skizze, nie kleiner als gezeichnet, ids bleiben eindeutig'),
          check(facts.close && !document.querySelector('dialog.gb-sk-zoom'), 'Knopf „Schliessen“ mit Namen; nach dem Schliessen ist der Dialog weg'),
        ],
      });
    }
  } finally {
    forgetSteps();
    if (modeBefore === undefined) delete html.dataset.solMode;
    else html.dataset.solMode = modeBefore;
    host.remove();
  }
  return groups;
}

export async function testGroups() {
  const groups = pureGroups();
  if (typeof document !== 'undefined' && typeof document.createElement === 'function' && typeof window !== 'undefined') groups.push(...await domGroups());
  return groups;
}
