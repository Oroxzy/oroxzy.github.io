// Tests Startseite «Projekte» (overview.js): Zeilen aus Bibliothek und Team-Ordner, Suche, Filter, Ordnung, Abschnitte
import { createModel, createListe, sanitizeModel } from './model.js';
import { indexEntry, makeRecord } from './library.js';
import { buildRows, search, filterRows, chipCounts, sortRows, groupRows, dateText, weightText, archiveSuggestions, PINNED_MAX } from './overview.js';

const project = (objekt, extra = {}, lists = null) => {
  const m = createModel();
  m.projekt.objekt = objekt;
  Object.assign(m.projekt, extra);
  if (lists) m.projekt.listen = lists.map((l) => createListe(l));
  return sanitizeModel(m);
};
const entry = (model, rec = {}) => indexEntry(makeRecord({ model, geaendert: 1000, ...rec }));
const saved = (model, rec = {}) => entry(model, { saved: JSON.stringify(model), quelle: 'datei', ...rec });
const at = (y, mo, d, h = 12) => new Date(y, mo - 1, d, h, 0, 0).getTime();

export function testGroups() {
  const checks = [];

  // ---------- Suche ----------
  const lists11 = Array.from({ length: 11 }, (_, i) => ({ listeNr: `50127-1${String(i + 1).padStart(2, '0')}.1`, planNr: `P-${i + 1}`, bauteil: i === 8 ? 'Decke 3.OG' : i % 2 ? `Decke ${i + 1}` : `Wand ${i + 1}` }));
  const big = entry(project('Überbauung Müller-Areal', { unternehmer: 'Bau AG Zürich', adresse: 'Seestrasse 4, Küsnacht' }, lists11));
  const cafe = entry(project('Café Zürich', {}, [{ listeNr: '7-1', bauteil: 'Bodenplatte' }]));
  const rows0 = buildRows({ library: [big, cafe] });
  const ids = (rs) => rs.map((r) => r.objekt).join('|');
  checks.push({ ok: ids(search(rows0, 'mueller')) === big.objekt && ids(search(rows0, 'muller')) === big.objekt && ids(search(rows0, 'MÜLLER')) === big.objekt, text: 'Suche: Ä/Ö/Ü treffen auch ae/oe/ue und a/o/u, Gross/Klein egal' });
  checks.push({ ok: ids(search(rows0, 'cafe zurich')) === cafe.objekt && ids(search(rows0, 'zuerich')).split('|').length === 2, text: 'Suche: Akzente gefaltet, mehrere Wörter müssen alle vorkommen (Objekt und Unternehmer)' });
  checks.push({ ok: ids(search(rows0, 'kuesnacht')) === big.objekt, text: 'Suche: Adresse wird mit durchsucht' });
  checks.push({ ok: ids(search(rows0, '50127 109')) === big.objekt && ids(search(rows0, '50127109')) === big.objekt && ids(search(rows0, '50127.109')) === big.objekt, text: 'Suche: «50127 109», «50127109» und «50127.109» finden «50127-109.1» (Trennzeichen egal)' });
  const deck = search(rows0, 'decke 3og');
  checks.push({ ok: deck.length === 1 && deck[0].treffer.length === 1 && deck[0].treffer[0].i === 8 && deck[0].treffer[0].bauteil === 'Decke 3.OG', text: 'Suche: der Treffer nennt die passende Liste (Liste 9 von 11)' });
  const n109 = search(rows0, '50127 109')[0].treffer;
  const wand = search(rows0, 'wand')[0].treffer;
  checks.push({ ok: n109.length === 1 && n109[0].i === 8 && wand.length === 5, text: 'Suche: Treffer sind die Listen mit allen Wörtern («50127 109» nur Liste 9), sonst die mit einem' });
  checks.push({ ok: search(rows0, 'müller 999').length === 0 && search(rows0, '  ').length === 2 && search(rows0, '').every((r) => r.treffer.length === 0), text: 'Suche: fehlt ein Wort, keine Zeile; leere Suche zeigt alles' });

  // Trennzeichen fallen nur innerhalb eines Worts weg: keine Treffer über Wort- und Feldgrenzen
  const garage = entry(project('Neubau Garage Müller', {}, [{ listeNr: '50127-101.1', bauteil: 'Decke 3. OG' }]));
  const buero = entry(project('Büro Stadthaus', {}, [{ listeNr: '101', bauteil: '1. OG Wände' }]));
  const rows9 = buildRows({ library: [garage, buero] });
  checks.push({ ok: ids(search(rows9, '101.1')) === garage.objekt && ids(search(rows9, '1011')) === garage.objekt, text: 'Suche: «101.1» findet «50127-101.1», nicht Liste «101» mit Bauteil «1. OG»' });
  checks.push({ ok: search(rows9, 'ost').length === 0 && search(rows9, 'ug').length === 0, text: 'Suche: «ost» und «ug» verbinden keine Wörter («Büro Stadthaus», «Neubau Garage»)' });
  checks.push({ ok: ids(search(rows9, '3og')) === garage.objekt && ids(search(rows9, '3.og')) === garage.objekt, text: 'Suche: «3og» findet «3. OG» (Leerzeichen nach dem Punkt zählt nicht)' });
  // Prüfrunde 5: Komma, Strich und Doppelpunkt mit Leerzeichen trennen Wörter; nur «3. OG» wird eins
  const rowsW = buildRows({ library: [
    entry(project('Neubau, Erlenweg 5', { adresse: 'Hauptstrasse 5, 8000 Zürich' })),
    entry(project('Umbau - Erker Süd')),
    entry(project('Halle Meier', { unternehmer: 'Bauer AG' })),
    entry(project('MFH Seeblick', {}, [{ listeNr: '12', bauteil: 'UG: Stützen' }, { listeNr: '7', bauteil: 'Wand 1. UG' }])),
  ] });
  checks.push({
    ok: ids(search(rowsW, 'bauer')) === 'Halle Meier' && search(rowsW, '58000').length === 0 && search(rowsW, 'ugst').length === 0
      && ids(search(rowsW, '1ug')) === 'MFH Seeblick' && search(rowsW, '1ug')[0].treffer.length === 1 && ids(search(rowsW, 'erlenweg 5')) === 'Neubau, Erlenweg 5',
    text: 'Suche: «bauer» findet nicht «Neubau, Erlenweg», «58000» nicht «5, 8000 Zürich»; «1ug» findet «1. UG»',
  });
  const nfd = buildRows({ library: [entry(project('Mu\u0308ller Halle'.normalize('NFD')))] });
  checks.push({ ok: search(nfd, 'mueller').length === 1 && search(nfd, 'müller').length === 1, text: 'Suche: zerlegte Umlaute (macOS-Dateinamen) werden mit «ue» gefunden' });

  // ---------- Zeilen aus Bibliothek und Ordner ----------
  const A = project('A nur Browser');
  const B = project('B als Datei');
  const C = project('C im Ordner');
  const D = project('D nur im Ordner');
  const libA = entry(A, { geaendert: 5000 });
  const libB = saved(B, { geaendert: 4000 });
  const libC = entry(C, { geaendert: 9000, quelle: 'ordner' }); // im Browser weiter bearbeitet, noch nicht gespeichert
  const fileC = { ...saved(C, { geaendert: 3000, quelle: 'ordner' }), pfad: 'C.eisenliste', von: 'MK', gespeichert: new Date(7000).toISOString() };
  const fileCopy = { ...fileC, pfad: 'C-PC-MK.eisenliste', konflikt: 'C.eisenliste' };
  const fileD = { ...saved(D, { geaendert: 2000, quelle: 'ordner' }), pfad: 'Sub/D.eisenliste', von: 'LB', gespeichert: '' };
  const folders = [{
    key: 'f1',
    name: 'Team',
    items: [
      { path: 'C.eisenliste', name: 'C.eisenliste', entry: fileC },
      { path: 'C-PC-MK.eisenliste', name: 'C-PC-MK.eisenliste', entry: fileCopy },
      { path: 'Sub/D.eisenliste', name: 'D.eisenliste', entry: fileD },
      { path: 'Kaputt.eisenliste', name: 'Kaputt.eisenliste', entry: null, error: 'kein JSON' },
    ],
    locks: { 'Sub/D.eisenliste': { von: 'LB', tab: 't' } },
  }];
  const ansicht = { [A.projekt.id]: { archiviert: true, angeheftet: true }, [B.projekt.id]: { angeheftet: true } };
  const rows = buildRows({ library: [libA, libB, libC], folders, ansicht, current: C.projekt.id });
  const by = (k) => rows.find((r) => r.key === k);
  const rA = by(`lib:${A.projekt.id}`);
  const rB = by(`lib:${B.projekt.id}`);
  const rC = by('dir:f1:C.eisenliste');
  const rCopy = by('dir:f1:C-PC-MK.eisenliste');
  const rD = by('dir:f1:Sub/D.eisenliste');
  const rBad = by('dir:f1:Kaputt.eisenliste');
  checks.push({ ok: rows.length === 6 && !by(`lib:${C.projekt.id}`), text: 'Zeilen: Ordnerdatei und Browser-Satz derselben id ergeben eine Zeile' });
  // verknüpft mit der zweiten Datei derselben id (Variante aus «Speichern unter …»): der Browser-Stand gehört dorthin
  const linkedRows = buildRows({ library: [libA, libB, libC], folders, ansicht, current: C.projekt.id, links: new Map([[C.projekt.id, { key: 'f1', path: 'C-PC-MK.eisenliste' }]]) });
  const lC = linkedRows.find((r) => r.key === 'dir:f1:C.eisenliste');
  const lCopy = linkedRows.find((r) => r.key === 'dir:f1:C-PC-MK.eisenliste');
  checks.push({ ok: lCopy.lib === libC && lCopy.offen && lCopy.lokalGeaendert && !lC.lib && !lC.offen && !lC.lokalGeaendert, text: 'Gleiche id in zwei Dateien: Browser-Stand und «offen» bei der verknüpften Datei' });
  checks.push({ ok: rA.ort === 'browser' && rB.ort === 'datei' && rC.ort === 'ordner' && rD.ort === 'ordner' && rC.ordner.name === 'Team', text: 'Ort: nur im Browser, Datei, Ordner «Team»' });
  checks.push({ ok: rC.lokalGeaendert && rC.lib === libC && rC.geaendert === 9000 && rC.von === 'MK' && !rD.lokalGeaendert && rD.lock.von === 'LB', text: 'Ordnerprojekt mit ungesicherten Änderungen im Browser: markiert, Zeit der Änderung im Browser' });
  checks.push({ ok: rCopy.konflikt === 'C.eisenliste' && rCopy.lib === null && !rCopy.offen && rC.offen, text: 'Konfliktkopie: eigene Zeile, ohne Browser-Stand; offen ist nur das Original' });
  checks.push({ ok: rBad.fehler === 'kein JSON' && rBad.titel === 'Kaputt.eisenliste' && rD.geaendert === 2000, text: 'Nicht lesbare Datei: Zeile mit Fehler; ohne «gespeichert» gilt die Änderungszeit der Datei' });
  checks.push({ ok: rA.archiviert && !rA.angeheftet && rB.angeheftet && !rB.archiviert, text: 'Marken: archiviert und angeheftet zugleich gibt es nicht (Archiv gewinnt)' });
  // Archiv und Anheften gelten nur für die Zeile, der die id gehört – eine Konfliktkopie bleibt sichtbar
  const arch = buildRows({ library: [libA, libB, libC], folders, ansicht: { [C.projekt.id]: { archiviert: true } }, current: null });
  const aC = arch.find((r) => r.key === 'dir:f1:C.eisenliste');
  const aCopy = arch.find((r) => r.key === 'dir:f1:C-PC-MK.eisenliste');
  checks.push({ ok: aC.archiviert && !aC.zweit && aCopy.zweit && !aCopy.archiviert && !aCopy.angeheftet, text: 'Konfliktkopie: Archiv des Originals gilt nicht für die Kopie (zweite Zeile derselben id)' });
  const old = { ...aCopy, konflikt: '', nAb: 1, nListen: 1, geaendert: 1000 };
  checks.push({ ok: !archiveSuggestions([old], at(2030, 1, 1)).length && archiveSuggestions([{ ...old, zweit: false }], at(2030, 1, 1)).length === 1, text: 'Archiv-Vorschlag: nie für eine zweite Zeile derselben id' });

  // ---------- Filter ----------
  const c1 = chipCounts(rows);
  const c2 = chipCounts(rows, { suche: true });
  checks.push({ ok: c1.aktiv === 5 && c1.browser === 1 && c1.archiv === 1 && c2.aktiv === 6, text: 'Zähler: Aktiv ohne Archiv, mit Suche samt Archiv; Nur im Browser; Archiv' });
  checks.push({ ok: !filterRows(rows, 'aktiv').includes(rA) && filterRows(rows, 'aktiv', { suche: true }).includes(rA) && filterRows(rows, 'archiv').length === 1 && filterRows(rows, 'browser')[0] === rA, text: 'Filter: Archiv nur mit Suche oder im Chip «Archiv»' });

  // ---------- Ordnung ----------
  const s = [
    { key: 'a', objekt: 'Haus 10', geaendert: 1, kg: 50 },
    { key: 'b', objekt: 'haus 9', geaendert: 3, kg: 900 },
    { key: 'c', objekt: 'Ärztehaus', geaendert: 2, kg: 10 },
  ];
  const k = (rs) => rs.map((r) => r.key).join('');
  checks.push({ ok: k(sortRows(s)) === 'bca' && k(sortRows(s, 'geaendert', 'asc')) === 'acb', text: 'Ordnung: Geändert, neuste zuerst (Standard) und umgekehrt' });
  checks.push({ ok: k(sortRows(s, 'objekt')) === 'cba' && k(sortRows(s, 'kg')) === 'bac', text: 'Ordnung: Objekt A–Z (Ä wie A, «Haus 9» vor «Haus 10»); Gewicht schwerste zuerst' });

  // ---------- Abschnitte ----------
  const now = at(2026, 12, 9, 15); // Mittwoch
  const g = (key, t, pin = false) => ({ key, geaendert: t, angeheftet: pin });
  const grows = [
    g('heute', at(2026, 12, 9, 9)),
    g('montag', at(2026, 12, 7, 8)),
    g('dez2', at(2026, 12, 2)),
    g('nov30', at(2026, 11, 30)),
    g('aug', at(2026, 8, 12)),
    g('alt', at(2025, 3, 1)),
    g('null', 0),
    ...Array.from({ length: PINNED_MAX + 1 }, (_, i) => g(`pin${i}`, at(2026, 12, 9, 10) - i, true)),
  ];
  const groups = groupRows(sortRows(grows), now);
  const gt = groups.map((x) => `${x.titel}:${x.rows.map((r) => r.key).join(',')}`).join(' / ');
  checks.push({
    ok: gt === 'Angeheftet:pin0,pin1,pin2,pin3,pin4,pin5 / Diese Woche:heute,montag / Diesen Monat:dez2 / Früher in 2026:nov30,aug / 2025:alt / Ohne Datum:null'
      && groups.slice(1).every((x) => x.rows.every((r) => !r.angeheftet)),
    text: `Abschnitte: alle Angehefteten unter «Angeheftet» (auch mehr als ${PINNED_MAX}, keines ohne Marke weiter unten), Diese Woche ab Montag, Diesen Monat, Früher in 2026, 2025, ohne Datum am Schluss`,
  });
  // Woche über den Monatswechsel: Montag 30.11. gehört zu «Diese Woche», nicht zu «Früher»
  const g2 = groupRows([g('mo', at(2026, 11, 30, 8)), g('okt', at(2026, 10, 1))], at(2026, 12, 2, 9));
  checks.push({ ok: g2[0].titel === 'Diese Woche' && g2[0].rows[0].key === 'mo' && g2[1].titel === 'Früher in 2026', text: 'Abschnitte: Woche über den Monatswechsel bleibt «Diese Woche»' });
  checks.push({
    ok: dateText(at(2026, 12, 9, 1), now) === 'heute' && dateText(at(2026, 12, 8, 23), now) === 'gestern' && dateText(at(2026, 12, 2), now) === '2.12.' && dateText(at(2025, 8, 12), now) === '12.8.2025' && dateText(0, now) === '',
    text: 'Datum: heute, gestern, «2.12.», «12.8.2025»',
  });
  checks.push({ ok: weightText(0) === '–' && weightText(4.25) === '4.3 kg' && weightText(1240) === '1.24 t', text: 'Gewicht: in t, sehr kleine in kg' });
  return [{ title: 'Startseite: Übersicht', checks }];
}
