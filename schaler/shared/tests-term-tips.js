// Tests zur Erklärung beim Überfahren und Antippen (shared/term-tips.js), gleich in allen Web-Apps.
// Ohne Browser nur die Zuordnung Zeichen → Begriff; im Browser (tests.html, mit KaTeX) auch das Markieren im DOM:
// nur in der Stufe „Erklärt“, mit Tastatur erreichbar und Beschreibung, nichts Fokussierbares in aria-hidden.
import { symbolKey, termKeys, keyMatches, termForKey, baseBeforeSub, refreshTermTips, initTermTips, freeTop } from './term-tips.js';
import { TERMS, texTerms, termsBox } from './design-terms.js';

// terms: Liste der App (sonst die gemeinsame); sample: TeX einer Formel mit erwarteten Zeichen (DOM-Test)
export function termTipChecks({ terms = TERMS, sample = null } = {}) {
  const checks = [];
  const keyOf = (term) => termKeys(term).map(String).join(' ');
  const find = (sym) => terms.find((term) => term.sym === sym);

  // Schlüssel aus dem angezeigten Zeichen und aus KaTeX
  checks.push({ ok: symbolKey('M', 'Rd') === 'M_Rd' && symbolKey('λˉ', 'K,y') === 'λ̄_K,y' && symbolKey('A​', 'z​') === 'A_z' && symbolKey('M', 'i-1') === 'M_i−1', text: 'symbolKey: Index, Querstrich, Leerraum aus KaTeX, Minus' });
  checks.push({ ok: keyMatches('W_pl,y,erf', 'W_pl') && keyMatches('L_K,y', 'L_K') && !keyMatches('W_plx', 'W_pl') && keyMatches('B_z', /^[A-H]_[xz]$/), text: 'keyMatches: Anfang des Index bis zum Komma, RegExp für Familien' });
  checks.push({ ok: baseBeforeSub('mit f') === 'f' && baseBeforeSub('(λ̄') === 'λ̄' && baseBeforeSub('Wort') === null && baseBeforeSub('') === null, text: 'baseBeforeSub: nur ein einzelnes Zeichen vor <sub>, kein Wortende' });

  // Jeder Begriff mit Zeichen (ausser Wörtern wie „erf“ und „E · I“) hat einen Schlüssel, und sein eigenes Zeichen
  // führt wieder zu ihm (sonst fände die Maus nie seine Erklärung)
  const lost = terms.filter((term) => !/\s·\s|^[a-z]{2,}$/.test(term.sym) && !termKeys(term).length).map((term) => term.sym);
  checks.push({ ok: !lost.length, text: `jeder Begriff hat einen Schlüssel${lost.length ? ` – fehlt: ${lost.join(' | ')}` : ` (${terms.length} Begriffe)`}` });
  const wrong = [];
  for (const term of terms) {
    for (const key of termKeys(term)) {
      if (key instanceof RegExp) continue;
      if (termForKey(key, terms) !== term) wrong.push(`${key} → ${(termForKey(key, terms) || {}).sym}`);
    }
  }
  checks.push({ ok: !wrong.length, text: `jedes Zeichen führt zu seinem Begriff${wrong.length ? `: ${wrong.join(' | ')}` : ''}` });

  if (terms === TERMS) {
    checks.push({ ok: termForKey('W_pl,y,erf', TERMS) === find('W<sub>pl</sub>') && termForKey('A_z', TERMS) === find('A<sub>x</sub>, A<sub>z</sub>') && termForKey('A_v', TERMS) === find('A<sub>v</sub>') && termForKey('λ̄_K,y', TERMS) === find('λ̄<sub>K</sub>'), text: `termForKey: W_pl,y,erf, A_z (Lagerkraft), A_v (Schubfläche), λ̄_K,y – ${keyOf(find('A<sub>x</sub>, A<sub>z</sub>'))}` });
    const statik = texTerms(String.raw`\Sigma M_{(B)} = 0{:}\quad A_{z} \cdot 6.50\,\text{m} - 10.00\,\text{kN} \cdot 8.50\,\text{m} = 0`).map((term) => term.sym);
    checks.push({ ok: statik.join(' | ') === 'ΣM = 0 | A<sub>x</sub>, A<sub>z</sub>', text: `texTerms im Schritt ΣM: ${statik.join(' | ')}` });
    const unit = texTerms(String.raw`\text{Lager A}: A_{v} = 10\,\text{cm}`).map((term) => term.sym);
    checks.push({ ok: !unit.includes('A') && unit.includes('A<sub>v</sub>'), text: 'Text in \\text{…} (Lager A) zählt nicht als Formelzeichen' });
  }

  // Im Browser: echte KaTeX-Formel (tests.html legt KaTeX als window.katexForTests ab, damit die übrigen Tests ohne
  // KaTeX laufen) in einem Schritt, Stufen wechseln
  const katex = typeof window !== 'undefined' ? window.katexForTests || window.katex : null;
  if (typeof document !== 'undefined' && katex && sample) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute;left:-9999px;top:0';
    const html = katex.renderToString(sample.tex, { throwOnError: false });
    root.innerHTML = `<section class="sol-step"><div class="sol-eq">${html}</div><details class="why"><summary>?</summary><p>${sample.html || ''}</p></details></section>`;
    document.body.append(root);
    const html0 = document.documentElement;
    const mode = html0.dataset.solMode;
    initTermTips({ terms });
    try {
      html0.dataset.solMode = 'explain';
      refreshTermTips();
      const marked = [...root.querySelectorAll('.sym-tip')];
      const labels = marked.map((el) => el.getAttribute('aria-label'));
      const missing = sample.expect.filter((label) => !labels.includes(label));
      checks.push({ ok: !missing.length, text: `„Erklärt“: markiert ${labels.join(', ') || 'nichts'}${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}` });
      // TX-8: ΣM ist ein Ziel über Σ und M (vorher nur über „Σ“)
      const sum = marked.find((el) => (el.getAttribute('aria-label') || '').startsWith('Σ'));
      // Probe der App mit Σ (erwartet): dann muss das Ziel da sein, sonst prüfte der Test still nichts
      const wantsSum = sample.expect.some((label) => label.startsWith('Σ'));
      if (sum || wantsSum) checks.push({ ok: !!sum && /^Σ\S/.test(sum.textContent.replace(/\u200b/g, '')), text: `Σ samt Folgezeichen als ein Ziel: „${sum ? sum.textContent.replace(/\u200b/g, '') : 'kein Σ markiert'}“ (TX-8)` });
      const keyboard = marked.every((el) => el.tabIndex === 0 && el.getAttribute('role') === 'button' && document.getElementById(el.getAttribute('aria-describedby')));
      checks.push({ ok: marked.length > 0 && keyboard, text: 'jedes markierte Zeichen: Tab-Stopp, Rolle Knopf, Beschreibung (aria-describedby)' });
      checks.push({ ok: marked.every((el) => !el.closest('[aria-hidden="true"]')), text: 'kein markiertes Zeichen in aria-hidden' });
      const pop = document.querySelector('.sym-tip-pop');
      if (marked[0]) marked[0].click();
      checks.push({ ok: !!pop && !pop.hidden && pop.textContent.length > 10, text: 'Antippen/Klick zeigt die Erklärung' });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      checks.push({ ok: !!pop && pop.hidden, text: 'Esc schliesst die Erklärung' });
      for (const other of ['exam', 'overview']) {
        html0.dataset.solMode = other;
        refreshTermTips();
        const left = root.querySelectorAll('.sym-tip, [tabindex], [data-sym-tip-hidden]').length;
        const hidden = [...root.querySelectorAll('.katex-html')].every((el) => el.getAttribute('aria-hidden') === 'true');
        checks.push({ ok: !left && hidden, text: `„${other === 'exam' ? 'Prüfung' : 'Übersicht'}“: keine Markierung, KaTeX-Grafik wieder aria-hidden` });
      }
      // wieder „Erklärt“: dieselbe Klammer um Σ und M, keine zweite darin
      html0.dataset.solMode = 'explain';
      refreshTermTips();
      const pairs = root.querySelectorAll('[data-sym-pair]');
      if (sum || wantsSum) checks.push({ ok: pairs.length === 1 && !pairs[0].querySelector('[data-sym-pair]') && pairs[0].classList.contains('sym-tip'), text: `wieder „Erklärt“: ${pairs.length} Klammer um Σ und Folgezeichen, markiert` });
    } finally {
      if (mode) html0.dataset.solMode = mode;
      else delete html0.dataset.solMode;
      root.remove();
      refreshTermTips();
    }
  }
  return checks;
}

// Box „Begriffe“ mit einer Liste der App: Text { de, en } und eigene Zeichen
export function appTermsBoxCheck(terms, tex, expected) {
  const annotated = `<annotation encoding="application/x-tex">${tex.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</annotation>`;
  const box = termsBox(annotated, new Set(), terms);
  const shown = [...box.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1]);
  return { ok: JSON.stringify(shown) === JSON.stringify(expected), text: `Box „Begriffe“ zu ${tex}: ${shown.join(' | ') || 'leer'}` };
}

// Zwei Erklärungen zugleich (Glied-Hinweis der App und Formelzeichen) liegen nie übereinander (Prüfrunde 12.12., AU-3):
// Lagen aus der Messung bei 375 px (Glied-Hinweis 8–375 × 427–474, Erklärung 75 px hoch unter dem Zeichen 400–419)
export function freeTopChecks() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: got === want, text: `${text}: ${got}${got === want ? '' : ` statt ${want}`}` });
  const view = { left: 10, w: 320, h: 75, vh: 800 };
  same('Ohne andere Box: unter dem Zeichen', freeTop([425, 319], view), 425);
  same('Ohne andere Box, unten kein Platz: darüber', freeTop([750, 319], view), 319);
  same('Nirgends Platz: wie bisher unter dem Zeichen', freeTop([750, 2], view), 750);
  const tip = { left: 8, right: 367, top: 427, bottom: 474 };
  const top = freeTop([425, 319, tip.bottom + 6, tip.top - 75 - 6], { ...view, avoid: [tip] });
  same('Glied-Hinweis unter dem Zeichen: Erklärung darüber', top, 319);
  checks.push({ ok: top + 75 <= tip.top || top >= tip.bottom, text: `Erklärung ${top}–${top + 75} px, Glied-Hinweis 427–474 px: überdecken sich nicht` });
  same('Oben kein Platz: unter den Glied-Hinweis', freeTop([425, -60, tip.bottom + 6, tip.top - 81], { ...view, avoid: [tip] }), 480);
  same('Daneben (kein gemeinsamer Streifen): bleibt unter dem Zeichen', freeTop([425, 319], { ...view, avoid: [{ left: 340, right: 370, top: 427, bottom: 474 }] }), 425);
  return checks;
}
