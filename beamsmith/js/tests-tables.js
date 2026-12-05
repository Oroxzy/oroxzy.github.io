// Tests der eigenen Rechnung ohne Werte aus gekauften Tabellenwerken – die Prüfungen stehen in shared/ und sind in
// beiden Apps gleich; hier nur die Daten von BeamSmith (Profile schon in mm). Der Vergleich mit SZS C4, C5 und den
// Holzbautabellen läuft privat (tools/abgleich-tabellen.mjs).
import { PROFILES } from '../data/profiles.js';
import { TIMBER_CLASSES } from './bemessung.js';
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

export function tableGroups() {
  return [
    { title: 'Seitenangaben C4, C5, HBT (zum Nachschlagen)', source: 'Zitate aus den Musterlösungen der Bauschule (shared/sources.js), nur Seitenzahlen', checks: sourceChecks(sources, PROFILES) },
    { title: 'Näherungsformeln der Profiltabellen', source: 'Doppel-T mit Ausrundung (EN 10365) gegen shared/steel-sections.js', checks: formulaChecks() },
    { title: 'Lager und Lasten nur auf dem Träger', source: 'shared/span.js', checks: spanChecks() },
    { title: 'Eigene Rechnung: Querschnittswerte aus der Geometrie', source: 'shared/steel-sections.js – geschlossene Formeln, EN 10219-2 Anhang B, Profiltabelle der App = eigene Rechnung', checks: steelSectionChecks(PROFILES) },
    { title: 'Eigene Rechnung: Knickwiderstand Stahl', source: 'shared/steel-buckling.js – SIA 263 Figur 7, EN 1993-1-1 6.3.1, EN 1993-1-5 4.4', checks: steelBucklingChecks() },
    { title: 'Eigene Rechnung: Holz', source: 'shared/timber-values.js – EN 338:2016, EN 14080:2013, SIA 265 (γ_M, Festwerte f_v,d und f_c,90,d, k_c)', checks: timberValueChecks(TIMBER_CLASSES) },
    { title: 'Aufleuchten: was hat sich geändert', source: 'shared/flash.js (gleich in beiden Apps)', checks: flashChecks() },
    { title: 'Lösungsweg: Umbruch der Formeln', source: 'shared/steps.js (gleich in beiden Apps)', checks: stepsChecks() },
    { title: 'Zahlen lesen: Einheit, Minus, Tausender', source: 'shared/format.js parseNumber, numberIssue, grouped (alle Apps)', checks: parserChecks() },
    { title: 'Namen mit Index in Skizze und Flächen', source: 'shared/format.js indexName, indexParts, svgIndexText (alle Apps)', checks: indexChecks() },
    { title: 'Gleichgewicht: ΣH, ΣM, ΣV', source: 'shared/steps.js (gemeinsamer Baustein, auch für Fachwerker)', checks: equilibriumChecks() },
    { title: 'Rundung: „=“ oder „≈“', source: 'shared/steps.js relation, sumRelation, roundingNote, breakBeforeRelations', checks: roundingChecks() },
    { title: 'Eigene Lösung prüfen: Einheit im Feld, ungültige Eingabe, Gruppen', source: 'shared/self-check.js (Aufbau wie Fachwerker)', checks: selfCheckChecks() },
    { title: 'Lösungsweg und eigene Lösung: Fälle aus der Prüfrunde', source: 'shared/tests-solution.js (gleiche Erwartung in beiden Apps)', checks: solutionChecks({ solve, internalForces, renderSolution, judgeValue }) },
  ];
}

