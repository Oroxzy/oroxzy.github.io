// Oberfläche von Grundbauer Web: Eingaben links, Ergebnisse rechts. Rechnet bei jeder Eingabe neu.
// Die Fachmodule (earth-pressure.js, sheet-pile.js, retaining-wall.js, erdinator-file.js, figure.js, solution.js)
// werden dynamisch geladen; fehlt eines, zeigt die Seite an seiner Stelle einen Platzhalter.
// Alles, was ohne DOM auskommt (Link, Datei, Verlauf, Moduswechsel, Ergebnis-HTML, Meldungen), ist exportiert und wird
// in js/tests-ui.js geprüft. Die Seite selbst startet erst ganz unten (init), und nur im Browser.
//
// Schnittstellen zu den Modulen der Phase 2:
//   drawFigure(model, ep, extra, view)  extra = { sheetPile, wall } (Ergebnisse oder null),
//       view = { width, decimals, pressure, print, cover, lang, style, colorOf(layerId) → 1…8 (CSS --gb-layer-N) }
//   renderSolution(model, ep, extra, { mode, decimals, lang })  mode = 'overview' | 'exam' | 'explain'
import {
  MODES, STEELS, LIMITS, clone, nextId, activeLayers, passiveLayers, layerNumber, wallSuggestion, emptyModel,
  sanitizeModel, inputIssues, modelKey, blocksStructure, SKETCH_STYLES, DEFAULT_SKETCH_STYLE, WALL_CM_FIELDS,
} from './model.js';
import { EXAMPLES } from './examples.js';
import { L, lang, setLanguage, onLanguageChange, applyTexts } from './i18n.js';
import './shared-lang.js';
import { initLangSwitch } from '../shared/i18n.js';
import { message } from './messages.js';
import { verdictTexts, fixedUp } from './verdict.js';
import { parseNumber, readNumber, plain, escapeHtml, fixed } from '../shared/format.js';
import { enhanceSteps } from '../shared/step-list.js';
import { beforeRender, afterRender, forgetSteps } from './solution-ui.js';
import { initZoom, initModeSwitch, initJumpBar, initTheme, relabelPrefs } from '../shared/ui-prefs.js';
import { initHeader } from '../shared/header.js';
import { initServiceWorker } from '../shared/sw-update.js';
import { exportImage, EXPORT_WIDTH } from '../shared/export-image.js';
import { flash, toast } from '../shared/flash.js';
import { initSelfCheck, updateSelfCheck, clearSelfCheck, isCovered } from './self-check.js';
import { suggestSlope, suggestFooting, suggestWall, suggestFootingDepth, suggestEmbedment } from './suggest.js';
import { initPhotoImport, resetImport } from '../shared/photo-import.js';
import { PHOTO_APP, isPhotoTask, photoTaskModel } from './photo-task.js';
import {
  createWallEditor, wallLinks, keepWallLinks, applyWallValue, equalizeWall, wallFieldGroups, wallDimName,
  wallDimSymbolHtml, wallAxisName, wallAxisNote, wallVisibleKeys, wallPath, wallKeyOfPath, wallUnit, setWallShape, WALL_SHAPES,
} from './wall-editor.js';

export const STORAGE_KEY = 'grundbauer-web-model-v1';
export const RECENT_KEY = 'grundbauer-web-recent';
export const NAME_KEY = 'grundbauer-web-name';
// Farbschema: gemeinsamer Schlüssel baustatik-web-theme (shared/ui-prefs.js); der alte eigene wird einmal übernommen
export const OLD_THEME_KEY = 'grundbauer-web-theme';
export const WIDE_KEY = 'grundbauer-web-wide';
export const SPLIT_KEY = 'grundbauer-web-wide-split';
export const RECENT_MAX = 6;
export const APP_NAME = 'Grundbauer';
export const FORMAT_VERSION = 1; // Version von Datei (.json) und Link; neuere lehnt die App ab
export const MAX_FILE_BYTES = 2097152; // wie .erdinator (erdinator-file.js MAX_BYTES)
export const LAYER_COLORS = 8; // CSS --gb-layer-1 … --gb-layer-8
const TEXT_INPUT_TYPES = ['text', 'search', 'number', 'email', 'url', 'tel', 'password'];
// Feld der Aufgabe (Titel oder Eingabe mit data-path in den Eingabekarten): Rückgängig gehört dem Verlauf der App
const isTaskField = (element) => !!element && typeof element.matches === 'function'
  && (element.id === 'titleInput' || element.matches('.inputs [data-path]'));

// ---------------------------------------------------------------- Texte der Oberfläche (data-l10n in index.html)

export const UI_TEXTS = {
  pageTitle: ['Grundbauer – Erddruck, Spundwand, Stützmauer, Böschung und Fundament mit Lösungsweg', 'Grundbauer – earth pressure, sheet pile, retaining walls, slopes and footings with worked solutions'],
  homeLink: ['← Alle Tools', '← All tools'],
  homeLinkTip: ['Zur Übersicht aller Tools', 'To the overview of all tools'],
  subtitle: ['Erddruck, Spundwand, Stützmauer, Böschung, Fundament', 'Earth pressure, sheet pile, retaining wall, slope, footing'],
  example: ['Beispiel', 'Example'],
  recent: ['Zuletzt', 'Recent'],
  recentTip: ['Zuletzt bearbeitete Aufgaben (im Browser gespeichert)', 'Recently edited tasks (stored in the browser)'],
  menu: ['Menü', 'Menu'],
  menuTip: ['Zuletzt, Neu, Link, Speichern, Öffnen, Drucken, Schriftgrösse, Sprache und Farbschema', 'Recent, new, link, save, open, print, font size, language and colour scheme'],
  navLabel: ['Datei und Ansicht', 'File and view'],
  skipFigure: ['Zur Skizze', 'Skip to sketch'],
  skipResult: ['Zum Ergebnis', 'Skip to result'],
  new: ['Neu', 'New'],
  newTip: ['Neu: leere Aufgabe beginnen – ↶ holt den bisherigen Stand zurück', 'New: start an empty task – ↶ brings back the previous state'],
  undo: ['Rückgängig', 'Undo'],
  undoTip: ['Rückgängig (Strg+Z)', 'Undo (Ctrl+Z)'],
  redo: ['Wiederholen', 'Redo'],
  redoTip: ['Wiederholen (Strg+Y)', 'Redo (Ctrl+Y)'],
  share: ['Link kopieren', 'Copy link'],
  shareShort: ['Link', 'Link'],
  shareTip: ['Link mit der ganzen Aufgabe in die Zwischenablage kopieren', 'Copy a link containing the whole task to the clipboard'],
  save: ['Speichern', 'Save'],
  saveTip: ['Als Datei speichern (.json mit allen Angaben, oder .erdinator für die Desktop-App Erdinator)', 'Save as a file (.json with all details, or .erdinator for the Erdinator desktop app)'],
  saveJson: ['.json – mit allen Angaben von Grundbauer', '.json – with all Grundbauer details'],
  saveErdinator: ['.erdinator – für die Desktop-App Erdinator', '.erdinator – for the Erdinator desktop app'],
  open: ['Öffnen', 'Open'],
  openTip: ['Gespeicherte Datei öffnen (.json oder .erdinator)', 'Open a saved file (.json or .erdinator)'],
  // Foto-Import (shared/photo-import.js, js/photo-task.js); Texte wie in StatiCulator und BeamSmith
  photo: ['Aus Foto', 'From photo'],
  photoTip: ['Aufgabe von einem Foto übernehmen (KI)', 'Take the task from a photo (AI)'],
  photoTitle: ['Aufgabe aus Foto', 'Task from photo'],
  photoHelp: ['Foto der Grundbau-Aufgabe wählen, aufnehmen, hineinziehen oder einen Bildschirmausschnitt mit Strg+V einfügen. Die KI (Claude) erkennt die Aufgabe und überträgt Schichten, Masse und Lasten in die Eingabe; danach bitte alle Werte prüfen.',
    'Choose, take or drag in a photo of the geotechnical task, or paste a screenshot with Ctrl+V. The AI (Claude) recognises the task and transfers layers, dimensions and loads into the input; please check all values afterwards.'],
  photoPick: ['Foto wählen, hineinziehen oder mit Strg+V einfügen …', 'Choose a photo, drag it here or paste it with Ctrl+V …'],
  photoPreviewAlt: ['Gewähltes Foto', 'Chosen photo'],
  photoHint: ['Hinweis an die KI (optional)', 'Note to the AI (optional)'],
  photoHintPlaceholder: ['z. B. nur Aufgabe 2, Bemessung nach SIA 267', 'e.g. only task 2, design to SIA 267'],
  photoCancel: ['Abbrechen', 'Cancel'],
  photoRun: ['Auswerten', 'Analyse'],
  importTitle: ['Aus Foto übernommen – bitte prüfen', 'Imported from photo – please check'],
  importText: ['Aufgabe, Schichten und Werte mit dem Blatt vergleichen und Fehler direkt in der Eingabe korrigieren. ↶ holt den vorherigen Stand zurück.',
    'Compare the task, layers and values with the sheet and correct mistakes directly in the input. ↶ brings back the previous state.'],
  importLost: ['Nicht übernommen oder ergänzt', 'Not adopted or added'],
  importClose: ['Hinweis schliessen', 'Close note'],
  importCloseTip: ['Schliessen', 'Close'],
  photoRef: ['Originalfoto', 'Original photo'],
  photoRefHint: ['zum Vergleichen mit der Skizze · Klick aufs Bild vergrössert', 'for comparison with the sketch · click the image to enlarge'],
  photoRefClose: ['Foto ausblenden', 'Hide photo'],
  photoRefAlt: ['Originalfoto der Aufgabe', 'Original photo of the task'],
  print: ['Drucken', 'Print'],
  printTip: ['Drucken oder als PDF speichern', 'Print or save as PDF'],
  wide: ['Breitbild', 'Wide view'],
  wideTip: ['Breitbild: Ergebnisse und Lösungsweg rechts neben der Skizze – Eingabe, Skizze und Ergebnisse nebeneinander (für breite Bildschirme)', 'Wide view: results and worked solution to the right of the sketch – input, sketch and results side by side (for wide screens)'],
  wideTipOff: ['Breitbild aus: alles wieder untereinander', 'Wide view off: everything stacked again'],
  wideOn: ['Breitbild: Eingabe, Skizze und Ergebnisse nebeneinander.', 'Wide view: input, sketch and results side by side.'],
  wideOff: ['Breitbild aus: alles wieder untereinander.', 'Wide view off: everything stacked again.'],
  wideSplit: ['Grenze zwischen Skizze und Ergebnissen verschieben', 'Move the boundary between sketch and results'],
  wideSplitTip: ['Grenze verschieben – Pfeiltasten; Pos1 oder Doppelklick: zurücksetzen', 'Move the divider – arrow keys; Home or double-click: reset'],
  wideSplitReset: ['Skizze und Ergebnisse wieder in der Standardbreite.', 'Sketch and results back to the default width.'],
  themeTip: ['Farbschema: automatisch, hell oder dunkel', 'Colour scheme: automatic, light or dark'],
  jumpTo: ['Springen zu', 'Jump to'],
  jumpInputs: ['Eingabe', 'Input'],
  jumpFigure: ['Skizze', 'Sketch'],
  jumpEarth: ['Erddruck', 'Earth pressure'],
  jumpSheet: ['Spundwand', 'Sheet pile'],
  jumpWall: ['Stützmauer', 'Retaining wall'],
  jumpSlope: ['Böschung', 'Slope'],
  jumpFooting: ['Fundament', 'Footing'],
  jumpSolution: ['Lösung', 'Solution'],
  printTask: ['Aufgabe', 'Task'],
  printName: ['Name', 'Name'],
  printDate: ['Datum', 'Date'],
  inputs: ['Eingabe', 'Input'],
  task: ['Aufgabe', 'Task'],
  modeLabel: ['Berechnung wählen', 'Choose the calculation'],
  modeEarth: ['Erddruck', 'Earth pressure'],
  modeEarthTip: ['Erddruck aktiv und – mit Einbindetiefe – passiv, Wasserdruck, Kräfteparallelogramm', 'Active and – with an embedment depth – passive earth pressure, water pressure, parallelogram of forces'],
  modeAtRest: ['Ruhedruck', 'At rest'],
  modeAtRestTip: ['Ruhedruck mit K₀ = 1 − sin φ, ohne passive Seite', 'Earth pressure at rest with K₀ = 1 − sin φ, without a passive side'],
  modeSheet: ['Spundwand', 'Sheet pile'],
  modeSheetTip: ['Spundwand unverankert oder einfach verankert, mit hydraulischem Grundbruch', 'Sheet pile wall, cantilever or with one anchor, with hydraulic heave'],
  modeWall: ['Stützmauer', 'Retaining wall'],
  modeWallTip: ['Stützmauer: Kippen, Gleiten, Sohldruck, Setzung', 'Retaining wall: overturning, sliding, bearing pressure, settlement'],
  modeSlope: ['Böschung', 'Slope'],
  modeSlopeTip: ['Böschung: unendliche Böschung, Starrkörper, Gleitkreis nach Bishop und wahlweise freie Gleitfläche nach Spencer', 'Slope: infinite slope, rigid body, slip circle by Bishop and optionally a free slip surface by Spencer'],
  modeFooting: ['Fundament', 'Footing'],
  modeFootingTip: ['Tragfähigkeit (Grundbruch) und Setzung eines Streifen- oder Einzelfundaments', 'Bearing capacity (bearing failure) and settlement of a strip or pad footing'],
  titlePlaceholder: ['Titel (optional)', 'Title (optional)'],
  titleAria: ['Titel der Aufgabe', 'Title of the task'],
  namePlaceholder: ['Dein Name (steht im Ausdruck)', 'Your name (shown on the printout)'],
  nameAria: ['Dein Name', 'Your name'],
  general: ['Allgemein', 'General'],
  generalHelp: ['Tiefen zählen ab Oberkante Gelände der Erdseite nach unten. GWS leer = kein Grundwasser.', 'Depths are measured downwards from ground level on the retained side. GWL empty = no groundwater.'],
  passive: ['Einbindung und passive Seite', 'Embedment and passive side'],
  layers: ['Bodenschichten', 'Soil layers'],
  sheetInput: ['Spundwand', 'Sheet pile wall'],
  coefTitle: ['Beiwerte α, β, δ', 'Coefficients α, β, δ'],
  hydTitle: ['Hydraulischer Grundbruch', 'Hydraulic heave'],
  sigmaTitle: ['Zulässige Spannung σ je Stahlsorte', 'Permissible stress σ per steel grade'],
  wallInput: ['Stützmauer', 'Retaining wall'],
  wallSuggest: ['Vorschlagswerte', 'Suggested values'],
  wallSuggestTip: ['Übliche Abmessungen aus der Wandhöhe H vorschlagen (auf 5 cm gerundet)', 'Suggest usual dimensions from the wall height H (rounded to 5 cm)'],
  wallHelp: ['Masse in cm. Sporn links (Luftseite), Ferse rechts (Erdseite). In der Zeichnung an den Griffen ziehen oder eine Masszahl anklicken.', 'Dimensions in cm. Toe on the left (open side), heel on the right (retained side). In the drawing, drag the handles or click a dimension.'],
  wallChecks: ['Nachweise', 'Checks'],
  wallFactors: ['Teilsicherheitsbeiwerte', 'Partial safety factors'],
  display: ['Darstellung', 'Display'],
  decimals: ['Dezimalstellen', 'Decimal places'],
  pressure: ['Druckanzeige', 'Pressure display'],
  pressureTip: ['Darstellung der Druckflächen in der Skizze', 'How the pressure areas are drawn in the sketch'],
  pressureNormal: ['normal', 'normal'],
  pressureOverlay: ['überlagert (aktiv − passiv)', 'superimposed (active − passive)'],
  pressureCohesion: ['Kohäsion integriert', 'cohesion included'],
  figureTitle: ['Skizze', 'Sketch'],
  figureAria: ['Skizze: Geländeschnitt mit Bodenschichten, Wand und Grundwasserspiegel', 'Sketch: ground section with soil layers, wall and groundwater level'],
  figureAriaSlope: ['Skizze: Böschung mit Bodenschichten, Gleitfläche und Grundwasserspiegel', 'Sketch: slope with soil layers, slip surface and groundwater level'],
  figureAriaFooting: ['Skizze: Fundament mit Lasten, Bodenschichten und Grundwasserspiegel', 'Sketch: footing with loads, soil layers and groundwater level'],
  exportImage: ['Bild speichern', 'Save image'],
  exportTip: ['Skizze als Bild speichern (für Berichte und Abgaben)', 'Save the sketch as an image (for reports and assignments)'],
  exportPng: ['PNG – Bild für Word und Abgabe', 'PNG – image for Word and assignments'],
  exportSvg: ['SVG – Vektor, beliebig gross', 'SVG – vector, any size'],
  // Menü „Stil“ der Skizze (model.view.style) und Zoom der Skizze (nur am Bildschirm, nicht im Modell)
  style: ['Stil', 'Style'],
  styleTip: ['Zeichenstil der Skizze: einfach, schraffiert, Lehrbuch, Sepia oder Tusche (gilt auch für Druck und Bild)', 'Drawing style of the sketch: simple, hatched, textbook, sepia or ink (also used for printing and images)'],
  styleGroup: ['Stil der Skizze', 'Sketch style'],
  styleSimple: ['Einfach', 'Simple'],
  styleSimpleHint: ['Farbflächen', 'colour fills'],
  styleHatch: ['Schraffur', 'Hatched'],
  styleHatchHint: ['farbig, Bodensignaturen wie im Lehrbuch', 'in colour, soil symbols as in a textbook'],
  styleBook: ['Lehrbuch', 'Textbook'],
  styleBookHint: ['schwarzweiss, Serifenschrift', 'black and white, serif type'],
  styleSepia: ['Sepia', 'Sepia'],
  styleSepiaHint: ['getöntes Papier, braune Tinte', 'tinted paper, brown ink'],
  styleAccent: ['Tusche', 'Ink'],
  styleAccentHint: ['Schnitt schwarzweiss, Druckflächen farbig', 'section in black and white, pressure areas in colour'],
  zoomGroup: ['Zoom der Skizze', 'Sketch zoom'],
  zoomOut: ['Skizze verkleinern', 'Zoom out of the sketch'],
  zoomOutTip: ['Verkleinern (Strg + Mausrad)', 'Zoom out (Ctrl + mouse wheel)'],
  zoomIn: ['Skizze vergrössern', 'Zoom into the sketch'],
  zoomInTip: ['Vergrössern (Strg + Mausrad), danach mit der Maus ziehen', 'Zoom in (Ctrl + mouse wheel), then drag with the mouse'],
  zoomFit: ['Einpassen', 'Fit'],
  zoomFitTip: ['Skizze wieder auf die Breite der Karte einpassen (100 %)', 'Fit the sketch to the width of the card again (100 %)'],
  zoomFitAria: ['Skizze einpassen, 100 %', 'Fit sketch, 100 %'],
  // Bedienhinweise (X-21): drei Gruppen Maus · Tastatur · Handy, gemeinsame Zeilen gleich wie in den anderen Apps
  helpSummary: ['Bedienung: Tasten, Datei, Breitbild', 'How to use: keys, file, wide view'],
  helpMouse: ['Maus', 'Mouse'],
  helpMouseDrop: ['Gespeicherte Datei (.json oder .erdinator) auf die Seite ziehen: öffnet sie', 'Drag a saved file (.json or .erdinator) onto the page: opens it'],
  helpMouseSplit: ['Breitbild: Grenze zwischen Skizze und Ergebnissen ziehen, Doppelklick setzt sie zurück', 'Wide view: drag the border between sketch and results, double-click resets it'],
  helpMouseStep: ['Titel eines Schritts im Lösungsweg anklicken: klappt ihn auf oder zu', 'Click the title of a step in the worked solution: expands or collapses it'],
  helpMouseZoom: ['Skizze: Strg + Mausrad zoomt, vergrössert mit gedrückter Maustaste verschieben', 'Sketch: Ctrl + mouse wheel zooms, drag with the mouse button held down when zoomed in'],
  helpKeysZoom: ['Skizze vergrössert: Pfeiltasten verschieben, + und − zoomen, 0 passt ein', 'Sketch zoomed in: arrow keys pan, + and − zoom, 0 fits'],
  helpTouchZoom: ['Skizze vergrössert: mit dem Finger verschieben', 'Sketch zoomed in: pan with your finger'],
  helpKeys: ['Tastatur', 'Keyboard'],
  helpKeysUndo: ['Strg+Z / Strg+Y: rückgängig / wiederholen', 'Ctrl+Z / Ctrl+Y: undo / redo'],
  helpKeysSave: ['Strg+S: als .json speichern', 'Ctrl+S: save as .json'],
  helpKeysEnter: ['Enter: weiter zum nächsten Feld', 'Enter: on to the next field'],
  helpKeysMode: ['Pfeiltasten: Berechnung und Stufe des Lösungswegs wählen, Grenze im Breitbild verschieben', 'Arrow keys: choose the calculation and the level of the worked solution, move the border in wide view'],
  helpTouch: ['Handy', 'Phone'],
  helpTouchJump: ['Leiste oben: springt zu Eingabe, Skizze, Ergebnissen und Lösung', 'Bar at the top: jumps to input, sketch, results and solution'],
  helpTouchMenu: ['☰ Menü: Neu, Link, Speichern, Öffnen, Drucken, Schriftgrösse, Sprache und Farbschema', '☰ Menu: new, link, save, open, print, font size, language and colour scheme'],
  epTitle: ['Erddruck', 'Earth pressure'],
  sheetTitle: ['Spundwand und hydraulischer Grundbruch', 'Sheet pile wall and hydraulic heave'],
  wallTitle: ['Stützmauer: Kippen, Gleiten, Sohldruck, Setzung', 'Retaining wall: overturning, sliding, bearing pressure, settlement'],
  slopeTitle: ['Böschung: Standsicherheit', 'Slope: stability'],
  footingTitle: ['Fundament: Tragfähigkeit und Setzung', 'Footing: bearing capacity and settlement'],
  solutionTitle: ['Lösungsweg', 'Worked solution'],
  selfCheck: ['Eigene Lösung prüfen', 'Check your own solution'],
  selfCheckHelp: ['Werte aus deiner Handrechnung eintragen (leer lassen, was du nicht prüfen willst). Kräfte je Meter Wand in kN/m.', 'Enter the values from your hand calculation (leave empty what you do not want to check). Forces per metre of wall in kN/m.'],
  selfCheckHelpSlope: ['Werte aus deiner Handrechnung eintragen (leer lassen, was du nicht prüfen willst): Sicherheiten F und die Neigung θ der Gleitfuge in Grad.', 'Enter the values from your hand calculation (leave empty what you do not want to check): factors of safety F and the inclination θ of the slip plane in degrees.'],
  selfCheckHelpFooting: ['Werte aus deiner Handrechnung eintragen (leer lassen, was du nicht prüfen willst): Bruchspannung in kN/m², Bemessungswiderstand und Höchstlast in kN (Streifen: kN/m), Setzung in cm.', 'Enter the values from your hand calculation (leave empty what you do not want to check): bearing stress in kN/m², design resistance and maximum load in kN (strip: kN/m), settlement in cm.'],
  selfCheckRun: ['Prüfen', 'Check'],
  selfCheckShow: ['Lösung zeigen', 'Show solution'],
  selfCheckClear: ['Leeren', 'Clear'],
  footerText: ['Erddruck nach Coulomb mit Beiwerten aus der Formel, Ruhedruck mit K₀ = 1 − sin φ, Spundwand mit den Beiwerten der Tabelle Kap. 8, Stützmauer mit Kippen, Gleiten, Sohldruck und Setzung, Böschung mit unendlicher Böschung, Starrkörper, Gleitkreis nach Bishop und wahlweise freier Gleitfläche nach Spencer, Fundament mit Grundbruch nach der erweiterten Tragfähigkeitsformel und Setzung über Einflusswerte. Wichte des Wassers 10 kN/m³. Lernhilfe ohne Gewähr.', 'Earth pressure after Coulomb with coefficients from the formula, pressure at rest with K₀ = 1 − sin φ, sheet pile wall with the coefficients of the chapter-8 table, retaining wall with overturning, sliding, bearing pressure and settlement, slope with infinite slope, rigid body, slip circle by Bishop and optionally a free slip surface by Spencer, footing with bearing failure by the extended bearing capacity formula and settlement from influence values. Unit weight of water 10 kN/m³. Learning aid, no warranty.'],
  footerTests: ['Selbsttest', 'Self-test'],
  footerTestsTip: ['Selbsttest: Rechenkern, Beispiele und Oberfläche nachgerechnet', 'Self-test: core, examples and interface recalculated'],
  footerKatex: ['Formeln mit', 'Formulas with'],
  footerLicense: ['(MIT-Lizenz)', '(MIT licence)'],
  footerStats: ['Anonyme Besucherstatistik mit Cloudflare Web Analytics, ohne Cookies', 'Anonymous visitor statistics with Cloudflare Web Analytics, without cookies'],
};

export function uiTextTable() {
  return { ...UI_TEXTS };
}

const T = (key) => {
  const entry = UI_TEXTS[key];
  return entry ? L(entry[0], entry[1]) : key;
};

// ---------------------------------------------------------------- kleine Helfer

const esc = escapeHtml;
// wie esc, dazu Indizes: „E_ph“ wird E<sub>ph</sub> (für Hinweistexte mit Formelzeichen)
export const escSub = (text) => esc(text).replace(/([A-Za-z\u0370-\u03FF])_([A-Za-z0-9]+)/g, '$1<sub>$2</sub>');
// Zahl für die Ausgabe: feste Dezimalstellen, echtes Minus, „–“ wenn nicht berechenbar
export const fx = (value, decimals = 2) => (Number.isFinite(value) ? fixed(value, decimals).replace('-', '−') : '–');
// Mindestmass aufgerundet (verdict.js fixedUp): erforderliche Tiefen und Längen der Spundwand
export const fxUp = (value, decimals = 2) => (Number.isFinite(value) ? fixedUp(value, decimals).replace('-', '−') : '–');
// Zahl wie eingegeben (ohne überflüssige Nullen), echtes Minus
const pl = (value) => (Number.isFinite(value) ? plain(value).replace('-', '−') : '–');
// mindestens n Nachkommastellen (Beiwerte wie in der Tabelle Kap. 8: „2.10“, nicht „2.1“), längere Eingaben ungerundet
export const atLeast = (value, n) => {
  if (!Number.isFinite(value)) return '–';
  const text = plain(value);
  return ((text.split('.')[1] || '').length >= n ? text : fixed(value, n)).replace('-', '−');
};
// δ: aus der Tabelle als ganze ‰ und als Zahl („111 ‰ = 0.111“), eingegeben als Zahl mit mindestens 3 Stellen
const deltaText = (delta, perMille) => (perMille && Number.isFinite(delta) ? `${atLeast(Math.round(delta * 1e6) / 1e3, 0)} ‰ = ${atLeast(delta, 3)}` : atLeast(delta, 3));

export function getPath(object, path) {
  let value = object;
  for (const key of path.split('.')) {
    if (value === null || value === undefined) return undefined;
    value = value[key];
  }
  return value;
}

export function setPath(object, path, value) {
  const keys = path.split('.');
  let target = object;
  for (const key of keys.slice(0, -1)) {
    if (!target[key] || typeof target[key] !== 'object') target[key] = {};
    target = target[key];
  }
  target[keys[keys.length - 1]] = value;
}

export function modeName(mode) {
  if (mode === 'atRest') return L('Ruhedruck', 'Earth pressure at rest');
  if (mode === 'sheetPile') return L('Spundwand', 'Sheet pile wall');
  if (mode === 'wall') return L('Stützmauer', 'Retaining wall');
  if (mode === 'slope') return L('Böschung', 'Slope');
  if (mode === 'footing') return L('Fundament', 'Footing');
  return L('Erddruck', 'Earth pressure');
}

// Farbkennung einer Schicht: Platz in der Reihenfolge der Tabelle (aktive Seite, dann passive) → 1 … LAYER_COLORS
export function layerColorIndex(model, id) {
  const order = [...activeLayers(model), ...passiveLayers(model)];
  const at = order.findIndex((layer) => layer.id === id);
  return at < 0 ? 1 : (at % LAYER_COLORS) + 1;
}

export function countsText(model) {
  const a = activeLayers(model).length;
  const p = model.mode === 'atRest' || model.mode === 'slope' || model.mode === 'footing' ? 0 : passiveLayers(model).length;
  const parts = [L(`${a} ${a === 1 ? 'Schicht' : 'Schichten'}`, `${a} ${a === 1 ? 'layer' : 'layers'}`)];
  if (p) parts.push(L(`${p} passiv`, `${p} passive`));
  // Fundament: Breite (Rechteck: b × l) statt der Wandhöhe H, die hier nicht vorkommt
  const ft = model.mode === 'footing' && model.footing ? model.footing : null;
  if (ft) {
    if (ft.shape === 'rect' && Number.isFinite(ft.b) && Number.isFinite(ft.l)) parts.push(`b × l = ${pl(ft.b)} × ${pl(ft.l)} m`);
    else if (Number.isFinite(ft.b)) parts.push(`b = ${pl(ft.b)} m`);
  } else if (Number.isFinite(model.H)) parts.push(`H = ${pl(model.H)} m`);
  return parts.join(' · ');
}

// ---------------------------------------------------------------- Moduswechsel
// Die Desktop-App setzt beim Wechsel Vorgaben (Spundwand: δ/φ = 1/3, α = β = 0). Hier gilt: nichts still überschreiben.
// Werte, die der Nutzer nicht selbst gesetzt hat (Beispiel, neue Aufgabe), werden angepasst und das wird angezeigt;
// selbst gesetzte Werte bleiben stehen, und ein Hinweis mit Knopf „Vorgaben übernehmen“ nennt die Abweichung.

export const MODE_FIELDS = ['delta', 'alpha', 'beta'];

// Vorgaben eines Modus: [{ path, value }]
export function modeAssumptions(mode) {
  if (mode === 'sheetPile') return [{ path: 'delta', value: '1/3' }, { path: 'alpha', value: 0 }, { path: 'beta', value: 0 }];
  return [];
}

// „δ/φ = 1/3“, „β = 10°“
export function fieldText(path, value) {
  if (path === 'delta') return `δ/φ = ${value}`;
  const sym = { alpha: 'α', beta: 'β', alphaP: 'α_p', betaP: 'β_p' }[path] || path;
  return `${sym} = ${pl(Number(value))}°`;
}

// Vorgaben des aktuellen Modus, die das Modell nicht erfüllt
export function modeDeviations(model) {
  return modeAssumptions(model.mode).filter((item) => getPath(model, item.path) !== item.value)
    .map((item) => ({ path: item.path, value: getPath(model, item.path), want: item.value }));
}

// Wechsel in einen anderen Modus. touched: Pfade, die der Nutzer selbst gesetzt hat (bleiben unverändert).
// restore: { mode, applied } vom Wechsel in den bisherigen Modus. Verlangt der neue Modus diese Vorgaben nicht mehr,
// kommen die Werte von vorher zurück, sofern der Nutzer sie seither nicht geändert hat (Erddruck → Spundwand →
// Erddruck lässt δ/φ wieder auf dem Wert des Erddrucks).
// Liefert ein neues Modell, die gesetzten Vorgaben (applied), die zurückgeholten Werte (restored: [{ path, from, to }])
// und die stehen gelassenen Abweichungen (kept).
export function switchMode(model, mode, touched = [], restore = null) {
  const next = clone(model);
  const previousMode = next.mode;
  next.mode = MODES.includes(mode) ? mode : 'earth';
  const own = new Set(touched);
  const applied = [];
  const kept = [];
  const restored = [];
  const back = cleanModeRestore(restore);
  if (back && back.mode === previousMode && back.mode !== next.mode) {
    const wanted = new Set(modeAssumptions(next.mode).map((item) => item.path));
    for (const item of back.applied) {
      if (wanted.has(item.path) || own.has(item.path) || getPath(next, item.path) !== item.to) continue;
      setPath(next, item.path, item.from);
      restored.push({ path: item.path, from: item.to, to: item.from });
    }
  }
  for (const item of modeAssumptions(next.mode)) {
    const from = getPath(next, item.path);
    if (from === item.value) continue;
    if (own.has(item.path)) {
      kept.push({ path: item.path, value: from, want: item.value });
    } else {
      setPath(next, item.path, item.value);
      applied.push({ path: item.path, from, to: item.value });
    }
  }
  return { model: next, applied, kept, restored };
}

// alle Vorgaben des aktuellen Modus setzen (Knopf „Vorgaben übernehmen“)
export function applyModeDefaults(model) {
  const next = clone(model);
  const applied = [];
  for (const item of modeAssumptions(next.mode)) {
    const from = getPath(next, item.path);
    if (from === item.value) continue;
    setPath(next, item.path, item.value);
    applied.push({ path: item.path, from, to: item.value });
  }
  return { model: next, applied };
}

export function modeDescription(mode) {
  if (mode === 'atRest') return L('Ruhedruck mit K₀ = 1 − sin φ bis zur Tiefe H: ohne passive Seite und ohne Kohäsion. Wandneigung, Geländeneigung und Wandreibung wirken hier nicht.', 'Earth pressure at rest with K₀ = 1 − sin φ down to depth H: no passive side and no cohesion. Wall inclination, ground slope and wall friction have no effect here.');
  if (mode === 'sheetPile') return L('Spundwand in gleichmässigem Boden ohne Kohäsion: Länge, Moment und Profil mit den Beiwerten aus der Tabelle Kap. 8, dazu der hydraulische Grundbruch. Vorgaben: δ/φ = 1/3, α = β = 0.', 'Sheet pile wall in uniform soil without cohesion: length, moment and section with the coefficients from the chapter-8 table, plus hydraulic heave. Assumptions: δ/φ = 1/3, α = β = 0.');
  if (mode === 'wall') return L('Stützmauer: Kippen, Gleiten, Sohldruck und Setzung. Die Einbindetiefe ergibt sich aus der Geometrie der Mauer.', 'Retaining wall: overturning, sliding, bearing pressure and settlement. The embedment depth follows from the wall geometry.');
  if (mode === 'slope') return L('Standsicherheit einer Böschung: unendlich lange Böschung als Überschlag, Starrkörper mit ebener Gleitfuge und Gleitkreis nach Bishop (massgebend), auf Wunsch zusätzlich frei geformte Gleitflächen nach Spencer. Waagrechte Schichten ab der Krone.', 'Stability of a slope: infinite slope as a quick estimate, rigid body on a planar slip surface and slip circle by Bishop (governing), optionally also freely shaped slip surfaces by Spencer. Horizontal layers from the crest.');
  if (mode === 'footing') return L('Streifen- oder Einzelfundament: Sohldruck, Grundbruch nach der erweiterten Tragfähigkeitsformel mit reduzierter Fläche (Nachweis E_d ≤ R_d, Höchstlast) und Setzung am kennzeichnenden Punkt. Waagrechte Schichten ab Oberkante Gelände.', 'Strip or pad footing: bearing pressure, bearing failure by the extended bearing capacity formula with the reduced area (check E_d ≤ R_d, maximum load) and settlement at the characteristic point. Horizontal layers from ground level.');
  return L('Aktiver Erddruck bis zur Sohle; mit einer Einbindetiefe T > 0 zusätzlich der Erdwiderstand (passiv) und das Verhältnis E_ph / E_ah.', 'Active earth pressure down to excavation level; with an embedment depth T > 0 also the passive resistance and the ratio E_ph / E_ah.');
}

// Hinweis unter der Moduswahl (HTML). info: { applied: [{ path, from, to }] } vom letzten Wechsel oder null
export function modeNoticeHtml(model, info = null) {
  const parts = [`<p class="is-plain">${escSub(modeDescription(model.mode))}</p>`];
  const applied = info && Array.isArray(info.applied) ? info.applied.filter((item) => getPath(model, item.path) === item.to) : [];
  if (applied.length) {
    const list = applied.map((item) => `${fieldText(item.path, item.to)} (${L('vorher', 'was')} ${fieldText(item.path, item.from).split(' = ')[1]})`).join(', ');
    parts.push(`<p>${esc(L(`Vorgaben für „${modeName(model.mode)}“ gesetzt: ${list}. ↶ macht es rückgängig.`, `Defaults for “${modeName(model.mode)}” applied: ${list}. ↶ undoes this.`))}</p>`);
  }
  const restored = info && Array.isArray(info.restored) ? info.restored.filter((item) => getPath(model, item.path) === item.to) : [];
  if (restored.length && MODES.includes(info.from)) {
    const list = restored.map((item) => `${fieldText(item.path, item.to)} (${L(`in „${modeName(info.from)}“`, `in “${modeName(info.from)}”`)} ${fieldText(item.path, item.from).split(' = ')[1]})`).join(', ');
    parts.push(`<p>${esc(L(`Vorgaben von „${modeName(info.from)}“ zurückgenommen: ${list}. ↶ macht es rückgängig.`, `Defaults of “${modeName(info.from)}” reverted: ${list}. ↶ undoes this.`))}</p>`);
  }
  const off = modeDeviations(model);
  if (off.length) {
    const list = off.map((item) => `${fieldText(item.path, item.value)} (${L('Vorgabe', 'default')} ${fieldText(item.path, item.want).split(' = ')[1]})`).join(', ');
    parts.push(`<p class="is-warn">${esc(L(`Deine Eingabe weicht von den Vorgaben für „${modeName(model.mode)}“ ab: ${list}. Sie bleibt stehen, bis du sie änderst.`, `Your input differs from the defaults for “${modeName(model.mode)}”: ${list}. It stays as it is until you change it.`))}`
      + `<br><button type="button" class="small" data-action="mode-defaults">${esc(L('Vorgaben übernehmen', 'Apply defaults'))}</button></p>`);
  }
  return parts.join('');
}

// ---------------------------------------------------------------- Spundwand: Situation der Beiwerte

// Grundwasserfall 1…4 wie Desktop (SpundwandFalltyp); gilt, solange js/sheet-pile.js nicht geladen ist
export function sheetCaseLocal(H, T, gws) {
  const eps = 1e-9; // wie sheet-pile.js: GWS 5.7 bei H + T = 3.3 + 2.4 (= 5.699…) liegt auf dem Fuss
  if (gws === null || gws === undefined || !Number.isFinite(gws) || gws > H + T + eps) return 1;
  if (gws >= H - eps) return 2;
  if (gws >= H / 2 - eps) return 3;
  return 4;
}

// Schlüssel der Situation, für die Beiwerte gelten. Mit js/sheet-pile.js dessen coefSituationKey, sonst derselbe Aufbau.
export function situationKey(model, sheetModule = null) {
  if (sheetModule && typeof sheetModule.coefSituationKey === 'function') {
    try {
      const key = sheetModule.coefSituationKey(model);
      if (typeof key === 'string' && key) return key;
    } catch {
      // unten der eigene Schlüssel
    }
  }
  const first = activeLayers(model)[0];
  const phi = first && Number.isFinite(first.phi) ? plain(first.phi) : '?';
  const c = sheetCaseLocal(model.H, Number.isFinite(model.T) ? model.T : 0, model.gws);
  return `${model.sheetPile.anchored ? 'verankert' : 'unverankert'}|Fall ${c}|phi ${phi}`;
}

// Schlüssel lesbar und in der Sprache der Oberfläche: „unverankert, Fall 3, φ = 30°“
export function situationLabel(key) {
  return String(key || '').split('|').map((part) => {
    const text = part.trim();
    if (/^unverankert$/i.test(text)) return L('unverankert', 'cantilever (no anchor)');
    if (/^verankert$/i.test(text)) return L('einfach verankert', 'single-anchored');
    const fall = text.match(/^(?:Fall|case)\s*(\d+)$/i);
    if (fall) return L(`Fall ${fall[1]}`, `case ${fall[1]}`);
    const phi = text.match(/^phi\s*(.+)$/i);
    if (phi) return `φ = ${phi[1].replace('-', '−')}°`;
    return text;
  }).filter(Boolean).join(', ');
}

export function sheetCaseText(c) {
  if (c === 2) return L('Fall 2: Grundwasserspiegel zwischen Sohle und Wandfuss', 'Case 2: groundwater level between excavation level and wall toe');
  if (c === 3) return L('Fall 3: Grundwasserspiegel in der unteren Hälfte der Wandhöhe H', 'Case 3: groundwater level in the lower half of the wall height H');
  if (c === 4) return L('Fall 4: Grundwasserspiegel in der oberen Hälfte der Wandhöhe H', 'Case 4: groundwater level in the upper half of the wall height H');
  return L('Fall 1: kein Grundwasser oder Grundwasserspiegel unter dem Wandfuss', 'Case 1: no groundwater, or groundwater level below the wall toe');
}

// ---------------------------------------------------------------- Link #m=

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  const base64 = String(text).replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// Link-Inhalt: { v: 1, model }
export function encodeLink(model) {
  return toBase64Url(JSON.stringify({ v: FORMAT_VERSION, model }));
}

// Nur das Base64url-Alphabet zählt: alles ab dem ersten fremden Zeichen (angehängtes „&utm=…“, Satzzeichen aus einer
// Nachricht, Leerzeichen) fällt weg, statt den ganzen Link unlesbar zu machen
export function linkPayload(text) {
  return (/^[A-Za-z0-9_-]*/.exec(String(text ?? '')) || [''])[0];
}

// wirft Error('notModel' | 'newerVersion'), wenn der Text keine Grundbauer-Aufgabe enthält.
// Liefert { model, warnings: [{ code, params }] } wie parseModelFile.
export function decodeLink(text) {
  let data;
  try {
    data = JSON.parse(fromBase64Url(linkPayload(text)));
  } catch {
    throw new Error('notModel');
  }
  return readModelData(data);
}

const isPlainObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const newerThanUs = (v) => v !== undefined && v !== null && Number.isFinite(Number(v)) && Number(v) > FORMAT_VERSION;

// Datei oder Link: sanitizeModel macht aus allem ein Modell, deshalb erst prüfen, ob es eine Grundbauer-Aufgabe ist –
// eigenes Kennzeichen (app: 'Grundbauer' mit model) oder ein Modell mit gültigem mode und einer Liste layers.
// Was sanitizeModel ersetzen oder weglassen musste, steht danach als Hinweis in warnings.
function readModelData(data) {
  // Datei einer anderen App (z. B. { app: 'StatiCulator', … }): nicht als Aufgabe lesen
  if (!isPlainObject(data) || (data.app !== undefined && data.app !== APP_NAME)) throw new Error('notModel');
  const own = data.app === APP_NAME && isPlainObject(data.model);
  const raw = isPlainObject(data.model) ? data.model : data;
  if (!own && !(MODES.includes(raw.mode) && Array.isArray(raw.layers))) throw new Error('notModel');
  if (newerThanUs(data.v) || newerThanUs(raw.v)) throw new Error('newerVersion');
  const report = [];
  const model = sanitizeModel(raw, report);
  const warnings = [];
  if (Array.isArray(raw.layers) && raw.layers.length > LIMITS.layers) {
    warnings.push({ code: 'fileLayersTruncated', params: { count: raw.layers.length, max: LIMITS.layers } });
  }
  if (report.length) warnings.push({ code: 'fileValuesReplaced', params: { fields: report } });
  return { model, warnings };
}

// Meldung, wenn eine Datei oder ein Link nicht geöffnet werden kann (source: 'file' | 'link')
export function openErrorText(code, source = 'file', detail = '') {
  const link = source === 'link';
  if (code === 'erdinator' && detail) return L(`Die Datei .erdinator lässt sich nicht öffnen: ${detail}`, `The .erdinator file cannot be opened: ${detail}`);
  if (code === 'newerVersion') {
    return link
      ? L('Der Link stammt aus einer neueren Version von Grundbauer und lässt sich hier nicht öffnen.', 'The link comes from a newer version of Grundbauer and cannot be opened here.')
      : L('Die Datei stammt aus einer neueren Version von Grundbauer und lässt sich hier nicht öffnen.', 'The file comes from a newer version of Grundbauer and cannot be opened here.');
  }
  if (code === 'tooLarge') {
    return L(`Die Datei ist grösser als ${MAX_FILE_BYTES / 1048576} MB und damit keine Grundbauer-Aufgabe.`, `The file is larger than ${MAX_FILE_BYTES / 1048576} MB, so it is not a Grundbauer task.`);
  }
  if (code === 'readError') return L('Die Datei liess sich nicht lesen.', 'The file could not be read.');
  if (code === 'noErdinator') return L('Dateien der Desktop-App (.erdinator) lassen sich noch nicht öffnen.', 'Files of the desktop app (.erdinator) cannot be opened yet.');
  if (link) return L('Der Link enthält keine Grundbauer-Aufgabe.', 'The link does not contain a Grundbauer task.');
  if (code === 'notJson') {
    return L('Die Datei ist keine Grundbauer-Aufgabe – erwartet wird eine .json- oder .erdinator-Datei.', 'The file is not a Grundbauer task – expected a .json or .erdinator file.');
  }
  return L('Die Datei ist keine Grundbauer-Aufgabe.', 'The file is not a Grundbauer task.');
}

// ---------------------------------------------------------------- Dateien

export function fileKind(name) {
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.erdinator')) return 'erdinator';
  if (lower.endsWith('.json')) return 'json';
  return '';
}

export function modelFileText(model) {
  return JSON.stringify({ app: APP_NAME, v: FORMAT_VERSION, model }, null, 1);
}

// Text einer Datei lesen: .json von Grundbauer Web oder .erdinator der Desktop-App (erkannt am Inhalt; gelesen von
// js/erdinator-file.js, hier als erdinator übergeben). Liefert { model, kind, warnings: [{ code, params }] };
// wirft Error('tooLarge' | 'notJson' | 'notModel' | 'newerVersion' | 'noErdinator' | 'erdinator' mit
// detail = { code, params } des Lesefehlers).
export function parseModelFile(text, { erdinator = null } = {}) {
  const source = String(text).replace(/^\uFEFF/, '');
  // Zeichen ≤ Bytes: was schon als Text zu lang ist, ist es als Datei erst recht (openFile prüft vorher file.size)
  if (source.length > MAX_FILE_BYTES) throw new Error('tooLarge');
  const desktop = /^\s*ERDINATOR-PROJEKT/.test(source);
  let data = null;
  if (!desktop) {
    try {
      data = JSON.parse(source.trim());
    } catch {
      throw new Error('notJson');
    }
  }
  if (desktop || (data && typeof data === 'object' && data.format === 'ErdinatorProject')) {
    if (!erdinator || typeof erdinator.parseErdinatorFile !== 'function') throw new Error('noErdinator');
    const read = erdinator.parseErdinatorFile(source);
    if (!read || !read.ok || !read.model) {
      const error = new Error('erdinator');
      error.detail = read && read.error ? read.error : null; // { code, params } für message()
      throw error;
    }
    return { model: sanitizeModel(read.model), kind: 'erdinator', warnings: Array.isArray(read.warnings) ? read.warnings : [] };
  }
  const { model, warnings } = readModelData(data);
  return { model, kind: 'json', warnings };
}

// Name der gespeicherten Datei aus dem Titel: Buchstaben und Ziffern aller Sprachen bleiben, keine führenden Punkte
// (versteckte Datei) und keine unter Windows reservierten Namen (CON, PRN, AUX, NUL, COM1–9, LPT1–9)
export function fileBaseName(title) {
  let base = String(title || '').normalize('NFC').trim().replace(/[^\p{L}\p{M}\p{N}._-]+/gu, '_');
  base = base.replace(/^[._-]+|[._-]+$/g, '');
  base = Array.from(base).slice(0, 60).join('').replace(/[._-]+$/g, '');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(base)) base = `_${base}`;
  return base || 'grundbauer';
}

// ---------------------------------------------------------------- Rückgängig / Wiederholen

// Schnappschüsse als JSON-Text. Tippen im selben Feld innerhalb von 4 s und schnelle Folgen (< 250 ms) zählen als
// ein Schritt; höchstens limit Schritte.
export class HistoryStack {
  constructor({ limit = 100, sameKeyMs = 4000, burstMs = 250 } = {}) {
    this.limit = limit;
    this.sameKeyMs = sameKeyMs;
    this.burstMs = burstMs;
    this.reset(null);
  }

  reset(snapshot) {
    this.undoList = [];
    this.redoList = [];
    this.current = snapshot;
    this.lastChange = 0;
    this.lastKey = null;
  }

  get canUndo() { return this.undoList.length > 0; }

  get canRedo() { return this.redoList.length > 0; }

  // Schrittgrenze: die nächste Änderung wird ein eigener Schritt (nach dem Laden, nach einem Moduswechsel)
  boundary() {
    this.lastChange = -Infinity;
    this.lastKey = null;
  }

  // Stand ersetzen, ohne einen Schritt anzulegen und ohne „Wiederholen“ zu leeren (Titel eines Beispiels nach dem
  // Sprachwechsel: die Sprache ist kein Schritt im Verlauf)
  replace(snapshot) {
    this.current = snapshot;
  }

  // neuer Stand; key: Herkunft (Feld) zum Zusammenfassen. Liefert true, wenn ein Schritt entstand oder wuchs.
  record(snapshot, key = null, time = Date.now()) {
    if (this.current === null) {
      this.current = snapshot;
      return false;
    }
    if (snapshot === this.current) return false;
    const since = time - this.lastChange;
    const merge = since < this.burstMs || (key !== null && key === this.lastKey && since < this.sameKeyMs);
    if (!merge) {
      this.undoList.push(this.current);
      if (this.undoList.length > this.limit) this.undoList.shift();
    }
    this.lastChange = time;
    this.lastKey = key;
    this.redoList = [];
    this.current = snapshot;
    return true;
  }

  undo() {
    if (!this.undoList.length) return null;
    this.redoList.push(this.current);
    this.current = this.undoList.pop();
    this.lastChange = 0;
    this.lastKey = null;
    return this.current;
  }

  redo() {
    if (!this.redoList.length) return null;
    this.undoList.push(this.current);
    this.current = this.redoList.pop();
    this.lastChange = 0;
    this.lastKey = null;
    return this.current;
  }
}

// Eine Geste (Ziehen an einem Griff) = ein Schritt: begin hält den Stand davor fest (noch offene Eingabe als eigenen
// Schritt), solange open gilt, legt die Seite keine Schritte an, end legt genau einen an (keinen, wenn nichts blieb).
export function gestureStep(stack) {
  let open = false;
  return {
    get open() { return open; },
    begin(snapshot, key = null) {
      stack.record(snapshot, key);
      stack.boundary();
      open = true;
    },
    end(snapshot) {
      open = false;
      stack.boundary();
      const made = stack.record(snapshot);
      stack.boundary();
      return made;
    },
  };
}

// Schnappschuss: ungültige Zahlen (beim Tippen NaN) bleiben ungültig statt zu null zu werden. Gilt auch für den
// Zwischenspeicher und „Zuletzt“: eine falsche Eingabe kommt nach dem Neuladen wieder rot zurück, statt still durch
// einen Standardwert ersetzt zu werden.
const NAN_MARK = '\u0000NaN';
export function snapshotText(data) {
  return JSON.stringify(data, (key, value) => (typeof value === 'number' && Number.isNaN(value) ? NAN_MARK : value));
}

export function parseSnapshot(text) {
  return JSON.parse(text, (key, value) => (value === NAN_MARK ? NaN : value));
}

export function reviveSnapshot(text) {
  const data = parseSnapshot(text);
  return {
    model: data.model,
    exampleId: typeof data.exampleId === 'string' ? data.exampleId : '',
    touched: Array.isArray(data.touched) ? data.touched : [],
    modeRestore: cleanModeRestore(data.modeRestore),
  };
}

// Vorgaben, die der letzte Moduswechsel gesetzt hat: { mode, applied: [{ path, from, to }] } oder null
export function cleanModeRestore(value) {
  if (!value || typeof value !== 'object' || !MODES.includes(value.mode) || !Array.isArray(value.applied)) return null;
  const applied = value.applied.filter((item) => item && MODE_FIELDS.includes(item.path) && 'from' in item && 'to' in item)
    .map((item) => ({ path: item.path, from: item.from, to: item.to }));
  return applied.length ? { mode: value.mode, applied } : null;
}

// ---------------------------------------------------------------- Zuletzt, Beispiele

export function agoText(time, now = Date.now()) {
  if (!Number.isFinite(time) || !Number.isFinite(now)) return '';
  const minutes = Math.round((now - time) / 60000);
  if (minutes < 1) return L('gerade eben', 'just now');
  if (minutes < 60) return L(`vor ${minutes} min`, `${minutes} min ago`);
  const hours = Math.round(minutes / 60);
  if (hours < 24) return L(`vor ${hours} h`, `${hours} h ago`);
  const days = Math.round(hours / 24);
  return days === 1 ? L('gestern', 'yesterday') : L(`vor ${days} Tagen`, `${days} days ago`);
}

const clockText = (time) => (Number.isFinite(time)
  ? new Date(time).toLocaleString(lang() === 'en' ? 'en-GB' : 'de-CH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  : '');

// Beschriftung der Einträge in „Zuletzt“: Titel (ohne Titel Modus und Schichten), bei gleichem Titel dazu der Modus,
// dann die Schichten; zuletzt die Zeit („vor 5 min“, bei Gleichstand Datum und Uhrzeit, sonst eine Nummer)
export function recentLabels(entries, now = Date.now()) {
  const rows = entries.map((entry) => {
    const model = sanitizeModel(entry && entry.model);
    const title = String((entry && entry.title) || '').trim();
    const mode = modeName(model.mode);
    const counts = countsText(model);
    return { parts: title ? [title] : [mode, counts], extra: title ? [mode, counts] : [], at: Number(entry && entry.at) };
  });
  const text = (row) => row.parts.filter(Boolean).join(' · ');
  const clash = (row, list, f) => list.filter((other) => f(other) === f(row)).length > 1;
  for (let round = 0; round < 2; round += 1) {
    const before = rows.map(text);
    rows.forEach((row, i) => {
      if (row.extra.length && rows.some((other, j) => j !== i && before[j] === before[i])) row.parts.push(row.extra.shift());
    });
  }
  rows.forEach((row) => row.parts.push(agoText(row.at, now)));
  const once = rows.map(text);
  rows.forEach((row, i) => {
    if (once.filter((t) => t === once[i]).length > 1) row.parts[row.parts.length - 1] = clockText(row.at);
  });
  const seen = new Map();
  return rows.map((row) => {
    const label = text(row);
    const n = (seen.get(label) || 0) + 1;
    seen.set(label, n);
    return clash(row, rows, text) && n > 1 ? `${label} (${n})` : label;
  });
}

export function exampleMenu(examples) {
  const groups = [];
  for (const e of examples) {
    if (e.hidden) continue;
    const key = e.group || 'weitere';
    let g = groups.find((item) => item.key === key);
    if (!g) {
      g = { key, title: L(e.groupTitle || 'Weitere', e.groupTitleEn || e.groupTitle || 'More'), items: [] };
      groups.push(g);
    }
    g.items.push(e);
  }
  return groups;
}

export const exampleById = (id) => EXAMPLES.find((e) => e.id === id) || null;
export const exampleTitle = (example) => L(example.title, example.titleEn || example.title);

export function exampleModel(example) {
  const model = sanitizeModel(clone(example.model));
  model.title = exampleTitle(example);
  return model;
}

// Zeichenstil der Skizze (model.view.style): gültiger Wert oder der Standard (Schraffur)
const styleOf = (model) => {
  const style = model && model.view ? model.view.style : undefined;
  return SKETCH_STYLES.includes(style) ? style : DEFAULT_SKETCH_STYLE;
};

// Schlüssel für „Zuletzt“ und für „unverändertes Beispiel“: ohne Titel (der wechselt mit der Sprache) und ohne den
// Stil der Skizze (reine Darstellung; ein Beispiel in Tusche ist noch dasselbe Beispiel). Der alte Haken hatch zählt
// ebenso wenig.
export const contentKey = (model) => {
  if (!model || !model.view) return modelKey({ ...model, title: '' });
  const { style, hatch, ...view } = model.view;
  return modelKey({ ...model, title: '', view });
};

// Der Stil der Skizze ist eine Einstellung der Darstellung: Beispiel, „Neu“ und „Zuletzt“ übernehmen ihn vom offenen
// Stand. Datei und Link bringen ihren eigenen Wert mit.
export function keepStyle(model, from) {
  if (model && model.view) model.view.style = styleOf(from);
  return model;
}

// „Neu“: leeres Modell im Modus des offenen Stands, Stil der Skizze übernommen. Spundwand: q = 10 kN/m², denn für
// diese Auflast gelten die Beiwerte aus Kap. 8 (H′ = H).
export function newModel(from) {
  const model = keepStyle(emptyModel(), from);
  model.mode = from && MODES.includes(from.mode) ? from.mode : model.mode;
  if (model.mode === 'sheetPile') model.q = 10;
  return model;
}

// ---------------------------------------------------------------- Rechnen

// Spundwand: Liest die App α, β, δ aus der Tabelle Kap. 8, sind die Felder ausgeblendet (renderCoefTable) und zählen
// nicht als Eingabe – ein alter ungültiger Wert darin sperrte sonst still alles (Prüfung 07.12.2026)
function coefFromTable(model, sheet = mods.sheet) {
  if (!model || model.mode !== 'sheetPile' || !sheet || typeof sheet.tableCoefficients !== 'function' || typeof sheet.coefSituation !== 'function') return false;
  try {
    const table = sheet.tableCoefficients(sheet.coefSituation(model));
    return Boolean(table && table.found);
  } catch {
    return false;
  }
}
const issuesOf = (model, sheet = mods.sheet) => inputIssues(model, { coefFromTable: coefFromTable(model, sheet) });

// Rechnet mit den geladenen Modulen. Liefert { ep, sheet, wall, crashed: [Bereich …] }; fehlende Module → null.
// blocked: ein Mass der Stützmauer oder eine Angabe der Spundwand ist ungültig (model.blocksStructure) – dann rechnet
// die App das Bauwerk nicht und zeichnet nur die vorläufige Skizze (1e9 cm in b_R legte sonst den Browser lahm).
// noLayers: keine aktive Schicht und sonst alles gültig (leere Aufgabe, „Neu“) – nur der Hinweis dazu, keine
// Folgefehler aus Erddruck, Spundwand und Stützmauer. Ohne aktive Schicht rechnet die App das Bauwerk nie.
export function compute(model, modules = {}) {
  const out = { ep: null, sheet: null, wall: null, slope: null, footing: null, crashed: [], blocked: false, noLayers: false };
  const issues = issuesOf(model, modules.sheet);
  const noActive = issues.some((issue) => issue.code === 'noActiveLayer');
  out.blocked = issues.some(blocksStructure);
  out.noLayers = noActive && issues.every((issue) => issue.code === 'noActiveLayer');
  // Spundwand: jede ungültige Eingabe hält die Bemessung an (Prüfrunde 10.12.2026: H = 150 m gab „Eingabe prüfen“ im
  // Kopf und zugleich L_erf = 243 m in der Karte) – wie Böschung und Fundament
  if (model.mode === 'sheetPile' && issues.length && !out.noLayers) out.blocked = true;
  if (out.blocked && model.mode === 'wall') return out;
  // Böschung: kein Erddruck; ungültige Eingaben halten die Rechnung an (vorläufige Skizze), wie bei der Stützmauer
  if (model.mode === 'slope') {
    out.blocked = issues.length > 0 && !out.noLayers;
    if (issues.length || !modules.slope) return out;
    try {
      out.slope = modules.slope.computeSlope(model);
    } catch (error) {
      out.crashed.push('slope');
      if (typeof console !== 'undefined') console.error('Grundbauer: Rechnung „slope“ fehlgeschlagen', error);
    }
    return out;
  }
  // Fundament: ebenso ohne Erddruck; ungültige Eingaben halten die Rechnung an (vorläufige Skizze)
  if (model.mode === 'footing') {
    out.blocked = issues.length > 0 && !out.noLayers;
    if (issues.length || !modules.footing) return out;
    try {
      out.footing = modules.footing.computeFooting(model);
    } catch (error) {
      out.crashed.push('footing');
      if (typeof console !== 'undefined') console.error('Grundbauer: Rechnung „footing“ fehlgeschlagen', error);
    }
    return out;
  }
  const run = (area, fn) => {
    try {
      return fn();
    } catch (error) {
      out.crashed.push(area);
      if (typeof console !== 'undefined') console.error(`Grundbauer: Rechnung „${area}“ fehlgeschlagen`, error);
      return null;
    }
  };
  // Stützmauer: T folgt aus der Geometrie (UK Fundament − H), nicht aus der Eingabe; mit Ferse wirkt der Erddruck auf
  // die lotrechte Ebene durch das Fersenende (wallEarthPressureOptions: T und Ebene)
  const wallMod = model.mode === 'wall' && modules.wall ? modules.wall : null;
  let wallOptions = null;
  if (wallMod && typeof wallMod.wallEarthPressureOptions === 'function') wallOptions = run('wall', () => wallMod.wallEarthPressureOptions(model));
  else if (wallMod && typeof wallMod.wallEmbedment === 'function') {
    const wallT = run('wall', () => wallMod.wallEmbedment(model));
    if (Number.isFinite(wallT)) wallOptions = { T: wallT };
  }
  if (wallOptions && !Number.isFinite(wallOptions.T)) wallOptions = null;
  if (modules.earth) out.ep = run('earth', () => (wallOptions ? modules.earth.computeEarthPressure(model, wallOptions) : modules.earth.computeEarthPressure(model)));
  if (out.blocked || noActive) return out;
  if (out.ep && model.mode === 'sheetPile' && modules.sheet) out.sheet = run('sheet', () => modules.sheet.computeSheetPile(model, out.ep));
  if (out.ep && model.mode === 'wall' && modules.wall) out.wall = run('wall', () => modules.wall.computeWall(model, out.ep));
  return out;
}

const list = (value) => (Array.isArray(value) ? value : []);

// Fehler und Warnungen der Ergebnisse als Texte: { errors: [text], warnings: [text] } (ohne Doppelte).
// decimals: Stellen wie in Kopf und Karte (Meldungen mit Ergebniswerten runden gleich)
export function resultMessages(result, { decimals = 2 } = {}) {
  const errors = [];
  const warnings = [];
  if (!result) return { errors, warnings };
  const add = (target, item) => {
    const text = message(item, { decimals });
    if (text && !target.includes(text)) target.push(text);
  };
  for (const part of [result.ep, result.sheet, result.wall, result.slope, result.footing]) {
    if (!part) continue;
    // ohne aktive Schicht steht nur der Hinweis dazu da, kein roter Kasten „Eine Eingabe ist ungültig“
    if (!(result.noLayers && part === result.ep)) list(part.errors).forEach((item) => add(errors, item));
    list(part.warnings).forEach((item) => add(warnings, item));
  }
  for (const area of list(result.crashed)) {
    errors.push(L(`Die Rechnung „${area}“ ist abgestürzt – bitte die Eingaben prüfen.`, `The calculation “${area}” crashed – please check the input.`));
  }
  return { errors, warnings };
}

const CARD_OF_FIELD = [
  [/^(H|q|qCategory|gws|alpha|beta|delta)$/, 'general'],
  [/^(T|alphaP|betaP|pSole)$/, 'passive'],
  [/^(layers|layer\.)/, 'layer'],
  [/^sheetPile\./, 'sheet'],
  [/^wall\./, 'wall'],
  [/^slope\./, 'general'],
  [/^footing\./, 'general'],
];
export const cardOfField = (field) => (CARD_OF_FIELD.find(([pattern]) => pattern.test(String(field))) || [null, ''])[1];

// Spundwand-Meldungen nennen ihr Feld über params.name bzw. params.steel (sheet-pile.js): auf den Pfad der Eingabe
// abbilden. H, T, GWS und q prüft schon inputIssues – sonst stünde dieselbe Sache zweimal am Feld.
const SHEET_VALUE_FIELD = { u: 'sheetPile.u', gammaG: 'sheetPile.gammaG' };
const SHEET_COEF_FIELD = { alpha: 'sheetPile.coefAlpha', beta: 'sheetPile.coefBeta', delta: 'sheetPile.coefDelta' };
export function sheetField(item) {
  const p = (item && item.params) || {};
  if (item.code === 'spValueInvalid') return SHEET_VALUE_FIELD[p.name] || null;
  if (item.code === 'spCoefInvalid') return SHEET_COEF_FIELD[p.name] || null;
  if (item.code === 'spSigmaInvalid') return p.steel ? `sheetPile.sigma.${p.steel}` : null;
  if (item.code === 'spHydFminInvalid') return 'sheetPile.Fmin';
  return null;
}

// Meldungen, die an ein Feld gehören: Eingabeprüfung (inputIssues) und Fehler/Warnungen der Ergebnisse, wenn sie ein
// Feld nennen (field und id direkt oder in params). Liefert [{ level, card, field, id, text }].
export function issueEntries(model, result = {}) {
  const entries = [];
  const seen = new Set();
  const decimals = model.view && Number.isInteger(model.view.decimals) ? model.view.decimals : 2;
  const push = (level, item, field, id) => {
    const text = message(item, { decimals });
    const key = `${field}|${id ?? ''}|${text}`;
    if (!field || seen.has(key)) return;
    seen.add(key);
    let shown = text;
    if (String(field).startsWith('layer.') && id !== undefined && id !== null) {
      const layer = model.layers.find((entry) => entry.id === id);
      const side = layer && layer.side === 'passive' ? L('passiv', 'passive') : L('aktiv', 'active');
      shown = `${L('Schicht', 'Layer')} ${layerNumber(model, id)} (${side}), ${String(field).slice(6).replace('gamma', 'γ').replace('phi', 'φ').replace('ME', 'M_E')}: ${text}`;
    }
    entries.push({ level, card: cardOfField(field), field, id: id ?? null, text: shown });
  };
  for (const issue of issuesOf(model)) push(issue.code === 'noActiveLayer' ? 'warn' : 'error', issue, issue.field, issue.id);
  for (const part of [result.ep, result.sheet, result.wall, result.slope, result.footing]) {
    if (!part) continue;
    for (const [level, items] of [['error', list(part.errors)], ['warn', list(part.warnings)]]) {
      for (const item of items) {
        const params = item.params || {};
        const field = item.field || params.field || (part === result.sheet ? sheetField(item) : null);
        const id = item.id ?? params.id ?? params.layerId;
        if (field) push(level, item, field, Number.isInteger(id) ? id : undefined);
      }
    }
  }
  return entries;
}

// Zustand für den Ergebniskopf: { level: 'ok' | 'warn' | 'bad' | 'hint', html }
export function statusOf(model, result, available = {}) {
  const hint = (text) => ({ level: 'hint', html: esc(text) });
  const bad = (text) => ({ level: 'bad', html: esc(text) });
  const issues = issuesOf(model);
  if (issues.length && issues.every((issue) => issue.code === 'noActiveLayer')) {
    // Fundament: es gibt nur eine Seite
    return hint(model.mode === 'footing' || model.mode === 'slope' ? L('Zuerst eine Bodenschicht eingeben.', 'First enter a soil layer.') : L('Zuerst eine Bodenschicht auf der aktiven Seite eingeben.', 'First enter a soil layer on the active side.'));
  }
  if (issues.length) return bad(L(`${issues.length} ${issues.length === 1 ? 'Eingabe' : 'Eingaben'} prüfen – siehe die rot markierten Felder.`, `Check ${issues.length} ${issues.length === 1 ? 'input' : 'inputs'} – see the fields marked red.`));
  if (model.mode === 'slope') return slopeStatus(model, result, available);
  if (model.mode === 'footing') return footingStatus(model, result, available);
  if (!available.earth) return hint(L('Der Rechenkern für den Erddruck fehlt noch – die Eingaben sind schon gespeichert.', 'The earth pressure core is not available yet – your input is already saved.'));
  const { errors, warnings } = resultMessages(result, { decimals: model.view.decimals });
  const ep = result.ep;
  if (!ep || !ep.ok) return bad(errors[0] || L('Der Erddruck liess sich nicht berechnen.', 'The earth pressure could not be calculated.'));
  const d = model.view.decimals;
  const level = warnings.length ? 'warn' : 'ok';
  if (model.mode === 'sheetPile') {
    if (!available.sheet) return hint(L('Der Rechenkern für die Spundwand fehlt noch; der Erddruck ist gerechnet.', 'The sheet pile core is not available yet; the earth pressure has been calculated.'));
    const sheet = result.sheet;
    if (!sheet || !sheet.ok) return bad(errors[0] || L('Die Spundwand liess sich nicht berechnen.', 'The sheet pile wall could not be calculated.'));
    const hydFails = sheet.hydraulic && sheet.hydraulic.needed && sheet.hydraulic.ok === false;
    if (sheet.coef && sheet.coef.ready === false && !Number.isFinite(sheet.L) && !Number.isFinite(sheet.M)) {
      const text = L('φ ist keine Zeile der Tabelle Kap. 8: Beiwerte selbst eingeben – dann rechnet die App Länge, Moment und Profil.', 'φ is not a row of the chapter-8 table: enter the coefficients yourself – then the app calculates length, moment and section.');
      return hydFails ? bad(`${L('Hydraulischer Grundbruch nicht erfüllt.', 'Hydraulic heave check not satisfied.')} ${text}`) : hint(text);
    }
    const parts = [];
    if (Number.isFinite(sheet.length)) parts.push(`${esc(L('Profillänge', 'Section length'))} L<sub>${esc(L('Profil', 'section'))}</sub> = ${fxUp(sheet.length, d)} m`);
    if (Number.isFinite(sheet.Tgov)) parts.push(`${esc(L('Einbindetiefe', 'Embedment'))} T<sub>${esc(L('massg', 'gov'))}</sub> = ${fxUp(sheet.Tgov, d)} m`);
    if (Number.isFinite(sheet.M)) parts.push(`M<sub>max</sub> = ${fx(sheet.M, d)} kNm/m`);
    const hydBad = sheet.hydraulic && sheet.hydraulic.needed && sheet.hydraulic.ok === false;
    // Profile: reicht für keine Stahlsorte eines, ist die Bemessung nicht erfüllt; fehlt es nur für einzelne, ein Hinweis
    const lacking = sheetProfileGaps(sheet);
    if (lacking.all) parts.push(esc(L('kein Profil reicht', 'no section is enough')));
    else if (lacking.steels.length) parts.push(esc(L(`kein Profil für ${lacking.steels.join(', ')}`, `no section for ${lacking.steels.join(', ')}`)));
    const shownLevel = hydBad || lacking.all ? 'bad' : lacking.steels.length && level === 'ok' ? 'warn' : level;
    return { level: shownLevel, html: parts.join(' · ') || esc(L('Spundwand berechnet.', 'Sheet pile wall calculated.')) };
  }
  if (model.mode === 'wall') {
    if (!available.wall) return hint(L('Der Rechenkern für die Stützmauer fehlt noch; der Erddruck ist gerechnet.', 'The retaining wall core is not available yet; the earth pressure has been calculated.'));
    const wall = result.wall;
    if (!wall || !wall.ok) return bad(errors[0] || L('Die Stützmauer liess sich nicht berechnen.', 'The retaining wall could not be calculated.'));
    const checks = wallChecks(wall);
    const failed = checks.filter((item) => item.ok === false);
    if (failed.length) return { level: 'bad', html: esc(L(`Nicht erfüllt: ${failed.map((item) => item.name).join(', ')}`, `Not satisfied: ${failed.map((item) => item.name).join(', ')}`)) };
    const passed = checks.filter((item) => item.ok === true);
    return { level, html: esc(passed.length ? L(`Erfüllt: ${passed.map((item) => item.name).join(', ')}`, `Satisfied: ${passed.map((item) => item.name).join(', ')}`) : L('Stützmauer berechnet.', 'Retaining wall calculated.')) };
  }
  if (model.mode === 'atRest') {
    const E = ep.atRest && ep.atRest.E;
    return { level, html: `E<sub>0</sub> = ${fx(E, d)} kN/m${waterActs(ep) ? ` · W = ${fx(ep.water.E, d)} kN/m` : ''}` };
  }
  const parts = [];
  if (ep.active) parts.push(`E<sub>ah</sub> = ${fx(ep.active.E, d)} kN/m`);
  if (ep.passive) parts.push(`E<sub>ph</sub> = ${fx(ep.passive.E, d)} kN/m`);
  if (waterActs(ep)) parts.push(`W = ${fx(ep.water.E, d)} kN/m`);
  if (ep.ratio) {
    const shown = verdictShown(ep.ratio.value, ep.ratio.required, ep.ratio.ok);
    // mit Wasserdruck ist der Nenner E_ah,ges (Erddruck plus Wasser) – wie im Lösungsweg und in der Erddruckkarte
    const ges = ep.polygon && ep.polygon.active && ep.polygon.active.withWater ? `,${esc(L('ges', 'tot'))}` : '';
    parts.push(`E<sub>ph</sub>/E<sub>ah${ges}</sub> = ${shown.value} ${ep.ratio.ok ? '≥' : '<'} ${shown.limit}`);
    if (!ep.ratio.ok) return { level: 'bad', html: parts.join(' · ') };
  }
  return { level, html: parts.join(' · ') };
}

// Meldungen der Böschung, die nur das Verfahren erläutern (keine Warnung zum Ergebnis): Überschlag ohne Kohäsion,
// flache Kreise ohne Kohäsion. Sie stehen unter der Skizze, färben die Kopfzeile aber nicht.
// Ebenso der Hinweis „eigener Kreis ungünstiger“: Das Urteil bleibt beim gesuchten Kreis. Und „keine freie Gleitfläche
// nach Spencer gefunden“: Der Nachweis mit dem Gleitkreis nach Bishop (Kap. 9) ist vollständig und gilt; die freie Fläche ist eine
// zusätzliche Prüfung, ihr Ausbleiben macht das Ergebnis nicht zweifelhaft (Hinweis unter der Skizze und in der Karte).
// Ebenso „freie Fläche ganz in Boden mit φ = 0“ (slFreeCohesive): Sie bleibt zur sicheren Seite massgebend, der Hinweis
// erklärt nur, dass der Gleitkreis dort zuverlässiger ist (unter der Skizze und im Abschnitt der freien Fläche).
export const SLOPE_NOTES = ['slInfiniteNoCohesion', 'slShallowC0', 'slOwnCircleLower', 'slFreeNone', 'slFreeCohesive'];

// Name der massgebenden Methode der Böschung (sl.governs): Gleitkreis nach Bishop oder freie Gleitfläche nach Spencer
export const slopeGovernsName = (sl) => (sl && sl.governs === 'free'
  ? L('Freie Gleitfläche nach Spencer', 'free slip surface by Spencer')
  : L('Gleitkreis nach Bishop', 'slip circle by Bishop'));

// Kopfzeile im Modus Böschung: massgebend ist der Gleitkreis nach Bishop (F_min gegen F_erf), mit dem Umschalter
// slope.freeSurface das kleinere F von Kreis und freier Gleitfläche (sl.governs nennt die Methode)
function slopeStatus(model, result, available = {}) {
  if (!available.slope) return { level: 'hint', html: esc(L('Der Rechenkern für die Böschung fehlt noch – die Eingaben sind schon gespeichert.', 'The slope core is not available yet – your input is already saved.')) };
  const { errors, warnings } = resultMessages(result, { decimals: model.view.decimals });
  const sl = result && result.slope;
  if (!sl || !sl.ok || !sl.verdict || !Number.isFinite(sl.F)) return { level: 'bad', html: esc(errors[0] || L('Die Böschung liess sich nicht berechnen.', 'The slope could not be calculated.')) };
  const shown = verdictShown(sl.F, sl.Freq, sl.verdict.ok);
  // „<“ maskiert: Die Zeile wird als HTML gesetzt, und die Ansage für Bildschirmleser streicht alles zwischen < und >
  // Bemessungswerte nach SIA 267 (sl.design): F_d gegen die feste Grenze 1.00
  const method = slopeGovernsName(sl);
  const html = sl.design
    ? `F<sub>d</sub> = ${shown.value} ${sl.verdict.ok ? '≥' : '&lt;'} ${shown.limit} · ${esc(`${method}${L(', Bemessungswerte SIA 267', ', design values SIA 267')}`)}`
    : `F<sub>min</sub> = ${shown.value} ${sl.verdict.ok ? '≥' : '&lt;'} ${shown.limit} = F<sub>${esc(L('erf', 'req'))}</sub> · ${esc(method)}`;
  // Erläuterungen zum Verfahren (stehen bei fast jeder Böschung da) machen die Kopfzeile nicht gelb – nur echte Warnungen
  const warns = list(sl.warnings).some((item) => item && !SLOPE_NOTES.includes(item.code));
  return { level: sl.verdict.ok ? (warns ? 'warn' : 'ok') : 'bad', html };
}

// Meldungen des Fundaments, die nur das Verfahren erläutern: Setzung für die mittige Last (bei jeder Ausmitte). Sie
// stehen unter der Skizze, färben die Kopfzeile aber nicht.
export const FOOTING_NOTES = ['ftSettlementEccentric'];
// Einheit der Kräfte: Streifen je Meter, Einzelfundament ganz
const footingForceUnit = (ft) => (ft && ft.strip ? 'kN/m' : 'kN');

// Nachweis E_N,d ≤ R_N,d mit Zahlen, die das Urteil tragen (verdict.js, R ist berechnet: Stellen wie E)
export function footingVerdictHtml(ft, decimals = 2) {
  const v = ft && ft.verdict;
  if (!v || !Number.isFinite(v.E) || !Number.isFinite(v.R)) return '';
  const shown = verdictShown(v.E, v.R, v.ok, { digits: decimals, kind: 'le', limitDigits: null });
  const unit = footingForceUnit(ft);
  return `E<sub>N,d</sub> = ${shown.value} ${unit} ${v.ok ? '≤' : '&gt;'} R<sub>N,d</sub> = ${shown.limit} ${unit}`;
}

// Kopfzeile im Modus Fundament: Nachweis E_N,d ≤ R_N,d (ohne Last die Höchstlast), dazu die Setzung
function footingStatus(model, result, available = {}) {
  if (!available.footing) return { level: 'hint', html: esc(L('Der Rechenkern für das Fundament fehlt noch – die Eingaben sind schon gespeichert.', 'The footing core is not available yet – your input is already saved.')) };
  const { errors } = resultMessages(result, { decimals: model.view.decimals });
  const ft = result && result.footing;
  if (!ft || !ft.ok) return { level: 'bad', html: esc(errors[0] || L('Das Fundament liess sich nicht berechnen.', 'The footing could not be calculated.')) };
  const d = model.view.decimals;
  const unit = footingForceUnit(ft);
  const parts = [];
  if (ft.verdict) parts.push(footingVerdictHtml(ft, d));
  else if (ft.maxLoad && Number.isFinite(ft.maxLoad.Ed)) parts.push(`${esc(L('ohne Last: Höchstlast', 'no load: maximum load'))} E<sub>d,max</sub> = ${fx(ft.maxLoad.Ed, d)} ${unit}`);
  if (ft.settlement && Number.isFinite(ft.settlement.sCm)) parts.push(`s = ${fx(ft.settlement.sCm, d)} cm`);
  const warns = list(ft.warnings).some((item) => item && !FOOTING_NOTES.includes(item.code));
  const ok = !ft.verdict || ft.verdict.ok;
  return { level: ok ? (warns ? 'warn' : 'ok') : 'bad', html: parts.join(' · ') || esc(L('Fundament berechnet.', 'Footing calculated.')) };
}

// Wasserdruck im Kopf nur, wenn er wirkt (GWS auf oder unter der Sohle: W = 0, nicht „W = 0.00 kN/m“)
const waterActs = (ep) => !!(ep && ep.water && Number.isFinite(ep.water.E) && Math.abs(ep.water.E) > 1e-9);

// Stahlsorten mit W_erf, für die kein Profil der Tabelle reicht (sheet-pile.js suggestProfiles: je Serie und Stahlsorte
// ein Eintrag, name null, wenn keines reicht): { steels: ['S240', …], all }
export function sheetProfileGaps(sheet) {
  const W = (sheet && sheet.W) || {};
  const profiles = list(sheet && sheet.profiles);
  const needed = STEELS.filter((steel) => Number.isFinite(W[steel]) && profiles.some((p) => p && p.steel === steel));
  if (!needed.length) return { steels: [], all: false };
  const steels = needed.filter((steel) => !profiles.some((p) => p.steel === steel && p.name));
  return { steels, all: steels.length === needed.length };
}

// Nachweise der Stützmauer, soweit das Ergebnis sie als { ok } führt (Schema: docs/web/schema-stuetzmauer.md)
export function wallChecks(wall) {
  const names = { tipping: L('Kippen', 'overturning'), sliding: L('Gleiten', 'sliding'), soilPressure: L('Sohldruck', 'bearing pressure'), settlement: L('Setzung', 'settlement') };
  const out = [];
  for (const [key, name] of Object.entries(names)) {
    const part = wall && wall[key];
    if (part && typeof part === 'object' && typeof part.ok === 'boolean') out.push({ key, name, ok: part.ok });
  }
  return out;
}

// ---------------------------------------------------------------- Ergebnisse als HTML (ohne DOM)

const swatch = (index) => (index ? `<span class="gb-swatch" style="background: var(--gb-layer-${index})" aria-hidden="true"></span>` : '');
const tag = (text, cls = '') => `<span class="gb-tag${cls ? ` ${cls}` : ''}">${esc(text)}</span>`;

function sideTitle(kind) {
  if (kind === 'passive') return `${esc(L('Erdwiderstand (passive Seite)', 'Passive resistance'))} E<sub>ph</sub>`;
  if (kind === 'atRest') return `${esc(L('Ruhedruck', 'Earth pressure at rest'))} E<sub>0</sub>`;
  return `${esc(L('Aktiver Erddruck', 'Active earth pressure'))} E<sub>ah</sub>`;
}

const K_SYMBOL = { active: 'K<sub>ah</sub>', passive: 'K<sub>ph</sub>', atRest: 'K<sub>0</sub>' };

function sideTable(kind, side, d, colorOf) {
  const rows = list(side.parts).map((part) => {
    const tags = [];
    if (part.piece === 1) tags.push(tag(L('über GWS', 'above GWL')));
    if (part.piece === 2 || (part.wet && part.piece !== 1)) tags.push(tag(L('unter GWS', 'below GWL'), 'is-water'));
    if (part.continued) tags.push(tag(L('fortgesetzt', 'continued')));
    if (part.governs === 'min') tags.push(tag(L('Mindesterddruck', 'minimum pressure'), 'is-accent'));
    if (part.governs === 'net') tags.push(tag(L('mit Kohäsion', 'with cohesion'), 'is-accent'));
    if (part.net && Number.isFinite(part.net.t0)) tags.push(tag(`t₀ = ${fx(part.net.t0, d)} m`));
    // Kohäsion hebt den Druck in der ganzen Schicht auf: kein Angriffspunkt (z „–“ statt 0)
    const noForce = !!part.net && part.governs !== 'min' && Number.isFinite(part.E) && Math.abs(part.E) <= 1e-9;
    if (noForce) tags.push(tag(L('ganze Schicht in der Zugzone', 'whole layer in the tension zone')));
    const useMin = part.governs === 'min' && Number.isFinite(part.Kmin);
    const top = Number.isFinite(part.pTop) ? part.pTop : part.eTop;
    const bottom = Number.isFinite(part.pBottom) ? part.pBottom : part.eBottom;
    return `<tr><th scope="row">${swatch(colorOf ? colorOf(part.layerId) : 0)}${esc(part.piece ? `${part.nr}.${part.piece}` : String(part.nr ?? ''))}${tags.join('')}</th>`
      + `<td>${fx(part.top, 2)} – ${fx(part.bottom, 2)}</td>`
      + `<td>${fx(useMin ? part.Kmin : part.K, 3)}</td>`
      + `<td>${fx(top, d)}</td><td>${fx(bottom, d)}</td>`
      + `<td>${fx(part.E, d)}</td><td>${noForce ? '–' : fx(part.z, d)}</td></tr>`;
  }).join('');
  const sideZ = Number.isFinite(side.E) && Math.abs(side.E) <= 1e-9 ? '–' : fx(side.z, d);
  const head = `<tr><th scope="col">${esc(L('Schicht', 'Layer'))}</th><th scope="col">${esc(L('Tiefe', 'Depth'))}<small>m</small></th><th scope="col">${K_SYMBOL[kind]}<small>–</small></th>`
    + `<th scope="col">e ${esc(L('oben', 'top'))}<small>kN/m²</small></th><th scope="col">e ${esc(L('unten', 'bottom'))}<small>kN/m²</small></th>`
    + `<th scope="col">E<small>kN/m</small></th><th scope="col" title="${esc(L('Angriffspunkt: Tiefe ab Oberkante Gelände der aktiven Seite', 'Point of action: depth below ground level on the active side'))}">z<small>m</small></th></tr>`;
  const foot = `<tr><th scope="row" colspan="5">Σ ${kind === 'passive' ? 'E<sub>ph</sub>' : kind === 'atRest' ? 'E<sub>0</sub>' : 'E<sub>ah</sub>'}</th><td>${fx(side.E, d)}</td><td>${sideZ}</td></tr>`;
  // Bindige Schichten: e oben / e unten sind die massgebenden Ordinaten (im Lösungsweg e^netto bzw. e_min)
  const governed = list(side.parts).some((part) => part.governs === 'net' || part.governs === 'min');
  const note = governed ? `<p class="gb-muted">${esc(L('e oben / e unten: massgebende Ordinaten – mit Kohäsion die Netto-Werte (e − e_c bzw. e + e_c), beim Mindesterddruck die Werte mit φ_min = 40°.', 'e top / e bottom: governing ordinates – with cohesion the net values (e − e_c or e + e_c), for the minimum earth pressure the values with φ_min = 40°.'))}</p>` : '';
  return `<section><h3>${sideTitle(kind)}</h3><div class="gb-table-wrap"><table class="gb-table"><thead>${head}</thead><tbody>${rows}</tbody><tfoot>${foot}</tfoot></table></div>${note}</section>`;
}

function waterTable(water, d) {
  const rows = list(water.parts).map((part) => `<tr><th scope="row">${fx(part.top, 2)} – ${fx(part.bottom, 2)}</th><td>${fx(part.eTop, d)}</td><td>${fx(part.eBottom, d)}</td><td>${fx(part.E, d)}</td><td>${fx(part.z, d)}</td></tr>`).join('');
  const head = `<tr><th scope="col">${esc(L('Tiefe', 'Depth'))}<small>m</small></th><th scope="col">w ${esc(L('oben', 'top'))}<small>kN/m²</small></th><th scope="col">w ${esc(L('unten', 'bottom'))}<small>kN/m²</small></th><th scope="col">W<small>kN/m</small></th><th scope="col">z<small>m</small></th></tr>`;
  const foot = `<tr><th scope="row" colspan="3">Σ W</th><td>${fx(water.E, d)}</td><td>${fx(water.z, d)}</td></tr>`;
  const note = Number.isFinite(water.hw) ? `<p class="gb-muted">${escSub(L(`Wasserdruck (netto), Wasserhöhe h_w = ${fx(water.hw, 2)} m, γ_w = 10 kN/m³`, `Water pressure (net), water head h_w = ${fx(water.hw, 2)} m, γ_w = 10 kN/m³`))}</p>` : '';
  return `<section><h3>${esc(L('Wasserdruck', 'Water pressure'))} W</h3><div class="gb-table-wrap"><table class="gb-table"><thead>${head}</thead><tbody>${rows}</tbody><tfoot>${foot}</tfoot></table></div>${note}</section>`;
}

function polygonTable(polygon, d) {
  const names = { active: [L('aktiv', 'active'), 'E<sub>ah</sub>', 'E<sub>a</sub>', 'E<sub>av</sub>'], passive: [L('passiv', 'passive'), 'E<sub>ph</sub>', 'E<sub>p</sub>', 'E<sub>pv</sub>'], atRest: [L('Ruhedruck', 'at rest'), 'E<sub>0h</sub>', 'E<sub>0</sub>', 'E<sub>0v</sub>'] };
  const rows = [];
  const notes = [];
  for (const key of ['active', 'passive', 'atRest']) {
    const p = polygon && polygon[key];
    if (!p) continue;
    const [name, hSoil, eSym, vSym] = names[key];
    // mit Wasser ist die waagrechte Kraft nicht Σ E_ah der Tabelle oben: eigenes Zeichen wie im Lösungsweg
    const hSym = p.withWater && Number.isFinite(p.Ehw) ? hSoil.replace('</sub>', `,${esc(L('ges', 'tot'))}</sub>`) : hSoil;
    // Schichten mit verschiedenen δ_i: kein gemeinsames φ_m/δ, zerlegt je Schicht; θ ist die Neigung der Resultierenden
    const perLayer = esc(L('je Schicht', 'per layer'));
    // mit Wasserdruck: θ gilt für den Bodenanteil, die Resultierende samt waagrechtem Wasserdruck ist flacher (θ_ges)
    const water = !!(p.withWater && Number.isFinite(p.Ehw) && p.Eh > 0);
    const thetaAll = water ? (Math.atan2(p.Ev, p.Eh) * 180) / Math.PI : p.theta;
    rows.push(`<tr><th scope="row">${esc(name)}</th><td>${hSym} = ${fx(p.Eh, d)}</td><td>${p.layered ? '–' : `${fx(p.phiMean, 2)}°`}</td><td>${p.layered ? perLayer : `${fx(p.delta, 2)}°`}</td><td>${water ? `θ<sub>${esc(L('Boden', 'soil'))}</sub> = ` : ''}${fx(p.theta, 2)}°${water ? `<br><small>θ<sub>${esc(L('ges', 'tot'))}</sub> = ${fx(thetaAll, 2)}°</small>` : ''}</td><td>${eSym} = ${fx(p.E, d)}</td><td>${vSym} = ${fx(p.Ev, d)}</td></tr>`);
    if (p.layered) notes.push(esc(L(`${name}: Die Schichten haben verschiedene δ_i = δ/φ · φ_i; zerlegt wird je Schicht, vertikal = Σ E_h,i · tan(δ_i − α). θ ist die Neigung ${water ? 'des Bodenanteils' : 'der Resultierenden'}.`, `${name}: the layers have different δ_i = δ/φ · φ_i; each layer is resolved on its own, vertical = Σ E_h,i · tan(δ_i − α). θ is the inclination of the ${water ? 'soil part' : 'resultant'}.`)));
    // Eh = Boden + Wasser, Ehw = nur der Boden (earth-pressure.js, Poly)
    if (p.withWater && Number.isFinite(p.Ehw)) notes.push(escSub(L(`${name}: horizontal mit Wasser ${fx(p.Eh, d)} kN/m (Boden ${fx(p.Ehw, d)} + Wasser ${fx(p.Ewater, d)}); zerlegt wird nur der Bodenanteil. θ_Boden = ${fx(p.theta, 2)}° ist seine Neigung; die Resultierende mit Wasserdruck ist um θ_ges = ${fx(thetaAll, 2)}° geneigt.`, `${name}: horizontal with water ${fx(p.Eh, d)} kN/m (soil ${fx(p.Ehw, d)} + water ${fx(p.Ewater, d)}); only the soil part is resolved. θ_soil = ${fx(p.theta, 2)}° is its inclination; the resultant including water pressure is inclined by θ_tot = ${fx(thetaAll, 2)}°.`)));
  }
  if (!rows.length) return '';
  const head = `<tr><th scope="col">${esc(L('Seite', 'Side'))}</th><th scope="col">${esc(L('horizontal', 'horizontal'))}<small>kN/m</small></th><th scope="col">φ<sub>m</sub></th><th scope="col">δ</th><th scope="col" title="${esc(L('Neigung gegen die Horizontale: ohne Wasserdruck die der Resultierenden, mit Wasserdruck die des Bodenanteils (θ_ges: Resultierende samt Wasserdruck)', 'Inclination to the horizontal: without water pressure that of the resultant, with water pressure that of the soil part (θ_tot: resultant including water pressure)'))}">θ</th><th scope="col">${esc(L('Resultierende', 'Resultant'))}<small>kN/m</small></th><th scope="col">${esc(L('vertikal', 'vertical'))}<small>kN/m</small></th></tr>`;
  return `<section><h3>${esc(L('Kräfteparallelogramm', 'Parallelogram of forces'))}</h3><div class="gb-table-wrap"><table class="gb-table"><thead>${head}</thead><tbody>${rows.join('')}</tbody></table></div>${notes.map((html) => `<p class="gb-muted">${html}</p>`).join('')}</section>`;
}

export function ratioHtml(ratio, withWater = false) {
  if (!ratio || !Number.isFinite(ratio.value)) return '';
  const good = !!ratio.ok;
  const shown = verdictShown(ratio.value, ratio.required, good);
  return `<p class="gb-verdict ${good ? 'is-ok' : 'is-bad'}">E<sub>ph</sub> / E<sub>ah${withWater ? `,${esc(L('ges', 'tot'))}` : ''}</sub> = ${fx(ratio.Eph, 2)} / ${fx(ratio.Eah, 2)} = ${shown.value} ${good ? '≥' : '&lt;'} ${shown.limit} ${good ? '✓' : '✗'} `
    + `<span>${esc(good ? L('– Einbindung genügt', '– embedment is sufficient') : L('– Einbindung genügt nicht', '– embedment is not sufficient'))}</span></p>`;
}

// Erddruck-Tabellen nach dem Schema EP (docs/web/ARCHITEKTUR.md). colorOf(layerId) → Farbnummer der Schicht
export function earthHtml(ep, { decimals = 2, colorOf = null, available = true } = {}) {
  if (!available) return `<p class="gb-empty">${esc(L('Die Erddruck-Tabelle erscheint, sobald der Rechenkern bereitsteht.', 'The earth pressure table appears as soon as the calculation core is available.'))}</p>`;
  if (!ep || !ep.ok) return `<p class="gb-empty">${esc(L('Noch kein Ergebnis – siehe die Meldungen unter der Skizze und an den Eingabefeldern.', 'No result yet – see the messages below the sketch and at the input fields.'))}</p>`;
  const parts = [];
  for (const kind of ['active', 'passive', 'atRest']) {
    const side = ep[kind];
    if (side && list(side.parts).length) parts.push(sideTable(kind, side, decimals, colorOf));
  }
  if (ep.water && list(ep.water.parts).length) parts.push(waterTable(ep.water, decimals));
  parts.push(polygonTable(ep.polygon, decimals));
  // E_ph/E_ah gehört zur Wand mit Einbindung; die Spundwand weist Kap. 8 nach, die Stützmauer Kippen/Gleiten
  if (ep.mode !== 'wall' && ep.mode !== 'sheetPile') parts.push(ratioHtml(ep.ratio, !!(ep.polygon && ep.polygon.active && ep.polygon.active.withWater)));
  const html = parts.filter(Boolean).join('');
  return html || `<p class="gb-empty">${esc(L('Kein Erddruck: Die Schichten ergeben keine Kraft.', 'No earth pressure: the layers give no force.'))}</p>`;
}

const kvRow = (name, value, unit = '') => `<tr><th scope="row">${name}</th><td>${value}</td><td>${unit}</td></tr>`;

// Spundwand nach dem Ergebnis von computeSheetPile (docs/web/ARCHITEKTUR.md; fehlende Werte werden ausgelassen)
// T: Einbindetiefe der Eingabe – weicht sie von der massgebenden ab, bietet die Karte „übernehmen“ an (wie die
// Desktop-App, die T selbst übernimmt; hier rechnet solveSheetPileDepth und meldet einen Fallwechsel)
export function sheetHtml(sheet, { decimals = 2, available = true, T = null } = {}) {
  if (!available) return `<p class="gb-empty">${esc(L('Die Bemessung der Spundwand erscheint, sobald ihr Rechenkern bereitsteht. Der Erddruck ist oben schon gerechnet.', 'The sheet pile design appears as soon as its calculation core is available. The earth pressure above is already calculated.'))}</p>`;
  if (!sheet) return `<p class="gb-empty">${esc(L('Noch kein Ergebnis – zuerst muss der Erddruck berechenbar sein.', 'No result yet – the earth pressure must be calculable first.'))}</p>`;
  const d = decimals;
  const has = (value) => Number.isFinite(value);
  const parts = [];
  const rows = [];
  if (has(sheet.case)) rows.push(kvRow(esc(L('Grundwasserfall', 'Groundwater case')), esc(String(sheet.case)), ''));
  if (has(sheet.phi)) rows.push(kvRow('φ', fx(sheet.phi, 1), '°'));
  if (has(sheet.gamma)) rows.push(kvRow('γ', fx(sheet.gamma, 1), 'kN/m³'));
  if (has(sheet.Hfict)) rows.push(kvRow(`${esc(L('Fiktive Höhe', 'Fictitious height'))} H′`, fx(sheet.Hfict, d), 'm'));
  const coef = sheet.coef || {};
  if (has(coef.alpha)) rows.push(kvRow(`${esc(L('Beiwert', 'Coefficient'))} α`, atLeast(coef.alpha, 2), ''));
  if (has(coef.beta)) rows.push(kvRow(`${esc(L('Beiwert', 'Coefficient'))} β`, atLeast(coef.beta, 3), ''));
  if (has(coef.delta)) rows.push(kvRow(`${esc(L('Beiwert', 'Coefficient'))} δ`, deltaText(coef.delta, coef.source === 'table' || coef.deltaPerMille), ''));
  if (has(sheet.L)) rows.push(kvRow(`${esc(L('Erforderliche Länge', 'Required length'))} L<sub>${esc(L('erf', 'req'))}</sub>`, fx(sheet.L, d), 'm'));
  if (has(sheet.Treq)) rows.push(kvRow(`${esc(L('Erforderliche Einbindetiefe', 'Required embedment'))} T<sub>${esc(L('erf', 'req'))}</sub>`, fx(sheet.Treq, d), 'm'));
  if (has(sheet.M)) rows.push(kvRow(`${esc(L('Grösstes Moment', 'Maximum moment'))} M<sub>max</sub>`, fx(sheet.M, d), 'kNm/m'));
  if (has(sheet.A)) rows.push(kvRow(`${esc(L('Ankerkraft', 'Anchor force'))} A`, fx(sheet.A, d), 'kN/m'));
  if (rows.length) parts.push(`<section><h3>${esc(L('Bemessung', 'Design'))}</h3><table class="gb-kv"><tbody>${rows.join('')}</tbody></table></section>`);

  const W = sheet.W || {};
  const profiles = list(sheet.profiles);
  if (STEELS.some((steel) => has(W[steel]))) {
    const series = [...new Set(profiles.map((p) => p.series))];
    const cell = (name, steel) => {
      const p = profiles.find((item) => item.series === name && item.steel === steel);
      return p && p.name ? `${esc(String(p.name))} <small>(${fx(p.W, 0)})</small>` : '–';
    };
    const gaps = sheetProfileGaps(sheet);
    const head = `<tr><th scope="col">${esc(L('Stahlsorte', 'Steel grade'))}</th>${STEELS.map((steel) => `<th scope="col">${steel}</th>`).join('')}</tr>`;
    const body = `<tr><th scope="row">W<sub>${esc(L('erf', 'req'))}</sub> <small>cm³/m</small></th>${STEELS.map((steel) => `<td>${fx(W[steel], d)}</td>`).join('')}</tr>`
      + series.map((name) => `<tr><th scope="row">${esc(String(name))}</th>${STEELS.map((steel) => `<td>${cell(name, steel)}</td>`).join('')}</tr>`).join('');
    parts.push(`<section><h3>${esc(L('Widerstandsmoment und Profilvorschlag', 'Section modulus and suggested sections'))}</h3><div class="gb-table-wrap"><table class="gb-table"><thead>${head}</thead><tbody>${body}</tbody></table></div>`
      + `${series.length ? `<p class="gb-muted">${escSub(L('Je Profilreihe das kleinste Profil mit W ≥ W_erf (in Klammern W in cm³/m).', 'Per series the smallest section with W ≥ W_req (W in cm³/m in brackets).'))}</p>` : ''}`
      + `${gaps.steels.length ? `<p class="gb-verdict is-bad">${escSub(gaps.all
        ? L('Kein Profil reicht: W_erf ist grösser als das grösste Profil der Tabelle.', 'No section is enough: W_req exceeds the largest section in the table.')
        : L(`Kein Profil reicht für ${gaps.steels.join(', ')}.`, `No section is enough for ${gaps.steels.join(', ')}.`))} ✗${sheet.anchored ? '' : ` ${esc(L('Wand verankern oder abstützen.', 'Anchor or prop the wall.'))}`}</p>` : ''}</section>`);
  }

  const hyd = sheet.hydraulic;
  if (hyd) {
    if (hyd.needed === false) {
      parts.push(`<section><h3>${esc(L('Hydraulischer Grundbruch', 'Hydraulic heave'))}</h3><p class="gb-verdict is-info">${esc(L('Kein Nachweis nötig: Der Grundwasserspiegel liegt nicht über der Sohle.', 'No check needed: the groundwater level is not above excavation level.'))}</p></section>`);
    } else {
      const hRows = [];
      if (has(hyd.hw)) hRows.push(kvRow(`${esc(L('Wasserspiegeldifferenz', 'Head difference'))} h<sub>w</sub>`, fx(hyd.hw, d), 'm'));
      if (has(hyd.Gp)) hRows.push(kvRow(`${esc(L('Gewicht unter Auftrieb', 'Buoyant weight'))} G′`, fx(hyd.Gp, d), 'kN/m²'));
      if (has(hyd.treq)) hRows.push(kvRow(`${esc(L('Erforderliche Einbindetiefe', 'Required embedment'))} t<sub>${esc(L('erf', 'req'))}</sub>`, fxUp(hyd.treq, d), 'm'));
      if (has(hyd.treq) && has(hyd.length)) hRows.push(kvRow(`${esc(L('Länge allein aus dem Grundbruch', 'Length from heave alone'))} L<sub>hyd</sub> = ${has(sheet.u) && sheet.u > 0 ? 'u + ' : ''}H + t<sub>${esc(L('erf', 'req'))}</sub>`, fxUp(hyd.length, d), 'm'));
      const hydShown = verdictShown(hyd.F, hyd.Fmin, hyd.ok);
      const verdict = has(hyd.F) ? `<p class="gb-verdict ${hyd.ok ? 'is-ok' : 'is-bad'}">F = ${hydShown.value} ${hyd.ok ? '≥' : '&lt;'} F<sub>min</sub> = ${hydShown.limit} ${hyd.ok ? '✓' : '✗'}</p>` : '';
      parts.push(`<section><h3>${esc(L('Hydraulischer Grundbruch', 'Hydraulic heave'))}</h3><table class="gb-kv"><tbody>${hRows.join('')}</tbody></table>${verdict}</section>`);
    }
  }
  if (has(sheet.Tgov) || has(sheet.length)) {
    const bits = [];
    if (has(sheet.Tgov)) bits.push(`${esc(L('Massgebende Einbindetiefe', 'Governing embedment'))} T<sub>${esc(L('massg', 'gov'))}</sub> = ${fxUp(sheet.Tgov, d)} m`);
    if (has(sheet.length)) bits.push(`${esc(L('Profillänge', 'Section length'))} L<sub>${esc(L('Profil', 'section'))}</sub> = ${fxUp(sheet.length, d)} m`);
    const Tnew = sheetDepthOffer(sheet);
    const offer = has(Tnew) && has(T) && Math.abs(T - Tnew) > 0.005
      ? `<br><button type="button" class="small" data-action="sheet-adopt">${esc(L(`Einbindetiefe T = ${fx(Tnew, 2)} m übernehmen`, `Adopt embedment depth T = ${fx(Tnew, 2)} m`))}</button>`
      : '';
    parts.push(`<p class="gb-verdict is-info">${bits.join(' · ')}${offer}</p>`);
  }
  return parts.join('') || `<p class="gb-empty">${esc(L('Noch kein Ergebnis – siehe die Meldungen unter der Skizze und an den Eingabefeldern.', 'No result yet – see the messages below the sketch and at the input fields.'))}</p>`;
}

// Stützmauer nach dem Ergebnis von computeWall (retaining-wall.js): Nachweise Kippen und Gleiten, Sohldruck, Setzung
// und die Momententabelle um die Kippachse. Fehlende Teile werden ausgelassen.
const wallRowName = (row) => {
  if (row.kind === 'concrete') return L('Stützmauer (Beton)', 'Retaining wall (concrete)');
  if (row.kind === 'soil') return L('Erde über dem Fundament', 'Soil above the footing');
  if (row.kind === 'surcharge') return L('Auflast über der Ferse', 'Surcharge above the heel');
  if (row.kind === 'uplift') return L('Wasserdruck auf die Sohle U', 'Water pressure on the base U');
  const side = row.side === 'passive' ? L('passiv', 'passive') : row.side === 'water' ? L('Wasser', 'water') : L('aktiv', 'active');
  const type = row.type === 'cohesion' ? L(', Kohäsion', ', cohesion') : row.type === 'rect' ? L(', Rechteck', ', rectangle') : row.type === 'tri' ? L(', Dreieck', ', triangle')
    : row.type === 'surcharge' ? L(', Rechteck aus der Auflast', ', rectangle from the surcharge') : '';
  const nr = Number.isFinite(row.nr) ? ` ${L('Schicht', 'layer')} ${row.nr}${row.piece ? `.${row.piece}` : ''}` : '';
  return `${L('Druck', 'Pressure')} ${side}${nr}${type}`;
};
const wallUseName = (use, group) => {
  if (use === 'drive' && group === 'surcharge') return L('treibend (Auflast)', 'destabilising (surcharge)');
  if (use === 'drive' && group === 'water') return L('treibend (Wasser)', 'destabilising (water)');
  return {
    stab: L('haltend', 'stabilising'), drive: L('treibend', 'destabilising'), passive: L('haltend (passiv)', 'stabilising (passive)'),
    cohesion: L('mindert treibend', 'reduces destabilising'), none: '–',
  }[use] || '–';
};
// Nachweis „Zahl ≥ Grenzwert“: Zahl mit so vielen Stellen, dass sie zum Urteil passt (verdict.js, keine
// „1.35 < 1.35“); Minus als „−“. kind 'le' für e ≤ b/6, limitDigits null für berechnete Grenzen.
export function verdictShown(value, limit, ok, { digits = 2, kind = 'ge', limitDigits = 'exact' } = {}) {
  if (value === Infinity) return { value: '∞', limit: fx(limit, 2) };
  if (!Number.isFinite(value) || !Number.isFinite(limit)) return { value: fx(value, digits), limit: fx(limit, 2) };
  const t = verdictTexts(value, limit, ok, digits, kind, limitDigits);
  return { value: t.value.replace('-', '−'), limit: t.limit.replace('-', '−') };
}

// Ergebniskarte der Böschung (Schema: docs/web/schema-boeschung.md): drei Verfahren, massgebend der Gleitkreis; mit dem
// Umschalter slope.freeSurface dazu die freie Gleitfläche nach Spencer, massgebend die Fläche mit dem kleineren F (sl.governs)
export function slopeHtml(sl, { decimals = 2, available = true, suggest } = {}) {
  if (!available) return `<p class="gb-empty">${esc(L('Die Standsicherheit erscheint, sobald der Rechenkern der Böschung bereitsteht.', 'The stability result appears as soon as the slope calculation core is available.'))}</p>`;
  if (!sl) return `<p class="gb-empty">${esc(L('Noch kein Ergebnis – zuerst die Eingaben vervollständigen.', 'No result yet – complete the input first.'))}</p>`;
  const d = decimals;
  const has = (value) => Number.isFinite(value);
  const parts = [];
  const section = (title, rows, extra = '') => `<section><h3>${esc(title)}</h3>${rows.length ? `<table class="gb-kv"><tbody>${rows.join('')}</tbody></table>` : ''}${extra}</section>`;
  const g = sl.geometry;
  if (g && has(g.H) && has(g.beta)) {
    const rows = [kvRow(`${esc(L('Böschungshöhe', 'Slope height'))} H`, fx(g.H, d), 'm')];
    const bermList = list(g.berms);
    if (bermList.length && list(g.parts).length > 1) {
      // Mit Bermen: je Teil Neigung und Verhältnis, je Berme Höhe über dem Fuss und Breite
      for (const part of g.parts) {
        rows.push(kvRow(`${esc(L('Neigung Teil', 'Inclination part'))} ${part.nr} (${fx(part.y0, 2)} … ${fx(part.y1, 2)} m) ${part.nr === 1 ? 'β' : `β<sub>${part.nr - 1}</sub>`}`, `${pl(part.beta)}° = 1 : ${fx(part.n, 2)}`, ''));
      }
      for (const berm of bermList) {
        rows.push(kvRow(`${esc(L('Berme', 'Berm'))} ${berm.nr}: ${esc(L('Höhe über dem Fuss', 'height above the toe'))} z<sub>${berm.nr}</sub> | ${esc(L('Breite', 'width'))} b<sub>${berm.nr}</sub>`, `${fx(berm.y, d)} | ${fx(berm.b, d)}`, 'm'));
      }
    } else {
      rows.push(kvRow(`${esc(L('Neigung', 'Inclination'))} β`, pl(g.beta), '°'));
      if (has(g.n)) rows.push(kvRow(`${esc(L('Verhältnis Höhe : Länge', 'Ratio height : length'))}`, `1 : ${fx(g.n, 2)}`, ''));
    }
    if (has(g.L)) rows.push(kvRow(`${esc(L('Länge der Böschung (waagrecht)', 'Length of the slope (horizontal)'))} L`, fx(g.L, d), 'm'));
    parts.push(section(L('Böschung', 'Slope'), rows));
  }
  // Bemessungswerte nach SIA 267 (sl.design): alle Sicherheiten unten sind F_d (Index d), Grenze 1.00
  const dsg = sl.design && sl.design.method === 'sia267' ? sl.design : null;
  const di = dsg ? ',d' : '';
  if (dsg) parts.push(slopeDesignSection(dsg, d, section));
  const inf = sl.infinite && sl.infinite.governing;
  if (inf && has(inf.F)) {
    // Fälle heissen wie im Lösungsweg; „ohne Kohäsion“, wenn die Schicht eine hat (darum oft F < 1 trotz standfester Böschung)
    const caseText = inf.case === 'wet' ? L('Strömung parallel zum Hang', 'seepage parallel to the slope') : inf.case === 'm' ? L('Hangwasser mit Flurabstand', 'slope water below the surface') : L('trocken', 'dry');
    const infRow = list(sl.infinite.rows).find((row) => row && row.nr === inf.nr);
    const noC = infRow && infRow.c > 0 ? `, ${L('ohne Kohäsion', 'without cohesion')}` : '';
    const rows = [kvRow(`${esc(L('Sicherheit', 'Factor of safety'))} F<sub>∞${di}</sub> (${esc(L('Schicht', 'layer'))} ${inf.nr}, ${esc(caseText)}${esc(noC)})`, fx(inf.F, d), '')];
    parts.push(section(L('Unendlich lange Böschung (Überschlag)', 'Infinite slope (estimate)'), rows));
  }
  const w = sl.wedge;
  if (w && has(w.F)) {
    const rows = [kvRow(`${esc(L('Neigung der Gleitfuge', 'Inclination of the slip plane'))} θ`, fx(w.theta, 2), '°'),
      kvRow(`${esc(L('Sicherheit', 'Factor of safety'))} F<sub>${esc(L('Keil', 'wedge'))}${di}</sub> = R / T`, fx(w.F, d), '')];
    const onBerm = g && w.exit && has(w.exit.y) && w.exit.y < g.H - 1e-9 ? list(g.berms).find((b) => Math.abs(b.y - w.exit.y) <= 1e-6) : null;
    const bermNote = onBerm ? `<p class="gb-muted">${esc(L(`Die Gleitfuge tritt auf Berme ${onBerm.nr} aus.`, `The slip plane emerges on berm ${onBerm.nr}.`))}</p>` : '';
    parts.push(section(L('Starrkörper, ebene Gleitfuge durch den Fuss', 'Rigid body, planar slip surface through the toe'), rows,
      (w.atLimit ? `<p class="gb-muted">${esc(L('Das Minimum liegt am Rand: Die Gleitfuge fällt mit der Böschung zusammen (ohne Kohäsion wie die unendliche Böschung).', 'The minimum lies at the limit: the slip plane coincides with the slope face (without cohesion like the infinite slope).'))}</p>` : '') + bermNote));
  }
  const c = sl.circle;
  if (c && has(c.F)) {
    const rows = [];
    if (c.center && has(c.center.x)) rows.push(kvRow(`${esc(L('Mittelpunkt', 'Centre'))} M (x | y)`, `${fx(c.center.x, d)} | ${fx(c.center.y, d)}`, 'm'));
    if (has(c.R)) rows.push(kvRow(`${esc(L('Radius', 'Radius'))} R`, fx(c.R, d), 'm'));
    if (Array.isArray(c.slices)) rows.push(kvRow(esc(L('Lamellen', 'Slices')), String(c.slices.length), ''));
    if (c.search && has(c.search.tested)) rows.push(kvRow(esc(L('Untersuchte Kreise', 'Circles examined')), String(c.search.tested), ''));
    const withLoad = !!(g && g.load && g.load.q > 0);
    if (c.sums && has(c.sums.drive)) rows.push(kvRow(`${esc(L('Treibend', 'Driving'))} Σ ${withLoad ? '(W + P)' : 'W'}·sin α`, fx(c.sums.drive, d), 'kN/m'));
    if (c.sums && has(c.sums.resist)) rows.push(kvRow(`${esc(L('Haltend', 'Resisting'))} Σ ${esc(L('Widerstand', 'resistance'))} / m<sub>α</sub>`, fx(c.sums.resist, d), 'kN/m'));
    rows.push(kvRow(`${esc(L('Sicherheit', 'Factor of safety'))} F<sub>${esc(L('Kreis', 'circle'))}${di}</sub>`, fx(c.F, d), ''));
    // Mit dem Umschalter (freie Gleitfläche) steht das Urteil bei der massgebenden Fläche (sl.governs); ohne ihn wie bisher beim Kreis
    const circleGoverns = sl.governs !== 'free';
    parts.push(section(circleGoverns ? L('Gleitkreis nach Bishop (massgebend)', 'Slip circle by Bishop (governing)') : L('Gleitkreis nach Bishop', 'Slip circle by Bishop'), rows,
      circleGoverns ? slopeVerdictHtml(sl, dsg) : ''));
  }
  if ('free' in sl) parts.push(slopeFreeSection(sl, { decimals: d, design: !!dsg }, section));
  if (sl.ownCircle) parts.push(slopeOwnSection(sl.ownCircle, { decimals: d, design: !!dsg, Fmin: has(sl.F) ? sl.F : c && has(c.F) ? c.F : null, governs: sl.ownCircle.compare && sl.ownCircle.compare.governs }, section));
  // nicht erfüllt: Lösungsvorschläge (suggest = undefined: ohne Abschnitt, z. B. in Tests der Karte)
  if (suggest !== undefined) parts.push(slopeSuggestHtml(sl, suggest));
  return parts.join('') || `<p class="gb-empty">${esc(L('Kein Ergebnis – siehe die Meldungen unter der Skizze.', 'No result – see the messages below the sketch.'))}</p>`;
}

// ---------- Lösungsvorschläge (suggest.js, Wunsch vom 10.12.2026)
// Abschnitt der Böschung, nur wenn der Nachweis nicht erfüllt ist. Die Suche braucht einige Sekunden (viele Rechnungen
// mit Kreis- und Flächensuche) und läuft darum erst auf Knopfdruck. run: null (noch nicht gerechnet) |
// { status: 'running', n } | { status: 'done', result } (result von suggestSlope)
// F gegen F_erf als Text (Vorschläge der Böschung): reached(F) „F_min = … ≥ F_erf“, missed(F) mit „<“
function slopeFTexts(sl) {
  const v = sl.verdict;
  const design = !!(sl.design && sl.design.method === 'sia267');
  const Fs = design ? 'F<sub>d</sub>' : 'F<sub>min</sub>';
  const req = design ? fx(v.Freq, 2) : `${fx(v.Freq, 2)} = F<sub>${esc(L('erf', 'req'))}</sub>`;
  // Stellen wie im Urteil: knapp darunter „1.299 &lt; 1.30“ statt „1.30 &lt; 1.30“ (Prüfrunde 10.12.2026)
  return {
    reached: (F) => `${Fs} = ${verdictShown(F, v.Freq, true).value} ≥ ${req}`,
    missed: (F) => `${Fs} = ${verdictShown(F, v.Freq, false).value} &lt; ${req}`,
  };
}

export function slopeSuggestHtml(sl, run) {
  const v = sl && sl.verdict;
  if (!v || v.ok || !Number.isFinite(v.F) || !Number.isFinite(v.Freq)) return '';
  const head = `<h3>${esc(L('Lösungsvorschläge', 'Suggested solutions'))}</h3>`;
  const wrap = (html) => `<section class="gb-suggest" data-suggest="slope">${head}${html}</section>`;
  if (!run) {
    return wrap(`<p class="gb-muted">${esc(L(
      'Der Nachweis ist nicht erfüllt. Grundbauer kann ausrechnen, wie flach die Böschung sein müsste und – mit Grundwasser – wie tief der Wasserspiegel; je nur eine Grösse verändert. Das dauert einige Sekunden.',
      'The check is not satisfied. Grundbauer can work out how flat the slope would have to be and – with groundwater – how deep the water table; only one quantity changed at a time. This takes a few seconds.'))}</p>`
      + `<p><button type="button" class="small" data-action="slope-suggest">${esc(L('Lösung vorschlagen', 'Suggest a solution'))}</button></p>`);
  }
  if (run.status === 'running') {
    return wrap(`<p class="gb-muted" aria-live="polite">${esc(L(`Rechnet … (${run.n || 1}. Rechnung)`, `Calculating … (run ${run.n || 1})`))}</p>`);
  }
  const r = run.result;
  const options = r && Array.isArray(r.options) ? r.options : [];
  const out = [];
  const { reached, missed } = slopeFTexts(sl);
  const button = (kind, text) => `<br><button type="button" class="small" data-action="suggest-apply" data-kind="${kind}">${esc(text)}</button>`;
  for (const o of options) {
    if (o.kind === 'flatter' && o.ok) {
      const parts = o.parts.map((p) => `${p.nr === 1 ? 'β' : `β<sub>${p.nr - 1}</sub>`} = ${pl(p.angle)}° = 1 : ${fx(p.n, 2)} (${esc(L('bisher', 'was'))} 1 : ${fx(p.n0, 2)})`);
      out.push(`<p class="gb-verdict is-info" data-option="flatter">${esc(L('Flacher', 'Flatter'))}: ${parts.join(', ')} → ${reached(o.F)}`
        + `${button('flatter', o.parts.length > 1 ? L('Neigungen übernehmen', 'Adopt inclinations') : L('Neigung übernehmen', 'Adopt inclination'))}</p>`);
    } else if (o.kind === 'flatter') {
      out.push(`<p class="gb-muted" data-option="flatter">${esc(L('Flacher allein reicht nicht: auch mit 5° nur', 'Flatter alone is not enough: even at 5° only'))} ${missed(o.F)}.</p>`);
    } else if (o.kind === 'water' && o.ok) {
      const parallel = !!(sl.geometry && sl.geometry.water && sl.geometry.water.kind === 'parallel');
      const what = o.gws === null
        ? esc(L('Ohne Grundwasser (ganz abgesenkt)', 'Without groundwater (fully lowered)'))
        : parallel
          ? `${esc(L('Hangwasser tiefer: Flurabstand', 'Slope water lower: depth below the surface'))} ${fx(o.gws, 2)} m (${esc(L('bisher', 'was'))} ${fx(o.gws0, 2)} m)`
          : `${esc(L('Grundwasser tiefer', 'Groundwater lower'))}: ${fx(o.gws, 2)} m ${esc(L('unter der Krone', 'below the crest'))} (${esc(L('bisher', 'was'))} ${fx(o.gws0, 2)} m)`;
      out.push(`<p class="gb-verdict is-info" data-option="water">${what} → ${reached(o.F)}${button('water', o.gws === null ? L('Ohne Grundwasser rechnen', 'Calculate without groundwater') : L('Wasserspiegel übernehmen', 'Adopt water level'))}</p>`);
    } else if (o.kind === 'water') {
      out.push(`<p class="gb-muted" data-option="water">${esc(L('Grundwasser absenken allein reicht nicht: auch ohne Grundwasser nur', 'Lowering the groundwater alone is not enough: even without groundwater only'))} ${missed(o.F)}.</p>`);
    }
  }
  if (!out.length) out.push(`<p class="gb-muted">${esc(L('Kein Vorschlag gefunden.', 'No suggestion found.'))}</p>`);
  out.push(`<p class="gb-muted">${esc(L(
    'Je Vorschlag ist nur eine Grösse verändert, zur sicheren Seite gerundet (1 : n auf 0.05, Wasserspiegel auf 5 cm) und damit nachgerechnet. Andere Wege: Berme, Auflast weiter weg, Boden verbessern oder die Böschung sichern.',
    'Each suggestion changes only one quantity, rounded to the safe side (1 : n to 0.05, water level to 5 cm) and recalculated with it. Other ways: a berm, the surcharge further away, improving the soil or securing the slope.'))}</p>`);
  return wrap(out.join(''));
}

// Abschnitt des Fundaments (suggestFooting, rechnet schnell und darum sofort): kleinste Breite, mit der der Grundbruch
// erfüllt ist und die klaffende Fuge höchstens bis zur Hälfte reicht
export function footingSuggestHtml(sug) {
  if (!sug) return '';
  const head = `<h3>${esc(L('Lösungsvorschlag', 'Suggested solution'))}</h3>`;
  const wrap = (html) => `<section class="gb-suggest" data-suggest="footing">${head}${html}</section>`;
  if (!sug.ok) {
    return wrap(`<p class="gb-muted">${esc(L(
      'Auch mit der grössten Breite (100 m) ist der Grundbruch nicht erfüllt – Last, Einbindetiefe oder Boden prüfen.',
      'Even with the largest width (100 m) the bearing capacity is not satisfied – check the load, the embedment depth or the soil.'))}</p>`);
  }
  const dims = sug.strip ? `b = ${fx(sug.b, 2)} m` : `b × l = ${fx(sug.b, 2)} × ${fx(sug.l, 2)} m`;
  const was = sug.strip ? `${fx(sug.b0, 2)} m` : `${fx(sug.b0, 2)} × ${fx(sug.l0, 2)} m`;
  // knapp unter 1: eine Stelle mehr, damit nicht „1.00 ≤ 1“ dasteht
  const etaDigits = Number.isFinite(sug.eta) && sug.eta < 1 && fixed(sug.eta, 2) === '1.00' ? 3 : 2;
  const eta = Number.isFinite(sug.eta) ? ` → η = E<sub>N,d</sub> / R<sub>N,d</sub> = ${fx(sug.eta, etaDigits)} ≤ 1` : '';
  return wrap(`<p class="gb-verdict is-info" data-option="width">${esc(L('Breiter', 'Wider'))}: ${dims} (${esc(L('bisher', 'was'))} ${was})${eta}`
    + `<br><button type="button" class="small" data-action="suggest-apply" data-kind="width">${esc(L(`${dims} übernehmen`, `Adopt ${dims}`))}</button></p>`
    + `<p class="gb-muted">${esc(L(
      `Kleinste Breite auf 5 cm, mit der der Grundbruch erfüllt ist und die klaffende Fuge höchstens bis zur Hälfte reicht${sug.strip ? '' : '; b und l im selben Verhältnis wie bisher'}. Gerechnet mit derselben Last: Das grössere Eigengewicht des Fundaments in V_G nachführen und neu prüfen.`,
      `Smallest width to 5 cm with which the bearing capacity is satisfied and the gaping joint reaches at most half${sug.strip ? '' : '; b and l in the same ratio as before'}. Calculated with the same load: add the larger self-weight of the footing to V_G and check again.`)).replace('V_G', 'V<sub>G</sub>')}</p>`);
}

// ---------- Leiste „Lösungsvorschläge“ unter der Skizze (Wunsch vom 10.12.2026: „Vorschläge, die man per Knopf einfach
// drücken kann, die besten Optionen zuerst“). Jede Berechnung liefert Einträge { kind, ok, cost, button, result, action };
// suggestBarHtml ordnet die erfüllten nach cost – kleinste Änderung zuerst (Verhältnis zum bisherigen Wert), bei der
// Stützmauer am wenigsten zusätzlicher Beton – und markiert den ersten als „empfohlen“. Wege, die allein nicht reichen,
// stehen grau darunter (ok false, text).

const cmText = (v) => `${pl(v)} cm`;
const wasText = (text) => `${esc(L('bisher', 'was'))} ${text}`;

// crest: Kote der Krone im Koten-Modus (sonst NaN) – dann nennt der Wasser-Vorschlag die Kote wie das Feld
// Meldung nach „Übernehmen“: Tiefe unter der Krone bzw. Flurabstand, im Koten-Modus mit der Kote
function waterAdoptedText(gws) {
  const m = state.model;
  if (m.slope && m.slope.water === 'parallel') return L(`Flurabstand des Hangwassers ${pl(gws)} m übernommen`, `Slope water depth ${pl(gws)} m adopted`);
  const crest = slopeLevelsOn(m) ? slopeLevels(m, slopeToeAnchor).crest : NaN;
  return Number.isFinite(crest)
    ? L(`Wasserspiegel auf Kote ${fx(crest - gws, 2)} (${pl(gws)} m unter der Krone) übernommen`, `Water level at elevation ${fx(crest - gws, 2)} (${pl(gws)} m below the crest) adopted`)
    : L(`Wasserspiegel ${pl(gws)} m unter der Krone übernommen`, `Water level ${pl(gws)} m below the crest adopted`);
}

export function slopeSuggestItems(sl, run, H, crest = NaN) {
  const v = sl && sl.verdict;
  const r = run && run.status === 'done' ? run.result : null;
  if (!v || v.ok || !Number.isFinite(v.F) || !Number.isFinite(v.Freq) || !r || !Array.isArray(r.options)) return [];
  const { reached, missed } = slopeFTexts(sl);
  const parallel = !!(sl.geometry && sl.geometry.water && sl.geometry.water.kind === 'parallel');
  const items = [];
  for (const o of r.options) {
    if (o.kind === 'flatter' && o.ok) {
      const ratios = o.parts.map((p) => `1 : ${fx(p.n, 2)}`).join(', ');
      const button = o.parts.length === 1
        ? L(`Neigung 1 : ${fx(o.parts[0].n, 2)} (β = ${pl(o.parts[0].angle)}°) übernehmen`, `Adopt inclination 1 : ${fx(o.parts[0].n, 2)} (β = ${pl(o.parts[0].angle)}°)`)
        : L(`Neigungen ${ratios} übernehmen`, `Adopt inclinations ${ratios}`);
      const was = o.parts.map((p) => `1 : ${fx(p.n0, 2)}`).join(', ');
      items.push({ kind: 'flatter', ok: true, cost: Math.max(...o.parts.map((p) => p.n / p.n0 - 1)), button: esc(button), result: `${wasText(was)} → ${reached(o.F)}` });
    } else if (o.kind === 'flatter') {
      items.push({ kind: 'flatter', ok: false, text: `${esc(L('Flacher allein reicht nicht: auch mit 5° nur', 'Flatter alone is not enough: even at 5° only'))} ${missed(o.F)}.` });
    } else if (o.kind === 'water' && o.ok) {
      const button = o.gws === null
        ? L('Ohne Grundwasser rechnen', 'Calculate without groundwater')
        : parallel
          ? L(`Flurabstand des Hangwassers ${pl(o.gws)} m übernehmen`, `Adopt slope water depth ${pl(o.gws)} m`)
          : Number.isFinite(crest)
            ? L(`Wasserspiegel auf Kote ${fx(crest - o.gws, 2)} (${pl(o.gws)} m unter der Krone) übernehmen`, `Adopt water level at elevation ${fx(crest - o.gws, 2)} (${pl(o.gws)} m below the crest)`)
            : L(`Wasserspiegel ${pl(o.gws)} m unter der Krone übernehmen`, `Adopt water level ${pl(o.gws)} m below the crest`);
      const cost = o.gws === null ? 10 : (o.gws - o.gws0) / Math.max(Number.isFinite(H) ? H : 1, 0.01);
      const was = !parallel && Number.isFinite(crest) && Number.isFinite(o.gws0) ? fx(crest - o.gws0, 2) : `${pl(o.gws0)} m`;
      items.push({ kind: 'water', ok: true, cost, button: esc(button), result: `${wasText(was)} → ${reached(o.F)}` });
    } else if (o.kind === 'water') {
      items.push({ kind: 'water', ok: false, text: `${esc(L('Grundwasser absenken allein reicht nicht: auch ohne Grundwasser nur', 'Lowering the groundwater alone is not enough: even without groundwater only'))} ${missed(o.F)}.` });
    }
  }
  return items;
}

// η des Fundaments; knapp unter 1 eine Stelle mehr, damit nicht „1.00 ≤ 1“ dasteht
function etaText(eta) {
  if (!Number.isFinite(eta)) return '';
  const digits = eta < 1 && fixed(eta, 2) === '1.00' ? 3 : 2;
  return `η = E<sub>N,d</sub> / R<sub>N,d</sub> = ${fx(eta, digits)} ≤ 1`;
}

// Breiter und tiefer sind mit derselben Last gerechnet (Schema Fundament); das Mehrgewicht gehört in V_G
// (Prüfrunde 10.12.2026: t 0.80 → 2.15 m gab η 0.995, mit nachgeführtem V_G 1.025)
const FOOTING_WEIGHT_NOTE = () => esc(L(
  'Breiter und tiefer sind mit derselben Last gerechnet: Das Mehrgewicht von Fundament und Überschüttung (etwa Δb · t · γ bzw. Δt · b · γ) in V_G nachführen und neu prüfen.',
  'Wider and deeper are calculated with the same load: add the extra weight of footing and backfill (about Δb · t · γ or Δt · b · γ) to V_G and check again.',
));

export function footingSuggestItems(width, depth) {
  const items = [];
  if (width && width.ok) {
    const dims = width.strip ? `b = ${fx(width.b, 2)} m` : `b × l = ${fx(width.b, 2)} × ${fx(width.l, 2)} m`;
    const was = width.strip ? `${fx(width.b0, 2)} m` : `${fx(width.b0, 2)} × ${fx(width.l0, 2)} m`;
    items.push({ kind: 'width', ok: true, cost: width.b / width.b0 - 1, button: esc(L(`${dims} übernehmen`, `Adopt ${dims}`)), result: `${wasText(was)} → ${etaText(width.eta)}`, note: FOOTING_WEIGHT_NOTE });
  } else if (width) {
    // die wirklich geprüfte grösste Fläche nennen (Rechteck: l = 1000 m kann vor b = 100 m die Grenze sein)
    const bM = Number.isFinite(width.bMax) ? width.bMax : 100;
    const most = !width.strip && Number.isFinite(width.lMax) ? `b × l = ${fx(bM, 2)} × ${fx(width.lMax, 2)} m` : `b = ${fx(bM, 2)} m`;
    items.push({ kind: 'width', ok: false, text: esc(L(`Breiter allein reicht nicht: auch mit ${most} nicht erfüllt.`, `Wider alone is not enough: not satisfied even with ${most}.`)) });
  }
  if (depth && depth.ok) {
    // tiefer gegen breiter: Änderung im Verhältnis zur Breite (1 m tiefer bei b = 2 m zählt wie 50 % breiter)
    const b = width && Number.isFinite(width.b0) ? width.b0 : 1;
    items.push({ kind: 'depth', ok: true, cost: (depth.t - depth.t0) / Math.max(b, 0.1), button: esc(L(`Einbindetiefe t = ${fx(depth.t, 2)} m übernehmen`, `Adopt embedment t = ${fx(depth.t, 2)} m`)), result: `${wasText(`${fx(depth.t0, 2)} m`)} → ${etaText(depth.eta)}`, note: FOOTING_WEIGHT_NOTE });
  } else if (depth) {
    items.push({ kind: 'depth', ok: false, text: esc(L(`Tiefer allein reicht nicht: auch mit t = ${fx(depth.max, 2)} m nicht erfüllt.`, `Deeper alone is not enough: not satisfied even with t = ${fx(depth.max, 2)} m.`)) });
  }
  return items;
}

function concreteText(a) {
  return Number.isFinite(a) && a > 0 ? ` · +${fx(a, 2)} m² ${esc(L('Beton je m', 'concrete per m'))}` : '';
}

const WALL_PART_NAMES = { heel: ['Ferse', 'heel', 'b<sub>R</sub>'], toe: ['Sporn', 'toe', 'b<sub>L</sub>'] };

export function wallSuggestItems(sug) {
  if (!sug || !Array.isArray(sug.options)) return [];
  const has = (v) => Number.isFinite(v);
  const checkText = (c) => [
    c && has(c.S) ? `${esc(L('Kippen', 'overturning'))} S = ${fx(c.S, 2)} ≥ 1` : '',
    c && has(c.F) ? `${esc(L('Gleiten', 'sliding'))} F = ${fx(c.F, 2)} ≥ 1` : '',
  ].filter(Boolean).join(', ');
  const gapText = (o) => (o.gaping && o.check && has(o.check.e) && has(o.check.kern)
    ? ` · <strong>${esc(L('Sohlfuge klafft', 'base joint opens'))}</strong>: e = ${fx(o.check.e, 2)} m > b/6 = ${fx(o.check.kern, 2)} m`
    : '');
  const reached = (o) => `${checkText(o.check)}${concreteText(o.concrete)}${gapText(o)}`;
  const items = [];
  for (const o of sug.options) {
    if (o.kind === 'key') {
      const newKey = !(o.value0 > 0);
      if (o.ok) {
        const button = newKey
          ? L(`Schubnocke ${pl(o.keyB)} × ${pl(o.value)} cm übernehmen`, `Adopt shear key ${pl(o.keyB)} × ${pl(o.value)} cm`)
          : L(`Schubnocke ${pl(o.value)} cm tief übernehmen`, `Adopt shear key ${pl(o.value)} cm deep`);
        const was = newKey ? esc(L('bisher ohne Nocke', 'no key so far')) : wasText(cmText(o.value0));
        items.push({ kind: 'key', ok: true, cost: o.cost, caution: o.gaping, button: esc(button), result: `${was} → ${reached(o)}` });
      } else {
        const why = o.noPassive
          ? L(' Vor der Mauer ist keine Schicht eingegeben; die Nocke hält nur über den Erdwiderstand.', ' No layer is entered in front of the wall; the key only holds through the passive resistance.')
          : '';
        items.push({ kind: 'key', ok: false, text: esc(L(`Schubnocke allein reicht nicht: auch ${pl(o.value)} cm tief nicht erfüllt.`, `A shear key alone is not enough: not satisfied even ${pl(o.value)} cm deep.`) + why) });
      }
      continue;
    }
    const part = WALL_PART_NAMES[o.kind];
    if (!part) continue;
    const [de, en, symbol] = part;
    if (o.ok) {
      items.push({ kind: o.kind, ok: true, cost: o.cost, caution: o.gaping, button: `${esc(L(de, `Adopt ${en}`))} ${symbol} = ${esc(cmText(o.value))}${esc(L(' übernehmen', ''))}`,
        result: `${wasText(cmText(o.value0))} → ${reached(o)}` });
    } else {
      items.push({ kind: o.kind, ok: false, text: `${esc(L(`${de} allein reicht nicht: auch mit`, `A longer ${en} alone is not enough: not satisfied even with`))} ${symbol} = ${esc(cmText(o.value))}${esc(L(' nicht erfüllt.', '.'))}` });
    }
  }
  return items;
}

// Mit Wasserdruck heisst das Verhältnis E_ph / E_ah,ges wie in Kopf und Karte (Prüfrunde 10.12.2026)
export function earthSuggestItems(sug) {
  if (!sug) return [];
  const ratio = `E<sub>ph</sub> / E<sub>ah${sug.withWater ? `,${esc(L('ges', 'tot'))}` : ''}</sub>`;
  if (!sug.ok) return [{ kind: 'embedment', ok: false, text: `${esc(L(`Tiefer allein reicht nicht: auch mit T = ${fx(sug.max, 2)} m ist`, `Deeper alone is not enough: even with T = ${fx(sug.max, 2)} m`))} ${ratio} ${esc(L('zu klein.', 'is too small.'))}` }];
  const shown = verdictShown(sug.value, sug.required, true);
  return [{ kind: 'embedment', ok: true, cost: 0, button: esc(L(`Einbindetiefe T = ${fx(sug.T, 2)} m übernehmen`, `Adopt embedment depth T = ${fx(sug.T, 2)} m`)),
    result: `${wasText(`${fx(sug.T0, 2)} m`)} → ${ratio} = ${shown.value} ≥ ${shown.limit}` }];
}

// Spundwand: die Einbindetiefe reicht nicht (T < T_massg) – derselbe Weg wie der Knopf in der Karte (sheet-adopt)
export function sheetSuggestItems(T, Tnew) {
  if (!Number.isFinite(T) || !Number.isFinite(Tnew) || !(Tnew > T + 0.005)) return [];
  return [{ kind: 'sheetDepth', action: 'sheet-adopt', ok: true, cost: 0, button: esc(L(`Einbindetiefe T = ${fx(Tnew, 2)} m übernehmen`, `Adopt embedment depth T = ${fx(Tnew, 2)} m`)),
    result: `${wasText(`${fx(T, 2)} m`)} → T ≥ T<sub>${esc(L('massg', 'gov'))}</sub>` }];
}

export function suggestBarHtml(items, { running = false, n = 0, concrete = false } = {}) {
  const list = Array.isArray(items) ? items : [];
  const ok = list.filter((item) => item.ok).sort((a, c) => a.cost - c.cost);
  const no = list.filter((item) => !item.ok && item.text);
  if (!ok.length && !no.length && !running) return '';
  const order = ok.length > 1
    ? ` <span class="gb-sbar-order">${esc(concrete ? L('beste zuerst: am wenigsten zusätzlicher Beton', 'best first: least additional concrete') : L('beste zuerst: kleinste Änderung', 'best first: smallest change'))}</span>`
    : '';
  const rows = ok.map((item, i) => `<li><button type="button" class="small${i === 0 ? ' primary' : ''}" data-action="${item.action || 'suggest-apply'}" data-kind="${esc(item.kind)}">${item.button}</button>`
    + `${i === 0 && ok.length > 1 && !item.caution ? ` <span class="gb-tag is-accent">${esc(L('empfohlen', 'recommended'))}</span>` : ''}`
    + ` <span class="gb-sbar-result">${item.result}</span></li>`);
  const parts = [`<h3>${esc(L('Lösungsvorschläge', 'Suggested solutions'))}${order}</h3>`];
  if (rows.length) parts.push(`<ol class="gb-sbar-list">${rows.join('')}</ol>`);
  if (running) parts.push(`<p class="gb-muted">${esc(L(`Sucht Lösungen … (${n || 1}. Rechnung)`, `Searching for solutions … (run ${n || 1})`))}</p>`);
  for (const item of no) parts.push(`<p class="gb-muted">${item.text}</p>`);
  // Hinweise der Knöpfe (je Text einmal), z. B. Mehrgewicht des Fundaments
  const notes = [...new Set(ok.map((item) => (typeof item.note === 'function' ? item.note() : item.note)).filter(Boolean))];
  for (const text of notes) parts.push(`<p class="gb-muted gb-sbar-note">${text}</p>`);
  if (rows.length) parts.push(`<p class="gb-muted gb-sbar-note">${esc(L('Je Vorschlag ist nur eine Grösse verändert und damit nachgerechnet; ↶ macht ihn rückgängig.', 'Each suggestion changes only one quantity and was recalculated with it; ↶ undoes it.'))}</p>`);
  return `<section class="gb-sbar" aria-label="${esc(L('Lösungsvorschläge', 'Suggested solutions'))}">${parts.join('')}</section>`;
}

// Urteil der Böschung als Leiste (sl.verdict): F_min gegen F_erf bzw. F_d gegen 1.00 (SIA 267)
function slopeVerdictHtml(sl, dsg) {
  if (!sl.verdict || !Number.isFinite(sl.verdict.F) || !Number.isFinite(sl.verdict.Freq)) return '';
  const shown = verdictShown(sl.verdict.F, sl.verdict.Freq, sl.verdict.ok);
  return dsg
    ? `<p class="gb-verdict ${sl.verdict.ok ? 'is-ok' : 'is-bad'}">F<sub>d</sub> = ${shown.value} ${sl.verdict.ok ? '≥' : '&lt;'} ${shown.limit} (SIA 267) ${sl.verdict.ok ? '✓' : '✗'}</p>`
    : `<p class="gb-verdict ${sl.verdict.ok ? 'is-ok' : 'is-bad'}">F<sub>min</sub> = ${shown.value} ${sl.verdict.ok ? '≥' : '&lt;'} ${shown.limit} = F<sub>${esc(L('erf', 'req'))}</sub> ${sl.verdict.ok ? '✓' : '✗'}</p>`;
}

// Abschnitt „Freie Gleitfläche nach Spencer“ der Ergebniskarte (nur mit dem Umschalter slope.freeSurface; sl.free,
// Schema Free in docs/web/schema-boeschung.md): Ein- und Austritt, Breite, Dicke, Lamellen, Neigung θ der
// Zwischenkräfte, F_Spencer, Vergleich mit dem Gleitkreis und – wenn die freie Fläche massgebend ist – das Urteil.
// sl.free = null: keine zulässige Fläche gefunden (Text von slFreeNone), massgebend bleibt der Kreis.
export function slopeFreeSection(sl, { decimals = 2, design = false } = {}, section = null) {
  const d = decimals;
  const has = (value) => Number.isFinite(value);
  const box = section || ((title, rows, extra = '') => `<section><h3>${esc(title)}</h3>${rows.length ? `<table class="gb-kv"><tbody>${rows.join('')}</tbody></table>` : ''}${extra}</section>`);
  const fr = sl && sl.free;
  const di = design ? ',d' : '';
  const governs = !!(fr && sl.governs === 'free');
  const title = governs ? L('Freie Gleitfläche nach Spencer (massgebend)', 'Free slip surface by Spencer (governing)') : L('Freie Gleitfläche nach Spencer', 'Free slip surface by Spencer');
  const about = esc(L(
    'Nicht in Kap. 9. Spencer erfüllt Kräfte- und Momentengleichgewicht (Zwischenkräfte parallel unter dem Winkel θ); massgebend ist das kleinere F von Gleitkreis und freier Fläche.',
    'Not in ch. 9. Spencer satisfies force and moment equilibrium (interslice forces parallel at the angle θ); the smaller F of slip circle and free surface governs.'));
  if (!fr) return box(L('Freie Gleitfläche nach Spencer', 'Free slip surface by Spencer'), [], `<p class="gb-muted">${escSub(message({ code: 'slFreeNone', params: {} }))}</p><p class="gb-muted">${about}</p>`);
  const point = (p) => (p && has(p.x) ? `${fx(p.x, d)} | ${fx(p.y, d)}` : '–');
  const rows = [
    kvRow(`${esc(L('Eintritt', 'Entry'))} (x | y)`, point(fr.entry), 'm'),
    kvRow(`${esc(L('Austritt', 'Exit'))} (x | y)`, point(fr.exit), 'm'),
  ];
  if (has(fr.width)) rows.push(kvRow(`${esc(L('Breite des Gleitkörpers', 'Width of the sliding body'))} b`, fx(fr.width, d), 'm'));
  if (has(fr.thickness)) rows.push(kvRow(`${esc(L('Dicke des Gleitkörpers', 'Thickness of the sliding body'))} t`, fx(fr.thickness, d), 'm'));
  // Zugriss am oberen Ende (zu viel Zug ohne Riss): Tiefe, Ort und Wasser im Riss
  const ck = fr.crack;
  if (ck && has(ck.depth) && has(ck.x)) {
    rows.push(kvRow(`${esc(L('Zugriss', 'Tension crack'))} z<sub>c</sub>`, `${fx(ck.depth, d)} <span class="gb-muted">(${esc(L('bei', 'at'))} x = ${fx(ck.x, d)})</span>`, 'm'));
    if (has(ck.water) && ck.water > 0 && has(ck.Pw)) rows.push(kvRow(`${esc(L('Wasser im Riss', 'Water in the crack'))} h<sub>w</sub> · P<sub>w</sub> = ½·γ<sub>w</sub>·h<sub>w</sub>²`, `${fx(ck.water, d)} m · ${fx(ck.Pw, d)}`, 'kN/m'));
  }
  rows.push(kvRow(esc(L('Lamellen', 'Slices')), String(list(fr.slices).length), ''));
  if (has(fr.theta)) rows.push(kvRow(`${esc(L('Neigung der Zwischenkräfte', 'Inclination of the interslice forces'))} θ`, fx(fr.theta, 2), '°'));
  rows.push(kvRow(`${esc(L('Sicherheit', 'Factor of safety'))} F<sub>Spencer${di}</sub>`, fx(fr.F, d), ''));
  const c = sl.circle;
  if (c && has(c.F) && has(fr.F)) {
    const n = apartDigits(fr.F, c.F, d);
    const same = fixed(fr.F, n) === fixed(c.F, n);
    const rel = same ? '≈' : fr.F < c.F ? '&lt;' : '&gt;';
    rows.push(kvRow(esc(L('Vergleich mit dem Gleitkreis', 'Comparison with the slip circle')), `F<sub>Spencer${di}</sub> = ${fx(fr.F, n)} ${rel} ${fx(c.F, n)} = F<sub>${esc(L('Kreis', 'circle'))}${di}</sub>`, ''));
  }
  const notes = [];
  if (!governs) notes.push(`<p class="gb-muted">${esc(L('Der Gleitkreis nach Bishop bleibt massgebend.', 'The slip circle by Bishop remains governing.'))}</p>`);
  // massgebende freie Fläche ganz in Boden mit φ = 0: Hinweis des Rechenkerns (slFreeCohesive), der Kreis ist dort zuverlässiger
  const cohesive = list(sl.warnings).find((w) => w && w.code === 'slFreeCohesive');
  if (cohesive) notes.push(`<p class="gb-muted" data-note="slFreeCohesive">${escSub(message(cohesive, { decimals: d }))}</p>`);
  if (ck && has(ck.depth)) {
    notes.push(`<p class="gb-muted" data-note="crack">${esc(L(
      'Ohne Riss hätte die Fläche oben Zug zwischen den Lamellen. Der Gleitkörper endet deshalb an einem lotrechten Zugriss, höchstens so tief wie die Zugzone nach Rankine; Wasser im Riss reicht bis zum Wasserspiegel.',
      'Without a crack the surface would have tension between the slices near the top. The sliding body therefore ends at a vertical tension crack, at most as deep as the Rankine tension zone; water in the crack reaches up to the water table.'))}</p>`);
  }
  notes.push(`<p class="gb-muted">${about}</p>`);
  return box(title, rows, (governs ? slopeVerdictHtml(sl, design ? sl.design : null) : '') + notes.join(''));
}

// Stellen, mit denen sich zwei Sicherheiten in der Anzeige unterscheiden (mindestens d, höchstens 6)
const apartDigits = (a, b, d) => {
  let n = d;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return n;
  while (n < 6 && fixed(a, n) === fixed(b, n)) n++;
  return n;
};

// Abschnitt „Eigener Gleitkreis“ der Ergebniskarte (sl.ownCircle, Schema OwnCircle in docs/web/schema-boeschung.md):
// Mittelpunkt, Radius, Ein- und Austritt, Breite, Lamellen, F_eigen und der Vergleich mit dem gesuchten Kreis. Ein
// ungültiger Kreis nennt nur die Eingabe und den Grund. Das Urteil steht beim gesuchten Kreis.
// Mit dem Umschalter (governs aus oc.compare.governs) ist Fmin das massgebende F, bei 'free' das der freien
// Gleitfläche; die Texte nennen dann sie statt des gesuchten Kreises.
export function slopeOwnSection(oc, { decimals = 2, design = false, Fmin = null, governs = null } = {}, section = null) {
  const d = decimals;
  const has = (value) => Number.isFinite(value);
  const box = section || ((title, rows, extra = '') => `<section><h3>${esc(title)}</h3>${rows.length ? `<table class="gb-kv"><tbody>${rows.join('')}</tbody></table>` : ''}${extra}</section>`);
  const di = design ? ',d' : '';
  const own = `F<sub>${esc(L('eigen', 'own'))}${di}</sub>`;
  const min = design ? 'F<sub>d</sub>' : 'F<sub>min</sub>';
  const title = L('Eigener Gleitkreis (Kontrolle)', 'Own slip circle (check)');
  const input = oc.input || {};
  const rows = [
    kvRow(`${esc(L('Mittelpunkt', 'Centre'))} M<sub>${esc(L('e', 'own'))}</sub> (x | y)`, `${fx(input.x, d)} | ${fx(input.y, d)}`, 'm'),
    kvRow(`${esc(L('Radius', 'Radius'))} R<sub>${esc(L('e', 'own'))}</sub>`, fx(input.R, d), 'm'),
  ];
  if (!oc.valid) {
    const text = message({ code: 'slOwnCircleInvalid', params: { reason: oc.reason, x: input.x, y: input.y, R: input.R } });
    return box(title, rows, `<p class="gb-verdict is-bad">${escSub(text)}</p>`);
  }
  const point = (p) => (p && has(p.x) ? `${fx(p.x, d)} | ${fx(p.y, d)}` : '–');
  rows.push(kvRow(`${esc(L('Eintritt', 'Entry'))} (x | y)`, point(oc.entry), 'm'));
  rows.push(kvRow(`${esc(L('Austritt', 'Exit'))} (x | y)`, point(oc.exit), 'm'));
  if (has(oc.width)) rows.push(kvRow(`${esc(L('Breite des Gleitkörpers', 'Width of the sliding body'))} b`, fx(oc.width, d), 'm'));
  rows.push(kvRow(esc(L('Lamellen', 'Slices')), String(list(oc.slices).length), ''));
  rows.push(kvRow(`${esc(L('Sicherheit', 'Factor of safety'))} ${own}`, fx(oc.F, d), ''));
  const notes = [];
  if (has(oc.F) && has(Fmin)) {
    const lower = !!(oc.compare && oc.compare.lower);
    // gleich bis auf die Toleranz des Vergleichs (OWN_CIRCLE.lower in slope.js): „≈“ mit den Stellen der Ergebnisse
    const same = !lower && Math.abs(oc.F - Fmin) <= 1e-4;
    const n = same ? d : apartDigits(oc.F, Fmin, d);
    const rel = lower ? '&lt;' : same ? '≈' : '&gt;';
    const freeGov = governs === 'free';
    rows.push(kvRow(esc(freeGov ? L('Vergleich mit der freien Gleitfläche nach Spencer', 'Comparison with the free slip surface by Spencer') : L('Vergleich mit dem gesuchten Kreis', 'Comparison with the searched circle')),
      `${own} = ${fx(oc.F, n)} ${rel} ${fx(Fmin, n)} = ${min}`, ''));
    if (lower) {
      const cmp = oc.compare;
      notes.push(escSub(message({ code: 'slOwnCircleLower', params: { F: oc.F, Fmin, narrow: cmp.narrow, deep: cmp.deep, outside: cmp.outside, minWidth: oc.minWidth, design, governs } }, { decimals: d })));
    } else {
      notes.push(esc(freeGov ? L('Die freie Gleitfläche nach Spencer bleibt massgebend.', 'The free slip surface by Spencer remains governing.') : L('Der gesuchte Kreis bleibt massgebend.', 'The searched circle remains governing.')));
    }
  }
  notes.push(esc(governs ? L(
    'Gerechnet nach Bishop mit denselben Regeln wie die Suche, aber ohne die Mindestbreite b_min; das Urteil gilt für die gesuchte Gleitfläche.',
    'Computed by Bishop with the same rules as the search, but without the minimum width b_min; the verdict applies to the searched slip surface.') : L(
    'Gerechnet nach Bishop mit denselben Regeln wie die Suche, aber ohne die Mindestbreite b_min; das Urteil gilt für den gesuchten Kreis.',
    'Computed by Bishop with the same rules as the search, but without the minimum width b_min; the verdict applies to the searched circle.')).replace('b_min', 'b<sub>min</sub>'));
  return box(title, rows, notes.map((text) => `<p class="gb-muted">${text}</p>`).join(''));
}

// Bemessungswert für die Karte: genau mit zwei Stellen darstellbar wie eingegeben (13, 19.5), sonst mit max(2, d)
// Stellen (25.69, 2.67)
const designValue = (value, d) => (Number.isFinite(value) && Math.abs(value * 100 - Math.round(value * 100)) < 1e-6
  ? pl(Math.round(value * 100) / 100) : fx(value, Math.max(2, d)));

// Abschnitt „Bemessungswerte nach SIA 267“ der Ergebniskarte: Teilsicherheiten, je Schicht φ → φ_d und c → c_d, die
// Auflast q → q_d (sl.design, Schema docs/web/schema-boeschung.md)
function slopeDesignSection(dsg, d, section) {
  const rows = [kvRow(`${esc(L('Teilsicherheiten', 'Partial factors'))} γ<sub>φ</sub> | γ<sub>c</sub> | γ<sub>Q</sub>`, `${pl(dsg.gammaPhi)} | ${pl(dsg.gammaC)} | ${pl(dsg.gammaQ)}`, '')];
  const layers = list(dsg.layers);
  for (const l of layers) {
    const nr = layers.length > 1 ? `${esc(L('Schicht', 'Layer'))} ${l.nr}: ` : '';
    rows.push(kvRow(`${nr}φ → φ<sub>d</sub>`, `${pl(l.phiK)} → ${designValue(l.phiD, d)}`, '°'));
    rows.push(kvRow(`${nr}c → c<sub>d</sub>`, `${pl(l.cK)} → ${designValue(l.cD, d)}`, 'kN/m²'));
  }
  if (Number.isFinite(dsg.qK) && dsg.qK > 0) rows.push(kvRow(`${esc(L('Auflast', 'Surcharge'))} q → q<sub>d</sub>`, `${pl(dsg.qK)} → ${designValue(dsg.qD, d)}`, 'kN/m²'));
  // feste Texte als HTML (Indizes wie γ_φ, die escSub nicht kennt)
  const rule = 'tan φ<sub>d</sub> = tan φ / γ<sub>φ</sub>, c<sub>d</sub> = c / γ<sub>c</sub>, q<sub>d</sub> = γ<sub>Q</sub> · q';
  const note = `<p class="gb-muted">${rule}; ${L(
    `Bodengewicht und Wasser mit 1.0. Alle Sicherheiten unten sind F<sub>d</sub> mit diesen Werten, Nachweis F<sub>d</sub> ≥ ${fx(dsg.Freq, 2)}.`,
    `soil weight and water with 1.0. All factors of safety below are F<sub>d</sub> with these values, check F<sub>d</sub> ≥ ${fx(dsg.Freq, 2)}.`)}</p>`;
  return section(L('Bemessungswerte nach SIA 267', 'Design values to SIA 267'), rows, note);
}

// Ergebniskarte des Fundaments (Schema: docs/web/schema-fundament.md): Masse, Lasten, Sohldruck, Bruchspannung mit den
// drei Gliedern, Nachweis mit Höchstlast, Setzung. Zweiachsige Ausmitte ausserhalb des inneren Kerns: keine grösste
// Eckpressung (nicht gerechnet), auch keine Werte je Richtung, die wie ein Maximum aussähen.
export function footingHtml(ft, { decimals = 2, available = true, suggest = null } = {}) {
  if (!available) return `<p class="gb-empty">${esc(L('Tragfähigkeit und Setzung erscheinen, sobald der Rechenkern des Fundaments bereitsteht.', 'Bearing capacity and settlement appear as soon as the footing calculation core is available.'))}</p>`;
  if (!ft) return `<p class="gb-empty">${esc(L('Noch kein Ergebnis – zuerst die Eingaben vervollständigen.', 'No result yet – complete the input first.'))}</p>`;
  const d = decimals;
  const has = (value) => Number.isFinite(value);
  const unit = footingForceUnit(ft);
  const parts = [];
  const section = (title, rows, extra = '') => `<section><h3>${esc(title)}</h3>${rows.length ? `<table class="gb-kv"><tbody>${rows.join('')}</tbody></table>` : ''}${extra}</section>`;
  // wie escSub, dazu Indizes mit Komma: „R_N,d“ wird R<sub>N,d</sub>
  const muted = (text) => `<p class="gb-muted">${esc(text).replace(/([A-Za-zͰ-Ͽ])_([A-Za-z0-9]+(?:,[A-Za-z0-9]+)*)/g, '$1<sub>$2</sub>')}</p>`;
  const dims = ft.dims;
  if (dims && has(dims.b)) {
    // die Form steht im Titel des Abschnitts (die Wertespalte ist für den Text zu schmal)
    const rows = [kvRow(`${esc(L('Breite', 'Width'))} b`, fx(dims.b, d), 'm')];
    if (!ft.strip && has(dims.l)) rows.push(kvRow(`${esc(L('Länge', 'Length'))} l`, fx(dims.l, d), 'm'));
    if (has(dims.t)) rows.push(kvRow(`${esc(L('Einbindetiefe', 'Embedment depth'))} t`, fx(dims.t, d), 'm'));
    // b′, l′ und A′ nur, wenn eine reduzierte Fläche bleibt (Prüfrunde 10.12.2026: bei „Last ausserhalb“ standen
    // b′ und l′ negativ und A′ positiv da)
    const reduced = !(has(dims.bEff) && dims.bEff <= 0) && !(!ft.strip && has(dims.lEff) && dims.lEff <= 0);
    if (reduced && (dims.eb > 0 || dims.el > 0)) {
      if (has(dims.bEff)) rows.push(kvRow(`${esc(L('Reduzierte Breite', 'Reduced width'))} b′ = b − 2·e<sub>b</sub>`, fx(dims.bEff, d), 'm'));
      if (!ft.strip && has(dims.lEff)) rows.push(kvRow(`${esc(L('Reduzierte Länge', 'Reduced length'))} l′ = l − 2·e<sub>l</sub>`, fx(dims.lEff, d), 'm'));
    }
    if (reduced && !ft.strip && has(dims.AEff)) rows.push(kvRow(`${esc(L('Wirksame Fläche', 'Effective area'))} A′ = b′·l′`, fx(dims.AEff, d), 'm²'));
    parts.push(section(ft.strip ? L('Streifenfundament (je Meter)', 'Strip footing (per metre)') : L('Einzelfundament (Rechteck)', 'Pad footing (rectangle)'), rows));
  }
  const loads = ft.loads;
  if (loads && has(loads.Vk)) {
    const rows = [kvRow(`${esc(L('Last charakteristisch', 'Characteristic load'))} V<sub>k</sub> = V<sub>G,k</sub> + V<sub>Q,k</sub>`, fx(loads.Vk, d), unit)];
    if (loads.Vk > 0) {
      rows.push(kvRow(`${esc(L('Bemessungslast', 'Design load'))} E<sub>N,d</sub> = γ<sub>G</sub>·V<sub>G,k</sub> + γ<sub>Q</sub>·V<sub>Q,k</sub>`, fx(loads.Vd, d), unit));
      if (loads.deltaR > 0 && has(loads.Hd)) rows.push(kvRow(`${esc(L('Horizontallast', 'Horizontal load'))} H<sub>d</sub> = E<sub>N,d</sub>·tan δ<sub>R</sub>`, fx(loads.Hd, d), unit));
    }
    parts.push(section(L('Lasten', 'Loads'), rows));
  }
  const pr = ft.pressure;
  if (pr && has(pr.sigma)) {
    const rows = [kvRow(`${esc(L('Mittlerer Sohldruck', 'Mean bearing pressure'))} σ = V<sub>k</sub> / A`, fx(pr.sigma, d), 'kN/m²')];
    const eccentric = list(pr.dirs).length > 0;
    if (eccentric && has(pr.sigmaEff)) rows.push(kvRow(`${esc(L('Auf der reduzierten Fläche', 'On the reduced area'))} σ′ = V<sub>k</sub> / A′`, fx(pr.sigmaEff, d), 'kN/m²'));
    const bi = pr.biaxial;
    for (const dir of list(pr.dirs)) {
      const kernShown = verdictShown(dir.e, dir.kern, dir.inCore, { digits: d, kind: 'le', limitDigits: null });
      // je eine Zeile: Die Wertespalte ist schmal (css/grundbauer.css .gb-kv); das Urteil steht in der Beschriftung.
      // Zweiachsig ausserhalb des inneren Kerns gilt „im Kern“ nur je Richtung – sonst widerspräche es dem Hinweis darunter
      const inCoreText = bi && bi.inCore === false ? L('für sich allein im Kern', 'on its own within the core') : L('im Kern', 'within the core');
      rows.push(kvRow(`${esc(L('Ausmitte', 'Eccentricity'))} e<sub>${dir.dir}</sub> (${esc(dir.inCore ? inCoreText : L('ausserhalb des Kerns', 'outside the core'))})`, kernShown.value, 'm'));
      rows.push(kvRow(`${esc(L('Kernweite', 'Core limit'))} ${dir.dir}/6`, kernShown.limit, 'm'));
      if (bi) continue; // zweiachsig: keine Randwerte je Richtung (siehe unten)
      if (dir.inCore) {
        rows.push(kvRow(`${esc(L('Grösste Randpressung', 'Maximum edge pressure'))} σ<sub>1</sub>`, fx(dir.sigma1, d), 'kN/m²'));
        rows.push(kvRow(`${esc(L('Kleinste Randpressung', 'Minimum edge pressure'))} σ<sub>2</sub>`, fx(dir.sigma2, d), 'kN/m²'));
      } else {
        rows.push(kvRow(`${esc(L('Klaffende Fuge: Kontaktlänge', 'Gaping joint: contact length'))} 3·a = 3·(${dir.dir}/2 − e<sub>${dir.dir}</sub>)`, fx(dir.contact, d), 'm'));
        rows.push(kvRow(`${esc(L('Grösste Randpressung', 'Maximum edge pressure'))} σ<sub>1</sub>`, fx(dir.sigma1, d), 'kN/m²'));
      }
    }
    let extra = '';
    if (bi && bi.inCore && bi.corners) {
      rows.push(kvRow(`${esc(L('Grösste Eckpressung', 'Maximum corner pressure'))} σ<sub>max</sub>`, fx(bi.corners.max, d), 'kN/m²'));
      rows.push(kvRow(`${esc(L('Kleinste Eckpressung', 'Minimum corner pressure'))} σ<sub>min</sub>`, fx(bi.corners.min, d), 'kN/m²'));
    } else if (bi) {
      extra = muted(L('Ausmitte in beiden Richtungen ausserhalb des inneren Kerns (6·e_b/b + 6·e_l/l > 1): Die grösste Eckpressung ist hier nicht gerechnet. Für den Grundbruch zählt die reduzierte Fläche A′.', 'Eccentricity in both directions outside the inner core (6·e_b/b + 6·e_l/l > 1): the maximum corner pressure is not calculated here. For bearing failure the reduced area A′ counts.'));
    }
    if (!pr.halfOk) extra += `<p class="gb-verdict is-bad">${esc(L('Die klaffende Fuge reicht über die halbe Fläche hinaus.', 'The gaping joint extends beyond half of the area.'))} ✗</p>`;
    parts.push(section(L('Sohldruck (charakteristisch)', 'Bearing pressure (characteristic)'), rows, extra));
  }
  const soil = ft.soil;
  const N = ft.N;
  const terms = ft.terms;
  if (soil && N && terms && has(ft.sigmaF)) {
    const layerText = `${esc(L('Schicht', 'layer'))} ${soil.nr} ${esc(L('an der Sohle', 'at the base'))}`;
    const rows = [kvRow(`${esc(L('Reibungswinkel', 'Friction angle'))} φ<sub>d</sub> (${layerText})`, fx(soil.phiD, 2), '°'),
      kvRow(`${esc(L('Kohäsion', 'Cohesion'))} c<sub>d</sub>`, fx(soil.cD, d), 'kN/m²'),
      kvRow(`${esc(L('Tragfähigkeitsbeiwerte', 'Bearing capacity factors'))} N<sub>c</sub>`, fx(N.Nc, 2), ''),
      kvRow('N<sub>q</sub>', fx(N.Nq, 2), ''),
      kvRow('N<sub>γ</sub>', fx(N.Ng, 2), ''),
      kvRow(`${esc(L('Kohäsionsglied', 'Cohesion term'))} c<sub>d</sub>·N<sub>c</sub>·s<sub>c</sub>·d<sub>c</sub>·i<sub>c</sub>·g<sub>c</sub>·b<sub>c</sub>`, fx(terms.c, d), 'kN/m²'),
      kvRow(`${esc(L('Tiefenglied', 'Depth term'))} σ′<sub>t</sub>·N<sub>q</sub>·s<sub>q</sub>·d<sub>q</sub>·i<sub>q</sub>·g<sub>q</sub>·b<sub>q</sub>`, fx(terms.q, d), 'kN/m²'),
      kvRow(`${esc(L('Breitenglied', 'Width term'))} ½·b′·γ<sub>2</sub>·N<sub>γ</sub>·s<sub>γ</sub>·d<sub>γ</sub>·i<sub>γ</sub>·g<sub>γ</sub>·b<sub>γ</sub>`, fx(terms.g, d), 'kN/m²'),
      kvRow(`${esc(L('Bruchspannung', 'Bearing stress'))} σ<sub>f</sub>`, `<strong>${fx(ft.sigmaF, d)}</strong>`, 'kN/m²')];
    parts.push(section(L('Grundbruch: Bruchspannung', 'Bearing failure: bearing stress'), rows));
  }
  if (has(ft.R)) {
    const rows = [kvRow(`${esc(L('Widerstand', 'Resistance'))} R<sub>N,d</sub> = ${ft.strip ? 'b′' : 'A′'}·σ<sub>f</sub> / γ<sub>R</sub>`, fx(ft.R, d), unit)];
    const v = ft.verdict;
    if (v && has(v.E)) {
      rows.push(kvRow(`${esc(L('Einwirkung', 'Action'))} E<sub>N,d</sub>`, fx(v.E, d), unit));
      if (has(v.eta)) rows.push(kvRow(`${esc(L('Ausnutzung', 'Utilisation'))} η = E<sub>N,d</sub> / R<sub>N,d</sub>`, fx(v.eta, 2), ''));
    }
    const ml = ft.maxLoad;
    if (ml && has(ml.Ed)) {
      rows.push(kvRow(`${esc(L('Höchstlast', 'Maximum load'))} E<sub>d,max</sub>`, fx(ml.Ed, d), unit));
      if (has(ml.Ek)) rows.push(kvRow(`${esc(L('Höchstlast charakteristisch', 'Maximum characteristic load'))} E<sub>k,max</sub> = E<sub>d,max</sub> / γ<sub>F</sub>`, fx(ml.Ek, d), unit));
    }
    let extra = '';
    if (v && has(v.E)) extra += `<p class="gb-verdict ${v.ok ? 'is-ok' : 'is-bad'}">${footingVerdictHtml(ft, d)} ${v.ok ? '✓' : '✗'}</p>`;
    else extra += muted(L('Ohne Last: σ_f und R_N,d gelten bei der Höchstlast.', 'Without load: σ_f and R_N,d apply at the maximum load.'));
    if (ml && ml.iterated && ml.limit === 'sliding') extra += muted(L('Undrainiert mit Lastneigung: Die Höchstlast ist die Gleitgrenze E_d,max = A′ · c_d / tan δ_R; darüber gleitet das Fundament (i_c = 0).', 'Undrained with load inclination: the maximum load is the sliding limit E_d,max = A′ · c_d / tan δ_R; beyond it the footing slides (i_c = 0).'));
    else if (ml && ml.iterated) extra += muted(L('Mit Lastneigung und Kohäsion hängt R_N,d vom Betrag der Last ab: Die Höchstlast erfüllt E_d,max = R_N,d(E_d,max).', 'With load inclination and cohesion R_N,d depends on the magnitude of the load: the maximum load satisfies E_d,max = R_N,d(E_d,max).'))
      + (ml.limit === 'slides' && ml.slide ? muted(L(`Bei der Höchstlast gleitet das Fundament schon (u > 1, ab ${fx(ml.slide.V1, d)} ${unit}); Gleiten ist nicht nachgewiesen.`, `At the maximum load the footing already slides (u > 1, from ${fx(ml.slide.V1, d)} ${unit}); sliding is not checked.`)) : '');
    parts.push(section(L('Tragfähigkeit', 'Bearing capacity'), rows, extra));
  }
  const st = ft.settlement;
  if (st) {
    const rows = [kvRow(`${esc(L('Sohldruck mittig', 'Centric bearing pressure'))} p = V<sub>k</sub> / A`, fx(st.p, d), 'kN/m²')];
    if (st.net) rows.push(kvRow(`${esc(L('Mit Aushubentlastung', 'With excavation relief'))} p<sub>0</sub> = p − Σγ′·h`, fx(st.p0, d), 'kN/m²'));
    rows.push(kvRow(`${esc(L('Einflusstiefe unter der Sohle', 'Influence depth below the base'))} z<sub>s</sub>`, fx(st.zs, d), 'm'));
    rows.push(kvRow(`${esc(L('Setzungsbeiwert', 'Settlement coefficient'))} J<sub>s</sub> = Σ ΔJ<sub>s</sub>`, fx(st.Js, 3), ''));
    if (list(st.rows).length > 1 && has(st.MEeq)) rows.push(kvRow(`${esc(L('Mittlerer Modul', 'Mean modulus'))} M<sub>E</sub>`, fx(st.MEeq, 1), 'MN/m²'));
    else if (list(st.rows).length === 1) rows.push(kvRow(`M<sub>E</sub> (${esc(L('Schicht', 'layer'))} ${st.rows[0].nr})`, pl(st.rows[0].ME), 'MN/m²'));
    rows.push(kvRow(`${esc(L('Setzung', 'Settlement'))} s`, `<strong>${fx(st.sCm, d)}</strong>`, 'cm'));
    parts.push(section(L('Setzung', 'Settlement'), rows, st.p0 > 0 ? '' : muted(L('Der Sohldruck nach Abzug der Aushubentlastung ist nicht positiv: keine Setzung.', 'The bearing pressure after the excavation relief is not positive: no settlement.'))));
  } else if (ft.ok) {
    const askedFor = list(ft.warnings).some((item) => item && item.code === 'ftSettlementNoME');
    parts.push(section(L('Setzung', 'Settlement'), [], muted(askedFor
      ? L('Nicht gerechnet: Für eine Schicht im Bereich z_s fehlt M_E.', 'Not calculated: M_E is missing for a layer within z_s.')
      : L('Nicht gerechnet: Einflusstiefe z_s leer (oder keine Last).', 'Not calculated: influence depth z_s empty (or no load).'))));
  }
  if (suggest) parts.push(footingSuggestHtml(suggest));
  return parts.join('') || `<p class="gb-empty">${esc(L('Kein Ergebnis – siehe die Meldungen unter der Skizze.', 'No result – see the messages below the sketch.'))}</p>`;
}

export function wallHtml(wall, { decimals = 2, available = true } = {}) {
  if (!available) return `<p class="gb-empty">${esc(L('Die Nachweise der Stützmauer erscheinen, sobald ihr Rechenkern bereitsteht. Der Erddruck ist oben schon gerechnet.', 'The retaining wall checks appear as soon as their calculation core is available. The earth pressure above is already calculated.'))}</p>`;
  if (!wall) return `<p class="gb-empty">${esc(L('Noch kein Ergebnis – zuerst muss der Erddruck berechenbar sein.', 'No result yet – the earth pressure must be calculable first.'))}</p>`;
  const d = decimals;
  const has = (value) => Number.isFinite(value);
  const parts = [];
  const verdict = (ok, html) => `<p class="gb-verdict ${ok ? 'is-ok' : 'is-bad'}">${html} ${ok ? '✓' : '✗'}</p>`;
  const section = (title, rows, extra = '') => `<section><h3>${esc(title)}</h3>${rows.length ? `<table class="gb-kv"><tbody>${rows.join('')}</tbody></table>` : ''}${extra}</section>`;

  const g = wall.geometry;
  if (g && (has(g.b) || has(g.T))) {
    const rows = [];
    if (has(g.b)) rows.push(kvRow(`${esc(L('Fundamentbreite', 'Footing width'))} b`, fx(g.b, d), 'm'));
    if (has(g.D)) rows.push(kvRow(`${esc(L('Fundamentunterkante unter Gelände', 'Footing underside below ground level'))} D`, fx(g.D, d), 'm'));
    if (has(g.T)) rows.push(kvRow(`${esc(L('Einbindetiefe', 'Embedment'))} T = D − H`, fx(g.T, d), 'm'));
    const bodies = wall.bodies && wall.bodies.total;
    if (bodies && has(bodies.G)) rows.push(kvRow(`${esc(L('Eigengewicht Beton', 'Self-weight of concrete'))} G<sub>${esc(L('Mauer', 'wall'))}</sub>`, fx(bodies.G, d), 'kN/m'));
    const soil = wall.earthLoads && wall.earthLoads.total;
    if (soil && has(soil.G)) rows.push(kvRow(`${esc(L('Erde über dem Fundament', 'Soil above the footing'))} G<sub>${esc(L('Erde', 'soil'))}</sub>`, fx(soil.G, d), 'kN/m'));
    parts.push(section(L('Geometrie und Gewichte', 'Geometry and weights'), rows));
  }

  const tip = wall.tipping;
  if (tip && typeof tip.ok === 'boolean') {
    const rows = [];
    // Summen wie im Lösungsweg (Momente um die Kippachse): stb haltende Gewichte, p passiver Erddruck (zusätzlich
    // haltend, nicht in ΣM_stb enthalten), dst kippende Anteile, c Kohäsion (vom Kippmoment abgezogen)
    if (has(tip.stabRaw)) rows.push(kvRow(`${esc(L('Haltende Momente', 'Stabilising moments'))} ΣM<sub>stb</sub>`, fx(tip.stabRaw, d), 'kNm/m'));
    if (has(tip.passiveRaw) && tip.passiveRaw > 0) rows.push(kvRow(`${esc(L('Zusätzlich haltend: passiver Erddruck', 'Also stabilising: passive earth pressure'))} ΣM<sub>p</sub>`, fx(tip.passiveRaw, d), 'kNm/m'));
    const driveRaw = has(tip.driveRaw) ? tip.driveRaw : tip.driveNetRaw;
    if (has(driveRaw)) rows.push(kvRow(`${esc(L('Treibende Momente', 'Destabilising moments'))} ΣM<sub>dst</sub>`, fx(driveRaw, d), 'kNm/m'));
    // Anteile mit eigenem Faktor: Erddruck aus der Auflast (γ_Q bzw. γ_G) und Wasser (γ_W)
    if (has(tip.surchargeRaw) && tip.surchargeRaw > 0) rows.push(kvRow(`${esc(L(`davon aus der Auflast (× ${fx(tip.gammaQ, 2)})`, `of which from the surcharge (× ${fx(tip.gammaQ, 2)})`))} ΣM<sub>q</sub>`, fx(tip.surchargeRaw, d), 'kNm/m'));
    if (has(tip.waterRaw) && tip.waterRaw > 0) rows.push(kvRow(`${esc(L(`davon Wasser (× ${fx(tip.gammaW, 2)})`, `of which water (× ${fx(tip.gammaW, 2)})`))} ΣM<sub>w</sub>`, fx(tip.waterRaw, d), 'kNm/m'));
    if (has(tip.cohesionRaw) && tip.cohesionRaw > 0) rows.push(kvRow(`${esc(L('Kohäsion (vom Kippmoment abgezogen)', 'Cohesion (deducted from the overturning moment)'))} ΣM<sub>c</sub>`, fx(tip.cohesionRaw, d), 'kNm/m'));
    if (has(tip.MstabDesign)) rows.push(kvRow(`M<sub>stb,d</sub>`, fx(tip.MstabDesign, d), 'kNm/m'));
    if (has(tip.MdriveDesign)) rows.push(kvRow(`M<sub>dst,d</sub>`, fx(tip.MdriveDesign, d), 'kNm/m'));
    const text = tip.noDrive
      ? esc(L('Kein treibendes Moment – Kippen ist nicht massgebend', 'No destabilising moment – overturning does not govern'))
      : (() => {
        const shown = verdictShown(tip.S, tip.required, tip.ok);
        return `F<sub>K</sub> = ${shown.value} ${tip.ok ? '≥' : '&lt;'} ${shown.limit}`;
      })();
    parts.push(section(L('Kippen', 'Overturning'), rows, verdict(tip.ok, text)));
  }

  const sl = wall.sliding;
  if (sl && typeof sl.ok === 'boolean') {
    const rows = [];
    if (has(sl.N)) rows.push(kvRow(`${esc(L('Normalkraft in der Sohle', 'Normal force in the base'))} N`, fx(sl.N, d), 'kN/m'));
    // geneigte Sohle: Nachweis in der schiefen Fuge (N′ = V·cos α_s + H·sin α_s mit dem charakteristischen H,
    // T_d = H_d·cos α_s − V·sin α_s); Sohlwasserdruck U mindert N′ (× γ_U, Entscheid 08.12.2026)
    const upl = has(sl.U) && sl.U > 0;
    const uTerm = upl ? ` − ${fx(sl.gammaU, 2)}·U` : '';
    if (upl) rows.push(kvRow(`${esc(L('Wasserdruck auf die Sohle', 'Water pressure on the base'))} U`, fx(sl.U, d), 'kN/m'));
    if (sl.inclined) {
      rows[0] = kvRow(`${esc(L('Vertikalkraft', 'Vertical force'))} V`, fx(sl.N, d), 'kN/m');
      rows.push(kvRow(`${esc(L('Sohlneigung', 'Base inclination'))} α<sub>s</sub>`, fx(sl.soleAngle, 1), '°'));
      if (has(sl.Nnormal)) rows.push(kvRow(`${esc(L('Normalkraft in der schiefen Fuge', 'Normal force in the inclined joint'))} N′ = V·cos α<sub>s</sub> + H·sin α<sub>s</sub>${uTerm}`, fx(sl.Nnormal, d), 'kN/m'));
    } else if (upl && has(sl.Nnormal)) {
      rows.push(kvRow(`${esc(L('Normalkraft ohne Wasserdruck', 'Normal force without water pressure'))} N′ = N${uTerm}`, fx(sl.Nnormal, d), 'kN/m'));
    }
    const cw = sl.cohesionWidth;
    if (cw && !cw.full && sl.cohesionUsed && sl.sole && sl.sole.c > 0) rows.push(kvRow(`${esc(L('Gedrückte Breite für die Kohäsion', 'Compressed width for the cohesion'))} b<sub>c</sub> = 3·(b/2 − e)`, fx(cw.L, d), 'm'));
    if (sl.sole && has(sl.sole.phi)) rows.push(kvRow(`${esc(L('Boden in der Sohle', 'Soil at the base'))} φ`, fx(sl.sole.phi, 1), '°'));
    if (has(sl.Rfriction)) rows.push(kvRow(`${esc(L('Reibungswiderstand', 'Friction resistance'))} R<sub>φ</sub>`, fx(sl.Rfriction, d), 'kN/m'));
    if (has(sl.Rcohesion) && sl.Rcohesion > 0) rows.push(kvRow(`${esc(L('Kohäsionswiderstand', 'Cohesion resistance'))} R<sub>c</sub>`, fx(sl.Rcohesion, d), 'kN/m'));
    if (has(sl.EAct)) rows.push(kvRow(`${esc(L('Treibende Horizontalkräfte', 'Destabilising horizontal forces'))} H<sub>dst</sub>`, fx(sl.EAct, d), 'kN/m'));
    if (has(sl.ESurcharge) && sl.ESurcharge > 0) rows.push(kvRow(`${esc(L(`davon aus der Auflast (× ${fx(sl.gammaQ, 2)})`, `of which from the surcharge (× ${fx(sl.gammaQ, 2)})`))} E<sub>aq</sub>`, fx(sl.ESurcharge, d), 'kN/m'));
    if (has(sl.EWater) && sl.EWater > 0) rows.push(kvRow(`${esc(L(`davon Wasser (× ${fx(sl.gammaW, 2)})`, `of which water (× ${fx(sl.gammaW, 2)})`))} E<sub>w</sub>`, fx(sl.EWater, d), 'kN/m'));
    if (has(sl.ECoh) && sl.ECoh > 0) rows.push(kvRow(`${esc(L('Kohäsion (abgezogen)', 'Cohesion (deducted)'))} E<sub>c</sub>`, fx(sl.ECoh, d), 'kN/m'));
    if (has(sl.EPass) && sl.EPass > 0) rows.push(kvRow(`${esc(L('Passiver Erddruck', 'Passive earth pressure'))} E<sub>ph</sub>`, fx(sl.EPass, d), 'kN/m'));
    if (has(sl.numerator)) rows.push(kvRow(`${esc(L('Widerstand', 'Resistance'))} R<sub>d</sub>`, fx(sl.numerator, d), 'kN/m'));
    if (sl.inclined && has(sl.Hd)) rows.push(kvRow(`${esc(L('Horizontalkraft', 'Horizontal force'))} H<sub>d</sub>`, fx(sl.Hd, d), 'kN/m'));
    if (has(sl.denominator)) {
      rows.push(sl.inclined
        ? kvRow(`${esc(L('Schub in der schiefen Fuge', 'Shear in the inclined joint'))} T<sub>d</sub> = H<sub>d</sub>·cos α<sub>s</sub> − V·sin α<sub>s</sub>`, fx(sl.denominator, d), 'kN/m')
        : kvRow(`${esc(L('Einwirkung', 'Action'))} H<sub>d</sub>`, fx(sl.denominator, d), 'kN/m'));
    }
    if (sl.key && has(sl.key.depth)) rows.push(kvRow(esc(L('Schubnocke: Erdwiderstand bis zur Tiefe', 'Shear key: passive resistance down to depth')), fx(sl.key.depth, d), 'm'));
    const withWater = list(wall.pressures).some((p) => p && p.side === 'water' && !p.resisting);
    let slNote = withWater || sl.ECoh > 0
      ? `<p class="gb-muted">${escSub(withWater
        ? L('H_dst: alle treibenden Anteile, mit dem Wasserdruck und vor dem Abzug der Kohäsion.', 'H_dst: all destabilising components, including water pressure and before deducting cohesion.')
        : L('H_dst: alle treibenden Anteile vor dem Abzug der Kohäsion.', 'H_dst: all destabilising components before deducting cohesion.'))}</p>`
      : '';
    if (sl.cohesionUsed === false && sl.sole && sl.sole.c > 0) {
      slNote += `<p class="gb-muted">${esc(L('Kohäsion in der Sohle nicht angesetzt: Widerstand nur aus der Reibung.', 'Cohesion in the base not used: resistance from friction only.'))}</p>`;
    }
    // Schubnocke: tiefere Fuge von der Spornspitze zur Nockenunterkante; der kleinere F_G zählt (sliding.governing)
    const deep = sl.deep;
    if (deep && deep.skipped) {
      slNote += `<p class="gb-muted">${esc(L('Schubnocke an der Spornspitze (a_N = 0): keine tiefere Gleitfuge.', 'Shear key at the toe tip (a_N = 0): no deeper sliding joint.'))}</p>`;
    } else if (deep) {
      rows.push(kvRow(`${esc(L('Tiefere Fuge (Schubnocke): Neigung', 'Deeper joint (shear key): inclination'))} ψ`, fx(deep.psi, 1), '°'));
      if (has(deep.N)) rows.push(kvRow(`${esc(L('Tiefere Fuge: Normalkraft', 'Deeper joint: normal force'))} N′`, fx(deep.N, d), 'kN/m'));
      if (has(deep.Rd)) rows.push(kvRow(`${esc(L('Tiefere Fuge: Widerstand', 'Deeper joint: resistance'))} R<sub>d</sub>`, fx(deep.Rd, d), 'kN/m'));
      if (has(deep.Td)) rows.push(kvRow(`${esc(L('Tiefere Fuge: Schub', 'Deeper joint: shear'))} T<sub>d</sub>`, fx(deep.Td, d), 'kN/m'));
      const fd = deep.F === Infinity || deep.trivial ? '∞' : has(deep.F) ? fx(deep.F, 2) : '–';
      const fs = sl.F === Infinity || sl.trivial ? '∞' : has(sl.F) ? fx(sl.F, 2) : '–';
      // Index mit Komma: „F_G,N“ wird F<sub>G,N</sub>
      slNote += `<p class="gb-muted">${esc(L(`F_G in der Sohle ${fs}, in der tieferen Fuge F_G,N = ${fd}; massgebend ist ${sl.governing === 'deep' ? 'die tiefere Fuge' : 'die Sohle'}.`,
        `F_G in the base ${fs}, in the deeper joint F_G,N = ${fd}; ${sl.governing === 'deep' ? 'the deeper joint' : 'the base'} governs.`)).replace(/([A-Za-z])_([A-Za-z0-9]+(?:,[A-Za-z0-9]+)*)/g, '$1<sub>$2</sub>')}</p>`;
    }
    const Fgov = deep && !deep.skipped && sl.governing === 'deep' ? deep.F : sl.F;
    const trivialGov = deep && !deep.skipped && sl.governing === 'deep' ? Boolean(deep.trivial) : sl.trivial;
    const text = trivialGov
      ? esc(L('Keine treibende Kraft – Gleiten ist nicht massgebend', 'No destabilising force – sliding does not govern'))
      : (() => {
        const shown = verdictShown(Fgov, sl.required, sl.ok);
        return `F<sub>G</sub> = ${shown.value} ${sl.ok ? '≥' : '&lt;'} ${shown.limit}`;
      })();
    parts.push(section(L('Gleiten', 'Sliding'), rows, verdict(sl.ok, text) + slNote));
  }

  const sp = wall.soilPressure;
  if (sp && has(sp.N)) {
    const bSym = sp.inclined ? 'b′' : 'b';
    const rows = sp.inclined
      ? [kvRow(`${esc(L('Länge der geneigten Sohle', 'Length of the inclined base'))} b′ = b / cos α<sub>s</sub>`, fx(sp.b, d), 'm'),
        kvRow(`${esc(L('Normalkraft auf die Sohle', 'Normal force on the base'))} N′`, fx(sp.N, d), 'kN/m')]
      : [kvRow(`${esc(L('Vertikalkraft', 'Vertical force'))} N`, fx(sp.N, d), 'kN/m')];
    // Sohlwasserdruck: N (bzw. N′) ohne U – wirksame Sohlpressung (Entscheid 08.12.2026)
    if (has(sp.U) && sp.U > 0) {
      rows[rows.length - 1] = kvRow(`${esc(L('Normalkraft auf die Sohle, wirksam', 'Normal force on the base, effective'))} ${sp.inclined ? 'N′' : 'N'} = ${sp.inclined ? 'V·cos α<sub>s</sub> + H·sin α<sub>s</sub>' : 'V'} − U`, fx(sp.N, d), 'kN/m');
      rows.push(kvRow(`${esc(L('Wasserdruck auf die Sohle', 'Water pressure on the base'))} U`, fx(sp.U, d), 'kN/m'));
    }
    // e und b/6 mit so vielen Stellen, dass sie zum Urteil „im Kern“ passen (keine „0.67“ neben „0.67“ mit e > b/6)
    const core = has(sp.e) && has(sp.kern) && sp.valid ? verdictShown(sp.e, sp.kern, sp.inCore, { digits: d, kind: 'le', limitDigits: null }) : null;
    if (has(sp.e)) rows.push(kvRow(`${esc(L('Ausmitte', 'Eccentricity'))} e`, core ? core.value : fx(sp.e, d), 'm'));
    if (has(sp.kern)) rows.push(kvRow(`${esc(L('Kernweite', 'Core width'))} ${bSym}/6`, core ? core.limit : fx(sp.kern, d), 'm'));
    if (has(sp.sigmaMax)) rows.push(kvRow(`σ<sub>max</sub>${sp.maxAt ? ` <small>(${esc(sp.maxAt === 'left' ? L('links, am Sporn', 'left, at the toe') : L('rechts, an der Ferse', 'right, at the heel'))})</small>` : ''}`, fx(sp.sigmaMax, d), 'kN/m²'));
    if (has(sp.sigmaMin)) rows.push(kvRow('σ<sub>min</sub>', fx(sp.sigmaMin, d), 'kN/m²'));
    if (sp.gaping && has(sp.bContact)) rows.push(kvRow(`${esc(L('Gedrückte Breite', 'Width in compression'))} 3a`, fx(sp.bContact, d), 'm'));
    let note = '';
    if (sp.valid && sp.inCore) note = `<p class="gb-verdict is-ok">${esc(L('Die Resultierende liegt im Kern (e ≤ b/6): Die ganze Sohle ist gedrückt.', 'The resultant lies within the core (e ≤ b/6): the whole base is in compression.'))}</p>`;
    else if (sp.valid) note = `<p class="gb-verdict is-warn">${esc(L('Die Resultierende liegt ausserhalb des Kerns (e > b/6): klaffende Fuge.', 'The resultant lies outside the core (e > b/6): the base joint opens.'))}</p>`;
    else note = `<p class="gb-verdict is-bad">${esc(L('Die Resultierende liegt ausserhalb der Sohle – kein Sohldruck bestimmbar.', 'The resultant lies outside the base – no bearing pressure can be determined.'))}</p>`;
    // veränderliche Auflast: mit und ohne q gerechnet, gezeigt ist der massgebende Fall
    if (sp.cases) {
      const other = sp.governing === 'withoutQ' ? sp.cases.withQ : sp.cases.withoutQ;
      // anderer Fall mit e und σ_max (Prüfrunde 5, O2: vorher nur e)
      const sOther = other && has(other.sigmaMax) ? `, σ_max = ${fx(other.sigmaMax, d)} kN/m²` : '';
      const eOther = other && has(other.e) && other.valid ? ` (${L('anderer Fall', 'other case')}: e = ${fx(other.e, Math.max(3, d))} m${sOther})` : '';
      note += `<p class="gb-muted">${escSub(sp.governing === 'withoutQ'
        ? L(`Mit und ohne veränderliche Auflast q gerechnet; massgebend ist der Fall ohne q${eOther}.`, `Calculated with and without the variable surcharge q; the case without q governs${eOther}.`)
        : L(`Mit und ohne veränderliche Auflast q gerechnet; massgebend ist der Fall mit q${eOther}.`, `Calculated with and without the variable surcharge q; the case with q governs${eOther}.`))}</p>`;
    }
    parts.push(section(L('Sohldruck', 'Bearing pressure'), rows, note));
  }

  const st = wall.settlement;
  if (st && has(st.s)) {
    const rows = [];
    if (has(st.p)) rows.push(kvRow(`${esc(L('Sohlpressung', 'Bearing pressure'))} p`, fx(st.p, d), 'kN/m²'));
    if (has(st.B)) rows.push(kvRow(`${esc(L('Breite', 'Width'))} B`, fx(st.B, d), 'm'));
    if (has(st.MEm)) rows.push(kvRow('M<sub>E,m</sub>', fx(st.MEm, 1), 'MN/m²'));
    rows.push(kvRow(`${esc(L('Setzung', 'Settlement'))} s`, fx(st.sCm, d), 'cm'));
    parts.push(section(L('Setzung', 'Settlement'), rows));
  }

  const rows = wall.moments && list(wall.moments.rows);
  if (rows && rows.length) {
    const axis = wall.axis && has(wall.axis.x) ? ` (x = ${fx(wall.axis.x, d)} m)` : '';
    const head = `<tr><th scope="col">${esc(L('Anteil', 'Component'))}</th><th scope="col">F <small>kN/m</small></th><th scope="col">${esc(L('Hebel', 'Lever'))} <small>m</small></th><th scope="col">M <small>kNm/m</small></th><th scope="col">${esc(L('Wirkung', 'Effect'))}</th></tr>`;
    const body = rows.map((row) => `<tr><th scope="row">${esc(wallRowName(row))}</th><td>${fx(row.F, d)}</td><td>${fx(row.lever, d)}</td><td>${fx(row.M, d)}</td><td>${esc(wallUseName(row.use, row.group))}</td></tr>`).join('');
    parts.push(`<details class="gb-more gb-details"><summary>${esc(L(`Momente um die Kippachse${axis}`, `Moments about the axis of overturning${axis}`))}</summary><div class="gb-table-wrap"><table class="gb-table"><thead>${head}</thead><tbody>${body}</tbody></table></div>`
      + `<p class="gb-muted">${esc(L('Positiv = haltend (dreht gegen das Kippen), negativ = treibend.', 'Positive = stabilising (acts against overturning), negative = destabilising.'))}</p></details>`);
  }
  return parts.join('') || `<p class="gb-empty">${esc(L('Noch kein Ergebnis – siehe die Meldungen unter der Skizze und an den Eingabefeldern.', 'No result yet – see the messages below the sketch and at the input fields.'))}</p>`;
}

// ---------------------------------------------------------------- vorläufige Skizze (bis js/figure.js da ist)

// Geländeschnitt als SVG-Text: Schichten in ihrer Farbkennung, Wand, Sohle, Grundwasserspiegel, Auflast, H und T.
// Erdseite rechts, Luftseite links (wie Desktop). Ohne Druckflächen – die zeichnet js/figure.js. style: Stil der Skizze
// (Klasse gb-fig-<Stil>, css/grundbauer.css): Auflast in der Farbe der Hauptskizze, Lehrbuch/Sepia/Tusche in Tinte auf Papier
export function fallbackFigure(model, { T: givenT = null, style = null } = {}) {
  if (model.mode === 'slope') return fallbackSlopeFigure(model, { style });
  if (model.mode === 'footing') return fallbackFootingFigure(model, { style });
  const num = (value, fallback = 0) => (Number.isFinite(value) ? value : fallback);
  const H = Math.max(0.1, num(model.H, 1));
  const T = model.mode === 'atRest' ? 0 : Math.max(0, num(Number.isFinite(givenT) ? givenT : model.T, 0));
  const act = activeLayers(model).filter((layer) => Number.isFinite(layer.h) && layer.h > 0);
  const pas = model.mode === 'atRest' ? [] : passiveLayers(model).filter((layer) => Number.isFinite(layer.h) && layer.h > 0);
  const sumA = act.reduce((sum, layer) => sum + layer.h, 0);
  const depth = Math.max(H + T, H * 1.2, Math.min(sumA, (H + T) * 1.5));
  const s = Math.min(48, 300 / depth);
  const top = 62;
  const y = (z) => top + z * s;
  const left = 24;
  const right = 696;
  const xw = 300;
  const ww = 12;
  const height = Math.round(y(depth) + 26);
  const out = [];
  const band = (x0, x1, z0, z1, color, text, atLeft = false) => {
    if (z1 <= z0) return;
    out.push(`<rect class="gb-fig-layer" x="${x0}" y="${y(z0).toFixed(1)}" width="${x1 - x0}" height="${((z1 - z0) * s).toFixed(1)}" style="fill: var(--gb-layer-${color})"/>`);
    if ((z1 - z0) * s >= 17 && text) out.push(`<text class="gb-fig-in" x="${atLeft ? x0 + 10 : x1 - 10}" y="${(y((z0 + z1) / 2) + 4).toFixed(1)}" text-anchor="${atLeft ? 'start' : 'end'}">${esc(text)}</text>`);
  };
  const info = (layer) => `${layerNumber(model, layer.id)}: γ = ${pl(layer.gamma)} · φ = ${pl(layer.phi)}°${layer.c > 0 ? ` · c = ${pl(layer.c)}` : ''}`;
  // Schichtgrenzen einer Seite zwischen from und to; die letzte Schicht reicht bei „fortsetzen“ bis to
  const stack = (layers, start, from, to) => {
    const bands = [];
    let z = start;
    layers.forEach((layer, index) => {
      let end = z + layer.h;
      if (index === layers.length - 1 && model.continueLast) end = Math.max(end, to);
      bands.push({ layer, z0: Math.max(z, from), z1: Math.min(end, to) });
      z += layer.h;
    });
    return bands.filter((item) => item.z1 > item.z0);
  };
  // Erdseite rechts
  out.push(`<rect class="gb-fig-rest" x="${xw + ww}" y="${y(0)}" width="${right - xw - ww}" height="${(depth * s).toFixed(1)}"/>`);
  for (const item of stack(act, 0, 0, depth)) band(xw + ww, right, item.z0, item.z1, layerColorIndex(model, item.layer.id), info(item.layer));
  // Luftseite links: unter der Sohle nur mit Einbindung
  if (T > 0) {
    out.push(`<rect class="gb-fig-rest" x="${left}" y="${y(H).toFixed(1)}" width="${xw - left}" height="${((depth - H) * s).toFixed(1)}"/>`);
    const bands = pas.length ? stack(pas, H, H, depth) : model.passiveFromActive ? stack(act, 0, H, depth) : [];
    for (const item of bands) band(left, xw, item.z0, item.z1, layerColorIndex(model, item.layer.id), pas.length ? info(item.layer) : '', true);
  }
  // Gelände und Sohle
  const beta = Math.max(-25, Math.min(25, num(model.mode === 'atRest' ? 0 : model.beta, 0)));
  const rise = Math.tan((beta * Math.PI) / 180) * (right - xw - ww);
  if (Math.abs(rise) > 0.5) out.push(`<path class="gb-fig-layer" d="M${xw + ww} ${y(0)}L${right} ${(y(0) - rise).toFixed(1)}L${right} ${y(0)}z" style="fill: var(--gb-layer-${act.length ? layerColorIndex(model, act[0].id) : 1})"/>`);
  out.push(`<path class="gb-fig-ground" d="M${xw + ww} ${y(0)}L${right} ${(y(0) - Math.max(-40, Math.min(40, rise))).toFixed(1)}"/>`);
  out.push(`<path class="gb-fig-ground" d="M${left} ${y(H).toFixed(1)}H${xw}"/>`);
  // Wand
  const u = model.mode === 'sheetPile' ? Math.max(0, num(model.sheetPile.u, 0)) : 0;
  out.push(`<rect class="gb-fig-wall" x="${xw}" y="${(y(0) - u * s).toFixed(1)}" width="${ww}" height="${((H + T + u) * s).toFixed(1)}" rx="1.5"/>`);
  // Auflast
  if (num(model.q, 0) > 0) {
    const yq = y(0) - Math.max(0, rise) - 30;
    for (let i = 0; i < 5; i++) {
      const x = xw + ww + 40 + i * 60;
      out.push(`<path class="gb-fig-load" d="M${x} ${yq.toFixed(1)}v18"/><path class="gb-fig-load-head" d="M${x - 4} ${(yq + 16).toFixed(1)}h8l-4 8z"/>`);
    }
    out.push(`<path class="gb-fig-load" d="M${xw + ww + 40} ${yq.toFixed(1)}H${xw + ww + 280}"/>`);
    out.push(`<text class="gb-fig-load-text" x="${xw + ww + 290}" y="${(yq + 4).toFixed(1)}">q = ${pl(model.q)} kN/m²</text>`);
  }
  // Grundwasserspiegel
  if (model.gws !== null && Number.isFinite(model.gws) && model.gws >= 0 && model.gws <= depth) {
    const yg = y(model.gws).toFixed(1);
    out.push(`<path class="gb-fig-water" d="M${xw + ww} ${yg}H${right}"/><path class="gb-fig-water-mark" d="M${right - 40} ${(Number(yg) - 9).toFixed(1)}h12l-6 9z"/>`);
    out.push(`<text class="gb-fig-blue" x="${right - 46}" y="${(Number(yg) - 4).toFixed(1)}" text-anchor="end">${esc(L('GWS', 'GWL'))} −${pl(model.gws)} m</text>`);
  }
  // Masse H und T links der Wand
  const xd = xw - 22;
  const dim = (z0, z1, text) => {
    out.push(`<path class="gb-fig-dim" d="M${xd} ${y(z0).toFixed(1)}V${y(z1).toFixed(1)}M${xd - 5} ${y(z0).toFixed(1)}h10M${xd - 5} ${y(z1).toFixed(1)}h10"/>`);
    out.push(`<text x="${xd - 9}" y="${(y((z0 + z1) / 2) + 4).toFixed(1)}" text-anchor="end">${esc(text)}</text>`);
  };
  dim(0, H, `H = ${pl(H)} m`);
  if (T > 0) dim(H, H + T, `T = ${pl(T)} m`);
  out.push(`<text class="gb-fig-muted" x="${left}" y="${(y(H) - 8).toFixed(1)}">${esc(model.mode === 'atRest' ? L('Raumseite', 'room side') : L('Sohle', 'excavation level'))}</text>`);
  const styleClass = SKETCH_STYLES.includes(style) ? ` gb-fig-${style}` : '';
  return `<svg class="figure gb-fig${styleClass}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 ${height}" width="720" height="${height}">${out.join('')}</svg>`;
}

// ---------------------------------------------------------------- Breitbild (rein, tests-ui.js)

export const SPLIT_MIN = 0.25;
export const SPLIT_MAX = 0.75;
export const SPLIT_DEFAULT = 0.5;
export const SPLIT_STEP = 0.03;
const SPLIT_GRIP = 20; // Breite der Griffspalte (CSS .results im Breitbild)
const SPLIT_GAP = 6; // Abstand links und rechts davon
const limitSplit = (r) => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, r));

// Umriss der Böschung vom Fuss (−L, 0) bis zur Kante (0, H), mit Bermen (nur wenn alle gültig sind: 0 < z < H
// aufsteigend, b > 0; Neigung darüber 5 … 85° oder leer = wie β). Für die vorläufige Skizze.
export function slopeOutline(H, beta, berms) {
  const tan = (a) => Math.tan((Math.min(85, Math.max(5, a)) * Math.PI) / 180);
  const raw = Array.isArray(berms) ? berms.slice(0, 3) : [];
  const ok = raw.every((b, i) => b && Number.isFinite(b.z) && b.z > (i ? raw[i - 1].z : 0) && b.z < H && Number.isFinite(b.b) && b.b > 0);
  const list = ok ? raw : [];
  const levels = [0, ...list.map((b) => b.z), H];
  const angles = [beta, ...list.map((b) => (Number.isFinite(b.angle) ? b.angle : beta))];
  const pts = [{ x: 0, y: H }];
  let x = 0;
  for (let j = angles.length - 1; j >= 0; j--) {
    x -= (levels[j + 1] - levels[j]) / tan(angles[j]);
    pts.unshift({ x, y: levels[j] });
    if (j > 0) {
      x -= list[j - 1].b;
      pts.unshift({ x, y: levels[j] });
    }
  }
  return pts;
}
// Erste Stelle x, an der der Umriss die Höhe y erreicht
function outlineAt(outline, y) {
  for (let i = 0; i < outline.length - 1; i++) {
    const a = outline[i];
    const b = outline[i + 1];
    if (b.y >= y && b.y > a.y) return a.x + ((Math.max(a.y, y) - a.y) / (b.y - a.y)) * (b.x - a.x);
  }
  return outline[outline.length - 1].x;
}

// Vorläufige Skizze der Böschung (ohne js/slope-figure.js oder bei ungültigen Feldern): Gelände, Schichten, Wasser,
// Auflast und Höhe – ohne Gleitkreis. Krone rechts, Fuss links wie in der richtigen Skizze.
export function fallbackSlopeFigure(model, { style = null } = {}) {
  const num = (value, fallback) => (Number.isFinite(value) ? value : fallback);
  const s0 = model.slope && typeof model.slope === 'object' ? model.slope : {};
  const H = Math.min(100, Math.max(0.1, num(model.H, 5)));
  const beta = Math.min(85, Math.max(5, num(s0.angle, 33.7)));
  const outline = slopeOutline(H, beta, s0.berms);
  const L0 = -outline[0].x;
  const xMin = -L0 - 1.2 * H;
  const xMax = 1.6 * H;
  const yMin = -0.7 * H;
  const s = Math.min(660 / (xMax - xMin), 300 / (H - yMin));
  const X = (x) => (30 + (x - xMin) * s).toFixed(1);
  const Y = (y) => (40 + (H - y) * s).toFixed(1);
  const width = Math.round(60 + (xMax - xMin) * s);
  const height = Math.round(80 + (H - yMin) * s);
  const out = [];
  const face = outline.map((pt) => `L${X(pt.x)} ${Y(pt.y)}`).join('');
  const ground = `M${X(xMin)} ${Y(0)}${face}L${X(xMax)} ${Y(H)}L${X(xMax)} ${Y(yMin)}L${X(xMin)} ${Y(yMin)}z`;
  out.push(`<defs><clipPath id="gb-fb-slope"><path d="${ground}"/></clipPath></defs>`);
  out.push(`<path class="gb-fig-rest" d="${ground}"/>`);
  const act = activeLayers(model).filter((layer) => Number.isFinite(layer.h) && layer.h > 0);
  let z = 0;
  const bands = [];
  act.forEach((layer, index) => {
    // Schichten unter dem Bildrand fallen weg: Mit kleinem H (z. B. BOK unter der BUK beim Eintippen der Koten, H dann
    // 0.1) lagen sie tiefer als der Ausschnitt, und das Rechteck bekam eine negative Höhe (Fehler in der Konsole)
    if (z >= H - yMin) return;
    const z1 = index === act.length - 1 ? H - yMin : z + layer.h;
    bands.push(`<rect class="gb-fig-layer" x="${X(xMin)}" y="${Y(H - z)}" width="${((xMax - xMin) * s).toFixed(1)}" height="${((Math.min(z1, H - yMin) - z) * s).toFixed(1)}" style="fill: var(--gb-layer-${layerColorIndex(model, layer.id)})"/>`);
    z += layer.h;
  });
  if (bands.length) out.push(`<g clip-path="url(#gb-fb-slope)">${bands.join('')}</g>`);
  out.push(`<path class="gb-fig-ground" d="M${X(xMin)} ${Y(0)}${face}L${X(xMax)} ${Y(H)}"/>`);
  const gws = model.gws;
  if (gws !== null && Number.isFinite(gws) && gws >= 0) {
    const line = s0.water === 'parallel'
      ? `M${X(xMin)} ${Y(-gws)}${outline.map((pt) => `L${X(pt.x)} ${Y(pt.y - gws)}`).join('')}L${X(xMax)} ${Y(H - gws)}`
      : `M${X(gws >= H ? xMin : outlineAt(outline, H - gws))} ${Y(H - gws)}L${X(xMax)} ${Y(H - gws)}`;
    out.push(`<path class="gb-fig-water" d="${line}"/>`);
  }
  if (num(model.q, 0) > 0) {
    const x1 = Math.max(0, num(s0.qDist, 0));
    const x2 = Number.isFinite(s0.qWidth) && s0.qWidth > 0 ? Math.min(xMax, x1 + s0.qWidth) : xMax;
    if (x2 > x1) {
      const yq = Number(Y(H)) - 26;
      out.push(`<path class="gb-fig-load" d="M${X(x1)} ${yq}H${X(x2)}"/>`);
      for (let i = 0; i <= 4; i++) {
        const x = Number(X(x1 + ((x2 - x1) * i) / 4));
        out.push(`<path class="gb-fig-load" d="M${x} ${yq}v18"/><path class="gb-fig-load-head" d="M${x - 4} ${yq + 16}h8l-4 8z"/>`);
      }
      out.push(`<text class="gb-fig-load-text" x="${X(x1)}" y="${yq - 6}">q = ${pl(model.q)} kN/m²</text>`);
    }
  }
  const xd = Number(X(-L0)) - 26;
  out.push(`<path class="gb-fig-dim" d="M${xd} ${Y(0)}V${Y(H)}M${xd - 5} ${Y(0)}h10M${xd - 5} ${Y(H)}h10"/>`);
  out.push(`<text x="${xd - 9}" y="${((Number(Y(0)) + Number(Y(H))) / 2 + 4).toFixed(1)}" text-anchor="end">H = ${pl(H)} m</text>`);
  // β links neben der Böschungsfläche auf 0,7·H: dort ist Luft, nicht Boden, und die H-Masslinie (Mitte) bleibt frei
  out.push(`<text class="gb-fig-muted" x="${(Number(X(-0.3 * L0)) - 10).toFixed(1)}" y="${(Number(Y(0.7 * H)) - 4).toFixed(1)}" text-anchor="end">β = ${pl(beta)}°</text>`);
  const styleClass = SKETCH_STYLES.includes(style) ? ` gb-fig-${style}` : '';
  return `<svg class="figure gb-fig${styleClass}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${out.join('')}</svg>`;
}

// Vorläufige Skizze des Fundaments (ohne js/footing-figure.js oder bei ungültigen Feldern): Schichten, Gelände,
// Wasser, Auflast, Fundament im Schnitt mit Last V und den Massen b und t – ohne Sohldruck und Bruchkörper.
// Ungültige Zahlen gelten mit den Standardwerten, damit die Skizze immer steht; ihr Mass steht dann ohne Zahl da
// (nur „b“ bzw. „t“). Form wie in js/footing-figure.js: Block von der Sohle bis über das Gelände mit Stützenstummel.
export function fallbackFootingFigure(model, { style = null } = {}) {
  const f0 = model.footing && typeof model.footing === 'object' ? model.footing : {};
  const val = (value, fallback, lo, hi) => (Number.isFinite(value) && value >= lo && value <= hi ? value : fallback);
  const b = val(f0.b, 2, 0.1, 100);
  const t = val(f0.t, 1, 0, 50);
  const bGiven = b === f0.b;
  const tGiven = t === f0.t;
  const eb = Math.min(val(f0.eb, 0, 0, 50), b / 2);
  // Ausschnitt: links und rechts je mindestens eine Breite bzw. 1.5 m Boden, unten bis 1.5·b (mind. 2 m) unter die Sohle
  const side = Math.max(b, 1.5);
  const depth = t + Math.max(1.5 * b, 2);
  const hs = Math.max(t, Math.min(0.3 * b, 0.8)); // Höhe des Blocks ab der Sohle (wie footing-figure.js)
  const above = hs - t; // Block ragt über das Gelände (t klein)
  // Massstab aus Breite (Fundament mit je einer Seite daneben) oder Höhe; der Boden füllt dann immer die ganzen 640 px
  // (viewBox 720 wie die übrigen vorläufigen Skizzen, sonst würde die Schrift beim Einpassen riesig). Über dem Block
  // bleiben feste 90 px für Stummel, Lastpfeil und Auflast – auch bei tiefer Sohle (kleiner Massstab).
  const s = Math.min(640 / (b + 2 * side), 230 / (depth + above));
  const head = above + 90 / s; // Platz über dem Gelände [m]
  const xMax = 320 / s;
  const xMin = -xMax;
  const left = 40;
  const top = 34;
  const X = (x) => (left + (x - xMin) * s).toFixed(1);
  const Y = (z) => (top + (head + z) * s).toFixed(1);
  const width = 720;
  const height = Math.round(top + (head + depth) * s + 30);
  const out = [];
  // Boden: Schichten ab OK Gelände, die letzte reicht bis unten
  out.push(`<rect class="gb-fig-rest" x="${X(xMin)}" y="${Y(0)}" width="${((xMax - xMin) * s).toFixed(1)}" height="${(depth * s).toFixed(1)}"/>`);
  const act = activeLayers(model).filter((layer) => Number.isFinite(layer.h) && layer.h > 0);
  let z = 0;
  act.forEach((layer, index) => {
    if (z >= depth) return;
    const z1 = index === act.length - 1 ? depth : Math.min(depth, z + layer.h);
    out.push(`<rect class="gb-fig-layer" x="${X(xMin)}" y="${Y(z)}" width="${((xMax - xMin) * s).toFixed(1)}" height="${((z1 - z) * s).toFixed(1)}" style="fill: var(--gb-layer-${layerColorIndex(model, layer.id)})"/>`);
    if ((z1 - z) * s >= 17) {
      const info = `${layerNumber(model, layer.id)}: γ = ${pl(layer.gamma)} · φ = ${pl(layer.phi)}°${layer.c > 0 ? ` · c = ${pl(layer.c)}` : ''}`;
      out.push(`<text class="gb-fig-in" x="${(Number(X(xMax)) - 10).toFixed(1)}" y="${(Number(Y((z + z1) / 2)) + 4).toFixed(1)}" text-anchor="end">${esc(info)}</text>`);
    }
    z += layer.h;
  });
  out.push(`<path class="gb-fig-ground" d="M${X(xMin)} ${Y(0)}H${X(xMax)}"/>`);
  // Grundwasserspiegel (Tiefe unter OK Gelände)
  const gws = model.gws;
  if (gws !== null && Number.isFinite(gws) && gws >= 0 && gws <= depth) {
    const yg = Number(Y(gws));
    out.push(`<path class="gb-fig-water" d="M${X(xMin)} ${yg.toFixed(1)}H${X(xMax)}"/><path class="gb-fig-water-mark" d="M${(Number(X(xMin)) + 28).toFixed(1)} ${(yg - 9).toFixed(1)}h12l-6 9z"/>`);
    out.push(`<text class="gb-fig-blue" x="${(Number(X(xMin)) + 46).toFixed(1)}" y="${(yg - 4).toFixed(1)}">${esc(L('GWS', 'GWL'))} −${pl(gws)} m</text>`);
  }
  // Auflast q links und rechts des Fundaments
  if (Number.isFinite(model.q) && model.q > 0) {
    const yq = Number(Y(0)) - 26;
    for (const [x1, x2] of [[xMin + 0.15 * side, -b / 2 - 0.15 * side], [b / 2 + 0.15 * side, xMax - 0.15 * side]]) {
      out.push(`<path class="gb-fig-load" d="M${X(x1)} ${yq.toFixed(1)}H${X(x2)}"/>`);
      for (let i = 0; i <= 3; i++) {
        const x = Number(X(x1 + ((x2 - x1) * i) / 3));
        out.push(`<path class="gb-fig-load" d="M${x.toFixed(1)} ${yq.toFixed(1)}v18"/><path class="gb-fig-load-head" d="M${(x - 4).toFixed(1)} ${(yq + 16).toFixed(1)}h8l-4 8z"/>`);
      }
    }
    out.push(`<text class="gb-fig-load-text" x="${X(xMin + 0.15 * side)}" y="${(yq - 6).toFixed(1)}">q = ${pl(model.q)} kN/m²</text>`);
  }
  // Fundament: Block von der Sohle bis 8 px über das Gelände, darauf ein kurzer Stützenstummel
  const zTop = t - hs - 8 / s;
  const col = Math.max(0.3 * b, 10 / s);
  const zCol = zTop - 17 / s;
  out.push(`<rect class="gb-fig-wall" x="${X(-col / 2)}" y="${Y(zCol)}" width="${(col * s).toFixed(1)}" height="${((zTop - zCol) * s).toFixed(1)}"/>`);
  out.push(`<rect class="gb-fig-wall" x="${X(-b / 2)}" y="${Y(zTop)}" width="${(b * s).toFixed(1)}" height="${((t - zTop) * s).toFixed(1)}" rx="1.5"/>`);
  // Last V_k (mit Ausmitte e_b nach rechts); ohne Last (V_G,k = V_Q,k = 0) kein Pfeil wie in der fertigen Skizze
  const loadOk = [f0.VG, f0.VQ].every((v) => Number.isFinite(v) && v >= 0 && v <= 1e6);
  const Vk = loadOk ? f0.VG + f0.VQ : null;
  if (Vk === null || Vk > 0) {
    const sub = (name, index) => `${name}<tspan dy="3" font-size="80%">${index}</tspan><tspan dy="-3">​</tspan>`;
    const xv = Number(X(eb));
    const yv = Number(Y(eb <= col / 2 ? zCol : zTop)); // neben dem Stummel reicht der Pfeil bis auf den Block
    const yTail = Number(Y(zCol)) - 46;
    out.push(`<path class="gb-fig-load" d="M${xv.toFixed(1)} ${yTail.toFixed(1)}V${(yv - 8).toFixed(1)}"/><path class="gb-fig-load-head" d="M${(xv - 5).toFixed(1)} ${(yv - 10).toFixed(1)}h10l-5 10z"/>`);
    const value = Vk === null ? '' : ` = ${pl(Vk)} ${f0.shape === 'strip' ? 'kN/m' : 'kN'}`;
    out.push(`<text class="gb-fig-load-text" x="${(xv + 8).toFixed(1)}" y="${(yTail + 16).toFixed(1)}">${sub('V', 'k')}${value}${eb > 0 ? ` (${sub('e', 'b')} = ${pl(eb)} m)` : ''}</text>`);
  }
  // Masse: b unter der Sohle, t links des Fundaments
  const yb = Number(Y(t)) + 18;
  out.push(`<path class="gb-fig-dim" d="M${X(-b / 2)} ${yb.toFixed(1)}H${X(b / 2)}M${X(-b / 2)} ${(yb - 5).toFixed(1)}v10M${X(b / 2)} ${(yb - 5).toFixed(1)}v10"/>`);
  out.push(`<text x="${X(0)}" y="${(yb + 15).toFixed(1)}" text-anchor="middle">${bGiven ? `b = ${pl(b)} m` : 'b'}</text>`);
  if (t > 0) {
    const xd = Number(X(-b / 2)) - 18;
    out.push(`<path class="gb-fig-dim" d="M${xd.toFixed(1)} ${Y(0)}V${Y(t)}M${(xd - 5).toFixed(1)} ${Y(0)}h10M${(xd - 5).toFixed(1)} ${Y(t)}h10"/>`);
    out.push(`<text x="${(xd - 8).toFixed(1)}" y="${((Number(Y(0)) + Number(Y(t))) / 2 + 4).toFixed(1)}" text-anchor="end">${tGiven ? `t = ${pl(t)} m` : 't'}</text>`);
  }
  const styleClass = SKETCH_STYLES.includes(style) ? ` gb-fig-${style}` : '';
  return `<svg class="figure gb-fig${styleClass}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${out.join('')}</svg>`;
}

export function clampSplit(value) {
  const r = value === null || value === undefined || value === '' ? NaN : Number(value);
  return Number.isFinite(r) && r > 0 ? limitSplit(r) : null;
}

export function splitAt(x, width) {
  const free = width - SPLIT_GRIP - 2 * SPLIT_GAP;
  return free > 0 ? limitSplit((x - SPLIT_GAP - SPLIT_GRIP / 2) / free) : SPLIT_DEFAULT;
}

export function stepSplit(value, dir) {
  const r = clampSplit(value) ?? SPLIT_DEFAULT;
  return limitSplit(Math.round((r + Math.sign(dir) * SPLIT_STEP) * 1000) / 1000);
}

export function splitColumns(value) {
  const r = clampSplit(value);
  return r === null ? null : { sketch: `${(r * 100).toFixed(1)}fr`, result: `${((1 - r) * 100).toFixed(1)}fr` };
}

export function stickyTop(viewport, height, topbar) {
  const top = topbar + 12;
  return height + top + 12 <= viewport ? top : Math.round(viewport - height - 12);
}

// ================================================================ Seite (ab hier mit DOM)

const $ = (id) => document.getElementById(id);

const state = {
  model: null,
  exampleId: '',
  touched: [], // vom Nutzer selbst gesetzte Felder aus MODE_FIELDS (bleiben beim Moduswechsel stehen)
  modeInfo: null, // { applied, restored, from } vom letzten Moduswechsel (für den Hinweis)
  modeRestore: null, // { mode, applied } vom Wechsel in den aktuellen Modus (zum Zurücknehmen beim Verlassen)
  last: null, // { ep, sheet, wall, crashed }
};

const mods = { earth: null, sheet: null, wall: null, erdinator: null, figure: null, solution: null, slope: null, slopeFigure: null, slopeSolution: null, footing: null, footingFigure: null, footingSolution: null };
const undoStack = new HistoryStack();
const wallGesture = gestureStep(undoStack);
let historyKey = null;
let printing = false;
const PRINT_WIDTH = 700;

function setHtml(element, html) {
  if (!element || element.__html === html) return;
  element.__html = html;
  element.innerHTML = html;
}

// Kurze Meldung unten in der Mitte: toast(text, ms) aus shared/flash.js, gleich in allen Apps

// ---------- Module der anderen Beteiligten (fehlen sie, läuft die Seite mit Platzhaltern)

async function tryImport(path) {
  try {
    return await import(path);
  } catch (error) {
    const missing = /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Cannot find module/i.test(String(error && error.message));
    if (!missing) console.warn(`Grundbauer: ${path} liess sich nicht laden`, error);
    return null;
  }
}

async function loadModules() {
  const [earth, sheet, wall, erdinator, figure, solution, slope, slopeFigure, slopeSolution, footing, footingFigure, footingSolution] = await Promise.all([
    tryImport('./earth-pressure.js'), tryImport('./sheet-pile.js'), tryImport('./retaining-wall.js'),
    tryImport('./erdinator-file.js'), tryImport('./figure.js'), tryImport('./solution.js'),
    tryImport('./slope.js'), tryImport('./slope-figure.js'), tryImport('./solution-slope.js'),
    tryImport('./footing.js'), tryImport('./footing-figure.js'), tryImport('./solution-footing.js'),
  ]);
  mods.earth = earth && typeof earth.computeEarthPressure === 'function' ? earth : null;
  mods.sheet = sheet && typeof sheet.computeSheetPile === 'function' ? sheet : null;
  mods.wall = wall && typeof wall.computeWall === 'function' ? wall : null;
  mods.erdinator = erdinator && typeof erdinator.parseErdinatorFile === 'function' ? erdinator : null;
  mods.figure = figure && typeof figure.drawFigure === 'function' ? figure : null;
  mods.solution = solution && typeof solution.renderSolution === 'function' ? solution : null;
  mods.slope = slope && typeof slope.computeSlope === 'function' ? slope : null;
  mods.slopeFigure = slopeFigure && typeof slopeFigure.drawSlopeFigure === 'function' ? slopeFigure : null;
  mods.slopeSolution = slopeSolution && typeof slopeSolution.slopeSolution === 'function' ? slopeSolution : null;
  mods.footing = footing && typeof footing.computeFooting === 'function' ? footing : null;
  mods.footingFigure = footingFigure && typeof footingFigure.drawFootingFigure === 'function' ? footingFigure : null;
  mods.footingSolution = footingSolution && typeof footingSolution.footingSolution === 'function' ? footingSolution : null;
}

// ---------- Laden und Speichern

// Zwei Tabs (wie Fachwerker FW2-2): Jeder Tab hält seinen Stand zusätzlich in sessionStorage und nimmt ihn beim
// Neuladen zuerst. localStorage trägt den Stand des zuletzt schreibenden Tabs (für einen neuen Tab). Hat seit dem
// letzten eigenen Schreiben ein anderer Tab dort etwas abgelegt, kommt es unter „Zuletzt“, bevor dieser Tab es
// überschreibt – kein Tab überschreibt still die Arbeit eines anderen.
const TAB_ID = Math.random().toString(36).slice(2, 10);
let lastWritten = null;
const toastedTabs = new Set();
const otherTabText = () => L('In einem anderen Tab geändert. Dieser Tab behält seinen Stand; der andere liegt unter „Zuletzt“.',
  'Changed in another tab. This tab keeps its state; the other one is under “Recent”.');

function storeModel() {
  const raw = snapshotText({ model: state.model, exampleId: state.exampleId, touched: state.touched, modeRestore: state.modeRestore, tab: TAB_ID });
  try {
    sessionStorage.setItem(STORAGE_KEY, raw);
  } catch {
    // ohne Speicher je Tab weiter
  }
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current && current !== lastWritten && current !== raw) rememberForeign(current);
    localStorage.setItem(STORAGE_KEY, raw);
    lastWritten = raw;
  } catch {
    // privater Modus oder voller Speicher: ohne Zwischenspeicher weiter
  }
}

// Stand eines anderen Tabs unter „Zuletzt“ legen (je Tab ein Eintrag, der jüngste); true, wenn etwas dazukam
function rememberForeign(raw, { notify = false } = {}) {
  let other = null;
  try {
    other = parseSnapshot(raw);
  } catch {
    return false;
  }
  if (!other || typeof other !== 'object' || other.tab === TAB_ID || !other.model || typeof other.model !== 'object') return false;
  const model = sanitizeModel(other.model);
  if (contentKey(model) === contentKey(state.model)) return false;
  const tab = typeof other.tab === 'string' ? other.tab : '';
  const added = rememberModel(model, typeof other.exampleId === 'string' ? other.exampleId : '', { tab });
  if (added && notify && !toastedTabs.has(tab || '?')) {
    toastedTabs.add(tab || '?');
    toast(otherTabText(), 6000);
  }
  return added;
}

const cleanTouched = (value) => (Array.isArray(value) ? value.filter((path) => MODE_FIELDS.includes(path)) : []);

function initialModel() {
  let stored = null;
  let shared = null;
  try {
    lastWritten = localStorage.getItem(STORAGE_KEY);
    shared = parseSnapshot(lastWritten || 'null');
  } catch {
    shared = null;
  }
  // derselbe Tab neu geladen: sein eigener Stand, auch wenn ein anderer Tab inzwischen gespeichert hat
  try {
    stored = parseSnapshot(sessionStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    stored = null;
  }
  if (stored && stored.model && typeof stored.model === 'object' && shared && shared.model && typeof shared.model === 'object') {
    try {
      const own = sanitizeModel(stored.model);
      const other = sanitizeModel(shared.model);
      if (contentKey(own) !== contentKey(other)
        && rememberModel(other, typeof shared.exampleId === 'string' ? shared.exampleId : '', { tab: typeof shared.tab === 'string' ? shared.tab : '' })) {
        setTimeout(() => toast(otherTabText(), 6000), 0);
      }
    } catch {
      // unlesbarer Stand: nichts zu merken
    }
  }
  if (!stored || !stored.model) stored = shared;
  const hash = location.hash.replace(/^#/, '');
  if (hash.startsWith('m=')) {
    // Den Link nach dem Einlesen aus der Adresse nehmen, sonst lädt F5 später wieder den alten Stand
    window.history.replaceState(null, '', location.pathname + location.search);
    try {
      const linked = decodeLink(hash.slice(2));
      let remembered = false;
      try {
        const previous = stored && stored.model ? sanitizeModel(stored.model) : null;
        remembered = !!previous && contentKey(previous) !== contentKey(linked.model) && rememberModel(previous, typeof stored.exampleId === 'string' ? stored.exampleId : '');
      } catch {
        // gespeicherter Stand unlesbar: nichts zu merken
      }
      const notes = linked.warnings.map((item) => message(item)).filter(Boolean);
      setTimeout(() => toast(linkOpenedText(remembered, notes), notes.length ? 9000 : 5000), 0);
      return { model: linked.model, exampleId: '', touched: [...MODE_FIELDS], modeRestore: null };
    } catch (error) {
      setTimeout(() => toast(openErrorText(error && error.message, 'link'), 5000), 0);
    }
  }
  if (stored && stored.model && typeof stored.model === 'object') {
    return {
      model: sanitizeModel(stored.model),
      exampleId: typeof stored.exampleId === 'string' && exampleById(stored.exampleId) ? stored.exampleId : '',
      touched: cleanTouched(stored.touched),
      modeRestore: cleanModeRestore(stored.modeRestore),
    };
  }
  const first = EXAMPLES[0];
  return { model: exampleModel(first), exampleId: first.id, touched: [], modeRestore: null };
}

// ---------- Eingabetabellen

// cls: Klasse der Zeile (Böschung: 'gb-in' = eingerückt unter einem Zwischentitel); hint: { id, text } – gerechneter
// Wert hinter der Beschreibung („· H = 5.75 m“, leer ohne Wert), den syncSlopeFields beim Tippen nachführt
const formRow = (sym, desc, control, { path = '', tip = '', cls = '', hint = null } = {}) => `<tr data-row="${path}"${cls ? ` class="${cls}"` : ''}${tip ? ` title="${esc(tip)}"` : ''}><td class="gb-sym">${sym}</td><td class="gb-desc">${esc(desc)}${hint ? ` <span class="gb-calc" id="${hint.id}">${esc(hint.text)}</span>` : ''}</td><td class="gb-val">${control}</td></tr>`;

// kind: 'num' (Pflicht, leer = Fehler), 'numzero' (leer = 0), 'numnull' (leer = keine Angabe)
// model: Modell, aus dem der Wert kommt (Standard: das offene; für Tests ein eigenes)
function numInput(path, unit, desc, { kind = 'num', placeholder = '', signed = false, attrs = '', model = state.model } = {}) {
  const value = getPath(model, path);
  const shown = Number.isFinite(value) && !(kind === 'numzero' && value === 0 && placeholder) ? plain(value) : '';
  return `<label class="cell"><input type="text"${signed ? '' : ' inputmode="decimal"'} autocomplete="off" spellcheck="false" data-path="${path}" data-kind="${kind}" value="${esc(shown)}" placeholder="${esc(placeholder)}" aria-label="${esc(`${desc}${unit ? ` (${unit})` : ''}`)}"${unit ? ` data-unit="${esc(unit)}"` : ''}${attrs}><span>${esc(unit)}</span></label>`;
}

function selectInput(path, desc, options, { kind = 'sel' } = {}) {
  const value = String(getPath(state.model, path));
  return `<select data-path="${path}" data-kind="${kind}" aria-label="${esc(desc)}">${options.map(([key, text]) => `<option value="${esc(String(key))}"${String(key) === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select>`;
}

const checkInput = (path, text, tip = '') => `<label class="check"${tip ? ` title="${esc(tip)}"` : ''}><input type="checkbox" data-path="${path}" data-kind="check"${getPath(state.model, path) ? ' checked' : ''}> <span>${esc(text)}</span></label>`;

// Böschung: Neigung als Winkel β und als Verhältnis 1 : n (n = 1 / tan β); beide Felder schreiben slope.angle
export const slopeRatioOf = (angle) => (Number.isFinite(angle) && angle > 0 && angle < 90 ? 1 / Math.tan((angle * Math.PI) / 180) : NaN);
export const slopeAngleOf = (n) => (Number.isFinite(n) && n > 0 ? Math.round((Math.atan(1 / n) * 180 / Math.PI) * 1000) / 1000 : NaN);
const ratioShown = (angle) => {
  const n = slopeRatioOf(angle);
  return Number.isFinite(n) ? plain(Math.round(n * 100) / 100) : '';
};

// Böschung mit Bermen: Höhe des Böschungsteils j (0 = unterster, Fuss bis Berme 1; j = Teil über Berme j) aus H und
// den Bermenhöhen z; ohne gültige Höhe NaN
export const slopePartHeight = (model, j) => {
  const berms = model && model.slope && Array.isArray(model.slope.berms) ? model.slope.berms : [];
  const lo = j === 0 ? 0 : berms[j - 1] && berms[j - 1].z;
  const hi = j < berms.length ? berms[j] && berms[j].z : model && model.H;
  return Number.isFinite(lo) && Number.isFinite(hi) && hi - lo > 0 ? hi - lo : NaN;
};
// Waagrechte Länge eines Teils l = h · n zu seiner Neigung (Anzeige, auf cm gerundet; ohne Neigung oder Höhe leer)
export const slopeLengthShown = (angle, h) => {
  const n = slopeRatioOf(angle);
  return Number.isFinite(n) && Number.isFinite(h) ? plain(Math.round(n * h * 100) / 100) : '';
};
// Neigung aus der waagrechten Länge l und der Höhe h des Teils: n = l / h (wie das Feld 1 : n)
export const slopeAngleOfLength = (l, h) => (Number.isFinite(l) && l > 0 && Number.isFinite(h) && h > 0 ? slopeAngleOf(l / h) : NaN);

// Formularzeile, deren Feld auch den Platz der Beschreibung nimmt (Auswahl mit langen Texten)
export const slopeWideRow = (sym, control, path = '') => `<tr data-row="${path}"><td class="gb-sym">${sym}</td><td class="gb-val gb-val-wide" colspan="2">${control}</td></tr>`;

// Text des Winkelfelds zum Modell: ohne gültigen Winkel leer (nicht der Wert von vorhin, wenn 1 : n ungültig wird)
export const slopeAngleText = (angle) => (Number.isFinite(angle) ? plain(angle) : '');

// ---------- Böschung mit Koten (slope.heights 'levels'): Kote = BUK + Höhe über dem Fuss
// Gerechnet wird weiter mit H, z und gws; die Kotenfelder schreiben diese Werte. Jedes Feld ändert nur, was zu ihm
// gehört – alle anderen gezeigten Koten bleiben stehen, in welcher Reihenfolge man sie auch eintippt:
//   BOK   → H = BOK − BUK (der waagrechte GWS behält seine Kote: gws wächst mit H)
//   BUK   → BUK, dazu H und alle z (BOK und Bermen behalten ihre Koten)
//   Berme → z = Kote − BUK;  GWS → gws = BOK − Kote (leer = kein Grundwasser)
// anchor: BUK, auf die sich H und z beziehen, solange das Feld BUK leer oder ungültig ist (die letzte gültige)
// gwsLevel: GWS-Kote, die stehen bleibt, solange H fehlt (Feld BOK leer oder ungültig, die letzte gültige bzw. eben
// eingetippte); Prüfrunde 10.12.2026: vorher sprang die GWS-Kote, wenn die BOK beim Ändern kurz leer war
const round6 = (v) => Math.round(v * 1e6) / 1e6;
export const slopeLevelsOn = (model) => !!model && model.mode === 'slope' && !!model.slope && model.slope.heights === 'levels';
export const slopeToeBase = (model, anchor = NaN) => (Number.isFinite(model.slope.toeLevel) ? model.slope.toeLevel : anchor);
// Kote im Feld: wie im Plan mit zwei Stellen (432.00), feinere Eingaben ungekürzt; ohne Wert leer
export const slopeLevelShown = (v) => {
  if (!Number.isFinite(v)) return '';
  const t = round6(v);
  return Math.abs(t * 100 - Math.round(t * 100)) < 1e-6 ? t.toFixed(2) : String(t);
};
// Koten zum Modell: BOK, BUK, Bermen (über dem Fuss) und waagrechter GWS (null = keiner, NaN = ohne Lage)
export function slopeLevels(model, anchor = NaN) {
  const toe = slopeToeBase(model, anchor);
  const at = (h) => (Number.isFinite(toe) && Number.isFinite(h) ? round6(toe + h) : NaN);
  const berms = Array.isArray(model.slope.berms) ? model.slope.berms : [];
  return {
    toe,
    crest: at(model.H),
    berms: berms.map((b) => at(b && b.z)),
    gws: model.gws === null ? null : at(model.H - model.gws),
  };
}
export function applySlopeLevel(model, which, value, { index = 0, anchor = NaN, gwsLevel = NaN } = {}) {
  const sl = model.slope;
  const base = slopeToeBase(model, anchor);
  const ok = Number.isFinite(value);
  if (which === 'toe') {
    sl.toeLevel = ok ? value : NaN;
    if (!ok || !Number.isFinite(base)) return;
    const shift = base - value;
    if (Number.isFinite(model.H)) model.H = round6(model.H + shift);
    for (const b of sl.berms) if (b && Number.isFinite(b.z)) b.z = round6(b.z + shift);
  } else if (which === 'crest') {
    const before = model.H;
    model.H = ok && Number.isFinite(base) ? round6(value - base) : NaN;
    if (sl.water === 'level' && model.gws !== null && Number.isFinite(model.H)) {
      if (Number.isFinite(model.gws) && Number.isFinite(before)) model.gws = round6(model.gws + model.H - before);
      else if (Number.isFinite(gwsLevel) && Number.isFinite(base)) model.gws = round6(base + model.H - gwsLevel);
    }
  } else if (which === 'berm') {
    const b = sl.berms[index];
    if (b) b.z = ok && Number.isFinite(base) ? round6(value - base) : NaN;
  } else if (which === 'gws') {
    model.gws = value === null ? null : ok && Number.isFinite(base) && Number.isFinite(model.H) ? round6(base + model.H - value) : NaN;
  }
}
// Eine Eingabe in ein Kotenfeld wie applyField (Taste für Taste): führt die letzte gültige BUK und GWS-Kote in
// anchors nach, damit leere Zwischenstände nichts verschieben; eine eingetippte GWS-Kote gilt, sobald H gültig ist
export function typeSlopeLevel(model, which, value, anchors, index = 0) {
  if (Number.isFinite(model.slope.toeLevel)) anchors.toe = model.slope.toeLevel;
  const gwsNow = slopeLevels(model, anchors.toe).gws;
  if (Number.isFinite(gwsNow)) anchors.gws = gwsNow;
  if (which === 'gws') anchors.gws = Number.isFinite(value) ? value : NaN;
  applySlopeLevel(model, which, value, { index, anchor: anchors.toe, gwsLevel: anchors.gws });
}
const LEVEL_KINDS = { lvcrest: 'crest', lvtoe: 'toe', lvberm: 'berm', lvgws: 'gws' };
let slopeToeAnchor = 0;
let slopeGwsAnchor = NaN; // letzte gültige bzw. eingetippte GWS-Kote (applySlopeLevel gwsLevel)
// gerechnete Werte hinter den Kotenfeldern („· H = 5.75 m“, „· 2.75 m über dem Fuss“, „· 1.50 m unter der Krone“)
const slopeHint = {
  H: (m) => (Number.isFinite(m.H) ? `· H = ${fixed(m.H, 2)} m` : ''),
  z: (z) => (Number.isFinite(z) ? L(`· ${fixed(z, 2)} m über dem Fuss`, `· ${fixed(z, 2)} m above the toe`) : ''),
  gws: (m) => (Number.isFinite(m.gws) ? L(`· ${fixed(m.gws, 2)} m unter der Krone`, `· ${fixed(m.gws, 2)} m below the crest`) : ''),
};
const LEVEL_UNIT = () => L('m ü. M.', 'm a.s.l.');
// Feld einer Kote; data-unit m: „437.75 m“ gilt
const levelInput = (path, kind, value, desc, { placeholder = '', id = '' } = {}) => `<label class="cell gb-level"><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-path="${path}" data-kind="${kind}" data-unit="m"${id ? ` id="${id}"` : ''} value="${esc(slopeLevelShown(value))}" placeholder="${esc(placeholder)}" aria-label="${esc(`${desc} (${LEVEL_UNIT()})`)}"><span>${esc(LEVEL_UNIT())}</span></label>`;
// Zwischentitel einer Gruppe (Teil, Berme) in der Karte „Allgemein“ der Böschung
const groupRow = (text) => `<tr class="gb-grp"><td colspan="3">${esc(text)}</td></tr>`;

function renderSlopeGeneral() {
  const m = state.model;
  const sl = m.slope;
  const rows = [];
  const levels = sl.heights === 'levels';
  if (Number.isFinite(sl.toeLevel)) slopeToeAnchor = sl.toeLevel;
  const lv = slopeLevels(m, slopeToeAnchor);
  // Höhen: über dem Fuss (H, z) oder als Koten (BOK, BUK, Bermen, GWS)
  let desc = L('Eingabe der Höhen', 'Height input');
  rows.push(slopeWideRow(esc(L('Höhen', 'Heights')), selectInput('slope.heights', desc, [['relative', L('über dem Fuss (H, z)', 'above the toe (H, z)')], ['levels', L('als Koten (m ü. M.)', 'as levels (m a.s.l.)')]]), 'slope.heights'));
  if (levels) {
    desc = L('Kote Böschungsoberkante (Krone)', 'Level of the top of the slope (crest)');
    rows.push(formRow(esc(L('BOK', 'Top')), desc, levelInput('H', 'lvcrest', lv.crest, desc, { id: 'slopeLvCrest' }), { path: 'H' }));
    desc = L('Kote Böschungsunterkante (Fuss)', 'Level of the toe of the slope');
    rows.push(formRow(esc(L('BUK', 'Toe')), desc, levelInput('slope.toeLevel', 'lvtoe', lv.toe, desc, { id: 'slopeLvToe' }), { path: 'slope.toeLevel', hint: { id: 'slopeHintH', text: slopeHint.H(m) } }));
  } else {
    desc = L('Böschungshöhe: Krone über dem Fuss', 'Slope height: crest above the toe');
    rows.push(formRow('H', desc, numInput('H', 'm', desc), { path: 'H' }));
  }
  const berms = Array.isArray(sl.berms) ? sl.berms : [];
  // Bermen: Anzahl wählen; je Berme Höhe über dem Fuss bzw. Kote, Breite und Neigung des Teils darüber (leer = wie β)
  desc = L('Bermen: waagrechte Absätze in der Böschung', 'Berms: horizontal steps in the slope');
  const countOptions = [0, 1, 2, 3].map((n) => `<option value="${n}"${n === berms.length ? ' selected' : ''}>${esc(n === 0 ? L('keine Berme', 'no berm') : n === 1 ? L('1 Berme', '1 berm') : L(`${n} Bermen`, `${n} berms`))}</option>`).join('');
  rows.push(slopeWideRow(esc(L('Bermen', 'Berms')), `<select data-path="slope.berms" data-kind="bermcount" aria-label="${esc(desc)}">${countOptions}</select>`, 'slope.berms'));
  // Teile der Böschung: Neigung als Winkel, als 1 : n oder als waagrechte Länge l (sie schreibt die Neigung des Teils).
  // Mit Bermen steht jeder Teil und jede Berme eingerückt unter einem Zwischentitel, vom Fuss nach oben wie die
  // Masskette der Skizze und der Lösungsweg (Teil 1 = Fuss bis Berme 1).
  const cls = berms.length ? 'gb-in' : '';
  const ratioDesc = L('Neigung als Verhältnis Höhe : Länge = 1 : n', 'Inclination as ratio height : length = 1 : n');
  const lengthInput = (path, kind, j, d, placeholder = '') => {
    const angle = getPath(m, path);
    return `<label class="cell"><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-path="${path}" data-kind="${kind}" data-part="${j}" data-unit="m" id="slopeLen${j}" value="${esc(slopeLengthShown(angle, slopePartHeight(m, j)))}" placeholder="${esc(placeholder)}" aria-label="${esc(`${d} (m)`)}"><span>m</span></label>`;
  };
  const partName = (j) => {
    const from = j === 0 ? L('Fuss', 'toe') : L(`Berme ${j}`, `berm ${j}`);
    const to = j < berms.length ? L(`Berme ${j + 1}`, `berm ${j + 1}`) : L('Krone', 'crest');
    return L(`Teil ${j + 1} · ${from} bis ${to}`, `Part ${j + 1} · ${from} to ${to}`);
  };
  if (berms.length) rows.push(groupRow(partName(0)));
  desc = berms.length
    ? L('Neigung des untersten Teils (Fuss bis Berme 1)', 'Inclination of the lowest part (toe to berm 1)')
    : L('Neigung gegen die Waagrechte', 'Inclination from the horizontal');
  const ratio = `<label class="cell gb-ratio"><span class="gb-ratio-pre">1 :</span><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-path="slope.angle" data-kind="ratio" id="slopeRatio" value="${esc(ratioShown(sl.angle))}" aria-label="${esc(ratioDesc)}"></label>`;
  rows.push(formRow('β', berms.length ? L('Neigung · oder als 1 : n', 'Inclination · or as 1 : n') : `${desc} · ${L('oder als 1 : n', 'or as 1 : n')}`, `<div class="gb-pair">${numInput('slope.angle', '°', desc)}${ratio}</div>`, { path: 'slope.angle', cls }));
  desc = berms.length
    ? L('Waagrechte Länge des untersten Teils (Fuss bis Berme 1)', 'Horizontal length of the lowest part (toe to berm 1)')
    : L('Waagrechte Länge vom Fuss bis zur Krone', 'Horizontal length from the toe to the crest');
  rows.push(formRow('l', `${berms.length ? L('Waagrechte Länge', 'Horizontal length') : desc} · ${L('statt der Neigung', 'instead of the inclination')}`, lengthInput('slope.angle', 'partlen', 0, desc), { path: 'slope.angle', cls }));
  berms.forEach((berm, i) => {
    const k = i + 1;
    const at = `slope.berms.${i}`;
    rows.push(groupRow(L(`Berme ${k}`, `Berm ${k}`)));
    if (levels) {
      desc = L(`Berme ${k}: Kote`, `Berm ${k}: level`);
      rows.push(formRow(`z<sub>${k}</sub>`, L('Kote der Berme', 'Level of the berm'), levelInput(`${at}.z`, 'lvberm', lv.berms[i], desc, { id: `slopeLvBerm${i}` }), { path: `${at}.z`, cls, hint: { id: `slopeHintZ${i}`, text: slopeHint.z(berm.z) } }));
    } else {
      desc = L(`Berme ${k}: Höhe über dem Fuss`, `Berm ${k}: height above the toe`);
      rows.push(formRow(`z<sub>${k}</sub>`, L('Höhe über dem Fuss', 'Height above the toe'), numInput(`${at}.z`, 'm', desc), { path: `${at}.z`, cls }));
    }
    desc = L(`Berme ${k}: Breite`, `Berm ${k}: width`);
    rows.push(formRow(`b<sub>${k}</sub>`, L('Breite', 'Width'), numInput(`${at}.b`, 'm', desc), { path: `${at}.b`, cls }));
    rows.push(groupRow(partName(k)));
    desc = L(`Neigung über Berme ${k}`, `Inclination above berm ${k}`);
    const bermRatio = `<label class="cell gb-ratio"><span class="gb-ratio-pre">1 :</span><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-path="${at}.angle" data-kind="rationull" id="slopeRatio${k}" value="${esc(ratioShown(berm.angle))}" placeholder="${esc(L('wie β', 'as β'))}" aria-label="${esc(`${desc}: ${ratioDesc}`)}"></label>`;
    rows.push(formRow(`β<sub>${k}</sub>`, L('Neigung · oder als 1 : n, leer = wie β', 'Inclination · or as 1 : n, empty = as β'), `<div class="gb-pair">${numInput(`${at}.angle`, '°', desc, { kind: 'numnull', placeholder: L('wie β', 'as β') })}${bermRatio}</div>`, { path: `${at}.angle`, cls }));
    desc = L(`Waagrechte Länge des Teils über Berme ${k}`, `Horizontal length of the part above berm ${k}`);
    rows.push(formRow(`l<sub>${k}</sub>`, L('Waagrechte Länge · statt der Neigung, leer = wie β', 'Horizontal length · instead of the inclination, empty = as β'), lengthInput(`${at}.angle`, 'partlennull', k, desc, L('wie β', 'as β')), { path: `${at}.angle`, cls }));
  });
  desc = L('Auflast auf der Krone', 'Surcharge on the crest');
  rows.push(formRow('q', desc, numInput('q', 'kN/m²', desc, { kind: 'numzero', placeholder: '0' }), { path: 'q' }));
  {
    desc = L('Abstand der Auflast von der Böschungskante', 'Distance of the surcharge from the top edge of the slope');
    rows.push(formRow('a', desc, numInput('slope.qDist', 'm', desc, { kind: 'numzero', placeholder: '0' }), { path: 'slope.qDist' }));
    desc = L('Breite der Auflast', 'Width of the surcharge');
    rows.push(formRow('b', `${desc} · ${L('leer = unbegrenzt', 'empty = unlimited')}`, numInput('slope.qWidth', 'm', desc, { kind: 'numnull', placeholder: '∞' }), { path: 'slope.qWidth' }));
  }
  // Auswahl über Beschreibung und Feld hinweg: Ihr längster Text („Hangwasser parallel zum Gelände“) machte sonst die
  // Feldspalte so breit, dass die Beschreibungen vierzeilig wurden und die Karte am Handy quer rollte
  desc = L('Wasser im Hang', 'Water in the slope');
  rows.push(slopeWideRow(esc(L('Wasser', 'Water')), selectInput('slope.water', desc, [['level', L('waagrechter GWS', 'horizontal GWL')], ['parallel', L('Hangwasser parallel zum Gelände', 'slope water parallel to the ground')]]), 'slope.water'));
  if (sl.water === 'parallel') {
    desc = L('Flurabstand: Tiefe des Wasserspiegels unter dem Gelände (0 = bis OK Gelände)', 'Depth of the water table below the ground surface (0 = up to ground level)');
    rows.push(formRow('d', desc, numInput('gws', 'm', desc, { kind: 'numnull', placeholder: L('kein Wasser', 'no water') }), { path: 'gws' }));
  } else if (levels) {
    desc = L('Kote des Grundwasserspiegels', 'Level of the groundwater table');
    rows.push(formRow(esc(L('GWS', 'GWL')), `${desc} · ${L('leer = keines', 'empty = none')}`, levelInput('gws', 'lvgws', lv.gws, desc, { placeholder: L('keines', 'none'), id: 'slopeLvGws' }), { path: 'gws', hint: { id: 'slopeHintGws', text: slopeHint.gws(m) } }));
  } else {
    desc = L('Grundwasserspiegel: Tiefe unter der Krone', 'Groundwater level: depth below the crest');
    rows.push(formRow(esc(L('GWS', 'GWL')), desc, numInput('gws', 'm', desc, { kind: 'numnull', placeholder: L('keines', 'none') }), { path: 'gws' }));
  }
  // Nachweis: Kap. 9 mit charakteristischen Werten (F ≥ F_erf) oder mit Bemessungswerten nach SIA 267 (F_d ≥ 1.0)
  desc = L('Nachweis der Standsicherheit', 'Stability check');
  rows.push(slopeWideRow(esc(L('Nachweis', 'Check')), selectInput('slope.method', desc, slopeMethodOptions()), 'slope.method'));
  if (sl.method === 'sia267') {
    // Mit Bemessungswerten zählt F_erf nicht: grau mit der festen Grenze statt des Felds (der eingegebene Wert bleibt
    // im Modell und gilt wieder, sobald Kap. 9 gewählt ist)
    desc = L('Fest 1.00 nach SIA 267: Die Teilsicherheiten stecken in den Bemessungswerten von Boden und Auflast', 'Fixed at 1.00 to SIA 267: the partial factors are contained in the design values of soil and surcharge');
    rows.push(formRow(`F<sub>${esc(L('erf', 'req'))}</sub>`, desc, SLOPE_FIXED_FREQ, { path: 'slope.Freq' }));
  } else {
    desc = L('Erforderliche Sicherheit (Vorgabe der Norm bzw. des Projekts)', 'Required factor of safety (as set by the code or the project)');
    rows.push(formRow(`F<sub>${esc(L('erf', 'req'))}</sub>`, desc, numInput('slope.Freq', '', desc), { path: 'slope.Freq' }));
  }
  rows.push(...slopeFreeRows(m));
  rows.push(...slopeOwnRows(m));
  $('generalTable').innerHTML = `<tbody>${rows.join('')}</tbody>`;
}

// ---------- Freie Gleitfläche nach Spencer (model.slope.freeSurface = true | false), Umschalter nach der Wahl des Nachweises
// Zeilen der Karte „Allgemein“: Haken „Auch frei geformte Gleitflächen prüfen (Spencer)“, eingeschaltet dazu ein Hinweis
export function slopeFreeRows(model) {
  const s = model && model.slope && typeof model.slope === 'object' ? model.slope : {};
  const on = s.freeSurface === true;
  const tip = L('Zusätzlich zum Gleitkreis nach Bishop frei geformte Gleitflächen suchen und nach Spencer rechnen (z. B. entlang einer weichen Schicht). Massgebend ist das kleinere F.',
    'In addition to the slip circle by Bishop, search freely shaped slip surfaces and compute them by Spencer (e.g. along a soft layer). The smaller F governs.');
  const rows = [slopeWideRow('', `<label class="check" title="${esc(tip)}"><input type="checkbox" data-path="slope.freeSurface" data-kind="check"${on ? ' checked' : ''}> <span>${esc(L('Auch frei geformte Gleitflächen prüfen (Spencer)', 'Also check free slip surfaces (Spencer)'))}</span></label>`, 'slope.freeSurface')];
  if (on) {
    rows.push(slopeWideRow('', `<span class="gb-muted" id="slopeFreeHint">${esc(L(
      'Nicht in Kap. 9. Spencer erfüllt Kräfte- und Momentengleichgewicht; massgebend ist das kleinere F von Gleitkreis und freier Fläche.',
      'Not in ch. 9. Spencer satisfies force and moment equilibrium; the smaller F of slip circle and free surface governs.'))}</span>`));
  }
  return rows;
}

// ---------- Eigener Gleitkreis der Böschung (model.slope.ownCircle = null | { x, y, R })
// Koordinaten wie Rechenkern und Lösungsweg: x ab der Böschungskante nach rechts, y ab dem Fuss nach oben; Fuss (−L | 0),
// Kante (0 | H). L aus dem Umriss wie in der vorläufigen Skizze (mit Bermen, wenn sie gültig sind).
function slopeToe(model) {
  const s = model && model.slope && typeof model.slope === 'object' ? model.slope : {};
  const H = Number.isFinite(model && model.H) && model.H > 0 ? Math.min(100, model.H) : 5;
  const beta = Number.isFinite(s.angle) ? Math.min(85, Math.max(5, s.angle)) : 33.7;
  const outline = slopeOutline(H, beta, s.berms);
  return { H, L: -outline[0].x };
}
const round2 = (value) => Math.round(value * 100) / 100;

// Kurzer Koordinatenhinweis über den Feldern: „Fuss bei (−8.75 | 0), Kante bei (0 | 6) …“
export function ownCircleHint(model) {
  const { H, L: len } = slopeToe(model);
  const toe = `(${pl(-round2(len))} | 0)`;
  const top = `(0 | ${pl(round2(H))})`;
  return L(`Fuss bei ${toe}, Kante bei ${top}; x nach rechts, y nach oben, in m`, `Toe at ${toe}, top edge at ${top}; x to the right, y upwards, in m`);
}

// Vorbelegung beim Einschalten: der gesuchte Kreis (sl = Ergebnis der Böschung), auf 0.01 m gerundet; ohne ihn ein Kreis
// durch Fuss und Kante – Mittelpunkt auf der Mittelsenkrechten der beiden, über dem Fuss oder (bei steilen Böschungen)
// mindestens 1.25·H hoch, damit die Kante auf dem unteren Bogen liegt
export function ownCirclePrefill(sl, model) {
  const c = sl && sl.circle;
  if (c && c.center && Number.isFinite(c.center.x) && Number.isFinite(c.center.y) && Number.isFinite(c.R) && c.R > 0) {
    return { x: round2(c.center.x), y: round2(c.center.y), R: round2(c.R) };
  }
  const { H, L: len } = slopeToe(model);
  const y = Math.max((len * len + H * H) / (2 * H), 1.25 * H);
  const x = -len / 2 - ((y - H / 2) / len) * H;
  return { x: round2(x), y: round2(y), R: round2(Math.hypot(x + len, y)) };
}

// Zeilen der Karte „Allgemein“: Haken „Eigenen Gleitkreis prüfen“, eingeschaltet dazu Hinweis und x_M, y_M, R
export function slopeOwnRows(model) {
  const s = model && model.slope && typeof model.slope === 'object' ? model.slope : {};
  const oc = s.ownCircle && typeof s.ownCircle === 'object' ? s.ownCircle : null;
  const tip = L('Mittelpunkt und Radius eingeben und die Sicherheit dieses Kreises nach Bishop nachrechnen, z. B. zum Vergleich mit einem anderen Programm. Massgebend bleibt der gesuchte Kreis.',
    'Enter centre and radius and recalculate the factor of safety of this circle by Bishop, e.g. to compare with another program. The searched circle remains governing.');
  const rows = [slopeWideRow('', `<label class="check" title="${esc(tip)}"><input type="checkbox" data-path="slope.ownCircle" data-kind="owncircle"${oc ? ' checked' : ''}> <span>${esc(L('Eigenen Gleitkreis prüfen', 'Check own slip circle'))}</span></label>`, 'slope.ownCircle')];
  if (!oc) return rows;
  rows.push(slopeWideRow('', `<span class="gb-muted" id="slopeOwnHint">${esc(ownCircleHint(model))}</span>`));
  let desc = L('Eigener Kreis: Mittelpunkt, waagrecht ab der Böschungskante', 'Own circle: centre, horizontally from the top edge');
  rows.push(formRow('x<sub>M</sub>', desc, numInput('slope.ownCircle.x', 'm', desc, { signed: true, model }), { path: 'slope.ownCircle.x' }));
  desc = L('Eigener Kreis: Mittelpunkt, Höhe über dem Fuss', 'Own circle: centre, height above the toe');
  rows.push(formRow('y<sub>M</sub>', desc, numInput('slope.ownCircle.y', 'm', desc, { signed: true, model }), { path: 'slope.ownCircle.y' }));
  desc = L('Eigener Kreis: Radius', 'Own circle: radius');
  rows.push(formRow('R', desc, numInput('slope.ownCircle.R', 'm', desc, { model }), { path: 'slope.ownCircle.R' }));
  return rows;
}

// Wahl des Nachweises der Böschung (model.slope.method)
export const slopeMethodOptions = () => [
  ['char', L('Kap. 9 – charakteristisch, F ≥ F_erf', 'Ch. 9 – characteristic, F ≥ F_req')],
  ['sia267', L('SIA 267 – Bemessungswerte, F ≥ 1.0', 'SIA 267 – design values, F ≥ 1.0')],
];
// F_erf im Weg SIA 267: grau wie T der Stützmauer (kein Feld, schreibt nichts ins Modell), zeigt die feste Grenze
export const SLOPE_FIXED_FREQ = '<span class="gb-readonly" id="slopeFreqFixed">1.00</span>';

// Verhältnis 1 : n und Winkel β zeigen dasselbe: das Feld, in dem man nicht gerade tippt, folgt dem anderen
function syncSlopeFields() {
  if (state.model.mode !== 'slope') return;
  const angle = state.model.slope.angle;
  const angle0 = angle;
  const ratio = $('slopeRatio');
  const deg = document.querySelector('#generalTable input[data-path="slope.angle"][data-kind="num"]');
  if (ratio && document.activeElement !== ratio) ratio.value = ratioShown(angle);
  if (deg && document.activeElement !== deg) deg.value = slopeAngleText(angle);
  const berms = Array.isArray(state.model.slope.berms) ? state.model.slope.berms : [];
  berms.forEach((berm, i) => {
    const r = $(`slopeRatio${i + 1}`);
    const a = document.querySelector(`#generalTable input[data-path="slope.berms.${i}.angle"][data-kind="numnull"]`);
    if (r && document.activeElement !== r) r.value = ratioShown(berm.angle);
    if (a && document.activeElement !== a) a.value = slopeAngleText(berm.angle);
  });
  // waagrechte Längen der Teile: folgen Neigung, H und den Bermenhöhen (ausser im Feld, in dem man gerade tippt)
  for (let j = 0; j <= berms.length; j++) {
    const len = $(`slopeLen${j}`);
    const angle = j === 0 ? angle0 : berms[j - 1].angle;
    if (len && document.activeElement !== len) len.value = slopeLengthShown(angle, slopePartHeight(state.model, j));
  }
  // Koten: gerechnete Werte dahinter (H, Höhe der Berme über dem Fuss, GWS unter der Krone) folgen beim Tippen; ein
  // Kotenfeld selbst nur, wenn sich sein Wert von aussen geändert hat (z. B. „Grundwasser tiefer“ übernommen) – eine
  // ungültige Eingabe bleibt stehen, damit man sie sieht
  if (slopeLevelsOn(state.model)) {
    const m = state.model;
    const lv = slopeLevels(m, slopeToeAnchor);
    const setText = (id, text) => {
      const el = $(id);
      if (el && el.textContent !== text) el.textContent = text;
    };
    setText('slopeHintH', slopeHint.H(m));
    berms.forEach((berm, i) => setText(`slopeHintZ${i}`, slopeHint.z(berm.z)));
    setText('slopeHintGws', slopeHint.gws(m));
    const follow = (id, value) => {
      const el = $(id);
      if (!el || document.activeElement === el) return;
      const typed = readNumber(el.value, 'm').value;
      const stale = typed === null ? Number.isFinite(value) : Number.isFinite(typed) && Number.isFinite(value) && Math.abs(typed - value) > 1e-7;
      if (stale || (typed !== null && value === null)) el.value = slopeLevelShown(value);
    };
    follow('slopeLvCrest', lv.crest);
    follow('slopeLvToe', m.slope.toeLevel);
    lv.berms.forEach((v, i) => follow(`slopeLvBerm${i}`, v));
    follow('slopeLvGws', lv.gws);
  }
  // Eigener Gleitkreis: Lage von Fuss und Kante folgt H, β und den Bermen
  const hint = $('slopeOwnHint');
  if (hint && hint.textContent !== ownCircleHint(state.model)) hint.textContent = ownCircleHint(state.model);
}

// Neue Liste der Bermen für die gewählte Anzahl: bestehende bleiben, neue liegen auf H·n/(n+1) (über den
// bisherigen, auf 5 cm gerundet), 1.5 m breit, Neigung wie β
export function resizeBerms(berms, count, H) {
  const list = (Array.isArray(berms) ? berms : []).slice(0, Math.max(0, count)).map((b) => ({ ...b }));
  for (let n = list.length + 1; n <= count; n++) {
    const z = Number.isFinite(H) && H > 0 ? Math.round(((H * n) / (n + 1)) * 20) / 20 : null;
    list.push({ z, b: 1.5, angle: null });
  }
  return list;
}

// Teilsicherheitsbeiwerte des Fundaments: [Schlüssel in model.footing, Zeichen, Text]
const footingFactorRows = () => [
  ['gammaG', 'γ<sub>G</sub>', L('Ständige Last', 'Permanent load')],
  ['gammaQ', 'γ<sub>Q</sub>', L('Veränderliche Last', 'Variable load')],
  ['gammaPhi', 'γ<sub>φ</sub>', L('Reibungswinkel (auf tan φ)', 'Friction angle (on tan φ)')],
  ['gammaC', 'γ<sub>c</sub>', L('Kohäsion', 'Cohesion')],
  ['gammaGamma', 'γ<sub>γ</sub>', L('Wichte', 'Unit weight')],
  ['gammaR', 'γ<sub>R</sub>', L('Widerstand gegen Grundbruch', 'Resistance against bearing failure')],
];

// Modus Fundament: Form, Masse, Lasten, Neigungen, Auflast, Wasser und Setzung in „Allgemein“; die Beiwerte
// aufklappbar darunter (#footingFactors). Beim Streifen fehlen l und e_l, die Lasten gelten je Meter.
function renderFootingGeneral() {
  const m = state.model;
  const f = m.footing;
  const strip = f.shape === 'strip';
  const vUnit = strip ? 'kN/m' : 'kN';
  const rows = [];
  let desc = L('Form des Fundaments', 'Shape of the footing');
  rows.push(slopeWideRow(esc(L('Form', 'Shape')), selectInput('footing.shape', desc, [['strip', L('Streifenfundament (je Meter)', 'Strip footing (per metre)')], ['rect', L('Einzelfundament (Rechteck b × l)', 'Pad footing (rectangle b × l)')]]), 'footing.shape'));
  desc = strip ? L('Breite des Streifens', 'Width of the strip') : L('Breite (kürzere Seite)', 'Width (shorter side)');
  rows.push(formRow('b', desc, numInput('footing.b', 'm', desc), { path: 'footing.b' }));
  if (!strip) {
    desc = L('Länge (längere Seite)', 'Length (longer side)');
    rows.push(formRow('l', desc, numInput('footing.l', 'm', desc), { path: 'footing.l' }));
  }
  desc = L('Einbindetiefe: Sohle unter Oberkante Gelände', 'Embedment depth: base below ground level');
  rows.push(formRow('t', desc, numInput('footing.t', 'm', desc, { kind: 'numzero', placeholder: '0' }), { path: 'footing.t' }));
  const perMetre = strip ? ` · ${L('je Meter', 'per metre')}` : '';
  desc = L('Ständige Last, mit Eigengewicht des Fundaments', 'Permanent load, including the self-weight of the footing');
  rows.push(formRow('V<sub>G,k</sub>', `${desc}${perMetre}`, numInput('footing.VG', vUnit, desc, { kind: 'numzero', placeholder: '0' }), { path: 'footing.VG' }));
  desc = L('Veränderliche Last', 'Variable load');
  rows.push(formRow('V<sub>Q,k</sub>', `${desc}${perMetre}`, numInput('footing.VQ', vUnit, desc, { kind: 'numzero', placeholder: '0' }), { path: 'footing.VQ' }));
  desc = L('Ausmitte der Last in Richtung b', 'Eccentricity of the load in direction b');
  rows.push(formRow('e<sub>b</sub>', desc, numInput('footing.eb', 'm', desc, { kind: 'numzero', placeholder: '0' }), { path: 'footing.eb' }));
  if (!strip) {
    desc = L('Ausmitte der Last in Richtung l', 'Eccentricity of the load in direction l');
    rows.push(formRow('e<sub>l</sub>', desc, numInput('footing.el', 'm', desc, { kind: 'numzero', placeholder: '0' }), { path: 'footing.el' }));
  }
  desc = L('Lastneigung gegen die Lotrechte (H in Richtung b)', 'Load inclination from the vertical (H in direction b)');
  rows.push(formRow('δ<sub>R</sub>', desc, numInput('footing.deltaR', '°', desc, { kind: 'numzero', placeholder: '0' }), { path: 'footing.deltaR' }));
  desc = L('Sohlneigung gegen die Waagrechte', 'Base inclination from the horizontal');
  rows.push(formRow('α', desc, numInput('footing.alpha', '°', desc, { kind: 'numzero', placeholder: '0' }), { path: 'footing.alpha' }));
  desc = L('Geländeneigung neben dem Fundament', 'Ground slope next to the footing');
  rows.push(formRow('β', desc, numInput('footing.beta', '°', desc, { kind: 'numzero', placeholder: '0' }), { path: 'footing.beta' }));
  desc = L('Auflast auf dem Gelände neben dem Fundament', 'Surcharge on the ground next to the footing');
  rows.push(formRow('q', desc, numInput('q', 'kN/m²', desc, { kind: 'numzero', placeholder: '0' }), { path: 'q' }));
  desc = L('Grundwasserspiegel: Tiefe unter Oberkante Gelände', 'Groundwater level: depth below ground level');
  rows.push(formRow(esc(L('GWS', 'GWL')), desc, numInput('gws', 'm', desc, { kind: 'numnull', placeholder: L('keines', 'none') }), { path: 'gws' }));
  desc = L('Setzung: Einflusstiefe unter der Sohle', 'Settlement: influence depth below the base');
  rows.push(formRow('z<sub>s</sub>', `${desc} · ${L('leer = keine Setzung', 'empty = no settlement')}`, numInput('footing.zs', 'm', desc, { kind: 'numnull', placeholder: L('keine', 'none') }), { path: 'footing.zs' }));
  rows.push(slopeWideRow('', checkInput('footing.netPressure', L('Aushubentlastung: Setzung aus p − Σγ′·h', 'Excavation relief: settlement from p − Σγ′·h'),
    L('Für die Setzung zählt nur der Sohldruck über der ausgehobenen Überlagerung (p₀ = p − Σγ′·h bis zur Sohle).', 'Only the bearing pressure above the excavated overburden counts for the settlement (p₀ = p − Σγ′·h down to the base).')), 'footing.netPressure'));
  $('generalTable').innerHTML = `<tbody>${rows.join('')}</tbody>`;
  const table = $('footingFactorTable');
  if (table) table.innerHTML = `<tbody>${footingFactorRows().map(([key, sym, text]) => formRow(sym, text, numInput(`footing.${key}`, '', text), { path: `footing.${key}` })).join('')}</tbody>`;
  syncFootingFactorSummary();
}

// Titel der aufklappbaren Beiwerte mit den Werten („Teilsicherheitsbeiwerte (γ_G 1.35 · γ_Q 1.5 · …)“, Indizes
// tiefgestellt wie in der Tabelle darunter): folgt jeder Eingabe
function syncFootingFactorSummary() {
  const summary = $('footingFactorSummary');
  if (!summary || state.model.mode !== 'footing') return;
  const f = state.model.footing;
  const shown = footingFactorRows().map(([key, sym]) => `${sym} ${esc(pl(f[key]))}`).join(' · ');
  setHtml(summary, `${esc(L('Teilsicherheitsbeiwerte', 'Partial safety factors'))} (${shown})`);
}

function renderGeneral() {
  const m = state.model;
  const slopeHelp = $('slopeHelp');
  if (slopeHelp) {
    slopeHelp.hidden = m.mode !== 'slope';
    slopeHelp.textContent = L('Krone rechts, Fuss links. Schichten liegen waagrecht und zählen ab der Krone nach unten.', 'Crest on the right, toe on the left. Layers are horizontal and count downwards from the crest.');
  }
  const footingHelp = $('footingHelp');
  if (footingHelp) {
    footingHelp.hidden = m.mode !== 'footing';
    footingHelp.textContent = L('Tiefen zählen ab Oberkante Gelände nach unten. Die Lasten enthalten das Eigengewicht des Fundaments; beim Streifen gelten sie je Meter. GWS leer = kein Grundwasser, Einflusstiefe leer = keine Setzung.',
      'Depths are measured downwards from ground level. The loads include the self-weight of the footing; for a strip they apply per metre. GWL empty = no groundwater, influence depth empty = no settlement.');
  }
  const factors = $('footingFactors');
  if (factors) factors.hidden = m.mode !== 'footing';
  const generalHelp = $('generalHelp');
  if (generalHelp) generalHelp.hidden = m.mode === 'slope' || m.mode === 'footing';
  if (m.mode === 'slope') {
    renderSlopeGeneral();
    return;
  }
  if (m.mode === 'footing') {
    renderFootingGeneral();
    return;
  }
  const rows = [];
  let desc = L('Wandhöhe: Tiefe der Sohle unter Oberkante Gelände', 'Wall height: depth of excavation level below ground level');
  rows.push(formRow('H', desc, numInput('H', 'm', desc), { path: 'H' }));
  desc = L('Auflast auf dem Gelände der Erdseite', 'Surcharge on the ground of the retained side');
  if (m.mode === 'wall') {
    const catDesc = L('Kategorie der Auflast', 'Category of the surcharge');
    const cat = selectInput('qCategory', catDesc, [['G', 'G'], ['GE', 'G,E'], ['Q1', 'Q,1'], ['Q2', 'Q,2']]);
    rows.push(formRow('q', `${desc} · ${L('Kategorie: G und G,E (ständig) wirken auch als haltendes Gewicht', 'category: G and G,E (permanent) also act as stabilising weight')}`,
      `<div class="gb-pair">${numInput('q', 'kN/m²', desc, { kind: 'numzero', placeholder: '0' })}${cat}</div>`, { path: 'q' }));
  } else if (m.mode === 'sheetPile') {
    const hint = L('Kap. 8: Die Beiwerte gelten für q = 10 kN/m² (dann H′ = H); sonst rechnet die App mit H′ = H − 0.5 + q/γ',
      'chapter 8: the coefficients apply to q = 10 kN/m² (then H′ = H); otherwise the app uses H′ = H − 0.5 + q/γ');
    rows.push(formRow('q', `${desc} · ${hint}`, numInput('q', 'kN/m²', desc, { kind: 'numzero', placeholder: '0' }), { path: 'q' }));
  } else {
    rows.push(formRow('q', desc, numInput('q', 'kN/m²', desc, { kind: 'numzero', placeholder: '0' }), { path: 'q' }));
  }
  desc = L('Grundwasserspiegel: Tiefe unter Oberkante Gelände', 'Groundwater level: depth below ground level');
  rows.push(formRow(esc(L('GWS', 'GWL')), desc, numInput('gws', 'm', desc, { kind: 'numnull', placeholder: L('keines', 'none') }), { path: 'gws' }));
  if (m.mode !== 'atRest') {
    desc = L('Wandneigung gegen die Lotrechte: α > 0, wenn der Wandkopf zur Erdseite hin liegt (überhängend)', 'Wall inclination from the vertical: α > 0 when the wall top leans towards the retained soil (overhanging)');
    const alphaTip = L('Vorzeichen wie im Skript (Kap. 6): α > 0 – Wandkopf zur Erdseite geneigt, die Wand hängt über den Boden, K_ah wird kleiner. α < 0 – Wand von der Erde weg geneigt, K_ah wird grösser. α = 0 – lotrechte Wand.',
      'Sign as in the course notes (chapter 6): α > 0 – wall top inclined towards the soil, the wall overhangs the soil, K_ah becomes smaller. α < 0 – wall inclined away from the soil, K_ah becomes larger. α = 0 – vertical wall.');
    rows.push(formRow('α', desc, numInput('alpha', '°', desc, { kind: 'numzero', signed: true, placeholder: '0' }), { path: 'alpha', tip: alphaTip }));
    desc = L('Geländeneigung der Erdseite', 'Ground slope on the retained side');
    rows.push(formRow('β', desc, numInput('beta', '°', desc, { kind: 'numzero', signed: true, placeholder: '0' }), { path: 'beta' }));
    desc = L('Wandreibung aktiv als Anteil von φ', 'Active wall friction as a fraction of φ');
    rows.push(formRow('δ/φ', desc, selectInput('delta', desc, [['0', L('0 (glatt)', '0 (smooth)')], ['1/3', L('1/3 (Stahl)', '1/3 (steel)')], ['2/3', L('2/3 (Beton)', '2/3 (concrete)')]]), { path: 'delta' }));
  }
  $('generalTable').innerHTML = `<tbody>${rows.join('')}</tbody>`;
}

function renderPassive() {
  const m = state.model;
  const card = $('passiveCard');
  card.hidden = m.mode === 'atRest' || m.mode === 'slope' || m.mode === 'footing';
  if (card.hidden) return;
  const rows = [];
  let desc = L('Einbindetiefe unter der Sohle', 'Embedment depth below excavation level');
  if (m.mode === 'wall') {
    rows.push(formRow('T', L('Einbindetiefe: aus der Geometrie der Mauer (Unterkante Fundament − H)', 'Embedment depth: from the wall geometry (underside of footing − H)'), '<span class="gb-readonly" id="wallT">–</span>', { path: 'T' }));
  } else {
    rows.push(formRow('T', `${desc} · ${L('0 = keine passive Seite', '0 = no passive side')}`, numInput('T', 'm', desc, { kind: 'numzero', placeholder: '0' }), { path: 'T' }));
  }
  desc = L('Wandneigung der passiven Seite', 'Wall inclination on the passive side');
  rows.push(formRow('α<sub>p</sub>', desc, numInput('alphaP', '°', desc, { kind: 'numzero', signed: true, placeholder: '0' }), { path: 'alphaP' }));
  desc = L('Geländeneigung der passiven Seite (Böschungsfuss)', 'Ground slope on the passive side (toe of slope)');
  rows.push(formRow('β<sub>p</sub>', desc, numInput('betaP', '°', desc, { kind: 'numzero', signed: true, placeholder: '0' }), { path: 'betaP' }));
  desc = L('Auflast auf der Sohle', 'Surcharge at excavation level');
  const pSoleDesc = m.mode === 'wall'
    ? `${desc} · ${L('wirkt vor der Mauer haltend: nur ständige Lasten', 'holds in front of the wall: permanent loads only')}`
    : desc;
  rows.push(formRow(`p<sub>${esc(L('Sohle', 'exc'))}</sub>`, pSoleDesc, numInput('pSole', 'kN/m²', desc, { kind: 'numzero', placeholder: '0' }), { path: 'pSole' }));
  $('passiveTable').innerHTML = `<tbody>${rows.join('')}</tbody>`;
  $('passiveHelp').innerHTML = escSub(m.mode === 'wall'
    ? L('Der Erdwiderstand vor dem Sporn wirkt haltend. Wandreibung passiv fest δ_p = −φ/3.', 'The passive resistance in front of the toe is stabilising. Passive wall friction fixed at δ_p = −φ/3.')
    : L('Mit T > 0 rechnet die App den Erdwiderstand unter der Sohle. Wandreibung passiv fest δ_p = −φ/3.', 'With T > 0 the app calculates the passive resistance below excavation level. Passive wall friction fixed at δ_p = −φ/3.'));
}

function layerColumns() {
  const mode = state.model.mode;
  const cols = [['h', 'h', 'm'], ['gamma', 'γ', 'kN/m³'], ['phi', 'φ', '°']];
  if (mode !== 'atRest') cols.push(['c', 'c', 'kN/m²']);
  // Böschung: h, γ, φ, c (M_E zählt nicht); Fundament: M_E für die Setzung
  if (mode === 'wall' || mode === 'footing') cols.push(['ME', 'M<sub>E</sub>', 'MN/m²']);
  return cols;
}

const LAYER_FIELD_NAME = {
  h: () => L('Schichtdicke h', 'Layer thickness h'), gamma: () => L('Wichte γ', 'Unit weight γ'), phi: () => L('Reibungswinkel φ', 'Friction angle φ'),
  c: () => L('Kohäsion c', 'Cohesion c'), ME: () => L('Steifemodul M_E', 'Constrained modulus M_E'),
};

function renderLayers() {
  const m = state.model;
  const cols = layerColumns();
  const span = cols.length + 2;
  const head = `<tr><th scope="col"><span class="visually-hidden">${esc(L('Schicht', 'Layer'))}</span></th>${cols.map(([, sym, unit]) => `<th scope="col">${sym}<small>${esc(unit)}</small></th>`).join('')}<th scope="col"><span class="visually-hidden">${esc(L('Aktionen', 'Actions'))}</span></th></tr>`;
  const section = (side, title, layers, emptyText) => {
    const rows = layers.map((layer, index) => {
      const nr = index + 1;
      const sideText = state.model.mode === 'slope' || state.model.mode === 'footing' ? '' : side === 'passive' ? L('passiv', 'passive') : L('aktiv', 'active');
      const cells = cols.map(([field, , unit]) => {
        const kind = field === 'c' ? 'numzero' : field === 'ME' ? 'numnull' : 'num';
        const value = layer[field];
        const shown = Number.isFinite(value) && !(field === 'c' && value === 0) ? plain(value) : '';
        return `<td><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-path="layer.${field}" data-id="${layer.id}" data-kind="${kind}" data-unit="${esc(unit)}" value="${esc(shown)}" placeholder="${field === 'c' ? '0' : field === 'ME' ? '–' : ''}" aria-label="${esc(`${LAYER_FIELD_NAME[field]()} (${unit}), ${`${L('Schicht', 'layer')} ${nr} ${sideText}`.trim()}`)}"></td>`;
      }).join('');
      const label = `${L('Schicht', 'Layer')} ${nr} ${sideText}`.trim();
      return `<tr data-layer="${layer.id}"><td class="gb-nr">${swatch(layerColorIndex(m, layer.id))}${nr}</td>${cells}<td class="tools">`
        + `<button type="button" class="icon gb-move" data-action="layer-up" data-id="${layer.id}"${index === 0 ? ' disabled' : ''} title="${esc(L('nach oben', 'Move up'))}" aria-label="${esc(`${label}: ${L('nach oben', 'move up')}`)}">↑</button>`
        + `<button type="button" class="icon gb-move" data-action="layer-down" data-id="${layer.id}"${index === layers.length - 1 ? ' disabled' : ''} title="${esc(L('nach unten', 'Move down'))}" aria-label="${esc(`${label}: ${L('nach unten', 'move down')}`)}">↓</button>`
        + `<button type="button" class="icon" data-action="layer-remove" data-id="${layer.id}" title="${esc(L('Schicht entfernen', 'Remove layer'))}" aria-label="${esc(`${label}: ${L('entfernen', 'remove')}`)}">✕</button></td></tr>`;
    }).join('');
    return `<tr class="gb-side"><td colspan="${span}"><div class="gb-side-row"><strong>${esc(title)}</strong><button type="button" class="small" data-action="layer-add" data-side="${side}">${esc(L('+ Schicht', '+ Layer'))}</button></div></td></tr>`
      + (rows || `<tr><td class="empty" colspan="${span}">${esc(emptyText)}</td></tr>`);
  };
  const slope = m.mode === 'slope';
  const footing = m.mode === 'footing';
  const activeTitle = slope ? L('Ab der Krone nach unten (die unterste reicht unbegrenzt weiter)', 'From the crest downwards (the lowest continues without limit)')
    : footing ? L('Ab Oberkante Gelände nach unten (die unterste reicht unbegrenzt weiter)', 'From ground level downwards (the lowest continues without limit)')
      : L('Aktive Seite (Erdseite, ab Oberkante Gelände)', 'Active side (retained side, from ground level)');
  let body = section('active', activeTitle, activeLayers(m), L('Noch keine Schicht – „+ Schicht“.', 'No layer yet – “+ Layer”.'));
  if (m.mode !== 'atRest' && !slope && !footing) {
    body += section('passive', L('Passive Seite (ab der Sohle)', 'Passive side (from excavation level)'), passiveLayers(m),
      L('Keine eigenen Schichten – siehe „Passivprofil aus Aktivprofil“.', 'No own layers – see “Passive profile from active profile”.'));
  }
  $('layerTable').innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
  if (slope) {
    $('layerHelp').innerHTML = escSub(L('Waagrechte Schichten von der Krone nach unten, γ ist die Gesamtwichte (auch unter Wasser – den Porenwasserdruck rechnet die App getrennt).', 'Horizontal layers from the crest downwards, γ is the total unit weight (also below water – the app treats the pore water pressure separately).'));
    $('layerOptions').innerHTML = '';
    return;
  }
  if (footing) {
    $('layerHelp').innerHTML = escSub(L('Von oben nach unten. Unter dem Grundwasserspiegel rechnet die App mit γ′ = γ − 10. φ = 0 mit c = c_u rechnet undrainiert. M_E braucht nur die Setzung (für jede Schicht bis z_s unter der Sohle).',
      'From top to bottom. Below the groundwater level the app uses γ′ = γ − 10. φ = 0 with c = c_u is calculated undrained. M_E is only needed for the settlement (for every layer down to z_s below the base).'));
    $('layerOptions').innerHTML = '';
    return;
  }
  $('layerHelp').innerHTML = escSub(m.mode === 'wall'
    ? L('Von oben nach unten. Unter dem Grundwasserspiegel rechnet die App mit γ′ = γ − 10. M_E wird nur für die Setzung gebraucht.', 'From top to bottom. Below the groundwater level the app uses γ′ = γ − 10. M_E is only needed for the settlement.')
    : m.mode === 'sheetPile'
      ? L('Von oben nach unten. Die Bemessung der Spundwand verlangt gleichmässigen Boden ohne Kohäsion bis zum Wandfuss.', 'From top to bottom. The sheet pile design requires uniform soil without cohesion down to the wall toe.')
      : L('Von oben nach unten. Unter dem Grundwasserspiegel rechnet die App mit γ′ = γ − 10.', 'From top to bottom. Below the groundwater level the app uses γ′ = γ − 10.'));
  const options = [checkInput('continueLast', L('Unterste Schicht fortsetzen', 'Continue the lowest layer'), L('Die unterste Schicht jeder Seite gilt bis zur Unterkante der Berechnung', 'The lowest layer on each side extends to the lower edge of the calculation'))];
  if (m.mode !== 'atRest') {
    options.push(checkInput('passiveFromActive', L('Passivprofil aus Aktivprofil', 'Passive profile from active profile'), L('Ohne eigene passive Schichten gilt unter der Sohle das Profil der aktiven Seite', 'Without own passive layers the profile of the active side applies below excavation level')));
    options.push(checkInput('minPressure', L('Mindesterddruck (φ = 40°) bei Kohäsion', 'Minimum earth pressure (φ = 40°) with cohesion'), L('Bei Schichten mit Kohäsion zählt mindestens der Erddruck mit φ = 40° ohne Kohäsion', 'For layers with cohesion at least the earth pressure with φ = 40° without cohesion counts')));
  }
  if (m.mode === 'earth' || m.mode === 'wall') {
    options.push(checkInput('betaAllLayers', L('Geländeneigung β auch in tieferen Schichten', 'Ground slope β in deeper layers too'),
      L('An: β geht in K_ah aller aktiven Schichten ein (wie im Skript, Kap. 10). Aus: nur in der obersten Schicht, darunter β = 0 (wie die Desktop-App).',
        'On: β enters K_ah of all active layers (as in the course notes, chapter 10). Off: only in the top layer, below it β = 0 (like the desktop app).')));
  }
  $('layerOptions').innerHTML = options.join('');
}

function renderSheetInputs() {
  const m = state.model;
  const card = $('sheetInputCard');
  card.hidden = m.mode !== 'sheetPile';
  if (card.hidden) return;
  let desc = L('Einfach verankert (Anker auf 0.2 H)', 'One anchor (at 0.2 H)');
  const rows = [formRow('', L('Statisches System', 'Structural system'), checkInput('sheetPile.anchored', L('verankert', 'anchored'), desc), { path: 'sheetPile.anchored' })];
  desc = L('Kopfüberstand über Oberkante Gelände', 'Projection of the wall head above ground level');
  rows.push(formRow('u', desc, numInput('sheetPile.u', 'm', desc, { kind: 'numzero', placeholder: '0' }), { path: 'sheetPile.u' }));
  desc = L('Partialfaktor', 'Partial factor');
  rows.push(formRow('γ<sub>G</sub>', desc, selectInput('sheetPile.gammaG', desc, [['1', '1.00'], ['1.35', '1.35']], { kind: 'selnum' }), { path: 'sheetPile.gammaG' }));
  $('sheetTable').innerHTML = `<tbody>${rows.join('')}</tbody>`;

  coefTableSig = '';
  renderCoefTable();

  desc = L('Bodenart für die Mindestsicherheit', 'Soil type for the minimum safety factor');
  const hyd = [formRow(`F<sub>min</sub>`, desc, selectInput('sheetPile.soil', desc, [['fine', L('feinkörnig (1.78)', 'fine-grained (1.78)')], ['coarse', L('grobkörnig (1.56)', 'coarse-grained (1.56)')], ['custom', L('eigener Wert', 'own value')]]), { path: 'sheetPile.soil' })];
  if (m.sheetPile.soil === 'custom') {
    desc = L('Eigene Mindestsicherheit', 'Own minimum safety factor');
    hyd.push(formRow('', desc, numInput('sheetPile.Fmin', '', desc, { kind: 'numnull', placeholder: 'F_min' }), { path: 'sheetPile.Fmin' }));
  }
  $('hydTable').innerHTML = `<tbody>${hyd.join('')}</tbody>`;

  $('sigmaTable').innerHTML = `<tbody>${STEELS.map((steel) => {
    const text = L(`Zulässige Spannung ${steel}`, `Permissible stress ${steel}`);
    return formRow(steel, text, numInput(`sheetPile.sigma.${steel}`, 'N/mm²', text), { path: `sheetPile.sigma.${steel}` });
  }).join('')}</tbody>`;
  renderCoefNotice();
}

// Beiwerte aus der Tabelle Kap. 8 für das Modell ({ found: true, alpha, beta, delta, deltaPerMille, … }) oder null, wenn
// φ keine Tabellenzeile ist (dann gibt man sie selbst ein) oder der Rechenkern noch fehlt
function sheetTableCoef(model) {
  const sheet = mods.sheet;
  if (!sheet || typeof sheet.tableCoefficients !== 'function' || typeof sheet.coefSituation !== 'function') return null;
  try {
    const table = sheet.tableCoefficients(sheet.coefSituation(model));
    return table && table.found ? table : null;
  } catch {
    return null;
  }
}

// Erfüllt der Boden Kap. 8 nicht (Schichten mit anderem φ oder γ, Kohäsion, Schichten zu kurz), gibt es keine
// Beiwerte – auch eingegebene würden nicht verwendet: dann keine Eingabefelder
function sheetSoilFits(model) {
  const sheet = mods.sheet;
  // ohne gültige Wandhöhe meldet das Feld H den Fehler, nicht der Boden
  if (!sheet || typeof sheet.coefSituation !== 'function' || !(Number.isFinite(model.H) && model.H > 0)) return true;
  try {
    return sheet.coefSituation(model).phi !== null;
  } catch {
    return true;
  }
}

// Beiwerte: aus der Tabelle nur angezeigt, sonst Eingabefelder. Neu gezeichnet nur, wenn sich die Art oder die Werte
// ändern – sonst verlöre ein Feld beim Tippen den Fokus.
let coefTableSig = '';
function renderCoefTable() {
  const m = state.model;
  if (m.mode !== 'sheetPile') return;
  const table = sheetTableCoef(m);
  const anchored = Boolean(m.sheetPile.anchored);
  const fits = sheetSoilFits(m);
  const sig = !fits ? 'none' : table ? `table|${anchored}|${table.alpha}|${table.beta}|${table.deltaPerMille}` : `input|${anchored}`;
  if (sig === coefTableSig) return;
  coefTableSig = sig;
  if (!fits) {
    $('coefTable').innerHTML = '';
    return;
  }
  const coefs = [];
  const shown = (text) => `<output class="gb-coef-value">${text}</output>`;
  let desc = L('Beiwert α für die Länge', 'Coefficient α for the length');
  coefs.push(formRow('α', desc, table ? shown(atLeast(table.alpha, 2)) : numInput('sheetPile.coefAlpha', '', desc, { kind: 'numnull', placeholder: L('eingeben', 'enter') }), { path: 'sheetPile.coefAlpha' }));
  desc = L('Beiwert β für das Moment', 'Coefficient β for the moment');
  coefs.push(formRow('β', desc, table ? shown(atLeast(table.beta, 3)) : numInput('sheetPile.coefBeta', '', desc, { kind: 'numnull', placeholder: L('eingeben', 'enter') }), { path: 'sheetPile.coefBeta' }));
  if (anchored) {
    desc = table ? L('Beiwert δ für die Ankerkraft', 'Coefficient δ for the anchor force') : L('Beiwert δ für die Ankerkraft (0.111 oder 111 ‰)', 'Coefficient δ for the anchor force (0.111 or 111 ‰)');
    coefs.push(formRow('δ', desc, table ? shown(deltaText(table.delta, true)) : numInput('sheetPile.coefDelta', '', desc, { kind: 'numnull', placeholder: L('eingeben', 'enter') }), { path: 'sheetPile.coefDelta' }));
  }
  $('coefTable').innerHTML = `<tbody>${coefs.join('')}</tbody>`;
}

// „aus der Tabelle Kap. 8 für: unverankert, Fall 3, φ = 30°“; liegt φ zwischen den Zeilen, der Hinweis zum Eingeben
// und der Hinweis, wenn die Beiwerte für eine andere Situation eingegeben wurden
function renderCoefNotice() {
  const m = state.model;
  if (m.mode !== 'sheetPile') return;
  renderCoefTable();
  const key = situationKey(m, mods.sheet);
  const c = mods.sheet && typeof mods.sheet.sheetPileCase === 'function'
    ? mods.sheet.sheetPileCase(m.H, Number.isFinite(m.T) ? m.T : 0, m.gws)
    : sheetCaseLocal(m.H, Number.isFinite(m.T) ? m.T : 0, m.gws);
  const table = sheetTableCoef(m);
  if (!sheetSoilFits(m)) {
    setHtml($('coefFor'), esc(L('Keine Beiwerte: Die Tabelle Kap. 8 setzt bis zum Spundwandfuss einen einheitlichen Boden ohne Kohäsion voraus (ein φ, ein γ) – siehe Meldung. Der hydraulische Grundbruch rechnet trotzdem.',
      'No coefficients: the chapter-8 table assumes uniform soil without cohesion (one φ, one γ) down to the toe – see the message. Hydraulic heave is still calculated.')));
    setHtml($('coefNotice'), '');
    return;
  }
  const head = table
    ? L('Aus der Tabelle Kap. 8 für:', 'From the chapter-8 table for:')
    : L('φ ist keine Zeile der Tabelle Kap. 8 (25 bis 40° in Schritten von 2.5°) – Beiwerte selbst eingeben für:', 'φ is not a row of the chapter-8 table (25 to 40° in steps of 2.5°) – enter the coefficients yourself for:');
  setHtml($('coefFor'), `${esc(head)} <strong>${esc(situationLabel(key))}</strong><br>${esc(sheetCaseText(c))}.`);
  const sp = m.sheetPile;
  const any = [sp.coefAlpha, sp.coefBeta, ...(sp.anchored ? [sp.coefDelta] : [])].some((value) => value !== null);
  let html = '';
  if (!table && any && sp.coefFor && sp.coefFor !== key) {
    html = `<p class="is-warn">${esc(L(`Die Beiwerte wurden für „${situationLabel(sp.coefFor)}“ eingegeben. Jetzt gilt „${situationLabel(key)}“ – bitte für diese Situation prüfen oder neu eingeben.`, `The coefficients were entered for “${situationLabel(sp.coefFor)}”. Now “${situationLabel(key)}” applies – please check or re-enter them for this situation.`))}`
      + `<br><button type="button" class="small" data-action="coef-confirm">${esc(L('Beiwerte gelten auch hier', 'Coefficients apply here too'))}</button></p>`;
  }
  setHtml($('coefNotice'), html);
}

// Schalter „Wand gleich dick“ und „Fundament eben“: Oberflächenzustand, nicht im Modell (Datei, Link, .erdinator und
// „unverändert“ kennen nur die neun Masse). Beim Laden einer Aufgabe an, wenn die Werte gleich sind; danach bleiben
// sie an, solange die Werte gleich bleiben (Rückgängig oder Vorschlagswerte mit ungleichen Werten schalten sie aus).
// Dazu die drei Formen „Krone schräg“, „Sohle geneigt“ und „Schubnocke“: an, wenn ihr Mass nicht 0 ist.
const wallLink = { uniform: false, flat: false, crownSlope: false, soleSlope: false, key: false };
let wallEditor = null;
let wallBad = []; // Masse mit Eingabefehler (showIssues), rot in der Zeichnung

function syncWallLinks(reset = false) {
  const wall = state.model && state.model.wall;
  Object.assign(wallLink, reset ? wallLinks(wall) : keepWallLinks(wall, wallLink));
}

// Zeichnung der Mauer mit Raster, Massketten und Griffen (wall-editor.js)
function drawWallEditor() {
  const host = $('wallEditor');
  if (!host || !state.model || state.model.mode !== 'wall') return;
  if (!wallEditor) {
    wallEditor = createWallEditor(host, {
      change: wallEditorChange,
      dragStart: () => {
        // noch nicht gerechnete Eingabe zuerst als eigenen Schritt festhalten; der Zug wird danach ein Schritt
        cancelAnimationFrame(pending);
        wallGesture.begin(modelSnapshot(), historyKey);
        historyKey = null;
      },
      dragEnd: () => {
        update();
        wallGesture.end(modelSnapshot());
        updateHistoryButtons();
      },
      axis: (key) => {
        if (state.model.wall.axis === key) return;
        state.model.wall.axis = key;
        const select = document.querySelector('#wallOptionTable [data-path="wall.axis"]');
        if (select) select.value = key;
        changed();
      },
      hover: (key) => {
        document.querySelectorAll('.inputs tr.gb-hot').forEach((row) => row.classList.remove('gb-hot'));
        // die Wandneigung α hat ihr Feld bei den allgemeinen Angaben
        const row = key ? document.querySelector(`.inputs tr[data-row="${wallPath(key)}"]`) : null;
        if (row) row.classList.add('gb-hot');
      },
    });
  }
  wallEditor.render({ model: state.model, links: wallLink, bad: wallBad });
}

// Änderung aus der Zeichnung: Ziehen (live, gedrosselt gerechnet), Pfeiltasten (wie Tippen im Feld: ein Schritt je
// Folge), Feld in der Zeichnung (eigener Schritt)
function wallEditorChange(key, value, { live = false, source = '' } = {}) {
  if (key === 'alpha') {
    state.model.alpha = value;
    if (!state.touched.includes('alpha')) state.touched.push('alpha');
  }
  for (const k of applyWallValue(state.model.wall, key, value, wallLink)) {
    const input = document.querySelector(`.inputs [data-path="${wallPath(k)}"]`);
    if (input) input.value = Number.isFinite(value) ? plain(value) : '';
  }
  if (live || source === 'key') {
    if (!live) historyKey = `${wallPath(key)}:`;
    drawWallEditor();
    scheduleUpdate();
    return;
  }
  changed();
}

function setWallLink(name, on) {
  if (!(name in wallLink)) return;
  wallLink[name] = !!on;
  // Form ein: übliche Startwerte; aus: Masse 0 (die bisherige Form)
  const changedModel = WALL_SHAPES[name] ? setWallShape(state.model.wall, name, !!on) : on && equalizeWall(state.model.wall, name);
  renderWallInputs();
  if (changedModel) changed();
  const again = document.querySelector(`#wallTable input[data-wall-link="${name}"]`);
  if (again) again.focus();
}

function renderWallInputs() {
  const m = state.model;
  const card = $('wallInputCard');
  card.hidden = m.mode !== 'wall';
  if (card.hidden) return;
  syncWallLinks();
  $('wallTable').innerHTML = wallFieldGroups(wallLink).map((group) => `<tbody data-group="${group.id}">`
    + `<tr class="gb-wall-group"><th colspan="3" scope="rowgroup"><span class="gb-wall-group-row"><span>${esc(group.title)}</span>`
    + `<span class="gb-wall-switches">${group.switches.map((item) => `<label class="check"${item.tip ? ` title="${esc(item.tip)}"` : ''}><input type="checkbox" data-wall-link="${item.name}"${wallLink[item.name] ? ' checked' : ''}> <span>${esc(item.text)}</span></label>`).join('')}</span></span></th></tr>`
    // α hat sein Feld bei den allgemeinen Angaben; in der Zeichnung hat es einen Griff (wallHandleKeys)
    + group.keys.map((key) => {
      const text = wallDimName(key, wallLink);
      const signed = key === 'crownDrop';
      return formRow(wallDimSymbolHtml(key, wallLink), text, numInput(wallPath(key), wallUnit(key), text, signed ? { signed: true } : {}), { path: wallPath(key) });
    }).join('')
    + '</tbody>').join('');
  drawWallEditor();
  const rows = [];
  let desc = L('Kippachse (Punkte auf der Sohle)', 'Axis of overturning (dots on the base)');
  rows.push(formRow('', desc, selectInput('wall.axis', desc, ['toeL', 'wallL', 'wallR', 'heelR'].map((key) => [key, wallAxisName(key)])),
    { path: 'wall.axis', tip: `${wallAxisName('heelR')}: ${wallAxisNote()}` }));
  // Ebene des Erddrucks (retaining-wall.js wallPressurePlane). Kein Haken „Geländekeil“ mehr: Mit der Ebene durch das
  // Fersenende zählt der Boden bis zur Ebene mit dem wirklichen Gelände, mit dem Wandrücken nur bis OK Gelände an der
  // Wand (wall.terrainWedge bleibt nur für die Rundreise mit der Desktop-Datei im Modell)
  desc = L('Erddruck auf', 'Earth pressure on');
  rows.push(formRow('', desc, selectInput('wall.pressureOn', desc, [
    ['heel', L('Ebene durch das Fersenende (Kap. 10)', 'plane through the heel end (chapter 10)')],
    ['back', L('Wandrücken (wie Fachabschluss)', 'back of the wall (as in the final exam)')],
  ]), {
    path: 'wall.pressureOn',
    tip: L('Ebene durch das Fersenende: Erddruck auf die lotrechte Ebene durch das Fersenende bis zum Gelände, die Erde bis dorthin zählt als Gewicht. Wandrücken: Erddruck auf den Wandrücken von OK Gelände an der Wand bis zur Sohle, ohne den Erdkeil über der Ferse.',
      'Plane through the heel end: earth pressure on the vertical plane through the heel end up to the ground surface, the soil up to it counts as weight. Back of the wall: earth pressure on the back of the wall from ground level at the wall down to the base, without the soil wedge above the heel.'),
  }));
  rows.push(formRow('', L('Gleiten', 'Sliding'), checkInput('wall.slidingCohesion', L('Kohäsion in der Sohle beim Gleiten ansetzen', 'Use cohesion in the base for sliding'),
    L('An: Gleitwiderstand R_d mit dem Anteil c/γ_c·b – nur auf der gedrückten Breite (klafft die Fuge, b_c = 3·(b/2 − e)). Aus: Widerstand nur aus der Reibung.', 'On: sliding resistance R_d with the share c/γ_c·b – only on the compressed width (if the joint gapes, b_c = 3·(b/2 − e)). Off: resistance from friction only.')), { path: 'wall.slidingCohesion' }));
  desc = L('Setzung: Einflusstiefe (leer = keine Setzung)', 'Settlement: depth of influence (empty = no settlement)');
  rows.push(formRow(`t<sub>s</sub>`, desc, numInput('wall.influenceDepth', 'm', desc, { kind: 'numnull', placeholder: '–' }), { path: 'wall.influenceDepth' }));
  desc = L('Setzung: Setzungsbeiwert aus deiner Unterlage, dimensionslos (Tabellenwerte in ‰ durch 1000 teilen: 500 ‰ = 0.5)',
    'Settlement: settlement coefficient from your course notes, dimensionless (divide table values in ‰ by 1000: 500 ‰ = 0.5)');
  rows.push(formRow('J<sub>s</sub>', desc, numInput('wall.Js', '–', desc, { kind: 'numnull', placeholder: '–' }), { path: 'wall.Js' }));
  $('wallOptionTable').innerHTML = `<tbody>${rows.join('')}</tbody>`;
  const factors = [
    ['gammaStab', `γ<sub>${esc(L('stabil', 'stab'))}</sub>`, L('Haltende Einwirkungen', 'Stabilising actions')],
    ['gammaPhi', 'γ<sub>φ</sub>', L('Reibung (tan φ)', 'Friction (tan φ)')],
    ['gammaE', 'γ<sub>E</sub>', L('Erddruck (treibend)', 'Earth pressure (destabilising)')],
    ['gammaC', 'γ<sub>c</sub>', L('Kohäsion', 'Cohesion')],
  ];
  $('wallFactorTable').innerHTML = `<tbody>${factors.map(([key, sym, text]) => formRow(sym, text, numInput(`wall.${key}`, '', text), { path: `wall.${key}` })).join('')}</tbody>`;
}

function renderModeSwitch() {
  $('modeSwitch').querySelectorAll('button[data-mode]').forEach((button) => {
    const on = button.dataset.mode === state.model.mode;
    button.classList.toggle('on', on);
    button.setAttribute('aria-checked', String(on));
    button.tabIndex = on ? 0 : -1;
  });
}

function renderInputs() {
  $('titleInput').value = state.model.title || '';
  renderModeSwitch();
  renderGeneral();
  renderPassive();
  renderLayers();
  renderSheetInputs();
  renderWallInputs();
  $('decimalsSelect').value = String(state.model.view.decimals);
  $('pressureSelect').value = state.model.view.pressure;
  renderStyleMenu();
  $('exampleSelect').value = state.exampleId || '';
}

// Menü „Stil“ in der Kopfzeile der Skizze: gewählter Stil markiert (Radioknöpfe)
function renderStyleMenu() {
  const style = figureStyle();
  $('styleMenu').querySelectorAll('input[name="figureStyle"]').forEach((input) => { input.checked = input.value === style; });
}

// Tabelle neu aufbauen und den Fokus auf demselben Feld lassen
function rerender(fn) {
  const active = document.activeElement;
  const path = active && active.dataset ? active.dataset.path : '';
  const id = active && active.dataset ? active.dataset.id : '';
  fn();
  if (!path) return;
  const next = document.querySelector(`.inputs [data-path="${path}"]${id ? `[data-id="${id}"]` : ''}`);
  if (next && next !== document.activeElement) next.focus();
}

// Feld → Modell
function applyField(target) {
  const { kind, path } = target.dataset;
  if (!path) return false;
  // Koten der Böschung: schreiben H, BUK, z bzw. gws (applySlopeLevel; leer = kein GWS, sonst „Keine Zahl“)
  if (LEVEL_KINDS[kind]) {
    const n = readNumber(target.value, 'm').value;
    const index = Number((path.match(/^slope\.berms\.(\d+)\./) || [])[1] || 0);
    const anchors = { toe: slopeToeAnchor, gws: slopeGwsAnchor };
    typeSlopeLevel(state.model, LEVEL_KINDS[kind], n === null ? (kind === 'lvgws' ? null : NaN) : n, anchors, index);
    slopeToeAnchor = anchors.toe;
    slopeGwsAnchor = anchors.gws;
    historyKey = `${path}:`;
    return true;
  }
  let value;
  if (kind === 'check') value = target.checked;
  else if (kind === 'sel') value = target.value;
  else if (kind === 'selnum') value = Number(target.value);
  else if (kind === 'ratio') value = slopeAngleOf(parseNumber(target.value) ?? NaN);
  else if (kind === 'rationull') {
    const n = parseNumber(target.value);
    value = n === null ? null : slopeAngleOf(n);
  } else if (kind === 'partlen' || kind === 'partlennull') {
    // waagrechte Länge eines Böschungsteils → seine Neigung (Höhe aus H und den Bermen); leer = wie β (nur über Bermen)
    // „3.75 m“ gilt wie in den übrigen Längenfeldern (Prüfrunde 10.12.2026)
    const l = readNumber(target.value, 'm').value;
    value = l === null && kind === 'partlennull' ? null : slopeAngleOfLength(l ?? NaN, slopePartHeight(state.model, Number(target.dataset.part)));
  } else if (kind === 'bermcount') value = resizeBerms(getPath(state.model, path), Number(target.value), state.model.H);
  else if (kind === 'owncircle') value = target.checked ? ownCirclePrefill(state.last && state.last.slope, state.model) : null;
  else {
    // mit der Einheit des Felds: „5 m“ gilt, „240 cm“ in einem m-Feld wird 2.4 (Prüfrunde 10.12.2026: vorher „Keine Zahl“)
    const n = target.dataset.unit ? readNumber(target.value, target.dataset.unit).value : parseNumber(target.value);
    value = n === null ? (kind === 'numnull' ? null : kind === 'numzero' ? 0 : NaN) : n;
  }
  const model = state.model;
  if (path.startsWith('layer.')) {
    const layer = model.layers.find((item) => String(item.id) === target.dataset.id);
    if (!layer) return false;
    layer[path.slice(6)] = value;
  } else {
    setPath(model, path, value);
    // „Wand gleich dick“ / „Fundament eben“: das eine Feld setzt die ausgeblendeten Masse mit
    if (path.startsWith('wall.')) applyWallValue(model.wall, path.slice(5), value, wallLink);
  }
  if (MODE_FIELDS.includes(path) && !state.touched.includes(path)) state.touched.push(path);
  // Beiwerte gelten für die Situation, in der sie eingegeben wurden
  if (/^sheetPile\.coef(Alpha|Beta|Delta)$/.test(path)) model.sheetPile.coefFor = situationKey(model, mods.sheet);
  historyKey = `${path}:${target.dataset.id || ''}`;
  return true;
}

// ---------- Rechnen und Anzeigen

let pending = 0;
function scheduleUpdate() {
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(update);
}

const colorOf = (id) => layerColorIndex(state.model, id);
const available = () => ({ earth: !!mods.earth, sheet: !!mods.sheet, wall: !!mods.wall, slope: !!mods.slope, footing: !!mods.footing });

function update() {
  cancelAnimationFrame(pending);
  const model = state.model;
  state.last = compute(model, mods);
  // Karten je Modus
  const ownCard = model.mode === 'slope' || model.mode === 'footing'; // ohne Erddruck
  for (const [id, show] of [['epCard', !ownCard], ['sheetCard', model.mode === 'sheetPile'], ['wallCard', model.mode === 'wall'], ['slopeCard', model.mode === 'slope'], ['footingCard', model.mode === 'footing']]) {
    $(id).hidden = !show;
    const jump = document.querySelector(`.jump-bar [data-jump="#${id}"]`);
    if (jump) jump.hidden = !show;
  }
  // Hilfe zu „Eigene Lösung prüfen“: bei der Böschung keine Kräfte, sondern F und θ; beim Fundament σ_f, R, s
  const checkHelp = document.querySelector('[data-l10n="selfCheckHelp"], [data-l10n="selfCheckHelpSlope"], [data-l10n="selfCheckHelpFooting"]');
  if (checkHelp) {
    const key = model.mode === 'slope' ? 'selfCheckHelpSlope' : model.mode === 'footing' ? 'selfCheckHelpFooting' : 'selfCheckHelp';
    if (checkHelp.dataset.l10n !== key) {
      checkHelp.dataset.l10n = key;
      checkHelp.textContent = L(...UI_TEXTS[key]);
    }
  }
  // Beschreibung der Skizze für Bildschirmleser je Modus (Prüfrunde 10.12.2026: Böschung und Fundament nannten eine Wand)
  const figureBox = $('figure');
  if (figureBox) {
    const figKey = model.mode === 'slope' ? 'figureAriaSlope' : model.mode === 'footing' ? 'figureAriaFooting' : 'figureAria';
    if (figureBox.dataset.l10nAria !== figKey) {
      figureBox.dataset.l10nAria = figKey;
      figureBox.setAttribute('aria-label', L(...UI_TEXTS[figKey]));
    }
  }
  renderResultHead();
  syncSlopeFields();
  syncFootingFactorSummary();
  drawFigure();
  renderResults();
  showIssues();
  drawWallEditor();
  setHtml($('modeNotice'), modeNoticeHtml(model, state.modeInfo));
  renderCoefNotice();
  const wallT = $('wallT');
  if (wallT) {
    const t = wallEmbedment();
    wallT.textContent = Number.isFinite(t) ? `${fx(t, 2)} m` : L('folgt aus der Rechnung', 'follows from the calculation');
  }
  scheduleSolution();
  updateSelfCheck();
  storeModel();
  // Ziehen in der Zeichnung der Stützmauer: der ganze Zug wird ein Schritt (wallGesture), nicht jeder Zwischenstand
  if (!wallGesture.open) recordHistory();
  // „Zuletzt“ zeigt die gerade offene Aufgabe nicht: neu aufbauen, wenn sich der Inhalt geändert hat
  const openKey = contentKey(model);
  if (openKey !== recentOpenKey) {
    recentOpenKey = openKey;
    renderRecent();
  }
}
let recentOpenKey = null;

// Einbindetiefe der Stützmauer aus dem Ergebnis (Geometrie der Mauer bzw. der damit gerechnete Erddruck)
function wallEmbedment() {
  const last = state.last || {};
  const g = last.wall && last.wall.geometry;
  if (g && Number.isFinite(g.T)) return g.T;
  if (last.wall && last.ep && Number.isFinite(last.ep.T)) return last.ep.T;
  return NaN;
}

// Beispiel, solange der Inhalt unverändert ist (Titel und Darstellung zählen nicht); sonst eine eigene Aufgabe
const taskKey = (model) => modelKey({ ...model, title: '', view: null });
const exampleKeys = new Map();
export function intactExample(model, exampleId) {
  const example = exampleById(exampleId);
  if (!example || !model) return null;
  if (!exampleKeys.has(example.id)) exampleKeys.set(example.id, taskKey(sanitizeModel(clone(example.model))));
  return exampleKeys.get(example.id) === taskKey(model) ? example : null;
}

// Ergebniszeile für Bildschirmleser: eigene, versteckte Live-Region (role="status"), entprellt – beim Tippen wird
// nicht jeder Zwischenstand vorgelesen, sondern der Stand nach einer kurzen Pause
export const RESULT_LIVE_DELAY = 1200;
let resultLiveTimer = 0;
function announceResult(text) {
  let live = $('resultLive');
  if (!live) {
    live = document.createElement('p');
    live.id = 'resultLive';
    live.className = 'visually-hidden';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');
    $('taskTitle').after(live);
  }
  clearTimeout(resultLiveTimer);
  resultLiveTimer = setTimeout(() => {
    if (live.textContent !== text) live.textContent = text;
  }, RESULT_LIVE_DELAY);
}

const plainText = (html) => String(html).replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

function renderResultHead() {
  const model = state.model;
  const example = intactExample(model, state.exampleId);
  const title = (model.title || '').trim();
  const sub = [modeName(model.mode), example ? L('Beispiel', 'Example') : '', countsText(model)].filter(Boolean).join(' · ');
  let st = statusOf(model, state.last, available());
  if (isCovered() && (st.level === 'ok' || st.level === 'warn')) st = { level: 'hint', html: esc(L('Ergebnis verdeckt, solange „Eigene Lösung prüfen“ offen ist.', 'Result hidden while “Check your own solution” is open.')) };
  const mark = st.level === 'ok' ? '✓ ' : st.level === 'warn' ? '! ' : st.level === 'hint' ? '→ ' : '✕ ';
  setHtml($('taskTitle'), `<strong title="${esc(title)}">${esc(title || L('Eigene Aufgabe', 'Your task'))}</strong><span>${esc(sub)}</span>`
    + `<span class="gb-status is-${st.level}">${mark}${st.html}</span>`);
  const lead = st.level === 'bad' ? L('Fehler: ', 'Error: ') : st.level === 'warn' ? L('Mit Hinweisen: ', 'With notes: ') : '';
  announceResult(`${lead}${plainText(st.html)}`);
  const exampleValue = example ? example.id : '';
  if ($('exampleSelect').value !== exampleValue) $('exampleSelect').value = exampleValue;
  const { errors, warnings } = resultMessages(state.last, { decimals: model.view.decimals });
  setHtml($('summary'), errors.map((text) => `<div class="sol-error">${escSub(text)}</div>`).join(''));
  setHtml($('messages'), warnings.length ? `<ul class="messages">${warnings.map((text) => `<li class="warn">${escSub(text)}</li>`).join('')}</ul>` : '');
}

// „Bild speichern“: immer in der festen Breite von shared/export-image.js (EXPORT_WIDTH, 860 wie in allen Apps), auch
// am Handy und im Breitbild
export { EXPORT_WIDTH };
let exportWidth = 0;

function figureWidth() {
  if (printing) return PRINT_WIDTH;
  if (exportWidth) return exportWidth;
  const box = $('figure');
  // vergrössert: Breite des Rahmens samt Rollbalken – der Rollbalken soll keine schmalere Skizze auslösen
  return Math.max(280, Math.round((box.classList.contains('gb-zoomed') ? box.offsetWidth : box.clientWidth) || 700));
}

// Zeichenstil der Skizze (view.style von drawFigure) aus dem Menü „Stil“: gilt für Bildschirm, Druck und Bild-Export
export const figureStyle = (model = state.model) => styleOf(model);

// Schrift der Skizze im gespeicherten Bild: die Schrift des Stils (figure.js FIGURE_STYLE_DEFS[style].font, Serifen bei
// „Lehrbuch“ und „Sepia“), sonst eine serifenlose, die auch Word kennt. defs: zum Prüfen ohne geladenes Modul
export function imageFont(style, defs = mods.figure && mods.figure.FIGURE_STYLE_DEFS) {
  const font = defs && SKETCH_STYLES.includes(style) && defs[style] ? defs[style].font : '';
  return typeof font === 'string' && font ? font : "'Segoe UI', Arial, Helvetica, sans-serif";
}

// Böschungsskizze: Ergebnisse über die Legende ein- und ausblenden (js/slope-figure.js SLOPE_TOGGLES: 'arc', 'free',
// 'wedge', 'own'). Nur Ansicht und nur im Speicher der Seite – nicht im Modell, nicht in Link oder Datei, nicht im
// Rückgängig. Der Zustand bleibt beim Neuzeichnen (Eingabe, Breite, Sprache, Stil) stehen; fehlt eine Zeile nach einer
// Änderung, gilt beim Wiederkommen der gemerkte Zustand. Nach dem Neuladen ist alles eingeblendet. Druck und „Bild
// speichern“ zeichnen neu (drawFigure) und zeigen den Zustand ohne die Steuerung (view.toggles aus).
const slopeHidden = new Set();
export const slopeHiddenList = () => [...slopeHidden];
export function toggleSlopeLayer(key) {
  if (typeof key !== 'string' || !key) return false;
  if (slopeHidden.has(key)) slopeHidden.delete(key);
  else slopeHidden.add(key);
  return !slopeHidden.has(key);
}

// ---------- Grösse der Skizze (Wunsch vom 10.12.2026)
// Die Skizzen zeichnen so breit wie ihr Feld, ihre Höhe hatte aber feste Grenzen (Erddruck 500 px, Böschung 520 bzw.
// 700 px, Fundament 760 px): Auf einem breiten Bildschirm ging die Skizze darum nur in die Breite. Jetzt bekommen sie die
// freie Fensterhöhe (view.height, ohne Kopfzeile und den Rest der Karte) und dürfen bis dahin wachsen. Wächst die
// Zeichnung über die alte Höhe hinaus, zeichnet die App sie etwas schmaler und vergrössert das Bild als Ganzes: So wächst
// auch die Schrift mit, um 30 % des Zuwachses und höchstens 1.3-fach. Druck, Bild speichern und schmale Felder
// (Breite × 0.58 unter 500 px) bleiben wie bisher.
const FIGURE_BASE_HEIGHT = 500;
const FIGURE_TEXT_GROWTH = 0.3;
const FIGURE_TEXT_MAX = 1.3;
// Grundhöhe je Aufgabe: darunter zeichnet die Skizze ohne view.height (figure.js 500, slope-figure.js 520,
// footing-figure.js 760)
const FIGURE_ROOM_FLOOR = { slope: 520, footing: 760 };
// … und darüber höchstens so hoch wie Breite × Faktor (figure.js und slope-figure.js 0.58, footing-figure.js 0.8)
const FIGURE_ROOM_CAP = { footing: 0.8 };

// Vergrösserung k und Zeichenbreite aus Feldbreite und freier Höhe (in CSS-Pixeln); room: Höhe für die Zeichnung
// in ihren eigenen Einheiten (0 = keine, die Skizze rechnet wie bisher)
export function figureFitFor(width, free) {
  const grow = Math.min(free, width * 0.58) / FIGURE_BASE_HEIGHT;
  if (!(grow > 1)) return { width, draw: width, room: 0, k: 1 };
  const k = Math.min(FIGURE_TEXT_MAX, 1 + FIGURE_TEXT_GROWTH * (grow - 1));
  return { width, draw: Math.round(width / k), room: Math.floor(free / k), k };
}

// freie Höhe für das Bild der Skizze: Fenster ohne Kopfzeile, Abstände und den Rest der Karte (Kopf, Hinweise)
function figureFree() {
  const box = $('figure');
  const card = box.closest('.card');
  if (!card) return 0;
  const style = getComputedStyle(box);
  // Innenabstand und Rand, ohne Bildlaufleiste: Die vergrösserte Skizze (Zoom) soll kein Neuzeichnen auslösen
  const pad = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce((sum, key) => sum + (parseFloat(style[key]) || 0), 0);
  const rest = card.offsetHeight - box.offsetHeight + pad;
  const topbar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 62;
  return Math.max(0, Math.floor(window.innerHeight / pageZoom() - (topbar + 12) - 12 - rest));
}

function figureFit() {
  const width = figureWidth();
  if (printing || exportWidth) return { width, draw: width, room: 0, k: 1 };
  return figureFitFor(width, figureFree());
}

let shownFigureWidth = 0;
let shownFigureFree = 0;
function drawFigure() {
  const box = $('figure');
  // vergrösserte Skizze: Mitte des Ausschnitts merken, sie bleibt nach dem Neuzeichnen stehen
  if (box.classList.contains('gb-zoomed')) rememberZoomCenter();
  const fit = figureFit();
  shownFigureWidth = fit.width;
  shownFigureFree = printing || exportWidth ? 0 : figureFree();
  let room = fit.room;
  let svg = drawFigureSvg(fit.draw, room);
  // zu hoch geraten (Masse, Legende und Fusszeile brauchen je nach Aufgabe festen Platz dazu): um den Überstand
  // weniger Höhe vorgeben und noch einmal zeichnen, bis zu dreimal (Prüfrunde 5: mit zwei Runden blieben bis 5 % zu
  // viel; über Breite × Faktor wächst die Skizze nicht, abgezogen wird darum von dort). Unter ihrer Grundhöhe (Erddruck 500, Böschung 520, Fundament 760 px) beachten die Skizzen view.height nicht:
  // dort nicht umsonst neu zeichnen.
  const floor = FIGURE_ROOM_FLOOR[state.model.mode] || FIGURE_BASE_HEIGHT;
  const cap = Math.floor(fit.draw * (FIGURE_ROOM_CAP[state.model.mode] || 0.58));
  for (let i = 0; i < 3 && room > floor && svg; i++) {
    const height = Number((svg.match(/^<svg[^>]*?\sheight="([\d.]+)"/) || [])[1]);
    if (!(height > fit.room + 2)) break;
    room = Math.max(floor, Math.floor(Math.min(room, cap) - (height - fit.room)));
    svg = drawFigureSvg(fit.draw, room);
  }
  // das Bild darf so hoch werden wie der freie Platz (sonst gälte nur max(62vh, 420px))
  if (fit.room > 0) box.style.setProperty('--gb-figure-room', `${Math.floor(fit.room * fit.k)}px`);
  else box.style.removeProperty('--gb-figure-room');
  showFigureSvg(svg);
}

// SVG der Skizze für die aktuelle Aufgabe ('' = keine, dann die vorläufige Skizze)
function drawFigureSvg(width, room) {
  const model = state.model;
  const last = state.last || {};
  let svg = '';
  // ungültige Masse (z. B. b_R = 1e9 cm): nicht zeichnen, nur die vorläufige Skizze
  const view = { width, height: room || undefined, decimals: model.view.decimals, print: printing, cover: isCovered(), lang: lang(), colorOf, style: figureStyle(model) };
  if (model.mode === 'slope') {
    if (mods.slopeFigure && !last.blocked) {
      try {
        const drawn = mods.slopeFigure.drawSlopeFigure(model, last.slope, { ...view, hidden: [...slopeHidden], toggles: !printing && !exportWidth });
        svg = drawn && typeof drawn.svg === 'string' ? drawn.svg : '';
      } catch (error) {
        console.error('Grundbauer: Skizze der Böschung fehlgeschlagen', error);
      }
    }
  } else if (model.mode === 'footing') {
    // footing-figure.js zeichnet erst mit einem Ergebnis (ft.dims); sonst bleibt svg leer → vorläufige Skizze
    if (mods.footingFigure && !last.blocked && last.footing) {
      try {
        const drawn = mods.footingFigure.drawFootingFigure(model, last.footing, view);
        svg = drawn && typeof drawn.svg === 'string' ? drawn.svg : '';
      } catch (error) {
        console.error('Grundbauer: Skizze des Fundaments fehlgeschlagen', error);
      }
    }
  } else if (mods.figure && !last.blocked) {
    try {
      const drawn = mods.figure.drawFigure(model, last.ep, { sheetPile: last.sheet, wall: last.wall }, { ...view, pressure: model.view.pressure });
      svg = drawn && typeof drawn.svg === 'string' ? drawn.svg : '';
    } catch (error) {
      console.error('Grundbauer: Skizze fehlgeschlagen', error);
    }
  }
  return svg;
}

function showFigureSvg(drawnSvg) {
  const model = state.model;
  const last = state.last || {};
  const box = $('figure');
  let svg = drawnSvg;
  const fallback = !svg;
  if (fallback) svg = fallbackFigure(model, { T: model.mode === 'wall' ? wallEmbedment() : null, style: figureStyle(model) });
  setHtml(box, svg);
  // mit Knöpfen in der Legende ist die Skizze eine Gruppe (Kinder von role="img" sind für Bildschirmleser nur Bild)
  box.setAttribute('role', box.querySelector('[data-sl-toggle]') ? 'group' : 'img');
  $('figureNote').textContent = !fallback ? '' : last.blocked
    ? L('Vorläufige Skizze: Die ganze Skizze erscheint, sobald die rot markierten Felder gültig sind.', 'Preliminary sketch: the full sketch appears as soon as the fields marked red are valid.')
    : model.mode === 'slope'
      ? L('Vorläufige Skizze: Böschung, Schichten, Wasser und Auflast. Gleitfläche und Masse folgen.', 'Preliminary sketch: slope, layers, water and surcharge. Slip surface and dimensions will follow.')
      : model.mode === 'footing'
        ? L('Vorläufige Skizze: Fundament, Schichten, Wasser und Auflast. Sohldruck und Bruchkörper folgen, sobald das Fundament berechnet ist.', 'Preliminary sketch: footing, layers, water and surcharge. Bearing pressure and failure mechanism follow as soon as the footing is calculated.')
        : L('Vorläufige Skizze: Schichten, Wand, Grundwasser und Auflast. Druckflächen und Masse folgen.', 'Preliminary sketch: layers, wall, groundwater and surcharge. Pressure areas and dimensions will follow.');
  layoutFigureZoom();
}

// ---------- Zoom der Skizze
// Nur am Bildschirm: nicht im Modell (Datei, Link, „unverändertes Beispiel“), nicht im Druck und nicht im Bild. Das SVG
// behält seine viewBox und wird als Ganzes samt Schrift grösser (Breite × Zoom); #figure wird dabei zum Rahmen mit
// Bildlauf. Der Rahmen ist mindestens so hoch wie die eingepasste Skizze und wächst nach unten, solange die ganze Karte
// noch ins Fenster passt (zoomFrameHeight) – sonst stünde unter der Karte leerer Platz und im Rahmen ein Bildlauf in
// der Höhe. 100 % = auf die Kartenbreite eingepasst wie ohne Zoom. Der Zoom bleibt
// beim Neuzeichnen (Eingabe, Beispiel, Sprache, Breite) stehen, ebenso die Mitte des Ausschnitts.
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;
export const ZOOM_STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4]; // Stufen der Knöpfe − und +
export const clampZoom = (z) => (Number.isFinite(z) ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)) : ZOOM_MIN);

// nächste Stufe der Knöpfe (dir > 0: grösser); zwischen zwei Stufen (Mausrad) geht es zur nächsten
export function stepZoom(z, dir) {
  const now = clampZoom(z);
  if (dir > 0) return ZOOM_STEPS.find((step) => step > now + 1e-6) ?? ZOOM_MAX;
  return [...ZOOM_STEPS].reverse().find((step) => step < now - 1e-6) ?? ZOOM_MIN;
}

// Strg + Mausrad (auch Zwei-Finger-Zoom am Touchpad) stufenlos: eine Raste (100 px) ≈ × 1.22; deltaMode 1 = Zeilen,
// 2 = Seiten
export function wheelZoom(z, deltaY, deltaMode = 0) {
  const px = (Number.isFinite(deltaY) ? deltaY : 0) * (deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1);
  return clampZoom(clampZoom(z) * Math.exp(-Math.max(-240, Math.min(240, px)) * 0.002));
}

export const zoomText = (z) => `${Math.round(clampZoom(z) * 100)} %`;

// Höhe des Rahmens (CSS-Pixel): fit = eingepasste Höhe, need = vergrösserte Skizze samt Rand und Bildlaufleiste,
// card = Höhe der Karte mit eingepasster Skizze, viewport = Fensterhöhe, topbar = Kopfleiste. Wie beim Stehenbleiben
// im Breitbild (stickyTop) je 12 px Abstand oben und unten. Nie kleiner als eingepasst, nie höher als nötig.
export function zoomFrameHeight({ fit, need, card, viewport, topbar }) {
  const ok = (v) => Number.isFinite(v) && v > 0;
  if (!ok(fit)) return fit;
  const room = ok(viewport) && Number.isFinite(card) ? Math.max(0, viewport - (topbar + 12) - 12 - card) : 0;
  return Math.max(fit, Math.min(need > 0 ? need : fit, fit + room)); // need = Infinity: so hoch wie Platz da ist
}

let figureZoom = ZOOM_MIN;
let zoomCenter = null; // { u, v }: Mitte des Ausschnitts relativ zum Bild (0 … 1)
// Drucklayout: beim Drucken (beforeprint) oder solange die Druck-CSS gilt; dort ist der Rahmen aufgehoben (Bildlauf 0)
const printLayout = () => printing || (typeof window.matchMedia === 'function' && window.matchMedia('print').matches);
const zoomActive = () => figureZoom > ZOOM_MIN + 1e-6 && !exportWidth && !printLayout();

// Lage des gezeichneten Bildes im Rahmen #figure (CSS-Pixel ohne die Schriftgrösse der Seite, die als CSS zoom wirkt):
// Grösse w × h und linke obere Ecke im Inhalt des Rahmens (mit Bildlauf). Die viewBox liegt mittig im SVG-Element.
function zoomGeometry(box, svg) {
  const outer = box.getBoundingClientRect();
  const f = box.offsetWidth ? outer.width / box.offsetWidth : 1;
  const rect = svg.getBoundingClientRect();
  const rw = rect.width / f;
  const rh = rect.height / f;
  const vb = svg.viewBox && svg.viewBox.baseVal;
  const vw = vb && vb.width > 0 ? vb.width : rw;
  const vh = vb && vb.height > 0 ? vb.height : rh;
  const fit = Math.min(rw / vw, rh / vh);
  const w = vw * fit;
  const h = vh * fit;
  return {
    f, w, h, rh,
    left: (rect.left - outer.left) / f - box.clientLeft + box.scrollLeft + (rw - w) / 2,
    top: (rect.top - outer.top) / f - box.clientTop + box.scrollTop + (rh - h) / 2,
  };
}

// Punkt (x, y) im sichtbaren Rahmen → Bildpunkt relativ zum Bild (0 … 1)
function zoomPoint(box, svg, x, y) {
  const g = zoomGeometry(box, svg);
  return { u: g.w > 0 ? (box.scrollLeft + x - g.left) / g.w : 0.5, v: g.h > 0 ? (box.scrollTop + y - g.top) / g.h : 0.5, x, y };
}

function rememberZoomCenter() {
  const box = $('figure');
  const svg = box.querySelector('svg');
  if (!svg || !box.classList.contains('gb-zoomed') || printLayout()) return;
  const point = zoomPoint(box, svg, box.clientWidth / 2, box.clientHeight / 2);
  zoomCenter = { u: point.u, v: point.v };
}

// Skizze im Rahmen anordnen. keep: { u, v, x, y } – dieser Bildpunkt steht danach an der Stelle (x, y) des Rahmens;
// ohne keep bleibt die gemerkte Mitte in der Mitte. Bei 100 %, im Druck und beim Bild: die Skizze wie ohne Zoom.
function layoutFigureZoom(keep = null) {
  const box = $('figure');
  const svg = box.querySelector('svg');
  // eingepasste Grösse messen: ohne Rahmen und ohne eigene Grössenangaben des SVG
  if (box.classList.contains('gb-zoomed')) {
    box.classList.remove('gb-zoomed', 'gb-panning');
    box.style.removeProperty('height');
    if (box.getAttribute('tabindex') === '0') box.setAttribute('tabindex', '-1');
    if (svg) for (const prop of ['width', 'height', 'max-width', 'max-height']) svg.style.removeProperty(prop);
  }
  renderZoomUi();
  if (!svg || !zoomActive()) return;
  const fit = zoomGeometry(box, svg);
  if (!(fit.w > 0) || !(fit.h > 0) || !(fit.rh > 0)) return;
  // Kartenhöhe mit eingepasster Skizze (Rahmen so hoch wie das Bild), Fenster in denselben CSS-Pixeln (Schrift-Zoom)
  const card = box.closest('.card');
  const cardHeight = card ? card.offsetHeight - box.offsetHeight + fit.rh : NaN;
  const topbar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 62;
  const viewport = window.innerHeight / (fit.f || 1);
  const most = zoomFrameHeight({ fit: fit.rh, need: Infinity, card: cardHeight, viewport, topbar });
  box.classList.add('gb-zoomed');
  box.setAttribute('tabindex', '0');
  box.style.height = `${most}px`;
  svg.style.width = `${fit.w * figureZoom}px`;
  svg.style.height = `${fit.h * figureZoom}px`;
  svg.style.maxWidth = 'none';
  svg.style.maxHeight = 'none';
  // nur so hoch wie die vergrösserte Skizze samt Innenabstand, Rand und Bildlaufleiste unten
  const style = getComputedStyle(box);
  const need = fit.h * figureZoom + (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0) + (box.offsetHeight - box.clientHeight);
  const height = zoomFrameHeight({ fit: fit.rh, need, card: cardHeight, viewport, topbar });
  if (Math.abs(height - most) > 0.5) box.style.height = `${height}px`;
  const at = keep || { ...(zoomCenter || { u: 0.5, v: 0.5 }), x: box.clientWidth / 2, y: box.clientHeight / 2 };
  const g = zoomGeometry(box, svg);
  box.scrollLeft = g.left + at.u * g.w - at.x;
  box.scrollTop = g.top + at.v * g.h - at.y;
  rememberZoomCenter();
}

// Zoom wechseln; anchor { x, y } im Rahmen (Mauszeiger) bleibt stehen, sonst die Mitte des Ausschnitts
function setFigureZoom(next, anchor = null) {
  const z = clampZoom(next);
  if (Math.abs(z - figureZoom) < 1e-6) return;
  const box = $('figure');
  const svg = box.querySelector('svg');
  const keep = svg ? zoomPoint(box, svg, anchor ? anchor.x : box.clientWidth / 2, anchor ? anchor.y : box.clientHeight / 2) : null;
  figureZoom = z;
  if (z <= ZOOM_MIN) zoomCenter = null;
  layoutFigureZoom(keep);
}

function renderZoomUi() {
  const value = $('figZoomValue');
  if (!value) return;
  value.textContent = zoomText(figureZoom);
  // aria-disabled statt disabled: Der Knopf behält den Fokus, wenn die Grenze erreicht ist
  $('figZoomOut').setAttribute('aria-disabled', String(figureZoom <= ZOOM_MIN + 1e-6));
  $('figZoomIn').setAttribute('aria-disabled', String(figureZoom >= ZOOM_MAX - 1e-6));
  $('figZoomFit').setAttribute('aria-disabled', String(figureZoom <= ZOOM_MIN + 1e-6));
}

// Knöpfe, Strg + Mausrad, Ziehen mit der Maus und Tasten im Rahmen. Touch bleibt beim Browser (Bildlauf im Rahmen).
function initFigureZoom() {
  const box = $('figure');
  const local = (event) => {
    const outer = box.getBoundingClientRect();
    const f = box.offsetWidth ? outer.width / box.offsetWidth : 1;
    return { x: (event.clientX - outer.left) / f - box.clientLeft, y: (event.clientY - outer.top) / f - box.clientTop, f };
  };
  const button = (id, fn) => $(id).addEventListener('click', (event) => {
    if (event.currentTarget.getAttribute('aria-disabled') === 'true') return;
    fn();
  });
  button('figZoomOut', () => setFigureZoom(stepZoom(figureZoom, -1)));
  button('figZoomIn', () => setFigureZoom(stepZoom(figureZoom, 1)));
  button('figZoomFit', () => setFigureZoom(ZOOM_MIN));
  box.addEventListener('wheel', (event) => {
    if (!event.ctrlKey || printing || !box.querySelector('svg')) return;
    event.preventDefault(); // nicht die ganze Seite zoomen
    setFigureZoom(wheelZoom(figureZoom, event.deltaY, event.deltaMode), local(event));
  }, { passive: false });
  let pan = null;
  box.addEventListener('pointerdown', (event) => {
    if (!box.classList.contains('gb-zoomed') || event.pointerType !== 'mouse' || event.button !== 0) return;
    if (event.target && typeof event.target.closest === 'function' && event.target.closest('[data-sl-toggle]')) return; // Knopf der Legende
    const at = local(event);
    if (at.x > box.clientWidth || at.y > box.clientHeight) return; // Rollbalken
    event.preventDefault(); // keine Textauswahl
    box.focus({ preventScroll: true });
    try { box.setPointerCapture(event.pointerId); } catch { /* Zeiger schon weg */ }
    pan = { id: event.pointerId, x: event.clientX, y: event.clientY, left: box.scrollLeft, top: box.scrollTop, f: at.f };
    box.classList.add('gb-panning');
  });
  box.addEventListener('pointermove', (event) => {
    if (!pan || event.pointerId !== pan.id) return;
    box.scrollLeft = pan.left - (event.clientX - pan.x) / pan.f;
    box.scrollTop = pan.top - (event.clientY - pan.y) / pan.f;
  });
  const endPan = () => {
    if (!pan) return;
    pan = null;
    box.classList.remove('gb-panning');
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(type, endPan);
  // Tasten im Rahmen: + und − zoomen, 0 passt ein; die Pfeiltasten rollen den Rahmen (Browser)
  box.addEventListener('keydown', (event) => {
    if (event.target !== box || event.ctrlKey || event.metaKey || event.altKey) return;
    const next = event.key === '+' || event.key === '=' ? stepZoom(figureZoom, 1)
      : event.key === '-' || event.key === '−' ? stepZoom(figureZoom, -1) : event.key === '0' ? ZOOM_MIN : null;
    if (next === null) return;
    event.preventDefault();
    setFigureZoom(next);
  });
  // Ausschnitt merken (rememberZoomCenter: nicht im Drucklayout)
  box.addEventListener('scroll', () => { if (box.classList.contains('gb-zoomed')) rememberZoomCenter(); }, { passive: true });
  // Fensterhöhe ändert die eingepasste Höhe (62vh), ohne dass die Skizze neu gezeichnet wird
  window.addEventListener('resize', () => { if (zoomActive()) layoutFigureZoom(); });
  // nach dem Drucklayout (auch ohne beforeprint/afterprint) die Vergrösserung mit dem gemerkten Ausschnitt wiederherstellen
  const printQuery = typeof window.matchMedia === 'function' ? window.matchMedia('print') : null;
  if (printQuery && typeof printQuery.addEventListener === 'function') {
    printQuery.addEventListener('change', () => { if (!printQuery.matches && zoomActive()) layoutFigureZoom(); });
  }
  renderZoomUi();
}

// Knöpfe der Böschungslegende (data-sl-toggle): Klick, Enter und Leertaste blenden ein oder aus; nach dem Neuzeichnen
// bekommt derselbe Knopf den Fokus zurück
function initSlopeToggles() {
  const box = $('figure');
  const toggleOf = (event) => {
    const el = event.target && typeof event.target.closest === 'function' ? event.target.closest('[data-sl-toggle]') : null;
    return el && box.contains(el) ? el : null;
  };
  const flip = (el) => {
    const key = el.getAttribute('data-sl-toggle');
    const focused = document.activeElement === el;
    toggleSlopeLayer(key);
    drawFigure();
    const again = focused ? box.querySelector(`[data-sl-toggle="${key}"]`) : null;
    if (again && typeof again.focus === 'function') again.focus({ preventScroll: true });
  };
  box.addEventListener('click', (event) => {
    const el = toggleOf(event);
    if (el) flip(el);
  });
  box.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const el = toggleOf(event);
    if (!el) return;
    event.preventDefault(); // Leertaste: nicht die Seite rollen
    if (!event.repeat) flip(el);
  });
}

// Skizze als Bild (PNG oder SVG, shared/export-image.js wie in den anderen Apps): immer hell und in der festen Breite.
// shared/export-image.js übernimmt die berechneten Stile; darum gilt beim Zeichnen und Kopieren data-theme="light",
// danach wieder das gewählte Farbschema.
async function saveImage(format) {
  const root = document.documentElement;
  const theme = root.getAttribute('data-theme');
  let restored = false;
  // nach dem Kopieren (exportImage ruft es gleich auf) wieder die gewöhnliche Ansicht
  const restore = () => {
    if (restored) return;
    restored = true;
    exportWidth = 0;
    if (theme) root.setAttribute('data-theme', theme);
    $('figure').__html = null;
    drawFigure();
  };
  const title = (state.model.title || '').trim() || `${L('Eigene Aufgabe', 'Your task')} (${modeName(state.model.mode)})`;
  try {
    root.setAttribute('data-theme', 'light');
    await exportImage(format, (width) => {
      exportWidth = width;
      $('figure').__html = null;
      drawFigure();
      const svg = $('figure').querySelector('svg');
      if (!svg) return [];
      svg.style.width = `${width}px`;
      svg.style.maxWidth = 'none';
      svg.style.maxHeight = 'none';
      // Schrift fürs Bild: Word und andere Programme kennen system-ui nicht (wird über die berechneten Stile übernommen);
      // „Lehrbuch“ und „Sepia“ behalten ihre Serifenschrift (Times New Roman, figure.js STYLES.font)
      svg.style.fontFamily = imageFont(figureStyle());
      return [svg];
    }, title, fileBaseName(state.model.title), { restore });
    toast(format === 'svg' ? L('Bild als SVG gespeichert.', 'Image saved as SVG.') : L('Bild als PNG gespeichert.', 'Image saved as PNG.'));
  } catch (error) {
    // Meldungen von shared/export-image.js kommen schon übersetzt
    restore();
    toast(error && error.message ? error.message : L('Das Bild liess sich nicht erzeugen.', 'The image could not be created.'), 4000);
  }
}

function renderResults() {
  const model = state.model;
  const last = state.last || {};
  const d = model.view.decimals;
  const avail = available();
  $('epTitle').textContent = model.mode === 'atRest' ? L('Ruhedruck', 'Earth pressure at rest') : T('epTitle');
  setHtml($('epBody'), earthHtml(last.ep, { decimals: d, colorOf, available: avail.earth }));
  if (model.mode === 'sheetPile') setHtml($('sheetBody'), sheetHtml(last.sheet, { decimals: d, available: avail.sheet, T: model.T }));
  if (model.mode === 'wall') setHtml($('wallBody'), wallHtml(last.wall, { decimals: d, available: avail.wall }));
  if (model.mode === 'slope') setHtml($('slopeBody'), slopeHtml(last.slope, { decimals: d, available: avail.slope, suggest: slopeSuggestRun() }));
  if (model.mode === 'footing') setHtml($('footingBody'), footingHtml(last.footing, { decimals: d, available: avail.footing, suggest: footingSuggestion() }));
  renderSuggestBar();
}

// ---------- Lösungsweg (kurz entprellt: beim Tippen folgen Tabellen sofort, der Lösungsweg nach einer Pause)

export const SOLUTION_DELAY = 180;
let solutionTimer = 0;
let solutionDirty = false;

function scheduleSolution() {
  solutionDirty = true;
  clearTimeout(solutionTimer);
  if (printing || !mods.solution) {
    renderSolution();
    return;
  }
  $('solution').classList.add('gb-stale');
  solutionTimer = setTimeout(renderSolution, SOLUTION_DELAY);
}

// Was die Stufe zeigt, als graue Zeile unter dem Umschalter (am Handy gibt es den Tooltip der Knöpfe nicht)
const SOL_MODE_HINTS = {
  overview: ['Je Schritt Titel und Ergebnis – antippen für die Rechnung.', 'Title and result per step – tap for the calculation.'],
  exam: ['Alles offen, ohne Erklärungen: nur was man in der Prüfung hinschreibt.', 'Everything open, without explanations: only what you write down in the exam.'],
  explain: ['Alles offen, mit Hinweisen und „Warum?“ zu jedem Schritt.', 'Everything open, with notes and “Why?” for each step.'],
};
function renderSolutionHint() {
  const hint = $('solModeHint');
  const texts = SOL_MODE_HINTS[document.documentElement.dataset.solMode || 'overview'] || SOL_MODE_HINTS.overview;
  if (hint) hint.textContent = L(texts[0], texts[1]);
}

// Woran sich „nur die Eingabe hat geändert“ erkennen lässt: gleiche Aufgabe, Sprache, Stufe und Stellen wie beim
// letzten Aufbau – nur dann leuchten geänderte Ergebnisse auf (js/solution-ui.js)
let solutionSignature = '';

function renderSolution() {
  clearTimeout(solutionTimer);
  solutionDirty = false;
  const box = $('solution');
  box.classList.remove('gb-stale');
  const last = state.last || {};
  renderSolutionHint();
  // Offene Schritte, Bildlauf und Ergebnisse merken; nach dem Aufbau stellt afterRender sie wieder her, setzt die
  // Urteile ✓/✗ und baut die Leiste der Abschnitte (js/solution-ui.js)
  const before = beforeRender(box);
  const finish = (withFlash = false) => afterRender(box, before, { nav: $('solParts'), mode: state.model.mode, flash: withFlash });
  if (!mods.solution) {
    solutionSignature = '';
    setHtml(box, `<p class="sol-blocked">${esc(L('Der Lösungsweg mit allen Zwischenschritten folgt. Die Ergebnisse stehen schon in den Tabellen oben.', 'The worked solution with all intermediate steps will follow. The results are already shown in the tables above.'))}</p>`);
    finish();
    return;
  }
  if (state.model.mode === 'slope') {
    renderSlopeSolution(box, last, finish);
    return;
  }
  if (state.model.mode === 'footing') {
    renderFootingSolution(box, last, finish);
    return;
  }
  if (!last.ep || !last.ep.ok) {
    solutionSignature = '';
    setHtml(box, `<p class="sol-blocked">${esc(L('Der Lösungsweg erscheint, sobald die Eingaben vollständig sind.', 'The worked solution appears as soon as the input is complete.'))}</p>`);
    finish();
    return;
  }
  const mode = document.documentElement.dataset.solMode || 'overview';
  let html = '';
  try {
    const made = mods.solution.renderSolution(state.model, last.ep, { sheetPile: last.sheet, wall: last.wall }, { mode, decimals: state.model.view.decimals, lang: lang(), sketch: { style: figureStyle(state.model) } });
    html = typeof made === 'string' ? made : String((made && made.html) || '');
  } catch (error) {
    console.error('Grundbauer: Lösungsweg fehlgeschlagen', error);
    html = `<div class="sol-error">${esc(L('Der Lösungsweg liess sich nicht erstellen.', 'The worked solution could not be created.'))}</div>`;
  }
  showSolutionHtml(box, html, mode, finish);
}

// Lösungsweg der Böschung (js/solution-slope.js): kein Erddruck, eigener Ablauf
function renderSlopeSolution(box, last, finish) {
  const sl = last.slope;
  if (!mods.slopeSolution || !sl || !sl.ok) {
    solutionSignature = '';
    const text = !mods.slopeSolution
      ? L('Der Lösungsweg der Böschung folgt. Die Ergebnisse stehen schon in der Tabelle oben.', 'The worked solution for the slope will follow. The results are already shown in the table above.')
      : L('Der Lösungsweg erscheint, sobald die Eingaben vollständig sind.', 'The worked solution appears as soon as the input is complete.');
    setHtml(box, `<p class="sol-blocked">${esc(text)}</p>`);
    finish();
    return;
  }
  const mode = document.documentElement.dataset.solMode || 'overview';
  let html = '';
  try {
    const made = mods.slopeSolution.slopeSolution(state.model, sl, { mode, decimals: state.model.view.decimals, start: 1, lang: lang(), sketch: { style: figureStyle(state.model) } });
    html = typeof made === 'string' ? made : String((made && made.html) || '');
  } catch (error) {
    console.error('Grundbauer: Lösungsweg der Böschung fehlgeschlagen', error);
    html = `<div class="sol-error">${esc(L('Der Lösungsweg liess sich nicht erstellen.', 'The worked solution could not be created.'))}</div>`;
  }
  showSolutionHtml(box, html, mode, finish);
}

// Lösungsweg des Fundaments (js/solution-footing.js): kein Erddruck, eigener Ablauf. Ohne Ergebnis (gesperrte Eingabe)
// der Hinweis; mit einem Ergebnis, das nicht rechnen konnte, nennt footingSolution selbst die Gründe.
function renderFootingSolution(box, last, finish) {
  const ft = last.footing;
  if (!mods.footingSolution || !ft) {
    solutionSignature = '';
    const text = !mods.footingSolution
      ? L('Der Lösungsweg des Fundaments folgt. Die Ergebnisse stehen schon in der Tabelle oben.', 'The worked solution for the footing will follow. The results are already shown in the table above.')
      : L('Der Lösungsweg erscheint, sobald die Eingaben vollständig sind.', 'The worked solution appears as soon as the input is complete.');
    setHtml(box, `<p class="sol-blocked">${esc(text)}</p>`);
    finish();
    return;
  }
  const mode = document.documentElement.dataset.solMode || 'overview';
  let html = '';
  try {
    const made = mods.footingSolution.footingSolution(state.model, ft, { mode, decimals: state.model.view.decimals, start: 1, lang: lang(), sketch: { style: figureStyle(state.model) } });
    html = typeof made === 'string' ? made : String((made && made.html) || '');
  } catch (error) {
    console.error('Grundbauer: Lösungsweg des Fundaments fehlgeschlagen', error);
    html = `<div class="sol-error">${esc(L('Der Lösungsweg liess sich nicht erstellen.', 'The worked solution could not be created.'))}</div>`;
  }
  showSolutionHtml(box, html, mode, finish);
}

// fertiges HTML des Lösungswegs einsetzen: offene Schritte behalten, Schritte und Skizzen-Knöpfe beleben
function showSolutionHtml(box, html, mode, finish) {
  const open = [...box.querySelectorAll('details[open] > summary')].map((s) => s.textContent);
  setHtml(box, html);
  box.querySelectorAll('details > summary').forEach((s) => { if (open.includes(s.textContent)) s.parentElement.open = true; });
  enhanceSteps(box, { explain: mode === 'explain' });
  // Knöpfe „Skizze“ in den Schrittüberschriften (js/solution-sketch.js); offene Skizzen bleiben beim Neuaufbau offen
  if (mods.solution && typeof mods.solution.bindSketches === 'function') mods.solution.bindSketches(box);
  box.querySelectorAll('section.sol-step > h3[role="button"]').forEach((head) => {
    head.title = L('Rechnung auf- oder zuklappen', 'Expand or collapse the calculation');
  });
  const signature = [state.model.mode, lang(), mode, state.model.view.decimals].join('|');
  finish(signature === solutionSignature);
  solutionSignature = signature;
}

// ---------- Eingabefehler am Feld und je Karte

const ISSUE_LISTS = { general: 'generalIssues', passive: 'passiveIssues', layer: 'layerIssues', sheet: 'sheetIssues', wall: 'wallIssues' };

function fieldElement(field, id) {
  if (String(field).startsWith('layer.')) return document.querySelector(`.inputs [data-path="${field}"][data-id="${id}"]`);
  return document.querySelector(`.inputs [data-path="${field}"]`);
}

// Kennung der Meldung in der Liste der Karte (für aria-describedby am Feld)
export const issueDomId = (issue, index) => `gb-issue-${index}-${String(issue.field).replace(/[^A-Za-z0-9_-]/g, '-')}${issue.id ?? ''}`;

function showIssues() {
  const all = issueEntries(state.model, state.last || {});
  wallBad = all.filter((issue) => issue.level === 'error' && wallKeyOfPath(issue.field)).map((issue) => wallKeyOfPath(issue.field));
  // „Wand gleich dick“ / „Fundament eben“: die ausgeblendeten Masse tragen denselben Wert wie das sichtbare Feld –
  // dessen Meldung genügt (sonst stünde sie dreimal in der Liste, zweimal ohne Feld dazu)
  const hiddenWall = state.model.mode === 'wall' ? WALL_CM_FIELDS.filter((key) => !wallVisibleKeys(wallLink).includes(key)).map((key) => `wall.${key}`) : [];
  const issues = all.filter((issue) => !hiddenWall.includes(issue.field));
  document.querySelectorAll('.inputs [data-path].warn, .inputs [data-path].invalid').forEach((field) => field.classList.remove('warn', 'invalid'));
  document.querySelectorAll('.inputs tr.has-error, .inputs tr.has-warn').forEach((row) => row.classList.remove('has-error', 'has-warn'));
  // Listen zuerst: das Feld verweist mit aria-describedby auf seine Meldung(en), ein Bildschirmleser liest sie beim Feld
  for (const [card, listId] of Object.entries(ISSUE_LISTS)) {
    const items = issues.map((issue, index) => ({ issue, index })).filter(({ issue }) => issue.card === card)
      .map(({ issue, index }) => `<li class="${issue.level}" id="${issueDomId(issue, index)}"><button type="button" data-goto="${esc(`${issue.field}|${issue.id ?? ''}`)}">${escSub(issue.text)}</button></li>`);
    setHtml($(listId), items.join(''));
  }
  const described = new Map();
  issues.forEach((issue, index) => {
    const field = fieldElement(issue.field, issue.id);
    if (!field) return;
    field.classList.add(issue.level === 'error' ? 'invalid' : 'warn');
    field.setAttribute('aria-invalid', issue.level === 'error' || field.classList.contains('invalid') ? 'true' : 'false');
    const row = field.closest('tr');
    if (row) row.classList.add(issue.level === 'error' ? 'has-error' : 'has-warn');
    if (issue.card && document.getElementById(issueDomId(issue, index))) described.set(field, [...(described.get(field) || []), issueDomId(issue, index)]);
  });
  document.querySelectorAll('.inputs [data-gb-described]').forEach((field) => {
    if (described.has(field)) return;
    field.removeAttribute('aria-describedby');
    field.removeAttribute('data-gb-described');
  });
  described.forEach((ids, field) => {
    field.setAttribute('aria-describedby', ids.join(' '));
    field.setAttribute('data-gb-described', '');
  });
  document.querySelectorAll('.inputs [aria-invalid]:not(.invalid):not(.warn)').forEach((field) => field.removeAttribute('aria-invalid'));
  document.querySelectorAll('.inputs [aria-invalid="true"]:not(.invalid)').forEach((field) => field.removeAttribute('aria-invalid'));
  document.querySelectorAll('.inputs tr.has-error.has-warn').forEach((row) => row.classList.remove('has-warn'));
}

function gotoIssue(target) {
  const [field, id] = target.split('|');
  const element = fieldElement(field, id) || (field === 'layers' ? document.querySelector('.inputs [data-action="layer-add"]') : null);
  if (!element) return;
  const details = element.closest('details');
  if (details) details.open = true;
  element.focus();
  if (typeof element.select === 'function') element.select();
}

// ---------- Rückgängig / Wiederholen

function modelSnapshot() {
  return snapshotText({ model: state.model, exampleId: state.exampleId, touched: state.touched, modeRestore: state.modeRestore });
}

function recordHistory() {
  const key = historyKey;
  historyKey = null;
  undoStack.record(modelSnapshot(), key);
  updateHistoryButtons();
}

function updateHistoryButtons() {
  $('undoButton').disabled = !undoStack.canUndo;
  $('redoButton').disabled = !undoStack.canRedo;
}

function stepHistory(back) {
  // noch nicht gerechnete Eingabe (Tippen, Bild noch nicht gezeichnet) zuerst als Stand festhalten
  cancelAnimationFrame(pending);
  recordHistory();
  const snapshot = back ? undoStack.undo() : undoStack.redo();
  if (!snapshot) return;
  const button = document.activeElement;
  const restored = reviveSnapshot(snapshot);
  const modeBefore = state.model.mode;
  state.model = restored.model;
  state.exampleId = restored.exampleId && exampleById(restored.exampleId) ? restored.exampleId : '';
  state.touched = cleanTouched(restored.touched);
  state.modeRestore = restored.modeRestore;
  state.modeInfo = null;
  // Titel eines Beispiels in der Sprache von jetzt (die Sprache ist kein Schritt im Verlauf)
  localizeExampleTitle();
  undoStack.replace(modelSnapshot());
  // Offene Schritte bleiben (Rückgängig nach einer Fehleingabe: der Schritt, den man liest, klappte sonst zu) – ausser
  // der Schritt im Verlauf wechselt die Aufgabe
  if (restored.model.mode !== modeBefore) forgetSteps();
  // ↶ vor den Foto-Import zurück: Hinweis und Originalfoto gehören nicht mehr zur Aufgabe
  if (importDepth !== null && undoStack.undoList.length < importDepth) {
    resetImport();
    importDepth = null;
  }
  rerender(renderInputs);
  update();
  updateHistoryButtons();
  // Der Knopf ist jetzt gesperrt (letzter Schritt): Fokus auf den Gegenknopf statt auf die Seite (body)
  if (button && button.disabled && (button.id === 'undoButton' || button.id === 'redoButton')) {
    const other = $(button.id === 'undoButton' ? 'redoButton' : 'undoButton');
    if (!other.disabled) other.focus();
  }
  toast(back ? L('Rückgängig gemacht', 'Undone') : L('Wiederholt', 'Redone'));
}

// ---------- Aktionen in den Eingabekarten

function focusLayer(id, field = 'h') {
  const input = document.querySelector(`.inputs [data-path="layer.${field}"][data-id="${id}"]`);
  if (input) {
    input.focus();
    input.select();
  }
}

function changed({ boundary = true } = {}) {
  if (boundary) undoStack.boundary();
  update();
  if (boundary) undoStack.boundary();
}

function handleAction(action, button) {
  const model = state.model;
  if (action === 'layer-add') {
    if (model.layers.length >= LIMITS.layers) {
      toast(L(`Höchstens ${LIMITS.layers} Schichten.`, `At most ${LIMITS.layers} layers.`));
      return;
    }
    const side = button.dataset.side === 'passive' ? 'passive' : 'active';
    const same = model.layers.filter((layer) => layer.side === side);
    const last = same[same.length - 1] || activeLayers(model).slice(-1)[0];
    const layer = { id: nextId(model.layers), side, h: last && Number.isFinite(last.h) ? last.h : 2, gamma: last && Number.isFinite(last.gamma) ? last.gamma : 20, phi: last && Number.isFinite(last.phi) ? last.phi : 30, c: 0, ME: null };
    model.layers.push(layer);
    renderLayers();
    changed();
    focusLayer(layer.id);
    flash(document.querySelector(`.inputs tr[data-layer="${layer.id}"]`));
  } else if (action === 'layer-remove') {
    const id = Number(button.dataset.id);
    model.layers = model.layers.filter((layer) => layer.id !== id);
    renderLayers();
    changed();
    toast(L('Schicht entfernt – ↶ holt sie zurück.', 'Layer removed – ↶ brings it back.'));
  } else if (action === 'layer-up' || action === 'layer-down') {
    const id = Number(button.dataset.id);
    const layer = model.layers.find((item) => item.id === id);
    if (!layer) return;
    const same = model.layers.filter((item) => item.side === layer.side);
    const at = same.indexOf(layer);
    const other = same[at + (action === 'layer-up' ? -1 : 1)];
    if (!other) return;
    const i = model.layers.indexOf(layer);
    const j = model.layers.indexOf(other);
    [model.layers[i], model.layers[j]] = [model.layers[j], model.layers[i]];
    renderLayers();
    changed();
    const again = document.querySelector(`.inputs [data-action="${action}"][data-id="${id}"]`);
    if (again && !again.disabled) again.focus();
    else focusLayer(id);
    flash(document.querySelector(`.inputs tr[data-layer="${id}"]`));
  } else if (action === 'wall-suggest') {
    if (!Number.isFinite(model.H) || model.H <= 0) {
      toast(L('Zuerst die Wandhöhe H eingeben.', 'Enter the wall height H first.'));
      return;
    }
    Object.assign(model.wall, wallSuggestion(model.H));
    renderWallInputs();
    changed();
    flash([...document.querySelectorAll('#wallTable input[type="text"]')]);
    toast(L(`Vorschlagswerte für H = ${pl(model.H)} m gesetzt – ↶ macht es rückgängig.`, `Suggested values for H = ${pl(model.H)} m applied – ↶ undoes this.`), 4000);
  } else if (action === 'mode-defaults') {
    const result = applyModeDefaults(model);
    state.model = result.model;
    state.touched = state.touched.filter((path) => !result.applied.some((item) => item.path === path));
    state.modeInfo = { applied: result.applied };
    state.modeRestore = cleanModeRestore({ mode: state.model.mode, applied: result.applied });
    renderInputs();
    changed();
    flash(result.applied.map((item) => fieldElement(item.path)));
  } else if (action === 'coef-confirm') {
    model.sheetPile.coefFor = situationKey(model, mods.sheet);
    changed();
  } else if (action === 'sheet-adopt') {
    adoptSheetDepth();
  } else if (action === 'slope-suggest') {
    runSlopeSuggest();
  } else if (action === 'suggest-apply') {
    applySuggestion(button.dataset.kind);
  }
}

// ---------- Lösungsvorschläge (suggest.js): gelten nur für die Eingabe, mit der sie gerechnet wurden (contentKey)

let slopeSuggest = null; // { key, status: 'running' | 'done', n, result }
let footingSuggestCache = null; // { key, value }

// Vorschlag der Böschung für die aktuelle Eingabe (sonst null: Knopf „Lösung vorschlagen“)
function slopeSuggestRun() {
  return slopeSuggest && slopeSuggest.key === contentKey(state.model) ? slopeSuggest : null;
}

// Vorschlag des Fundaments: schnell, darum bei jeder Eingabe neu (nur wenn der Grundbruch nicht erfüllt ist)
function footingSuggestion() {
  if (!mods.footing || state.model.mode !== 'footing') return null;
  const ft = state.last && state.last.footing;
  const outside = ft && Array.isArray(ft.errors) && ft.errors.some((e) => e && e.code === 'ftResultantOutside');
  const failing = ft && ((ft.verdict && (!ft.verdict.ok || (ft.pressure && !ft.pressure.halfOk))) || outside);
  if (!failing) return null;
  const key = contentKey(state.model);
  if (!footingSuggestCache || footingSuggestCache.key !== key) footingSuggestCache = { key, value: suggestFooting(clone(state.model), mods.footing.computeFooting) };
  return footingSuggestCache.value;
}

// Vorschläge von Stützmauer, Fundament (tiefer) und Erddruck: schnell (Millisekunden), darum bei jeder Eingabe neu, je
// Eingabe einmal gerechnet (contentKey)
const suggestCache = {};
function cachedSuggestion(slot, make) {
  const key = contentKey(state.model);
  if (!suggestCache[slot] || suggestCache[slot].key !== key) suggestCache[slot] = { key, value: make() };
  return suggestCache[slot].value;
}

// Stützmauer mit der ganzen Rechnung der App (Erddruck auf die Ebene durch das Fersenende, dann die Nachweise)
function wallEvaluate(model) {
  const r = compute(model, mods);
  if (r.blocked || !r.wall || !r.wall.ok) return null;
  const failed = wallChecks(r.wall).filter((item) => item.ok === false).map((item) => item.key);
  const G = r.wall.bodies && r.wall.bodies.total ? r.wall.bodies.total.G : NaN;
  const sliding = r.wall.sliding || {};
  return {
    ok: failed.length === 0, failed, concrete: Number.isFinite(G) ? G / (mods.wall.WALL_GAMMA_CONCRETE || 25) : null,
    S: r.wall.tipping ? r.wall.tipping.S : NaN, F: Number.isFinite(sliding.Fgoverning) ? sliding.Fgoverning : sliding.F,
    ...wallGap(r.wall.soilPressure),
  };
}

// Klaffende Sohlfuge für die Vorschläge: e > b/6 oder Resultierende ausserhalb der Sohle
function wallGap(sp) {
  if (!sp || !(sp.N > 0) || !Number.isFinite(sp.e)) return { gaping: false };
  return { gaping: !sp.valid || sp.gaping === true, e: sp.e, kern: sp.kern };
}

function wallSuggestionNow() {
  if (state.model.mode !== 'wall' || !mods.wall || !mods.earth) return null;
  const wall = state.last && state.last.wall;
  if (!wall || !wall.ok || !wallChecks(wall).some((item) => item.ok === false)) return null;
  return cachedSuggestion('wall', () => suggestWall(clone(state.model), wallEvaluate));
}

function footingDepthSuggestion() {
  if (!mods.footing || state.model.mode !== 'footing') return null;
  const ft = state.last && state.last.footing;
  if (!ft || !ft.verdict || (ft.verdict.ok && (!ft.pressure || ft.pressure.halfOk))) return null;
  return cachedSuggestion('footingDepth', () => suggestFootingDepth(clone(state.model), mods.footing.computeFooting));
}

function embedmentSuggestion() {
  if (state.model.mode !== 'earth' || !mods.earth) return null;
  const ep = state.last && state.last.ep;
  if (!ep || !ep.ratio || ep.ratio.ok) return null;
  return cachedSuggestion('embedment', () => suggestEmbedment(clone(state.model), (model) => {
    const r = compute(model, mods);
    const ratio = r.ep && r.ep.ratio;
    const withWater = Boolean(r.ep.polygon && r.ep.polygon.active && r.ep.polygon.active.withWater);
    return r.blocked || !ratio ? null : { ok: ratio.ok, value: ratio.value, required: ratio.required, withWater };
  }));
}

// Böschung: die Suche startet von selbst, sobald die Eingabe kurz ruht (beim Tippen nicht bei jeder Taste)
export const SLOPE_SUGGEST_DELAY = 700;
let slopeAutoTimer = 0;
let slopeAutoKey = '';
export function slopeSearchManual(model) {
  return !!(model && model.mode === 'slope' && model.slope && model.slope.freeSurface === true);
}

// Leiste mit dem Knopf „Lösungen suchen“ (freie Gleitfläche: keine Suche von selbst)
export function slopeSearchBarHtml() {
  return `<section class="gb-sbar" aria-label="${esc(L('Lösungsvorschläge', 'Suggested solutions'))}"><h3>${esc(L('Lösungsvorschläge', 'Suggested solutions'))}</h3>`
    + `<p class="gb-muted">${esc(L('Mit freier Gleitfläche dauert die Suche einige Sekunden; sie startet darum erst auf Knopfdruck.', 'With a free slip surface the search takes a few seconds; it therefore only starts on request.'))}</p>`
    + `<p><button type="button" class="small" data-action="slope-suggest">${esc(L('Lösungen suchen', 'Search for solutions'))}</button></p></section>`;
}

function scheduleSlopeSuggest() {
  const model = state.model;
  const v = state.last && state.last.slope && state.last.slope.verdict;
  const key = contentKey(model);
  // mit freier Gleitfläche nur auf Knopfdruck: je Rechnung bis 0.7 s im Hauptfaden (Prüfrunde 10.12.2026, 9 Rechnungen ≈ 5 s)
  const wanted = model.mode === 'slope' && !printing && !isCovered() && !slopeSuggestRun() && v && !v.ok && Number.isFinite(v.F) && Number.isFinite(v.Freq)
    && !slopeSearchManual(model);
  if (!wanted) {
    clearTimeout(slopeAutoTimer);
    slopeAutoKey = '';
    return false;
  }
  if (slopeAutoKey === key) return true;
  clearTimeout(slopeAutoTimer);
  slopeAutoKey = key;
  slopeAutoTimer = setTimeout(() => {
    slopeAutoKey = '';
    if (contentKey(state.model) === key && !slopeSuggestRun()) runSlopeSuggest();
  }, SLOPE_SUGGEST_DELAY);
  return true;
}

function renderSuggestBar() {
  const bar = $('suggestBar');
  if (!bar) return;
  const model = state.model;
  const last = state.last || {};
  let items = [];
  let running = false;
  let manual = false;
  let n = 0;
  if (!isCovered() && !last.blocked) {
    if (model.mode === 'slope') {
      // während der Tipp-Pause noch nichts zeigen (die Leiste blinkte sonst bei jedem Zwischenwert – Prüfrunde 10.12.2026)
      scheduleSlopeSuggest();
      const run = slopeSuggestRun();
      running = !!(run && run.status === 'running');
      const v = last.slope && last.slope.verdict;
      manual = !run && slopeSearchManual(model) && !!(v && !v.ok && Number.isFinite(v.F) && Number.isFinite(v.Freq));
      n = run ? run.n : 0;
      items = slopeSuggestItems(last.slope, run, model.H, slopeLevelsOn(model) ? slopeLevels(model, slopeToeAnchor).crest : NaN);
    } else if (model.mode === 'footing') {
      items = footingSuggestItems(footingSuggestion(), footingDepthSuggestion());
    } else if (model.mode === 'wall') {
      items = wallSuggestItems(wallSuggestionNow());
    } else if (model.mode === 'earth') {
      items = earthSuggestItems(embedmentSuggestion());
    } else if (model.mode === 'sheetPile' && last.sheet) {
      items = sheetSuggestItems(model.T, sheetDepthOffer(last.sheet));
    }
  } else scheduleSlopeSuggest();
  const before = bar.offsetHeight;
  setHtml(bar, manual ? slopeSearchBarHtml() : suggestBarHtml(items, { running, n, concrete: model.mode === 'wall' }));
  // die Skizze misst ihren Platz mit der Leiste: wächst oder schrumpft sie, neu zeichnen (Prüfrunde 10.12.2026: die
  // Karte lief auf grossen Bildschirmen bis 176 px über das Fenster, bis sich die Fenstergrösse änderte)
  const h = bar.offsetHeight;
  document.documentElement.style.setProperty('--gb-sbar-h', `${h ? h + 8 : 0}px`);
  if (h !== before) checkFigureWidth();
}

// Suche der Böschung: zwischen zwei Rechnungen kurz Pause (die Seite bleibt bedienbar); ändert sich die Eingabe,
// bricht sie ab
async function runSlopeSuggest() {
  if (!mods.slope || typeof mods.slope.computeSlope !== 'function' || state.model.mode !== 'slope') return;
  const key = contentKey(state.model);
  const run = { key, status: 'running', n: 0, result: null };
  slopeSuggest = run;
  renderResults();
  const stale = () => slopeSuggest !== run || contentKey(state.model) !== key;
  const pause = () => new Promise((resolve, reject) => setTimeout(() => (stale() ? reject(new Error('stale')) : resolve()), 0));
  const progress = (n) => {
    run.n = n;
    if (!stale()) renderResults();
  };
  try {
    run.result = await suggestSlope(clone(state.model), mods.slope.computeSlope, { pause, progress });
  } catch (error) {
    if (slopeSuggest === run) slopeSuggest = null;
    if (!stale()) renderResults();
    return;
  }
  if (stale()) return;
  run.status = 'done';
  renderResults();
}

// Vorschlag übernehmen: die Werte setzen wie eine Eingabe (↶ nimmt sie zurück)
function applySuggestion(kind) {
  let patch = null;
  let text = '';
  if (kind === 'width') {
    const sug = footingSuggestion();
    if (!sug || !sug.ok) return;
    patch = sug.patch;
    // Zahlen wie auf dem Knopf (fx, 2 Stellen), Zeichen ohne Unterstrich (Prüfrunde 10.12.2026)
    text = sug.strip ? L(`Breite b = ${fx(sug.b, 2)} m übernommen`, `Width b = ${fx(sug.b, 2)} m adopted`) : L(`b × l = ${fx(sug.b, 2)} × ${fx(sug.l, 2)} m übernommen`, `b × l = ${fx(sug.b, 2)} × ${fx(sug.l, 2)} m adopted`);
  } else if (kind === 'depth') {
    const sug = footingDepthSuggestion();
    if (!sug || !sug.ok) return;
    patch = sug.patch;
    text = L(`Einbindetiefe t = ${fx(sug.t, 2)} m übernommen`, `Embedment t = ${fx(sug.t, 2)} m adopted`);
  } else if (kind === 'embedment') {
    const sug = embedmentSuggestion();
    if (!sug || !sug.ok) return;
    patch = sug.patch;
    text = L(`Einbindetiefe T = ${fx(sug.T, 2)} m übernommen`, `Embedment depth T = ${fx(sug.T, 2)} m adopted`);
  } else if (kind === 'heel' || kind === 'toe' || kind === 'key') {
    const sug = wallSuggestionNow();
    const option = sug && sug.options.find((o) => o.kind === kind && o.ok && o.patch);
    if (!option) return;
    patch = option.patch;
    text = kind === 'key'
      ? L(`Schubnocke ${pl(option.keyB)} × ${pl(option.value)} cm übernommen`, `Shear key ${pl(option.keyB)} × ${pl(option.value)} cm adopted`)
      : kind === 'heel'
        ? L(`Ferse bR = ${pl(option.value)} cm übernommen`, `Heel bR = ${pl(option.value)} cm adopted`)
        : L(`Sporn bL = ${pl(option.value)} cm übernommen`, `Toe bL = ${pl(option.value)} cm adopted`);
  } else {
    const run = slopeSuggestRun();
    const option = run && run.result && run.result.options.find((o) => o.kind === kind && o.ok && o.patch);
    if (!option) return;
    patch = option.patch;
    text = kind === 'water'
      ? (option.gws === null ? L('Grundwasser entfernt', 'Groundwater removed') : waterAdoptedText(option.gws))
      : L('Flachere Neigung übernommen', 'Flatter inclination adopted');
  }
  for (const [path, value] of Object.entries(patch)) setPath(state.model, path, value);
  renderInputs();
  changed();
  const fields = Object.keys(patch).map((path) => fieldElement(path)).filter(Boolean);
  flash(fields);
  focusChanged(fields[0]);
  toast(L(`${text} – ↶ macht es rückgängig.`, `${text} – ↶ undoes this.`), 4000);
}

// Nach „Übernehmen“: Der Knopf verschwindet mit der Leiste – der Fokus geht auf das geänderte Feld (Prüfrunde
// 10.12.2026: er lag auf <body>, am Handy sprang die Seite). Am Touch-Bildschirm nur ins Bild holen, ohne Tastatur;
// der Fokus bleibt dann bei der Leiste.
function focusChanged(field) {
  const bar = $('suggestBar');
  const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  if (field && !touch) {
    field.focus({ preventScroll: true });
    const r = field.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) field.scrollIntoView({ block: 'center' });
    return;
  }
  if (field) field.scrollIntoView({ block: 'center' });
  if (bar) {
    if (!bar.hasAttribute('tabindex')) bar.setAttribute('tabindex', '-1');
    bar.focus({ preventScroll: true });
  }
}

// Massgebende Einbindetiefe der Spundwand übernehmen (sheet-pile.js solveSheetPileDepth: rechnet mit der neuen Tiefe
// weiter, bis sie sich nicht mehr ändert; wechselt dabei der Grundwasserfall, liest sie die Beiwerte des neuen Falls aus
// der Tabelle – nur mit eingegebenen Beiwerten bleibt T stehen und die Meldung sagt, für welchen Fall sie fehlen)
const DEPTH_REASON = { convergence: 'spDepthConvergence', validation: 'spDepthValidation' };

// Tiefe auf dem Knopf „Einbindetiefe übernehmen“: wechselt mit T_gov der Grundwasserfall, die stimmige Tiefe aus der
// Tabelle (sheet-pile.js Tadopt), sonst T_gov auf cm aufgerundet
export function sheetDepthOffer(sheet) {
  if (!sheet) return NaN;
  if (Number.isFinite(sheet.Tadopt)) return sheet.Tadopt;
  return Number.isFinite(sheet.Tgov) ? Math.ceil(sheet.Tgov * 100 - 1e-6) / 100 : NaN;
}

function setSheetDepth(T, text) {
  state.model.T = T;
  if (!state.touched.includes('T')) state.touched.push('T');
  renderInputs();
  changed();
  flash(fieldElement('T'));
  focusChanged(fieldElement('T'));
  toast(text, 7000);
}

function adoptSheetDepth() {
  if (!mods.sheet || typeof mods.sheet.solveSheetPileDepth !== 'function') return;
  const adopt = mods.sheet.solveSheetPileDepth(state.model);
  if (adopt.ok && adopt.changed && Number.isFinite(adopt.T)) {
    setSheetDepth(adopt.T, L(`Einbindetiefe T = ${fx(adopt.T, 2)} m übernommen – ↶ macht es rückgängig.`, `Embedment depth T = ${fx(adopt.T, 2)} m adopted – ↶ undoes this.`));
    return;
  }
  // Mit eingegebenen Beiwerten und Fallwechsel: T_massg übernehmen, wie Meldung und Knopf sagen; die Beiwerte des
  // neuen Falls gibt der Nutzer danach ein (der Hinweis „Beiwerte wurden für … eingegeben“ erscheint dann)
  if (adopt.reason === 'caseChanged') {
    const T = sheetDepthOffer(mods.sheet.computeSheetPile(state.model));
    if (Number.isFinite(T)) {
      setSheetDepth(T, `${message({ code: 'spDepthCaseChanged', params: { case: adopt.case, caseNew: adopt.caseNew, T } })} ${L('↶ macht es rückgängig.', '↶ undoes this.')}`);
      return;
    }
  }
  if (adopt.ok) {
    toast(L('Die Einbindetiefe stimmt schon mit der massgebenden überein.', 'The embedment depth already matches the governing one.'));
    return;
  }
  const code = DEPTH_REASON[adopt.reason];
  toast(code ? message({ code, params: { case: adopt.case, caseNew: adopt.caseNew } })
    : L('Die massgebende Einbindetiefe lässt sich noch nicht bestimmen – siehe die Meldungen.', 'The governing embedment depth cannot be determined yet – see the messages.'), 7000);
}

function setMode(mode) {
  if (!MODES.includes(mode) || mode === state.model.mode) return;
  const from = state.model.mode;
  const result = switchMode(state.model, mode, state.touched, state.modeRestore);
  state.model = result.model;
  state.modeInfo = { applied: result.applied, restored: result.restored, from };
  state.modeRestore = cleanModeRestore({ mode, applied: result.applied });
  forgetSteps();
  renderInputs();
  changed();
}

// ---------- Zuletzt

function readRecent() {
  try {
    const items = parseSnapshot(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(items) ? items.filter((entry) => entry && entry.model && typeof entry.key === 'string') : [];
  } catch {
    return [];
  }
}

// Aufgabe in „Zuletzt“ merken; false, wenn es nichts Eigenes ist (ohne Schichten oder unverändertes Beispiel).
// tab: Herkunft, wenn sie aus einem anderen Tab stammt (je Tab nur der jüngste Stand)
function rememberModel(model, exampleId, { tab = '' } = {}) {
  if (!model || !Array.isArray(model.layers) || !model.layers.length) return false;
  const key = contentKey(model);
  const example = exampleById(exampleId);
  if (example && contentKey(sanitizeModel(clone(example.model))) === key) return false;
  const items = readRecent().filter((entry) => entry.key !== key && !(tab && entry.tab === tab));
  items.unshift({ key, title: model.title || '', at: Date.now(), model, ...(tab ? { tab } : {}) });
  try {
    localStorage.setItem(RECENT_KEY, snapshotText(items.slice(0, RECENT_MAX)));
  } catch {
    // voller Speicher: ohne Liste weiter
  }
  renderRecent();
  return true;
}

// Einträge in „Zuletzt“ ohne den gerade offenen (derselbe Inhalt wie die Aufgabe in den Eingaben)
function shownRecent() {
  const open = state.model ? contentKey(state.model) : '';
  return readRecent().map((entry, index) => ({ entry, index })).filter(({ entry }) => entry.key !== open);
}

let recentShownKey = null;
function renderRecent() {
  const items = shownRecent();
  const labels = recentLabels(items.map(({ entry }) => entry));
  const key = `${lang()}|${items.map(({ index }) => index).join(',')}|${labels.join('\n')}`;
  if (key !== recentShownKey) {
    recentShownKey = key;
    $('recentPicker').hidden = !items.length;
    $('recentSelect').innerHTML = `<option value="">${esc(L('Verlauf …', 'History …'))}</option>`
      + items.map(({ index }, i) => `<option value="${index}">${esc(labels[i])}</option>`).join('');
  }
  $('recentSelect').value = '';
}

// ---------- andere Aufgabe laden (Beispiel, Neu, Öffnen, Link, Zuletzt)

// Liefert true, wenn die bisherige Aufgabe unter „Zuletzt“ gemerkt wurde
// keepSteps: offene Schritte des Lösungswegs behalten (Link in derselben Seite mit derselben Aufgabe)
function loadModel(model, { exampleId = '', remember = true, text = '', textMs = 4000, touched = [], reveal = false, keepSteps = false } = {}) {
  let remembered = false;
  if (remember) {
    clearSelfCheck();
    remembered = contentKey(state.model) !== contentKey(model) && rememberModel(state.model, state.exampleId);
  }
  const sameMode = !!state.model && state.model.mode === model.mode;
  // Hinweis „Aus Foto übernommen“ und Originalfoto gehören zur bisherigen Aufgabe (applyPhotoTask zeigt sie danach neu)
  resetImport();
  importDepth = null;
  state.model = model;
  state.exampleId = exampleId;
  state.touched = cleanTouched(touched);
  state.modeInfo = null;
  state.modeRestore = null;
  if (!(keepSteps && sameMode)) forgetSteps();
  window.history.replaceState(null, '', location.pathname + location.search);
  syncWallLinks(true);
  renderInputs();
  changed();
  if (text) toast(text, textMs);
  if (reveal && document.body.clientWidth <= 980) {
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => $('figureCard').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' }));
  }
  return remembered;
}

// ---------- Foto-Import (Dialog: shared/photo-import.js, Übertragung: js/photo-task.js)

// Länge des Verlaufs direkt nach dem Import: ↶ dahinter zurück blendet Hinweis und Originalfoto aus (stepHistory)
let importDepth = null;

// Ausgangsmodell einer Aufgabe aus dem Foto: wie „Neu“ in diesem Modus (Stil der Skizze bleibt, Spundwand q = 10) und
// mit den Vorgaben des Modus (Spundwand δ/φ = 1/3, α = β = 0); das Foto überschreibt, was auf dem Blatt steht
function photoBase(mode) {
  const base = newModel({ ...state.model, mode });
  for (const item of modeAssumptions(mode)) setPath(base, item.path, item.value);
  return base;
}

// Vom Foto-Worker erkannte Aufgabe übernehmen (wirft, wenn es keine Grundbau-Aufgabe ist). Gibt zurück, was Grundbauer
// nicht darstellen kann oder ergänzt hat: der Hinweis nennt es eigens. Die bisherige Aufgabe kommt unter „Zuletzt“.
function applyPhotoTask(task) {
  const { model, lost, given } = photoTaskModel(task, photoBase);
  loadModel(sanitizeModel(model), { touched: MODE_FIELDS.filter((path) => given.includes(path)), reveal: true });
  importDepth = undoStack.undoList.length;
  return lost;
}

function loadExample(id) {
  const example = exampleById(id);
  if (example) loadModel(keepStyle(exampleModel(example), state.model), { exampleId: id, reveal: true });
}

function restoreRecent(index) {
  const entry = readRecent()[index];
  if (!entry) return;
  loadModel(keepStyle(sanitizeModel(entry.model), state.model), { touched: MODE_FIELDS, text: L(`„${entry.title || 'ohne Titel'}“ wieder geladen.`, `“${entry.title || 'untitled'}” loaded again.`) });
}

// Meldung nach dem Öffnen eines Links (beim Laden der Seite und in der offenen Seite gleich)
function linkOpenedText(remembered, notes = []) {
  return [remembered ? L('Link geöffnet. Deine bisherige Aufgabe liegt unter „Zuletzt“.', 'Link opened. Your previous task is under “Recent”.') : L('Link geöffnet.', 'Link opened.'), ...notes].join(' ');
}

function openLink(payload) {
  let linked;
  try {
    linked = decodeLink(payload);
  } catch (error) {
    window.history.replaceState(null, '', location.pathname + location.search);
    toast(openErrorText(error && error.message, 'link'), 5000);
    return;
  }
  const notes = linked.warnings.map((item) => message(item)).filter(Boolean);
  // Link in der offenen Seite (hashchange): Wer Stil oder Eingabe über einen neuen Link ändert, behält seine offenen
  // Schritte, solange die Aufgabe (Erddruck, Spundwand …) dieselbe bleibt
  const remembered = loadModel(linked.model, { touched: MODE_FIELDS, keepSteps: true });
  toast(linkOpenedText(remembered, notes), notes.length ? 9000 : 5000);
}

// Eingabefehler, die Speichern und „Link kopieren“ verhindern (die fehlende aktive Schicht ist nur ein Hinweis)
const blockingIssues = (model) => issuesOf(model).some((issue) => issue.code !== 'noActiveLayer');

async function copyShareLink() {
  if (blockingIssues(state.model)) {
    toast(L('Zuerst die rot markierten Felder korrigieren.', 'Correct the fields marked red first.'), 4000);
    return;
  }
  // Der Link geht nur in die Zwischenablage, nicht in die Adresszeile (sonst lädt F5 später diesen Stand)
  const url = `${location.origin}${location.pathname}#m=${encodeLink(sanitizeModel(state.model))}`;
  try {
    await navigator.clipboard.writeText(url);
    toast(L('Link kopiert – er enthält die ganze Aufgabe.', 'Link copied – it contains the whole task.'));
  } catch {
    window.prompt(L('Link zum Kopieren:', 'Link to copy:'), url);
  }
}

function download(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// Rückmeldung nach dem Speichern wie in den anderen Apps (X-11): „Als „Name.json“ gespeichert.“
export function savedText(fileName) {
  return L(`Als „${fileName}“ gespeichert.`, `Saved as “${fileName}”.`);
}

// kind: 'json' (Web-Format mit allen Angaben) oder 'erdinator' (Desktop-App, über js/erdinator-file.js)
function saveFile(kind = 'json') {
  const model = state.model;
  if (blockingIssues(model)) {
    toast(L('Zuerst die rot markierten Felder korrigieren.', 'Correct the fields marked red first.'), 4000);
    return;
  }
  if (kind === 'erdinator') {
    // Die Desktop-App kennt keine Böschung als eigene Aufgabe (dort ist die Gesamtstabilität ein Zusatz zur Wand)
    if (model.mode === 'slope') {
      toast(L('Die Desktop-App Erdinator kennt keine Böschung als eigene Aufgabe – bitte als .json speichern.', 'The Erdinator desktop app has no slope task – please save as .json.'), 5000);
      return;
    }
    // ebenso kein Fundament (Grundbruch und Setzung eines Einzel- oder Streifenfundaments)
    if (model.mode === 'footing') {
      toast(L('Die Desktop-App Erdinator kennt kein Fundament als eigene Aufgabe – bitte als .json speichern.', 'The Erdinator desktop app has no footing task – please save as .json.'), 5000);
      return;
    }
    if (!mods.erdinator || typeof mods.erdinator.writeErdinatorFile !== 'function') {
      toast(L('Das Desktop-Format steht noch nicht bereit – bitte als .json speichern.', 'The desktop format is not available yet – please save as .json.'), 4000);
      return;
    }
    try {
      const name = `${fileBaseName(model.title)}.erdinator`;
      download(new Blob([mods.erdinator.writeErdinatorFile(model)], { type: 'application/json' }), name);
      const notes = typeof mods.erdinator.erdinatorExportWarnings === 'function' ? mods.erdinator.erdinatorExportWarnings(model).map((item) => message(item)).filter(Boolean) : [];
      toast([savedText(name), ...notes, L('Alle Angaben von Grundbauer behält „Speichern ▸ .json“.', 'All Grundbauer details are kept by “Save ▸ .json”.')].join(' '), notes.length ? 9000 : 5000);
    } catch (error) {
      console.error('Grundbauer: .erdinator fehlgeschlagen', error);
      toast(L('Die Datei .erdinator liess sich nicht erstellen – bitte als .json speichern.', 'The .erdinator file could not be created – please save as .json.'), 5000);
    }
    return;
  }
  const name = `${fileBaseName(model.title)}.json`;
  download(new Blob([modelFileText(model)], { type: 'application/json' }), name);
  toast(savedText(name), 3000);
}

function openFile(file) {
  if (!file) return;
  if (file.size > MAX_FILE_BYTES) {
    toast(openErrorText('tooLarge'), 5000);
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => toast(openErrorText('readError'), 5000);
  reader.onload = () => {
    let read;
    try {
      read = parseModelFile(reader.result, { erdinator: mods.erdinator });
    } catch (error) {
      const code = error && error.message;
      const detail = code === 'erdinator' && error.detail ? message(error.detail) : '';
      toast(openErrorText(code, 'file', detail), 5000);
      return;
    }
    const model = read.model;
    if (!model.title) model.title = file.name.replace(/\.(erdinator|json)$/i, '').slice(0, LIMITS.title);
    const notes = read.warnings.map((item) => message(item)).filter(Boolean);
    const base = read.kind === 'erdinator' ? L('Aufgabe geöffnet (.erdinator).', 'Task opened (.erdinator).') : L('Aufgabe geöffnet.', 'Task opened.');
    loadModel(model, { touched: MODE_FIELDS, text: [base, ...notes].join(' '), textMs: notes.length ? 9000 : 4000 });
  };
  reader.readAsText(file);
}

// ---------- Farbschema
// Auto · Hell · Dunkel über shared/ui-prefs.js initTheme: gemeinsamer Schlüssel baustatik-web-theme für alle Apps,
// der alte eigene (OLD_THEME_KEY) wird einmal übernommen. Die Skizze wird danach neu gezeichnet. Die Farbe der
// Browserleiste (theme-color in index.html) folgt der Wahl: Auto nach dem System (media), Hell oder Dunkel fest.

export const THEME_COLORS = { light: '#2563eb', dark: '#1e3a8a' };

// Farbe einer <meta name="theme-color"> (media: ihr media-Attribut) für die Wahl auto | light | dark (rein, tests-ui.js)
export function themeColorFor(choice, media = '') {
  const scheme = choice === 'light' || choice === 'dark' ? choice : /dark/.test(media) ? 'dark' : 'light';
  return THEME_COLORS[scheme];
}

function initThemeButton() {
  initTheme($('themeButton'), {
    own: OLD_THEME_KEY,
    onChange: (dark, choice) => {
      document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', themeColorFor(choice, meta.getAttribute('media') || '')));
      if (mods.figure && state.last) {
        $('figure').__html = null;
        drawFigure();
      }
    },
  });
}

// ---------- Breitbild
// Eingabe | Skizze | Ergebnisse nebeneinander (CSS html.wide, nur ab 1400 px Breite wirksam). Die Skizze bleibt beim
// Blättern stehen; die Grenze zwischen Skizze und Ergebnissen lässt sich ziehen.

let splitValue = null;

function readPref(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePref(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // ohne Speicher gilt die Wahl nur bis zum Neuladen
  }
}

const wideOn = () => document.documentElement.classList.contains('wide');
const pageZoom = () => parseFloat(document.documentElement.style.zoom) || 1;

function wideLayout() {
  return wideOn() && getComputedStyle(document.querySelector('.results')).display === 'grid';
}

function applyWide(on) {
  document.documentElement.classList.toggle('wide', on);
  const button = $('wideButton');
  button.setAttribute('aria-pressed', String(on));
  button.title = on ? T('wideTipOff') : T('wideTip');
}

function shownSplit() {
  if (!wideLayout()) return splitValue ?? SPLIT_DEFAULT;
  const a = $('sketchCol').getBoundingClientRect().width;
  const b = $('resultCol').getBoundingClientRect().width;
  return a + b > 0 ? a / (a + b) : SPLIT_DEFAULT;
}

function updateSplitAria() {
  const percent = Math.round(shownSplit() * 100);
  const split = $('wideSplit');
  split.setAttribute('aria-valuenow', String(percent));
  split.setAttribute('aria-valuetext', L(`Skizze ${percent} %`, `Sketch ${percent} %`));
}

function applySplit(value) {
  splitValue = clampSplit(value);
  const cols = splitColumns(splitValue);
  const root = document.documentElement.style;
  if (cols) {
    root.setProperty('--gb-sketch-fr', cols.sketch);
    root.setProperty('--gb-result-fr', cols.result);
  } else {
    root.removeProperty('--gb-sketch-fr');
    root.removeProperty('--gb-result-fr');
  }
}

function storeSplit() {
  writePref(SPLIT_KEY, splitValue === null ? null : splitValue.toFixed(3));
}

function updateStickyTop() {
  const card = $('figureCard');
  if (!wideLayout()) {
    card.style.removeProperty('--gb-sketch-top');
    return;
  }
  const z = pageZoom();
  const topbar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 62;
  card.style.setProperty('--gb-sketch-top', `${stickyTop(window.innerHeight / z, card.getBoundingClientRect().height / z, topbar)}px`);
}

// neu zeichnen, wenn das Feld breiter oder schmaler wurde oder die freie Höhe sich deutlich geändert hat (Fenster)
function checkFigureWidth() {
  if (!state.last || printing || exportWidth) return;
  if (!mods.figure) return;
  if (Math.abs(figureWidth() - shownFigureWidth) > 1 || Math.abs(figureFree() - shownFigureFree) > 8) drawFigure();
}

function wideChanged() {
  updateStickyTop();
  updateSplitAria();
  checkFigureWidth();
}

function initSplit() {
  const split = $('wideSplit');
  const res = document.querySelector('.results');
  applySplit(readPref(SPLIT_KEY));
  const ratioAt = (clientX) => {
    const box = res.getBoundingClientRect();
    const z = res.offsetWidth ? box.width / res.offsetWidth : 1;
    return splitAt((clientX - box.left) / z, res.clientWidth);
  };
  const reset = () => {
    applySplit(null);
    storeSplit();
    wideChanged();
  };
  let drag = null;
  split.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    split.focus({ preventScroll: true });
    try { split.setPointerCapture(event.pointerId); } catch { /* Zeiger schon weg */ }
    drag = { moved: false };
    split.classList.add('dragging');
    document.documentElement.classList.add('gb-split-dragging');
  });
  split.addEventListener('pointermove', (event) => {
    if (!drag) return;
    drag.moved = true;
    applySplit(ratioAt(event.clientX));
    updateSplitAria();
  });
  const end = () => {
    if (!drag) return;
    const { moved } = drag;
    drag = null;
    split.classList.remove('dragging');
    document.documentElement.classList.remove('gb-split-dragging');
    if (moved) storeSplit();
    wideChanged();
  };
  split.addEventListener('pointerup', end);
  split.addEventListener('pointercancel', end);
  split.addEventListener('lostpointercapture', end);
  split.addEventListener('dblclick', () => {
    reset();
    toast(T('wideSplitReset'));
  });
  split.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home') return;
    event.preventDefault();
    if (event.key === 'Home') {
      reset();
      return;
    }
    applySplit(stepSplit(shownSplit(), event.key === 'ArrowRight' ? 1 : -1));
    storeSplit();
    wideChanged();
  });
}

function initWide() {
  applyWide(readPref(WIDE_KEY) === '1');
  initSplit();
  $('wideButton').addEventListener('click', () => {
    const on = !wideOn();
    writePref(WIDE_KEY, on ? '1' : null);
    applyWide(on);
    wideChanged();
    toast(T(on ? 'wideOn' : 'wideOff'));
  });
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(() => updateStickyTop());
    observer.observe($('figureCard'));
    const bar = document.querySelector('.topbar');
    if (bar) observer.observe(bar);
  }
  window.addEventListener('resize', () => {
    updateStickyTop();
    updateSplitAria();
    checkFigureWidth(); // freie Höhe für die Skizze
  });
  updateStickyTop();
  updateSplitAria();
}

// ---------- Sprache
// DE | EN (shared/i18n.js initLangSwitch) ohne Neuladen. Die gemeinsamen Bausteine (Kopfzeile, Schriftgrösse, Stufen,
// Farbschema, Toast) übersetzen sich selbst über js/shared-lang.js; relabelPrefs() schreibt ihre Knöpfe neu.

function renderExampleSelect() {
  const select = $('exampleSelect');
  select.innerHTML = `<option value="">${esc(L('– eigene Aufgabe –', '– your own task –'))}</option>`
    + exampleMenu(EXAMPLES).map((g) => `<optgroup label="${esc(g.title)}">${g.items.map((e) => `<option value="${e.id}">${esc(exampleTitle(e))}</option>`).join('')}</optgroup>`).join('');
  select.value = state.exampleId || '';
}

// Titel eines unveränderten Beispiels in der aktuellen Sprache
function localizeExampleTitle() {
  const example = exampleById(state.exampleId);
  if (example && [example.title, example.titleEn].includes(state.model.title)) state.model.title = exampleTitle(example);
}

function applyLocalization() {
  document.title = T('pageTitle');
  document.documentElement.setAttribute('lang', lang());
  applyTexts(document, UI_TEXTS);
  relabelPrefs();
  renderExampleSelect();
  renderRecent();
  applyWide(wideOn());
  updateSplitAria();
  localizeExampleTitle();
  renderInputs();
  $('figure').__html = null;
  // Die Sprache ist kein Schritt im Verlauf: der übersetzte Titel eines Beispiels ersetzt den Stand, ohne einen Schritt
  // anzulegen und ohne „Wiederholen“ zu leeren
  historyKey = null;
  undoStack.replace(modelSnapshot());
  if (state.last) update();
  updateSelfCheck(true);
}

// ---------- Start

function init() {
  const initial = initialModel();
  state.model = initial.model;
  state.exampleId = initial.exampleId;
  state.touched = initial.touched;
  state.modeRestore = initial.modeRestore;
  localizeExampleTitle();
  syncWallLinks(true);

  // Sprache: Die Wahl gilt schon (i18n.js, shared chooseLang); DE | EN wechselt ohne Neuladen und baut alles neu
  onLanguageChange(() => applyLocalization());

  // Kopfzeile wie in allen Apps (☰ Menü am Handy, ein- oder zweizeilig, --topbar-h), vor initZoom
  initHeader();
  // Stufen des Lösungswegs: echte Radiogruppe (Pfeiltasten, Pos1/Ende, ein Tab-Stopp) aus shared/ui-prefs.js
  initModeSwitch($('solMode'), () => {
    forgetSteps();
    renderSolutionHint();
    if (state.last) renderSolution();
  });
  // Schrift-Zoom ist CSS zoom auf <html> und rechnet auch vh mit (bei 90 % endete die Eingabespalte ein Zehntel über
  // dem Fensterrand, bei 125 % ragte sie darunter hinaus): --gb-zoom gleicht das in css/grundbauer.css aus
  initZoom($('zoomControl'), (z) => {
    document.documentElement.style.setProperty('--gb-zoom', String(z));
    wideChanged();
  });
  initJumpBar();
  // DE | EN: shared speichert die Wahl (baustatik-web-lang), Grundbauer setzt die Texte selbst neu – die Arbeit samt
  // Rückgängig bleibt
  initLangSwitch($('langControl'), { onChange: (code) => setLanguage(code, { store: false }) });
  initThemeButton();
  // „Aus Foto“: Foto an den Foto-Worker (Repo StatiCulator, worker/), Antwort über js/photo-task.js ins Modell
  initPhotoImport({ app: PHOTO_APP, isTask: isPhotoTask, apply: applyPhotoTask });

  applyTexts(document, UI_TEXTS);
  document.title = T('pageTitle');
  relabelPrefs();
  renderExampleSelect();
  initWide();
  renderInputs();
  update();
  if (!window.katex) window.addEventListener('load', () => { if (state.last) renderSolution(); }, { once: true });
  // Module der anderen Beteiligten nachladen und neu rechnen
  loadModules().then(() => {
    $('saveErdinator').hidden = !(mods.erdinator && typeof mods.erdinator.writeErdinatorFile === 'function');
    $('figure').__html = null;
    // dasselbe Modell: kein neuer Schritt im Verlauf
    update();
  });

  const inputs = $('inputs');
  inputs.addEventListener('input', (event) => {
    const target = event.target;
    if (target.id === 'titleInput') {
      historyKey = 'title';
      state.model.title = target.value;
      scheduleUpdate();
      return;
    }
    if (target.id === 'nameInput') {
      try { localStorage.setItem(NAME_KEY, target.value.trim()); } catch { /* ohne Speicher */ }
      return;
    }
    if (target.matches('input[type="text"][data-path]') && applyField(target)) scheduleUpdate();
  });
  inputs.addEventListener('change', (event) => {
    const target = event.target;
    if (target.matches('input[data-wall-link]')) {
      setWallLink(target.dataset.wallLink, target.checked);
      return;
    }
    if (!target.matches('select[data-path], input[type="checkbox"][data-path]')) return;
    if (!applyField(target)) return;
    const path = target.dataset.path;
    // Felder, die von dieser Wahl abhängen
    if (path === 'sheetPile.anchored' || path === 'sheetPile.soil') rerender(renderSheetInputs);
    if (path === 'slope.water' || path === 'slope.berms' || path === 'slope.heights' || path === 'slope.method' || path === 'slope.freeSurface' || path === 'slope.ownCircle' || path === 'footing.shape') rerender(renderGeneral);
    changed();
  });
  // Stützmauer: Fokus oder Zeigen auf ein Feld hebt das Mass in der Zeichnung hervor
  const wallHot = (event) => {
    if (!wallEditor) return;
    const leaving = event.type === 'focusout' || event.type === 'pointerleave';
    const from = leaving ? document.activeElement : event.target;
    const row = from && from.closest ? from.closest('#wallTable tr[data-row^="wall."], #generalTable tr[data-row="alpha"]') : null;
    wallEditor.setHot(row ? wallKeyOfPath(row.dataset.row) : '');
  };
  for (const type of ['focusin', 'focusout', 'pointerover', 'pointerleave']) {
    $('wallTable').addEventListener(type, wallHot);
    $('generalTable').addEventListener(type, wallHot);
  }
  inputs.addEventListener('click', (event) => {
    const issue = event.target.closest('button[data-goto]');
    if (issue) {
      gotoIssue(issue.dataset.goto);
      return;
    }
    const modeButton = event.target.closest('#modeSwitch button[data-mode]');
    if (modeButton) {
      setMode(modeButton.dataset.mode);
      return;
    }
    const button = event.target.closest('button[data-action]');
    if (button) handleAction(button.dataset.action, button);
  });
  // Knöpfe in den Ergebniskarten: Spundwand (Einbindetiefe übernehmen), Böschung und Fundament (Lösungsvorschläge)
  for (const id of ['sheetCard', 'slopeCard', 'footingCard', 'suggestBar']) {
    $(id).addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action]');
      if (button) handleAction(button.dataset.action, button);
    });
  }
  // Moduswahl mit den Pfeiltasten (Radiogruppe), Pos1/Ende: erste/letzte Berechnung
  $('modeSwitch').addEventListener('keydown', (event) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    const edge = event.key === 'Home' ? MODES[0] : event.key === 'End' ? MODES[MODES.length - 1] : '';
    if (!step && !edge) return;
    event.preventDefault();
    const next = edge || MODES[(MODES.indexOf(state.model.mode) + step + MODES.length) % MODES.length];
    setMode(next);
    const button = $('modeSwitch').querySelector(`button[data-mode="${next}"]`);
    if (button) button.focus();
  });
  // Enter in einem Zahlenfeld: weiter zum nächsten Feld (in den Schichten zur selben Spalte der nächsten Zeile)
  inputs.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || !event.target.matches('input[type="text"][data-path]')) return;
    event.preventDefault();
    const target = event.target;
    let next = null;
    if (target.dataset.id !== undefined) {
      const column = [...document.querySelectorAll(`.inputs [data-path="${target.dataset.path}"]`)];
      next = column[column.indexOf(target) + 1] || null;
    }
    if (!next) {
      const all = [...inputs.querySelectorAll('input[type="text"][data-path], select[data-path]')].filter((el) => el.offsetParent);
      next = all[all.indexOf(target) + 1] || null;
    }
    if (next) {
      next.focus();
      if (typeof next.select === 'function') next.select();
    }
  });

  // Menüs „Speichern“, „Stil“ und „Bild speichern“: schliessen bei Klick daneben und mit Esc
  const saveMenu = $('saveMenu');
  for (const menu of [saveMenu, $('styleMenu'), $('exportMenu')]) {
    document.addEventListener('pointerdown', (event) => {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    });
    menu.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !menu.open) return;
      menu.open = false;
      menu.querySelector('summary').focus();
      event.stopPropagation();
    });
    menu.addEventListener('focusout', (event) => {
      if (menu.open && event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
    });
    menu.addEventListener('toggle', () => {
      const panel = menu.querySelector('.view-menu-panel');
      if (!menu.open || !panel) return;
      panel.classList.remove('to-left');
      if (panel.getBoundingClientRect().right > document.documentElement.clientWidth - 8) panel.classList.add('to-left');
    });
  }
  $('exportMenu').addEventListener('click', (event) => {
    const button = event.target.closest('[data-export]');
    if (!button) return;
    $('exportMenu').open = false;
    saveImage(button.dataset.export);
  });
  // Menü „Stil“: Radioknöpfe. Die Wahl gilt sofort (auch mit den Pfeiltasten, das Menü bleibt dann offen); ein Klick
  // mit der Maus oder Enter schliesst es.
  const styleMenu = $('styleMenu');
  const closeStyleMenu = () => {
    styleMenu.open = false;
    styleMenu.querySelector('summary').focus({ preventScroll: true });
  };
  let styleByPointer = false;
  styleMenu.addEventListener('pointerdown', () => { styleByPointer = true; });
  styleMenu.addEventListener('keydown', (event) => {
    styleByPointer = false;
    if (event.key !== 'Enter' || !event.target.matches('input[name="figureStyle"]')) return;
    event.preventDefault();
    closeStyleMenu();
  });
  styleMenu.addEventListener('change', (event) => {
    const input = event.target;
    if (!input.matches('input[name="figureStyle"]') || !input.checked || input.value === figureStyle()) return;
    state.model.view.style = SKETCH_STYLES.includes(input.value) ? input.value : DEFAULT_SKETCH_STYLE;
    historyKey = 'view.style:';
    changed();
  });
  styleMenu.addEventListener('click', (event) => {
    // nach dem Klick auf die Beschriftung folgt der Klick auf den Radioknopf: erst danach schliessen
    if (styleByPointer && event.target.closest('.view-menu-panel label')) setTimeout(closeStyleMenu, 0);
  });
  initFigureZoom();
  initSlopeToggles();

  // Kopfzeile
  $('exampleSelect').addEventListener('change', (event) => {
    if (event.target.value) loadExample(event.target.value);
  });
  $('newButton').addEventListener('click', () => {
    loadModel(newModel(state.model), { reveal: false });
    const footing = state.model.mode === 'footing';
    const next = footing
      ? L('Masse, Lasten und Bodenschichten', 'the dimensions, the loads and the soil layers')
      : state.model.mode === 'slope'
        ? L('Böschungshöhe, Neigung und Bodenschichten', 'the slope height, the inclination and the soil layers')
        : null;
    toast(next
      ? L(`Neu angefangen. ↶ holt den bisherigen Stand zurück. Nächster Schritt: ${next} eingeben.`, `Started anew. ↶ brings back the previous state. Next step: enter ${next}.`)
      : L('Neu angefangen. ↶ holt den bisherigen Stand zurück. Nächster Schritt: Wandhöhe und Bodenschichten eingeben.', 'Started anew. ↶ brings back the previous state. Next step: enter the wall height and the soil layers.'), 5000);
    const first = document.querySelector(`.inputs [data-path="${footing ? 'footing.b' : 'H'}"]`);
    if (first && document.body.clientWidth > 980) first.focus();
  });
  $('undoButton').addEventListener('click', () => stepHistory(true));
  $('redoButton').addEventListener('click', () => stepHistory(false));
  $('shareButton').addEventListener('click', copyShareLink);
  saveMenu.addEventListener('click', (event) => {
    const button = event.target.closest('[data-save]');
    if (!button) return;
    saveMenu.open = false;
    saveFile(button.dataset.save);
  });
  $('openButton').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (event) => {
    openFile(event.target.files[0]);
    event.target.value = '';
  });
  $('printButton').addEventListener('click', () => window.print());
  renderRecent();
  // relative Zeiten („vor 5 min“) beim Hinzeigen bzw. Fokus auffrischen
  $('recentSelect').addEventListener('focus', renderRecent);
  $('recentSelect').addEventListener('pointerenter', renderRecent);
  $('recentSelect').addEventListener('change', (event) => {
    if (event.target.value !== '') restoreRecent(Number(event.target.value));
    renderRecent();
  });
  // anderer Tab: dessen Stand unter „Zuletzt“ legen, einmal je Tab Bescheid geben; „Zuletzt“ aktuell halten
  window.addEventListener('storage', (event) => {
    if (event.storageArea !== localStorage) return;
    if (event.key === STORAGE_KEY && event.newValue) {
      rememberForeign(event.newValue, { notify: true });
      lastWritten = event.newValue;
    } else if (event.key === RECENT_KEY && document.activeElement !== $('recentSelect')) renderRecent();
  });
  // Der Selbsttest ist nicht im Offline-Speicher – offline gleich sagen, statt eine leere Seite zu öffnen
  $('testsLink').addEventListener('click', (event) => {
    if (navigator.onLine !== false) return;
    event.preventDefault();
    toast(L('Der Selbsttest braucht eine Internetverbindung – Grundbauer selbst läuft auch offline.', 'The self-test needs an internet connection – Grundbauer itself also works offline.'), 5000);
  });

  // .json oder .erdinator auf die Seite ziehen öffnet sie
  // nicht in einem offenen Dialog (Foto-Dialog: das Fotofeld nimmt das Bild selbst) und nicht, wenn schon behandelt –
  // sonst kam zum übernommenen Foto der Toast „keine Grundbauer-Aufgabe“ (Prüfrunde 10.12.2026)
  const inDialog = (event) => event.defaultPrevented || !!(event.target && event.target.closest && event.target.closest('dialog[open]'));
  document.addEventListener('dragover', (event) => {
    if (inDialog(event)) return;
    if (event.dataTransfer && [...event.dataTransfer.types].includes('Files')) event.preventDefault();
  });
  document.addEventListener('drop', (event) => {
    if (inDialog(event)) return;
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (!file) return;
    event.preventDefault();
    openFile(file);
  });

  // Tastatur: Strg+S speichert. Strg+Z / Strg+Y (Strg+Umschalt+Z) gehen ausserhalb von Textfeldern und in den Feldern
  // der Aufgabe (Titel, Zahlen) durch den Verlauf der App – wie ↶/↷, damit Feld und App nicht gegeneinander arbeiten.
  // Textfelder ausserhalb der Aufgabe (Name, „Eigene Lösung prüfen“) behalten das Rückgängig des Browsers.
  const ownsHistory = (target) => {
    const field = target && target.closest ? target.closest('input, select, textarea, [contenteditable]') : null;
    if (!field) return true;
    if (isTaskField(field)) return true;
    return !(field.tagName === 'TEXTAREA' || field.isContentEditable
      || (field.tagName === 'INPUT' && TEXT_INPUT_TYPES.includes(String(field.type || 'text').toLowerCase())));
  };
  document.addEventListener('keydown', (event) => {
    const key = String(event.key || '').toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && key === 's') {
      event.preventDefault();
      saveFile('json');
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y') && ownsHistory(event.target)) {
      event.preventDefault();
      stepHistory(key === 'z' && !event.shiftKey);
    }
  });
  // Rückgängig aus dem Kontextmenü oder dem Menü „Bearbeiten“ in einem Feld der Aufgabe: ebenfalls der Verlauf der App
  document.addEventListener('beforeinput', (event) => {
    if ((event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') || !isTaskField(event.target)) return;
    event.preventDefault();
    stepHistory(event.inputType === 'historyUndo');
  });

  // Neue Kartenbreite (Fenster, Breitbild, Griff): Skizze neu zeichnen
  if (window.ResizeObserver) new ResizeObserver(checkFigureWidth).observe($('figure'));

  // Name für die Kopfzeile im Ausdruck (bleibt im Browser gespeichert)
  try { $('nameInput').value = localStorage.getItem(NAME_KEY) || ''; } catch { /* ohne Speicher */ }

  // Druck: Skizze in der Breite der Seite, Lösungsweg fertig gebaut, zugeklappte Tabellen der Ergebniskarten offen
  // (sonst druckt nur ihre Überschrift); danach wie vorher
  let openedForPrint = [];
  window.addEventListener('beforeprint', () => {
    printing = true;
    if (solutionDirty) renderSolution();
    $('figure').__html = null;
    drawFigure();
    openedForPrint = [...document.querySelectorAll('.results details.gb-details:not([open])')];
    openedForPrint.forEach((details) => { details.open = true; });
    const name = $('nameInput').value.trim();
    $('printTitle').textContent = (state.model.title || '').trim() || `${L('Eigene Aufgabe', 'Your task')} (${modeName(state.model.mode)})`;
    $('printName').textContent = name;
    $('printName').classList.toggle('blank', !name);
    $('printDate').textContent = new Date().toLocaleDateString(lang() === 'en' ? 'en-GB' : 'de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' });
  });
  window.addEventListener('afterprint', () => {
    printing = false;
    openedForPrint.forEach((details) => { if (details.isConnected) details.open = false; });
    openedForPrint = [];
    $('figure').__html = null;
    drawFigure();
  });

  // Link in derselben Seite geöffnet
  window.addEventListener('hashchange', () => {
    const hash = location.hash.replace(/^#/, '');
    if (hash.startsWith('m=')) openLink(hash.slice(2));
  });

  initSelfCheck({
    getModel: () => state.model,
    getResult: () => state.last && state.last.ep,
    getExtra: () => ({ sheetPile: state.last && state.last.sheet, wall: state.last && state.last.wall, slope: state.last && state.last.slope, footing: state.last && state.last.footing }),
    getDecimals: () => state.model.view.decimals,
    // Verdecken ein/aus: Ergebniskopf und Skizze neu (ohne bzw. mit Ergebnis)
    onCover: () => {
      $('figure').__html = null;
      if (state.last) {
        renderResultHead();
        drawFigure();
        renderSuggestBar(); // Vorschläge verraten die Lösung: verdeckt weg, danach wieder da
      }
    },
  });
  updateSelfCheck(true);
  // Englisch: Das Skript im <head> hat die Seite verborgen, bis die Texte stehen (html.i18n-wait)
  document.documentElement.classList.remove('i18n-wait');
  // Offline-Speicher und „Neue Version da“ (nur auf der Website, shared/sw-update.js)
  initServiceWorker();
  // Sprunglinks „Zur Skizze“ und „Zum Ergebnis“ wie in den anderen Apps: ohne #-Eintrag in der Adresse; das Ziel
  // bekommt den Fokus (Lösungsweg: seine Überschrift), Tab geht von dort weiter
  document.querySelectorAll('.skip-link[data-skip]').forEach((link) => link.addEventListener('click', (event) => {
    event.preventDefault();
    const target = $(link.dataset.skip);
    if (!target) return;
    const focusTarget = target.id === 'figure' ? target : target.querySelector('h2') || target;
    if (!focusTarget.hasAttribute('tabindex')) focusTarget.setAttribute('tabindex', '-1');
    target.scrollIntoView({ block: target.id === 'figure' ? 'center' : 'start' });
    focusTarget.focus({ preventScroll: true });
  }));
}

// Nur auf der Seite der App starten (tests.html lädt dieses Modul für js/tests-ui.js, ohne die Oberfläche)
if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  const start = () => { if (document.getElementById('inputs') && document.getElementById('figure')) init(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}
