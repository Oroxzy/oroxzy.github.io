// Tests Bewehrungsgehalt: Betonvolumen als Zahl oder Rechnung, kg/m³ je Liste und Projekt, Hinweise,
// Speichern, Druck (Zeile im Deckblatt, Platz im Seitenplan) und Excel-Platzhalter
import { betonM3, listeGehalt, projektGehalt, gehaltHinweis, gehaltHtml, gehaltFelder, BETON_MAX } from './gehalt.js';
import { createModel, createListe, sanitizeListe, sanitizeModel } from './model.js';
import { summarizeMatten } from './matten.js';
import { renderPrint, planCover } from './print.js';
import { templateData, mattenTemplateData } from './xlsx-export.js';
import { exampleModel } from './example.js';

const gerade = (pos, stk, ds, L) => ({ pos, stk, ds, form: { vorlage: 'gerade', params: { A: L }, schenkel: [{ L, A: 0 }] } });
// 10 Ø 12 à 6.00 m = 60 m × 0.888 kg/m = 53.28 kg; 20 Ø 10 à 5.00 m = 100 m × 0.617 = 61.70 kg → 114.98 kg
const staebe = (beton) => sanitizeListe({ listeNr: 'B-1', bauteil: 'Decke', beton, positionen: [gerade(1, 10, 12, 6000), gerade(2, 20, 10, 5000)] });
const matten = (beton) => sanitizeListe({ art: 'matten', listeNr: 'M-1', beton, matten: [{ pos: 1, stk: 4, art: 'lager', katalog: 'K188', L: 5000, B: 2000 }] });
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

export function testGroups() {
  const checks = [];

  // Volumen: Zahl, Komma, Rechnung, leer, ungültig
  checks.push({ ok: betonM3('') === null && betonM3('  ') === null && betonM3(undefined) === null, text: 'leeres Volumen: kein Bewehrungsgehalt (null)' });
  checks.push({ ok: betonM3('25') === 25 && betonM3('2,5') === 2.5 && near(betonM3('12.5×8×0.25'), 25) && near(betonM3('2*(4.2x0.3x2.8)'), 7.056), text: 'Volumen als Zahl, mit Dezimalkomma und als Rechnung (12.5×8×0.25 = 25 m³)' });
  checks.push({ ok: [0, '-3', 'abc', '3 m3', String(BETON_MAX + 1), '5/0'].every((t) => Number.isNaN(betonM3(String(t)))), text: 'Volumen 0, negativ, Text, mit Einheit, zu gross oder ÷ 0: ungültig' });

  // eine Liste
  const s = staebe('12.5×8×0.25');
  const g = listeGehalt(s);
  checks.push({ ok: near(g.kg, 114.98, 0.005) && g.m3 === 25 && near(g.kgm3, 114.98 / 25, 1e-6) && !g.ungueltig, text: `Stabliste 114.98 kg / 25 m³ = ${g.kgm3 && g.kgm3.toFixed(2)} kg/m³` });
  const leer = listeGehalt(staebe(''));
  checks.push({ ok: leer.m3 === null && leer.kgm3 === null && !leer.ungueltig && gehaltHtml(leer) === '', text: 'ohne Volumen: kein Wert und keine Zeile im Zusammenzug' });
  const bad = listeGehalt(staebe('zwölf'));
  checks.push({ ok: bad.ungueltig && bad.kgm3 === null && gehaltHtml(bad).includes('Betonvolumen ungültig') && gehaltHtml(bad).includes('über 0 bis 100 000'), text: 'ungültiges Volumen: Meldung im Zusammenzug' });
  const m = matten('6');
  const mg = listeGehalt(m);
  checks.push({ ok: mg.kg === summarizeMatten(m).totalKg && mg.kg > 0 && near(mg.kgm3, mg.kg / 6), text: 'Mattenliste: Gewicht wie im Zusammenzug der Matten, durch das Volumen' });

  // Hinweise bei auffälligen Werten (Volumen in dm³ oder Komma vergessen)
  checks.push({ ok: gehaltHinweis(listeGehalt(staebe('1'))) === '' && gehaltHinweis(listeGehalt(staebe('25'))).includes('wenig') && gehaltHinweis(listeGehalt(staebe('0.1'))).includes('m³, nicht dm³'), text: 'Hinweis bei weniger als 10 oder mehr als 600 kg/m³, sonst keiner' });
  checks.push({ ok: gehaltHinweis(listeGehalt(sanitizeListe({ beton: '5' }))) === '', text: 'leere Liste mit Volumen: kein Hinweis «wenig Stahl»' });
  const html = gehaltHtml(listeGehalt(staebe('1')));
  checks.push({ ok: html.includes('Bewehrungsgehalt <b>115.0 kg/m³</b>') && html.includes('1.00 m³ Beton') && !html.includes('warn'), text: 'Zeile im Zusammenzug: «Bewehrungsgehalt 115.0 kg/m³ (1.00 m³ Beton)»' });
  checks.push({ ok: gehaltHtml(g).includes('warn') && gehaltHtml(g).includes('Betonvolumen prüfen'), text: 'auffälliger Wert: Zeile hervorgehoben, mit Hinweis' });

  // Projekt: alles Stahlgewicht durch alles Volumen, Listen ohne Volumen zählen mit
  const proj = { listen: [staebe('1'), matten(''), staebe(''), sanitizeListe({})] };
  const pg = projektGehalt(proj);
  const kgAll = 114.98 * 2 + summarizeMatten(proj.listen[1]).totalKg;
  checks.push({ ok: near(pg.kg, kgAll, 0.01) && pg.m3 === 1 && near(pg.kgm3, kgAll, 0.01) && pg.mit === 1 && pg.ohne === 2, text: 'Projekt: Stahl aller Listen / eingetragenes Volumen; 2 Listen mit Stahl ohne eigenes Volumen (leere Liste zählt nicht)' });
  const none = projektGehalt({ listen: [staebe(''), matten('x')] });
  checks.push({ ok: none.m3 === null && none.kgm3 === null && none.mit === 0, text: 'Projekt ohne gültiges Volumen: kein Wert' });
  // Rechnungsprüfung 23.12.2026, RB-4: ungültiges Volumen zählt nicht still wie «ohne Volumen»
  const badVol = sanitizeListe({ ...staebe('6.2×4.6×0.24m'), listeNr: 'B-2' });
  const pf = projektGehalt({ listen: [staebe('10'), badVol] });
  const pfHint = gehaltHinweis(pf);
  checks.push({ ok: pf.falsch.length === 1 && pf.ohne === 0 && near(pf.kgm3, 2 * 114.98 / 10, 0.01) && pfHint.includes('B-2 «6.2×4.6×0.24m» ist ungültig (Zahl in m³ über 0 bis 100 000') && pfHint.includes('korrigieren'), text: `Projekt mit einer Liste mit ungültigem Volumen: Hinweis beim Projektwert (${pfHint || 'kein Hinweis'})` });
  checks.push({ ok: !gehaltHinweis(projektGehalt({ listen: [staebe('10'), staebe('')] })).includes('ungültig'), text: 'Liste ohne Volumen (leer): kein Hinweis «ungültig»' });

  // Modell und Speichern
  checks.push({ ok: createListe().beton === '' && sanitizeListe({ beton: 42 }).beton === '42' && sanitizeListe({ beton: 'x'.repeat(100) }).beton.length === 60 && sanitizeListe({}).beton === '', text: 'Liste: beton als Text (höchstens 60 Zeichen), fehlt = leer' });
  const saved = sanitizeModel(JSON.parse(JSON.stringify({ projekt: { listen: [staebe('12.5×8×0.25')] } })));
  checks.push({ ok: saved.projekt.listen[0].beton === '12.5×8×0.25', text: 'Speichern und Laden: die Rechnung bleibt als Text erhalten' });
  const ex = exampleModel();
  const eg = listeGehalt(ex.projekt.listen[0]);
  checks.push({ ok: eg.m3 > 6.8 && eg.m3 < 6.9 && eg.kgm3 > 60 && eg.kgm3 < 150 && gehaltHinweis(eg) === '', text: `Beispielliste mit Betonvolumen (${eg.m3 && eg.m3.toFixed(2)} m³, ${eg.kgm3 && eg.kgm3.toFixed(1)} kg/m³, ohne Hinweis)` });

  // Druck: Zeile unter dem Gesamttotal nur mit Volumen, Seitenplan rechnet sie ein
  const model = (l) => { const mm = createModel(); mm.projekt.listen[0] = l; return mm; };
  const pMit = renderPrint(model(staebe('25')), {});
  const pOhne = renderPrint(model(staebe('')), {});
  checks.push({ ok: pMit.includes('pp-gehalt') && pMit.includes('25.00 m³') && pMit.includes('4.6 kg/m³') && !pOhne.includes('pp-gehalt') && !pOhne.includes('Bewehrungsgehalt'), text: 'Druck: Betonvolumen und Bewehrungsgehalt im Deckblatt, ohne Volumen keine Zeile' });
  const pMat = renderPrint(model(matten('6')), {});
  checks.push({ ok: pMat.includes('pp-gehalt') && pMat.includes('6.00 m³') && pMat.includes('Zusammenfassung der Mattenliste'), text: 'Druck Mattenliste: Zeile Bewehrungsgehalt im Deckblatt' });
  // so viel Bemerkung, dass sie mit der Zeile Bewehrungsgehalt nicht mehr ganz auf das Deckblatt passt, ohne aber schon
  const fits = (beton, n) => { const l = staebe(beton); l.bemerkung = Array.from({ length: n }, (_, i) => `Zeile ${i + 1}`).join('\n'); return planCover(model(l)).more.length === 0; };
  let n = 1;
  while (fits('', n + 1) && n < 80) n++;
  checks.push({ ok: fits('', n) && !fits('25', n), text: `Seitenplan: die Zeile Bewehrungsgehalt braucht Platz (${n} Zeilen Bemerkung passen nur ohne sie)` });

  // Excel
  const xs = templateData(model(staebe('12.5×8×0.25')), {});
  const xo = templateData(model(staebe('')), {});
  checks.push({ ok: xs.header.BETON_M3 === 25 && xs.header.GEHALT === 4.6 && xs.header.GEHALT_TEXT === '4.6 kg/m³ (25.00 m³ Beton)' && xo.header.BETON_M3 === '' && xo.header.GEHALT === '' && xo.header.GEHALT_TEXT === '', text: 'Excel: {{BETON_M3}}, {{GEHALT}}, {{GEHALT_TEXT}} (leer ohne Volumen)' });
  const xm = mattenTemplateData(model(matten('6')), {});
  checks.push({ ok: xm.header.BETON_M3 === 6 && xm.header.GEHALT === Math.round(mg.kgm3 * 10) / 10, text: 'Excel Mattenliste: dieselben Platzhalter' });
  checks.push({ ok: JSON.stringify(gehaltFelder(leer)) === '{"BETON_M3":"","GEHALT":"","GEHALT_TEXT":""}', text: 'Platzhalter ohne Volumen: leer' });

  return [{ title: 'Bewehrungsgehalt', checks }];
}
