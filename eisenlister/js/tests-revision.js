// Tests Revisionen: nächster Index, Stand einfrieren, Änderungen markieren, Zusammenfassung
import { nextRevIndex, revisionState, revisionSummary, createRevision, revMarkSvg, REV_MARK_PX } from './revision.js';
import { createModel, createPosition, sanitizeModel } from './model.js';
import { renderPrint } from './print.js';
import { listToCsv } from './csv.js';
import { templateData } from './xlsx-export.js';

const L = (a, b) => [{ L: a, A: 90 }, { L: b, A: 0 }];

export function testGroups() {
  const checks = [];
  checks.push({ ok: nextRevIndex('') === 'a' && nextRevIndex('a') === 'b' && nextRevIndex('z') === 'aa' && nextRevIndex('ab') === 'ac' && nextRevIndex('3') === '4' && nextRevIndex('B') === 'C' && nextRevIndex('–') === 'a' && nextRevIndex('x?') === 'a', text: 'nächste Revision: – → a → b … z → aa, 3 → 4, B → C' });

  const m = createModel();
  const l = m.projekt.listen[0];
  l.positionen.push(
    createPosition({ pos: 1, stk: 2, ds: 12, form: { vorlage: null, params: null, schenkel: L(400, 600) } }),
    createPosition({ pos: 2, stk: 4, ds: 10, form: { vorlage: null, params: null, schenkel: L(300, 300) } }),
    createPosition({ pos: 3, stk: 6, ds: 8, form: { vorlage: null, params: null, schenkel: [{ L: 3000, A: 0 }] } }),
  );
  l.zubehoer.push({ id: 'dk1', art: 'DK ohne Fuss', hoehe: 180, stk: 20, bemerkung: '' });
  const [p1, p2, p3] = l.positionen;
  checks.push({ ok: revisionState(l).marks.size === 0 && revisionState(l).current === null, text: 'ohne Revision: keine Markierung' });

  // Revision a: Stand einfrieren, dann Pos. 2 ändern, Pos. 4 neu, Pos. 3 löschen, Reihenfolge tauschen
  l.revisionen.push(createRevision(l, { index: 'a', datum: '01.12.2026', text: 'Decke verstärkt' }));
  checks.push({ ok: l.revisionen[0].basis.positionen.length === 3 && l.revisionen[0].basis.positionen !== l.positionen, text: 'Revision a friert den Stand ein (Kopie, nicht dieselben Objekte)' });
  p2.stk = 8;
  l.positionen.push(createPosition({ pos: 4, stk: 2, ds: 14, form: { vorlage: null, params: null, schenkel: [{ L: 5000, A: 0 }] } }));
  l.positionen.splice(l.positionen.indexOf(p3), 1);
  l.positionen.reverse();
  let st = revisionState(l);
  const p4 = l.positionen.find((p) => p.pos === 4);
  checks.push({ ok: st.marks.get(p2.id) === 'a' && st.marks.get(p4.id) === 'a' && !st.marks.has(p1.id), text: 'rev. a: geänderte und neue Position markiert, unveränderte nicht (auch nach Umsortieren)' });
  checks.push({ ok: st.perRev[0].changed.join() === '2' && st.perRev[0].added.join() === '4' && st.perRev[0].removed.join() === '3' && st.current === 'a', text: 'rev. a: geändert 2, neu 4, entfällt 3' });
  checks.push({ ok: revisionSummary(st.perRev[0]) === 'geändert Pos. 2 · neu Pos. 4 · entfällt Pos. 3', text: `Zusammenfassung: «${revisionSummary(st.perRev[0])}»` });

  // Revision b: nur eine Biegerolle von Pos. 1 und ein Distanzkorb ändern sich
  l.revisionen.push(createRevision(l, { index: 'b' }));
  p1.form.schenkel[0].R = 'd1';
  l.zubehoer[0].stk = 30;
  st = revisionState(l);
  checks.push({ ok: st.marks.get(p1.id) === 'b' && st.marks.get(p2.id) === 'a' && st.marks.get(p4.id) === 'a', text: 'rev. b: Pos. 1 (andere Biegerolle) mit b, die Änderungen aus a bleiben mit a markiert' });
  checks.push({ ok: st.perRev[0].changed.join() === '2' && st.perRev[1].changed.join() === '1' && st.perRev[1].acc === 1 && st.accMarks.get('dk1') === 'b', text: 'jede Revision vergleicht mit dem Stand davor; Distanzkörbe zählen mit' });
  checks.push({ ok: revisionSummary({ changed: [], added: [], removed: [], acc: 0 }) === 'keine Änderung an Positionen' && revisionSummary({ changed: Array.from({ length: 20 }, (_, i) => i + 1), added: [], removed: [], acc: 0 }, 5).endsWith('… (20 Pos.)'), text: 'Zusammenfassung ohne Änderung bzw. mit vielen Positionen gekürzt' });

  // Speichern/Laden: ids und Stände bleiben, Markierungen gleich
  const back = sanitizeModel(JSON.parse(JSON.stringify(m))).projekt.listen[0];
  const st2 = revisionState(back);
  checks.push({ ok: back.revisionen.length === 2 && back.revisionen[1].index === 'b' && st2.marks.get(p1.id) === 'b' && st2.marks.get(p2.id) === 'a', text: 'Revisionen überstehen Speichern und Öffnen (ids bleiben)' });
  checks.push({ ok: sanitizeModel({ projekt: { listen: [{ revisionen: [{ index: 'a<x>'.repeat(5), basis: 'kaputt' }] }] } }).projekt.listen[0].revisionen[0].basis.positionen.length === 0, text: 'kaputte Revision: leerer Stand, Index gekürzt' });
  // gelöschte Revision b: die Änderungen danach gehören zu a
  back.revisionen.pop();
  checks.push({ ok: revisionState(back).marks.get(p1.id) === 'a', text: 'letzte Revision entfernt: ihre Änderungen zählen zur vorherigen' });
  checks.push({ ok: revMarkSvg('b').includes('>b</text>') && !revMarkSvg('<s>').includes('<s>'), text: 'Revisionsdreieck als SVG, Text maskiert' });
  // Bildschirm (Liste, Revisionstabelle): das Dreieck wächst, bis der Buchstabe mindestens 11 px misst
  // (Schrift in der viewBox 20 breit × Breite / 20); der Druck (mm) behält seine Grösse
  const markPx = (svg) => Number(/font-size="([\d.]+)"/.exec(svg)[1]) * Number(/width="([\d.]+)"/.exec(svg)[1]) / Number(/viewBox="[-\d.]+ 0 ([\d.]+)/.exec(svg)[1]);
  const marks = ['a', 'B', 'aa', '12', '2026', '2026a'].map((t) => [t, markPx(revMarkSvg(t, { size: 15, minPx: REV_MARK_PX })), markPx(revMarkSvg(t, { size: 17, minPx: REV_MARK_PX }))]);
  const druck = revMarkSvg('a', { size: 4.2, unit: 'mm', color: '#000', minPx: REV_MARK_PX });
  checks.push({ ok: REV_MARK_PX >= 11 && marks.every(([, a, b]) => a >= 11 && b >= 11 && a < 11.1) && markPx(revMarkSvg('a', { size: 15 })) < 11 && druck.includes('width="4.2mm"'), text: `Revisionszeichen am Bildschirm: Buchstabe mindestens 11 px (${marks.map(([t, a]) => `${t} ${a.toFixed(1)}`).join(', ')}), ohne minPx und im Druck wie bisher` });

  // Ä-3: langer Index («2026a», bis 8 Zeichen erlaubt) – das Dreieck bleibt so gross wie bei einem Buchstaben, der Text
  // läuft seitlich hinaus (bisher 50 px gross, Zeilen dreimal so hoch)
  const dims = (svg) => [Number(/ width="([\d.]+)"/.exec(svg)[1]), Number(/ height="([\d.]+)"/.exec(svg)[1])];
  const one = dims(revMarkSvg('a', { size: 15, minPx: REV_MARK_PX }));
  const long = ['ab', '10', '2026', '2026a'].map((t) => [t, ...dims(revMarkSvg(t, { size: 15, minPx: REV_MARK_PX }))]);
  checks.push({ ok: long.every(([, w, h]) => h === one[1] && w >= one[0] && w <= 36) && /M[\d.]+ [\d.]+ L10 1.2/.test(revMarkSvg('2026a', { size: 15, minPx: REV_MARK_PX })), text: `Revisionsdreieck mit langem Index gleich hoch wie mit einem Buchstaben (${one[1]} px), höchstens 36 px breit: ${long.map(([t, w]) => `${t} ${w}`).join(', ')}` });

  // Ausgaben: Druck, CSV, Excel-Daten
  const html = renderPrint(m);
  checks.push({ ok: html.includes('class="pp-revs"') && html.includes('Decke verstärkt') && html.includes('entfällt Pos. 3'), text: 'Druck: Revisionstabelle auf dem Deckblatt mit Text und Zusammenfassung' });
  checks.push({ ok: (html.match(/<td class="c strong">\d+<svg class="rev-mark"/g) || []).length === 3, text: 'Druck: Dreieck an den 3 geänderten bzw. neuen Positionen' });
  const csv = listToCsv(m).slice(1).split('\r\n');
  const row1 = csv.find((r) => r.startsWith('1;'));
  checks.push({ ok: csv[0].startsWith('Pos.;rev.;') && row1.startsWith('1;b;'), text: `CSV: Spalte rev. mit der letzten Änderung (${row1.slice(0, 10)}…)` });
  const data = templateData(m, {});
  const r1 = data.loops.ROW.find((r) => r.POS === 1);
  checks.push({ ok: r1.POS_REV === 'b' && r1.REV_MARK === 'rev. b' && data.loops.REVISION.length === 2 && data.loops.REVISION[0].REV_TEXT === 'Decke verstärkt' && data.header.REV_AENDERUNG.includes('geändert Pos. 1'), text: 'Excel: {{POS_REV}}, {{REV_MARK}}, Schleife {{#REVISION}} und Kopfwerte der letzten Revision' });
  return [{ title: 'Revisionen', checks }];
}
