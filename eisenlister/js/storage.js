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
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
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
export function addRecent(list, entry, max = RECENT_MAX) {
  const rest = (Array.isArray(list) ? list : []).filter((e) => e && e.key !== entry.key);
  return [entry, ...rest].slice(0, max);
}
