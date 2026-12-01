// Tests Drucklayout: Seitenumbruch, Deckblatt, Positionsseiten
import { paginate, renderPrint, planCover, ROWS_PER_PAGE } from './print.js';
import { createModel, createPosition } from './model.js';

export function testGroups() {
  const checks = [];
  checks.push({ ok: paginate([]).length === 1 && paginate([1]).length === 1, text: 'leer oder eine Position: eine Positionsseite' });
  const many = Array.from({ length: 23 }, (_, i) => i);
  const pages = paginate(many);
  checks.push({ ok: pages.length === 3 && pages[0].length === ROWS_PER_PAGE && pages[2].length === 3, text: `23 Positionen: 3 Seiten à ${ROWS_PER_PAGE}` });
  const m = createModel();
  m.projekt.objekt = 'MFH <Bellevue>';
  m.projekt.verfasser = 'Büro A\nStrasse 1';
  const l = m.projekt.listen[0];
  l.listeNr = '50127-101.1';
  l.zubehoer.push({ id: 'z', art: 'DK mit Fuss', hoehe: 180, stk: 60, bemerkung: '' });
  for (let i = 1; i <= 12; i++) l.positionen.push(createPosition({ pos: i, stk: 2, ds: 12, form: { schenkel: [{ L: 400, A: 90 }, { L: 600, A: 0 }] } }));
  const html = renderPrint(m, { logo: 'data:image/png;base64,iVBORw0KGgo=' });
  checks.push({ ok: (html.match(/<section class="pp-page/g) || []).length === 3, text: 'Deckblatt + 2 Positionsseiten' });
  checks.push({ ok: html.includes('Seite 1/3') && html.includes('>2/3<') && html.includes('>3/3<'), text: 'Seitenzahlen x/n' });
  checks.push({ ok: html.includes('MFH &lt;Bellevue&gt;') && !html.includes('<Bellevue>'), text: 'Texte maskiert' });
  checks.push({ ok: html.includes('Büro A<br>Strasse 1') && html.includes('class="pp-logo"'), text: 'Projektverfasser mit Logo' });
  checks.push({ ok: (html.match(/<tr><td>(6|8|10|12|14|16|18|20|22|26|30|34|40)<\/td>/g) || []).length === 13, text: 'Zusammenzug mit allen Ø 6–40 wie im Muster' });
  checks.push({ ok: html.includes('>24.00<') && html.includes('21.31'), text: 'Ø 12 bearbeitet: 24.00 m, 21.31 kg' });
  checks.push({ ok: html.includes('DK mit Fuss') && html.includes('>150.00<'), text: 'Distanzkörbe auf dem Deckblatt' });
  checks.push({ ok: (html.match(/<svg/g) || []).length === 12, text: 'jede Position mit Formskizze' });
  // viele Distanzkörbe und lange Bemerkung: nichts abschneiden, sondern Folgeseiten
  const big = createModel();
  const bl = big.projekt.listen[0];
  for (let i = 0; i < 40; i++) bl.zubehoer.push({ id: 'z' + i, art: 'DK ohne Fuss', hoehe: 100 + i * 10, stk: 20, bemerkung: i % 3 ? '' : 'Decke über EG, Feld ' + i });
  bl.bemerkung = Array.from({ length: 30 }, (_, i) => 'Zeile ' + (i + 1) + ' der Bemerkung').join(String.fromCharCode(10));
  bl.positionen.push(createPosition({ pos: 1, stk: 2, ds: 12, form: { schenkel: [{ L: 400, A: 90 }, { L: 600, A: 0 }] } }));
  const plan = planCover(big);
  const dkMoved = plan.more.reduce((n, p) => n + p.dk.length, 0);
  const noteMoved = plan.more.reduce((n, p) => n + p.note.length, 0);
  checks.push({ ok: plan.cover.dk.length === 0 && dkMoved === 40 && noteMoved === 30 && plan.more.length >= 2, text: `40 DK und 30 Zeilen Bemerkung: auf ${plan.more.length} Folgeseiten, nichts verloren` });
  const bigHtml = renderPrint(big);
  const total = 1 + plan.more.length + 1;
  checks.push({ ok: (bigHtml.match(/<section class="pp-page/g) || []).length === total && bigHtml.includes(`>${total}/${total}<`) && bigHtml.includes('siehe Seite 2'), text: 'Folgeseiten zählen mit, Verweis auf dem Deckblatt' });
  checks.push({ ok: bigHtml.includes('Bemerkung (Fortsetzung):') === plan.more.filter((p) => p.note.length).length > 1, text: 'lange Bemerkung über mehrere Seiten: «Fortsetzung»' });
  const few = createModel();
  few.projekt.listen[0].zubehoer.push({ id: 'z', art: 'DK mit Fuss', hoehe: 180, stk: 60, bemerkung: '' });
  few.projekt.listen[0].bemerkung = 'kurz';
  const fp = planCover(few);
  checks.push({ ok: fp.more.length === 0 && fp.cover.dk.length === 1 && fp.cover.note.length === 1, text: 'wenig Zubehör und kurze Bemerkung: alles auf dem Deckblatt' });
  const mid = createModel();
  for (let i = 0; i < 8; i++) mid.projekt.listen[0].zubehoer.push({ id: 'z' + i, art: 'DK ohne Fuss', hoehe: 100, stk: 20, bemerkung: '' });
  mid.projekt.listen[0].bemerkung = 'x'.repeat(1900);
  const mp = planCover(mid);
  checks.push({ ok: mp.cover.dk.length === 8 && mp.more.length === 1 && mp.more[0].note.length === 1, text: 'Distanzkörbe passen, lange Bemerkung nicht: nur die Bemerkung auf die Folgeseite' });
  return [{ title: 'Drucklayout', checks }];
}
