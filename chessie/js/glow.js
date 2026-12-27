// Goldenes Leuchten für „hier geht es weiter“ (Aussehen: chessie.css .glow). Der einzige Ort, der entscheidet, was neben dem
// Brett leuchtet: Jede Stelle meldet ihren Wunsch mit glow(), es leuchtet höchstens eine, die erste aus SPOTS. Gefahr (Schach,
// Drohung) zeigt das Brett selbst, sie leuchtet hier nicht.
//   lesson  „Weiter“ in den Lektionen, sobald es weitergehen kann
//   coach   Hauptknopf der Erklärtafel, solange das Brett auf einen Knopf wartet
//   invite  „Einladung senden“, bis das Gegenüber da ist
//   fresh   „Neu“, wenn die Partie zu Ende und das Schlussfenster zu ist
//   opening Knopf zur Eröffnung (opening-field.js): zuhinterst, alles andere geht vor
export const SPOTS = ['lesson', 'coach', 'invite', 'fresh', 'opening'];

const wishes = new Map();     // Stelle → { spot, element, key, ready, used, since }
let lit = null, shown = null; // Wunsch und Element, die gerade leuchten
let heard = () => {};

// listener(spot): genau einmal, wenn ein neues Leuchten beginnt (für den Klang)
export const onGlow = (listener) => { heard = listener; };
export const glowing = () => lit?.spot || '';

// element: null, wenn dort nichts (mehr) wichtig ist; key: wofür es leuchtet. Bleibt er gleich, läuft das Leuchten im Takt
// weiter, auch auf einem neu gezeichneten Knopf, und ein benutzter Knopf bleibt dunkel; after: Versprechen, erst danach
// beginnt es (die Stimme redet aus)
export function glow(spot, element, { key = '', after = null } = {}) {
  const old = wishes.get(spot);
  if (!element) wishes.delete(spot);
  else if (old?.key === key) old.element = element;
  else {
    const wish = { spot, element, key, ready: !after, used: false, since: 0 };
    wishes.set(spot, wish);
    after?.then(() => { wish.ready = true; settle(); });
  }
  settle();
}

// die Stelle ist benutzt: Sie leuchtet erst bei einem neuen key wieder
export function glowUsed(target) {
  if (!shown?.contains(target)) return;
  lit.used = true;
  settle();
}
if (typeof document !== 'undefined') document.addEventListener('click', ({ target }) => glowUsed(target), true);

function settle() {
  const next = SPOTS.map((spot) => wishes.get(spot)).find((wish) => wish?.ready && !wish.used) || null;
  if (next === lit && (next?.element || null) === shown) return;
  shown?.classList.remove('glow');
  lit = next;
  shown = next?.element || null;
  if (!next) return;
  const fresh = !next.since, now = performance.now();
  if (fresh) next.since = now;
  // ein neu gezeichneter Knopf steigt mitten im Takt ein statt von vorn
  shown.style.setProperty('--glow-t', `${Math.round(next.since - now)}ms`);
  shown.classList.add('glow');
  if (fresh) heard(next.spot);
}
