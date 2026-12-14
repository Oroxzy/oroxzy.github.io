// Tests der Oberfläche von Fachwerker Web ohne Browser (node tools/run-web-tests.mjs und tests.html): Link #m=,
// Dateien (.json), Rückgängig-Stapel, Lastrichtung, Zeichnen in der Skizze (Einrasten, Knoten/Stab/Lager/Last,
// Löschen, Rahmen, Schnittlinie, Zoom), Eigene Lösung prüfen, Ergebnis-HTML und alle Texte der Oberfläche in Deutsch
// und Englisch (deutsche Reste in der englischen Ausgabe sind Fehler).
import {
  UI_TEXTS, uiTextTable, encodeLink, decodeLink, parseModelFile, fileKind, fileBaseName, HistoryStack, reviveSnapshot,
  directionOf, angleFrom, alphaOf, parseAlpha, isOblique, positiveLoad, forcesHtml, resultTexts, issueEntries, agoText, changedRefs,
  isZeroShown, exampleMenu, barGroup, sortedBars, ritterHtml, miniArrow, slopeText, countsText, plural, cutReady, cutNumber,
  htmlBarName, normalizeMethod, solutionOptions, restoreView, methodName, systemKey, choosePeekCorner, PEEK_MAX_W, PEEK_MAX_H,
  geometryKey, solutionDelay, SOLUTION_DELAY, rangeCode,
  editKey, EDIT_SCOPE, nudgeText, recentWith, RECENT_MAX, EXPORT_WIDTH, savedText, helpHtml, headErrorText, radioTarget, RADIO_GROUPS, named as namedTitle, FIELD_UNITS,
  WIDE_KEY, SPLIT_KEY, SPLIT_MIN, SPLIT_MAX, SPLIT_DEFAULT, SPLIT_STEP, clampSplit, splitAt, stepSplit, splitColumns, stickyTop,
} from './app.js';
import {
  snapPoint, snapToGrid, addNode, addBar, toggleSupport, addLoadAt, deleteRefs, nodesOfRefs, moveNodes, overlappingNode, refsInRect,
  barsCrossingSegment, loadAngleFromDrag, zoomViewBox, zoomAround, zoomAnchor, angleText, lockedViewBox, parseViewBox, fallbackFigure, displayAngle, axisLock,
} from './editor.js';
import { drawFigure, triangleSize } from './figure.js';
import { judgeValue, selfCheckTargets, evaluateEntries, summaryText } from './self-check.js';
import { EXAMPLES } from './examples.js';
import { barColor, barColorDark, barColorIndex, barColorRules } from './colors.js';
import { emptyModel, clone, modelKey, inputIssues, sanitizeModel, LIMITS } from './model.js';
import { messageText } from './messages.js';
import { solveTruss } from './truss-core.js';
import { setLanguage, lang, LANGUAGE_KEY } from './i18n.js';
import { ritterCut } from './ritter.js';
import { planSolution } from './truss-plan.js';
import { renderSolution, supportChips, APPROX_NOTE } from './solution.js';
import { lang as sharedLang, t as sharedT, tr as sharedTr, pickLang, LANG_KEY } from '../shared/i18n.js';
import { step, roundingNoteHtml, pivotSwitch } from '../shared/steps.js';
import { parseNumber, numberIssue, grouped, THIN } from '../shared/format.js';
import { PHOTO_APP, isPhotoTask, photoTaskModel, photoLoadAngle, photoGridStep } from './photo-task.js';
import { WORKER_ERRORS } from '../shared/photo-import.js';

const near = (a, b, tol = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const example = (id) => clone(EXAMPLES.find((e) => e.id === id).model);
// base64url wie im Link (im Browser ohne Buffer)
const b64 = (text) => {
  let binary = '';
  new TextEncoder().encode(text).forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const plainText = (html) => String(html).replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ').replace(/\s+/g, ' ');

// deutsche Wörter, die in der englischen Ausgabe nicht vorkommen dürfen (Umlaute oder typische Wörter)
const GERMAN = /[äöüÄÖÜß]|(?<![\p{L}])(?:der|die|das|und|nicht|ist|mit|oder|für|von|vom|zum|ein|eine|einen|wird|sind|Knoten|Stab|Stäbe|Lager|Last|Lasten|Zug|Druck|Länge|Fachwerk|Festlager|Loslager|unten|oben|links|rechts|Schnitt|Lösung|Werte|Einrasten|Raster|zurück|keine|Rückgängig|Beispiel|Eingabe|Skizze|Wert|gerade|eben|Tagen|gestern|Betrag|Nullstab|vertikal|bis|Bild|Speichern|Öffnen|Neu)(?![\p{L}])/u;
const germanIn = (text) => {
  const found = new Set();
  const re = new RegExp(GERMAN.source, 'gu');
  for (const m of String(text).matchAll(re)) found.add(m[0]);
  return [...found];
};

function textGroup() {
  const checks = [];
  const table = uiTextTable();
  const keys = Object.keys(table);
  const same = new Set(['Name', 'System', 'Zoom', 'horizontal', 'Cramer', 'Ritter', 'Link', 'Sepia']);
  const bad = keys.filter((key) => {
    const [de, en] = table[key];
    return !String(de || '').trim() || !String(en || '').trim() || (de === en && !same.has(de));
  });
  checks.push({ ok: !bad.length, text: `${keys.length} Texte der Oberfläche mit deutscher und englischer Fassung${bad.length ? ` – fehlt: ${bad.join(', ')}` : ''}` });
  const leftovers = keys.map((key) => [key, germanIn(table[key][1])]).filter(([, words]) => words.length);
  checks.push({ ok: !leftovers.length, text: `UI_TEXTS: keine deutschen Reste im Englischen${leftovers.length ? ` – ${leftovers.map(([k, w]) => `${k}: ${w.join(', ')}`).join('; ')}` : ''}` });
  // Platzhalter in index.html: jeder Schlüssel steht in der Tabelle (nur im Browser prüfbar, hier über die Liste)
  checks.push({ ok: UI_TEXTS.figureTitle[0] === 'System und Stabkräfte' && UI_TEXTS.figureTitle[1] === 'System and bar forces', text: 'Kartentitel „System und Stabkräfte“ zweisprachig' });
  // Phase B: Sprunglinks wie StatiCulator (dieselben Wörter wie dort in js/i18n-en.js)
  checks.push({ ok: UI_TEXTS.skipFigure.join('|') === 'Zur Skizze|Skip to sketch' && UI_TEXTS.skipResult.join('|') === 'Zum Ergebnis|Skip to result', text: 'Sprunglinks „Zur Skizze“ und „Zum Ergebnis“ wie StatiCulator (DE/EN)' });
  // FW-19: Skizze per Tab erreichbar, ihr Name erklärt die Tasten
  checks.push({ ok: /Pfeiltasten/.test(UI_TEXTS.figureAria[0]) && /Arrow keys/.test(UI_TEXTS.figureAria[1]) && /1 bis 6/.test(UI_TEXTS.figureAria[0]), text: 'Skizze: zugänglicher Name mit Pfeiltasten, Entf, Esc und Werkzeugtasten (DE/EN)' });
  // 10.12.2026: keine Anbindung an eine Desktop-App mehr – Speichern und Öffnen nur .json, kein Wort von .bb2d oder Desktop
  const desktopTexts = Object.entries(UI_TEXTS).filter(([, pair]) => pair.some((text) => /desktop|\.bb2d|BeamBro/i.test(String(text)))).map(([key]) => key);
  checks.push({ ok: !desktopTexts.length && !('saveBb2d' in UI_TEXTS) && /\.json/.test(UI_TEXTS.saveTip[0]) && /\.json/.test(UI_TEXTS.saveTip[1]) && /\.json/.test(UI_TEXTS.openTip[1]) && /Strg\+S: speichern \(\.json\)/.test(UI_TEXTS.helpKeysList[0]), text: `Speichern, Öffnen und Strg+S nennen nur .json, kein anderes Dateiformat und keine andere App${desktopTexts.length ? ` – noch in: ${desktopTexts.join(', ')}` : ''}` });
  return { title: 'Oberfläche: Texte DE/EN', checks };
}

function linkGroup() {
  const checks = [];
  const model = example('trapez');
  model.title = 'Trapez – Übung «äöü» ↓';
  const text = encodeLink(model, { cut: [5, 8, 2] });
  checks.push({ ok: /^[A-Za-z0-9_-]+$/.test(text), text: 'Link base64url ohne +, / und =' });
  const back = decodeLink(text);
  checks.push({ ok: modelKey(back.model) === modelKey(model) && back.model.title === model.title, text: 'Link: Modell und Titel mit Umlauten unverändert zurück' });
  checks.push({ ok: JSON.stringify(back.cut) === '[5,8,2]', text: 'Link: gewählter Ritterschnitt bleibt erhalten' });
  const foreign = decodeLink(encodeLink(model, { cut: [5, 99, 8, 2] }));
  checks.push({ ok: JSON.stringify(foreign.cut) === '[5,8,2]', text: 'Link: unbekannte Stäbe im Schnitt fallen weg' });
  let threw = false;
  try { decodeLink('kein-link'); } catch { threw = true; }
  checks.push({ ok: threw, text: 'Link: ungültiger Inhalt wirft einen Fehler' });
  threw = false;
  try { decodeLink(b64(JSON.stringify({ v: 1 }))); } catch { threw = true; }
  checks.push({ ok: threw, text: 'Link ohne Modell ({"v":1}) ist kein Fachwerk' });
  const dirty = { v: 1, model: { title: 'x', nodes: [{ id: 0, x: 0, z: 0 }, { id: 1, x: 'a', z: 0 }, { id: 2, x: 3, z: 0, evil: '<script>' }], bars: [{ id: 0, a: 0, b: 2 }, { id: 1, a: 0, b: 9 }], supports: [{ node: 0, kind: 'fest', side: 'unten' }, { node: 0, kind: 'los', side: 'unten' }], loads: [{ id: 0, node: 2, F: 5, angle: -90 }] } };
  const cleaned = decodeLink(b64(JSON.stringify(dirty)));
  checks.push({ ok: cleaned.model.nodes.length === 2 && cleaned.model.bars.length === 1 && cleaned.model.supports.length === 1 && !('evil' in cleaned.model.nodes[1]) && cleaned.model.loads[0].angle === 270, text: 'Link: sanitizeModel entfernt ungültige Knoten, Stäbe, doppelte Lager und fremde Felder, Winkel −90° → 270°' });
  return { title: 'Oberfläche: Link #m=', checks };
}

function methodGroup() {
  const checks = [];
  const model = example('trapez');
  const plain = decodeLink(encodeLink(model, { cut: [] }));
  checks.push({ ok: plain.method === 'joints', text: 'Link ohne Verfahren (auch alte Links): Knotenverfahren mit Einsetzen' });
  checks.push({ ok: decodeLink(encodeLink(model, { method: 'cramer' })).method === 'cramer' && decodeLink(encodeLink(model, { method: 'ritter', cut: [1, 2] })).method === 'ritter', text: 'Link mit Verfahren Cramer bzw. Ritter' });
  checks.push({ ok: decodeLink(b64(JSON.stringify({ v: 1, model, method: 'gauss' }))).method === 'joints' && normalizeMethod(undefined) === 'joints', text: 'unbekanntes Verfahren im Link → Einsetzen' });
  const defaults = { roman: false, nullCheck: true, grid: true, gridStep: 0.5, snap: true, snapPoints: true, values: true, names: true, lengths: false, dims: true, coords: false, highlight: 'frame', dim: true, colorBy: 'sign', table: 'columns', pivot: 'A', method: 'joints' };
  const stored = JSON.parse(JSON.stringify({ view: { ...defaults, method: 'cramer', pivot: 'B' } }));
  checks.push({ ok: restoreView(stored.view, defaults).method === 'cramer' && restoreView(stored.view, defaults).pivot === 'B' && restoreView({ method: 'x' }, defaults).method === 'joints' && restoreView(null, defaults).method === 'joints', text: 'Verfahren wird gespeichert und wieder geladen (ungültig → Einsetzen)' });
  const two = solutionOptions({ decimals: 1, view: { ...defaults, method: 'ritter' }, cut: { bars: [4, 7], number: 3 } }, { explain: true, lang: 'de' });
  checks.push({ ok: two.method === 'ritter' && JSON.stringify(two.cut) === '[4,7]' && two.cutNumber === 3 && two.decimals === 1 && two.explain === true, text: 'Lösungsweg bekommt Verfahren, Schnitt mit 2 Stäben und Schnittnummer' });
  const none = solutionOptions({ view: defaults, cut: { bars: [4], number: 0 } });
  checks.push({ ok: none.cut === null && none.cutNumber === null && none.method === 'joints', text: 'unvollständiger Schnitt (1 Stab) wird nicht übergeben' });
  checks.push({ ok: /Einsetzen/.test(methodName('joints')) && /Cramer/.test(methodName('cramer')) && /Ritter/.test(methodName('ritter')), text: 'Name des Verfahrens für den Ausdruck' });
  checks.push({ ok: solutionOptions({ view: { ...defaults, pivot: 'B' } }).pivot === 'B' && solutionOptions({ view: {} }).pivot === undefined, text: 'Lösungsweg bekommt den gewählten Drehpunkt (DP)' });
  checks.push({ ok: solutionOptions({ view: { ...defaults, colorBy: 'bar' } }).colorBy === 'bar' && none.colorBy === 'sign' && solutionOptions({ view: { colorBy: 'x' } }).colorBy === 'sign', text: 'Lösungsweg bekommt den Farbmodus (je Stab bzw. Zug/Druck)' });
  const rules = barColorRules();
  const ruleOk = [0, 1, 2, 3, 4, 5, 6, 7, 8].every((i) => rules.includes(`[data-barc="${i}"] { color: ${barColor(i)}; }`) && rules.includes(`html[data-theme="dark"] [data-barc="${i}"] { color: ${barColorDark(i)}; }`));
  checks.push({ ok: ruleOk && !rules.includes('data-barc="9"') && barColorIndex(9) === 0 && barColorIndex(-1) === 8 && /@media screen/.test(rules), text: 'Stabfarben im Lösungsweg: je Farbe der Palette eine Regel, hell und dunkel wie Skizze und Kräfteplan' });
  return { title: 'Oberfläche: Verfahren des Lösungswegs', checks };
}

function fileGroup() {
  const checks = [];
  checks.push({ ok: fileKind('x.JSON') === 'json' && fileKind('a.bb2d') === '' && fileKind('bild.png') === '', text: 'Dateiart an der Endung (nur .json)' });
  for (const id of ['trapez', 'sichel', 'kap4-b9', 'pruefung2-a2']) {
    const model = example(id);
    const read = parseModelFile(JSON.stringify({ app: 'Fachwerker Web', v: 1, model }, null, 1));
    const a = solveTruss(model);
    const b = solveTruss(read.model);
    const same = a.ok && b.ok && a.N.every((n, i) => near(n, b.N[i], 1e-6 * Math.max(1, Math.abs(n))));
    checks.push({ ok: read.model.nodes.length === model.nodes.length && read.model.title === model.title && same, text: `.json speichern und wieder öffnen (${EXAMPLES.find((e) => e.id === id).title}): gleiche Stabkräfte` });
  }
  const json = JSON.stringify({ app: 'Fachwerker Web', v: 1, model: example('la1-a5') });
  checks.push({ ok: parseModelFile(`\uFEFF  ${json}`).model.nodes.length === example('la1-a5').nodes.length, text: '.json-Datei mit Byte-Order-Mark und Leerraum' });
  const errorOf = (text) => { try { parseModelFile(text); return ''; } catch (e) { return e.message; } };
  checks.push({ ok: errorOf('{nicht json') === 'notJson', text: 'kein JSON → notJson' });
  checks.push({ ok: errorOf('{}') === 'notModel' && errorOf('[]') === 'notModel' && errorOf('{"format":"Anderes"}') === 'notModel', text: 'JSON ohne Fachwerk → notModel' });
  // Projektdateien der früheren Desktop-App öffnen nicht mehr (gewollt, 10.12.2026): JSON ohne Fachwerk → notModel
  const desktop = { format: 'BeamBro2DProjekt', version: 1, name: 'D', rasterCm: 100, knoten: [{ id: 0, x: 40, z: 80, name: '' }, { id: 1, x: 120, z: 80, name: '' }], staebe: [{ id: 0, startKnotenID: 0, endKnotenID: 1 }], kraefte: [], lager: [], reaktionen: [] };
  checks.push({ ok: errorOf(JSON.stringify(desktop)) === 'notModel', text: 'Projektdatei in einem anderen Format öffnet nicht: „kein gültiges Fachwerk“' });
  checks.push({ ok: fileBaseName('Trapez: Übung 1/2') === 'Trapez_Übung_1_2' && fileBaseName('') === 'fachwerk', text: 'Dateiname aus dem Titel' });
  // FW-11: „Knoten römisch“ ändert nur die Anzeige – Datei und Link behalten Zahlennamen
  const numbered = example('trapez');
  numbered.nodes.forEach((n, i) => { n.name = String(i + 1); });
  const names = numbered.nodes.map((n) => n.name).join(',');
  const viaFile = parseModelFile(JSON.stringify({ app: 'Fachwerker Web', v: 1, model: numbered })).model.nodes.map((n) => n.name).join(',');
  const viaLink = decodeLink(encodeLink(numbered)).model.nodes.map((n) => n.name).join(',');
  checks.push({ ok: viaFile === names && viaLink === names, text: 'Zahlen als Knotennamen bleiben in Datei und Link Zahlen (römisch nur in der Anzeige)' });
  // „Zuletzt“ erkennt ein nur verschobenes Fachwerk wieder (kein zweiter Eintrag)
  const shifted = { title: 'T', nodes: [{ id: 0, x: -3.333, z: 1.2345, name: '' }, { id: 5, x: 2, z: 0, name: '' }, { id: 9, x: 0, z: 3, name: '' }], bars: [{ id: 0, a: 0, b: 5, name: '' }, { id: 1, a: 5, b: 9, name: '' }, { id: 2, a: 9, b: 0, name: '' }], supports: [{ node: 0, kind: 'fest', side: 'links' }, { node: 5, kind: 'los', side: 'rechts' }], loads: [{ id: 0, node: 9, F: 12.345, angle: 33.3, name: 'Wind' }] };
  const moved = { ...shifted, nodes: shifted.nodes.map((n) => ({ ...n, x: n.x + 3.333, z: n.z + 0.5 })) };
  checks.push({ ok: systemKey(moved) === systemKey(shifted) && systemKey(example('trapez')) !== systemKey(shifted), text: '„Zuletzt“: dasselbe Fachwerk, nur verschoben, ist kein zweiter Eintrag' });
  const reread = parseModelFile(JSON.stringify({ app: 'Fachwerker Web', v: 1, model: shifted })).model;
  checks.push({ ok: reread.loads[0].angle === 33.3 && reread.loads[0].name === 'Wind' && reread.nodes.map((n) => n.x).join(',') === '-3.333,2,0', text: '.json behält Ursprung, Lastwinkel und Namen genau' });
  return { title: 'Oberfläche: Speichern und Öffnen', checks };
}

function historyGroup() {
  const checks = [];
  const h = new HistoryStack();
  h.record('A', null, 0);
  checks.push({ ok: !h.canUndo && h.current === 'A', text: 'erster Stand ist der Ausgangspunkt' });
  h.record('B', 'x', 1000);
  h.record('C', 'x', 2000);
  h.record('D', 'x', 3500);
  checks.push({ ok: h.undoList.length === 1 && h.current === 'D', text: 'Tippen im selben Feld innerhalb von 4 s ist ein Schritt' });
  h.record('E', 'x', 9000);
  checks.push({ ok: h.undoList.length === 2, text: 'nach mehr als 4 s ein neuer Schritt' });
  h.record('F', 'y', 9100);
  checks.push({ ok: h.undoList.length === 2, text: 'schnelle Folge (< 250 ms) zählt zum letzten Schritt' });
  h.record('G', 'z', 9500);
  checks.push({ ok: h.undoList.length === 3, text: 'anderes Feld nach 400 ms: neuer Schritt' });
  checks.push({ ok: h.undo() === 'F' && h.undo() === 'D' && h.canRedo && h.redo() === 'F', text: 'Rückgängig und Wiederholen' });
  h.record('H', null, 20000);
  checks.push({ ok: !h.canRedo, text: 'neue Änderung löscht Wiederholen' });
  checks.push({ ok: h.record('H', null, 30000) === false, text: 'gleicher Stand: kein Schritt' });
  // FW-18: Schrittgrenze (nach dem Laden, bei Richtungswechsel der Pfeiltasten) verschmilzt auch in schneller Folge nicht
  const nudge = new HistoryStack();
  nudge.record('Beispiel', null, 0);
  nudge.boundary();
  nudge.record('→1', 'nudge:1,0:P:3', 100);
  nudge.record('→2', 'nudge:1,0:P:3', 400);
  nudge.boundary();
  nudge.record('↑', 'nudge:0,-1:P:3', 500);
  checks.push({ ok: nudge.undoList.join(' ') === 'Beispiel →2' && nudge.undo() === '→2' && nudge.undo() === 'Beispiel', text: 'Pfeiltasten: gleiche Richtung ein Schritt, Richtungswechsel und Laden je eine Grenze (2× Strg+Z → Beispiel)' });
  const big = new HistoryStack({ limit: 100 });
  for (let i = 0; i <= 150; i++) big.record(`S${i}`, null, i * 1000);
  checks.push({ ok: big.undoList.length === 100 && big.undoList[0] === 'S50', text: 'höchstens 100 Schritte' });
  const model = example('trapez');
  model.nodes[1].x = NaN;
  model.loads[0].F = NaN;
  const revived = reviveSnapshot(JSON.stringify({ model, exampleId: 'trapez' }));
  checks.push({ ok: revived.model.nodes.length === 7 && Number.isNaN(revived.model.nodes[1].x) && Number.isNaN(revived.model.loads[0].F) && revived.exampleId === 'trapez', text: 'Schnappschuss mit ungültigem Feld: Zeile bleibt (NaN statt gelöscht)' });
  const a = example('trapez');
  const b = clone(a);
  b.nodes[2].x = 4.5;
  b.loads.push({ id: 9, node: 0, F: 1, angle: 0, name: '' });
  b.supports[1].kind = 'fest';
  checks.push({ ok: JSON.stringify(changedRefs(a, b)) === '["P:2","S:1","L:9"]', text: 'geänderte Elemente fürs Aufblitzen (Knoten, Lager, neue Last)' });
  return { title: 'Oberfläche: Rückgängig / Wiederholen', checks };
}

function loadGroup() {
  const checks = [];
  checks.push({ ok: directionOf(270) === 'down' && directionOf(-90) === 'down' && directionOf(90) === 'up' && directionOf(0) === 'right' && directionOf(360) === 'right' && directionOf(180) === 'left', text: 'Richtung aus dem Winkel (↓ ↑ → ←)' });
  checks.push({ ok: directionOf(330) === 'se' && directionOf(210) === 'sw' && directionOf(30) === 'ne' && directionOf(150) === 'nw' && isOblique('se') && !isOblique('down'), text: 'schräge Lasten: Quadrant ↘ ↙ ↗ ↖' });
  checks.push({ ok: alphaOf(330) === 30 && alphaOf(210) === 30 && alphaOf(150) === 30 && alphaOf(26.55) === 26.55 && alphaOf(270) === 90, text: 'Winkel α zur Horizontalen (0° … 90°)' });
  checks.push({ ok: angleFrom('se', 30) === 330 && angleFrom('sw', 30) === 210 && angleFrom('nw', 30) === 150 && angleFrom('ne', 26.55) === 26.55 && angleFrom('down') === 270 && angleFrom('left', 12) === 180, text: 'Wirkrichtung aus Pfeil und α (Winkel zur Horizontalen)' });
  checks.push({ ok: near(parseAlpha('3:2'), 33.690067525979785) && parseAlpha('1:1') === 45 && near(parseAlpha('26,55'), 26.55) && parseAlpha('') === null && Number.isNaN(parseAlpha('0:0')) && Number.isNaN(parseAlpha('a:b')), text: 'α auch als Steigung Δx:Δz (3:2, 1:1), wie man sie im Raster abliest' });
  checks.push({ ok: slopeText(parseAlpha('3:2')) === '3:2' && slopeText(alphaOf(26.565051177077976)) === '2:1' && slopeText(45) === null && slopeText(30) === null && slopeText(26.55) === null, text: 'Steigung bleibt als Steigung stehen (3:2, 2:1), runde Winkel (30°, 45°) bleiben Winkel' });
  const pushArrow = miniArrow(330, false);
  const pullArrow = miniArrow(330, true);
  checks.push({ ok: pushArrow.includes('fw-mini-arc') && pushArrow !== pullArrow && miniArrow(NaN) === '', text: 'kleiner Pfeil mit Winkelbogen, „drückt“ und „zieht“ verschieden' });
  const flipped = positiveLoad({ id: 0, node: 1, F: -10, angle: 270, name: '' });
  checks.push({ ok: flipped.F === 10 && flipped.angle === 90, text: 'Minus dreht den Pfeil: ↓ −10 wird ↑ 10' });
  const oblique = positiveLoad({ id: 0, node: 1, F: -5, angle: 330, name: '' });
  checks.push({ ok: oblique.F === 5 && oblique.angle === 150, text: 'Minus bei schräger Last: −30° wird 150°' });
  checks.push({ ok: displayAngle(330) === -30 && displayAngle(270) === -90 && displayAngle(180) === 180 && displayAngle(45) === 45, text: 'Winkel α für die Anzeige im Bereich (−180°, 180°]' });
  checks.push({ ok: loadAngleFromDrag(1, -1) === 315 && loadAngleFromDrag(0, -1) === 270 && loadAngleFromDrag(1, 0.27) === 15 && loadAngleFromDrag(1, 0.3, { lock: true }) === 0 && loadAngleFromDrag(1, 0.27, { free: true }) === 15, text: 'Last ziehen: 15°-Schritte, Umschalt 90°, Alt frei' });
  return { title: 'Oberfläche: Lastrichtung', checks };
}

function menuGroup() {
  const checks = [];
  const menu = exampleMenu(EXAMPLES);
  const ids = menu.flatMap((g) => g.items.map((e) => e.id));
  const hidden = EXAMPLES.filter((e) => e.hidden).map((e) => e.id);
  checks.push({ ok: ids.length === EXAMPLES.length - hidden.length && hidden.every((id) => !ids.includes(id)), text: `Beispielmenü: ${ids.length} Beispiele, ausgeblendete (${EXAMPLES.filter((e) => e.hidden).map((e) => e.title).join(', ') || 'keine'}) fehlen` });
  checks.push({ ok: menu.length >= 1 && menu.every((g) => g.title && g.items.length), text: `Beispielmenü in ${menu.length} Gruppen: ${menu.map((g) => g.title).join(' / ')}` });
  const own = exampleMenu([{ id: 'a', model: {} }, { id: 'b', group: 'x', groupTitle: 'X', groupTitleEn: 'X en', model: {} }, { id: 'c', hidden: true, model: {} }]);
  checks.push({ ok: own.length === 2 && own[0].items.length === 1 && own[1].title === 'X', text: 'Beispiele ohne Gruppe unter „Weitere“, hidden fehlt' });
  checks.push({ ok: htmlBarName("D1'") === 'D′<sub>1</sub>' && htmlBarName('U12') === 'U<sub>12</sub>' && htmlBarName('32') === '32' && htmlBarName('<b>') === '&lt;b&gt;', text: 'Stabnamen in Tabellen mit Index, Strich am Buchstaben (D′₁)' });
  checks.push({ ok: JSON.stringify(barGroup("O1'")) === JSON.stringify({ group: 'O', index: 1, prime: 1 }) && barGroup('D_2').group === 'D' && barGroup('S3') === null && barGroup('32') === null, text: 'Stabgruppen O/U/D/V mit Index und Strich' });
  const m = emptyModel();
  ['V1', 'D2', 'U1', "O1'", 'O1', '32', 'D1', 'O2'].forEach((name, i) => m.bars.push({ id: i, a: 0, b: 1, name }));
  checks.push({ ok: sortedBars(m).map((e) => e.bar.name).join(' ') === "O1 O1' O2 U1 D1 D2 V1 32", text: 'Tabelle sortiert nach O, U, D, V, Rest (O1 vor O1′)' });
  return { title: 'Oberfläche: Beispiele und Reihenfolge', checks };
}

function editorGroup() {
  const checks = [];
  const model = example('trapez');
  const opts = { model, step: 0.5, tol: 0.1 };
  const p = snapPoint(1.27, 0.84, opts);
  checks.push({ ok: p.x === 1.5 && p.z === 1 && p.node === null, text: 'Einrasten am Raster 0.5 m' });
  const q = snapPoint(2.06, 2.47, opts);
  checks.push({ ok: q.node === 0 && q.x === 2 && q.z === 2.5, text: 'Einrasten an einem Knoten (Fangweite)' });
  const g = snapPoint(6.04, 1.2, opts);
  checks.push({ ok: g.x === 6 && g.guide && g.guide.x === 6, text: 'Flucht eines Knotens mit Hilfslinie' });
  const free = snapPoint(1.2734, 0.8412, { ...opts, free: true });
  checks.push({ ok: free.x === 1.273 && free.z === 0.841, text: 'Alt: frei, auf mm gerundet' });
  const locked = snapPoint(3.3, 1.9, { ...opts, lock: 'z', origin: { x: 0, z: 0 } });
  checks.push({ ok: locked.z === 0 && locked.x === 3.5, text: 'Umschalt: nur waagrecht' });
  checks.push({ ok: axisLock(3, 1) === 'z' && axisLock(1, -3) === 'x', text: 'Achse sperren nach der grösseren Bewegung' });
  checks.push({ ok: snapToGrid(0.1 + 0.2, 0.1) === 0.3 && snapToGrid(-0.26, 0.25) === -0.25, text: 'Raster ohne Rundungsfehler' });

  const m = emptyModel();
  const n0 = addNode(m, 0, 0);
  const n1 = addNode(m, 4, 0);
  const again = addNode(m, 0, 0);
  checks.push({ ok: n0.created && n1.created && !again.created && again.id === n0.id && m.nodes.length === 2, text: 'Knoten setzen: kein doppelter Knoten an derselben Stelle' });
  const b0 = addBar(m, n0.id, n1.id);
  const twin = addBar(m, n1.id, n0.id);
  const self = addBar(m, n0.id, n0.id);
  checks.push({ ok: b0.error === null && twin.error === 'double' && twin.id === b0.id && self.error === 'same' && m.bars.length === 1, text: 'Stab ziehen: kein doppelter Stab, kein Stab auf sich selbst' });
  const n2 = addNode(m, 2, 2);
  addBar(m, n1.id, n2.id);
  addBar(m, n2.id, n0.id);
  const s1 = toggleSupport(m, n0.id);
  const s2 = toggleSupport(m, n1.id);
  checks.push({ ok: s1.action === 'added' && m.supports[0].kind === 'fest' && s2.action === 'added' && m.supports[1].kind === 'los', text: 'Lager setzen: zuerst Festlager, dann Loslager' });
  toggleSupport(m, n1.id);
  checks.push({ ok: m.supports[1].kind === 'fest', text: 'Lager nochmals anklicken: Fest ↔ Los' });
  toggleSupport(m, n1.id);
  toggleSupport(m, n1.id, { rotate: true });
  checks.push({ ok: m.supports[1].side === 'rechts' && m.supports[1].kind === 'los', text: 'Alt+Klick dreht die Seite (unten → rechts)' });
  toggleSupport(m, n1.id, { rotate: true });
  toggleSupport(m, n1.id, { rotate: true });
  toggleSupport(m, n1.id, { rotate: true });
  const l0 = addLoadAt(m, n2.id, 10, 270);
  const solved = solveTruss(m);
  checks.push({ ok: solved.ok && near(solved.reactions[0].rz, 5) && near(solved.reactions[1].rz, 5), text: 'gezeichnetes Dreieck rechnet: A_z = B_z = 5 kN' });
  const removed = deleteRefs(clone(m), [`P:${n2.id}`]);
  checks.push({ ok: removed.nodes === 1 && removed.bars === 2 && removed.loads === 1 && removed.supports === 0, text: 'Knoten löschen nimmt Stäbe und Lasten mit' });
  const copy = clone(m);
  const r2 = deleteRefs(copy, ['S:0', `L:${l0.id}`, `A:${b0.id}`]);
  checks.push({ ok: r2.supports === 1 && r2.loads === 1 && r2.bars === 1 && copy.supports[0].node === n1.id, text: 'Auswahl löschen: Lager, Last, Stab' });
  checks.push({ ok: JSON.stringify(nodesOfRefs(m, [`A:${b0.id}`, `P:${n2.id}`])) === JSON.stringify([n0.id, n1.id, n2.id]), text: 'Verschieben: Knoten der Auswahl (auch Stabenden)' });
  const moved = clone(m);
  moveNodes(moved, [n2.id], 0.1, -0.2);
  checks.push({ ok: moved.nodes[2].x === 2.1 && moved.nodes[2].z === 1.8, text: 'Pfeiltasten: um einen Rasterschritt verschieben' });
  const clash = clone(m);
  moveNodes(clash, [n2.id], 2, -2);
  checks.push({ ok: JSON.stringify(overlappingNode(clash, [n2.id])) === JSON.stringify([n2.id, n1.id]), text: 'Knoten auf Knoten gezogen wird erkannt (zurücksetzen)' });
  const rect = refsInRect(m, -0.5, -0.5, 4.5, 0.5);
  checks.push({ ok: JSON.stringify(rect) === JSON.stringify([`P:${n0.id}`, `P:${n1.id}`, `A:${b0.id}`]), text: 'Rahmenauswahl: Knoten und Stäbe ganz im Rahmen' });

  // Schnittlinie durch das Trapezfachwerk: senkrecht bei x = 5 schneidet Untergurt 2–4, Obergurt 3–0 und Diagonale 2–3
  const trapez = example('trapez');
  const crossing = barsCrossingSegment(trapez, [5, -1], [5, 3]);
  checks.push({ ok: JSON.stringify(crossing.sort((a, b) => a - b)) === JSON.stringify([2, 6, 8]), text: 'Schnittlinie bei x = 5: genau drei Stäbe (Untergurt, Obergurt, Diagonale)' });
  checks.push({ ok: barsCrossingSegment(trapez, [-1, 5], [13, 5]).length === 0, text: 'Linie über dem Fachwerk schneidet nichts' });

  // Ansicht: Zoom und festgehaltene Abbildung beim Ziehen
  const frame0 = { scale: 50, toScreen: (x, z) => [20 + 50 * x, 300 - 50 * z], toModel: (px, py) => [(px - 20) / 50, (300 - py) / 50] };
  const base = { x: 0, y: 0, w: 800, h: 400 };
  const zoom = zoomAround(null, base, frame0, 2, 220, 200);
  const vb = zoomViewBox(base, frame0, zoom);
  const anchorFrac = [(220 - vb.x) / vb.w, (200 - vb.y) / vb.h];
  checks.push({ ok: zoom.k === 2 && near(vb.w, 400) && near(anchorFrac[0], 220 / 800) && near(anchorFrac[1], 200 / 400), text: 'Zoom mit dem Mausrad: Punkt unter dem Zeiger bleibt am Platz' });
  checks.push({ ok: zoomAround(null, base, frame0, 1000, 0, 0).k === 16 && zoomAround(null, base, frame0, 0.001, 0, 0).k === 0.5, text: 'Zoom begrenzt (0.5 bis 16)' });
  const frame1 = { scale: 40, toScreen: (x, z) => [60 + 40 * x, 280 - 40 * z], toModel: (px, py) => [(px - 60) / 40, (280 - py) / 40] };
  const lockVb = lockedViewBox(frame0, base, frame1);
  const where = (f, v, x, z) => { const [px, py] = f.toScreen(x, z); return [(px - v.x) / v.w, (py - v.y) / v.h]; };
  const w0 = where(frame0, base, 3.3, 1.7);
  const w1 = where(frame1, lockVb, 3.3, 1.7);
  checks.push({ ok: near(w0[0], w1[0]) && near(w0[1], w1[1]), text: 'Ziehen: neu eingepasste Skizze zeigt die Punkte an derselben Stelle (viewBox festgehalten)' });
  checks.push({ ok: JSON.stringify(parseViewBox('0 -10 800 400')) === JSON.stringify({ x: 0, y: -10, w: 800, h: 400 }) && parseViewBox('0 0 0 1') === null, text: 'viewBox lesen' });
  return { title: 'Oberfläche: Zeichnen in der Skizze', checks };
}

function figureGroup() {
  const checks = [];
  const model = example('trapez');
  const result = solveTruss(model);
  const out = fallbackFigure(model, result, { width: 800, decimals: 2, roman: true, grid: true, gridStep: 0.5 });
  const [px, py] = out.frame.toScreen(6, 2.5);
  const [x, z] = out.frame.toModel(px, py);
  checks.push({ ok: near(x, 6) && near(z, 2.5), text: 'Ersatz-Skizze: Abbildung Modell ↔ Bildschirm hin und zurück' });
  const refs = ['P:0', 'P:6', 'A:0', 'A:10', 'S:0', 'S:1', 'L:0', 'L:4'];
  checks.push({ ok: refs.every((ref) => out.svg.includes(`data-ref="${ref}"`)) && out.svg.includes('data-ends="P:0,P:1"') && out.svg.includes('class="vertex"'), text: 'Ersatz-Skizze: Verweise P:, A: (mit data-ends), S:, L: und Griffe (vertex)' });
  checks.push({ ok: out.svg.includes('class="figure fw-fallback"') && out.svg.includes('class="grid"'), text: 'Ersatz-Skizze: Klasse figure und Raster' });
  const empty = fallbackFigure(emptyModel(), solveTruss(emptyModel()), { width: 600 });
  const [ex, ez] = empty.frame.toModel(...empty.frame.toScreen(1, 1));
  checks.push({ ok: empty.frame.scale > 0 && near(ex, 1) && near(ez, 1), text: 'leeres Fachwerk: Zeichenfläche mit Abbildung (Knoten setzen möglich)' });
  // Restpunkt Prüfrunde 2: Stabkräfte und Lasten ab 1 000 mit Tausendertrennung wie in den Tabellen
  const big = clone(model);
  big.loads.forEach((l) => { l.F *= 100; });
  const bigTexts = [...fallbackFigure(big, solveTruss(big), { width: 800, decimals: 2 }).svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  checks.push({ ok: bigTexts.includes(`D1 −2${THIN}561.25`) && bigTexts.includes(`F1 = 1${THIN}000.00`) && bigTexts.includes('D3 −640.31') && !bigTexts.some((t) => /\d{4}/.test(t)), text: 'Ersatz-Skizze mit hundertfachen Lasten: „D1 −2 561.25“, „F1 = 1 000.00“ getrennt' });
  return { title: 'Oberfläche: Ersatz-Skizze', checks };
}

function selfCheckGroup() {
  const checks = [];
  checks.push({ ok: judgeValue(20, 20, 2).state === 'good' && judgeValue(20.004, 20, 2).state === 'good', text: 'judgeValue: stimmt' });
  checks.push({ ok: judgeValue(20.3, 20, 2).state === 'near', text: 'judgeValue: fast (Rundung)' });
  checks.push({ ok: judgeValue(-25.61, 25.61, 2).state === 'flip', text: 'judgeValue: Zug und Druck vertauscht' });
  checks.push({ ok: judgeValue(30, 20, 2).state === 'off' && judgeValue(-0.5, 0.004, 2).state === 'off', text: 'judgeValue: daneben' });
  const model = example('trapez');
  const result = solveTruss(model);
  const targets = selfCheckTargets(model, result);
  const supportKeys = targets.filter((t) => t.group === 'support').map((t) => t.label).join(',');
  checks.push({ ok: targets.length === 3 + 11 && supportKeys === 'A<sub>x</sub>,A<sub>z</sub>,B<sub>z</sub>', text: 'Felder: A_x, A_z, B_z und 11 Stabkräfte' });
  const order = sortedBars(model).map((e) => e.bar.id);
  const ordered = selfCheckTargets(model, result, { barOrder: order }).filter((t) => t.group === 'bar');
  checks.push({ ok: ordered.map((t) => t.key).join(',') === order.map((id) => `N${id}`).join(',') && ordered[0].label === 'O<sub>1</sub>' && ordered.some((t) => t.label === 'O′<sub>1</sub>'), text: 'Felder mit Stabnamen („O₁ =“, Strich am Buchstaben) in der Reihenfolge der Tabelle (O, U, D, V)' });
  const values = {};
  for (const t of targets) values[t.key] = String(Math.round(t.value * 100) / 100);
  values.N0 = '25.61'; // Druck als Zug eingetragen
  values.N1 = 'abc';
  const evaluated = evaluateEntries(targets, values, { decimals: 2, checked: true });
  checks.push({ ok: evaluated.filled === 13 && evaluated.right === 12 && evaluated.verdicts.N0.state === 'bad' && evaluated.verdicts.N1.state === 'bad', text: 'Bewertung: 12 von 13 Werten, Vorzeichenfehler und „keine Zahl“ erkannt' });
  checks.push({ ok: /Zug und Druck vertauscht/.test(evaluated.verdicts.N0.text) && summaryText(13, 12) === '12 von 13 Werten stimmen.', text: 'Rückmeldung und Zusammenfassung (Deutsch)' });
  const unchecked = evaluateEntries(targets, values, { decimals: 2, checked: false, shown: true });
  checks.push({ ok: unchecked.filled === 0 && unchecked.verdicts.R0z.solution === '20.00 kN', text: 'vor dem Prüfen keine Bewertung; „Lösung zeigen“ liefert den Wert' });
  checks.push({ ok: selfCheckTargets(model, solveTruss(emptyModel())).length === 0, text: 'ohne Lösung keine Felder' });
  // Phase B: Bewertung aus shared/self-check.js – Einheit im Feld erlaubt, fremde Einheit ungültig mit Grund (FW2-7)
  const unit = { ...values, N0: `${values.N2} kN`, N2: `${values.N2} kN`, N3: '12 m' };
  const withUnit = evaluateEntries(targets, unit, { decimals: 2, checked: true });
  checks.push({ ok: withUnit.verdicts.N2.state === 'good' && withUnit.verdicts.N3.state === 'bad' && withUnit.verdicts.N3.invalid && /Einheit passt nicht: erwartet kN/.test(withUnit.verdicts.N3.text) && withUnit.invalid === 2, text: `Einheit im Feld: „… kN“ gilt, „12 m“ ist ungültig – ${withUnit.verdicts.N3.text}` });
  checks.push({ ok: summaryText(12, 11, 2) === '11 von 12 Werten stimmen. 2 Eingaben sind ungültig – bitte korrigieren.' && summaryText(3, 3, 1) === '3 von 3 Werten stimmen. 1 Eingabe ist ungültig – bitte korrigieren.', text: 'Zusammenfassung: ungültige Eingaben gezählt, Lob nur ohne sie' });
  return { title: 'Oberfläche: Eigene Lösung prüfen', checks };
}

function resultGroup() {
  const checks = [];
  const model = example('trapez');
  const result = solveTruss(model);
  const html = forcesHtml(model, result, { decimals: 2, roman: true });
  checks.push({ ok: (html.match(/<tr data-ref="A:/g) || []).length === 11 && (html.match(/<tr data-ref="S:/g) || []).length === 2, text: 'Stabkräfte-Tabelle: 11 Stäbe, 2 Lager, Zeilen mit data-ref' });
  checks.push({ ok: html.includes('<td class="num fw-c">25.61</td>') && html.includes('<td class="num fw-t">16.00</td>'), text: 'Druck als Betrag in der Spalte „Druck“, Zug in „Zug“' });
  const hidden = forcesHtml(model, null, { decimals: 2 });
  checks.push({ ok: !/fw-c">\d|fw-t">\d|fw-zero/.test(hidden) && hidden.includes('4.00'), text: 'verdeckt (Eigene Lösung prüfen): Tabelle ohne Werte und ohne Zug/Druck-Spalte, Längen bleiben' });
  // FW-20: Platzhalter ohne Lösung gedämpft (fw-none), nicht in der Farbe von Druck/Zug
  const hiddenRows = forcesHtml(model, null, { decimals: 2, layout: 'rows' });
  const dash = (html) => (html.match(/<td class="num fw-none"[^>]*>–<\/td>/g) || []).length;
  checks.push({ ok: !/fw-[ct]"[^>]*>–/.test(hidden + hiddenRows) && dash(hidden) === 2 * 11 + 3 && dash(hiddenRows) === 11 + 3, text: `ohne Lösung: „–“ gedämpft in Spalten-, Zeilen- und Lagertabelle (${dash(hidden)} bzw. ${dash(hiddenRows)} Platzhalter)` });
  checks.push({ ok: html.includes('20.00 <span class="fw-dir">↑</span>'), text: 'Lagerkraft als Betrag mit Pfeil (kein doppeltes Vorzeichen)' });
  // FW2-20: grosse Kräfte mit Tausendertrennung (schmales Leerzeichen, echtes Minus) wie in BeamSmith
  const big = { ...result, N: result.N.map((N) => N * 1000) };
  const bigColumns = forcesHtml(model, big, { decimals: 2 });
  const bigRows = forcesHtml(model, big, { decimals: 2, layout: 'rows' });
  const most = big.N.reduce((m, N) => (Math.abs(N) > Math.abs(m) ? N : m), 0);
  const bigText = grouped(Math.abs(most), 2);
  checks.push({ ok: bigText.includes('\u202f') && bigColumns.includes(`>${bigText}</td>`) && bigRows.includes(`>${grouped(most, 2)}</td>`) && !/\d{4}\.\d\d/.test(bigColumns + bigRows),
    text: `Stabkräfte ab 1 000 mit Tausendertrennung: „${bigText}“, in der Zeilenform „${grouped(most, 2)}“` });
  checks.push({ ok: isZeroShown(0.004, 2) && !isZeroShown(0.006, 2) && isZeroShown(0, 0), text: 'auf 0 gerundete Werte erkannt (Lagerkräfte ohne Pfeil; Nullstab nur bei echter 0, tests-runde.js)' });
  // Nullstab im Beispiel „Fachwerk mit Last nach oben“ oder Turm suchen
  const withZero = EXAMPLES.map((e) => [e, solveTruss(clone(e.model))]).find(([, r]) => r.ok && r.N.some((n) => n === 0));
  if (withZero) {
    const zeroHtml = forcesHtml(clone(withZero[0].model), withZero[1], { decimals: 2 });
    checks.push({ ok: zeroHtml.includes('fw-zero') && zeroHtml.includes('Nullstab'), text: `Nullstab in der Tabelle (${withZero[0].title})` });
  }
  // Labil: Stab entfernen
  const weak = example('trapez');
  weak.bars = weak.bars.filter((b) => b.id !== 8);
  const unstable = solveTruss(weak);
  const texts = resultTexts(weak, unstable, { roman: true });
  checks.push({ ok: unstable.status === 'unstable' && texts.errors.length === 1 && texts.warnings.some((w) => /Bewegliche Knoten: /.test(w)), text: 'labil: Meldung und bewegliche Knoten mit Namen' });
  const extra = example('trapez');
  extra.bars.push({ id: 20, a: 1, b: 3, name: '' });
  const indet = solveTruss(extra);
  const texts2 = resultTexts(extra, indet, { roman: true });
  checks.push({ ok: indet.status === 'indeterminate' && texts2.warnings.some((w) => /S12/.test(w)), text: 'statisch unbestimmt: überzählige Stäbe mit Namen' });
  const rows = forcesHtml(model, result, { decimals: 2, layout: 'rows' });
  checks.push({ ok: rows.includes('fw-rows') && (rows.match(/<td class="num [^"]*" data-ref="A:/g) || []).length === 11 && rows.includes('−25.61'), text: 'Wertetabelle (je Stabgruppe eine Zeile Stäbe, eine Zeile Kräfte): Stabkraft mit Vorzeichen' });
  const colored = forcesHtml(model, result, { colorBy: 'bar' });
  checks.push({ ok: (colored.match(/class="fw-bar-swatch"/g) || []).length === 11, text: 'Farben je Stab: Farbfeld in der Tabelle' });
  const cut = ritterCut(model, result, [6, 8, 2]);
  const ritter = ritterHtml(model, result, cut, { decimals: 2 });
  checks.push({ ok: cut.ok && (ritter.match(/class="sol-step"/g) || []).length === 3 && ritter.includes('\\Sigma M_{(3)}') && ritter.includes('\\Sigma V = 0') && ritter.includes('-24.00') && ritter.includes('28.00') && /Knoten \w+, \w+, \w+ \(/.test(ritter), text: 'Ritterschnitt Trapez (O1, D3, U2): ΣM um Knoten 3, ΣV bei parallelen Gurten, −24 / 28 kN' });
  // Restpunkt Prüfrunde 2: auch der Ersatz-Ritterschnitt trennt ab 1 000 mit „\,“ (wie solution.js)
  const bigModel = clone(model);
  bigModel.loads.forEach((l) => { l.F *= 100; });
  const bigResult = solveTruss(bigModel);
  const bigRitter = ritterHtml(bigModel, bigResult, ritterCut(bigModel, bigResult, [6, 8, 2]), { decimals: 2 });
  checks.push({ ok: bigRitter.includes('O_{1} = \\underline{\\underline{-2\\,400.00\\,\\text{kN}}}') && bigRitter.includes('2\\,000.00\\,\\text{kN}\\cdot 4.00') && !/\d{4}\.\d\d/.test(bigRitter), text: 'Ritterschnitt mit hundertfachen Lasten: Tausendertrennung im TeX (O1 = −2 400.00 kN)' });
  const empty = resultTexts(emptyModel(), solveTruss(emptyModel()));
  checks.push({ ok: !empty.errors.length && empty.hints.length === 1 && empty.status.hint && /Knoten setzen/.test(empty.status.text), text: 'leeres Fachwerk: neutraler Hinweis „Nächster Schritt“, kein roter Fehler' });
  const noSupport = example('trapez');
  noSupport.supports = [];
  const ns = resultTexts(noSupport, solveTruss(noSupport));
  checks.push({ ok: !ns.errors.length && ns.hints.length === 1 && /Lager setzen/.test(ns.status.text), text: 'ohne Lager: Hinweis statt Fehler' });
  const tri = { v: 1, title: '', nodes: [{ id: 0, x: 0, z: 0, name: '' }, { id: 1, x: 4, z: 0, name: '' }, { id: 2, x: 2, z: 2, name: '' }], bars: [{ id: 0, a: 0, b: 1, name: '' }, { id: 1, a: 1, b: 2, name: '' }, { id: 2, a: 2, b: 0, name: '' }], supports: [{ node: 0, kind: 'fest', side: 'unten' }, { node: 1, kind: 'los', side: 'rechts' }], loads: [{ id: 0, node: 2, F: 10, angle: 270, name: '' }] };
  const wall = resultTexts(tri, solveTruss(tri));
  // TX-19: Ursache und Abhilfe in einem Kasten, kein zweiter Hinweis mit fast demselben Text
  const wallBoxes = [...wall.errors, ...wall.warnings].map((w) => (typeof w === 'string' ? w : w.text || '')).filter((w) => /halten das Fachwerk nicht|Lagerung hält es nicht/.test(w));
  checks.push({ ok: wallBoxes.length === 1 && /Wirkungslinien der Lagerkräfte/.test(wallBoxes[0]) && /Lager versetzen/.test(wallBoxes[0]), text: `labil nur durch die Lagerung (Loslager-Linie durchs Festlager): ein Kasten mit Ursache und Abhilfe – ${wallBoxes.length}` });
  checks.push({ ok: countsText(tri) === '3 Knoten · 3 Stäbe · 2 Lager · 1 Last' && plural(1, 'Stab', 'Stäbe') === '1 Stab' && countsText(emptyModel()) === '', text: 'Einzahl und Mehrzahl („1 Last“, „3 Stäbe“)' });
  // Schnitt durch 2 Stäbe (Kurs „Schnitt 1–1“ am Trapez: D1 und U1)
  const idOf = (name) => model.bars.find((b) => b.name === name).id;
  const two = [idOf('D1'), idOf('U1')];
  const cut2 = ritterCut(model, result, two);
  const html2 = ritterHtml(model, result, cut2, { decimals: 2 });
  const value = (id) => cut2.values.find((v) => v.bar === id).value;
  checks.push({ ok: cutReady(two) && cut2.ok && near(value(idOf('U1')), 16, 1e-6) && near(value(idOf('D1')), -25.6124969497, 1e-6) && (html2.match(/class="sol-step"/g) || []).length === 2 && html2.includes('16.00') && html2.includes('-25.61'), text: 'Ritterschnitt durch 2 Stäbe (D1, U1): U1 = 16, D1 = −25.61 kN' });
  const linked2 = decodeLink(encodeLink(model, { cut: two }));
  checks.push({ ok: JSON.stringify(linked2.cut) === JSON.stringify(two) && !cutReady([1]) && !cutReady([1, 2, 3, 4]), text: 'Link #m= behält einen Schnitt mit 2 Stäben' });
  const sugg = [{ bars: [5, 9] }, { bars: [1, 2, 3] }];
  const n1 = cutNumber([9, 5], sugg);
  const n2 = cutNumber([3, 2, 1], sugg);
  const n3 = cutNumber([4, 6], sugg, { bars: [], number: 0 }, 0);
  const n4 = cutNumber([7, 8, 9], sugg, { bars: [4, 6], number: n3.number }, n3.count);
  checks.push({ ok: n1.number === 1 && n2.number === 2 && n3.number === 3 && n4.number === 4 && cutNumber([1], sugg).number === 0, text: 'Schnittnummer: Reihenfolge der Vorschläge (1–1, 2–2), eigene Schnitte zählen weiter' });
  const ok = resultTexts(model, result);
  checks.push({ ok: ok.status.ok && /s \+ r = 11 \+ 3 = 14 = 2·k = 14/.test(ok.status.text), text: 'bestimmt: s + r = 2·k im Ergebniskopf' });
  const dup = example('trapez');
  dup.bars.push({ id: 30, a: 1, b: 0, name: '' });
  dup.nodes.push({ id: 40, x: 12, z: 0, name: '' });
  const issues = issueEntries(dup, { roman: true });
  checks.push({ ok: issues.some((i) => i.card === 'bar' && i.ref === 'A:30' && /S1/.test(i.text)) && issues.some((i) => i.card === 'node' && i.ref === 'P:40' && i.level === 'error'), text: 'Eingabefehler je Karte: doppelter Stab (mit Name), Knoten auf Knoten' });
  return { title: 'Oberfläche: Ergebnisse und Meldungen', checks };
}

// ganze englische Ausgabe ohne deutsche Wörter
function englishGroup() {
  const checks = [];
  setLanguage('en', { store: false });
  try {
    const outputs = [];
    outputs.push(['Texte', Object.values(UI_TEXTS).map(([, en]) => en).join(' · ')]);
    for (const e of EXAMPLES) {
      const model = clone(e.model);
      const result = solveTruss(model);
      outputs.push([`${e.title} (Tabelle)`, plainText(forcesHtml(model, result, { decimals: 2 }))]);
      const t = resultTexts(model, result);
      outputs.push([`${e.title} (Meldungen)`, [t.status.text, ...t.errors, ...t.warnings].join(' ')]);
      const targets = selfCheckTargets(model, result);
      const values = Object.fromEntries(targets.map((x, i) => [x.key, String(i % 3 ? x.value : -x.value + 7)]));
      const ev = evaluateEntries(targets, values, { checked: true, shown: true });
      outputs.push([`${e.title} (Prüfen)`, Object.values(ev.verdicts).map((v) => v.text).join(' ') + summaryText(ev.filled, ev.right)]);
      outputs.push([`${e.title} (Skizze)`, plainText(fallbackFigure(model, result, { width: 700 }).svg)]);
    }
    const weak = example('trapez');
    weak.bars = weak.bars.filter((b) => b.id !== 8);
    const w = resultTexts(weak, solveTruss(weak));
    outputs.push(['labil', [w.status.text, ...w.errors, ...w.warnings].join(' ')]);
    const extra = example('trapez');
    extra.bars.push({ id: 20, a: 1, b: 3, name: '' });
    const x = resultTexts(extra, solveTruss(extra));
    outputs.push(['unbestimmt', [...x.errors, ...x.warnings].join(' ')]);
    const dup = example('trapez');
    dup.bars.push({ id: 30, a: 1, b: 0, name: '' });
    dup.nodes.push({ id: 40, x: 12, z: 0, name: '' }, { id: 41, x: 30, z: 0, name: '' });
    dup.loads.push({ id: 9, node: 0, F: 0, angle: 270, name: '' });
    outputs.push(['Eingabefehler', issueEntries(dup).map((i) => i.text).join(' ')]);
    outputs.push(['Zeit', [agoText(Date.now()), agoText(Date.now() - 5 * 60000), agoText(Date.now() - 3 * 3600000), agoText(Date.now() - 86400000), agoText(Date.now() - 5 * 86400000)].join(' ')]);
    outputs.push(['leer', plainText(forcesHtml(emptyModel(), solveTruss(emptyModel())))]);
    const trapez = example('trapez');
    const solved = solveTruss(trapez);
    outputs.push(['Wertetabelle', plainText(forcesHtml(trapez, solved, { layout: 'rows' }))]);
    outputs.push(['Ritterschnitt', plainText(ritterHtml(trapez, solved, ritterCut(trapez, solved, [6, 8, 2])))]);
    outputs.push(['Menü', exampleMenu(EXAMPLES).map((g) => g.title).join(' ')]);
    const found = outputs.map(([id, text]) => [id, germanIn(text)]).filter(([, words]) => words.length);
    checks.push({ ok: lang() === 'en' && !found.length, text: `Englische Ausgabe (${outputs.length} Teile: Texte, Tabellen, Meldungen, Prüfen, Skizze) ohne deutsche Wörter${found.length ? ` – ${found.slice(0, 8).map(([id, words]) => `${id}: ${words.join(', ')}`).join('; ')}` : ''}` });
    const model = example('trapez');
    const en = forcesHtml(model, solveTruss(model));
    checks.push({ ok: en.includes('Compression [kN]') && en.includes('Tension [kN]'), text: 'Tabelle auf Englisch: Bar | Compression | Tension' });
  } finally {
    setLanguage('de', { store: false });
  }
  checks.push({ ok: lang() === 'de' && agoText(Date.now() - 5 * 60000) === 'vor 5 min', text: 'zurück auf Deutsch' });
  return { title: 'Oberfläche: englische Ausgabe', checks };
}

// Breitbild: Anteil der Skizze zwischen 25 und 75 %, Griff, Pfeiltasten, Spalten fürs CSS, stehenbleibende Skizze
function wideGroup() {
  const checks = [];
  // FW-16: kleine Ansicht beim Hebelarm höchstens 440 px × 35 %, in der Ecke, die den ganzen Schritt frei lässt
  const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
  const step = rect(575, 479, 1365, 657);
  const tipRect = rect(790, 524, 1210, 574);
  const c1 = choosePeekCorner({ width: 440, height: 378, viewW: 1400, viewH: 1000, top: 110, keep: [step, tipRect] });
  const c2 = choosePeekCorner({ width: 440, height: 378, viewW: 1400, viewH: 1000, top: 110, keep: [rect(20, 600, 480, 980)] });
  const c3 = choosePeekCorner({ width: 440, height: 378, viewW: 1400, viewH: 1000, top: 110, keep: [rect(0, 120, 1400, 990)] });
  checks.push({ ok: PEEK_MAX_W === 440 && PEEK_MAX_H === 0.35 && c1.cover === 0 && c1.x === 14 && c2.cover === 0 && c2.x === 1400 - 14 - 440 && c2.y === 120 && c3.cover > 0, text: `Hebelarm-Vorschau: Ecke ohne Überdeckung des Schritts, am weitesten entfernt (${c1.x}/${c1.y}, ${c2.x}/${c2.y}); sonst die mit der kleinsten Überdeckung` });
  checks.push({ ok: WIDE_KEY === 'fachwerker-wide' && SPLIT_KEY === 'fachwerker-wide-split', text: 'Breitbild: Speicher fachwerker-wide und fachwerker-wide-split (wie im Skript im <head>)' });
  checks.push({ ok: SPLIT_MIN === 0.25 && SPLIT_MAX === 0.75 && SPLIT_DEFAULT === 0.5 && SPLIT_STEP === 0.03, text: 'Breitbild: Anteil 25–75 %, Standard 50 %, Schritt 3 %' });
  const clamped = [[0.4, 0.4], ['0.6', 0.6], [0.1, 0.25], [0.9, 0.75], ['0.750', 0.75], [1.5, 0.75], [0, null], [-0.3, null], ['', null], [null, null], [undefined, null], ['abc', null], [NaN, null], [Infinity, null]];
  const badClamp = clamped.filter(([value, want]) => clampSplit(value) !== want);
  checks.push({ ok: !badClamp.length, text: `Breitbild: gespeicherter Anteil begrenzt, leer oder ungültig = Standard${badClamp.length ? ` – falsch: ${badClamp.map(([v]) => String(v)).join(', ')}` : ''}` });
  // Fläche 1000 px: Griffspalte 20 px mit je 6 px Abstand (wie Eisenlister: Breite − 20 − 12, Versatz 16), für die
  // beiden Spalten bleiben 968 px
  checks.push({ ok: near(splitAt(500, 1000), 0.5) && near(splitAt(16 + 0.4 * 968, 1000), 0.4) && near(splitAt(16 + 0.6 * 968, 1000), 0.6) && splitAt(0, 1000) === 0.25 && splitAt(990, 1000) === 0.75 && splitAt(-50, 1000) === 0.25, text: 'Breitbild: Griff ziehen – Anteil aus der Zeigerlage, am Rand begrenzt' });
  checks.push({ ok: splitAt(10, 20) === SPLIT_DEFAULT && splitAt(10, 0) === SPLIT_DEFAULT, text: 'Breitbild: ohne Platz (Fläche schmaler als der Griff) gilt der Standard' });
  checks.push({ ok: stepSplit(0.5, 1) === 0.53 && stepSplit(0.5, -1) === 0.47 && stepSplit(null, 1) === 0.53 && stepSplit('', -1) === 0.47, text: 'Breitbild: Pfeiltasten → ← um 3 %, ohne Wert vom Standard aus' });
  checks.push({ ok: stepSplit(0.74, 1) === 0.75 && stepSplit(0.75, 1) === 0.75 && stepSplit(0.26, -1) === 0.25 && stepSplit(0.25, -1) === 0.25, text: 'Breitbild: Pfeiltasten bleiben zwischen 25 und 75 %' });
  let r = SPLIT_DEFAULT;
  for (let i = 0; i < 20; i++) r = stepSplit(r, 1);
  for (let i = 0; i < 7; i++) r = stepSplit(r, -1);
  checks.push({ ok: r === 0.54, text: `Breitbild: 20 × → und 7 × ← ohne Rundungsfehler (${r})` });
  const cols = splitColumns(0.4);
  checks.push({ ok: !!cols && cols.sketch === '40.0fr' && cols.result === '60.0fr' && splitColumns(null) === null && splitColumns('x') === null && splitColumns(0.9).sketch === '75.0fr', text: 'Breitbild: Spalten fürs CSS (40.0fr | 60.0fr), Standard ohne Angabe' });
  checks.push({ ok: stickyTop(900, 600, 62) === 74 && stickyTop(900, 814, 62) === 74, text: 'Breitbild: Skizze passt – bleibt unter der Kopfzeile stehen' });
  checks.push({ ok: stickyTop(700, 800, 62) === -112 && stickyTop(700, 640, 62) === 48, text: 'Breitbild: Skizze höher als der Platz – ihr unterer Rand bleibt sichtbar' });
  checks.push({ ok: ['wide', 'wideTip', 'wideTipOff', 'wideOn', 'wideOff', 'wideSplit', 'wideSplitTip', 'wideSplitReset'].every((key) => Array.isArray(UI_TEXTS[key]) && UI_TEXTS[key][0] && UI_TEXTS[key][1]), text: 'Breitbild: Knopf, Griff und Meldungen zweisprachig' });
  return { title: 'Oberfläche: Breitbild', checks };
}

// Gemeinsame Module (web/shared/, Byte für Byte von StatiCulator Web) übersetzen mit shared/i18n.js. Fachwerker ruft
// dort nie useLang/initI18n auf: Die Sprache bleibt Deutsch, t() und tr geben den Text unverändert zurück, und
// Fachwerker übersetzt selbst (L(), localizeSteps, localizeSharedControls). Sonst würden Titel doppelt übersetzt.
function sharedGroup() {
  const checks = [];
  // Prüfrunde 2, Phase B: Fachwerker steuert shared/i18n.js über js/shared-lang.js (useLang mit shared/i18n-en.js)
  setLanguage('en', { store: false });
  const english = { lang: sharedLang(), t: sharedT('Rechnung auf- oder zuklappen'), tr: sharedTr`Schriftgrösse ${120} %, zurück auf 100 %`, step: step(2, 'Equilibrium at node A', 'hint') };
  setLanguage('de', { store: false });
  const german = { lang: sharedLang(), t: sharedT('Rechnung auf- oder zuklappen'), tr: sharedTr`Schriftgrösse ${120} %, zurück auf 100 %` };
  checks.push({ ok: english.lang === 'en' && german.lang === 'de', text: 'Gemeinsame Module: Sprache von shared/i18n.js folgt Fachwerker (en, dann wieder de)' });
  checks.push({ ok: english.t === 'Expand or collapse the calculation' && english.tr === 'Font size 120 %, reset to 100 %', text: `Gemeinsame Module: t() und tr übersetzen auf Englisch mit shared/i18n-en.js – ${english.t} / ${english.tr}` });
  checks.push({ ok: german.t === 'Rechnung auf- oder zuklappen' && german.tr === 'Schriftgrösse 120 %, zurück auf 100 %', text: 'Gemeinsame Module: auf Deutsch geben t() und tr den Text unverändert zurück' });
  checks.push({ ok: english.step.includes('Equilibrium at node A') && english.step.includes('<span class="sol-hint">hint</span>'), text: 'Gemeinsame Module: step() lässt die Titel von Fachwerker, wie sie sind' });
  // gemeinsamer Schlüssel aller Apps; der alte fachwerker-web-language gilt einmal, solange der gemeinsame fehlt
  const stored = { 'fachwerker-web-language': 'en' };
  const legacy = pickLang({ get: (key) => stored[key] || null, browser: 'de' });
  const both = pickLang({ get: (key) => ({ ...stored, [LANG_KEY]: 'de' })[key] || null, browser: 'en' });
  const asked = pickLang({ asked: 'en', get: () => 'de', browser: 'de' });
  checks.push({ ok: LANGUAGE_KEY === 'baustatik-web-lang' && LANG_KEY === LANGUAGE_KEY, text: 'Sprache: gespeichert unter baustatik-web-lang wie in allen Apps' });
  checks.push({ ok: legacy.code === 'en' && legacy.from === 'legacy' && both.code === 'de' && both.from === 'stored' && asked.code === 'en' && asked.from === 'url', text: 'Sprache: ?lang= vor dem Speicher, alter Schlüssel fachwerker-web-language nur ohne gemeinsamen' });
  return { title: 'Oberfläche: gemeinsame Module', checks };
}

// Grosse Fachwerke (Prüfrunde 05.12., FW-3): Lösungsweg verzögert, Ritter-Vorschläge je Geometrie gemerkt
function largeGroup() {
  const checks = [];
  checks.push({ ok: solutionDelay(0) === 0 && solutionDelay(12) === 0 && solutionDelay(40) === 0, text: 'Grosse Fachwerke: schnell gebauter Lösungsweg (bis 40 ms) folgt jeder Eingabe sofort' });
  checks.push({ ok: SOLUTION_DELAY === 250 && solutionDelay(41) === 250 && solutionDelay(3000) === 250, text: 'Grosse Fachwerke: langsamer Lösungsweg erst 250 ms nach der letzten Eingabe' });
  checks.push({ ok: solutionDelay(3000, true) === 0 && solutionDelay(NaN) === 0, text: 'Grosse Fachwerke: im Druck immer sofort (der Ausdruck zeigt den aktuellen Lösungsweg)' });
  const m = example('trapez');
  const key = geometryKey(m);
  const loads = clone(m);
  loads.loads[0].F = 99;
  loads.supports[0].kind = 'los';
  loads.nodes[0].name = 'Q';
  const moved = clone(m);
  moved.nodes[1].x += 0.5;
  const rewired = clone(m);
  rewired.bars[0].b = rewired.bars[1].b;
  checks.push({ ok: geometryKey(loads) === key && geometryKey(moved) !== key && geometryKey(rewired) !== key, text: 'Grosse Fachwerke: Ritter-Vorschläge nur nach Knoten und Stäben neu (eine Last zu ändern rechnet sie nicht neu)' });
  return { title: 'Oberfläche: grosse Fachwerke', checks };
}

// Grenzen der Eingabe (FW-2): Werte über LIMITS nicht annehmen, sonst fielen sie beim Neuladen weg
function limitGroup() {
  const checks = [];
  checks.push({ ok: rangeCode('x', 100000) === null && rangeCode('z', -100000) === null && rangeCode('x', 200000) === 'nodeRange' && rangeCode('z', -1e6) === 'nodeRange', text: 'Grenzen: Koordinaten bis ±100 000 m, darüber Meldung nodeRange' });
  checks.push({ ok: rangeCode('F', 1e9) === null && rangeCode('F', 2e9) === 'loadRange' && rangeCode('F', -2e9) === 'loadRange' && rangeCode('F', Infinity) === 'loadRange' && rangeCode('F', NaN) === null && rangeCode('name', 1e12) === null, text: 'Grenzen: Lasten bis 10⁹ kN (auch 1e999), NaN bleibt „keine Zahl“' });
  const m = example('trapez');
  m.nodes[1].x = 2e5;
  m.loads[0].F = 3e9;
  const codes = inputIssues(m).map((i) => `${i.code}:${i.id}${i.params && i.params.field ? `:${i.params.field}` : ''}`);
  checks.push({ ok: codes.includes(`nodeRange:${m.nodes[1].id}:x`) && codes.includes(`loadRange:${m.loads[0].id}`), text: `Grenzen: inputIssues meldet zu grosse Werte (Speichern warnt, keine Rechnung) – ${codes.join(', ')}` });
  const result = solveTruss(m);
  checks.push({ ok: !result.ok, text: 'Grenzen: Fachwerk mit zu grossen Werten wird nicht gerechnet' });
  const entries = issueEntries(m, { roman: false });
  const node = entries.find((e) => e.ref === `P:${m.nodes[1].id}` && e.level === 'error');
  const load = entries.find((e) => e.ref === `L:${m.loads[0].id}` && e.level === 'error');
  checks.push({ ok: !!node && node.field === 'x' && node.text.includes('höchstens 100 000 m') && !!load && load.field === 'F' && load.text.includes('10⁹ kN'), text: `Grenzen: Meldung am Feld – ${node && node.text} / ${load && load.text}` });
  setLanguage('en', { store: false });
  const en = [messageText({ code: 'nodeRange' }), messageText({ code: 'loadRange' })];
  setLanguage('de', { store: false });
  checks.push({ ok: en[0] === 'Value too large (at most 100 000 m)' && en[1] === 'Value too large (at most 10⁹ kN)', text: `Grenzen: Meldungen auf Englisch (${en.join(' / ')})` });
  const edge = example('trapez');
  edge.nodes[1].x = LIMITS.coord;
  edge.loads[0].F = LIMITS.force;
  const back = sanitizeModel(JSON.parse(JSON.stringify(edge)));
  checks.push({ ok: !inputIssues(edge).some((i) => /Range/.test(i.code)) && back.nodes.length === edge.nodes.length && back.loads.length === edge.loads.length, text: 'Grenzen: Werte genau an der Grenze bleiben auch nach dem Neuladen erhalten' });
  // Prüfrunde 05.12. (FW-14): Lasten unter der Anzeigegenauigkeit → Hinweis statt lauter „Nullstäbe“ ohne Erklärung
  const tiny = example('la1-a5');
  tiny.loads.forEach((l) => { l.F = 0.004; });
  const rTiny = solveTruss(tiny);
  const hint = (d) => resultTexts(tiny, rTiny, { roman: false, decimals: d }).hints.join(' ');
  const de2 = hint(2);
  const de3 = hint(3);
  setLanguage('en', { store: false });
  const en2 = hint(2);
  setLanguage('de', { store: false });
  checks.push({ ok: rTiny.ok && de2.includes('kleiner als 0.01 kN') && de2.includes('mehr Dezimalstellen') && !de3.includes('kleiner als') && en2.includes('smaller than 0.01 kN') && en2.includes('more decimals'), text: `Lasten 0.004 kN: Hinweis bei 2 Dezimalen, keiner bei 3 – „${de2}“` });
  const unloaded = example('la1-a5');
  unloaded.loads = [];
  checks.push({ ok: !resultTexts(unloaded, solveTruss(unloaded), { decimals: 2 }).hints.some((h) => h.includes('kleiner als')), text: 'ohne Lasten: kein Hinweis „Lasten kleiner als …“' });
  return { title: 'Oberfläche: Grenzen der Eingabe', checks };
}

// Prüfrunde 2 (05.12.2026): Tastenkürzel nur in der Skizze, zwei Tabs, Texte
function roundTwoGroup() {
  const checks = [];
  // FW2-1: Entf und Pfeile nur mit Fokus in der Skizze oder in einer Eingabezeile; Rücktaste nie
  const inSketch = { scope: true, field: '', selection: 2 };
  checks.push({ ok: editKey('Delete', inSketch) === 'delete' && editKey('ArrowUp', inSketch) === 'nudge' && editKey('ArrowLeft', inSketch) === 'nudge', text: 'FW2-1: Fokus in der Skizze – Entf löscht, Pfeile verschieben' });
  checks.push({ ok: editKey('Backspace', inSketch) === null, text: 'FW2-1: Rücktaste löscht nie' });
  checks.push({ ok: editKey('Delete', { scope: false, selection: 2 }) === null && editKey('ArrowDown', { scope: false, selection: 2 }) === null, text: 'FW2-1: Fokus ausserhalb (z. B. nach Klick in die Stabkräfte, beim Lesen des Lösungswegs) – Tasten ändern nichts' });
  checks.push({ ok: editKey('Delete', { scope: true, selection: 0 }) === null && editKey('ArrowUp', { ...inSketch, busy: true }) === null && editKey('ArrowUp', { ...inSketch, field: 'own' }) === null && editKey('Delete', { ...inSketch, field: 'other' }) === null, text: 'FW2-1: ohne Auswahl, beim Zeichnen und in Auswahllisten nichts' });
  checks.push({ ok: EDIT_SCOPE === '#figure, .inputs tr[data-ref]', text: 'FW2-1: Bereich der Tasten: Skizze und Zeilen der Eingabetabellen' });
  checks.push({ ok: nudgeText(['2', '4'], 0, -0.5) === 'Knoten 2, 4 um 0.50 m nach unten verschoben – ↶ holt sie zurück.' && nudgeText(['B'], 0.1, 0) === 'Knoten B um 0.10 m nach rechts verschoben – ↶ holt ihn zurück.', text: 'FW2-1: Meldung, wenn die Skizze beim Verschieben nicht zu sehen ist' });
  // FW2-2: je anderem Tab nur der jüngste Stand unter „Zuletzt“, dasselbe Fachwerk nur einmal
  const e = (key, tab) => ({ key, tab, model: {}, at: 0 });
  const list = recentWith([e('a'), e('b', 't1'), e('c')], e('d', 't1'));
  checks.push({ ok: list.map((x) => x.key).join() === 'd,a,c', text: 'FW2-2: neuer Stand eines anderen Tabs ersetzt dessen älteren unter „Zuletzt“' });
  const same = recentWith([e('a'), e('b')], e('b'));
  const many = recentWith(Array.from({ length: RECENT_MAX }, (_, i) => e(String(i))), e('x'));
  checks.push({ ok: same.map((x) => x.key).join() === 'b,a' && many.length === RECENT_MAX && many[0].key === 'x', text: 'FW2-2: dasselbe Fachwerk nur einmal, höchstens ' + RECENT_MAX + ' Einträge' });
  // FW2-3: Pfeile an kurzen Stäben kleiner, unter rund 35 px keine
  const t60 = triangleSize(60);
  const t200 = triangleSize(200);
  checks.push({ ok: !!t60 && 2 * t60.half <= 0.15 * 60 + 1e-9 && 2 * t60.half >= 6 && t60.at < t200.at && t200.half === 5.5 && triangleSize(30) === null, text: `FW2-3: Zug/Druck-Pfeile höchstens 15 % der Stablänge (60 px: ${(2 * t60.half).toFixed(1)} px), lange Stäbe wie bisher, unter 35 px keine` });
  // FW2-3: Hinweis „siehe Tabelle“ unter der Skizze (HTML), nicht im Bild; gezoomt kommen die Werte zurück
  const tz = example('trapez');
  const named = { labels: { nodes: true, bars: true } };
  const phone = drawFigure(tz, solveTruss(tz), { width: 322, ...named });
  const zoomed = drawFigure(tz, solveTruss(tz), { width: 322, ...named, zoom: 2.744, pan: [-150, -60] });
  checks.push({ ok: /siehe Tabelle/.test(phone.frame.note) && !phone.svg.includes('siehe Tabelle') && !zoomed.frame.note && /= [+−]\d/.test(zoomed.svg.replace(/<[^>]+>/g, '')), text: 'FW2-3: Hinweis „siehe Tabelle“ als Zeile unter der Skizze; am Handy hineingezoomt wieder Stabkräfte an den Stäben' });
  checks.push({ ok: zoomed.svg.includes('fw-panel-bg') && !phone.svg.includes('fw-panel-bg'), text: 'FW2-16: gezoomt Achsenkreuz und Legende mit Grund, ungezoomt ohne' });
  // FW2-3: Zoom-Knöpfe um die Mitte des sichtbaren Fachwerks
  const vis = { x0: 0, y0: 0, x1: 320, y1: 300 };
  const a1 = zoomAnchor(vis, { x0: 20, y0: 100, x1: 240, y1: 160 });
  const a2 = zoomAnchor({ x0: 0, y0: 0, x1: 320, y1: 120 }, { x0: 20, y0: 100, x1: 240, y1: 160 });
  const a3 = zoomAnchor(vis, null);
  checks.push({ ok: a1[0] === 130 && a1[1] === 130 && a2[1] === 110 && a3[0] === 160 && a3[1] === 150, text: 'FW2-3: Zoom-Knöpfe um die Mitte des Fachwerks im sichtbaren Ausschnitt, ohne Knoten um die Mitte des Ausschnitts' });
  // FW2-9: Last ziehen – Richtung wie in der Tabelle
  checks.push({ ok: angleText(285) === '↘ α = 75°' && angleText(270) === '↓' && angleText(135) === '↖ α = 45°' && angleText(0) === '→' && angleText(200) === '↙ α = 20°', text: 'FW2-9: beim Ziehen einer Last „↘ α = 75°“ wie in der Tabelle (statt „α = -75°“)' });
  // Wortlaute wie in den anderen Apps (verteilung.md §2, X-3, X-11, X-16, X-18, X-21, X-23, X-9)
  const de = (key) => UI_TEXTS[key][0];
  checks.push({ ok: de('subtitle') === 'Fachwerke · Lager- und Stabkräfte, Krafteck und Ritterschnitt mit Lösungsweg' && de('newTip') === 'Neu: leeres Fachwerk beginnen – ↶ holt den bisherigen Stand zurück', text: 'X-23/X-3: Untertitel und Tooltip „Neu“ nach dem gemeinsamen Muster' });
  checks.push({ ok: de('wideOn') === 'Breitbild: Eingabe, Skizze und Ergebnisse nebeneinander.' && de('wideOff') === 'Breitbild aus: alles wieder untereinander.' && de('wideTipOff') === 'Breitbild aus: alles wieder untereinander' && de('wideSplitTip') === 'Grenze verschieben – Pfeiltasten; Pos1 oder Doppelklick: zurücksetzen', text: 'X-16: Breitbild-Meldungen und Griff wie in den anderen Apps' });
  checks.push({ ok: savedText('Trapez.json') === 'Als „Trapez.json“ gespeichert.' && de('shareTip') === 'Link mit dem ganzen Fachwerk in die Zwischenablage kopieren' && de('openTip').startsWith('Gespeicherte Datei öffnen'), text: 'X-11: „Als „Name.json“ gespeichert.“, Tooltips nach dem gemeinsamen Muster' });
  checks.push({ ok: de('footerTests') === 'Selbsttest' && de('footerText').includes('Lernhilfe ohne Gewähr') && UI_TEXTS.footerText[1].includes('no warranty'), text: 'X-23: Fusszeile „Lernhilfe ohne Gewähr“, Link „Selbsttest“' });
  checks.push({ ok: de('supportsHelp').includes('Festlager (Gelenklager)') && de('supportsHelp').includes('Loslager (Rollenlager)'), text: 'X-9: Lagerarten beim ersten Vorkommen mit beiden Namen' });
  const help = helpHtml();
  checks.push({ ok: (help.match(/<h4>/g) || []).length === 3 && help.includes('<h4>Maus</h4>') && help.includes('<h4>Tastatur</h4>') && help.includes('<h4>Handy</h4>') && help.includes('<li>Strg+Z / Strg+Y: rückgängig / wiederholen</li>') && help.includes('<li>Esc: Auswahl aufheben</li>') && help.includes('<li>Pfeiltasten: Auswahl verschieben, mit Umschalttaste in grossen Schritten</li>'), text: 'X-21: Bedienhinweise als Liste Maus · Tastatur · Handy mit den gemeinsamen Zeilen' });
  checks.push({ ok: EXPORT_WIDTH === 860, text: 'FW2-6: „Bild speichern“ immer in der festen Breite aller Apps (shared/export-image.js, 860 px; am Handy mit Stabkräften)' });

  // X-4, X-22: Kopf und Gleichgewichts-Schreibweise des Lösungswegs
  const trapez = EXAMPLES.find((x) => x.id === 'trapez');
  const tr = solveTruss(trapez.model);
  const html = renderSolution(trapez.model, tr, planSolution(trapez.model, tr, {}), { decimals: 2 });
  const approx = html.indexOf('sol-round-note');
  const chips = html.indexOf('sol-summary fw-sol-chips');
  checks.push({ ok: approx >= 0 && approx < chips && chips < html.indexOf('fw-sol-method') && html.startsWith(roundingNoteHtml()) && html.includes(APPROX_NOTE) && APPROX_NOTE === '≈: Mit den gezeigten, gerundeten Zahlen geht die Rechnung nicht genau auf.', text: 'X-4: Hinweis zu „≈“ oben im Lösungsweg (dasselbe HTML wie roundingNoteHtml in shared/steps.js), darunter die Lagerkarten und das Verfahren' });
  const mismatch = EXAMPLES.filter((ex) => {
    const r = solveTruss(ex.model);
    if (!r.ok) return false;
    const h = renderSolution(ex.model, r, planSolution(ex.model, r, {}), { decimals: 2 });
    return h.includes('\\approx') !== h.includes('sol-round-note');
  }).map((ex) => ex.id);
  checks.push({ ok: !mismatch.length, text: `X-4: Hinweis zu „≈“ genau dann, wenn im Lösungsweg ein „≈“ steht${mismatch.length ? ` – falsch: ${mismatch.join(', ')}` : ''}` });
  checks.push({ ok: html.includes('<span class="chip-name">A</span><span>Festlager (Gelenklager) · Knoten 1</span><strong><span class="fw-chip-val">A<sub>x</sub> = 0.00&nbsp;kN</span> · <span class="fw-chip-val">A<sub>z</sub> = 20.00&nbsp;kN&nbsp;↑</span></strong>') && html.includes('Loslager (Rollenlager)') && supportChips(trapez.model, { ...tr, ok: false }) === '', text: 'X-22: grüne Lagerkarten mit Lagerart, Knoten und Kräften (0.00 kN ohne Pfeil); ohne Ergebnis keine' });
  checks.push({ ok: html.includes(pivotSwitch(['A', 'B'], 'A')) && html.includes('<div class="pivot-switch" role="group" aria-label="Drehpunkt wählen">Drehpunkt:<button type="button" data-pivot="A" class="on" aria-pressed="true">Lager A</button>'), text: 'X-4: Drehpunkt-Knöpfe im Schritt ΣM = 0 (DP: A) wie in allen Apps (shared/steps.js pivotSwitch)' });
  const htmlB = renderSolution(trapez.model, tr, planSolution(trapez.model, tr, { pivot: 'B' }), { decimals: 2, pivot: 'B' });
  checks.push({ ok: htmlB.includes('ΣM = 0 (DP: B)') && htmlB.includes('data-pivot="B" class="on" aria-pressed="true"'), text: 'X-4: Drehpunkt B gewählt – Schritt ΣM = 0 (DP: B), Knopf „Lager B“ gedrückt' });
  checks.push({ ok: html.includes('↻</span> im Uhrzeigersinn positiv · <span class="rot" data-rot="ccw">↺</span> gegen den Uhrzeigersinn negativ') && !html.includes('dagegen negativ'), text: 'X-4: Drehsinn „↻ im Uhrzeigersinn positiv · ↺ gegen den Uhrzeigersinn negativ“' });
  checks.push({ ok: /\\Sigma M_\{\(B\)\} = [^<]*\d+\.\d+\\,\\text\{kN\} \\cdot \d+\.\d+\\,\\text\{m\}[^<]*\d\\,\\text\{kNm\}/.test(html), text: 'X-4: Kontrolle ΣM mit Einheiten in den Gliedern und im Ergebnis' });
  checks.push({ ok: html.includes('\\underline{\\underline{A_{x} = 0.00\\,\\text{kN}}}'), text: 'X-4: Ergebnis 0 mit Einheit „A_x = 0.00 kN“' });

  // X-5: Eingabefehler als ganzer Satz im Ergebniskopf
  const one = [{ card: 'node', ref: 'P:3', field: 'x', level: 'error', name: '3', message: 'Knoten ohne gültige Koordinaten' }];
  const kept = [{ card: 'load', ref: 'L:1', field: 'F', level: 'error', name: 'F1', message: 'Wert zu gross (höchstens 10⁹ kN)', kept: true }];
  checks.push({ ok: headErrorText(one) === 'Knoten 3: Knoten ohne gültige Koordinaten – das Feld ist rot markiert.'
    && headErrorText(kept) === 'Last F1: Wert zu gross (höchstens 10⁹ kN) – das Feld ist rot markiert. Gerechnet wird mit dem bisherigen Wert.'
    && headErrorText([...one, ...kept]) === 'Knoten 3: Knoten ohne gültige Koordinaten – dazu ein weiterer Eingabefehler, alle rot markiert.' && headErrorText([...one, ...one, ...kept]).includes('– dazu 2 weitere Eingabefehler, alle rot markiert.')
    && headErrorText([{ ...one[0], level: 'warn' }]) === '', text: 'X-5: Eingabefehler im Ergebniskopf als ganzer Satz (ein Fehler, nicht übernommener Wert, mehrere; Hinweise nicht)' });
  const broken = clone(trapez.model);
  broken.nodes[2].x = NaN;
  const entries = issueEntries(broken, { roman: false }).filter((e) => e.level === 'error');
  checks.push({ ok: entries.length === 1 && entries[0].name && entries[0].message && headErrorText(entries).endsWith('– das Feld ist rot markiert.'), text: 'X-5: ein ungültiges x gibt einen Fehler (keine Folgefehler „Länge 0“ an den Stäben), mit Name und Meldung für den Kasten' });
  // FW2-17: Pfeiltasten in den Umschaltern (Werkzeug, Tabellen, Krafteck/Cremona, Verfahren) wie in einer Radiogruppe
  const all = [true, true, true, true];
  checks.push({ ok: radioTarget('ArrowRight', 0, all) === 1 && radioTarget('ArrowDown', 3, all) === 0 && radioTarget('ArrowLeft', 0, all) === 3 && radioTarget('ArrowUp', 2, all) === 1
    && radioTarget('Home', 2, all) === 0 && radioTarget('End', 0, all) === 3, text: 'FW2-17: Pfeile wählen die nächste Wahl (am Ende wieder vorn), Pos1/Ende die erste/letzte' });
  checks.push({ ok: radioTarget('ArrowRight', 0, [true, false, true]) === 2 && radioTarget('Home', 2, [false, true, true]) === 1 && radioTarget('ArrowRight', 0, [false, false]) === -1
    && radioTarget('Enter', 0, all) === -1 && radioTarget('a', 0, all) === -1, text: 'FW2-17: gesperrte Wahl wird übersprungen, andere Tasten bleiben beim Browser' });
  checks.push({ ok: RADIO_GROUPS.length === 4 && RADIO_GROUPS.includes('#polygonMode') && RADIO_GROUPS.includes('#methodSwitch'), text: 'FW2-17: vier Umschalter-Gruppen mit Pfeiltasten' });
  // FW2-20: lange Namen im Feld abgeschnitten, ganz im Tooltip
  checks.push({ ok: namedTitle('Obergurt links aussen', 'Name des Stabs') === 'Obergurt links aussen – Name des Stabs' && namedTitle('', 'Name des Stabs') === 'Name des Stabs', text: 'FW2-20: Tooltip des Namensfelds zeigt den ganzen Namen vor dem Hinweis' });
  // FW2-14: Prüffeld – jede Stabgruppe (O, U, D, V …) beginnt eine neue Zeile
  const scModel = example('trapez');
  const scBars = selfCheckTargets(scModel, solveTruss(scModel)).filter((t) => t.group === 'bar');
  checks.push({ ok: scBars.length > 0 && scBars.every((t) => /^[A-Z0-9]$/.test(t.sub)) && new Set(scBars.map((t) => t.sub)).size > 1, text: 'FW2-14: Felder der Stabkräfte tragen ihre Gruppe (erster Buchstabe des Namens)' });
  // Phase B: Zahlenleser mit Einheit (shared/format.js parseNumber(text, unit), FW2-7)
  const read = (text, field) => parseNumber(text, FIELD_UNITS[field]);
  checks.push({ ok: read('6.5 m', 'x') === 6.5 && read('650 cm', 'z') === 6.5 && read('12.5 kN', 'F') === 12.5 && read('–3', 'F') === -3 && Number.isNaN(read('12 kN', 'x')) && Number.isNaN(read('2 m', 'F')),
    text: 'FW2-7: Felder lesen „6.5 m“, „650 cm“, „12.5 kN“ und „–3“; fremde Einheit ist ungültig' });
  checks.push({ ok: parseAlpha('30°') === 30 && parseAlpha('30') === 30 && Math.abs(parseAlpha('3:2') - 33.690067525979785) < 1e-9 && Number.isNaN(parseAlpha('30 kN')), text: 'FW2-7: α mit „°“, als Zahl oder als Steigung 3:2; „30 kN“ ist ungültig' });
  checks.push({ ok: numberIssue('12 kN', FIELD_UNITS.x) === 'Einheit passt nicht: erwartet m' && numberIssue('abc', FIELD_UNITS.F) === 'keine gültige Zahl', text: 'FW2-7: Grund zur ungültigen Eingabe (Einheit bzw. keine Zahl)' });
  // gemeinsamer Teil 13.12.: „1e400“ ist richtig geschrieben, aber zu gross – ungültig, mit eigenem Grund
  checks.push({ ok: Number.isNaN(read('1e400', 'x')) && Number.isNaN(read('-1e400 kN', 'F')) && numberIssue('1e400', FIELD_UNITS.x) === 'Zahl zu gross' && numberIssue('1e400 m', FIELD_UNITS.z) === 'Zahl zu gross', text: 'Zu grosse Zahl („1e400“) ist ungültig, Grund „Zahl zu gross“' });
  return { title: 'Oberfläche: Prüfrunde 2', checks };
}

// Jeder Text-Schlüssel in index.html (data-l10n, -title, -aria, -placeholder, -alt) steht in UI_TEXTS – sonst bleibt der
// deutsche Text auch auf Englisch stehen (10.12.2026: Tooltip „Drucken oder als PDF speichern“ hatte keinen Eintrag)
async function readWebFile(path) {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const fs = await import('node:fs');
      return fs.readFileSync(new URL(path, import.meta.url), 'utf8');
    }
    const response = await fetch(new URL(path, import.meta.url));
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}

async function pageKeysGroup() {
  const checks = [];
  const page = await readWebFile('../index.html');
  const keys = [...new Set([...page.matchAll(/data-l10n(?:-[a-z]+)?="([^"]+)"/g)].map((m) => m[1]))];
  const missingKeys = keys.filter((key) => !Array.isArray(UI_TEXTS[key]) || UI_TEXTS[key].length !== 2 || !UI_TEXTS[key][1]);
  checks.push({ ok: keys.length > 100 && !missingKeys.length, text: `index.html: alle ${keys.length} Text-Schlüssel haben Deutsch und Englisch in UI_TEXTS${missingKeys.length ? ` – fehlen: ${missingKeys.join(', ')}` : ''}` });
  checks.push({ ok: UI_TEXTS.printTip[0] === 'Drucken oder als PDF speichern' && UI_TEXTS.printTip[1] === 'Print or save as PDF' && page.includes('data-l10n-title="printTip"'), text: 'Tooltip „Drucken“ auf Englisch „Print or save as PDF“ (wie StatiCulator)' });
  return { title: 'Oberfläche: Text-Schlüssel in index.html', checks };
}

export async function testGroups() {
  setLanguage('de', { store: false });
  return [largeGroup(), limitGroup(), textGroup(), await pageKeysGroup(), linkGroup(), methodGroup(), fileGroup(), historyGroup(), loadGroup(), menuGroup(), wideGroup(), sharedGroup(), editorGroup(), figureGroup(), selfCheckGroup(), resultGroup(), englishGroup(), roundTwoGroup(), photoGroup()];
}


// ---------------------------------------------------------------- Aus Foto (js/photo-task.js)

// Antwort des Foto-Workers (Auftrag „fachwerker“, Repo StatiCulator worker/src/prompt.js) aus einem Beispiel gebaut:
// Knoten mit ihrem Namen als Kennung, Stäbe von Knoten zu Knoten, Lasten mit Richtung und α wie auf dem Blatt
const PHOTO_DIRS = { 270: 'down', 90: 'up', 0: 'right', 180: 'left' };
function photoAnswer(model) {
  const key = (id) => { const n = model.nodes.find((node) => node.id === id); return n.name || `K${n.id}`; };
  const quadrant = (angle) => (angle < 90 ? 'up_right' : angle < 180 ? 'up_left' : angle < 270 ? 'down_left' : 'down_right');
  return {
    fachwerk: true,
    title: model.title,
    knoten: model.nodes.map((n) => ({ id: key(n.id), name: n.name, x: n.x, z: n.z })),
    staebe: model.bars.map((b) => ({ name: b.name, von: key(b.a), bis: key(b.b) })),
    lager: model.supports.map((s) => ({ knoten: key(s.node), art: s.kind, seite: s.side })),
    lasten: model.loads.map((l) => (PHOTO_DIRS[l.angle] !== undefined
      ? { knoten: key(l.node), name: l.name, wert: l.F, richtung: PHOTO_DIRS[l.angle], alpha: 0, zieht: !!l.pull }
      : { knoten: key(l.node), name: l.name, wert: l.F, richtung: quadrant(l.angle), alpha: alphaOf(l.angle), zieht: !!l.pull })),
    schnitt: [],
    nicht_uebertragen: [],
    hinweise: [],
  };
}

function photoGroup() {
  const checks = [];
  const throwsText = (fn) => { try { fn(); return ''; } catch (error) { return error.message; } };
  checks.push({ ok: PHOTO_APP === 'fachwerker' && isPhotoTask({}) && isPhotoTask({ fachwerk: false }) && !isPhotoTask(null) && !isPhotoTask('x'), text: 'Foto: Auftrag „fachwerker“; jede Antwort gilt als Aufgabe (Fachwerker meldet „kein Fachwerk“ selbst)' });

  // alle Beispiele: Antwort wie vom Worker → gleiches Fachwerk, gleiche Stabkräfte
  let same = 0;
  const wrong = [];
  for (const e of EXAMPLES) {
    const original = clone(e.model);
    if (original.nodes.some((n) => !n.name) || new Set(original.nodes.map((n) => n.name)).size !== original.nodes.length) continue;
    // Koordinaten kommen auf µm gerundet an (die KI liefert mm): Stabkräfte gleich auf 1e-4 kN
    const { model: raw, lost, cut } = photoTaskModel(photoAnswer(original));
    const model = sanitizeModel(raw);
    const a = solveTruss(original);
    const b = solveTruss(model);
    const forcesSame = a.ok === b.ok && (!a.ok || (a.N.every((value, i) => near(value, b.N[i], 1e-4)) && a.reactions.every((r, i) => ['rx', 'rz'].every((k) => (r[k] === null ? b.reactions[i][k] === null : near(r[k], b.reactions[i][k], 1e-4))))));
    const shapeSame = model.nodes.length === original.nodes.length && model.bars.length === original.bars.length && model.supports.length === original.supports.length && model.loads.length === original.loads.length
      && model.loads.every((l, i) => near(l.angle, original.loads[i].angle, 1e-9) && near(l.F, original.loads[i].F) && !!l.pull === !!original.loads[i].pull);
    if (forcesSame && shapeSame && !lost.length && !cut.length && !inputIssues(model).length) same++;
    else wrong.push(e.id);
  }
  checks.push({ ok: same >= 5 && !wrong.length, text: `Foto: ${same} Beispiele als Antwort des Workers übernommen – Knoten, Stäbe, Lager, Lasten mit Richtung und Stabkräfte gleich${wrong.length ? ` – anders: ${wrong.join(', ')}` : ''}` });

  // Richtungen wie die Eingabe (angleFrom): ↓ ↑ → ← und schräg mit α zur Horizontalen
  const pairs = [['down_right', 'se'], ['down_left', 'sw'], ['up_right', 'ne'], ['up_left', 'nw']];
  const dirsOk = photoLoadAngle('down', 0) === 270 && photoLoadAngle('up', 0) === 90 && photoLoadAngle('right', 0) === 0 && photoLoadAngle('left', 33) === 180
    && pairs.every(([photo, own]) => [0, 30, 45, 60, 90].every((a) => near(photoLoadAngle(photo, a), angleFrom(own, a))))
    && photoLoadAngle('down_right', 30) === 330 && photoLoadAngle('up_left', 120) === 90 && photoLoadAngle('schräg', 30) === null;
  checks.push({ ok: dirsOk, text: 'Foto: Lastrichtungen ↓ ↑ → ← und ↘ ↙ ↗ ↖ mit α wie die Eingabe (↘ 30° = 330°, α über 90° wird 90°)' });

  // kein Fachwerk, keine Stäbe
  const none = throwsText(() => photoTaskModel({ fachwerk: false, knoten: [], staebe: [], hinweise: ['Auf dem Foto ist ein Durchlaufträger zu sehen.'] }));
  checks.push({ ok: none === 'Auf dem Foto wurde kein Fachwerk erkannt. Auf dem Foto ist ein Durchlaufträger zu sehen.', text: `Foto: „fachwerk“: false → eigene Meldung mit dem Hinweis der KI – ${none}` });
  const empty = throwsText(() => photoTaskModel({ fachwerk: true, knoten: [{ id: '1', name: '1', x: 0, z: 0 }, { id: '2', name: '2', x: 4, z: 0 }], staebe: [{ name: 'S1', von: '1', bis: '9' }] }));
  checks.push({ ok: /kein Fachwerk übernehmen: keine Stäbe/.test(empty), text: 'Foto: ohne gültigen Stab wirft die Übernahme (das bisherige Fachwerk bleibt)' });

  // Fehler der KI: doppelte und ungültige Knoten, Knoten am selben Ort, fehlende Verweise, Gurt durch Knoten
  const messy = {
    fachwerk: true,
    title: '  Aufgabe 3 – Dachbinder  ',
    knoten: [
      { id: '1', name: '1', x: 0, z: 0 }, { id: '2', name: '2', x: 3, z: 0 }, { id: '3', name: '3', x: 6, z: 0 },
      { id: '4', name: '4', x: 3, z: 2.5 }, { id: '2', name: '2', x: 9, z: 9 }, { id: 'A', name: 'A', x: 0.0002, z: 0 },
      { id: '5', name: '5', x: 'drei', z: 1 },
    ],
    staebe: [
      { name: 'U', von: '1', bis: '3' }, { name: 'U2', von: '2', bis: '3' }, { name: 'O1', von: 'A', bis: '4' }, { name: 'O2', von: '4', bis: '3' },
      { name: 'V1', von: '2', bis: '4' }, { name: 'V1b', von: '4', bis: '2' }, { name: 'X', von: '4', bis: '7' }, { name: 'Y', von: '3', bis: '3' },
    ],
    lager: [{ knoten: 'A', art: 'fest', seite: 'unten' }, { knoten: '3', art: 'los', seite: 'unten' }, { knoten: '3', art: 'fest', seite: 'links' }, { knoten: '9', art: 'los', seite: 'oben' }],
    lasten: [
      { knoten: '4', name: 'F1', wert: 12, richtung: 'down', alpha: 0, zieht: false },
      { knoten: '4', name: 'W', wert: -5, richtung: 'right', alpha: 0, zieht: true },
      { knoten: '2', name: 'F0', wert: 0, richtung: 'down', alpha: 0, zieht: false },
      { knoten: '8', name: 'F9', wert: 3, richtung: 'down', alpha: 0, zieht: false },
    ],
    schnitt: ['O2', 'V1', 'U2'],
    nicht_uebertragen: ['Einzelmoment M = 4 kNm am Knoten 4.'],
    hinweise: [],
  };
  const { model: raw, lost, cut } = photoTaskModel(messy);
  const model = sanitizeModel(raw);
  const lostText = lost.join(' | ');
  checks.push({ ok: model.title === 'Aufgabe 3 – Dachbinder' && model.nodes.length === 4 && model.nodes.map((n) => n.name).join() === '1,2,3,4', text: `Foto: Titel ohne Rand, Knoten 1–4 (doppelte Kennung, „A“ am selben Ort wie 1, ungültige Lage weg) – ${model.nodes.map((n) => n.name).join(', ')}` });
  checks.push({ ok: /Knoten weggelassen: „2“ doppelt, „5“ ohne gültige Lage/.test(lostText) && /Knoten am selben Ort zusammengelegt: „A“ → „1“/.test(lostText), text: 'Foto: weggelassene und zusammengelegte Knoten werden genannt' });
  const names = model.bars.map((b) => `${b.name || '·'}:${model.nodes[b.a].name}-${model.nodes[b.b].name}`).join(' ');
  checks.push({ ok: names === '·:1-2 U2:2-3 O1:1-4 O2:4-3 V1:2-4', text: `Foto: Gurt 1–3 durch Knoten 2 geteilt, Teil 2–3 nur einmal (der gegebene U2 bleibt), V1 doppelt nur einmal – ${names}` });
  checks.push({ ok: /Stab durch einen Knoten gezeichnet, dort geteilt \(die Teile ohne Namen\): „U“ bei 2/.test(lostText) && /Stäbe weggelassen: „V1b“ \(doppelt\), „X“ \(Knoten fehlt\), „Y“ \(beide Enden am selben Knoten\)/.test(lostText), text: 'Foto: geteilte und weggelassene Stäbe werden genannt' });
  checks.push({ ok: model.supports.length === 2 && model.supports[0].node === 0 && model.supports[0].kind === 'fest' && model.supports[1].kind === 'los' && /Lager weggelassen: zweites Lager am Knoten „3“, am Knoten „9“ \(Knoten fehlt\)/.test(lostText), text: 'Foto: Lager am zusammengelegten Knoten, zweites Lager am selben Knoten und unbekannter Knoten genannt' });
  const w = model.loads.find((l) => l.name === 'W');
  checks.push({ ok: model.loads.length === 2 && w && w.angle === 180 && w.F === 5 && w.pull === true && /Lasten weggelassen: F0 \(Betrag ungültig\), F9 \(Knoten fehlt\)/.test(lostText), text: 'Foto: negativer Betrag dreht den Pfeil (→ −5 = ← 5), „zieht“ bleibt, Last 0 und Last am fehlenden Knoten genannt' });
  checks.push({ ok: cut.join() === '3,4,1' && lost[0] === 'Einzelmoment M = 4 kNm am Knoten 4.', text: `Foto: verlangter Ritterschnitt O2, V1, U2 gesetzt (Stab-IDs ${cut.join(', ')}); nicht Übertragbares der KI zuerst` });
  checks.push({ ok: !inputIssues(model).length && solveTruss(model).ok, text: 'Foto: das übernommene Fachwerk hat keine Eingabefehler und rechnet' });
  const badCut = photoTaskModel({ ...messy, schnitt: ['O2', 'Z9'] });
  checks.push({ ok: !badCut.cut.length && badCut.lost.some((text) => /Ritterschnitt durch O2, Z9 nicht gesetzt/.test(text)), text: 'Foto: Ritterschnitt mit unbekanntem Stab wird nicht gesetzt, aber genannt' });
  const bare = photoTaskModel({ fachwerk: true, title: '', knoten: [{ id: 'K1', name: '', x: 0, z: 0 }, { id: 'K2', name: '', x: 2, z: 0 }], staebe: [{ name: '', von: 'K1', bis: 'K2' }], lager: [], lasten: [] });
  checks.push({ ok: bare.model.title === 'Fachwerk aus Foto' && bare.model.nodes.every((n) => n.name === '') && bare.lost.join(' ').includes('Keine Lager erkannt') && bare.lost.join(' ').includes('Keine Lasten erkannt'), text: 'Foto: ohne Titel „Fachwerk aus Foto“, Knoten ohne Namen nummeriert Fachwerker selbst, fehlende Lager und Lasten genannt' });

  // Grenzen und Raster
  const many = { fachwerk: true, knoten: Array.from({ length: 230 }, (_, i) => ({ id: `K${i}`, name: '', x: i, z: 0 })), staebe: Array.from({ length: 229 }, (_, i) => ({ name: '', von: `K${i}`, bis: `K${i + 1}` })) };
  const big = photoTaskModel(many);
  checks.push({ ok: big.model.nodes.length === LIMITS.nodes && big.model.bars.length === LIMITS.nodes - 1 && big.lost.some((text) => text.includes(`Nur die ersten ${LIMITS.nodes} Knoten`)), text: `Foto: höchstens ${LIMITS.nodes} Knoten, Stäbe zu weiteren Knoten fallen weg und werden genannt` });
  const steps = [0.05, 0.1, 0.2, 0.25, 0.5, 1];
  const grid = (xs) => photoGridStep({ nodes: xs.map((x) => ({ x, z: 0 })) }, steps);
  checks.push({ ok: grid([0, 3, 6]) === 1 && grid([0, 2.5, 7.5]) === 0.5 && grid([0, 1.25]) === 0.25 && grid([0, 1.3]) === 0.1 && grid([0, 2.598]) === null, text: 'Foto: Rasterweite folgt den Knoten (1 m, 0.50, 0.25, 0.10; 2.598 m auf keinem Raster)' });

  // Englisch: eigene Meldungen ohne deutsche Wörter, gemeinsame Texte des Dialogs übersetzt
  setLanguage('en', { store: false });
  try {
    const en = photoTaskModel({ ...messy, nicht_uebertragen: [] });
    const enNone = throwsText(() => photoTaskModel({ fachwerk: false }));
    const found = germanIn([...en.lost, enNone, photoTaskModel({ fachwerk: true, knoten: [{ id: 'K1', name: '', x: 0, z: 0 }, { id: 'K2', name: '', x: 2, z: 0 }], staebe: [{ name: '', von: 'K1', bis: 'K2' }], lager: [{ knoten: 'K1', art: 'x', seite: 'y' }] }).lost].join(' '));
    checks.push({ ok: !found.length && enNone === 'No truss was recognised in the photo.' && en.model.title === 'Aufgabe 3 – Dachbinder', text: `Foto auf Englisch: Meldungen ohne deutsche Wörter (Titel bleibt wie auf dem Blatt)${found.length ? ` – ${found.join(', ')}` : ''}` });
    const shared = [sharedT('Aus Foto braucht eine Internetverbindung.'), sharedT(WORKER_ERRORS[1]), sharedTr`Heute noch ${3} Fotos möglich.`];
    checks.push({ ok: shared.join(' | ') === 'Importing from a photo needs an internet connection. | Invalid request. | 3 more photos possible today.', text: `Foto auf Englisch: Texte des gemeinsamen Dialogs übersetzt – ${shared.join(' | ')}` });
  } finally {
    setLanguage('de', { store: false });
  }
  const keys = ['photo', 'photoTip', 'photoTitle', 'photoHelp', 'photoPick', 'photoPreviewAlt', 'photoHint', 'photoHintPlaceholder', 'photoCancel', 'photoRun', 'importTitle', 'importText', 'importLost', 'importClose', 'importCloseTip', 'photoRef', 'photoRefHint', 'photoRefClose', 'photoRefAlt'];
  const missing = keys.filter((k) => !UI_TEXTS[k]);
  checks.push({ ok: !missing.length && UI_TEXTS.photo.join('|') === 'Aus Foto|From photo' && /Knoten, Stäbe, Lager und Knotenlasten/.test(UI_TEXTS.photoHelp[0]), text: `Foto: alle Texte des Dialogs, Hinweises und Originalfotos zweisprachig wie in den anderen Apps${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}` });
  return { title: 'Oberfläche: Aus Foto', checks };
}
