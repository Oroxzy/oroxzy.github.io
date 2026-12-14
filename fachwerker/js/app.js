// Fachwerker Web – Oberfläche: Zustand, Eingabetabellen, Live-Rechnung, Ergebniskarten, Auswahl Tabelle ↔ Skizze,
// Rückgängig/Wiederholen, Zuletzt, Link, Speichern/Öffnen (.json), Drucken, Bild, Sprache, Farbschema.
// Vorlage: StatiCulator Web js/app.js (abgeschrieben und angepasst, nicht kopiert), Zweisprachigkeit wie TrigoBro Web.
// Kopfzeile, DE | EN, Farbschema, Toast und „Neue Version da“ kommen aus shared/ (gleich in allen Apps).
//
// Aufbau:
//   - Reine Logik ohne DOM (exportiert, js/tests-ui.js): Texte der Oberfläche (UI_TEXTS), Link #m=, Datei erkennen und
//     lesen, Rückgängig-Stapel, Lastrichtung, Tabellen-HTML der Stabkräfte, Meldungen, Eingabefehler.
//   - init(): nur im Browser auf der Seite der App (tests.html lädt dieses Modul ohne Oberfläche).
//
// Module anderer Beteiligter (Skizze, Planer, Ritterschnitt, Krafteck/Cremonaplan, Lösungsweg) werden dynamisch
// geladen. Fehlt eines, läuft die Seite mit einem Platzhalter weiter (Skizze: schlichte Ersatz-Skizze aus editor.js).
import {
  emptyModel, clone, sanitizeModel, nodeMap, nodeLabel, barLabel, loadLabel, supportLetters, barGeometry, normAngle, nextId,
  modelKey, reactsX, reactsZ, LIMITS, SIDES, inputIssues, texLabel, groupTex,
} from './model.js';
import { barColor, barColorDark, barColorRules } from './colors.js';
import { SKETCH_STYLES, DEFAULT_SKETCH_STYLE, sketchTheme } from './sketch-style.js';
import { step, eq, res, underlined, unit } from '../shared/steps.js';
import { solveTruss } from './truss-core.js';
import { EXAMPLES } from './examples.js';
import { L, lang, setLanguage, onLanguageChange, applyTexts } from './i18n.js';
import './shared-lang.js';
import { initLangSwitch } from '../shared/i18n.js';
import { messageText, limitText } from './messages.js';
import { parseNumber, readNumber, numberIssue, plain, escapeHtml, fixed, grouped } from '../shared/format.js';
import { enhanceSteps, resetSteps } from '../shared/step-list.js';
import { initZoom, initModeSwitch, initJumpBar, initTheme, relabelPrefs } from '../shared/ui-prefs.js';
import { initHeader } from '../shared/header.js';
import { initTermTips } from '../shared/term-tips.js';
import { FACHWERK_TERMS } from './terms.js';
import { initServiceWorker } from '../shared/sw-update.js';
import { exportImage, EXPORT_WIDTH } from '../shared/export-image.js';
import { flash, flashFigure, toast } from '../shared/flash.js';
import { initSelfCheck, updateSelfCheck, clearSelfCheck } from './self-check.js';
import { drawLever, removeLever, peekRegion, fadePeek } from './lever.js';
import { createEditor, fallbackFigure, displayAngle, deleteRefs, nodesOfRefs, moveNodes, overlappingNode, barsCrossingSegment, roundMm, TOOLS } from './editor.js';
import { initPhotoImport, resetImport } from '../shared/photo-import.js';
import { PHOTO_APP, isPhotoTask, photoTaskModel, photoGridStep } from './photo-task.js';

export const STORAGE_KEY = 'fachwerker-web-model-v1';
export const RECENT_KEY = 'fachwerker-recent';
export const NAME_KEY = 'fachwerker-name';
// früherer eigener Schlüssel des Farbschemas; gilt einmal, solange baustatik-web-theme fehlt (shared/ui-prefs.js)
export const OLD_THEME_KEY = 'fachwerker-theme';
export const RECENT_MAX = 6;
export const APP_NAME = 'Fachwerker Web';
const GRID_STEPS = [0.05, 0.1, 0.2, 0.25, 0.5, 1];
const HIGHLIGHTS = ['frame', 'color', 'glow', 'none'];
const TEXT_INPUT_TYPES = ['text', 'search', 'number', 'email', 'url', 'tel', 'password'];

// ---------------------------------------------------------------- Texte der Oberfläche (data-l10n in index.html)

export const UI_TEXTS = {
  pageTitle: ['Fachwerker – Fachwerke mit Lösungsweg', 'Fachwerker – trusses with worked solutions'],
  homeLink: ['← Alle Tools', '← All tools'],
  homeLinkTip: ['Zur Übersicht aller Tools', 'To the overview of all tools'],
  subtitle: ['Fachwerke · Lager- und Stabkräfte, Krafteck und Ritterschnitt mit Lösungsweg', 'Trusses · reactions, bar forces, force polygon and sections – worked solution'],
  example: ['Beispiel', 'Example'],
  recent: ['Zuletzt', 'Recent'],
  recentTip: ['Zuletzt bearbeitete Fachwerke (im Browser gespeichert)', 'Recently edited trusses (stored in the browser)'],
  menu: ['Menü', 'Menu'],
  menuTip: ['Zuletzt, Neu, Link, Speichern, Öffnen, Drucken, Schriftgrösse, Sprache und Farbschema', 'Recent, new, link, save, open, print, font size, language and colour scheme'],
  new: ['Neu', 'New'],
  newTip: ['Neu: leeres Fachwerk beginnen – ↶ holt den bisherigen Stand zurück', 'New: start an empty truss – ↶ brings back the previous state'],
  undo: ['Rückgängig', 'Undo'],
  undoTip: ['Rückgängig (Strg+Z)', 'Undo (Ctrl+Z)'],
  redo: ['Wiederholen', 'Redo'],
  redoTip: ['Wiederholen (Strg+Y)', 'Redo (Ctrl+Y)'],
  share: ['Link kopieren', 'Copy link'],
  shareShort: ['Link', 'Link'],
  shareTip: ['Link mit dem ganzen Fachwerk in die Zwischenablage kopieren', 'Copy a link containing the whole truss to the clipboard'],
  save: ['Speichern', 'Save'],
  saveTip: ['Als Datei speichern (.json mit allen Angaben)', 'Save as a file (.json with all details)'],
  open: ['Öffnen', 'Open'],
  openTip: ['Gespeicherte Datei öffnen (.json)', 'Open a saved file (.json)'],
  print: ['Drucken', 'Print'],
  printTip: ['Drucken oder als PDF speichern', 'Print or save as PDF'],
  // Foto-Import (shared/photo-import.js, js/photo-task.js); Texte wie in StatiCulator, BeamSmith und Grundbauer
  photo: ['Aus Foto', 'From photo'],
  photoTip: ['Aufgabe von einem Foto übernehmen (KI)', 'Import a task from a photo (AI)'],
  photoTitle: ['Aufgabe aus Foto', 'Task from photo'],
  photoHelp: ['Foto der Fachwerk-Aufgabe wählen, aufnehmen, hineinziehen oder einen Bildschirmausschnitt mit Strg+V einfügen. Die KI (Claude) überträgt Knoten, Stäbe, Lager und Knotenlasten in die Eingabe; danach bitte alle Masse und Werte prüfen.',
    'Choose, take or drag in a photo of the truss task, or paste a screenshot with Ctrl+V. The AI (Claude) transfers nodes, bars, supports and node loads to the input; please check all dimensions and values afterwards.'],
  photoPick: ['Foto wählen, hineinziehen oder mit Strg+V einfügen …', 'Choose a photo, drag it here or paste it with Ctrl+V …'],
  photoPreviewAlt: ['Gewähltes Foto', 'Selected photo'],
  photoHint: ['Hinweis an die KI (optional)', 'Note to the AI (optional)'],
  photoHintPlaceholder: ['z. B. nur Aufgabe 2, Masse in cm', 'e.g. only task 2, dimensions in cm'],
  photoCancel: ['Abbrechen', 'Cancel'],
  photoRun: ['Auswerten', 'Analyse'],
  importTitle: ['Aus Foto übernommen – bitte prüfen', 'Imported from photo – please check'],
  importText: ['Knoten, Stäbe, Lager und Lasten mit dem Blatt vergleichen und Fehler direkt in den Tabellen oder in der Skizze korrigieren. ↶ holt den vorherigen Stand zurück.',
    'Compare nodes, bars, supports and loads with the sheet and correct mistakes directly in the tables or in the sketch. ↶ brings back the previous state.'],
  importLost: ['Nicht übernommen oder ergänzt', 'Not adopted or added'],
  importClose: ['Hinweis schliessen', 'Close note'],
  importCloseTip: ['Schliessen', 'Close'],
  photoRef: ['Originalfoto', 'Original photo'],
  photoRefHint: ['zum Vergleichen mit der Skizze · Klick aufs Bild vergrössert', 'for comparison with the sketch · click the image to enlarge'],
  photoRefClose: ['Foto ausblenden', 'Hide photo'],
  photoRefAlt: ['Originalfoto der Aufgabe', 'Original photo of the task'],
  themeTip: ['Farbschema: automatisch, hell oder dunkel', 'Colour scheme: automatic, light or dark'],
  wide: ['Breitbild', 'Wide view'],
  wideTip: ['Breitbild: Stabkräfte, Krafteck und Lösungsweg rechts neben der Skizze – Eingabe, Skizze und Ergebnisse nebeneinander (für breite Bildschirme)', 'Wide view: bar forces, force polygon and worked solution to the right of the sketch – input, sketch and results side by side (for wide screens)'],
  wideTipOff: ['Breitbild aus: alles wieder untereinander', 'Wide view off: everything stacked again'],
  wideOn: ['Breitbild: Eingabe, Skizze und Ergebnisse nebeneinander.', 'Wide view: input, sketch and results side by side.'],
  wideOff: ['Breitbild aus: alles wieder untereinander.', 'Wide view off: everything stacked again.'],
  wideSplit: ['Grenze zwischen Skizze und Ergebnissen verschieben', 'Move the border between sketch and results'],
  wideSplitTip: ['Grenze verschieben – Pfeiltasten; Pos1 oder Doppelklick: zurücksetzen', 'Move the divider – arrow keys; Home or double-click: reset'],
  wideSplitReset: ['Skizze und Ergebnisse wieder in der Standardbreite.', 'Sketch and results back to the default width.'],
  jumpTo: ['Springen zu', 'Jump to'],
  navLabel: ['Datei und Ansicht', 'File and view'],
  jumpInputs: ['Eingabe', 'Input'],
  jumpFigure: ['Skizze', 'Sketch'],
  jumpForces: ['Kräfte', 'Forces'],
  jumpPolygon: ['Krafteck', 'Polygon'],
  jumpSolution: ['Lösung', 'Solution'],
  printTask: ['Aufgabe', 'Task'],
  printName: ['Name', 'Name'],
  printDate: ['Datum', 'Date'],
  inputs: ['Eingabe', 'Input'],
  task: ['Aufgabe', 'Task'],
  titlePlaceholder: ['Titel (optional)', 'Title (optional)'],
  namePlaceholder: ['Dein Name (steht im Ausdruck)', 'Your name (shown on the printout)'],
  nodes: ['Knoten', 'Nodes'],
  addNode: ['+ Knoten', '+ Node'],
  nodesHelp: ['Lage in m: x nach rechts, z nach oben. Name leer = automatisch. Knoten lassen sich auch in der Skizze setzen und ziehen.', 'Position in m: x to the right, z upwards. Empty name = automatic. Nodes can also be placed and dragged in the sketch.'],
  bars: ['Stäbe', 'Bars'],
  addBar: ['+ Stab', '+ Bar'],
  barsHelp: ['Jeder Stab verbindet zwei Knoten. Name wie in der Aufgabe (O1, U2, D1′ …), leer = S1, S2 … Länge nur zur Kontrolle.', 'Each bar connects two nodes. Name as in the task (O1, U2, D1′ …), empty = S1, S2 … Length for checking only.'],
  supports: ['Lager', 'Supports'],
  addSupport: ['+ Lager', '+ Support'],
  supportsHelp: ['Festlager (Gelenklager) nimmt Kräfte in x und z auf, Loslager (Rollenlager) nur senkrecht zur Seite, an der es steht: unten/oben nur z, links/rechts (Wandlager) nur x. Üblich: ein Festlager und ein Loslager.', 'A pinned support takes forces in x and z, a roller support only perpendicular to its side: bottom/top only z, left/right (wall support) only x. Usual: one pinned and one roller support.'],
  loads: ['Lasten', 'Loads'],
  addLoad: ['+ Last', '+ Load'],
  loadsHelp: ['Einzelkräfte in kN an Knoten. Richtung ↓ ↑ → ← oder schräg (↘ ↙ ↗ ↖) mit Winkel α zur Horizontalen. „drückt“: Pfeilspitze am Knoten, „zieht“: Pfeil beginnt am Knoten. Ein Minus beim Betrag dreht den Pfeil um.', 'Point loads in kN at nodes. Direction ↓ ↑ → ← or inclined (↘ ↙ ↗ ↖) with angle α to the horizontal. “pushes”: arrow tip at the node, “pulls”: arrow starts at the node. A minus sign on the magnitude reverses the arrow.'],
  angleHelpSummary: ['Winkel α bei schrägen Lasten', 'Angle α of inclined loads'],
  angleHelp: ['Wie in Aufgaben üblich: zuerst den Pfeil wählen, in welche Richtung die Kraft wirkt (↘ ↙ ↗ ↖), dann den Winkel α zwischen Wirkungslinie und Horizontale (0° bis 90°). Statt α geht auch die Steigung aus dem Raster, Δx:Δz wie 3:2 oder 1:1. Beispiel (Skizze): ↘ mit α = 30° wirkt 30° unter der Horizontalen nach rechts unten. Der kleine Pfeil in der Zeile zeigt die Eingabe.', 'As in the tasks: first choose the arrow for the direction in which the force acts (↘ ↙ ↗ ↖), then the angle α between the line of action and the horizontal (0° to 90°). Instead of α you can also enter the slope from the grid, Δx:Δz such as 3:2 or 1:1. Example (sketch): ↘ with α = 30° acts 30° below the horizontal towards the lower right. The small arrow in the row shows the input.'],
  display: ['Darstellung und Rechnung', 'Display and calculation'],
  decimals: ['Dezimalstellen', 'Decimals'],
  roman: ['Knoten römisch', 'Roman node numbers'],
  romanTip: ['Knoten als I, II, III … statt 1, 2, 3 … (Knoten ohne Namen und mit reinen Zahlen als Namen; Datei und Link behalten die Namen)', 'Nodes as I, II, III … instead of 1, 2, 3 … (nodes without a name or named by a plain number; file and link keep the names)'],
  nullCheck: ['Nullstäbe vorab prüfen', 'Check zero-force bars first'],
  nullCheckTip: ['Lösungsweg beginnt mit den Nullstäben nach den drei Nullstab-Regeln', 'The worked solution starts with the zero-force bars using the three zero-force bar rules'],
  gridShow: ['Raster anzeigen', 'Show grid'],
  gridStep: ['Rasterweite', 'Grid spacing'],
  figureTitle: ['System und Stabkräfte', 'System and bar forces'],
  skipFigure: ['Zur Skizze', 'Skip to sketch'],
  skipResult: ['Zum Ergebnis', 'Skip to result'],
  toolsLabel: ['Werkzeuge', 'Tools'],
  toolGroupLabel: ['Werkzeug', 'Tool'],
  toolSelect: ['Aus\u00adwählen', 'Select'], // UI-13: weiches Trennzeichen – am Handy mit 150 % „Aus-wählen“ statt „Auswähle|n“
  toolSelectTip: ['Auswählen und verschieben (1)', 'Select and move (1)'],
  toolNode: ['Knoten', 'Node'],
  toolNodeTip: ['Knoten setzen: Klick ins Raster (2)', 'Place nodes: click on the grid (2)'],
  toolBar: ['Stab', 'Bar'],
  toolBarTip: ['Stab: von Knoten zu Knoten ziehen oder nacheinander anklicken (3)', 'Bar: drag from node to node or click them one after another (3)'],
  toolSupport: ['Lager', 'Support'],
  toolSupportTip: ['Lager: Knoten anklicken; nochmals = Fest/Los wechseln, Alt+Klick = Seite drehen (4)', 'Support: click a node; again = switch pinned/roller, Alt+click = turn side (4)'],
  toolLoad: ['Last', 'Load'],
  toolLoadTip: ['Last: am Knoten in Wirkrichtung ziehen, Betrag danach eintippen (5)', 'Load: drag from a node in the direction of action, then type the magnitude (5)'],
  toolCut: ['Schnitt', 'Section'],
  toolCutTip: ['Ritterschnitt: 2 oder 3 Stäbe anklicken oder eine Schnittlinie ziehen (6)', 'Method of sections: click 2 or 3 bars or drag a cutting line (6)'],
  zoomLabel: ['Zoom', 'Zoom'],
  zoomOut: ['Verkleinern', 'Zoom out'],
  zoomOutTip: ['Verkleinern (Mausrad)', 'Zoom out (mouse wheel)'],
  zoomIn: ['Vergrössern', 'Zoom in'],
  zoomInTip: ['Vergrössern (Mausrad)', 'Zoom in (mouse wheel)'],
  fit: ['Einpassen', 'Fit'],
  fitTip: ['Ganzes Fachwerk zeigen', 'Show the whole truss'],
  snap: ['Einrasten', 'Snap'],
  snapTip: ['Beim Setzen und Ziehen am Raster und an Knoten einrasten (Alt: frei)', 'Snap to the grid and to nodes when placing and dragging (Alt: free)'],
  grid: ['Raster', 'Grid'],
  view: ['Ansicht', 'View'],
  viewTip: ['Weitere Einstellungen der Skizze', 'More settings for the sketch'],
  showValues: ['Stabkräfte an den Stäben', 'Bar forces on the bars'],
  showNames: ['Stabnamen', 'Bar names'],
  showLengths: ['Stablängen', 'Bar lengths'],
  showDims: ['Massketten', 'Dimension lines'],
  snapPoints: ['Einrasten an Knoten', 'Snap to nodes'],
  coords: ['Koordinaten am Mauszeiger', 'Coordinates at the pointer'],
  coordsTip: ['Zeigt die Lage des Mauszeigers in Metern', 'Shows the pointer position in metres'],
  pivot: ['Drehpunkt (DP)', 'Pivot'],
  pivotTip: ['Drehpunkt (DP) für die Momentensumme ΣM = 0 bei den Lagerkräften, frei wählbar', 'Pivot for the moment sum ΣM = 0 of the support reactions, freely selectable'],
  readOff: ['abgelesen (ganze kN)', 'read off (whole kN)'],
  readOffTip: ['Werte wie aus der Zeichnung abgelesen: ganze kN mit ≙', 'Values as read off the drawing: whole kN with ≙'],
  colorBy: ['Farben', 'Colours'],
  colorByForce: ['Zug/Druck', 'Tension/compression'],
  colorByBar: ['je Stab (wie Cremonaplan)', 'per bar (as in the Cremona diagram)'],
  tableLayout: ['Darstellung der Tabelle', 'Table layout'],
  tableColumns: ['Spalten', 'Columns'],
  tableColumnsTip: ['Tabelle mit den Spalten Stab | Druck | Zug, je Stab eine Zeile', 'Table with the columns bar | compression | tension, one row per bar'],
  tableRows: ['Wertetabelle', 'Value table'],
  tableRowsTip: ['Kompakte Wertetabelle: je Stabgruppe (Obergurt O, Untergurt U, Diagonalen D, Vertikalen V) eine Zeile Stäbe und eine Zeile Kräfte', 'Compact value table: for each bar group (top chord O, bottom chord U, diagonals D, verticals V) one row of bars and one row of forces'],
  highlight: ['Markierung', 'Highlight'],
  hlFrame: ['Rahmen', 'Frame'],
  hlColor: ['Farbe', 'Colour'],
  hlGlow: ['Leuchten', 'Glow'],
  hlNone: ['ohne', 'none'],
  dimRest: ['Rest abblenden', 'Fade the rest'],
  dimRestTip: ['Nicht gewählte Elemente treten zurück, solange etwas ausgewählt ist', 'Unselected elements fade while something is selected'],
  style: ['Stil', 'Style'],
  styleTip: ['Zeichenstil der Skizzen: einfach, schraffiert, Lehrbuch, Sepia oder Tusche (gilt auch für Krafteck, Cremonaplan, Ausdruck und Bild)', 'Drawing style of the sketches: simple, hatched, textbook, sepia or ink (also applies to the force polygon, Cremona diagram, printout and image)'],
  styleGroup: ['Stil der Skizze', 'Sketch style'],
  styleSimple: ['Einfach', 'Simple'],
  styleSimpleHint: ['farbige Stäbe, Wertschilder', 'coloured bars, value tags'],
  styleHatch: ['Schraffur', 'Hatching'],
  styleHatchHint: ['farbig, Druckstäbe als schraffiertes Band', 'colour, compression bars as hatched bands'],
  styleBook: ['Lehrbuch', 'Textbook'],
  styleBookHint: ['schwarzweiss, Serifenschrift', 'black and white, serif'],
  styleSepia: ['Sepia', 'Sepia'],
  styleSepiaHint: ['getöntes Papier, braune Tinte', 'tinted paper, brown ink'],
  styleAccent: ['Tusche', 'Ink'],
  styleAccentHint: ['Tragwerk schwarz, Kräfte farbig', 'structure in ink, forces in colour'],
  exportImage: ['Bild speichern', 'Save image'],
  exportTip: ['Skizze als Bild speichern (für Berichte und Abgaben)', 'Save the sketch as an image (for reports and assignments)'],
  exportPng: ['PNG – Bild für Word und Abgabe', 'PNG – image for Word and assignments'],
  exportSvg: ['SVG – Vektor, beliebig gross', 'SVG – vector, any size'],
  selectionHint: ['Entf löscht · Pfeiltasten verschieben · Esc hebt auf', 'Del deletes · arrow keys move · Esc clears'],
  figureAria: ['Skizze des Fachwerks. Pfeiltasten verschieben die Auswahl (auch aus den Eingabetabellen), Entf löscht sie, Esc hebt sie auf, Tasten 1 bis 6 wählen das Werkzeug.', 'Sketch of the truss. Arrow keys move the selection (also from the input tables), Del deletes it, Esc clears it, keys 1 to 6 choose the tool.'],
  dragHelpSummary: ['Bedienung: zeichnen, wählen, Tasten', 'How to use: draw, select, keys'],
  // Bedienhinweise als kurze Liste in drei Gruppen (X-21); je Zeile ein Eintrag, getrennt mit \n (helpHtml)
  helpMouse: ['Maus', 'Mouse'],
  helpMouseList: ['Knoten: Klick ins Raster setzt einen Knoten\nStab: von Knoten zu Knoten ziehen oder nacheinander anklicken; im Leeren entsteht ein Knoten\nLager: Knoten anklicken – nochmals: Fest/Los, Alt+Klick: Seite drehen\nLast: am Knoten in Wirkrichtung ziehen, dann den Betrag eintippen\nSchnitt: 2 oder 3 Stäbe anklicken oder eine Linie quer durchs Fachwerk ziehen\nAuswählen: Klick wählt, Strg+Klick oder Strg+Ziehen wählt mehrere, Knoten ziehen verschiebt\nAlt: frei ziehen ohne Einrasten · Umschalttaste: nur waagrecht oder senkrecht\nMausrad: zoomen · leere Fläche oder mittlere Maustaste ziehen: Ansicht verschieben',
    'Node: a click on the grid places a node\nBar: drag from node to node or click them one after another; a node appears in empty space\nSupport: click a node – again: pinned/roller, Alt+click: turn side\nLoad: drag from a node in the direction of action, then type the magnitude\nSection: click 2 or 3 bars or drag a line across the truss\nSelect: a click selects, Ctrl+click or Ctrl+drag selects several, dragging a node moves it\nAlt: drag freely without snapping · Shift: only horizontally or vertically\nMouse wheel: zoom · drag empty space or with the middle button: pan the view'],
  helpKeys: ['Tastatur', 'Keyboard'],
  helpKeysList: ['1 bis 6: Werkzeug wählen\nStrg+Z / Strg+Y: rückgängig / wiederholen\nEsc: Auswahl aufheben\nEntf: Auswahl löschen (Fokus in der Skizze)\nPfeiltasten: Auswahl verschieben, mit Umschalttaste in grossen Schritten\nStrg+S: speichern (.json)',
    '1 to 6: choose the tool\nCtrl+Z / Ctrl+Y: undo / redo\nEsc: clear the selection\nDel: delete the selection (focus in the sketch)\nArrow keys: move the selection, with Shift in large steps\nCtrl+S: save (.json)'],
  helpTouch: ['Handy', 'Phone'],
  helpTouchList: ['Werkzeug oben wählen, dann in die Skizze tippen oder ziehen\nZwei Finger: zoomen und verschieben · + − Einpassen: Ansicht\n☰ Menü: Neu, Link, Speichern, Öffnen, Drucken',
    'Choose a tool above, then tap or drag in the sketch\nTwo fingers: zoom and pan · + − Fit: view\n☰ Menu: new, link, save, open, print'],
  forcesTitle: ['Stabkräfte und Lagerkräfte', 'Bar forces and support reactions'],
  polygonTitle: ['Krafteck und Cremonaplan', 'Force polygon and Cremona diagram'],
  polygonModeNode: ['Krafteck je Knoten', 'Force polygon per node'],
  polygonModeCremona: ['Cremonaplan', 'Cremona diagram'],
  polygonNode: ['Knoten', 'Node'],
  polygonNodeHighlight: ['Hervorheben: Knoten', 'Highlight: node'],
  polygonSense: ['Umlaufsinn', 'Sense of rotation'],
  senseCw: ['im Uhrzeigersinn ↻', 'clockwise ↻'],
  senseCcw: ['gegen den Uhrzeigersinn ↺', 'anticlockwise ↺'],
  variantOpen: ['Andere Reihenfolge …', 'Other order …'],
  variantOpenTip: ['Die Kräfte in anderer Reihenfolge aneinanderreihen: Figuren ohne Überschneidung, die offensten zuerst', 'Chain the forces in another order: figures without overlaps, the most open first'],
  variantHelp: ['Die Kräfte am Knoten heben sich auf, darum schliesst das Krafteck in jeder Reihenfolge. Hier stehen Reihenfolgen, bei denen sich nichts überschneidet, die offensten zuerst. Ein Klick übernimmt die Figur.', 'The forces at the node cancel out, so the force polygon closes in any order. Here are orders in which nothing overlaps, the most open first. Click a figure to use it.'],
  variantClose: ['Schliessen', 'Close'],
  ritterTitle: ['Ritterschnitt', 'Method of sections (Ritter)'],
  ritterHelp: ['Werkzeug „Schnitt“ wählen, dann 2 oder 3 Stäbe anklicken oder eine Linie quer durchs Fachwerk ziehen. Der Schnitt teilt das Fachwerk in zwei Teile; je Teil gelten ΣH = 0, ΣV = 0 und ΣM = 0.', 'Choose the “Section” tool, then click 2 or 3 bars or drag a line across the truss. The section splits the truss into two parts; for each part ΣH = 0, ΣV = 0 and ΣM = 0 hold.'],
  solutionTitle: ['Lösungsweg', 'Worked solution'],
  methodLabel: ['Verfahren', 'Method'],
  polygonModeLabel: ['Krafteck oder Cremonaplan', 'Force polygon or Cremona diagram'],
  methodJoints: ['Einsetzen', 'Substitution'],
  methodJointsTip: ['Knotenverfahren: an jedem Knoten ΣH = 0 und ΣV = 0, die zweite Unbekannte durch Einsetzen', 'Method of joints: ΣH = 0 and ΣV = 0 at each node, the second unknown by substitution'],
  methodCramer: ['Cramer', 'Cramer'],
  methodCramerTip: ['Knotenverfahren: an jedem Knoten ΣH = 0 und ΣV = 0 als 2×2-Gleichungssystem, gelöst mit der Cramer’schen Regel (Determinanten)', 'Method of joints: ΣH = 0 and ΣV = 0 at each node as a 2×2 system of equations, solved with Cramer’s rule (determinants)'],
  methodRitter: ['Ritter', 'Ritter'],
  methodRitterTip: ['Ritterschnitt: das Fachwerk gedanklich durch zwei oder drei Stäbe schneiden und die Stabkräfte mit Momentensummen direkt bestimmen; die übrigen Stäbe am Knoten', 'Method of sections: cut the truss through two or three bars and find their forces directly from moment sums; the remaining bars at the nodes'],
  selfCheck: ['Eigene Lösung prüfen', 'Check your own solution'],
  selfCheckHelp: ['Werte aus deiner Handrechnung eintragen (leer lassen, was du nicht prüfen willst). Lagerkräfte: x nach rechts, z nach oben positiv. Stabkräfte: Zug positiv, Druck negativ.', 'Enter the values from your hand calculation (leave empty what you do not want to check). Support reactions: x to the right, z upwards positive. Bar forces: tension positive, compression negative.'],
  selfCheckRun: ['Prüfen', 'Check'],
  selfCheckShow: ['Lösung zeigen', 'Show solution'],
  selfCheckClear: ['Leeren', 'Clear'],
  footerText: ['Ebene Fachwerke aus Pendelstäben mit Einzelkräften an den Knoten: Gleichgewicht ΣH = 0, ΣV = 0 und ΣM = 0, Knotenverfahren, Ritterschnitt, Krafteck und Cremonaplan. Zug positiv, Druck negativ. Lernhilfe ohne Gewähr.', 'Plane trusses of pin-jointed bars with point loads at the nodes: equilibrium ΣH = 0, ΣV = 0 and ΣM = 0, method of joints, method of sections, force polygon and Cremona diagram. Tension positive, compression negative. Learning aid, no warranty.'],
  footerTests: ['Selbsttest', 'Self-test'],
  footerTestsTip: ['Selbsttest: Rechenkern, Beispiele und Oberfläche nachgerechnet', 'Self-test: recalculates the core, the examples and the interface'],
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

// ---------------------------------------------------------------- Lastrichtung

// Wie im Kurs: senkrecht/waagrecht oder schräg mit Pfeil (Quadrant) und Winkel α zur Horizontalen (0° … 90°).
// Gespeichert wird immer die Wirkrichtung angle (ab +x im Gegenuhrzeigersinn, 270 = ↓).
export const DIRECTIONS = [['down', '↓', 270], ['up', '↑', 90], ['right', '→', 0], ['left', '←', 180]];
export const QUADRANTS = [['se', '↘'], ['sw', '↙'], ['ne', '↗'], ['nw', '↖']];

// 'down' | 'up' | 'right' | 'left' | 'ne' | 'nw' | 'sw' | 'se'
export function directionOf(angle) {
  const a = normAngle(angle);
  const hit = DIRECTIONS.find(([, , value]) => Math.abs(a - value) < 1e-9);
  if (hit) return hit[0];
  if (a < 90) return 'ne';
  if (a < 180) return 'nw';
  if (a < 270) return 'sw';
  return 'se';
}

export const isOblique = (dir) => QUADRANTS.some(([id]) => id === dir);

// Winkel zur Horizontalen (0° … 90°)
export function alphaOf(angle) {
  const a = normAngle(angle);
  if (a <= 90) return a;
  if (a <= 180) return 180 - a;
  if (a <= 270) return a - 180;
  return 360 - a;
}

// Wirkrichtung aus Richtung (↓ ↑ → ← oder Quadrant) und α zur Horizontalen
export function angleFrom(dir, alpha = 45) {
  const hit = DIRECTIONS.find(([id]) => id === dir);
  if (hit) return hit[2];
  const a = Number(alpha);
  if (dir === 'ne') return normAngle(a);
  if (dir === 'nw') return normAngle(180 - a);
  if (dir === 'sw') return normAngle(180 + a);
  return normAngle(360 - a);
}

// Steigung Δx:Δz mit kleinen ganzen Zahlen (bis 12), wenn α kein runder Winkel ist (nicht auf 0.5° genau):
// 33.69° → „3:2“, 26.57° → „2:1“; 30° oder 45° bleiben Winkel. Sonst null.
export function slopeText(alpha) {
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 90) return null;
  if (Math.abs(alpha * 2 - Math.round(alpha * 2)) < 1e-6) return null;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  for (let dx = 1; dx <= 12; dx++) {
    for (let dz = 1; dz <= 12; dz++) {
      if (gcd(dx, dz) !== 1) continue;
      if (Math.abs((Math.atan2(dz, dx) * 180) / Math.PI - alpha) < 1e-7) return `${dx}:${dz}`;
    }
  }
  return null;
}

// Einheit der Zahlenfelder für den Zahlenleser (shared/format.js parseNumber/numberIssue, FW2-7): Die Einheit darf
// im Feld stehen („6.5 m“, „650 cm“ → 6.5 m, „12 kN“), eine fremde nicht („12 kN“ im Feld x → „Einheit passt nicht:
// erwartet m“). loadF: Betrag neuer Lasten in der Werkzeugleiste
export const FIELD_UNITS = { x: 'm', z: 'm', F: 'kN', alpha: '°', loadF: 'kN' };

// Eingabe α: Grad (26.55, auch „26.55°“) oder Steigung Δx:Δz wie im Raster der Prüfungsskizzen (3:2 → 33.69°).
// Leer → null, ungültig → NaN. Ein Minus in der Steigung („-3:2“) ist ungültig wie −30° (die Richtung wählt der Pfeil,
// sonst würde es still als 3:2 genommen).
export function parseAlpha(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  if (t.includes(':')) {
    const [dx, dz] = t.split(':').map((part) => parseNumber(part));
    if (!Number.isFinite(dx) || !Number.isFinite(dz) || dx < 0 || dz < 0 || (dx === 0 && dz === 0)) return NaN;
    return (Math.atan2(Math.abs(dz), Math.abs(dx)) * 180) / Math.PI;
  }
  const value = parseNumber(t, FIELD_UNITS.alpha);
  return value === null ? null : value;
}

// α-Feld der Lastentabelle: Grad von 0 bis 90 oder Steigung; leer, ungültig oder ausserhalb → NaN. Werte wie −30 oder
// 120 werden nicht still in einen anderen Quadranten umgedeutet (RE-2), die Richtung wählt der Pfeil.
export function alphaInput(text) {
  const alpha = parseAlpha(text);
  return Number.isFinite(alpha) && alpha >= 0 && alpha <= 90 ? alpha : NaN;
}

// Ein negativer Betrag dreht den Pfeil: als Betrag mit umgekehrter Richtung speichern (wie StatiCulator Web)
export function positiveLoad(load) {
  if (typeof load.F === 'number' && load.F < 0) return { ...load, F: -load.F, angle: normAngle(load.angle + 180) };
  return load;
}

// ---------------------------------------------------------------- Verfahren des Lösungswegs

// 'joints' (Knotenverfahren mit Einsetzen, Kurs) | 'cramer' (2×2 mit Cramer, Desktop) | 'ritter' (zuerst Ritterschnitte)
export const METHODS = ['joints', 'cramer', 'ritter'];
export const normalizeMethod = (value) => (METHODS.includes(value) ? value : 'joints');

export function methodName(method) {
  return {
    joints: L('Knotenverfahren mit Einsetzen', 'method of joints with substitution'),
    cramer: L('Knotenverfahren mit Cramer’scher Regel', 'method of joints with Cramer’s rule'),
    ritter: L('Ritterschnitte, übrige Stäbe am Knoten', 'method of sections, remaining bars at the nodes'),
  }[normalizeMethod(method)];
}

// Optionen für solution.js renderSolution aus dem Zustand der Seite (rein, getestet in tests-ui.js)
export function solutionOptions({ decimals = 2, view = {}, cut = {} } = {}, { explain = false, lang: language = 'de' } = {}) {
  const bars = Array.isArray(cut.bars) ? cut.bars : [];
  const ready = bars.length === 2 || bars.length === 3;
  return {
    decimals, roman: !!view.roman, explain, nullCheck: view.nullCheck !== false, lang: language,
    method: normalizeMethod(view.method),
    colorBy: view.colorBy === 'bar' ? 'bar' : 'sign',
    // gewählter Drehpunkt (Lagerbuchstabe): der Plan ist schon damit gerechnet, solution.js plant nicht neu um A
    pivot: typeof view.pivot === 'string' && view.pivot ? view.pivot : undefined,
    cut: ready ? bars.slice() : null,
    cutNumber: ready ? cut.number || 1 : null,
  };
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

// Link-Inhalt: { v: 1, model, cut? } – cut sind die Stäbe des gewählten Ritterschnitts
export function encodeLink(model, { cut = [], method = 'joints' } = {}) {
  const payload = { v: 1, model };
  if (cut && cut.length) payload.cut = cut;
  if (normalizeMethod(method) !== 'joints') payload.method = normalizeMethod(method);
  return toBase64Url(JSON.stringify(payload));
}

export function decodeLink(text) {
  const data = JSON.parse(fromBase64Url(text));
  const model = sanitizeModel(data && (data.model || data));
  if (!model) throw new Error('notModel');
  const ids = new Set(model.bars.map((b) => b.id));
  const cut = Array.isArray(data.cut) ? data.cut.filter((id) => ids.has(id)).slice(0, 3) : [];
  // alte Links ohne Verfahren: Knotenverfahren mit Einsetzen
  return { model, cut, method: normalizeMethod(data.method) };
}

// ---------------------------------------------------------------- Dateien

export function fileKind(name) {
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  return '';
}

// Text einer Datei lesen: .json von Fachwerker Web ({ app, v, model } oder nur das Modell). Liefert { model };
// wirft Error('notJson' | 'notModel'). Dateien anderer Programme (z. B. .bb2d) haben kein Modell → notModel.
export function parseModelFile(text) {
  let data;
  try {
    data = JSON.parse(String(text).replace(/^﻿/, '').trim());
  } catch {
    throw new Error('notJson');
  }
  const raw = data && typeof data === 'object' && data.model ? data.model : data;
  const model = sanitizeModel(raw);
  if (!model) throw new Error('notModel');
  return { model };
}

export function fileBaseName(title) {
  const base = String(title || '').trim().replace(/[^\wäöüÄÖÜéèàç.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  return base || L('fachwerk', 'truss');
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

  // Schrittgrenze: die nächste Änderung wird ein eigener Schritt (nach dem Laden eines Fachwerks, Richtungswechsel
  // beim Verschieben mit den Pfeiltasten)
  boundary() {
    this.lastChange = -Infinity;
    this.lastKey = null;
  }

  get canRedo() { return this.redoList.length > 0; }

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

// Schnappschuss zurück in ein Modell: ungültige Zahlen (beim Tippen NaN, im JSON null) bleiben ungültig statt
// die Zeile zu verlieren
export function reviveSnapshot(text) {
  const data = JSON.parse(text);
  const num = (v) => (typeof v === 'number' ? v : NaN);
  const model = data.model;
  model.nodes = model.nodes.map((n) => ({ ...n, x: num(n.x), z: num(n.z) }));
  model.loads = model.loads.map((l) => ({ ...l, F: num(l.F), angle: num(l.angle) }));
  return { model, exampleId: typeof data.exampleId === 'string' ? data.exampleId : '' };
}

// ---------------------------------------------------------------- Zuletzt

// Schlüssel für „Zuletzt“: dasselbe Fachwerk, nur als Ganzes verschoben, gilt als dasselbe Fachwerk
export function systemKey(model) {
  const xs = model.nodes.map((n) => n.x);
  const zs = model.nodes.map((n) => n.z);
  if (!xs.length || ![...xs, ...zs].every(Number.isFinite)) return modelKey(model);
  const minX = Math.min(...xs);
  const minZ = Math.min(...zs);
  return modelKey({ ...model, nodes: model.nodes.map((n) => ({ ...n, x: n.x - minX, z: n.z - minZ })) });
}

// Rückmeldung nach dem Speichern wie in den anderen Apps (X-11): „Als „Name.json“ gespeichert.“
export function savedText(fileName) {
  return L(`Als „${fileName}“ gespeichert.`, `Saved as “${fileName}”.`);
}

export function agoText(time, now = Date.now()) {
  const minutes = Math.round((now - time) / 60000);
  if (minutes < 1) return L('gerade eben', 'just now');
  if (minutes < 60) return L(`vor ${minutes} min`, `${minutes} min ago`);
  const hours = Math.round(minutes / 60);
  if (hours < 24) return L(`vor ${hours} h`, `${hours} h ago`);
  const days = Math.round(hours / 24);
  return days === 1 ? L('gestern', 'yesterday') : L(`vor ${days} Tagen`, `${days} days ago`);
}

// ---------------------------------------------------------------- Beispiele im Menü

// Gruppen in der Reihenfolge von examples.js (Fachwerkträger, Einfache Systeme, Kleine Fachwerke, Kragfachwerke, Sonderfall), ohne hidden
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

// ---------------------------------------------------------------- Ergebnisse als HTML (ohne DOM)

const nodeName = (model, id, roman) => nodeLabel(model, id, { roman });

// Stabname als HTML mit tiefgestelltem Index wie in Skizze und Lösungsweg: „O1“ → O<sub>1</sub>, „D1'“ → D′<sub>1</sub>
// (Strich direkt am Buchstaben), „S12“ → S<sub>12</sub>; anderes bleibt Text (32, Gurt)
export function htmlBarName(name) {
  const text = String(name ?? '');
  const m = /^([A-Za-z]+)_?\{?(\d+)\}?(['′’]*)$/.exec(text.trim());
  if (!m) return escapeHtml(text);
  return `${escapeHtml(m[1])}${'′'.repeat(m[3].length)}<sub>${m[2]}</sub>`;
}

// Reihenfolge wie in den Kurstabellen: Obergurt O, Untergurt U, Diagonalen D, Vertikalen V, dann der Rest
// (in Eingabereihenfolge); innerhalb der Gruppe nach Nummer, der gestrichene Stab (O1′) nach dem ungestrichenen.
export const BAR_GROUPS = ['O', 'U', 'D', 'V'];
export function barGroup(name) {
  const m = /^([OUDV])_?\{?(\d+)\}?(['′’]*)$/i.exec(String(name || '').trim());
  return m ? { group: m[1].toUpperCase(), index: Number(m[2]), prime: m[3].length } : null;
}

export function sortedBars(model) {
  const list = model.bars.map((bar, i) => ({ bar, i, g: barGroup(bar.name) }));
  const rank = (e) => (e.g ? BAR_GROUPS.indexOf(e.g.group) : BAR_GROUPS.length);
  return list.sort((p, q) => rank(p) - rank(q) || (p.g && q.g ? p.g.index - q.g.index || p.g.prime - q.g.prime : 0) || p.i - q.i);
}

// Ein Wert, der auf die eingestellten Dezimalen 0 ergibt (Anzeige „0.00“ ohne Pfeil bei Lagerkräften)
export function isZeroShown(value, decimals) {
  return Number.isFinite(value) && Math.abs(value) < 0.5 * Math.pow(10, -decimals);
}
// Nullstab nur bei echter 0 (RE-1, Entscheid 14.12.2026; ersetzt Desktop-Fix L5): Der Rechenkern setzt Werte unter
// 1e−12 · Kraftmassstab genau auf 0. Eine Kraft, die nur gerundet 0 ergibt, steht als 0 in der Zug- bzw. Druckspalte.
export const isZeroBar = (value) => value === 0;

// Tabelle „Stab | Druck [kN] | Zug [kN] | Länge [m]“ wie im Kursskript, dazu die Lagerkräfte
// Kräfte mit Tausendertrennung (grouped: schmales Leerzeichen ab 1 000, echtes Minus; FW2-20 wie BS2-16)
export function forcesHtml(model, result, { decimals = 2, roman = false, layout = 'columns', colorBy = 'sign' } = {}) {
  if (!model.bars.length) return `<p class="fw-empty">${escapeHtml(L('Noch keine Stäbe.', 'No bars yet.'))}</p>`;
  const ok = result && result.ok;
  const nodes = nodeMap(model);
  const order = sortedBars(model);
  const swatch = (i) => (colorBy === 'bar' ? `<span class="fw-bar-swatch" style="--fw-swatch:${barColor(i)};--fw-swatch-dark:${barColorDark(i)}" aria-hidden="true"></span>` : '');
  let html;
  if (layout === 'rows') {
    // Wertetabelle wie in den Lernaufgaben: je Gruppe O, U, D, V eine Zeile Stab und eine Zeile Stabkraft
    const groups = [...BAR_GROUPS, ''].map((key) => ({ key, items: order.filter((e) => (e.g ? e.g.group : '') === key) })).filter((g) => g.items.length);
    const groupName = { O: L('Obergurt', 'Top chord'), U: L('Untergurt', 'Bottom chord'), D: L('Diagonalen', 'Diagonals'), V: L('Vertikalen', 'Verticals'), '': groups.length > 1 ? L('Weitere Stäbe', 'Other bars') : L('Stäbe', 'Bars') };
    html = groups.map((g) => {
      const names = g.items.map((e) => `<th scope="col" data-ref="A:${e.bar.id}">${swatch(e.i)}${htmlBarName(barLabel(model, e.bar.id))}</th>`).join('');
      const values = g.items.map((e) => {
        const N = ok ? result.N[e.i] : NaN;
        const cls = !ok || !Number.isFinite(N) ? 'fw-none' : isZeroBar(N) ? 'fw-zero' : N < 0 ? 'fw-c' : 'fw-t';
        const text = !ok || !Number.isFinite(N) ? '–' : isZeroBar(N) ? '0' : isZeroShown(N, decimals) ? `${N < 0 ? '−' : ''}${fixed(0, decimals)}` : grouped(N, decimals);
        return `<td class="num ${cls}" data-ref="A:${e.bar.id}">${text}</td>`;
      }).join('');
      return `<div class="fw-table-wrap"><table class="fw-forces-table fw-rows"><caption>${escapeHtml(groupName[g.key])}</caption><tbody>`
        + `<tr><th scope="row">${escapeHtml(L('Stab', 'Bar'))}</th>${names}</tr><tr><th scope="row">${escapeHtml(L('Stabkraft', 'Bar force'))} [kN]</th>${values}</tr></tbody></table></div>`;
    }).join('') + `<p class="fw-note">${escapeHtml(L('Zug positiv, Druck negativ (−), Nullstab 0.', 'Tension positive, compression negative (−), zero-force bar 0.'))}</p>`;
  } else {
    const rows = order.map(({ bar, i }) => {
      const g = barGeometry(model, bar, nodes);
      const N = ok ? result.N[i] : NaN;
      const ends = `${nodeName(model, bar.a, roman)}–${nodeName(model, bar.b, roman)}`;
      let cells;
      // ohne Lösung: Platzhalter gedämpft, nicht in der Farbe von Druck bzw. Zug (sähe nach einem Wert aus)
      if (!ok || !Number.isFinite(N)) cells = '<td class="num fw-none">–</td><td class="num fw-none">–</td>';
      else if (isZeroBar(N)) cells = `<td class="num fw-zero" colspan="2">0 <span class="fw-zero-note">(${escapeHtml(L('Nullstab', 'zero-force bar'))})</span></td>`;
      else if (N < 0) cells = `<td class="num fw-c">${grouped(-N, decimals)}</td><td class="num fw-t"></td>`;
      else cells = `<td class="num fw-c"></td><td class="num fw-t">${grouped(N, decimals)}</td>`;
      return `<tr data-ref="A:${bar.id}"><th scope="row">${swatch(i)}<span class="fw-bar-name">${htmlBarName(barLabel(model, bar.id))}</span> <span class="fw-ends">${escapeHtml(ends)}</span></th>${cells}<td class="num fw-len">${g && Number.isFinite(g.L) ? grouped(g.L, Math.max(2, Math.min(3, decimals))) : '–'}</td></tr>`;
    });
    const head = `<thead><tr><th scope="col">${escapeHtml(L('Stab', 'Bar'))}</th><th scope="col" class="num fw-c">${escapeHtml(L('Druck', 'Compression'))} [kN]</th><th scope="col" class="num fw-t">${escapeHtml(L('Zug', 'Tension'))} [kN]</th><th scope="col" class="num">${escapeHtml(L('Länge', 'Length'))} [m]</th></tr></thead>`;
    html = `<div class="fw-table-wrap"><table class="fw-forces-table">${head}<tbody>${rows.join('')}</tbody></table></div>`;
  }
  if (model.supports.length) {
    const letters = supportLetters(model);
    const cell = (value, active, pos, neg) => {
      if (!active) return '<td class="num fw-na">–</td>';
      if (!ok || !Number.isFinite(value)) return '<td class="num fw-none">–</td>';
      if (isZeroShown(value, decimals)) return `<td class="num">${fixed(0, decimals)}</td>`;
      return `<td class="num">${grouped(Math.abs(value), decimals)} <span class="fw-dir">${value > 0 ? pos : neg}</span></td>`;
    };
    const kindName = (s) => (s.kind === 'fest' ? L('Festlager', 'pinned') : L('Loslager', 'roller'));
    const supportRows = model.supports.map((s, i) => {
      const r = ok ? result.reactions[i] : null;
      return `<tr data-ref="S:${i}"><th scope="row"><span class="fw-bar-name">${escapeHtml(letters[i])}</span> <span class="fw-ends">${escapeHtml(L('Knoten', 'node'))}\u00a0${escapeHtml(nodeName(model, s.node, roman))}\u00a0· ${escapeHtml(kindName(s))}</span></th>`
        + `${cell(r && r.rx, reactsX(s), '→', '←')}${cell(r && r.rz, reactsZ(s), '↑', '↓')}</tr>`;
    });
    html += `<div class="fw-table-wrap"><table class="fw-forces-table fw-reactions"><thead><tr><th scope="col">${escapeHtml(L('Lager', 'Support'))}</th><th scope="col" class="num">${escapeHtml(L('Waagrecht', 'Horizontal'))} [kN]</th><th scope="col" class="num">${escapeHtml(L('Senkrecht', 'Vertical'))} [kN]</th></tr></thead><tbody>${supportRows.join('')}</tbody></table></div>`;
    html += `<p class="fw-note">${escapeHtml(L('Lagerkräfte als Betrag mit Pfeil in Wirkrichtung auf das Fachwerk. Stabkräfte: Druck drückt auf den Knoten, Zug zieht am Knoten.', 'Support reactions as magnitude with an arrow in the direction acting on the truss. Bar forces: compression pushes on the node, tension pulls on the node.'))}</p>`;
  }
  return html;
}

// Ergebnis eines Ritterschnitts (ritter.js ritterCut) als Schritte: je Stab eine Gleichung mit einer Unbekannten
// (ΣM um den Ritterpunkt bzw. ΣV/ΣH bei parallelen Gurten), dazu der gerechnete Teil. Drehsinn im Uhrzeigersinn +.
export function ritterHtml(model, result, cut, { decimals = 2, roman = false } = {}) {
  const d = decimals;
  const n = (v) => fixed(Math.abs(v), d);
  const sgn = (v, first) => (v < 0 ? '-' : first ? '' : '+');
  const part = cut.sides && cut.sides[cut.side];
  const order = new Map(model.nodes.map((node, i) => [node.id, i]));
  const partNodes = part ? [...part.nodes].sort((p, q) => order.get(p) - order.get(q)).map((id) => nodeName(model, id, roman)).join(', ') : '';
  // Knotenname in TeX: Zahl bleibt Zahl, römisch aufrecht, sonst wie ein Stabname (K1 → K_{1})
  const nodeTex = (id) => {
    const name = nodeName(model, id, roman);
    return /^\d+$/.test(name) ? name : /^[IVXLCDM]+$/.test(name) ? `\\mathrm{${name}}` : texLabel(name);
  };
  const kN = unit('kN');
  const m = unit('m');
  const out = [];
  out.push(`<p class="fw-note">${escapeHtml(L(`Gerechnet am Teil mit den Knoten ${partNodes} (in der Skizze violett unterlegt). Zug angesetzt: Ein negatives Ergebnis heisst Druck. Momente im Uhrzeigersinn positiv (↻).`, `Calculated on the part with nodes ${partNodes} (shaded violet in the sketch). Tension assumed: a negative result means compression. Moments clockwise positive (↻).`))}</p>`);
  cut.equations.forEach((e, k) => {
    const bar = e.unknown ? e.unknown.bar : cut.bars[k];
    const S = texLabel(barLabel(model, bar));
    const value = (cut.values.find((v) => v.bar === bar) || {}).value ?? e.value;
    const terms = (e.terms || []).filter((t) => Math.abs(e.type === 'M' ? t.moment : t.value) > 1e-12);
    let head;
    let body;
    if (e.type === 'M') {
      const point = e.point && e.point.node !== null && e.point.node !== undefined
        ? nodeTex(e.point.node)
        : 'R';
      head = L(`${barLabel(model, bar)} aus ΣM = 0 um ${e.point && e.point.node !== null && e.point.node !== undefined ? `Knoten ${nodeName(model, e.point.node, roman)}` : 'den Ritterpunkt R'}`, `${barLabel(model, bar)} from ΣM = 0 about ${e.point && e.point.node !== null && e.point.node !== undefined ? `node ${nodeName(model, e.point.node, roman)}` : 'the Ritter point R'}`);
      const parts = terms.map((t, i) => `${sgn(t.moment, i === 0)} ${n(t.force)}${kN}\\cdot ${n(t.lever)}${m}`);
      const c = e.unknown.coef;
      parts.push(`${sgn(c, !parts.length)} ${S}\\cdot ${n(c)}${m}`);
      body = `\\Sigma M_{(${point})} = 0:\\quad ${parts.join(' ')} = 0`;
    } else {
      const axis = e.type === 'V' ? 'V' : e.type === 'H' ? 'H' : 'F_{\\perp}';
      head = L(`${barLabel(model, bar)} aus Σ${e.type === 'P' ? 'F⊥' : e.type} = 0 (die anderen zwei Stäbe sind parallel)`, `${barLabel(model, bar)} from Σ${e.type === 'P' ? 'F⊥' : e.type} = 0 (the other two bars are parallel)`);
      const parts = terms.map((t, i) => `${sgn(t.value, i === 0)} ${n(t.value)}${kN}`);
      const c = e.unknown.coef;
      parts.push(`${sgn(c, !parts.length)} ${Math.abs(Math.abs(c) - 1) < 1e-12 ? '' : `${fixed(Math.abs(c), 4)}\\cdot `}${S}`);
      body = `\\Sigma ${axis} = 0:\\quad ${parts.join(' ')} = 0`;
    }
    const kind = isZeroBar(value) ? L('Nullstab', 'zero-force bar') : value > 0 ? L('Zug', 'tension') : L('Druck', 'compression');
    const shown = isZeroShown(value, d) ? fixed(0, d) : fixed(value, d);
    // Zahlen ab 1 000 mit Tausendertrennung „\,“ wie im Lösungsweg (model.js groupTex)
    out.push(step(k + 1, escapeHtml(head), '', eq(groupTex(body)) + res(groupTex(`${S} = ${underlined(`${shown}${unit('kN')}`)}\\quad\\text{(${kind})}`))));
  });
  return out.join('');
}

// Ist eine Bewegung (truss-core mechanism.modes[i]: [{ node, ux, uz }], fehlende Knoten in Ruhe) die Bewegung eines
// starren Körpers, u = t + ω × r für alle Knoten?
export function rigidMode(model, mode) {
  const u = new Map(mode.map((m) => [m.node, [m.ux, m.uz]]));
  const pts = model.nodes.filter((n) => Number.isFinite(n.x) && Number.isFinite(n.z)).map((n) => ({ x: n.x, z: n.z, u: u.get(n.id) || [0, 0] }));
  if (pts.length < 2) return false;
  const a = pts[0];
  const b = pts.reduce((best, p) => (Math.hypot(p.x - a.x, p.z - a.z) > Math.hypot(best.x - a.x, best.z - a.z) ? p : best), pts[1]);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d2 = dx * dx + dz * dz;
  if (d2 < 1e-12) return false;
  // ω aus zwei Punkten: Δu = ω × Δr (z nach oben: ux = −ω·z, uz = ω·x)
  const w = ((b.u[1] - a.u[1]) * dx - (b.u[0] - a.u[0]) * dz) / d2;
  const tx = a.u[0] + w * a.z;
  const tz = a.u[1] - w * a.x;
  const scale = Math.max(1e-12, ...pts.map((p) => Math.hypot(p.u[0], p.u[1])));
  return pts.every((p) => Math.hypot(tx - w * p.z - p.u[0], tz + w * p.x - p.u[1]) < 1e-6 * scale);
}

// Einzahl oder Mehrzahl mit Zahl: plural(1, 'Stab', 'Stäbe') → „1 Stab“
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Aufbau-Hinweise (leeres Fachwerk, noch keine Stäbe, noch kein Lager): kein Fehler, sondern der nächste Schritt
const HINT_CODES = ['noNodes', 'noBars', 'noSupport'];

// Meldungen der Rechnung mit Namen statt IDs:
// { status: { ok, warn, hint, text }, errors: [text], hints: [text], warnings: [text] }
// status ist immer eine Zeile (Ergebniskopf); die ausführlichen Texte stehen unter der Skizze.
export function resultTexts(model, result, { roman = true, decimals = 2 } = {}) {
  const names = (ids, fn) => ids.map(fn);
  const enrich = (message) => {
    const params = { ...(message.params || {}) };
    if ((message.code === 'mechanism' || message.code === 'mechanismUnloaded') && result.mechanism) params.nodes = names(result.mechanism.nodes, (id) => nodeName(model, id, roman));
    return { code: message.code, params };
  };
  const errors = result.errors.filter((m) => !HINT_CODES.includes(m.code)).map((m) => messageText(enrich(m)));
  const hints = result.errors.filter((m) => HINT_CODES.includes(m.code)).map((m) => messageText(enrich(m)));
  const warnings = result.warnings.map((m) => messageText(enrich(m)));
  const { k, s, r } = result;
  // Lasten unter der Anzeigegenauigkeit: alle Kräfte runden auf 0 und heissen Nullstab (gewollt, aber ohne Hinweis rätselhaft)
  const maxLoad = Math.max(0, ...model.loads.map((l) => Math.abs(l.F)).filter(Number.isFinite));
  const d = Number.isInteger(decimals) ? Math.min(4, Math.max(0, decimals)) : 2;
  if (result.ok && maxLoad > 0 && maxLoad < Math.pow(10, -d)) {
    const step = fixed(Math.pow(10, -d), d);
    hints.push(d < 4
      ? L(`Alle Lasten sind kleiner als ${step} kN: Mit ${d} Dezimalstellen runden die Kräfte auf 0 (Zug und Druck stehen trotzdem in ihrer Spalte). Unter „Darstellung und Rechnung“ mehr Dezimalstellen wählen.`,
        `All loads are smaller than ${step} kN: with ${d} decimals the forces round to 0 (tension and compression still appear in their columns). Choose more decimals under “Display and calculation”.`)
      : L(`Alle Lasten sind kleiner als ${step} kN: Auch mit ${d} Dezimalstellen runden die Kräfte auf 0 (Zug und Druck stehen trotzdem in ihrer Spalte).`,
        `All loads are smaller than ${step} kN: even with ${d} decimals the forces round to 0 (tension and compression still appear in their columns).`));
  }
  if (result.status === 'unstable' && result.mechanism && result.mechanism.nodes.length) {
    const moving = names(result.mechanism.nodes, (id) => nodeName(model, id, roman)).join(', ');
    // bewegt sich das ganze Fachwerk als starrer Körper (Drehung um einen Punkt oder Verschiebung), ist es in sich
    // starr und nur die Lagerung verschieblich
    if (r >= 3 && result.mechanism.modes.length === 1 && rigidMode(model, result.mechanism.modes[0])) {
      // steht schon als Fehler „Die Lager halten das Fachwerk nicht …“ oben (mit Abhilfe): kein zweiter Kasten (TX-19)
      if (!(result.errors || []).some((e) => e && e.code === 'supportsMechanism')) warnings.unshift(L('Das Fachwerk ist in sich starr, aber die Lagerung hält es nicht: Die Wirkungslinien der Lagerkräfte schneiden sich in einem Punkt oder sind parallel – das Fachwerk kann sich als Ganzes drehen oder verschieben. Ein Lager versetzen oder anders ausrichten.',
        'The truss itself is rigid, but the supports do not hold it: the lines of action of the support reactions meet in one point or are parallel – the truss can rotate or shift as a whole. Move a support or turn it.'));
    } else {
      warnings.unshift(L(`Bewegliche Knoten: ${moving} – in der Skizze markiert. Ein Stab oder eine Lagerkomponente fehlt dort, oder Stäbe liegen auf einer Geraden.`,
        `Movable nodes: ${moving} – marked in the sketch. A bar or a support component is missing there, or bars lie on one straight line.`));
    }
  }
  if (result.status === 'indeterminate' && result.redundant && result.redundant.bars.length) {
    const redundantBars = names(result.redundant.bars, (id) => barLabel(model, id)).join(', ');
    // TX-6: ein einziger Kandidat in der Einzahl
    warnings.unshift(result.redundant.bars.length === 1
      ? L(`Überzählig ist der Stab ${redundantBars}. Ihn entfernen (oder ein Lager lösen), dann ist das Fachwerk statisch bestimmt.`,
        `Bar ${redundantBars} is redundant. Remove it (or release a support), then the truss is statically determinate.`)
      : L(`Überzählig sind Stäbe aus diesem Teil: ${redundantBars}. Einen davon entfernen (oder ein Lager lösen), dann ist das Fachwerk statisch bestimmt.`,
        `The redundant bars are among: ${redundantBars}. Remove one of them (or release a support), then the truss is statically determinate.`));
  }
  const count = `s + r = ${s} + ${r} = ${s + r}, 2·k = ${2 * k}`;
  let status;
  if (result.ok && result.mechanism) {
    // unbelasteter Mechanismus (Kurs Kap. 4: Lager B mit nur einem senkrechten Stab, Bx = 0): lösbar, aber beweglich
    status = { ok: false, warn: true, text: L(`Beweglich, aber im Gleichgewicht: ${count}`, `Movable, but in equilibrium: ${count}`) };
  } else if (result.ok) {
    status = { ok: true, text: L(`Statisch bestimmt und stabil: s + r = ${s} + ${r} = ${s + r} = 2·k = ${2 * k}`, `Statically determinate and stable: s + r = ${s} + ${r} = ${s + r} = 2·k = ${2 * k}`) };
  } else if (result.status === 'empty' || result.status === 'noSupport') {
    const step = !model.nodes.length ? L('Nächster Schritt: Knoten setzen', 'Next step: place nodes')
      : !model.bars.length ? L('Nächster Schritt: Knoten mit Stäben verbinden', 'Next step: connect nodes with bars')
        : L('Nächster Schritt: Lager setzen', 'Next step: add supports');
    status = { ok: false, hint: true, text: step };
  } else if (result.status === 'invalid') {
    status = { ok: false, text: L('Eingabefehler – die Felder sind rot markiert', 'Input errors – the fields are marked red') };
  } else if (result.status === 'indeterminate') {
    status = { ok: false, text: L(`Statisch unbestimmt: ${count}`, `Statically indeterminate: ${count}`) };
  } else {
    status = { ok: false, text: L(`Labil: ${count}`, `Unstable: ${count}`) };
  }
  return { status, errors, hints, warnings };
}

// FW2-20: title eines Namensfelds: der ganze Name (die Spalte zeigt nur den Anfang), dahinter der Hinweis
export const named = (name, hint) => (name ? `${name} – ${hint}` : hint);
// Attribute für das Namensfeld: der Hinweis bleibt in data-hint, damit setField den Tooltip beim Tippen nachführt
const nameTitle = (name, hint) => `data-hint="${escapeHtml(hint)}" title="${escapeHtml(named(name, hint))}"`;

// X-5: Eingabefehler als ganzer Satz für den roten Kasten im Ergebniskopf (die Zeile beim Feld bleibt).
// entries aus issueEntries bzw. rejectedEntries (kept: Wert nicht übernommen, gerechnet wird mit dem bisherigen).
const ISSUE_WORDS = { node: ['Knoten', 'Node'], bar: ['Stab', 'Bar'], support: ['Lager', 'Support'], load: ['Last', 'Load'] };
export function headErrorText(entries) {
  const errors = (entries || []).filter((e) => e.level === 'error');
  if (!errors.length) return '';
  const first = errors[0];
  const word = ISSUE_WORDS[first.card] ? L(...ISSUE_WORDS[first.card]) : '';
  const what = `${word ? `${word} ` : ''}${first.name ?? ''}: ${String(first.message ?? first.text).replace(/\.\s*$/, '')}`;
  const kept = errors.every((e) => e.kept) ? L(' Gerechnet wird mit dem bisherigen Wert.', ' The previous value is used.') : '';
  // der erste Fehler steht vorn: Wird der Satz gekürzt („…“), bleibt das Wichtigste sichtbar
  if (errors.length === 1) return L(`${what} – das Feld ist rot markiert.${kept}`, `${what} – the field is marked red.${kept}`);
  const more = errors.length - 1;
  return L(`${what} – dazu ${more === 1 ? 'ein weiterer Eingabefehler' : `${more} weitere Eingabefehler`}, alle rot markiert.${kept}`,
    `${what} – plus ${more === 1 ? 'one more input error' : `${more} more input errors`}, all marked red.${kept}`);
}

// Eingabefehler je Karte mit Zeile und Feld: [{ card, ref, field, level, text, name, message }]
export function issueEntries(model, { roman = true } = {}) {
  const out = [];
  const letters = supportLetters(model);
  const entry = (card, ref, field, name, message) => ({ card, ref, field, level: 'error', text: `${name}: ${message}`, name, message });
  for (const issue of inputIssues(model)) {
    const params = { ...(issue.params || {}) };
    if (issue.code === 'nodeSame') params.otherName = nodeName(model, params.other, roman);
    if (issue.code === 'barDouble' || issue.code === 'nodeOnBar') params.otherName = barLabel(model, params.other);
    const text = messageText({ code: issue.code, params });
    if (issue.kind === 'node') out.push(entry('node', `P:${issue.id}`, issue.code === 'nodeRange' || issue.code === 'nodeCoord' ? params.field || 'x' : 'x', nodeName(model, issue.id, roman), text));
    else if (issue.kind === 'bar') out.push(entry('bar', `A:${issue.id}`, issue.code === 'barSelf' ? 'b' : 'a', barLabel(model, issue.id), text));
    else if (issue.kind === 'support') out.push(entry('support', `S:${issue.id}`, 'node', letters[issue.id] || '?', text));
    else if (issue.kind === 'load') out.push(entry('load', `L:${issue.id}`, issue.code === 'loadAngle' ? 'alpha' : issue.code === 'loadValue' || issue.code === 'loadRange' ? 'F' : 'node', loadLabel(model, issue.id), text));
  }
  // Hinweise (orange): Knoten ohne Stab, Last 0
  const used = new Set();
  model.bars.forEach((b) => { used.add(b.a); used.add(b.b); });
  if (model.bars.length) {
    for (const n of model.nodes) {
      if (!used.has(n.id)) out.push({ card: 'node', ref: `P:${n.id}`, field: 'x', level: 'warn', text: L(`${nodeName(model, n.id, roman)}: Knoten ohne Stab – er hält nichts und ist frei beweglich.`, `${nodeName(model, n.id, roman)}: node without a bar – it holds nothing and can move freely.`) });
    }
  }
  for (const l of model.loads) {
    if (l.F === 0) out.push({ card: 'load', ref: `L:${l.id}`, field: 'F', level: 'warn', text: L(`${loadLabel(model, l.id)}: Der Betrag ist 0, die Last wirkt nicht.`, `${loadLabel(model, l.id)}: the magnitude is 0, the load has no effect.`) });
  }
  return out;
}

// ---------------------------------------------------------------- Bedienhinweise (X-21)

// „Bedienung: …“ als kurze Liste in drei Gruppen Maus · Tastatur · Handy (rein, tests-ui.js)
export function helpHtml() {
  return ['helpMouse', 'helpKeys', 'helpTouch'].map((key) => `<div class="fw-help-group"><h4>${escapeHtml(T(key))}</h4><ul>`
    + T(`${key}List`).split('\n').map((line) => `<li>${escapeHtml(line)}</li>`).join('') + '</ul></div>').join('');
}

// ---------------------------------------------------------------- Tastenkürzel, die das Fachwerk ändern

// Wo Entf und Pfeiltasten wirken: in der Skizze und in den Zeilen der Eingabetabellen (Löschkreuz, „drückt/zieht“)
export const EDIT_SCOPE = '#figure, .inputs tr[data-ref]';

// FW2-1: Welche Taste ändert das Fachwerk? 'delete' (nur Entf – die Rücktaste nie, sie gehört zum Tippen und zum
// Zurückblättern), 'nudge' (Pfeiltasten) oder null. scope: Fokus in EDIT_SCOPE; field: '' (kein Feld), 'own' (Feld mit
// eigenen Pfeiltasten: Textfeld, Auswahlliste) oder 'other'; selection: Anzahl gewählter Elemente; busy: Zeichnen läuft.
export function editKey(key, { scope = false, field = '', selection = 0, busy = false } = {}) {
  if (!scope || !selection) return null;
  if (key === 'Delete') return field ? null : 'delete';
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return field === 'own' || busy ? null : 'nudge';
  return null;
}

// Rückmeldung nach dem Verschieben per Taste, wenn die Skizze nicht zu sehen ist (FW2-1)
export function nudgeText(names, dx, dz) {
  const dist = fixed(Math.abs(dx || dz), 2);
  const dir = dx > 0 ? L('nach rechts', 'to the right') : dx < 0 ? L('nach links', 'to the left') : dz > 0 ? L('nach oben', 'upwards') : L('nach unten', 'downwards');
  const one = names.length === 1;
  return L(`Knoten ${names.join(', ')} um ${dist} m ${dir} verschoben – ↶ holt ${one ? 'ihn' : 'sie'} zurück.`,
    `${one ? 'Node' : 'Nodes'} ${names.join(', ')} moved ${dist} m ${dir} – ↶ brings ${one ? 'it' : 'them'} back.`);
}

// ---------------------------------------------------------------- ab hier nur im Browser

const $ = (id) => document.getElementById(id);

const state = {
  model: null,
  exampleId: '',
  decimals: 2,
  view: {
    roman: false, nullCheck: true, grid: true, gridStep: 0.5, snap: true, snapPoints: true,
    values: true, names: true, lengths: false, dims: true, coords: false, highlight: 'frame', dim: true, colorBy: 'sign', style: DEFAULT_SKETCH_STYLE, table: 'columns', pivot: 'A', method: 'joints',
  },
  toolOptions: { supportKind: 'auto', supportSide: 'unten', loadF: 10 },
  tool: 'select',
  selection: [],
  selectionSource: '',
  hover: null,
  hoverSource: '',
  zoom: null,
  drawFit: null,
  frame: null,
  last: null,
  cut: { bars: [], line: null, side: [], number: 0 },
  cutCount: 0,
  slopes: new Map(), // Last-ID → als Steigung eingegebenes α („3:2“), nur für die Anzeige
  rejected: new Map(), // „Verweis|Feld“ → Meldungscode: Wert über der Grenze, nicht ins Modell übernommen (rangeCode)
  // orders: andere Reihenfolge im Krafteck je Knoten (Knoten-ID → Schlüssel der Kräfte, cremona.js polygonVariants)
  polygon: { mode: 'node', node: null, sense: 'cw', readOff: false, orders: {} },
};

const mods = { figure: null, plan: null, ritter: null, cremona: null, forceFigure: null, solution: null };
const undoStack = new HistoryStack();
let historyKey = null;
let editor = null;
let printing = false;
export const PRINT_WIDTH = 700;
const PRINT_POLYGON_H = 300;
export const PRINT_CREMONA_H = 380;
// ganze Zeichnung (Lageplan + Cremonaplan) im Druck: A4 hoch mit 14 mm Rand sind 1017 px, abzüglich Kartentitel
export const PRINT_CREMONA_TOTAL = 930;

function setHtml(element, html) {
  if (!element || element.__html === html) return;
  element.__html = html;
  element.innerHTML = html;
  highlightRows = null;
}

// ---------- Module der anderen Beteiligten (fehlen sie, läuft die Seite mit Platzhaltern)

async function tryImport(path) {
  try {
    return await import(path);
  } catch (error) {
    const missing = /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Cannot find module/i.test(String(error && error.message));
    if (!missing) console.warn(`Fachwerker: ${path} liess sich nicht laden`, error);
    return null;
  }
}

async function loadModules() {
  const [figure, plan, ritter, cremona, forceFigure, solution] = await Promise.all([
    tryImport('./figure.js'), tryImport('./truss-plan.js'), tryImport('./ritter.js'), tryImport('./cremona.js'), tryImport('./force-figure.js'), tryImport('./solution.js'),
  ]);
  mods.figure = figure && typeof figure.drawFigure === 'function' ? figure : null;
  mods.plan = plan && typeof plan.planSolution === 'function' ? plan : null;
  mods.ritter = ritter && typeof ritter.ritterCut === 'function' ? ritter : null;
  mods.cremona = cremona && (typeof cremona.forcePolygon === 'function' || typeof cremona.cremonaPlan === 'function') ? cremona : null;
  mods.forceFigure = forceFigure && (typeof forceFigure.drawForcePolygon === 'function' || typeof forceFigure.drawCremona === 'function') ? forceFigure : null;
  mods.solution = solution && typeof solution.renderSolution === 'function' ? solution : null;
}

// ---------- Laden und Speichern

// Zwei Tabs (FW2-2): Jeder Tab hält seinen Stand zusätzlich in sessionStorage und nimmt ihn beim Neuladen zuerst.
// localStorage trägt den Stand des zuletzt schreibenden Tabs (für einen neuen Tab). Hat seit dem letzten eigenen
// Schreiben ein anderer Tab dort etwas abgelegt, kommt es unter „Zuletzt“, bevor dieser Tab es überschreibt.
const TAB_ID = Math.random().toString(36).slice(2, 10);
let lastWritten = null;
const toastedTabs = new Set();

function storeModel() {
  const raw = JSON.stringify({
    model: state.model, exampleId: state.exampleId, decimals: state.decimals, view: state.view,
    toolOptions: state.toolOptions, cut: state.cut.bars, polygon: state.polygon, tab: TAB_ID,
  });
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
    other = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!other || typeof other !== 'object' || other.tab === TAB_ID) return false;
  const model = other.model ? sanitizeModel(other.model) : null;
  if (!model || systemKey(model) === systemKey(state.model)) return false;
  const cut = Array.isArray(other.cut) ? other.cut.filter((id) => model.bars.some((b) => b.id === id)).slice(0, 3) : [];
  const added = rememberModel(model, typeof other.exampleId === 'string' ? other.exampleId : '', { cut, tab: typeof other.tab === 'string' ? other.tab : '' });
  const tab = typeof other.tab === 'string' ? other.tab : '?';
  if (added && notify && !toastedTabs.has(tab)) {
    toastedTabs.add(tab);
    toast(L('In einem anderen Tab geändert. Dieser Tab behält seinen Stand; der andere liegt unter „Zuletzt“.',
      'Changed in another tab. This tab keeps its state; the other one is under “Recent”.'), 6000);
  }
  return added;
}

// Darstellung aus dem Speicher (gilt auch, wenn ein geteilter Link geöffnet wird)
function restoreSettings(stored) {
  if (!stored || typeof stored !== 'object') return;
  if (Number.isInteger(stored.decimals)) state.decimals = Math.min(4, Math.max(0, stored.decimals));
  state.view = restoreView(stored.view, state.view);
  restoreOptions(stored);
}

// gespeicherte Ansicht prüfen; unbekannte oder ungültige Werte nehmen die Vorgabe d (rein, tests-ui.js)
export function restoreView(stored, d) {
  const v = stored && typeof stored === 'object' ? stored : {};
  const bool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
  return {
    roman: bool(v.roman, d.roman), nullCheck: bool(v.nullCheck, d.nullCheck), grid: bool(v.grid, d.grid),
    gridStep: GRID_STEPS.includes(v.gridStep) ? v.gridStep : d.gridStep, snap: bool(v.snap, d.snap), snapPoints: bool(v.snapPoints, d.snapPoints),
    values: bool(v.values, d.values), names: bool(v.names, d.names), lengths: bool(v.lengths, d.lengths), dims: bool(v.dims, d.dims),
    coords: bool(v.coords, d.coords), highlight: HIGHLIGHTS.includes(v.highlight) ? v.highlight : d.highlight, dim: bool(v.dim, d.dim),
    colorBy: v.colorBy === 'bar' ? 'bar' : 'sign', table: v.table === 'rows' ? 'rows' : 'columns',
    // Zeichenstil der Skizzen (js/sketch-style.js); unbekannt → Vorgabe
    style: SKETCH_STYLES.includes(v.style) ? v.style : (d && SKETCH_STYLES.includes(d.style) ? d.style : DEFAULT_SKETCH_STYLE),
    pivot: typeof v.pivot === 'string' && /^[A-Z]\d*$/.test(v.pivot) ? v.pivot : 'A',
    method: normalizeMethod(v.method),
  };
}

function restoreOptions(stored) {
  const o = stored.toolOptions && typeof stored.toolOptions === 'object' ? stored.toolOptions : {};
  state.toolOptions = {
    supportKind: ['auto', 'fest', 'los'].includes(o.supportKind) ? o.supportKind : 'auto',
    supportSide: SIDES.includes(o.supportSide) ? o.supportSide : 'unten',
    loadF: typeof o.loadF === 'number' && o.loadF > 0 && o.loadF < 1e6 ? o.loadF : 10,
  };
  const p = stored.polygon && typeof stored.polygon === 'object' ? stored.polygon : {};
  state.polygon = { mode: p.mode === 'cremona' ? 'cremona' : 'node', node: Number.isInteger(p.node) ? p.node : null, sense: p.sense === 'ccw' ? 'ccw' : 'cw', readOff: p.readOff === true, orders: storedOrders(p.orders) };
}

// Gespeicherte Reihenfolgen im Krafteck: nur Listen von Schlüsseln (Text) je Knoten-ID; ob sie zum Fachwerk passen,
// prüft forcePolygon (sonst gilt der Umlaufsinn)
function storedOrders(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, keys] of Object.entries(raw).slice(0, 500)) {
    if (/^-?\d+$/.test(id) && Array.isArray(keys) && keys.length <= 200 && keys.every((k) => typeof k === 'string' && k.length <= 40)) out[id] = keys.slice();
  }
  return out;
}

const exampleById = (id) => EXAMPLES.find((e) => e.id === id) || null;
const exampleTitle = (example) => L(example.title, example.titleEn || example.title);

function exampleModel(example) {
  const model = sanitizeModel(clone(example.model));
  model.title = exampleTitle(example);
  return model;
}

function initialModel() {
  let stored = null;
  let shared = null;
  try {
    lastWritten = localStorage.getItem(STORAGE_KEY);
    shared = JSON.parse(lastWritten || 'null');
  } catch {
    shared = null;
  }
  // derselbe Tab neu geladen: sein eigener Stand, auch wenn ein anderer Tab inzwischen gespeichert hat (FW2-2)
  try {
    stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    stored = null;
  }
  if (stored && stored.model && shared && shared.model) {
    const own = sanitizeModel(stored.model);
    const other = sanitizeModel(shared.model);
    if (own && other && systemKey(own) !== systemKey(other)
      && rememberModel(other, typeof shared.exampleId === 'string' ? shared.exampleId : '', { cut: Array.isArray(shared.cut) ? shared.cut : [], tab: typeof shared.tab === 'string' ? shared.tab : '' })) {
      setTimeout(() => toast(L('In einem anderen Tab geändert. Dieser Tab behält seinen Stand; der andere liegt unter „Zuletzt“.',
        'Changed in another tab. This tab keeps its state; the other one is under “Recent”.'), 6000), 0);
    }
  }
  if (!stored || !stored.model) stored = shared;
  restoreSettings(stored);
  const hash = location.hash.replace(/^#/, '');
  if (hash.startsWith('m=')) {
    // Den Link nach dem Einlesen aus der Adresse nehmen, sonst lädt F5 später wieder den alten Stand
    window.history.replaceState(null, '', location.pathname + location.search);
    try {
      const linked = decodeLink(hash.slice(2));
      state.view.method = linked.method;
      try {
        const previous = stored && stored.model ? sanitizeModel(stored.model) : null;
        if (previous && systemKey(previous) !== systemKey(linked.model) && rememberModel(previous, typeof stored.exampleId === 'string' ? stored.exampleId : '')) {
          setTimeout(() => toast(L('Link geöffnet. Dein bisheriges Fachwerk liegt unter „Zuletzt“.', 'Link opened. Your previous truss is under “Recent”.'), 5000), 0);
        }
      } catch {
        // gespeicherter Stand unlesbar: nichts zu merken
      }
      state.cut = { bars: linked.cut, line: null, side: [], number: cutReady(linked.cut) ? 1 : 0 };
      return { model: linked.model, exampleId: '' };
    } catch {
      setTimeout(() => toast(L('Der Link enthält kein gültiges Fachwerk.', 'The link does not contain a valid truss.')), 0);
    }
  }
  if (stored && stored.model) {
    const model = sanitizeModel(stored.model);
    if (model) {
      const ids = new Set(model.bars.map((b) => b.id));
      const bars = Array.isArray(stored.cut) ? stored.cut.filter((id) => ids.has(id)).slice(0, 3) : [];
      state.cut = { bars, line: null, side: [], number: cutReady(bars) ? 1 : 0 };
      return { model, exampleId: typeof stored.exampleId === 'string' && exampleById(stored.exampleId) ? stored.exampleId : '' };
    }
  }
  const first = EXAMPLES[0];
  if (first.gridCm && GRID_STEPS.includes(first.gridCm / 100)) state.view.gridStep = first.gridCm / 100;
  return { model: exampleModel(first), exampleId: first.id };
}

// ---------- Eingabetabellen

const num = (value) => `<input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="${escapeHtml(Number.isFinite(value) ? plain(value) : '')}"`;

// Grosse Fachwerke (LE-1): Jede Knotenauswahl mit allen Knoten machte 71 % der Seite aus (200 Knoten: rund 180 000
// <option>, Öffnen 9 s, am Handy 54 s). Ab LAZY_NODES Knoten steht darum zuerst nur die gewählte Option drin; die
// übrigen kommen beim ersten Antippen, Klicken oder Fokus dazu (fillNodeOptions), bevor sich die Liste öffnet.
export const LAZY_NODES = 30;
const NODE_SELECTS = 'select[data-field="node"], select[data-field="a"], select[data-field="b"]';
export function nodeOptions(selected, all, model = state.model) {
  const nodes = (all ?? model.nodes.length <= LAZY_NODES) ? model.nodes : model.nodes.filter((n) => n.id === selected);
  const roman = !!(state.view && state.view.roman);
  const options = nodes.map((n) => `<option value="${n.id}"${n.id === selected ? ' selected' : ''}>${escapeHtml(nodeName(model, n.id, roman))}</option>`);
  if (!model.nodes.some((n) => n.id === selected)) options.unshift(`<option value="" selected>?</option>`);
  return options.join('');
}

export function fillNodeOptions(select) {
  if (!select || !select.matches || !select.matches(NODE_SELECTS) || select.dataset.full) return;
  select.dataset.full = '1';
  if (state.model.nodes.length <= LAZY_NODES) return;
  const value = select.value === '' ? null : Number(select.value);
  select.innerHTML = nodeOptions(value, true);
}

function emptyRow(text) {
  return `<tbody><tr><td class="empty">${escapeHtml(text)}</td></tr></tbody>`;
}

function renderNodeTable() {
  highlightRows = null;
  dropRejected('P:');
  const model = state.model;
  if (!model.nodes.length) {
    $('nodeTable').innerHTML = emptyRow(L('Noch keine Knoten – „+ Knoten“ oder in der Skizze mit dem Werkzeug „Knoten“ setzen.', 'No nodes yet – use “+ Node” or the “Node” tool in the sketch.'));
    return;
  }
  const rows = model.nodes.map((n, i) => {
    const auto = state.view.roman ? romanAt(i) : String(i + 1);
    // Felder mit Knotennamen, damit ein Screenreader sagt, welcher Knoten gemeint ist (FW-19)
    const shown = nodeName(model, n.id, state.view.roman);
    return `<tr data-index="${i}" data-ref="P:${n.id}">
      <td class="label strong"><input type="text" class="name-input" data-field="name" value="${escapeHtml(n.name)}" placeholder="${escapeHtml(auto)}" maxlength="${LIMITS.name}" autocomplete="off" spellcheck="false" aria-label="${escapeHtml(L(`Name von Knoten ${shown}`, `Name of node ${shown}`))}" ${nameTitle(n.name, L(`Eigener Name, leer = ${auto}`, `Own name, empty = ${auto}`))}></td>
      <td><label class="cell"><span>x</span>${num(n.x)} data-field="x" aria-label="${escapeHtml(L(`x von Knoten ${shown} in m`, `x of node ${shown} in m`))}"></label></td>
      <td><label class="cell"><span>z</span>${num(n.z)} data-field="z" aria-label="${escapeHtml(L(`z von Knoten ${shown} in m`, `z of node ${shown} in m`))}"></label></td>
      <td class="tools"><button type="button" class="icon" data-action="remove" title="${escapeHtml(L('Knoten entfernen (mit seinen Stäben, Lagern und Lasten)', 'Remove node (with its bars, supports and loads)'))}" aria-label="${escapeHtml(L(`Knoten ${shown} entfernen`, `Remove node ${shown}`))}">✕</button></td>
    </tr>`;
  });
  $('nodeTable').innerHTML = `<tbody>${rows.join('')}</tbody>`;
}

function barLengthText(bar) {
  const g = barGeometry(state.model, bar);
  return g && Number.isFinite(g.L) ? `${grouped(g.L, 2)} m` : '–';
}

function renderBarTable() {
  highlightRows = null;
  const model = state.model;
  if (!model.bars.length) {
    $('barTable').innerHTML = emptyRow(L('Noch keine Stäbe – „+ Stab“ oder in der Skizze von Knoten zu Knoten ziehen.', 'No bars yet – use “+ Bar” or drag from node to node in the sketch.'));
    return;
  }
  const rows = model.bars.map((bar, i) => {
    const auto = `S${i + 1}`;
    return `<tr data-index="${i}" data-ref="A:${bar.id}">
      <td class="label strong"><input type="text" class="name-input" data-field="name" value="${escapeHtml(bar.name)}" placeholder="${auto}" maxlength="${LIMITS.name}" autocomplete="off" spellcheck="false" aria-label="${escapeHtml(L(`Name von Stab ${barLabel(model, bar.id)}`, `Name of bar ${barLabel(model, bar.id)}`))}" ${nameTitle(bar.name, L(`Name wie in der Aufgabe, z. B. O1, U2, D1′; leer = ${auto}`, `Name as in the task, e.g. O1, U2, D1′; empty = ${auto}`))}></td>
      <td><label class="cell"><span>${escapeHtml(L('von', 'from'))}</span><select data-field="a" aria-label="${escapeHtml(L(`Anfangsknoten von Stab ${barLabel(model, bar.id)}`, `Start node of bar ${barLabel(model, bar.id)}`))}">${nodeOptions(bar.a)}</select></label></td>
      <td><label class="cell"><span>${escapeHtml(L('bis', 'to'))}</span><select data-field="b" aria-label="${escapeHtml(L(`Endknoten von Stab ${barLabel(model, bar.id)}`, `End node of bar ${barLabel(model, bar.id)}`))}">${nodeOptions(bar.b)}</select></label></td>
      <td class="fw-len" data-len>${escapeHtml(barLengthText(bar))}</td>
      <td class="tools"><button type="button" class="icon" data-action="remove" title="${escapeHtml(L('Stab entfernen', 'Remove bar'))}" aria-label="${escapeHtml(L(`Stab ${barLabel(model, bar.id)} entfernen`, `Remove bar ${barLabel(model, bar.id)}`))}">✕</button></td>
    </tr>`;
  });
  $('barTable').innerHTML = `<tbody>${rows.join('')}</tbody>`;
}

function renderSupportTable() {
  highlightRows = null;
  const model = state.model;
  if (!model.supports.length) {
    $('supportTable').innerHTML = emptyRow(L('Noch keine Lager – „+ Lager“ oder in der Skizze mit dem Werkzeug „Lager“ einen Knoten anklicken.', 'No supports yet – use “+ Support” or click a node with the “Support” tool.'));
    return;
  }
  const letters = supportLetters(model);
  const sides = [['unten', L('unten', 'bottom')], ['oben', L('oben', 'top')], ['links', L('links (Wand)', 'left (wall)')], ['rechts', L('rechts (Wand)', 'right (wall)')]];
  const rows = model.supports.map((s, i) => `<tr data-index="${i}" data-ref="S:${i}">
      <td class="label strong" data-letter>${escapeHtml(letters[i])}</td>
      <td class="fw-node"><select data-field="node" aria-label="${escapeHtml(L(`Knoten von Lager ${letters[i]}`, `Node of support ${letters[i]}`))}" title="${escapeHtml(L('Knoten', 'Node'))}">${nodeOptions(s.node)}</select></td>
      <td><select data-field="kind" aria-label="${escapeHtml(L(`Lagerart von Lager ${letters[i]}`, `Type of support ${letters[i]}`))}"><option value="fest"${s.kind === 'fest' ? ' selected' : ''}>${escapeHtml(L('Festlager', 'Pinned'))}</option><option value="los"${s.kind === 'los' ? ' selected' : ''}>${escapeHtml(L('Loslager', 'Roller'))}</option></select></td>
      <td><select data-field="side" aria-label="${escapeHtml(L(`Seite von Lager ${letters[i]}`, `Side of support ${letters[i]}`))}">${sides.map(([value, text]) => `<option value="${value}"${s.side === value ? ' selected' : ''}>${escapeHtml(text)}</option>`).join('')}</select></td>
      <td class="tools"><button type="button" class="icon" data-action="remove" title="${escapeHtml(L('Lager entfernen', 'Remove support'))}" aria-label="${escapeHtml(L(`Lager ${letters[i]} entfernen`, `Remove support ${letters[i]}`))}">✕</button></td>
    </tr>`);
  $('supportTable').innerHTML = `<tbody>${rows.join('')}</tbody>`;
}

// kleiner Pfeil in Wirkrichtung mit Knoten und Winkelbogen zur Horizontalen (Zeile „schräg“). pull: Pfeil beginnt
// am Knoten, sonst endet er dort.
export function miniArrow(angle, pull = false) {
  if (!Number.isFinite(angle)) return '';
  const a = (normAngle(angle) * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = -Math.sin(a);
  const r = (v) => Math.round(v * 100) / 100;
  const c = [17, 17];
  const tip = pull ? [c[0] + ux * 14, c[1] + uy * 14] : [c[0] - ux * 3.5, c[1] - uy * 3.5];
  const tail = pull ? [c[0] + ux * 3.5, c[1] + uy * 3.5] : [c[0] - ux * 14, c[1] - uy * 14];
  const base = [tip[0] - ux * 5, tip[1] - uy * 5];
  // Bogen von der Horizontalen (nach der Seite des Pfeils) bis zur Wirkungslinie
  const side = (pull ? ux : -ux) >= 0 ? 1 : -1;
  const line = pull ? [ux, uy] : [-ux, -uy];
  const arcEnd = [c[0] + line[0] * 9, c[1] + line[1] * 9];
  const sweep = side * line[1] > 0 ? 1 : 0;
  const arc = Math.abs(line[1]) > 0.02 && Math.abs(line[0]) > 0.02 ? `<path class="fw-mini-arc" d="M${r(c[0] + side * 9)} ${c[1]} A9 9 0 0 ${sweep} ${r(arcEnd[0])} ${r(arcEnd[1])}"/>` : '';
  return `<svg class="fw-mini-arrow" viewBox="0 0 34 34" width="30" height="30" aria-hidden="true"><line class="fw-mini-h" x1="3" y1="17" x2="31" y2="17"/>${arc}`
    + `<line x1="${r(tail[0])}" y1="${r(tail[1])}" x2="${r(base[0])}" y2="${r(base[1])}"/><path d="M${r(tip[0])} ${r(tip[1])} L${r(base[0] - uy * 3.4)} ${r(base[1] + ux * 3.4)} L${r(base[0] + uy * 3.4)} ${r(base[1] - ux * 3.4)}z"/><circle class="fw-mini-node" cx="17" cy="17" r="2.6"/></svg>`;
}

function renderLoadTable() {
  highlightRows = null;
  dropRejected('L:');
  const model = state.model;
  if (!model.loads.length) {
    $('loadTable').innerHTML = emptyRow(L('Noch keine Lasten – „+ Last“ oder in der Skizze am Knoten ziehen (Werkzeug „Last“).', 'No loads yet – use “+ Load” or drag from a node in the sketch (“Load” tool).'));
    return;
  }
  const rows = model.loads.map((load, i) => {
    const auto = `F${i + 1}`;
    const dir = Number.isFinite(load.angle) ? directionOf(load.angle) : 'down';
    const oblique = isOblique(dir);
    const options = `${DIRECTIONS.map(([id, arrow]) => `<option value="${id}"${dir === id ? ' selected' : ''}>${arrow}</option>`).join('')}`
      + `<optgroup label="${escapeHtml(L('schräg (mit α)', 'inclined (with α)'))}">${QUADRANTS.map(([id, arrow]) => `<option value="${id}"${dir === id ? ' selected' : ''}>${arrow} α</option>`).join('')}</optgroup>`;
    const pull = load.pull === true;
    const pullTip = pull
      ? L('Pfeil zieht am Knoten (beginnt am Knoten, „vom Knoten weg“) – Klick: drückt', 'Arrow pulls on the node (starts at the node, “away from the node”) – click: pushes')
      : L('Pfeil drückt auf den Knoten (Spitze am Knoten, „zum Knoten hin“) – Klick: zieht', 'Arrow pushes on the node (tip at the node, “towards the node”) – click: pulls');
    const loadName = loadLabel(model, load.id);
    const main = `<tr data-index="${i}" data-ref="L:${load.id}" class="${oblique ? 'is-oblique' : ''}">
      <td class="label strong"><input type="text" class="name-input" data-field="name" value="${escapeHtml(load.name)}" placeholder="${auto}" maxlength="${LIMITS.name}" autocomplete="off" spellcheck="false" aria-label="${escapeHtml(L(`Name von Last ${loadName}`, `Name of load ${loadName}`))}" ${nameTitle(load.name, L(`Name wie in der Aufgabe, z. B. F1, H oder G; leer = ${auto}`, `Name as in the task, e.g. F1, H or G; empty = ${auto}`))}></td>
      <td class="fw-node"><select data-field="node" aria-label="${escapeHtml(L(`Knoten der Last ${loadName}`, `Node of load ${loadName}`))}" title="${escapeHtml(L('Knoten', 'Node'))}">${nodeOptions(load.node)}</select></td>
      <td><label class="cell"><span>kN</span>${num(load.F)} data-field="F" aria-label="${escapeHtml(L(`Betrag von ${loadName} in kN`, `Magnitude of ${loadName} in kN`))}"></label></td>
      <td class="dir"><select data-field="dir" title="${escapeHtml(L('Richtung (schräg: Pfeil wählen, dann α)', 'Direction (inclined: choose the arrow, then α)'))}" aria-label="${escapeHtml(L(`Richtung von ${loadName}`, `Direction of ${loadName}`))}">${options}</select></td>
      <td class="fw-pull"><button type="button" class="fw-pull-button${pull ? ' is-pull' : ''}" data-action="toggle-pull" aria-pressed="${pull}" title="${escapeHtml(pullTip)}" aria-label="${escapeHtml(pullTip)}">${pull ? L('zieht', 'pulls') : L('drückt', 'pushes')}</button></td>
      <td class="tools"><button type="button" class="icon" data-action="remove" title="${escapeHtml(L('Last entfernen', 'Remove load'))}" aria-label="${escapeHtml(L(`Last ${loadLabel(model, load.id)} entfernen`, `Remove load ${loadLabel(model, load.id)}`))}">✕</button></td>
    </tr>`;
    if (!oblique) return main;
    const alphaExact = Number.isFinite(load.angle) ? alphaOf(load.angle) : NaN;
    // Steigung wie eingegeben (3:2) oder erkannt, sonst α auf zwei Dezimalen
    const typed = state.slopes.get(load.id);
    const slope = typed && Math.abs(parseAlpha(typed) - alphaExact) < 1e-9 ? typed : slopeText(alphaExact);
    const shown = slope || (Number.isFinite(alphaExact) ? plain(Math.round(alphaExact * 100) / 100) : '');
    return `${main}<tr data-ref="L:${load.id}" class="fw-subrow">
      <td></td><td colspan="5"><div class="fw-alpha-row"><label class="cell fw-alpha"><span>α =</span><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="${escapeHtml(shown)}" data-field="alpha" aria-label="${escapeHtml(L(`Winkel α von ${loadLabel(model, load.id)} zur Horizontalen in Grad`, `Angle α of ${loadLabel(model, load.id)} to the horizontal in degrees`))}" title="${escapeHtml(L('Winkel zur Horizontalen in Grad (0 bis 90) oder Steigung Δx:Δz, z. B. 3:2', 'Angle to the horizontal in degrees (0 to 90) or slope Δx:Δz, e.g. 3:2'))}">${slope ? '' : '<span>°</span>'}</label>${miniArrow(load.angle, pull)}`
      + `<span class="fw-alpha-hint">${escapeHtml(slope ? L(`Steigung Δx:Δz ≙ α = ${fixed(alphaExact, 2)}° zur Horizontalen`, `slope Δx:Δz ≙ α = ${fixed(alphaExact, 2)}° to the horizontal`) : L('zur Horizontalen · oder Steigung Δx:Δz (z. B. 3:2)', 'to the horizontal · or slope Δx:Δz (e.g. 3:2)'))}</span></div></td>
    </tr>`;
  });
  $('loadTable').innerHTML = `<tbody>${rows.join('')}</tbody>`;
}

// Lasttabelle neu aufbauen, erst nach dem Fokuswechsel (Tab, Enter): Der Fokus bleibt auf demselben Feld derselben
// Zeile, auch wenn die Zeile dabei neu entsteht. focus: { ref, field } setzt ihn stattdessen dorthin; mit select: true
// ist der Inhalt markiert (α nach Wahl einer schrägen Richtung: „30“ ersetzt die vorgeschlagenen 45 statt „3045“).
function rerenderLoadsKeepingFocus(focus = null) {
  setTimeout(() => {
    const active = document.activeElement;
    const row = active && active.closest ? active.closest('#loadTable tr[data-ref]') : null;
    const keep = focus || (row ? { ref: row.dataset.ref, field: active.dataset.field, action: active.dataset.action } : null);
    renderLoadTable();
    showIssues();
    applyHighlight();
    if (!keep) return;
    const again = document.querySelector(`#loadTable tr[data-ref="${keep.ref}"] ${keep.field ? `[data-field="${keep.field}"]` : `[data-action="${keep.action}"]`}`);
    if (!again) return;
    again.focus();
    if (keep.select && typeof again.select === 'function') again.select();
  }, 0);
}

// Drehpunkt (DP) für ΣM der Lagerreaktionen: gewählter Lagerbuchstabe, sonst A (Kurs „ΣM = 0 (DP: A)“)
function pivotLetter() {
  const letters = supportLetters(state.model);
  return letters.includes(state.view.pivot) ? state.view.pivot : letters[0] || 'A';
}

function renderPivotSelect() {
  const letters = [...supportLetters(state.model)].sort();
  const current = pivotLetter();
  setHtml($('pivotSelect'), letters.length
    ? letters.map((letter) => `<option value="${letter}"${letter === current ? ' selected' : ''}>${escapeHtml(L(`Lager ${letter}`, `support ${letter}`))}</option>`).join('')
    : `<option value="A">–</option>`);
  $('pivotSelect').value = current;
  $('pivotSelect').disabled = letters.length < 2;
}

// neu aufgebaute Tabelle zeigt wieder die Werte aus dem Modell: nicht übernommene Werte vergessen
function dropRejected(prefix) {
  for (const key of [...state.rejected.keys()]) if (key.startsWith(prefix)) state.rejected.delete(key);
}

function renderInputs() {
  $('titleInput').value = state.model.title || '';
  renderPivotSelect();
  renderNodeTable();
  renderBarTable();
  renderSupportTable();
  renderLoadTable();
  $('decimalsSelect').value = String(state.decimals);
  $('exampleSelect').value = state.exampleId || '';
  syncViewControls();
}

// Werte ohne Neuaufbau nachführen (Ziehen in der Skizze): Koordinaten, Längen, Lagerbuchstaben
function refreshInputValues() {
  const model = state.model;
  for (const row of document.querySelectorAll('#nodeTable tr[data-ref]')) {
    const node = model.nodes.find((n) => `P:${n.id}` === row.dataset.ref);
    if (!node) continue;
    for (const field of ['x', 'z']) {
      const input = row.querySelector(`input[data-field="${field}"]`);
      if (input && document.activeElement !== input && Number.isFinite(node[field])) input.value = plain(node[field]);
    }
  }
  refreshDerived();
}

function refreshDerived() {
  const model = state.model;
  for (const row of document.querySelectorAll('#barTable tr[data-ref]')) {
    const bar = model.bars.find((b) => `A:${b.id}` === row.dataset.ref);
    const cell = row.querySelector('[data-len]');
    if (bar && cell) cell.textContent = barLengthText(bar);
  }
  const letters = supportLetters(model);
  document.querySelectorAll('#supportTable tr[data-index]').forEach((row) => {
    const cell = row.querySelector('[data-letter]');
    if (cell) cell.textContent = letters[Number(row.dataset.index)] || '?';
  });
}

// Knotennamen in den Auswahllisten nachführen (nach dem Tippen eines Namens), ohne die Tabellen neu aufzubauen
function refreshNodeOptions() {
  document.querySelectorAll('.inputs select[data-field="node"], .inputs select[data-field="a"], .inputs select[data-field="b"]').forEach((select) => {
    for (const option of select.options) {
      if (option.value === '') continue;
      option.textContent = nodeName(state.model, Number(option.value), state.view.roman);
    }
  });
  document.querySelectorAll('#nodeTable tr[data-index]').forEach((row, i) => {
    const input = row.querySelector('input[data-field="name"]');
    if (input) input.placeholder = state.view.roman ? romanAt(i) : String(i + 1);
  });
}

const romanAt = (i) => nodeLabel({ nodes: Array.from({ length: i + 1 }, (_, k) => ({ id: k, name: '' })) }, i, { roman: true });

// ---------- Eingaben übernehmen

function itemOfRow(row) {
  const ref = row && row.dataset.ref;
  if (!ref) return null;
  const [kind, raw] = ref.split(':');
  const id = Number(raw);
  if (kind === 'P') return { kind, item: state.model.nodes.find((n) => n.id === id) };
  if (kind === 'A') return { kind, item: state.model.bars.find((b) => b.id === id) };
  if (kind === 'S') return { kind, item: state.model.supports[id] };
  if (kind === 'L') return { kind, item: state.model.loads.find((l) => l.id === id) };
  return null;
}

// Feld → Modell. Liefert, was danach nötig ist: 'labels' (Knotennamen), 'row' (Zeile neu), null
function setField(target) {
  const row = target.closest('tr[data-ref]');
  const found = itemOfRow(row);
  if (!found || !found.item) return null;
  const { kind, item } = found;
  const field = target.dataset.field;
  if (field === 'name') {
    item.name = target.value.trim().slice(0, LIMITS.name);
    // Tooltip mit dem ganzen Namen gleich nachführen (die Zeile wird beim Tippen nicht neu aufgebaut)
    if (target.dataset.hint) target.title = named(item.name, target.dataset.hint);
    return kind === 'P' ? 'labels' : null;
  }
  if (target.tagName === 'SELECT') {
    if (field === 'a' || field === 'b' || field === 'node') {
      const id = Number(target.value);
      if (Number.isInteger(id)) item[field] = id;
      return null;
    }
    if (field === 'kind' || field === 'side') {
      item[field] = target.value;
      return null;
    }
    if (field === 'dir') {
      // schräg: α bleibt, wenn die Last schon schräg war, sonst 45°
      const before = Number.isFinite(item.angle) ? directionOf(item.angle) : 'down';
      const alpha = isOblique(before) ? alphaOf(item.angle) : 45;
      item.angle = angleFrom(target.value, alpha);
      return 'row';
    }
    return null;
  }
  if (field === 'alpha') {
    // Quadrant aus der Auswahlliste der Hauptzeile (beim Tippen von 0 oder 90 bleibt er so erhalten)
    const main = document.querySelector(`#loadTable tr[data-index][data-ref="${row.dataset.ref}"] select[data-field="dir"]`);
    const dir = main && isOblique(main.value) ? main.value : directionOf(item.angle);
    const alpha = alphaInput(target.value);
    const valid = Number.isFinite(alpha);
    target.classList.toggle('invalid', !valid);
    item.angle = valid ? angleFrom(dir, alpha) : NaN;
    // eingegebene Steigung merken, damit sie als Steigung stehen bleibt
    if (valid && target.value.includes(':')) state.slopes.set(item.id, target.value.replace(/\s+/g, ''));
    else state.slopes.delete(item.id);
    return null;
  }
  const value = parseNumber(target.value, FIELD_UNITS[field]);
  const valid = value !== null && !Number.isNaN(value);
  // über der Grenze: Feld rot mit Meldung, im Modell bleibt der bisherige Wert (sonst fiele der Knoten bzw. die Last
  // beim Neuladen weg, model.js sanitizeModel)
  const key = `${row.dataset.ref}|${field}`;
  const range = valid ? rangeCode(field, value) : null;
  if (range) {
    target.classList.add('invalid');
    state.rejected.set(key, range);
    return null;
  }
  state.rejected.delete(key);
  target.classList.toggle('invalid', !valid);
  item[field] = valid ? value : NaN;
  return null;
}

// Grenzen der Eingabe (model.js LIMITS): Meldungscode oder null
export function rangeCode(field, value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return null;
  if ((field === 'x' || field === 'z') && Math.abs(value) > LIMITS.coord) return 'nodeRange';
  if (field === 'F' && Math.abs(value) > LIMITS.force) return 'loadRange';
  return null;
}

// nicht übernommene Werte als Meldungen der Karte (Knoten bzw. Lasten)
function rejectedEntries() {
  const out = [];
  for (const [key, code] of [...state.rejected]) {
    const [ref, field] = key.split('|');
    const id = Number(ref.slice(2));
    const node = ref.startsWith('P:');
    if (!(node ? state.model.nodes : state.model.loads).some((item) => item.id === id)) {
      state.rejected.delete(key);
      continue;
    }
    const name = node ? nodeName(state.model, id, state.view.roman) : loadLabel(state.model, id);
    const message = messageText({ code });
    out.push({ card: node ? 'node' : 'load', ref, field, level: 'error', text: `${name}: ${message}`, name, message, kept: true });
  }
  return out;
}

function markChanged(key) {
  historyKey = key;
  if (state.exampleId) {
    state.exampleId = '';
    $('exampleSelect').value = '';
  }
}

// ---------- Rechnen und Darstellen

// „Bild speichern“: immer in der festen Breite von shared/export-image.js (EXPORT_WIDTH, 860 wie in allen Apps), auch
// am Handy und im Breitbild (FW2-6) – sonst fehlen im Bild am Handy die Stabkräfte
export { EXPORT_WIDTH };
let exportWidth = 0;

function figureWidth() {
  if (printing) return PRINT_WIDTH;
  if (exportWidth) return exportWidth;
  const box = $('figure');
  const style = getComputedStyle(box);
  const inner = box.clientWidth - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0');
  // Breite des Kastens, am Handy mit Schrift-Zoom in sichtbaren px bis 320 (375 px bei 150 %: Kasten 197 CSS-px, gezeichnet
  // 295). Früher galten mindestens 320: bei 320 px Fensterbreite oder mit Zoom wurde die Skizze verkleinert und die
  // Schrift kleiner statt grösser (ZE-3).
  const shown = inner || 900;
  return Math.round(Math.min(1600, Math.max(240, shown, Math.min(320, shown * pageZoom()))));
}

// Breite der Skizzenkarte geändert: alles neu (Skizze und Krafteck richten sich nach der Breite). Nicht beim Zeichnen
// und nicht während des Ziehens am Griff des Breitbilds (erst beim Loslassen). Ändert sich nur die Breite des
// Kräfteplans (Breitbild: Ergebnisspalte) oder die Fensterhöhe (Höhendeckel der Pläne), wird nur er neu gezeichnet.
let shownFigureWidth = 0;
let shownPolygonWidth = 0;
let shownViewHeight = 0;
function checkFigureWidth() {
  if (splitDragging || (editor && editor.active())) return;
  const width = figureWidth();
  const polygon = polygonWidth();
  const view = polygonViewHeight();
  if (width === shownFigureWidth && polygon === shownPolygonWidth && view === shownViewHeight) return;
  const figureChanged = width !== shownFigureWidth;
  shownFigureWidth = width;
  shownPolygonWidth = polygon;
  shownViewHeight = view;
  if (figureChanged) scheduleUpdate();
  else if (state.last) renderPolygon();
}

function mechanismNodes() {
  const result = state.last && state.last.result;
  return result && result.mechanism ? result.mechanism.nodes : [];
}

// Zoom der App { k, cx, cz } (Modellpunkt in der Bildmitte) → { zoom, pan } von figure.js, mit dem Massstab des letzten
// Bildes (frame.base); ohne figure.js zoomt editor.js über die viewBox
function nativeZoom() {
  const z = state.zoom;
  const f = state.frame;
  if (!z || !f || !f.base || !Number.isFinite(f.base.scale)) return { zoom: 1, pan: [0, 0] };
  const b = f.base;
  const s = b.scale * z.k;
  const W = b.width;
  const H = f.height || b.height;
  return { zoom: z.k, pan: [W / 2 - b.cx - (z.cx - b.xm) * s, H / 2 - b.cy + (z.cz - b.zm) * s] };
}

// Ausschnitt für ein leeres oder sehr kleines Fachwerk, damit Platz zum Zeichnen bleibt (sonst passt figure.js ein)
export function drawingFit(model) {
  const nodes = model.nodes.filter((n) => Number.isFinite(n.x) && Number.isFinite(n.z));
  if (!nodes.length) return { x0: 0, x1: 8, z0: 0, z1: 3 };
  const xs = nodes.map((n) => n.x);
  const zs = nodes.map((n) => n.z);
  let [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  if (x1 - x0 >= 3 && z1 - z0 >= 1) return undefined;
  const grow = (a, b, min) => (b - a >= min ? [a, b] : [(a + b) / 2 - min / 2, (a + b) / 2 + min / 2]);
  [x0, x1] = grow(x0, x1, 4);
  [z0, z1] = grow(z0, z1, 2);
  return { x0, x1, z0, z1 };
}

// Beim Zeichnen eines neuen Fachwerks bleibt der Ausschnitt stehen und wächst nur mit (sonst springt der Massstab
// nach jedem gesetzten Knoten). Zurück auf „eingepasst“ mit „Einpassen“ oder beim Laden eines anderen Fachwerks.
export function unionFit(fit, model) {
  const nodes = model.nodes.filter((n) => Number.isFinite(n.x) && Number.isFinite(n.z));
  if (!fit) return undefined;
  if (!nodes.length) return { ...fit };
  return {
    x0: Math.min(fit.x0, ...nodes.map((n) => n.x)), x1: Math.max(fit.x1, ...nodes.map((n) => n.x)),
    z0: Math.min(fit.z0, ...nodes.map((n) => n.z)), z1: Math.max(fit.z1, ...nodes.map((n) => n.z)),
  };
}

function stickyFit() {
  if (!state.drawFit) {
    const auto = drawingFit(state.model);
    if (!auto) return undefined;
    state.drawFit = auto;
  }
  state.drawFit = unionFit(state.drawFit, state.model);
  return state.drawFit;
}

// Beim Zeichnen eines neuen Fachwerks bleibt die Abbildung (Massstab, Lage, Höhe) des ersten Bildes stehen, solange
// alle Knoten im sichtbaren Bereich liegen: Jeder Klick trifft dann genau die Stelle, auf die man zielt. Liegt ein
// Knoten ausserhalb oder ändert sich die Kartenbreite, passt figure.js wieder ein.
function drawingLock() {
  const f = state.drawFrame;
  if (!state.drawFit || !f || printing || state.zoom) {
    state.drawFrame = null;
    return null;
  }
  const v = f.visible;
  const inside = v && state.model.nodes.every((n) => !Number.isFinite(n.x) || !Number.isFinite(n.z)
    || (n.x >= v.x0 && n.x <= v.x1 && n.z >= v.z0 && n.z <= v.z1));
  // (figure.js zeichnet unter 320 px notfalls mit 320 und verkleinert, siehe drawFigure)
  const w = figureWidth();
  if (!inside || (f.width !== w && !(w < 320 && f.width === 320))) {
    state.drawFrame = null;
    return null;
  }
  return f;
}

// Ansicht für js/figure.js (docs/web/ARCHITEKTUR.md „Skizze“, figure.js normalizeView)
function figureView(lockFrame = null) {
  const v = state.view;
  const result = state.last ? state.last.result : null;
  const zoom = printing ? { zoom: 1, pan: [0, 0] } : nativeZoom();
  const cut = state.cut.bars.length ? { bars: state.cut.bars, side: state.cut.side || [], line: state.cut.line || null, number: state.cut.number || null } : null;
  return {
    width: figureWidth(),
    decimals: state.decimals,
    roman: v.roman,
    selection: printing ? [] : state.selection,
    hover: printing ? null : state.hover,
    hoverSource: state.hoverSource,
    showForces: v.values,
    labels: { nodes: true, bars: v.names },
    showLengths: v.lengths,
    showDims: v.dims,
    showGrid: v.grid && !printing,
    gridStep: v.gridStep,
    colorBy: v.colorBy,
    style: v.style,
    cut,
    mechanismNodes: mechanismNodes(),
    issues: result ? result.issues : [],
    print: printing,
    // Schrift-Zoom der Seite (A− A+), falls die Skizze die Beschriftung danach richten will
    pageZoom: typeof document !== 'undefined' ? document.documentElement.currentCSSZoom || 1 : 1,
    zoom: zoom.zoom,
    pan: zoom.pan,
    fit: stickyFit(),
    frame: lockFrame || undefined,
  };
}

function drawFigure() {
  if (!state.last) return;
  // beim Ziehen Massstab und Lage des letzten Bildes festhalten (der Knoten bleibt unter dem Zeiger)
  const lock = (editor && editor.lockFrame ? editor.lockFrame() : null) || drawingLock();
  const view = figureView(lock);
  let out = null;
  if (mods.figure) {
    try {
      out = mods.figure.drawFigure(state.model, shownResult(), view);
    } catch (error) {
      console.error('Fachwerker: Skizze (figure.js) fehlgeschlagen', error);
      out = null;
    }
  }
  if (!out || !out.svg || !out.frame) out = fallbackFigure(state.model, shownResult(), view);
  setHtml($('figure'), out.svg);
  // „Stabkräfte: siehe Tabelle“ als Zeile unter der Skizze, nicht im Bild (FW2-3)
  const note = $('figureNote');
  if (note.textContent !== (out.frame.note || '')) note.textContent = out.frame.note || '';
  note.hidden = !out.frame.note;
  // leeres Blatt: nichts als Bild zu speichern (FW2-24)
  const empty = !state.model.nodes.length;
  for (const button of $('exportMenu').querySelectorAll('[data-export]')) button.disabled = empty;
  state.frame = out.frame;
  // neues Fachwerk zeichnen: Abbildung des ersten Bildes festhalten (siehe drawingLock)
  if (state.drawFit && !state.drawFrame && out.frame.base && !printing) state.drawFrame = out.frame;
  const svg = $('figure').querySelector('svg');
  if (svg && !svg.classList.contains('figure')) svg.classList.add('figure');
  if (editor) editor.afterRender(svg, out.frame);
  applyHighlight();
  if (activeTerm && !printing) {
    const info = termInfos.get(activeTerm.dataset.term);
    if (info) drawLever(svg, out.frame, info);
  }
  if (figurePop) {
    if (Date.now() - figurePop.at < 1000) flashFigure($('figure'), figurePop.refs);
    figurePop = null;
  }
}

// nur Vorschau (Gummiband, Rahmen …): ohne figure.js neu aufzurufen
function redrawView() {
  const svg = $('figure').querySelector('svg');
  if (svg && state.frame && editor) editor.afterRender(svg, state.frame);
}

// Zoom oder Verschieben: figure.js zeichnet scharf neu, die Ersatz-Skizze nur über die viewBox
let viewPending = 0;
function viewChanged() {
  if (!mods.figure) {
    redrawView();
    return;
  }
  cancelAnimationFrame(viewPending);
  viewPending = requestAnimationFrame(() => {
    drawFigure();
    clearTimeout(viewStoreTimer);
    viewStoreTimer = setTimeout(storeModel, 300);
  });
}
let viewStoreTimer = 0;

let pending = 0;
let pendingFull = false;
// LE-3: Vor dem ersten Durchlauf (init wartet auf die Module) rechnet und zeichnet niemand – sonst lief update() beim
// Start dreimal, zweimal mit Platzhaltern (Zoom-Zuhörer aus initZoom, init, loadModules)
let started = false;
// erster Durchlauf: was bis dahin angefordert wurde, ist damit erledigt (sonst bliebe pendingFull stehen und der
// Lösungsweg wartete endlos darauf – Link-Modell geöffnet, bevor die Module da waren)
function startRendering() {
  started = true;
  cancelAnimationFrame(pending);
  pendingFull = false;
  update();
}
function queueRender(full) {
  if (full) pendingFull = true;
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => {
    if (!started) return;
    const doFull = pendingFull || !state.last;
    pendingFull = false;
    if (doFull) update();
    else drawFigure();
  });
}
const scheduleUpdate = () => queueRender(true);
const scheduleFigure = () => queueRender(false);

function update() {
  const model = state.model;
  const result = solveTruss(model);
  const dragging = editor && editor.busy();
  // plan: Lösungsweg-Planer, erst wenn der Lösungsweg gebaut wird (solutionPlan)
  state.last = { result, plan: undefined, ritter: null };
  state.last.ritter = computeRitter(result);
  drawFigure();
  // Beim Ziehen nur die Skizze nachführen; Tabellen, Lösungsweg, Speichern und Rückgängig folgen beim Loslassen
  if (dragging) {
    refreshInputValues();
    return;
  }
  refreshDerived();
  renderResultHead();
  renderForces();
  schedulePolygon();
  renderRitter();
  scheduleSolution();
  showIssues();
  updateSelfCheck();
  storeModel();
  recordHistory();
}

// ---------- Lösungsweg verzögert neu bauen
// Skizze und Tabellen folgen jeder Eingabe sofort. Der Lösungsweg auch, solange er schnell gebaut ist; braucht er
// länger (grosse Fachwerke), entsteht er erst SOLUTION_DELAY ms nach der letzten Eingabe und ist bis dahin blass.
export const SOLUTION_DELAY = 250;
export const SOLUTION_QUICK_MS = 40;
// Wartezeit bis zum Neuaufbau: 0 = sofort (schnell gebaut oder Druck)
export const solutionDelay = (cost, print = false) => (print || !(cost > SOLUTION_QUICK_MS) ? 0 : SOLUTION_DELAY);
let solutionTimer = 0;
let solutionDirty = false;
let solutionCost = 0; // ms für den letzten Aufbau

function scheduleSolution() {
  solutionDirty = true;
  clearTimeout(solutionTimer);
  const delay = solutionDelay(solutionCost, printing);
  if (!delay) {
    renderSolution();
    return;
  }
  const box = $('solution');
  box.classList.add('fw-stale');
  box.setAttribute('aria-busy', 'true');
  solutionTimer = setTimeout(flushSolution, delay);
}

// jetzt bauen, falls noch ausstehend (Druck, Ende der Verzögerung)
function flushSolution(force = false) {
  clearTimeout(solutionTimer);
  if (!solutionDirty || !state.last) return;
  // Ziehen oder eine schon angestossene Neuberechnung: danach
  if (!force && ((editor && editor.busy()) || pendingFull)) {
    solutionTimer = setTimeout(flushSolution, SOLUTION_DELAY);
    return;
  }
  renderSolution();
}

// Planer für den Lösungsweg, einmal je Rechnung
function solutionPlan() {
  const last = state.last;
  if (!last) return null;
  if (last.plan === undefined) {
    last.plan = null;
    if (mods.plan && last.result && last.result.ok) {
      try {
        last.plan = mods.plan.planSolution(state.model, last.result, { nullCheck: state.view.nullCheck, roman: state.view.roman, pivot: pivotLetter() });
      } catch (error) {
        console.error('Fachwerker: Lösungsweg-Planer fehlgeschlagen', error);
      }
    }
  }
  return last.plan;
}

// Zustandssatz für den Kopf: die Zählformel nach dem Doppelpunkt bleibt beim Umbruch am Handy beisammen (UI-1)
export function statusHtml(text) {
  const colon = text.indexOf(': ');
  if (colon < 0 || !/=/.test(text.slice(colon))) return escapeHtml(text);
  return `${escapeHtml(text.slice(0, colon + 1))} <span class="fw-formula">${escapeHtml(text.slice(colon + 2))}</span>`;
}

function renderResultHead() {
  const model = state.model;
  const result = state.last.result;
  const example = exampleById(state.exampleId);
  const title = (model.title || '').trim();
  const texts = resultTexts(model, result, { roman: state.view.roman, decimals: state.decimals });
  const counts = countsText(model);
  const sub = [example ? L('Beispiel', 'Example') : '', counts || L('leer', 'empty')].filter(Boolean).join(' · ');
  // immer drei Zeilen (Titel, Anzahl, Zustand), je einzeilig: Der Kopf behält beim Zeichnen seine Höhe
  const st = texts.status;
  const cls = st.ok ? 'is-ok' : st.warn ? 'is-warn' : st.hint ? 'is-hint' : 'is-bad';
  const mark = st.ok ? '✓ ' : st.warn ? '! ' : st.hint ? '→ ' : '✕ ';
  // Eingabefehler (X-5): roter Kasten mit ganzem Satz statt der Zustandszeile, gleich hoch (css/fachwerker.css);
  // ein Klick springt zum ersten roten Feld
  const issues = [...issueEntries(model, { roman: state.view.roman }), ...rejectedEntries()].filter((e) => e.level === 'error');
  const errorText = headErrorText(issues);
  const status = errorText
    ? `<span class="fw-status is-bad sol-error fw-head-error"><button type="button" data-goto="${escapeHtml(`${issues[0].ref}|${issues[0].field}`)}" title="${escapeHtml(errorText)}">${escapeHtml(errorText)}</button></span>`
    : `<span class="fw-status ${cls}" title="${escapeHtml(st.text)}">${mark}${statusHtml(st.text)}</span>`;
  setHtml($('taskTitle'), `<strong title="${escapeHtml(title)}">${escapeHtml(title || L('Eigenes Fachwerk', 'Your truss'))}</strong><span>${escapeHtml(sub)}</span>${status}`);
  // ausführliche Meldungen unter der Skizze; Aufbau-Hinweise neutral, nicht als Fehler. Eingabefehler stehen schon
  // im Kasten oben und bei den Feldern
  setHtml($('summary'), (result.status === 'invalid' && errorText ? [] : texts.errors).map((text) => `<div class="sol-error">${escapeHtml(text)}</div>`).join(''));
  const items = [...texts.hints.map((text) => `<li class="note">${escapeHtml(text)}</li>`), ...texts.warnings.map((text) => `<li class="warn">${escapeHtml(text)}</li>`)];
  setHtml($('messages'), items.length ? `<ul class="messages">${items.join('')}</ul>` : '');
}

// „3 Knoten · 3 Stäbe · 2 Lager · 1 Last“ (Ergebniskopf, Zuletzt)
export function countsText(model) {
  if (!model.nodes.length) return '';
  return L(`${plural(model.nodes.length, 'Knoten', 'Knoten')} · ${plural(model.bars.length, 'Stab', 'Stäbe')} · ${plural(model.supports.length, 'Lager', 'Lager')} · ${plural(model.loads.length, 'Last', 'Lasten')}`,
    `${plural(model.nodes.length, 'node', 'nodes')} · ${plural(model.bars.length, 'bar', 'bars')} · ${plural(model.supports.length, 'support', 'supports')} · ${plural(model.loads.length, 'load', 'loads')}`);
}

// Solange „Eigene Lösung prüfen“ offen und ungeprüft ist (html.sc-cover), zeigen Skizze und Tabellen kein Ergebnis:
// Farben, Zug/Druck-Zeichen, Nullstäbe und Spalten würden die Lösung sonst verraten
const covered = () => typeof document !== 'undefined' && document.documentElement.classList.contains('sc-cover');
const coverNote = () => `<p class="fw-cover-note">${escapeHtml(L('Verdeckt, bis du prüfst oder „Lösung zeigen“ wählst.', 'Hidden until you check or choose “Show solution”.'))}</p>`;

function shownResult() {
  return covered() ? null : state.last.result;
}

function renderForces() {
  if (covered()) {
    setHtml($('forcesBody'), coverNote() + forcesHtml(state.model, null, { decimals: state.decimals, roman: state.view.roman, layout: state.view.table, colorBy: 'sign' }));
    return;
  }
  setHtml($('forcesBody'), forcesHtml(state.model, state.last.result, { decimals: state.decimals, roman: state.view.roman, layout: state.view.table, colorBy: state.view.colorBy }));
  $('tableLayout').querySelectorAll('button[data-layout]').forEach((button) => {
    const on = button.dataset.layout === state.view.table;
    button.classList.toggle('on', on);
    button.setAttribute('aria-checked', String(on));
  });
  applyHighlight();
}

// ---------- Krafteck und Cremonaplan (js/cremona.js, js/force-figure.js)

// Breite wie die Skizze (figureWidth): die ganze Karte, auch im Breitbild bis zum Fensterrand; force-figure.js ordnet
// die Zeichnung für diese Breite und den Schrift-Zoom an (nicht als Bild gestreckt)
function polygonWidth() {
  if (printing) return PRINT_WIDTH;
  const box = $('polygonBody');
  if (!box) return 600;
  const style = getComputedStyle(box);
  const inner = box.clientWidth - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0');
  return Math.round(Math.min(1600, Math.max(260, inner || 600)));
}

// Fensterhöhe in CSS-px der Seite (Schrift-Zoom herausgerechnet): Krafteck und Cremonaplan dürfen im breiten Fenster
// bis 80 % davon hoch werden. Erst ab 640 px Breite (sonst begrenzt die Breite; am Handy kein Neuzeichnen, wenn die
// Adressleiste beim Rollen ein- und ausfährt), nicht im Druck.
function polygonViewHeight() {
  if (printing || polygonWidth() < 640) return 0;
  const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  return Math.round(window.innerHeight / zoom);
}

// Meldung eines Moduls ({ code, params }) oder ein Ersatztext
const errorText = (error, fallback) => (error && error.code ? messageText(error) : fallback);

// force-figure.js liefert { svg, scale, pxPerKN }; ältere Fassungen einen Text
const svgOf = (out) => (typeof out === 'string' ? out : (out && out.svg) || '');
// Höhe einer gezeichneten Figur (Attribut height des äusseren svg)
export const svgHeight = (out) => {
  const match = /^\s*<svg\b[^>]*?\sheight="([\d.]+)"/.exec(svgOf(out));
  return match ? Number(match[1]) : 0;
};

// Druck: Lageplan, Plan, Legende und Massstab zusammen höchstens eine A4-Seite (ZE-6) – sonst den Plan kleiner zeichnen
// (grösserer Massstab), statt ihn über zwei Seiten zu schneiden. draw(opts) zeichnet; opts.maxHeight wird verkleinert.
export function fitHeight(draw, opts, limit, floor = 140) {
  let out = draw(opts);
  for (let i = 0; i < 4 && svgHeight(out) > limit && opts.maxHeight > floor; i++) {
    opts.maxHeight = Math.max(floor, opts.maxHeight - (svgHeight(out) - limit) - 10);
    out = draw(opts);
  }
  return out;
}

// Krafteck/Cremonaplan bei jeder Eingabe (Entscheid 13.12., LE-5): Ist das Zeichnen teuer (grosse Fachwerke im
// Cremonaplan, über SOLUTION_QUICK_MS), entsteht es wie der Lösungsweg erst SOLUTION_DELAY ms nach der letzten
// Eingabe und ist bis dahin blass; jeder andere Anlass (Knotenwahl, Ansicht, Druck) zeichnet sofort.
let polygonTimer = 0;
let polygonCost = 0;
function schedulePolygon() {
  clearTimeout(polygonTimer);
  const delay = solutionDelay(polygonCost, printing);
  if (!delay) {
    renderPolygon();
    return;
  }
  const box = $('polygonBody');
  box.classList.add('fw-stale');
  box.setAttribute('aria-busy', 'true');
  polygonTimer = setTimeout(() => {
    if ((editor && editor.busy()) || pendingFull) schedulePolygon();
    else if (state.last) renderPolygon();
  }, delay);
}

function renderPolygon() {
  clearTimeout(polygonTimer);
  const started = performance.now();
  try {
    renderPolygonNow();
  } finally {
    polygonCost = performance.now() - started;
    const box = $('polygonBody');
    box.classList.remove('fw-stale');
    box.removeAttribute('aria-busy');
  }
}

function renderPolygonNow() {
  const model = state.model;
  const result = state.last.result;
  const p = state.polygon;
  // Knotenwahl
  // Knoten in der Reihenfolge des Kräfteplans (cremona.js nodeSequence: zuerst Knoten mit höchstens zwei Unbekannten)
  let order = model.nodes.map((n) => n.id);
  try {
    if (mods.cremona && typeof mods.cremona.nodeSequence === 'function' && result.ok) {
      const seq = mods.cremona.nodeSequence(model);
      const ids = (Array.isArray(seq) ? seq : (seq && (seq.steps || seq.order || seq.nodes)) || []).map((e) => (typeof e === 'object' && e !== null ? e.node ?? e.id : e)).filter((id) => order.includes(id));
      if (ids.length) order = [...ids, ...order.filter((id) => !ids.includes(id))];
    }
  } catch {
    // Reihenfolge der Knotenliste
  }
  // ohne eigene Wahl: der erste Knoten des Kräfteplans
  const nodeId = model.nodes.some((n) => n.id === p.node) ? p.node : order.length ? order[0] : null;
  setHtml($('polygonNode'), order.map((id) => `<option value="${id}"${id === nodeId ? ' selected' : ''}>${escapeHtml(nodeName(model, id, state.view.roman))}</option>`).join(''));
  $('polygonReadOff').checked = !!p.readOff;
  $('polygonNode').value = nodeId === null ? '' : String(nodeId);
  $('polygonSense').value = p.sense;
  // FW2-21: im Cremonaplan steuert die Knotenwahl nur die hervorgehobene Fläche
  $('polygonNodeLabel').querySelector('span').textContent = T(p.mode === 'cremona' ? 'polygonNodeHighlight' : 'polygonNode');
  $('polygonMode').querySelectorAll('button[data-mode]').forEach((button) => {
    const on = button.dataset.mode === p.mode;
    button.classList.toggle('on', on);
    button.setAttribute('aria-checked', String(on));
  });
  const note = (text) => `<p class="fw-empty">${escapeHtml(text)}</p>`;
  const usable = result.ok && !!mods.cremona && !!mods.forceFigure && !covered();
  for (const id of ['polygonNode', 'polygonReadOff', 'polygonSense']) $(id).disabled = !usable;
  // „Andere Reihenfolge …“ nur im Krafteck je Knoten und ab vier Kräften (drei Kräfte ergeben immer dasselbe Dreieck)
  $('polygonVariant').hidden = true;
  polygonShown = null;
  $('polygonMode').querySelectorAll('button').forEach((button) => { button.disabled = !usable; });
  if (!result.ok) {
    setHtml($('polygonBody'), note(L('Krafteck und Cremonaplan erscheinen, sobald das Fachwerk lösbar ist.', 'The force polygon and the Cremona diagram appear as soon as the truss can be solved.')));
    return;
  }
  if (!mods.cremona || !mods.forceFigure) {
    setHtml($('polygonBody'), note(L('Krafteck und Cremonaplan folgen in Kürze.', 'Force polygon and Cremona diagram coming soon.')));
    return;
  }
  if (covered()) {
    setHtml($('polygonBody'), coverNote());
    return;
  }
  const clockwise = p.sense === 'cw';
  // im Druck niedriger (Krafteck 300 px, Cremonaplan 380 px statt bis 480/560 px oder 80 % der Fensterhöhe), damit es
  // mit dem Lösungsweg auf eine Seite passt
  const opts = { width: polygonWidth(), viewHeight: polygonViewHeight(), decimals: state.decimals, roman: state.view.roman, colorBy: state.view.colorBy, style: state.view.style, readOff: !!p.readOff, clockwise };
  if (printing) opts.maxHeight = p.mode === 'node' ? PRINT_POLYGON_H : PRINT_CREMONA_H;
  try {
    if (p.mode === 'node') {
      if (nodeId === null) {
        setHtml($('polygonBody'), note(L('Erst Knoten setzen.', 'Place nodes first.')));
        return;
      }
      // eigene Reihenfolge (Fenster „Andere Reihenfolge“); passt sie nicht mehr zum Fachwerk, gilt wieder der Umlaufsinn
      const order = p.orders[nodeId] || null;
      const data = mods.cremona.forcePolygon(model, result, nodeId, { clockwise, roman: state.view.roman, colorBy: state.view.colorBy, order });
      if (!data || data.ok === false) {
        setHtml($('polygonBody'), note(errorText(data && data.error, L('Das Krafteck liess sich nicht zeichnen.', 'The force polygon could not be drawn.'))));
        return;
      }
      if (order && !data.variant) delete p.orders[nodeId];
      const forces = data.vectors.filter((v) => v.F > data.tolerance).length;
      const choose = forces >= 4 && typeof mods.cremona.polygonVariants === 'function' && typeof mods.forceFigure.drawPolygonThumb === 'function';
      $('polygonVariant').hidden = !choose;
      polygonShown = { nodeId, label: data.label };
      // Hinweis unter dem Krafteck (nicht im Druck): andere Reihenfolge gewählt, oder die Figur überschneidet sich
      let hint = '';
      if (choose && !printing && data.variant) {
        hint = `<p class="fw-variant-hint">${escapeHtml(L('Andere Reihenfolge als im Cremonaplan.', 'Different order from the Cremona diagram.'))} <button type="button" class="small" data-variant-reset>${escapeHtml(L('Zurück zur Reihenfolge des Cremonaplans', 'Back to the Cremona order'))}</button></p>`;
      } else if (choose && !printing && data.crossing) {
        hint = `<p class="fw-variant-hint">${escapeHtml(L('Dieses Krafteck überschneidet sich.', 'This force polygon overlaps itself.'))} <button type="button" class="small" data-variant-open>${escapeHtml(L('Andere Reihenfolge …', 'Other order …'))}</button></p>`;
      }
      setHtml($('polygonBody'), svgOf(mods.forceFigure.drawForcePolygon(data, { ...opts, withNode: true })) + hint);
    } else {
      const data = mods.cremona.cremonaPlan(model, result, { clockwise, roman: state.view.roman, colorBy: state.view.colorBy });
      if (!data || data.ok === false) {
        setHtml($('polygonBody'), note(errorText(data && data.error, L('Der Cremonaplan liess sich nicht zeichnen.', 'The Cremona diagram could not be drawn.'))));
        return;
      }
      const draw = (o) => mods.forceFigure.drawCremona(data, { ...o, node: nodeId });
      setHtml($('polygonBody'), svgOf(printing ? fitHeight(draw, opts, PRINT_CREMONA_TOTAL) : draw(opts)));
    }
  } catch (error) {
    console.error('Fachwerker: Krafteck/Cremonaplan fehlgeschlagen', error);
    setHtml($('polygonBody'), note(L('Das Krafteck liess sich nicht zeichnen.', 'The force polygon could not be drawn.')));
  }
  applyHighlight();
}

// Krafteck in anderer Reihenfolge (cremona.js polygonVariants): Fenster mit kleinen Bildern, die heutige Reihenfolge
// (wie im Cremonaplan) zuerst, dann die offensten ohne Überschneidung. Ein Klick übernimmt die Figur für diesen Knoten.
let polygonShown = null; // { nodeId, label } des gezeigten Kraftecks
let variantChoices = []; // Schlüssel je Bild im Fenster (null = Umlaufsinn)
function openVariants() {
  if (!polygonShown || !state.last || !state.last.result.ok || !mods.cremona || !mods.forceFigure) return;
  const model = state.model;
  const result = state.last.result;
  const p = state.polygon;
  const { nodeId } = polygonShown;
  const clockwise = p.sense === 'cw';
  const common = { roman: state.view.roman, colorBy: state.view.colorBy };
  const pv = mods.cremona.polygonVariants(model, result, nodeId, { clockwise, ...common });
  if (!pv || !pv.ok) return;
  const chosen = p.orders[nodeId] ? p.orders[nodeId].join(' ') : '';
  const cards = [];
  variantChoices = [null];
  const firstNote = pv.current.crossing ? L('überschneidet sich', 'overlaps itself') : pv.current.best ? L('am offensten', 'most open') : '';
  cards.push({ title: L('wie im Cremonaplan', 'as in the Cremona diagram'), note: firstNote, bad: pv.current.crossing, order: null, on: !chosen });
  pv.variants.forEach((v, i) => {
    variantChoices.push(v.keys);
    // die offenste heisst so (ausser die heutige ist es), die übrigen sind ab 1 gezählt
    const nr = pv.current.best ? i + 1 : i;
    const title = nr === 0 ? L('am offensten', 'most open') : L(`Variante ${nr}`, `Variant ${nr}`);
    cards.push({ title, note: v.convex ? L('konvex', 'convex') : '', bad: false, order: v.keys, on: v.keys.join(' ') === chosen });
  });
  $('variantTitle').textContent = L(`Andere Reihenfolge · Knoten ${pv.label}`, `Other order · node ${pv.label}`);
  const shown = pv.variants.length;
  let text = '';
  if (!shown) text = L('Keine andere Reihenfolge ohne Überschneidung.', 'No other order without overlaps.');
  else if (!pv.complete) text = L(`Bei ${pv.forces} Kräften gibt es sehr viele Reihenfolgen; die Suche endet nach einer Zehntelsekunde. Hier stehen die offensten der ${pv.count} bis dahin gefundenen Figuren.`, `With ${pv.forces} forces there are very many orders; the search stops after a tenth of a second. Shown are the most open of the ${pv.count} figures found so far.`);
  else if (pv.count > shown + 1) text = L(`${pv.count} Figuren ohne Überschneidung; hier stehen die offensten.`, `${pv.count} figures without overlaps; the most open are shown.`);
  $('variantNote').textContent = text;
  $('variantNote').hidden = !text;
  const dialog = $('variantDialog');
  const list = $('variantList');
  setHtml(list, '');
  if (!dialog.open) dialog.showModal();
  // Bilder in der Breite der Kachel zeichnen (nicht verkleinert, Namen bleiben 11 px): am Handy zwei Spalten, mit
  // grosser Schrift eine, am Bildschirm drei bis vier
  const W = list.clientWidth || 300;
  const GAP = 10;
  const cols = Math.min(4, Math.max(W >= 290 ? 2 : 1, Math.floor((W + GAP) / 210)));
  const cardW = (W - (cols - 1) * GAP) / cols;
  const width = Math.max(120, Math.floor(cardW - 15));
  const height = Math.round(width * 0.72);
  list.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  const thumb = (order) => svgOf(mods.forceFigure.drawPolygonThumb(mods.cremona.forcePolygon(model, result, nodeId, { clockwise, ...common, order }), { style: state.view.style, colorBy: state.view.colorBy, width, height }));
  setHtml(list, cards.map((c, i) => `<button type="button" class="fw-variant${c.bad ? ' bad' : ''}" data-variant="${i}" aria-pressed="${c.on}"><span class="fw-variant-cap"><b>${escapeHtml(c.title)}</b>${c.note ? ` <span class="fw-variant-tag">${escapeHtml(c.note)}</span>` : ''}</span>${thumb(c.order)}</button>`).join(''));
  // Fokus auf die gezeigte Figur; das Fenster beginnt oben (showModal setzt den Fokus vorher auf „Schliessen“ unten)
  const pressed = list.querySelector('[aria-pressed="true"]');
  if (pressed) pressed.focus({ preventScroll: true });
  dialog.scrollTop = 0;
  if (pressed && pressed.dataset.variant !== '0') pressed.scrollIntoView({ block: 'nearest' });
}

// index: Bild im Fenster (0 = Umlaufsinn); ohne Fenster (Hinweis „Zurück zur Reihenfolge des Cremonaplans“) gilt 0
function chooseVariant(index) {
  if (!polygonShown) return;
  const keys = index > 0 && index < variantChoices.length ? variantChoices[index] : null;
  if (keys) state.polygon.orders[polygonShown.nodeId] = keys.slice();
  else delete state.polygon.orders[polygonShown.nodeId];
  storeModel();
  renderPolygon();
}

function pickPolygonNode(nodeId) {
  if (state.polygon.node === nodeId) return;
  state.polygon.node = nodeId;
  if (state.last) renderPolygon();
}

// ---------- Ritterschnitt (js/ritter.js)

function cutBarsValid() {
  const ids = new Set(state.model.bars.map((b) => b.id));
  state.cut.bars = state.cut.bars.filter((id) => ids.has(id));
  return state.cut.bars;
}

// Ritterschnitt zum aktuellen Schnitt rechnen; den gerechneten Teil (side) zeigt die Skizze violett
function computeRitter(result) {
  const bars = cutBarsValid();
  state.cut.side = [];
  if (!cutReady(bars) || !result || !result.ok || !mods.ritter) return null;
  try {
    const cut = mods.ritter.ritterCut(state.model, result, bars, { roman: state.view.roman });
    if (cut && cut.ok && cut.sides && cut.sides[cut.side]) state.cut.side = cut.sides[cut.side].nodes || [];
    return cut;
  } catch (error) {
    console.error('Fachwerker: Ritterschnitt fehlgeschlagen', error);
    return { ok: false, error: null };
  }
}

// Ritterschnitt durch 2 (Kurs „Schnitt 1–1“) oder 3 Stäbe; ob er gültig ist, entscheidet ritterCut
export const cutReady = (bars) => Array.isArray(bars) && (bars.length === 2 || bars.length === 3);
const sameSet = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

// Nummer eines Schnitts wie im Kurs (Schnitt 1–1, 2–2 …): Position in der Liste der Vorschläge, eigene Schnitte
// zählen danach weiter
export function cutNumber(bars, suggestions, previous = { bars: [], number: 0 }, count = 0) {
  if (!cutReady(bars)) return { number: 0, count };
  const k = suggestions.findIndex((sug) => Array.isArray(sug.bars) && sameSet(sug.bars, bars));
  if (k >= 0) return { number: k + 1, count };
  if (previous.number && sameSet(previous.bars, bars)) return { number: previous.number, count };
  return { number: suggestions.length + count + 1, count: count + 1 };
}

function setCut(bars, line = null) {
  const list = [...new Set(bars)].slice(0, 3);
  const numbered = cutNumber(list, currentSuggestions(), state.cut, state.cutCount || 0);
  state.cutCount = numbered.count;
  state.cut = { bars: list, line, side: [], number: numbered.number };
  if (state.last) {
    state.last.ritter = computeRitter(state.last.result);
    renderRitter();
    if (state.view.method === 'ritter') renderSolution();
  }
  scheduleFigure();
  storeModel();
}

function toggleCutBar(id) {
  const bars = cutBarsValid().slice();
  const at = bars.indexOf(id);
  if (at >= 0) bars.splice(at, 1);
  else {
    bars.push(id);
    if (bars.length > 3) bars.shift();
  }
  setCut(bars);
  if (cutReady(bars)) toast(L(`Schnitt durch ${bars.length} Stäbe – Ergebnis in der Karte „Ritterschnitt“.`, `Section through ${bars.length} bars – result in the “Method of sections” card.`));
}

function setCutLine(p, q) {
  let bars = [];
  try {
    bars = mods.ritter && typeof mods.ritter.barsCrossingLine === 'function' ? mods.ritter.barsCrossingLine(state.model, p, q) : barsCrossingSegment(state.model, p, q);
    if (!Array.isArray(bars)) bars = barsCrossingSegment(state.model, p, q);
  } catch {
    bars = barsCrossingSegment(state.model, p, q);
  }
  bars = bars.map((b) => (typeof b === 'object' && b !== null ? b.id : b)).filter((id) => Number.isInteger(id));
  if (!cutReady(bars)) {
    toast(bars.length
      ? L(`Die Linie schneidet ${bars.length} ${bars.length === 1 ? 'Stab' : 'Stäbe'} – für den Ritterschnitt 2 oder 3.`, `The line cuts ${bars.length} ${bars.length === 1 ? 'bar' : 'bars'} – the method of sections needs 2 or 3.`)
      : L('Die Linie schneidet keinen Stab – der bisherige Schnitt bleibt.', 'The line does not cut any bar – the previous section stays.'), 4500);
  }
  if (!bars.length) {
    scheduleFigure();
    return;
  }
  setCut(bars.slice(0, 3), [p, q]);
  if (cutReady(bars)) toast(L(`Schnitt durch ${bars.length} Stäbe – Ergebnis in der Karte „Ritterschnitt“.`, `Section through ${bars.length} bars – result in the “Method of sections” card.`));
}

const pointOf = (q) => (Array.isArray(q) ? q : q && Number.isFinite(q.x) ? [q.x, q.z] : null);

function renderRitter() {
  const model = state.model;
  const result = state.last.result;
  const bars = cutBarsValid();
  const chips = bars.map((id) => `<button type="button" class="fw-chip" data-cut-remove="${id}" title="${escapeHtml(L('Aus dem Schnitt nehmen', 'Remove from the section'))}"><span class="fw-chip-name">${htmlBarName(barLabel(model, id))}</span><span class="fw-chip-x" aria-hidden="true">✕</span></button>`).join('');
  const parts = [];
  parts.push(`<div class="fw-cut-row"><span class="fw-cut-label">${escapeHtml(L('Geschnittene Stäbe:', 'Bars cut:'))}</span>${chips || `<span class="fw-muted">${escapeHtml(L('keine', 'none'))}</span>`}`
    + `${bars.length ? `<button type="button" class="small" data-cut-clear>${escapeHtml(L('Schnitt aufheben', 'Clear section'))}</button>` : ''}`
    + `${state.tool !== 'cut' ? `<button type="button" class="small" data-cut-tool>${escapeHtml(L('Werkzeug „Schnitt“', '“Section” tool'))}</button>` : ''}</div>`);
  ritterSuggestions = [];
  if (!result.ok) {
    parts.push(`<p class="fw-empty">${escapeHtml(L('Der Ritterschnitt braucht ein lösbares Fachwerk.', 'The method of sections needs a solvable truss.'))}</p>`);
  } else if (!mods.ritter) {
    parts.push(`<p class="fw-empty">${escapeHtml(L('Der Ritterschnitt folgt in Kürze.', 'The method of sections is coming soon.'))}</p>`);
  } else {
    // Vorschläge: alle gültigen Schnitte durch 2 oder 3 Stäbe, nummeriert 1–1, 2–2 … wie suggestCuts sie ordnet
    ritterSuggestions = currentSuggestions();
    if (ritterSuggestions.length) {
      const chip = (sug, i) => {
        const on = sameSet(sug.bars, bars);
        return `<button type="button" class="fw-chip fw-suggest${on ? ' is-on' : ''}" data-cut-suggest="${i}" aria-pressed="${on}"><strong>${i + 1}–${i + 1}</strong><span class="fw-chip-name">${sug.bars.map((id) => htmlBarName(barLabel(model, id))).join(' · ')}</span></button>`;
      };
      parts.push(`<div class="fw-cut-row"><span class="fw-cut-label">${escapeHtml(L('Vorschläge:', 'Suggestions:'))}</span>${ritterSuggestions.map(chip).join('')}</div>`);
    }
    if (cutReady(bars)) parts.push(covered() ? coverNote() : ritterResultHtml(model, result, state.last.ritter));
    else parts.push(`<p class="fw-muted">${escapeHtml(L('2 oder 3 Stäbe wählen: Werkzeug „Schnitt“ oder einen Vorschlag anklicken.', 'Choose 2 or 3 bars: “Section” tool or click a suggestion.'))}</p>`);
  }
  setHtml($('ritterBody'), parts.join(''));
  enhanceSteps($('ritterBody'), { explain: document.documentElement.dataset.solMode === 'explain' });
  applyHighlight();
}

let ritterSuggestions = [];

// Vorschläge zum Ritterschnitt (ritter.js suggestCuts): hängen nur von Knoten und Stäben ab, darum je Geometrie
// gemerkt (eine geänderte Last rechnet sie nicht neu)
let suggestionCache = { key: null, list: [] };
export const geometryKey = (model) => `${model.nodes.map((n) => `${n.id},${n.x},${n.z}`).join(';')}|${model.bars.map((b) => `${b.id},${b.a},${b.b}`).join(';')}`;

function currentSuggestions() {
  const last = state.last;
  if (!last || !last.result || !last.result.ok || !mods.ritter || typeof mods.ritter.suggestCuts !== 'function') return [];
  if (!last.suggestions) {
    const key = geometryKey(state.model);
    if (suggestionCache.key !== key) {
      let list = [];
      try {
        list = (mods.ritter.suggestCuts(state.model, last.result, {}) || []).filter((sug) => sug && cutReady(sug.bars));
      } catch (error) {
        console.error('Fachwerker: Vorschläge zum Ritterschnitt fehlgeschlagen', error);
      }
      suggestionCache = { key, list };
    }
    last.suggestions = suggestionCache.list;
  }
  return last.suggestions;
}

function ritterResultHtml(model, result, cut) {
  if (!cut || cut.ok === false) return `<div class="sol-error">${escapeHtml(errorText(cut && cut.error, L('Der Ritterschnitt liess sich nicht rechnen.', 'The method of sections could not be calculated.')))}</div>`;
  try {
    // Lösungsweg-HTML aus solution.js, sobald es den Ritterschnitt kann; sonst die Gleichungen hier
    if (mods.solution && typeof mods.solution.renderRitter === 'function') {
      return mods.solution.renderRitter(model, result, cut, { decimals: state.decimals, roman: state.view.roman, explain: document.documentElement.dataset.solMode === 'explain', number: state.cut.number || 1 });
    }
    return `<div class="fw-ritter-steps">${ritterHtml(model, result, cut, { decimals: state.decimals, roman: state.view.roman })}</div>`;
  } catch (error) {
    console.error('Fachwerker: Ritterschnitt fehlgeschlagen', error);
    return `<div class="sol-error">${escapeHtml(L('Der Ritterschnitt liess sich nicht darstellen.', 'The method of sections could not be shown.'))}</div>`;
  }
}

// ---------- Lösungsweg (js/solution.js)

// Umschalter „Verfahren“ (Einsetzen | Cramer | Ritter) und die Zeile dazu im Ausdruck
function renderMethodSwitch() {
  const method = normalizeMethod(state.view.method);
  $('methodSwitch').querySelectorAll('button[data-method]').forEach((button) => {
    const on = button.dataset.method === method;
    button.classList.toggle('on', on);
    button.setAttribute('aria-checked', String(on));
  });
  $('methodPrint').textContent = `${T('methodLabel')}: ${methodName(method)}`;
}

function renderSolution() {
  const started = performance.now();
  clearTimeout(solutionTimer);
  solutionDirty = false;
  hideTerm();
  renderMethodSwitch();
  const box = $('solution');
  box.classList.remove('fw-stale');
  box.removeAttribute('aria-busy');
  const status = state.last && state.last.result ? state.last.result.status : '';
  if (status === 'empty' || status === 'noSupport') {
    setHtml(box, `<p class="sol-blocked">${escapeHtml(!state.model.nodes.length
      ? L('Noch kein Fachwerk. Der Lösungsweg erscheint, sobald Knoten, Stäbe, Lager und Lasten eingegeben sind.', 'No truss yet. The worked solution appears as soon as nodes, bars, supports and loads are entered.')
      : L('Der Lösungsweg erscheint, sobald das Fachwerk Stäbe und Lager hat (nächster Schritt: siehe Hinweis unter der Skizze).', 'The worked solution appears as soon as the truss has bars and supports (next step: see the note below the sketch).'))}</p>`);
    return;
  }
  if (!mods.solution) {
    setHtml(box, `<p class="sol-blocked">${escapeHtml(L('Der Lösungsweg folgt in Kürze. Die Ergebnisse stehen schon in der Skizze und in der Tabelle „Stabkräfte und Lagerkräfte“.', 'The worked solution is coming soon. The results are already shown in the sketch and in the table “Bar forces and support reactions”.'))}</p>`);
    return;
  }
  const explain = document.documentElement.dataset.solMode === 'explain';
  let html = '';
  // Übersicht (Schritte zu): Formeln erst beim Aufklappen setzen (memoizeKatex), im Ausdruck alle
  lazyTex = !printing && document.documentElement.dataset.solMode === 'overview';
  try {
    html = mods.solution.renderSolution(state.model, state.last.result, solutionPlan(), solutionOptions({ decimals: state.decimals, view: state.view, cut: state.cut }, { explain, lang: lang() }));
  } catch (error) {
    console.error('Fachwerker: Lösungsweg fehlgeschlagen', error);
    html = `<div class="sol-error">${escapeHtml(L('Der Lösungsweg liess sich nicht erstellen.', 'The worked solution could not be created.'))}</div>`;
  } finally {
    lazyTex = false;
  }
  const open = [...box.querySelectorAll('details[open] > summary')].map((s) => s.textContent);
  setHtml(box, typeof html === 'string' ? html : String(html && html.html || ''));
  collectTerms(box);
  box.querySelectorAll('details > summary').forEach((s) => { if (open.includes(s.textContent)) s.parentElement.open = true; });
  enhanceSteps(box, { explain, changed: () => renderLazyTex() });
  solutionCost = performance.now() - started;
}

// ---------- Lösungsweg: Glied einer Momentensumme überfahren → Kraft, Hebelarm und Drehpunkt in der Skizze
// Die Glieder tragen data-term, die Angaben dazu stehen in <div class="fw-terms" data-terms> (solution.js). Ist die
// Skizze weggescrollt, zeigt eine kleine Ansicht unten rechts (bzw. oben) den Ausschnitt mit dem Hebelarm.

let termInfos = new Map();
let activeTerm = null;
let peekBuilt = null; // { term, svg }: wofür die kleine Ansicht gebaut ist (beim Scrollen nur ein-/ausblenden)
let peekFrame = 0;
let tipSize = null; // Grösse des Tooltips, einmal je Glied gemessen

function collectTerms(box) {
  termInfos = new Map();
  box.querySelectorAll('.fw-terms').forEach((element) => {
    try {
      for (const info of JSON.parse(element.dataset.terms || '[]')) termInfos.set(info.key, info);
    } catch (error) {
      // unlesbare Angaben: dieses Glied bleibt ohne Vorschau
    }
  });
}

const figureSvg = () => $('figure').querySelector('svg');
// Verweise, die zur Kraft gehören: Lager samt Reaktionspfeil und -beschriftung
const termFocus = (ref) => new Set(ref ? [ref, ref.startsWith('S:') ? `R:${ref.slice(2)}` : null].filter(Boolean) : []);

function showTerm(element, event) {
  const info = termInfos.get(element.dataset.term);
  if (!info) return;
  activeTerm = element;
  element.classList.add('term-active');
  setHover(info.ref, 'solution');
  drawLever(figureSvg(), state.frame, info);
  const tip = $('termTip');
  tip.innerHTML = info.tip;
  tip.hidden = false;
  tipSize = null;
  positionTip(event);
  showFigurePeek(event);
}

function hideTerm() {
  if (!activeTerm) return;
  activeTerm.classList.remove('term-active');
  activeTerm = null;
  $('termTip').hidden = true;
  $('figurePeek').hidden = true;
  $('figurePeek').replaceChildren();
  peekBuilt = null;
  tipSize = null;
  removeLever(figureSvg());
  setHover(null);
}

// Tooltip neben dem Zeiger, mit 8 px Abstand im Bild (sonst über dem Zeiger); Schrift-Zoom wie in revealRow
function positionTip(event) {
  const tip = $('termTip');
  if (tip.hidden || !event || !Number.isFinite(event.clientX)) return;
  const z = pageZoom();
  const viewW = document.documentElement.clientWidth;
  const viewH = document.documentElement.clientHeight;
  if (!tipSize) {
    // zuerst links ansetzen, damit die Breite nach dem Umbruch gemessen wird
    tip.style.left = '8px';
    tip.style.top = '0px';
    tipSize = { w: tip.offsetWidth, h: tip.offsetHeight };
  }
  const w = tipSize.w * z;
  const h = tipSize.h * z;
  const left = Math.max(8, Math.min(viewW - w - 8, event.clientX + 14));
  let top = event.clientY + 18;
  if (top + h > viewH - 8) top = Math.max(8, event.clientY - h - 12);
  tip.style.left = `${left / z}px`;
  tip.style.top = `${top / z}px`;
}

export const PEEK_MAX_W = 440;
export const PEEK_MAX_H = 0.35;

// Ecke für die kleine Ansicht: vier Ecken mit 14 px Rand (oben unter der Kopfzeile, top = deren Unterkante); keep:
// Rechtecke, die frei bleiben sollen (Schritt, Tooltip). Liefert { x, y, cover } – cover: verdeckte Fläche in px².
export function choosePeekCorner({ width, height, viewW, viewH, top = 0, keep = [] }) {
  const center = keep.length ? { x: (keep[0].left + keep[0].right) / 2, y: (keep[0].top + keep[0].bottom) / 2 } : { x: viewW / 2, y: viewH / 2 };
  let best = null;
  for (const y of [viewH - 14 - height, top + 10]) {
    for (const x of [viewW - 14 - width, 14]) {
      const cover = keep.reduce((sum, r) => sum + Math.max(0, Math.min(x + width, r.right) - Math.max(x, r.left)) * Math.max(0, Math.min(y + height, r.bottom) - Math.max(y, r.top)), 0);
      const dist = Math.hypot(x + width / 2 - center.x, y + height / 2 - center.y);
      if (!best || cover < best.cover - 1 || (Math.abs(cover - best.cover) <= 1 && dist > best.dist + 1)) best = { x, y, cover, dist };
    }
  }
  return { x: best.x, y: best.y, cover: best.cover };
}

// Kleine Ansicht: nur wenn die Skizze grösstenteils weggescrollt ist; Kopie mit Markierung und Hebelarm, auf den
// Ausschnitt um Kraft, Hebelarm und Drehpunkt zugeschnitten, gegenüber dem Mauszeiger
function showFigurePeek(event) {
  const peek = $('figurePeek');
  const svg = figureSvg();
  const rect = $('figure').getBoundingClientRect();
  const topbar = document.querySelector('.topbar');
  const top = topbar ? Math.max(0, topbar.getBoundingClientRect().bottom) : 0;
  const visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, top);
  const info = activeTerm ? termInfos.get(activeTerm.dataset.term) : null;
  if (!svg || !info || visible > Math.min(rect.height, window.innerHeight - top) * 0.5) {
    peek.hidden = true;
    return;
  }
  // schon für dieses Glied und diese Skizze gebaut und sichtbar: nichts zu tun
  if (!event && !peek.hidden && peekBuilt && peekBuilt.term === activeTerm && peekBuilt.svg === svg) return;
  const copy = svg.cloneNode(true);
  copy.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
  copy.removeAttribute('id');
  copy.setAttribute('aria-hidden', 'true');
  const focus = termFocus(info.ref);
  fadePeek(copy, focus, info.pivotRef);
  const region = peekRegion(svg, focus);
  if (region) copy.setAttribute('viewBox', `${region.x} ${region.y} ${region.width} ${region.height}`);
  const z = pageZoom();
  // höchstens 440 px breit und 35 % der Fensterhöhe hoch (FW-16; Grundmasse in fachwerker.css)
  peek.style.width = z === 1 ? '' : `${Math.min(PEEK_MAX_W, window.innerWidth - 28) / z}px`;
  copy.style.maxHeight = z === 1 ? '' : `${(window.innerHeight * PEEK_MAX_H) / z}px`;
  peek.classList.remove('at-top');
  peek.replaceChildren(copy);
  peek.hidden = false;
  // Ecke wählen (FW-16): die, welche den ganzen Schritt (Gleichung samt Folgezeilen) und den Tooltip am wenigsten
  // verdeckt, bei Gleichstand die am weitesten vom Schritt entfernte. Verdeckt jede Ecke etwas, die Höhe auf den
  // freien Platz über bzw. unter dem Schritt begrenzen.
  const viewW = document.documentElement.clientWidth;
  const width = peek.offsetWidth * z;
  const block = (activeTerm.closest('.sol-body, .sol-key, .sol-eq') || activeTerm).getBoundingClientRect();
  const tip = $('termTip');
  const corner = choosePeekCorner({
    width, height: peek.offsetHeight * z, viewW, viewH: window.innerHeight, top,
    keep: [block, ...(tip.hidden ? [] : [tip.getBoundingClientRect()])],
  });
  if (corner.cover > 0) {
    const above = block.top - (top + 10) - 10;
    const below = window.innerHeight - 14 - block.bottom - 10;
    copy.style.maxHeight = `${Math.max(90, Math.max(above, below) - 30) / z}px`;
    corner.y = above > below ? top + 10 : window.innerHeight - 14 - peek.offsetHeight * z;
  }
  peek.style.left = `${corner.x / z}px`;
  peek.style.top = `${corner.y / z}px`;
  peek.style.right = 'auto';
  peek.style.bottom = 'auto';
  peekBuilt = { term: activeTerm, svg };
}

function initTermHover() {
  const box = $('solution');
  box.addEventListener('pointerover', (event) => {
    const element = event.target.closest('[data-term]');
    if (!element || element === activeTerm || !termInfos.has(element.dataset.term)) return;
    hideTerm();
    showTerm(element, event);
  });
  box.addEventListener('pointerout', (event) => {
    // Antippen (Touch): bleibt stehen, bis woanders hingetippt wird
    if (event.pointerType === 'touch') return;
    const element = event.target.closest('[data-term]');
    if (!element || (event.relatedTarget && element.contains(event.relatedTarget))) return;
    hideTerm();
  });
  box.addEventListener('pointermove', (event) => { if (activeTerm) positionTip(event); });
  document.addEventListener('pointerdown', (event) => {
    const onTerm = event.target instanceof Element && event.target.closest('[data-term]');
    if (activeTerm && event.pointerType === 'touch' && !onTerm) hideTerm();
  });
  // Touch: übernimmt der Browser die Geste zum Scrollen, kommt pointercancel – dann nichts stehen lassen
  box.addEventListener('pointercancel', (event) => { if (event.pointerType === 'touch') hideTerm(); });
  window.addEventListener('scroll', () => {
    if (!activeTerm || peekFrame) return;
    peekFrame = requestAnimationFrame(() => {
      peekFrame = 0;
      if (activeTerm) showFigurePeek();
    });
  }, { passive: true });
}

// KaTeX: Dieselbe Formel ergibt immer dasselbe HTML. Merken statt neu setzen spart den grössten Teil der Rechenzeit je
// Eingabe (Umschalten von Stufe, Verfahren, Sprache, Schrift-Zoom: fast alles aus dem Speicher). shared/steps.js ruft
// renderToString immer mit denselben Optionen auf, nur displayMode wechselt.
// Während lazyTex gibt renderToString nur einen Platzhalter <span class="fw-tex" data-tex="Nummer"> zurück;
// renderLazyTex() setzt die Formeln, sobald sie sichtbar sind (Ergebniszeilen, offene Schritte, Druck). Bei grossen
// Fachwerken liegen so nicht Hunderttausende KaTeX-Elemente zugeklappt im Dokument.
let lazyTex = false;
let katexRender = null;
const texIds = new Map(); // D/T + Quelle → Nummer
let texSources = []; // Nummer → [Quelle, Optionen]

function memoizeKatex() {
  const katex = window.katex;
  if (!katex || katex.fwMemo) return;
  const original = katex.renderToString.bind(katex);
  const cache = new Map();
  katexRender = (source, options = {}) => {
    const key = `${options.displayMode ? 'D' : 'T'}${source}`;
    let html = cache.get(key);
    if (html === undefined) {
      html = original(source, options);
      if (cache.size >= 4000) cache.clear();
      cache.set(key, html);
    }
    return html;
  };
  katex.renderToString = (source, options = {}) => {
    if (!lazyTex) return katexRender(source, options);
    const key = `${options.displayMode ? 'D' : 'T'}${source}`;
    let id = texIds.get(key);
    if (id === undefined) {
      id = texSources.length;
      texIds.set(key, id);
      texSources.push([source, options]);
    }
    return `<span class="fw-tex" data-tex="${id}"></span>`;
  };
  katex.fwMemo = true;
}

// Platzhalter durch die Formel ersetzen, ausser in zugeklappten Schritten (all: auch dort, für den Druck)
function renderLazyTex(all = printing) {
  if (!katexRender) return;
  const box = $('solution');
  for (const element of box.querySelectorAll('.fw-tex')) {
    if (!all) {
      const body = element.closest('.sol-body');
      if (body && !body.parentElement.classList.contains('is-open')) continue;
    }
    const entry = texSources[Number(element.dataset.tex)];
    if (!entry) continue;
    const holder = document.createElement('template');
    holder.innerHTML = katexRender(entry[0], entry[1]);
    element.replaceWith(holder.content);
  }
}

// vor dem Druck: ausstehenden Lösungsweg bauen und alle Formeln setzen
function prepareSolutionForPrint() {
  flushSolution(true);
  renderLazyTex(true);
}

// ---------- Eingabefehler je Karte

const ISSUE_LISTS = { node: 'nodeIssues', bar: 'barIssues', support: 'supportIssues', load: 'loadIssues' };

function showIssues() {
  const issues = [...issueEntries(state.model, { roman: state.view.roman }), ...rejectedEntries()];
  document.querySelectorAll('.inputs [data-field].warn, .inputs [data-field].invalid').forEach((field) => {
    field.classList.remove('warn', 'fw-issue');
    // rot bleibt nur ein Zahlenfeld, das sich nicht lesen lässt (leer oder keine Zahl)
    const value = field.tagName !== 'INPUT' || field.dataset.field === 'name' ? 0
      : field.dataset.field === 'alpha' ? alphaInput(field.value) : parseNumber(field.value, FIELD_UNITS[field.dataset.field]);
    if (Number.isFinite(value)) field.classList.remove('invalid');
  });
  document.querySelectorAll('.inputs tr.has-error, .inputs tr.has-warn').forEach((row) => row.classList.remove('has-error', 'has-warn'));
  for (const issue of issues) {
    const row = document.querySelector(`.inputs tr[data-ref="${issue.ref}"]`);
    if (!row) continue;
    row.classList.add(issue.level === 'error' ? 'has-error' : 'has-warn');
    // das Feld kann in der Unterzeile derselben Last stehen (α)
    const field = document.querySelector(`.inputs tr[data-ref="${issue.ref}"] [data-field="${issue.field}"]`);
    if (field) field.classList.add(issue.level === 'error' ? 'invalid' : 'warn', 'fw-issue');
  }
  document.querySelectorAll('.inputs tr.has-error.has-warn').forEach((row) => row.classList.remove('has-warn'));
  // FW2-7: Fehler nicht nur an der Farbe – Bildschirmleser melden das Feld als ungültig
  document.querySelectorAll('.inputs [data-field]').forEach((field) => {
    if (field.classList.contains('invalid')) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  });
  for (const [card, listId] of Object.entries(ISSUE_LISTS)) {
    const items = issues.filter((issue) => issue.card === card)
      .map((issue) => `<li class="${issue.level}"><button type="button" data-goto="${issue.ref}|${issue.field}">${escapeHtml(withUnitIssue(issue))}</button></li>`);
    setHtml($(listId), items.join(''));
  }
}

// Steht in einem Feld der Zeile eine Zahl mit fremder Einheit oder eine zu grosse Zahl („1e400“), sagt die Meldung das
// dazu (wie StatiCulator): „K3: Knoten ohne gültige Koordinaten (Einheit passt nicht: erwartet m)“, „… (Zahl zu gross)“
function withUnitIssue(issue) {
  if (issue.level !== 'error') return issue.text;
  for (const input of document.querySelectorAll(`.inputs tr[data-ref="${issue.ref}"] input[data-field]`)) {
    const unit = FIELD_UNITS[input.dataset.field];
    const why = unit ? readNumber(input.value, unit).issue : '';
    if (why === 'unit' || why === 'big') return `${issue.text} (${numberIssue(input.value, unit)})`;
  }
  return issue.text;
}

function gotoIssue(target) {
  const [ref, field] = target.split('|');
  const element = document.querySelector(`.inputs tr[data-ref="${ref}"] [data-field="${field}"]`);
  if (!element) return;
  element.focus();
  if (typeof element.select === 'function') element.select();
}

// ---------- Auswahl und Markierung (Tabelle ↔ Skizze)

const SVG_NS = 'http://www.w3.org/2000/svg';
let figurePop = null;

function findRow(ref) {
  return document.querySelector(`.inputs tr[data-ref="${ref}"]`);
}

function popFigure(refs) {
  const list = refs.filter(Boolean);
  if (!list.length) return;
  figurePop = { refs: list, at: Date.now() };
  flashFigure($('figure'), list);
}

// Umgebendes Rechteck aller Teile eines Elements
function refBox(svg, ref) {
  let box = null;
  svg.querySelectorAll(`[data-ref="${ref}"]`).forEach((element) => {
    if (element.classList.contains('vertex')) return;
    let b;
    try {
      b = element.getBBox();
    } catch {
      return;
    }
    if (!b.width && !b.height) return;
    // Elemente mit transform (Lagersymbole): Rechteck in Koordinaten des SVG umrechnen
    const m = element.transform && element.transform.baseVal && element.transform.baseVal.consolidate();
    if (m) {
      const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => {
        const p = new DOMPoint(x, y).matrixTransform(m.matrix);
        return [p.x, p.y];
      });
      b = { x: Math.min(...pts.map((p) => p[0])), y: Math.min(...pts.map((p) => p[1])), width: 0, height: 0, x2: Math.max(...pts.map((p) => p[0])), y2: Math.max(...pts.map((p) => p[1])) };
      b.width = b.x2 - b.x;
      b.height = b.y2 - b.y;
    }
    box = box
      ? { x1: Math.min(box.x1, b.x), y1: Math.min(box.y1, b.y), x2: Math.max(box.x2, b.x + b.width), y2: Math.max(box.y2, b.y + b.height) }
      : { x1: b.x, y1: b.y, x2: b.x + b.width, y2: b.y + b.height };
  });
  return box;
}

// Markierung „Rahmen“: Stäbe als Band entlang der Achse, alles andere als gestrichelter Rahmen
function drawFrames(svg) {
  const old = svg.querySelector(':scope > .hl-layer');
  if (old) old.remove();
  if (state.view.highlight !== 'frame' || printing) return;
  const frame = state.frame;
  const nodes = nodeMap(state.model);
  const parts = [];
  const unit = (() => {
    const vb = svg.viewBox && svg.viewBox.baseVal;
    const w = svg.getBoundingClientRect().width;
    return vb && vb.width && w ? vb.width / w : 1;
  })();
  const add = (ref, selected) => {
    const cls = selected ? 'hl-frame-sel' : 'hl-frame-hover';
    if (ref.startsWith('A:') && frame) {
      const bar = state.model.bars.find((b) => `A:${b.id}` === ref);
      const A = bar && nodes.get(bar.a);
      const B = bar && nodes.get(bar.b);
      if (A && B) {
        const [ax, ay] = frame.toScreen(A.x, A.z);
        const [bx, by] = frame.toScreen(B.x, B.z);
        parts.push(`<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" class="${cls} fw-hl-band" stroke-width="${12 * unit}" stroke-linecap="round"/>`);
        return;
      }
    }
    const box = refBox(svg, ref);
    if (!box) return;
    const pad = 4 * unit;
    parts.push(`<rect x="${box.x1 - pad}" y="${box.y1 - pad}" width="${box.x2 - box.x1 + 2 * pad}" height="${box.y2 - box.y1 + 2 * pad}" rx="${3 * unit}" class="${cls}" vector-effect="non-scaling-stroke"/>`);
  };
  state.selection.forEach((ref) => add(ref, true));
  if (state.hover && !state.selection.includes(state.hover)) add(state.hover, false);
  if (!parts.length) return;
  const layer = document.createElementNS(SVG_NS, 'g');
  layer.setAttribute('class', 'hl-layer');
  layer.innerHTML = parts.join('');
  const anchor = svg.querySelector(':scope > g.grid') || svg.querySelector(':scope > defs');
  if (anchor) anchor.after(layer);
  else svg.prepend(layer);
}

let highlightRows = null; // Tabellenzeilen mit data-ref, neu gesucht nach jedem setHtml

function applyHighlight() {
  const figure = $('figure');
  const selected = new Set(state.selection);
  const hovered = new Set(state.hover ? [state.hover] : []);
  // Reaktionspfeile gehören zum Lager
  const asSupport = (ref) => (ref && ref.startsWith('R:') ? `S:${ref.slice(2)}` : ref);
  figure.dataset.hl = state.view.highlight;
  figure.dataset.dim = state.view.dim ? '1' : '0';
  let anySelected = false;
  let anyHovered = false;
  figure.querySelectorAll('[data-ref]').forEach((element) => {
    const ref = asSupport(element.getAttribute('data-ref'));
    const isSelected = selected.has(ref);
    element.classList.toggle('hl-sel', isSelected);
    element.classList.toggle('hl-hover', hovered.has(ref) && !isSelected);
    anySelected = anySelected || isSelected;
    anyHovered = anyHovered || hovered.has(ref);
  });
  const svg = figure.querySelector('svg');
  if (svg) {
    svg.classList.toggle('has-sel', anySelected);
    svg.classList.toggle('has-hover', anyHovered && state.hoverSource === 'table');
    drawFrames(svg);
  }
  // Zeilen einmal je Neuaufbau suchen (der Lösungsweg grosser Fachwerke ist sehr gross)
  if (!highlightRows) highlightRows = [...document.querySelectorAll('tr[data-ref]')];
  highlightRows.forEach((row) => {
    if (!row.isConnected) return;
    const ref = row.dataset.ref;
    row.classList.toggle('row-sel', selected.has(ref));
    row.classList.toggle('row-hover', hovered.has(ref));
  });
  $('selectionHint').classList.toggle('is-hidden', !anySelected);
}

function setHover(ref, source = 'figure') {
  if (ref === state.hover && source === state.hoverSource) return;
  state.hover = ref;
  state.hoverSource = ref ? source : '';
  applyHighlight();
}

function setSelection(list, source) {
  const next = [...new Set(list.filter(Boolean))];
  state.selectionSource = next.length ? source : '';
  if (next.length === state.selection.length && next.every((ref, i) => ref === state.selection[i])) return;
  state.selection = next;
  // ein einzelner Knoten ist auch der Knoten fürs Krafteck
  if (next.length === 1 && next[0].startsWith('P:')) pickPolygonNode(Number(next[0].slice(2)));
  scheduleFigure();
}

function clearSelection() {
  state.selection = [];
  state.selectionSource = '';
  state.hover = null;
}

const pageZoom = () => document.documentElement.currentCSSZoom || 1;

// Tabellenzeile zur Auswahl in der Eingabespalte zeigen, ohne die Seite zu verschieben
function revealRow(ref) {
  const row = findRow(ref);
  const box = document.querySelector('.inputs');
  if (!row || !box || box.scrollHeight <= box.clientHeight + 1) return;
  const rowBox = row.getBoundingClientRect();
  const view = box.getBoundingClientRect();
  const z = pageZoom();
  if (rowBox.top < view.top) box.scrollTop -= (view.top - rowBox.top + 10) / z;
  else if (rowBox.bottom > view.bottom) box.scrollTop += (rowBox.bottom - view.bottom + 10) / z;
}

// ---------- Rückgängig / Wiederholen

function modelSnapshot() {
  return JSON.stringify({ model: state.model, exampleId: state.exampleId });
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
  if (editor && editor.active()) return;
  const snapshot = back ? undoStack.undo() : undoStack.redo();
  if (!snapshot) return;
  const before = clone(state.model);
  const restored = reviveSnapshot(snapshot);
  state.model = restored.model;
  state.exampleId = restored.exampleId && exampleById(restored.exampleId) ? restored.exampleId : '';
  resetSteps();
  clearSelection();
  closeLoadEditor(false);
  renderInputs();
  update();
  updateHistoryButtons();
  flashChanges(before, { figure: true });
  // ↶ vor den Foto-Import zurück: Hinweis „Aus Foto übernommen“ und Originalfoto gehören nicht mehr zum Fachwerk
  if (importDepth !== null && undoStack.undoList.length < importDepth) {
    resetImport();
    importDepth = null;
  }
  toast(back ? L('Rückgängig gemacht', 'Undone') : L('Wiederholt', 'Redone'));
}

// Was hat sich gegenüber before geändert? Verweise der geänderten oder neuen Elemente (Knoten, Stäbe, Lager, Lasten)
export function changedRefs(before, model) {
  const out = [];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const oldNodes = new Map(before.nodes.map((n) => [n.id, n]));
  model.nodes.forEach((n) => { if (!same(oldNodes.get(n.id), n)) out.push(`P:${n.id}`); });
  const oldBars = new Map(before.bars.map((b) => [b.id, b]));
  model.bars.forEach((b) => { if (!same(oldBars.get(b.id), b)) out.push(`A:${b.id}`); });
  model.supports.forEach((s, i) => { if (!same(before.supports[i], s)) out.push(`S:${i}`); });
  const oldLoads = new Map(before.loads.map((l) => [l.id, l]));
  model.loads.forEach((l) => { if (!same(oldLoads.get(l.id), l)) out.push(`L:${l.id}`); });
  return out;
}

function flashChanges(before, options = {}) {
  const refs = changedRefs(before, state.model);
  flash(refs.map(findRow), options);
  if (options.figure) popFigure(refs);
}

// ---------- Aktionen der Eingabekarten

function freePosition(x, z) {
  let px = x;
  while (state.model.nodes.some((n) => Math.abs(n.x - px) < 1e-6 && Math.abs(n.z - z) < 1e-6)) px = roundMm(px + state.view.gridStep * 2);
  return [px, z];
}

function focusRow(tableId, ref, field) {
  const input = document.querySelector(`#${tableId} tr[data-ref="${ref}"] [data-field="${field}"]`);
  if (input) {
    input.focus();
    if (typeof input.select === 'function') input.select();
  }
  popFigure([ref]);
}

function handleAction(action, button) {
  if (editor) editor.cancel(false);
  const model = state.model;
  const row = button.closest('tr[data-ref]');
  const ref = row ? row.dataset.ref : null;
  const before = clone(model);
  switch (action) {
    case 'add-node': {
      if (model.nodes.length >= LIMITS.nodes) return toast(limitText('nodes'));
      const last = model.nodes[model.nodes.length - 1];
      const [x, z] = freePosition(last && Number.isFinite(last.x) ? roundMm(last.x + Math.max(1, state.view.gridStep * 2)) : 0, last && Number.isFinite(last.z) ? last.z : 0);
      const id = nextId(model.nodes);
      model.nodes.push({ id, x, z, name: '' });
      markChanged(null);
      renderInputs();
      focusRow('nodeTable', `P:${id}`, 'x');
      break;
    }
    case 'add-bar': {
      if (model.nodes.length < 2) return toast(L('Zuerst zwei Knoten setzen.', 'Place two nodes first.'));
      if (model.bars.length >= LIMITS.bars) return toast(limitText('bars'));
      // erstes noch nicht verbundenes Knotenpaar, vom letzten Knoten aus
      const linked = new Set(model.bars.map((b) => `${Math.min(b.a, b.b)}-${Math.max(b.a, b.b)}`));
      let pair = null;
      for (let i = model.nodes.length - 1; i > 0 && !pair; i--) {
        for (let j = i - 1; j >= 0 && !pair; j--) {
          const a = model.nodes[j].id;
          const b = model.nodes[i].id;
          if (!linked.has(`${Math.min(a, b)}-${Math.max(a, b)}`)) pair = [a, b];
        }
      }
      if (!pair) return toast(L('Alle Knoten sind schon miteinander verbunden.', 'All nodes are already connected to each other.'));
      const id = nextId(model.bars);
      model.bars.push({ id, a: pair[0], b: pair[1], name: '' });
      markChanged(null);
      renderInputs();
      focusRow('barTable', `A:${id}`, 'a');
      break;
    }
    case 'add-support': {
      if (!model.nodes.length) return toast(L('Zuerst Knoten setzen.', 'Place nodes first.'));
      const taken = new Set(model.supports.map((s) => s.node));
      const free = model.nodes.filter((n) => !taken.has(n.id)).sort((p, q) => p.z - q.z || p.x - q.x);
      if (!free.length) return toast(L('Jeder Knoten hat schon ein Lager.', 'Every node already has a support.'));
      // Festlager links unten, Loslager rechts unten
      const hasFixed = model.supports.some((s) => s.kind === 'fest');
      const lowest = free.filter((n) => Math.abs(n.z - free[0].z) < 1e-6).sort((p, q) => (hasFixed ? q.x - p.x : p.x - q.x))[0];
      model.supports.push({ node: lowest.id, kind: hasFixed ? 'los' : 'fest', side: 'unten' });
      markChanged(null);
      renderInputs();
      focusRow('supportTable', `S:${model.supports.length - 1}`, 'node');
      break;
    }
    case 'add-load': {
      if (!model.nodes.length) return toast(L('Zuerst Knoten setzen.', 'Place nodes first.'));
      if (model.loads.length >= LIMITS.loads) return toast(limitText('loads'));
      const selectedNode = state.selection.find((r) => r.startsWith('P:'));
      const loaded = new Set(model.loads.map((l) => l.node));
      const byTop = [...model.nodes].sort((p, q) => q.z - p.z || p.x - q.x);
      const nodeId = selectedNode ? Number(selectedNode.slice(2)) : (byTop.find((n) => !loaded.has(n.id)) || byTop[0]).id;
      const id = nextId(model.loads);
      model.loads.push({ id, node: nodeId, F: state.toolOptions.loadF || 10, angle: 270, name: '' });
      markChanged(null);
      renderInputs();
      focusRow('loadTable', `L:${id}`, 'F');
      break;
    }
    case 'toggle-pull': {
      const load = ref && model.loads.find((l) => `L:${l.id}` === ref);
      if (!load) return;
      if (load.pull) delete load.pull;
      else load.pull = true;
      markChanged(null);
      rerenderLoadsKeepingFocus({ ref, action: 'toggle-pull' });
      popFigure([ref]);
      break;
    }
    case 'remove': {
      if (!ref) return;
      // UI-15: Mit der Tastatur gelöscht, verlor der Fokus sich auf <body>. Er geht aufs Kreuz der Zeile, die jetzt an
      // dieser Stelle steht (sonst der vorigen), in einer leeren Tabelle auf deren „+“-Knopf.
      const table = row && row.closest('table[id]');
      const hadFocus = document.activeElement === button;
      const removable = (t) => [...t.querySelectorAll('button[data-action="remove"]')];
      const at = table ? removable(table).indexOf(button) : -1;
      const removed = deleteRefs(model, [ref]);
      clearSelection();
      cutBarsValid();
      markChanged(null);
      renderInputs();
      if (hadFocus && table) {
        const fresh = document.getElementById(table.id);
        const crosses = fresh ? removable(fresh) : [];
        const target = crosses.length ? crosses[Math.min(at, crosses.length - 1)] : document.querySelector(`[data-action="add-${{ nodeTable: 'node', barTable: 'bar', supportTable: 'support', loadTable: 'load' }[table.id]}"]`);
        if (target) target.focus();
      }
      if (ref.startsWith('P:') && removed.bars + removed.supports + removed.loads > 0) {
        toast(L(`Knoten gelöscht, mit ${plural(removed.bars, 'Stab', 'Stäben')}, ${plural(removed.supports, 'Lager', 'Lagern')} und ${plural(removed.loads, 'Last', 'Lasten')} – ↶ holt alles zurück.`, `Node deleted, with ${plural(removed.bars, 'bar', 'bars')}, ${plural(removed.supports, 'support', 'supports')} and ${plural(removed.loads, 'load', 'loads')} – ↶ brings everything back.`), 4000);
      }
      break;
    }
    default:
      return;
  }
  if (JSON.stringify(before) !== JSON.stringify(model)) scheduleUpdate();
}

// Auswahl löschen (Entf in der Skizze)
function deleteSelection() {
  if (!state.selection.length) return;
  const removed = deleteRefs(state.model, state.selection);
  const total = removed.nodes + removed.bars + removed.supports + removed.loads;
  if (!total) return;
  clearSelection();
  cutBarsValid();
  markChanged(null);
  renderInputs();
  scheduleUpdate();
  toast(total === 1 ? L('1 Element gelöscht – ↶ holt es zurück.', '1 element deleted – ↶ brings it back.')
    : L(`${total} Elemente gelöscht – ↶ holt sie zurück.`, `${total} elements deleted – ↶ brings them back.`));
}

// Pfeiltasten: gewählte Knoten (und Stabenden) um einen Rasterschritt verschieben
function nudgeSelection(dx, dz) {
  const ids = nodesOfRefs(state.model, state.selection);
  if (!ids.length) return;
  const before = clone(state.model);
  moveNodes(state.model, ids, dx, dz);
  const overlap = overlappingNode(state.model, ids);
  if (overlap) {
    state.model = before;
    toast(L('Dort liegt schon ein Knoten.', 'There is already a node there.'));
    return;
  }
  // gleiche Richtung in Folge ist ein Schritt; ein Richtungswechsel beginnt einen neuen, auch in schneller Folge
  const key = `nudge:${Math.sign(dx)},${Math.sign(dz)}:${state.selection.join(',')}`;
  if (undoStack.lastKey !== key) undoStack.boundary();
  historyKey = key;
  if (state.exampleId) {
    state.exampleId = '';
    $('exampleSelect').value = '';
  }
  refreshInputValues();
  flash(ids.map((id) => findRow(`P:${id}`)));
  scheduleUpdate();
  // Skizze nicht zu sehen (Fokus in der Knotentabelle, Handy): sagen, was die Taste getan hat (FW2-1)
  const box = $('figure').getBoundingClientRect();
  if (box.bottom < 60 || box.top > window.innerHeight - 60) {
    toast(nudgeText(ids.map((id) => nodeName(state.model, id, state.view.roman)), dx, dz));
  }
}

// ---------- Inline-Feld für den Betrag einer Last (nach dem Setzen in der Skizze)

let loadEditor = null;

function closeLoadEditor(commit) {
  if (!loadEditor) return;
  const { input, loadId } = loadEditor;
  loadEditor = null;
  if (commit) {
    const value = parseNumber(input.value, FIELD_UNITS.F);
    const load = state.model.loads.find((l) => l.id === loadId);
    if (load && Number.isFinite(value) && value !== 0) {
      Object.assign(load, positiveLoad({ ...load, F: value }));
      state.toolOptions.loadF = Math.abs(value);
      historyKey = `load:${loadId}:F`;
      renderLoadTable();
      popFigure([`L:${loadId}`]);
      flash([findRow(`L:${loadId}`)]);
      renderToolOptions();
      scheduleUpdate();
    }
  }
  input.remove();
}

function openLoadEditor(loadId, clientX, clientY) {
  closeLoadEditor(true);
  const load = state.model.loads.find((l) => l.id === loadId);
  const card = $('figureCard');
  if (!load || !card) return;
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.className = 'dim-editor fw-load-editor';
  input.value = plain(load.F);
  input.setAttribute('aria-label', L(`Betrag von ${loadLabel(state.model, loadId)} in kN`, `Magnitude of ${loadLabel(state.model, loadId)} in kN`));
  input.title = L('Betrag in kN – Enter übernimmt, Esc behält den Wert', 'Magnitude in kN – Enter applies, Esc keeps the value');
  const rect = card.getBoundingClientRect();
  const z = pageZoom();
  input.style.left = `${(clientX - rect.left) / z}px`;
  input.style.top = `${(clientY - rect.top) / z - 28}px`;
  card.appendChild(input);
  loadEditor = { input, loadId };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      closeLoadEditor(true);
      $('figure').focus({ preventScroll: true });
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeLoadEditor(false);
      $('figure').focus({ preventScroll: true });
    }
  });
  input.addEventListener('blur', () => setTimeout(() => { if (loadEditor && loadEditor.input === input) closeLoadEditor(true); }, 0));
  setTimeout(() => {
    input.focus();
    input.select();
  }, 0);
}

// ---------- Radiogruppen wie im Muster (FW2-17): ein Tab-Halt (der gewählte Knopf), Pfeiltasten wechseln und wählen,
// Pos1/Ende springen an den Anfang bzw. ans Ende. Der Tab-Halt folgt aria-checked (MutationObserver).
export const RADIO_GROUPS = ['#toolBar .fw-seg[role="radiogroup"]', '#tableLayout', '#polygonMode', '#methodSwitch'];
const RADIO_KEYS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: 'first', End: 'last' };

// Ziel einer Taste in einer Liste von Knöpfen (rein, tests-ui.js): Index oder -1; gesperrte werden übersprungen
export function radioTarget(key, index, enabled) {
  const step = RADIO_KEYS[key];
  const n = enabled.length;
  if (!step || !n || !enabled.some(Boolean)) return -1;
  if (step === 'first') return enabled.indexOf(true);
  if (step === 'last') return enabled.lastIndexOf(true);
  for (let k = 1; k <= n; k++) {
    const i = (((index + step * k) % n) + n) % n;
    if (enabled[i]) return i;
  }
  return -1;
}

function syncRoving(group) {
  const radios = [...group.querySelectorAll('[role="radio"]')];
  const current = radios.find((r) => r.getAttribute('aria-checked') === 'true' && !r.disabled) || radios.find((r) => !r.disabled) || radios[0];
  radios.forEach((r) => { r.tabIndex = r === current ? 0 : -1; });
}

function initRadioGroups() {
  for (const selector of RADIO_GROUPS) {
    const group = document.querySelector(selector);
    if (!group) continue;
    syncRoving(group);
    new MutationObserver(() => syncRoving(group)).observe(group, { subtree: true, attributes: true, attributeFilter: ['aria-checked', 'disabled'], childList: true });
    group.addEventListener('keydown', (event) => {
      const radio = event.target.closest('[role="radio"]');
      if (!radio || event.altKey || event.ctrlKey || event.metaKey || !(event.key in RADIO_KEYS)) return;
      const radios = [...group.querySelectorAll('[role="radio"]')];
      const next = radioTarget(event.key, radios.indexOf(radio), radios.map((r) => !r.disabled));
      if (next < 0) return;
      event.preventDefault();
      event.stopPropagation();
      radios[next].click();
      radios[next].focus();
    });
  }
}

// ---------- Werkzeug-Optionen über der Skizze

function renderToolOptions() {
  const tool = editor ? editor.getTool() : state.tool;
  document.querySelectorAll('#toolBar button[data-tool]').forEach((button) => {
    const on = button.dataset.tool === tool;
    button.classList.toggle('on', on);
    button.setAttribute('aria-checked', String(on));
  });
  const o = state.toolOptions;
  const hint = (text) => `<span class="fw-hint">${escapeHtml(text)}</span>`;
  let html = '';
  if (tool === 'select') html = hint(L('Klick wählt (Strg: mehrere) · Knoten ziehen verschiebt · leere Fläche ziehen verschiebt die Ansicht', 'Click selects (Ctrl: several) · drag a node to move it · drag empty space to pan'));
  else if (tool === 'node') html = hint(L('Klick ins Raster setzt einen Knoten · Knoten ziehen verschiebt ihn', 'Click on the grid to place a node · drag a node to move it'));
  else if (tool === 'bar') html = hint(L('Von Knoten zu Knoten ziehen oder nacheinander anklicken · Esc beendet die Kette', 'Drag from node to node or click one after another · Esc ends the chain'));
  else if (tool === 'support') {
    const kinds = [['auto', L('Art: automatisch', 'Type: automatic')], ['fest', L('Festlager', 'Pinned')], ['los', L('Loslager', 'Roller')]];
    const sides = [['unten', L('unten', 'bottom')], ['oben', L('oben', 'top')], ['links', L('links (Wand)', 'left (wall)')], ['rechts', L('rechts (Wand)', 'right (wall)')]];
    html = `<label><span class="fw-opt-label">${escapeHtml(L('Neues Lager', 'New support'))}</span> <select data-option="supportKind" aria-label="${escapeHtml(L('Art des neuen Lagers', 'Type of the new support'))}">${kinds.map(([v, t]) => `<option value="${v}"${o.supportKind === v ? ' selected' : ''}>${escapeHtml(t)}</option>`).join('')}</select></label>`
      + `<label><span class="fw-opt-label">${escapeHtml(L('Seite', 'Side'))}</span> <select data-option="supportSide" aria-label="${escapeHtml(L('Seite des neuen Lagers', 'Side of the new support'))}">${sides.map(([v, t]) => `<option value="${v}"${o.supportSide === v ? ' selected' : ''}>${escapeHtml(t)}</option>`).join('')}</select></label>`
      + hint(L('Knoten anklicken · nochmals = Fest/Los · Alt+Klick = Seite drehen', 'Click a node · again = pinned/roller · Alt+click = turn side'));
  } else if (tool === 'load') {
    html = `<label>${escapeHtml(L('Betrag neuer Lasten', 'Magnitude of new loads'))} <input type="text" inputmode="decimal" data-option="loadF" value="${escapeHtml(plain(o.loadF))}" class="fw-option-num"> kN</label>`
      + hint(L('Am Knoten in Wirkrichtung ziehen · Klick = Last ↓ · Last anklicken: Betrag', 'Drag from a node in the direction of action · click = load ↓ · click a load: magnitude'));
  } else if (tool === 'cut') html = hint(L('2 oder 3 Stäbe anklicken oder eine Linie quer durchs Fachwerk ziehen', 'Click 2 or 3 bars or drag a line across the truss'));
  setHtml($('toolOptions'), html);
}

// ---------- Zuletzt

// „Zuletzt“ mit einem neuen Eintrag vorn: ohne dasselbe Fachwerk und ohne den älteren Stand desselben anderen Tabs
// (rein, tests-ui.js)
export function recentWith(list, entry, max = RECENT_MAX) {
  const rest = list.filter((e) => e.key !== entry.key && !(entry.tab && e.tab === entry.tab));
  return [entry, ...rest].slice(0, max);
}

function readRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter((entry) => entry && entry.model && typeof entry.key === 'string') : [];
  } catch {
    return [];
  }
}

// Fachwerk in „Zuletzt“ merken; false, wenn es nichts Eigenes ist (leer oder unverändertes Beispiel)
// cut: Ritterschnitt dieses Fachwerks; tab: Herkunft, wenn es aus einem anderen Tab stammt (je Tab nur der jüngste Stand)
function rememberModel(model, exampleId, { cut = state.cut.bars, tab = '' } = {}) {
  if (!model || !model.nodes.length || !model.bars.length) return false;
  const key = systemKey(model);
  const example = exampleById(exampleId);
  if (example && systemKey(sanitizeModel(clone(example.model))) === key) return false;
  const list = recentWith(readRecent(), { key, title: model.title || '', at: Date.now(), model, cut, ...(tab ? { tab } : {}) });
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // voller Speicher: ohne Liste weiter
  }
  renderRecent();
  return true;
}

function rememberCurrent() {
  clearSelfCheck();
  rememberModel(state.model, state.exampleId);
}

function renderRecent() {
  const list = readRecent();
  $('recentPicker').hidden = !list.length;
  $('recentSelect').innerHTML = `<option value="">${escapeHtml(L('Zuletzt …', 'Recent …'))}</option>`
    + list.map((entry, i) => `<option value="${i}">${escapeHtml(entry.title || `${L('ohne Titel', 'untitled')} · ${countsText(sanitizeModel(entry.model) || emptyModel())}`)} · ${escapeHtml(agoText(entry.at))}</option>`).join('');
  $('recentSelect').value = '';
}

// ---------- anderes Fachwerk laden (Beispiel, Neu, Öffnen, Link, Zuletzt)

function loadModel(model, { exampleId = '', cut = [], remember = true, message = '', tool = 'select', reveal = false } = {}) {
  if (editor) {
    editor.cancel(false);
    editor.resetChain();
    // ein geladenes Fachwerk steht immer im Werkzeug „Auswählen“ (ein Klick soll nichts zeichnen)
    editor.setTool(tool);
  }
  closeLoadEditor(false);
  if (remember) rememberCurrent();
  // Hinweis „Aus Foto übernommen“ und Originalfoto gehören zum bisherigen Fachwerk (applyPhotoTask zeigt sie danach neu)
  resetImport();
  importDepth = null;
  state.model = model;
  state.exampleId = exampleId;
  state.cut = { bars: cut, line: null, side: [], number: cutReady(cut) ? 1 : 0 };
  state.cutCount = 0;
  state.zoom = null;
  state.drawFit = null;
  state.drawFrame = null;
  state.polygon.node = null;
  state.polygon.orders = {};
  resetSteps();
  clearSelection();
  window.history.replaceState(null, '', location.pathname + location.search);
  renderInputs();
  // Laden ist ein eigener Schritt: verschmilzt weder mit der Änderung davor noch mit der ersten danach
  undoStack.boundary();
  update();
  undoStack.boundary();
  if (message) toast(message, 4000);
  if (reveal) revealFigure();
}

// Handy und Tablet (eine Spalte): nach Beispiel und „Neu“ zur Skizze springen, sie liegt sonst weit unten
function revealFigure() {
  if (document.body.clientWidth > 980) return;
  const card = $('figureCard');
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  requestAnimationFrame(() => card.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' }));
}

// ---------- Foto-Import (Dialog: shared/photo-import.js, Übertragung: js/photo-task.js)

// Länge des Rückgängig-Stapels direkt nach dem Import: ↶ dahinter zurück blendet Hinweis und Originalfoto aus (stepHistory)
let importDepth = null;

// Vom Foto-Worker erkanntes Fachwerk übernehmen (wirft, wenn es kein Fachwerk ist). Die Rasterweite folgt den Knoten,
// wenn alle auf einem der Raster liegen; ein verlangter Ritterschnitt wird gesetzt. Gibt zurück, was Fachwerker nicht
// darstellen kann oder ergänzt hat: der Hinweis nennt es eigens. Das bisherige Fachwerk kommt unter „Zuletzt“.
function applyPhotoTask(task) {
  const { model: raw, lost, cut } = photoTaskModel(task);
  const model = sanitizeModel(raw);
  if (!model || !model.bars.length) throw new Error(L('Aus dem Foto liess sich kein Fachwerk übernehmen.', 'No truss could be adopted from the photo.'));
  const step = photoGridStep(model, GRID_STEPS);
  if (step) state.view.gridStep = step;
  loadModel(model, { cut, reveal: true });
  importDepth = undoStack.undoList.length;
  return lost;
}

function loadExample(id) {
  const example = exampleById(id);
  if (!example) return;
  if (example.gridCm && GRID_STEPS.includes(example.gridCm / 100)) state.view.gridStep = example.gridCm / 100;
  loadModel(exampleModel(example), { exampleId: id, reveal: true });
}

function restoreRecent(index) {
  const entry = readRecent()[index];
  if (!entry) return;
  const model = sanitizeModel(entry.model);
  if (!model) {
    toast(L('Dieser Eintrag unter „Zuletzt“ ist beschädigt.', 'This entry under “Recent” is damaged.'));
    return;
  }
  const ids = new Set(model.bars.map((b) => b.id));
  const cut = Array.isArray(entry.cut) ? entry.cut.filter((id) => ids.has(id)).slice(0, 3) : [];
  loadModel(model, { cut, message: L(`„${entry.title || 'ohne Titel'}“ wieder geladen.`, `“${entry.title || 'untitled'}” loaded again.`) });
}

async function copyShareLink() {
  // Der Link geht nur in die Zwischenablage, nicht in die Adresszeile (sonst lädt F5 später diesen Stand)
  const url = `${location.origin}${location.pathname}#m=${encodeLink(state.model, { cut: state.cut.bars, method: state.view.method })}`;
  try {
    await navigator.clipboard.writeText(url);
    toast(L('Link kopiert – er enthält das ganze Fachwerk.', 'Link copied – it contains the whole truss.'));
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

// Speichern als .json: Web-Format mit allen Angaben (Fachwerk mit Titel und Namen)
function saveFile() {
  const model = state.model;
  if (!model.nodes.length) {
    toast(L('Noch nichts zu speichern.', 'Nothing to save yet.'));
    return;
  }
  const invalid = model.nodes.some((n) => !Number.isFinite(n.x) || !Number.isFinite(n.z)) || model.loads.some((l) => !Number.isFinite(l.F) || !Number.isFinite(l.angle));
  if (invalid) {
    toast(L('Zuerst die rot markierten Felder korrigieren.', 'Correct the fields marked red first.'), 4000);
    return;
  }
  const json = JSON.stringify({ app: APP_NAME, v: 1, model }, null, 1);
  download(new Blob([json], { type: 'application/json' }), `${fileBaseName(model.title)}.json`);
  toast(savedText(`${fileBaseName(model.title)}.json`), 3500);
}

function openFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let read;
    try {
      read = parseModelFile(reader.result);
    } catch (error) {
      toast(error.message === 'notJson'
        ? L('Die Datei ist kein gespeichertes Fachwerk – erwartet wird eine .json-Datei.', 'The file is not a saved truss – expected a .json file.')
        : L('Die Datei enthält kein gültiges Fachwerk.', 'The file does not contain a valid truss.'), 5000);
      return;
    }
    const model = read.model;
    if (!model.title) model.title = file.name.replace(/\.json$/i, '');
    loadModel(model, { message: L('Fachwerk geöffnet.', 'Truss opened.') });
  };
  reader.readAsText(file);
}

// Skizze als Bild: ohne Auswahl, Vorschau und Zoom, immer hell
async function saveImage(format) {
  const root = document.documentElement;
  const theme = root.getAttribute('data-theme');
  const selection = state.selection.slice();
  const zoom = state.zoom;
  let restored = false;
  // nach dem Kopieren (exportImage ruft es gleich auf) wieder die gewöhnliche Ansicht
  const restore = () => {
    if (restored) return;
    restored = true;
    exportWidth = 0;
    if (theme) root.setAttribute('data-theme', theme);
    state.selection = selection;
    state.zoom = zoom;
    $('figure').__html = null;
    drawFigure();
  };
  try {
    root.setAttribute('data-theme', 'light');
    state.selection = [];
    state.zoom = null;
    // Funktionsform: Die Skizze wird für das Bild in der festen Breite gezeichnet (unabhängig von Fenster und
    // Breitbild) und von exportImage sofort kopiert, bevor der Browser zeichnet
    await exportImage(format, (width) => {
      exportWidth = width;
      $('figure').__html = null;
      drawFigure();
      const svg = $('figure').querySelector('svg');
      if (!svg) return [];
      svg.style.width = `${width}px`;
      svg.style.maxWidth = 'none';
      // Cursor-, Hervorhebungs- und Trefferebenen entfernt shared/export-image.js; Fachwerkers eigene Einblendungen hier
      svg.querySelectorAll('.fw-overlay').forEach((el) => el.remove());
      // Schrift fürs Bild: Word und andere Programme kennen system-ui nicht (wird über die berechneten Stile übernommen)
      // „Lehrbuch“ und „Sepia“ behalten ihre Serifenschrift
    svg.style.fontFamily = sketchTheme(state.view.style).imageFont;
      return [svg];
    }, state.model.title, fileBaseName(state.model.title), { restore });
    toast(format === 'svg' ? L('Bild als SVG gespeichert.', 'Image saved as SVG.') : L('Bild als PNG gespeichert.', 'Image saved as PNG.'));
  } catch (error) {
    // Meldungen von shared/export-image.js kommen schon übersetzt
    toast(error && error.message ? error.message : L('Das Bild liess sich nicht speichern.', 'The image could not be saved.'));
    console.error(error);
  } finally {
    restore();
  }
}

// ---------- Breitbild
// Eingabe | Skizze | Ergebnisse nebeneinander (CSS html.wide, nur ab 1400 px Breite wirksam). Die Skizze bleibt beim
// Blättern stehen; die Grenze zwischen Skizze und Ergebnissen lässt sich ziehen. Der Browser merkt sich beides (das
// Skript im <head> von index.html setzt es schon vor dem ersten Zeichnen).

export const WIDE_KEY = 'fachwerker-wide';
export const SPLIT_KEY = 'fachwerker-wide-split';
// Anteil der Skizze an der Breite von Skizze und Ergebnissen: 25–75 %, Standard halbe-halbe, Pfeiltasten in 3-%-Schritten
export const SPLIT_MIN = 0.25;
export const SPLIT_MAX = 0.75;
export const SPLIT_DEFAULT = 0.5;
export const SPLIT_STEP = 0.03;
const SPLIT_GRIP = 20; // Breite der Griffspalte (CSS .results im Breitbild, wie Eisenlister)
const SPLIT_GAP = 6; // Abstand links und rechts davon

const limitSplit = (r) => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, r));

// Gespeicherter oder gezogener Anteil: auf 25–75 % begrenzt, null = Standard (leer, ungültig, 0 oder weniger)
export function clampSplit(value) {
  const r = value === null || value === undefined || value === '' ? NaN : Number(value);
  return Number.isFinite(r) && r > 0 ? limitSplit(r) : null;
}

// Anteil aus der Lage des Zeigers: x ab dem linken Rand der Fläche von Skizze, Griff und Ergebnissen, width ihre Breite
export function splitAt(x, width) {
  const free = width - SPLIT_GRIP - 2 * SPLIT_GAP;
  return free > 0 ? limitSplit((x - SPLIT_GAP - SPLIT_GRIP / 2) / free) : SPLIT_DEFAULT;
}

// Pfeiltaste: einen Schritt nach rechts (dir = 1) oder links (−1), ohne Wert vom Standard aus
export function stepSplit(value, dir) {
  const r = clampSplit(value) ?? SPLIT_DEFAULT;
  return limitSplit(Math.round((r + Math.sign(dir) * SPLIT_STEP) * 1000) / 1000);
}

// Spalten fürs CSS (--fw-sketch-fr, --fw-result-fr), null = Standard. Anteile mal 100: fällt eine Spalte auf ihre
// Mindestbreite, bekommt die andere den ganzen Rest (eine Summe unter 1fr verteilt nur einen Teil)
export function splitColumns(value) {
  const r = clampSplit(value);
  return r === null ? null : { sketch: `${(r * 100).toFixed(1)}fr`, result: `${((1 - r) * 100).toFixed(1)}fr` };
}

// Abstand der stehenbleibenden Skizze von oben (CSS-Pixel): unter der Kopfzeile; ist die Karte höher als der Platz
// darunter, so weit hinauf, dass ihr unterer Rand sichtbar bleibt
export function stickyTop(viewport, height, topbar) {
  const top = topbar + 12;
  return height + top + 12 <= viewport ? top : Math.round(viewport - height - 12);
}

let splitValue = null; // gewählter Anteil (null = Standard), gilt auch ohne Speicher bis zum Neuladen
let splitDragging = false;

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

// Breitbild wirklich zu sehen: eingeschaltet und die App mindestens 1400 px breit (sonst gilt das CSS nicht)
function wideLayout() {
  return wideOn() && getComputedStyle(document.querySelector('.results')).display === 'grid';
}

function applyWide(on) {
  document.documentElement.classList.toggle('wide', on);
  const button = $('wideButton');
  button.setAttribute('aria-pressed', String(on));
  button.title = on ? T('wideTipOff') : T('wideTip');
}

// Anteil der Skizze, wie er zu sehen ist (die Mindestbreiten der Spalten können den gewählten begrenzen)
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

// Die Spalten gelten über CSS-Variablen auf <html> (wie im Skript im <head>)
function applySplit(value) {
  splitValue = clampSplit(value);
  const cols = splitColumns(splitValue);
  const root = document.documentElement.style;
  if (cols) {
    root.setProperty('--fw-sketch-fr', cols.sketch);
    root.setProperty('--fw-result-fr', cols.result);
  } else {
    root.removeProperty('--fw-sketch-fr');
    root.removeProperty('--fw-result-fr');
  }
}

function storeSplit() {
  writePref(SPLIT_KEY, splitValue === null ? null : splitValue.toFixed(3));
}

// Die stehenbleibende Skizze: Abstand oben nachführen (Kartenhöhe, Fensterhöhe, Kopfzeile, Schrift-Zoom)
function updateStickyTop() {
  const card = $('figureCard');
  if (!wideLayout()) {
    card.style.removeProperty('--fw-sketch-top');
    return;
  }
  const z = pageZoom();
  const topbar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 62;
  card.style.setProperty('--fw-sketch-top', `${stickyTop(window.innerHeight / z, card.getBoundingClientRect().height / z, topbar)}px`);
}

// Nach Umschalten oder Ziehen: Skizze und Krafteck an die neue Breite (der ResizeObserver tut das auch, hier ohne Warten)
function wideChanged() {
  updateStickyTop();
  updateSplitAria();
  checkFigureWidth();
}

function initSplit() {
  const split = $('wideSplit');
  const res = document.querySelector('.results');
  applySplit(readPref(SPLIT_KEY));
  // Anteil aus der Zeigerlage (CSS-Zoom: sichtbare Pixel in CSS-Pixel umrechnen)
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
    splitDragging = true;
    split.classList.add('dragging');
    document.documentElement.classList.add('fw-split-dragging');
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
    splitDragging = false;
    split.classList.remove('dragging');
    document.documentElement.classList.remove('fw-split-dragging');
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
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation(); // nicht die Auswahl in der Skizze verschieben
    if (event.key === 'Home') {
      reset();
      return;
    }
    // Ende: Skizze so breit wie möglich (aria-valuemax), statt die Seite ans Ende zu blättern (FW2-24)
    if (event.key === 'End') {
      applySplit(SPLIT_MAX);
      storeSplit();
      wideChanged();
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
  // Abstand oben der stehenbleibenden Skizze: Kartenhöhe (Meldungen, Werkzeughinweise), Kopfzeile, Fenster
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(() => updateStickyTop());
    observer.observe($('figureCard'));
    const bar = document.querySelector('.topbar');
    if (bar) observer.observe(bar);
  }
  window.addEventListener('resize', () => {
    updateStickyTop();
    updateSplitAria();
  });
  updateStickyTop();
  updateSplitAria();
}

// ---------- Sprache

function renderExampleSelect() {
  const select = $('exampleSelect');
  select.innerHTML = `<option value="">${escapeHtml(L('– eigenes Fachwerk –', '– your own truss –'))}</option>`
    + exampleMenu(EXAMPLES).map((g) => `<optgroup label="${escapeHtml(g.title)}">${g.items.map((e) => `<option value="${e.id}">${escapeHtml(exampleTitle(e))}</option>`).join('')}</optgroup>`).join('');
  select.value = state.exampleId || '';
}

function applyLocalization() {
  document.title = T('pageTitle');
  document.documentElement.setAttribute('lang', lang());
  applyTexts(document, UI_TEXTS);
  $('dragHelpBody').innerHTML = helpHtml();
  // Knöpfe aus shared/ui-prefs.js (Schriftgrösse, Stufen, Farbschema) in der gültigen Sprache (Wechsel ohne Neuladen)
  relabelPrefs();
  renderExampleSelect();
  renderRecent();
  applyWide(wideOn());
  updateSplitAria();
  // Titel eines unveränderten Beispiels in der neuen Sprache
  const example = exampleById(state.exampleId);
  if (example && [example.title, example.titleEn].includes(state.model.title)) state.model.title = exampleTitle(example);
  renderInputs();
  renderToolOptions();
  $('figure').__html = null;
  if (state.last) update();
  updateSelfCheck(true);
}

// ---------- Darstellung (Haken und Auswahllisten)

function syncViewControls() {
  const v = state.view;
  const set = (id, value) => { const el = $(id); if (el) el.checked = value; };
  set('romanCheck', v.roman);
  set('nullCheck', v.nullCheck);
  set('gridCheck', v.grid);
  set('gridCheckSide', v.grid);
  set('snapCheck', v.snap);
  set('snapCheckMenu', v.snap);
  set('gridCheckMenu', v.grid);
  set('snapPointsCheck', v.snapPoints);
  set('valuesCheck', v.values);
  set('namesCheck', v.names);
  set('lengthsCheck', v.lengths);
  set('dimsCheck', v.dims);
  set('coordCheck', v.coords);
  set('dimCheck', v.dim);
  $('snapPointsCheck').disabled = !v.snap;
  $('gridSelect').value = String(v.gridStep);
  $('highlightSelect').value = v.highlight;
  $('colorSelect').value = v.colorBy;
  const styleMenu = $('styleMenu');
  if (styleMenu) styleMenu.querySelectorAll('input[name="figureStyle"]').forEach((input) => { input.checked = input.value === v.style; });
}

const VIEW_CHECKS = {
  romanCheck: 'roman', nullCheck: 'nullCheck', gridCheck: 'grid', gridCheckSide: 'grid', gridCheckMenu: 'grid', snapCheck: 'snap', snapCheckMenu: 'snap', snapPointsCheck: 'snapPoints',
  valuesCheck: 'values', namesCheck: 'names', lengthsCheck: 'lengths', dimsCheck: 'dims', coordCheck: 'coords', dimCheck: 'dim',
};

function onViewChange(event) {
  const target = event.target;
  const key = VIEW_CHECKS[target.id];
  if (key) {
    state.view[key] = target.checked;
    syncViewControls();
    storeModel();
    if (key === 'roman') {
      renderInputs();
      scheduleUpdate();
    } else if (key === 'nullCheck') scheduleUpdate();
    else if (key === 'dim' || key === 'coords') {
      applyHighlight();
      redrawView();
    } else if (key === 'snap' || key === 'snapPoints') {
      // nur fürs Zeichnen
    } else scheduleFigure();
    return;
  }
  if (target.name === 'figureStyle') {
    // Zeichenstil: Skizze und Kräfteplan neu, Rechnung und Lösungsweg bleiben
    state.view.style = SKETCH_STYLES.includes(target.value) ? target.value : DEFAULT_SKETCH_STYLE;
    syncViewControls();
    storeModel();
    $('figure').__html = null;
    if (state.last) {
      drawFigure();
      renderPolygon();
    }
  } else if (target.id === 'gridSelect') {
    state.view.gridStep = Number(target.value);
    storeModel();
    scheduleFigure();
  } else if (target.id === 'pivotSelect') {
    state.view.pivot = target.value;
    storeModel();
    scheduleUpdate();
  } else if (target.id === 'colorSelect') {
    state.view.colorBy = target.value === 'bar' ? 'bar' : 'sign';
    storeModel();
    scheduleUpdate();
  } else if (target.id === 'highlightSelect') {
    state.view.highlight = HIGHLIGHTS.includes(target.value) ? target.value : 'frame';
    storeModel();
    applyHighlight();
  } else if (target.id === 'decimalsSelect') {
    state.decimals = Number(target.value);
    storeModel();
    scheduleUpdate();
  }
}

// ---------- Start

function init() {
  const initial = initialModel();
  state.model = initial.model;
  state.exampleId = initial.exampleId;
  if (state.exampleId) {
    const example = exampleById(state.exampleId);
    if (example && [example.title, example.titleEn].includes(state.model.title)) state.model.title = exampleTitle(example);
  }

  // Sprache: Die Wahl gilt schon (i18n.js, shared chooseLang); DE | EN wechselt ohne Neuladen und baut alles neu
  onLanguageChange(() => applyLocalization());

  // Kopfzeile wie in allen Apps (Menü am Handy, ein- oder zweizeilig, --topbar-h), vor initZoom
  initHeader();
  initModeSwitch($('solMode'), () => {
    storeModel();
    // LE-2: Die Stufe betrifft nur Lösungsweg und Ritterschnitt – Skizze, Kräfteplan und Rechnung bleiben
    if (state.last) {
      renderRitter();
      scheduleSolution();
    } else scheduleUpdate();
  });
  // Stufe „Erklärt“: Formelzeichen im Lösungsweg und in den „Warum?“-Texten erklären sich beim Überfahren und Antippen
  initTermTips({ terms: FACHWERK_TERMS });
  initZoom($('zoomControl'), () => scheduleUpdate());
  initJumpBar();
  // DE | EN: shared speichert die Wahl (baustatik-web-lang), Fachwerker setzt die Texte selbst neu – die Arbeit samt
  // Rückgängig bleibt
  initLangSwitch($('langControl'), { onChange: (code) => setLanguage(code, { store: false }) });
  // Farbschema Auto · Hell · Dunkel, ein Schlüssel für alle Apps (alter eigener Schlüssel wird einmal übernommen)
  initTheme($('themeButton'), { own: OLD_THEME_KEY });

  editor = createEditor({
    box: $('figure'),
    state,
    getFrame: () => state.frame,
    select: (refs, source) => setSelection(refs, source),
    hover: (ref, source) => setHover(ref, source),
    revealRow,
    redraw: redrawView,
    viewChanged,
    dragUpdate: () => scheduleUpdate(),
    commit: ({ select, key = null } = {}) => {
      markChanged(key);
      cutBarsValid();
      renderInputs();
      if (select) {
        state.selection = select;
        state.selectionSource = 'figure';
        select.forEach(revealRow);
        flash(select.map(findRow));
      }
      update();
    },
    restore: (snapshot) => {
      state.model = snapshot;
      renderInputs();
      scheduleUpdate();
    },
    toggleCutBar,
    setCutLine,
    pickNode: pickPolygonNode,
    openLoadEditor,
    toast,
    toolChanged: (tool) => {
      state.tool = tool;
      renderToolOptions();
      if (state.last) renderRitter();
      storeModel();
    },
  });
  editor.setTool(state.tool);

  applyTexts(document, UI_TEXTS);
  document.title = T('pageTitle');
  $('dragHelpBody').innerHTML = helpHtml();
  // Knöpfe aus shared/ui-prefs.js (Schriftgrösse, Stufen, Farbschema) in der gültigen Sprache (Wechsel ohne Neuladen)
  relabelPrefs();
  renderExampleSelect();
  initWide();
  renderInputs();
  renderToolOptions();
  // KaTeX wird als normales Skript geladen; falls es noch fehlt, nach dem Laden neu setzen
  memoizeKatex();
  // LE-3: erst rechnen, wenn die Module da sind (per modulepreload meist sofort). Dauert das länger als 300 ms,
  // erscheint vorher das Ergebnis mit Platzhaltern
  const early = setTimeout(startRendering, 300);
  if (!window.katex) {
    window.addEventListener('load', () => {
      memoizeKatex();
      if (state.last) renderSolution();
    }, { once: true });
  }
  // Module der anderen Beteiligten nachladen und neu zeichnen
  loadModules().then(() => {
    clearTimeout(early);
    $('figure').__html = null;
    startRendering();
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
    if (target.matches('input[data-field]')) {
      const row = target.closest('tr[data-ref]');
      const need = setField(target);
      markChanged(`${row ? row.dataset.ref : ''}:${target.dataset.field}`);
      if (need === 'labels') refreshNodeOptions();
      scheduleUpdate();
    }
  });
  // LE-1: Knotenauswahl erst beim ersten Gebrauch mit allen Knoten füllen (vor dem Öffnen der Liste)
  const fillOnUse = (event) => fillNodeOptions(event.target && event.target.closest ? event.target.closest('select') : null);
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'focusin', 'keydown']) inputs.addEventListener(type, fillOnUse, { capture: true, passive: true });
  inputs.addEventListener('change', (event) => {
    const target = event.target;
    const row = target.closest && target.closest('tr[data-ref]');
    if (target.matches('select[data-field]')) {
      const need = setField(target);
      markChanged(`${row ? row.dataset.ref : ''}:${target.dataset.field}`);
      // Richtung „schräg“: Winkelfeld erscheint und bekommt den Fokus
      if (need === 'row') rerenderLoadsKeepingFocus(isOblique(target.value) ? { ref: row.dataset.ref, field: 'alpha', select: true } : null);
      if (target.dataset.field === 'node' && row && row.dataset.ref.startsWith('S:')) refreshDerived();
      scheduleUpdate();
    } else if (target.matches('input[data-field="F"]')) {
      // Minus beim Verlassen des Feldes in die Pfeilrichtung übernehmen (↓ −10 wird ↑ 10)
      const found = itemOfRow(row);
      if (found && found.item && found.item.F < 0) {
        Object.assign(found.item, positiveLoad(found.item));
        historyKey = `${row.dataset.ref}:F`;
        rerenderLoadsKeepingFocus();
        scheduleUpdate();
      }
    } else if (target.matches('input[data-field="alpha"]')) {
      // α zeigt danach den Winkel (auch nach Eingabe einer Steigung 3:2); 0° und 90° werden zu → ← ↑ ↓
      const found = itemOfRow(row);
      if (found && found.item && Number.isFinite(found.item.angle)) rerenderLoadsKeepingFocus();
    }
    if (row && row.dataset.ref) popFigure([row.dataset.ref]);
    if (['decimalsSelect', 'romanCheck', 'nullCheck', 'gridCheckSide', 'gridSelect', 'pivotSelect'].includes(target.id)) onViewChange(event);
  });
  inputs.addEventListener('click', (event) => {
    const issue = event.target.closest('button[data-goto]');
    if (issue) {
      gotoIssue(issue.dataset.goto);
      return;
    }
    const row = event.target.closest('tr[data-ref]');
    if (row && !event.target.closest('button, input, select, label')) setSelection([row.dataset.ref], 'row');
    const button = event.target.closest('button[data-action]');
    if (button) handleAction(button.dataset.action, button);
  });
  inputs.addEventListener('pointerover', (event) => {
    const row = event.target.closest('tr[data-ref]');
    setHover(row ? row.dataset.ref : null, 'table');
  });
  inputs.addEventListener('pointerleave', () => setHover(null));
  inputs.addEventListener('focusin', (event) => {
    const row = event.target.closest('tr[data-ref]');
    if (row) setSelection([row.dataset.ref], 'table');
  });
  inputs.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    if (next && next.closest && (next.closest('tr[data-ref]') || next.closest('#figure'))) return;
    if (state.selectionSource === 'table') setSelection([], '');
  });

  // Ergebnis-Tabellen: Klick wählt in der Skizze, Überfahren markiert
  for (const id of ['forcesBody', 'ritterBody']) {
    const box = $(id);
    box.addEventListener('click', (event) => {
      const row = event.target.closest('tr[data-ref]');
      if (row) {
        setSelection([row.dataset.ref], 'result');
        revealRow(row.dataset.ref);
      }
    });
    box.addEventListener('pointerover', (event) => {
      const row = event.target.closest('tr[data-ref]');
      setHover(row ? row.dataset.ref : null, 'table');
    });
    box.addEventListener('pointerleave', () => setHover(null));
  }
  $('ritterBody').addEventListener('click', (event) => {
    const remove = event.target.closest('[data-cut-remove]');
    if (remove) toggleCutBar(Number(remove.dataset.cutRemove));
    else if (event.target.closest('[data-cut-clear]')) setCut([]);
    else if (event.target.closest('[data-cut-tool]')) {
      editor.setTool('cut');
      // im Breitbild steht die Skizze ohnehin daneben
      if (!wideLayout()) $('figureCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      const pick = event.target.closest('[data-cut-suggest]');
      const s = pick && ritterSuggestions[Number(pick.dataset.cutSuggest)];
      if (s) {
        const line = s.line ? [pointOf(s.line.p), pointOf(s.line.q)] : null;
        setCut(s.bars, line && line[0] && line[1] ? line : null);
      }
    }
  });
  // Stabkräfte: Spaltentabelle wie Kapitel 5 oder Wertetabelle wie in den Lernaufgaben
  $('tableLayout').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-layout]');
    if (!button) return;
    state.view.table = button.dataset.layout === 'rows' ? 'rows' : 'columns';
    storeModel();
    renderForces();
  });
  // Andere Reihenfolge im Krafteck: Knopf, Hinweis unter dem Krafteck, Fenster (Klick auf ein Bild, Schliessen,
  // Klick neben das Fenster, Esc)
  $('polygonVariant').addEventListener('click', openVariants);
  $('polygonBody').addEventListener('click', (event) => {
    if (event.target.closest('[data-variant-open]')) openVariants();
    else if (event.target.closest('[data-variant-reset]')) chooseVariant(0);
  });
  $('variantList').addEventListener('click', (event) => {
    const card = event.target.closest('[data-variant]');
    if (!card) return;
    chooseVariant(Number(card.dataset.variant));
    $('variantDialog').close();
  });
  $('variantClose').addEventListener('click', () => $('variantDialog').close());
  // das Fenster selbst hat keinen Innenabstand (der liegt im inneren Block): ein Klick direkt darauf ist daneben
  $('variantDialog').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });
  for (const id of ['polygonBody']) {
    // Krafteck: Überfahren eines Stabs markiert ihn auch in der Skizze und in den Tabellen
    $(id).addEventListener('pointerover', (event) => {
      const el = event.target.closest('[data-ref]');
      setHover(el ? el.getAttribute('data-ref') : null, 'table');
    });
    $(id).addEventListener('pointerleave', () => setHover(null));
  }
  // Lösungsweg: Glied der Momentensumme überfahren → Hebelarm in der Skizze
  initTermHover();
  // Drehpunkt-Knöpfe im Schritt ΣM = 0 (X-4): wie die Auswahl „Drehpunkt (DP)“, der Fokus bleibt auf dem Knopf
  $('solution').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-pivot]');
    if (!button || button.classList.contains('on') || !state.last) return;
    state.view.pivot = button.dataset.pivot;
    renderPivotSelect();
    storeModel();
    state.last.plan = undefined;
    renderSolution();
    const again = $('solution').querySelector(`button[data-pivot="${CSS.escape(state.view.pivot)}"]`);
    if (again) again.focus({ preventScroll: true });
  });
  // Eingabefehler im Ergebniskopf (X-5): Klick springt zum Feld
  $('taskTitle').addEventListener('click', (event) => {
    const issue = event.target.closest('button[data-goto]');
    if (issue) gotoIssue(issue.dataset.goto);
  });
  // Stabfarben „je Stab“ im Lösungsweg (data-barc): Regeln aus colors.js, damit sie zur Skizze passen
  const barStyle = document.createElement('style');
  barStyle.id = 'fwBarColors';
  barStyle.textContent = barColorRules();
  document.head.appendChild(barStyle);

  // Verfahren des Lösungswegs: nur der Lösungsweg wird neu erstellt
  $('methodSwitch').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-method]');
    if (!button || button.dataset.method === state.view.method) return;
    state.view.method = normalizeMethod(button.dataset.method);
    storeModel();
    resetSteps();
    if (state.last) renderSolution();
    else renderMethodSwitch();
  });

  // Krafteck und Cremonaplan
  $('polygonMode').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-mode]');
    if (!button) return;
    state.polygon.mode = button.dataset.mode;
    storeModel();
    renderPolygon();
  });
  $('polygonNode').addEventListener('change', (event) => {
    state.polygon.node = Number(event.target.value);
    setSelection([`P:${state.polygon.node}`], 'result');
    storeModel();
    renderPolygon();
  });
  $('polygonReadOff').addEventListener('change', (event) => {
    state.polygon.readOff = event.target.checked;
    storeModel();
    renderPolygon();
  });
  $('polygonSense').addEventListener('change', (event) => {
    const sense = event.target.value === 'ccw' ? 'ccw' : 'cw';
    // eine andere Reihenfolge wird andersherum umfahren (Spiegelbild durch die Mitte), die erste Kraft bleibt vorn
    if (sense !== state.polygon.sense) {
      for (const [id, keys] of Object.entries(state.polygon.orders)) state.polygon.orders[id] = [keys[0], ...keys.slice(1).reverse()];
    }
    state.polygon.sense = sense;
    storeModel();
    renderPolygon();
  });

  // Werkzeuge und Optionen
  $('toolBar').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-tool]');
    if (button) editor.setTool(button.dataset.tool);
  });
  $('toolOptions').addEventListener('change', (event) => {
    const option = event.target.dataset.option;
    if (!option) return;
    if (option === 'loadF') {
      const value = parseNumber(event.target.value, FIELD_UNITS.loadF);
      if (Number.isFinite(value) && value > 0) state.toolOptions.loadF = value;
      event.target.value = plain(state.toolOptions.loadF);
    } else state.toolOptions[option] = event.target.value;
    storeModel();
  });
  initRadioGroups();
  // FW2-23: Der Selbsttest ist nicht im Offline-Speicher – offline gleich sagen, statt eine leere Seite zu öffnen
  const testsLink = document.querySelector('footer a[href="tests.html"]');
  if (testsLink) {
    testsLink.addEventListener('click', (event) => {
      if (navigator.onLine !== false) return;
      event.preventDefault();
      toast(L('Der Selbsttest braucht eine Internetverbindung – Fachwerker selbst läuft auch offline.', 'The self-test needs an internet connection – Fachwerker itself also works offline.'), 5000);
    });
  }
  $('zoomInButton').addEventListener('click', () => editor.zoomBy(1.4));
  $('zoomOutButton').addEventListener('click', () => editor.zoomBy(1 / 1.4));
  $('fitButton').addEventListener('click', () => {
    state.drawFit = null;
  state.drawFrame = null;
    editor.fit();
  });
  document.querySelector('#figureCard .figure-tools').addEventListener('change', onViewChange);

  // Menüs „Ansicht“, „Stil“ und „Bild speichern“: schliessen bei Klick daneben und mit Esc
  for (const menu of [$('viewMenu'), $('styleMenu'), $('exportMenu')]) {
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
  // Stil mit der Maus gewählt: Menü schliessen (mit den Pfeiltasten bleibt es offen, bis Esc oder Enter)
  let styleByPointer = false;
  $('styleMenu').addEventListener('pointerdown', () => { styleByPointer = true; });
  $('styleMenu').addEventListener('keydown', (event) => {
    styleByPointer = false;
    if (event.key === 'Enter' && event.target.name === 'figureStyle') {
      $('styleMenu').open = false;
      $('styleMenu').querySelector('summary').focus({ preventScroll: true });
    }
  });
  $('styleMenu').addEventListener('change', (event) => {
    if (event.target.name !== 'figureStyle' || !styleByPointer) return;
    styleByPointer = false;
    $('styleMenu').open = false;
  });
  $('exportMenu').addEventListener('click', (event) => {
    const button = event.target.closest('[data-export]');
    if (!button) return;
    $('exportMenu').open = false;
    saveImage(button.dataset.export);
  });

  // Kopfzeile
  $('exampleSelect').addEventListener('change', (event) => {
    if (event.target.value) loadExample(event.target.value);
  });
  $('newButton').addEventListener('click', () => {
    const model = emptyModel();
    loadModel(model, { tool: 'node', reveal: true });
    toast(L('Neu angefangen. ↶ holt den bisherigen Stand zurück. Nächster Schritt: Knoten in der Skizze setzen (Werkzeug „Knoten“) oder in der Tabelle eingeben.', 'Started anew. ↶ brings back the previous state. Next step: place nodes in the sketch (“Node” tool) or enter them in the table.'), 5000);
  });
  $('undoButton').addEventListener('click', () => stepHistory(true));
  $('redoButton').addEventListener('click', () => stepHistory(false));
  $('shareButton').addEventListener('click', copyShareLink);
  $('saveButton').addEventListener('click', () => saveFile());
  $('openButton').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (event) => {
    openFile(event.target.files[0]);
    event.target.value = '';
  });
  $('printButton').addEventListener('click', () => window.print());
  // „Aus Foto“: Foto an den Foto-Worker (Repo StatiCulator, worker/), Antwort über js/photo-task.js ins Fachwerk
  initPhotoImport({ app: PHOTO_APP, isTask: isPhotoTask, apply: applyPhotoTask });
  renderRecent();
  $('recentSelect').addEventListener('change', (event) => {
    if (event.target.value !== '') restoreRecent(Number(event.target.value));
    renderRecent();
  });
  // anderer Tab (FW2-2): dessen Stand unter „Zuletzt“ legen, einmal je Tab Bescheid geben; „Zuletzt“ aktuell halten
  window.addEventListener('storage', (event) => {
    if (event.storageArea !== localStorage) return;
    if (event.key === STORAGE_KEY && event.newValue) {
      rememberForeign(event.newValue, { notify: true });
      lastWritten = event.newValue;
    } else if (event.key === RECENT_KEY && document.activeElement !== $('recentSelect')) renderRecent();
  });
  // .json auf die Seite ziehen öffnet sie
  document.addEventListener('dragover', (event) => {
    if (event.dataTransfer && [...event.dataTransfer.types].includes('Files')) event.preventDefault();
  });
  document.addEventListener('drop', (event) => {
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (!file) return;
    event.preventDefault();
    openFile(file);
  });

  // Tastatur
  document.addEventListener('keydown', (event) => {
    // Strg+S speichert als .json (statt die Seite zu speichern)
    if ((event.ctrlKey || event.metaKey) && !event.altKey && String(event.key).toLowerCase() === 's') {
      event.preventDefault();
      saveFile();
      return;
    }
    const field = event.target && event.target.closest ? event.target.closest('input, select, textarea, [contenteditable]') : null;
    const typing = !!field && (field.tagName === 'TEXTAREA' || field.isContentEditable
      || (field.tagName === 'INPUT' && TEXT_INPUT_TYPES.includes(String(field.type || 'text').toLowerCase())));
    const ownArrows = typing || (!!field && (field.tagName === 'SELECT' || (field.tagName === 'INPUT' && field.type === 'radio')));
    if (event.key === 'Escape') {
      if (editor.escape()) {
        event.preventDefault();
        return;
      }
      if (state.selection.length) {
        setSelection([], '');
        if (document.activeElement && document.activeElement.closest && document.activeElement.closest('tr[data-ref]')) document.activeElement.blur();
        return;
      }
      return;
    }
    const key = String(event.key || '').toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !typing && (key === 'z' || key === 'y')) {
      stepHistory(key === 'z' && !event.shiftKey);
      event.preventDefault();
      return;
    }
    if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
    // Entf und Pfeiltasten ändern das Fachwerk nur mit dem Fokus in der Skizze oder in einer Zeile der Eingabetabellen
    // (FW2-1): Wer nach einem Klick in die Ergebnisse den Lösungsweg liest, scrollt mit den Pfeilen nur die Seite
    const action = editKey(event.key, {
      scope: !!(event.target && event.target.closest && event.target.closest(EDIT_SCOPE)),
      field: field ? (ownArrows ? 'own' : 'other') : '', selection: state.selection.length, busy: editor.active(),
    });
    if (action === 'delete') {
      deleteSelection();
      event.preventDefault();
      return;
    }
    if (action === 'nudge') {
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
      const step = state.view.gridStep * (event.shiftKey ? 10 : 1);
      nudgeSelection(arrows[event.key][0] * step, arrows[event.key][1] * step);
      event.preventDefault();
      return;
    }
    if (/^[1-6]$/.test(event.key) && !field) {
      editor.setTool(TOOLS[Number(event.key) - 1]);
      event.preventDefault();
    }
  });

  // Neue Kartenbreite (Fenster, Breitbild, Griff): Skizze 1:1 neu zeichnen
  shownFigureWidth = figureWidth();
  shownPolygonWidth = polygonWidth();
  shownViewHeight = polygonViewHeight();
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(checkFigureWidth);
    observer.observe($('figure'));
    observer.observe($('polygonBody'));
  }
  window.addEventListener('resize', checkFigureWidth); // zusätzlich die Fensterbreite, falls der Beobachter einmal nicht meldet

  // Name für die Kopfzeile im Ausdruck (bleibt im Browser gespeichert)
  try { $('nameInput').value = localStorage.getItem(NAME_KEY) || ''; } catch { /* ohne Speicher */ }

  // Druck: ohne Auswahl und Zoom, Skizze in der Breite der Seite; danach wie vorher
  let printState = null;
  window.addEventListener('beforeprint', () => {
    hideTerm();
    printState = { selection: state.selection.slice(), zoom: state.zoom };
    state.selection = [];
    state.hover = null;
    state.zoom = null;
    printing = true;
    // Lösungsweg: ausstehenden Neuaufbau jetzt, alle Formeln setzen (auch in zugeklappten Schritten)
    prepareSolutionForPrint();
    $('figure').__html = null;
    drawFigure();
    renderPolygon();
    const name = $('nameInput').value.trim();
    $('printTitle').textContent = (state.model.title || '').trim() || L('Eigenes Fachwerk', 'Your truss');
    $('printName').textContent = name;
    $('printName').classList.toggle('blank', !name);
    $('printDate').textContent = new Date().toLocaleDateString(lang() === 'en' ? 'en-GB' : 'de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' });
  });
  window.addEventListener('afterprint', () => {
    printing = false;
    if (printState) {
      state.selection = printState.selection;
      state.zoom = printState.zoom;
    }
    printState = null;
    $('figure').__html = null;
    drawFigure();
    renderPolygon();
  });

  // Link in derselben Seite geöffnet
  window.addEventListener('hashchange', () => {
    const hash = location.hash.replace(/^#/, '');
    if (!hash.startsWith('m=')) return;
    try {
      const linked = decodeLink(hash.slice(2));
      state.view.method = linked.method;
      renderMethodSwitch();
      loadModel(linked.model, { cut: linked.cut });
    } catch {
      window.history.replaceState(null, '', location.pathname + location.search);
      toast(L('Der Link enthält kein gültiges Fachwerk.', 'The link does not contain a valid truss.'));
    }
  });

  initSelfCheck({
    getModel: () => state.model,
    getResult: () => state.last && state.last.result,
    getDecimals: () => state.decimals,
    barOrder: (model) => sortedBars(model).map((e) => e.bar.id),
    // Verdecken ein/aus: Skizze und Ergebniskarten neu (ohne bzw. mit Ergebnis)
    onCover: () => {
      $('figure').__html = null;
      if (state.last) {
        drawFigure();
        renderForces();
        renderPolygon();
        renderRitter();
      }
    },
  });
  updateSelfCheck(true);
  // Englisch: Das Skript im <head> hat die Seite verborgen, bis die Texte stehen (html.i18n-wait)
  document.documentElement.classList.remove('i18n-wait');
  // Offline-Speicher und „Neue Version da“ (nur auf der Website, shared/sw-update.js)
  initServiceWorker();
  // Sprunglinks „Zur Skizze“ und „Zum Ergebnis“ wie StatiCulator (SC2-18) und BeamSmith (BS2-19): ohne #-Eintrag in der
  // Adresse; das Ziel bekommt den Fokus (Lösungsweg: seine Überschrift), Tab geht von dort weiter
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
