// Tests der Begriffe im Lösungsweg (js/terms.js): Box „Begriffe“ je Schritt und Erklärung beim Überfahren und Antippen
// der Formelzeichen (shared/term-tips.js), beides nur in der Stufe „Erklärt“.
// Ohne Browser gibt es kein KaTeX und damit keine Annotationen, aus denen die Box die Zeichen liest: Die Lösungswege
// laufen hier mit einem Ersatz, der nur die Annotation schreibt (fakeKatex). Im Browser (tests.html) prüft
// termTipChecks zusätzlich das Markieren im DOM mit echtem KaTeX (window.katexForTests).
import { GRUND_TERMS, termsFor, termArea, liftTex } from './terms.js';
import { termTipChecks, appTermsBoxCheck } from '../shared/tests-term-tips.js';
import { termForKey } from '../shared/term-tips.js';
import { texTerms } from '../shared/design-terms.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, clone } from './model.js';
import { compute, exampleModel } from './app.js';
import { renderSolution } from './solution.js';
import { slopeSolution } from './solution-slope.js';
import { footingSolution } from './solution-footing.js';
import * as earth from './earth-pressure.js';
import * as sheet from './sheet-pile.js';
import * as wall from './retaining-wall.js';
import * as slope from './slope.js';
import * as footing from './footing.js';
import { setLanguage, lang } from './i18n.js';
// Lösungswege und Skizzen von Spundwand und Stützmauer melden sich beim Laden an
import './solution-sheet.js';
import './solution-wall.js';

const MODULES = { earth, sheet, wall, slope, footing };
const AREAS = ['earth', 'sheet', 'beam', 'wall', 'slope', 'footing'];
const check = (ok, text) => ({ ok: Boolean(ok), text });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const decode = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
const plain = (html) => decode(String(html).replace(/<[^>]+>/g, ''));

// Lösungsweg mit einem KaTeX-Ersatz, der nur die Annotation (den TeX-Quelltext) schreibt; danach wie vorher
function withFakeKatex(fn) {
  const hadWindow = typeof window !== 'undefined';
  if (!hadWindow) globalThis.window = {};
  const before = window.katex;
  window.katex = { renderToString: (source) => `<span class="katex"><annotation encoding="application/x-tex">${esc(source)}</annotation></span>` };
  try {
    return fn();
  } finally {
    if (before === undefined) delete window.katex;
    else window.katex = before;
    if (!hadWindow) delete globalThis.window;
  }
}

function solutionOf(model, mode) {
  const run = compute(model, MODULES);
  const opts = { mode, decimals: 2, start: 1, sketch: false };
  if (model.mode === 'slope') return slopeSolution(model, run.slope, opts).html;
  if (model.mode === 'footing') return footingSolution(model, run.footing, opts).html;
  return renderSolution(model, run.ep, { sheetPile: run.sheet, wall: run.wall }, { mode, decimals: 2, sketch: false });
}

const sectionsOf = (html) => [...String(html).matchAll(/<section class="sol-step">[\s\S]*?<\/section>/g)].map((m) => m[0]);
const boxesOf = (html) => [...String(html).matchAll(/<div class="d-terms">[\s\S]*?<\/dl><\/div>/g)].map((m) => m[0]);
const dtsOf = (html) => [...String(html).matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1]);

// Formelzeichen einer Formel als Schlüssel wie in der gerenderten Formel (K_{\text{ah1}} → K_ah1, \gamma_w → γ_w,
// \varphi → φ); Zeichen in einem Index (m_{\alpha,i}, \gamma_\gamma) zählen nicht für sich
const GREEK = { varphi: 'φ', gamma: 'γ', alpha: 'α', beta: 'β', delta: 'δ', theta: 'θ', sigma: 'σ', eta: 'η', psi: 'ψ', Pi: 'Π', infty: '∞', min: 'min', max: 'max' };
const subText = (s) => s.replace(/\\text\{([^}]*)\}/g, '$1').replace(/\\,/g, '').replace(/\\([A-Za-z]+)/g, (all, name) => GREEK[name] ?? '').replace(/[{} ]/g, '').replace(/-/g, '−');
function formulaKeys(tex) {
  const keys = [];
  const source = tex.replace(/\\mathord\{/g, '{').replace(/\\text\{\([^)]*\)\}/g, '');
  for (const m of source.matchAll(/(?<!_|_\{|,)(\\[a-zA-Z]+|(?<![A-Za-z\\])[A-Za-z])('|\^\{?\*\}?)?_(\{(?:[^{}]|\{[^{}]*\})*\}|\\?[A-Za-z0-9]+)/g)) {
    const base = m[1].startsWith('\\') ? GREEK[m[1].slice(1)] : m[1];
    if (base && base !== 'min' && base !== 'max') keys.push(`${base}${m[2] === "'" && m[3] === 'N' ? '′' : ''}_${subText(m[3])}`); // x′_N (Wasserdruck unter der Nocke) ist nicht x_N
  }
  for (const m of source.matchAll(/(?<!_|_\{|,)\\(varphi|gamma|alpha|beta|delta|theta|sigma|eta|psi)(?![a-zA-Z_])/g)) keys.push(GREEK[m[1]]);
  return keys;
}

// Ein Beispiel je Bereich (Ruhedruck gehört zum Erddruck)
const SAMPLES = ['start', 'ruhedruck', 'spundwand-anker', 'stuetzmauer-sohle-nocke', 'boeschung-weiche-schicht', 'fundament-einzel-ausmitte'];

function listChecks() {
  const checks = [];
  const bad = GRUND_TERMS.filter((term) => !(term.re instanceof RegExp) || !term.sym || !term.text || !term.text.de || !term.text.en || term.text.de === term.text.en
    || (term.areas && !term.areas.every((a) => AREAS.includes(a))));
  checks.push(check(!bad.length, `${GRUND_TERMS.length} Begriffe mit Regel, Zeichen, Text de/en und gültigen Bereichen${bad.length ? ` – falsch: ${bad.map((t) => t.sym).join(' | ')}` : ''}`));
  const germanEn = GRUND_TERMS.filter((term) => /[äöüÄÖÜß]|\b(der|die|das|und|ist|nicht|mit|Boden|Wand)\b/.test(plain(term.text.en)));
  checks.push(check(!germanEn.length, `englische Texte ohne deutsche Wörter${germanEn.length ? ` – ${germanEn.map((t) => t.sym).join(' | ')}` : ''}`));
  // Mehrdeutige Zeichen: je Bereich die passende Erklärung
  const alpha = (area) => termForKey('α', termsFor(area));
  checks.push(check(/Wand/.test(alpha('earth').text.de) && /Tabelle Kap\. 8/.test(alpha('sheet').text.de) && alpha('wall') === alpha('earth'),
    'α: beim Erddruck und bei der Stützmauer die Wandneigung, bei der Spundwand ein Beiwert aus Kap. 8'));
  const A = (area) => termForKey('A', termsFor(area));
  checks.push(check(/Ankerkraft/.test(A('sheet').text.de) && /Betonfläche/.test(A('wall').text.de) && /Antrieb/.test(termForKey('A_25', termsFor('slope')).text.de),
    'A: Ankerkraft (Spundwand), Betonfläche (Stützmauer), A_i Antrieb der Lamelle (Böschung)'));
  const T = (area) => termForKey('T', termsFor(area));
  // Der Index l (h_l, x_l) ist nicht die Länge l der tieferen Gleitfuge (Lesertest 26.12.2026)
  const joint = (tex) => texTerms(tex, termsFor('wall')).some((t) => t.sym === 'ψ, l');
  checks.push(check(!joint('h_l = 0.40') && !joint('x_{l} = 1.20') && !joint('e_{a,l} = 1') && joint('\\dfrac{c \\cdot l}{\\gamma_c}') && joint('l = \\sqrt{a_N^2 + 1}'), 'l im Index ist nicht die Länge der Gleitfuge'));
  // Ein Buchstabe im Index ist keine eigene Grösse: M_V erklärt nicht die Kraft V, σ_f,q nicht die Auflast q
  const boxOf = (area, tex) => texTerms(tex, termsFor(area)).map((t) => plain(t.sym));
  const indexOnly = [['wall', 'V', 'M_V = G \\cdot x_G', 'V = G + E_v'], ['footing', 'q', '\\sigma_{f,q} = N_q \\cdot \\Pi_q', 'f = q \\cdot N_q'], ['footing', 's', 'J_s = \\sum \\Delta J_{s,i}', 's = p \\cdot J_s'], ['earth', 'w, W', '\\gamma_{w} \\cdot h_{w}', 'W = w \\cdot h_{w}']];
  const wrong = indexOnly.filter(([area, sym, index, own]) => boxOf(area, index).includes(sym) || !boxOf(area, own).includes(sym));
  checks.push(check(!wrong.length, `Buchstabe im Index ist keine eigene Grösse (V, q, s, w)${wrong.length ? ` – falsch: ${wrong.map((x) => x[1]).join(' | ')}` : ''}`));
  // m steht bei Hangwasser auch mitten in der Formel; der Index m bei Spencer ist etwas anderes
  const seep = (tex) => boxOf('slope', tex).includes('m, d');
  checks.push(check(seep('F_m = \\left(1 - m \\cdot \\dfrac{\\gamma_w}{\\gamma}\\right)') && seep('m = \\dfrac{h_1 - d}{h_1}') && !seep('F_m = 1.21') && !seep('\\sum Q_i(F_m, \\theta) \\cdot a_i = 0'), 'Hangwasser: m ist auch mitten in der Formel erklärt, der Index m nicht'));
  checks.push(check(/Einbindetiefe/.test(T('earth').text.de) && /treibt/.test(T('slope').text.de), 'T: Einbindetiefe (Erddruck, Spundwand, Stützmauer), treibende Kraft (Böschung)'));
  checks.push(check(termForKey('K_ah2,min', termsFor('earth')) === termForKey('K_ah', termsFor('earth')) && termForKey('K_ph1', termsFor('wall')).sym === 'K<sub>ph</sub>'
    && termForKey('e_ah2,obennetto', termsFor('earth')).sym === 'e<sub>ah</sub>' && termForKey('W_erf,S240', termsFor('sheet')).sym === 'W<sub>erf</sub>',
  'Zeichen mit Index in \\text{…}: K_ah2,min, K_ph1, e_ah2,oben mit „netto“, W_erf,S240 finden ihren Begriff'));
  const symOf = (key) => (termForKey(key, termsFor('earth')) || {}).sym;
  checks.push(check(symOf('E_av,ges') === 'E<sub>av,ges</sub>' && symOf('E_av,tot') === 'E<sub>av,ges</sub>' && symOf('E_av') === 'E<sub>a</sub>, E<sub>av</sub>' && symOf('E_a,ges') === 'E<sub>a,ges</sub>'
    && symOf('W_v') === 'W<sub>v</sub>' && symOf('W') === 'w, W', 'Wasser an der geneigten Wand: W_v, E_av,ges, E_a,ges, E_av und W haben je ihren eigenen Begriff'));
  // Stützmauer (28.12.2026): Krafteck mit denselben Zeichen wie beim Erddruck, Wasser bis zum Gelände vor der Mauer
  const wallSym = (key) => plain((termForKey(key, termsFor('wall')) || {}).sym || '–');
  const wallText = (key) => plain(((termForKey(key, termsFor('wall')) || {}).text || {}).de || '');
  checks.push(check(['E_a', 'E_av', 'E_a,ges', 'E_av,ges', 'W_v', 'θ'].every((key) => termForKey(key, termsFor('wall')) && termForKey(key, termsFor('wall')) === termForKey(key, termsFor('earth'))),
    `Stützmauer: Begriffe des Kraftecks wie beim Erddruck (${['E_a', 'E_av', 'E_a,ges', 'E_av,ges', 'W_v', 'θ'].map(wallSym).join(' | ')})`));
  checks.push(check(wallSym('E_h') !== '–' && wallSym('E_h') !== wallSym('E_a'), `Stützmauer: E_h (Summe der waagrechten Teile, ${wallSym('E_h')}) ist nicht E_a (${wallSym('E_a')})`));
  checks.push(check(boxOf('wall', '\\Sigma E_{h} = 40.10 + 12.30').some((s) => s === wallSym('E_h')), 'Stützmauer: ΣE_h wird in der Box erkannt'));
  checks.push(check(/Gelände vor der Mauer/.test(wallText('W')) && /Gelände vor der Mauer/.test(wallText('h_w')) && !/Gelände vor der Mauer/.test(termForKey('W', termsFor('earth')).text.de),
    'Stützmauer: w, W und h_w bis zum Gelände vor der Mauer; beim Erddruck die bisherige Erklärung'));
  return { title: 'Erklärt: Liste der Begriffe (js/terms.js)', checks };
}

function boxChecks() {
  const checks = [];
  const before = lang();
  setLanguage('de');
  try {
    const cases = [
      ['earth', String.raw`K_{\text{ah1}} = \tan^{2}\left(45^{\circ} - \dfrac{\varphi}{2}\right) = 0.406`, ['K<sub>ah</sub>', 'φ']],
      ['earth', String.raw`e_{\text{ah1,unten}} = K_{\text{ah1}} \cdot \sigma_{\text{v,unten}} = 0.403 \cdot 115.00 = 46.35\,\text{kN/m}^{2}`, ['e<sub>ah</sub>', 'K<sub>ah</sub>', 'σ<sub>v</sub>']],
      ['earth', String.raw`\delta = \dfrac{2}{3} \cdot \varphi,\quad \alpha = 0^{\circ}`, ['δ', 'φ', 'α']],
      ['sheet', String.raw`L_{\text{erf}} = \gamma_G \cdot \alpha \cdot H' = 1.0 \cdot 1.81 \cdot 6.00 = 10.86\,\text{m}`, ['L<sub>erf</sub>', 'γ<sub>G</sub>', 'α, β, δ', 'H, H′']],
      ['wall', String.raw`F_K = \dfrac{M_{\text{stb},d}}{M_{\text{dst},d}} = 5.52`, ['F<sub>K</sub>', 'M<sub>stb</sub>', 'M<sub>dst</sub>']],
      ['slope', String.raw`Z_i = c_i \cdot b_i + W_i \cdot \tan\varphi_i,\qquad A_i = W_i \cdot \sin\alpha_i`, ['Z<sub>i</sub>', 'c<sub>i</sub>, φ<sub>i</sub>', 'W<sub>i</sub>, b<sub>i</sub>, α<sub>i</sub>', 'A<sub>i</sub>']],
      // N_q und N_\gamma sind keine Auflast q und keine Wichte γ; \text{kN/m} ist keine Länge m
      ['footing', String.raw`N_\gamma = 1.8 \cdot (N_q - 1) \cdot \tan\varphi_d = 18.86`, ['N<sub>q</sub>, N<sub>c</sub>, N<sub>γ</sub>', 'φ<sub>k</sub>, φ<sub>d</sub>']],
      ['footing', String.raw`V_k = V_{G,k} + V_{Q,k} = 360\,\text{kN/m}`, ['V<sub>k</sub>, V<sub>G,k</sub>, V<sub>Q,k</sub>']],
    ];
    for (const [area, tex, expected] of cases) {
      const result = appTermsBoxCheck(termsFor(area), liftTex(tex), expected);
      checks.push({ ...result, text: `${area}: ${result.text}` });
    }
  } finally {
    setLanguage(before);
  }
  return { title: 'Erklärt: Box „Begriffe“ je Bereich', checks };
}

function solutionChecks() {
  const checks = [];
  const before = lang();
  try {
    for (const language of ['de', 'en']) {
      setLanguage(language);
      for (const id of SAMPLES) {
        const example = EXAMPLES.find((e) => e.id === id);
        if (!example) {
          checks.push(check(false, `Beispiel ${id} fehlt`));
          continue;
        }
        const model = exampleModel(example);
        const html = withFakeKatex(() => Object.fromEntries(['overview', 'exam', 'explain'].map((mode) => [mode, solutionOf(model, mode)])));
        const tag = `${id} · ${language}`;
        checks.push(check(!html.overview.includes('d-terms') && !html.exam.includes('d-terms'), `${tag}: „Übersicht“ und „Prüfung“ ohne Box „Begriffe“`));
        const boxes = boxesOf(html.explain);
        const dts = dtsOf(html.explain);
        checks.push(check(boxes.length >= 3 && dts.length === new Set(dts).size, `${tag}: „Erklärt“ mit ${boxes.length} Boxen „Begriffe“, jeder Begriff nur einmal (${dts.length})`));
        const misplaced = sectionsOf(html.explain).filter((s) => s.includes('d-terms') && s.includes('<details class="why"') && s.indexOf('d-terms') > s.indexOf('<details class="why"'));
        checks.push(check(!misplaced.length, `${tag}: Box „Begriffe“ steht vor der „Warum?“-Box`));
        if (language === 'en') {
          const text = plain(boxes.join(' '));
          const hit = text.match(/[äöüÄÖÜß]|\b(der|die|das|und|ist|Begriffe)\b/);
          checks.push(check(!hit, `${tag}: Begriffe ohne deutsche Wörter${hit ? ` („${hit[0]}“)` : ''}`));
        }
      }
    }
  } finally {
    setLanguage(before);
  }
  return { title: 'Erklärt: Box „Begriffe“ in den Lösungswegen, nur in „Erklärt“', checks };
}

// Jedes Formelzeichen in den Lösungswegen aller Beispiele hat eine Erklärung: Die Regel des Begriffs findet ihn im
// TeX der Formel (wie term-tips.js, ohne Inhalt von \text{…}), und sein Schlüssel passt zum Zeichen
function coverageChecks() {
  const checks = [];
  const before = lang();
  try {
    for (const language of ['de', 'en']) {
      setLanguage(language);
      const missing = new Set();
      let count = 0;
      // dazu eine Böschung mit Wasser im Zugriss (frei gewählt), die kein Beispiel zeigt, je ohne und mit SIA 267
      const wet = ['global', 'sia267'].map((method) => {
        const m = exampleModel(EXAMPLES.find((e) => e.id === 'boeschung-lehm'));
        Object.assign(m, { H: 5, q: 0, gws: 1.5, layers: [{ ...m.layers[0], h: 10, gamma: 18, phi: 25, c: 15 }] });
        Object.assign(m.slope, { angle: 50, freeSurface: true, method });
        return m;
      });
      // Zeichen der Regeln vom 26.12.2026, die kein Beispiel zeigt: Wasser an der geneigten Wand (W_v, E_av,ges), Nocke mit Kohäsion
      // und Mindesterddruck (Fuge auf der Höhe der Nocke), Berme mit Wasser nur im unteren Teil
      const own = (id, change) => { const m = exampleModel(EXAMPLES.find((e) => e.id === id)); change(m); return sanitizeModel(m); };
      const decided = [
        own('wandneigung-gelaende', (m) => { m.gws = 2; }),
        own('stuetzmauer-sohle-nocke', (m) => { m.minPressure = true; m.layers = m.layers.map((l) => ({ ...l, phi: 25, c: 10 })); }),
        own('boeschung-berme', (m) => { m.gws = m.slope.berms[0].z + 1; }),
      ];
      for (const model of [...EXAMPLES.map(exampleModel), ...wet, ...decided]) {
        const list = termsFor(termArea(model));
        const html = withFakeKatex(() => solutionOf(model, 'explain'));
        for (const m of html.matchAll(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g)) {
          const tex = decode(m[1]);
          const found = texTerms(tex, list);
          for (const key of formulaKeys(tex)) {
            count++;
            if (!termForKey(key, found)) missing.add(`${model.mode}: ${key}`);
          }
        }
      }
      checks.push(check(count > 1000 && !missing.size, `${language}: ${count} Formelzeichen in allen Beispielen, bei Wasser im Zugriss und mit den Regeln vom 26.12.2026 haben eine Erklärung${missing.size ? ` – fehlt: ${[...missing].join(' | ')}` : ''}`));
    }
  } finally {
    setLanguage(before);
  }
  return { title: 'Erklärt: Formelzeichen aller Beispiele erklärt', checks };
}

// Anhebender Erddruck (Entscheide 28.12.2026), mit Auflast, Wasser, geneigter Sohle, Sohlkohäsion, Nocke und klaffender Fuge mit
// Setzung: Jedes Formelzeichen hat einen Begriff. In den Beispielen kommen diese Fälle nicht vor
function upliftTermChecks() {
  const checks = [];
  const before = lang();
  const terms = termsFor('wall');
  const cases = [['Auflast und Wasser', { gws: 2, delta: '1/3' }, {}], ['geneigte Sohle', { gws: null, delta: '0' }, { soleAngle: 6 }], ['Nocke', { gws: 2, delta: '0' }, { keyX: 40, keyB: 60, keyT: 50 }],
    ['alles zusammen', { gws: 2, delta: '0' }, { keyX: 40, keyB: 60, keyT: 50, soleAngle: 6 }], ['klaffende Fuge, Setzung', { gws: 2, delta: '2/3', alpha: 0 }, { pressureOn: 'heel', bL: 30, bW: 60, bR: 120, influenceDepth: 3, Js: 0.8 }]];
  try {
    for (const language of ['de', 'en']) {
      setLanguage(language, { store: false });
      const missing = new Set();
      const seen = new Set();
      for (const [name, patch, wallPatch] of cases) {
        const model = exampleModel(EXAMPLES.find((e) => e.id === 'stuetzmauer'));
        Object.assign(model, { H: 4, q: 8, qCategory: 'Q1', alpha: 14, beta: 0, ...patch, layers: [{ ...model.layers[0], side: 'active', h: 9, gamma: 19, phi: 33, c: 4 }] });
        Object.assign(model.wall, { pressureOn: 'back', axis: 'toeL', hW: 400, hFL: 50, hFM: 50, hFR: 50, bL: 90, bW: 150, bWtop: 60, bR: 40, soleAngle: 0, slidingCohesion: true, ...wallPatch });
        const html = withFakeKatex(() => solutionOf(sanitizeModel(model), 'explain'));
        for (const m of html.matchAll(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g)) {
          const tex = decode(m[1]);
          const found = texTerms(tex, terms);
          for (const key of formulaKeys(tex)) {
            seen.add(key);
            if (!termForKey(key, found)) missing.add(`${name}: ${key}`);
          }
        }
      }
      const eav = [...seen].filter((key) => key.includes('av'));
      checks.push(check(eav.length >= 6 && !missing.size, `${language}: Formelzeichen mit anhebendem Erddruck erklärt (${seen.size}, davon mit „av“: ${eav.join(' ')})${missing.size ? ` – fehlt: ${[...missing].slice(0, 60).join(' | ')}` : ''}`));
    }
    // N′ und b′: KaTeX liefert für den Strich nur das Grundzeichen, die Erklärung muss trotzdem die richtige sein
    const symOf = (key, tex) => { const t = termForKey(key, texTerms(tex, terms)); return t ? String(t.sym) : 'keine'; };
    const primes = [['N', "N' = N_d - E_{\\text{av},d} = 42.10", /N′/], ['N', "R_d = N' \\cdot \\dfrac{\\tan \\varphi}{\\gamma_{\\varphi}}", /N′/], ['b', "W = \\dfrac{b'^2}{6}", /b′/], ['b', "e \\le \\dfrac{b'}{6}", /b′/], ['b', 'e \\le \\dfrac{b}{6}', /b<sub>L/], ['b', 'b = b_L + b_W + b_R', /b<sub>L/]];
    const off = primes.filter(([key, tex, sym]) => !sym.test(symOf(key, tex))).map(([key, tex]) => `${tex}: ${symOf(key, tex)}`);
    checks.push(check(!off.length, `N′, b′ und b bekommen je ihre eigene Erklärung${off.length ? ` – ${off.join(' | ')}` : ''}`));
  } finally {
    setLanguage(before, { store: false });
  }
  return { title: 'Erklärt: Begriffe zum anhebenden Erddruck (Entscheide 28.12.2026)', checks };
}

// Erdwiderstand nur bis H_k = 0 (Entscheid 26.12.2026): Kein Beispiel zeigt E_ph,k und f_ph, darum ein eigener Fall mit wenig Erde
// hinter der Mauer
function limitedPassiveChecks() {
  const checks = [];
  const before = lang();
  const terms = termsFor('wall');
  const sym = (key) => (termForKey(key, terms) || {}).sym;
  checks.push(check(sym('f_ph') === 'f<sub>ph</sub>' && sym('E_ph,k') === sym('E_ph') && Boolean(sym('E_ph')), 'f_ph hat einen eigenen Begriff, E_ph,k gehört zu E_ph'));
  const share = termForKey('f_ph', terms);
  checks.push(check(/Kippen und im Sohldruck/.test(share.text.de) && /overturning and base pressure/.test(share.text.en), 'f_ph gilt beim Kippen und im Sohldruck'));
  checks.push(check(share.text.de.includes('E<sub>ph,d</sub>') && /mit Lastfaktoren/.test(share.text.de) && /with load factors/.test(share.text.en), 'f_ph: E_ph,d bei kippendem Erdwiderstand erklärt'));
  try {
    for (const language of ['de', 'en']) {
      setLanguage(language, { store: false });
      const model = exampleModel(EXAMPLES.find((e) => e.id === 'stuetzmauer'));
      const layer = (side, h, phi) => ({ ...model.layers[0], side, h, gamma: 19, phi, c: 0 });
      Object.assign(model, { H: 1.5, q: 5, qCategory: 'Q1', gws: null, layers: [layer('active', 5, 30), layer('passive', 3, 34)] });
      Object.assign(model.wall, { hW: 200, bW: 40, bWtop: 40, bL: 40, bR: 120, hFL: 50, hFM: 50, hFR: 50, soleAngle: 6 });
      const html = withFakeKatex(() => solutionOf(sanitizeModel(model), 'explain'));
      // Schritt „Kippen“ mit begrenztem Erdwiderstand: höchstens 0.7 (darunter steht f_ph), und H_d gehört nicht zu seinen Begriffen
      const from = html.lastIndexOf(language === 'de' ? '>Kippen<' : '>Overturning<');
      const tip = html.slice(from, html.indexOf(language === 'de' ? '>Gleiten<' : '>Sliding<', from));
      checks.push(check(from > 0 && tip.includes(language === 'de' ? 'Fest: höchstens 0.7 auf dem Erdwiderstand.' : 'Fixed: at most 0.7 on the passive resistance.'), `${language}: Kippen nennt 0.7 als Höchstwert`));
      checks.push(check(tip.includes('H<sub>dst</sub>') && !tip.includes('H<sub>d</sub>'), `${language}: Begriffe im Kippen mit H_dst, ohne H_d`));
      const missing = new Set();
      const seen = new Set();
      for (const m of html.matchAll(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g)) {
        const tex = decode(m[1]);
        const found = texTerms(tex, terms);
        for (const key of formulaKeys(tex)) {
          seen.add(key);
          if (!termForKey(key, found)) missing.add(key);
        }
      }
      checks.push(check(seen.has('f_ph') && seen.has('E_ph,k') && !missing.size, `${language}: Formelzeichen mit begrenztem Erdwiderstand erklärt (${seen.size})${missing.size ? ` – fehlt: ${[...missing].join(' | ')}` : ''}`));
    }
  } finally {
    setLanguage(before);
  }
  return { title: 'Erklärt: Erdwiderstand nur bis H_k = 0', checks };
}

function tipChecks() {
  const checks = [];
  const before = lang();
  setLanguage('de');
  try {
    // Im Browser mit echtem KaTeX: Erddruck und Spundwand (α ist dort ein Beiwert), sonst nur die Zuordnung
    const samples = {
      earth: { tex: String.raw`e_{\text{ah1,oben}} = K_{\text{ah1}} \cdot \sigma_{\text{v,oben}} = 0.403 \cdot 10.00`, html: 'mit K<sub>ah</sub> und γ<sub>w</sub>', expect: ['e ah1,oben', 'K ah1', 'σ v,oben', 'K ah', 'γ w'] },
      sheet: { tex: String.raw`L_{\text{erf}} = \gamma_G \cdot \alpha \cdot H'`, html: 'mit M<sub>max</sub>', expect: ['L erf', 'γ G', 'α', 'H', 'M max'] },
    };
    for (const area of AREAS) {
      for (const item of termTipChecks({ terms: termsFor(area), sample: samples[area] || null })) checks.push({ ...item, text: `${area}: ${item.text}` });
    }
  } finally {
    setLanguage(before);
  }
  return { title: 'Erklärt: Begriffe und Erklärung beim Überfahren', checks };
}

// Prüfrunde 19.12.2026: Begriffe passen zur Rechnung daneben, und jede Grösse hat in Lösungsweg und Meldungen ein Wort
const OLD_WORDS = {
  de: /Sohlpressung|Partialfaktor|Teilsicherheitsfaktor|Teilsicherheiten|Sohlenneigung|[Ww]irksame Fläche|Fundamenthöhe Mitte|[Pp]assiver Erddruck|Formbeiwert|Tiefenbeiwert|Korrekturbeiwert|Bemessungssituation/,
  en: /(?<![Uu]ltimate )[Bb]earing pressure|[Cc]ontact pressure|[Ss]ettlement factor|[Pp]artial safety|[Pp]ermissible stress|[Rr]estoring|[Aa]xis of overturning|[Pp]arallelogram of forces|[Dd]epth of influence|[Ee]xcavation relief|earth resistance|p_\{\\text\{base|design situation/,
};
function wordingChecks() {
  const checks = [];
  const before = lang();
  const textOf = (area, sym, lng) => { const term = termsFor(area).find((x) => x.sym === sym); return term ? term.text[lng] : ''; };
  for (const [area, sym, de, en, what] of [
    ['wall', 'F<sub>G</sub>', /R<sub>d<\/sub> \/ H<sub>d<\/sub>/, /R<sub>d<\/sub> \/ H<sub>d<\/sub>/, 'Gleiten: F_G = R_d / H_d bei waagrechter Sohle'],
    ['wall', 'M<sub>V</sub>, M<sub>H</sub>', /linke Fundamentkante/, /left edge of the footing/, 'Sohldruck: Momente um die linke Fundamentkante'],
    ['slope', 'z<sub>1</sub>, b<sub>1</sub>', /Höhe über dem Fuss/, /height above the toe/, 'Berme: z_1 über dem Fuss'],
  ]) checks.push(check(de.test(textOf(area, sym, 'de')) && en.test(textOf(area, sym, 'en')), what));
  const fMin = termsFor('slope').find((x) => /^F<sub>min/.test(x.sym));
  checks.push(check(fMin && !/aller Verfahren/.test(fMin.text.de) && /Überschlag/.test(fMin.text.de) && /estimate/.test(fMin.text.en), 'Böschung: F_min ohne Überschlag und ebene Gleitfuge'));
  const found = [];
  try {
    for (const lng of ['de', 'en']) {
      setLanguage(lng, { store: false });
      for (const ex of EXAMPLES) {
        const hit = withFakeKatex(() => solutionOf(exampleModel(ex), 'explain')).replace(/<[^>]+>/g, ' ').match(OLD_WORDS[lng]);
        if (hit) found.push(`${ex.id} [${lng}]: ${hit[0]}`);
      }
    }
    setLanguage('de', { store: false });
    const swapped = exampleModel(EXAMPLES.find((x) => x.id === 'fundament-einzel-ausmitte'));
    swapped.footing.l = 1.5;
    checks.push(check(/δ_R|δ<sub>R/.test(withFakeKatex(() => solutionOf(swapped, 'explain'))) && plain(withFakeKatex(() => solutionOf(swapped, 'explain'))).includes('(in Richtung l)'), 'Fundament mit l < b: Lastneigung in Richtung l, wie die Meldung'));
  } finally {
    setLanguage(before, { store: false });
  }
  checks.push(check(!found.length, `ein Wort je Grösse in allen Lösungswegen${found.length ? ` – ${found.slice(0, 4).join('; ')}` : ''}`));
  return { title: 'Begriffe passen zur Rechnung, ein Wort je Grösse', checks };
}

// Kurze Einträge: eine Sache je Eintrag, deutsch höchstens 25 Wörter (Rechenzeichen zählen nicht)
function lengthChecks() {
  const words = (html) => html.replace(/<[^>]+>/g, '').replace(/[·=/+−–≤≥]/g, ' ').trim().split(/\s+/).length;
  const long = GRUND_TERMS.filter((term) => words(term.text.de) > 25).map((term) => `${term.sym.replace(/<[^>]+>/g, '')} (${words(term.text.de)})`);
  const slope = termsFor('slope');
  const radius = termForKey('R', slope);
  const wedge = termForKey('R_Keil', slope);
  return {
    title: 'Erklärt: Einträge der Begriffe kurz und je Zeichen eine Grösse',
    checks: [
      check(long.length === 0, `jeder Eintrag höchstens 25 Wörter${long.length ? ` – zu lang: ${long.join(', ')}` : ''}`),
      check(radius && wedge && radius !== wedge && /Radius/.test(radius.text.de) && /Widerstand/.test(wedge.text.de) && !/Widerstand/.test(radius.text.de),
        'Böschung: R ist nur der Radius des Gleitkreises, der Widerstand der ebenen Fuge heisst R_Keil'),
      check(termForKey('R_wedge', slope) === wedge && termForKey('R_2', slope) !== wedge, 'Böschung: R_wedge (englisch) gehört zu R_Keil, R_2 zu den Abschnitten'),
      check(termForKey('γ_Q', termsFor('wall')) !== termForKey('γ_E', termsFor('wall')), 'Stützmauer: γ_Q (fest) und γ_E (Eingabe) sind getrennt erklärt'),
    ],
  };
}

// Was in „Prüfung“ zu sehen ist: ohne die Erklärsätze (.sol-note blendet die Stufe aus) und ohne „Warum?“
const examText = (id) => decode(withFakeKatex(() => solutionOf(exampleModel(EXAMPLES.find((ex) => ex.id === id)), 'exam'))
  .replace(/<p class="sol-note"[^>]*>[\s\S]*?<\/p>/g, '').replace(/<details[\s\S]*?<\/details>/g, '').replace(/<[^>]+>/g, '\n')).replace(/\\mathord\{([^{}]*)\}/g, '$1');

// Jede Zahl hat auch in „Prüfung“ eine Herkunft: Zwischenwerte gerechnet, Ablesungen als „gegeben“ (Prüfrunde 2, 24.12.2026)
function originChecks() {
  const checks = [];
  const before = lang();
  try {
    setLanguage('de', { store: false });
    const berm = examText('boeschung-berme');
    checks.push(check(/R_\{\\text\{Keil\}\} = \\sum R_i/.test(berm) && /\\dfrac\{R_\{\\text\{Keil\}\}\}\{T\}/.test(berm) && !/(?:^|[^A-Za-z\\])R = \\sum|\\dfrac\{R\}\{T\}/m.test(berm),
      'Böschung mit Berme: Widerstand der ebenen Fuge heisst R_Keil, nicht R'));
    const load = berm.match(/zwischen x = (\d+\.\d+) und (\d+\.\d+) m, also auf b\s*_?P\s*= (\d+\.\d+) m/);
    checks.push(check(load && Math.abs(Number(load[2]) - Number(load[1]) - Number(load[3])) < 0.011 && berm.includes(`\\cdot ${load[3]}`),
      'Böschung mit Berme: Breite der Auflast auf dem Keil aus den beiden Rändern, mit derselben Zahl gerechnet'));
    checks.push(check(/kleinsten Sicherheit, durch Probieren gefunden[\s\S]{0,120}M\\,\(x\\;\{\\mid\}\\;y\)/.test(berm), 'Böschung: Der massgebende Kreis sagt, woher er kommt'));
    const nook = examText('stuetzmauer-sohle-nocke');
    const drive = nook.match(/H_\{d,\\text\{dst\}\} = \\gamma_E \\cdot H_\{\\text\{E\}\} \+ \\gamma_Q \\cdot E_\{\\text\{aq\}\} = ([\d.]+) \\cdot ([\d.]+) \+ ([\d.]+) \\cdot ([\d.]+) (?:=|\\approx) ([\d.]+)/);
    checks.push(check(drive && Math.abs(drive[1] * drive[2] + drive[3] * drive[4] - drive[5]) < 0.02 && nook.includes(`H_{d,\\text{dst}} - 0.7 \\cdot E_{\\text{ph,Sp}} = ${drive[5]} -`),
      'Schubnocke, tiefere Fuge: H_d,dst ist vorgerechnet und geht so in H_d ein'));
    const noQ = nook.match(/H_k = H_\{\\text\{dst\}\} - E_\{\\text\{aq\}\} - H_\{\\text\{stb\}\} = ([\d.]+) - ([\d.]+) - ([\d.]+) (?:=|\\approx) (-?[\d.]+)/);
    checks.push(check(noQ && Math.abs(noQ[1] - noQ[2] - noQ[3] - noQ[4]) < 0.011, 'Sohldruck ohne Auflast, geneigte Sohle: H ist vorgerechnet'));
    checks.push(check(/Massgebend ist der Fall (?:mit|ohne) q/.test(nook), 'Sohldruck: Der massgebende Fall steht auch in „Prüfung“'));
    const base = examText('fundament-einzel-ausmitte');
    const byId = (id) => EXAMPLES.find((ex) => ex.id === id);
    // m (Lastneigung) steht nur bei den Neigungsfaktoren in der Box, nicht beim Index von M_E,m
    const withM = sectionsOf(withFakeKatex(() => solutionOf(exampleModel(byId('fundament-setzung-schichten')), 'explain'))).map((part) => [dtsOf(part).includes('m'), /M_\{E,m\}|M_\{E,\\text\{m\}\}/.test(decode(part))]);
    const tilted = sectionsOf(withFakeKatex(() => solutionOf(sanitizeModel({ ...clone(exampleModel(byId('fundament-streifen-kies'))), footing: { ...clone(exampleModel(byId('fundament-streifen-kies')).footing), deltaR: 10 } }), 'explain'))).filter((part) => dtsOf(part).includes('m'));
    checks.push(check(withM.some(([, index]) => index) && withM.every(([box, index]) => !(box && index)) && tilted.length === 1, `Fundament: Begriff m nur bei der Lastneigung (${tilted.length} Schritt), nicht beim Index von M_E,m`));
    // p (Druck auf die Wand) ebenso: nicht beim p in δ_p*
    const active = sectionsOf(withFakeKatex(() => solutionOf(exampleModel(byId('spundwand-mehrfach')), 'explain'))).filter((part) => /\\delta_\{p\}/.test(decode(part)));
    checks.push(check(active.length && active.every((part) => !dtsOf(part).includes('p')), 'Verankerte Wand: Begriff p nicht beim Index von δ_p*'));
    checks.push(check(/Teile über der Sohle: Schicht 1/.test(base) && /\\gamma' = \\gamma - \\gamma_w = 19\.5 - 10 = 9\.5/.test(base), 'Fundament: Teile der Überlagerung und γ′ stehen auch in „Prüfung“'));
    const one = decode(withFakeKatex(() => solutionOf(exampleModel(EXAMPLES.find((ex) => ex.id === 'passiv')), 'explain')));
    checks.push(check(/Es gibt nur eine Schicht: Ihre Kraft und ihre Tiefe gelten auch für die Gesamtkraft/.test(one), 'Eine Schicht: Der Gesamtkraft-Schritt sagt, dass nichts zusammenzuzählen ist'));
  } catch (error) {
    checks.push(check(false, `Lösungsweg lesbar (${error.message})`));
  } finally {
    setLanguage(before);
  }
  return { title: 'Lösungsweg: Herkunft der Zahlen auch in „Prüfung“', checks };
}

export function testGroups() {
  return [tipChecks(), listChecks(), boxChecks(), solutionChecks(), coverageChecks(), limitedPassiveChecks(), upliftTermChecks(), wordingChecks(), lengthChecks(), originChecks()];
}
