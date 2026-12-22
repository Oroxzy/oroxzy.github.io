// Tests zu den Bausteinen des Lösungswegs (shared/steps.js), gleich in beiden Apps: Formeln mit mehreren Werten
// brechen nur zwischen den Werten um, die Nachweiszeile hält „0.50 < 1.0 ✓“ zusammen.
import { texParts, texPieces, proofTex, ratioText, step, relation, given, listText, subReq, subLim, sumRelation, roundingNote, roundingNoteHtml, approxMark, approxRewind, ROUNDING_NOTE, breakBeforeRelations, sumTitle, checkTitle, turn, momentTerm, equationTex, reactionTex, senseHtml, NO_HORIZONTAL, pivotSwitch } from './steps.js';
import { ceilMm, designDigits } from './beam-steps.js';
import { relationErrors } from './tests-beam.js';
import { fixed, parseNumber, numberIssue, neutralNumber, plain, grouped, indexName, indexParts, svgIndexText } from './format.js';
import { t, useLang } from './i18n.js';
import { evaluateEntries, summaryText, selfCheckFieldsHtml, withUnit } from './self-check.js';
import { termsBox } from './design-terms.js';
import { steelColumn, timberColumn, timberTension, TIMBER_COLUMN, tooSlender, slenderLast } from './column-check.js';
import { steelColumnSteps, timberColumnSteps, timberTensionSteps, bucklingCaption, axialProofItems } from './column-steps.js';
import { profileRecord } from './steel-sections.js';
import { proofItem, DEFLECTION_MISSING } from './beam-steps.js';
import { countText, candidateBox, beamListParts, columnListParts, tensionListParts, gradeOptions, EULER_CASES, lengthHead, WORDS, selectField, fitSelectTexts } from './design-form.js';

// Profil in cm wie in column-check.js (Name, Familie, Abmessungen in mm, Werte in cm)
const cmProfile = (name, family) => ({ n: name, f: family, ...profileRecord(name, 'cm') });
// TeX-Quelltexte (ohne KaTeX: <code>…</code>)
const texOf = (html) => [...String(html).matchAll(/<code>([^<]*)<\/code>/g)].map((m) => m[1].replace(/&amp;/g, '&')).join(' | ');

export function stepsChecks() {
  const checks = [];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // zwei Werte: am „,\qquad“ geteilt, das Komma bleibt links
  let p = texParts('M_{\\max} = 70.00\\,\\text{kNm}\\ \\ (x = 3.00\\,\\text{m}),\\qquad M_{\\min} = -40.00\\,\\text{kNm}');
  checks.push({ ok: same(p, ['M_{\\max} = 70.00\\,\\text{kNm}\\ \\ (x = 3.00\\,\\text{m}),', 'M_{\\min} = -40.00\\,\\text{kNm}']), text: `M_max und M_min je für sich (${p.length} Teile)` });

  // \allowbreak: ein Wert darf vor seinem Zusatz umbrechen („M_max = 70.00 kNm“ | „(x = 3.00 m)“); der Zusatz hängt
  // am Wert (glue, in tex() mit kleinem Abstand), Leerraum an der Bruchstelle fällt weg
  const mLine = 'M_{\\max} = 70.00\\,\\text{kNm}\\allowbreak\\ \\ (x = 3.00\\,\\text{m}),\\qquad M_{\\min} = -40.00\\,\\text{kNm}\\allowbreak\\ \\ (x = 6.00\\,\\text{m})';
  const pieces = texPieces(mLine);
  checks.push({
    ok: same(pieces, [
      { tex: 'M_{\\max} = 70.00\\,\\text{kNm}', glue: false }, { tex: '(x = 3.00\\,\\text{m}),', glue: true },
      { tex: 'M_{\\min} = -40.00\\,\\text{kNm}', glue: false }, { tex: '(x = 6.00\\,\\text{m})', glue: true },
    ]) && same(texParts(mLine), pieces.map((piece) => piece.tex)),
    text: `\\allowbreak: Wert und Stelle je für sich, die Stelle angehängt (${pieces.length} Teile)`,
  });
  checks.push({
    ok: texPieces('\\text{a\\allowbreak b}').length === 1 && texPieces('a\\allowbreakfoo').length === 1 && same(texPieces('a = 1\\allowbreak'), [{ tex: 'a = 1', glue: false }]),
    text: '\\allowbreak in Klammern, als Teil eines längeren Namens oder am Ende teilt nicht',
  });

  // fixed(): kaufmännisch, auch wo die Binärzahl knapp darunter liegt (1.005, 2.675), ohne bei grossen Beträgen die
  // letzte Stelle zu kippen (Prüfrunde: 1e9 kN · 6.30 m zeigte 6300000000.01)
  checks.push({
    ok: fixed(1.005, 2) === '1.01' && fixed(2.675, 2) === '2.68' && fixed(-2.675, 2) === '-2.68' && fixed(46.05, 1) === '46.1'
      && fixed(1e9 * 6.3, 2) === '6300000000.00' && fixed(123456789.125, 2) === '123456789.13' && fixed(-1e-4, 2) === '0.00',
    text: `fixed(): 1.005 → ${fixed(1.005, 2)}, 2.675 → ${fixed(2.675, 2)}, 1e9 · 6.3 → ${fixed(1e9 * 6.3, 2)}`,
  });

  // „=“ nur, wenn die gezeigten Zahlen genau das gezeigte Ergebnis ergeben, sonst „≈“
  checks.push({
    ok: relation(36.38 - 20.03, '16.34') === '\\approx' && relation(1.5 + 2.25, '3.75') === '=' && relation(-1e-4, '0.00') === '='
      && relation(10 / 3, '3.33') === '=' && relation(10 / 3, '3.3') === '=' && relation(3.336, '3.33') === '\\approx',
    text: 'relation(): 36.38 − 20.03 ≈ 16.34, 1.5 + 2.25 = 3.75, 10/3 = 3.33',
  });

  // Begriffe auch aus den Angaben (HTML): η_w beim Holzträger, f_c,90,d im Querdruck-Schritt
  const terms = termsBox(given('η<sub>w</sub> = 0.8 (Feuchteklasse 2), η<sub>t</sub> = 1.0') + given('f<sub>c,90,d</sub> = 1.80 N/mm² (Festwert SIA 265)'), new Set());
  const termNames = [...terms.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  checks.push({ ok: termNames.includes('ηw, ηt') && termNames.includes('fc,90,d') && !termNames.includes('η'), text: `Begriffe aus Angaben: ${termNames.join(', ')}` });

  // drei Werte (Querschnittswerte der Stütze)
  p = texParts('A = 78.08\\,\\text{cm}^{2}\\text{},\\qquad i_y = 8.54\\,\\text{cm},\\qquad i_z = 5.07\\,\\text{cm}');
  checks.push({ ok: p.length === 3 && p[2] === 'i_z = 5.07\\,\\text{cm}', text: 'A, i_y und i_z je für sich' });

  // \qquad in Klammern (z. B. in \text{…} oder einem Bruch) teilt nicht; ohne „,\qquad“ bleibt alles ganz
  p = texParts('\\underline{a = 1,\\qquad b = 2}');
  checks.push({ ok: p.length === 1, text: '„,\\qquad“ in geschweiften Klammern teilt nicht' });
  p = texParts('N_{K,Rd} = \\min(N_{K,Rd,y}, N_{K,Rd,z}) = 893.0\\quad (\\text{Knicken um z})');
  checks.push({ ok: p.length === 1, text: 'eine Formel ohne „,\\qquad“ bleibt ganz (auch mit \\quad)' });
  p = texParts('x = 1,\\qquadfoo');
  checks.push({ ok: p.length === 1, text: 'nur der Befehl \\qquad teilt, kein längerer Name' });

  // Nachweiszeile: Verhältnis, Vergleich und Haken in einer Gruppe (kein Umbruch vor „1.0“)
  const t = proofTex({ num: 850, den: 893, numName: 'N_d', denName: 'N_{K,Rd}' });
  checks.push({ ok: /= \{\\underline\{\\underline\{0\.95\}\} < 1\.0\\ \{\\color\{#15803d\}\\checkmark\}\}$/.test(t), text: `Nachweiszeile hält „0.95 < 1.0 ✓“ zusammen: ${t}` });

  // Nachweis knapp unter 1: strikt „< 1.0“ mit so vielen Stellen, dass die Zahl unter 1 bleibt (0.997, nicht 1.00 ≤)
  const near1 = proofTex({ num: 2136.3, den: 2142.9, numName: 'N_d', denName: 'N_{K,Rd}' });
  checks.push({ ok: ratioText(0.997) === '0.997' && ratioText(0.9999) === '0.9999' && ratioText(0.95) === '0.95' && ratioText(1.003) === '1.003' && near1.includes('0.997}} < 1.0'), text: `knapp unter 1: ${ratioText(0.997)} < 1.0 (Prüfrunde: HEB 240 S355, η = 0.997)` });

  // Trägernachweis: Zähler und Nenner mit so vielen Stellen, dass die gezeigte Division das gezeigte Verhältnis ergibt
  const small = proofItem('Biegung', 'M_d', 'M_{Rd}', 2.25, 2.72, 2.25 / 2.72);
  const defl = proofItem('Durchbiegung', 'w', 'w_{zul}', 79.7, 16.25, 79.7 / 16.25);
  const big = proofItem('Biegung', 'M_d', 'M_{Rd}', 45, 140.64, 45 / 140.64);
  checks.push({ ok: small.num === '2.25' && small.den === '2.72' && defl.num === '79.70' && defl.den === '16.25' && big.num === '45.0' && big.den === '140.6', text: `Nachweiszeilen gehen auf: ${small.num} / ${small.den} = 0.83, ${defl.num} / ${defl.den} = 4.90, ${big.num} / ${big.den} = 0.32` });
  // Widerstand im Nenner abgerundet wie im Schritt davor (dort M_Rd = 98.7, die Zeile zeigte 98.8; Prüfrunde 12.12.)
  const mDown = proofItem('Biegung', 'M_d', 'M_{Rd}', 45, 98.75, 45 / 98.75, 1, true);
  const vDown = proofItem('Schub', 'V_d', 'V_{Rd}', 30.04, 214.96, 30.04 / 214.96, 1, true);
  checks.push({ ok: mDown.den === '98.7' && vDown.den === '214.9' && proofItem('Biegung', 'M_d', 'M_{Rd}', 45, 98.75, 45 / 98.75).den === '98.8', text: `Widerstand in der Nachweiszeile abgerundet wie im Schritt: M_Rd ${mDown.num} / ${mDown.den}, V_Rd ${vDown.num} / ${vDown.den}` });
  // η knapp unter 1: Widerstand abgerundet, Einwirkung kaufmännisch gab selten „331.90 / 331.89 … ✓“; widersprechen
  // die gerundeten Zahlen dem Urteil, beide mit mehr Stellen (Entscheid vom 22.12.); ebenso gleiche Zahlen bei η > 1
  const closeRow = proofItem('Biegung', 'M_d', 'M_{Rd}', 331.895, 331.896, 331.895 / 331.896, 2, true);
  const [nearAx] = axialProofItems('', 'N_d', 'N_{K,Rd}', 331.895, 331.896, 331.895 / 331.896);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const against = [];
  for (let i = 0; i < 4000 && against.length < 3; i++) {
    const den = 0.3 + rnd() * 3000;
    const eta = i % 2 ? 0.995 + rnd() * 0.005 : 1 + 1e-7 + rnd() * 0.005;
    const rows = [proofItem('', 'a', 'b', den * eta, den, eta, 1, true), proofItem('', 'a', 'b', den * eta, den, eta, 2), axialProofItems('', 'a', 'b', den * eta, den, eta)[0]];
    for (const row of rows) if (eta <= 1 ? Number(row.num) > Number(row.den) : Number(row.num) <= Number(row.den)) against.push(`${row.num} / ${row.den} bei η = ${eta}`);
  }
  checks.push({ ok: closeRow.num === '331.895' && closeRow.den === '331.896' && nearAx.num === '331.895' && nearAx.den === '331.896' && !against.length, text: `Gerundete Zahlen widersprechen dem Urteil nie (η nahe 1, 12 000 Zeilen): ${closeRow.num} / ${closeRow.den}${against.length ? ' – ' + against.join(', ') : ''}` });
  checks.push({ ok: DEFLECTION_MISSING.includes('sol-given'), text: 'Hinweis „Durchbiegung: nur mit System“ bleibt in der Prüfungsstufe (Angabe)' });

  // Stütze: λ̄_K ≤ 0.2 →„λ̄_K = … ≤ 0.2 ⇒ χ_K = 1.000“ statt Φ und Bruch (der Bruch ergäbe mehr als 1)
  const heb300 = cmProfile('HEB 300', 'HEB');
  // Schlankheitsgrenze bei der automatischen Wahl (Prüfrunde S6: N_d = 81 kN, L_K = 6.40 m, HEA S355): HEA 120 hält,
  // ist mit λ_K = 212 aber zu schlank; gewählt wird HEA 140 (λ_K = 182)
  const hea120 = steelColumn({ profile: cmProfile('HEA 120', 'HEA'), fy: 355, grade: 'S355', LkY: 6.4, LkZ: 6.4, Nd: 81 });
  const hea140 = steelColumn({ profile: cmProfile('HEA 140', 'HEA'), fy: 355, grade: 'S355', LkY: 6.4, LkZ: 6.4, Nd: 81 });
  const order = slenderLast([{ name: '120', shared: hea120 }, { name: '140', shared: hea140 }]).map((x) => x.name).join(' ');
  checks.push({ ok: hea120.ok && tooSlender(hea120) && !tooSlender(hea140) && order === '140 120', text: `Schlankheit: HEA 120 λ_K = ${Math.max(hea120.y.lambdaK, hea120.z.lambdaK).toFixed(0)} > 200 kommt hinter HEA 140 (λ_K = ${Math.max(hea140.y.lambdaK, hea140.z.lambdaK).toFixed(0)}): ${order}` });

  const shortCol = steelColumn({ profile: heb300, fy: 235, grade: 'S235', LkY: 1.15, LkZ: 1.15, Nd: 2000 });
  const shortTex = texOf(steelColumnSteps({ start: 3, chosen: shortCol, profile: heb300, grade: 'S235' }, step).html);
  checks.push({ ok: shortTex.includes('\\le 0.2 \\;\\Rightarrow\\; \\chi_{K,y} = \\underline{\\underline{1.000}}') && shortTex.includes('\\chi_{K,z} = \\underline{\\underline{1.000}}') && !shortTex.includes('\\Phi_{K,y}'), text: 'HEB 300 S235, L_K = 1.15 m (λ̄_K 0.094 / 0.162): χ_K = 1.000 ohne Φ-Formel' });

  // quadratisches Hohlprofil mit eigener Lagerung um z: keine „starke Achse“, sondern die grössere Knicklänge
  const rrw = cmProfile('RRW 140x8', 'RRW');
  const sq = steelColumn({ profile: rrw, fy: 355, grade: 'S355', LkY: 6, LkZ: 2, Nd: 600 });
  const sqHtml = steelColumnSteps({ start: 3, chosen: sq, profile: rrw, grade: 'S355', zOwn: true }, step).html;
  checks.push({ ok: sq.governing.axis === 'y' && sqHtml.includes('i um beide Achsen gleich') && !sqHtml.includes('starke Achse'), text: 'RRW 140x8 mit L_K,y = 6 m, L_K,z = 2 m: Bildunterschrift „i um beide Achsen gleich“, nicht „starke Achse“' });
  checks.push({ ok: bucklingCaption('z', 'z').includes('schwache Achse') && bucklingCaption('y', 'z').includes('starke Achse'), text: 'Bildunterschrift sonst wie bisher (schwache bzw. starke Achse)' });

  // Rundholz mit eigener Lagerung um z: verschiedene Widerstände, also nicht „beide Achsen gleich“
  const gl = TIMBER_COLUMN.GL24h;
  const round = timberColumn({ material: gl, shape: 'round', d: 260, LkY: 3.5, LkZ: 2.5, Nd: 300 });
  const roundTex = texOf(timberColumnSteps({ start: 3, r: round, material: gl, grade: 'GL24h', table: false, zOwn: true }, step).html);
  checks.push({ ok: round.governing.axis === 'y' && roundTex.includes('Knicken um y') && !roundTex.includes('beide Achsen gleich'), text: 'Rundholz Ø 260 mit L_K,y = 3.5 m, L_K,z = 2.5 m: „Knicken um y“, nicht „beide Achsen gleich“' });

  // Formular und Liste der Bemessung (shared/design-form.js), gleich in beiden Apps
  checks.push({ ok: countText(12, 22) === '12 von 22 passen' && countText(220, 224, 200) === '220 von 224 passen · die 200 leichtesten gezeigt' && countText(null, 5) === '5 Profile', text: `Zähler: „${countText(12, 22)}“, gekürzt „${countText(220, 224, 200)}“, ohne Last „${countText(null, 5)}“` });
  const beamList = beamListParts([{ key: 'IPE 200|S235', label: 'IPE 200', chosen: true, good: false, eta: 1.75, g: 22.4, W: 220.6, mRd: 49.4, etaM: 0.91, etaV: 0.17, sls: null }], { axis: 'y' });
  const heads = [...beamList.head.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => m[1]);
  checks.push({ ok: heads[0] === 'Profil' && heads[1] === '' && heads[2] === 'η' && /class="chosen fail"/.test(beamList.body) && /class="c no">✕/.test(beamList.body) && /col-name/.test(beamList.head) && /col-opt/.test(beamList.head), text: `Trägerliste: ${heads.slice(0, 4).map((h) => h || '✓').join(' · ')} …, ✕ mit „fail“, Name fest, Nebenspalten am Handy weg` });
  const colList = columnListParts([{ key: 'HEB 200|S235', label: 'HEB 200', chosen: false, good: true, eta: 0.6, g: 61.3, A: 78.1, nY: 1636, nZ: 1340, gov: 'z' }, { key: 'RRW 140x8|', label: 'RRW 140x8', good: true, eta: 0.3, g: 32.7, A: 41.6, nY: 900, nZ: 900, gov: null }]);
  checks.push({ ok: /N<sub>K,Rd,y<\/sub>/.test(colList.head) && /<td class="num"><b>1340<\/b><\/td>/.test(colList.body) && !/<b>900<\/b>/.test(colList.body) && !/N<sub>cr<\/sub>/.test(colList.head), text: 'Stützenliste: N_K,Rd um y und z, der massgebende fett, gleiche Achsen ohne Fettdruck, ohne N_cr' });
  const tensionList = tensionListParts([{ key: 'HEA 100|S235', label: 'HEA 100', good: true, eta: 0.05, g: 16.7, A: 21.24, nRd: 475.4 }]);
  checks.push({ ok: /N<sub>t,Rd<\/sub>/.test(tensionList.head) && /<td class="num">475<\/td>/.test(tensionList.body), text: 'Zugstabliste: N_t,Rd' });
  const box = candidateBox({ head: '', body: '', count: '0 von 3 passen', onlyFit: true });
  checks.push({ ok: box.includes('d-candidates only-fit') && box.includes(WORDS.list) && box.includes('Kein passendes Profil'), text: 'Profilliste: „nur passende zeigen“ blendet ✕ aus, gleicher Titel, Hinweis ohne Treffer' });
  checks.push({ ok: JSON.stringify(gradeOptions(['S235', 'C24'], (g) => (g === 'S235' ? 235 : null))) === JSON.stringify([['S235', 'S235 (fy = 235 N/mm²)'], ['C24', 'C24']]), text: 'Stahlsorte mit f_y: „S235 (fy = 235 N/mm²)“' });
  checks.push({ ok: EULER_CASES.map((e) => `${e.id}:${e.beta}`).join(',') === '1:2,2:1,3:0.7,4:0.5', text: 'Eulerfälle 1–4 in dieser Reihenfolge (β 2, 1, 0.7, 0.5)' });
  checks.push({ ok: lengthHead({ zOwn: false, LkY: 3, beta: 1 }, { euler: 2, beta: null }) === 'L<sub>K</sub> = 3.00 m (Fall 2, β = 1)' && lengthHead({ zOwn: true, LkY: 4, LkZ: 2.5, beta: 0.8, betaZ: 1 }, { euler: 2, beta: 0.8, eulerZ: 2, betaZ: null }).includes('L<sub>K,z</sub> = 2.50 m (Fall 2, β = 1)'), text: 'Kopf der Stütze: „L_K = 3.00 m (Fall 2, β = 1)“' });
  // BT-2 (nur im Browser): Passt der gewählte Text nicht ins Feld, steht er klein darunter, sonst nicht
  if (typeof document !== 'undefined') {
    const long = 'Feuchteklasse 1: vor Witterung geschützt (ηw = 1.0)';
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-9999px;top:0;font:12px sans-serif';
    host.innerHTML = selectField('x.y', 'Feuchte', [['1', long], ['2', 'kurz']], '1');
    document.body.append(host);
    try {
      const select = host.querySelector('select');
      select.style.width = '140px';
      fitSelectTexts(host);
      const note = select.nextElementSibling;
      const cut = !!note && note.classList.contains('d-sel-full') && !note.hidden && note.textContent === long;
      select.value = '2';
      fitSelectTexts(host);
      const short = note.hidden;
      select.value = '1';
      select.style.width = '600px';
      fitSelectTexts(host);
      const wide = note.hidden && host.querySelectorAll('.d-sel-full').length === 1;
      checks.push({ ok: cut && short && wide, text: 'BT-2: langer Auswahltext, der nicht ins Feld passt, klein darunter; kurzer oder ganz sichtbarer nicht' });
    } finally {
      host.remove();
    }
  }

  // Aufzählung und Indizes (BeamSmith-Prüfung BS-13): „a, b und c“ statt „a und b und c“; deutsch erf/zul
  checks.push({ ok: listText([]) === '' && listText(['2.40 m']) === '2.40 m' && listText(['a', 'b']) === 'a und b' && listText(['2.40 m', '3.00 m', '4.83']) === '2.40 m, 3.00 m und 4.83', text: `Aufzählung: „${listText(['2.40 m', '3.00 m', '4.83'])} m“` });
  checks.push({ ok: subReq() === 'erf' && subLim() === 'zul', text: 'Indizes auf Deutsch: erf, zul (englisch req, lim)' });
  // Auflagerlänge aufrunden (BS-9), Bemessungswerte mit mindestens 2 Dezimalen (BS-1/BS-8)
  checks.push({ ok: ceilMm(141.2) === 142 && ceilMm(141) === 141 && ceilMm(141 + 1e-12) === 141 && ceilMm(0.3) === 1, text: 'nötige Auflagerlänge aufgerundet: 141.2 → 142 mm, 141 bleibt 141' });
  checks.push({ ok: designDigits(1) === 2 && designDigits(2) === 2 && designDigits(3) === 3 && designDigits(undefined) === 2, text: 'Schnittgrössen in der Bemessung mit mindestens 2 Dezimalen' });
  // „=“/„≈“ in Zahlenzeilen: der Prüfer selbst (relationErrors) erkennt ein falsches „=“ und ein unnötiges „≈“
  const probe = relationErrors('<code>\\dfrac{500}{8.54} = 58.5</code><code>\\dfrac{2700}{34.6} = 77.9</code><code>= 0.437 \\cdot 12.4 \\cdot 26400\\,\\text{N} \\approx 143.1</code><code>\\dfrac{36.4}{76.4} \\approx \\underline{\\underline{0.476}}</code>');
  checks.push({ ok: probe.count === 4 && probe.errors.length === 3 && probe.errors.some((e) => e.includes('77.9')) && probe.errors.some((e) => e.includes('143.1')) && probe.errors.some((e) => e.includes('0.476')), text: `Prüfung „=“/„≈“: 4 Stellen, 3 falsch erkannt (${probe.errors.length})` });

  // Holz-Zugstab: f_t,0,d mit Herleitung als Angabe (bleibt in der Prüfungsstufe)
  const c30 = TIMBER_COLUMN.C30;
  const tension = timberTension({ material: c30, b: 120, h: 160, Nd: 50 });
  const tHtml = timberTensionSteps({ start: 2, r: tension, material: c30, grade: 'C30' }, step).html;
  checks.push({ ok: /<p class="sol-note sol-given">C30: f<sub>t,0,d<\/sub> = f<sub>t,0,k<\/sub> \/ γ<sub>M<\/sub> = 19 \/ 1\.7 = 11\.2 N\/mm²/.test(tHtml), text: 'Holz-Zugstab C30: f_t,0,d = f_t,0,k / γ_M = 19 / 1.7 = 11.2 N/mm² als Angabe' });
  return checks;
}

// ---------- Prüfrunde 2 (Inhalt): Zahlenleser, Gleichgewicht, Rundung ----------

// Zahlenleser mit Einheit (SC2-13, BS2-15, FW2-7, TB2-20) und Tausendertrennung (BS2-16)
export function parserChecks() {
  const cases = [
    ['12,5', undefined, 12.5], ['1 200', undefined, 1200], ["1'200", undefined, 1200], ['1.2e3', undefined, 1200],
    ['−15', undefined, -15], ['–2', undefined, -2], ['—2', undefined, -2], ['.5', undefined, 0.5], [' 3.25 ', undefined, 3.25],
    ['1.000,5', undefined, 1000.5], ['1,000.5', undefined, 1000.5],
    ['12.5 kN', 'kN', 12.5], ['12,5kN', 'kN', 12.5], ['12 kN/m', ['kN', 'kN/m'], 12], ['2,4 m', 'm', 2.4], ['2.4m', 'm', 2.4],
    ['240 cm', 'm', 2.4], ['10 kN·m', 'kNm', 10], ['235 MPa', 'N/mm²', 235], ['a = 3', 'm', 3], ['F1=10', 'kN', 10],
    ['', 'kN', null], ['5 N', 'kN', NaN], ['12.5 kN', undefined, NaN], ['abc', 'kN', NaN],
    // Leerzeichen und ' nur zwischen Dreiergruppen: „1 5“ war still 15 (Prüfrunde 19.12.)
    ['1 5', undefined, NaN], ['12 34', undefined, NaN], ["1'5", undefined, NaN], ['0 500', undefined, NaN], ['0.5 5', undefined, NaN],
    ['1 5 m', 'm', NaN], ['1 500 kN', 'kN', 1500], ['- 5', undefined, -5], ['1 500,25', undefined, 1500.25],
    ['12’345.5', undefined, 12345.5], ['1\u202f500', undefined, 1500], ['1 234 567', undefined, 1234567], ['−1 200', undefined, -1200],
    ['1  500', undefined, 1500], ['1 \u00a0500', undefined, 1500], ['1  5', undefined, NaN],
  ];
  const same = (a, b) => (Number.isNaN(b) ? Number.isNaN(a) : a === b);
  const bad = cases.filter(([text, unit, want]) => !same(parseNumber(text, unit), want)).map(([text, unit]) => `„${text}“${unit ? ` (${unit})` : ''} → ${parseNumber(text, unit)}`);
  return [
    { ok: !bad.length, text: `${cases.length} Eingaben: Komma, Tausender, −/–/—, Einheit des Felds, cm → m${bad.length ? ` – falsch: ${bad.join(' | ')}` : ''}` },
    // „1e400“ ist richtig geschrieben, aber zu gross: nicht „Einheit passt nicht“ (Prüfrunde 12.12., R-A8)
    { ok: numberIssue('1e400', 'kN') === 'Zahl zu gross' && numberIssue('-1e400 kN', 'kN') === 'Zahl zu gross' && Number.isNaN(parseNumber('1e400', 'kN')) && parseNumber('1e30', 'kN') === 1e30,
      text: `Zu grosse Zahl: „1e400“ → „${numberIssue('1e400', 'kN')}“` },
    { ok: numberIssue('5 N', 'kN') === 'Einheit passt nicht: erwartet kN' && numberIssue('12.5 kN') === 'Zahl ohne Einheit eingeben' && numberIssue('abc') === 'keine gültige Zahl' && numberIssue('12.5 kN', 'kN') === '',
      text: `Grund: „5 N“ im kN-Feld → „${numberIssue('5 N', 'kN')}“` },
    { ok: grouped(17556.4) === '17\u202f556' && grouped(-8360) === '−8\u202f360' && grouped(999) === '999' && grouped(1234.5, 1) === '1\u202f234.5',
      text: `Tausendertrennung mit schmalem Leerzeichen: ${grouped(17556.4)}, ${grouped(-8360)}, ${grouped(1234.5, 1)}` },
    ...commaChecks(),
  ];
}

// Komma mit drei Ziffern dahinter (RE-5): auf Deutsch immer Dezimalzeichen, auf Englisch Tausendertrennung – vorher las
// das Englische „1,500“ still als 1.5 (Last tausendmal zu klein). [Eingabe, Deutsch, Englisch, Einheit]
const COMMA_CASES = [
  ['1,500', 1.5, 1500], ['12,345', 12.345, 12345], ['123,456', 123.456, 123456], ['1,500,000', NaN, 1500000],
  ['-1,500', -1.5, -1500], ['−1,500', -1.5, -1500], ['+1,500', 1.5, 1500],
  ['1,500 kN', 1.5, 1500, 'kN'], ['-12,345kN', -12.345, -12345, 'kN'], ['F1 = 1,500 kN', 1.5, 1500, 'kN'], ['1,500 mm', 0.0015, 1.5, 'm'],
  // in beiden Sprachen gleich: nicht genau drei Ziffern, führende Null, vier Ziffern davor, Punkt, ’ oder Leerzeichen
  ['1,5', 1.5, 1.5], ['1,50', 1.5, 1.5], ['1,5000', 1.5, 1.5], ['0,25', 0.25, 0.25], ['0,500', 0.5, 0.5], ['-0,500', -0.5, -0.5],
  [',500', 0.5, 0.5], ['012,345', 12.345, 12.345], ['1234,567', 1234.567, 1234.567], ['1,500,00', NaN, NaN], ['0,500,000', NaN, NaN],
  ['1,500.5', 1500.5, 1500.5], ['1.000,5', 1000.5, 1000.5], ['1.500', 1.5, 1.5], ['1.500 kN', 1.5, 1.5, 'kN'],
  ['1’500', 1500, 1500], ["1'500", 1500, 1500], ['1 500', 1500, 1500], ['1\u202f500', 1500, 1500], ['1 500,250', 1500.25, 1500.25],
];
function commaChecks() {
  const same = (a, b) => Object.is(a, b);
  const checks = [];
  try {
    for (const [code, name, column] of [['de', 'Deutsch', 1], ['en', 'Englisch', 2]]) {
      useLang(code);
      const bad = COMMA_CASES.filter((c) => !same(parseNumber(c[0], c[3]), c[column])).map((c) => `„${c[0]}“ → ${parseNumber(c[0], c[3])} statt ${c[column]}`);
      checks.push({ ok: !bad.length, text: `${name}: „1,500“ → ${parseNumber('1,500')}, „1,500,000“ → ${parseNumber('1,500,000')}, „0,500“ → ${parseNumber('0,500')}; ${COMMA_CASES.length} Eingaben${bad.length ? ` – falsch: ${bad.join(' | ')}` : ''}` });
    }
    // Sprachwechsel: der umgeschriebene Text hat in beiden Sprachen den Wert, den die Eingabe beim Tippen hatte
    const moved = [];
    for (const [typedIn, column] of [['de', 1], ['en', 2]]) {
      for (const c of COMMA_CASES) {
        if (Number.isNaN(c[column])) continue;
        const text = neutralNumber(c[0], typedIn);
        for (const code of ['de', 'en']) {
          useLang(code);
          if (!same(parseNumber(text, c[3]), c[column])) moved.push(`${typedIn} „${c[0]}“ → „${text}“ → ${code} ${parseNumber(text, c[3])}`);
        }
      }
    }
    checks.push({ ok: !moved.length && neutralNumber('1,500 kN', 'de') === '1.500 kN' && neutralNumber('F_{A,x} = 1,500', 'de') === 'F_{A,x} = 1.500' && neutralNumber('1,500 kN', 'en') === '1500 kN'
      && neutralNumber('1,500,000', 'de') === '1,500,000' && neutralNumber('1,5', 'en') === '1,5' && neutralNumber('', 'de') === '' && neutralNumber('abc, 1', 'de') === 'abc, 1',
      text: `Sprachwechsel: „1,500 kN“ bleibt von Deutsch her 1.5 (Text „${neutralNumber('1,500 kN', 'de')}“), von Englisch her 1500 („${neutralNumber('1,500 kN', 'en')}“)${moved.length ? ` – falsch: ${moved.join(' | ')}` : ''}` });
    // Gespeicherte Zahlen schreibt die App mit plain() ins Feld zurück: ohne Komma, in beiden Sprachen gleich gelesen
    const stored = [1.5, 1500, 12.345, 12345, 0.5, -1.5, -1500, 1500000, 123.456, 0.001];
    const wrong = ['de', 'en'].flatMap((code) => { useLang(code); return stored.filter((v) => parseNumber(plain(v)) !== v).map((v) => `${code} ${v}`); });
    checks.push({ ok: !wrong.length, text: `Gespeicherte Zahlen im Feld: ${stored.length} Werte in beiden Sprachen gleich gelesen${wrong.length ? ` – falsch: ${wrong.join(', ')}` : ''}` });
  } finally {
    useLang('de');
  }
  return checks;
}

// Namen mit Index in Skizzen und Flächen (X-10, BS2-18): „F1“ → F mit tiefgestellter 1, ein langer Teil nach „_“
// („Schnee_Dach“) gehört zum Namen und bleibt normaler Text
export function indexChecks() {
  const names = [['F1', 'F_1'], ['q2 (Teil 1)', 'q_2 (Teil 1)'], ['F_A', 'F_A'], ['Wind', 'Wind'], ['F1234', 'F1234'], ['Schnee_Dach', 'Schnee_Dach']];
  const badNames = names.filter(([name, want]) => indexName(name) !== want).map(([name]) => `„${name}“ → „${indexName(name)}“`);
  const svg = svgIndexText('A_z = 20.00 kN', 12, 0.84);
  return [
    { ok: !badNames.length, text: `Namen: F1 → F_1, q2 (Teil 1) → q_2 (Teil 1); F_A, Wind, F1234 und Schnee_Dach bleiben${badNames.length ? ` – falsch: ${badNames.join(' | ')}` : ''}` },
    { ok: JSON.stringify(indexParts('M_max = 3 kNm')) === JSON.stringify(['M', 'max', ' = 3 kNm']) && indexParts('Schnee_Dach = 2 kN/m') === null && indexParts('Wind') === null,
      text: 'Index höchstens 3 Zeichen: M_max ja, Schnee_Dach nein' },
    { ok: svg.startsWith('A<tspan dy="3.4" font-size="10.1">z</tspan>') && svgIndexText('Schnee_Dach = 2 kN/m', 12) === 'Schnee_Dach = 2 kN/m',
      text: `SVG: A_z bei 12 px → Index 10.1 px (${svg.slice(0, 48)}…)` },
  ];
}

// Gleichgewichts-Baustein (X-4): Titel, Glieder mit Einheiten, Ergebnisse mit Einheit, Rundungshinweis
export function equilibriumChecks() {
  const checks = [];
  checks.push({ ok: sumTitle('H') === 'ΣH = 0' && sumTitle('V') === 'ΣV = 0' && sumTitle('M', 'B') === 'ΣM = 0 (DP: B)' && checkTitle('A') === 'Kontrolle: ΣM = 0 (DP: A)',
    text: `Titel ohne Abstand: ${sumTitle('H')}, ${sumTitle('M', 'B')}, ${checkTitle('A')}` });
  const term = turn(-1, momentTerm('10.00', '2.00'));
  checks.push({ ok: term === '\\htmlData{rot=ccw}{{\\circlearrowleft}}\\, 10.00\\,\\text{kN} \\cdot 2.00\\,\\text{m}', text: `Glied der Momentensumme mit Einheiten und ↺: ${term}` });
  const eqTex = equationTex('M', [{ sign: 1, body: 'A_{z} \\cdot 6.00' }, { sign: -1, body: '20.00' }], 'B');
  checks.push({ ok: eqTex === '\\Sigma M_{(B)} = 0{:}\\quad A_{z} \\cdot 6.00 - 20.00 = 0', text: `Bedingung: ${eqTex}` });
  const zero = reactionTex('A_x', 0, 2, ['right', 'left']);
  const neg = reactionTex('B_z', -12, 2);
  checks.push({ ok: zero === '\\underline{\\underline{A_{x} = 0.00\\,\\text{kN}}}' && /^B_\{z\} = -12\.00\\,\\text\{kN\}\\ \\Rightarrow\\ \\underline\{\\underline\{12\.00\\,\\text\{kN\}\\ \\downarrow\}\}$/.test(neg),
    text: `Lagerkräfte mit Einheit: ${zero} · ${neg}` });
  checks.push({ ok: /data-rot="cw">↻/.test(senseHtml(1)) && /data-rot="ccw">↺/.test(senseHtml(-1)) && senseHtml(0) === '–' && t(NO_HORIZONTAL) === 'Keine waagrechten Kräfte.',
    text: 'ein Symbolpaar ↻ / ↺, „Keine waagrechten Kräfte.“' });
  const pivots = pivotSwitch(['A', 'B'], 'B');
  checks.push({ ok: /role="group"/.test(pivots) && /data-pivot="B" class="on" aria-pressed="true"/.test(pivots) && /data-pivot="A" aria-pressed="false"/.test(pivots) && !/class=""/.test(pivots), text: 'Drehpunkt-Knöpfe im Schritt (aria-pressed, kein leeres class)' });
  return checks;
}

// Rundung: „=“ nur, wenn die gezeigten Zahlen aufgehen; Hinweis zu „≈“; Umbruch nur vor Relationszeichen
export function roundingChecks() {
  const checks = [];
  const a = sumRelation([['+', '3.36'], ['−', '9.96'], ['+', '3.18']], '−3.41');
  const b = sumRelation([['+', '36.38'], ['-', '20.03']], '16.35');
  checks.push({ ok: a.rel === '\\approx' && b.rel === '=' && relation(-3.42, '−3.42') === '=', text: `3.36 − 9.96 + 3.18 ${a.rel === '=' ? '=' : '≈'} −3.41 · 36.38 − 20.03 ${b.rel === '=' ? '=' : '≈'} 16.35 · echtes Minus` });
  // Markierung statt Suche im HTML: ein „≈“ im Text (z. B. in einem „Warum?“-Kasten) löst den Hinweis nicht aus
  const m0 = approxMark();
  const exact = relation(16.35, '16.35');
  const none = roundingNote(m0);
  const m1 = approxMark();
  relation(16.36, '16.35');
  relation(-3.40, '−3.41');
  const one = roundingNote(m1);
  const twice = approxMark() - m1;
  approxRewind(m1);
  checks.push({ ok: exact === '=' && none === '' && one.includes(ROUNDING_NOTE) && one === roundingNoteHtml() && twice === 2 && roundingNote(m1) === '' && roundingNote(undefined) === '',
    text: 'Hinweis „≈: …“ nur, wenn seit der Markierung relation() ein „≈“ lieferte (nicht wegen „≈“ im Text); approxRewind verwirft einen Versuch' });
  const broken = breakBeforeRelations('M = \\dfrac{a = b}{c} \\approx 3.00 \\le 4');
  checks.push({ ok: broken === 'M \\allowbreak =\\nobreak  \\dfrac{a = b}{c} \\allowbreak \\approx\\nobreak  3.00 \\allowbreak \\le\\nobreak  4',
    text: `Formelzeile bricht vor „=“, „≈“, „≤“ um, nie danach und nie in Klammern: ${broken}` });
  return checks;
}

// Eigene Lösung prüfen (X-17, SC2-12): Einheit im Feld wird gelesen, ungültige Eingabe zählt und verhindert das Lob
export function selfCheckChecks() {
  const targets = [
    { key: 'Ax', group: 'support', label: 'A<sub>x</sub>', unit: 'kN', value: 0 },
    { key: 'Az', group: 'support', label: 'A<sub>z</sub>', unit: 'kN', value: 108.65 },
    { key: 'Bz', group: 'support', label: 'B<sub>z</sub>', unit: 'kN', value: 86.35 },
    { key: 'Mmax', group: 'forces', label: 'M<sub>max</sub>', unit: 'kNm', value: 134.62 },
  ];
  const all = evaluateEntries(targets, { Ax: '0', Az: '108.65', Bz: ' 86.35 kN', Mmax: '134,62' }, { checked: true });
  const bad = evaluateEntries(targets, { Ax: '0', Az: '108.65', Bz: '86.35 N', Mmax: '134.62' }, { checked: true });
  const html = selfCheckFieldsHtml(targets, {});
  // Winkel: Grad ohne Abstand; eigener Zahlenleser der App (z. B. TrigoBro: gon) über read/issueText
  const angle = [{ key: 'a', label: 'α', unit: '°', value: 76.102 }];
  const deg = evaluateEntries(angle, { a: '80' }, { checked: true, shown: true, decimals: 3 });
  const gon = evaluateEntries(angle, { a: '84.558 gon' }, { checked: true, decimals: 3,
    read: (raw) => (/gon$/.test(raw) ? parseFloat(raw) * 0.9 : NaN), issueText: () => 'eigener Grund' });
  const odd = evaluateEntries(angle, { a: 'abc' }, { checked: true, read: () => NaN, issueText: () => 'eigener Grund' });
  // RE-6: 1.5 % daneben ist „≈ fast – Rundung?“ (gelb) und zählt, aber ohne „sauber gerechnet!“
  const almost = evaluateEntries(targets, { Ax: '0', Az: '108.65', Bz: '86.35', Mmax: '132.6' }, { checked: true });
  const almostText = summaryText(almost.filled, almost.right, almost.invalid, almost.near);
  return [
    { ok: almost.verdicts.Mmax.state === 'near' && almost.near === 1 && almost.right === 4 && almostText === '4 von 4 Werten stimmen.' && all.near === 0,
      text: `M_max 132.6 statt 134.62 (1.5 % daneben): ${almost.verdicts.Mmax.text} – „${almostText}“ ohne „sauber gerechnet!“ (RE-6)` },
    { ok: all.right === 4 && all.invalid === 0 && summaryText(all.filled, all.right, all.invalid) === '4 von 4 Werten stimmen – sauber gerechnet!',
      text: `„ 86.35 kN“ im kN-Feld gilt: ${summaryText(all.filled, all.right, all.invalid)}` },
    { ok: bad.invalid === 1 && bad.verdicts.Bz.text === 'Einheit passt nicht: erwartet kN' && bad.verdicts.Bz.invalid && !/sauber/.test(summaryText(bad.filled, bad.right, bad.invalid)),
      text: `„86.35 N“: ${bad.verdicts.Bz.text} – ${summaryText(bad.filled, bad.right, bad.invalid)}` },
    { ok: /<p class="sc-group">Lagerkräfte<\/p>/.test(html) && /<p class="sc-group">Schnittgrössen<\/p>/.test(html) && /A<sub>z<\/sub> =/.test(html) && /aria-describedby="sc-Az"/.test(html),
      text: 'Felder mit Gruppen „Lagerkräfte“ und „Schnittgrössen“, Name „A_z =“, Rückmeldung am Feld (aria-describedby)' },
    { ok: deg.verdicts.a.text === '✕ daneben um +3.898°' && deg.verdicts.a.solution === '76.102°' && withUnit('3.00', 'm') === '3.00 m' && withUnit('2', '') === '2'
      && gon.right === 1 && odd.invalid === 1 && odd.verdicts.a.text === 'eigener Grund',
      text: `Grad ohne Abstand („${deg.verdicts.a.text}“, „${deg.verdicts.a.solution}“); eigener Zahlenleser der App: „84.558 gon“ stimmt, „abc“ meldet den Grund der App` },
    ...selfCheckLangChecks(),
  ];
}

// Sprachwechsel ohne Neuladen (Fachwerker, TrigoBro): Die App gibt ihre getippten Texte in der neuen Sprache wieder
// hinein – zuerst zum Zeichnen der Felder, dann zum Bewerten. Jede Eingabe behält ihren Wert, auch wenn vor dem
// Wechsel noch nicht geprüft wurde; was danach getippt wird, liest die neue Sprache (RE-5)
function selfCheckLangChecks() {
  const targets = [{ key: 'a', label: 'a', unit: 'kN', value: 1.5 }, { key: 'b', label: 'b', unit: 'kN', value: 1500 }];
  const draw = (values) => ({ html: selfCheckFieldsHtml(targets, values, []), ...evaluateEntries(targets, values, { checked: true }) });
  const states = (out) => `${out.verdicts.a.state}/${out.verdicts.b.state}`;
  try {
    useLang('de');
    const values = {};
    draw(values);
    Object.assign(values, { a: '1,500 kN', b: '1500' });
    useLang('en');
    const en = draw(values);
    const shown = values.a;
    // auf Englisch getippt: 1500, auch nach dem Wechsel zurück
    Object.assign(values, { a: '1.5', b: '1,500' });
    const typed = draw(values);
    useLang('de');
    const de = draw(values);
    // ein neu geleertes Feld-Objekt fängt in der Sprache der Seite an
    const fresh = draw({ a: '1,500', b: '1500' });
    // Winkel mit eigenem Zahlenleser (TrigoBro): Komma immer Dezimalzeichen, der Text bleibt beim Wechsel stehen
    const angle = [{ key: 'w', label: 'α', unit: '°', angleUnit: 'Grad', value: 36.87 }];
    const own = { checked: true, decimals: 3, read: (raw) => Number(String(raw).replace(',', '.')) };
    const angles = { w: '36,870' };
    const turns = ['en', 'de', 'en'].map((code) => { useLang(code); selfCheckFieldsHtml(angle, angles, []); return evaluateEntries(angle, angles, own).verdicts.w.state; });
    return [
      { ok: states(en) === 'good/good' && shown === '1.500 kN' && /data-key="a" value="1\.500 kN"/.test(en.html),
        text: `Sprachwechsel DE → EN: „1,500 kN“ bleibt 1.5 kN (Feld zeigt „${shown}“)` },
      { ok: states(typed) === 'good/good' && states(de) === 'good/good' && values.b === '1500' && states(fresh) === 'good/good',
        text: `Auf Englisch getippt: „1,500“ ist 1500, nach EN → DE ebenso (Feld zeigt „${values.b}“); auf Deutsch getippt 1.5` },
      { ok: turns.join() === 'good,good,good' && angles.w === '36,870', text: `Winkel mit eigenem Zahlenleser der App: „${angles.w}“ bleibt in beiden Sprachen 36.87°` },
    ];
  } finally {
    useLang('de');
  }
}
