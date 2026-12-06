// Tests Status je Liste (In Arbeit / Abgegeben) und Liefertermin: termin.js, Modell, Fingerabdruck, Zusammenführen,
// Index und Übersicht
import { parseTermin, terminBezug, terminText, terminBald, terminVorbei, terminLang, datumKurz, datumCh, heuteIso } from './termin.js';
import { createModel, createListe, createPosition, sanitizeModel, sanitizeListe, validIsoDate, MAX_LISTEN } from './model.js';
import { contentStamp, changedSinceIssue } from './revision.js';
import { mergeProject } from './merge.js';
import { indexEntry, makeRecord, INDEX_VERSION, setAnsicht, setAnsichtMany, getAnsicht } from './library.js';
import { buildRows, listStats, chipCounts, filterRows, sortRows, archiveSuggestions, ARCHIVE_AFTER_DAYS } from './overview.js';
import { serializeModel, parseFile } from './files.js';
import { encodeShare, decodeShare } from './share.js';

const at = (y, mo, d, h = 0) => new Date(y, mo - 1, d, h, 0, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;

export async function testGroups() {
  const groups = [];

  // ---------- Liefertermin erkennen ----------
  const c = [];
  const now = at(2026, 12, 5, 10); // Samstag
  const day = (s, n = now) => { const t = parseTermin(s, n); return t ? `${new Date(t.von).getDate()}.${new Date(t.von).getMonth() + 1}.${new Date(t.von).getFullYear()}` : null; };
  c.push({ ok: day('12.12.2026') === '12.12.2026' && day('12.12.26') === '12.12.2026' && day('2026-12-12') === '12.12.2026' && day('12.12.') === '12.12.2026', text: 'Termin: «12.12.2026», «12.12.26», «2026-12-12» und «12.12.»' });
  c.push({ ok: day('20.12.', at(2027, 1, 10)) === '20.12.2026' && day('15.1.', at(2026, 11, 20)) === '15.1.2027', text: 'Termin ohne Jahr: das nächstliegende («20.12.» im Januar ist der vergangene Dezember, «15.1.» im November der kommende Januar)' });
  const kw50 = parseTermin('KW 50', now);
  const kw1 = parseTermin('kw1', now);
  c.push({ ok: kw50.kind === 'kw' && kw50.von === at(2026, 12, 7) && kw50.bis === at(2026, 12, 11) && kw1.von === at(2027, 1, 4) && day('KW 50/2027') === '13.12.2027', text: 'Termin: «KW 50» = Montag bis Freitag der ISO-Woche; «KW 1» im Dezember = nächstes Jahr; «KW 50/2027»' });
  c.push({ ok: day('KW 53') === '28.12.2026' && parseTermin('KW 53/2027', now) === null && parseTermin('KW 54', now) === null, text: 'Termin: KW 53 nur in Jahren mit 53 Wochen (2026 ja, 2027 nein)' });
  c.push({ ok: day('ab 14.12. vormittags') === '14.12.2026' && day('Mo 7.12. / Di 8.12.') === '7.12.2026', text: 'Termin: das erste Datum im Text zählt' });
  c.push({ ok: ['nach Abruf', 'auf Abruf', '', '32.13.', '3.5 t', '14.12', '29.2.2027'].every((s) => parseTermin(s, now) === null), text: 'Termin: «nach Abruf», Unsinn, Dezimalzahlen und ungültige Tage ergeben kein Datum' });
  const tx = (s) => terminText(parseTermin(s, now), now);
  c.push({ ok: tx('5.12.') === 'heute' && tx('6.12.') === 'morgen' && tx('8.12.') === 'in 3 Tagen' && tx('14.12.') === '14.12.' && tx('1.12.') === 'überfällig seit 1.12.' && tx('KW 50') === 'KW 50' && tx('KW 49') === 'überfällig (KW 49)' && tx('10.1.2027') === '10.1.2027', text: 'Termin kurz: heute, morgen, in 3 Tagen, Datum, überfällig' });
  c.push({ ok: terminBald(parseTermin('12.12.', now), now) && !terminBald(parseTermin('13.12.', now), now) && terminBald(parseTermin('1.12.', now), now) && terminVorbei(parseTermin('4.12.', now), now) && !terminVorbei(parseTermin('5.12.', now), now) && !terminBald(null, now), text: '«Termin bald»: in den nächsten 7 Tagen oder schon vorbei' });
  c.push({ ok: terminLang(kw50) === 'KW 50: Mo 7.12. – Fr 11.12.2026' && terminLang(parseTermin('14.12.', now)) === 'Mo 14.12.2026', text: 'Termin lang für den Listenkopf' });
  c.push({ ok: datumKurz('2026-12-03', now) === '3.12.' && datumKurz('2025-12-03', now) === '3.12.2025' && datumKurz('kaputt', now) === '' && datumCh('2026-12-03') === '03.12.2026' && heuteIso(now) === '2026-12-05', text: 'Abgabedatum: kurz, wie das Listendatum, heute als JJJJ-MM-TT' });
  // Prüfrunde 4: Uhrzeit und Satzpunkt, zweite Woche, Bereiche, Bezug statt heute
  c.push({ ok: ['12.12. 14 Uhr', '12.12. 08:00', '12.12.08:00', '14.12. 16h', '12.12.14 Uhr'].every((s) => parseTermin(s, now).jahr === 2026) && day('bis 20.8.2027.') === '20.8.2027' && day('am 15.1.2028.') === '15.1.2028' && day('20.8.27.') === '20.8.2027' && day('12.12. 2027') === '12.12.2027', text: 'Termin: Uhrzeit hinter dem Datum ist kein Jahr; ein Satzpunkt nach dem Jahr schadet nicht' });
  const k5051 = parseTermin('KW 50/51', now);
  c.push({ ok: k5051.jahr === 2026 && k5051.von === at(2026, 12, 7) && k5051.bis === at(2026, 12, 18) && k5051.kw2 === 51 && parseTermin('KW 50-51', now).jahr === 2026 && parseTermin('KW 50/27', now).jahr === 2027 && parseTermin('KW 50/26', now).jahr === 2026 && terminText(k5051, now) === 'KW 50–51', text: 'Termin: «KW 50/51» sind zwei Wochen (nicht 2051); «KW 50/27» ist ein Jahr' });
  const r1418 = parseTermin('14.–18.12.', now);
  const r1418b = parseTermin('14.12.–18.12.', now);
  c.push({ ok: r1418.von === at(2026, 12, 14) && r1418.bis === at(2026, 12, 18) && r1418b.von === at(2026, 12, 14) && r1418b.bis === at(2026, 12, 18) && !terminVorbei(r1418b, at(2026, 12, 16)) && terminText(r1418b, at(2026, 12, 16)) === 'läuft bis 18.12.' && terminText(r1418b, at(2026, 12, 19)) === 'überfällig seit 18.12.', text: 'Termin: Bereiche «14.–18.12.» und «14.12.–18.12.» – überfällig erst nach dem letzten Tag' });
  const juni = terminBezug('10.06.2026');
  c.push({ ok: juni === at(2026, 6, 10) && terminBezug('5.12.26') === at(2026, 12, 5) && terminBezug('2026-12-05') === at(2026, 12, 5) && terminBezug('') === null && day('15.6.', at(2026, 12, 15)) === '15.6.2027' && (() => { const t = parseTermin('15.6.', at(2026, 12, 15), juni); return t.jahr === 2026 && terminVorbei(t, at(2026, 12, 15)); })() && parseTermin('KW 25', now, terminBezug('05.12.2026')).jahr === 2027, text: 'Termin ohne Jahr mit Listendatum als Bezug: die Deutung bleibt, wie sie beim Eintragen war' });
  // Prüfrunde 5: erster bis letzter Tag («14.12.2026–18.12.2026»), bei KW mit den Wochen («KW 50–51/2026»)
  const fmt = (t) => `${new Date(t).getDate()}.${new Date(t).getMonth() + 1}.${new Date(t).getFullYear()}`;
  const span = (s, n = now, datum = '') => {
    const t = parseTermin(s, n, terminBezug(datum));
    if (!t) return null;
    return t.kind === 'kw' ? `KW ${t.kw}${t.kw2 ? `–${t.kw2}` : ''}/${t.jahr}: ${fmt(t.von)}–${fmt(t.bis)}` : `${fmt(t.von)}–${fmt(t.bis)}`;
  };
  const allSpans = (cases) => cases.every(([s, want, n, datum]) => span(s, n, datum) === want);
  c.push({
    ok: allSpans([
      ['KW 22/26', 'KW 22/2026: 25.5.2026–29.5.2026', at(2026, 6, 8), '04.05.2026'],
      ['KW 24/26', 'KW 24/2026: 8.6.2026–12.6.2026', at(2026, 6, 22), '20.04.2026'],
      ['KW 23/27', 'KW 23/2027: 7.6.2027–11.6.2027', at(2027, 6, 21), '03.05.2027'],
      ['KW 25/26', 'KW 25–26/2026: 15.6.2026–26.6.2026', at(2026, 6, 22), '01.06.2026'],
      ['KW 22-26', 'KW 22–26/2026: 25.5.2026–26.6.2026', at(2026, 6, 8), '04.05.2026'],
      ['KW 50/26', 'KW 50/2026: 7.12.2026–11.12.2026'],
      ['KW 2/27', 'KW 2/2027: 11.1.2027–15.1.2027'],
      ['KW 52/53', 'KW 52–53/2026: 21.12.2026–1.1.2027'],
      ['KW 53/27', null],
    ]) && terminText(parseTermin('KW 22/26', at(2026, 6, 8), terminBezug('04.05.2026')), at(2026, 6, 8)) === 'überfällig (KW 22)',
    text: 'Termin: «KW 22/26» ist Woche 22 im Jahr 2026; nur die direkt folgende Woche («KW 25/26») und «KW 22-26» sind ein Bereich',
  });
  c.push({
    ok: allSpans([
      ['11.1.–15.1.2027', '11.1.2027–15.1.2027', now, '01.03.2026'],
      ['13.12.–17.12.2027', '13.12.2027–17.12.2027', now, '05.12.2026'],
      ['30.12.–2.1.2027', '30.12.2026–2.1.2027'],
      ['30.–2.1.', '30.12.2026–2.1.2027', now, '05.12.2026'],
      ['28.-3.1.', '28.12.2026–3.1.2027', at(2026, 12, 20), '18.12.2026'],
      ['1.-3.1.', '1.1.2027–3.1.2027'],
      ['31.12.–2.1.', '31.12.2026–2.1.2027'],
      ['14.12.–18.12.26', '14.12.2026–18.12.2026'],
      ['11.–15.1.2027', '11.1.2027–15.1.2027', now, '01.03.2026'],
    ]),
    text: 'Termin: Jahr nur am Ende gilt für den ganzen Bereich («11.1.–15.1.2027»); «30.–2.1.» beginnt im Vormonat',
  });
  c.push({
    ok: allSpans([
      ['14.12. bis 18.12.', '14.12.2026–18.12.2026'],
      ['14.12./15.12.', '14.12.2026–15.12.2026'],
      ['14.12. und 15.12.', '14.12.2026–15.12.2026'],
      ['14. bis 18.12.', '14.12.2026–18.12.2026'],
      ['14./15.12.', '14.12.2026–15.12.2026'],
      ['14. und 15.12.', '14.12.2026–15.12.2026'],
      ['14.+15.12.', '14.12.2026–15.12.2026'],
      ['KW 50 bis 51', 'KW 50–51/2026: 7.12.2026–18.12.2026'],
      ['KW 50+51', 'KW 50–51/2026: 7.12.2026–18.12.2026'],
      ['KW 50 und 51', 'KW 50–51/2026: 7.12.2026–18.12.2026'],
      ['KW 3/4', 'KW 3–4/2027: 18.1.2027–29.1.2027', at(2027, 1, 26), '11.01.2027'],
      ['KW 8/9', 'KW 8–9/2027: 22.2.2027–5.3.2027'],
      ['KW 1/2', 'KW 1–2/2027: 4.1.2027–15.1.2027'],
      ['KW 52/1', 'KW 52–1/2026: 21.12.2026–8.1.2027'],
      ['KW 3/04', 'KW 3–4/2027: 18.1.2027–29.1.2027'],
    ]) && day('Mo 7.12. / Di 8.12.') === '7.12.2026' && terminText(parseTermin('KW 3/4', at(2027, 1, 26)), at(2027, 1, 26)) === 'diese Woche (KW 3–4)',
    text: 'Termin: Bereiche auch mit «bis», «und», «/» und «+»; zweite Woche einstellig («KW 3/4») und über den Jahreswechsel («KW 52/1»)',
  });
  c.push({
    ok: allSpans([
      ['Etappe 2. 14.12.', '14.12.2026–14.12.2026'],
      ['Etappe 2. 3.5.', '3.5.2027–3.5.2027'],
      ['Achse 1.-4. 14.12.', '14.12.2026–14.12.2026'],
      ['ø 10. 14.12.', '14.12.2026–14.12.2026'],
      ['14.12. 0700', '14.12.2026–14.12.2026'],
      ['14.12. 1400', '14.12.2026–14.12.2026'],
      ['14.12. 2030', '14.12.2026–14.12.2026'],
      ['12.12. 2027', '12.12.2027–12.12.2027'],
      ['14.12. 10 Uhr', '14.12.2026–14.12.2026'],
      ['Etappe 2, 14.12.', '14.12.2026–14.12.2026'],
      ['18.12', null],
    ]),
    text: 'Termin: ein ungültiger Treffer verdeckt das Datum dahinter nicht; vierstellige Uhrzeit («14.12. 0700», «14.12. 2030») ist kein Jahr',
  });
  c.push({
    ok: allSpans([
      ['KW 53', null, at(2027, 3, 1), '01.03.2027'],
      ['KW 53', null, at(2027, 7, 1)],
      ['KW 53', 'KW 53/2026: 28.12.2026–1.1.2027', now, '05.12.2026'],
      ['KW 53', 'KW 53/2026: 28.12.2026–1.1.2027', at(2027, 1, 10)],
    ]),
    text: 'Termin: «KW 53» in einem Jahr ohne Woche 53 ergibt kein Datum (nicht die KW 53 des Vorjahrs)',
  });
  groups.push({ title: 'Liefertermin erkennen', checks: c });

  // ---------- Modell und Fingerabdruck ----------
  const m = [];
  const l0 = createListe();
  m.push({ ok: l0.status === '' && l0.abgegebenAm === '' && l0.abgabeStand === '', text: 'Neue Liste ist in Arbeit' });
  const okList = sanitizeListe({ status: 'abgegeben', abgegebenAm: '2026-12-03', abgabeStand: 'abc123' });
  const bad = sanitizeListe({ status: 'bestellt', abgegebenAm: '2026-12-03', abgabeStand: 'abc' });
  const badDate = sanitizeListe({ status: 'abgegeben', abgegebenAm: 'gestern', abgabeStand: 'ABC!' });
  m.push({ ok: okList.status === 'abgegeben' && okList.abgegebenAm === '2026-12-03' && okList.abgabeStand === 'abc123' && bad.status === '' && bad.abgegebenAm === '' && bad.abgabeStand === '' && badDate.abgegebenAm === '' && badDate.abgabeStand === '', text: 'Bereinigen: nur «abgegeben» gilt, Datum JJJJ-MM-TT, sonst leer' });
  const model = createModel();
  const L = model.projekt.listen[0];
  L.positionen.push(createPosition({ pos: 1, stk: 4 }), createPosition({ pos: 2, stk: 6 }));
  const stamp = contentStamp(L);
  const swapped = { ...L, positionen: [L.positionen[1], L.positionen[0]] };
  const changed = { ...L, positionen: [{ ...L.positionen[0], stk: 5 }, L.positionen[1]] };
  const headOnly = { ...L, bemerkung: 'nur Kopf', liefertermin: 'KW 50' };
  m.push({ ok: contentStamp(swapped) === stamp && contentStamp(changed) !== stamp && contentStamp(headOnly) === stamp && /^[0-9a-z]{2,16}$/.test(stamp), text: 'Fingerabdruck: gleich bei Umsortieren und Kopf-Änderungen, anders bei geänderter Stückzahl' });
  Object.assign(L, { status: 'abgegeben', abgegebenAm: '2026-12-03', abgabeStand: stamp });
  m.push({ ok: !changedSinceIssue(L) && changedSinceIssue({ ...changed, status: 'abgegeben', abgabeStand: stamp }) && !changedSinceIssue({ ...changed, status: '', abgabeStand: '' }), text: '«Seit der Abgabe geändert» nur bei abgegebenen Listen mit anderem Inhalt' });
  const clean = sanitizeModel(model);
  const file = parseFile(serializeModel(clean), 'x.eisenliste').model.projekt.listen[0];
  const shared = (await decodeShare(await encodeShare(clean))).model.projekt.listen[0];
  m.push({ ok: file.status === 'abgegeben' && file.abgegebenAm === '2026-12-03' && file.abgabeStand === stamp && shared.status === 'abgegeben' && shared.abgabeStand === stamp, text: 'Status übersteht Datei und Link' });
  const sorte = { ...L, sorte: 'B500B' };
  m.push({ ok: contentStamp(sorte) === contentStamp({ ...L, sorte: '' }) && contentStamp({ ...L, sorte: 'B450C' }) !== contentStamp(sorte), text: 'Fingerabdruck: eine andere Stahlsorte als B500B zählt (ältere Abgaben bleiben gültig)' });
  const fresh = createListe({ listeNr: '1', status: 'abgegeben' });
  m.push({ ok: JSON.stringify(fresh) === JSON.stringify(sanitizeListe(fresh)) && ((cm) => JSON.stringify(cm) === JSON.stringify(sanitizeModel(cm)))(createModel()), text: 'Neue Liste hat die Feldreihenfolge der bereinigten (sonst gälte jede Datei als «inzwischen geändert»)' });
  m.push({ ok: validIsoDate('2026-12-03') && !validIsoDate('2026-13-45') && !validIsoDate('2026-02-30') && sanitizeListe({ status: 'abgegeben', abgegebenAm: '2026-13-45' }).abgegebenAm === '', text: 'Abgabedatum: unmögliche Daten werden leer' });
  groups.push({ title: 'Status der Liste: Modell', checks: m });

  // ---------- Zusammenführen ----------
  const g = [];
  const base = createModel();
  const b1 = base.projekt.listen[0];
  b1.id = 'L1';
  b1.positionen.push(createPosition({ id: 'p1', pos: 1, stk: 4 }));
  const B = sanitizeModel(base);
  const mine = sanitizeModel(JSON.parse(JSON.stringify(B)));
  Object.assign(mine.projekt.listen[0], { status: 'abgegeben', abgegebenAm: '2026-12-03', abgabeStand: contentStamp(mine.projekt.listen[0]) });
  const theirs = sanitizeModel(JSON.parse(JSON.stringify(B)));
  theirs.projekt.listen[0].positionen[0].stk = 9;
  let r = mergeProject(B, mine, theirs, { von: 'MK' });
  let ml = r.model.projekt.listen;
  g.push({ ok: !r.conflicts.length && ml.length === 1 && ml[0].positionen[0].stk === 9 && ml[0].status === 'abgegeben' && changedSinceIssue(ml[0]), text: 'Hier abgegeben, dort eine Position geändert: kein Konflikt, beides kommt an («seither geändert»)' });
  r = mergeProject(B, theirs, mine, { von: 'MK' });
  ml = r.model.projekt.listen;
  g.push({ ok: !r.conflicts.length && ml.length === 1 && ml[0].positionen[0].stk === 9 && ml[0].status === 'abgegeben' && r.fromTheirs.some((x) => x.what === 'status'), text: 'Umgekehrt: Status von dort wird gemeldet' });
  const later = sanitizeModel(JSON.parse(JSON.stringify(mine)));
  later.projekt.listen[0].abgegebenAm = '2026-12-04';
  r = mergeProject(B, mine, later);
  const r2 = mergeProject(null, mine, { ...later });
  g.push({ ok: !r.conflicts.length && r.model.projekt.listen[0].abgegebenAm === '2026-12-04' && r2.model.projekt.listen[0].abgegebenAm === '2026-12-04' && !r2.conflicts.length, text: 'Beide abgegeben, verschiedene Tage: der spätere gilt (auch ohne Basis kein Konflikt)' });
  // beide abgegeben, Inhalt von hier: es gilt der Stempel, der zum Inhalt passt (Prüfrunde 4)
  const lbM = sanitizeModel(JSON.parse(JSON.stringify(B)));
  lbM.projekt.listen[0].positionen[0].stk = 9;
  Object.assign(lbM.projekt.listen[0], { status: 'abgegeben', abgegebenAm: '2026-12-02', abgabeStand: contentStamp(lbM.projekt.listen[0]) });
  const mkM = sanitizeModel(JSON.parse(JSON.stringify(B)));
  Object.assign(mkM.projekt.listen[0], { status: 'abgegeben', abgegebenAm: '2026-12-03', abgabeStand: contentStamp(mkM.projekt.listen[0]) });
  r = mergeProject(B, lbM, mkM, { von: 'MK' });
  ml = r.model.projekt.listen;
  g.push({ ok: !r.conflicts.length && ml[0].positionen[0].stk === 9 && ml[0].abgegebenAm === '2026-12-03' && !changedSinceIssue(ml[0]), text: 'Beide abgegeben, Inhalt nur hier geändert: Stempel passt zum Inhalt (nicht «seither geändert»)' });
  // beide geändert, «Beide behalten»: jede Fassung behält ihren Status
  const mineC = sanitizeModel(JSON.parse(JSON.stringify(B)));
  mineC.projekt.listen[0].positionen[0].stk = 5;
  const theirsC = sanitizeModel(JSON.parse(JSON.stringify(B)));
  theirsC.projekt.listen[0].positionen[0].stk = 7;
  Object.assign(theirsC.projekt.listen[0], { status: 'abgegeben', abgegebenAm: '2026-12-03', abgabeStand: contentStamp(theirsC.projekt.listen[0]) });
  r = mergeProject(B, mineC, theirsC, { von: 'MK' });
  ml = r.model.projekt.listen;
  g.push({ ok: r.conflicts.length === 1 && ml.length === 2 && ml[0].status === '' && ml[1].status === 'abgegeben' && !changedSinceIssue(ml[1]), text: '«Beide behalten»: die eigene Fassung bleibt in Arbeit, die von dort abgegeben' });
  // über die Obergrenze: overflow statt still abgeschnitten
  const many = (prefix, n) => Array.from({ length: n }, (_, k) => createListe({ id: `${prefix}${k}`, listeNr: `${prefix}-${k}` }));
  const B46 = sanitizeModel({ ...createModel(), projekt: { ...createModel().projekt, id: 'P46', listen: many('b', 46) } });
  const mine50 = sanitizeModel({ ...B46, projekt: { ...B46.projekt, listen: [...B46.projekt.listen, ...many('lb', 4)] } });
  const theirs50 = sanitizeModel({ ...B46, projekt: { ...B46.projekt, listen: [...B46.projekt.listen, ...many('mk', 4)] } });
  r = mergeProject(B46, mine50, theirs50, { von: 'MK' });
  const r0 = mergeProject(B46, mine50, B46);
  g.push({ ok: MAX_LISTEN === 50 && r.overflow === 54 && r0.overflow === 0, text: 'Zusammen mehr als 50 Listen: overflow gemeldet (die App speichert dann nicht)' });
  groups.push({ title: 'Status der Liste: Zusammenführen', checks: g });

  // ---------- Index und Übersicht ----------
  const o = [];
  const p = createModel();
  p.projekt.objekt = 'Tiefgarage';
  p.projekt.listen = [
    createListe({ id: 'a', listeNr: '1', status: 'abgegeben', abgegebenAm: '2026-12-01' }),
    createListe({ id: 'b', listeNr: '2', liefertermin: 'KW 51' }),
    createListe({ id: 'c', listeNr: '3', liefertermin: 'ab 8.12. früh' }),
    createListe({ id: 'd', listeNr: '4', status: 'abgegeben', abgegebenAm: '2026-12-02', liefertermin: '6.12.' }),
  ];
  p.projekt.listen[0].abgabeStand = contentStamp(p.projekt.listen[0]);
  p.projekt.listen[3].positionen.push(createPosition({ pos: 1 }));
  p.projekt.listen[3].abgabeStand = 'veraltet';
  const P = sanitizeModel(p);
  const e = indexEntry(makeRecord({ model: P, geaendert: now - DAY }));
  o.push({ ok: INDEX_VERSION === 3 && e.iv === 3 && e.listen[0].status === 'abgegeben' && e.listen[0].ab === '2026-12-01' && e.listen[1].termin === 'KW 51' && !e.listen[0].nachAbgabe && e.listen[3].nachAbgabe, text: 'Index (Version 3): Status, Abgabedatum, Termin und «nach Abgabe geändert» je Liste' });
  const st = listStats(e.listen, now);
  o.push({ ok: st.nAb === 2 && st.terminListe === 2 && st.termin.von === at(2026, 12, 8) && st.nachAbgabe, text: 'Projekt: 2 abgegeben, nächster Termin einer offenen Liste (abgegebene zählen nicht)' });
  const q = createModel();
  q.projekt.objekt = 'Schulhaus';
  q.projekt.listen = [createListe({ liefertermin: '20.12.' })];
  const done = createModel();
  done.projekt.objekt = 'Alt und fertig';
  done.projekt.listen = [createListe({ status: 'abgegeben', abgegebenAm: '2026-01-10' })];
  const lib = [e, indexEntry(makeRecord({ model: sanitizeModel(q), geaendert: now - 2 * DAY })), indexEntry(makeRecord({ model: sanitizeModel(done), geaendert: now - (ARCHIVE_AFTER_DAYS + 1) * DAY }))];
  const rows = buildRows({ library: lib, now });
  const counts = chipCounts(rows, { now });
  const name = (rs) => rs.map((x) => x.objekt).join('|');
  o.push({ ok: counts.termin === 1 && name(filterRows(rows, 'termin', { now })) === 'Tiefgarage', text: 'Chip «Termin bald»: nur Projekte mit einer offenen Liste, fällig in 7 Tagen' });
  o.push({ ok: name(sortRows(rows, 'termin')) === 'Tiefgarage|Schulhaus|Alt und fertig' && name(sortRows(rows, 'termin', 'desc')) === 'Schulhaus|Tiefgarage|Alt und fertig', text: 'Ordnung nach Termin: nächster zuerst, ohne Termin immer am Schluss' });
  const sugg = archiveSuggestions(rows, now);
  const pinned = buildRows({ library: lib, now, ansicht: { [done.projekt.id]: { angeheftet: true } } });
  const quiet = buildRows({ library: lib, now, ansicht: { [done.projekt.id]: { still: true } } });
  o.push({ ok: name(sugg) === 'Alt und fertig' && !archiveSuggestions(pinned, now).length && !archiveSuggestions(quiet, now).length && !archiveSuggestions(rows, now - 10 * DAY).length, text: 'Archiv vorschlagen: ganz abgegeben und über ein halbes Jahr unverändert; nicht angeheftet, nicht «nicht mehr fragen»' });
  // Prüfrunde 5: Termine, die über 60 Tage vorbei sind, gelten als veraltet; alte Projekte kommen in den Archiv-Vorschlag
  const old = (objekt, lists, geaendert) => {
    const om = createModel();
    om.projekt.objekt = objekt;
    om.projekt.listen = lists.map((l) => createListe(l));
    return indexEntry(makeRecord({ model: sanitizeModel(om), geaendert }));
  };
  const n5 = at(2026, 12, 5, 12);
  const oldLib = [
    old('Altprojekt 2023', [{ listeNr: '1', datum: '01.11.2023', liefertermin: '20.11.' }], at(2023, 11, 25)),
    old('Altprojekt 2024 KW', [{ listeNr: '1', datum: '03.06.2024', liefertermin: 'KW 24' }], at(2024, 6, 20)),
    old('Laufend', [{ listeNr: '1', datum: '01.12.2026', liefertermin: '10.12.' }], n5 - DAY),
    old('Vor 60 Tagen', [{ listeNr: '1', datum: '01.10.2026', liefertermin: '6.10.2026' }], n5 - 30 * DAY),
    old('Vor 61 Tagen', [{ listeNr: '1', datum: '01.10.2026', liefertermin: '5.10.2026' }, { listeNr: '2', datum: '01.10.2026', liefertermin: '' }], n5 - 30 * DAY),
    old('Alt und neu', [{ listeNr: '1', datum: '01.09.2026', liefertermin: '1.9.' }, { listeNr: '2', datum: '01.12.2026', liefertermin: '20.12.' }], n5 - 3 * DAY),
  ];
  const oldRows = buildRows({ library: oldLib, now: n5 });
  const byName = (x) => oldRows.find((r) => r.objekt === x);
  const aun = listStats(byName('Alt und neu').listen, n5);
  o.push({
    ok: !byName('Altprojekt 2023').termin && !byName('Altprojekt 2024 KW').termin && !byName('Vor 61 Tagen').termin && byName('Vor 61 Tagen').terminListe === -1
      && byName('Vor 60 Tagen').termin && byName('Laufend').termin && aun.terminListe === 1 && aun.termin.von === at(2026, 12, 20),
    text: 'Projekt: ein offener Termin, der über 60 Tage vorbei ist, ist veraltet und zählt nicht als nächster Termin',
  });
  o.push({
    ok: chipCounts(oldRows, { now: n5 }).termin === 2 && name(filterRows(oldRows, 'termin', { now: n5 })) === 'Laufend|Vor 60 Tagen'
      && name(sortRows(oldRows, 'termin').slice(0, 3)) === 'Vor 60 Tagen|Laufend|Alt und neu',
    text: '«Termin bald» und Ordnung nach Termin: veraltete Termine zählen nicht und kommen ans Ende wie «ohne Termin»',
  });
  const idle = archiveSuggestions(oldRows, n5);
  const idleQuiet = buildRows({ library: oldLib, now: n5, ansicht: { [oldLib[0].id]: { still: true }, [oldLib[1].id]: { angeheftet: true } } });
  o.push({
    ok: name(idle) === 'Altprojekt 2023|Altprojekt 2024 KW' && !archiveSuggestions(idleQuiet, n5).length
      && archiveSuggestions(oldRows, at(2024, 6, 20) + 365 * DAY).every((r) => r.objekt !== 'Altprojekt 2024 KW'),
    text: 'Archiv vorschlagen: auch Projekte, die über ein Jahr unverändert sind, gleich welcher Status (nicht angeheftet, nicht «nicht mehr fragen»)',
  });
  await setAnsichtMany(['s1', 's2'], { still: true });
  await setAnsicht('s1', { archiviert: true });
  const an = await getAnsicht();
  await setAnsichtMany(['s1', 's2'], { still: false, archiviert: false });
  const an2 = await getAnsicht();
  o.push({ ok: an.s1.archiviert && an.s1.still && an.s2.still && !an.s2.archiviert && !an2.s1 && !an2.s2, text: 'Marken: «nicht mehr fragen» für mehrere auf einmal, bleibt beim Archivieren; leer fällt weg' });
  groups.push({ title: 'Status der Liste: Übersicht', checks: o });
  return groups;
}
