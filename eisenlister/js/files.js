// Dateien von Eisenlister Web (ohne DOM):
//   .eisenliste   Projekt mit Liste(n) als JSON { format: 'eisenlister', v: 1, projekt }
//   .eisenprofil  Firmenkopf, Logo, Excel-Vorlagen, Lieblingsformen { format: 'eisenlister-profil', v: 1, … }
//   .bprolist     alte Listen aus BenderPro (Desktop) – nur einlesen
import { looksLikeModel, sanitizeModel, createModel, createListe, createPosition, newId } from './model.js';
import { rollDiameter, DIAMETERS } from './rebar-core.js';
import { recognize, toSchenkel, carryRolls } from './shapes.js';
import { tr } from '../shared/i18n.js';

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
  return { format: PROFILE_FORMAT, v: 1, verfasser: '', logo: '', vorlagen: [], standardVorlage: 'standard', standardVorlageMatten: 'standard', favoriten: [], standard: { ds: 10, sorte: 'B500B' } };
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
  return out;
}

export function serializeProfile(profile) {
  return JSON.stringify(sanitizeProfile(profile));
}

// ---------- Einlesen ----------
// Liefert { kind: 'model' | 'profile', model?, profile?, notes: [] } oder wirft einen Fehler mit verständlichem Text
export function parseFile(text, name = '') {
  const lower = String(name).toLowerCase();
  if (lower.endsWith('.bprolist') || /^﻿?BENDERPROLIST=1/.test(String(text))) return parseBprolist(text);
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
  return { kind: 'model', model: sanitizeModel(raw), meta: sanitizeMeta(raw.meta), notes };
}

// ---------- BenderPro (.bprolist) ----------
// Format: Zeilen key=value, Werte mit \\ \n \r \t maskiert; Kopf ausserhalb von [Item] … [/Item];
// Segmente als Segment.<i>.<key> (L in mm, A in Grad, rollType, hookType, hookRoll, hookMirror).
const unescape = (value) => value.replace(/\\(\\|n|r|t)/g, (_, c) => ({ '\\': '\\', n: '\n', r: '\r', t: '\t' }[c]));
const HOOK_DEG = { winkel90: 90, winkel135: 135, haken150: 160, schlaufe: 180 };

export function parseBprolist(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r\n|\n|\r/);
  const head = {};
  const items = [];
  let item = null;
  for (const line of lines) {
    if (line === '[Item]') { item = { fields: {}, segs: [] }; continue; }
    if (line === '[/Item]') { if (item) items.push(item); item = null; continue; }
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const value = unescape(line.slice(eq + 1));
    if (!item) { head[key] = value; continue; }
    const m = /^Segment\.(\d+)\.(\w+)$/.exec(key);
    if (m) {
      const i = Number(m[1]);
      if (i < 100) (item.segs[i] = item.segs[i] || {})[m[2]] = value;
    } else {
      item.fields[key] = value;
    }
  }
  if (!items.length && head.BENDERPROLIST !== '1') throw new Error(tr`Die Datei ist keine BenderPro-Liste.`);

  const notes = [];
  const model = createModel();
  const liste = model.projekt.listen[0] = createListe();
  model.projekt.objekt = head.Projekt || head.Project || '';
  model.projekt.verfasser = head.Kontakt || head.Contact || '';
  liste.planNr = head.Plan || '';
  liste.listeNr = head.Plan || '';
  liste.gez = head.Bearbeiter || head.Editor || '';
  liste.sorte = head.DefaultSorte || 'B500B';
  const defaultDs = Number(head.DefaultDs_mm) || 10;
  const truthy = (v) => /^(1|true|yes|ja)$/i.test(String(v || '').trim());
  let hooks = 0;
  let mixedRolls = 0;
  const otherSorten = new Set();

  items.forEach((it, index) => {
    const f = it.fields;
    const ds = Number(f.Ds_mm || f.ds_mm) || defaultDs;
    const segs = it.segs.filter(Boolean).map((s) => ({
      L: Math.max(0, Math.round(Number(s.L) || 0)),
      A: Number(s.A) || 0,
      roll: ['d1', 'd2', 'd3'].includes(String(s.rollType || '').toLowerCase()) ? String(s.rollType).toLowerCase() : 'd3',
      hook: String(s.hookType || 'none').toLowerCase(),
      hookRoll: ['d1', 'd2', 'd3'].includes(String(s.hookRoll || '').toLowerCase()) ? String(s.hookRoll).toLowerCase() : 'd3',
      mirror: truthy(s.hookMirror),
    }));
    // Rollen der Biegungen (und Haken): die häufigste gilt für die Position, abweichende stehen an der Biegung (R)
    const rolls = [];
    segs.slice(0, -1).forEach((s) => { if (Math.abs(s.A) >= 0.5) rolls.push(s.roll); });
    const hookOf = (s) => HOOK_DEG[s.hook] || 0;
    if (segs.length && hookOf(segs[0])) rolls.push(segs[0].hookRoll);
    if (segs.length > 1 && hookOf(segs[segs.length - 1])) rolls.push(segs[segs.length - 1].hookRoll);
    const count = rolls.reduce((acc, r) => ({ ...acc, [r]: (acc[r] || 0) + 1 }), {});
    const rolle = Object.keys(count).sort((a, b) => count[b] - count[a] || (a === 'd3' ? -1 : 1))[0] || 'd3';
    if (Object.keys(count).length > 1) mixedRolls++;
    // Haken werden zu Schenkeln: Aussenmass = Schwanz (mind. 75 mm bzw. 10Ø) + Aussenradius, auf ganze cm aufgerundet
    const tail = Math.max(75, 10 * ds);
    const hookLeg = (s) => Math.ceil((tail + rollDiameter(ds, s.hookRoll) / 2 + ds) / 10) * 10;
    const own = (roll) => (roll !== rolle ? { R: roll } : {});
    const legs = segs.map((s, i) => ({ L: s.L, A: i < segs.length - 1 ? s.A : 0, ...(i < segs.length - 1 && Math.abs(s.A) >= 0.5 ? own(s.roll) : {}) }));
    if (segs.length) {
      const first = segs[0];
      const last = segs[segs.length - 1];
      if (hookOf(first)) {
        legs.unshift({ L: hookLeg(first), A: (first.mirror ? -1 : 1) * hookOf(first), ...own(first.hookRoll) });
        hooks++;
      }
      // ein Schenkel mit Haken: BenderPro setzte denselben Haken an beide Enden
      if (hookOf(last)) {
        legs[legs.length - 1].A = (last.mirror ? -1 : 1) * hookOf(last);
        Object.assign(legs[legs.length - 1], own(last.hookRoll));
        legs.push({ L: hookLeg(last), A: 0 });
        hooks++;
      }
    }
    const found = recognize(legs);
    const sorte = f.Sorte || f.sorte || liste.sorte;
    if (sorte !== liste.sorte) otherSorten.add(sorte);
    liste.positionen.push(createPosition({
      id: newId(),
      pos: Math.round(Number(f.Pos)) || index + 1,
      stk: Number.isFinite(Number(f.Stk)) && f.Stk !== '' ? Math.max(0, Math.round(Number(f.Stk))) : 1,
      ds,
      rolle,
      form: found ? { vorlage: found.tpl.id, params: found.params, schenkel: carryRolls(toSchenkel(found.tpl, found.params), legs) } : { vorlage: null, params: null, schenkel: legs },
      bemerkung: f.Bemerkung || '',
    }));
  });
  if (hooks) notes.push(tr`${hooks} Haken als Schenkel übernommen (Länge = Schwanz + Aussenradius): bitte die Masse prüfen.`);
  if (mixedRolls) notes.push(tr`${mixedRolls} Positionen haben verschiedene Biegerollen – übernommen je Biegung (Bearbeitungsgrad S).`);
  if (otherSorten.size) notes.push(tr`Positionen mit anderer Stahlsorte (${[...otherSorten].join(', ')}): Die Richtlinie verlangt eine eigene Liste pro Sorte.`);
  return { kind: 'model', model: sanitizeModel(model), notes };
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
