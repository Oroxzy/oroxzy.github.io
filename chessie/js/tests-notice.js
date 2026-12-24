// Tests zu notice.js; läuft in tests-core.js mit
import { Chess } from '../vendor/chess.js/chess.js';
import { resultOf, eventOf, countGrades } from './notice.js';

export function noticeTests(check) {
  const play = (color) => ({ mode: 'play', color });
  const mate = new Chess('r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4');
  check('Fenster: Sieg', [resultOf(mate, play('w')).kind, resultOf(mate, play('w')).word], ['win', 'Schachmatt']);
  check('Fenster: Niederlage', resultOf(mate, play('b')).title, 'Niederlage');
  check('Fenster: Matt in der Analyse', resultOf(mate, { mode: 'analyse', color: 'w' }).word, 'Weiss gewinnt');
  check('Fenster: läuft noch', resultOf(new Chess(), play('w')), null);
  check('Fenster: Patt', resultOf(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), play('w')).word, 'Unentschieden: Patt');
  check('Fenster: zu wenig Material', resultOf(new Chess('7k/8/6K1/8/8/8/8/8 b - - 0 1'), play('w')).word, 'Unentschieden: zu wenig Material');
  const again = new Chess();
  for (const san of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) again.move(san);
  check('Fenster: dreimal dieselbe Stellung', resultOf(again, play('w')).word, 'Unentschieden: Stellungswiederholung');
  check('Fenster: 50 Züge', resultOf(new Chess('7k/8/6K1/8/8/8/8/R7 b - - 100 80'), play('w')).word, 'Unentschieden: 50-Züge-Regel');
  const event = (fen, move, view = play('w')) => { const c = new Chess(fen); const m = c.move(move); return eventOf(m, c, view)?.title ?? null; };
  check('Einblendung: kurze Rochade', event('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'O-O'), 'Kurze Rochade');
  check('Einblendung: lange Rochade', event('4k3/8/8/8/8/8/8/R3K3 w Q - 0 1', 'O-O-O'), 'Lange Rochade');
  check('Einblendung: en passant', event('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'exd6'), 'En passant');
  check('Einblendung: Umwandlung', event('8/P6k/8/8/8/8/6P1/K7 w - - 0 1', 'a8=N'), 'Umwandlung');
  check('Einblendung: Schach', event('4k3/8/8/8/8/8/8/R5K1 w - - 0 1', 'Ra8+'), 'Schach!');
  check('Einblendung: gewöhnlicher Zug', event('4k3/8/8/8/8/8/8/R5K1 w - - 0 1', 'Ra7'), null);
  check('Einblendung: Matt hat ein eigenes Fenster', event('7k/8/6K1/8/8/8/8/R7 w - - 0 1', 'Ra8#'), null);
  const grades = { 0: { grade: 'best' }, 1: { grade: 'blunder' }, 2: { grade: 'mistake' }, 4: { grade: 'found' }, 6: { grade: 'inaccuracy' }, 8: { grade: 'missed' }, 10: { grade: 'good' } };
  check('eigene Züge zählen: Ungenaues und verpasste Chancen sind keine Fehler', countGrades(grades, 11, (index) => index % 2 === 0), { moves: 6, good: 3, loose: 2, mistakes: 1, blunders: 0 });
  check('eigene Züge als Schwarz', countGrades(grades, 5, (index) => index % 2 === 1), { moves: 2, good: 0, loose: 0, mistakes: 0, blunders: 1 });
}
