// Tests: Lösungsweg Fundament (solution-footing.js). Läuft ohne DOM.
// Je Fall in allen drei Stufen (Übersicht, Prüfung, Erklärt) und in beiden Sprachen: HTML ohne NaN/undefined,
// Schrittzahl, Nummern und Titel, Abschnitte in der Reihenfolge des Schemas (ohne die leeren), Zahlen = Rechenkern
// (φ_d, N_c, σ′_t, γ₂, i_c, σ_f, R_N,d, Höchstlast, J_s, s), „=“/„≈“ in der Summe σ_f und in R_N,d passend zu den
// gezeigten Zahlen, Urteil ✓/✗ = ft.verdict.ok und die Fuge klafft höchstens bis zur Mitte (nur im Nachweis), jeder Hinweis des Rechenkerns steht im Text,
// why() nur im Erklärmodus, englisch ohne deutsche Umlaute. Dazu Randfälle mit Inhalt der einzelnen Schritte.
// Alle Zahlen sind frei gewählt; gerechnet wird mit dem echten computeFooting.
import { setLanguage, lang } from './i18n.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, clone } from './model.js';
import { computeFooting, influenceK, FOOTING_DEFAULTS } from './footing.js';
import { footingSolution, FOOTING_PARTS } from './solution-footing.js';
import { partTitle, PART_KEYS } from './solution-parts.js';
import { verdictOf } from './solution-ui.js';
import { verdictTexts } from './verdict.js';
import { unhold, stepText } from './solution-base.js';
import { message } from './messages.js';
import { fixed } from '../shared/format.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const MODES = ['overview', 'exam', 'explain'];
const LANGS = ['de', 'en'];

// ---------- HTML lesen ----------

const decode = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const plainText = (html) => decode(String(html).replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ');

// TeX aller Formel- und Ergebniszeilen (Node: tex() gibt <code>…</code>), ohne die \mathord-Klammern von hold()
function texLines(html) {
  const out = [];
  const re = /<div class="(sol-res|sol-eq)[^"]*"><code>([\s\S]*?)<\/code><\/div>/g;
  let m;
  while ((m = re.exec(html))) out.push({ cls: m[1], tex: unhold(decode(m[2])) });
  return out;
}
const texOf = (html) => texLines(html).map((l) => l.tex);

const sectionsOf = (html) => html.match(/<section class="sol-step">[\s\S]*?<\/section>/g) || [];
const partsOf = (html) => [...html.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]);
const titlesOf = (html) => [...html.matchAll(/<h3><span class="sol-num">\d+<\/span>([\s\S]*?)<\/h3>/g)].map((m) => plainText(m[1]).trim());
const digitsOf = (text) => (String(text).split('.')[1] || '').length;
const count = (html, text) => html.split(text).length - 1;
// Meldungstext wie im Lösungsweg (Indizes tiefgestellt), als reiner Text
const messageText = (item, decimals) => message(item, { decimals }).replace(/([A-Za-zΑ-Ωα-ω′]+)_([A-Za-z0-9α-ω]+(?:,[A-Za-z0-9]+)*)/g, '$1$2').replace(/\s+/g, ' ');

// letzter doppelt unterstrichener Wert der ersten Ergebniszeile, die mit lhs beginnt
function shownValue(html, lhs) {
  const lineTex = texOf(html).find((t) => t.startsWith(lhs) && t.includes('\\underline{\\underline{'));
  if (!lineTex) return null;
  const all = [...lineTex.matchAll(/\\underline\{\\underline\{(-?[\d.]+)/g)].map((m) => m[1]);
  return all.length ? all[all.length - 1] : null;
}

// Zahlenformate wie solution-footing.js
const force = (v, d) => (d >= 2 ? fixed(v, d) : stepText(v, d));
const fac = (v, d) => fixed(v, Math.max(3, d));
const coef = (v, d) => fixed(v, Math.max(2, d));

// „=“ bzw. „≈“: rel muss zu den gezeigten Zahlen passen
const relOk = (calc, rel, shown) => (rel === '=') === (fixed(calc, digitsOf(shown)) === shown);

// Summe σ_f = … = a + b + c (=|≈) X
function sigmaSum(html) {
  for (const t of texOf(html)) {
    const m = t.match(/^\\sigma_f = [^=]+ = ([\d.]+(?: \+ [\d.]+)+) (=|\\approx) \\underline\{\\underline\{([\d.]+)/);
    if (m) return { calc: m[1].split(' + ').reduce((s, x) => s + Number(x), 0), rel: m[2] === '=' ? '=' : '≈', value: m[3] };
  }
  return null;
}

// R_N,d = \dfrac{b' … σ_f}{γ_R} = \dfrac{a \cdot b \cdot c}{d} (=|≈) X
function resistanceLine(html) {
  for (const t of texOf(html)) {
    const m = t.match(/^R_\{N,d\} = \\dfrac\{[^}]*\}\{\\gamma_R\} = \\dfrac\{([\d. \\cdot]+)\}\{([\d.]+)\} (=|\\approx) \\underline\{\\underline\{([\d.]+)/);
    if (m) return { calc: m[1].split('\\cdot').reduce((p, x) => p * Number(x.trim()), 1) / Number(m[2]), rel: m[3] === '=' ? '=' : '≈', value: m[4] };
  }
  return null;
}

// ---------- Modelle ----------

const layer = (id, h, gamma, phi, c = 0, ME = null) => ({ id, side: 'active', h, gamma, phi, c, ME });
const footingModel = ({ q = 0, gws = null, layers, footing = {} }) => ({
  v: 1, mode: 'footing', H: 5, q, gws, layers, footing: { ...FOOTING_DEFAULTS, ...footing },
});

const SAND = [layer(0, 1, 18, 30, 0, 30), layer(1, 12, 19, 32.5, 0, 50)];
const CLAY = [layer(0, 1, 18, 28, 0, 15), layer(1, 12, 18.5, 0, 30, 6)];

// name, Modell, erwartete Hinweise (Codes, die der Rechenkern liefern muss), Kennzeichen für die Inhaltsprüfungen
const CASES = [
  { key: 'strip', name: 'Streifen mittig, Sand, Setzung', model: footingModel({ layers: SAND, footing: { shape: 'strip', b: 1.4, t: 0.9, VG: 300, VQ: 100, zs: 4 } }) },
  { key: 'undrained', name: 'Streifen undrainiert (φ = 0) mit Lastneigung', model: footingModel({ layers: [layer(0, 8, 18, 0, 45)], footing: { shape: 'strip', b: 1.5, t: 1, VG: 100, deltaR: 5 } }) },
  { key: 'slides', name: 'undrainiert, Gleiten (u > 1)', model: footingModel({ layers: [layer(0, 8, 18, 0, 10)], footing: { shape: 'rect', b: 1.5, l: 2, t: 1, VG: 200, deltaR: 40 } }), warnings: ['ftUndrainedSliding'] },
  // Prüfrunde 10.12.2026 (Fundament F1): Höchstlast = Gleitgrenze A′·c_d/tan δ_R (kein Fixpunkt) bzw. Fixpunkt im Gleitbereich
  { key: 'slideLimit', name: 'undrainiert, Höchstlast an der Gleitgrenze', model: footingModel({ layers: [layer(0, 1, 19, 30, 0, 30), layer(1, 20, 18, 0, 60, 8)], footing: { shape: 'rect', b: 2, l: 2, t: 1, VG: 200, VQ: 50, deltaR: 20 } }) },
  { key: 'slideFix', name: 'undrainiert, Höchstlast im Gleitbereich', model: footingModel({ layers: [layer(0, 1, 19, 30, 0, 30), layer(1, 20, 18, 0, 15, 8)], footing: { shape: 'rect', b: 2, l: 2, t: 2.5, VG: 100, deltaR: 15 } }) },
  { key: 'clipped', name: 'kleines φ mit Kohäsion, starke Lastneigung (i_c gekappt)', model: footingModel({ layers: [layer(0, 8, 18, 5, 1)], footing: { shape: 'rect', b: 1.5, l: 2, t: 1, VG: 100, deltaR: 30 } }), warnings: ['ftIcClipped'] },
  { key: 'biaxCore', name: 'Rechteck, zweiachsige Ausmitte im Kern, Lastneigung mit Adhäsion, GWS, Auflast', model: footingModel({ q: 12, gws: 2, layers: [layer(0, 0.8, 18, 27, 0, 20), layer(1, 10, 19.5, 24, 12, 15)], footing: { shape: 'rect', b: 2.4, l: 3.6, t: 1.4, VG: 1500, VQ: 500, eb: 0.15, el: 0.1, deltaR: 6, zs: 6 } }), warnings: ['ftSettlementEccentric'] },
  { key: 'biaxGap', name: 'Rechteck, zweiachsig ausserhalb des Kerns, Fuge über den Schwerpunkt', model: footingModel({ layers: SAND, footing: { shape: 'rect', b: 2, l: 3, t: 1, VG: 400, eb: 0.5, el: 0.8 } }), warnings: ['ftGapOverHalf'] },
  { key: 'gapOk', name: 'Streifen, klaffende Fuge bis höchstens zur Mitte', model: footingModel({ layers: SAND, footing: { shape: 'strip', b: 2, t: 1, VG: 200, eb: 0.5 } }) },
  { key: 'gapOver', name: 'Streifen, klaffende Fuge über die halbe Breite', model: footingModel({ layers: SAND, footing: { shape: 'strip', b: 2, t: 1, VG: 200, eb: 0.75 } }), warnings: ['ftGapOverHalf'] },
  { key: 'dirL', name: 'Rechteck, Ausmitte nur in Richtung l, klaffend', model: footingModel({ layers: SAND, footing: { shape: 'rect', b: 2, l: 3, t: 1, VG: 600, el: 0.6 } }) },
  { key: 'waterAbove', name: 'GWS über der Sohle, Aushubentlastung mit γ′', model: footingModel({ gws: 0.5, layers: [layer(0, 10, 19, 30, 5, 25)], footing: { shape: 'rect', b: 2, l: 2, t: 1.2, VG: 800, zs: 4, netPressure: true } }), warnings: ['ftWaterAboveBase'] },
  { key: 'waterWithin', name: 'Streifen, GWS im Bruchkörper', model: footingModel({ gws: 2.5, layers: [layer(0, 10, 20, 30, 0)], footing: { shape: 'strip', b: 2, t: 1.5, VG: 300 } }) },
  { key: 'waterDeep', name: 'GWS tief unter dem Bruchkörper', model: footingModel({ gws: 9, layers: [layer(0, 10, 20, 30, 0)], footing: { shape: 'strip', b: 2, t: 1.5, VG: 300 } }) },
  { key: 'gammaGamma', name: 'γ_γ = 1.1, GWS im Bruchkörper, Rechteck', model: footingModel({ gws: 2.2, layers: [layer(0, 10, 20, 30, 4)], footing: { shape: 'rect', b: 1.8, l: 2.4, t: 1.5, VG: 500, gammaGamma: 1.1, gammaR: 1.2 } }) },
  { key: 'noLoad', name: 'ohne Last, mit Kohäsion und Lastneigung (Höchstlast als Fixpunkt)', model: footingModel({ layers: [layer(0, 10, 19, 25, 10)], footing: { shape: 'rect', b: 2, l: 3, t: 1, VG: 0, VQ: 0, deltaR: 8, zs: 5 } }) },
  { key: 'noLoadSand', name: 'ohne Last, Sand', model: footingModel({ layers: SAND, footing: { shape: 'strip', b: 1.2, t: 0.8, VG: 0, VQ: 0 } }) },
  { key: 'noSettle', name: 'ohne Setzung (z_s leer)', model: footingModel({ layers: SAND, footing: { shape: 'rect', b: 2, l: 2.5, t: 1, VG: 900, VQ: 200, zs: null } }) },
  { key: 'noME', name: 'Setzung: Schicht ohne M_E', model: footingModel({ layers: [layer(0, 2, 19, 30, 0, 40), layer(1, 30, 19, 30, 0, null)], footing: { shape: 'rect', b: 2.5, l: 5, t: 1, VG: 2000, zs: 7.5 } }), warnings: ['ftSettlementNoME'] },
  { key: 'twoLayers', name: 'Setzung über zwei Schichten', model: footingModel({ layers: [layer(0, 3, 19, 30, 0, 40), layer(1, 30, 19, 30, 0, 20)], footing: { shape: 'rect', b: 2.5, l: 5, t: 1, VG: 2000, VQ: 300, zs: 7.5 } }) },
  { key: 'netZero', name: 'Aushubentlastung grösser als der Sohldruck', model: footingModel({ layers: [layer(0, 30, 19, 30, 0, 40)], footing: { shape: 'strip', b: 2, t: 3, VG: 50, zs: 4, netPressure: true } }), warnings: ['ftNetZero'] },
  { key: 'swapped', name: 'Seiten getauscht (l < b)', model: footingModel({ layers: [layer(0, 9, 19, 30, 5)], footing: { shape: 'rect', b: 4, l: 2, t: 1, VG: 800, eb: 0.2 } }), warnings: ['ftSidesSwapped'] },
  { key: 'effSwapped', name: 'reduzierte Seiten getauscht (l′ < b′)', model: footingModel({ layers: [layer(0, 9, 19, 30, 5)], footing: { shape: 'rect', b: 2, l: 2.2, t: 1, VG: 800, el: 0.3 } }), warnings: ['ftEffSwapped'] },
  { key: 'zone', name: 'Schicht im Bruchkörper', model: footingModel({ layers: [layer(0, 1.5, 19, 33, 0), layer(1, 5, 18, 20, 5)], footing: { shape: 'strip', b: 2, t: 1, VG: 200 } }), warnings: ['ftLayerInZone'] },
  { key: 'inclined', name: 'Sohl- und Geländeneigung', model: footingModel({ layers: [layer(0, 9, 19, 30, 5)], footing: { shape: 'rect', b: 2, l: 3, t: 1, VG: 700, alpha: 10, beta: 15, deltaR: 4 } }), warnings: ['ftSlopeCheck'] },
  { key: 'steep', name: 'Gelände steiler als φ_d', model: footingModel({ layers: [layer(0, 9, 19, 30, 0)], footing: { shape: 'strip', b: 2, t: 1, VG: 300, beta: 30 } }), warnings: ['ftSlopeSteep'] },
  { key: 't0', name: 'Sohle an der Oberfläche (t = 0)', model: footingModel({ layers: SAND, footing: { shape: 'rect', b: 2, l: 2, t: 0, VG: 300 } }) },
  { key: 'fails', name: 'Nachweis nicht erfüllt', model: footingModel({ layers: [layer(0, 9, 18, 22, 0)], footing: { shape: 'rect', b: 1.2, l: 1.2, t: 0.5, VG: 1500, VQ: 500 } }), warnings: ['ftBelowRequired'] },
  { key: 'onlyQ', name: 'nur veränderliche Last', model: footingModel({ layers: SAND, footing: { shape: 'strip', b: 1.2, t: 1, VG: 0, VQ: 150 } }) },
];

// erwartete Abschnitte und Titel
function expected(model, ft) {
  const settle = model.footing.zs !== null && model.footing.zs !== undefined && model.footing.zs !== '' && ft.loads.Vk > 0;
  const parts = ['footGeo', 'footPressure', 'footN', 'footFactors', 'footSigma', 'footProof'].concat(settle ? ['footSettle'] : []);
  const titles = [['Fundament und Lasten', 'Footing and loads'], ['Boden und Bemessungswerte', 'Soil and design values']];
  if (ft.pressure) titles.push(['Sohldruck aus der Last', 'Base pressure from the load']);
  titles.push(['Reduzierte Fläche', 'Effective area'], ['Beiwerte aus dem Reibungswinkel', 'Factors from the friction angle'], ['Form und Tiefe', 'Shape and depth'],
    ['Neigungen', 'Inclinations'], ['Überlagerung und Wichte', 'Overburden and unit weight'], ['Summe der drei Glieder', 'Sum of the three terms'],
    ['Widerstand und Höchstlast', 'Resistance and maximum load']);
  if (ft.verdict) titles.push(['Nachweis', 'Check']);
  if (settle) {
    if (ft.settlement) titles.push(['Setzungsbeiwert', 'Settlement coefficient'], ['Sohldruck und Setzung', 'Base pressure and settlement']);
    else titles.push(['Setzung nicht berechnet', 'Settlement not calculated']);
  }
  return { parts, titles, settle };
}

// ---------- Prüfungen eines Falls ----------

function caseChecks(name, model, ft) {
  const checks = [];
  const keep = lang();
  const exp = expected(model, ft);
  try {
    for (const lng of LANGS) {
      setLanguage(lng, { store: false });
      const stepCounts = [];
      for (const mode of MODES) {
        for (const d of mode === 'exam' ? [0, 1, 2, 3, 4] : [2]) {
          const tag = `${name} [${lng}, ${mode}, ${d} St.]`;
          let out;
          try {
            out = footingSolution(model, ft, { mode, decimals: d, start: 1, lang: lng, sketch: { style: 'simple' } });
          } catch (error) {
            checks.push(check(false, `${tag}: Ausnahme ${error && error.stack ? error.stack : error}`));
            continue;
          }
          const html = String(out && out.html);
          const secs = sectionsOf(html);
          const bad = html.match(/NaN|undefined|\bnull\b|\[object|Infinity|liess sich nicht erstellen|could not be created/);
          checks.push(check(!bad, `${tag}: HTML ohne NaN/undefined/Ausnahme${bad ? ` – gefunden „${bad[0]}“` : ''}`));
          const nums = secs.map((s) => Number((s.match(/<span class="sol-num">(\d+)<\/span>/) || [])[1]));
          checks.push(check(out.steps === secs.length && nums.every((n, i) => n === i + 1), `${tag}: steps = ${out.steps} = Anzahl Schritte, Nummern 1 … n`));
          if (d === 2) stepCounts.push(out.steps);
          const titles = titlesOf(html);
          const want = exp.titles.map((t) => t[lng === 'en' ? 1 : 0]);
          checks.push(check(JSON.stringify(titles) === JSON.stringify(want), `${tag}: Titel ${titles.join(' · ')}${JSON.stringify(titles) === JSON.stringify(want) ? '' : ` – erwartet ${want.join(' · ')}`}`));
          const parts = partsOf(html);
          checks.push(check(JSON.stringify(parts) === JSON.stringify(exp.parts), `${tag}: Abschnitte ${parts.join(', ')}`));
          // Urteil nur im Nachweis
          const proofTitle = lng === 'en' ? 'Check' : 'Nachweis';
          const proofIdx = titles.indexOf(proofTitle);
          if (ft.verdict) {
            const v = verdictOf(secs[proofIdx] || '');
            const wantV = ft.verdict.ok && !(ft.pressure && ft.pressure.halfOk === false) ? 'ok' : 'bad';
            checks.push(check(v === wantV, `${tag}: Urteil im Nachweis ${v || 'keins'} = ${wantV}`));
            const t = verdictTexts(ft.verdict.E, ft.verdict.R, ft.verdict.ok, d >= 2 ? d : Math.max(d, digitsOf(force(ft.verdict.E, d)), digitsOf(force(ft.verdict.R, d))), 'le', null);
            const shown = shownValue(secs[proofIdx] || '', 'E_{N,d} = \\underline');
            checks.push(check(shown === t.value, `${tag}: E_N,d im Nachweis ${shown} = ${t.value}`));
          } else {
            checks.push(check(proofIdx < 0, `${tag}: ohne Last kein Nachweis`));
          }
          // Zahlen = Rechenkern
          const nums2 = [
            ['\\varphi_d = ', ft.soil.phiD > 1e-9 ? fixed(ft.soil.phiD, 2) : '0'],
            ['N_c = ', coef(ft.N.Nc, d)],
            ["\\sigma'_t = ", ft.soil.sigmaT > 0 ? force(ft.soil.sigmaT, d) : '0'],
            ['\\gamma_2', force(ft.soil.gamma2, d)],
            ['i_c = ', ft.loads.deltaR > 0 ? (ft.factors.i.c > 0 ? fac(ft.factors.i.c, d) : '0') : null],
            ['\\sigma_f = ', force(ft.sigmaF, d)],
            ['R_{N,d} = \\dfrac', force(ft.R, d)],
            ['E_{d,\\max} = ', force(ft.maxLoad.Ed, d)],
            ['E_{k,\\max} = ', force(ft.maxLoad.Ek, d)],
            ['J_s = ', ft.settlement ? fac(ft.settlement.Js, d) : null],
            ['s = ', ft.settlement ? (ft.settlement.p0 > 0 ? force(ft.settlement.sCm, d) : '0') : null],
          ];
          const wrong = [];
          for (const [lhs, value] of nums2) {
            if (value === null) continue;
            const got = shownValue(html, lhs);
            if (got !== value) wrong.push(`${lhs}${got} statt ${value}`);
          }
          checks.push(check(!wrong.length, `${tag}: Zahlen = Rechenkern${wrong.length ? ` – ${wrong.join('; ')}` : ''}`));
          // „=“/„≈“ zu den gezeigten Zahlen
          const sum = sigmaSum(html);
          const R = resistanceLine(html);
          const relGood = (!sum || relOk(sum.calc, sum.rel, sum.value)) && R && relOk(R.calc, R.rel, R.value);
          checks.push(check(relGood, `${tag}: „=“/„≈“ in σ_f (${sum ? `${sum.rel} ${sum.value}` : 'ein Glied'}) und R_N,d (${R ? `${R.rel} ${R.value}` : 'fehlt'})`));
          // Hinweise des Rechenkerns
          const plain = plainText(html);
          const missing = (ft.warnings || []).filter((w) => !plain.includes(messageText(w, d)));
          checks.push(check(!missing.length, `${tag}: alle Hinweise im Text${missing.length ? ` – fehlt ${missing.map((w) => w.code).join(', ')}` : ''}`));
          checks.push(check(html.includes('class="why"') === (mode === 'explain'), `${tag}: „Warum?“ nur im Erklärmodus`));
          if (lng === 'en') {
            const umlaut = html.match(/[^<>]{0,30}[äöüÄÖÜß][^<>]{0,30}/);
            checks.push(check(!umlaut, `${tag}: englisch ohne deutsche Wörter${umlaut ? ` – „${umlaut[0]}“` : ''}`));
          }
        }
      }
      checks.push(check(stepCounts.every((n) => n === stepCounts[0]), `${name} [${lng}]: dieselben Schritte in allen Stufen (${stepCounts.join(', ')})`));
    }
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// ---------- Randfälle: Inhalt der Schritte ----------

function contentChecks(runs) {
  const checks = [];
  const keep = lang();
  setLanguage('de', { store: false });
  try {
    const html = {};
    const ft = {};
    for (const c of CASES) {
      ft[c.key] = runs[c.key];
      html[c.key] = footingSolution(c.model, runs[c.key], { mode: 'explain', decimals: 2 }).html;
    }
    const tex = (key) => texOf(html[key]).join('\n');
    const stepOf = (key, title) => sectionsOf(html[key]).find((s) => titlesOf(s)[0] === title) || '';
    // Vorbedingungen: der Rechenkern liefert die Hinweise, für die der Fall gebaut ist
    for (const c of CASES) {
      for (const code of c.warnings || []) checks.push(check((ft[c.key].warnings || []).some((w) => w.code === code), `Vorbedingung ${c.name}: Rechenkern meldet ${code}`));
    }
    // Höchstlast undrainiert: Gleitgrenze statt „E_d,max = R_N,d(E_d,max)“ (Prüfrunde 10.12.2026)
    {
      const lim = ft.slideLimit.maxLoad;
      const fix = ft.slideFix.maxLoad;
      checks.push(check(lim.limit === 'sliding' && Math.abs(lim.Ed - 439.6) < 0.01 && Math.abs(lim.slide.Rbelow - 673.23) < 0.01 && Math.abs(lim.slide.Rabove - 90.78) < 0.01
        && /^E_\{d,\\max\} = \\dfrac\{A' \\cdot c_d\}\{\\tan\\delta_R\}/m.test(tex('slideLimit')) && !tex('slideLimit').includes('R_{N,d}(E_{d,\\max})')
        && html.slideLimit.includes('Gleitgrenze'),
        `Höchstlast an der Gleitgrenze: E_d,max = A′·c_d/tan δ_R = ${lim.Ed.toFixed(2)} kN (R_N,d ${lim.slide && lim.slide.Rbelow.toFixed(2)} → ${lim.slide && lim.slide.Rabove.toFixed(2)})`));
      checks.push(check(fix.limit === 'slides' && Math.abs(fix.Ed - 219.79) < 0.01 && Math.abs(fix.slide.V1 - 149.28) < 0.01 && html.slideFix.includes('gleitet schon ab') && html.slideFix.includes('149.28')
        && ft.undrained.maxLoad.limit === 'fixpoint' && ft.strip.maxLoad.limit === 'resistance',
        `Fixpunkt im Gleitbereich: E_d,max = ${fix.Ed.toFixed(2)} kN, gleitet ab ${fix.slide && fix.slide.V1.toFixed(2)} kN – im Text genannt`));
    }
    // andere Namen je einmal, keine Quellenverweise
    checks.push(check(CASES.every((c) => count(html[c.key], 'b̄ und l̄') === 1 && count(html[c.key], 'b′<sub>c</sub>, b′<sub>q</sub>, b′<sub>γ</sub>') === 1),
      'andere Namen b̄, l̄ und b′_c, b′_q, b′_γ je genau einmal genannt'));
    checks.push(check(CASES.every((c) => !/sol-src|Kap\.|Kurs|Unterlage|Skript/.test(html[c.key])), 'keine Quellenverweise auf Kursunterlagen'));
    // Streifen: je Meter
    checks.push(check(/^R_\{N,d\} = \\dfrac\{b' \\cdot \\sigma_f\}\{\\gamma_R\}.*\\text\{kN\/m\}/m.test(tex('strip')) && html.strip.includes('je Meter') && html.strip.includes('s<sub>c</sub>, s<sub>q</sub>, s<sub>γ</sub> (Streifen)'),
      'Streifen: R_N,d = b′·σ_f/γ_R in kN/m, s = 1 zusammengefasst'));
    checks.push(check(/^R_\{N,d\} = \\dfrac\{b' \\cdot l' \\cdot \\sigma_f\}/m.test(tex('noSettle')) && /\\text\{kN\}\}\}$/m.test(tex('noSettle')), 'Rechteck: R_N,d = b′·l′·σ_f/γ_R in kN'));
    // φ = 0
    checks.push(check(/^N_c = \\pi \+ 2 = /m.test(tex('undrained')) && /^i_c = 0\.5 \+ 0\.5 \\cdot \\sqrt\{1 - u\}/m.test(tex('undrained')) && /^u = \\dfrac\{H_d\}\{A' \\cdot c_d\}/m.test(tex('undrained')),
      'φ = 0: N_c = π + 2, u = H_d/(A′·c_d), i_c = 0.5 + 0.5·√(1 − u)'));
    checks.push(check(/^u = [\d.]+ > 1$/m.test(tex('slides')) && /^i_c = \\underline\{\\underline\{0\}\}/m.test(tex('slides')), 'φ = 0, Gleiten: u > 1, i_c = 0 und Hinweis'));
    checks.push(check(/ < 0$/m.test(tex('clipped')) && /^i_c = \\underline\{\\underline\{0\}\}/m.test(tex('clipped')), 'i_c nach der Formel negativ: „< 0“, dann i_c = 0 mit Hinweis'));
    // Lastneigung mit und ohne Adhäsion
    checks.push(check(/^A' \\cdot c_d \\cdot \\cot\\varphi_d = /m.test(tex('biaxCore')) && /^m = \\dfrac\{H_d\}\{V_d \+ A' \\cdot c_d \\cdot \\cot\\varphi_d\}/m.test(tex('biaxCore')),
      'Lastneigung mit Kohäsion: m = H_d/(V_d + A′·c_d·cot φ_d)'));
    checks.push(check(/^m = \\dfrac\{H_d\}\{V_d \+ A'/m.test(tex('inclined')) && !/^m = [^\n]*\\tan\\delta_R/m.test(tex('inclined')) && !/^m = /m.test(tex('zone')) && !/^i_q = /m.test(tex('zone')),
      'Lastneigung: mit Kohäsion nicht m = tan δ_R; ohne δ_R weder m noch eigene Zeile für i_q'));
    {
      const sandIncl = footingModel({ layers: SAND, footing: { shape: 'strip', b: 1.5, t: 1, VG: 300, deltaR: 10 } });
      const sft = computeFooting(sandIncl);
      const sh = footingSolution(sandIncl, sft, { mode: 'exam', decimals: 2 }).html;
      checks.push(check(/^m = \\dfrac\{H_d\}\{V_d\} = \\tan\\delta_R = \\tan 10\^\\circ/m.test(texOf(sh).join('\n')) && !sh.includes('A&#39; \\cdot c_d') && shownValue(sh, 'm = ') === fixed(Math.tan(10 * Math.PI / 180), 4),
        'Lastneigung ohne Kohäsion: m = tan δ_R wie im Rechenkern'));
    }
    // Höchstlast
    checks.push(check(tex('biaxCore').includes('E_{d,\\max} = R_{N,d}(E_{d,\\max}) = ') && ft.biaxCore.maxLoad.iterated && !/^E_\{d,\\max\} = R_\{N,d\} = /m.test(tex('biaxCore')),
      'Höchstlast mit Lastabhängigkeit als Fixpunkt E_d = R_N,d(E_d), nicht „= R_N,d“'));
    checks.push(check(/^E_\{d,\\max\} = R_\{N,d\} = /m.test(tex('strip')) && !ft.strip.maxLoad.iterated, 'Höchstlast ohne Lastabhängigkeit: E_d,max = R_N,d'));
    // Sohldruck
    checks.push(check(/^\\sigma_\{\\max\} = /m.test(tex('biaxCore')) && /^\\sigma_\{\\min\} = /m.test(tex('biaxCore')) && !/^\\sigma_1 = /m.test(tex('biaxCore')), 'zweiachsig im Kern: Eckpressungen σ_max, σ_min, keine Randpressungen je Richtung'));
    checks.push(check(/^\\sigma_\{\\min\} = \\sigma \\cdot \\left\(1 - \\left\(/m.test(tex('biaxCore')), 'σ_min zweiachsig: die Summe der Ausmitten steht in Klammern (Prüfrunde 10.12.2026)'));
    checks.push(check(!/\\sigma_\{\\max\}|\\sigma_1 = /.test(tex('biaxGap')) && /\\dfrac\{1\}\{9\}/.test(tex('biaxGap')) && verdictOf(stepOf('biaxGap', 'Sohldruck aus der Last')) === 'bad' && html.biaxGap.includes('Der grösste Sohldruck in der Ecke ist dann nicht gerechnet'),
      'zweiachsig ausserhalb des Kerns: kein σ_max, Prüfung (e_b/b)² + (e_l/l)² ≤ 1/9 ✗, gekennzeichnet'));
    checks.push(check(/^a = \\dfrac\{b\}\{2\} - e_b = /m.test(tex('gapOk')) && /^b_\{\\text\{Druck\}\} = 3a = /m.test(tex('gapOk')) && /^\\sigma_2 = \\underline\{\\underline\{0/m.test(tex('gapOk')) && verdictOf(stepOf('gapOk', 'Sohldruck aus der Last')) === 'ok',
      'klaffende Fuge bis zur Mitte: a, 3a, σ₂ = 0, e ≤ b/3 ✓'));
    checks.push(check(verdictOf(stepOf('gapOver', 'Sohldruck aus der Last')) === 'bad', 'klaffende Fuge über die halbe Breite: ✗ beim Sohldruck'));
    checks.push(check(/^\\dfrac\{l\}\{6\} = /m.test(tex('dirL')) && /^\\sigma_1 = \\dfrac\{2 V_k\}\{3a \\cdot b\}/m.test(tex('dirL')), 'Ausmitte in Richtung l: l/6 und σ₁ = 2V/(3a·b)'));
    checks.push(check(/^\\sigma_1 = \\sigma \\cdot \\left\(1 \+ \\dfrac\{6 e_[bl]\}\{[bl]\}\\right\)/m.test(tex('swapped')), 'einachsig im Kern: σ₁ = σ·(1 + 6e/b)'));
    // Wasser
    checks.push(check(/^\\gamma_2 = \\gamma' = \\gamma - \\gamma_w = \\mathord\{19 - 10\}|^\\gamma_2 = \\gamma' = \\gamma - \\gamma_w = 19 - 10/m.test(tex('waterAbove')) || /^\\gamma_2 = \\gamma' = \\gamma - \\gamma_w = /m.test(tex('waterAbove')), 'GWS über der Sohle: γ₂ = γ′ = γ − γ_w'));
    checks.push(check(/\(19 - 10\) \\cdot 0\.70/.test(tex('waterAbove')) && /^\\sum \\gamma'_i \\cdot h_i = /m.test(tex('waterAbove')) && shownValue(html.waterAbove, "\\sum \\gamma'_i") === null,
      'GWS über der Sohle: σ′_t und Aushubentlastung mit (γ − γ_w)·h'));
    {
      const st = ft.waterAbove.settlement;
      const shown = (texOf(html.waterAbove).find((t) => t.startsWith("\\sum \\gamma'_i")) || '').match(/= ([\d.]+)\\,\\text/);
      checks.push(check(st && shown && shown[1] === fixed(st.sigmaRemoved, 2) && Math.abs(st.sigmaRemoved - (19 * 0.5 + 9 * 0.7)) < 1e-9, `Aushubentlastung Σγ′·h = ${shown ? shown[1] : '?'} = Rechenkern ${st ? fixed(st.sigmaRemoved, 2) : '?'}`));
    }
    checks.push(check(/^\\gamma_2 = \\gamma' \+ \\dfrac\{z_\{\\text\{GWS\}\} - t\}\{b'\} \\cdot \\gamma_w/m.test(tex('waterWithin')), 'GWS im Bruchkörper: γ₂ linear interpoliert'));
    checks.push(check(html.waterDeep.includes('tiefer als t + b′') && /^\\gamma_2 = \\gamma_d = /m.test(tex('waterDeep')), 'GWS tief: γ₂ = γ_d'));
    checks.push(check(/^\\gamma_d = \\dfrac\{\\gamma\}\{\\gamma_\\gamma\}/m.test(tex('gammaGamma')) && /^\\gamma_2 = \\gamma'_d \+ /m.test(tex('gammaGamma')) && /\\dfrac\{20\}\{1\.1\}/.test(tex('gammaGamma')),
      'γ_γ ≠ 1: γ_d = γ/γ_γ, Wichten in σ′_t und γ₂ geteilt'));
    // ohne Last, ohne Setzung
    checks.push(check(!html.noLoad.includes('Sohldruck aus der Last') && html.noLoad.includes('Ohne Last gelten die Faktoren bei der Höchstlast') && html.noLoad.includes('γ<sub>F</sub> = γ<sub>G</sub>') && !partsOf(html.noLoad).includes('footSettle'),
      'ohne Last: kein Sohldruck, kein Nachweis, keine Setzung; Faktoren bei der Höchstlast, γ_F = γ_G'));
    checks.push(check(!partsOf(html.noSettle).includes('footSettle') && !html.noSettle.includes('M<sub>E</sub>'), 'ohne z_s: keine Setzung, keine Spalte M_E'));
    checks.push(check(titlesOf(html.noME).includes('Setzung nicht berechnet'), 'Setzung ohne M_E: Hinweisschritt'));
    {
      const st = ft.twoLayers.settlement;
      const jsRows = (html.twoLayers.match(/<table class="sol-table gb-sol-foot-js">[\s\S]*?<\/table>/) || [''])[0].match(/<tbody>[\s\S]*<\/tbody>/);
      const nRows = jsRows ? (jsRows[0].match(/<tr>/g) || []).length : 0;
      checks.push(check(st && st.rows.length === 2 && nRows === 2 && /^J_s = \\sum \\Delta J_\{s,i\} = /m.test(tex('twoLayers')) && /^s = \\sum s_i = /m.test(tex('twoLayers')),
        `Setzung über zwei Schichten: Tabellen mit ${nRows} Zeilen, J_s = Σ ΔJ_s, s = Σ s_i`));
    }
    checks.push(check(/^s = \\underline\{\\underline\{0\\,\\text\{cm\}\}\}/m.test(tex('netZero')), 'Aushubentlastung ≥ Sohldruck: s = 0 mit Hinweis'));
    checks.push(check(/^p_0 = p - \\sum \\gamma'_i \\cdot h_i = /m.test(tex('waterAbove')), 'Aushubentlastung: p₀ = p − Σγ′·h'));
    checks.push(check(/^b' = \\underline\{\\underline\{[\d.]+\\,\\text\{m\}\}\},\\qquad l' = /m.test(tex('effSwapped')), 'reduzierte Seiten getauscht: b′ und l′ der Formel'));
    checks.push(check(/^b_c = 1 - \\dfrac\{\\alpha\}\{147\^\\circ\}/m.test(tex('inclined')) && /^b_q = e\^\{-2/m.test(tex('inclined')) && /^g_c = 1 - \\dfrac\{\\beta\}\{147/m.test(tex('inclined')) && /^i_\\gamma = \\left\(1 - \\left\(0\.7 - \\dfrac\{\\alpha\}\{450/m.test(tex('inclined')),
      'Sohl- und Geländeneigung: b_c, b_q, g_c, i_γ mit α'));
    checks.push(check(html.t0.includes('t = 0: Die Sohle liegt an der Oberfläche') && !/^d_c = /m.test(tex('t0')), 't = 0: d = 1 zusammengefasst'));
    checks.push(check(html.fails.includes('Abhilfe') && !ft.fails.verdict.ok, 'Nachweis nicht erfüllt: Abhilfe genannt'));
    checks.push(check(/^V_k = V_\{Q,k\} = 150/m.test(tex('onlyQ')) && /^E_\{N,d\} = V_d = \\gamma_Q \\cdot V_\{Q,k\} = /m.test(tex('onlyQ')), 'nur veränderliche Last: V_k = V_Q,k, E_N,d = γ_Q·V_Q,k'));
    checks.push(check(/<tr class="sum"><td>Π<\/td>/.test(html.strip) && (html.strip.match(/<table class="sol-table gb-sol-foot-factors">[\s\S]*?<\/table>/) || [''])[0].split('<tr').length - 1 === 7,
      'Zusammenstellung der Faktoren: Kopf, s, d, i, g, b und Π'));
    // Schrittnummern ab start
    const c0 = CASES[0];
    const from5 = footingSolution(c0.model, ft.strip, { mode: 'exam', decimals: 2, start: 5 });
    const plain = footingSolution(c0.model, ft.strip, { mode: 'exam', decimals: 2 });
    const first = (from5.html.match(/<span class="sol-num">(\d+)<\/span>/) || [])[1];
    checks.push(check(first === '5' && from5.steps === plain.steps, `start = 5: erster Schritt ${first}, steps ${from5.steps} = ${plain.steps}`));
    // kein Ergebnis, Fehler, kaputtes Teilergebnis
    let empty = null;
    let failed = null;
    let invalid = null;
    let crash = null;
    try {
      empty = footingSolution(c0.model, null, { mode: 'exam' });
      const outside = footingModel({ layers: SAND, footing: { shape: 'strip', b: 2, eb: 1, VG: 100 } });
      failed = { html: footingSolution(outside, computeFooting(outside), { mode: 'exam' }), ft: computeFooting(outside) };
      const bad = footingModel({ layers: [layer(0, 5, 18, 0, 0)], footing: { shape: 'strip', b: 2, VG: 100 } });
      invalid = { html: footingSolution(bad, computeFooting(bad), { mode: 'exam' }), ft: computeFooting(bad) };
      crash = footingSolution(c0.model, { ...ft.strip, factors: { ...ft.strip.factors, s: null } }, { mode: 'exam' });
    } catch (error) {
      checks.push(check(false, `Randfälle ohne Ergebnis: Ausnahme ${error && error.stack ? error.stack : error}`));
    }
    checks.push(check(empty && empty.steps === 1 && sectionsOf(empty.html).length === 1, 'ohne Ergebnis: ein Hinweisschritt'));
    checks.push(check(failed && failed.html.steps === 1 && failed.html.html.includes('Noch nicht berechenbar') && plainText(failed.html.html).includes(messageText(failed.ft.errors[0], 2).slice(0, 30)),
      'ft.ok = false (Last ausserhalb): ein Hinweisschritt mit dem Fehler'));
    checks.push(check(invalid && invalid.ft.errors.some((e) => e.code === 'ftNoStrength') && invalid.html.steps === 1, 'ft.ok = false (φ = 0 und c = 0): ein Hinweisschritt'));
    checks.push(check(crash && crash.html.includes('liess sich nicht erstellen') && crash.steps >= 2, 'kaputtes Teilergebnis: Hinweis statt Ausnahme, die Schritte davor bleiben'));
    // Abschnittstitel
    const titles = {
      footGeo: ['Fundament und Boden', 'Footing and soil'], footPressure: ['Sohldruck', 'Base pressure'], footN: ['Tragfähigkeitsbeiwerte', 'Bearing capacity factors'],
      footFactors: ['Korrekturfaktoren', 'Correction factors'], footSigma: ['Bruchspannung', 'Ultimate bearing pressure'], footProof: ['Tragfähigkeit', 'Bearing capacity'], footSettle: ['Setzung', 'Settlement'],
    };
    const de = FOOTING_PARTS.every((k) => partTitle(k) === titles[k][0]);
    setLanguage('en', { store: false });
    const en = FOOTING_PARTS.every((k) => partTitle(k) === titles[k][1]);
    checks.push(check(de && en && FOOTING_PARTS.every((k) => PART_KEYS.includes(k)), 'Abschnittstitel des Fundaments in solution-parts.js (DE und EN)'));
    // Schritttitel wiederholen den Abschnittstitel nicht
    setLanguage('de', { store: false });
    const stepTitles = titlesOf(html.biaxCore);
    checks.push(check(!stepTitles.some((t) => Object.values(titles).some((p) => p[0] === t)), 'Schritttitel wiederholen keinen Abschnittstitel'));
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// ---------- Rechenprüfung 26.12.2026: Der Lösungsweg lässt sich mit dem Blatt nachrechnen ----------

function followChecks() {
  const checks = [];
  const keep = lang();
  const RADIANS = Math.PI / 180;
  const run = (options, mode = 'exam', decimals = 2) => {
    const model = footingModel(options);
    const ft = computeFooting(model);
    const html = footingSolution(model, ft, { mode, decimals }).html;
    // was in „Prüfung“ sichtbar ist: ohne erklärende Sätze (sol-note ohne sol-given) und ohne zugeklappte Teile
    const seen = plainText(html.replace(/<p class="sol-note">[\s\S]*?<\/p>|<details class="sol-details">[\s\S]*?<\/details>/g, ''));
    return { model, ft, html, seen, tex: texOf(html) };
  };
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const numberAfter = (lines, start) => {
    const row = lines.find((t) => t.startsWith(start));
    const m = row && row.match(/([\d.]+)[^\d]*$/);
    return m ? Number(m[1]) : NaN;
  };
  const CLAYSAND = [layer(0, 9, 19, 25, 9, 22)];
  try {
    setLanguage('de', { store: false });
    // Höchstlast als Fixpunkt: Probe mit eigener Rechnung (Brinch Hansen) aus den gezeigten Werten
    {
      const r = run({ layers: CLAYSAND, footing: { shape: 'rect', b: 1.8, l: 2.6, t: 1.1, VG: 600, VQ: 200, deltaR: 9 } });
      const E = r.ft.maxLoad.Ed;
      const phi = Math.atan(Math.tan(25 * RADIANS) / 1.2);
      const H = E * Math.tan(9 * RADIANS);
      const m = H / (E + (1.8 * 2.6 * 6) / Math.tan(phi));
      const Nq = Math.exp(Math.PI * Math.tan(phi)) * Math.tan(Math.PI / 4 + phi / 2) ** 2;
      const iq = (1 - 0.5 * m) ** 5;
      const ig = (1 - 0.7 * m) ** 5;
      const ic = iq - (1 - iq) / (Nq - 1);
      const from = r.tex.findIndex((t) => t.startsWith('E_{d,\\max} = R_{N,d}(E_{d,\\max})'));
      const rows = r.tex.slice(from + 1, from + 7);
      const factors = rows.find((t) => t.startsWith('i_q = ')) || '';
      const last = rows.find((t) => t.startsWith('R_{N,d}(E_{d,\\max}) = ')) || '';
      checks.push(check(from >= 0 && near(numberAfter(rows, 'H_d = '), H, 0.006) && near(numberAfter(rows, 'm = '), m, 6e-5)
        && factors === `i_q = ${fixed(iq, 3)},\\qquad i_\\gamma = ${fixed(ig, 3)},\\qquad i_c = ${fixed(ic, 3)}` && last.includes(fixed(E, 2)) && last.endsWith('= E_{d,\\max}'),
        `Höchstlast mit Kohäsion und Lastneigung: Probe bei E_d,max = ${fixed(E, 2)} kN mit H_d, m, i-Faktoren und R_N,d`));
      const clay = run({ layers: [layer(0, 9, 18, 0, 36, 8)], footing: { shape: 'rect', b: 2, l: 2.5, t: 0.8, VG: 250, deltaR: 9 } });
      const u = (clay.ft.maxLoad.Ed * Math.tan(9 * RADIANS)) / (5 * 24);
      const at = clay.tex.findIndex((t) => t.startsWith('E_{d,\\max} = R_{N,d}(E_{d,\\max})'));
      const ur = clay.tex.slice(at + 1, at + 7);
      checks.push(check(clay.ft.maxLoad.limit === 'fixpoint' && near(numberAfter(ur, 'u = '), u, 6e-5) && ur.includes(`i_c = ${fixed(0.5 + 0.5 * Math.sqrt(1 - u), 3)}`), 'Höchstlast undrainiert: Probe mit u und i_c'));
      const strip = run({ layers: SAND, footing: { shape: 'strip', b: 1.4, t: 0.9, VG: 300, deltaR: 6 } });
      checks.push(check(strip.ft.maxLoad.at === null && !strip.seen.includes('Probe mit'), 'Höchstlast ohne Abhängigkeit von der Last: keine Probe nötig'));
    }
    // Probe: Π und die drei Glieder mit eigener Rechnung, auch mit g und b; Summe · A′ / γ_R = E_d,max
    {
      const r = run({ layers: CLAYSAND, footing: { shape: 'rect', b: 1.8, l: 2.6, t: 1.1, VG: 600, eb: 0.15, deltaR: 8, alpha: 5, beta: 9, gammaR: 1.2 } });
      const { ft } = r;
      const F0 = ft.factors;
      const E = ft.maxLoad.Ed;
      const cot = 1 / Math.tan(ft.soil.phiD * RADIANS);
      const m = (E * Math.tan(8 * RADIANS)) / (E + 1.5 * 2.6 * 6 * cot);
      const iq = (1 - 0.5 * m) ** 5;
      const i = { c: iq - (1 - iq) / (ft.N.Nq - 1), q: iq, g: (1 - (0.7 - 5 / 450) * m) ** 5 };
      const P = Object.fromEntries(['c', 'q', 'g'].map((k) => [k, F0.s[k] * F0.d[k] * i[k] * F0.g[k] * F0.b[k]]));
      const part = [6 * ft.N.Nc * P.c, ft.soil.sigmaT * ft.N.Nq * P.q, 0.5 * 1.5 * ft.soil.gamma2 * ft.N.Ng * P.g];
      const from = r.tex.findIndex((t) => t.startsWith('E_{d,\\max} = R_{N,d}(E_{d,\\max})'));
      const rows = r.tex.slice(from + 1, from + 8);
      checks.push(check(from >= 0 && rows.includes(`\\Pi_c = ${fixed(P.c, 3)},\\qquad \\Pi_q = ${fixed(P.q, 3)},\\qquad \\Pi_\\gamma = ${fixed(P.g, 3)}`)
        && rows.some((t) => t.startsWith('\\sigma_f = ') && t.includes(`= ${part.map((x) => fixed(x, 2)).join(' + ')} `) && t.includes(` ${fixed(part[0] + part[1] + part[2], 2)}`)) && near(((part[0] + part[1] + part[2]) * 1.5 * 2.6) / 1.2, E, 1e-6 * E),
        'Höchstlast: Π und die drei Glieder der Probe stimmen, Summe · A′ / γ_R = E_d,max'));
    }
    // Schlusssatz: Setzung nur, wenn eine gerechnet ist; Abhilfe beim Streifen ohne „länger“
    {
      const without = run({ layers: SAND, footing: { shape: 'strip', b: 1, t: 0.6, VG: 900 } });
      const withS = run({ layers: SAND, footing: { shape: 'rect', b: 1, l: 1.2, t: 0.6, VG: 2500, zs: 4 } });
      checks.push(check(!without.seen.includes('Für die Setzung') && without.seen.includes('Nicht nachgewiesen: Gleiten') && withS.seen.includes('Für die Setzung gibt es hier keinen Grenzwert'), 'Schlusssatz zur Setzung nur mit Setzungsrechnung'));
      checks.push(check(without.seen.includes('Abhilfe: Fundament breiter, tiefer gründen, Last kleiner.') && withS.seen.includes('Abhilfe: Fundament breiter oder länger'), 'Abhilfe: beim Streifen (je Meter) nicht „länger“'));
      checks.push(check(withS.seen.includes('Ohne Aushubentlastung: Es zählt der ganze Sohldruck'), 'Setzung ohne Aushubentlastung: steht da'));
    }
    // Setzungsbeiwert: I(0), Bogenmass, Werte zum Kontrollieren, l/b und z/b für die Tafel
    {
      const r = run({ layers: SAND, footing: { shape: 'rect', b: 1.6, l: 2.4, t: 1, VG: 500, zs: 4, netPressure: true } });
      checks.push(check(r.seen.includes('arctan im Bogenmass. An der Sohle ist I(0) = 1.') && r.seen.includes(`I(1.60 m) = ${fixed(influenceK(2.4, 1.6, 1.6), 3)}`) && r.seen.includes('mit l/b = 1.50 und z/b = 2.50'),
        'J_s: I(0) = 1, Bogenmass, Kontrollwerte I(ζ), l/b und z/b mit Zahlen'));
      checks.push(check(r.seen.includes('Aushubentlastung: Vom Sohldruck p') && r.seen.includes('γ′i ist über dem GWS γ, darunter γ − γw') && r.seen.includes('Die 1000 rechnet'), 'Aushubentlastung: was abgezogen wird, was γ′_i heisst und woher die 1000 kommt'));
      const strip = run({ layers: SAND, footing: { shape: 'strip', b: 1.2, t: 0.5, VG: 200, zs: 3 } });
      checks.push(check(strip.seen.includes('mit l/b = ∞ und z/b je Schichtgrenze (zs/b = 2.50)') && /^M_\{E,m\} = [^=]+ = \\dfrac\{[\d.]+\}\{[\d.]+ \/ 30 \+ [\d.]+ \/ 50\} (=|\\approx) /m.test(strip.tex.join('\n')), 'Setzung in zwei Schichten: z/b je Schichtgrenze, M_E,m mit Zahlen'));
    }
    // M_E,m: Zahl und Satz; mit Aushubentlastung zählt p_0
    {
      const TWO = [layer(0, 1.5, 19, 30, 0, 12), layer(1, 2, 20, 28, 3, 30), layer(2, 9, 21, 33, 0, 55)];
      const foot = { shape: 'rect', b: 1.6, l: 2, t: 0.8, VG: 450, zs: 5 };
      const [gross, net] = [false, true].map((netPressure) => run({ layers: TWO, footing: { ...foot, netPressure } }));
      const st = net.ft.settlement;
      const equal = st.Js / st.rows.reduce((s, x) => s + x.dJs / x.ME, 0);
      const line = net.tex.find((t) => t.startsWith('M_{E,m} = ')) || '';
      checks.push(check(line.includes(`${fixed(equal, 2)}\\,`) && near((st.p0 * 1.6 * st.Js) / (1000 * equal), st.s, 1e-9)
        && gross.seen.includes('s = p · b · Js / (1000 · ME,m)') && net.seen.includes('s = p0 · b · Js / (1000 · ME,m)'), `M_E,m = ${fixed(equal, 2)} MN/m²: Zahl stimmt, mit Aushubentlastung steht p_0 da`));
    }
    // klaffende Fuge: in „Prüfung“ erklärt, im Nachweis genannt
    {
      const ok = run({ layers: SAND, footing: { shape: 'strip', b: 1.8, t: 1, VG: 150, eb: 0.45 } });
      const over = run({ layers: SAND, footing: { shape: 'strip', b: 1.8, t: 1, VG: 40, eb: 0.7 } });
      const proof = (html) => sectionsOf(html).find((s) => titlesOf(s)[0] === 'Nachweis') || '';
      checks.push(check(ok.seen.includes('Die Fuge klafft.') && ok.seen.includes('höchstens bis zur Mitte der Sohle klaffen') && verdictOf(proof(ok.html)) === 'ok', 'klaffende Fuge: a, 3a und die Regel sind in „Prüfung“ erklärt'));
      checks.push(check(over.ft.verdict.ok && over.ft.pressure.halfOk === false && verdictOf(proof(over.html)) === 'bad' && !proof(over.html).includes('\\checkmark') && plainText(proof(over.html)).includes('Die Fuge klafft über mehr als die halbe Sohle (siehe Sohldruck). Der Nachweis ist damit nicht erfüllt.'),
        'Fuge über die halbe Sohle: kein ✓ im Nachweis, wie in der Kopfzeile'));
    }
    // γ_γ ≠ 1: Formeln wie die eingesetzten Zahlen
    {
      const r = run({ gws: 2, q: 5, layers: [layer(0, 10, 20, 30, 0)], footing: { shape: 'strip', b: 1.6, t: 1.2, VG: 200, gammaGamma: 1.25 } });
      const all = r.tex.join('\n');
      checks.push(check(/^\\sigma'_t = \\sum \\dfrac\{\\gamma_i\}\{\\gamma_\\gamma\} \\cdot h_i \+ q = /m.test(all) && r.seen.includes('die Auflast q nicht') && /^\\gamma'_d = \\dfrac\{\\gamma - \\gamma_w\}\{\\gamma_\\gamma\} = \\dfrac\{20 - 10\}\{1\.25\} = 8\.00/m.test(all),
        'γ_γ ≠ 1: σ′_t mit γ_i/γ_γ, γ′_d gerechnet'));
    }
    // Gleiten auf der geneigten Sohle: N_d mit Formel und Zahl
    {
      const r = run({ layers: [layer(0, 10, 19, 24, 0, 20)], footing: { shape: 'strip', b: 1.4, t: 0.9, VG: 200, alpha: 28 } });
      const N = 270 * Math.cos(28 * RADIANS);
      checks.push(check(r.seen.includes(`mit Nd = Vd·cos α = ${fixed(N, 1)} kN/m`), `geneigte Sohle, Gleiten: N_d = ${fixed(N, 1)} kN/m steht da`));
      const tilt = run({ layers: [layer(0, 10, 19, 24, 0, 20)], footing: { shape: 'strip', b: 1.4, t: 0.9, VG: 200, alpha: 3, deltaR: 30 } });
      const H = 270 * Math.tan(30 * RADIANS);
      const Nt = 270 * Math.cos(3 * RADIANS) + H * Math.sin(3 * RADIANS);
      checks.push(check(near(tilt.ft.sliding.N, Nt, 1e-9) && tilt.seen.includes(`mit Nd = Vd·cos α + Hd·sin α = ${fixed(Nt, 1)} kN/m`), 'geneigte Sohle mit Horizontallast: N_d mit beiden Anteilen'));
      const wet = run({ gws: 0.5, layers: SAND, footing: { shape: 'strip', b: 1.4, t: 0.9, VG: 200 } });
      const wetNet = run({ gws: 0.5, layers: SAND, footing: { shape: 'strip', b: 1.4, t: 0.9, VG: 200, zs: 3, netPressure: true } });
      checks.push(check(wet.seen.includes('selbst abziehen (wirksame Last).') && wetNet.seen.includes('die Aushubentlastung der Setzung rechnet dazu passend')
        && [{ VG: 0 }, { zs: 3, VG: 200, layers: SAND.map((x) => ({ ...x, ME: null })) }].every(({ layers = SAND, ...f }) => !run({ gws: 0.5, layers, footing: { shape: 'strip', b: 1.4, t: 0.9, zs: 3, netPressure: true, ...f } }).seen.includes('die Aushubentlastung der Setzung')), 'GWS über der Sohle: Satz zur Aushubentlastung nur mit Setzung'));
    }
    // Höchstlast, bei der das Fundament gleitet oder die Formel nicht gilt: steht dabei, auch ohne Last
    {
      const slide = { shape: 'strip', b: 1.6, t: 0.8, VG: 80, deltaR: 34 };
      const withLoad = run({ layers: SAND, footing: slide });
      const noLoad = run({ layers: SAND, footing: { ...slide, VG: 0 } });
      const tilted = run({ layers: SAND, footing: { ...slide, VG: 0, deltaR: 0, alpha: 30 } });
      const fine = run({ layers: SAND, footing: { ...slide, deltaR: 8 } });
      const steep = run({ layers: SAND, footing: { ...slide, deltaR: 0, beta: 29 } });
      const gap = { shape: 'rect', b: 2, l: 3, t: 1, eb: 0.75 };
      const opens = (footing) => run({ layers: SAND, footing: { ...gap, ...footing } }).seen.includes('klafft die Fuge bei jeder Last über mehr als die halbe Sohle');
      checks.push(check(opens({ VG: 300 }) && opens({ VG: 0 }) && opens({ VG: 300, eb: 0.5, el: 0.8 }) && !opens({ VG: 300, eb: 0.5 }), 'Höchstlast: Fuge über die halbe Sohle steht dabei, auch ohne Last'));
      const says = (r) => r.seen.includes('Achtung: Das Fundament gleitet bei jeder Last.');
      checks.push(check(says(withLoad) && says(noLoad) && says(tilted) && !says(fine) && [noLoad, tilted].every((r) => r.ft.warnings.some((w) => w.code === 'ftSliding') && r.seen.includes('Das Fundament gleitet.')) && steep.seen.includes('Achtung: Das Gelände ist mindestens so steil wie φd, die Formel gilt nicht. Ed,max und Ek,max sind keine zulässige Last.'),
        'Höchstlast: Wo das Fundament gleitet oder die Formel nicht gilt, steht es dabei, auch ohne Last'));
      checks.push(check(!withLoad.seen.includes('Nicht nachgewiesen: Gleiten') && withLoad.seen.includes('Nicht nachgewiesen: Geländebruch') && fine.seen.includes('Nicht nachgewiesen: Gleiten'), 'gleitet das Fundament, steht nicht zugleich „Nicht nachgewiesen: Gleiten“ da'));
      checks.push(check([noLoad, tilted].every((r) => !r.seen.includes('Nicht nachgewiesen: Gleiten') && r.seen.includes(`Ohne Last gerechnet mit der Höchstlast Vd = Ed,max = ${fixed(r.ft.maxLoad.Ed, 1)} kN/m`) && r.seen.includes('alles als ständige Last') && !r.seen.includes('Aufteilung')) && !withLoad.seen.includes('Ohne Last'),
        'ohne Last: Die Gleitmeldung nennt die Höchstlast, der Schlusssatz widerspricht nicht'));
      // hält unter V_d, gleitet aber bei der Höchstlast
      const later = run({ layers: [layer(0, 9, 20, 20, 20, 20)], footing: { shape: 'strip', b: 2, t: 1, VG: 40, deltaR: 30 } });
      checks.push(check(later.ft.sliding.ok && !later.ft.maxLoad.sliding.ok && later.seen.includes('Achtung: Das Fundament gleitet schon ab Ed') && !later.seen.includes('nicht erfüllt'), 'Höchstlast: Hinweis auch, wenn das Fundament unter V_d noch hält'));
      // Abhilfe: mittiger und weniger geneigt nur, wo es etwas gibt
      const help = run({ layers: SAND, footing: { shape: 'rect', b: 1, l: 1.2, t: 0.6, VG: 2500, eb: 0.1, deltaR: 4 } });
      checks.push(check(help.seen.includes('Abhilfe: Fundament breiter oder länger, tiefer gründen, Last kleiner, Last mittiger, Last weniger geneigt.'), 'Abhilfe mit Ausmitte und Lastneigung'));
      setLanguage('en', { store: false });
      const [enLoad, enFree, enHelp] = [later.model, noLoad.model, help.model].map((model) => plainText(footingSolution(model, computeFooting(model), { mode: 'exam', decimals: 2 }).html));
      setLanguage('de', { store: false });
      checks.push(check(enLoad.includes('Note: The footing slides already from Ed =') && enFree.includes('Without load, calculated with the maximum load Vd = Ed,max =') && enFree.includes('Note: The footing slides at any load.') && enLoad.includes('Sliding starts where the force in the base equals the sliding resistance:')
        && enHelp.includes('Remedies: wider or longer footing, deeper foundation, smaller load, less eccentric load, less inclined load.'), 'Gleiten und Abhilfe auch auf Englisch'));
      const flat = run({ layers: SAND, footing: { shape: 'rect', b: 3, l: 2, t: 1, VG: 300, alpha: 6 } });
      checks.push(check(flat.seen.includes('die Sohle steigt in der Skizze nach rechts an; l waagrecht') && flat.seen.includes('Die Sohlneigung α wirkt damit in Richtung l'), 'Seitentausch: geneigt ist die Seite l'));
      // die genannte Last ist die Grenze: knapp darunter hält es, knapp darüber gleitet es
      const COH = [layer(0, 9, 19, 24, 6, 20)];
      const CLAY = [layer(0, 9, 20, 0, 12, 5)];
      const undrainedText = (deltaR) => run({ layers: CLAY, footing: { shape: 'rect', b: 2, l: 2.5, t: 4, VG: 90, deltaR } }).seen;
      const cases = [
        [COH, { deltaR: 30 }, '\\tan\\delta_R - \\tan\\varphi_d'],
        [COH, { alpha: 30 }, '\\sin\\alpha - \\cos\\alpha \\cdot \\tan\\varphi_d'],
        [COH, { deltaR: 33, alpha: 4 }, 'T_d/V_d - N_d/V_d \\cdot \\tan\\varphi_d', '\\tan\\delta_R \\cdot \\cos\\alpha - \\sin\\alpha'],
        [[layer(0, 9, 19, 8, 6, 20)], { deltaR: 3, alpha: 29 }, 'T_d/V_d - N_d/V_d \\cdot \\tan\\varphi_d', '\\sin\\alpha - \\tan\\delta_R \\cdot \\cos\\alpha'],
        [CLAY, { deltaR: 38, t: 4 }, '\\tan\\delta_R'],
        [CLAY, { deltaR: 18, alpha: 28, t: 4 }, '\\tan\\delta_R'], // u > 1 kommt vor dem Rutschen die Sohle hinunter
        [CLAY, { deltaR: 5, alpha: 30, t: 4 }, '\\sin\\alpha - \\tan\\delta_R \\cdot \\cos\\alpha'],
        [CLAY, { alpha: 30, t: 4 }, '\\sin\\alpha'],
      ];
      const angle = (v) => String(Number(v.toFixed(2)));
      const wrongStart = cases.filter(([layers, f, below, along]) => {
        const at = (VG) => run({ layers, footing: { shape: 'rect', b: 2, l: 2.5, t: 0.9, VG, ...f } });
        const r = at(400);
        const from = r.ft.maxLoad?.slideFrom;
        const row = r.tex.find((t) => t.replace(/ /g, '').startsWith(`E_d = \\dfrac{A' \\cdot c_d}{${below}} = `.replace(/ /g, ''))) || '';
        // Last und Sohle geneigt: T_d/V_d und N_d/V_d in eigenen Zeilen, mit den Kräften des Kerns verglichen
        const s = r.ft.maxLoad?.sliding;
        const V = r.ft.maxLoad?.Ed;
        const has = (start, value) => r.tex.some((t) => t.replace(/ /g, '').startsWith(start.replace(/ /g, '')) && new RegExp(`(=|approx) ${fixed(value, 4)}$`).test(t));
        if (along && !(has(`\\dfrac{T_d}{V_d} = ${along} = `, Math.abs(s.T) / V) && has('\\dfrac{N_d}{V_d} = \\cos\\alpha + \\tan\\delta_R \\cdot \\sin\\alpha = ', s.N / V))) return true;
        return !(from > 0 && r.seen.includes(`gleitet schon ab Ed = ${fixed(from, 2)} kN.`) && row.includes(` ${fixed(from, 2)}`) && row.includes(` = \\dfrac{5.00 \\cdot ${fixed(r.ft.soil.cD, 2)}}{`) && (!row.includes('varphi') || row.includes(`\\tan ${angle(r.ft.soil.phiD)}^\\circ}`)) && at((from * 0.999) / 1.35).ft.sliding.ok && !at((from * 1.001) / 1.35).ft.sliding.ok);
      }).map(([, f]) => JSON.stringify(f));
      checks.push(check(!wrongStart.length, `Höchstlast: die Last, ab der das Fundament gleitet, stimmt und ist gerechnet${wrongStart.length ? ` – ${wrongStart.join(', ')}` : ''}`));
      const byLoad = run({ layers: CLAY, footing: { shape: 'rect', b: 2, l: 2.5, VG: 100, deltaR: 18, alpha: 28, t: 4 } });
      const byBase = run({ layers: CLAY, footing: { shape: 'rect', b: 2, l: 2.5, VG: 100, deltaR: 5, alpha: 30, t: 4 } });
      checks.push(check(byLoad.seen.includes('so gross ist wie die Haftung A′ · cd (u = 1):') && byBase.seen.includes('wo die Kraft in der Sohle so gross ist wie') && byBase.tex.some((t) => t.startsWith('E_d = ') && t.includes(' = 94.29')), 'Beginn des Gleitens undrainiert: H_d = A′·c_d oder die Sohle hinunter'));
      const free = run({ layers: CLAY, footing: { shape: 'rect', b: 2, l: 2.5, t: 4, VG: 0, deltaR: 38 } });
      const part = 'ohne Last gerechnet mit der Höchstlast Ed,max';
      checks.push(check(free.seen.includes(part) && free.seen.includes('das Fundament gleitet') && !undrainedText(38).includes(part) && undrainedText(38).includes('das Fundament gleitet'), 'undrainiert gleitend ohne Last: Die Meldung nennt die Höchstlast'));
      // mehrere Gründe: ein „Achtung“; an der Gleitgrenze ist E_d,max keine Grundbruchlast
      const many = run({ layers: COH, footing: { shape: 'rect', b: 2, l: 2.5, t: 1, VG: 300, eb: 0.8, deltaR: 30, beta: 25 } });
      const edge = run({ layers: [layer(0, 9, 20, 0, 20, 5)], footing: { shape: 'rect', b: 2, l: 2.5, t: 1, VG: 60, eb: 0.8, deltaR: 20 } });
      const count = (text, part) => text.split(part).length - 1;
      // rutscht es schon vor u = 1 die Sohle hinunter, heisst u = 1 nicht „Gleitgrenze“
      const early = run({ layers: [layer(0, 9, 20, 0, 15, 5)], footing: { shape: 'rect', b: 2, l: 2.5, t: 1.8, VG: 60, deltaR: 10, alpha: 28 } });
      checks.push(check(edge.seen.includes('darum die Gleitgrenze u = 1') && early.ft.maxLoad.limit === 'sliding' && early.ft.maxLoad.slideFrom < early.ft.maxLoad.Ed && early.seen.includes('darum die Grenze u = 1') && !early.seen.includes('Gleitgrenze'), 'Höchstlast undrainiert: „Gleitgrenze“ nur, wo das Gleiten dort beginnt'));
      setLanguage('en', { store: false });
      const manyEn = run({ layers: COH, footing: { shape: 'rect', b: 2, l: 2.5, t: 1, VG: 300, eb: 0.8, deltaR: 30, beta: 25 } }).seen;
      setLanguage('de', { store: false });
      checks.push(check(count(manyEn, 'Note: The footing slides') === 1 && manyEn.includes('The ground is at least as steep as φd, the formula does not apply. Ed,max and Ek,max are not an allowable load.') && manyEn.includes('With this eccentricity the joint opens beyond half the base at any load.'), 'Höchstlast: mehrere Gründe auch englisch'));
      checks.push(check(count(many.seen, 'Achtung:') === 1 && count(many.seen, 'keine zulässige Last') === 1 && !many.seen.includes('gelten nur für den Grundbruch')
        && edge.ft.maxLoad.limit === 'sliding' && edge.seen.includes('klafft die Fuge bei jeder Last') && !edge.seen.includes('gelten nur für den Grundbruch'), 'Höchstlast: mehrere Gründe in einem Hinweis, ohne Widerspruch'));
      // geneigte Sohle: „vereinfacht, lotrecht gemessen“ mit der Richtung (Entscheid 26.12.2026); Schwelle δ_R = α/2
      const tilt = (deltaR, alpha, layers = SAND, mode = 'exam') => run({ layers, footing: { shape: 'rect', b: 2, l: 3, t: 1, VG: 100, deltaR, alpha } }, mode).seen;
      const simple = 'Vereinfacht, lotrecht gemessen: ';
      const [none, under, at, over] = [0, 4.9, 5, 5.1].map((deltaR) => tilt(deltaR, 10));
      checks.push(check(none.includes('um |δR − α| = 10° geneigt statt um δR = 0°: RN,d kann darum zu gross sein (unsichere Seite).') && under.includes('um |δR − α| = 5.1° geneigt statt um δR = 4.9°: RN,d kann darum zu gross sein')
        && at.includes('um |δR − α| = 5° geneigt, gleich viel wie δR: Hier ändert das nichts.') && over.includes('um |δR − α| = 4.9° geneigt statt um δR = 5.1°: RN,d kann darum zu klein sein (sichere Seite).'), 'geneigte Sohle: Der Satz nennt die Richtung, genau, knapp unter und über δ_R = α/2'));
      checks.push(check(['overview', 'exam', 'explain'].every((mode) => tilt(3, 10, SAND, mode).split(simple).length === 2 && !tilt(3, 0, SAND, mode).includes(simple)), 'geneigte Sohle: Satz in jeder Stufe einmal, ohne Sohlneigung nie'));
      checks.push(check(tilt(3, 10).includes('Die i-Faktoren rechnen mit Vd lotrecht und Hd waagrecht') && tilt(3, 10, CLAY).includes('Der Faktor ic rechnet mit Hd waagrecht'), 'geneigte Sohle: undrainiert geht es nur um i_c'));
      // die Richtung an der Zahl: i_q mit den Kräften längs und quer zur Sohle
      const iq = (angle) => (1 - 0.5 * Math.tan((angle * Math.PI) / 180)) ** 5;
      const app = (deltaR) => run({ layers: SAND, footing: { shape: 'rect', b: 2, l: 3, t: 1, VG: 100, deltaR, alpha: 10 } }).ft.factors.i.q;
      checks.push(check(app(4.9) > iq(5.1) && near(app(5), iq(5), 1e-9) && app(5.1) < iq(4.9), 'geneigte Sohle: Die Richtung stimmt mit i_q aus T_d/N_d überein'));
      setLanguage('en', { store: false });
      const tiltEn = [tilt(0, 10), tilt(8, 10), tilt(5, 10)];
      setLanguage('de', { store: false });
      checks.push(check(tiltEn.every((text) => text.includes('Simplified, measured vertically: ')) && tiltEn[0].includes('may therefore be too large (unsafe side)') && tiltEn[1].includes('may therefore be too small (safe side)') && tiltEn[2].includes('this makes no difference here'), 'geneigte Sohle: Satz auch englisch'));
      const swap = run({ layers: SAND, footing: { shape: 'rect', b: 3, l: 2, t: 1, VG: 300, alpha: 6, beta: 5, deltaR: 4 } });
      checks.push(check(swap.seen.includes('Die Neigungen δR, α und β wirken damit in Richtung l'), 'Seitentausch mit mehreren Neigungen'));
      const bare = run({ layers: [layer(0, 9, 20, 0, 20, 5)], footing: { shape: 'rect', b: 2, l: 2.5, t: 0, VG: 100 } });
      checks.push(check(bare.seen.includes('es zählt nur die Kohäsion') && !withLoad.seen.includes('es zählt nur die Kohäsion') && run({ layers: CLAY, footing: { shape: 'rect', b: 2, l: 2.5, t: 1, VG: 60 } }).seen.includes('Es zählen die Kohäsion und die Überlagerung'), 'undrainiert: Überlagerung nur genannt, wo es eine gibt'));
      const both = run({ layers: SAND, footing: { ...slide, deltaR: 5, alpha: 6, beta: 7 } });
      checks.push(check(both.seen.includes('die Sohle steigt in Richtung der Lastneigung an; b waagrecht, t an der höheren Kante gemessen') && both.seen.includes('das Gelände fällt vom Fundament weg'), 'Sohl- und Geländeneigung: Richtung genannt'));
      const undrained = run({ layers: [layer(0, 9, 20, 0, 12, 5)], footing: { shape: 'rect', b: 2, l: 2.5, t: 4, VG: 90, deltaR: 38 } }, 'explain');
      checks.push(check(undrained.ft.maxLoad.limit === 'slides' && undrained.seen.includes('RN,d bleibt gleich gross') && run({ layers: CLAY, footing: { shape: 'rect', b: 2, l: 2.5, t: 1, VG: 30, deltaR: 3 } }).seen.includes('u wird grösser, ic und RN,d werden kleiner') && plainText(undrained.html).includes('Es trägt nur noch das Tiefenglied') && !undrained.html.includes('Der Nachweis ist erfüllt'), 'undrainiert: nur i_c ändert sich, im Gleitbereich trägt nur das Tiefenglied'));
    }
    // Sätze und Quellen, die in „Prüfung“ stehen müssen („≈“ erklärt app.js mit approxLine über dem Lösungsweg)
    {
      const r = run({ layers: SAND, footing: { shape: 'rect', b: 1.7, l: 2.3, t: 1, VG: 500, VQ: 150 } });
      const want = ['Die Last steht mittig', 'γF ist das Mittel aus γG und γQ', 'mit derselben Aufteilung VQ/VG', 'Nγ nach Brinch Hansen', 'Formfaktoren nach De Beer und Vesić', 'Tiefenfaktoren nach Brinch Hansen', 'mit den ungerundeten Faktoren', 'Last lotrecht, δR = 0'];
      const missing = want.filter((text) => !r.seen.includes(text));
      checks.push(check(!missing.length, `„Prüfung“ nennt Ausmitte, γ_F, Herkunft der Formeln und ungerundete Faktoren${missing.length ? ` – fehlt: ${missing.join('; ')}` : ''}`));
    }
  } finally {
    setLanguage(keep, { store: false });
  }
  return checks;
}

// Prüfung der Prüfung: ein anderes Urteil fällt auf
function selfChecks(runs) {
  const c = CASES.find((x) => x.key === 'noSettle');
  const ft = runs.noSettle;
  const lastProof = (html) => sectionsOf(html).find((s) => titlesOf(s)[0] === 'Nachweis') || '';
  const keep = lang();
  setLanguage('de', { store: false });
  try {
    const a = footingSolution(c.model, ft, { mode: 'exam', decimals: 2 }).html;
    const b = footingSolution(c.model, { ...ft, verdict: { ...ft.verdict, ok: !ft.verdict.ok } }, { mode: 'exam', decimals: 2 }).html;
    return [
      check(verdictOf(lastProof(a)) !== verdictOf(lastProof(b)), 'Selbstprüfung: das Urteil folgt ft.verdict.ok'),
      check(sigmaSum(a) !== null && resistanceLine(a) !== null && shownValue(a, '\\sigma_f = ') !== null, 'Selbstprüfung: Summe σ_f und R_N,d werden gefunden'),
    ];
  } finally {
    setLanguage(keep, { store: false });
  }
}

export async function testGroups() {
  const groups = [];
  const runs = {};
  for (const c of CASES) runs[c.key] = computeFooting(c.model);
  for (const c of CASES) {
    const ft = runs[c.key];
    if (!ft.ok) {
      groups.push({ title: `Lösungsweg Fundament – ${c.name}`, checks: [check(false, `${c.name}: computeFooting ohne Ergebnis (${JSON.stringify(ft.errors)})`)] });
      continue;
    }
    groups.push({ title: `Lösungsweg Fundament – ${c.name}`, checks: caseChecks(c.name, c.model, ft) });
  }
  groups.push({ title: 'Lösungsweg Fundament – Randfälle und Inhalt', checks: contentChecks(runs).concat(selfChecks(runs)) });
  groups.push({ title: 'Lösungsweg Fundament – mit dem Blatt nachrechnen (Rechenprüfung 26.12.2026)', checks: followChecks() });

  // Beispiele aus examples.js
  const examples = EXAMPLES.filter((ex) => ex.group === 'footing');
  const checks = [check(examples.length >= 3, `${examples.length} Fundamentbeispiele in examples.js`)];
  for (const ex of examples) {
    const model = sanitizeModel(clone(ex.model));
    const ft = computeFooting(model);
    if (!ft.ok) {
      checks.push(check(false, `${ex.id}: computeFooting ohne Ergebnis (${JSON.stringify(ft.errors)})`));
      continue;
    }
    checks.push(...caseChecks(ex.id, model, ft));
  }
  groups.push({ title: 'Lösungsweg Fundament – Beispiele mit computeFooting', checks });
  return groups;
}
