// Tests Eingabehilfen (Rechnung, Verteilung, Masse als Text) und Beispielliste
import { evalExpr, isExpression, barsFromSpacing, parseFormText, applyFormText, parseQuickLine, formTextFull, positionsToTsv, tsvToPositions, parseTable, stkCheck, stkFieldText, spacingFromFields, legLengthCheck, accessoryHeight, angleCheck } from './inputs.js';
import { draftKey, draftPending } from './library.js';
import { exampleModel } from './example.js';
import { checkPosition, cleanLegs, legRoll } from './rebar-core.js';
import { listToCsv } from './csv.js';
import { nextRevIndex } from './revision.js';
import { revisionState } from './revision.js';
import { TEMPLATES, templateById, toSchenkel, defaultParams } from './shapes.js';
import { sanitizeModel } from './model.js';

const isNode = typeof process !== 'undefined' && process.versions && process.versions.node;
async function source(path) {
  if (isNode) {
    const { readFileSync } = await import('node:fs');
    return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  }
  return (await fetch(path, { cache: 'no-store' })).text();
}

export async function testGroups() {
  const checks = [];
  checks.push({ ok: evalExpr('2×14+3') === 31 && evalExpr('4*12') === 48 && evalExpr('(3+2)x8') === 40 && evalExpr('2,5 · 4') === 10 && evalExpr(' 12 ') === 12 && evalExpr('20/4-1') === 4, text: 'Rechnung: 2×14+3 = 31, 4*12, (3+2)x8, 2,5·4, 20/4−1' });
  checks.push({ ok: evalExpr('') === null && Number.isNaN(evalExpr('2+')) && Number.isNaN(evalExpr('alert(1)')) && Number.isNaN(evalExpr('1/0')) && Number.isNaN(evalExpr('(2')), text: 'leer = null; Unvollständiges, Text und Division durch 0 ungültig (kein eval)' });
  checks.push({ ok: isExpression('2×14') && isExpression('4*3') && !isExpression('12') && !isExpression('-3'), text: 'Rechnung erkannt, blosse Zahl nicht' });

  const v = barsFromSpacing(6400, 150);
  checks.push({ ok: v.gaps === 43 && v.each === 44 && v.total === 44 && Math.abs(v.real - 148.84) < 0.01, text: `Verteilung 6.40 m, e = 15 cm: 43 Abstände + 1 = 44 Stk. (tatsächlich ${(v.real / 10).toFixed(1)} cm)` });
  checks.push({ ok: barsFromSpacing(6000, 150).each === 41 && barsFromSpacing(6000, 150, { ends: false }).each === 40 && barsFromSpacing(6400, 150, { times: 3 }).total === 132 && barsFromSpacing(0, 150) === null, text: 'genau aufgehend 41 Stk. bzw. 40 ohne Randstab; × 3 Felder = 132; ohne Länge nichts' });

  const p = parseFormText('45-15-54-50');
  checks.push({ ok: p.length === 4 && p[0].L === 450 && p[3].L === 500 && p.every((x) => x.A === null), text: 'Text «45-15-54-50» → 4 Schenkel in mm, ohne Winkel' });
  const pa = parseFormText('45/90-15/-90 54,5/135; 50');
  checks.push({ ok: pa.length === 4 && pa[1].A === -90 && pa[2].L === 545 && pa[2].A === 135, text: 'Winkel nach «/» (auch negativ), Trenner «-», Leerzeichen, «;», Dezimalkomma' });
  checks.push({ ok: parseFormText('45-x') === null && parseFormText('45/200') === null && parseFormText('') === null, text: 'Ungültiges abgelehnt (Buchstaben, Winkel über 180°)' });

  const tpl = templateById('u');
  const uForm = { vorlage: 'u', params: defaultParams(tpl), schenkel: toSchenkel(tpl, defaultParams(tpl)) };
  uForm.schenkel[1].R = 'd1';
  const same = applyFormText(uForm, '60-35-60');
  checks.push({ ok: same.vorlage === 'u' && same.params.A === 600 && same.params.B === 350 && same.schenkel[0].A === 90 && same.schenkel[1].R === 'd1', text: 'U-Bügel als Text 60-35-60: Vorlage bleibt, Winkel und Biegerolle bleiben' });
  const free = applyFormText(uForm, '60-35-60-20');
  checks.push({ ok: free.vorlage === null && free.schenkel.length === 4 && free.schenkel[2].A === 90 && free.schenkel[3].A === 0, text: 'mehr Schenkel als die Vorlage: freie Form, neuer Winkel 90°, letzter 0' });
  const z = applyFormText(uForm, '30/90-40/-90-30');
  checks.push({ ok: z.vorlage === 'z' && z.params.B === 400 && z.schenkel[1].A === -90, text: 'Winkel im Text ändern die Form: Z statt U – die passende Palettenform wird erkannt' });
  checks.push({ ok: applyFormText({ vorlage: null, params: null, schenkel: [] }, '620').vorlage === 'gerade' && applyFormText({ vorlage: null, params: null, schenkel: [] }, '30/-90-40/90-30').vorlage === 'kroepfung' && applyFormText({ vorlage: null, params: null, schenkel: [] }, '30/60-40/60-30').vorlage === null, text: 'eine Zahl = gerader Stab; gespiegelte Z = Kröpfung mit 90°; ohne passende Form frei' });

  // Beispielliste: alle Formen, keine Warnungen, Revision a mit Änderung
  const ex = exampleModel({ today: '01.12.2026' });
  const l = ex.projekt.listen[0];
  const used = new Set(l.positionen.map((x) => x.form.vorlage).filter(Boolean));
  checks.push({ ok: TEMPLATES.every((t) => used.has(t.id)) && l.positionen.some((x) => !x.form.vorlage), text: `Beispielliste: alle ${TEMPLATES.length} Formen der Palette und eine freie Form` });
  const warns = l.positionen.flatMap((x) => checkPosition(x, { fromPalette: Boolean(x.form.vorlage) }).filter((m) => m.level !== 'hint').map((m) => `${x.pos}: ${m.text}`));
  checks.push({ ok: warns.length === 0, text: `Beispielliste ohne Warnungen${warns.length ? ` (${warns.join(' | ')})` : ''}` });
  checks.push({ ok: l.positionen.some((x) => x.rolle === 'd1') && l.positionen.some((x) => x.form.schenkel.some((s) => s.R)) && l.zubehoer.length === 2 && l.revisionen.length === 1 && revisionState(l).marks.size === 2, text: 'Beispielliste: Biegerolle d1, Rolle je Biegung, Distanzkörbe, Revision a mit zwei markierten Positionen' });
  checks.push({ ok: JSON.stringify(sanitizeModel(JSON.parse(JSON.stringify(ex)))) === JSON.stringify(ex), text: 'Beispielliste ist schon bereinigt (Speichern und Öffnen ändert nichts)' });
  // Schnelleingabe
  const d = { stk: 2, ds: 10, rolle: 'd3' };
  const q1 = parseQuickLine('4 Ø12 45/90-15/-90-50 untere Lage', d).position;
  checks.push({ ok: q1.stk === 4 && q1.ds === 12 && q1.form.vorlage === 'z' && q1.bemerkung === 'untere Lage', text: 'Schnelleingabe «4 Ø12 45/90-15/-90-50 untere Lage»: 4 Stk., Ø 12, Z-Form, Bemerkung' });
  const q2 = parseQuickLine('2×14 d8 d1 100-40 Rand', d).position;
  checks.push({ ok: q2.stk === 28 && q2.ds === 8 && q2.rolle === 'd1' && q2.form.vorlage === 'winkel90' && q2.bemerkung === 'Rand', text: 'Schnelleingabe mit Rechnung 2×14, «d8» als Ø, «d1» als Rolle' });
  const q3 = parseQuickLine('620', d).position;
  checks.push({ ok: q3.stk === 2 && q3.ds === 10 && q3.form.vorlage === 'gerade' && q3.form.schenkel[0].L === 6200, text: 'nur «620»: gerader Stab, Stk. und Ø aus dem Editor' });
  checks.push({ ok: Boolean(parseQuickLine('6 Ø12 Rand oben', d).error) && Boolean(parseQuickLine('', d).error), text: 'ohne Masse: Meldung statt Position' });
  // Kopieren und Einfügen als Tabelle
  const legs = [{ L: 450, A: 90 }, { L: 150, A: -90 }, { L: 540, A: 0 }];
  checks.push({ ok: formTextFull(legs) === '45/90-15/-90-54' && formTextFull([{ L: 6200, A: 0 }]) === '620', text: 'Form als Text mit Winkeln: 45/90-15/-90-54' });
  const tsv = positionsToTsv([{ pos: 1, stk: 4, ds: 12, rolle: 'd1', form: { schenkel: legs }, bemerkung: 'a\tb' }, { pos: 2, stk: 6, ds: 10, rolle: 120, form: { schenkel: [{ L: 3000, A: 0 }] }, bemerkung: '' }]);
  const back = tsvToPositions(tsv);
  checks.push({ ok: back.errors.length === 0 && back.positions.length === 2 && back.positions[0].stk === 4 && back.positions[0].rolle === 'd1' && back.positions[0].form.vorlage === 'z' && back.positions[1].rolle === 120 && back.positions[1].form.vorlage === 'gerade', text: 'Tabelle hin und zurück: Stk., Ø, Form, Rolle (auch eigener Ø) bleiben' });
  const xl = tsvToPositions('Bemerkung;Form;Stk.;Ø mm\nunten;100-40;8;14\nkaputt;x-y;2;10');
  checks.push({ ok: xl.positions.length === 1 && xl.positions[0].stk === 8 && xl.positions[0].ds === 14 && xl.positions[0].bemerkung === 'unten' && xl.errors.length === 1, text: 'Tabelle aus Excel (Semikolon, andere Spaltenfolge): Spalten nach Namen, unlesbare Zeile gemeldet' });
  // Prüfrunde 01.12.: Einfügen verfälscht nichts mehr still
  const shape = (p) => JSON.stringify([p.stk, p.ds, p.bemerkung || '', cleanLegs(p.form.schenkel).map((s, i, a) => [s.L, i < a.length - 1 ? s.A : 0, i < a.length - 1 && Math.abs(s.A) >= 0.5 ? String(legRoll(s, p.rolle)) : ''])]);
  const csvBack = tsvToPositions(listToCsv(ex));
  const bad = l.positionen.filter((p, i) => !csvBack.positions[i] || shape(p) !== shape(csvBack.positions[i])).map((p) => p.pos);
  checks.push({ ok: csvBack.errors.length === 0 && csvBack.positions.length === l.positionen.length && bad.length === 0, text: `eigene CSV wieder eingefügt: Formen mit Winkeln, Biegerollen je Biegung, Bemerkungen gleich${bad.length ? ` (anders: Pos. ${bad.join(', ')})` : ''}` });
  const tsvBack = tsvToPositions(positionsToTsv(l.positionen));
  checks.push({ ok: tsvBack.errors.length === 0 && l.positionen.every((p, i) => shape(p) === shape(tsvBack.positions[i])), text: 'kopierte Tabelle in einem anderen Programm wieder eingefügt: gleiche Formen und Biegerollen' });
  const t = parseTable('A;"x;y";"Zeile1\nZeile2"\r\nB;"sagt ""hallo""";\n\nC;1;2');
  checks.push({ ok: t.sep === ';' && t.rows.length === 3 && t.rows[0].cells[1] === 'x;y' && t.rows[0].cells[2] === 'Zeile1\nZeile2' && t.rows[1].cells[1] === 'sagt "hallo"' && t.rows[1].line === 3 && t.rows[2].line === 5, text: 'Tabellen-Text wie Excel: «;» in Anführungszeichen, «""», Zeilenumbruch in der Zelle, Zeilennummern' });
  const heads = ['Stück\t⌀\tForm\tBem.\n7\t16\t100-40\tRand', 'Anz.\t∅ mm\tMasse\n7\t16\t100-40', '"Ø\nmm"\tStk.\tForm\n16\t7\t100-40'].map((x) => tsvToPositions(x).positions[0]);
  checks.push({ ok: heads.every((p) => p && p.stk === 7 && p.ds === 16) && heads[0].bemerkung === 'Rand', text: 'Kopf «Stück», «Anz.», «⌀», «∅ mm», «Ø↵mm» aus Excel, «Bem.» erkannt' });
  const noDs = tsvToPositions('Stk.\tForm\n7\t100-40');
  checks.push({ ok: noDs.positions.length === 0 && /Ø/.test(noDs.errors[0]), text: `Kopfzeile ohne Ø-Spalte: Meldung statt still Ø 10 («${noDs.errors[0]}»)` });
  const vals = tsvToPositions('Stk.\tØ\tForm\nabc\t12\t100\n4\t99\t100\n4\t12\t100\n4\t12\t5000');
  checks.push({ ok: vals.positions.length === 1 && vals.errors.length === 3, text: 'Stk. «abc», Ø 99 und Schenkel über 20 m werden gemeldet, nicht still ersetzt' });
  const titled = tsvToPositions('Eisenliste Bodenplatte\nPos.\tStk.\tØ\tForm\n1\t4\t12\t45-15-45');
  checks.push({ ok: titled.positions.length === 1 && titled.errors.length === 0 && titled.warnings.length === 1, text: 'Titelzeile vor dem Kopf fällt weg; Form mit 3 Schenkeln ohne Winkel gibt einen Hinweis' });
  // ohne Kopf: Anordnung nach dem Inhalt, auch wenn oben nur gerade Stäbe stehen
  const bare = tsvToPositions('4\t12\t1200\n6\t10\t45-15-45\td3\tRand');
  const barePos = tsvToPositions('1\t4\t12\t1200\n2\t6\t10\t45/90-15/90-45');
  checks.push({ ok: bare.errors.length === 0 && bare.positions.length === 2 && bare.positions[0].stk === 4 && bare.positions[0].ds === 12 && bare.positions[0].form.schenkel[0].L === 12000 && bare.positions[1].bemerkung === 'Rand'
    && barePos.errors.length === 0 && barePos.positions.length === 2 && barePos.positions[0].stk === 4 && barePos.positions[1].ds === 10, text: 'ohne Kopfzeile: «Stk. Ø Form» und «Pos. Stk. Ø Form» nach dem Inhalt erkannt, auch mit geradem Stab in der ersten Zeile' });
  // Schnelleingabe: Unklares wird gemeldet
  const qq = (s) => parseQuickLine(s, d);
  const a1 = qq('4 12 45-15-54').position;
  const a2 = qq('4 ⌀12 300').position;
  const a3 = qq('4 d 12 45-15').position;
  const a4 = qq('Ø12 4 45-15').position;
  const a5 = qq('4 Ø12 45 - 15 - 54').position;
  const a6 = qq('4 Stk Ø12 300 Rand').position;
  checks.push({ ok: a1.ds === 12 && a1.form.schenkel.length === 3 && a2.ds === 12 && a3.ds === 12 && a3.form.schenkel.length === 2 && a4.stk === 4 && a4.ds === 12 && a5.form.schenkel.length === 3 && a6.stk === 4 && a6.ds === 12 && a6.bemerkung === 'Rand', text: 'Schnelleingabe: «4 12 45-15-54», «⌀12», «d 12», «Ø12 4 …», «45 - 15 - 54», «4 Stk Ø12»' });
  const a7 = qq('4 Ø12 ⌀160 100-40').position;
  checks.push({ ok: a7.rolle === 160 && qq('620 Rand').position.form.schenkel[0].L === 6200, text: 'Schnelleingabe: «⌀160» nach dem Ø = eigene Biegerolle; «620 Rand» = Stab 620 cm mit Bemerkung' });
  const errs = ['4 Ø99 100', '0 Ø12 100', '4×0 Ø12 100', '200000 Ø12 100', '4 Ø12 100000', '4 Ø11 100', '4 Ø12 100 45-15'].map((s) => qq(s).error);
  checks.push({ ok: errs.every(Boolean), text: `Schnelleingabe meldet Ø 99, Stk. 0, 4×0, 200000 Stk., Schenkel 1000 m, Ø 11, zwei Massangaben${errs.some((e) => !e) ? ` (ohne Meldung: ${errs.map((e, i) => (e ? '' : i)).join(' ')})` : ''}` });
  checks.push({ ok: Number.isNaN(evalExpr('2 3')) && evalExpr('2 × 3') === 6, text: 'Rechnung «2 3» ungültig (früher 23), «2 × 3» = 6' });
  checks.push({ ok: nextRevIndex('az') === 'ba' && nextRevIndex('Z') === 'AA' && nextRevIndex('zz') === 'aaa' && nextRevIndex('Az') === 'a', text: 'Revisionsindex az → ba, Z → AA, zz → aaa' });
  return [{ title: 'Eingabehilfen und Beispielliste', checks }, ...rechnungspruefung(), ...(await abnahmeAr())];
}

// Rechnungsprüfung 23.12.2026: Stk.-Feld (RB-1), Verteilung (RB-2), ungültige Eingabe nach dem Neuladen (RB-3)
function rechnungspruefung() {
  const groups = [];
  {
    const checks = [];
    const bad = ['2,5', '1,500', '1.500', '.5', '10/3', '0.000001'].map((t) => [t, stkCheck(t)]);
    checks.push({ ok: bad.every(([, c]) => c.value === null && c.error.includes('keine ganze Zahl')), text: `Stk. «2,5», «1,500», «.5», «10/3», «0.000001»: Meldung «… ist keine ganze Zahl», kein Wert (${bad.map(([t, c]) => `${t} → ${c.value ?? c.error}`).join(' | ')})` });
    checks.push({ ok: stkCheck('2,5').error.startsWith('Stk. «2,5» ist keine ganze Zahl') && stkCheck('10/3').error.includes('(= 3.333)'), text: 'Meldung nennt Feld und Wert (wie der Tabellen-Import), bei einer Rechnung auch das Ergebnis' });
    checks.push({ ok: stkCheck('2×14+3').value === 31 && stkCheck('0.1*30').value === 3 && stkCheck('12÷4').value === 3 && stkCheck('0').value === 0 && stkCheck('').value === null && stkCheck('').error === '', text: 'gültig: 2×14+3 = 31, 0.1×30 = 3 (Rundungsrest), 12÷4 = 3, 0; leer = kein Wert ohne Meldung' });
    const neg = stkCheck('-5');
    checks.push({ ok: neg.value === null && neg.error.includes('«−5»') && stkCheck('12a').error.includes('«12a» ist keine gültige Zahl') && stkCheck('100000').error.includes('Höchstzahl 99999'), text: `Stk. «−5» (echtes Minus), «12a», «100000» (über der Höchstzahl, nicht still gekappt): Meldung (${neg.error})` });
    checks.push({ ok: stkCheck('2,5', { label: 'Zubehör Stk.' }).error.startsWith('Zubehör Stk. «2,5»'), text: 'Feldname in der Meldung wählbar (Zubehör)' });
    groups.push({ title: 'Stk.-Feld: keine stille Rundung (RB-1)', checks });
  }
  {
    const checks = [];
    const f = (o) => spacingFromFields({ laenge: '6.40', abstand: '15', mal: '1', ds: 12, ...o });
    checks.push({ ok: f({}).r.total === 44 && f({ mal: '3' }).r.total === 132 && f({ mal: '' }).r.total === 44 && f({}).error === '', text: 'Verteilung 6.40 m, e = 15 cm: 44 Stk., × 3 Felder 132, Felder leer = 1' });
    const mal = ['0', '-5', '12a', '2,5'].map((m) => [m, f({ mal: m })]);
    checks.push({ ok: mal.every(([, r]) => r.r === null && r.errors.mal && r.error === r.errors.mal), text: `Felder/Lagen 0, −5, «12a», «2,5»: kein Ergebnis, Meldung am Feld (${mal.map(([m, r]) => `${m}: ${r.r ? r.r.total : r.errors.mal}`).join(' | ')})` });
    const tiny = f({ abstand: '0.000001' });
    const tinyNoDs = f({ abstand: '0.000001', ds: 0 });
    checks.push({ ok: tiny.r === null && tiny.errors.abstand.includes('kleiner als der Stab') && tinyNoDs.r === null && tinyNoDs.errors.abstand.includes('Höchstzahl 99999'), text: `Abstand 0.000001 cm: kein Wert (früher 640 000 001 Stk., in der Liste still 99 999) – ${tinyNoDs.errors.abstand}` });
    const ab = ['0', '-5', '12a'].map((e) => f({ abstand: e }));
    checks.push({ ok: ab.every((r) => r.r === null && r.errors.abstand) && f({ laenge: '0' }).errors.laenge && f({ laenge: 'x' }).errors.laenge, text: 'Abstand 0, −5, «12a» und Verteillänge 0, «x»: Meldung am Feld' });
    checks.push({ ok: barsFromSpacing(6400, 150, { times: 2.5 }) === null && barsFromSpacing(6400, 150, { times: 0 }) === null, text: 'barsFromSpacing: Felder 2.5 oder 0 ergeben kein Ergebnis (nicht still 3 bzw. 1)' });
    groups.push({ title: 'Verteilung: Felder und Höchstzahl (RB-2)', checks });
  }
  {
    const checks = [];
    const draft = { pos: null, stk: 12, ds: 12, rolle: 'd3', form: { vorlage: null, params: null, schenkel: [{ L: 3000, A: 0 }] }, bemerkung: '', stkText: '12a' };
    const reloaded = JSON.parse(JSON.stringify(draft)); // so steht der Entwurf nach dem Neuladen im Satz
    const field = stkFieldText(reloaded);
    checks.push({ ok: field.text === '12a' && field.error.includes('«12a»'), text: `nach dem Neuladen: Stk.-Feld zeigt «12a» rot mit Meldung, nicht still den alten Wert 12 (${field.text} · ${field.error})` });
    const plainDraft = { ...draft };
    delete plainDraft.stkText;
    checks.push({ ok: stkFieldText(plainDraft).text === '12' && stkFieldText(plainDraft).error === '' && stkFieldText({ ...draft, stkText: '14' }).text === '12', text: 'ohne ungültige Eingabe: der Wert des Entwurfs' });
    const model = { projekt: { listen: [{ art: 'staebe', positionen: [] }] } };
    checks.push({ ok: draftKey(draft) !== draftKey(plainDraft) && draftKey(plainDraft) === JSON.stringify([null, 12, 12, 'd3', [{ L: 3000, A: 0 }], '']) && draftPending({ model, draft: reloaded, draftBase: draftKey(plainDraft) }), text: 'ungültige Eingabe zählt als ungespeicherte Änderung im Entwurf (Rückfrage, Sichern); Vergleichsform sonst unverändert' });
    groups.push({ title: 'Stk.-Feld nach dem Neuladen (RB-3)', checks });
  }
  {
    // RB-8 Zubehör, RB-12 Schenkeltabelle: ungültig ist rot mit Meldung (Wert und Grund), nicht still 0
    const checks = [];
    const acc = [stkCheck('12a', { label: 'Zubehör Stk.' }), stkCheck('-5', { label: 'Zubehör Stk.' }), accessoryHeight('12a'), accessoryHeight('-5'), accessoryHeight('600')];
    checks.push({ ok: acc.every((c) => c.error && [c.value, c.mm].every((x) => x === null || x === undefined)) && acc[0].error.includes('«12a»') && acc[1].error.includes('«−5» ist negativ') && acc[4].error.includes('500 cm'), text: `Zubehör Stk. «12a», «−5», Höhe «12a», «−5», «600» cm: Meldung, kein Wert (${acc.map((c) => c.error.split(' – ')[0]).join(' | ')})` });
    checks.push({ ok: accessoryHeight('').mm === 0 && accessoryHeight('45').mm === 450 && accessoryHeight('4,5').mm === 45 && accessoryHeight('0').mm === 0, text: 'Zubehör Höhe: leer = keine Höhe, 45 cm, 4,5 cm, 0' });
    const legs = ['-5', '0', '0.000001', '0,04'].map((x) => legLengthCheck(x, 2));
    checks.push({ ok: legs.every((c) => c.mm === null && c.error.startsWith('Schenkel 2: Länge «') && c.error.includes('nicht grösser als 0')) && legs[0].error.includes('«−5»'), text: `Schenkeltabelle «−5», «0», «0.000001», «0,04»: rot mit Wert und Grund statt still 0 mm und «Länge fehlt» (${legs[0].error})` });
    checks.push({ ok: legLengthCheck('45', 1).mm === 450 && legLengthCheck('0.1', 1).mm === 1 && legLengthCheck('12a', 1).error.includes('«12a»') && legLengthCheck('', 1).error.includes('Länge fehlt') && legLengthCheck('2001', 1).error.includes('2000 cm'), text: 'Schenkeltabelle: 45 cm, 0.1 cm gültig; «12a», leer, über 2000 cm mit Meldung' });
    groups.push({ title: 'Zubehör und Schenkeltabelle: nicht still 0 (RB-8, RB-12)', checks });
  }
  return groups;
}

// Abnahme AR-2, AR-3, AR-5, AR-6 (23.12.2026): Schnelleingabe, Winkelfelder, Masse und Stk. beim Einfügen – ungültige
// Werte werden mit Feld, Wert und Grund gemeldet, nie still ersetzt
async function abnahmeAr() {
  const groups = [];
  const d = { stk: 2, ds: 10, rolle: 'd3' };
  const qq = (t) => parseQuickLine(t, d);
  {
    // AR-2: eine Zahl an der Stelle der Stückzahl wird nicht still zur Bemerkung (mit Stk. aus dem Editor)
    const checks = [];
    const bad = ['-5 Ø12 300', '−5 Ø12 300', '- 5 Ø12 300', '12a Ø12 300', '1e400 Ø12 300', '12. Ø12 300', 'Ø12 12a 300'].map((t) => [t, qq(t)]);
    checks.push({ ok: bad.every(([, r]) => !r.position && r.error && r.error.startsWith('Stk. «')), text: `Schnelleingabe «-5 …», «−5 …», «- 5 …», «12a …», «1e400 …», «12. …», «Ø12 12a 300»: Meldung, keine Position (${bad.map(([t, r]) => `${t} → ${r.error || JSON.stringify(r.position)}`).join(' | ')})` });
    checks.push({ ok: qq('-5 Ø12 300').error === 'Stk. «−5» ist negativ – eine ganze Zahl ab 0 eingeben.' && qq('- 5 Ø12 300').error === qq('-5 Ø12 300').error && qq('12a Ø12 300').error.startsWith('Stk. «12a» ist keine gültige Zahl') && qq('1e400 Ø12 300').error.startsWith('Stk. «1e400» ist keine gültige Zahl'), text: `Wortlaut wie das Stk.-Feld (stkCheck): ${qq('- 5 Ø12 300').error}` });
    const ok = {
      '4 Ø12 300': (p) => p.stk === 4 && p.ds === 12 && p.form.schenkel[0].L === 3000 && p.bemerkung === '',
      '4 Stk Ø12 45-15-54 untere Lage': (p) => p.stk === 4 && p.ds === 12 && p.form.schenkel.length === 3 && p.bemerkung === 'untere Lage',
      '2×3 Ø12 300': (p) => p.stk === 6 && p.ds === 12,
      '4 12 45-15-54': (p) => p.stk === 4 && p.ds === 12 && p.form.schenkel.length === 3,
      '+5 Ø12 300': (p) => p.stk === 5,
      '4x Ø12 300': (p) => p.stk === 4,
      '4 Ø12 45-15-54 Lage 2 und 3': (p) => p.stk === 4 && p.bemerkung === 'Lage 2 und 3',
      '4 Ø12 300 Rand 2 Stück': (p) => p.stk === 4 && p.form.schenkel[0].L === 3000 && p.bemerkung === 'Rand 2 Stück',
      '620 Rand': (p) => p.stk === 2 && p.form.schenkel[0].L === 6200 && p.bemerkung === 'Rand',
    };
    const wrong = Object.entries(ok).filter(([t, test]) => { const r = qq(t); return !r.position || !test(r.position); }).map(([t]) => t);
    checks.push({ ok: wrong.length === 0, text: `gültige Eingaben unverändert (Stk., Ø, Masse, Bemerkung mit Zahlen hinter den Massen)${wrong.length ? ` – anders: ${wrong.join(' | ')}` : ''}` });
    checks.push({ ok: qq('2,5 Ø12 300').error.startsWith('«2,5» vor «Ø12»') && qq('0 Ø12 100').error.startsWith('Stk. «0» ungültig'), text: 'bisherige Meldungen «2,5 Ø12 300» und Stk. 0 bleiben' });
    // Ø nie still durch den Ø der Vorgaben ersetzt: «Ø12 -5 300» (wird zu «Ø12-5») und Bemerkung vorne («Rand 4 Ø12 300»)
    const dsBad = ['Ø12 -5 300', '4 Ø12-5 300', 'Rand 4 Ø12 300', 'Rand 4 300 Ø12'].map((t) => [t, qq(t)]);
    checks.push({ ok: dsBad.every(([, r]) => !r.position && r.error), text: `Schnelleingabe mit Ø an falscher Stelle: Meldung, kein Stab mit Vorgabe-Ø (${dsBad.map(([t, r]) => `${t} → ${r.error || JSON.stringify(r.position)}`).join(' | ')})` });
    const dsOk = qq('4 Ø12 300 Bügel wie Ø16');
    checks.push({ ok: Boolean(dsOk.position) && dsOk.position.ds === 12 && dsOk.position.bemerkung === 'Bügel wie Ø16', text: 'Ø in der Bemerkung hinter den Massen bleibt erlaubt, wenn der Ø vorne steht' });
    // Ä3-1: ohne Ø vorne (Ø aus dem Editor) bleibt ein Ø weiter hinten in der Bemerkung erlaubt
    const bemOk = { '6 120 Zulage zu Ø16': 'Zulage zu Ø16', '4 300 Stoss mit Ø12': 'Stoss mit Ø12', '8 45-15-54 wie Pos. 3 aber Ø14': 'wie Pos. 3 aber Ø14', '4 300 wie d3': 'wie d3' };
    const bemWrong = Object.entries(bemOk).filter(([t, b]) => { const r = qq(t); return !r.position || r.position.ds !== 10 || r.position.bemerkung !== b; }).map(([t]) => `${t} → ${qq(t).error || JSON.stringify(qq(t).position)}`);
    checks.push({ ok: bemWrong.length === 0, text: `Ø aus dem Editor, Ø in der Bemerkung hinter dem ersten Wort: Position wie bisher (Ä3-1)${bemWrong.length ? ` – anders: ${bemWrong.join(' | ')}` : ''}` });
    groups.push({ title: 'Schnelleingabe: Zahl vor Ø oder Massen (AR-2)', checks });
  }
  {
    // AR-5: ungültiges Mass mit Grund statt «Masse fehlen»
    const checks = [];
    const m = (t) => qq(t).error || '';
    checks.push({ ok: m('4 Ø12 0').startsWith('Masse «0» ungültig: Schenkel 1 ist 0 cm lang, nicht grösser als 0'), text: `«4 Ø12 0»: ${m('4 Ø12 0')}` });
    checks.push({ ok: m('4 Ø12 1e400').startsWith('Masse «1e400» ungültig: «1e400» ist keine Länge in cm'), text: `«4 Ø12 1e400»: ${m('4 Ø12 1e400')}` });
    checks.push({ ok: m('4 Ø12 45/200-30').startsWith('Masse «45/200-30» ungültig: der Winkel nach Schenkel 1 ist 200°, mehr als 180°') && m('4 Ø12 45/-200-30').includes('−200°'), text: `«4 Ø12 45/200-30»: ${m('4 Ø12 45/200-30')}` });
    checks.push({ ok: ['4 Ø12', '6 Ø12 Rand oben', '4 Ø12 45-', '4 Ø12 45/', '4 Ø12 Pos 3a'].every((t) => m(t).startsWith('Masse fehlen')), text: 'ohne Masse (auch «45-» noch am Tippen, Zahl erst in der Bemerkung): weiter «Masse fehlen»' });
    checks.push({ ok: m('4 Ø12 0 Rand 2').startsWith('Masse «0» ungültig') && m('45/200-30 Rand 2').startsWith('Masse «45/200-30» ungültig') && m('-5 0 Rand 2').startsWith('Stk. «−5» ist negativ'), text: `ungültiges Mass vor einer Bemerkung mit Zahl: Meldung statt still «2» als Mass (früher 2 cm, Bemerkung «0 Rand») – ${m('4 Ø12 0 Rand 2')}` });
    groups.push({ title: 'Schnelleingabe: ungültige Masse mit Grund (AR-5)', checks });
  }
  {
    // AR-6: Stk. beim Einfügen einer Tabelle mit Grund wie im Stk.-Feld, mit Zeilennummer
    const checks = [];
    const r = tsvToPositions('Stk.\tØ\tForm\n-5\t12\t100\n2,5\t12\t100\n100000\t12\t100\nabc\t12\t100\n\t12\t100\n4\t12\t100\n0\t12\t100');
    const want = ['Zeile 2: Stk. «−5» ist negativ', 'Zeile 3: Stk. «2,5» ist keine ganze Zahl', 'Zeile 4: Stk. «100000» ist mehr als die Höchstzahl 99999', 'Zeile 5: Stk. «abc» ist keine gültige Zahl', 'Zeile 6: Stk. fehlt'];
    checks.push({ ok: r.errors.length === want.length && want.every((w, k) => r.errors[k].startsWith(w)) && r.errors.every((e) => !e.endsWith('.')) && JSON.stringify(r.positions.map((p) => p.stk)) === '[4,0]', text: `Tabelle: Stk. «-5», «2,5», «100000», «abc», leer mit Zeile und Grund (ohne Schlusspunkt, das Einfügen setzt ihn); 4 und 0 gültig (${r.errors.join(' | ')})` });
    groups.push({ title: 'Tabelle einfügen: Stk. mit Grund (AR-6)', checks });
  }
  {
    // AR-3: Winkelfelder (Vorlage, Schenkeltabelle) kappen nicht still auf ±180°
    const checks = [];
    const a = ['200', '-200', '−200', '180.5'].map((t) => angleCheck(t, { label: 'Winkel α' }));
    checks.push({ ok: a.every((c) => c.value === null && c.error.includes('mehr als 180°') && c.error.includes('Gegenrichtung mit −')) && a[0].error === 'Winkel α «200°» ist mehr als 180° – höchstens 180° eingeben, die Gegenrichtung mit −.' && a[1].error.includes('«−200°»'), text: `Winkel 200, −200, 180.5: Meldung mit Feld, Wert und Grund, kein Wert (${a[0].error})` });
    checks.push({ ok: angleCheck('180').value === 180 && angleCheck('-180').value === -180 && angleCheck('45').value === 45 && angleCheck('0').value === 0 && angleCheck('-90').value === -90, text: 'gültig: 180, −180, 45, 0, −90' });
    checks.push({ ok: angleCheck('').error.includes('fehlt') && angleCheck('abc').error.includes('«abc» ist keine gültige Zahl') && angleCheck('100', { label: 'Winkel α', min: 0, max: 90 }).error.includes('ausserhalb von 0 bis 90°'), text: 'leer, «abc» und engere Grenzen einer Vorlage (min/max): Meldung statt still gekappt' });
    const app = await source('js/app.js');
    const legCall = 'angleCheck(el.value, { label: `Winkel nach Schenkel ${i + 1}` })';
    checks.push({ ok: !app.includes('Math.max(-180, Math.min(180, raw))') && app.includes('angleCheck(el.value, { label: def.label, min: def.min, max: def.max })') && app.includes(legCall) && (app.match(/el\.title = c\.error;/g) || []).length >= 2 && app.includes("angleCheck(text, { label: def.label, min: def.min, max: def.max })") /* seit E-2 (26.12.2026): Meldung über rohMeldung */, text: 'app.js: Vorlagen-Winkel und Schenkeltabelle prüfen mit angleCheck (rot, title mit Meldung, Entwurf bleibt), kein stilles Kappen mehr' });
    // Vorschau unter der Schnelleingabe: alles ausser «Masse fehlen» erscheint als Meldung (⚠)
    const preview = "r.error.startsWith('Masse fehlen') ? 'Masse fehlen noch (z. B. 45-15-54-50)' : `⚠ ${r.error}`";
    checks.push({ ok: app.includes(preview) && !qq('-5 Ø12 300').error.startsWith('Masse fehlen') && !qq('4 Ø12 0').error.startsWith('Masse fehlen'), text: 'Vorschau der Schnelleingabe zeigt die neuen Meldungen (AR-2, AR-5) mit ⚠, nicht «Masse fehlen noch»' });
    groups.push({ title: 'Winkelfelder: nicht still auf ±180° (AR-3)', checks });
  }
  return groups;
}
