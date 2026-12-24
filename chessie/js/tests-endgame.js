// Tests zu endgame.js; läuft in tests-core.js mit
import { Chess } from '../vendor/chess.js/chess.js';
import { AIMLESS, canMate, drawnBy, leadOf, mateReason, nearDraw, roomOf, stuck, times, towardsMate, winning } from './endgame.js';
import { coachSteps } from './coach.js';
import { MATING, NEAR_DRAW, WHY } from './phrases.js';
import { replay } from './game.js';

export function endgameTests(check) {
  const drawn = (fen, uci) => drawnBy(new Chess(fen), uci);
  const PATT = [['7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', 'g1g6'], ['k7/8/1K6/8/8/8/8/2Q5 w - - 0 1', 'c1c7'], ['k7/8/K7/8/8/8/8/2R5 w - - 0 1', 'c1b1'], ['4k3/4P3/8/3K4/8/8/8/8 w - - 0 1', 'd5e6'], ['k7/p7/P7/8/8/8/8/2Q1K3 w - - 0 1', 'c1c7']];
  check('Patt-Warnung: fünf Stellungen', PATT.map(([fen, uci]) => drawn(fen, uci)), PATT.map(() => 'stalemate'));
  check('Patt-Warnung: Matt und ruhige Züge bleiben ohne Frage', [drawn('6k1/1R6/8/8/8/8/R7/6K1 w - - 2 2', 'a2a8'), drawn(PATT[0][0], 'g1g5'), drawn(PATT[2][0], 'c1c8')], [null, null, null]);
  const F = '6k1/1R6/8/8/8/8/R7/6K1 w - - 2 2', round = ['a2a3', 'g8f8', 'a3a2', 'f8g8'], game = (n) => replay({ startFen: F, moves: [...Array(n)].flatMap(() => round) });
  check('Wiederholung: erst der Zug zum dritten Mal', [drawnBy(replay({ startFen: F, moves: round }), 'a2a3'), drawnBy(replay({ startFen: F, moves: [...round, ...round.slice(0, 1), ...round.slice(1, 2)] }), 'a3a2'), drawnBy(replay({ startFen: F, moves: [...round, 'a2a3', 'g8f8', 'a3a2', 'f8e8', 'a2a3', 'e8f8'] }), 'a3a2')], [null, null, 'repetition']);
  const untouched = game(1), before = untouched.fen();
  drawnBy(untouched, 'a2a3');
  check('Rückfrage lässt die Partie, wie sie ist', untouched.fen(), before);
  const chess = new Chess(F), fens = [F];
  for (const uci of round) { chess.move({ from: uci.slice(0, 2), to: uci.slice(2) }); fens.push(chess.fen()); }
  check('Zweimal dieselbe Stellung', [times(fens, 3), times(fens, 4), nearDraw(fens, 3), nearDraw(fens, 4)], [1, 2, null, { text: NEAR_DRAW.twice, say: [NEAR_DRAW.twice] }]);
  const clock = (n) => nearDraw([`8/8/8/4k3/8/8/8/3QK3 w - - ${n} 60`], 0);
  check('50 Züge: gesprochen nur beim vierzigsten', [clock(78), clock(80).say, clock(90)], [null, [NEAR_DRAW.fifty], { text: NEAR_DRAW.fifty.replace('40', 45), say: [] }]);
  check('Klar auf Gewinn: Stockfish vor Figuren', [winning(F, { cp: 0 }), winning(F, { mate: 3 }), winning(F, { cp: 700 }), winning(F), winning('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')], [false, true, true, true, false]);
  check('Vorsprung', [leadOf(F, 'w'), leadOf(F, 'b')], [10, -10]);
  check('Mattsetzen: wann es darum geht', [canMate(F, 'w'), canMate(F, 'b'), canMate('4k3/4p3/8/8/8/8/8/3QK3 w - - 0 1', 'w'), canMate('4k3/4n3/8/8/8/8/8/3QK3 w - - 0 1', 'w'), canMate('4k3/8/8/8/8/8/8/2BNK3 w - - 0 1', 'w'), canMate('4k3/pppp4/8/8/8/8/8/3RK3 w - - 0 1', 'w')], [true, false, true, false, false, false]);
  const aimless = (n, ...away) => stuck([...Array(n).fill(undefined), ...away], '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', 'w');
  check('Ziellos: nach sechs Zügen ohne Fortschritt', [aimless(0, 1, 1, 1, 1, 1, 1), aimless(0, 1, 1, 1, 1, 1, 1, 1), aimless(0, 9, 8, 7, 6, 5, 4, 3), aimless(0, 5, undefined, 9, 9, 9, 9, 6), aimless(10), aimless(11)], [false, true, false, true, false, true]);
  check('Ziellos: mit nur einem Turm länger Geduld', [16, 17].map((n) => stuck(Array(n).fill(undefined), '8/8/8/4k3/8/8/8/3RK3 w - - 0 1', 'w')), [false, true]);
  check('Schon sechs Züge', AIMLESS, 6);
  check('Platz des Königs', [roomOf('7k/8/8/8/8/8/6R1/K7 b - - 0 1', 'b').sort(), roomOf('4k3/7R/8/8/4K3/8/8/8 b - - 0 1', 'b').length], [['h3', 'h4', 'h5', 'h6', 'h7', 'h8'], 7]);
  const why = (fen, uci) => mateReason(fen, uci)?.text;
  check('Mattsetzen: Gründe', [
    why(F, 'a2a8'), why('4k3/8/8/8/4K3/8/8/7R w - - 0 1', 'h1h7'), why('4k3/7R/8/8/4K3/8/8/8 w - - 0 1', 'e4e5'), why('8/8/8/4k3/8/8/8/R3K3 w - - 0 1', 'a1a4'), why('8/8/3k4/R7/3K4/8/8/8 w - - 0 1', 'a5a6'),
    why('8/8/8/4k3/3R4/8/8/K7 w - - 0 1', 'd4d1'), why('3k4/7R/3K4/8/8/8/8/8 w - - 0 1', 'h7g7'), why('4k3/7R/8/4K3/8/8/8/8 w - - 0 1', 'e5d5'), why('8/1k6/8/2K5/8/4R3/8/8 w - - 0 1', 'e3e7'), why('8/8/6K1/8/8/8/k7/3R4 w - - 0 1', 'd1e1'),
  ], [WHY.mate, MATING.edge, MATING.king, MATING.room, MATING.room, 'Denn dein Turm ist bedroht, und dort steht er sicher.', MATING.wait, WHY.king, MATING.drive, undefined]);
  check('Mattsetzen: der verständlichere von zwei gleich schnellen Wegen', [
    towardsMate('4k3/7R/8/8/4K3/8/8/8 w - - 0 1', [{ mate: 5, pv: ['h7g7'] }, { mate: 5, pv: ['e4e5'] }, { mate: 6, pv: ['e4d5'] }]).pv[0], towardsMate('4k3/7R/8/8/4K3/8/8/8 w - - 0 1', [{ cp: 900, pv: ['h7g7'] }, { cp: 900, pv: ['e4e5'] }]).pv[0], towardsMate(F, [])], ['e4e5', 'e4e5', null]);
  const slip = { grade: 'blunder', uci: 'b1c3', san: 'Sc3', before: '', after: '', reply: 'f6h5', reason: { san: 'Sxh5', text: 'Der gegnerische Springer schlägt deine Dame.', say: [], phrase: [] } };
  check('Vorher und jetzt: nur beim Patzer mit anderem Wort', [['Ausgeglichen', 'Chessie steht auf Gewinn'], ['Ausgeglichen', 'Ausgeglichen'], undefined].map((shift) => coachSteps({ ...slip, shift })[1].shift), ['Vorher: Ausgeglichen. Jetzt: Chessie steht auf Gewinn.', undefined, undefined]);
  check('Vorher und jetzt: nicht doppelt', coachSteps({ ...slip, shift: ['a', 'b'], reason: { ...slip.reason, text: '', note: { text: 'Vorher konntest du gewinnen.', say: [] } } })[1].shift, undefined);
}
