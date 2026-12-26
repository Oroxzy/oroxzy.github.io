// Excel-Vorlagen füllen (ohne DOM, in Node testbar) – Nachfolger der Token-Engine aus BenderPro.
//
// Die Vorlage bleibt, wie sie ist (Logo, Farben, verbundene Zellen, Druckbereich); geändert werden nur Zellen mit
// Platzhaltern {{…}}:
//   {{NAME}}            Kopfwert (Text oder Zahl). Steht der Platzhalter allein in der Zelle und ist der Wert eine
//                       Zahl, wird die Zelle eine echte Zahl (keine «als Text gespeicherte Zahl»).
//   {{#ROW}} / {{#DK}}  Diese Zeile wird pro Position bzw. pro Distanzkorb wiederholt; die Platzhalter der Zeile
//                       gelten für die jeweilige Position. Zeilen darunter rutschen nach unten; Formeln, bedingte
//                       Formate, Gültigkeiten, Seitenumbrüche, Druckbereich und Bilder der Vorlage rutschen mit, wie
//                       beim Einfügen von Zeilen in Excel (SUM(F5:F5) wird SUM(F5:F16)). Formeln in der Schleifenzeile
//                       werden wie beim Kopieren nach unten angepasst.
//   {{#MATTE}} / {{#MATTYP}}  dasselbe für Mattenlisten: pro Matte bzw. pro Mattentyp im Zusammenzug.
//   {{IMG}} / {{LOGO}}  Bild der Form bzw. Logo aus dem Profil, eingepasst in die (verbundene) Zelle.
// Gegenüber BenderPro: Werte landen in der Zelle, in der der Platzhalter steht (keine festen Spalten), Schleifen
// sind allgemein, Bilder als PNG mit SVG daneben (Excel zeigt das SVG, ältere Programme das PNG).
// Unbekannte Platzhalter werden entfernt und gemeldet. Eine Beschriftung mit leerem Wert («Liefertermin: {{LIEFERTERMIN}}»
// ohne Liefertermin) ergibt eine leere Zelle.
import { text as decode, utf8 } from './zip.js';

const TOKEN = /\{\{\s*([#A-Za-z0-9_]+)\s*\}\}/g; // «{{ Stk }}» gilt wie «{{STK}}»
const ODD = /\{\{([^{}]{1,40})\}\}/g; // was danach noch wie ein Platzhalter aussieht («{{LÄNGE}}»)
const ROW_RE = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
const CELL_RE = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
const EMU = 9525; // pro Pixel (96 dpi)

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&');
const attr = (attrs, name) => {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs);
  return m ? m[1] : null;
};
const setAttr = (attrs, name, value) => (attr(attrs, name) === null ? `${attrs} ${name}="${value}"` : attrs.replace(new RegExp(`(^|\\s)${name}="[^"]*"`), `$1${name}="${value}"`));

export const colToIndex = (letters) => letters.split('').reduce((acc, ch) => acc * 26 + ch.charCodeAt(0) - 64, 0); // A = 1
export function indexToCol(n) {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}
const splitRef = (ref) => {
  const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(ref);
  return m ? { col: colToIndex(m[1]), row: Number(m[2]) } : null;
};

// Zahl als Text für Zellen mit weiterem Text («176.89 kg»): 2 Dezimalen, 3 wo nötig (Metergewicht 0.888 kg/m). Ganze
// Zahlen bleiben ganz (Stk., Pos.) – ausser Mengen in kg, m, m², m³ (Name …_KG…, …_M…): «0.00 kg» wie im Druck, nicht «0 kg»
// (Gesamtprüfung 26.12.2026)
const MENGE = /(^|_)(KG|M|M2|M3)(_|$)/;
export function numText(v, name = '') {
  if (typeof v !== 'number') return v === null || v === undefined ? '' : String(v);
  if (Number.isInteger(v)) return MENGE.test(name) ? v.toFixed(2) : String(v);
  const r3 = Math.round(v * 1000) / 1000;
  return Math.abs(r3 * 100 - Math.round(r3 * 100)) > 1e-6 ? r3.toFixed(3) : r3.toFixed(2);
}

// Werte mit «{{» (z. B. in einer Bemerkung) dürfen später nicht als Platzhalter gelten: bis zum Schluss maskiert
const GUARD = '';

// ---------- Bezüge verschieben ----------
// Zellbezüge in einer Formel ersetzen: fn({ row, absRow, col, absCol, role }) → { row, col }; role = 'start' | 'end'
// | 'single' (Bereich A1:B5 bzw. einzelner Bezug). Zeichenketten "…", Blattnamen '…' und Funktionsnamen (LOG10)
// bleiben, wie sie sind. sheet: Name des Blatts, dessen Zeilen sich ändern – Bezüge «Blatt!A1» bzw. «'Mein Blatt'!A1»
// darauf werden mit verschoben, solche auf andere Blätter nicht; local: Bezüge ohne Blattnamen gehören zu diesem Blatt
// (die Formel steht auf dem Blatt selbst).
const CELLREF = /(\$?)([A-Z]{1,3})(\$?)(\d{1,7})/g;
const QUOTED_RE = /("(?:[^"]|"")*"|'(?:[^']|'')*')/;
export function mapRefs(formula, fn, { sheet = null, local = true } = {}) {
  const parts = String(formula).split(QUOTED_RE); // ungerade Teile: "…" bzw. '…'
  // Blattname vor einem «!» am Ende von before: Name!A1 oder 'Name'!A1 (der Name ist dann der Teil davor)
  const sheetBefore = (before, i) => {
    const b = before.slice(0, -1);
    if (b === '' && i > 0 && parts[i - 1].startsWith("'")) return parts[i - 1].slice(1, -1).replace(/''/g, "'");
    const m = /([^\s=+\-*/^&,;()<>:!'"{}]+)$/.exec(b);
    return m ? m[1] : '';
  };
  const own = (name) => sheet !== null && name.toLowerCase() === String(sheet).toLowerCase();
  return parts.map((part, i) => (i % 2 ? part : part.replace(CELLREF, (m, dc, col, dr, row, offset, whole) => {
    const prev = whole[offset - 1] || '';
    const next = whole[offset + m.length] || '';
    if (/[A-Za-z0-9_.$]/.test(prev) || /[A-Za-z0-9_(!]/.test(next)) return m;
    let name = null; // Blatt des Bezugs, null = ohne Blattnamen
    if (prev === '!') name = sheetBefore(whole.slice(0, offset), i);
    else if (prev === ':') {
      const start = /!\$?[A-Z]{1,3}\$?\d+:$/.exec(whole.slice(0, offset)); // Ende von X!A1:B5
      if (start) name = sheetBefore(whole.slice(0, start.index + 1), i);
    }
    if (name === null ? !local : !own(name)) return m;
    const role = next === ':' ? 'start' : prev === ':' ? 'end' : 'single';
    const r = fn({ row: Number(row), absRow: dr === '$', col: colToIndex(col), absCol: dc === '$', role });
    if (r.row < 1 || r.col < 1) return '#REF!';
    return `${dc}${indexToCol(r.col)}${dr}${r.row}`;
  }))).join('');
}

// Zeilen eingefügt (Schleife ab r0 um delta länger): Bezüge unterhalb rutschen mit, Bereiche bis r0 werden länger
const MAX_ROW = 1048576; // letzte Zeile eines Blatts: ganze Spalten (A1:A1048576) bleiben ganze Spalten
const insertRows = (r0, delta) => ({ row, col, role }) => ({ col, row: Math.min(MAX_ROW, (role === 'end' ? row >= r0 : row > r0) ? row + delta : row) });
// Kopie i der Schleifenzeile: wie Kopieren in Excel (relative Zeilen + i), dazu die eingefügten Zeilen
const copyRow = (r0, delta, i) => ({ row, absRow, col }) => ({ col, row: Math.min(MAX_ROW, (row > r0 ? row + delta : row) + (absRow ? 0 : i)) });

// Bereichsangabe «A1:B5 D7» (sqref, ref) verschieben
const mapSqref = (sqref, fn) => String(sqref).split(/\s+/).filter(Boolean).map((range) => {
  const [a, b] = range.split(':');
  const pa = splitRef(a);
  if (!pa) return range;
  if (!b) {
    const s = fn({ row: pa.row, absRow: false, col: pa.col, absCol: false, role: 'single' });
    const e = fn({ row: pa.row, absRow: false, col: pa.col, absCol: false, role: 'end' });
    return s.row === e.row ? `${indexToCol(s.col)}${s.row}` : `${indexToCol(s.col)}${s.row}:${indexToCol(e.col)}${e.row}`;
  }
  const pb = splitRef(b);
  if (!pb) return range;
  const s = fn({ row: pa.row, absRow: false, col: pa.col, absCol: false, role: 'start' });
  const e = fn({ row: pb.row, absRow: false, col: pb.col, absCol: false, role: 'end' });
  return `${indexToCol(s.col)}${s.row}:${indexToCol(e.col)}${e.row}`;
}).join(' ');

// Formeln in einem Stück Blatt-XML verschieben (Zelle oder Zeile); Matrixformeln: ref mit
const F_RE = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/g;
function shiftFormulas(xml, fn, newRef = null, opts = {}) {
  if (!xml.includes('<f')) return xml;
  return xml.replace(F_RE, (whole, attrs, body) => {
    let a = attrs;
    const ref = attr(a, 'ref');
    if (ref && attr(a, 't') === 'array') a = setAttr(a, 'ref', newRef && !ref.includes(':') ? newRef : mapSqref(ref, fn));
    if (body === undefined) return `<f${a}/>`;
    return `<f${a}>${esc(mapRefs(unesc(body), fn, opts))}</f>`;
  });
}

// geteilte Formeln (t="shared") in gewöhnliche auflösen: Kopien der Schleifenzeile und verschobene Zeilen könnten
// sonst nicht mehr zur Hauptformel passen
function unshareFormulas(xml) {
  if (!/<f\b[^>]*t="shared"/.test(xml)) return xml;
  const masters = {};
  for (const m of xml.matchAll(CELL_RE)) {
    const f = /<f\b([^>]*?)>([\s\S]+?)<\/f>/.exec(m[2] || '');
    if (f && attr(f[1], 't') === 'shared' && attr(f[1], 'si') !== null) masters[attr(f[1], 'si')] = { text: unesc(f[2]), pos: splitRef(attr(m[1], 'r')) };
  }
  return xml.replace(CELL_RE, (whole, attrs, inner) => {
    if (!inner || !/<f\b[^>]*t="shared"/.test(inner)) return whole;
    const pos = splitRef(attr(attrs, 'r'));
    return whole.replace(F_RE, (fw, fa, body) => {
      if (attr(fa, 't') !== 'shared') return fw;
      const clean = fa.replace(/\s(t|ref|si)="[^"]*"/g, '');
      const master = masters[attr(fa, 'si')];
      if (body) return `<f${clean}>${body}</f>`;
      if (!master || !master.pos || !pos) return '';
      const dr = pos.row - master.pos.row;
      const dc = pos.col - master.pos.col;
      return `<f${clean}>${esc(mapRefs(master.text, ({ row, absRow, col, absCol }) => ({ row: absRow ? row : row + dr, col: absCol ? col : col + dc })))}</f>`;
    });
  });
}

// Zeilen und Zellen ohne r-Attribut (erlaubt, Lage ergibt sich aus der Reihenfolge) mit Adresse versehen
function normalizeRefs(xml) {
  if (!/<row\b(?![^>]*\sr=")[^>]*>|<c\b(?![^>]*\sr=")[^>]*>/.test(xml)) return xml;
  let lastRow = 0;
  return xml.replace(ROW_RE, (whole, attrs, inner) => {
    const r = Number(attr(attrs, 'r')) || lastRow + 1;
    lastRow = r;
    let lastCol = 0;
    const cells = inner ? inner.replace(CELL_RE, (c, cattrs) => {
      const pos = splitRef(attr(cattrs, 'r') || '');
      if (pos) { lastCol = pos.col; return c; }
      lastCol += 1;
      return c.replace(/^<c\b/, `<c r="${indexToCol(lastCol)}${r}"`);
    }) : inner;
    const open = `<row${setAttr(attrs, 'r', String(r))}`;
    return inner === undefined ? `${open}/>` : `${open}>${cells}</row>`;
  });
}

// Ziel einer Beziehung (r:id) des Blatts als Pfad im Paket; null, wo es keins gibt
function relTarget(files, sheet, rid) {
  const relPath = `${sheet.path.slice(0, sheet.path.lastIndexOf('/'))}/_rels/${sheet.path.slice(sheet.path.lastIndexOf('/') + 1)}.rels`;
  if (!rid || !files.has(relPath)) return null;
  const rel = new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*>`).exec(decode(files.get(relPath)));
  const target = rel && attr(rel[0], 'Target');
  if (!target) return null;
  const path = target.startsWith('/') ? target.slice(1) : new URL(target, `http://x/${sheet.path}`).pathname.slice(1);
  return files.has(path) ? path : null;
}

// Zeichnung des Blatts (falls vorhanden): Pfad
function existingDrawingPath(files, sheet) {
  const m = /<drawing\s+r:id="([^"]+)"\s*\/>/.exec(sheet.xml);
  return m ? relTarget(files, sheet, m[1]) : null;
}

// Alles ausser Zellen, was am Blatt an Zeilen hängt: bedingte Formate, Gültigkeiten, Links, Seitenumbrüche,
// Autofilter, vorhandene Bilder/Formen der Vorlage
function shiftSheetExtras(sheet, ctx, r0, delta) {
  const fn = insertRows(r0, delta);
  let xml = sheet.xml;
  xml = xml.replace(/(<(?:conditionalFormatting|dataValidation)\b[^>]*?\ssqref=")([^"]*)(")/g, (_, a, ref, b) => `${a}${mapSqref(ref, fn)}${b}`);
  xml = xml.replace(/(<conditionalFormatting\b[\s\S]*?<\/conditionalFormatting>)/g, (block) => block.replace(/<formula>([\s\S]*?)<\/formula>/g, (_, f) => `<formula>${esc(mapRefs(unesc(f), fn))}</formula>`));
  xml = xml.replace(/(<(?:hyperlink|autoFilter)\b[^>]*?\sref=")([^"]*)(")/g, (_, a, ref, b) => `${a}${mapSqref(ref, fn)}${b}`);
  // Tabellen («Als Tabelle formatieren»): Bereich, Filter und Sortierung wachsen mit den eingefügten Zeilen
  for (const t of xml.matchAll(/<tablePart\s+r:id="([^"]+)"\s*\/>/g)) {
    const tp = relTarget(ctx.files, sheet, t[1]);
    if (!tp) continue;
    const tx = decode(ctx.files.get(tp)).replace(/(<(?:table|autoFilter|sortState|sortCondition)\b[^>]*?\sref=")([^"]*)(")/g, (_, a, ref, b) => `${a}${mapSqref(ref, fn)}${b}`);
    ctx.files.set(tp, utf8(tx));
  }
  xml = xml.replace(/<rowBreaks\b[\s\S]*?<\/rowBreaks>/, (block) => block.replace(/(<brk\b[^>]*?\sid=")(\d+)(")/g, (_, a, id, b) => `${a}${Number(id) >= r0 ? Number(id) + delta : id}${b}`));
  sheet.xml = xml;
  const path = existingDrawingPath(ctx.files, sheet);
  if (path) {
    // Anker zählen Zeilen ab 0
    const dx = decode(ctx.files.get(path)).replace(/(<xdr:(?:from|to)>[\s\S]*?<xdr:row>)(\d+)(<\/xdr:row>)/g, (_, a, n, b) => `${a}${Number(n) + 1 > r0 ? Number(n) + delta : n}${b}`);
    ctx.files.set(path, utf8(dx));
  }
}

function cellText(attrs, inner, sst) {
  if (!inner) return '';
  if (/<f[\s>]/.test(inner)) return null; // Formel: nicht anfassen
  const t = attr(attrs, 't');
  if (t === 's') {
    const v = /<v>([\s\S]*?)<\/v>/.exec(inner);
    return v ? (sst[Number(v[1])] ?? '') : '';
  }
  if (t === 'inlineStr') return [...inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unesc(m[1])).join('');
  const v = /<v>([\s\S]*?)<\/v>/.exec(inner);
  return v ? unesc(v[1]) : '';
}

function cellXml(ref, style, value) {
  const s = style !== null ? ` s="${style}"` : '';
  if (value === null || value === undefined || value === '') return `<c r="${ref}"${s}/>`;
  if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"${s}><v>${value}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(xmlText(String(value)).replace(/\{\{/g, GUARD))}</t></is></c>`;
}
// Zeichen, die XML 1.0 verbietet (Steuerzeichen, U+FFFE/U+FFFF, einzelne Surrogate), machen die Datei unlesbar
const xmlText = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');

function readSharedStrings(xml) {
  if (!xml) return [];
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => [...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((t) => unesc(t[1])).join(''));
}

// Ersetzt Platzhalter in einem Text. lookup(name) → Wert oder undefined (unbekannt)
function fillText(raw, lookup, unknown) {
  const source = raw.replace(/\{\{#[A-Z0-9_]+\}\}/g, ''); // Schleifen-Marken fallen weg
  const tokens = [...source.matchAll(TOKEN)];
  const odd = (s) => s.replace(ODD, (_, n) => { unknown.add(n.trim()); return ''; });
  if (!tokens.length) return ODD.test(source) ? { value: odd(source), changed: true } : { value: source, changed: false };
  const only = tokens.length === 1 && tokens[0][0] === source.trim();
  if (only) {
    const name = tokens[0][1].toUpperCase();
    const v = lookup(name);
    if (v === undefined) unknown.add(name);
    return { value: v === undefined || v === null ? '' : v, changed: true, token: name };
  }
  // Beschriftung mit leerem Wert («Liefertermin: {{LIEFERTERMIN}}» ohne Liefertermin): die Zelle bleibt leer, statt
  // «Liefertermin: » allein zu zeigen (wie im Druck, der solche Zeilen weglässt)
  const empty = (v) => v === '' || v === null;
  if (/:\s*$/.test(source.replace(TOKEN, '').trim()) && tokens.every((t) => empty(lookup(t[1].toUpperCase())))) return { value: '', changed: true };
  const value = odd(source.replace(TOKEN, (_, n) => {
    const name = n.toUpperCase();
    const v = lookup(name);
    if (v === undefined) { unknown.add(name); return ''; }
    return numText(v, name);
  }));
  return { value, changed: true };
}

// ---------- Arbeitsmappe ----------
function sheetPaths(files) {
  const wb = decode(files.get('xl/workbook.xml'));
  const rels = decode(files.get('xl/_rels/workbook.xml.rels'));
  const target = {};
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = attr(m[1], 'Id');
    let t = attr(m[1], 'Target');
    if (!id || !t) continue;
    t = t.startsWith('/') ? t.slice(1) : `xl/${t}`;
    target[id] = t.replace(/\/\.\//g, '/');
  }
  return [...wb.matchAll(/<sheet\b([^>]*)\/?>/g)].map((m, index) => ({ name: unesc(attr(m[1], 'name') || ''), path: target[attr(m[1], 'r:id')], index }));
}

// x:-Präfixe (manche Programme schreiben <x:row>) entfernen
const stripPrefix = (xml) => (xml.includes('<x:') ? xml.replace(/<(\/?)x:/g, '<$1').replace(/xmlns:x="/, 'xmlns="') : xml);

// ---------- Blatt ----------
function parseMerges(xml) {
  return [...xml.matchAll(/<mergeCell\s+ref="([A-Z]+\d+):([A-Z]+\d+)"\s*\/>/g)].map((m) => ({ a: splitRef(m[1]), b: splitRef(m[2]) }));
}

function writeMerges(xml, merges) {
  const body = merges.map((m) => `<mergeCell ref="${indexToCol(m.a.col)}${m.a.row}:${indexToCol(m.b.col)}${m.b.row}"/>`).join('');
  if (/<mergeCells\b[\s\S]*?<\/mergeCells>/.test(xml)) return xml.replace(/<mergeCells\b[\s\S]*?<\/mergeCells>/, merges.length ? `<mergeCells count="${merges.length}">${body}</mergeCells>` : '');
  if (!merges.length) return xml;
  return xml.replace(/(<\/sheetData>(?:\s*<sheetCalcPr[^>]*\/>)?(?:\s*<sheetProtection[^>]*\/>)?(?:\s*<protectedRanges>[\s\S]*?<\/protectedRanges>)?(?:\s*<scenarios>[\s\S]*?<\/scenarios>)?(?:\s*<autoFilter[\s\S]*?(?:\/>|<\/autoFilter>))?(?:\s*<sortState[\s\S]*?(?:\/>|<\/sortState>))?(?:\s*<dataConsolidate[\s\S]*?(?:\/>|<\/dataConsolidate>))?(?:\s*<customSheetViews>[\s\S]*?<\/customSheetViews>)?)/, `$1<mergeCells count="${merges.length}">${body}</mergeCells>`);
}

const shiftCellRefs = (rowXml, delta, newRow = null) => rowXml.replace(/(<c\b[^>]*?\sr=")([A-Z]+)(\d+)(")/g, (_, a, col, row, b) => `${a}${col}${newRow ?? Number(row) + delta}${b}`);

function expandLoop(sheet, marker, items, ctx) {
  const rows = [...sheet.xml.matchAll(ROW_RE)];
  const tpl = rows.find((m) => [...(m[2] || '').matchAll(CELL_RE)].some((c) => (cellText(c[1], c[2], ctx.sst) || '').includes(`{{#${marker}}}`)));
  if (!tpl) return false;
  const r0 = Number(attr(tpl[1], 'r'));
  const list = items.length ? items : [null];
  const delta = list.length - 1;
  const merges = parseMerges(sheet.xml);
  const rowMerges = merges.filter((m) => m.a.row === r0 && m.b.row === r0);
  const generated = list.map((item, i) => {
    const r = r0 + i;
    const lookup = (name) => {
      if (name === `#${marker}`) return '';
      if (item && Object.prototype.hasOwnProperty.call(item, name)) return item[name];
      const v = ctx.lookup(name);
      return v === undefined && !item ? null : v; // leere Schleife: Platzhalter der Zeile bleiben leer
    };
    const cells = (tpl[2] || '').replace(CELL_RE, (whole, attrs, inner) => {
      const ref = attr(attrs, 'r');
      const pos = splitRef(ref);
      const style = attr(attrs, 's');
      const t = cellText(attrs, inner, ctx.sst);
      const newRef = `${indexToCol(pos.col)}${r}`;
      if (t === null) return shiftCellRefs(shiftFormulas(whole, copyRow(r0, delta, i), newRef, { sheet: sheet.name }), 0, r); // Formel wie in Excel kopiert
      if (!t.includes('{{')) return shiftCellRefs(whole, 0, r);
      if (/\{\{(IMG|LOGO)\}\}/.test(t)) {
        const key = /\{\{(IMG|LOGO)\}\}/.exec(t)[1];
        const img = key === 'IMG' ? (item ? item.IMG : null) : ctx.images.LOGO;
        if (img) ctx.pendingImages.push({ sheet, col: pos.col, row: r, img, fresh: true });
        return cellXml(newRef, style, null);
      }
      const filled = fillText(t, lookup, ctx.unknown);
      return cellXml(newRef, style, filled.value);
    });
    return `<row${setAttr(tpl[1], 'r', String(r))}>${cells}</row>`;
  }).join('');
  // Zeilen darunter verschieben; Formeln überall wie beim Einfügen von Zeilen in Excel (SUM(F5:F5) → F5:F16)
  const insert = insertRows(r0, delta);
  let xml = sheet.xml.replace(ROW_RE, (whole, attrs) => {
    const r = Number(attr(attrs, 'r'));
    if (whole === tpl[0]) return '\u0000LOOP\u0000';
    if (!delta) return whole;
    const row = shiftFormulas(whole, insert, null, { sheet: sheet.name });
    if (r > r0) return shiftCellRefs(row.replace(/^<row\b([^>]*?)(\/?>)/, (_, a, end) => `<row${setAttr(a, 'r', String(r + delta))}${end}`), delta);
    return row;
  });
  xml = xml.replace('\u0000LOOP\u0000', () => generated); // als Funktion: «$&», «$'» … im Benutzertext bleiben Text
  // verbundene Zellen: Zeilen-Merges kopieren, darunter verschieben, überspannende verlängern
  const out = [];
  for (const m of merges) {
    if (rowMerges.includes(m)) {
      list.forEach((_, i) => out.push({ a: { col: m.a.col, row: r0 + i }, b: { col: m.b.col, row: r0 + i } }));
    } else if (m.a.row > r0) {
      out.push({ a: { col: m.a.col, row: m.a.row + delta }, b: { col: m.b.col, row: m.b.row + delta } });
    } else if (m.b.row >= r0) {
      out.push({ a: m.a, b: { col: m.b.col, row: m.b.row + delta } });
    } else {
      out.push(m);
    }
  }
  xml = writeMerges(xml, out);
  sheet.xml = xml;
  if (delta) shiftSheetExtras(sheet, ctx, r0, delta);
  // erzeugte Zeilen merken (der alte Zusammenzug darf eine Pos. 12 in Spalte A nicht für Ø 12 halten)
  for (const g of ctx.generated) if (g.sheet === sheet && g.from > r0) { g.from += delta; g.to += delta; }
  ctx.generated.push({ sheet, from: r0, to: r0 + delta });
  // schon vorgemerkte Bilder weiter unten (andere Schleife im selben Blatt) mitverschieben
  for (const p of ctx.pendingImages) if (p.sheet === sheet && p.row > r0 && !p.fresh) p.row += delta;
  for (const p of ctx.pendingImages) delete p.fresh;
  ctx.shifts.push({ sheet, r0, delta });
  return true;
}

function fillHeaderCells(sheet, ctx) {
  sheet.xml = sheet.xml.replace(CELL_RE, (whole, attrs, inner) => {
    const t = cellText(attrs, inner, ctx.sst);
    if (t === null || !t.includes('{{')) return whole;
    const ref = attr(attrs, 'r');
    const style = attr(attrs, 's');
    const m = /\{\{(IMG|LOGO)\}\}/.exec(t);
    if (m) {
      const pos = splitRef(ref);
      const img = m[1] === 'LOGO' ? ctx.images.LOGO : null;
      if (img) ctx.pendingImages.push({ sheet, col: pos.col, row: pos.row, img });
      return cellXml(ref, style, null);
    }
    return cellXml(ref, style, fillText(t, ctx.lookup, ctx.unknown).value);
  });
}

// Alte BenderPro-Vorlagen ohne {{FIX_…}}: Ø in Spalte A bzw. G (nur echte Zahlen – ein Datum wie 30.11. zählt
// nicht mehr als Ø 30), daneben Länge und Gewicht
function fillLegacySummary(sheet, ctx) {
  const { fix, bearb } = ctx.legacy;
  const generated = ctx.generated.filter((g) => g.sheet === sheet);
  sheet.xml = sheet.xml.replace(ROW_RE, (whole, attrs, inner) => {
    if (!inner) return whole;
    const rowNo = Number(attr(attrs, 'r'));
    if (generated.some((g) => rowNo >= g.from && rowNo <= g.to)) return whole;
    const cells = {};
    for (const m of inner.matchAll(CELL_RE)) {
      const pos = splitRef(attr(m[1], 'r'));
      if (pos) cells[pos.col] = { whole: m[0], attrs: m[1], inner: m[2] };
    }
    const numberIn = (col) => {
      const c = cells[col];
      if (!c || !c.inner || (attr(c.attrs, 't') && attr(c.attrs, 't') !== 'n')) return null;
      const v = /<v>([\s\S]*?)<\/v>/.exec(c.inner);
      const n = v ? Number(v[1]) : NaN;
      return Number.isFinite(n) && n > 0 && n <= 100 ? Math.round(n) : null;
    };
    let out = whole;
    const put = (col, value) => {
      const c = cells[col];
      if (!c) return;
      out = out.replace(c.whole, () => cellXml(attr(c.attrs, 'r'), attr(c.attrs, 's'), value));
    };
    const a = numberIn(1);
    if (a !== null) { ctx.legacyFound.fix.add(a); const v = fix.get(a); put(2, v ? v.m : null); put(3, v ? v.kg : null); }
    const g = numberIn(7);
    if (g !== null) { ctx.legacyFound.bearb.add(g); const v = bearb.get(g); put(8, v ? v.m : null); put(9, v ? v.kg : null); }
    return out;
  });
}

// ---------- Bilder ----------
const colPx = (width) => Math.floor(((256 * width + Math.floor(128 / 7)) / 256) * 7);

function sheetMetrics(xml) {
  const fmt = /<sheetFormatPr\b([^>]*)\/?>/.exec(xml);
  const defW = fmt && attr(fmt[1], 'defaultColWidth') ? Number(attr(fmt[1], 'defaultColWidth')) : 8.43;
  const defH = fmt && attr(fmt[1], 'defaultRowHeight') ? Number(attr(fmt[1], 'defaultRowHeight')) : 15;
  const cols = [...xml.matchAll(/<col\b([^>]*)\/?>/g)].map((m) => ({ min: Number(attr(m[1], 'min')), max: Number(attr(m[1], 'max')), width: Number(attr(m[1], 'width')), hidden: attr(m[1], 'hidden') === '1' }));
  const heights = {};
  for (const m of xml.matchAll(/<row\b([^>]*?)(?:\/>|>)/g)) {
    const ht = attr(m[1], 'ht');
    if (ht) heights[Number(attr(m[1], 'r'))] = Number(ht);
  }
  return {
    colWidth(c) {
      const col = cols.find((x) => c >= x.min && c <= x.max);
      if (col && col.hidden) return 0;
      return colPx(col && col.width ? col.width : defW);
    },
    rowHeight(r) { return Math.round(((heights[r] ?? defH) * 96) / 72); },
  };
}

function mergeAt(xml, col, row) {
  return parseMerges(xml).find((m) => m.a.col === col && m.a.row === row) || { a: { col, row }, b: { col, row } };
}

function ensureRels(files, path) {
  const dir = path.slice(0, path.lastIndexOf('/'));
  const relPath = `${dir}/_rels/${path.slice(path.lastIndexOf('/') + 1)}.rels`;
  if (!files.has(relPath)) files.set(relPath, utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>'));
  return relPath;
}

function addRel(files, relPath, type, target) {
  let xml = decode(files.get(relPath));
  const used = new Set([...xml.matchAll(/Id="([^"]+)"/g)].map((m) => m[1]));
  let n = 1;
  while (used.has(`rIdEl${n}`)) n++;
  const id = `rIdEl${n}`;
  xml = xml.replace('</Relationships>', `<Relationship Id="${id}" Type="${type}" Target="${target}"/></Relationships>`);
  files.set(relPath, utf8(xml));
  return id;
}

const REL = {
  drawing: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing',
  image: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
};

function ensureContentTypes(files, overrides) {
  let ct = decode(files.get('[Content_Types].xml'));
  const add = (ext, type) => {
    if (!new RegExp(`Extension="${ext}"`, 'i').test(ct)) ct = ct.replace('</Types>', `<Default Extension="${ext}" ContentType="${type}"/></Types>`);
  };
  add('png', 'image/png');
  add('svg', 'image/svg+xml');
  for (const part of overrides) {
    if (!ct.includes(`PartName="/${part}"`)) ct = ct.replace('</Types>', `<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
  }
  files.set('[Content_Types].xml', utf8(ct));
}

// Zeichnung des Blatts holen oder anlegen: { path, xml }
function sheetDrawing(files, sheet, overrides) {
  const rels = ensureRels(files, sheet.path);
  const m = /<drawing\s+r:id="([^"]+)"\s*\/>/.exec(sheet.xml);
  if (m) {
    const relXml = decode(files.get(rels));
    const rel = new RegExp(`<Relationship\\b[^>]*Id="${m[1]}"[^>]*>`).exec(relXml);
    const target = rel && attr(rel[0], 'Target');
    if (target) {
      const path = target.startsWith('/') ? target.slice(1) : new URL(target, `http://x/${sheet.path}`).pathname.slice(1);
      if (files.has(path)) return { path, xml: decode(files.get(path)) };
    }
  }
  let n = 1;
  while (files.has(`xl/drawings/drawing${n}.xml`)) n++;
  const path = `xl/drawings/drawing${n}.xml`;
  const id = addRel(files, rels, REL.drawing, `../drawings/drawing${n}.xml`);
  overrides.push(path);
  if (!/<worksheet\b[^>]*xmlns:r=/.test(sheet.xml)) sheet.xml = sheet.xml.replace(/<worksheet\b/, '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
  // <drawing> steht vor diesen Elementen; extLst nur das oberste am Schluss (nicht das in einem bedingten Format)
  const before = /<(legacyDrawing|legacyDrawingHF|drawingHF|picture|oleObjects|controls|webPublishItems|tableParts)\b/.exec(sheet.xml)
    || /<extLst>(?:(?!<extLst>)[\s\S])*<\/extLst>\s*<\/worksheet>\s*$/.exec(sheet.xml);
  const tag = `<drawing r:id="${id}"/>`;
  sheet.xml = before ? sheet.xml.slice(0, before.index) + tag + sheet.xml.slice(before.index) : sheet.xml.replace('</worksheet>', `${tag}</worksheet>`);
  return { path, xml: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"></xdr:wsDr>' };
}

async function placeImages(files, ctx, rasterize) {
  const bySheet = new Map();
  for (const p of ctx.pendingImages) {
    if (!bySheet.has(p.sheet)) bySheet.set(p.sheet, []);
    bySheet.get(p.sheet).push(p);
  }
  const overrides = [];
  let media = 1;
  const nextMedia = (ext) => {
    while (files.has(`xl/media/eisenlister${media}.${ext}`) || files.has(`xl/media/eisenlister${media}.png`)) media++;
    return `eisenlister${media++}`;
  };
  for (const [sheet, list] of bySheet) {
    const metrics = sheetMetrics(sheet.xml);
    const drawing = sheetDrawing(files, sheet, overrides);
    const drawingRels = ensureRels(files, drawing.path);
    let nextId = Math.max(1, ...[...drawing.xml.matchAll(/<xdr:cNvPr\s+id="(\d+)"/g)].map((m) => Number(m[1]))) + 1;
    const anchors = [];
    for (const p of list) {
      const span = mergeAt(sheet.xml, p.col, p.row);
      const widths = [];
      for (let c = span.a.col; c <= span.b.col; c++) widths.push(metrics.colWidth(c));
      const heights = [];
      for (let r = span.a.row; r <= span.b.row; r++) heights.push(metrics.rowHeight(r));
      const boxW = widths.reduce((a, b) => a + b, 0);
      const boxH = heights.reduce((a, b) => a + b, 0);
      const pad = p.img.pad ?? 4;
      let picture = null;
      try {
        picture = await rasterize(p.img, Math.max(8, boxW - 2 * pad), Math.max(8, boxH - 2 * pad));
      } catch {
        picture = null;
      }
      if (!picture || !picture.png) {
        // ein kaputtes Logo soll nicht den ganzen Export verhindern
        ctx.notes.push(p.img.name === 'Logo' ? 'Das Logo liess sich nicht als Bild einsetzen – die Excel-Datei ist ohne Logo.' : `Das Formbild «${p.img.name || 'Form'}» fehlt (Bild liess sich nicht erzeugen).`);
        continue;
      }
      const name = nextMedia('png');
      files.set(`xl/media/${name}.png`, picture.png);
      const pngRel = addRel(files, drawingRels, REL.image, `../media/${name}.png`);
      let svgRel = null;
      if (picture.svg) {
        files.set(`xl/media/${name}.svg`, utf8(picture.svg));
        svgRel = addRel(files, drawingRels, REL.image, `../media/${name}.svg`);
      }
      // mittig in die Zelle; Versatz über mehrere Spalten/Zeilen verteilen
      let x = Math.max(0, Math.round((boxW - picture.w) / 2));
      let col = span.a.col;
      for (let i = 0; i < widths.length - 1 && x >= widths[i]; i++) { x -= widths[i]; col++; }
      let y = Math.max(0, Math.round((boxH - picture.h) / 2));
      let row = span.a.row;
      for (let i = 0; i < heights.length - 1 && y >= heights[i]; i++) { y -= heights[i]; row++; }
      const cx = Math.round(picture.w * EMU);
      const cy = Math.round(picture.h * EMU);
      const id = nextId++;
      const ext = svgRel ? `<a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="${svgRel}"/></a:ext></a:extLst>` : '';
      anchors.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>${col - 1}</xdr:col><xdr:colOff>${x * EMU}</xdr:colOff><xdr:row>${row - 1}</xdr:row><xdr:rowOff>${y * EMU}</xdr:rowOff></xdr:from><xdr:ext cx="${cx}" cy="${cy}"/>`
        + `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="${esc(p.img.name || `Bild ${id}`)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>`
        + `<xdr:blipFill><a:blip r:embed="${pngRel}">${ext}</a:blip><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>`
        + `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`);
    }
    let xml = drawing.xml;
    if (!/xmlns:r=/.test(xml.slice(0, 600))) xml = xml.replace(/<xdr:wsDr\b/, '<xdr:wsDr xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
    if (!/xmlns:a=/.test(xml.slice(0, 600))) xml = xml.replace(/<xdr:wsDr\b/, '<xdr:wsDr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"');
    xml = xml.replace('</xdr:wsDr>', `${anchors.join('')}</xdr:wsDr>`);
    files.set(drawing.path, utf8(xml));
  }
  if (bySheet.size) ensureContentTypes(files, overrides);
}

// ---------- Hauptfunktion ----------
// data: { header: { NAME: Wert }, loops: { ROW: [ {NAME: Wert, IMG: {...}} ], DK: [...] }, images: { LOGO },
//         legacy: { fix: Map Ø→{m,kg}, bearb } | false (Mattenliste: kein Ø-Zusammenzug suchen) }
// rasterize(img, maxW, maxH) → { png: Uint8Array, svg?: string, w, h }
export async function fillTemplate(input, data, { rasterize } = {}) {
  const files = new Map(input);
  if (!files.has('xl/workbook.xml')) throw new Error('Die Vorlage ist keine Excel-Arbeitsmappe (.xlsx).');
  const sst = readSharedStrings(files.has('xl/sharedStrings.xml') ? decode(files.get('xl/sharedStrings.xml')) : '');
  const itemTokens = new Set();
  for (const list of Object.values(data.loops || {})) for (const item of list) Object.keys(item).forEach((k) => itemTokens.add(k));
  const ctx = {
    sst,
    files,
    unknown: new Set(),
    notes: [],
    pendingImages: [],
    shifts: [],
    generated: [],
    legacyFound: { fix: new Set(), bearb: new Set() },
    images: data.images || {},
    itemTokens,
    legacy: data.legacy || { fix: new Map(), bearb: new Map() },
    legacyOff: data.legacy === false,
    lookup: (name) => (Object.prototype.hasOwnProperty.call(data.header || {}, name) ? data.header[name] : undefined),
  };
  const sheets = sheetPaths(files).filter((s) => s.path && files.has(s.path)).map((s) => ({ ...s, xml: unshareFormulas(normalizeRefs(stripPrefix(decode(files.get(s.path))))) }));
  const allText = sheets.map((s) => s.xml).join('') + sst.join('');
  const hasRow = allText.includes('{{#ROW}}');
  const usesExplicitSummary = /\{\{(FIX|BEARB)_(M|KG)_\d+\}\}/.test(allText);
  let legacySheets = 0;
  for (const sheet of sheets) {
    for (const marker of Object.keys(data.loops || {})) expandLoop(sheet, marker, data.loops[marker], ctx);
    fillHeaderCells(sheet, ctx);
    if (!ctx.legacyOff && !usesExplicitSummary && /zusammenfassung/i.test(sheet.name)) { fillLegacySummary(sheet, ctx); legacySheets++; }
  }
  // Bezüge anderer Blätter auf ein Blatt mit Schleife (=Liste!H20) wandern mit, wie beim Einfügen von Zeilen in Excel
  for (const shift of ctx.shifts) {
    if (!shift.delta) continue;
    for (const other of sheets) if (other !== shift.sheet) other.xml = shiftFormulas(other.xml, insertRows(shift.r0, shift.delta), null, { sheet: shift.sheet.name, local: false });
  }
  // verwendete Ø ohne Zeile im Zusammenzug der Vorlage: Länge und Gewicht stünden sonst nirgends
  const missingDs = [];
  const legacy = ctx.legacy;
  for (const [kind, key] of [['fix', 'FIX'], ['bearb', 'BEARB']]) {
    for (const ds of legacy[kind].keys()) {
      const found = usesExplicitSummary
        ? new RegExp(`\\{\\{${key}_(M|KG)_${ds}\\}\\}`).test(allText)
        : !legacySheets || ctx.legacyFound[kind].has(ds); // ohne Zusammenzug in der Vorlage: nichts zu vermissen
      if (!found && (usesExplicitSummary || legacySheets)) missingDs.push({ ds, kind });
    }
  }
  // Druckbereiche der Blätter mit Schleifen verlängern; Formeln beim Öffnen neu rechnen
  let wb = stripPrefix(decode(files.get('xl/workbook.xml')));
  for (const shift of ctx.shifts) {
    if (!shift.delta) continue;
    wb = wb.replace(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g, (whole, attrs, body) => {
      const quoted = `'${shift.sheet.name.replace(/'/g, "''")}'!`; // genau dieses Blatt: «'Alt Positionen'!» ist nicht «Positionen»
      if (attr(attrs, 'localSheetId') !== String(shift.sheet.index) && !unesc(body).includes(quoted) && !new RegExp(`(^|[,(])${shift.sheet.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}!`).test(unesc(body))) return whole;
      // nur die Bezüge hinter «!» (ein Blatt «EG12» bleibt EG12); auch reine Zeilenbereiche wie Wiederholungszeilen $5:$5
      const fn = insertRows(shift.r0, shift.delta);
      const moved = unesc(body).replace(/!([^,!]+)/g, (_, refs) => `!${refs
        .replace(/^(\$?)(\d+):(\$?)(\d+)$/, (m, a, r1, b, r2) => `${a}${fn({ row: Number(r1), role: 'start' }).row}:${b}${fn({ row: Number(r2), role: 'end' }).row}`)
        .replace(/^(\$?[A-Z]{1,3}\$?)(\d+)(?::(\$?[A-Z]{1,3}\$?)(\d+))?$/, (m, c1, r1, c2, r2) => (c2
          ? `${c1}${fn({ row: Number(r1), role: 'start' }).row}:${c2}${fn({ row: Number(r2), role: 'end' }).row}`
          : `${c1}${fn({ row: Number(r1), role: 'single' }).row}`))}`);
      return `<definedName${attrs}>${esc(moved)}</definedName>`;
    });
  }
  // calcPr steht im Schema nach sheets/definedNames und vor oleSize, customWorkbookViews … extLst
  if (/<calcPr\b/.test(wb)) {
    wb = wb.replace(/<calcPr\b([^>]*?)\/>/, (_, a) => `<calcPr${setAttr(a, 'fullCalcOnLoad', '1')}/>`);
  } else {
    const after = /<\/definedNames>/.test(wb) ? '</definedNames>' : /<\/externalReferences>/.test(wb) ? '</externalReferences>' : /<\/functionGroups>/.test(wb) ? '</functionGroups>' : '</sheets>';
    wb = wb.replace(after, `${after}<calcPr fullCalcOnLoad="1"/>`);
  }
  files.set('xl/workbook.xml', utf8(wb));
  // Bilder
  if (ctx.pendingImages.length && rasterize) await placeImages(files, ctx, rasterize);
  // Blätter zurückschreiben, Ausdehnung neu
  for (const sheet of sheets) {
    let maxRow = 1;
    let maxCol = 1;
    for (const m of sheet.xml.matchAll(/<c\b[^>]*?\sr="([A-Z]+)(\d+)"/g)) {
      maxCol = Math.max(maxCol, colToIndex(m[1]));
      maxRow = Math.max(maxRow, Number(m[2]));
    }
    sheet.xml = sheet.xml.replace(/<dimension\s+ref="[^"]*"\s*\/>/, `<dimension ref="A1:${indexToCol(maxCol)}${maxRow}"/>`);
    files.set(sheet.path, utf8(sheet.xml.replace(//g, '{{')));
  }
  // calcChain verweist auf alte Zellen: entfernen (sonst meldet Excel eine Reparatur)
  if (files.has('xl/calcChain.xml')) {
    files.delete('xl/calcChain.xml');
    files.set('xl/_rels/workbook.xml.rels', utf8(decode(files.get('xl/_rels/workbook.xml.rels')).replace(/<Relationship\b[^>]*calcChain[^>]*\/>/g, '')));
    files.set('[Content_Types].xml', utf8(decode(files.get('[Content_Types].xml')).replace(/<Override\b[^>]*calcChain[^>]*\/>/g, '')));
  }
  return { files, unknown: [...ctx.unknown].sort(), hasRow, notes: ctx.notes, missingDs };
}

// Wofür taugt eine Vorlage? { stab: Zeile mit {{#ROW}}, matten: Zeile mit {{#MATTE}} }
export function templateKinds(files) {
  if (!files.has('xl/workbook.xml')) return { stab: false, matten: false };
  const sst = readSharedStrings(files.has('xl/sharedStrings.xml') ? decode(files.get('xl/sharedStrings.xml')) : '');
  const all = sheetPaths(files).filter((s) => s.path && files.has(s.path)).map((s) => decode(files.get(s.path))).join('') + sst.join('');
  return { stab: all.includes('{{#ROW}}'), matten: all.includes('{{#MATTE}}') };
}

// Prüft eine Vorlage, bevor sie ins Profil kommt oder gefüllt wird: null = in Ordnung, sonst eine Meldung.
// kind = 'stab' | 'matten' | null (beim Hochladen: eines von beiden genügt)
export function templateProblem(files, kind = null) {
  if (!files.has('xl/workbook.xml')) return 'Die Datei ist keine Excel-Arbeitsmappe (.xlsx).';
  const k = templateKinds(files);
  if (kind === 'matten' && !k.matten) return 'In der Vorlage fehlt die Zeile mit {{#MATTE}} – sie wird pro Matte wiederholt.';
  if (kind !== 'matten' && kind !== null && !k.stab) return 'In der Vorlage fehlt die Zeile mit {{#ROW}} – sie wird pro Position wiederholt.';
  if (kind === null && !k.stab && !k.matten) return 'In der Vorlage fehlt die Zeile mit {{#ROW}} (pro Position) bzw. {{#MATTE}} (pro Matte).';
  return null;
}
