// Welche Module der Start braucht und welche erst die jeweilige Berechnung – die einzige Stelle dafür.
//   js/app.js                     lädt mit loadMode(mode), was der offenen Berechnung fehlt, die übrigen in Ruhe danach
//   tools/stamp-web-version.mjs   schreibt modulepreload in index.html nur für den Start: app.js und START_MODE samt
//                                 allem, was sie fest importieren
// Import-Map (index.html) und Offline-Speicher (sw.js) führen weiterhin alle Module.
//
// Je Berechnung stehen hier auch Module, die ein anderes der Liste ohnehin fest importiert (Meldungen, Skizzen,
// Tabellen): So kommen alle miteinander und nicht in mehreren Runden nacheinander. js/tests-modules.js prüft, dass
// keines fehlt und dass der Start keine Module anderer Berechnungen lädt.
// Neues Modul nur für eine Berechnung: hier eintragen und nirgends im Start fest importieren.

// Berechnung einer neuen Aufgabe (examples.js, model.js emptyModel): Ihre Module gehören zum Start
export const START_MODE = 'earth';

// Skizze und Lösungsweg: gemeinsame Teile, die jede Berechnung braucht (Stile, Skizzen-Knöpfe)
const SHARED = ['./figure.js', './solution.js'];
const EARTH = ['./earth-pressure.js', ...SHARED];

export const MODE_MODULES = {
  earth: EARTH,
  atRest: EARTH,
  sheetPile: [...EARTH, './sheet-pile.js', './anchored-wall.js', './messages-sheet.js', './kap8-table.js', './profiles.js', './solution-sheet.js', './solution-sketch-sheet.js', './solution-anchored.js', './solution-sketch-anchored.js'],
  wall: [...EARTH, './retaining-wall.js', './messages-wall.js', './solution-wall.js', './solution-sketch-wall.js'],
  slope: [...SHARED, './slope.js', './messages-slope.js', './slope-figure.js', './solution-slope.js'],
  footing: [...SHARED, './footing.js', './messages-footing.js', './footing-figure.js', './solution-footing.js'],
};
