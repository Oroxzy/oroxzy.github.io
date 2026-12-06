// Tests Bibliothek im Browser (library.js, storage.js): Indexeintrag, Zähler rev, Übernahme aus älteren Fassungen.
// Die Prüfungen mit Speicher laufen nur ohne IndexedDB (Node, Rückfall auf den Arbeitsspeicher) – im Browser
// (tests.html) schrieben sie sonst in die echte Bibliothek.
import { createModel, sanitizeModel, createPosition } from './model.js';
import { exampleModel } from './example.js';
import { modelHasContent, projectTitle, indexEntry, makeRecord, copyModel, recordSaved, loadIndex, migrate, pKey, iKey, dKey, tKey, INDEX_VERSION, duplicateModel, trashProject, restoreProject, listTrash, deleteFromTrash, purgeTrash, getAnsicht, setAnsicht, mergeAnsicht, TRASH_DAYS, draftKey, draftPending, addToTrash } from './library.js';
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
  const dup = duplicateModel(ex);
  checks.push({ ok: dup.projekt.id !== ex.projekt.id && dup.projekt.objekt.endsWith('(Kopie)') && JSON.stringify(dup.projekt.listen) === JSON.stringify(ex.projekt.listen), text: 'Kopie: alles mit neuer id und «(Kopie)»' });
  const src = sanitizeModel(JSON.parse(JSON.stringify(ex)));
  src.projekt.listen[0].liefertermin = '12.01.2027';
  src.projekt.listen[0].beton = '12.5';
  src.projekt.listen[0].datum = '01.01.2020';
  src.projekt.adresse = 'Seestrasse 4';
  const tpl = duplicateModel(src, { vorlage: true });
  const l0 = tpl.projekt.listen[0];
  const d = new Date();
  const todayText = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
  checks.push({
    ok: tpl.projekt.id !== src.projekt.id && tpl.projekt.adresse === 'Seestrasse 4' && tpl.projekt.listen.length === src.projekt.listen.length
      && tpl.projekt.listen.every((l, i) => l.art === src.projekt.listen[i].art && l.bauteil === src.projekt.listen[i].bauteil && !l.positionen.length && !l.matten.length && !l.zubehoer.length && !l.revisionen.length && !l.listeNr && l.id !== src.projekt.listen[i].id)
      && l0.liefertermin === '' && l0.beton === '' && l0.datum === todayText && tpl.projekt.objekt.endsWith('(neu)'),
    text: 'Vorlage: Kopf und Listen (Art, Bauteil) ohne Positionen, Matten, Revisionen; Liefertermin und Beton leer, Datum heute',
  });

  // ---------- Position im Editor (Meldung nach der Sicherung) ----------
  const dm = named('Entwurf');
  dm.projekt.listen[0].positionen.push(createPosition({ pos: 1, stk: 5 }));
  const dp = dm.projekt.listen[0].positionen[0];
  const blank = { pos: 2, stk: 1, ds: 10, rolle: '', form: { schenkel: [] }, bemerkung: '' };
  checks.push({
    ok: !draftPending(makeRecord({ model: dm })) && !draftPending({ model: dm, draft: blank, draftBase: draftKey(blank) })
      && draftPending({ model: dm, draft: { ...blank, stk: 9 }, draftBase: draftKey(blank) })
      && !draftPending({ model: dm, draft: { ...dp }, editingId: dp.id }) && draftPending({ model: dm, draft: { ...dp, stk: 6 }, editingId: dp.id }),
    text: 'Sicherung: eine nicht übernommene Position im Editor wird erkannt (neue und geänderte), eine leere nicht',
  });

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

  // «arbeit» ohne Zeit (Fassung bis 202612051602): zählt als neuster Stand, kommt bei jeder Änderung wieder
  await clearMemory();
  const U = named('Ohne Zeit');
  const Uold = sanitizeModel({ ...U, projekt: { ...U.projekt, objekt: 'Ohne Zeit, älter' } });
  await kvSetMany([
    ['arbeit', { model: U, listIndex: 0, saved: null, draft: null }],
    ['zuletzt', [{ key: U.projekt.id, at: 500, model: Uold }, { key: B.projekt.id, at: 800, model: B }]],
  ]);
  const u1 = await migrate(5000);
  const pu = await kvGet(pKey(U.projekt.id));
  const ordered = (await loadIndex()).sort((x, y) => (y.geoeffnet || 0) - (x.geoeffnet || 0));
  checks.push({ ok: u1.offen === U.projekt.id && pu.model.projekt.objekt === 'Ohne Zeit' && pu.geoeffnet === 5000 && ordered[0].id === U.projekt.id, text: 'Übernahme: «arbeit» ohne Zeit gewinnt gegen «zuletzt» und steht zuoberst (Zeit = jetzt)' });
  const u2 = await migrate(6000);
  const U2 = sanitizeModel({ ...U, projekt: { ...U.projekt, objekt: 'Ohne Zeit, weiter' } });
  await kvSetMany([['arbeit', { model: U2, listIndex: 0, saved: null, draft: null }]]);
  const u3 = await migrate(7000);
  checks.push({ ok: u2.neu + u2.ersetzt + u2.kopien === 0 && u2.offen === null && u3.ersetzt === 1 && (await kvGet(pKey(U.projekt.id))).model.projekt.objekt === 'Ohne Zeit, weiter', text: 'Übernahme: «arbeit» ohne Zeit nur bei geändertem Inhalt nochmals (Fingerabdruck)' });

  // migriert-bis rückt wegen eines anderen Projekts vor: die Arbeit eines neuen Tabs wird trotzdem nicht ersetzt
  await clearMemory();
  const X = named('X');
  await kvSetMany([['zuletzt', [{ key: X.projekt.id, at: 100, model: X }]]]);
  await migrate(150);
  const px = await kvGet(pKey(X.projekt.id));
  const xNew = makeRecord({ ...px, model: sanitizeModel({ ...X, projekt: { ...X.projekt, objekt: 'X, neuer Tab' } }), geaendert: 200 });
  await saveProject(X.projekt.id, xNew, indexEntry(xNew), px.rev);
  const Y = named('Y');
  await kvSetMany([['zuletzt', [{ key: X.projekt.id, at: 100, model: X }, { key: Y.projekt.id, at: 300, model: Y }]]]);
  await migrate(350);
  await kvSetMany([['arbeit', { model: sanitizeModel({ ...X, projekt: { ...X.projekt, objekt: 'X, alter Tab' } }), listIndex: 0, at: 400 }]]);
  const x3 = await migrate(450);
  const xs = (await kvList('p:')).map((e) => e.value.model.projekt.objekt);
  checks.push({ ok: (await kvGet('migriert-bis')) === 400 && x3.kopien === 1 && x3.ersetzt === 0 && xs.includes('X, neuer Tab') && xs.some((o) => o.startsWith('X, alter Tab') && o.endsWith('(älterer Tab)')), text: 'Übernahme: ein vom neuen Tab gesicherter Satz wird nie ersetzt, auch wenn migriert-bis inzwischen jünger ist' });

  // Satz fehlt (Papierkorb in einem anderen Tab, Speicher geleert), der Tab erwartet aber ein rev
  const lost = await saveProject('fehlt-' + X.projekt.id, xNew, indexEntry(xNew), 3);
  checks.push({ ok: !lost.written && lost.missing === true && !lost.conflict && !(await kvGet(pKey('fehlt-' + X.projekt.id))), text: 'Sichern ohne Satz, aber mit erwartetem rev: nicht geschrieben, «missing» gemeldet (die App legt ihn neu an)' });

  // Index v2 hielt ältere, als Datei gespeicherte Projekte für ungesichert (rechnete nach dem Bereinigen)
  const raw = JSON.parse(JSON.stringify(named('Älter gespeichert')));
  delete raw.projekt.listen[0].status;
  delete raw.projekt.listen[0].abgabeStand;
  const rawRec = { ...makeRecord({ model: raw, saved: JSON.stringify(raw), geaendert: 10 }), rev: 1 };
  await kvSetMany([[pKey(raw.projekt.id), rawRec], [iKey(raw.projekt.id), { ...indexEntry(rawRec), iv: 2 }]]);
  const er = (await loadIndex()).find((e) => e.id === raw.projekt.id);
  checks.push({ ok: er && er.iv === INDEX_VERSION && er.gesichert === true && er.rev === 1, text: 'Index v3: «gesichert» aus dem ungekürzten Satz (älter gespeicherte Projekte gelten weiter als gesichert)' });

  // ---------- Papierkorb ----------
  await clearMemory();
  const T = named('In den Papierkorb');
  T.projekt.listen[0].positionen.push(createPosition({ pos: 1 }));
  const rt = makeRecord({ model: T, geaendert: 10, saved: null });
  await saveProject(T.projekt.id, rt, indexEntry(rt), 0);
  await kvSetMany([[dKey(T.projekt.id), { name: 'T.eisenliste', handle: { kind: 'file' } }]]);
  const gone = await trashProject(T.projekt.id, 1000);
  const tr = await listTrash();
  checks.push({
    ok: gone && !(await kvGet(pKey(T.projekt.id))) && !(await kvGet(iKey(T.projekt.id))) && !(await kvGet(dKey(T.projekt.id))) && (await loadIndex()).length === 0
      && tr.length === 1 && tr[0].id === T.projekt.id && tr[0].am === 1000 && !tr[0].gesichert && tr[0].objekt === 'In den Papierkorb',
    text: 'Papierkorb: Satz, Index und Datei-Verweis wandern nach t:<id>, die Übersicht zeigt das Projekt nicht mehr',
  });
  const back = await restoreProject(T.projekt.id);
  checks.push({ ok: back === T.projekt.id && (await kvGet(pKey(back))).model.projekt.listen[0].positionen.length === 1 && (await kvGet(dKey(back))).name === 'T.eisenliste' && (await loadIndex()).length === 1 && !(await kvGet(tKey(back))), text: 'Papierkorb: Wiederherstellen bringt alles zurück, samt Datei-Verweis' });
  await trashProject(T.projekt.id, 2000);
  const again = makeRecord({ model: named('Wieder importiert', { id: T.projekt.id }), geaendert: 20 });
  await saveProject(T.projekt.id, again, indexEntry(again), 0);
  const asCopy = await restoreProject(T.projekt.id);
  checks.push({ ok: asCopy && asCopy !== T.projekt.id && (await kvGet(pKey(T.projekt.id))).model.projekt.objekt === 'Wieder importiert' && (await kvGet(pKey(asCopy))).model.projekt.objekt.endsWith('(aus dem Papierkorb)'), text: 'Papierkorb: liegt unter der id inzwischen ein anderes Projekt, kommt das gelöschte als Kopie zurück' });
  await clearMemory();
  const now = 100 * 24 * 60 * 60 * 1000;
  const old = now - (TRASH_DAYS + 1) * 24 * 60 * 60 * 1000;
  const mk = async (objekt, isSaved, am) => {
    const m = named(objekt);
    const r = makeRecord({ model: m, saved: isSaved ? JSON.stringify(m) : null, geaendert: 5 });
    await saveProject(m.projekt.id, r, indexEntry(r), 0);
    await trashProject(m.projekt.id, am);
    return m.projekt.id;
  };
  await mk('Alt, als Datei gesichert', true, old);
  const keepUnsaved = await mk('Alt, nur im Browser', false, old);
  const keepRecent = await mk('Neu gelöscht', true, now - 1000);
  const purged = await purgeTrash(now);
  const left = (await listTrash()).map((t) => t.id).sort().join();
  checks.push({ ok: purged === 1 && left === [keepUnsaved, keepRecent].sort().join(), text: `Papierkorb: nach ${TRASH_DAYS} Tagen geht nur, was als Datei gesichert ist; was nur im Browser lag, bleibt` });
  await deleteFromTrash(keepUnsaved);
  checks.push({ ok: (await listTrash()).length === 1, text: 'Papierkorb: endgültig löschen' });

  // ---------- Marken ----------
  await setAnsicht('p1', { angeheftet: true });
  await setAnsicht('p2', { archiviert: true });
  const a1 = await setAnsicht('p1', { archiviert: true });
  checks.push({ ok: a1.p1.archiviert && !a1.p1.angeheftet && a1.p2.archiviert, text: 'Marken: Archivieren löst Anheften' });
  const a2 = await setAnsicht('p1', { angeheftet: true });
  const a3 = await setAnsicht('p2', { archiviert: false });
  checks.push({ ok: a2.p1.angeheftet && !a2.p1.archiviert && !a3.p2 && (await getAnsicht()).p1.angeheftet, text: 'Marken: Anheften holt aus dem Archiv; ohne Marke verschwindet der Eintrag' });
  await mergeAnsicht({ p3: { archiviert: true, angeheftet: false } });
  const a4 = await getAnsicht();
  checks.push({ ok: a4.p1.angeheftet && a4.p3.archiviert, text: 'Marken aus einer Sicherung kommen dazu, vorhandene bleiben' });
  // ---------- Papierkorb aus einer Sicherung ----------
  await clearMemory();
  const binRec = makeRecord({ model: named('Aus der Sicherung'), geaendert: 1000 });
  const binId = binRec.model.projekt.id;
  const added = await addToTrash(binRec, 5000);
  const addedTwice = await addToTrash(binRec, 6000);
  const binList = await listTrash();
  const liveRec = makeRecord({ model: named('Schon da') });
  await kvSetMany([[pKey(liveRec.model.projekt.id), liveRec]]);
  const notAdded = await addToTrash(liveRec, 5000);
  checks.push({
    ok: added && !addedTwice && !notAdded && binList.length === 1 && binList[0].id === binId && (await kvGet(tKey(binId))).am === 5000 && !(await kvGet(tKey(liveRec.model.projekt.id))),
    text: 'Papierkorb aus der Sicherung: kommt wieder hinein, mit Löschdatum; nicht doppelt und nicht, wenn das Projekt da ist',
  });
  // Prüfrunde 5: wiederhergestellt hat jeder Satz rev ≥ 1; Kopie mit langem Namen trägt den Zusatz; Matte im Editor
  await clearMemory();
  const r0 = makeRecord({ model: named('Ohne rev') });
  await kvSetMany([[pKey(r0.model.projekt.id), r0]]);
  await trashProject(r0.model.projekt.id);
  const rid = await restoreProject(r0.model.projekt.id);
  const restored = await kvGet(pKey(rid));
  const long = copyModel(named('X'.repeat(250)), 'aus Import');
  checks.push({ ok: rid === r0.model.projekt.id && restored.rev >= 1 && (await kvGet(iKey(rid))).rev >= 1 && long.projekt.objekt.endsWith(' (aus Import)') && long.projekt.objekt.length <= 200, text: 'Aus dem Papierkorb: Satz mit rev ≥ 1; Kopie eines langen Namens behält den Zusatz' });
  const mm = createModel();
  mm.projekt.listen[0].art = 'matten';
  const matModel = sanitizeModel(mm);
  const matRec = (mat) => ({ model: matModel, listIndex: 0, mat });
  // Vergleichsschlüssel wie im Matten-Editor (matten-ui.js)
  const matKeyT = (d) => JSON.stringify([d.pos || null, d.stk, d.art, d.katalog, d.typ, d.L, d.B, d.formatL, d.formatB, d.kgFormat, d.laengs, d.quer, d.bemerkung || '', d.biegung || null]);
  checks.push({
    ok: draftPending(matRec({ draft: { typ: 'K' }, editingId: null, base: matKeyT({ typ: 'Q' }) })) && !draftPending(matRec({ draft: { typ: 'Q' }, editingId: null, base: matKeyT({ typ: 'Q' }) })) && draftPending(matRec({ draft: { typ: 'Q' }, editingId: 'gibt-es-nicht' })),
    text: 'Entwurf im Editor: auch eine angefangene oder geänderte Matte zählt (Sicherung, Import)',
  });
  await clearMemory();
  return [{ title: 'Bibliothek im Browser', checks }];
}
