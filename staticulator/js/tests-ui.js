// Tests der Bedienung, soweit ohne Browser prüfbar: Dateien und Links öffnen (js/file-check.js), Foto-Import
// (js/photo-task.js), Griff des Breitbilds (js/wide.js)
import { parseFileText, looksLikeModel, beamSmithFile } from './file-check.js';
import { emptyModel, EXAMPLES } from './examples.js';
import { isPhotoTask, photoTaskModel } from './photo-task.js';
import { solve } from './statik.js';
import { splitValue, clampSplit, splitShares, splitRatioAt, stepSplit, SPLIT_MIN, SPLIT_MAX, SPLIT_DEFAULT, SPLIT_GRIP, SPLIT_GAP } from './wide.js';

// Breitbild (js/wide.js): Anteil der Skizze zwischen 25 und 75 %, gespeicherte Werte prüfen, Pfeiltasten, Zeiger
export function wideChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const near = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-9;
  add(SPLIT_MIN === 0.25 && SPLIT_MAX === 0.75 && SPLIT_DEFAULT === 0.5, 'Grenzen 25 % und 75 %, Standard halb und halb (gleich wie im Skript im Kopf von index.html)');
  add([null, undefined, '', 'abc', true, NaN, Infinity, 0, 0.2499, 0.7501, 1, -0.5].every((v) => splitValue(v) === null),
    'Ungültige gespeicherte Anteile (leer, Text, ausserhalb 25–75 %) gelten als Standard');
  add(splitValue('0.25') === 0.25 && splitValue(0.75) === 0.75 && splitValue('0.412') === 0.412, 'Gültige Anteile, auch als Text aus dem Speicher, bleiben genau');
  add(clampSplit(0.1) === SPLIT_MIN && clampSplit(0.9) === SPLIT_MAX && clampSplit(0.4) === 0.4 && clampSplit(-Infinity) === SPLIT_MIN,
    'Begrenzen auf 25–75 %');
  const shares = splitShares(0.4);
  add(shares && shares.sketch === '40.0fr' && shares.results === '60.0fr' && splitShares('x') === null && splitShares(0.8) === null,
    'Spaltenanteile 40.0fr / 60.0fr (Summe über 1fr), ungültig: keine');
  // Raster 1000 CSS-px ab x = 500: Griff mittig unter dem Zeiger, Platz für die Spalten 1000 − 20 − 2·6
  add(SPLIT_GRIP === 20 && SPLIT_GAP === 6, 'Griff 20 px, Abstände je 6 px (wie Eisenlister und css/staticulator.css)');
  add(splitRatioAt(500 + 16 + 484, { left: 500, width: 1000, cssWidth: 1000 }) === 0.5, 'Griffmitte 16 px nach dem Ende der Skizze, Platz 968 px: halb und halb');
  const avail = 1000 - SPLIT_GRIP - 2 * SPLIT_GAP;
  const at = (r, zoom = 1) => 500 + (SPLIT_GRIP / 2 + SPLIT_GAP + r * avail) * zoom;
  add(near(splitRatioAt(at(0.5), { left: 500, width: 1000, cssWidth: 1000 }), 0.5)
    && near(splitRatioAt(at(0.62), { left: 500, width: 1000, cssWidth: 1000 }), 0.62),
    'Zeiger auf dem Griff: Anteil 50 % bzw. 62 %');
  add(near(splitRatioAt(at(0.4, 1.2), { left: 500, width: 1200, cssWidth: 1000 }), 0.4), 'Mit Schrift-Zoom 120 %: Anteil aus CSS-Pixeln (40 %)');
  add(splitRatioAt(0, { left: 500, width: 1000, cssWidth: 1000 }) === SPLIT_MIN && splitRatioAt(5000, { left: 500, width: 1000, cssWidth: 1000 }) === SPLIT_MAX,
    'Zeiger weit links oder rechts: 25 % bzw. 75 %');
  add(splitRatioAt(700, { left: 500, width: 0, cssWidth: 0 }) === SPLIT_DEFAULT, 'Raster ohne Breite (ausgeblendet): Standard');
  add(stepSplit(null, 1) === 0.53 && stepSplit(null, -1) === 0.47 && stepSplit('0.6', 1) === 0.63, 'Pfeiltasten: 3 % je Schritt, ohne gespeicherten Anteil ab 50 %');
  let r = SPLIT_DEFAULT;
  for (let i = 0; i < 3; i++) r = stepSplit(r, 1);
  add(r === 0.59, `Drei Schritte nach rechts: genau 0.59 (ohne Rundungsreste, ${r})`);
  add(stepSplit(0.74, 1) === SPLIT_MAX && stepSplit(0.26, -1) === SPLIT_MIN && stepSplit(SPLIT_MAX, 1) === SPLIT_MAX, 'Pfeiltasten bleiben in 25–75 %');
  return checks;
}

export function uiFileChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });

  let parsed = null;
  try { parsed = parseFileText('﻿  \n{"app":"StatiCulator Web","v":1}'); } catch (error) { parsed = null; }
  add(parsed && parsed.app === 'StatiCulator Web', 'Datei mit Byte-Order-Mark und Leerraum vorne wird gelesen');

  add(!looksLikeModel({}) && !looksLikeModel([]) && !looksLikeModel({ v: 1 }) && !looksLikeModel(null) && !looksLikeModel('x'),
    'Kein System: {}, [], {"v":1}, null und Text werden abgelehnt');
  add(looksLikeModel(emptyModel()) && EXAMPLES.every((e) => looksLikeModel(e.model)), 'Neu und alle Beispiele gelten als System');

  // eigene Dateien sind keine BeamSmith-Dateien
  add(EXAMPLES.every((e) => beamSmithFile({ app: 'StatiCulator Web', v: 1, model: e.model }) === null), 'StatiCulator-Dateien: nicht als BeamSmith erkannt');

  // BeamSmith Web: Desktop-Format mit web.model
  const bsFile = (supports, beam = {}) => ({
    format: 'BeamSmithXojo', version: 1, length: 6, supports: supports.map((s) => ({ kind: s.type === 'einspannung' ? 0 : s.type === 'fest' ? 1 : 2, position: s.x })), loads: [],
    web: { app: 'BeamSmith Web', v: 1, model: { title: 'Aus BeamSmith', axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], beam, supports, loads: [{ kind: 'F', dir: 'down', value: 10, x: 3, z: null, name: '' }], pivot: 'B' } },
  });
  const two = beamSmithFile(bsFile([{ name: 'A', type: 'fest', x: 0 }, { name: 'B', type: 'rolle', x: 6 }], { selfWeight: true, g: 0.3, profile: 'IPE 200' }));
  add(two && two.model && two.model.supports.length === 2 && two.model.loads.length === 1 && two.model.title === 'Aus BeamSmith', 'BeamSmith-Datei mit zwei Lagern wird übernommen');
  add(two && two.notes.join(',') === 'Eigengewicht g,Profil IPE 200', 'BeamSmith-Datei: Eigengewicht und Profil als Hinweis (nicht übernommen)');
  const three = beamSmithFile(bsFile([{ type: 'fest', x: 0 }, { type: 'rolle', x: 3 }, { type: 'rolle', x: 6 }]));
  add(three && !three.model && /3 Lagern.*BeamSmith Web öffnen/.test(three.message), 'BeamSmith-Datei mit drei Lagern: Meldung statt Unsinn');
  const clamped = beamSmithFile(bsFile([{ type: 'einspannung', x: 0 }, { type: 'rolle', x: 6 }]));
  add(clamped && !clamped.model && /Einspannung/.test(clamped.message), 'BeamSmith-Datei mit Einspannung: Meldung statt Unsinn');
  const desktop = beamSmithFile({ format: 'BeamSmithXojo', version: 1, length: 6, supports: [{ kind: 1, position: 0 }, { kind: 2, position: 6 }], loads: [] });
  add(desktop && !desktop.model && /Desktop-App/.test(desktop.message), 'Datei der BeamSmith-Desktop-App: Meldung statt Unsinn');
  const desktopNoFormat = beamSmithFile({ length: 6, supports: [{ kind: 1, position: 0 }], loads: [] });
  add(desktopNoFormat && /Desktop-App/.test(desktopNoFormat.message), 'Desktop-Datei ohne „format“ (nur kind/position) wird erkannt');
  return checks;
}

// Foto-Import (js/photo-task.js): Antwort des Foto-Workers ohne Netz ins System übernehmen und nachrechnen
export function photoTaskChecks() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const close = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-6;
  add(isPhotoTask({ axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }] }) && !isPhotoTask({ axis: [{ x: 0, z: 0 }] }) && !isPhotoTask({}) && !isPhotoTask(null),
    'Trägeraufgabe nur mit einer Achse aus mindestens zwei Punkten');
  // Kragarmträger mit Gleich- und Horizontallast, wie ihn der Worker liefert (worker/src/prompt.js, TASK_SCHEMA)
  const answer = {
    erkannt: true, title: '  Aufgabe 1 – Kragarm  ',
    axis: [{ x: 0, z: 0 }, { x: 8, z: 0 }],
    supports: [{ type: 'fest', x: 0, z: null }, { type: 'rolle', x: 6, z: null }],
    loads: [{ kind: 'q', name: 'q', dir: 'down', value: 5, value2: null, x1: 0, x2: 8 }, { kind: 'F', name: 'H', dir: 'left', value: 3, x: 8, z: null }],
    hinweise: [],
  };
  const { model, lost } = photoTaskModel(answer);
  add(model.title === 'Aufgabe 1 – Kragarm' && model.pivot === 'B' && model.axis === answer.axis && model.supports === answer.supports && model.loads === answer.loads && !lost.length,
    'Titel getrimmt, Achse, Lager und Lasten unverändert, Drehpunkt B');
  add(photoTaskModel({ ...answer, title: '' }).model.title === 'Aufgabe aus Foto', 'Ohne Titel: „Aufgabe aus Foto“');
  const named = { ...model, supports: model.supports.map((s, i) => ({ ...s, name: 'AB'[i] })) };
  const result = solve(named);
  // ΣM um A: B · 6 = 40 · 4 → B = 26.67 kN, A = 40 − 26.67 = 13.33 kN, A_x = 3 kN (gegen die Horizontallast)
  const byName = (name) => (result.ok ? result.reactions.find((r) => r.name === name) : {}) || {};
  add(result.ok && close(byName('B').Rz, 80 / 3) && close(byName('A').Rz, 40 / 3) && close(Math.abs(byName('A').Rx), 3),
    `Nachgerechnet: A_z = 13.33 kN, B_z = 26.67 kN, |A_x| = 3 kN${result.ok ? '' : ` (${result.error})`}`);
  return checks;
}
