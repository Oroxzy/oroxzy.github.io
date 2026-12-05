// Tests ABS-Datei (BVBS BF2D) und CSV
import { bf2dLine, bfmaLine, barBlock, checksum, listToBvbs, asciiField, geometryBlock } from './bvbs.js';
import { listToCsv } from './csv.js';
import { createModel, createPosition } from './model.js';
import { createMatte, sanitizeMatte } from './matten.js';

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
  return [{ title: 'ABS-Datei und CSV', checks }, { title: 'ABS-Datei: Matten (BFMA)', checks: matChecks() }];
}

function matChecks() {
  const checks = [];
  // Prüfsummen der drei Mattenbeispiele der BVBS-Richtlinie 3.1 (Lagermatte, Listenmatte, gebogene Listenmatte)
  const ex = [
    ['BFMA@HjTestPDF@r417@ia@p1@l4000@n10@e35.28@gB500A@s48@mQ257@b2150@v@C', 68],
    ['BFMA@HjTestPDF@r417@ia@p1@l5000@n10@e36.695@gB500A@s48@mZMPDF@b3000@v@Yd6d@x175;175@y600;600@l4400;4400@e25,1;250,1@Yd6d@x700;700@y0;0@l5000;5000@e250,9@Xd5@x500@y250@l2500@e250,1@Xd5@x0@y750@l3000@e250,16@C', 68],
    ['BFMA@HjTestPDF@r417@ia@p1@l5000@n10@e36.695@gB500A@s48@mZMPDF@b3000@v@Gyl200@w-90@l2000@w90@l600@w90@l2000@w-90@l200@w0@Yd6d@x175;175@y600;600@l4400;4400@e25,1;250,1@Yd6d@x700;700@y0;0@l5000;5000@e250,9@Xd5@x500@y250@l2500@e250,1@Xd5@x0@y750@l3000@e250,16@C', 73],
  ];
  checks.push({ ok: ex.every(([s, c]) => checksum(s) === c), text: 'Prüfsummen der Mattenbeispiele der Richtlinie: 68, 68, 73' });
  checks.push({ ok: barBlock('X', 6, 100, 500, 2500, 8, 400) === 'Xd6@x100@y500@l2500@e400,7@' && barBlock('Y', 6.5, 50, 0, 3000, 1, 150) === 'Yd6.5@x50@y0@l3000@e@', text: 'Stabblock wie im Beispiel der Richtlinie (8 Stäbe = 7 Abstände), ein Stab ohne Abstand' });
  const stock = bfmaLine({ projekt: 'TestPDF', plan: '417', index: 'a', pos: 1, lengthMm: 4000, widthMm: 2150, stk: 10, kgPiece: 35.28, sorte: 'B500A', typ: 'Q 257' });
  checks.push({ ok: stock.startsWith('BFMA@HjTestPDF@r417@ia@p1@l4000@n10@e35.28@gB500A@s@mQ257@b2150@v@C') && checksum(stock.slice(0, stock.lastIndexOf('C') + 1)) === Number(stock.slice(stock.lastIndexOf('C') + 1, -1)), text: 'Lagermatte: Kopf wie Beispiel 1 (ohne d, Typ ohne Leerzeichen, flach: s leer), Prüfsumme stimmt' });

  const m = createModel();
  const l = m.projekt.listen[0];
  Object.assign(l, { art: 'matten', sorte: 'B500A', listeNr: 'M-7', planNr: '417', rev: 'a' });
  l.matten = [
    sanitizeMatte(createMatte({ pos: 1, stk: 4, L: 2400 }), 0),
    sanitizeMatte({ pos: 2, stk: 3, art: 'liste', L: 4800, B: 2350, laengs: { ds: 8, e: 150 }, quer: { ds: 6.5, e: 200 } }, 1),
    sanitizeMatte({ pos: 3, stk: 1, art: 'lager', katalog: 'HX257.51', L: 5100, B: 2100 }, 2),
  ];
  const { text, notes } = listToBvbs(m);
  const rows = text.split('\r\n').filter(Boolean);
  checks.push({ ok: rows.length === 3 && text.endsWith('\r\n') && rows.every((r) => r.startsWith('BFMA@HjM-7@r417@ia@')), text: 'Mattenliste: eine BFMA-Zeile pro Matte' });
  checks.push({ ok: rows[0].includes('@p1@l2400@n4@e14.496@gB500A@s@mK188@b2000@v@C'), text: `Zuschnitt K 188: Mass 2.40 × 2.00, Gewicht nach Fläche, keine Stäbe – ${rows[0]}` });
  checks.push({ ok: rows[1].includes('@mLM2@b2350@v@Yd8@x50@y0@l4800@e150,15@Xd6.5@x0@y100@l2350@e200,23@C'), text: 'Listenmatte: 16 Längsstäbe (Y) ab x50, 24 Querstäbe (X) ab y100' });
  checks.push({ ok: rows[2].includes('@gB500B@s@mHX257.51@b2100@'), text: 'HX-Matte mit ihrer eigenen Sorte B500B' });
  checks.push({ ok: rows.every((r) => { const i = r.lastIndexOf('C'); return checksum(r.slice(0, i + 1)) === Number(r.slice(i + 1, -1)); }), text: 'Prüfsummen der Mattenzeilen stimmen' });
  checks.push({ ok: notes.length === 2 && notes[0].includes('Lagermatten') && notes[1].includes('LM'), text: 'Hinweise zu Lager- und Listenmatten' });
  return checks;
}
