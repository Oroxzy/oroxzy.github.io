// Tests Sicherung (.zip) und Import mehrerer Dateien (backup.js)
import { createModel, createPosition, sanitizeModel } from './model.js';
import { makeRecord } from './library.js';
import { serializeModel, serializeProfile, createProfile, parseFile } from './files.js';
import { writeZip, readZip, text } from './zip.js';
import { backupEntries, backupMarks, backupName, planImport, importSummary, importKind, BACKUP_INFO } from './backup.js';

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
  return [{ title: 'Sicherung und Import', checks }];
}
