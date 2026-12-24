// Tests zu notebook.js (Chessies Heft); läuft in tests-core.js mit
import { Chess } from '../vendor/chess.js/chess.js';
import { KEY, GAMES, BYTES, THEMES, Notebook, themeOf, noteMove, countThemes, closing, fallen, wellKnown, report } from './notebook.js';
import { LESSONS } from './lessons.js';

export function notebookTests(check) {
  // ---------- Thema ----------
  const of = (more) => themeOf({ grade: 'blunder', ...more });
  check('Heft: ein guter oder ungenauer Zug hat kein Thema', ['good', 'best', 'found', 'inaccuracy'].map((grade) => themeOf({ grade, lost: 5 })), ['', '', '', '']);
  check('Heft: Figur, Bauer, und ein Bauer, der viel mehr kostet', [['r', 5, 5], ['p', 1, 1], ['p', 6, 1]].map(([falls, lost, hit]) => of({ reason: { kind: 'wins', falls }, lost, hit })), ['piece', 'pawn', 'piece']);
  check('Heft: Werden unterwegs Figuren getauscht, geht es trotzdem nur um einen Bauern', of({ reason: { kind: 'wins', falls: 'n' }, lost: 1, hit: 1 }), 'pawn');
  check('Heft: verpasstes Matt geht allem vor', of({ mate: 1, reason: { kind: 'wins', falls: 'q' }, lost: 9, hit: 9 }), 'missed');
  check('Heft: zugelassenes Matt', [of({ reason: { kind: 'mate' } }), of({ reason: { kind: 'forced-mate', falls: 'p' } }), of({ main: { kind: 'stops-mate' } })], ['mated', 'mated', 'mated']);
  check('Heft: Fällt die Dame und droht erst danach Matt, geht es um die Dame', of({ reason: { kind: 'wins', falls: 'q' }, main: { kind: 'stops-mate' }, lost: 9, hit: 9 }), 'piece');
  check('Heft: freie Figur, auch nicht zurückgeschlagen; ein Gewinn, der nicht bleibt, zählt nicht', [themeOf({ grade: 'missed', free: true }), of({ left: 'x', reason: { note: {} } }), themeOf({ grade: 'missed', free: true, fades: true })], ['free', 'free', 'other']);
  check('Heft: Gabel gegen einen und Gabel, die man ausliess', [of({ reason: { kind: 'fork', falls: 'r' }, lost: 5 }), themeOf({ grade: 'missed', main: { kind: 'fork' }, reason: { kind: 'wins', falls: 'q' } })], ['fork', 'fork']);
  check('Heft: Umwandlung und gekipptes Endspiel', [of({ reason: { kind: 'promotion', falls: 'q' }, lost: 8 }), of({ main: { kind: 'turned' }, reason: { note: {} } })], ['endgame', 'endgame']);
  check('Heft: jede Lektion zu einem Thema gibt es', Object.values(THEMES).filter(({ lesson }) => lesson && !LESSONS.some(({ id }) => id === lesson)), []);

  // ---------- Speicher ----------
  const shelf = (start = {}) => { const box = { ...start }; return { box, getItem: (key) => box[key] ?? null, setItem: (key, text) => { box[key] = text; } }; };
  const head = { level: 0, color: 'w', device: 'PC', voice: 'Magnus', help: 'tip', coach: true }, day = Date.UTC(2026, 11, 24, 12);
  const slip = (theme, more = {}) => ({ ply: 0, move: 1, theme, grade: 'blunder', depth: [15, 14], ms: 600, halt: 1, ...more });
  const play = (id, themes, moves = 20) => ({ id, ...head, moves, end: 'win', tips: 0, lessons: [], depth: [moves, 15 * moves, 14 * moves], wait: [600 * moves, 900], slips: themes.map((theme, i) => slip(theme, { ply: 2 * i })) });
  const store = shelf(), book = new Notebook(() => store);
  book.change(day, head, (game) => { game.slips.push(slip('piece')); });
  check('Heft: steht unter einem einzigen Schlüssel und ist nach dem Neuladen wieder da', [Object.keys(store.box), new Notebook(() => store).game(day).slips.length], [[KEY], 1]);
  const other = new Notebook(() => store);
  other.change(day + 1, head, () => {});
  book.change(day, head, (game) => { game.tips++; });
  check('Heft: Ein zweiter Tab überschreibt nichts', new Notebook(() => store).games.map(({ id }) => id - day), [0, 1]);
  for (let i = 2; i < 40; i++) book.change(day + i, head, () => {});
  check('Heft: höchstens zwanzig Partien, die ältesten fallen weg', [book.games.length, book.games[0].id - day], [GAMES, 20]);
  for (let i = 0; i < GAMES; i++) book.change(day + 20 + i, head, ({ slips }) => { for (let n = 0; n < 40; n++) slips.push(slip('piece', { key: 'go', sec: 12, heard: 1 })); });
  check('Heft: nie mehr Platz als erlaubt, die neuste Partie bleibt', [store.box[KEY].length <= BYTES, book.games.length > 5, book.games.at(-1).id - day], [true, true, 39]);
  const locked = () => { throw new Error('gesperrt'); }, blind = new Notebook(locked);
  blind.change(1, head, (game) => { game.tips = 3; });
  blind.change(1, head, () => {});
  check('Heft: ohne Speicher bleibt es bis zum Neuladen im Kopf', blind.game(1).tips, 3);
  const full = { getItem: () => null, setItem: () => { throw new Error('voll'); } }, crammed = new Notebook(() => full);
  crammed.change(1, head, () => {});
  crammed.change(2, head, () => {});
  check('Heft: voller Speicher stört nicht', crammed.games.length, 2);
  const spoilt = ['{', 'null', '[]', '{"v":1}', '{"v":2,"games":[]}', JSON.stringify({ v: 1, games: [null, {}, { ...play(5, []), slips: [{ theme: 'quatsch' }] }, { ...play(6, []), depth: ['a'] }, { ...play(7, []), level: 9 }, play(8, ['piece'])] })];
  check('Heft: Kaputtes und Fremdes im Speicher wird übergangen', spoilt.map((text) => new Notebook(() => shelf({ [KEY]: text })).games.map(({ id }) => id)), [[], [], [], [], [], [8]]);

  // ---------- eigene Züge ----------
  const game = play(1, [], 0), made = (more) => noteMove(game, { ply: 4, move: 3, own: 3, grade: 'good', depth: [16, 14], ms: 500, ...more });
  game.end = 'win';
  made({ theme: 'piece', grade: 'blunder' });
  check('Heft: Nach dem Zurücknehmen ist die Partie nicht mehr zu Ende', [game.moves, game.end, game.slips.length], [3, '', 1]);
  game.slips[0].halt = 1;
  made({ retried: true });
  check('Heft: gelungener zweiter Versuch', [game.slips.length, game.slips[0].again], [1, 1]);
  made({ retried: true, theme: 'piece', grade: 'mistake' });
  check('Heft: misslungener zweiter Versuch steht als eigener Fehler da', [game.slips.length, game.slips[0].again], [2, 0]);
  const sums = JSON.stringify([game.depth, game.wait]);
  game.end = 'win';
  made({ over: true, depth: [16, 0] });
  check('Heft: Der letzte Zug zählt bei Tiefe und Zeit nicht mit, und das Ergebnis bleibt', [JSON.stringify([game.depth, game.wait]) === sums, game.end], [true, 'win']);

  // ---------- Schluss-Gedanke ----------
  const last = (...games) => { const list = games.map((themes, i) => (Array.isArray(themes) ? play(i, themes) : { ...play(i, themes.slips), ...themes, slips: play(i, themes.slips).slips })), found = closing(list, list.length - 1, games.at(-1)); return found && [found.kind, found.theme, found.times, found.all].filter((one) => one !== undefined); };
  check('Schluss: zweimal in dieser Partie', last(['piece', 'free', 'piece']), ['again', 'piece', 2, 2]);
  check('Schluss: einmal genügt nicht, dreimal in fünf Partien schon', [last(['piece']), last(['piece'], ['piece'], ['piece'])], [null, ['again', 'piece', 1, 3]]);
  check('Schluss: Was mehr als vier Partien her ist, zählt nicht', last(['piece'], ['piece'], [], [], [], ['piece']), null);
  check('Schluss: Lob, wenn das Häufigste diesmal ausblieb, auch wenn etwas anderes zweimal vorkam', last(['piece', 'piece'], ['piece'], ['free', 'free']), ['praise', 'piece']);
  check('Schluss: kein Lob nach einer ganz kurzen Partie', last(['piece', 'piece', 'piece'], { slips: [], moves: 6 }), null);
  check('Schluss: „nur ein Bauer“, Endspiel und anderes bekommen keinen Satz', last(['pawn', 'pawn', 'pawn', 'other', 'other', 'endgame', 'endgame']), null);
  check('Schluss: das Häufigste gewinnt', last(['missed', 'missed', 'piece', 'piece', 'piece']), ['again', 'piece', 3, 3]);
  check('Schluss: Dieselbe Warnung zweimal hintereinander zählt einmal', countThemes([{ slips: [slip('piece'), slip('piece', { ply: 2, same: 1 })] }]), { piece: 1 });
  check('Schluss: Zwei Versuche an derselben Stelle zählen einmal, verschiedene Themen dort einzeln', countThemes([{ slips: [slip('piece'), slip('piece'), slip('free'), slip('piece', { ply: 6 })] }]), { piece: 2, free: 1 });
  check('Schluss: „keine Figur verschenkt“ nur, wenn wirklich keine fiel', [last(['piece', 'piece', 'piece'], { slips: [], fell: 1 }), last(['piece', 'piece', 'piece'], { slips: ['fork', 'fork'], fell: 2 }), last(['free', 'free', 'free'], { slips: [], fell: 3 })], [null, ['again', 'fork', 2, 2], ['praise', 'free']]);
  check('Schluss: kein Lob ohne Erklärungen und keins für vermiedene Matts nach dem Matt', [last(['free', 'free', 'free'], { slips: [], coach: false }), last(['mated', 'mated', 'mated'], { slips: [], end: 'lose' }), last(['mated', 'mated', 'mated'], { slips: [], end: 'draw' })], [null, null, ['praise', 'mated']]);
  const fell = (moves, color = 'w', fen) => { const chess = new Chess(fen); return fallen(moves.split(' ').map((san) => chess.move(san)), color); };
  check('Hergegeben: Springer umsonst; gegen Bauer und Läufer getauscht nicht; Bauer nie', [fell('e4 e5 Nf3 d6 Nxe5 dxe5 d3'), fell('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 Nxe5 f6'), fell('e4 d5 a3 dxe4 a4')], [1, 0, 0]);
  check('Hergegeben: Dame weg, auch wenn man den Läufer zurückholt; für die andere Seite zählt es nicht', [fell('e4 e5 Qg4 d5 Qh4 Qxh4 g3'), fell('e4 e5 Qg4 d5 Qh4 Qxh4 g3', 'b')], [1, 0]);
  const undone = (themes, stands) => closing([play(0, themes)], play(0, themes).id, { kept: (ply) => stands.includes(ply) })?.undone;
  const plies = play(0, ['piece', 'piece']).slips.map(({ ply }) => ply);
  check('Schluss: Zurückgenommene Züge zählen mit, und das steht dabei; steht noch jeder Fehler da, dann nicht', [undone(['piece', 'piece'], plies.slice(0, 1)), undone(['piece', 'piece'], plies)], [true, undefined]);
  check('Schluss: unbekannte Partie', closing([], 7), null);

  // ---------- drittes Mal ----------
  const known = (themes, theme, more) => wellKnown({ ...play(1, []), slips: themes.map((one) => slip(one, more)) }, theme);
  check('Drittes Mal kurz: erst nach zwei ganzen Erklärungen zum selben Thema', [known(['piece'], 'piece'), known(['piece', 'free'], 'piece'), known(['piece', 'piece'], 'piece'), wellKnown(null, 'piece')], [false, false, true, false]);
  check('Drittes Mal kurz: nie bei drohendem Matt, nie ohne Lektion, nicht ohne Halt', [known(['mated', 'mated'], 'mated'), known(['pawn', 'pawn'], 'pawn'), known(['piece', 'piece'], 'piece', { halt: 0 })], [false, false, false]);

  // ---------- Text zum Kopieren ----------
  const text = report([play(day - 864e5, ['missed']), { ...play(day, []), end: '', device: 'Handy hoch', tips: 1, lessons: ['werte'], slips: [slip('piece', { move: 7, key: 'retry', sec: 9, heard: 0, again: 1 }), slip('pawn', { move: 9, halt: 0 })] }], { now: day, done: 4 });
  check('Kopieren: Der Text erklärt sich selbst', text.split('\n'), ['Chessies Heft vom 24.12.: 2 Partien auf diesem Gerät', '', 'Chessie hat 2 Mal angehalten, 1,0 je Partie.', 'Danach: 1-mal Nochmals versuchen. In der Mitte 9 s bis zum Klick.', 'Nochmals versucht: 1 von 1 wurden besser.', 'Die Stimme durfte 0 von 1 Malen ausreden.', 'Fehler nach Thema: Matt verpasst 1, Figur verschenkt 1, nur ein Bauer 1.', 'Rechnen im Schnitt: Tiefe 15 vor und 14 nach dem Zug, Urteil nach 0,6 s, höchstens 0,9 s.', 'Gelöste Lektionen: 4.', '',
    '24.12. Anfänger, nicht fertig, 20 eigene Züge mit Weiss, Handy hoch, Stimme Magnus, Hilfen: Tipp, 1 Tipp geholt, Lektion geöffnet: werte', '  Zug 7: Patzer, Figur verschenkt – Nochmals versuchen nach 9 s, Stimme abgebrochen, danach besser', '  Zug 9: Patzer, nur ein Bauer (ohne Halt)', '',
    '23.12. Anfänger, gewonnen, 20 eigene Züge mit Weiss, PC, Stimme Magnus, Hilfen: Tipp', '  Zug 1: Patzer, Matt verpasst']);
  check('Kopieren: leeres Heft', /noch leer/.test(report([])), true);
}
