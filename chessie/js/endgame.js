// Gewonnene Endspiele zu Ende bringen: Wann droht ein Remis, wann irrt man ziellos umher, und welcher Zug bringt das Matt
// näher? Rein, ohne DOM; geprüft in tests-endgame.js. Die Tafel dazu macht app.js („Gewonnenes Endspiel“).
import { Chess } from '../vendor/chess.js/chess.js';
import { VALUE, winChance } from './judge.js';
import { fromUci } from './game.js';
import { MATING, NEAR_DRAW, WHY, rescuePhrase } from './phrases.js';

export const AIMLESS = 6;                    // so viele eigene Züge ohne Fortschritt, dann bietet Chessie Hilfe an
const CLEAR = 90;                            // Gewinnchance (%), ab der ein Remis weh tut
const LEAD = 5;                              // ein Turm mehr
const other = (color) => (color === 'w' ? 'b' : 'w');
const turnOf = (fen) => fen.split(' ')[1];
const distance = (a, b) => Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(a[1] - b[1]));
const pieces = (fen) => [...fen.split(' ')[0]].filter((sign) => /[a-z]/i.test(sign)).map((sign) => ({ type: sign.toLowerCase(), color: sign === sign.toLowerCase() ? 'b' : 'w' }));

// so viele Bauern ist color im Vorteil
export const leadOf = (fen, color) => pieces(fen).reduce((sum, piece) => sum + (piece.type === 'k' ? 0 : piece.color === color ? VALUE[piece.type] : -VALUE[piece.type]), 0);

// Steht die Seite am Zug klar auf Gewinn? line: Stockfishs bester Zug; ist er noch nicht da, zählen die Figuren
export const winning = (fen, line) => (line ? winChance(line) > CLEAR : leadOf(fen, turnOf(fen)) >= LEAD);

// Endet die Partie mit diesem Zug remis? chess: die Partie mit ihren Zügen (für die Wiederholung); 'stalemate',
// 'repetition' oder null
export function drawnBy(chess, uci) {
  chess.move(fromUci(uci));
  const kind = chess.isStalemate() ? 'stalemate' : !chess.isCheckmate() && chess.isThreefoldRepetition() ? 'repetition' : null;
  chess.undo();
  return kind;
}

// zum wievielten Mal steht die Stellung nach cursor Zügen auf dem Brett? fens: alle Stellungen der Partie
const place = (fen) => fen.split(' ').slice(0, 4).join(' ');
export const times = (fens, cursor) => fens.slice(0, cursor + 1).filter((fen) => place(fen) === place(fens[cursor])).length;

// Ein Remis kommt näher: { text, say } oder null. Die Stimme sagt den Satz zur 50-Züge-Regel nur einmal, beim vierzigsten
export function nearDraw(fens, cursor) {
  if (times(fens, cursor) === 2) return { text: NEAR_DRAW.twice, say: [NEAR_DRAW.twice] };
  const quiet = Math.floor(fens[cursor].split(' ')[4] / 2);
  return quiet >= 40 && quiet < 50 ? { text: NEAR_DRAW.fifty.replace('40', quiet), say: quiet === 40 ? [NEAR_DRAW.fifty] : [] } : null;
}

// Der Gegner hat nur noch König (und Bauern), und man selbst hat Dame oder Turm zum Mattsetzen
export function canMate(fen, color) {
  const all = pieces(fen);
  return all.every((piece) => piece.color === color || 'kp'.includes(piece.type)) && all.some((piece) => piece.color === color && 'qr'.includes(piece.type)) && leadOf(fen, color) >= LEAD;
}

// Irrt man ziellos umher? away: Züge bis zum Matt vor jedem eigenen Zug, seit man so mattsetzen könnte, zuletzt jetzt; 0 oder
// undefined, wenn Stockfish keins gemeldet hat. Ja, wenn das Matt in den letzten AIMLESS Zügen nicht näher gekommen ist oder
// es schon länger dauert, als es gegen die beste Verteidigung müsste: mit Dame oder zwei Türmen 10 Züge, mit einem Turm 16
export function stuck(away, fen, color) {
  const now = away.at(-1), then = away.slice(0, -AIMLESS).findLast((n) => n > 0), heavy = pieces(fen).filter((piece) => piece.color === color && 'qr'.includes(piece.type));
  return (now > 0 && then > 0 && now >= then) || away.length > (heavy.length > 1 || heavy[0]?.type === 'q' ? 10 : 16);
}

// Felder, die der König von color erreichen könnte, solange nichts anderes zieht (samt seinem eigenen). Felder mit
// einer Figur zählen nicht: Kommt er einem Turm zu nahe, geht der weg
export function roomOf(fen, color) {
  const chess = new Chess(fen, { skipValidation: true }), [king] = chess.findPiece({ type: 'k', color }), seen = new Set([king]), open = [king];
  chess.remove(king);                                       // er wirft sonst selbst einen Schatten auf die Felder hinter sich
  while (open.length) {
    const at = open.pop();
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) {
      const file = at.charCodeAt(0) + x, rank = Number(at[1]) + y, to = String.fromCharCode(file) + rank;
      if (file < 97 || file > 104 || rank < 1 || rank > 8 || seen.has(to) || chess.get(to) || chess.isAttacked(to, other(color))) continue;
      seen.add(to);
      open.push(to);
    }
  }
  return [...seen];
}
const onEdge = (squares) => ['1', '8', 'a', 'h'].some((edge) => squares.every((square) => square.includes(edge)));
const toEdge = (square) => Math.min(square.charCodeAt(0) - 97, 104 - square.charCodeAt(0), square[1] - 1, 8 - square[1]);

// Warum bringt der Zug das Matt näher? { kind, text, say } mit einem Grund, den man auf dem Brett nachprüfen kann, oder null
export function mateReason(fen, uci) {
  const chess = new Chess(fen), us = chess.turn(), them = other(us), before = roomOf(fen, them), risky = chess.isAttacked(uci.slice(0, 2), them);
  const [mine] = chess.findPiece({ type: 'k', color: us }), [king] = chess.findPiece({ type: 'k', color: them });
  const move = chess.move(fromUci(uci)), after = roomOf(chess.fen(), them), replies = chess.moves({ verbose: true });
  const told = (kind, text) => ({ kind, text, say: [text] });
  if (chess.isCheckmate()) return told('mate', WHY.mate);
  // schlagen und umwandeln erklärt explainMove besser; kann der Gegner etwas schlagen, stimmt keiner dieser Gründe
  if (move.captured || move.promotion || replies.some(({ captured }) => captured)) return null;
  if (onEdge(after) && !onEdge(before)) return told('edge', MATING.edge);
  if (move.piece === 'k' && distance(move.to, king) < distance(mine, king)) return told('king', MATING.king);
  // sitzt er schon am Rand fest, zählt ein Feld mehr oder weniger nicht
  if (after.length < before.length && !onEdge(before)) return told('room', MATING.room);
  const only = replies.every(({ piece }) => piece === 'k');
  if (chess.inCheck() && only && replies.every(({ to }) => toEdge(to) < toEdge(king))) return told('drive', MATING.drive);
  if (risky && move.piece !== 'k' && !chess.isAttacked(move.to, them)) return told('rescue', rescuePhrase(move.piece));
  if (move.piece === 'k') return told('help', WHY.king);
  return only && !chess.inCheck() && after.length <= before.length ? told('wait', MATING.wait) : null;
}

// Der Zug, den die Tafel zeigt: unter den gleich schnellen Wegen zum Matt der, den man am besten versteht. Sieht Stockfish noch
// kein Matt (langsames Handy), dann unter den fast gleich guten Zügen der, nach dem der König am wenigsten Platz hat und die
// Könige am nächsten beisammen stehen; sonst irrt der Turm umher
function looseness(fen, uci) {
  const chess = new Chess(fen), us = chess.turn(), them = other(us);
  chess.move(fromUci(uci));
  if (chess.moves({ verbose: true }).some(({ captured }) => captured)) return Infinity;
  return roomOf(chess.fen(), them).length + 4 * distance(chess.findPiece({ type: 'k', color: us })[0], chess.findPiece({ type: 'k', color: them })[0]);
}
const CLEARER = ['mate', 'edge', 'king', 'room', 'drive', 'rescue', 'help', 'wait'];
export function towardsMate(fen, lines) {
  const rank = (line) => { const at = CLEARER.indexOf(mateReason(fen, line.pv[0])?.kind); return at < 0 ? CLEARER.length : at; };
  const mate = lines[0]?.mate > 0, same = lines.filter((line) => (mate ? line.mate === lines[0].mate : line.cp > lines[0].cp - 100));
  return same.map((line) => [mate ? rank(line) : looseness(fen, line.pv[0]), line]).sort((a, b) => a[0] - b[0])[0]?.[1] || null;
}
