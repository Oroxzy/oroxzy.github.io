// Beispielliste von Eisenlister Web: alle Formen der Palette, eine freie Form, Sonderfälle (Biegerolle d1, eigene
// Rolle einer Biegung, Haken), Distanzkörbe, Bemerkung und eine Revision – zum Kennenlernen und um Druck, Excel
// und ABS-Datei in einem Zug zu prüfen. Alle Angaben sind erfunden.
import { createModel, createPosition, createListe, newId, sanitizeModel } from './model.js';
import { templateById, toSchenkel, defaultParams } from './shapes.js';
import { createRevision } from './revision.js';

const fromTemplate = (id, params = {}) => {
  const tpl = templateById(id);
  const p = { ...defaultParams(tpl), ...params };
  return { vorlage: tpl.id, params: p, schenkel: toSchenkel(tpl, p) };
};

export function exampleModel({ today = '' } = {}) {
  const m = createModel();
  m.projekt.objekt = 'Beispiel: MFH Sonnenhalde';
  m.projekt.adresse = 'Musterweg 1, 8000 Musterstadt';
  m.projekt.verfasser = 'Ingenieurbüro Beispiel\nMusterweg 10\n8000 Musterstadt';
  m.projekt.unternehmer = 'Bauunternehmung Beispiel\n8000 Musterstadt';
  const l = createListe({
    listeNr: 'B-001.1', planNr: 'B-101', bauteil: 'Decke über EG, 1. Etappe', sorte: 'B500B',
    gez: 'ab', gepr: 'cd', datum: today || '01.12.2026', liefertermin: 'nach Abruf', beton: '6.2×4.6×0.24',
    bemerkung: 'Beispielliste zum Kennenlernen – alle Angaben sind erfunden.\nUntere Lage zuerst liefern.',
  });
  m.projekt.listen[0] = l;
  const add = (stk, ds, form, extra = {}) => l.positionen.push(createPosition({ id: newId(), pos: l.positionen.length + 1, stk, ds, form, ...extra }));

  add(40, 12, fromTemplate('gerade', { A: 6200 }), { bemerkung: 'untere Lage, e = 15 cm' });
  add(38, 10, fromTemplate('gerade', { A: 5400 }), { bemerkung: 'obere Lage' });
  add(24, 12, fromTemplate('winkel90', { A: 1200, B: 400 }), { bemerkung: 'Randabschluss' });
  add(12, 14, fromTemplate('winkel', { A: 1500, B: 600, α: 45 }));
  add(30, 10, fromTemplate('u', { A: 400, B: 250, C: 400 }), { bemerkung: 'Randbügel' });
  add(8, 16, fromTemplate('z', { A: 400, B: 300, C: 400 }));
  add(6, 14, fromTemplate('kroepfung', { A: 1800, B: 400, C: 1600, α: 45 }), { rolle: 'd1', bemerkung: 'Wandanschluss' });
  add(60, 8, fromTemplate('buegel135', { A: 250, B: 450, H: 100 }), { bemerkung: 'Unterzug' });
  add(20, 8, fromTemplate('buegel90', { A: 200, B: 300, H: 80 }));
  add(16, 12, fromTemplate('haken1', { A: 2500, H: 150, α: 180 }));
  add(10, 14, fromTemplate('haken2', { A: 3000, H: 180, α: 135 }));
  add(14, 10, fromTemplate('schlaufe', { A: 900, B: 900 }));
  add(50, 10, fromTemplate('stuetzbuegel', { F: 150, H: 180, T: 200 }), { bemerkung: 'Stützkörbe obere Lage' });
  // freie Form mit eigener Biegerolle an der zweiten Biegung (Sonderfall, Bearbeitungsgrad S)
  add(4, 16, { vorlage: null, params: null, schenkel: [{ L: 600, A: 90 }, { L: 800, A: 45, R: 'd1' }, { L: 1200, A: -45 }, { L: 500, A: 0 }] }, { bemerkung: 'Sonderform' });

  l.zubehoer.push(
    { id: newId(), art: 'DK ohne Fuss', hoehe: 120, stk: 40, bemerkung: 'untere Lage' },
    { id: newId(), art: 'DK mit Fuss', hoehe: 180, stk: 20, bemerkung: '' },
  );

  // Revision a: Stand festhalten, dann eine Stückzahl ändern und eine Position ergänzen
  l.revisionen.push(createRevision(l, { id: newId(), index: 'a', datum: today || '01.12.2026', text: 'Aussparung Treppe', gez: 'ab' }));
  l.rev = 'a';
  l.positionen[0].stk = 36;
  l.positionen[0].bemerkung = 'untere Lage, e = 15 cm, ohne Treppenloch';
  add(8, 12, fromTemplate('winkel90', { A: 900, B: 350 }), { bemerkung: 'Wechsel Treppenloch' });
  return sanitizeModel(m);
}
