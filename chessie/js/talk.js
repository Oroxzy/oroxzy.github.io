// Der gesprochene Kommentar zur Partie. Was zum selben Zug gehört, kommt hintereinander; mit dem nächsten eigenen Zug
// (quiet) ist alles Alte erledigt. Welche Bausteine es gibt, steht in phrases.js, gespielt werden sie in voice.js.
import { say, follow, hush, windDown, isOn } from './voice.js';
import { Variety } from './variety.js';

const STORE = 'chessie-heard';
const OFTEN = 3;              // so oft kommt eine Erklärung ausführlich, danach nur noch das Fachwort

let round = 0;                // zählt die Abschnitte; tell() für einen früheren Abschnitt verfällt
let said = [];                // alles, was in diesem Abschnitt gesagt wurde (für „Nochmals hören“)
let changed = () => {};
const visit = new Set();      // in diesem Besuch schon erklärt
let tale = null;              // { busy(), stop() }: die Erzählung zur Eröffnung, die nur auf Klick läuft (opening-field.js)

export const onTalk = (listener) => { changed = listener; };
export const talkRound = () => round;
export const told = (texts) => texts.some((text) => said.includes(text));
export const variety = new Variety();      // was in dieser Partie schon zu hören war
export const anythingSaid = () => said.length > 0;
// Die Erzählung redet nie über eine Ansage: quiet() und jede Ansage, die zählt, beenden sie; was verfallen darf (Lob, Name der
// Eröffnung), bleibt weg, solange sie läuft
export const onTale = (teller) => { tale = teller; };

// gently: den laufenden Satz noch ausreden lassen
export function quiet(gently = false) {
  round++;
  said = [];
  tale?.stop();
  if (gently) windDown(); else hush();
  changed();
}

// Es geht weiter (der Gegner zieht): Was noch nicht angefangen hat und nicht gleich drankommt, wäre bald veraltet
export const hurry = (soon = 0) => windDown(soon);

// texts: Bausteine (Leeres fällt weg); pause: Sekunden Vorrang für einen Klang; from: Abschnitt, zu dem sie gehören;
// late: Kommt es so viele Sekunden zu spät (ein Lob, ein Eröffnungsname), bleibt es weg
export function tell(texts, pause = 0.2, from = round, late = Infinity) {
  const list = [texts].flat().filter(Boolean);
  if (from !== round || !list.length || said.join('|').includes(list.join('|'))) return;
  if (tale?.busy()) { if (late < Infinity) return; tale.stop(); }
  said.push(...list);
  changed();
  // vor dem ersten Klick in die Seite bleibt es still, statt dass später alles auf einmal losgeht
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  if (isOn()) variety.note(list);
  follow(list, pause, late, () => { if (from === round) { said = said.filter((text) => !list.includes(text)); changed(); } });
}

export const again = () => { tale?.stop(); say(said); };

// Soll diese Erklärung jetzt ausführlich kommen? Einmal je Besuch und insgesamt höchstens OFTEN Mal
export function isNew(text) {
  if (!isOn() || visit.has(text)) return false;
  visit.add(text);
  let counts = {};
  try { counts = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* dann von vorn zählen */ }
  if ((counts[text] || 0) >= OFTEN) return false;
  counts[text] = (counts[text] || 0) + 1;
  try { localStorage.setItem(STORE, JSON.stringify(counts)); } catch { /* ohne Speicher: je Besuch einmal */ }
  return true;
}
