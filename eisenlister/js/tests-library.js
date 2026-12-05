// Tests Bibliothek im Browser (library.js, storage.js): Indexeintrag, Zähler rev, Übernahme aus älteren Fassungen.
// Die Prüfungen mit Speicher laufen nur ohne IndexedDB (Node, Rückfall auf den Arbeitsspeicher) – im Browser
// (tests.html) schrieben sie sonst in die echte Bibliothek.
import { createModel, sanitizeModel } from './model.js';
import { exampleModel } from './example.js';
import { modelHasContent, projectTitle, indexEntry, makeRecord, copyModel, recordSaved, loadIndex, migrate, pKey, iKey, dKey, INDEX_VERSION } from './library.js';
import { kvGet, kvList, kvSetMany, saveProject, storageLost } from './storage.js';

const example = () => sanitizeModel(exampleModel({ today: '05.12.2026' }));
const named = (objekt, extra = {}) => {
  const m = createModel();
  m.projekt.objekt = objekt;
  Object.assign(m.projekt, extra);
  return sanitizeModel(m);
};

async function clearMemory() {
  const all = await kvList('');
  await kvSetMany(all.map(({ key }) => [key, undefined]));
}

export async function testGroups() {
  const checks = [];

  // ---------- ohne Speicher ----------
  checks.push({ ok: !modelHasContent(createModel()) && modelHasContent(named('MFH Sonnenhalde')), text: 'Leeres Projekt kommt nicht in die Bibliothek, eines mit Objekt schon' });
  const ex = example();
  const rec = makeRecord({ model: ex, saved: JSON.stringify(ex), geaendert: 1000, geoeffnet: 2000 });
  const entry = indexEntry(rec);
  const kgSum = Math.round(entry.listen.reduce((s, l) => s + l.kg, 0) * 10) / 10;
  checks.push({
    ok: entry.iv === INDEX_VERSION && entry.id === ex.projekt.id && entry.listen.length === ex.projekt.listen.length && entry.kg > 0 && entry.kg === kgSum
      && entry.gesichert && entry.geaendert === 1000 && entry.geoeffnet === 2000 && entry.quelle === 'browser',
    text: 'Indexeintrag: je Liste Gewicht und Anzahl, Total, gesichert, Zeiten',
  });
  checks.push({ ok: entry.such.includes(String(ex.projekt.objekt).toLowerCase()) && entry.titel === projectTitle(ex, 0), text: 'Indexeintrag: Suchtext klein geschrieben, Titel wie unter «Zuletzt»' });
  checks.push({ ok: !indexEntry(makeRecord({ model: ex, saved: null })).gesichert && !recordSaved({ model: ex, saved: '{}' }), text: 'Nicht als Datei gesichert: gesichert = false' });
  const copy = copyModel(ex, 'Browser-Stand');
  checks.push({ ok: copy.projekt.id !== ex.projekt.id && copy.projekt.id.length === 36 && copy.projekt.objekt.endsWith('(Browser-Stand)') && ex.projekt.objekt && !ex.projekt.objekt.includes('Browser-Stand'), text: 'Kopie: neue volle UUID, Zusatz am Objekt, Original unverändert' });
  checks.push({ ok: createModel().projekt.id.length === 36, text: 'Neue Projekte bekommen die volle UUID (Schlüssel der Bibliothek und der Sperre)' });

  if (typeof indexedDB !== 'undefined') return [{ title: 'Bibliothek im Browser', checks }];

  // ---------- Zähler rev (Arbeitsspeicher) ----------
  await clearMemory();
  const a = named('Projekt A');
  const ra = makeRecord({ model: a, geaendert: 10 });
  const s1 = await saveProject(a.projekt.id, ra, indexEntry(ra), 0);
  const s2 = await saveProject(a.projekt.id, ra, indexEntry(ra), 1);
  const stale = await saveProject(a.projekt.id, { ...ra, model: named('Projekt A, anderer Tab', { id: a.projekt.id }) }, indexEntry(ra), 1);
  const stored = await kvGet(pKey(a.projekt.id));
  checks.push({ ok: s1.written && s1.rev === 1 && s2.written && s2.rev === 2, text: 'Sichern erhöht rev je Projekt' });
  checks.push({ ok: !stale.written && stale.conflict && stale.conflict.rev === 2 && stored.model.projekt.objekt === 'Projekt A' && stored.rev === 2, text: 'Veralteter Stand (rev passt nicht): nichts überschrieben, Konflikt gemeldet' });
  checks.push({ ok: (await kvGet(iKey(a.projekt.id))).rev === 2 && !s1.durable && !storageLost(), text: 'Index mit demselben rev; ohne Datenbank «nicht dauerhaft» (die App warnt)' });

  // ---------- Übernahme aus älteren Fassungen ----------
  await clearMemory();
  const A = named('Alt A');
  const A2 = sanitizeModel({ ...A, projekt: { ...A.projekt, objekt: 'Alt A, neuer' } });
  const B = named('Alt B');
  const C = createModel(); // leer
  const handle = { name: 'alt-a.eisenliste', kind: 'file' };
  await kvSetMany([
    ['arbeit', { model: A2, listIndex: 0, saved: null, at: 1000, draft: null }],
    ['zuletzt', [{ key: A.projekt.id, title: 'A', at: 500, model: A }, { key: B.projekt.id, title: 'B', at: 800, model: B, savedClean: true }, { key: C.projekt.id, at: 700, model: C }]],
    ['dateien', { [A.projekt.id]: { handle, name: handle.name, at: 900 } }],
  ]);
  const m1 = await migrate();
  const pa = await kvGet(pKey(A.projekt.id));
  const pb = await kvGet(pKey(B.projekt.id));
  checks.push({ ok: m1.neu === 2 && m1.offen === A.projekt.id && pa.model.projekt.objekt === 'Alt A, neuer' && pa.rev === 1 && !(await kvGet(pKey(C.projekt.id))), text: 'Übernahme: «arbeit» und «zuletzt» kommen in die Bibliothek (neuerer Stand gewinnt, leere nicht)' });
  checks.push({ ok: recordSaved(pb) && (await kvGet(iKey(B.projekt.id))).gesichert && (await kvGet(dKey(A.projekt.id))).name === 'alt-a.eisenliste' && (await kvGet('migriert-bis')) === 1000, text: 'Übernahme: «gesichert» bleibt, Datei-Verweis je Projekt, Marke migriert-bis' });
  const m2 = await migrate();
  checks.push({ ok: m2.neu === 0 && m2.ersetzt === 0 && m2.kopien === 0 && (await kvList('p:')).length === 2, text: 'Übernahme ein zweites Mal: nichts doppelt' });
  // ein alter Tab schreibt später weiter; kein neuer Tab hat A seither geändert → ersetzt
  const A3 = sanitizeModel({ ...A, projekt: { ...A.projekt, objekt: 'Alt A, aus altem Tab' } });
  await kvSetMany([['arbeit', { model: A3, listIndex: 0, saved: null, at: 2000 }]]);
  const m3 = await migrate();
  const pa3 = await kvGet(pKey(A.projekt.id));
  checks.push({ ok: m3.ersetzt === 1 && pa3.model.projekt.objekt === 'Alt A, aus altem Tab' && pa3.rev === 2, text: 'Alter Tab schreibt nach der Übernahme: ersetzt den unberührten Stand (rev +1)' });
  // jetzt arbeitet ein neuer Tab an A, danach schreibt der alte Tab nochmals → Kopie «älterer Tab»
  const edited = makeRecord({ ...pa3, model: sanitizeModel({ ...A3, projekt: { ...A3.projekt, objekt: 'A, neuer Tab' } }), geaendert: 3000 });
  await saveProject(A.projekt.id, edited, indexEntry(edited), 2);
  const A4 = sanitizeModel({ ...A, projekt: { ...A.projekt, objekt: 'A, alter Tab nochmals' } });
  await kvSetMany([['arbeit', { model: A4, listIndex: 0, saved: null, at: 4000 }]]);
  const m4 = await migrate();
  const all = (await kvList('p:')).map((e) => e.value.model.projekt.objekt);
  checks.push({ ok: m4.kopien === 1 && all.includes('A, neuer Tab') && all.some((o) => o.startsWith('A, alter Tab nochmals') && o.endsWith('(älterer Tab)')), text: 'Beide geändert: der Stand des neuen Tabs bleibt, der des alten wird Kopie «älterer Tab»' });

  // ---------- Index nachrechnen ----------
  await kvSetMany([[iKey(B.projekt.id), { iv: 0, id: B.projekt.id }]]);
  const idx = await loadIndex();
  const eb = idx.find((e) => e.id === B.projekt.id);
  checks.push({ ok: idx.length === 3 && eb && eb.iv === INDEX_VERSION && eb.objekt === 'Alt B' && (await kvGet(iKey(B.projekt.id))).iv === INDEX_VERSION, text: 'Index mit alter Version wird aus dem Satz neu gerechnet' });
  await clearMemory();
  return [{ title: 'Bibliothek im Browser', checks }];
}
