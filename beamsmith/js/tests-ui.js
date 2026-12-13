// Tests der Bedienung, soweit ohne Browser prüfbar: Dateien und Links öffnen (js/file-check.js), Foto-Import
// (js/photo-task.js), Breitbild (js/wide.js); dazu nur im Browser die Höhe der Skizzen-Spalte im Breitbild
// (wideHeightChecks)
import { parseFileText, looksLikeModel, staticulatorLosses, replacedEntries, supportHeight, encodeShare, decodeShare, shareSettings, fileContent, isOwnFile, isOldFileFormat, FILE_APP } from './file-check.js';
import { emptyModel, EXAMPLES, deletionPlan } from './examples.js';
import { isPhotoTask, photoTaskModel } from './photo-task.js';
import { solve, internalForces, resolveModel, DEFAULT_BEAM } from './statik.js';
import { computeLayout } from './figure.js';
import { renderDiagrams } from '../shared/diagrams.js';
import { setZoomStyle } from '../shared/ui-prefs.js';
import { renderSolution, sectionTex } from './solution.js';
import { buildBeamLine } from './beam-line.js';
import {
  SPLIT_MIN, SPLIT_MAX, SPLIT_DEFAULT, SPLIT_STEP, SPLIT_GRIP, SPLIT_GAP, SKETCH_MIN, RESULTS_MIN, SPLIT_PLAY_MIN,
  splitValue, clampSplit, splitShares, splitRatioAt, stepSplit, splitPlay, splitRange, clampToRange, shownSplit,
} from './wide.js';

export function uiFileChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });

  // Byte-Order-Mark und Leerraum vorne (Windows-Editoren)
  let parsed = null;
  try { parsed = parseFileText('﻿  \n{"app":"BeamSmith Web","v":1}'); } catch (error) { parsed = null; }
  add(parsed && parsed.app === 'BeamSmith Web', 'Datei mit Byte-Order-Mark und Leerraum vorne wird gelesen');

  // kein System: {} , [] , {"v":1} (Link ohne Modell), null, Text – werden abgelehnt statt als leeres System geöffnet
  add(!looksLikeModel({}) && !looksLikeModel([]) && !looksLikeModel({ v: 1 }) && !looksLikeModel(null) && !looksLikeModel('x'),
    'Kein System: {}, [], {"v":1}, null und Text werden abgelehnt');
  add(looksLikeModel(emptyModel()) && EXAMPLES.every((e) => looksLikeModel(e.model)), 'Neu und alle Beispiele gelten als System');

  // Datei (.json): { app: 'BeamSmith Web', v: 1, model, decimals, design } – eigene Datei mit Einstellungen
  const own = fileContent(EXAMPLES[0].model, { decimals: 3, design: false, view: 'x' });
  add(own.app === FILE_APP && FILE_APP === 'BeamSmith Web' && own.v === 1 && own.model === EXAMPLES[0].model && own.decimals === 3 && own.design === false && !('view' in own),
    'Datei: app „BeamSmith Web“, v 1, Modell, Dezimalstellen und „Bemessung an“ (nichts sonst)');
  add(isOwnFile(own) && EXAMPLES.every((e) => isOwnFile(parseFileText(JSON.stringify(fileContent(e.model))))), 'Eigene Datei wird erkannt (auch nach dem Speichern als Text)');
  add(!isOwnFile({ app: 'StatiCulator Web', v: 1, model: EXAMPLES[0].model }) && !isOwnFile({ app: 'BeamSmith Web', v: 1 }) && !isOwnFile({ app: 'BeamSmith Web', model: [] }) && !isOwnFile(null),
    'Keine eigene Datei: StatiCulator-Datei, Datei ohne Modell oder mit Liste statt Modell');
  // älteres Format .bmxj („BeamSmithXojo“, auch mit dem Modell unter web.model): öffnet nicht mehr
  const oldFile = { format: 'BeamSmithXojo', version: 1, length: 6, supports: [{ kind: 1, position: 0 }, { kind: 2, position: 6 }], loads: [], web: { app: 'BeamSmith Web', v: 1, model: EXAMPLES[0].model } };
  add(isOldFileFormat(oldFile) && isOldFileFormat({ length: 6, supports: [{ kind: 1, position: 0 }], loads: [] }), 'Älteres Format .bmxj (auch ohne „format“, nur kind/position) wird erkannt und abgelehnt');
  add(!isOldFileFormat(own) && !isOldFileFormat({ app: 'StatiCulator Web', v: 1, model: EXAMPLES[0].model }) && EXAMPLES.every((e) => !isOldFileFormat(e.model)) && !isOldFileFormat(null) && !isOldFileFormat([]),
    'Eigene Dateien, StatiCulator-Dateien und Beispiele gelten nicht als älteres Format');

  // Datei aus StatiCulator Web: was wegfällt, wird genannt
  const sc = {
    title: 'Aus StatiCulator',
    axis: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 8, z: -2 }],
    supports: [{ name: 'A', type: 'fest', x: 1, z: -3 }, { name: 'B', type: 'rolle', x: 8, z: null }],
    loads: [{ kind: 'F', dir: 'right', value: 5, x: 8, z: 1, name: 'H_1' }, { kind: 'F', dir: 'left', value: 2, x: 3, name: '' }, { kind: 'F', dir: 'down', value: 10, x: 3, z: null, name: '' }],
  };
  const lost = staticulatorLosses(sc);
  add(lost.length === 2, `StatiCulator-Datei: zwei Hinweise (Achse, Horizontallasten), die Höhe eines Lagers bleibt – ${lost.join(' | ')}`);
  add(lost.some((t) => t.includes('Horizontallasten H_1, H2')), 'Horizontallasten mit ihren Namen (eigener Name bzw. H1, H2 …)');
  // Höhe eines Lagers (Stützenfuss, Hänger) bleibt wie in StatiCulator Web, relativ zur Achse an dieser Stelle
  add(supportHeight(sc.axis, sc.supports[0]) === -3 && supportHeight(sc.axis, sc.supports[1]) === null && supportHeight([{ x: 0, z: 1 }, { x: 4, z: 1 }], { x: 2, z: -1 }) === -2, 'Lagerhöhe bleibt: Lager A 3 m unter der Achse, B auf der Achse; bei angehobener Achse relativ zu ihr');
  add(lost.some((t) => t.includes('Trägerachse')), 'Knick der Achse wird genannt');
  // Lager auf einer schrägen Achse mit z genau auf der Achse: keine Stütze
  add(!staticulatorLosses({ axis: [{ x: 0, z: 0 }, { x: 4, z: 0 }], supports: [{ x: 2, z: 0 }], loads: [] }).length, 'Lager mit z auf der Achse: kein Hinweis');
  // eigene Dateien und Beispiele: nichts fällt weg
  add(EXAMPLES.every((e) => !staticulatorLosses(e.model).length), 'Beispiele von BeamSmith: kein Hinweis');
  const many = { axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], supports: [{ x: 0 }, { x: 6 }], loads: Array.from({ length: 600 }, () => ({ kind: 'F', dir: 'down', value: 1, x: 3 })) };
  add(staticulatorLosses(many).some((t) => t.includes('512')), 'Mehr als 512 Lasten: Hinweis, dass nur 512 übernommen werden');

  // Fremde oder von Hand geänderte Datei: was beim Öffnen ersetzt wird, steht im Hinweis statt still zu verschwinden
  const odd = {
    axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }],
    supports: [{ type: 'gelenk', x: 0 }, { type: 'rolle', x: '6' }, null],
    loads: [{ kind: 'F', dir: 'down', value: '12', x: 3, name: 'G' }, { kind: 'p', dir: 'down', value: 2, x: 1 }, { kind: 'q', dir: 'nach unten', value: 3, x1: 0, x2: 'L' }, { kind: 'F', dir: 'right', value: 'x', x: 2 }],
  };
  const replaced = replacedEntries(odd);
  add(replaced.length === 7, `Ersetzte Einträge werden genannt (7) – ${replaced.join(' | ')}`);
  add(replaced.some((t) => t.includes('Lager A') && t.includes('gelenk')) && replaced.some((t) => t.includes('Lager B') && t.includes('x = „6“')) && replaced.some((t) => t.startsWith('Lager C')),
    'Unbekannte Lagerart, Lage als Text und kaputter Eintrag mit dem Namen des Lagers');
  add(replaced.some((t) => t.startsWith('G:') && t.includes('value')) && replaced.some((t) => t.includes('Lastart')) && replaced.some((t) => t.startsWith('q1') && t.includes('Richtung')) && replaced.some((t) => t.startsWith('q1') && t.includes('x2')),
    'Last mit eigenem Namen bzw. F1, q1 …: Wert als Text, unbekannte Lastart und Richtung, Ende als Text');
  add(!replaced.some((t) => t.includes('„x“')), 'Horizontallast fehlt hier (die nennt schon staticulatorLosses)');
  add(EXAMPLES.every((e) => !replacedEntries(e.model).length) && !replacedEntries(emptyModel()).length && !replacedEntries({}).length, 'Beispiele, Neu und kein System: nichts ersetzt');

  // Link und Datei: Dezimalstellen und „Bemessung an“ reisen mit (ältere Links ohne sie bleiben gültig)
  const model = EXAMPLES[0].model;
  const shared = decodeShare(encodeShare(model, { decimals: 3, design: true }));
  add(JSON.stringify(shared.raw) === JSON.stringify(model) && shared.settings.decimals === 3 && shared.settings.design === true, 'Link mit System, 3 Dezimalstellen und Bemessung an: alles kommt an');
  const umlaut = decodeShare(encodeShare({ ...model, title: 'Träger – Grösse ½' }, { decimals: 0, design: false }));
  add(umlaut.raw.title === 'Träger – Grösse ½' && umlaut.settings.decimals === 0 && umlaut.settings.design === false, 'Umlaute und Sonderzeichen im Titel, 0 Dezimalstellen und Bemessung aus');
  const legacy = btoa(JSON.stringify({ v: 1, model: { axis: [{ x: 0, z: 0 }, { x: 5, z: 0 }], supports: [{ type: 'fest', x: 0 }], loads: [] } }))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const old = decodeShare(legacy);
  add(looksLikeModel(old.raw) && !Object.keys(old.settings).length, 'Älterer Link ohne Einstellungen: System gilt, eigene Einstellungen bleiben');
  add(JSON.stringify(shareSettings({ decimals: 7, design: 'ja' })) === '{}' && JSON.stringify(shareSettings({ decimals: 2.5 })) === '{}' && shareSettings({ decimals: 5 }).decimals === 5 && JSON.stringify(shareSettings(null)) === '{}',
    'Ungültige Einstellungen (7 Stellen, 2.5, Text) werden übergangen');
  let broken = false;
  try { decodeShare('%%%'); } catch (error) { broken = true; }
  add(broken, 'Kaputter Link: Fehler statt leerem System');
  return checks;
}

// Foto-Import (js/photo-task.js): Antwort des Foto-Workers ohne Netz ins System übernehmen und nachrechnen
export function photoTaskChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const close = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-6;
  // wie sanitizeModel in app.js: Querschnitt, Lagernamen A, B, C … und Drehpunkt dazu
  const ready = (model) => ({ ...model, beam: { ...DEFAULT_BEAM }, supports: model.supports.map((s, i) => ({ ...s, name: String.fromCharCode(65 + i), z: null })), pivot: 'B' });
  const reaction = (result, name) => (result.reactions.find((r) => r.name === name) || {});

  add(isPhotoTask({ erkannt: true, length: 6, supports: [], loads: [] }) && !isPhotoTask({ length: 0 }) && !isPhotoTask({}) && !isPhotoTask(null),
    'Trägeraufgabe nur mit Länge grösser 0');
  add(isPhotoTask({ axis: [{ x: 0, z: 0 }, { x: 5, z: 0 }] }) && !isPhotoTask({ axis: [{ x: 0, z: 0 }] }), 'Antwort im Format von StatiCulator (Achse) gilt auch');

  // Zweifeldträger mit Kragarm, Lager nicht von links nach rechts geliefert; KI nennt eine Horizontalkraft
  const answer = {
    erkannt: true, title: 'Aufgabe 2 – Zweifeldträger', length: 10,
    supports: [{ type: 'rolle', x: 4 }, { type: 'fest', x: 0 }, { type: 'rolle', x: 8 }],
    loads: [{ kind: 'q', name: 'q', dir: 'down', value: 10, value2: null, x1: 0, x2: 8 }, { kind: 'F', name: 'F1', dir: 'down', value: 20, x: 10 }],
    nicht_uebertragen: ['Horizontalkraft H = 5 kN bei x = 10 m', '  '], hinweise: [],
  };
  const { model, lost } = photoTaskModel(answer);
  add(model.title === 'Aufgabe 2 – Zweifeldträger' && model.length === 10 && model.axis[1].x === 10, 'Titel und Länge übernommen, Achse von 0 bis L');
  add(model.supports.map((s) => `${s.type}@${s.x}`).join(' ') === 'fest@0 rolle@4 rolle@8', 'Lager von links nach rechts sortiert (Namen A, B, C wie im Bild)');
  add(model.loads[0].kind === 'q' && model.loads[0].value2 === null && model.loads[1].kind === 'F' && model.loads[1].z === null && model.loads[1].name === 'F1', 'Gleichlast ohne Endwert, Einzellast mit Namen');
  add(lost.length === 1 && lost[0] === 'Horizontalkraft H = 5 kN bei x = 10 m', 'Was BeamSmith nicht darstellen kann, kommt in den Hinweis (leere Texte nicht)');
  const two = solve(ready(model));
  // Dreimomentengleichung: M_C = −20 · 2 = −40 kNm, 16 M_B − 160 = −320 → M_B = −10 kNm, A = 20 − 10/4 = 17.5 kN
  add(two.ok && close(two.reactions.reduce((sum, r) => sum + r.Rz, 0), 100) && close(reaction(two, 'A').Rz, 17.5),
    `Nachgerechnet: ΣA..C = 100 kN, A = 17.5 kN (${two.ok ? reaction(two, 'A').Rz.toFixed(3) : two.error})`);

  // Kragarm mit Einspannung und Dreieckslast 0 → 6 kN/m über 3 m: 9 kN im Drittelspunkt, Einspannmoment 18 kNm
  const clamp = photoTaskModel({ erkannt: true, title: ' ', length: 3, supports: [{ type: 'einspannung', x: 0 }], loads: [{ kind: 'q', name: '', dir: 'down', value: 0, value2: 6, x1: 0, x2: 3 }], nicht_uebertragen: [], hinweise: [] });
  const cantilever = solve(ready(clamp.model));
  add(clamp.model.title === 'Aufgabe aus Foto' && !clamp.lost.length, 'Ohne Titel: „Aufgabe aus Foto“, nichts verloren');
  add(cantilever.ok && close(reaction(cantilever, 'A').Rz, 9) && close(Math.abs(reaction(cantilever, 'A').M), 18), 'Einspannung mit Dreieckslast: A = 9 kN, |M_A| = 18 kNm');

  // Longarine auf Spriessen (2.80 m darunter), ein Hänger (1.5 m darüber), ein Lager ohne Stab, eine Einspannung
  // mit (falsch geliefertem) z: Lagerhöhe = Stützenlänge, Einspannung auf der Achse; ältere Worker ohne z
  const props = photoTaskModel({
    erkannt: true, title: 'Longarine', length: 6,
    supports: [{ type: 'einspannung', x: 0, z: -1 }, { type: 'rolle', x: 2, z: -2.8 }, { type: 'rolle', x: 4, z: 1.5 }, { type: 'rolle', x: 6, z: null }],
    loads: [{ kind: 'q', name: 'q', dir: 'down', value: 5, value2: null, x1: 0, x2: 6 }], nicht_uebertragen: [], hinweise: [],
  });
  // supportHeight wie in sanitizeModel (app.js): Höhe relativ zur Achse auf z = 0
  const heights = props.model.supports.map((s) => supportHeight(props.model.axis, s));
  add(heights.join(' ') === ' -2.8 1.5 ' && !props.lost.length,
    `Stützen- und Hängerlänge als Lagerhöhe (z = −2.8 / +1.5), Einspannung und Lager ohne Stab auf der Achse (${heights.join(' | ')})`);
  add(model.supports.every((s) => s.z === null), 'Antwort ohne z (älterer Worker): alle Lager auf der Achse');
  const propped = solve(ready(props.model));
  add(propped.ok && close(propped.reactions.reduce((sum, r) => sum + r.Rz, 0), 30), 'Mit Lagerhöhen nachgerechnet: ΣR = 30 kN');

  // falls die KI doch eine waagrechte Kraft liefert: fällt beim Übernehmen weg und wird genannt
  const sideways = photoTaskModel({ erkannt: true, title: 'x', length: 4, supports: [{ type: 'fest', x: 0 }, { type: 'rolle', x: 4 }], loads: [{ kind: 'F', name: 'H', dir: 'right', value: 5, x: 2 }], nicht_uebertragen: [], hinweise: [] });
  add(sideways.lost.some((t) => t.includes('Horizontallast H')), 'Waagrechte Kraft in der Antwort: Hinweis statt still weglassen');

  // Worker noch ohne Auftrag „beamsmith“: Antwort im Format von StatiCulator wie eine StatiCulator-Datei
  const old = photoTaskModel({
    erkannt: true, title: 'Alt', axis: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 1 }, { x: 8, z: 1 }],
    supports: [{ type: 'fest', x: 0, z: -2 }, { type: 'rolle', x: 8, z: null }],
    loads: [{ kind: 'F', name: 'F', dir: 'down', value: 10, x: 3, z: null }, { kind: 'F', name: 'H', dir: 'left', value: 4, x: 8, z: 1 }], hinweise: [],
  });
  add(old.model.axis.length === 4 && old.lost.length === 2 && old.lost.some((t) => t.includes('Trägerachse')) && old.lost.some((t) => t.includes('Horizontallast H')),
    `Antwort im StatiCulator-Format: Achse und Horizontallast werden genannt, die Lagerhöhe bleibt – ${old.lost.join(' | ')}`);
  return checks;
}

// Breitbild (js/wide.js): Anteil der Skizze neben der Eingabe – gespeicherte Werte, Ziehen (auch mit Schrift-Zoom),
// Pfeiltasten und die Spaltenanteile fürs CSS
export function wideChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const near = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-9;

  add(SPLIT_MIN === 0.25 && SPLIT_MAX === 0.75 && SPLIT_DEFAULT === 0.5 && SPLIT_STEP === 0.03,
    'Grenzen 25–75 %, Standard 50 % (Skizze und Ergebnisse gleich breit), Schritt 3 %');
  add(near(splitValue('0.6'), 0.6) && near(splitValue(0.25), 0.25) && near(splitValue('0.75'), 0.75),
    'Gespeicherter Anteil im Bereich wird übernommen (auch genau an den Grenzen)');
  add([null, undefined, '', 'abc', '0.2', '0.8', '-1', 'NaN', 'Infinity'].every((v) => splitValue(v) === null),
    'Leer, kaputt oder ausserhalb 25–75 %: Standard');
  add(clampSplit(0.1) === 0.25 && clampSplit(0.9) === 0.75 && near(clampSplit(0.4), 0.4), 'Ziehen über den Rand hinaus: auf 25 % bzw. 75 % begrenzt');

  const shares = splitShares(0.6);
  add(shares && shares.sketch === '60.0fr' && shares.results === '40.0fr', 'CSS-Anteile 60 % → 60.0fr | 40.0fr');
  add(splitShares(null) === null && splitShares(0.9) === null, 'Ohne gültigen Anteil keine CSS-Anteile (dann gilt 1fr | 1fr aus css/beamsmith.css)');
  add([0.25, 0.4, 0.5, 0.75].every((r) => { const s = splitShares(r); return Math.abs(parseFloat(s.sketch) + parseFloat(s.results) - 100) < 1e-9; }),
    'Summe der Anteile 100fr (über 1fr: fällt eine Spalte auf ihre Mindestbreite, bekommt die andere den ganzen Rest)');

  // Raster 1000 CSS-Pixel breit ab x = 100; Griff 20 px, je 6 px Abstand: Platz für Skizze und Ergebnisse 968 px,
  // Mitte des Griffs 16 px hinter dem Ende der Skizze (gleiche Werte wie Eisenlister: avail = Breite − 20 − 12, Versatz 16)
  add(SPLIT_GRIP === 20 && SPLIT_GAP === 6, 'Griff 20 px breit, je 6 px Abstand (wie Eisenlister und die anderen Apps)');
  const grid = { left: 100, width: 1000, cssWidth: 1000 };
  const avail = 1000 - SPLIT_GRIP - 2 * SPLIT_GAP;
  const offset = SPLIT_GRIP / 2 + SPLIT_GAP;
  add(avail === 968 && offset === 16, 'Platz 968 px, Versatz 16 px');
  add(near(splitRatioAt(100 + offset + avail / 2, grid), 0.5), 'Zeiger in der Mitte: 50 % (Griff mittig unter dem Zeiger)');
  add(near(splitRatioAt(100 + offset + 0.3 * avail, grid), 0.3), 'Zeiger bei 30 % der Breite: Anteil 30 %');
  add(splitRatioAt(0, grid) === 0.25 && splitRatioAt(5000, grid) === 0.75, 'Zeiger weit links oder rechts: 25 % bzw. 75 %');
  // Schrift-Zoom 125 %: Bildschirm-Pixel sind 1.25 CSS-Pixel
  const zoomed = { left: 125, width: 1250, cssWidth: 1000 };
  add(near(splitRatioAt(125 + 1.25 * (offset + 0.6 * avail), zoomed), 0.6), 'Mit Schrift-Zoom 125 %: gleicher Anteil wie ohne Zoom');
  add(splitRatioAt(300, { left: 0, width: 0, cssWidth: 0 }) === SPLIT_DEFAULT, 'Raster ohne Breite (ausgeblendet): Standard');

  add(stepSplit(null, 1) === 0.53 && stepSplit(null, -1) === 0.47, 'Pfeiltaste ohne gespeicherten Anteil: vom Standard 50 % aus ± 3 %');
  add(stepSplit('0.6', 1) === 0.63 && stepSplit(0.6, -1) === 0.57, 'Pfeiltaste: ± 3 % vom gespeicherten Anteil, ohne Rundungsrest');
  add(stepSplit(0.74, 1) === 0.75 && stepSplit(0.26, -1) === 0.25 && stepSplit('0.9', 1) === 0.53, 'Pfeiltaste am Rand: bleibt bei 25 % bzw. 75 %; ungültiger Wert zählt als Standard');
  let r = null;
  for (let i = 0; i < 20; i++) r = stepSplit(r, 1);
  add(r === SPLIT_MAX, '20 × → nach rechts: genau 75 %');

  // Wirksamer Bereich (Prüfrunde 05.12., BS-14): Mindestbreiten Skizze 480 px, Ergebnisse 380 px wie css/beamsmith.css
  add(SKETCH_MIN === 480 && RESULTS_MIN === 380 && SPLIT_PLAY_MIN === 60, 'Mindestbreiten 480 px (Skizze) und 380 px (Ergebnisse), Griff ab 60 px Spielraum');
  // 1920 px Fenster: Raster rund 1440 px → Platz 1408 px; Skizze erst ab 480/1408 = 34.1 % breiter als ihr Minimum
  const wide1920 = splitRange(1440);
  add(wide1920.min === 0.341 && wide1920.max === 0.73, `Raster 1440 px: wirksam ${wide1920.min} … ${wide1920.max} (statt 25 … 75 %, kein toter Bereich)`);
  add(clampToRange(0.25, wide1920) === 0.341 && clampToRange(0.9, wide1920) === 0.73 && clampToRange(0.5, wide1920) === 0.5, 'Ziehen und Pfeile bleiben im wirksamen Bereich');
  // 1400 px Fenster: Raster rund 920 px → 920 − 32 − 480 − 380 = 28 px Spielraum: gesperrt
  add(splitPlay(920) === 28 && splitPlay(920) < SPLIT_PLAY_MIN && splitPlay(1440) === 548, 'Spielraum: 28 px bei 1400 px Fenster (Griff gesperrt), 548 px bei 1920 px');
  const tight = splitRange(880);
  add(tight.min === tight.max && tight.min > 0.5 && tight.min < 0.6, `Zu schmal für beide Mindestbreiten: ein fester Anteil (${tight.min})`);
  add(splitRange(0).min === SPLIT_MIN && splitRange(0).max === SPLIT_MAX, 'Raster ohne Breite: 25 … 75 %');
  add(shownSplit(480, 928) === 0.341 && shownSplit(0, 500) === null && shownSplit(1200, 100) === SPLIT_MAX, 'Gezeigter Anteil aus den Spaltenbreiten (aria-valuenow), begrenzt auf 25–75 %');
  return checks;
}

// Breitbild, nur im Browser (tests.html; Node rechnet keine Stile): Die Skizzen-Spalte ist so hoch wie die Eingabe,
// auch mit Schrift-Zoom (Nutzer 11.12.: bei A− endete sie über dem Fensterrand, bei A+ ragte sie darunter) und oben
// auf der Seite (--inputs-drop). Markup und Stile von index.html stehen dazu ohne Skripte in einem unsichtbaren Rahmen
// (die App liest und schreibt dort keinen Speicher), 1700 px breit, mit Breitbild; den Zoom setzt setZoomStyle wie in
// der App. Gleich wie in StatiCulator Web (dort heisst die Spalte .wide-figures).
export async function wideHeightChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position: absolute; left: -10000px; top: 0; width: 1700px; height: 900px; border: 0;';
  try {
    const html = await (await fetch('index.html', { cache: 'no-store' })).text();
    // ohne <script> und Modul-Vorladen (srcdoc löst Adressen wie tests.html auf, liegt im selben Ordner)
    frame.srcdoc = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<link rel="modulepreload"[^>]*>/gi, '');
    await new Promise((resolve) => { frame.onload = resolve; document.body.append(frame); });
    const doc = frame.contentDocument;
    const root = doc.documentElement;
    root.classList.add('wide');
    const maxHeight = (selector) => getComputedStyle(doc.querySelector(selector)).maxHeight;
    const sketch = {};
    for (const [label, zoom, drop] of [['90 %', 0.9, ''], ['100 %', 1, ''], ['110 %', 1.1, ''], ['100 %, oben auf der Seite (--inputs-drop 30 px)', 1, '30px']]) {
      setZoomStyle(root, zoom);
      if (drop) root.style.setProperty('--inputs-drop', drop);
      else root.style.removeProperty('--inputs-drop');
      const fig = maxHeight('.figure-col');
      const inputs = maxHeight('.inputs');
      sketch[label] = parseFloat(fig);
      add(fig === inputs && fig !== 'none', `${label}: Skizzen-Spalte ${fig}, Eingabe ${inputs}`);
    }
    add(sketch['90 %'] > sketch['100 %'] && sketch['100 %'] > sketch['110 %'] && sketch['100 %'] - sketch['100 %, oben auf der Seite (--inputs-drop 30 px)'] === 30,
      'Höhe in Pixeln der Seite folgt dem Zoom (bei A− höher, bei A+ niedriger) und ist oben auf der Seite kürzer');
  } catch (error) {
    add(false, `Rahmen mit index.html: ${error && error.message ? error.message : error}`);
  } finally {
    frame.remove();
  }
  return checks;
}

// Entf in der Skizze (Prüfrunde 05.12., BS-19): welche Lager und Lasten der Auswahl gelöscht werden (examples.js)
// V- und M-Fläche (shared/diagrams.js) wie StatiCulator Web (gleiche Erwartung): Schriftfaktor am Handy, der Kopf
// wächst mit (SC2-23), „V = 0 bei x“ auf Papierfarbe und im eigenen Feld
export function diagramChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const model = EXAMPLES.find((e) => e.id === 'dreieck').model;
  const result = solve(model);
  const forces = internalForces(result);
  const layout = computeLayout(result.resolved || resolveModel(model), 440);
  const plain = renderDiagrams(forces, layout, result, 2);
  add(plain === renderDiagrams(forces, layout, result, 2, { textScale: 1 }) && !plain.includes('dg-scaled'), 'Ohne Schriftfaktor (oder 1) wie bisher');
  const big = renderDiagrams(forces, layout, result, 2, { textScale: 1.4 });
  const sizes = (svg) => [...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
  const heights = (svg) => [...svg.matchAll(/viewBox="0 0 [\d.]+ ([\d.]+)"/g)].map((m) => Number(m[1]));
  add(Math.min(...sizes(big)) >= 14.7 - 1e-9 && Math.min(...sizes(plain)) === 10.5, `Faktor 1.4: kleinste Schrift ${Math.min(...sizes(big))} statt ${Math.min(...sizes(plain))} (bei 0.7-fach verkleinertem Bild rund 10 px)`);
  // Faktor 1.4: 1.4-fache Höhe und dazu der Kopf 18 · 1.4 = 25.2 (SC2-23), die Fläche beginnt um so viel tiefer
  const bases = (svg) => [...svg.matchAll(/data-base="([\d.]+)"/g)].map((m) => Number(m[1]));
  add(same(heights(big), heights(plain).map((h, i) => (i ? 294 + 26 : 294) + 25.2)) && big.includes('dg-scaled'), `Bild höher: ${heights(plain).join('/')} → ${heights(big).join('/')}, Klasse dg-scaled (CSS lässt den Untertitel dann in Ruhe)`);
  add(bases(big).length === 2 && bases(big).every((b, i) => Math.abs(b - (bases(plain)[i] * 1.4 + 25.2)) < 0.15), `Achse mit Faktor 1.4 tiefer: ${bases(plain).join('/')} → ${bases(big).join('/')}`);
  add(renderDiagrams(forces, layout, result, 2, { textScale: 3 }) === renderDiagrams(forces, layout, result, 2, { textScale: 1.7 }) && renderDiagrams(forces, layout, result, 2, { textScale: 0.5 }) === plain, 'Faktor begrenzt auf 1 bis 1.7 (shared/diagrams.js TEXT_SCALE_MAX)');
  const zero = plain.match(/<rect class="dg-paper"[^>]*\/><text[^>]*>V = 0 bei x = [^<]*<\/text>/);
  add(zero, `„V = 0 bei x“ auf einer Fläche in Papierfarbe${zero ? '' : ' – fehlt'}`);
  // „V = 0 bei x“ bleibt im Feld seiner Nullstelle: zwischen Punkt und Textanfang (Anker) liegt kein Lager
  let labels = 0;
  const astray = [];
  for (const e of EXAMPLES) {
    const r = solve(e.model);
    const f = r.ok ? internalForces(r) : null;
    if (!f || !f.ok) continue;
    const lay = computeLayout(r.resolved || resolveModel(e.model), 440);
    const supportX = r.reactions.map((s) => lay.X(s.x));
    const zeros = f.zeroCrossings.filter((z) => z.inSegment);
    for (const k of [1, 1.4]) {
      const svg = renderDiagrams(f, lay, r, 2, { textScale: k });
      for (const m of svg.matchAll(/<text x="([\d.-]+)"[^>]*>V = 0 bei x = ([^<]*)<\/text>/g)) {
        const z = zeros.find((c) => Math.abs(c.x - Number(m[2])) < 0.01);
        if (!z) continue;
        labels++;
        const dot = lay.X(z.x);
        const at = Number(m[1]);
        if (supportX.some((s) => (s - dot) * (s - at) < 0 && Math.abs(s - dot) > 0.5)) astray.push(`${e.id} (${k}) x = ${m[2]}`);
      }
    }
  }
  add(labels > 10 && !astray.length, `„V = 0 bei x“ im eigenen Feld, kein Lager zwischen Punkt und Text (${labels} Texte in allen Beispielen, Faktor 1 und 1.4)${astray.length ? ' – daneben: ' + astray.join(', ') : ''}`);
  return checks;
}

export function deleteChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const demo = EXAMPLES.find((e) => e.id === 'demo').model;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const plan = deletionPlan(demo, ['L:0', 'S:1', 'L:1', 'L:0']);
  add(same(plan.loads, [1, 0]) && same(plan.supports, [1]) && !plan.keptSupport, `Lasten und Lager der Auswahl, absteigend und ohne Doppel (Lasten ${plan.loads}, Lager ${plan.supports})`);
  const all = deletionPlan(demo, demo.supports.map((_, i) => `S:${i}`));
  add(same(all.supports, [2, 1]) && all.keptSupport, 'Alle Lager gewählt: das erste (A) bleibt stehen, mit Hinweis');
  const one = deletionPlan({ supports: [{ name: 'A' }], loads: [] }, ['S:0']);
  add(one.supports.length === 0 && one.keptSupport, 'Nur ein Lager: nichts gelöscht, Hinweis');
  const other = deletionPlan(demo, ['P:1', 'A:0', 'L:9', 'S:x', '']);
  add(other.loads.length === 0 && other.supports.length === 0 && !other.keptSupport, 'Trägerende, Achse, nicht vorhandene und kaputte Verweise: nichts');
  return checks;
}

// Lösungsweg, Schritt „Biegelinie“ (js/solution.js): dieselbe Grundlage wie das Bild der Biegelinie – mit eingeschalteter
// Bemessung das gewählte Profil, sonst E und I der Karte „Träger“ (BS-5); I und EI mit eigener Stellenregel (BS-23)
export function deflectionStepChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const example = EXAMPLES.find((e) => e.id === 'demo') || EXAMPLES[0];
  const model = { ...example.model, beam: { ...DEFAULT_BEAM, ...(example.model.beam || {}), I: 8360, E: 210000 } };
  const result = solve(model);
  const forces = internalForces(result);
  const stepOf = (html) => {
    const at = html.indexOf('Biegelinie<span class="sol-hint">');
    return at < 0 ? '' : html.slice(at);
  };
  const plain = stepOf(renderSolution(result, forces, 3, {}));
  add(plain.includes('Karte „Träger“'), 'Ohne Bemessung: Schritt nennt E und I der Karte „Träger“');
  add(plain.includes('8\\,360') && !plain.includes('8360.000') && plain.includes('210\\,000'),'I und E als ganze Zahl mit Tausenderabstand, nicht mit den 3 Dezimalen der Kräfte');
  const line = buildBeamLine(result, model);
  const basis = { w: line.line.max.w * 4, x: line.line.max.x, name: 'IPE 200 · S235', E: 210000, I: 2090, EI: line.EI / 4, selfWeight: 0.224 };
  const withProfile = stepOf(renderSolution(result, forces, 2, { deflection: basis }));
  const wmm = (line.line.max.w * 4 * 1000).toFixed(2);
  add(withProfile.includes('IPE 200 · S235') && withProfile.includes('2\\,090') && withProfile.includes('Eigengewicht g = 0.224'),
    'Mit Bemessung: Schritt nennt das gewählte Profil, sein I und das Eigengewicht');
  add(withProfile.includes(`w_{\\max} = ${wmm}`),`w_max wie im Bild der Biegelinie (${wmm} mm)`);
  add(sectionTex(8360) === '8\\,360' && sectionTex(53.8) === '53.8' && sectionTex(1.234) === '1.23' && sectionTex(0.0456) === '0.0456' && sectionTex(1234567) === '1\\,234\\,567',
    'Stellenregel: ab 100 ganze Zahl, darunter 3 gültige Stellen');
  return checks;
}
