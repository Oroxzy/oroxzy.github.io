// Tests Dateien: .eisenliste, .eisenprofil, Import .bprolist
import { parseFile, serializeModel, parseBprolist, sanitizeProfile, serializeProfile, createProfile, fileBaseName, sanitizeMeta, KETTE_MAX } from './files.js';
import { createModel, createPosition } from './model.js';
import { sumLegsMm } from './rebar-core.js';

const BPRO = [
  'BENDERPROLIST=1', 'AppVersion=1.0.0', 'DefaultSorte=B500B', 'DefaultDs_mm=10', 'Projekt=Muster', 'Plan=P-01', 'Bearbeiter=xy', 'Kontakt=Zeile 1\\nZeile 2', 'Count=3',
  '[Item]', 'Pos=1', 'Stk=4', 'Sorte=B500B', 'Ds_mm=10', 'Bemerkung=1. Lage', 'SegmentCount=2',
  'Segment.0.L=700', 'Segment.0.A=90', 'Segment.0.rollType=auto', 'Segment.0.hookType=none', 'Segment.0.hookRoll=', 'Segment.0.hookMirror=0',
  'Segment.1.L=300', 'Segment.1.A=0', 'Segment.1.rollType=auto', 'Segment.1.hookType=none', 'Segment.1.hookRoll=', 'Segment.1.hookMirror=0',
  '[/Item]',
  '[Item]', 'Pos=2', 'Stk=2', 'Sorte=B500C', 'Ds_mm=12', 'SegmentCount=1',
  'Segment.0.L=2000', 'Segment.0.A=0', 'Segment.0.rollType=auto', 'Segment.0.hookType=schlaufe', 'Segment.0.hookRoll=d3', 'Segment.0.hookMirror=0',
  '[/Item]',
  '[Item]', 'Pos=3', 'Stk=6', 'Ds_mm=10', 'SegmentCount=3',
  'Segment.0.L=400', 'Segment.0.A=90', 'Segment.0.rollType=d1',
  'Segment.1.L=400', 'Segment.1.A=45', 'Segment.1.rollType=d3',
  'Segment.2.L=400', 'Segment.2.A=0', 'Segment.2.rollType=d3',
  '[/Item]',
].join('\r\n');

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

  const r = parseBprolist(BPRO);
  const l = r.model.projekt.listen[0];
  checks.push({ ok: r.model.projekt.objekt === 'Muster' && l.planNr === 'P-01' && l.gez === 'xy' && r.model.projekt.verfasser === 'Zeile 1\nZeile 2', text: 'BenderPro: Kopf übernommen, \\n entmaskiert' });
  checks.push({ ok: l.positionen.length === 3 && l.positionen[0].stk === 4 && l.positionen[0].bemerkung === '1. Lage', text: 'BenderPro: 3 Positionen' });
  checks.push({ ok: l.positionen[0].form.vorlage === 'winkel90' && l.positionen[0].form.params.A === 700, text: 'BenderPro: Winkel 700/300 als Vorlage «Winkel 90°» erkannt' });
  const p2s = l.positionen[1].form.schenkel;
  const hookLeg = Math.ceil((Math.max(75, 120) + 24 + 12) / 10) * 10; // 156 → 160
  checks.push({ ok: p2s.length === 3 && p2s[0].L === hookLeg && p2s[2].L === hookLeg && p2s[0].A === 180 && p2s[1].A === 180, text: `BenderPro: Stab mit Schlaufe an beiden Enden → zwei 180°-Schenkel à ${hookLeg} mm` });
  checks.push({ ok: l.positionen[1].form.vorlage === 'haken2', text: 'BenderPro: als «Stab mit zwei Endhaken» erkannt' });
  checks.push({ ok: sumLegsMm(p2s) === 2000 + 2 * hookLeg, text: 'Haken zählen jetzt in der Länge mit (in BenderPro fehlten sie)' });
  checks.push({ ok: l.positionen[2].rolle === 'd3' && l.positionen[2].form.vorlage === null, text: 'BenderPro: gemischte Rollen → häufigste (d3) für die Position, Fantasieform bleibt frei' });
  checks.push({ ok: l.positionen[2].form.schenkel[0].R === 'd1' && l.positionen[2].form.schenkel[1].R === undefined, text: 'BenderPro: abweichende Rolle d1 bleibt an der ersten Biegung' });
  checks.push({ ok: r.notes.some((n) => n.includes('Haken')) && r.notes.some((n) => n.includes('Biegerollen')) && r.notes.some((n) => n.includes('B500C')), text: 'BenderPro: Hinweise zu Haken, Rollen und Stahlsorte' });
  checks.push({ ok: parseFile(BPRO, 'alt.bprolist').kind === 'model', text: '.bprolist über parseFile' });
  const zero = parseBprolist(BPRO.replace('Stk=6', 'Stk=0')).model.projekt.listen[0].positionen[2];
  checks.push({ ok: zero.stk === 0, text: 'BenderPro: Stk 0 bleibt 0 (nicht 1)' });
  err = '';
  try { parseBprolist('irgendwas'); } catch (e) { err = e.message; }
  checks.push({ ok: err.includes('BenderPro'), text: 'fremde Textdatei wird abgelehnt' });
  // Abstammung (meta.kette): nur kurze Kennungen, höchstens KETTE_MAX; Meta nur mit Kette bleibt
  const km = sanitizeMeta({ kette: ['abcd1234', 'BAD!', 7, 'x', ...Array.from({ length: 60 }, (_, i) => `h${String(i).padStart(4, '0')}`)] });
  const only = sanitizeMeta({ kette: ['abcd1234'] });
  checks.push({ ok: km.kette[0] === 'abcd1234' && km.kette.length === KETTE_MAX && !km.kette.includes('BAD!') && only && only.kette.length === 1 && only.gespeichert === '' && sanitizeMeta({ kette: 'abc' }) === null, text: 'Kette in der Datei: bereinigt und gekürzt, ohne Kette kein Feld' });
  return [{ title: 'Dateien', checks }];
}
