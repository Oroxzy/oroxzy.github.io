// Tests der eigenen Rechnung ohne Werte aus gekauften Tabellenwerken – die Prüfungen stehen in shared/ und sind in
// beiden Apps gleich; hier nur die Daten von StatiCulator (Profile in cm, für die Prüfungen in mm). Der Vergleich mit
// SZS C4, C5 und den Holzbautabellen läuft privat im BeamSmith-Repo (tools/abgleich-tabellen.mjs).
import { PROFILES } from '../data/profiles.js';
import { TIMBER } from './bemessung.js';
import { formulaChecks, sourceChecks } from '../shared/tests-tables.js';
import * as sources from '../shared/sources.js';
import { spanChecks } from '../shared/tests-span.js';
import { steelSectionChecks, steelBucklingChecks } from '../shared/tests-steel.js';
import { timberValueChecks } from '../shared/tests-timber.js';
import { flashChecks } from '../shared/tests-flash.js';
import { stepsChecks, parserChecks, indexChecks, equilibriumChecks, roundingChecks, selfCheckChecks } from '../shared/tests-steps.js';
import { solutionChecks } from '../shared/tests-solution.js';
import { solve, internalForces } from './statik.js';
import { renderSolution } from './solution.js';
import { judgeValue } from './self-check.js';
import { EXAMPLES } from './examples.js';
import { evaluateEntries } from '../shared/self-check.js';

// Negative Zahlen im Text (ausserhalb der Formeln) mit echtem Minus „−“, nicht mit Bindestrich: Lösungsweg aller
// Beispiele in allen Stufen (Momententabelle, Werte-Tabelle, Erklärsätze) und „Eigene Lösung prüfen“ (richtig: …)
function minusChecks() {
  const bad = [];
  let parts = 0;
  for (const example of EXAMPLES) {
    const result = solve(example.model);
    if (!result.ok) continue;
    const forces = internalForces(result);
    for (const options of [{}, { explain: true }, { exam: true }]) {
      parts++;
      // Formeln (ohne Browser als <code>) und Attribute zählen nicht
      const text = renderSolution(result, forces, 2, options).replace(/<code>[\s\S]*?<\/code>/g, '').replace(/<[^>]*>/g, ' ');
      const hit = text.match(/(^|[\s(\/=:])-\d/);
      if (hit) bad.push(`${example.id}: …${text.slice(Math.max(0, hit.index - 30), hit.index + 12).trim()}…`);
    }
  }
  // Begriffe der Familie: „Lagerkraft/Lagerkräfte“ statt „Reaktion(en)“, „senkrecht/waagrecht“ statt „vertikal/horizontal“
  const words = [];
  for (const example of EXAMPLES) {
    const result = solve(example.model);
    if (!result.ok) continue;
    const text = renderSolution(result, internalForces(result), 2, { explain: true }).replace(/<code>[\s\S]*?<\/code>/g, '').replace(/<[^>]*>/g, ' ');
    for (const m of text.matchAll(/\b(Reaktion\w*|vertikal\w*|horizontal(?!kr|la)\w*)/g)) words.push(`${example.id}: ${m[0]}`);
  }
  const terms = { ok: !words.length, text: `Erklärt, alle Beispiele: „Lagerkraft“ und „senkrecht/waagrecht“${words.length ? ` – noch: ${[...new Set(words)].slice(0, 5).join(', ')}` : ''}` };
  const verdict = evaluateEntries([{ key: 'm', value: -12.5, unit: 'kNm' }], { m: '12.5' }, { checked: true, shown: true }).verdicts.m;
  return [
    terms,
    { ok: parts > 30 && !bad.length, text: `Lösungsweg von ${parts / 3} Beispielen in drei Stufen: negative Zahlen im Text mit „−“${bad.length ? ` – Bindestrich: ${bad.slice(0, 3).join('; ')}` : ''}` },
    { ok: verdict && verdict.solution === '−12.50 kNm', text: `Eigene Lösung prüfen: Lösung „${verdict && verdict.solution}“ mit „−“ (soll „−12.50 kNm“)` },
  ];
}

export function tableGroups() {
  const profiles = PROFILES.map((p) => ({
    ...p,
    A: p.A * 1e2,
    Iy: p.Iy * 1e4,
    Iz: p.Iz * 1e4,
    Wy: p.Wy * 1e3,
    Wz: p.Wz * 1e3,
    Wply: p.Wply * 1e3,
    Wplz: p.Wplz * 1e3,
    iy: p.iy * 10,
    iz: p.iz * 10,
    Avz: p.Avz * 1e2,
  }));
  return [
    { title: 'Seitenangaben C4, C5, HBT (zum Nachschlagen)', source: 'Zitate aus den Musterlösungen der Bauschule (shared/sources.js), nur Seitenzahlen', checks: sourceChecks(sources, PROFILES) },
    { title: 'Näherungsformeln der Profiltabellen', source: 'Doppel-T mit Ausrundung (EN 10365) gegen shared/steel-sections.js', checks: formulaChecks() },
    { title: 'Lager und Lasten nur auf dem Träger', source: 'shared/span.js', checks: spanChecks() },
    { title: 'Eigene Rechnung: Querschnittswerte aus der Geometrie', source: 'shared/steel-sections.js – geschlossene Formeln, EN 10219-2 Anhang B, Profiltabelle der App = eigene Rechnung', checks: steelSectionChecks(profiles) },
    { title: 'Eigene Rechnung: Knickwiderstand Stahl', source: 'shared/steel-buckling.js – SIA 263 Figur 7, EN 1993-1-1 6.3.1, EN 1993-1-5 4.4', checks: steelBucklingChecks() },
    { title: 'Eigene Rechnung: Holz', source: 'shared/timber-values.js – EN 338:2016, EN 14080:2013, SIA 265 (γ_M, Festwerte f_v,d und f_c,90,d, k_c)', checks: timberValueChecks(TIMBER) },
    { title: 'Aufleuchten: was hat sich geändert', source: 'shared/flash.js (gleich in beiden Apps)', checks: flashChecks() },
    { title: 'Lösungsweg: echtes Minuszeichen und Begriffe der Familie', source: 'js/solution.js, shared/self-check.js (label aus shared/format.js)', checks: minusChecks() },
    { title: 'Lösungsweg: Umbruch der Formeln', source: 'shared/steps.js (gleich in beiden Apps)', checks: stepsChecks() },
    { title: 'Zahlen lesen: Einheit, Minus, Tausender', source: 'shared/format.js parseNumber, numberIssue, grouped (alle Apps)', checks: parserChecks() },
    { title: 'Namen mit Index in Skizze und Flächen', source: 'shared/format.js indexName, indexParts, svgIndexText (alle Apps)', checks: indexChecks() },
    { title: 'Gleichgewicht: ΣH, ΣM, ΣV', source: 'shared/steps.js (gemeinsamer Baustein, auch für Fachwerker)', checks: equilibriumChecks() },
    { title: 'Rundung: „=“ oder „≈“', source: 'shared/steps.js relation, sumRelation, roundingNote, breakBeforeRelations', checks: roundingChecks() },
    { title: 'Eigene Lösung prüfen: Einheit im Feld, ungültige Eingabe, Gruppen', source: 'shared/self-check.js (Aufbau wie Fachwerker)', checks: selfCheckChecks() },
    { title: 'Lösungsweg und eigene Lösung: Fälle aus der Prüfrunde', source: 'shared/tests-solution.js (gleiche Erwartung in beiden Apps)', checks: solutionChecks({ solve, internalForces, renderSolution, judgeValue }) },
  ];
}
