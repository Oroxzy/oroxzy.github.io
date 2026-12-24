// Warum geht dieser Zug nicht? Wer die Regeln erst lernt, soll nicht raten müssen, wenn eine Figur stehen bleibt. Rein, ohne
// DOM; geprüft in tests-core.js, die Sätze stehen in phrases.js (REFUSE, HOW_IT_MOVES).
import { Chess } from '../vendor/chess.js/chess.js';

const FILES = 'abcdefgh';
const at = (square) => [FILES.indexOf(square[0]), Number(square[1])];

// Käme die Figur so ans Ziel, wenn es den König nicht gäbe? 'ok' | 'blocked' (etwas steht im Weg) | 'castle' (König zwei
// Felder zur Seite) | 'shape' (so zieht sie nicht)
function reach(chess, from, to) {
  const { type, color } = chess.get(from), [x1, y1] = at(from), [x2, y2] = at(to), dx = x2 - x1, dy = y2 - y1, ax = Math.abs(dx), ay = Math.abs(dy), goal = chess.get(to);
  const free = () => { const sx = Math.sign(dx), sy = Math.sign(dy); for (let i = 1; i < Math.max(ax, ay); i++) if (chess.get(FILES[x1 + i * sx] + (y1 + i * sy))) return false; return true; };
  const mine = goal?.color === color ? 'blocked' : 'ok';
  if (type === 'n') return ax * ay === 2 ? mine : 'shape';
  if (type === 'k') {
    if (Math.max(ax, ay) === 1) return mine;
    if (from !== (color === 'w' ? 'e1' : 'e8') || dy || ax !== 2) return 'shape';
    return (dx > 0 ? ['f', 'g'] : ['d', 'c', 'b']).some((file) => chess.get(file + from[1])) ? 'blocked' : 'castle';
  }
  if (type === 'p') {
    const step = color === 'w' ? 1 : -1;
    // (en passant: Das Feld ist leer, der Bauer daneben fällt)
    if (ax === 1 && dy === step) return goal ? mine : to === chess.fen({ forceEnpassantSquare: true }).split(' ')[3] ? 'ok' : 'shape';
    if (dx || !(dy === step || (dy === 2 * step && y1 === (color === 'w' ? 2 : 7)))) return 'shape';
    return goal || !free() ? 'blocked' : 'ok';
  }
  const straight = !dx || !dy, slanted = ax === ay;
  if (!(type === 'r' ? straight : type === 'b' ? slanted : straight || slanted)) return 'shape';
  return free() ? mine : 'blocked';
}

// Warum geht diese Rochade nicht? Genannt wird die Bedingung, die hier fehlt, nicht alle zusammen
function castling(chess, from, to) {
  const color = chess.turn(), row = from[1], short = to[0] === 'g', corner = chess.get((short ? 'h' : 'a') + row);
  if (corner?.type !== 'r' || corner.color !== color) return 'shape';
  if (!chess.getCastlingRights(color)[short ? 'k' : 'q']) return 'castleMoved';
  if (chess.inCheck()) return 'castleCheck';
  if (reach(chess, from, to) === 'blocked') return 'castleBlocked';
  return chess.isAttacked((short ? 'f' : 'd') + row, color === 'w' ? 'b' : 'w') ? 'castlePath' : 'exposed';
}

// Das Brett nach dem Zug, ob er erlaubt ist oder nicht
function placed(chess, from, to) {
  const board = new Chess(chess.fen(), { skipValidation: true }), piece = board.remove(from);
  board.remove(to);
  board.put(piece, to);
  return board;
}

// Wehrte der Zug das Schach ab, wenn die Figur nicht selbst den König vor einem anderen schützte?
function rescues(chess, from, to) {
  const us = chess.turn(), them = us === 'w' ? 'b' : 'w', king = chess.findPiece({ type: 'k', color: us })[0], after = placed(chess, from, to).attackers(king, them);
  return !chess.attackers(king, them).some((by) => after.includes(by));
}

// 'check' | 'exposed' | 'blocked' | 'castle…' | 'shape', oder null, wenn der Zug geht oder die Figur nicht am Zug ist
export function whyNot(chess, from, to) {
  const piece = chess.get(from);
  if (!piece || piece.color !== chess.turn() || from === to || chess.moves({ square: from, verbose: true }).some((move) => move.to === to)) return null;
  const how = reach(chess, from, to), castle = piece.type === 'k' && Math.abs(at(to)[0] - at(from)[0]) === 2 && how !== 'shape' ? castling(chess, from, to) : null;
  if (chess.inCheck() && castle) return castle === 'castleCheck' ? castle : 'check';
  // der König will sich ja retten: Dann zählt, warum er nicht auf dieses Feld darf
  if (chess.inCheck() && piece.type !== 'k') return how === 'ok' && rescues(chess, from, to) ? 'exposed' : 'check';
  if (castle) return castle;
  // darf die Figur gar nirgends hin, weil sie den König schützt, dann ist das der Grund und nicht ihre Gangart
  return how === 'ok' || (piece.type !== 'k' && whyIdle(chess, from) === 'exposed') ? 'exposed' : how;
}

// Was das Brett dazu zeigt: Von by geht ein Strahl zu square. shut: Dorthin (oder darüber) dürfte der König nicht, das Feld
// bekommt ein Kreuz; sonst steht dort der eigene König. null: Dazu gibt es nichts zu zeigen. Ohne to: Die Figur hat gar keinen Zug
export function guardOf(chess, from, to, why) {
  const us = chess.turn(), them = us === 'w' ? 'b' : 'w', king = chess.findPiece({ type: 'k', color: us })[0];
  const hit = (board, square, shut) => { const by = board.attackers(square, them)[0]; return by ? { square, by, shut } : null; };
  if (['check', 'helpless', 'castleCheck'].includes(why)) return hit(chess, king, false);
  if (why === 'castlePath') return hit(chess, (to[0] === 'g' ? 'f' : 'd') + from[1], true);
  if (why !== 'exposed') return null;
  const board = new Chess(chess.fen(), { skipValidation: true }), piece = board.remove(from);
  if (piece.type !== 'k') return (to && hit(placed(chess, from, to), king, false)) || hit(board, king, false);
  return to ? hit(placed(chess, from, to), to, true) : null;
}

// Eine Figur ohne erlaubten Zug: 'check' (im Schach hilft sie nicht), 'helpless' (der König selbst kann nicht ausweichen)
// oder 'exposed' (sie schützt den König), sonst null (sie steht nur eingeklemmt)
export function whyIdle(chess, square) {
  const piece = chess.get(square);
  if (!piece || piece.color !== chess.turn() || chess.isGameOver() || chess.moves({ square }).length) return null;
  if (chess.inCheck()) return piece.type === 'k' ? 'helpless' : 'check';
  return FILES.split('').some((file) => [1, 2, 3, 4, 5, 6, 7, 8].some((rank) => file + rank !== square && reach(chess, square, file + rank) === 'ok')) ? 'exposed' : null;
}
