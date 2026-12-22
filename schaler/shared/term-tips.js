// Erklärung beim Überfahren und Antippen der Formelzeichen, nur in der Stufe „Erklärt“ (gleich in allen Web-Apps).
// Zusätzlich zur Box „Begriffe“ (design-terms.js termsBox), nicht statt ihr: Sie bleibt fest im Text, weil man am
// Handy nicht überfahren kann und im Druck nichts aufklappt. Die Erklärung kommt aus demselben Wörterbuch.
//
//   initTermTips({ terms })   einmal beim Start; terms: Liste der App (sonst die gemeinsame aus design-terms.js)
//
// Danach geschieht alles von selbst: Ein MutationObserver bemerkt neu aufgebaute Schritte (section.sol-step) und
// den Wechsel der Stufe (<html data-sol-mode>). In „Erklärt“ werden markiert:
//   - in den gerenderten Formeln (KaTeX) die Zeichen der Begriffe, die das TeX der Formel enthält (Regel re wie in
//     der Box), z. B. N_{K,Rd}; erkannt am Grundzeichen und Index der KaTeX-Ausgabe (symbolKey, termKeys)
//   - im Text der „Warum?“-Boxen und Hinweise Zeichen wie „f<sub>c,0,d</sub>“, die ein Begriff kennt
// In „Übersicht“ und „Prüfung“ wird alles wieder entfernt; dort gibt es keine Erklärung.
//
// Bedienung: Maus darüber (kurz verzögert, man kann in die Erklärung hineinfahren), Tippen oder Klicken (an/aus),
// Tab erreicht jedes Zeichen (Fokus zeigt die Erklärung, Enter/Leertaste schaltet), Esc schliesst, Tippen daneben
// auch. Bildschirmleser: aria-describedby auf einen versteckten Text je Begriff; die KaTeX-Grafik bleibt für sie
// verborgen bis auf die markierten Zeichen (keine fokussierbaren Elemente in aria-hidden). Im Druck: nichts davon.
import { TERMS, termText, termSym, texTerms } from './design-terms.js';
import { escapeHtml } from './format.js';

const BAR = /[ˉ\u0304\u00af]/g;
const HAS_BAR = /[ˉ\u0304\u00af]/;
const ZW = /[\s\u200b\u2009\u00a0]/g;

// Schlüssel eines Formelzeichens: „M_Rd“, „f_c,0,d“, „A“; ein Querstrich (λ̄, W̄) steht als U+0304 hinter dem Zeichen
export function symbolKey(base, sub = '') {
  let b = String(base).replace(ZW, '');
  if (HAS_BAR.test(b)) b = `${b.replace(BAR, '')}\u0304`;
  const s = String(sub).replace(ZW, '').replace(/[-–]/g, '−');
  return s ? `${b}_${s}` : b;
}

// Schlüssel eines Begriffs: keys, sonst aus sym und en abgelesen („g<sub>k</sub>, q<sub>k</sub>“ → g_k, q_k).
// Wörter wie „erf“ und Zeichen mit Leerraum („E · I“) haben keinen Schlüssel.
export function termKeys(term) {
  if (term.keys) return term.keys;
  if (term._keys) return term._keys;
  const keys = new Set();
  for (const sym of [term.sym, term.en].filter(Boolean)) {
    for (const piece of String(sym).split(/,\s+/)) {
      const p = piece.trim();
      const m = /^([^<\s]+)<sub>([^<]+)<\/sub>$/.exec(p);
      if (m) keys.add(symbolKey(m[1], m[2]));
      else if (/^[^<\s]{1,2}$/.test(p)) keys.add(symbolKey(p));
    }
  }
  Object.defineProperty(term, '_keys', { value: [...keys], enumerable: false });
  return term._keys;
}

// Passt ein Zeichen zu einem Schlüssel? Gleich, oder der Schlüssel ist der Anfang des Index bis zu einem Komma
// (W_pl passt zu W_pl,y,erf; L_K zu L_K,y), RegExp für ganze Familien (A_x, B_z …)
export function keyMatches(key, termKey) {
  if (termKey instanceof RegExp) return termKey.test(key);
  return key === termKey || key.startsWith(`${termKey},`);
}

// Begriff zu einem Zeichen aus einer Liste; bei mehreren der mit dem längsten passenden Schlüssel
export function termForKey(key, terms) {
  let best = null;
  let bestLength = -1;
  for (const term of terms) {
    for (const k of termKeys(term)) {
      if (!keyMatches(key, k)) continue;
      const length = k instanceof RegExp ? key.length : k.length;
      if (length > bestLength) {
        best = term;
        bestLength = length;
      }
    }
  }
  return best;
}

// Zeichen vor einem <sub> im Text: ein Buchstabe (auch griechisch, mit Querstrich), davor kein Buchstabe
export function baseBeforeSub(text) {
  const m = /(^|[^A-Za-zÄÖÜäöüßΑ-Ωα-ω\u0304])([A-Za-zΑ-Ωα-ω][\u0304]?)$/.exec(String(text));
  return m ? m[2] : null;
}

// ---------- Browser ----------

let termList = TERMS;
let started = false;
let pop = null;
let texts = null;
let current = null; // Zeichen, dessen Erklärung gerade offen ist
let pinned = false; // per Tippen, Klick oder Taste geöffnet (bleibt, bis man es schliesst)
let showTimer = 0;
let hideTimer = 0;
let scheduled = false;
let observer = null;
const SKIP = 'summary, button, a, label, .d-terms, .sym-tip-pop, .sol-toggle';

const active = () => document.documentElement.dataset.solMode === 'explain';

function textId(term) {
  const i = termList.indexOf(term);
  const id = `sym-tip-text-${i}`;
  let span = document.getElementById(id);
  if (!span) {
    span = document.createElement('span');
    span.id = id;
    texts.append(span);
  }
  // jedes Mal neu: Fachwerker, TrigoBro und Grundbauer wechseln die Sprache ohne Neuladen
  span.innerHTML = `${termSym(term)}: ${termText(term)}`;
  return id;
}

// Kopf der Erklärung: bei einer Familie (A_x, B_z … über einen regulären Ausdruck) das Zeichen, über dem man ist –
// sonst stünde bei B_x „A_x, A_z“ (Prüfrunde 12.12.); sonst das Zeichen des Begriffs
export function tipHead(term, key = '') {
  if (!key || !termKeys(term).some((k) => k instanceof RegExp)) return termSym(term);
  const [base, ...sub] = String(key).split('_');
  return sub.length ? `${escapeHtml(base)}<sub>${escapeHtml(sub.join('_'))}</sub>` : escapeHtml(base);
}

function markTarget(el, term, label, key = '') {
  el.classList.add('sym-tip');
  el.dataset.symTip = String(termList.indexOf(term));
  if (key) el.dataset.symKey = key;
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', label);
  el.setAttribute('aria-describedby', textId(term));
}

// Grundzeichen eines KaTeX-Knotens; \mathcal{L} erscheint als „L“ in .mathcal
function baseText(el) {
  const text = el.textContent;
  if (el.classList && el.classList.contains('mathcal')) return text.replace('L', 'ℒ').replace('R', 'ℛ');
  if (el.querySelector && el.querySelector('.mathcal')) return text.replace('L', 'ℒ').replace('R', 'ℛ');
  return text;
}

// Zeichen eines KaTeX-Knotens (.mord): mit Index (.msupsub) oder ein einzelnes Zeichen; Σ samt Folgezeichen (ΣH)
function katexKey(el) {
  const supsub = [...el.children].find((c) => c.classList.contains('msupsub'));
  if (supsub) {
    const base = [...el.children].filter((c) => c !== supsub).map(baseText).join('');
    if (!base.replace(ZW, '')) return null;
    // nur hochgestellt (a², 51.34°): das Grundzeichen allein
    if (!supsub.querySelector('.vlist-t2')) return symbolKey(base);
    return symbolKey(base, supsub.textContent);
  }
  if (el.children.length && !el.classList.contains('mathcal')) return null;
  const text = baseText(el).replace(ZW, '');
  if (text === 'Σ') {
    const next = el.nextElementSibling;
    const nextKey = next && next.classList.contains('mord') ? katexKey(next) : null;
    return nextKey ? `Σ${nextKey.split('_')[0]}` : null;
  }
  return text.length === 1 || (text.length === 2 && text[1] === '\u0304') ? symbolKey(text) : null;
}

// Ab hier lesen Bildschirmleser die KaTeX-Grafik nicht (sie lesen die MathML daneben), ausser den markierten Zeichen
function hideExcept(node) {
  for (const child of [...node.children]) {
    if (child.classList.contains('sym-tip')) continue;
    if (child.querySelector('.sym-tip')) hideExcept(child);
    else if (!child.hasAttribute('aria-hidden')) {
      child.setAttribute('aria-hidden', 'true');
      child.dataset.symTipHidden = '';
    }
  }
}

// ΣH, ΣV, ΣM(B): Σ und das Zeichen danach sind ein Begriff und ein Ziel (vorher zeigte nur „Σ“ die Erklärung, das H
// daneben nichts; TX-8). Beide kommen in eine eigene Klammer ohne Stil; beim zweiten Markieren dieselbe Klammer.
function sumPair(el, key) {
  if (key[0] !== 'Σ' || key.length < 2) return el;
  const parent = el.parentElement;
  if (parent && parent.hasAttribute('data-sym-pair')) return parent;
  const next = el.nextElementSibling;
  if (!next || !next.classList.contains('mord')) return el;
  const pair = el.ownerDocument.createElement('span');
  pair.setAttribute('data-sym-pair', '');
  el.before(pair);
  pair.append(el, next);
  return pair;
}

function markFormula(katex) {
  katex.dataset.symTipDone = '';
  const ann = katex.querySelector('annotation');
  const html = katex.querySelector('.katex-html');
  if (!ann || !html) return;
  const found = texTerms(ann.textContent, termList);
  if (!found.length) return;
  let any = false;
  for (const el of html.querySelectorAll('.mord')) {
    if (el.closest('.msupsub') || el.closest('.sym-tip') || el.closest('.text')) continue;
    // Grundzeichen eines Zeichens mit Index: zählt mit dem Index zusammen (Eltern-Knoten)
    if (el.parentElement && [...el.parentElement.children].some((c) => c.classList.contains('msupsub')) && el.parentElement.classList.contains('mord')) continue;
    const key = katexKey(el);
    if (!key) continue;
    const term = termForKey(key, found);
    if (!term) continue;
    markTarget(sumPair(el, key), term, key.replace('_', ' '), key);
    any = true;
  }
  if (any) {
    html.removeAttribute('aria-hidden');
    html.dataset.symTipShown = '';
    hideExcept(html);
  }
}

function markText(root) {
  root.dataset.symTipDone = '';
  for (const sub of [...root.querySelectorAll('sub')]) {
    if (sub.closest(SKIP) || sub.closest('.sym-tip') || sub.closest('.katex')) continue;
    const prev = sub.previousSibling;
    if (!prev || prev.nodeType !== 3) continue;
    const base = baseBeforeSub(prev.data);
    if (!base) continue;
    const key = symbolKey(base, sub.textContent);
    const term = termForKey(key, termList);
    if (!term) continue;
    const baseNode = prev.splitText(prev.data.length - base.length);
    const span = document.createElement('span');
    span.dataset.symTipWrap = '';
    sub.before(span);
    span.append(baseNode, sub);
    markTarget(span, term, key.replace('_', ' '), key);
  }
}

function markAll() {
  for (const katex of document.querySelectorAll('section.sol-step .katex:not([data-sym-tip-done])')) {
    if (!katex.closest(SKIP)) markFormula(katex);
  }
  for (const box of document.querySelectorAll('section.sol-step :is(.why p, .sol-note):not([data-sym-tip-done])')) {
    if (!box.closest(SKIP)) markText(box);
  }
}

function unmarkAll() {
  hide();
  for (const el of document.querySelectorAll('.sym-tip')) {
    el.classList.remove('sym-tip');
    for (const name of ['tabindex', 'role', 'aria-label', 'aria-describedby', 'data-sym-tip']) el.removeAttribute(name);
    if (el.hasAttribute('data-sym-tip-wrap')) el.replaceWith(...el.childNodes);
  }
  for (const el of document.querySelectorAll('[data-sym-tip-hidden]')) {
    el.removeAttribute('aria-hidden');
    el.removeAttribute('data-sym-tip-hidden');
  }
  for (const el of document.querySelectorAll('[data-sym-tip-shown]')) {
    el.setAttribute('aria-hidden', 'true');
    el.removeAttribute('data-sym-tip-shown');
  }
  for (const el of document.querySelectorAll('[data-sym-tip-done]')) el.removeAttribute('data-sym-tip-done');
}

function refresh() {
  scheduled = false;
  if (observer) observer.disconnect();
  if (active()) markAll();
  else if (document.querySelector('.sym-tip, [data-sym-tip-done]')) unmarkAll();
  if (current && !current.isConnected) hide();
  if (observer) observe();
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(refresh, 0); // nicht requestAnimationFrame: läuft auch in einem Tab im Hintergrund
}

function observe() {
  observer.observe(document.body, { childList: true, subtree: true });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-sol-mode'] });
}

// Höhe einer schwebenden Box (links und Breite fest, Rechtecke in Fenster-px): die erste der Höhen tops, die im
// Fenster liegt und keine der Boxen avoid überdeckt; sonst die erste, die im Fenster liegt; sonst die erste.
// Zwei Erklärungen zugleich (Glied-Hinweis der App und Formelzeichen) liegen so nie übereinander (Prüfrunde 12.12., AU-3).
export function freeTop(tops, { left, w, h, vh, avoid = [] }) {
  const fits = (t) => t >= 8 && t + h <= vh - 8;
  const clear = (t) => avoid.every((o) => !(t < o.bottom && t + h > o.top && left < o.right && left + w > o.left));
  const free = tops.find((t) => fits(t) && clear(t));
  if (free !== undefined) return free;
  const inside = tops.find(fits);
  return inside !== undefined ? inside : tops[0];
}

// Lage der Erklärung: unter dem Zeichen, sonst darüber; im Fenster und nicht über einer anderen schwebenden
// Erklärung (.term-tip, z. B. Glied-Hinweis der Gleichung). Schrift-Zoom (zoom auf <html>) herausrechnen: Die
// Rechtecke (getBoundingClientRect) sind schon gezoomt, left/top nicht. Breite und Höhe der Erklärung und die
// Fensterbreite darum aus Rechtecken (gleiches Mass wie das Zeichen), nicht clientWidth · zoom – das rechnete den
// Zoom doppelt ein, am Handy mit 120–150 % Schrift reichte die Erklärung bis an den rechten Rand (BeamSmith-Fund).
function place(target) {
  const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const r = target.getBoundingClientRect();
  pop.style.left = '0px';
  pop.style.top = '0px';
  pop.hidden = false;
  const box = pop.getBoundingClientRect();
  const w = box.width;
  const h = box.height;
  const vw = document.documentElement.getBoundingClientRect().width;
  const vh = window.innerHeight;
  const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, vw - w - 8));
  const avoid = [...document.querySelectorAll('.term-tip')]
    .filter((element) => !element.hidden && element.getClientRects().length)
    .map((element) => element.getBoundingClientRect());
  const top = freeTop([r.bottom + 6, r.top - h - 6, ...avoid.flatMap((o) => [o.bottom + 6, o.top - h - 6])], { left, w, h, vh, avoid });
  pop.style.left = `${left / zoom}px`;
  pop.style.top = `${top / zoom}px`;
}

function show(target, pin = false) {
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  const term = termList[Number(target.dataset.symTip)];
  if (!term) return;
  if (current && current !== target) current.classList.remove('is-tip-open');
  current = target;
  pinned = pin;
  target.classList.add('is-tip-open');
  pop.innerHTML = `<b>${tipHead(term, target.dataset.symKey)}</b> ${termText(term)}`;
  place(target);
}

function hide() {
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  if (current) current.classList.remove('is-tip-open');
  current = null;
  pinned = false;
  if (pop) pop.hidden = true;
}

const laterHide = () => {
  clearTimeout(hideTimer);
  if (!pinned) hideTimer = setTimeout(hide, 250);
};

function onPointerOver(event) {
  if (event.pointerType === 'touch') return;
  if (event.target.closest('.sym-tip-pop')) {
    clearTimeout(hideTimer);
    return;
  }
  const target = event.target.closest('.sym-tip');
  if (!target || target === current) {
    if (target) clearTimeout(hideTimer);
    return;
  }
  clearTimeout(showTimer);
  showTimer = setTimeout(() => show(target), current ? 0 : 120);
}

function onPointerOut(event) {
  if (event.pointerType === 'touch') return;
  const from = event.target.closest('.sym-tip, .sym-tip-pop');
  if (!from) return;
  const to = event.relatedTarget && event.relatedTarget.closest ? event.relatedTarget.closest('.sym-tip, .sym-tip-pop') : null;
  if (to === from) return;
  clearTimeout(showTimer);
  if (current) laterHide();
}

function onClick(event) {
  const target = event.target.closest('.sym-tip');
  if (target) {
    event.stopPropagation();
    if (current === target && pinned) hide();
    else show(target, true);
    return;
  }
  if (current && !event.target.closest('.sym-tip-pop')) hide();
}

function onKey(event) {
  if (event.key === 'Escape' && current) {
    hide();
    return;
  }
  const target = event.target.closest && event.target.closest('.sym-tip');
  if (target && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    if (current === target && pinned) hide();
    else show(target, true);
  }
}

export function initTermTips({ terms = TERMS } = {}) {
  if (typeof document === 'undefined') return;
  termList = terms;
  if (started) {
    unmarkAll();
    schedule();
    return;
  }
  started = true;
  pop = document.createElement('div');
  pop.className = 'sym-tip-pop';
  pop.setAttribute('role', 'tooltip');
  pop.setAttribute('aria-hidden', 'true'); // vorgelesen wird der versteckte Text (aria-describedby)
  pop.hidden = true;
  texts = document.createElement('div');
  texts.id = 'sym-tip-texts';
  texts.hidden = true;
  document.body.append(pop, texts);
  document.addEventListener('pointerover', onPointerOver);
  document.addEventListener('pointerout', onPointerOut);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey);
  document.addEventListener('focusin', (event) => {
    const target = event.target.closest && event.target.closest('.sym-tip');
    if (target && target !== current) show(target);
  });
  document.addEventListener('focusout', (event) => {
    if (event.target.closest && event.target.closest('.sym-tip') === current && !pinned) laterHide();
  });
  window.addEventListener('scroll', () => { if (current) place(current); }, { passive: true, capture: true });
  window.addEventListener('resize', () => { if (current) hide(); });
  window.addEventListener('beforeprint', hide);
  observer = new MutationObserver(schedule);
  observe();
  schedule();
}

// Für die Tests im Browser: sofort markieren bzw. entfernen (sonst beim nächsten Bild)
export function refreshTermTips() {
  if (started) refresh();
}

