// Lösungsweg des Stützennachweises, gleich in StatiCulator Web und BeamSmith Web (Grundregel: gleiche Schritte,
// gleiche Bausteine, gleiche Einheiten und Rundungen, gleiche Nachweiszeilen). Die Apps rechnen mit column-check.js
// und geben ihre eigene Schritt-Hülle mit: step(nummer, titel, hinweis, inhalt) hängt im Erklärmodus „Warum?“-Boxen
// und Begriffe an, sonst wie shared/steps.js.
//   Stahl: Bemessungslast (bzw. Stütze aus dem System) · Knicklänge · Querschnittswerte … · Schlankheit ·
//          Knickspannungskurve und Abminderung · Knickwiderstand · (App: Biegung aus R_x) · Nachweis
//   Holz:  Bemessungslast · Knicklänge · Querschnittswerte · Schlankheit · Knickbeiwert k_c · Knickwiderstand · Nachweis
//   Zugstab Stahl: (App: Stab mit der Last) · Erforderliche Querschnittsfläche · Gewählt: … · Nachweis
//   Zugstab Holz:  (App: Stab mit der Last) · Zugfestigkeit · Erforderliche Querschnittsfläche · Zugwiderstand · Nachweis
// Einheiten wie im Unterricht: Stahl in cm und kN (A cm², i cm, L_K in cm in λ_K, f_y in kN/cm²), Holz in mm und N.
// Alle Werte selbst gerechnet; Seitenangaben (C4, C5, HBT) nur als Marke zum Nachschlagen an der Zeile.
import { eq, res, note, given, givenSrc, eqSrc, resSrc, unit, underlined, lookupRef, checkMark, relation, subReq, ratioText, contradictsVerdict } from './steps.js';
import { fixed, escapeHtml } from './format.js';
import { c4Page, c5Page, hbtPage } from './sources.js';
import { steelSectionSvg, timberSectionSvg } from './section-svg.js';
import { timberCharacteristic, GAMMA_M_TIMBER } from './timber-values.js';
import { hbtPlain, withSketch, upFixed, downFixed } from './beam-steps.js';
import { GAMMA_M1, E_STEEL, CURVE_ALPHA, curveReason } from './column-check.js';
import { t, t_, tr } from './i18n.js';

const f = (value, digits) => fixed(value, digits);
// „=“ nur, wenn die gezeigten Zahlen (calc: mit ihnen gerechnet) gerundet das gezeigte Ergebnis (Text) ergeben, sonst
// „≈“ – gleiche Regel wie im Statik-Teil (steps.js relation); relText für HTML-Text
const rel = (calc, shown) => relation(calc, shown);
const relText = (calc, shown) => (relation(calc, shown) === '=' ? '=' : '≈');
const num = (text) => Number(text);
// Trägheitsradius in cm mit drei Dezimalen (mit zwei geht λ_K = L_K / i bis 0.4 % daneben)
const cmI = (value) => f(value, 3);
// Kraft in kN: zwei Stellen unter 100 kN, sonst eine
const kn = (value) => f(value, Math.abs(value) >= 100 ? 1 : 2);
// Widerstand (N_Rd, N_K,Rd) wie kn, aber abgerundet (Abnahme BR-1)
const knDown = (value) => downFixed(value, Math.abs(value) >= 100 ? 1 : 2);
// Ergebnis doppelt unterstrichen mit Einheit (TeX)
const uu = (value, u) => underlined(`${value}${unit(u)}`);
// Blechmass in mm ohne überflüssige Nachkommastellen
const mm = (v) => f(v, Math.abs(v - Math.round(v)) < 1e-9 ? 0 : 1);

// Bildunterschrift der Querschnittsskizze: rot die massgebende Knickachse. weakAxis: Achse mit dem kleineren
// Trägheitsradius (Stahl meist z, Holz mit b > h aber y)
// (weakAxis null: i um beide Achsen gleich, z. B. quadratisches Hohlprofil mit eigener Lagerung um z)
export function bucklingCaption(axis, weakAxis = 'z') {
  const why = weakAxis === null ? t('i um beide Achsen gleich – massgebend ist die grössere Knicklänge') : axis === weakAxis ? t('das ist die schwache Achse') : t('das ist die starke Achse');
  return tr`<b class="d-sec-red">Rot</b>: Knicken um ${axis} – die Stütze weicht in Pfeilrichtung aus (${why}). Masse in mm.`;
}

// Achse mit dem kleineren Trägheitsradius; null, wenn beide gleich sind
const weakerAxis = (y, z) => (Math.abs(y.i - z.i) <= 1e-9 * Math.max(1, y.i) ? null : z.i < y.i ? 'z' : 'y');

// Nachweiszeilen eines Stabs mit Normalkraft (Knicken bzw. Zug); bending: Biegung aus einer Horizontalkraft am
// Stabende zum Vergleich (StatiCulator), dann zwei Zeilen
// Kräfte und Momente stehen wie in den Schritten davor (kn: zwei Stellen unter 100, sonst eine); ergibt die gezeigte
// Division so nicht das gezeigte Verhältnis, mehr Stellen (zuerst nur beim Nenner), wie proofItem beim Träger – sonst
// stand z. B. „90.00 / 107.8 = 0.84“ (gibt 0.83; Prüfrunde 12.12., Abnahme AR-3). label deutsch wie
// alle Nachweiszeilen („Knicken“, „Zug“; mit t_ markiert), übersetzt wird es erst in proofTex/proofLine. Der Widerstand
// im Nenner abgerundet wie im Schritt davor (dort N_K,Rd = 892.7 kN, hier stand 892.8; Prüfrunde 12.12.). Widersprechen
// die gerundeten Zahlen dem Urteil (Zähler grösser trotz ✓), weiter wie beim Ausgleich (contradictsVerdict)
export function axialProofItems(label, numName, denName, Nd, nRd, eta, bending = null) {
  const item = (text, num, den, a, b, ratio) => {
    const digits = (value) => (Math.abs(value) >= 100 ? 1 : 2);
    // zuerst nur der Nenner, dann nur der Zähler, dann beide je eine Stelle mehr (höchstens drei)
    const tries = [[0, 0], [0, 1], [1, 0], [1, 1], [1, 2], [2, 1], [2, 2], [3, 3], [4, 4]];
    const ok = ([x, y]) => {
      if (!(Number.isFinite(a) && Number.isFinite(b))) return true;
      const [numText, denText] = [f(a, digits(a) + x), downFixed(b, digits(b) + y)];
      return ratioText(Number(numText) / Number(denText)) === ratioText(ratio) && !contradictsVerdict(numText, denText, ratio);
    };
    const [x, y] = tries.find(ok) || [0, 0];
    return { label: text, numName: num, denName: den, num: f(a, digits(a) + x), den: downFixed(b, digits(b) + y), eta: ratio };
  };
  if (!bending) return [item('', numName, denName, Nd, nRd, eta)];
  return [item(label, numName, denName, Nd, nRd, eta), item(t_('Biegung allein'), 'M_d', 'M_{Rd}', bending.M, bending.mRd, bending.M / bending.mRd)];
}

// ---------- Schritte 1 und 2 ----------

// Schritt „Bemessungslast“ von Hand: N_d = γ_F · N (mit Lastbeiwert) bzw. N_d direkt
export function manualLoadStep(number, { N, gamma = 1 }, step) {
  const factor = Math.abs(gamma - 1) > 1e-9;
  const Nd = gamma * N;
  const [gText, nText, ndText] = [f(gamma, 2), kn(N), kn(Nd)];
  return step(number, t_('Bemessungslast'), t_('von Hand'), res(factor ? `N_d = \\gamma_F \\cdot N = ${gText} \\cdot ${nText} ${rel(num(gText) * num(nText), ndText)} ${uu(ndText, 'kN')}` : `N_d = ${uu(ndText, 'kN')}`));
}

// Schritt „Knicklänge“; k aus column-check.js columnLengths (L, β, L_K um y und z, Texte der Eulerfälle). yText und
// zText liefert columnLengths schon in der Sprache der App (nicht noch einmal t())
export function lengthStep(number, k, step) {
  let body = given(k.zOwn ? tr`Um y: ${k.yText}. Um z: ${k.zText}.` : k.yText);
  const product = (beta, L, Lk) => {
    const [lText, lkText] = [f(L, 2), f(Lk, 2)];
    return `${beta} \\cdot ${lText} ${rel(num(beta) * num(lText), lkText)} ${uu(lkText, 'm')}`;
  };
  body += res(`L_{K${k.zOwn ? ',y' : ''}} = \\beta \\cdot L = ${product(k.beta, k.L, k.LkY)}`);
  if (k.zOwn) body += res(`L_{K,z} = \\beta_z \\cdot L_z = ${product(k.betaZ, k.Lz, k.LkZ)}`);
  body += note(k.zOwn ? t('Um die schwache Achse z ist die Stütze anders gehalten: eigene Länge und Lagerung.') : t('Gleiche Knicklänge um beide Achsen, massgebend ist dann die schwache Achse.'));
  return step(number, t_('Knicklänge'), t_('Eulerfall'), body);
}

// ---------- Stahl ----------

// Herkunft der Querschnittswerte (alles selbst gerechnet, keine Tabellenwerte)
function steelSource(p) {
  if (String(p.f).toUpperCase() === 'ROR') {
    return t('Querschnittswerte selbst gerechnet aus der Bezeichnung D × t mit dem Aussendurchmesser nach EN 10220 (Rohrtabelle Hirnböck Stabau 2022); keine Werte aus Tabellenwerken.');
  }
  return t('Querschnittswerte selbst gerechnet aus den Abmessungen (ArcelorMittal-Katalog, EN 10365) bzw. aus der Bezeichnung der Hohlprofile mit den Eckradien nach EN 10210-2 / EN 10219-2; keine Werte aus Tabellenwerken.');
}

// Abmessungen als Angabe: Rundrohr D und t, sonst h, b, t_f bzw. t
function steelDims(p) {
  if (String(p.f).toUpperCase() === 'ROR') return `${escapeHtml(p.n)}: D = ${f(p.h, 1)} mm, t = ${f(p.t, 1)} mm, ${f(p.g, 1)} kg/m`;
  return `${escapeHtml(p.n)}: h = ${f(p.h, 0)} mm, b = ${f(p.b, 0)} mm${p.tf ? `, t<sub>f</sub> = ${f(p.tf, 1)} mm` : ''}${p.t ? `, t = ${f(p.t, 1)} mm` : ''}, ${f(p.g, 1)} kg/m`;
}

// Querschnittsklasse unter Druck und – bei Klasse 4 – die wirksame Fläche A_eff nach EN 1993-1-5.
// r: Ergebnis von steelColumn (column-check.js); Flächen in mm² gerechnet, das Ergebnis auch in cm².
// Namen der Blechteile („Steg“, „Flansch“ … aus steel-sections.js) bleiben dort deutsch (Vergleiche), übersetzt hier
export function classLines(r) {
  const info = r.eff.classInfo;
  if (!info) return '';
  const part = info.parts.find((x) => x.name === info.governing) || info.parts[0];
  const tube = part.type === 'tube';
  // Grenze i (0: Klasse 1/2, 1: Klasse 2/3, 2: Klasse 3/4) als „33 ε = 33.0“ bzw. beim Rohr „90 ε² = 59.6“
  const limitText = (i) => `${Math.round(part.limits[i] / (tube ? info.eps * info.eps : info.eps))} ε${tube ? '²' : ''} = ${f(part.limits[i], 1)}`;
  const limit = limitText(2);
  const ratio = tube ? 'd/t' : 'c/t';
  const ratioValue = f(part.ratio, 1);
  const ct = `${ratio} = ${mm(part.c)}/${mm(part.t)} ${relText(num(mm(part.c)) / num(mm(part.t)), ratioValue)} ${ratioValue}`;
  if (info.cls < 4) {
    // die Spanne der genannten Klasse (wie beim Träger, beam-check.js classPart)
    const range = info.cls === 1 ? `${ct} ≤ ${limitText(0)}` : `${limitText(info.cls - 2)} &lt; ${ct} ≤ ${limitText(info.cls - 1)}`;
    const above = info.cls < 3 ? tr`; Klasse 4 erst über ${limit}` : '';
    return note(tr`Querschnittsklasse ${info.cls} unter Druck (${escapeHtml(t(part.name))}: ${range}, ε = √(235/f<sub>y</sub>) = ${f(info.eps, 3)}${above}): es gilt die volle Fläche A.`);
  }
  const eff = r.eff.effective;
  let html = given(tr`Querschnittsklasse 4 unter Druck: ${escapeHtml(t(part.name))} ${ct} &gt; ${limit} (ε = √(235/f<sub>y</sub>) = ${f(info.eps, 3)}, f<sub>y</sub> = ${r.fy} N/mm²)`);
  const reduced = eff.parts.filter((x) => x.rho < 1 - 1e-12);
  for (const x of reduced) {
    const internal = x.type === 'internal';
    const [ctText, epsText, kText, lpText] = [f(x.c / x.t, 2), f(eff.eps, 3), f(x.ksigma, 2), f(x.lambdaP, 3)];
    const lpCalc = num(ctText) / (28.4 * num(epsText) * Math.sqrt(num(kText)));
    html += eq(`\\bar{\\lambda}_{p} = \\dfrac{c/t}{28.4\\,\\varepsilon \\sqrt{k_\\sigma}} = \\dfrac{${ctText}}{28.4 \\cdot ${epsText} \\cdot \\sqrt{${kText}}} ${rel(lpCalc, lpText)} ${lpText},\\qquad \\rho = \\dfrac{\\bar{\\lambda}_p - ${internal ? '0.22' : '0.188'}}{\\bar{\\lambda}_p^2} = ${f(x.rho, 3)}\\quad (\\text{${t(x.name)}${x.count > 1 ? `, ${x.count} ×` : ''}})`);
  }
  const terms = reduced.map((x) => `${x.count > 1 ? `${x.count} \\cdot ` : ''}(1 - ${f(x.rho, 3)}) \\cdot ${mm(x.c)} \\cdot ${mm(x.t)}`).join(' - ');
  const aText = f(eff.A, 0);
  const aeffText = f(eff.Aeff, 0);
  const aeffCm2 = f(eff.Aeff / 100, 2);
  const aeffCalc = num(aText) - reduced.reduce((sum, x) => sum + (x.count > 1 ? x.count : 1) * (1 - num(f(x.rho, 3))) * num(mm(x.c)) * num(mm(x.t)), 0);
  html += res(`A_{eff} = A - \\sum (1 - \\rho)\\, c\\, t = ${aText} - ${terms} ${rel(aeffCalc, aeffText)} ${aeffText}${unit('mm^2')} ${rel(num(aeffText) / 100, aeffCm2)} ${uu(aeffCm2, 'cm^2')}`);
  html += note(t('Querschnittsklasse 4: Die dünnen Bleche beulen örtlich aus, bevor der Querschnitt fliesst. Wirksame Fläche nach EN 1993-1-5, 4.4 (SIA 263, 4.5.4): b<sub>eff</sub> = ρ · c je gedrücktes Blech, Innenteil k<sub>σ</sub> = 4, aussenliegender Flansch k<sub>σ</sub> = 0.43, gerechnet bei f<sub>y</sub> (sichere Seite).'));
  return html;
}

// Φ_K und χ_K einer Achse (λ̄_K > 0.2) mit den gezeigten Zahlen s (steelColumnSteps)
function phiChiLines(a, s) {
  const phiCalc = 0.5 * (1 + a.alpha * (num(s.bar) - 0.2) + num(s.bar) ** 2);
  const chiCalc = 1 / (num(s.phi) + Math.sqrt(num(s.phi) ** 2 - num(s.bar) ** 2));
  return eq(`\\Phi_{K,${a.axis}} = 0.5 \\left[1 + \\alpha_K (\\bar{\\lambda}_K - 0.2) + \\bar{\\lambda}_K^2\\right] = 0.5 \\cdot [1 + ${a.alpha} \\cdot (${s.bar} - 0.2) + ${s.bar}^2] ${rel(phiCalc, s.phi)} ${s.phi}`)
    + res(`\\chi_{K,${a.axis}} = \\dfrac{1}{\\Phi_K + \\sqrt{\\Phi_K^2 - \\bar{\\lambda}_K^2}} = \\dfrac{1}{${s.phi} + \\sqrt{${s.phi}^2 - ${s.bar}^2}} ${rel(chiCalc, s.chi)} ${underlined(s.chi)}`);
}

// Schritte 3 … 6 der Stahlstütze: Querschnittswerte, Schlankheit, Knickspannungskurve und Abminderung,
// Knickwiderstand. input: start (Nummer des ersten Schritts), chosen (steelColumn), profile (Profilwerte in cm wie
// column-check.js), grade ('S235' …, für die Nachschlage-Marken C5 und C4), zOwn (eigene Knicklänge um z),
// hint (Untertitel „Querschnittswerte“, Standard „Profiltabelle“), sketch (eigene Skizze, BeamSmith: Rundrohr).
// Liefert { html, next }.
export function steelColumnSteps(input, step) {
  const { chosen, profile: p, grade, zOwn = false } = input;
  let n = input.start;
  let html = '';
  const fy = chosen.fy;
  const gov = chosen.governing;
  // quadratische Hohlprofile und Rundrohre: beide Achsen gleich, keine „massgebende“ Achse
  const same = Math.abs(chosen.y.nRd - chosen.z.nRd) < 1e-9;
  const weak = weakerAxis(chosen.y, chosen.z);
  const sketch = input.sketch || steelSectionSvg(p, { buckling: same ? null : gov.axis });
  html += step(n++, t_`Querschnittswerte ${escapeHtml(p.n)}`, input.hint || t_('Profiltabelle'), withSketch(sketch, same ? tr`${escapeHtml(p.n)} · beide Achsen gleich. Masse in mm.` : bucklingCaption(gov.axis, weak),
    eqSrc(`A = ${f(p.A, 2)}${unit('cm^2')},\\qquad i_y = ${cmI(chosen.y.i)}${unit('cm')},\\qquad i_z = ${cmI(chosen.z.i)}${unit('cm')}`, lookupRef(c5Page(p.f, 'section', p.n, grade)))
    + given(steelDims(p))
    + note(t('Bei gleicher Knicklänge knickt die Stütze um die Achse mit dem kleineren Trägheitsradius i.'))
    + classLines(chosen)
    + note(steelSource(p))));
  const ax = [chosen.y, chosen.z];
  const slender = ax.filter((a) => a.lambdaK > 200).sort((a, b) => b.lambdaK - a.lambdaK); // grösste zuerst
  // gezeigte Zahlen je Achse: jede Zeile setzt die der Zeile davor ein
  const shown = (a) => ({ lk: f(a.Lk * 100, 0), i: cmI(a.i), lambda: f(a.lambdaK, 1), lambdaE: f(a.lambdaE, 1), aeff: f(a.Aeff, 2), a: f(a.A, 2), bar: f(a.lambdaBar, 3), phi: f(a.phi, 3), chi: f(a.chi, a.chiDigits || 3) });
  const lambdaE = f(chosen.y.lambdaE, 1);
  html += step(n++, t_('Schlankheit'), '',
    ax.map((a) => {
      const s = shown(a);
      return eq(`\\lambda_{K,${a.axis}} = \\dfrac{L_{K${zOwn ? `,${a.axis}` : ''}}}{i_${a.axis}} = \\dfrac{${s.lk}}{${s.i}} ${rel(num(s.lk) / num(s.i), s.lambda)} ${s.lambda}`);
    }).join('')
    + eq(`\\lambda_E = \\pi \\sqrt{\\dfrac{E}{f_y}} = \\pi \\sqrt{\\dfrac{${E_STEEL}}{${fy}}} ${rel(Math.PI * Math.sqrt(E_STEEL / fy), lambdaE)} ${lambdaE}`)
    + ax.map((a) => {
      const s = shown(a);
      return res(a.cls === 4
        ? `\\bar{\\lambda}_{K,${a.axis}} = \\dfrac{\\lambda_{K,${a.axis}}}{\\lambda_E} \\sqrt{\\dfrac{A_{eff}}{A}} = \\dfrac{${s.lambda}}{${s.lambdaE}} \\sqrt{\\dfrac{${s.aeff}}{${s.a}}} ${rel((num(s.lambda) / num(s.lambdaE)) * Math.sqrt(num(s.aeff) / num(s.a)), s.bar)} ${underlined(s.bar)}`
        : `\\bar{\\lambda}_{K,${a.axis}} = \\dfrac{\\lambda_{K,${a.axis}}}{\\lambda_E} = \\dfrac{${s.lambda}}{${s.lambdaE}} ${rel(num(s.lambda) / num(s.lambdaE), s.bar)} ${underlined(s.bar)}`);
    }).join('')
    + (chosen.cls === 4 ? note(t('Querschnittsklasse 4: Die bezogene Schlankheit gilt für die wirksame Fläche (EN 1993-1-1, 6.3.1.2: λ̄<sub>K</sub> = √(A<sub>eff</sub> · f<sub>y</sub> / N<sub>cr</sub>)).')) : '')
    + (slender.length ? given(tr`<b class="d-warn">λ<sub>K</sub> = ${f(slender[0].lambdaK, 0)} &gt; 200:</b> zu schlank für ein Haupttragelement (Grenzen: 200 Haupttragelemente, 250 Verbände).`) : ''));
  html += step(n++, t_('Knickspannungskurve und Abminderung'), 'SIA 263',
    ax.map((a) => given(tr`Achse ${a.axis}: Knickspannungskurve ${a.curve}, α<sub>K</sub> = ${CURVE_ALPHA[a.curve]}`)
      // curveReason (column-check.js) liefert den Text schon übersetzt (er wird nirgends verglichen)
      + note(tr`Kurve ${a.curve}: ${curveReason(p, a.axis)}.`)
      // λ̄_K ≤ 0.2: kein Knicken, χ_K = 1 (SIA 263 wie EN 1993-1-1, 6.3.1.2); die Formel ergäbe mehr als 1
      + (a.lambdaBar <= 0.2 + 1e-12
        ? res(`\\bar{\\lambda}_{K,${a.axis}} = ${f(a.lambdaBar, 3)} \\le 0.2 \\;\\Rightarrow\\; \\chi_{K,${a.axis}} = ${underlined(f(1, 3))}`)
        : phiChiLines(a, shown(a)))).join('')
    + (ax.some((a) => a.lambdaBar <= 0.2 + 1e-12) ? note(t('λ̄<sub>K</sub> ≤ 0.2: Die Stütze knickt nicht, χ<sub>K</sub> = 1.0 (die Formel ergäbe mehr als 1).')) : '')
    + note(tr`χ<sub>K</sub> auf drei Stellen gezeigt, gerechnet mit dem genauen Wert${ax.some((a) => a.chiDigits > 3) ? t(' (unter 0.1 auf drei geltende Ziffern)') : ''}. Statt mit der Formel kann man χ<sub>K</sub> auch aus einer Tabelle der Abminderungsfaktoren über λ̄<sub>K</sub> ablesen – sie folgt derselben Formel.`));
  // Seite der SZS-C4-Tafeln nur zum Nachschlagen an der gerechneten Zeile (der Wert ist selbst gerechnet)
  const area = chosen.cls === 4 ? 'A_{eff}' : 'A';
  const fyText = f(fy / 10, 1);
  let body = ax.map((a) => {
    const s = shown(a);
    const nText = knDown(a.nRd);
    const chiText = a.lambdaBar <= 0.2 + 1e-12 ? f(1, 3) : s.chi;
    const line = `N_{K,Rd,${a.axis}} = \\dfrac{\\chi_{K,${a.axis}} \\cdot ${area} \\cdot f_y}{\\gamma_{M1}} = \\dfrac{${s.chi} \\cdot ${s.aeff} \\cdot ${fyText}}{${GAMMA_M1}} ${rel((num(chiText) * num(s.aeff) * num(fyText)) / GAMMA_M1, nText)} ${nText}${unit('kN')}`;
    const ref = c4Page(p.f, grade, a.axis, a.Lk, p.n);
    return ref ? eqSrc(line, lookupRef(ref)) : eq(line);
  }).join('');
  body += res(`N_{K,Rd} = \\min(N_{K,Rd,y}, N_{K,Rd,z}) = \\min(${knDown(chosen.y.nRd)}, ${knDown(chosen.z.nRd)}) = ${uu(knDown(chosen.nRd), 'kN')}\\quad (\\text{${same ? t('beide Achsen gleich') : tr`Knicken um ${gov.axis}`}})`);
  body += note(chosen.cls === 4
    ? t('N<sub>K,Rd</sub> = χ<sub>K</sub> · A<sub>eff</sub> · f<sub>y</sub> / γ<sub>M1</sub> mit der wirksamen Fläche aus den Querschnittswerten (SIA 263 mit EN 1993-1-5). Die Bemessungstafeln SZS C4 rechnen bei Klasse 4 feiner und liegen bis 5 % höher; die Seitenangabe zeigt, wo man nachschlagen kann.')
    : t('Selbst gerechnet (SIA 263); die Seitenangabe zeigt, wo derselbe Fall in den Bemessungstafeln SZS C4 steht.'));
  html += step(n++, t_('Knickwiderstand'), t_('f<sub>y</sub> in kN/cm², A in cm²'), body);
  return { html, next: n };
}

// ---------- Holz ----------

// f_c,0,d = f_c,0,k / γ_M (EN 338 / EN 14080, SIA 265), wie im Skript 2.4 auf 0.1 N/mm² gerundet; die HBT nur zum
// Nachschlagen
export function fc0dText(grade, fc0d, digits) {
  const k = timberCharacteristic(grade);
  const value = fixed(fc0d, digits);
  if (!k) return `${escapeHtml(grade)}: f<sub>c,0,d</sub> = ${value} N/mm²`;
  return tr`${escapeHtml(grade)}: f<sub>c,0,d</sub> = f<sub>c,0,k</sub> / γ<sub>M</sub> = ${k.fc0k} / ${GAMMA_M_TIMBER[k.kind]} = ${value} N/mm² (EN 338 / EN 14080, auf 0.1 N/mm² gerundet)`;
}

// f_t,0,d = f_t,0,k / γ_M wie f_c,0,d (fc0dText), als Angabe auch in der Prüfungsstufe
function ft0dText(grade, ft0d) {
  const k = timberCharacteristic(grade);
  const value = fixed(ft0d, 1);
  if (!k) return `${escapeHtml(grade)}: f<sub>t,0,d</sub> = ${value} N/mm²`;
  return tr`${escapeHtml(grade)}: f<sub>t,0,d</sub> = f<sub>t,0,k</sub> / γ<sub>M</sub> = ${k.ft0k} / ${GAMMA_M_TIMBER[k.kind]} = ${value} N/mm² (EN 338 / EN 14080, auf 0.1 N/mm² gerundet)`;
}

// Untertitel „C24 (Vollholz), parallel zur Faser“: material.text (column-check.js, deutsch) samt Holzart als ganzer
// Text markiert, damit steps.step() ihn vollständig übersetzt (sonst bliebe „Vollholz“ im englischen Untertitel)
function alongGrainHint(text) {
  const m = /^(.+) \((Vollholz|Laubholz|Brettschichtholz)\)$/.exec(text);
  if (!m) return `${escapeHtml(text)}, parallel zur Faser`;
  const grade = escapeHtml(m[1]);
  if (m[2] === 'Vollholz') return t_`${grade} (Vollholz), parallel zur Faser`;
  if (m[2] === 'Laubholz') return t_`${grade} (Laubholz), parallel zur Faser`;
  return t_`${grade} (Brettschichtholz), parallel zur Faser`;
}

// Schritte 3 … 6 der Holzstütze: Querschnittswerte, Schlankheit, Knickbeiwert k_c, Knickwiderstand.
// input: start, r (timberColumn), material ({ text, glulam, fc0d, lambda0 }), grade ('C24' …), etaW, exposureText
// (z. B. „Feuchteklasse 2“), table (Tabellenzeile HBT zur Erklärung zeigen), zOwn, heightNote (Hinweis unter dem
// Knickwiderstand, z. B. h_erf bei gesuchter Höhe). Liefert { html, next }.
export function timberColumnSteps(input, step) {
  const { r, material, grade, etaW = 1, exposureText = '', table = true, zOwn = false } = input;
  let n = input.start;
  let html = '';
  const round = r.section.shape === 'round';
  const bw = r.b;
  const hw = r.h;
  const dw = r.d;
  const name = round ? `Ø ${f(dw, 0)} mm` : `b/h = ${f(bw, 0)}/${f(hw, 0)} mm`;
  // gleiche Widerstände um beide Achsen (Rundholz mit gleicher Knicklänge, Quadrat): keine massgebende Achse
  const sameAxes = Math.abs(r.y.nRd - r.z.nRd) < 1e-9;
  // Rundholz mit gleicher Knicklänge: nur eine Richtung zeigen
  const ax = round && Math.abs(r.y.Lk - r.z.Lk) < 1e-12 ? [r.governing] : [r.y, r.z];
  const sub = (a) => (ax.length === 1 ? '' : `_${a.axis}`);
  const subComma = (a) => (ax.length === 1 ? '' : `,${a.axis}`);
  const [aText, iyText, izText, dText, bText, hText] = [f(r.section.A, 0), f(r.y.i, 1), f(r.z.i, 1), f(dw, 0), f(bw, 0), f(hw, 0)];
  const section = round
    ? res(`A = \\dfrac{\\pi \\cdot d^2}{4} = \\dfrac{\\pi \\cdot ${dText}^2}{4} ${rel((Math.PI * num(dText) ** 2) / 4, aText)} ${uu(aText, 'mm^2')},\\qquad i = \\dfrac{d}{4} ${rel(num(dText) / 4, iyText)} ${uu(iyText, 'mm')}`)
    : res(`A = b \\cdot h = ${bText} \\cdot ${hText} ${rel(num(bText) * num(hText), aText)} ${uu(aText, 'mm^2')}`)
      + res(`i_y = \\dfrac{h}{\\sqrt{12}} = \\dfrac{${hText}}{\\sqrt{12}} ${rel(num(hText) / Math.sqrt(12), iyText)} ${uu(iyText, 'mm')},\\qquad i_z = \\dfrac{b}{\\sqrt{12}} = \\dfrac{${bText}}{\\sqrt{12}} ${rel(num(bText) / Math.sqrt(12), izText)} ${uu(izText, 'mm')}`);
  const sketch = timberSectionSvg({ shape: r.section.shape, b: bw, h: hw, d: dw }, { buckling: sameAxes ? null : r.governing.axis, title: `${grade} ${name}` });
  html += step(n++, t_('Querschnittswerte'), name, withSketch(sketch, sameAxes ? (round ? tr`${name} · in jede Richtung gleich.` : tr`${name} · beide Achsen gleich.`) : bucklingCaption(r.governing.axis, weakerAxis(r.y, r.z)),
    section + (round ? '' : note(t('i = h/√12 = 0.289 · h; für Knicken um z zählt die Breite b.')))));
  const slender = ax.filter((a) => a.lambda > 150).sort((a, b) => b.lambda - a.lambda); // grösste zuerst
  html += step(n++, t_('Schlankheit'), '',
    ax.map((a) => {
      const [lk, i, lambda] = [f(a.Lk * 1000, 0), f(a.i, 1), f(a.lambda, 1)];
      return res(`\\lambda${sub(a)} = \\dfrac{L_{K${zOwn ? `,${a.axis}` : ''}}}{i${sub(a)}} = \\dfrac{${lk}}{${i}} ${rel(num(lk) / num(i), lambda)} ${lambda},\\qquad \\lambda_{rel${subComma(a)}} = \\dfrac{\\lambda${sub(a)}}{${material.lambda0}} = ${underlined(f(a.lambdaRel, 3))}`);
    }).join('')
    + (slender.length ? given(tr`<b class="d-warn">λ = ${f(slender[0].lambda, 0)} &gt; 150: zu schlank</b> (Grenze 150, Windverbände 200).`) : '')
    + note((material.lambda0 < (material.glulam ? 60 : 57)
      ? tr`λ<sub>rel</sub> = λ / ${material.lambda0}: Für diese Holzart ist der genaue Wert π · √(E<sub>0,05</sub> / f<sub>c,0,k</sub>) kleiner als ${material.glulam ? 60 : 57}, darum gilt er (sichere Seite).`
      : material.glulam
      ? tr`λ<sub>rel</sub> = λ / ${material.lambda0} für Brettschichtholz (vereinfacht, wie an der Bauschule üblich).`
      : tr`λ<sub>rel</sub> = λ / ${material.lambda0} für Vollholz (vereinfacht, wie an der Bauschule üblich).`)
      + (slender.length ? '' : t(' Grenze λ ≤ 150 eingehalten.'))));
  const betaC = material.glulam ? 0.1 : 0.2;
  // Tabellenzeile HBT nur zur Erklärung (Entscheid G-A2/G-R2): massgebend ist das genau gerechnete k_c darunter
  const kcLine = (a) => {
    const rowLine = table && a.k !== null
      ? eqSrc(`\\lambda_{rel${subComma(a)}} = ${f(a.lambdaRel, 3)} \\;\\rightarrow\\; \\text{${t('Zeile ')}} ${f(a.used, 2)}:\\quad k_{c${subComma(a)}}(${f(a.used, 2)}) = ${a.kRow === null ? '1.0' : f(a.kcRow, 3)}`, lookupRef(hbtPage('kc')))
      : '';
    return rowLine + kcFormula(a);
  };
  const kcFormula = (a) => {
    if (a.k === null) return res(`\\lambda_{rel${subComma(a)}} = ${f(a.lambdaRel, 3)} \\le 0.3 \\;\\Rightarrow\\; k_{c${subComma(a)}} = ${underlined('1.0')}`);
    const [lr, k, kc] = [f(a.lambdaRel, 3), f(a.k, 3), f(a.kc, 3)];
    const kCalc = 0.5 * (1 + betaC * (num(lr) - 0.3) + num(lr) ** 2);
    const kcCalc = 1 / (num(k) + Math.sqrt(num(k) ** 2 - num(lr) ** 2));
    return eq(`k${sub(a)} = 0.5 \\left[1 + \\beta_c (\\lambda_{rel} - 0.3) + \\lambda_{rel}^2\\right] = 0.5 \\left[1 + ${betaC} \\cdot (${lr} - 0.3) + ${lr}^2\\right] ${rel(kCalc, k)} ${k}`)
      + res(`k_{c${subComma(a)}} = \\dfrac{1}{k + \\sqrt{k^2 - \\lambda_{rel}^2}} = \\dfrac{1}{${k} + \\sqrt{${k}^2 - ${lr}^2}} ${rel(kcCalc, kc)} ${underlined(kc)}`);
  };
  const betaText = material.glulam ? t_('β<sub>c</sub> = 0.1 (Brettschichtholz)') : t_('β<sub>c</sub> = 0.2 (Vollholz)');
  html += step(n++, t_('<span>Knickbeiwert k<sub>c</sub></span>'), betaText,
    given(t(betaText))
    + ax.map(kcLine).join('')
    + note(table && ax.some((a) => a.k !== null)
      ? t('Tabelle zur Erklärung, wie an der Bauschule: λ<sub>rel</sub> auf zwei Stellen runden; liegt der Wert zwischen zwei Tabellenzeilen (Schritt 0.02, also ungerade Hundertstel), die nächsthöhere Zeile nehmen und k<sub>c</sub> ablesen. Massgebend ist das genau gerechnete k<sub>c</sub> (Formel nach SIA 265 mit dem ungerundeten λ<sub>rel</sub>); die Tabellenzeile weicht etwas davon ab.')
      : t('Formel nach SIA 265, exakt ohne Tabellenrundung.')));
  const fc0d = r.y.fc0d;
  let body = givenSrc(fc0dText(grade, material.fc0d, 1), lookupRef(hbtPlain()));
  const fcText = f(fc0d, 2);
  if (etaW < 1) {
    const fc1 = f(material.fc0d, 1);
    body += given(`η<sub>w</sub> = ${etaW} (${exposureText})`) + eq(`f_{c,0,d} \\cdot \\eta_w = ${fc1} \\cdot ${etaW} ${rel(num(fc1) * etaW, fcText)} ${fcText}${unit('N/mm^2')}`);
  }
  // k_c · f_c,0,d · A in N, das Ergebnis in kN; „=“ nur, wenn die gezeigten Zahlen aufgehen
  const nLine = (a, nText) => {
    const [kc, area] = [f(a.kc, 3), f(a.A, 0)];
    return `N_{K,Rd${subComma(a)}} = k_{c${subComma(a)}} \\cdot f_{c,0,d}${etaW < 1 ? ' \\cdot \\eta_w' : ''} \\cdot A = ${kc} \\cdot ${fcText} \\cdot ${area}\\,\\text{N} ${rel((num(kc) * num(fcText) * num(area)) / 1000, nText)}`;
  };
  if (ax.length > 1) {
    body += ax.map((a) => eq(`${nLine(a, knDown(a.nRd))} ${knDown(a.nRd)}${unit('kN')}`)).join('');
    body += res(`N_{K,Rd} = \\min(N_{K,Rd,y}, N_{K,Rd,z}) = \\min(${knDown(r.y.nRd)}, ${knDown(r.z.nRd)}) = ${uu(knDown(r.nRd), 'kN')}\\quad (\\text{${sameAxes ? t('beide Achsen gleich') : tr`Knicken um ${r.governing.axis}`}})`);
  } else {
    body += res(`${nLine(ax[0], knDown(r.nRd))} ${uu(knDown(r.nRd), 'kN')}`);
  }
  if (input.heightNote) body += note(input.heightNote);
  html += step(n++, t_('Knickwiderstand'), escapeHtml(material.text), body);
  return { html, next: n };
}

// ---------- Zugstab ----------
// Ein gezogener Stab knickt nicht: keine Knicklänge, nur der Querschnitt (Bruttoquerschnitt). Den ersten Schritt
// (Stab mit der Last) und den Nachweis (axialProofItems) setzt die App, die Schritte dazwischen stehen hier.

// Stahl: Erforderliche Querschnittsfläche, Gewählt. input: start, Nd (kN), fy (N/mm²), chosen (column-check.js
// steelTension; ohne passendes Profil null: dann nur der erste Schritt), profile (cm wie column-check.js), grade (für
// die Nachschlage-Marke C5), hint (Untertitel „Gewählt“), sketch (eigene Skizze). Liefert { html, next }.
export function steelTensionSteps(input, step) {
  const { Nd, fy, chosen: r, profile: p, grade } = input;
  let n = input.start;
  let html = '';
  const aErf = (Nd * GAMMA_M1) / (fy / 10);
  const [ndText, fyText, aErfText] = [kn(Nd), f(fy / 10, 1), upFixed(aErf, 2)];
  html += step(n++, t_('Erforderliche Querschnittsfläche'), t_('Zug'),
    given(`f<sub>y</sub> = ${fy} N/mm² = ${fyText} kN/cm², γ<sub>M1</sub> = ${GAMMA_M1} (SIA 263)`)
    + res(`A_{${subReq()}} = \\dfrac{N_d \\cdot \\gamma_{M1}}{f_y} = \\dfrac{${ndText}\\,\\text{kN} \\cdot ${GAMMA_M1}}{${fyText}\\,\\text{kN/cm}^2} ${rel((num(ndText) * GAMMA_M1) / num(fyText), aErfText)} ${uu(aErfText, 'cm^2')}`)
    + note(t('Aus N<sub>d</sub> ≤ N<sub>t,Rd</sub> = A · f<sub>y</sub> / γ<sub>M1</sub>.')));
  if (!r || !p) return { html, next: n };
  const enough = p.A >= aErf - 1e-9;
  html += step(n++, t_`Gewählt: ${escapeHtml(p.n)}`, input.hint || '', withSketch(input.sketch || steelSectionSvg(p), tr`${escapeHtml(p.n)} · auf Zug trägt die ganze Fläche A. Masse in mm.`,
    givenSrc(tr`Profilwerte ${escapeHtml(p.n)}: A = ${f(p.A, 2)} cm², ${f(p.g, 1)} kg/m`, lookupRef(c5Page(p.f, 'section', p.n, grade)))
    + eq(`A = ${f(p.A, 2)}${unit('cm^2')} ${enough ? '\\ge' : '<'} A_{${subReq()}} = ${aErfText}${unit('cm^2')}${checkMark(enough)}`)
    + res(`N_{t,Rd} = \\dfrac{A \\cdot f_y}{\\gamma_{M1}} = \\dfrac{${f(p.A, 2)} \\cdot ${fyText}}{${GAMMA_M1}} ${rel((num(f(p.A, 2)) * num(fyText)) / GAMMA_M1, knDown(r.nRd))} ${uu(knDown(r.nRd), 'kN')}`)
    + note(t('Bruttoquerschnitt. Hat der Anschluss Schraubenlöcher, zusätzlich den Nettoquerschnitt nachweisen: N<sub>u,Rd</sub> = 0.9 · A<sub>net</sub> · f<sub>u</sub> / γ<sub>M2</sub> mit γ<sub>M2</sub> = 1.25 (SIA 263).'))));
  return { html, next: n };
}

// Holz: Zugfestigkeit, Erforderliche Querschnittsfläche, Zugwiderstand. input: start, r (column-check.js timberTension),
// material ({ text, glulam, ft0d }), grade ('C24' …), etaW, exposureText (z. B. „Feuchteklasse 2“), auto (Querschnitt
// automatisch gesucht bzw. aus der Liste gewählt, sonst „von Hand“). Liefert { html, next }.
export function timberTensionSteps(input, step) {
  const { r, material, grade, etaW = 1, exposureText = '', auto = false } = input;
  let n = input.start;
  let html = '';
  const round = r.section.shape === 'round';
  const name = round ? `Ø ${f(r.d, 0)} mm` : `b/h = ${f(r.b, 0)}/${f(r.h, 0)} mm`;
  const section = round ? `\\varnothing\\,${f(r.d, 0)}` : `b/h = ${f(r.b, 0)}/${f(r.h, 0)}`;
  const [ftText, ft1, aText, ndText, aErfText, nText] = [f(r.ft0d, 2), f(material.ft0d, 1), f(r.section.A, 0), kn(r.Nd), upFixed(r.aErf, 0), knDown(r.nRd)];
  // f_t,0,d ist aus f_t,0,k / γ_M hergeleitet, nicht aus der HBT abgelesen: darum ohne Seitenangabe
  html += step(n++, t_('Zugfestigkeit'), alongGrainHint(material.text),
    // Herleitung f_t,0,k / γ_M als Angabe: bleibt wie f_c,0,d der Druckstütze auch in der Prüfungsstufe stehen
    given(ft0dText(grade, material.ft0d))
    + (etaW < 1
      ? given(`η<sub>w</sub> = ${etaW} (${exposureText})`) + res(`f_{t,0,d} = ${ft1} \\cdot ${etaW} ${rel(num(ft1) * etaW, ftText)} ${uu(ftText, 'N/mm^2')}`)
      : res(`f_{t,0,d} = ${uu(ftText, 'N/mm^2')}`))
    + note(material.glulam
      ? t('Brettschichtholz, γ<sub>M</sub> = 1.5: hergeleitet wie f<sub>m,d</sub> und f<sub>c,0,d</sub> der HBT 2021 – mit der eigenen HBT-Ausgabe vergleichen.')
      : t('Vollholz, γ<sub>M</sub> = 1.7: hergeleitet wie f<sub>m,d</sub> und f<sub>c,0,d</sub> der HBT 2021 – mit der eigenen HBT-Ausgabe vergleichen.')));
  html += step(n++, t_('Erforderliche Querschnittsfläche'), '',
    res(`A_{${subReq()}} = \\dfrac{N_d}{f_{t,0,d}} = \\dfrac{${ndText} \\cdot 10^3}{${ftText}} ${rel((num(ndText) * 1000) / num(ftText), aErfText)} ${uu(aErfText, 'mm^2')}`)
    + res(`\\text{${auto ? t('gewählt: ') : t('gewählt (von Hand): ')}} ${uu(section, 'mm')}`));
  const [dText, bText, hText] = [f(r.d, 0), f(r.b, 0), f(r.h, 0)];
  const area = round
    ? eq(`A = \\dfrac{\\pi \\cdot d^2}{4} = \\dfrac{\\pi \\cdot ${dText}^2}{4} ${rel((Math.PI * num(dText) ** 2) / 4, aText)} ${aText}${unit('mm^2')}`)
    : eq(`A = b \\cdot h = ${bText} \\cdot ${hText} ${rel(num(bText) * num(hText), aText)} ${aText}${unit('mm^2')}`);
  html += step(n++, t_('Zugwiderstand'), name, withSketch(timberSectionSvg({ shape: r.section.shape, b: r.b, h: r.h, d: r.d }), tr`${name} · auf Zug trägt die ganze Fläche.`,
    area
    + res(`N_{t,Rd} = f_{t,0,d} \\cdot A = ${ftText} \\cdot ${aText}\\,\\text{N} ${rel((num(ftText) * num(aText)) / 1000, nText)} ${uu(nText, 'kN')}`)
    + note(t('Bruttoquerschnitt. Bohrungen, Einschnitte und Verbindungsmittel schwächen das Holz: Am Anschluss mit dem Nettoquerschnitt nachweisen – dort entscheidet sich ein Zugstab aus Holz meistens.'))));
  return { html, next: n };
}
