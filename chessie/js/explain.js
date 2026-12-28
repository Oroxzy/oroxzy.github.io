// Warum ist ein Zug gut? Stockfish liefert nur Zahlen und Zugfolgen; hier werden daraus mit chess.js Gründe gesucht
// und in Sätze gefasst. Reine Funktionen ohne Browser.
import { Chess } from '../vendor/chess.js/chess.js';
import { PIECE, VALUE, SIDE, germanSan, winChance, pieceOf } from './judge.js';
import { isEnglish, t, tr, T } from './lang.js';
import { WHY, THEIRS, movePhrase, forkPhrase, gainPhrase, inTheEnd, MORE, mateIn, checkPhrase, attackPhrase, rescuePhrase, developText, protectPhrase, keepPhrase, giftPhrase, trapPhrase, TURN, unansweredPhrase, UNGUARDED, CHEAPER, takePhrase, EVEN } from './phrases.js';

const FILES = 'abcdefgh';
const other = (color) => (color === 'w' ? 'b' : 'w');
const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
const CENTER = ['d4', 'e4', 'd5', 'e5'];

// Stellung mit der anderen Seite am Zug („Nullzug“): für Drohungen und für die Züge gegnerischer Figuren.
// null, wenn gerade Schach steht (dann gibt es keinen Nullzug)
export function nullMoveFen(fen) {
  if (new Chess(fen).inCheck()) return null;
  const parts = fen.split(' ');
  parts[1] = other(parts[1]);
  parts[3] = '-';
  return parts.join(' ');
}

// Material aus Sicht einer Farbe, in Bauern
export function material(chess, color) {
  let sum = 0;
  for (const row of chess.board()) for (const piece of row) {
    if (piece && piece.type !== 'k') sum += piece.color === color ? VALUE[piece.type] : -VALUE[piece.type];
  }
  return sum;
}

// Was gewinnt die Farbe, wenn sie auf dem Feld zu schlagen anfängt? Beide Seiten schlagen immer mit der billigsten Figur
// und hören auf, wenn es sich nicht mehr lohnt. Wer an den König gefesselt ist, schlägt nicht mit
const canTake = (board, from, square, side) => {
  const king = board.findPiece({ type: 'k', color: side })[0], piece = board.get(from), prey = board.get(square);
  if (!king || piece.type === 'k' || board.isAttacked(king, other(side))) return true;   // im Schach ist es keine Fesselung: Danach darf man wieder schlagen
  board.remove(from); board.remove(square); board.put(piece, square);
  const safe = !board.isAttacked(king, other(side));
  board.remove(square); if (prey) board.put(prey, square); board.put(piece, from);
  return safe;
};
export function captureGain(chess, square, color) {
  if (!chess.attackers(square, color).length) return 0;
  const board = new Chess(chess.fen(), { skipValidation: true });
  const take = (side, prize) => {
    const worth = (from) => VALUE[board.get(from).type];
    const from = board.attackers(square, side).sort((a, b) => worth(a) - worth(b)).find((one) => canTake(board, one, square, side));
    if (!from) return 0;
    const piece = board.get(from);
    board.remove(from);
    if (piece.type === 'k' && board.attackers(square, other(side)).length) return 0;
    board.put(piece, square);
    return Math.max(0, prize - take(other(side), VALUE[piece.type]));
  };
  return take(color, VALUE[chess.get(square).type]);
}

// Ginge die Figur verloren, wenn der Gegner jetzt schlagen dürfte?
export function isHanging(chess, square) {
  const piece = chess.get(square);
  return Boolean(piece) && piece.type !== 'k' && captureGain(chess, square, other(piece.color)) > 0;
}

const squaresOf = (chess, color) => chess.board().flat().filter((p) => p && p.color === color);

// von dieser Figur angegriffene Figuren des Gegners
export function targets(chess, square) {
  const color = chess.get(square).color;
  return squaresOf(chess, other(color)).filter((p) => chess.attackers(p.square, color).includes(square));
}

// Fesselung und Spiess: auf einer Linie der Figur stehen zwei gegnerische Figuren hintereinander
// Das Schach greift durch den König hindurch: Fällt die Figur dahinter bei jeder Antwort? Oft stellt sich etwas dazwischen, jemand schlägt den
// Angreifer, oder der König deckt sie beim Ausweichen
const forced = (chess, square, color) => chess.turn() !== color && chess.moves({ verbose: true }).every(({ after }) => { const then = new Chess(after); return then.get(square)?.color === other(color) && captureGain(then, square, color) > 0; });

export function lineMotif(chess, square) {
  const piece = chess.get(square);
  const straight = [[1, 0], [-1, 0], [0, 1], [0, -1]], slanted = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const rays = { r: straight, b: slanted, q: [...straight, ...slanted] }[piece.type];
  if (!rays) return null;
  for (const [dx, dy] of rays) {
    const found = [];
    let x = FILES.indexOf(square[0]) + dx, y = Number(square[1]) + dy;
    while (x >= 0 && x < 8 && y >= 1 && y <= 8 && found.length < 2) {
      const hit = chess.get(FILES[x] + y);
      if (hit) {
        if (hit.color === piece.color) break;
        found.push({ type: hit.type, square: FILES[x] + y });
      }
      x += dx; y += dy;
    }
    if (found.length < 2) continue;
    const [front, back] = found.map(({ type }) => type);
    // (gegen eine gleiche Figur ist es keine Fesselung: Die schlägt einfach zu, und es ist ein Tausch)
    if (front !== 'p' && front !== 'k' && front !== piece.type && VALUE[back] > VALUE[front] && VALUE[back] > VALUE[piece.type]) return { kind: 'pin', front, back };
    if (VALUE[front] > VALUE[back] && VALUE[front] > VALUE[piece.type] && back !== 'p') {
      const moved = new Chess(chess.fen(), { skipValidation: true });
      moved.remove(found[0].square);
      if (captureGain(moved, found[1].square, piece.color) > 0 && (front !== 'k' || forced(chess, found[1].square, piece.color))) return { kind: 'skewer', front, back };
    }
  }
  return null;
}

// Materialgewinn entlang der Variante: erste ruhige Stelle (kein Schlagabtausch im Gang), und am Ende der Variante
// noch immer da. Endet die Variante mitten im Schlagen, wird nichts behauptet.
export function materialGain(fen, pv) {
  const quiet = calmStages(fen, pv);
  return quiet.length ? Math.min(quiet[0], quiet.at(-1)) : 0;
}
// dasselbe, streng: So viel hat man zu jedem ruhigen Zeitpunkt und auch am Ende der Variante mindestens gewonnen
export function keptGain(fen, pv) {
  const quiet = calmStages(fen, pv);
  return Math.min(...quiet, quiet.end);
}
function calmStages(fen, pv) {
  const chess = new Chess(fen);
  const color = chess.turn();
  const start = material(chess, color);
  const plies = [];
  for (const uci of pv.slice(0, 10)) {
    let move;
    try { move = chess.move(toMove(uci)); } catch { break; }
    plies.push({ diff: material(chess, color) - start, noisy: Boolean(move.captured || move.promotion), check: !move.captured && chess.inCheck() });
  }
  // end: am letzten Zug der Variante, auch wenn dort noch geschlagen wird
  // Nach einem Schach ohne Schlagen ist es nicht ruhig: „Springer gibt Schach, dann schlägt er die Dame“ gewinnt die Dame von Anfang an
  return Object.assign(plies.filter((ply, i) => i + 1 < plies.length ? !plies[i + 1].noisy && !ply.check : !ply.noisy).map(({ diff }) => diff), { end: plies.at(-1)?.diff || 0 });
}

// Was geben beide Seiten her, wenn ohne Pause geschlagen wird? Aus Sicht der Farbe, die mit pv[0] zieht (dieser Zug darf auch
// ruhig sein): { gives: ['q'], gets: ['n'], color }, die wertvollste Figur zuerst. null: Nur eine Seite schlägt, der Unterschied ist
// kleiner als zwei Bauern, das Schlagen hört in der Variante nicht auf, oder am Ende steht es anders. long: Es wird auch nach der ersten
// Antwort noch geschlagen; davon sagt der Satz daneben nichts
export function exchange(fen, pv) {
  const chess = new Chess(fen), color = chess.turn(), gives = [], gets = [];
  let over = false, long = false;
  for (const [i, uci] of pv.slice(0, 10).entries()) {
    let move;
    try { move = chess.move(toMove(uci)); } catch { break; }
    if (move.promotion) return null;
    if (move.captured) { (move.color === color ? gets : gives).push(move.captured); long ||= i > 1; }
    else if (i) { over = true; break; }
  }
  const sum = (types) => types.reduce((all, type) => all + VALUE[type], 0), diff = sum(gets) - sum(gives), stages = calmStages(fen, pv);
  if (!over || !gives.length || !gets.length || Math.abs(diff) < 2 || [stages.at(-1), stages.end].some((end) => Math.sign(diff) * end < 2) || Math.max(new Set(gives).size, new Set(gets).size) > 3) return null;
  for (const list of [gives, gets]) list.sort((a, b) => VALUE[b] - VALUE[a]);
  return { gives, gets, color, ...(long && { long }) };
}

// Was kostet der gespielte Zug an Material, in Bauern? lost: gegenüber dem besten Zug (was auch der nicht rettet, zählt
// nicht); hit: was der Gegner gleich mit seinem nächsten Zug holt. best, reply: Varianten { pv } vor und nach dem Zug
export function moveCost(fen, uci, best, reply) {
  const lost = Math.max(0, Math.min(0, materialGain(fen, best.pv)) - materialGain(fen, [uci, ...(reply?.pv || [])]));
  if (!reply) return { lost, hit: 0 };
  const chess = new Chess(fen);
  chess.move(toMove(uci));
  const falls = (square, board = chess) => (board.get(square)?.color === other(chess.turn()) ? captureGain(board, square, chess.turn()) : 0);
  // schiebt der Gegner erst ein Schach ein, zählt die Figur trotzdem, die er schon jetzt schlagen könnte; die Dame auch, wenn erst das
  // Schach sie angreift
  const later = () => {
    const [first, answer, last] = reply.pv, next = last.slice(2, 4), now = falls(next);
    if (now || chess.get(next)?.type !== 'q') return now;
    const then = new Chess(chess.fen());
    then.move(toMove(first)); then.move(toMove(answer));
    return then.get(next)?.type === 'q' ? falls(next, then) : 0;
  };
  const hit = falls(reply.pv[0].slice(2, 4)) || (reply.pv[2] && checks(chess, reply.pv[0]) ? later() : 0);
  return { lost, hit, ...(lost < 3 && bareKing(chess, reply.pv[0]) && { sure: true }) };
}
// Der Gegner hat nur noch den König, und Dame oder Turm bleiben auch nach seiner Antwort: Das ist gewonnen, ob Stockfish das Matt schon sieht oder nicht
function bareKing(chess, answer) {
  const him = chess.turn(), pieces = chess.board().flat().filter(Boolean);
  if (pieces.some(({ color, type }) => color === him && type !== 'k')) return false;
  const taken = chess.get(answer.slice(2, 4));
  return pieces.filter(({ color, type }) => color !== him && 'qr'.includes(type)).length > (taken && 'qr'.includes(taken.type) ? 1 : 0);
}

// Was gewinnt der Zug auf der Stelle, in Bauern? Die geschlagene Figur, weniger was der Gegner auf demselben Feld
// zurückschlägt und was er im Zug davor (last) selbst geschlagen hat
export function prizeOf(fen, uci, reply, last = null) {
  const move = new Chess(fen).move(toMove(uci));
  if (!move.captured) return 0;
  return VALUE[move.captured] - (reply?.pv[0].slice(2, 4) === move.to ? VALUE[move.promotion || move.piece] || 0 : 0) - (last?.captured ? VALUE[last.captured] : 0);
}

// Welche Figur hätte der bessere Zug umsonst geholt, in Bauern? 0, also nichts verpasst:
// - wenn sie nach der Antwort des Gegners noch immer frei dasteht und man sie einen Zug später holt, ohne inzwischen etwas zu verlieren
//   (nachgerechnet mit Tiefe 18: In 12 von 29 solchen Fällen war der gespielte Zug gleich gut, bei den übrigen in 6 von 104)
// - wenn der gespielte Zug in seiner Variante selbst so viel gewinnt
// - wenn der bessere Zug erst in vielen Zügen zum Matt führt und die Figur gedeckt ist: Dann ging es um das Matt und nicht um sie
export function offerOf(fen, uci, best, reply, last = null) {
  const offer = prizeOf(fen, best.pv[0], best.pv[1] && { pv: [best.pv[1]] }, last), to = best.pv[0].slice(2, 4), chess = new Chess(fen), color = chess.turn(), piece = chess.get(to);
  if (offer < 3 || !piece) return offer;
  if ((best.mate > 0 && captureGain(chess, to, color) < 3) || (reply && keptGain(fen, [uci, ...reply.pv]) >= offer)) return 0;
  if (reply?.pv[1]?.slice(2, 4) !== to) return offer;
  const mine = chess.move(toMove(uci)), answer = chess.move(toMove(reply.pv[0])), there = chess.get(to), worth = (type) => VALUE[type] || 0;
  const still = answer.to !== to && there?.type === piece.type && there.color === piece.color && captureGain(chess, to, color) >= 3;
  return still && worth(answer.captured) - worth(mine.captured) <= 1 ? 0 : offer;
}

// was die ziehende Seite in der Variante schlägt oder durch Umwandlung bekommt (taken: nur Geschlagenes)
function winnings(fen, pv, taken) {
  const chess = new Chess(fen), color = chess.turn(), out = new Set();
  for (const uci of pv.slice(0, 10)) {
    let move;
    try { move = chess.move(toMove(uci)); } catch { break; }
    if (move.color === color) for (const type of [move.captured, !taken && move.promotion]) if (type) out.add(type);
  }
  return out;
}

// won: Figuren aus winnings(); genannt wird nur, was wirklich fällt, sonst heisst es „mehr, als du hergibst“
function gainWords(gain, won) {
  if (gain >= 8 && won.has('q')) return t('eine Dame');
  if (gain >= 5 && gain < 8 && won.has('r')) return t('einen Turm');
  if (gain >= 3 && gain < 5 && (won.has('n') || won.has('b'))) return t('eine Figur');
  return gain < 2 && won.has('p') ? t('einen Bauern') : MORE;
}

// so heisst der Verlust, wenn die Figur gleich mit dem ersten Zug fällt
const KEPT = { q: 5, r: 3, b: 2, n: 2, p: 1 };
const FALLS = T({ q: 'eine Dame', r: 'einen Turm', b: 'einen Läufer', n: 'einen Springer', p: 'einen Bauern' });

// Zugfolge, bis der Gewinn auf dem Brett steht (drei oder fünf Halbzüge), zum Vorspielen: { moves, sans (deutsch), cross: Feld, auf dem
// zuletzt etwas fällt, type: was dort fällt }, sonst null
function sequel(fen, pv, gain) {
  const chess = new Chess(fen), color = chess.turn(), start = material(chess, color), sans = [];
  for (const [i, uci] of pv.slice(0, 5).entries()) {
    let move;
    try { move = chess.move(toMove(uci)); } catch { break; }
    sans.push(germanSan(move.san));
    if (i && move.color === color && material(chess, color) - start >= gain) return { moves: pv.slice(0, i + 1), sans, ...(move.captured && { cross: move.to, type: move.captured }) };
  }
  return null;
}

// dasselbe bis zum Matt; cross: wo der König dann steht
function matingLine(fen, pv) {
  const chess = new Chess(fen), sans = [];
  for (const uci of pv.slice(0, 5)) {
    try { sans.push(germanSan(chess.move(toMove(uci)).san)); } catch { break; }
    if (chess.isCheckmate()) return sans.length > 1 ? { moves: pv.slice(0, sans.length), sans, cross: chess.findPiece({ type: 'k', color: chess.turn() })[0] } : null;
  }
  return null;
}

// Fällt am Ende einer Zugfolge genau die Figur, um die es geht? „In zwei Zügen“: Der Gegner zieht zweimal
// (nicht bei einem Schlagabtausch auf demselben Feld: Dort fällt schon mit dem ersten Zug etwas). Könnte er sie schon jetzt schlagen,
// sagt Chessie das dazu: Sonst klingt es, als wäre noch Zeit
function fallsSoon(fen, line, gain, sure = false) {
  // (endet die Zugfolge mit einer Umwandlung, fällt nichts: ohne line.type)
  if (line?.moves.length !== 3 || !line.type || line.moves[0].slice(2, 4) === line.cross || VALUE[line.type] < 3 || !(sure || Math.abs(VALUE[line.type] - gain) <= 1)) return null;
  const chess = new Chess(fen), there = chess.get(line.cross);
  // schlägt die Figur dort erst selbst zu und wird zurückgeschlagen, ist das ein Tausch: Am Ende fehlt eine andere
  const swap = [0, 1].map((i) => chess.move(toMove(line.moves[i])))[1];
  if (swap.to === line.cross && swap.captured && VALUE[swap.captured] >= VALUE[line.type] - 1) return null;
  chess.undo(); chess.undo();
  const now = there?.type === line.type && there.color !== chess.turn() && isHanging(chess, line.cross) && chess.moves({ verbose: true }).some(({ to }) => to === line.cross);
  return { tell: [tr`Am Ende kostet dich das ${pieceOf(line.type, 'dein', true)} auf ${line.cross}.`], ...(now && { extra: tr`${line.type === 'q' ? 'Sie' : 'Er'} ist schon jetzt angegriffen.` }) };
}

const list = (items) => (items.length < 2 ? items.join('') : tr`${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`);

// gleiche Figuren zusammenfassen: ['r', 'r', 'n'] → „zwei Türme“, „den Springer“; mine: „deine beiden Türme“, „deinen Springer“
// (nicht über das Wörterbuch: „Läufer“ und „Springer“ sind auf Deutsch auch die Einzahl)
const MANY = isEnglish() ? { q: 'queens', r: 'rooks', b: 'bishops', n: 'knights' } : { q: 'Damen', r: 'Türme', b: 'Läufer', n: 'Springer' };
const grouped = (types, mine) => [...new Set(types)].map((type) => { const n = types.filter((one) => one === type).length; return n > 1 && isEnglish() ? `${mine ? (n > 2 ? 'your three' : 'both your') : n > 2 ? 'three' : 'two'} ${MANY[type]}` : n > 1 ? `${mine ? `deine ${n > 2 ? 'drei' : 'beiden'}` : n > 2 ? 'drei' : 'zwei'} ${MANY[type]}` : mine ? pieceOf(type, 'dein', true) : PIECE[type].den; });
const upper = (text) => text[0].toUpperCase() + text.slice(1);
// die zwei wertvollsten deiner Figuren: „deinen König und einen deiner Läufer“, denn die Stimme sagt „zwei deiner Figuren“
const pair = (types) => { const [a, b] = types; return a === b ? grouped([a, b], true)[0] : list([a, b].map((type) => (types.filter((one) => one === type).length > 1 ? tr`${type === 'q' ? 'eine' : 'einen'} deiner ${MANY[type]}` : pieceOf(type, 'dein', true)))); };

// Fesselung und Spiess mit Namen (Bildschirm); mine: Es trifft deine Figuren
export const pinText = (front, back, mine = false) => (isEnglish() ? `Pin! ${upper(pieceOf(front, mine ? 'dein' : 'gegner'))} can ${mine ? 'then ' : ''}hardly move, because ${mine ? pieceOf(back, 'dein') : PIECE[back].den} is behind it.` : `Fesselung! ${upper(pieceOf(front, mine ? 'dein' : 'gegner'))} kann ${mine ? 'dann ' : ''}kaum weg, weil dahinter ${mine ? pieceOf(back, 'dein') : `${back === 'q' ? 'die' : 'der'} ${PIECE[back].name}`} steht.`);
export const skewerText = (front, back, mine = false) => (isEnglish() ? `Skewer! ${upper(pieceOf(front, mine ? 'dein' : 'gegner'))} ${mine ? 'then has to' : 'has to'} move away, and ${mine ? `the opponent takes ${pieceOf(back, 'dein')}` : `you take ${PIECE[back].den}`} behind it.` : `Spiess! ${upper(pieceOf(front, mine ? 'dein' : 'gegner'))} muss ${mine ? 'dann ' : ''}ausweichen, und ${mine ? `der Gegner schlägt ${pieceOf(back, 'dein', true)}` : `dann schlägst du ${PIECE[back].den}`} dahinter.`);

// Gründe für einen Zug, wichtigster zuerst. score aus Sicht der Seite, die zieht (Stockfish), pv beginnt mit dem Zug.
// last: Zug davor (chess.js, verbose); schlägt man darauf zurück, zählt das eben Verlorene mit.
// who: 'du' = Vorschlag für die Seite am Zug, 'er' = der Gegner könnte so ziehen (Drohung, Antwort auf einen Fehler)
// Rückgabe: Liste { kind, text, say }; say = Bausteine für die Stimme (phrases.js), gesprochen gleich nach dem Zug
// Beim Einstufen eines Zugs fragen mehrere Stellen dasselbe; die letzten Ergebnisse bleiben darum kurz liegen (Handy)
const recent = new Map();
export function reasons(fen, uci, { pv = [uci], score = null, last = null, who = 'du' } = {}) {
  const key = [fen, uci, pv.join(' '), score?.cp, score?.mate, last && last.from + last.to + (last.captured || ''), who].join('|');
  if (!recent.has(key)) {
    if (recent.size >= 8) recent.delete(recent.keys().next().value);
    recent.set(key, findReasons(fen, uci, { pv, score, last, who }));
  }
  return recent.get(key);
}

// Gibt der Zug Schach?
const checks = (chess, uci) => { const next = new Chess(chess.fen()); try { next.move(toMove(uci)); } catch { return false; } return next.inCheck(); };

function findReasons(fen, uci, { pv, score, last, who }) {
  const before = new Chess(fen);
  const color = before.turn();
  const enemy = other(color);
  const wasHanging = isHanging(before, uci.slice(0, 2));
  const hangingBefore = squaresOf(before, color).filter((p) => p.square !== uci.slice(0, 2) && isHanging(before, p.square)).map((p) => p.square);
  const inCheck = before.inCheck();
  const after = new Chess(fen);
  const move = after.move(toMove(uci));
  const out = [];
  // tell: dieselben Sätze wie say, zum Mitlesen in der Fehler-Erklärung (coach.js), aber genauer, wo die Aufnahme allgemein bleibt
  const add = (kind, text, say = [text], tell = null) => out.push({ kind, text, say: [say].flat(), ...(tell && { tell: [tell].flat() }) });
  const his = who === 'er';
  const actor = (type) => upper(pieceOf(type, his ? 'gegner' : 'dein'));            // die ziehende Figur
  const target = (type) => pieceOf(type, his ? 'dein' : 'gegner', true);            // die getroffene, im Akkusativ
  const me = actor(move.piece), must = his ? t('darum musst du sofort reagieren') : t('darum muss der Gegner sofort reagieren');

  if (after.isCheckmate()) { add('mate', his ? THEIRS.mate : WHY.mate); return out; }
  const matesSoon = score && score.mate > 0 && score.mate <= 5;
  if (matesSoon) add('forced-mate', his ? mateIn(score.mate, who) : tr`Das führt zum Matt in ${score.mate} Zügen, egal was der Gegner spielt.`, mateIn(score.mate, who));
  const toMate = matesSoon && matingLine(fen, pv);
  if (toMate) out.at(-1).line = toMate;

  // was die andere Seite auf diesem Feld gerade geschlagen (oder durch Umwandlung gewonnen) hat
  const lost = move.captured && last?.captured && last.to === move.to ? VALUE[last.captured] + (last.promotion ? VALUE[last.promotion] - 1 : 0) : 0;
  const gain = materialGain(fen, pv) - lost;
  const landed = move.to;
  const now = actor(after.get(landed).type);                 // nach einer Umwandlung nicht mehr der Bauer
  const safe = !isHanging(after, landed);
  const hit = targets(after, landed);
  const strong = hit.filter((p) => p.type === 'k' || VALUE[p.type] > VALUE[after.get(landed).type] || (VALUE[p.type] >= 3 && after.attackers(p.square, enemy).length === 0));

  const fork = strong.length >= 2 && safe;
  if (fork) {
    strong.sort((a, b) => VALUE[b.type] - VALUE[a.type]);
    add('fork', tr`Gabel! ${now} greift ${list(grouped(strong.slice(0, 3).map((p) => p.type), his))} gleichzeitig an.`, forkPhrase(strong.slice(0, 2).map((p) => p.type), who), his && tr`Gabel! Damit kann er ${pair(strong.map((p) => p.type))} gleichzeitig angreifen.`);
  }
  if (move.promotion) add('promotion', tr`${me} erreicht die letzte Reihe und wird ${move.promotion === 'q' ? t('zur Dame') : move.promotion === 'r' ? t('zum Turm') : move.promotion === 'b' ? t('zum Läufer') : t('zum Springer')}.`, []);
  if (gain >= 1) {
    // Fällt gleich mit dem ersten Zug eine Figur, die mehr wert ist als das, was sofort zurückgeschlagen wird, dann heisst
    // sie auch so: Wer die Dame für einen Läufer verliert, verliert seine Dame und nicht „Material“
    // (auch wenn vorher noch ein Schach dazwischenkommt)
    const back = move.captured && (pv[1]?.slice(2, 4) === landed || (pv[3]?.slice(2, 4) === landed && pv[2]?.slice(0, 2) !== landed && checks(after, pv[1]))) ? move.piece : '', prize = move.captured ? VALUE[move.captured] - (back ? VALUE[back] || 0 : 0) - lost : 0;
    const named = prize >= 2 && gain >= (back ? 2 : 1) ? FALLS[move.captured] : '';
    // „Damit gewinnst du eine Figur“ stimmt nur, wenn sie am Ende auch gewonnen ist und nicht bloss ein Bauer
    const kept = Math.min(gain, keptGain(fen, pv) - lost), sure = kept >= 1 && !after.attackers(landed, enemy).length;
    const words = named && (his || kept >= KEPT[move.captured]) ? named : named ? '' : gainWords(gain, winnings(fen, pv, his));
    // was man selbst eben dafür geschlagen hat, gehört dazu
    const paid = his && lost && !back ? tr` Du hast dafür nur ${pieceOf(last.captured, 'gegner', true)} bekommen.` : back && back !== 'k' && !move.promotion ? (his ? tr` Du bekommst dafür nur ${pieceOf(back, 'gegner', true)}.` : tr` Der Gegner bekommt dafür nur ${pieceOf(back, 'dein', true)}.`) : '';
    // Die Figur ist schon genannt: „Das kann dich deine Dame kosten“ sagt nur die Stimme, denn sie nennt vorher bloss den Zug
    // steht niemand bereit zurückzuschlagen, sagt Chessie das dazu: Darauf kann man vor jedem Zug selbst achten
    const alone = named && !paid && !back && !lost && VALUE[move.captured] >= 3 && !after.attackers(landed, enemy).length ? UNGUARDED[move.captured === 'q' ? 'q' : 'r'] : '';
    if (named) add('wins', tr`${me} schlägt ${target(move.captured)}.${paid || (alone ? ` ${alone}` : his || !words ? '' : ` ${gainPhrase(words, who)}`)}`, [...(words ? [gainPhrase(words, who)] : alone ? [takePhrase(move.captured)] : []), ...(alone ? [alone] : [])]);
    else if (move.captured && prize >= 1 && words === FALLS[move.captured]) add('wins', tr`${me} schlägt ${target(move.captured)}.${his || !sure ? '' : ` ${gainPhrase(words, who)}`}`, his || sure ? gainPhrase(words, who) : []);
    else if (his) {
      // Der Verlust kommt erst ein paar Züge später: Dann passt „Bauer schlägt Bauer, das kostet dich eine Figur“ nicht
      const line = sequel(fen, pv, gain), soon = fallsSoon(fen, line, gain), end = inTheEnd(soon ? FALLS[line.type] : words);
      if (line || !move.promotion) add('wins', `${line ? tr`Dann folgt zum Beispiel ${line.sans.slice(1).join(', ')}. ` : move.captured ? tr`${me} schlägt ${target(move.captured)}. ` : ''}${end}`, end);
      if (line) Object.assign(out.at(-1), { line, ...soon });
    } else if (!move.promotion) {
      // die Dame für Läufer und Bauer: Das ist mehr als „mehr, als du hergibst“
      const prey = words !== MORE ? words : gain >= KEPT.q && winnings(fen, pv, true).has('q') && ![...fallen(fen, pv).values()].some(({ type }) => type === 'q') ? FALLS.q : '';
      if (prey) { add('wins', tr`Mit dieser Zugfolge gewinnst du ${prey}.`, gainPhrase(prey)); out.at(-1).line = sequel(fen, pv, gain); }
    }
    if (out.at(-1)?.kind === 'wins') {
      if (!out.at(-1).say.length) out.at(-1).takes = move.captured;
      const told = out.at(-1), scales = !his ? exchange(fen, pv) : last?.before ? exchange(last.before, [last.from + last.to + (last.promotion || ''), ...pv]) : null;
      // schlägt der Gegner danach anderswo, zeigt es kein Pfeil: Dann steht die Waage nicht neben „Niemand deckt ihn“
      if (scales && !his && !back) scales.long = true;
      told.gain = gain;
      if (alone && !his) told.aim = landed;
      if (named && scales) {
        // Was man bekommt, steht schon in der Waage. War die Figur gedeckt, zeigt eine Linie, von wem, und die Waage zählt nur diese zwei
        const guarded = his && back && back !== 'k' && pv[1].slice(2, 4) === landed && !last.captured && VALUE[back] < VALUE[move.captured];
        Object.assign(told, { scales }, guarded && { scales: { gives: [move.captured], gets: [back], color: enemy }, guard: pv[1].slice(0, 2), cheaper: CHEAPER[move.captured === 'q' ? 'q' : 'r'] });
      }
      // Schlägt der Zug schon so viel, wie die Gabel danach bringt, zählt das zuerst: Wer seine Dame verliert, dem hilft „Gabel!“ nicht
      if (fork && named && prize >= VALUE[strong[1].type]) out.splice(out.findIndex(({ kind }) => kind === 'fork'), 0, out.pop());
    }
  }
  if (inCheck && !(score && score.mate > 0)) add('evade', move.piece === 'k' ? WHY.kingOut : move.captured ? tr`${me} schlägt die Figur, die dir Schach gibt.` : tr`${me} stellt sich schützend vor deinen König.`, move.piece === 'k' ? WHY.kingOut : move.captured ? WHY.takeAttacker : WHY.block);
  const line = lineMotif(after, landed);
  if (line && safe) {
    const words = (line.kind === 'pin' ? pinText : skewerText)(line.front, line.back, his);
    add(line.kind, words, (his ? THEIRS : WHY)[line.kind], words);
    // der Spiess sagt, wie es zum Gewinn kommt
    const won = out.findIndex(({ kind }) => kind === 'wins');
    if (line.kind === 'skewer' && !move.captured && won >= 0) out.splice(won, 0, out.pop());
  }
  const castled = move.isKingsideCastle() || move.isQueensideCastle();
  if (castled) add('castle', WHY.castle);
  // greift nicht die gezogene Figur selbst den König an, hat sie einer anderen den Weg frei gemacht (bei der Rochade: dem Turm)
  if (after.inCheck() && !fork) {
    if (castled || strong.some((p) => p.type === 'k')) add('check', tr`${castled ? actor('r') : now} gibt Schach, ${must}.`, checkPhrase(who));
    else add('check', his ? THEIRS.discovered : WHY.discovered);
  }
  const strikesBack = () => { const even = VALUE[move.captured] >= lost; add('trade', even ? tr`${me} schlägt zurück, es ist also ein Tausch.` : tr`${me} schlägt zurück. ${WHY.partly}`, even ? WHY.swap : WHY.partly); };
  if (lost && gain < 1) strikesBack();
  else if (move.captured && gain < 1 && pv[1]?.slice(2, 4) === landed) { const gives = VALUE[move.piece] - VALUE[move.captured] >= 2; add('trade', tr`${me} schlägt ${target(move.captured)}. ${gives ? OFFERS : WHY.trade}`, gives ? [] : WHY.trade); }
  else if (move.captured && gain < 1) add('takes', tr`${me} schlägt ${target(move.captured)}.`, []);
  if (wasHanging && safe && !inCheck && !move.captured) add('rescue', rescuePhrase(move.piece));
  const saved = hangingBefore.filter((s) => after.get(s) && after.get(s).color === color && !isHanging(after, s));
  if (saved.length && !inCheck) add('defend', tr`Damit schützt du ${pieceOf(after.get(saved[0]).type, 'dein', true)} auf ${saved[0]}.`, protectPhrase(after.get(saved[0]).type), protectPhrase(after.get(saved[0]).type).replace(/\.$/, tr` auf ${saved[0]}.`));
  if (out.at(-1)?.kind === 'defend') out.at(-1).square = saved[0];
  const threat = strong.length === 1 && strong[0].type !== 'k' ? strong[0] : null;
  if (threat && safe) add('attack', tr`${now} greift ${target(threat.type)} auf ${threat.square} an.`, attackPhrase(threat.type, who), isEnglish() ? attackPhrase(threat.type, who).replace(/\.$/, ` on ${threat.square}.`) : attackPhrase(threat.type, who).replace(/( an| angreifen)\.$/, ` auf ${threat.square}$1.`));

  const moveNumber = Number(fen.split(' ')[5]);
  if (moveNumber <= 12 && !inCheck) {
    const home = color === 'w' ? '1' : '8';
    if ((move.piece === 'n' || move.piece === 'b') && move.from[1] === home) add('develop', developText(move.piece));
    if (move.piece === 'p' && CENTER.includes(landed)) add('center', WHY.center);
    else if (!move.captured && !move.promotion && move.piece !== 'k' && move.piece !== 'q' && move.piece !== 'r') {
      const watched = CENTER.filter((s) => after.attackers(s, color).includes(landed));
      if (watched.length) add('center', isEnglish() ? `From there ${pieceOf(move.piece, 'dein')} controls ${list(watched)} in the centre.` : `${move.piece === 'p' ? 'Damit' : 'Von dort'} kontrolliert ${pieceOf(move.piece, 'dein')} ${watched.length > 1 ? 'die Felder' : 'das Feld'} ${list(watched)} im Zentrum.`, move.piece === 'p' ? WHY.watchPawn : WHY.watch);
    }
  }
  // Der Gewinn kommt erst viel später und lässt sich nicht benennen: Dann steht wenigstens da, was geschieht (sonst hiesse ein
  // Schlagzug „ein ruhiger Zug“)
  if (!out.length && move.captured) { if (lost) strikesBack(); else add('takes', tr`${me} schlägt ${target(move.captured)}.`, []); }
  if (!out.length && move.piece === 'k' && !move.captured && squaresOf(after, color).length + squaresOf(after, enemy).length <= 12) add('king', WHY.king);
  if (score && score.mate > 5) add('forced-mate', tr`${his ? THEIRS.sure : WHY.sure} Chessie sieht ein Matt in ${score.mate} Zügen.`, his ? THEIRS.sure : WHY.sure);
  if (out.at(-1)?.kind === 'forced-mate' && score.mate > 5) out.at(-1).extra = tr`Chessie sieht ein Matt in ${score.mate} Zügen.`;
  return out;
}

// Welche Figuren der ziehenden Seite fallen in der Variante? Standfeld in fen → { type, square (wo sie fällt), ply }
export function fallen(fen, pv) {
  const chess = new Chess(fen), mine = chess.turn(), home = new Map(squaresOf(chess, mine).map((p) => [p.square, p])), out = new Map();
  for (const [ply, uci] of pv.slice(0, 10).entries()) {
    let move;
    try { move = chess.move(toMove(uci)); } catch { break; }
    if (move.color === mine) {
      const carry = (from, to) => { home.set(to, home.get(from)); home.delete(from); };
      carry(move.from, move.to);
      const row = move.to[1];
      if (move.isKingsideCastle()) carry(`h${row}`, `f${row}`);
      if (move.isQueensideCastle()) carry(`a${row}`, `d${row}`);
    } else if (move.captured) {
      const square = move.isEnPassant() ? move.to[0] + move.from[1] : move.to, piece = home.get(square);
      home.delete(square);
      out.set(piece.square, { type: piece.type, square, ply });
    }
  }
  return out;
}

// Ist die Figur gefangen? Sie hängt, ihre Seite ist am Zug, wohin sie auch zieht, geht sie verloren, und decken, dazwischenstellen
// oder den Angreifer schlagen hilft auch nicht. { type, square, tries: jedes
// Fluchtfeld mit dem, der es bewacht } oder null. Im Schach oder gefesselt ist sie nicht gefangen: Dann liegt es am König.
// soon: Sie ist noch nicht angegriffen, wird aber eingesperrt und danach geholt
export function trapped(chess, square, soon = false) {
  const piece = chess.get(square);
  if (!piece || piece.type === 'k' || VALUE[piece.type] < 3 || piece.color !== chess.turn() || chess.inCheck()) return null;
  const hangs = isHanging(chess, square);
  if (!hangs && !soon) return null;
  const enemy = other(piece.color), open = new Chess(chess.fen(), { skipValidation: true }), tries = [];
  open.remove(square);
  if (open.attackers(open.findPiece({ type: 'k', color: piece.color })[0], enemy).length) return null;
  for (const move of chess.moves({ square, verbose: true })) {
    const after = new Chess(move.after);
    if (after.isCheckmate() || captureGain(after, move.to, enemy) <= (move.captured ? VALUE[move.captured] : 0)) return null;
    tries.push({ square: move.to, by: after.attackers(move.to, enemy).sort((a, b) => VALUE[after.get(a).type] - VALUE[after.get(b).type])[0] });
  }
  if (hangs ? chess.moves({ verbose: true }).some((move) => move.from !== square && !isHanging(new Chess(move.after), square)) : !tries.length) return null;
  return { type: piece.type, square, tries };
}

// Fängt der erste Zug der Variante eine Figur, die danach auch wirklich fällt? { type, square, tries, fen (Stellung dazu), last } oder null.
// Noch nicht angegriffen darf sie nur sein, wenn sie eben erst dorthin gezogen ist (into: Zug davor). Sonst behauptet man zu viel:
// Nachgerechnet kam fast die Hälfte solcher Figuren doch noch davon
export function traps(fen, pv, into = null) {
  if (pv.length < 3 || !(calmStages(fen, pv).at(-1) >= 1)) return null;
  const chess = new Chess(fen);
  let move;
  try { move = chess.move(toMove(pv[0])); } catch { return null; }
  const at = chess.fen(), falls = fallen(at, pv.slice(1)), idle = nullMoveFen(fen), before = idle && new Chess(idle);
  for (const { square } of squaresOf(chess, chess.turn()).sort((a, b) => VALUE[b.type] - VALUE[a.type])) {
    const trap = falls.get(square)?.ply <= 3 ? trapped(chess, square, true) : null;
    // eingesperrt hat sie erst dieser Zug, sonst wäre es nichts Neues
    if (trap && (isHanging(chess, square) || (into?.to === square && before && !trapped(before, square, true)))) return { ...trap, fen: at, last: [move.from, move.to] };
  }
  return null;
}
const trapReason = (trap, mine) => { const text = isEnglish() ? trapPhrase(trap.type, mine).replace(' has ', ` on ${trap.square} has `) : trapPhrase(trap.type, mine).replace(' hat ', ` auf ${trap.square} hat `); return { kind: 'trap', text, say: [trapPhrase(trap.type, mine)], tell: [text], trap }; };

// Zieht der Gegner in der Variante einen Bauern auf die letzte Reihe?
function theyQueen(fen, pv) {
  const chess = new Chess(fen), mine = chess.turn();
  for (const uci of pv.slice(0, 10)) {
    let move;
    try { move = chess.move(toMove(uci)); } catch { break; }
    if (move.promotion && move.color !== mine) return true;
  }
  return false;
}

// Fällt die Figur in einem Schlagabtausch auf ihrem Feld, der bis auf einen Bauern aufgeht? Dann ist sie getauscht und nicht verloren
function swapped(fen, pv) {
  const chess = new Chess(fen), mine = chess.turn(), takes = [];
  let queened = '';
  for (const [ply, uci] of pv.slice(0, 10).entries()) {
    let move;
    try { move = chess.move(toMove(uci)); } catch { break; }
    // (eine eben umgewandelte Dame zählt als der Bauer, der sie war)
    if (move.captured) takes.push({ ply, at: move.to, worth: (move.color === mine ? 1 : -1) * (move.to === queened ? 1 : VALUE[move.captured]) });
    queened = move.promotion ? move.to : '';
  }
  return ({ type, square, ply }) => VALUE[type] >= 3 && takes.filter((one) => one.at === square && one.ply >= ply - 1 && one.ply <= ply + 3).reduce((sum, { worth }) => sum + worth, 0) >= -1;
}

// Um welche Figur geht es beim Verlust? Fällt sie gleich mit der Antwort des Gegners, dann um diese; sonst um eine, deren Wert
// zum Verlust passt. null: Es ist nicht eine einzelne
function mainLoss(fallenNow, lost, reply) {
  // Was erst viele Züge später fällt, ist nicht sicher: nachgerechnet stimmte dann nur jeder zweite Satz, bei Bauern auch früher
  const list = [...fallenNow].map(([from, piece]) => ({ from, ...piece })).filter(({ type, ply }) => ply <= (type === 'p' ? 1 : 3)), first = list.find(({ ply }) => ply === 1);
  if (first && reply.kind === 'wins' && VALUE[first.type] >= lost - 1 && (VALUE[first.type] >= 3 || lost < 2)) return first;
  return list.find(({ type }) => Math.abs(VALUE[type] - lost) <= (type === 'p' ? 0.5 : 1)) || null;
}

// Ist ein Endspiel gekippt? Nur mit wenigen Figuren, und nur wenn die Zahlen klar sind: 'wonDraw' | 'wonLost' | 'drawLost' | null
function tilt(fen, best, reply) {
  if (!reply || fen.split(' ')[0].replace(/[^a-z]/gi, '').length > 12) return null;
  const had = winChance(best), has = 100 - winChance(reply), even = (chance) => chance >= 35 && chance <= 65;
  if (had >= 80) return even(has) ? 'wonDraw' : has <= 20 ? 'wonLost' : null;
  // (ohne Figuren ist das schon sicher, wenn Stockfish es erst halb sieht)
  return even(had) && has <= (/[qrbn]/i.test(fen.split(' ')[0]) ? 20 : 25) ? 'drawLost' : null;
}

// Die Antwort des Gegners droht nichts Benennbares, und doch ist etwas verdorben: Was lässt sich dann sicher sagen? Man hat nicht
// zurückgeschlagen (last: Zug des Gegners davor), oder das Endspiel ist gekippt. { text, say } oder null
export function whatTurned(fen, uci, best, reply, last = null) {
  const chess = new Chess(fen), left = unanswered(uci, best, last);
  if (left) return { text: left, say: [left] };
  const kind = tilt(fen, best, reply);
  if (!kind) return null;
  const mine = chess.turn(), end = new Chess(fen), pawns = (board, color) => squaresOf(board, color).filter(({ type }) => type === 'p');
  for (const move of [uci, ...reply.pv].slice(0, 11)) { try { end.move(toMove(move)); } catch { break; } }
  const say = [TURN[kind]], king = end.findPiece({ type: 'k', color: other(mine) })[0], up = mine === 'w' ? 1 : -1;
  if (kind !== 'wonDraw' && theyQueen(fen, [uci, ...reply.pv]) && !theyQueen(fen, best.pv) && squaresOf(end, other(mine)).some(({ type }) => type === 'q')) say.push(TURN.queen);
  else if (kind === 'wonDraw' && pawns(chess, mine).length === 1 && !pawns(end, mine).length) say.push(TURN.lastPawn);
  else if (kind === 'wonDraw' && pawns(end, mine).length === 1 && pawns(end, mine).every(({ square }) => square[0] === king[0] && [1, 2].includes((king[1] - square[1]) * up))) say.push(TURN.blocked);
  return { text: say.join(' '), say };
}

// Nicht zurückgeschlagen, und die Antwort des Gegners holt weniger als das, was schon fehlt?
const skipped = (fen, uci, best, reply, last) => Boolean(reply && !(reply.mate > 0) && unanswered(uci, best, last) && materialGain(new Chess(fen).move(toMove(uci)).after, reply.pv) < VALUE[last.captured]);

// Antwort des Gegners, fertig für die Tafel: Droht nichts Benennbares, kommt dazu, was verdorben ist (note). Fehlt schon eine Figur, weil
// man nicht zurückschlug, ist das der Grund und nicht der Bauer, der danach auch noch fällt
export function settled(reason, fen, uci, best, reply, last = null) {
  return !reason || (reason.text && !skipped(fen, uci, best, reply, last)) ? reason : { san: reason.san, phrase: reason.phrase, text: '', say: [], note: whatTurned(fen, uci, best, reply, last) };
}

// Der Gegner hat eben eine Figur geschlagen, und statt zurückzuschlagen zog man etwas anderes: der Satz dazu, sonst ''
export function unanswered(uci, best, last) {
  const at = (move) => move.slice(2, 4);
  return last?.captured && VALUE[last.captured] >= 3 && at(best.pv[0]) === last.to && at(uci) !== last.to ? unansweredPhrase(last.captured) : '';
}

// Was hätte der bessere Zug im gekippten Endspiel gebracht?
function kept(fen, best, kind) {
  const chess = new Chess(fen), move = chess.move(toMove(best.pv[0])), up = move.color === 'w' ? 1 : -1, say = [TURN[kind === 'drawLost' ? 'draw' : 'won']];
  const leads = move.piece === 'k' && kind !== 'drawLost' && squaresOf(chess, move.color).some(({ type, square }) => type === 'p' && Math.abs(square.charCodeAt(0) - move.to.charCodeAt(0)) <= 1 && (move.to[1] - square[1]) * up >= 1 && (move.to[1] - move.from[1]) * up >= 0);
  if (leads) say.unshift(TURN.lead);
  return { kind: 'turned', text: say.join(' '), say };
}

// Ein Opfer steht nur in der Tafel, dazu gibt es keine Aufnahme
const OFFERS = t('Das ist ein Opfer: Du gibst mehr her, als du bekommst, aber es lohnt sich.');
const PRIZES = ['wins', 'fork', 'promotion', 'skewer', 'pin'];

// Warum wäre der bessere Zug besser gewesen? Genau ein Grund, und nur einer, der den Unterschied zum gespielten Zug ausmacht:
// Wer die Dame verliert, will nicht hören, dass der bessere Zug einen Springer ins Spiel bringt. Geprüft wird an den beiden
// Varianten auf dem Brett. uci: gespielter Zug, best: Variante des besseren, reply: Antwort des Gegners (oder null).
// null: Es gibt keinen greifbaren Grund
export function mainReason(fen, uci, best, reply, { last = null } = {}) {
  const found = reasons(fen, best.pv[0], { pv: best.pv, score: best, last }), pick = (...kinds) => found.find(({ kind }) => kinds.includes(kind));
  const plain = (kind, text) => ({ kind, text, say: [text] });
  // Der bessere Zug nimmt selbst eine Figur, die mindestens so viel wert ist: Das sagt mehr als „Dann behältst du deinen Springer“
  const grabs = (type) => { const prey = new Chess(fen).get(best.pv[0].slice(2, 4)), prize = pick('wins'); return prize?.say.length && prey && VALUE[prey.type] >= Math.max(3, VALUE[type]) && materialGain(fen, best.pv) >= 2 ? prize : null; };
  // „behältst du“ nicht, wenn die Figur auch danach frei dasteht und der Gegner nur gerade Besseres zu tun hat
  const shaky = (from) => { const then = new Chess(fen), { to, from: left } = then.move(toMove(best.pv[0])); return !then.inCheck() && isHanging(then, left === from ? to : from); };
  // Fällt mit der Antwort des Gegners eine Figur (nicht bloss im Tausch), die der bessere Zug behält oder höchstens tauscht?
  const gone = () => {
    const line = [uci, ...reply.pv], stays = fallen(fen, best.pv), lost = swapped(fen, line), even = swapped(fen, best.pv);
    const [from, one] = [...fallen(fen, line)].find(([home, piece]) => piece.ply === 1 && VALUE[piece.type] >= 3 && !lost(piece) && (!stays.has(home) || even(stays.get(home)))) || [];
    return one ? grabs(one.type) || { ...plain('keep', (stays.has(from) || shaky(from) ? giftPhrase : keepPhrase)(one.type)), square: from } : null;
  };
  // ein fernes Matt hilft nicht weiter, wenn man gerade eine Figur einstellt: Dann zählt, dass man sie behält
  if (best.mate > 0) return (best.mate > 3 && reply && gone()) || pick('mate', 'forced-mate');
  if (best.mate < 0) return plain('doomed', WHY.doomed);
  // in verlorener Stellung schiebt auch der beste Zug das Matt meist nur auf
  // (droht das Matt erst weit weg und gewinnt der bessere Zug eine Figur, sagt das einem Anfänger mehr)
  const far = reply?.mate >= 4 && materialGain(fen, best.pv) >= 3 && winChance(best) >= 25 && pick(...PRIZES);
  if (far) return far;
  // Setzt der Gegner erst in vielen Zügen matt (mehr als 5: so weit nennt explainMistake es) und holt sich vorher eine Figur, geht es um sie
  const loses = reply?.mate > 5 && gone();
  if (loses) return loses;
  // (nachgerechnet mit Tiefe 18: ab 10 % kommt das Matt nach dem besseren Zug in 37 von 38 Stellungen nicht mehr, darunter oft doch)
  // (steht man auch danach verloren, zählt eher die Figur, die der bessere Zug nimmt: „Du hättest eine Figur gewinnen können“ und „Damit
  // hältst du länger durch“ widersprechen sich)
  if (reply?.mate > 0) return winChance(best) >= 10 ? plain('stops-mate', WHY.stopsMate) : (reply.mate > 1 && grabs('n')) || plain('delays', WHY.delays);
  if (best.pv[0].length > 4) return pick('promotion');
  // Zurückschlagen ist das Naheliegende, wenn sonst nur noch Kleineres fällt
  if (skipped(fen, uci, best, reply, last) && pick('wins', 'trade')) return pick('wins', 'trade');
  // der bessere Zug schlägt genau die Figur, die einen jetzt bestraft
  const strikes = reply && best.pv[0].slice(2, 4) === reply.pv[0].slice(0, 2);
  if (strikes && pick('wins')) return pick('wins');
  const line = [uci, ...(reply?.pv || [])], got = materialGain(fen, best.pv), had = materialGain(fen, line), lost = Math.min(0, got) - had;
  const trap = new Chess(fen).get(best.pv[0].slice(2, 4)) || pick('fork') || (reply && traps(fen, line, last)) ? null : traps(fen, best.pv, last);
  // (wer die Dame verliert, dem hilft der gefangene Läufer nicht)
  // (steht die Figur schon frei zum Schlagen, ist „kein sicheres Feld mehr“ nichts Neues)
  if (trap && VALUE[trap.type] >= lost && !isHanging(new Chess(fen), trap.square)) return trapReason(trap, false);
  const prize = pick(...PRIZES), turned = tilt(fen, best, reply);
  if (prize && got >= 1 && got >= lost && got > had) return prize;
  // Zurückschlagen: Der Gewinn gleicht nur aus, was der Gegner eben geschlagen hat
  if (got >= 1 && got >= lost && got > had && pick('trade')) return pick('trade');
  if (lost >= 1 && reply) {
    const played = new Chess(fen).move(toMove(uci)), answer = reasons(played.after, reply.pv[0], { pv: reply.pv, score: reply, last: played, who: 'er' })[0] || {};
    const gone = fallen(fen, line), stays = fallen(fen, best.pv), even = swapped(fen, line), piece = mainLoss(new Map([...gone].filter(([from, one]) => (!stays.has(from) || got > -1) && !(lost <= VALUE[one.type] - 1 && even(one)))), lost, answer);
    // (verliert auch der bessere Zug viel, wäre „behältst du“ zu viel versprochen)
    if (piece && got > -3) {
      // der Zug rettet genau diese Figur: Dann sagt er auch wie
      const saved = best.pv[0].slice(0, 2) === piece.from ? pick('rescue') : found.find(({ kind, square }) => kind === 'defend' && square === piece.from);
      // (eine geschützte darf danach getauscht werden)
      if (saved && (saved.kind === 'defend' || !stays.has(piece.from))) return saved;
      if (grabs(piece.type)) return grabs(piece.type);
      if (!stays.has(piece.from) && (piece.type === 'p' || !shaky(piece.from))) return { ...plain('keep', keepPhrase(piece.type)), square: piece.from };
      if (piece.type !== 'p') return { ...plain('keep', giftPhrase(piece.type)), square: piece.from };
    }
    if (theyQueen(fen, line) && !theyQueen(fen, best.pv)) return plain('stops-queen', WHY.stopsQueen);
    if (turned) return kept(fen, best, turned);
    if (strikes && got > -1 && pick('trade') && !pick('trade').text.endsWith(OFFERS)) return pick('trade');
    if (got > -1 && gone.size) return plain('keep', WHY.nothingLost);
    // wer danach klar besser steht, „verliert“ nicht weniger: Dann heisst es „Danach stehst du besser“ (coachSteps)
    return winChance(best) >= 60 ? null : { ...plain('keep', WHY.lessLost), less: true };
  }
  if (prize && got > -1) return prize;
  // Am Ende gleich viel auf dem Brett, aber jetzt fällt eine Figur, die der bessere Zug rettet: Dann ist das der Grund
  const falls = reply && got > -3 ? [...fallen(fen, line)].find(([, one]) => one.ply === 1 && VALUE[one.type] >= 3 && !swapped(fen, line)(one)) : null;
  if (falls && !fallen(fen, best.pv).has(falls[0])) return (best.pv[0].slice(0, 2) === falls[0] ? pick('rescue') : found.find(({ kind, square }) => kind === 'defend' && square === falls[0])) || { ...plain('keep', keepPhrase(falls[1].type)), square: falls[0] };
  return turned ? kept(fen, best, turned) : pick('king') || null;
}

// „Du hättest eine Figur gewinnen können“: Dann sagt der bessere Zug, welche. „Dann behältst du deinen Turm“ oder „Damit hältst du
// länger durch“ stimmt zwar auch, aber die versprochene Figur sucht man vergeblich. Rettet der Zug nebenbei eine wertvollere, steht das
// dahinter. main: mainReason, found: explainMove zum besseren Zug; gibt eine Liste
const NO_PIECE = ['keep', 'delays', 'defend', 'king'];
export function namesPiece(main, fen, best, found) {
  const prey = new Chess(fen).get(best.pv[0].slice(2, 4));
  if (!prey || VALUE[prey.type] < 3 || (main && !NO_PIECE.includes(main.kind))) return [main].filter(Boolean);
  const prize = found.find(({ kind, say }) => kind === 'wins' && say.length) || { kind: 'wins', text: takePhrase(prey.type), say: [takePhrase(prey.type)] };
  const saved = main?.kind === 'keep' && main.square ? new Chess(fen).get(main.square) : null;
  return saved && VALUE[saved.type] > VALUE[prey.type] ? [prize, main] : [prize];
}

// Waren mehrere Züge fast gleich gut wie der beste? Dann war nicht genau einer gesucht
export const severalGood = (lines) => lines.filter((line) => winChance(lines[0]) - winChance(line) <= 3).length >= 3;

// Fortsetzung der Variante in deutscher Schreibweise, mit Zugnummern: „3. Sf3 Sf6 4. c4“
export function lineText(fen, pv, count = 5) {
  const chess = new Chess(fen);
  const words = [];
  for (const uci of pv.slice(0, count)) {
    const turn = chess.turn(), number = chess.moveNumber();
    let move;
    try { move = chess.move(toMove(uci)); } catch { break; }
    words.push((turn === 'w' ? `${number}. ` : words.length ? '' : `${number}… `) + germanSan(move.san));
  }
  return words.join(' ');
}

const WEAKER = 10, LOST = 20;   // Prozentpunkte Gewinnchance hinter dem besten Zug; Gewinnchance, ab der nichts mehr „besser“ wird

// Erklärung eines Zugs: höchstens zwei Gründe { kind, text, say }. best: bester Zug der Stellung, last: Zug davor
// Zwei Sätze hintereinander mit „Damit …“ lesen sich holprig: Der zweite beginnt auf dem Bildschirm mit „Ausserdem …“
// (auf Englisch: „That wins …“, dann „It also protects …“ oder „You also attack …“)
export function varyStarts(texts) {
  const list = [];
  if (isEnglish()) {
    for (const text of texts) list.push(/^(That|With that,) /.test(list.at(-1) || '') ? text.replace(/^That (?!is |was |lets )(?=[a-z]+s )/, 'It also ').replace(/^With that, you (?=attack |win )/, 'You also ') : text);
    return list;
  }
  for (const text of texts) list.push(/^Damit /.test(list.at(-1) || '') ? text.replace(/^Damit (?=\p{Ll}+t du |besetzt |kontrolliert )/u, 'Ausserdem ') : text);
  return list;
}

// Der Zug schlägt einen Springer oder mehr: Dann sagt das auch die Stimme, sonst heisst es nur „König schlägt f2. Denn dein König muss aus
// dem Schach“, und dort stand die Dame. Nicht nötig, wenn der Grund es schon sagt; ein Tausch heisst Tausch
const TELLS_ALL = ['mate', 'forced-mate', 'fork', 'promotion', 'trade', 'trap'], PAWN = gainPhrase(t('einen Bauern'));
function namePrey(fen, { pv }, found) {
  const move = new Chess(fen).move(toMove(pv[0])), [first] = found;
  if (!first || !move.captured || VALUE[move.captured] < 3 || TELLS_ALL.includes(first.kind) || first.say.includes(WHY.takeAttacker)) return found;
  const back = pv[1]?.slice(2, 4) === move.to, bare = first.kind === 'wins' && first.say.join() === PAWN;
  if (back && bare) return [{ ...first, say: [WHY.trade, PAWN] }, ...found.slice(1)];
  if (first.kind === 'wins' && first.say.length && !bare) return found;
  // (gibt man mehr her, als man schlägt, ist es ein Opfer: Das steht nur da)
  if (back && VALUE[move.piece] > VALUE[move.captured]) return found;
  const swap = materialGain(fen, pv) >= 1 ? gainPhrase(MORE) : WHY.trade, say = [takePhrase(move.captured), ...(back ? [swap] : [])];
  if (['wins', 'takes'].includes(first.kind)) return [{ ...first, say }, ...(back ? [] : found.slice(1))];
  if (back) return [{ kind: 'takes', text: tr`${upper(pieceOf(move.piece, 'dein'))} schlägt ${pieceOf(move.captured, 'gegner', true)}. ${swap}`, say }];
  return [{ kind: 'takes', text: tr`${upper(pieceOf(move.piece, 'dein'))} schlägt ${pieceOf(move.captured, 'gegner', true)}.`, say }, ...found.filter(({ kind }) => kind !== 'takes')];
}

// Greift nach dem Zug eine Figur dahinter Dame oder Turm an, die dem Gegner so noch nicht drohte? Dann ist es kein „ruhiger Zug“
function uncovered(fen, uci) {
  const before = new Chess(fen), after = new Chess(fen), { color, to } = after.move(toMove(uci));
  const hit = squaresOf(after, other(color)).filter(({ type }) => 'qr'.includes(type)).sort((a, b) => VALUE[b.type] - VALUE[a.type]).find(({ type, square }) => after.attackers(square, color).some((from) => from !== to && !before.attackers(square, color).includes(from) && (VALUE[after.get(from).type] < VALUE[type] || !after.attackers(square, other(color)).length)) && captureGain(after, square, color) > 0);
  return hit ? [{ kind: 'attack', text: tr`Damit greifst du ${pieceOf(hit.type, 'gegner', true)} auf ${hit.square} an.`, say: [attackPhrase(hit.type)] }] : [];
}

// Rangliste, in der eine Figur, die man umsonst nehmen kann, vor einem ruhigen Zug steht, wenn beides fast gleich gut ist (Gewinnchance):
// Ein Anfänger versteht sonst nicht, warum er sie stehen lassen soll. Nicht, wenn der erste Zug bald mattsetzt, selbst eine Figur
// schlägt oder klar mehr einbringt; Gabel, Spiess und gefangene Figur gehen vor, ausser es steht ein Turm oder eine Dame frei.
// Schlägt der erste Vorschlag dieselbe Figur mit demselben Zug bloss später, dann lieber gleich
const AS_GOOD = 3, SOON = 5, LESSON = ['fork', 'skewer', 'promotion', 'trap'];
export function freeFirst(fen, lines) {
  const [first] = lines, chess = new Chess(fen), color = chess.turn();
  const prey = ({ pv }) => { const piece = chess.get(pv[0].slice(2, 4)); return piece && piece.color !== color ? VALUE[piece.type] : 0; };
  if (!first || first.mate < 0 || (first.mate > 0 && first.mate <= 3) || first.pv[0].length > 4 || prey(first) >= 3) return lines;
  // frei: höchstens ein Bauer geht dafür weg, oder es ist die Dame für etwas viel Kleineres
  const worth = (line) => captureGain(chess, line.pv[0].slice(2, 4), color), near = ({ mate }) => !(first.mate > 0 && first.mate <= SOON) || (mate > 0 && mate <= first.mate + 1);
  const free = lines.slice(1).filter((line) => prey(line) >= 3 && !(line.mate < 0) && near(line) && winChance(first) - winChance(line) <= AS_GOOD && worth(line) >= Math.min(4, prey(line) - 1))
    .map((line) => ({ line, kept: keptGain(fen, line.pv), later: first.pv.slice(1).includes(line.pv[0]) }))
    .filter(({ kept, later }) => kept >= 3 || (later && kept > 0)).sort((a, b) => b.kept - a.kept)[0];
  return free && (free.later || materialGain(fen, first.pv) < free.kept + 2) && (prey(free.line) >= 5 || !LESSON.includes(explainMove(fen, first)[0]?.kind)) ? [{ ...free.line, lifted: lines.indexOf(free.line) }, ...lines.filter((line) => line !== free.line)] : lines;
}
// die Rangliste, wie Stockfish sie sieht: Eingestuft wird daran, sonst hielte Chessie wegen fast gleich guter Züge öfter an. Wer den
// Zug spielt, der vorgerückt ist, hat aber den besten gespielt
export function asRated(lines, uci = '') {
  const [first, ...others] = lines;
  return !first?.lifted || first.pv[0] === uci ? lines : [...others.slice(0, first.lifted), first, ...others.slice(first.lifted)];
}

export function explainMove(fen, line, { best = line, last = null } = {}) {
  let found = reasons(fen, line.pv[0], { pv: line.pv, score: line, last });
  const trap = new Chess(fen).get(line.pv[0].slice(2, 4)) || found.some(({ kind }) => ['mate', 'forced-mate', 'fork'].includes(kind)) ? null : traps(fen, line.pv, last);
  if (trap) found = [trapReason(trap, false), ...found.filter(({ kind }) => !['attack', 'wins'].includes(kind))];
  const plain = (kind, text = WHY[kind], say = [text]) => ({ kind, text, say });
  if (best.mate < 0) return [...found.filter((r) => r.kind === 'evade'), plain('doomed')];
  found = namePrey(fen, line, found);
  if (!found.length) found = uncovered(fen, line.pv[0]);
  if (winChance(best) - winChance(line) >= WEAKER) return [...found.slice(0, 1), plain('weaker')];
  // (nach „Damit schlägst du die Figur, die dir Schach gibt“ nicht nochmals „Damit schlägst du“)
  if (found.length) return found.slice(0, 2).map((one, i, two) => (i && one.say.includes(WHY.swap) && two[0].say.includes(WHY.takeAttacker) ? { ...one, say: [EVEN] } : one));
  if (winChance(line) >= LOST) return [plain('quiet')];
  return [best.pv[0] === line.pv[0] ? plain('lost') : plain('lost', t('Auch dieser Zug rettet deine Stellung nicht.'), [])];
}

// Drohung aus der Nullzug-Suche: nur wenn sich für die drohende Seite wirklich etwas ändert.
// now = Bewertung aus Sicht der Seite am Zug, line = bester Zug des Gegners, wenn man nichts täte
export function explainThreat(fen, now, line) {
  const gainForThem = winChance(line) - (100 - winChance(now));
  const found = reasons(fen, line.pv[0], { pv: line.pv, score: line, who: 'er' });
  const sharp = found.find((r) => ['mate', 'forced-mate', 'fork', 'wins', 'promotion'].includes(r.kind));
  // ein Matt mit dem nächsten Zug auch, wenn man längst verloren steht (es sei denn, nichts hilft mehr dagegen)
  const next = sharp?.kind === 'mate' && line.mate === 1 && now.mate !== -1;
  if (!sharp || (gainForThem < 10 && !next)) return null;
  const text = sharp.kind === 'forced-mate' ? tr`Das führt zum Matt in ${line.mate} Zügen, wenn du nichts dagegen tust.` : sharp.text;
  return { uci: line.pv[0], mate: sharp.kind === 'mate', small: sharp.kind === 'wins' && sharp.gain < 2, text, say: sharp.say };
}

// Schiebt der Zug uci die Drohung nur auf? Nur nach einem Schach: Sonst schlägt der Gegner gleich zu, und für „Kümmere dich im nächsten
// Zug darum“ ist es zu spät. Die bedrohte Figur steht noch dort und hängt, und der Angreifer lebt noch
export function threatStays(fen, uci, threatUci) {
  const chess = new Chess(fen), target = threatUci.slice(2, 4), prize = chess.get(target), hunter = chess.get(threatUci.slice(0, 2));
  if (!prize || VALUE[prize.type] < 3 || !hunter || prize.type === 'k') return false;
  chess.move(toMove(uci));
  const still = (square, piece) => { const now = chess.get(square); return now?.type === piece.type && now.color === piece.color; };
  return chess.inCheck() && still(target, prize) && still(threatUci.slice(0, 2), hunter) && isHanging(chess, target);
}

// Fällt gleich nach dem Zug der Variante eine Figur, die schon vorher angegriffen war, oder wird ein Bauer umgewandelt, und bekommt man
// nichts Gleichwertiges dafür? Dann rettet auch der beste Zug sie nicht. Schiebt der Gegner zuerst ein Schach ein, zählt sein nächster Zug,
// wenn er schon jetzt ginge. { san, phrase, say } der Antwort des Gegners oder null
export function stillFalls(fen, line) {
  const [uci, first, , second, third = ''] = line.pv;
  if (!first || materialGain(fen, line.pv) > -2) return null;
  const falls = fallsTo(fen, uci, first, line.pv[2]);
  if (falls || !second) return falls;
  const chess = new Chess(fen);
  try { chess.move(toMove(uci)); const gain = captureGain(chess, second.slice(2, 4), chess.turn()), move = chess.move(toMove(first)); return gain >= 2 && chess.inCheck() && !move.captured ? fallsTo(fen, uci, second, third) : null; } catch { return null; }
}
function fallsTo(fen, uci, reply, back = '') {
  const chess = new Chess(fen);
  const at = reply.slice(2, 4), aimed = chess.attackers(at, other(chess.turn())).includes(reply.slice(0, 2)), ready = chess.get(reply.slice(0, 2))?.type === 'p';
  let own, move, again;
  try { own = chess.move(toMove(uci)); move = chess.move(toMove(reply)); again = back.slice(2, 4) === at ? chess.move(toMove(back)) : null; } catch { return null; }
  // Die Figur, die eben zog, ist ein Opfer oder ein Tausch und keine alte Gefahr
  const big = VALUE[move.captured] >= 3 && aimed && at !== own.to, worth = (one) => VALUE[one?.captured] || 0;
  if (!(big || (move.promotion && ready)) || worth(move) + (move.promotion ? VALUE[move.promotion] - 1 : 0) - worth(own) - worth(again) < 2) return null;
  return { san: germanSan(move.san), phrase: movePhrase(move), say: big ? [gainPhrase(FALLS[move.captured], 'er')] : [] };
}

// Verhindert der Zug uci das drohende Matt threatUci?
export function stopsMate(fen, uci, threatUci) {
  const chess = new Chess(fen);
  chess.move(toMove(uci));
  try { chess.move(toMove(threatUci)); } catch { return true; }
  return !chess.isCheckmate();
}

// Was sagt Chessie zu einem Zug, wenn ein Matt droht? line: seine Variante. Kommt darin trotzdem ein Matt, hat er es nur aufgeschoben.
// san: der drohende Zug, für die Tafel; ohne ihn die Worte der Stimme
export function mateAnswer(fen, line, threatUci, san = '') {
  if (!stopsMate(fen, line.pv[0], threatUci)) return san ? tr`Vorsicht, das Matt mit ${san} droht trotzdem weiter.` : WHY.mateStays;
  if (line.mate < 0) return WHY.delays;
  return san ? tr`Damit verhinderst du das drohende Matt mit ${san}.` : WHY.stopsMate;
}

// Wehrt der Zug uci die Drohung threatUci ab? Nur wo es sich sicher sagen lässt: Matt, oder eine Figur ginge verloren.
// Ein Schach dazwischen schiebt die Drohung nur auf
export function parries(fen, uci, threatUci) {
  if (threatUci.length > 4) return false;
  const chess = new Chess(fen), target = threatUci.slice(2, 4), prize = chess.get(target);
  chess.move(toMove(uci));
  if (chess.inCheck()) return false;
  const after = new Chess(chess.fen());
  try { after.move(toMove(threatUci)); } catch { return true; }
  if (after.isCheckmate()) return false;
  return Boolean(prize) && !isHanging(chess, target);
}

// Droht nur ein Bauer, und lässt ihn ein Zug zu, der fast so gut ist wie der beste, dann ist das keine Warnung wert (Bauernopfer)
export const harmless = (fen, lines, threat) => threat.small && lines.some((line) => winChance(lines[0]) - winChance(line) <= 3 && !parries(fen, line.pv[0], threat.uci));

// „Chance verpasst“, und die Antwort des Gegners holt trotzdem eine Figur oder setzt matt (reason: explainMistake): Dann gehört das dazu
// (nicht, wenn man mit dem Zug selbst gleich viel geschlagen hat). fen: Stellung vor dem Zug uci
export function priceOf(grade, reason, fen, uci, reply) {
  if (grade !== 'missed' || !reason?.text || reply.mate < 0) return null;   // (setzt man danach selbst matt, ist die Figur ein Opfer)
  const falls = ['trap', 'wins', 'fork'].includes(reason.kind) && VALUE[reason.falls] >= 3 && materialGain(fen, [uci, ...reply.pv]) <= -2;
  return falls || ['mate', 'forced-mate'].includes(reason.kind) ? reason : null;
}

// was die Fehler-Erklärung zu einem Grund noch zeigt und sagt: genauere Worte zu den Aufnahmen, ein Zusatz nur zum Lesen, warum die
// Deckung nicht reicht, was der Zug schlägt, Tausch-Waage, wer die Figur deckt, was niemand deckt, die Zugfolge zum Vorspielen
export const extras = (reason) => Object.fromEntries(['tell', 'extra', 'cheaper', 'takes', 'scales', 'guard', 'aim', 'line', 'pawn'].filter((key) => reason?.[key]).map((key) => [key, reason[key]]));

// Verliert man mit dem zweiten Zug des Gegners eine Figur? { text, say, tell, line } oder null
function secondBlow(fen, pv, last) {
  const lost = -materialGain(last.before, [last.from + last.to + (last.promotion || ''), ...pv]), line = lost >= 2 ? sequel(fen, pv, 1) : null, words = line && FALLS[line.type],
    // (sicher auch, wenn man vorher etwas geschlagen hat: eine Figur oder mehr fehlt am Ende, und auf dem Feld schlägt niemand zurück)
    soon = fallsSoon(fen, line, lost, lost >= 3 && pv[3]?.slice(2, 4) !== line?.cross);
  return soon ? { text: tr`Dann folgt zum Beispiel ${line.sans.slice(1).join(', ')}. ${inTheEnd(words)}`, say: [inTheEnd(words)], line, ...soon } : null;
}

// Zuerst fällt nur ein Bauer, und kurz darauf eine Figur, die auch am Ende fehlt (Läufer schlägt g7, dann den Turm auf h8): Dann ist
// die Figur der Grund und nicht der Bauer
function afterPawn(fen, pv, last) {
  const line = sequel(fen, pv, 3), stages = calmStages(fen, pv), lost = Math.min(stages.length ? stages.at(-1) : 0, stages.end) - (last?.captured ? VALUE[last.captured] : 0);
  if (!line?.type || line.moves[0].slice(2, 4) === line.cross || Math.abs(VALUE[line.type] - lost) > 1 || lost < 3) return null;
  const end = inTheEnd(FALLS[line.type]);
  return { text: tr`Dann folgt zum Beispiel ${line.sans.slice(1).join(', ')}. ${end}`, say: [end], line, ...fallsSoon(fen, line, lost) };
}
// Ist der Bauer auf square ein Freibauer kurz vor der Umwandlung? Ein Feld davor immer, zwei Felder davor, wenn ihn kein Bauer aufhält
function nearQueen(chess, square) {
  const { color } = chess.get(square), up = color === 'w' ? 1 : -1, rank = Number(square[1]), left = color === 'w' ? 8 - rank : rank - 1, file = square.charCodeAt(0);
  return left === 1 || (left === 2 && ![-1, 0, 1].some((side) => { const at = chess.get(String.fromCharCode(file + side) + (rank + up)); return at?.type === 'p' && at.color !== color; }));
}

const NEARLY = t('Er war kurz davor, eine Dame zu werden.');

// Warum war der Zug schlecht? Antwort des Gegners auf die neue Stellung erklären
// (kind, falls: die Art des Grunds und die Figur, die fällt; daraus macht notebook.js das Thema)
export function explainMistake(fenAfter, line, last = null) {
  const chess = new Chess(fenAfter), hope = chess.get(line.pv[0].slice(2, 4))?.type === 'p' && nearQueen(chess, line.pv[0].slice(2, 4));
  const move = chess.move(toMove(line.pv[0]));
  const found = reasons(fenAfter, line.pv[0], { pv: line.pv, score: line, last, who: 'er' });
  const telling = ['mate', 'forced-mate', 'fork', 'wins', 'promotion', 'pin', 'skewer', 'attack', 'check'];
  // eine gefangene Figur sagt mehr als der Angriff auf sie
  const trap = move.captured || found.some(({ kind }) => ['mate', 'forced-mate', 'fork'].includes(kind)) ? null : traps(fenAfter, line.pv, last);
  const sharp = trap ? trapReason(trap, true) : found.find((r) => telling.includes(r.kind)) || null;
  // greift der Zug nur etwas an, und mit dem nächsten fällt eine Figur, dann ist das der Grund. (Fehlt jeder Grund, bleibt es dabei:
  // Was man auf den ersten Blick nicht sieht, ist kein Anlass, die Partie anzuhalten)
  const later = !trap && last?.before && ['attack', 'check'].includes(sharp?.kind) ? secondBlow(fenAfter, line.pv, last) : null;
  if (later) return { san: germanSan(move.san), phrase: movePhrase(move), kind: 'wins', falls: later.line.type, ...later };
  // Endet die Variante mitten im Schlagen, ist die Figur trotzdem weg
  if (!sharp && move.captured && VALUE[move.captured] >= 3 && last?.before) {
    const all = [last.from + last.to + (last.promotion || ''), ...line.pv];
    if (-materialGain(last.before, all) >= 2 && !swapped(last.before, all)({ type: move.captured, square: move.to, ply: 1 })) return { san: germanSan(move.san), phrase: movePhrase(move), kind: 'wins', falls: move.captured, text: tr`${upper(pieceOf(move.piece, 'gegner'))} schlägt ${pieceOf(move.captured, 'dein', true)}.`, say: [gainPhrase(FALLS[move.captured], 'er')] };
  }
  // nur ein Bauer (pawn): Fällt danach mehr, ist das der Grund; stand er kurz vor der Umwandlung, sagt Chessie das dazu
  const pawn = !trap && sharp?.kind === 'wins' && move.captured === 'p' && !sharp.line && sharp.text.endsWith(`${pieceOf('p', 'dein', true)}.`), more = pawn ? afterPawn(fenAfter, line.pv, last) : null;
  if (more) return { san: germanSan(move.san), phrase: movePhrase(move), kind: 'wins', falls: more.line.type, ...more };
  if (pawn && hope) return { san: germanSan(move.san), phrase: movePhrase(move), kind: 'wins', falls: 'p', text: `${sharp.text} ${NEARLY}`, say: sharp.say, extra: NEARLY };
  return { san: germanSan(move.san), text: sharp ? sharp.text : '', phrase: movePhrase(move), say: sharp ? sharp.say : [], ...(sharp && { kind: sharp.kind }), ...((trap || sharp?.line || move.captured) && { falls: trap?.type || sharp?.line?.type || move.captured }), ...(['attack', 'check'].includes(sharp?.kind) && { bare: true }), ...(pawn && { pawn }), ...(trap && { trap }), ...extras(sharp) };
}
