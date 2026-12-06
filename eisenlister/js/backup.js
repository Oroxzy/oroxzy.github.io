// Sicherung aller Projekte als .zip und Import mehrerer Dateien (ohne DOM).
// Die Sicherung ist ein gewöhnliches ZIP mit je Projekt einer .eisenliste (lesbar auch ohne die App), dem Profil,
// dem Papierkorb im Unterordner «Papierkorb/» und eisenlister-sicherung.json (Datum, Projekte, Archiv- und
// Anheft-Marken, Löschdatum der Projekte im Papierkorb). Wiederherstellen ist Zusammenführen:
// was im Browser neuer ist, bleibt; nichts wird ungefragt überschrieben, was nur hier liegt.
import { serializeModel, serializeProfile, fileBaseName, parseFile, EXT_LIST, EXT_PROFILE } from './files.js';
import { sanitizeModel } from './model.js';
import { projectTitle, draftPending } from './library.js';

export const BACKUP_INFO = 'eisenlister-sicherung.json';
export const BACKUP_FORMAT = 'eisenlister-sicherung';
export const TRASH_DIR = 'Papierkorb';

// Inhalt ohne id und ohne den Zusatz «(aus Import)» am Objekt: daran erkennt der Import, dass eine Datei ohne Datum
// schon als Kopie da ist (sonst entstünde bei jedem Import derselben Datei eine Kopie mehr). Ohne Objekt heisst die
// Kopie nach dem Titel (copyModel), darum dann der Titel. copyModel kürzt ein langes Objekt vor dem Zusatz: darum
// zählt das Objekt nur bis zu dieser Länge
const IMPORT_TAG = ' (aus Import)';
export function contentKey(model) {
  const p = model.projekt;
  const objekt = String(p.objekt || projectTitle(model)).replace(/ \(aus Import\)$/, '').slice(0, 200 - IMPORT_TAG.length);
  return JSON.stringify({ ...model, projekt: { ...p, id: '', objekt } });
}

// Dateiname der Sicherung: «Eisenlister-Sicherung 2026-12-05.zip»
export function backupName(now = Date.now()) {
  const d = new Date(now);
  const p = (n) => String(n).padStart(2, '0');
  return `Eisenlister-Sicherung ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.zip`;
}

// eindeutige Dateinamen (Windows unterscheidet Gross/Klein nicht; «ä» als ein Zeichen oder a + Trema ist derselbe
// Name – darum NFC)
function uniqueName(rawBase, ext, used) {
  const base = String(rawBase).normalize('NFC');
  let name = `${base}${ext}`;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})${ext}`;
  used.add(name.toLowerCase());
  return name;
}

// Einträge für writeZip (zip.js): records = Sätze der Bibliothek ({ model, geaendert, … }); in meta.gespeichert steht
// die letzte Änderung – daran misst das Wiederherstellen, was neuer ist. trash: [{ rec, am }] aus dem Papierkorb
export function backupEntries(records, { profile = null, ansicht = {}, now = Date.now(), von = '', trash = [] } = {}) {
  const used = new Set([BACKUP_INFO.toLowerCase()]);
  const entries = [];
  const projekte = [];
  for (const rec of records) {
    if (!rec || !rec.model || !rec.model.projekt) continue;
    const model = rec.model;
    const id = model.projekt.id;
    const name = uniqueName(fileBaseName(model), EXT_LIST, used);
    const gespeichert = rec.geaendert ? new Date(rec.geaendert).toISOString() : '';
    entries.push([name, serializeModel(model, gespeichert || von ? { gespeichert, von } : null), rec.geaendert || 0]);
    const a = ansicht[id] || {};
    projekte.push({ id, datei: name, geaendert: gespeichert, ...(a.archiviert ? { archiviert: true } : {}), ...(a.angeheftet ? { angeheftet: true } : {}) });
  }
  for (const t of trash) {
    const rec = t && t.rec;
    if (!rec || !rec.model || !rec.model.projekt) continue;
    const model = rec.model;
    const name = uniqueName(`${TRASH_DIR}/${fileBaseName(model)}`, EXT_LIST, used);
    const gespeichert = rec.geaendert ? new Date(rec.geaendert).toISOString() : '';
    entries.push([name, serializeModel(model, gespeichert || von ? { gespeichert, von } : null), rec.geaendert || 0]);
    projekte.push({ id: model.projekt.id, datei: name, geaendert: gespeichert, papierkorb: new Date(t.am || now).toISOString() });
  }
  if (profile) entries.push([uniqueName('Profil', EXT_PROFILE, used), serializeProfile(profile)]);
  entries.push([BACKUP_INFO, JSON.stringify({ format: BACKUP_FORMAT, v: 1, erstellt: new Date(now).toISOString(), projekte }, null, 1)]);
  return entries;
}

// Marken aus eisenlister-sicherung.json: { [id]: { archiviert, angeheftet } } (kaputt oder fremd: {})
export function backupMarks(text) {
  try {
    const raw = JSON.parse(String(text).replace(/^\uFEFF/, ''));
    if (!raw || raw.format !== BACKUP_FORMAT || !Array.isArray(raw.projekte)) return {};
    const out = {};
    for (const p of raw.projekte) {
      if (!p || typeof p.id !== 'string' || !/^[\w-]{1,40}$/.test(p.id)) continue;
      if (p.archiviert || p.angeheftet) out[p.id] = { archiviert: Boolean(p.archiviert), angeheftet: Boolean(p.angeheftet) && !p.archiviert };
    }
    return out;
  } catch {
    return {};
  }
}

// Löschdatum der Projekte, die beim Sichern im Papierkorb lagen: { [id]: ms }
export function backupTrashDates(text) {
  try {
    const raw = JSON.parse(String(text).replace(/^\uFEFF/, ''));
    if (!raw || raw.format !== BACKUP_FORMAT || !Array.isArray(raw.projekte)) return {};
    const out = {};
    for (const p of raw.projekte) {
      const t = p && typeof p.id === 'string' && /^[\w-]{1,40}$/.test(p.id) ? Date.parse(p.papierkorb) : NaN;
      if (Number.isFinite(t)) out[p.id] = t;
    }
    return out;
  } catch {
    return {};
  }
}

// liegt der Eintrag einer ZIP im Unterordner «Papierkorb/»? (auch eine Ebene tiefer, falls neu gepackt)
export const inTrashDir = (path) => String(path).split('/').slice(0, -1).some((part) => part.toLowerCase() === TRASH_DIR.toLowerCase());

// gehört die Datei zum Import? (.eisenliste, .eisenprofil, .bprolist, Sicherung .zip)
export const importKind = (name) => {
  const n = String(name || '').toLowerCase();
  if (n.endsWith('.zip')) return 'zip';
  if (n.endsWith(EXT_LIST) || n.endsWith(EXT_PROFILE) || n.endsWith('.bprolist') || n.endsWith('.json')) return 'datei';
  return '';
};

// Import planen. files: [{ name, text, handle? }] in der gewählten Reihenfolge; lookup(id) → Satz der Bibliothek
// (oder undefined). Je Datei ein Schritt { name, action, model?, meta?, notes, error, handle, keepCopy, pruefen }:
//   neu       Projekt gibt es hier nicht
//   gleich    derselbe Inhalt ist schon da (überspringen)
//   ersetzen  die Datei ist neuer als der Stand im Browser; keepCopy: der Browser-Stand liegt in keiner Datei und
//             bleibt als Kopie
//   aelter    der Browser-Stand ist neuer (überspringen, melden)
//   ordner    kein Satz im Browser, aber im Team-Ordner liegt eine Datei, die gleich alt oder neuer ist (oder die
//             Datei hier hat kein Datum): überspringen, melden
//   kopie     anderer Inhalt, aber kein Datum in der Datei: als Kopie (nichts geht verloren); liegt dieselbe Kopie
//             schon da (contentKnown), gleich mit kopieDa
//   papierkorb aus dem Papierkorb der Sicherung (f.trash): wieder in den Papierkorb, wenn es die id hier nirgends gibt
//             (sonst gleich mit papierkorbDa: nicht übernommen, auch wenn der Stand ein anderer ist)
//   profil    ein Profil (.eisenprofil): nicht hier, sondern unter «Profil» laden
//   fehler    nicht lesbar
// Beim Ausführen kommen dazu: offen (in einem Tab offen, nicht ersetzt) und abgebrochen.
// .bprolist (BenderPro) wird immer neu angelegt und bekommt pruefen = true («bitte prüfen»: Haken, Rollen).
// contentKnown(key): gibt es ein Projekt mit diesem Inhalt (contentKey)? trashLookup(id): Eintrag im Papierkorb.
// folderLookup(id): Projekt in einer Datei im Team-Ordner → { json (bereinigtes Modell), t (ms) } oder null
export async function planImport(files, lookup, { contentKnown = null, trashLookup = null, folderLookup = null } = {}) {
  const planned = new Map(); // id → { json, t } aus diesem Import
  const copies = new Set(); // Inhalt der Kopien aus diesem Import
  const inFolder = async (id) => {
    try { return folderLookup ? await folderLookup(id) : null; } catch { return null; }
  };
  // zip: aus einer Sicherung – der Stand steht in keiner verknüpften Datei
  const steps = files.map((f) => ({ name: f.name, action: 'fehler', model: null, meta: null, notes: [], error: '', handle: f.handle || null, keepCopy: false, pruefen: false, zip: Boolean(f.zip), trash: Boolean(f.trash) }));
  // erst alle lebenden Projekte, danach der Papierkorb: ein Papierkorb-Eintrag ist nie der Vergleichsstand für ein
  // lebendes Projekt (steps[i] gehört weiter zu files[i])
  const order = [...files.keys()].sort((i, j) => steps[i].trash - steps[j].trash);
  for (const i of order) {
    const f = files[i];
    const step = steps[i];
    let result;
    try {
      result = parseFile(f.text, f.name);
    } catch (error) {
      step.error = (error && error.message) || 'nicht lesbar';
      continue;
    }
    step.notes = result.notes || [];
    if (result.kind === 'profile') {
      step.action = 'profil';
      continue;
    }
    if (result.kind !== 'model') {
      step.error = 'keine Eisenliste';
      continue;
    }
    const model = result.model;
    step.model = model;
    step.meta = result.meta || null;
    step.pruefen = /\.bprolist$/i.test(f.name) || /^\uFEFF?BENDERPROLIST=1/.test(String(f.text));
    const id = model.projekt.id;
    const json = JSON.stringify(model);
    const t = (result.meta && Date.parse(result.meta.gespeichert)) || 0;
    const earlier = planned.get(id);
    let known = null;
    if (earlier) known = earlier;
    else {
      const rec = await lookup(id);
      if (rec && rec.model) {
        let recJson;
        try { recJson = JSON.stringify(sanitizeModel(rec.model)); } catch { recJson = ''; }
        // gesichert: Satz und gespeicherter Stand roh gleich (nach dem Bereinigen hätte der Satz neue Felder, der alte
        // gespeicherte Text nicht) und keine Position im Editor, die noch nicht übernommen ist
        known = { json: recJson, t: rec.geaendert || 0, saved: typeof rec.saved === 'string' && rec.saved === JSON.stringify(rec.model) && !draftPending(rec) };
      }
    }
    if (step.trash) {
      // aus dem Papierkorb der Sicherung: nur, wenn es das Projekt hier noch nirgends gibt (Browser, Papierkorb, Ordner)
      const there = known || (trashLookup && (await trashLookup(id))) || (await inFolder(id));
      if (there) {
        step.action = 'gleich';
        step.papierkorbDa = true;
      } else {
        step.action = 'papierkorb';
        planned.set(id, { json, t, saved: false });
      }
      continue;
    }
    if (!known) {
      // kein Satz im Browser, aber eine Datei im Team-Ordner: nur ein neuerer Stand kommt dazu (er hiesse dort sonst
      // «Änderungen im Browser»)
      const there = await inFolder(id);
      if (there && there.json === json) {
        step.action = 'gleich';
        continue;
      }
      if (there && (!t || (there.t || 0) >= t)) {
        step.action = 'ordner';
        continue;
      }
    }
    if (!known) step.action = 'neu';
    else if (known.json === json) step.action = 'gleich';
    else if (!t) {
      const ck = contentKey(model);
      if (copies.has(ck) || (contentKnown && (await contentKnown(ck)))) {
        step.action = 'gleich';
        step.kopieDa = true;
      } else {
        step.action = 'kopie';
        copies.add(ck);
      }
    }
    else if (t > known.t) {
      step.action = 'ersetzen';
      step.keepCopy = !earlier && !known.saved;
    } else step.action = 'aelter';
    if (step.action === 'neu' || step.action === 'ersetzen') planned.set(id, { json, t, saved: true });
  }
  return steps;
}

// Bericht in einer Zeile: «187 importiert · 9 schon vorhanden · 3 als Kopie · 1 nicht lesbar»
export function importSummary(steps) {
  const n = (a) => steps.filter((s) => s.action === a).length;
  const parts = [];
  const neu = n('neu');
  const ersetzt = n('ersetzen');
  if (neu) parts.push(`${neu} importiert`);
  if (ersetzt) parts.push(`${ersetzt} aktualisiert`);
  const binHere = steps.filter((s) => s.action === 'gleich' && s.papierkorbDa).length;
  if (n('gleich') > binHere) parts.push(`${n('gleich') - binHere} schon vorhanden`);
  if (binHere) parts.push(`${binHere} aus dem Papierkorb der Sicherung nicht übernommen (gibt es hier)`);
  if (n('aelter')) parts.push(`${n('aelter')} im Browser neuer`);
  if (n('ordner')) parts.push(`${n('ordner')} im Team-Ordner neuer oder gleich (übersprungen)`);
  if (n('kopie')) parts.push(`${n('kopie')} als Kopie`);
  if (n('papierkorb')) parts.push(`${n('papierkorb')} in den Papierkorb`);
  if (n('offen')) parts.push(`${n('offen')} gerade offen, nicht ersetzt`);
  if (n('abgebrochen')) parts.push(`${n('abgebrochen')} abgebrochen`);
  if (n('profil')) parts.push(`${n('profil')} Profil übersprungen`);
  if (n('fehler')) parts.push(`${n('fehler')} nicht lesbar`);
  const kept = steps.filter((s) => s.keepCopy).length;
  if (kept) parts.push(`${kept} Browser-Stand als Kopie behalten`);
  return parts.join(' · ') || 'nichts importiert';
}
