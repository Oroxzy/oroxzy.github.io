// Tanz auf Knopfdruck: Die Figuren tanzen rund zehn Sekunden im Takt der Musik und stehen danach wieder genau auf ihrem
// Feld. Alles hier ist rein (ohne DOM) und in tests-dance.js geprüft: Wer wann welche Haltung hat, hängt nur vom Schlag
// ab, darum sitzt der Tanz von selbst im Takt. Abgespielt wird in board.js (dance), gezeichnet in board-pixel.js (dancePose),
// die Musik kommt aus sound.js (music).
//
// Nichts blitzt, auch für Menschen mit Epilepsie: Jede Figur nimmt genau auf dem Schlag eine neue Haltung ein und bleibt
// bis zum nächsten Schlag so stehen, Bild für Bild wie im Daumenkino. Zwischen zwei Schlägen ändert sich auf dem Brett
// nichts. Bei höchstens 180 Schlägen je Minute wechselt darum keine Stelle öfter als dreimal je Sekunde die Helligkeit,
// auch nicht beim Überschlag. Nichts leuchtet auf, der Takt kommt allein aus der Bewegung.
import { ANIM, homeFacing } from './units.js';

// Das Stück (web/sounds, gerechnet von tools/tanz-musik.mjs): bpm Schläge je Minute; beats Schläge bis zum Schlussschlag;
// drop: ab diesem Schlag läuft der volle Beat, vorher wippen die Figuren nur; rests: [von, bis] Schläge mittendrin ohne
// Trommel; tail: so viele Schläge klingt es aus. Schlag n liegt genau bei n · 60 / bpm Sekunden.
export const TRACK = { file: 'tanz.mp3', gain: 0.5, bpm: 180, beats: 32, drop: 8, rests: [], tail: 4 };
export const MAX_BPM = 180;        // schneller darf kein Stück sein: sonst wären es mehr als drei Wechsel je Sekunde
export const SPINNERS = 5;         // so viele Figuren drehen sich höchstens zur selben Zeit
const REACH = 0.16;                // so weit (in Feldern) tanzt eine Figur höchstens von ihrem Feld weg
const [RUN, UP, SWING, SWAY] = ANIM.jubel;      // Anlauf, hoch, Schwung hin, Schwung her
const ROLL = 3, TWIRL = 4;         // Schläge: Überschlag (drei gedrehte Bilder, dann wieder aufrecht), Drehen um sich selbst

export const danceSeconds = (track = TRACK) => ((track.beats + track.tail) * 60) / track.bpm;

// Hüter des Takts: Aus der Uhr der Musik (beat, in Schlägen) und der Uhr der Seite (now, in ms) wird die Nummer des
// Schlags, den die Figuren zeigen. Sie geht nie zurück, und zwischen zwei Wechseln liegen mindestens MIN_GAP Schläge –
// auch wenn die Uhr der Musik springt (der Browser schätzt laufend neu, wie spät man den Ton hört) oder der Rechner
// ruckelt. So bleibt es bei höchstens einem Wechsel je Schlag; ist der Tanz einmal hintennach, holt er Schlag um Schlag
// wieder auf. Vor dem ersten Schlag stehen die Figuren still, da gibt es nichts aufzuhalten.
export const MIN_GAP = 0.9;
export function beatKeeper(track = TRACK) {
  const gap = (MIN_GAP * 60000) / track.bpm;
  let shown = -Infinity, changed = -Infinity;
  return (beat, now) => {
    const n = Math.floor(beat);
    if (n > shown && (shown < 0 || now - changed >= gap)) { shown = n; changed = now; }
    return shown;
  };
}
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// Abschnitte mit vollem Beat: [von, bis] in Schlägen. Die letzten zwei Schläge gehören dem Schluss (Anlauf und Sprung)
export function wildParts(track = TRACK) {
  const parts = [];
  let from = track.drop;
  for (const [start, end] of track.rests) { if (start > from) parts.push([from, start]); from = end; }
  if (track.beats - 2 > from) parts.push([from, track.beats - 2]);
  return parts;
}

// Wer tanzt wie: pieces [{ square, type, color }] → [{ square, type, home, side, off, spins }]. home: Blickrichtung in
// Ruhe; side: Weiss und Schwarz tanzen spiegelbildlich; off: 0 | 1, Nachbarn tanzen um einen Schlag versetzt (springt
// die eine Figur hoch, landet die daneben), so stampft auf jedem Schlag das halbe Brett; spins: zufällige Drehungen
// [{ at, len, kind, dir }] in Schlägen – 'roll' überschlägt sich Viertel um Viertel, 'twirl' dreht sich um sich selbst.
// seed: bei jedem Drücken ein anderer, damit sich jedes Mal andere Figuren drehen
export function dancePlan(pieces, { seed = 1, flipped = false, track = TRACK } = {}) {
  const rnd = random(seed), pick = (count) => Math.floor(rnd() * count);
  const cast = pieces.map(({ square, type, color }) => ({ square, type, home: homeFacing(color, flipped), side: color === 'w' ? 1 : -1, off: (square.charCodeAt(0) + Number(square[1])) % 2, spins: [] }));
  for (const [from, to] of wildParts(track)) {
    for (let bar = from; bar + 1 <= to; bar += 4) {
      const free = cast.map((_, i) => i), many = Math.min(SPINNERS, Math.max(1, Math.round(cast.length / 5)), free.length);
      for (let k = 0; k < many; k++) {
        const unit = cast[free.splice(pick(free.length), 1)[0]];
        // Turm und Dame überschlagen sich nur: Die Dame dreht sich ohnehin, der Turm ist rundum gleich
        const kind = unit.type === 'r' || unit.type === 'q' ? 'roll' : rnd() < 0.5 ? 'roll' : 'twirl', dir = rnd() < 0.5 ? 1 : -1;
        const len = kind === 'roll' ? ROLL : TWIRL, room = Math.min(bar + 4, to) - bar - len;
        if (room < 0) continue;                                              // der letzte Takt ist zu kurz dafür
        unit.spins.push({ at: bar + pick(room + 1), len, kind, dir });
      }
    }
  }
  return cast;
}

// Haltung einer Figur im Schlag beat. unit: Eintrag aus dancePlan. Ergebnis:
//   x, y   Weg vom eigenen Feld in Feldern;  lift   Höhe über dem Boden in Feldern
//   frame  Bild aus units.js oder null (Ruhebild);  face   Blickrichtung 1 | −1
//   turn   Vierteldrehungen 0…3 (Überschlag);  thud   setzt in diesem Schlag schwer auf (etwas Staub)
// Die Haltung hängt nur vom ganzen Schlag ab (Bruchteile zählen nicht): Gewechselt wird genau auf dem Schlag.
// Vor dem ersten und nach dem letzten Schlag steht die Figur genau auf ihrem Feld.
export function danceAt(type, beat, track, unit) {
  const still = { x: 0, y: 0, lift: 0, frame: null, face: unit.home, turn: 0, thud: false };
  if (!(beat >= 0) || beat >= track.beats + track.tail) return still;
  const n = Math.floor(beat), last = track.beats, { side, home, off = 0 } = unit;
  // Schluss: in die Knie, alle springen gemeinsam, landen genau auf dem Schlussschlag und recken zwei Schläge die Waffe
  if (n >= last) return n < last + 2 ? { ...still, frame: UP, thud: type !== 'p' && n === last } : still;
  if (n === last - 1) return { ...still, frame: UP, lift: 0.5 };
  if (n === last - 2) return { ...still, frame: RUN };
  const part = wildParts(track).find(([from, to]) => n >= from && n < to);
  if (!part) {
    // ohne Trommel: im Takt wippen, auf dem letzten Schlag davor in die Knie
    if (wildParts(track).some(([from]) => n === from - 1)) return { ...still, frame: RUN };
    return (n + off) % 2 ? { ...still, frame: ANIM.idle[1], lift: 0.04 } : { ...still, frame: ANIM.idle[0] };
  }
  const m = n - part[0] + off, k = m % 4, odd = k % 2 === 1, pose = { ...still };
  if (type === 'p') {
    // Hakken: Sprung mit Tritt zur Seite, Aufstampfen in der Mitte, dasselbe zur anderen Seite
    Object.assign(pose, odd ? { frame: ANIM.walk[k] } : { x: side * (k ? -0.12 : 0.12), lift: 0.16, frame: ANIM.walk[k] }, { face: home * (k < 2 ? 1 : -1) });
  } else if (type === 'n') {
    // Bocksprünge: steigen, hoher Satz auf die andere Seite, dort steigen, hoher Satz zurück
    Object.assign(pose, odd
      ? { lift: 0.4, frame: ANIM.walk[k === 1 ? 0 : 2] }
      : { x: side * (k ? 0.14 : -0.14), lift: 0.04, frame: UP, thud: k === 2 }, { face: side * (k < 2 ? 1 : -1) });
  } else if (type === 'b') {
    // schwingt den Stab und rückt dazu Schlag für Schlag im Viereck
    const [cx, cy] = [[1, 0], [0, -1], [-1, 0], [0, 1]][k];
    Object.assign(pose, { x: side * 0.15 * cx, y: 0.08 * cy, lift: odd ? 0 : 0.08, frame: odd ? SWAY : SWING, face: home * (Math.floor(m / 4) % 2 ? -1 : 1) });
  } else if (type === 'r') {
    // der Schwere: ein Sprung, ein Aufstampfen, dann lässt er das Banner nach beiden Seiten wehen
    Object.assign(pose, [{ lift: 0.14, frame: UP }, { frame: SWING, thud: true }, { x: side * 0.04, frame: SWAY }, { x: side * -0.04, frame: SWING }][k]);
  } else if (type === 'q') {
    // schwebt in vier Schritten im Kreis und dreht sich mit jedem Schlag um
    const [cx, cy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][k];
    Object.assign(pose, { x: side * REACH * cx, y: 0.07 * cy, lift: odd ? 0.24 : 0.18, frame: odd ? SWING : UP, face: home * (odd ? -1 : 1) });
  } else {
    // der König hüpft am höchsten, das Schwert zum Himmel
    Object.assign(pose, odd ? { frame: RUN } : { lift: 0.24, frame: UP }, { face: home * (k < 2 ? 1 : -1) });
  }
  // zufällige Drehung: auch sie Schlag für Schlag
  const spin = unit.spins.find(({ at, len }) => n >= at && n < at + len);
  if (spin) {
    const q = n - spin.at;
    if (spin.kind === 'roll') Object.assign(pose, { x: 0, y: 0, lift: 0.3, frame: UP, face: home, turn: spin.dir > 0 ? q + 1 : ROLL - q, thud: false });
    else Object.assign(pose, { x: 0, y: 0, lift: 0.14, frame: UP, face: home * (q % 2 ? 1 : -1), thud: false });
  }
  return pose;
}

// zum Prüfen: weiter weg tanzt keine Figur, höher springt keine
export const LIMITS = { reach: REACH + 0.005, lift: 0.5 };
