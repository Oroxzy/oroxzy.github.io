// Tests der Begriffe im Lösungsweg (js/terms.js): Box „Begriffe“ je Schritt und Erklärung beim Überfahren und Antippen
// der Formelzeichen (shared/term-tips.js), beides nur in der Stufe „Erklärt“ (F3, Prüfrunde 22.12.2026; wie Grundbauer).
// Ohne Browser gibt es kein KaTeX und damit keine Annotationen, aus denen die Box die Zeichen liest: Die Lösungswege
// laufen hier mit einem Ersatz, der nur die Annotation schreibt (withFakeKatex). Im Browser (tests.html) prüft
// termTipChecks zusätzlich das Markieren im DOM mit echtem KaTeX (window.katexForTests).
import { SCHALER_TERMS, termsFor, liftTex, withTerms } from './terms.js';
import { termTipChecks, appTermsBoxCheck } from '../shared/tests-term-tips.js';
import { termForKey } from '../shared/term-tips.js';
import { texTerms } from '../shared/design-terms.js';
import { EXAMPLES, exampleModel } from './examples.js';
import { normalizeModel } from './model.js';
import { computeAll } from './results.js';
import { pressureSolution, buoyancySolution } from './solution.js';
import { trenchSolution } from './trench-solution.js';
import { setLanguage, lang } from './i18n.js';

const AREAS = ['pressure', 'buoyancy', 'trench'];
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

// Lösungsweg wie in app.js: „Erklärt“ mit der Box „Begriffe“ (withTerms), die anderen Stufen ohne
function solutionOf(model, explain) {
  const m = normalizeModel(model);
  const all = computeAll(m);
  const raw = all.trench ? trenchSolution(m, all.trench, { explain }) : all.buoy ? buoyancySolution(m, all.buoy, { explain }) : pressureSolution(m, all.fw, { explain });
  return explain ? withTerms(raw, termsFor(m.mode)) : raw;
}

const sectionsOf = (html) => [...String(html).matchAll(/<section class="sol-step"[\s\S]*?<\/section>/g)].map((m) => m[0]);
const boxesOf = (html) => [...String(html).matchAll(/<div class="d-terms">[\s\S]*?<\/dl><\/div>/g)].map((m) => m[0]);
const dtsOf = (html) => [...String(html).matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1]);

// Formelzeichen einer Formel als Schlüssel wie in der gerenderten Formel (K_{\text{ah}} → K_ah, \gamma_F → γ_F);
// Zeichen in einem Index (R_{\max,A}) zählen nicht für sich. Wie Grundbauer tests-terms.js formulaKeys.
const GREEK = { varphi: 'φ', phi: 'φ', gamma: 'γ', alpha: 'α', beta: 'β', delta: 'δ', theta: 'θ', sigma: 'σ', eta: 'η', psi: 'ψ', lambda: 'λ', chi: 'χ', tau: 'τ', rho: 'ρ', mu: 'μ', Delta: 'Δ', Pi: 'Π', infty: '∞', min: 'min', max: 'max' };
const subText = (s) => s.replace(/\\text\{([^}]*)\}/g, '$1').replace(/\\,/g, '').replace(/\\([A-Za-z]+)/g, (all, name) => GREEK[name] ?? '').replace(/[{} ]/g, '').replace(/-/g, '−');
function formulaKeys(tex) {
  const keys = [];
  // λ̄_K (\bar\lambda_K) ist ein eigenes Zeichen, kein λ_K
  const source = tex.replace(/\\bar\s*\{?\\lambda\}?/g, '\\barlambda').replace(/\\mathord\{/g, '{').replace(/\\text\{\([^)]*\)\}/g, '');
  for (const m of source.matchAll(/(?<!_|_\{|,)(\\[a-zA-Z]+|(?<![A-Za-z\\])[A-Za-z])(?:'|\^\{?\*\}?)?_(\{(?:[^{}]|\{[^{}]*\})*\}|\\?[A-Za-z0-9]+)/g)) {
    const base = m[1].startsWith('\\') ? GREEK[m[1].slice(1)] : m[1];
    if (base && base !== 'min' && base !== 'max') keys.push(`${base}_${subText(m[2])}`);
  }
  for (const m of source.matchAll(/(?<!_|_\{|,)\\(varphi|gamma|alpha|beta|delta|theta|sigma|eta|psi|lambda|chi|tau|rho)(?![a-zA-Z_])/g)) keys.push(GREEK[m[1]]);
  return keys;
}

function listChecks() {
  const checks = [];
  // ΣH kommt als dasselbe Objekt aus der gemeinsamen Liste (Text dort schon in der Sprache der App)
  const textOk = (term) => (typeof term.text === 'string' ? term.text.length > 10 : term.text && term.text.de && term.text.en && term.text.de !== term.text.en);
  const bad = SCHALER_TERMS.filter((term) => !(term.re instanceof RegExp) || !term.sym || !textOk(term)
    || (term.areas && !term.areas.every((a) => AREAS.includes(a))));
  checks.push(check(SCHALER_TERMS.length > 150 && !bad.length, `${SCHALER_TERMS.length} Begriffe mit Regel, Zeichen, Text de/en und gültigen Bereichen${bad.length ? ` – falsch: ${bad.map((t) => t.sym).join(' | ')}` : ''}`));
  const germanEn = SCHALER_TERMS.filter((term) => typeof term.text !== 'string' && /[äöüÄÖÜß]|\b(der|die|das|und|ist|nicht|mit|Gurt|Anker|Schalung)\b/.test(plain(term.text.en)));
  checks.push(check(!germanEn.length, `englische Texte ohne deutsche Wörter${germanEn.length ? ` – ${germanEn.map((t) => t.sym).join(' | ')}` : ''}`));
  checks.push(check(AREAS.every((area) => termsFor(area) === termsFor(area) && termsFor(area).length > 10), 'je Bereich eine Liste, einmal gebildet'));
  // Mehrdeutige Zeichen: je Bereich die passende Erklärung
  const sigma = (area) => termForKey('σ', termsFor(area));
  checks.push(check(sigma('pressure') && /Frischbeton|Druck/.test(sigma('pressure').text.de) && termForKey('K_1', termsFor('pressure')) !== termForKey('K', termsFor('pressure')),
    'σ beim Schalungsdruck: Druck; K₁ ist nicht K'));
  checks.push(check(termForKey('K_ah', termsFor('trench')) && !termForKey('K_ah', termsFor('buoyancy')) && termForKey('F_A', termsFor('buoyancy')),
    'K_ah nur im Grabenverbau, F_A beim Auftrieb'));
  return { title: 'Erklärt: Liste der Begriffe (js/terms.js)', checks };
}

function boxChecks() {
  const checks = [];
  const before = lang();
  setLanguage('de', { store: false });
  try {
    const cases = [
      ['pressure', String.raw`\sigma_{hk} = 25 + C \cdot v \cdot K_1 = 25 + 30 \cdot 1.00 \cdot 1.00 = 55.00`, null],
      ['trench', String.raw`e_{ah} = (0.65 \cdot \gamma \cdot h + 1.3 \cdot p) \cdot K_{ah}`, null],
      ['buoyancy', String.raw`F_A = \gamma_w \cdot V`, null],
    ];
    for (const [area, tex] of cases) {
      const list = termsFor(area);
      const found = texTerms(liftTex(tex), list).map((t) => t.sym);
      const result = appTermsBoxCheck(list, liftTex(tex), found);
      checks.push({ ok: result.ok && found.length >= 2, text: `${area}: ${result.text}` });
    }
  } finally {
    setLanguage(before, { store: false });
  }
  return { title: 'Erklärt: Box „Begriffe“ je Bereich', checks };
}

// je Bereich Beispiele; der Graben mit Holz- und Kanalstrebe dazu
const SAMPLES = ['wall-din', 'single-brace', 'single-panel', 'wall-es', 'buoy-pipes', 'trench-sheets', 'trench-soldier', 'trench-pit', 'trench-box'];

function solutionChecks() {
  const checks = [];
  const before = lang();
  try {
    for (const language of ['de', 'en']) {
      setLanguage(language, { store: false });
      for (const id of SAMPLES) {
        const example = EXAMPLES.find((e) => e.id === id);
        if (!example) {
          checks.push(check(false, `Beispiel ${id} fehlt`));
          continue;
        }
        const model = exampleModel(example, language === 'en');
        const html = withFakeKatex(() => ({ plain: solutionOf(model, false), explain: solutionOf(model, true) }));
        const tag = `${id} · ${language}`;
        checks.push(check(!html.plain.includes('d-terms'), `${tag}: „Übersicht“ und „Prüfung“ ohne Box „Begriffe“`));
        const boxes = boxesOf(html.explain);
        const dts = dtsOf(html.explain);
        checks.push(check(boxes.length >= 2 && dts.length === new Set(dts).size, `${tag}: „Erklärt“ mit ${boxes.length} Boxen „Begriffe“, jeder Begriff nur einmal (${dts.length})`));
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
    setLanguage(before, { store: false });
  }
  return { title: 'Erklärt: Box „Begriffe“ in den Lösungswegen, nur in „Erklärt“', checks };
}

// Jedes Formelzeichen in den Lösungswegen aller Beispiele hat eine Erklärung. Bewusst ohne Erklärung (terms.js,
// Kopfkommentar): ΣM samt Drehpunkt M_A (der gemeinsame Text passt nicht zu Schalers Schreibweise)
const WITHOUT = new Set(['M_A']);
function coverageChecks() {
  const checks = [];
  const before = lang();
  try {
    for (const language of ['de', 'en']) {
      setLanguage(language, { store: false });
      const missing = new Set();
      let count = 0;
      for (const example of EXAMPLES) {
        const model = normalizeModel(exampleModel(example, language === 'en'));
        const list = termsFor(model.mode);
        const html = withFakeKatex(() => solutionOf(model, true));
        for (const m of html.matchAll(/<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g)) {
          const tex = decode(m[1]);
          const found = texTerms(liftTex(tex), list);
          for (const key of formulaKeys(tex)) {
            count++;
            if (!WITHOUT.has(key) && !termForKey(key, found)) missing.add(`${model.mode}: ${key}`);
          }
        }
      }
      checks.push(check(count > 500 && !missing.size, `${language}: ${count} Formelzeichen in allen Beispielen haben eine Erklärung${missing.size ? ` – fehlt: ${[...missing].slice(0, 30).join(', ')}` : ''}`));
    }
  } finally {
    setLanguage(before, { store: false });
  }
  return { title: 'Erklärt: Formelzeichen aller Beispiele erklärt', checks };
}

function tipChecks() {
  const checks = [];
  const before = lang();
  setLanguage('de', { store: false });
  try {
    // Im Browser mit echtem KaTeX: Schalungsdruck und Graben, sonst nur die Zuordnung
    const samples = {
      pressure: { tex: String.raw`\sigma_{hk} = 25 + C \cdot v \cdot K_1`, html: 'mit γ<sub>F</sub>', expect: ['σ hk', 'v', 'K 1', 'γ F'] },
      trench: { tex: String.raw`e_{ah} = (0.65 \cdot \gamma \cdot h + 1.3 \cdot p) \cdot K_{ah}`, html: 'mit γ<sub>F</sub>', expect: ['e ah', 'γ', 'K ah', 'γ F'] },
    };
    // Gewollt doppelt: „M“ beim Schalungsdruck ist im Riegel-Schritt M̂ (\hat M, KaTeX zeigt das Zeichen ohne Dach als
    // Schlüssel), am Stützbock das Kippmoment M. In einer Formel findet texTerms nur einen der beiden – beim Überfahren
    // gibt es also keine Verwechslung; die Gesamtliste meldet den Schlüssel trotzdem doppelt.
    const sameKeyOk = (area, item) => area === 'pressure' && item.text === 'jedes Zeichen führt zu seinem Begriff: M → M̂, V̂, ŵ';
    for (const area of AREAS) {
      for (const item of termTipChecks({ terms: termsFor(area), sample: samples[area] || null })) {
        checks.push(sameKeyOk(area, item) ? { ok: true, text: `${area}: jedes Zeichen führt zu seinem Begriff (ausser M, gewollt: M̂ im Riegel, M am Stützbock)` } : { ...item, text: `${area}: ${item.text}` });
      }
    }
    const list = termsFor('pressure');
    const hatM = texTerms(String.raw`M_A = \hat M_A \cdot q = 0.125 \cdot 30`, list).map((t) => t.sym);
    const tipM = texTerms(String.raw`M = \Sigma R_i \cdot h_i = 120.00`, list).map((t) => t.sym);
    checks.push(check(hatM.includes('M̂, V̂, ŵ') && !hatM.includes('M') && tipM.includes('M') && !tipM.includes('M̂, V̂, ŵ'), `M je Formel eindeutig: Riegel ${hatM.join(', ')} · Stützbock ${tipM.join(', ')}`));
  } finally {
    setLanguage(before, { store: false });
  }
  return { title: 'Erklärt: Begriffe und Erklärung beim Überfahren', checks };
}

export function termsGroups() {
  return [listChecks(), boxChecks(), solutionChecks(), coverageChecks(), tipChecks()];
}
