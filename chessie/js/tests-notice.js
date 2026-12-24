// Tests zu notice.js; läuft in tests-core.js mit
import { Chess } from '../vendor/chess.js/chess.js';
import { signCorners } from './why-show.js';
import { resultOf, eventOf, countGrades, eventPlace, closingNote } from './notice.js';
import { CLOSING, closingText, allPhrases } from './phrases.js';
import { THEMES } from './notebook.js';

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
  check('Einblendung: oben oder unten, weg vom Geschehen', [[0], [7], [3], [4], [7, 6, 2], []].map((rows) => eventPlace(rows)), ['low', '', 'low', '', '', '']);
  check('Einblendung: läge sie oben wie unten auf einem der Felder, steht sie in der Mitte', [[6, 0, 7], [7, 7, 2, 7]].map((rows) => [eventPlace(rows), eventPlace(rows, true)]), [['mid', 'mid'], ['', 'mid']]);
  // [Feld x, Blick, Figur] → der bessere Platz: Mitte des Bretts, linker Rand, rechter Rand
  check('Urteilszeichen: im Rücken der Figur, am Rand davor, beim Springer immer im Rücken', [[400, 1, 'p'], [400, -1, 'q'], [0, 1, 'p'], [0, 1, 'n'], [0, -1, 'b'], [700, 1, 'r'], [700, -1, 'r'], [700, -1, 'n'], [700, 0, undefined]].map((where) => signCorners(...where)[0]), [407, 493, 93, 28, 93, 707, 707, 772, 772]);
  // ---------- Gedanke am Schluss ----------
  const taught = Object.keys(THEMES).filter((theme) => THEMES[theme].lesson);
  check('Schluss: zu jedem Thema mit Lektion gibt es Satz und Lob, zu keinem anderen', [CLOSING.again, CLOSING.praise].map((table) => Object.keys(table)), [taught, taught]);
  check('Schluss: ab zweimal zählt diese Partie, sonst die letzten', [closingText({ kind: 'again', theme: 'piece', times: 3, all: 7 }), closingText({ kind: 'again', theme: 'piece', times: 1, all: 4 })], ['In dieser Partie konnte Chessie dir dreimal eine Figur wegnehmen.', 'In deinen letzten Partien konnte Chessie dir viermal eine Figur wegnehmen.']);
  check('Schluss: mehr als fünfmal ohne genaue Zahl; ein Fachwort wird erklärt', [closingText({ kind: 'again', theme: 'missed', times: 6, all: 6 }), closingText({ kind: 'again', theme: 'fork', times: 2, all: 2 })], ['In dieser Partie hast du mehr als fünfmal ein Matt übersehen, das ganz nah war.', 'In dieser Partie ging es zweimal um eine Gabel. Das ist ein Angriff auf zwei Figuren zugleich.']);
  const texts = taught.flatMap((theme) => [closingText({ kind: 'again', theme, times: 2, all: 2 }), closingText({ kind: 'praise', theme })]);
  check('Schluss: höchstens zwei Sätze, das Lob beginnt mit „Diesmal“, nie „fehlerfrei“, kein ß', [texts.filter((text) => text.split(/[.!?] /).length > 2 || /fehlerfrei|ß/.test(text)), taught.filter((theme) => !CLOSING.praise[theme].startsWith('Diesmal '))], [[], []]);
  check('Schluss: Hinweis auf zurückgenommene Züge, nur wo kein Fachwort erklärt wird', ['piece', 'fork'].map((theme) => closingText({ kind: 'again', theme, times: 2, all: 2, undone: true })), ['In dieser Partie konnte Chessie dir zweimal eine Figur wegnehmen. Zurückgenommene Züge zählen mit.', 'In dieser Partie ging es zweimal um eine Gabel. Das ist ein Angriff auf zwei Figuren zugleich.']);
  check('Schluss: nur zu lesen, darum (noch) nicht bei den Aufnahmen', allPhrases().filter(({ text }) => texts.includes(text)), []);
  check('Schluss: mit Lektion zum Thema; ohne Gedanke nichts', [closingNote({ kind: 'again', theme: 'mated', times: 2, all: 2 }).lesson, closingNote(null)], ['mattbilder', null]);
  check('Schluss: Lob ohne Lektion', closingNote({ kind: 'praise', theme: 'piece' }), { kind: 'praise', text: CLOSING.praise.piece });
  check('eigene Züge als Schwarz', countGrades(grades, 5, (index) => index % 2 === 1), { moves: 2, good: 0, loose: 0, mistakes: 0, blunders: 1 });
}
