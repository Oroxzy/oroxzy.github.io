// Speicher im Browser für Eisenlister Web: IndexedDB «eisenlister», ein Schlüssel-Wert-Speicher.
//   arbeit    laufende Arbeit (Modell, Entwurf der Position) – wird bei jeder Änderung gesichert (saveWork)
//   arbeit-id Projekt-id unter «arbeit» (klein, damit der Autosave nicht jedes Mal das ganze Projekt lesen muss)
//   zuletzt   die letzten Projekte: 6, dazu alle ungesicherten (die fallen nie weg)
//   dateien   Datei-Verweise je Projekt-id (Strg+S schreibt in dieselbe Datei)
//   profil    Firmenkopf, Logo, Excel-Vorlagen, Lieblingsformen
// Alle Apps unter oroxzy.github.io teilen sich Speicherplatz und localStorage: darum eine eigene Datenbank und
// Schlüssel mit Präfix «eisenlister-», nie localStorage.clear(). Safari löscht Daten nach 7 Tagen ohne Besuch –
// die Datei (.eisenliste / .eisenprofil) ist die eigentliche Sicherung.
// Später kann ein Konto (z. B. Supabase) dieselben Funktionen anbieten; die App spricht nur diese Schnittstelle an.

const DB = 'eisenlister';
const STORE = 'kv';
let dbPromise = null;
const memory = new Map(); // ohne IndexedDB (Node, gesperrter Speicher): nur für diese Sitzung
let hadDb = false; // die Datenbank war in dieser Sitzung schon offen
let lost = false; // … und ist jetzt nicht mehr zu öffnen (neue Version in einem anderen Tab): dieser Tab sichert nichts mehr

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    let done = false;
    let wait = 0;
    const finish = (db) => {
      if (done) { if (db) db.close(); return; }
      done = true;
      clearTimeout(wait);
      if (db) hadDb = true;
      else if (hadDb) lost = true;
      resolve(db);
    };
    try {
      if (typeof indexedDB === 'undefined') return finish(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const db = req.result;
        // vom Browser geschlossen (Speicher geleert, neue Version in einem anderen Tab): beim nächsten Mal neu öffnen
        db.onclose = () => { dbPromise = null; };
        db.onversionchange = () => { db.close(); dbPromise = null; };
        finish(db);
      };
      req.onerror = () => finish(null);
      // blockiert = ein anderer Tab hält noch die alte Version offen; er schliesst sie bei «versionchange», dann kommt
      // onsuccess. Nur wenn das ausbleibt, ohne Datenbank weiter (und das melden, siehe kvSet).
      req.onblocked = () => { if (!wait) wait = setTimeout(() => finish(null), 5000); };
    } catch {
      finish(null);
    }
  });
  return dbPromise;
}

// true = die Datenbank war offen und ist verloren (eine neuere Eisenlister-Version in einem anderen Tab): neu laden
export const storageLost = () => lost;

// true = IndexedDB steht zur Verfügung (sonst nur der Arbeitsspeicher dieser Sitzung)
export async function storageOk() {
  return Boolean(await open());
}

export async function kvGet(key) {
  const db = await open();
  if (!db) return memory.has(key) ? structuredClone(memory.get(key)) : undefined;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

// true = dauerhaft im Browser gesichert. Ohne Datenbank bleibt der Wert nur im Arbeitsspeicher dieses Tabs: false,
// damit die App warnt (vorher kam auch dann true – nach einer neuen Version in einem anderen Tab ging so still alles
// Weitere verloren).
export async function kvSet(key, value) {
  const db = await open();
  if (!db) {
    memory.set(key, structuredClone(value));
    return false;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

// Browser bitten, die Daten nicht bei Platzmangel zu löschen (Chrome entscheidet selbst, Firefox fragt)
export async function requestPersist() {
  try {
    if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) return await navigator.storage.persist();
    return true;
  } catch {
    return false;
  }
}

// kleine Einstellungen in localStorage, immer mit Präfix
export function prefGet(name, fallback = null) {
  try {
    const value = localStorage.getItem(`eisenlister-${name}`);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

export function prefSet(name, value) {
  try {
    localStorage.setItem(`eisenlister-${name}`, value);
  } catch {
    // privates Fenster: nur für diese Sitzung
  }
}

// ---------- Zuletzt ----------
export const RECENT_MAX = 6;

// neuen Eintrag vorne einfügen; derselbe Schlüssel (Projekt-id) ersetzt den alten Eintrag
// Ist die Liste voll, fällt der älteste Eintrag, der als Datei gesichert ist (savedClean). Ein ungesicherter Stand fällt
// nie weg – er steht sonst nirgends mehr; dann wird die Liste eben länger (die App mahnt, siehe unsavedRecent).
export function addRecent(list, entry, max = RECENT_MAX) {
  const all = [entry, ...(Array.isArray(list) ? list : []).filter((e) => e && e.key !== entry.key)];
  while (all.length > max) {
    let k = -1;
    for (let j = all.length - 1; j > 0; j--) if (all[j].savedClean) { k = j; break; }
    if (k < 0) break;
    all.splice(k, 1);
  }
  return all;
}

// Anzahl der Einträge unter «Zuletzt», die nur im Browser stehen (nicht oder nicht mehr als Datei gesichert)
export const unsavedRecent = (list) => (Array.isArray(list) ? list.filter((e) => e && !e.savedClean).length : 0);

// Datei-Verweise (Projekt-id → { handle, at, … }) kürzen: Projekte in keep (offenes Projekt, «Zuletzt») behalten ihren
// Verweis immer, von den übrigen bleiben die max neusten. (Vorher fielen einfach alle bis auf die 30 neusten weg – auch
// der eines Projekts unter «Zuletzt», dessen Strg+S dann plötzlich nach einem neuen Speicherort fragte.)
export function pruneHandles(map, keep = new Set(), max = 30) {
  const out = { ...(map && typeof map === 'object' ? map : {}) };
  const others = Object.keys(out).filter((k) => !keep.has(k)).sort((a, b) => ((out[b] && out[b].at) || 0) - ((out[a] && out[a].at) || 0));
  for (const key of others.slice(max)) delete out[key];
  return out;
}

// Autosave des offenen Projekts unter «arbeit», in einer Transaktion: Steht dort ein anderes Projekt (ein zweiter Tab
// arbeitet an etwas anderem), kommt dessen Stand vorher unter «Zuletzt» – sonst überschriebe der eine Tab still die
// Arbeit des anderen. toEntry(alteArbeit) baut den Eintrag (synchron, ohne DOM) oder gibt null zurück, wenn nichts zu
// retten ist (Stand desselben Tabs – den hat die App beim Wechsel schon selbst eingeordnet –, leeres Projekt).
// Ergebnis { ok, recent }: recent = neue «Zuletzt»-Liste, wenn ein anderes Projekt verdrängt wurde, sonst null.
export async function saveWork(work, toEntry) {
  const id = work && work.model && work.model.projekt ? work.model.projekt.id : null;
  const idOf = (w) => (w && w.model && w.model.projekt ? w.model.projekt.id : null);
  const entryFor = (old) => (idOf(old) && idOf(old) !== id ? toEntry(old) : null);
  const db = await open();
  if (!db) {
    const entry = entryFor(memory.get('arbeit'));
    const recent = entry ? addRecent(memory.get('zuletzt'), entry) : null;
    if (recent) memory.set('zuletzt', structuredClone(recent));
    memory.set('arbeit', structuredClone(work));
    memory.set('arbeit-id', id);
    return { ok: false, recent };
  }
  return new Promise((resolve) => {
    let recent = null;
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const st = tx.objectStore(STORE);
      const write = () => { st.put(work, 'arbeit'); st.put(id, 'arbeit-id'); };
      // erst die kleine id lesen; das ganze alte Projekt nur, wenn sie nicht passt (Projektwechsel, zweiter Tab)
      const rid = st.get('arbeit-id');
      rid.onsuccess = () => {
        if (rid.result === id) return write();
        const ra = st.get('arbeit');
        ra.onsuccess = () => {
          const entry = entryFor(ra.result);
          if (!entry) return write();
          const rz = st.get('zuletzt');
          rz.onsuccess = () => {
            recent = addRecent(rz.result, entry);
            st.put(recent, 'zuletzt');
            write();
          };
        };
      };
      tx.oncomplete = () => resolve({ ok: true, recent });
      tx.onerror = () => resolve({ ok: false, recent: null });
      tx.onabort = () => resolve({ ok: false, recent: null });
    } catch {
      resolve({ ok: false, recent: null });
    }
  });
}

// zwei Stände von «Zuletzt» zusammenführen (anderer Tab): je Projekt der neuere Eintrag, neueste vorne
export function mergeRecent(a, b, max = RECENT_MAX) {
  const byKey = new Map();
  for (const e of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!e || !e.key) continue;
    const old = byKey.get(e.key);
    if (!old || (e.at || 0) > (old.at || 0)) byKey.set(e.key, e);
  }
  // älteste zuerst einfügen: die neuste landet vorne, verdrängt wird wie in addRecent
  let list = [];
  for (const e of [...byKey.values()].sort((x, y) => (x.at || 0) - (y.at || 0))) list = addRecent(list, e, max);
  return list;
}
