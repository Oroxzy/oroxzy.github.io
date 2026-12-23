// Tests Dateien: .eisenliste, .eisenprofil
import { parseFile, serializeModel, sanitizeProfile, serializeProfile, createProfile, fileBaseName, sanitizeMeta, KETTE_MAX } from './files.js';
import { createModel, createPosition, createListe } from './model.js';
import { decodeShare } from './share.js';
import { deflateRaw, utf8 } from './zip.js';
import { planImport } from './backup.js';
import { exampleModel } from './example.js';

export async function testGroups() {
  const checks = [];
  const m = createModel();
  m.projekt.objekt = 'MFH Test';
  m.projekt.listen[0].listeNr = '50127-101.1';
  m.projekt.listen[0].positionen.push(createPosition({ pos: 1, stk: 4 }));
  const text = serializeModel(m);
  const back = parseFile(text, 'x.eisenliste');
  checks.push({ ok: back.kind === 'model' && back.model.projekt.objekt === 'MFH Test' && back.model.projekt.listen[0].positionen[0].stk === 4, text: 'Speichern und Öffnen ergibt dasselbe' });
  const withMeta = parseFile(serializeModel(m, { gespeichert: '2026-12-05T15:00:00.000Z', von: 'MK' }), 'x.eisenliste');
  checks.push({ ok: withMeta.meta && withMeta.meta.von === 'MK' && withMeta.meta.gespeichert === '2026-12-05T15:00:00.000Z' && JSON.stringify(withMeta.model) === JSON.stringify(back.model) && back.meta === null, text: 'Datei mit «gespeichert von» (meta neben dem Projekt): das Modell bleibt gleich' });
  checks.push({ ok: parseFile('﻿' + text, 'x.eisenliste').kind === 'model', text: 'BOM am Anfang wird ignoriert' });
  let err = '';
  try { parseFile('{}', 'x.eisenliste'); } catch (e) { err = e.message; }
  checks.push({ ok: err.includes('keine Eisenliste'), text: '{} wird abgelehnt' });
  err = '';
  try { parseFile('kaputt', 'x.eisenliste'); } catch (e) { err = e.message; }
  checks.push({ ok: err.includes('JSON'), text: 'kein JSON: verständliche Meldung' });
  err = '';
  try { parseFile('BENDERPROLIST=1\r\nProjekt=Alt\r\n[Item]\r\nPos=1\r\n[/Item]\r\n', 'alt.bprolist'); } catch (e) { err = e.message; }
  checks.push({ ok: err.includes('keine Eisenliste'), text: 'Textdatei eines anderen Programms (.bprolist) wird nicht mehr gelesen' });
  checks.push({ ok: parseFile(JSON.stringify({ ...JSON.parse(text), v: 9 }), 'x').notes.length === 1, text: 'neuere Version: Hinweis' });
  checks.push({ ok: fileBaseName(m) === '50127-101.1 MFH Test' && fileBaseName(createModel()) === 'Eisenliste', text: 'Dateiname aus Listen-Nr. und Objekt' });
  checks.push({ ok: fileBaseName({ projekt: { objekt: 'a/b:c*?', listen: [{}] } }) === 'a b c', text: 'Dateiname ohne verbotene Zeichen' });

  const prof = createProfile();
  prof.verfasser = 'Ingenieurbüro';
  prof.logo = 'data:image/png;base64,iVBORw0KGgo=';
  prof.vorlagen.push({ id: 'v1', name: 'Meine', data: 'UEsDBA==' });
  prof.standardVorlage = 'v1';
  const p2 = parseFile(serializeProfile(prof), 'a.eisenprofil');
  checks.push({ ok: p2.kind === 'profile' && p2.profile.verfasser === 'Ingenieurbüro' && p2.profile.vorlagen.length === 1 && p2.profile.standardVorlage === 'v1', text: 'Profil: speichern und laden' });
  const bad = sanitizeProfile({ logo: 'javascript:alert(1)', vorlagen: [{ name: 'x', data: '<script>' }], standardVorlage: 'gibts-nicht', standard: { ds: 11 } });
  checks.push({ ok: bad.logo === '' && bad.vorlagen.length === 0 && bad.standardVorlage === 'standard' && bad.standard.ds === 10, text: 'Profil: fremdes Logo, kaputte Vorlage und unbekannte Werte fallen weg' });
  // Vorlagen je für Stab- und Mattenlisten; alte Profile ohne «arten» gelten als Stabvorlagen
  const mp = sanitizeProfile({ vorlagen: [{ id: 'alt', name: 'Alt', data: 'UEsDBA==' }, { id: 'mat', name: 'Matten', data: 'UEsDBA==', arten: ['matten', 'x'] }], standardVorlage: 'mat', standardVorlageMatten: 'mat' });
  checks.push({ ok: mp.vorlagen[0].arten.join() === 'stab' && mp.vorlagen[1].arten.join() === 'matten' && mp.standardVorlage === 'standard' && mp.standardVorlageMatten === 'mat', text: 'Profil: Mattenvorlage nur für Mattenlisten wählbar, alte Vorlagen für Stablisten' });
  const mp2 = sanitizeProfile({ vorlagen: [{ id: 'alt', name: 'Alt', data: 'UEsDBA==' }], standardVorlageMatten: 'alt' });
  checks.push({ ok: mp2.standardVorlageMatten === 'standard' && createProfile().standardVorlageMatten === 'standard', text: 'Profil: Stabvorlage als Mattenvorlage fällt auf die Standardvorlage zurück' });

  // Abstammung (meta.kette): nur kurze Kennungen, höchstens KETTE_MAX; Meta nur mit Kette bleibt
  const km = sanitizeMeta({ kette: ['abcd1234', 'BAD!', 7, 'x', ...Array.from({ length: 60 }, (_, i) => `h${String(i).padStart(4, '0')}`)] });
  const only = sanitizeMeta({ kette: ['abcd1234'] });
  checks.push({ ok: km.kette[0] === 'abcd1234' && km.kette.length === KETTE_MAX && !km.kette.includes('BAD!') && only && only.kette.length === 1 && only.gespeichert === '' && sanitizeMeta({ kette: 'abc' }) === null, text: 'Kette in der Datei: bereinigt und gekürzt, ohne Kette kein Feld' });
  return [{ title: 'Dateien', checks }, await replacedGroup()];
}

// Rechnungsprüfung 23.12.2026, RB-5: unsinnige Werte einer von Hand veränderten Datei werden beim Öffnen gemeldet
async function replacedGroup() {
  const checks = [];
  const m = createModel();
  m.projekt.listen[0].positionen.push(createPosition({ pos: 3, stk: 4 }));
  const raw = JSON.parse(serializeModel(m));
  raw.projekt.listen[0].positionen[0].stk = '12a';
  raw.projekt.listen[0].positionen[0].form.schenkel[0].L = -500;
  const ml = createListe({ art: 'matten', listeNr: 'M-1' });
  ml.matten = [{ pos: 2, stk: -5, art: 'lager', katalog: 'K188', L: 5000, B: 2000 }, { pos: 4, stk: 3, art: 'liste', L: '12a', B: 2000, laengs: { ds: 8, e: 0 }, quer: { ds: 8, e: 150 } }];
  ml.zubehoer = [{ art: 'DK ohne Fuss', hoehe: 50, stk: 'x' }];
  raw.projekt.listen.push(ml);
  const r = parseFile(JSON.stringify(raw), 'x.eisenliste');
  const note = r.notes.join(' ');
  const want = ['Pos. 3: Stk. «12a» → 1', 'Pos. 3: Schenkel 1 Länge «−500» mm → 0 mm', 'Matte Pos. 2: Stk. «−5» → 1', 'Matte Pos. 4: Länge «12a» mm → 5000 mm', 'Matte Pos. 4: Stäbe längs Abstand «0» mm → 150 mm', 'Zubehör Zeile 1: Stk. «x» → 0'];
  const miss = want.filter((w) => !note.includes(w));
  checks.push({ ok: r.notes.length === 1 && !miss.length && note.includes('Liste M-1, Matte Pos. 2'), text: `Datei von Hand verändert: Meldung nennt Pos., Feld, Wert und Ersatz${miss.length ? ` – fehlt: ${miss.join(' | ')} (${note})` : ` (${note.slice(0, 160)} …)`}` });
  const clean = parseFile(serializeModel(exampleModel()), 'b.eisenliste');
  checks.push({ ok: clean.notes.length === 0, text: `Datei aus der App (Beispielliste): keine Meldung${clean.notes.length ? ` – ${clean.notes.join(' ')}` : ''}` });
  const old = JSON.parse(serializeModel(m));
  delete old.projekt.listen[0].positionen[0].stk; // ältere Fassung ohne Feld: Standardwert, keine Meldung
  old.projekt.listen[0].positionen[0].form.schenkel[0].L = 1234.4; // Rundung auf ganze mm: keine Meldung
  checks.push({ ok: parseFile(JSON.stringify(old), 'c.eisenliste').notes.length === 0, text: 'fehlende Angabe und Rundung auf ganze mm: keine Meldung' });
  // Link: dieselbe Meldung
  let linkNotes = [];
  try {
    // encodeShare bereinigt schon: den Link von Hand mit den rohen Werten bauen (wie ein von Hand veränderter Link)
    const bytes = await deflateRaw(utf8(JSON.stringify(raw)));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    const body = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    linkNotes = (await decodeShare(`#e1.${body}`)).notes || [];
  } catch (error) {
    linkNotes = [`Fehler: ${error.message}`];
  }
  checks.push({ ok: linkNotes.length === 1 && linkNotes[0].includes('Pos. 3: Stk. «12a» → 1'), text: `Link mit solchen Werten: gleiche Meldung (${linkNotes.join(' ').slice(0, 100)})` });
  // Import: der Schritt trägt die Meldung (der Bericht zeigt sie)
  const steps = await planImport([{ name: 'x.eisenliste', text: JSON.stringify(raw) }], async () => undefined);
  checks.push({ ok: steps[0].action === 'neu' && steps[0].notes.some((n) => n.includes('Matte Pos. 2: Stk. «−5» → 1')), text: 'Import: Meldung im Bericht der Datei' });
  return { title: 'Datei: ersetzte Werte melden (RB-5)', checks };
}
