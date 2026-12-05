// Tests Eingabehilfen (Rechnung, Verteilung, Masse als Text) und Beispielliste
import { evalExpr, isExpression, barsFromSpacing, parseFormText, applyFormText, parseQuickLine, formTextFull, positionsToTsv, tsvToPositions, parseTable } from './inputs.js';
import { exampleModel } from './example.js';
import { checkPosition, cleanLegs, legRoll } from './rebar-core.js';
import { listToCsv } from './csv.js';
import { nextRevIndex } from './revision.js';
import { revisionState } from './revision.js';
import { TEMPLATES, templateById, toSchenkel, defaultParams } from './shapes.js';
import { sanitizeModel } from './model.js';

export function testGroups() {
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
  return [{ title: 'Eingabehilfen und Beispielliste', checks }];
}
