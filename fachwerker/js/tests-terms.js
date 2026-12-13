// Tests: Stufe „Erklärt“ – Begriffe (terms.js mit shared/design-terms.js), Erklärung beim Überfahren
// (shared/term-tips.js, gemeinsame Tests shared/tests-term-tips.js) und Erklärsätze (explain.js). Dazu: Die Stufen
// „Übersicht“ und „Prüfung“ (explain: false) bekommen nichts davon.
// Mit KaTeX (Node: vendor/katex über require, Browser: window.katexForTests aus tests.html) rechnet der Lösungsweg hier
// einmal mit echten Formeln, damit die Box „Begriffe“ entsteht; danach wird window.katex wieder entfernt, die übrigen
// Tests lesen die Formeln weiter als <code>…</code>.
import { EXAMPLES } from './examples.js';
import { solveTruss } from './truss-core.js';
import { planSolution } from './truss-plan.js';
import { ritterCut } from './ritter.js';
import { renderSolution, renderRitter } from './solution.js';
import { setLanguage, lang } from './i18n.js';
import { FACHWERK_TERMS } from './terms.js';
import { TERMS } from '../shared/design-terms.js';
import { termTipChecks, appTermsBoxCheck, freeTopChecks } from '../shared/tests-term-tips.js';

// Eine typische Formel der App: Knotengleichung ΣV mit Lagerkraft, Last, Stabkräften (eine mit Strich) und Winkel
const SAMPLE = {
  tex: String.raw`\Sigma V\;{=}\;0:\quad A_{z} - F_{1} + {D'_{1}\cdot \sin\alpha} + U_{2} = 0`,
  html: 'Unbekannte Stabkräfte setzt man als Zug an; D<sub>1</sub> hängt an Lager A, A<sub>z</sub> zeigt nach oben.',
  expect: ['ΣV', 'A z', 'F 1', 'D 1′', 'α', 'U 2'],
};

// Zusätze der Stufe „Erklärt“ entfernen: „Warum?“-Boxen, Box „Begriffe“, Erklärsätze
const strip = (html) => String(html)
  .replace(/<details class="why">[\s\S]*?<\/details>/g, '')
  .replace(/<div class="d-terms">[\s\S]*?<\/dl><\/div>/g, '')
  .replace(/<p class="sol-note fw-sol-explain">[\s\S]*?<\/p>/g, '');

async function katexLib() {
  if (typeof window !== 'undefined') return window.katexForTests || window.katex || null;
  try {
    const { createRequire } = await import('node:module');
    return createRequire(import.meta.url)('../vendor/katex/katex.min.js');
  } catch {
    return null;
  }
}

// Lösungsweg mit KaTeX rechnen (window.katex nur für diesen Aufruf)
async function withKatex(fn) {
  const katex = await katexLib();
  if (!katex) return null;
  const hadWindow = typeof window !== 'undefined';
  const win = hadWindow ? window : (globalThis.window = {});
  const before = win.katex;
  win.katex = katex;
  try {
    return fn();
  } finally {
    if (before === undefined) delete win.katex;
    else win.katex = before;
    if (!hadWindow) delete globalThis.window;
  }
}

const sections = (html) => String(html).split('<section').slice(1);
const dts = (section) => {
  const box = section.match(/<div class="d-terms">[\s\S]*?<\/dl><\/div>/);
  return box ? [...box[0].matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1]) : [];
};

export async function testGroups() {
  const groups = [];
  const before = lang();

  // ---------- Begriffe und Erklärung beim Überfahren
  {
    const checks = termTipChecks({ terms: FACHWERK_TERMS, sample: SAMPLE });
    const T = String.raw;
    checks.push(appTermsBoxCheck(FACHWERK_TERMS, 's + r = 2\\cdot k', ['s', 'r', 'k']));
    checks.push(appTermsBoxCheck(FACHWERK_TERMS, 's = 2\\cdot k - 3', ['s', 'k']));
    checks.push(appTermsBoxCheck(FACHWERK_TERMS, 'r = 2 + 2 = 4 > 3', ['r']));
    checks.push(appTermsBoxCheck(FACHWERK_TERMS, T`\Sigma M_{(A)} = 0{:}\quad \htmlData{rot=cw}{{\circlearrowright}}\, B_{z} \cdot 8.00\,\text{m} - 10.00\,\text{kN} \cdot 4.00\,\text{m} = 0`, ['ΣM = 0', 'A<sub>x</sub>, A<sub>z</sub>']));
    checks.push(appTermsBoxCheck(FACHWERK_TERMS, T`\Sigma V\;{=}\;0:\quad A_{z} - F_{1} + {\htmlData{barc=3}{D'_{1}}\cdot \sin\beta} + O_{2} = 0`, ['ΣV = 0', 'A<sub>x</sub>, A<sub>z</sub>', 'F<sub>1</sub>', 'D<sub>1</sub>', 'α, β, γ', 'O<sub>1</sub>']));
    checks.push(appTermsBoxCheck(FACHWERK_TERMS, T`F_{2,x} = 10.00\cdot\cos 30.00^{\circ} = 8.66\,\text{kN}\ \rightarrow`, ['F<sub>1</sub>']));
    checks.push(appTermsBoxCheck(FACHWERK_TERMS, T`\Sigma M_{(R)} = 0{:}\quad V_{1} \cdot 2.00\,\text{m} = 0`, ['ΣM = 0', 'R', 'V<sub>1</sub>']));
    checks.push(appTermsBoxCheck(FACHWERK_TERMS, T`\Sigma F_{\perp}\;{=}\;0:\quad {F_{2}}_{\perp} - {A}_{\perp} + S_{9}\cdot 0.7071 = 0`, ['F<sub>⊥</sub>', 'F<sub>1</sub>', 'S<sub>1</sub>']));
    checks.push(appTermsBoxCheck(FACHWERK_TERMS, T`\Delta_{1} = \begin{vmatrix} 1 & 0 \\ 0 & 1 \end{vmatrix} = 1`, ['Δ, Δ<sub>1</sub>, Δ<sub>2</sub>']));
    // ΣV ist kein Stab V, \text{Lager A} kein Formelzeichen, Einheiten zählen nicht
    checks.push(appTermsBoxCheck(FACHWERK_TERMS, T`\Sigma V = 0\quad \text{Lager A, V, s, k}`, ['ΣV = 0']));
    // Aus der gemeinsamen Liste nur ΣH, ΣV, ΣM (dieselben Objekte, gleiche Texte wie in den anderen Apps)
    const shared = FACHWERK_TERMS.filter((term) => TERMS.includes(term)).map((term) => term.sym);
    checks.push({ ok: shared.join(' | ') === 'ΣH = 0 | ΣV = 0 | ΣM = 0', text: `aus TERMS übernommen: ${shared.join(' | ')}` });
    const noText = FACHWERK_TERMS.filter((term) => !TERMS.includes(term) && !(term.text && term.text.de && term.text.en && term.text.de !== term.text.en));
    checks.push({ ok: !noText.length, text: `jeder eigene Begriff mit Text auf Deutsch und Englisch${noText.length ? ` – fehlt: ${noText.map((term) => term.sym).join(', ')}` : ` (${FACHWERK_TERMS.length - shared.length})`}` });
    // Zwei Erklärungen zugleich (Glied-Hinweis und Formelzeichen) liegen nie übereinander (gemeinsamer Test)
    checks.push(...freeTopChecks());
    groups.push({ title: 'Erklärt: Begriffe und Erklärung beim Überfahren', checks });
  }

  // ---------- Nur in „Erklärt“: Begriffe, Erklärsätze; „Übersicht“ und „Prüfung“ unverändert
  {
    const checks = [];
    const errors = [];
    let count = 0;
    let notes = 0;
    for (const language of ['de', 'en']) {
      setLanguage(language, { store: false });
      for (const e of EXAMPLES) {
        const r = solveTruss(e.model);
        let plan = null;
        try {
          plan = planSolution(e.model, r, {});
        } catch {
          plan = null;
        }
        for (const method of ['joints', 'cramer', 'ritter']) {
          const off = renderSolution(e.model, r, plan, { decimals: 2, method, explain: false });
          const on = renderSolution(e.model, r, plan, { decimals: 2, method, explain: true });
          count++;
          if (/fw-sol-explain|d-terms|class="why"/.test(off)) errors.push(`${e.id} ${method} ${language}: Zusatz ohne „Erklärt“`);
          if (strip(on) !== off) errors.push(`${e.id} ${method} ${language}: „Erklärt“ ändert mehr als die Zusätze`);
          // jeder Schritt in „Erklärt“ mit Erklärsatz (einem Satz ausserhalb der Box, der nicht in „Prüfung“ bleibt)
          for (const s of sections(on)) {
            if (/fw-sol-explain/.test(s)) notes++;
            if (!/<p class="sol-note(?! sol-given)[^"]*">|<ul class="sol-list sol-note">/.test(s)) errors.push(`${e.id} ${method} ${language}: Schritt ohne Erklärsatz – ${(s.match(/<h3>(.*?)<\/h3>/) || ['', '?'])[1].replace(/<[^>]+>/g, ' ').slice(0, 50)}`);
          }
        }
        if (r.ok && e.id === 'trapez') {
          const cut = ritterCut(e.model, r, [6, 8, 2]);
          const off = renderRitter(e.model, r, cut, { decimals: 2, explain: false });
          const on = renderRitter(e.model, r, cut, { decimals: 2, explain: true });
          if (strip(on) !== off || /fw-sol-explain/.test(off)) errors.push(`Ritterschnitt ${language}: „Erklärt“ ändert mehr als die Zusätze`);
          if (sections(on).some((s) => !/<p class="sol-note(?! sol-given)[^"]*">/.test(s))) errors.push(`Ritterschnitt ${language}: Schritt ohne Erklärsatz`);
        }
      }
    }
    checks.push({ ok: !errors.length && notes > 0, text: `${count} Lösungswege (DE, EN, drei Verfahren): ohne „Erklärt“ keine Box, kein Erklärsatz, sonst gleich; in „Erklärt“ jeder Schritt mit Erklärsatz (${notes} neue)${errors.length ? ` – ${errors.slice(0, 4).join(' | ')}` : ''}` });

    // Mit echten Formeln (KaTeX): Box „Begriffe“ nur in „Erklärt“, vor der „Warum?“-Box, jeder Begriff einmal
    setLanguage('de', { store: false });
    const trapez = EXAMPLES.find((e) => e.id === 'trapez');
    const r = solveTruss(trapez.model);
    const plan = planSolution(trapez.model, r, {});
    const rendered = await withKatex(() => ({
      on: renderSolution(trapez.model, r, plan, { decimals: 2, explain: true }),
      off: renderSolution(trapez.model, r, plan, { decimals: 2, explain: false }),
      cramer: renderSolution(trapez.model, r, plan, { decimals: 2, method: 'cramer', explain: true }),
      cut: renderRitter(trapez.model, r, ritterCut(trapez.model, r, [6, 8, 2]), { decimals: 2, explain: true }),
    }));
    if (!rendered) {
      checks.push({ ok: true, text: 'Box „Begriffe“ mit KaTeX: übersprungen (KaTeX nicht geladen)' });
    } else {
      const steps = sections(rendered.on).map(dts);
      const all = steps.flat();
      const twice = all.filter((sym, i) => all.indexOf(sym) !== i);
      const order = sections(rendered.on).every((s) => !s.includes('d-terms') || s.indexOf('d-terms') < s.indexOf('<details class="why"'));
      const want = ['s', 'k', 'ΣM = 0', 'A<sub>x</sub>, A<sub>z</sub>', 'F<sub>1</sub>', 'ΣH = 0', 'ΣV = 0', 'D<sub>1</sub>', 'U<sub>1</sub>', 'α, β, γ', 'O<sub>1</sub>'];
      const missing = want.filter((sym) => !all.includes(sym));
      checks.push({ ok: !twice.length && order && !missing.length && steps[0].join(' | ') === 's | k', text: `Trapez „Erklärt“ mit KaTeX: Box „Begriffe“ vor „Warum?“, jeder Begriff einmal (${all.length})${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}${twice.length ? ` – doppelt: ${twice.join(', ')}` : ''}` });
      checks.push({ ok: !rendered.off.includes('d-terms') && rendered.off === strip(rendered.on), text: 'Trapez mit KaTeX, ohne „Erklärt“: keine Box „Begriffe“, sonst gleich' });
      checks.push({ ok: sections(rendered.cramer).some((s) => dts(s).includes('Δ, Δ<sub>1</sub>, Δ<sub>2</sub>')), text: 'Verfahren Cramer: Δ in der Box „Begriffe“' });
      const cutTerms = sections(rendered.cut).flatMap(dts);
      checks.push({ ok: cutTerms.includes('ΣM = 0') && new Set(cutTerms).size === cutTerms.length, text: `Ritterschnitt „Erklärt“: eigene Box „Begriffe“ (${cutTerms.join(' | ')})` });
    }
    groups.push({ title: 'Erklärt: nur in der Stufe „Erklärt“', checks });
  }
  setLanguage(before, { store: false });
  return groups;
}
