// Lösungsweg als Übersicht: pro Schritt eine Zeile mit Titel links und Ergebnis direkt daneben; die
// Rechnung klappt per Klick auf. In der Stufe „Übersicht“ sind alle Schritte zu (alle Ergebnisse auf einen
// Blick), in „Prüfung“ und „Erklärt“ offen (shared/ui-prefs.js). Was man selbst auf- oder zuklappt, bleibt
// beim Neuaufbau erhalten, bis die Stufe wechselt.
//
// Die Überschrift bleibt eine echte Überschrift (Bildschirmleser finden die Schritte in der Überschriftenliste); der
// Knopf zum Auf- und Zuklappen steckt in ihr (<h3><button aria-expanded>…</button></h3>, Prüfrunde 2: SC2-18, BS2-7,
// FW2-17, TB2-18). Fachwerker und TrigoBro können enhanceSteps() so übernehmen.
//
// enhanceSteps() ordnet jede <section class="sol-step"> nach dem Rendern um:
//   h3 > button.sol-toggle  ·  div.sol-key (Ergebnis: .sol-res und Prüfzeilen; ohne Ergebnis die Formeln)  ·  div.sol-body (Rechnung)

import { t } from './i18n.js';

const chosen = new Map(); // Schlüssel (Container:Schritt) → vom Nutzer gewählt: offen oder zu
const lastOpen = new Map(); // je Container (#solution, #designSteps): zuletzt offen oder zu
let onToggle = null;

function setOpen(section, open) {
  section.classList.toggle('is-open', open);
  const toggleButton = section.querySelector(':scope > h3 > .sol-toggle');
  if (toggleButton) toggleButton.setAttribute('aria-expanded', String(open));
}

function toggle(section) {
  const open = !section.classList.contains('is-open');
  chosen.set(section.dataset.stepKey, open);
  setOpen(section, open);
  if (onToggle) onToggle();
}

function buildStep(section, key, open) {
  const head = section.querySelector(':scope > h3');
  if (!head) return;
  section.classList.add('sol-acc');
  section.dataset.stepKey = key;
  const keyBox = document.createElement('div');
  keyBox.className = 'sol-key';
  // Ergebnisse stehen zweimal: als Kopie in der Ergebnisspalte neben dem Titel und an ihrer Stelle in der
  // Rechnung (dort .sol-in-key). Übersicht und Erklärt blenden sie in der Rechnung aus; der Prüfungsmodus
  // zeigt nur die Rechnung – so stehen die Ergebnisse dort in derselben Reihenfolge wie auf dem Blatt.
  const toKey = (elements) => elements.forEach((element) => {
    keyBox.append(element.cloneNode(true));
    element.classList.add('sol-in-key');
  });
  const results = [...section.querySelectorAll('.sol-res, .d-check-line')];
  if (results.length) toKey(results);
  else {
    // ohne eigenes Ergebnis: kurze Schritte zeigen ihre Formeln, lange die letzte Zeile (auch Formeln neben
    // einer Querschnittsskizze, .d-sec-main)
    const eqs = [...section.querySelectorAll(':scope > .sol-eq, :scope > .d-sec-wrap > .d-sec-main > .sol-eq')];
    if (eqs.length <= 2) toKey(eqs);
    else {
      // Kopie der letzten Zeile: nur im zugeklappten Zustand (aufgeklappt steht sie in der Rechnung)
      const copy = eqs[eqs.length - 1].cloneNode(true);
      copy.classList.add('sol-key-clone');
      keyBox.append(copy);
    }
  }
  const body = document.createElement('div');
  body.className = 'sol-body';
  body.append(...[...section.childNodes].filter((node) => node !== head));
  section.append(keyBox, body);
  if (![...body.children].some((child) => !child.classList.contains('sol-in-key'))) {
    section.classList.add('sol-flat');
    body.remove();
    return;
  }
  const chev = document.createElement('span');
  chev.className = 'sol-chev';
  chev.setAttribute('aria-hidden', 'true');
  // Inhalt der Überschrift (Nummer, Titel, grauer Hinweis) in einen Knopf; Enter und Leertaste kann er von sich aus
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sol-toggle';
  button.title = t('Rechnung auf- oder zuklappen');
  // Knöpfe und Links in der Überschrift bleiben ausserhalb (kein Knopf im Knopf)
  const inner = [...head.childNodes].filter((node) => !(node.nodeType === 1 && node.matches('button, a, input, select, label')));
  button.append(chev, ...inner);
  head.prepend(button);
  button.addEventListener('click', () => toggle(section));
  setOpen(section, chosen.has(key) ? chosen.get(key) : open);
}

// root: #solution oder #designSteps. Nach jedem Neuaufbau aufrufen; schon umgebaute Schritte bleiben.
// open: Schritte offen oder zu; ohne Angabe nach der Stufe auf <html data-sol-mode> (Übersicht zu, Prüfung
// und Erklärt offen, shared/ui-prefs.js), sonst nach explain.
export function enhanceSteps(root, { explain, open, changed } = {}) {
  if (!root) return;
  const mode = typeof document !== 'undefined' ? document.documentElement.dataset.solMode : null;
  const isOpen = !!(open ?? (mode ? mode !== 'overview' : explain));
  // Stufe gewechselt: selbst Auf- und Zugeklapptes vergessen und auch schon umgebaute Schritte umstellen
  // (der Inhalt ist dann oft gleich und wird nicht neu aufgebaut)
  const switched = lastOpen.has(root.id) && lastOpen.get(root.id) !== isOpen;
  if (switched) [...chosen.keys()].filter((key) => key.startsWith(`${root.id}:`)).forEach((key) => chosen.delete(key));
  lastOpen.set(root.id, isOpen);
  onToggle = changed || onToggle;
  [...root.querySelectorAll('section.sol-step')].forEach((section, i) => {
    if (!section.classList.contains('sol-acc')) buildStep(section, `${root.id}:${i}`, isOpen);
    else if (switched && !section.classList.contains('sol-flat')) setOpen(section, isOpen);
  });
  if (onToggle) onToggle();
}

// Neues System (Beispiel, Neu, Öffnen, Rückgängig): selbst Auf- und Zugeklapptes vergessen
export function resetSteps() {
  chosen.clear();
}

function allSteps() {
  return [...document.querySelectorAll('section.sol-step.sol-acc:not(.sol-flat)')];
}

// Zustand für den Knopf „Alle aufklappen / Alle zuklappen“
export function anyClosed() {
  return allSteps().some((s) => !s.classList.contains('is-open'));
}

export function setAllSteps(open) {
  for (const s of allSteps()) {
    chosen.set(s.dataset.stepKey, open);
    setOpen(s, open);
  }
  if (onToggle) onToggle();
}
