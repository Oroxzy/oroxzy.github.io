// Tests der Bedienung, soweit ohne Browser prüfbar: Dateien und Links öffnen (js/file-check.js)
import { parseFileText, looksLikeModel, staticulatorLosses } from './file-check.js';
import { emptyModel, EXAMPLES } from './examples.js';
import { toDesktopFile } from './desktop-file.js';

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
  add(lost.length === 3, `StatiCulator-Datei: drei Hinweise (Achse, Horizontallasten, Lagerhöhe) – ${lost.join(' | ')}`);
  add(lost.some((t) => t.includes('Horizontallasten H_1, H2')), 'Horizontallasten mit ihren Namen (eigener Name bzw. H1, H2 …)');
  add(lost.some((t) => t.includes('Lager A')) && !lost.some((t) => t.includes('Lager A, B')), 'Höhe nur von Lager A (B liegt auf der Achse)');
  add(lost.some((t) => t.includes('Trägerachse')), 'Knick der Achse wird genannt');
  // Lager auf einer schrägen Achse mit z genau auf der Achse: keine Stütze
  add(!staticulatorLosses({ axis: [{ x: 0, z: 0 }, { x: 4, z: 0 }], supports: [{ x: 2, z: 0 }], loads: [] }).length, 'Lager mit z auf der Achse: kein Hinweis');
  // eigene Dateien und Beispiele: nichts fällt weg
  add(EXAMPLES.every((e) => !staticulatorLosses(e.model).length), 'Beispiele von BeamSmith: kein Hinweis');
  const many = { axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], supports: [{ x: 0 }, { x: 6 }], loads: Array.from({ length: 600 }, () => ({ kind: 'F', dir: 'down', value: 1, x: 3 })) };
  add(staticulatorLosses(many).some((t) => t.includes('512')), 'Mehr als 512 Lasten: Hinweis, dass nur 512 übernommen werden');
  return checks;
}
