// Tests zur Prüfrunde vom 05.12.2026: Fälle, die vorher falsch liefen (Excel-Vorlagen und Sonderzeichen, Rundung der
// Totale, quer eingetragene ganze Matten, Biegungen, Revisionen, Bügel-Regel RL 7.4, Druck, Bezüge in eigenen Vorlagen)
import { readZip, utf8, text } from './zip.js';
import { fillTemplate, mapRefs } from './xlsx-template.js';
import { buildXlsx, mattenTemplateData, DEFAULT_TEMPLATE_URL, DEFAULT_MAT_TEMPLATE_URL } from './xlsx-export.js';
import { createModel, createPosition, sanitizeListe } from './model.js';
import { createMatte, sanitizeMatte, sanitizeBiegung, matteFigures, summarizeMatten, istGanz, mMass, checkMatte } from './matten.js';
import { positionFigures, checkPosition } from './rebar-core.js';
import { sshvFigure } from './figure.js';
import { revisionState, createRevision } from './revision.js';
import { listToCsv } from './csv.js';
import { renderPrint, planCover } from './print.js';

const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
async function load(url) {
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    return new Uint8Array(readFileSync(new URL(`../${url}`, import.meta.url)));
  }
  return new Uint8Array(await (await fetch(url)).arrayBuffer());
}
const stubRaster = async (img, maxW, maxH) => ({ png: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), svg: img.svg || null, w: Math.min(maxW, 120), h: Math.min(maxH, 40) });

// XML wohlgeformt (ohne Parser): Tags paarweise geschlossen, kein loses «<» oder «&», keine verbotenen Zeichen
const BAD_CHAR = new RegExp('[' + String.fromCharCode(0) + '-' + String.fromCharCode(8) + String.fromCharCode(11, 12) + String.fromCharCode(14) + '-' + String.fromCharCode(31) + String.fromCharCode(0xfffe, 0xffff) + ']');
function xmlProblem(xml) {
  if (BAD_CHAR.test(xml)) return 'verbotenes Zeichen';
  if (/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(xml)) return 'einzelnes Surrogat';
  const body = xml.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(body)) return 'loses &';
  const stack = [];
  const tagRe = /<(\/?)([A-Za-z_][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let last = 0;
  for (const m of body.matchAll(tagRe)) {
    if (body.slice(last, m.index).includes('<')) return `loses < vor ${m[0].slice(0, 40)}`;
    last = m.index + m[0].length;
    if (m[1]) {
      const open = stack.pop();
      if (open !== m[2]) return `</${m[2]}> schliesst <${open}>`;
    } else if (!m[4]) stack.push(m[2]);
  }
  if (body.slice(last).includes('<')) return 'loses < am Ende';
  return stack.length ? `<${stack[stack.length - 1]}> nicht geschlossen` : null;
}
const zipProblems = (files) => [...files.keys()].filter((n) => /\.(xml|rels)$/.test(n)).map((n) => [n, xmlProblem(text(files.get(n)))]).filter(([, p]) => p);

function book(sheets) {
  const files = new Map();
  files.set('[Content_Types].xml', utf8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>'));
  files.set('xl/workbook.xml', utf8(`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`));
  files.set('xl/_rels/workbook.xml.rels', utf8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`));
  sheets.forEach((s, i) => files.set(`xl/worksheets/sheet${i + 1}.xml`, utf8(s.xml)));
  return files;
}
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const cellTexts = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unesc(m[1]));
const formulaOf = (xml, ref) => { const m = new RegExp(`<c r="${ref}"[^>]*>\\s*<f>([\\s\\S]*?)</f>`).exec(xml); return m ? unesc(m[1]) : null; };

function matModel(extra = []) {
  const m = createModel();
  const l = m.projekt.listen[0];
  Object.assign(l, { art: 'matten', sorte: 'B500B', listeNr: 'M-1', positionen: [] });
  l.matten = [
    sanitizeMatte(createMatte({ pos: 1, stk: 4 }), 0),
    sanitizeMatte({ pos: 2, stk: 3, art: 'liste', L: 4800, B: 2350, laengs: { ds: 8, e: 150 }, quer: { ds: 6.5, e: 200 } }, 1),
    ...extra.map((x, i) => sanitizeMatte(x, i + 2)),
  ];
  return m;
}

export async function testGroups() {
  const groups = [];

  // ---------- Excel ----------
  {
    const checks = [];
    const barTpl = await load(DEFAULT_TEMPLATE_URL);
    const matTpl = await load(DEFAULT_MAT_TEMPLATE_URL);
    const pb = zipProblems(await readZip(barTpl));
    const pm = zipProblems(await readZip(matTpl));
    checks.push({ ok: !pb.length && !pm.length, text: `Standardvorlagen: alle XML-Teile wohlgeformt${pb.length || pm.length ? ` – ${JSON.stringify([...pb, ...pm])}` : ''}` });

    // Sonderzeichen in den Daten: $-Muster, Steuerzeichen, U+FFFF, einzelnes Surrogat, Spitzklammern und &
    const odd = `Preis $& und $' $1 <b>&amp; ${String.fromCharCode(1)}x${String.fromCharCode(0xffff)}y${String.fromCharCode(0xd800)}z`;
    const m = matModel([{ pos: 3, stk: 1, art: 'lager', katalog: 'K188', L: 2000, B: 5000, bemerkung: odd }]);
    m.projekt.objekt = 'Objekt $& «A»';
    const { bytes } = await buildXlsx(m, {}, matTpl, stubRaster);
    const out = await readZip(bytes);
    const po = zipProblems(out);
    checks.push({ ok: !po.length, text: `gefüllte Mattenvorlage mit Sonderzeichen wohlgeformt${po.length ? ` – ${JSON.stringify(po)}` : ''}` });
    const all = [...out.keys()].filter((n) => n.startsWith('xl/worksheets/sheet')).map((n) => cellTexts(text(out.get(n)))).flat();
    checks.push({ ok: all.includes('Preis $& und $\' $1 <b>&amp; xyz') && all.some((t) => t.includes('Objekt $& «A»')), text: '$&, $\' und $1 bleiben Text; verbotene Zeichen fallen weg, < und & bleiben' });

    // Bezüge auf Blätter: '…'-Namen sind Text, Bezüge mit dem eigenen Blattnamen wandern mit
    const g = ({ row, col }) => ({ row: row + 10, col });
    checks.push({ ok: mapRefs("SUM(B6:B9)+'Blatt A1'!C2+\"A1\"", g) === "SUM(B16:B19)+'Blatt A1'!C2+\"A1\"", text: 'mapRefs: Blattname \'Blatt A1\' und "A1" bleiben' });
    checks.push({ ok: mapRefs("Liste!C7+Liste!C7:C9+Andere!E9:E12+B2", g, { sheet: 'Liste' }) === 'Liste!C17+Liste!C17:C19+Andere!E9:E12+B12', text: 'mapRefs: Liste!C7 auf dem Blatt «Liste» wandert mit, Andere!E9 nicht' });
    checks.push({ ok: mapRefs("'It''s'!A1+A1", g, { sheet: "It's", local: false }) === "'It''s'!A11+A1", text: 'mapRefs: Bezug von einem anderen Blatt auf \'It\'\'s\' wandert mit, eigene nicht' });
    const two = book([
      { name: 'Deckblatt', xml: '<worksheet><sheetData><row r="1"><c r="A1"><f>Liste!B3+\'Liste\'!B2</f></c><c r="B1"><f>SUM(Liste!B2:B2)</f></c></row></sheetData></worksheet>' },
      { name: 'Liste', xml: '<worksheet><sheetData><row r="2"><c r="A2" t="inlineStr"><is><t>{{#ROW}}{{POS}}</t></is></c><c r="B2" t="inlineStr"><is><t>{{STK}}</t></is></c></row><row r="3"><c r="B3"><f>SUM(B2:B2)</f></c></row></sheetData></worksheet>' },
    ]);
    const res = await fillTemplate(two, { header: {}, loops: { ROW: [{ POS: 1, STK: 3 }, { POS: 2, STK: 4 }, { POS: 3, STK: 5 }] } });
    const rz = res.files instanceof Map ? res.files : await readZip(res.bytes || res);
    const d1 = text(rz.get('xl/worksheets/sheet1.xml'));
    const d2 = text(rz.get('xl/worksheets/sheet2.xml'));
    checks.push({ ok: formulaOf(d1, 'A1') === "Liste!B5+'Liste'!B2" && formulaOf(d1, 'B1') === 'SUM(Liste!B2:B4)' && formulaOf(d2, 'B5') === 'SUM(B2:B4)', text: `Deckblatt-Formeln auf das Schleifenblatt wandern mit (${formulaOf(d1, 'A1')}; ${formulaOf(d1, 'B1')})` });
    groups.push({ title: 'Prüfrunde: Excel', checks });
  }

  // ---------- Matten ----------
  {
    const checks = [];
    // quer eingetragene ganze Matte: kein Zuschnitt
    const q = sanitizeMatte({ pos: 1, stk: 2, art: 'lager', katalog: 'K188', L: 2000, B: 5000 }, 0);
    checks.push({ ok: istGanz(q) && !matteFigures(q).cut && summarizeMatten({ matten: [q] }).lager[0].ganz === 2, text: 'ganze Matte quer eingetragen (2.00 × 5.00 m): kein Zuschnitt' });
    checks.push({ ok: !checkMatte(q).some((x) => /Zuschnitt/.test(x.text)), text: 'ganze Matte quer: kein Zuschnitt-Hinweis' });
    checks.push({ ok: mMass(1255) === '1.255' && mMass(1250) === '1.25' && mMass(5000) === '5.00', text: 'Masse in m: 1.255, 1.25, 5.00' });
    // Rundung: Totale = Summe der gerundeten Zeilen
    const fr = (pos) => sanitizeMatte({ pos, stk: 1, art: 'lager', katalog: 'frei', typ: 'X', formatL: 5000, formatB: 2000, L: 5000, B: 2000, kgFormat: 10.005 }, pos - 1);
    const s = summarizeMatten({ matten: [fr(1), fr(2), fr(3)] });
    checks.push({ ok: s.totalKg === 30.03 && s.lager[0].kg === 30.03, text: `Total aus gerundeten Zeilen: 3 × 10.01 = ${s.totalKg} kg (nicht 30.02)` });
    const csv = listToCsv({ projekt: { ...createModel().projekt, listen: [sanitizeListe({ art: 'matten', matten: [fr(1)] })] } });
    checks.push({ ok: csv.includes(';10.01;'), text: 'CSV rundet wie der Druck (10.005 → 10.01)' });
    const xd = mattenTemplateData(matModel([{ pos: 3, stk: 1, art: 'lager', katalog: 'K188', L: 1255, B: 2000 }]), {});
    const row3 = xd.loops.MATTE.find((r) => r.POS === 3);
    checks.push({ ok: row3.L_M === 1.255 && xd.loops.MATTE.find((r) => r.POS === 1).SORTE === 'B500A' && xd.loops.MATTE.find((r) => r.POS === 2).SORTE === 'B500B', text: 'Excel: Länge auf den mm (1.255), Stahlsorte der K-Matte B500A, Listenmatte nach Liste' });
    // Pos. als Text, Grenzen
    const p7 = sanitizeMatte({ pos: '7', stk: 1, art: 'lager', katalog: 'K188' }, 0);
    const pBad = sanitizeMatte({ pos: -3, stk: 1, art: 'lager', katalog: 'K188' }, 4);
    checks.push({ ok: p7.pos === 7 && pBad.pos === 5, text: 'Pos. «7» als Text gilt; ungültige Pos. → Reihenfolge' });
    const odd = sanitizeListe({ bemerkung: `a${String.fromCharCode(0xfffe)}b${String.fromCharCode(0xffff)}c` });
    checks.push({ ok: odd.bemerkung === 'abc', text: 'Text ohne U+FFFE/U+FFFF (Excel könnte die Datei sonst nicht öffnen)' });
    // Biegung bereinigen
    const b1 = sanitizeBiegung({ stab: 'laengs', schenkel: [{ L: 1000, A: 90 }, { L: 0, A: 90 }, { L: 500, A: 0 }] });
    const b2 = sanitizeBiegung({ stab: 'laengs', schenkel: [{ L: 1000, A: 250 }, { L: 500, A: 0 }] });
    checks.push({ ok: b1 && b1.schenkel.length === 2 && b1.schenkel[0].A === 180 && b2 && b2.schenkel[0].A === 180, text: 'Biegung: Schenkel 0 gibt den Knick weiter (90 + 90 = 180°), Winkel höchstens 180°' });
    const bq = sanitizeMatte({ pos: 1, stk: 1, art: 'lager', katalog: 'K188', L: 5000, B: 2000, biegung: { stab: 'quer', schenkel: [{ L: 1500, A: 90 }, { L: 500, A: 0 }] } }, 0);
    // Summe 500 cm = Länge, aber nicht Breite (von Hand: sanitizeMatte passt die Masse an)
    const bqBad = { ...bq, biegung: { stab: 'quer', schenkel: [{ L: 4000, A: 90 }, { L: 1000, A: 0 }] } };
    const sumErr = (mm) => checkMatte(mm).some((x) => x.level === 'error' && /Summe der Schenkel/.test(x.text));
    checks.push({ ok: !sumErr(bq) && sumErr(bqBad), text: 'gebogene Querstäbe: Summe der Schenkel gegen die Breite (200 cm), nicht die Länge' });
    // Revision: geändertes Format einer Lagermatte zählt
    const l = sanitizeListe({ art: 'matten', matten: [{ pos: 1, stk: 1, art: 'lager', katalog: 'frei', typ: 'X', formatL: 5000, formatB: 2000, L: 2000, B: 1000, kgFormat: 40 }] });
    l.revisionen = [createRevision(l, { index: 'a' })];
    l.matten[0].formatL = 6000;
    checks.push({ ok: revisionState(l).perRev[0].changed.includes(1), text: 'Revision: anderes Format der Lagermatte gilt als Änderung' });
    groups.push({ title: 'Prüfrunde: Matten', checks });
  }

  // ---------- Stäbe: Bügel-Regel und Figur ----------
  {
    const checks = [];
    const P = (schenkel, ds = 8) => createPosition({ pos: 1, stk: 2, ds, form: { vorlage: null, params: null, schenkel } });
    const hooks = P([{ L: 50, A: 180 }, { L: 100, A: 180 }, { L: 50, A: 0 }]);
    checks.push({ ok: !positionFigures(hooks).closed && sshvFigure(hooks).bg === '1', text: 'Stab mit zwei 180°-Haken (20 cm): kein geschlossener Bügel, kein BG S nach RL 7.4' });
    const small = P([{ L: 20, A: 135 }, { L: 40, A: 90 }, { L: 40, A: 90 }, { L: 40, A: 90 }, { L: 40, A: 135 }, { L: 20, A: 0 }]);
    checks.push({ ok: positionFigures(small).closed && sshvFigure(small).bg === 'S', text: 'Bügel 4 × 4 cm mit Haken (20 cm): geschlossen, BG S (RL 7.4)' });
    checks.push({ ok: sshvFigure(P([{ L: 2000, A: 0 }, { L: 3000, A: 0 }])).nr === 'Fix' && sshvFigure(P([{ L: 200, A: 0.2 }, { L: 300, A: 90 }, { L: 400, A: 0 }])).nr === '103', text: 'Schenkel in einer Flucht (0° bzw. 0.2°) zählen als einer: Fix bzw. Winkel 103' });
    groups.push({ title: 'Prüfrunde: Bügel und Figur', checks });
  }

  // ---------- Druck ----------
  {
    const checks = [];
    const m = createModel();
    const l = m.projekt.listen[0];
    l.positionen.push(createPosition({ pos: 1, stk: 2, ds: 12, rolle: 'd1', form: { vorlage: null, params: null, schenkel: [{ L: 400, A: 90 }, { L: 600, A: 0 }] }, bemerkung: 'lange Bemerkung' }));
    const html = renderPrint(m, {});
    const cell = /<td class="pp-bem"><div>([\s\S]*?)<\/div><\/td>/.exec(html);
    checks.push({ ok: Boolean(cell) && /^Biegerolle/.test(cell[1]) && cell[1].includes('lange Bemerkung'), text: 'Druck: Biegerolle vor der Bemerkung (wird nicht abgeschnitten)' });
    // viele, lange Revisionen und ein langer Kopf: weniger Revisionen auf dem Deckblatt statt Überlauf
    m.projekt.verfasser = Array.from({ length: 6 }, (_, i) => `Zeile ${i + 1} des Projektverfassers`).join('\n');
    m.projekt.unternehmer = Array.from({ length: 5 }, (_, i) => `Unternehmer ${i + 1}`).join('\n');
    for (let i = 0; i < 6; i++) {
      l.revisionen.push(createRevision(l, { index: String.fromCharCode(97 + i), text: 'Änderung mit einer recht langen Beschreibung, die über mehrere Zeilen läuft und Platz braucht '.repeat(3) }));
      l.positionen.push(createPosition({ pos: i + 2, stk: 2, ds: 10, form: { vorlage: null, params: null, schenkel: [{ L: 1000, A: 0 }] } }));
    }
    const plan = planCover(m, {});
    checks.push({ ok: plan.revs >= 1 && plan.revs < 6, text: `Deckblatt mit 6 langen Revisionen: nur ${plan.revs} davon darauf` });
    const mm = matModel(Array.from({ length: 16 }, (_, i) => ({ pos: i + 3, stk: 1, art: 'lager', katalog: 'frei', typ: `Typ ${i + 1}`, formatL: 5000, formatB: 2000, L: 5000, B: 2000, kgFormat: 40 })));
    // 22 Zeilen passten mit der alten Schätzung (13 Ø-Zeilen) noch aufs Deckblatt
    mm.projekt.listen[0].bemerkung = Array.from({ length: 22 },(_, i) => `Zeile ${i + 1}`).join('\n');
    const mhtml = renderPrint(mm, {});
    checks.push({ ok: /Bemerkung: siehe Seite/.test(mhtml), text: 'Mattenliste mit 17 Typen: die Bemerkung geht auf eine Folgeseite (Typzeilen eingeplant)' });
    groups.push({ title: 'Prüfrunde: Druck', checks });
  }
  {
    // Restpunkte: Meldungen zählen die Schenkel wie die Eingabe (auch mit einem leeren Schenkel davor)
    const checks = [];
    const p = createPosition({ stk: 2, ds: 12, form: { vorlage: null, params: null, schenkel: [{ L: 0, A: 0 }, { L: 600, A: 90 }, { L: 50, A: 0 }] } });
    const issues = checkPosition(p);
    const short = issues.find((m) => m.text.includes('kürzer als der Mindestschenkel'));
    const missing = issues.find((m) => m.text.includes('Länge fehlt'));
    checks.push({ ok: Boolean(short) && short.text.startsWith('Schenkel 3 ') && short.leg === 1 && Boolean(missing) && missing.text.startsWith('Schenkel 1:') && missing.leg === null, text: `leerer Schenkel 1: kurzer Endschenkel heisst «Schenkel 3» wie in der Tabelle, markiert in der Skizze Schenkel 2; «Länge fehlt» ohne Skizzenbezug` });
    groups.push({ title: 'Restpunkte', checks });
  }
  return groups;
}
