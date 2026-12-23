// Tests zur Darstellungs- und Änderungsprüfung vom 23.12.2026 (Funde OZ-…, OU-…, Ä-…): Skizzen ohne Überlappung,
// Hinweise statt still weggelassener Teile, Zellen und Kopfleiste ohne Abschneiden. Was nur im Browser sichtbar wird
// (Breiten, Umbruch), prüfen die Tests an der CSS-Regel bzw. am Quelltext; gemessen wurde mit Brave headless.
import { compactSvg, LISTE_MINI } from './sketch.js';
import { exampleModel } from './example.js';
import { createMatte, withKatalog, biegeForm, mitBiegung } from './matten.js';
import { matteSvg } from './matten-svg.js';
import { schnittPlan, schnittSvg, SCHNITT_BILDSCHIRM } from './matten-schnitt.js';
import { createModel, createListe, createPosition, sanitizeModel, replacedNote } from './model.js';

const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
async function source(path) {
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  }
  return (await fetch(path, { cache: 'no-store' })).text();
}
// Rumpf der ersten Regel, deren Selektor genau sel ist (auch eingerückt in @container/@media)
const regel = (css, sel) => {
  const i = css.indexOf(`${sel} {`);
  return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
};
// Inhalt eines @container-/@media-Blocks (bis zur passenden schliessenden Klammer)
const block = (css, kopf) => {
  const i = css.indexOf(kopf);
  if (i < 0) return '';
  let tiefe = 0;
  for (let j = css.indexOf('{', i); j < css.length; j++) {
    if (css[j] === '{') tiefe++;
    else if (css[j] === '}' && --tiefe === 0) return css.slice(i, j + 1);
  }
  return '';
};

// Abstand der Gradzahl («135°») zum Stab: Schriftrechteck gegen die Stabmittellinie minus halbe Strichbreite
const textW = (txt, size) => [...String(txt)].reduce((w, ch) => w + (ch === '.' || ch === ' ' || ch === '·' ? 0.3 : ch === '°' ? 0.42 : 0.6), 0) * size;
function winkelAbstand(svg) {
  const d = /<path d="([^"]+)"[^>]*stroke-width="([\d.]+)"/.exec(svg);
  if (!d) return Infinity;
  const nums = d[1].match(/-?\d+(\.\d+)?/g).map(Number);
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] });
  const rectSeg = (r, a, b) => {
    let best = Infinity;
    for (let i = 0; i <= 40; i++) {
      const p = { x: a.x + ((b.x - a.x) * i) / 40, y: a.y + ((b.y - a.y) * i) / 40 };
      best = Math.min(best, Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1), Math.max(r.y0 - p.y, 0, p.y - r.y1)));
    }
    return best;
  };
  let min = Infinity;
  for (const t of svg.matchAll(/<text class="lbl angle" x="([-\d.]+)" y="([-\d.]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]+)</g)) {
    const x = +t[1], y = +t[2], fs = +t[3], w = textW(t[4], fs);
    const r = { x0: x - w / 2, x1: x + w / 2, y0: y - 0.36 * fs, y1: y + 0.36 * fs };
    for (let i = 1; i < pts.length; i++) min = Math.min(min, rectSeg(r, pts[i - 1], pts[i]) - Number(d[2]) / 2);
  }
  return min;
}

export async function testGroups() {
  const checks = [];
  const [css, printCss, app, mui] = await Promise.all([source('css/eisenlister.css'), source('css/print.css'), source('js/app.js'), source('js/matten-ui.js')]);

  // OZ-2: «135°» lag in Liste, Druck und Excel 1.1 px im Stab (Beispiel Pos. 11) – jetzt überall mind. 1 px frei
  const stile = { Liste: LISTE_MINI, Druck: { width: 380, height: 110, fontSize: 15, fixedSize: false, rollLabel: false }, Excel: { width: 420, height: 150, fontSize: 17 } };
  const eng = [];
  for (const p of exampleModel({ today: '1.1.2026' }).projekt.listen[0].positionen) {
    for (const [name, o] of Object.entries(stile)) {
      const a = winkelAbstand(compactSvg(p.form.schenkel, p.ds, p.rolle || 'd3', o));
      if (a < 1) eng.push(`${name} Pos. ${p.pos}: ${a.toFixed(1)} px`);
    }
  }
  checks.push({ ok: eng.length === 0, text: `OZ-2: Gradzahlen im Beispiel (Liste, Druck, Excel) mind. 1 px vom Stab${eng.length ? ` – zu nah: ${eng.join('; ')}` : ''}` });

  // OZ-3: Zuschnitt grösser als die Matte und Knick ausserhalb des gezeichneten Stücks werden genannt, nicht still weggelassen
  const gross = matteSvg({ ...withKatalog(createMatte(), 'K188'), L: 7000, B: 3000 }, { width: 560, height: 360 });
  checks.push({ ok: gross.includes('Zuschnitt grösser als die Matte') && /gezeichnet 5\.00 × 2\.00 m/.test(gross), text: 'OZ-3: Zuschnitt 7.00 × 3.00 m aus K188 – Skizze sagt «grösser als die Matte, gezeichnet 5.00 × 2.00 m»' });
  const knick = matteSvg(mitBiegung({ ...withKatalog(createMatte(), 'K188'), L: 7000, B: 2000, biegung: { stab: 'laengs', schenkel: biegeForm('u', 7000) } }), { width: 560, height: 360 });
  checks.push({ ok: /Knick 2 ausserhalb der Matte/.test(knick), text: 'OZ-3: U-Matte 7.00 m aus K188 – Knick 2 liegt ausserhalb der gezeichneten Matte und wird genannt' });

  // Ä-9: schmale Reste (320 × 20, 20 × 150 cm) fehlten in der Schneideskizze am Bildschirm, im Druck standen sie
  const l = createListe({ art: 'matten' });
  l.matten = [];
  const add = (m) => l.matten.push({ ...m, id: `t${l.matten.length}`, pos: l.matten.length + 1 });
  add(createMatte({ stk: 12 }));
  add({ ...withKatalog(createMatte(), 'K335'), stk: 4, L: 3200, B: 1800 });
  add({ ...withKatalog(createMatte(), 'HX424.63'), stk: 6 });
  add({ ...withKatalog(createMatte(), 'Z348.5'), stk: 3, L: 2400, B: 1500 });
  const reste = schnittPlan(l).gruppen.flatMap((g) => (g.bilder || []).map((b) => schnittSvg(g, b, { ...SCHNITT_BILDSCHIRM, id: 't' }))).join('');
  checks.push({ ok: reste.includes('>Rest 320 × 20<') && reste.includes('>Rest 20 × 150<'), text: 'Ä-9: Schneideskizze am Bildschirm beschriftet auch schmale Reste (320 × 20, 20 × 150)' });

  // Ä-8: Teilen-Link mit ersetzten Werten spricht vom Link, nicht von der Datei; «Liste …,» steht je Liste nur einmal
  const raw = createModel();
  raw.projekt.listen[0].listeNr = 'A-1';
  raw.projekt.listen[0].positionen = [createPosition({ pos: 1, stk: '12a' }), createPosition({ pos: 2, stk: '3x' })];
  const l2 = createListe({ listeNr: 'B-2' });
  l2.positionen = [createPosition({ pos: 1, stk: '4y' })];
  raw.projekt.listen.push(l2);
  const r = JSON.parse(JSON.stringify(raw));
  const model = sanitizeModel(r);
  const link = replacedNote(r, model, 8, 'im Link');
  const datei = replacedNote(r, model);
  const share = await source('js/share.js');
  checks.push({ ok: link.startsWith('Unsinnige Werte im Link ersetzt') && datei.startsWith('Unsinnige Werte in der Datei ersetzt') && share.includes("replacedNote(raw, model, 8, 'im Link')"), text: 'Ä-8: Meldung beim Teilen-Link sagt «im Link», beim Öffnen einer Datei «in der Datei»' });
  checks.push({ ok: link.includes('Liste A-1, Pos. 1: Stk. «12a» → 1; Pos. 2: Stk. «3x» → 1; Liste B-2, Pos. 1: Stk.'), text: `Ä-8: «Liste …,» nur beim ersten Wert jeder Liste (kürzere Meldung)${link.includes('Liste A-1, Pos. 1') ? '' : ` – ${link}`}` });
  // Ä2-5: zwei verschiedene Listen mit derselben Nr. – jede behält ihren Vorsatz, Werte derselben Liste weiter gekürzt
  const gleich = JSON.parse(JSON.stringify(raw));
  gleich.projekt.listen[1].listeNr = 'A-1';
  gleich.projekt.listen[1].positionen.push(createPosition({ pos: 2, stk: '5z' }));
  const zwei = replacedNote(gleich, sanitizeModel(JSON.parse(JSON.stringify(gleich))));
  checks.push({ ok: zwei.includes('Liste A-1, Pos. 1: Stk. «12a» → 1; Pos. 2: Stk. «3x» → 1; Liste A-1, Pos. 1: Stk. «4y» → 1; Pos. 2: Stk. «5z» → 1.'), text: `Ä2-5: zwei Listen «A-1» – die zweite beginnt wieder mit «Liste A-1,»${zwei.includes('Liste A-1, Pos. 1: Stk. «4y»') ? '' : ` – ${zwei}`}` });

  // OZ-1 / OU-4: Dunkel nur die äussere Skizze umkehren – die gebogene Matte hat innere SVG, sonst doppelt (wieder dunkel)
  const doppelt = /html\[data-theme="dark"\][^{]*td\.(?:mat-mini|form) svg\s*\{[^}]*invert/.test(css);
  checks.push({ ok: !doppelt && /td\.mat-mini > svg \{ filter: invert/.test(css) && /td\.form > svg \{[^}]*invert/.test(css), text: 'OZ-1/OU-4: Dunkel – Miniskizzen nur das äussere SVG umkehren (gebogene Matte nicht doppelt)' });

  // OU-1: Handy – Knöpfe der Kopfleiste brechen um statt die Seite auf 409–425 px zu verbreitern; Menü «⋯» an der Seitenbreite
  const handy = block(css, '@container app (max-width: 430px) {\n  .unsaved .unsaved-short');
  checks.push({ ok: /\.topbar \.actions \{[^}]*flex-wrap: wrap/.test(handy) && /\.more-menu > \.more-body \{ width: min\(280px, calc\(100cqi/.test(handy), text: 'OU-1: Kopfleiste bis 430 px umbrechend, Menü «⋯» nicht breiter als die Seite (auch Schrift 150 %)' });

  // OU-2 / Ä2-1: Raster der Positions-/Mattenliste genau dann, wenn die einzeilige Tabelle nicht passt – gemessen
  // (app.js watchListFit setzt .raster), nicht an einer festen Grenze (760 px: ✕ ragte hinaus; 900 px: Raster trotz Platz)
  const fit = /function watchListFit\(\) \{[\s\S]*?\n\}/.exec(app);
  checks.push({ ok: !/@container liste \(max-width: (760|900)px\)/.test(css) && /#posTable:where\(\.raster\) tr \{ display: grid/.test(css.replace('#posTable:where(.raster) tr, #matTable:where(.raster) tr', '#posTable:where(.raster) tr'))
    && Boolean(fit) && /ResizeObserver/.test(fit[0]) && /MutationObserver/.test(fit[0]) && fit[0].includes('wrap.scrollWidth > wrap.clientWidth') && fit[0].includes("classList.toggle('raster', over)") && app.includes('  watchListFit();'),
    text: 'OU-2/Ä2-1: Listenraster, sobald die einzeilige Tabelle nicht in die Liste passt (gemessen, jede Schriftgrösse und jeder Inhalt)' });
  // Ä2-2: ↑ ↓ an den festen Spuren des Rasters (Stäbe 512 + 30 px, Matten 514 + 30 px), nicht schon unter 550 px
  const pfeile = (kopf, tab) => new RegExp(`@container liste \\(width < ${kopf}px\\) \\{[^}]*${tab} tr \\{[^}]*\\}\\s*${tab} td\\.tools button:is\\(\\[data-act="up"\\], \\[data-act="down"\\]\\) \\{ display: none; \\}`).test(css);
  checks.push({ ok: pfeile(542, '#posTable') && pfeile(544, '#matTable') && !css.includes('@container liste (max-width: 550px)'), text: 'Ä2-2: ↑ ↓ bleiben bis 542 px (Stäbe) bzw. 544 px (Matten) Listenbreite' });

  // OU-3: Typ in der Mattenliste (Handy, Schrift 125 %) bricht um statt in die Spalte «Länge» zu laufen
  checks.push({ ok: /#matTable:where\(\.raster\) td\.mat-typ-cell \{ white-space: normal/.test(css) && mui.includes('Listen&shy;matte') && mui.includes(".replace(/\\//g, '/<wbr>')"), text: 'OU-3: Typ der Mattenliste bricht in der schmalen Spalte um (Listen-matte, 50/500/50)' });
  // Ä2-7: … aber nur, wo nötig: «Ø 10/150» beisammen, «·» am Zeilenende, Masse der Biegung als eigener Block (bricht zuerst
  // nach «gebogen»), Typ 1.5 Teile und ohne Rand rechts
  checks.push({ ok: mui.includes('<small>Ø&nbsp;${m.laengs.ds}/${m.laengs.e}&nbsp;· Ø&nbsp;${m.quer.ds}/${m.quer.e}</small>') && mui.includes('<span class="mat-masse">')
    && /\.mat-masse \{ display: inline-block; \}/.test(css) && /td\.mat-typ-cell \{ white-space: normal; min-width: 0; padding-right: 0; \}/.test(css) && !/minmax\(\d+px, 1\.[34]fr\)/.test(css),
    text: 'Ä2-7: Typ der Mattenliste bricht nur, wo nötig (nicht nach «Ø», «·» am Zeilenende, «gebogen» vor den Massen)' });
  // Ä2-3 / Ä2-4: ungültige Stk.-Eingabe gehört zur bearbeiteten Matte – nicht in die nächste («Abbrechen»), und eine gültige
  // Zahl aus der Tabellenzeile ersetzt sie
  const frisch = /function fresh\(from = draft\) \{[\s\S]*?\n  \}/.exec(mui);
  checks.push({ ok: Boolean(frisch) && frisch[0].includes('delete draft.stkText'), text: 'Ä2-3: «Abbrechen» → «Neue Matte» beginnt ohne die ungültige Stk.-Eingabe' });
  checks.push({ ok: mui.includes('if (editingId === m.id) { draft.stk = m.stk; delete draft.stkText; }'), text: 'Ä2-4: Stk. in der Tabellenzeile ersetzt auch eine ungültige Eingabe im Formular' });

  // Ä-2: Biegerollen-Zeile (Schenkel + Auswahl) bricht am Handy um statt aus der Karte zu ragen
  checks.push({ ok: /flex-wrap: wrap; max-width: 100%/.test(regel(css, '.bend-roll')) && /max-width: 100%/.test(regel(css, '.bend-roll select')), text: 'Ä-2: Biegerolle je Biegung bleibt in der Karte (Zeile bricht um)' });

  // Ä-4: Prüfmeldung zum Betonvolumen wird nicht mehr mit … abgeschnitten; «100 000 m³» bricht nicht auseinander
  const beton = regel(css, '#betonOut');
  checks.push({ ok: !/nowrap|ellipsis/.test(beton) && app.includes("'ungültig: über 0 bis 100\\u00a0000\\u00a0m³'"), text: 'Ä-4: Betonvolumen – Meldung bricht um statt abgeschnitten zu werden' });

  // Ä-5: Projektzusammenfassung mit Warnung und Abzeichen «Matten» in der Listenübersicht ohne Abschneiden
  checks.push({ ok: /white-space: normal/.test(regel(css, '.head-summary.has-warn')) && app.includes("classList.toggle('has-warn'") && app.includes('<span class="list-nr">') && /white-space: nowrap/.test(regel(css, '.lists-table td:nth-child(2) > .list-nr')), text: 'Ä-5: Zusammenfassung mit Warnung bricht um, «Matten» steht unter der Listennummer' });

  // Ä-6: ungültige Matten-Stückzahl bleibt beim Wechsel/Neuladen stehen (rot), statt still die alte Zahl zu zeigen
  checks.push({ ok: mui.includes('stkFieldText(draft)') && /d\.stkText = text/.test(mui) && /typeof draft\.stkText === 'string'/.test(mui), text: 'Ä-6: Matten-Stückzahl «7,5» bleibt als Eingabe mit Fehlermeldung stehen (Wechsel, Hinzufügen gesperrt, Neuladen)' });

  // Ä-7 / OU-12: Druck – «Position» mit Luft zum Rand, «119.56 kg/Stk.» in einer Zeile (Zeilenhöhe fest: Seitenumbruch gleich)
  checks.push({ ok: /\.pp-pos th:nth-child\(1\) \{ width: 15mm; \}/.test(printCss) && /\.pp-mat th:nth-child\(1\) \{ width: 15mm; \}/.test(printCss) && /\.pp-mat th:nth-child\(6\) \{ width: 21mm; \}/.test(printCss), text: 'Ä-7/OU-12: Druck – Spalte «Position» 15 mm, «kg/Stk.» der Matten 21 mm' });

  // Ä2-6: Druck – Stk. bis 99 999 (9.3 mm) mit Rand und Luft in Stab- und Mattenliste; «Position» und «kg/Stk.» bleiben
  checks.push({ ok: /\.pp-pos th:nth-child\(2\) \{ width: 14mm; \}/.test(printCss) && /\.pp-mat th:nth-child\(2\) \{ width: 14mm; \}/.test(printCss)
    && /\.pp-pos th:nth-child\(3\) \{ width: 11mm; \}/.test(printCss) && /\.pp-mat th:nth-child\(4\), \.pp-mat th:nth-child\(5\) \{ width: 13\.5mm; \}/.test(printCss),
    text: 'Ä2-6: Druck – Spalte «Stk.» 14 mm (fünfstellige Stückzahl mit Luft), Breite von Ø bzw. Länge/Breite' });

  return [{ title: 'Darstellung und Änderung (Prüfung 23.12.2026)', checks }];
}
