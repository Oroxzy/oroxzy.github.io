// Startseite «Projekte» (ohne DOM): Zeilen aus der Bibliothek im Browser und aus den Team-Ordnern, Suche, Filter,
// Ordnung und Zeitabschnitte. Je Projekt-id eine Zeile; eine Konfliktkopie im Ordner bekommt eine eigene.
//
// Zeile { key, id, titel, objekt, unternehmer, listen, nListen, kg, geaendert, von, ort, ordner, pfad, lib, datei,
//         lokalGeaendert, konflikt, zweit, lock, fehler, archiviert, angeheftet, still, offen, treffer,
//         nAb, termin, terminListe, nachAbgabe }
//   nAb        Anzahl abgegebener Listen; termin = nächster erkannter Liefertermin einer noch nicht abgegebenen Liste
//              (termin.js, mit terminListe = ihr Index; veraltete zählen nicht); nachAbgabe = eine abgegebene Liste
//              wurde seither geändert
//   key   'lib:<id>' oder 'dir:<Ordner-Schlüssel>:<Pfad>' (wie bisher unter «Zuletzt»)
//   ort   'ordner' (Datei im Team-Ordner), 'datei' (als Datei gespeichert oder aus einer Datei geöffnet),
//         'browser' (nur in diesem Browser – geht mit dem Browser-Speicher verloren)

import { parseTermin, terminBezug, terminBald, terminVeraltet } from './termin.js';

export const PINNED_MAX = 5; // gilt beim Anheften (start.js); gezeigt werden alle angehefteten
export const ARCHIVE_AFTER_DAYS = 183; // Archiv vorschlagen: ganz abgegeben und so lange unverändert
export const ARCHIVE_IDLE_DAYS = 365; // … oder gleich welcher Status so lange unverändert
const DAY = 24 * 60 * 60 * 1000;

// ---------- Suche ----------
const stripAccents = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const umlautsLong = (s) => s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
const SEP = /[-./_,:;]+/g;

// ohne Trennzeichen, aber je Wort: «50127-101.1» = «501271011», «3. OG» = «3og» (Leerzeichen fällt nur nach
// «Ziffer + Punkt» weg); «101 1. OG» bleibt «101 1og», «Neubau, Erlenweg» und «Büro Stadthaus» bleiben zwei Wörter
const compactOf = (s) => s.replace(/(\d\.)[ \t ]+(?=\S)/g, '$1').split(/\s+/).map((w) => w.replace(SEP, '')).filter(Boolean).join(' ');

// Text in drei vergleichbare Formen: «ae» für ä, «a» für ä, ohne Trennzeichen (Nummern «50127-101.1» = «501271011»).
// Felder mit Zeilenumbruch verbinden: ein Wort reicht nie über zwei Felder
export function fold(text) {
  const low = String(text || '').normalize('NFC').toLowerCase();
  const long = stripAccents(umlautsLong(low));
  const short = stripAccents(low).replace(/ß/g, 'ss');
  return { long, short, compact: compactOf(long) };
}

const hit = (hay, word) => hay.long.includes(word.long) || hay.short.includes(word.short) || (word.compact.length > 1 && hay.compact.includes(word.compact));

// Suchwörter: Leerzeichen trennen; «50127-101» bleibt ein Wort
export function queryWords(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean).slice(0, 8).map(fold);
}

// passt die Zeile? Jedes Wort muss vorkommen (in den Projektfeldern oder in einer Liste). Ergebnis null oder
// { treffer: [{ i, nr, plan, bauteil }] } – die Listen, in denen alle Wörter vorkommen; gibt es keine solche, die
// Listen mit wenigstens einem Wort («decke 3og» nennt so nur «Decke 3.OG», nicht jede Decke)
export function matchRow(row, words) {
  if (!words.length) return { treffer: [] };
  const head = fold([row.objekt, row.unternehmer, row.adresse, row.titel, row.pfad, row.such].filter(Boolean).join('\n'));
  const lists = (row.listen || []).map((l) => fold([l.nr, l.plan, l.bauteil].filter(Boolean).join('\n')));
  const hits = lists.map(() => 0);
  for (const w of words) {
    let found = hit(head, w);
    lists.forEach((l, i) => {
      if (hit(l, w)) {
        hits[i]++;
        found = true;
      }
    });
    if (!found) return null;
  }
  const best = Math.max(0, ...hits);
  const want = best === words.length ? words.length : 1;
  const treffer = [];
  hits.forEach((n, i) => { if (n >= want) treffer.push({ i, ...row.listen[i] }); });
  return { treffer };
}

// Zeilen, die zur Suche passen, mit den passenden Listen (treffer)
export function search(rows, text) {
  const words = queryWords(text);
  if (!words.length) return rows.map((r) => ({ ...r, treffer: [] }));
  const out = [];
  for (const r of rows) {
    const m = matchRow(r, words);
    if (m) out.push({ ...r, treffer: m.treffer });
  }
  return out;
}

// ---------- Zeilen ----------
const fileTime = (e) => Date.parse(e.gespeichert) || e.geaendert || 0;

function baseRow(e) {
  return {
    id: e.id,
    titel: e.titel || e.objekt || 'Ohne Namen',
    objekt: e.objekt || '',
    unternehmer: e.unternehmer || '',
    listen: Array.isArray(e.listen) ? e.listen : [],
    nListen: e.nListen || 0,
    kg: e.kg || 0,
    such: e.such || '',
  };
}

// Stand der Listen: abgegeben, nächster offener Termin (über 60 Tage vorbei = veraltet, zählt nicht), nach der
// Abgabe geändert
export function listStats(listen, now = Date.now()) {
  let nAb = 0;
  let next = null;
  let nachAbgabe = false;
  (listen || []).forEach((l, i) => {
    if (l.status === 'abgegeben') {
      nAb++;
      if (l.nachAbgabe) nachAbgabe = true;
      return;
    }
    const t = parseTermin(l.termin, now, terminBezug(l.datum));
    if (t && !terminVeraltet(t, now) && (!next || t.von < next.t.von)) next = { t, i };
  });
  return { nAb, termin: next ? next.t : null, terminListe: next ? next.i : -1, nachAbgabe };
}

// library: Indexeinträge der Bibliothek (loadIndex); folders: [{ key, name, items, locks }] (Team-Ordner, eingelesen);
// ansicht: { [id]: { archiviert, angeheftet, still } }; current: id des offenen Projekts; links: Map id → { key, path }
// (Datei, mit der das Projekt im Browser verknüpft ist, d:<id>)
export function buildRows({ library = [], folders = [], ansicht = {}, current = null, now = Date.now(), links = null } = {}) {
  const libById = new Map(library.filter((e) => e && e.id).map((e) => [e.id, e]));
  const claimed = new Set();
  const rows = [];
  // Der Stand im Browser gehört zu der Datei, mit der das Projekt verknüpft ist (gleiche id in zwei Dateien: Variante
  // mit «Speichern unter …», Konfliktkopie); ohne Verweis zur ersten Datei, die nicht als Konfliktkopie gilt
  const owner = new Map(); // id → key der Zeile mit dem Stand im Browser
  for (const f of folders) {
    for (const it of f.items || []) {
      const l = it.entry && links && typeof links.get === 'function' ? links.get(it.entry.id) : null;
      if (l && l.key === f.key && l.path === it.path) owner.set(it.entry.id, `dir:${f.key}:${it.path}`);
    }
  }
  for (const f of folders) {
    for (const it of f.items || []) {
      const lock = (f.locks && f.locks[it.path]) || null;
      const key = `dir:${f.key}:${it.path}`;
      const where = { ort: 'ordner', ordner: { key: f.key, name: f.name || '' }, pfad: it.path };
      if (!it.entry) {
        const name = it.name || String(it.path).split('/').pop();
        rows.push({ ...baseRow({ id: '', titel: name }), key, ...where, geaendert: 0, von: '', lib: null, datei: null, lokalGeaendert: false, konflikt: '', lock, fehler: it.error || 'nicht lesbar' });
        continue;
      }
      const e = it.entry;
      // dieselbe id in einem zweiten Ordner oder als Konfliktkopie: eigene Zeile, ohne den Stand im Browser
      const own = owner.has(e.id) ? owner.get(e.id) === key : !e.konflikt && !claimed.has(e.id);
      const lib = own ? libById.get(e.id) || null : null;
      if (own) { claimed.add(e.id); owner.set(e.id, key); }
      const lokal = Boolean(lib && !lib.gesichert);
      const shown = lokal ? lib : e;
      rows.push({
        ...baseRow(shown),
        key,
        ...where,
        geaendert: Math.max(fileTime(e), lokal ? lib.geaendert || 0 : 0),
        von: e.von || '',
        lib,
        datei: e,
        lokalGeaendert: lokal,
        konflikt: e.konflikt || '',
        lock,
        fehler: '',
      });
    }
  }
  for (const e of library) {
    if (!e || !e.id || claimed.has(e.id)) continue;
    const browser = (e.quelle || 'browser') === 'browser' && !e.gesichert;
    owner.set(e.id, `lib:${e.id}`);
    rows.push({
      ...baseRow(e),
      key: `lib:${e.id}`,
      ort: browser ? 'browser' : 'datei',
      ordner: null,
      pfad: '',
      geaendert: e.geaendert || e.geoeffnet || 0,
      von: '',
      lib: e,
      datei: null,
      lokalGeaendert: !browser && !e.gesichert,
      konflikt: '',
      lock: null,
      fehler: '',
    });
  }
  for (const r of rows) {
    // Archiv und Anheften gelten je id: nur für die Zeile, der die id gehört (nicht für eine Konfliktkopie oder
    // dieselbe Datei in einem zweiten Ordner – die bleiben sichtbar und bekommen diese Aktionen nicht)
    r.zweit = Boolean(r.id && owner.get(r.id) !== r.key);
    const a = (r.id && !r.zweit && ansicht[r.id]) || {};
    r.archiviert = Boolean(a.archiviert);
    r.angeheftet = Boolean(a.angeheftet) && !r.archiviert;
    r.still = Boolean(a.still);
    r.offen = Boolean(current && r.id === current && owner.get(r.id) === r.key);
    r.treffer = [];
    Object.assign(r, listStats(r.listen, now));
  }
  return rows;
}

// ---------- Filter ----------
export const CHIPS = ['aktiv', 'termin', 'browser', 'archiv'];

// «Termin bald»: eine noch nicht abgegebene Liste ist in den nächsten 7 Tagen fällig oder schon überfällig (aber
// nicht veraltet)
const soon = (r, now) => !r.archiviert && terminBald(r.termin, now) && !terminVeraltet(r.termin, now);

// Zähler je Filter; mit Suche zählt «Aktiv» das Archiv mit (Treffer dort sollen nicht verschwinden)
export function chipCounts(rows, { suche = false, now = Date.now() } = {}) {
  return {
    aktiv: rows.filter((r) => suche || !r.archiviert).length,
    termin: rows.filter((r) => soon(r, now)).length,
    browser: rows.filter((r) => r.ort === 'browser').length,
    archiv: rows.filter((r) => r.archiviert).length,
  };
}

export function filterRows(rows, chip = 'aktiv', { suche = false, now = Date.now() } = {}) {
  if (chip === 'termin') return rows.filter((r) => soon(r, now));
  if (chip === 'browser') return rows.filter((r) => r.ort === 'browser');
  if (chip === 'archiv') return rows.filter((r) => r.archiviert);
  return rows.filter((r) => suche || !r.archiviert);
}

// ---------- Ordnung ----------
const collator = typeof Intl !== 'undefined' ? new Intl.Collator('de-CH', { numeric: true, sensitivity: 'base' }) : null;
const cmpText = (a, b) => (collator ? collator.compare(a, b) : a.localeCompare(b));

// key: 'geaendert' (Standard, neuste zuerst), 'objekt' (A–Z), 'kg' (schwerste zuerst), 'termin' (nächster zuerst,
// ohne Termin immer am Schluss); dir 'asc' | 'desc'
export const defaultDir = (key) => (key === 'objekt' || key === 'termin' ? 'asc' : 'desc');
export function sortRows(rows, key = 'geaendert', dir = null) {
  const d = dir || defaultDir(key);
  const sign = d === 'asc' ? 1 : -1;
  const name = (r) => r.objekt || r.titel || '';
  const by = {
    geaendert: (a, b) => (a.geaendert - b.geaendert) * sign,
    objekt: (a, b) => cmpText(name(a), name(b)) * sign,
    kg: (a, b) => (a.kg - b.kg) * sign,
    termin: (a, b) => (!a.termin || !b.termin ? (a.termin ? -1 : b.termin ? 1 : 0) : (a.termin.von - b.termin.von) * sign),
  }[key] || ((a, b) => (a.geaendert - b.geaendert) * sign);
  // bei Gleichstand: neuste zuerst, dann Objekt
  return [...rows].sort((a, b) => by(a, b) || b.geaendert - a.geaendert || cmpText(name(a), name(b)));
}

// ---------- Archiv vorschlagen ----------
// Projekte, die ganz abgegeben und seit einem halben Jahr unverändert sind, oder gleich welcher Status seit über einem
// Jahr (alte Projekte von vor dem Status); nicht angeheftet, nicht schon archiviert, nicht «nicht mehr fragen»
export function archiveSuggestions(rows, now = Date.now(), days = ARCHIVE_AFTER_DAYS, idleDays = ARCHIVE_IDLE_DAYS) {
  return rows.filter((r) => r.id && !r.fehler && !r.konflikt && !r.zweit && !r.archiviert && !r.angeheftet && !r.still && !r.offen
    && r.geaendert && (now - r.geaendert > idleDays * DAY || (r.nListen > 0 && r.nAb === r.nListen && now - r.geaendert > days * DAY)));
}

// ---------- Zeitabschnitte ----------
const startOfDay = (t) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
// Montag 00:00 der Woche von t
const startOfWeek = (t) => {
  const d = new Date(startOfDay(t));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};

// Zeilen (nach Geändert geordnet) in Abschnitte: «Angeheftet» (alle, auch über PINNED_MAX – etwa nach Wiederherstellen
// oder aus einer Sicherung), «Diese Woche», «Diesen Monat», «Früher in 2026», «2025» … Ergebnis [{ titel, rows }]
// ohne leere Abschnitte
export function groupRows(rows, now = Date.now()) {
  const pinned = rows.filter((r) => r.angeheftet);
  const pinnedKeys = new Set(pinned.map((r) => r.key));
  const n = new Date(now);
  const week = startOfWeek(now);
  const month = new Date(n.getFullYear(), n.getMonth(), 1).getTime();
  const year = new Date(n.getFullYear(), 0, 1).getTime();
  const groups = [];
  const add = (titel, r) => {
    let g = groups.find((x) => x.titel === titel);
    if (!g) {
      g = { titel, rows: [] };
      groups.push(g);
    }
    g.rows.push(r);
  };
  if (pinned.length) groups.push({ titel: 'Angeheftet', rows: pinned });
  for (const r of rows) {
    if (pinnedKeys.has(r.key)) continue;
    const t = r.geaendert || 0;
    if (!t) add('Ohne Datum', r);
    else if (t >= week) add('Diese Woche', r);
    else if (t >= month) add('Diesen Monat', r);
    else if (t >= year) add(`Früher in ${n.getFullYear()}`, r);
    else add(String(new Date(t).getFullYear()), r);
  }
  // «Ohne Datum» ans Ende
  const i = groups.findIndex((g) => g.titel === 'Ohne Datum');
  if (i >= 0 && i < groups.length - 1) groups.push(...groups.splice(i, 1));
  return groups;
}

// Datum kurz: «heute», «gestern», «2.12.», «12.8.2025»
export function dateText(ms, now = Date.now()) {
  if (!ms) return '';
  const day = startOfDay(ms);
  const today = startOfDay(now);
  if (day === today) return 'heute';
  if (day === startOfDay(today - DAY / 2)) return 'gestern';
  const d = new Date(ms);
  const dm = `${d.getDate()}.${d.getMonth() + 1}.`;
  return d.getFullYear() === new Date(now).getFullYear() ? dm : `${dm}${d.getFullYear()}`;
}

// Gewicht in t mit zwei Stellen («1.24 t»), unter 10 kg in kg
export function weightText(kg) {
  if (!kg) return '–';
  if (kg < 10) return `${Math.round(kg * 10) / 10} kg`;
  return `${(kg / 1000).toFixed(2)} t`;
}
