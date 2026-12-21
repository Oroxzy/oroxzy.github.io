// Bedienung des Lösungswegs von Grundbauer Web – alles, was nach dem Rendern am fertigen HTML geschieht und nur
// Grundbauer betrifft (shared/ bleibt unberührt). app.js ruft um jeden Neuaufbau:
//
//   const before = beforeRender(box);            // offene Schritte, Bildlauf und Ergebnisse merken
//   … setHtml, enhanceSteps, bindSketches …
//   afterRender(box, before, { nav, bar, flash }); // wiederherstellen, Urteile, Leiste, Aufleuchten
//
// 1 Offene Schritte bleiben über jeden Neuaufbau (Eingabe, Stil, Sprache, Rückgängig, Link in derselben Seite).
//   shared/step-list.js merkt sich Auf/Zu nach der Position des Schritts; kommt vorn ein Schritt dazu, gehörte „offen“
//   danach zu einem anderen. Hier gilt ein fester Schlüssel je Schritt (Skizze: data-sk-key, sonst der Titel ohne
//   Nummer). Vergessen wird nur mit forgetSteps(): andere Aufgabe, Beispiel, Neu, Öffnen, andere Stufe.
// 2 Der Bildlauf bleibt stehen: Der oberste sichtbare Schritt steht nach dem Neuaufbau an derselben Stelle.
// 3 Geänderte Ergebnisse leuchten kurz auf (shared/flash.js), wenn nur die Eingabe geändert hat.
// 4 Urteile ✓/✗ der Nachweise: Marke in der Ergebnisspalte des Schritts und in der Leiste der Abschnitte.
// 5 Leiste der Abschnitte (Sprungmarken auf die Titel <h3 class="sol-part" data-part>, js/solution-parts.js); ohne
//   Titel gibt es keine Leiste.
// 6 Skizze gross zeigen (<dialog>): Tipp auf das Bild oder Knopf in seiner Ecke; Esc, ✕ oder ein Tipp schliesst.
// 7 Rechnung ↔ Skizze: Zeiger über / Fokus auf / Antippen eines [data-sk="id"] in der Rechnung hebt in der Skizze
//   desselben Schritts die Gruppen <g data-sk="id"> hervor (Klasse sk-focus an der SVG, is-on an den Gruppen,
//   <g class="sk-detail"> nur dann sichtbar); umgekehrt hinterlegt ein Teil der Skizze seine Zeilen (sk-row-on).
//   Mehrere Ids mit Leerzeichen. Voll deckend ist nur, worum es gerade geht (Wunsch des Nutzers, 07.12.2026): Über
//   der ganzen Zeichnung – auch über Bauteil, Boden und Schraffur ohne data-sk – liegt ein Schleier in Papierfarbe
//   (<rect class="sk-veil">), darüber stehen die hervorgehobenen Gruppen als Kopie (<g class="sk-lift">), zuerst
//   die Teile, zuoberst ihre Zusatzangaben (liftFocus). Schleier und Kopien entstehen erst hier, nie im gezeichneten
//   SVG: Druck, Datei und die Tests der Zeichnung sehen nichts davon. Aussehen: css/solution-sketch.css.
// 8 Skizze schwebend: Steht die Skizze des Schritts beim Darüberfahren grösstenteils ausserhalb des Fensters (lange
//   Tabellen unter dem Bild), erscheint eine Kopie mit derselben Hervorhebung in der Ecke – oben oder unten, weg von
//   der Zeile; am Handy als Blatt über die ganze Breite (Antippen daneben schliesst). Nur Anzeige (aria-hidden).
//
// Die Funktionen ohne DOM (stepKeys, togglesNeeded, verdictOf, partBarModel, zoomSize, skIds, skMatch, …) prüft
// tests-solution-ui.js in Node; das Verhalten am DOM derselbe Test im Browser (tests.html).
import { L } from './i18n.js';
import { flash, scrollBehavior } from '../shared/flash.js';
import { resetSteps } from '../shared/step-list.js';

const hasDom = typeof document !== 'undefined' && typeof window !== 'undefined';
const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clean = (text) => String(text || '').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- 1 Schlüssel und offene Schritte

// Fester Schlüssel eines Schritts: mit Skizze deren Schlüssel, sonst der Titel (ohne Nummer und grauen Hinweis)
export const stepKey = (title, sketchKey = '') => (sketchKey ? `sk:${sketchKey}` : `t:${clean(title)}`);

// Gleiche Schlüssel (zweimal derselbe Titel) bekommen eine laufende Nummer: ['t:A', 't:A'] → ['t:A', 't:A#2']
export function stepKeys(list) {
  const seen = new Map();
  return list.map((key) => {
    const n = (seen.get(key) || 0) + 1;
    seen.set(key, n);
    return n > 1 ? `${key}#${n}` : key;
  });
}

// Welche Schritte müssen umgeschaltet werden? steps: [{ key, open }], memory: Map Schlüssel → offen, fallback: Zustand
// der Stufe (Übersicht zu, sonst offen) für Schritte, die es vorher nicht gab → Liste der Schlüssel
export function togglesNeeded(steps, memory, fallback) {
  return steps.filter((s) => (memory.has(s.key) ? memory.get(s.key) : !!fallback) !== !!s.open).map((s) => s.key);
}

const memory = new Map(); // Schlüssel → offen (vom Nutzer so gelassen oder gewählt)
let skipRemember = false;

function titleOf(section) {
  const head = section.querySelector(':scope > h3');
  if (!head) return '';
  const copy = (head.querySelector(':scope > .sol-toggle') || head).cloneNode(true);
  copy.querySelectorAll('.sol-num, .sol-hint, .sol-chev, button').forEach((el) => el.remove());
  return clean(copy.textContent);
}

// Schritte samt Schlüssel; die Schlüssel stehen danach als data-gb-key am Schritt
function stepsOf(box) {
  const sections = [...box.querySelectorAll('section.sol-step')];
  const raw = sections.map((section) => {
    const figure = section.querySelector('.sol-sk[data-sk-key]');
    return stepKey(titleOf(section), figure ? figure.dataset.skKey : '');
  });
  const keys = stepKeys(raw);
  return sections.map((section, i) => {
    section.dataset.gbKey = keys[i];
    return { section, key: keys[i], foldable: section.classList.contains('sol-acc') && !section.classList.contains('sol-flat'), open: section.classList.contains('is-open') };
  });
}

// Andere Aufgabe, Beispiel, Neu, Öffnen, andere Stufe: selbst Auf- und Zugeklapptes vergessen
export function forgetSteps() {
  memory.clear();
  skipRemember = true;
  resetSteps();
}

// ---------------------------------------------------------------- 3 Ergebnisse (für das Aufleuchten)

// Text, an dem sich ein Ergebnis wiedererkennen lässt: der unterstrichene Endwert, sonst die ganze Zeile
function resultText(element) {
  const value = element.querySelector('.underline');
  return clean((value || element).textContent);
}

// Welche Ergebnisse haben sich geändert? before/after: Map Schlüssel → [Text je Ergebniszeile] → [{ key, index }]
// (nur Schritte, die es vorher schon gab – ein neuer Schritt ist kein „geändertes Ergebnis“)
export function changedResults(before, after) {
  const out = [];
  for (const [key, texts] of after) {
    const old = before.get(key);
    if (!old) continue;
    texts.forEach((text, index) => { if (old[index] !== undefined && old[index] !== text) out.push({ key, index }); });
  }
  return out;
}

function resultsOf(steps) {
  const map = new Map();
  for (const { section, key } of steps) {
    const lines = [...section.querySelectorAll(':scope > .sol-key > .sol-res')];
    if (lines.length) map.set(key, lines.map(resultText));
  }
  return map;
}

// ---------------------------------------------------------------- 2 Bildlauf

const zoomFactor = () => (hasDom ? parseFloat(getComputedStyle(document.documentElement).zoom) || 1 : 1);

function scrollAnchor(steps) {
  if (!hasDom) return null;
  const height = window.innerHeight;
  // oberster Schritt, von dem noch etwas im Fenster steht (unter der Kopfzeile)
  const first = steps.find(({ section }) => {
    const r = section.getBoundingClientRect();
    return r.bottom > 90 && r.top < height;
  });
  return first ? { key: first.key, top: first.section.getBoundingClientRect().top } : null;
}

function holdScroll(steps, anchor) {
  if (!anchor) return;
  const now = steps.find((s) => s.key === anchor.key);
  if (!now) return;
  const delta = now.section.getBoundingClientRect().top - anchor.top;
  if (Math.abs(delta) < 1) return;
  // mit Schrift-Zoom (CSS zoom auf <html>) zählt scrollBy in anderen Pixeln als getBoundingClientRect
  window.scrollBy({ top: delta / zoomFactor(), behavior: 'instant' });
  const rest = now.section.getBoundingClientRect().top - anchor.top;
  if (Math.abs(rest) >= 1 && Math.abs(rest) < Math.abs(delta)) window.scrollBy({ top: rest, behavior: 'instant' });
}

// ---------------------------------------------------------------- 4 Urteile

// Urteil eines Schritts aus seinem HTML: 'bad', 'ok' oder ''. Erkannt werden die Zeichen der Nachweiszeilen
// (shared/steps.js checkMark: grünes ✓, rotes ×, auch als TeX-Quelle), .sol-proof ok/bad, .gb-verdict is-ok/is-bad und
// data-verdict="ok|bad". Ein einziges ✗ macht den Schritt „nicht erfüllt“.
const BAD = /data-verdict="bad"|sol-proof bad|gb-verdict[^"]*\bis-bad|color:\s*#b91c1c;?"[^>]*>\s*[×✗✕]|mathcolor="#b91c1c"[^>]*>\s*(?:<m[io][^>]*>)?\s*[×✗✕]|\\color\{#b91c1c\}\s*\\times/;
const GOOD = /data-verdict="ok"|sol-proof ok|gb-verdict[^"]*\bis-ok|color:\s*#15803d;?"[^>]*>\s*[✓✔]|mathcolor="#15803d"[^>]*>\s*(?:<m[io][^>]*>)?\s*[✓✔]|\\color\{#15803d\}\s*\\checkmark/;
export function verdictOf(html) {
  const text = String(html || '');
  if (BAD.test(text)) return 'bad';
  return GOOD.test(text) ? 'ok' : '';
}

const verdictText = (verdict) => (verdict === 'bad' ? L('✗ nicht erfüllt', '✗ not satisfied') : L('✓ erfüllt', '✓ satisfied'));

function markVerdicts(steps) {
  for (const step of steps) {
    const { section } = step;
    const keyBox = section.querySelector(':scope > .sol-key');
    const old = keyBox && keyBox.querySelector(':scope > .gb-step-verdict');
    if (old) old.remove();
    // Ergebniszeilen des Schritts (Kopien in der Ergebnisspalte); ohne Spalte der ganze Schritt
    const verdict = section.dataset.verdict === 'ok' || section.dataset.verdict === 'bad' ? section.dataset.verdict : verdictOf((keyBox || section).innerHTML);
    step.verdict = verdict;
    if (verdict) section.dataset.gbVerdict = verdict;
    else delete section.dataset.gbVerdict;
    if (!verdict || !keyBox) continue;
    const chip = document.createElement('span');
    chip.className = `gb-step-verdict is-${verdict}`;
    chip.textContent = verdictText(verdict);
    keyBox.append(chip);
  }
}

// ---------------------------------------------------------------- 5 Leiste der Abschnitte

// items in der Reihenfolge des Lösungswegs: { part: Schlüssel, title } (Abschnittstitel) oder { verdict, title }
// (Schritt) → [{ key, title, steps, marks: [{ verdict, title }] }]; Schritte vor dem ersten Titel zählen nicht
export function partBarModel(items) {
  const parts = [];
  for (const item of items) {
    if (item && item.part) parts.push({ key: String(item.part), title: clean(item.title), steps: 0, marks: [] });
    else if (item && parts.length) {
      const last = parts[parts.length - 1];
      last.steps += 1;
      if (item.verdict === 'ok' || item.verdict === 'bad') last.marks.push({ verdict: item.verdict, title: clean(item.title) });
    }
  }
  return parts;
}

// Leiste zeigen? Nur Spundwand, Stützmauer, Böschung und Fundament, und nur mit mindestens zwei Abschnitten
export const showsPartBar = (mode, parts) => (mode === 'wall' || mode === 'sheetPile' || mode === 'slope' || mode === 'footing') && Array.isArray(parts) && parts.length >= 2;

function partBarHtml(parts) {
  return parts.map((part) => {
    const good = part.marks.filter((m) => m.verdict === 'ok').length;
    const bad = part.marks.length - good;
    const marks = part.marks.map((m) => `<b class="is-${m.verdict}" title="${esc(`${m.title}: ${verdictText(m.verdict).slice(2)}`)}">${m.verdict === 'bad' ? '✗' : '✓'}</b>`).join('');
    const said = part.marks.length
      ? ` – ${[good ? L(`${good} erfüllt`, `${good} satisfied`) : '', bad ? L(`${bad} nicht erfüllt`, `${bad} not satisfied`) : ''].filter(Boolean).join(', ')}`
      : '';
    return `<button type="button" class="gb-pb-item${bad ? ' has-bad' : ''}" data-part="${esc(part.key)}" aria-label="${esc(part.title + said)}"><span>${esc(part.title)}</span>${marks ? `<span class="gb-pb-marks" aria-hidden="true">${marks}</span>` : ''}</button>`;
  }).join('');
}

let spyNav = null;
let spyBox = null;
let spyQueued = false;

function spy() {
  spyQueued = false;
  if (!spyNav || spyNav.hidden || !spyBox || !spyBox.isConnected) return;
  const line = spyNav.getBoundingClientRect().bottom + 24;
  let current = '';
  for (const head of spyBox.querySelectorAll('.sol-part[data-part]')) {
    if (head.getBoundingClientRect().top <= line) current = head.dataset.part;
  }
  spyNav.querySelectorAll('.gb-pb-item').forEach((button) => {
    const on = button.dataset.part === current;
    button.classList.toggle('on', on);
    if (on) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
}

function queueSpy() {
  if (spyQueued) return;
  spyQueued = true;
  window.requestAnimationFrame(spy);
}

function jumpTo(target) {
  if (!target) return;
  target.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
}

// nav: <nav id="solParts"> (steht vor #solution und überlebt den Neuaufbau). mode: model.mode. Ohne Abschnittstitel
// (oder bei Erddruck/Ruhedruck) bleibt die Leiste leer und versteckt.
export function buildPartBar(box, nav, { mode = '', steps = null } = {}) {
  if (!box || !nav) return [];
  const list = steps || stepsOf(box);
  if (!steps) markVerdicts(list);
  const bySection = new Map(list.map((s) => [s.section, s]));
  const items = [...box.querySelectorAll(':scope > .sol-part[data-part], :scope > section.sol-step')].map((el) => {
    if (el.matches('.sol-part')) {
      const copy = el.cloneNode(true);
      copy.querySelectorAll('button').forEach((b) => b.remove());
      return { part: el.dataset.part, title: copy.textContent };
    }
    const step = bySection.get(el);
    return { verdict: step ? step.verdict : '', title: titleOf(el) };
  });
  const parts = partBarModel(items);
  const show = showsPartBar(mode, parts);
  const html = show ? partBarHtml(parts) : '';
  if (nav.__html !== html) {
    nav.__html = html;
    nav.innerHTML = html;
  }
  nav.hidden = !show;
  nav.setAttribute('aria-label', L('Abschnitte des Lösungswegs', 'Sections of the worked solution'));
  const card = nav.closest('.card');
  if (card) card.classList.toggle('gb-has-parts', show);
  // Titel: Knopf „↑“ zurück zur Leiste (am Handy klebt sie nicht, css/solution.css)
  box.querySelectorAll(':scope > .sol-part[data-part]').forEach((head) => {
    const old = head.querySelector(':scope > .gb-part-up');
    if (!show) {
      if (old) old.remove();
      return;
    }
    if (old) return;
    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'gb-part-up';
    up.textContent = '↑';
    up.title = L('Zu den Abschnitten', 'To the sections');
    up.setAttribute('aria-label', up.title);
    head.append(up);
  });
  if (!nav.__bound) {
    nav.__bound = true;
    nav.addEventListener('click', (event) => {
      const button = event.target.closest ? event.target.closest('.gb-pb-item') : null;
      if (!button || !spyBox) return;
      const id = window.CSS && CSS.escape ? CSS.escape(button.dataset.part) : button.dataset.part;
      jumpTo(spyBox.querySelector(`.sol-part[data-part="${id}"]`));
    });
    window.addEventListener('scroll', queueSpy, { passive: true });
    window.addEventListener('resize', queueSpy, { passive: true });
    // Höhe der Leiste (ein- oder zweizeilig): so weit darunter halten die Sprungziele (css/solution.css)
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        const host = nav.closest('.card');
        if (host && nav.offsetHeight) host.style.setProperty('--gb-partbar-h', `${nav.offsetHeight}px`);
      }).observe(nav);
    }
  }
  if (!box.__partUp) {
    box.__partUp = true;
    box.addEventListener('click', (event) => {
      const up = event.target.closest ? event.target.closest('.gb-part-up') : null;
      if (!up || !spyNav) return;
      spyNav.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
      const first = spyNav.querySelector(`.gb-pb-item[data-part="${up.parentElement.dataset.part}"]`) || spyNav.querySelector('.gb-pb-item');
      if (first) first.focus({ preventScroll: true });
    });
  }
  spyNav = nav;
  spyBox = box;
  spy();
  return parts;
}

// ---------------------------------------------------------------- 7 Rechnung ↔ Skizze

export const skIds = (value) => String(value || '').split(/\s+/).filter(Boolean);
export const skMatch = (a, b) => a.some((id) => b.includes(id));

// Welche Elemente werden hervorgehoben? ids: gewählte Ids; groups/rows: je Element seine Ids (Liste von Listen).
// → { on: [Index der Gruppen], rows: [Index der Zeilen] }; ohne Treffer in der Skizze geschieht nichts (null)
export function linkTargets(ids, groups, rows) {
  const on = groups.map((g, i) => (skMatch(ids, g) ? i : -1)).filter((i) => i >= 0);
  if (!ids.length || !on.length) return null;
  return { on, rows: rows.map((r, i) => (skMatch(ids, r) ? i : -1)).filter((i) => i >= 0) };
}

// Zusatzangaben (Hebel, Ordinaten, Koordinaten) sind je Teil für sich gesetzt: Jede ist frei von ihrem Teil, aber
// nicht von den Zusatzangaben anderer Teile. Eine Summenzeile über mehrere Druckanteile hebt alle Anteile hervor,
// ihre Hebel und Ordinaten zusammen lägen aber übereinander (07.12.2026) – dort bleiben nur die Teile. Zusammen
// erscheinen Zusatzangaben nur, wenn die Skizze sie gemeinsam gesetzt hat (gleiches data-sk-set: Teilschwerpunkte
// beim Eigengewicht, Teilkräfte beim Erddruck gesamt).
// on: Indizes der hervorgehobenen Gruppen; detail: je Gruppe false (Teil), true (Zusatzangabe) oder der Name ihres
// Satzes → Indizes, die wirklich hervorgehoben werden
export function calmDetails(on, detail) {
  const extra = on.filter((i) => detail[i]);
  if (extra.length <= 1) return on;
  const set = detail[extra[0]];
  if (typeof set === 'string' && set && extra.every((i) => detail[i] === set)) return on;
  return on.filter((i) => !detail[i]);
}
const detailOf = (g) => (g.classList.contains('sk-detail') ? g.getAttribute('data-sk-set') || true : false);

let lastPointer = 'mouse';
if (hasDom) document.addEventListener('pointerdown', (event) => { lastPointer = event.pointerType || 'mouse'; }, true);
const byFinger = () => lastPointer === 'touch' || lastPointer === 'pen';

const LINK_SCOPE = 'section.sol-step, dialog.gb-sk-zoom';
// [data-sk] der Verknüpfung: nicht die Figur selbst (dort heisst data-sk die Art der Skizze)
function linkElement(target, root) {
  const el = target && target.closest ? target.closest('[data-sk]') : null;
  if (!el || !root.contains(el) || el.classList.contains('sol-sk')) return null;
  return el;
}
const inSketch = (el) => !!el.closest('svg');

// Reihenfolge der Kopien über dem Schleier: zuerst die hervorgehobenen Teile (wie gezeichnet), zuoberst ihre
// Zusatzangaben – eine Zusatzbeschriftung liegt so nie unter einem Teil, der im Bild nach ihr kommt.
// list: [{ on, detail }] in der Reihenfolge des Bilds → Indizes
export function liftOrder(list) {
  const on = list.map((g, i) => (g && g.on ? i : -1)).filter((i) => i >= 0);
  return [...on.filter((i) => !list[i].detail), ...on.filter((i) => list[i].detail)];
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export const LIFT_FADE = 180; // ms, wie die Blende des Schleiers in css/solution-sketch.css
const calm = () => !!(hasDom && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

// Steht eine Gruppe nicht direkt in der SVG, sondern in einem Hintergrund-Element (verschoben, gedreht oder blass),
// bekommt ihre Kopie dessen Lage als transform – aber nicht dessen Blässe: Sie steht am selben Ort, voll deckend.
function placedLike(group, copy, svg) {
  const parent = group.parentNode;
  if (parent === svg || !parent || typeof parent.getCTM !== 'function') return copy;
  const to = parent.getCTM();
  const from = svg.getCTM();
  if (!to || !from) return copy;
  const m = from.inverse().multiply(to);
  if ([m.a - 1, m.b, m.c, m.d - 1, m.e, m.f].every((v) => Math.abs(v) < 1e-6)) return copy;
  const wrap = document.createElementNS(SVG_NS, 'g');
  wrap.setAttribute('transform', `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map((v) => Math.round(v * 1e4) / 1e4).join(' ')})`);
  wrap.append(copy);
  return wrap;
}

// Schleier und Kopien einer Skizze nach ihrem Zustand (.sk-focus an der SVG, .is-on an den Gruppen); beliebig oft
// aufrufbar. Aufbau, zuoberst in der SVG:
//   <rect class="sk-veil">                   Papierfarbe, deckt die ganze Zeichnung (Deckkraft: CSS)
//   <g class="sk-lift" aria-hidden="true">   Kopien der hervorgehobenen Gruppen (liftOrder)
// Die Kopien sind echte Knoten, kein <use>: In dessen Schattenbaum greifen die Farbregeln des dunklen Farbschemas
// nicht (Vorfahren-Selektoren, css/figure.css) – Schrift und Saum blieben dort hell. Sie tragen weder data-sk noch
// id (die Verknüpfung, der Zeiger und der Saum der Schrift meinen immer das Original darunter).
// Ohne Hervorhebung bleibt der Schleier unsichtbar im Bild (er blendet aus); die Kopien der Teile gehen erst nach
// der Blende – darunter stehen dieselben Teile, es flackert also nichts.
export function liftFocus(svg) {
  if (!hasDom || !svg || !svg.classList) return;
  const old = [...svg.querySelectorAll(':scope > g.sk-lift')];
  let veil = svg.querySelector(':scope > rect.sk-veil');
  if (!svg.classList.contains('sk-focus')) {
    if (!old.length) return;
    if (calm() || !veil) {
      old.forEach((el) => el.remove());
      return;
    }
    old.forEach((el) => el.querySelectorAll('.sk-detail').forEach((d) => d.remove()));
    setTimeout(() => old.forEach((el) => el.remove()), LIFT_FADE);
    return;
  }
  old.forEach((el) => el.remove());
  if (!veil) {
    const box = svg.viewBox && svg.viewBox.baseVal;
    const paper = svg.querySelector(':scope > .gb-paper-bg');
    veil = document.createElementNS(SVG_NS, 'rect');
    veil.setAttribute('class', 'sk-veil');
    veil.setAttribute('x', (box && box.x) || 0);
    veil.setAttribute('y', (box && box.y) || 0);
    veil.setAttribute('width', (box && box.width) || Number(svg.getAttribute('width')) || 300);
    veil.setAttribute('height', (box && box.height) || Number(svg.getAttribute('height')) || 200);
    // Papierfarbe des Stils (Sepia: getöntes Papier); dunkel färbt css/figure.css das Attribut um wie alles Papier
    veil.setAttribute('fill', (paper && paper.getAttribute('fill')) || '#ffffff');
    veil.setAttribute('aria-hidden', 'true');
  }
  const lift = document.createElementNS(SVG_NS, 'g');
  lift.setAttribute('class', 'sk-lift');
  lift.setAttribute('aria-hidden', 'true');
  const groups = [...svg.querySelectorAll('[data-sk]')];
  for (const i of liftOrder(groups.map((g) => ({ on: g.classList.contains('is-on'), detail: g.classList.contains('sk-detail') })))) {
    // steckt die Gruppe in einer, die selbst hervorgehoben ist, kommt sie mit deren Kopie – nicht ein zweites Mal
    if (groups[i].parentNode.closest && groups[i].parentNode.closest('.is-on[data-sk]')) continue;
    const copy = groups[i].cloneNode(true);
    copy.removeAttribute('data-sk');
    copy.removeAttribute('data-sk-set');
    copy.removeAttribute('id');
    copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    lift.append(placedLike(groups[i], copy, svg));
  }
  svg.append(veil, lift); // zuoberst: Schleier, darüber die Kopien
}

function clearLink(state) {
  if (!state.scope) return;
  hidePeek();
  const pictures = [...state.scope.querySelectorAll('svg.sk-focus')];
  pictures.forEach((el) => el.classList.remove('sk-focus'));
  state.scope.querySelectorAll('.is-on[data-sk]').forEach((el) => el.classList.remove('is-on'));
  state.scope.querySelectorAll('.sk-row-on').forEach((el) => el.classList.remove('sk-row-on'));
  pictures.forEach(liftFocus);
  state.scope = null;
}

function showLink(state, root) {
  const want = state.hover || state.pinned;
  clearLink(state);
  if (!want || !want.scope.isConnected) return;
  const all = [...want.scope.querySelectorAll('[data-sk]')].filter((el) => !el.classList.contains('sol-sk') && root.contains(el));
  const groups = all.filter(inSketch);
  const rows = all.filter((el) => !inSketch(el));
  const hit = linkTargets(want.ids, groups.map((g) => skIds(g.dataset.sk)), rows.map((r) => skIds(r.dataset.sk)));
  if (!hit) return;
  state.scope = want.scope;
  const pictures = new Set();
  calmDetails(hit.on, groups.map(detailOf)).forEach((i) => {
    groups[i].classList.add('is-on');
    pictures.add(groups[i].closest('svg'));
  });
  pictures.forEach((svg) => {
    svg.classList.add('sk-focus');
    liftFocus(svg);
  });
  hit.rows.forEach((i) => rows[i].classList.add('sk-row-on'));
  if (root.tagName !== 'DIALOG' && !inSketch(want.el)) showPeek(groups[hit.on[0]].closest('svg'), want.el);
}

const linkStates = new Set();

// root: #solution oder der Dialog mit der grossen Skizze. Einmal je Wurzel (Ereignis-Delegation).
export function initSketchLink(root) {
  if (!root || root.__skLink) return root && root.__skLink;
  const state = { hover: null, pinned: null, scope: null };
  root.__skLink = state;
  linkStates.add(state);
  const pick = (el) => ({ scope: el.closest(LINK_SCOPE) || root, ids: skIds(el.dataset.sk), el });
  const set = (name, value) => {
    state[name] = value;
    showLink(state, root);
  };
  root.addEventListener('pointerover', (event) => {
    if (event.pointerType && event.pointerType !== 'mouse') return;
    const el = linkElement(event.target, root);
    if (el ? !(state.hover && state.hover.el === el) : state.hover) set('hover', el ? pick(el) : null);
  });
  root.addEventListener('pointerleave', () => { if (state.hover) set('hover', null); });
  root.addEventListener('focusin', (event) => {
    const el = linkElement(event.target, root);
    if (el) set('hover', pick(el));
  });
  root.addEventListener('focusout', () => { if (state.hover) set('hover', null); });
  // Finger und Stift: Antippen schaltet um, Antippen daneben löst
  root.addEventListener('click', (event) => {
    if (!byFinger()) return;
    const el = linkElement(event.target, root);
    if (!el) {
      if (state.pinned) set('pinned', null);
      return;
    }
    set('pinned', state.pinned && state.pinned.el === el ? null : pick(el));
  });
  return state;
}

if (hasDom) {
  document.addEventListener('click', (event) => {
    for (const state of linkStates) {
      if (state.pinned && !(state.pinned.scope.isConnected && state.pinned.scope.contains(event.target))) {
        state.pinned = null;
        if (state.scope) clearLink(state);
      }
    }
  });
}

// ---------------------------------------------------------------- 8 Skizze schwebend

// Anteil der Höhe [top, bottom], der im Fenster [viewTop, viewBottom] steht (0…1)
export function visibleShare(top, bottom, viewTop, viewBottom) {
  const h = bottom - top;
  if (!(h > 0)) return 0;
  return Math.max(0, Math.min(bottom, viewBottom) - Math.max(top, viewTop)) / h;
}
// Kopie oben oder unten im Fenster: auf der Seite, wo die Zeile nicht ist
export const peekSide = (rowMid, viewTop, viewBottom) => (rowMid > (viewTop + viewBottom) / 2 ? 'top' : 'bottom');
// so viel der Skizze muss sichtbar sein, damit keine Kopie nötig ist
export const PEEK_SHARE = 0.6;
// Grösse der Kopie (Bildpunkte im Fenster), höchstens so gross wie das Bild im Schritt (srcW). Ist rechts neben dem
// Lösungsweg mindestens PEEK_GUTTER frei, steht sie dort – deckt nichts ab – und darf so hoch werden wie das freie
// Fenster; sonst in der Ecke über dem Inhalt: höchstens 40 % der Breite (480 px) und knapp die halbe Höhe (Fable-
// Prüfung O6). Vorher fest min(360 px, 32 vw) breit: hochformatige Skizzen blieben winzig (Meldung 07.12.2026)
export const PEEK_GUTTER = 300;
const PEEK_MARGIN = 14; // Abstand zum Fensterrand und zum Lösungsweg (css: right/bottom 14px)
const PEEK_PAD_X = 18; // Rand und Innenabstand links und rechts
const PEEK_PAD_Y = 36; // Titelzeile, Rand und Innenabstand oben und unten
export function peekSize({ vbW, vbH, srcW, gutter, viewW, viewH }) {
  if (!(vbW > 0) || !(vbH > 0)) return null;
  const side = gutter >= PEEK_GUTTER;
  const maxW = side ? gutter - 2 * PEEK_MARGIN - PEEK_PAD_X : Math.min(480, 0.4 * viewW) - PEEK_PAD_X;
  const maxH = side ? viewH - 2 * PEEK_MARGIN - PEEK_PAD_Y : 0.48 * viewH - PEEK_PAD_Y;
  const k = Math.max(0, Math.min(maxW / vbW, maxH / vbH, srcW > 0 ? srcW / vbW : Infinity));
  return { width: Math.round(vbW * k), height: Math.round(vbH * k), side };
}
const PEEK_SHEET = '(hover: none), (max-width: 640px)'; // am Handy ein Blatt über die ganze Breite (CSS)

const peek = { box: null, src: null, svg: null, row: null, timer: 0, queued: false };

// obere Kante des freien Fensters: unter der klebenden Kopfzeile und der Leiste der Abschnitte
function freeTop() {
  let top = 0;
  const bars = [...document.querySelectorAll('.topbar, .jump-bar, .gb-partbar:not([hidden])')].map((el) => el.getBoundingClientRect());
  for (let pass = 0; pass < 2; pass += 1) {
    for (const r of bars) if (r.height && r.top <= top + 4 && r.bottom > top) top = r.bottom;
  }
  return top;
}

function peekBox() {
  if (peek.box && peek.box.isConnected) return peek.box;
  const box = document.createElement('div');
  box.className = 'gb-sk-peek';
  box.hidden = true;
  box.setAttribute('aria-hidden', 'true');
  document.body.append(box);
  peek.box = box;
  return box;
}

function hidePeek() {
  if (!peek.box || peek.box.hidden) return;
  clearTimeout(peek.timer);
  // kurz warten: von Zeile zu Zeile soll die Kopie stehen bleiben, nicht flackern
  peek.timer = setTimeout(() => {
    peek.row = null;
    if (peek.box) {
      peek.box.classList.remove('is-shown');
      peek.box.hidden = true;
    }
  }, 160);
}

// Hervorhebung der Skizze auf die Kopie übertragen (gleiche Reihenfolge der [data-sk])
function syncPeek() {
  const { src, svg } = peek;
  svg.classList.toggle('sk-focus', src.classList.contains('sk-focus'));
  const from = src.querySelectorAll('[data-sk]');
  const to = svg.querySelectorAll('[data-sk]');
  to.forEach((el, i) => el.classList.toggle('is-on', !!from[i] && from[i].classList.contains('is-on')));
  liftFocus(svg);
}

function placePeek() {
  const { src, row, box } = peek;
  if (!src || !src.isConnected || !row || !row.isConnected) return false;
  const top = freeTop();
  const bottom = window.innerHeight;
  const r = src.getBoundingClientRect();
  if (visibleShare(r.top, r.bottom, top, bottom) >= PEEK_SHARE) return false;
  const q = row.getBoundingClientRect();
  const side = peekSide((q.top + q.bottom) / 2, top, bottom);
  box.classList.toggle('is-top', side === 'top');
  box.style.setProperty('--peek-top', `${Math.round(top / zoomFactor())}px`);
  sizePeek(bottom - top);
  return true;
}

// Grösse setzen (peekSize); am Handy gilt das Blatt aus dem CSS
function sizePeek(viewH) {
  const { src, row, box, svg } = peek;
  const set = (size) => {
    const z = zoomFactor(); // Masse im Fenster → CSS-Pixel der gezoomten Seite
    box.style.width = size ? `${(size.width + PEEK_PAD_X) / z}px` : '';
    box.style.maxHeight = size ? 'none' : '';
    svg.style.width = size ? `${size.width / z}px` : '';
    svg.style.height = size ? `${size.height / z}px` : '';
    svg.style.maxHeight = size ? 'none' : '';
  };
  if (window.matchMedia && window.matchMedia(PEEK_SHEET).matches) return set(null);
  const vb = svg.viewBox && svg.viewBox.baseVal;
  const vbW = (vb && vb.width) || Number(svg.getAttribute('width'));
  const vbH = (vb && vb.height) || Number(svg.getAttribute('height'));
  const viewW = document.documentElement.clientWidth || window.innerWidth; // ohne Bildlaufleiste, wie die Rechtecke
  const body = row.closest('.sol-body') || src.closest('.sol-body');
  const right = body ? body.getBoundingClientRect().right : viewW;
  return set(peekSize({ vbW, vbH, srcW: src.getBoundingClientRect().width, gutter: viewW - right, viewW, viewH }));
}

function showPeek(src, row) {
  if (!hasDom || !src) return;
  const figure = src.closest('.sol-sk');
  if (!figure || figure.hidden || !figure.offsetParent) return;
  const box = peekBox();
  clearTimeout(peek.timer);
  if (peek.src !== src || !peek.svg || !box.contains(peek.svg)) {
    const step = src.closest('section.sol-step');
    const number = step ? clean((step.querySelector('.sol-num') || {}).textContent) : '';
    const title = step ? titleOf(step) : '';
    box.innerHTML = `<div class="gb-sk-peek-head">${esc(`${number ? `${number}. ` : ''}${title || L('Skizze', 'Sketch')}`)}</div>${cloneIds(src.outerHTML, 'p-')}`;
    peek.svg = box.querySelector('svg');
    peek.svg.classList.remove('sol-sk-svg');
    peek.src = src;
  }
  peek.row = row;
  syncPeek();
  if (!placePeek()) {
    box.classList.remove('is-shown');
    box.hidden = true;
    return;
  }
  box.hidden = false;
  requestAnimationFrame(() => box.classList.add('is-shown'));
}

// Beim Blättern: Kommt die Skizze ins Bild, geht die Kopie weg (und umgekehrt bleibt sie, solange die Zeile gilt)
if (hasDom) {
  window.addEventListener('scroll', () => {
    if (peek.queued || !peek.box || peek.box.hidden) return;
    peek.queued = true;
    requestAnimationFrame(() => {
      peek.queued = false;
      if (peek.box && !peek.box.hidden && !placePeek()) {
        peek.box.classList.remove('is-shown');
        peek.box.hidden = true;
      }
    });
  }, { passive: true });
}

// Tipp mit dem Finger auf einen verknüpften Teil der Skizze: schaltet die Hervorhebung, öffnet nicht das grosse Bild
const isLinkTap = (event) => byFinger() && !!(event.target.closest && event.target.closest('svg [data-sk]'));

// ---------------------------------------------------------------- 6 Skizze gross zeigen

// Grösse der grossen Skizze: so gross wie möglich, höchstens max-fach, mindestens min-fach (dann rollt sie).
// w/h: gezeichnete Grösse (viewBox), viewW/viewH: Fenster, padX/padY: was der Dialog rundherum braucht; min: wie
// gezeichnet, bei vergrösserter Schrift so gross wie bei 100 %
export function zoomSize(w, h, viewW, viewH, { padX = 40, padY = 110, max = 3.4, min = 1 } = {}) {
  if (!(w > 0 && h > 0)) return { k: 1, width: 0, height: 0 };
  const k = Math.max(min, Math.min(max, (viewW - padX) / w, (viewH - padY) / h));
  // passt es ins Fenster, abrunden: Aufgerundet war das Bild 1 px breiter als sein Rahmen und rollte
  const fit = k > min ? Math.floor : Math.round;
  return { k, width: fit(w * k + 1e-6), height: fit(h * k + 1e-6) };
}

// ids im Bild eindeutig halten (Muster, Saum der Beschriftungen): die Kopie bekommt ein Präfix
export const cloneIds = (svgHtml, prefix = 'z-') => String(svgHtml)
  .replace(/\sid="([^"]+)"/g, ` id="${prefix}$1"`)
  .replace(/href="#([^"]+)"/g, `href="#${prefix}$1"`)
  .replace(/url\((?:&quot;)?#([^)&]+)(?:&quot;)?\)/g, `url(#${prefix}$1)`);

let zoomDialog = null;

function openZoom(figure, { byKey = false } = {}) {
  const svg = figure.querySelector(':scope > svg');
  if (!svg || typeof HTMLDialogElement === 'undefined') return;
  if (zoomDialog) zoomDialog.close();
  const box = svg.viewBox && svg.viewBox.baseVal;
  const w = (box && box.width) || Number(svg.getAttribute('width')) || 300;
  const h = (box && box.height) || Number(svg.getAttribute('height')) || 200;
  const z = zoomFactor();
  const narrow = window.innerWidth <= 560; // wie @media in solution-sketch.css, das den Schrift-Zoom nicht mitrechnet
  const size = zoomSize(w, h, window.innerWidth / z, window.innerHeight / z, { ...(narrow ? { padX: 14, padY: 96 } : {}), min: Math.min(1, 1 / z) });
  const step = figure.closest('section.sol-step');
  const number = step ? clean((step.querySelector('.sol-num') || {}).textContent) : '';
  const title = step ? titleOf(step) : '';
  const units = figure.querySelector(':scope > .sol-sk-units');
  const dialog = document.createElement('dialog');
  dialog.className = 'gb-sk-zoom';
  dialog.setAttribute('aria-labelledby', 'gbSkZoomTitle');
  const closeText = L('Schliessen', 'Close');
  // Passt das Bild nur wenig vergrössert ins Fenster (Handy hochkant), gibt es „2×“: doppelt so gross, zum Schieben
  const moreText = L('Doppelt so gross zeigen (mit dem Finger schieben)', 'Show at double size (drag to pan)');
  const more = size.k < 1.5 ? `<button type="button" class="gb-sk-zoom-more" aria-pressed="false" aria-label="${esc(moreText)}" title="${esc(moreText)}">2×</button>` : '';
  dialog.innerHTML = `<div class="gb-sk-zoom-head"><strong id="gbSkZoomTitle">${esc(`${number ? `${number}. ` : ''}${title || L('Skizze', 'Sketch')}`)}</strong>${more}`
    + `<button type="button" class="gb-sk-zoom-close" autofocus aria-label="${esc(closeText)}" title="${esc(closeText)}">✕</button></div>`
    + `<div class="gb-sk-zoom-pic">${cloneIds(svg.outerHTML)}</div>`
    + `<p class="gb-sk-zoom-foot"><span>${esc(units ? units.textContent : '')}</span><span>${esc(L('Antippen oder Esc schliesst', 'Tap or Esc closes'))}</span></p>`;
  const big = dialog.querySelector('.gb-sk-zoom-pic > svg');
  big.setAttribute('width', size.width);
  big.setAttribute('height', size.height);
  big.classList.remove('sol-sk-svg');
  // Die grosse Ansicht beginnt ohne Hervorhebung: Die Kopie nähme sonst den Zustand unter dem Zeiger mit (samt
  // Schleier) und behielte ihn, bis im Dialog etwas anderes hervorgehoben wird
  big.classList.remove('sk-focus');
  big.querySelectorAll('.is-on[data-sk]').forEach((el) => el.classList.remove('is-on'));
  big.querySelectorAll(':scope > .sk-veil, :scope > .sk-lift').forEach((el) => el.remove());
  document.body.append(dialog);
  initSketchLink(dialog);
  dialog.addEventListener('click', (event) => {
    const moreButton = event.target.closest ? event.target.closest('.gb-sk-zoom-more') : null;
    if (moreButton) {
      const on = moreButton.getAttribute('aria-pressed') !== 'true';
      moreButton.setAttribute('aria-pressed', String(on));
      big.setAttribute('width', size.width * (on ? 2 : 1));
      big.setAttribute('height', size.height * (on ? 2 : 1));
      return;
    }
    // verknüpfter Teil: mit dem Finger schaltet der Tipp die Hervorhebung (mit der Maus zeigt sie schon der Zeiger)
    if (byFinger() && linkElement(event.target, dialog)) return;
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    linkStates.delete(dialog.__skLink);
    dialog.remove();
    if (zoomDialog === dialog) zoomDialog = null;
    const back = figure.isConnected && byKey ? figure.querySelector(':scope > .sol-sk-zoom') : null;
    if (back) back.focus();
  });
  zoomDialog = dialog;
  dialog.showModal();
}

// Tipp auf das Bild oder auf den Knopf in seiner Ecke. Einmal je Wurzel.
export function initSketchZoom(root) {
  if (!root || root.__skZoom) return;
  root.__skZoom = true;
  root.addEventListener('click', (event) => {
    const figure = event.target.closest ? event.target.closest('.sol-sk') : null;
    if (!figure || !root.contains(figure) || isLinkTap(event)) return;
    const button = event.target.closest('.sol-sk-zoom');
    // event.detail 0: Knopf mit Enter oder Leertaste – der Fokus kehrt danach dorthin zurück
    openZoom(figure, { byKey: !!button && event.detail === 0 });
  });
}

// ---------------------------------------------------------------- 9 Breite Formeln neben dem Bild

// Eine eingesetzte Formel, die neben der Skizze keinen Platz hat (K_ah mit Zahlen: 414–475 px neben 364 px), rollte
// unsichtbar seitlich – das Ergebnis am Ende fehlte (Fable-Prüfung 06.12.2026). Sie rückt jetzt unter das Bild (volle
// Breite). Was auch dort nicht passt (Handy), zeigt am rechten Rand einen Verlauf, solange rechts noch etwas kommt.
// Ebenso eine Formel, die neben dem Bild schon vor dem ersten „=“ umbrechen muss: „K_ah1“ stand allein auf der Zeile,
// der Bruch auf der nächsten (Fable-Prüfung O5). Rein: Muss der Block unter das Bild? overflow: Inhalt breiter als
// der Kasten, lone: linke Seite allein auf der ersten Zeile, beside: Block beginnt neben dem Bild
export const formulaBelow = ({ overflow, lone = false, beside }) => (!!overflow || !!lone) && !!beside;

// Linke Seite allein: KaTeX legt jeden Abschnitt zwischen zwei Umbruchstellen in ein eigenes .base – beginnt das
// zweite erst unter dem ersten, hat die Zeile direkt vor dem ersten „=“ gebrochen
function loneLeft(el) {
  const html = el.querySelector('.katex-html');
  if (!html) return false;
  const bases = [...html.children].filter((child) => child.classList.contains('base'));
  return bases.length > 1 && bases[1].getBoundingClientRect().top >= bases[0].getBoundingClientRect().bottom - 2;
}
export const formulaMore = (scrollLeft, clientWidth, scrollWidth) => scrollLeft + clientWidth < scrollWidth - 2;

const FORMULA = ':is(.sol-eq, .sol-res)';
const markMore = (el) => el.classList.toggle('sol-more', formulaMore(el.scrollLeft, el.clientWidth, el.scrollWidth));

export function fitFormulas(root) {
  if (!hasDom || !root) return;
  const bodies = root.matches && root.matches('.sol-body') ? [root] : root.querySelectorAll('.sol-body');
  for (const body of bodies) {
    if (!body.offsetParent) continue; // zugeklappt: beim Aufklappen meldet sich der ResizeObserver
    body.querySelectorAll(':scope > .sol-below-sk').forEach((el) => el.classList.remove('sol-below-sk'));
    const sk = body.querySelector(':scope > .sol-sk:not([hidden])');
    const floating = !!sk && getComputedStyle(sk).float !== 'none';
    // mit Aussenabstand unten: Ein Block, der im Rand des Bildes beginnt, ist noch schmal (K_ah1 bei 1400 px, O5)
    const skBottom = floating ? sk.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(sk).marginBottom) || 0) : -Infinity;
    for (const el of body.querySelectorAll(FORMULA)) {
      if (el.closest('.sol-sk')) continue;
      const block = el.closest('.sol-body > *');
      if (floating && block && block !== sk && formulaBelow({ overflow: el.scrollWidth > el.clientWidth + 1, lone: loneLeft(el), beside: block.getBoundingClientRect().top < skBottom - 1 })) {
        block.classList.add('sol-below-sk');
        break; // alles danach steht ohnehin unter dem Bild
      }
    }
    body.querySelectorAll(FORMULA).forEach(markMore);
  }
}

// Einmal je Wurzel: Breite der Schritte beobachten (Aufklappen, Fenster, Zoom) und den Rollhinweis beim Rollen nachführen
const fitWidths = new WeakMap();
let fitObserver = null;
export function initFormulaFit(root) {
  if (!hasDom || !root) return;
  if (!root.__fitFormulas) {
    root.__fitFormulas = true;
    // scroll steigt nicht auf, kommt aber in der Einfangphase an der Wurzel vorbei
    root.addEventListener('scroll', (event) => { if (event.target.matches && event.target.matches(FORMULA)) markMore(event.target); }, { capture: true, passive: true });
    // Skizze ein- oder ausgeblendet: Breite des Schritts gleich, Platz neben dem Bild nicht
    root.addEventListener('click', (event) => {
      const button = event.target.closest ? event.target.closest('.sol-sk-btn') : null;
      const section = button && button.closest('.sol-step');
      if (section) requestAnimationFrame(() => section.querySelectorAll('.sol-body').forEach((body) => fitFormulas(body)));
    });
    // Beim Öffnen mit gespeicherter Eingabe stehen die Formeln, bevor ihre Schrift geladen ist: Mit ihr werden sie breiter,
    // der Kasten nicht. Der Rollhinweis fehlte dann (Änderungsprüfung 20.12.2026)
    if (document.fonts && document.fonts.addEventListener) {
      document.fonts.addEventListener('loadingdone', () => { if (root.isConnected) requestAnimationFrame(() => fitFormulas(root)); });
    }
  }
  if (typeof ResizeObserver === 'undefined') { fitFormulas(root); return; }
  if (!fitObserver) {
    fitObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const width = Math.round(entry.contentRect.width);
        if (!width || fitWidths.get(entry.target) === width) continue; // nur Breite zählt (sonst schaukelte die Höhe)
        fitWidths.set(entry.target, width);
        fitFormulas(entry.target);
      }
    });
  }
  fitObserver.disconnect(); // die Schritte des letzten Aufbaus sind ersetzt
  root.querySelectorAll('.sol-body').forEach((body) => { fitWidths.delete(body); fitObserver.observe(body); });
}

// ---------------------------------------------------------------- Ablauf um einen Neuaufbau

export function beforeRender(box) {
  if (!hasDom || !box) return null;
  const steps = stepsOf(box);
  if (skipRemember) skipRemember = false;
  else steps.forEach((s) => { if (s.foldable) memory.set(s.key, s.open); });
  const before = { anchor: scrollAnchor(steps), results: resultsOf(steps), had: steps.length > 0 };
  // shared/step-list.js vergisst seine Merkliste nach Position; den Zustand stellt afterRender nach Schlüssel her
  resetSteps();
  return before;
}

// nav: Leiste der Abschnitte (oder null), mode: model.mode, flash: geänderte Ergebnisse aufleuchten lassen
export function afterRender(box, before, { nav = null, mode = '', flash: withFlash = false } = {}) {
  if (!hasDom || !box) return;
  const steps = stepsOf(box);
  const fallback = document.documentElement.dataset.solMode !== 'overview';
  const foldable = steps.filter((s) => s.foldable);
  const toggle = new Set(togglesNeeded(foldable, memory, fallback));
  for (const step of foldable) {
    if (!toggle.has(step.key)) continue;
    const button = step.section.querySelector(':scope > h3 > .sol-toggle');
    if (button) button.click();
    step.open = step.section.classList.contains('is-open');
  }
  markVerdicts(steps);
  if (nav) buildPartBar(box, nav, { mode, steps });
  initSketchZoom(box);
  initSketchLink(box);
  initFormulaFit(box);
  if (before) holdScroll(steps, before.anchor);
  if (before && before.had && withFlash) {
    const height = window.innerHeight;
    const targets = [];
    for (const { key, index } of changedResults(before.results, resultsOf(steps))) {
      const section = steps.find((s) => s.key === key).section;
      const inKey = section.querySelectorAll(':scope > .sol-key > .sol-res')[index];
      const inBody = section.querySelectorAll(':scope > .sol-body .sol-res.sol-in-key')[index];
      for (const el of [inKey, inBody]) {
        if (!el || !el.offsetParent) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom > 0 && r.top < height) targets.push(el);
      }
    }
    if (targets.length) flash(targets);
  }
}
