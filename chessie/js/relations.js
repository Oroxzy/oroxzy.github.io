// Was hat diese Figur mit den anderen zu tun? Wohin sie zieht, wen sie schlägt, wer sie schlagen könnte, wer sie deckt und
// wen sie deckt. Rein, ohne DOM; geprüft in tests-relations.js und tools/figuren-abgleich.mjs.
// „Angegriffen“ und „gedeckt“ heissen dasselbe wie in der Lektion „Ist meine Figur sicher?“: Angegriffen ist sie, wenn der
// andere sie schlagen könnte, gedeckt, wenn man danach zurückschlagen kann. Beides wird nachgespielt statt nur abgemessen: Eine
// gefesselte Figur greift niemanden an und deckt niemanden, der König schlägt nicht auf ein bewachtes Feld, und ein Turm
// hinter dem Angreifer deckt doch.
import { Chess } from '../vendor/chess.js/chess.js';
import { VALUE } from './judge.js';
import { captureGain, nullMoveFen } from './explain.js';
import { whyIdle } from './refuse.js';

const FILES = 'abcdefgh';
const other = (color) => (color === 'w' ? 'b' : 'w');
const open = (fen) => new Chess(fen, { skipValidation: true });

// Ein schlankes Brett: { e4: { type, color } }. Beim Drüberfahren wird viel nachgespielt, und chess.js baute dafür jedes Mal alles neu auf
const plain = (chess) => Object.fromEntries(chess.board().flat().filter(Boolean).map(({ square, type, color }) => [square, { type, color }]));
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]], SLANTED = [[1, 1], [1, -1], [-1, 1], [-1, -1]], JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const near = (square, dx, dy) => { const file = FILES[FILES.indexOf(square[0]) + dx], rank = Number(square[1]) + dy; return file && rank >= 1 && rank <= 8 ? file + rank : null; };
// Welche Figuren von color zielen auf square? Nur der Weg zählt, nicht ob sie dürfen (wie attackers in chess.js)
function aiming(board, square, color) {
  const out = [], is = (at, ...types) => at && board[at]?.color === color && types.includes(board[at].type);
  for (const [dx, dy] of JUMPS) { const at = near(square, dx, dy); if (is(at, 'n')) out.push(at); }
  for (const [dirs, slider] of [[STRAIGHT, 'r'], [SLANTED, 'b']]) for (const [dx, dy] of dirs) {
    let at = near(square, dx, dy);
    if (is(at, 'k')) out.push(at);
    if (slider === 'b' && dy === (color === 'w' ? -1 : 1) && is(at, 'p')) out.push(at);
    while (at && !board[at]) at = near(at, dx, dy);
    if (is(at, slider, 'q')) out.push(at);
  }
  return out;
}
const kingOf = (board, color) => Object.keys(board).find((square) => board[square].type === 'k' && board[square].color === color);
const threatsTo = (board, color) => { const king = kingOf(board, color); return king ? aiming(board, king, other(color)) : []; };

// das Brett, nachdem die Figur von from auf to geschlagen hat, oder null, wenn sie das nicht dürfte. old: wer den eigenen König schon vorher
// angriff; das zählt nicht, denn hier geht es darum, wer wen angreift, und nicht darum, was zuerst zu tun ist
function taken(board, from, to, old, gone = to) {
  const { [from]: piece, ...after } = board;
  delete after[gone];
  after[to] = piece;
  const hits = threatsTo(after, piece.color);
  return (piece.type === 'k' ? hits.length : hits.some((by) => !old.includes(by))) ? null : after;
}

const byWorth = (a, b) => (a.type === 'k') - (b.type === 'k') || VALUE[a.type] - VALUE[b.type] || (a.square < b.square ? -1 : 1);
const entry = (board, square, more = {}) => ({ square, type: board[square].type, ...more });
// wer von color könnte auf square zurückschlagen? board: das Brett nach dem Schlagen
const backs = (board, square, color, old) => aiming(board, square, color).filter((by) => taken(board, by, square, old));

// Wer könnte die Figur schlagen, und wer schlüge zurück? free: Gegen diesen Angreifer schlägt niemand zurück.
// passing: Züge im Vorbeigehen, die gerade möglich sind [{ from, to }]
function safety(board, square, passing) {
  const { color, type } = board[square], enemy = other(color), mine = threatsTo(board, color), theirs = threatsTo(board, enemy), guards = new Map(), attackers = [];
  if (type === 'k') return { attackers: aiming(board, square, enemy).map((by) => entry(board, by)).sort(byWorth), defenders: [] };
  const meet = (by, after, at) => {
    const back = backs(after, at, color, mine);
    for (const one of back) if (at === square) guards.set(one, {}); else if (!guards.has(one)) guards.set(one, { passing: at });
    attackers.push(entry(board, by, { free: !back.length }));
  };
  for (const by of aiming(board, square, enemy)) { const after = taken(board, by, square, theirs); if (after) meet(by, after, square); }
  // im Vorbeigehen: Der Bauer steht neben dem Feld, auf dem geschlagen wird
  for (const { from, to } of passing) if (to[0] + from[1] === square) meet(from, taken(board, from, to, theirs, square), to);
  // greift niemand an: Wer schlüge zurück, wenn dort etwas geschlagen würde?
  if (!attackers.length) backs({ ...board, [square]: { type: 'n', color: enemy } }, square, color, mine).forEach((one) => guards.set(one, {}));
  return { attackers: attackers.sort(byWorth), defenders: [...guards].map(([by, more]) => entry(board, by, more)).sort(byWorth) };
}

// 'none' niemand greift an | 'free' ein Angreifer schlägt, ohne dass jemand zurückschlägt | 'cheaper' gedeckt, aber ein Angreifer ist
// weniger wert | 'covered' gedeckt
export const levelOf = (type, attackers) => (!attackers.length ? 'none' : attackers.some(({ free }) => free) ? 'free' : attackers.some((by) => by.type !== 'k' && VALUE[by.type] < VALUE[type]) ? 'cheaper' : 'covered');

// Steht die Figur vor ihrem König? { by, type, king } oder null
function pinOf(board, square) {
  const { color, type } = board[square], king = kingOf(board, color), old = threatsTo(board, color);
  if (type === 'k' || !king) return null;
  const { [square]: gone, ...rest } = board, by = threatsTo(rest, color).find((one) => !old.includes(one));
  return by ? { by, type: board[by].type, king } : null;
}

// Abtauschen auf einem Feld, nur mit erlaubten Zügen, die billigste Figur zuerst: Was gewinnt die Seite am Zug höchstens (in Bauern)?
// Jeder darf aufhören. Anders als captureGain sieht das auch ein Schach, das beim Schlagen aufgedeckt wird, und die Umwandlung beim Schlagen
function trade(chess, square) {
  const worth = (from) => { const { type } = chess.get(from); return type === 'k' ? 100 : VALUE[type]; };
  let best = 0;
  for (const from of chess.attackers(square, chess.turn()).sort((x, y) => worth(x) - worth(y))) {
    const hit = chess.moves({ square: from, verbose: true }).find((move) => move.to === square && move.captured && (!move.promotion || move.promotion === 'q'));
    if (!hit) continue;
    const prize = VALUE[hit.captured] + (hit.promotion ? VALUE.q - VALUE.p : 0);
    best = Math.max(best, prize - trade(open(hit.after), square));
    if (best >= prize) break;      // mehr als das ganze Opfer gewinnt auch keine andere Figur
  }
  return best;
}

// Was steht auf der geraden Linie von from nach to zuerst im Weg? { square, type } oder null (auch beim Springer)
function between(board, from, to) {
  const dx = FILES.indexOf(to[0]) - FILES.indexOf(from[0]), dy = Number(to[1]) - Number(from[1]);
  if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return null;
  for (let at = near(from, Math.sign(dx), Math.sign(dy)); at && at !== to; at = near(at, Math.sign(dx), Math.sign(dy))) if (board[at]) return entry(board, at);
  return null;
}
// Figuren von color, die auf square zielen, aber gefesselt sind und darum weder schlagen noch zurückschlagen
const heldOn = (board, square, color, real) => aiming(board, square, color).filter((by) => board[by].type !== 'k' && !real.some((one) => one.square === by) && pinOf(board, by)).map((by) => entry(board, by)).sort(byWorth);

const pawnHits = (square, color) => [-1, 1].map((side) => near(square, side, color === 'w' ? 1 : -1)).filter(Boolean);

// chess: die Stellung; square: das Feld. null, wenn dort niemand steht. Sonst:
// { square, type, color, turn: am Zug?, hold: der andere steht im Schach und muss zuerst antworten,
//   moves: ['e4'], takes: [{ to, square: wo das Opfer steht, type, free: danach schlägt niemand zurück }], aims: leere Felder, auf die nur ein Bauer schlägt,
//   attackers: [{ square, type, free }], defenders: [{ square, type }], guards: [{ square, type }], level, pin, idle,
//   loses: was die Figur beim Abtauschen auf ihrem Feld kostet, in Bauern, auch wenn sie gedeckt ist; able: die Angreifer, die jetzt wirklich schlagen dürfen
//   (steht ihre Seite im Schach, muss sie zuerst antworten); over: matt oder patt, es gibt nichts mehr zu zeigen;
//   heldAttackers, heldDefenders: zielen hierher, dürfen aber nicht, weil sie gefesselt sind }
// defenders und guards mit behind: { square, type }: Dazwischen steht noch diese Figur; gedeckt ist erst, wenn sie weg ist (etwa weil sie schlägt);
// mit passing: Feld. Sie schlagen nur dort zurück, also nur, wenn der Bauer im Vorbeigehen geschlagen wird
// moves und takes: was sie jetzt wirklich darf; ist die andere Seite am Zug, was sie dürfte, wenn sie an der Reihe wäre
export function relations(chess, square) {
  const piece = chess.get(square);
  if (!piece) return null;
  const { type, color } = piece, turn = color === chess.turn(), fen = turn ? chess.fen() : nullMoveFen(chess.fen()), enemy = other(color);
  const now = fen ? open(fen) : null;
  const legal = now && !chess.isGameOver() ? now.moves({ square, verbose: true }) : [];
  const moves = new Set(), takes = new Map();
  for (const move of legal) {
    if (!move.captured) { moves.add(move.to); continue; }
    const at = move.flags.includes('e') ? move.to[0] + move.from[1] : move.to;
    if (!takes.has(move.to)) takes.set(move.to, { to: move.to, square: at, type: move.captured, free: !open(move.after).moves({ verbose: true }).some((back) => back.to === move.to && back.captured) });
  }
  const board = plain(chess), passing = chess.moves({ verbose: true }).filter(({ flags }) => flags.includes('e'));
  const { attackers, defenders } = safety(board, square, passing);
  const guards = [];
  for (const at of Object.keys(board)) if (at !== square && board[at].color === color && board[at].type !== 'k') {
    const me = safety(board, at, passing).defenders.find((by) => by.square === square);
    if (me) guards.push(entry(board, at, me.passing && { passing: me.passing }));
  }
  guards.sort((a, b) => byWorth(b, a));
  const old = threatsTo(board, color);      // ein gefesselter Bauer schlägt nur auf der Linie der Fesselung
  const behind = (one, a, b) => { const front = one.passing ? null : between(board, a, b); return front ? { ...one, behind: front } : one; };
  const aims = type === 'p' ? pawnHits(square, color).filter((at) => !board[at] && !takes.has(at) && taken(board, square, at, old)) : [];
  const level = levelOf(type, attackers), theirs = turn ? nullMoveFen(chess.fen()) : chess.fen();      // der andere am Zug; null, wenn die eigene Seite im Schach steht
  const loses = level === 'none' || type === 'k' ? 0 : level === 'free' ? VALUE[type] : theirs ? trade(open(theirs), square) : captureGain(chess, square, enemy);
  const answers = !turn && !fen ? chess.moves({ verbose: true }) : null, able = answers ? attackers.filter((by) => answers.some((move) => move.from === by.square && (move.to === square || move.flags.includes('e') && move.to[0] + move.from[1] === square))) : attackers;
  return { square, type, color, turn, hold: !turn && !fen, moves: [...moves], takes: [...takes.values()], aims, attackers, defenders: defenders.map((one) => behind(one, one.square, square)), guards: guards.map((one) => behind(one, square, one.square)), level, loses, able,
    heldAttackers: type === 'k' ? [] : heldOn(board, square, enemy, attackers), heldDefenders: type === 'k' ? [] : heldOn(board, square, color, defenders), pin: pinOf(board, square), idle: now ? whyIdle(now, square) : null, over: chess.isCheckmate() || chess.isStalemate() };
}

// dieselbe Stellung, der andere am Zug, auch wenn ein König im Schach steht (nullMoveFen gibt dann null)
const flipped = (fen) => { const parts = fen.split(' '); parts[1] = other(parts[1]); parts[3] = '-'; return open(parts.join(' ')); };
const cheapest = (board, to) => board.moves({ verbose: true }).filter((hit) => hit.captured && hit.to === to).map((hit) => ({ square: hit.from, type: hit.piece })).sort(byWorth)[0];

// Was erwartet die Figur auf diesem Feld? Gespielt wird der Zug auf einem eigenen Brett. null, wenn sie nicht dorthin darf. Sonst
// { from, to, castle: Rochade, moved: was zieht, type: was danach dort steht (bei der Umwandlung eine Dame), captured, takers: [{ square, type, free }], level, check, mate, stale: patt,
//   leaves: eigene Figuren, die erst durch diesen Zug etwas kosten [{ square, type, by: { square, type }, loses }],
//   net: was der Zug nach dem Wert der Figuren bringt, wenn der Gegner das Beste davon schlägt (in Bauern, nur dieses Feld und leaves) }
export function landing(chess, from, to) {
  const board = new Chess(chess.fen());
  const legal = board.moves({ square: from, verbose: true }).find((move) => move.to === to);
  if (!legal) return null;
  const move = board.move({ from, to, promotion: legal.promotion && 'q' }), takers = new Map();
  for (const hit of board.moves({ verbose: true })) {
    const beside = hit.flags.includes('e') && hit.to[0] + hit.from[1] === to;
    if (!(hit.captured && hit.to === to) && !beside) continue;
    if (!takers.has(hit.from)) takers.set(hit.from, ({ square: hit.from, type: hit.piece, free: !open(hit.after).moves({ verbose: true }).some((back) => back.to === hit.to && back.captured) }));
  }
  const list = [...takers.values()].sort(byWorth), type = move.promotion || move.piece;
  // neu in Gefahr: Wer kann jetzt eine andere eigene Figur schlagen und gewinnt dabei mehr als vor dem Zug?
  const leaves = new Map(), foe = other(move.color), before = flipped(chess.fen());
  for (const hit of board.moves({ verbose: true })) {
    if (!hit.captured || hit.flags.includes('e') || hit.to === to || leaves.has(hit.to)) continue;
    const loses = trade(board, hit.to);
    if (loses > trade(before, hit.to)) leaves.set(hit.to, { square: hit.to, type: hit.captured, by: cheapest(board, hit.to), loses });
  }
  const lost = !list.length ? 0 : list.some(({ free }) => free) ? VALUE[type] : trade(board, to), gone = [...leaves.values()].sort((a, b) => b.loses - a.loses);
  const net = (move.captured ? VALUE[move.captured] : 0) + (move.promotion ? VALUE[type] - VALUE.p : 0) - Math.max(lost, gone[0]?.loses ?? 0);
  return { from, to, castle: /[kq]/.test(move.flags), moved: move.piece, type, captured: move.captured || null, takers: list, level: levelOf(type, list), check: board.inCheck(), mate: board.isCheckmate(), stale: board.isStalemate(), leaves: gone, net };
}
