// Team-Ordner (File System Access, nur Chrome/Edge am Desktop; ohne DOM): verbundener Ordner auf dem Netzlaufwerk oder
// in OneDrive, darin die .eisenliste-Dateien des Teams. Die Datei ist die Wahrheit; der Browser hält nur einen
// Zwischenspeicher (je Datei Grösse + Änderungszeit + Indexeintrag), damit 200 Projekte beim nächsten Mal sofort da sind.
// Hinweisdatei «<Datei>.lock» = «wird gerade bearbeitet von …» wie bei LibreOffice: nur ein Hinweis, keine Sperre
// (zwischen Rechnern kann der Browser nichts sperren; über OneDrive kommt sie mit Verzug an). Sicherheitsnetz ist das
// Zusammenführen beim Speichern (merge.js).
import { parseFile, EXT_LIST } from './files.js';
import { indexEntry, makeRecord, INDEX_VERSION } from './library.js';

export const LOCK_EXT = '.lock';
export const LOCK_STALE_MS = 5 * 60 * 1000; // älter: verwaist (Absturz, Tab ohne Abmelden zu)
export const LOCK_RENEW_MS = 2 * 60 * 1000;
const MAX_DEPTH = 4;
const PARALLEL = 8;

// Ordner, die nie Eisenlisten enthalten (oder System/Versionsverwaltung sind)
const SKIP_DIRS = new Set(['node_modules', '$recycle.bin', 'system volume information', '.git', '.svn', '__macosx']);
const skipDir = (name) => name.startsWith('.') || name.startsWith('~') || SKIP_DIRS.has(name.toLowerCase());
// .eisenliste, aber keine Office-/Chrome-Zwischendateien (~$…, .crswap)
export const isListFile = (name) => name.toLowerCase().endsWith(EXT_LIST) && !name.startsWith('~$') && !name.startsWith('.');
export const isLockFile = (name) => name.toLowerCase().endsWith(EXT_LIST + LOCK_EXT) && !name.startsWith('.');

// alle .eisenliste- und Hinweisdateien bis Tiefe 4: [{ path, name, handle, dir }], Pfad mit «/»
export async function listFolder(root, { depth = MAX_DEPTH } = {}) {
  const files = [];
  const locks = [];
  async function walk(dir, prefix, level) {
    try {
      for await (const [name, handle] of dir.entries()) {
        if (handle.kind === 'directory') {
          if (level < depth && !skipDir(name)) await walk(handle, `${prefix}${name}/`, level + 1);
        } else if (isListFile(name)) {
          files.push({ path: `${prefix}${name}`, name, handle, dir });
        } else if (isLockFile(name)) {
          locks.push({ path: `${prefix}${name}`, name, handle, dir });
        }
      }
    } catch (error) {
      // der Ordner selbst nicht lesbar (Laufwerk getrennt, Erlaubnis weg): melden – sonst sähe er leer aus
      if (level === 0) throw error;
      // Unterordner nicht lesbar (Rechte, offline): überspringen
    }
  }
  await walk(root, '', 0);
  return { files, locks };
}

// höchstens n gleichzeitig
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  const work = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, work));
  return out;
}

// Indexeintrag zu einer Datei im Ordner
export function folderEntry(model, meta, file, path) {
  const json = JSON.stringify(model);
  const entry = indexEntry(makeRecord({ model, saved: json, geaendert: file.lastModified, quelle: 'ordner' }));
  return { ...entry, pfad: path, von: (meta && meta.von) || '', gespeichert: (meta && meta.gespeichert) || '' };
}

// Ordner einlesen. cache = { [path]: { size, lastModified, id, entry } } vom letzten Mal: nur neue oder geänderte
// Dateien werden gelesen. Ergebnis { items: [{ path, name, handle, dir, entry, error }], cache, locks: { [path der
// Liste]: Hinweis }, read } – read = Anzahl wirklich gelesener Dateien.
export async function scanFolder(root, cache = {}, { onProgress = null } = {}) {
  const { files, locks } = await listFolder(root);
  const nextCache = {};
  let read = 0;
  let done = 0;
  const items = await pool(files, PARALLEL, async (f) => {
    const item = { ...f, entry: null, error: '' };
    try {
      const file = await f.handle.getFile();
      const old = cache[f.path];
      const same = old && old.size === file.size && old.lastModified === file.lastModified;
      if (same && old.error) {
        nextCache[f.path] = old; // kaputt und seither unverändert: nicht nochmals lesen
        throw new Error(old.error);
      }
      if (same && old.entry && old.entry.iv === INDEX_VERSION) { // ältere Fassung des Eintrags: Datei neu lesen
        item.entry = old.entry;
      } else {
        read++;
        const text = await file.text(); // Lesefehler (offline, gesperrt) nicht merken: beim nächsten Mal nochmals lesen
        try {
          const result = parseFile(text, f.name);
          if (result.kind !== 'model') throw new Error('keine Eisenliste');
          item.entry = folderEntry(result.model, result.meta, file, f.path);
        } catch (error) {
          nextCache[f.path] = { size: file.size, lastModified: file.lastModified, error: (error && error.message) || 'nicht lesbar' };
          throw error;
        }
      }
      nextCache[f.path] = { size: file.size, lastModified: file.lastModified, id: item.entry.id, entry: item.entry };
    } catch (error) {
      // offline, nur online in OneDrive, kaputt: zeigen, nicht abbrechen
      item.error = error && error.message ? error.message : 'nicht lesbar';
    }
    done++;
    if (onProgress) onProgress(done, files.length);
    return item;
  });
  const lockInfo = {};
  await pool(locks, PARALLEL, async (l) => {
    const info = await readLockHandle(l.handle);
    if (info) lockInfo[l.path.slice(0, -LOCK_EXT.length)] = info;
  });
  markConflictCopies(items);
  return { items, cache: nextCache, locks: lockInfo, read };
}

// dieselbe Projekt-id in mehreren Dateien: Konfliktkopie (OneDrive hängt den Rechnernamen an) oder kopiertes Projekt.
// Original ist die mit dem kürzesten Namen (Kopien heissen «… - Kopie», «…-PC-MK»), bei gleicher Länge die zuletzt
// geänderte; die anderen bekommen konflikt = Pfad des Originals.
export function markConflictCopies(items) {
  const byId = new Map();
  for (const it of items) {
    if (!it.entry) continue;
    const list = byId.get(it.entry.id) || [];
    list.push(it);
    byId.set(it.entry.id, list);
  }
  for (const list of byId.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.name.length - b.name.length || (b.entry.geaendert || 0) - (a.entry.geaendert || 0));
    for (const it of list.slice(1)) it.entry = { ...it.entry, konflikt: list[0].path };
  }
  return items;
}

// ---------- Hinweisdatei ----------
export async function readLockHandle(handle) {
  try {
    const file = await handle.getFile();
    const raw = JSON.parse(await file.text());
    if (!raw || typeof raw !== 'object') return null;
    return { von: String(raw.von || '').slice(0, 60), seit: String(raw.seit || ''), erneuert: String(raw.erneuert || raw.seit || ''), tab: String(raw.tab || '').slice(0, 60), geaendert: file.lastModified || 0 };
  } catch {
    return null;
  }
}

// gilt der Hinweis noch (nicht verwaist) und stammt er von einem anderen Tab? «erneuert» kommt von der Uhr des
// anderen Rechners, die Änderungszeit der Datei vom Dateisystem: gilt, wenn eines von beiden frisch ist
export function lockActive(info, tab, now = Date.now()) {
  if (!info || (tab && info.tab === tab)) return false;
  const t = Date.parse(info.erneuert);
  const fresh = (x) => Number.isFinite(x) && x > 0 && Math.abs(now - x) < LOCK_STALE_MS;
  return fresh(t) || fresh(info.geaendert);
}

export async function readLock(dir, name) {
  try {
    return await readLockHandle(await dir.getFileHandle(name + LOCK_EXT));
  } catch {
    return null;
  }
}

// Hinweis schreiben bzw. erneuern; seit bleibt beim Erneuern
export async function writeLock(dir, name, { von, tab, seit }) {
  const now = new Date().toISOString();
  const h = await dir.getFileHandle(name + LOCK_EXT, { create: true });
  const w = await h.createWritable();
  await w.write(JSON.stringify({ von: von || '', seit: seit || now, erneuert: now, tab }));
  await w.close();
  return seit || now;
}

// eigenen Hinweis entfernen (fremde nie)
export async function removeLock(dir, name, tab) {
  try {
    const info = await readLock(dir, name);
    if (info && info.tab && info.tab !== tab) return false;
    await dir.removeEntry(name + LOCK_EXT);
    return true;
  } catch {
    return false;
  }
}

// Ordner (Handle) und Dateiname zu einem Pfad im verbundenen Ordner
export async function resolvePath(root, path) {
  const parts = String(path).split('/').filter(Boolean);
  const name = parts.pop();
  let dir = root;
  for (const p of parts) dir = await dir.getDirectoryHandle(p);
  return { dir, name, handle: await dir.getFileHandle(name) };
}
