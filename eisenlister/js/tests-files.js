// Tests Dateien: .eisenliste, .eisenprofil
import { parseFile, serializeModel, sanitizeProfile, serializeProfile, createProfile, fileBaseName, sanitizeMeta, KETTE_MAX } from './files.js';
import { createModel, createPosition } from './model.js';

export function testGroups() {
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
  return [{ title: 'Dateien', checks }];
}
