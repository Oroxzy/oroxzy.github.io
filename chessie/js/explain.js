// Warum ist ein Zug gut? Stockfish liefert nur Zahlen und Zugfolgen; hier werden daraus mit chess.js Gründe gesucht
// und in Sätze gefasst. Reine Funktionen ohne Browser.
import { Chess } from '../vendor/chess.js/chess.js';
import { PIECE, VALUE, SIDE, germanSan, winChance, pieceOf } from './judge.js';
import { WHY, THEIRS, movePhrase, forkPhrase, gainPhrase, inTheEnd, MORE, mateIn, checkPhrase, attackPhrase, rescuePhrase, developText, protectPhrase } from './phrases.js';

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
// und hören auf, wenn es sich nicht mehr lohnt. Fesselungen zählen nicht
export function captureGain(chess, square, color) {
  if (!chess.attackers(square, color).length) return 0;
  const board = new Chess(chess.fen(), { skipValidation: true });
  const take = (side, prize) => {
    const worth = (from) => VALUE[board.get(from).type];
    const from = board.attackers(square, side).sort((a, b) => worth(a) - worth(b))[0];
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
    if (front !== 'p' && front !== 'k' && VALUE[back] > VALUE[front] && VALUE[back] > VALUE[piece.type]) return { kind: 'pin', front, back };
    if (VALUE[front] > VALUE[back] && VALUE[front] > VALUE[piece.type] && back !== 'p') {
      const moved = new Chess(chess.fen(), { skipValidation: true });
      moved.remove(found[0].square);
      if (captureGain(moved, found[1].square, piece.color) > 0) return { kind: 'skewer', front, back };
    }
  }
  return null;
}

// Materialgewinn entlang der Variante: erste ruhige Stelle (kein Schlagabtausch im Gang), und am Ende der Variante
// noch immer da. Endet die Variante mitten im Schlagen, wird nichts behauptet.
export function materialGain(fen, pv) {
  const chess = new Chess(fen);
  const color = chess.turn();
  const start = material(chess, color);
  const plies = [];
  for (const uci of pv.slice(0, 10)) {
    let move;
    try { move = chess.move(toMove(uci)); } catch { break; }
    plies.push({ diff: material(chess, color) - start, noisy: Boolean(move.captured || move.promotion) });
  }
  if (!plies.length) return 0;
  const quiet = plies.filter((ply, i) => i + 1 < plies.length ? !plies[i + 1].noisy : !ply.noisy);
  if (!quiet.length) return 0;
  return Math.min(quiet[0].diff, quiet[quiet.length - 1].diff);
}

// Was kostet der gespielte Zug an Material, in Bauern? lost: gegenüber dem besten Zug (was auch der nicht rettet, zählt
// nicht); hit: was der Gegner gleich mit seinem nächsten Zug holt. best, reply: Varianten { pv } vor und nach dem Zug
export function moveCost(fen, uci, best, reply) {
  const lost = Math.max(0, Math.min(0, materialGain(fen, best.pv)) - materialGain(fen, [uci, ...(reply?.pv || [])]));
  if (!reply) return { lost, hit: 0 };
  const chess = new Chess(fen);
  chess.move(toMove(uci));
  const square = reply.pv[0].slice(2, 4);
  return { lost, hit: chess.get(square) ? captureGain(chess, square, chess.turn()) : 0 };
}

// Was gewinnt der Zug auf der Stelle, in Bauern? Die geschlagene Figur, weniger was der Gegner auf demselben Feld
// zurückschlägt und was er im Zug davor (last) selbst geschlagen hat
export function prizeOf(fen, uci, reply, last = null) {
  const move = new Chess(fen).move(toMove(uci));
  if (!move.captured) return 0;
  return VALUE[move.captured] - (reply?.pv[0].slice(2, 4) === move.to ? VALUE[move.promotion || move.piece] || 0 : 0) - (last?.captured ? VALUE[last.captured] : 0);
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
  if (gain >= 8 && won.has('q')) return 'eine Dame';
  if (gain >= 5 && gain < 8 && won.has('r')) return 'einen Turm';
  if (gain >= 3 && gain < 5 && (won.has('n') || won.has('b'))) return 'eine Figur';
  return gain < 2 && won.has('p') ? 'einen Bauern' : MORE;
}

// so heisst der Verlust, wenn die Figur gleich mit dem ersten Zug fällt
const FALLS = { q: 'eine Dame', r: 'einen Turm', b: 'eine Figur', n: 'eine Figur', p: 'einen Bauern' };

// Züge nach dem ersten, bis der Gewinn auf dem Brett steht (höchstens vier), in deutscher Schreibweise
function sequel(fen, pv, gain) {
  const chess = new Chess(fen), color = chess.turn(), start = material(chess, color), sans = [];
  for (const uci of pv.slice(0, 5)) {
    try { sans.push(germanSan(chess.move(toMove(uci)).san)); } catch { break; }
    if (sans.length > 1 && chess.turn() !== color && material(chess, color) - start >= gain) return sans.slice(1);
  }
  return [];
}

const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`);

// gleiche Figuren zusammenfassen: ['r', 'r', 'n'] → „zwei Türme“, „den Springer“; mine: „deine beiden Türme“, „deinen Springer“
const MANY = { q: 'Damen', r: 'Türme', b: 'Läufer', n: 'Springer' };
const grouped = (types, mine) => [...new Set(types)].map((type) => { const n = types.filter((t) => t === type).length; return n > 1 ? `${mine ? `deine ${n > 2 ? 'drei' : 'beiden'}` : n > 2 ? 'drei' : 'zwei'} ${MANY[type]}` : mine ? pieceOf(type, 'dein', true) : PIECE[type].den; });
const upper = (text) => text[0].toUpperCase() + text.slice(1);

// Fesselung und Spiess mit Namen (Bildschirm); mine: Es trifft deine Figuren
export const pinText = (front, back, mine = false) => `Fesselung! ${upper(pieceOf(front, mine ? 'dein' : 'gegner'))} kann ${mine ? 'dann ' : ''}kaum weg, weil dahinter ${mine ? pieceOf(back, 'dein') : `${back === 'q' ? 'die' : 'der'} ${PIECE[back].name}`} steht.`;
export const skewerText = (front, back, mine = false) => `Spiess! ${upper(pieceOf(front, mine ? 'dein' : 'gegner'))} muss ${mine ? 'dann ' : ''}ausweichen, und ${mine ? `der Gegner schlägt ${pieceOf(back, 'dein', true)}` : `dann schlägst du ${PIECE[back].den}`} dahinter.`;

// Gründe für einen Zug, wichtigster zuerst. score aus Sicht der Seite, die zieht (Stockfish), pv beginnt mit dem Zug.
// last: Zug davor (chess.js, verbose); schlägt man darauf zurück, zählt das eben Verlorene mit.
// who: 'du' = Vorschlag für die Seite am Zug, 'er' = der Gegner könnte so ziehen (Drohung, Antwort auf einen Fehler)
// Rückgabe: Liste { kind, text, say }; say = Bausteine für die Stimme (phrases.js), gesprochen gleich nach dem Zug
export function reasons(fen, uci, { pv = [uci], score = null, last = null, who = 'du' } = {}) {
  const before = new Chess(fen);
  const color = before.turn();
  const enemy = other(color);
  const wasHanging = isHanging(before, uci.slice(0, 2));
  const hangingBefore = squaresOf(before, color).filter((p) => p.square !== uci.slice(0, 2) && isHanging(before, p.square)).map((p) => p.square);
  const inCheck = before.inCheck();
  const after = new Chess(fen);
  const move = after.move(toMove(uci));
  const out = [];
  const add = (kind, text, say = [text]) => out.push({ kind, text, say: [say].flat() });
  const his = who === 'er';
  const actor = (type) => upper(pieceOf(type, his ? 'gegner' : 'dein'));            // die ziehende Figur
  const target = (type) => pieceOf(type, his ? 'dein' : 'gegner', true);            // die getroffene, im Akkusativ
  const me = actor(move.piece), must = `darum ${his ? 'musst du' : 'muss der Gegner'} sofort reagieren`;

  if (after.isCheckmate()) { add('mate', his ? THEIRS.mate : WHY.mate); return out; }
  const matesSoon = score && score.mate > 0 && score.mate <= 5;
  if (matesSoon) add('forced-mate', his ? mateIn(score.mate, who) : `Das führt zum Matt in ${score.mate} Zügen, egal was der Gegner spielt.`, mateIn(score.mate, who));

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
    add('fork', `Gabel! ${now} greift ${list(grouped(strong.slice(0, 3).map((p) => p.type), his))} gleichzeitig an.`, forkPhrase(strong.slice(0, 2).map((p) => p.type), who));
  }
  if (move.promotion) add('promotion', `${me} erreicht die letzte Reihe und wird ${move.promotion === 'q' ? 'zur Dame' : move.promotion === 'r' ? 'zum Turm' : move.promotion === 'b' ? 'zum Läufer' : 'zum Springer'}.`, []);
  if (gain >= 1) {
    // Fällt gleich mit dem ersten Zug eine Figur, die mehr wert ist als das, was sofort zurückgeschlagen wird, dann heisst
    // sie auch so: Wer die Dame für einen Läufer verliert, verliert seine Dame und nicht „Material“
    const back = move.captured && pv[1]?.slice(2, 4) === landed ? move.piece : '', prize = move.captured ? VALUE[move.captured] - (back ? VALUE[back] || 0 : 0) - lost : 0;
    const named = prize >= 2 && gain >= (back ? 2 : 1) ? FALLS[move.captured] : '', words = named || gainWords(gain, winnings(fen, pv, his));
    // was man selbst eben dafür geschlagen hat, gehört dazu
    const paid = his && lost && !back ? ` Du hast dafür nur ${pieceOf(last.captured, 'gegner', true)} bekommen.` : back && back !== 'k' && !move.promotion ? ` ${his ? 'Du bekommst dafür nur' : 'Der Gegner bekommt dafür nur'} ${pieceOf(back, his ? 'gegner' : 'dein', true)}.` : '';
    if (named) add('wins', `${me} schlägt ${target(move.captured)}. ${gainPhrase(words, who)}${paid}`, gainPhrase(words, who));
    else if (move.captured && prize >= 1 && words === FALLS[move.captured]) add('wins', `${me} schlägt ${target(move.captured)}. ${gainPhrase(words, who)}`, gainPhrase(words, who));
    else if (his) {
      // Der Verlust kommt erst ein paar Züge später: Dann passt „Bauer schlägt Bauer, das kostet dich eine Figur“ nicht
      const next = sequel(fen, pv, gain);
      if (next.length || !move.promotion) add('wins', `${move.captured ? `${me} schlägt ${target(move.captured)}. ` : ''}${next.length ? `Dann folgt zum Beispiel ${next.join(', ')}. ` : ''}${inTheEnd(words)}`, inTheEnd(words));
    } else if (!move.promotion) add('wins', words === MORE ? gainPhrase(words) : `Mit dieser Zugfolge gewinnst du ${words}.`, gainPhrase(words));
    if (out.at(-1)?.kind === 'wins') out.at(-1).gain = gain;
  }
  if (inCheck && !(score && score.mate > 0)) add('evade', move.piece === 'k' ? WHY.kingOut : move.captured ? `${me} schlägt die Figur, die dir Schach gibt.` : `${me} stellt sich schützend vor deinen König.`, move.piece === 'k' ? WHY.kingOut : move.captured ? WHY.takeAttacker : WHY.block);
  const line = lineMotif(after, landed);
  if (line && safe) {
    if (line.kind === 'pin') add('pin', pinText(line.front, line.back, his), his ? THEIRS.pin : WHY.pin);
    else add('skewer', skewerText(line.front, line.back, his), his ? THEIRS.skewer : WHY.skewer);
  }
  const castled = move.isKingsideCastle() || move.isQueensideCastle();
  if (castled) add('castle', WHY.castle);
  // greift nicht die gezogene Figur selbst den König an, hat sie einer anderen den Weg frei gemacht (bei der Rochade: dem Turm)
  if (after.inCheck() && !fork) {
    if (castled || strong.some((p) => p.type === 'k')) add('check', `${castled ? actor('r') : now} gibt Schach, ${must}.`, checkPhrase(who));
    else add('check', his ? THEIRS.discovered : WHY.discovered);
  }
  if (lost && gain < 1) { const even = VALUE[move.captured] >= lost; add('trade', even ? `${me} schlägt zurück, es ist also ein Tausch.` : `${me} schlägt zurück. ${WHY.partly}`, even ? WHY.swap : WHY.partly); }
  else if (move.captured && gain < 1 && pv[1]?.slice(2, 4) === landed) add('trade', `${me} schlägt ${target(move.captured)}. ${WHY.trade}`, WHY.trade);
  else if (move.captured && gain < 1) add('takes', `${me} schlägt ${target(move.captured)}.`, []);
  if (wasHanging && safe && !inCheck && !move.captured) add('rescue', rescuePhrase(move.piece));
  const saved = hangingBefore.filter((s) => after.get(s) && after.get(s).color === color && !isHanging(after, s));
  if (saved.length && !inCheck) add('defend', `Damit schützt du ${pieceOf(after.get(saved[0]).type, 'dein', true)} auf ${saved[0]}.`, protectPhrase(after.get(saved[0]).type));
  const threat = strong.length === 1 && strong[0].type !== 'k' ? strong[0] : null;
  if (threat && safe) add('attack', `${now} greift ${target(threat.type)} auf ${threat.square} an.`, attackPhrase(threat.type, who));

  const moveNumber = Number(fen.split(' ')[5]);
  if (moveNumber <= 12 && !inCheck) {
    const home = color === 'w' ? '1' : '8';
    if ((move.piece === 'n' || move.piece === 'b') && move.from[1] === home) add('develop', developText(move.piece));
    if (move.piece === 'p' && CENTER.includes(landed)) add('center', WHY.center);
    else if (!move.captured && move.piece !== 'k' && move.piece !== 'q' && move.piece !== 'r') {
      const watched = CENTER.filter((s) => after.attackers(s, color).includes(landed));
      if (watched.length) add('center', `${move.piece === 'p' ? 'Damit' : 'Von dort'} kontrolliert ${pieceOf(move.piece, 'dein')} ${watched.length > 1 ? 'die Felder' : 'das Feld'} ${list(watched)} im Zentrum.`, move.piece === 'p' ? WHY.watchPawn : WHY.watch);
    }
  }
  if (!out.length && move.piece === 'k' && !move.captured && squaresOf(after, color).length + squaresOf(after, enemy).length <= 12) add('king', WHY.king);
  if (score && score.mate > 5) add('forced-mate', `${his ? THEIRS.sure : WHY.sure} Chessie sieht ein Matt in ${score.mate} Zügen.`, his ? THEIRS.sure : WHY.sure);
  return out;
}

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
export function varyStarts(texts) {
  const list = [];
  for (const text of texts) list.push(/^Damit /.test(list.at(-1) || '') ? text.replace(/^Damit (?=\p{Ll}+t du |besetzt |kontrolliert )/u, 'Ausserdem ') : text);
  return list;
}

export function explainMove(fen, line, { best = line, last = null } = {}) {
  const found = reasons(fen, line.pv[0], { pv: line.pv, score: line, last });
  const plain = (kind, text = WHY[kind], say = [text]) => ({ kind, text, say });
  if (best.mate < 0) return [...found.filter((r) => r.kind === 'evade'), plain('doomed')];
  if (winChance(best) - winChance(line) >= WEAKER) return [...found.slice(0, 1), plain('weaker')];
  if (found.length) return found.slice(0, 2);
  if (winChance(line) >= LOST) return [plain('quiet')];
  return [best.pv[0] === line.pv[0] ? plain('lost') : plain('lost', 'Auch dieser Zug rettet deine Stellung nicht.', [])];
}

// Drohung aus der Nullzug-Suche: nur wenn sich für die drohende Seite wirklich etwas ändert.
// now = Bewertung aus Sicht der Seite am Zug, line = bester Zug des Gegners, wenn man nichts täte
export function explainThreat(fen, now, line) {
  const gainForThem = winChance(line) - (100 - winChance(now));
  const found = reasons(fen, line.pv[0], { pv: line.pv, score: line, who: 'er' });
  const sharp = found.find((r) => ['mate', 'forced-mate', 'fork', 'wins', 'promotion'].includes(r.kind));
  if (!sharp || gainForThem < 10) return null;
  const text = sharp.kind === 'forced-mate' ? `Das führt zum Matt in ${line.mate} Zügen, wenn du nichts dagegen tust.` : sharp.text;
  return { uci: line.pv[0], mate: sharp.kind === 'mate', small: sharp.kind === 'wins' && sharp.gain < 2, text, say: sharp.say };
}

// Bleibt die bedrohte Figur nach dem Zug uci in Gefahr? Nur wo es sich sicher sagen lässt: Sie steht noch dort und hängt,
// und der Angreifer lebt noch. Auch ein Schach dazwischen schiebt die Drohung nur auf
export function threatStays(fen, uci, threatUci) {
  const chess = new Chess(fen), target = threatUci.slice(2, 4), prize = chess.get(target), hunter = chess.get(threatUci.slice(0, 2));
  if (!prize || VALUE[prize.type] < 3 || !hunter || prize.type === 'k') return false;
  chess.move(toMove(uci));
  const still = (square, piece) => { const now = chess.get(square); return now?.type === piece.type && now.color === piece.color; };
  return still(target, prize) && still(threatUci.slice(0, 2), hunter) && isHanging(chess, target);
}

// Verhindert der Zug uci das drohende Matt threatUci?
export function stopsMate(fen, uci, threatUci) {
  const chess = new Chess(fen);
  chess.move(toMove(uci));
  try { chess.move(toMove(threatUci)); } catch { return true; }
  return !chess.isCheckmate();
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

// Warum war der Zug schlecht? Antwort des Gegners auf die neue Stellung erklären
export function explainMistake(fenAfter, line, last = null) {
  const chess = new Chess(fenAfter);
  const move = chess.move(toMove(line.pv[0]));
  const found = reasons(fenAfter, line.pv[0], { pv: line.pv, score: line, last, who: 'er' });
  const telling = ['mate', 'forced-mate', 'fork', 'wins', 'promotion', 'pin', 'skewer', 'attack', 'check'];
  const sharp = found.find((r) => telling.includes(r.kind)) || null;
  return { san: germanSan(move.san), text: sharp ? sharp.text : '', phrase: movePhrase(move), say: sharp ? sharp.say : [] };
}
