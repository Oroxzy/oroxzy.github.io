// Englisch (BeamSmith Web): die gemeinsamen Bemessungsfälle wie StatiCulator Web (shared/tests-i18n.js) und alles,
// was ohne Browser entsteht – Lösungsweg und Meldungen aller Beispiele (Übersicht und Erklärt), Bemessung (Träger
// und Stütze) zu jedem Beispiel, Skizze. Prüft: jeder Text hat einen Eintrag, kein Deutsch übrig. Die Oberfläche
// selbst (index.html, js/app.js) prüft tools/i18n-check.mjs: jeder umhüllte Text hat einen Eintrag.
import shared from '../shared/i18n-en.js';
import app from './i18n-en.js';
import { t } from '../shared/i18n.js';
import { englishDesignChecks, englishTextChecks, i18nCoreChecks } from '../shared/tests-i18n.js';
import { beamCaseRender, columnCaseRender, tensionCaseRender } from './tests-bemessung.js';
import { EXAMPLES } from './examples.js';
import { solve, internalForces, resolveModel } from './statik.js';
import { renderSolution, renderMessages } from './solution.js';
import { renderFigure } from './figure.js';
import { renderDesignHtml, defaultDesign } from './design-ui.js';
import { buildLibrary } from './bemessung.js';
import { PROFILES, SOURCES } from '../data/profiles.js';
import { shellGroups } from '../shared/tests-shell.js';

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
  ];
}
