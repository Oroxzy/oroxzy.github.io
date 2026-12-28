// Was die Stimme beim Spielen sagt: feste Sätze und Zug-Phrasen, die voice.js hintereinander abspielt. Jeder Baustein hat
// eine eigene Aufnahme (allPhrases() ist die Liste für tools/stimme-texte.mjs). Rein, ohne DOM; geprüft in tests-core.js.
// Regeln für neue Sätze: immer klar, wem eine Figur gehört (deine, gegnerische); ein Vorschlag ist noch nicht passiert
// („Damit gewinnst du …“); was der Gegner tun könnte, steht mit „kann“, denn beim Sprechen hat er vielleicht schon anders
// gezogen; was auf etwas folgt, ist damit verbunden (denn, darum, damit, so). „du“ ist, wer gerade zieht oder gezogen hat.
// Kein Doppelpunkt vor einem ganzen Satz: [softly] steht nur vor Sätzen, die nach . ! ? anfangen (tools/sprechtext.mjs).
import { Chess } from '../vendor/chess.js/chess.js';
import { PIECE, SIDE, pieceOf, simpler, meant } from './judge.js';

const FILES = 'abcdefgh', RANKS = '12345678';
const RANK_WORD = ['ersten', 'zweiten', 'dritten', 'vierten', 'fünften', 'sechsten', 'siebten', 'achten'];
const BECOMES = { q: 'zur Dame', r: 'zum Turm', b: 'zum Läufer', n: 'zum Springer' };

// auf einen Satzanfang folgt ein Zug oder eine Figur; die erste Fassung kommt zuerst, variety.js wechselt ab
export const LEADS = {
  best: ['Dein bester Zug ist:', 'Am besten spielst du:', 'An deiner Stelle würde ich spielen:', 'Mein Tipp für dich:', 'Ein starker Zug für dich:', 'Versuch es mit:',
    'Ich würde hier ziehen:', 'Gut wäre jetzt:', 'Probier doch mal:', 'Stark ist hier:', 'Mein Vorschlag:'],
  // nach einer Drohung, die der Zug abwehrt
  against: ['Darum spielst du am besten:', 'Dagegen hilft dir:', 'Das verhinderst du mit:', 'Die beste Antwort darauf:', 'Das wehrst du ab mit:'],
  // in der Analyse ziehen beide Seiten
  w: ['Für Weiss am besten:', 'Weiss spielt am besten:', 'Ein starker Zug für Weiss:'],
  b: ['Für Schwarz am besten:', 'Schwarz spielt am besten:', 'Ein starker Zug für Schwarz:'],
  threat: ['Achtung, der Gegner droht:', 'Vorsicht, der Gegner könnte spielen:', 'Pass auf, der Gegner plant:', 'Gib acht, der Gegner kann spielen:', 'Aufgepasst, als Nächstes kann der Gegner spielen:'],
  answer: ['Denn der Gegner kann darauf spielen:', 'Denn darauf hat der Gegner eine starke Antwort:', 'Das kann der Gegner ausnutzen:', 'Denn dann kann der Gegner spielen:'],
  better: ['Besser wäre gewesen:', 'Stärker gewesen wäre:', 'Da gab es etwas Besseres:', 'Richtig wäre gewesen:', 'Stärker war hier:'],
  // mehrere Züge sind gleich gut: Dann war nicht genau dieser gesucht
  many: ['Besser wäre zum Beispiel:'],
  // nachdem gesagt ist, warum der Zug schlecht war
  instead: ['Darum wäre besser gewesen:', 'Besser wäre also gewesen:', 'Klüger wäre also gewesen:'],
};
// oder die Empfehlung folgt erst nach dem Zug
export const TAILS = ['Das wäre dein stärkster Zug.', 'Etwas Besseres hast du hier nicht.', 'Das ist hier der beste Zug.', 'Das würde ich spielen.'];
// „Etwas Besseres hast du hier nicht“ klingt nach Not: nur, wenn du schlechter stehst
export const GRIM_TAILS = new Set([TAILS[1]]);
// Vortext aller Zug-Aufnahmen; steckt in ihrem Dateinamen, also nie ändern
const SPOKEN_AFTER = 'Der beste Zug ist:';

// ---------- Züge ----------
export const nameOn = (type, square) => `${PIECE[type].name} ${square}.`;
const taking = (type, square) => `${PIECE[type].name} schlägt ${square}.`;
const castle = { k: 'Kurze Rochade.', q: 'Lange Rochade.' };
// „Der Gegner kann jetzt …“: als Tätigkeit, nicht „kann jetzt: Kurze Rochade“
export const castles = (phrase) => ({ [castle.k]: 'kurz rochieren', [castle.q]: 'lang rochieren' })[phrase?.[0]] || '';
const PASSING = 'En passant.';
const becomes = (type) => `Umwandlung ${BECOMES[type]}.`;
const fromFile = (file) => `Von der ${file}-Linie aus.`;
const fromRank = (rank) => `Von der ${RANK_WORD[rank - 1]} Reihe aus.`;

// Zug von chess.js (verbose) als Bausteine: ['Springer d2.', 'Von der b-Linie aus.']
export function movePhrase(move) {
  if (move.flags.includes('k')) return [castle.k];
  if (move.flags.includes('q')) return [castle.q];
  const out = [move.captured ? taking(move.piece, move.to) : nameOn(move.piece, move.to)];
  // könnte eine zweite gleiche Figur dorthin, nennt die Kurznotation Linie oder Reihe
  let from = move.piece === 'p' ? '' : move.san.replace(/[x+#]/g, '').slice(1, -2);
  if (move.piece === 'p' && move.captured) {
    // (in den Lektionen über die Figuren steht oft kein König auf dem Brett)
    const others = new Chess(move.before, { skipValidation: true }).moves({ verbose: true }).filter((m) => m.piece === 'p' && m.to === move.to && m.from !== move.from);
    if (others.length) from = move.from[0];
  }
  for (const sign of from) out.push(FILES.includes(sign) ? fromFile(sign) : fromRank(sign));
  if (move.flags.includes('e')) out.push(PASSING);
  if (move.promotion) out.push(becomes(move.promotion));
  return out;
}

// ---------- Gründe (nach einem Zug gesprochen) ----------
// who: 'du' = der Zug ist ein Vorschlag für dich, 'er' = der Gegner könnte ihn spielen
const ORDER = 'kqrbn';
const TWO = { q: 'zwei Damen', r: 'zwei Türme', b: 'zwei Läufer', n: 'zwei Springer' };
// die zwei wertvollsten Ziele einer Gabel
export function forkPhrase(types, who = 'du') {
  if (who === 'er') return 'Gabel! Damit kann er zwei deiner Figuren gleichzeitig angreifen.';
  const [a, b] = [...types].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y));
  return `Gabel! Das greift ${a === b ? TWO[a] : `${PIECE[a].den} und ${PIECE[b].den}`} gleichzeitig an.`;
}
export const GAINS = ['eine Dame', 'einen Turm', 'einen Läufer', 'einen Springer', 'eine Figur', 'einen Bauern'];
export const MORE = 'mehr';                  // mehr, als man hergibt: Mit „Material“ kann nichts anfangen, wer die Regeln erst lernt
const lose = (words) => words.replace(/^eine(?= Dame|n (Läufer|Springer))/, 'deine');
export const gainPhrase = (words, who = 'du') => (who === 'er' ? `Das kann dich ${lose(words)} kosten.` : words === MORE ? 'Damit bekommst du mehr, als du hergibst.' : `Damit gewinnst du ${words}.`);
// der bessere Zug schlägt etwas, gewonnen ist damit aber nicht sicher etwas (nur in der Fehler-Erklärung)
export const takePhrase = (type) => `Damit schlägst du ${pieceOf(type, 'gegner', true)}.`;
// der Verlust kommt erst ein paar Züge nach der Antwort des Gegners
export const inTheEnd = (words) => (words === MORE ? 'Am Ende verlierst du mehr, als du bekommst.' : `Am Ende kostet dich das ${lose(words)}.`);
export const mateIn = (n, who = 'du') => (who === 'du' ? `Das führt zum Matt in ${n} Zügen.` : `Damit kann er dich in ${n} Zügen matt setzen.`);
export const checkPhrase = (who = 'du') => (who === 'du' ? 'Damit gibst du Schach, und der Gegner muss sofort reagieren.' : 'Damit kann er dir Schach geben.');
export const attackPhrase = (type, who = 'du') => (who === 'du' ? `Damit greifst du ${pieceOf(type, 'gegner', true)} an.` : `Damit kann er ${pieceOf(type, 'dein', true)} angreifen.`);
export const rescuePhrase = (type) => `Denn ${pieceOf(type, 'dein')} ist bedroht, und dort steht ${type === 'q' ? 'sie' : 'er'} sicher.`;
export const developText = (type) => `Damit bringst du ${pieceOf(type, 'dein', true)} ins Spiel.`;
// Tipp: mit welcher Figur ein guter Zug geht. Zuerst das Feld (lookAt, „Schau auf g1.“), dann die Figur dort
const upper = (text) => text[0].toUpperCase() + text.slice(1);
export const tipPhrase = (type) => `${upper(pieceOf(type, 'dein'))} dort hat einen guten Zug.`;
const tipOther = (type) => `Für ${pieceOf(type, 'dein', true)} dort gibt es einen guten Zug.`;
// eine bedrohte eigene Figur schützen (Grund „defend“); einen Bauern deckt man. Das Feld zeigt der Pfeil auf dem Brett
export const protectPhrase = (type) => (type === 'p' ? 'Damit deckst du deinen Bauern.' : `Damit schützt du ${pieceOf(type, 'dein', true)}.`);
const protectOther = (type) => (type === 'p' ? 'So schützt du deinen Bauern.' : `So rettest du ${pieceOf(type, 'dein', true)}.`);
// nach einem Fehler, warum der andere Zug besser war: Die Figur, die jetzt fällt, bliebe stehen; oder sie würde nur gegen
// eine gleichwertige getauscht, statt verschenkt
export const keepPhrase = (type) => `Dann behältst du ${pieceOf(type, 'dein', true)}.`;
export const trapPhrase = (type, mine) => `D${pieceOf(type, mine ? 'dein' : 'gegner').slice(1)} hat kein sicheres Feld mehr.`;
export const giftPhrase = (type) => `Dann schenkst du ${pieceOf(type, 'dein', true)} nicht her.`;
export const WHY = {
  mate: 'Damit setzt du matt und gewinnst die Partie.',
  sure: 'Damit ist der Sieg sicher.',
  kingOut: 'Denn dein König muss aus dem Schach.',
  takeAttacker: 'Damit schlägst du die Figur, die dir Schach gibt.',
  block: 'So stellst du eine Figur schützend vor deinen König.',
  castle: 'Dann steht dein König sicherer, und der Turm kommt ins Spiel.',
  discovered: 'Abzugsschach! Damit greift deine Figur dahinter den gegnerischen König an.',
  pin: 'Fesselung! Die gegnerische Figur kann kaum weg, weil dahinter eine wertvollere steht.',
  skewer: 'Spiess! Die gegnerische Figur muss ausweichen, und dann schlägst du die dahinter.',
  trade: 'Der Gegner schlägt danach zurück, es ist also ein Tausch.',
  swap: 'Damit schlägst du zurück, es ist also ein Tausch.',
  partly: 'Damit holst du dir einen Teil zurück.',
  center: 'Damit besetzt dein Bauer das Zentrum und macht Platz für deine Figuren.',
  watchPawn: 'Damit kontrolliert dein Bauer das Zentrum.',
  watch: 'Von dort kontrolliert deine Figur das Zentrum.',
  king: 'Denn im Endspiel soll dein König aktiv mithelfen.',
  quiet: 'Ein ruhiger Zug, der deine Stellung verbessert.',
  lost: 'Du stehst zwar schlecht, aber so wehrst du dich am besten.',
  doomed: 'Das Matt kannst du aber nicht mehr verhindern.',
  weaker: 'Dieser Zug ist klar schwächer als der beste.',
  threatMate: 'Das wäre matt!',
  stopsMate: 'Damit verhinderst du das Matt.',
  delays: 'Damit hältst du länger durch.',
  stopsQueen: 'Damit wird der gegnerische Bauer nicht zur Dame.',
  nothingLost: 'Dann gibst du nichts her.',
  lessLost: 'Dann verlierst du weniger.',
  mateStays: 'Vorsicht, das Matt droht trotzdem weiter.',
  threatStays: 'Die Drohung bleibt aber bestehen. Kümmere dich im nächsten Zug darum.',
};
export const EVEN = 'Das läuft auf einen Tausch hinaus.';
// Das Endspiel ist gekippt: vorher und nachher, woran man es sieht, und was der bessere Zug gebracht hätte
export const TURN = {
  wonDraw: 'Vorher konntest du gewinnen, jetzt reicht es nur noch zum Remis.',
  wonLost: 'Vorher konntest du gewinnen, jetzt gewinnt der Gegner.',
  drawLost: 'Vorher war es ausgeglichen, jetzt gewinnt der Gegner.',
  queen: 'Sein Bauer wird zur Dame, und du holst ihn nicht mehr ein.',
  lastPawn: 'Du verlierst deinen letzten Bauern.',
  blocked: 'Sein König stellt sich deinem Bauern in den Weg.',
  lead: 'Dein König geht voraus und macht dem Bauern den Weg frei.',
  won: 'Damit hättest du gewonnen.',
  draw: 'Damit wäre es beim Remis geblieben.',
};
// Gewonnenes Endspiel (endgame.js): Rückfrage vor einem Zug, der die Partie remis macht; Hinweis, dass ein Remis näher kommt;
// Hilfe beim Mattsetzen
export const DRAWN = {
  stalemate: 'Achtung, patt! Der Gegner hätte keinen Zug mehr, und es wäre remis. Trotzdem ziehen?',
  repetition: 'Achtung, remis! Dieselbe Stellung stünde zum dritten Mal da. Trotzdem ziehen?',
};
export const NEAR_DRAW = {
  twice: 'Diese Stellung steht zum zweiten Mal da. Beim dritten Mal ist es remis.',
  fifty: 'Seit 40 Zügen wurde nichts geschlagen, und kein Bauer hat gezogen. Nach 50 ist es remis.',
};
export const MATING = {
  offer: 'Soll ich dir zeigen, wie du hier mattsetzt?',
  edge: 'Damit sperrst du den gegnerischen König am Rand ein.',
  king: 'Dein König kommt näher und hilft beim Mattsetzen.',
  room: 'Damit hat der gegnerische König weniger Platz.',
  drive: 'Schach! Der gegnerische König muss näher an den Rand.',
  wait: 'Das ist ein Wartezug. Jetzt muss der gegnerische König ziehen.',
};
// der Gegner hat eben etwas geschlagen, und man hat nicht zurückgeschlagen
const TAKEN = { q: 'deine Dame', r: 'deinen Turm', b: 'eine Figur', n: 'eine Figur' };
export const unansweredPhrase = (type) => `Der Gegner hat eben ${TAKEN[type]} geschlagen. Du hättest zurückschlagen sollen.`;
// dieselben Gründe, wenn der Gegner zieht; nur was bei Drohungen und starken Antworten vorkommt
export const THEIRS = {
  mate: WHY.threatMate,
  sure: 'Damit ist ihm der Sieg kaum noch zu nehmen.',
  discovered: 'Abzugsschach! Damit kann seine Figur dahinter deinen König angreifen.',
  pin: 'Fesselung! Deine Figur kann dann kaum weg, weil dahinter eine wertvollere steht.',
  skewer: 'Spiess! Deine Figur muss dann ausweichen, und er schlägt die dahinter.',
};

// Andere Fassungen derselben Aussage
export const OTHERS = {
  ...Object.fromEntries(GAINS.flatMap((words) => [[gainPhrase(words), [`Das gewinnt ${words}.`, `So holst du dir ${words}.`]], [gainPhrase(words, 'er'), [`Dann verlierst du ${lose(words)}.`]]])),
  ...Object.fromEntries(['q', 'r', 'b', 'n'].map((type) => [attackPhrase(type), [`So bedrohst du ${pieceOf(type, 'gegner', true)}.`]])),
  ...Object.fromEntries(['q', 'r', 'b', 'n', 'p'].map((type) => [rescuePhrase(type), [`So bringst du ${pieceOf(type, 'dein', true)} in Sicherheit.`]])),
  ...Object.fromEntries(['n', 'b'].map((type) => [developText(type), [`Denn auf der Grundreihe nützt dir der ${PIECE[type].name} wenig.`, `So entwickelst du ${pieceOf(type, 'dein', true)}. Er kommt von der Grundreihe ins Spiel.`]])),
  [checkPhrase()]: ['Und das mit Schach.'],
  [WHY.center]: ['Denn in der Mitte steht dein Bauer stark.', 'So bekommst du mehr Platz in der Mitte.', 'So nimmst du dir die Mitte.', 'Ein klassischer Zug für die Mitte.'],
  [WHY.watch]: ['Von dort hat deine Figur die Mitte im Blick.'],
  [WHY.watchPawn]: ['Damit ist das Zentrum besser bewacht.'],
  [WHY.trade]: [EVEN, 'Danach wird getauscht.'],
  [WHY.quiet]: ['So verbesserst du deine Stellung, ganz ohne Eile.', 'Ein kleiner, nützlicher Zug.', 'Nichts Grosses, aber deine Stellung wird besser.'],
  ...Object.fromEntries([...'qrbnp'].map((type) => [protectPhrase(type), [protectOther(type)]])),
  ...Object.fromEntries([...'kqrbnp'].map((type) => [tipPhrase(type), [tipOther(type)]])),
};

// derselbe Zug für eine Überschrift: „Springer schlägt h5“, „Bauer e8, Umwandlung zur Dame“
export const moveWords = (phrase) => phrase.map((part, i) => { const text = part.replace(/\.$/, ''); return i ? text.replace(/^(Von|En) /, (word) => word.toLowerCase()) : text; }).join(', ');

export const TYPE_HELP = 'Das verstehe ich nicht. Schreib zum Beispiel e4 oder Springer f3.';
export const CHOOSE_FIRST = 'Wähle zuerst, wie es weitergeht.';

// Eingabe in denselben Worten wie die Überschriften: „Bauer schlägt e4“, „Springer d2, von der b-Linie aus“. Beim Bauern geht es auch
// kürzer, wenn nur einer passt: „Bauer d6“ für einen Schlagzug, ohne „en passant“ und ohne die neue Figur (dann fragt das Fenster).
// moves: chess.js, verbose
const WISH = { dame: 'q', turm: 'r', läufer: 'b', springer: 'n' };
export function findSaidMove(text, moves) {
  const plain = (words) => words.toLowerCase().replace(/[^a-zäöü0-9]/g, ''), typed = plain(text);
  const same = typed ? moves.filter((move) => plain(moveWords(movePhrase(move))) === typed) : [];
  if (same.length === 1) return same[0];
  const [, square, wish] = plain(simpler(text)).match(/^bauer(?:schlägt|nimmt)?(?:nach|auf)?([a-h][1-8])(dame|turm|läufer|springer)?$/) || [];
  const pawns = square ? meant(text, moves).filter((move) => move.to === square && (move.promotion ? move.promotion === (WISH[wish] || 'q') : !wish)) : [];
  return pawns.length === 1 ? pawns[0] : null;
}

// ---------- Einstufung des eigenen Zugs ----------
// guter und ungenauer Zug: Schweigen. Welcher Satz drankommt, entscheidet pick (variety.js)
const GRADE = {
  found: ['Gut gesehen!', 'Stark, du hast den Fehler des Gegners genutzt.', 'Genau, so nutzt man einen Fehler aus.', 'Sehr aufmerksam!'],
  best: ['Sehr gut, das war der beste Zug.', 'Genau, besser ging es nicht.', 'Stark gespielt!', 'Ausgezeichnet!', 'Prima, genau richtig.', 'Den hätte ich auch gespielt.'],
  missed: ['Da hast du eine Chance verpasst.', 'Schade, da war mehr drin.', 'Der Gegner hat dir da etwas geschenkt.', 'Hier hast du einen Fehler des Gegners übersehen.'],
  mistake: ['Das war ein Fehler.', 'Das war leider ein Fehler.', 'Das war nicht gut.', 'Da ist etwas schiefgegangen.', 'Schade, das war kein guter Zug.'],
  // nie „schwerer Fehler“: „Fehler“ heisst schon die leichtere Stufe, und im Schlussfenster stehen beide nebeneinander
  blunder: ['Das war ein Patzer.', 'Oh, das war ein Patzer.', 'Autsch, das kann teuer werden.', 'Das war leider ein Patzer.'],
};
// ohne Geschenk des Gegners (gifted falsch) passt nur, was nicht von seinem Fehler spricht
const PLAIN = { missed: GRADE.missed.slice(0, 2), found: ['Gut gesehen!', 'Sehr aufmerksam!', 'Stark gespielt!', 'Ausgezeichnet!'] };
export const gradeWords = (grade, gifted = true) => (!gifted && PLAIN[grade]) || GRADE[grade] || [];
// ein ausgelassenes Matt, nach Zügen; welcher Zug es gewesen wäre, verrät der Satz nicht
export const MISSED_MATE = { 1: 'Du hättest sofort mattsetzen können.', 2: 'Du hättest in zwei Zügen mattsetzen können.', 3: 'Du hättest in drei Zügen mattsetzen können.' };
// eine Figur stand frei zum Schlagen und blieb stehen; welche, verrät der Satz ebenfalls nicht
export const MISSED_PIECE = 'Du hättest eine Figur gewinnen können.';
// „Fehler erklären“ (coach.js): nach einem Fehler, der die Partie nicht kippt; beim zweiten Versuch davor und danach; Rückblick
export const STILL = 'Du stehst aber immer noch gut.';
export const COACH = {
  slip: ['Der Gegner hat einen Fehler gemacht.', 'Das war kein guter Zug vom Gegner.'],
  more: 'Hier war viel mehr drin.',
  mild: 'Das ist nicht schlimm, aber da war mehr drin.',
  mildPiece: 'Das ist nicht schlimm, aber du hättest eine Figur gewinnen können.',
  worse: 'Auch deine Stellung wird dadurch viel schlechter.',
  lower: 'Danach stehst du schlechter als vorher.',
  better: 'Danach stehst du besser.',
};
export const RETRY = ['Versuch es nochmals. Findest du einen besseren Zug?', 'Schau nochmals genau hin. Was könntest du besser machen?'];
export const IMPROVED = ['Ja, das ist besser!', 'Genau, jetzt passt es.', 'Siehst du, es geht doch!'];
// „Genau“ nicht zu einem Zug, bei dem auf der Tafel „Ungenau“ steht
export const improvedWords = (grade) => IMPROVED.filter((words) => grade !== 'inaccuracy' || !words.startsWith('Genau'));
export const MOMENTS = 'Schauen wir uns deine wichtigsten Züge nochmals an.';
// better: Bausteine des besseren Zugs; reason: { phrase, say } der besten Antwort des Gegners; why: Gründe für den besseren Zug
// (verpasste Chance: Da hat der eigene Zug nichts verdorben, zu erklären ist das Geschenk); mate: ausgelassenes Matt
export function gradePhrases({ grade, better = [], reason = null, why = [], mate = 0, free = false, gifted = true }, pick = (list) => list[0]) {
  const words = gradeWords(grade, gifted);
  if (!words.length) return [];
  const out = [pick(words)];
  if (grade === 'best' || grade === 'found') return out;
  if (mate) out.push(MISSED_MATE[mate]);
  else if (free) out.push(MISSED_PIECE);
  const answer = reason?.phrase?.length && reason.say?.length;
  if (answer) out.push(pick(grade === 'missed' ? LEADS.threat : LEADS.answer), ...reason.phrase, ...reason.say);
  else if (grade !== 'missed' && reason?.note) out.push(...reason.note.say);
  if (better?.length) out.push(pick(answer ? LEADS.instead : LEADS.better), ...better, ...(grade === 'missed' ? why : []));
  return out;
}

export const promotionPhrase = (type) => `Am besten nimmst du ${PIECE[type].den}.`;

// ---------- Info-Fenster und Einblendungen (notice.js) ----------
export const CHECK = 'Schach!';
const KING = { w: 'weisse', b: 'schwarze' };
const NOW = { q: 'eine Dame', r: 'ein Turm', b: 'ein Läufer', n: 'ein Springer' };
// du: dein Zug (in der Analyse jeder), er: Zug des Gegners. Das ist schon passiert, darum Vergangenheit
export const eventWords = {
  castle: { du: 'Dein König steht jetzt sicherer, und dein Turm kommt ins Spiel.', er: 'Der Gegner hat rochiert, darum steht sein König jetzt sicherer.' },
  passing: { du: 'Du hast im Vorbeigehen geschlagen. Das geht nur sofort, nachdem ein Bauer zwei Felder vorgerückt ist.', er: 'Der Gegner hat im Vorbeigehen geschlagen, weil dein Bauer eben zwei Felder vorgerückt ist.' },
  promotion: { du: (type) => `Dein Bauer hat die letzte Reihe erreicht, darum ist er jetzt ${NOW[type]}.`, er: () => 'Der Gegner hat mit einem Bauern die letzte Reihe erreicht, darum durfte er ihn umwandeln.' },
  check: (turn) => `Der ${KING[turn]} König wird angegriffen und muss sofort gerettet werden.`,
  ownKing: 'Dein König wird angegriffen, darum musst du ihn jetzt retten. Zieh ihn weg, stell etwas dazwischen, oder schlag den Angreifer.',
  theirKing: 'Du greifst den gegnerischen König an, darum muss der Gegner ihn jetzt retten.',
};
// Was ein Zug des Gegners getan hat, nur zum Lesen (Tafel bei „Hilfen aus“): Tatsachen, kein Tipp, keine Drohung, keine Wertung.
// move: chess.js, verbose; now: Die Stellung danach steht noch da
export function deedTexts(move, who = 'Chessie', now = true) {
  const { piece, captured, from, to, promotion, flags } = move, texts = [];
  if (/[kq]/.test(flags)) texts.push(`${who} hat rochiert.`, `Der König steht jetzt auf ${to}, der Turm auf ${(flags.includes('k') ? 'f' : 'd') + to[1]}.`);
  else if (captured) texts.push(`${who} hat mit de${piece === 'q' ? 'r Dame' : `m ${PIECE[piece].den.slice(4)}`} ${pieceOf(captured, 'dein', true)} auf ${flags.includes('e') ? to[0] + from[1] : to} ${flags.includes('e') ? 'im Vorbeigehen ' : ''}geschlagen.`);
  else texts.push(`${who} hat ${PIECE[piece].den} von ${from} nach ${to} gezogen.`);
  if (promotion) texts.push(`Der Bauer ist jetzt ${NOW[promotion]}.`);
  if (now && /[+#]/.test(move.san)) texts.push('Dein König steht im Schach.');
  return texts;
}
export const eventNames = { k: castle.k, q: castle.q, e: PASSING, promotion: becomes };
const TRAPPED = 'angegriffen und hat keinen Ausweg mehr';
export const resultWords = {
  win: () => `Der gegnerische König ist ${TRAPPED}. Darum hast du gewonnen!`,
  lose: () => `Dein König ist ${TRAPPED}. Darum hat Chessie gewonnen.`,
  // verloren gegen einen Menschen (Partie über einen Link)
  beaten: () => `Dein König ist ${TRAPPED}. Darum hat dein Gegenüber gewonnen.`,
  mate: (king) => `Der ${KING[king]} König ist ${TRAPPED}. Damit ist die Partie zu Ende.`,
  stalemate: (turn) => `${SIDE[turn]} ist am Zug, hat aber keinen erlaubten Zug. Weil der König nicht im Schach steht, ist es kein Matt, und niemand gewinnt.`,
  material: () => 'Mit den Figuren, die noch da sind, kann niemand mehr mattsetzen. Darum gewinnt keiner.',
  repetition: () => 'Dieselbe Stellung stand zum dritten Mal auf dem Brett, darum endet die Partie ohne Sieger.',
  fifty: () => '50 Züge lang wurde kein Bauer bewegt und nichts geschlagen, darum endet die Partie ohne Sieger.',
};
export const resultPhrase = (key, king) => `${{ win: 'Sieg!', lose: 'Schachmatt.', beaten: 'Schachmatt.', mate: 'Schachmatt.' }[key] || 'Remis.'} ${resultWords[key](king)}`;
// Partie gegen ein Gegenüber über einen Link (online.js). „Gegenüber“, weil es eine Frau oder ein Mann sein kann
export const FRIEND = {
  joined: 'Dein Gegenüber ist da. Viel Spass!',
  gaveUp: 'Du hast aufgegeben.',
  theyGaveUp: 'Dein Gegenüber hat aufgegeben. Darum hast du gewonnen!',
};

// Auflösung am Ende der Partie (why.js). Um eine Figur geht es so: zuerst „Schau auf h7.“, dann ein ganzer Satz über die
// Figur dort (SOLVE); dieselbe Figur ein zweites Mal nur noch mit „sie“ oder „er“. Seit 21.12.2026, vorher klang es wie
// eine Liste („Die Fluchtfelder bewacht: Dame h7.“)
export const lookAt = (square) => `Schau auf ${square}.`;
// der König des Siegers heisst „der andere König“, damit er nicht mit dem mattgesetzten verwechselt wird
const THE = { k: 'Der andere König', q: 'Die Dame', r: 'Der Turm', b: 'Der Läufer', n: 'Der Springer', p: 'Der Bauer' };
const it = (type) => (type === 'q' ? 'sie' : 'ihn');
export const SOLVE = {
  check: (type) => `${THE[type]} dort greift den König an.`,
  checkToo: (type) => `${THE[type]} dort greift ihn auch an.`,
  guards: (type) => `${THE[type]} dort bewacht die Fluchtfelder.`,
  helps: (type) => `${THE[type]} dort bewacht die übrigen Fluchtfelder.`,
  also: (type) => `${type === 'q' ? 'Sie' : 'Er'} bewacht auch die Fluchtfelder.`,
  beside: (attacker) => `Der König darf ${it(attacker)} nicht schlagen.`,
  cover: (type, attacker) => `${THE[type]} dort beschützt ${it(attacker)}.`,
};
export const SOLUTION = {
  blocked: 'Und eigene Figuren stehen dem König im Weg.',
  smothered: 'Weggehen kann der König nicht, denn eigene Figuren stehen ihm im Weg.',
  take: 'Niemand kann den Angreifer schlagen.',
  block: 'Und dazwischenstellen geht auch nicht.',
  double: 'Gegen zwei Angreifer hilft kein Schlagen und kein Dazwischenstellen.',
  mate: 'Darum ist es matt.',
  calm: 'Niemand greift den König an, also ist es kein Matt.',
  stuck: 'Und auch sonst kann keine Figur ziehen.',
  stalemate: 'Darum ist es patt, und niemand gewinnt.',
};

// So ziehen die Figuren (Hilfe beim Anwählen)
export const HOW_IT_MOVES = {
  p: 'Der Bauer zieht ein Feld geradeaus, vom Startfeld aus auch zwei. Er schlägt aber schräg nach vorn.',
  n: 'Der Springer zieht zwei Felder gerade und eins zur Seite. Als einzige Figur darf er über andere springen.',
  b: 'Der Läufer zieht schräg, so weit der Weg frei ist. Er bleibt immer auf seiner Feldfarbe.',
  r: 'Der Turm zieht gerade, so weit der Weg frei ist: vor, zurück oder zur Seite.',
  q: 'Die Dame zieht gerade und schräg, so weit der Weg frei ist. Sie ist die stärkste Figur.',
  k: 'Der König zieht ein Feld in jede Richtung, aber nie auf ein angegriffenes Feld.',
};

// Warum geht ein Zug nicht? (refuse.js) Bewegt sich die Figur gar nicht so, steht hier HOW_IT_MOVES
// steht nach dem Schlagen einer Figur dabei: „Der Läufer schlägt deine Dame. Niemand deckt sie.“
export const UNGUARDED = { q: 'Niemand deckt sie.', r: 'Niemand deckt ihn.' };
export const CHEAPER = { q: 'Sie ist zwar gedeckt, aber der Angreifer ist weniger wert.', r: 'Er ist zwar gedeckt, aber der Angreifer ist weniger wert.' };

export const REFUSE = {
  check: 'Dein König steht im Schach. Den musst du zuerst retten.',
  helpless: 'Dein König kann nicht ausweichen. Eine andere Figur muss ihm helfen.',
  exposed: 'Das geht nicht, sonst steht dein König im Schach.',
  blocked: 'Da steht eine Figur im Weg.',
  castleMoved: 'Für die Rochade dürfen König und Turm noch nie gezogen haben.',
  castleCheck: 'Im Schach darfst du nicht rochieren. Rette zuerst deinen König.',
  castleBlocked: 'Für die Rochade muss zwischen König und Turm alles frei sein.',
  castlePath: 'Dein König käme über ein angegriffenes Feld. Darum geht die Rochade gerade nicht.',
};
// genauer als der gesprochene Satz, nur zum Lesen; moved: 'king' | 'rook' | ''
export const refuseText = (why, square, moved = '') => (why === 'castlePath' && square ? `Dein König müsste über ${square} ziehen, und ${square} ist angegriffen.`
  : why === 'castleMoved' && moved ? `${moved === 'king' ? 'Dein König' : 'Dieser Turm'} hat schon gezogen. Darum geht die Rochade nicht mehr.` : REFUSE[why]);

// ---------- Satz am Schluss der Partie (notebook.js closing, notice.js closingNote) ----------
// Nur zu lesen, darum noch ohne Aufnahme (nicht in allPhrases). Jeder Satz sagt nur, was das Heft weiss: Chessie KONNTE eine Figur
// nehmen (ob sie es tat, steht nirgends); ein Matt war nah, nicht immer sofort; eine Gabel, Fesselung oder ein Spiess traf einen
// selbst oder blieb ungenutzt. when: CLOSING.when, often: „zweimal“ … (howOften)
const OFTEN = { 2: 'zweimal', 3: 'dreimal', 4: 'viermal', 5: 'fünfmal' };
export const howOften = (n) => OFTEN[n] || 'mehr als fünfmal';
export const CLOSING = {
  when: { game: 'In dieser Partie', recent: 'In deinen letzten Partien' },
  again: {
    piece: (when, often) => `${when} konnte Chessie dir ${often} eine Figur wegnehmen.`,
    free: (when, often) => `${when} konntest du ${often} eine Figur von Chessie schlagen, hast aber anders gezogen.`,
    missed: (when, often) => `${when} hast du ${often} ein Matt übersehen, das ganz nah war.`,
    mated: (when, often) => `${when} hat dein Zug ${often} ein Matt gegen dich möglich gemacht.`,
    fork: (when, often) => `${when} ging es ${often} um eine Gabel.`,
    pin: (when, often) => `${when} ging es ${often} um eine Fesselung.`,
    skewer: (when, often) => `${when} ging es ${often} um einen Spiess.`,
  },
  // ein zweiter Satz nur zu einem Fachwort: was es heisst. Sonst spricht der Knopf zur Lektion für sich
  more: {
    fork: 'Das ist ein Angriff auf zwei Figuren zugleich.',
    pin: 'Dabei kann eine Figur nicht weg, weil sonst die hinter ihr fällt.',
    skewer: 'Dabei muss die vordere Figur weichen, und die hintere fällt.',
  },
  undone: 'Zurückgenommene Züge zählen mit.',
  // das Übliche blieb aus: Nur die verschenkte Figur ist nachgezählt (fallen), beim Rest steht fest, dass Chessie deswegen nie anhielt
  praise: {
    piece: 'Diesmal hast du keine Figur verschenkt. Bravo!',
    free: 'Diesmal hat Chessie dich nie wegen einer freien Figur angehalten. Bravo!',
    missed: 'Diesmal hat Chessie dich nie wegen eines übersehenen Matts angehalten. Bravo!',
    mated: 'Diesmal hat Chessie dich nie wegen eines drohenden Matts angehalten. Bravo!',
    fork: 'Diesmal hat Chessie dich nie wegen einer Gabel angehalten. Bravo!',
    pin: 'Diesmal hat Chessie dich nie wegen einer Fesselung angehalten. Bravo!',
    skewer: 'Diesmal hat Chessie dich nie wegen eines Spiesses angehalten. Bravo!',
  },
};
// thought: closing() aus notebook.js. Die Zahl gilt für diese Partie (ab zweimal), sonst für die letzten fünf samt dieser
export const closingText = ({ kind, theme, times = 0, all = 0, undone = false }) => (kind === 'praise' ? CLOSING.praise[theme]
  : `${CLOSING.again[theme](times >= 2 ? CLOSING.when.game : CLOSING.when.recent, howOften(times >= 2 ? times : all))} ${CLOSING.more[theme] || (undone ? CLOSING.undone : '')}`.trim());

// ---------- die Stelle von letztem Mal (recall.js) ----------
// Noch ohne Aufnahme (nicht in allPhrases). Jeder Satz sagt nur, was die gemerkte Stelle hergibt, und verrät den besseren Zug nicht
export const RECALL = {
  head: 'Von letztem Mal',                       // steht nur da
  same: 'Das war dein Zug von letztem Mal.',
  lead: 'Letztes Mal hast du hier so gezogen:',
  theme: {
    piece: 'Danach war eine deiner Figuren in Gefahr.',
    free: 'Dabei gab es hier für dich etwas zu holen.',
    missed: 'Dabei war hier ein Matt in einem Zug möglich.',
    mated: 'Danach drohte dir ein Matt.',
    fork: 'Hier geht es um eine Gabel.',
    pin: 'Hier geht es um eine Fesselung.',
    skewer: 'Hier geht es um einen Spiess.',
  },
  ask: 'Findest du heute einen besseren Zug?',
};
// offer: aus recall(); der Zug von damals klingt wie jede Zug-Ansage
export const recallPhrases = ({ spot, played }) => [RECALL.lead, ...movePhrase(played), RECALL.theme[spot.theme], RECALL.ask];

// ---------- alle Bausteine ----------
// [{ text, where, after }]; after: Satzanfang, auf den der Baustein folgt (Betonung, als Vortext an ElevenLabs)
export function allPhrases() {
  const out = [];
  const add = (where, ...texts) => { for (const text of texts.flat()) out.push({ where, text }); };
  const both = (list, phrase) => list.flatMap((item) => ['du', 'er'].map((who) => phrase(item, who)));
  add('Anfang', Object.values(LEADS).flat());
  add('Grund', Object.values(WHY), Object.values(THEIRS), both(GAINS, gainPhrase), gainPhrase(MORE), [...GAINS, MORE].map(inTheEnd), both([2, 3, 4, 5], mateIn), both([...'qrbn'], attackPhrase), checkPhrase('du'), checkPhrase('er'));
  add('Endspiel', Object.values(DRAWN), Object.values(NEAR_DRAW), Object.values(MATING));
  add('Grund', Object.values(UNGUARDED), Object.values(CHEAPER), [...'qrbnp'].map(takePhrase));
  add('Grund', Object.values(TURN), ['q', 'r', 'n'].map(unansweredPhrase));
  add('Grund', forkPhrase([], 'er'), ...[...ORDER].map((a, i) => [...ORDER].slice(i).filter((b) => a !== 'k' || b !== 'k').map((b) => forkPhrase([a, b]))));
  add('Grund', ['n', 'b'].map(developText), [...'qrbnp'].map(rescuePhrase), [...'qrbnp'].map(protectPhrase), [...'qrbnp'].map(keepPhrase), [...'qrbn'].map(giftPhrase), [...'qrbn'].flatMap((type) => [trapPhrase(type, true), trapPhrase(type, false)]), [...'kqrbnp'].map(tipPhrase), [...new Set(Object.values(OTHERS).flat())], TAILS);
  add('Einstufung', Object.values(GRADE).flat(), Object.values(MISSED_MATE), MISSED_PIECE, STILL, Object.values(COACH).flat(), RETRY, IMPROVED, MOMENTS, RECALL.same, RECALL.lead, Object.values(RECALL.theme), RECALL.ask);
  add('Fenster', CHECK, ...[eventWords.castle, eventWords.passing].map(Object.values), eventWords.ownKing, eventWords.theirKing, ['w', 'b'].map(eventWords.check), Object.keys(BECOMES).flatMap((t) => [eventWords.promotion.du(t), promotionPhrase(t)]), eventWords.promotion.er());
  add('Fenster', ['mate', 'stalemate'].flatMap((key) => ['w', 'b'].map((c) => resultPhrase(key, c))), ['win', 'lose', 'beaten', 'material', 'repetition', 'fifty'].map((key) => resultPhrase(key)), Object.values(FRIEND));
  add('Auflösung', Object.values(SOLUTION), [...FILES].flatMap((file) => [...RANKS].map((rank) => lookAt(file + rank))), [...'qrbnp'].flatMap((type) => [SOLVE.check(type), SOLVE.checkToo(type)]),
    [...'kqrbnp'].flatMap((type) => [SOLVE.guards(type), SOLVE.helps(type), ...['q', 'r'].map((attacker) => SOLVE.cover(type, attacker))]), ['q', 'r'].flatMap((type) => [SOLVE.also(type), SOLVE.beside(type)]));
  add('Figur', Object.values(HOW_IT_MOVES), Object.values(REFUSE));
  add('Zusatz', Object.values(castle), PASSING, Object.keys(BECOMES).map(becomes), [...FILES].map(fromFile), [...RANKS].map(fromRank));
  for (const type of 'pnbrqk') for (const file of FILES) for (const rank of RANKS) for (const text of [nameOn(type, file + rank), taking(type, file + rank)]) out.push({ where: `Zug ${PIECE[type].name}`, text, after: SPOKEN_AFTER });
  return out;
}
