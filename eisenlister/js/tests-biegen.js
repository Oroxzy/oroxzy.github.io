// Tests gebogene Matten: Biegung bereinigen, Länge bzw. Breite aus den Schenkeln, Schnellformen, Prüfungen,
// Zeichnung, Druck, CSV, Excel und ABS-Datei (BVBS-Biegeblock Gy / Gx)
import { sanitizeMatte, sanitizeBiegung, biegeForm, biegeSumme, biegeDs, biegeText, biegeStellen, checkMatte, matteFigures, matteText, withKatalog, BIEGE_MAX } from './matten.js';
import { matteSvg, matteZoomSvg, biegeProfilSvg } from './matten-svg.js';
import { createModel, createPosition, sanitizeModel } from './model.js';
import { renderPrint } from './print.js';
import { listToCsv } from './csv.js';
import { listToBvbs, bfmaLine } from './bvbs.js';
import { mattenTemplateData } from './xlsx-export.js';
import { revisionState, createRevision } from './revision.js';

const liste = (o, i = 0) => sanitizeMatte({ art: 'liste', laengs: { ds: 8, e: 150 }, quer: { ds: 8, e: 150 }, ...o }, i);
const U = (a, b) => [{ L: a, A: 90 }, { L: b, A: 90 }, { L: a, A: 0 }];

export function testGroups() {
  const checks = [];

  // Bereinigen
  checks.push({ ok: sanitizeBiegung(null) === null && sanitizeBiegung({ stab: 'schraeg', schenkel: U(300, 2000) }) === null && sanitizeBiegung({ stab: 'laengs', schenkel: [{ L: 3000, A: 0 }] }) === null, text: 'Biegung ungültig (falsche Richtung, nur ein Schenkel): flache Matte' });
  const merged = sanitizeBiegung({ stab: 'laengs', schenkel: [{ L: 1000, A: 0 }, { L: 500, A: 90 }, { L: 400, A: 45 }] });
  checks.push({ ok: merged && merged.schenkel.length === 2 && merged.schenkel[0].L === 1500 && merged.schenkel[0].A === 90 && merged.schenkel[1].A === 0, text: 'Knick mit 0° legt die Schenkel zusammen, letzter Winkel = 0' });
  const many = sanitizeBiegung({ stab: 'quer', schenkel: Array.from({ length: 20 }, () => ({ L: 100, A: 90 })) });
  checks.push({ ok: many.schenkel.length === BIEGE_MAX, text: `höchstens ${BIEGE_MAX} Schenkel` });

  // Länge bzw. Breite = Summe der Schenkel
  const u = liste({ L: 1000, B: 2300, biegung: { stab: 'laengs', schenkel: U(450, 2000) } });
  checks.push({ ok: u.L === 2900 && u.B === 2300 && biegeSumme(u.biegung) === 2900, text: 'Längsstäbe gebogen: Länge = Summe der Schenkel (45 + 200 + 45 = 290 cm)' });
  const q = sanitizeMatte({ art: 'lager', katalog: 'HX257.63', L: 6300, B: 2100, biegung: { stab: 'quer', schenkel: [{ L: 1600, A: 90 }, { L: 500, A: 0 }] } });
  checks.push({ ok: q.B === 2100 && q.L === 6300 && !matteFigures(q).cut, text: 'HX 257.63, Querstäbe 160 / 50 cm: Breite 2.10 m, ganze Matte bleibt ganz' });
  const kz = sanitizeMatte({ art: 'lager', katalog: 'K188', L: 5000, B: 2000, biegung: { stab: 'laengs', schenkel: U(500, 2000) } });
  checks.push({ ok: kz.L === 3000 && matteFigures(kz).cut && Math.abs(matteFigures(kz).kgStk - 30.2 * 0.6) < 1e-9, text: 'K 188 mit 50 / 200 / 50 cm: Zuschnitt 3.00 × 2.00 m, Gewicht nach Fläche der flachen Matte' });
  checks.push({ ok: withKatalog(kz, 'K335').L === 3000, text: 'anderer Katalogtyp: die Schenkel bestimmen weiter die Länge' });
  const forms = ['winkel', 'u', 'z', 'hut'].map((id) => biegeForm(id, 5000));
  checks.push({ ok: forms.every((f) => f.reduce((s, x) => s + x.L, 0) === 5000 && f[f.length - 1].A === 0) && forms[3].length === 5 && forms[2][1].A === -90, text: 'Schnellformen Winkel, U, Z, Hut: Summe = Gesamtmass, Z gegensinnig, Hut mit 5 Schenkeln' });
  checks.push({ ok: JSON.stringify(biegeStellen(u.biegung)) === '[450,2450]', text: 'Knicke bei 45 und 245 cm (Summe der Schenkel)' });

  // Ø und Prüfungen
  checks.push({ ok: biegeDs(u) === 8 && biegeDs(q) === 7 && biegeDs(kz) === 6 && biegeDs(sanitizeMatte({ art: 'lager', katalog: 'frei', typ: 'X', formatL: 5000, formatB: 2000, kgFormat: 30, biegung: { stab: 'laengs', schenkel: U(500, 4000) } })) === null, text: 'Ø der gebogenen Stäbe: Listenmatte 8, HX 257.63 7, K 188 6, freier Typ unbekannt' });
  const short = checkMatte(liste({ L: 1, B: 2300, biegung: { stab: 'laengs', schenkel: [{ L: 50, A: 90 }, { L: 2000, A: 0 }] } }));
  checks.push({ ok: short.some((x) => x.level === 'warn' && x.text.includes('Schenkel 1: 5 cm (mind. 7 cm)') && x.text.includes('(RL 3.2, Tabelle 1)') && x.text.includes('Ø 8 mm mit Biegerolle d3 = 3.2 cm')), text: 'Ø 8 mit d3: Endschenkel 5 cm zu kurz (8 Ø = 6.4 → 7 cm)' });
  const weld = checkMatte(u);
  checks.push({ ok: weld.some((x) => x.level === 'hint' && x.text.includes('Knick 1 (bei 45 cm)') && x.text.includes('Querstab im Biegebereich')), text: 'Listenmatte: Knick bei 45 cm trifft den Querstab bei 47.5 cm – Hinweis auf den Schweisspunkt' });
  const free = checkMatte(liste({ L: 1, B: 2300, biegung: { stab: 'laengs', schenkel: U(400, 2000) } }));
  checks.push({ ok: !free.some((x) => x.text.includes('Biegebereich')) && !free.some((x) => x.level === 'warn'), text: 'Knicke zwischen den Querstäben (40 / 240 cm): kein Hinweis' });
  const lagerHit = checkMatte(sanitizeMatte({ art: 'lager', katalog: 'K188', L: 5000, B: 2000, biegung: { stab: 'laengs', schenkel: U(550, 5000) } }));
  const lagerFree = checkMatte(sanitizeMatte({ art: 'lager', katalog: 'K188', L: 5000, B: 2000, biegung: { stab: 'laengs', schenkel: U(500, 5000) } }));
  checks.push({ ok: lagerHit.some((x) => x.level === 'hint' && x.text.includes('Knick 1 (bei 55 cm)') && x.text.includes('Schweisspunkt')) && !lagerFree.some((x) => /Knick \d.*Biegebereich/.test(x.text)), text: 'Lagermatte K 188: Knick bei 55 cm trifft den Querstab bei 55 cm (Hinweis), bei 50 cm liegt er zwischen den Stäben' });
  checks.push({ ok: biegeText(u.biegung) === 'Längsstäbe gebogen: 45 / 200 / 45 cm' && biegeText(u.biegung, { kurz: true }) === 'gebogen 45/200/45' && biegeText({ stab: 'quer', schenkel: [{ L: 500, A: 45 }, { L: 300, A: 0 }] }) === 'Querstäbe gebogen: 50 / 30 cm · 45°' && matteText(u).endsWith('· gebogen'), text: 'Texte: «Längsstäbe gebogen: 45 / 200 / 45 cm», kurz «gebogen 45/200/45», Winkel nur wo nicht 90°' });

  // Zeichnung
  const zoom = matteZoomSvg(u, { width: 560, height: 340 });
  const mini = matteSvg(u, { width: 300, height: 80, small: true });
  const prof = biegeProfilSvg(u, { width: 420, height: 150 });
  checks.push({ ok: (zoom.match(/Knick \d/g) || []).length === 2 && (mini.match(/<svg/g) || []).length === 3 && /<svg x="0" y="0" width="144" height="80"/.test(mini) && prof.includes('>200<') && ![zoom, mini, prof].some((s) => /NaN|undefined/.test(s)), text: 'Skizze mit zwei Knicken, Miniskizze = Matte und Biegeform nebeneinander, Biegeform mit Massen' });
  checks.push({ ok: biegeProfilSvg(sanitizeMatte({ art: 'lager', katalog: 'K188' })).endsWith('</svg>'), text: 'flache Matte: leere Biegeform' });

  // Modell, Revision
  const model = createModel();
  const l = model.projekt.listen[0];
  l.art = 'matten';
  l.matten = [u, q, kz, sanitizeMatte({ pos: 4, stk: 2, art: 'lager', katalog: 'K188' }, 3)];
  l.matten.forEach((m, i) => { m.pos = i + 1; m.stk = 2; });
  const back = sanitizeModel(JSON.parse(JSON.stringify({ format: 'eisenlister', v: 1, projekt: model.projekt })));
  checks.push({ ok: JSON.stringify(back.projekt.listen[0].matten[0].biegung) === JSON.stringify(u.biegung) && back.projekt.listen[0].matten[3].biegung === null, text: 'Speichern und Laden: Biegung bleibt, flache Matte ohne Biegung' });
  const rl = JSON.parse(JSON.stringify(l));
  rl.revisionen = [createRevision(rl, { index: 'a', id: 'r1' })];
  rl.matten[0].biegung.schenkel[0].L = 400;
  rl.matten[0].biegung.schenkel[2].L = 500;
  checks.push({ ok: revisionState(rl).marks.get(rl.matten[0].id) === 'a' && revisionState(rl).marks.size === 1, text: 'Revision: andere Schenkel bei gleicher Länge zählen als Änderung' });

  // Ausgaben
  const html = renderPrint(model, {});
  checks.push({ ok: html.includes('gebogen (Längsstäbe)') && html.includes('gebogen (Querstäbe)') && html.includes('bzw. Biegeform (cm)'), text: 'Druck: «gebogen (Längs-/Querstäbe)» beim Typ, Biegeform in der Skizzenspalte' });
  const csv = listToCsv(model).split(/\r\n/);
  const evil = createModel();
  evil.projekt.listen[0].positionen.push(createPosition({ pos: 1, stk: 2, ds: 10, form: { vorlage: null, params: null, schenkel: [{ L: 1000, A: 0 }] }, bemerkung: '=HYPERLINK("x")' }));
  const evilCsv = listToCsv(evil);
  checks.push({ ok: evilCsv.includes(`;"'=HYPERLINK(""x"")"`) && !/;=/.test(evilCsv), text: 'CSV: Text mit «=» am Anfang wird mit \' eingeleitet (keine Formel in Excel)' });
  checks.push({ ok: biegeText({ stab: 'laengs', schenkel: [{ L: 300, A: 90 }, { L: 1000, A: -90 }, { L: 300, A: 0 }] }) === 'Längsstäbe gebogen: 30 / 100 / 30 cm · +90°, −90°', text: `Z-Form: Winkel mit Vorzeichen, sonst gleich wie U (${biegeText({ stab: 'laengs', schenkel: [{ L: 300, A: 90 }, { L: 1000, A: -90 }, { L: 300, A: 0 }] })})` });
  checks.push({ ok: csv[0].endsWith(';Biegung;Bemerkung') && csv[1].includes(';Längsstäbe gebogen: 45 / 200 / 45 cm;') && csv[4].endsWith(';;'), text: 'CSV: Spalte «Biegung»' });
  const xd = mattenTemplateData(model, {});
  const row = xd.loops.MATTE[0];
  checks.push({ ok: row.BIEGUNG === 'Längsstäbe gebogen: 45 / 200 / 45 cm' && row.TYP.endsWith('\ngebogen 45/200/45') && xd.loops.MATTE[3].BIEGUNG === '', text: 'Excel: {{BIEGUNG}} und Zeile «gebogen …» im {{TYP}}' });

  // ABS: Beispiel 3 der BVBS-Richtlinie 3.1 (gebogene Listenmatte) Zeichen für Zeichen, Prüfsumme 73
  const ex3 = bfmaLine({ projekt: 'TestPDF', plan: '417', index: 'a', pos: 1, lengthMm: 5000, widthMm: 3000, stk: 10, kgPiece: 36.695, sorte: 'B500A', typ: 'ZMPDF', rollMm: 48,
    bend: { stab: 'laengs', schenkel: [{ L: 200, A: -90 }, { L: 2000, A: 90 }, { L: 600, A: 90 }, { L: 2000, A: -90 }, { L: 200, A: 0 }] },
    bars: 'Yd6d@x175;175@y600;600@l4400;4400@e25,1;250,1@Yd6d@x700;700@y0;0@l5000;5000@e250,9@Xd5@x500@y250@l2500@e250,1@Xd5@x0@y750@l3000@e250,16@' });
  checks.push({ ok: ex3 === 'BFMA@HjTestPDF@r417@ia@p1@l5000@n10@e36.695@gB500A@s48@mZMPDF@b3000@v@Gyl200@w-90@l2000@w90@l600@w90@l2000@w-90@l200@w0@Yd6d@x175;175@y600;600@l4400;4400@e25,1;250,1@Yd6d@x700;700@y0;0@l5000;5000@e250,9@Xd5@x500@y250@l2500@e250,1@Xd5@x0@y750@l3000@e250,16@C73@', text: 'BFMA gebogen: Beispiel 3 der BVBS-Richtlinie genau, Prüfsumme 73' });
  const abs = listToBvbs(model);
  const lines = abs.text.split('\r\n');
  checks.push({ ok: lines[0].includes('@s32@mLM1@') && lines[0].includes('@v@Gyl450@w90@l2000@w90@l450@w0@Yd8@') && lines[1].includes('@s28@mHX257.63@b2100@v@Gxl1600@w90@l500@w0@C') && lines[3].includes('@s@mK188@') && !lines[3].includes('@G'), text: 'ABS: Listenmatte Gy vor den Stäben (s32 = d3 von Ø 8), HX mit Gx (s28), flache Matte ohne Biegeblock' });
  checks.push({ ok: abs.notes.some((n) => n.includes('Gebogen: Pos. 1, 2, 3')), text: 'ABS-Hinweis nennt die gebogenen Positionen' });

  return [{ title: 'Gebogene Matten', checks }];
}
