// Dateien von Eisenlister Web (ohne DOM):
//   .eisenliste   Projekt mit Liste(n) als JSON { format: 'eisenlister', v: 1, projekt }
//   .eisenprofil  Firmenkopf, Logo, Kopf im Druck, Excel-Vorlagen, Favoriten { format: 'eisenlister-profil', v: 1, … }
import { looksLikeModel, sanitizeModel, replacedNote, newId } from './model.js';
import { DIAMETERS } from './rebar-core.js';
import { tr } from '../shared/i18n.js';
import { createKopf, sanitizeKopf } from './kopf.js';

export const EXT_LIST = '.eisenliste';
export const EXT_PROFILE = '.eisenprofil';
export const PROFILE_FORMAT = 'eisenlister-profil';

const stripBom = (text) => String(text).replace(/^﻿/, '').trim();

// meta (optional) steht neben dem Projekt, nicht darin: { gespeichert: ISO-Zeit, von: Name/Kürzel, kette } – wer die
// Datei zuletzt gespeichert hat (Team-Ordner). kette: Fingerabdrücke der Stände, auf denen die Datei aufbaut (der
// eigene zuerst) – daran erkennt das Zusammenführen, ob sie vom Stand abstammt, den ein Tab zuletzt kannte.
// Ältere Fassungen lesen es nicht und lassen es beim Speichern weg.
export const KETTE_MAX = 40;
export function serializeModel(model, meta = null) {
  const m = sanitizeMeta(meta);
  return JSON.stringify(m ? { ...sanitizeModel(model), meta: m } : sanitizeModel(model), null, 1);
}

export function sanitizeMeta(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const at = typeof raw.gespeichert === 'string' && raw.gespeichert.length <= 40 && Number.isFinite(Date.parse(raw.gespeichert)) ? raw.gespeichert : '';
  const von = typeof raw.von === 'string' ? raw.von.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60) : '';
  const kette = Array.isArray(raw.kette) ? raw.kette.filter((h) => typeof h === 'string' && /^[0-9a-z]{4,20}$/.test(h)).slice(0, KETTE_MAX) : [];
  return at || von || kette.length ? { gespeichert: at, von, ...(kette.length ? { kette } : {}) } : null;
}

// ---------- Profil ----------
const LOGO_MAX = 600 * 1024; // als data-URL
const TEMPLATE_MAX = 4 * 1024 * 1024; // base64
export const TEMPLATES_MAX = 10;

export function createProfile() {
  return { format: PROFILE_FORMAT, v: 1, verfasser: '', logo: '', vorlagen: [], standardVorlage: 'standard', standardVorlageMatten: 'standard', favoriten: [], standard: { ds: 10, sorte: 'B500B' }, kopf: createKopf() };
}

export function sanitizeProfile(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = createProfile();
  out.verfasser = typeof src.verfasser === 'string' ? src.verfasser.slice(0, 400) : '';
  out.logo = typeof src.logo === 'string' && /^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(src.logo) && src.logo.length <= LOGO_MAX ? src.logo : '';
  out.vorlagen = (Array.isArray(src.vorlagen) ? src.vorlagen : []).filter((v) => v && typeof v.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(v.data) && v.data.length <= TEMPLATE_MAX)
    .slice(0, TEMPLATES_MAX)
    .map((v) => {
      // arten: wofür die Vorlage taugt ({{#ROW}} → Stablisten, {{#MATTE}} → Mattenlisten); ältere Profile: Stablisten
      const arten = (Array.isArray(v.arten) ? v.arten : ['stab']).filter((a) => a === 'stab' || a === 'matten');
      return { id: typeof v.id === 'string' && /^[\w-]{1,40}$/.test(v.id) ? v.id : newId(), name: String(v.name || 'Vorlage').slice(0, 80), data: v.data, arten: arten.length ? [...new Set(arten)] : ['stab'] };
    });
  const fits = (id, art) => id === 'standard' || out.vorlagen.some((v) => v.id === id && v.arten.includes(art));
  out.standardVorlage = fits(src.standardVorlage, 'stab') ? src.standardVorlage : 'standard';
  out.standardVorlageMatten = fits(src.standardVorlageMatten, 'matten') ? src.standardVorlageMatten : 'standard';
  out.favoriten = (Array.isArray(src.favoriten) ? src.favoriten : []).filter((f) => typeof f === 'string' && /^[\w-]{1,40}$/.test(f)).slice(0, 20);
  const std = src.standard && typeof src.standard === 'object' ? src.standard : {};
  out.standard = { ds: DIAMETERS.includes(Number(std.ds)) ? Number(std.ds) : 10, sorte: typeof std.sorte === 'string' && std.sorte ? std.sorte.slice(0, 20) : 'B500B' };
  // Kopf im Druck (kopf.js): ältere Profile ohne kopf → Kopf A, 18 mm Logo, ohne Fusszeile (Druck wie bisher). Das Format
  // bleibt v: 1 – ältere Fassungen der App lassen kopf beim Lesen einfach weg.
  out.kopf = sanitizeKopf(src.kopf);
  return out;
}

// ---------- Profil in mehreren Tabs ----------
// Gesamtprüfung 26.12.2026 (D-4): Jeder Tab schrieb das ganze Profil aus seinem Speicher und überschrieb so still, was
// ein anderer Tab inzwischen eingetragen hatte (Firmenkopf, Kopf im Druck, Logo, Vorlagen). Jetzt schreibt ein Tab nur
// die Felder, die er selbst geändert hat, auf den gespeicherten Stand, und übernimmt die Felder der anderen.
// Felder: oberste Ebene, bei Objekten (Kopf, Standard) je Unterfeld; Wert als JSON-Text (gelesen = so hat der Tab das
// Profil zuletzt gelesen bzw. geschrieben).
export function profilFelder(profile) {
  const out = {};
  for (const [k, v] of Object.entries(sanitizeProfile(profile))) {
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const [sub, w] of Object.entries(v)) out[`${k}.${sub}`] = JSON.stringify(w);
    else out[k] = JSON.stringify(v);
  }
  return out;
}
function setzeFeld(p, feld, json) {
  const [k, sub] = feld.split('.');
  const v = json === undefined ? undefined : JSON.parse(json);
  if (sub === undefined) p[k] = v;
  else p[k] = { ...(p[k] && typeof p[k] === 'object' ? p[k] : {}), [sub]: v };
}
// Zum Schreiben: gespeicherter Stand + die Felder, die dieser Tab seit «gelesen» geändert hat → { profil, felder }
export function profilZusammen(stored, mine, gelesen) {
  const meine = profilFelder(mine);
  const felder = Object.keys(meine).filter((f) => meine[f] !== gelesen[f]);
  const p = sanitizeProfile(stored);
  for (const f of felder) setzeFeld(p, f, meine[f]);
  return { profil: sanitizeProfile(p), felder };
}
// Gespeicherten Stand (von einem anderen Tab) übernehmen – ausser Feldern, die dieser Tab seit «gelesen» selbst geändert
// und noch nicht geschrieben hat → { profil, gelesen, neu } (neu: etwas übernommen)
export function profilUebernehmen(jetzt, stored, gelesen) {
  const hier = profilFelder(jetzt);
  const dort = profilFelder(stored);
  const p = sanitizeProfile(jetzt);
  const g = { ...gelesen };
  let neu = false;
  for (const [f, json] of Object.entries(dort)) {
    if (json === g[f] || hier[f] !== g[f]) continue;
    if (json !== hier[f]) { setzeFeld(p, f, json); neu = true; }
    g[f] = json;
  }
  return { profil: sanitizeProfile(p), gelesen: g, neu };
}

export function serializeProfile(profile) {
  return JSON.stringify(sanitizeProfile(profile));
}

// ---------- Einlesen ----------
// Liefert { kind: 'model' | 'profile', model?, profile?, notes: [] } oder wirft einen Fehler mit verständlichem Text.
// Was die Datei ist, steht im Inhalt (format); den Dateinamen, den die Aufrufer mitgeben, braucht es nicht.
export function parseFile(text) {
  let raw;
  try {
    raw = JSON.parse(stripBom(text));
  } catch {
    throw new Error(tr`Die Datei ist keine Eisenliste (kein gültiges JSON).`);
  }
  if (raw && raw.format === PROFILE_FORMAT) return { kind: 'profile', profile: sanitizeProfile(raw), notes: [] };
  if (!looksLikeModel(raw)) throw new Error(tr`Die Datei ist keine Eisenliste.`);
  const notes = [];
  if (Number(raw.v) > 1) notes.push(tr`Die Datei stammt aus einer neueren Version – unbekannte Angaben fallen weg.`);
  const model = sanitizeModel(raw);
  // unsinnige Zahlen (von Hand veränderte Datei) nicht still ersetzen: melden, welche
  const replaced = replacedNote(raw, model);
  if (replaced) notes.push(replaced);
  return { kind: 'model', model, meta: sanitizeMeta(raw.meta), notes };
}

// sicherer Dateiname aus Projekt und Liste
export function fileBaseName(model) {
  const p = model && model.projekt ? model.projekt : {};
  const l = p.listen && p.listen[0] ? p.listen[0] : {};
  const parts = [l.listeNr || l.planNr, p.objekt || l.bauteil].filter(Boolean).join(' ');
  // NFC und nach Zeichen gekürzt (nicht nach UTF-16-Einheiten: ein Emoji an der Grenze würde zerschnitten)
  const clean = parts.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
  const base = [...clean].slice(0, 80).join('').trim();
  return base || 'Eisenliste';
}
