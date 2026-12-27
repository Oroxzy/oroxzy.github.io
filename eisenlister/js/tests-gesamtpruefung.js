// Tests zur Gesamtprüfung vom 26.12.2026 (Opus, mit Gegenprüfer): je bestätigtem Fund ein Fall, der vorher falsch lief.
import { exampleModel } from './example.js';
import { summarize, checkPosition, fitsRectMm } from './rebar-core.js';
import { weightByBg } from './figure.js';
import { createMatte, withKatalog, sanitizeMatte, matteFigures, summarizeMatten, checkMatte } from './matten.js';
import { zuschnitte } from './matten-schnitt.js';
import { listToCsv } from './csv.js';
import { tsvToPositions } from './inputs.js';
import { readZip, writeZip, text, utf8 } from './zip.js';
import { numText } from './xlsx-template.js';
import { buildXlsx, DEFAULT_TEMPLATE_URL } from './xlsx-export.js';
import { positionFigures } from './rebar-core.js';
import { posBemClass, renderPrint } from './print.js';
import { createModel, createPosition, sanitizeModel } from './model.js';

const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
async function vorlage(url) {
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    return new Uint8Array(readFileSync(new URL(`../${url}`, import.meta.url)));
  }
  return new Uint8Array(await (await fetch(url)).arrayBuffer());
}
const stubRaster = async (img, maxW, maxH) => ({ png: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), svg: img.svg || null, w: Math.min(maxW, 120), h: Math.min(maxH, 40) });
async function source(file) {
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
  }
  return (await fetch(`js/${file}`)).text();
}
// feste Zufallsfolge (gleiche Fälle in Node und im Browser)
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const c = (v) => Math.round(v * 100);

export async function testGroups() {
  const checks = [];

  // GP-S1 (Bereich Stäbe, F2/B1): Die Zeile «Bearbeitet nach Bearbeitungsgrad» ergab zusammengezählt nicht «Total
  // bearbeitet» (Beispiel mit Pos. 4 auf 6 Stk.: 306.22 gegen 306.21 kg), weil sie die gerundeten Zeilen-Gewichte summierte.
  {
    const l = exampleModel({ today: '26.12.2026' }).projekt.listen[0];
    l.positionen[3].stk = 6;
    const w = weightByBg(l);
    const s = summarize(l);
    checks.push({ ok: c(w[1]) + c(w[2]) + c(w.S) === c(s.totalBearbKg) && c(w.Fix) === c(s.totalFixKg) && w.frei <= w.S,
      text: `Beispiel, Pos. 4 mit 6 Stk.: BG 1 + BG 2 + BG S = ${((c(w[1]) + c(w[2]) + c(w.S)) / 100).toFixed(2)} kg = Total bearbeitet ${s.totalBearbKg.toFixed(2)} kg, Fix ${w.Fix} = ${s.totalFixKg}` });
    const r = rng(20261226);
    let bad = 0; let n = 0; let first = '';
    for (let t = 0; t < 400; t++) {
      const l2 = exampleModel({ today: '26.12.2026' }).projekt.listen[0];
      for (const p of l2.positionen) p.stk = 1 + Math.floor(r() * 97);
      const w2 = weightByBg(l2);
      const s2 = summarize(l2);
      n++;
      if (c(w2[1]) + c(w2[2]) + c(w2.S) !== c(s2.totalBearbKg) || c(w2.Fix) !== c(s2.totalFixKg)) {
        bad++;
        if (!first) first = ` (z. B. ${((c(w2[1]) + c(w2[2]) + c(w2.S)) / 100).toFixed(2)} ≠ ${s2.totalBearbKg.toFixed(2)})`;
      }
    }
    checks.push({ ok: bad === 0, text: `BG-Summe = Total bearbeitet in ${n - bad} von ${n} Zufallslisten${first}` });
    const app = await source('app.js');
    const fn = app.slice(app.indexOf('function renderSummary()'), app.indexOf('function renderSummary()') + 2500);
    checks.push({ ok: /weightByBg\(liste\(\)[,)]/.test(fn) && !/bg\[r\.fig\.bg\] \+= r\.f\.kgTotal/.test(fn), text: 'Zusammenzug der App nimmt die BG-Gewichte aus weightByBg (nicht die Summe der gerundeten Zeilen)' });
  }

  const P = (ds, schenkel, rolle = 'd3') => ({ stk: 2, ds, rolle, form: { vorlage: null, params: null, schenkel } });
  const lv = (p, level, re) => checkPosition(p).some((m) => m.level === level && re.test(m.text));

  // GP-S2 (Stäbe, F4/B2): Anfangs- oder Endschenkel kürzer als der Bogen daneben endet im Bogen – vorher nur die Warnung
  // «kürzer als der Mindestschenkel», Hinzufügen möglich; derselbe Fall am Mittelschenkel war schon ein Fehler.
  {
    const a = P(40, [{ L: 10, A: 90 }, { L: 3000, A: 0 }]);
    const b = P(12, [{ L: 10, A: 180 }, { L: 3000, A: 0 }]);
    const e = P(12, [{ L: 3000, A: 180 }, { L: 30, A: 0 }]);
    const ok = P(12, [{ L: 40, A: 180 }, { L: 3000, A: 0 }]); // 4 cm ≥ Bogen 3.6 cm: nur Mindestschenkel-Warnung
    checks.push({ ok: lv(a, 'error', /endet im Bogen/) && lv(b, 'error', /endet im Bogen/) && lv(e, 'error', /Schenkel 2 .*endet im Bogen/)
      && !lv(ok, 'error', /endet im Bogen/) && lv(ok, 'warn', /Mindestschenkel/),
      text: 'Ø 40 d3 1 cm / 90° (Bogen 18 cm), Ø 12 Haken 180° 1 cm (Bogen 3.6 cm), Endschenkel 3 cm: Fehler «endet im Bogen»; 4 cm bleibt Warnung' });
  }

  // GP-S3 (Stäbe, F5/B3): Ø ausserhalb der Reihe RL Anhang A (über Einfügen, Datei, Link) ohne jede Meldung.
  {
    const w = [25, 12.5, 7, 5, 60].filter((ds) => lv(P(ds, [{ L: 3000, A: 0 }]), 'warn', /kein Stab-Ø nach RL Anhang A/));
    const none = [6, 12, 40].filter((ds) => checkPosition(P(ds, [{ L: 3000, A: 0 }])).some((m) => /kein Stab-Ø/.test(m.text)));
    checks.push({ ok: w.length === 5 && none.length === 0, text: `Ø 25, 12.5, 7, 5, 60 mm: Warnung «kein Stab-Ø nach RL Anhang A» (${w.join(', ')}); Ø 6, 12, 40 ohne` });
  }

  // GP-S4 (Stäbe, F6/B4): Rechteck 2.4 × 12 m nur in 0.5°-Schritten gedreht – passende schräge Formen bekamen die Warnung
  // «Spezialtransport». 995/255 cm mit 30° passt bei 84.7–85.0°, 1000/250 bei 84.6–84.8°, 1010/240 bei 84.32°.
  {
    const fit = [[9950, 2550], [10000, 2500], [10100, 2400]].map(([a, b]) => fitsRectMm([{ L: a, A: 30 }, { L: b, A: 0 }]));
    const noFit = fitsRectMm([{ L: 11000, A: 90 }, { L: 3000, A: 0 }]) || fitsRectMm([{ L: 10300, A: 30 }, { L: 2500, A: 0 }]);
    const warn = lv(P(12, [{ L: 9950, A: 30 }, { L: 2550, A: 0 }]), 'warn', /Spezialtransport/);
    checks.push({ ok: fit.every(Boolean) && !noFit && !warn, text: `schräge Winkel 995/255, 1000/250, 1010/240 cm mit 30° passen in 2.4 × 12 m (${fit.join(', ')}), keine Warnung; 1100/300 mit 90° passt nicht` });
  }

  // GP-M1 (Matten, B4): Katalog-Lagermatte ohne L/B in der Datei wurde still ein Zuschnitt 5.00 × 2.00 m (HX 257.51:
  // 40.24 statt 43.1 kg, Z 248.6: 34.75 statt 41.7 kg). Jetzt ganze Matte im Format.
  {
    const r = ['HX257.51', 'Z248.6', 'K188'].map((id) => { const m = sanitizeMatte({ art: 'lager', katalog: id, stk: 1 }); const f = matteFigures(m); return { id, L: m.L, B: m.B, fl: m.formatL, fb: m.formatB, kg: f.kgStk, cut: f.cut }; });
    const frei = sanitizeMatte({ art: 'lager', katalog: 'frei', typ: 'Q 1', formatL: 6000, formatB: 2150, kgFormat: 40, stk: 1 });
    checks.push({ ok: r.every((x) => x.L === x.fl && x.B === x.fb && !x.cut) && Math.abs(r[0].kg - 43.1) < 0.005 && Math.abs(r[1].kg - 41.7) < 0.005 && frei.L === 6000 && frei.B === 2150,
      text: `Lagermatte ohne L/B aus der Datei = ganze Matte: ${r.map((x) => `${x.id} ${x.L} × ${x.B} mm ${x.kg.toFixed(2)} kg`).join(', ')}; eigener Typ ${frei.L} × ${frei.B}` });
  }

  // GP-M2 (Matten, B3): gleicher Name und Format, anderes kg/Matte (oder eigener Typ neben gleichnamigem Katalogtyp) –
  // zwei gleich lautende Zeilen im Zusammenzug und zwei gleich betitelte Gruppen in der Schneideskizze.
  {
    const l = { art: 'matten', matten: [] };
    const add = (m) => l.matten.push({ ...m, id: `g${l.matten.length}`, pos: l.matten.length + 1 });
    add({ ...createMatte(), katalog: 'frei', typ: 'Q 1', formatL: 5000, formatB: 2000, kgFormat: 30, L: 2000, B: 2000, stk: 1 });
    add({ ...createMatte(), katalog: 'frei', typ: 'Q 1', formatL: 5000, formatB: 2000, kgFormat: 31, L: 2000, B: 2000, stk: 1 });
    add({ ...withKatalog(createMatte(), 'K188'), L: 2000, B: 2000, stk: 1 });
    add({ ...createMatte(), katalog: 'frei', typ: 'K 188', formatL: 5000, formatB: 2000, kgFormat: 30.2, L: 2000, B: 2000, stk: 1 });
    const z = summarizeMatten(l).lager.map((x) => x.typ);
    const g = zuschnitte(l).gruppen.map((x) => x.typ);
    const eindeutig = (a) => new Set(a).size === a.length;
    checks.push({ ok: z.length === 4 && eindeutig(z) && eindeutig(g) && z.includes('K 188 (5.00 × 2.00 m, eigener Typ)') && z.includes('Q 1 (5.00 × 2.00 m, 31.00 kg/Matte)') && z.includes('K 188 (5.00 × 2.00 m)'),
      text: `gleich lautende Mattentypen unterscheidbar: ${z.join(' | ')}` });
  }

  // GP-M3 (Matten, M-1/B1): gebogener Lagermatten-Zuschnitt K 188 242.5 × 200 cm, Schenkel 127 / 115.5 cm – kein Hinweis,
  // obwohl die Lage der Querstäbe zum Knick vom Schnitt abhängt (im Schneideplan lag ein Querstab 5 mm neben dem Knick).
  {
    const mk = (legs) => sanitizeMatte({ ...withKatalog(createMatte(), 'K188'), L: 2425, B: 2000, stk: 2, biegung: { stab: 'laengs', schenkel: legs } });
    const h1 = checkMatte(mk([{ L: 1270, A: 90 }, { L: 1155, A: 0 }])).filter((x) => /Biegebereich/.test(x.text));
    const h2 = checkMatte(mk([{ L: 1155, A: 90 }, { L: 1270, A: 0 }])).filter((x) => /Biegebereich/.test(x.text));
    checks.push({ ok: h1.length === 1 && /hängt davon ab, wo das Stück aus der Matte geschnitten wird/.test(h1[0].text) && h2.length === 1 && /Mattenecke/.test(h2[0].text),
      text: `gebogener Zuschnitt: Hinweis zur Lage der Querstäbe je nach Schnitt (${h1.length} / ${h2.length} Hinweis)` });
  }

  // GP-A4 (Ausgaben, F-A4-1/B5 und F-A4-2/B6): eigene CSV zurück in die App – ein Tab in einer Bemerkung machte die ganze
  // Liste unlesbar (Tab als Trenner gewählt), und der Formel-Schutz «'» blieb in der Bemerkung stehen.
  {
    const mod = exampleModel({ today: '26.12.2026' });
    const l = mod.projekt.listen[0];
    const bems = ['mit\tTab innen', '-5 cm kürzen', '+41 79 000 00 00', '@Bauleitung', '=1+1', '-12'];
    bems.forEach((b, i) => { l.positionen[i].bemerkung = b; });
    const back = tsvToPositions(listToCsv(mod));
    const got = back.positions.slice(0, bems.length).map((p) => p.bemerkung);
    checks.push({ ok: back.errors.length === 0 && back.positions.length === l.positionen.length && JSON.stringify(got) === JSON.stringify(bems),
      text: `CSV mit Tab und Formel-Zeichen in Bemerkungen wieder eingefügt: ${back.positions.length} von ${l.positionen.length} Pos., Bemerkungen ${JSON.stringify(got)}` });
  }

  // GP-A2 (Ausgaben, F-A2-1/B3): eigene Excel-Vorlage ohne {{#DK}} bzw. ohne Kopffeld – Distanzkörbe und Bauteil fehlten
  // in der Datei ohne Meldung. F-A2-2/B4: «{{TOTAL_KG_FIX}} kg» ergab «0 kg» statt «0.00 kg» wie im Druck.
  {
    const tpl = await vorlage(DEFAULT_TEMPLATE_URL);
    const mod = exampleModel({ today: '26.12.2026' });
    const std = await buildXlsx(mod, {}, tpl, stubRaster);
    const files = await readZip(tpl);
    for (const [p, d] of files) if (/^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(p)) files.set(p, utf8(text(d).replace(/\{\{#?DK_?[A-Z_]*\}\}/g, '').replace(/\{\{BAUTEIL\}\}/g, '')));
    const eigen = await buildXlsx(exampleModel({ today: '26.12.2026' }), {}, await writeZip(files), stubRaster);
    const note = eigen.notes.join(' ');
    checks.push({ ok: std.notes.length === 0 && /keinen Platz für:.*Bauteil/.test(note) && /Distanzkörbe und Zubehör/.test(note),
      text: `eigene Vorlage ohne {{#DK}} und {{BAUTEIL}}: Meldung nennt beide (Standardvorlage: ${std.notes.length} Meldungen) – ${note.slice(0, 160)}` });
    const nur = exampleModel({ today: '26.12.2026' });
    nur.projekt.listen[0].positionen = nur.projekt.listen[0].positionen.filter((p) => positionFigures(p).bends > 0);
    const x = await buildXlsx(nur, {}, tpl, stubRaster);
    const sheets = [...(await readZip(x.bytes))].filter(([p]) => /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(p)).map(([, d]) => text(d)).join('');
    checks.push({ ok: numText(0, 'TOTAL_KG_FIX') === '0.00' && numText(79, 'TOTAL_KG') === '79.00' && numText(61.7, 'TOTAL_KG') === '61.70' && numText(4, 'STK') === '4' && numText(12, 'POS') === '12'
      && sheets.includes('>0.00 kg<') && !sheets.includes('>0 kg<'),
      text: `Excel: ganze Mengen wie im Druck («0.00 kg», «79.00 kg»), Stk./Pos. ganz – nur gebogene Stäbe: «${(/>(\d+(?:\.\d+)?) kg</.exec(sheets) || [])[1]} kg»` });
  }

  // GP-A1 (Ausgaben, F-A1-1/B1): lange Bemerkung im Druck still abgeschnitten – Stufe nach Zeichen geschätzt, kleinste
  // Stufe 8 Zeilen. Zeilen je Stufe im Druck gemessen (Brave, print.css, 30-mm-Spalte): [8.5 pt, s 7.4, xs 6.4, xxs 5.4];
  // je Stufe passen 5 / 6 / 8 / 10 Zeilen in 21 mm. Alter Stand: 180 und 200 Zeichen mit Rolle abgeschnitten (Druck-Nachweis
  // mit 108 Bemerkungen in Brave: 48 Positionen und 67 gebogene Matten abgeschnitten, neu nur 1 – mit «…»).
  {
    const SATZ = 'Anschlussbewehrung für Stützen im Untergeschoss vor dem Betonieren der Bodenplatte versetzen. Achtung: Abstandhalter 30 mm, Übergreifungslänge gemäss Plan 417, Rücksprache mit der Bauleitung vor Ort nötig.';
    const faelle = [
      ['', 'Plan Übergreifung gemäss Steckbügel Bügel dem nach Rand l=420 unten 5 Achse Rücksprache oben Ingenie', [6, 6, 5, 4]],
      ['Biegerolle d1', 'oben Brüstung Abstandhalter Rand l=420 zusätzlich zusätzlich Pos. Rücksprache be', [6, 6, 5, 5]],
      ['', SATZ.slice(0, 120), [7, 7, 5, 5]],
      ['Biegerolle d1', SATZ.slice(0, 120), [8, 8, 6, 6]],
      ['', SATZ.slice(0, 160), [10, 9, 7, 7]],
      ['Biegerolle Ø 140 mm', SATZ.slice(0, 160), [12, 10, 8, 8]],
      ['Biegerolle d1', SATZ.slice(0, 180), [13, 11, 9, 8]],
      ['Biegerolle Ø 140 mm', SATZ.slice(0, 200), [15, 12, 10, 9]],
    ];
    const STUFE = { '': 0, ' class="s"': 1, ' class="xs"': 2, ' class="xxs"': 3 };
    const MAX = [5, 6, 8, 10];
    const falsch = faelle.filter(([roll, bem, z]) => { const k = STUFE[posBemClass(roll, bem)]; return k === undefined || z[k] > MAX[k]; });
    checks.push({ ok: falsch.length === 0, text: `Bemerkung in der Positionsliste: Schriftstufe passt in die Zelle (8 gemessene Fälle, 120–200 Zeichen)${falsch.length ? ` – abgeschnitten: ${falsch.map(([r, b]) => `${b.length} Z.${r ? ' + Rolle' : ''} → «${posBemClass(r, b)}»`).join(', ')}` : ''}` });
    const extrem = posBemClass('Biegerollen d3; Biegung\u00a01 Ø\u00a0240\u00a0mm, Biegung\u00a02 Ø\u00a0320\u00a0mm', SATZ);
    const css = await source('../css/print.css');
    checks.push({ ok: extrem === ' class="xxs voll"' && /\.pp-bem div\.xxs \{ font-size: 5\.4pt;/.test(css) && /\.pp-bem div\.voll \{[^}]*line-clamp: 10/.test(css),
      text: `passt nicht einmal 5.4 pt: «…» am Ende statt still abgeschnitten («${extrem}»)` });
    // gebogene Matten (Bemerkung 30 mm): 120 Zeichen bekamen «s» (6 Zeilen) – gemessen 7 Zeilen
    const mm = createModel();
    const ml = mm.projekt.listen[0];
    ml.art = 'matten';
    ml.matten = [sanitizeMatte({ ...withKatalog(createMatte(), 'K188'), pos: 1, stk: 1, bemerkung: SATZ.slice(0, 120), biegung: { stab: 'laengs', schenkel: [{ L: 1000, A: 90 }, { L: 4000, A: 0 }] } })];
    const html = renderPrint(mm, {});
    const cls = (/<td class="pp-bem"><div( class="[^"]*")?>Anschluss/.exec(html) || [])[1] || '';
    checks.push({ ok: cls === ' class="xs"' || cls === ' class="xxs"', text: `gebogene Matte, Bemerkung 120 Zeichen: Stufe «${cls.trim() || 'normal'}» (gemessen: s 7 Zeilen > 6, xs 5 Zeilen)` });
  }

  // GP-D4 (Dateien, D-4): Profil in zwei Tabs – jeder Tab schrieb das ganze Profil aus seinem Speicher und überschrieb so
  // still Firmenkopf, Kopf im Druck, Logo und Vorlagen, die der andere Tab inzwischen eingetragen hatte.
  {
    const F = await import('./files.js');
    let ok = typeof F.profilZusammen === 'function' && typeof F.profilUebernehmen === 'function';
    let info = 'profilZusammen fehlt';
    if (ok) {
      const p0 = F.sanitizeProfile({});
      const g0 = F.profilFelder(p0);
      // Tab 1: Firmenkopf, Kopf C mit Firmenname
      const t1 = F.sanitizeProfile({ ...p0, verfasser: 'Muster Ingenieure AG\nSeestrasse 1', kopf: { ...p0.kopf, variante: 'C', firma: 'Muster AG' } });
      const p1 = F.profilZusammen(p0, t1, g0).profil;
      // Tab 2 kennt nur p0 und ändert den Standard-Ø und einen Favoriten
      const t2 = F.sanitizeProfile({ ...p0, standard: { ...p0.standard, ds: 12 }, favoriten: ['u'] });
      const r2 = F.profilZusammen(p1, t2, g0);
      const p2 = r2.profil;
      // Tab 2 tippt gerade den Firmennamen (noch nicht gespeichert) und übernimmt den Stand von Tab 1
      const t2b = F.sanitizeProfile({ ...p0, kopf: { ...p0.kopf, firma: 'Tippe gerade' } });
      const u = F.profilUebernehmen(t2b, p1, g0);
      ok = p2.verfasser === t1.verfasser && p2.kopf.variante === 'C' && p2.kopf.firma === 'Muster AG' && p2.standard.ds === 12 && p2.favoriten.join() === 'u'
        && JSON.stringify(r2.felder.sort()) === JSON.stringify(['favoriten', 'standard.ds'])
        && u.neu && u.profil.verfasser === t1.verfasser && u.profil.kopf.variante === 'C' && u.profil.kopf.firma === 'Tippe gerade';
      info = `Tab 2 schreibt ${r2.felder.join(', ')} – Firmenkopf «${p2.verfasser.split('\n')[0]}», Kopf ${p2.kopf.variante} «${p2.kopf.firma}», Ø ${p2.standard.ds}`;
    }
    const app = await source('app.js');
    ok = ok && /kvUpdate\('profil'/.test(app) && /msg\.type === 'profil'/.test(app) && !/kvSet\('profil'/.test(app);
    checks.push({ ok, text: `Profil in zwei Tabs: jeder Tab schreibt nur seine Felder, übernimmt die des anderen (${info})` });
  }

  // GP-D1 (Dateien, D-1): A und B am selben Projekt. B speichert eine Position in «Decke»; A ändert «Decke» auch, Strg+S →
  // «Beide behalten» (Datei: Decke von A + «Decke (Stand von B)»), dann Strg+Z über das Zusammenführen und wieder Strg+S:
  // vorher fiel «Decke (Stand von B)» still aus der Datei (die Meldung versprach, die Änderungen kämen wieder dazu).
  {
    const M = await import('./merge.js');
    let ok = typeof M.basisZurueck === 'function' && typeof M.neueKopien === 'function';
    let info = 'basisZurueck fehlt';
    if (ok) {
      const pos = (bem) => createPosition({ stk: 2, ds: 12, form: { vorlage: 'gerade', params: { A: 3000 }, schenkel: [{ L: 3000, A: 0 }] }, bemerkung: bem });
      const f0 = createModel();
      f0.projekt.listen[0].bauteil = 'Decke';
      f0.projekt.listen[0].positionen = [pos('P1')];
      const F0 = JSON.stringify(sanitizeModel(f0));
      const b1 = JSON.parse(F0); b1.projekt.listen[0].positionen.push(pos('von B'));
      const F1 = JSON.stringify(sanitizeModel(b1));
      const mine = JSON.parse(F0); mine.projekt.listen[0].positionen.push(pos('von A'));
      const r = M.mergeProject(JSON.parse(F0), mine, JSON.parse(F1), { von: 'B', choices: { [f0.projekt.listen[0].id]: 'both' } });
      const eintrag = { before: F0, after: F1, kopien: M.neueKopien(mine, F1, r.model) };
      const F2 = JSON.stringify(sanitizeModel(r.model)); // geschrieben, neue Basis
      const bems = (m) => sanitizeModel(m).projekt.listen.flatMap((l) => l.positionen.map((p) => p.bemerkung));
      // Strg+Z: Modell wieder «mine», Basis zurück; Strg+S gegen die Datei F2
      const neu = M.mergeProject(JSON.parse(M.basisZurueck(F2, eintrag)), mine, JSON.parse(F2), { von: 'A' });
      const alt = M.mergeProject(JSON.parse(M.shiftBasis(F2, F0, F1, 'before')), mine, JSON.parse(F2), { von: 'A' });
      ok = bems(F2 && JSON.parse(F2)).includes('von B') && eintrag.kopien.length === 1 && bems(neu.model).includes('von B') && bems(neu.model).includes('von A') && !bems(alt.model).includes('von B');
      info = `Kopien ${eintrag.kopien.length}, nach Strg+Z und Strg+S: ${JSON.stringify(bems(neu.model))} (bisher ${JSON.stringify(bems(alt.model))})`;
    }
    const app = await source('app.js');
    ok = ok && /state\.basis = basisZurueck\(state\.basis, e\)/.test(app) && /neueKopien\(state\.model, fileJson, model\)/.test(app) && /applyMerged\(r\.changed \? r\.model : null, cur\.json, fremd, r\.conflicts\)/.test(app);
    checks.push({ ok, text: `Strg+Z über «Beide behalten», dann speichern: der Stand von B bleibt in der Datei (${info})` });
  }

  // GP-D5 (Dateien, D-5): «Meine» gewählt und gespeichert, dann Strg+Z über das Zusammenführen: die Meldung versprach, die
  // Änderungen von dort kämen beim nächsten Speichern wieder – der verworfene Stand ist aber schon überschrieben.
  {
    const app = await source('app.js');
    const ok = /const verworfen = conflicts\.some\(\(c\) => c\.choice === 'mine' && \(c\.kind === 'beide' \|\| c\.kind === 'geloescht-hier'\)\)/.test(app)
      && /if \(e\.written && e\.verworfen && e\.before !== e\.after\) verloren = true;/.test(app)
      && /if \(verloren\) toast\('Zusammenführung zurückgenommen\. Was du dabei mit «Meine» bzw\. «Gelöscht lassen» verworfen hast, ist schon aus der Datei überschrieben und kommt nicht wieder/.test(app);
    checks.push({ ok, text: 'Strg+Z nach gespeichertem «Meine»: die Meldung sagt, dass der verworfene Stand von dort nicht wiederkommt' });
  }

  // GP-D3 (Dateien, D-3): Neuladen innerhalb von 0.3 s nach einer Änderung verlor sie – die Sicherung aus pagehide kam beim
  // Neuladen nicht mehr an (Brave: 0–200 ms nach «Hinzufügen» weg, getipptes Feld leer). Jetzt sichert schon beforeunload.
  {
    const app = await source('app.js');
    const i = app.indexOf("window.addEventListener('beforeunload'");
    const rumpf = i < 0 ? '' : app.slice(i, app.indexOf('});', i));
    checks.push({ ok: /if \(autosaveTimer\) saveWorkNow\(\);/.test(rumpf) && rumpf.indexOf('saveWorkNow') < rumpf.indexOf('unsafeWork'),
      text: 'Neuladen gleich nach einer Änderung: beforeunload sichert den offenen Stand sofort (vor der Rückfrage)' });
  }

  // GP-D2 (Dateien, D-2): Team-Projekt mit angefangener Position im Editor, Kollege speichert, Projekt aus der Übersicht
  // öffnen → vorher still der Dateistand, Entwurf weg (keine Frage, keine Kopie). Jetzt: Frage, beim Dateistand eine Kopie.
  {
    const app = await source('app.js');
    const i = app.indexOf('async function chooseVersion(');
    const cv = app.slice(i, app.indexOf('\n}\n', i));
    const ok = /const entwurf = draftPending\(known\)/.test(cv) && /if \(inTeam && nurEntwurf && !entwurf\) return 'file';/.test(cv)
      && /const unsaved = !recordSaved\(known\) \|\| entwurf;/.test(cv)
      && /const keep = !recordSaved\(fresh\) \|\| \(inTeam && !recordAtBasis\(fresh\)\) \|\| draftPending\(fresh\);/.test(app);
    checks.push({ ok, text: 'Projekt mit angefangener Eingabe im Editor öffnen, Datei inzwischen geändert: Frage statt still Dateistand, beim Dateistand bleibt eine Kopie' });
  }

  // GP-X1 (Sicherheit, X-1): SVG-Logo mit vielen «<!--» ohne Ende (gültiges Bild 200 × 80) – die Prüfung der Bildgrösse
  // suchte mit /<!--[\s\S]*?-->/g quadratisch: 102 000 Stück 29 s Hänger bei jedem Neuladen. Hier 30 000 Stück.
  {
    const { logoVerhaeltnis } = await import('./kopf.js');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><text><![CDATA[' + '<!--'.repeat(30000) + ']]></text></svg>';
    const url = 'data:image/svg+xml;base64,' + btoa(svg);
    const t0 = Date.now();
    const v = logoVerhaeltnis(url);
    const ms = Date.now() - t0;
    checks.push({ ok: ms < 300 && v && v.w === 200 && v.h === 80, text: `SVG-Logo mit 30 000 offenen «<!--»: Grösse in ${ms} ms (${v ? `${v.w} × ${v.h}` : 'keine'}), höchstens 300 ms` });
  }

  // GP-X2 (Sicherheit, X-2): ein gebauter Link mit lauter leeren Positionen «{}» (50 Listen × 999 + 30 Revisionen × 999)
  // war 10 KB lang, entpackt 4.7 MB (unter der 8-MB-Grenze) und wurde bereinigt zu 1.5 Mio. Positionen. Jetzt: «zu gross».
  // Gegenprobe: ein echtes Projekt, das gerade noch in einen Link passt (20 Listen × 999 Positionen, 499 000 Zeichen), geht auf.
  {
    const S = await import('./share.js');
    const Z = await import('./zip.js');
    const leer = Array.from({ length: 999 }, () => ({}));
    const raw = { format: 'eisenlister', v: 1, projekt: { listen: Array.from({ length: 50 }, () => ({ positionen: leer, revisionen: Array.from({ length: 30 }, () => ({ basis: { positionen: leer } })) })) } };
    const b64 = (bytes) => { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
    const bombe = S.LINK_PREFIX + b64(await Z.deflateRaw(Z.utf8(JSON.stringify(raw))));
    let meldung = '';
    let n = 0;
    try { const r = await S.decodeShare(bombe); n = r.model.projekt.listen.reduce((a, l) => a + l.positionen.length + l.revisionen.reduce((b, x) => b + x.basis.positionen.length, 0), 0); } catch (e) { meldung = e.message; }
    const gross = createModel();
    gross.projekt.listen = Array.from({ length: 20 }, (_, i) => ({ ...createModel().projekt.listen[0], id: `l${i}`, positionen: Array.from({ length: 999 }, (_, k) => createPosition({ pos: k + 1, stk: 1 + (k % 7), ds: [8, 10, 12, 16][k % 4], form: { vorlage: 'gerade', params: { A: 1000 + k }, schenkel: [{ L: 1000 + k, A: 0 }] }, bemerkung: `B${k}` })) }));
    let echt = 0;
    try { echt = (await S.decodeShare(await S.encodeShare(gross))).model.projekt.listen.reduce((a, l) => a + l.positionen.length, 0); } catch (e) { echt = e.message; }
    checks.push({ ok: meldung === 'Der Link ist zu gross.' && echt === 19980, text: `Link mit 1.5 Mio. leeren Positionen (${bombe.length} Zeichen): «${meldung || `${n} Positionen geöffnet`}»; echtes Projekt 20 × 999 im Link: ${echt}` });
  }

  // GP-X3 (Sicherheit, X-3): Datei mit Projekt-id «__proto__» – «Anheften» ging still verloren (Schlüssel im Objekt der
  // Marken setzte den Prototyp). Jetzt bekommt so eine id beim Bereinigen eine neue (seit G-1/G-2 auch «constructor», siehe GP-S12).
  {
    const raw = { format: 'eisenlister', v: 1, projekt: { id: '__proto__', listen: [{ id: '__proto__', positionen: [{ id: '__proto__' }] }] } };
    const m = sanitizeModel(raw);
    const c = sanitizeModel({ ...raw, projekt: { ...raw.projekt, id: 'constructor' } });
    const ids = [m.projekt.id, m.projekt.listen[0].id, m.projekt.listen[0].positionen[0].id];
    const all = {};
    all[m.projekt.id] = { angeheftet: true };
    checks.push({ ok: !ids.includes('__proto__') && Object.keys(all).length === 1 && c.projekt.id !== 'constructor' && sanitizeModel(m).projekt.id === m.projekt.id,
      text: `id «__proto__» aus einer Datei wird ersetzt (${ids.join(', ')}), «constructor» ebenso` });
  }

  // GP-X4 (Sicherheit, X-4): Links wie #e2.…, #E1.…, #e1, #p/<kaputte Kodierung> oder #p/<gelöschtes Projekt> öffneten ohne
  // jede Meldung (Brave: jetzt Meldung, #projekte und # weiterhin ohne). Hier die Regel aus app.js nachgebaut.
  {
    const app = await source('app.js');
    const i = app.indexOf('function unbekannterLink(');
    const j = app.indexOf('function parseStartLink(');
    let regel = null;
    if (i >= 0 && j >= 0) {
      const { isShareHash } = await import('./share.js');
      const body = (k) => app.slice(k, app.indexOf('\n}\n', k) + 2);
      regel = new Function('isShareHash', `${body(i)}${body(j)} return unbekannterLink;`)(isShareHash);
    }
    const faelle = { '#e2.AAAA': true, '#E1.AAAA': true, '#e1': true, '#p/%E0%A4%A': true, '#f/%E0/x': true, '#x': true, '': false, '#': false, '#projekte': false, '#e1.AAAA': false, '#p/abc': false, '#f/k/a.eisenliste': false };
    const falsch = regel ? Object.entries(faelle).filter(([h, w]) => regel(h) !== w).map(([h]) => h) : ['unbekannterLink fehlt'];
    const ok = !falsch.length && /if \(fremderLink\) toast\(LINK_UNBEKANNT/.test(app) && /Das Projekt aus dem Link gibt es in diesem Browser nicht \(mehr\)/.test(app) && /else if \(unbekannterLink\(location\.hash\)\)/.test(app);
    checks.push({ ok, text: `unbekannter oder kaputter Link: Meldung statt still (abweichend: ${falsch.join(', ') || 'keine'})` });
  }

  // GP-V2 (Eingaben, Verifikation G2): eigene Biegerolle mit genau dem d3-Durchmesser (Ø 12 / 48 mm, Ø 20 / 140 mm) gab
  // BG S «Biegerolle ≠ d3 (RL 7.3)», Hinweis «Eigene Biegerolle … Bearbeitungsgrad S» und «r = 2.4» an der Form. RL 7.3: BG S
  // nur für Rollen, «die nicht d3 entsprechen» (d3 = 4Ø bis Ø 16, 7Ø darüber, RL 3.1.2). 1 mm daneben bleibt S.
  {
    const F = await import('./figure.js');
    const R = await import('./rebar-core.js');
    const SK = await import('./sketch.js');
    const u = (ds, rolle) => createPosition({ stk: 2, ds, rolle, form: { vorlage: 'u', params: { A: 300, B: 500 }, schenkel: [{ L: 300, A: 90 }, { L: 500, A: 90 }, { L: 300, A: 0 }] } });
    const faelle = [[12, 48, '1'], [20, 140, '1'], [6, 24, '1'], [16, 64, '1'], [26, 182, '1'], [40, 280, '1'], [12, 47, 'S'], [12, 49, 'S'], [20, 'd3', '1'], [20, 'd1', 'S']];
    const falsch = [];
    for (const [ds, rolle, bg] of faelle) {
      const p = u(ds, rolle);
      const f = F.sshvFigure(p);
      const hint = R.checkPosition(p).some((m) => /Eigene Biegerolle/.test(m.text));
      const text = R.rollText(p);
      const svg = SK.compactSvg(p.form.schenkel, ds, rolle);
      const gleich = bg === '1' && typeof rolle === 'number';
      if (f.bg !== bg || (gleich && (hint || text !== '' || /r = /.test(svg)))) falsch.push(`Ø ${ds}/${rolle}: BG ${f.bg}${hint ? ', Hinweis S' : ''}${text ? `, «${text}»` : ''}${/r = /.test(svg) ? ', r = an der Form' : ''}`);
    }
    checks.push({ ok: !falsch.length, text: `eigene Rolle = d3-Durchmesser gilt als d3, 1 mm daneben BG S (${falsch.join('; ') || '10 Fälle richtig'})` });
  }

  // GP-V1 (Eingaben, Verifikation G1/G-6/G-8): Der Editor sperrt Positionen mit Fehler, die Schnelleingabe legte
  // «2 Ø40 300-1-300» aber an, und Druck, Excel, CSV und ABS gaben solche Positionen (z. B. aus Einfügen oder einer Datei)
  // still aus – die Biegerei bekäme eine nicht biegbare Form ohne Hinweis. Jetzt: Schnelleingabe sperrt mit Grund, vor dem
  // Drucken und Exportieren eine Rückfrage, nach Strg+P ein Hinweis (Brave: fix\v1-ausgabe.mjs).
  {
    const app = await source('app.js');
    const R = await import('./rebar-core.js');
    const P = await import('./inputs.js');
    const q = P.parseQuickLine('2 Ø40 300-1-300', { stk: 1, ds: 12, rolle: 'd3' });
    const fehlerForm = q.position && R.checkPosition(q.position).some((m) => m.level === 'error');
    const ok = fehlerForm
      && /const fehler = checkPosition\(r\.position\)\.find\(\(m\) => m\.level === 'error'\);\s*if \(fehler\) \{ quick\.classList\.add\('invalid'\); toast\(`Nicht angelegt/.test(app)
      && /if \(!\(await trotzFehlern\(liste\(\)\)\)\) return;\s*\/\/ Stand beim Start festhalten/.test(app)
      && /async function printList\(\) \{\s*if \(!\(await confirmDraft\(\)\)\) return;\s*if \(!\(await trotzFehlern\(liste\(\)\)\)\) return;/.test(app)
      && /printedFehler = listenFehler\(liste\(\)\)\.length;/.test(app) && /if \(printedFehler\) toast\(/.test(app);
    checks.push({ ok, text: 'Position mit Fehler: Schnelleingabe legt sie nicht an, Druck und Export fragen nach, nach Strg+P ein Hinweis' });
  }

  // GP-E6 (Eingaben, E-6): Schnelleingabe – direkt nach den Massen landete eine Einheit («2.5 m» → gerader Stab 2.5 cm), ein
  // Ø, weitere Zahlen («45 15 54 50» → 45 cm) oder eine zweite Position still in der Bemerkung, «300 d1» gab d3 mit
  // Bemerkung «d1». Jetzt Meldung bzw. Rolle d1; Bemerkungen wie «untere Lage», «2. Lage», «2 Lagen», «Zulage zu Ø16» bleiben.
  {
    const P = await import('./inputs.js');
    const q = (l) => P.parseQuickLine(l, { stk: 1, ds: 10, rolle: 'd3' });
    const fehler = ['4 Ø12 45 15 54 50', '3 Ø16 60 20 60', '4 Ø12 3 m', '2 Ø14 2.5 m', '4 Ø12 300 cm', '6 Ø12 120 Ø16', '4 Ø12 300 4 Ø12 200', '4 Ø12 d3 300 d1'];
    const gut = [['4 Ø12 300 d1', 'd1', ''], ['4 Ø12 d1 300', 'd1', ''], ['4 Ø12 300 untere Lage', 'd3', 'untere Lage'], ['4 Ø12 300 2. Lage', 'd3', '2. Lage'], ['4 Ø12 300 2 Lagen', 'd3', '2 Lagen'], ['6 120 Zulage zu Ø16', 'd3', 'Zulage zu Ø16'], ['4 Ø12 45-15-54-50 Rand 2', 'd3', 'Rand 2']];
    const falsch = [...fehler.filter((l) => !q(l).error), ...gut.filter(([l, r, b]) => { const x = q(l); return x.error || x.position.rolle !== r || x.position.bemerkung !== b; }).map(([l]) => l)];
    checks.push({ ok: !falsch.length, text: `Schnelleingabe: Einheit, Ø, Zahlen oder zweite Position nach den Massen gemeldet, «300 d1» gibt d1 (abweichend: ${falsch.join(' | ') || 'keine'})` });
  }

  // GP-E1 (Eingaben, E-1): Datei bzw. Link mit «"stk": 1e400» – die Meldung nannte den Wert «null».
  {
    const M = await import('./model.js');
    const raw = JSON.parse('{"format":"eisenlister","v":1,"projekt":{"listen":[{"positionen":[{"pos":1,"stk":1e400,"ds":12,"form":{"schenkel":[{"L":-1e400,"A":0}]}}]}]}}');
    const note = M.replacedNote(raw, M.sanitizeModel(raw), 8, 'in der Datei') || '';
    checks.push({ ok: /Stk\. «zu grosse Zahl»/.test(note) && !/null/.test(note), text: `1e400 in der Datei: Meldung ohne «null» («${note.slice(0, 160)}»)` });
  }

  // GP-G3 (Eingaben, G-3/E-5): Betonvolumen «100 000» war «ungültig: über 0 bis 100 000 m³», «1’500» ebenso, und «12a»
  // bekam dieselbe Bereichsmeldung. Jetzt gilt die Tausendertrennung, «12a» heisst «keine Zahl».
  {
    const G = await import('./gehalt.js');
    const app = await source('app.js');
    const ok = G.betonM3('100 000') === 100000 && G.betonM3('1’500') === 1500 && G.betonM3("2'500.5") === 2500.5 && Number.isNaN(G.betonM3('1 5'))
      && G.betonM3('12.5×8×0.25') === 25 && Number.isNaN(G.betonM3('100 001')) && typeof G.betonAusserhalb === 'function'
      && G.betonAusserhalb('100 001') === true && G.betonAusserhalb('12a') === false && /'ungültig: keine Zahl'/.test(app);
    checks.push({ ok, text: 'Betonvolumen «100 000» und «1’500» gelten, «12a» heisst «keine Zahl» statt Bereichsmeldung' });
  }

  // GP-E2 (Eingaben, E-2/G-1/E-4): ungültige Eingabe in Pos., eigenem Rollen-Ø, Vorlagenfeld, Schenkel oder Winkel – nach
  // Rollenwechsel, Kachel, Rückgängig oder Neuladen stand still ein anderer Wert im Feld («2500» → 250 bzw. 2000 cm,
  // «200°» → 20°, «12a» → 12 mm), «Hinzufügen» nahm ihn. Jetzt bleibt der Rohtext im Entwurf (draft.roh) rot mit Meldung,
  // der Entwurf behält den alten Wert, «Hinzufügen» ist gesperrt (Brave: fix\e2-hinzu.mjs). Ändert sich der überdeckte
  // Wert auf anderem Weg (Ziehen, anderer Schenkel gelöscht), gilt der Rohtext nicht mehr.
  const I2 = await import('./inputs.js');
  if (typeof I2.rohSetzen !== 'function') checks.push({ ok: false, text: 'ungültige Eingabe bleibt als Rohtext im Entwurf: rohSetzen fehlt (alter Stand)' });
  else {
    const I = I2;
    const L = await import('./library.js');
    const d = { pos: 3, stk: 4, ds: 12, rolle: 48, bemerkung: '', form: { vorlage: 'winkel90', params: { A: 1000, B: 500 }, schenkel: [{ L: 1000, A: 90 }, { L: 500, A: 0 }] } };
    const k0 = L.draftKey(d);
    I.rohSetzen(d, 'param:A', '2500');
    I.rohSetzen(d, 'pos', '1e6');
    I.rohSetzen(d, 'rolleMm', '12a');
    I.rohSetzen(d, 'ang:0', '200');
    const aktiv = I.rohAktiv(d).join(',');
    const zaehlt = L.draftKey(d) !== k0;
    const gespeichert = JSON.parse(JSON.stringify(d)); // wie nach dem Neuladen
    const bleibt = I.rohText(gespeichert, 'param:A') === '2500' && gespeichert.form.params.A === 1000 && gespeichert.pos === 3;
    d.form.params = { ...d.form.params, A: 1200 }; // Ziehen in der Skizze
    d.form.schenkel = [{ L: 1200, A: 90 }]; // Schenkel gelöscht
    const weg = I.rohText(d, 'param:A') === null && I.rohText(d, 'ang:0') === null && I.rohText(d, 'pos') === '1e6';
    I.rohWeg(d, 'pos'); I.rohWeg(d, 'rolleMm');
    const app = await source('app.js');
    const code = /const roh = rohAktiv\(d\)\[0\];/.test(app) && /rohSetzen\(d, \`param:\$\{def\.key\}\`, el\.value\)/.test(app) && !/Math\.min\(LIMITS\.laenge, Math\.max\(10, Math\.round\(raw \* 10\)\)\)/.test(app)
      && /rohFeld\(\$\('posInput'\), 'pos', d\.pos \?\? ''\)/.test(app) && /v <= 99999/.test(app);
    checks.push({ ok: aktiv === 'ang:0,param:A,pos,rolleMm' && zaehlt && bleibt && weg && I.rohAktiv(d).length === 0 && code, text: `ungültige Eingabe bleibt als Rohtext im Entwurf (${aktiv}), zählt als Änderung, übersteht Neuladen, «Hinzufügen» gesperrt, Vorlage nicht mehr gekappt` });
  }

  // GP-E2M (Eingaben, E-2/G-5/E-3 bei Matten): Länge «4000», Abstand «1500»/«0.4»/«1,5», Pos. «1,5», Gewicht «0.001» –
  // nach dem Neuladen stand still der alte bzw. ein gerundeter Wert da (Abstand 150 mm), «Hinzufügen» nahm ihn. Jetzt
  // Rohtext im Entwurf (roh), rot mit Meldung; Abstand wie in der Datei 20–1000 mm (Brave: fix\e2-matten.mjs).
  {
    const ui = await source('matten-ui.js');
    const ok = /const MAT_ROH = \['L', 'B', 'formatL', 'formatB', 'kgFormat', 'e:laengs', 'e:quer', 'pos'\];/.test(ui)
      && /const roh = rohAktivOffen\(\)\[0\];/.test(ui) && /if \(Object\.keys\(roh\)\.length\) draft\.roh = roh;/.test(ui)
      && /v >= 20 && v <= 1000 && Number\.isInteger\(v\)/.test(ui) && /mm >= 1 \? mm : null/.test(ui) && /Math\.round\(v \* 100\) >= 1/.test(ui)
      && /setRoh\('matPos', 'pos'/.test(ui) && /setRoh\('matEL', 'e:laengs'/.test(ui) && /v >= 1 && v <= 99999/.test(ui);
    checks.push({ ok, text: 'Matten: ungültige Eingabe bleibt als Rohtext rot im Entwurf, auch nach dem Neuladen; Abstand 20–1000 mm, gerundet 0 ungültig' });
  }

  // GP-S12 (Sicherheit G-1/G-2): ids «constructor», «toString» aus einer Datei blieben stehen – das Warnband «in keiner
  // Sicherung» übersah solche Projekte («r.id in ids»), beim Zusammenführen galt als Wahl die Funktion Object. Jetzt wird
  // jeder Name aus Object.prototype ersetzt, die Wahl nur als eigener Schlüssel gelesen.
  {
    const M = await import('./model.js');
    const raw = { format: 'eisenlister', v: 1, projekt: { id: 'constructor', name: 'P', listen: [{ id: 'toString', bauteil: 'A', positionen: [{ id: 'valueOf', pos: 1, stk: 1, ds: 12, form: { schenkel: [{ L: 1000, A: 0 }] } }], matten: [{ id: 'hasOwnProperty', art: 'lager', katalog: 'K188' }] }] } };
    const m = M.sanitizeModel(raw);
    const l = m.projekt.listen[0];
    const ids = [m.projekt.id, l.id, l.positionen[0].id, l.matten[0].id];
    const merge = await source('merge.js');
    const start = await source('start.js');
    const ok = ids.every((x) => !(x in Object.prototype)) && !/choices\[id\] \|\|/.test(merge) && !/!\(r\.id in ids\)/.test(start);
    checks.push({ ok, text: `ids aus Object.prototype werden ersetzt (${ids.join(', ')}), Wahl beim Zusammenführen und Sicherungsliste nur als eigener Schlüssel` });
  }
  // GP-S5 (Sicherheit G-5): Strg+C auf Positionen schrieb die Bemerkung ohne Formel-Schutz («=HYPERLINK(…)», «-2 Stk.»);
  // jetzt «'» davor wie in der CSV, das Einfügen in die App nimmt es wieder weg
  {
    const I = await import('./inputs.js');
    const p = (bemerkung) => ({ pos: 1, stk: 2, ds: 12, rolle: 'd3', form: { schenkel: [{ L: 1000, A: 0 }] }, bemerkung });
    const tsv = I.positionsToTsv([p('=HYPERLINK("x")'), p('-2 Stk.'), p('-5'), p('@Rand')]);
    const zellen = tsv.split('\r\n').slice(1).map((z) => z.split('\t')[5]);
    const zurueck = I.tsvToPositions(tsv).positions.map((x) => x.bemerkung);
    checks.push({ ok: zellen.join('|') === "'=HYPERLINK(\"x\")|'-2 Stk.|-5|'@Rand" && zurueck.join('|') === '=HYPERLINK("x")|-2 Stk.|-5|@Rand', text: `Strg+C: Bemerkung mit Formel-Schutz (${zellen.join(' | ')}), beim Einfügen wieder ohne` });
  }

  // GP-O2 (Optik O-2 = Ausgaben AG-G1): Kopfstreifen der Folgeseiten mit langen Nr. ohne Trennstelle (40 + 28 Zeichen):
  // Listen-Nr. abgeschnitten, Seitenzahl bei 768–829 px auf einer 711 px breiten Seite. Jetzt «pp-strip lang» (beide Felder
  // gleich breit, Umbruch notfalls im Wort), nur wenn die Stücke nicht nebeneinander passen; Höhe gemessen = gerechnet
  // (Brave: fix\o2-strip.mjs 8 Fälle alt/neu, fix\o2-zufall.mjs 30 Zufallsfälle, 0 über die Seite, Reserve ≤ 0.01 mm).
  {
    const P = await import('./print.js');
    const css = await source('../css/print.css');
    const l = (planNr, listeNr) => ({ sorte: 'B500B', planNr, listeNr });
    const o2 = l('P_2026_417_UG_Bodenplatte_untere_Lage_E3', 'L_2026_417_UG_BP_unten_E3_A1');
    const k41c = l('2711_B03_Bodenplatte_Trakt-Nord_Rev-c_2027-01', 'Einstellhalle-Abschnitt-3-Bodenplatte-unten');
    const lang = typeof P.stripLang === 'function';
    const m = exampleModel();
    Object.assign(m.projekt.listen[0], { planNr: o2.planNr, listeNr: o2.listeNr });
    const html = renderPrint(m, {});
    const ok = lang && P.stripLang(o2) && !P.stripLang(k41c) && !P.stripLang(l('B-101', 'B-001.1'))
      && Math.abs(P.stripMm(o2) - 19.5) < 0.01 && Math.abs(P.stripMm(l('P_2026_417_UG_Bodenplatte_untere_Lage_E3_Rev_B_2026_Etappe_3_x', 'A1')) - 25.01) < 0.01
      && html.includes('<div class="pp-strip lang">') && /\.pp-strip\.lang \{ grid-template-columns: 30mm minmax\(0, 1fr\) minmax\(0, 1fr\) 16mm; \}/.test(css) && /\.pp-strip\.lang strong \{ overflow-wrap: anywhere; \}/.test(css);
    checks.push({ ok, text: `Kopfstreifen mit langen Nr. ohne Trennstelle bleibt auf der Seite (pp-strip lang, ${lang ? P.stripMm(o2).toFixed(2) : '–'} mm wie gemessen), passende Nr. wie bisher` });
  }

  // Änderungsprüfung 1 (A1–A5): was die Korrekturen oben nebenbei verschlechtert hatten
  {
    const I = await import('./inputs.js');
    const G = await import('./gehalt.js');
    const C = await import('./csv.js');
    // A1: Bemerkungen mit Ø und Zahl bzw. «m.» (= mit) galten als zweite Position bzw. Einheit
    const ok1 = ['4 Ø12 120 Zulage zu Ø16 alle 20', '4 Ø12 120 Stoss mit Ø16 50 cm', '4 Ø20 600 Lage 1 Ø20 / Lage 2', '4 Ø12 300 m. Anschluss'].every((z) => I.parseQuickLine(z).position)
      && ['4 Ø12 300 2 Ø16 400', '4 Ø12 300 m', '4 Ø12 300 m.', '4 Ø12 300 Ø16 200'].every((z) => I.parseQuickLine(z).error);
    checks.push({ ok: ok1, text: 'A1 Schnelleingabe: «Zulage zu Ø16 alle 20», «m. Anschluss» sind Bemerkungen; «2 Ø16 400» und «300 m» weiter gemeldet' });
    // A3: eigenes «'» vor = + - @ ging beim Kopieren/Einfügen (Strg+C, CSV) verloren
    const B = ["'-Haken", "'=x", '-2 Stk.', '=A1', "'normal", '-5', '@Rand'];
    const p = (b, k) => ({ id: 'q' + k, pos: k + 1, stk: 2, ds: 12, rolle: 'd3', form: { vorlage: 'gerade', params: { A: 1000 }, schenkel: [{ L: 1000, A: 0 }] }, bemerkung: b });
    const tsv = I.tsvToPositions(I.positionsToTsv(B.map(p))).positions.map((x) => x.bemerkung);
    const m = exampleModel(); m.projekt.listen[0].positionen = B.map(p);
    const csv = I.tsvToPositions(C.listToCsv(m).replace(/^\ufeff/, '')).positions.map((x) => x.bemerkung);
    checks.push({ ok: tsv.join('|') === B.join('|') && csv.join('|') === B.join('|'), text: `A3 Bemerkung mit eigenem «'» übersteht Strg+C/Einfügen und CSV (${tsv.join(' | ')})` });
    // A4: «1.5 250» galt als Tausendergruppe (1.525 m³)
    const b4 = ['1.5 250', '0.25 120', '100 000', '1’500', '1 500.5'].map((x) => G.betonM3(x));
    checks.push({ ok: Number.isNaN(b4[0]) && Number.isNaN(b4[1]) && b4[2] === 100000 && b4[3] === 1500 && b4[4] === 1500.5, text: `A4 Betonvolumen: «1.5 250», «0.25 120» ungültig, «100 000», «1’500», «1 500.5» gelten (${b4.join(', ')})` });
    // A2: Rohtext in einem gesperrten Mattenfeld (Länge nach Wechsel auf Lagermatte) sperrte «Hinzufügen»;
    // A5: die Frage beim Öffnen einer Datei las den Entwurf vor dem Sichern (Brave: fix\a2.mjs, fix\a5.mjs)
    const ui = await source('matten-ui.js');
    const app = await source('app.js');
    // Ä2-5: der Rohtext gesperrter Felder bleibt im Entwurf (zählt nur nicht), statt gelöscht zu werden
    checks.push({ ok: /function rohOffen\(\)/.test(ui) && !/matRohWeg\(draft, k\)/.test(ui) && /matRohAktiv\(draft\)\.filter\(\(k\) => offen\[k\]\)/.test(ui) && /const t = rohOffen\(\)\[k\] \? matRoh\(draft, k\) : null;/.test(ui)
      && /if \(id === state\.model\.projekt\.id\) await saveWorkNow\(\);\n    const known = await kvGet\(pKey\(id\)\);/.test(app), text: 'A2 Rohtext zählt nur in bearbeitbaren Mattenfeldern, bleibt aber im Entwurf (Ä2-5); A5 offener Stand vor der Frage beim Öffnen gesichert' });
  }

  // GP-O3 (Optik O-3, F1; Gegenprüfer bestätigt): Deckblatt – Plan-Nr. mit 60 Zeichen ohne Trennstelle lief 16 mm über die
  // Seite, ein langes Wort im Projektverfasser schob beide Nr. hinaus (bis 1484 px auf 711 px), bei Kopf B wurde der
  // Projektverfasser auf 0 mm gedrückt. Jetzt «pp-cover-head lang» nur dann; Brave fix\o3-deck.mjs 12 Fälle alt/neu, Höhe
  // gerechnet 0.03–0.05 mm über gemessen. Dazu F4: Fragen-Dialog bricht lange Wörter um.
  {
    const P = await import('./print.js');
    const css = await source('../css/print.css');
    const appCss = await source('../css/eisenlister.css');
    const ok = typeof P.kopfLang === 'function';
    const m = exampleModel();
    const normal = renderPrint(m, {});
    m.projekt.listen[0].planNr = 'P_2026_417_UG_Bodenplatte_untere_Lage_E3_Rev_B_2026_Etappe_3_x';
    const o3 = ok && P.kopfLang(m.projekt, {}) === 'nr';
    const html = renderPrint(m, {});
    const htmlB = renderPrint(m, { kopf: { variante: 'B' } });
    const m2 = exampleModel(); m2.projekt.verfasser = 'Ingenieurbuero_' + 'X'.repeat(85);
    const f1 = ok && P.kopfLang(m2.projekt, {}) === 'beide' && renderPrint(m2, {}).includes('pp-cover-head lang lang-v');
    const mm = ok ? P.kopfTeile(m.projekt, {}).mm : 0;
    checks.push({ ok: ok && o3 && f1 && !P.kopfLang(exampleModel().projekt, {}) && !normal.includes('pp-cover-head lang') && html.includes('<div class="pp-cover-head lang">') && htmlB.includes('pp-kopf-b lang')
      && Math.abs(mm - 22.17) < 0.01 && css.includes('.pp-cover-head.lang .pp-nr strong, .pp-cover-head.lang-v .pp-verfasser > div { overflow-wrap: anywhere; }') && /\.choice-dialog :is\(h2, p\) \{ overflow-wrap: anywhere; \}/.test(appCss),
      text: `Deckblatt: lange Plan-Nr. bzw. langes Wort im Projektverfasser bricht um statt über die Seite (Kopf ${mm.toFixed(2)} mm wie gemessen); Fragen-Dialog ebenso (F4)` });
  }

  // Änderungsprüfung 2 (Diff 21ac50b..2c6817e, Opus): Ä2-1 zweite Position mit «2x», «2 Stk.» oder eigener Rolle nicht mehr
  // gemeldet; Ä2-2 «mm.», «cm.», «dm.» nicht mehr als Einheit; Ä2-3 «''-…» verlor beim Kopieren ein «'»; Ä2-4 Kopf A mit
  // breitem Logo und langer Nr.: Projektverfasser auf 4 mm gedrückt und abgeschnitten (Brave fix\ae2-kopf.mjs, 720 Fälle);
  // Ä2-5 Matten-Rohtext ging beim Hin- und Zurückschalten verloren (Brave fix\ae2m, M2/M3/M4/M9; Quelltext oben bei A2)
  {
    const I = await import('./inputs.js');
    const P = await import('./print.js');
    const F = await import('./files.js');
    const C = await import('./csv.js');
    const fehler = ['4x Ø12 300 2x Ø16 400', '4 Ø12 300 2 x Ø16 400', '4 Ø12 300 2× Ø16 400', '4 Ø12 300 2 Stk. Ø16 400', '4 Ø12 300 15 Stk Ø16 400', '4 Ø12 300 2 Ø16 ⌀48 400',
      '4 Ø12 250 mm. unten', '4 Ø12 250 cm. unten', '4 Ø12 250 dm. unten'];
    const gut = ['4 Ø12 120 Zulage zu Ø16 alle 20', '4 Ø12 120 Stoss mit Ø16 50 cm', '4 Ø12 300 m. Anschluss', '10 Ø8 120 Steckbügel 2 Ø12 oben'];
    const falsch = [...fehler.filter((z) => !I.parseQuickLine(z).error), ...gut.filter((z) => !I.parseQuickLine(z).position)];
    checks.push({ ok: falsch.length === 0, text: `Ä2-1/Ä2-2 Schnelleingabe: zweite Position mit «2x»/«2 Stk.»/«⌀48» und «mm.»/«cm.»/«dm.» gemeldet, Bemerkungen gehen (${falsch.join(' | ') || 'alle richtig'})` });
    const B = ["''-Haken", "'''=x", "'-Haken", '-Haken'];
    const m = exampleModel(); const p0 = m.projekt.listen[0].positionen[0];
    m.projekt.listen[0].positionen = B.map((b, i) => ({ ...p0, id: 'ae' + i, pos: i + 1, bemerkung: b }));
    const tsv = I.tsvToPositions(I.positionsToTsv(m.projekt.listen[0].positionen)).positions.map((x) => x.bemerkung);
    const csv = I.tsvToPositions(C.listToCsv(m).replace(/^\ufeff/, '')).positions.map((x) => x.bemerkung);
    checks.push({ ok: tsv.join('|') === B.join('|') && csv.join('|') === B.join('|'), text: `Ä2-3 Bemerkung mit «''» vorne übersteht Strg+C/Einfügen und CSV (${tsv.join(' | ')})` });
    const u32 = (n) => String.fromCharCode((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
    const logo = `data:image/png;base64,${btoa(`\x89PNG\r\n\x1a\n${u32(13)}IHDR${u32(400)}${u32(80)}\x08\x06\x00\x00\x00${u32(0)}`)}`;
    const prof = F.sanitizeProfile({ logo, kopf: { variante: 'A' } });
    const m4 = exampleModel(); m4.projekt.verfasser = 'Muster Ingenieure AG\nBahnhofstrasse 1\n8000 Zürich';
    Object.assign(m4.projekt.listen[0], { planNr: 'P2026417UGBodenplatteunterelageE3XXXXXXXXXXXXXXXXXXXXXXXXXXX', listeNr: 'L2026417UGBPuntenE3A1' });
    const art = typeof P.kopfLang === 'function' ? P.kopfLang(m4.projekt, prof) : null;
    const col = P.kopfTeile(m4.projekt, prof).col;
    checks.push({ ok: Boolean(prof.logo) && art === 'nr' && col > 21 && renderPrint(m4, prof).includes('<div class="pp-cover-head lang">'), text: `Ä2-4 Deckblatt Kopf A, breites Logo, Plan-Nr. 60 Zeichen: nur die Nr. bricht um, Projektverfasser ${col.toFixed(1)} mm mit ganzen Wörtern` });
  }

  // Änderungsprüfung 3 (Diff 2c6817e..c70b871, Opus) und Abnahme Runde 1: Ä3-1/N3 ein langes Wort im Projektverfasser drückte
  // die Nr. auf 12–55 mm (mitten in den Ziffern getrennt, Kopf bis 117 mm) – jetzt je Seite ihr Bedarf bis zur Hälfte des
  // Platzes (Brave fix\ae2-kopf.mjs, 1260 Fälle: kein Fall schlechter als live, höchster Kopf 51.9 mm wie live); Ä3-2 Matten-
  // Editor fragte wegen Rohtext in einem gesperrten Feld (Brave fix\ae3m K1–K8); N-1 Tab vorne kam aus der CSV mit «'» zurück
  {
    const P = await import('./print.js');
    const F = await import('./files.js');
    const I = await import('./inputs.js');
    const C = await import('./csv.js');
    const ok = typeof P.kopfBreiten === 'function';
    const u32 = (n) => String.fromCharCode((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
    const logo = `data:image/png;base64,${btoa(`\x89PNG\r\n\x1a\n${u32(13)}IHDR${u32(400)}${u32(80)}\x08\x06\x00\x00\x00${u32(0)}`)}`;
    const pA = F.sanitizeProfile({ logo, kopf: { variante: 'A' } });
    const m3 = exampleModel(); m3.projekt.verfasser = 'Muster Ingenieure AG\nmusteringenieureprojektleitungbodenplatte@beispielbau-zuerich.ch';
    Object.assign(m3.projekt.listen[0], { planNr: 'B-101', listeNr: 'M-50127-101.1' });
    const kb3 = ok ? P.kopfBreiten(m3.projekt, pA) : {};
    const mB = exampleModel(); mB.projekt.verfasser = 'IngenieurgemeinschaftbauleitungsplanungsbürogesellschaftmbH';
    Object.assign(mB.projekt.listen[0], { planNr: 'P_2026_417_UG_Bodenplatte_untere_Lage_E3', listeNr: 'L_2026_417_UG_BP_unten_E3_A1' });
    const pB = { kopf: { variante: 'B' } };
    const kbB = ok ? P.kopfBreiten(mB.projekt, pB) : {};
    const mmB = P.kopfTeile(mB.projekt, pB).mm;
    checks.push({ ok: ok && kb3.art === 'nr' && kb3.n >= 19.6 && renderPrint(m3, pA).includes(`<strong style="min-width: ${kb3.n}mm">M-50127-101.1</strong>`)
      && kbB.art === 'nr' && kbB.n > 60 && mmB < 30,
      text: `Ä3-1/N3 Deckblatt: langes Wort im Projektverfasser drückt die Nr. nicht mehr zusammen (Nr. mind. ${(kb3.n || 0).toFixed(1)} mm; Kopf B ${mmB.toFixed(1)} mm statt bis 117 mm)` });
    const ui = await source('matten-ui.js');
    checks.push({ ok: /const ohneVersteckt = \(d\) => \{/.test(ui) && /return key\(ohneVersteckt\(draft\)\) !== base && key\(draft\) !== base;/.test(ui) && /rohAktivOffen\(\)\.length > 0 \|\| key\(sanitizeMatte\(draft\)\)/.test(ui),
      text: 'Ä3-2 Matten: Rohtext eines gesperrten Feldes gilt nicht als Änderung (keine Frage, keine Warnung beim Speichern)' });
    const B = ['\tText', "'\tText", "''-Haken", '-5'];
    const m = exampleModel(); const p0 = m.projekt.listen[0].positionen[0];
    m.projekt.listen[0].positionen = B.map((b, i) => ({ ...p0, id: 'n' + i, pos: i + 1, bemerkung: b }));
    const csv = I.tsvToPositions(C.listToCsv(m).replace(/^\ufeff/, '')).positions.map((x) => x.bemerkung);
    checks.push({ ok: csv.join('|') === B.join('|'), text: `N-1 CSV: Bemerkung mit Tab vorne kommt wörtlich zurück (${JSON.stringify(csv)})` });
  }

  // Änderungsprüfung 4 (Diff c70b871..0b74ca1, Opus): Ä4-1 Kopf wie bisher mit SVG nur viewBox: Mindestbreite schob den
  // Projektverfasser über die Nr.; Ä4-2/Ä4-3 nahe der Grenze brachen E-Mail, Beschriftung und Nr. zugleich; Ä4-4 ein Wort, das
  // ohnehin nicht passt, nahm fast den ganzen Platz; Ä4-5 Matten: nach «Verwerfen» fragte der Editor immer wieder
  {
    const P = await import('./print.js');
    const F = await import('./files.js');
    const u32 = (n) => String.fromCharCode((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
    const logo = `data:image/png;base64,${btoa(`\x89PNG\r\n\x1a\n${u32(13)}IHDR${u32(400)}${u32(80)}\x08\x06\x00\x00\x00${u32(0)}`)}`;
    const pA = F.sanitizeProfile({ logo, kopf: { variante: 'A' } });
    const m2 = exampleModel(); m2.projekt.verfasser = 'Muster Ingenieure AG\ntragwerksplanung@musteringenieure.ch';
    Object.assign(m2.projekt.listen[0], { planNr: '2026.417.UG.BP.unten.E3', listeNr: 'M-50127-101.1' });
    const kb2 = typeof P.kopfBreiten === 'function' ? P.kopfBreiten(m2.projekt, pA) : {};
    const m4 = exampleModel(); m4.projekt.verfasser = 'Ingenieurgemeinschaft' + 'Bauleitung'.repeat(12);
    Object.assign(m4.projekt.listen[0], { planNr: 'P-2026-417-UG-Bodenplatte-untere-Lage-E3', listeNr: 'L-2026-417-UG-BP-unten-E3-A1' });
    const kb4 = typeof P.kopfBreiten === 'function' ? P.kopfBreiten(m4.projekt, {}) : {};
    const R4 = 182 - 17.7 - 4;
    const svg = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120"><rect width="10" height="10"/></svg>')}`;
    const m1 = exampleModel(); m1.projekt.verfasser = 'Muster Ingenieure AG\ntragwerksplanung@musteringenieure.ch';
    Object.assign(m1.projekt.listen[0], { planNr: '2026_417_UG_Bodenplatte_untere_Lage_E3', listeNr: '2026_417_01' });
    const html1 = renderPrint(m1, F.sanitizeProfile({ logo: svg }));
    const ui = await source('matten-ui.js');
    checks.push({ ok: kb2.art === 'nr' && kb4.art === 'beide' && kb4.v <= R4 / 2 + 0.01 && html1.includes('<div>Muster Ingenieure AG<br>')
      && /key\(ohneVersteckt\(draft\)\) !== base && key\(draft\) !== base/.test(ui),
      text: `Ä4-1…Ä4-5 Deckblatt nahe der Grenze: E-Mail bleibt ganz (${kb2.art}), zu langes Wort höchstens die Hälfte (${(kb4.v || 0).toFixed(1)} mm), Kopf wie bisher ohne Mindestbreite; Matten nach «Verwerfen» ohne Frage` });
  }

  // Abnahme Runde 2 N6: Kopf B schnitt eine E-Mail neben einer langen Plan-Nr. mit «-» rechts ab («…@inge», print.css
  // min-width: 0) – Brave fix\ae2-kopf.mjs 1472 Fälle: Projektverfasser ausser SVG nur viewBox (N4, offen) nie mehr abgeschnitten
  {
    const css = await source('../css/print.css');
    const mB = exampleModel(); mB.projekt.verfasser = 'Muster Ingenieure AG\nmusteringenieureprojektleitungbodenplatte@beispielbau-zuerich.ch';
    Object.assign(mB.projekt.listen[0], { planNr: 'P-2026-417-UG-Bodenplatte-untere-Lage-E3', listeNr: 'L-2026-417-UG-BP-unten-E3-A1' });
    const k = (await import('./print.js')).kopfTeile(mB.projekt, { kopf: { variante: 'B' } });
    checks.push({ ok: css.includes('.pp-kopf-b .pp-verfasser { min-width: auto; }') && !css.includes('.pp-kopf-b .pp-verfasser { min-width: 0; }') && k.mm >= 22.1,
      text: `N6 Kopf B: Projektverfasser schrumpft nicht unter sein längstes Wort (Kopf ${k.mm.toFixed(1)} mm gerechnet)` });
  }

  // Änderungsprüfung 5 (Diff 0b74ca1..4c4515d, Opus) Ä5-1: Kopf wie bisher mit SVG nur viewBox – Projektverfasser auf 12 mm
  // gedrückt, rechts abgeschnitten (live so; 0b74ca1 ganz, aber in 27 Fällen über der Nr.) → Mindestbreite für die ganze Spalte
  // (Logo + Projektverfasser), das Logo bleibt ohne Inline-Stil (K2-3). Brave fix\ae2-kopf.mjs 1479 Fälle: nirgends schlechter
  // als live, 0b74ca1 oder 4c4515d; Projektverfasser abgeschnitten 30 (live 298), nichts überdeckt, nichts über die Seite
  {
    const F = await import('./files.js');
    const svg = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120"><rect width="10" height="10"/></svg>')}`;
    const m = exampleModel(); m.projekt.verfasser = 'Muster Ingenieure AG\nBahnhofstrasse 1, 8000 Zürich\np.muster@ingenieurbueromusterzuer.ch';
    Object.assign(m.projekt.listen[0], { planNr: '417_UG_Bodenplatte_101', listeNr: '417_EL_03' });
    const html = renderPrint(m, F.sanitizeProfile({ logo: svg }));
    const sp = /<div class="pp-verfasser" style="min-width: ([\d.]+)mm"><img class="pp-logo" src="[^"]*" alt=""><div>Muster/.exec(html);
    checks.push({ ok: Boolean(sp) && Number(sp[1]) > 95, text: `Ä5-1 Kopf wie bisher mit SVG nur viewBox: Mindestbreite für Logo und Projektverfasser zusammen (${sp ? sp[1] : '–'} mm), Logo ohne Inline-Stil` });
  }

  // Änderungsprüfung 6 (Diff 4c4515d..c46b2ca, Opus) Ä6-2/Ä6-3: SVG mit Grösse in ex/ch bzw. vw – die Spalten-Mindestbreite
  // rechnete mit 45 mm Logo, Chrome zeigt es 15 mm breit oder gar nicht (Kopf bis +17.9 mm, eine Seite mehr) → dort wie 4c4515d
  // (Node: 48 Fälle byteweise gleich wie 4c4515d; reines viewBox und % gleich wie c46b2ca)
  {
    const F = await import('./files.js');
    const svg = (a) => `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120" ${a}><rect width="10" height="10"/></svg>`)}`;
    const m = exampleModel(); m.projekt.verfasser = 'Muster Ingenieure AG\nBahnhofstrasse 1, 8000 Zürich\np.muster@ingenieurbueromusterzuer.ch';
    Object.assign(m.projekt.listen[0], { planNr: '417_UG_Bodenplatte_101', listeNr: '417_EL_03' });
    const spalte = (a) => /<div class="pp-verfasser" style="min-width/.test(renderPrint(m, F.sanitizeProfile({ logo: svg(a) })));
    checks.push({ ok: !spalte('width="40ex"') && !spalte('width="20vw"') && spalte('width="100%"'),
      text: 'Ä6-2/Ä6-3 Kopf wie bisher: SVG mit Grösse in ex/ch/vw ohne Spalten-Mindestbreite (Logobreite unbekannt), mit % wie reines viewBox' });
  }

  // Änderungsprüfung 7 (Diff c46b2ca..c2feefe, Opus) Ä7-1: Kopf wie bisher mit SVG-Logo width/height in ex (Verhältnis ≠ viewBox):
  // die Rechnung kannte die Logobreite nicht (6 statt 45 mm), Seite 1 lief 17 mm über – DK-Zeile und Bemerkung fehlten im Druck →
  // knapp aufgeteilt, sobald im Kopf etwas umbricht (Brave fix\ae2-kopf.mjs X7, 108 Fälle: nichts mehr unten über, nirgends
  // schlechter als live, c46b2ca oder c2feefe); kopf.js meldet das Bildverhältnis aus width/height (rBild)
  {
    const P = await import('./print.js');
    const F = await import('./files.js');
    const K = await import('./kopf.js');
    const svg = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="40ex" height="16ex" viewBox="0 0 100 300"><rect width="10" height="10"/></svg>')}`;
    const m = exampleModel(); m.projekt.verfasser = 'IngenieurgemeinschaftbauleitungsplanungsbürogesellschaftmbH\nZürich';
    Object.assign(m.projekt.listen[0], { planNr: 'P2026417UGBodenplatteunterelageE3XXXXXXXXXXXX', listeNr: 'L-01' });
    const plan = P.planCover(m, F.sanitizeProfile({ logo: svg }));
    const lv = K.logoVerhaeltnis(svg) || {};
    checks.push({ ok: plan.knapp === true && Math.abs((lv.rBild || 0) - 0.4) < 1e-9 && lv.r === 3,
      text: `Ä7-1 Kopf wie bisher, SVG 40ex×16ex mit viewBox 100×300 und langer Nr.: knapp aufgeteilt (${plan.knapp}), Bildverhältnis ${lv.rBild}` });
  }

  // Änderungsprüfung 8 (Diff c2feefe..83b4e3e, Opus) Ä8-1: im knappen Kopf Rahmen im viewBox-Verhältnis, Chrome zeichnet im
  // Verhältnis von width/height – Logo 1 × 2.6 mm; Ä8-2: immer knapp brach die Beschriftung zweizeilig → Rahmen im Bildverhältnis,
  // «wie bisher» mit dem ungünstigsten Fall (45 × 18 mm) statt immer knapp (Brave X7 108 Fälle: nichts über die Seite unten,
  // nirgends schlechter als live, c46b2ca, c2feefe; Logo voll)
  {
    const P = await import('./print.js');
    const F = await import('./files.js');
    const svg = (a) => `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" ${a} viewBox="0 0 100 300"><rect width="10" height="10"/></svg>`)}`;
    const pr = F.sanitizeProfile({ logo: svg('width="40ex" height="16ex"') });
    const box = P.logoMass(pr, 'A', 18);
    const box2 = P.logoMass(F.sanitizeProfile({ logo: svg('width="40ex" height="8ch"') }), 'A', 18);
    const m = exampleModel(); m.projekt.verfasser = 'Muster AG';
    checks.push({ ok: box.w === 45 && box.h === 18 && box2.w === 45 && P.planCover(m, pr).knapp === false,
      text: `Ä8-1/Ä8-2 SVG 40ex×16ex: Rahmen ${box.w} × ${box.h} mm (Bildverhältnis), kurze Daten «wie bisher» statt knapp` });
  }

  // Bereich 8 (Leistung, Opus + Gegenprüfer) L4/G3: seit weightByBg rechnete jeder Tab in der Stabliste den Zusammenzug je
  // Bearbeitungsgrad über die ganze Liste ohne Zeilen-Cache – bei 999 Positionen gedrosselt 20–60 ms mehr als live → die App gibt
  // Zusammenzug und Zeilen-Cache (rowParts) mit, das Ergebnis bleibt gleich
  {
    const Fg = await import('./figure.js');
    const RC = await import('./rebar-core.js');
    const l = exampleModel().projekt.listen[0];
    let n = 0;
    const teile = (p) => { n += 1; return { f: RC.positionFigures(p), fig: Fg.sshvFigure(p) }; };
    const a = Fg.weightByBg(l);
    const b = Fg.weightByBg(l, { sum: RC.summarize(l), teile });
    const src = await source('app.js');
    const fn = src.slice(src.indexOf('function renderSummary('), src.indexOf('// ---------- Zubehör'));
    checks.push({ ok: n === l.positionen.length && JSON.stringify(a) === JSON.stringify(b) && /weightByBg\(liste\(\), \{ sum: s, teile: rowParts \}\)/.test(fn),
      text: `L4 Zusammenzug je BG mit Zeilen-Cache: ${n} von ${l.positionen.length} Positionen über teile, Ergebnis gleich` });
  }

  return [{ title: 'Gesamtprüfung 26.12.2026 – bestätigte Funde', checks }];
}
