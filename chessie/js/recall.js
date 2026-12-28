// Die Stelle von letztem Mal: Wann bietet Chessie sie an, und wann ist sie gelöst? Rein, ohne DOM; geprüft in tests-recall.js.
// Angeboten wird sie beim Start der ersten Partie an einem neuen Tag (Wahl des Nutzers, 25.12.2026), nie verlangt: Wer einfach
// zieht, hat abgelehnt. Die Stelle selbst wählt das Heft (notebook.js noteSpot, spotOf).
import { Chess } from '../vendor/chess.js/chess.js';
import { spotOf } from './notebook.js';
import { isEnglish } from './lang.js';

export const DAYS = 14;         // älter wird nichts mehr angeboten
export const LEAST = 5;         // so viele Gewinnprozente muss der Zug gekostet haben, sonst war die Partie schon entschieden (Matt in 1 zählt immer)
const day = (ms) => { const at = new Date(ms); return at.getFullYear() * 10000 + at.getMonth() * 100 + at.getDate(); };
const move = (chess, uci) => { try { return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return null; } };

// Passt die Stelle zu ihrer Stellung? Was im Speicher steht, kann alt oder verändert sein: Beide Züge müssen erlaubt sein, ein
// verpasstes Matt muss wirklich eines sein. Ergebnis: { color, played, better } mit Zügen von chess.js (verbose) oder null
export function sound({ fen, uci, better, theme }) {
  const after = (text) => { const chess = new Chess(fen), done = move(chess, text); return done && { done, mate: chess.isCheckmate() }; };
  let played, best;
  try { played = after(uci); best = after(better); } catch { return null; }
  if (!played || !best || uci === better || played.mate || (theme === 'missed' && !best.mate)) return null;
  return { color: played.done.color, played: played.done, better: best.done };
}

// Was bietet Chessie jetzt an? games: die Partien im Heft, now: ms, current: die Partie, die gerade offen ist (0: keine).
// { id, spot, color, played, better } oder null. Nur aus der letzten Partie, nie am selben Kalendertag wie sie, höchstens eine Frage
// je Tag, jede Stelle einmal (asked: wann gefragt und beantwortet)
export function recall(games, { now, current = 0 }) {
  if (games.some(({ spots = [] }) => spots.some(({ asked }) => asked && day(asked) === day(now)))) return null;
  const game = games.filter(({ id }) => id !== current).at(-1), spot = game && spotOf(game);
  if (!spot || spot.asked) return null;
  const last = Math.max(game.id, spot.when);
  if (last > now || day(last) === day(now) || now - last > DAYS * 86400000) return null;
  if (spot.loss < LEAST && spot.theme !== 'missed') return null;
  const moves = sound(spot);
  // was Chessie damals sagte (why), steht im Heft in der Sprache von damals: In der anderen lässt sie es weg
  return moves && { id: game.id, spot: Boolean(spot.en) === isEnglish() ? spot : { ...spot, why: undefined }, ...moves };
}

// Der Nutzer hat geantwortet, mit einem Knopf oder mit seinem ersten Zug: Diese Stelle kommt nicht wieder. result: 'no' (abgelehnt),
// 'solved' (gefunden), 'shown' (Chessie hat den Zug gezeigt), 'left' (mittendrin zurück). Nur fürs Heft, der Nutzer sieht keine Zählung
export function answer(game, { fen, now, result }) {
  const spot = game.spots?.find((one) => one.fen === fen);
  if (spot) Object.assign(spot, { asked: now, result });
}

// Was ist von einem Zug an dieser Stelle zu halten, ohne zu rechnen? 'better' der gemerkte bessere, 'mate' jedes Matt, 'same' der Zug
// von damals (wird nie neu beurteilt), 'illegal', sonst '': Dann entscheidet dasselbe Urteil wie in der Partie (hielte Chessie an?)
export function verdict({ fen, uci: played, better }, uci) {
  const chess = new Chess(fen);
  if (!move(chess, uci)) return 'illegal';
  return uci === better ? 'better' : chess.isCheckmate() ? 'mate' : uci === played ? 'same' : '';
}
