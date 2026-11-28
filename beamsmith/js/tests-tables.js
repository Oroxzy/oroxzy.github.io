// Abgleich der Tabellenwerte (C5, C4, HBT) mit eigener Rechnung – die Prüfungen stehen in shared/tests-tables.js
// und sind in beiden Apps gleich; hier nur die Daten von BeamSmith (Profile schon in mm).
import { PROFILES } from '../data/profiles.js';
import { GRIDS, TABLE } from '../data/c4.js';
import { TIMBER_CLASSES, timberReduction } from './bemessung.js';
import { sectionChecks, bucklingChecks, timberChecks, sourceChecks } from '../shared/tests-tables.js';
import * as sources from '../shared/sources.js';
import { spanChecks } from '../shared/tests-span.js';

export function tableGroups() {
  const profiles = PROFILES.map((p) => ({ ...p, t: p.t || (['RRW', 'RRK'].includes(p.f) ? p.tw : undefined) }));
  return [
    { title: 'Abgleich C5: Querschnittswerte aus der Geometrie', source: 'Doppel-T-Profile IPE, HEA, HEB, HEM (Formeln der Profiltabellen)', checks: sectionChecks(profiles) },
    { title: 'Abgleich C4: Knickwiderstände mit der Formel', source: 'SIA 263, Knickspannungskurven; Klasse 4 mit wirksamer Fläche nur in der Tabelle', checks: bucklingChecks(profiles, GRIDS, TABLE) },
    { title: 'Abgleich HBT: Festigkeiten und Knickbeiwert', source: 'EN 338 und EN 14080 durch γ_M; SIA 265 (265.30/31)', checks: timberChecks(TIMBER_CLASSES, (lambdaRel, betaC) => ({ kc: timberReduction(lambdaRel, betaC) })) },
    { title: 'Seitenangaben C4, C5, HBT', source: 'Zitate aus den Musterlösungen der Bauschule (shared/sources.js)', checks: sourceChecks(sources, GRIDS, TABLE, profiles) },
    { title: 'Lager und Lasten nur auf dem Träger', source: 'shared/span.js', checks: spanChecks() },
  ];
}
