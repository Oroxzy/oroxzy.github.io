// Warum ist es matt (oder patt)? Geht die drei Wege aus dem Schach durch, die Lektion 8 lehrt – weggehen, schlagen,
// dazwischenstellen –, und sagt zu jedem, welche Figur ihn versperrt. Rein, ohne DOM (tests-why.js); gezeigt wird es in
// why-show.js, gesprochen mit den Bausteinen SOLUTION aus phrases.js.
import { Chess } from '../vendor/chess.js/chess.js';
import { PIECE, VALUE, pieceOf } from './judge.js';
import { SOLUTION, SOLVE, lookAt } from './phrases.js';

const FILES = 'abcdefgh';
const other = (color) => (color === 'w' ? 'b' : 'w');
const upper = (text) => text[0].toUpperCase() + text.slice(1);
const list = (items, word = 'und') => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`);
const at = (square) => [FILES.indexOf(square[0]), Number(square[1])];
const it = (type) => (type === 'q' ? 'sie' : 'ihn');
const the = (type) => PIECE[type].den;                        // „den Turm“, „die Dame“

// Felder rund um den König
function around(square) {
  const [x, y] = at(square), out = [];
  for (const dy of [1, 0, -1]) for (const dx of [-1, 0, 1]) if ((dx || dy) && FILES[x + dx] && y + dy >= 1 && y + dy <= 8) out.push(FILES[x + dx] + (y + dy));
  return out;
}

// Felder zwischen Angreifer und König; leer bei Springer, Bauer und allem, was direkt daneben steht
export function between(from, to) {
  const [x1, y1] = at(from), [x2, y2] = at(to), dx = Math.sign(x2 - x1), dy = Math.sign(y2 - y1), out = [];
  if (dx && dy && Math.abs(x2 - x1) !== Math.abs(y2 - y1)) return out;
  for (let x = x1 + dx, y = y1 + dy; x !== x2 || y !== y2; x += dx, y += dy) out.push(FILES[x] + y);
  return out;
}

// Figuren (ohne König), die ein leeres Feld betreten könnten, wenn es nur auf ihre Gangart ankäme
function reachers(chess, square, color) {
  const out = chess.attackers(square, color).filter((from) => !'kp'.includes(chess.get(from).type));
  const back = color === 'w' ? -1 : 1, behind = square[0] + (Number(square[1]) + back), start = color === 'w' ? '2' : '7';
  const pawn = (from) => { const p = chess.get(from); return p?.type === 'p' && p.color === color; };
  if (behind[1] >= '1' && behind[1] <= '8') {
    if (pawn(behind)) out.push(behind);
    else if (!chess.get(behind) && pawn(square[0] + start) && Number(behind[1]) + back === Number(start)) out.push(square[0] + start);
  }
  return out;
}

// Ergebnis { kind: 'mate' | 'stalemate', king, title, steps } oder null. Schritt:
//   { title, text, told, say, from: [Felder der Figuren, um die es geht], tries: [{ square, by }], own: [Felder], check, gap }
//   tries: Fluchtfelder und wer sie bewacht; own: Felder, auf denen eigene Figuren im Weg stehen; check: greift den König an;
//   gap: Felder zwischen Angreifer und König
// mode 'play': color ist der Spieler, dann heisst es „dein Turm“; in der Analyse „der weisse Turm“
export function whyOver(chess, { mode, color, rival = false }) {
  const mate = chess.isCheckmate();
  if (!mate && !chess.isStalemate()) return null;
  const loser = chess.turn(), winner = other(loser), king = chess.findPiece({ type: 'k', color: loser })[0];
  const name = (type, side, akk = false) => {
    if (mode === 'play') return pieceOf(type, side === color ? 'dein' : 'gegner', akk);
    const adjective = side === 'w' ? 'weisse' : 'schwarze';
    return type === 'q' ? `die ${adjective} Dame` : `${akk ? 'den' : 'der'} ${adjective}${akk ? 'n' : ''} ${akk ? PIECE[type].den.slice(4) : PIECE[type].name}`;
  };
  const on = (square, akk = false) => `${name(chess.get(square).type, chess.get(square).color, akk)} auf ${square}`;
  const attackers = chess.attackers(king, winner);
  const steps = [];
  // text: für die Karte, mit jedem Feld; told: beim Vorführen, die Worte der Stimme, denn die Felder leuchten dann auf dem Brett.
  // extra: ein Zusatz nur zum Lesen
  const add = (title, text, say, { extra = '', ...more } = {}) => steps.push({ title, text, told: [say, extra].flat().filter(Boolean).join(' '), say: [say].flat(), from: [], tries: [], own: [], check: [], gap: [], ...more });

  if (mate) {
    add('Schach!', attackers.length > 1
      ? `${upper(on(attackers[0]))} und ${on(attackers[1])} greifen ${name('k', loser, true)} gleichzeitig an.`
      : `${upper(on(attackers[0]))} greift ${name('k', loser, true)} an.`,
    attackers.flatMap((square, i) => [lookAt(square), (i ? SOLVE.checkToo : SOLVE.check)(chess.get(square).type)]), { from: attackers, check: attackers });
  } else add('Kein Schach', `Niemand greift ${name('k', loser, true)} an, also ist es kein Matt.`, SOLUTION.calm);

  // Weggehen: Der König steht sich nicht selbst im Weg, darum zählt jedes Feld ohne ihn
  const empty = new Chess(chess.fen(), { skipValidation: true });
  empty.remove(king);
  const own = [], open = [], beside = attackers.length === 1 && around(king).includes(attackers[0]);
  for (const square of around(king)) if (!beside || square !== attackers[0]) (chess.get(square)?.color === loser ? own : open).push({ square, guards: empty.attackers(square, winner) });
  // so wenige Wächter wie möglich: immer der, der am meisten übrige Felder bewacht; bei Gleichstand die stärkere Figur
  const groups = [];
  for (let rest = open; rest.length;) {
    const all = [...new Set(rest.flatMap(({ guards }) => guards))];
    const count = (guard) => rest.filter(({ guards }) => guards.includes(guard)).length;
    const guard = all.sort((a, b) => count(b) - count(a) || VALUE[chess.get(b).type] % 100 - VALUE[chess.get(a).type] % 100)[0];
    if (!guard) break;
    groups.push({ guard, squares: rest.filter(({ guards }) => guards.includes(guard)).map(({ square }) => square) });
    rest = rest.filter(({ guards }) => !guards.includes(guard));
  }
  const blocked = own.map(({ square }) => square);
  // wessen Figuren im Weg stehen, soll klar sein: die des Königs, der nicht weg kann
  const whom = mode === 'play' && chess.turn() === color ? 'dein' : 'sein';
  const whose = blocked.length === 1 ? `steht ${chess.get(blocked[0]).type === 'q' ? `${whom}e eigene Dame` : `${whom} eigener ${PIECE[chess.get(blocked[0]).type].name}`}` : `stehen ${whom}e eigenen Figuren`;
  groups.forEach(({ guard, squares }, i) => {
    const free = squares.filter((s) => !chess.get(s)), taken = squares.filter((s) => chess.get(s));
    const texts = [];
    if (free.length) texts.push(`${upper(on(guard))} bewacht ${list(free)}.`);
    // neben dem König steht eine Figur des Siegers: Schlagen darf er sie nicht, weil sie beschützt ist
    const saves = taken.length ? `beschützt ${free.length ? 'auch ' : ''}${list(taken.map((s) => `${the(chess.get(s).type)} auf ${s}`))}.` : '', short = chess.get(guard).type === 'q' ? 'Sie' : 'Er';
    if (saves) texts.push(`${free.length ? short : upper(on(guard))} ${saves}`);
    // der Angreifer, von dem eben die Rede war: nur noch „Sie bewacht auch die Fluchtfelder.“ „Die übrigen“ bewacht erst der letzte
    const type = chess.get(guard).type;
    add('Weggehen?', texts.join(' '), !i && attackers.length === 1 && guard === attackers[0] ? SOLVE.also(type) : [lookAt(guard), (!i ? SOLVE.guards : i < groups.length - 1 ? SOLVE.also : SOLVE.helps)(type)], { from: [guard], tries: squares.map((square) => ({ square, by: guard })), extra: saves && `${short} ${saves}` });
  });
  if (blocked.length) add('Weggehen?', `Auf ${list(blocked)} ${whose} im Weg.`, groups.length ? SOLUTION.blocked : SOLUTION.smothered, { own: blocked });

  if (!mate) {
    const rest = chess.board().flat().filter((p) => p && p.color === loser && p.type !== 'k').map((p) => p.square);
    if (rest.length) add('Andere Züge?', rest.length > 1 ? 'Auch keine andere Figur kann ziehen.' : `Auch ${on(rest[0])} kann nicht ziehen.`, SOLUTION.stuck, { own: rest });
    add('Patt!', 'Kein erlaubter Zug, aber auch kein Schach. Darum gewinnt niemand.', SOLUTION.stalemate);
    return { kind: 'stalemate', king, title: 'Warum patt?', steps };
  }

  if (attackers.length > 1) {
    add('Schlagen oder dazwischenstellen?', 'Das hilft immer nur gegen einen der beiden Angreifer, nie gegen zwei auf einmal.', SOLUTION.double, { from: attackers, check: attackers });
  } else {
    const [attacker] = attackers, type = chess.get(attacker).type;
    // wer helfen könnte, ist gefesselt, sonst wäre es kein Matt
    const pinned = (squares) => (squares.length ? ` ${upper(list(squares.map((s) => on(s))))} ${squares.length > 1 ? 'sind' : 'ist'} gefesselt und ${squares.length > 1 ? 'dürfen' : 'darf'} nicht weg.` : '');
    const takers = chess.attackers(attacker, loser).filter((s) => s !== king);
    // der König selbst: Den Angreifer neben ihm beschützt jemand, am liebsten eine Figur, die schon vorkam
    const covers = beside ? empty.attackers(attacker, winner) : [], cover = covers.find((s) => groups.some(({ guard }) => guard === s)) || covers[0];
    add('Schlagen?', (cover ? `Der König darf ${the(type)} nicht schlagen, weil ${on(cover)} ${it(type)} beschützt.` : takers.length ? `${takers.length > 1 ? 'Andere Figuren kämen' : 'Eine Figur käme'} an ${the(type)} heran, ${takers.length > 1 ? 'dürfen' : 'darf'} aber nicht.` : `Keine Figur kommt an ${the(type)} heran.`) + pinned(takers),
      cover ? [SOLVE.beside(type), lookAt(cover), SOLVE.cover(chess.get(cover).type, type)] : SOLUTION.take, { from: cover ? [cover] : [], tries: cover ? [{ square: attacker, by: cover }] : [], own: takers, check: [attacker], extra: pinned(takers).trim() });
    const gap = between(attacker, king), helpers = [...new Set(gap.flatMap((square) => reachers(chess, square, loser)))];
    add('Dazwischenstellen?', type === 'n' ? 'Das nützt nichts, denn ein Springer springt über alles hinweg.' : !gap.length ? `Zwischen ${type === 'q' ? 'der Dame' : `dem ${PIECE[type].name.replace(/^Bauer$/, 'Bauern')}`} und dem König ist kein Feld frei.` : `${helpers.length ? 'Auch das geht nicht.' : `Keine Figur kommt auf ${list(gap, 'oder')}.`}${pinned(helpers)}`,
      SOLUTION.block, { own: helpers, check: [attacker], gap, extra: type === 'n' ? 'Ein Springer springt über alles hinweg.' : pinned(helpers).trim() });
  }
  add('Schachmatt!', `Kein Weg führt aus dem Schach. ${mode === 'play' ? (loser === color ? `Darum hat ${rival ? 'dein Gegenüber' : 'Chessie'} gewonnen.` : 'Darum hast du gewonnen!') : `Darum gewinnt ${winner === 'w' ? 'Weiss' : 'Schwarz'}.`}`, SOLUTION.mate, { check: attackers });
  return { kind: 'mate', king, title: 'Warum matt?', steps };
}
