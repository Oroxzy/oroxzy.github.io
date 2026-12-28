// Tests zu why.js; läuft in tests-core.js mit
import { Chess } from '../vendor/chess.js/chess.js';
import { whyOver, between } from './why.js';

export function whyTests(check, voiced) {
  const why = (fen, view = { mode: 'play', color: 'w' }) => whyOver(new Chess(fen), view);
  const texts = (fen, view) => why(fen, view).steps.map(({ text }) => text);
  const SCHOLAR = 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4';
  check('Auflösung: läuft noch', why('4k3/8/8/8/8/8/8/R3K3 w - - 0 1'), null);
  check('Auflösung: Schäfermatt', texts(SCHOLAR), ['Deine Dame auf f7 greift den gegnerischen König an.', 'Deine Dame auf f7 bewacht e7.', 'Auf d8, f8 und d7 stehen seine eigenen Figuren im Weg.', 'Der König darf die Dame nicht schlagen, weil dein Läufer auf c4 sie beschützt.', 'Zwischen der Dame und dem König ist kein Feld frei.', 'Kein Weg führt aus dem Schach. Darum hast du gewonnen!']);
  check('Auflösung: Grundreihenmatt als Verlierer', texts('3R2k1/5ppp/8/8/8/8/8/6K1 b - - 0 1', { mode: 'play', color: 'b' }), ['Der gegnerische Turm auf d8 greift deinen König an.', 'Der gegnerische Turm auf d8 bewacht f8 und h8.', 'Auf f7, g7 und h7 stehen deine eigenen Figuren im Weg.', 'Keine Figur kommt an den Turm heran.', 'Keine Figur kommt auf e8 oder f8.', 'Kein Weg führt aus dem Schach. Darum hat Chessie gewonnen.']);
  check('Auflösung: ersticktes Matt in der Analyse', texts('6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1', { mode: 'analyse', color: 'w' }), ['Der weisse Springer auf f7 greift den schwarzen König an.', 'Auf g8, g7 und h7 stehen seine eigenen Figuren im Weg.', 'Keine Figur kommt an den Springer heran.', 'Das nützt nichts, denn ein Springer springt über alles hinweg.', 'Kein Weg führt aus dem Schach. Darum gewinnt Weiss.']);
  check('Auflösung: gefesselte Figur hilft nicht', texts('r1bqkb1r/pp1npppp/2pN1n2/8/3P4/8/PPP1QPPP/R1B1KBNR b KQkq - 1 6')[2], 'Eine Figur käme an den Springer heran, darf aber nicht. Der gegnerische Bauer auf e7 ist gefesselt und darf nicht weg.');
  check('Auflösung: zwei gefesselte Figuren, also Mehrzahl', texts('kr5R/p7/1NP5/8/8/8/8/R5K1 b - - 0 1')[3], 'Andere Figuren kämen an den Springer heran, dürfen aber nicht. Der gegnerische Turm auf b8 und der gegnerische Bauer auf a7 sind gefesselt und dürfen nicht weg.');
  check('Auflösung: Doppelschach', texts('3rkr2/3p1p2/5N2/8/8/8/8/4R1K1 b - - 0 1'), ['Dein Springer auf f6 und dein Turm auf e1 greifen den gegnerischen König gleichzeitig an.', 'Dein Turm auf e1 bewacht e7.', 'Auf d8, f8, d7 und f7 stehen seine eigenen Figuren im Weg.', 'Das hilft immer nur gegen einen der beiden Angreifer, nie gegen zwei auf einmal.', 'Kein Weg führt aus dem Schach. Darum hast du gewonnen!']);
  check('Auflösung: Patt', texts('7k/8/5KQ1/p7/P7/8/8/8 b - - 0 1'), ['Niemand greift den gegnerischen König an, also ist es kein Matt.', 'Deine Dame auf g6 bewacht g8, g7 und h7.', 'Auch der gegnerische Bauer auf a5 kann nicht ziehen.', 'Kein erlaubter Zug, aber auch kein Schach. Darum gewinnt niemand.']);
  check('Auflösung: Felder dazwischen', [between('a8', 'd8'), between('h4', 'e1'), between('b1', 'c3'), between('a1', 'a2')], [['b8', 'c8'], ['g3', 'f2'], [], []]);
  // vorgeführt steht da, was die Stimme sagt, höchstens mit einem Zusatz nur zum Lesen; die Felder leuchten auf dem Brett
  const told = (fen, view) => why(fen, view).steps.map((step) => [step.told.startsWith(step.say.join(' ')), step.told.slice(step.say.join(' ').length).trim()]);
  const PINNED = 'r1bqkb1r/pp1npppp/2pN1n2/8/3P4/8/PPP1QPPP/R1B1KBNR b KQkq - 1 6';
  check('Auflösung: beim Vorführen die Worte der Stimme, dazu höchstens ein Zusatz', [SCHOLAR, PINNED, '7k/8/5KQ1/p7/P7/8/8/8 b - - 0 1', '6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1'].map((fen) => told(fen)).map((steps) => [steps.every(([same]) => same), steps.map(([, extra]) => extra).filter(Boolean)]),
    [[true, []], [true, ['Der gegnerische Bauer auf e7 ist gefesselt und darf nicht weg.', 'Ein Springer springt über alles hinweg.']], [true, []], [true, ['Ein Springer springt über alles hinweg.']]]);
  check('Auflösung: Doppelschach nennt den Wächter beim Feld, sonst wäre unklar, wer „er“ ist', why('3rkr2/3p1p2/5N2/8/8/8/8/4R1K1 b - - 0 1').steps[1].told, 'Schau auf e1. Der Turm dort bewacht die Fluchtfelder.');
  check('Auflösung: jeder Satz hat eine Aufnahme', [SCHOLAR, '7k/8/5KQ1/p7/P7/8/8/8 b - - 0 1', '6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1'].flatMap((fen) => why(fen).steps.flatMap(({ say }) => say)).filter((text) => !voiced.has(text)), []);
}
