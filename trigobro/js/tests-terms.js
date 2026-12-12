// Tests der Stufe „Erklärt“: Box „Begriffe“ und Erklärung beim Überfahren mit der Liste von TrigoBro (js/terms.js,
// shared/design-terms.js, shared/term-tips.js) und der Erklärsatz je Schritt (js/explain.js explainSentence). Ohne
// Browser lauffähig (node tools/run-web-tests.mjs); in tests.html prüft termTipChecks zusätzlich das Markieren im DOM
// mit KaTeX (window.katexForTests).
import { termTipChecks, appTermsBoxCheck } from '../shared/tests-term-tips.js';
import { TRIGO_TERMS } from './terms.js';
import { MainWindow, NullView } from './app.js';
import { renderOutput } from './solution.js';
import { EXAMPLES } from './examples.js';
import { setLanguage, currentLanguage, isUsingSystemLanguage } from './i18n.js';

const SAMPLE = {
  tex: String.raw`h_a=\dfrac{2F}{a}=\dfrac{2\cdot\text{6}}{\text{3}}=\text{4}`,
  html: 'Die Höhe h<sub>a</sub> steht senkrecht auf a; F ist die Fläche.',
  expect: ['h a', 'F', 'a'],
};

const H = 'h<sub>a</sub>, h<sub>b</sub>, h<sub>c</sub>';
const IN = 'd<sub>i</sub>, U<sub>i</sub>, F<sub>i</sub>';

function boxChecks() {
  return [
    appTermsBoxCheck(TRIGO_TERMS, String.raw`\alpha=\arccos\left(\dfrac{b^2+c^2-a^2}{2bc}\right)`, ['α, β, γ', 'arccos', 'a, b, c']),
    appTermsBoxCheck(TRIGO_TERMS, String.raw`h_a=\dfrac{2F}{a}`, [H, 'F', 'a, b, c']),
    appTermsBoxCheck(TRIGO_TERMS, String.raw`U_i=2\pi r`, [IN, 'π', 'r']),
    appTermsBoxCheck(TRIGO_TERMS, String.raw`R=\dfrac{a}{2\sin(\alpha)}`, ['R', 'a, b, c', 'sin', 'α, β, γ']),
    appTermsBoxCheck(TRIGO_TERMS, String.raw`\beta_2=180^{\circ}-\beta`, ['α, β, γ', 'β<sub>1</sub>, β<sub>2</sub>']),
    appTermsBoxCheck(TRIGO_TERMS, String.raw`\beta_{\text{Eingabe}}\rightarrow\beta`, ['α, β, γ', '°, gon, rad']),
    appTermsBoxCheck(TRIGO_TERMS, String.raw`a=\dfrac{S+\sqrt{S^2-4P}}{2},\quad S=U-c,\quad P=2F`, ['a, b, c', 'S', 'P', 'U', 'F']),
    // Buchstaben in TeX-Befehlen (\sqrt, \cdot, \right, \Rightarrow, \circ) und in \text{…} sind keine Formelzeichen
    appTermsBoxCheck(TRIGO_TERMS, String.raw`\sqrt{\dfrac{\text{12}}{\pi}}\cdot\left(\text{3}\right)`, ['π']),
    appTermsBoxCheck(TRIGO_TERMS, String.raw`\text{grösster Winkel}=90^{\circ} \mathrel{\Rightarrow \text{rechtwinklig}}`, []),
  ];
}

// Fenster eines Beispiels nach der Rechnung
function exampleWindow(example) {
  const win = new MainWindow(new NullView());
  win.applyModel(example.model);
  return win;
}

const sections = (html) => String(html).split(/(?=<section class="sol-step[ "])/).slice(1).map((part) => part.split('</section>')[0]);
const notes = (html) => [...String(html).matchAll(/<p class="sol-note">([\s\S]*?)<\/p>/g)].map((m) => m[1]);
const terms = (html) => [...String(html).matchAll(/<dt>([\s\S]*?)<\/dt>/g)].map((m) => m[1]);

// „Erklärt“: jeder Schritt hat einen Erklärsatz, die Begriffe stehen davor nur einmal je Lösungsweg (die andere
// Lösung ist ein eigener); „Übersicht“ und „Prüfung“ (gleiches HTML, die Stufe blendet nur per CSS aus) bleiben ohne
function solutionChecks() {
  const checks = [];
  const withoutNote = [];
  const doubled = [];
  const leaked = [];
  const order = [];
  let boxes = 0;
  let steps = 0;
  for (const example of EXAMPLES) {
    const win = exampleWindow(example);
    const explained = renderOutput(win.output, { ...win.outputCtx, explain: true }).solution;
    const plain = renderOutput(win.output, { ...win.outputCtx, explain: false }).solution;
    const eSections = sections(explained);
    const pSections = sections(plain);
    steps += eSections.length;
    eSections.forEach((section, i) => {
      if (!notes(section).length) withoutNote.push(`${example.id} #${i + 1}`);
      // Reihenfolge: Erklärsatz, Begriffe, „Warum?“ (gleiche Boxen stehen in einer Gruppe von Zusatzwerten nur einmal)
      const at = (needle) => section.indexOf(needle);
      if (at('class="d-terms"') >= 0 && !(at('class="sol-note"') < at('class="d-terms"') && (at('<details class="why"') < 0 || at('class="d-terms"') < at('<details class="why"')))) order.push(`${example.id} #${i + 1}`);
      // Übersicht: dieselben Hinweise aus dem Rechenkern, aber kein Erklärsatz, keine Begriffe, keine Box
      const own = notes(pSections[i] || '');
      const added = notes(section).filter((note) => !own.includes(note));
      if (!pSections[i] || added.length > 1 || !own.every((note) => notes(section).includes(note))) leaked.push(`${example.id} #${i + 1}`);
    });
    if (eSections.length !== pSections.length || /class="d-terms"|<details class="why"|Dieser Schritt berechnet/.test(plain)) leaked.push(example.id);
    const main = explained.split('data-section="other"')[0];
    const other = explained.split('data-section="other"').slice(1).join('');
    for (const part of [main, other]) {
      const list = terms(part);
      boxes += (part.match(/class="d-terms"/g) || []).length;
      const twice = list.filter((term, i) => list.indexOf(term) !== i);
      if (twice.length) doubled.push(`${example.id}: ${[...new Set(twice)].join(', ')}`);
    }
  }
  checks.push({ ok: steps > 100 && !withoutNote.length, text: `„Erklärt“: jeder Schritt hat einen Erklärsatz (${steps} Schritte in ${EXAMPLES.length} Beispielen)${withoutNote.length ? ` – fehlt: ${withoutNote.join(', ')}` : ''}` });
  checks.push({ ok: boxes > EXAMPLES.length && !doubled.length, text: `„Erklärt“: Box „Begriffe“ (${boxes}), jeder Begriff nur beim ersten Schritt eines Lösungswegs${doubled.length ? ` – doppelt: ${doubled.join(' | ')}` : ''}` });
  checks.push({ ok: !order.length, text: `„Erklärt“: Erklärsatz, dann „Begriffe“, dann „Warum?“${order.length ? ` – anders: ${order.join(', ')}` : ''}` });
  checks.push({ ok: !leaked.length, text: `nur in „Erklärt“: „Übersicht“ und „Prüfung“ ohne Erklärsatz, Begriffe und „Warum?“, Hinweise des Rechenkerns unverändert${leaked.length ? ` – anders: ${leaked.join(', ')}` : ''}` });

  // Satz zu einem typischen Schritt, Deutsch und Englisch (3/4/5: α aus drei Seiten, Höhe zu b ohne eigene „Warum?“-Box)
  const before = isUsingSystemLanguage() ? '' : currentLanguage();
  const sentences = {};
  try {
    for (const lang of ['de', 'en']) {
      setLanguage(lang);
      const win = exampleWindow(EXAMPLES.find((example) => example.id === 'sss-345'));
      const html = renderOutput(win.output, { ...win.outputCtx, explain: true }).solution;
      sentences[lang] = sections(html).map((section) => notes(section)[0] || '');
    }
  } finally {
    setLanguage(before);
  }
  checks.push({
    ok: sentences.de[0] === 'Dieser Schritt berechnet den Winkel α aus den drei Seiten mit dem Kosinussatz, umgestellt nach dem Winkel.'
      && sentences.en[0] === 'This step calculates angle α from the three sides with the law of cosines, solved for the angle.'
      && sentences.de[7].startsWith('Dieser Schritt berechnet die Höhe h<sub>b</sub> aus der Fläche F')
      && sentences.en[7].startsWith('This step calculates the height h<sub>b</sub> from the area F'),
    text: `Erklärsatz 3/4/5: „${sentences.de[0]}“ / „${sentences.en[0]}“; Höhe zu b: „${sentences.de[7]}“`,
  });
  return checks;
}

export function testGroups() {
  return [
    { title: 'Erklärt: Begriffe und Erklärung beim Überfahren', checks: [...termTipChecks({ terms: TRIGO_TERMS, sample: SAMPLE }), ...boxChecks()] },
    { title: 'Erklärt: Erklärsatz und Begriffe im Lösungsweg, nur in „Erklärt“', checks: solutionChecks() },
  ];
}
