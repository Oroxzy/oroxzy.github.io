// Tasten: spielen ohne Maus. Womit ein Zug beginnt (Figur, Linie, Rochade, auf Englisch auch „take …“ und „the …“), landet im Eingabefeld, auch ohne es vorher anzuklicken;
// alles andere drückt einen Knopf. Darum heissen die Tasten nicht „T“ für Tipp oder „D“ für Drehen: Das sind Turm und Dame.
// Auf Englisch gehört das N dem Springer (Nf3) und das P dem Bauern („pawn e4“): Dort beginnt S eine neue Partie, und mit J wird getanzt.
// Ohne Strg und Alt, denn die gehören dem Browser. Pfeiltasten und Esc stehen in app.js.

import { t, T, isEnglish } from './lang.js';

const NEW = isEnglish() ? 'S' : 'N', PARTY = isEnglish() ? 'J' : 'P';
// die Übersicht (Taste „?“): was auf der Taste steht und was sie tut. top: das Wichtigste, steht gross zuoberst; typed: kein
// Name einer Taste, sondern was man tippt (sieht aus wie im Eingabefeld), danach die Taste then; full: nur, wo es ein Vollbild gibt; voice: nur, wenn jemand spricht (voices.js); {…} im Text: sieht aus wie der goldene Knopf
export const KEYS = T([
  { keys: ['e4', 'Sf3'], typed: true, then: 'Enter', text: 'Zug lostippen, Enter zieht', top: true },
  { keys: ['Leertaste'], text: 'drückt den {goldenen Knopf}', top: true },
  { keys: ['1', '2', '3'], text: 'die Knöpfe der Reihe nach', top: true },
  { keys: ['←', '→'], text: 'Zug zurück und vor' },
  { keys: ['Esc'], text: 'schliessen, Eingabe leeren' },
  { keys: ['W'], text: 'nochmals hören', voice: true },
  { keys: ['M'], text: 'Ton an oder aus' },
  { keys: ['U'], text: 'Brett umdrehen' },
  { keys: ['I'], text: 'Angriff und Deckung zeigen' },
  { keys: [NEW], text: 'neue Partie' },
  { keys: [PARTY], text: 'Party: Figuren tanzen' },
  { keys: ['V'], text: 'Vollbild an oder aus', full: true },
  { keys: ['?'], text: 'diese Übersicht' },
]);
// eine Zeile der Übersicht
export function keyRow({ keys, typed, then, text }) {
  const caps = keys.map((key) => (typed ? `<samp>${key}</samp>` : `<kbd${key.length > 3 ? ' class="wide"' : ''}>${key}</kbd>`)).join(typed ? `<i>${t('oder')}</i>` : '');
  return `<div><dt>${caps}${then ? `<i>${t('dann')}</i><kbd>${then}</kbd>` : ''}</dt><dd>${text.replace(/\{(.+)\}/, '<b class="keys-gold">$1</b>')}</dd></div>`;
}

// Was am Knopf steht, wenn man mit der Maus darauf zeigt (app.js keyHint): die Taste zu einem Knopf der Kopfzeile oder der Stimme
export const HINTS = { newButton: NEW, flipButton: 'U', danceButton: PARTY, fullButton: 'V', soundButton: 'M', gameSay: 'W', lessonSay: 'W', undoButton: '←', redoButton: '→', keysButton: '?' };

const DEEDS = { ' ': 'main', w: 'say', m: 'sound', u: 'flip', i: 'relations', [NEW.toLowerCase()]: 'new', [PARTY.toLowerCase()]: 'dance', v: 'full', '?': 'help' };
// Was tut diese Taste? type: beginnt einen Zug („Sf3“, „e4“, „0-0“, „Rochade“); pick: der wievielte Knopf (ab 0); null: nichts
export function deedOf(key) {
  if (/^[1-9]$/.test(key)) return { deed: 'pick', index: Number(key) - 1 };
  if ((isEnglish() ? /^[a-hklnopqrt0]$/i : /^[a-hklorst0]$/i).test(key)) return { deed: 'type' };
  const deed = DEEDS[key.toLowerCase()];
  return deed ? { deed } : null;
}

// Gehört die Taste dem Feld, in dem man steht? Nicht beim Haken, und nicht im leeren Eingabefeld für Züge: Dort fängt kein Zug mit
// einer Leertaste oder einer 1 an, und nach einem getippten Zug bleibt man darin stehen
export function ownsKeys(target) {
  const field = target.closest?.('input, textarea, select');
  return Boolean(field) && field.type !== 'checkbox' && !(field.id === 'typeInput' && !field.value.trim());
}

// deeds: { main(), pick(index), type(), say(), sound(), flip(), relations(), new(), dance(), full(), help() }; busy(): Ein Fenster will zuerst eine Antwort,
// dann gilt nur, was es zulässt ('pick' oder nichts). main, pick und type geben zurück, ob die Taste damit verbraucht ist
export function initKeys(deeds, busy) {
  // Wer mit Tab auf einen Knopf gegangen ist, drückt mit der Leertaste diesen; nach einem Mausklick steht der Fokus auch noch dort,
  // gemeint ist dann aber der goldene Knopf
  let tabbed = false, swallow = false;
  document.addEventListener('pointerdown', () => { tabbed = false; }, true);
  document.addEventListener('keydown', ({ key }) => { if (key === 'Tab') tabbed = true; }, true);
  document.addEventListener('keyup', (e) => { if (e.key === ' ' && swallow) { swallow = false; e.preventDefault(); } }, true);
  // mit der Maus etwas gewählt: Die Liste gibt den Fokus ab, sonst verstellte „e4“ sie gleich wieder
  document.addEventListener('change', ({ target }) => { if (!tabbed && target.matches('select')) target.blur(); });
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || ownsKeys(e.target)) return;
    const { deed, index } = deedOf(e.key) || {}, only = busy();
    if (!deed || (only !== undefined && only !== deed)) return;
    if (deed === 'main' && tabbed && e.target.closest?.('button, a, summary, input:not(#typeInput)')) return;
    if (e.repeat && deed !== 'type') { e.preventDefault(); return; }
    const done = deeds[deed](index);
    // nichts zu drücken: Im Eingabefeld stünde sonst eine Leertaste oder eine 2, und danach wirkte dort keine Taste mehr
    if (['main', 'pick', 'type'].includes(deed) && !done) { if (deed !== 'type' && e.target.id === 'typeInput') e.preventDefault(); return; }
    if (deed === 'main') swallow = true;
    e.preventDefault();
  });
}
