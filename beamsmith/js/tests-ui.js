// Tests der Bedienung, soweit ohne Browser prüfbar: Dateien und Links öffnen (js/file-check.js), Foto-Import
// (js/photo-task.js), Breitbild (js/wide.js)
import { parseFileText, looksLikeModel, staticulatorLosses, supportHeight } from './file-check.js';
import { emptyModel, EXAMPLES } from './examples.js';
import { toDesktopFile } from './desktop-file.js';
import { isPhotoTask, photoTaskModel } from './photo-task.js';
import { solve, DEFAULT_BEAM } from './statik.js';
import { SPLIT_MIN, SPLIT_MAX, SPLIT_DEFAULT, SPLIT_STEP, SPLIT_GRIP, SPLIT_GAP, splitValue, clampSplit, splitShares, splitRatioAt, stepSplit } from './wide.js';

export function uiFileChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });

  // Byte-Order-Mark und Leerraum vorne (Desktop-App, Windows-Editoren)
  let parsed = null;
  try { parsed = parseFileText('﻿  \n{"format":"BeamSmithXojo","version":1}'); } catch (error) { parsed = null; }
  add(parsed && parsed.format === 'BeamSmithXojo', 'Datei mit Byte-Order-Mark und Leerraum vorne wird gelesen');

  // kein System: {} , [] , {"v":1} (Link ohne Modell), null, Text – werden abgelehnt statt als leeres System geöffnet
  add(!looksLikeModel({}) && !looksLikeModel([]) && !looksLikeModel({ v: 1 }) && !looksLikeModel(null) && !looksLikeModel('x'),
    'Kein System: {}, [], {"v":1}, null und Text werden abgelehnt');
  add(looksLikeModel(emptyModel()) && EXAMPLES.every((e) => looksLikeModel(e.model)), 'Neu und alle Beispiele gelten als System');
  add(looksLikeModel(toDesktopFile({ ...emptyModel(), beam: { E: 210000, I: 8360, A: 53.8 } })), 'Desktop-Datei (.bmxj) gilt als System');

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
  return checks;
}
