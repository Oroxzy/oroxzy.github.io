// Speicher im Browser für Eisenlister Web: IndexedDB «eisenlister», ein Schlüssel-Wert-Speicher (Store «kv»).
// Bibliothek (seit Dezember 2026, siehe library.js), je Projekt-id:
//   p:<id>    Satz des Projekts (Modell, Entwurf, gesicherter Stand, Zähler rev) – Autosave pro Projekt
//   i:<id>    Indexeintrag (klein, abgeleitet aus p:) für «Zuletzt» und die Übersicht
//   d:<id>    Datei-Verweis (Strg+S schreibt in dieselbe Datei)
// Dazu: profil (Firmenkopf, Logo, Excel-Vorlagen, Lieblingsformen) und migriert-bis (Stand der Übernahme).
// Ältere Fassungen schrieben arbeit (eine Arbeit für alle Tabs), zuletzt (6 Projekte) und dateien; library.migrate()
// übernimmt sie, solange noch alte Tabs laufen. Die alten Schlüssel bleiben vorerst stehen.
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

// strict = erst «fertig», wenn die Daten wirklich auf der Platte sind (Chrome schreibt sonst seit 121 «relaxed»): für
// seltene, wichtige Schritte (Übernahme, Kopie anlegen); der Autosave bleibt schnell
const tx = (db, mode, strict = false) => db.transaction(STORE, mode, strict ? { durability: 'strict' } : undefined);

export async function kvGet(key) {
  const db = await open();
  if (!db) return memory.has(key) ? structuredClone(memory.get(key)) : undefined;
  return new Promise((resolve) => {
    try {
      const req = tx(db, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

// true = dauerhaft im Browser gesichert. Ohne Datenbank bleibt der Wert nur im Arbeitsspeicher dieses Tabs: false,
// damit die App warnt.
export async function kvSet(key, value) {
  return kvSetMany([[key, value]]);
}

// mehrere Schlüssel in einer Transaktion: [[key, value], …]; value undefined = löschen. true = dauerhaft gesichert
export async function kvSetMany(entries, { strict = false } = {}) {
  const db = await open();
  if (!db) {
    for (const [key, value] of entries) {
      if (value === undefined) memory.delete(key); else memory.set(key, structuredClone(value));
    }
    return false;
  }
  return new Promise((resolve) => {
    try {
      const t = tx(db, 'readwrite', strict);
      const st = t.objectStore(STORE);
      for (const [key, value] of entries) {
        if (value === undefined) st.delete(key); else st.put(value, key);
      }
      t.oncomplete = () => resolve(true);
      t.onerror = () => resolve(false);
      t.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

// Schlüssel lesen, ändern und zurückschreiben in einer Transaktion (zwei Tabs gleichzeitig verlieren so nichts):
// fn(alter Wert) liefert den neuen (undefined = löschen). Ergebnis: der neue Wert (bei einem Fehler undefined)
export async function kvUpdate(key, fn) {
  const db = await open();
  if (!db) {
    const next = fn(memory.has(key) ? structuredClone(memory.get(key)) : undefined);
    if (next === undefined) memory.delete(key); else memory.set(key, structuredClone(next));
    return next;
  }
  return new Promise((resolve) => {
    let next;
    try {
      const t = tx(db, 'readwrite');
      const st = t.objectStore(STORE);
      const req = st.get(key);
      req.onsuccess = () => {
        next = fn(req.result);
        if (next === undefined) st.delete(key); else st.put(next, key);
      };
      t.oncomplete = () => resolve(next);
      t.onerror = () => resolve(undefined);
      t.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

// alle Einträge, deren Schlüssel mit prefix beginnt (z. B. 'i:' = ganzer Index): [{ key, value }]
export async function kvList(prefix) {
  const db = await open();
  if (!db) {
    return [...memory.entries()].filter(([k]) => typeof k === 'string' && k.startsWith(prefix)).map(([key, value]) => ({ key, value: structuredClone(value) }));
  }
  return new Promise((resolve) => {
    try {
      const st = tx(db, 'readonly').objectStore(STORE);
      const range = IDBKeyRange.bound(prefix, `${prefix}￿`);
      const keys = st.getAllKeys(range);
      const values = st.getAll(range);
      values.onsuccess = () => resolve((keys.result || []).map((key, i) => ({ key, value: values.result[i] })));
      values.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

// Projekt sichern: Satz p:<id> und Indexeintrag i:<id> in einer Transaktion, aber nur, wenn dort noch der Stand liegt,
// von dem dieser Tab ausgeht (rev === expectRev; 0 = noch nie gesichert). Sonst hat inzwischen ein anderer Tab
// gesichert: nichts überschreiben, { conflict: gespeicherter Satz } zurück (die App legt dann eine Kopie an). Fehlt der
// Satz ganz (Papierkorb, Speicher geleert), obwohl der Tab ein rev erwartet: { missing: true } – die App entscheidet,
// ob sie ihn neu anlegt (expectRev 0). Ergebnis { written, durable, rev, conflict, missing }.
export async function saveProject(id, record, index, expectRev, { strict = false } = {}) {
  const pk = `p:${id}`;
  const ik = `i:${id}`;
  const db = await open();
  if (!db) {
    const old = memory.get(pk);
    const rev = (old && old.rev) || 0;
    if (rev !== expectRev) return { written: false, durable: false, rev, conflict: old ? structuredClone(old) : null, missing: !old };
    memory.set(pk, structuredClone({ ...record, rev: rev + 1 }));
    memory.set(ik, structuredClone({ ...index, rev: rev + 1 }));
    return { written: true, durable: false, rev: rev + 1, conflict: null };
  }
  return new Promise((resolve) => {
    let result = { written: false, durable: false, rev: expectRev, conflict: null };
    try {
      const t = tx(db, 'readwrite', strict);
      const st = t.objectStore(STORE);
      const req = st.get(pk);
      req.onsuccess = () => {
        const old = req.result;
        const rev = (old && old.rev) || 0;
        if (rev !== expectRev) { result = { written: false, durable: true, rev, conflict: old || null, missing: !old }; return; }
        st.put({ ...record, rev: rev + 1 }, pk);
        st.put({ ...index, rev: rev + 1 }, ik);
        result = { written: true, durable: true, rev: rev + 1, conflict: null };
      };
      t.oncomplete = () => resolve(result);
      t.onerror = () => resolve({ written: false, durable: false, rev: expectRev, conflict: null });
      t.onabort = () => resolve({ written: false, durable: false, rev: expectRev, conflict: null });
    } catch {
      resolve({ written: false, durable: false, rev: expectRev, conflict: null });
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

// je Tab (sessionStorage: übersteht das Neuladen, ein duplizierter Tab bekommt eine Kopie), mit Präfix
export function sessionGet(name) {
  try {
    return sessionStorage.getItem(`eisenlister-${name}`);
  } catch {
    return null;
  }
}

export function sessionSet(name, value) {
  try {
    if (value === null) sessionStorage.removeItem(`eisenlister-${name}`);
    else sessionStorage.setItem(`eisenlister-${name}`, value);
  } catch {
    // gesperrt: dann öffnet das Neuladen das zuletzt geöffnete Projekt
  }
}
