// Teilen per Link (ohne DOM, in Node testbar): das ganze Projekt steckt im Teil der Adresse nach «#». Dieser Teil geht
// nie an einen Server – auch nicht an GitHub Pages –, er bleibt im Browser von Absender und Empfänger.
//   Format: #e1.<base64url>  (e = Eisenlister, 1 = Version des Link-Formats)
//   Inhalt: dasselbe JSON wie in der Datei .eisenliste, dazu «offen» (Index der offenen Liste), gepackt mit deflate-raw
// Nicht im Link: das Profil (Logo, eigene Excel-Vorlagen, Favoriten) – das bleibt bei jedem selbst.
import { sanitizeModel, looksLikeModel, replacedNote } from './model.js';
import { deflateRaw, utf8, text } from './zip.js';
import { tr } from '../shared/i18n.js';

export const LINK_PREFIX = 'e1.';
// Länge des ganzen Links in Zeichen: darüber kürzen manche Mail- und Chatprogramme (Outlook, Teams, SMS) den Link
export const LINK_WARN = 8000;
// darüber kein Link mehr (Browser nehmen bis etwa 2 MB, das Einfügen in Programme scheitert aber früher)
export const LINK_MAX = 500000;
const JSON_MAX = 8 * 1024 * 1024; // entpackt höchstens 8 MB (Schutz vor einem Link, der riesig aufgeht)

const toBase64Url = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64Url = (s) => {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

// entpacken mit Obergrenze: bricht ab, sobald mehr als max Bytes herauskommen
async function inflateCapped(bytes, max) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) { await reader.cancel(); throw new Error('gross'); }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// gehört der Teil nach «#» zu einem geteilten Projekt?
export const isShareHash = (hash) => String(hash || '').replace(/^#/, '').startsWith(LINK_PREFIX);

// Projekt → Teil nach «#» (ohne «#»)
export async function encodeShare(model, { offen = 0 } = {}) {
  const m = sanitizeModel(model);
  const i = Number.isInteger(offen) && offen > 0 && offen < m.projekt.listen.length ? offen : 0;
  const json = JSON.stringify(i ? { ...m, offen: i } : m);
  return LINK_PREFIX + toBase64Url(await deflateRaw(utf8(json)));
}

// ganzer Link zur Seite base (ohne # und Abfrage); { url, length, warn, tooLong }
export async function shareLink(model, base, opts = {}) {
  const url = `${String(base).replace(/[?#].*$/, '')}#${await encodeShare(model, opts)}`;
  return { url, length: url.length, warn: url.length > LINK_WARN, tooLong: url.length > LINK_MAX };
}

// Mindestgrösse eines Eintrags nach dem Bereinigen (Position und Matte über 110 Zeichen JSON, Zubehör über 65): ein
// Link aus encodeShare enthält das bereinigte JSON, also nie mehr Einträge, als in JSON_MAX passen. Ein gebauter Link
// mit lauter «{}» ging sonst klein durch und wurde riesig (10 KB → 1.5 Mio. Positionen; Gesamtprüfung 26.12.2026, X-2)
const EINTRAG_MIN = { positionen: 100, matten: 100, zubehoer: 60 };
function eintraegeZuViel(raw) {
  let summe = 0;
  const zaehle = (o) => {
    if (!o || typeof o !== 'object') return;
    for (const [k, w] of Object.entries(EINTRAG_MIN)) if (Array.isArray(o[k])) summe += o[k].length * w;
  };
  const listen = raw && raw.projekt && Array.isArray(raw.projekt.listen) ? raw.projekt.listen : [];
  for (const l of listen) {
    zaehle(l);
    if (l && Array.isArray(l.revisionen)) for (const r of l.revisionen) zaehle(r && r.basis);
  }
  return summe > JSON_MAX;
}

// Teil nach «#» → { model, offen, notes }; notes: ersetzte unsinnige Werte (wie beim Öffnen einer Datei); Fehler mit
// verständlicher Meldung
export async function decodeShare(hash) {
  const body = String(hash || '').replace(/^#/, '');
  if (!body.startsWith(LINK_PREFIX)) throw new Error(tr`Der Link enthält keine Eisenliste.`);
  const data = body.slice(LINK_PREFIX.length);
  if (data.length > LINK_MAX || !/^[A-Za-z0-9_-]+$/.test(data)) throw new Error(tr`Der Link ist unvollständig oder beschädigt – beim Kopieren ging vermutlich ein Teil verloren.`);
  let raw;
  try {
    raw = JSON.parse(text(await inflateCapped(fromBase64Url(data), JSON_MAX)));
  } catch (error) {
    throw new Error(error && error.message === 'gross'
      ? tr`Der Link ist zu gross.`
      : tr`Der Link ist unvollständig oder beschädigt – beim Kopieren ging vermutlich ein Teil verloren.`);
  }
  if (!looksLikeModel(raw)) throw new Error(tr`Der Link enthält keine Eisenliste.`);
  if (eintraegeZuViel(raw)) throw new Error(tr`Der Link ist zu gross.`);
  const model = sanitizeModel(raw);
  const offen = Number.isInteger(raw.offen) && raw.offen > 0 && raw.offen < model.projekt.listen.length ? raw.offen : 0;
  const replaced = replacedNote(raw, model, 8, 'im Link');
  return { model, offen, notes: replaced ? [replaced] : [] };
}
