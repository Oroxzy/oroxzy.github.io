// Speicher im Browser für Eisenlister Web: IndexedDB «eisenlister», ein Schlüssel-Wert-Speicher.
//   arbeit    laufende Arbeit (Modell, Entwurf der Position) – wird bei jeder Änderung gesichert
//   zuletzt   die letzten 6 Listen
//   profil    Firmenkopf, Logo, Excel-Vorlagen, Lieblingsformen
// Alle Apps unter oroxzy.github.io teilen sich Speicherplatz und localStorage: darum eine eigene Datenbank und
// Schlüssel mit Präfix «eisenlister-», nie localStorage.clear(). Safari löscht Daten nach 7 Tagen ohne Besuch –
// die Datei (.eisenliste / .eisenprofil) ist die eigentliche Sicherung.
// Später kann ein Konto (z. B. Supabase) dieselben Funktionen anbieten; die App spricht nur diese Schnittstelle an.

const DB = 'eisenlister';
const STORE = 'kv';
let dbPromise = null;
const memory = new Map(); // ohne IndexedDB (Node, gesperrter Speicher): nur für diese Sitzung

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const db = req.result;
        // vom Browser geschlossen (Speicher geleert, neue Version in einem anderen Tab): beim nächsten Mal neu öffnen
        db.onclose = () => { dbPromise = null; };
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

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

export async function kvSet(key, value) {
  const db = await open();
  if (!db) {
    memory.set(key, structuredClone(value));
    return true;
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
// Ist die Liste voll, fällt zuerst der älteste Eintrag, der als Datei gesichert ist (savedClean) – ein nie gespeicherter
// Stand steht sonst nirgends mehr; erst wenn alle ungesichert sind, der älteste.
export function addRecent(list, entry, max = RECENT_MAX) {
  const all = [entry, ...(Array.isArray(list) ? list : []).filter((e) => e && e.key !== entry.key)];
  while (all.length > max) {
    let k = all.length - 1;
    for (let j = all.length - 1; j > 0; j--) if (all[j].savedClean) { k = j; break; }
    all.splice(k, 1);
  }
  return all;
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
