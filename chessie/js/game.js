// Partie als Text für Link und Speicher: z=e2e4.e7e5 und, wenn nicht die Grundstellung, fen=…
import { Chess, DEFAULT_POSITION } from '../vendor/chess.js/chess.js';

export const START_FEN = DEFAULT_POSITION;
export const uciOf = (move) => move.from + move.to + (move.promotion || '');
export const fromUci = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

// Anfangsstellung prüfen. Stockfish stürzt bei Stellungen ab, die es im Schach nicht geben kann; darum wirft die Funktion,
// wenn die Seite, die nicht am Zug ist, im Schach steht oder zu viele Figuren da sind. Rochaderechte ohne Turm fallen weg
export function cleanStart(fen) {
  const chess = new Chess(fen), turn = chess.turn(), waiting = turn === 'w' ? 'b' : 'w';
  if (chess.attackers(chess.findPiece({ type: 'k', color: waiting })[0], turn).length) throw new Error('Der Gegner steht im Schach');
  const pieces = chess.board().flat().filter(Boolean);
  for (const color of 'wb') {
    const own = pieces.filter((p) => p.color === color);
    if (own.length > 16 || own.filter((p) => p.type === 'p').length > 8) throw new Error('Zu viele Figuren');
  }
  const stands = (square, type, color) => { const p = chess.get(square); return p?.type === type && p.color === color; };
  const parts = chess.fen().split(' ');
  parts[2] = [...parts[2]].filter((right) => {
    const color = right === right.toUpperCase() ? 'w' : 'b', rank = color === 'w' ? 1 : 8;
    return right !== '-' && stands(`e${rank}`, 'k', color) && stands(`${right.toLowerCase() === 'k' ? 'h' : 'a'}${rank}`, 'r', color);
  }).join('') || '-';
  return parts.join(' ');
}

// Partie nachspielen; wirft bei einer ungültigen Stellung oder einem unerlaubten Zug
export function replay({ startFen = START_FEN, moves = [] }, count = moves.length) {
  const chess = new Chess(startFen);
  for (const uci of moves.slice(0, count)) chess.move(fromUci(uci));
  return chess;
}

export function encodeGame({ startFen, moves }) {
  const params = new URLSearchParams();
  if (startFen !== START_FEN) params.set('fen', startFen);
  params.set('z', moves.join('.'));
  return params.toString();
}

// null bei einem kaputten Link. Bricht der Link mitten in der Partie ab, zählt sie bis zum letzten ganzen Zug (cut: true)
export function decodeGame(text) {
  const params = new URLSearchParams(text);
  if (!params.has('z') && !params.has('fen')) return null;
  const game = { startFen: params.get('fen') || START_FEN, moves: (params.get('z') || '').split('.').filter(Boolean) };
  try { game.startFen = cleanStart(game.startFen); } catch { return null; }
  const chess = new Chess(game.startFen);
  let whole = 0;
  try { for (const uci of game.moves) { chess.move(fromUci(uci)); whole++; } } catch { /* ab hier unbrauchbar */ }
  if (whole === game.moves.length) return game;
  return whole ? { ...game, moves: game.moves.slice(0, whole), cut: true } : null;
}

// FEN oder PGN aus einem Textfeld; null, wenn beides nicht passt
export function readPosition(text) {
  const input = text.trim();
  if (!input) return null;
  try { return { startFen: cleanStart(input), moves: [] }; } catch { /* dann vielleicht PGN */ }
  try {
    const chess = new Chess();
    chess.loadPgn(input);
    const moves = chess.history({ verbose: true });
    if (!moves.length) return null;
    const game = { startFen: cleanStart(moves[0].before), moves: moves.map(uciOf) };
    replay(game);
    return game;
  } catch { return null; }
}
