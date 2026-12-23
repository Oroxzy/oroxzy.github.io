// Revisionen einer Eisenliste (ohne DOM, in Node testbar).
//
// liste.revisionen = [{ id, index: 'a', datum, text, gez, basis: { positionen, zubehoer } }]
//   basis = Stand der Liste in dem Moment, in dem die Revision angelegt wurde – also der ausgegebene Stand der
//   vorherigen Revision. Alles, was sich danach an Positionen und Zubehör ändert, gehört zu dieser Revision.
// Für jede Position zählt die letzte Revision, in der sie geändert oder neu angelegt wurde (Markierung «Δ b» in
// Liste, Druck, Excel und CSV). Gelöschte Positionen erscheinen in der Zusammenfassung der Revision («entfällt»).
import { cleanLegs } from './rebar-core.js';

export const REV_MAX = 30;

// nächster Revisionsindex: '' → a, a → b, z → aa, az → ba, Z → AA, 1 → 2; sonst a
export function nextRevIndex(current) {
  const c = String(current || '').trim();
  if (!c || c === '-' || c === '–') return 'a';
  if (/^\d+$/.test(c)) return String(Number(c) + 1);
  if (!/^(?:[a-z]+|[A-Z]+)$/.test(c)) return 'a';
  const a = c === c.toLowerCase() ? 97 : 65;
  const digits = [...c].map((ch) => ch.charCodeAt(0) - a);
  let k = digits.length - 1;
  while (k >= 0 && digits[k] === 25) digits[k--] = 0;
  if (k < 0) return String.fromCharCode(a).repeat(c.length + 1);
  digits[k]++;
  return String.fromCharCode(...digits.map((d) => a + d));
}

// Inhalt, der für die Biegerei zählt (die Reihenfolge in der Liste nicht)
const posKey = (p) => JSON.stringify([p.pos, p.stk, p.ds, p.rolle, cleanLegs(p.form && p.form.schenkel), p.bemerkung || '']);
const accKey = (z) => JSON.stringify([z.art, z.hoehe || 0, z.stk || 0, z.bemerkung || '']);
const matKey = (m) => JSON.stringify([m.pos, m.stk, m.art, m.katalog || null, m.typ || '', m.L, m.B, m.art === 'lager' ? [m.formatL, m.formatB] : null, m.kgFormat || 0, m.art === 'liste' ? [m.laengs, m.quer] : null, m.bemerkung || '', m.biegung || null]);

function diff(from, to, key) {
  const before = new Map((from || []).map((x) => [x.id, x]));
  const after = new Set((to || []).map((x) => x.id));
  const changed = [];
  const added = [];
  for (const x of to || []) {
    const old = before.get(x.id);
    if (!old) added.push(x);
    else if (key(old) !== key(x)) changed.push(x);
  }
  const removed = (from || []).filter((x) => !after.has(x.id));
  return { changed, added, removed };
}

// Fingerabdruck des Inhalts (Positionen, Matten, Zubehör, Stahlsorte), wie ihn die Biegerei sieht: bei der Abgabe
// festgehalten (liste.abgabeStand), daran erkennt die App «seither geändert». Umsortieren zählt nicht (nach id
// geordnet). Die Sorte zählt erst, wenn sie nicht B500B ist – so bleiben Abgaben von vor dieser Regel mit B500B
// gültig; solche mit anderer Sorte gelten danach als «seither geändert» (kurzer Übergang, in Kauf genommen).
export function contentStamp(liste) {
  const l = liste || {};
  const byId = (a, key) => (Array.isArray(a) ? a : []).map((x) => [String(x.id), key(x)]).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  const parts = [byId(l.positionen, posKey), byId(l.matten, matKey), byId(l.zubehoer, accKey)];
  if (l.sorte && l.sorte !== 'B500B') parts.push(String(l.sorte));
  return textHash(JSON.stringify(parts));
}

// kurzer Hash eines Texts: FNV-1a, zweimal mit verschiedenem Anfang (64 Bit genügen, um zufällige Gleichheit
// auszuschliessen), Base36
export function textHash(s) {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x01000193) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}

// abgegeben und seither am Inhalt geändert?
export const changedSinceIssue = (liste) => Boolean(liste && liste.status === 'abgegeben' && liste.abgabeStand && contentStamp(liste) !== liste.abgabeStand);

const posNumbers = (list) => [...new Set(list.map((p) => p.pos))].sort((a, b) => a - b);

// Auswertung aller Revisionen einer Liste:
//   marks     Map Positions-id → Index der letzten Revision mit Änderung
//   accMarks  Map Zubehör-id → Index
//   perRev    je Revision { index, datum, text, gez, changed: [Pos.], added: [Pos.], removed: [Pos.], acc: Anzahl }
//   current   Index der laufenden (letzten) Revision oder null
export function revisionState(liste) {
  const revs = Array.isArray(liste && liste.revisionen) ? liste.revisionen : [];
  const marks = new Map();
  const accMarks = new Map();
  const perRev = revs.map((r, k) => {
    const to = k + 1 < revs.length ? revs[k + 1].basis : { positionen: liste.positionen, matten: liste.matten, zubehoer: liste.zubehoer };
    // Stab- und Mattenpositionen zusammen (eine Liste hat nur eine der beiden Arten)
    const ds = diff(r.basis.positionen, to.positionen, posKey);
    const dm = diff(r.basis.matten || [], to.matten || [], matKey);
    const d = { changed: [...ds.changed, ...dm.changed], added: [...ds.added, ...dm.added], removed: [...ds.removed, ...dm.removed] };
    const z = diff(r.basis.zubehoer, to.zubehoer, accKey);
    for (const p of [...d.changed, ...d.added]) marks.set(p.id, r.index);
    for (const x of [...z.changed, ...z.added]) accMarks.set(x.id, r.index);
    return {
      index: r.index, datum: r.datum, text: r.text, gez: r.gez,
      changed: posNumbers(d.changed), added: posNumbers(d.added), removed: posNumbers(d.removed),
      acc: z.changed.length + z.added.length + z.removed.length,
    };
  });
  // Markierungen gelten nur für Positionen, die es noch gibt
  const alive = new Set([...(liste.positionen || []), ...(liste.matten || [])].map((p) => p.id));
  for (const key of [...marks.keys()]) if (!alive.has(key)) marks.delete(key);
  return { marks, accMarks, perRev, current: revs.length ? revs[revs.length - 1].index : null };
}

// Positionsnummern kurz: «3, 5, 12» bzw. bei vielen «3, 5, 7, … (24 Pos.)»
const numbers = (list, max) => (list.length <= max ? list.join(', ') : `${list.slice(0, max).join(', ')}, … (${list.length} Pos.)`);

// automatische Zusammenfassung einer Revision für Tabelle, Druck und Excel. Ohne geänderte Position, aber mit Text
// (z. B. «Stahlsorte B500B → B500A»): leer – der Text sagt es
export function revisionSummary(r, maxArg = 12) {
  const max = Number.isInteger(maxArg) && maxArg > 0 ? maxArg : 12; // auch als map(revisionSummary) sicher
  const parts = [];
  if (r.changed.length) parts.push(`geändert Pos. ${numbers(r.changed, max)}`);
  if (r.added.length) parts.push(`neu Pos. ${numbers(r.added, max)}`);
  if (r.removed.length) parts.push(`entfällt Pos. ${numbers(r.removed, max)}`);
  if (r.acc) parts.push('Distanzkörbe/Zubehör geändert');
  return parts.length ? parts.join(' · ') : r.text ? '' : 'keine Änderung an Positionen';
}

// neue Revision: jetziger Stand als Grundlage (tiefe Kopie), rev. der Liste wird der neue Index
export function createRevision(liste, { index, datum = '', text = '', gez = '', id = null } = {}) {
  const copy = (x) => JSON.parse(JSON.stringify(x || []));
  return {
    id: id || Math.random().toString(36).slice(2, 10),
    index: String(index || nextRevIndex(liste.rev)),
    datum: String(datum || ''),
    text: String(text || ''),
    gez: String(gez || ''),
    basis: { positionen: copy(liste.positionen), matten: copy(liste.matten), zubehoer: copy(liste.zubehoer) },
  };
}

// Dreieck mit Revisionsbuchstabe (wie auf Plänen) als SVG; size in px bzw. mit unit in mm.
// minPx (Bildschirm, px): das Dreieck wird so gross, dass der Buchstabe mindestens minPx misst (REV_MARK_PX)
export const REV_MARK_PX = 11;
// Bildschirm: das Dreieck hat immer die Grösse für einen Buchstaben; ein längerer Index («ab», «2026a») bleibt gleich
// gross und läuft durch die offenen Seiten des Dreiecks hinaus (die viewBox wird so breit wie der Text) – sonst wuchs
// das Dreieck bei «2026a» auf 50 px und machte jede geänderte Zeile dreimal so hoch (Ä-3).
const r2 = (v) => Math.round(v * 100) / 100;
const markTextW = (t) => [...t].reduce((w, ch) => w + (/[mwMW]/.test(ch) ? 0.9 : /[A-Z]/.test(ch) ? 0.72 : 0.6), 0);
export function revMarkSvg(index, { size = 16, unit = 'px', color = 'currentColor', minPx = 0 } = {}) {
  const t = String(index).slice(0, 5).replace(/[<>&"]/g, '');
  let fs = t.length > 4 ? 4.4 : t.length > 3 ? 5.4 : t.length > 1 ? 7.5 : 9.5; // «2026a» passt noch ins Dreieck
  let path = 'M10 1.2 L18.8 16.8 L1.2 16.8 Z';
  let vx = 0;
  let vw = 20;
  if (unit === 'px' && minPx) {
    fs = 9.5;
    size = Math.max(size, Math.ceil((minPx * 20 / fs) * 10) / 10); // viewBox 20 breit
    if (t.length > 1) {
      // Seiten nur oberhalb und unterhalb der Schrift (Ziffernhöhe 0.72 em über der Grundlinie 14.6)
      const top = 14.6 - 0.72 * fs - 0.9;
      const bottom = 15.6;
      const side = (y) => (8.8 * (y - 1.2)) / 15.6;
      path = `M${r2(10 - side(top))} ${r2(top)} L10 1.2 L${r2(10 + side(top))} ${r2(top)} M${r2(10 - side(bottom))} ${bottom} L1.2 16.8 L18.8 16.8 L${r2(10 + side(bottom))} ${bottom}`;
      vw = Math.max(20, markTextW(t) * fs + 2);
      vx = (20 - vw) / 2;
    }
  }
  const w = (size * vw) / 20;
  return `<svg class="rev-mark" viewBox="${r2(vx)} 0 ${r2(vw)} 18" width="${r2(w)}${unit === 'px' ? '' : unit}" height="${(size * 0.9).toFixed(2)}${unit === 'px' ? '' : unit}" role="img" aria-label="rev. ${t}"><path d="${path}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round"${path.includes('M', 1) ? ' stroke-linecap="round"' : ''}/><text x="10" y="14.6" font-size="${fs}" font-weight="700" text-anchor="middle" fill="${color}" font-family="Arial, Helvetica, sans-serif">${t}</text></svg>`;
}
