// Tests Sicherung (.zip) und Import mehrerer Dateien (backup.js)
import { createModel, createPosition, sanitizeModel } from './model.js';
import { makeRecord, copyModel } from './library.js';
import { serializeModel, serializeProfile, createProfile, parseFile } from './files.js';
import { writeZip, readZip, text, utf8 } from './zip.js';
import { fileBaseName } from './files.js';
import { backupEntries, backupMarks, backupName, planImport, importSummary, importKind, BACKUP_INFO, contentKey, backupTrashDates, inTrashDir } from './backup.js';

const project = (objekt, extra = {}) => {
  const m = createModel();
  m.projekt.objekt = objekt;
  Object.assign(m.projekt, extra);
  return sanitizeModel(m);
};
const BPRO = ['BENDERPROLIST=1', 'Projekt=Alt', 'Count=1', '[Item]', 'Pos=1', 'Stk=2', 'Ds_mm=10', 'SegmentCount=1', 'Segment.0.L=1000', 'Segment.0.A=0', '[/Item]'].join('\r\n');

export async function testGroups() {
  const checks = [];

  // ---------- Sicherung ----------
  const a = project('MFH Sonnenhalde');
  a.projekt.listen[0].positionen.push(createPosition({ pos: 1, stk: 7 }));
  const b = project('MFH Sonnenhalde'); // gleicher Name, anderes Projekt
  const c = project('Schulhaus Au');
  const recs = [
    makeRecord({ model: a, geaendert: Date.parse('2026-12-01T10:00:00.000Z') }),
    makeRecord({ model: b, geaendert: Date.parse('2026-12-02T10:00:00.000Z') }),
    makeRecord({ model: c, geaendert: 0 }),
  ];
  const prof = createProfile();
  prof.verfasser = 'Ingenieurbüro';
  const ansicht = { [b.projekt.id]: { archiviert: true }, [c.projekt.id]: { angeheftet: true } };
  const entries = backupEntries(recs, { profile: prof, ansicht, now: Date.parse('2026-12-05T08:00:00.000Z') });
  const names = entries.map(([n]) => n);
  checks.push({
    ok: names.join('|') === 'MFH Sonnenhalde.eisenliste|MFH Sonnenhalde (2).eisenliste|Schulhaus Au.eisenliste|Profil.eisenprofil|' + BACKUP_INFO,
    text: 'Sicherung: je Projekt eine .eisenliste, gleiche Namen werden nummeriert, dazu Profil und Übersicht',
  });
  const zip = await writeZip(entries);
  const back = await readZip(zip);
  const parsed = [...back].filter(([n]) => n.endsWith('.eisenliste')).map(([n, bytes]) => parseFile(text(bytes), n));
  checks.push({
    ok: parsed.length === 3 && parsed.every((p, i) => JSON.stringify(p.model) === JSON.stringify(recs[i].model)) && parsed[0].meta.gespeichert === '2026-12-01T10:00:00.000Z' && parsed[2].meta === null,
    text: 'Sicherung: ZIP schreiben und lesen ergibt dieselben Projekte, mit Datum der letzten Änderung',
  });
  const marks = backupMarks(text(back.get(BACKUP_INFO)));
  checks.push({ ok: marks[b.projekt.id].archiviert && marks[c.projekt.id].angeheftet && !marks[a.projekt.id] && Object.keys(backupMarks('kaputt')).length === 0, text: 'Sicherung: Archiv- und Anheft-Marken kommen mit' });
  checks.push({ ok: parseFile(text(back.get('Profil.eisenprofil')), 'Profil.eisenprofil').profile.verfasser === 'Ingenieurbüro', text: 'Sicherung: Profil dabei' });
  checks.push({ ok: backupName(new Date(2026, 11, 5, 9).getTime()) === 'Eisenlister-Sicherung 2026-12-05.zip', text: 'Sicherung: Dateiname mit Datum' });
  checks.push({ ok: importKind('X.ZIP') === 'zip' && importKind('a.eisenliste') === 'datei' && importKind('a.bprolist') === 'datei' && importKind('bild.png') === '', text: 'Hineinziehen: .zip ist eine Sicherung, Bilder gehören nicht dazu' });

  // ---------- Import planen ----------
  const known = new Map();
  const put = (model, geaendert, isSaved) => known.set(model.projekt.id, makeRecord({ model, geaendert, saved: isSaved ? JSON.stringify(model) : null }));
  const same = project('Gleich');
  put(same, 5000, true);
  const old = project('Alt im Browser');
  put(old, Date.parse('2026-12-01T00:00:00.000Z'), true);
  const newer = sanitizeModel({ ...old, projekt: { ...old.projekt, objekt: 'Neu aus Datei' } });
  const dirty = project('Ungesichert im Browser');
  put(dirty, Date.parse('2026-12-01T00:00:00.000Z'), false);
  const dirtyNewer = sanitizeModel({ ...dirty, projekt: { ...dirty.projekt, objekt: 'Neuer aus Datei' } });
  const fresh = project('Browser neuer');
  put(fresh, Date.parse('2026-12-04T00:00:00.000Z'), false);
  const staleFile = sanitizeModel({ ...fresh, projekt: { ...fresh.projekt, objekt: 'Alte Datei' } });
  const noDate = project('Ohne Datum');
  put(noDate, 100, true);
  const noDateOther = sanitizeModel({ ...noDate, projekt: { ...noDate.projekt, objekt: 'Ohne Datum, anders' } });
  const brandNew = project('Ganz neu');
  const brandNewer = sanitizeModel({ ...brandNew, projekt: { ...brandNew.projekt, objekt: 'Ganz neu, später' } });
  const at = (iso) => ({ gespeichert: iso });
  const files = [
    { name: 'neu.eisenliste', text: serializeModel(brandNew, at('2026-12-02T00:00:00.000Z')) },
    { name: 'gleich.eisenliste', text: serializeModel(same) },
    { name: 'neuer.eisenliste', text: serializeModel(newer, at('2026-12-03T00:00:00.000Z')) },
    { name: 'neuer-ungesichert.eisenliste', text: serializeModel(dirtyNewer, at('2026-12-03T00:00:00.000Z')) },
    { name: 'aelter.eisenliste', text: serializeModel(staleFile, at('2026-12-02T00:00:00.000Z')) },
    { name: 'ohne-datum.eisenliste', text: serializeModel(noDateOther) },
    { name: 'Profil.eisenprofil', text: serializeProfile(prof) },
    { name: 'kaputt.eisenliste', text: '{ kaputt' },
    { name: 'alt.bprolist', text: BPRO },
    { name: 'neu-nochmals.eisenliste', text: serializeModel(brandNew, at('2026-12-02T00:00:00.000Z')) },
    { name: 'neu-spaeter.eisenliste', text: serializeModel(brandNewer, at('2026-12-03T00:00:00.000Z')) },
  ];
  const steps = await planImport(files, async (id) => known.get(id));
  const act = steps.map((s) => s.action).join(',');
  checks.push({ ok: act === 'neu,gleich,ersetzen,ersetzen,aelter,kopie,profil,fehler,neu,gleich,ersetzen', text: `Import: neu, gleich, neuer, älter, ohne Datum, Profil, kaputt, BenderPro, doppelt (${act})` });
  checks.push({ ok: !steps[2].keepCopy && steps[3].keepCopy, text: 'Import: neuere Datei ersetzt; ein Browser-Stand, der in keiner Datei liegt, bleibt als Kopie' });
  checks.push({ ok: steps[8].pruefen && !steps[0].pruefen && steps[7].error.length > 0 && steps[10].keepCopy === false, text: 'Import: BenderPro «bitte prüfen», Fehlertext bei kaputter Datei; derselbe Import zweimal: der spätere Stand gewinnt ohne Kopie' });
  checks.push({
    ok: importSummary(steps) === '2 importiert · 3 aktualisiert · 2 schon vorhanden · 1 im Browser neuer · 1 als Kopie · 1 Profil übersprungen · 1 nicht lesbar · 1 Browser-Stand als Kopie behalten',
    text: `Import: ein Bericht in einer Zeile («${importSummary(steps)}»)`,
  });
  checks.push({ ok: importSummary([]) === 'nichts importiert', text: 'Import: leer' });

  // ---------- Prüfrunde 4: ZIP tolerant, Prüfsumme, Datum je Eintrag, Namen ----------
  const z3 = await writeZip([['a.eisenliste', '{"a":1}', 0], ['b.eisenliste', 'x'.repeat(400), 0], ['c.eisenliste', '{"c":3}', 0]]);
  // in b (komprimiert, zweiter Eintrag) Bytes verändern
  const hurt = z3.slice();
  const bAt = (() => { for (let i = 0; i < hurt.length - 4; i++) if (hurt[i] === 0x50 && hurt[i + 1] === 0x4b && hurt[i + 2] === 3 && hurt[i + 3] === 4 && text(hurt.subarray(i + 30, i + 42)) === 'b.eisenliste') return i; return -1; })();
  for (let k = 0; k < 6; k++) hurt[bAt + 42 + k] ^= 0xff;
  const errs = [];
  const okMap = await readZip(hurt, { errors: errs });
  let strict = '';
  try { await readZip(hurt); } catch (error) { strict = error.message; }
  checks.push({ ok: bAt > 0 && okMap.size === 2 && okMap.has('a.eisenliste') && okMap.has('c.eisenliste') && errs.length === 1 && errs[0].name === 'b.eisenliste' && /beschädigt/.test(errs[0].error) && /b.eisenliste/.test(strict), text: 'ZIP: ein beschädigter Eintrag wird gemeldet, die anderen kommen trotzdem (Prüfsumme je Eintrag)' });
  const stored = await writeZip([['s.json', utf8('{"x":1}'), 0]]);
  const st2 = stored.slice();
  const sAt = st2.indexOf(0x7b, 30); // «{» im ungepackten Eintrag
  st2[sAt + 5] = 0x39; // {"x":9}
  const e2 = [];
  const m2 = await readZip(st2, { errors: e2 });
  checks.push({ ok: m2.size === 0 && e2.length === 1 && /Prüfsumme/.test(e2[0].error), text: 'ZIP: veränderter ungepackter Eintrag fällt an der Prüfsumme auf' });
  const when = new Date(2026, 10, 20, 14, 31, 10).getTime();
  const dated = await writeZip([['d.txt', 'd', when], ['e.txt', 'e', 0]]);
  const dv = new DataView(dated.buffer);
  const t0 = dv.getUint16(10, true);
  const d0 = dv.getUint16(12, true);
  checks.push({ ok: (d0 >> 9) + 1980 === 2026 && ((d0 >> 5) & 15) === 11 && (d0 & 31) === 20 && (t0 >> 11) === 14 && ((t0 >> 5) & 63) === 31, text: 'ZIP: jeder Eintrag trägt seine Zeit (Sicherung: letzte Änderung), ohne Zeit fest 1.1.2026' });
  const nfd = project('Haus ä');
  const nfc = project('Haus ä');
  const en = backupEntries([makeRecord({ model: nfd }), makeRecord({ model: nfc })]).map(([n]) => n);
  const longName = fileBaseName(project('x'.repeat(79) + '😀y'));
  checks.push({ ok: en[0] === 'Haus ä.eisenliste' && en[1] === 'Haus ä (2).eisenliste' && [...longName].length === 80 && longName.endsWith('😀'), text: 'Sicherung: Namen in NFC (ä einmal, nicht zweimal unsichtbar verschieden), gekürzt nach Zeichen' });
  const fromZip = await planImport([{ name: 'z.eisenliste', text: serializeModel(project('Aus ZIP')), zip: true }], () => undefined);
  checks.push({ ok: fromZip[0].action === 'neu' && fromZip[0].zip === true, text: 'Import aus einer Sicherung: als solcher markiert (gilt danach nicht als «als Datei gesichert»)' });

  // ---------- Offene Punkte: Datei ohne Datum nur einmal als Kopie ----------
  const nd = project('Ohne Datum 2');
  nd.projekt.listen[0].positionen.push(createPosition({ pos: 1, stk: 3 }));
  const ndCopy = copyModel(nd, 'aus Import');
  const ndOther = sanitizeModel(JSON.parse(JSON.stringify(nd)));
  ndOther.projekt.listen[0].positionen[0].stk = 4;
  const untitled = project('');
  const untitledCopy = copyModel(untitled, 'aus Import');
  checks.push({
    ok: contentKey(ndCopy) === contentKey(nd) && contentKey(ndOther) !== contentKey(nd) && contentKey(untitledCopy) === contentKey(untitled) && ndCopy.projekt.id !== nd.projekt.id,
    text: 'Import: eine Kopie «(aus Import)» hat denselben Inhalt wie die Datei (ohne id und Zusatz, auch ohne Objekt)',
  });
  const ndKnown = new Map([[nd.projekt.id, makeRecord({ model: sanitizeModel({ ...nd, projekt: { ...nd.projekt, objekt: 'Im Browser weiter' } }), geaendert: 100, saved: null })]]);
  const ndFile = { name: 'ohne-datum.eisenliste', text: serializeModel(nd) };
  const ndFirst = await planImport([ndFile], async (id) => ndKnown.get(id), { contentKnown: async () => false });
  const ndAgain = await planImport([ndFile], async (id) => ndKnown.get(id), { contentKnown: async (k) => k === contentKey(ndCopy) });
  const ndTwice = await planImport([ndFile, { ...ndFile, name: 'ohne-datum (2).eisenliste' }], async (id) => ndKnown.get(id));
  checks.push({
    ok: ndFirst[0].action === 'kopie' && ndAgain[0].action === 'gleich' && ndAgain[0].kopieDa === true && ndTwice.map((s) => s.action).join(',') === 'kopie,gleich' && ndTwice[1].kopieDa === true,
    text: 'Import: Datei ohne Datum wird einmal als Kopie angelegt; beim nächsten Import (oder doppelt im selben) übersprungen',
  });

  // ---------- Offene Punkte: Papierkorb in der Sicherung ----------
  const live = project('Im Browser');
  const gone = project('Weggeworfen');
  const goneAm = Date.parse('2026-11-30T12:00:00.000Z');
  const tEntries = backupEntries([makeRecord({ model: live, geaendert: 1000 })], { trash: [{ rec: makeRecord({ model: gone, geaendert: 2000 }), am: goneAm }], now: Date.parse('2026-12-05T08:00:00.000Z') });
  const tNames = tEntries.map(([n]) => n);
  const tInfo = tEntries.find(([n]) => n === BACKUP_INFO)[1];
  const tDates = backupTrashDates(tInfo);
  checks.push({
    ok: tNames.join('|') === `Im Browser.eisenliste|Papierkorb/Weggeworfen.eisenliste|${BACKUP_INFO}` && tDates[gone.projekt.id] === goneAm && !(live.projekt.id in tDates) && Object.keys(backupTrashDates('kaputt')).length === 0,
    text: 'Sicherung: Papierkorb im Unterordner «Papierkorb/», mit Löschdatum in der Übersicht',
  });
  checks.push({
    ok: inTrashDir('Papierkorb/a.eisenliste') && inTrashDir('Sicherung/papierkorb/a.eisenliste') && !inTrashDir('a.eisenliste') && !inTrashDir('Papierkorb.eisenliste') && !inTrashDir('x/Papierkorb.eisenliste'),
    text: 'Sicherung: Einträge im Ordner «Papierkorb» werden erkannt (auch eine Ebene tiefer), nicht am Dateinamen',
  });
  const tBack = await readZip(await writeZip(tEntries));
  const tFiles = [...tBack].filter(([n]) => n.endsWith('.eisenliste')).map(([n, bytes]) => ({ name: n, text: text(bytes), zip: true, trash: inTrashDir(n) }));
  const tEmpty = await planImport(tFiles, async () => undefined, { trashLookup: async () => undefined });
  const tHere = await planImport(tFiles, async (id) => (id === gone.projekt.id ? makeRecord({ model: gone }) : undefined), { trashLookup: async () => undefined });
  const tInBin = await planImport(tFiles, async () => undefined, { trashLookup: async (id) => (id === gone.projekt.id ? { am: 1 } : undefined) });
  checks.push({
    ok: tEmpty.map((s) => s.action).join(',') === 'neu,papierkorb' && tHere[1].action === 'gleich' && tInBin[1].action === 'gleich' && importSummary(tEmpty) === '1 importiert · 1 in den Papierkorb',
    text: `Wiederherstellen: Papierkorb der Sicherung kommt wieder in den Papierkorb, nur wenn es das Projekt hier nirgends gibt («${importSummary(tEmpty)}»)`,
  });

  // ---------- Prüfrunde 5 ----------
  // Nr. 2: mit Windows-Bordmitteln neu gepackt (Rückstrich im Pfad, Ordner der Sicherung mitgepackt)
  const bsMap = await readZip(await writeZip(tEntries.map(([n, data, ms]) => [`Eisenlister-Sicherung 2026-12-05\\${n.replace(/\//g, '\\')}`, data, ms])));
  const bsFiles = [...bsMap].filter(([n]) => n.endsWith('.eisenliste')).map(([n, bytes]) => ({ name: n.split('/').pop(), text: text(bytes), zip: true, trash: inTrashDir(n) }));
  const bsInfo = [...bsMap].find(([n]) => n.split('/').pop() === BACKUP_INFO);
  const bsPlan = await planImport(bsFiles, async () => undefined, { trashLookup: async () => undefined });
  checks.push({
    ok: bsPlan.map((s) => s.action).join(',') === 'neu,papierkorb' && bsFiles[1].name === 'Weggeworfen.eisenliste' && Boolean(bsInfo) && backupTrashDates(text(bsInfo[1]))[gone.projekt.id] === goneAm,
    text: 'Wiederherstellen: neu gepackte Sicherung mit «\\» im Pfad – Papierkorb und Übersicht werden erkannt',
  });

  // Nr. 3 und 7a: dasselbe Projekt lebend und im Papierkorb, der Papierkorb steht in der ZIP vorne (und ist neuer)
  const both = project('Lebend und im Papierkorb');
  const bothBin = sanitizeModel({ ...both, projekt: { ...both.projekt, objekt: 'Stand im Papierkorb' } });
  const bothPlan = await planImport([
    { name: 'Stand im Papierkorb.eisenliste', text: serializeModel(bothBin, at('2026-12-03T00:00:00.000Z')), zip: true, trash: true },
    { name: 'Lebend und im Papierkorb.eisenliste', text: serializeModel(both, at('2026-12-02T00:00:00.000Z')), zip: true },
  ], async () => undefined, { trashLookup: async () => undefined });
  checks.push({
    ok: bothPlan.map((s) => s.action).join(',') === 'gleich,neu' && bothPlan[0].papierkorbDa === true && !bothPlan[1].papierkorbDa && bothPlan[1].name === 'Lebend und im Papierkorb.eisenliste'
      && tHere[1].papierkorbDa === true && tInBin[1].papierkorbDa === true && importSummary(bothPlan) === '1 importiert · 1 aus dem Papierkorb der Sicherung nicht übernommen (gibt es hier)',
    text: `Wiederherstellen: lebende Projekte zuerst – ein Papierkorb-Eintrag ist nie der Vergleichsstand; eigener Text, wenn er nicht übernommen wird («${importSummary(bothPlan)}»)`,
  });

  // Nr. 5: langes Objekt – copyModel kürzt vor dem Zusatz; die Kopie gilt trotzdem als derselbe Inhalt
  const long = project('L'.repeat(195));
  const longCopy = copyModel(long, 'aus Import');
  checks.push({
    ok: longCopy.projekt.objekt.endsWith(' (aus Import)') && contentKey(longCopy) === contentKey(long) && contentKey(project('L'.repeat(186) + 'a')) !== contentKey(project('L'.repeat(186) + 'b')),
    text: 'Import: Datei ohne Datum mit langem Objekt wird nur einmal kopiert (Kopie und Datei gleich bis zur Länge der Kopie)',
  });

  // Nr. 4: als Datei gespeichert, aber mit einer Position im Editor, die noch nicht übernommen ist
  const dr = project('Mit Entwurf');
  const drWith = makeRecord({ model: dr, geaendert: Date.parse('2026-12-01T00:00:00.000Z'), saved: JSON.stringify(dr), draft: createPosition({ pos: 2, stk: 5 }), draftBase: '' });
  const drWithout = makeRecord({ ...drWith, draft: null, draftBase: null });
  const drFile = [{ name: 'Mit Entwurf.eisenliste', text: serializeModel(sanitizeModel({ ...dr, projekt: { ...dr.projekt, objekt: 'Mit Entwurf, neuer' } }), at('2026-12-03T00:00:00.000Z')) }];
  const drPlan = await planImport(drFile, async () => drWith);
  const drPlain = await planImport(drFile, async () => drWithout);
  checks.push({
    ok: drPlan[0].action === 'ersetzen' && drPlan[0].keepCopy === true && drPlain[0].action === 'ersetzen' && drPlain[0].keepCopy === false,
    text: 'Import: ein gespeicherter Satz mit offener Position im Editor gilt als ungesichert – der Browser-Stand bleibt als Kopie',
  });

  // Nr. 1: Team-Ordner – das Projekt liegt dort in einer Datei, im Browser gibt es keinen Satz
  const fo = project('Im Team-Ordner');
  fo.projekt.listen[0].positionen.push(createPosition({ pos: 1, stk: 3 }));
  const foNewer = sanitizeModel(JSON.parse(JSON.stringify(fo)));
  foNewer.projekt.listen[0].positionen[0].stk = 48;
  const foT = Date.parse('2026-12-03T00:00:00.000Z');
  let asked = 0;
  const inFolder = (model) => async (id) => {
    asked++;
    return id === model.projekt.id ? { json: JSON.stringify(sanitizeModel(model)), t: foT } : null;
  };
  const foFile = (iso, extra = {}) => [{ name: 'Im Team-Ordner.eisenliste', text: serializeModel(fo, iso ? at(iso) : null), zip: true, ...extra }];
  const none = async () => undefined;
  const fo1 = await planImport(foFile('2026-12-01T00:00:00.000Z'), none, { folderLookup: inFolder(fo) });
  const fo2 = await planImport(foFile('2026-12-01T00:00:00.000Z'), none, { folderLookup: inFolder(foNewer) });
  const fo3 = await planImport(foFile('2026-12-03T00:00:00.000Z'), none, { folderLookup: inFolder(foNewer) });
  const fo4 = await planImport(foFile(''), none, { folderLookup: inFolder(foNewer) });
  const fo5 = await planImport(foFile('2026-12-04T00:00:00.000Z'), none, { folderLookup: inFolder(foNewer) });
  const fo6 = await planImport(foFile('2026-12-04T00:00:00.000Z', { trash: true }), none, { trashLookup: none, folderLookup: inFolder(foNewer) });
  const fo7 = await planImport(foFile('2026-12-04T00:00:00.000Z'), none, { folderLookup: inFolder(project('Anderes')) });
  const asked1 = asked;
  const fo8 = await planImport(foFile('2026-12-04T00:00:00.000Z'), async () => makeRecord({ model: foNewer, geaendert: foT }), { folderLookup: inFolder(foNewer) });
  const foActs = [fo1, fo2, fo3, fo4, fo5, fo6, fo7, fo8].map((s) => s[0].action).join(',');
  checks.push({
    ok: foActs === 'gleich,ordner,ordner,ordner,neu,gleich,neu,ersetzen' && fo6[0].papierkorbDa === true && asked === asked1 && importSummary(fo2) === '1 im Team-Ordner neuer oder gleich (übersprungen)',
    text: `Wiederherstellen mit Team-Ordner: gleicher Inhalt, Ordnerdatei neuer, gleich alt oder Sicherung ohne Datum → übersprungen; nur ein neuerer Stand kommt (${foActs}; «${importSummary(fo2)}»)`,
  });
  return [{ title: 'Sicherung und Import', checks }];
}
