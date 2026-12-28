// Die Stimmen, unter denen man wählen kann; die erste ist die Vorgabe. label: so heisst sie in der Auswahl;
// folder: Aufnahmen samt manifest.json; hello: damit stellt sich die Stimme vor, sobald man sie wählt. Womit ElevenLabs
// sie spricht, steht unter demselben id in tools/stimme.json
import { isEnglish } from './lang.js';

const GERMAN = [
  // hiess bis 21.12.2026 „Alter Oswald“; id und Ordner bleiben, damit gespeicherte Wahl und Aufnahmen weiter gelten
  { id: 'oswald', name: 'Magnus', label: 'Grossmeister Magnus', folder: 'voice/de-oswald/', hello: 'Hallo, ich bin Grossmeister Magnus.' },
  // Lady Victoria steht seit 27.12.2026 auf Wunsch des Nutzers nicht mehr zur Wahl. Ihre Aufnahmen (voice/de/) und ihr Eintrag in
  // tools/stimme.json bleiben. Zurückholen: diese Zeile wieder einsetzen und nachholen, was tools/stimme-texte.mjs dann als offen meldet
  // { id: 'victoria', name: 'Victoria', label: 'Lady Victoria', folder: 'voice/de/', hello: 'Hallo, ich bin Lady Victoria.' },
  { id: 'anna', name: 'Anna', label: 'Prinzessin Anna', folder: 'voice/de-anna/', hello: 'Hallo, ich bin Prinzessin Anna.' },
];
// WAITING: Stimmen, für die alles bereit ist ausser den Aufnahmen; nur die Werkzeuge kennen sie. Sind alle Sätze vertont: Zeile
// nach ENGLISH verschieben, dann CHESSIE_LANG=en node tools/vorfuehrung.mjs und node tools/run-tests.mjs (meldet, was noch fehlt)
const ENGLISH = [
  { id: 'nathaniel', name: 'Nathaniel', label: 'Nathaniel', folder: 'voice/en-nathaniel/', hello: 'Hello, I\'m Nathaniel.' },
];
const WAITING_ENGLISH = [];
export const VOICES = isEnglish() ? ENGLISH : GERMAN;
export const WAITING = isEnglish() ? WAITING_ENGLISH : [];
