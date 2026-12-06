// Englisch (BeamSmith Web): die gemeinsamen Bemessungsfälle wie StatiCulator Web (shared/tests-i18n.js) und alles,
// was ohne Browser entsteht – Lösungsweg und Meldungen aller Beispiele (Übersicht und Erklärt), Bemessung (Träger
// und Stütze) zu jedem Beispiel, Skizze. Prüft: jeder Text hat einen Eintrag, kein Deutsch übrig. Die Oberfläche
// selbst (index.html, js/app.js) prüft tools/i18n-check.mjs: jeder umhüllte Text hat einen Eintrag.
import shared from '../shared/i18n-en.js';
import app from './i18n-en.js';
import { t, useLang, stashHistory, takeHistory } from '../shared/i18n.js';
import { englishDesignChecks, englishTextChecks, i18nCoreChecks } from '../shared/tests-i18n.js';
import { beamCaseRender, columnCaseRender, tensionCaseRender } from './tests-bemessung.js';
import { EXAMPLES } from './examples.js';
import { solve, internalForces, resolveModel } from './statik.js';
import { renderSolution, renderMessages } from './solution.js';
import { renderFigure } from './figure.js';
import { renderDesignHtml, defaultDesign } from './design-ui.js';
import { buildLibrary } from './bemessung.js';
import { PROFILES, SOURCES } from '../data/profiles.js';
import { shellGroups, memoryStorage } from '../shared/tests-shell.js';

const DICTS = [shared, app];
let library = null;
const tables = () => ({ library: library || (library = buildLibrary(PROFILES, SOURCES)) });

function exampleOutputs(example) {
  const model = { pivot: 'B', ...example.model };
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
    const out = renderDesignHtml(design, { result, forces }, { tables: tables(), model, explain: true });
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
  const KEY = 'beamsmith-web-history-tab';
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

export function englishGroups() {
  return [
    { title: 'Sprache: Startwert, Deutsch unverändert, Platzhalter', source: 'shared/i18n.js', checks: i18nCoreChecks() },
    {
      title: 'Englisch: Bemessung wie StatiCulator Web (gleiche Fälle, eigene Fingerabdrücke)',
      source: 'shared/tests-i18n.js, Wörterbücher shared/i18n-en.js und js/i18n-en.js',
      checks: englishDesignChecks(DICTS, { beam: beamCaseRender, column: columnCaseRender, tension: tensionCaseRender }),
    },
    {
      title: 'Englisch: Beispiele (Lösungsweg, Meldungen, Skizze, Bemessung)',
      source: 'js/examples.js; jeder Text mit Eintrag, kein Deutsch übrig',
      checks: englishTextChecks(DICTS, EXAMPLES.map((example) => ({ title: `${example.id}: ${example.title}`, render: () => exampleOutputs(example) }))),
    },
    // gemeinsame Bedienung (Prüfrunde 2: Sprache, Farbschema, Kopfzeile, neue Version) wie StatiCulator Web: hier
    // eingehängt, damit tests.html und tools/run-web-tests.mjs sie ohne Änderung an js/tests.js mitnehmen
    ...shellGroups(),
    { title: 'Sprachwechsel: Verlauf für ↶/↷ mit den Beispielen dieser App', source: 'js/app.js (stashHistoryForReload, takeCarriedHistory), shared/i18n.js', checks: historyCarryAppChecks() },
  ];
}
