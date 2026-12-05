// Tests zu den Bausteinen des Lösungswegs (shared/steps.js), gleich in beiden Apps: Formeln mit mehreren Werten
// brechen nur zwischen den Werten um, die Nachweiszeile hält „0.50 < 1.0 ✓“ zusammen.
import { texParts, texPieces, proofTex, ratioText, step, relation, given, listText, subReq, subLim } from './steps.js';
import { ceilMm, designDigits } from './beam-steps.js';
import { relationErrors } from './tests-beam.js';
import { fixed } from './format.js';
import { termsBox } from './design-terms.js';
import { steelColumn, timberColumn, timberTension, TIMBER_COLUMN, tooSlender, slenderLast } from './column-check.js';
import { steelColumnSteps, timberColumnSteps, timberTensionSteps, bucklingCaption } from './column-steps.js';
import { profileRecord } from './steel-sections.js';
import { proofItem, DEFLECTION_MISSING } from './beam-steps.js';
import { countText, candidateBox, beamListParts, columnListParts, tensionListParts, gradeOptions, EULER_CASES, lengthHead, WORDS } from './design-form.js';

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
  checks.push({ ok: termNames.includes('ηw') && termNames.includes('fc,90,d') && !termNames.includes('η'), text: `Begriffe aus Angaben: ${termNames.join(', ')}` });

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
