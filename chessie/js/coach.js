// „Fehler erklären“ und der Rückblick auf die wichtigsten Momente: was nach einem Fehler, einem Patzer, einer verpassten
// Chance oder einem ausgenutzten Fehler des Gegners auf dem Brett zu zeigen ist (Vorführung: coach-show.js) und was in der
// Tafel „Dein letzter Zug“ steht. Rein, ohne DOM; geprüft in tests-coach.js.
// moment: { grade, uci, san, before, after (FEN vor und nach dem Zug), reply (uci), reason (explainMistake), gift: { uci, san }
// (der Zug des Gegners davor) oder null, better, betterUci, betterPhrase, why (Gründe aus explainMove), still (steht trotzdem
// gut), mate (so viele Züge vor dem Matt stand man, 0: keins), gifted (falsch: der Gegner hatte nichts geschenkt), free (eine Figur blieb umsonst stehen), fades (aber der Gewinn bleibt nicht: dann behauptet Chessie ihn auch nicht), shift (beim Patzer: Bewertung in Worten vorher und nachher), letters (die Zugfolge steht auch in Buchstaben da), again (dieselbe Warnung wie beim Zug davor), short (das Thema ist in dieser Partie schon zweimal ganz erklärt, notebook.js wellKnown: nur noch ein Schritt; 'chance': was man verpasst hat, 'reply': was der Gegner jetzt kann) } – app.js legt ihn aus der Einstufung an. pick, vary: Abwechslung der Stimme (variety.js).
import { Chess } from '../vendor/chess.js/chess.js';
import { captureGain, varyStarts } from './explain.js';
import { pieceOf } from './judge.js';
import { LEADS, STILL, MISSED_MATE, MISSED_PIECE, gradeWords, moveWords } from './phrases.js';

const square = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
const field = (uci) => [uci.slice(0, 2), uci.slice(2, 4)];
const texts = (why = []) => varyStarts(why.map(({ text }) => text)).join(' ');
const brief = (why) => texts(why.map((one) => ({ text: one.brief || one.text })));       // mit der Tausch-Waage darunter
// Zugfolge: nummerierte Pfeile, die Antworten dazwischen grau; mehr als drei sind nie deutlich zu sehen
const sequence = (line, kind) => line && { line: { moves: line.moves, cross: line.cross }, arrows: line.moves.map((uci, i) => ({ ...square(uci), kind: i % 2 ? 'reply' : kind, n: i + 1, faded: i < line.moves.length - 3 })) };
const marks = ({ scales, guard, aim } = {}) => ({ ...(scales && { scales }), ...(guard && { guard }), ...(aim && { aim }) });
// Überschrift mit einem Zug: bis „Leicht“ in Wörtern hinter einem Doppelpunkt, sonst (letters) in Schach-Buchstaben
const titled = (letters, phrase, words, short) => (!letters && phrase?.length ? `${words}: ${moveWords(phrase)}` : short);
const plain = { pick: (list) => list[0], vary: (list) => list };

export const MUCH = 20;                          // Prozentpunkte: ab hier war der andere Zug nicht nur „etwas“ besser

// Hat Chessie schon beim eigenen Zug davor wegen derselben Antwort des Gegners angehalten? Er hat sie nicht gespielt, und sie steht noch da.
// Ein drohendes Matt erklärt sie jedes Mal ganz
export function sameThreat(grades, index) {
  const now = grades[index], bad = (made) => ['mistake', 'blunder'].includes(made?.grade) && made.reply && made.reason?.text;
  return bad(now) && !/[Mm]att/.test(now.reason.text) ? [index - 2, index - 4].map((at) => grades[at]).some((then) => Boolean(then?.stopped && bad(then) && now.reply === then.reply && now.reason.text === then.reason.text)) : false;
}

// Schritte { title, text, say, fen, last, arrows, move, line (Zugfolge zum Vorspielen) }. arrows: Pfeile auf dem Brett, mine eigener Zug, gift Fehler des
// Gegners, threat was er jetzt kann, rank1 der bessere Zug; move: Den Zug macht eine durchscheinende Figur vor
export function coachSteps(moment, { pick, vary } = plain) {
  const { grade, uci, san, before, after, reply, reason, still, loss = 0, mate = 0, gifted = true } = moment, free = moment.piece || (moment.free && !moment.fades), gift = gifted && !mate && !moment.short ? moment.gift : null, more = mate ? MISSED_MATE[mate] : free && (!gift || grade !== 'missed') ? MISSED_PIECE : '', { letters, phrase } = moment;
  // was die Stimme zum Zug sagt, steht genauso da. „Da war mehr drin“ passt nicht vor „Hier war viel mehr drin“
  const fitting = gradeWords(grade, Boolean(gift) || (!mate && gifted)).filter((words) => grade !== 'missed' || !words.includes('mehr drin') || (loss < MUCH && !gift));
  const own = { fen: after, last: field(uci), move: null }, mine = { ...square(uci), kind: 'mine' }, words = [pick(fitting), ...(more ? [more] : [])], told1 = words.join(' '), played = titled(letters, phrase, 'Dein Zug', `Du hast ${san} gespielt`);
  if (grade === 'missed' || grade === 'found') {
    const missed = grade === 'missed', steps = [];
    if (gift) steps.push({ title: titled(letters, gift.phrase, 'Der Gegner spielte', `Der Gegner spielte ${gift.san}`), text: missed ? `${words[0].includes('Fehler') ? '' : 'Das war ein Fehler. '}${told1}` : 'Das war ein Fehler.', say: missed ? words : [], fen: before, last: field(gift.uci), arrows: [{ ...square(gift.uci), kind: 'gift' }], move: null });
    steps.push(missed
      ? { title: played, text: gift ? (loss < MUCH ? `Das ist nicht schlimm, aber ${free ? MISSED_PIECE.replace('Du', 'du') : 'da war mehr drin.'}` : free ? MISSED_PIECE : 'Hier war viel mehr drin.') : `${told1}${loss < MUCH || more ? '' : ' Hier war viel mehr drin.'}`, say: gift ? (free ? [MISSED_PIECE] : []) : words, ...own, arrows: [mine], ...(loss >= MUCH && moment.shift && moment.shift[0] !== moment.shift[1] && { shift: `Vorher: ${moment.shift[0]}. Jetzt: ${moment.shift[1]}.` }) }
      : { title: played, text: `${words[0]} ${brief((moment.why || []).slice(0, 1))}`.trim(), say: [...words, ...vary((moment.why || []).slice(0, 1).flatMap((why) => why.say || []))], ...own, arrows: [{ ...mine, kind: 'rank1' }], ...(moment.why?.[0]?.trap && { trap: moment.why[0].trap }), ...marks({ scales: moment.why?.[0]?.scales }) });
    return steps;
  }
  const first = { title: titled(letters, phrase, 'Dein Zug', `Dein Zug: ${san}`), text: told1, say: words, ...own, arrows: [mine] };
  // ohne Antwort ist die Partie mit dem Zug zu Ende, und zwar remis
  if (!reply || !reason) return [{ ...first, text: `${first.text} Damit ist die Partie zu Ende, und niemand gewinnt.` }];
  // droht nichts Benennbares, dann wenigstens, was man verdorben hat
  // kostet der Zug viel mehr als den Bauern, der gleich fällt, dann sagt Chessie auch das
  const worse = (reason.pawn || /einen Bauern\.$/.test(reason.text)) && loss >= MUCH && !free ? 'Auch deine Stellung wird dadurch viel schlechter.' : '';
  const told = reason.text ? { ...reason, text: `${reason.brief || reason.text} ${worse}`.trim() } : reason.note || { text: 'Danach stehst du schlechter als vorher.', say: [] };
  // höchstens zwei Sätze: Der Trost entfällt, wenn schon zwei dastehen
  // „Vorher …, jetzt …“ steht bei gekippten Endspielen schon im Text
  const [was, now] = moment.shift || [], shift = was && was !== now && !reason.note ? `Vorher: ${was}. Jetzt: ${now}.` : '';
  const calm = still && !reason.note && !/[.!] /.test(told.text);
  // ein Schritt, ohne Vorführung der Zugfolge: Urteil und Antwort des Gegners in einem
  // die Waage nur, wenn man sie ohne die Zugfolge versteht: Fällt eine ungedeckte Figur, sagt der Satz schon alles
  const sum = reason.scales?.long && /Niemand deckt/.test(told.text) ? { ...reason, scales: null } : reason;
  const can = (when) => `Der Gegner kann ${when}`, one = (when) => ({ ...own, title: reason.text ? titled(letters, reason.phrase, can(when), `${can(when)} ${reason.san} spielen`) : titled(letters, reason.phrase, 'Beste Antwort', `Beste Antwort: ${reason.san}`), text: mate && moment.again ? told.text : `${words[0]} ${told.text}`, say: [...(mate && moment.again ? [] : words.slice(0, 1)), ...vary(told.say)], arrows: [{ ...square(reply), kind: 'threat' }], move: square(reply), ...marks(sum) });
  // dieselbe Warnung wie beim Zug davor
  if (moment.again) return [...(mate ? [first] : []), one('immer noch')];
  if (moment.short) return [more && moment.short === 'chance' ? first : one('jetzt')];
  // bleibt für den Trost kein Platz im Text, steht er klein darunter
  const foot = reason.scales ? '' : shift || (reason.line && moment.letters ? `Zum Beispiel ${reason.line.sans.join(', ')}.` : '') || (still && !calm && !reason.note ? STILL : '');
  return [first, {
    title: reason.text ? titled(letters, reason.phrase, 'Der Gegner kann jetzt', `Der Gegner kann jetzt ${reason.san} spielen`) : titled(letters, reason.phrase, 'Beste Antwort', `Beste Antwort: ${reason.san}`), text: `${told.text}${calm ? ` ${STILL}` : ''}`,
    say: [pick(LEADS.answer), ...reason.phrase, ...vary(told.say), ...(calm ? [STILL] : [])], ...own, arrows: [{ ...square(reply), kind: 'threat' }], move: square(reply), ...(reason.trap && { trap: reason.trap }), ...marks(reason), ...(calm && { calm }), ...sequence(reason.line, 'threat'), ...(foot && { shift: foot }),
  }];
}

// der bessere Zug, in der Stellung vor dem eigenen; null, wenn er nicht bekannt ist
// many: Mehrere Züge sind gleich gut, dieser ist nur ein Beispiel
export function betterStep({ before, better, betterUci, betterPhrase = [], why = [], gift, many = false, letters = false }, { pick, vary } = plain) {
  if (!betterUci) return null;
  return { title: many ? titled(letters, betterPhrase, 'Besser wäre zum Beispiel', `Besser wäre zum Beispiel ${better}`) : titled(letters, betterPhrase, 'Besser gewesen wäre', `Besser wäre ${better} gewesen`), text: brief(why) || 'Danach stehst du besser.', say: [pick(many ? LEADS.many : LEADS.better), ...betterPhrase, ...vary(why.flatMap(({ say }) => say))],
    fen: before, last: gift ? field(gift.uci) : [], arrows: [{ ...square(betterUci), kind: 'rank1' }], move: square(betterUci), ...(why[0]?.trap && { trap: why[0].trap }), ...marks(why[0]), ...sequence(why[0]?.line, 'rank1'), ...(letters && why[0]?.line && { shift: `Zum Beispiel ${why[0].line.sans.join(', ')}.` }) };
}

// Chessie hat vor dem Verlust von Dame oder Turm gewarnt und dann etwas anderes gespielt („Anfänger“: in zwei von drei Fällen).
// Hängt die Figur immer noch, sagt es die Tafel „Dein letzter Zug“: { type, square }, sonst null. Je Feld einmal, höchstens
// zweimal je Partie. index: der eigene Zug, fens und moves der ganzen Partie, grades mit stopped (Chessie hat angehalten)
function spared(grades, moves, fens, index) {
  const { stopped, grade, reply } = grades[index] || {}, square = reply?.slice(2, 4);
  if (!stopped || !['mistake', 'blunder'].includes(grade) || !square || !fens[index + 2] || moves[index + 1].slice(2, 4) === square) return null;
  const chess = new Chess(fens[index + 2]), piece = chess.get(square), foe = chess.turn() === 'w' ? 'b' : 'w';
  if (piece?.color !== chess.turn() || !'qr'.includes(piece.type) || captureGain(chess, square, foe) < 3) return null;
  return { type: piece.type, square };
}
export function luckOf(grades, moves, fens, index) {
  const now = spared(grades, moves, fens, index);
  if (!now) return null;
  const told = [];
  for (let i = index % 2; i < index; i += 2) { const then = spared(grades, moves, fens, i); if (then && !told.includes(then.square)) told.push(then.square); }
  return told.length < 2 && !told.includes(now.square) ? now : null;
}
const luckText = ({ type, square }) => `Glück gehabt: Chessie hat ${pieceOf(type, 'dein', true)} nicht geschlagen. ${type === 'q' ? 'Sie' : 'Er'} steht immer noch auf ${square} in Gefahr.`;

// Absätze der Tafel „Dein letzter Zug“; secret: der bessere Zug bleibt noch verdeckt (die Erklärung läuft, vielleicht
// versucht man es nochmals)
export function feedbackTexts({ grade, reason, better, gift, why, loss = 0, mate = 0, free = false, fades = false, piece = false, gifted = true, shift = [], luck = null }, secret = false) {
  free = piece || (free && !fades);
  if (grade === 'found') return [!gifted ? texts(why?.slice(0, 1)) || 'Damit bist du klar im Vorteil.' : gift ? `Der Gegner hat mit ${gift.san} einen Fehler gemacht, und du hast ihn ausgenutzt.` : 'Du hast einen Fehler des Gegners ausgenutzt.'];
  if (grade === 'missed') return [mate ? MISSED_MATE[mate] : !gifted ? (free ? MISSED_PIECE : loss < MUCH ? 'Da war mehr drin.' : 'Hier war viel mehr drin.') : gift ? `Der Gegner hat mit ${gift.san} einen Fehler gemacht.` : 'Der Gegner hat einen Fehler gemacht.', !secret && better && `Besser wäre ${better} gewesen. ${texts(why)}`.trim()].filter(Boolean);
  if (!['inaccuracy', 'mistake', 'blunder'].includes(grade)) return [];
  if (luck) return [luckText(luck)];
  // ungenau: kein Grund, der nicht trägt, und keine Antwort des Gegners, die nichts erklärt. Kostet der Zug viel, steht wenigstens da, was sich geändert hat
  if (grade === 'inaccuracy') return [!secret && better && `${loss >= MUCH ? 'Viel' : 'Etwas'} besser war ${better}${why?.length ? `: ${texts(why)}` : '.'}`, loss >= MUCH && shift[0] !== shift[1] && `Vorher: ${shift[0]}. Jetzt: ${shift[1]}.`].filter(Boolean);
  return [mate ? MISSED_MATE[mate] : free && MISSED_PIECE, reason && (reason.text ? `Denn jetzt kann der Gegner ${reason.san} spielen. ${reason.text}` : reason.note?.text || ''),
    !secret && better && (reason?.text ? `Darum wäre ${better} besser gewesen.` : `Besser wäre ${better} gewesen.`)].filter(Boolean);
}
