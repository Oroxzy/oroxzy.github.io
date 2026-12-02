// Tests Bewehrungsmatten: Katalog, Listenmatten, Zuschnitt, Zusammenzug, Modell und Revisionen
import { MATTEN_KATALOG, katalogById, createMatte, withKatalog, sanitizeMatte, matteFigures, barLayout, asPerM, checkMatte, summarizeMatten, matteText } from './matten.js';
import { matteSvg, mattenLage } from './matten-svg.js';
import { createListe, sanitizeModel, createModel } from './model.js';
import { kgPerM } from './rebar-core.js';
import { revisionState, createRevision } from './revision.js';
import { renderPrint } from './print.js';
import { listToCsv } from './csv.js';

export function testGroups() {
  const checks = [];
  // Katalog: Gewicht passt zum Querschnitt (Z-Matten sparen am Rand bis rund 15 %)
  const off = MATTEN_KATALOG.filter((k) => {
    const kgM2 = k.kg / (k.formatL * k.formatB / 1e6);
    const fromAs = (k.asL + k.asQ) * 0.00785;
    return Math.abs(kgM2 / fromAs - 1) > 0.15;
  }).map((k) => k.typ);
  checks.push({ ok: MATTEN_KATALOG.length === 20 && off.length === 0 && new Set(MATTEN_KATALOG.map((k) => k.id)).size === 20, text: `Katalog: 20 Lagermatten (K, Z, HX), Gewicht passt zum Querschnitt${off.length ? ` (abweichend: ${off.join(', ')})` : ''}` });
  checks.push({ ok: asPerM(8, 150) === 335 && asPerM(7, 150) === 257 && asPerM(6, 150) === 188, text: 'Querschnitt aus Ø und Abstand: Ø 8/150 = 335, Ø 7/150 = 257, Ø 6/150 = 188 mm²/m (wie die Typenbezeichnung)' });
  // Listenmatte wie im ARMATTE-Beispiel: Breite 2.40 m, Abstand 150 → 16 Längsstäbe
  const a = barLayout(2400, 150);
  checks.push({ ok: a.n === 16 && a.ue === 75 && barLayout(2300, 150).n === 16 && barLayout(2300, 150).ue === 25, text: 'Stäbe über die Breite: 2.40 m / 150 mm = 16 Stäbe, Überstand je 75 mm; 2.30 m: 16 Stäbe, je 25 mm (Minimum)' });
  const lm = createMatte({ art: 'liste', L: 4200, B: 2300, laengs: { ds: 8, e: 150 }, quer: { ds: 8, e: 150 }, stk: 3 });
  const f = matteFigures(lm);
  checks.push({ ok: f.nL === 16 && f.nQ === 28 && Math.abs(f.kgStk - 51.98) < 0.05 && Math.abs(f.kgTotal - 3 * f.kgStk) < 1e-9 && f.asL === 335, text: `Listenmatte 4.20 × 2.30 m, Ø 8/150 beidseitig: 16 + 28 Stäbe, ${f.kgStk.toFixed(2)} kg/Stk. (Stäbe × Länge × kg/m)` });
  // Lagermatte und Zuschnitt
  const k188 = createMatte({ stk: 4 });
  const cut = { ...k188, L: 2500 };
  const turned = { ...k188, L: 2000, B: 5000 };
  const tooBig = { ...k188, L: 5200 };
  checks.push({ ok: matteFigures(k188).kgStk === 30.2 && Math.abs(matteFigures(cut).kgStk - 15.1) < 1e-9 && matteFigures(cut).cut && checkMatte(turned).every((x) => x.level !== 'error') && checkMatte(tooBig).some((x) => x.level === 'error'), text: 'Lagermatte K 188: 30.2 kg; Zuschnitt 2.50 × 2.00 m = halbe Fläche = 15.1 kg; gedreht passt, grösser als das Format ist ein Fehler' });
  const hx = withKatalog(cut, 'HX257.63');
  checks.push({ ok: hx.typ === 'HX 257.63' && hx.formatL === 6300 && hx.kgFormat === 53.3 && hx.L === 2500 && hx.B === 2000 && withKatalog(k188, 'HX257.51').L === 5100, text: 'Typ wechseln: Format und Gewicht vom Katalog, ein Zuschnitt bleibt (begrenzt auf das neue Format), eine ganze Matte wird ganz' });
  checks.push({ ok: matteText(k188) === 'K 188 · 5.00 × 2.00 m' && matteText(cut) === 'K 188 · Zuschnitt 2.50 × 2.00 m' && matteText(lm) === 'Listenmatte Ø 8/150 · Ø 8/150', text: 'Kurztext: «K 188 · 5.00 × 2.00 m», Zuschnitt, Listenmatte mit Ø/Abstand' });
  const bad = checkMatte(createMatte({ art: 'liste', L: 13000, B: 2000, laengs: { ds: 3, e: 150 }, quer: { ds: 8, e: 600 } }));
  checks.push({ ok: bad.filter((x) => x.level === 'error').length === 2 && bad.some((x) => x.level === 'warn'), text: 'Listenmatte: Ø 3 und Abstand 600 mm sind Fehler, über 12 × 3 m eine Warnung' });
  checks.push({ ok: checkMatte(k188, { sorte: 'B500B' }).some((x) => x.level === 'warn' && /B500A/.test(x.text)) && !checkMatte(k188, { sorte: 'B500A' }).some((x) => x.level === 'warn'), text: 'K 188 (B500A) in einer B500B-Liste: Warnung, getrennte Listen je Duktilitätsklasse (RL 4.2.2)' });
  // Bereinigen: Katalog gilt, unbekannter Typ wird «frei»
  const s1 = sanitizeMatte({ art: 'lager', katalog: 'K188', typ: 'falsch', kgFormat: 1, formatL: 1, formatB: 1, L: 2500, B: 2000, stk: 2 });
  const s2 = sanitizeMatte({ art: 'lager', katalog: 'X999', typ: 'Q 257 A', kgFormat: 41.5, formatL: 6000, formatB: 2300, L: 6000, B: 2300, stk: 1 });
  checks.push({ ok: s1.typ === 'K 188' && s1.kgFormat === 30.2 && s1.formatL === 5000 && s1.L === 2500 && s2.katalog === 'frei' && s2.typ === 'Q 257 A' && s2.kgFormat === 41.5, text: 'Bereinigen: Katalogwerte gelten; eigener Typ (z. B. Q 257 A) bleibt als «frei» mit eigenem Gewicht' });
  // Zusammenzug
  const liste = createListe({ art: 'matten', matten: [k188, { ...k188, id: 'b', stk: 2, L: 2500 }, { ...lm, id: 'c' }] });
  const s = summarizeMatten(liste);
  checks.push({ ok: s.lager.length === 1 && s.lager[0].stk === 6 && s.lager[0].ganz === 4 && s.lager[0].zuschnitt === 2 && Math.abs(s.lager[0].kg - (4 * 30.2 + 2 * 15.1)) < 0.01 && s.liste.stk === 3 && Math.abs(s.totalKg - (s.lagerKg + s.listeKg)) < 0.01 && s.anzahl === 3, text: `Zusammenzug: K 188 6 Stk. (4 ganz, 2 Zuschnitt) ${s.lager[0].kg} kg, Listenmatten 3 Stk. ${s.listeKg} kg, total ${s.totalKg} kg` });
  // Modell: Mattenliste bleibt beim Speichern und Öffnen gleich
  const model = createModel();
  model.projekt.listen.push(createListe({ art: 'matten', matten: [sanitizeMatte({ ...k188, id: 'm1', pos: 1 }), sanitizeMatte({ ...lm, id: 'm2', pos: 2 })] }));
  const back = sanitizeModel(JSON.parse(JSON.stringify(model)));
  checks.push({ ok: back.projekt.listen[1].art === 'matten' && back.projekt.listen[1].matten.length === 2 && back.projekt.listen[1].matten[1].laengs.ds === 8 && back.projekt.listen[0].art === 'staebe' && back.projekt.listen[0].matten.length === 0, text: 'Datei: Mattenliste und Stabliste im selben Projekt, Matten bleiben erhalten' });
  // Revisionen markieren geänderte Matten
  const rl = back.projekt.listen[1];
  rl.revisionen.push(createRevision(rl, { index: 'a', id: 'r1' }));
  rl.matten[0].stk = 10;
  rl.matten.push(sanitizeMatte({ ...k188, id: 'm3', pos: 3 }));
  rl.matten.splice(1, 1);
  const rs = revisionState(rl);
  checks.push({ ok: rs.marks.get('m1') === 'a' && rs.marks.get('m3') === 'a' && rs.perRev[0].changed.join() === '1' && rs.perRev[0].added.join() === '3' && rs.perRev[0].removed.join() === '2', text: 'Revision a: geänderte Matte Pos. 1, neue Pos. 3, entfallene Pos. 2' });
  // Stablage (matten-svg.js): Stückzahlen gegen das Katalog-Gewicht nachgerechnet (Stäbe × Länge × kg/m)
  const kgLage = (m) => { const lay = mattenLage(m); return lay.ys.reduce((t, b) => t + (lay.FL / 1000) * kgPerM(b.ds), 0) + lay.xs.reduce((t, b) => t + (lay.FB / 1000) * kgPerM(b.ds), 0); };
  const near = (m, tol) => Math.abs(kgLage(m) / m.kgFormat - 1) <= tol;
  const lagK = mattenLage(k188);
  const z = withKatalog(createMatte(), 'Z248.5');
  const lagZ = mattenLage(z);
  const hx51 = withKatalog(createMatte(), 'HX257.51');
  const lagHX = mattenLage(hx51);
  checks.push({ ok: lagK.ys.length === 14 && lagK.xs.length === 33 && near(k188, 0.02), text: `K 188: 14 Längs- und 33 Querstäbe (vorher 13), ${kgLage(k188).toFixed(1)} kg wie Katalog 30.2 kg` });
  checks.push({ ok: lagZ.ys.length === 18 && lagZ.ys.filter((b) => b.ds === 4.5).length === 8 && lagZ.ys[0].p === 25 && lagZ.ys[17].p === 1975 && lagZ.xs.length === 30 && near(z, 0.02) && lagZ.sicher === false, text: `Z 248.5: 18 Längsstäbe, davon 8 dünne in der Randzone, 30 Querstäbe, ${kgLage(z).toFixed(1)} kg wie Katalog 34.3 kg (Querfelder angenommen)` });
  checks.push({ ok: lagHX.ys.length === 14 && lagHX.xs.length === 34 && lagHX.ys[0].p === 75 && near(hx51, 0.01), text: `HX 257.51: 14 + 34 Stäbe, Überstand 75 mm, ${kgLage(hx51).toFixed(1)} kg wie Katalog 43.1 kg` });
  const heavy = MATTEN_KATALOG.filter((k) => !near(withKatalog(createMatte(), k.id), 0.03)).map((k) => k.typ);
  checks.push({ ok: heavy.length === 0, text: `alle 20 Lagermatten: Stablage ergibt das Katalog-Gewicht auf 3 %${heavy.length ? ` (abweichend: ${heavy.join(', ')})` : ''}` });
  const svg = matteSvg(lm);
  const svgA = matteSvg(lm, { width: 360, height: 260 });
  const mini = matteSvg(lm, { width: 150, height: 64, small: true });
  checks.push({ ok: svg.startsWith('<svg') && svg.includes('Ecke vergrössert') && svg.includes('>420<') && svg.includes('>230<') && !svgA.includes('Ecke vergrössert') && svgA.includes('>420<') && mini.startsWith('<svg') && !mini.includes('<text') && !svg.includes('NaN'), text: 'Skizze: ab 420 px Übersicht mit Lupe, schmal im Massrahmen (Masse 420 × 230 cm); Miniskizze ohne Text' });
  const cutSvg = matteSvg({ ...hx51, L: 2500 });
  checks.push({ ok: cutSvg.includes('Zuschnitt') && cutSvg.includes('stroke-dasharray="6 3"'), text: 'Zuschnitt: Stück auf der blassen ganzen Matte, Schnittkante gestrichelt' });
  // Druck und CSV der Mattenliste
  const pm = createModel();
  pm.projekt.listen[0] = createListe({ art: 'matten', listeNr: 'M-1', matten: Array.from({ length: 12 }, (_, i) => sanitizeMatte({ ...(i % 2 ? lm : k188), id: 'p' + i, pos: i + 1 })) });
  const html = renderPrint(pm, {});
  const pagesN = (html.match(/class="pp-page /g) || []).length;
  checks.push({ ok: pagesN === 3 && html.includes('Mattenliste Nr.') && html.includes('Zusammenfassung der Mattenliste') && (html.match(/<tr><td class="c strong">/g) || []).length === 12, text: 'Druck Mattenliste: Deckblatt mit Zusammenfassung je Typ, 12 Matten auf 2 Seiten (10 pro Seite)' });
  const csv = listToCsv(pm).split(/\r\n/);
  checks.push({ ok: csv[0].includes('Typ;Länge m;Breite m;Ø längs mm') && csv[1].startsWith('1;;4;Lagermatte;K 188;5.00;2.00') && csv[2].startsWith('2;;3;Listenmatte;;4.20;2.30;8;150;8;150'), text: 'CSV Mattenliste: Art, Typ, Masse, Stäbe der Listenmatte, Gewicht' });
  return [{ title: 'Bewehrungsmatten', checks }];
}
