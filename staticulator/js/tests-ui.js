// Tests der Bedienung, soweit ohne Browser prüfbar: Dateien und Links öffnen (js/file-check.js), Foto-Import
// (js/photo-task.js)
import { parseFileText, looksLikeModel, beamSmithFile } from './file-check.js';
import { emptyModel, EXAMPLES } from './examples.js';
import { isPhotoTask, photoTaskModel } from './photo-task.js';
import { solve } from './statik.js';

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
