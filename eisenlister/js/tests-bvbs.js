// Tests ABS-Datei (BVBS BF2D) und CSV
import { bf2dLine, checksum, listToBvbs, asciiField, geometryBlock } from './bvbs.js';
import { listToCsv } from './csv.js';
import { createModel, createPosition } from './model.js';

export function testGroups() {
  const checks = [];
  checks.push({ ok: checksum('abcde@C') === 78, text: 'Prüfsumme «abcde@C» = 78 (Beispiel der BVBS-Richtlinie)' });
  const line = bf2dLine({ projekt: 'TestPDF', plan: '417', index: 'a', pos: 1, lengthMm: 1000, stk: 10, kgPiece: 0.888, ds: 12, sorte: 'B500A', rollMm: 48, legs: [{ L: 400, A: 90 }, { L: 600, A: 0 }] });
  checks.push({ ok: line === 'BF2D@HjTestPDF@r417@ia@p1@l1000@n10@e0.888@d12@gB500A@s48@v@Gl400@w90@l600@w0@C72@', text: 'L-Form wie Beispiel 1 der Richtlinie, Prüfsumme 72' });
  checks.push({ ok: asciiField('Bügel @ Zürich') === 'Buegel   Zuerich' && asciiField('x'.repeat(50)).length === 30, text: 'nur ASCII, kein @, gekürzt' });

  const m = createModel();
  const l = m.projekt.listen[0];
  Object.assign(l, { listeNr: '50127-101.1', planNr: '50127-101', rev: 'b' });
  m.projekt.objekt = 'MFH Bellevue';
  l.positionen.push(createPosition({ pos: 3, stk: 20, ds: 14, form: { schenkel: [{ L: 4250, A: 0 }] } }));
  l.positionen.push(createPosition({ pos: 4, stk: 6, ds: 20, rolle: 'd1', form: { schenkel: [{ L: 150, A: 180 }, { L: 2000, A: -45.5 }, { L: 600, A: 0 }] }, bemerkung: 'a;b' }));
  const { text, notes } = listToBvbs(m);
  const rows = text.split('\r\n').filter(Boolean);
  checks.push({ ok: rows.length === 2 && text.endsWith('\r\n') && notes.length === 0, text: 'eine Zeile pro Position, CRLF' });
  checks.push({ ok: rows[0].startsWith('BF2D@Hj50127-101.1@r50127-101@ib@p3@l4250@n20@e5.143@d14@gB500B@s56@v@Gl4250@w0@C'), text: `gerader Stab: ${rows[0]}` });
  checks.push({ ok: rows[1].includes('@s300@') && rows[1].includes('Gl150@w180@l2000@w-45.5@l600@w0@'), text: 'd1 = 300 mm, Haken als Schenkel mit 180°, Winkel mit Vorzeichen und Dezimale' });
  checks.push({ ok: rows.every((r) => { const i = r.lastIndexOf('C'); return checksum(r.slice(0, i + 1)) === Number(r.slice(i + 1, -1)); }), text: 'Prüfsummen stimmen' });

  const csv = listToCsv(m);
  const lines = csv.slice(1).split('\r\n');
  checks.push({ ok: csv.startsWith('﻿Pos.;rev.;Stk.;Ø mm'), text: 'CSV mit BOM und Kopfzeile' });
  checks.push({ ok: lines[1] === '3;;20;14;B500B;4.25;85.00;102.85;425;;;Fix;', text: `CSV gerader Stab: ${lines[1]}` });
  checks.push({ ok: lines[2].endsWith(';15/180-200/-45.5-60;d1;frei;S;"a;b"'), text: 'CSV: Form als Text mit Winkeln, Rolle, SSHV-Figur und BG, Semikolon in Anführungszeichen' });
  // verschiedene Biegerollen: s = kleinste Rolle, grössere als Bogen r (Innenradius) mit gekürzten Geraden daneben
  const one = geometryBlock([{ L: 400, A: 90, R: 'd1' }, { L: 600, A: 0 }], 12, 'd3');
  checks.push({ ok: one.sMm === 180 && one.geo === 'l400@w90@l600@w0@' && one.arcs === 0, text: 'eine Biegung mit d1: s = 180, kein Bogen nötig' });
  const u = geometryBlock([{ L: 300, A: 90 }, { L: 400, A: 90, R: 'd1' }, { L: 300, A: 0 }], 12, 'd3');
  checks.push({ ok: u.sMm === 48 && u.geo === 'l300@w90@l298@w0@r90@w90@w0@l198@w0@' && u.arcs === 1, text: `U mit d3 und d1: s48, zweite Biegung als Bogen r90 (Anschnitt 102 mm) – ${u.geo}` });
  const cm = createModel();
  cm.projekt.listen[0].positionen.push(createPosition({ pos: 4, stk: 2, ds: 12, rolle: 'd3', form: { vorlage: null, params: null, schenkel: [{ L: 300, A: 90 }, { L: 400, A: 90, R: 'd1' }, { L: 300, A: 0 }] } }));
  const out = listToBvbs(cm);
  const ln = out.text.trim();
  checks.push({ ok: ln.includes('@s48@') && ln.includes('@r90@w90@w0@') && Number(/@C(\d+)@$/.exec(ln)[1]) === checksum(ln.slice(0, ln.lastIndexOf('@C') + 2)) && out.notes.some((n) => n.includes('Pos. 4') && n.includes('Bögen')), text: 'Liste mit verschiedenen Rollen: Bogen in der Zeile, Prüfsumme stimmt, Hinweis an den Nutzer' });
  return [{ title: 'ABS-Datei und CSV', checks }];
}
