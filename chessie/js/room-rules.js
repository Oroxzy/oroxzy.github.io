// Regeln des Spielraums für Partien gegen ein Gegenüber über einen Link. Dieselbe Datei nutzen der Dienst (worker/) und die
// App (online.js): Der Dienst entscheidet, die App zeigt nur an, was gehen wird.
import { Chess } from '../vendor/chess.js/chess.js';
import { START_FEN, fromUci } from './game.js';

// Raumcode im Link (#partie-…): 8 Zeichen ohne die leicht verwechselbaren i, l, o, 0 und 1
export const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const CODE = /^[a-hjkmnp-z2-9]{8}$/;
// geheimer Schlüssel eines Platzes: bleibt im Browser (localStorage) und holt nach einem Neuladen dieselbe Farbe zurück
export const TOKEN = /^[A-Za-z0-9]{24}$/;
export const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export const emptyGame = () => ({ startFen: START_FEN, moves: [], seats: { w: null, b: null }, resigned: null });

// Welche Farbe bekommt dieser Schlüssel? Der Erste wählt (wish), der Zweite nimmt den freien Platz; null: der Raum ist voll
export function seatFor(game, token, wish) {
  for (const color of ['w', 'b']) if (game.seats[color] === token) return color;
  if (!game.seats.w && !game.seats.b) return wish === 'b' ? 'b' : 'w';
  if (!game.seats.w) return 'w';
  if (!game.seats.b) return 'b';
  return null;
}

// Stellung nach allen Zügen
export function positionOf(game) {
  const chess = new Chess(game.startFen);
  for (const uci of game.moves) chess.move(fromUci(uci));
  return chess;
}

export const finished = (game, chess = positionOf(game)) => Boolean(game.resigned) || chess.isGameOver();

// Darf color den Zug uci spielen? null heisst ja, sonst der Grund. n: so viele Züge kannte der Absender (gegen doppelte
// oder veraltete Nachrichten)
export function checkMove(game, color, uci, n) {
  if (!game.seats.w || !game.seats.b) return 'alone';
  if (typeof uci !== 'string' || !UCI.test(uci)) return 'form';
  if (n !== game.moves.length) return 'stale';
  const chess = positionOf(game);
  if (finished(game, chess)) return 'over';
  if (chess.turn() !== color) return 'turn';
  try { chess.move(fromUci(uci)); } catch { return 'illegal'; }
  return null;
}

// Aufgeben geht, solange die Partie läuft und beide da sind
export const canResign = (game) => Boolean(game.seats.w && game.seats.b) && !finished(game);
