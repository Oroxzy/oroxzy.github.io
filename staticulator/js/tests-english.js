// Englisch (StatiCulator Web): die gemeinsamen Bemessungsfälle wie BeamSmith Web (shared/tests-i18n.js) und alles,
// was ohne Browser entsteht – Lösungsweg und Meldungen aller Beispiele (Übersicht und Erklärt), Bemessung (Träger
// und Stütze) zu jedem Beispiel, Skizze. Prüft: jeder Text hat einen Eintrag, kein Deutsch übrig. Die Oberfläche
// selbst (index.html, js/app.js) prüft tools/i18n-check.mjs: jeder umhüllte Text hat einen Eintrag.
import shared from '../shared/i18n-en.js';
import app from './i18n-en.js';
import { t, tr, useLang, stashHistory, takeHistory } from '../shared/i18n.js';
import { englishDesignChecks, englishTextChecks, i18nCoreChecks } from '../shared/tests-i18n.js';
import { beamCaseRender, columnCaseRender, tensionCaseRender } from './tests-bemessung.js';
import { EXAMPLES } from './examples.js';
import { solve, internalForces, resolveModel, issueWithValue } from './statik.js';
import { numberIssue } from '../shared/format.js';
import { renderSolution, renderMessages } from './solution.js';
import { renderFigure } from './figure.js';
import { renderDesignHtml, defaultDesign } from './design-ui.js';
import { PROFILES } from '../data/profiles.js';
import { shellGroups, memoryStorage } from '../shared/tests-shell.js';
import { exampleGroupChecks, termSignChecks } from './tests-ui.js';
import { deflection } from './bemessung.js';
import { computeLayout } from './figure.js';
import { serviceabilityChecks } from '../shared/beam-check.js';
import { renderDeflection } from '../shared/diagrams.js';
import { failText } from '../shared/beam-steps.js';
import { tipHead } from '../shared/term-tips.js';
import { TERMS } from '../shared/design-terms.js';

const DICTS = [shared, app];

function exampleOutputs(example) {
  const model = example.model;
  const result = solve(model);
  const forces = result.ok ? internalForces(result) : null;
  const parts = [t(example.title), t(example.source || ''), renderMessages(result)];
  if (!result.ok) return parts.concat([String(result.error || '')]).join(' ');
  parts.push(renderSolution(result, forces, 2, {}), renderSolution(result, forces, 2, { explain: true }));
  try {
    parts.push(renderFigure(result, result.resolved || resolveModel(model), {}));
  } catch (error) {
    // Skizze braucht im Test nichts Besonderes; Fehler hier zeigen die übrigen Tests
  }
  for (const tab of ['beam', 'column']) {
    const design = defaultDesign();
    design.tab = tab;
    const out = renderDesignHtml(design, { result, forces }, { tables: { profiles: PROFILES }, explain: true });
    parts.push(...Object.values(out).filter((v) => typeof v === 'string'));
  }
  return parts.join(' ');
}

// Verlauf für ↶/↷ über den Sprachwechsel mit den Beispielen dieser App, Stände wie js/app.js modelSnapshot: dieselben
// Schritte nach DE → EN und zurück, Titel der Beispiele in der Sprache der Seite, ein eigener Titel bleibt; ein anderes
// System nach dem Neuladen übernimmt den Verlauf nicht
function historyCarryAppChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const show = (list) => (list ? list.map((snapshot) => JSON.parse(snapshot).model.title).join(' | ') : 'nichts');
  const storage = memoryStorage();
  const KEY = 'staticulator-web-history-tab';
  const exampleTitle = (id) => {
    const example = EXAMPLES.find((e) => e.id === id);
    return example ? example.title : null;
  };
  // Stand wie modelSnapshot: System ohne Bemessung, Titel des Beispiels in der aktuellen Sprache
  const snapshot = (example, title = t(example.title), exampleId = example.id) => {
    const { design, ...system } = { ...JSON.parse(JSON.stringify(example.model)), title };
    return JSON.stringify({ model: system, exampleId });
  };
  const [first, second, third] = EXAMPLES;
  try {
    useLang('de');
    const de = [snapshot(first), snapshot(second), snapshot(third)];
    const own = snapshot(second, 'Mein Träger', '');
    add(stashHistory(KEY, { undo: [de[0], de[1]], redo: [own], current: de[2] }, { storage, exampleTitle }), 'DE: Verlauf (2 ↶, 1 ↷) abgelegt');
    useLang('en', ...DICTS);
    const en = [snapshot(first), snapshot(second), snapshot(third)];
    const toEn = takeHistory(KEY, en[2], { storage, exampleTitle, limit: 100 });
    add(toEn && JSON.stringify(toEn) === JSON.stringify({ undo: [en[0], en[1]], redo: [own] }) && en[0] !== de[0],
      `DE → EN: dieselben Schritte, Titel englisch (${show(toEn && toEn.undo)}), eigener Titel bleibt (${show(toEn && toEn.redo)})`);
    add(storage.getItem(KEY) === null, 'Eintrag nach dem Holen gelöscht');
    add(stashHistory(KEY, { ...toEn, current: en[2] }, { storage, exampleTitle }), 'EN: Verlauf wieder abgelegt');
    useLang('de');
    const toDe = takeHistory(KEY, de[2], { storage, exampleTitle, limit: 100 });
    add(toDe && JSON.stringify(toDe) === JSON.stringify({ undo: [de[0], de[1]], redo: [own] }), `EN → DE: wieder wie vorher (${show(toDe && toDe.undo)})`);
    stashHistory(KEY, { undo: [de[0]], redo: [], current: de[1] }, { storage, exampleTitle });
    add(takeHistory(KEY, de[2], { storage, exampleTitle }) === null && storage.getItem(KEY) === null, 'Anderes System nach dem Neuladen: Verlauf nicht übernommen, Eintrag gelöscht');
  } finally {
    useLang('de');
  }
  return checks;
}

// Eingabemeldungen mit dem eingegebenen Text und der Abhilfe (statik.js issueWithValue), deutsch und englisch; die
// Folgemeldung sagt „fehlt oder ist ungültig“ (früher „fehlt“ auch bei „abc“)
function inputIssueChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const cases = () => [
    issueWithValue(tr`${'F2'}: Wert ${t('ist keine gültige Zahl')}.`, 'abc', 'kN'),
    issueWithValue(tr`${'F2'}: Wert ${t('ist keine gültige Zahl')}.`, '12.5 m', 'kN', numberIssue('12.5 m', 'kN')),
    issueWithValue(`P2: x ${t('fehlt')}.`, '', 'm'),
  ];
  useLang('de');
  const de = cases();
  const model = { axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], supports: [{ name: 'A', type: 'fest', x: 0, z: null }, { name: 'B', type: 'rolle', x: 6, z: null }], loads: [{ kind: 'F', dir: 'down', value: NaN, x: 3, z: null, name: 'F1' }], pivot: 'B' };
  const deWarn = renderMessages(solve(model));
  useLang('en', ...DICTS);
  const en = cases();
  const enWarn = renderMessages(solve(model));
  useLang('de');
  add(de[0] === 'F2: Wert ist keine gültige Zahl („abc“). Bitte eine Zahl in kN eingeben.'
    && de[1] === 'F2: Wert ist keine gültige Zahl („12.5 m“, Einheit passt nicht: erwartet kN). Bitte eine Zahl in kN eingeben.'
    && de[2] === 'P2: x fehlt. Bitte eine Zahl in m eingeben.', `Deutsch: ${de.join(' | ')}`);
  add(en[0] === 'F2: value is not a valid number (“abc”). Please enter a number in kN.' && en[2] === 'P2: x is missing. Please enter a number in m.' && !/[äöüÄÖÜ„]/.test(en.join(' ')), `Englisch: ${en.join(' | ')}`);
  add(deWarn.includes('F1: Wert oder Position fehlt oder ist ungültig') && enWarn.includes('F1: value or position missing or invalid'), 'Folgemeldung bei ungültigem Wert: „fehlt oder ist ungültig“ (DE und EN)');
  return checks;
}

// Texte aus der Prüfrunde vom 12.12.2026 (X7–X18): je Fund eine Prüfung auf die Ausgabe der App
function reviewTextChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const plain = (html) => String(html).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const example = (title) => EXAMPLES.find((e) => e.title.startsWith(title)).model;
  const lastOf = (model) => { const result = solve({ pivot: 'B', ...model }); return { result, forces: internalForces(result) }; };
  const tables = { profiles: PROFILES };
  // X7, X7b, X14, X18: ein Begriff je Sache im Englischen, keine holprigen Wendungen
  const banned = [/\b(the|a|·) cut\b|^Cut$/, /concentrated moment/, /\bverification\b/i, /U-section/, /\btransom\b/, /lateral-torsional/, /as usual in class/i,
    /solution steps/, /main structural members/, /at risk of cracking/, /inner support/, /counts them/, /sideways escape/, /like from a rope/,
    /decided at the connection/, /point moment force/, /\btrapezoid\b/, /support must be at least this long/, /Here \$\{0\} –/, /use case 2/];
  const hits = [];
  for (const dict of [shared, app]) for (const value of Object.values(dict)) for (const re of banned) if (re.test(value)) hits.push(`${re.source}: ${value.slice(0, 60)}`);
  add(!hits.length, `Englisch: ein Begriff je Sache (section, check, point moment, channel, rail, worked solution …)${hits.length ? ` – noch: ${hits.slice(0, 3).join(' | ')}` : ''}`);
  // X18: Aufzählung nach „Not satisfied:“ klein
  useLang('en', ...DICTS);
  const fails = failText([t('Biegung'), t('Querkraft')]);
  useLang('de');
  add(plain(fails).includes('Not satisfied: bending, shear force') && plain(failText(['Biegung'])).includes('Nicht erfüllt: Biegung'), `„Not satisfied: bending, shear force“ (Deutsch bleibt „Biegung“): ${plain(fails).trim()}`);
  // X10, X11, X8: Holzträger automatisch, „Erklärt“
  const field = example('Übung 1');
  const timber = (sls) => { const x = defaultDesign(); Object.assign(x.beam, { material: 'timber', sls }); return plain(renderDesignHtml(x, lastOf(field), { tables, explain: true }).steps); };
  const [wood, woodSls] = [timber(false), timber(true)];
  add(/Aufgerundet auf ein Vielfaches von 40 mm/.test(wood) && !/Aufgerundet auf 40 mm/.test(wood)
    && /wegen der Durchbiegung erhöht/.test(woodSls) && !/Die Höhe bestimmt hier/.test(woodSls),
    'Holz: „Aufgerundet auf ein Vielfaches von 40 mm“; „wegen der Durchbiegung erhöht“ ohne „Die Höhe bestimmt hier die Biegung“');
  add(/bis 1\.0 \(100 %\) erfüllt/.test(wood) && !/unter 1\.0/.test(wood), 'Nachweis „bis 1.0 (100 %) erfüllt“ statt „unter 1.0 (bis 100 %)“');
  const proofStepText = wood.split(/\d+ Nachweis /).pop();
  add(/Jede Zeile vergleicht Einwirkung und Widerstand/.test(proofStepText) && /Begriffe η Ausnutzung/.test(proofStepText), '„Erklärt“: Nachweis mit Satz und Begriffe-Kasten (η)');
  // X16: keine senkrechte Last → „0 kN“ ohne Richtung
  const post = plain(renderSolution(solve({ pivot: 'B', ...example('Übung 3') }), null, 2, { explain: true }));
  add(post.includes('Die senkrechten Lasten ergeben zusammen 0 kN.') && !post.includes('0.00 kN nach unten'), 'Übung 3: „Die senkrechten Lasten ergeben zusammen 0 kN.“ statt „0.00 kN nach unten“');
  // X9: Kragarm nach oben mit Grenzwert: Betrag
  const last = lastOf(field);
  const supportsX = last.result.reactions.map((r) => r.x);
  const EI = 2.1 * PROFILES.find((x) => x.n === 'IPE 300').Iy;
  const line = deflection(last.forces, supportsX, EI);
  const sls = serviceabilityChecks([{ what: 'Feld', length: line.span, max: line.max, maxUp: line.maxUp }], line.cantilevers, 400);
  const svg = renderDeflection({ line, EI, name: 'IPE 300', checks: sls.checks, gamma: 1 }, computeLayout(last.result.resolved), last.result.reactions.map((r) => [r.x, r.name]), last.forces.events.map((e) => e.x), 2);
  const cant = (svg.match(/\|?w Kragarm\|? = [^<]*/) || [''])[0];
  add(/^\|w Kragarm\| = 22\.34 (&gt;|>) 10\.00 mm$/.test(cant), `Biegelinie Kragarm nach oben: „${cant}“ (Betrag mit dem Grenzwert verglichen)`);
  // X17: Kopf der Erklärung beim Überfahren
  const family = TERMS.find((term) => term.keys && term.keys.some((k) => k instanceof RegExp));
  const eta = TERMS.find((term) => term.keys && term.keys.includes('η_t'));
  add(tipHead(family, 'B_x') === 'B<sub>x</sub>' && tipHead(eta, 'η_t') === 'η<sub>w</sub>, η<sub>t</sub>', `Kopf beim Überfahren: B_x → „${tipHead(family, 'B_x')}“, η_t → „${tipHead(eta, 'η_t')}“`);
  // X13: „✓ stimmt (Lösung: …)“
  useLang('en', ...DICTS);
  const solEn = tr`(Lösung: ${'0.00 kN'})`;
  useLang('de');
  add(solEn === '(solution: 0.00 kN)', `Eigene Lösung: „✓ stimmt (Lösung: 0.00 kN)“ / „✓ correct ${solEn}“`);
  return checks;
}

export function englishGroups() {
  return [
    { title: 'Sprache: Startwert, Deutsch unverändert, Platzhalter', source: 'shared/i18n.js', checks: i18nCoreChecks() },
    {
      title: 'Englisch: Bemessung wie BeamSmith Web (gleiche Fälle, eigene Fingerabdrücke)',
      source: 'shared/tests-i18n.js, Wörterbücher shared/i18n-en.js und js/i18n-en.js',
      checks: englishDesignChecks(DICTS, { beam: beamCaseRender, column: columnCaseRender, tension: tensionCaseRender }),
    },
    {
      title: 'Englisch: Beispiele (Lösungsweg, Meldungen, Skizze, Bemessung)',
      source: 'js/examples.js; jeder Text mit Eintrag, kein Deutsch übrig',
      checks: englishTextChecks(DICTS, EXAMPLES.map((example) => ({ title: `${example.id}: ${example.title}`, render: () => exampleOutputs(example) }))),
    },
    // gemeinsame Bedienung (Prüfrunde 2): hier eingehängt, damit tests.html und tools/run-web-tests.mjs sie ohne
    // Änderung an js/tests.js mitnehmen
    ...shellGroups(),
    { title: 'Sprachwechsel: Verlauf für ↶/↷ mit den Beispielen dieser App', source: 'js/app.js (stashHistoryForReload, takeCarriedHistory), shared/i18n.js', checks: historyCarryAppChecks() },
    { title: 'Texte der Prüfrunde 12.12.: Begriffe, Aufrunden, Nachweis, Kragarm, Erklärung', source: 'shared/i18n-en.js, js/i18n-en.js, js/design-ui.js, js/solution.js, shared/diagrams.js, shared/term-tips.js', checks: reviewTextChecks() },
    { title: 'Eingabemeldungen: eingegebener Text und Abhilfe', source: 'js/statik.js (issueWithValue), js/app.js (showInputIssues)', checks: inputIssueChecks() },
    { title: 'Beispielauswahl: Übungen, Lernaufgaben, Prüfungen, Trapez- und Dreieckslasten', source: 'js/examples.js (EXAMPLE_GROUPS)', checks: exampleGroupChecks() },
    { title: 'Erklärung beim Überfahren: gegebene Lasten ungerundet, „=“ nur wenn es aufgeht (R-A3)', source: 'js/solution.js (shownSign, forceText, shownForce)', checks: termSignChecks() },
  ];
}
