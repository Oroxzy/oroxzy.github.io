// Tests «Kopf im Druck» (Profil): Prüfen der Werte im Profil, Druck-HTML je Kopf A/B/C, Fusszeile mit Kontakt auf
// jeder Seite, Seitenaufteilung mit grossem Logo und Fusszeile (nichts verloren, keine Seite zu voll)
import { sanitizeKopf, createKopf, kopfGewaehlt, fussText, fussZeile, firmaStufe, logoVerhaeltnis, textMm, textMmMin, stueckMin, stueckMax, textZeilen, FUSS_PT, LOGO_HOEHE } from './kopf.js';
import { sanitizeProfile, serializeProfile, createProfile, parseFile, serializeModel } from './files.js';
import { renderPrint, planCover, planCutPages, kopfVorschau, deckblattPlan, seitenPlan, headMm, logoMass, stripMm, matRowMm, teileMm, ROWS_PER_PAGE } from './print.js';
import { createModel, createPosition, createListe, newId } from './model.js';
import { exampleModel } from './example.js';
import { createRevision } from './revision.js';
import { createMatte, withKatalog, sanitizeMatte, biegeForm, summarizeMatten } from './matten.js';
import { schnittPlan } from './matten-schnitt.js';
import { escapeHtml as esc } from '../shared/format.js';

const b64 = (bin) => btoa(bin);
// PNG-Kopf mit Breite × Höhe (Signatur, IHDR) – mehr liest logoVerhaeltnis nicht
const pngUrl = (w, h) => {
  const u32 = (n) => String.fromCharCode((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  return `data:image/png;base64,${b64(`\x89PNG\r\n\x1a\n${u32(13)}IHDR${u32(w)}${u32(h)}\x08\x06\x00\x00\x00${u32(0)}`)}`;
};
const svgUrl = (attrs) => `data:image/svg+xml;base64,${b64(`<svg xmlns="http://www.w3.org/2000/svg" ${attrs}><rect width="10" height="10"/></svg>`)}`;
// JPEG: SOI, APP0 (kurz), SOF0 mit Höhe/Breite
const sof = (w, h) => `\xff\xc0\x00\x11\x08${String.fromCharCode(h >> 8, h & 255, w >> 8, w & 255)}\x03\x01\x22\x00\x02\x11\x01\x03\x11\x01\xff\xd9`;
const jpegUrl = (w, h) => `data:image/jpeg;base64,${b64(`\xff\xd8\xff\xe0\x00\x04ab${sof(w, h)}`)}`;
// JPEG mit EXIF (APP1, TIFF big-endian, ein Eintrag Orientation = o) vor SOF0; kaputt: «Exif» ohne lesbaren TIFF-Kopf
const jpegExifUrl = (w, h, o) => `data:image/jpeg;base64,${b64(`\xff\xd8\xff\xe1\x00\x22Exif\x00\x00MM\x00\x2a\x00\x00\x00\x08\x00\x01\x01\x12\x00\x03\x00\x00\x00\x01\x00${String.fromCharCode(o)}\x00\x00\x00\x00\x00\x00${sof(w, h)}`)}`;
const jpegExifKaputt = (w, h) => `data:image/jpeg;base64,${b64(`\xff\xd8\xff\xe1\x00\x0eExif\x00\x00XXXXXX${sof(w, h)}`)}`;

const sections = (html) => html.split(/(?=<section class="pp-page)/).filter((x) => x.startsWith('<section'));
const count = (html, re) => (html.match(re) || []).length;

function matModel(extra = []) {
  const m = exampleModel({ today: '24.12.2026' });
  const l = createListe({ art: 'matten', listeNr: 'M-001.1', planNr: 'B-102', bauteil: 'Bodenplatte, Matten', sorte: 'B500A' });
  const add = (mm) => l.matten.push({ ...mm, id: newId(), pos: l.matten.length + 1 });
  add(createMatte({ stk: 12 }));
  add({ ...withKatalog(createMatte(), 'K335'), stk: 4, L: 3200, B: 1800 });
  add({ ...withKatalog(createMatte(), 'Z348.5'), stk: 3, L: 2400, B: 1500 });
  for (const mm of extra) add(mm);
  return { ...m, projekt: { ...m.projekt, listen: [l] } };
}

export async function testGroups() {
  return [profilGroup(), druckGroup(), seitenGroup(), pruefungGroup(), pruefung2Group(), pruefung3Group(), pruefung4Group(), await pruefung5Group()];
}

// ---------- Profil: kopf prüfen, alte Profile, Datei ----------
function profilGroup() {
  const checks = [];
  const std = createKopf();
  const old = sanitizeProfile({ format: 'eisenlister-profil', v: 1, verfasser: 'Büro', logo: '', vorlagen: [] });
  checks.push({ ok: JSON.stringify(old.kopf) === JSON.stringify(std) && std.variante === 'A' && std.logoHoehe === 18 && std.fusszeile === false && std.firma === '' && std.kontakt === '', text: 'älteres Profil ohne kopf: Kopf A, Logo 18 mm, ohne Fusszeile (Druck wie bisher)' });
  checks.push({ ok: JSON.stringify(createProfile().kopf) === JSON.stringify(std) && createProfile().v === 1, text: 'neues Profil: Standardkopf, Format bleibt v: 1' });
  const bad = sanitizeKopf({ variante: 'D', logoHoehe: 'abc', firma: 42, kontakt: ['x'], fusszeile: 'true', extra: 'weg' });
  checks.push({ ok: JSON.stringify(bad) === JSON.stringify(std), text: 'ungültige Werte (Variante D, Höhe «abc», Firma als Zahl, Kontakt als Liste, Fusszeile «true» als Text) → Standard, unbekannte Felder fallen weg' });
  checks.push({ ok: sanitizeKopf({ variante: 'b' }).variante === 'A' && sanitizeKopf({ variante: 'C' }).variante === 'C' && sanitizeKopf({ fusszeile: 1 }).fusszeile === false && sanitizeKopf({ fusszeile: true }).fusszeile === true, text: 'Variante nur A/B/C (Grossbuchstabe), Fusszeile nur true' });
  const h = (v) => sanitizeKopf({ logoHoehe: v }).logoHoehe;
  checks.push({ ok: h(999) === LOGO_HOEHE.max && h(2) === LOGO_HOEHE.min && h(-5) === LOGO_HOEHE.min && h(22.6) === 23 && h('25') === 25 && h('') === 18 && h(null) === 18 && h(Infinity) === 18 && h(NaN) === 18, text: `Logo-Höhe auf ${LOGO_HOEHE.min}–${LOGO_HOEHE.max} mm begrenzt und gerundet, Unlesbares → 18 mm` });
  const firma = sanitizeKopf({ firma: `  Muster\nIngenieure\tAG ${'x'.repeat(80)}\u0007` }).firma;
  checks.push({ ok: firma.startsWith('Muster Ingenieure AG x') && firma.length <= 60 && !/[\n\t\u0007]/.test(firma), text: `Firmenname: eine Zeile, ohne Steuerzeichen, höchstens 60 Zeichen (${firma.length})` });
  const kontakt = sanitizeKopf({ kontakt: `Tel. 044 000 00 00\r\n\r\n  info@muster.ch  \n${'w'.repeat(90)}\nvierte Zeile\nfünfte` }).kontakt.split('\n');
  checks.push({ ok: kontakt.length === 3 && kontakt[0] === 'Tel. 044 000 00 00' && kontakt[1] === 'info@muster.ch' && kontakt[2].length === 60, text: 'Kontakt: höchstens 3 Zeilen à 60 Zeichen, Leerzeilen und Ränder weg' });
  const prof = createProfile();
  prof.kopf = { variante: 'C', logoHoehe: 27, firma: 'Muster AG', kontakt: 'Tel. 1\nwww.muster.ch', fusszeile: true };
  const back = parseFile(serializeProfile(prof), 'p.eisenprofil');
  checks.push({ ok: back.kind === 'profile' && JSON.stringify(back.profile.kopf) === JSON.stringify(prof.kopf), text: 'Profildatei (.eisenprofil): Kopf speichern und laden' });
  checks.push({ ok: kopfGewaehlt(prof.kopf) && !kopfGewaehlt(undefined) && !kopfGewaehlt(createKopf()), text: '«Profil ersetzen?» zählt einen gewählten Kopf mit' });
  const m = exampleModel();
  m.projekt.kopf = prof.kopf; // gehört nicht ins Projekt
  checks.push({ ok: !serializeModel(m).includes('"kopf"') && !serializeModel(m).includes('fusszeile'), text: 'Projektdatei (.eisenliste) enthält keinen Kopf (der kommt aus dem Profil)' });
  // Seitenverhältnis des Logos aus der Datei
  const r = (u) => logoVerhaeltnis(u);
  checks.push({ ok: Math.abs(r(pngUrl(500, 100)).r - 0.2) < 1e-9 && r(pngUrl(500, 100)).w === 500 && r(pngUrl(500, 100)).h === 100 && r('data:image/png;base64,iVBORw0KGgo=') === null && r('') === null && r('javascript:x') === null, text: 'Logo-Verhältnis PNG aus IHDR (500 × 100 → 0.2), kaputt → null' });
  checks.push({ ok: Math.abs(r(svgUrl('width="300" height="400"')).r - 4 / 3) < 1e-9 && Math.abs(r(svgUrl('width="100%" viewBox="0 0 200 50"')).r - 0.25) < 1e-9 && Math.abs(r(svgUrl('width="20mm" height="10mm"')).r - 0.5) < 1e-9 && r(svgUrl('width="100%"')) === null, text: 'Logo-Verhältnis SVG: width/height (auch mm), sonst viewBox, ohne beides null' });
  const j = r(jpegUrl(640, 160));
  const jd = r(jpegExifUrl(640, 160, 6));
  const jk = r(jpegExifKaputt(640, 160));
  checks.push({ ok: j && Math.abs(j.r - 0.25) < 1e-9 && j.w === 640 && !j.unsicher && jd.w === 160 && jd.h === 640 && !jd.unsicher && jk.w === 640 && jk.unsicher, text: 'Logo-Verhältnis JPEG aus SOF (640 × 160): ohne EXIF wie in der Datei, EXIF-Drehung 6 → 160 × 640, EXIF unlesbar → unsicher (beide Lagen)' });
  return { title: 'Kopf im Druck: Profil', checks };
}

// ---------- Druck-HTML je Variante ----------
function druckGroup() {
  const checks = [];
  const m = exampleModel({ today: '24.12.2026' });
  const logo = pngUrl(400, 400);
  const prof = (kopf, extra = {}) => sanitizeProfile({ logo, ...extra, kopf });
  const old = renderPrint(m, { logo });
  checks.push({ ok: old === renderPrint(m, prof(createKopf())) && old === renderPrint(m, sanitizeProfile({ logo })) && !/pp-band|pp-kopf-b|pp-foot-k|style="max-height/.test(old), text: 'Profil ohne kopf und Standardkopf: derselbe Druck wie bisher (Kopf A, Logo ohne Inline-Stil, keine Fusszeile auf den Positionsseiten)' });
  const cover = (html) => sections(html)[0];
  // A
  const a = cover(renderPrint(m, prof({ variante: 'A', logoHoehe: 25 })));
  checks.push({ ok: /<div class="pp-verfasser"><img class="pp-logo" [^>]*style="max-height:25mm;max-width:45mm;width:[\d.]+mm;height:[\d.]+mm;flex:none"><div>Ingenieurbüro Beispiel/.test(a), text: 'Kopf A: Logo links vor dem Projektverfasser, 25 mm hoch, höchstens 45 mm breit, fester Rahmen (Masse aus der Datei)' });
  // B
  const b = cover(renderPrint(m, prof({ variante: 'B', logoHoehe: 30 })));
  checks.push({ ok: b.includes('pp-cover-head pp-kopf-b') && /<div class="pp-verfasser"><div>Ingenieurbüro/.test(b) && /<div class="pp-kopf-r"><img class="pp-logo" [^>]*max-height:30mm;max-width:80mm[^>]*><div class="pp-nr">/.test(b), text: 'Kopf B: Projektverfasser links ohne Logo, Logo rechts über der Listen-/Plan-Nr.' });
  // C
  const c = cover(renderPrint(m, prof({ variante: 'C', firma: 'Muster <Bau> AG', kontakt: 'Tel. 044 000 00 00\nwww.muster.ch' })));
  const band = c.indexOf('<div class="pp-band">');
  checks.push({ ok: band >= 0 && band < c.indexOf('pp-cover-head') && /<div class="pp-band-firma"><img class="pp-logo"[^>]*max-width:60mm[^>]*><strong>Muster &lt;Bau&gt; AG<\/strong><\/div>/.test(c) && c.includes('<div class="pp-band-kontakt">Tel. 044 000 00 00<br>www.muster.ch</div>') && !/<div class="pp-verfasser"><img/.test(c), text: 'Kopf C: Kopfband über dem Kopf – Logo und Firmenname (maskiert) links, Kontakt rechts; der Projektverfasser ohne Logo' });
  checks.push({ ok: firmaStufe('Muster AG')[0] === '' && firmaStufe('x'.repeat(30))[0] === 'm' && firmaStufe('x'.repeat(50))[0] === 's' && cover(renderPrint(m, prof({ variante: 'C', firma: 'Allgemeine Bau- und Ingenieurunternehmung' }))).includes('<strong class="s">'), text: 'langer Firmenname: kleinere Schrift (16 / 13 / 11 pt nach Länge)' });
  const empty = cover(renderPrint(m, { kopf: { variante: 'C' } }));
  checks.push({ ok: !empty.includes('pp-band') && empty.includes('pp-cover-head pp-kopf-c'), text: 'Kopf C ohne Logo, Firmenname und Kontakt: kein leeres Band' });
  // Aufbau nach Anhang A bleibt
  const order = (html) => ['pp-cover-head', 'pp-object', 'pp-meta-row', 'pp-unternehmer', 'pp-sorte', 'pp-revs', 'Zusammenfassung'].map((k) => html.indexOf(k));
  checks.push({ ok: [a, b, c].every((html) => order(html).every((i, k, all) => i > (k ? all[k - 1] : -1))), text: 'alle Varianten: Projektverfasser/Nr., Objekt, Unternehmer, Datum, Stahlsorte, Revisionen und Zusammenzug in derselben Reihenfolge' });
  // Fusszeile auf jeder Seite
  const kopfFuss = { variante: 'B', fusszeile: true, firma: 'Muster AG', kontakt: 'Tel. 044 000 00 00\ninfo@muster.ch' };
  const html = renderPrint(m, prof(kopfFuss));
  const secs = sections(html);
  const n = secs.length;
  const footOk = secs.every((sec, i) => count(sec, /pp-foot pp-foot-k/g) === 1 && sec.includes(`<span class="pp-foot-kontakt">Muster AG · Tel. 044 000 00 00 · info@muster.ch</span><span>Seite ${i + 1}/${n}</span>`));
  checks.push({ ok: n >= 3 && footOk && secs[0].includes('pp-foot-rl') && !secs[n - 1].includes('pp-foot-rl'), text: `Stabliste mit Fusszeile: auf allen ${n} Seiten Firma · Kontakt und «Seite x/${n}»; der Hinweis zur Richtlinie bleibt auf dem Deckblatt` });
  const mm = matModel([{ ...withKatalog(createMatte(), 'K188'), stk: 30, L: 1200, B: 900 }]);
  for (let i = 0; i < 12; i++) mm.projekt.listen[0].matten.push({ ...withKatalog(createMatte(), 'K257'), id: newId(), pos: 20 + i, stk: 2, L: 1000 + i * 150, B: 700 + i * 60 });
  const mh = renderPrint(mm, prof(kopfFuss));
  const ms = sections(mh);
  checks.push({ ok: ms.length >= 3 && mh.includes('Schneideskizze Lagermatten') && ms.every((sec, i) => count(sec, /pp-foot-kontakt/g) === 1 && sec.includes(`Seite ${i + 1}/${ms.length}</span>`)), text: `Mattenliste mit Schneideskizze: Fusszeile auf allen ${ms.length} Seiten` });
  const without = sections(renderPrint(m, prof({ variante: 'B' })));
  checks.push({ ok: without.filter((sec) => sec.includes('pp-list')).length >= 2 && without.filter((sec) => sec.includes('pp-list')).every((sec) => !sec.includes('pp-foot')), text: 'ohne Häkchen: Positionsseiten ohne Fusszeile (wie bisher)' });
  const long = fussZeile({ firma: 'F'.repeat(60), kontakt: `${'k'.repeat(60)}\n${'w'.repeat(60)}` });
  checks.push({ ok: long.gekuerzt && long.text.endsWith('…') && textMm(long.text, FUSS_PT) <= 188 - 6 - textMm('Seite 99/99', FUSS_PT) && fussText({}) === '' && fussText({ kontakt: 'Tel. 1' }) === 'Tel. 1' && !fussZeile({ kontakt: 'Tel. 1' }).gekuerzt, text: 'Fusszeile: Firma · Kontakt in einer Zeile, nach der Breite gekürzt (sonst «…»)' });
  // Vorschau im Profil = derselbe Kopf
  const pv = kopfVorschau(m, prof({ ...kopfFuss, variante: 'C' }));
  const coverC = cover(renderPrint(m, prof({ ...kopfFuss, variante: 'C' })));
  const headPart = coverC.slice(coverC.indexOf('<div class="pp-band'), coverC.indexOf('<div class="pp-meta-row">'));
  checks.push({ ok: headPart.length > 200 && pv.includes(headPart) && !pv.includes('pp-revs') && pv.includes(`Seite 1/${sections(renderPrint(m, prof({ ...kopfFuss, variante: 'C' }))).length}`), text: 'Vorschau im Profil: genau der Kopf des Deckblatts (gleiche Funktion), Fusszeile mit der echten Seitenzahl, ohne Revisionen' });
  return { title: 'Kopf im Druck: Druck A/B/C und Fusszeile', checks };
}

// ---------- Seitenaufteilung: grosses Logo, Kopfband, Fusszeile ----------
function seitenGroup() {
  const checks = [];
  const m = exampleModel({ today: '24.12.2026' });
  const tall = pngUrl(300, 400);
  const wide = pngUrl(1000, 200);
  const p = (logo, kopf) => sanitizeProfile({ logo, kopf });
  // Logo-Grösse: hohes Logo volle Höhe, breites so flach, wie es wird
  checks.push({ ok: logoMass(p(tall), 'B', 30).h === 30 && Math.abs(logoMass(p(wide), 'B', 30).h - 16) < 1e-9 && logoMass(p(wide), 'C', 30).w === 60 && logoMass({ logo: 'data:image/png;base64,iVBORw0KGgo=' }, 'A', 25).h === 25, text: 'Logo im Druck: hoch 30 mm, breit (5:1) bei B 80 mm × 16 mm, unlesbar → volle Höhe' });
  checks.push({ ok: headMm(m.projekt, p(tall, { variante: 'B', logoHoehe: 35 })) > headMm(m.projekt, p(tall, { variante: 'A' })) && headMm(m.projekt, p(tall, { variante: 'C', logoHoehe: 35 })) > headMm(m.projekt, p(tall, { variante: 'B', logoHoehe: 35 })), text: 'Kopfhöhe: B mit 35-mm-Logo höher als A, C mit Kopfband noch höher' });
  // Fusszeile nimmt Platz: 4 mm weniger auf dem Deckblatt
  const base = planCover(m, p(wide, { variante: 'B' }));
  const fuss = planCover(m, p(wide, { variante: 'B', fusszeile: true }));
  const mehr = fuss.footMm - base.footMm;
  checks.push({ ok: base.knapp && fuss.knapp && Math.abs(mehr - 3.75) < 0.01 && (fuss.more.length > base.more.length || Math.abs(base.left - fuss.left - mehr) < 1e-9), text: `Deckblatt mit Fusszeile: ${fuss.footMm.toFixed(2)} statt ${base.footMm.toFixed(2)} mm für die Fusszeile (gemessen 8.4 / 4.7 mm und Luft)` });
  // grosses Logo, Kopfband und Fusszeile mit vielen Positionen, Distanzkörben und langer Bemerkung: nichts verloren
  const big = exampleModel({ today: '24.12.2026' });
  const l = big.projekt.listen[0];
  for (let i = 0; i < 25; i++) l.zubehoer.push({ id: `z${i}`, art: 'DK ohne Fuss', hoehe: 100 + i * 10, stk: 20, bemerkung: i % 4 ? '' : `Feld ${i}` });
  l.bemerkung = Array.from({ length: 20 }, (_, i) => `Zeile ${i + 1} der Bemerkung`).join('\n');
  for (let i = 0; i < 23; i++) l.positionen.push(createPosition({ pos: 100 + i, stk: 2, ds: 12, form: { schenkel: [{ L: 400, A: 90 }, { L: 600, A: 0 }] } }));
  const kopfC = p(tall, { variante: 'C', logoHoehe: 35, fusszeile: true, firma: 'Muster Ingenieure AG', kontakt: 'Tel. 044 000 00 00 · Fax 044 000 00 01\ninfo@muster-ingenieure.example\nwww.muster-ingenieure.example' });
  const plan = planCover(big, kopfC);
  const dk = plan.cover.dk.length + plan.more.reduce((s, x) => s + x.dk.length, 0);
  const notes = plan.cover.note.length + plan.more.reduce((s, x) => s + x.note.length, 0);
  const html = renderPrint(big, kopfC);
  const secs = sections(html);
  const posPages = Math.ceil(l.positionen.length / ROWS_PER_PAGE);
  checks.push({ ok: dk === l.zubehoer.length && notes === 20 && secs.length === 1 + plan.more.length + posPages && plan.left >= 0 && plan.logoMm === 35, text: `Kopf C, 35-mm-Logo, Fusszeile, ${l.zubehoer.length} DK, 20 Zeilen Bemerkung, ${l.positionen.length} Positionen: ${secs.length} Seiten, nichts verloren, Deckblatt mit ${plan.left.toFixed(1)} mm Luft` });
  const posInHtml = count(html, /<td class="c strong">\d+/g);
  checks.push({ ok: posInHtml === l.positionen.length && secs.slice(1 + plan.more.length).every((s) => count(s, /<td class="c strong">/g) <= ROWS_PER_PAGE), text: `alle ${l.positionen.length} Positionen gedruckt, höchstens ${ROWS_PER_PAGE} je Seite (mit Fusszeile im Browser gemessen: 22.9 mm Luft)` });
  // Schneideskizze: Fusszeile verkleinert die Seite – keine Seite zu voll, keine Zeichnung verloren
  const lager = (pos, stk, katalog, L, B) => sanitizeMatte({ pos, stk, art: 'lager', katalog, L, B }, pos - 1);
  const many = { art: 'matten', matten: Array.from({ length: 40 }, (_, i) => lager(20 + i, 1 + (i % 3), 'K283', 1100 + ((i * 370) % 3300), 400 + ((i * 230) % 1500))) };
  const cut = schnittPlan(many);
  const rows = (pages) => pages.reduce((s, pg) => s + pg.filter((x) => x.kind === 'row').reduce((t, x) => t + x.figs.length, 0), 0);
  const used = (pg) => 12 + pg.filter((x) => x.kind === 'head').length * 11 + pg.filter((x) => x.kind === 'row').reduce((s, x) => s + Math.max(...x.figs.map((f) => f.mm)), 0);
  const plain = planCutPages(cut);
  const footed = planCutPages(cut, null, 6.5);
  const budget = 276 - 14 - 6.5;
  checks.push({ ok: rows(plain) === rows(footed) && footed.length >= plain.length && footed.every((pg) => used(pg) <= budget + 1e-6), text: `Schneideskizze mit Fusszeile: ${footed.length} Seiten (ohne ${plain.length}), alle ${rows(footed)} Bilder, jede Seite ≤ ${budget} mm` });
  // Extremfall: 10 Zeilen Projektverfasser und Unternehmer, Kopf C mit 35-mm-Logo, langem Namen und Kontakt, Fusszeile
  const ex = exampleModel({ today: '24.12.2026' });
  const ten = Array.from({ length: 10 }, (_, i) => `Zeile ${i + 1} mit etwas längerem Text`).join('\n');
  ex.projekt.verfasser = ten;
  ex.projekt.unternehmer = ten;
  const kontakt = ['Telefon 044 000 00 00 · Telefax 044 000 00 01 · Notfall 079', 'info@allgemeine-bau-und-ingenieurunternehmung.example', 'www.allgemeine-bau-und-ingenieurunternehmung.example'].join('\n');
  const exC = p(tall, { variante: 'C', logoHoehe: 35, fusszeile: true, firma: 'Allgemeine Bau- und Ingenieurunternehmung Testbau AG', kontakt });
  const pc = planCover(ex, exC);
  const eh = renderPrint(ex, exC);
  const es = sections(eh);
  checks.push({ ok: pc.kompakt && pc.revsWeg && pc.logoMm === LOGO_HOEHE.min && es[0].includes('pp-band pp-band-kompakt') && !es[0].includes('pp-revs') && es[1].includes('pp-revs') && es[0].includes('Revisionen, Distanzkörbe und Bemerkung: siehe Seite 2'), text: 'sehr volles Deckblatt mit Kopf C: Logo auf 10 mm, Kopfband einzeilig, Revisionen auf Seite 2 (mit Verweis) – nichts läuft über' });
  const exA = planCover(ex, p(tall, { variante: 'A', logoHoehe: 35, fusszeile: true }));
  checks.push({ ok: exA.logoMm === 35 && !exA.kompakt, text: 'Kopf A mit 10 Zeilen Projektverfasser: das Logo bleibt 35 mm (kleiner hülfe nicht – der Text ist höher)' });
  const mc = matModel();
  mc.projekt.verfasser = ten;
  mc.projekt.unternehmer = ten;
  const mp = renderPrint(mc, exC);
  checks.push({ ok: sections(mp).every((sec, i, all) => sec.includes(`Seite ${i + 1}/${all.length}</span>`)) && count(mp, /<td class="c strong">\d+/g) === mc.projekt.listen[0].matten.length, text: 'Mattenliste im selben Fall: alle Matten gedruckt, Seiten richtig gezählt' });
  return { title: 'Kopf im Druck: Seitenaufteilung', checks };
}

// ---------- Änderungsprüfung K-1 bis K-5: alte Profile wie bisher, Platz genutzt, Fusszeile nach Breite ----------
function pruefungGroup() {
  const checks = [];
  const pages = (html) => sections(html).length;
  const voll = () => {
    const m = exampleModel({ today: '24.12.2026' });
    m.projekt.verfasser = Array.from({ length: 10 }, (_, i) => `Muster Ingenieure AG Zeile ${i + 1}`).join('\n');
    m.projekt.unternehmer = Array.from({ length: 10 }, (_, i) => `Bau AG Zeile ${i + 1}`).join('\n');
    return m;
  };
  // K-1: Profil ohne kopf, sehr volles Deckblatt – Revision bleibt auf dem Deckblatt wie bis 83b16b9 (dort 12.5 mm frei)
  for (const [name, profile] of [['leeres Profil', {}], ['altes Profil mit Logo', sanitizeProfile({ format: 'eisenlister-profil', v: 1, logo: pngUrl(400, 400) })]]) {
    const m = voll();
    const plan = planCover(m, profile);
    const secs = sections(renderPrint(m, profile));
    checks.push({ ok: !plan.knapp && !plan.revsWeg && plan.revs === 1 && secs[0].includes('<table class="pp-revs">') && !secs[1].includes('pp-revs') && secs[0].includes('Distanzkörbe und Bemerkung: siehe Seite 2') && renderPrint(m, { ...profile, kopf: createKopf() }) === renderPrint(m, profile), text: `K-1 ${name}, 10 Zeilen Projektverfasser und Unternehmer: Revision a auf dem Deckblatt wie bisher (vorsichtige Aufteilung, Standardkopf gleich)` });
  }
  const m6 = voll();
  const l6 = m6.projekt.listen[0];
  for (let i = 1; i < 6; i++) l6.revisionen.push({ ...l6.revisionen[0], id: `r${i}`, index: String.fromCharCode(97 + i), text: `Änderung ${i}` });
  const s6 = sections(renderPrint(m6, {}));
  checks.push({ ok: s6[0].includes('(5 ältere Revisionen nicht aufgeführt)') && !s6[1].includes('pp-revs'), text: 'K-1 mit 6 Revisionen: die neuste auf dem Deckblatt, «5 ältere nicht aufgeführt» – wie bisher' });
  // auch übervoll: ein Profil ohne Kopf-Einstellung rechnet immer wie bis 83b16b9 (Änderungsprüfung 2, K2-4)
  const ov = voll();
  ov.projekt.objekt = 'Neubau Wohn- und Geschäftshaus mit Tiefgarage '.repeat(5).slice(0, 200);
  ov.projekt.listen[0].bauteil = 'Decke über 1. Untergeschoss, Etappe 1 bis 3 mit Aussparungen '.repeat(4).slice(0, 200);
  ov.projekt.adresse = 'Bahnhofstrasse 100, 8001 Zürich '.repeat(7).slice(0, 200);
  // 83b16b9 lief hier über (im Browser gemessen −8.1 mm): darum knapp gerechnet (Änderungsprüfung 3), die Revision geht auf Seite 2
  const po = planCover(ov, {});
  const so = sections(renderPrint(ov, {}));
  checks.push({ ok: po.knapp && po.revsWeg && so.length === 4 && !so[0].includes('pp-revs') && so[1].includes('pp-revs') && so[0].includes('siehe Seite 2') && renderPrint(ov, { kopf: createKopf() }) === renderPrint(ov, {}), text: 'K-1 altes Profil, übervolles Deckblatt (dazu Objekt, Bauteil, Adresse je 200 Zeichen): lief in 83b16b9 8.1 mm über – jetzt knapp gerechnet, Revision auf Seite 2, weiter 4 Seiten' });

  // K-4: Beispielliste mit Kopf B oder C hat 3 Seiten wie mit Kopf A – Distanzkörbe und Bemerkung auf dem Deckblatt
  const ex = exampleModel({ today: '24.12.2026' });
  const texte = { firma: 'Muster Ingenieure AG', kontakt: 'Tel. 044 000 00 00 · info@muster.ch\nwww.muster.ch' };
  const nA = pages(renderPrint(ex, {}));
  for (const [name, profile] of [['B, Logo 4:1 (72 × 18 mm)', sanitizeProfile({ logo: pngUrl(800, 200), kopf: { variante: 'B' } })],
    ['C, Logo quadratisch 18 mm', sanitizeProfile({ logo: pngUrl(400, 400), kopf: { variante: 'C', ...texte } })],
    ['C mit Fusszeile', sanitizeProfile({ logo: pngUrl(400, 400), kopf: { variante: 'C', fusszeile: true, ...texte } })],
    ['C, breites Logo, Fusszeile', sanitizeProfile({ logo: pngUrl(1600, 200), kopf: { variante: 'C', fusszeile: true, ...texte } })]]) {
    const plan = planCover(ex, profile);
    checks.push({ ok: pages(renderPrint(ex, profile)) === nA && nA === 3 && plan.knapp && !plan.more.length && plan.cover.dk.length === 2 && plan.cover.note.length === 2 && plan.left >= 0, text: `K-4 Beispielliste mit Kopf ${name}: ${nA} Seiten wie mit A, Distanzkörbe und Bemerkung auf dem Deckblatt (${plan.left.toFixed(1)} mm Luft geschätzt)` });
  }
  const big = sanitizeProfile({ logo: pngUrl(400, 400), kopf: { variante: 'C', logoHoehe: 35, ...texte } });
  checks.push({ ok: planCover(ex, big).more.length === 1 && pages(renderPrint(ex, big)) === 4, text: 'K-4 Gegenprobe: Kopf C mit 35-mm-Logo braucht wirklich mehr Platz – Distanzkörbe und Bemerkung auf Seite 2' });

  // K-5: Fusszeile nach der Breite – lange Zeile füllt die Breite neben «Seite x/n», nie darüber hinaus
  const kopfLang = { fusszeile: true, firma: 'Ingenieurgemeinschaft Hochbau Zürich-Nord Müller & Partner', kontakt: 'Bahnhofstrasse 100, Postfach 1234, 8001 Zürich, Schweiz AG ZH\nTelefon +41 44 000 00 00, Direktwahl +41 44 000 00 01 ab 8h\ninfo@ingenieurgemeinschaft-hochbau-zuerich-nord.example.ch' };
  const room = (rechts) => 188 - 6 - textMm(rechts, FUSS_PT);
  const f = fussZeile(kopfLang, 'Seite 3/3');
  checks.push({ ok: f.gekuerzt && f.text.length > 120 && f.text.includes('Telefon') && textMm(f.text, FUSS_PT) <= room('Seite 3/3') && textMm(f.text, FUSS_PT) > room('Seite 3/3') - 4, text: `K-5 lange Kontaktzeile: ${f.text.length} Zeichen bis «…», füllt die Breite (${textMm(f.text, FUSS_PT).toFixed(1)} von ${room('Seite 3/3').toFixed(1)} mm), nie darüber` });
  const wide = fussZeile({ firma: 'W'.repeat(60), kontakt: 'W'.repeat(60) }, 'Seite 99/99');
  checks.push({ ok: wide.gekuerzt && textMm(wide.text, FUSS_PT) <= room('Seite 99/99') && wide.text.length < 70, text: `K-5 breite Zeichen (W): nach Breite gekürzt (${wide.text.length} Zeichen), nicht nach Zeichenzahl` });
  const html = renderPrint(ex, sanitizeProfile({ kopf: { variante: 'A', ...kopfLang } }));
  const texts = [...html.matchAll(/<span class="pp-foot-kontakt">([^<]*)<\/span>/g)].map((x) => x[1]);
  checks.push({ ok: texts.length === pages(html) && texts.every((t) => t === texts[0]) && texts[0] === esc(fussText(kopfLang, `Seite ${texts.length}/${texts.length}`)), text: 'K-5 Fusszeile: auf jeder Seite derselbe Text, gekürzt neben der breitesten Seitenzahl' });
  checks.push({ ok: textZeilen('', 50, 9) === 1 && textZeilen('a b', 50, 9) === 1 && textZeilen('W'.repeat(40), 50, 9) === 3 && textZeilen('Bemerkung', 50, 9, false, 45) === 2 && Math.abs(textMm('WWWWWWWWWW', 10) - 0.005 - (19330 / 2048) * 10 * 25.4 / 72) < 1e-6, text: 'Textbreite Arial (kopf.js textMm, textZeilen): W = 1933/2048 em (+ 0.005 mm Rundung je Text), lange Wörter brechen, Vorlauf «Bemerkung:»' });

  // Kopf knapp gerechnet wie das Flex-Layout: lange Listen-/Plan-Nr. (60 Zeichen) bricht um und macht den Kopf höher
  const lnr = exampleModel({ today: '24.12.2026' });
  Object.assign(lnr.projekt.listen[0], { listeNr: '50127-101.1 Decke über 1. Untergeschoss, Etappe 3, Feld A-C', planNr: '50127-101 Decke über 1. UG' });
  const hoeher = ['A', 'B', 'C'].map((v) => headMm(lnr.projekt, { kopf: { variante: v } }) - headMm(ex.projekt, { kopf: { variante: v } }));
  checks.push({ ok: hoeher.every((d) => d > 5.9), text: `Kopf mit 60 Zeichen Listen-Nr.: die Nr. bricht um, der Kopf rechnet ${hoeher.map((d) => d.toFixed(1)).join(' / ')} mm mehr (A / B / C; B schrumpft die rechte Spalte wie A, nichts ragt über den Rand)` });

  // K-3: volles Deckblatt – das Profil erfährt, was verkleinert ist (Hinweis im Dialog)
  const exC = voll();
  exC.projekt.objekt = 'Neubau Wohn- und Geschäftshaus mit Tiefgarage und Gewerbe im Erdgeschoss';
  const kopfC = sanitizeProfile({ logo: pngUrl(400, 400), kopf: { variante: 'C', logoHoehe: 35, ...texte } });
  const dp = deckblattPlan(exC, kopfC);
  checks.push({ ok: dp.logoMm < 35 && JSON.stringify(dp) === JSON.stringify(planCover(exC, kopfC)) && deckblattPlan(matModel(), kopfC).logoMm === 35, text: `K-3 volles Deckblatt, Kopf C mit 35-mm-Logo: deckblattPlan meldet Logo ${dp.logoMm} mm${dp.kompakt ? ', Kopfband einzeilig' : ''} (für den Hinweis im Profil); Mattenliste ebenso abfragbar` });
  return { title: 'Kopf im Druck: Änderungsprüfung (alte Profile, Platz, Fusszeile)', checks };
}

// ---------- Änderungsprüfung 2 (K2-1 bis K2-5): nie Überlauf, alte Profile byteweise wie 83b16b9 ----------
// FNV-1a über das Druck-HTML: die Sollwerte stammen aus renderPrint von 83b16b9 (Stand vor dem wählbaren Kopf)
const fnv = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
};
function pruefung2Group() {
  const checks = [];
  const pages = (html) => sections(html).length;

  // K2-1: Mattenliste mit langen eigenen Typnamen – der Zusammenzug wird zweizeilig, das Deckblatt rechnet das mit
  const frei = (typ, L, B, stk) => ({ ...createMatte({ stk }), katalog: 'frei', typ, formatL: L, formatB: B, L, B });
  const mat = (typen, zeilen) => {
    const m = matModel([...typen.map(([t, L, B]) => frei(t, L, B, 3)), ...['K188', 'K196', 'K283', 'HX424.63'].map((k, i) => ({ ...withKatalog(createMatte(), k), stk: 5 + i }))]);
    m.projekt.listen[0].bemerkung = Array.from({ length: zeilen }, (_, i) => `Hinweis ${i + 1}`).join('\n');
    return m;
  };
  const lang = [['Sondermatte Q 335 verstärkt Randfeld', 6000, 2400], ['Sondermatte Q 335 verstärkt Randfeld', 5000, 2150], ['Sondermatte Q 335 verstärkt Randfeld', 4000, 2400], ['Sondermatte K 524 Durchstanzzone Stützen', 6000, 2400], ['SONDERMATTE Q 524 RANDVERSTÄRKUNG 2-LAGIG', 6000, 2400]];
  const kurz = lang.map(([, L, B], i) => [`Q ${i} S`, L, B]);
  for (const [name, kopf, zeilen] of [['B', { variante: 'B' }, 20], ['C mit Fusszeile', { variante: 'C', fusszeile: true, firma: 'Muster AG' }, 20], ['A mit Fusszeile', { variante: 'A', fusszeile: true }, 25]]) {
    const prof = sanitizeProfile({ logo: pngUrl(800, 200), kopf });
    const mehr = deckblattPlan(mat(kurz, 0), prof).left - deckblattPlan(mat(lang, 0), prof).left;
    const pl = deckblattPlan(mat(lang, zeilen), prof);
    const pk = deckblattPlan(mat(kurz, zeilen), prof);
    checks.push({ ok: pl.knapp && mehr > 9 && pl.left >= 0 && pk.cover.note.length === zeilen && !pl.cover.note.length && pl.more.length === 1, text: `K2-1 Mattenliste, Kopf ${name}, fünf lange eigene Typen: der Zusammenzug rechnet zweizeilige Zeilen (${mehr.toFixed(1)} mm mehr als mit kurzen Namen); ${zeilen} Zeilen Bemerkung passen mit kurzen Namen aufs Deckblatt, mit langen auf Seite 2` });
  }

  // K2-2: Kopf A mit breitem Logo und langer Nr. – Mail und Web brechen am Bindestrich («info@muster-» / «ingenieure.ch»)
  checks.push({ ok: textZeilen('info@muster-ingenieure.ch', 30, 9) === 2 && textZeilen('www.muster-ingenieure.ch', 30, 9) === 2 && textZeilen('info@muster-ingenieure.ch', 45, 9) === 1 && textZeilen('50127-101.1', 7, 9) >= 2, text: 'K2-2 Zeilen mit Umbruch an jeder möglichen Stelle: Mail und Web brechen am Bindestrich, nicht am «@» oder «.» vor Buchstaben' });
  const k22 = exampleModel({ today: '24.12.2026' });
  k22.projekt.verfasser = 'Muster Ingenieure AG\nBahnhofstrasse 100\n8001 Zürich\nTel. 044 000 00 00\ninfo@muster-ingenieure.ch\nwww.muster-ingenieure.ch';
  Object.assign(k22.projekt.listen[0], { listeNr: '50127-101.1 / Etappe 2 / Bodenplatte', planNr: '50127-101' });
  const fussK = { firma: 'Muster Ingenieure AG', kontakt: 'Tel. 044 000 00 00 · info@muster.ch / www.muster.ch' };
  const hA = headMm(k22.projekt, { logo: pngUrl(1600, 200), kopf: sanitizeKopf({ variante: 'A', fusszeile: true, ...fussK }) });
  const hA20 = headMm(k22.projekt, { logo: pngUrl(1600, 200), kopf: sanitizeKopf({ variante: 'A', logoHoehe: 20 }) });
  checks.push({ ok: hA >= 36.3 && hA20 >= 36.3, text: `K2-2 Kopf A, Logo 8:1, 6 Zeilen Projektverfasser, Nr. «50127-101.1 / Etappe 2 / Bodenplatte»: Kopf gerechnet ${hA.toFixed(1)} mm (im Browser gemessen 36.3 mm), mit 20-mm-Logo ${hA20.toFixed(1)} mm` });

  // K2-3: Profil ohne Kopf-Einstellung, SVG-Logo nur mit viewBox – Druck byteweise wie 83b16b9 (dort 4 Seiten)
  const k23 = exampleModel({ today: '24.12.2026' });
  const l23 = k23.projekt.listen[0];
  Object.assign(k23.projekt, { verfasser: 'www.muster-ingenieure.ch\nMuster Ingenieure AG\nTel. +41 44 000 00 00 · Fax +41 44 000 00 01', unternehmer: 'Bauunternehmung Beispiel AG\nMagazin Tel. 044 111 11 11', objekt: '', adresse: 'Musterweg 1, 8000 Musterstadt' });
  Object.assign(l23, { bauteil: '', listeNr: '50127-101.1', planNr: 'Los 3 / Etappe 2 / 50127-101.1', datum: '1. Dezember 2026', gez: '1. Dezember 2026', gepr: 'Hans Mustermann', liefertermin: 'nach Abruf', beton: '', zubehoer: [], rev: 'a' });
  l23.revisionen = [createRevision(l23, { id: 'r0', index: 'a', datum: '01.12.2026', text: '', gez: 'ab' })];
  const lang23 = 'Alle Masse sind vor der Bestellung am Bau zu prüfen. Übergreifungsstösse gemäss Plan. Betonüberdeckung 35 mm (unten) bzw. 30 mm (oben), bei erdberührten Bauteilen 40 mm. Abstandhalter aus Faserbeton, keine Kunststoffteile an Sichtbetonflächen. Bei Unklarheiten vor dem Biegen Rücksprache mit dem Projektverfasser.';
  l23.bemerkung = ['Beispielliste zum Kennenlernen – alle Angaben sind erfunden.', 'DK = Distanzkörbe', lang23, 'DK = Distanzkörbe', lang23, 'Bunde nach Positionen getrennt und beschriftet, Bügel gebündelt zu 25 Stück; Kranablad bauseits, Zufahrt nur mit Lastwagen bis 18 t, Wendeplatz vorhanden; Lieferzeit 06:30–11:00 Uhr.', 'DK = Distanzkörbe', 'Biegerollen nach SIA 262.', 'Beispielliste zum Kennenlernen – alle Angaben sind erfunden.', 'Lieferung in Etappen gemäss Bauprogramm, bitte Avis 48 h vorher an den Polier.'].join('\n');
  const p23 = { logo: svgUrl('viewBox="0 0 2000 100"'), verfasser: '' };
  const h23 = renderPrint(k23, p23);
  checks.push({ ok: fnv(h23) === 'b2f55bb6' && h23.length === 31235 && pages(h23) === 4 && !planCover(k23, p23).knapp && /<img class="pp-logo" src="[^"]*" alt="">/.test(h23) && h23 === renderPrint(k23, sanitizeProfile(p23)), text: `K2-3 Profil ohne Kopf-Einstellung, SVG-Logo nur mit viewBox, 10 Zeilen Bemerkung: Druck byteweise wie 83b16b9 (${pages(h23)} Seiten, Logo ohne Inline-Stil)` });

  // K2-4: Liefertermin lang, 6 Revisionen, 2 Distanzkörbe, Profil ohne Kopf-Einstellung – wie 83b16b9 (3 Seiten)
  const k24 = exampleModel({ today: '24.12.2026' });
  const l24 = k24.projekt.listen[0];
  l24.liefertermin = 'Etappe 1: 14.12.2026, Etappe 2: KW 2';
  l24.revisionen = Array.from({ length: 6 }, (_, i) => createRevision(l24, { id: `r${i}`, index: String.fromCharCode(97 + i), datum: '01.12.2026', text: 'Aussparung Treppe verschoben', gez: 'ab' }));
  l24.rev = 'f';
  l24.zubehoer = [{ ...l24.zubehoer[0], id: 'z0' }, { ...l24.zubehoer[0], id: 'z1' }];
  l24.bemerkung = '';
  const h24 = renderPrint(k24, {});
  const p24 = planCover(k24, {});
  checks.push({ ok: fnv(h24) === '7010dc7e' && h24.length === 32344 && pages(h24) === 3 && !p24.knapp && p24.cover.dk.length === 2 && h24 === renderPrint(k24, { kopf: createKopf() }), text: `K2-4 Liefertermin lang, 6 Revisionen, 2 Distanzkörbe, Profil ohne Kopf-Einstellung: Druck byteweise wie 83b16b9 (${pages(h24)} Seiten, Distanzkörbe auf dem Deckblatt)` });

  // K2-5: Schneideskizze mit langer Nr. – der Kopfstreifen der eigenen Seiten wird zweizeilig und so gerechnet
  const langNr = { sorte: 'B500B', listeNr: 'Los 3 / Etappe 2 / Bodenplatte UG2 Felder 1–4 / M-50127-101.1', planNr: 'Los 3 / Etappe 2 / Bodenplatte UG2 Felder 1–4 / 50127-101 c' };
  const st = stripMm(langNr);
  const stKurz = stripMm({ sorte: 'B500B', listeNr: 'M-001.1', planNr: 'B-102' });
  const lager = (pos, stk, katalog, L, B) => sanitizeMatte({ pos, stk, art: 'lager', katalog, L, B }, pos - 1);
  const cut = schnittPlan({ art: 'matten', matten: Array.from({ length: 40 }, (_, i) => lager(20 + i, 1 + (i % 3), 'K283', 1100 + ((i * 370) % 3300), 400 + ((i * 230) % 1500))) });
  const used = (pg) => 12 + pg.filter((x) => x.kind === 'head').length * 11 + pg.filter((x) => x.kind === 'row').reduce((sum, x) => sum + Math.max(...x.figs.map((fg) => fg.mm)), 0);
  const cp = planCutPages(cut, null, 6.5, st);
  checks.push({ ok: stKurz === 14 && st > 19 && st < 20 && cp.every((pg) => used(pg) <= 276 - 6.5 - st + 1e-6) && cp.length >= planCutPages(cut, null, 6.5).length, text: `K2-5 Kopfstreifen aus dem Inhalt: kurze Nr. ${stKurz} mm wie bisher, lange Nr. (zweizeilig) ${st.toFixed(1)} mm; Schneideskizze mit Fusszeile: jede Seite ≤ ${(276 - 6.5 - st).toFixed(1)} mm` });
  return { title: 'Kopf im Druck: Änderungsprüfung 2 (nie Überlauf, alte Profile wie bisher)', checks };
}

// ---------- Änderungsprüfung 3 (K3-1 bis K3-3): jede Höhe aus der schmalsten Breite und aus dem Inhalt ----------
// Sollwerte «gemessen» aus Chrome (Brave headless, Druckvorschau-HTML); gerechnet wird nie weniger und höchstens wenig mehr
function pruefung3Group() {
  const checks = [];
  const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
  const knapp = (est, real, max) => est >= real && est <= real + max;

  // K3-1: Kopf B mit kleinem oder hochformatigem Logo – Logo in natürlicher Grösse (nie vergrössert), Lage aus der Datei
  const prof = (logo, logoHoehe = 18, variante = 'B') => sanitizeProfile({ logo, kopf: { variante, logoHoehe } });
  const l160 = logoMass(prof(pngUrl(160, 20)), 'B', 18);
  const hoch = logoMass(prof(jpegUrl(300, 900), 35), 'B', 35);
  const gedreht = logoMass(prof(jpegExifUrl(1200, 300, 6), 35), 'B', 35);
  const kaputt = logoMass(prof(jpegExifKaputt(1200, 300), 35), 'B', 35);
  checks.push({ ok: near(l160.w, 42.34) && near(l160.h, 5.3) && near(hoch.w, 11.67) && near(hoch.h, 35) && near(gedreht.w, 8.75) && near(gedreht.h, 35) && kaputt.wMin === 0 && kaputt.h === 35, text: `K3-1 Logo nie grösser als die Datei: PNG 160 × 20 px bei 18 mm → ${l160.w.toFixed(2)} × ${l160.h.toFixed(2)} mm (fester Rahmen, auf 0.01 mm aufgerundet), JPEG hoch 300 × 900 px bei 35 mm → ${hoch.w.toFixed(2)} × 35 mm, EXIF-gedreht 1200 × 300 px → ${gedreht.w.toFixed(2)} × 35 mm (gemessen 42.3 × 5.3, 11.7 × 35, 8.7 × 35); EXIF unlesbar → schmalste Breite 0` });
  const k31 = (notes) => {
    const m = exampleModel({ today: '23.12.2026' });
    const l = m.projekt.listen[0];
    m.projekt.verfasser = 'Muster Ingenieure AG, Bahnhofstrasse 100, 8001 Zürich, Tel. 044 000 00 00, info@muster-ingenieure.ch';
    Object.assign(l, { listeNr: '50127-101.1', planNr: '50127-101', zubehoer: l.zubehoer.slice(0, 2), revisionen: [] });
    l.bemerkung = Array.from({ length: notes }, (_, i) => ['Untere Lage zuerst liefern.', 'Lieferung in Etappen gemäss Bauprogramm.', 'Avis 48 h vorher an den Polier.', 'Bunde nach Positionen getrennt und beschriftet.', 'Kranablad bauseits.'][i % 5]).join('\n');
    return m;
  };
  for (const [name, logo, h, notes, real] of [['PNG 160 × 20 px', pngUrl(160, 20), 18, 10, 35.38], ['PNG 200 × 30 px', pngUrl(200, 30), 18, 10, 32.06], ['PNG 250 × 25 px', pngUrl(250, 25), 18, 10, 24.78],
    ['PNG 240 × 30 px', pngUrl(240, 30), 18, 10, 26.11], ['JPEG hoch 300 × 900 px', jpegUrl(300, 900), 35, 4, 65.08], ['JPEG EXIF-gedreht', jpegExifUrl(1200, 300, 6), 35, 4, 65.08], ['JPEG 300 × 400 px', jpegUrl(300, 400), 18, 10, 48.08]]) {
    const m = k31(notes);
    const p = prof(logo, h);
    const est = headMm(m.projekt, p, p.kopf, h);
    const plan = deckblattPlan(m, p);
    checks.push({ ok: knapp(est, real, 0.5) && plan.knapp && plan.left >= 0, text: `K3-1 Kopf B ${h} mm, ${name}, Nr. «50127-101.1» neben dem Logo: Kopf gerechnet ${est.toFixed(2)} mm (gemessen ${real} mm), Deckblatt mit ${plan.left.toFixed(1)} mm Luft geschätzt` });
  }

  // K3-3: Projektverfasser mit «•» – Zeichen aus der Arial-Tabelle, Unbekanntes nie schmaler als im Druck
  const em = (c) => (textMm(c, 10) - 0.005) / (10 * 25.4 / 72) * 1000;
  checks.push({ ok: near(em('•'), 350, 0.5) && near(em('§'), 556, 0.5) && near(em('µ'), 576, 0.5) && near(em('½'), 834, 0.5) && near(em('†'), 556, 0.5) && near(em('‰'), 1000, 0.5) && em('漢') >= 1000 && em('😀') >= 1370, text: 'K3-3 Zeichenbreiten wie im Browser gemessen: • 0.350 em, § 0.556, µ 0.576, ½ 0.834, † 0.556, ‰ 1.000; unbekannt nie schmaler (Schriftzeichen 1 em, Emoji 1.4 em)' });
  const proben = ['Hochbau • Tiefbau • Brückenbau • Baudynamik • Geotechnik', 'AVATAR P, Y. 11 TAVERNE', 'Tel.  044\t000 00 00'];
  checks.push({ ok: proben.every((t) => textMmMin(t, 9) < textMm(t, 9)) && textMmMin('P,', 10) < textMmMin('P', 10) + textMmMin(',', 10) - 0.4 && near(textMm('a  \t b', 10), textMm('a b', 10), 1e-9), text: 'K3-3 Breite nach unten (textMmMin) mit der Unterschneidung je Zeichenpaar («P,» −0.129 em), nach oben mit Zuschlag; Leerraum zählt wie im Browser als ein Leerzeichen' });
  checks.push({ ok: near(stueckMax('Hans-Peter Mustermann', 9), Math.max(textMm('Hans-', 9), textMm('Peter', 9), textMm('Mustermann', 9)), 1e-9) && near(stueckMax('50127-101.1', 9), textMm('50127-101.1', 9), 1e-9) && near(stueckMax('Bauing.(FH)/SIA', 9), textMm('Bauing.(FH)/SIA', 9), 1e-9), text: 'K3-3 längstes untrennbares Stück (min-content) nach oben: Umbruch sicher nur an Leerraum und nach «-» vor Buchstaben, nicht in «50127-101.1» und nicht vor «)» oder «/»' });
  const k33 = exampleModel({ today: '23.12.2026' });
  const l33 = k33.projekt.listen[0];
  k33.projekt.verfasser = 'Hochbau • Tiefbau • Brückenbau • Baudynamik • Geotechnik\nSachbearbeiter: Hans-Peter Mustermann, dipl. Bauing. FH\nBahnhofstrasse 100\n8001 Zürich\nTel. 044 000 00 00\ninfo@muster.ch\nwww.muster.ch';
  k33.projekt.adresse = '';
  Object.assign(l33, { listeNr: '50127-101.1 / Etappe 2 / Bodenplatte', planNr: '50127-101', bauteil: '', zubehoer: l33.zubehoer.slice(0, 2), revisionen: [] });
  l33.bemerkung = Array.from({ length: 10 }, (_, i) => `Hinweis ${i + 1}`).join('\n');
  for (const [v, real] of [['A', 40.39], ['B', 40.39], ['C', 52.64]]) {
    const p = sanitizeProfile({ kopf: { variante: v, fusszeile: true, firma: 'Muster Ingenieure AG', kontakt: 'Tel. 044 000 00 00 · info@muster.ch' } });
    const est = headMm(k33.projekt, p);
    const plan = deckblattPlan(k33, p);
    checks.push({ ok: knapp(est, real, 0.5) && plan.left >= 0, text: `K3-3 Kopf ${v} mit Fusszeile, Verfasser mit «•» (zweite Zeile bricht vor «FH» um): Kopf gerechnet ${est.toFixed(2)} mm (gemessen ${real} mm), Deckblatt mit ${plan.left.toFixed(1)} mm Luft geschätzt` });
  }

  // K3-2: gebogene Matten mit langem eigenem Typnamen – jede Zeile aus ihrem Inhalt statt fest 23.5 mm
  const lang = ['Sondermatte Q 335 verstärkt Randfeld', 'Sondermatte K 524 Durchstanzzone Stützen', 'SONDERMATTE Q 524 RANDVERSTÄRKUNG 2-LAGIG', 'Sondermatte Q 524 Randverstärkung 2-lagig', 'Bügelmatte Typ BM 8/150 Wandanschluss'];
  const gebogen = (i) => {
    const L = 4200 - i * 300;
    const B = 2000 - i * 100;
    const stab = i % 2 ? 'quer' : 'laengs';
    return sanitizeMatte({ ...createMatte({ stk: 2 + i }), katalog: 'frei', typ: lang[i % lang.length], formatL: 6000, formatB: 2400, kgFormat: 75.6, L, B, biegung: { stab, schenkel: biegeForm(i % 2 ? 'l' : 'u', stab === 'laengs' ? L : B) } });
  };
  const gemessen = [28.0, 32.36, 32.36, 32.36, 28.0];
  const rows = gemessen.map((_, i) => matRowMm(gebogen(i)));
  checks.push({ ok: rows.every((h, i) => knapp(h, gemessen[i], 0.3)) && matRowMm(createMatte()) === 22.5, text: `K3-2 Mattenzeile aus dem Inhalt: gebogene Zuschnitte mit langem Namen ${rows.map((h) => h.toFixed(2)).join(' / ')} mm (gemessen ${gemessen.join(' / ')} mm), Lagermatte 22.5 mm` });
  // Liste wie im Browser gemessen: n gebogene Sondermatten, aufgefüllt mit Lagermatten
  const liste = (nLang, total = 10, k283 = 0) => {
    const m = exampleModel({ today: '24.12.2026' });
    const l = createListe({ art: 'matten', listeNr: 'M-001.1', planNr: 'B-102', bauteil: 'Bodenplatte, Matten', sorte: 'B500A', datum: '24.12.2026', gez: 'ab' });
    const add = (mm) => l.matten.push({ ...mm, id: `m${l.matten.length}`, pos: l.matten.length + 1 });
    for (let i = 0; i < nLang; i++) add(gebogen(i));
    for (let i = 0; i < k283; i++) add(sanitizeMatte({ stk: 2 + i, art: 'lager', katalog: 'K283', L: 1800 + i * 500, B: 900 + i * 300 }));
    const kat = ['K188', 'K196', 'K283', 'K335', 'Q188', 'Q257', 'K131', 'Q335', 'K257', 'Q131'];
    for (let i = 0; l.matten.length < total; i++) add({ ...withKatalog(createMatte(), kat[i % kat.length]), stk: 3 + i });
    return { ...m, projekt: { ...m.projekt, listen: [l] } };
  };
  // Zeilen je Seite aus dem HTML; jede Mattenseite: Kopfstreifen + Tabellenkopf + Zeilen ≤ Seite (ohne/mit Fusszeile)
  const matSeiten = (m, html) => {
    const counts = sections(html).slice(1).map((sec) => count(sec, /<td class="c strong">\d+/g)).filter((n) => n);
    let i = 0;
    return counts.map((n) => { const items = m.projekt.listen[0].matten.slice(i, i + n); i += n; return { n, mm: stripMm(m.projekt.listen[0]) + teileMm.MAT.kopf + items.reduce((sum, x) => sum + matRowMm(x), 0) }; });
  };
  const fnv3 = (text) => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
  const alt3 = liste(3);
  const h3 = renderPrint(alt3, {});
  // Gesamtprüfung 26.12.2026 (M-3): «Q188»/«Q257» sind keine Katalogtypen → eigene «K 188» neben der Katalog-K 188; der
  // Zusammenzug unterscheidet sie seither mit «eigener Typ» (vorher zwei gleich lautende Zeilen). Sonst byteweise wie 83b16b9.
  checks.push({ ok: fnv3(h3) === 'c19dc5ab' && h3.length === 21004 && sections(h3).length === 3 && h3 === renderPrint(alt3, { kopf: createKopf() }) && h3.includes('K 188 (5.00 × 2.00 m, eigener Typ)'), text: `K3-2 altes Profil, 10 Matten auf einer Seite, davon 3 gebogen mit langem Namen: Druck byteweise wie 83b16b9 (dort 2.4 mm frei gemessen), nur «eigener Typ» neu` });
  for (const [n, ueber] of [[4, 7.45], [5, 12.96]]) {
    const m = liste(n);
    const html = renderPrint(m, {});
    const seiten = matSeiten(m, html);
    checks.push({ ok: seiten.length === 2 && seiten.every((sp) => sp.mm <= 276) && seiten.reduce((sum, sp) => sum + sp.n, 0) === 10 && html === renderPrint(m, { kopf: createKopf() }), text: `K3-2 altes Profil, 10 Matten, davon ${n} gebogen mit langem Namen: lief in 83b16b9 ${ueber} mm über (gemessen) – jetzt ${seiten.map((sp) => sp.n).join(' + ')} Matten, jede Seite ≤ 276 mm gerechnet (${seiten.map((sp) => sp.mm.toFixed(1)).join(' / ')})` });
  }
  const kopfAF = sanitizeProfile({ kopf: { variante: 'A', fusszeile: true, firma: 'Muster Ingenieure AG', kontakt: 'Tel. 044 000 00 00 · info@muster.ch' } });
  const mb = liste(3);
  const sb = matSeiten(mb, renderPrint(mb, kopfAF));
  checks.push({ ok: sb.length === 2 && sb[0].n === 9 && sb.every((sp) => sp.mm <= 276 - 6.5), text: `K3-2 Kopf A mit Fusszeile, 10 Matten, davon 3 gebogen mit langem Namen: ${sb.map((sp) => sp.n).join(' + ')} Matten je Seite (mit 10 wären es gemessen 2.29 mm zu viel), jede Seite ≤ ${276 - 6.5} mm gerechnet` });
  // Matten aufs Deckblatt nur, wenn ihre wirklichen Zeilenhöhen Platz haben (gemessen 28.0 + 32.36 mm, Kopf 9.91, Überschrift 10.44)
  for (const [name, p, zeilen] of [['Kopf B, Logo 600 × 200 px', sanitizeProfile({ logo: pngUrl(600, 200), kopf: { variante: 'B' } }), 18], ['Kopf A mit Fusszeile', kopfAF, 22]]) {
    const m = liste(2, 2);
    m.projekt.listen[0].bemerkung = Array.from({ length: zeilen }, (_, i) => `Hinweis ${i + 1}`).join('\n');
    const html = renderPrint(m, p);
    const plan = deckblattPlan(m, p);
    const auf = sections(html)[0].includes('<td class="c strong">');
    const leer = liste(2, 2);
    const aufLeer = sections(renderPrint(leer, p))[0].includes('<td class="c strong">');
    checks.push({ ok: !auf && plan.left < 10.44 + 9.91 + 28.0 + 32.36 && aufLeer && deckblattPlan(leer, p).left >= 9.26 + 9.91 + 28.0 + 32.36, text: `K3-2 ${name}, 2 gebogene Matten mit langem Namen, ${zeilen} Zeilen Bemerkung: Matten auf Seite 2 (Deckblatt ${plan.left.toFixed(1)} mm frei geschätzt, die Matten brauchen gemessen 80.7 mm); ohne Bemerkung auf dem Deckblatt` });
  }
  // Schneideskizze unter der Mattentabelle (Fusszeile): Bildzeilen aus Bild, Bildtext und Abstand
  const mc = liste(2, 6, 2);
  const lc = teileMm.matLayout(mc, kopfAF, summarizeMatten(mc.projekt.listen[0]), sanitizeKopf(kopfAF.kopf), true);
  const cutMm = lc.cutShared ? 6 + teileMm.cutTeilMm(lc.cutShared, 0) : 0;
  const last = lc.pages[lc.pages.length - 1] || [];
  const seite = stripMm(mc.projekt.listen[0]) + teileMm.MAT.kopf + last.reduce((sum, x) => sum + matRowMm(x), 0) + cutMm;
  checks.push({ ok: lc.cutShared && knapp(cutMm, 76.38, 0.5) && seite <= 276 - 6.5, text: `K3-2 Schneideskizze unter der Mattentabelle mit Fusszeile: gerechnet ${cutMm.toFixed(2)} mm (gemessen 76.38 mm), Seite ${seite.toFixed(1)} von ${276 - 6.5} mm` });
  return { title: 'Kopf im Druck: Änderungsprüfung 3 (Höhen aus schmalster Breite und Inhalt)', checks };
}

// ---------- Änderungsprüfung 4: keine Überschätzung (Revisionen, lange Nr.), Zusammenzug auf Folgeseite, defektes Logo ----------
function pruefung4Group() {
  const checks = [];
  const PT = 10 * 25.4 / 72;
  // K4-1a: Datum «14. Dez. 2026» und Kürzel «R. Brunner» stehen im Druck auf einer Zeile (Spalten gemessen 18.74 / 14.74 mm)
  const revListe = (datum) => {
    const m = exampleModel({ today: '24.12.2026' });
    const p = m.projekt;
    const l = p.listen[0];
    l.revisionen = [];
    for (let i = 0; i < 6; i++) l.revisionen.push(createRevision(l, { id: `r${i}`, index: 'abcdef'[i], datum, text: 'Aussparungen Haustechnik', gez: 'pw' }));
    l.rev = 'f';
    p.verfasser = 'Muster Ingenieure AG';
    p.unternehmer = 'Bau AG Beispiel\nWerkhof Nord';
    l.zubehoer = [];
    l.bemerkung = Array.from({ length: 6 }, (_, i) => `Zeile ${i + 1}`).join('\n');
    return m;
  };
  const m1 = revListe('14. Dez. 2026');
  const h1 = renderPrint(m1, {});
  const p1 = planCover(m1, {});
  checks.push({ ok: sections(h1).length === 3 && !p1.knapp && p1.cover.note.length === 6 && JSON.stringify(p1) === JSON.stringify(planCover(revListe('14.12.2026'), {})) && h1 === renderPrint(m1, { kopf: createKopf() }), text: `K4-1a Beispielliste, altes Profil, 6 Revisionen «14. Dez. 2026», 6 Zeilen Bemerkung: ${sections(h1).length} Seiten wie 83b16b9 (Aufteilung wie bisher, Bemerkung auf dem Deckblatt; bisher 4 Seiten)` });
  const r0 = { ...teileMm.revRows(m1.projekt.listen[0], 1)[0], acc: 0, changed: [], added: [], removed: [] }; // ohne Zusammenfassung: eine Zeile Text
  const eine = teileMm.revZeileMm({ ...r0, datum: '14.12.2026', gez: 'pw' });
  const monate = ['Jan.', 'Feb.', 'Mär.', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
  checks.push({ ok: monate.every((mo) => teileMm.revZeileMm({ ...r0, datum: `28. ${mo} 2026`, gez: 'R. Brunner' }) === eine) && teileMm.revZeileMm({ ...r0, gez: 'T. Aeschlimann' }) > eine, text: 'K4-1a Revision: Datum «28. Mon. 2026» (jeder Monat abgekürzt) und Kürzel «R. Brunner» einzeilig wie im Druck; «T. Aeschlimann» bricht um' });

  // K4-1c: Kopfstreifen mit langer Nr. – das Raster gibt dem Feld mit dem längeren untrennbaren Stück mehr Platz
  const lang = { art: 'matten', sorte: 'B500B', planNr: '2711_B03_Bodenplatte_Trakt-Nord_Rev-c_2027-01', listeNr: 'Einstellhalle-Abschnitt-3-Bodenplatte-unten' };
  const sLang = stripMm(lang);
  checks.push({ ok: stripMm({ art: 'matten', sorte: 'B500B', planNr: '2711-B03', listeNr: 'M-101' }) === 14 && Math.abs(sLang - (14 + teileMm.K.stripZeile)) < 1e-9, text: `K4-1c Kopfstreifen, Plan-Nr. mit 45 Zeichen neben «Einstellhalle-Abschnitt-3-Bodenplatte-unten»: ${sLang.toFixed(2)} mm, zwei Zeilen (gemessen 19.0 mm; bisher 30.0 gerechnet)` });

  // K4-1d: nach «.» oder «,» vor einer Ziffer trennt der Browser nicht (UAX #14 LB25 IS × NU)
  // SVG-Logo mit Grösse in rem/Q: wie im Browser (10rem × 3rem = 160 × 48 px, in Chrome gemessen); in ex/ch hat es eine eigene
  // Grösse (nur von der Schrift abhängig): altes Profil Kopf A rechnet dann nur mit diesem Fall, nicht zusätzlich mit «ohne
  // eigene Grösse» (bisher bis 25 mm zu hoch)
  const rv = logoVerhaeltnis;
  const sRem = rv(svgUrl('width="10rem" height="3rem" viewBox="0 0 100 30"'));
  const sQ = rv(svgUrl('width="40Q" height="20Q"'));
  const sEx = rv(svgUrl('width="30ex" height="8ex" viewBox="0 0 30 8"'));
  const sVw = rv(svgUrl('width="30vw" height="8vw" viewBox="0 0 30 8"'));
  const pvLang = { ...exampleModel({ today: '24.12.2026' }).projekt, verfasser: 'Ingenieurbüro Beispiel AG Tragwerksplanung und Bauwerkserhaltung\nBahnhofstrasse 100, 8001 Zürich\nTel. 044 000 00 00 · info@beispiel-ingenieure.ch' };
  const hKopf = (logo) => headMm(pvLang, { logo, verfasser: '' }, sanitizeKopf(undefined), LOGO_HOEHE.standard, false, true);
  const hEx = hKopf(svgUrl('width="30ex" height="8ex" viewBox="0 0 30 8"'));
  const hVw = hKopf(svgUrl('width="30vw" height="8vw" viewBox="0 0 30 8"'));
  const hMm = hKopf(svgUrl('width="45mm" height="12mm"'));
  checks.push({ ok: sRem && sRem.w === 160 && sRem.h === 48 && sQ && Math.abs(sQ.w - 37.795) < 0.01 && sEx.eigeneGroesse === true && sEx.nurVerhaeltnis && sVw.groesseOffen && !sVw.eigeneGroesse && hEx <= hVw && Math.abs(hEx - hMm) < 0.02, text: `K4-1 Logo-SVG: rem/Q mit Grösse (160 × 48 px), ex/ch eigene Grösse; Kopf A alt mit 30ex-Logo ${hEx.toFixed(2)} mm = 45-mm-Logo ${hMm.toFixed(2)} (vw: ${hVw.toFixed(2)})` });
  // Mattentyp mit Umbruch im Zusammenzug: Zeilen à 9.5 pt + Linie 1 px (gemessen 2 Zeilen 8.98 mm, 3 Zeilen 13.34 mm)
  const zwei = teileMm.matSumRowMm('SONDERMATTE DURCHSTANZBEREICH S31 (5.00 × 2.15 m)');
  const drei = teileMm.matSumRowMm('SONDERMATTE DURCHSTANZBEREICH S31 FELD NORD-OST ACHSE 12 BIS 17 (5.00 × 2.15 m)');
  checks.push({ ok: zwei >= 8.98 && zwei < 8.99 && drei >= 13.337 && drei < 13.35 && teileMm.matSumRowMm('Listenmatten') === 5.4, text: `K4-1d Mattentyp im Zusammenzug: 2 Zeilen ${zwei.toFixed(3)} mm (gemessen 8.98, bisher 9.11), 3 Zeilen ${drei.toFixed(3)} mm (gemessen 13.34), einzeilig 5.4` });
  checks.push({ ok: textZeilen('UID CHE-100.200.300', 0.1, 9, false, 0, false) === 3 && textZeilen('Fr. 1.200,50', 0.1, 9, false, 0, false) === 2 && textZeilen('info@muster.ch', 0.1, 9, false, 0, false) === 1, text: 'K4-1d schmalste Spalte: «UID CHE-100.200.300» 3 Zeilen (bisher 5: nach jedem Punkt), «Fr. 1.200,50» 2, «info@muster.ch» 1' });

  // K4-1b: Schneideskizze knapp mit gemessenen Abständen (Überschrift 11.935, Typkopf 10.935 mm)
  checks.push({ ok: Math.abs(teileMm.cutTeilMm([{ kind: 'head' }, { kind: 'head' }], 0) - (11.94 + 2 * 10.94)) < 1e-9 && teileMm.ENG.strip === 0.53, text: 'K4-1b Schneideskizze (Prüfung, ob der alte Druck passt, und gewählter Kopf): Überschrift 11.94, Typkopf 10.94 mm, Kopfstreifen 0.53 mm unter stripMm – eine volle Seite von 83b16b9 (0.42 mm frei, vier Typen) gilt als passend (bisher 0.48 mm zu hoch)' });

  // K4-2: Mattenliste mit sehr vielen Typen – was vom Zusammenzug nicht aufs Deckblatt passt, steht auf der nächsten Seite
  const typen = (n) => {
    const m = exampleModel({ today: '24.12.2026' });
    const l = createListe({ art: 'matten', listeNr: 'M-101', planNr: '2711-B03', bauteil: 'Bodenplatte', sorte: 'B500A', beton: '' });
    for (let i = 0; i < n; i++) l.matten.push({ ...createMatte({ stk: 3 + i }), katalog: 'frei', typ: `Sondermatte S${i + 1}`, formatL: 6000, formatB: 2400, L: 6000, B: 2400, kgFormat: 60, id: `m${i}`, pos: i + 1, bemerkung: '' });
    return { ...m, projekt: { ...m.projekt, listen: [l] } };
  };
  const kopfC = sanitizeProfile({ logo: pngUrl(400, 400), kopf: { variante: 'C', logoHoehe: 35, firma: 'Beispiel Ingenieure AG', kontakt: 'T 061 000 00 00', fusszeile: true } });
  for (const [n, name, p] of [[31, 'altes Profil', {}], [34, 'altes Profil', {}], [40, 'altes Profil', {}], [31, 'Kopf C, Logo 35 mm, Fusszeile', kopfC], [34, 'Kopf C, Logo 35 mm, Fusszeile', kopfC], [40, 'Kopf C, Logo 35 mm, Fusszeile', kopfC]]) {
    const m = typen(n);
    const html = renderPrint(m, p);
    const plan = deckblattPlan(m, p);
    const zeilen = Array.from({ length: n }, (_, i) => count(html, new RegExp(`<tr><td>Sondermatte S${i + 1}</td>`, 'g')));
    const forts = count(html, /<h2>Zusammenfassung der Mattenliste \(Fortsetzung\)<\/h2>/g);
    const teilt = plan.sumCut !== null && plan.sumCut !== undefined;
    const bisher = name === 'altes Profil' && n < 34; // 83b16b9 passte bis 33 Typen
    const s1 = sections(html)[0];
    checks.push({ ok: zeilen.every((x) => x === 1) && count(html, /Total Lagermatten/g) === 1 && (bisher ? !plan.knapp && !forts && html === renderPrint(m, { kopf: createKopf() }) : plan.left >= 0 && teilt && forts >= 1 && s1.includes('Fortsetzung der Zusammenfassung: siehe Seite 2') && !s1.includes('Total Lagermatten')), text: `K4-2 ${n} Mattentypen, ${name}: ${bisher ? 'wie bisher ganz auf dem Deckblatt (83b16b9 passte)' : `${plan.sumCut} Typen auf dem Deckblatt, der Rest mit dem Total auf Seite 2 («Fortsetzung»), geschätzt ${plan.left.toFixed(1)} mm frei`}, jeder Typ genau einmal` });
  }
  {
    const m = typen(18);
    m.projekt.verfasser = Array.from({ length: 9 }, (_, i) => `Ingenieurgemeinschaft Beispiel Zeile ${i + 1}`).join('\n');
    m.projekt.unternehmer = Array.from({ length: 10 }, (_, i) => `Bauunternehmung Beispiel ${i + 1}`).join('\n');
    const html = renderPrint(m, kopfC);
    const plan = deckblattPlan(m, kopfC);
    checks.push({ ok: plan.left >= 0 && count(html, /<tr><td>Sondermatte S\d+<\/td>/g) === 18 && count(html, /Total Lagermatten/g) === 1, text: `K4-2 18 Mattentypen mit langem Kopf (Verfasser 9, Unternehmer 10 Zeilen), Kopf C: ${plan.sumCut ?? 18} Typen auf dem Deckblatt, nichts abgeschnitten` });
  }

  // K4-3: Logo mit lesbaren Massen bekommt beim gewählten Kopf einen festen Rahmen – auch wenn das Bild selbst defekt ist
  const kaputt = pngUrl(600, 200); // nur Signatur und IHDR: Masse lesbar, Bild nicht
  const m3 = exampleModel({ today: '24.12.2026' });
  for (const v of ['A', 'B', 'C']) {
    const p = sanitizeProfile({ logo: kaputt, kopf: { variante: v, logoHoehe: 20 } });
    const box = logoMass(p, v, 20);
    checks.push({ ok: box.fest && renderPrint(m3, p).includes(`;width:${box.w}mm;height:${box.h}mm;flex:none"`), text: `K4-3 Kopf ${v}, Logo 600 × 200 px (Datei defekt, Masse lesbar): fester Rahmen ${box.w} × ${box.h} mm im Inline-Stil – der Kopf bleibt gleich hoch, ob der Browser das Bild zeigt oder nicht` });
  }
  const alt3 = renderPrint(m3, { logo: kaputt });
  const unlesbar = sanitizeProfile({ logo: 'data:image/png;base64,iVBORw0KGgo=', kopf: { variante: 'B' } });
  checks.push({ ok: alt3.includes(`<img class="pp-logo" src="${kaputt}" alt="">`) && !logoMass(unlesbar, 'B', 18).fest && !/flex:none/.test(renderPrint(m3, unlesbar)), text: 'K4-3 altes Profil: Logo wie bisher ohne Inline-Stil; Masse unlesbar: kein fester Rahmen (gerechnet mit der vollen Box)' });

  // K4-4: Vorschau im Profil – Seitenzahl aus der Planung, ohne den Druck zu zeichnen, gleich wie im Druck
  const viele = exampleModel({ today: '24.12.2026' });
  const basis = viele.projekt.listen[0].positionen.slice();
  viele.projekt.listen[0].positionen = Array.from({ length: 120 }, (_, i) => ({ ...basis[i % basis.length], id: `p${i}`, pos: i + 1 }));
  const kopfCF = sanitizeProfile({ kopf: { variante: 'C', fusszeile: true, firma: 'Beispiel AG', kontakt: 'T 061 000 00 00' } });
  const faelle = [['Beispielliste', exampleModel({ today: '24.12.2026' }), {}], ['120 Positionen, Kopf C mit Fusszeile', viele, kopfCF], ['34 Mattentypen', typen(34), {}], ['34 Mattentypen, Kopf C', typen(34), kopfC], ['Matten mit Schneideskizze', matModel([{ ...withKatalog(createMatte(), 'K188'), stk: 6, L: 2500, B: 1200 }]), kopfCF]];
  const sp = faelle.map(([, m, p]) => [seitenPlan(m, p).pages, sections(renderPrint(m, p)).length]);
  const pv = kopfVorschau(viele, kopfCF);
  checks.push({ ok: sp.every(([a, b]) => a === b) && pv.includes(`Seite 1/${sp[1][1]}`), text: `K4-4 Seitenzahl ohne Druck-HTML (seitenPlan) gleich wie im Druck: ${faelle.map(([name], i) => `${name} ${sp[i][0]}`).join(', ')}; Vorschau zeigt «Seite 1/${sp[1][0]}»` });

  // K4-1: untere Textbreite mit der Schriftgrösse, wie Chrome sie setzt (auf 1/100 px abgerundet), statt 0.5 % Abschlag –
  // in Chrome gemessen: «nnnnnnnnnn» 8 pt 59.297 px = 15.689 mm (mit 10.667 px wären es 59.33 px), «Liftunterfahrt» 8.5 pt 16.83 mm
  const n10 = textMmMin('nnnnnnnnnn', 8);
  const lift = textMmMin('Liftunterfahrt', 8.5);
  checks.push({ ok: n10 <= 15.689 && n10 > 15.689 * 0.999 && lift <= 16.83 && lift > 16.83 * 0.999 && textMmMin('n', 12) === (1139 / 2048) * 16 * (25.4 / 96) * 0.9995, text: `K4-1 untere Textbreite: «nnnnnnnnnn» 8 pt ${n10.toFixed(3)} mm (gemessen 15.689), «Liftunterfahrt» 8.5 pt ${lift.toFixed(3)} mm (gemessen 16.830), höchstens 0.1 % darunter (bisher 0.5 %)` });
  // K4-6: Paare, die Arial breiter setzt als die Summe, und Zeichen ausserhalb der Tabellen nie schmaler als im Browser
  const zu = (a, b, fett = false) => (textMm(a + b, 10, fett) - textMm(a, 10, fett) - textMm(b, 10, fett) + 0.005) / PT * 2048;
  const e = (c, fett = false) => (textMm(c, 10, fett) - 0.005) / PT * 2048 + 1e-9;
  checks.push({ ok: Math.abs(zu('f', '’') - 37) < 1e-6 && Math.abs(zu('r', '’') - 76) < 1e-6 && Math.abs(zu('r', '’', true) - 76) < 1e-6 && Math.abs(zu('\u03a2', '⌀') - 439) < 1e-6 && Math.abs(zu('\u03a2', '∅', true) - 209) < 1e-6 && Math.abs(zu('f', 'f')) < 1e-6 && Math.abs(zu('A', 'V')) < 1e-6, text: 'K4-6 Zeichenpaare breiter als die Summe (in Chrome gemessen, alle Paare der Tabelle): «f’» +37, «r’» +76 Einheiten (2048 je em), ⌀/∅ neben U+03A2; Paare mit Unterschneidung (AV) ohne Abzug' });
  checks.push({ ok: e('Ѡ') >= 2740 && e('ഐ', true) >= 5046 && e('﷽') >= 12447 && e('漢') >= 2048 - 1e-6 && e('😀') >= 2812 && Math.abs(e('W') - 1933) < 1e-6, text: 'K4-6 Zeichen ausserhalb der Tabellen: so breit wie das breiteste ihres Blocks (kyrillisch Ѡ 1.34 em, Malayalam fett 2.46 em, ﷽ 6.1 em), Schriftzeichen 1 em, Emoji 1.4 em' });

  return { title: 'Kopf im Druck: Änderungsprüfung 4 (keine Überschätzung, Zusammenzug auf Folgeseite, defektes Logo, Vorschau)', checks };
}

// ---------- Änderungsprüfung 5 ----------
const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
async function appQuelle() {
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  }
  return (await fetch('js/app.js', { cache: 'no-store' })).text();
}

async function pruefung5Group() {
  const checks = [];
  // Mattenliste wie im Prüfbericht: je Matte ein eigener Typ, 3 Stück, 6000 × 2400, keine DK, Revision, Bemerkung
  const typen = (n) => {
    const m = exampleModel({ today: '24.12.2026' });
    const l = createListe({ art: 'matten', listeNr: 'M-101', planNr: '2711-B03', bauteil: 'Bodenplatte', sorte: 'B500A', beton: '' });
    for (let i = 0; i < n; i++) l.matten.push({ ...createMatte({ stk: 3 }), katalog: 'frei', typ: `Sondermatte S${i + 1}`, formatL: 6000, formatB: 2400, L: 6000, B: 2400, kgFormat: 60, id: `m${i}`, pos: i + 1, bemerkung: '' });
    return { ...m, projekt: { ...m.projekt, listen: [l] } };
  };
  const sumTabellen = (html) => [...html.matchAll(/<table class="pp-matsum[^"]*">([\s\S]*?)<\/table>/g)].map((x) => count(x[1], /<tr><td>Sondermatte S\d+<\/td>/g));
  const matPos = (html) => [...html.matchAll(/<tr><td class="c strong">(\d+)/g)].map((x) => Number(x[1]));
  const AF = sanitizeProfile({ kopf: { variante: 'A', logoHoehe: 18, firma: 'Beispiel Ingenieure AG', kontakt: 'T 061 000 00 00', fusszeile: true } });
  const quad = pngUrl(400, 400);
  const K3 = (v) => sanitizeProfile({ logo: quad, kopf: { variante: v, logoHoehe: 35, firma: 'Beispiel Ingenieure AG', kontakt: 'T 061 000 00 00\ninfo@beispiel.ch\nwww.beispiel.ch', fusszeile: false } });

  // K5-1: geteilt nur, wenn der Zusammenzug wirklich nicht aufs Deckblatt passt; Verweis nur, wenn es einen gibt
  {
    const m = typen(32);
    const html = renderPrint(m, AF);
    const plan = deckblattPlan(m, AF);
    checks.push({ ok: plan.sumCut === null && !plan.more.length && sections(html).length === 5 && seitenPlan(m, AF).pages === 5 && !/Fortsetzung/.test(html) && JSON.stringify(sumTabellen(html)) === '[32]', text: `K5-1 32 Mattentypen, Kopf A mit Fusszeile (Prüffall): Zusammenzug ganz auf dem Deckblatt, ${sections(html).length} Seiten wie 65c8eb4 (bisher 6: Folgeseite mit einer Zeile und dem Total)` });
  }
  // K5-1: die Fortsetzung steht mit den ersten Matten auf einer Seite (Überschrift «Matten» darunter)
  {
    const m = typen(34);
    const html = renderPrint(m, AF);
    const s2 = sections(html)[1];
    const pos = matPos(html);
    checks.push({ ok: s2.includes('Zusammenfassung der Mattenliste (Fortsetzung)') && s2.includes('<h2>Matten</h2>') && matPos(s2).length >= 1 && JSON.stringify(pos) === JSON.stringify(Array.from({ length: 34 }, (_, i) => i + 1)) && count(html, /Total Lagermatten/g) === 1 && seitenPlan(m, AF).pages === sections(html).length, text: `K5-1 34 Mattentypen, Kopf A mit Fusszeile: Seite 2 trägt die Fortsetzung (${sumTabellen(html).join(' + ')} Zeilen) und die Matten Pos. 1–${matPos(s2).length}, jede Matte genau einmal, ${sections(html).length} Seiten` });
  }
  // K5-1: keine Witwe – auf der letzten Seite des Zusammenzugs stehen mindestens 3 Zeilen mit dem Total
  {
    const faelle = [];
    let ok = true;
    for (const [name, p] of [['altes Profil', {}], ['Kopf A mit Fusszeile', AF], ['Kopf C, Logo 35', K3('C')]]) {
      for (const n of [34, 35, 60, 77, 78, 90, 120]) {
        const m = typen(n);
        const html = renderPrint(m, p);
        const t = sumTabellen(html);
        const zeilen = Array.from({ length: n }, (_, i) => count(html, new RegExp(`<tr><td>Sondermatte S${i + 1}</td>`, 'g')));
        if (!(zeilen.every((x) => x === 1) && count(html, /Total Lagermatten/g) === 1 && (t.length === 1 || t[t.length - 1] >= 3) && seitenPlan(m, p).pages === sections(html).length)) ok = false;
        if (n === 77 || n === 120) faelle.push(`${name} ${n}: ${t.join(' + ')}`);
      }
    }
    checks.push({ ok, text: `K5-1 Zusammenzug 34–120 Typen (altes Profil, Kopf A mit Fusszeile, Kopf C): jede Zeile einmal, Total einmal, auf der letzten Seite mindestens 3 Zeilen (${faelle.join('; ')}; bisher 77 Typen 34 + 42 + 1)` });
  }

  // K5-1: die Regel «mindestens 3 Zeilen» kostet nie eine Seite – läuft die Folgeseite sonst mit der Bemerkung über, stehen
  // dort 2, zuletzt 1 Zeile wie bisher (34 Typen, 40–62 Zeilen Bemerkung)
  {
    let ok = true;
    let weniger = 0;
    const faelle = [];
    for (const [name, p] of [['altes Profil', {}], ['Kopf A mit Fusszeile', AF]]) {
      let vorher = null;
      for (let k = 40; k <= 62; k += 1) {
        const m = typen(34);
        m.projekt.listen[0].bemerkung = Array.from({ length: k }, (_, i) => `Bemerkung Zeile ${i + 1}`).join('\n');
        const pl = deckblattPlan(m, p);
        const last = pl.more.filter((x) => x.sum).pop();
        const zeilen = last ? last.sum.bis - last.sum.von : 0;
        if (!last || zeilen < 1 || (vorher && pl.more.length < vorher.more)) ok = false;
        if (zeilen < 3) {
          weniger += 1;
          faelle.push(`${name} ${k} Zeilen: ${zeilen}`);
          if (!vorher || pl.more.length !== vorher.more) ok = false; // nur wenn sonst eine Seite mehr
        }
        vorher = { more: pl.more.length };
      }
    }
    checks.push({ ok: ok && weniger > 0, text: `K5-1 «mindestens 3 Zeilen» weicht nur, wenn sie eine Folgeseite kostete (${faelle.join('; ')})` });
  }

  // K5-3: wird ohnehin geteilt, bleiben Logo und Kopfband so gross wie gewählt
  {
    const res = [];
    let ok = true;
    for (const v of ['A', 'B', 'C']) {
      for (const n of [34, 60]) {
        const p = K3(v);
        const plan = deckblattPlan(typen(n), p);
        res.push(`${v} ${n}: Logo ${plan.logoMm}${plan.kompakt ? ' kompakt' : ''}, ${plan.sumCut} Zeilen`);
        if (!(plan.logoMm === 35 && !plan.kompakt && plan.sumCut !== null && plan.left >= 0)) ok = false;
      }
    }
    // reicht die Teilung allein nicht (sehr langer Kopf), werden Logo/Band nur so weit verkleinert wie nötig
    const lang = typen(40);
    lang.projekt.verfasser = Array.from({ length: 9 }, (_, i) => `Ingenieurgemeinschaft Beispiel Zeile ${i + 1}`).join('\n');
    lang.projekt.unternehmer = Array.from({ length: 10 }, (_, i) => `Bauunternehmung Beispiel ${i + 1}`).join('\n');
    const pl = deckblattPlan(lang, K3('C'));
    // kostet das volle Logo eine Folgeseite (120 Typen, Kopf A: Fortsetzung auf 3 statt 2 Seiten), bleibt es verkleinert
    const p120 = deckblattPlan(typen(120), K3('A'));
    const p115 = deckblattPlan(typen(115), K3('A'));
    checks.push({ ok: p120.logoMm < 35 && p120.more.length === 2 && seitenPlan(typen(120), K3('A')).pages === 15 && p115.logoMm === 35 && p115.more.length === 2, text: `K5-3 Kopf A, 120 Typen: Logo ${p120.logoMm} mm, Fortsetzung auf ${p120.more.length} Seiten (mit vollem Logo wären es 3 – eine Seite mehr); 115 Typen: Logo 35, ${p115.more.length} Folgeseiten` });
    checks.push({ ok: ok && pl.left >= 0 && pl.sumCut >= 1, text: `K5-3 Logo 35 mm, Firma und drei Kontaktzeilen, 34/60 Mattentypen: ${res.join('; ')} (bisher Logo 10–12 mm, Kopf C einzeilig); sehr langer Kopf, Kopf C: Logo ${pl.logoMm}${pl.kompakt ? ', einzeilig' : ''}, ${pl.sumCut} Zeilen auf dem Deckblatt` });
  }

  // K5-2: Zeichen aus der Ersatzschrift (Arial hat sie nicht) nach oben grosszügig, nach unten 0; Ø aus Arial wie bisher
  {
    const PT = 10 * 25.4 / 72;
    const e = (c, fett = false) => (textMm(c, 10, fett) - 0.005) / PT * 2048;
    const ersatz = [...'‐‑‣․‥‧‱‵‶‷‸※‿⁀⁁⁂⁃⇒⌀∅₀₁₂₃'];
    // in Chrome (Windows 11) gemessen, grösste Breite über 6.4–16 pt normal und fett, in em
    const chrome = { '∅': 0.75, '⌀': 0.6316, '⇒': 0.9474, '‱': 1.3328, '※': 1.0006, '‑': 0.3341, '₂': 0.3009 };
    const ok = ersatz.every((c) => textMmMin(c, 10) === 0 && textMmMin(c, 10, true) === 0 && e(c) >= 0.15 * 2048 && Math.abs(e(c) - e(c, true)) < 1e-6)
      && Object.entries(chrome).every(([c, em]) => e(c) >= (em + 0.15) * 2048 - 1)
      && Math.abs(e('Ø') - 1593) < 1e-6 && Math.abs(e('∅') - 2356) < 1e-6;
    checks.push({ ok, text: `K5-2 ${ersatz.length} Zeichen ohne Glyphe in Arial (∅ ⌀ ⇒ aus Cambria Math, die übrigen aus Times New Roman): obere Breite wie in der breitesten Schrift des Rechners + 0.15 em (∅ ${(e('∅') / 2048).toFixed(2)} em, gemessen bis 0.75), untere 0; Ø (U+00D8, Arial) unverändert ${Math.round(e('Ø'))} Einheiten` });
    // Bemerkungszeile mit ∅, die mit der bisherigen Breite (∅ 1286 Einheiten) knapp passte: 7cbfada 187.718 mm, eine Zeile;
    // in Chrome 188.156 mm breit, zwei Zeilen in 188 mm (gemessen) – jetzt auch zwei gerechnet
    const zeile = 'Achse C, Pos. 14, Zulagen ∅12 e=15, Zulagen ∅12 e=15, Steckeisen ∅14 L=1.20 m, Anschluss ∅12/20 beidseitig, Zulagen ∅12 e=15,';
    checks.push({ ok: textMm(zeile, 9) >= 188.156 && textZeilen(zeile, 188, 9, false, 0, false) === 2, text: `K5-2 Bemerkung mit 5 × ∅ in 188 mm, 9 pt: ${textZeilen(zeile, 188, 9, false, 0, false)} Zeilen gerechnet wie in Chrome (188.156 mm breit; 7cbfada rechnete 187.718 mm, eine Zeile)` });
  }

  // K5-4: kaputtes Logo aus dem gespeicherten oder geladenen Profil – geprüft, dann ohne Logo gedruckt, Hinweis im Dialog;
  // das Profil bleibt; ein Logo, das abgelehnt wird, ersetzt das bisherige nie
  {
    const app = await appQuelle();
    const ab = (von, bis) => { const i = app.indexOf(von); return i < 0 ? '' : app.slice(i, app.indexOf(bis, i + von.length)); };
    const druck = ab('async function printList()', '\n}\n');
    const vorschau = ab('function renderKopfVorschau(', '\n}\n');
    const laden = ab("if (result.kind === 'profile') {", 'return;\n    }');
    const wahl = ab("$('profLogo').addEventListener('change'", "$('profLogoRemove')");
    const zuweisung = wahl.indexOf('state.profile.logo = logo');
    const ablehnungen = ['Logo zu gross', 'Logo nicht lesbar: Die Datei', 'Logo nicht lesbar (PNG, JPG oder SVG)', 'Logo nicht lesbar: Das Bild'].map((t) => wahl.indexOf(t));
    checks.push({ ok: /await pruefeLogo\(\);\s+try \{\s+\$\('printArea'\)\.innerHTML = renderPrint\(outputModel\(\), druckProfil\(\)\)/.test(druck) && count(app, /renderPrint\(outputModel\(\), druckProfil\(\)\)/g) === 2 && !/renderPrint\([^)]*state\.profile\)/.test(app)
      && /seitenPlan\(view, prof\)/.test(vorschau) && /kopfVorschau\(view, prof, sp\)/.test(vorschau) && /logoDefekt\(\)\) notes\.push\('Das Logo im Profil lässt sich nicht anzeigen/.test(vorschau)
      && /await pruefeLogo\(\)/.test(laden) && /kvGet\('profil'\)\);\n\s+pruefeLogo\(\)\.then/.test(app) && !/pruefeLogo[\s\S]{0,400}saveProfile/.test(ab('function pruefeLogo', '\n}\n')),
      text: 'K5-4 Logo aus Speicher «profil» und .eisenprofil: beim Laden mit bildLesbar geprüft; Druck (Knopf und Strg+P) und Vorschau mit druckProfil() – ohne Logo, wenn es sich nicht zeigen lässt; Hinweis im Profil-Dialog; das Profil wird nicht überschrieben' });
    checks.push({ ok: zuweisung > 0 && ablehnungen.every((i) => i > 0 && i < zuweisung) && (wahl.match(/state\.profile\.logo = /g) || []).length === 1, text: 'Logo wählen: zu gross, Datei nicht lesbar, kein PNG/JPG/SVG oder Bild nicht anzeigbar – jede Ablehnung kehrt zurück, bevor das Logo ersetzt wird (bisher ging bei falschem Format das bisherige Logo verloren)' });
    // Druckseite: ohne Logo (druckProfil bei kaputtem Logo) kein Rahmen, Kopf wie ohne Logo
    const m = exampleModel({ today: '24.12.2026' });
    const p = sanitizeProfile({ logo: pngUrl(100, 50), kopf: { variante: 'B', logoHoehe: 35 } });
    const ohne = renderPrint(m, { ...p, logo: '' });
    checks.push({ ok: !ohne.includes('pp-logo') && !/flex:none/.test(ohne) && ohne === renderPrint(m, sanitizeProfile({ kopf: { variante: 'B', logoHoehe: 35 } })), text: 'K5-4 Druck mit kaputtem Logo: kein leerer Rahmen, Kopf genau wie ohne Logo' });
  }

  // K5-5: SVG-Masse wie im Browser – Namen genau so geschrieben, kein Leerraum vor der Einheit, DOCTYPE übersprungen
  {
    const roh = (text) => `data:image/svg+xml;base64,${b64(text)}`;
    const NS = 'xmlns="http://www.w3.org/2000/svg"';
    const gross = logoVerhaeltnis(roh(`<svg ${NS} WIDTH="300" HEIGHT="60" viewBox="0 0 300 60"><rect/></svg>`));
    const grossOhne = logoVerhaeltnis(roh(`<svg ${NS} WIDTH="300" HEIGHT="60"><rect/></svg>`));
    const leer = logoVerhaeltnis(roh(`<svg ${NS} width="300 px" height="60 px" viewBox="0 0 300 60"><rect/></svg>`));
    const doc = logoVerhaeltnis(roh(`<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY e '<svg width="1" height="0.2">'>]><svg ${NS} width="45mm" height="9mm"><rect/></svg>`));
    const einheit = logoVerhaeltnis(roh(`<svg ${NS} width="300px" height="60PX"><rect/></svg>`));
    checks.push({ ok: gross && gross.nurVerhaeltnis && gross.w === undefined && Math.abs(gross.r - 0.2) < 1e-9 && grossOhne === null && leer && leer.nurVerhaeltnis && leer.w === undefined && doc && Math.abs(doc.w - 45 * 96 / 25.4) < 1e-6 && Math.abs(doc.h - 9 * 96 / 25.4) < 1e-6 && einheit && einheit.w === 300 && einheit.h === 60,
      text: `K5-5 SVG: WIDTH/HEIGHT gross geschrieben und «300 px» gelten wie im Browser nicht (nur das Verhältnis aus viewBox, ohne viewBox keine Grösse – bisher 1 × 0.2 mm), <svg in einer ENTITY des DOCTYPE übersprungen (45 × 9 mm), «60PX» gilt` });
  }

  // K5-6: Trennstellen nach " # & * = > ~ vor ( < [ {; kleinstes Stück mit der Unterschneidung zum Leerzeichen
  {
    const a = textZeilen('Pos.12*(Tel.', 8.97, 6.4, false, 0, false);
    const b = textZeilen('L=(2.50)', 9, 9, false, 0, false);
    const rp = stueckMin('R+P AG', 9);
    const wy = stueckMin('WY der', 6.4);
    checks.push({ ok: a === 2 && b === 2 && textZeilen('L=2.50', 9, 9, false, 0, false) === 1, text: `K5-6a «Pos.12*(Tel.» 6.4 pt in 8.97 mm: ${a} Zeilen, «L=(2.50)» 9 pt in 9 mm: ${b} (Chrome trennt vor der Klammer; bisher 1)` });
    checks.push({ ok: rp <= 6.209 && rp > 6.19 && wy <= 3.597 && wy > 3.58, text: `K5-6b kleinstes Stück mit Unterschneidung zum Leerzeichen: «R+P AG» 9 pt ${rp.toFixed(3)} mm (Chrome 6.209, bisher 6.262), «WY der» 6.4 pt ${wy.toFixed(3)} (Chrome 3.597, bisher 3.634)` });
  }

  return { title: 'Kopf im Druck: Änderungsprüfung 5 (Fortsetzung nur wenn nötig, Logo voll bei Teilung, Ersatzschrift, kaputtes Logo, SVG, Trennstellen)', checks };
}
