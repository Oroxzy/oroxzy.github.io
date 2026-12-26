// Bibliothek der Projekte im Browser (ohne DOM). Je Projekt-id drei Schlüssel im Speicher (storage.js):
//   p:<id>  Satz { v, model, listIndex, draft, draftBase, editingId, mat, saved, basis, geaendert, geoeffnet, quelle, rev }
//           saved  = Modell-JSON beim letzten Speichern als Datei (gleich JSON des Modells = «gesichert»)
//           basis  = Modell-JSON beim Öffnen aus einer Datei bzw. beim letzten Speichern dorthin (Zusammenführen, Stufe 2)
//           anker  = Fingerabdruck des Dateistands, von dem die Basis stammt (Abstammung, meta.kette in der Datei)
//           rev    = Zähler; jedes Sichern erhöht ihn (saveProject prüft ihn, damit kein Tab still den anderen überschreibt)
//   i:<id>  Indexeintrag, aus dem Satz abgeleitet (indexEntry) – jederzeit neu rechenbar
//   d:<id>  Datei-Verweis { handle, name, expectId, modified, at, folder }
//   t:<id>  Papierkorb { rec, index, datei, am }: die drei Schlüssel oben, beim Löschen hierher verschoben
//   ansicht Marken dieses Browsers je Projekt-id { archiviert, angeheftet, still } (gehören nicht ins Projekt, die Datei
//           bleibt unverändert; gelten für Projekte im Browser und im Team-Ordner gleich)
// Leere Projekte kommen nicht hinein (sonst füllte jedes «Neu» die Bibliothek mit «Ohne Namen»).
import { sanitizeModel, sanitizePosition, newProjectId, createListe } from './model.js';
import { summarize } from './rebar-core.js';
import { rohAktiv, rohText } from './inputs.js';
import { summarizeMatten, sanitizeMatte } from './matten.js';
import { kvGet, kvList, kvSetMany, kvUpdate, storageOk } from './storage.js';

// geschrieben? Ohne Datenbank (nur Arbeitsspeicher dieses Tabs) gilt das Schreiben dort als gelungen – die App warnt
// dann ohnehin, dass nichts dauerhaft ist
const wrote = async (entries) => (await kvSetMany(entries, { strict: true })) || !(await storageOk());
import { changedSinceIssue, textHash } from './revision.js';

export const RECORD_VERSION = 2;
// 2: je Liste Status, Abgabedatum, Liefertermin und «seit der Abgabe geändert» (ältere Einträge baut loadIndex neu)
// 3: Listendatum (Bezug für einen Liefertermin ohne Jahr); «gesichert» aus dem ungekürzten Satz (v2 rechnete es nach
//    dem Bereinigen und hielt darum jedes ältere, als Datei gespeicherte Projekt für ungesichert)
export const INDEX_VERSION = 3;
export const pKey = (id) => `p:${id}`;
export const iKey = (id) => `i:${id}`;
export const dKey = (id) => `d:${id}`;
export const tKey = (id) => `t:${id}`;
export const TRASH_DAYS = 30;

// hat das Projekt etwas, das man vermissen würde? Alles, was jemand getippt hat: Objekt, Adresse, Unternehmer,
// mehrere Listen, Positionen, Matten, Zubehör, Revisionen und der Listenkopf (der Verfasser kommt aus dem Profil, das
// Datum von selbst – die zählen nicht)
export function modelHasContent(model) {
  const p = model && model.projekt;
  if (!p) return false;
  return Boolean(p.objekt || p.adresse || p.unternehmer) || p.listen.length > 1
    || p.listen.some((l) => l.positionen.length > 0 || l.matten.length > 0 || l.zubehoer.length > 0 || (l.revisionen || []).length > 0
      || Boolean(l.bauteil || l.listeNr || l.planNr || l.liefertermin || l.bemerkung || l.gez || l.gepr || l.beton));
}

// Titel für «Zuletzt»: Listen-Nr. und Objekt (bzw. Bauteil) der offenen Liste, sonst die Anzahl Positionen
export function projectTitle(model, listIndex = 0) {
  const listen = model.projekt.listen;
  const n = listen.length;
  const l = listen[Number.isInteger(listIndex) && listIndex > 0 && listIndex < n ? listIndex : 0];
  const count = l.art === 'matten' ? `${l.matten.length} Matten` : `${l.positionen.length} Positionen`;
  return ([l.listeNr, model.projekt.objekt || l.bauteil].filter(Boolean).join(' ') || count) + (n > 1 ? ` · ${n} Listen` : '');
}

// steht der Satz so in einer Datei?
export const recordSaved = (rec) => Boolean(rec && typeof rec.saved === 'string' && rec.saved === JSON.stringify(rec.model));

const listKg = (l) => {
  try {
    return (l.art === 'matten' ? summarizeMatten(l) : summarize(l)).totalKg || 0;
  } catch {
    return 0;
  }
};
const round1 = (x) => Math.round(x * 10) / 10;

// kleiner Indexeintrag zu einem Satz (Gewicht je Liste, Suchtext); höchstens 50 Listen
export function indexEntry(rec) {
  const m = rec.model;
  const p = m.projekt;
  const listen = p.listen.slice(0, 50).map((l) => ({
    nr: l.listeNr || '',
    plan: l.planNr || '',
    bauteil: l.bauteil || '',
    rev: l.rev || '',
    art: l.art === 'matten' ? 'matten' : 'staebe',
    kg: round1(listKg(l)),
    n: l.art === 'matten' ? l.matten.length : l.positionen.length,
    status: l.status === 'abgegeben' ? 'abgegeben' : '',
    ab: l.abgegebenAm || '',
    termin: l.liefertermin || '',
    datum: l.datum || '',
    nachAbgabe: changedSinceIssue(l),
  }));
  const such = [p.objekt, p.adresse, p.unternehmer, ...listen.flatMap((l) => [l.nr, l.plan, l.bauteil])].filter(Boolean).join(' ').toLowerCase();
  return {
    iv: INDEX_VERSION,
    id: p.id,
    titel: projectTitle(m, rec.listIndex),
    objekt: p.objekt || '',
    unternehmer: p.unternehmer || '',
    listen,
    nListen: p.listen.length,
    kg: round1(listen.reduce((s, l) => s + l.kg, 0)),
    geaendert: rec.geaendert || 0,
    geoeffnet: rec.geoeffnet || 0,
    gesichert: recordSaved(rec),
    quelle: rec.quelle || 'browser',
    such,
  };
}

// Vergleichsform einer Position im Editor (Entwurf): Pos., Stück, Ø, Rolle, Form, Bemerkung; eine ungültige Eingabe
// im Stk.-Feld (stkText) zählt als Änderung – nur dann angehängt, damit gesicherte Vergleichsstände gleich bleiben
export const draftKey = (d) => {
  const p = sanitizePosition({ ...d, id: 'x', pos: d.pos || 1 });
  const key = [d.pos || null, p.stk, p.ds, p.rolle, p.form.schenkel, p.bemerkung];
  if (typeof d.stkText === 'string') key.push(d.stkText);
  const roh = rohAktiv(d); // ungültige Eingaben der übrigen Felder (E-2) zählen ebenso
  if (roh.length) key.push(roh.map((k) => [k, rohText(d, k)]));
  return JSON.stringify(key);
};

// Vergleichsform einer Matte im Editor (wie key in matten-ui.js)
const matKey = (d) => JSON.stringify([d.pos || null, d.stk, d.art, d.katalog, d.typ, d.L, d.B, d.formatL, d.formatB, d.kgFormat, d.laengs, d.quer, d.bemerkung || '', d.biegung || null]);

// hat der Satz eine Position oder Matte im Editor, die noch nicht übernommen ist? (wie draftDirty und matUi.dirty in
// app.js)
export function draftPending(rec) {
  if (!rec || !rec.model) return false;
  const l = rec.model.projekt && rec.model.projekt.listen && rec.model.projekt.listen[rec.listIndex || 0];
  const mat = rec.mat;
  if (mat && mat.draft && typeof mat.draft === 'object' && l && l.art === 'matten') {
    try {
      if (mat.editingId) {
        const m = (l.matten || []).find((x) => x.id === mat.editingId);
        if (!m || matKey(sanitizeMatte(mat.draft)) !== matKey(m)) return true;
      } else if (typeof mat.base === 'string' && matKey(mat.draft) !== mat.base) return true;
    } catch { /* unlesbar: zählt nicht */ }
  }
  if (!rec.draft) return false;
  try {
    if (rec.editingId) {
      const l = rec.model.projekt.listen[rec.listIndex || 0];
      const p = l && (l.positionen || []).find((x) => x.id === rec.editingId);
      return !p || draftKey(rec.draft) !== draftKey(p);
    }
    return typeof rec.draftBase === 'string' && draftKey(rec.draft) !== rec.draftBase;
  } catch {
    return false;
  }
}

// Satz aus einem Arbeitsstand; fehlende Teile leer
export function makeRecord(src) {
  return {
    v: RECORD_VERSION,
    model: src.model,
    listIndex: Number.isInteger(src.listIndex) ? src.listIndex : 0,
    draft: src.draft || null,
    draftBase: typeof src.draftBase === 'string' ? src.draftBase : null,
    editingId: src.editingId || null,
    mat: src.mat || null,
    saved: typeof src.saved === 'string' ? src.saved : null,
    basis: typeof src.basis === 'string' ? src.basis : null,
    anker: typeof src.anker === 'string' ? src.anker : null,
    geaendert: src.geaendert || 0,
    geoeffnet: src.geoeffnet || 0,
    quelle: src.quelle || 'browser',
  };
}

// Kopie eines Modells als eigenes Projekt (neue id, Zusatz am Objekt), z. B. wenn zwei Stände nicht zusammenpassen
export function copyModel(model, suffix) {
  const m = sanitizeModel(JSON.parse(JSON.stringify(model)));
  m.projekt.id = newProjectId();
  // zuerst kürzen, dann den Zusatz anhängen: sonst fehlte er bei langen Namen (und der Import erkennt die Kopie nicht)
  const add = ` (${suffix})`;
  m.projekt.objekt = `${String(m.projekt.objekt || projectTitle(m)).slice(0, Math.max(0, 200 - add.length))}${add}`;
  return m;
}

// «Kopie» (alles, neue id, «(Kopie)») oder «Vorlage» für ein neues Projekt: Kopf und Listen (Art, Bauteil, Sorte,
// gezeichnet/geprüft) ohne Positionen, Matten, Zubehör und Revisionen; Listen-/Plan-Nr., Liefertermin und Beton leer,
// Datum heute
export function duplicateModel(model, { vorlage = false } = {}) {
  if (!vorlage) return copyModel(model, 'Kopie');
  const src = sanitizeModel(JSON.parse(JSON.stringify(model)));
  const p = src.projekt;
  const m = sanitizeModel({
    ...src,
    projekt: {
      ...p,
      id: newProjectId(),
      objekt: `${p.objekt || projectTitle(src)} (neu)`.slice(0, 200),
      listen: p.listen.map((l) => createListe({ art: l.art, bauteil: l.bauteil, sorte: l.sorte, gez: l.gez, gepr: l.gepr })),
    },
  });
  return m;
}

// ---------- Papierkorb ----------
// Projekt in den Papierkorb: Satz, Indexeintrag und Datei-Verweis wandern in einer Transaktion nach t:<id>.
// Ergebnis true, wenn es das Projekt gab und das Verschieben geschrieben ist
export async function trashProject(id, now = Date.now()) {
  const [rec, index, datei] = await Promise.all([kvGet(pKey(id)), kvGet(iKey(id)), kvGet(dKey(id))]);
  if (!rec || !rec.model) return false;
  return wrote([[tKey(id), { rec, index: index || null, datei: datei || null, am: now }], [pKey(id), undefined], [iKey(id), undefined], [dKey(id), undefined]]);
}

// zurückholen; liegt unter der id inzwischen ein anderes Projekt (wieder importiert), kommt es als Kopie zurück.
// Ergebnis: id des wiederhergestellten Projekts (oder null, auch wenn sich nichts schreiben liess). Jeder Satz in p:
// hat rev ≥ 1 (rev 0 hiesse «gibt es noch nicht» – ein Tab, der das glaubt, schriebe sonst ohne Konflikt darüber)
export async function restoreProject(id) {
  const t = await kvGet(tKey(id));
  if (!t || !t.rec || !t.rec.model) return null;
  if (await kvGet(pKey(id))) {
    const model = copyModel(t.rec.model, 'aus dem Papierkorb');
    const rec = makeRecord({ ...t.rec, model, saved: null, basis: null, quelle: 'browser' });
    const nid = model.projekt.id;
    const ok = await wrote([[pKey(nid), { ...rec, rev: 1 }], [iKey(nid), { ...indexEntry(rec), rev: 1 }], [tKey(id), undefined]]);
    return ok ? nid : null;
  }
  const rev = Math.max(1, t.rec.rev || 0);
  const rec = { ...t.rec, rev };
  const index = { ...(t.index && t.index.iv === INDEX_VERSION ? t.index : rebuiltEntry(rec)), rev };
  const writes = [[pKey(id), rec], [iKey(id), index], [tKey(id), undefined]];
  if (t.datei) writes.push([dKey(id), t.datei]);
  return (await wrote(writes)) ? id : null;
}

// Inhalt des Papierkorbs, zuletzt gelöschte zuerst: [{ id, titel, objekt, am, gesichert, quelle, kg, nListen }]
export async function listTrash() {
  const rows = await kvList('t:');
  return rows
    .filter(({ value }) => value && value.rec && value.rec.model)
    .map(({ key, value }) => {
      const e = value.index || {};
      return { id: key.slice(2), titel: e.titel || projectTitle(sanitizeModel(value.rec.model)), objekt: e.objekt || '', am: value.am || 0, gesichert: recordSaved(value.rec), quelle: value.rec.quelle || 'browser', kg: e.kg || 0, nListen: e.nListen || 0 };
    })
    .sort((a, b) => b.am - a.am);
}

// Projekt aus einer Sicherung direkt in den Papierkorb (es lag dort beim Sichern). Nur, wenn es die id hier weder in
// der Bibliothek noch im Papierkorb gibt. Ergebnis true, wenn geschrieben
export async function addToTrash(rec, am = Date.now()) {
  const id = rec && rec.model && rec.model.projekt && rec.model.projekt.id;
  if (!id) return false;
  const [p, t] = await Promise.all([kvGet(pKey(id)), kvGet(tKey(id))]);
  if (p || t) return false;
  return wrote([[tKey(id), { rec, index: indexEntry(rec), datei: null, am }]]);
}

// endgültig löschen
export async function deleteFromTrash(id) {
  await kvSetMany([[tKey(id), undefined]], { strict: true });
}

// Papierkorb aufräumen: nach 30 Tagen nur, was als Datei gesichert ist – was nur im Browser lag, bleibt, bis man es
// von Hand endgültig löscht. Ergebnis: Anzahl gelöschter Projekte
export async function purgeTrash(now = Date.now()) {
  const old = (await listTrash()).filter((t) => t.gesichert && now - t.am > TRASH_DAYS * 24 * 60 * 60 * 1000);
  if (old.length) await kvSetMany(old.map((t) => [tKey(t.id), undefined]), { strict: true });
  return old.length;
}

// ---------- Marken (Archiv, Anheften) ----------
export async function getAnsicht() {
  const a = await kvGet('ansicht');
  return a && typeof a === 'object' ? a : {};
}

// Marken eines Projekts ändern (patch { archiviert?, angeheftet?, still? }); archiviert löst angeheftet; still = kein
// Vorschlag «archivieren?» mehr. Ergebnis: alle Marken
export async function setAnsicht(id, patch) {
  return setAnsichtMany([id], patch);
}

function markPatch(all, id, patch) {
  const m = { ...(all[id] || {}), ...patch };
  if (patch.angeheftet) m.archiviert = false;
  if (m.archiviert) m.angeheftet = false;
  if (m.archiviert || m.angeheftet || m.still) all[id] = { archiviert: Boolean(m.archiviert), angeheftet: Boolean(m.angeheftet), ...(m.still ? { still: true } : {}) };
  else delete all[id];
}

// dieselbe Änderung für viele Projekte in einem Schritt (z. B. «4 Projekte archivieren»)
export async function setAnsichtMany(ids, patch) {
  const next = await kvUpdate('ansicht', (old) => {
    const all = old && typeof old === 'object' ? { ...old } : {};
    for (const id of ids) markPatch(all, id, patch);
    return all;
  });
  return next && typeof next === 'object' ? next : getAnsicht();
}

// Marken vieler Projekte auf einmal setzen (Wiederherstellen einer Sicherung); vorhandene bleiben
export async function mergeAnsicht(marks) {
  return kvUpdate('ansicht', (old) => ({ ...(old && typeof old === 'object' ? old : {}), ...marks }));
}

// Indexeintrag eines Satzes aus einer älteren Fassung neu rechnen: Inhalt bereinigt (neue Felder), «gesichert» aber
// aus dem Satz, wie er ist (saved und model stammen aus derselben Fassung; bereinigt wären sie verschieden)
function rebuiltEntry(rec) {
  return { ...indexEntry({ ...rec, model: sanitizeModel(rec.model) }), gesichert: recordSaved(rec), rev: rec.rev };
}

// ganzer Index: Einträge mit alter Indexversion aus dem Satz neu rechnen (Formatänderung kostet so nie Daten)
export async function loadIndex() {
  const rows = await kvList('i:');
  const out = [];
  const fix = [];
  for (const { value } of rows) {
    if (!value || !value.id) continue;
    if (value.iv === INDEX_VERSION) { out.push(value); continue; }
    const rec = await kvGet(pKey(value.id));
    if (!rec || !rec.model) continue;
    const entry = rebuiltEntry(rec);
    fix.push([iKey(value.id), entry]);
    out.push(entry);
  }
  if (fix.length) await kvSetMany(fix);
  return out;
}

// Übernahme aus den Schlüsseln älterer Fassungen (arbeit, zuletzt, dateien). Läuft bei jedem Start: Was nach der
// letzten Übernahme noch ein alter Tab geschrieben hat, kommt dazu. Die alten Schlüssel bleiben stehen (alte Tabs
// arbeiten weiter damit).
// - «zuletzt» und «dateien» tragen eine Zeit (at): neu ist, was nach migriert-bis geschrieben wurde.
// - «arbeit» ist der zuletzt offene Stand eines alten Tabs. Mit Zeit wie oben; die Fassung bis 202612051602 schrieb
//   keine Zeit – dann zählt der Inhalt (Fingerabdruck in migriert-arbeit), und der Stand gilt als der neuste.
// Ein übernommener Satz trägt ausAltemTab; sichert ihn ein neuer Tab, fällt die Marke weg. Ersetzt wird ein Satz der
// Bibliothek nur, solange er noch so aus der Übernahme stammt – sonst kommt der Stand des alten Tabs als Kopie
// «älterer Tab» dazu. Ergebnis { neu, ersetzt, kopien, offen }: offen = id des Projekts aus «arbeit».
export async function migrate(now = Date.now()) {
  const [arbeit, zuletzt, dateien, mark, markArbeit] = await Promise.all([kvGet('arbeit'), kvGet('zuletzt'), kvGet('dateien'), kvGet('migriert-bis'), kvGet('migriert-arbeit')]);
  const since = typeof mark === 'number' ? mark : -1;
  const sources = [];
  if (Array.isArray(zuletzt)) {
    for (const e of zuletzt) {
      if (!e || !e.model || !((e.at || 0) > since)) continue;
      // Zeit in der Zukunft (Uhr zurückgestellt): als jetzt
      sources.push({ model: e.model, listIndex: e.listIndex, saved: e.savedClean ? 'clean' : null, at: Math.min(e.at || 0, now) });
    }
  }
  let arbeitSig = null;
  if (arbeit && arbeit.model) {
    const timed = typeof arbeit.at === 'number' && arbeit.at > 0;
    arbeitSig = textHash(JSON.stringify([arbeit.model, arbeit.listIndex || 0, arbeit.draft || null]));
    // ohne Zeit und ohne Fingerabdruck, aber schon einmal übernommen (erste Fassung dieser Übernahme kannte den
    // Fingerabdruck nicht): dieses «arbeit» ist damals mitgekommen – nur den Fingerabdruck merken, nicht als neusten
    // Stand nochmals bringen
    const seen = !timed && markArbeit === undefined && since >= 0;
    if (!seen && (timed ? arbeit.at > since : arbeitSig !== markArbeit)) sources.push({ ...arbeit, at: timed ? Math.min(arbeit.at, now) : now, arbeit: true });
  }
  const result = { neu: 0, ersetzt: 0, kopien: 0, offen: null };
  let newest = since;
  // je Projekt nur der neuste Stand (dasselbe Projekt kann in «arbeit» und «zuletzt» stehen)
  const byId = new Map();
  for (const s of sources) {
    if (s.at <= now) newest = Math.max(newest, s.at);
    let model;
    try {
      model = sanitizeModel(s.model);
    } catch {
      continue;
    }
    if (!modelHasContent(model)) continue;
    const id = model.projekt.id;
    if (s.arbeit) result.offen = id;
    const prev = byId.get(id);
    if (!prev || s.at > prev.s.at || (s.at === prev.s.at && s.arbeit)) byId.set(id, { s, model });
  }
  const writes = [];
  // Inhalt aller Sätze (ohne id und Zusatz «(älterer Tab)»): eine gleiche Kopie gibt es schon – nicht nochmals anlegen
  let contents = null;
  const plain = (m) => JSON.stringify({ ...m, projekt: { ...m.projekt, id: '', objekt: String(m.projekt.objekt || '').replace(/ \(älterer Tab\)$/, '') } });
  const copyExists = async (m) => {
    if (!contents) {
      contents = new Set();
      for (const { value } of await kvList('p:')) {
        try { if (value && value.model) contents.add(plain(sanitizeModel(value.model))); } catch { /* kaputt */ }
      }
    }
    return contents.has(plain(m));
  };
  for (const [id, { s, model }] of byId) {
    const json = JSON.stringify(model);
    let saved = null;
    if (s.saved === 'clean') saved = json;
    else if (typeof s.saved === 'string') {
      try { saved = JSON.stringify(sanitizeModel(JSON.parse(s.saved))); } catch { saved = null; }
    }
    const rec = {
      ...makeRecord({
        model,
        listIndex: s.listIndex,
        draft: s.arbeit && s.draft && s.draft.form ? s.draft : null,
        draftBase: s.arbeit ? s.draftBase : null,
        editingId: s.arbeit ? s.editingId : null,
        mat: s.arbeit ? s.mat : null,
        saved,
        geaendert: s.at,
        geoeffnet: s.at,
      }),
      ausAltemTab: true,
    };
    const old = await kvGet(pKey(id));
    if (!old || !old.model) {
      writes.push([pKey(id), { ...rec, rev: 1 }], [iKey(id), { ...indexEntry(rec), rev: 1 }]);
      result.neu++;
      continue;
    }
    if (JSON.stringify(sanitizeModel(old.model)) === json) continue;
    // stammt der Satz noch aus einer Übernahme (kein neuer Tab hat ihn seither gesichert)? Sätze aus der ersten
    // Fassung dieser Übernahme tragen die Marke nicht: dort heisst «unberührt» rev 1 und nicht jünger als migriert-bis
    const untouched = old.ausAltemTab === true || ((old.rev || 0) === 1 && (old.geaendert || 0) <= since);
    if (untouched) {
      const rev = (old.rev || 0) + 1;
      writes.push([pKey(id), { ...rec, rev }], [iKey(id), { ...indexEntry(rec), rev }]);
      result.ersetzt++;
    } else {
      if (await copyExists(model)) continue;
      const copy = copyModel(model, 'älterer Tab');
      const crec = { ...makeRecord({ ...rec, model: copy, saved: null }), ausAltemTab: true };
      writes.push([pKey(copy.projekt.id), { ...crec, rev: 1 }], [iKey(copy.projekt.id), { ...indexEntry(crec), rev: 1 }]);
      if (result.offen === id) result.offen = copy.projekt.id;
      result.kopien++;
    }
  }
  // Datei-Verweise: je Projekt ein eigener Schlüssel (vorher eine Liste mit höchstens 30)
  if (dateien && typeof dateien === 'object') {
    for (const [id, e] of Object.entries(dateien)) {
      if (!e || !e.handle || (e.at || 0) <= since) continue;
      newest = Math.max(newest, e.at || 0);
      if (!(await kvGet(dKey(id)))) writes.push([dKey(id), e]);
    }
  }
  if (newest > since) writes.push(['migriert-bis', newest]);
  if (arbeitSig && arbeitSig !== markArbeit) writes.push(['migriert-arbeit', arbeitSig]);
  if (writes.length) await kvSetMany(writes, { strict: true });
  return result;
}
