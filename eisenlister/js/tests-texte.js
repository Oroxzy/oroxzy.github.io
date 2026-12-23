// Tests zur Textprüfung vom 23.12.2026 (Funde TA-… und TB-…): Meldungen, Beschriftungen und Ausgaben sagen, was
// gilt. Texte der Oberfläche (app.js, start.js, index.html) lassen sich ohne DOM nicht auslösen – dort prüfen die
// Tests den Quelltext.
import { createModel, createPosition } from './model.js';
import { checkPosition, legMinDetail, minLegSource, minLegFor, cleanLegs, rollText } from './rebar-core.js';
import { renderPrint } from './print.js';
import { listToCsv } from './csv.js';
import { templateData } from './xlsx-export.js';
import { positionsToTsv, tsvToPositions, parseQuickLine } from './inputs.js';
import { buildXlsx, DEFAULT_TEMPLATE_URL, DEFAULT_MAT_TEMPLATE_URL } from './xlsx-export.js';
import { readZip, text } from './zip.js';
import { createMatte, sanitizeMatte, checkMatte, MATTEN_QUELLE } from './matten.js';

const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
async function source(path) {
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  }
  return (await fetch(path, { cache: 'no-store' })).text();
}
async function bytes(path) {
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    return new Uint8Array(readFileSync(new URL(`../${path}`, import.meta.url)));
  }
  return new Uint8Array(await (await fetch(path)).arrayBuffer());
}
const stubRaster = async (img, maxW, maxH) => ({ png: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), svg: img.svg || null, w: Math.min(maxW, 120), h: Math.min(maxH, 40) });
// Zellwert (Text oder Zahl) einer gefüllten Mappe; '' für leere Zellen, undefined, wo die Zelle fehlt
const cell = (xml, ref) => {
  const m = new RegExp(`<c r="${ref}"[^>]*?(?:/>|>([\\s\\S]*?)</c>)`).exec(xml);
  if (!m) return undefined;
  if (!m[1]) return '';
  const v = /<v>([\s\S]*?)<\/v>/.exec(m[1]);
  if (v) return /t="(str|s)"/.test(m[0]) ? v[1] : Number(v[1]);
  const t = /<t[^>]*>([\s\S]*?)<\/t>/.exec(m[1]);
  return t ? t[1] : '';
};
async function sheets(model, url) {
  const out = await buildXlsx(model, {}, await bytes(url), stubRaster);
  const files = await readZip(out.bytes);
  return { s1: text(files.get('xl/worksheets/sheet1.xml')), s2: text(files.get('xl/worksheets/sheet2.xml')), notes: out.notes };
}

const pos = (schenkel, over = {}) => createPosition({ stk: 2, ds: 12, rolle: 'd3', form: { vorlage: null, params: null, schenkel }, ...over });
const modelWith = (positionen) => {
  const m = createModel();
  m.projekt.listen[0].positionen = positionen.map((p, i) => ({ ...p, pos: i + 1 }));
  return m;
};

export async function testGroups() {
  const app = await source('js/app.js');
  const start = await source('js/start.js');
  const checks = [];

  // TA-1: «kein Mindestschenkel» nennt die Fälle, in denen legMinDetail null gibt – d2 hat einen Mindestschenkel
  const L = [{ L: 600, A: 90 }, { L: 600, A: 0 }];
  const nulls = [minLegFor(pos([{ L: 3000, A: 0 }]), 0), minLegFor(pos([{ L: 600, A: 0 }, { L: 600, A: 0 }]), 0), minLegFor(pos(L, { ds: 0 }), 0)];
  checks.push({
    ok: minLegFor(pos(L, { rolle: 'd2' }), 0) === 110 && nulls.every((x) => x === null)
      && app.includes("'Für diesen Schenkel gilt kein Mindestschenkel (gerader Stab, kein Winkel zum Nachbarschenkel oder Ø fehlt).'")
      && !app.includes('gerader Stab oder d2'),
    text: 'TA-1: Doppelklick ohne Mindestschenkel nennt gerader Stab, kein Winkel, Ø fehlt (nicht «d2» – d2 hat einen: 11 cm bei Ø 12)',
  });

  // TA-2: gesetzt wird nach der Rolle der Biegung, die Meldung nennt diese (nicht die Rolle der Position)
  const own = [{ L: 300, A: 90, R: 'd1' }, { L: 600, A: 0 }];
  const src = minLegSource(legMinDetail(cleanLegs(own), 0, 12, 'd3'));
  checks.push({
    ok: minLegFor(pos(own), 0) === 220 && src === 'RL 3.2, Tabelle 2 für d1'
      && app.includes('gesetzt (${src}).') && !/gesetzt \(\$\{rollLabel\(state\.draft\.rolle\)\}\)/.test(app),
    text: `TA-2: Position d3, Biegung mit d1, Ø 12 → 22 cm gesetzt, Meldung «(${src})» statt «(d3)»`,
  });
  const cust = minLegSource(legMinDetail(cleanLegs([{ L: 300, A: 90 }, { L: 600, A: 0 }]), 0, 12, 'd2'));
  checks.push({ ok: cust === 'RL 3.2, Tabelle 1 für d3, um 1.2 cm verlängert für die grössere Rolle' && !/RL 3\.2, d2/.test(checkPosition(pos([{ L: 50, A: 90 }, { L: 600, A: 0 }], { rolle: 'd2' })).map((m) => m.text).join(' ')), text: `TA-2/TA-5: d2 als Tabelle 1 plus grössere Rolle, nie «(RL 3.2, d2)» (${cust})` });

  // TA-3: RL 3.1.5 sagt «zweckmässig ab 4°», nicht «lässt sich nicht biegen»
  const small = checkPosition(pos([{ L: 600, A: 2 }, { L: 600, A: 0 }])).find((m) => m.text.includes('4°'));
  checks.push({
    ok: Boolean(small) && small.text.startsWith('Biegung 1: 2° ist weniger als 4°.') && small.text.includes('ab 4° je Abbiegung zweckmässig (RL 3.1.5)') && !small.text.includes('nicht biegen'),
    text: `TA-3: Abbiegung unter 4° mit dem, was RL 3.1.5 sagt (${small ? small.text : 'keine Meldung'})`,
  });

  // TA-18: eigene Biegerolle in der Biegeform als Radius in cm (RL 4.3.3), sonst mit Einheit
  const p120 = pos([{ L: 500, A: 90 }, { L: 500, A: 0 }], { rolle: 120 });
  const mix = pos([{ L: 500, A: 90 }, { L: 300, A: 90, R: 120 }, { L: 500, A: 0 }]);
  const m = modelWith([p120, mix]);
  const html = renderPrint(m).replace(/\u00a0/g, ' '); // geschützte Leerzeichen (Ä-1) wie normale lesen
  const csv = listToCsv(m);
  const rows = templateData(m).loops.ROW;
  checks.push({
    ok: html.includes('Biegerolle Ø 120 mm') && html.includes('Biegerollen d3; Biegung 2 Ø 120 mm') && />r = 6</.test(html) && !html.includes('⌀'),
    text: 'TA-18: Druck – Bemerkung «Biegerolle Ø 120 mm», an der Biegung in der Form «r = 6» (cm), nirgends «⌀120»',
  });
  checks.push({
    ok: csv.includes(';Ø 120 mm;') && csv.includes('"d3; Biegung 2 Ø 120 mm"') && rows[0].ROLLE === 'Ø 120 mm' && rows[1].ROLLE === 'd3; Biegung 2 Ø 120 mm',
    text: 'TA-18: CSV-Spalte Biegerolle und Excel {{ROLLE}} mit Einheit («Ø 120 mm», «d3; Biegung 2 Ø 120 mm»)',
  });
  const back = tsvToPositions(positionsToTsv([p120, mix]));
  const old = tsvToPositions('Stk.\tØ\tForm\tRolle\n2\t12\t50/90-30/90-50\td3; B2 ⌀120');
  checks.push({
    ok: back.errors.length === 0 && back.positions[0].rolle === 120 && rollText(back.positions[1]) === rollText(mix)
      && old.errors.length === 0 && rollText(old.positions[0]) === 'd3; Biegung 2 Ø 120 mm',
    text: 'TA-18: kopierte Tabelle mit «Ø 120 mm» und «Biegung 2» liest sich wieder ein, alte Schreibweise «B2 ⌀120» auch',
  });

  // TA-39: Tooltip des Knopfs folgt seiner Beschriftung (Bearbeiten: übernimmt, fügt nicht hinzu)
  checks.push({
    ok: app.includes("$('addButton').title = editing ? 'Änderung in die Liste übernehmen (Strg+Enter)' : 'Position zur Liste hinzufügen (Strg+Enter)';"),
    text: 'TA-39: «Übernehmen» hat den Tooltip «Änderung in die Liste übernehmen», «Hinzufügen» den bisherigen',
  });

  // TB-14: der Dialog warnt nicht vor dem Knopf, den er anbietet
  checks.push({
    ok: app.includes('«Hier weiterarbeiten» holt das Projekt mit dem zuletzt gesicherten Stand hierher zurück – der andere Tab gibt es dann ab.') && !app.includes('ergäbe zwei Stände'),
    text: 'TB-14: «In einem anderen Tab übernommen» erklärt, was «Hier weiterarbeiten» tut (keine zwei Stände)',
  });

  // TB-21: gemischte Archiv-Vorschläge behaupten nicht von allen «ganz abgegeben»
  checks.push({
    ok: start.includes('`lange unverändert: ${issued} ganz abgegeben und seit über ${months} Monaten, ${rows.length - issued} seit über ${idle}`') && !start.includes('bzw. seit über'),
    text: 'TB-21: gemischter Vorschlag «N Projekte sind lange unverändert: n ganz abgegeben und seit über 6 Monaten, m seit über einem Jahr»',
  });

  // ---------- Excel-Vorlagen (aus tools/make-default-template.mjs und make-mat-template.mjs) ----------
  const xl = [];
  const bar = modelWith([pos([{ L: 400, A: 90 }, { L: 600, A: 0 }])]);
  Object.assign(bar.projekt.listen[0], { gepr: 'xyz', gez: 'abc', listeNr: '7' });
  const b = await sheets(bar, DEFAULT_TEMPLATE_URL);
  xl.push({ ok: cell(b.s1, 'F1') === 'Betonstahlliste Nr.' && cell(b.s2, 'F1') === 'Betonstahlliste Nr.', text: 'TA-19: «Betonstahlliste Nr.» auf beiden Blättern (Einzahl wie im Druck)' });
  xl.push({ ok: cell(b.s2, 'D4') === 'abgew.\nLänge m' && cell(b.s2, 'B4') === 'Stk.', text: 'TA-20/TA-40: Spaltenköpfe «abgew. Länge m» und «Stk.» wie in Druck und App' });
  xl.push({ ok: cell(b.s1, 'D12') === 'Metergewicht\n[kg/m]', text: 'TA-21: Metergewicht mit Einheit [kg/m]' });
  xl.push({ ok: /Betonstahlverarbeitung 2025 \(RL 3\.1\.2\)$/.test(cell(b.s2, 'F4')), text: `TA-22: Formspalte nennt die Quelle mit Stand und Ziffer (${cell(b.s2, 'F4')})` });
  xl.push({ ok: cell(b.s1, 'G7') === 'xyz' && cell(b.s1, 'H7') === '' && b.s1.includes('<mergeCell ref="G7:H7"'), text: 'TA-23: gepr. steht in Spalte G (G7:H7 verbunden) wie Datum, gez. und rev.' });
  const dkHead = [cell(b.s1, 'A31'), cell(b.s1, 'A32'), cell(b.s1, 'A34')].join(' | ');
  xl.push({ ok: !/BeP|Stellbügel/.test(dkHead) && dkHead.includes('Stützbügel (StB)') && cell(b.s1, 'F34') === 'Gesamt-\nlänge [m]', text: `TA-24/TA-25: Zubehör wie in der App (Stützbügel, kein BeP), «Gesamtlänge» (${dkHead.replace(/\n/g, ' ')})` });
  xl.push({ ok: cell(b.s1, 'F30') === '' && cell(b.s1, 'A30') === '' && b.notes.length === 0, text: 'TA-26: ohne Liefertermin und Betonvolumen bleiben «Liefertermin:» und «Bewehrungsgehalt:» leer' });
  const mat = createModel();
  mat.projekt.listen[0].art = 'matten';
  mat.projekt.listen[0].matten = [createMatte({ pos: 1, stk: 2 })];
  mat.projekt.listen[0].gepr = 'xyz';
  const mx = await sheets(mat, DEFAULT_MAT_TEMPLATE_URL);
  xl.push({ ok: cell(mx.s2, 'B4') === 'Stk.' && cell(mx.s1, 'G7') === 'xyz' && cell(mx.s1, 'F1') === 'Mattenliste Nr.' && !/BeP/.test(mx.s1), text: 'Mattenvorlage: «Stk.», gepr. in G7, kein BeP' });


  // ---------- übrige Texte (unschön) ----------
  const ub = [];
  const page = await source('index.html');
  const mui = await source('js/matten-ui.js');
  const thin = checkPosition(pos([{ L: 400, A: 90 }, { L: 400, A: 2 }, { L: 400, A: 0 }])).map((m) => m.text).join(' | ');
  ub.push({ ok: thin.includes('Biegung 2: 2° ist weniger als 4°'), text: `TA-16: Biegungen heissen «Biegung n» und zählen die echten Biegungen (${thin.slice(0, 60)} …)` });
  const lm = (over) => sanitizeMatte({ art: 'liste', pos: 1, stk: 1, L: 3000, B: 2000, laengs: { ds: 8, e: 150 }, quer: { ds: 8, e: 150 }, ...over });
  const mt = (over) => checkMatte(lm(over)).map((m) => m.text).join(' | ');
  ub.push({ ok: mt({ stk: 0 }).includes('Stückzahl fehlt oder ist 0 – mindestens 1 Stk. eingeben.'), text: 'TB-1: Matten-Stückzahl wie bei den Stäben' });
  const ds20 = mt({ laengs: { ds: 20, e: 600 } });
  ub.push({ ok: ds20.includes('Ø 20 mm – möglich sind 4 bis 16 mm') && ds20.includes('Abstand 600 mm – möglich sind 50 bis 500 mm'), text: 'TB-3: Grenzen als «möglich sind …»' });
  const kurz = mt({ L: 1, B: 2300, biegung: { stab: 'laengs', schenkel: [{ L: 50, A: 150 }, { L: 2000, A: 0 }] } });
  ub.push({ ok: kurz.includes('Zu kurz für Ø 8 mm mit Biegerolle d3 = 3.2 cm (RL 3.2, Tabelle 1): Schenkel 1: 5 cm (mind. 7 cm) – Schenkel verlängern.'), text: 'TB-5/TB-6: Mindestschenkel der Matte mit Einheit, Quelle und Handlung' });
  ub.push({ ok: kurz.includes('Knick 1: 150° – über 135°') && !/Mattenbieger|dem Werk/.test(kurz) && kurz.includes('mit dem Mattenlieferanten klären'), text: 'TB-7/TB-9: Knick mit Nummer und Winkel, ein Wort für das Gegenüber' });
  const lang = mt({ L: 1, biegung: { stab: 'laengs', schenkel: [{ L: 15000, A: 90 }, { L: 6000, A: 0 }] } });
  ub.push({ ok: lang.includes('Summe der Schenkel 2100 cm: höchstens 2000 cm – Schenkel kürzen.'), text: `TB-4: zu lange gebogene Matte (${lang})` });
  ub.push({ ok: /Stand 2021–2026/.test(MATTEN_QUELLE), text: 'TB-29: Quelle der Lagermatten mit Stand' });
  ub.push({ ok: mui.includes('Noch keine Matten – Lagermatte oder Listenmatte wählen') && mui.includes("'Zuschnitt' : 'Zuschnitte'") && mui.includes('neu in Revision ') && app.includes('neu in Revision '), text: 'TB-10/TB-11/TB-13: kein «links», «Zuschnitte», «Revision b»' });
  ub.push({ ok: app.includes('badFieldText(bad)') && mui.includes('badFieldText(bad)') && !/Das rot markierte Feld/.test(app + mui), text: 'TA-13/TB-12: rot markiertes Feld wird mit Namen und Wert gemeldet' });
  ub.push({ ok: !app.includes('Position(en)') && app.includes("Position${state.clip.positions.length === 1 ? '' : 'en'} kopiert"), text: 'TA-37/TB-18: «1 Position» / «3 Positionen» kopiert' });
  ub.push({ ok: !/Betonstahlliste einfügen|Leere Betonstahlliste/.test(app + page) && page.includes('Leere Stabliste'), text: 'TA-33/TB-17: Bedienung sagt «Stabliste»' });
  ub.push({ ok: !/Lieblingsformen/.test(app + page), text: 'TA-35: «Favoriten» statt «Lieblingsformen»' });
  ub.push({ ok: app.includes('Beispielprojekt laden') && page.includes('schon abgegebenen Liste') && page.includes('(Aufbau wie RL Anhang A)') && page.includes('Stabzahlen aus dem Mattengewicht'), text: 'TA-32/TA-34/TA-36/TB-8: Beschriftungen' });
  ub.push({ ok: page.includes('7Ø (RL 3.1.2). d1 = 15Ø. d2 = 6Ø bis Ø 20, 8Ø bis Ø 30, darüber 10Ø – nicht in der RL 2025'), text: 'TA-14: Tooltip «Rolle» erklärt d2 und nennt die Quelle' });
  ub.push({ ok: page.includes('im Druck «Zusammenfassung der Betonstahlliste»') && page.includes('im Druck «Zusammenfassung der Mattenliste»'), text: 'TA-41: Hilfe nennt den Namen im Druck' });
  ub.push({ ok: app.includes('höchstens ${TEMPLATES_MAX} Vorlagen – zuerst eine entfernen') && app.includes('zu gross (höchstens rund 3 MB)'), text: 'TB-15: Vorlage nicht übernommen – Grenze und Handlung' });
  ub.push({ ok: app.includes('Projekte (${EXT_LIST}) über «Öffnen» laden') && app.includes("return `am ${new Date(at).toLocaleDateString('de-CH')}`"), text: 'TB-16/TB-20: «Projekte (.eisenliste)», «geändert am …»' });
  ub.push({ ok: app.includes('Masse als Text «') && app.includes('nicht lesbar'), text: 'TB-27: ungültige «Masse als Text» nennt den Text' });
  const tooLong = parseQuickLine('2 Ø12 2500-15');
  const d7 = parseQuickLine('2 Ø7 45-15');
  ub.push({ ok: tooLong.error === 'Schenkel 1: 2500 cm – höchstens 2000 cm.' && app.includes('cm – höchstens ${LIMITS.laenge / 10} cm.'), text: `TB-28: zu langer Schenkel mit Nummer und Wert (${tooLong.error})` });
  ub.push({ ok: d7.error && d7.error.startsWith('Ø 7 mm ist kein Stab-Ø – möglich sind 6, 8,'), text: `TB-25: ${d7.error}` });
  ub.push({ ok: JSON.stringify(tsvToPositions('').errors) === '["Tabelle leer"]', text: 'TB-24: leere Tabelle ohne doppelten Punkt' });
  ub.push({ ok: start.includes("${list.length === 1 ? 'Projekt' : 'Projekte'}") && start.includes(' kB`') && !start.includes(' KB`'), text: 'TB-22/TB-23: «1 Projekt», «kB» (dezimal)' });
  const bp = renderPrint(modelWith([pos([{ L: 400, A: 90 }, { L: 600, A: 0 }])]));
  const pm = createModel();
  pm.projekt.listen[0].art = 'matten';
  pm.projekt.listen[0].matten = [createMatte({ pos: 1, stk: 2 })];
  const mp = renderPrint(pm);
  ub.push({ ok: bp.includes('<th>Stk.</th>') && !bp.includes('<th>Anzahl</th>') && mp.includes('<th>Stk.</th>') && !mp.includes('<th>Anzahl</th>'), text: 'TA-40: Druck «Stk.» wie App und Excel' });
  ub.push({ ok: bp.includes('Biegerolle d3 (RL 3.1.2)') && bp.includes('(RL 4.2.1)') && mp.includes('Mattenliste (RL 4.2.3)') && mp.includes('kg/Stk.'), text: 'TA-27/TA-28/TA-29/TA-38: Fusszeilen im Quellenformat, «kg/Stk.»' });

  return [{ title: 'Textprüfung 23.12.2026: falsche Texte', checks }, { title: 'Textprüfung 23.12.2026: Excel-Vorlagen', checks: xl }, { title: 'Textprüfung 23.12.2026: übrige Texte', checks: ub }];
}
