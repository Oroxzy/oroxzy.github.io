// Tests: Lösungsweg (solution.js, explain.js) – alle lösbaren Beispiele in DE und EN mit 1, 2 und 3 Dezimalen:
// Gliederung (lückenlose Nummern, jeder Schritt zeigt in „Prüfung“ etwas), jede Stabkraft und Lagerkraft des Kerns mit
// Wert und Zug/Druck bzw. Pfeil, kein NaN/undefined/−0.00, „≈“ nur wo nötig (jede Ergebniszeile wird mit den
// gezeigten Zahlen unabhängig nachgerechnet), kein Cramer/Matrix im Hauptweg, keine deutschen Wörter im Englischen;
// Stichproben von Hand wie in StatiCulator; labil/unbestimmt/stecken geblieben; Ritterschnitt (Trapez, vorb2-pruefung).
import { COLORS } from './colors.js';
import { EXAMPLES } from './examples.js';
import { solveTruss } from './truss-core.js';
import { planSolution } from './truss-plan.js';
import { ritterCut, ritterForBar } from './ritter.js';
import { renderSolution, renderRitter, primeFirst, sigText, angleText, lenText } from './solution.js';
import { stepOutline, outlineErrors } from '../shared/steps.js';
import { setLanguage } from './i18n.js';
import { fixed, grouped } from '../shared/format.js';
import { barLabel, texLabel, supportLetters, reactsX, reactsZ, groupTex, groupText } from './model.js';

const DEG = Math.PI / 180;
const decode = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const clone = (m) => JSON.parse(JSON.stringify(m));

// Wörter, die solution.js als HTML neben die Formel setzt (Schrift der Oberfläche), für die Prüfung wieder in die
// TeX-Zeile holen: „<code>X</code> <span class="fw-sol-word">(Druck)</span>“ → „X\ \ \text{(Druck)}“, ein Wort davor
// (fw-sol-lead, „Kontrolle“) → „\text{Kontrolle}\ X“. Ohne KaTeX (Node, tests.html) steht jede Formel in <code>.
function flatten(html) {
  return String(html)
    .replace(/<div class="sol-(eq|res)([^"]*)"><span class="fw-sol-lead">([^<]*)<\/span> <code>([^<]*)<\/code><\/div>/g, (m, k, c, lead, code) => `<div class="sol-${k}${c}"><code>\\text{${lead}}\\ ${code}</code></div>`)
    .replace(/<div class="sol-(eq|res)([^"]*)"><code>([^<]*)<\/code> <span class="fw-sol-word">([^<]*)<\/span><\/div>/g, (m, k, c, code, word) => `<div class="sol-${k}${c}"><code>${code}\\ \\ \\text{${word}}</code></div>`);
}

// Tausendertrennung im TeX („1\,234.56“, groupTex in model.js) für das Nachrechnen wieder weglassen: „1234.56“
const ungroup = (tex) => String(tex).replace(/(\d)\\,(?=\d{3}(?!\d))/g, '$1');

// Schritte mit ihren Formelzeilen (Zahlen ohne Tausendertrennung): [{ html, eqs: [tex], ress: [tex], codes: [tex] }]
function sections(source) {
  const out = [];
  const html = flatten(source);
  const re = /<section class="sol-step[^"]*"[^>]*>([\s\S]*?)<\/section>/g;
  let m;
  while ((m = re.exec(html))) {
    const body = m[1];
    const eqs = [...body.matchAll(/<div class="sol-eq"><code>([\s\S]*?)<\/code><\/div>/g)].map((x) => ungroup(decode(x[1])));
    const ress = [...body.matchAll(/<div class="sol-res"><code>([\s\S]*?)<\/code><\/div>/g)].map((x) => ungroup(decode(x[1])));
    const codes = [...body.matchAll(/<code>([\s\S]*?)<\/code>/g)].map((x) => ungroup(decode(x[1])));
    out.push({ html: body, eqs, ress, codes });
  }
  return out;
}

// Gliederung ohne die Nachweis-Regel der Bemessung (der Lösungsweg eines Fachwerks endet mit der Zusammenfassung)
function shapeErrors(html) {
  return outlineErrors(stepOutline(html)).filter((e) => !/Nachweis/.test(e));
}

// Sichtbarer Text samt TeX (für die Sprachprüfung)
const plainText = (html) => decode(String(html).replace(/<\/?(sub|sup|b|i)>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');

// TeX-Ausdruck mit den gezeigten Zahlen auswerten (Winkel aus den α-Zeilen desselben Schritts)
function evalTex(expr, angles) {
  let s = expr
    .replace(/\\(sin|cos)\s*(\\[a-z]+)/g, (m, fn, letter) => (angles[letter] === undefined ? 'NaN' : `(${Math[fn](angles[letter] * DEG)})`))
    .replace(/\\(sin|cos)\s*([\d.]+)\^\{\\circ\}/g, (m, fn, deg) => `(${Math[fn](Number(deg) * DEG)})`)
    .replace(/\\left\(/g, '(').replace(/\\right\)/g, ')')
    .replace(/\\cdot/g, '*');
  // \dfrac{a}{b} → (a)/(b); übrige Klammern {…} (Produkte als Gruppe) → (…)
  s = s.replace(/\\dfrac/g, '').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\)\s*\(/g, ')/(');
  if (!/^[\d.+\-*/() eE]+$/.test(s)) return NaN;
  try {
    return Function(`"use strict"; return (${s});`)();
  } catch {
    return NaN;
  }
}

// Jede Ergebniszeile „X = Ausdruck (=|≈) Wert“ nachrechnen: „=“ genau dann, wenn der Ausdruck gerundet den Wert ergibt
function relationErrors(html, d) {
  const errors = [];
  let checked = 0;
  for (const sec of sections(html)) {
    const angles = {};
    for (const t of sec.eqs) {
      const m = t.match(/^(\\[a-z]+) = \\arctan\\left\(\\dfrac\{([\d.]+)\}\{([\d.]+)\}\\right\) (=|\\approx) ([\d.]+)\^\{\\circ\}/);
      if (m) {
        angles[m[1]] = Number(m[5]);
        const calc = Math.atan(Number(m[2]) / Number(m[3])) / DEG;
        const good = fixed(calc, m[5].split('.')[1].length) === m[5];
        if (good !== (m[4] === '=')) errors.push(`Winkel ${t}`);
        checked++;
      }
    }
    // Lagerkräfte rechnen in einer eigenen Zeile vor dem unterstrichenen Ergebnis (shared/steps.js reactionTex):
    // „B_{z} = \dfrac{240.00}{12.00} = 20.00\,\text{kN}“ – auch diese nachrechnen
    const reactionCalc = sec.eqs.filter((t) => /^[A-Z]'*_\{[xz]\} = .* (=|\\approx) -?[\d.]+\\,\\text\{kN\}$/.test(t));
    for (const t of [...sec.ress, ...reactionCalc]) {
      const m = t.match(/^(.*?) = (.*) (=|\\approx) (?:\\underline\{\\underline\{)?(-?\d+(?:\.\d+)?)/);
      // ohne Rechnung: Nullstab-Zeile „S1 = S6 = 0“ bzw. Zeile mit Text
      if (!m || /\\text\{/.test(m[2]) || /\\underline/.test(m[2]) || /[A-Za-z]_\{/.test(m[2])) continue;
      const value = evalTex(m[2], angles);
      if (!Number.isFinite(value)) {
        errors.push(`nicht auswertbar: ${t}`);
        continue;
      }
      const digits = m[4].includes('.') ? m[4].split('.')[1].length : d;
      const good = fixed(value, digits) === fixed(Number(m[4]), digits);
      if (good !== (m[3] === '=')) errors.push(`${m[3] === '=' ? '„=“ statt „≈“' : '„≈“ ohne Not'}: ${t} (gerechnet ${value})`);
      checked++;
    }
  }
  return { errors, checked };
}

const GERMAN = /\b(der|die|das|und|nicht|Knoten|Stab|Stäbe|Lager|Lagerkraft|Last|Kraft|ist|mit|ohne|zu|wird|sind|kein|keine|Druck|Zug|Bekannt|Gesucht|Nullstab|Nullstäbe|Drehpunkt|Schnitt|Teil|Regel|Kontrolle|Gleichgewicht|Zusammenfassung|links|rechts|oben|unten|Warum|Gesamtsystem|als|aus|bei|DP)\b|[äöüÄÖÜß]/;
const BAD = /NaN|undefined|\[object|[-−]0\.0+(?![0-9])/;
const MATRIX = /Cramer|Matrix|matrix|Determinante|determinant\b|pmatrix|bmatrix/;
const stripWhy = (html) => html.replace(/<details class="why">[\s\S]*?<\/details>/g, '');

// Prüft einen Lösungsweg gegen den Kern; liefert Fehlertexte
function solutionErrors(model, result, html, d, lang) {
  const errors = [];
  const secs = sections(html);
  const allRes = secs.flatMap((s) => s.ress);
  const kind = (v) => (Math.abs(v) < 0.5 * Math.pow(10, -d) ? (lang === 'en' ? 'zero-force bar' : 'Nullstab') : v > 0 ? (lang === 'en' ? 'tension' : 'Zug') : lang === 'en' ? 'compression' : 'Druck');
  model.bars.forEach((bar, i) => {
    const N = result.N[i];
    const T = primeFirst(texLabel(barLabel(model, bar.id)));
    const zero = Math.abs(N) < 0.5 * Math.pow(10, -d);
    const want = zero ? `\\underline{\\underline{${fixed(0, d)}\\,\\text{kN}}}` : `\\underline{\\underline{${fixed(N, d)}\\,\\text{kN}}}`;
    const inLine = allRes.some((t) => t.startsWith(`${T} = `) && t.includes(want) && t.includes(`\\text{(${kind(N)})`));
    const inZero = zero && allRes.some((t) => t.includes(`${T} = `) && t.includes(`\\underline{\\underline{${fixed(0, d)}\\,\\text{kN}}}`));
    if (!inLine && !inZero) errors.push(`${barLabel(model, bar.id)} = ${fixed(N, d)} fehlt im Lösungsweg`);
    // Tabelle der Zusammenfassung (ab 1 000 mit Tausendertrennung wie die Ergebnistabellen)
    const row = html.match(new RegExp(`<tr data-ref="A:${bar.id}">([\\s\\S]*?)</tr>`));
    const cell = row ? row[1] : '';
    const okRow = zero ? /colspan="2">0 \(/.test(cell) : N < 0 ? cell.includes(`>${grouped(-N, d)}</td><td class="num"></td>`) : cell.includes(`<td class="num"></td><td class="num fw-sol-t" style="--fw-col:${COLORS.tensionInk}">${grouped(N, d)}</td>`);
    if (!okRow) errors.push(`Tabelle: ${barLabel(model, bar.id)} falsch (${cell.replace(/<[^>]+>/g, ' ')})`);
  });
  const letters = supportLetters(model);
  model.supports.forEach((s, i) => {
    for (const comp of ['x', 'z']) {
      if (comp === 'x' ? !reactsX(s) : !reactsZ(s)) continue;
      const v = result.reactions[i][comp === 'x' ? 'rx' : 'rz'];
      const name = `${letters[i]}_{${comp}}`;
      const zero = Math.abs(v) < 0.5 * Math.pow(10, -d);
      const dir = comp === 'x' ? (v > 0 ? '\\rightarrow' : '\\leftarrow') : v > 0 ? '\\uparrow' : '\\downarrow';
      // Schreibweise von shared/steps.js reactionTex: ganze Zeile doppelt unterstrichen („A_{z} = 20.00 kN ↑“, „A_{x} = 0.00 kN“),
      // negativ „A_{x} = −5.00 kN ⇒ 5.00 kN ←“ (nur Betrag und Pfeil unterstrichen); „≈“ statt „=“, wenn gerundet
      const reacts = (t) => ['=', '\\approx'].some((rel) => (zero
        ? t.includes(`\\underline{\\underline{${name} ${rel} ${fixed(0, d)}\\,\\text{kN}}}`)
        : v > 0
          ? t.includes(`\\underline{\\underline{${name} ${rel} ${fixed(v, d)}\\,\\text{kN}\\ ${dir}}}`)
          : t.startsWith(`${name} ${rel} `) && t.includes(`\\Rightarrow\\ \\underline{\\underline{${fixed(-v, d)}\\,\\text{kN}\\ ${dir}}}`)));
      if (!allRes.some(reacts)) errors.push(`${name} = ${fixed(v, d)} fehlt im Lösungsweg`);
      const sum = zero ? `${name} = ${fixed(0, d)}\\,\\text{kN}` : `${name} = ${fixed(Math.abs(v), d)}\\,\\text{kN}\\ ${dir}`;
      if (!secs[secs.length - 1].ress.some((t) => t.includes(sum))) errors.push(`${name} fehlt in der Zusammenfassung`);
    }
  });
  if (BAD.test(plainText(html))) errors.push(`unzulässiger Text: ${plainText(html).match(BAD)[0]}`);
  return errors;
}

export function testGroups() {
  const groups = [];
  const solvable = EXAMPLES.filter((e) => solveTruss(e.model).ok);

  // ---------------------------------------------------------------- alle Beispiele, DE/EN, 1/2/3 Dezimalen
  {
    const checks = [];
    let relChecked = 0;
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      for (const e of solvable) {
        const result = solveTruss(e.model);
        const plan = planSolution(e.model, result, { nullCheck: true });
        for (const d of [1, 2, 3]) {
          let html = '';
          let crash = '';
          try {
            html = renderSolution(e.model, result, plan, { decimals: d, nullCheck: true, lang });
          } catch (error) {
            crash = String(error && error.stack ? error.stack : error);
          }
          const errors = crash ? [`Absturz: ${crash}`] : [...shapeErrors(html), ...solutionErrors(e.model, result, html, d, lang)];
          const rel = crash ? { errors: [], checked: 0 } : relationErrors(html, d);
          relChecked += rel.checked;
          errors.push(...rel.errors);
          if (MATRIX.test(plainText(html))) errors.push('Matrix/Cramer im Hauptweg');
          if (/class="why"/.test(html)) errors.push('„Warum?“-Box ohne Stufe „Erklärt“');
          if (lang === 'en' && GERMAN.test(plainText(html))) errors.push(`deutscher Rest: „${plainText(html).match(GERMAN)[0]}“`);
          checks.push({ ok: !errors.length, text: `${e.title} (${lang}, ${d} Dez.): ${errors.length ? errors.slice(0, 4).join(' | ') : `${stepOutline(html).steps.length} Schritte, alle Werte und Gliederung in Ordnung`}` });
        }
      }
    }
    setLanguage('de', { store: false });
    checks.push({ ok: relChecked > 1500, text: `„=“/„≈“ unabhängig nachgerechnet: ${relChecked} Zeilen` });
    groups.push({ title: 'Lösungsweg: alle Beispiele (DE/EN, 1–3 Dezimalen)', checks });
  }

  // ---------------------------------------------------------------- Stufe „Erklärt“
  {
    const checks = [];
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      for (const e of solvable) {
        const result = solveTruss(e.model);
        const plan = planSolution(e.model, result, {});
        const html = renderSolution(e.model, result, plan, { decimals: 2, explain: true });
        const secs = sections(html);
        const missing = secs.map((s, i) => (/class="why"/.test(s.html) ? null : i + 1)).filter((v) => v !== null);
        const errors = [];
        if (missing.length) errors.push(`ohne „Warum?“: Schritt ${missing.join(', ')}`);
        if (MATRIX.test(plainText(stripWhy(html)))) errors.push('Matrix/Cramer ausserhalb der „Warum?“-Box');
        if (BAD.test(plainText(html))) errors.push('NaN/undefined/−0.00');
        if (lang === 'en' && GERMAN.test(plainText(html))) errors.push(`deutscher Rest: „${plainText(html).match(GERMAN)[0]}“`);
        checks.push({ ok: !errors.length, text: `${e.title} (${lang}) erklärt: ${errors.join(' | ') || `${secs.length} Schritte, je eine „Warum?“-Box`}` });
      }
    }
    setLanguage('de', { store: false });
    const trapez = EXAMPLES.find((e) => e.id === 'trapez');
    const r = solveTruss(trapez.model);
    const html = renderSolution(trapez.model, r, planSolution(trapez.model, r, {}), { decimals: 2, explain: true });
    checks.push({ ok: /Cramer/.test(html) && !/Cramer/.test(stripWhy(html)), text: 'Cramer nur als Zusatz in der „Warum?“-Box' });
    checks.push({ ok: html.includes('als <b>Zug</b> an') && html.includes('Warum um A?'), text: 'Erklärt: Zug-Ansatz und Drehpunkt werden begründet' });
    groups.push({ title: 'Lösungsweg: Stufe „Erklärt“', checks });
  }

  // ---------------------------------------------------------------- Stichproben von Hand
  {
    const checks = [];
    const render = (id, d, opts = {}) => {
      const e = EXAMPLES.find((x) => x.id === id);
      const r = solveTruss(e.model);
      return { e, r, html: decode(flatten(renderSolution(e.model, r, planSolution(e.model, r, {}), { decimals: d, ...opts }))) };
    };
    let { html } = render('trapez', 2);
    // Lagerkräfte in der Schreibweise von shared/steps.js (wie StatiCulator): Rechnung, dann ‗B_z = 20.00 kN ↑‗
    checks.push({ ok: html.includes('B_{z} \\cdot 12.00\\,\\text{m} = 240.00\\,\\text{kNm}') && html.includes('B_{z} = \\dfrac{240.00}{12.00} = 20.00\\,\\text{kN}') && html.includes('\\underline{\\underline{B_{z} = 20.00\\,\\text{kN}\\ \\uparrow}}'), text: 'Trapez: B_z · 12.00 m = 240.00 kNm, B_z = 240.00/12.00 = 20.00 kN ↑ (ΣM um A: 10·2 + 5·4 + 10·6 + 5·8 + 10·10 = 240)' });
    checks.push({ ok: html.includes('\\Sigma M_{(A)} = 0{:}\\quad -\\htmlData{term=m:u}{\\htmlData{rot=ccw}{{\\circlearrowleft}}\\, B_{z} \\cdot 12.00\\,\\text{m}}') && html.includes('ΣM = 0 (DP: A)'), text: 'Trapez: „ΣM = 0 (DP: A)“, Gleichung „ΣM_(A) = 0: −↺ B_z · 12.00 m + …“ mit der Unbekannten zuerst' });
    checks.push({ ok: html.includes('\\alpha = \\arctan\\left(\\dfrac{2.50}{2.00}\\right) = 51.34^{\\circ}'), text: 'Trapez: α = arctan(2.50/2.00) = 51.34°' });
    checks.push({ ok: html.includes('D_{1} = \\dfrac{-20.00}{\\sin \\alpha} = \\underline{\\underline{-25.61\\,\\text{kN}}}\\ \\ \\text{(Druck)}'), text: 'Trapez, Knoten 1: D1 = −20.00/sin α = −25.61 kN (Druck)' });
    checks.push({ ok: html.includes('U_{1} = 25.61\\cdot \\sin \\alpha') === false && html.includes('U_{1} = {25.61\\cdot \\cos \\alpha} = \\underline{\\underline{16.00\\,\\text{kN}}}\\ \\ \\text{(Zug)}'), text: 'Trapez, Knoten 1: U1 = 25.61 · cos α = 16.00 kN (Zug)' });
    // −10/sin 51.34° + 25.61 = 12.8034 → 12.80, genau 12.8062 → 12.81: „≈“
    checks.push({ ok: html.includes('D_{2} = \\dfrac{-10.00}{\\sin \\alpha} + 25.61 \\approx \\underline{\\underline{12.81\\,\\text{kN}}}'), text: 'Trapez, Knoten 2: D2 = −10.00/sin α + 25.61 ≈ 12.81 (gerechnet 12.80, genau 12.806)' });
    // „=“ vor 0.00 kNm ohne Klammern: nur so darf die Zeile am Handy davor umbrechen (Prüfrunde 19.12., 320 px)
    checks.push({ ok: html.includes('\\Sigma M_{(B)} = ') && /\\Sigma M_\{\(B\)\} = [^<]* = 0\.00\\,\\text\{kNm\}\\ \\ \{\\color\{#15803d\}\\checkmark\}/.test(html) && !html.includes('{=}\\;0.00'), text: 'Trapez: Kontrolle ΣM um B = 0 ✓ (das „=“ darf am Handy umbrechen)' });
    checks.push({ ok: !html.includes('\\begin{') && !/det\s*=/.test(html), text: 'Trapez: keine Matrix, keine Determinante' });
    ({ html } = render('sichel-kurs', 2));
    checks.push({ ok: html.includes('B_{z} = \\dfrac{219.00}{12.00} = 18.25\\,\\text{kN}') && html.includes('\\underline{\\underline{B_{z} = 18.25\\,\\text{kN}\\ \\uparrow}}'), text: 'Sichel: B_z = (6·20 + 3.5·4 + 8.5·10)/12 = 219.00/12.00 = 18.25 kN' });
    checks.push({ ok: html.includes('A_{z} = 20.00 + 4.00 + 10.00 - 18.25 = 15.75\\,\\text{kN}') && html.includes('\\underline{\\underline{A_{z} = 15.75\\,\\text{kN}\\ \\uparrow}}'), text: 'Sichel: A_z = 34.00 − 18.25 = 15.75 kN' });
    checks.push({ ok: html.includes('O_{1} = \\dfrac{-{U_{1}\\cdot \\cos \\beta}}{\\cos \\alpha} = -{1.1275\\cdot U_{1}}') && html.includes('U_{1} = \\dfrac{-15.75}{-0.3410} \\approx \\underline{\\underline{46.21'), text: 'Sichel, Knoten 1: Einsetzungsverfahren O1 = −1.1275 · U1, U1 = −15.75/−0.3410 ≈ 46.21 (gerechnet 46.19)' });
    ({ html } = render('la1-a5', 1));
    checks.push({ ok: html.includes('ΣM = 0 (DP: A)') && html.includes('B_{z} = \\dfrac{100.00}{4.00} = 25.0\\,\\text{kN}') && html.includes('\\underline{\\underline{B_{z} = 25.0\\,\\text{kN}\\ \\uparrow}}'), text: 'Dreiecksfachwerk (A = Loslager): ΣM um A, B_z = 100.00/4.00 = 25.0 kN' });
    // 25.00 / sin 39.81° = 39.048 → 39.0, genau 39.051 → 39.1: „≈“
    checks.push({ ok: html.includes('S_{1} = \\dfrac{25.00}{\\sin \\alpha} \\approx \\underline{\\underline{39.1\\,\\text{kN}}}'), text: 'Dreiecksfachwerk, 1 Dezimale: S1 = 25.00/sin α ≈ 39.1 (gerechnet 39.05 → 39.0)' });
    ({ html } = render('kap4-b8', 2));
    checks.push({ ok: html.includes('F_{1,x} = 2.00\\cdot\\cos 45.00^{\\circ} = 1.41\\,\\text{kN}\\ \\rightarrow'), text: 'Bock mit zwei Lasten: schräge Last zerlegt, F1,x = 2.00 · cos 45.00° = 1.41 kN →' });
    checks.push({ ok: html.includes('B_{x} = -{10.22\\cdot \\cos \\alpha} \\approx -5.41\\,\\text{kN}') && html.includes('B_{x} = -5.41\\,\\text{kN}\\ \\Rightarrow\\ \\underline{\\underline{5.41\\,\\text{kN}\\ \\leftarrow}}'), text: 'Bock mit zwei Lasten, zwei Festlager: B_x aus dem Knoten, −5.41 kN ⇒ 5.41 kN ←' });
    ({ html } = render('kap4-b10', 2));
    checks.push({ ok: html.includes('Regel 2') && /V_\{1\} = \\underline\{\\underline\{0\.00\\,\\text\{kN\}\}\}/.test(html) && html.includes('\\text{Kontrolle}\\ \\Sigma V\\;{=}\\;0:\\quad 0\\;{=}\\;0'), text: 'Rechteck mit Diagonale: Nullstab nach Regel 2, Kontrolle ΣV: 0 = 0' });
    ({ html } = render('uebpr-a4', 2));
    checks.push({ ok: html.includes('Regel 1') && html.includes('Regel 2'), text: 'Quadrat mit Nullstäben: Nullstäbe nach Regel 1 und 2' });
    groups.push({ title: 'Lösungsweg: Stichproben von Hand', checks });
  }

  // ---------------------------------------------------------------- labil, unbestimmt, stecken geblieben, beweglich
  {
    const checks = [];
    const labil = EXAMPLES.find((e) => e.id === 'kap5-bild21-labil');
    let r = solveTruss(labil.model);
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      const html = renderSolution(labil.model, r, null, { decimals: 2 });
      const text = plainText(html);
      const ok = (lang === 'de' ? /trotzdem labil/.test(text) && /Bewegliche Knoten: /.test(text) && /Diagonale/.test(text) : /unstable nevertheless/.test(text) && /Movable nodes: /.test(text) && !GERMAN.test(text)) && !shapeErrors(html).length;
      checks.push({ ok, text: `Feld ohne Diagonale (labil trotz s = 2k − 3, ${lang}): Zählung ✓, trotzdem labil, bewegliche Knoten genannt` });
    }
    setLanguage('de', { store: false });
    const over = clone(EXAMPLES.find((e) => e.id === 'trapez').model);
    over.bars.push({ id: 11, a: 1, b: 3, name: 'X' });
    r = solveTruss(over);
    let html = renderSolution(over, r, null, { decimals: 2 });
    checks.push({ ok: r.status === 'indeterminate' && /statisch unbestimmt/.test(html) && /12 &gt; 2\\cdot 7 - 3 = 11|12 > 2\\cdot 7 - 3 = 11/.test(html) && /zu viel/.test(html), text: 'Trapez mit Zusatzstab: „12 > 2·7 − 3 = 11, statisch unbestimmt, 1 zu viel“' });
    html = renderSolution(over, solveTruss({ ...over, bars: [] }), null, {});
    checks.push({ ok: /sol-blocked/.test(html) && /Noch kein Fachwerk/.test(html), text: 'leeres Fachwerk: „Noch kein Fachwerk“ statt Lösungsweg' });

    // Prisma aus zwei Dreiecken: jeder Knoten hat 3 Stäbe → Knotenverfahren bleibt stecken
    const stuck = {
      v: 1, title: '',
      nodes: [[0, 0], [8, 0], [4, 6], [2.5, 1.5], [5.5, 1], [4.5, 3.5]].map(([x, z], id) => ({ id, x, z, name: '' })),
      bars: [[0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 3], [0, 3], [1, 4], [2, 5]].map(([a, b], id) => ({ id, a, b, name: '' })),
      supports: [{ node: 0, kind: 'fest', side: 'unten' }, { node: 1, kind: 'los', side: 'unten' }],
      loads: [{ id: 0, node: 2, F: 10, angle: 270, name: '' }, { id: 1, node: 5, F: 5, angle: 0, name: '' }],
    };
    r = solveTruss(stuck);
    const plan = planSolution(stuck, r, {});
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      html = renderSolution(stuck, r, plan, { decimals: 2, explain: lang === 'en' });
      const errors = [...shapeErrors(html), ...solutionErrors(stuck, r, html, 2, lang)];
      const text = plainText(html);
      const ok = plan.status === 'stuck' && !errors.length && (lang === 'de' ? /bleibt stecken/.test(text) && /Ritterschnitt, z\. B\. durch S7, S8, S9/.test(text) : /gets stuck/.test(text) && /method of sections, e\.g\. through S7, S8, S9/.test(text) && !GERMAN.test(text));
      checks.push({ ok, text: `Prisma (kein einfaches Fachwerk, ${lang}): „bleibt stecken“, offene Stäbe mit Werten, Vorschlag Ritterschnitt S7, S8, S9${errors.length ? ` – ${errors.slice(0, 3).join(' | ')}` : ''}` });
    }
    setLanguage('de', { store: false });

    // Kap. 4 B10 wie im Kurs mit Fest + Los: an B nur ein senkrechter Stab → B_x = 0, beweglich aber im Gleichgewicht
    const b10 = clone(EXAMPLES.find((e) => e.id === 'kap4-b10').model);
    b10.supports = [{ node: 2, kind: 'los', side: 'unten' }, { node: 3, kind: 'fest', side: 'unten' }];
    r = solveTruss(b10);
    html = renderSolution(b10, r, planSolution(b10, r, {}), { decimals: 2 });
    const dec = decode(flatten(html));
    checks.push({ ok: r.ok && dec.includes('4 < 2\\cdot 4 - 3 = 5') && dec.includes('beweglich, aber im Gleichgewicht') && dec.includes('B<sub>x</sub> = 0') && dec.includes('\\Sigma H\\;{=}\\;0:\\quad 0\\;{=}\\;0') && !solutionErrors(b10, r, html, 2, 'de').length, text: 'Rechteck mit Diagonale, Fest + Los: „4 < 2·4 − 3 = 5“, beweglich aber im Gleichgewicht, B_x = 0, Kontrolle ΣH: 0 = 0' });

    // ohne Planer: Bestimmtheit und Ergebnisse
    const trapez = EXAMPLES.find((e) => e.id === 'trapez');
    r = solveTruss(trapez.model);
    html = renderSolution(trapez.model, r, null, { decimals: 2 });
    checks.push({ ok: stepOutline(html).steps.length === 2 && !shapeErrors(html).length && html.includes('data-ref="A:0"'), text: 'ohne Planer (plan = null): Bestimmtheit und Zusammenfassung' });
    // Drehpunkt wie Desktop
    html = renderSolution(EXAMPLES.find((e) => e.id === 'la1-a5').model, solveTruss(EXAMPLES.find((e) => e.id === 'la1-a5').model), planSolution(EXAMPLES.find((e) => e.id === 'la1-a5').model, solveTruss(EXAMPLES.find((e) => e.id === 'la1-a5').model), {}), { pivot: 'fixed' });
    checks.push({ ok: html.includes('ΣM = 0 (DP: B)'), text: 'Dreiecksfachwerk, Option pivot: \'fixed\': Drehpunkt ist das Festlager (DP: B)' });
    groups.push({ title: 'Lösungsweg: labil, unbestimmt, stecken geblieben', checks });
  }

  // ---------------------------------------------------------------- Ritterschnitt
  {
    const checks = [];
    const trapez = EXAMPLES.find((e) => e.id === 'trapez');
    let r = solveTruss(trapez.model);
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      for (const d of [1, 2]) {
        const html = renderRitter(trapez.model, r, ritterCut(trapez.model, r, [6, 8, 2]), { decimals: d, explain: d === 2 });
        const dec = decode(flatten(html));
        const zug = lang === 'en' ? 'tension' : 'Zug';
        const druck = lang === 'en' ? 'compression' : 'Druck';
        const rel = relationErrors(html, d);
        const errors = [...shapeErrors(html), ...rel.errors];
        if (!dec.includes(`O_{1} = \\dfrac{-60.00}{2.50} = \\underline{\\underline{${fixed(-24, d)}\\,\\text{kN}}}\\ \\ \\text{(${druck})}`)) errors.push('O1');
        if (!dec.includes(lang === 'en' ? 'from ΣM = 0 (about 3)' : 'aus ΣM = 0 (DP: 3)')) errors.push('DP 3');
        if (!dec.includes('\\Sigma V\\;{=}\\;0:\\quad -F_{1} - F_{5} + A_{z} + {D_{3}\\cdot \\sin\\alpha}\\;{=}\\;0') || !dec.includes(`\\underline{\\underline{${fixed(-6.4031242374, d)}\\,\\text{kN}}}\\ \\ \\text{(${druck})}`)) errors.push('D3 über ΣV');
        if (!dec.includes(`U_{2} = \\dfrac{70.00}{2.50} = \\underline{\\underline{${fixed(28, d)}\\,\\text{kN}}}\\ \\ \\text{(${zug})}`)) errors.push('U2');
        if (!dec.includes(lang === 'en' ? 'Section 1–1' : 'Schnitt 1–1')) errors.push('Titel Schnitt 1–1');
        if (lang === 'en' && GERMAN.test(plainText(html))) errors.push(`deutscher Rest „${plainText(html).match(GERMAN)[0]}“`);
        if (BAD.test(plainText(html))) errors.push('NaN/−0.00');
        checks.push({ ok: !errors.length, text: `Trapez, Schnitt O1–D3–U2 (${lang}, ${d} Dez.): O1 = −60/2.5 = −24 um Knoten 3, D3 über ΣV, U2 = 70/2.5 = 28${errors.length ? ` – ${errors.join(' | ')}` : ''}` });
      }
    }
    setLanguage('de', { store: false });
    const vorb = EXAMPLES.find((e) => e.id === 'vorb2-pruefung');
    r = solveTruss(vorb.model);
    let html = decode(flatten(renderRitter(vorb.model, r, ritterForBar(vorb.model, r, 5), { decimals: 1 })));
    checks.push({ ok: html.includes('aus ΣM = 0 (DP: 23)') && html.includes('\\Sigma M_{(23)} = 0{:}\\quad ') && html.includes('S_{35} \\cdot 2.50\\,\\text{m} = 50.00\\,\\text{kNm}') && html.includes('S_{35} = \\dfrac{50.00}{2.50} = \\underline{\\underline{20.0\\,\\text{kN}}}\\ \\ \\text{(Zug)}') && !relationErrors(html, 1).errors.length, text: 'Parallelgurtträger mit Kragarmen: Stab 35 mit ΣM um DP 23 → 50.00/2.50 = 20.0 kN (Zug)' });
    html = decode(flatten(renderRitter(vorb.model, r, ritterForBar(vorb.model, r, 10), { decimals: 1 })));
    checks.push({ ok: html.includes('aus ΣV = 0') && html.includes('\\Sigma V\\;{=}\\;0:\\quad -F_{1} - F_{2} + A_{z} + {S_{40}\\cdot \\sin\\alpha}\\;{=}\\;0') && html.includes('\\underline{\\underline{14.1\\,\\text{kN}}}\\ \\ \\text{(Zug)}') && !relationErrors(html, 1).errors.length, text: 'Parallelgurtträger mit Kragarmen: Stab 40 über ΣV (Gurte parallel) → 14.1 kN (Zug)' });
    html = renderRitter(vorb.model, r, ritterForBar(vorb.model, r, 5), { decimals: 2, explain: true });
    checks.push({ ok: /Warum um Knoten 23\?/.test(html) && !shapeErrors(html).length, text: 'Ritterschnitt erklärt: „Warum um Knoten 23?“' });
    // alle Vorschläge aller Beispiele: Werte gegen den Kern
    let count = 0;
    const errors = [];
    for (const e of EXAMPLES.filter((x) => solveTruss(x.model).ok)) {
      const res = solveTruss(e.model);
      for (const bar of e.model.bars) {
        const cut = ritterForBar(e.model, res, bar.id);
        if (!cut.ok) continue;
        const out = renderRitter(e.model, res, cut, { decimals: 2 });
        const N = res.N[e.model.bars.indexOf(bar)];
        const T = primeFirst(texLabel(barLabel(e.model, bar.id)));
        const want = Math.abs(N) < 0.005 ? `\\underline{\\underline{0.00\\,\\text{kN}}}` : `\\underline{\\underline{${fixed(N, 2)}\\,\\text{kN}}}`;
        const rel = relationErrors(out, 2);
        if (!sections(out).some((s) => s.ress.some((t) => t.startsWith(`${T} = `) && t.includes(want))) || rel.errors.length || shapeErrors(out).length || BAD.test(plainText(out))) errors.push(`${e.title}, Stab ${barLabel(e.model, bar.id)}`);
        count++;
      }
    }
    checks.push({ ok: !errors.length && count > 50, text: `Ritterschnitt „nur dieser Stab“ für alle Stäbe aller Beispiele: ${count} Rechnungen${errors.length ? `, falsch: ${errors.slice(0, 6).join('; ')}` : ', Werte und „≈“ stimmen'}` });
    const bad = renderRitter(trapez.model, solveTruss(trapez.model), ritterCut(trapez.model, solveTruss(trapez.model), [0, 6, 7]), {});
    checks.push({ ok: /sol-error/.test(bad) && /Knotengleichgewicht/.test(bad), text: 'ungültiger Schnitt (3 Stäbe um einen Knoten): Meldung statt Rechnung' });
    // Kurs Schnitt 1–1 durch D1 und U1 (2 Stäbe): U1 aus ΣM um Knoten 2, D1 aus ΣV
    const c11 = decode(flatten(renderRitter(trapez.model, solveTruss(trapez.model), ritterCut(trapez.model, solveTruss(trapez.model), [0, 1]), { decimals: 2, explain: true })));
    checks.push({ ok: !/sol-error/.test(c11) && !shapeErrors(c11).length && /U1 aus ΣM = 0 \(DP: 2\)/.test(plainText(c11)) && c11.includes('16.00') && c11.includes('-25.61') && /Warum nur zwei Stäbe\?/.test(c11), text: 'Schnitt 1–1 (D1, U1): U1 = 16.00 kN aus ΣM um Knoten 2, D1 = −25.61 kN aus ΣV, Erklärung „Warum nur zwei Stäbe?“' });
    // Seitenwahl begründet (Kragarm, Stab 35 der Prüfungsvorbereitung)
    const vorb35 = EXAMPLES.find((e) => e.id === 'vorb2-pruefung');
    const r35 = solveTruss(vorb35.model);
    const t35 = plainText(decode(flatten(renderRitter(vorb35.model, r35, ritterForBar(vorb35.model, r35, vorb35.model.bars.find((b) => b.name === '35').id), { decimals: 2 }))));
    checks.push({ ok: /Gerechnet am kürzeren Teil/.test(t35) && /DP: 23/.test(t35), text: 'Ritter am Kragarm: am kürzeren Teil gerechnet und begründet, Drehpunkt 23' });
    groups.push({ title: 'Lösungsweg: Ritterschnitt', checks });
  }

  // ---------------------------------------------------------------- Darstellung (Review: dunkel, Handy, Namen)
  {
    const checks = [];
    const sketchIssues = [];
    let sketches = 0;
    for (const e of solvable) {
      const r = solveTruss(e.model);
      const html = renderSolution(e.model, r, planSolution(e.model, r, {}), { decimals: 2 });
      for (const svg of html.match(/<svg class="fw-node-fbd"[\s\S]*?<\/svg>/g) || []) {
        sketches++;
        // feste Farben nur als color="…" an den Rollen-Gruppen, alles andere in currentColor (dunkles Thema per CSS)
        if (/(stroke|fill)="#/.test(svg)) sketchIssues.push(`${e.title}: feste Farbe an einem Element`);
        if (/\sstyle="/.test(svg)) sketchIssues.push(`${e.title}: Inline-Stil`);
        const colored = [...svg.matchAll(/<g class="fws-([a-z]+)"( color="#[0-9a-f]{6}")?/g)];
        if (!colored.length || colored.some((m) => m[1] !== 'stub' && m[1] !== 'load' && !m[2])) sketchIssues.push(`${e.title}: Rolle ohne Farbe`);
        const vb = svg.match(/viewBox="(-?\d+) (-?\d+) (\d+) (\d+)"/);
        if (!vb || Number(vb[3]) > 300 || Number(vb[4]) > 240 || Number(vb[3]) < 60) sketchIssues.push(`${e.title}: Ausschnitt ${vb ? vb.slice(1).join(' ') : '?'}`);
      }
    }
    checks.push({ ok: sketches > 80 && !sketchIssues.length, text: `Freischnittskizzen: ${sketches} Skizzen, Farben je Rolle über color/currentColor (dunkles Thema per css/solution.css), Ausschnitt ohne Leerraum${sketchIssues.length ? ` – ${[...new Set(sketchIssues)].slice(0, 4).join(' | ')}` : ''}` });
    const trapez = EXAMPLES.find((e) => e.id === 'trapez');
    const r = solveTruss(trapez.model);
    const html = renderSolution(trapez.model, r, planSolution(trapez.model, r, {}), { decimals: 2 });
    const dec = decode(html);
    checks.push({ ok: !/style="color:#/.test(html) && html.includes(`class="num fw-sol-c" style="--fw-col:${COLORS.compressionInk}"`) && /class="sol-res fw-sol-table"/.test(html), text: 'Zusammenfassung: Zug/Druck über Klassen (hell aus colors.js, dunkel aus css/solution.css)' });
    checks.push({ ok: dec.includes('\\htmlData{rot=cw}{{\\circlearrowright}}\\, ') && dec.includes('\\htmlData{rot=ccw}{{\\circlearrowleft}}\\, ') && !dec.includes('\\curvearrow') && !dec.includes('\\color{#1d4ed8}'), text: 'Drehpfeile vor dem Glied wie in allen Apps (shared/steps.js turn), Farbe über data-rot (hell und dunkel)' });
    checks.push({ ok: html.includes('<div class="sol-res fw-sol-text">keine Nullstäbe nach den Regeln 1, 2, 3</div>') && /<div class="sol-res"><code>\{11 = 2\\cdot 7 - 3\}[^<]*<\/code> <span class="fw-sol-word">\(statisch bestimmt\)<\/span><\/div>/.test(html), text: 'Handy: Textzeilen als HTML, Gleichung „11 = 2·7 − 3“ als Gruppe, Urteil als Text dahinter' });
    checks.push({ ok: dec.includes("D'_{1} = \\dfrac{-20.00}{\\sin \\alpha}") && !dec.includes("D_{1}'") && html.includes('D′<sub>1</sub>') && !html.includes('</sub>′') && /D′<tspan dy="3\.5" font-size="9">1<\/tspan>/.test(html), text: 'Stabnamen mit Index, Strich direkt am Buchstaben: D′₁ in TeX, HTML und Skizze' });
    checks.push({ ok: html.includes('<div class="fw-node-step"><div class="fw-node-flex"><div class="fw-node-sketch">'), text: 'Knotenschritt: Skizze und Rechnung in .fw-node-flex (breit nebeneinander, schmal Skizze darüber)' });
    // Optik-Check 2: Wörter als HTML (K1), Unbekannte neutral (S1), Drehsinn ohne Blau/Orange (K3), Kopf oben (K10)
    const words = !/\\text\{\(?(Druck|Zug|Nullstab|Kontrolle|Am Teil)/.test(dec) && html.includes('<span class="fw-sol-word">(Druck)</span>') && html.includes('<span class="fw-sol-word">(Zug)</span>') && html.includes('<span class="fw-sol-lead">Kontrolle</span> <code>');
    const cutHtml = renderRitter(trapez.model, r, ritterCut(trapez.model, r, [6, 8, 2]), { decimals: 2 });
    checks.push({ ok: words && cutHtml.includes('<span class="fw-sol-lead">Am Teil:</span> <code>') && !/\\text\{[^}]*(Am Teil|Druck|Zug|Nullstab|Kontrolle)/.test(decode(cutHtml)), text: '„(Druck)“, „(Zug)“, „Kontrolle“, „Am Teil:“ als HTML in der Schrift der Oberfläche, nicht in KaTeX' });
    checks.push({ ok: html.includes(`<g class="fws-unknown" color="${COLORS.unsolved}">`) && !html.includes(`color="${COLORS.accent}"`), text: 'Freischnitt: Unbekannte schiefergrau, nicht im Petrol-Akzent (neben dem Zug-Türkis)' });
    checks.push({ ok: !/class="c?cw"/.test(html) && !html.includes('fw-rot') && html.includes('<span class="rot" data-rot="cw">↻</span>') && /data-rot=ccw|rot=ccw/.test(dec), text: 'Drehsinn ↻/↺ über data-rot (violett/grau aus shared/app.css), nicht Blau/Orange neben Zug/Druck' });
    checks.push({ ok: /<section class="sol-step fw-sol-top"><h3><span class="sol-num">\d+<\/span>Zusammenfassung/.test(html), text: 'Zusammenfassung: Kopf oben bündig neben der Tabelle' });
    setLanguage('en', { store: false });
    const en = plainText(renderSolution(trapez.model, r, planSolution(trapez.model, r, {}), { decimals: 2, explain: true }) + renderRitter(trapez.model, r, ritterCut(trapez.model, r, [6, 8, 2]), { explain: true }));
    setLanguage('de', { store: false });
    checks.push({ ok: !/\bmembers?\b/i.test(en) && /bar forces/.test(en), text: 'Englisch einheitlich „bar forces“ (kein „member“)' });
    groups.push({ title: 'Lösungsweg: Darstellung', checks });
  }

  // ---------------------------------------------------------------- Verfahren: Knoten (Einsetzen), Cramer, Ritter
  {
    const checks = [];
    let relChecked = 0;
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      for (const e of solvable) {
        const result = solveTruss(e.model);
        const plan = planSolution(e.model, result, {});
        const hasTwo = plan.steps.some((s) => s.kind === 'two');
        for (const method of ['joints', 'cramer', 'ritter']) {
          let html = '';
          let crash = '';
          try {
            html = renderSolution(e.model, result, plan, { decimals: 2, method });
          } catch (error) {
            crash = String(error && error.stack ? error.stack : error);
          }
          const errors = crash ? [`Absturz: ${crash}`] : [...shapeErrors(html), ...solutionErrors(e.model, result, html, 2, lang)];
          const rel = crash ? { errors: [], checked: 0 } : relationErrors(html, 2);
          relChecked += rel.checked;
          errors.push(...rel.errors);
          const text = plainText(html);
          if (method !== 'cramer' && MATRIX.test(text)) errors.push('Matrix/Cramer im Hauptweg');
          if (method === 'cramer' && hasTwo && !decode(html).includes('\\Delta = \\begin{vmatrix}')) errors.push('keine Determinante');
          if (!/class="sol-note sol-given fw-sol-method"/.test(html)) errors.push('Kopfzeile „Verfahren“ fehlt');
          if (lang === 'en' && GERMAN.test(text)) errors.push(`deutscher Rest: „${text.match(GERMAN)[0]}“`);
          if (BAD.test(text)) errors.push('NaN/undefined/−0.00');
          checks.push({ ok: !errors.length, text: `${e.title} (${lang}, ${method}): ${errors.length ? errors.slice(0, 4).join(' | ') : `${stepOutline(html).steps.length} Schritte, Werte und „≈“ stimmen`}` });
        }
      }
    }
    setLanguage('de', { store: false });
    checks.push({ ok: relChecked > 1500, text: `Verfahren: „=“/„≈“ unabhängig nachgerechnet: ${relChecked} Zeilen` });

    const trapez = EXAMPLES.find((e) => e.id === 'trapez');
    const r = solveTruss(trapez.model);
    const plan = planSolution(trapez.model, r, {});
    // Cramer: Matrix, Determinante und Brüche im Hauptweg (Knoten 1: D1 = 20/−0.7809, U1 = −12.494/−0.7809)
    let html = decode(flatten(renderSolution(trapez.model, r, plan, { decimals: 2, method: 'cramer' })));
    checks.push({
      ok: html.includes('\\Delta = \\begin{vmatrix} 0.6247 & 1 \\\\ 0.7809 & 0 \\end{vmatrix} = 0.6247\\cdot 0 - 1\\cdot 0.7809 = -0.7809')
        && html.includes('D_{1} = \\dfrac{20.0000}{-0.7809} = \\underline{\\underline{-25.61\\,\\text{kN}}}')
        && html.includes('U_{1} = \\dfrac{-12.4940}{-0.7809} = \\underline{\\underline{16.00\\,\\text{kN}}}')
        && html.includes('\\begin{pmatrix} 0.6247 & 1 \\\\ 0.7809 & 0 \\end{pmatrix}\\cdot\\begin{pmatrix} D_{1} \\\\ U_{1} \\end{pmatrix}'),
      text: 'Cramer, Trapez Knoten 1: Matrix, Δ = −0.7809, D1 = 20.0000/−0.7809 = −25.61, U1 = −12.4940/−0.7809 = 16.00',
    });
    const why1 = renderSolution(trapez.model, r, plan, { decimals: 2, method: 'cramer', explain: true });
    checks.push({ ok: /Von Hand oft schneller – Einsetzen:/.test(why1) && /Cramer’sche Regel/.test(why1) && !/So rechnet ein Programm/.test(why1), text: 'Cramer erklärt: „Warum?“ nennt auch das Einsetzen („Von Hand oft schneller“)' });

    // Ritter: Schnitte 1–1, 2–2, 3–3 für D1, U1, O1, D2, U2, D3, der Rest am Knoten
    const rit = renderSolution(trapez.model, r, plan, { decimals: 2, method: 'ritter' });
    const secs = sections(rit);
    const titleOf = (i) => stepOutline(rit).steps[i].title;
    const byCut = new Set();
    const byNode = new Set();
    secs.forEach((sec, i) => {
      for (const bar of trapez.model.bars) {
        const T = primeFirst(texLabel(barLabel(trapez.model, bar.id)));
        if (!sec.ress.some((t) => t.startsWith(`${T} = `))) continue;
        if (/aus Σ[MVH]/.test(titleOf(i))) byCut.add(bar.name);
        else if (/^Knoten/.test(titleOf(i))) byNode.add(bar.name);
      }
    });
    const want = ['D1', 'U1', 'O1', 'D2', 'U2', 'D3'];
    const rest = trapez.model.bars.map((b) => b.name).filter((name) => !want.includes(name));
    checks.push({
      ok: want.every((name) => byCut.has(name)) && byCut.size === want.length && rest.every((name) => byNode.has(name)) && /Ritterschnitt zuerst \(Schnitt 1–1, 2–2, 3–3\)/.test(plainText(rit)),
      text: `Ritter, Trapez: per Schnitt ${[...byCut].join(', ')}; am Knoten ${[...byNode].join(', ')} (soll D1, U1, O1, D2, U2, D3 per Schnitt 1–1 bis 3–3, Rest am Knoten)`,
    });
    const steps = stepOutline(rit).steps.map((s) => s.title);
    checks.push({ ok: steps.includes('Schnitt 1–1') && steps.includes('U1 aus ΣM = 0 (DP: 2)') && steps.includes('D1 aus ΣV = 0') && steps.includes('O1 aus ΣM = 0 (DP: 3)'), text: 'Ritter, Trapez: Schnitt 1–1 mit U1 aus ΣM um Knoten 2 und D1 aus ΣV, O1 um Knoten 3' });

    // vorb2-pruefung mit gewähltem Schnitt (35, 41, 34 als 2–2): zuerst dieser Schnitt, 35 um DP 23
    const vorb = EXAMPLES.find((e) => e.id === 'vorb2-pruefung');
    const rv = solveTruss(vorb.model);
    const ids = ['35', '41', '34'].map((name) => vorb.model.bars.find((b) => b.name === name).id);
    const vh = renderSolution(vorb.model, rv, planSolution(vorb.model, rv, {}), { decimals: 1, method: 'ritter', cut: ids, cutNumber: 2 });
    const vs = stepOutline(vh).steps.map((s) => s.title);
    const firstCut = vs.findIndex((t) => /^Schnitt /.test(t));
    const vdec = decode(flatten(vh));
    checks.push({
      ok: vs[firstCut] === 'Schnitt 2–2' && vs[firstCut + 1] === 'S35 aus ΣM = 0 (DP: 23)' && vdec.includes('S_{35} = \\dfrac{50.00}{2.50} = \\underline{\\underline{20.0\\,\\text{kN}}}')
        && /Ritterschnitt zuerst \(Schnitt 2–2,/.test(plainText(vh)) && !solutionErrors(vorb.model, rv, vh, 1, 'de').length && !shapeErrors(vh).length,
      text: `Ritter, Parallelgurtträger mit Kragarmen, gewählter Schnitt 2–2 (35, 41, 34): zuerst dieser Schnitt, S35 = 50.00/2.50 = 20.0 kN um DP 23 (${vs.slice(firstCut, firstCut + 3).join(' · ')})`,
    });
    const bad = renderSolution(trapez.model, r, plan, { decimals: 2, method: 'ritter', cut: [0, 6, 7], cutNumber: 4 });
    checks.push({ ok: /Der gewählte Schnitt lässt sich nicht rechnen/.test(bad) && !shapeErrors(bad).length, text: 'Ritter mit ungültigem gewähltem Schnitt: Hinweis, Lösungsweg trotzdem vollständig' });
    groups.push({ title: 'Lösungsweg: Verfahren (Knoten, Cramer, Ritter)', checks });
  }

  // ---------------------------------------------------------------- Hebelarm-Vorschau und Farben „je Stab“
  {
    const checks = [];
    setLanguage('de', { store: false });
    const termData = (html) => [...String(html).matchAll(/<div class="fw-terms" hidden data-terms="([^"]*)"><\/div>/g)].flatMap((m) => JSON.parse(decode(m[1])));
    let infoCount = 0;
    for (const e of solvable) {
      const result = solveTruss(e.model);
      const plan = planSolution(e.model, result, { nullCheck: true });
      const html = renderSolution(e.model, result, plan, { decimals: 2, nullCheck: true, lang: 'de' });
      const errors = [];
      let infos = [];
      try {
        infos = termData(html);
      } catch (error) {
        errors.push(`Angaben nicht lesbar: ${error.message}`);
      }
      infoCount += infos.length;
      const byKey = new Map(infos.map((i) => [i.key, i]));
      const keys = new Set([...html.matchAll(/data-term="([^"]+)"|\\htmlData\{term=([^}]+)\}/g)].map((m) => m[1] || m[2]));
      for (const k of keys) if (!byKey.has(k)) errors.push(`Glied ${k} ohne Angaben`);
      for (const i of infos) {
        const nums = [i.px, i.pz, i.x, i.z, i.lever];
        if (!nums.every(Number.isFinite)) errors.push(`${i.key}: Zahl fehlt`);
        const arm = i.comp === 'z' ? Math.abs(i.x - i.px) : Math.abs(i.z - i.pz);
        if (Math.abs(arm - i.lever) > 1e-9) errors.push(`${i.key}: Hebelarm ${i.lever} statt ${arm}`);
        if (![-1, 0, 1].includes(i.sense) || (i.lever < 1e-9) !== (i.sense === 0)) errors.push(`${i.key}: Drehsinn ${i.sense} bei Hebelarm ${i.lever}`);
        if (!/^(L|S):\d+$/.test(i.ref) || !/^S:\d+$/.test(i.pivotRef)) errors.push(`${i.key}: Verweis ${i.ref}/${i.pivotRef}`);
        if (!i.tip || /undefined|NaN/.test(i.tip) || !i.tip.includes(i.sense === 0 ? 'Hebelarm 0' : `Hebelarm ${i.leverText} m`)) errors.push(`${i.key}: Tooltip „${i.tip}“`);
      }
      const momentMethod = plan && plan.ok !== false && plan.reactions && plan.reactions.method === 'moment';
      if (momentMethod && !byKey.has('m:u')) errors.push('ΣM der Lagerkräfte ohne markierte Unbekannte');
      checks.push({ ok: !errors.length, text: `${e.title}: ${errors.length ? errors.slice(0, 4).join(' | ') : `${infos.length} Glieder der Momentensummen mit Kraft, Hebelarm und Drehpunkt für die Skizze`}` });
    }
    checks.push({ ok: infoCount > 100, text: `Hebelarm-Vorschau: ${infoCount} Glieder in allen Beispielen` });

    // Trapez von Hand: B_z um A, Hebelarm 12 m, gegen den Uhrzeigersinn; F1 2 m im Uhrzeigersinn
    const trapez = EXAMPLES.find((x) => x.id === 'trapez');
    const tr = solveTruss(trapez.model);
    const tp = planSolution(trapez.model, tr, { nullCheck: true });
    const tInfos = new Map(termData(renderSolution(trapez.model, tr, tp, { decimals: 2, lang: 'de' })).map((i) => [i.key, i]));
    const u = tInfos.get('m:u');
    const f1 = [...tInfos.values()].find((i) => i.key.startsWith('m:') && i.ref === 'L:0');
    checks.push({
      ok: !!u && u.ref === 'S:1' && u.pivotRef === 'S:0' && u.lever === 12 && u.sense === -1 && u.comp === 'z' && /B<sub>z<\/sub><\/b> gesucht, nach oben angenommen/.test(u.tip)
        && !!f1 && f1.lever === 2 && f1.sense === 1 && /dreht im Uhrzeigersinn/.test(f1.tip),
      text: 'Trapezfachwerk: B_z gesucht mit Hebelarm 12.00 m bis A (↺), F1 mit 2.00 m (↻)',
    });

    // Farben „je Stab“: Namen und Werte der Stäbe mit data-barc, Nullstäbe ohne; Rechnung bleibt nachrechenbar
    // Farben entfernen: „\htmlData{barc=3}{X}“ → „X“ (mit passender schliessender Klammer), HTML-Spans ebenso
    const strip = (html) => {
      let s = String(html).replace(/<span data-barc="\d+">([\s\S]*?)<\/span>/g, '$1');
      const open = /\\htmlData\{barc=\d+\}\{/;
      for (let m = s.match(open); m; m = s.match(open)) {
        let depth = 1;
        let i = m.index + m[0].length;
        while (i < s.length && depth > 0) {
          if (s[i] === '{') depth++;
          else if (s[i] === '}') depth--;
          i++;
        }
        s = s.slice(0, m.index) + s.slice(m.index + m[0].length, i - 1) + s.slice(i);
      }
      return s;
    };
    let painted = 0;
    for (const e of solvable) {
      const result = solveTruss(e.model);
      const plan = planSolution(e.model, result, { nullCheck: true });
      const errors = [];
      for (const method of ['joints', 'cramer', 'ritter']) {
        const sign = renderSolution(e.model, result, plan, { decimals: 2, method, colorBy: 'sign' });
        const bar = renderSolution(e.model, result, plan, { decimals: 2, method, colorBy: 'bar' });
        if (/data-barc|barc=/.test(sign)) errors.push(`${method}: Farben je Stab ohne Modus „je Stab“`);
        const tints = [...bar.matchAll(/barc=(\d+)|data-barc="(\d+)"/g)].map((m) => Number(m[1] ?? m[2]));
        painted += tints.length;
        if (tints.some((t) => !(t >= 0 && t <= 8))) errors.push(`${method}: Farbnummer ausserhalb der Palette`);
        const zeroTints = new Set(e.model.bars.map((b, i) => (Math.abs(result.N[i]) < 0.005 ? i % 9 : null)).filter((t) => t !== null));
        const liveTints = new Set(e.model.bars.map((b, i) => (Math.abs(result.N[i]) < 0.005 ? null : i % 9)).filter((t) => t !== null));
        if (tints.some((t) => zeroTints.has(t) && !liveTints.has(t))) errors.push(`${method}: Nullstab eingefärbt`);
        // ohne die Farben dieselben Formeln: jede Ergebniszeile lässt sich weiterhin nachrechnen
        const rel = relationErrors(strip(bar), 2);
        if (rel.errors.length) errors.push(`${method}: ${rel.errors.slice(0, 2).join(' | ')}`);
        const formulas = (html) => [...String(html).matchAll(/<code>([\s\S]*?)<\/code>/g)].map((m) => m[1]).join('\n');
        if (formulas(strip(bar)) !== formulas(sign)) errors.push(`${method}: Formeln ändern sich mit den Farben`);
        if (method === 'joints' && liveTints.size && !/class="fws-own" data-barc="\d+"/.test(bar)) errors.push('Knotenskizze ohne Stabfarben');
        if (method === 'joints' && e.model.loads.length && /class="fws-load"/.test(bar)) errors.push('Last in der Knotenskizze nicht orange');
      }
      checks.push({ ok: !errors.length, text: `${e.title}, Farben je Stab: ${errors.length ? errors.slice(0, 3).join(' | ') : 'Stabnamen, eingesetzte Werte, Ergebnisse und Knotenskizzen in Stabfarbe, Rechnung unverändert'}` });
    }
    checks.push({ ok: painted > 1000, text: `Farben je Stab: ${painted} eingefärbte Namen und Werte` });

    // Gewählter Drehpunkt (Darstellung und Rechnung → Drehpunkt): der Lösungsweg rechnet ΣM um dieses Lager
    let pivotB = 0;
    const pivotErrors = [];
    for (const e of solvable) {
      const result = solveTruss(e.model);
      const letters = supportLetters(e.model);
      if (!letters.includes('B')) continue;
      const planB = planSolution(e.model, result, { nullCheck: true, pivot: 'B' });
      if (!planB.ok || !planB.reactions || planB.reactions.method !== 'moment') continue;
      const html = renderSolution(e.model, result, planB, { decimals: 2, pivot: 'B' });
      const errs = [...shapeErrors(html), ...relationErrors(html, 2).errors];
      if (!html.includes('ΣM = 0 (DP: B)') || !html.includes('Kontrolle: ΣM = 0 (DP: A)')) errs.push('Drehpunkt B nicht übernommen');
      if (errs.length) pivotErrors.push(`${e.title}: ${errs.slice(0, 2).join(' | ')}`);
      pivotB++;
    }
    checks.push({ ok: pivotB >= 10 && !pivotErrors.length, text: `Drehpunkt B gewählt: ${pivotB} Beispiele rechnen ΣM um B, Kontrolle um A, alle Zeilen nachgerechnet${pivotErrors.length ? ` – ${pivotErrors.slice(0, 3).join(' · ')}` : ''}` });
    const trapezDefault = renderSolution(trapez.model, tr, planSolution(trapez.model, tr, { nullCheck: true, pivot: 'B' }), { decimals: 2 });
    checks.push({ ok: trapezDefault.includes('ΣM = 0 (DP: A)'), text: 'Ohne gewählten Drehpunkt rechnet der Lösungsweg ΣM um A' });
    // Namen mit ^ oder ~: als Zeichen setzen (\^{}, \~{}), nicht als Akzent über dem nächsten Zeichen
    checks.push({ ok: texLabel('x~') === '\\mathrm{x\\~{}}' && texLabel('a^b') === '\\mathrm{a\\^{}b}' && texLabel('R&D') === '\\mathrm{R\\&D}', text: 'Namen mit ^ und ~ werden in den Formeln als Zeichen gesetzt' });
    groups.push({ title: 'Lösungsweg: Hebelarm-Vorschau und Farben je Stab', checks });
  }

  // ---------------------------------------------------------------- Prüfrunde 05.12.: Genauigkeit der Zwischenwerte, Texte
  {
    const checks = [];
    const mk = (pts, prs, sup, ls) => ({
      v: 1, title: '',
      nodes: pts.map(([id, x, z]) => ({ id, x, z, name: '' })),
      bars: prs.map(([id, a, b]) => ({ id, a, b, name: '' })),
      supports: sup.map(([node, kind, side]) => ({ node, kind, side })),
      loads: ls.map(([id, node, F, angle]) => ({ id, node, F, angle, name: '' })),
    });
    const tri = (rise, F) => mk([[0, 0, 0], [1, 4, 0], [2, 2, rise]], [[0, 0, 2], [1, 1, 2], [2, 0, 1]], [[0, 'fest', 'unten'], [1, 'los', 'unten']], [[0, 2, F, 270]]);
    // Zufallsfachwerke #293 und #582 der Prüfung (Seed 12345) und das sehr flache Dreieck (1 mm Stich auf 4 m)
    const r293 = mk([[1, 5.5, 2], [4, 1, 3], [7, 4.25, 2], [10, 2.75, 3], [13, 3, 0.25], [16, 5.75, 0.5], [19, 0, 1.5], [22, 0.5, 1], [25, 5.5, 0.75]],
      [[5, 1, 4], [7, 4, 7], [9, 7, 1], [11, 10, 4], [13, 10, 1], [15, 13, 7], [17, 13, 1], [19, 16, 10], [21, 16, 1], [23, 19, 16], [25, 19, 7], [27, 22, 13], [29, 22, 19], [31, 25, 22], [33, 25, 19]],
      [[19, 'fest', 'unten'], [7, 'los', 'rechts']], [[0, 16, 36.5, 100], [1, 1, 60.75, 330], [2, 1, 25, 140], [3, 7, 67, 150]]);
    const r582 = mk([[1, 12, 2.5], [4, 5.5, 4.5], [7, 2.5, 3], [10, 12, 5.5], [13, 12, 0], [16, 1, 2.5], [19, 3, 2.5], [22, 10, 3.5], [25, 3.5, 5], [28, 5, 3]],
      [[5, 1, 4], [7, 4, 7], [9, 7, 1], [11, 10, 7], [13, 10, 4], [15, 13, 1], [17, 13, 4], [19, 16, 4], [21, 16, 7], [23, 19, 13], [25, 19, 16], [27, 22, 1], [29, 22, 4], [31, 25, 1], [33, 25, 16], [35, 28, 25], [37, 28, 10]],
      [[22, 'fest', 'unten'], [16, 'los', 'unten']], [[0, 28, 20, 270], [1, 7, 74, 180]]);
    // Jede Ergebniszeile mit „≈“: Mit den gezeigten Zahlen nachgerechnet höchstens 0.5 % (bzw. 2 Einheiten der letzten Stelle) daneben
    const deviationErrors = (html, d) => {
      const errors = [];
      let checked = 0;
      for (const sec of sections(html)) {
        const angles = {};
        for (const t of sec.eqs) {
          const m = t.match(/^(\\[a-z]+) = \\arctan\\left\(\\dfrac\{([\d.]+)\}\{([\d.]+)\}\\right\) (?:=|\\approx) ([\d.]+)\^\{\\circ\}/);
          if (m) angles[m[1]] = Number(m[4]);
        }
        for (const t of sec.ress) {
          const m = t.match(/^(.*?) = (.*) \\approx (?:\\underline\{\\underline\{)?(-?\d+(?:\.\d+)?)/);
          if (!m || /\\text\{/.test(m[2]) || /\\underline/.test(m[2]) || /[A-Za-z]_\{/.test(m[2])) continue;
          const value = evalTex(m[2], angles);
          const shown = Number(m[3]);
          const digits = m[3].includes('.') ? m[3].split('.')[1].length : d;
          const gap = Math.abs(value - shown);
          if (!Number.isFinite(value) || (gap > 0.005 * Math.max(Math.abs(value), Math.abs(shown)) && gap > 2 * Math.pow(10, -digits))) errors.push(`${t} (gerechnet ${value})`);
          checked++;
        }
      }
      return { errors, checked };
    };
    const cases = [
      ...solvable.map((e) => ({ title: e.title, model: e.model, decs: [0, 1, 2, 3, 4] })),
      { title: 'Zufallsfachwerk #293', model: r293, decs: [2, 3] },
      { title: 'Zufallsfachwerk #582', model: r582, decs: [2, 3] },
      { title: 'flaches Dreieck (1 mm)', model: tri(0.001, 10), decs: [2, 3] },
    ];
    let devChecked = 0;
    const devErrors = [];
    const relErrors = [];
    for (const c of cases) {
      const result = solveTruss(c.model);
      const plan = planSolution(c.model, result, {});
      for (const method of ['joints', 'cramer', 'ritter']) {
        for (const d of c.decs) {
          const html = renderSolution(c.model, result, plan, { decimals: d, method, explain: true });
          const dev = deviationErrors(html, d);
          devChecked += dev.checked;
          devErrors.push(...dev.errors.map((x) => `${c.title} ${method} d${d}: ${x}`));
          relErrors.push(...relationErrors(html, d).errors.map((x) => `${c.title} ${method} d${d}: ${x}`));
        }
      }
    }
    checks.push({ ok: devChecked > 500 && !devErrors.length, text: `„≈“ nie mehr als 0.5 % daneben (${devChecked} Zeilen mit „≈“, alle Beispiele und drei Verfahren mit 0–4 Dezimalen, Zufallsfachwerke #293/#582, flaches Dreieck)${devErrors.length ? ` – ${devErrors.slice(0, 3).join(' | ')}` : ''}` });
    checks.push({ ok: !relErrors.length, text: `dabei „=“ und „≈“ jeweils richtig gesetzt${relErrors.length ? ` – ${relErrors.slice(0, 3).join(' | ')}` : ''}` });
    // Gezielte Fälle aus der Prüfung: #293, Ritter, 3 Dezimalen zeigte „S10 = 5.446 / 0.241 ≈ 21.731“ (nachgerechnet 22.598)
    const r293html = decode(flatten(renderSolution(r293, solveTruss(r293), planSolution(r293, solveTruss(r293), {}), { decimals: 3, method: 'ritter' })));
    const s10 = r293html.match(/S_\{10\} = \\dfrac\{(-?[\d.]+)\}\{([\d.]+)\} \\approx \\underline\{\\underline\{(-?[\d.]+)/);
    const s10gap = s10 ? Math.abs(Number(s10[1]) / Number(s10[2]) - Number(s10[3])) / Math.abs(Number(s10[3])) : 1;
    checks.push({ ok: !!s10 && s10gap < 0.005, text: `Zufallsfachwerk #293, Ritter, 3 Dezimalen: ${s10 ? `S10 = ${s10[1]} / ${s10[2]} ≈ ${s10[3]}` : 'S10 fehlt'} (nachgerechnet ${(s10gap * 100).toFixed(2)} % daneben)` });
    const flatModel = tri(0.001, 10);
    const flatHtml = decode(flatten(renderSolution(flatModel, solveTruss(flatModel), planSolution(flatModel, solveTruss(flatModel), {}), { decimals: 2 })));
    checks.push({ ok: /0\.02865\^\{\\circ\}/.test(flatHtml) && !/ 0\.03\^\{\\circ\}/.test(flatHtml), text: 'flaches Dreieck: Winkel unter 1° mit 4 gültigen Stellen (0.02865° statt 0.03°)' });
    // Hilfsfunktionen
    checks.push({ ok: sigText(0.24101, 2) === '0.241' && sigText(0.24101, 2, 4) === '0.2410' && sigText(0.5, 2, 4) === '0.50' && sigText(12.346, 2) === '12.35' && sigText(0.000123456, 2) === '0.000123', text: 'sigText: gültige Stellen für kleine Werte, exakte Werte ohne Nullen' });
    checks.push({ ok: angleText(0.0286479, 2) === '0.02865' && angleText(45, 2) === '45.00' && angleText(89.971352, 2) === '89.97135' && lenText(0.0382, 2) === '0.0382' && lenText(4, 2) === '4.00', text: 'angleText/lenText: Winkel nahe 0° oder 90° und kurze Hebel mit genug Stellen' });

    // FW-14: sehr kleine Last (0.004 kN) – kein „−0.00“ beim Einsetzen, in keinem Verfahren
    const tiny = tri(2, 0.004);
    const rt = solveTruss(tiny);
    const tinyBad = [];
    for (const method of ['joints', 'cramer', 'ritter']) {
      for (const d of [1, 2]) {
        const html = renderSolution(tiny, rt, planSolution(tiny, rt, {}), { decimals: d, method, explain: true });
        if (BAD.test(plainText(html))) tinyBad.push(`${method} d${d}: ${plainText(html).match(BAD)[0]}`);
      }
    }
    checks.push({ ok: !tinyBad.length, text: `Last 0.004 kN: kein „−0.00“ im Lösungsweg (Einsetzen, Cramer, Ritter, 1–2 Dezimalen)${tinyBad.length ? ` – ${tinyBad.join(' | ')}` : ''}` });

    // FW-5: Lager halten das Fachwerk nicht (Loslager-Wirkungslinie durch das Festlager) → kein Rat „Diagonale einsetzen“
    const rot = mk([[0, 0, 0], [1, 3, 0], [2, 1.5, 2]], [[0, 0, 1], [1, 1, 2], [2, 2, 0]], [[0, 'fest', 'unten'], [1, 'los', 'links']], [[0, 2, 10, 270]]);
    const rRot = solveTruss(rot);
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      for (const explain of [false, true]) {
        const text = plainText(renderSolution(rot, rRot, null, { decimals: 2, explain }));
        const ok = rRot.errors[0]?.code === 'supportsMechanism' && (lang === 'de' ? /Lagerung hält es nicht/.test(text) && !/Diagonale/.test(text) : /supports do not hold it/.test(text) && !/diagonal/.test(text) && !GERMAN.test(text));
        checks.push({ ok, text: `Lager halten nicht (${lang}${explain ? ', erklärt' : ''}): Lösungsweg nennt die Lagerung, keine Diagonale` });
      }
    }
    // FW-21: komplexes Fachwerk (Sechseck mit drei Diagonalen) – kein Ritterschnitt möglich, also auch kein Hinweis darauf
    const hex = mk([[0, 0, 0], [1, 4, 0], [2, 6, 3], [3, 4, 6.5], [4, 0, 6], [5, -2, 3]], [[0, 0, 1], [1, 1, 2], [2, 2, 3], [3, 3, 4], [4, 4, 5], [5, 5, 0], [6, 0, 3], [7, 1, 4], [8, 2, 5]], [[0, 'fest', 'unten'], [1, 'los', 'unten']], [[0, 3, 10, 270], [1, 5, 5, 0]]);
    const rHex = solveTruss(hex);
    const hexPlan = planSolution(hex, rHex, {});
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      for (const explain of [false, true]) {
        const text = plainText(renderSolution(hex, rHex, hexPlan, { decimals: 2, explain }));
        const ok = rHex.ok && hexPlan.status === 'stuck' && (lang === 'de' ? /Gesamtsystem/.test(text) && !/Ritterschnitt kann weiterhelfen|Ritterschnitt, z\. B\./.test(text) : /whole system/.test(text) && !/can help|e\.g\. through/.test(text) && !GERMAN.test(text));
        checks.push({ ok, text: `komplexes Fachwerk (${lang}${explain ? ', erklärt' : ''}): kein Hinweis auf einen Ritterschnitt, sondern aufs Gesamtsystem` });
      }
    }
    setLanguage('de', { store: false });
    groups.push({ title: 'Lösungsweg: Genauigkeit der Zwischenwerte und Texte (Prüfrunde 05.12.)', checks });
  }

  // ---------------------------------------------------------------- Tausendertrennung (Restpunkt Prüfrunde 2)
  // Kräfte ab 1 000 getrennt wie in den Ergebnistabellen: im TeX mit „\,“ (wie BeamSmith Web), im Text mit U+202F.
  // „=“/„≈“ entscheidet relation() mit der reinen Zahl – die Trennung darf kein zusätzliches „≈“ bringen.
  {
    const checks = [];
    const T = '\u202f';
    const unit = [
      [groupText('1234.56'), `1${T}234.56`],
      [groupText('-2561.25'), `-2${T}561.25`],
      [groupText('−12500'), `−12${T}500`],
      [groupText('999.99'), '999.99'],
      [groupText('0.12345'), '0.12345'],
      [groupTex('N = 1234.56 - 12345678'), 'N = 1\\,234.56 - 12\\,345\\,678'],
      [groupTex('S_{1234} = x2000 + 0.12345 + 999'), 'S_{1234} = x2000 + 0.12345 + 999'],
      [groupTex('\\htmlData{term=m:1000}{2000\\,\\text{kN 1000}} {\\color{#151000}\\checkmark}'), '\\htmlData{term=m:1000}{2\\,000\\,\\text{kN 1000}} {\\color{#151000}\\checkmark}'],
      [groupTex('\\dfrac{6000.00}{6.00}\\cdot1234'), '\\dfrac{6\\,000.00}{6.00}\\cdot1\\,234'],
      [groupTex(groupTex('A_{z} = 2000.00')), 'A_{z} = 2\\,000.00'],
      [ungroup(groupTex('-12345678.123')), '-12345678.123'],
    ];
    unit.forEach(([got, want], i) => checks.push({ ok: got === want, text: `groupText/groupTex ${i + 1}: „${got}“${got === want ? '' : ` statt „${want}“`}` }));

    // Zahl ab 1 000 ohne Trennung: im TeX ohne Indizes und Markierungen, im Text ausserhalb der Formeln, in den
    // Hinweisen der Hebelarm-Vorschau (data-terms)
    const LONG = /(^|[^\d.A-Za-z])\d{4,}/;
    const texBare = (t) => t.replace(/\\(htmlData|color|textcolor)\{[^{}]*\}/g, '').replace(/[_^]\{[^{}]*\}/g, '').replace(/[_^]\d/g, '');
    const longIn = (html) => {
      const out = [];
      const tex = [...flatten(html).matchAll(/<code>([\s\S]*?)<\/code>/g)].map((m) => texBare(decode(m[1]))).find((t) => LONG.test(t));
      if (tex) out.push(`TeX ohne Trennung: ${tex.slice(0, 90)}`);
      const text = plainText(html.replace(/<code>[\s\S]*?<\/code>/g, ' '));
      if (LONG.test(text)) out.push(`Text ohne Trennung: „${text.match(new RegExp(`.{0,30}${LONG.source}.{0,10}`))[0]}“`);
      const tips = [...html.matchAll(/data-terms="([^"]*)"/g)].flatMap((m) => JSON.parse(decode(m[1]))).map((t) => t.tip.replace(/<[^>]+>/g, ''));
      const bad = tips.find((t) => LONG.test(t));
      if (bad) out.push(`Hinweis ohne Trennung: ${bad}`);
      return { errors: out, tips };
    };
    const groupsOf = (html) => [...decode(html).matchAll(/\d{1,3}(?:(?:\\,|\u202f)\d{3})+(?:\.\d+)?/g)].map((m) => m[0]).sort().join(' ');

    // gleichschenkliges Dreieck 45°, 2000 kN in der Spitze: Lager je 1000 kN, Stäbe −1414.21 kN – überall „=“
    const tri = {
      v: 1, title: '',
      nodes: [{ id: 0, x: 0, z: 0, name: '' }, { id: 1, x: 6, z: 0, name: '' }, { id: 2, x: 3, z: 3, name: '' }],
      bars: [{ id: 0, a: 0, b: 1, name: '' }, { id: 1, a: 0, b: 2, name: '' }, { id: 2, a: 1, b: 2, name: '' }],
      supports: [{ node: 0, kind: 'fest', side: 'unten' }, { node: 1, kind: 'los', side: 'unten' }],
      loads: [{ id: 0, node: 2, F: 2000, angle: 270, name: '' }],
    };
    const rTri = solveTruss(tri);
    const planTri = planSolution(tri, rTri, {});
    for (const method of ['joints', 'ritter']) {
      for (const d of [0, 1, 2, 3]) {
        const seen = {};
        for (const lang of ['de', 'en']) {
          setLanguage(lang, { store: false });
          const html = renderSolution(tri, rTri, planTri, { decimals: d, method });
          const tex = decode(flatten(html));
          const errors = [...shapeErrors(html), ...solutionErrors(tri, rTri, html, d, lang), ...relationErrors(html, d).errors, ...longIn(html).errors];
          if (/\\approx/.test(tex)) errors.push('„≈“');
          if (html.includes('sol-round-note')) errors.push('Rundungshinweis');
          for (const w of [2000, 1000, 1414.2135623731].map((v) => groupTex(fixed(v, d)))) if (!tex.includes(w)) errors.push(`${w} fehlt`);
          if (!html.includes(`${grouped(1000, d)}`)) errors.push(`${grouped(1000, d)} fehlt in den Lagerkräften`);
          seen[lang] = groupsOf(html);
          checks.push({ ok: !errors.length, text: `Dreieck 2000 kN (${lang}, ${method}, ${d} Dez.): ${errors.length ? errors.slice(0, 4).join(' | ') : 'getrennt, kein „≈“'}` });
        }
        checks.push({ ok: seen.de === seen.en && seen.de.length > 0, text: `Dreieck 2000 kN (${method}, ${d} Dez.): dieselben getrennten Zahlen in DE und EN${seen.de === seen.en ? '' : ` – DE ${seen.de} | EN ${seen.en}`}` });
      }
    }

    // Trapez mit hundertfachen Lasten: alle Verfahren, mit und ohne „Erklärt“, Ritterschnitt 1–1
    const trapez = EXAMPLES.find((e) => e.id === 'trapez');
    const big = clone(trapez.model);
    big.loads.forEach((l) => { l.F *= 100; });
    const rBig = solveTruss(big);
    const planBig = planSolution(big, rBig, {});
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      for (const method of ['joints', 'cramer', 'ritter']) {
        for (const explain of [false, true]) {
          const html = renderSolution(big, rBig, planBig, { decimals: 2, method, explain });
          const long = longIn(html);
          const errors = [...shapeErrors(html), ...solutionErrors(big, rBig, html, 2, lang), ...relationErrors(html, 2).errors, ...long.errors];
          if (!long.tips.some((t) => t.includes(`${T}000.00 kN`))) errors.push('kein getrennter Wert in der Hebelarm-Vorschau');
          const top = rBig.N.reduce((k, v, i) => (Math.abs(v) > Math.abs(rBig.N[k]) ? i : k), 0);
          if (!decode(html).includes(`${groupTex(fixed(rBig.N[top], 2))}\\,\\text{kN}`)) errors.push(`${barLabel(big, big.bars[top].id)} = ${groupTex(fixed(rBig.N[top], 2))} fehlt`);
          checks.push({ ok: !errors.length, text: `Trapez ×100 (${lang}, ${method}${explain ? ', erklärt' : ''}): ${errors.length ? errors.slice(0, 4).join(' | ') : 'alle Zahlen ab 1 000 getrennt, Werte und „=“/„≈“ stimmen'}` });
        }
      }
      const cutHtml = renderRitter(big, rBig, ritterCut(big, rBig, [6, 8, 2]), { decimals: 2, explain: true });
      const dec = decode(flatten(cutHtml));
      const errors = [...shapeErrors(cutHtml), ...relationErrors(cutHtml, 2).errors, ...longIn(cutHtml).errors];
      if (!dec.includes('O_{1} = \\dfrac{-6\\,000.00}{2.50} = \\underline{\\underline{-2\\,400.00\\,\\text{kN}}}')) errors.push('O1 = −6 000.00/2.50 = −2 400.00');
      checks.push({ ok: !errors.length, text: `Ritterschnitt 1–1 am Trapez ×100 (${lang}): ${errors.length ? errors.slice(0, 4).join(' | ') : 'getrennt, Werte und „=“/„≈“ stimmen'}` });
    }
    setLanguage('de', { store: false });
    groups.push({ title: 'Lösungsweg: Tausendertrennung (Restpunkt Prüfrunde 2)', checks });
  }
  setLanguage('de', { store: false });
  return groups;
}
