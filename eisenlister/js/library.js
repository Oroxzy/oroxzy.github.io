// Bibliothek der Projekte im Browser (ohne DOM). Je Projekt-id drei Schlüssel im Speicher (storage.js):
//   p:<id>  Satz { v, model, listIndex, draft, draftBase, editingId, mat, saved, basis, geaendert, geoeffnet, quelle, rev }
//           saved  = Modell-JSON beim letzten Speichern als Datei (gleich JSON des Modells = «gesichert»)
//           basis  = Modell-JSON beim Öffnen aus einer Datei bzw. beim letzten Speichern dorthin (Zusammenführen, Stufe 2)
//           rev    = Zähler; jedes Sichern erhöht ihn (saveProject prüft ihn, damit kein Tab still den anderen überschreibt)
//   i:<id>  Indexeintrag, aus dem Satz abgeleitet (indexEntry) – jederzeit neu rechenbar
//   d:<id>  Datei-Verweis { handle, name, expectId, modified, at }
// Leere Projekte kommen nicht hinein (sonst füllte jedes «Neu» die Bibliothek mit «Ohne Namen»).
import { sanitizeModel, newProjectId } from './model.js';
import { summarize } from './rebar-core.js';
import { summarizeMatten } from './matten.js';
import { kvGet, kvList, kvSetMany } from './storage.js';

export const RECORD_VERSION = 2;
export const INDEX_VERSION = 1;
export const pKey = (id) => `p:${id}`;
export const iKey = (id) => `i:${id}`;
export const dKey = (id) => `d:${id}`;

// hat das Projekt etwas, das man vermissen würde? (Objekt, mehrere Listen, Positionen, Matten, Zubehör, Listen-Kopf)
export function modelHasContent(model) {
  const p = model && model.projekt;
  if (!p) return false;
  return Boolean(p.objekt) || p.listen.length > 1
    || p.listen.some((l) => l.positionen.length > 0 || l.matten.length > 0 || l.zubehoer.length > 0 || Boolean(l.bauteil || l.listeNr));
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
    geaendert: src.geaendert || 0,
    geoeffnet: src.geoeffnet || 0,
    quelle: src.quelle || 'browser',
  };
}

// Kopie eines Modells als eigenes Projekt (neue id, Zusatz am Objekt), z. B. wenn zwei Stände nicht zusammenpassen
export function copyModel(model, suffix) {
  const m = sanitizeModel(JSON.parse(JSON.stringify(model)));
  m.projekt.id = newProjectId();
  m.projekt.objekt = `${m.projekt.objekt || projectTitle(m)} (${suffix})`.slice(0, 200);
  return m;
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
    const entry = { ...indexEntry({ ...rec, model: sanitizeModel(rec.model) }), rev: rec.rev };
    fix.push([iKey(value.id), entry]);
    out.push(entry);
  }
  if (fix.length) await kvSetMany(fix);
  return out;
}

// Übernahme aus den Schlüsseln älterer Fassungen (arbeit, zuletzt, dateien). Läuft bei jedem Start: Was nach der
// letzten Übernahme (migriert-bis) noch ein alter Tab geschrieben hat, kommt dazu – mit anderem Inhalt als der
// Bibliothekssatz, den seither ein neuer Tab geändert hat, als Kopie «älterer Tab», sonst ersetzt es ihn.
// Die alten Schlüssel bleiben stehen (alte Tabs arbeiten weiter damit). Ergebnis { neu, ersetzt, kopien, offen }:
// offen = id des Projekts aus «arbeit» (das zuletzt offene).
export async function migrate() {
  const [arbeit, zuletzt, dateien, mark] = await Promise.all([kvGet('arbeit'), kvGet('zuletzt'), kvGet('dateien'), kvGet('migriert-bis')]);
  const since = typeof mark === 'number' ? mark : -1;
  const sources = [];
  if (Array.isArray(zuletzt)) {
    for (const e of zuletzt) {
      if (!e || !e.model) continue;
      sources.push({ model: e.model, listIndex: e.listIndex, saved: e.savedClean ? 'clean' : null, at: e.at || 0 });
    }
  }
  if (arbeit && arbeit.model) {
    sources.push({ ...arbeit, at: arbeit.at || 0, arbeit: true });
  }
  const result = { neu: 0, ersetzt: 0, kopien: 0, offen: null };
  let newest = since;
  // je Projekt nur der neuste Stand (dasselbe Projekt kann in «arbeit» und «zuletzt» stehen)
  const byId = new Map();
  for (const s of sources) {
    if (s.at <= since) continue;
    newest = Math.max(newest, s.at);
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
    if (!prev || s.at >= prev.s.at) byId.set(id, { s, model });
  }
  const writes = [];
  for (const [id, { s, model }] of byId) {
    const json = JSON.stringify(model);
    let saved = null;
    if (s.saved === 'clean') saved = json;
    else if (typeof s.saved === 'string') {
      try { saved = JSON.stringify(sanitizeModel(JSON.parse(s.saved))); } catch { saved = null; }
    }
    const rec = makeRecord({
      model,
      listIndex: s.listIndex,
      draft: s.arbeit && s.draft && s.draft.form ? s.draft : null,
      draftBase: s.arbeit ? s.draftBase : null,
      editingId: s.arbeit ? s.editingId : null,
      mat: s.arbeit ? s.mat : null,
      saved,
      geaendert: s.at,
      geoeffnet: s.at,
    });
    const old = await kvGet(pKey(id));
    if (!old || !old.model) {
      writes.push([pKey(id), { ...rec, rev: 1 }], [iKey(id), { ...indexEntry(rec), rev: 1 }]);
      result.neu++;
      continue;
    }
    if (JSON.stringify(sanitizeModel(old.model)) === json) continue;
    if ((old.geaendert || 0) <= since) {
      // seit der letzten Übernahme hat kein neuer Tab daran gearbeitet: der Stand des alten Tabs ist der neuere
      const rev = (old.rev || 0) + 1;
      writes.push([pKey(id), { ...rec, rev }], [iKey(id), { ...indexEntry(rec), rev }]);
      result.ersetzt++;
    } else {
      const copy = copyModel(model, 'älterer Tab');
      const crec = makeRecord({ ...rec, model: copy, saved: null });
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
  if (writes.length) await kvSetMany(writes, { strict: true });
  return result;
}
