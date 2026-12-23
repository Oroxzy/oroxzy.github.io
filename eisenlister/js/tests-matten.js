// Tests Bewehrungsmatten: Katalog, Listenmatten, Zuschnitt, Zusammenzug, Modell und Revisionen
import { MATTEN_KATALOG, katalogById, createMatte, withKatalog, sanitizeMatte, matteFigures, barLayout, asPerM, checkMatte, summarizeMatten, matteText, mitBiegung, biegeForm } from './matten.js';
import { matteSvg, mattenLage, eckMasse, kontaktFolge, ausduennen, matteZoomSvg, zoomRahmen, fitView, clampView, zoomUm, schiebeView, istGezoomt, randFang } from './matten-svg.js';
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
  // ---- Zeichnung streng geprüft (matten-svg.js) ----
  // Alles Gezeichnete liegt in der Zeichenfläche, keine ungültigen Zahlen, Texte ragen nicht hinaus (Textbreite geschätzt)
  const svgFehler = (svg, w, h) => {
    const err = [];
    if (/NaN|undefined|Infinity/.test(svg)) err.push('ungültige Zahl');
    const out = (x, y) => x < -1.5 || x > w + 1.5 || y < -1.5 || y > h + 1.5;
    const num = (el, a) => { const mm = new RegExp(` ${a}="(-?[\\d.]+)"`).exec(el); return mm ? Number(mm[1]) : 0; };
    for (const el of svg.match(/<rect[^>]*>/g) || []) { const x = num(el, 'x'), y = num(el, 'y'); if (out(x, y) || out(x + num(el, 'width'), y + num(el, 'height'))) err.push(`rect ${x}/${y}`); }
    for (const mm of svg.matchAll(/<text([^>]*)>([^<]*)</g)) {
      const x = num(mm[1], 'x'), y = num(mm[1], 'y'), tw = mm[2].replace(/&[a-z]+;/g, '&').length * num(mm[1], 'font-size') * 0.56;
      const x0 = / text-anchor="middle"/.test(mm[1]) ? x - tw / 2 : x;
      if (out(x0, y) || out(x0 + tw, y)) err.push(`text «${mm[2]}» ${Math.round(x0)}…${Math.round(x0 + tw)}`);
    }
    for (const mm of svg.matchAll(/ d="([^"]*)"/g)) {
      let x = 0, y = 0;
      for (const t of mm[1].matchAll(/([MLHVhv])\s*(-?[\d.]+)(?:[ ,](-?[\d.]+))?/g)) {
        const a = Number(t[2]), b = Number(t[3]);
        if (t[1] === 'M' || t[1] === 'L') { x = a; y = b; } else if (t[1] === 'H') x = a; else if (t[1] === 'V') y = a; else if (t[1] === 'h') x += a; else y += a;
        if (out(x, y)) { err.push(`path ${x}/${y}`); break; }
      }
    }
    return err;
  };
  const lagerM = (id, over = {}) => ({ ...withKatalog(createMatte(), id), ...over });
  const listeM = (L, B, dl, el, dq, eq) => ({ ...createMatte(), art: 'liste', katalog: null, typ: '', L, B, formatL: L, formatB: B, laengs: { ds: dl, e: el }, quer: { ds: dq, e: eq } });
  const faelle = [
    ...MATTEN_KATALOG.map((k) => [k.typ, lagerM(k.id)]),
    ['Zuschnitt HX 2.50 × 2.10', lagerM('HX257.63', { L: 2500, B: 2100 })], ['Zuschnitt K 196 2.40 × 1.20', lagerM('K196', { L: 2400, B: 1200 })],
    ['Zuschnitt 0.60 × 0.40', lagerM('K188', { L: 600, B: 400 })], ['Zuschnitt 0.10 × 0.10', lagerM('K188', { L: 100, B: 100 })], ['Zuschnitt 0.03 × 0.02', lagerM('HX257.51', { L: 30, B: 20 })],
    ['Zuschnitt quer 1.50 × 4.00', lagerM('K188', { L: 1500, B: 4000 })], ['Zuschnitt Z 3.10 × 1.30', lagerM('Z442.6', { L: 3100, B: 1300 })], ['zu gross 7 × 3', lagerM('K188', { L: 7000, B: 3000 })],
    ['Typ ohne Katalog', { ...createMatte(), katalog: 'frei', typ: 'Sondermatte', L: 4000, B: 2400, formatL: 4000, formatB: 2400, kgFormat: 40 }],
    ['Liste 4.20 × 2.30', listeM(4200, 2300, 8, 150, 10, 200)], ['Liste 12 × 3 / 100', listeM(12000, 3000, 8, 100, 8, 100)], ['Liste 12 × 3 / 50', listeM(12000, 3000, 6, 50, 16, 50)],
    ['Liste 0.60 × 0.30', listeM(600, 300, 8, 150, 8, 150)], ['Liste weit 6 × 2.4 / 500', listeM(6000, 2400, 16, 500, 4, 500)], ['Liste hochkant 2 × 3', listeM(2000, 3000, 12, 200, 6, 100)],
    ['Liste 0.20 × 0.10', listeM(200, 100, 8, 150, 8, 150)],
  ];
  const flaechen = [[300, 240], [322, 240], [419, 260], [420, 260], [480, 298], [560, 347], [742, 460], [937, 903], [600, 900], [1400, 700]];
  const schlecht = [];
  for (const [name, mm] of faelle) {
    for (const [w, h] of flaechen) { const e = svgFehler(matteSvg(mm, { width: w, height: h }), w, h); if (e.length) schlecht.push(`${name} ${w}×${h}: ${e[0]}`); }
    for (const [w, h] of [[150, 64], [300, 80]]) { const s2 = matteSvg(mm, { width: w, height: h, small: true }); const e = svgFehler(s2, w, h); if (e.length || s2.includes('<text')) schlecht.push(`${name} mini ${w}×${h}: ${e[0] || 'Text'}`); }
  }
  checks.push({ ok: schlecht.length === 0, text: `Zeichnung: ${faelle.length} Matten × ${flaechen.length} Flächen (300 bis 1400 px) und 2 Miniskizzen – nichts ragt aus der Fläche, keine ungültigen Zahlen${schlecht.length ? ` (${schlecht.length} Fehler, z. B. ${schlecht.slice(0, 6).join(' | ')})` : ''}` });
  // Stablage: steigend, im Format, symmetrisch (Z-Matten 6 m quer ausgenommen: Lage angenommen)
  const lageFehler = MATTEN_KATALOG.filter((k) => {
    const lay = mattenLage(lagerM(k.id));
    const okList = (list, F, sym) => list.every((b, i) => b.p > 0 && b.p < F && (i === 0 || b.p > list[i - 1].p) && (!sym || Math.abs(b.p + list[list.length - 1 - i].p - F) < 0.01));
    return !(okList(lay.ys, lay.FB, true) && okList(lay.xs, lay.FL, !(k.typ.startsWith('Z') && k.formatL === 6000)) && lay.px.length === lay.xs.length && lay.py.length === lay.ys.length && !lay.cut);
  }).map((k) => k.typ);
  checks.push({ ok: lageFehler.length === 0, text: `Stablage aller 20 Lagermatten: steigend, im Format, symmetrisch${lageFehler.length ? ` (falsch: ${lageFehler.join(', ')})` : ''}` });
  // Lupe: Teilung und Überstand an der Ecke unten rechts (K 335 wie im Bild: 15 und 10 unten, 15 und 2.5 rechts)
  const eK = eckMasse(mattenLage(lagerM('K335')));
  const svgK = matteSvg(lagerM('K335'), { width: 560, height: 347 });
  checks.push({ ok: eK.x.e === 150 && eK.x.ue === 100 && eK.y.e === 150 && eK.y.ue === 25 && svgK.includes('>15<') && svgK.includes('>10<') && svgK.includes('>2.5<') && svgK.includes('längs Ø 8') && svgK.includes('quer Ø 8'), text: 'Lupe K 335: Querstäbe Teilung 15, Längsstäbe stehen 10 cm über; Längsstäbe Teilung 15, Querstäbe stehen 2.5 cm über; Ø unter der Lupe' });
  // Zuschnitt: Überstand an der Schnittkante = Rest bis zum letzten Stab; ein Stab auf der Schnittkante fällt weg
  const c25 = eckMasse(mattenLage(lagerM('HX257.63', { L: 2500 })));
  const c2475 = mattenLage(lagerM('HX257.63', { L: 2475 }));
  const c24 = eckMasse(mattenLage(lagerM('HX257.63', { L: 2400, B: 1000 })));
  checks.push({ ok: c25.x.ue === 25 && c25.x.ue0 === 75 && c25.y.ue === 75 && c2475.px.length === 16 && eckMasse(c2475).x.ue === 150 && c24.x.ue === 75 && c24.y.ue === 25 && c24.y.e === 150, text: 'Zuschnitt HX 257.63: bei 2.50 m bleiben 2.5 cm Überstand, bei 2.475 m fällt der Stab auf der Schnittkante weg (15 cm), bei 2.40 × 1.00 m 7.5 und 2.5 cm' });
  const querM = mattenLage(lagerM('K188', { L: 1500, B: 4000 }));
  const grossM = mattenLage(lagerM('K188', { L: 7000, B: 3000 }));
  checks.push({ ok: querM.gedreht && querM.FL === 2000 && querM.FB === 5000 && querM.L === 1500 && querM.B === 4000 && querM.ys.length === 33 && querM.xs.length === 14 && querM.cut && !grossM.gedreht && grossM.L === 5000 && grossM.B === 2000, text: 'Zuschnitt quer aus der Matte (1.50 × 4.00 m aus 5 × 2 m): Format und Stäbe mitgedreht; zu grosses Stück wird auf das Format begrenzt' });
  const zLay = mattenLage(lagerM('Z442.6'));
  checks.push({ ok: zLay.zmatte && zLay.xs.length === 37 && zLay.ys.filter((b) => b.rand).every((b) => b.ds === 6) && zLay.ys.filter((b) => !b.rand).every((b) => b.ds === 8) && matteSvg(lagerM('Z442.6')).includes('längs Ø 8, Rand Ø 6'), text: 'Z 442.6: 37 Querstäbe, Randstäbe Ø 6, Innenstäbe Ø 8, Lupe nennt beide' });
  // Kontaktschatten: Strichfolge läuft auch bei 120 Stäben nicht weg (Mitte jedes Strichs auf dem Stab)
  const stellen = Array.from({ length: 120 }, (_, i) => ({ c: 1.85 + i * 3.6667, on: 2.33 }));
  const folge = kontaktFolge(stellen);
  let lauf = 0, drift = 0;
  stellen.forEach((st, i) => { lauf += folge[1 + 2 * i]; drift = Math.max(drift, Math.abs(lauf + folge[2 + 2 * i] / 2 - st.c)); lauf += folge[2 + 2 * i]; });
  checks.push({ ok: folge.length === 243 && drift <= 0.11, text: `Kontaktschatten: Strichfolge für 120 Stäbe bleibt auf den Stäben (grösste Abweichung ${drift.toFixed(2)} px)` });
  // Miniskizze: ausdünnen gleichmässig und symmetrisch (keine Streifen), lockere Matten bleiben vollständig
  const viele = Array.from({ length: 120 }, (_, i) => ({ p: 50 + i * 100, ds: 8 }));
  const duenn = ausduennen(viele, 140 / 12000);
  const abst = duenn.slice(1).map((b, i) => Math.round((b.p - duenn[i].p) * 140 / 12000 * 100) / 100);
  checks.push({ ok: duenn.length === 40 && new Set(abst).size === 1 && abst[0] >= 2.6 && duenn[0].p + duenn[duenn.length - 1].p === 12000 && ausduennen(viele, 290 / 12000).length === 60 && ausduennen(viele, 0.05).length === 120 && ausduennen(viele.slice(0, 2), 0.001).length === 2, text: `Miniskizze 12 m: jeder 3. Stab bei 150 px (Abstand ${abst[0]} px), jeder 2. bei 300 px, gleichmässig und symmetrisch` });
  // verschiedene Ø bleiben unterscheidbar (Strichbreiten in Übersicht und Lupe)
  const sw = (svg) => new Set([...svg.matchAll(new RegExp('stroke="#2a3038" stroke-width="([\\d.]+)"', 'g'))].map((x) => x[1]));
  checks.push({ ok: sw(matteSvg(listeM(4200, 2300, 6, 150, 10, 200))).size >= 4 && sw(matteSvg(listeM(12000, 3000, 6, 50, 16, 50))).size >= 4 && sw(matteSvg(listeM(4200, 2300, 6, 150, 10, 200), { width: 322, height: 240 })).size >= 2, text: 'Ø 6 und Ø 10 (auch Ø 6/16 bei 50er-Teilung): verschiedene Stabbreiten in Übersicht, Lupe und schmaler Skizze' });
  // ---- Zoom-Ansicht im Editor (matteZoomSvg): bemasst, was im Bild ist ----
  const zW = 560, zH = 347;
  const kz = lagerM('K335');
  const zfr = zoomRahmen(kz, { width: zW, height: zH });
  const zFit = matteZoomSvg(kz, { width: zW, height: zH });
  const ecke = zoomUm(null, 6, zW - 70, zfr.area.y1 - 55, zfr);
  const zEcke = matteZoomSvg(kz, { width: zW, height: zH, view: ecke });
  checks.push({ ok: zFit.includes('>500<') && zFit.includes('>200<') && !zFit.includes('>15<') && !zFit.includes('fill-opacity="0.15"') && zEcke.includes('>15<') && zEcke.includes('>10<') && zEcke.includes('>2.5<') && zEcke.includes('fill="#fff7ed"') && zEcke.includes('fill-opacity="0.15"') && !zEcke.includes('>500<'), text: 'Zoom K 335: eingepasst 500 × 200 ohne Teilungen; in der Ecke unten rechts Teilung 15, Überstände 10 und 2.5 (rostfarben), Kärtchen mit dem Ausschnitt, kein Gesamtmass mehr' });
  // Rechnen der Ansicht: Grenzen, Punkt unter dem Zeiger bleibt, Schieben endet am Rand
  const acx = (zfr.area.x0 + zfr.area.x1) / 2, acy = (zfr.area.y0 + zfr.area.y1) / 2;
  const unter = (v, sx, sy) => [v.cx + (sx - acx) / v.k, v.cy + (sy - acy) / v.k];
  const v1 = zoomUm(fitView(zfr), 3, 200, 150, zfr);
  const [ax, ay] = unter(fitView(zfr), 200, 150), [bx, by] = unter(v1, 200, 150);
  const ganzRechts = schiebeView(v1, -1e6, 0, zfr);
  const xL = acx + (5000 - ganzRechts.cx) * ganzRechts.k;
  checks.push({ ok: clampView({ k: 1e-6 }, zfr).k === zfr.kMin && clampView({ k: 99 }, zfr).k === zfr.kMax && Math.abs(ax - bx) < 0.01 && Math.abs(ay - by) < 0.01 && Math.abs(v1.k / fitView(zfr).k - 3) < 1e-9 && Math.abs(xL - (zfr.area.x1 - 62)) < 0.01 && !istGezoomt(null, zfr) && !istGezoomt(fitView(zfr), zfr) && istGezoomt(v1, zfr), text: `Zoom rechnen: zwischen eingepasst und ${zfr.kMax.toFixed(2)} px/mm, der Punkt unter dem Zeiger bleibt stehen, Schieben endet am Rand (Platz für die Masse)` });
  const fang = randFang(ecke, zfr);
  const fX = acx + (5000 - fang.cx) * fang.k, fY = acy + (2000 - fang.cy) * fang.k;
  const mitteV = zoomUm(null, 10, zW / 2, acy, zfr);
  const fM = randFang(mitteV, zfr);
  checks.push({ ok: Math.abs(fX - (zfr.area.x1 - 62)) < 0.01 && Math.abs(fY - (zfr.area.y1 - 50)) < 0.01 && fang.k === ecke.k && fM.cx === mitteV.cx && fM.cy === mitteV.cy, text: 'Doppelklick in die Ecke: der Rand rückt herein, bis seine Masse Platz haben; mitten in der Matte bleibt die Ansicht' });
  const kleinCut = lagerM('K188', { L: 600, B: 400 });
  const kfr = zoomRahmen(kleinCut, { width: zW, height: zH });
  const zz = lagerM('Z248.5');
  const zzfr = zoomRahmen(zz, { width: zW, height: zH });
  const zRand = matteZoomSvg(zz, { width: zW, height: zH, view: zoomUm(null, 5, zW / 2, zzfr.area.y1 - 55, zzfr) });
  checks.push({ ok: fitView(kfr).k > kfr.kMin * 3 && matteZoomSvg(kleinCut, { width: zW, height: zH }).includes('>60<') && zRand.includes('>10<') && zRand.includes('>2.5<') && zRand.includes('Lage angenommen'), text: 'Zoom: kleiner Zuschnitt 0.60 × 0.40 füllt eingepasst das Bild; Z 248.5 am Rand: Randzone 10 cm und Überstand 2.5 cm bemasst' });
  // streng: alle Matten × Flächen × Ansichten – nichts ausserhalb der Zeichenfläche (der beschnittene Teil zählt nicht),
  // keine ungültigen Zahlen, keine Pillen übereinander
  const zSchlecht = [];
  const pillen = (svg) => [...svg.matchAll(/<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)" rx=/g)].map((x) => x.slice(1, 5).map(Number));
  for (const [name, mm] of faelle) {
    for (const [w, h] of [[300, 240], [560, 347], [937, 600]]) {
      const fr = zoomRahmen(mm, { width: w, height: h });
      const ansichten = { eingepasst: null, ecke: zoomUm(null, 6, w - 60, fr.area.y1 - 50, fr), mitte: zoomUm(null, 10, w / 2, (fr.area.y0 + fr.area.y1) / 2, fr), obenlinks: zoomUm(null, 5, 50, fr.area.y0 + 40, fr), ganz: zoomUm(null, 1e4, w - 60, fr.area.y1 - 50, fr) };
      for (const [an, view] of Object.entries(ansichten)) {
        const svg = matteZoomSvg(mm, { width: w, height: h, view });
        if (/NaN|undefined|Infinity/.test(svg)) { zSchlecht.push(`${name} ${w}×${h} ${an}: ungültige Zahl`); continue; }
        const e = svgFehler(svg.replace(/<g clip-path=[^>]*>[\s\S]*?<\/g>/, ''), w, h);
        if (e.length) zSchlecht.push(`${name} ${w}×${h} ${an}: ${e[0]}`);
        const P = pillen(svg);
        for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
          const [x1, y1, w1, h1] = P[i], [x2, y2, w2, h2] = P[j];
          if (x1 < x2 + w2 - 0.5 && x2 < x1 + w1 - 0.5 && y1 < y2 + h2 - 0.5 && y2 < y1 + h1 - 0.5) zSchlecht.push(`${name} ${w}×${h} ${an}: Pillen übereinander`);
        }
      }
    }
  }
  checks.push({ ok: zSchlecht.length === 0, text: `Zoom streng: ${faelle.length} Matten × 3 Flächen × 5 Ansichten – nichts ragt hinaus, keine Pille über einer anderen${zSchlecht.length ? ` (${zSchlecht.length} Fehler, z. B. ${[...new Set(zSchlecht)].slice(0, 6).join(' | ')})` : ''}` });
  // Schrift der Zoom-Skizze: matten-ui.js zeichnet sie so breit wie ihre Box (mindestens 300), eine Einheit ist also ein
  // px – jede Beschriftung (Kopf, Masse, Knicke, Fuss) mindestens 11, auch schmal (Handy) und gezoomt
  {
    const gebogen = mitBiegung({ ...withKatalog(createMatte(), 'K188'), L: 6000, biegung: { stab: 'laengs', schenkel: biegeForm('u', 6000) } });
    let klein = Infinity, wo = '', n = 0;
    for (const [name, mm] of [...faelle, ['U-Matte', gebogen]]) {
      for (const [w, h] of [[300, 240], [330, 240], [468, 290], [724, 449], [1364, 460]]) {
        const fr = zoomRahmen(mm, { width: w, height: h });
        for (const view of [null, zoomUm(null, 6, w - 60, fr.area.y1 - 50, fr), zoomUm(null, 1e4, w / 2, (fr.area.y0 + fr.area.y1) / 2, fr)]) {
          for (const [, s, t] of matteZoomSvg(mm, { width: w, height: h, view }).matchAll(/<text[^>]*font-size="([\d.]+)"[^>]*>([^<]*)</g)) {
            n++;
            if (+s < klein) { klein = +s; wo = `${name} ${w} px: «${t}»`; }
          }
        }
      }
    }
    checks.push({ ok: klein >= 11 && n > 1000, text: `Zoom-Skizze im Editor: Schrift mindestens 11 px (kleinste ${klein} bei ${wo}, ${n} Beschriftungen, Breite 300 bis 1364 px)` });
  }
  // Druck und CSV der Mattenliste
  const pm = createModel();
  pm.projekt.listen[0] = createListe({ art: 'matten', listeNr: 'M-1', matten: Array.from({ length: 12 }, (_, i) => sanitizeMatte({ ...(i % 2 ? lm : k188), id: 'p' + i, pos: i + 1 })) });
  const html = renderPrint(pm, {});
  const pagesN = (html.match(/class="pp-page /g) || []).length;
  checks.push({ ok: pagesN === 3 && html.includes('Mattenliste Nr.') && html.includes('Zusammenfassung der Mattenliste') && (html.match(/<tr><td class="c strong">/g) || []).length === 12, text: 'Druck Mattenliste: Deckblatt mit Zusammenfassung je Typ, 12 Matten auf 2 Seiten (10 pro Seite)' });
  const csv = listToCsv(pm).split(/\r\n/);
  checks.push({ ok: csv[0].includes('Typ;Länge m;Breite m;Ø längs mm') && csv[1].startsWith('1;;4;Lagermatte;K 188;5.00;2.00') && csv[2].startsWith('2;;3;Listenmatte;;4.20;2.30;8;150;8;150'), text: 'CSV Mattenliste: Art, Typ, Masse, Stäbe der Listenmatte, Gewicht' });
  // Rechnungsprüfung 23.12.2026, RB-11: zwei freie Typen gleichen Namens – beide Zeilen mit Format
  const frei2 = summarizeMatten({ matten: [
    sanitizeMatte({ pos: 1, stk: 2, art: 'lager', katalog: 'frei', typ: 'Q 257', L: 5000, B: 2150, formatL: 5000, formatB: 2150, kgFormat: 44 }),
    sanitizeMatte({ pos: 2, stk: 3, art: 'lager', katalog: 'frei', typ: 'Q 257', L: 6000, B: 2150, formatL: 6000, formatB: 2150, kgFormat: 52.8 }),
    sanitizeMatte({ pos: 3, stk: 1, art: 'lager', katalog: 'frei', typ: 'Q 257', L: 4000, B: 2150, formatL: 4000, formatB: 2150, kgFormat: 35.2 }),
  ] });
  const typen = frei2.lager.map((r) => r.typ);
  checks.push({ ok: typen.length === 3 && typen.every((t) => /^Q 257 \(\d\.00 × 2\.15 m\)$/.test(t)) && new Set(typen).size === 3, text: `Zusammenzug: drei freie Typen «Q 257» mit verschiedenem Format – jede Zeile mit Format (${typen.join(' | ')})` });
  return [{ title: 'Bewehrungsmatten', checks }];
}
