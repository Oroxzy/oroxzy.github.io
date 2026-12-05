// Tests Excel aus Vorlage: Standardvorlage füllen und wieder lesen, Sonderfälle mit kleinen Mappen
import { readZip, writeZip, text, utf8 } from './zip.js';
import { fillTemplate, templateProblem, templateKinds, indexToCol, colToIndex, numText } from './xlsx-template.js';
import { buildXlsx, templateData, mattenTemplateData, matteExcelSvg, excelSvg, DEFAULT_TEMPLATE_URL, DEFAULT_MAT_TEMPLATE_URL } from './xlsx-export.js';
import { createModel, createPosition } from './model.js';
import { createRevision } from './revision.js';
import { createMatte, sanitizeMatte, matteFigures, summarizeMatten } from './matten.js';

const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;

async function loadDefaultTemplate() {
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    return new Uint8Array(readFileSync(new URL(`../${DEFAULT_TEMPLATE_URL}`, import.meta.url)));
  }
  const r = await fetch(DEFAULT_TEMPLATE_URL);
  return new Uint8Array(await r.arrayBuffer());
}

const stubRaster = async (img, maxW, maxH) => ({ png: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), svg: img.svg || null, w: Math.min(maxW, 120), h: Math.min(maxH, 40) });

function sampleModel() {
  const m = createModel();
  m.projekt.objekt = 'MFH Bellevue';
  m.projekt.verfasser = 'Ingenieurbüro Muster AG\nBahnhofstrasse 1, 8000 Zürich\nTel. 044 000 00 00';
  const l = m.projekt.listen[0];
  Object.assign(l, { listeNr: '50127-101.1', planNr: '50127-101', bauteil: 'UG Bodenplatte', gez: 'abc', gepr: 'xyz', rev: 'a', datum: '30.11.2026' });
  l.positionen.push(createPosition({ pos: 1, stk: 20, ds: 14, form: { vorlage: 'gerade', params: { A: 4250 }, schenkel: [{ L: 4250, A: 0 }] } }));
  l.positionen.push(createPosition({ pos: 2, stk: 10, ds: 12, form: { vorlage: null, params: null, schenkel: [{ L: 400, A: 90 }, { L: 600, A: 0 }] }, bemerkung: 'oben' }));
  l.positionen.push(createPosition({ pos: 3, stk: 4, ds: 10, form: { vorlage: null, params: null, schenkel: [{ L: 2000, A: 0 }] } }));
  l.zubehoer.push({ id: 'd1', art: 'DK mit Fuss', hoehe: 180, stk: 60, bemerkung: '' }, { id: 'd2', art: 'DK ohne Fuss', hoehe: 220, stk: 120, bemerkung: 'Wand' });
  return m;
}

const cell = (xml, ref) => {
  const m = new RegExp(`<c r="${ref}"[^>]*?(?:/>|>([\\s\\S]*?)</c>)`).exec(xml);
  if (!m) return undefined;
  if (!m[1]) return '';
  const v = /<v>([\s\S]*?)<\/v>/.exec(m[1]);
  if (v) return /t="(str|s)"/.test(m[0]) ? v[1] : Number(v[1]);
  const t = /<t[^>]*>([\s\S]*?)<\/t>/.exec(m[1]);
  return t ? t[1] : '';
};
const rowIds = (xml) => [...xml.matchAll(/<row\b[^>]*\sr="(\d+)"/g)].map((m) => Number(m[1]));

// kleine Arbeitsmappe mit einem Blatt
function book(sheetXml, sst = null, name = 'Blatt') {
  const files = new Map();
  files.set('[Content_Types].xml', utf8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>'));
  files.set('xl/workbook.xml', utf8(`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`));
  files.set('xl/_rels/workbook.xml.rels', utf8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>'));
  files.set('xl/worksheets/sheet1.xml', utf8(sheetXml));
  if (sst) files.set('xl/sharedStrings.xml', utf8(`<sst>${sst.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`));
  return files;
}

export async function testGroups() {
  const checks = [];
  checks.push({ ok: indexToCol(1) === 'A' && indexToCol(26) === 'Z' && indexToCol(27) === 'AA' && colToIndex('AA') === 27, text: 'Spaltenbuchstaben' });
  checks.push({ ok: numText(176.89) === '176.89' && numText(120) === '120' && numText(1.5) === '1.50', text: 'Zahlen im Text mit 2 Dezimalen' });

  // ---------- Standardvorlage ----------
  const tpl = await loadDefaultTemplate();
  const tplFiles = await readZip(tpl);
  checks.push({ ok: templateProblem(tplFiles) === null, text: 'Standardvorlage hat {{#ROW}}' });
  const model = sampleModel();
  const profile = { logo: 'data:image/png;base64,iVBORw0KGgo=' };
  const { bytes, notes } = await buildXlsx(model, profile, tpl, stubRaster);
  const out = await readZip(bytes);
  const s1 = text(out.get('xl/worksheets/sheet1.xml'));
  const s2 = text(out.get('xl/worksheets/sheet2.xml'));
  const wb = text(out.get('xl/workbook.xml'));
  checks.push({ ok: notes.length === 0, text: `keine unbekannten Platzhalter${notes.length ? ` (${notes.join(' ')})` : ''}` });
  checks.push({ ok: ![s1, s2].some((x) => x.includes('{{')), text: 'alle Platzhalter ersetzt' });
  checks.push({ ok: cell(s2, 'A5') === 1 && cell(s2, 'A6') === 2 && cell(s2, 'A7') === 3, text: 'Positionen 1–3 in A5:A7 als Zahlen' });
  checks.push({ ok: cell(s2, 'B5') === 20 && cell(s2, 'C5') === 14 && cell(s2, 'D5') === 4.25 && cell(s2, 'E5') === 85, text: 'Pos. 1: 20 Stk, Ø 14, 4.25 m, 85 m' });
  checks.push({ ok: cell(s2, 'H6') === 'oben', text: 'Bemerkung in der Spalte des Platzhalters (H), nicht fest in G' });
  checks.push({ ok: cell(s2, 'A2') === 'B500B' && cell(s2, 'F2') === '50127-101.1' && cell(s2, 'C2') === '50127-101', text: 'Kopf der Positionsseite' });
  checks.push({ ok: ['F5:G5', 'F6:G6', 'F7:G7'].every((r) => s2.includes(`ref="${r}"`)), text: 'verbundene Bildzellen F:G für jede Zeile' });
  const ids2 = rowIds(s2);
  checks.push({ ok: new Set(ids2).size === ids2.length && ids2.join(',') === '1,2,3,4,5,6,7', text: `Zeilen-IDs eindeutig und fortlaufend (${ids2.join(',')})` });
  checks.push({ ok: /Positionen!\$A\$1:\$H\$7/.test(wb) && /Positionen!\$1:\$4/.test(wb), text: 'Druckbereich bis Zeile 7 verlängert, Wiederholungszeilen 1–4' });
  checks.push({ ok: /<dimension ref="A1:H7"\/>/.test(s2), text: 'Ausdehnung des Blatts A1:H7' });
  checks.push({ ok: wb.includes('</definedNames><calcPr fullCalcOnLoad="1"/>'), text: 'Excel rechnet beim Öffnen neu (calcPr an der richtigen Stelle)' });
  // Zusammenfassung
  checks.push({ ok: cell(s1, 'B18') === 85 && cell(s1, 'C18') === 102.85, text: 'Zusammenfassung Ø 14 fix: 85 m, 102.85 kg (wie RL Anhang A)' });
  checks.push({ ok: cell(s1, 'H17') === 10 && cell(s1, 'I17') === 8.88 && cell(s1, 'B16') === 8 && cell(s1, 'C16') === 4.94, text: 'Ø 12 bearbeitet 10 m / 8.88 kg, Ø 10 fix 8 m / 4.94 kg' });
  checks.push({ ok: cell(s1, 'B14') === '' && cell(s1, 'H26') === '', text: 'Ø ohne Stahl bleiben leer' });
  checks.push({ ok: cell(s1, 'C1') === 'Ingenieurbüro Muster AG' && cell(s1, 'C2') === 'Bahnhofstrasse 1, 8000 Zürich, Tel. 044 000 00 00', text: 'Projektverfasser auf zwei Zeilen' });
  checks.push({ ok: cell(s1, 'G5') === '30.11.2026' && cell(s1, 'I5') === 'STAHL B500B' && cell(s1, 'G8') === 'a', text: 'Datum, Stahl, rev. – das Datum stört den Zusammenzug nicht mehr' });
  checks.push({ ok: cell(s1, 'C27') === '107.79 kg' && cell(s1, 'I28') === '116.67 kg', text: 'Totale als Text mit kg' });
  checks.push({ ok: cell(s1, 'B35') === 'DK mit Fuss' && cell(s1, 'D35') === 60 && cell(s1, 'E35') === 18 && cell(s1, 'F35') === 150 && cell(s1, 'H36') === 'Wand', text: 'Distanzkörbe als Schleife: 60 Stk, 18 cm, 150 m' });
  const ids1 = rowIds(s1);
  checks.push({ ok: new Set(ids1).size === ids1.length && Math.max(...ids1) === 41, text: 'Zeilen unter den Distanzkörben eine Zeile nach unten (Bemerkung, Revisionen bis 41)' });
  checks.push({ ok: s1.includes('ref="B36:C36"') && s1.includes('ref="H36:I36"'), text: 'Merges der DK-Zeile kopiert' });
  checks.push({ ok: /Zusammenfassung!\$A\$1:\$I\$41/.test(wb), text: 'Druckbereich Zusammenfassung bis I41' });
  // Bilder
  const drawings = [...out.keys()].filter((k) => /^xl\/drawings\/drawing\d+\.xml$/.test(k));
  const dx = drawings.map((k) => text(out.get(k)));
  checks.push({ ok: drawings.length === 2 && dx.some((x) => (x.match(/<xdr:oneCellAnchor>/g) || []).length === 3), text: 'zwei Zeichnungen: 3 Formbilder, 1 Logo' });
  checks.push({ ok: [...out.keys()].filter((k) => k.startsWith('xl/media/') && k.endsWith('.png')).length === 4 && [...out.keys()].filter((k) => k.endsWith('.svg')).length === 3, text: '4 PNG, 3 SVG (Formen)' });
  checks.push({ ok: dx.some((x) => x.includes('svgBlip')), text: 'SVG als Erweiterung neben dem PNG' });
  checks.push({ ok: /<drawing r:id="[^"]+"\/>/.test(s2) && out.has('xl/worksheets/_rels/sheet2.xml.rels'), text: 'Blatt verweist auf die Zeichnung' });
  const ct = text(out.get('[Content_Types].xml'));
  checks.push({ ok: ct.includes('Extension="png"') && ct.includes('Extension="svg"') && (ct.match(/drawing\+xml/g) || []).length === 2, text: 'Inhaltstypen für Bilder und Zeichnungen' });
  const firstAnchor = /<xdr:from><xdr:col>(\d+)<\/xdr:col><xdr:colOff>(\d+)<\/xdr:colOff><xdr:row>(\d+)<\/xdr:row>/.exec(dx.find((x) => x.includes('Pos. 1')) || '');
  checks.push({ ok: firstAnchor && Number(firstAnchor[1]) === 5 && Number(firstAnchor[3]) === 4 && Number(firstAnchor[2]) > 0, text: 'Bild Pos. 1 in F5, mittig versetzt' });
  checks.push({ ok: !excelSvg(model.projekt.listen[0].positionen[1]).includes('paint-order'), text: 'Formbild für Excel ohne paint-order' });
  const again = await readZip(await writeZip(out));
  checks.push({ ok: again.size === out.size, text: 'Ergebnis lässt sich wieder packen und lesen' });

  // ---------- Sonderfälle ----------
  const legacy = book('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:I3"/><sheetData>'
    + '<row r="1"><c r="A1" t="n"><v>12</v></c><c r="B1" s="1"/><c r="C1" s="1"/><c r="G1" t="str"><v>30.11.2026</v></c><c r="H1" s="1"/><c r="I1" t="str"><v>STAHL</v></c></row>'
    + '<row r="2"><c r="A2" t="s"><v>0</v></c></row>'
    + '<row r="3"><c r="A3"><f>SUM(B1:B1)</f><v>0</v></c></row></sheetData></worksheet>', ['{{#ROW}}{{POS}}'], 'Zusammenfassung');
  const lg = await fillTemplate(legacy, { header: {}, loops: { ROW: [{ POS: 7 }, { POS: 8 }] }, legacy: { fix: new Map([[12, { m: 24, kg: 21.31 }]]), bearb: new Map([[30, { m: 1, kg: 5.55 }]]) } });
  const lx = text(lg.files.get('xl/worksheets/sheet1.xml'));
  checks.push({ ok: cell(lx, 'B1') === 24 && cell(lx, 'C1') === 21.31, text: 'alte Vorlage: Ø 12 in Spalte A → Länge und Gewicht daneben' });
  checks.push({ ok: cell(lx, 'H1') === '' && cell(lx, 'I1') === 'STAHL', text: 'Datum 30.11. ist kein Ø 30 mehr (Fehler aus BenderPro)' });
  checks.push({ ok: cell(lx, 'A2') === 7 && cell(lx, 'A3') === 8 && /<f>SUM\(B1:B1\)<\/f>/.test(lx) && /<c r="A4"><f>/.test(lx), text: 'geteilter Text mit {{#ROW}}: Schleife; Formel darunter verschoben, Inhalt unverändert' });
  const prefixed = book('<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData><x:row r="1"><x:c r="A1" t="inlineStr"><x:is><x:t>{{#ROW}}{{STK}} Stk {{UNBEKANNT}}</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>');
  const px = await fillTemplate(prefixed, { header: {}, loops: { ROW: [{ STK: 4 }] } });
  const pxx = text(px.files.get('xl/worksheets/sheet1.xml'));
  checks.push({ ok: cell(pxx, 'A1') === '4 Stk ' && px.unknown.join() === 'UNBEKANNT', text: 'x:-Präfix, Text mit Zahl, unbekannter Platzhalter gemeldet' });
  // Excel-Tabelle («Als Tabelle formatieren») um die Schleifenzeile: Bereich und Filter wachsen mit
  const tb = book('<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetData><row r="1"><c r="A1" t="str"><v>Pos</v></c><c r="B1" t="str"><v>Stk</v></c></row><row r="2"><c r="A2" t="str"><v>{{#ROW}}{{POS}}</v></c><c r="B2" t="str"><v>{{STK}}</v></c></row><row r="3"><c r="A3" t="str"><v>Ende</v></c></row></sheetData><tableParts count="1"><tablePart r:id="rId9"/></tableParts></worksheet>');
  tb.set('xl/worksheets/_rels/sheet1.xml.rels', utf8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="table" Target="../tables/table1.xml"/></Relationships>'));
  tb.set('xl/tables/table1.xml', utf8('<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="1" name="T" displayName="T" ref="A1:B2"><autoFilter ref="A1:B2"/><tableColumns count="2"><tableColumn id="1" name="Pos"/><tableColumn id="2" name="Stk"/></tableColumns></table>'));
  const tbo = await fillTemplate(tb, { header: {}, loops: { ROW: [{ POS: 1, STK: 4 }, { POS: 2, STK: 6 }, { POS: 3, STK: 8 }] } });
  const tbx = text(tbo.files.get('xl/tables/table1.xml'));
  checks.push({ ok: /<table\b[^>]* ref="A1:B4"/.test(tbx) && /<autoFilter ref="A1:B4"\/>/.test(tbx) && cell(text(tbo.files.get('xl/worksheets/sheet1.xml')), 'A5') === 'Ende', text: 'Excel-Tabelle um {{#ROW}}: Bereich und Filter wachsen auf A1:B4, Zeile darunter rutscht nach' });
  const empty = await fillTemplate(book('<worksheet><sheetData><row r="1"><c r="A1" t="str"><v>{{#ROW}}{{POS}}</v></c><c r="B1" t="str"><v>{{PROJEKT}}</v></c></row></sheetData></worksheet>'), { header: { PROJEKT: 'X' }, loops: { ROW: [] } });
  const ex = text(empty.files.get('xl/worksheets/sheet1.xml'));
  checks.push({ ok: cell(ex, 'A1') === '' && cell(ex, 'B1') === 'X', text: 'leere Schleife: eine leere Zeile, Kopfwerte bleiben' });
  checks.push({ ok: templateProblem(book('<worksheet><sheetData/></worksheet>')).includes('{{#ROW}}'), text: 'Vorlage ohne {{#ROW}} wird abgelehnt' });
  const noDk = sampleModel();
  noDk.projekt.listen[0].zubehoer = [];
  const nd = await buildXlsx(noDk, {}, tpl, stubRaster);
  checks.push({ ok: nd.notes.length === 0, text: `ohne Distanzkörbe: keine Meldung über DK-Platzhalter${nd.notes.length ? ` (${nd.notes.join(' ')})` : ''}` });
  // Angaben, die im Druck stehen, auch in der Standardvorlage (RL 4.2.1: Platz für den Unternehmer)
  const full = sampleModel();
  Object.assign(full.projekt, { adresse: 'Seestrasse 5, 8800 Thalwil', unternehmer: 'Bau AG\nZürich' });
  Object.assign(full.projekt.listen[0], { liefertermin: '12.12.2026', bemerkung: 'Abruf 2 Tage vorher', beton: '12.5' });
  full.projekt.listen[0].revisionen = [Object.assign(createRevision(full.projekt.listen[0], { index: 'a', id: 'r1' }), { datum: '01.12.2026', text: 'Pos. 2 länger' })];
  const fx = await buildXlsx(full, {}, tpl, stubRaster);
  const f1 = text((await readZip(fx.bytes)).get('xl/worksheets/sheet1.xml'));
  checks.push({ ok: fx.notes.length === 0, text: `Standardvorlage nimmt Adresse, Unternehmer, Liefertermin, Bemerkung, Revisionen, Gehalt auf${fx.notes.length ? ` (${fx.notes.join(' ')})` : ''}` });
  checks.push({ ok: cell(f1, 'C5') === 'Seestrasse 5, 8800 Thalwil' && cell(f1, 'C7') === 'Bau AG, Zürich' && cell(f1, 'F30') === 'Liefertermin: 12.12.2026' && /^Bewehrungsgehalt: \d/.test(cell(f1, 'A30')), text: `Zusammenfassung: Adresse C5, Unternehmer C7, Gehalt A30, Liefertermin F30 (${cell(f1, 'A30')})` });
  checks.push({ ok: cell(f1, 'A40') === 'Bemerkung: Abruf 2 Tage vorher' && String(cell(f1, 'A41')).startsWith('Revisionen: a 01.12.2026 Pos. 2 länger'), text: `Bemerkung und Revisionen unter den Distanzkörben, mit der Schleife verschoben (${cell(f1, 'A41')})` });
  const st = text(out.get('xl/styles.xml'));
  const xfList = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(st)[1].match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g);
  const fmtOf = (xml, ref) => {
    const s = /s="(\d+)"/.exec((new RegExp(`<c r="${ref}"[^>]*>`).exec(xml) || [''])[0]);
    return s ? /numFmtId="(\d+)"/.exec(xfList[Number(s[1])])[1] : null;
  };
  checks.push({ ok: fmtOf(s2, 'D5') === '200' && fmtOf(s2, 'E6') === '200' && fmtOf(s1, 'F35') === '200' && /numFmtId="200" formatCode="0\.00"/.test(st), text: 'Längen in m mit zwei Dezimalen (3.00 statt 3)' });
  const own = book('<worksheet><sheetData><row r="1"><c r="A1" t="str"><v>{{#ROW}}{{ pos }}</v></c><c r="B1" t="str"><v>{{Stk}} / {{LÄNGE}}</v></c></row></sheetData></worksheet>');
  const ow = await fillTemplate(own, { header: {}, loops: { ROW: [{ POS: 3, STK: 4 }] } });
  const owx = text(ow.files.get('xl/worksheets/sheet1.xml'));
  checks.push({ ok: cell(owx, 'A1') === 3 && cell(owx, 'B1') === '4 / ' && [...ow.unknown].join() === 'LÄNGE', text: `Platzhalter mit Leerzeichen und klein geschrieben gelten, unlesbare werden gemeldet und entfernt (${cell(owx, 'B1')} · ${[...ow.unknown].join()})` });
  const data = templateData(model, {});
  checks.push({ ok: data.images.LOGO === null && data.loops.ROW.length === 3 && data.header.LISTE_NR === '50127-101.1', text: 'ohne Logo im Profil: kein Bild' });
  return [{ title: 'Excel aus Vorlage', checks }, { title: 'Excel: Formeln, Bereiche, Sonderfälle', checks: await specialChecks() }, { title: 'Excel: Mattenliste', checks: await matChecks(tpl) }];
}

// ---------- Mattenliste: eigene Standardvorlage, Wahl der Vorlage ----------
function matModel() {
  const m = sampleModel();
  const l = m.projekt.listen[0];
  Object.assign(l, { art: 'matten', sorte: 'B500A', positionen: [] });
  l.matten = [
    sanitizeMatte(createMatte({ pos: 1, stk: 4 }), 0),
    sanitizeMatte(createMatte({ pos: 2, stk: 2, L: 2400 }), 1),
    sanitizeMatte({ pos: 3, stk: 1, art: 'lager', katalog: 'HX257.51', L: 5100, B: 2100 }, 2),
    sanitizeMatte({ pos: 4, stk: 3, art: 'liste', L: 4800, B: 2350, laengs: { ds: 8, e: 150 }, quer: { ds: 6.5, e: 200 }, bemerkung: 'Decke' }, 3),
  ];
  return m;
}

async function matChecks(barTpl) {
  const checks = [];
  let mtpl;
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    mtpl = new Uint8Array(readFileSync(new URL(`../${DEFAULT_MAT_TEMPLATE_URL}`, import.meta.url)));
  } else {
    mtpl = new Uint8Array(await (await fetch(DEFAULT_MAT_TEMPLATE_URL)).arrayBuffer());
  }
  const mFiles = await readZip(mtpl);
  const k = templateKinds(mFiles);
  checks.push({ ok: k.matten && !k.stab && templateProblem(mFiles, 'matten') === null && templateProblem(mFiles, 'stab').includes('{{#ROW}}'), text: 'Mattenvorlage hat {{#MATTE}}, taugt nicht für Stablisten' });
  checks.push({ ok: templateProblem(await readZip(barTpl), 'matten').includes('{{#MATTE}}') && templateProblem(mFiles) === null, text: 'Stabvorlage taugt nicht für Mattenlisten; beim Hochladen genügt eine der beiden Zeilen' });

  const model = matModel();
  const l = model.projekt.listen[0];
  const { bytes, notes } = await buildXlsx(model, { logo: 'data:image/png;base64,iVBORw0KGgo=' }, mtpl, stubRaster);
  const out = await readZip(bytes);
  const s1 = text(out.get('xl/worksheets/sheet1.xml'));
  const s2 = text(out.get('xl/worksheets/sheet2.xml'));
  const wb = text(out.get('xl/workbook.xml'));
  checks.push({ ok: notes.length === 0 && ![s1, s2].some((x) => x.includes('{{')), text: `Mattenliste: alle Platzhalter ersetzt${notes.length ? ` (${notes.join(' ')})` : ''}` });
  checks.push({ ok: [1, 2, 3, 4].every((p, i) => cell(s2, `A${5 + i}`) === p) && cell(s2, 'B5') === 4 && cell(s2, 'B8') === 3, text: 'eine Zeile pro Matte (A5:A8), Stückzahl als Zahl' });
  checks.push({ ok: cell(s2, 'C5') === 'K 188' && cell(s2, 'C6') === 'K 188\nZuschnitt' && cell(s2, 'C7') === 'HX 257.51' && cell(s2, 'C8') === 'Listenmatte\nØ 8/150 längs\nØ 6.5/200 quer', text: 'Typ: Lagermatte, Zuschnitt, Listenmatte mit Stäben' });
  const f4 = matteFigures(l.matten[3]);
  checks.push({ ok: cell(s2, 'D6') === 2.4 && cell(s2, 'E6') === 2 && cell(s2, 'F5') === 120.8 && cell(s2, 'F6') === 28.99 && cell(s2, 'F8') === Math.round(f4.kgTotal * 100) / 100, text: 'Masse in m, Gewicht total (Zuschnitt nach Fläche: 2 × 14.50 kg)' });
  checks.push({ ok: cell(s2, 'H8') === 'Decke' && cell(s2, 'F1') === 'Mattenliste Nr.' && cell(s2, 'A2') === 'B500A', text: 'Bemerkung, Kopf «Mattenliste Nr.», Stahlsorte' });
  checks.push({ ok: /Matten!\$A\$1:\$H\$8/.test(wb) && /Matten!\$1:\$4/.test(wb), text: 'Druckbereich Matten bis Zeile 8, Wiederholungszeilen 1–4' });
  // Zusammenzug je Typ (sortiert wie im Druck), Listenmatten zusammen
  checks.push({ ok: cell(s1, 'A13') === 'HX 257.51' && cell(s1, 'A14') === 'K 188' && cell(s1, 'D14') === 6 && cell(s1, 'E14') === 2 && cell(s1, 'H14') === 149.79 && cell(s1, 'A15') === 'Listenmatten' && cell(s1, 'D15') === 3, text: 'Zusammenzug: HX, K 188 (6 Stk, davon 2 Zuschnitt, 149.79 kg), Listenmatten' });
  const tot = numText(summarizeMatten(l).totalKg);
  checks.push({ ok: cell(s1, 'C17') === '192.89 kg' && cell(s1, 'C18') === 4 && cell(s1, 'I18') === `${tot} kg`, text: `Totale: Lagermatten 192.89 kg, 4 Positionen, gesamt ${tot} kg` });
  checks.push({ ok: cell(s1, 'A12') === 'Typ' && cell(s1, 'A10') === 'Zusammenfassung der Mattenliste' && cell(s1, 'B25') === 'DK mit Fuss' && cell(s1, 'H26') === 'Wand', text: 'Distanzkörbe unter dem Zusammenzug' });
  checks.push({ ok: /Zusammenfassung!\$A\$1:\$I\$31/.test(wb), text: 'Druckbereich Zusammenfassung mitgewachsen (bis I31)' });
  const drawings = [...out.keys()].filter((x) => /^xl\/drawings\/drawing\d+\.xml$/.test(x)).map((x) => text(out.get(x)));
  checks.push({ ok: drawings.some((x) => (x.match(/<xdr:oneCellAnchor>/g) || []).length === 4) && [...out.keys()].filter((x) => x.endsWith('.svg')).length === 4, text: '4 Mattenskizzen als Bild (PNG und SVG) und das Logo' });
  checks.push({ ok: /^<svg width="300" height="80" /.test(matteExcelSvg(l.matten[3])), text: 'Mattenskizze mit fester Grösse für das PNG' });
  // falsche Vorlage: Stabvorlage für eine Mattenliste
  let err = '';
  try { await buildXlsx(model, {}, barTpl, stubRaster); } catch (e) { err = e.message; }
  checks.push({ ok: err.includes('{{#MATTE}}'), text: 'Stabvorlage für eine Mattenliste: verständliche Meldung' });
  // gemeinsame Vorlage (Stab- und Mattenzeile): die jeweils andere Zeile bleibt leer
  const both = book('<worksheet><sheetData><row r="1"><c r="A1" t="str"><v>{{#ROW}}{{POS}}</v></c></row><row r="2"><c r="A2" t="str"><v>{{#MATTE}}{{POS}}</v></c><c r="B2" t="str"><v>{{TYP}}</v></c></row></sheetData></worksheet>');
  const bm = await fillTemplate(both, mattenTemplateData(model, {}));
  const bx = text(bm.files.get('xl/worksheets/sheet1.xml'));
  checks.push({ ok: cell(bx, 'A1') === '' && cell(bx, 'A2') === 1 && cell(bx, 'A5') === 4 && bm.unknown.length === 0, text: 'gemeinsame Vorlage: Stabzeile leer, Mattenzeilen gefüllt' });
  const data = mattenTemplateData(model, {});
  checks.push({ ok: data.legacy === false && data.header.ANZ_MATTEN === 10 && data.header.TITLE === 'Mattenliste' && data.loops.MATTE[3].N_L === f4.nL && data.loops.MATTE[1].ART === 'Lagermatte Zuschnitt', text: 'Mattendaten: kein Ø-Zusammenzug, 10 Matten, Stabzahl der Listenmatte' });
  return checks;
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const fOf = (xml, ref) => {
  const m = new RegExp(`<c r="${ref}"[^>]*>([\\s\\S]*?)</c>`).exec(xml);
  const f = m && /<f\b([^>]*)>([\s\S]*?)<\/f>/.exec(m[1]);
  return f ? { attrs: f[1], text: f[2] } : null;
};

async function specialChecks() {
  const checks = [];
  checks.push({ ok: numText(0.888) === '0.888' && numText(4.24) === '4.24' && numText(1.5) === '1.50' && numText(9.87) === '9.87', text: 'Zahl im Text: 2 Dezimalen, 3 wo nötig (0.888 kg/m)' });

  // Formeln in der Schleifenzeile, darunter, geteilt; bedingtes Format, Gültigkeit, Link, Seitenumbruch, Druckbereich
  const files = book(`<worksheet ${NS}><sheetData>`
    + '<row r="1"><c r="B1"><v>2</v></c></row>'
    + '<row r="2"><c r="A2" t="inlineStr"><is><t>{{#ROW}}{{POS}}</t></is></c><c r="C2" t="inlineStr"><is><t>{{STK}}</t></is></c><c r="D2"><v>1</v></c>'
    + '<c r="E2"><f>C2*D2*$B$1</f></c><c r="F2"><f t="shared" ref="F2:F3" si="0">E2*2</f></c><c r="G2"><f>IF(A2&gt;0,"B2",LOG10(A2))+Zus!A2</f></c></row>'
    + '<row r="3"><c r="E3"><f>SUM(E2:E2)</f></c><c r="F3"><f t="shared" si="0"/></c></row>'
    + '</sheetData>'
    + '<conditionalFormatting sqref="A2:G2"><cfRule type="expression" priority="1"><formula>$A2&gt;10</formula></cfRule></conditionalFormatting>'
    + '<dataValidations count="1"><dataValidation type="whole" sqref="C2"/></dataValidations>'
    + '<hyperlinks><hyperlink ref="A3" display="x"/></hyperlinks>'
    + '<rowBreaks count="1" manualBreakCount="1"><brk id="3" max="16383" man="1"/></rowBreaks>'
    + '</worksheet>', null, 'EG12');
  files.set('xl/workbook.xml', utf8(`<workbook ${NS}><sheets><sheet name="EG12" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'EG12'!$A$1:$G$3</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'EG12'!$1:$1</definedName></definedNames></workbook>`));
  const res = await fillTemplate(files, { header: {}, loops: { ROW: [{ POS: 1, STK: 3 }, { POS: 2, STK: 4 }, { POS: 3, STK: 5 }] } });
  const x = text(res.files.get('xl/worksheets/sheet1.xml'));
  const wb = text(res.files.get('xl/workbook.xml'));
  checks.push({ ok: fOf(x, 'E2').text === 'C2*D2*$B$1' && fOf(x, 'E3').text === 'C3*D3*$B$1' && fOf(x, 'E4').text === 'C4*D4*$B$1', text: 'Formel der Schleifenzeile pro Zeile wie in Excel kopiert (relative Zeile mit, $B$1 fest)' });
  checks.push({ ok: fOf(x, 'E5') && fOf(x, 'E5').text === 'SUM(E2:E4)', text: `Summe darunter umfasst alle Positionen: SUM(E2:E2) → ${fOf(x, 'E5') && fOf(x, 'E5').text}` });
  checks.push({ ok: !x.includes('t="shared"') && fOf(x, 'F3').text === 'E3*2' && fOf(x, 'F4').text === 'E4*2' && fOf(x, 'F5').text === 'E5*2', text: 'geteilte Formeln aufgelöst und richtig verschoben' });
  checks.push({ ok: fOf(x, 'G3').text.replace(/&quot;/g, '"') === 'IF(A3&gt;0,"B2",LOG10(A3))+Zus!A2', text: 'Text in Anführungszeichen, LOG10 und Bezug auf anderes Blatt bleiben' });
  checks.push({ ok: x.includes('sqref="A2:G4"') && x.includes('sqref="C2:C4"') && x.includes('ref="A5"') && x.includes('<brk id="5"'), text: 'bedingtes Format, Gültigkeit, Link und Seitenumbruch mitverschoben' });
  checks.push({ ok: wb.includes("'EG12'!$A$1:$G$5") && wb.includes("'EG12'!$1:$1"), text: 'Druckbereich verlängert, Blattname «EG12» unverändert' });

  // Zellen ohne r-Attribut, Werte mit {{ … }}
  const norefs = book(`<worksheet ${NS}><sheetData><row><c t="inlineStr"><is><t>{{#ROW}}{{POS}}</t></is></c><c t="inlineStr"><is><t>{{BEMERKUNG}}</t></is></c></row>`
    + '<row><c t="inlineStr"><is><t>{{#DK}}{{DK_ART}}</t></is></c></row></sheetData></worksheet>');
  const nr = await fillTemplate(norefs, { header: { PROJEKT: 'P' }, loops: { ROW: [{ POS: 1, BEMERKUNG: '{{#DK}} {{PROJEKT}}' }, { POS: 2, BEMERKUNG: '' }], DK: [{ DK_ART: 'DK mit Fuss' }] } });
  const nx = text(nr.files.get('xl/worksheets/sheet1.xml'));
  checks.push({ ok: cell(nx, 'A1') === 1 && cell(nx, 'A2') === 2 && cell(nx, 'A3') === 'DK mit Fuss', text: 'Zeilen und Zellen ohne Adresse (r) werden durchnummeriert' });
  checks.push({ ok: cell(nx, 'B1') === '{{#DK}} {{PROJEKT}}' && nr.unknown.length === 0, text: 'Bemerkung mit «{{…}}» bleibt Text und wird nicht zur Schleife oder zum Platzhalter' });

  // alter Zusammenzug: Pos. 12 in Spalte A ist kein Ø 12; fehlende Ø werden gemeldet
  const lz = book(`<worksheet ${NS}><sheetData><row r="1"><c r="A1"><v>12</v></c><c r="B1"/><c r="C1"/></row>`
    + '<row r="2"><c r="A2" t="inlineStr"><is><t>{{#ROW}}{{POS}}</t></is></c><c r="B2" t="inlineStr"><is><t>{{STK}}</t></is></c></row></sheetData></worksheet>', null, 'Zusammenfassung');
  const lr = await fillTemplate(lz, { header: {}, loops: { ROW: [{ POS: 12, STK: 3 }] }, legacy: { fix: new Map([[12, { m: 24, kg: 21.31 }], [14, { m: 5, kg: 6.05 }]]), bearb: new Map() } });
  const lzx = text(lr.files.get('xl/worksheets/sheet1.xml'));
  checks.push({ ok: cell(lzx, 'B1') === 24 && cell(lzx, 'B2') === 3, text: 'alter Zusammenzug: erzeugte Zeile (Pos. 12) wird nicht als Ø 12 überschrieben' });
  checks.push({ ok: lr.missingDs.length === 1 && lr.missingDs[0].ds === 14, text: 'Ø 14 ohne Zeile im alten Zusammenzug wird gemeldet' });
  const ex = book(`<worksheet ${NS}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>{{#ROW}}{{POS}}</t></is></c><c r="B1" t="inlineStr"><is><t>{{FIX_M_12}}</t></is></c></row></sheetData></worksheet>`);
  const er = await fillTemplate(ex, { header: { FIX_M_12: 24, FIX_M_14: 5 }, loops: { ROW: [] }, legacy: { fix: new Map([[12, {}], [14, {}]]), bearb: new Map([[10, {}]]) } });
  checks.push({ ok: er.missingDs.map((d) => `${d.kind}${d.ds}`).join() === 'fix14,bearb10', text: 'Vorlage mit {{FIX_M_12}}: Ø 14 fix und Ø 10 bearbeitet fehlen' });

  // kaputtes Logo: Export geht trotzdem, mit Hinweis; Zeichnung vor dem obersten extLst
  const lg = book(`<worksheet ${NS}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>{{#ROW}}{{POS}}</t></is></c><c r="B1" t="inlineStr"><is><t>{{LOGO}}</t></is></c></row></sheetData>`
    + '<conditionalFormatting sqref="A1"><cfRule type="dataBar" priority="1"><extLst><ext uri="{B025F937-C7B1-47D3-B67F-A62EFF666E3E}"/></extLst></cfRule></conditionalFormatting>'
    + '<extLst><ext uri="{78C0D931-6437-407d-A8EE-F0AAD7539E65}"/></extLst></worksheet>');
  const failing = async (img, w, h) => { if (img.name === 'Logo') throw new Error('kaputt'); return stubRaster(img, w, h); };
  const lgr = await fillTemplate(lg, { header: {}, loops: { ROW: [{ POS: 1, IMG: { svg: '<svg/>', name: 'Pos. 1' } }] }, images: { LOGO: { dataUrl: 'data:image/png;base64,xx', name: 'Logo' } } }, { rasterize: failing });
  checks.push({ ok: lgr.notes.some((n) => n.includes('ohne Logo')), text: 'Logo lässt sich nicht einsetzen: Hinweis statt Abbruch' });
  const lg2 = await fillTemplate(lg, { header: {}, loops: { ROW: [{ POS: 1 }] }, images: { LOGO: { dataUrl: 'x', name: 'Logo' } } }, { rasterize: stubRaster });
  const lgx = text(lg2.files.get('xl/worksheets/sheet1.xml'));
  const cfEnd = lgx.indexOf('</conditionalFormatting>');
  checks.push({ ok: lgx.indexOf('<drawing ') > cfEnd && lgx.indexOf('<drawing ') < lgx.lastIndexOf('<extLst>'), text: 'Zeichnung vor dem obersten extLst, nicht im bedingten Format' });

  // vorhandene Bilder der Vorlage unterhalb der Schleife rutschen mit
  const dr = book(`<worksheet ${NS}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>{{#ROW}}{{POS}}</t></is></c></row><row r="2"><c r="A2"><v>1</v></c></row></sheetData><drawing r:id="rId1"/></worksheet>`);
  dr.set('xl/worksheets/_rels/sheet1.xml.rels', utf8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>'));
  dr.set('xl/drawings/drawing1.xml', utf8('<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"><xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>2</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>3</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to></xdr:twoCellAnchor></xdr:wsDr>'));
  const drr = await fillTemplate(dr, { header: {}, loops: { ROW: [{ POS: 1 }, { POS: 2 }, { POS: 3 }] } });
  const dx = text(drr.files.get('xl/drawings/drawing1.xml'));
  checks.push({ ok: /<xdr:from>[\s\S]*?<xdr:row>3<\/xdr:row>/.test(dx) && /<xdr:to>[\s\S]*?<xdr:row>5<\/xdr:row>/.test(dx), text: 'Bild der Vorlage unter der Schleife rutscht um 2 Zeilen mit' });
  return checks;
}
