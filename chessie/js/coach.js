// „Fehler erklären“ und der Rückblick auf die wichtigsten Momente: was nach einem Fehler, einem Patzer, einer verpassten
// Chance oder einem ausgenutzten Fehler des Gegners auf dem Brett zu zeigen ist (Vorführung: coach-show.js) und was in der
// Tafel „Dein letzter Zug“ steht. Rein, ohne DOM; geprüft in tests-coach.js.
// moment: { grade, uci, san, before, after (FEN vor und nach dem Zug), reply (uci), reason (explainMistake), gift: { uci, san }
// (der Zug des Gegners davor) oder null, better, betterUci, betterPhrase, why (Gründe aus explainMove), still (steht trotzdem
// gut), mate (so viele Züge vor dem Matt stand man, 0: keins), gifted (falsch: der Gegner hatte nichts geschenkt), free (eine Figur blieb umsonst stehen), fades (aber der Gewinn bleibt nicht: dann behauptet Chessie ihn auch nicht), price (Chance verpasst, und der Gegner holt jetzt trotzdem eine Figur: seine Antwort wie reason), shift (beim Patzer: Bewertung in Worten vorher und nachher), letters (die Zugfolge steht auch in Buchstaben da), again (dieselbe Warnung wie beim Zug davor), short (das Thema ist in dieser Partie schon zweimal ganz erklärt, notebook.js wellKnown: nur noch ein Schritt; 'chance': was man verpasst hat, 'reply': was der Gegner jetzt kann) } – app.js legt ihn aus der Einstufung an. pick, vary: Abwechslung der Stimme (variety.js).
import { Chess } from '../vendor/chess.js/chess.js';
import { captureGain, varyStarts } from './explain.js';
import { pieceOf } from './judge.js';
import { LEADS, STILL, COACH, GAINS, MISSED_MATE, MISSED_PIECE, gradeWords, moveWords, castles, takePhrase, gainPhrase } from './phrases.js';
import { isEnglish, t, tr } from './lang.js';

const square = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
const field = (uci) => [uci.slice(0, 2), uci.slice(2, 4)];
const spoken = (say) => ({ text: say.join(' '), say });       // steht da, wie es gesagt wird
const texts = (why = []) => varyStarts(why.map(({ text }) => text)).join(' ');
// Text und Stimme zu Gründen: In der Tafel steht, was die Stimme sagt, in derselben Fassung (vary), wo es geht genauer (tell). Dazu
// kommt höchstens ein Zusatz nur zum Lesen (extra). Gibt es zu einem Grund keine Aufnahme, bleibt sein Text. Nur hier gesagt: was der Zug
// schlägt, wenn sonst nichts zu sagen ist (takes), und warum die Deckung nicht reicht (cheaper)
function aloud(reasons, vary) {
  const parts = reasons.map((one) => [...(one.say?.length ? one.say : one.takes ? [takePhrase(one.takes)] : []), ...(one.cheaper ? [one.cheaper] : [])]), say = vary(parts.flat());
  let at = 0;
  const lines = reasons.flatMap((one, k) => {
    const own = parts[k].map((words, i) => { const now = say[at++]; return (now === words && one.tell?.[i]) || now; });
    return own.length ? [...own, one.extra] : [one.text];
  });
  return { say, text: lines.filter(Boolean).join(' ') };
}
// Welche von zwei gleichen Figuren zieht, zeigt der Pfeil: Weder die Stimme noch die Überschrift sagt „von der c-Linie aus“ dazu
const FROM = isEnglish() ? 'From the ' : 'Von der ', THEN = isEnglish() ? /^Then / : /^Dann /, PAWN_ENDS = isEnglish() ? /\b(a|your) pawn\.$/ : /einen Bauern\.$/, MATE = isEnglish() ? /mate/i : /[Mm]att/;
const bare = (phrase = []) => phrase.filter((part) => !part.startsWith(FROM));
// Zugfolge: nummerierte Pfeile, die Antworten dazwischen grau; mehr als drei sind nie deutlich zu sehen
const sequence = (line, kind) => line && { line: { moves: line.moves, cross: line.cross }, arrows: line.moves.map((uci, i) => ({ ...square(uci), kind: i % 2 ? 'reply' : kind, n: i + 1, faded: i < line.moves.length - 3 })) };
const marks = ({ scales, guard, aim } = {}) => ({ ...(scales && !scales.long && { scales }), ...(guard && { guard }), ...(aim && { aim }) });
// Überschrift mit einem Zug: bis „Leicht“ in Wörtern hinter einem Doppelpunkt, sonst (letters) in Schach-Buchstaben.
// „kann jetzt“ und eine Rochade: „kann jetzt kurz rochieren“ („can now play“ → „can now castle kingside“)
const CAN = isEnglish() ? / can / : / kann /;
const titled = (letters, phrase, words, short) => (letters || !phrase?.length ? short : castles(phrase) && CAN.test(words) ? `${words.replace(/ play$/, '')} ${castles(phrase)}` : `${words}: ${moveWords(bare(phrase))}`);
const plain = { pick: (list) => list[0], vary: (list) => list };

export const MUCH = 20;                          // Prozentpunkte: ab hier war der andere Zug nicht nur „etwas“ besser
// „Hier war viel mehr drin“ und dann „Damit gewinnst du einen Bauern“ passt nicht zusammen, auch wenn der Bauer die Stellung kippt
const muchMore = (loss, why) => loss >= MUCH && !why?.[0]?.say?.includes(gainPhrase(GAINS.at(-1)));

// Hat Chessie schon beim eigenen Zug davor wegen derselben Antwort des Gegners angehalten? Er hat sie nicht gespielt, und sie steht noch da.
// Ein drohendes Matt erklärt sie jedes Mal ganz
export function sameThreat(grades, index) {
  const now = grades[index], bad = (made) => ['mistake', 'blunder'].includes(made?.grade) && made.reply && made.reason?.text;
  return bad(now) && !MATE.test(now.reason.text) ? [index - 2, index - 4].map((at) => grades[at]).some((then) => Boolean(then?.stopped && bad(then) && now.reply === then.reply && now.reason.text === then.reason.text)) : false;
}

// Schritte { title, text, say, fen, last, arrows, move, line (Zugfolge zum Vorspielen) }. arrows: Pfeile auf dem Brett, mine eigener Zug, gift Fehler des
// Gegners, threat was er jetzt kann, rank1 der bessere Zug; move: Den Zug macht eine durchscheinende Figur vor
export function coachSteps(moment, { pick, vary } = plain) {
  const { grade, uci, san, before, after, reply, reason, still, loss = 0, mate = 0, gifted = true } = moment, far = muchMore(loss, moment.why), free = moment.piece || (moment.free && !moment.fades), gift = gifted && !mate && !moment.short ? moment.gift : null, more = mate ? MISSED_MATE[mate] : free && (!gift || grade !== 'missed') ? MISSED_PIECE : '', { letters, phrase } = moment;
  // was die Stimme zum Zug sagt, steht genauso da. „Da war mehr drin“ passt nicht vor „Hier war viel mehr drin“
  const fitting = gradeWords(grade, Boolean(gift) || (!mate && gifted)).filter((words) => grade !== 'missed' || words !== t('Schade, da war mehr drin.') || (!far && !gift));
  const own = { fen: after, last: field(uci), move: null }, mine = { ...square(uci), kind: 'mine' }, words = [pick(fitting), ...(more ? [more] : [])], told1 = words.join(' '), played = titled(letters, phrase, t('Dein Zug'), tr`Du hast ${san} gespielt`);
  // in einem Schritt steht das Urteil vor dem, was der Gegner holt: „Dann verlierst du …“ hinge in der Luft, darum die erste Fassung
  const whole = (list) => vary(list).map((words, i) => (THEN.test(words) ? list[i] : words));
  if (grade === 'missed' || grade === 'found') {
    // was der Gegner falsch gemacht hat, steht vor dem Urteil, ausser es sagt das schon selbst
    // „Das ist nicht schlimm“ passt nicht, wenn dabei eine Figur fällt (price)
    const missed = grade === 'missed', price = missed ? moment.price : null, mild = free ? (price ? MISSED_PIECE : COACH.mildPiece) : price ? gradeWords(grade, false).at(-1) : COACH.mild, steps = [], slip = missed && !gradeWords('missed', false).includes(words[0]) ? words : [pick(COACH.slip), ...(missed ? words : [])], more2 = far && !more ? [COACH.more] : [], good = aloud(missed ? [] : (moment.why || []).slice(0, 1), vary);
    if (gift) steps.push({ title: titled(letters, gift.phrase, t('Der Gegner spielte'), tr`Der Gegner spielte ${gift.san}`), text: slip.join(' '), say: slip, fen: before, last: field(gift.uci), arrows: [{ ...square(gift.uci), kind: 'gift' }], move: null });
    steps.push(missed
      ? { title: played, ...spoken(gift ? [!far ? mild : free ? MISSED_PIECE : COACH.more] : [...words, ...more2]), ...own, arrows: [mine], ...(loss >= MUCH && moment.shift && moment.shift[0] !== moment.shift[1] && { shift: tr`Vorher: ${moment.shift[0]}. Jetzt: ${moment.shift[1]}.` }) }
      : { title: played, text: `${words[0]} ${good.text}`.trim(), say: [...words, ...good.say], ...own, arrows: [{ ...mine, kind: 'rank1' }], ...(moment.why?.[0]?.trap && { trap: moment.why[0].trap }), ...marks({ scales: moment.why?.[0]?.scales }) });
    if (price && reply) {
      const next = coachSteps({ uci, san, before, after, reply, letters, phrase, grade: 'mistake', reason: price }, { pick, vary: moment.short ? whole : vary })[1], lead = [pick(LEADS.threat), ...next.say.slice(1)];
      // kurz (beim dritten Mal): Urteil und Antwort des Gegners in einem Schritt
      if (moment.short) return [{ ...next, text: `${words[0]} ${next.text}`, say: [words[0], ...lead] }];
      steps.push({ ...next, say: lead });
    }
    return steps;
  }
  const first = { title: titled(letters, phrase, t('Dein Zug'), tr`Dein Zug: ${san}`), text: told1, say: words, ...own, arrows: [mine] };
  // ohne Antwort ist die Partie mit dem Zug zu Ende, und zwar remis
  if (!reply || !reason) return [{ ...first, text: `${first.text} ${t('Damit ist die Partie zu Ende, und niemand gewinnt.')}` }];
  // droht nichts Benennbares, dann wenigstens, was man verdorben hat
  // kostet der Zug viel mehr als den Bauern, der gleich fällt, dann sagt Chessie auch das
  const worse = (reason.pawn || PAWN_ENDS.test(reason.text)) && loss >= MUCH && !free ? COACH.worse : '';
  const told = aloud([reason.text ? reason : reason.note || { say: [COACH.lower] }, ...(worse ? [{ say: [worse] }] : [])], moment.again || moment.short ? whole : vary);
  // höchstens zwei Sätze: Der Trost entfällt, wenn schon zwei dastehen
  // „Vorher …, jetzt …“ steht bei gekippten Endspielen schon im Text
  const [was, now] = moment.shift || [], shift = was && was !== now && !reason.note ? tr`Vorher: ${was}. Jetzt: ${now}.` : '';
  const calm = still && !reason.note && !/[.!] /.test(told.text);
  // die Waage nur, wenn man sieht, was sie zählt: Wird danach noch weiter geschlagen (long), zeigt das kein Pfeil
  const sum = reason.scales?.long ? { ...reason, scales: null } : reason;
  // ein Schritt, ohne Vorführung der Zugfolge: Urteil und Antwort des Gegners in einem
  const best = titled(letters, reason.phrase, t('Beste Antwort'), tr`Beste Antwort: ${reason.san}`), can = titled(letters, reason.phrase, t('Der Gegner kann jetzt'), tr`Der Gegner kann jetzt ${reason.san} spielen`);
  const one = (title) => ({ ...own, title: reason.text ? title : best, text: mate && moment.again ? told.text : `${words[0]} ${told.text}`, say: [...(mate && moment.again ? [] : words.slice(0, 1)), ...told.say], arrows: [{ ...square(reply), kind: 'threat' }], move: square(reply), ...marks(sum) });
  // dieselbe Warnung wie beim Zug davor
  if (moment.again) return [...(mate ? [first] : []), one(titled(letters, reason.phrase, t('Der Gegner kann immer noch'), tr`Der Gegner kann immer noch ${reason.san} spielen`))];
  if (moment.short) return [more && moment.short === 'chance' ? first : one(can)];
  // bleibt für den Trost kein Platz im Text, steht er klein darunter
  const foot = sum.scales ? '' : shift || (reason.line && moment.letters ? tr`Zum Beispiel ${reason.line.sans.join(', ')}.` : '') || (still && !calm && !reason.note ? STILL : '');
  return [first, {
    title: reason.text ? can : best, text: `${told.text}${calm ? ` ${STILL}` : ''}`,
    say: [pick(LEADS.answer), ...bare(reason.phrase), ...told.say, ...(calm ? [STILL] : [])], ...own, arrows: [{ ...square(reply), kind: 'threat' }], move: square(reply), ...(reason.trap && { trap: reason.trap }), ...marks(sum), ...(calm && { calm }), ...sequence(reason.line, 'threat'), ...(foot && { shift: foot }),
  }];
}

// der bessere Zug, in der Stellung vor dem eigenen; null, wenn er nicht bekannt ist
// many: Mehrere Züge sind gleich gut, dieser ist nur ein Beispiel
export function betterStep({ before, better, betterUci, betterPhrase = [], why = [], gift, many = false, letters = false }, { pick, vary } = plain) {
  if (!betterUci) return null;
  const lead = pick(many ? LEADS.many : LEADS.better), told = aloud(why.length ? why : [{ say: [COACH.better] }], vary);
  return { title: titled(letters, betterPhrase, lead.slice(0, -1), many ? tr`Besser wäre zum Beispiel ${better}` : tr`Besser wäre ${better} gewesen`), text: told.text, say: [lead, ...bare(betterPhrase), ...told.say],
    fen: before, last: gift ? field(gift.uci) : [], arrows: [{ ...square(betterUci), kind: 'rank1' }], move: square(betterUci), ...(why[0]?.trap && { trap: why[0].trap }), ...marks(why[0]), ...sequence(why[0]?.line, 'rank1'), ...(letters && why[0]?.line && { shift: tr`Zum Beispiel ${why[0].line.sans.join(', ')}.` }) };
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
const luckText = ({ type, square }) => tr`Glück gehabt: Chessie hat ${pieceOf(type, 'dein', true)} nicht geschlagen. ${type === 'q' ? 'Sie' : 'Er'} steht immer noch auf ${square} in Gefahr.`;

// Absätze der Tafel „Dein letzter Zug“; secret: der bessere Zug bleibt noch verdeckt (die Erklärung läuft, vielleicht
// versucht man es nochmals)
export function feedbackTexts({ grade, reason, price = null, better, gift, why, loss = 0, mate = 0, free = false, fades = false, piece = false, gifted = true, shift = [], luck = null }, secret = false) {
  free = piece || (free && !fades);
  if (grade === 'found') return [!gifted ? texts(why?.slice(0, 1)) || t('Damit bist du klar im Vorteil.') : gift ? tr`Der Gegner hat mit ${gift.san} einen Fehler gemacht, und du hast ihn ausgenutzt.` : t('Du hast einen Fehler des Gegners ausgenutzt.')];
  if (grade === 'missed') return [mate ? MISSED_MATE[mate] : !gifted ? (free ? MISSED_PIECE : muchMore(loss, why) ? COACH.more : t('Da war mehr drin.')) : gift ? tr`Der Gegner hat mit ${gift.san} einen Fehler gemacht.` : t('Der Gegner hat einen Fehler gemacht.'), price && `${tr`Und jetzt kann der Gegner ${price.san} spielen.`} ${price.text}`, !secret && better && `${tr`Besser wäre ${better} gewesen.`} ${texts(why)}`.trim()].filter(Boolean);
  if (!['inaccuracy', 'mistake', 'blunder'].includes(grade)) return [];
  if (luck) return [luckText(luck)];
  // ungenau: kein Grund, der nicht trägt, und keine Antwort des Gegners, die nichts erklärt. Kostet der Zug viel, steht wenigstens da, was sich geändert hat
  if (grade === 'inaccuracy') return [!secret && better && `${loss >= MUCH ? tr`Viel besser war ${better}` : tr`Etwas besser war ${better}`}${why?.length ? `${isEnglish() ? '.' : ':'} ${texts(why)}` : '.'}`, loss >= MUCH && shift[0] !== shift[1] && tr`Vorher: ${shift[0]}. Jetzt: ${shift[1]}.`].filter(Boolean);
  return [mate ? MISSED_MATE[mate] : free && MISSED_PIECE, reason && (reason.text ? `${tr`Denn jetzt kann der Gegner ${reason.san} spielen.`} ${reason.text}` : reason.note?.text || ''),
    !secret && better && (reason?.text ? tr`Darum wäre ${better} besser gewesen.` : tr`Besser wäre ${better} gewesen.`)].filter(Boolean);
}
